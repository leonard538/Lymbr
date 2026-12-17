// Upload logic for the PowerSync connector (api.md section 3), kept free of
// React Native imports so it can be unit-tested.

export type CrudOp = 'PUT' | 'PATCH' | 'DELETE';

export interface CrudLike {
  op: CrudOp;
  table: string;
  id: string;
  opData?: Record<string, unknown>;
}

export interface ApiResult {
  /** HTTP status, 0 when the request never reached the server. */
  status: number;
  error: { code?: string; message: string } | null;
  /** Rows the server touched (for PATCH/soft delete), when known. */
  count?: number | null;
}

export interface UploadApi {
  upsert(table: string, row: Record<string, unknown>): Promise<ApiResult>;
  update(table: string, id: string, changes: Record<string, unknown>): Promise<ApiResult>;
}

export interface FailedUpload {
  table: string;
  id: string;
  op: CrudOp;
  data: Record<string, unknown>;
  code: string;
  message: string;
}

/** Thrown for temporary problems: PowerSync keeps the queue and retries. */
export class RetryableUploadError extends Error {}

/**
 * Temporary: no connection, timeouts, 5xx, expired token (401), rate limits.
 * Everything else (RLS 42501, constraint 23xxx, bad data 22xxx, other 4xx)
 * will fail the same way on every retry.
 */
export function isRetryable(result: ApiResult): boolean {
  const { status } = result;
  return status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;
}

/** Local JSON text → Postgres arrays for array columns. */
export function toServerRow(
  table: string,
  data: Record<string, unknown>,
  arrayColumns: Record<string, string[]>,
): Record<string, unknown> {
  const columns = arrayColumns[table];
  if (!columns) return data;
  const out = { ...data };
  for (const col of columns) {
    const value = out[col];
    if (typeof value === 'string') {
      try {
        out[col] = JSON.parse(value);
      } catch {
        out[col] = null;
      }
    }
  }
  return out;
}

/**
 * Sends one local transaction's changes in order.
 * - PUT → upsert, PATCH → update, DELETE → soft delete (never a hard delete).
 * - A temporary failure throws RetryableUploadError: nothing is lost, the
 *   whole transaction is retried later (upserts/updates are idempotent).
 * - A permanent failure is recorded through `onFailed` and the rest continue,
 *   so one bad row never blocks the queue and is never silently dropped.
 */
export async function uploadOps(
  ops: CrudLike[],
  api: UploadApi,
  onFailed: (failure: FailedUpload) => Promise<void>,
  arrayColumns: Record<string, string[]> = {},
  now: () => string = () => new Date().toISOString(),
): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  for (const op of ops) {
    const data = toServerRow(op.table, op.opData ?? {}, arrayColumns);
    let result: ApiResult;
    if (op.op === 'PUT') {
      result = await api.upsert(op.table, { ...data, id: op.id });
    } else if (op.op === 'PATCH') {
      result = await api.update(op.table, op.id, data);
    } else {
      result = await api.update(op.table, op.id, { deleted_at: now() });
    }

    if (result.error && isRetryable(result)) {
      throw new RetryableUploadError(`${op.table} ${op.op}: ${result.error.message}`);
    }
    const missing = !result.error && op.op !== 'PUT' && result.count === 0;
    if (result.error || missing) {
      failed++;
      await onFailed({
        table: op.table,
        id: op.id,
        op: op.op,
        data,
        code: result.error?.code ?? (missing ? 'NOT_FOUND' : String(result.status)),
        message:
          result.error?.message ?? 'The row does not exist on the server or you cannot change it.',
      });
    } else {
      sent++;
    }
  }
  return { sent, failed };
}
