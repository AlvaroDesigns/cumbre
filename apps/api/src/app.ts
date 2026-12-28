import 'reflect-metadata'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { DateTime } from 'luxon'
import {
  Inject,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  HttpCode,
} from '@nestjs/common'
import type { Response } from 'express'
import { APP_GUARD, NestFactory } from '@nestjs/core'
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler'
import { ScheduleModule } from '@nestjs/schedule'
import { SwaggerModule, DocumentBuilder, ApiCookieAuth, ApiQuery, ApiBody } from '@nestjs/swagger'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import { z } from 'zod'
import { filter, plan, profile, daySchema, shift, span, today, sports, deviceSetupSchema, zoneSchema } from '@cumbre/types'
import { Db } from './db'
import { Auth, Guard, type AuthedRequest } from './auth'
import { env, provider, userId, demo } from './config'
import { decryptSecret, encryptSecret } from './crypto'
import { stravaOrigin, parseActivityFile, parseStravaCredentials, stravaConfigured } from '@cumbre/garmin'
const uid = (req: AuthedRequest) => req.userId ?? userId
import { aggregate } from './summary'
import {InsightsController} from './insights'
import { Sync } from './sync'
import { AiController } from './modules/ai/ai.controller'
import { AiService } from './modules/ai/ai.service'
function parse<T>(schema: z.ZodType<T>, val: unknown) {
  const result = schema.safeParse(val)
  if (!result.success) throw new BadRequestException('Comprueba los datos y las fechas')
  return result.data
}
function range(q: Record<string, string>) {
  return parse(filter, { from: today().slice(0, 4) + '-01-01', to: today(), ...q })
}
function selection(q: Record<string, string>, id = userId) {
  const { from, to, sport } = range(q)
  return { userId: id, sport, day: { gte: from, lte: to } }
}
const orderBy = [{ day: 'desc' as const }, { localTime: 'desc' as const }, { id: 'desc' as const }]
const patch = plan.partial().extend({ completed: z.boolean().optional() }).strict()
@ApiCookieAuth()
@Controller()
class Data {
  constructor(
    @Inject(Db) private db: Db,
    @Inject(Sync) private sync: Sync,
  ) {}
  @Get('healthz') async health() {
    await this.db.$queryRaw`SELECT 1`
    const commit = process.env.RAILWAY_GIT_COMMIT_SHA
    return { ok: true, revision: commit && /^[0-9a-f]{40}$/i.test(commit) ? commit.slice(0, 8) : undefined }
  }
  @Get('profile') getProfile(@Req() req: AuthedRequest) {
    return this.db.athleteProfile.findUniqueOrThrow({ where: { userId: uid(req) } })
  }
  @ApiBody({ schema: z.toJSONSchema(profile) as object })
  @Patch('profile')
  updateProfile(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.db.athleteProfile.update({ where: { userId: uid(req) }, data: parse(profile, body) })
  }
  private async summary(q: Record<string, string>, id = userId) {
    const { from, to, sport } = range(q)
    const all = await this.db.activity.findMany({
      where: { userId: id, sport, day: { gte: shift(from, -span(from, to)), lte: to } },
      orderBy,
    })
    return aggregate(all, from, to)
  }
  @Get('dashboard/summary') async dashboard(@Req() req: AuthedRequest, @Query() q: Record<string, string>) {
    const id = uid(req)
    const data = await this.summary(q, id)
    const goals = await this.db.goal.findMany({ where: { userId: id, day: { gte: today() } } })
    const events = await this.db.competition.findMany({
      where: { userId: id, day: { gte: today() } },
      orderBy: { day: 'asc' },
      take: 4,
    })
    return { ...data, goals, events }
  }
  @Get('dashboard/yearly') async yearly(@Req() req: AuthedRequest, @Query() q: Record<string, string>) {
    return (await this.summary(q, uid(req))).daily
  }
  @Get('dashboard/sports') async sports(@Req() req: AuthedRequest, @Query() q: Record<string, string>) {
    return (await this.summary(q, uid(req))).sports
  }
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'search', required: false })
  @Get('activities')
  async activities(@Req() req: AuthedRequest, @Query() q: Record<string, string>) {
    const page = parse(z.coerce.number().int().min(1).max(100000), q.page ?? 1)
    const search = parse(z.string().max(120), q.search ?? '')
    const where = { ...selection(q, uid(req)), title: { contains: search, mode: 'insensitive' as const } }
    const [items, total] = await this.db.$transaction([
      this.db.activity.findMany({ where, orderBy, skip: (page - 1) * 20, take: 20 }),
      this.db.activity.count({ where }),
    ])
    return { items, total, page }
  }
  @Get('activities/:id') async detail(@Req() req: AuthedRequest, @Param('id') id: string) {
    const row = await this.db.activity.findFirst({ where: { id, userId: uid(req) } })
    if (!row) throw new NotFoundException()
    return row
  }
  @Get('activities/:id/laps') async laps(@Req() req: AuthedRequest, @Param('id') id: string) {
    const row = await this.detail(req, id)
    const existing = await this.db.activityLap.findMany({ where: { activityId: id }, orderBy: { lap: 'asc' } })
    if (existing.length) return existing
    if (row.provider === 'garmin' && row.externalId) {
      const fetched = await this.sync.fetchActivityLaps(row.externalId, uid(req))
      if (fetched.length) {
        await this.db.activityLap.createMany({
          data: fetched.map((l) => ({ activityId: id, lap: l.lap, metrics: l })),
          skipDuplicates: true,
        })
        return this.db.activityLap.findMany({ where: { activityId: id }, orderBy: { lap: 'asc' } })
      }
    }
    if (row.provider === 'demo' && row.meters && row.seconds && row.meters >= 1000) {
      const count = Math.min(25, Math.max(1, Math.floor(row.meters / 1000)))
      const avgSec = row.seconds / (row.meters / 1000)
      const baseHr = row.heartRate ?? 145
      return Array.from({ length: count }, (_, i) => {
        const factor = 0.96 + 0.08 * Math.sin(i * 1.1)
        const sec = Math.round(avgSec * factor)
        return {
          activityId: id,
          lap: i + 1,
          metrics: {
            lap: i + 1,
            meters: 1000,
            seconds: sec,
            speed: 1000 / sec,
            heartRate: Math.round(baseHr - 6 + (i / count) * 14),
            maxHR: Math.round(baseHr + 10 + (i / count) * 12),
            elevation: row.elevation ? Math.round(row.elevation / count) : null,
            power: row.power ? Math.round(row.power * factor) : null,
            cadence: null,
            calories: null,
          },
        }
      })
    }
    return []
  }
  @Get('activities/:id/streams') async streams(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.detail(req, id)
    return this.db.activityStream.findMany({ where: { activityId: id } })
  }
  @Get('activities/:id/full') async full(@Req() req: AuthedRequest, @Param('id') id: string) {
    const user = uid(req)
    const activity = await this.detail(req, id)
    let laps = await this.laps(req, id)
    const [streams, integration, profile] = await Promise.all([
      this.db.activityStream.findMany({ where: { activityId: id } }),
      this.db.integration.findFirst({ where: { userId: user, provider: { in: ['garmin', provider] } } }),
      this.db.athleteProfile.findUnique({ where: { userId: user }, select: { ftp: true } }),
    ])
    const readStream = <T>(metric: string): T | null => {
      const row = streams.find((s) => s.metric === metric)
      if (!row) return null
      try {
        return JSON.parse(Buffer.from(row.samples).toString('utf8')) as T
      } catch {
        return null
      }
    }
    let summary = readStream<Record<string, number | string | null>>('summary')
    let series = readStream<Record<string, number | null>[]>('series')
    const emptySummary = !summary || Object.values(summary).every((v) => v == null)
    if ((emptySummary || !series?.length || !laps.length) && activity.provider === 'garmin' && activity.externalId) {
      const fetched = await this.sync.fetchActivityDetails(activity.externalId, user)
      if (fetched.summary) {
        summary = fetched.summary
        await this.db.activityStream.upsert({
          where: { activityId_metric: { activityId: id, metric: 'summary' } },
          create: { activityId: id, metric: 'summary', samples: Buffer.from(JSON.stringify(summary)) },
          update: { samples: Buffer.from(JSON.stringify(summary)) },
        })
      }
      if (fetched.series.length) {
        series = fetched.series
        await this.db.activityStream.upsert({
          where: { activityId_metric: { activityId: id, metric: 'series' } },
          create: { activityId: id, metric: 'series', samples: Buffer.from(JSON.stringify(series)) },
          update: { samples: Buffer.from(JSON.stringify(series)) },
        })
      }
      if (fetched.laps.length && !laps.length) {
        await this.db.activityLap.createMany({
          data: fetched.laps.map((l) => ({ activityId: id, lap: l.lap, metrics: l })),
          skipDuplicates: true,
        })
        laps = await this.db.activityLap.findMany({ where: { activityId: id }, orderBy: { lap: 'asc' } })
      }
    }
    const zones = zoneSchema.safeParse(integration?.zones).data ?? []
    const zoneConfig =
      zones.find((z) => z.sport === activity.sport.toUpperCase()) ??
      zones.find((z) => z.sport === 'DEFAULT') ??
      null
    if (activity.provider === 'demo' && activity.seconds) {
      const points = 48
      const totalSec = activity.seconds
      const totalDist = activity.meters ?? 0
      const baseHr = activity.heartRate ?? 145
      const baseSpeed = activity.speed ?? (totalDist > 0 ? totalDist / totalSec : 3.2)
      const elevGain = activity.elevation ?? 40
      series ??= Array.from({ length: points }, (_, i) => {
        const frac = i / (points - 1)
        const wave = Math.sin(frac * Math.PI * 3)
        return {
          t: Math.round(totalSec * frac),
          meters: totalDist ? Math.round(totalDist * frac) : null,
          hr: Math.round(baseHr - 12 + frac * 20 + wave * 6),
          speed: baseSpeed ? Number((baseSpeed * (0.94 + 0.1 * Math.cos(frac * Math.PI * 4))).toFixed(2)) : null,
          elevation: Math.round(45 + elevGain * (0.5 + 0.5 * Math.sin(frac * Math.PI * 1.5))),
          cadence: activity.sport === 'running' ? Math.round(172 + wave * 5) : activity.sport === 'cycling' ? Math.round(86 + wave * 6) : null,
          power: activity.power ? Math.round(activity.power * (0.92 + 0.14 * wave)) : null,
        }
      })
      summary ??= {
        movingSeconds: Math.round(totalSec * 0.97),
        elapsedSeconds: Math.round(totalSec),
        elevationLoss: elevGain ? Math.round(elevGain * 0.92) : null,
        minElevation: 42,
        maxElevation: Math.round(45 + elevGain),
        maxSpeed: baseSpeed ? Number((baseSpeed * 1.24).toFixed(2)) : null,
        maxPower: activity.power ? Math.round(activity.power * 1.45) : null,
        normalizedPower: activity.power ? Math.round(activity.power * 1.06) : null,
        intensityFactor: activity.power ? 0.84 : null,
        avgCadence: activity.sport === 'running' ? 174 : activity.sport === 'cycling' ? 87 : null,
        maxCadence: activity.sport === 'running' ? 188 : activity.sport === 'cycling' ? 104 : null,
        strideLength: activity.sport === 'running' ? 112 : null,
        groundContactTime: activity.sport === 'running' ? 248 : null,
        verticalOscillation: activity.sport === 'running' ? 8.6 : null,
        verticalRatio: activity.sport === 'running' ? 7.7 : null,
        moderateMinutes: Math.round(totalSec / 120),
        vigorousMinutes: Math.round(totalSec / 90),
        steps: activity.sport === 'running' || activity.sport === 'walking' ? Math.round((totalSec / 60) * 168) : null,
      }
    }
    const aiAnalysis = readStream<{ text: string; provider: string; model: string }>('ai_analysis')
    return { activity, laps, summary, series: series ?? [], zoneConfig, ftp: profile?.ftp ?? null, aiAnalysis }
  }
  @Get('calendar') async calendar(@Req() req: AuthedRequest, @Query() q: Record<string, string>) {
    const where = selection(q, uid(req))
    const [activities, plans] = await Promise.all([
      this.db.activity.findMany({ where, orderBy }),
      this.db.plannedWorkout.findMany({ where, orderBy: { day: 'asc' } }),
    ])
    const cyclingIds = activities.filter((a) => a.sport === 'cycling').map((a) => a.id)
    const peakMap = new Map<string, { maxSpeed: number | null; maxPower: number | null }>()
    if (cyclingIds.length) {
      const summaries = await this.db.activityStream.findMany({
        where: { activityId: { in: cyclingIds }, metric: 'summary' },
        select: { activityId: true, samples: true },
      })
      for (const row of summaries) {
        try {
          const parsed = JSON.parse(Buffer.from(row.samples).toString('utf8')) as {
            maxSpeed?: number | null
            maxPower?: number | null
          }
          peakMap.set(row.activityId, {
            maxSpeed: typeof parsed.maxSpeed === 'number' && parsed.maxSpeed > 0 ? parsed.maxSpeed : null,
            maxPower: typeof parsed.maxPower === 'number' && parsed.maxPower > 0 ? parsed.maxPower : null,
          })
        } catch {
          // ignore invalid JSON summary
        }
      }
    }
    return {
      activities: activities.map((a) => {
        const peak = peakMap.get(a.id)
        return peak ? { ...a, maxSpeed: peak.maxSpeed, maxPower: peak.maxPower } : a
      }),
      plans,
    }
  }
  @ApiBody({ schema: z.toJSONSchema(plan) as object })
  @Post('calendar/workouts')
  create(@Req() req: AuthedRequest, @Body() body: unknown) {
    return this.db.plannedWorkout.create({ data: { userId: uid(req), ...parse(plan, body) } })
  }
  @ApiBody({ schema: z.toJSONSchema(patch) as object })
  @Patch('calendar/workouts/:id')
  async edit(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown) {
    const update = await this.db.plannedWorkout.updateMany({
      where: { id, userId: uid(req) },
      data: parse(patch, body),
    })
    if (!update.count) throw new NotFoundException()
    return update
  }
  @Delete('calendar/workouts/:id') remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.db.plannedWorkout.deleteMany({ where: { id, userId: uid(req) } })
  }
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        day: { type: 'string', format: 'date' },
        title: { type: 'string' },
        minutes: { type: 'integer' },
        sport: { enum: [...sports] },
        km: { type: 'number' },
      },
    },
  })
  @Post('calendar/activities')
  manual(@Req() req: AuthedRequest, @Body() body: unknown) {
    const p = parse(
      plan.extend({
        day: daySchema.refine((d) => d <= today()),
        km: z.number().min(0).max(5000).optional(),
      }),
      body,
    )
    return this.db.activity.create({
      data: {
        userId: uid(req),
        externalId: crypto.randomUUID(),
        provider: 'manual',
        title: p.title,
        day: p.day,
        sport: p.sport,
        subtype: p.sport,
        seconds: p.minutes * 60,
        meters: p.km === undefined ? null : p.km * 1000,
        start: DateTime.fromISO(p.day + 'T12:00:00', { zone: 'Europe/Madrid' }).toJSDate(),
        localTime: '',
      },
    })
  }
  @Get('integrations/garmin/status') status(@Req() req: AuthedRequest) {
    return this.sync.status(uid(req))
  }
  @Get('integrations/garmin/logs') logs(@Req() req: AuthedRequest) {
    return this.sync.logs(uid(req))
  }
  @HttpCode(202) @Post('integrations/garmin/sync') run(@Req() req: AuthedRequest) {
    return this.sync.start('manual', uid(req))
  }
  @HttpCode(202) @Post('integrations/garmin/backfill') backfill(@Req() req: AuthedRequest) {
    return this.sync.start('backfill', uid(req))
  }
  @Get('integrations/strava/status') stravaStatus(@Req() req: AuthedRequest) {
    return this.sync.stravaStatus(uid(req))
  }
  @HttpCode(202) @Post('integrations/strava/sync') stravaSync(@Req() req: AuthedRequest) {
    return this.sync.startStrava('manual', uid(req))
  }
  @HttpCode(202) @Post('integrations/strava/backfill') stravaBackfill(@Req() req: AuthedRequest) {
    return this.sync.startStrava('backfill', uid(req))
  }
  @Get('integrations/strava/auth-url')
  async stravaAuthUrl(@Req() req: AuthedRequest, @Query('redirectUri') redirectUri?: string) {
    const id = uid(req)
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: id, provider: 'strava' } },
    })
    const creds = parseStravaCredentials(decryptSecret(integration?.apiKey))
    const { clientId, clientSecret } = creds.pending ?? creds
    if (!clientId || !clientSecret) throw new BadRequestException('Guarda primero tu Client ID y Client Secret de Strava')
    const web = new URL(env.WEB_URL)
    const endpoint = '/integrations/strava/callback'
    const apiCallback = web.protocol + '//' + req.get('host') + endpoint
    const proxyCallback = web.origin + '/api' + endpoint
    const callback = redirectUri ?? apiCallback
    if (callback !== apiCallback && callback !== proxyCallback)
      throw new BadRequestException('La URL de retorno de Strava no coincide con la API')
    const nonce = crypto.randomUUID()
    const saved = await this.db.integration.updateMany({
      where: { userId: id, provider: 'strava', apiKey: integration?.apiKey },
      data: { apiKey: encryptSecret(JSON.stringify({ ...creds, pending: {clientId, clientSecret, nonce} })) },
    })
    if (!saved.count) throw new BadRequestException('La conexión ha cambiado. Repite la autorización.')
    const payload = Buffer.from(JSON.stringify({ uid: id, nonce, exp: Date.now() + 10 * 60_000 })).toString('base64url')
    const sig = createHmac('sha256', env.SESSION_SECRET).update(payload).digest('base64url')
    const state = payload + '.' + sig
    const url =
      `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(clientId)}` +
      `&response_type=code&redirect_uri=${encodeURIComponent(callback)}` +
      `&approval_prompt=force&scope=read,activity:read_all&state=${encodeURIComponent(state)}`
    return { url }
  }
  @Get('integrations/strava/callback')
  async stravaCallback(
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('scope') scope?: string,
    @Query('state') state?: string,
    @Query('error') oauthError?: string,
  ) {
    const webRoot = new URL(env.WEB_URL).origin
    if (oauthError || !code) return res.redirect(webRoot + '/integrations?strava=error')
    if (typeof code !== 'string' || typeof state !== 'string' || (scope && typeof scope !== 'string'))
      return res.redirect(webRoot + '/integrations?strava=auth_error')
    const scopes = scope?.split(/[,\s]+/) ?? []
    if (scope && !scopes.some((s) => s === 'activity:read' || s === 'activity:read_all'))
      return res.redirect(webRoot + '/integrations?strava=missing_scope')
    const invalid = webRoot + '/integrations?strava=auth_error'
    const parts = state.split('.')
    if (parts.length !== 2) return res.redirect(invalid)
    const [payload, sig] = parts
    const expected = createHmac('sha256', env.SESSION_SECRET).update(payload).digest('base64url')
    if (Buffer.byteLength(sig) !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))
      return res.redirect(invalid)
    let parsed
    try {
      parsed = z.object({uid: z.string().min(1), nonce: z.string().uuid(), exp: z.number()})
        .parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')))
    } catch {
      return res.redirect(invalid)
    }
    if (parsed.exp <= Date.now()) return res.redirect(invalid)
    const id = parsed.uid
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: id, provider: 'strava' } },
    })
    const pending = parseStravaCredentials(decryptSecret(integration?.apiKey)).pending
    if (!pending || pending.nonce !== parsed.nonce) return res.redirect(invalid)
    const {clientId, clientSecret} = pending
    const r = await fetch(stravaOrigin + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    if (!r?.ok) return res.redirect(webRoot + '/integrations?strava=token_error')
    const result = z.object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1),
      scope: z.string().optional(),
    }).safeParse(await r.json().catch(() => null))
    if (!result.success) return res.redirect(webRoot + '/integrations?strava=token_error')
    const granted = result.data.scope?.split(/[,\s]+/) ?? scopes
    if (!granted.some((s) => s === 'activity:read' || s === 'activity:read_all'))
      return res.redirect(webRoot + '/integrations?strava=missing_scope')
    const credentials = JSON.stringify({
      accessToken: result.data.access_token,
      refreshToken: result.data.refresh_token,
      clientId,
      clientSecret,
    })
    const linked = await this.db.integration.updateMany({
      where: { userId: id, provider: 'strava', apiKey: integration?.apiKey },
      data: { apiKey: encryptSecret(credentials), lastSuccess: null },
    })
    if (!linked.count) return res.redirect(invalid)
    return res.redirect(webRoot + '/integrations?strava=ok')
  }
  @Patch('integrations/strava')
  async saveStrava(@Req() req: AuthedRequest, @Body() body: unknown) {
    const id = uid(req)
    const schema = z.object({
      accessToken: z.string().trim().min(6).max(512).optional(),
      clientId: z.string().trim().max(64).optional(),
      clientSecret: z.string().trim().max(128).optional(),
      refreshToken: z.string().trim().max(256).optional(),
    }).refine((d) => {
      if (!d.clientId && !d.clientSecret && !d.refreshToken) return !!d.accessToken
      return !!(d.clientId && d.clientSecret && /^\d+$/.test(d.clientId))
    })
    const creds = parse(schema, body)
    const key = { userId: id, provider: 'strava' }
    let raw = JSON.stringify(creds)
    const manual = !!(creds.accessToken || creds.refreshToken)
    if (!manual && creds.clientId && creds.clientSecret) {
      // Keep working tokens until the athlete grants access to the replacement.
      const current = await this.db.integration.findUnique({ where: { userId_provider: key } })
      const existing = parseStravaCredentials(decryptSecret(current?.apiKey))
      raw = JSON.stringify({ ...existing, pending: { clientId: creds.clientId, clientSecret: creds.clientSecret } })
    }
    const apiKey = encryptSecret(raw)
    await this.db.integration.upsert({
      where: { userId_provider: key },
      create: { ...key, apiKey },
      update: { apiKey, ...(manual ? {lastSuccess: null} : {}) },
    })
    return { ok: true }
  }
  @Post('integrations/import')
  async importFile(@Req() req: AuthedRequest, @Body() body: unknown) {
    const schema = z.object({
      filename: z.string().trim().min(1).max(200),
      contentBase64: z.string().min(4).max(25_000_000),
      source: z.enum(['xiaomi', 'apple', 'garmin', 'other']).default('xiaomi'),
    })
    const { filename, contentBase64, source } = parse(schema, body)
    const bytes = new Uint8Array(Buffer.from(contentBase64, 'base64'))
    const parsed = parseActivityFile(filename, bytes)
    if (!parsed.length) {
      throw new BadRequestException('No se encontraron actividades válidas (.fit, .gpx, .tcx o .zip).')
    }
    const id = uid(req)
    await this.db.$transaction(async (tx) => {
      for (const item of parsed) {
        const key = { userId: id, provider: source, externalId: item.row.externalId }
        const activity = await tx.activity.upsert({
          where: { userId_provider_externalId: key },
          create: { ...key, ...item.row },
          update: item.row,
        })
        if (item.laps.length) {
          await tx.activityLap.deleteMany({ where: { activityId: activity.id } })
          await tx.activityLap.createMany({
            data: item.laps.map((l) => ({ activityId: activity.id, lap: l.lap, metrics: l })),
          })
        }
        if (item.series.length) {
          await tx.activityStream.upsert({
            where: { activityId_metric: { activityId: activity.id, metric: 'series' } },
            create: { activityId: activity.id, metric: 'series', samples: Buffer.from(JSON.stringify(item.series)) },
            update: { samples: Buffer.from(JSON.stringify(item.series)) },
          })
        }
      }
    })
    return { ok: true, imported: parsed.length }
  }
  @Patch('integrations/device')
  async updateDevice(@Req() req: AuthedRequest, @Body() body: unknown) {
    const id = uid(req)
    const device = parse(deviceSetupSchema.or(z.object({
      provider: z.literal('strava'),
      apiKey: z.undefined().optional(),
      deviceModel: z.string().trim().max(80).optional(),
    })), body)
    if (device.provider === 'strava' && !device.apiKey) {
      const current = await this.db.integration.findUnique({
        where: { userId_provider: { userId: id, provider: 'strava' } },
      })
      if (!stravaConfigured(parseStravaCredentials(decryptSecret(current?.apiKey))))
        throw new BadRequestException('Autoriza tu cuenta de Strava antes de elegirla como dispositivo')
    }
    const encryptedKey = device.apiKey ? encryptSecret(device.apiKey) : undefined
    await this.db.$transaction(async (tx) => {
      await tx.userSettings.upsert({
        where: { userId: id },
        create: { userId: id, deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
        update: { deviceProvider: device.provider, deviceModel: device.deviceModel ?? null },
      })
      if (device.provider !== 'other') {
        const targetProvider = demo ? provider : device.provider
        await tx.integration.upsert({
          where: { userId_provider: { userId: id, provider: targetProvider } },
          create: {
            userId: id,
            provider: targetProvider,
            deviceModel: device.deviceModel ?? null,
            apiKey: encryptedKey ?? null,
          },
          update: {
            deviceModel: device.deviceModel ?? null,
            ...(encryptedKey ? { apiKey: encryptedKey } : {}),
          },
        })
      }
    })
    return { ok: true }
  }
}
@Module({
  imports: [ScheduleModule.forRoot(), ThrottlerModule.forRoot([{ ttl: 60000, limit: 600 }])],
  controllers: [Data, Auth, InsightsController, AiController],
  providers: [
    Db,
    Sync,
    AiService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: Guard },
  ],
})
class App {}
export async function createApp() {
  const app = await NestFactory.create(App, { logger: ['warn', 'error'] })
  app.enableCors({
    origin: new URL(env.WEB_URL).origin,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
  app.use(cookieParser(), helmet({ contentSecurityPolicy: false }))
  app.use((_req: unknown, res: import('express').Response, next: () => void) => {
    res.set('Cache-Control', 'private, no-store')
    next()
  })
  const spec = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Cumbre')
      .setVersion('1')
      .addServer('/api')
      .addServer('/')
      .addCookieAuth('cumbre_session')
      .build(),
  )
  for (const [path, item] of Object.entries(spec.paths)) {
    if (item.get && (/^\/dashboard\//.test(path) || path === '/activities' || path === '/calendar')) {
      item.get.parameters = [
        ...(item.get.parameters ?? []),
        ...['from', 'to', 'sport'].map((name) => ({
          name,
          in: 'query' as const,
          required: false,
          schema:
            name === 'sport'
              ? { type: 'string', enum: [...sports] }
              : { type: 'string', format: 'date' },
        })),
      ]
    }
  }
  SwaggerModule.setup('docs', app, spec)
  return app
}
