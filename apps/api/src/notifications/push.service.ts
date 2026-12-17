import { Injectable, Logger } from '@nestjs/common';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { ExpoPushClient, type ExpoMessage } from './expo-push.client.js';
import { isEnabled, pushText, type NotificationType } from './push-message.js';

export type PushResult = 'sent' | 'duplicate' | 'disabled' | 'no_tokens' | 'not_pushed';

interface NotificationRow {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: NotificationType;
  session_id: string | null;
  plan_id: string | null;
  friendship_id: string | null;
  buddy_tag_id: string | null;
}

/**
 * Sends one notification as a push (api.md 6.2). Idempotent: the row is
 * claimed by setting pushed_at where it is still null, so a repeated webhook
 * delivery finds nothing to claim and sends nothing.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly supabase: SupabaseAdmin,
    private readonly expo: ExpoPushClient,
  ) {}

  async push(notificationId: string): Promise<PushResult> {
    const db = this.supabase.client;
    const claimed = await db
      .from('notifications')
      .update({ pushed_at: new Date().toISOString() })
      .eq('id', notificationId)
      .is('pushed_at', null)
      .select('id, recipient_id, actor_id, type, session_id, plan_id, friendship_id, buddy_tag_id')
      .maybeSingle<NotificationRow>();
    if (claimed.error) throw new Error(`claim notification: ${claimed.error.message}`);
    const row = claimed.data;
    if (!row) return 'duplicate';

    const recipient = await db
      .from('profiles')
      .select('notification_settings')
      .eq('id', row.recipient_id)
      .maybeSingle<{ notification_settings: Record<string, unknown> | null }>();
    if (recipient.error) throw new Error(`load recipient: ${recipient.error.message}`);
    if (!isEnabled(recipient.data?.notification_settings ?? null, row.type)) return 'disabled';

    const [actor, session, plan] = await Promise.all([
      row.actor_id
        ? db
            .from('profiles')
            .select('display_name')
            .eq('id', row.actor_id)
            .maybeSingle<{ display_name: string }>()
        : null,
      row.session_id
        ? db
            .from('sessions')
            .select('plan_name_snapshot')
            .eq('id', row.session_id)
            .maybeSingle<{ plan_name_snapshot: string | null }>()
        : null,
      row.plan_id
        ? db.from('plans').select('name').eq('id', row.plan_id).maybeSingle<{ name: string }>()
        : null,
    ]);
    const text = pushText(row.type, {
      actorName: actor?.data?.display_name ?? null,
      sessionName: session?.data?.plan_name_snapshot ?? null,
      planName: plan?.data?.name ?? null,
    });
    if (!text) return 'not_pushed';

    const tokens = await db
      .from('push_tokens')
      .select('token')
      .eq('owner_id', row.recipient_id)
      .returns<{ token: string }[]>();
    if (tokens.error) throw new Error(`load tokens: ${tokens.error.message}`);
    if (tokens.data.length === 0) return 'no_tokens';

    const messages: ExpoMessage[] = tokens.data.map(({ token }) => ({
      to: token,
      title: text.title,
      body: text.body,
      sound: 'default',
      data: {
        notificationId: row.id,
        type: row.type,
        sessionId: row.session_id,
        planId: row.plan_id,
        friendshipId: row.friendship_id,
        buddyTagId: row.buddy_tag_id,
      },
    }));
    const tickets = await this.expo.send(messages);
    // Tickets come back in message order.
    const invalid = messages
      .filter((_, i) => {
        const ticket = tickets[i];
        return ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered';
      })
      .map((m) => m.to);
    if (invalid.length > 0) {
      const removed = await db.from('push_tokens').delete().in('token', invalid);
      if (removed.error) this.logger.warn(`remove invalid tokens: ${removed.error.message}`);
    }
    // IDs only in logs (rules.md section 3).
    this.logger.log(`Pushed ${row.id} to ${messages.length - invalid.length} device(s)`);
    return 'sent';
  }
}
