import {
  RetryableUploadError,
  isRetryable,
  toServerRow,
  uploadOps,
  type ApiResult,
  type UploadApi,
} from '@/db/upload';

const ok: ApiResult = { status: 200, error: null, count: 1 };

function fakeApi(results: ApiResult[]) {
  const calls: {
    kind: 'upsert' | 'update';
    table: string;
    id?: string;
    data: Record<string, unknown>;
  }[] = [];
  const queue = [...results];
  const api: UploadApi = {
    async upsert(table, row) {
      calls.push({ kind: 'upsert', table, data: row });
      return queue.shift() ?? ok;
    },
    async update(table, id, changes) {
      calls.push({ kind: 'update', table, id, data: changes });
      return queue.shift() ?? ok;
    },
  };
  return { api, calls };
}

describe('isRetryable', () => {
  it.each([0, 401, 408, 429, 500, 503])('retries status %i', (status) => {
    expect(isRetryable({ status, error: { message: 'x' } })).toBe(true);
  });
  it.each([400, 403, 404, 409, 422])('does not retry status %i', (status) => {
    expect(isRetryable({ status, error: { message: 'x' } })).toBe(false);
  });
});

describe('toServerRow', () => {
  it('parses JSON array columns and leaves other tables alone', () => {
    expect(
      toServerRow('plans', { schedule_days: '[1,3]', name: 'A' }, { plans: ['schedule_days'] }),
    ).toEqual({
      schedule_days: [1, 3],
      name: 'A',
    });
    expect(
      toServerRow('plans', { schedule_days: 'not json' }, { plans: ['schedule_days'] }),
    ).toEqual({ schedule_days: null });
    const row = { schedule_days: '[1]' };
    expect(toServerRow('sets', row, { plans: ['schedule_days'] })).toBe(row);
  });
});

describe('uploadOps', () => {
  const now = () => '2026-12-11T00:00:00.000Z';

  it('maps PUT to upsert, PATCH to update and DELETE to a soft delete', async () => {
    const { api, calls } = fakeApi([]);
    const res = await uploadOps(
      [
        { op: 'PUT', table: 'plans', id: 'p1', opData: { name: 'Push', schedule_days: '[1]' } },
        { op: 'PATCH', table: 'plans', id: 'p1', opData: { name: 'Push A' } },
        { op: 'DELETE', table: 'plans', id: 'p1' },
      ],
      api,
      jest.fn(),
      { plans: ['schedule_days'] },
      now,
    );
    expect(res).toEqual({ sent: 3, failed: 0 });
    expect(calls).toEqual([
      { kind: 'upsert', table: 'plans', data: { name: 'Push', schedule_days: [1], id: 'p1' } },
      { kind: 'update', table: 'plans', id: 'p1', data: { name: 'Push A' } },
      { kind: 'update', table: 'plans', id: 'p1', data: { deleted_at: now() } },
    ]);
  });

  it('records a rejected row and keeps sending the rest', async () => {
    const { api, calls } = fakeApi([{ status: 403, error: { code: '42501', message: 'RLS' } }, ok]);
    const onFailed = jest.fn(async () => {});
    const res = await uploadOps(
      [
        { op: 'PUT', table: 'sets', id: 's1', opData: { reps: 5 } },
        { op: 'PUT', table: 'sets', id: 's2', opData: { reps: 6 } },
      ],
      api,
      onFailed,
    );
    expect(res).toEqual({ sent: 1, failed: 1 });
    expect(calls).toHaveLength(2);
    expect(onFailed).toHaveBeenCalledWith({
      table: 'sets',
      id: 's1',
      op: 'PUT',
      data: { reps: 5 },
      code: '42501',
      message: 'RLS',
    });
  });

  it('records an update that matched no row as NOT_FOUND', async () => {
    const { api } = fakeApi([{ status: 204, error: null, count: 0 }]);
    const onFailed = jest.fn(async () => {});
    await uploadOps([{ op: 'PATCH', table: 'sets', id: 's1', opData: { reps: 5 } }], api, onFailed);
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ code: 'NOT_FOUND' }));
  });

  it('throws on a temporary failure so the queue is retried', async () => {
    const { api } = fakeApi([{ status: 0, error: { message: 'Network request failed' } }]);
    const onFailed = jest.fn(async () => {});
    await expect(
      uploadOps([{ op: 'PUT', table: 'sets', id: 's1', opData: {} }], api, onFailed),
    ).rejects.toBeInstanceOf(RetryableUploadError);
    expect(onFailed).not.toHaveBeenCalled();
  });
});
