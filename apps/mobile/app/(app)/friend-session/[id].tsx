// A friend's session (design.md 8.13): the Day detail layout, read-only, with
// likes, comments (newest last, input pinned at the bottom) and Copy plan when
// the plan is shared. A hidden gym shows nothing.
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  commentBodySchema,
  firstError,
  formatLongDate,
  formatNumber,
  localDate,
  localTime,
} from '@lymbr/shared';
import { Avatar } from '@/components/BodyMap';
import { RemotePhoto } from '@/components/PhotoThumb';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Field, Hairline, Screen, Tag, Text } from '@/components/ui';
import { useProfile, useUserId } from '@/features/auth/AuthProvider';
import { formatSet, setTypeLetter } from '@/features/session/format';
import { social, useRemote, type Comment } from '@/features/social/api';
import { formatWhen, nameOf } from '@/features/social/format';
import { useTheme } from '@/theme/theme';
import { space } from '@/theme/tokens';

export default function FriendSession() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userId = useUserId();
  const { profile } = useProfile();
  const { colors } = useTheme();
  const tz = profile?.timezone ?? 'UTC';
  const detail = useRemote(() => social.getSessionDetail(id), [id]);
  const comments = useRemote(() => social.getComments(id), [id]);
  const planId = detail.data?.plan_id ?? null;
  const mine = detail.data?.author.id === userId;
  const plan = useRemote(
    () =>
      planId && !mine ? social.getPlanDetail(planId).catch(() => null) : Promise.resolve(null),
    [planId, mine],
  );
  const [liked, setLiked] = useState<boolean | null>(null);
  const [likeDelta, setLikeDelta] = useState(0);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Comment | null>(null);
  const [editBody, setEditBody] = useState('');

  const d = detail.data;
  if (!d) {
    return (
      <Screen title="Session">
        {detail.loading ? (
          <Empty text="Loading…" />
        ) : (
          <Empty
            text={detail.error ?? 'Not found.'}
            action={<Button variant="text" label="Try again" onPress={detail.reload} />}
          />
        )}
      </Screen>
    );
  }

  const isLiked = liked ?? d.liked_by_me;
  const likes = d.like_count + likeDelta;

  async function toggleLike() {
    const next = !isLiked;
    setLiked(next);
    setLikeDelta((n) => n + (next ? 1 : -1));
    try {
      if (next) await social.like(userId, id);
      else await social.unlike(userId, id);
    } catch (e) {
      setLiked(!next);
      setLikeDelta((n) => n + (next ? -1 : 1));
      Alert.alert('Could not update the like', e instanceof Error ? e.message : 'Try again.');
    }
  }

  async function send() {
    const parsed = commentBodySchema.safeParse(body);
    if (!parsed.success) return setCommentError(firstError(parsed.error));
    setSending(true);
    try {
      await social.addComment(userId, id, parsed.data);
      setBody('');
      setCommentError(null);
      comments.reload();
    } catch (e) {
      setCommentError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSending(false);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    const parsed = commentBodySchema.safeParse(editBody);
    if (!parsed.success) return Alert.alert('Check the comment', firstError(parsed.error));
    try {
      await social.editComment(editing.id, parsed.data);
      setEditing(null);
      comments.reload();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  }

  function remove(c: Comment) {
    Alert.alert('Delete this comment?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await social.deleteComment(c.id);
            comments.reload();
          } catch (e) {
            Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
          }
        },
      },
    ]);
  }

  const name = nameOf(d.author);
  const time = `${localTime(new Date(d.started_at), tz)}${d.ended_at ? `–${localTime(new Date(d.ended_at), tz)}` : ''}`;
  const meta = [time, d.card.gym_name, `${likes} ${likes === 1 ? 'like' : 'likes'}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Screen
        title={formatLongDate(localDate(new Date(d.started_at), tz))}
        footer={
          <View style={styles.composer}>
            <Field
              placeholder="Add a comment"
              value={body}
              onChangeText={(v) => {
                setBody(v);
                setCommentError(null);
              }}
              maxLength={500}
              error={commentError}
              style={{ flex: 1, marginBottom: 0 }}
              accessibilityLabel="Comment"
            />
            <Button
              variant="text"
              label="Send"
              onPress={send}
              loading={sending}
              disabled={!body.trim()}
            />
          </View>
        }
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${name}'s profile`}
          onPress={() => (mine ? undefined : router.push(`/friend/${d.author.id}`))}
          style={[styles.row, { marginTop: space.l }]}
        >
          <Avatar name={name} />
          <Text variant="bodyStrong">{name}</Text>
        </Pressable>

        {d.photos.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginTop: space.m }}
          >
            <View style={{ flexDirection: 'row', gap: space.s }}>
              {d.photos.map((p) => (
                <RemotePhoto key={p.id} storagePath={p.storage_path} width={140} height={140} />
              ))}
            </View>
          </ScrollView>
        ) : null}

        <Text variant="h2" style={{ marginTop: space.l }}>
          {d.card.plan_name ?? 'Session'}
        </Text>
        <Text variant="small" tone="ink2">
          {meta}
        </Text>
        {d.card.buddies.length > 0 ? (
          <Text variant="small" tone="ink2">
            With {d.card.buddies.map(nameOf).join(', ')}
          </Text>
        ) : null}

        {d.entries.map((e) => {
          let n = 0;
          const hasPr = e.sets.some((t) => t.is_pr);
          return (
            <View key={e.id} style={{ marginTop: space.l }}>
              <View style={styles.row}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {e.variation}
                </Text>
                {e.swapped_from ? <Tag label="Swapped" kind="muted" /> : null}
                {hasPr ? <Tag label="PR" kind="accent" /> : null}
              </View>
              {e.status === 'skipped' ? (
                <Text variant="small" tone="ink3">
                  Skipped
                </Text>
              ) : null}
              {e.sets.map((t) => {
                if (t.set_type !== 'warmup') n += 1;
                const effort =
                  t.rpe !== null
                    ? `RPE ${formatNumber(t.rpe, 1)}`
                    : t.rir !== null
                      ? `RIR ${t.rir}`
                      : null;
                return (
                  <View key={t.id} style={styles.setRow}>
                    <Text variant="numS" tone="ink3" style={{ width: 20 }}>
                      {setTypeLetter[t.set_type] || String(n)}
                    </Text>
                    <Text
                      variant="numM"
                      style={{ flex: 1, color: t.is_pr ? colors.accent : colors.ink }}
                    >
                      {formatSet(t)}
                    </Text>
                    {effort ? (
                      <Text variant="numS" tone="ink2">
                        {effort}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })}

        {d.notes ? (
          <View style={{ marginTop: space.l }}>
            <Text variant="label" tone="ink2">
              Notes
            </Text>
            <Text>{d.notes}</Text>
          </View>
        ) : null}

        <View style={[styles.row, { marginTop: space.l, gap: space.xl }]}>
          {!mine ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isLiked }}
              onPress={toggleLike}
              hitSlop={10}
            >
              <Text variant="bodyStrong" tone={isLiked ? 'accent' : 'ink2'}>
                {isLiked ? 'Liked' : 'Like'}
                {likes ? ` · ${likes}` : ''}
              </Text>
            </Pressable>
          ) : null}
          {plan.data ? (
            <Button
              variant="text"
              label="Copy plan"
              onPress={() => router.push(`/friend-plan/${plan.data!.id}`)}
            />
          ) : null}
        </View>
        <Hairline style={{ marginTop: space.m }} />

        <Text variant="label" tone="ink2" style={{ marginTop: space.l }}>
          Comments
        </Text>
        {comments.error && !comments.data ? <Empty text={comments.error} /> : null}
        {comments.data && comments.data.length === 0 ? <Empty text="No comments yet." /> : null}
        {(comments.data ?? []).map((c) => (
          <View key={c.id} style={{ paddingVertical: space.s }}>
            <View style={styles.row}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {nameOf(c.author)}
              </Text>
              <Text variant="small" tone="ink3">
                {formatWhen(c.created_at, tz)}
                {c.edited_at ? ' · edited' : ''}
              </Text>
            </View>
            <Text>{c.body}</Text>
            {c.can_edit || c.can_delete ? (
              <View style={[styles.row, { gap: space.l }]}>
                {c.can_edit ? (
                  <Button
                    variant="text"
                    label="Edit"
                    onPress={() => {
                      setEditing(c);
                      setEditBody(c.body);
                    }}
                  />
                ) : null}
                {c.can_delete ? (
                  <Button variant="destructive" label="Delete" onPress={() => remove(c)} />
                ) : null}
              </View>
            ) : null}
          </View>
        ))}

        <Sheet
          visible={editing !== null}
          title="Edit comment"
          onClose={() => setEditing(null)}
          closeLabel="Cancel"
        >
          <Field value={editBody} onChangeText={setEditBody} multiline maxLength={500} autoFocus />
          <Button label="Save" onPress={saveEdit} disabled={!editBody.trim()} />
        </Sheet>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  setRow: { flexDirection: 'row', alignItems: 'center', minHeight: 28, gap: space.m },
  composer: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingTop: space.s },
});
