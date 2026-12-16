# HKTV Mall 商戶訂單與產品 SKU 管理系統（bp-backend / hktvmall-oms）

專為 HKTV Mall 商戶設計的前後端分離管理後台（Monorepo），用於管理 **三級產品分類樹**、**產品 SKU 主檔（售價／成本價／毛利率／圖片）**、以及 **HKTV Mall 出貨運單 PDF 存檔與訂單對帳**。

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
| **HKTV Mall 歷史訂單** | http://localhost:5173/orders | 商戶訂單列表、上傳與預覽出貨單 PDF（Stage 3 上線） |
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

## 雲端儲存切換說明（Local ↔ GCP Cloud Storage）

系統預設將產品圖片與訂單 PDF 存放在本機 `apps/api/uploads/`（已加入 `.gitignore`）。
日後切換至 **GCP Cloud Storage** 時，只需在 `apps/api/.env` 設定：

```env
STORAGE_DRIVER=gcs
GCS_BUCKET_NAME=你的私密Bucket名稱
GOOGLE_APPLICATION_CREDENTIALS=./secrets/gcp-key.json
```

> ⚠️ **安全提醒**：`.env`、`.env.local`、`.neon`、`apps/api/secrets/` 與 `apps/api/uploads/` 皆已排除於 `.gitignore`，切勿將任何資料庫連線字串、GCP JSON 金鑰或含客戶資料的訂單 PDF 提交至 Git。

---

## 5 Stage 開發進度

- [x] **Stage 1**：Monorepo 環境建置、Neon PostgreSQL 串接、5 表商戶 Schema（含三級分類樹與成本價）及 shadcn/ui 後台外殼
- [x] **Stage 2**：`StorageService` 抽象層、三級分類樹 CRUD、產品 SKU 管理（含售價／成本／毛利率）與產品圖片上傳
- [x] **Stage 3**：HKTV Mall 商戶歷史訂單管理、Upload PDF 與內嵌預覽、營收毛利儀表板
- [ ] **Stage 4**：出貨運單 PDF 自動解析（括號前綴 SKU 精準配對與歷史回溯配對）
- [ ] **Stage 5**：後台登入保護（PDPO 私隱防護）、GCP Cloud Storage 切換與雲端正式部署（Vercel + Cloud Run）
