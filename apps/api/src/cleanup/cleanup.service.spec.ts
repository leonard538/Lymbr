import { jest } from '@jest/globals';
import type { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { fakeSupabase, opsOf } from '../testing/fake-supabase.js';
import type { WgerImportService } from '../wger-import/wger-import.service.js';
import { CleanupService } from './cleanup.service.js';

const NOW = new Date('2026-12-17T03:00:00Z');

describe('CleanupService', () => {
  it('removes photo files in batches before purging rows', async () => {
    const paths = Array.from({ length: 150 }, (_, i) => `u/s/${i}.jpg`);
    const fake = fakeSupabase((call) =>
      call.table === 'rpc:purgeable_photo_paths'
        ? { data: paths, error: null }
        : { data: { sessions: 2 }, error: null },
    );
    const service = new CleanupService(
      { client: fake.client } as unknown as SupabaseAdmin,
      {} as WgerImportService,
    );
    await expect(service.purgeDeleted(NOW)).resolves.toEqual({ photoFiles: 150, sessions: 2 });
    expect(fake.removed.map((b) => b.length)).toEqual([100, 50]);
    expect(fake.rpcCalls.map(([name]) => name)).toEqual([
      'purgeable_photo_paths',
      'purge_soft_deleted',
    ]);
    expect(fake.rpcCalls[1]![1]).toEqual({ p_cutoff: '2026-11-17T03:00:00.000Z' });
  });

  it('keeps rows when a file removal fails', async () => {
    const fake = fakeSupabase(() => ({ data: ['a.jpg'], error: null }));
    fake.client.storage.from = () => ({
      remove: () => Promise.resolve({ data: [], error: { message: 'denied' } }),
    });
    const service = new CleanupService(
      { client: fake.client } as unknown as SupabaseAdmin,
      {} as WgerImportService,
    );
    await expect(service.purgeDeleted(NOW)).rejects.toThrow('remove photos: denied');
    expect(fake.rpcCalls.map(([name]) => name)).toEqual(['purgeable_photo_paths']);
  });

  it('prunes tokens not seen for 90 days', async () => {
    const fake = fakeSupabase(() => ({ data: [{ id: 'x' }, { id: 'y' }], error: null }));
    const service = new CleanupService(
      { client: fake.client } as unknown as SupabaseAdmin,
      {} as WgerImportService,
    );
    await expect(service.pruneTokens(NOW)).resolves.toBe(2);
    const call = fake.calls[0]!;
    expect(call.table).toBe('push_tokens');
    expect(opsOf(call)).toContain('delete');
    expect(call.ops).toContainEqual(['lt', ['last_seen_at', '2026-09-18T03:00:00.000Z']]);
  });

  it('runs the weekly import unless jobs are off', async () => {
    const run = jest.fn<() => Promise<unknown>>().mockResolvedValue({});
    const service = new CleanupService(
      { client: {} } as unknown as SupabaseAdmin,
      { run } as unknown as WgerImportService,
    );
    await service.weeklyImport();
    expect(run).toHaveBeenCalledTimes(1);
    process.env.JOBS_ENABLED = 'false';
    await service.weeklyImport();
    await service.nightlyPurge();
    await service.weeklyTokenPrune();
    expect(run).toHaveBeenCalledTimes(1);
    delete process.env.JOBS_ENABLED;
  });

  it('logs a failed job instead of crashing', async () => {
    const run = jest.fn<() => Promise<unknown>>().mockRejectedValue(new Error('wger down'));
    const service = new CleanupService(
      { client: {} } as unknown as SupabaseAdmin,
      { run } as unknown as WgerImportService,
    );
    await expect(service.weeklyImport()).resolves.toBeUndefined();
  });
});
