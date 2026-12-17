import path from 'node:path';
import { deriveOrderDateFromOrderNo } from '@hktvmall-oms/shared';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js') as {
  getDocument: (params: Record<string, unknown>) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number };
        getTextContent: () => Promise<{
          items: Array<{
            str?: string;
            transform?: number[];
            width?: number;
            height?: number;
          }>;
        }>;
      }>;
      destroy: () => Promise<void>;
    }>;
  };
};

interface PositionedToken {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
}

interface GroupedLine {
  y: number;
  page: number;
  tokens: PositionedToken[];
  text: string;
}

export interface RawParsedWaybillItem {
  lineIndex: number;
  extractedSkuCode: string | null;
  rawName: string;
  quantity: number;
}

export interface RawParsedWaybill {
  pageCount: number;
  orderNo: string | null;
  waybillNo: string | null;
  merchantCode: string | null;
  storeName: string | null;
  deliveryCode: string | null;
  routeCode: string | null;
  packingColor: string | null;
  handlingTag: string | null;
  customerName: string | null;
  shippingAddress: string | null;
  deliveryDistrict: string | null;
  sortingZone: string | null;
  pickupDate: string | null;
  pickupBatch: string | null;
  deliveryDate: string | null;
  deliveryTimeSlot: string | null;
  orderDate: string | null;
  items: RawParsedWaybillItem[];
  warnings: string[];
  rawTextPreview: string;
}

const PDFJS_ROOT = path.dirname(require.resolve('pdfjs-dist/package.json'));
const CMAP_URL = `${path.join(PDFJS_ROOT, 'cmaps')}${path.sep}`;
const STANDARD_FONT_URL = `${path.join(PDFJS_ROOT, 'standard_fonts')}${path.sep}`;

const normalizeKangxiAndCompat = (value: string): string =>
  value.replace(/[\u2E80-\u2FDF\uF900-\uFAFF]/g, (ch) => ch.normalize('NFKC'));

const normalizeSpaces = (value: string): string =>
  normalizeKangxiAndCompat(value).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

const SKU_PREFIX_RE = /^[（(]\s*([A-Za-z0-9._/-]{2,64})\s*[）)]\s*(.*)$/;
const CJK_CHAR_RE = /[\u4e00-\u9fff]/;

const joinWrappedDetailLines = (parts: string[]): string => {
  let result = '';
  for (const rawPart of parts) {
    const part = normalizeSpaces(rawPart);
    if (!part) continue;
    if (!result) {
      result = part;
      continue;
    }
    const prevLast = result[result.length - 1];
    const nextFirst = part[0];
    const glueWithoutSpace =
      (CJK_CHAR_RE.test(prevLast) && (CJK_CHAR_RE.test(nextFirst) || /^[（(）),，、]/.test(nextFirst))) ||
      (/[（(]$/.test(result) && CJK_CHAR_RE.test(nextFirst)) ||
      /^[）),，、]/.test(nextFirst);
    result += glueWithoutSpace ? part : ` ${part}`;
  }
  return normalizeSpaces(result);
};

const joinRowTokens = (tokens: PositionedToken[]): string => {
  const sorted = [...tokens].sort((a, b) => a.x - b.x);
  let out = '';
  for (let i = 0; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (i === 0) {
      out = cur.str;
      continue;
    }
    const prev = sorted[i - 1];
    const gap = cur.x - (prev.x + prev.width);
    const needsSpace =
      gap > 2.5 &&
      !out.endsWith(' ') &&
      !cur.str.startsWith(' ') &&
      !/[（(]$/.test(out) &&
      !/^[）),，:：]/.test(cur.str);
    out += needsSpace ? ` ${cur.str}` : cur.str;
  }
  return normalizeSpaces(out);
};

const groupTokensIntoLines = (tokens: PositionedToken[], yTolerance = 4.5): GroupedLine[] => {
  if (tokens.length === 0) return [];
  const sorted = [...tokens].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: GroupedLine[] = [];
  for (const token of sorted) {
    const last = lines[lines.length - 1];
    if (last && last.page === token.page && Math.abs(last.y - token.y) <= yTolerance) {
      last.tokens.push(token);
      last.y = (last.y * (last.tokens.length - 1) + token.y) / last.tokens.length;
    } else {
      lines.push({ page: token.page, y: token.y, tokens: [token], text: '' });
    }
  }

  for (const line of lines) {
    line.text = joinRowTokens(line.tokens);
  }
  return lines.filter((l) => l.text.length > 0);
};

