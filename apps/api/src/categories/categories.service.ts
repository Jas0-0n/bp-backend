import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CategoryDto, CreateCategoryInput, UpdateCategoryInput } from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(asTree = false): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      include: {
        _count: {
          select: { products: true, children: true },
        },
      },
      orderBy: [{ level: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });

    const byId = new Map<string, (typeof rows)[number]>();
    for (const r of rows) byId.set(r.id, r);

    const buildBreadcrumb = (cat: (typeof rows)[number]): string => {
      const names: string[] = [];
      let cur: (typeof rows)[number] | undefined = cat;
      let guard = 0;
      while (cur && guard < 10) {
        names.unshift(cur.name);
        cur = cur.parentId ? byId.get(cur.parentId) : undefined;
        guard++;
      }
      return names.join(' > ');
    };

    const dtos: CategoryDto[] = rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      level: r.level,
      parentId: r.parentId,
      path: r.path,
      sortOrder: r.sortOrder,
      color: r.color,
      isActive: r.isActive,
      breadcrumb: buildBreadcrumb(r),
      productCount: r._count.products,
      childrenCount: r._count.children,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    if (!asTree) return dtos;

    const dtoMap = new Map<string, CategoryDto>();
    for (const dto of dtos) {
      dtoMap.set(dto.id, { ...dto, children: [] });
    }

    const roots: CategoryDto[] = [];
    for (const dto of dtoMap.values()) {
      if (dto.parentId && dtoMap.has(dto.parentId)) {
        dtoMap.get(dto.parentId)!.children!.push(dto);
      } else {
        roots.push(dto);
      }
    }
    return roots;
  }

  async create(input: CreateCategoryInput): Promise<CategoryDto> {
    const parentId = input.parentId ?? null;
    let parentPath = '/';
    let level = 1;

    if (parentId) {
      const parent = await this.prisma.category.findUnique({ where: { id: parentId } });
      if (!parent) {
        throw new NotFoundException('指定的上層分類不存在');
      }
      if (parent.level >= 4) {
        throw new BadRequestException('分類層級最多支援至 Level 4');
      }
      parentPath = parent.path;
      level = parent.level + 1;
    }

    const duplicate = await this.prisma.category.findFirst({
      where: { parentId, name: input.name },
    });
    if (duplicate) {
      throw new ConflictException(`同層分類「${input.name}」已存在`);
    }

    if (input.code) {
      const codeExists = await this.prisma.category.findUnique({ where: { code: input.code } });
      if (codeExists) {
        throw new ConflictException(`分類代碼「${input.code}」已存在`);
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.category.create({
        data: {
          code: input.code || null,
          name: input.name,
          parentId,
          level,
          path: '/',
          sortOrder: input.sortOrder ?? 0,
          color: input.color ?? '#64748b',
          isActive: input.isActive ?? true,
        },
      });
      return tx.category.update({
        where: { id: row.id },
        data: { path: `${parentPath}${row.id}/` },
      });
    });

    return {
      ...created,
      productCount: 0,
      childrenCount: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async update(id: string, input: UpdateCategoryInput): Promise<CategoryDto> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('找不到該分類');
    }

    const nextParentId = input.parentId !== undefined ? (input.parentId ?? null) : existing.parentId;
    const nextName = input.name ?? existing.name;

    if (nextParentId === id) {
      throw new BadRequestException('不能將分類設為自己的上層分類');
    }

    let nextLevel = existing.level;
    let nextPath = existing.path;
    const parentChanged = nextParentId !== existing.parentId;

    if (parentChanged) {
      if (nextParentId) {
        const newParent = await this.prisma.category.findUnique({ where: { id: nextParentId } });
        if (!newParent) {
          throw new NotFoundException('指定的上層分類不存在');
        }
        if (newParent.path.startsWith(existing.path)) {
          throw new BadRequestException('不能將分類移動到自己的子分類底下');
        }
        nextLevel = newParent.level + 1;
        nextPath = `${newParent.path}${id}/`;
      } else {
        nextLevel = 1;
        nextPath = `/${id}/`;
      }
    }

    if (nextName !== existing.name || parentChanged) {
      const duplicate = await this.prisma.category.findFirst({
        where: { parentId: nextParentId, name: nextName, NOT: { id } },
      });
      if (duplicate) {
        throw new ConflictException(`同層分類「${nextName}」已存在`);
      }
    }

    if (input.code !== undefined && input.code && input.code !== existing.code) {
      const codeExists = await this.prisma.category.findUnique({ where: { code: input.code } });
      if (codeExists) {
        throw new ConflictException(`分類代碼「${input.code}」已存在`);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.category.update({
        where: { id },
        data: {
          code: input.code !== undefined ? input.code || null : undefined,
          name: input.name,
          parentId: parentChanged ? nextParentId : undefined,
          level: parentChanged ? nextLevel : undefined,
          path: parentChanged ? nextPath : undefined,
          sortOrder: input.sortOrder,
          color: input.color,
          isActive: input.isActive,
        },
      });

      if (parentChanged) {
        const levelDiff = nextLevel - existing.level;
        const descendants = await tx.category.findMany({
          where: {
            path: { startsWith: existing.path },
            NOT: { id },
          },
        });

        for (const desc of descendants) {
          const updatedDescPath = desc.path.replace(existing.path, nextPath);
          const updatedDescLevel = desc.level + levelDiff;
          if (updatedDescLevel > 4) {
            throw new BadRequestException('移動後子分類層級會超過上限（Level 4）');
          }
          await tx.category.update({
            where: { id: desc.id },
            data: {
              path: updatedDescPath,
              level: updatedDescLevel,
            },
          });
        }
      }

      return row;
    });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async remove(id: string): Promise<{ deleted: true }> {
    const existing = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { children: true, products: true } } },
    });
    if (!existing) {
      throw new NotFoundException('找不到該分類');
    }
    if (existing._count.children > 0) {
      throw new BadRequestException(
        `此分類底下仍有 ${existing._count.children} 個子分類，請先移除或搬移子分類後再刪除`,
      );
    }

    await this.prisma.category.delete({ where: { id } });
    return { deleted: true };
  }
}
