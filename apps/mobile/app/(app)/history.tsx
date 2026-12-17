// Past sessions, newest first. Opening one shows it for viewing and editing.
import { useRouter } from 'expo-router';
import { useQuery } from '@powersync/react-native';
import { formatShortDate } from '@lymbr/shared';
import { Empty, Row, Screen, Tag } from '@/components/ui';

interface HistoryRow {
  id: string;
  local_date: string;
  status: 'active' | 'finished';
  plan_name_snapshot: string | null;
  visibility: 'private' | 'friends';
  entries: number;
  sets: number;
}

export default function History() {
  const router = useRouter();
  const { data } = useQuery<HistoryRow>(
    `SELECT s.id, s.local_date, s.status, s.plan_name_snapshot, s.visibility,
       (SELECT COUNT(*) FROM session_entries e WHERE e.session_id = s.id AND e.deleted_at IS NULL AND e.status = 'done') AS entries,
       (SELECT COUNT(*) FROM sets t WHERE t.session_id = s.id AND t.deleted_at IS NULL) AS sets
     FROM sessions s WHERE s.deleted_at IS NULL
     ORDER BY s.local_date DESC, s.started_at DESC`,
  );
  return (
    <Screen title="History">
      {data.length === 0 ? <Empty text="No sessions yet. Start one from Today." /> : null}
      {data.map((s) => (
        <Row
          key={s.id}
          title={s.plan_name_snapshot ?? 'Session'}
          detail={`${formatShortDate(s.local_date)} · ${s.entries} ${s.entries === 1 ? 'exercise' : 'exercises'} · ${s.sets} ${s.sets === 1 ? 'set' : 'sets'}`}
          right={
            s.status === 'active' ? (
              <Tag label="Active" kind="accent" />
            ) : s.visibility === 'friends' ? (
              <Tag label="Friends" kind="muted" />
            ) : undefined
          }
          onPress={() => router.push(`/session/${s.id}`)}
        />
      ))}
    </Screen>
  );
}
