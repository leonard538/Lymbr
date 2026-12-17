/**
 * Push text for each notification type (api.md 6.2). Lock-screen safe: names
 * only, never weights, photos or comment text.
 */
export type NotificationType =
  | 'friend_request'
  | 'friend_accepted'
  | 'like'
  | 'comment'
  | 'plan_shared'
  | 'buddy_invite'
  | 'buddy_accepted'
  | 'streak_milestone'
  | 'plan_reminder';

export interface PushContext {
  actorName: string | null;
  sessionName: string | null;
  planName: string | null;
}

export interface PushText {
  title: string;
  body: string;
}

/** profiles.notification_settings key that turns a type on or off. */
export function settingKey(type: NotificationType): string {
  switch (type) {
    case 'friend_request':
    case 'friend_accepted':
      return 'friend_request';
    case 'buddy_invite':
    case 'buddy_accepted':
      return 'buddy';
    default:
      return type;
  }
}

/** Missing keys count as on, except plan reminders (local only). */
export function isEnabled(
  settings: Record<string, unknown> | null,
  type: NotificationType,
): boolean {
  const value = settings?.[settingKey(type)];
  return typeof value === 'boolean' ? value : true;
}

function workout(name: string | null): string {
  return name?.trim() ? name.trim() : 'workout';
}

/** Null when the type is not pushed from the server. */
export function pushText(type: NotificationType, ctx: PushContext): PushText | null {
  const who = ctx.actorName?.trim() || 'Someone';
  const session = workout(ctx.sessionName);
  switch (type) {
    case 'like':
      return { title: 'New like', body: `${who} liked your ${session}` };
    case 'comment':
      return { title: 'New comment', body: `${who} commented on your ${session}` };
    case 'friend_request':
      return { title: 'Friend request', body: `${who} wants to be friends` };
    case 'friend_accepted':
      return { title: 'New friend', body: `${who} accepted your friend request` };
    case 'plan_shared':
      return {
        title: 'Plan shared',
        body: ctx.planName?.trim()
          ? `${who} shared ${ctx.planName.trim()} with you`
          : `${who} shared a plan with you`,
      };
    case 'buddy_invite':
      return { title: 'Gym buddy', body: `${who} trained with you: ${session}` };
    case 'buddy_accepted':
      return { title: 'Gym buddy', body: `${who} added your ${session} to their log` };
    default:
      return null;
  }
}
