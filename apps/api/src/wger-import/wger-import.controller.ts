import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AdminSecretGuard } from '../auth/guards.js';
import { apiError } from '../errors.js';
import { WgerImportService, type ImportRun, type ImportSummary } from './wger-import.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /v1/admin/wger-import (api.md section 6.1). The import runs synchronously. */
@Controller('admin/wger-import')
@UseGuards(AdminSecretGuard)
export class WgerImportController {
  constructor(private readonly importer: WgerImportService) {}

  @Post()
  @HttpCode(200)
  run(): Promise<ImportSummary> {
    return this.importer.run();
  }

  @Get(':runId')
  async status(@Param('runId') runId: string): Promise<ImportRun> {
    const run = UUID.test(runId) ? await this.importer.getRun(runId) : null;
    if (!run) throw apiError(404, 'NOT_FOUND', 'No import run with that id.');
    return run;
  }
}
