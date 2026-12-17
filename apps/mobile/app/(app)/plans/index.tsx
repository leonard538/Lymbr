import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatSchedule } from '@lymbr/shared';
import { Button, Empty, Field, Row, Screen, Section } from '@/components/ui';
import { createPlan } from '@/db/actions';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { space } from '@/theme/tokens';

interface PlanItem {
  id: string;
  name: string;
  schedule_days: string | null;
  archived_at: string | null;
  entry_count: number;
}

export default function Plans() {
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const [name, setName] = useState('');
  const { data: plans } = useQuery<PlanItem>(
    `SELECT p.id, p.name, p.schedule_days, p.archived_at,
       (SELECT COUNT(*) FROM plan_entries e WHERE e.plan_id = p.id AND e.deleted_at IS NULL) AS entry_count
     FROM plans p WHERE p.deleted_at IS NULL ORDER BY p.name COLLATE NOCASE`,
  );
  const active = plans.filter((p) => !p.archived_at);
  const archived = plans.filter((p) => p.archived_at);

  async function create() {
    if (!name.trim()) return;
    const id = await createPlan(userId, name.trim().slice(0, 80));
    setName('');
    router.push(`/plans/${id}`);
  }

  const row = (p: PlanItem) => (
    <Row
      key={p.id}
      title={p.name}
      detail={`${p.entry_count} ${p.entry_count === 1 ? 'exercise' : 'exercises'}`}
      right={formatSchedule(
        p.schedule_days ? JSON.parse(p.schedule_days) : [],
        profile?.week_start ?? 1,
      )}
      onPress={() => router.push(`/plans/${p.id}`)}
    />
  );

  return (
    <Screen title="Plans">
      <Field
        label="New plan"
        value={name}
        onChangeText={setName}
        placeholder="Push Day"
        onSubmitEditing={create}
        returnKeyType="done"
        style={{ marginTop: space.l, marginBottom: space.s }}
      />
      <Button variant="secondary" label="Create plan" onPress={create} disabled={!name.trim()} />
      <Section title="Your plans">
        {active.length === 0 ? (
          <Empty text="No plans yet. A plan is a guide: you can change anything on the day." />
        ) : (
          active.map(row)
        )}
      </Section>
      {archived.length ? <Section title="Archived">{archived.map(row)}</Section> : null}
    </Screen>
  );
}
