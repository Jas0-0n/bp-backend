import { Body, Controller, Get, Post } from '@nestjs/common';
import { createStoreSchema, type CreateStoreInput } from '@hktvmall-oms/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { StoresService } from './stores.service';

@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get()
  findAll() {
    return this.storesService.findAll();
  }

  @Post()
  create(@Body(new ZodValidationPipe(createStoreSchema)) body: CreateStoreInput) {
    return this.storesService.create(body);
  }
}
