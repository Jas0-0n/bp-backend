import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthResponseDto,
  AuthStatusDto,
  AuthUserDto,
  ChangePasswordInput,
  LoginInput,
  SetupAdminInput,
} from '@hktvmall-oms/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  hashPassword,
  signFileUrlToken,
  signJwt,
  verifyFileUrlToken,
  verifyJwt,
  verifyPassword,
  type JwtPayload,
} from './auth.crypto';

const DEV_FALLBACK_SECRET = 'hktvmall-oms-local-dev-secret-change-me-in-production';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly jwtSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    const configured = this.config.get<string>('JWT_SECRET')?.trim();
    if (configured && configured.length >= 16) {
      this.jwtSecret = configured;
    } else {
      this.jwtSecret = DEV_FALLBACK_SECRET;
      this.logger.warn(
        'JWT_SECRET is not set (or shorter than 16 chars). Using local dev fallback secret — set a strong JWT_SECRET in production!',
      );
    }
  }

  private mapUser(user: {
    id: string;
    email: string;
    name: string;
    role: string;
    createdAt: Date;
  }): AuthUserDto {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async getStatus(): Promise<AuthStatusDto> {
    const count = await this.prisma.user.count();
    return { initialized: count > 0 };
  }

  async setupAdmin(input: SetupAdminInput): Promise<AuthResponseDto> {
    const existingCount = await this.prisma.user.count();
    if (existingCount > 0) {
      throw new ConflictException('系統已完成管理員初始化，請直接登入');
    }

    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.create({
      data: {
        email,
        name: input.name.trim(),
        passwordHash: hashPassword(input.password),
        role: 'ADMIN',
      },
    });

    const token = signJwt({ sub: user.id, email: user.email, role: user.role }, this.jwtSecret);
    return {
      token,
      user: this.mapUser(user),
    };
  }

  async login(input: LoginInput): Promise<AuthResponseDto> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || !user.isActive || !verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedException('電郵或密碼不正確');
    }

    const token = signJwt({ sub: user.id, email: user.email, role: user.role }, this.jwtSecret);
    return {
      token,
      user: this.mapUser(user),
    };
  }

  async getProfile(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('登入狀態已失效，請重新登入');
    }
    return this.mapUser(user);
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<{ updated: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('登入狀態已失效');
    }
    if (!verifyPassword(input.currentPassword, user.passwordHash)) {
      throw new BadRequestException('目前密碼不正確');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(input.newPassword) },
    });
    return { updated: true };
  }

  verifyAccessToken(token: string): JwtPayload | null {
    return verifyJwt(token, this.jwtSecret);
  }

  signFileAccess(key: string): { exp: number; sig: string } {
    return signFileUrlToken(key, this.jwtSecret);
  }

  verifyFileAccess(key: string, exp?: string, sig?: string): boolean {
    return verifyFileUrlToken(key, exp, sig, this.jwtSecret);
  }
}
