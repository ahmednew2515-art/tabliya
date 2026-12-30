import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Injectable } from '@nestjs/common';
import type { Topic } from '@tabliya/contracts';
import type { Server, Socket } from 'socket.io';
import { AuthService, Staff } from './auth';
import { env } from './env';
import { Db } from './prisma';

export const SCREEN_PERMS: Record<string, string[]> = {
  cashier: ['orders.accept', 'payments.take'],
  kitchen: ['kitchen.use'],
  floor: ['floor.use'],
  drivers: ['delivery.drive'],
};

/** Audiences a staff member belongs to on a given screen. Decided here, never by the client. */
export function staffAudiences(s: Staff, screen?: string): string[] {
  const out = [`u:${s.userId}`];
  if (screen && SCREEN_PERMS[screen]?.some((p) => s.permissions.includes(p as never))) out.push(screen);
  if (s.permissions.includes('reports.view')) out.push('managers');
  return out;
}

export const room = (rid: string, audience: string) => `${rid}|${audience}`;

@Injectable()
@WebSocketGateway({ cors: { origin: (origin: string | undefined, cb: (e: Error | null, ok?: boolean) => void) => cb(null, !origin || !env.corsOrigins.length || env.corsOrigins.includes(origin)) } })
export class Realtime implements OnGatewayConnection {
  @WebSocketServer() server!: Server;

  constructor(private readonly auth: AuthService, private readonly db: Db) {}

  afterInit(server: Server) {
    // Rooms are joined inside the middleware so they exist before the client sees "connect".
    server.use(async (socket, next) => {
      try {
        const rooms = await this.roomsFor(socket);
        if (!rooms) return next(new Error('unauthorized'));
        socket.data.rooms = rooms;
        await socket.join(rooms);
        next();
      } catch {
        next(new Error('unauthorized'));
      }
    });
  }

  handleConnection() {}

  private async roomsFor(socket: Socket): Promise<string[] | null> {
    const { token, screen, slug } = (socket.handshake.auth ?? {}) as { token?: string; screen?: string; slug?: string };
    if (!token) {
      if (typeof slug !== 'string') return null;
      const r = await this.db.restaurant.findUnique({ where: { slug }, select: { id: true } });
      return r ? [room(r.id, 'menu')] : null;
    }
    const p = await this.auth.resolve(token);
    if (!p) return null;
    const rid = p.rid;
    if (p.kind === 'guest') return [room(rid, 'menu'), room(rid, `s:${p.sessionId}`)];
    if (p.kind === 'order') return [room(rid, 'menu'), room(rid, `o:${p.orderId}`)];
    return [room(rid, 'menu'), room(rid, 'staff'), ...staffAudiences(p, screen).map((a) => room(rid, a))];
  }

  /** Tell listeners that something changed; they refetch through authorized endpoints. */
  change(rid: string, topic: Topic, audiences: Array<string | null | undefined> = ['staff'], id?: string) {
    const rooms = audiences.filter((a): a is string => !!a).map((a) => room(rid, a));
    if (rooms.length) this.server?.to(rooms).emit('change', { topic, id });
  }

  kick(rid: string, userId: string) {
    this.server?.in(room(rid, `u:${userId}`)).disconnectSockets(true);
  }
}
