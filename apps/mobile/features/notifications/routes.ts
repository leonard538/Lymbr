// Where a tapped push notification leads (api.md 6.2). Pure, so it is tested.

export interface PushData {
  type?: string;
  sessionId?: string | null;
  planId?: string | null;
}

export function routeForPush(data: PushData): string | null {
  switch (data.type) {
    case 'friend_request':
    case 'friend_accepted':
      return '/friends?tab=friends';
    case 'plan_shared':
      return data.planId ? `/friend-plan/${data.planId}` : '/friends?tab=notifications';
    case 'buddy_invite':
      return '/friends?tab=feed';
    case 'like':
    case 'comment':
    case 'buddy_accepted':
      return data.sessionId ? `/friend-session/${data.sessionId}` : '/friends?tab=notifications';
    default:
      return null;
  }
}
