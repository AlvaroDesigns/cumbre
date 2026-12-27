import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bike,
  Footprints,
  Dumbbell,
  Waves,
  Mountain,
  Activity as Pulse,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
import { useEffect, useRef } from 'react'
import { sports, type Activity, type Insights, today, shift } from '@cumbre/types'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
export const info = {
  cycling: ['Ciclismo', '#64e5ff', Bike],
  running: ['Running', '#b3a0ff', Footprints],
  strength: ['Fuerza', '#ff9aac', Dumbbell],
  walking: ['A pie', '#c3df76', Mountain],
  swimming: ['Natación', '#86efac', Waves],
  other: ['Otros', '#ffbe82', Pulse],
} as const
export const meta = (s: string) => info[s as keyof typeof info] ?? info.other
export const num = (n: number, digits = 0) =>
  n.toLocaleString('es-ES', { maximumFractionDigits: digits, useGrouping: 'always' })
export const date = (
  day: string,
  opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' },
) => new Date(day).toLocaleDateString('es-ES', { timeZone: 'UTC', ...opts }).replaceAll('.', '')
export const stamp = (s: string) =>
  new Date(s).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid',
  })
export function duration(seconds: number) {
  const min = Math.round(seconds / 60)
  return Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0') + ' min'
}
export const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')
const tokenKey = 'cumbre_token'
let memoryToken: string | null | undefined
export function setAuthToken(token: string | null) {
  memoryToken = token
  try {
    if (token) localStorage.setItem(tokenKey, token)
    else localStorage.removeItem(tokenKey)
    memoryToken = undefined
  } catch {
    // Some in-app browsers restrict persistent storage. Keep this tab usable.
  }
}
export function getAuthToken(): string | null {
  if (memoryToken !== undefined) return memoryToken
  try {
    return localStorage.getItem(tokenKey)
  } catch {
    return null
  }
}
export async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const token = ['auth/login', 'auth/register', 'auth/setup'].includes(url) ? null : getAuthToken()
  const headers: Record<string, string> = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(apiBase + '/' + url, {
    method,
    credentials: 'include',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!res.ok) {
    if (res.status === 401 && url !== 'auth/login' && url !== 'auth/session') {
      if (token === getAuthToken()) {
        setAuthToken(null)
        location.reload()
      }
    }
    const msg = (await res.json().catch(() => ({}))).message
    throw Error(
      res.status === 429
        ? 'Demasiados intentos. Espera un minuto.'
        : res.status >= 500 && !msg
          ? 'No se pudo conectar con el servidor'
          : msg || 'No se pudo completar la petición',
    )
  }
  return res.json()
}
export function useData<T>(path: string) {
  return useQuery<T>({ queryKey: [path], queryFn: () => api<T>(path) })
}
export function Pending({ error }: { error?: Error | null }) {
  const cache = useQueryClient()
  if (error) {
    return (
      <div className="notice" role="status">
        {error.message}
        <Button variant="outline" onClick={() => cache.invalidateQueries()}>
          Reintentar
        </Button>
      </div>
    )
  }
  return (
    <div className="stack" role="status" aria-label="Cargando">
      <div className="stats">
        {[0, 1, 2, 3].map((i) => (
          <section className="glass stat skel-card" key={i}>
            <div className="skel skel-sm" />
            <div className="skel skel-lg" />
            <div className="skel skel-md" />
          </section>
        ))}
      </div>
      <div className="columns">
        {[0, 1].map((i) => (
          <section className="glass skel-panel" key={i}>
            <div className="skel skel-md" />
            <div className="skel-chart-box">
              <div className="skel skel-line" />
              <div className="skel skel-line short" />
              <div className="skel skel-line" />
              <div className="skel skel-line short" />
            </div>
          </section>
        ))}
      </div>
      <div className="columns">
        {[0, 1].map((i) => (
          <section className="glass skel-panel" key={i}>
            <div className="skel skel-md" />
            <div className="skel-chart-box">
              <div className="skel skel-line" />
              <div className="skel skel-line short" />
              <div className="skel skel-line" />
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
export function Modal({
  title,
  close,
  wide = false,
  children,
}: {
  title: string
  close: () => void
  wide?: boolean
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className={wide ? 'box wide' : 'box'}>
        <div className="between mb-4">
          <h2>{title}</h2>
          <Button size="icon" variant="ghost" aria-label="Cerrar" onClick={close}>
            <X />
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Rows({ items, open }: { items: Activity[]; open: (id: string) => void }) {
  return items.map((a) => {
    const [name, color, Icon] = meta(a.sport)
    return (
      <button key={a.id} onClick={() => open(a.id)} className="row">
        <i style={{ color, background: color + '20' }}>
          <Icon size={21} />
        </i>
        <span className="min-w-0 text-left">
          <strong className="block truncate">{a.title}</strong>
          <small>
            {date(a.day)} · {name}
          </small>
        </span>
        <span>{a.meters !== null ? num(a.meters / 1000, 2) + ' km' : '—'}</span>
        <span>{a.seconds !== null ? duration(a.seconds) : '—'}</span>
        <ChevronRight size={17} />
      </button>
    )
  })
}
type LapRow = {
  lap: number
  metrics: {
    lap: number
    meters: number | null
    seconds: number | null
    speed: number | null
    heartRate: number | null
    maxHR: number | null
    elevation: number | null
    power: number | null
    cadence: number | null
  }
}
const zoneColors = ['#64e5ff', '#c3ef89', '#ffda79', '#ffad7d', '#ff9aac']
const tooltipStyle = { background: '#11213b', border: '1px solid #ffffff25', borderRadius: 13, color: '#fff' }
function formatPace(seconds: number | null, meters: number | null) {
  if (!seconds || !meters || meters <= 0) return null
  const secPerKm = Math.round((seconds * 1000) / meters)
  return Math.floor(secPerKm / 60) + ':' + String(secPerKm % 60).padStart(2, '0') + ' /km'
}
function formatClockShort(seconds: number) {
  const s = Math.round(seconds)
  return s >= 3600
    ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
    : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
export function Detail({ id, close }: { id: string; close: () => void }) {
  const { data: a, error } = useData<Activity & { insights?: Insights | null }>('activities/' + id)
  const { data: laps } = useData<LapRow[]>('activities/' + id + '/laps')
  const ins = a?.insights
  const isPaceSport = a ? ['running', 'walking', 'swimming'].includes(a.sport) : true
  const avgPace = a ? formatPace(a.seconds, a.meters) : null
  const zones = ins?.zones ?? []
  const zoneTotal = zones.reduce<number>((sum, n) => sum + (n ?? 0), 0)
  const lapPoints = (laps ?? []).map((l) => {
    const m = l.metrics
    const paceMin = m.seconds && m.meters && m.meters > 0 ? Number(((m.seconds / 60) / (m.meters / 1000)).toFixed(2)) : null
    const kmh = m.speed != null ? Number((m.speed * 3.6).toFixed(1)) : null
    return {
      name: String(l.lap),
      hr: m.heartRate ? Math.round(m.heartRate) : null,
      maxHr: m.maxHR ? Math.round(m.maxHR) : null,
      pace: paceMin,
      speed: kmh,
      meters: m.meters,
      seconds: m.seconds,
      elevation: m.elevation,
    }
  })
  return (
    <Modal title={a?.title ?? 'Actividad'} close={close} wide>
      {!a ? (
        <Pending error={error} />
      ) : (
        <>
          <p>
            {meta(a.sport)[0]} · {date(a.day, { dateStyle: 'long' })} {a.localTime.slice(0, 5)}
          </p>
          <div className="detail detail-3">
            {(
              [
                ['Tiempo', a.seconds == null ? null : duration(a.seconds), ''],
                ['Distancia', a.meters == null ? null : num(a.meters / 1000, 2), ' km'],
                isPaceSport
                  ? ['Ritmo medio', avgPace, '']
                  : ['Velocidad media', a.speed == null ? null : num(a.speed * 3.6, 1), ' km/h'],
                ['Desnivel positivo', a.elevation, ' m'],
                ['Energía', a.calories, ' kcal'],
                ['FC media', a.heartRate, ' ppm'],
                ['FC máxima', a.maxHR, ' ppm'],
                ['Velocidad media', a.speed == null ? null : num(a.speed * 3.6, 1), ' km/h'],
                ['Potencia media', a.power, ' W'],
                ['Carga', a.load, ''],
                ['TSS', a.tss, ''],
                ...(ins?.vo2 != null ? [['VO₂ máx.', ins.vo2, ' ml/kg/min'] as const] : []),
                ...(ins?.aerobic != null ? [['TE Aeróbico', ins.aerobic, ' / 5'] as const] : []),
                ...(ins?.anaerobic != null ? [['TE Anaeróbico', ins.anaerobic, ' / 5'] as const] : []),
                ...(ins?.threshold != null ? [['Umbral LTHR', ins.threshold, ' ppm'] as const] : []),
              ] as const
            ).map(([k, v, u]) => (
              <div key={k}>
                <small>{k}</small>
                {v == null ? '—' : (typeof v === 'number' ? num(v, 1) : v) + u}
              </div>
            ))}
          </div>

          {zoneTotal > 0 && (
            <>
              <hr />
              <h3 className="detail-sub">Zonas cardíacas · {duration(zoneTotal)}</h3>
              <div className="zone-array">
                {zoneColors.map((color, i) => {
                  const sec = zones[i] ?? 0
                  const pct = zoneTotal ? (sec * 100) / zoneTotal : 0
                  return (
                    <div key={i}>
                      <strong style={{ color }}>Z{i + 1}</strong>
                      <span>{sec ? duration(sec) : '—'}</span>
                      <div className="track">
                        <div style={{ background: color, width: pct + '%' }} />
                      </div>
                      <span>{sec ? num(pct) + ' %' : '—'}</span>
                    </div>
                  )
                })}
              </div>
            </>
          )}

          {lapPoints.length > 0 && (
            <>
              <hr />
              <div className="detail-charts">
                {lapPoints.some((p) => p.hr != null) && (
                  <div>
                    <h3 className="detail-sub">Frecuencia cardíaca por vuelta (ppm)</h3>
                    <div className="detail-plot">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={lapPoints} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid vertical={false} stroke="#ffffff1a" strokeDasharray="3 4" />
                          <XAxis dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis domain={['auto', 'auto']} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Area type="monotone" dataKey="hr" name="FC media" stroke="#ff9aac" fill="#ff9aac28" strokeWidth={2} isAnimationActive={false} />
                          <Area type="monotone" dataKey="maxHr" name="FC máx." stroke="#ffda79" fill="transparent" strokeDasharray="4 4" strokeWidth={1.5} isAnimationActive={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
                {lapPoints.some((p) => (isPaceSport ? p.pace != null : p.speed != null)) && (
                  <div>
                    <h3 className="detail-sub">{isPaceSport ? 'Ritmo por vuelta (min/km)' : 'Velocidad por vuelta (km/h)'}</h3>
                    <div className="detail-plot">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={lapPoints} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid vertical={false} stroke="#ffffff1a" strokeDasharray="3 4" />
                          <XAxis dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <YAxis domain={['auto', 'auto']} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                          <Tooltip contentStyle={tooltipStyle} cursor={false} />
                          <Bar
                            dataKey={isPaceSport ? 'pace' : 'speed'}
                            name={isPaceSport ? 'min/km' : 'km/h'}
                            fill="#64e5ff"
                            radius={[4, 4, 0, 0]}
                            isAnimationActive={false}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
              <div className="lap-table">
                <div className="lap-head">
                  <span>Vuelta</span>
                  <span>Distancia</span>
                  <span>Tiempo</span>
                  <span>{isPaceSport ? 'Ritmo' : 'Vel.'}</span>
                  <span>FC</span>
                </div>
                {lapPoints.map((l) => (
                  <div className="lap-row" key={l.name}>
                    <span>#{l.name}</span>
                    <span>{l.meters != null ? num(l.meters / 1000, 2) + ' km' : '—'}</span>
                    <span>{l.seconds != null ? formatClockShort(l.seconds) : '—'}</span>
                    <span>
                      {isPaceSport
                        ? formatPace(l.seconds, l.meters) ?? '—'
                        : l.speed != null
                          ? num(l.speed, 1) + ' km/h'
                          : '—'}
                    </span>
                    <span>{l.hr != null ? l.hr + ' ppm' : '—'}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {ins?.splits && ins.splits.some((s) => s && s > 0) && (
            <>
              <hr />
              <h3 className="detail-sub">Mejores parciales de la sesión</h3>
              <div className="detail detail-3">
                {['1 km', '5 km', '10 km', 'Media maratón', 'Maratón'].map((label, i) =>
                  ins.splits[i] ? (
                    <div key={label}>
                      <small>{label}</small>
                      {formatClockShort(ins.splits[i]!)}
                    </div>
                  ) : null,
                )}
              </div>
            </>
          )}

          <small className="mt-4">
            Fuente ·{' '}
            {a.provider === 'garmin'
              ? 'Garmin Connect'
              : a.provider === 'strava'
                ? 'Strava'
                : a.provider === 'demo'
                  ? 'Demostración'
                  : 'Manual'}
            {lapPoints.length ? ` · ${lapPoints.length} vueltas cargadas` : ''}
          </small>
        </>
      )}
    </Modal>
  )
}
export function SportOptions() {
  return sports.map((s) => (
    <option key={s} value={s}>
      {meta(s)[0]}
    </option>
  ))
}
export function Select({
  label,
  icon,
  value,
  set,
  children,
}: {
  label: string
  icon?: React.ReactNode
  value: string
  set: (v: string) => void
  children: React.ReactNode
}) {
  return (
    <label className="select">
      {icon}
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {children}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
export const periods = [
  'Año actual',
  'Hoy',
  'Últimos 7 días',
  'Últimos 30 días',
  'Últimos 90 días',
  'Año anterior',
  'Personalizado',
]
export function periodRange(period: string) {
  const end = today(),
    year = Number(end.slice(0, 4))
  if (period === periods[5]) return { from: year - 1 + '-01-01', to: year - 1 + '-12-31' }
  return {
    from: period === periods[0] ? year + '-01-01' : shift(end, 1 - (Number(period.split(' ')[1]) || 1)),
    to: end,
  }
}