const extractSkuAndCleanName = (
  rawDetails: string,
): { extractedSkuCode: string | null; rawName: string } => {
  const cleaned = normalizeSpaces(rawDetails);
  const bracketMatch = cleaned.match(SKU_PREFIX_RE);
  if (bracketMatch) {
    return {
      extractedSkuCode: bracketMatch[1].trim(),
      rawName: normalizeSpaces(bracketMatch[2]) || cleaned,
    };
  }
  return {
    extractedSkuCode: null,
    rawName: cleaned,
  };
};

const extractBlockAfterLabel = (
  lines: string[],
  labelRegex: RegExp,
  stopRegex: RegExp,
): string | null => {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(labelRegex);
    if (!match) continue;

    const collected: string[] = [];
    const inlineRest = normalizeSpaces(line.slice((match.index ?? 0) + match[0].length));
    if (inlineRest && !stopRegex.test(inlineRest)) {
      collected.push(inlineRest);
    }

    for (let j = i + 1; j < lines.length && j <= i + 4; j += 1) {
      const next = lines[j];
      if (stopRegex.test(next)) break;
      collected.push(next);
    }

    const joined = normalizeSpaces(collected.join(' '));
    if (joined) return joined;
  }
  return null;
};

const parsePickingListFromRightColumn = (
  rightTokens: PositionedToken[],
  splitX: number,
  pageWidth: number,
): RawParsedWaybillItem[] => {
  if (rightTokens.length === 0) return [];

  // Detect column x boundaries & lowest header baseline ("排序/Index", "貨品詳情/Details", "數量/Qty")
  const indexHeaders = rightTokens.filter((t) => /^(排序|Index)$/i.test(t.str));
  const detailsHeaders = rightTokens.filter((t) => /^(貨品詳情|Details)$/i.test(t.str));
  const qtyHeaders = rightTokens.filter((t) => /^(數量|Qty)$/i.test(t.str));

  const page1HeaderTokens = [...indexHeaders, ...detailsHeaders, ...qtyHeaders].filter(
    (t) => t.page === 1,
  );
  const headerBottomY =
    page1HeaderTokens.length > 0 ? Math.min(...page1HeaderTokens.map((t) => t.y)) : null;

  const detailsHeaderX =
    detailsHeaders.length > 0 ? Math.min(...detailsHeaders.map((t) => t.x)) : null;
  const indexHeaderX =
    indexHeaders.length > 0 ? Math.min(...indexHeaders.map((t) => t.x)) : null;
  const qtyHeaderX = qtyHeaders.length > 0 ? Math.min(...qtyHeaders.map((t) => t.x)) : null;

  // Leave generous margin to the left of Details so first Latin glyphs never clip, while staying right of Index digits
  const detailsMinX =
    detailsHeaderX !== null
      ? Math.max(
          indexHeaderX !== null ? indexHeaderX + 22 : splitX + 20,
          detailsHeaderX - 18,
        )
      : splitX + (pageWidth - splitX) * 0.12;
  const qtyMinX =
    qtyHeaderX !== null ? qtyHeaderX - 4 : pageWidth - (pageWidth - splitX) * 0.12;

  const bodyTokens = rightTokens.filter((t) => {
    if (headerBottomY !== null && t.page === 1 && t.y >= headerBottomY - 3) return false;
    if (/訂單號碼|Order\s*No/i.test(t.str)) return false;
    return true;
  });

  // Group body tokens into visual rows per column, keeping page-aware vertical ordering
  const lines = groupTokensIntoLines(bodyTokens, 5);
  const indexAnchors: Array<{ page: number; y: number; lineIndex: number }> = [];
  const qtyAnchors: Array<{ page: number; y: number; qty: number }> = [];
  const detailLines: Array<{ page: number; y: number; text: string }> = [];
  const rawInlineFallbackLines: GroupedLine[] = [];

  for (const line of lines) {
    if (/訂單號碼|Order\s*No|H\d{6,}/i.test(line.text) && !/^[（(]/.test(line.text)) {
      continue;
    }
    if (/^(排序|Index|貨品詳情|Details|數量|Qty|商店|Store)$/i.test(line.text)) {
      continue;
    }

    const indexTokens = line.tokens.filter((t) => t.x < detailsMinX);
    const detailTokens = line.tokens.filter((t) => t.x >= detailsMinX && t.x < qtyMinX);
    const qtyTokens = line.tokens.filter((t) => t.x >= qtyMinX);

    const indexText = joinRowTokens(indexTokens);
    const detailText = joinRowTokens(detailTokens);
    const qtyText = joinRowTokens(qtyTokens);

    if (/^\d{1,3}$/.test(indexText)) {
      indexAnchors.push({
        page: line.page,
        y: line.y,
        lineIndex: Number.parseInt(indexText, 10),
      });
    }
    if (/^\d{1,4}$/.test(qtyText)) {
      qtyAnchors.push({
        page: line.page,
        y: line.y,
        qty: Number.parseInt(qtyText, 10),
      });
    }
    if (detailText) {
      detailLines.push({ page: line.page, y: line.y, text: detailText });
    } else {
      rawInlineFallbackLines.push(line);
    }
  }

  // Pair each indexAnchor with its closest qtyAnchor on the same page
  const matchedQtys = indexAnchors.map((idxAnchor) => {
    let bestQty: number | null = null;
    let bestDist = Infinity;
    for (const q of qtyAnchors) {
      if (q.page !== idxAnchor.page) continue;
      const dist = Math.abs(q.y - idxAnchor.y);
      if (dist < bestDist && dist <= 24) {
        bestDist = dist;
        bestQty = q.qty;
      }
    }
    return bestQty ?? 1;
  });

  // Helper: map a single page/y coordinate onto a monotonic vertical axis (top = smaller number)
  const verticalPos = (page: number, y: number): number => page * 2000 - y;

  // Strategy 1 (preferred for HKTV Mall waybills):
  // Split detailLines whenever a new `(SKU_ID)...` prefix starts. This handles vertically centered
  // Index/Qty numbers AND uneven row heights (e.g., 1-line item followed by 4-line item).
  const skuStartIndices = detailLines
    .map((line, i) => (SKU_PREFIX_RE.test(line.text) ? i : -1))
    .filter((i) => i >= 0);

  if (skuStartIndices.length > 0 && skuStartIndices[0] === 0) {
    const blocks: Array<{
      parts: string[];
      page: number;
      topY: number;
      bottomY: number;
    }> = [];

    for (let b = 0; b < skuStartIndices.length; b += 1) {
      const start = skuStartIndices[b];
      const end = b + 1 < skuStartIndices.length ? skuStartIndices[b + 1] : detailLines.length;
      const slice = detailLines.slice(start, end);
      blocks.push({
        parts: slice.map((s) => s.text),
        page: slice[0].page,
        topY: Math.max(...slice.map((s) => s.y)),
        bottomY: Math.min(...slice.map((s) => s.y)),
      });
    }

    return blocks
      .map((block, idx) => {
        const joined = joinWrappedDetailLines(block.parts);
        const { extractedSkuCode, rawName } = extractSkuAndCleanName(joined);

        let lineIndex = idx + 1;
        let quantity = 1;

        if (indexAnchors.length === blocks.length) {
          lineIndex = indexAnchors[idx].lineIndex;
          quantity = matchedQtys[idx];
        } else {
          const midY = (block.topY + block.bottomY) / 2;
          let bestIdx = -1;
          let bestDist = Infinity;
          for (let k = 0; k < indexAnchors.length; k += 1) {
            if (indexAnchors[k].page !== block.page) continue;
            const d = Math.abs(indexAnchors[k].y - midY);
            if (d < bestDist && d <= 40) {
              bestDist = d;
              bestIdx = k;
            }
          }
          if (bestIdx >= 0) {
            lineIndex = indexAnchors[bestIdx].lineIndex;
            quantity = matchedQtys[bestIdx];
          } else {
            let bestQDist = Infinity;
            for (const q of qtyAnchors) {
              if (q.page !== block.page) continue;
              const d = Math.abs(q.y - midY);
              if (d < bestQDist && d <= 40) {
                bestQDist = d;
                quantity = q.qty;
              }
            }
          }
        }

        return {
          lineIndex,
          extractedSkuCode,
          rawName,
          quantity,
        };
      })
      .filter((item) => item.rawName.length > 0);
  }

  // Strategy 2 (items without bracket SKU prefixes, e.g., English-only product names):
  // Assign each detail line to its nearest vertically-centered Index anchor.
  if (indexAnchors.length > 0 && detailLines.length > 0) {
    const groups: string[][] = indexAnchors.map(() => []);
    for (const dLine of detailLines) {
      const dPos = verticalPos(dLine.page, dLine.y);
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let k = 0; k < indexAnchors.length; k += 1) {
        const aPos = verticalPos(indexAnchors[k].page, indexAnchors[k].y);
        const dist = Math.abs(dPos - aPos);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = k;
        }
      }
      groups[bestIdx].push(dLine.text);
    }

    const parsed: RawParsedWaybillItem[] = [];
    for (let k = 0; k < indexAnchors.length; k += 1) {
      const joined = joinWrappedDetailLines(groups[k]);
      if (!joined) continue;
      const { extractedSkuCode, rawName } = extractSkuAndCleanName(joined);
      if (rawName) {
        parsed.push({
          lineIndex: indexAnchors[k].lineIndex,
          extractedSkuCode,
          rawName,
          quantity: matchedQtys[k],
        });
      }
    }
    if (parsed.length > 0) return parsed;
  }

  // Strategy 3: inline fallback when columns were merged
  const fallback: RawParsedWaybillItem[] = [];
  for (const line of [...lines, ...rawInlineFallbackLines]) {
    const inlineRow = line.text.match(/^(\d{1,3})\s+(.+?)\s+(\d{1,4})$/);
    if (inlineRow) {
      const { extractedSkuCode, rawName } = extractSkuAndCleanName(inlineRow[2]);
      fallback.push({
        lineIndex: Number.parseInt(inlineRow[1], 10),
        extractedSkuCode,
        rawName,
        quantity: Number.parseInt(inlineRow[3], 10),
      });
    }
  }
  return fallback;
};

