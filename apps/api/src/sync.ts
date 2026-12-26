import { directUrl } from '@cumbre/database/direct.cjs'
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  ConflictException,
  Logger,
} from '@nestjs/common'
import { Interval } from '@nestjs/schedule'
import { Client } from 'pg'
import { Garmin, GarminError, Strava, StravaError, type HrvSleepEntry, type ImportRow } from '@cumbre/garmin'
import { shift, today, type DeviceProvider, type Oxygen, type Zones } from '@cumbre/types'
import { demo, env, provider, userId, ready } from './config'
import { decryptSecret, encryptSecret } from './crypto'
import { Db } from './db'
import { examples } from './demo'
const since = env.GARMIN_SYNC_START_DATE,
  interval = env.GARMIN_SYNC_INTERVAL_MINUTES
const configured = demo || !!env.GARMIN_API_KEY
const enabled = configured && env.GARMIN_SYNC_ENABLED && !demo
@Injectable()
export class Sync {
  private client = new Garmin(env.GARMIN_API_KEY)
  private busy = false
  private next = 0
  constructor(@Inject(Db) private db: Db) {}
  logs(uid = userId, take = 20) {
    return this.db.syncLog.findMany({ where: { userId: uid }, take, orderBy: { started: 'desc' } })
  }
  async status(uid = userId) {
    const [settings, integration] = await Promise.all([
      this.db.userSettings.findUnique({ where: { userId: uid } }),
      this.db.integration.findFirst({ where: { userId: uid }, orderBy: { lastSuccess: 'desc' } }),
    ])
    const deviceProvider = (settings?.deviceProvider ?? 'garmin') as DeviceProvider
    const activeIntegration =
      (await this.db.integration.findUnique({ where: { userId_provider: { userId: uid, provider: demo ? provider : deviceProvider } } })) ??
      integration
    const hasKey = demo || !!env.GARMIN_API_KEY || !!activeIntegration?.apiKey
    const latest = await this.db.syncLog.findFirst({
      where: { userId: uid, kind: { not: { startsWith: 'strava' } } },
      orderBy: { started: 'desc' },
    })
    return {
      demo,
      configured: hasKey,
      enabled: hasKey && env.GARMIN_SYNC_ENABLED && !demo && (deviceProvider === 'garmin' || deviceProvider === 'strava'),
      since,
      interval,
      lastSuccess: activeIntegration?.lastSuccess ?? null,
      latest,
      deviceProvider,
      deviceModel: settings?.deviceModel ?? activeIntegration?.deviceModel ?? null,
    }
  }
  async stravaStatus(uid = userId) {
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'strava' } },
    })
    const latest = await this.db.syncLog.findFirst({
      where: { userId: uid, kind: { startsWith: 'strava' } },
      orderBy: { started: 'desc' },
    })
    return {
      configured: !!integration?.apiKey,
      since,
      lastSuccess: integration?.lastSuccess ?? null,
      latest,
    }
  }
  async startStrava(kind: 'manual' | 'backfill', uid = userId) {
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'strava' } },
    })
    const apiKey = decryptSecret(integration?.apiKey)
    if (!apiKey) throw new ServiceUnavailableException('Configura el token de Strava primero')
    if (this.busy) throw new ConflictException('Ya hay una sincronización en curso')
    this.busy = true
    const from =
      kind === 'backfill' || !integration?.lastSuccess
        ? since
        : [since, shift(integration.lastSuccess.toISOString().slice(0, 10), -3)].sort()[1]
    const log = await this.db.syncLog.create({ data: { kind: 'strava-' + kind, userId: uid, status: 'running' } })
    const execute = async () => {
      try {
        const strava = new Strava(apiKey)
        const rows = from > today() ? [] : await strava.activities(from, today())
        const refreshed = strava.credentials.refreshToken
          ? encryptSecret(JSON.stringify(strava.credentials))
          : undefined
        const stravaKey = { userId: uid, provider: 'strava' }
        await this.db.$transaction(
          async (tx) => {
            for (const row of rows) {
              await tx.activity.upsert({
                where: { userId_provider_externalId: { ...stravaKey, externalId: row.externalId } },
                create: { ...stravaKey, ...row },
                update: row,
              })
            }
            const lastSuccess = new Date()
            await tx.integration.upsert({
              where: { userId_provider: stravaKey },
              create: { ...stravaKey, since, lastSuccess, ...(refreshed ? { apiKey: refreshed } : {}) },
              update: { since, lastSuccess, ...(refreshed ? { apiKey: refreshed } : {}) },
            })
            await tx.syncLog.update({
              where: { id: log.id },
              data: { finished: lastSuccess, status: 'success', count: rows.length },
            })
          },
          { timeout: 120000 },
        )
      } catch (e) {
        await this.db.syncLog.update({
          where: { id: log.id },
          data: {
            finished: new Date(),
            status: 'error',
            error: e instanceof StravaError ? e.message : 'No se pudo completar la importación de Strava',
          },
        })
      } finally {
        this.busy = false
      }
    }
    void execute().catch(() => Logger.error('Error al registrar sincronización de Strava'))
    return log
  }
  onApplicationBootstrap() {
    if (ready && (enabled || demo)) void this.tick()
  }
  @Interval(60000)
  async tick() {
    if (!ready || (!enabled && !demo) || this.busy || Date.now() < this.next) return
    try {
      await this.start('auto')
    } catch {
      Logger.warn('No se pudo iniciar la sincronización')
    }
  }
  async syncSleep(uid = userId, days = 21) {
    const end = today()
    const start = shift(end, -days)
    let hrvSleep: HrvSleepEntry[] = []
    if (demo) {
      hrvSleep = Array.from({ length: days }, (_, i) => {
        const day = shift(end, -i)
        return {
          day,
          hrv: Math.round(42 + 8 * Math.sin(i / 4)),
          sleepSeconds: Math.round((7.4 + 1.1 * Math.sin(i / 3)) * 3600),
          sleepScore: Math.round(76 + 10 * Math.cos(i / 3)),
          phases: {
            deep: 92,
            light: 215,
            rem: 98,
            awake: 14,
            coach: {
              baselineMin: 470,
              needMin: 470,
              nextNeedMin: 520,
              nextFeedback: 'INCREASED',
              trainingFeedback: 'TODAYS_LOAD',
              hrvAdjustment: 'BALANCED',
              scoreFeedback: 'POSITIVE_LONG_AND_DEEP',
            },
          },
          bodyBattery: Math.round(68 + 18 * Math.sin(i / 3)),
          stress: Math.round(24 + 6 * Math.cos(i / 2)),
          restHR: Math.round(50 + 2 * Math.sin(i / 5)),
        }
      })
    } else {
      const integration = await this.db.integration.findUnique({
        where: { userId_provider: { userId: uid, provider: 'garmin' } },
      })
      const apiKey = decryptSecret(integration?.apiKey) || env.GARMIN_API_KEY
      if (!apiKey) return []
      try {
        hrvSleep = await new Garmin(apiKey).hrvAndSleep(start, end)
      } catch {
        return []
      }
    }
    const hrvRows = hrvSleep.filter((x) => x.hrv != null)
    if (hrvRows.length) {
      await this.db.heartRateVariability.deleteMany({
        where: { userId: uid, day: { in: hrvRows.map((x) => x.day) } },
      })
      await this.db.heartRateVariability.createMany({
        data: hrvRows.map((x) => ({ userId: uid, day: x.day, nightAverage: x.hrv })),
      })
    }
    const sleepRows = hrvSleep.filter((x) => x.sleepSeconds != null)
    if (sleepRows.length) {
      await this.db.sleepRecord.deleteMany({
        where: { userId: uid, day: { in: sleepRows.map((x) => x.day) } },
      })
      await this.db.sleepRecord.createMany({
        data: sleepRows.map((x) => ({
          userId: uid,
          day: x.day,
          seconds: x.sleepSeconds,
          score: x.sleepScore ?? null,
          phases: x.phases ?? undefined,
        })),
      })
    }
    const healthRows = hrvSleep.filter((x) => x.bodyBattery != null || x.stress != null || x.restHR != null)
    const metricRows = hrvSleep.flatMap((x) => {
      const items: { userId: string; source: string; metric: string; day: string; value: number }[] = []
      if (x.recoveryHours != null) {
        items.push({ userId: uid, source: provider, metric: 'recovery.hours', day: x.day, value: x.recoveryHours })
      }
      if (x.readinessScore != null) {
        items.push({ userId: uid, source: provider, metric: 'readiness.score', day: x.day, value: x.readinessScore })
      }
      return items
    })
                if (metricRows.length) {
                  await this.db.performanceMetric.deleteMany({
                    where: { userId: uid, source: provider, OR: metricRows.map(({ day, metric }) => ({ day, metric })) },
                  })
                  await this.db.performanceMetric.createMany({ data: metricRows })
                }
    if (healthRows.length) {
      await this.db.dailyHealth.deleteMany({
        where: { userId: uid, day: { in: healthRows.map((x) => x.day) } },
      })
      await this.db.dailyHealth.createMany({
        data: healthRows.map((x) => ({
          userId: uid,
          day: x.day,
          bodyBattery: x.bodyBattery ?? null,
          stress: x.stress ?? null,
          restHR: x.restHR ?? null,
        })),
      })
    }
    return hrvSleep
  }
  async fetchActivityDetails(externalId: string, uid = userId) {
    if (demo) return { summary: null, series: [], laps: [] }
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'garmin' } },
    })
    const apiKey = decryptSecret(integration?.apiKey) || env.GARMIN_API_KEY
    if (!apiKey) return { summary: null, series: [], laps: [] }
    try {
      const client = new Garmin(apiKey)
      return await client.activityDetails(externalId)
    } catch {
      return { summary: null, series: [], laps: [] }
    }
  }
  async fetchActivityLaps(externalId: string, uid = userId) {
    if (demo) return []
    const integration = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: 'garmin' } },
    })
    const apiKey = decryptSecret(integration?.apiKey) || env.GARMIN_API_KEY
    if (!apiKey) return []
    try {
      const client = new Garmin(apiKey)
      return await client.activitySplits(externalId)
    } catch {
      return []
    }
  }
  async start(kind: 'auto' | 'manual' | 'backfill', uid = userId) {
    const settings = await this.db.userSettings.findUnique({ where: { userId: uid } })
    const activeProvider = demo ? provider : settings?.deviceProvider ?? 'garmin'
    const integrationRow = await this.db.integration.findUnique({
      where: { userId_provider: { userId: uid, provider: activeProvider } },
    })
    const storedKey = decryptSecret(integrationRow?.apiKey)
    const apiKey = activeProvider === 'garmin' ? storedKey || env.GARMIN_API_KEY : storedKey
    if (!demo && activeProvider === 'xiaomi') {
      throw new ServiceUnavailableException(
        `Dispositivo ${settings?.deviceModel || 'Xiaomi'} vinculado. La importación automática directa desde Mi Fitness aún no está disponible.`,
      )
    }
    if (!demo && !apiKey) throw new ServiceUnavailableException('Falta configurar la clave del dispositivo en Integraciones')
    const client = activeProvider === 'garmin' && apiKey ? new Garmin(apiKey) : this.client
    if (this.busy) throw new ConflictException('Ya hay una sincronización en curso')
    this.busy = true
    const lock = new Client({
      connectionString: directUrl(env.DATABASE_URL),
      connectionTimeoutMillis: 15000,
      keepAlive: true,
    })
    let lost = false
    lock.on('error', () => {
      lost = true
    })
    const release = async () => {
      await lock.end().catch(() => {})
      this.busy = false
    }
    try {
      await lock.connect()
      if (!(await lock.query('SELECT pg_try_advisory_lock(426110) AS acquired')).rows[0].acquired)
        throw new ConflictException('Sincronización en curso')
      await this.db.syncLog.updateMany({
        where: { userId: uid, status: 'running' },
        data: { status: 'error', error: 'Proceso interrumpido', finished: new Date() },
      })
      const previous = await this.db.integration.findUnique({ where: { userId_provider: { userId: uid, provider: activeProvider } } })
      const latest = (await this.logs(uid, 1))[0]
      const complete = kind === 'backfill' || !previous?.lastSuccess || previous.since !== since || previous.insightsSince!==since || demo
      if (
        kind === 'auto' &&
        demo &&
        previous?.lastSuccess &&
        previous.since === since &&
        previous.lastSuccess.toISOString().slice(0, 10) === today()
      ) {
        await release()
        return
      }
      if (
        kind === 'auto' &&
        latest?.finished &&
        (!complete || latest.error || demo) &&
        latest.finished.getTime() + interval * 60000 > Date.now()
      ) {
        this.next = latest.finished.getTime() + interval * 60000
        await release()
        return
      }
      const from = complete
        ? since
        : [since, shift(previous.lastSuccess!.toISOString().slice(0, 10), -3)].sort()[1]
      const log = await this.db.syncLog.create({ data: { kind, userId: uid, status: 'running' } })
      const activeKey = { userId: uid, provider: activeProvider }
      const execute = async () => {
        try {
          let rows: ImportRow[] = []
          let oxygen: Oxygen[] = []
          let zones: Zones | undefined
          let hrvSleep: HrvSleepEntry[] = []
          const warnings: string[] = []
          let refreshedStravaKey: string | undefined
          if (from <= today()) {
            if (demo) {
              rows = examples(from, today())
              hrvSleep = Array.from({ length: 28 }, (_, i) => {
                const day = shift(today(), -i)
                return {
                  day,
                  hrv: Math.round(42 + 8 * Math.sin(i / 4)),
                  sleepSeconds: Math.round((7.4 + 1.1 * Math.sin(i / 3)) * 3600),
                  sleepScore: Math.round(76 + 10 * Math.cos(i / 3)),
                  phases: { deep: 92, light: 215, rem: 98, awake: 14 },
                  bodyBattery: Math.round(68 + 18 * Math.sin(i / 3)),
                  stress: Math.round(24 + 6 * Math.cos(i / 2)),
                  restHR: Math.round(50 + 2 * Math.sin(i / 5)),
                }
              })
            } else if (activeProvider === 'strava') {
              const strava = new Strava(apiKey)
              rows = await strava.activities(from, today())
              if (strava.credentials.refreshToken) {
                refreshedStravaKey = encryptSecret(JSON.stringify(strava.credentials))
              }
            } else {
              rows = await client.activities(from, today())
              try{ oxygen=await client.oxygen(from,today()) }catch{warnings.push('VO₂ máx.')}
              try{ zones=await client.zones() }catch{warnings.push('zonas cardíacas')}
              try{ hrvSleep=await client.hrvAndSleep(from,today()) }catch{warnings.push('sueño/HRV')}
            }
          }
          if(demo)oxygen=rows.flatMap(row=>row.insights?.vo2?[{day:row.day,value:row.insights.vo2,metric:row.sport==='cycling'?'cycling':'generic'}]:[])
          const extra={zones:zones?.length?zones:undefined,insightsSince:warnings.length?null:since,...(refreshedStravaKey?{apiKey:refreshedStravaKey}:{})}
          await this.db.$transaction(
            async (tx) => {
              for (const row of rows) {
                await tx.activity.upsert({
                  where: { userId_provider_externalId: { ...activeKey, externalId: row.externalId } },
                  create: { ...activeKey, ...row },
                  update: row,
                })
              }
              if(oxygen.length){
                const values=oxygen.map(o=>({userId:uid,source:activeProvider,metric:'vo2.'+o.metric,day:o.day,value:o.value}))
                await tx.performanceMetric.deleteMany({where:{userId:uid,source:activeProvider,OR:values.map(({day,metric})=>({day,metric}))}})
                await tx.performanceMetric.createMany({data:values})
              }
              if (hrvSleep.length) {
                const hrvRows = hrvSleep.filter((x) => x.hrv != null)
                if (hrvRows.length) {
                  await tx.heartRateVariability.deleteMany({
                    where: { userId: uid, day: { in: hrvRows.map((x) => x.day) } },
                  })
                  await tx.heartRateVariability.createMany({
                    data: hrvRows.map((x) => ({ userId: uid, day: x.day, nightAverage: x.hrv })),
                  })
                }
                const sleepRows = hrvSleep.filter((x) => x.sleepSeconds != null)
                if (sleepRows.length) {
                  await tx.sleepRecord.deleteMany({
                    where: { userId: uid, day: { in: sleepRows.map((x) => x.day) } },
                  })
                  await tx.sleepRecord.createMany({
                    data: sleepRows.map((x) => ({
                      userId: uid,
                      day: x.day,
                      seconds: x.sleepSeconds,
                      score: x.sleepScore ?? null,
                      phases: x.phases ?? undefined,
                    })),
                  })
                }
                const healthRows = hrvSleep.filter((x) => x.bodyBattery != null || x.stress != null || x.restHR != null)
    const metricRows = hrvSleep.flatMap((x) => {
      const items: { userId: string; source: string; metric: string; day: string; value: number }[] = []
      if (x.recoveryHours != null) {
        items.push({ userId: uid, source: provider, metric: 'recovery.hours', day: x.day, value: x.recoveryHours })
      }
      if (x.readinessScore != null) {
        items.push({ userId: uid, source: provider, metric: 'readiness.score', day: x.day, value: x.readinessScore })
      }
      return items
    })
                if (metricRows.length) {
                  await tx.performanceMetric.deleteMany({
                    where: { userId: uid, source: provider, OR: metricRows.map(({ day, metric }) => ({ day, metric })) },
                  })
                  await tx.performanceMetric.createMany({ data: metricRows })
                }
                if (healthRows.length) {
                  await tx.dailyHealth.deleteMany({
                    where: { userId: uid, day: { in: healthRows.map((x) => x.day) } },
                  })
                  await tx.dailyHealth.createMany({
                    data: healthRows.map((x) => ({
                      userId: uid,
                      day: x.day,
                      bodyBattery: x.bodyBattery ?? null,
                      stress: x.stress ?? null,
                      restHR: x.restHR ?? null,
                    })),
                  })
                }
              }
              if (lost) throw Error()
              const lastSuccess = new Date()
              await tx.integration.upsert({
                where: { userId_provider: activeKey },
                create: { ...activeKey, since, lastSuccess,...extra },
                update: { since, lastSuccess,...extra },
              })
              await tx.syncLog.update({
                where: { id: log.id },
                data: { finished: lastSuccess, status: 'success', count: rows.length,error:warnings.length?'Actualización parcial. Sin actualizar '+warnings.join(', '):null },
              })
            },
            { timeout: 120000 },
          )
        } catch (e) {
          await this.db.syncLog.update({
            where: { id: log.id },
            data: {
              finished: new Date(),
              status: 'error',
              error: e instanceof GarminError || e instanceof StravaError ? e.message : 'No se pudo completar la importación',
            },
          })
        } finally {
          this.next = Date.now() + interval * 60000
          await release()
        }
      }
      void execute().catch(() => Logger.error('Error al registrar sincronización'))
      return log
    } catch (e) {
      await release()
      throw e
    }
  }
}
