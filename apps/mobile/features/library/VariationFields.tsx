import { useState } from 'react';
import { View } from 'react-native';
import type { TrackingType, WeightUnit } from '@lymbr/shared';
import { Sheet } from '@/components/Sheet';
import { Button, Field, Row, Section, Segmented, Text } from '@/components/ui';
import { trackingLabels, useEquipment, useMuscleGroups } from './queries';
import { space } from '@/theme/tokens';

export interface VariationDraft {
  name: string;
  trackingType: TrackingType;
  defaultUnit: WeightUnit | null;
  equipmentIds: string[];
  usesBodyweight: boolean;
  isAssisted: boolean;
  isUnilateral: boolean;
}

export const emptyVariation: VariationDraft = {
  name: '',
  trackingType: 'weight_reps',
  defaultUnit: null,
  equipmentIds: [],
  usesBodyweight: false,
  isAssisted: false,
  isUnilateral: false,
};

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** Name, tracking type, unit, equipment and flags of a variation (FR-013). */
export function VariationFields({
  value,
  onChange,
  nameLabel,
  nameError,
}: {
  value: VariationDraft;
  onChange: (v: VariationDraft) => void;
  nameLabel: string;
  nameError?: string | null;
}) {
  const equipment = useEquipment();
  const [sheet, setSheet] = useState<'tracking' | 'equipment' | null>(null);
  const set = (patch: Partial<VariationDraft>) => onChange({ ...value, ...patch });
  const chosenEquipment = equipment
    .filter((q) => value.equipmentIds.includes(q.id))
    .map((q) => q.name);

  return (
    <>
      <Field
        label={nameLabel}
        value={value.name}
        onChangeText={(name) => set({ name })}
        error={nameError}
      />
      <Row
        title="Tracks"
        right={trackingLabels[value.trackingType]}
        onPress={() => setSheet('tracking')}
      />
      <Row
        title="Equipment"
        right={chosenEquipment.join(', ') || 'None'}
        onPress={() => setSheet('equipment')}
      />
      {value.trackingType === 'weight_reps' ? (
        <View style={{ marginTop: space.l }}>
          <Text variant="label" tone="ink2" style={{ marginBottom: space.xs }}>
            Default unit
          </Text>
          <Segmented<string>
            options={[
              { value: 'auto', label: 'Last used' },
              { value: 'kg', label: 'kg' },
              { value: 'lb', label: 'lb' },
              { value: 'stack', label: 'Stack' },
            ]}
            value={value.defaultUnit ?? 'auto'}
            onChange={(u) => set({ defaultUnit: u === 'auto' ? null : (u as WeightUnit) })}
            accessibilityLabel="Default unit"
          />
        </View>
      ) : null}
      {value.trackingType === 'weight_reps' || value.trackingType === 'reps_only' ? (
        <View style={{ marginTop: space.l }}>
          <Row
            title="Bodyweight"
            detail="Weight logged is added to your body weight"
            selected={value.usesBodyweight}
            onPress={() => set({ usesBodyweight: !value.usesBodyweight, isAssisted: false })}
          />
          <Row
            title="Assisted"
            detail="Weight logged is assistance, taken off your body weight"
            selected={value.isAssisted}
            onPress={() => set({ isAssisted: !value.isAssisted, usesBodyweight: false })}
          />
          <Row
            title="One side at a time"
            detail="Log left and right reps"
            selected={value.isUnilateral}
            onPress={() => set({ isUnilateral: !value.isUnilateral })}
          />
        </View>
      ) : null}

      <Sheet visible={sheet === 'tracking'} title="Tracks" onClose={() => setSheet(null)}>
        {(Object.keys(trackingLabels) as TrackingType[]).map((t) => (
          <Row
            key={t}
            title={trackingLabels[t]!}
            selected={value.trackingType === t}
            onPress={() => {
              set({ trackingType: t });
              setSheet(null);
            }}
          />
        ))}
      </Sheet>
      <Sheet visible={sheet === 'equipment'} title="Equipment" onClose={() => setSheet(null)}>
        {equipment.map((q) => (
          <Row
            key={q.id}
            title={q.name}
            selected={value.equipmentIds.includes(q.id)}
            onPress={() => set({ equipmentIds: toggle(value.equipmentIds, q.id) })}
            accessibilityLabel={`${q.name}${value.equipmentIds.includes(q.id) ? ', selected' : ''}`}
          />
        ))}
      </Sheet>
    </>
  );
}

/** Primary and secondary muscle pickers. */
export function MusclePicker({
  primary,
  secondary,
  onChange,
  title,
  error,
}: {
  primary: number[];
  secondary: number[];
  onChange: (primary: number[], secondary: number[]) => void;
  title: string;
  error?: string | null;
}) {
  const muscles = useMuscleGroups();
  const [sheet, setSheet] = useState<'primary' | 'secondary' | null>(null);
  const names = (ids: number[]) =>
    muscles
      .filter((m) => ids.includes(Number(m.id)))
      .map((m) => m.name)
      .join(', ');
  return (
    <Section title={title}>
      <Row title="Primary" right={names(primary) || 'Choose'} onPress={() => setSheet('primary')} />
      <Row
        title="Secondary"
        right={names(secondary) || 'None'}
        onPress={() => setSheet('secondary')}
      />
      {error ? (
        <Text variant="small" tone="danger" style={{ marginTop: space.xs }}>
          {error}
        </Text>
      ) : null}
      <Sheet
        visible={sheet !== null}
        title={sheet === 'primary' ? 'Primary muscles' : 'Secondary muscles'}
        onClose={() => setSheet(null)}
      >
        {muscles.map((m) => {
          const id = Number(m.id);
          const list = sheet === 'primary' ? primary : secondary;
          return (
            <Row
              key={m.id}
              title={m.name}
              selected={list.includes(id)}
              onPress={() =>
                sheet === 'primary'
                  ? onChange(
                      toggle(primary, id),
                      secondary.filter((x) => x !== id),
                    )
                  : onChange(
                      primary.filter((x) => x !== id),
                      toggle(secondary, id),
                    )
              }
            />
          );
        })}
        <Button variant="text" label="Done" onPress={() => setSheet(null)} />
      </Sheet>
    </Section>
  );
}
