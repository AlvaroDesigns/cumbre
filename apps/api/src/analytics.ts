import {distances,insightSchema,monday,shift, type Insights,type Entry,type Lift,type Muscle,type SessionDetail,type StrengthData} from '@cumbre/types'
import type {Activity} from '@cumbre/database'

export function readInsights(item:Pick<Activity,'insights'>){
 return insightSchema.safeParse(item.insights).data
}
export function training(rows:Pick<Activity,'day'|'tss'>[],to:string){
 const observed=rows.filter(a=>a.tss!=null&&a.tss>=0&&a.day<=to)
 const daily=new Map<string,number>()
 for(const row of observed)daily.set(row.day,(daily.get(row.day)??0)+row.tss!)
 const result=[]
 let ctl=0,atl=0
 const first=[...daily.keys()].sort()[0]
 if(!first)return []
 for(let day=first;day<=to;day=shift(day,1)){
 const tss=daily.get(day)??0
 const balance=ctl-atl
 ctl+=(tss-ctl)/42
 atl+=(tss-atl)/7
 result.push({day,tss,ctl,atl,balance})
 }
 return result
}
export function performance(rows:Pick<Activity,'sport'|'day'|'title'|'tss'|'load'|'insights'>[],to:string){
 const best=new Map<number,{day:string;meters:number;seconds:number}>()
 const zoneTimes:Record<string,(number|null)[]>={}
 const trainingEffect:{day:string;aerobic:number|null;anaerobic:number|null;load:number|null;title:string;sport:string}[]=[]
 for(const a of rows){
 const data=readInsights(a)
 if(!data)continue
 if(data.aerobic!=null||data.anaerobic!=null||a.load!=null){
 trainingEffect.push({day:a.day,aerobic:data.aerobic,anaerobic:data.anaerobic,load:a.load,title:a.title,sport:a.sport})
 }
 if(a.sport==='running')data.splits.forEach((seconds,i)=>{
 const meters=distances[i]
 if(seconds&&seconds>0&&meters&&seconds<(best.get(meters)?.seconds??Infinity))best.set(meters,{meters,seconds,day:a.day})
 })
 const time=zoneTimes[a.sport]??=Array(5).fill(null)
 data.zones.forEach((seconds,i)=>{if(seconds!=null&&seconds>=0)time[i]=(time[i]??0)+seconds})
 }
 trainingEffect.sort((a,b)=>a.day.localeCompare(b.day))
 return {zoneTimes,records:[...best.values()].sort((a,b)=>a.meters-b.meters),fitness:training(rows,to),coverage:{known:rows.filter(r=>r.tss!=null&&r.tss>=0).length,total:rows.length},trainingEffect:trainingEffect.slice(-60)}
}

