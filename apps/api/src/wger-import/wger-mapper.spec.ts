import { exerciseKey, mapWgerLibrary, stripHtml, type WgerExercise } from './wger-mapper.js';

const muscleMap = new Map([
  [4, 1], // Pectoralis major → chest
  [2, 5], // Anterior deltoid → front delts
  [5, 9], // Triceps → triceps
]);

function wger(over: Partial<WgerExercise> & { id: number; name?: string }): WgerExercise {
  const { name = `Exercise ${over.id}`, ...rest } = over;
  return {
    category: { id: 11, name: 'Chest' },
    muscles: [],
    muscles_secondary: [],
    equipment: [],
    license: { short_name: 'CC-BY-SA 4' },
    license_author: 'wger.de',
    images: [],
    translations: [
      { language: 1, name: `${name} (de)`, description: null },
      { language: 2, name, description: '<p>Push the bar.</p>' },
    ],
    variation_group: null,
    ...rest,
  };
}

describe('mapWgerLibrary', () => {
  it('turns a variation group into one exercise with many variations', () => {
    const lib = mapWgerLibrary(
      [
        wger({
          id: 10,
          name: 'Incline Dumbbell Bench Press',
          variation_group: 'g1',
          equipment: [{ id: 3, name: 'Dumbbell' }],
          muscles: [{ id: 4 }],
          muscles_secondary: [{ id: 2 }],
        }),
        wger({
          id: 11,
          name: 'Bench Press',
          variation_group: 'g1',
          equipment: [{ id: 1, name: 'Barbell' }],
          muscles: [{ id: 2 }],
          muscles_secondary: [{ id: 5 }, { id: 99 }],
        }),
      ],
      muscleMap,
    );
    expect(lib.exercises).toHaveLength(1);
    expect(lib.exercises[0]).toMatchObject({
      wger_key: 'group:g1',
      name: 'Bench Press',
      category: 'Chest',
      description: 'Push the bar.',
    });
    expect(lib.variations.map((v) => [v.wger_exercise_id, v.name, v.exercise_wger_key])).toEqual([
      [11, 'Bench Press', 'group:g1'],
      [10, 'Incline Dumbbell Bench Press', 'group:g1'],
    ]);
    // Front delts are secondary in one variation, primary in the other → primary.
    expect(lib.exerciseMuscles).toEqual(
      expect.arrayContaining([
        { exercise_wger_key: 'group:g1', muscle_group_id: 5, role: 'primary' },
        { exercise_wger_key: 'group:g1', muscle_group_id: 1, role: 'primary' },
        { exercise_wger_key: 'group:g1', muscle_group_id: 9, role: 'secondary' },
      ]),
    );
    expect(lib.exerciseMuscles).toHaveLength(3);
    expect(lib.variationEquipment).toEqual([
      { wger_exercise_id: 11, equipment_wger_id: 1 },
      { wger_exercise_id: 10, equipment_wger_id: 3 },
    ]);
  });

  it('gives an ungrouped exercise a single variation', () => {
    const lib = mapWgerLibrary([wger({ id: 5, name: 'Crunches' })], muscleMap);
    expect(lib.exercises[0]!.wger_key).toBe('ex:5');
    expect(lib.variations).toHaveLength(1);
  });

  it('marks bodyweight and cardio variations', () => {
    const lib = mapWgerLibrary(
      [
        wger({ id: 1, name: 'Pull-up', equipment: [{ id: 6, name: 'Pull-up bar' }] }),
        wger({
          id: 2,
          name: 'Push-up',
          equipment: [{ id: 7, name: 'none (bodyweight exercise)' }],
        }),
        wger({ id: 3, name: 'Leg press' }),
        wger({
          id: 4,
          name: 'Run',
          category: { id: 15, name: 'Cardio' },
          equipment: [{ id: 7, name: 'none' }],
        }),
      ],
      muscleMap,
    );
    const byName = new Map(lib.variations.map((v) => [v.name, v]));
    expect(byName.get('Pull-up')).toMatchObject({
      uses_bodyweight: true,
      tracking_type: 'weight_reps',
    });
    expect(byName.get('Push-up')!.uses_bodyweight).toBe(true);
    expect(byName.get('Leg press')!.uses_bodyweight).toBe(false);
    expect(byName.get('Run')).toMatchObject({ uses_bodyweight: false, tracking_type: 'duration' });
    // "none" is not stored as equipment.
    expect(lib.variationEquipment).toEqual([{ wger_exercise_id: 1, equipment_wger_id: 6 }]);
  });

  it('skips exercises with no English name and keeps attribution', () => {
    const lib = mapWgerLibrary(
      [
        wger({ id: 1, translations: [{ language: 1, name: 'Nur Deutsch', description: null }] }),
        wger({
          id: 2,
          name: 'Squat',
          license_author: '  ',
          images: [
            { image: 'https://wger.de/a.png', is_main: false },
            {
              image: 'https://wger.de/b.png',
              is_main: true,
              thumbnails: { medium: 'https://wger.de/b-400.png' },
            },
          ],
        }),
      ],
      muscleMap,
    );
    expect(lib.variations).toHaveLength(1);
    expect(lib.variations[0]).toMatchObject({
      license_name: 'CC-BY-SA 4',
      license_author: null,
      image_url: 'https://wger.de/b-400.png',
    });
    expect(lib.exercises[0]!.image_url).toBe('https://wger.de/b-400.png');
  });
});

describe('helpers', () => {
  it('strips HTML from descriptions', () => {
    expect(stripHtml('<p>Lie down.</p><ul><li>Push &amp; hold</li></ul>')).toBe(
      'Lie down.\nPush & hold',
    );
    expect(stripHtml('<p></p>')).toBeNull();
    expect(stripHtml(null)).toBeNull();
  });

  it('keys exercises by group or id', () => {
    expect(exerciseKey({ id: 1, variation_group: 'abc' })).toBe('group:abc');
    expect(exerciseKey({ id: 1, variation_group: null })).toBe('ex:1');
  });
});
