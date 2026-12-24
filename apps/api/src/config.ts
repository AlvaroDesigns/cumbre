import { config } from 'dotenv'
import { z } from 'zod'
import { daySchema } from '@cumbre/types'
import { origin } from '@cumbre/garmin'
config({ path: ['../../.env', '.env'], quiet: true })
const flag = z.enum(['true', 'false']).transform((s) => s === 'true')
export const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z.string().min(1),
    ATHLETE_NAME: z.string().default('Álvaro'),
    GARMIN_API_KEY: z.string().trim().default(''),
    GARMIN_API_BASE_URL: z.literal(origin).default(origin),
    GARMIN_SYNC_ENABLED: flag.default(true),
    GARMIN_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(10080).default(30),
    GARMIN_SYNC_START_DATE: daySchema.default('2026-01-01'),
    DEMO_MODE: flag.default(false),
    AI_API_KEY: z.string().trim().default(''),
    SESSION_SECRET: z.string().default(''),
    NEXT_PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
  })
  .parse(process.env)
export const demo = env.DEMO_MODE
export const userId = demo ? 'demo' : 'personal'
export const provider = demo ? 'demo' : 'garmin'
export const ready = env.SESSION_SECRET.length >= 32
