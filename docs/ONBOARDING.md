# 新人快速上手指南（Developer Onboarding Guide）

歡迎加入 **HKTV Mall 商戶訂單與產品 SKU 管理系統（`hktvmall-oms` / `bp-backend`）**！  
這份文件是專為剛加入專案的同事設計，幫助你在 **30 分鐘內** 搞懂業務脈絡、看懂架構、把系統在本機跑起來，並知道改動程式碼與排錯的正確方式。

> 💡 **建議閱讀第一步**：先用瀏覽器打開互動式系統架構圖 [docs/architecture.html](./architecture.html)，滑鼠移到各模組上點一點，30 秒就能建立整套系統的全局地圖！

---

## 目錄

1. [專案簡介與業務背景](#1-專案簡介與業務背景)
2. [技術棧與目錄結構導覽](#2-技術棧與目錄結構導覽)
3. [10 分鐘本機啟動（Quick Start）](#3-10-分鐘本機啟動quick-start)
4. [核心設計與關鍵業務邏輯](#4-核心設計與關鍵業務邏輯)
5. [後端 API 端點速查表](#5-後端-api-端點速查表)
6. [開發規範與常見開發工作流](#6-開發規範與常見開發工作流)
7. [環境變數與正式上線部署](#7-環境變數與正式上線部署)
8. [常見坑點排解（Troubleshooting）與已知項目](#8-常見坑點排解troubleshooting與已知項目)

---

## 1. 專案簡介與業務背景

### 我們在做什麼？
本系統是給 **HKTV Mall 商戶**（預設商戶：`S2776001 — 飲勝 Wine & Spirits`）使用的內部後台管理系統，解決日常營運四個核心痛點：

1. **出貨運單 PDF 集中存檔與檢視**：把散落各處的 HKTV Mall 運單 PDF 統一保存，並支援在訂單詳情頁「左明細、右原版 PDF」即時預覽。
2. **運單自動解析建單**：拖曳上傳一份運單 PDF（一份 PDF 對應一張訂單），後端自動抽出訂單號、運單號、收件人、取送貨日期時段與購買品項。
3. **三級分類樹與產品 SKU 主檔**：對齊 HKTV Mall 前台三層分類（例如：`超級市場 > 酒類 > 啤酒`），集中管理每個 SKU 的預設售價、成本價（`costPrice`）、毛利率、商品圖與歷史品名別名。
4. **營收與毛利估算**：訂單明細自動配對 SKU 後，自動帶入單價與成本價並鎖定歷史快照，在儀表板即時彙整營業額、預估毛利與待補配對 SKU 數量。

---

## 2. 技術棧與目錄結構導覽

專案採用 **pnpm Monorepo**，前後端統一使用 **TypeScript（ES6 風格）** 並共用同一份資料驗證契約：

| 層級 | 套件 / 路徑 | 技術棧 | 一句話職責 |
| :--- | :--- | :--- | :--- |
| **Frontend** | `apps/web` | React 19 + Vite 6 + Tailwind CSS v4 + shadcn/ui | 營運同事操作的管理後台（SPA） |
| **Backend** | `apps/api` | Node.js + NestJS 11 + Prisma ORM 6 | 業務邏輯、權限守衛、PDF 解析、檔案串流 |
| **Shared** | `packages/shared` | TypeScript + Zod（純 `tsc` 輸出 CJS/ESM） | 前後端共用的型別定義與表單／API 驗證規則 |
| **Database** | Neon PostgreSQL | PostgreSQL（連線池查詢 + 直連遷移） | 儲存 6 張核心關聯表（另附 Docker 本機備案） |
| **Storage** | `StorageService` | `local` / `gcs` / `s3` 三驅動抽象層 | 儲存運單 PDF（≤15MB）與產品圖（≤5MB） |

### 關鍵檔案導覽（去哪裡改東西？）

```text
hktvmall-oms/
├── docs/
│   ├── architecture.html        # 互動式系統架構圖（瀏覽器直接開啟）
│   └── ONBOARDING.md            # 本文件（新人上手手冊）
├── packages/shared/src/
│   ├── schemas.ts               # ★ 所有 Zod 驗證規則（前後端共用）
│   └── types.ts                 # ★ 前後端共用 DTO / Response 型別
├── apps/api/
│   ├── Dockerfile               # 正式部署容器設定（自動執行 prisma migrate deploy）
│   ├── prisma/
│   │   ├── schema.prisma        # ★ 資料庫 6 張核心表定義
│   │   ├── migrations/          # SQL 遷移紀錄
│   │   └── seed.ts              # 預設商戶（S2776001）與三級分類樹種子資料
│   └── src/
│       ├── main.ts              # 全域前綴 /api、CORS 與 Port 設定
│       ├── app.module.ts        # 根模組掛載點
│       ├── auth/                # ★ 全域 JwtAuthGuard、scrypt 雜湊、HS256 JWT、HMAC 檔案簽名
│       ├── orders/
│       │   ├── orders.service.ts       # 訂單 CRUD、3 層 SKU 配對、別名學習、回溯配對
│       │   └── waybill-pdf.parser.ts   # ★ 座標切欄 HKTV Mall 運單 PDF 解析器
│       ├── products/            # 產品 SKU CRUD、子分類樹篩選、圖片上傳
│       ├── categories/          # 三級分類樹（level / parentId / path）CRUD
│       ├── stores/              # 商戶店舖 API
│       ├── dashboard/           # 儀表板彙總統計 API
│       ├── storage/             # ★ StorageService（local / gcs / s3）與 FilesController
│       └── health/              # GET /api/health 健康檢查
├── apps/web/src/
│   ├── App.tsx                  # 路由表（/login、/、/orders、/products）與 RequireAuth
│   ├── contexts/AuthContext.tsx # 登入狀態、Bearer Token 與首次初始化狀態管理
│   ├── lib/api.ts               # ★ 統一 API 呼叫封裝、自動附帶 JWT 與 resolveFileUrl()
│   ├── pages/
│   │   ├── LoginPage.tsx        # 登入頁 ＋ 首次部署建立管理員精靈
│   │   ├── DashboardPage.tsx    # 營運儀表板與系統健康狀態
│   │   ├── OrdersPage.tsx       # 歷史訂單列表、篩選、一鍵回溯配對
│   │   └── ProductsPage.tsx     # 產品 SKU 列表 ＋ 三級分類樹分頁
│   └── components/
│       ├── orders/OrderFormDialog.tsx     # 拖曳上傳解析 PDF ＋ 現場快速建 SKU
│       ├── orders/OrderDetailDrawer.tsx   # 左右分割訂單詳情與內嵌 PDF 預覽
│       └── products/                      # CategoryCascader、CategoryTreeTab、ProductFormDialog
├── docker-compose.yml           # 本機備用 PostgreSQL 容器
├── render.yaml                  # Render Blueprint 一鍵部署檔
└── package.json                 # Monorepo 常用指令入口
```

---

## 3. 10 分鐘本機啟動（Quick Start）

### 前置需求
- **Node.js** LTS（建議 `v22+`）
- **pnpm** `v10+`（`npm install -g pnpm`）
- 資料庫二選一：**Neon CLI**（`npm install -g neon@latest`，團隊預設）或 **Docker Desktop**

### 啟動步驟

```bash
# 1. Clone 專案並安裝相依套件
git clone https://github.com/Jas0-0n/bp-backend.git
cd bp-backend
pnpm install

# 2. 先編譯共用型別套件（重要！前後端都依賴它）
pnpm build:shared

# 3. 準備後端設定檔（勿將 .env 提交到 Git）
cp apps/api/.env.example apps/api/.env
```

接著選擇資料庫連線方式：

#### 方式 A：連接團隊雲端 Neon PostgreSQL（推薦）
```bash
neon login
neon env pull          # 自動將連線字串寫入根目錄 .env.local
pnpm db:generate       # 產生 Prisma Client
pnpm db:deploy         # 套用最新資料庫遷移
pnpm db:seed           # 匯入預設商戶與三級分類（可重複執行，冪等安全）
```

#### 方式 B：使用本機 Docker PostgreSQL（獨立開發測試）
```bash
pnpm db:up             # 啟動本機 Postgres 容器
# 打開 apps/api/.env 填入本機 DATABASE_URL 與 DATABASE_URL_UNPOOLED 後執行：
pnpm db:generate
pnpm db:deploy
pnpm db:seed
```

#### 啟動前後端伺服器
```bash
pnpm dev
# 或分開兩個終端機各自執行：pnpm dev:api 與 pnpm dev:web
```

### 啟動後打開哪些連結？

| 服務 / 頁面 | 本機網址 | 說明 |
| :--- | :--- | :--- |
| **登入 / 首次建立管理員** | `http://localhost:5173/login` | 資料庫尚無帳號時會自動顯示「首次初始化管理員」畫面 |
| **營運儀表板（Dashboard）** | `http://localhost:5173/` | 檢視訂單總額、預估毛利、系統與儲存驅動狀態 |
| **HKTV Mall 歷史訂單** | `http://localhost:5173/orders` | 上傳解析 PDF、新增／檢視訂單、內嵌 PDF 預覽 |
| **產品庫 & 三級分類樹** | `http://localhost:5173/products` | 維護 SKU 售價／成本價／毛利率、商品圖片與三級分類 |
| **後端健康檢查 API** | `http://localhost:3001/api/health` | 檢查資料庫連線、各表筆數與目前啟用的儲存驅動 |
| **Prisma Studio（資料庫檢視）** | `http://localhost:5555/` | 另開終端機執行 `pnpm db:studio` 開啟試算表式資料庫介面 |

> 🔐 **開發帳號取得方式**：若連上團隊共用 Neon 資料庫，請向專案負責人索取測試管理員帳號（文件與 Git 倉庫內絕不存放明文密碼）；若是自己全新本機資料庫，直接打開 `/login` 建立即可。

---

## 4. 核心設計與關鍵業務邏輯

這一段是新人最容易問「為什麼當初這樣設計？」的四個核心機制：

### 4.1 資料庫 6 張核心表與「歷史快照隔離」原則

完整定義位於 [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma)：

| 資料表 | 用途 | 關鍵設計重點 |
| :--- | :--- | :--- |
| `users` | 後台管理員帳號 | 存 `email`、`passwordHash`（`scrypt` 雜湊）、`role` |
| `stores` | 商戶店舖 | 以 `merchantCode` 唯一識別（例如 `S2776001`），預留未來多店擴充 |
| `categories` | 三級商品分類樹 | 透過 `level`（1~3）、`parentId` 自關聯與 `path`（如 `/cat1/cat2/cat3/`）支援整棵子樹快速篩選 |
| `products` | 產品 SKU 主檔 | `skuCode` 唯一鍵、售價 `defaultPrice`、成本價 `costPrice`、商品圖 `imageKey`、`hktvAliases`（自動學習別名陣列） |
| `orders` | HKTV Mall 運單主表 | 記錄 `orderNo`、`waybillNo`、路線/包裝色、取送貨日期時段、總額、`priceStatus`（`UNMATCHED` / `PARTIAL` / `MATCHED` / `CONFIRMED`）、`pdfKey` 與 `rawExtractedData` |
| `order_items` | 訂單商品明細 | 記錄 `extractedSkuCode`、`rawName`、`quantity`，以及下單當下的 **`unitPrice`、`costPrice`、`subtotal`** |

> ⚠️ **必懂設計原則 — 快照 vs 即時同步**：
> - **價格／成本走快照**：建單或配對當下，會把售價與成本複製進 `order_items`。日後產品漲價或進貨成本調整時，**不會改壞過去歷史訂單的營收與毛利帳目**。
> - **品名／分類走即時關聯**：`order_items.productId` 指向 `products`，因此修正產品名稱或分類歸屬時，介面查詢會同步呈現最新的標準品名與分類。

---

### 4.2 HKTV Mall 運單 PDF 解析與三層 SKU 配對引擎

核心程式碼位於 [apps/api/src/orders/waybill-pdf.parser.ts](../apps/api/src/orders/waybill-pdf.parser.ts) 與 [apps/api/src/orders/orders.service.ts](../apps/api/src/orders/orders.service.ts)：

1. **座標切欄解析（Coordinate-Aware Parsing）**：
   - 使用 `pdfjs-dist@3.11.174` 搭配 `cmaps` 處理中英混排字型，讀取每個文字塊的 `(x, y)` 座標。
   - 依 HKTV Mall 商戶運單左右雙欄版面切分出：左欄物流／收件人／訂單號資訊，以及右欄商品清單（序號、貨品詳情、數量），支援中英雙語、純中文與純英文欄位標籤。
2. **三層自動 SKU 配對流程**：
   - **第 1 層 `EXACT_SKU`**：優先從貨品名稱開頭的括號擷取商戶自編碼（例如 `(1145_275mLx6)BAR PACIFIC...` → `1145_275mLx6`），精準比對 `products.skuCode`。
   - **第 2 層 `ALIAS`**：比對各產品累積的 `hktvAliases` 別名清單。
   - **第 3 層 `NAME`**：以標準化後的品名進行模糊／包含比對。
3. **重複單號防呆與別名自學**：
   - 解析回應會檢查該 `orderNo` / `waybillNo` 是否已存在資料庫，避免重複建單。
   - 若運單上商品未命中，營運同事手動指定正確 SKU 並勾選記住別名（`rememberAliases`）後，系統會把運單原始字串寫入 `products.hktvAliases`，下次就會自動命中。
   - 若先建了訂單、日後才補建產品 SKU，可在 `/orders` 點擊「回溯配對未配對 SKU」（呼叫 `POST /api/orders/rematch-unmatched`），自動補齊歷史訂單的 SKU、價格與毛利。

---

### 4.3 安全驗證模型與 30 分鐘限時簽名檔案串流

核心程式碼位於 `apps/api/src/auth/` 與 [apps/api/src/storage/files.controller.ts](../apps/api/src/storage/files.controller.ts)：

- **Fail-Closed 全域守衛**：`JwtAuthGuard` 註冊為 NestJS `APP_GUARD`，**預設攔截所有 API**。任何新寫的 Controller 自動受 JWT 保護；只有明確加上 `@Public()` 裝飾器的端點（如登入、健康檢查、簽名檔案串流）才允許未帶 JWT 進入。
- **零外部加密套件依賴**：使用 Node.js 內建 `node:crypto` 實作 `scrypt` 密碼加鹽雜湊（抗彩虹表與定時攻擊比對）與 HS256 JWT 簽發驗證。
- **為什麼檔案需要 HMAC 短效簽名（`?exp=...&sig=...`）？**
  - 運單 PDF 包含收件人姓名與地址（涉及香港 PDPO 私隱），絕不能做成公開 URL。
  - 但瀏覽器原生的 `<img src="...">` 與 `<iframe src="...">`（內嵌預覽 PDF）無法自動夾帶 `Authorization: Bearer <token>` Header。
  - 因此後端在回傳訂單與產品 DTO 時，會動態為該筆檔案簽發一組 **30 分鐘有效、綁定單一檔案路徑 `key` 的 HMAC 簽名網址**（例如 `/api/files/orders/xxx.pdf?exp=...&sig=...`）；`FilesController` 驗簽通過後才從儲存層串流回傳，並設定 `Cache-Control: private`。

---

### 4.4 檔案儲存抽象層（`StorageService`）

核心程式碼位於 `apps/api/src/storage/`：

業務層（`OrdersService`、`ProductsService`、`FilesController`）**只呼叫 `StorageService`**，完全不直接依賴磁碟或雲端 SDK。透過環境變數 `STORAGE_DRIVER` 即可無縫切換三種實作：

- `local`（`LocalStorageDriver`）：存於本機 `apps/api/uploads/`（預設開發模式）
- `gcs`（`GcsStorageDriver`）：存於 Google Cloud Storage 私有 Bucket（**推薦正式環境，香港區 `asia-east2`**）
- `s3`（`S3StorageDriver`）：相容 AWS S3 / Cloudflare R2 / Neon Object Storage（使用 `@aws-sdk/client-s3`，已啟用 `forcePathStyle` 與 `WHEN_REQUIRED` checksum）

---

## 5. 後端 API 端點速查表

所有 API 統一掛載在 `/api` 前綴下（本機預設 `http://localhost:3001/api`），請求 Body 皆透過 `ZodValidationPipe` 驗證。

### 公開與認證端點（Health & Auth）

| Method | Path | 權限 | 說明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | `@Public` | 檢查資料庫連線、各表筆數與目前儲存驅動 |
| `GET` | `/api/auth/status` | `@Public` | 查詢系統是否已完成首位管理員初始化 |
| `POST` | `/api/auth/setup` | `@Public` | 建立首位管理員帳號（僅在 `users` 為空時生效） |
| `POST` | `/api/auth/login` | `@Public` | 登入並取得 Bearer JWT |
| `GET` | `/api/auth/me` | JWT | 取得目前登入管理員資訊 |
| `PATCH` | `/api/auth/password` | JWT | 修改目前管理員密碼 |

### 儀表板、商戶、分類與產品（Dashboard / Stores / Categories / Products）

| Method | Path | 權限 | 說明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | JWT | 取得訂單統計、總營收、預估毛利與近期訂單 |
| `GET` / `POST` | `/api/stores` | JWT | 查詢／新增商戶店舖 |
| `GET` | `/api/categories?tree=true` | JWT | 取得三級分類清單（加 `tree=true` 回傳巢狀樹結構） |
| `POST` / `PATCH` / `DELETE` | `/api/categories(/:id)` | JWT | 新增／修改／刪除分類節點 |
| `GET` | `/api/products` | JWT | 分頁搜尋產品 SKU（支援 `search`、`categoryId` 整棵子樹篩選、`isActive`） |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/products(/:id)` | JWT | 單筆查詢／新增／更新／刪除產品 SKU |
| `POST` / `DELETE` | `/api/products/:id/image` | JWT | 上傳（上限 **5MB**）或移除商品圖片 |

### 訂單、PDF 解析與檔案串流（Orders & Files）

| Method | Path | 權限 | 說明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/orders/parse-pdf` | JWT | 上傳 HKTV Mall 運單 PDF（上限 **15MB**），回傳解析結果、3 層 SKU 配對與重複檢查 |
| `POST` | `/api/orders/rematch-unmatched` | JWT | 全系統回溯重新配對所有未配對明細 |
| `POST` | `/api/orders/:id/rematch` | JWT | 單筆訂單重新配對未配對明細 |
| `GET` | `/api/orders` | JWT | 多條件分頁查詢（關鍵字、狀態、配對狀態、商戶、有無 PDF、日期區間） |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/orders(/:id)` | JWT | 單筆詳情／建立／編輯／刪除訂單 |
| `PATCH` | `/api/orders/:id/status` | JWT | 快速切換訂單狀態（`PENDING_PICKUP` → `SHIPPED` → `DELIVERED` 等） |
| `POST` / `DELETE` | `/api/orders/:id/pdf` | JWT | 補傳／更換（上限 **15MB**）或移除訂單 PDF |
| `GET` | `/api/files/:folder/:filename` | JWT 或 HMAC 簽名 | 安全串流回傳 `orders` / `products` 檔案（支援 `?download=1&name=...` 強制下載） |

---

## 6. 開發規範與常見開發工作流

### 團隊程式碼規範（請務必遵守）
1. **TypeScript 一律採 ES6 風格**：優先使用 `const`、箭頭函式（Arrow Functions）、解構賦值、Template Literals 與 ESM `import/export`。
2. **React 一律採 Functional Components**：不使用 Class Component，UI 基礎元件優先複用 `apps/web/src/components/ui/`（shadcn/ui）。
3. **單一型別來源原則**：只要 API 請求或回應結構有異動，**先改 `packages/shared/src/schemas.ts` / `types.ts`**，執行 `pnpm build:shared`，再改前後端程式碼。
4. **Commit Message 格式**：採用清楚的 bullet-point 條列本次完成內容，方便 code review 與版本追蹤。
5. **敏感資料零入庫**：嚴禁將 `.env`、`.env.local`、資料庫連線字串、JWT Secret、GCP Service Account JSON、ngrok Authtoken 或管理員密碼提交進 Git 或貼在公開文件。

### 常見開發操作手冊

#### 情境 A：修改共用型別或驗證規則
```bash
# 1. 編輯 packages/shared/src/schemas.ts 或 types.ts
# 2. 重新編譯 shared 套件
pnpm build:shared
# 3. 驗證整個 Monorepo 建置無型別錯誤
pnpm build
```

#### 情境 B：修改資料庫 Schema（新增欄位或表）
```bash
# 1. 編輯 apps/api/prisma/schema.prisma
# 2. 在 apps/api/prisma/migrations/ 建立對應 SQL migration（或使用 prisma migrate dev）
# 3. 若 Windows 本機正在跑 dev:api，請先暫停 dev:api 以免鎖住 query engine DLL
pnpm db:deploy
pnpm db:generate
# 4. 重新啟動 pnpm dev:api
```

#### 情境 C：臨時分享本機進度給同事測試（ngrok）
本機前端 Vite（`apps/web/vite.config.ts`）已設定 `host: true`、`allowedHosts: true`，並將 `/api` 自動代理至 `http://localhost:3001`。  
因此只要先跑起 `pnpm dev`，再於另一個終端機將 `5173` 反向代理出去即可（需先自行配置個人 ngrok authtoken）：
```bash
ngrok http 5173
```

---

## 7. 環境變數與正式上線部署

### 環境變數總覽

| 變數名稱 | 位置 | 必填 | 說明 |
| :--- | :--- | :---: | :--- |
| `DATABASE_URL` | 根目錄 `.env.local` / 後端 | ✅ | PostgreSQL 連線池連線字串（執行期查詢用） |
| `DATABASE_URL_UNPOOLED` | 根目錄 `.env.local` / 後端 | ✅ | PostgreSQL 直連字串（`prisma migrate` 遷移用） |
| `JWT_SECRET` | `apps/api/.env` | ✅（正式） | 32 字元以上隨機密鑰，用於簽發 JWT 與檔案 HMAC |
| `PORT` | `apps/api/.env` | 選填 | 後端監聽埠號，預設 `3001` |
| `CORS_ORIGIN` | `apps/api/.env` | ✅（正式） | 允許的前端來源，多組以逗號分隔（如 Vercel 網址） |
| `STORAGE_DRIVER` | `apps/api/.env` | 選填 | `local`（預設）\| `gcs` \| `s3` |
| `LOCAL_UPLOAD_DIR` | `apps/api/.env` | `local` 時 | 本機檔案目錄，預設 `./uploads` |
| `GCS_BUCKET_NAME` | `apps/api/.env` | `gcs` 時 | GCP Cloud Storage 私有 Bucket 名稱 |
| `GOOGLE_APPLICATION_CREDENTIALS` | `apps/api/.env` | 本機 `gcs` | GCP Service Account JSON 路徑（Cloud Run 上線可改掛 IAM，免金鑰檔） |
| `S3_BUCKET_NAME` + `AWS_*` | `apps/api/.env` / `.env.local` | `s3` 時 | S3 相容儲存桶名稱、Endpoint、Region 與金鑰 |
| `VITE_API_BASE_URL` | `apps/web`（Vercel） | ✅（正式） | 正式環境後端 API 完整網址（須含 `/api` 結尾）；本機開發留空即可 |

### 正式部署推薦架構
1. **前端（Vercel）**：Root Directory 設為 `apps/web`（已內建 `vercel.json` 處理 SPA fallback），Build Command 設為 `cd ../.. && pnpm build:shared && pnpm --filter @hktvmall-oms/web build`，Output Directory 設為 `dist`，並填入 `VITE_API_BASE_URL`。
2. **後端（GCP Cloud Run 香港區 `asia-east2` / Render / Railway）**：直接使用 [apps/api/Dockerfile](../apps/api/Dockerfile)（啟動容器前會自動執行 `prisma migrate deploy`）或 [render.yaml](../render.yaml)，設定上述環境變數並把 Vercel 網址加入 `CORS_ORIGIN`。
3. **檔案儲存**：正式上線時務必將 `STORAGE_DRIVER` 從 `local` 切換至 `gcs`（建議香港區私有 Bucket）或 `s3`，避免容器重啟導致本機暫存檔遺失。

---

## 8. 常見坑點排解（Troubleshooting）與已知項目

這些都是專案建置過程中實際遇過的問題，先看這裡可以幫你省下好幾個小時：

1. **Windows 執行 `pnpm` 被 PowerShell ExecutionPolicy 攔截**
   - **現象**：出現 `無法載入檔案 pnpm.ps1，因為這個系統上已停用指令碼執行`。
   - **解法**：指令改用 `pnpm.cmd`（例如 `pnpm.cmd dev`、`pnpm.cmd build`），或在系統設定允許執行本機腳本。
2. **Windows 上 Rollup 原生模組載入錯誤（`ERR_DLOPEN_FAILED`）**
   - **背景**：部分 Windows 企業防毒／應用程式控制會攔截 `@rollup/rollup-win32-x64-msvc`。
   - **解法**：根目錄 `package.json` 已透過 `pnpm.overrides` 鎖定 `"rollup": "npm:@rollup/wasm-node@^4.40.0"`，且 `packages/shared` 刻意採純 `tsc` 編譯；**請勿隨意移除該 override**。
3. **執行 `pnpm db:generate` 出現 `EPERM: operation not permitted, rename ... query_engine-windows.dll.node`**
   - **原因**：背景執行的 `pnpm dev:api` 正在載入該 Prisma DLL 檔，導致 Windows 無法覆寫。
   - **解法**：先停止 `dev:api` → 執行 `pnpm db:generate` → 再重新啟動 `dev:api`。
4. **改了 `packages/shared` 但前端／後端編譯報錯或沒生效**
   - **解法**：先在根目錄執行 `pnpm build:shared` 重新產出 `dist/`。
5. **已經在網頁上傳 PDF，為什麼在 GCP Cloud Storage Bucket 看不到檔案？**
   - **原因**：預設開發設定是 `STORAGE_DRIVER=local`，檔案目前存在本機 `apps/api/uploads/orders/`，尚未連接 GCP。
   - **解法**：要存進 GCP Bucket 時，將 `apps/api/.env` 改為 `STORAGE_DRIVER=gcs`、設定 `GCS_BUCKET_NAME` 與 Service Account 憑證後重啟後端。
6. **香港網路環境本機直連 Neon Object Storage S3 回傳 HTTP 403**
   - **現象**：即使使用正確憑證，從香港本地 IP 直連部分 S3 Endpoint 可能觸發上游 WAF 403。
   - **建議**：本機開發維持 `STORAGE_DRIVER=local`；正式雲端優先選用 **GCP Cloud Storage（`asia-east2` 香港區）**，或將後端部署於海外機房再接 S3。
7. **目前已知待微調事項（Known Quirks）**
   - **部分英文品名運單首字元裁切**：在極少數 HKTV Mall 英文貨品詳情運單上，品名最左側字元可能因 `waybill-pdf.parser.ts` 的 `detailsMinX` 欄位切線微偏而略為裁切（例如 `Jasmine...` 截成 `asmine...`）。後續優化解析器時可優先從該切欄邊界著手調整。
   - **雲端儲存切換排程**：目前預設開發流程仍為 `local`，GCP Bucket 已建立待後續正式串接。

---

## 相關文件

- [互動式系統架構圖（docs/architecture.html）](./architecture.html)
- [專案首頁與快速指令（README.md）](../README.md)
- [資料庫 Schema 定義（apps/api/prisma/schema.prisma）](../apps/api/prisma/schema.prisma)
