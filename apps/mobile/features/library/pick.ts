// The library doubles as a picker. `mode` says what a chosen variation is for
// and `target` which row it applies to; `back` is where to return.
import {
  addAlternative,
  addPlanEntry,
  addSessionEntry,
  setPlanEntryVariation,
  swapSessionEntry,
} from '@/db/actions';

export type PickMode = 'session-add' | 'swap' | 'plan-add' | 'plan-alt' | 'plan-preferred';

export type PickParams = {
  mode?: PickMode;
  target?: string;
  back?: string;
};

export const pickTitles: Record<PickMode, string> = {
  'session-add': 'Add exercise',
  swap: 'Swap for',
  'plan-add': 'Add to plan',
  'plan-alt': 'Add alternative',
  'plan-preferred': 'Change variation',
};

export async function applyPick(
  userId: string,
  mode: PickMode,
  target: string,
  variationId: string,
) {
  switch (mode) {
    case 'session-add':
      await addSessionEntry(userId, target, variationId);
      break;
    case 'swap':
      await swapSessionEntry(target, variationId);
      break;
    case 'plan-add':
      await addPlanEntry(userId, target, variationId);
      break;
    case 'plan-alt':
      await addAlternative(userId, target, variationId);
      break;
    case 'plan-preferred':
      await setPlanEntryVariation(target, variationId);
      break;
  }
}

export function pickQuery(p: PickParams): string {
  if (!p.mode || !p.target) return '';
  const q = new URLSearchParams({ mode: p.mode, target: p.target, back: p.back ?? '/' });
  return `?${q.toString()}`;
}
