import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type {
  CreateProductInput,
  PaginatedProductsResponse,
  ProductDto,
  UpdateProductInput,
} from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async buildCategoryBreadcrumbMap(): Promise<Map<string, string>> {
    const categories = await this.prisma.category.findMany({
      select: { id: true, name: true, parentId: true },
    });
    const byId = new Map(categories.map((c) => [c.id, c]));
    const breadcrumbs = new Map<string, string>();

    for (const cat of categories) {
      const names: string[] = [];
      let cur: (typeof categories)[number] | undefined = cat;
      let guard = 0;
      while (cur && guard < 10) {
        names.unshift(cur.name);
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        guard++;
      }
      breadcrumbs.set(cat.id, names.join(' > '));
    }
    return breadcrumbs;
  }

  private mapProduct(
    row: Prisma.ProductGetPayload<{ include: { category: true } }>,
    breadcrumbs: Map<string, string>,
  ): ProductDto {
    return {
      id: row.id,
      skuCode: row.skuCode,
      name: row.name,
      brand: row.brand,
      categoryId: row.categoryId,
      category: row.category
        ? {
            ...row.category,
            breadcrumb: breadcrumbs.get(row.category.id),
            createdAt: row.category.createdAt.toISOString(),
            updatedAt: row.category.updatedAt.toISOString(),
          }
        : null,
      categoryBreadcrumb: row.categoryId ? (breadcrumbs.get(row.categoryId) ?? null) : null,
      defaultPrice: Number(row.defaultPrice),
      costPrice: row.costPrice !== null ? Number(row.costPrice) : null,
      unit: row.unit,
      imageKey: row.imageKey,
      imageUrl: this.storage.buildPublicApiUrl(row.imageKey),
      hktvAliases: row.hktvAliases,
      notes: row.notes,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findAll(params: {
    search?: string;
    categoryId?: string;
    isActive?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedProductsResponse> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));

    const where: Prisma.ProductWhereInput = {};

    if (params.isActive === 'true') where.isActive = true;
    if (params.isActive === 'false') where.isActive = false;

    if (params.categoryId) {
      const selectedCat = await this.prisma.category.findUnique({
        where: { id: params.categoryId },
        select: { path: true },
      });
      if (selectedCat) {
        where.category = {
          path: { startsWith: selectedCat.path },
        };
      } else {
        where.categoryId = params.categoryId;
      }
    }

    const q = params.search?.trim();
    if (q) {
      where.OR = [
        { skuCode: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
        { brand: { contains: q, mode: 'insensitive' } },
        { unit: { contains: q, mode: 'insensitive' } },
        { hktvAliases: { has: q } },
      ];
    }

    const [rows, total, breadcrumbs] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { category: true },
        orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.product.count({ where }),
      this.buildCategoryBreadcrumbMap(),
    ]);

    return {
      items: rows.map((r) => this.mapProduct(r, breadcrumbs)),
      total,
      page,
      pageSize,
    };
  }

  async findOne(id: string): Promise<ProductDto> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!row) {
      throw new NotFoundException('找不到指定的產品 SKU');
    }
    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapProduct(row, breadcrumbs);
  }

  async create(input: CreateProductInput): Promise<ProductDto> {
    const exists = await this.prisma.product.findUnique({ where: { skuCode: input.skuCode } });
    if (exists) {
      throw new ConflictException(`SKU 編碼「${input.skuCode}」已存在`);
    }

    if (input.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!cat) throw new BadRequestException('指定的分類不存在');
    }

    const created = await this.prisma.product.create({
      data: {
        skuCode: input.skuCode,
        name: input.name,
        brand: input.brand || null,
        categoryId: input.categoryId || null,
        defaultPrice: input.defaultPrice,
        costPrice: input.costPrice ?? null,
        unit: input.unit || null,
        hktvAliases: Array.from(new Set(input.hktvAliases ?? [])),
        notes: input.notes || null,
        isActive: input.isActive ?? true,
      },
      include: { category: true },
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapProduct(created, breadcrumbs);
  }

  async update(id: string, input: UpdateProductInput): Promise<ProductDto> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的產品 SKU');
    }

    if (input.skuCode && input.skuCode !== existing.skuCode) {
      const duplicate = await this.prisma.product.findUnique({
        where: { skuCode: input.skuCode },
      });
      if (duplicate) {
        throw new ConflictException(`SKU 編碼「${input.skuCode}」已存在`);
      }
    }

    if (input.categoryId) {
      const cat = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!cat) throw new BadRequestException('指定的分類不存在');
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        skuCode: input.skuCode,
        name: input.name,
        brand: input.brand !== undefined ? input.brand || null : undefined,
        categoryId: input.categoryId !== undefined ? input.categoryId || null : undefined,
        defaultPrice: input.defaultPrice,
        costPrice: input.costPrice !== undefined ? input.costPrice : undefined,
        unit: input.unit !== undefined ? input.unit || null : undefined,
        hktvAliases:
          input.hktvAliases !== undefined ? Array.from(new Set(input.hktvAliases)) : undefined,
        notes: input.notes !== undefined ? input.notes || null : undefined,
        isActive: input.isActive,
      },
      include: { category: true },
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapProduct(updated, breadcrumbs);
  }

  async uploadImage(id: string, file: Express.Multer.File): Promise<ProductDto> {
    if (!file) {
      throw new BadRequestException('請選擇要上傳的圖片檔案');
    }
    const ext = ALLOWED_IMAGE_MIME[file.mimetype];
    if (!ext) {
      throw new BadRequestException('僅支援 JPG、PNG、WebP 或 GIF 格式的圖片');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('圖片大小不可超過 5MB');
    }

    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的產品 SKU');
    }

    const key = `products/${id}-${Date.now()}${ext}`;
    await this.storage.upload(key, file.buffer, file.mimetype);

    if (existing.imageKey) {
      await this.storage.delete(existing.imageKey);
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { imageKey: key },
      include: { category: true },
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapProduct(updated, breadcrumbs);
  }

  async removeImage(id: string): Promise<ProductDto> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到指定的產品 SKU');
    }

    if (existing.imageKey) {
      await this.storage.delete(existing.imageKey);
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { imageKey: null },
      include: { category: true },
    });

    const breadcrumbs = await this.buildCategoryBreadcrumbMap();
    return this.mapProduct(updated, breadcrumbs);
  }

  async remove(id: string): Promise<{ deleted: true; softDisabled?: boolean }> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true } } },
    });
    if (!existing) {
      throw new NotFoundException('找不到指定的產品 SKU');
    }

    if (existing._count.orderItems > 0) {
      await this.prisma.product.update({
        where: { id },
        data: { isActive: false },
      });
      return { deleted: true, softDisabled: true };
    }

    if (existing.imageKey) {
      await this.storage.delete(existing.imageKey);
    }
    await this.prisma.product.delete({ where: { id } });
    return { deleted: true };
  }
}
