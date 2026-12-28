import { z } from 'zod'
import { daySchema, sports, today } from '@cumbre/types'
import { PrismaClient } from '@cumbre/database'
import { compareTrainingPeriods, defaultLastTwoFullWeeks, type PeriodComparison } from '../../analytics'

export const compareInputSchema = z.object({
  periodA: z.object({ start: daySchema, end: daySchema }).optional(),
  periodB: z.object({ start: daySchema, end: daySchema }).optional(),
  sport: z.enum(sports).optional(),
})

export type CompareInput = z.infer<typeof compareInputSchema>

export type ToolContext = {
  db: PrismaClient
  userId: string
  nowDay?: string
}

export async function runCompareTrainingPeriods(
  ctx: ToolContext,
  rawInput: unknown,
): Promise<PeriodComparison> {
  const input = compareInputSchema.parse(rawInput ?? {})
  const nowDay = ctx.nowDay ?? today()
  const defaults = defaultLastTwoFullWeeks(nowDay)
  const periodA = input.periodA ?? defaults.a
  const periodB = input.periodB ?? defaults.b
  const minDay = periodA.start < periodB.start ? periodA.start : periodB.start
  const maxDay = periodA.end > periodB.end ? periodA.end : periodB.end

  const [rows, integration] = await Promise.all([
    ctx.db.activity.findMany({
      where: {
        userId: ctx.userId,
        day: { gte: minDay, lt: maxDay },
      },
      select: {
        id: true,
        day: true,
        sport: true,
        provider: true,
        externalId: true,
        seconds: true,
        meters: true,
        elevation: true,
      },
    }),
    ctx.db.integration.findFirst({
      where: { userId: ctx.userId, provider: { in: ['garmin', 'strava'] } },
      orderBy: { lastSuccess: 'desc' },
      select: { provider: true, lastSuccess: true },
    }),
  ])

  return compareTrainingPeriods(rows, {
    periodA,
    periodB,
    nowDay,
    sport: input.sport ?? null,
    lastSyncAt: integration?.lastSuccess?.toISOString() ?? null,
    source: integration?.provider ?? 'garmin',
  })
}

export const toolRegistry = {
  compare_training_periods: {
    name: 'compare_training_periods',
    description:
      'Compara dos periodos de entrenamiento (por defecto las dos últimas semanas completas lunes-domingo en Europe/Madrid) con filtro opcional por deporte. Devuelve totales, diferencias absolutas y porcentuales, cobertura, advertencias y última sincronización.',
    inputSchema: compareInputSchema,
    execute: runCompareTrainingPeriods,
  },
} as const

export function formatDeterministicSummary(cmp: PeriodComparison): string {
  const { a, b } = cmp.periods
  const km = (m: number | null) => (m == null ? '—' : `${(m / 1000).toFixed(1).replace('.', ',')} km`)
  const hrs = (s: number | null) => {
    if (s == null) return '—'
    const min = Math.round(s / 60)
    return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
  }
  const elev = (e: number | null) => (e == null ? '—' : `${Math.round(e)} m`)
  const deltaText = (d: { deltaAbs: number | null; deltaPct: number | null; reason: string | null }, unit: string, div = 1) => {
    if (d.deltaAbs == null) return d.reason ?? 'sin datos'
    const abs = (d.deltaAbs / div).toFixed(div === 1000 ? 1 : 0).replace('.', ',')
    const sign = d.deltaAbs > 0 ? '+' : ''
    const pct = d.deltaPct != null ? ` (${d.deltaPct > 0 ? '+' : ''}${String(d.deltaPct).replace('.', ',')}%)` : d.reason ? ` (${d.reason})` : ''
    return `${sign}${abs} ${unit}${pct}`
  }

  const lines = [
    `Comparativa ${cmp.sport ? `de ${cmp.sport}` : 'global'}: **${a.start} → ${a.end}** frente a **${b.start} → ${b.end}**.`,
    `- **Sesiones:** ${a.sessions} → ${b.sessions} (${deltaText(cmp.metrics.sessions, 'sesiones')})`,
    `- **Distancia:** ${km(a.meters)} → ${km(b.meters)} (${deltaText(cmp.metrics.meters, 'km', 1000)})`,
    `- **Duración:** ${hrs(a.seconds)} → ${hrs(b.seconds)} (${deltaText(cmp.metrics.seconds, 'min', 60)})`,
    `- **Desnivel:** ${elev(a.elevation)} → ${elev(b.elevation)} (${deltaText(cmp.metrics.elevation, 'm')})`,
  ]
  if (cmp.warnings.length) {
    lines.push(`- **Avisos:** ${cmp.warnings.join(' ')}`)
  }
  return lines.join('\n')
}
