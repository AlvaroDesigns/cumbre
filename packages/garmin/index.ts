export * from './strava'
export * from './import-file'
import { z } from 'zod'
import { unzipSync } from 'fflate'
import { Decoder, Stream } from '@garmin/fitsdk'
import { shift, type Sport, type Oxygen, type Insights, type Zones } from '@cumbre/types'
const stamp = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
const metric = z
  .number()
  .nullish()
  .transform((n) => n ?? null)
const activity = z.object({
  activityId: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
  activityName: z.string().nullish(),
  activityType: z.object({ typeKey: z.string() }).nullish(),
  startTimeGMT: stamp,
  startTimeLocal: stamp,
  duration: metric,
  distance: metric,
  elevationGain: metric,
  calories: metric,
  averageHR: metric,
  maxHR: metric,
  averageSpeed: metric,
  avgPower: metric,
  activityTrainingLoad: metric,
  trainingStressScore: metric,
 vO2MaxValue:metric,aerobicTrainingEffect:metric,trainingEffect:metric,anaerobicTrainingEffect:metric,lactateThresholdBpm:metric,
 hrTimeInZone_1:metric,hrTimeInZone_2:metric,hrTimeInZone_3:metric,hrTimeInZone_4:metric,hrTimeInZone_5:metric,
 fastestSplit_1000:metric,fastestSplit_5000:metric,fastestSplit_10000:metric,fastestSplit_21098:metric,fastestSplit_42195:metric,
 activeSets:metric,totalReps:metric,
 summarizedExerciseSets:z.array(z.object({category:z.string().nullish(),subCategory:z.string().nullish(),sets:metric,reps:metric,volume:metric,maxWeight:metric})).nullish(),
})
export function discipline(key: string): Sport {
  if (/cycling|biking|bicycle|bike/.test(key)) return 'cycling'
  if (/running|treadmill/.test(key)) return 'running'
  if (/strength/.test(key)) return 'strength'
  if (/swim/.test(key)) return 'swimming'
  if (/walk|hiking/.test(key)) return 'walking'
  return 'other'
}
export function normalize(a: z.output<typeof activity>) {
  const subtype = a.activityType?.typeKey ?? 'other'
  return {
    externalId: String(a.activityId),
    title: a.activityName?.trim() || subtype.replaceAll('_', ' '),
    sport: discipline(subtype),
    subtype,
    start: new Date(a.startTimeGMT.replace(' ', 'T') + 'Z'),
    day: a.startTimeLocal.slice(0, 10),
    localTime: a.startTimeLocal.slice(11),
    seconds: a.duration,
    meters: a.distance,
    elevation: a.elevationGain,
    calories: a.calories,
    heartRate: a.averageHR,
    maxHR: a.maxHR,
    speed: a.averageSpeed,
    power: a.avgPower,
    load: a.activityTrainingLoad,
    tss: a.trainingStressScore,
    insights:{
     vo2:a.vO2MaxValue,aerobic:a.aerobicTrainingEffect??a.trainingEffect??null,anaerobic:a.anaerobicTrainingEffect??null,threshold:a.lactateThresholdBpm,
     zones:[a.hrTimeInZone_1,a.hrTimeInZone_2,a.hrTimeInZone_3,a.hrTimeInZone_4,a.hrTimeInZone_5],
     splits:[a.fastestSplit_1000,a.fastestSplit_5000,a.fastestSplit_10000,a.fastestSplit_21098,a.fastestSplit_42195],
     sets:a.activeSets,reps:a.totalReps,
     exercises:(a.summarizedExerciseSets??[]).map(e=>({category:e.category??'UNKNOWN',sub:e.subCategory??'',sets:e.sets??0,reps:e.reps,volume:e.volume&&e.volume>0?e.volume/1000:null,maxKg:e.maxWeight&&e.maxWeight>0?e.maxWeight/1000:null}))
    } satisfies Insights,
  }
}
export type ImportRow = Omit<ReturnType<typeof normalize>,'insights'>&{insights?:Insights}
const oxygen=z.object({calendarDate:z.iso.date(),vo2MaxPreciseValue:metric,vo2MaxValue:metric}).nullish()
const maxMet=z.array(z.object({generic:oxygen,cycling:oxygen,rowing:oxygen}))
export function parseOxygen(body:unknown){
 const out:Oxygen[]=[]
 for(const row of maxMet.parse(body)) for(const key of ['generic','cycling','rowing'] as const){
 const data=row[key]
 if(!data)continue
 const value=[data.vo2MaxPreciseValue,data.vo2MaxValue].find(n=>n!=null&&n>0)
 if(value)out.push({day:data.calendarDate,metric:key,value})
 }
 return out
}
const zones=z.array(z.object({sport:z.string(),zone1Floor:metric,zone2Floor:metric,zone3Floor:metric,zone4Floor:metric,zone5Floor:metric,maxHeartRateUsed:metric,lactateThresholdHeartRateUsed:metric}))
export type SleepScoreFactor = {
  qualifier: string | null
  value: number | null
  optimalStart: number | null
  optimalEnd: number | null
}
export type SleepMetrics = {
  breathingVariation: string | null
  restlessMoments: number | null
  avgNightHR: number | null
  bodyBatteryChange: number | null
  avgSpO2: number | null
  minSpO2: number | null
  avgRespiration: number | null
}
export type SleepCoach = {
  baselineMin: number | null
  needMin: number | null
  nextNeedMin: number | null
  nextFeedback: string | null
  trainingFeedback: string | null
  hrvAdjustment: string | null
  scoreFeedback: string | null
  scoreQualifier?: string | null
  scoreInsight?: string | null
  sleepNeedFeedback?: string | null
  sleepNeedTrainingFeedback?: string | null
  sleepNeedHrvAdjustment?: string | null
  sleepHistoryAdjustment?: string | null
  activityAdjustment?: string | null
  nextSleepHistoryAdjustment?: string | null
  nextActivityAdjustment?: string | null
  scoreFactors?: Record<string, SleepScoreFactor> | null
  metrics?: SleepMetrics | null
}
export type HrvSleepEntry = {
  day: string
  hrv: number | null
  sleepSeconds: number | null
  sleepScore?: number | null
  phases?: { deep: number; light: number; rem: number; awake: number; coach?: SleepCoach } | null
  bodyBattery?: number | null
  stress?: number | null
  restHR?: number | null
  recoveryHours?: number | null
  readinessScore?: number | null
}
const hrvDailySchema = z.object({
  hrvSummaries: z
    .array(
      z.object({
        calendarDate: z.iso.date(),
        lastNightAvg: metric,
      }),
    )
    .optional(),
})
const hrvDetailSchema = z.object({
  hrvSummary: z.object({ lastNightAvg: metric }).optional(),
  sleepStartTimestampGMT: z.string().nullish(),
  sleepEndTimestampGMT: z.string().nullish(),
})
const scoreFactorSchema = z
  .object({
    qualifierKey: z.string().nullish(),
    value: metric,
    optimalStart: metric,
    optimalEnd: metric,
  })
  .optional()
