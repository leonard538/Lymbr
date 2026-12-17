import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { WebhookSecretGuard } from '../auth/guards.js';
import { apiError } from '../errors.js';
import { PushService } from '../notifications/push.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface NotificationWebhook {
  type?: string;
  table?: string;
  record?: { id?: unknown };
}

/** POST /v1/webhooks/notifications (api.md 6.2): sends the push for a new row. */
@Controller('webhooks')
@UseGuards(WebhookSecretGuard)
export class WebhooksController {
  constructor(private readonly push: PushService) {}

  @Post('notifications')
  @HttpCode(204)
  async notifications(@Body() body: NotificationWebhook): Promise<void> {
    const id = body?.record?.id;
    if (
      body?.type !== 'INSERT' ||
      body.table !== 'notifications' ||
      typeof id !== 'string' ||
      !UUID.test(id)
    ) {
      throw apiError(400, 'INVALID_INPUT', 'Expected a notifications INSERT with a record id.');
    }
    await this.push.push(id);
  }
}
