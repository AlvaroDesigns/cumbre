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
