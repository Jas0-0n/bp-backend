import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { deriveOrderDateFromOrderNo } from '@hktvmall-oms/shared';
import type { RawParsedWaybill, RawParsedWaybillItem } from './waybill-pdf.parser';

export interface VisionApiConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

interface VisionRawJsonResponse {
  orderNo?: unknown;
  waybillNo?: unknown;
  merchantCode?: unknown;
  storeName?: unknown;
  deliveryCode?: unknown;
  routeCode?: unknown;
  packingColor?: unknown;
  handlingTag?: unknown;
  customerName?: unknown;
  shippingAddress?: unknown;
  deliveryDistrict?: unknown;
  sortingZone?: unknown;
  pickupDate?: unknown;
  pickupBatch?: unknown;
  deliveryDate?: unknown;
  deliveryTimeSlot?: unknown;
  orderDate?: unknown;
  items?: unknown;
}

const SKU_PREFIX_RE = /^[（(]\s*([A-Za-z0-9._/-]{2,64})\s*[）)]\s*(.*)$/;

const cleanStr = (val: unknown): string | null => {
  if (typeof val !== 'string') return null;
  const trimmed = val.replace(/\s+/g, ' ').trim();
  return trimmed.length > 0 ? trimmed : null;
};

const cleanIsoDate = (val: unknown): string | null => {
  const str = cleanStr(val);
  if (!str) return null;
  const match = str.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return null;
  const year = match[1];
  const month = match[2].padStart(2, '0');
  const day = match[3].padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const stripCodeFences = (text: string): string => {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
};

const extractMessageText = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') return '';
  const root = payload as {
    output_text?: string;
    output?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };
  if (typeof root.output_text === 'string' && root.output_text.trim()) {
    return root.output_text;
  }
  if (Array.isArray(root.output)) {
    const texts: string[] = [];
    for (const item of root.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const part of item.content) {
          if (typeof part?.text === 'string') texts.push(part.text);
        }
      }
    }
    if (texts.length > 0) return texts.join('\n').trim();
  }
  const content = root.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
  }
  return '';
};

const SYSTEM_PROMPT = `你是一位專精香港 HKTV Mall 商戶出貨運單（Waybill / Picking List）的資料擷取助手。
請仔細閱讀使用者上傳的運單或訂單截圖／照片，精準擷取所有欄位並嚴格以單一 JSON 物件回傳（不要加上任何解釋文字或 Markdown 標記）。

重要擷取規則：
1. 忽略背景大型灰色星期浮水印（例如「五 / FRI」、「四 / THU」）。
2. orderNo（訂單號碼）：通常是 H 開頭的編碼（例如 H261217510814、H261207516674），請移除中間任何空白。
3. waybillNo（運單號碼）：條碼下方通常是 10 位數字（例如 8339506337），請移除中間空白。
4. pickupDate（取貨日期）與 deliveryDate（送貨日期）：一律轉為 YYYY-MM-DD 格式，不要包含括號批次字母（例如 "2026-12-17(C)" 只填 pickupDate: "2026-12-17"，批次字母 "C" 另外放在 pickupBatch）。
5. items（貨品明細陣列）：
   - 每個品項若名稱開頭有括號編碼，例如 "(1145_275mLx6)BAR PACIFIC - 荔枝味手工精釀啤酒..."：
     - extractedSkuCode 必須精準填入括號內的 HKTV Mall SKU ID（例如 "1145_275mLx6"），逐字保留大小寫與底線。
     - rawName 填入去除括號前綴後的完整品名（把換行合併為單行，中文之間不加多餘空白）。
   - quantity 填入對應數量的正整數（預設 1）。
6. 任何圖片中找不到或無法辨識的欄位請填 null，items 找不到時填 []，切勿猜測捏造。`;

