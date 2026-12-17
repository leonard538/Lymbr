import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useStatus } from '@powersync/react-native';
import { Text } from '@/components/ui';

function ago(date: Date, now: number): string {
  const minutes = Math.floor((now - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** The calm one-line sync status (design.md 5.10, FR-121). Never blocks. */
export function SyncLine() {
  const status = useStatus();
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { data: failed } = useQuery<{ n: number }>('SELECT COUNT(*) AS n FROM failed_uploads');
  const { data: pendingPhotos } = useQuery<{ n: number }>(
    "SELECT COUNT(*) AS n FROM photo_uploads WHERE status IN ('pending', 'failed')",
  );
  const failedCount = failed[0]?.n ?? 0;

  if (failedCount > 0) {
    return (
      <Pressable accessibilityRole="button" onPress={() => router.push('/settings')}>
        <Text variant="small" tone="warn">
          {failedCount} {failedCount === 1 ? 'change' : 'changes'} couldn’t sync. Review
        </Text>
      </Pressable>
    );
  }

  let text: string;
  if (!status.connected || status.dataFlowStatus.uploading || (pendingPhotos[0]?.n ?? 0) > 0) {
    text = 'Saved on phone. Will sync.';
  } else if (status.lastSyncedAt) {
    text = `Synced ${ago(status.lastSyncedAt, now)}`;
  } else {
    text = 'Syncing…';
  }
  return (
    <Text variant="small" tone="ink3" accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}
