import { createHash } from 'node:crypto';
import {
  celebrationsForSet,
  formatRecord,
  prRecordId,
  rebuildPRs,
  sessionBests,
  type PrRecord,
  type PrSet,
} from './prs.js';
import { LB_TO_KG } from './units.js';
import { LYMBR_NAMESPACE, uuidV5 } from './uuid.js';

/** Reference v5 using Node's SHA-1, to check the hand-written one. */
function referenceV5(name: string, namespace: string): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1')
    .update(Buffer.concat([ns, Buffer.from(name, 'utf8')]))
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const h = hash.subarray(0, 16).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

describe('uuidV5', () => {
  it('matches the RFC 4122 DNS example', () => {
    expect(uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe(
      '2ed6657d-e927-568b-95e1-2665a8aea6a2',
    );
  });
  it.each(['', 'a', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(200), 'Ünïcødé ✓'])(
    'matches node crypto for %j',
    (name) => {
      expect(uuidV5(name)).toBe(referenceV5(name, LYMBR_NAMESPACE));
    },
  );
  it('is stable and distinct per name', () => {
    expect(uuidV5('a')).toBe(uuidV5('a'));
    expect(uuidV5('a')).not.toBe(uuidV5('b'));
  });
  it('rejects a bad namespace', () => {
    expect(() => uuidV5('a', 'nope')).toThrow('Invalid namespace');
  });
});

let seq = 0;
function set(p: Partial<PrSet> & { sessionId?: string }): PrSet {
  seq += 1;
  const n = String(seq).padStart(3, '0');
  return {
    id: `s${n}`,
    sessionId: 'A',
    localDate: '2026-11-01',
    completedAt: `2026-11-01T10:${n.slice(1)}:00Z`,
    setType: 'working',
    weightValue: 50,
    weightUnit: 'kg',
    weightKg: 50,
    reps: 10,
    sessionFinished: true,
    ...p,
  };
}
const current = (records: PrRecord[]) => records.filter((r) => r.supersededAt === null);
const find = (records: PrRecord[], type: string, group = 'mass') =>
  current(records).find((r) => r.recordType === type && r.unitGroup === group);

describe('rebuildPRs', () => {
  it('creates records for the first set without a celebration', () => {
    const first = set({});
    const records = rebuildPRs([first]);
    expect(records.map((r) => r.recordType)).toEqual([
      'heaviest',
      'rep_at_weight',
      'session_volume',
    ]);
    expect(celebrationsForSet(records, first.id)).toEqual([]);
    expect(sessionBests(records, 'A')).toEqual([]);
  });

  it('celebrates a heavier working set', () => {
    const a = set({ weightKg: 50 });
    const b = set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 55, weightValue: 55 });
    const records = rebuildPRs([a, b]);
    const c = celebrationsForSet(records, b.id);
    expect(c.map((r) => r.recordType)).toEqual(['heaviest']);
    expect(find(records, 'heaviest')!.weightKg).toBe(55);
    // The beaten record gets superseded at the new set's time.
    expect(records.find((r) => r.setId === a.id && r.recordType === 'heaviest')!.supersededAt).toBe(
      b.completedAt,
    );
  });

  it('gives a rep PR for more reps at the same weight', () => {
    const a = set({ reps: 8 });
    const b = set({ sessionId: 'B', localDate: '2026-11-03', reps: 10 });
    const c = celebrationsForSet(rebuildPRs([a, b]), b.id);
    expect(c.map((r) => r.recordType)).toEqual(['rep_at_weight']);
  });

  it('gives a rep PR at a lighter weight only for that weight', () => {
    const heavy = set({ weightKg: 60, reps: 5 });
    const light = set({ weightKg: 40, reps: 10 });
    const lighterMore = set({ sessionId: 'B', localDate: '2026-11-04', weightKg: 40, reps: 12 });
    const records = rebuildPRs([heavy, light, lighterMore]);
    const c = celebrationsForSet(records, lighterMore.id);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ recordType: 'rep_at_weight', weightKg: 40, reps: 12 });
    expect(find(records, 'heaviest')!.weightKg).toBe(60);
  });

  it('never counts warm-ups', () => {
    const work = set({ weightKg: 50 });
    const warm = set({ sessionId: 'B', localDate: '2026-11-03', setType: 'warmup', weightKg: 90 });
    const records = rebuildPRs([work, warm]);
    expect(records.some((r) => r.setId === warm.id)).toBe(false);
  });

  it.each(['drop', 'failure'])('lets a %s set set a PR', (setType) => {
    const a = set({ weightKg: 50 });
    const b = set({ sessionId: 'B', localDate: '2026-11-03', setType, weightKg: 52.5 });
    expect(celebrationsForSet(rebuildPRs([a, b]), b.id).map((r) => r.recordType)).toContain(
      'heaviest',
    );
  });

  it('compares lb and kg in kg (50 lb beats 22.5 kg)', () => {
    const kg = set({ weightValue: 22.5, weightUnit: 'kg', weightKg: 22.5 });
    const lb = set({
      sessionId: 'B',
      localDate: '2026-11-03',
      weightValue: 50,
      weightUnit: 'lb',
      weightKg: 50 * LB_TO_KG,
    });
    const records = rebuildPRs([kg, lb]);
    expect(celebrationsForSet(records, lb.id).map((r) => r.recordType)).toContain('heaviest');
    expect(find(records, 'heaviest')!.weightKg).toBe(22.68);
  });

  it('compares stack levels only with stack levels', () => {
    const kg = set({ weightKg: 100, weightValue: 100 });
    const s8 = set({
      sessionId: 'B',
      localDate: '2026-11-02',
      weightUnit: 'stack',
      weightValue: 8,
      weightKg: null,
    });
    const s9 = set({
      sessionId: 'C',
      localDate: '2026-11-03',
      weightUnit: 'stack',
      weightValue: 9,
      weightKg: null,
    });
    const records = rebuildPRs([kg, s8, s9]);
    expect(celebrationsForSet(records, s8.id)).toEqual([]);
    expect(celebrationsForSet(records, s9.id).map((r) => r.recordType)).toEqual(['heaviest']);
    expect(find(records, 'heaviest', 'stack')!.stackLevel).toBe(9);
    expect(find(records, 'heaviest', 'mass')!.weightKg).toBe(100);
  });

  it('skips sets with no load or zero reps', () => {
    const records = rebuildPRs([
      set({ weightUnit: 'stack', weightValue: null, weightKg: null }),
      set({ weightUnit: null, weightValue: null, weightKg: null }),
      set({ reps: 0 }),
    ]);
    expect(records).toEqual([]);
  });

  it('records a heaviest PR for a set without reps but no rep PR', () => {
    const records = rebuildPRs([set({ reps: null })]);
    expect(records.map((r) => r.recordType)).toEqual(['heaviest']);
  });

  it('judges session volume at finish and celebrates a better one', () => {
    const a1 = set({ weightKg: 50, reps: 10 });
    const a2 = set({ weightKg: 50, reps: 10 });
    const b1 = set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 50, reps: 12 });
    const b2 = set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 50, reps: 12 });
    const records = rebuildPRs([a1, a2, b1, b2]);
    const best = sessionBests(records, 'B').find((r) => r.recordType === 'session_volume');
    expect(best).toMatchObject({ volumeKg: 1200, setId: null, achievedAt: b2.completedAt });
    expect(formatRecord(best!, 'kg')).toBe('Volume 1200 kg');
  });

  it('does not judge volume while the session is still open', () => {
    const a = set({});
    const b = set({ sessionId: 'B', localDate: '2026-11-03', reps: 20, sessionFinished: false });
    const records = rebuildPRs([a, b]);
    expect(sessionBests(records, 'B').map((r) => r.recordType)).toEqual(['rep_at_weight']);
  });

  it('keeps stack volume apart and checks mixed sessions once per group', () => {
    const a = [
      set({ weightUnit: 'stack', weightValue: 8, weightKg: null, reps: 10 }),
      set({ weightKg: 20, reps: 10 }),
    ];
    const b = [
      set({
        sessionId: 'B',
        localDate: '2026-11-03',
        weightUnit: 'stack',
        weightValue: 8,
        weightKg: null,
        reps: 12,
      }),
      set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 20, reps: 5 }),
    ];
    const records = rebuildPRs([...a, ...b]);
    const vol = sessionBests(records, 'B').filter((r) => r.recordType === 'session_volume');
    expect(vol).toHaveLength(1);
    expect(vol[0]).toMatchObject({ unitGroup: 'stack', stackVolume: 96 });
    expect(formatRecord(vol[0]!, 'kg')).toBe('Volume Stack 96');
    expect(current(records).filter((r) => r.recordType === 'session_volume')).toHaveLength(2);
  });

  it('ignores negative loads in volume (assisted with unknown body weight)', () => {
    const records = rebuildPRs([set({ weightKg: -20, reps: 8 })]);
    expect(records.some((r) => r.recordType === 'session_volume')).toBe(false);
  });

  it('restores the previous record when the PR set is deleted', () => {
    const a = set({ weightKg: 50 });
    const b = set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 55 });
    expect(find(rebuildPRs([a, b]), 'heaviest')!.setId).toBe(b.id);
    expect(find(rebuildPRs([a]), 'heaviest')!.setId).toBe(a.id);
  });

  it('reorders history when a set is back-dated before the current PR', () => {
    const now = set({ sessionId: 'B', localDate: '2026-11-10', weightKg: 55 });
    const older = set({ sessionId: 'A', localDate: '2026-11-01', weightKg: 50 });
    const records = rebuildPRs([now, older]);
    expect(celebrationsForSet(records, now.id).map((r) => r.recordType)).toContain('heaviest');
    expect(celebrationsForSet(records, older.id)).toEqual([]);
  });

  it('breaks ties on date and time by set id', () => {
    const x = set({ id: 'b', completedAt: '2026-11-01T10:00:00Z', weightKg: 50 });
    const y = set({ id: 'a', completedAt: '2026-11-01T10:00:00Z', weightKg: 55 });
    expect(find(rebuildPRs([x, y]), 'heaviest')!.setId).toBe('a');
  });

  it('is idempotent', () => {
    const sets = [set({}), set({ sessionId: 'B', localDate: '2026-11-03', weightKg: 60 })];
    expect(rebuildPRs(sets)).toEqual(rebuildPRs(sets));
    expect(rebuildPRs([...sets].reverse())).toEqual(rebuildPRs(sets));
  });
});

describe('PR helpers', () => {
  const a = set({ weightKg: 22.5, reps: 8 });
  const records = rebuildPRs([a]);

  it('formats records in the display unit', () => {
    expect(formatRecord(records[0]!, 'kg')).toBe('Heaviest 22.5 kg');
    expect(formatRecord(records[1]!, 'lb')).toBe('Reps 8 at 49.6 lb');
    const stack = rebuildPRs([set({ weightUnit: 'stack', weightValue: 9, weightKg: null })]);
    expect(formatRecord(stack[0]!, 'kg')).toBe('Heaviest Stack 9');
  });

  it('gives each record a stable id', () => {
    const id = prRecordId('owner', 'var', records[0]!);
    expect(id).toBe(prRecordId('owner', 'var', rebuildPRs([a])[0]!));
    expect(id).not.toBe(prRecordId('owner', 'var', records[1]!));
    expect(prRecordId('owner', 'var', records[2]!)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
