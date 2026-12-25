import {BadRequestException,Body,Controller,Delete,Get,Inject,NotFoundException,Param,Patch,Post,Query,Req} from '@nestjs/common'
import {ApiBody,ApiCookieAuth,ApiQuery} from '@nestjs/swagger'
import {DateTime} from 'luxon'
import {z} from 'zod'
import {blockInput,daySchema,monday,raceInput,shift,strengthInput,today,zoneSchema} from '@cumbre/types'
import {Db} from './db'
import {Sync} from './sync'
import {type AuthedRequest} from './auth'
import {provider,userId} from './config'
import {performance,strengthSession,weeklyVolume} from './analytics'
const uid=(req?:AuthedRequest)=>req?.userId??userId
function validate<T>(schema:z.ZodType<T>,value:unknown){
 const result=schema.safeParse(value)
 if(!result.success)throw new BadRequestException('Comprueba fechas, cantidades y campos obligatorios')
 return result.data
}
const input=(schema:z.ZodType)=>ApiBody({schema:z.toJSONSchema(schema) as object})
const target=z.object({targetCtl:z.number().positive().max(500).nullable()})
const sleepInput=z.object({
 day:daySchema,
 hours:z.number().min(0.5).max(20),
 score:z.number().int().min(1).max(100).nullable().optional(),
 phases:z.object({
  deep:z.number().int().min(0).max(1200).optional(),
  light:z.number().int().min(0).max(1200).optional(),
  rem:z.number().int().min(0).max(1200).optional(),
  awake:z.number().int().min(0).max(1200).optional(),
 }).optional(),
})
@ApiCookieAuth()
@Controller()
export class InsightsController{
 constructor(@Inject(Db)private db:Db,@Inject(Sync)private sync:Sync){}
 @Get('performance/summary')
 async overview(@Req() req?:AuthedRequest){
 const id=uid(req)
 const end=today(),week=monday(end)
 const [rows,readings,integration,settings,weekly,races,blocks,profile,dailyHealth,sleep,hrv,recoveryMetric,readinessMetric]=await Promise.all([
 this.db.activity.findMany({where:{userId:id,day:{lte:end}},select:{day:true,sport:true,title:true,tss:true,load:true,insights:true}}),
 this.db.performanceMetric.findMany({where:{userId:id,source:provider,metric:{startsWith:'vo2.'}},orderBy:{day:'asc'},select:{day:true,value:true,metric:true}}),
 this.db.integration.findUnique({where:{userId_provider:{userId:id,provider}}}),
 this.db.userSettings.findUnique({where:{userId:id}}),
 this.db.plannedWorkout.findMany({where:{userId:id,day:{gte:week,lte:shift(week,6)}},orderBy:{day:'asc'}}),
 this.db.competition.findMany({where:{userId:id},orderBy:[{day:'asc'},{priority:'asc'}]}),
 this.db.trainingPlan.findMany({where:{userId:id,fromDay:{not:null},toDay:{not:null}},orderBy:{fromDay:'asc'}}),
 this.db.athleteProfile.findUnique({where:{userId:id},select:{weight:true,ftp:true,ftpEstimated:true}}),
 this.db.dailyHealth.findFirst({where:{userId:id,day:{lte:end}},orderBy:{day:'desc'}}),
 this.db.sleepRecord.findFirst({where:{userId:id,day:{lte:end}},orderBy:{day:'desc'}}),
 this.db.heartRateVariability.findFirst({where:{userId:id,day:{lte:end}},orderBy:{day:'desc'}}),
 this.db.performanceMetric.findFirst({where:{userId:id,source:provider,metric:'recovery.hours',day:{lte:end}},orderBy:{day:'desc'},select:{value:true,day:true}}),
 this.db.performanceMetric.findFirst({where:{userId:id,source:provider,metric:'readiness.score',day:{lte:end}},orderBy:{day:'desc'},select:{value:true,day:true}})
 ])
 const oxygen=readings.map(o=>({...o,metric:o.metric.slice(4)}))
 const healthDay=[dailyHealth?.day,sleep?.day,hrv?.day,recoveryMetric?.day].filter((d):d is string=>Boolean(d)).sort().at(-1)??null
 return {
  ...performance(rows,end),
  oxygen,
  zones:zoneSchema.safeParse(integration?.zones).data??[],
  targetCtl:settings?.targetCtl??null,
  weekly,
  races,
  blocks,
  profile:profile??null,
  health:{
   day:healthDay,
   restHR:dailyHealth?.restHR??null,
   hrv:hrv?.nightAverage??null,
   sleepScore:sleep?.score??null,
   sleepSeconds:sleep?.seconds??null,
   bodyBattery:dailyHealth?.bodyBattery??null,
   stress:dailyHealth?.stress??null,
   recoveryHours:recoveryMetric?.value??null,
   readinessScore:readinessMetric?.value??null
  }
 }
 }
 @Get('performance/fitness')async fitness(@Req() req?:AuthedRequest){return (await this.overview(req)).fitness}
 @Get('performance/load')async load(@Req() req?:AuthedRequest){return (await this.fitness(req)).map(({day,tss})=>({day,tss}))}
 @Get('running/records')async records(@Req() req?:AuthedRequest){return (await this.overview(req)).records}
 @input(target) @Patch('performance/target')async saveTarget(@Req() req:AuthedRequest,@Body() body:unknown){
 const data=validate(target,body)
 const id=uid(req)
 return this.db.userSettings.upsert({where:{userId:id},create:{userId:id,...data},update:data})
 }
 @Get('goals')list(@Req() req:AuthedRequest){return this.db.competition.findMany({where:{userId:uid(req)},orderBy:{day:'asc'}})}
 @input(raceInput) @Post('goals')async create(@Req() req:AuthedRequest,@Body() body:unknown){
 return this.db.competition.create({data:{...validate(raceInput,body),userId:uid(req)}})
 }
 @input(raceInput.partial()) @Patch('goals/:id')async update(@Req() req:AuthedRequest,@Param('id') id:string,@Body() body:unknown){
 const result=await this.db.competition.updateMany({where:{id,userId:uid(req)},data:validate(raceInput.partial(),body)})
 if(!result.count)throw new NotFoundException()
 return result
 }
 @Delete('goals/:id')remove(@Req() req:AuthedRequest,@Param('id') id:string){return this.db.competition.deleteMany({where:{id,userId:uid(req)}})}
 @input(blockInput) @Post('season/blocks')async createBlock(@Req() req:AuthedRequest,@Body() body:unknown){
 return this.db.trainingPlan.create({data:{userId:uid(req),...validate(blockInput,body)}})
 }
 @Delete('season/blocks/:id')removeBlock(@Req() req:AuthedRequest,@Param('id') id:string){
 return this.db.trainingPlan.deleteMany({where:{id,userId:uid(req),fromDay:{not:null}}})
 }
 @ApiQuery({name:'to',required:false})
 @Get('strength/summary')async strength(@Req() req?:AuthedRequest,@Query('to') until?:string){
 const id=uid(req)
 const end=validate(daySchema,until??today())
 const rows=await this.db.activity.findMany({where:{userId:id,sport:'strength',day:{gte:shift(monday(end),-49),lte:end}},orderBy:[{day:'desc'},{localTime:'desc'}],include:{strengthDetail:{include:{sets:{include:{exercise:true},orderBy:{id:'asc'}}}}}})
 const sessions=rows.map(strengthSession)
 const next=await this.db.plannedWorkout.findFirst({where:{userId:id,sport:'strength',day:{gte:today()},completed:false},orderBy:{day:'asc'}})
 return {sessions,weekly:weeklyVolume(sessions,end),next}
 }
 @Get('strength/muscles')async muscles(@Req() req?:AuthedRequest){
 const {sessions}=await this.strength(req)
 const totals:Record<string,number>={}
 for(const s of sessions.filter(a=>a.day>=shift(today(),-27)))for(const l of s.lifts)if(l.muscle)totals[l.muscle]=(totals[l.muscle]??0)+l.sets
 return totals
 }
 @Get('sleep/summary')async sleepSummary(@Req() req?:AuthedRequest){
 const id=uid(req),end=today(),from=shift(end,-120)
 const activities=await this.db.activity.findMany({where:{userId:id,day:{gte:from,lte:end}},select:{day:true,sport:true,seconds:true,meters:true,heartRate:true,speed:true,power:true,tss:true,load:true}})
 let [sleeps,hrvs,health]=await Promise.all([
  this.db.sleepRecord.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
  this.db.heartRateVariability.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
  this.db.dailyHealth.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
 ])
 if(!sleeps.length||sleeps.every(s=>!s.phases)||!health.length){
  await this.sync.syncSleep(id,21)
  ;[sleeps,hrvs,health]=await Promise.all([
   this.db.sleepRecord.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
   this.db.heartRateVariability.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
   this.db.dailyHealth.findMany({where:{userId:id,day:{gte:from,lte:end}},orderBy:{day:'asc'}}),
  ])
 }
 const hrvMap=new Map(hrvs.map(h=>[h.day,h.nightAverage]))
 const healthMap=new Map(health.map(h=>[h.day,h]))
 const nights=sleeps.map(s=>{
  const dh=healthMap.get(s.day)
  return {day:s.day,hours:s.seconds!=null?Number((s.seconds/3600).toFixed(2)):null,score:s.score,phases:s.phases as {deep?:number;light?:number;rem?:number;awake?:number;coach?:unknown}|null,hrv:hrvMap.get(s.day)??null,bodyBattery:dh?.bodyBattery??null,stress:dh?.stress??null,restHR:dh?.restHR??null}
 })
 const ranges=[
  {label:'< 7 h',min:0,max:7},
  {label:'7–8 h',min:7,max:8},
  {label:'8–9 h',min:8,max:9},
  {label:'9+ h',min:9,max:24}
 ]
 const buckets=ranges.map(r=>{
  const matched=nights.filter(n=>n.hours!=null&&n.hours>=r.min&&n.hours<r.max)
  const daySet=new Set(matched.map(n=>n.day))
  const acts=activities.filter(a=>daySet.has(a.day))
  const avg=(vals:(number|null)[])=>{
   const clean=vals.filter((v):v is number=>v!=null)
   return clean.length?clean.reduce((a,b)=>a+b,0)/clean.length:null
  }
  return {
   label:r.label,
   nights:matched.length,
   sessions:acts.length,
   avgHrv:avg(matched.map(n=>n.hrv)),
   avgTss:avg(acts.map(a=>a.tss)),
   avgLoad:avg(acts.map(a=>a.load)),
   avgHr:avg(acts.map(a=>a.heartRate)),
   avgSpeed:avg(acts.filter(a=>a.sport==='running').map(a=>a.speed)),
   avgPower:avg(acts.map(a=>a.power))
  }
 })
 return {nights,hrvs:hrvs.map(h=>({day:h.day,hrv:h.nightAverage})),health:health.map(h=>({day:h.day,bodyBattery:h.bodyBattery,stress:h.stress,restHR:h.restHR})),buckets}
 }
 @input(sleepInput) @Post('sleep')async saveSleep(@Req() req:AuthedRequest,@Body() body:unknown){
 const id=uid(req),data=validate(sleepInput,body)
 await this.db.sleepRecord.deleteMany({where:{userId:id,day:data.day}})
 const row=await this.db.sleepRecord.create({data:{userId:id,day:data.day,seconds:Math.round(data.hours*3600),score:data.score??null,phases:data.phases??undefined}})
 return {ok:true,id:row.id}
 }
 @Post('sleep/sync')async syncSleep(@Req() req:AuthedRequest){
 const rows=await this.sync.syncSleep(uid(req),21)
 return {ok:true,count:rows.length}
 }
 @input(strengthInput) @Post('strength/workouts')async save(@Req() req:AuthedRequest,@Body() body:unknown){
 const id=uid(req)
 const {activityId,day,minutes,entries}=validate(strengthInput,body)
 if(day>today()||entries.reduce((n,e)=>n+e.sets,0)>300)throw new BadRequestException('Revisa la fecha y el número de series')
 return this.db.$transaction(async tx=>{
 const activity=activityId?await tx.activity.findFirst({where:{id:activityId,userId:id,sport:'strength',day}}):await tx.activity.create({data:{userId:id,day,title:'Fuerza · '+entries[0].name,provider:'manual',externalId:crypto.randomUUID(),sport:'strength',subtype:'strength',seconds:minutes*60,localTime:'',start:DateTime.fromISO(day+'T12:00:00',{zone:'Europe/Madrid'}).toJSDate()}})
 if(!activity)throw new NotFoundException()
 const workout=await tx.strengthWorkout.upsert({where:{activityId:activity.id},create:{userId:id,day,activityId:activity.id},update:{day}})
 await tx.exerciseSet.deleteMany({where:{workoutId:workout.id}})
 const exercises=entries.map(e=>({id:crypto.randomUUID(),name:e.name}))
 await tx.exercise.createMany({data:exercises})
 await tx.exerciseSet.createMany({data:entries.flatMap((e,i)=>Array.from({length:e.sets},()=>({workoutId:workout.id,exerciseId:exercises[i].id,muscle:e.muscle,kg:e.kg,reps:e.reps})))})
 return {id:activity.id}
 })
 }
}
