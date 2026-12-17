import { Injectable, Logger } from '@nestjs/common';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';

const PHOTO_BUCKET = 'session-photos';

/**
 * Account deletion (FR-004, rules.md section 3): removes the user's photo
 * files, then the auth user. Every table references profiles, which
 * references auth.users, with ON DELETE CASCADE, so all rows go with it.
 */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(private readonly supabase: SupabaseAdmin) {}

  /** All object paths under `prefix`, walking folders. */
  private async listFiles(prefix: string): Promise<string[]> {
    const storage = this.supabase.client.storage.from(PHOTO_BUCKET);
    const paths: string[] = [];
    const { data, error } = await storage.list(prefix, { limit: 1000 });
    if (error) throw new Error(`list ${prefix}: ${error.message}`);
    for (const item of data) {
      const path = `${prefix}/${item.name}`;
      // Folders have no id in Supabase Storage listings.
      if (item.id === null) paths.push(...(await this.listFiles(path)));
      else paths.push(path);
    }
    return paths;
  }

  async deleteAccount(userId: string): Promise<void> {
    const files = await this.listFiles(userId);
    for (let i = 0; i < files.length; i += 100) {
      const { error } = await this.supabase.client.storage
        .from(PHOTO_BUCKET)
        .remove(files.slice(i, i + 100));
      if (error) throw new Error(`remove photos: ${error.message}`);
    }
    const { error } = await this.supabase.client.auth.admin.deleteUser(userId);
    if (error) throw new Error(`delete user: ${error.message}`);
    // IDs only in logs (rules.md section 3).
    this.logger.log(`Deleted account ${userId} and ${files.length} photo files`);
  }
}
