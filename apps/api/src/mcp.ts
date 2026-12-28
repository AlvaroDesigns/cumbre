import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { PrismaClient } from '@cumbre/database'
import { monday, shift, today } from '@cumbre/types'
import { z } from 'zod'
import { userId as defaultUserId } from './config'
import { performance, strengthSession, weeklyVolume } from './analytics'
import { compareInputSchema, toolRegistry } from './modules/ai/tools'

const db = new PrismaClient()
const server = new McpServer({ name: 'cumbre-health', version: '0.1.0' })

async function resolveUserId(explicit?: string) {
  if (explicit) return explicit
  const user = await db.user.findUnique({ where: { id: defaultUserId }, select: { id: true } })
  if (user) return user.id
  const first = await db.user.findFirst({ select: { id: true } })
  return first?.id ?? defaultUserId
}

const jsonResult = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
})

server.registerTool(
  'get_training_kpis',
  {
    description: 'Devuelve KPIs de rendimiento: CTL, ATL, TSB, ACWR, VO2 máx, mejores parciales de running, FTP y W/kg.',
    inputSchema: { userId: z.string().optional() },
  },
  async ({ userId }) => {
    const uid = await resolveUserId(userId)
    const end = today()
    const [rows, vo2Rows, profile] = await Promise.all([
      db.activity.findMany({
        where: { userId: uid, day: { lte: end } },
        select: { day: true, sport: true, title: true, tss: true, load: true, insights: true },
      }),
      db.performanceMetric.findMany({
        where: { userId: uid, metric: { startsWith: 'vo2.' } },
        orderBy: { day: 'asc' },
      }),
      db.athleteProfile.findUnique({ where: { userId: uid } }),
    ])
    const perf = performance(rows, end)
    const lastFit = perf.fitness.at(-1) ?? null
    const acwr = lastFit && lastFit.ctl > 0 ? Number((lastFit.atl / lastFit.ctl).toFixed(2)) : null
    return jsonResult({
      day: end,
      fitness: lastFit ? { ...lastFit, acwr } : null,
      vo2: {
        generic: vo2Rows.filter((v) => v.metric === 'vo2.generic').slice(-5),
        cycling: vo2Rows.filter((v) => v.metric === 'vo2.cycling').slice(-5),
      },
      records: perf.records,
      profile: profile ? { ...profile, wkg: Number((profile.ftp / profile.weight).toFixed(2)) } : null,
    })
  },
)

server.registerTool(
  'get_activities',
  {
    description: 'Lista actividades recientes filtradas opcionalmente por fechas, deporte y límite.',
    inputSchema: {
      from: z.string().optional(),
      to: z.string().optional(),
      sport: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      userId: z.string().optional(),
    },
  },
  async ({ from, to, sport, limit, userId }) => {
    const uid = await resolveUserId(userId)
    const items = await db.activity.findMany({
      where: {
        userId: uid,
        ...(sport ? { sport } : {}),
        day: { gte: from ?? shift(today(), -30), lte: to ?? today() },
      },
      orderBy: [{ day: 'desc' }, { localTime: 'desc' }],
      take: limit ?? 25,
      select: {
        id: true,
        day: true,
        localTime: true,
        title: true,
        sport: true,
        provider: true,
        seconds: true,
        meters: true,
        elevation: true,
        calories: true,
        heartRate: true,
        maxHR: true,
        speed: true,
        power: true,
        tss: true,
        load: true,
      },
    })
    return jsonResult({ count: items.length, items })
  },
)

