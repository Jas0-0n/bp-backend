# HKTV Mall 商戶訂單與產品 SKU 管理系統（bp-backend / hktvmall-oms）

專為 HKTV Mall 商戶設計的前後端分離管理後台（Monorepo），用於管理 **三級產品分類樹**、**產品 SKU 主檔（售價／成本價／毛利率／圖片）**、以及 **HKTV Mall 出貨運單 PDF 存檔與訂單對帳**。

> 📘 **新同事必看文件**：
> - **[新人快速上手指南（docs/ONBOARDING.md）](docs/ONBOARDING.md)** — 專案背景、目錄導覽、核心設計、全部 API 清單、開發規範與常見踩坑排解
> - **[互動式系統架構圖（docs/architecture.html）](docs/architecture.html)** — 瀏覽器直接開啟即可點選模組高亮上下游連線與職責說明

---

## 技術架構

| 層級 | 路徑 | 技術棧 |
| :--- | :--- | :--- |
| **Frontend** | `apps/web` | React 19 (Functional Components) + Vite + TypeScript (ES6) + Tailwind CSS v4 + shadcn/ui |
| **Backend** | `apps/api` | Node.js + TypeScript (ES6) + NestJS + Prisma ORM |
| **Shared** | `packages/shared` | 前後端共用 TypeScript DTO 與 Zod 驗證規則 |
| **Database** | Neon PostgreSQL | PostgreSQL（`DATABASE_URL` 連線池 + `DATABASE_URL_UNPOOLED` 遷移直連；亦附本機 `docker-compose.yml`） |
| **Storage** | `StorageService` | 統一檔案儲存抽象層，預設本機磁碟（`local`），可透過 `.env` 切換至 **GCP Cloud Storage (`gcs`)** |

---

## 本機開發環境需求

- **Node.js** LTS（建議 `v22+`）
- **pnpm**（`npm i -g pnpm`）
- **Neon CLI**（若使用雲端 Neon PostgreSQL：`npm i -g neon@latest`）或 **Docker Desktop**（若使用本機 Postgres）

---

## 如何在本機運行

### 1. 下載專案並安裝相依套件
```bash
git clone https://github.com/Jas0-0n/bp-backend.git
cd bp-backend
pnpm install
pnpm build:shared
```

### 2. 設定環境變數與資料庫

複製後端設定範本：
```bash
cp apps/api/.env.example apps/api/.env
```

依你的資料庫方式二選一：

* **方式 A：使用 Neon PostgreSQL（推薦，本專案預設）**
  1. 登入並拉取 Neon 環境變數到根目錄 `.env.local`（包含 `DATABASE_URL` 與 `DATABASE_URL_UNPOOLED`）：
     ```bash
     neon login
     neon env pull
     ```
  2. 套用資料表結構並匯入預設商戶與三級分類樹：
     ```bash
     pnpm db:generate
     pnpm db:deploy
     pnpm db:seed
     ```

* **方式 B：使用本機 Docker PostgreSQL**
  1. 啟動 Docker Desktop 後執行：
     ```bash
     pnpm db:up
     ```
  2. 於 `apps/api/.env` 取消註解本機 `DATABASE_URL` 與 `DATABASE_URL_UNPOOLED`，再執行：
     ```bash
     pnpm db:generate
     pnpm db:deploy
     pnpm db:seed
     ```

### 3. 啟動前後端開發伺服器

一次同時啟動前後端：
```bash
pnpm dev
```

*(或分開兩個終端機各自啟動：`pnpm dev:api` 與 `pnpm dev:web`)*

---

## 運行之後打開什麼鏈接？

啟動成功後，請直接在瀏覽器打開以下連結：

| 頁面 / 服務 | 網址 | 用途說明 |
| :--- | :--- | :--- |
| **管理後台首頁（Dashboard）** | http://localhost:5173/ | 檢視資料庫與儲存連線狀態、核心數據統計卡片 |
| **產品庫管理（SKU & 三級分類樹）** | http://localhost:5173/products | 新增／編輯／搜尋 SKU、上傳產品圖片、管理三級分類樹與毛利率 |
| **HKTV Mall 歷史訂單** | http://localhost:5173/orders | 商戶訂單列表、上傳與自動解析出貨單 PDF、內嵌預覽與三層 SKU 配對 |
| **後端 API 健康檢查** | http://localhost:3001/api/health | 檢查 NestJS、PostgreSQL 連線狀態與各資料表筆數 |
| **資料庫視覺化工具（Prisma Studio）** | http://localhost:5555/ | 另開終端機執行 `pnpm db:studio` 後即可像試算表般檢視資料庫 |

---

## 常用指令速查

