import { Injectable } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client with the secret key (bypasses RLS). Server-only
 * (rules.md section 3). Created on first use so endpoints that don't need it,
 * like /health, work without Supabase settings.
 */
@Injectable()
export class SupabaseAdmin {
  private instance: SupabaseClient | null = null;

  get client(): SupabaseClient {
    if (!this.instance) {
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SECRET_KEY;
      if (!url || !key) {
        throw new Error(
          'SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see apps/api/.env.example).',
        );
      }
      this.instance = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    return this.instance;
  }
}