server.registerTool(
  'get_activity_detail',
  {
    description: 'Devuelve el detalle completo de una actividad por ID: resumen extendido, zonas, vueltas y series.',
    inputSchema: { activityId: z.string(), userId: z.string().optional() },
  },
  async ({ activityId, userId }) => {
    const uid = await resolveUserId(userId)
    const activity = await db.activity.findFirst({ where: { id: activityId, userId: uid } })
    if (!activity) return jsonResult({ error: 'Actividad no encontrada' })
    const [laps, streams] = await Promise.all([
      db.activityLap.findMany({ where: { activityId }, orderBy: { lap: 'asc' } }),
      db.activityStream.findMany({ where: { activityId } }),
    ])
    const summaryRow = streams.find((s) => s.metric === 'summary')
    const summary = summaryRow ? JSON.parse(Buffer.from(summaryRow.samples).toString('utf8')) : null
    return jsonResult({ activity, summary, laps })
  },
)

server.registerTool(
  'get_sleep_and_recovery',
  {
    description: 'Devuelve sueño (horas, puntuación, fases Profundo/Ligero/REM/Despierto, Entrenador del sueño), HRV, Body Battery, Estrés, FCR y correlación sueño vs rendimiento.',
    inputSchema: { days: z.number().int().min(1).max(180).optional(), userId: z.string().optional() },
  },
  async ({ days, userId }) => {
    const uid = await resolveUserId(userId)
    const end = today()
    const from = shift(end, -(days ?? 30))
    const [sleeps, hrvs, health, activities] = await Promise.all([
      db.sleepRecord.findMany({ where: { userId: uid, day: { gte: from, lte: end } }, orderBy: { day: 'asc' } }),
      db.heartRateVariability.findMany({ where: { userId: uid, day: { gte: from, lte: end } }, orderBy: { day: 'asc' } }),
      db.dailyHealth.findMany({ where: { userId: uid, day: { gte: from, lte: end } }, orderBy: { day: 'asc' } }),
      db.activity.findMany({ where: { userId: uid, day: { gte: from, lte: end } }, select: { day: true, sport: true, tss: true, load: true, heartRate: true } }),
    ])
    return jsonResult({ sleeps, hrvs, health, activityCount: activities.length })
  },
)

server.registerTool(
  'get_strength_summary',
  {
    description: 'Devuelve sesiones de fuerza, series por grupo muscular y volumen semanal de las últimas 8 semanas.',
    inputSchema: { userId: z.string().optional() },
  },
  async ({ userId }) => {
    const uid = await resolveUserId(userId)
    const end = today()
    const rows = await db.activity.findMany({
      where: { userId: uid, sport: 'strength', day: { gte: shift(monday(end), -49), lte: end } },
      orderBy: [{ day: 'desc' }, { localTime: 'desc' }],
      include: { strengthDetail: { include: { sets: { include: { exercise: true }, orderBy: { id: 'asc' } } } } },
    })
    const sessions = rows.map(strengthSession)
    return jsonResult({ sessions, weeklyVolume: weeklyVolume(sessions, end) })
  },
)

server.registerTool(
  'get_season_goals',
  {
    description: 'Devuelve competiciones objetivo, bloques de temporada y entrenamientos planificados de esta semana.',
    inputSchema: { userId: z.string().optional() },
  },
  async ({ userId }) => {
    const uid = await resolveUserId(userId)
    const end = today(),
      week = monday(end)
    const [races, blocks, weekly] = await Promise.all([
      db.competition.findMany({ where: { userId: uid }, orderBy: { day: 'asc' } }),
      db.trainingPlan.findMany({ where: { userId: uid, fromDay: { not: null }, toDay: { not: null } }, orderBy: { fromDay: 'asc' } }),
      db.plannedWorkout.findMany({ where: { userId: uid, day: { gte: week, lte: shift(week, 6) } }, orderBy: { day: 'asc' } }),
    ])
    return jsonResult({ races, blocks, weekly })
  },
)

server.registerTool(
  toolRegistry.compare_training_periods.name,
  {
    description: toolRegistry.compare_training_periods.description,
    inputSchema: compareInputSchema.shape,
  },
  async (input) => {
    const uid = await resolveUserId()
    const result = await toolRegistry.compare_training_periods.execute({ db, userId: uid }, input)
    return jsonResult(result)
  },
)

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
}
main().catch((err) => {
  console.error('MCP server error:', err)
  process.exit(1)
})
