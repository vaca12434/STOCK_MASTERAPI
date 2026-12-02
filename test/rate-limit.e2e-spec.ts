import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { HttpThrottlerGuard } from '../src/config/http-throttler.guard';
import { createThrottlerOptions } from '../src/config/rate-limit.config';

@Controller('rate-limit-test')
class RateLimitTestController {
  @Get()
  getResource(): { allowed: boolean } {
    return { allowed: true };
  }
}

describe('Límite de solicitudes (e2e HTTP)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const config = new ConfigService({
      RATE_LIMIT_MAX: 2,
      RATE_LIMIT_TTL_MS: 60_000,
      LOGIN_RATE_LIMIT_MAX: 1,
      LOGIN_RATE_LIMIT_TTL_MS: 60_000,
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRootAsync({
          useFactory: () => createThrottlerOptions(config),
        }),
      ],
      controllers: [AuthController, RateLimitTestController],
      providers: [
        {
          provide: AuthService,
          useValue: {
            login: jest.fn().mockResolvedValue({ accessToken: 'test-token' }),
          },
        },
        { provide: APP_GUARD, useClass: HttpThrottlerGuard },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('permite solicitudes generales dentro del límite configurado', async () => {
    await request(app.getHttpServer()).get('/rate-limit-test').expect(200);
    await request(app.getHttpServer()).get('/rate-limit-test').expect(200);
  });

  it('responde HTTP 429 al superar el límite general', async () => {
    await request(app.getHttpServer()).get('/rate-limit-test').expect(200);
    await request(app.getHttpServer()).get('/rate-limit-test').expect(200);
    await request(app.getHttpServer()).get('/rate-limit-test').expect(429);
  });

  it('aplica al inicio de sesión un límite más estricto que el general', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(200);

    await request(app.getHttpServer()).post('/auth/login').send({}).expect(429);
  });
});
