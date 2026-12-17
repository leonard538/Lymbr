import { compareVersions, isVersionSupported } from './version.js';

describe('versions', () => {
  it('compares part by part, numerically', () => {
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.2.0', '1.10.0')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
    expect(compareVersions('1.0.1', '1.0.0')).toBeGreaterThan(0);
  });

  it('treats missing and odd parts as 0', () => {
    expect(compareVersions('1', '1.0.0')).toBe(0);
    expect(compareVersions('1.x.2', '1.0.2')).toBe(0);
    expect(compareVersions(' 1.2 ', '1.2.0')).toBe(0);
    expect(compareVersions('1.-3.0', '1.0.0')).toBe(0);
  });

  it('blocks only versions below the minimum', () => {
    expect(isVersionSupported('1.0.0', '1.0.0')).toBe(true);
    expect(isVersionSupported('1.1.0', '1.0.5')).toBe(true);
    expect(isVersionSupported('1.0.0', '1.0.1')).toBe(false);
    expect(isVersionSupported('1.0.0', null)).toBe(true);
    expect(isVersionSupported('1.0.0', undefined)).toBe(true);
    expect(isVersionSupported('1.0.0', '')).toBe(true);
  });
});