const dailySleepSchema = z.object({
  sleepTimeSeconds: metric,
  deepSleepSeconds: metric,
  lightSleepSeconds: metric,
  remSleepSeconds: metric,
  awakeSleepSeconds: metric,
  sleepScoreFeedback: z.string().nullish(),
  sleepScoreInsight: z.string().nullish(),
  sleepScorePersonalizedInsight: z.string().nullish(),
  breathingDisruptionSeverity: z.string().nullish(),
  restlessMomentsCount: metric,
  avgHeartRate: metric,
  bodyBatteryChange: metric,
  averageSpO2Value: metric,
  lowestSpO2Value: metric,
  averageRespirationValue: metric,
  sleepScores: z
    .object({
      overall: z.object({ value: metric, qualifierKey: z.string().nullish() }).optional(),
      totalDuration: scoreFactorSchema,
      stress: scoreFactorSchema,
      awakeCount: scoreFactorSchema,
      remPercentage: scoreFactorSchema,
      restlessness: scoreFactorSchema,
      lightPercentage: scoreFactorSchema,
      deepPercentage: scoreFactorSchema,
    })
    .optional(),
  sleepNeed: z
    .object({
      baseline: metric,
      actual: metric,
      feedback: z.string().nullish(),
      trainingFeedback: z.string().nullish(),
      hrvAdjustment: z.string().nullish(),
      sleepHistoryAdjustment: z.string().nullish(),
      activityAdjustment: z.string().nullish(),
    })
    .nullish(),
  nextSleepNeed: z
    .object({
      actual: metric,
      feedback: z.string().nullish(),
      trainingFeedback: z.string().nullish(),
      hrvAdjustment: z.string().nullish(),
      sleepHistoryAdjustment: z.string().nullish(),
      activityAdjustment: z.string().nullish(),
    })
    .nullish(),
})
const dailySummarySchema = z.object({
  bodyBatteryMostRecentValue: metric,
  bodyBatteryHighestValue: metric,
  averageStressLevel: metric,
  restingHeartRate: metric,
})
export type GarminLap = {
  lap: number
  meters: number | null
  seconds: number | null
  speed: number | null
  heartRate: number | null
  maxHR: number | null
  elevation: number | null
  power: number | null
  cadence: number | null
  calories: number | null
}
export type ActivitySeriesPoint = {
  t: number
  meters: number | null
  hr: number | null
  speed: number | null
  elevation: number | null
  cadence: number | null
  power: number | null
  state?: number | null
}
export type ActivityExtendedSummary = {
  movingSeconds: number | null
  elapsedSeconds: number | null
  elevationLoss: number | null
  minElevation: number | null
  maxElevation: number | null
  maxSpeed: number | null
  avgMovingSpeed: number | null
  maxPower: number | null
  normalizedPower: number | null
  intensityFactor: number | null
  avgCadence: number | null
  maxCadence: number | null
  strideLength: number | null
  groundContactTime: number | null
  verticalOscillation: number | null
  verticalRatio: number | null
  moderateMinutes: number | null
  vigorousMinutes: number | null
  bmrCalories: number | null
  activeCalories: number | null
  waterMl: number | null
  bodyBatteryDiff: number | null
  trainingEffectLabel: string | null
  aerobicTrainingEffect?: number | null
  anaerobicTrainingEffect?: number | null
  runSeconds: number | null
  walkSeconds: number | null
  idleSeconds: number | null
  steps: number | null
}

