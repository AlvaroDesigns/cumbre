import {useState} from 'react'
import {useMutation,useQueryClient} from '@tanstack/react-query'
import { Link } from 'wouter'
import {Bar,BarChart,ResponsiveContainer,Tooltip,XAxis} from 'recharts'
import {Plus,Dumbbell,Trash2,CalendarDays,ChartSpline,Weight,ChevronLeft,ChevronRight} from 'lucide-react'
import {Button} from '@cumbre/ui'
import {type Muscle,type StrengthData,type SessionDetail,muscles,shift,today} from '@cumbre/types'
import {api,num,Pending,Modal,useData,date,Select} from './shared'
import {Anatomy,scale,tone} from './muscles'
import {History,cyan,pink,violet,tooltip} from './kpis'
function StrengthForm({session,close,saved}:{session?:SessionDetail;close:()=>void;saved:(day:string)=>void}){
 const initial=session?.entries??[]
 const [rows,set]=useState(initial.length?initial.map((_,i)=>i):[0])
 const cache=useQueryClient()
 const mutation=useMutation({mutationFn:async(f:FormData)=>{
 const day=String(f.get('day'))
 const entries=rows.map(i=>({name:f.get('name'+i),muscle:f.get('muscle'+i),sets:Number(f.get('sets'+i)),reps:Number(f.get('reps'+i)),kg:Number(f.get('kg'+i))}))
 await api('strength/workouts','POST',{activityId:session?.id,day,minutes:session?.minutes??Number(f.get('minutes')),entries})
 return day
 },onSuccess:async day=>{await cache.invalidateQueries();saved(day)}})
 return <Modal title={session?'Completar ejercicios':'Registrar fuerza'} close={close}><form onSubmit={e=>{e.preventDefault();mutation.mutate(new FormData(e.currentTarget))}}>
 {session&&<p>{session.title} · El detalle que guardes sustituye el desglose de esta sesión en el mapa. Introduce todas las series que quieras contar. Se conserva el original de Garmin.</p>}
 <div className="pair"><label>Fecha<input type="date" name="day" required readOnly={!!session} defaultValue={session?.day??today()} max={today()}/></label>
 <label>Minutos<input name="minutes" type="number" required readOnly={!!session} min={1} max={1440} defaultValue={session?.minutes??45}/></label></div>
 {rows.map((n,i)=><fieldset className="exercise" key={n}>
 <div className="between"><strong>Ejercicio {i+1}</strong>{rows.length>1&&<Button aria-label="Quitar ejercicio" type="button" variant="ghost" size="icon" onClick={()=>set(rows.filter(x=>x!==n))}><Trash2 size={16}/></Button>}</div>
 <div className="pair"><label>Nombre<input name={'name'+n} defaultValue={initial[n]?.name} required maxLength={70}/></label><label>Grupo muscular<select name={'muscle'+n} defaultValue={initial[n]?.muscle}>{muscles.map(m=><option key={m}>{m}</option>)}</select></label></div>
 <div className="grid grid-cols-3 gap-3"><label>Series<input type="number" required name={'sets'+n} min="1" max="50" defaultValue={initial[n]?.sets??3}/></label><label>Reps/serie<input type="number" required name={'reps'+n} min="1" max="1000" defaultValue={initial[n]?.reps??8}/></label><label>kg/serie<input type="number" required name={'kg'+n} min="0" max="1500" step=".01" defaultValue={initial[n]?.kg??0}/></label></div>
 </fieldset>)}
 <small>Usa 0 kg para ejercicios sin carga externa. Añade otra fila si cambian las repeticiones o el peso.</small>
 <Button type="button" variant="outline" disabled={rows.length>=60} onClick={()=>set([...rows,Date.now()])}>Añadir ejercicio</Button>
 <Button disabled={mutation.isPending}>Guardar series</Button>{mutation.error?.message}</form></Modal>
}
export function Strength(){
 const [end,setEnd]=useState(today)
 const [days,range]=useState('28')
 const [muscle,select]=useState<Muscle|null>(null)
 const [form,setForm]=useState<SessionDetail|'new'|null>(null)
 const {data,error}=useData<StrengthData>('strength/summary?to='+end)
 if(!data)return <Pending error={error}/>
 const from=shift(end,1-Number(days))
 const sessions=data.sessions.filter(s=>s.day>=from)
 const counts=Object.fromEntries(muscles.map(m=>[m,0])) as Record<Muscle,number>
 const series=new Map<string,number>(),timeline=new Map<string,{day:string}&Record<string,number|string>>()
 let total=0,unclassified=0
 for(const s of sessions){
 let assigned=0,listed=0
 for(const lift of s.lifts){
 listed+=lift.sets
 if(lift.muscle){counts[lift.muscle]+=lift.sets;assigned+=lift.sets}
 if(lift.rm){
 const key='lift'+lift.name
 series.set(lift.name,Math.max(series.get(lift.name)??0,lift.rm))
 const point=timeline.get(s.day)??{day:s.day}
 timeline.set(s.day,{...point,[key]:Math.max(Number(point[key]??0),lift.rm)})
 }
 }
 const n=Math.max(s.sets??0,listed);total+=n;unclassified+=n-assigned
 }
 const choose=(m:Muscle)=>select(muscle===m?null:m)
 const best=[...series.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3)
 const selected=sessions.filter(s=>!muscle||s.lifts.some(l=>l.muscle===muscle))
 const current=data.weekly.at(-1)?.kg
 const topMuscle=Object.entries(counts).sort((a,b)=>b[1]-a[1]).find(([,n])=>n>0)
 const untrained=muscles.filter(m=>counts[m]===0)
 return <div className="stack strength">
 <div className="insight-banner">
  <div>
   <p className="eyebrow">Últimos {days} días de fuerza · {date(from)} – {date(end,{dateStyle:'medium'})}</p>
   <h2 className="insight-title">{topMuscle?<><span>{topMuscle[0]}</span> lidera la carga. <span>{topMuscle[1]} series en {days} días.</span></>:<>Sin carga registrada. <span>Registra o sincroniza una sesión.</span></>}</h2>
   <small>{total} series totales{best.length?` · ${best[0][0]} 1RM est. ${num(best[0][1],1)} kg`:''}{untrained.length>0&&untrained.length<muscles.length?` · Sin estímulo: ${untrained.slice(0,3).join(', ')}`:''}</small>
  </div>
  <div className="flex gap-2 items-center flex-wrap">
   <Button variant="ghost" size="icon" aria-label="Periodo anterior" onClick={()=>setEnd(shift(end,-Number(days)))}><ChevronLeft/></Button>
   <Button variant="ghost" size="icon" aria-label="Periodo siguiente" disabled={end>=today()} onClick={()=>setEnd([today(),shift(end,Number(days))].sort()[0])}><ChevronRight/></Button>
   <Select value={days} label="Periodo de fuerza" set={range}>{[7,14,28].map(n=><option value={n} key={n}>{n} días</option>)}</Select>
   <Button onClick={()=>setForm('new')}><Plus size={16}/>Registrar fuerza</Button>
  </div>
 </div>
 <div className="strength-layout">
 <section className="glass">
 <h2><Dumbbell/>Mapa muscular</h2>
 <div className="big-measure">{muscle?counts[muscle]:total} <small>{muscle?'series · '+muscle:'series · '+sessions.length+' sesiones'}</small></div>
 <Anatomy counts={counts} selected={muscle} choose={choose}/>
 <div className="chart-key">{['0','1–5','6–10','11–15','16+'].map((v,i)=><span key={v}><i style={{background:scale[i]}}/>{v}</span>)}</div>
 <small>Series por músculo principal estimado. {unclassified>0?unclassified+' sin clasificar. ':''}Selecciona una zona para filtrar el historial.</small>
 </section>
 <div className="stack"><section className="glass flex flex-col"><h2><ChartSpline/>1RM estimado</h2>
 {best.length?<><div className="big-measure">{num(best[0][1],1)} <small>kg · {best[0][0]}</small></div>
 <History points={[...timeline.values()].sort((a,b)=>a.day.localeCompare(b.day))} series={best.map(([name],i)=>({name,field:'lift'+name,color:[cyan,violet,pink][i]}))} unit=" kg"/></>:<div className="no-chart my-auto"><Weight size={32}/><strong>Sin series con peso y repeticiones válidos</strong><p>Completa una sesión del historial para ver la evolución.</p><small>Fórmula de Epley · Solo series de 1 a 10 repeticiones con carga conocida.</small></div>}
 {best.length>0&&<small>Fórmula de Epley · Solo series de 1 a 10 repeticiones con carga conocida.</small>}</section>
 <div className="strength-bottom">
 <section className="glass"><h2>Volumen semanal</h2><div className="big-measure">{current==null?'—':num(current)} <small>kg</small></div>
 {data.weekly.some(w=>w.kg!=null)?<div style={{height:132}}><ResponsiveContainer width="100%" height="100%"><BarChart data={data.weekly}><XAxis dataKey="day" tickFormatter={v=>date(v)} tick={{fill:'#cbd5e1',fontSize:10}} minTickGap={12} axisLine={false} tickLine={false}/><Tooltip formatter={v=>[num(Number(v),1)+' kg','Volumen']} contentStyle={tooltip} cursor={false}/><Bar dataKey="kg" fill={violet} radius={[5,5,0,0]} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>:<p className="my-4">Sin carga externa registrada.</p>}
 <small>8 semanas · Solo pesos conocidos.</small></section>
 <section className="glass"><h2><CalendarDays/>Próxima sesión</h2>{data.next?<><div className="big-measure">{data.next.minutes} <small>min</small></div><p>{data.next.title}</p><small>{date(data.next.day,{dateStyle:'long'})}</small></>:<p className="my-5">Sin sesiones de fuerza planificadas.</p>}<Link className="more mt-4" href="/calendar">Abrir calendario →</Link></section>
 </div></div></div>
 <section className="glass"><h2>Series por grupo muscular</h2><div className="muscle-list">{muscles.map(m=><button key={m} aria-pressed={muscle===m} onClick={()=>choose(m)}><span>{m}</span><div className="track"><div style={{width:100*counts[m]/Math.max(1,...Object.values(counts))+'%',background:tone(counts[m])}}/></div><b>{counts[m]}</b></button>)}</div></section>
 <section className="glass"><div className="between"><h2>Historial {muscle?' · '+muscle:''}</h2>{muscle&&<Button variant="outline" onClick={()=>select(null)}>Ver todo</Button>}</div>
 {selected.length===0&&<p className="mt-4">Sin sesiones para esta selección.</p>}
 {selected.map(s=><div key={s.id} className="lift-row"><div className="between"><strong>{date(s.day)} · {s.title}</strong><Button variant="outline" onClick={()=>setForm(s)}>{s.entries.length?'Editar':'Completar'}</Button></div>
 <small>{s.sets??'—'} series · {s.reps??'—'} repeticiones · {s.entries.length?'Manual':'Registro original'}</small>
 {s.lifts.filter(l=>!muscle||l.muscle===muscle).map((l,i)=><div className="between mt-2" key={i}><span>{l.name}</span><small>{l.sets} series {l.reps!=null?' · '+l.reps+' reps':''}{l.maxKg?' · máx. '+num(l.maxKg,1)+' kg':''}</small></div>)}</div>)}
 </section>
 {form&&<StrengthForm session={form==='new'?undefined:form} close={()=>setForm(null)} saved={day=>{setForm(null);select(null);if(day>end||day<from)setEnd(day)}}/>}
 </div>
}
