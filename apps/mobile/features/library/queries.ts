import { useQuery } from '@powersync/react-native';

export interface MuscleGroup {
  id: string;
  name: string;
}

export function useMuscleGroups() {
  return useQuery<MuscleGroup>('SELECT id, name FROM muscle_groups ORDER BY CAST(id AS INTEGER)')
    .data;
}

export function useEquipment() {
  return useQuery<{ id: string; name: string; owner_id: string | null }>(
    'SELECT id, name, owner_id FROM equipment WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE',
  ).data;
}

/** Comma list of muscle names for an exercise and role. */
export const musclesSql = (exerciseCol: string, role: 'primary' | 'secondary') => `
  (SELECT group_concat(mg.name, ', ') FROM exercise_muscles em
   JOIN muscle_groups mg ON mg.id = em.muscle_group_id
   WHERE em.exercise_id = ${exerciseCol} AND em.role = '${role}' AND em.deleted_at IS NULL)`;

/** Equipment names used by any variation of an exercise. */
export const exerciseEquipmentSql = (exerciseCol: string) => `
  (SELECT group_concat(DISTINCT q.name) FROM variations v
   JOIN variation_equipment ve ON ve.variation_id = v.id AND ve.deleted_at IS NULL
   JOIN equipment q ON q.id = ve.equipment_id
   WHERE v.exercise_id = ${exerciseCol} AND v.deleted_at IS NULL)`;

export const variationEquipmentSql = (variationCol: string) => `
  (SELECT group_concat(q.name, ', ') FROM variation_equipment ve
   JOIN equipment q ON q.id = ve.equipment_id
   WHERE ve.variation_id = ${variationCol} AND ve.deleted_at IS NULL)`;

export const listText = (csv: string | null) =>
  csv
    ? csv
        .split(',')
        .map((s) => s.trim())
        .join(', ')
    : '';

export const trackingLabels: Record<string, string> = {
  weight_reps: 'Weight × reps',
  reps_only: 'Reps only',
  duration: 'Time',
  distance: 'Distance',
  duration_distance: 'Time and distance',
};
