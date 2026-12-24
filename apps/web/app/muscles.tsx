import {muscles, type Muscle} from '@cumbre/types'
import {useId} from 'react'

export const scale=['#697d99','#62b9ff','#ffdb71','#ff995b','#ff719d']
export const tone=(n:number)=>scale[n===0?0:n<=5?1:n<=10?2:n<=15?3:4]
type Shape=[Muscle,string]
const shared:Shape[]=[
 ['Hombros','M37 67Q27 67 22 76Q18 83 19 96Q27 96 34 87L39 73Z'],
 ['Gemelos','M38 261Q29 272 31 293L35 315Q42 308 42 285L41 267Z M44 264Q51 271 52 285Q54 298 44 311L43 287Z'],
]
const front:Shape[]=[
 ['Pecho','M59 76 Q50 68 39 74L32 92Q43 107 58 98Z'],
 ['Bíceps','M21 98L30 92Q33 115 17 130Q13 118 21 98Z'],
 ['Tríceps','M33 95Q37 109 26 126L20 131Q31 114 33 95Z'],
 ['Abdomen','M59 103L48 105L49 117L59 116Z M59 119L49 120L50 132L59 132Z M59 135L50 135L51 146L59 148Z M59 151L51 149Q51 162 59 174Z M45 104L34 99L37 116L47 124Z M47 127L37 120L39 138L48 144Z M48 147L39 141L36 155L51 167Z'],
 ['Cuádriceps','M35 173L47 179L48 208Q49 231 42 241Q35 229 34 211Z M32 177Q23 207 34 238L40 245Q30 222 32 177Z M50 181L57 185L56 220L52 246Q43 244 49 226Z'],
]
const back:Shape[]=[
 ['Espalda','M52 56L40 68L51 81L59 104L59 56Z M37 75L33 94Q35 112 42 121L56 136L57 108Q51 87 37 75Z M43 126L56 140L58 151L41 153Z'],
 ['Tríceps','M21 98L31 92L34 106Q30 121 20 130L23 116L16 123Q15 112 21 98Z'],
 ['Glúteos','M58 156Q47 152 36 158Q26 168 31 189Q43 197 56 189L59 180Z'],
 ['Isquios','M30 192L42 196L39 227L35 245Q25 219 30 192Z M46 196L56 193Q59 225 50 245L42 227Z'],
]
const outline='M60 47L51 43L50 55L40 63Q18 66 17 82L15 100L11 129Q7 137 6 151L3 172Q0 183 3 193L10 199L15 196L13 184L17 177L14 172Q26 151 26 135L34 114L37 137L29 168Q21 194 26 221L31 250L29 275Q24 290 34 318L35 337L24 348Q21 354 32 354L46 352L46 333L52 308Q57 287 53 273L54 250L59 211L60 193Z'
export function Anatomy({counts,selected,choose}:{counts:Record<Muscle,number>;selected:Muscle|null;choose:(m:Muscle)=>void}){
 const id=useId()
 return <div className="anatomy">{[front,back].map((parts,i)=><figure key={i}>
 <svg viewBox="-5 0 130 359" role="group" aria-label={i?'Vista posterior':'Vista frontal'}>
 <defs><linearGradient id={id+i} x2="1" y2="0"><stop stopColor="#526580"/><stop offset="1" stopColor="#93a5c1"/></linearGradient></defs>
 <g fill={'url(#'+id+i+')'} opacity=".65">
 <path d="M60 5Q79 5 77 30L73 44L66 52H54L47 44L43 30Q41 5 60 5Z"/>
 <path d={outline}/><path d={outline} transform="translate(120 0) scale(-1 1)"/>
 </g>
 {muscles.map(m=>{
 const paths=[...shared,...parts].filter(([name])=>name===m)
 if(!paths.length)return null
 const title=m+' · '+counts[m]+' series'
 return <g key={m} role="button" aria-label={title} aria-pressed={selected===m} tabIndex={0} onClick={()=>choose(m)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();choose(m)}}} fill={tone(counts[m])} stroke={selected===m?'white':'#1b2c45'} strokeWidth={selected===m?1.5:.65} opacity={!selected||selected===m?1:.48}>
 <title>{title}</title>{paths.map(([,d],n)=><g key={n}><path d={d}/><path d={d} transform="translate(120 0) scale(-1 1)"/></g>)}</g>
 })}
 </svg>
 <figcaption>{i?'Posterior':'Frontal'}</figcaption></figure>)}</div>
}
