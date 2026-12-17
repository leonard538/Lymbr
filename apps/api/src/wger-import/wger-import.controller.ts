import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AdminSecretGuard } from '../auth/guards.js';
import { WgerImportService, type ImportSummary } from './wger-import.service.js';

/** POST /v1/admin/wger-import (api.md section 6.1). Runs synchronously. */
@Controller('admin/wger-import')
@UseGuards(AdminSecretGuard)
export class WgerImportController {
  constructor(private readonly importer: WgerImportService) {}

  @Post()
  @HttpCode(200)
  run(): Promise<ImportSummary> {
    return this.importer.run();
  }
}
