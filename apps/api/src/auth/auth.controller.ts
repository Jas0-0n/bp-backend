import { Body, Controller, Get, Patch, Post, Req } from '@nestjs/common';
import {
  changePasswordSchema,
  loginSchema,
  setupAdminSchema,
  type ChangePasswordInput,
  type LoginInput,
  type SetupAdminInput,
} from '@hktvmall-oms/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import type { AuthenticatedRequest } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('status')
  getStatus() {
    return this.authService.getStatus();
  }

  @Public()
  @Post('setup')
  setup(@Body(new ZodValidationPipe(setupAdminSchema)) body: SetupAdminInput) {
    return this.authService.setupAdmin(body);
  }

  @Public()
  @Post('login')
  login(@Body(new ZodValidationPipe(loginSchema)) body: LoginInput) {
    return this.authService.login(body);
  }

  @Get('me')
  me(@Req() req: AuthenticatedRequest) {
    return this.authService.getProfile(req.user!.sub);
  }

  @Patch('password')
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ) {
    return this.authService.changePassword(req.user!.sub, body);
  }
}
