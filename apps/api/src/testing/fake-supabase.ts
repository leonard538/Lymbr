/**
 * Minimal stand-in for the supabase-js query builder in unit tests. Every
 * chained call is recorded; awaiting the chain asks `respond` for the result.
 */
export interface Call {
  table: string;
  ops: [string, unknown[]][];
}

export type Responder = (call: Call) => { data: unknown; error: { message: string } | null };

export function fakeSupabase(respond: Responder) {
  const calls: Call[] = [];
  const rpcCalls: [string, unknown][] = [];
  const removed: string[][] = [];
  const builder = (table: string) => {
    const call: Call = { table, ops: [] };
    calls.push(call);
    const chain: Record<string, unknown> = {};
    for (const op of ['select', 'insert', 'update', 'delete', 'eq', 'is', 'in', 'lt', 'returns']) {
      chain[op] = (...args: unknown[]) => {
        call.ops.push([op, args]);
        return chain;
      };
    }
    const settle = () => Promise.resolve(respond(call));
    chain.maybeSingle = () => {
      call.ops.push(['maybeSingle', []]);
      return settle();
    };
    chain.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      settle().then(ok, fail);
    return chain;
  };
  const client = {
    from: builder,
    rpc: (name: string, args: unknown) => {
      rpcCalls.push([name, args]);
      return Promise.resolve(respond({ table: `rpc:${name}`, ops: [] }));
    },
    storage: {
      from: () => ({
        remove: (
          paths: string[],
        ): Promise<{ data: unknown; error: { message: string } | null }> => {
          removed.push(paths);
          return Promise.resolve({ data: [], error: null });
        },
      }),
    },
  };
  return { client, calls, rpcCalls, removed };
}

export const opsOf = (call: Call) => call.ops.map(([op]) => op);