export const parseHktvWaybillPdf = async (buffer: Buffer): Promise<RawParsedWaybill> => {
  const doc = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: STANDARD_FONT_URL,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  }).promise;

  const warnings: string[] = [];
  const allTokens: PositionedToken[] = [];
  let page1Width = 595;

  try {
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      if (p === 1) page1Width = viewport.width;

      const textContent = await page.getTextContent();
      for (const rawItem of textContent.items) {
        const str = rawItem.str ? normalizeKangxiAndCompat(rawItem.str).trim() : '';
        if (!str || !rawItem.transform) continue;
        // Skip big watermark letters like "五" / "FRI" if font height is massive (> 45pt)
        const fontHeight = Math.abs(rawItem.transform[3] || rawItem.height || 10);
        if (fontHeight > 45 && /^(一|二|三|四|五|六|日|MON|TUE|WED|THU|FRI|SAT|SUN)$/i.test(str)) {
          continue;
        }
        allTokens.push({
          str,
          x: rawItem.transform[4],
          y: rawItem.transform[5],
          width: rawItem.width ?? 0,
          height: fontHeight,
          page: p,
        });
      }
    }
  } finally {
    await doc.destroy();
  }

  const allLines = groupTokensIntoLines(allTokens);
  const fullText = allLines.map((l) => l.text).join('\n');

  if (normalizeSpaces(fullText).length < 15) {
    warnings.push(
      '此 PDF 未包含可讀取文字層（可能為純圖片掃描檔），已保留檔案但無法自動填寫欄位，請手動輸入。',
    );
    return {
      pageCount: doc.numPages,
      orderNo: null,
      waybillNo: null,
      merchantCode: null,
      storeName: null,
      deliveryCode: null,
      routeCode: null,
      packingColor: null,
      handlingTag: null,
      customerName: null,
      shippingAddress: null,
      deliveryDistrict: null,
      sortingZone: null,
      pickupDate: null,
      pickupBatch: null,
      deliveryDate: null,
      deliveryTimeSlot: null,
      orderDate: null,
      items: [],
      warnings,
      rawTextPreview: fullText.slice(0, 1200),
    };
  }

  // Detect left (waybill) vs right (picking list) split X
  const page1Tokens = allTokens.filter((t) => t.page === 1);
  const rightAnchor = page1Tokens.find(
    (t) => t.x > page1Width * 0.42 && /^(商店|Store|排序|Index)$/i.test(t.str),
  );
  const splitX = rightAnchor
    ? Math.max(page1Width * 0.43, rightAnchor.x - 16)
    : page1Width * 0.49;

  const leftTokens = page1Tokens.filter((t) => t.x < splitX);
  const rightTokens = allTokens.filter((t) => t.page > 1 || t.x >= splitX);

  // Split left column into Left-Left (Customer/Address/OrderNo/Merchant) & Left-Right (District/Color/Dates/Zone)
  const rightSubAnchor = leftTokens.find((t) => /包裝顏|送貨日|取貨日/.test(t.str));
  const leftSubSplitX = rightSubAnchor ? rightSubAnchor.x - 10 : splitX * 0.6;

  const leftAllLines = groupTokensIntoLines(leftTokens).map((l) => l.text);
  const leftLeftLines = groupTokensIntoLines(
    leftTokens.filter((t) => t.x < leftSubSplitX),
  ).map((l) => l.text);
  const leftRightLines = groupTokensIntoLines(
    leftTokens.filter((t) => t.x >= leftSubSplitX),
  ).map((l) => l.text);
  const rightLines = groupTokensIntoLines(rightTokens).map((l) => l.text);

  const leftCombined = leftAllLines.join('\n');
  const leftLeftText = leftLeftLines.join('\n');
  const leftRightText = leftRightLines.join('\n');
  const rightText = rightLines.join('\n');

  // 1. Order No (allows space between prefix & bold last 4 digits, e.g. "H26120751 6674")
  const orderMatch =
    leftLeftText.match(/\b(H\d{6,12})\s?(\d{4})\b/) ??
    fullText.match(/Order\s*No\.?[:：\s]*(H\d{6,12})\s?(\d{4})/i) ??
    fullText.match(/\b(H\d{10,16})\b/);
  const orderNo = orderMatch
    ? `${orderMatch[1]}${orderMatch[2] ?? ''}`.replace(/\s+/g, '')
    : null;
  const orderDate = deriveOrderDateFromOrderNo(orderNo);

  // 2. Waybill No (10-digit number like "833950 6337" or "8339506337", excluding order digits)
  const waybillMatch =
    leftCombined.match(/(?:^|\s)(\d{6})\s?(\d{4})(?:\s|$)/m) ??
    fullText.match(/(?:^|\s)(\d{10})(?:\s|$)/m);
  const waybillNo = waybillMatch
    ? `${waybillMatch[1]}${waybillMatch[2] ?? ''}`.replace(/\s+/g, '')
    : null;

  // 3. Route Code (e.g. "261218-ETK04後Z") & Delivery Code (e.g. "EV")
  const routeMatch = leftCombined.match(/\b(\d{6}-[A-Za-z0-9]+[^\s]*)/);
  const routeCode = routeMatch ? routeMatch[1] : null;

  const deliveryCodeToken = leftTokens.find(
    (t) => t.x < splitX * 0.4 && /^(EV|AM|PM|ND|SD|EX)$/i.test(t.str),
  );
  const deliveryCode = deliveryCodeToken ? deliveryCodeToken.str.toUpperCase() : null;

  // 4. Handling Tag (e.g. "酒-小心輕放")
  const handlingMatch =
    leftCombined.match(/([^\s\n]*小心輕放[^\s\n]*|易碎[^\s\n]*|冷凍[^\s\n]*|急凍[^\s\n]*)/) ??
    fullText.match(/(酒-小心輕放)/);
  const handlingTag = handlingMatch ? handlingMatch[1] : null;

  // 5. Merchant Code & Store Name
  const merchantMatch =
    leftLeftText.match(/(?:商戶編號|Merchant\s*Code)[:：\s]*([A-Z]\d{5,10})/i) ??
    fullText.match(/(?:商戶編號|Merchant\s*Code)[:：\s]*([A-Z]\d{5,10})/i) ??
    leftLeftText.match(/\b(S\d{6,9})\b/);
  const merchantCode = merchantMatch ? merchantMatch[1].toUpperCase() : null;

  const storeFromLeft = leftLeftText.match(/商戶[:：\s]+([^\n]+)/);
  const storeFromRight = rightText.match(/(?:商店|Store)\s+([^\n]+)/i);
  const storeName = normalizeSpaces(
    (storeFromLeft?.[1] ?? storeFromRight?.[1] ?? '').replace(/^(商店|Store)\s*/i, ''),
  ) || null;

  // 6. Recipient & Address (strictly from Left-Left sub-column so dates don't bleed in!)
  const customerName = extractBlockAfterLabel(
    leftLeftLines,
    /(?:收件人\s*(?:Customer)?|Customer)[:：\s(*)]*/i,
    /^(地址|Address|訂單號碼|Order\s*No|商戶|Merchant)/i,
  );

  const shippingAddress = extractBlockAfterLabel(
    leftLeftLines,
    /(?:地址\s*(?:Address)?|Address)[:：\s]*/i,
    /^(訂單號碼|Order\s*No|商戶編號|商戶|Merchant)/i,
  );

  // 7. Packing Color, Delivery Date/Slot, Pickup Date/Batch, District, Sorting Zone
  const packingColor = extractBlockAfterLabel(
    leftRightLines,
    /包裝顏色[:：\s]*/,
    /^(送貨日期|取貨日期|\d{4}-\d{2}-\d{2}|\d+\s+[A-Z]{2,4})/,
  );

  const deliveryBlock = extractBlockAfterLabel(
    leftRightLines,
    /送貨日期時間[:：\s]*/,
    /^(取貨日期|\d+\s+[A-Z]{2,4}|包裝顏色)/,
  );
  const deliveryDateMatch =
    deliveryBlock?.match(/(\d{4}-\d{2}-\d{2})/) ??
    leftRightText.match(/送貨日期時間[\s\S]{0,30}?(\d{4}-\d{2}-\d{2})/) ??
    leftRightText.match(/(\d{4}-\d{2}-\d{2})(?!\s*[（(][A-Za-z0-9]+[）)])/);
  const deliveryDate = deliveryDateMatch ? deliveryDateMatch[1] : null;

  const timeSlotMatch =
    deliveryBlock?.match(/(\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})/) ??
    leftRightText.match(/(\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2})/);
  const deliveryTimeSlot = timeSlotMatch ? normalizeSpaces(timeSlotMatch[1]) : null;

  const pickupBlock = extractBlockAfterLabel(
    leftRightLines,
    /取貨日期[:：\s]*/,
    /^(\d+\s+[A-Z]{2,4}|包裝顏色|送貨日期)/,
  );
  const pickupMatch =
    pickupBlock?.match(/(\d{4}-\d{2}-\d{2})(?:\s*[（(]([A-Za-z0-9]+)[）)])?/) ??
    leftRightText.match(/取貨日期[\s\S]{0,20}?(\d{4}-\d{2}-\d{2})(?:\s*[（(]([A-Za-z0-9]+)[）)])?/) ??
    leftRightText.match(/(\d{4}-\d{2}-\d{2})\s*[（(]([A-Za-z0-9]+)[）)]/);
  const pickupDate = pickupMatch ? pickupMatch[1] : null;
  const pickupBatch = pickupMatch?.[2] ?? null;

  const sortingZoneMatch =
    leftRightText.match(/\b(\d{1,3}\s+[A-Z]{2,4}(?:\s*\n?\s*[（(][^）)\n]+[）)])?)/) ??
    leftCombined.match(/\b(\d{1,3}\s+[A-Z]{2,4}\s*\n?\s*[（(][^）)\n]+[）)])/);
  const sortingZone = sortingZoneMatch ? normalizeSpaces(sortingZoneMatch[1]) : null;

  const districtMatch = leftRightLines.find(
    (line) =>
      /^[A-Z]{2,4}\s+[\u4e00-\u9fffA-Za-z]{2,12}$/.test(line) &&
      (!sortingZone || !sortingZone.includes(line)),
  );
  const deliveryDistrict = districtMatch ?? null;

  // 8. Picking List Items
  let items = parsePickingListFromRightColumn(rightTokens, splitX, page1Width);

  // Fallback if PDF had single-column flow
  if (items.length === 0) {
    const fallbackMatches = [...fullText.matchAll(/[（(]([A-Za-z0-9._/-]{2,64})[）)]\s*([^\n]+?)(?:\s+(\d{1,3}))?$/gm)];
    items = fallbackMatches.map((m, idx) => ({
      lineIndex: idx + 1,
      extractedSkuCode: m[1].trim(),
      rawName: normalizeSpaces(m[2]),
      quantity: m[3] ? Number.parseInt(m[3], 10) : 1,
    }));
  }

  if (!orderNo) warnings.push('未能自動識別訂單編號（Order No.），請手動核對並補填。');
  if (items.length === 0) warnings.push('未能從貨品詳情表擷取商品明細，請手動新增商品。');

  return {
    pageCount: doc.numPages,
    orderNo,
    waybillNo,
    merchantCode,
    storeName,
    deliveryCode,
    routeCode,
    packingColor,
    handlingTag,
    customerName,
    shippingAddress,
    deliveryDistrict,
    sortingZone,
    pickupDate,
    pickupBatch,
    deliveryDate,
    deliveryTimeSlot,
    orderDate,
    items,
    warnings,
    rawTextPreview: fullText.slice(0, 1500),
  };
};
