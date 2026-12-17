import { jest } from '@jest/globals';
import type { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { fakeSupabase, opsOf, type Call } from '../testing/fake-supabase.js';
import type { ExpoMessage, ExpoPushClient, ExpoTicket } from './expo-push.client.js';
import { PushService } from './push.service.js';

const ROW = {
  id: 'n1',
  recipient_id: 'whi',
  actor_id: 'ana',
  type: 'comment',
  session_id: 's1',
  plan_id: null,
  friendship_id: null,
  buddy_tag_id: null,
};

function setup(
  over: { claimed?: unknown; settings?: unknown; tokens?: string[]; tickets?: ExpoTicket[] } = {},
) {
  const fake = fakeSupabase((call: Call) => {
    const ops = opsOf(call);
    if (call.table === 'notifications')
      return { data: 'claimed' in over ? over.claimed : ROW, error: null };
    if (call.table === 'profiles' && ops.includes('select')) {
      const fields = call.ops[0]?.[1][0];
      if (fields === 'notification_settings') {
        return { data: { notification_settings: over.settings ?? { like: true } }, error: null };
      }
      return { data: { display_name: 'Ana' }, error: null };
    }
    if (call.table === 'sessions') return { data: { plan_name_snapshot: 'Push Day' }, error: null };
    if (call.table === 'push_tokens' && ops.includes('delete')) return { data: null, error: null };
    if (call.table === 'push_tokens') {
      return { data: (over.tokens ?? ['tok-a', 'tok-b']).map((token) => ({ token })), error: null };
    }
    return { data: null, error: { message: `unexpected ${call.table}` } };
  });
  const send = jest.fn<(m: ExpoMessage[]) => Promise<ExpoTicket[]>>().mockResolvedValue(
    over.tickets ?? [
      { status: 'ok', id: 't1' },
      { status: 'ok', id: 't2' },
    ],
  );
  const service = new PushService(
    { client: fake.client } as unknown as SupabaseAdmin,
    { send } as unknown as ExpoPushClient,
  );
  return { service, send, fake };
}

describe('PushService', () => {
  it('claims the row, then pushes to every device without comment text', async () => {
    const { service, send, fake } = setup();
    await expect(service.push('n1')).resolves.toBe('sent');
    const claim = fake.calls[0]!;
    expect(claim.table).toBe('notifications');
    expect(claim.ops).toContainEqual(['is', ['pushed_at', null]]);
    const messages = send.mock.calls[0]![0];
    expect(messages.map((m) => m.to)).toEqual(['tok-a', 'tok-b']);
    expect(messages[0]).toMatchObject({
      title: 'New comment',
      body: 'Ana commented on your Push Day',
      data: { notificationId: 'n1', type: 'comment', sessionId: 's1' },
    });
  });

  it('does nothing for a repeated delivery', async () => {
    const { service, send } = setup({ claimed: null });
    await expect(service.push('n1')).resolves.toBe('duplicate');
    expect(send).not.toHaveBeenCalled();
  });

  it('respects the recipient’s settings', async () => {
    const { service, send } = setup({ settings: { comment: false } });
    await expect(service.push('n1')).resolves.toBe('disabled');
    expect(send).not.toHaveBeenCalled();
  });

  it('skips users without devices', async () => {
    const { service, send } = setup({ tokens: [] });
    await expect(service.push('n1')).resolves.toBe('no_tokens');
    expect(send).not.toHaveBeenCalled();
  });

  it('removes tokens Expo no longer knows', async () => {
    const { service, fake } = setup({
      tickets: [
        { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
        { status: 'ok', id: 't2' },
      ],
    });
    await service.push('n1');
    const removal = fake.calls.find(
      (c) => c.table === 'push_tokens' && opsOf(c).includes('delete'),
    );
    expect(removal?.ops).toContainEqual(['in', ['token', ['tok-a']]]);
  });

  it('reports a database error', async () => {
    const fake = fakeSupabase(() => ({ data: null, error: { message: 'down' } }));
    const service = new PushService(
      { client: fake.client } as unknown as SupabaseAdmin,
      { send: jest.fn() } as unknown as ExpoPushClient,
    );
    await expect(service.push('n1')).rejects.toThrow('claim notification: down');
  });
});
