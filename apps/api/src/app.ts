import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import helmet from 'helmet';
import { AuthGuard, AuthService } from './core/auth';
import { env } from './core/env';
import { ErrorFilter } from './core/errors';
import { Notify } from './core/notify';
import { Db } from './core/prisma';
import { Realtime } from './core/realtime';
import { AdminService } from './domain/admin';
import { AssistantService } from './domain/assistant';
import { DeliveryService } from './domain/delivery';
import { FloorService } from './domain/floor';
import { DemoGateway } from './domain/gateway';
import { InventoryService } from './domain/inventory';
import { MenuService } from './domain/menu';
import { OrdersService } from './domain/orders';
import { PaymentsService } from './domain/payments';
import { ReportsService } from './domain/reports';
import { AdminController } from './http/admin.controller';
import { AuthController } from './http/auth.controller';
import { SessionController, TrackController } from './http/customer.controller';
import { Inbox } from './http/notifications';
import { PublicController } from './http/public.controller';
import { StaffController } from './http/staff.controller';
import { Jobs } from './jobs';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: () => 600 * env.throttleMultiplier }])],
  controllers: [AuthController, PublicController, SessionController, TrackController, StaffController, AdminController],
  providers: [
    Db, AuthService, Realtime, Notify, Inbox, Jobs, MenuService, InventoryService, OrdersService, PaymentsService, FloorService,
    DeliveryService, AdminService, ReportsService, AssistantService, DemoGateway,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}

export async function createApp(logger: false | undefined = undefined) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger, bodyParser: true });
  app.useBodyParser('json', { limit: '200kb' });
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // With no list (local mode) any origin on the LAN may call; auth is by bearer token, never cookies.
  app.enableCors({ origin: env.corsOrigins.length ? env.corsOrigins : true, maxAge: 86400 });
  app.enableShutdownHooks();
  return app;
}