const groups:Record<string,[Muscle,string]>={
 BENCH_PRESS:['Pecho','Press de banca'],PUSH_UP:['Pecho','Flexiones'],CHEST_FLYE:['Pecho','Aperturas'],
 PULL_UP:['Espalda','Dominadas'],ROW:['Espalda','Remo'],PULL_DOWN:['Espalda','Jalón'],
 SHOULDER_PRESS:['Hombros','Press de hombros'],LATERAL_RAISE:['Hombros','Elevaciones laterales'],
 CURL:['Bíceps','Curl'],TRICEPS_EXTENSION:['Tríceps','Extensión de tríceps'],
 SQUAT:['Cuádriceps','Sentadilla'],LUNGE:['Cuádriceps','Zancadas'],LEG_EXTENSION:['Cuádriceps','Extensión de pierna'],
 DEADLIFT:['Isquios','Peso muerto'],LEG_CURL:['Isquios','Curl femoral'],CALF_RAISE:['Gemelos','Elevación de talones'],
 HIP_RAISE:['Glúteos','Elevación de cadera'],HIP_THRUST:['Glúteos','Empuje de cadera'],
 SIT_UP:['Abdomen','Abdominales'],CRUNCH:['Abdomen','Encogimientos'],PLANK:['Abdomen','Plancha'],CORE:['Abdomen','Core']
}
export function estimate(kg:number|null,reps:number|null){
 if(!kg||!reps||reps>10||reps<1)return null
 return reps===1?kg:kg*(1+reps/30)
}
export function fromGarmin(e:Insights['exercises'][number]):Lift{
 const group=groups[e.category]
 const name=group?.[1]??(e.category==='UNKNOWN'?'Sin clasificar':(e.sub||e.category).replaceAll('_',' ').toLowerCase())
 return {name,muscle:group?.[0]??null,sets:e.sets,reps:e.reps,volume:e.volume,maxKg:e.maxKg,rm:e.sets===1?estimate(e.maxKg,e.reps):null}
}
function manual(e:Entry):Lift{
 return {name:e.name,muscle:e.muscle,sets:e.sets,reps:e.sets*e.reps,volume:e.kg?e.kg*e.reps*e.sets:null,maxKg:e.kg||null,rm:estimate(e.kg,e.reps)}
}
type SavedSet={exercise:{name:string};muscle:string|null;kg:number;reps:number}
export function strengthSession(row:Pick<Activity,'id'|'title'|'day'|'seconds'|'insights'>&{strengthDetail:{sets:SavedSet[]}|null}):SessionDetail{
 const data=readInsights(row)
 const entries:Entry[]=[]
 for(const s of row.strengthDetail?.sets??[]){
 const name=s.exercise.name
 const existing=entries.find(e=>e.name===name&&e.kg===s.kg&&e.reps===s.reps&&e.muscle===s.muscle&&e.sets<50)
 if(existing)existing.sets++
 else entries.push({name,muscle:s.muscle as Muscle,sets:1,reps:s.reps,kg:s.kg})
 }
 const lifts=entries.length?entries.map(manual):data?.exercises.map(fromGarmin)??[]
 const sum=(key:'sets'|'reps')=>lifts.some(l=>l[key]!=null)?lifts.reduce((n,l)=>n+(l[key]??0),0):null
 return {id:row.id,title:row.title,day:row.day,minutes:row.seconds?Math.max(1,Math.round(row.seconds/60)):null,entries,lifts,sets:entries.length?sum('sets'):data?.sets??sum('sets'),reps:entries.length?sum('reps'):data?.reps??sum('reps')}
}
export function weeklyVolume(sessions:SessionDetail[],end:string):StrengthData['weekly']{
 return Array.from({length:8},(_,index)=>{
 const day=shift(monday(end),(index-7)*7)
 const volumes=sessions.filter(a=>monday(a.day)===day).flatMap(a=>a.lifts.flatMap(l=>l.volume??[]))
 return {day,kg:volumes.length?volumes.reduce((a,b)=>a+b,0):null}
 })
}

export type CompareMetric = {
 previous: number | null
 current: number | null
 unit: string
 deltaAbs: number | null
 deltaPct: number | null
 reason: string | null
}

export type PeriodTotals = {
 start: string
 end: string
 partial: boolean
 days: number
 sessions: number
 meters: number | null
 seconds: number | null
 elevation: number | null
}

export type PeriodComparison = {
 periods: { a: PeriodTotals; b: PeriodTotals }
 sport: string | null
 metrics: {
  sessions: CompareMetric
  meters: CompareMetric
  seconds: CompareMetric
  elevation: CompareMetric
 }
 coverage: {
  hasDataA: boolean
  hasDataB: boolean
  totalActivities: number
 }
 source: string
 lastSyncAt: string | null
 warnings: string[]
 link: string
}

type ComparableActivity = Pick<
 Activity,
 'id' | 'day' | 'sport' | 'provider' | 'externalId' | 'seconds' | 'meters' | 'elevation'
>

