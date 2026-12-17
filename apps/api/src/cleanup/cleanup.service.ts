import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { WgerImportService } from '../wger-import/wger-import.service.js';

const PHOTO_BUCKET = 'session-photos';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Soft-deleted rows are kept this long so other devices sync the delete (rules.md 3). */
export const PURGE_AFTER_DAYS = 30;
/** Push tokens not seen for this long are dropped (api.md 6.1). */
export const TOKEN_MAX_AGE_DAYS = 90;

/** Scheduled jobs from api.md 6.1. Set JOBS_ENABLED=false on extra instances. */
@Injectable()
export class CleanupService {
  private readonly logger = new Logger(CleanupService.name);

  constructor(
    private readonly supabase: SupabaseAdmin,
    private readonly importer: WgerImportService,
  ) {}

  private get enabled(): boolean {
    return process.env.JOBS_ENABLED !== 'false';
  }

  /** Removes photo files first, then rows; a failed run is retried the next night. */
  async purgeDeleted(now = new Date()): Promise<Record<string, number>> {
    const db = this.supabase.client;
    const cutoff = new Date(now.getTime() - PURGE_AFTER_DAYS * DAY_MS).toISOString();
    const listed = await db.rpc('purgeable_photo_paths', { p_cutoff: cutoff });
    if (listed.error) throw new Error(`photo paths: ${listed.error.message}`);
    const paths = (listed.data ?? []) as string[];
    for (let i = 0; i < paths.length; i += 100) {
      const removed = await db.storage.from(PHOTO_BUCKET).remove(paths.slice(i, i + 100));
      if (removed.error) throw new Error(`remove photos: ${removed.error.message}`);
    }
    const purged = await db.rpc('purge_soft_deleted', { p_cutoff: cutoff });
    if (purged.error) throw new Error(`purge: ${purged.error.message}`);
    const counts = { photoFiles: paths.length, ...(purged.data as Record<string, number>) };
    this.logger.log(`Purged ${JSON.stringify(counts)}`);
    return counts;
  }

  async pruneTokens(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - TOKEN_MAX_AGE_DAYS * DAY_MS).toISOString();
    const { data, error } = await this.supabase.client
      .from('push_tokens')
      .delete()
      .lt('last_seen_at', cutoff)
      .select('id');
    if (error) throw new Error(`prune tokens: ${error.message}`);
    this.logger.log(`Pruned ${data.length} push token(s)`);
    return data.length;
  }

  @Cron('0 3 * * *', { name: 'purge-deleted', timeZone: 'UTC' })
  async nightlyPurge(): Promise<void> {
    if (!this.enabled) return;
    await this.purgeDeleted().catch((e: Error) => this.logger.error(`purge failed: ${e.message}`));
  }

  @Cron('0 4 * * 1', { name: 'prune-push-tokens', timeZone: 'UTC' })
  async weeklyTokenPrune(): Promise<void> {
    if (!this.enabled) return;
    await this.pruneTokens().catch((e: Error) =>
      this.logger.error(`token prune failed: ${e.message}`),
    );
  }

  @Cron('0 5 * * 0', { name: 'wger-import', timeZone: 'UTC' })
  async weeklyImport(): Promise<void> {
    if (!this.enabled) return;
    await this.importer
      .run()
      .catch((e: Error) => this.logger.error(`wger import failed: ${e.message}`));
  }
}
