import { useState } from 'react'
import { Activity, Summary, span, shift, monday, Totals } from '@cumbre/types'
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Pie,
  PieChart,
} from 'recharts'
import {
  Timer,
  Route,
  MountainSnow,
  Activity as Pulse,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  ChevronLeft,
  ChartNoAxesCombined,
  ChartPie,
  Search,
} from 'lucide-react'
import { Link } from 'wouter'
import { Button } from '@cumbre/ui'
import { useData, num, Rows, date, meta, Pending, Select, duration } from './shared'
type Props = { query: string; open: (id: string) => void }
const cards = [
  ['seconds', 'Tiempo total', Timer, '#64e5ff'],
  ['count', 'Actividades', Pulse, '#b3a0ff'],
  ['meters', 'Distancia', Route, '#c3ef89'],
  ['elevation', 'Desnivel positivo', MountainSnow, '#ffb083'],
] as const
const show = (n: number | null, k: keyof Totals) =>
  n === null
    ? '—'
    : k === 'seconds'
      ? num(n / 3600, 1) + ' h'
      : k === 'meters'
        ? num(n / 1000, 1) + ' km'
        : num(n) + (k === 'elevation' ? ' m' : '')
function Stats({ data }: { data: Summary }) {
  return (
    <div className="stats">
      {cards.map(([k, label, Icon, color]) => {
        const a = data.current[k],
          b = data.previous[k]
        const diff = b && a != null ? (a / b - 1) * 100 : null
        const points = data.buckets.map((r) => r[k] ?? 0)
        const max = Math.max(...points, 1)
        const path = points
          .map(
            (v, i) =>
              (i ? 'L' : 'M') + (i * 100) / (points.length - 1 || 1) + ' ' + (34 - (v * 30) / max),
          )
          .join(' ')
        return (
          <section className="glass stat" key={k}>
            <div className="flex items-center gap-2">
              <Icon size={19} color={color} />
              {label}
            </div>
            <strong>
              {a === null ? (
                '—'
              ) : k === 'seconds' ? (
                <>
                  {num(Math.floor(a / 3600))}
                  <em> h </em>
                  {Math.floor(a / 60) % 60}
                  <em> min</em>
                </>
              ) : (
                <>
                  {num(k === 'meters' ? a / 1000 : a)}
                  <em>{k === 'meters' ? ' km' : k === 'elevation' ? ' m' : ''}</em>
                </>
              )}
            </strong>
            <div className="between">
              <small
                className={diff == null ? '' : diff < 0 ? 'negative' : 'positive'}
                title="Frente al periodo anterior"
              >
                {diff === null ? (
                  'Sin datos previos'
                ) : (
                  <>
                    {diff < 0 ? <ArrowDownRight size={15} /> : <ArrowUpRight size={15} />}
                    {num(Math.abs(diff), 1)} %
                  </>
                )}
              </small>
              {points.length > 1 && a !== null && (
                <svg viewBox="0 0 100 40" className="spark" preserveAspectRatio="none" aria-hidden>
                  <defs>
                    <linearGradient id={k} x2="0" y2="1">
                      <stop stopColor={color} stopOpacity=".35" />
                      <stop offset="1" stopColor={color} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={path + 'L100 40H0Z'} fill={'url(#' + k + ')'} />
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeLinejoin="round"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
function Volume({ data }: { data: Summary }) {
  const [metric, set] = useState('seconds')
  const field = metric as keyof Totals
  const rows = data.buckets.map((b) => ({
    label: b.label.length === 7 ? date(b.label + '-01', { month: 'short' }) : date(b.label),
    value:
      b[field] == null && b.count
        ? null
        : (b[field] ?? 0) / (field === 'seconds' ? 3600 : field === 'meters' ? 1000 : 1),
  }))
  const unit =
    field === 'seconds' ? ' h' : field === 'meters' ? ' km' : field === 'elevation' ? ' m' : ''
  return (
    <section className="glass chart">
      <div className="between">
        <h2>
          <ChartNoAxesCombined />
          Volumen de entrenamiento
        </h2>
        <Select label="Métrica" value={metric} set={set}>
          {cards.map(([k, s]) => (
            <option key={k} value={k}>
              {k === 'seconds' ? 'Tiempo' : s}
            </option>
          ))}
        </Select>
      </div>
      {data.current[field] === null ? (
        <p>No disponible</p>
      ) : (
        <div className="plot">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 10, right: 17, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="fade" x2="0" y2="1">
                  <stop stopColor="#64e5ff" stopOpacity=".4" />
                  <stop offset="1" stopColor="#64e5ff" stopOpacity="0" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#ffffff26" strokeDasharray="4 5" />
              <XAxis
                dataKey="label"
                tickMargin={11}
                minTickGap={12}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 12, fill: '#cbd5e1' }}
              />
              <YAxis
                width={63}
                tickFormatter={(v) => num(v, 1) + unit}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 12, fill: '#cbd5e1' }}
              />
              <Tooltip
                contentStyle={{ background: '#101e32', borderRadius: 14, border: 0 }}
                formatter={(v) => [num(Number(v), 1) + unit, cards.find((c) => c[0] === field)?.[1]]}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#64e5ff"
                fill="url(#fade)"
                strokeWidth={2.6}
                dot={{ fill: '#64e5ff', stroke: '#214556', r: 3.5 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
function Distribution({ data }: { data: Summary }) {
  const items = data.sports.map((s) => ({ ...s, fill: meta(s.sport)[1] }))
  return (
    <section className="glass">
      <h2>
        <ChartPie />
        Distribución por deporte
      </h2>
      <div className="distribution">
        <div className="donut">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                isAnimationActive={false}
                data={items}
                nameKey="sport"
                dataKey="count"
                innerRadius="76%"
                outerRadius="98%"
                stroke="none"
                paddingAngle={3}
                cornerRadius={5}
                startAngle={90}
                endAngle={-270}
              />
            </PieChart>
          </ResponsiveContainer>
          <div>
            <strong>{num(data.current.count)}</strong>
            <small>Actividades</small>
          </div>
        </div>
        <div className="legend">
          {items.map((s) => {
            const [label, color, Icon] = meta(s.sport)
            return (
              <div key={label} title={s.count + ' actividades · ' + show(s.seconds, 'seconds')}>
                <Icon size={19} color={color} />
                {label}
                <strong>{num((s.count / data.current.count) * 100)} %</strong>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
export function Heat({
  year,
  sport = '',
  select,
}: {
  year: number
  sport?: string
  select?: (day: string) => void
}) {
  const first = year + '-01-01',
    last = year + '-12-31'
  const { data, error } = useData<Record<string, number>>(
    'dashboard/yearly?from=' + first + '&to=' + last + (sport ? '&sport=' + sport : ''),
  )
  if (!data) {
    return error ? (
      <Pending error={error} />
    ) : (
      <div className="skel skel-bar" style={{ height: 112, borderRadius: 12 }} aria-busy="true" />
    )
  }
  return (
    <div className="overflow-auto">
      <div className="heat">
        {Array.from({ length: span(monday(first), last) }, (_, i) => {
          const d = shift(monday(first), i)
          const title = d + ' · ' + (data[d] || 0) + ' actividades'
          const style = {
            background:
              d < first ? 'transparent' : data[d] ? (data[d] > 1 ? '#abf7ff' : '#46bdce') : '#ffffff1c',
          }
          return select && d >= first ? (
            <button key={d} style={style} title={title} aria-label={title} onClick={() => select(d)} />
          ) : (
            <span key={d} style={style} title={title} />
          )
        })}
      </div>
    </div>
  )
}
export function Dashboard({ query, open }: Props) {
  const { data, error } = useData<Summary>('dashboard/summary?' + query)
  const params = new URLSearchParams(query)
  if (!data) return <Pending error={error} />
  const c = data.current
  if (!c.count)
    return (
      <section className="glass empty">
        <h2>Sin actividades en este periodo</h2>
        <p>Prueba otro filtro, registra un entrenamiento o conecta Garmin.</p>
        <Link href="/integrations">Ver integración</Link> ·{' '}
        <Link href="/calendar">Ir al calendario</Link>
      </section>
    )
  return (
    <div className="stack">
      <Stats data={data} />
      <div className="columns">
        <Volume data={data} />
        <Distribution data={data} />
      </div>
      <div className="columns">
        <section className="glass">
          <div className="between mb-3">
            <h2>Últimas actividades</h2>
            <Link className="more" href="/activities">
              Ver todas <ChevronRight size={15} />
            </Link>
          </div>
          <Rows items={data.recent} open={open} />
        </section>
        <section className="glass">
          <h2>Balance del periodo</h2>
          <div className="detail">
            {[
              ['Días activos', c.days],
              ['Media semanal', c.weekly === null ? '—' : duration(c.weekly)],
              ['Calorías', c.calories === null ? '—' : num(c.calories) + ' kcal'],
              ['Carga acumulada', c.load === null ? '—' : num(c.load)],
            ].map(([label, v]) => (
              <div key={label}>
                <small>{label}</small>
                {v}
              </div>
            ))}
          </div>
          <small>
            Variación frente a los {span(params.get('from')!, params.get('to')!)} días anteriores.{' '}
            {data.partial && 'Algunos totales solo incluyen las sesiones con datos.'}
          </small>
          <hr />
          <p>Recuperación · No disponible</p>
          <p>Objetivos · {data.goals.map((g) => g.title).join(', ') || 'Sin definir'}</p>
          <p>
            Competiciones ·{' '}
            {data.events.map((g) => g.title + ' ' + date(g.day)).join(', ') || 'Sin próximas citas'}
          </p>
        </section>
      </div>
      <section className="glass">
        <h2 className="mb-5">Actividad anual · {params.get('to')!.slice(0, 4)}</h2>
        <Heat year={Number(params.get('to')!.slice(0, 4))} sport={params.get('sport') ?? ''} />
      </section>
    </div>
  )
}
export function Activities({ query, open }: Props) {
  const [page, set] = useState(1),
    [search, find] = useState('')
  const { data, error } = useData<{ items: Activity[]; total: number }>(
    'activities?' + query + '&page=' + page + '&search=' + encodeURIComponent(search),
  )
  return (
    <section className="glass">
      <div className="between mb-5">
        <h2>{data?.total ?? '…'} sesiones</h2>
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Buscar actividad"
            placeholder="Buscar actividad"
            maxLength={120}
            value={search}
            onChange={(e) => {
              find(e.target.value)
              set(1)
            }}
          />
        </label>
      </div>
      {!data ? (
        error ? (
          <Pending error={error} />
        ) : (
          <div className="stack" aria-busy="true" aria-label="Cargando actividades">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skel skel-bar" style={{ height: 52, borderRadius: 12 }} />
            ))}
          </div>
        )
      ) : !data.items.length ? (
        <p>Sin resultados. Prueba otro filtro.</p>
      ) : (
        <>
          <Rows items={data.items} open={open} />
          <div className="between mt-5">
            <Button
              aria-label="Anterior"
              variant="outline"
              disabled={page <= 1}
              onClick={() => set(page - 1)}
            >
              <ChevronLeft />
            </Button>
            {page} / {Math.ceil(data.total / 20)}
            <Button
              aria-label="Siguiente"
              variant="outline"
              disabled={page * 20 >= data.total}
              onClick={() => set(page + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
