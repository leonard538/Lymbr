// Minimum supported app version (api.md 6.3): app_config.min_supported_version
// blocks builds too old to talk to the server safely.

/** `1.2.3` → [1, 2, 3]; missing or non-numeric parts count as 0. */
function parts(version: string): number[] {
  const out = version
    .trim()
    .split('.')
    .slice(0, 3)
    .map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
  while (out.length < 3) out.push(0);
  return out;
}

/** Negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) {
    const d = x[i]! - y[i]!;
    if (d !== 0) return d;
  }
  return 0;
}

/** True when `current` is at least `minimum`. An unknown minimum never blocks. */
export function isVersionSupported(current: string, minimum: string | null | undefined): boolean {
  if (!minimum) return true;
  return compareVersions(current, minimum) >= 0;
}