export const origin = 'https://personal.connectapi.garmin.com'
export class GarminError extends Error {}
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
export class Garmin {
  private token = ''
  private expires = 0
  private blockedUntil = 0
  constructor(
    private readonly key: string,
    private readonly request = fetch,
    private readonly sleep = wait,
  ) {}
  private async send(path: string, tokenRequest = false): Promise<Response> {
    for (let i = 0; i < 5; i++) {
      if (this.blockedUntil > Date.now())
        throw new GarminError('Garmin ha limitado las peticiones. Vuelve a intentarlo más tarde.')
      const auth = tokenRequest ? 'ApiKey ' + this.key : 'Bearer ' + (await this.bearer())
      const response = await this.request(origin + path, {
        method: tokenRequest ? 'POST' : 'GET',
        headers: { Authorization: auth },
        redirect: 'error',
        signal: AbortSignal.timeout(25000),
      }).catch(() => null)
      if (response?.ok) return response
      await response?.body?.cancel()
      if (response?.status === 401 && !tokenRequest && i === 0) {
        this.token = ''
        continue
      }
      if (response && response.status !== 429 && response.status < 500)
        throw new GarminError('Garmin HTTP ' + response.status)
      const hint = response?.headers.get('Retry-After')
      const ms = hint
        ? Number.isFinite(Number(hint))
          ? Number(hint) * 1000
          : Date.parse(hint) - Date.now()
        : 0
      if (ms > 60000 || (i === 4 && ms > 0)) {
        this.blockedUntil = Date.now() + ms
        break
      }
      if (i < 4) await this.sleep(Math.max(ms || 0, 1000 * 2 ** i) + Math.random() * 200)
    }
    throw new GarminError('Garmin no disponible o límite de peticiones alcanzado')
  }
  private async bearer() {
    if (this.token && this.expires > Date.now() + 60000) return this.token
    const r = await this.send('/personalapitoken-service/personal-api/personal-api-key/token', true)
    const jwt = (await r.text()).trim()
    try {
      const exp = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).exp
      if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) throw Error()
      this.expires = exp * 1000
      this.token = jwt
      return jwt
    } catch {
      throw new GarminError('Token de Garmin no válido')
    }
  }
  async oxygen(from:string,to:string){
 const rows:Oxygen[]=[]
 for(let start=from;start<=to;){
 const end=shift(start,364)<to?shift(start,364):to
 await this.sleep(400)
 const response=await this.send('/metrics-service/metrics/maxmet/daily/'+start+'/'+end)
 rows.push(...parseOxygen(await response.json()))
 start=shift(end,1)
 }
 return rows
 }
  async hrvAndSleep(from: string, to: string): Promise<HrvSleepEntry[]> {
    const out = new Map<string, HrvSleepEntry>()
    for (let start = from; start <= to; ) {
      const end = shift(start, 60) < to ? shift(start, 60) : to
      await this.sleep(300)
      const res = await this.send('/hrv-service/hrv/daily/' + start + '/' + end).catch(() => null)
      if (res?.ok) {
        const parsed = hrvDailySchema.safeParse(await res.json().catch(() => ({})))
        for (const item of parsed.data?.hrvSummaries ?? []) {
          out.set(item.calendarDate, {
            day: item.calendarDate,
            hrv: item.lastNightAvg,
            sleepSeconds: null,
          })
        }
      }
      start = shift(end, 1)
    }
    const recentStart = shift(to, -20) > from ? shift(to, -20) : from
    for (let d = recentStart; d <= to; d = shift(d, 1)) {
      await this.sleep(150)
      const [hrvRes, sleepRes, summaryRes] = await Promise.all([
        this.send('/hrv-service/hrv/' + d).catch(() => null),
        this.send('/sleep-service/sleep/dailySleep?date=' + d).catch(() => null),
        this.send('/usersummary-service/usersummary/daily?calendarDate=' + d).catch(() => null),
      ])
      const parsed = hrvRes?.ok ? hrvDetailSchema.safeParse(await hrvRes.json().catch(() => ({}))) : null
      const sleepParsed = sleepRes?.ok ? dailySleepSchema.safeParse(await sleepRes.json().catch(() => ({}))) : null
      const sumParsed = summaryRes?.ok ? dailySummarySchema.safeParse(await summaryRes.json().catch(() => ({}))) : null
      const s = parsed?.success ? parsed.data.sleepStartTimestampGMT : null
      const e = parsed?.success ? parsed.data.sleepEndTimestampGMT : null
      let sleepSeconds: number | null = sleepParsed?.success ? sleepParsed.data.sleepTimeSeconds : null
      if (sleepSeconds == null && s && e) {
        const diff = Math.round((Date.parse(e + 'Z') - Date.parse(s + 'Z')) / 1000)
        if (diff > 1800 && diff < 86400) sleepSeconds = diff
      }
      const sp = sleepParsed?.success ? sleepParsed.data : null
      const hasPhases =
        sp && (sp.deepSleepSeconds != null || sp.lightSleepSeconds != null || sp.remSleepSeconds != null)
      const rawFactors = sp?.sleepScores
      const scoreFactors: Record<string, SleepScoreFactor> = {}
      if (rawFactors) {
        for (const key of [
          'totalDuration',
          'stress',
          'awakeCount',
          'remPercentage',
          'restlessness',
          'lightPercentage',
          'deepPercentage',
        ] as const) {
          const f = rawFactors[key]
          if (f && (f.qualifierKey != null || f.value != null)) {
            scoreFactors[key] = {
              qualifier: f.qualifierKey ?? null,
              value: f.value ?? null,
              optimalStart: f.optimalStart ?? null,
              optimalEnd: f.optimalEnd ?? null,
            }
          }
        }
      }
      const metrics: SleepMetrics | null =
        sp &&
        (sp.breathingDisruptionSeverity != null ||
          sp.restlessMomentsCount != null ||
          sp.avgHeartRate != null ||
          sp.bodyBatteryChange != null ||
          sp.averageSpO2Value != null ||
          sp.lowestSpO2Value != null ||
          sp.averageRespirationValue != null)
          ? {
              breathingVariation: sp.breathingDisruptionSeverity ?? null,
              restlessMoments: sp.restlessMomentsCount ?? null,
              avgNightHR: sp.avgHeartRate ?? null,
              bodyBatteryChange: sp.bodyBatteryChange ?? null,
              avgSpO2: sp.averageSpO2Value ?? null,
              minSpO2: sp.lowestSpO2Value ?? null,
              avgRespiration: sp.averageRespirationValue ?? null,
            }
          : null
      const coach: SleepCoach | undefined =
        sp && (sp.sleepNeed || sp.nextSleepNeed || sp.sleepScoreFeedback || sp.sleepScoreInsight || metrics || Object.keys(scoreFactors).length)
          ? {
              baselineMin: sp.sleepNeed?.baseline ?? null,
              needMin: sp.sleepNeed?.actual ?? null,
              nextNeedMin: sp.nextSleepNeed?.actual ?? null,
              nextFeedback: sp.nextSleepNeed?.feedback ?? null,
              trainingFeedback: sp.nextSleepNeed?.trainingFeedback ?? null,
              hrvAdjustment: sp.nextSleepNeed?.hrvAdjustment ?? null,
              scoreFeedback: sp.sleepScoreFeedback ?? null,
              scoreQualifier: sp.sleepScores?.overall?.qualifierKey ?? null,
              scoreInsight: sp.sleepScorePersonalizedInsight ?? sp.sleepScoreInsight ?? null,
              sleepNeedFeedback: sp.sleepNeed?.feedback ?? null,
              sleepNeedTrainingFeedback: sp.sleepNeed?.trainingFeedback ?? null,
              sleepNeedHrvAdjustment: sp.sleepNeed?.hrvAdjustment ?? null,
              sleepHistoryAdjustment: sp.sleepNeed?.sleepHistoryAdjustment ?? null,
              activityAdjustment: sp.sleepNeed?.activityAdjustment ?? null,
              nextSleepHistoryAdjustment: sp.nextSleepNeed?.sleepHistoryAdjustment ?? null,
              nextActivityAdjustment: sp.nextSleepNeed?.activityAdjustment ?? null,
              scoreFactors: Object.keys(scoreFactors).length ? scoreFactors : null,
              metrics,
            }
          : undefined
      const phases =
        hasPhases || coach
          ? {
              deep: Math.round((sp?.deepSleepSeconds ?? 0) / 60),
              light: Math.round((sp?.lightSleepSeconds ?? 0) / 60),
              rem: Math.round((sp?.remSleepSeconds ?? 0) / 60),
              awake: Math.round((sp?.awakeSleepSeconds ?? 0) / 60),
              ...(coach ? { coach } : {}),
            }
          : null
      const sleepScore = sp?.sleepScores?.overall?.value ?? null
      const sm = sumParsed?.success ? sumParsed.data : null
      const bodyBattery = sm ? (sm.bodyBatteryMostRecentValue ?? sm.bodyBatteryHighestValue) : null
      const stress = sm?.averageStressLevel ?? null
      const restHR = sm?.restingHeartRate ?? null
      const prev = out.get(d)
      const hrv = (parsed?.success ? parsed.data.hrvSummary?.lastNightAvg : null) ?? prev?.hrv ?? null
      let recoveryHours: number | null = null
      let readinessScore: number | null = null
      if (d === to || d === shift(to, -1)) {
        const readyRes = await this.send('/metrics-service/metrics/trainingreadiness/' + d).catch(() => null)
        if (readyRes?.ok) {
          const raw = (await readyRes.json().catch(() => null)) as unknown
          const list = (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(
            (r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'),
          )
          const sorted = [...list].sort((a, b) => {
            const ta = String(a.timestampLocal ?? a.timestamp ?? '')
            const tb = String(b.timestampLocal ?? b.timestamp ?? '')
            return tb.localeCompare(ta)
          })
          const latestReady = sorted.find((r) => r.recoveryTime != null || r.recoveryTimeMinutes != null) ?? sorted[0]
          if (latestReady) {
            const rt = Number(latestReady.recoveryTime ?? latestReady.recoveryTimeMinutes)
            if (Number.isFinite(rt) && rt >= 0) recoveryHours = Math.round(rt / 60)
            const sc = Number(latestReady.score)
            if (Number.isFinite(sc) && sc >= 0) readinessScore = Math.round(sc)
          }
        }
      }
      if (hrv != null || sleepSeconds != null || phases || bodyBattery != null || restHR != null || recoveryHours != null || readinessScore != null) {
        out.set(d, { day: d, hrv, sleepSeconds, sleepScore, phases, bodyBattery, stress, restHR, recoveryHours, readinessScore })
      }
    }
    return [...out.values()]
  }
 async zones():Promise<Zones>{
 await this.sleep(400)
 const response=await this.send('/biometric-service/heartRateZones/v2?generateDefaults=false')
 return zones.parse(await response.json()).map(z=>({sport:z.sport,floors:[z.zone1Floor,z.zone2Floor,z.zone3Floor,z.zone4Floor,z.zone5Floor],max:z.maxHeartRateUsed,threshold:z.lactateThresholdHeartRateUsed}))
 }
  private async decodeFit(externalId: string): Promise<{
    laps: GarminLap[]
    series: ActivitySeriesPoint[]
    runSeconds: number | null
    walkSeconds: number | null
    idleSeconds: number | null
  }> {
    if (!/^\d+$/.test(externalId)) return { laps: [], series: [], runSeconds: null, walkSeconds: null, idleSeconds: null }
    const response = await this.send('/download-service/files/activity/' + externalId).catch(() => null)
    if (!response?.ok) return { laps: [], series: [], runSeconds: null, walkSeconds: null, idleSeconds: null }
    const buf = new Uint8Array(await response.arrayBuffer())
    const files = unzipSync(buf)
    const fitKey = Object.keys(files).find((k) => k.toLowerCase().endsWith('.fit'))
    if (!fitKey) return { laps: [], series: [], runSeconds: null, walkSeconds: null, idleSeconds: null }
    const stream = Stream.fromByteArray(files[fitKey])
    const decoder = new Decoder(stream)
    const { messages } = decoder.read() as {
      messages: {
        lapMesgs?: Record<string, unknown>[]
        recordMesgs?: Record<string, unknown>[]
        sessionMesgs?: Record<string, unknown>[]
      }
    }
    const num = (obj: Record<string, unknown>, ...keys: string[]) => {
      for (const k of keys) {
        const v = obj[k]
        if (typeof v === 'number' && Number.isFinite(v)) return v
      }
      return null
    }
    const sport = String(messages.sessionMesgs?.[0]?.sport ?? messages.lapMesgs?.[0]?.sport ?? '').toLowerCase()
    const isRun = sport === 'running'
    const laps: GarminLap[] = (messages.lapMesgs ?? []).map((l, i) => {
      const rawCad = num(l, 'avgRunningCadence', 'avgCadence')
      const fracCad = num(l, 'avgFractionalCadence') ?? 0
      const cadence = rawCad != null ? (isRun ? Math.round((rawCad + fracCad) * 2) : Math.round(rawCad)) : null
      return {
        lap: i + 1,
        meters: num(l, 'totalDistance'),
        seconds: num(l, 'totalTimerTime', 'totalElapsedTime'),
        speed: num(l, 'enhancedAvgSpeed', 'avgSpeed'),
        heartRate: num(l, 'avgHeartRate'),
        maxHR: num(l, 'maxHeartRate'),
        elevation: num(l, 'totalAscent'),
        power: num(l, 'avgPower'),
        cadence,
        calories: num(l, 'totalCalories'),
      }
    })
    const records = messages.recordMesgs ?? []
    const t0 = records[0]?.timestamp instanceof Date ? records[0].timestamp.getTime() : 0
    let runSeconds = 0,
      walkSeconds = 0,
      idleSeconds = 0
    const rawSeries: ActivitySeriesPoint[] = records.map((r, i) => {
      const ts = r.timestamp instanceof Date ? r.timestamp.getTime() : t0 + i * 1000
      const t = Math.max(0, Math.round((ts - t0) / 1000))
      const speed = num(r, 'enhancedSpeed', 'speed')
      const rawCad = num(r, 'cadence')
      const fracCad = num(r, 'fractionalCadence') ?? 0
      const cadence = rawCad != null ? (isRun ? Math.round((rawCad + fracCad) * 2) : Math.round(rawCad)) : null
      let state: number | null = null
      if (isRun && speed != null) {
        if (speed < 0.8) {
          state = 0
          idleSeconds++
        } else if (speed < 2.0) {
          state = 1
          walkSeconds++
        } else {
          state = 2
          runSeconds++
        }
      }
      return {
        t,
        meters: num(r, 'distance'),
        hr: num(r, 'heartRate'),
        speed,
        elevation: num(r, 'enhancedAltitude', 'altitude'),
        cadence,
        power: num(r, 'power'),
        state,
      }
    })
    const maxPoints = 220
    const step = rawSeries.length > maxPoints ? rawSeries.length / maxPoints : 1
    const series: ActivitySeriesPoint[] =
      step <= 1
        ? rawSeries
        : Array.from({ length: maxPoints }, (_, i) => rawSeries[Math.min(rawSeries.length - 1, Math.floor(i * step))])
    return {
      laps,
      series,
      runSeconds: isRun && records.length ? runSeconds : null,
      walkSeconds: isRun && records.length ? walkSeconds : null,
      idleSeconds: isRun && records.length ? idleSeconds : null,
    }
  }
  async activitySplits(externalId: string): Promise<GarminLap[]> {
    const fit = await this.decodeFit(externalId)
    return fit.laps
  }
  async activityDetails(externalId: string): Promise<{
    summary: ActivityExtendedSummary | null
    series: ActivitySeriesPoint[]
    laps: GarminLap[]
  }> {
    if (!/^\d+$/.test(externalId)) return { summary: null, series: [], laps: [] }
    const [summaryRes, fit] = await Promise.all([
      this.send('/activity-service/activity/' + externalId).catch(() => null),
      this.decodeFit(externalId),
    ])
    const root = summaryRes ? ((await summaryRes.json().catch(() => ({}))) as Record<string, unknown>) : {}
    const s = (root.summaryDTO as Record<string, unknown> | undefined) ?? {}
    const numOrNull = (k: string) => (typeof s[k] === 'number' && Number.isFinite(s[k]) ? (s[k] as number) : null)
    const strOrNull = (k: string) => (typeof s[k] === 'string' && s[k] ? (s[k] as string) : null)
    const totalCal = numOrNull('calories')
    const bmrCal = numOrNull('bmrCalories')
    const summary: ActivityExtendedSummary | null = Object.keys(s).length
      ? {
          movingSeconds: numOrNull('movingDuration'),
          elapsedSeconds: numOrNull('elapsedDuration'),
          elevationLoss: numOrNull('elevationLoss'),
          minElevation: numOrNull('minElevation'),
          maxElevation: numOrNull('maxElevation'),
          maxSpeed: numOrNull('maxSpeed'),
          avgMovingSpeed: numOrNull('averageMovingSpeed'),
          maxPower: numOrNull('maxPower'),
          normalizedPower: numOrNull('normalizedPower'),
          intensityFactor: numOrNull('intensityFactor'),
          avgCadence: numOrNull('averageRunCadence') ?? numOrNull('averageBikeCadence') ?? numOrNull('averageBikingCadenceInRevPerMinute'),
          maxCadence: numOrNull('maxRunCadence') ?? numOrNull('maxBikeCadence') ?? numOrNull('maxBikingCadenceInRevPerMinute'),
          strideLength: numOrNull('strideLength'),
          groundContactTime: numOrNull('groundContactTime'),
          verticalOscillation: numOrNull('verticalOscillation'),
          verticalRatio: numOrNull('verticalRatio'),
          moderateMinutes: numOrNull('moderateIntensityMinutes'),
          vigorousMinutes: numOrNull('vigorousIntensityMinutes'),
          bmrCalories: bmrCal,
          activeCalories: totalCal != null && bmrCal != null ? Math.max(0, Math.round(totalCal - bmrCal)) : null,
          waterMl: numOrNull('waterEstimated'),
          bodyBatteryDiff: numOrNull('differenceBodyBattery'),
          trainingEffectLabel: strOrNull('trainingEffectLabel'),
          aerobicTrainingEffect: numOrNull('trainingEffect') ?? numOrNull('aerobicTrainingEffect'),
          anaerobicTrainingEffect: numOrNull('anaerobicTrainingEffect'),
          runSeconds: numOrNull('runTime') ?? numOrNull('runningTime') ?? fit.runSeconds,
          walkSeconds: numOrNull('walkTime') ?? numOrNull('walkingTime') ?? fit.walkSeconds,
          idleSeconds: numOrNull('standTime') ?? numOrNull('idleTime') ?? fit.idleSeconds,
          steps: numOrNull('steps'),
        }
      : null
    return { summary, series: fit.series, laps: fit.laps }
  }
  async activities(from: string, to: string) {
    const rows = new Map<string, ImportRow>()
    for (let start = 0; ;) {
      const query = new URLSearchParams({
        startDate: from,
        endDate: to,
        start: String(start),
        limit: '99',
        sortOrder: 'asc',
        excludeChildren: 'true',
      })
      const r = await this.send('/activitylist-service/activities/search/activities?' + query)
      const page = z.array(activity).safeParse(await r.json())
      if (!page.success) throw new GarminError('Formato de actividad inesperado')
      if (!page.data.length) return [...rows.values()]
      const before = rows.size
      for (const a of page.data) {
        const row = normalize(a)
        rows.set(row.externalId, row)
      }
      if (rows.size === before) throw new GarminError('Página repetida por Garmin')
      start += page.data.length
      await this.sleep(400)
    }
  }
}
