import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Activity, BedDouble, ChevronDown, ChevronLeft, ChevronRight, HeartPulse, Moon, Plus, Sparkles } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '@cumbre/ui'
import { today, shift } from '@cumbre/types'
import { api, date, Modal, num, Pending, Select, useData } from './shared'
import { cyan, lime, pink, tooltip, violet } from './kpis'

type SleepScoreFactor = {
  qualifier: string | null
  value: number | null
  optimalStart: number | null
  optimalEnd: number | null
}
type SleepMetrics = {
  breathingVariation: string | null
  restlessMoments: number | null
  avgNightHR: number | null
  bodyBatteryChange: number | null
  avgSpO2: number | null
  minSpO2: number | null
  avgRespiration: number | null
}
type SleepCoach = {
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
type SleepPhases = { deep?: number; light?: number; rem?: number; awake?: number; coach?: SleepCoach }

const sleepLabels: Record<string, string> = {
  EXCELLENT: 'Excelente',
  GOOD: 'Buena',
  FAIR: 'Aceptable',
  POOR: 'Baja',
  MINIMAL: 'Mínimo',
  LOW: 'Bajo',
  MODERATE: 'Moderado',
  HIGH: 'Alto',
  NONE: 'Ninguno',
  INCREASING: 'Deficiente',
  DECREASING: 'Favorable',
  NO_CHANGE: 'Equilibrado',
  SHORT_SLEEP: 'Patrón de sueño corto',
  HIGH_STRAIN: 'Tensión alta',
  MODERATE_STRAIN: 'Tensión moderada',
  LOW_STRAIN: 'Tensión baja',
  RECOVERY: 'Recuperación',
  BALANCED: 'Equilibrado',
  UNBALANCED: 'Desequilibrado',
  POSITIVE_CONTINUOUS: 'Sueño continuo y positivo',
  POSITIVE_LONG_AND_DEEP: 'Sueño largo y profundo',
  POSITIVE_DEEP: 'Sueño profundo y reparador',
  POSITIVE_REM: 'Buena fase REM',
  POSITIVE_SHORT_AND_CONTINUOUS: 'Más corto de lo ideal, continuo',
  POSITIVE_NO_INTERRUPTION: 'Continuo, sin interrupciones',
  NEGATIVE_RESTLESS: 'Sueño inquieto',
  NEGATIVE_SHORT: 'Duración insuficiente',
  NEGATIVE_LONG: 'Demasiado largo',
  NEGATIVE_FRAGMENTED: 'Sueño fragmentado',
  NEGATIVE_HIGH_STRESS: 'Estrés elevado durante la noche',
}

function translateInsight(key?: string | null) {
  if (!key) return null
  if (sleepLabels[key]) return sleepLabels[key]
  const u = key.toUpperCase()
  if (u.includes('HARD_EXERCISE') && u.includes('FAIR_SLEEP')) {
    return 'Pese a la intensidad del entrenamiento de ayer, tu descanso fue aceptable. Intenta relajarte antes de dormir para recuperar mejor.'
  }
  if (u.includes('HARD_EXERCISE') && u.includes('GOOD_SLEEP')) {
    return 'Gran recuperación pese al esfuerzo intenso del entrenamiento de ayer.'
  }
  if (u.includes('HARD_EXERCISE') && u.includes('POOR_SLEEP')) {
    return 'La carga intensa de ayer afectó a la calidad del sueño. Prioriza el descanso hoy.'
  }
  if (u.includes('STRENUOUS') && u.includes('DAY')) {
    return 'Día muy exigente físicamente; conviene alargar el descanso y facilitar la relajación nocturna.'
  }
  if (u.includes('HIGH_STRESS')) {
    return 'El nivel de estrés nocturno fue elevado. Prueba una rutina tranquila antes de acostarte.'
  }
  if (u.includes('SHORT_SLEEP')) {
    return 'Has dormido menos de lo necesario; una noche más larga ayudará a tu recuperación.'
  }
  if (u.includes('POSITIVE_CONTINUOUS')) {
    return 'Has dormido de forma continua, con pocas interrupciones.'
  }
  return key.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

const factorNames: Record<string, string> = {
  totalDuration: 'Duración total',
  stress: 'Estrés nocturno',
  awakeCount: 'Despertares',
  remPercentage: 'Sueño REM',
  restlessness: 'Inquietud',
  lightPercentage: 'Sueño ligero',
  deepPercentage: 'Sueño profundo',
}

function labelKey(key?: string | null) {
  if (!key) return null
  return sleepLabels[key] ?? key.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

function formatMinsCompact(mins: number | null) {
  if (mins == null) return '—'
  const h = Math.floor(Math.abs(mins) / 60)
  const m = Math.round(Math.abs(mins) % 60)
  const sign = mins < 0 ? '-' : ''
  if (h === 0) return `${sign}${m}m`
  if (m === 0) return `${sign}${h}h`
  return `${sign}${h}h ${m}m`
}

function PhaseDonut({
  deep,
  light,
  rem,
  awake,
}: {
  deep: number
  light: number
  rem: number
  awake: number
}) {
  const total = deep + light + rem + awake
  if (!total) return null
  const r = 64
  const c = 2 * Math.PI * r
  const segs = [
    { val: deep, color: '#3b82f6' },
    { val: light, color: '#60a5fa' },
    { val: rem, color: '#d946ef' },
    { val: awake, color: '#fb7185' },
  ]
  const totalMin = deep + light + rem
  let offset = 0
  return (
    <div className="sleep-donut">
      <svg viewBox="0 0 160 160" aria-label="Fases del sueño">
        <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
        {segs.map((s, i) => {
          const dash = (s.val / total) * c
          const el = (
            <circle
              key={i}
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="10"
              strokeDasharray={`${Math.max(0, dash - 2)} ${c}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 80 80)"
            />
          )
          offset += dash
          return el
        })}
      </svg>
      <div className="sleep-donut-center">
        <strong>{formatMinsCompact(totalMin)}</strong>
        <small>Total dormidas</small>
      </div>
    </div>
  )
}
type SleepSummary = {
  nights: {
    day: string
    hours: number | null
    score: number | null
    phases?: SleepPhases | null
    hrv: number | null
    bodyBattery?: number | null
    stress?: number | null
    restHR?: number | null
  }[]
  hrvs: { day: string; hrv: number | null }[]
  health?: { day: string; bodyBattery: number | null; stress: number | null; restHR: number | null }[]
  buckets: {
    label: string
    nights: number
    sessions: number
    avgHrv: number | null
    avgTss: number | null
    avgLoad: number | null
    avgHr: number | null
    avgSpeed: number | null
    avgPower: number | null
  }[]
}

function formatHours(h: number | null) {
  if (h == null) return '—'
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  return `${hrs} h ${String(mins).padStart(2, '0')} min`
}

function paceFromSpeed(speed: number | null) {
  if (!speed || speed <= 0.3) return '—'
  const sec = Math.round(1000 / speed)
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km`
}

export function Sleep() {
  const { data, error } = useData<SleepSummary>('sleep/summary')
  const [modal, setModal] = useState(false)
  const [days, setDays] = useState('7')
  const [end, setEnd] = useState(today)
  const [tab, setTab] = useState<'score' | 'coach'>('score')
  const [factorsOpen, setFactorsOpen] = useState(false)
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (f: FormData) => {
      const deep = f.get('deep') ? Number(f.get('deep')) : undefined
      const light = f.get('light') ? Number(f.get('light')) : undefined
      const rem = f.get('rem') ? Number(f.get('rem')) : undefined
      const awake = f.get('awake') ? Number(f.get('awake')) : undefined
      const hasPhases = [deep, light, rem, awake].some((v) => v != null)
      return api('sleep', 'POST', {
        day: String(f.get('day')),
        hours: Number(f.get('hours')),
        score: f.get('score') ? Number(f.get('score')) : null,
        ...(hasPhases ? { phases: { deep, light, rem, awake } } : {}),
      })
    },
    onSuccess: async () => {
      setModal(false)
      await cache.invalidateQueries({ queryKey: ['sleep/summary'] })
    },
  })

  if (!data) return <Pending error={error} />

  const spanDays = days === 'all' ? 365 : Number(days)
  const from = days === 'all' ? '1900-01-01' : shift(end, 1 - spanDays)
  const validNights = data.nights.filter((n) => n.hours != null && n.day >= from && n.day <= end)
  const lastNight = data.nights.filter((n) => n.hours != null).at(-1)
  const last7 = data.nights.filter((n) => n.hours != null).slice(-7)
  const avg7 = last7.length ? last7.reduce((s, n) => s + (n.hours ?? 0), 0) / last7.length : null
  const validHrvs = data.hrvs.filter((h) => h.hrv != null && h.day >= from && h.day <= end)
  const lastHrv = data.hrvs.filter((h) => h.hrv != null).at(-1)
  const lastHealth = (data.health ?? []).filter((h) => h.bodyBattery != null || h.restHR != null).at(-1)
  const latestCoach = [...data.nights].reverse().find((n) => n.phases?.coach?.nextNeedMin || n.phases?.coach?.needMin)?.phases?.coach
  const coachTargetMin = latestCoach?.nextNeedMin ?? latestCoach?.needMin ?? null
  const bestBucket = [...data.buckets]
    .filter((b) => b.sessions > 0 && (b.avgTss != null || b.avgLoad != null || b.avgHrv != null))
    .sort((a, b) => (b.avgTss ?? b.avgLoad ?? b.avgHrv ?? 0) - (a.avgTss ?? a.avgLoad ?? a.avgHrv ?? 0))[0]
  const latestWithPhases = [...validNights].reverse().find((n) => n.phases && ((n.phases.deep ?? 0) + (n.phases.light ?? 0) + (n.phases.rem ?? 0) > 0))
  const phaseTotal = latestWithPhases?.phases
    ? (latestWithPhases.phases.deep ?? 0) + (latestWithPhases.phases.light ?? 0) + (latestWithPhases.phases.rem ?? 0) + (latestWithPhases.phases.awake ?? 0)
    : 0

  return (
    <div className="stack">
      <div className="insight-banner">
        <div>
          <p className="eyebrow">Descanso, HRV y rendimiento deportivo</p>
          <h2 className="insight-title">
            {bestBucket ? (
              <>
                Mejor respuesta con <span>{bestBucket.label}</span> de sueño.
              </>
            ) : (
              <>
                Sueño y recuperación. <span>Sincroniza Garmin o registra tus horas.</span>
              </>
            )}
          </h2>
          <small>
            {days === 'all' ? 'Todo el historial' : `${date(from)} – ${date(end, { dateStyle: 'medium' })}`} ·{' '}
            {validNights.length} noches · {validHrvs.length} lecturas HRV.
          </small>
        </div>
        <div className="sleep-controls">
          <div className="sleep-nav-group">
            {days !== 'all' && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Periodo anterior"
                onClick={() => setEnd(shift(end, -spanDays))}
              >
                <ChevronLeft />
              </Button>
            )}
            <Select label="Periodo de sueño" value={days} set={setDays}>
              <option value="7">Semana (7 días)</option>
              <option value="30">30 días</option>
              <option value="90">90 días</option>
              <option value="all">Todo</option>
            </Select>
            {days !== 'all' && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Periodo siguiente"
                disabled={end >= today()}
                onClick={() => setEnd([today(), shift(end, spanDays)].sort()[0])}
              >
                <ChevronRight />
              </Button>
            )}
          </div>
          <Button className="sleep-add-btn" onClick={() => setModal(true)}>
            <Plus size={16} /> Registrar sueño
          </Button>
        </div>
      </div>

      <div className="stats">
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Moon size={19} color={cyan} /> Última noche
          </div>
          <strong>{lastNight ? formatHours(lastNight.hours) : '—'}</strong>
          <small>
            {lastNight ? date(lastNight.day, { dateStyle: 'medium' }) : 'Sin datos'}
            {lastNight?.score != null ? ` · Nota ${lastNight.score}/100` : ''}
          </small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <BedDouble size={19} color={violet} /> Entrenador del sueño
          </div>
          <strong>{coachTargetMin != null ? formatHours(coachTargetMin / 60) : formatHours(avg7)}</strong>
          <small>
            {coachTargetMin != null
              ? latestCoach?.baselineMin
                ? `Base ${formatHours(latestCoach.baselineMin / 60)}`
                : 'Recomendado hoy'
              : `Media 7d (${last7.length} noches)`}
          </small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <HeartPulse size={19} color={pink} /> HRV y FCR
          </div>
          <strong>{lastHrv?.hrv != null ? num(lastHrv.hrv) : '—'} <em>ms</em></strong>
          <small>
            {lastHealth?.restHR != null ? `FCR ${num(lastHealth.restHR)} ppm` : lastHrv ? date(lastHrv.day, { dateStyle: 'medium' }) : 'Pendiente'}
          </small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Sparkles size={19} color={lime} /> Body Battery y Rango
          </div>
          <strong>{lastHealth?.bodyBattery != null ? num(lastHealth.bodyBattery) : bestBucket ? bestBucket.label : '—'}</strong>
          <small>
            {lastHealth?.stress != null ? `Estrés ${num(lastHealth.stress)} · ` : ''}
            {bestBucket ? `Óptimo ${bestBucket.label}` : 'Registra más noches'}
          </small>
        </section>
      </div>

      <div className="columns">
        <section className="glass">
          <h2>
            <Activity /> Rendimiento según horas de sueño
          </h2>
          <div className="history">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.buckets.map((b) => ({
                  label: b.label,
                  tss: b.avgTss != null ? Number(b.avgTss.toFixed(1)) : b.avgLoad != null ? Number(b.avgLoad.toFixed(1)) : 0,
                  hrv: b.avgHrv != null ? Number(b.avgHrv.toFixed(1)) : 0,
                }))}
                margin={{ top: 12, right: 16, left: -12, bottom: 0 }}
              >
                <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="3 5" />
                <XAxis dataKey="label" tick={{ fill: '#cbd5e1', fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} width={45} />
                <Tooltip contentStyle={tooltip} cursor={false} />
                <Bar dataKey="tss" name="TSS / Carga media" fill={cyan} radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="hrv" name="HRV medio (ms)" fill={violet} radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="sleep-buckets">
            {data.buckets.map((b) => (
              <div className="sleep-bucket" key={b.label}>
                <strong>{b.label}</strong>
                <small>{b.nights} noches · {b.sessions} entrenos</small>
                <div className="between mt-2">
                  <small>TSS {b.avgTss != null ? num(b.avgTss, 0) : '—'}</small>
                  <small>HRV {b.avgHrv != null ? num(b.avgHrv, 0) + ' ms' : '—'}</small>
                </div>
                <div className="between">
                  <small>Ritmo {paceFromSpeed(b.avgSpeed)}</small>
                  <small>FC {b.avgHr != null ? num(b.avgHr, 0) + ' ppm' : '—'}</small>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="glass">
          <h2>
            <Moon /> Evolución de sueño y HRV
          </h2>
          {validNights.length > 0 ? (
            <div className="history">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={validNights} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="3 5" />
                  <XAxis dataKey="day" tickFormatter={(v) => date(v)} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={20} />
                  <YAxis domain={[0, 12]} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip labelFormatter={(v) => date(String(v), { dateStyle: 'medium' })} formatter={(v) => num(Number(v), 1) + ' h'} contentStyle={tooltip} />
                  <Area type="monotone" dataKey="hours" name="Horas de sueño" stroke={violet} fill={violet + '33'} strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="mt-4">Sin noches registradas aún. Sincroniza Garmin o pulsa «+ Registrar sueño».</p>
          )}
          {validHrvs.length > 0 && (
            <div className="history mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={validHrvs} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#ffffff20" strokeDasharray="3 5" />
                  <XAxis dataKey="day" tickFormatter={(v) => date(v)} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={20} />
                  <YAxis domain={['auto', 'auto']} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip labelFormatter={(v) => date(String(v), { dateStyle: 'medium' })} formatter={(v) => num(Number(v), 0) + ' ms'} contentStyle={tooltip} />
                  <Area type="monotone" dataKey="hrv" name="HRV nocturno" stroke={lime} fill={lime + '28'} strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {latestWithPhases?.phases && phaseTotal > 0 && (() => {
        const ph = latestWithPhases.phases!
        const ch = ph.coach ?? latestCoach
        const deep = ph.deep ?? 0
        const light = ph.light ?? 0
        const rem = ph.rem ?? 0
        const awake = ph.awake ?? 0
        const m = ch?.metrics
        const coachTarget = ch?.nextNeedMin ?? ch?.needMin ?? null
        const coachBase = ch?.baselineMin ?? null
        const coachDelta = coachTarget != null && coachBase != null ? coachTarget - coachBase : null
        const factors = Object.entries(ch?.scoreFactors ?? {})
        const metricRows = [
          ['Variaciones en la respiración', labelKey(m?.breathingVariation)],
          ['Momentos de inquietud', m?.restlessMoments != null ? String(m.restlessMoments) : null],
          ['FC media nocturna', m?.avgNightHR != null ? `${num(m.avgNightHR, 0)} ppm` : null],
          ['FC en reposo', latestWithPhases.restHR != null ? `${num(latestWithPhases.restHR, 0)} ppm` : null],
          [
            'Cambio en Body Battery',
            m?.bodyBatteryChange != null
              ? `${m.bodyBatteryChange >= 0 ? '+' : ''}${num(m.bodyBatteryChange, 0)}`
              : null,
          ],
          ['SpO₂ media', m?.avgSpO2 != null ? `${num(m.avgSpO2, 0)} %` : null],
          ['SpO₂ mínima', m?.minSpO2 != null ? `${num(m.minSpO2, 0)} %` : null],
          ['Respiración media', m?.avgRespiration != null ? `${num(m.avgRespiration, 0)} brpm` : null],
        ].filter(([, v]) => v != null) as [string, string][]
        const basePct =
          coachBase && coachTarget
            ? Math.min(100, Math.round((coachBase / Math.max(coachBase, coachTarget)) * 100))
            : 80
        return (
          <section className="glass">
            <div className="between flex-wrap gap-3">
              <h2>
                <BedDouble /> Detalle de sueño · {date(latestWithPhases.day, { weekday: 'long', day: 'numeric', month: 'short' })}
              </h2>
            </div>

            <div className="sleep-tabs mt-4">
              <button type="button" aria-pressed={tab === 'score'} onClick={() => setTab('score')}>
                Puntuación de sueño
              </button>
              <button type="button" aria-pressed={tab === 'coach'} onClick={() => setTab('coach')}>
                Entrenador de sueño
              </button>
            </div>

            {tab === 'score' ? (
              <div className="sleep-detail-body">
                <div className="sleep-score-top">
                  <div className="sleep-score-hero">
                    <strong>{latestWithPhases.score ?? '—'}</strong>
                    <small>/ 100 · Puntuación</small>
                  </div>
                  <div className="sleep-score-meta">
                    <div>
                      <strong>{labelKey(ch?.scoreQualifier) ?? '—'}</strong>
                      <small>Calidad</small>
                    </div>
                    <div>
                      <strong>{formatMinsCompact(deep + light + rem)}</strong>
                      <small>Duración</small>
                    </div>
                  </div>
                </div>

                {(ch?.scoreFeedback || ch?.scoreInsight) && (
                  <div className="sleep-insight-box">
                    {ch.scoreFeedback && <strong>{translateInsight(ch.scoreFeedback)}</strong>}
                    {ch.scoreInsight && <p>{translateInsight(ch.scoreInsight)}</p>}
                  </div>
                )}

                {factors.length > 0 && (
                  <div className="sleep-factors-wrap">
                    <button
                      type="button"
                      className="sleep-factors-toggle"
                      aria-expanded={factorsOpen}
                      onClick={() => setFactorsOpen((v) => !v)}
                    >
                      <span>Factores de puntuación del sueño</span>
                      <ChevronDown size={16} className={factorsOpen ? 'rotate-180' : ''} />
                    </button>
                    {factorsOpen && (
                      <div className="sleep-factor-grid">
                        {factors.map(([k, f]) => (
                          <div key={k} className="sleep-factor-item">
                            <small>{factorNames[k] ?? k}</small>
                            <strong>{labelKey(f.qualifier) ?? (f.value != null ? num(f.value, 0) : '—')}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="sleep-phases-split">
                  <PhaseDonut deep={deep} light={light} rem={rem} awake={awake} />
                  <div className="sleep-phase-legend">
                    {(
                      [
                        ['Profundo', deep, '#3b82f6'],
                        ['Ligero', light, '#60a5fa'],
                        ['MOR (REM)', rem, '#d946ef'],
                        ['Despierto', awake, '#fb7185'],
                      ] as const
                    ).map(([label, mins, color]) => (
                      <div key={label} className="sleep-phase-row">
                        <strong>{formatMinsCompact(mins)}</strong>
                        <small>
                          <i style={{ background: color }} /> {label}
                        </small>
                      </div>
                    ))}
                  </div>
                </div>

                {metricRows.length > 0 && (
                  <div className="sleep-metrics-section">
                    <h3>Métricas de sueño</h3>
                    <div className="sleep-metrics-list">
                      {metricRows.map(([label, val]) => (
                        <div key={label} className="sleep-metric-row">
                          <strong>{val}</strong>
                          <small>{label}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="sleep-detail-body">
                <div className="sleep-coach-hero">
                  <strong>{formatMinsCompact(coachTarget)}</strong>
                  <small>Recomendado</small>
                </div>

                {coachBase != null && coachTarget != null && (
                  <div className="sleep-coach-bar-wrap">
                    <div className="sleep-coach-bar-labels">
                      <span>Base: {formatMinsCompact(coachBase)}</span>
                      <span>Objetivo: {formatMinsCompact(coachTarget)}</span>
                    </div>
                    <div className="sleep-coach-bar">
                      <div className="sleep-coach-hatch" style={{ width: '100%' }} />
                      {coachDelta != null && coachDelta > 0 && (
                        <div
                          className="sleep-coach-delta"
                          style={{ left: `${basePct}%`, width: `${100 - basePct}%` }}
                        />
                      )}
                    </div>
                    {coachDelta != null && coachDelta !== 0 && (
                      <small className="sleep-coach-delta-text">
                        {coachDelta > 0 ? '+' : ''}
                        {formatMinsCompact(coachDelta)} respecto a tu valor de referencia
                      </small>
                    )}
                  </div>
                )}

                <div className="sleep-coach-factors">
                  <div className="sleep-coach-factor">
                    <div>
                      <strong>Historial de sueño</strong>
                      <small>{labelKey(ch?.nextFeedback ?? ch?.sleepNeedFeedback) ?? 'Evaluación según tus últimas noches'}</small>
                    </div>
                    <span>{labelKey(ch?.nextSleepHistoryAdjustment ?? ch?.sleepHistoryAdjustment) ?? '—'}</span>
                  </div>
                  <div className="sleep-coach-factor">
                    <div>
                      <strong>Historial de actividades</strong>
                      <small>{labelKey(ch?.trainingFeedback ?? ch?.sleepNeedTrainingFeedback) ?? 'Carga y tensión reciente'}</small>
                    </div>
                    <span>{labelKey(ch?.nextActivityAdjustment ?? ch?.activityAdjustment) ?? '—'}</span>
                  </div>
                  {(ch?.hrvAdjustment || ch?.sleepNeedHrvAdjustment) && (
                    <div className="sleep-coach-factor">
                      <div>
                        <strong>Ajuste por HRV</strong>
                        <small>Respuesta del sistema nervioso autónomo</small>
                      </div>
                      <span>{labelKey(ch.hrvAdjustment ?? ch.sleepNeedHrvAdjustment)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )
      })()}

      <section className="glass">
        <h2>
          <Moon /> Registro de noches ({validNights.length})
        </h2>
        {validNights.length === 0 ? (
          <p className="mt-4">Sin noches registradas en este periodo.</p>
        ) : (
          <div className="week-list">
            {[...validNights].reverse().map((n) => {
              const ph = n.phases
              const phaseText = ph
                ? [
                    ph.deep != null && `Profundo ${ph.deep}m`,
                    ph.light != null && `Ligero ${ph.light}m`,
                    ph.rem != null && `REM ${ph.rem}m`,
                    ph.awake != null && `Despierto ${ph.awake}m`,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : ''
              return (
                <div className="week-row" key={n.day}>
                  <i style={{ background: (n.hours ?? 0) >= 8 ? lime : (n.hours ?? 0) >= 7 ? cyan : pink }} />
                  <div className="min-w-0">
                    <strong className="block truncate">
                      {date(n.day, { weekday: 'long', day: 'numeric', month: 'long' })}
                    </strong>
                    <small>
                      {n.hrv != null ? `HRV ${num(n.hrv)} ms` : 'Sin HRV'}
                      {n.score != null ? ` · Puntuación ${n.score}/100` : ''}
                      {phaseText ? ` · ${phaseText}` : ''}
                    </small>
                  </div>
                  <span>{formatHours(n.hours)}</span>
                </div>
              )
            })}
          </div>
        )}
        <small className="mt-3">
          Sincronizado desde Garmin Connect (duración, puntuación, HRV y fases Profundo / Ligero / REM / Despierto).
        </small>
      </section>

      {modal && (
        <Modal title="Registrar sueño" close={() => setModal(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate(new FormData(e.currentTarget))
            }}
          >
            <label>
              Fecha (mañana al despertar)
              <input name="day" type="date" required defaultValue={today()} max={today()} />
            </label>
            <div className="pair">
              <label>
                Horas dormidas
                <input name="hours" type="number" step="0.1" min="0.5" max="20" required defaultValue="7.5" />
              </label>
              <label>
                Puntuación (opcional, 1–100)
                <input name="score" type="number" min="1" max="100" placeholder="82" />
              </label>
            </div>
            <div className="pair">
              <label>
                Profundo (min, opcional)
                <input name="deep" type="number" min="0" max="1200" placeholder="90" />
              </label>
              <label>
                Ligero (min, opcional)
                <input name="light" type="number" min="0" max="1200" placeholder="240" />
              </label>
            </div>
            <div className="pair">
              <label>
                REM (min, opcional)
                <input name="rem" type="number" min="0" max="1200" placeholder="110" />
              </label>
              <label>
                Despierto (min, opcional)
                <input name="awake" type="number" min="0" max="1200" placeholder="15" />
              </label>
            </div>
            <Button disabled={save.isPending}>Guardar sueño</Button>
            {save.error && <p role="alert">{save.error.message}</p>}
          </form>
        </Modal>
      )}
    </div>
  )
}
