import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { OrderStatus, PriceStatus } from '@prisma/client';
import {
  createOrderSchema,
  updateOrderSchema,
  updateOrderStatusSchema,
  type CreateOrderInput,
  type UpdateOrderInput,
  type UpdateOrderStatusInput,
} from '@hktvmall-oms/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('parse-pdf')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  parsePdf(@UploadedFile() file: Express.Multer.File) {
    return this.ordersService.parsePdf(file);
  }

  @Post('rematch-unmatched')
  rematchAllUnmatched() {
    return this.ordersService.rematchUnmatched();
  }

  @Get()
  findAll(
    @Query('search') search?: string,
    @Query('status') status?: OrderStatus,
    @Query('priceStatus') priceStatus?: PriceStatus,
    @Query('storeId') storeId?: string,
    @Query('hasPdf') hasPdf?: string,
    @Query('dateField') dateField?: 'orderDate' | 'pickupDate' | 'deliveryDate' | 'createdAt',
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.ordersService.findAll({
      search,
      status,
      priceStatus,
      storeId,
      hasPdf,
      dateField,
      dateFrom,
      dateTo,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.ordersService.findOne(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createOrderSchema)) body: CreateOrderInput) {
    return this.ordersService.create(body);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderSchema)) body: UpdateOrderInput,
  ) {
    return this.ordersService.update(id, body);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderStatusSchema)) body: UpdateOrderStatusInput,
  ) {
    return this.ordersService.updateStatus(id, body.status);
  }

  @Post(':id/rematch')
  rematchSingleOrder(@Param('id') id: string) {
    return this.ordersService.rematchUnmatched(id);
  }

  @Post(':id/reparse-pdf')
  reparsePdf(@Param('id') id: string) {
    return this.ordersService.reparsePdf(id);
  }

  @Post(':id/pdf')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  uploadPdf(@Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    return this.ordersService.uploadPdf(id, file);
  }

  @Delete(':id/pdf')
  removePdf(@Param('id') id: string) {
    return this.ordersService.removePdf(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.ordersService.remove(id);
  }
}
