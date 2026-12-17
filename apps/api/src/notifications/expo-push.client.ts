import { Injectable } from '@nestjs/common';

/** Overridable for local end-to-end tests with a mock server. */
const EXPO_PUSH_URL = process.env.EXPO_PUSH_URL ?? 'https://exp.host/--/api/v2/push/send';
/** Expo accepts at most 100 messages per request. */
export const EXPO_BATCH = 100;

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: Record<string, string | null>;
}

export type ExpoTicket =
  { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

/** Sends to the Expo Push service. Replaced by a fake in tests. */
@Injectable()
export class ExpoPushClient {
  async send(messages: ExpoMessage[]): Promise<ExpoTicket[]> {
    const tickets: ExpoTicket[] = [];
    for (let i = 0; i < messages.length; i += EXPO_BATCH) {
      const headers: Record<string, string> = {
        accept: 'application/json',
        'content-type': 'application/json',
      };
      // Only needed when "enhanced push security" is on for the Expo project.
      if (process.env.EXPO_ACCESS_TOKEN) {
        headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
      }
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(messages.slice(i, i + EXPO_BATCH)),
      });
      if (!res.ok) throw new Error(`Expo push returned ${res.status}`);
      const json = (await res.json()) as { data: ExpoTicket[] };
      tickets.push(...json.data);
    }
    return tickets;
  }
}
