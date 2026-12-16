import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HealthResponse, StorageDriver } from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const rawDriver = this.config.get<string>('STORAGE_DRIVER', 'local');
    const driver: StorageDriver = rawDriver === 'gcs' ? 'gcs' : 'local';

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
