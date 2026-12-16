import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@hktvmall-oms/shared';
import { Public } from '../auth/public.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get()
  async check(): Promise<HealthResponse> {
    const driver = this.storage.driverType;

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const [stores, categories, products, orders, orderItems] = await Promise.all([
        this.prisma.store.count(),
        this.prisma.category.count(),
        this.prisma.product.count(),
        this.prisma.order.count(),
        this.prisma.orderItem.count(),
      ]);

      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        database: {
          connected: true,
          counts: { stores, categories, products, orders, orderItems },
        },
        storage: { driver },
      };
    } catch (error) {
      return {
        status: 'degraded',
        timestamp: new Date().toISOString(),
        database: {
          connected: false,
          error: error instanceof Error ? error.message : 'Database connection failed',
        },
        storage: { driver },
      };
    }
  }
}