function computeDelta(prev: number | null, curr: number | null, unit: string): CompareMetric {
 if (prev == null || curr == null) {
  return {
   previous: prev,
   current: curr,
   unit,
   deltaAbs: null,
   deltaPct: null,
   reason: 'Sin datos suficientes en uno de los periodos',
  }
 }
 const deltaAbs = Number((curr - prev).toFixed(2))
 if (prev === 0) {
  return {
   previous: prev,
   current: curr,
   unit,
   deltaAbs,
   deltaPct: null,
   reason: 'El valor del periodo anterior es cero',
  }
 }
 return {
  previous: prev,
  current: curr,
  unit,
  deltaAbs,
  deltaPct: Number((((curr - prev) / prev) * 100).toFixed(1)),
  reason: null,
 }
}

function sumNullable(values: (number | null)[]) {
 const clean = values.filter((v): v is number => v != null && Number.isFinite(v))
 return clean.length ? clean.reduce((a, b) => a + b, 0) : null
}

function countDays(start: string, endExclusive: string) {
 return Math.max(0, Math.round((Date.parse(endExclusive) - Date.parse(start)) / 86400000))
}

export function defaultLastTwoFullWeeks(nowDay: string) {
 const thisMonday = monday(nowDay)
 const bStart = shift(thisMonday, -7)
 const bEnd = thisMonday
 const aStart = shift(thisMonday, -14)
 const aEnd = bStart
 return { a: { start: aStart, end: aEnd }, b: { start: bStart, end: bEnd } }
}

export function compareTrainingPeriods(
 rows: ComparableActivity[],
 options: {
  periodA: { start: string; end: string }
  periodB: { start: string; end: string }
  nowDay: string
  sport?: string | null
  lastSyncAt?: string | null
  source?: string
 },
): PeriodComparison {
 const seen = new Set<string>()
 const deduped: ComparableActivity[] = []
 for (const r of rows) {
  const key = r.provider && r.externalId ? `${r.provider}:${r.externalId}` : r.id
  if (seen.has(key)) continue
  seen.add(key)
  if (options.sport && r.sport !== options.sport) continue
  deduped.push(r)
 }

 const summarize = (p: { start: string; end: string }): PeriodTotals => {
  const items = deduped.filter((r) => r.day >= p.start && r.day < p.end)
  const partial = p.end > options.nowDay && p.start <= options.nowDay
  return {
   start: p.start,
   end: p.end,
   partial,
   days: countDays(p.start, p.end),
   sessions: items.length,
   meters: items.length ? sumNullable(items.map((i) => i.meters)) : null,
   seconds: items.length ? sumNullable(items.map((i) => i.seconds)) : null,
   elevation: items.length ? sumNullable(items.map((i) => i.elevation)) : null,
  }
 }

 const a = summarize(options.periodA)
 const b = summarize(options.periodB)
 const warnings: string[] = []
 if (a.partial || b.partial) {
  warnings.push('Uno de los periodos está incompleto (semana actual en curso).')
 }
 if (a.days !== b.days) {
  warnings.push(`Duración desigual de periodos (${a.days} días frente a ${b.days} días).`)
 }
 if (!options.lastSyncAt) {
  warnings.push('No hay fecha de última sincronización disponible.')
 }
 if (a.sessions === 0 && b.sessions === 0) {
  warnings.push('No hay actividades registradas en ninguno de los dos periodos.')
 }

 const sportParam = options.sport ? `?sport=${encodeURIComponent(options.sport)}` : ''
 return {
  periods: { a, b },
  sport: options.sport ?? null,
  metrics: {
   sessions: computeDelta(a.sessions, b.sessions, 'sessions'),
   meters: computeDelta(a.meters, b.meters, 'm'),
   seconds: computeDelta(a.seconds, b.seconds, 's'),
   elevation: computeDelta(a.elevation, b.elevation, 'm'),
  },
  coverage: {
   hasDataA: a.sessions > 0,
   hasDataB: b.sessions > 0,
   totalActivities: deduped.length,
  },
  source: options.source ?? 'garmin',
  lastSyncAt: options.lastSyncAt ?? null,
  warnings,
  link: `/activities${sportParam}`,
 }
}
