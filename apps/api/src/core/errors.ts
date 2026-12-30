import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger, PipeTransform } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InvalidTransitionError } from '@tabliya/contracts';
import type { Response } from 'express';
import type { ZodTypeAny, z } from 'zod';

/** An expected failure with a stable code and a message in both languages. */
export class AppError extends HttpException {
  constructor(status: number, code: string, ar: string, en: string, extra: Record<string, unknown> = {}) {
    super({ code, message: ar, messageEn: en, ...extra }, status);
  }
}

export const notFound = (ar = 'مش موجود', en = 'Not found') => new AppError(404, 'not_found', ar, en);
export const forbidden = () => new AppError(403, 'forbidden', 'مش مسموح لك', 'You are not allowed to do this');
export const unauthorized = () => new AppError(401, 'unauthorized', 'سجّل دخولك تاني', 'Please sign in again');
export const conflict = (code: string, ar: string, en: string) => new AppError(409, code, ar, en);
export const invalid = (code: string, ar: string, en: string) => new AppError(422, code, ar, en);

export class ZodPipe<S extends ZodTypeAny> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.output<S> {
    const r = this.schema.safeParse(value ?? {});
    if (r.success) return r.data;
    throw new AppError(400, 'validation', 'البيانات مش مظبوطة', 'Invalid input', {
      issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
}
export const zod = <S extends ZodTypeAny>(s: S) => new ZodPipe(s);

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const send = (status: number, code: string, message: string, messageEn: string) =>
      res.status(status).json({ code, message, messageEn });
    if (e instanceof HttpException) {
      const body = e.getResponse();
      if (typeof body === 'object' && 'code' in body) return res.status(e.getStatus()).json(body);
      const s = e.getStatus();
      if (s === 429) return send(429, 'rate_limited', 'طلبات كتير، استنى شوية', 'Too many requests, please wait');
      return send(s, 'http_error', e.message, e.message);
    }
    if (e instanceof InvalidTransitionError)
      return send(409, 'invalid_transition', 'الحالة اتغيرت، حدّث الشاشة', e.message);
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === 'P2002') return send(409, 'duplicate', 'متسجل قبل كده', 'Already exists');
      if (e.code === 'P2003') return send(409, 'in_use', 'مستخدم في حاجة تانية', 'It is in use');
      if (e.code === 'P2025') return send(404, 'not_found', 'مش موجود', 'Not found');
    }
    const status = (e as { status?: number; statusCode?: number })?.status ?? (e as { statusCode?: number })?.statusCode;
    if (status && status >= 400 && status < 500) return send(status, 'bad_request', 'طلب غير صالح', 'Bad request');
    this.log.error(e instanceof Error ? e.stack : String(e));
    return send(500, 'server_error', 'حصلت مشكلة عندنا', 'Something went wrong');
  }
}
