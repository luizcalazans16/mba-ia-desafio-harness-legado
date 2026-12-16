import { z } from 'zod'

// Valor vazio conta como ausente, como no `process.env.X || padrão` de antes.
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === '' ? undefined : v), schema)

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: optional(z.coerce.number().int().positive().default(4000)),
  JWT_SECRET: optional(z.string().default('dev-secret')),
  AI_MODE: optional(z.string().default('fake')),
  OPENAI_API_KEY: optional(z.string().optional()),
  UPLOAD_DIR: optional(z.string().default('/tmp/balcao/uploads')),
  CORS_ORIGIN: optional(z.string().default('http://localhost:5173')),
  TRIAGE_INTERVAL_MS: optional(z.coerce.number().default(2000)),
})

export const env = schema.parse(process.env)