const USER_PROMPT = `請解析這張 HKTV Mall 運單／訂單圖片，回傳以下結構的 JSON：
{
  "orderNo": "string | null",
  "waybillNo": "string | null",
  "merchantCode": "string | null",
  "storeName": "string | null",
  "deliveryCode": "string | null",
  "routeCode": "string | null",
  "packingColor": "string | null",
  "handlingTag": "string | null",
  "customerName": "string | null",
  "shippingAddress": "string | null",
  "deliveryDistrict": "string | null",
  "sortingZone": "string | null",
  "pickupDate": "YYYY-MM-DD | null",
  "pickupBatch": "string | null",
  "deliveryDate": "YYYY-MM-DD | null",
  "deliveryTimeSlot": "string | null",
  "items": [
    {
      "lineIndex": 1,
      "extractedSkuCode": "string | null",
      "rawName": "string",
      "quantity": 1
    }
  ]
}`;

const resolveEndpoint = (
  rawBaseUrl: string,
): { url: string; mode: 'responses' | 'chat' } => {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, '');
  if (/\/responses$/i.test(trimmed)) {
    return { url: trimmed, mode: 'responses' };
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return { url: trimmed, mode: 'chat' };
  }
  if (/\/v1$/i.test(trimmed)) {
    return { url: `${trimmed}/chat/completions`, mode: 'chat' };
  }
  return { url: `${trimmed}/v1/chat/completions`, mode: 'chat' };
};

const callVisionRelay = async (
  endpoint: { url: string; mode: 'responses' | 'chat' },
  apiKey: string,
  model: string,
  dataUrl: string,
  includeReasoningEffort: boolean,
): Promise<{ ok: boolean; status: number; bodyText: string }> => {
  const requestBody: Record<string, unknown> =
    endpoint.mode === 'responses'
      ? {
          model,
          instructions: SYSTEM_PROMPT,
          ...(includeReasoningEffort ? { reasoning: { effort: 'low' } } : {}),
          input: [
            {
              role: 'user',
              content: [
                { type: 'input_text', text: USER_PROMPT },
                { type: 'input_image', image_url: dataUrl },
              ],
            },
          ],
        }
      : {
          model,
          ...(includeReasoningEffort ? { reasoning_effort: 'low' } : {}),
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'text', text: USER_PROMPT },
                { type: 'image_url', image_url: { url: dataUrl } },
              ],
            },
          ],
        };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    const bodyText = await response.text();
    return { ok: response.ok, status: response.status, bodyText };
  } finally {
    clearTimeout(timeout);
  }
};

