import { z } from 'zod';
import { FUZZ_SECRET_MIN_LENGTH } from '../common/public-point.js';

const origin = z
  .url({ protocol: /^https?$/ })
  .refine(
    (value) => URL.canParse(value) && new URL(value).origin === value,
    'must be an origin, without a path',
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3101),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((list) =>
        list
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      )
      .pipe(z.array(origin)),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'silent']).default('info'),
    /** Hides exact points behind published zones. See `common/public-point.ts`. */
    FUZZ_SECRET: z.preprocess(
      (value) => value || undefined,
      z.string().min(FUZZ_SECRET_MIN_LENGTH).optional(),
    ),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.FUZZ_SECRET !== undefined, {
    path: ['FUZZ_SECRET'],
    message: 'Required in production',
  });

export type Env = z.infer<typeof envSchema>;

/** Injection token of the validated environment. */
export const ENV = Symbol('ENV');

/** Validates the environment. The error names the variables, never their values. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
