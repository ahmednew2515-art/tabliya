import { CanActivate, ExecutionContext, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@tabliya/contracts';
import jwt from 'jsonwebtoken';
import { env } from './env';
import { forbidden, unauthorized } from './errors';
import { Db } from './prisma';

export interface Staff {
  kind: 'staff'; userId: string; rid: string; branchId: string; name: string; roleKey: string;
  permissions: Permission[]; stationId: string | null;
}
export interface Guest { kind: 'guest'; rid: string; sessionId: string; guestId: string; name: string }
export interface Tracker { kind: 'order'; rid: string; orderId: string }
export type Principal = Staff | Guest | Tracker;

type Claims =
  | { kind: 'staff'; sub: string; v: number }
  | Guest
  | Tracker;

export function signToken(claims: Claims, expiresIn: jwt.SignOptions['expiresIn']): string {
  return jwt.sign(claims, env.jwtSecret, { expiresIn, algorithm: 'HS256' });
}

@Injectable()
export class AuthService {
  constructor(private readonly db: Db) {}

  /** Verifies a token and, for staff, reloads role and active flag from the database. */
  async resolve(token: string | undefined): Promise<Principal | null> {
    if (!token) return null;
    let c: Claims;
    try {
      c = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as Claims;
    } catch {
      return null;
    }
    if (c.kind === 'guest') return { kind: 'guest', rid: c.rid, sessionId: c.sessionId, guestId: c.guestId, name: c.name };
    if (c.kind === 'order') return { kind: 'order', rid: c.rid, orderId: c.orderId };
    const u = await this.db.user.findUnique({ where: { id: c.sub }, include: { role: true } });
    if (!u || !u.active || u.tokenVersion !== c.v) return null;
    return {
      kind: 'staff', userId: u.id, rid: u.restaurantId, branchId: u.branchId, name: u.name, stationId: u.stationId,
      roleKey: u.role.key, permissions: u.role.permissions as Permission[],
    };
  }
}

const AUTH = 'auth:kind';
const PERMS = 'auth:perms';
type Kind = 'public' | 'guest' | 'order' | 'staff';
/** Routes are staff-only unless they say otherwise. */
export const Access = (kind: Kind) => SetMetadata(AUTH, kind);
/** Staff needs at least one of these. */
export const Can = (...perms: Permission[]) => SetMetadata(PERMS, perms);
export const Who = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().principal);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const kind = this.reflector.getAllAndOverride<Kind>(AUTH, targets) ?? 'staff';
    if (kind === 'public') return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    const principal = await this.auth.resolve(header.startsWith('Bearer ') ? header.slice(7) : undefined);
    if (!principal) throw unauthorized();
    if (principal.kind !== kind) throw forbidden();
    req.principal = principal;
    const perms = this.reflector.getAllAndOverride<Permission[]>(PERMS, targets);
    if (perms?.length && principal.kind === 'staff' && !perms.some((p) => principal.permissions.includes(p))) throw forbidden();
    return true;
  }
}
