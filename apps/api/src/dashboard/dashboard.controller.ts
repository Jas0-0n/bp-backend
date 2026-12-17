import { Controller, Get, Query } from '@nestjs/common';
import type { DashboardPeriod } from '@hktvmall-oms/shared';
import { DashboardService } from './dashboard.service';

const parsePeriod = (raw?: string): DashboardPeriod => {
  if (raw === '30d' || raw === 'month') return raw;
  return 'all';
};

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  getSummary(@Query('period') period?: string) {
    return this.dashboardService.getSummary(parsePeriod(period));
  }
}
