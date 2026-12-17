import {
  LB_TO_KG,
  computeSetWeightKg,
  formatDistance,
  formatDuration,
  formatNumber,
  formatWeight,
  fromKg,
  parseDuration,
  pickUnit,
  speakWeight,
  toKg,
  weightStep,
} from './units.js';

const base = { usesBodyweight: false, isAssisted: false, bodyweightKg: null };

describe('kg and lb', () => {
  it('uses the exact constant', () => {
    expect(LB_TO_KG).toBe(0.45359237);
    expect(toKg(100, 'lb')).toBeCloseTo(45.359237, 9);
    expect(toKg(20, 'kg')).toBe(20);
    expect(fromKg(45.359237, 'lb')).toBeCloseTo(100, 9);
    expect(fromKg(20, 'kg')).toBe(20);
  });
});

describe('computeSetWeightKg', () => {
  it('converts mixed units to kg', () => {
    expect(computeSetWeightKg({ ...base, weightValue: 55, weightUnit: 'lb' })).toBeCloseTo(
      24.9476,
      4,
    );
    expect(computeSetWeightKg({ ...base, weightValue: 60, weightUnit: 'kg' })).toBe(60);
  });

  it('gives stack sets no kg value', () => {
    expect(computeSetWeightKg({ ...base, weightValue: 8, weightUnit: 'stack' })).toBeNull();
  });

  it('returns null without a load on a normal variation', () => {
    expect(computeSetWeightKg({ ...base, weightValue: null, weightUnit: null })).toBeNull();
    expect(computeSetWeightKg({ ...base, weightValue: 10, weightUnit: null })).toBeNull();
  });

  it('adds body weight for bodyweight variations', () => {
    const bw = { ...base, usesBodyweight: true, bodyweightKg: 70 };
    expect(computeSetWeightKg({ ...bw, weightValue: 10, weightUnit: 'kg' })).toBe(80);
    expect(computeSetWeightKg({ ...bw, weightValue: null, weightUnit: null })).toBe(70);
    expect(
      computeSetWeightKg({ ...bw, bodyweightKg: null, weightValue: 10, weightUnit: 'kg' }),
    ).toBe(10);
    expect(
      computeSetWeightKg({ ...bw, bodyweightKg: null, weightValue: null, weightUnit: null }),
    ).toBeNull();
  });

  it('subtracts assistance for assisted variations', () => {
    const assisted = { ...base, isAssisted: true, bodyweightKg: 70 };
    expect(computeSetWeightKg({ ...assisted, weightValue: 20, weightUnit: 'kg' })).toBe(50);
    expect(
      computeSetWeightKg({ ...assisted, bodyweightKg: null, weightValue: 20, weightUnit: 'kg' }),
    ).toBe(-20);
  });
});

describe('formatting', () => {
  it('rounds for display only', () => {
    expect(formatNumber(24.94758)).toBe('24.95');
    expect(formatNumber(20)).toBe('20');
    expect(formatNumber(-0.001)).toBe('0');
    expect(formatNumber(1.26, 1)).toBe('1.3');
  });

  it('always shows the unit', () => {
    expect(formatWeight(55, 'lb')).toBe('55 lb');
    expect(formatWeight(24.5, 'kg')).toBe('24.5 kg');
    expect(formatWeight(8, 'stack')).toBe('Stack 8');
  });

  it('speaks units in full', () => {
    expect(speakWeight(55, 'lb')).toBe('55 pounds');
    expect(speakWeight(20, 'kg')).toBe('20 kilograms');
    expect(speakWeight(8, 'stack')).toBe('Stack 8');
  });

  it('formats durations and distances', () => {
    expect(formatDuration(45)).toBe('0:45');
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(-5)).toBe('0:00');
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(1250)).toBe('1.25 km');
  });

  it('parses durations', () => {
    expect(parseDuration('90')).toBe(90);
    expect(parseDuration('1:30')).toBe(90);
    expect(parseDuration('1:00:05')).toBe(3605);
    expect(parseDuration('1:2:3:4')).toBeNull();
    expect(parseDuration('1:x')).toBeNull();
  });
});

describe('keypad and unit choice', () => {
  it('steps by unit', () => {
    expect(weightStep('kg')).toBe(2.5);
    expect(weightStep('lb')).toBe(5);
    expect(weightStep('stack')).toBe(1);
  });

  it('remembers the last unit, then the variation default, then the profile', () => {
    expect(pickUnit('stack', 'kg', 'lb')).toBe('stack');
    expect(pickUnit(null, 'kg', 'lb')).toBe('kg');
    expect(pickUnit(null, null, 'lb')).toBe('lb');
  });
});
