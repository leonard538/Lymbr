import { Injectable, Logger } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { WGER_EQUIPMENT_NONE, mapWgerLibrary, type WgerExercise } from './wger-mapper.js';

const WGER_API = process.env.WGER_API_URL ?? 'https://wger.de/api/v2';
const CHUNK = 500;

export interface ImportSummary {
  runId: string;
  exercisesUpserted: number;
  variationsUpserted: number;
  deactivated: number;
}

export interface ImportRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'succeeded' | 'failed';
  exercises_upserted: number;
  variations_upserted: number;
  deactivated: number;
  error: string | null;
}

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

interface Page<T> {
  next: string | null;
  results: T[];
}

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/**
 * Imports the wger library into our tables (api.md section 6.3, flows.md 18).
 * Upserts by wger ids and never deletes: items missing upstream become
 * inactive, so user history keeps working.
 */
@Injectable()
export class WgerImportService {
  private readonly logger = new Logger(WgerImportService.name);

  /** Replaceable in tests. */
  fetcher: Fetcher = (url) => fetch(url);

  constructor(private readonly supabase: SupabaseAdmin) {}

  private async fetchAll<T>(path: string): Promise<T[]> {
    const rows: T[] = [];
    let url: string | null = `${WGER_API}/${path}`;
    while (url) {
      const res = await this.fetcher(url);
      if (!res.ok) throw new Error(`wger ${path} returned ${res.status}`);
      const page = (await res.json()) as Page<T>;
      rows.push(...page.results);
      url = page.next;
    }
    return rows;
  }

  /** A recorded run (GET /v1/admin/wger-import/:runId), or null. */
  async getRun(runId: string): Promise<ImportRun | null> {
    const { data, error } = await this.supabase.client
      .from('wger_import_runs')
      .select('*')
      .eq('id', runId)
      .maybeSingle<ImportRun>();
    if (error) throw new Error(`load run: ${error.message}`);
    return data;
  }

  async run(): Promise<ImportSummary> {
    const db = this.supabase.client;
    const run = check(
      await db
        .from('wger_import_runs')
        .insert({})
        .select('id, started_at')
        .single<{ id: string; started_at: string }>(),
      'start run',
    ) as { id: string; started_at: string };
    try {
      const summary = await this.importInto(db, run.started_at);
      check(
        await db
          .from('wger_import_runs')
          .update({
            status: 'succeeded',
            finished_at: new Date().toISOString(),
            exercises_upserted: summary.exercisesUpserted,
            variations_upserted: summary.variationsUpserted,
            deactivated: summary.deactivated,
          })
          .eq('id', run.id),
        'finish run',
      );
      this.logger.log(`wger import ${run.id} done: ${JSON.stringify(summary)}`);
      return { runId: run.id, ...summary };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await db
        .from('wger_import_runs')
        .update({ status: 'failed', finished_at: new Date().toISOString(), error: message })
        .eq('id', run.id);
      this.logger.error(`wger import ${run.id} failed: ${message}`);
      throw error;
    }
  }

  private async importInto(
    db: SupabaseClient,
    startedAt: string,
  ): Promise<Omit<ImportSummary, 'runId'>> {
    // Equipment names come from wger; ids stay stable through wger_id.
    const equipment = await this.fetchAll<{ id: number; name: string }>('equipment/?limit=100');
    check(
      await db.from('equipment').upsert(
        equipment
          .filter((e) => e.id !== WGER_EQUIPMENT_NONE)
          .map((e) => ({ wger_id: e.id, name: e.name.charAt(0).toUpperCase() + e.name.slice(1) })),
        { onConflict: 'wger_id' },
      ),
      'equipment',
    );
    const equipmentRows = check(
      await db.from('equipment').select('id, wger_id').not('wger_id', 'is', null),
      'read equipment',
    ) as { id: string; wger_id: number }[];
    const equipmentIds = new Map(equipmentRows.map((e) => [e.wger_id, e.id]));

    const muscleRows = check(
      await db.from('wger_muscle_map').select('wger_muscle_id, muscle_group_id'),
      'read muscle map',
    ) as { wger_muscle_id: number; muscle_group_id: number }[];
    const muscleMap = new Map(muscleRows.map((m) => [m.wger_muscle_id, m.muscle_group_id]));

    const raw = await this.fetchAll<WgerExercise>('exerciseinfo/?limit=200');
    const lib = mapWgerLibrary(raw, muscleMap);

    const exerciseIds = new Map<string, string>();
    for (const batch of chunks(lib.exercises)) {
      const rows = check(
        await db
          .from('exercises')
          .upsert(
            batch.map((e) => ({ ...e, owner_id: null, deleted_at: null })),
            { onConflict: 'wger_key' },
          )
          .select('id, wger_key'),
        'exercises',
      ) as { id: string; wger_key: string }[];
      for (const r of rows) exerciseIds.set(r.wger_key, r.id);
    }

    const variationIds = new Map<number, string>();
    for (const batch of chunks(lib.variations)) {
      const rows = check(
        await db
          .from('variations')
          .upsert(
            batch.map(({ exercise_wger_key, ...v }) => ({
              ...v,
              owner_id: null,
              deleted_at: null,
              exercise_id: exerciseIds.get(exercise_wger_key),
            })),
            { onConflict: 'wger_exercise_id' },
          )
          .select('id, wger_exercise_id'),
        'variations',
      ) as { id: string; wger_exercise_id: number }[];
      for (const r of rows) variationIds.set(r.wger_exercise_id, r.id);
    }

    for (const batch of chunks(lib.exerciseMuscles)) {
      check(
        await db.from('exercise_muscles').upsert(
          batch.map((m) => ({
            exercise_id: exerciseIds.get(m.exercise_wger_key),
            muscle_group_id: m.muscle_group_id,
            role: m.role,
            owner_id: null,
            deleted_at: null,
          })),
          { onConflict: 'exercise_id,muscle_group_id' },
        ),
        'exercise muscles',
      );
    }

    const links = lib.variationEquipment.filter((l) => equipmentIds.has(l.equipment_wger_id));
    for (const batch of chunks(links)) {
      check(
        await db.from('variation_equipment').upsert(
          batch.map((l) => ({
            variation_id: variationIds.get(l.wger_exercise_id),
            equipment_id: equipmentIds.get(l.equipment_wger_id),
            owner_id: null,
            deleted_at: null,
          })),
          { onConflict: 'variation_id,equipment_id' },
        ),
        'variation equipment',
      );
    }

    // Never delete: every row upserted above got a fresh updated_at (server
    // trigger), so wger rows not touched since the run started are no longer
    // in wger and become inactive.
    const deactivate = async (table: 'variations' | 'exercises') =>
      check(
        await db
          .from(table)
          .update({ is_active: false })
          .eq('source', 'wger')
          .eq('is_active', true)
          .lt('updated_at', startedAt)
          .select('id'),
        `deactivate ${table}`,
      ) as { id: string }[];
    const deactivatedVariations = await deactivate('variations');
    const deactivatedExercises = await deactivate('exercises');

    return {
      exercisesUpserted: exerciseIds.size,
      variationsUpserted: variationIds.size,
      deactivated: deactivatedVariations.length + deactivatedExercises.length,
    };
  }
}
