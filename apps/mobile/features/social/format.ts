// Social text helpers (design.md 4, 8.12).
import { formatShortDate, localDate, localTime } from '@lymbr/shared';
import type { CardRecord, PublicProfile } from './api';
import { formatNumber, fromKg, type MassUnit } from '@lymbr/shared';

/** `Today 8:40`, `Yesterday 19:10`, `2 Nov`. */
export function formatWhen(iso: string, timeZone: string, now = new Date()): string {
  const at = new Date(iso);
  const day = localDate(at, timeZone);
  const today = localDate(now, timeZone);
  const yesterday = localDate(new Date(now.getTime() - 86_400_000), timeZone);
  if (day === today) return `Today ${localTime(at, timeZone)}`;
  if (day === yesterday) return `Yesterday ${localTime(at, timeZone)}`;
  return formatShortDate(day);
}

export function nameOf(p: PublicProfile | null | undefined): string {
  if (!p) return 'Someone';
  return p.display_name?.trim() || p.username;
}

/** `Lat Pulldown  70 kg × 8`. */
export function formatCardRecord(r: CardRecord, unit: MassUnit): string {
  const load =
    r.unit_group === 'stack'
      ? `Stack ${formatNumber(r.stack_level ?? r.stack_volume ?? 0)}`
      : `${formatNumber(fromKg(r.weight_kg ?? r.volume_kg ?? 0, unit), 1)} ${unit}`;
  if (r.record_type === 'rep_at_weight') return `${load} × ${r.reps}`;
  if (r.record_type === 'session_volume') return `Volume ${load}`;
  return load;
}
