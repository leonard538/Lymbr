import { Controller, Delete, HttpCode, Req, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard, type AuthedRequest } from '../auth/guards.js';
import { apiError } from '../errors.js';
import { AccountService } from './account.service.js';

/** A sensitive action needs a sign-in from the last 10 minutes (api.md 4.9). */
export const REAUTH_WINDOW_SECONDS = 10 * 60;

@Controller('account')
@UseGuards(SupabaseAuthGuard)
export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  /** DELETE /v1/account: deletes the caller's account and all their data. */
  @Delete()
  @HttpCode(204)
  async remove(@Req() request: AuthedRequest): Promise<void> {
    const ageSeconds = Math.floor(Date.now() / 1000) - request.user.issuedAt;
    if (ageSeconds > REAUTH_WINDOW_SECONDS) {
      throw apiError(403, 'REAUTH_REQUIRED', 'Enter your password again to delete your account.');
    }
    await this.accounts.deleteAccount(request.user.id);
  }
}
