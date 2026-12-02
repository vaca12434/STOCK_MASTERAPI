export type JwtExpiration = `${number}${'s' | 'm' | 'h' | 'd'}`;

export interface AppEnvironment {
  PUERTO: number;
  DB_HOST: string;
  DB_PORT: number;
  DB_USUARIO: string;
  DB_CONTRASENA: string;
  DB_NOMBRE: string;
  JWT_SECRET: string;
  JWT_EXPIRACION: JwtExpiration;
  RATE_LIMIT_MAX: number;
  RATE_LIMIT_TTL_MS: number;
  LOGIN_RATE_LIMIT_MAX: number;
  LOGIN_RATE_LIMIT_TTL_MS: number;
  DB_SINCRONIZAR: boolean;
  ADMIN_EMAIL: string;
  ADMIN_PASSWORD: string;
  CORS_ORIGINS: string[];
  NODE_ENV?: string;
  SMTP_HOST?: string;
  SMTP_PUERTO?: number;
  SMTP_SEGURO?: boolean;
  SMTP_USUARIO?: string;
  SMTP_CONTRASENA?: string;
  SMTP_REMITENTE?: string;
}

function requiredString(env: Record<string, unknown>, name: string): string {
  const value = env[name];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`La variable de entorno ${name} es obligatoria.`);
  }
  return value.trim();
}

function requiredPassword(env: Record<string, unknown>): string {
  const value = env.DB_CONTRASENA;
  if (typeof value !== 'string') {
    throw new Error('La variable de entorno DB_CONTRASENA es obligatoria.');
  }
  return value;
}

function requiredAdminPassword(env: Record<string, unknown>): string {
  const value = env.ADMIN_PASSWORD;

  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('La variable de entorno ADMIN_PASSWORD es obligatoria.');
  }

  const passwordBytes = Buffer.byteLength(value, 'utf8');

  if (passwordBytes < 12 || passwordBytes > 72) {
    throw new Error(
      'ADMIN_PASSWORD debe tener entre 12 y 72 bytes para cumplir los requisitos de seguridad.',
    );
  }

  return value;
}

function requiredAdminEmail(env: Record<string, unknown>): string {
  const email = requiredString(env, 'ADMIN_EMAIL').toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('La variable de entorno ADMIN_EMAIL no es válida.');
  }

  return email;
}

function positiveInteger(value: string, name: string): number {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(
      `La variable de entorno ${name} debe ser un entero positivo.`,
    );
  }

  return parsed;
}

function parseJwtExpiration(value: string): JwtExpiration {
  if (!/^[1-9]\d*[smhd]$/.test(value)) {
    throw new Error(
      'La variable de entorno JWT_EXPIRACION tiene un formato inválido.',
    );
  }

  return value as JwtExpiration;
}

function parseCorsOrigins(env: Record<string, unknown>): string[] {
  const value = env.CORS_ORIGINS;

  if (typeof value !== 'string' || value.trim().length === 0) {
    if (env.NODE_ENV === 'production') {
      throw new Error(
        'La variable de entorno CORS_ORIGINS es obligatoria en producción.',
      );
    }

    return ['http://localhost:3000'];
  }

  const origins = value.split(',').map((origin) => origin.trim());

  if (origins.some((origin) => origin.length === 0)) {
    throw new Error(
      'La variable de entorno CORS_ORIGINS contiene un origen vacío.',
    );
  }

  for (const origin of origins) {
    let parsedOrigin: URL;

    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new Error(
        'La variable de entorno CORS_ORIGINS debe contener orígenes HTTP o HTTPS válidos.',
      );
    }

    if (
      (parsedOrigin.protocol !== 'http:' &&
        parsedOrigin.protocol !== 'https:') ||
      parsedOrigin.origin !== origin
    ) {
      throw new Error(
        'La variable de entorno CORS_ORIGINS debe contener solo orígenes HTTP o HTTPS, sin rutas.',
      );
    }
  }

  return [...new Set(origins)];
}

