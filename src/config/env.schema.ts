import { z } from 'zod';

export const envSchema = z.object({
  BOT_TOKEN: z.string().regex(/^\d+:[\w-]{20,}$/, "BOT_TOKEN noto'g'ri formatda"),
  MONGO_URI: z.string().startsWith('mongodb', "MONGO_URI 'mongodb://' bilan boshlanishi kerak"),
  ADMIN_TELEGRAM_ID: z.coerce.number().int().positive(),
  TZ: z.string().default('Asia/Tashkent'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`.env sozlamalarida xato:\n${lines.join('\n')}`);
  }
  return result.data;
}
