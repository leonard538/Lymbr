// Pure mapping from the wger API to our library rows (data-model.md 4.2,
// api.md 6.3). Checked against https://wger.de/api/v2/exerciseinfo/ (Dec 2026):
// exercises carry a `variation_group` UUID (or null) and translations per
// language; English is language 2.

export const WGER_ENGLISH = 2;
/** wger equipment "none (bodyweight exercise)". */
export const WGER_EQUIPMENT_NONE = 7;
/** wger equipment "Pull-up bar". */
export const WGER_EQUIPMENT_PULLUP_BAR = 6;
/** wger category "Cardio". */
export const WGER_CATEGORY_CARDIO = 15;

export interface WgerExercise {
  id: number;
  category: { id: number; name: string };
  muscles: { id: number }[];
  muscles_secondary: { id: number }[];
  equipment: { id: number; name: string }[];
  license: { short_name: string };
  license_author: string | null;
  images: { image: string; is_main: boolean; thumbnails?: { medium?: string } }[];
  translations: { language: number; name: string; description: string | null }[];
  variation_group: string | null;
}

export interface ExerciseRow {
  wger_key: string;
  source: 'wger';
  name: string;
  description: string | null;
  category: string;
  image_url: string | null;
  is_active: true;
}

export interface VariationRow {
  wger_exercise_id: number;
  exercise_wger_key: string;
  source: 'wger';
  name: string;
  description: string | null;
  tracking_type: 'weight_reps' | 'duration';
  uses_bodyweight: boolean;
  image_url: string | null;
  license_name: string;
  license_author: string | null;
  is_active: true;
}

export interface ExerciseMuscleRow {
  exercise_wger_key: string;
  muscle_group_id: number;
  role: 'primary' | 'secondary';
}

export interface VariationEquipmentRow {
  wger_exercise_id: number;
  equipment_wger_id: number;
}

export interface MappedLibrary {
  exercises: ExerciseRow[];
  variations: VariationRow[];
  exerciseMuscles: ExerciseMuscleRow[];
  variationEquipment: VariationEquipmentRow[];
}

/** wger descriptions are HTML; we keep plain text. */
export function stripHtml(html: string | null): string | null {
  if (!html) return null;
  const text = html
    .replace(/<\/(p|li|ul|ol|h\d)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
  return text === '' ? null : text;
}

function englishName(ex: WgerExercise): { name: string; description: string | null } | null {
  const t = ex.translations.find((tr) => tr.language === WGER_ENGLISH && tr.name.trim() !== '');
  return t ? { name: t.name.trim(), description: stripHtml(t.description) } : null;
}

function imageOf(ex: WgerExercise): string | null {
  const main = ex.images.find((i) => i.is_main) ?? ex.images[0];
  return main ? (main.thumbnails?.medium ?? main.image) : null;
}

export function exerciseKey(ex: Pick<WgerExercise, 'id' | 'variation_group'>): string {
  return ex.variation_group ? `group:${ex.variation_group}` : `ex:${ex.id}`;
}

/**
 * Each wger variation group becomes one exercise, each wger exercise a
 * variation. The exercise takes the shortest English name in its group
 * ("Kettlebell Swing" over "2 Handed Kettlebell Swing"). Its muscles are the
 * union over its variations; a muscle primary in any variation is primary.
 */
export function mapWgerLibrary(
  raw: WgerExercise[],
  muscleMap: ReadonlyMap<number, number>,
): MappedLibrary {
  const groups = new Map<
    string,
    { ex: WgerExercise; name: string; description: string | null }[]
  >();
  for (const ex of raw) {
    const en = englishName(ex);
    if (!en) continue;
    const key = exerciseKey(ex);
    const list = groups.get(key) ?? [];
    list.push({ ex, ...en });
    groups.set(key, list);
  }

  const result: MappedLibrary = {
    exercises: [],
    variations: [],
    exerciseMuscles: [],
    variationEquipment: [],
  };

  for (const [key, members] of groups) {
    members.sort((a, b) => a.name.length - b.name.length || a.ex.id - b.ex.id);
    const head = members[0]!;
    result.exercises.push({
      wger_key: key,
      source: 'wger',
      name: head.name,
      description: head.description,
      category: head.ex.category.name,
      image_url: members.map((m) => imageOf(m.ex)).find((url) => url !== null) ?? null,
      is_active: true,
    });

    const roles = new Map<number, 'primary' | 'secondary'>();
    for (const { ex, name, description } of members) {
      const equipmentIds = ex.equipment.map((e) => e.id);
      result.variations.push({
        wger_exercise_id: ex.id,
        exercise_wger_key: key,
        source: 'wger',
        name,
        description,
        tracking_type: ex.category.id === WGER_CATEGORY_CARDIO ? 'duration' : 'weight_reps',
        uses_bodyweight:
          ex.category.id !== WGER_CATEGORY_CARDIO &&
          (equipmentIds.includes(WGER_EQUIPMENT_NONE) ||
            equipmentIds.includes(WGER_EQUIPMENT_PULLUP_BAR)),
        image_url: imageOf(ex),
        license_name: ex.license.short_name,
        license_author: ex.license_author?.trim() || null,
        is_active: true,
      });
      for (const id of equipmentIds) {
        if (id !== WGER_EQUIPMENT_NONE) {
          result.variationEquipment.push({ wger_exercise_id: ex.id, equipment_wger_id: id });
        }
      }
      for (const m of ex.muscles) {
        const group = muscleMap.get(m.id);
        if (group !== undefined) roles.set(group, 'primary');
      }
      for (const m of ex.muscles_secondary) {
        const group = muscleMap.get(m.id);
        if (group !== undefined && !roles.has(group)) roles.set(group, 'secondary');
      }
    }
    for (const [muscleGroupId, role] of roles) {
      result.exerciseMuscles.push({ exercise_wger_key: key, muscle_group_id: muscleGroupId, role });
    }
  }

  return result;
}
