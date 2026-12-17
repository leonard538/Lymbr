import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { CleanupService } from './cleanup/cleanup.service.js';
import { HealthModule } from './health/health.module.js';
import { ExpoPushClient } from './notifications/expo-push.client.js';
import { PushService } from './notifications/push.service.js';
import { SupabaseAdmin } from './supabase/supabase-admin.js';
import { WebhooksController } from './webhooks/webhooks.controller.js';
import { WgerImportController } from './wger-import/wger-import.controller.js';
import { WgerImportService } from './wger-import/wger-import.service.js';

@Module({
  imports: [HealthModule, ScheduleModule.forRoot()],
  controllers: [WgerImportController, AccountController, WebhooksController],
  providers: [
    SupabaseAdmin,
    WgerImportService,
    AccountService,
    ExpoPushClient,
    PushService,
    CleanupService,
  ],
})
export class AppModule {}
