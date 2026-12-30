import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { LoginResult, Me, loginInput } from '@tabliya/contracts';
import bcrypt from 'bcryptjs';
import type { z } from 'zod';
import { Access, Staff, Who, signToken } from '../core/auth';
import { env } from '../core/env';
import { AppError, zod } from '../core/errors';
import { Db } from '../core/prisma';
import { restaurantView } from '../domain/views';

const DUMMY_HASH = bcrypt.hashSync('not-a-password', 10);

@Controller('auth')
export class AuthController {
  constructor(private readonly db: Db) {}

  private async me(userId: string): Promise<Me> {
    const u = await this.db.user.findUniqueOrThrow({ where: { id: userId }, include: { role: true } });
    const r = await this.db.restaurant.findUniqueOrThrow({ where: { id: u.restaurantId } });
    return {
      id: u.id, name: u.name, email: u.email, roleKey: u.role.key, roleNameAr: u.role.nameAr, roleNameEn: u.role.nameEn,
      permissions: u.role.permissions as Me['permissions'], stationId: u.stationId, restaurant: restaurantView(r),
      lateAfterMin: r.lateAfterMin,
    };
  }

  @Post('login')
  @HttpCode(200)
  @Access('public')
  @Throttle({ default: { limit: () => 10 * env.throttleMultiplier, ttl: 60_000 } })
  async login(@Body(zod(loginInput)) body: z.output<typeof loginInput>): Promise<LoginResult> {
    const u = await this.db.user.findUnique({ where: { email: body.email } });
    const ok = await bcrypt.compare(body.password, u?.passwordHash ?? DUMMY_HASH);
    if (!u || !ok || !u.active) throw new AppError(401, 'bad_credentials', 'الإيميل أو كلمة السر غلط', 'Wrong email or password');
    return { token: signToken({ kind: 'staff', sub: u.id, v: u.tokenVersion }, '14h'), me: await this.me(u.id) };
  }

  @Get('me')
  current(@Who() s: Staff) {
    return this.me(s.userId);
  }
}
