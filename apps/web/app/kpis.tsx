import {useState} from 'react'
import {Bar,BarChart,CartesianGrid,Line,LineChart,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {Bike,Wind,HeartPulse,ChartSpline,Trophy,Gauge,Scale,Flame,Target,Zap,Activity,Moon,Clock} from 'lucide-react'
import {Button} from '@cumbre/ui'
import {distances,shift,today, type Performance} from '@cumbre/types'
import {useMutation,useQueryClient} from '@tanstack/react-query'
import {Pending,useData,num,date,api,meta,Select,duration,Modal} from './shared'
export const cyan='#64e5ff',violet='#b3a0ff',pink='#ff9aac',lime='#c3ef89'
const names:Record<string,string>={generic:'General',cycling:'Ciclismo',rowing:'Remo'}
const colors:Record<string,string>={generic:violet,cycling:cyan,rowing:lime}
export const tooltip={background:'#11213b',border:'1px solid #ffffff25',borderRadius:13,color:'#fff'}
export function usePerformance(){return useData<Performance>('performance/summary')}
export function clock(seconds:number){
 const s=Math.round(seconds)
 return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map((n,i)=>i?String(n).padStart(2,'0'):n).join(':')
}
export const pace=(seconds:number,meters:number)=>clock(seconds*1000/meters).replace(/^0:/,'')+' /km'
type Series={field:string;name:string;color:string}
export function History({points,series,target,unit=''}:{points:{day:string}[];series:Series[];target?:number|null;unit?:string}){
 if(!points.length)return <p className="no-chart">Sin mediciones en este periodo</p>
 return <><div className="chart-key">{series.map(s=><span key={s.field}><i style={{background:s.color}}/>{s.name}</span>)}</div>
 <div className="history"><ResponsiveContainer width="100%" height="100%"><LineChart data={points.map(p=>({...p,stamp:Date.parse(p.day)}))} margin={{top:10,right:22,left:-12,bottom:3}}>
 <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="3 5"/>
 <XAxis type="number" domain={['dataMin','dataMax']} dataKey="stamp" tick={{fill:'#cbd5e1',fontSize:11}} tickFormatter={v=>date(new Date(v).toISOString())} tickLine={false} axisLine={false} tickMargin={10} minTickGap={20}/>
 <YAxis tick={{fill:'#cbd5e1',fontSize:11}} domain={[(v:number)=>Math.floor(v)-1,(v:number)=>Math.ceil(v)+1]} tickLine={false} axisLine={false} width={51} tickFormatter={v=>num(v,1)}/>
 <Tooltip labelFormatter={v=>date(new Date(Number(v)).toISOString(),{dateStyle:'medium'})} formatter={v=>num(Number(v),1)+unit} contentStyle={tooltip}/>
 {target!=null&&<ReferenceLine y={target} stroke={lime} strokeDasharray="5 6" ifOverflow="extendDomain"/>}
 {series.map(s=><Line key={s.field} dataKey={s.field} name={s.name} connectNulls stroke={s.color} strokeWidth={2.5} dot={points.length>80?false:{r:3,strokeWidth:1,fill:s.color}} isAnimationActive={false}/>)}
 </LineChart></ResponsiveContainer></div></>
}
export function ZonesCard({data}:{data:Performance}){
 const options=[...new Set(['running','cycling',...Object.keys(data.zoneTimes)])]
 const [sport,choose]=useState(options.find(s=>data.zoneTimes[s]?.some(n=>n))??'running')
 const times=data.zoneTimes[sport]??[]
 const specific=data.zones.find(z=>z.sport===sport.toUpperCase())
 const config=specific??data.zones.find(z=>z.sport==='DEFAULT')
 const total=times.reduce<number>((s,n)=>s+(n??0),0)
 return <section className="glass zones"><div className="between flex-wrap"><h2><HeartPulse/>Zonas cardíacas</h2><Select label="Deporte de las zonas" value={sport} set={choose}>{options.map(s=><option key={s} value={s}>{meta(s)[0]}</option>)}</Select></div>
 <div className="big-measure">{total?duration(total):'—'}</div>
 <small>Tiempo acumulado · Todo el historial</small>
 <div className="zone-array">{[cyan,lime,'#ffda79','#ffad7d',pink].map((color,i)=>{
 const floor=config?.floors[i],next=config?.floors[i+1],top=next?next-1:config?.max
 const n=times[i]
 return <div key={i}><strong style={{color}}>Z{i+1}</strong><span>{floor?(top?floor+'–'+top:floor+'+')+' ppm':'—'}</span><div className="track"><div style={{background:color,width:(total&&n?n*100/total:0)+'%'}}/></div><span title={n!=null?duration(n):'Sin datos'}>{n!=null&&total?num(n*100/total)+' %':'—'}</span></div>
 })}</div>
 <small>{config?'Límites actuales de Garmin · '+(specific?meta(sport)[0]:'Perfil general'):'Sin límites configurados'}{config?.threshold?' · Umbral '+config.threshold+' ppm':''}</small></section>
}
function ctlInfo(ctl:number){
 if(ctl<20)return ['Base inicial',pink,'< 20 · Carga baja o datos parciales'] as const
 if(ctl<40)return ['Base moderada','#ffda79','20–40 · Construcción progresiva'] as const
 if(ctl<70)return ['Buena forma',lime,'40–70 · Forma aeróbica sólida'] as const
 return ['Forma alta',cyan,'70+ · Nivel alto / competición'] as const
}
export function Fitness({data,from,compact=false}:{data:Performance;from:string;compact?:boolean}){
 const [edit,set]=useState(false)
 const cache=useQueryClient()
 const mutation=useMutation({mutationFn:(targetCtl:number|null)=>api('performance/target','PATCH',{targetCtl}),onSuccess:()=>{set(false);void cache.invalidateQueries({queryKey:['performance/summary']})}})
 const last=data.fitness.at(-1)
 const prev14=data.fitness.length>14?data.fitness.at(-15):null
 const delta=last&&prev14?last.ctl-prev14.ctl:null
 const lvl=last?ctlInfo(last.ctl):null
 return <section className="glass"><div className="between flex-wrap"><h2><ChartSpline/>Evolución de la carga</h2><Button variant="outline" onClick={()=>set(true)}><Target size={16}/>{data.targetCtl?'Objetivo '+num(data.targetCtl,1):'Fijar objetivo'}</Button></div>
 <div className="between flex-wrap gap-2 items-end">
  <div className="big-measure">{last?num(last.ctl,1):'—'} <small>CTL actual</small>{delta!=null&&<small style={{color:delta>=0?lime:pink,marginLeft:8}}>{delta>=0?'▲':'▼'} {num(Math.abs(delta),1)} vs 14d</small>}</div>
  {lvl&&<span className="badge" style={{color:lvl[1],borderColor:lvl[1]+'55',gap:6}}><i style={{width:8,height:8,borderRadius:99,background:lvl[1],display:'inline-block'}}/>{lvl[0]}</span>}
 </div>
 {lvl&&<div className="mt-2 mb-3">
  <div className="flex gap-1" style={{height:6}}>
   {([['<20',pink,0,20],['20–40','#ffda79',20,40],['40–70',lime,40,70],['70+',cyan,70,999]] as const).map(([key,col,min,max])=>(
    <div key={key} title={key} style={{flex:1,borderRadius:99,background:last!.ctl>=min&&last!.ctl<max?col:col+'30'}}/>
   ))}
  </div>
  <small className="mt-1 block" style={{opacity:.8}}>{lvl[2]} · Escala: &lt;20 baja · 20–40 moderada · 40–70 buena · 70+ alta</small>
 </div>}
 <History points={data.fitness.filter(p=>p.day>=from)} series={[{field:'ctl',name:'Fitness · CTL',color:cyan},...compact?[]:[{field:'atl',name:'Fatiga · ATL',color:pink}]]} target={data.targetCtl}/>
 <small>Cálculo {data.coverage.known<data.coverage.total?'parcial ':''}con TSS de {data.coverage.known} de {data.coverage.total} actividades. Las sesiones sin TSS no aportan carga al cálculo.</small>
 {edit&&<Modal title="Objetivo de fitness" close={()=>set(false)}><form onSubmit={e=>{e.preventDefault();const n=new FormData(e.currentTarget).get('ctl');mutation.mutate(n?Number(n):null)}}><label>CTL objetivo<input name="ctl" type="number" min=".1" max="500" step=".1" defaultValue={data.targetCtl??''}/></label><small>Deja el campo vacío para quitar la línea de objetivo.</small><Button disabled={mutation.isPending}>Guardar objetivo</Button>{mutation.error?.message}</form></Modal>}
 </section>
}
function acwrLabel(ratio:number){
 if(ratio<0.8)return ['Carga baja',cyan] as const
 if(ratio<=1.3)return ['Rango óptimo',lime] as const
 if(ratio<=1.5)return ['Carga alta','#ffda79'] as const
 return ['Riesgo sobrecarga',pink] as const
}
function trainingStatus(balance:number|null,acwr:number|null){
 if(balance==null)return ['Sin datos suficientes','#94a3b8','Sincroniza más sesiones con TSS para evaluar tu estado'] as const
 if((acwr!=null&&acwr>1.5)||balance<-25)return ['Sobreentreno',pink,'Riesgo alto · reduce carga y prioriza descanso'] as const
 if((acwr!=null&&acwr>1.3)||balance<-15)return ['Sobrecarga / Tensión','#ffda79','Fatiga acumulada · vigila recuperación y sueño'] as const
 if((acwr==null||acwr>=0.8)&&balance<=5)return ['Entreno productivo',lime,'Carga óptima · buena progresión de forma'] as const
 if(balance>15||(acwr!=null&&acwr<0.7))return ['Recuperación / Descanso',cyan,'Carga reciente baja · listo para sesiones exigentes'] as const
 return ['Mantenimiento',cyan,'Equilibrio estable entre fitness y fatiga'] as const
}
function estimateRecoveryHours(
 fitness:{day:string;ctl:number;atl:number;tss:number;balance:number}[],
 acwr:number|null,
 bodyBattery:number|null,
 sleepScore:number|null
){
 const last=fitness.at(-1)
 if(!last)return null
 const prev=fitness.at(-2)
 const prev2=fitness.at(-3)
 const now=today()
 const daysAgo=(d:string)=>Math.max(0,Math.round((Date.parse(now)-Date.parse(d))/86400000))
 const recentTssLoad=
  (last.tss>0?last.tss*Math.max(0,1-daysAgo(last.day)*0.45):0)+
  (prev&&prev.tss>0?prev.tss*Math.max(0,0.55-daysAgo(prev.day)*0.25):0)+
  (prev2&&prev2.tss>0?prev2.tss*Math.max(0,0.35-daysAgo(prev2.day)*0.15):0)
 let hours=recentTssLoad*0.36+Math.max(0,-last.balance)*0.85+Math.max(0,(acwr??1)-1)*18
 if(bodyBattery!=null){
  if(bodyBattery>=75)hours-=5
  else if(bodyBattery<50)hours+=4
 }
 if(sleepScore!=null){
  if(sleepScore>=80)hours-=2
  else if(sleepScore<65)hours+=5
 }
 return Math.round(Math.max(0,Math.min(96,hours)))
}
function recoveryLabel(hours:number){
 if(hours<=8)return ['Listo para entrenar',lime] as const
 if(hours<=24)return ['Recuperación ligera',cyan] as const
 if(hours<=48)return ['En recuperación','#ffda79'] as const
 return ['Descanso recomendado',pink] as const
}
export function KpisSkeleton(){
 const stat=<section className="glass stat"><div className="skel skel-sm"/><div className="skel skel-lg mt-2"/><div className="skel skel-sm mt-2"/></section>
 const chart=<section className="glass"><div className="skel skel-sm" style={{width:'42%'}}/><div className="skel skel-bar mt-4" style={{height:210,borderRadius:14}}/><div className="skel skel-sm mt-3" style={{width:'70%'}}/></section>
 return <div className="stack kpis" aria-busy="true" aria-label="Cargando KPIs">
  <div className="stats">{stat}{stat}{stat}{stat}</div>
  <div className="stats">{stat}{stat}{stat}{stat}</div>
  <div className="columns">
   <section className="glass"><div className="skel skel-sm" style={{width:'45%'}}/><div className="skel skel-lg mt-3" style={{width:'30%'}}/><div className="skel skel-bar mt-3" style={{height:10,borderRadius:99}}/><div className="skel skel-sm mt-3" style={{width:'78%'}}/></section>
   <section className="glass"><div className="skel skel-sm" style={{width:'48%'}}/><div className="skel skel-lg mt-3" style={{width:'58%'}}/><div className="skel skel-sm mt-3" style={{width:'72%'}}/></section>
  </div>
  <div className="columns">{chart}{chart}</div>
  <div className="columns">{chart}{chart}</div>
 </div>
}
export function Kpis(){
 const {data,error}=usePerformance()
 const [days,set]=useState('90')
 if(!data)return error?<Pending error={error}/>:<KpisSkeleton/>
 const from=days==='all'?'1900-01-01':shift(today(),1-Number(days))
 const points=new Map<string,{day:string}&Record<string,string|number>>()
 for(const o of data.oxygen)if(o.day>=from)points.set(o.day,{...points.get(o.day),day:o.day,[o.metric]:o.value})
 const last=data.fitness.at(-1)
 const acwr=last&&last.ctl>0?last.atl/last.ctl:null
 const acwrInfo=acwr!=null?acwrLabel(acwr):null
 const keys=['generic','cycling',...(data.oxygen.some(o=>o.metric==='rowing')?['rowing']:[])]
 const teRows=data.trainingEffect.filter(t=>t.day>=from)
 const avgTe=(field:'aerobic'|'anaerobic')=>{
  const vals=teRows.map(t=>t[field]).filter((v):v is number=>v!=null)
  return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null
 }
 const aerobicAvg=avgTe('aerobic'),anaerobicAvg=avgTe('anaerobic')
 const lthr=data.zones.find(z=>z.sport==='RUNNING')?.threshold??data.zones.find(z=>z.threshold)?.threshold??null
 const wkg=data.profile&&data.profile.weight>0?data.profile.ftp/data.profile.weight:null
 const baseRecord=data.records.find(r=>r.meters===5000)??data.records.find(r=>r.meters===10000)??data.records[0]??null
 const predict=(meters:number)=>baseRecord?baseRecord.seconds*Math.pow(meters/baseRecord.meters,1.06):null
 const h=data.health
 const hasHealth=h&&(h.restHR!=null||h.hrv!=null||h.sleepScore!=null||h.bodyBattery!=null)
 const tStatus=trainingStatus(last?.balance??null,acwr)
 const realRecHours=h?.recoveryHours!=null?Math.round(h.recoveryHours):null
 const recHours=realRecHours??estimateRecoveryHours(data.fitness,acwr,h?.bodyBattery??null,h?.sleepScore??null)
 const recInfo=recHours!=null?recoveryLabel(recHours):null
 return <div className="stack kpis">
 <div className="stats">
 {keys.slice(0,2).map(key=>{
 const all=data.oxygen.filter(o=>o.metric===key)
 const current=all.at(-1),prev=all.at(-2),delta=current&&prev?current.value-prev.value:null
 const Icon=key==='generic'?Wind:Bike
 return <section className="glass stat" key={key}><div className="flex items-center gap-2"><Icon size={20} color={colors[key]}/>VO₂ máx. · {names[key]}</div><strong>{current?num(current.value,1):'—'} <em>ml/kg/min</em></strong><small>{current?date(current.day,{dateStyle:'medium'}):'No disponible'}{delta!==null&&<span className={delta<0?'negative':'positive'}> · {delta>0?'+':''}{num(delta,1)}</span>}</small></section>
 })}
 <section className="glass stat"><div className="flex gap-2 items-center"><Flame color={pink} size={19}/>Fatiga · ATL / ACWR</div><strong>{last?num(last.atl,1):'—'} {acwr!=null&&<em>· {num(acwr,2)}</em>}</strong><small>{acwrInfo?<span style={{color:acwrInfo[1]}}>{acwrInfo[0]}</span>:'Carga aguda · 7 días'} · CTL {last?num(last.ctl,1):'—'}</small></section>
 <section className="glass stat"><div className="flex gap-2 items-center"><Scale color={lime} size={19}/>Forma · TSB</div><strong>{last==null?'—':num(last.balance,1)}</strong><small>CTL − ATL · TSS {data.coverage.known<data.coverage.total?'parcial':'Garmin'}</small></section>
 </div>

 <div className="stats">
 <section className="glass stat"><div className="flex gap-2 items-center"><Activity color={cyan} size={19}/>Training Effect · Aeróbico</div><strong>{aerobicAvg==null?'—':num(aerobicAvg,1)} <em>/ 5.0</em></strong><small>Media en {teRows.filter(t=>t.aerobic!=null).length} sesiones</small></section>
 <section className="glass stat"><div className="flex gap-2 items-center"><Zap color={violet} size={19}/>Training Effect · Anaeróbico</div><strong>{anaerobicAvg==null?'—':num(anaerobicAvg,1)} <em>/ 5.0</em></strong><small>Media en {teRows.filter(t=>t.anaerobic!=null).length} sesiones</small></section>
 <section className="glass stat"><div className="flex gap-2 items-center"><HeartPulse color={pink} size={19}/>{lthr!=null?'Umbral · LTHR / FTP':'Potencia · FTP'}</div><strong>{lthr!=null?lthr:data.profile?data.profile.ftp:'—'} <em>{lthr!=null?'ppm':data.profile?'W':''}</em></strong><small>{lthr!=null?(data.profile?`FTP ${data.profile.ftp} W (${num(wkg??0,2)} W/kg)`:'Umbral de lactato Garmin'):(data.profile?`${num(wkg??0,2)} W/kg · LTHR sin dato`:'Perfil de atleta')}</small></section>
 <section className="glass stat"><div className="flex gap-2 items-center"><Moon color={lime} size={19}/>{h.bodyBattery!=null?'Body Battery · Connect+':h.sleepScore!=null?'Puntuación de sueño':'HRV nocturno'}</div><strong>{h.bodyBattery!=null?num(h.bodyBattery):h.sleepScore!=null?num(h.sleepScore):h.hrv!=null?num(h.hrv):'—'} <em>{h.bodyBattery!=null||h.sleepScore!=null?'/ 100':h.hrv!=null?'ms':''}</em></strong><small>{hasHealth?[h.restHR!=null&&`FCR ${num(h.restHR)}`,h.hrv!=null&&`HRV ${num(h.hrv)} ms`,h.sleepScore!=null&&`Sueño ${num(h.sleepScore)}`].filter(Boolean).join(' · '):'Sin datos biométricos sincronizados'}</small></section>
 </div>

 <div className="columns">
 <section className="glass">
  <div className="between flex-wrap gap-2">
   <h2><Clock color={recInfo?.[1]??cyan}/>{realRecHours!=null?'Tiempo de recuperación':'Recuperación estimada'}</h2>
   {recInfo&&<span className="badge" style={{color:recInfo[1],borderColor:recInfo[1]+'55'}}>{recInfo[0]}</span>}
  </div>
  <div className="big-measure">{recHours!=null?`${recHours} h`:'—'} <small>{realRecHours!=null?'según tu reloj Garmin':'restantes estimadas'}</small></div>
  {recHours!=null&&<div className="track mt-3"><div style={{background:recInfo![1],width:Math.min(100,Math.max(4,(recHours/72)*100))+'%'}}/></div>}
  <small className="mt-3 block">{realRecHours!=null?`Dato directo de Garmin Training Readiness${h?.readinessScore!=null?` · Disposición ${num(h.readinessScore,0)}/100`:''}.`:`Estimación con carga reciente (TSS hoy ${last?num(last.tss,0):'0'}, ATL ${last?num(last.atl,1):'—'}, TSB ${last?num(last.balance,1):'—'})${h?.bodyBattery!=null?`, Body Battery ${num(h.bodyBattery)}`:''}${h?.sleepScore!=null?` y sueño ${num(h.sleepScore)}/100`:''}.`}</small>
 </section>
 <section className="glass">
  <div className="between flex-wrap gap-2">
   <h2><Activity color={tStatus[1]}/>Estado de entrenamiento</h2>
   <span className="badge" style={{color:tStatus[1],borderColor:tStatus[1]+'55'}}>{tStatus[0]}</span>
  </div>
  <div className="big-measure" style={{color:tStatus[1]}}>{tStatus[0]}</div>
  <small className="mt-2 block">{tStatus[2]}</small>
  <div className="flex gap-4 flex-wrap mt-3">
   <small><strong>ACWR:</strong> {acwr!=null?num(acwr,2):'—'} {acwrInfo?<span style={{color:acwrInfo[1]}}>({acwrInfo[0]})</span>:''}</small>
   <small><strong>TSB:</strong> {last!=null?num(last.balance,1):'—'}</small>
   <small><strong>CTL / ATL:</strong> {last!=null?`${num(last.ctl,1)} / ${num(last.atl,1)}`:'—'}</small>
  </div>
 </section>
 </div>

 <div className="columns"><section className="glass"><div className="between flex-wrap"><h2><Gauge/>Evolución del VO₂ máx.</h2><Select label="Periodo de gráficas" value={days} set={set}>{[30,90,365].map(n=><option key={n} value={n}>{n} días</option>)}<option value="all">Todo</option></Select></div>
 <History points={Array.from(points.values())} series={keys.map(key=>({field:key,name:names[key],color:colors[key]}))} unit=" ml/kg/min"/>
 <small>Estimaciones de Garmin · Variación respecto a la lectura anterior. El perfil general puede incluir distintas disciplinas.</small></section>
 <ZonesCard data={data}/></div>

 <div className="columns"><Fitness data={data} from={from}/><section className="glass"><h2><Trophy/>Mejores parciales y predicción</h2>
 <p className="mb-4 mt-2">Running · Récords Garmin {baseRecord?'y estimación Riegel':''}</p>
 {distances.map((m,i)=>{
 const mark=data.records.find(r=>r.meters===m)
 const est=predict(m)
 return <div className="record-line" key={m}><span>{['1 km','5 km','10 km','Media maratón','Maratón'][i]}<small>{mark?date(mark.day,{dateStyle:'medium'}):est?'Predicción Riegel':'Sin registro'}</small></span><div className="text-right"><strong>{mark?clock(mark.seconds):est?'~'+clock(est):'—'}</strong>{mark&&est&&Math.abs(mark.meters-baseRecord!.meters)>100&&<small>Est. {clock(est)}</small>}</div></div>
 })}
 <small>Parciales más rápidos comunicados por Garmin. Las predicciones se calculan con la fórmula de Riegel.</small></section></div>

 {teRows.length>0&&<section className="glass"><h2><Zap/>Training Effect por sesión</h2>
 <div className="chart-key"><span><i style={{background:cyan}}/>Aeróbico</span><span><i style={{background:violet}}/>Anaeróbico</span></div>
 <div className="history"><ResponsiveContainer width="100%" height="100%"><BarChart data={teRows.slice(-24)} margin={{top:10,right:16,left:-16,bottom:0}}>
 <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="3 5"/>
 <XAxis dataKey="day" tickFormatter={v=>date(v)} tick={{fill:'#cbd5e1',fontSize:11}} tickLine={false} axisLine={false} minTickGap={16}/>
 <YAxis domain={[0,5]} tick={{fill:'#cbd5e1',fontSize:11}} tickLine={false} axisLine={false} width={40}/>
 <Tooltip labelFormatter={v=>date(String(v),{dateStyle:'medium'})} contentStyle={tooltip} cursor={false}/>
 <Bar dataKey="aerobic" name="Aeróbico" fill={cyan} radius={[4,4,0,0]} isAnimationActive={false}/>
 <Bar dataKey="anaerobic" name="Anaeróbico" fill={violet} radius={[4,4,0,0]} isAnimationActive={false}/>
 </BarChart></ResponsiveContainer></div>
 <small>Últimas {Math.min(24,teRows.length)} sesiones con Training Effect de Garmin (escala 0–5).</small>
 </section>}
 </div>
}
