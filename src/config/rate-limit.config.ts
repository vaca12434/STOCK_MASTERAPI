import { ExecutionContext, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions } from '@nestjs/throttler';

const LOGIN_RATE_LIMIT_POLICY = 'rate-limit:login';

export const LoginRateLimit = (): MethodDecorator =>
  SetMetadata(LOGIN_RATE_LIMIT_POLICY, true);

function isLoginRequest(context: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(LOGIN_RATE_LIMIT_POLICY, context.getHandler()) === true
  );
}

export function createThrottlerOptions(
  config: ConfigService,
): ThrottlerModuleOptions {
  return {
    throttlers: [
      {
        name: 'default',
        limit: (context) =>
          config.getOrThrow<number>(
            isLoginRequest(context) ? 'LOGIN_RATE_LIMIT_MAX' : 'RATE_LIMIT_MAX',
          ),
        ttl: (context) =>
          config.getOrThrow<number>(
            isLoginRequest(context)
              ? 'LOGIN_RATE_LIMIT_TTL_MS'
              : 'RATE_LIMIT_TTL_MS',
          ),
      },
    ],
  };
}
