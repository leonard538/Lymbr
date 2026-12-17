import { routeForPush } from '@/features/notifications/routes';
import { formatCardRecord, formatWhen, nameOf } from '@/features/social/format';
import { toServerRow } from '@/db/upload';

describe('routeForPush', () => {
  it('opens the screen for each notification type', () => {
    expect(routeForPush({ type: 'friend_request' })).toBe('/friends?tab=friends');
    expect(routeForPush({ type: 'friend_accepted' })).toBe('/friends?tab=friends');
    expect(routeForPush({ type: 'plan_shared', planId: 'p1' })).toBe('/friend-plan/p1');
    expect(routeForPush({ type: 'plan_shared' })).toBe('/friends?tab=notifications');
    expect(routeForPush({ type: 'buddy_invite' })).toBe('/friends?tab=feed');
    expect(routeForPush({ type: 'like', sessionId: 's1' })).toBe('/friend-session/s1');
    expect(routeForPush({ type: 'comment', sessionId: 's1' })).toBe('/friend-session/s1');
    expect(routeForPush({ type: 'buddy_accepted', sessionId: null })).toBe(
      '/friends?tab=notifications',
    );
  });

  it('ignores reminders and unknown types', () => {
    expect(routeForPush({ type: 'plan_reminder' })).toBeNull();
    expect(routeForPush({})).toBeNull();
  });
});

describe('social format', () => {
  const now = new Date('2026-11-03T12:00:00Z');

  it('says today, yesterday or the date', () => {
    expect(formatWhen('2026-11-03T08:40:00Z', 'UTC', now)).toBe('Today 08:40');
    expect(formatWhen('2026-11-02T19:10:00Z', 'UTC', now)).toBe('Yesterday 19:10');
    expect(formatWhen('2026-10-28T19:10:00Z', 'UTC', now)).toMatch(/28 Oct/);
  });

  it('uses the time zone for the day', () => {
    // 23:30 UTC on the 2nd is already the 3rd in Manila.
    expect(formatWhen('2026-11-02T23:30:00Z', 'Asia/Manila', now)).toBe('Today 07:30');
  });

  it('prefers the display name', () => {
    const base = { id: 'a', username: 'ana', avatar_path: null };
    expect(nameOf({ ...base, display_name: 'Ana' })).toBe('Ana');
    expect(nameOf({ ...base, display_name: '  ' })).toBe('ana');
    expect(nameOf(null)).toBe('Someone');
  });

  it('formats records in the reader’s unit', () => {
    const r = {
      variation: 'Lat Pulldown',
      unit_group: 'mass' as const,
      weight_kg: 70,
      stack_level: null,
      reps: 8,
      volume_kg: null,
      stack_volume: null,
    };
    expect(formatCardRecord({ ...r, record_type: 'heaviest' }, 'kg')).toBe('70 kg');
    expect(formatCardRecord({ ...r, record_type: 'rep_at_weight' }, 'kg')).toBe('70 kg × 8');
    expect(
      formatCardRecord(
        {
          ...r,
          record_type: 'session_volume',
          unit_group: 'stack',
          weight_kg: null,
          stack_volume: 240,
        },
        'kg',
      ),
    ).toBe('Volume Stack 240');
  });
});

describe('profile settings upload', () => {
  it('sends notification settings as a JSON object', () => {
    expect(
      toServerRow(
        'profiles',
        { notification_settings: '{"like":false,"comment":true}' },
        { profiles: ['notification_settings'] },
      ),
    ).toEqual({ notification_settings: { like: false, comment: true } });
  });
});