| 指令 | 說明 |
| :--- | :--- |
| `pnpm dev` | 同時啟動前端（5173）與後端（3001）開發伺服器 |
| `pnpm dev:api` | 僅啟動 NestJS 後端（watch 模式） |
| `pnpm dev:web` | 僅啟動 Vite 前端（HMR 熱重載） |
| `pnpm build` | 依序建置 `packages/shared`、`apps/api`、`apps/web` |
| `pnpm db:generate` | 依 `schema.prisma` 重新產生 Prisma Client |
| `pnpm db:deploy` | 將 `prisma/migrations` 套用到 PostgreSQL |
| `pnpm db:seed` | 匯入預設商戶（`S2776001`）與 HKTV Mall 三級分類樹（可重複執行） |
| `pnpm db:studio` | 啟動本機 Prisma Studio（http://localhost:5555/） |

---

## 雲端儲存切換說明（Local ↔ Neon Object Storage S3 ↔ GCP Cloud Storage）

系統透過 `StorageService` 支援 3 種儲存驅動（檔案讀取均經短效 HMAC 簽章或 JWT 保護，禁止未授權存取）：

| `STORAGE_DRIVER` | 適用環境 | 所需環境變數 |
| :--- | :--- | :--- |
| **`local`**（預設） | 本機開發 | `LOCAL_UPLOAD_DIR=./uploads` |
| **`s3`**（推薦上雲） | **Neon Object Storage**（本專案已內建私有 `uploads` bucket）、Cloudflare R2、AWS S3 | `S3_BUCKET_NAME=uploads` ＋ `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_ENDPOINT_URL_S3` / `AWS_REGION`（已由 `neon init` 自動寫入 `.env.local`） |
| **`gcs`** | **GCP Cloud Storage** | `GCS_BUCKET_NAME` ＋ `GOOGLE_APPLICATION_CREDENTIALS`（或於 Cloud Run 直接掛載 Service Account IAM 權限） |

> ⚠️ **安全與私隱提醒（PDPO）**：`.env`、`.env.local`、`.neon`、`apps/api/secrets/` 與 `apps/api/uploads/` 皆已排除於 `.gitignore`。首次開啟後台（`/login`）時請建立你的管理員電郵與密碼，正式上線務必設定 32 字元以上的隨機 `JWT_SECRET`。

---

## 雲端正式部署指南

### 1. 後端部署（擇一：GCP Cloud Run / Render / Railway）
本專案根目錄已備妥多階段 [Dockerfile](apps/api/Dockerfile)（自動執行 `prisma migrate deploy` 後啟動 NestJS）與 [render.yaml](render.yaml)：

* **GCP Cloud Run（香港機房 `asia-east2`）**：
  ```bash
  gcloud run deploy hktvmall-oms-api \
    --source . \
    --region asia-east2 \
    --port 3001 \
    --allow-unauthenticated
  ```
  *(使用 `apps/api/Dockerfile` 建置，並設定下方環境變數)*
* **Render**：於 Render Dashboard 選擇 **New → Blueprint**，連結此 GitHub Repo 即可自動讀取 `render.yaml` 部署至新加坡節點。
* **Railway**：新增 Service 連結此 Repo，於 Settings 指定 Dockerfile Path 為 `apps/api/Dockerfile`。

**後端必填環境變數**：
`DATABASE_URL`、`DATABASE_URL_UNPOOLED`、`JWT_SECRET`、`CORS_ORIGIN`（填入 Vercel 網址）、`STORAGE_DRIVER`（`s3` 或 `gcs`）及對應的儲存金鑰。

### 2. 前端部署（Vercel）
1. 至 Vercel 匯入此 GitHub Repo，將 **Root Directory** 設為 `apps/web`（已內建 [vercel.json](apps/web/vercel.json) 處理 SPA 路由）。
2. 設定 Build Command：`cd ../.. && pnpm build:shared && pnpm --filter @hktvmall-oms/web build`；Output Directory：`dist`。
3. 新增環境變數：`VITE_API_BASE_URL=https://你的後端網址/api`。
4. 部署完成後，把產生的 Vercel 網址填入後端 `CORS_ORIGIN` 即可使用！

---

## 5 Stage 開發進度

- [x] **Stage 1**：Monorepo 環境建置、Neon PostgreSQL 串接、5 表商戶 Schema（含三級分類樹與成本價）及 shadcn/ui 後台外殼
- [x] **Stage 2**：`StorageService` 抽象層、三級分類樹 CRUD、產品 SKU 管理（含售價／成本／毛利率）與產品圖片上傳
- [x] **Stage 3**：HKTV Mall 商戶歷史訂單管理、Upload PDF 與內嵌預覽、營收毛利儀表板
- [x] **Stage 4**：出貨運單 PDF 自動解析（括號前綴 SKU 精準配對與歷史回溯配對）
- [x] **Stage 5**：強制登入保護（PDPO 私隱防護 + 短效簽章檔案預覽）、三模式雲端儲存（Local / Neon S3 / GCP GCS）與雲端部署配置（Vercel + Cloud Run / Render / Railway）
