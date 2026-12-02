import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureCors } from '../src/config/cors.config';
import { validateEnvironment } from '../src/config/env.validation';

const ALLOWED_ORIGIN = 'http://localhost:3000';

function validEnvironment(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    PUERTO: '3000',
    DB_HOST: 'localhost',
    DB_PORT: '3306',
    DB_USUARIO: 'test',
    DB_CONTRASENA: '',
    DB_NOMBRE: 'stockmaster',
    JWT_SECRET: 'test-secret-with-at-least-thirty-two-characters',
    JWT_EXPIRACION: '1h',
    RATE_LIMIT_MAX: '100',
    RATE_LIMIT_TTL_MS: '60000',
    LOGIN_RATE_LIMIT_MAX: '5',
    LOGIN_RATE_LIMIT_TTL_MS: '60000',
    DB_SINCRONIZAR: 'false',
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'test-password-long-enough',
    ...overrides,
  };
}

@Controller('cors-test')
class CorsTestController {
  @Get()
  getResource(): { allowed: boolean } {
    return { allowed: true };
  }
}

describe('CORS (e2e HTTP)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [CorsTestController],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureCors(app, new ConfigService({ CORS_ORIGINS: [ALLOWED_ORIGIN] }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('permite preflight desde origen autorizado para método y cabeceras permitidos', async () => {
    const response = await request(app.getHttpServer())
      .options('/cors-test')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(response.headers['access-control-allow-methods']).toContain('GET');
    expect(response.headers['access-control-allow-headers']).toContain(
      'Authorization',
    );
    expect(response.headers['access-control-allow-headers']).toContain(
      'Content-Type',
    );
  });

  it('no expone la respuesta a un origen no autorizado', async () => {
    const response = await request(app.getHttpServer())
      .get('/cors-test')
      .set('Origin', 'https://unauthorized.example')
      .expect(200);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('no autoriza el preflight para métodos HTTP no permitidos', async () => {
    const response = await request(app.getHttpServer())
      .options('/cors-test')
      .set('Origin', ALLOWED_ORIGIN)
      .set('Access-Control-Request-Method', 'TRACE')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(
      ALLOWED_ORIGIN,
    );
    expect(response.headers['access-control-allow-methods']).not.toContain(
      'TRACE',
    );
  });
});

describe('CORS environment configuration', () => {
  it('parses multiple authorized origins from the environment variable', () => {
    const config = validateEnvironment(
      validEnvironment({
        CORS_ORIGINS: 'https://store.example, https://admin.example',
      }),
    );

    expect(config.CORS_ORIGINS).toEqual([
      'https://store.example',
      'https://admin.example',
    ]);
  });

  it('uses only the documented localhost origin by default outside production', () => {
    const config = validateEnvironment(
      validEnvironment({ NODE_ENV: 'development' }),
    );

    expect(config.CORS_ORIGINS).toEqual([ALLOWED_ORIGIN]);
  });

  it('requires explicit origins in production', () => {
    expect(() =>
      validateEnvironment(validEnvironment({ NODE_ENV: 'production' })),
    ).toThrow('CORS_ORIGINS es obligatoria en producción');
  });
});
