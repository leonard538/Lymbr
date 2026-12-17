import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { PushService } from '../notifications/push.service.js';
import { SupabaseAdmin } from '../supabase/supabase-admin.js';
import { WgerImportService } from '../wger-import/wger-import.service.js';
import { AccountService } from './account.service.js';

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function token(iat: number): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'ES256' })}.${part({ sub: USER_ID, iat })}.signature`;
}

describe('account and admin endpoints', () => {
  let app: INestApplication;
  const deleteAccount = jest.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
  const runImport = jest.fn<() => Promise<unknown>>().mockResolvedValue({
    runId: 'r1',
    exercisesUpserted: 1,
    variationsUpserted: 2,
    deactivated: 0,
  });
  const push = jest.fn<(id: string) => Promise<string>>().mockResolvedValue('sent');
  const getRun = jest.fn<(id: string) => Promise<unknown>>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- mock of the Supabase auth response
  const getUser = jest.fn<(token: string) => Promise<any>>();

  beforeAll(async () => {
    process.env.ADMIN_SECRET = 'test-admin-secret';
    process.env.WEBHOOK_SECRET = 'test-webhook-secret';
    process.env.JOBS_ENABLED = 'false';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SupabaseAdmin)
      .useValue({ client: { auth: { getUser } } })
      .overrideProvider(AccountService)
      .useValue({ deleteAccount })
      .overrideProvider(WgerImportService)
      .useValue({ run: runImport, getRun })
      .overrideProvider(PushService)
      .useValue({ push })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });
  });

  it('rejects account deletion without a token', async () => {
    await request(app.getHttpServer())
      .delete('/v1/account')
      .expect(401, { error: { code: 'NOT_ALLOWED', message: 'Sign in first.' } });
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('rejects an invalid token', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'bad jwt' } });
    await request(app.getHttpServer())
      .delete('/v1/account')
      .set('Authorization', `Bearer ${token(Math.floor(Date.now() / 1000))}`)
      .expect(401);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('asks for a fresh sign-in when the token is older than 10 minutes', async () => {
    await request(app.getHttpServer())
      .delete('/v1/account')
      .set('Authorization', `Bearer ${token(Math.floor(Date.now() / 1000) - 11 * 60)}`)
      .expect(403);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('deletes the caller’s own account', async () => {
    await request(app.getHttpServer())
      .delete('/v1/account')
      .set('Authorization', `Bearer ${token(Math.floor(Date.now() / 1000))}`)
      .expect(204);
    expect(deleteAccount).toHaveBeenCalledWith(USER_ID);
  });

  it('protects the admin import with the admin secret', async () => {
    await request(app.getHttpServer()).post('/v1/admin/wger-import').expect(401);
    await request(app.getHttpServer())
      .post('/v1/admin/wger-import')
      .set('x-admin-secret', 'wrong')
      .expect(401);
    expect(runImport).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post('/v1/admin/wger-import')
      .set('x-admin-secret', 'test-admin-secret')
      .expect(200);
    expect(runImport).toHaveBeenCalledTimes(1);
  });

  it('looks up an import run', async () => {
    const id = '0f0e0d0c-0b0a-4908-8706-050403020100';
    getRun.mockResolvedValueOnce({ id, status: 'succeeded' });
    await request(app.getHttpServer())
      .get(`/v1/admin/wger-import/${id}`)
      .set('x-admin-secret', 'test-admin-secret')
      .expect(200, { id, status: 'succeeded' });
    getRun.mockResolvedValueOnce(null);
    await request(app.getHttpServer())
      .get(`/v1/admin/wger-import/${id}`)
      .set('x-admin-secret', 'test-admin-secret')
      .expect(404);
    await request(app.getHttpServer())
      .get('/v1/admin/wger-import/not-a-uuid')
      .set('x-admin-secret', 'test-admin-secret')
      .expect(404);
    expect(getRun).toHaveBeenCalledTimes(2);
  });

  describe('notifications webhook', () => {
    const body = {
      type: 'INSERT',
      table: 'notifications',
      record: { id: '11111111-2222-4333-8444-555555555555' },
    };

    it('rejects a missing or wrong secret', async () => {
      await request(app.getHttpServer()).post('/v1/webhooks/notifications').send(body).expect(401);
      await request(app.getHttpServer())
        .post('/v1/webhooks/notifications')
        .set('x-webhook-secret', 'nope')
        .send(body)
        .expect(401, {
          error: { code: 'INVALID_SIGNATURE', message: 'Webhook secret is missing or wrong.' },
        });
      expect(push).not.toHaveBeenCalled();
    });

    it('rejects a payload that is not a notification insert', async () => {
      await request(app.getHttpServer())
        .post('/v1/webhooks/notifications')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send({ ...body, table: 'likes' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/v1/webhooks/notifications')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send({ ...body, record: { id: 'x' } })
        .expect(400);
      expect(push).not.toHaveBeenCalled();
    });

    it('pushes the notification', async () => {
      await request(app.getHttpServer())
        .post('/v1/webhooks/notifications')
        .set('x-webhook-secret', 'test-webhook-secret')
        .send(body)
        .expect(204);
      expect(push).toHaveBeenCalledWith(body.record.id);
    });
  });
});
