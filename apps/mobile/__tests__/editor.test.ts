import {
  defaultExtras,
  emptyKeypad,
  fieldsFor,
  keypadFromSet,
  toSetValues,
} from '@/features/session/editor';

describe('fieldsFor', () => {
  it('lists keypad fields per tracking type', () => {
    expect(fieldsFor('weight_reps')).toEqual(['weight', 'reps']);
    expect(fieldsFor('reps_only')).toEqual(['reps']);
    expect(fieldsFor('duration')).toEqual(['duration']);
    expect(fieldsFor('distance')).toEqual(['distance']);
    expect(fieldsFor('duration_distance')).toEqual(['duration', 'distance']);
  });
});

describe('toSetValues', () => {
  it('accepts weight and reps, with a comma decimal', () => {
    const r = toSetValues(
      'weight_reps',
      { ...emptyKeypad('kg'), weight: '62,5', reps: '8' },
      defaultExtras,
    );
    expect(r).toEqual({
      ok: true,
      values: expect.objectContaining({ weightValue: 62.5, weightUnit: 'kg', reps: 8 }),
    });
  });

  it('accepts a stack weight', () => {
    const r = toSetValues(
      'weight_reps',
      { ...emptyKeypad('stack'), weight: '8', reps: '12' },
      defaultExtras,
    );
    expect(r.ok && r.values.weightUnit).toBe('stack');
  });

  it('rejects text that is not a number', () => {
    expect(
      toSetValues('weight_reps', { ...emptyKeypad('kg'), weight: 'abc', reps: '8' }, defaultExtras),
    ).toEqual({
      ok: false,
      error: 'Use numbers only.',
    });
  });

  it('parses a duration and rejects a bad one', () => {
    const good = toSetValues('duration', { ...emptyKeypad('kg'), duration: '1:30' }, defaultExtras);
    expect(good.ok && good.values.durationSeconds).toBe(90);
    expect(
      toSetValues('duration', { ...emptyKeypad('kg'), duration: '1:3x' }, defaultExtras).ok,
    ).toBe(false);
  });

  it('ignores fields the tracking type does not use', () => {
    const r = toSetValues(
      'reps_only',
      { ...emptyKeypad('kg'), weight: '100', reps: '10' },
      defaultExtras,
    );
    expect(r.ok && r.values.weightValue).toBeNull();
  });

  it('rejects both RPE and RIR', () => {
    const r = toSetValues(
      'weight_reps',
      { ...emptyKeypad('kg'), weight: '60', reps: '5' },
      { ...defaultExtras, rpe: 8, rir: 2 },
    );
    expect(r.ok).toBe(false);
  });
});

describe('keypadFromSet', () => {
  it('turns a stored set back into keypad text', () => {
    expect(
      keypadFromSet(
        {
          set_type: 'working',
          weight_value: 100,
          weight_unit: 'lb',
          reps: 5,
          reps_left: null,
          reps_right: null,
          duration_seconds: 75,
          distance_m: null,
          rpe: null,
          rir: null,
          note: null,
        },
        'kg',
      ),
    ).toEqual({ weight: '100', unit: 'lb', reps: '5', duration: '1:15', distance: '' });
  });
});
