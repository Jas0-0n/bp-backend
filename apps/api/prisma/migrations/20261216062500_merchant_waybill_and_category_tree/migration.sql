-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PICKUP', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED');

-- CreateEnum
CREATE TYPE "PriceStatus" AS ENUM ('UNMATCHED', 'PARTIAL', 'MATCHED', 'CONFIRMED');

-- DropIndex
DROP INDEX "categories_name_key";

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "code" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "level" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "path" TEXT NOT NULL DEFAULT '/',
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "costPrice" DECIMAL(10,2),
ADD COLUMN     "extractedSkuCode" TEXT,
ADD COLUMN     "lineIndex" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "unitPrice" DROP NOT NULL,
ALTER COLUMN "subtotal" DROP NOT NULL;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "customerName" TEXT,
ADD COLUMN     "deliveryCode" TEXT,
ADD COLUMN     "deliveryDate" TIMESTAMP(3),
ADD COLUMN     "deliveryDistrict" TEXT,
ADD COLUMN     "deliveryTimeSlot" TEXT,
ADD COLUMN     "handlingTag" TEXT,
ADD COLUMN     "packingColor" TEXT,
ADD COLUMN     "pickupBatch" TEXT,
ADD COLUMN     "pickupDate" TIMESTAMP(3),
ADD COLUMN     "priceStatus" "PriceStatus" NOT NULL DEFAULT 'UNMATCHED',
ADD COLUMN     "rawExtractedData" JSONB,
ADD COLUMN     "routeCode" TEXT,
ADD COLUMN     "shippingAddress" TEXT,
ADD COLUMN     "sortingZone" TEXT,
ADD COLUMN     "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_PICKUP',
ADD COLUMN     "storeId" TEXT,
ADD COLUMN     "waybillNo" TEXT,
ALTER COLUMN "orderDate" DROP NOT NULL,
ALTER COLUMN "totalAmount" DROP NOT NULL;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "costPrice" DECIMAL(10,2);

-- CreateTable
CREATE TABLE "stores" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'HKTVMALL',
    "merchantCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stores_merchantCode_key" ON "stores"("merchantCode");

-- CreateIndex
CREATE UNIQUE INDEX "categories_code_key" ON "categories"("code");

-- CreateIndex
CREATE INDEX "categories_parentId_idx" ON "categories"("parentId");

-- CreateIndex
CREATE INDEX "categories_level_idx" ON "categories"("level");

-- CreateIndex
CREATE INDEX "categories_path_idx" ON "categories"("path");

-- CreateIndex
CREATE UNIQUE INDEX "categories_parentId_name_key" ON "categories"("parentId", "name");

-- CreateIndex
CREATE INDEX "order_items_extractedSkuCode_idx" ON "order_items"("extractedSkuCode");

-- CreateIndex
CREATE UNIQUE INDEX "orders_waybillNo_key" ON "orders"("waybillNo");

-- CreateIndex
CREATE INDEX "orders_storeId_idx" ON "orders"("storeId");

-- CreateIndex
CREATE INDEX "orders_pickupDate_idx" ON "orders"("pickupDate");

-- CreateIndex
CREATE INDEX "orders_deliveryDate_idx" ON "orders"("deliveryDate");

-- CreateIndex
CREATE INDEX "orders_status_idx" ON "orders"("status");

-- CreateIndex
CREATE INDEX "products_brand_idx" ON "products"("brand");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
