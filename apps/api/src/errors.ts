import { HttpException } from '@nestjs/common';

/** Error body from api.md section 7.2: { error: { code, message } }. */
export function apiError(status: number, code: string, message: string): HttpException {
  return new HttpException({ error: { code, message } }, status);
}
