// One-off library import from the command line:
//   pnpm --filter @lymbr/api import:wger
// Reads SUPABASE_URL and SUPABASE_SECRET_KEY from apps/api/.env.
import { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { WgerImportService } from '../wger-import/wger-import.service.js';

const summary = await new WgerImportService(new SupabaseAdmin()).run();
console.log(
  `Imported ${summary.exercisesUpserted} exercises and ${summary.variationsUpserted} variations; ` +
    `${summary.deactivated} deactivated (run ${summary.runId}).`,
);
