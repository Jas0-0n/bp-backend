# HKTV Mall 訂單管理系統（bp-backend / hktvmall-oms）

個人用的 HKTV Mall 訂單與產品 SKU 管理後台系統（Monorepo 前後端分離架構）。

## 技術架構

- **Frontend (`apps/web`)**：React + Vite + TypeScript + Tailwind CSS + shadcn/ui
- **Backend (`apps/api`)**：Node.js + TypeScript + NestJS + Prisma ORM
- **Shared (`packages/shared`)**：前後端共用 TypeScript 型別與 Zod 驗證規則
- **Database**：PostgreSQL（本機可用 Docker Compose，雲端部署用 Neon）
- **Storage**：`StorageService` 抽象層（本機 Local Disk ↔ GCP Cloud Storage）

## 本機開發啟動

### 1. 安裝依賴並建置共用型別
```bash
pnpm install
pnpm build:shared
```

### 2. 啟動 PostgreSQL 並建立資料表
方式 A（本機 Docker）：
```bash
pnpm db:up
pnpm db:generate
pnpm db:migrate
```
方式 B（Neon PostgreSQL）：
將 `apps/api/.env` 的 `DATABASE_URL` 換成 Neon 連線字串後執行：
```bash
pnpm db:generate
pnpm db:migrate
```

### 3. 啟動前後端開發伺服器
```bash
pnpm dev
```
- 前端後台：`http://localhost:5173`
- 後端 API：`http://localhost:3001/api/health`
