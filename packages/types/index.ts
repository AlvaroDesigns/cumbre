import { z } from 'zod'
export const sports = ['cycling', 'running', 'strength', 'swimming', 'walking', 'other'] as const
export const sport = z.enum(sports)
export type Sport = z.infer<typeof sport>
export const daySchema = z.iso.date().refine((d) => d >= '1900-01-01' && d < '2200-01-01')
export const filter = z
  .object({ from: daySchema, to: daySchema, sport: sport.optional() })
  .refine((f) => f.from <= f.to && span(f.from, f.to) <= 3660)
export const plan = z.object({
  title: z.string().trim().min(1).max(100),
  day: daySchema,
  sport,
  minutes: z.number().int().min(1).max(1440),
})
export const profile = z.object({
  age: z.number().int().positive().max(120),
  height: z.number().positive().max(280),
  weight: z.number().positive().max(500),
  ftp: z.number().int().positive().max(1500),
  ftpEstimated: z.boolean(),
})
export type Profile = z.infer<typeof profile>
export type Workout = z.infer<typeof plan> & { id: string; completed: boolean }
export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date())
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
}
export function span(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86400000 + 1
}
export function monday(day: string) {
  return shift(day, -((new Date(day).getUTCDay() + 6) % 7))
}
export interface Activity {
  id: string
  day: string
  localTime: string
  title: string
  sport: string
  subtype: string
  provider: string
  seconds: number | null
  meters: number | null
  elevation: number | null
  calories: number | null
  heartRate: number | null
  maxHR: number | null
  speed: number | null
  power: number | null
  load: number | null
  tss: number | null
}
export type Totals = {
  count: number
  days: number
  weekly: number | null
  meters: number | null
  seconds: number | null
  elevation: number | null
  calories: number | null
  load: number | null
}
export type Summary = {
  current: Totals
  previous: Totals
  recent: Activity[]
  daily: Record<string, number>
  buckets: ({ label: string } & Totals)[]
  sports: { sport: string; count: number; seconds: number | null }[]
  partial: boolean
  goals: { title: string; target: number; unit: string }[]
  events: { title: string; day: string }[]
}
export type Log = {
  started: string
  finished: string | null
  status: string
  count: number
  error: string | null
  kind: string
}
export const deviceProviders = ['garmin', 'strava', 'xiaomi', 'other'] as const
export type DeviceProvider = (typeof deviceProviders)[number]
export const deviceSetupSchema = z.object({
  provider: z.enum(deviceProviders),
  deviceModel: z.string().trim().max(80).optional(),
  apiKey: z.string().trim().max(512).optional(),
}).refine(
  (d) => d.provider === 'other' || (d.apiKey && d.apiKey.length >= 6),
  { message: 'Introduce la clave o token del dispositivo seleccionado' },
)
export type Status = {
  configured: boolean
  enabled: boolean
  interval: number
  since: string
  lastSuccess: string | null
  latest: Log | null
  demo: boolean
  deviceProvider?: DeviceProvider
  deviceModel?: string | null
}

export const muscles=['Pecho','Espalda','Hombros','Bíceps','Tríceps','Abdomen','Glúteos','Cuádriceps','Isquios','Gemelos'] as const
export type Muscle=typeof muscles[number]
export const exerciseEntry=z.object({name:z.string().trim().min(1).max(70),muscle:z.enum(muscles),sets:z.number().int().min(1).max(50),reps:z.number().int().min(1).max(1000),kg:z.number().min(0).max(1500)})
export const strengthInput=z.object({activityId:z.string().min(1).optional(),day:daySchema,minutes:z.number().int().min(1).max(1440),entries:z.array(exerciseEntry).min(1).max(60)})
export type Entry=z.infer<typeof exerciseEntry>
export const insightSchema=z.object({
 vo2:z.number().nullable(),aerobic:z.number().nullable(),anaerobic:z.number().nullable(),threshold:z.number().nullable(),
 zones:z.array(z.number().nullable()),splits:z.array(z.number().nullable()),
 sets:z.number().nullable(),reps:z.number().nullable(),exercises:z.array(z.object({category:z.string(),sub:z.string(),sets:z.number(),reps:z.number().nullable(),volume:z.number().nullable(),maxKg:z.number().nullable()}))
})
export type Insights=z.infer<typeof insightSchema>
export const zoneSchema=z.array(z.object({sport:z.string(),floors:z.array(z.number().nullable()),max:z.number().nullable(),threshold:z.number().nullable()}))
export type Zones=z.infer<typeof zoneSchema>
export const raceInput=z.object({title:z.string().trim().min(1).max(90),day:daySchema,sport:z.enum(['running','cycling','swimming','walking','other']),meters:z.number().min(1).max(5000000),targetSeconds:z.number().int().min(1).max(604800).nullable(),actualSeconds:z.number().int().min(1).max(604800).nullable(),priority:z.number().int().min(1).max(3)})
export const phases=['Base','Construcción','Intensidad','Competición','Recuperación'] as const
export const blockInput=z.object({name:z.enum(phases),fromDay:daySchema,toDay:daySchema}).refine(v=>v.fromDay<=v.toDay)
export type Race=z.infer<typeof raceInput>&{id:string}
export type Block=z.infer<typeof blockInput>&{id:string}
export const distances=[1000,5000,10000,21098,42195]
export type Oxygen={day:string;metric:string;value:number}
export type RecordTime={meters:number;seconds:number;day:string}
export type TrainingEffectPoint={day:string;aerobic:number|null;anaerobic:number|null;load:number|null;title:string;sport:string}
export type HealthSnapshot={day:string|null;restHR:number|null;hrv:number|null;sleepScore:number|null;sleepSeconds:number|null;bodyBattery:number|null;stress:number|null;recoveryHours?:number|null;readinessScore?:number|null}
export type Performance={
 oxygen:Oxygen[];zones:Zones; records:RecordTime[]; targetCtl:number|null;
 fitness:{day:string;ctl:number;atl:number;tss:number;balance:number}[];coverage:{known:number;total:number};
 zoneTimes:Record<string,(number|null)[]>;weekly:Workout[];races:Race[];blocks:Block[];
 trainingEffect:TrainingEffectPoint[];
 health:HealthSnapshot;
 profile:{weight:number;ftp:number;ftpEstimated:boolean}|null;
}
export type Lift={name:string;muscle:Muscle|null;sets:number;reps:number|null;volume:number|null;maxKg:number|null;rm:number|null}
export type SessionDetail={id:string;day:string;title:string;minutes:number|null;sets:number|null;reps:number|null;lifts:Lift[];entries:Entry[]}
export type StrengthData={sessions:SessionDetail[];next:Workout|null;weekly:{day:string;kg:number|null}[]}
