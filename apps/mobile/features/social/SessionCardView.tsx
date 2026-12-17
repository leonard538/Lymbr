// A friend's session as a feed post (design.md 8.12). No cards: posts sit
// between hairlines. `Like · 4` is a text toggle; counts are never ranked.
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import type { MassUnit } from '@lymbr/shared';
import { Avatar } from '@/components/BodyMap';
import { RemotePhoto } from '@/components/PhotoThumb';
import { Hairline, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/AuthProvider';
import { social, type PublicProfile, type SessionCard } from '@/features/social/api';
import { formatCardRecord, formatWhen, nameOf } from '@/features/social/format';
import { gutter, space } from '@/theme/tokens';

export function SessionPost({
  id,
  author,
  occurredAt,
  card,
  likeCount,
  likedByMe,
  commentCount,
  unit,
  timeZone,
  showAuthor = true,
}: {
  id: string;
  author: PublicProfile;
  occurredAt: string;
  card: SessionCard;
  likeCount?: number;
  likedByMe?: boolean;
  commentCount?: number;
  unit: MassUnit;
  timeZone: string;
  showAuthor?: boolean;
}) {
  const router = useRouter();
  const userId = useUserId();
  const { width } = useWindowDimensions();
  // Optimistic like: the toggle flips at once and rolls back on failure.
  const [liked, setLiked] = useState(likedByMe ?? false);
  const [likes, setLikes] = useState(likeCount ?? 0);
  const [error, setError] = useState<string | null>(null);
  const open = () => router.push(`/friend-session/${id}`);
  const mine = author.id === userId;

  async function toggleLike() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    setError(null);
    try {
      if (next) await social.like(userId, id);
      else await social.unlike(userId, id);
    } catch (e) {
      setLiked(!next);
      setLikes((n) => n + (next ? -1 : 1));
      setError(e instanceof Error ? e.message : 'Try again.');
    }
  }

  const meta = [
    card.plan_name ?? 'Session',
    card.gym_name,
    card.duration_minutes ? `${card.duration_minutes} min` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const counts = [
    `${card.exercise_count} ${card.exercise_count === 1 ? 'exercise' : 'exercises'}`,
    `${card.set_count} ${card.set_count === 1 ? 'set' : 'sets'}`,
    card.pr_count ? `${card.pr_count} ${card.pr_count === 1 ? 'PR' : 'PRs'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ paddingVertical: space.l }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${nameOf(author)}: ${meta}. ${counts}`}
        onPress={open}
      >
        {showAuthor ? (
          <View style={styles.head}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${nameOf(author)}'s profile`}
              onPress={() => (mine ? undefined : router.push(`/friend/${author.id}`))}
              style={styles.author}
            >
              <Avatar name={nameOf(author)} />
              <Text variant="bodyStrong">{nameOf(author)}</Text>
            </Pressable>
            <Text variant="small" tone="ink3">
              {formatWhen(occurredAt, timeZone)}
            </Text>
          </View>
        ) : (
          <Text variant="small" tone="ink3">
            {formatWhen(occurredAt, timeZone)}
          </Text>
        )}
        <Text style={{ marginTop: space.s }}>{meta}</Text>
        <Text variant="small" tone="ink2">
          {counts}
        </Text>
        {card.buddies.length > 0 ? (
          <Text variant="small" tone="ink2">
            With {card.buddies.map(nameOf).join(', ')}
          </Text>
        ) : null}
        {card.prs.slice(0, 3).map((r, i) => (
          <View key={`${r.variation}-${i}`} style={styles.pr}>
            <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>
              {r.variation}
            </Text>
            <Text variant="label" tone="accent">
              PR
            </Text>
            <Text variant="numS">{formatCardRecord(r, unit)}</Text>
          </View>
        ))}
        {card.cover_photo_path ? (
          <RemotePhoto
            storagePath={card.cover_photo_path}
            width={width - gutter * 2}
            height={Math.round((width - gutter * 2) * 0.66)}
            style={{ marginTop: space.m }}
          />
        ) : null}
      </Pressable>
      {likeCount !== undefined ? (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: liked }}
            accessibilityLabel={liked ? `Liked, ${likes}. Unlike` : `Like, ${likes} likes`}
            onPress={toggleLike}
            hitSlop={10}
            disabled={mine}
          >
            <Text variant="bodyStrong" tone={liked ? 'accent' : mine ? 'ink3' : 'ink2'}>
              {liked ? 'Liked' : 'Like'}
              {likes ? ` · ${likes}` : ''}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={open} hitSlop={10}>
            <Text variant="bodyStrong" tone="ink2">
              Comment{commentCount ? ` · ${commentCount}` : ''}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {error ? (
        <Text variant="small" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function PostDivider() {
  return <Hairline />;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  author: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  pr: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.xl, marginTop: space.m },
});
