import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { uid } from '@tabliya/contracts';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { seed } from '../prisma/seed';
import { createApp } from '../src/app';
import { Db } from '../src/core/prisma';
import { TEST_URL } from './global-setup';

process.env.DATABASE_URL = TEST_URL;
process.env.THROTTLE_MULTIPLIER ??= '1000';

export interface Ctx { app: INestApplication; db: Db; url: string; close: () => Promise<void> }

export async function boot(): Promise<Ctx> {
  const app = await createApp(false);
  await app.listen(0, '127.0.0.1');
  const db = app.get(Db);
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(',')} CASCADE`);
  await seed(db);
  return { app, db, url: (await app.getUrl()).replace('[::1]', '127.0.0.1'), close: () => app.close() };
}

export function api(ctx: Ctx, token?: string) {
  const agent = request(ctx.app.getHttpServer());
  const auth = (r: request.Test) => (token ? r.set('Authorization', `Bearer ${token}`) : r);
  return {
    get: (p: string) => auth(agent.get(p)),
    post: (p: string, body?: object) => auth(agent.post(p)).send(body ?? {}),
    put: (p: string, body?: object) => auth(agent.put(p)).send(body ?? {}),
    patch: (p: string, body?: object) => auth(agent.patch(p)).send(body ?? {}),
    del: (p: string) => auth(agent.delete(p)),
  };
}

/** Asserts the status and returns the body, showing it when the status differs. */
export async function ok<T = any>(req: request.Test, status?: number): Promise<T> {
  const res = await req;
  if (status ? res.status !== status : res.status >= 300)
    throw new Error(`${(res as any).req.method} ${(res as any).req.path} -> ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as T;
}

export async function login(ctx: Ctx, role: string, shop = 'lamma') {
  const r = await ok<{ token: string; me: any }>(api(ctx).post('/auth/login', { email: `${role}@${shop}.demo`, password: 'tabliya123' }));
  return { token: r.token, me: r.me, ...api(ctx, r.token) };
}

export async function join(ctx: Ctx, label = '1', shop = 'lamma') {
  const r = await ctx.db.restaurant.findUniqueOrThrow({ where: { slug: shop } });
  const t = await ctx.db.table.findFirstOrThrow({ where: { restaurantId: r.id, label } });
  const j = await ok<any>(api(ctx).post(`/public/tables/${t.qrToken}/join`, { guestName: 'سارة' }));
  return { ...j, table: t, ...api(ctx, j.token as string) };
}

export async function menu(ctx: Ctx, shop = 'lamma') {
  const m = await ok<any>(api(ctx).get(`/public/restaurants/${shop}/menu`));
  return { ...m, item: (en: string) => m.items.find((i: any) => i.nameEn === en) };
}

export const key = () => uid();

export function socket(ctx: Ctx, auth: object): Promise<Socket & { events: any[] }> {
  return new Promise((resolve, reject) => {
    const s = io(ctx.url, { auth, transports: ['websocket'], reconnection: false }) as Socket & { events: any[] };
    s.events = [];
    s.onAny((name, payload) => s.events.push({ name, ...payload }));
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

export const settle = () => new Promise((r) => setTimeout(r, 250));