export const parseHktvWaybillImage = async (
  buffer: Buffer,
  mimeType: string,
  config: VisionApiConfig,
): Promise<RawParsedWaybill> => {
  const baseUrl = config.baseUrl?.trim();
  const apiKey = config.apiKey?.trim();
  const model = config.model?.trim();

  if (!baseUrl || !apiKey || !model) {
    throw new BadRequestException(
      '尚未設定圖片識別 AI 中轉站：請於 apps/api/.env 填入 VISION_API_BASE_URL、VISION_API_KEY 與 VISION_MODEL 後重啟後端。',
    );
  }

  const endpoint = resolveEndpoint(baseUrl);
  const safeMime = mimeType.startsWith('image/') ? mimeType : 'image/jpeg';
  const dataUrl = `data:${safeMime};base64,${buffer.toString('base64')}`;

  let result: { ok: boolean; status: number; bodyText: string };
  try {
    result = await callVisionRelay(endpoint, apiKey, model, dataUrl, true);
    // Some non-reasoning OpenAI-compatible relays reject reasoning_effort / reasoning
    if (!result.ok && result.status === 400 && /reasoning/i.test(result.bodyText)) {
      result = await callVisionRelay(endpoint, apiKey, model, dataUrl, false);
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new ServiceUnavailableException(
      isAbort
        ? '圖片識別 AI 中轉站連線逾時（超過 90 秒），請稍後再試。'
        : `無法連線至圖片識別 AI 中轉站：${err instanceof Error ? err.message : '未知網路錯誤'}`,
    );
  }

  if (!result.ok) {
    let detail = `HTTP ${result.status}`;
    try {
      const parsedErr = JSON.parse(result.bodyText) as { error?: { message?: string }; message?: string };
      detail = parsedErr.error?.message || parsedErr.message || detail;
    } catch {
      if (result.bodyText.trim()) detail = result.bodyText.trim().slice(0, 200);
    }
    throw new ServiceUnavailableException(`圖片識別 AI 模型回傳錯誤：${detail}`);
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(result.bodyText);
  } catch {
    throw new ServiceUnavailableException('圖片識別 AI 中轉站回傳了非 JSON 回應，請確認中轉站 Base URL 是否正確。');
  }

  const rawText = extractMessageText(parsedPayload);
  if (!rawText) {
    throw new ServiceUnavailableException('圖片識別 AI 模型未回傳任何識別文字內容，請重試。');
  }

  let extracted: VisionRawJsonResponse;
  try {
    extracted = JSON.parse(stripCodeFences(rawText)) as VisionRawJsonResponse;
  } catch {
    throw new ServiceUnavailableException('圖片識別結果無法解析為 JSON，請更換支援結構化輸出的視覺模型或重試。');
  }

  const orderNoRaw = cleanStr(extracted.orderNo)?.replace(/\s+/g, '') ?? null;
  const waybillNoRaw = cleanStr(extracted.waybillNo)?.replace(/\s+/g, '') ?? null;
  const orderDate = cleanIsoDate(extracted.orderDate) ?? deriveOrderDateFromOrderNo(orderNoRaw);

  const rawItems = Array.isArray(extracted.items) ? extracted.items : [];
  const items: RawParsedWaybillItem[] = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = rawItems[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== 'object') continue;

    let extractedSkuCode = cleanStr(entry.extractedSkuCode);
    let rawName = cleanStr(entry.rawName) ?? '';

    // Safety net: if model left "(1145_275mLx6)..." inside rawName, split cleanly
    const prefixMatch = rawName.match(SKU_PREFIX_RE);
    if (prefixMatch) {
      if (!extractedSkuCode) extractedSkuCode = prefixMatch[1].trim();
      rawName = prefixMatch[2].trim() || rawName;
    }

    if (!rawName && !extractedSkuCode) continue;

    const rawQty = Number(entry.quantity);
    const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.round(rawQty) : 1;
    const rawIdx = Number(entry.lineIndex);
    const lineIndex = Number.isFinite(rawIdx) && rawIdx >= 1 ? Math.round(rawIdx) : items.length + 1;

    items.push({
      lineIndex,
      extractedSkuCode,
      rawName: rawName || extractedSkuCode!,
      quantity,
    });
  }

  const warnings: string[] = [];
  if (!orderNoRaw) warnings.push('未能從圖片自動識別訂單編號（Order No.），請手動核對並補填。');
  if (items.length === 0) warnings.push('未能從圖片擷取商品明細，請手動新增商品。');

  return {
    pageCount: 1,
    orderNo: orderNoRaw,
    waybillNo: waybillNoRaw,
    merchantCode: cleanStr(extracted.merchantCode)?.toUpperCase() ?? null,
    storeName: cleanStr(extracted.storeName),
    deliveryCode: cleanStr(extracted.deliveryCode)?.toUpperCase() ?? null,
    routeCode: cleanStr(extracted.routeCode),
    packingColor: cleanStr(extracted.packingColor),
    handlingTag: cleanStr(extracted.handlingTag),
    customerName: cleanStr(extracted.customerName),
    shippingAddress: cleanStr(extracted.shippingAddress),
    deliveryDistrict: cleanStr(extracted.deliveryDistrict),
    sortingZone: cleanStr(extracted.sortingZone),
    pickupDate: cleanIsoDate(extracted.pickupDate),
    pickupBatch: cleanStr(extracted.pickupBatch),
    deliveryDate: cleanIsoDate(extracted.deliveryDate),
    deliveryTimeSlot: cleanStr(extracted.deliveryTimeSlot),
    orderDate,
    items,
    warnings,
    rawTextPreview: JSON.stringify(extracted, null, 2).slice(0, 1500),
  };
};
