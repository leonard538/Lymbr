import {
  PowerSyncDatabase,
  type AbstractPowerSyncDatabase,
  type PowerSyncBackendConnector,
} from '@powersync/react-native';
import { randomUUID } from 'expo-crypto';
import { env } from '@/lib/env';
import { supabase } from '@/lib/supabase';
import { ARRAY_COLUMNS, AppSchema } from './schema';
import { uploadOps, type ApiResult, type CrudLike, type UploadApi } from './upload';

export const db = new PowerSyncDatabase({
  schema: AppSchema,
  database: { dbFilename: 'lymbr.db' },
});

/** Client-generated UUIDs so rows can be created offline (rules.md section 2). */
export const newId = (): string => randomUUID();

export const nowIso = (): string => new Date().toISOString();

const supabaseApi: UploadApi = {
  async upsert(table, row): Promise<ApiResult> {
    const { error, status } = await supabase.from(table).upsert(row);
    return { status, error };
  },
  async update(table, id, changes): Promise<ApiResult> {
    const { error, status, count } = await supabase
      .from(table)
      .update(changes, { count: 'exact' })
      .eq('id', id);
    return { status, error, count };
  },
};

export class SupabaseConnector implements PowerSyncBackendConnector {
  async fetchCredentials() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) return null;
    return {
      endpoint: env.powersyncUrl,
      token: data.session.access_token,
      expiresAt: data.session.expires_at ? new Date(data.session.expires_at * 1000) : undefined,
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;
    const ops: CrudLike[] = transaction.crud.map((c) => ({
      op: c.op as CrudLike['op'],
      table: c.table,
      id: c.id,
      opData: c.opData,
    }));
    await uploadOps(
      ops,
      supabaseApi,
      async (failure) => {
        // IDs and codes only in logs (rules.md section 3).
        console.warn(`Upload rejected: ${failure.table} ${failure.id} ${failure.code}`);
        await database.execute(
          `INSERT INTO failed_uploads (id, table_name, row_id, op, data, error_code, error_message, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            failure.table,
            failure.id,
            failure.op,
            JSON.stringify(failure.data),
            failure.code,
            failure.message,
            nowIso(),
          ],
        );
      },
      ARRAY_COLUMNS,
    );
    await transaction.complete();
  }
}

export const connector = new SupabaseConnector();
