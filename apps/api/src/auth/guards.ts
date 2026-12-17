import { timingSafeEqual } from 'node:crypto';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { apiError } from '../errors.js';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';

export interface AuthedRequest extends Request {
  user: { id: string; issuedAt: number };
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Admin endpoints use a shared secret, not a user token (api.md section 6.1). */
@Injectable()
export class AdminSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.ADMIN_SECRET;
    const given = context.switchToHttp().getRequest<Request>().header('x-admin-secret');
    if (!expected || !given || !safeEqual(given, expected)) {
      throw apiError(401, 'INVALID_SIGNATURE', 'Admin secret is missing or wrong.');
    }
    return true;
  }
}

/**
 * Database webhooks (notifications push) send the shared secret stored in
 * Supabase Vault as push_webhook_secret (api.md section 6.2).
 */
@Injectable()
export class WebhookSecretGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const expected = process.env.WEBHOOK_SECRET;
    const given = context.switchToHttp().getRequest<Request>().header('x-webhook-secret');
    if (!expected || !given || !safeEqual(given, expected)) {
      throw apiError(401, 'INVALID_SIGNATURE', 'Webhook secret is missing or wrong.');
    }
    return true;
  }
}

function tokenIssuedAt(token: string): number {
  const payload = token.split('.')[1] ?? '';
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      iat?: number;
    };
    return typeof claims.iat === 'number' ? claims.iat : 0;
  } catch {
    return 0;
  }
}

/** Verifies the Supabase access token and exposes the user id (api.md section 2). */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseAdmin) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) throw apiError(401, 'NOT_ALLOWED', 'Sign in first.');
    const { data, error } = await this.supabase.client.auth.getUser(token);
    if (error || !data.user) throw apiError(401, 'NOT_ALLOWED', 'Sign in again.');
    request.user = { id: data.user.id, issuedAt: tokenIssuedAt(token) };
    return true;
  }
}
