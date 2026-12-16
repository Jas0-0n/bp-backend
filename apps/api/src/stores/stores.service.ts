import { ConflictException, Injectable } from '@nestjs/common';
import type { CreateStoreInput, StoreDto } from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<StoreDto[]> {
    const stores = await this.prisma.store.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    return stores.map((s) => ({
      ...s,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    }));
  }

  async create(input: CreateStoreInput): Promise<StoreDto> {
    const exists = await this.prisma.store.findUnique({
      where: { merchantCode: input.merchantCode },
    });
    if (exists) {
      throw new ConflictException(`商戶編號 ${input.merchantCode} 已存在`);
    }
    const created = await this.prisma.store.create({ data: input });
    return {
      ...created,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }
}
