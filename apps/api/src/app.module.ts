import { Module } from '@nestjs/common';
import { AccountController } from './account/account.controller.js';
import { AccountService } from './account/account.service.js';
import { HealthModule } from './health/health.module.js';
import { SupabaseAdmin } from './supabase/supabase-admin.js';
import { WgerImportController } from './wger-import/wger-import.controller.js';
import { WgerImportService } from './wger-import/wger-import.service.js';

@Module({
  imports: [HealthModule],
  controllers: [WgerImportController, AccountController],
  providers: [SupabaseAdmin, WgerImportService, AccountService],
})
export class AppModule {}