export function validateEnvironment(
  env: Record<string, unknown>,
): AppEnvironment {
  const jwtSecret = requiredString(env, 'JWT_SECRET');

  if (
    jwtSecret.length < 32 ||
    jwtSecret === 'REEMPLAZAR_POR_UN_SECRETO_SEGURO'
  ) {
    throw new Error(
      'La variable de entorno JWT_SECRET debe tener al menos 32 caracteres seguros.',
    );
  }

  const synchronizeValue = env.DB_SINCRONIZAR;

  if (synchronizeValue !== 'true' && synchronizeValue !== 'false') {
    throw new Error(
      'La variable de entorno DB_SINCRONIZAR debe ser true o false.',
    );
  }

  const nodeEnv = env.NODE_ENV;

  if (
    nodeEnv !== undefined &&
    nodeEnv !== 'development' &&
    nodeEnv !== 'production' &&
    nodeEnv !== 'test'
  ) {
    throw new Error(
      'La variable de entorno NODE_ENV debe ser development, test o production.',
    );
  }

  const smtpPortValue =
    typeof env.SMTP_PUERTO === 'string' && env.SMTP_PUERTO.trim().length > 0
      ? positiveInteger(env.SMTP_PUERTO, 'SMTP_PUERTO')
      : undefined;
  const smtpSecureValue =
    env.SMTP_SEGURO === 'true'
      ? true
      : env.SMTP_SEGURO === 'false'
        ? false
        : undefined;

  const rateLimitMax = positiveInteger(
    requiredString(env, 'RATE_LIMIT_MAX'),
    'RATE_LIMIT_MAX',
  );
  const rateLimitTtlMs = positiveInteger(
    requiredString(env, 'RATE_LIMIT_TTL_MS'),
    'RATE_LIMIT_TTL_MS',
  );
  const loginRateLimitMax = positiveInteger(
    requiredString(env, 'LOGIN_RATE_LIMIT_MAX'),
    'LOGIN_RATE_LIMIT_MAX',
  );
  const loginRateLimitTtlMs = positiveInteger(
    requiredString(env, 'LOGIN_RATE_LIMIT_TTL_MS'),
    'LOGIN_RATE_LIMIT_TTL_MS',
  );

  if (
    loginRateLimitMax >= rateLimitMax ||
    loginRateLimitTtlMs < rateLimitTtlMs
  ) {
    throw new Error(
      'El límite de inicio de sesión debe permitir menos solicitudes y usar un intervalo igual o mayor que el límite general.',
    );
  }

  if (
    env.SMTP_SEGURO !== undefined &&
    env.SMTP_SEGURO !== 'true' &&
    env.SMTP_SEGURO !== 'false'
  ) {
    throw new Error(
      'La variable de entorno SMTP_SEGURO debe ser true o false.',
    );
  }

  return {
    PUERTO: positiveInteger(requiredString(env, 'PUERTO'), 'PUERTO'),
    DB_HOST: requiredString(env, 'DB_HOST'),
    DB_PORT: positiveInteger(requiredString(env, 'DB_PORT'), 'DB_PORT'),
    DB_USUARIO: requiredString(env, 'DB_USUARIO'),
    DB_CONTRASENA: requiredPassword(env),
    DB_NOMBRE: requiredString(env, 'DB_NOMBRE'),
    JWT_SECRET: jwtSecret,
    JWT_EXPIRACION: parseJwtExpiration(requiredString(env, 'JWT_EXPIRACION')),
    RATE_LIMIT_MAX: rateLimitMax,
    RATE_LIMIT_TTL_MS: rateLimitTtlMs,
    LOGIN_RATE_LIMIT_MAX: loginRateLimitMax,
    LOGIN_RATE_LIMIT_TTL_MS: loginRateLimitTtlMs,
    DB_SINCRONIZAR: synchronizeValue === 'true',
    ADMIN_EMAIL: requiredAdminEmail(env),
    ADMIN_PASSWORD: requiredAdminPassword(env),
    CORS_ORIGINS: parseCorsOrigins(env),
    ...(typeof nodeEnv === 'string' ? { NODE_ENV: nodeEnv } : {}),
    ...(typeof env.SMTP_HOST === 'string' && env.SMTP_HOST.trim()
      ? { SMTP_HOST: env.SMTP_HOST.trim() }
      : {}),
    ...(smtpPortValue !== undefined ? { SMTP_PUERTO: smtpPortValue } : {}),
    ...(smtpSecureValue !== undefined ? { SMTP_SEGURO: smtpSecureValue } : {}),
    ...(typeof env.SMTP_USUARIO === 'string' && env.SMTP_USUARIO.trim()
      ? { SMTP_USUARIO: env.SMTP_USUARIO.trim() }
      : {}),
    ...(typeof env.SMTP_CONTRASENA === 'string'
      ? { SMTP_CONTRASENA: env.SMTP_CONTRASENA }
      : {}),
    ...(typeof env.SMTP_REMITENTE === 'string' && env.SMTP_REMITENTE.trim()
      ? { SMTP_REMITENTE: env.SMTP_REMITENTE.trim() }
      : {}),
  };
}
