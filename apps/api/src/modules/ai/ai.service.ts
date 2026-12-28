import { BadRequestException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common'
import { z } from 'zod'
import { shift, today } from '@cumbre/types'
import { Db } from '../../db'
import { env, userId as defaultUserId } from '../../config'
import { decryptSecret, encryptSecret } from '../../crypto'
import { performance } from '../../analytics'
import { formatDeterministicSummary, toolRegistry } from './tools'

export const aiProviders = ['groq', 'gemini', 'ollama'] as const
export type AiProvider = (typeof aiProviders)[number]

export const aiConfigSchema = z
  .object({
    provider: z.enum(aiProviders),
    model: z.string().trim().max(80).optional(),
    apiKey: z.string().trim().max(512).optional(),
    consent: z.boolean(),
  })
  .refine((d) => d.consent, { message: 'Debes aceptar el envío de tus métricas al proveedor elegido' })
  .refine((d) => d.provider === 'ollama' || (d.apiKey && d.apiKey.length >= 6), {
    message: 'Introduce una API Key válida para Groq o Gemini',
  })

type StoredAi = {
  provider: AiProvider
  model: string
  apiKey?: string
  consent: boolean
}

const defaultModels: Record<AiProvider, string> = {
  groq: 'openai/gpt-oss-120b',
  gemini: 'gemini-2.5-flash',
  ollama: 'llama3.2',
}

@Injectable()
export class AiService {
  constructor(@Inject(Db) private db: Db) {}

  async comparePeriods(uid: string, rawInput: unknown) {
    const comparison = await toolRegistry.compare_training_periods.execute(
      { db: this.db, userId: uid },
      rawInput,
    )
    const deterministic = formatDeterministicSummary(comparison)
    return {
      comparison,
      summary: deterministic,
      mode: 'deterministic' as const,
      provider: null as string | null,
      model: null as string | null,
    }
  }

  async status(uid = defaultUserId) {
    const row = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'ai' } },
    })
    const raw = decryptSecret(row?.apiKey)
    if (!raw) {
      if (env.AI_API_KEY) {
        return { configured: true, provider: 'groq' as const, model: defaultModels.groq }
      }
      return { configured: false, provider: null, model: null }
    }
    try {
      const parsed = JSON.parse(raw) as StoredAi
      return { configured: true, provider: parsed.provider, model: parsed.model }
    } catch {
      return { configured: false, provider: null, model: null }
    }
  }

  async saveConfig(uid: string, input: unknown) {
    const parsed = aiConfigSchema.safeParse(input)
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message || 'Configuración de IA no válida')
    }
    const { provider, model, apiKey, consent } = parsed.data
    const payload: StoredAi = {
      provider,
      model: model || defaultModels[provider],
      apiKey,
      consent,
    }
    await this.db.integration.upsert({
      where: { userId_provider: { userId: uid, provider: 'ai' } },
      create: { userId: uid, provider: 'ai', apiKey: encryptSecret(JSON.stringify(payload)) },
      update: { apiKey: encryptSecret(JSON.stringify(payload)) },
    })
    return { ok: true, provider: payload.provider, model: payload.model }
  }

  private async loadConfig(uid: string): Promise<StoredAi> {
    const row = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'ai' } },
    })
    const raw = decryptSecret(row?.apiKey)
    if (!raw) {
      if (env.AI_API_KEY) {
        return { provider: 'groq', model: defaultModels.groq, apiKey: env.AI_API_KEY, consent: true }
      }
      throw new ServiceUnavailableException('Configura primero un modelo de IA gratuito en el chat.')
    }
    return JSON.parse(raw) as StoredAi
  }

  private async ask(cfg: StoredAi, prompt: string): Promise<string> {
    if (cfg.provider === 'groq') {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + cfg.apiKey,
        },
        body: JSON.stringify({
          model: cfg.model || defaultModels.groq,
          temperature: 0.4,
          max_tokens: 1500,
          messages: [
            {
              role: 'system',
              content:
                'Eres un entrenador deportivo experto en resistencia y fuerza. Responde en español, bien estructurado con títulos cortos (###), viñetas claras y tablas compactas (máximo 4 columnas) cuando compares datos, sin inventar cifras que no estén en el resumen.',
            },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(30000),
      }).catch(() => null)
      if (!r?.ok) {
        const err = r ? ((await r.json().catch(() => ({}))) as { error?: { message?: string } }) : {}
        throw new ServiceUnavailableException(err.error?.message || 'Groq no pudo generar el resumen. Revisa tu API Key.')
      }
      const json = (await r.json()) as { choices?: { message?: { content?: string } }[] }
      return json.choices?.[0]?.message?.content?.trim() || 'Sin respuesta.'
    }

    if (cfg.provider === 'gemini') {
      const model = encodeURIComponent(cfg.model || defaultModels.gemini)
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cfg.apiKey || '')}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text:
                      'Eres un entrenador deportivo experto. Responde en español, claro y práctico, basándote solo en los datos proporcionados.\n\n' +
                      prompt,
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(30000),
        },
      ).catch(() => null)
      if (!r?.ok) throw new ServiceUnavailableException('Gemini no pudo generar el resumen. Revisa tu API Key.')
      const json = (await r.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
      }
      return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'Sin respuesta.'
    }

    // Ollama local
    const r = await fetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model || defaultModels.ollama,
        stream: false,
        messages: [
          {
            role: 'system',
            content: 'Eres un entrenador deportivo experto. Responde en español, claro y conciso.',
          },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(60000),
    }).catch(() => null)
    if (!r?.ok) throw new ServiceUnavailableException('No se pudo conectar con Ollama en http://127.0.0.1:11434.')
    const json = (await r.json()) as { message?: { content?: string } }
    return json.message?.content?.trim() || 'Sin respuesta.'
  }

  async chat(uid: string, message: string, history: { role: 'user' | 'assistant'; content: string }[] = []) {
    const cfg = await this.loadConfig(uid)
    const end = today()
    const from = shift(end, -30)
    const [activities, allForCtl, sleeps, hrvs, races] = await Promise.all([
      this.db.activity.findMany({
        where: { userId: uid, day: { gte: from, lte: end } },
        orderBy: { day: 'desc' },
        take: 25,
        select: { day: true, title: true, sport: true, seconds: true, meters: true, heartRate: true, speed: true, power: true, tss: true, load: true },
      }),
      this.db.activity.findMany({
        where: { userId: uid, day: { lte: end } },
        select: { day: true, sport: true, title: true, tss: true, load: true, insights: true },
      }),
      this.db.sleepRecord.findMany({ where: { userId: uid, day: { gte: shift(end, -90), lte: end } }, orderBy: { day: 'desc' }, take: 40 }),
      this.db.heartRateVariability.findMany({ where: { userId: uid, day: { gte: shift(end, -90), lte: end } }, orderBy: { day: 'desc' }, take: 40 }),
      this.db.competition.findMany({ where: { userId: uid, day: { gte: end } }, orderBy: { day: 'asc' }, take: 2 }),
    ])
    const perf = performance(allForCtl, end)
    const lastFit = perf.fitness.at(-1)
    const sleepSummary = sleeps.slice(0, 14).map((s) => `${s.day}:${s.seconds ? (s.seconds / 3600).toFixed(1) + 'h' : '—'}`).join(', ')
    const hrvSummary = hrvs.slice(0, 14).map((h) => `${h.day}:${h.nightAverage ?? '—'}ms`).join(', ')
    const context = [
      `Fecha actual: ${end}.`,
      lastFit ? `Carga: CTL=${lastFit.ctl.toFixed(1)}, ATL=${lastFit.atl.toFixed(1)}, TSB=${lastFit.balance.toFixed(1)}.` : '',
      races.length ? `Próximas competiciones: ${races.map((r) => `${r.title} (${r.day})`).join(', ')}.` : '',
      sleeps.length ? `Sueño reciente: ${sleepSummary}.` : 'Sin registros de sueño todavía.',
      hrvs.length ? `HRV reciente: ${hrvSummary}.` : '',
      `Actividades recientes (${activities.length}):`,
      ...activities.slice(0, 15).map(
        (a) =>
          `- ${a.day} | ${a.sport} | ${a.title} | ${a.seconds ? Math.round(a.seconds / 60) + 'm' : '—'} | ${a.meters ? (a.meters / 1000).toFixed(1) + 'km' : '—'} | FC ${a.heartRate ?? '—'} | ${a.power ? a.power + 'W' : ''} | TSS ${a.tss ?? '—'}`,
      ),
    ]
      .filter(Boolean)
      .join('\n')
    const convo = history
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'Atleta' : 'Entrenador'}: ${m.content}`)
      .join('\n')
    const prompt = `${context}\n\n${convo ? convo + '\n' : ''}Atleta: ${message}\nEntrenador:`
    const text = await this.ask(cfg, prompt)
    return { text, provider: cfg.provider, model: cfg.model }
  }
  async insights(uid: string) {
    const cfg = await this.loadConfig(uid)
    const end = today()
    const from60 = shift(end, -60)
    const from28 = shift(end, -27)
    const from7 = shift(end, -6)
    const prev7From = shift(end, -13)
    const prev7To = shift(end, -7)
    const [activities, allForCtl, sleeps, hrvs, races, vo2Rows, profile, planned, healthRows] = await Promise.all([
      this.db.activity.findMany({
        where: { userId: uid, day: { gte: from60, lte: end } },
        orderBy: { day: 'desc' },
        select: {
          day: true,
          title: true,
          sport: true,
          seconds: true,
          meters: true,
          elevation: true,
          calories: true,
          heartRate: true,
          speed: true,
          power: true,
          tss: true,
          load: true,
          insights: true,
        },
      }),
      this.db.activity.findMany({
        where: { userId: uid, day: { lte: end } },
        select: { day: true, sport: true, title: true, tss: true, load: true, insights: true },
      }),
      this.db.sleepRecord.findMany({ where: { userId: uid, day: { gte: from60, lte: end } }, orderBy: { day: 'desc' } }),
      this.db.heartRateVariability.findMany({ where: { userId: uid, day: { gte: from60, lte: end } }, orderBy: { day: 'desc' } }),
      this.db.competition.findMany({ where: { userId: uid, day: { gte: end } }, orderBy: { day: 'asc' }, take: 3 }),
      this.db.performanceMetric.findMany({
        where: { userId: uid, metric: { startsWith: 'vo2.' }, day: { gte: from60, lte: end } },
        orderBy: { day: 'asc' },
      }),
      this.db.athleteProfile.findUnique({ where: { userId: uid } }),
      this.db.plannedWorkout.findMany({
        where: { userId: uid, day: { gte: end, lte: shift(end, 6) } },
        orderBy: { day: 'asc' },
      }),
      this.db.dailyHealth.findMany({ where: { userId: uid, day: { gte: from60, lte: end } }, orderBy: { day: 'desc' }, take: 14 }),
    ])

    const perf = performance(allForCtl, end)
    const lastFit = perf.fitness.at(-1)
    const acwr = lastFit && lastFit.ctl > 0 ? (lastFit.atl / lastFit.ctl).toFixed(2) : null

    const sumStats = (list: typeof activities) => ({
      count: list.length,
      hours: (list.reduce((s, a) => s + (a.seconds ?? 0), 0) / 3600).toFixed(1),
      km: (list.reduce((s, a) => s + (a.meters ?? 0), 0) / 1000).toFixed(1),
      elev: Math.round(list.reduce((s, a) => s + (a.elevation ?? 0), 0)),
      tss: Math.round(list.reduce((s, a) => s + (a.tss ?? 0), 0)),
    })
    const weekNow = sumStats(activities.filter((a) => a.day >= from7))
    const weekPrev = sumStats(activities.filter((a) => a.day >= prev7From && a.day <= prev7To))
    const month28 = activities.filter((a) => a.day >= from28)

    const bySport = new Map<string, { count: number; min: number; km: number }>()
    const zoneSum = [0, 0, 0, 0, 0]
    let aerSum = 0,
      aerN = 0,
      anaSum = 0,
      anaN = 0
    for (const a of month28) {
      const s = bySport.get(a.sport) ?? { count: 0, min: 0, km: 0 }
      s.count++
      s.min += Math.round((a.seconds ?? 0) / 60)
      s.km += (a.meters ?? 0) / 1000
      bySport.set(a.sport, s)
      const ins = a.insights as { zones?: (number | null)[]; aerobic?: number | null; anaerobic?: number | null } | null
      if (ins?.zones) ins.zones.forEach((sec, i) => { if (sec && i < 5) zoneSum[i] += sec })
      if (ins?.aerobic != null) { aerSum += ins.aerobic; aerN++ }
      if (ins?.anaerobic != null) { anaSum += ins.anaerobic; anaN++ }
    }
    const zoneTotal = zoneSum.reduce((a, b) => a + b, 0)
    const zonePct = zoneTotal ? zoneSum.map((z, i) => `Z${i + 1}:${Math.round((z * 100) / zoneTotal)}%`).join(' ') : 'Sin datos'

    const hrvMap = new Map(hrvs.map((h) => [h.day, h.nightAverage]))
    const sleepBuckets = [
      { label: '<7h', min: 0, max: 7 },
      { label: '7-8h', min: 7, max: 8 },
      { label: '8-9h', min: 8, max: 9 },
      { label: '9+h', min: 9, max: 24 },
    ].map((b) => {
      const nights = sleeps.filter((s) => s.seconds != null && s.seconds / 3600 >= b.min && s.seconds / 3600 < b.max)
      const days = new Set(nights.map((n) => n.day))
      const acts = activities.filter((a) => days.has(a.day))
      const tssVals = acts.map((a) => a.tss).filter((v): v is number => v != null)
      const avgTss = tssVals.length ? (tssVals.reduce((x, y) => x + y, 0) / tssVals.length).toFixed(0) : '—'
      return `${b.label}: ${nights.length} noches, ${acts.length} entrenos, TSS medio ${avgTss}`
    })

    const vo2Latest = ['vo2.generic', 'vo2.cycling']
      .map((m) => {
        const list = vo2Rows.filter((v) => v.metric === m)
        const first = list[0]?.value,
          last = list.at(-1)?.value
        return last != null ? `${m.slice(4)}=${last.toFixed(1)} (delta ${(last - (first ?? last)).toFixed(1)})` : null
      })
      .filter(Boolean)
      .join(', ')

    const prompt = [
      `Fecha: ${end}.`,
      profile ? `Atleta: ${profile.weight} kg, ${profile.height} cm, ${profile.age} años, FTP ${profile.ftp} W (${(profile.ftp / profile.weight).toFixed(2)} W/kg).` : '',
      lastFit ? `Carga: CTL=${lastFit.ctl.toFixed(1)}, ATL=${lastFit.atl.toFixed(1)}, TSB=${lastFit.balance.toFixed(1)}${acwr ? `, ACWR=${acwr}` : ''}.` : '',
      `Semana actual (7d): ${weekNow.count} sesiones, ${weekNow.hours}h, ${weekNow.km}km, +${weekNow.elev}m, TSS ${weekNow.tss}. Semana anterior: ${weekPrev.count} sesiones, ${weekPrev.hours}h, ${weekPrev.km}km, TSS ${weekPrev.tss}.`,
      `Últimos 28d por deporte: ${[...bySport.entries()].map(([k, v]) => `${k}(${v.count} ses, ${v.min}min, ${v.km.toFixed(0)}km)`).join(', ')}.`,
      `Distribución Zonas FC (28d): ${zonePct}. TE medio: Aeróbico ${aerN ? (aerSum / aerN).toFixed(1) : '—'}, Anaeróbico ${anaN ? (anaSum / anaN).toFixed(1) : '—'}.`,
      vo2Latest ? `VO2 máx: ${vo2Latest}.` : '',
      sleeps.length
        ? `Sueño reciente: ${sleeps.slice(0, 7).map((s) => {
            const p = s.phases as { deep?: number; light?: number; rem?: number; awake?: number; coach?: { nextNeedMin?: number; baselineMin?: number; trainingFeedback?: string } } | null
            const ph = p ? ` [Profundo ${p.deep ?? 0}m, Ligero ${p.light ?? 0}m, REM ${p.rem ?? 0}m]` : ''
            const coach = p?.coach?.nextNeedMin ? ` [Entrenador sueño: ${Math.round(p.coach.nextNeedMin / 60 * 10) / 10}h rec.]` : ''
            return `${s.day} (${s.seconds ? (s.seconds / 3600).toFixed(1) + 'h' : '—'}, nota ${s.score ?? '—'}/100, HRV ${hrvMap.get(s.day) ?? '—'}ms${ph}${coach})`
          }).join('; ')}.`
        : 'Sin registros de sueño.',
      healthRows.length
        ? `Salud diaria reciente (Body Battery, Estrés, FC reposo): ${healthRows.slice(0, 7).map((h) => `${h.day}: BB ${h.bodyBattery ?? '—'}, Estrés ${h.stress ?? '—'}, FCR ${h.restHR ?? '—'}ppm`).join(' | ')}.`
        : '',
      `Correlación sueño vs carga: ${sleepBuckets.join(' | ')}.`,
      races.length ? `Próximas competiciones: ${races.map((r) => `${r.title} (${r.day}, ${(r.meters / 1000).toFixed(1)}km)`).join(', ')}.` : '',
      planned.length ? `Planificado próximos 7 días: ${planned.map((p) => `${p.day} ${p.sport} ${p.minutes}m (${p.title})`).join(', ')}.` : '',
      `Últimas 8 sesiones: ${activities.slice(0, 8).map((a) => `${a.day} ${a.sport} "${a.title}" ${a.seconds ? Math.round(a.seconds / 60) + 'm' : ''} ${a.meters ? (a.meters / 1000).toFixed(1) + 'km' : ''} FC:${a.heartRate ?? '—'} ${a.power ? a.power + 'W' : ''} TSS:${a.tss ?? '—'}`).join(' | ')}.`,
      '',
      'Devuelve EXCLUSIVAMENTE un JSON válido (sin texto fuera del JSON, sin bloques ```) con esta estructura exacta:',
      '{"verdict":"título corto del estado de hoy","fatigueAdvice":"análisis de carga/fatiga y si conviene correr o entrenar fuerte hoy","sleepAdvice":"análisis de horas y fases de sueño (Profundo/REM/HRV) vs rendimiento","zonesAdvice":"análisis de distribución de zonas FC, volumen por deporte y Training Effect","fitnessTrend":"evolución de VO2 máx, potencia W/kg y preparación hacia objetivos","improvements":["acción concreta 1","acción concreta 2","acción concreta 3","acción concreta 4"]}',
    ]
      .filter(Boolean)
      .join('\n')
    const raw = await this.ask(cfg, prompt)
    const match = raw.match(/\{[\s\S]*\}/)
    try {
      const parsed = JSON.parse(match ? match[0] : raw) as {
        verdict?: string
        fatigueAdvice?: string
        sleepAdvice?: string
        zonesAdvice?: string
        fitnessTrend?: string
        improvements?: string[]
      }
      return {
        verdict: parsed.verdict || 'Análisis listo',
        fatigueAdvice: parsed.fatigueAdvice || raw,
        sleepAdvice: parsed.sleepAdvice || 'Sin datos suficientes de sueño aún.',
        zonesAdvice: parsed.zonesAdvice || '',
        fitnessTrend: parsed.fitnessTrend || '',
        improvements: Array.isArray(parsed.improvements) ? parsed.improvements.slice(0, 5) : [],
        provider: cfg.provider,
        model: cfg.model,
      }
    } catch {
      return {
        verdict: 'Resumen del entrenador IA',
        fatigueAdvice: raw,
        sleepAdvice: 'Sigue registrando noches de sueño para afinar la correlación.',
        zonesAdvice: '',
        fitnessTrend: '',
        improvements: [],
        provider: cfg.provider,
        model: cfg.model,
      }
    }
  }
  async summarizeTraining(uid: string) {
    const cfg = await this.loadConfig(uid)
    const end = today()
    const from = shift(end, -20)
    const [activities, allForCtl, races] = await Promise.all([
      this.db.activity.findMany({
        where: { userId: uid, day: { gte: from, lte: end } },
        orderBy: { day: 'desc' },
        take: 25,
        select: {
          day: true,
          title: true,
          sport: true,
          seconds: true,
          meters: true,
          elevation: true,
          heartRate: true,
          power: true,
          tss: true,
          load: true,
        },
      }),
      this.db.activity.findMany({
        where: { userId: uid, day: { lte: end } },
        select: { day: true, sport: true, title: true, tss: true, load: true, insights: true },
      }),
      this.db.competition.findMany({ where: { userId: uid, day: { gte: end } }, orderBy: { day: 'asc' }, take: 2 }),
    ])
    const perf = performance(allForCtl, end)
    const lastFit = perf.fitness.at(-1)
    const prompt = [
      `Fecha actual: ${end}.`,
      lastFit
        ? `Estado de carga actual: CTL (Fitness)=${lastFit.ctl.toFixed(1)}, ATL (Fatiga)=${lastFit.atl.toFixed(1)}, TSB (Forma)=${lastFit.balance.toFixed(1)}.`
        : 'Sin datos de CTL/ATL.',
      races.length
        ? `Próximas competiciones: ${races.map((r) => `${r.title} (${r.day}, ${(r.meters / 1000).toFixed(1)} km)`).join('; ')}.`
        : '',
      `Actividades de los últimos 21 días (${activities.length}):`,
      ...activities.map(
        (a) =>
          `- ${a.day} | ${a.sport} | ${a.title} | ${a.seconds ? Math.round(a.seconds / 60) + ' min' : '—'} | ${a.meters ? (a.meters / 1000).toFixed(1) + ' km' : '—'} | FC ${a.heartRate ?? '—'} ppm | ${a.power ? a.power + ' W' : ''} | TSS ${a.tss ?? '—'}`,
      ),
      '',
      'Dame un resumen breve en 3 bloques:',
      '1) Balance y carga de las últimas 3 semanas.',
      '2) Puntos fuertes o tendencias detectadas.',
      '3) Recomendación práctica para los próximos 3-4 días (intensidad / recuperación).',
    ]
      .filter(Boolean)
      .join('\n')
    const text = await this.ask(cfg, prompt)
    return { text, provider: cfg.provider, model: cfg.model }
  }

  async summarizeActivity(uid: string, activityId: string, force = false) {
    const a = await this.db.activity.findFirst({ where: { id: activityId, userId: uid } })
    if (!a) throw new BadRequestException('Actividad no encontrada')
    if (!force) {
      const cached = await this.db.activityStream.findUnique({
        where: { activityId_metric: { activityId, metric: 'ai_analysis' } },
      })
      if (cached) {
        try {
          return JSON.parse(Buffer.from(cached.samples).toString('utf8')) as {
            text: string
            provider: string
            model: string
          }
        } catch {
          // ignore
        }
      }
    }
    const cfg = await this.loadConfig(uid)
    const prompt = [
      `Analiza esta sesión de entrenamiento:`,
      `Título: ${a.title} (${a.sport})`,
      `Fecha: ${a.day}`,
      `Duración: ${a.seconds ? Math.round(a.seconds / 60) + ' min' : '—'}`,
      `Distancia: ${a.meters ? (a.meters / 1000).toFixed(2) + ' km' : '—'}`,
      `Desnivel +: ${a.elevation ?? '—'} m`,
      `FC media/máx: ${a.heartRate ?? '—'} / ${a.maxHR ?? '—'} ppm`,
      `Potencia media: ${a.power ?? '—'} W`,
      `TSS / Carga: ${a.tss ?? '—'} / ${a.load ?? '—'}`,
      `No repitas una tabla con las métricas básicas; céntrate en 3 bloques claros con ###: 1) Estímulo generado, 2) Intensidad y zonas, 3) Recuperación recomendada.`,
    ].join('\n')
    const text = await this.ask(cfg, prompt)
    const result = { text, provider: cfg.provider, model: cfg.model }
    await this.db.activityStream.upsert({
      where: { activityId_metric: { activityId, metric: 'ai_analysis' } },
      create: { activityId, metric: 'ai_analysis', samples: Buffer.from(JSON.stringify(result)) },
      update: { samples: Buffer.from(JSON.stringify(result)) },
    })
    return result
  }
}
