import { useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Activity as Pulse,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Flame,
  Gauge,
  HeartPulse,
  MountainSnow,
  RefreshCw,
  Route,
  Sparkles,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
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
import { type Activity, type Insights } from '@cumbre/types'
import { api, date, duration, meta, num, Pending, useData } from './shared'
import { FormattedMessage } from './ai-chat'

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

type SeriesPoint = {
  t: number
  meters: number | null
  hr: number | null
  speed: number | null
  elevation: number | null
  cadence: number | null
  power: number | null
  state?: number | null
}

type ExtendedSummary = {
  movingSeconds: number | null
  elapsedSeconds: number | null
  elevationLoss: number | null
  minElevation: number | null
  maxElevation: number | null
  maxSpeed: number | null
  avgMovingSpeed: number | null
  maxPower: number | null
  normalizedPower: number | null
  intensityFactor: number | null
  avgCadence: number | null
  maxCadence: number | null
  strideLength: number | null
  groundContactTime: number | null
  verticalOscillation: number | null
  verticalRatio: number | null
  moderateMinutes: number | null
  vigorousMinutes: number | null
  bmrCalories: number | null
  activeCalories: number | null
  waterMl: number | null
  bodyBatteryDiff: number | null
  trainingEffectLabel: string | null
  aerobicTrainingEffect?: number | null
  anaerobicTrainingEffect?: number | null
  runSeconds: number | null
  walkSeconds: number | null
  idleSeconds: number | null
  steps: number | null
}

type ZoneConfig = {
  sport: string
  floors: (number | null)[]
  max: number | null
  threshold: number | null
} | null

type FullActivity = {
  activity: Activity & { insights?: Insights | null }
  laps: LapRow[]
  summary: ExtendedSummary | null
  series: SeriesPoint[]
  zoneConfig?: ZoneConfig
  ftp?: number | null
  aiAnalysis?: { text: string; provider: string; model: string } | null
}

const zoneColors = ['#64e5ff', '#c3ef89', '#ffda79', '#ffad7d', '#ff9aac']
const powerZoneColors = ['#64e5ff', '#86efac', '#c3ef89', '#ffda79', '#ffad7d', '#ff9aac', '#b3a0ff']
const tooltipStyle = { background: '#11213b', border: '1px solid #ffffff25', borderRadius: 13, color: '#fff' }
const teLabels: Record<string, string> = {
  ANAEROBIC_CAPACITY: 'Capacidad anaeróbica',
  AEROBIC_BASE: 'Base aeróbica',
  TEMPO: 'Tempo',
  LACTATE_THRESHOLD: 'Umbral de lactato',
  VO2MAX: 'VO₂ máx.',
  RECOVERY: 'Recuperación',
  SPEED: 'Velocidad',
  ANAEROBIC_BASE: 'Base anaeróbica',
}
function formatTeLabel(raw: string | null | undefined) {
  if (!raw) return null
  return teLabels[raw] ?? raw.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())
}

function clockShort(seconds: number) {
  const s = Math.round(seconds)
  return s >= 3600
    ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
    : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function paceText(seconds: number | null, meters: number | null) {
  if (!seconds || !meters || meters <= 0) return null
  const secPerKm = Math.round((seconds * 1000) / meters)
  return Math.floor(secPerKm / 60) + ':' + String(secPerKm % 60).padStart(2, '0') + ' /km'
}

function paceFromSpeed(speedMs: number | null) {
  if (!speedMs || speedMs <= 0.3) return null
  return Number((1000 / speedMs / 60).toFixed(2))
}

function SeriesChart({
  title,
  icon,
  data,
  dataKey,
  unit,
  color,
  reversed = false,
}: {
  title: string
  icon: React.ReactNode
  data: Record<string, string | number | null>[]
  dataKey: string
  unit: string
  color: string
  reversed?: boolean
}) {
  return (
    <section className="glass">
      <h2>
        {icon}
        {title}
      </h2>
      <div className="history">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 16, left: -14, bottom: 0 }}>
            <defs>
              <linearGradient id={'grad-' + dataKey} x2="0" y2="1">
                <stop stopColor={color} stopOpacity=".35" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#ffffff1a" strokeDasharray="3 5" />
            <XAxis
              dataKey="time"
              tick={{ fill: '#cbd5e1', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              domain={reversed ? ['dataMin', 'dataMax'] : ['auto', 'auto']}
              reversed={reversed}
              tick={{ fill: '#cbd5e1', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={48}
            />
            <Tooltip
              formatter={(v) => num(Number(v), 1) + unit}
              contentStyle={tooltipStyle}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              baseValue={reversed ? 'dataMax' : undefined}
              stroke={color}
              fill={`url(#grad-${dataKey})`}
              strokeWidth={2}
              connectNulls
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function teColor(val: number) {
  if (val < 2) return '#7a8087'
  if (val < 3) return '#2185ff'
  if (val < 4) return '#12a647'
  if (val < 5) return '#f97316'
  return '#ef4444'
}

function teZoneLabel(val: number) {
  if (val < 1) return 'Sin beneficio'
  if (val < 2) return 'Ligero'
  if (val < 3) return 'Mantenimiento'
  if (val < 4) return 'Mejora'
  if (val < 5) return 'Mejora importante'
  return 'Sobreesfuerzo'
}

function TrainingEffectGauge({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(0, Math.min(5, value))
  const pct = clamped / 5
  const color = teColor(clamped)
  const r = 54
  const c = 2 * Math.PI * r
  const arcLen = c * 0.75
  const fillLen = arcLen * pct
  return (
    <div className="te-gauge">
      <div className="te-gauge-ring">
        <svg viewBox="0 0 140 140" aria-label={`${label}: ${clamped.toFixed(1)}`}>
          <circle
            cx="70"
            cy="70"
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${c}`}
            transform="rotate(135 70 70)"
          />
          {clamped > 0 && (
            <circle
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={color}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${fillLen} ${c}`}
              transform="rotate(135 70 70)"
            />
          )}
        </svg>
        <div className="te-gauge-val">{num(clamped, 1)}</div>
      </div>
      <strong>{label}</strong>
      <small>{teZoneLabel(clamped)}</small>
    </div>
  )
}

export function ActivityDetailSkeleton() {
  const stat = (
    <section className="glass stat">
      <div className="skel skel-sm" />
      <div className="skel skel-lg mt-2" />
      <div className="skel skel-sm mt-2" />
    </section>
  )
  const chart = (
    <section className="glass">
      <div className="skel skel-sm" style={{ width: '48%' }} />
      <div className="skel skel-bar mt-4" style={{ height: 220, borderRadius: 14 }} />
    </section>
  )
  return (
    <div className="stack" aria-busy="true" aria-label="Cargando actividad">
      <div className="between flex-wrap gap-3">
        <div className="stack" style={{ gap: 8, width: '60%', minWidth: 200 }}>
          <div className="skel skel-sm" style={{ width: 140 }} />
          <div className="skel skel-hero" style={{ height: 34, width: '75%' }} />
        </div>
        <div className="skel skel-pill" style={{ width: 140, height: 38 }} />
      </div>
      <div className="stats">{stat}{stat}{stat}{stat}</div>
      <div className="columns">{chart}{chart}</div>
      <div className="columns">{chart}{chart}</div>
      <section className="glass">
        <div className="skel skel-sm" style={{ width: '38%' }} />
        <div className="skel skel-bar mt-4" style={{ height: 140, borderRadius: 14 }} />
      </section>
    </div>
  )
}

export function ActivityDetail({ id }: { id: string }) {
  const cache = useQueryClient()
  const { data, error } = useData<FullActivity>('activities/' + id + '/full')
  const { data: aiStatus } = useData<{ configured: boolean; provider: string | null }>('ai/status')
  const [aiOpen, setAiOpen] = useState(false)
  const autoAnalyzed = useRef<string | null>(null)
  const analyze = useMutation({
    mutationFn: (force: boolean) =>
      api<{ text: string; provider: string; model: string }>('ai/activity/' + id + (force ? '?force=1' : ''), 'POST'),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['activities/' + id + '/full'] })
    },
  })
  useEffect(() => {
    if (!data || !aiStatus?.configured) return
    if (data.aiAnalysis || analyze.data || analyze.isPending || analyze.error) return
    if (autoAnalyzed.current === id) return
    autoAnalyzed.current = id
    analyze.mutate(false)
  }, [data, aiStatus?.configured, id, analyze])
  if (!data) return error ? <Pending error={error} /> : <ActivityDetailSkeleton />

  const { activity: a, laps, summary: s, series, zoneConfig, ftp, aiAnalysis } = data
  const savedAi = analyze.data ?? aiAnalysis ?? null
  const [sportName, sportColor, SportIcon] = meta(a.sport)
  const ins = a.insights
  const teAerobic = ins?.aerobic ?? s?.aerobicTrainingEffect ?? null
  const teAnaerobic = ins?.anaerobic ?? s?.anaerobicTrainingEffect ?? null
  const isPaceSport = ['running', 'walking', 'swimming'].includes(a.sport)
  const avgPace = paceText(a.seconds, a.meters)
  const movingPace = s?.avgMovingSpeed ? paceText(1000 / s.avgMovingSpeed, 1000) : null
  const bestPace = s?.maxSpeed ? paceText(1000 / s.maxSpeed, 1000) : null

  const chartSeries = series.map((p) => ({
    time: clockShort(p.t),
    hr: p.hr != null ? Math.round(p.hr) : null,
    pace: paceFromSpeed(p.speed),
    speed: p.speed != null ? Number((p.speed * 3.6).toFixed(1)) : null,
    elevation: p.elevation != null ? Number(p.elevation.toFixed(1)) : null,
    cadence: p.cadence != null ? Math.round(p.cadence) : null,
    power: p.power != null ? Math.round(p.power) : null,
    state: p.state ?? null,
  }))

  const hasHr = chartSeries.some((p) => p.hr != null)
  const hasPaceOrSpeed = chartSeries.some((p) => (isPaceSport ? p.pace != null : p.speed != null))
  const hasElevation = chartSeries.some((p) => p.elevation != null)
  const hasPower = chartSeries.some((p) => p.power != null)
  const hasCadence = chartSeries.some((p) => p.cadence != null)
  const hasState = chartSeries.some((p) => p.state != null)

  const zones = ins?.zones ?? []
  const zoneTotal = zones.reduce<number>((sum, n) => sum + (n ?? 0), 0)

  const refFtp = ftp && ftp > 0 ? ftp : 240
  const powerBounds = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]
  const powerZoneSeconds = Array(7).fill(0) as number[]
  if (hasPower) {
    for (let i = 0; i < series.length; i++) {
      const w = series[i].power
      if (w == null) continue
      const dt = i + 1 < series.length ? Math.max(1, series[i + 1].t - series[i].t) : i > 0 ? Math.max(1, series[i].t - series[i - 1].t) : 1
      const ratio = w / refFtp
      const z = powerBounds.findIndex((b) => ratio <= b)
      powerZoneSeconds[z === -1 ? 6 : z] += dt
    }
  }
  const powerZoneTotal = powerZoneSeconds.reduce((sum, n) => sum + n, 0)

  const lapPoints = laps.map((l) => {
    const m = l.metrics
    const paceMin =
      m.seconds && m.meters && m.meters > 0 ? Number((m.seconds / 60 / (m.meters / 1000)).toFixed(2)) : null
    const kmh = m.speed != null ? Number((m.speed * 3.6).toFixed(1)) : null
    return {
      name: '#' + l.lap,
      hr: m.heartRate ? Math.round(m.heartRate) : null,
      maxHr: m.maxHR ? Math.round(m.maxHR) : null,
      pace: paceMin,
      speed: kmh,
      meters: m.meters,
      seconds: m.seconds,
      elevation: m.elevation,
      cadence: m.cadence ? Math.round(m.cadence) : null,
      power: m.power ? Math.round(m.power) : null,
    }
  })

  const totalIntensity =
    s && (s.moderateMinutes != null || s.vigorousMinutes != null)
      ? (s.moderateMinutes ?? 0) + (s.vigorousMinutes ?? 0) * 2
      : null

  return (
    <div className="stack activity-page">
      <div className="insight-banner">
        <div>
          <Link className="more mb-2" href="/activities">
            <ArrowLeft size={15} /> Volver a actividades
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="badge" style={{ borderColor: sportColor + '80', color: sportColor }}>
              <SportIcon size={13} className="mr-1" /> {sportName}
            </span>
            <small>
              {date(a.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ·{' '}
              {a.localTime.slice(0, 5)} ·{' '}
              {a.provider === 'garmin'
                ? 'Garmin Connect'
                : a.provider === 'strava'
                  ? 'Strava'
                  : a.provider === 'demo'
                    ? 'Demostración'
                    : 'Manual'}
            </small>
          </div>
          <h2 className="insight-title mt-2">{a.title}</h2>
        </div>
        {aiStatus?.configured && !savedAi && (
          <Button variant="outline" disabled={analyze.isPending} onClick={() => analyze.mutate(false)}>
            <Sparkles size={15} /> {analyze.isPending ? 'Analizando…' : 'Analizar con IA'}
          </Button>
        )}
      </div>

      {(savedAi || analyze.isPending || analyze.error) && (
        <section className="glass">
          <div className="between flex-wrap gap-2">
            <button
              type="button"
              className="flex items-center gap-2 text-left flex-1"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((v) => !v)}
            >
              <Sparkles size={18} color="#78e7fa" />
              <h2>{analyze.isPending && !savedAi ? 'Analizando sesión con IA…' : 'Análisis de la sesión'}</h2>
              {savedAi && (aiOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />)}
            </button>
            {aiStatus?.configured && savedAi && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Regenerar análisis"
                title="Regenerar análisis"
                disabled={analyze.isPending}
                onClick={() => analyze.mutate(true)}
              >
                <RefreshCw size={15} className={analyze.isPending ? 'animate-spin' : ''} />
              </Button>
            )}
          </div>
          {analyze.error && <p className="mt-3" role="alert">{analyze.error.message}</p>}
          {analyze.isPending && !savedAi && (
            <div className="stack mt-3" aria-busy="true">
              <div className="skel skel-sm" style={{ width: '92%' }} />
              <div className="skel skel-sm" style={{ width: '80%' }} />
              <div className="skel skel-sm" style={{ width: '68%' }} />
            </div>
          )}
          {savedAi && aiOpen && (
            <div className="mt-3">
              <FormattedMessage content={savedAi.text} />
            </div>
          )}
        </section>
      )}

      <div className="stats">
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Timer size={19} color="#64e5ff" /> Tiempo
          </div>
          <strong>{a.seconds != null ? duration(a.seconds) : '—'}</strong>
          <small>
            {s?.movingSeconds ? `En movimiento ${duration(s.movingSeconds)}` : 'Duración total'}
            {s?.elapsedSeconds && s.movingSeconds && s.elapsedSeconds > s.movingSeconds + 15
              ? ` · Parado ${duration(s.elapsedSeconds - s.movingSeconds)}`
              : ''}
          </small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Route size={19} color="#c3ef89" /> Distancia y {isPaceSport ? 'ritmo' : 'velocidad'}
          </div>
          <strong>{a.meters != null ? num(a.meters / 1000, 2) : '—'} <em>km</em></strong>
          <small>
            {isPaceSport && avgPace ? `Ritmo ${avgPace}` : ''}
            {a.speed != null ? `${isPaceSport && avgPace ? ' · ' : ''}${num(a.speed * 3.6, 1)} km/h` : ''}
          </small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <HeartPulse size={19} color="#ff9aac" /> Frecuencia cardíaca
          </div>
          <strong>{a.heartRate != null ? num(a.heartRate) : '—'} <em>ppm</em></strong>
          <small>{a.maxHR != null ? `Máxima ${num(a.maxHR)} ppm` : 'Sin FC máxima'}</small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <MountainSnow size={19} color="#ffb083" /> Desnivel y energía
          </div>
          <strong>{a.elevation != null ? '+' + num(a.elevation) : '—'} <em>m</em></strong>
          <small>
            {s?.elevationLoss != null ? `−${num(s.elevationLoss)} m · ` : ''}
            {a.calories != null ? `${num(a.calories)} kcal` : 'Sin calorías'}
          </small>
        </section>
      </div>

      <div className="columns">
        {hasPaceOrSpeed && (
          <SeriesChart
            title={isPaceSport ? 'Ritmo durante la actividad (min/km)' : 'Velocidad durante la actividad (km/h)'}
            icon={<Gauge />}
            data={chartSeries}
            dataKey={isPaceSport ? 'pace' : 'speed'}
            unit={isPaceSport ? ' min/km' : ' km/h'}
            color="#64e5ff"
            reversed={isPaceSport}
          />
        )}
        {hasHr && (
          <SeriesChart
            title="Frecuencia cardíaca durante la actividad"
            icon={<HeartPulse />}
            data={chartSeries}
            dataKey="hr"
            unit=" ppm"
            color="#ff9aac"
          />
        )}
      </div>

      {(hasElevation || hasPower || hasCadence) && (
        <div className="columns">
          {hasElevation && (
            <SeriesChart
              title="Altitud"
              icon={<MountainSnow />}
              data={chartSeries}
              dataKey="elevation"
              unit=" m"
              color="#c3ef89"
            />
          )}
          {hasPower && (
            <SeriesChart
              title="Potencia (Watios)"
              icon={<Zap />}
              data={chartSeries}
              dataKey="power"
              unit=" W"
              color="#b3a0ff"
            />
          )}
          {!hasPower && hasCadence && (
            <SeriesChart
              title={a.sport === 'cycling' ? 'Cadencia de pedaleo' : 'Cadencia de carrera'}
              icon={<Pulse />}
              data={chartSeries}
              dataKey="cadence"
              unit={a.sport === 'cycling' ? ' rpm' : ' ppm'}
              color="#ffda79"
            />
          )}
        </div>
      )}

      {hasPower && hasCadence && (
        <SeriesChart
          title={a.sport === 'cycling' ? 'Cadencia de pedaleo' : 'Cadencia de carrera'}
          icon={<Pulse />}
          data={chartSeries}
          dataKey="cadence"
          unit={a.sport === 'cycling' ? ' rpm' : ' ppm'}
          color="#ffda79"
        />
      )}

      {hasState && (
        <section className="glass">
          <h2>
            <Pulse /> Detección Carrera / Caminar
          </h2>
          <div className="history">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 10, right: 16, left: -6, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#ffffff1a" strokeDasharray="3 5" />
                <XAxis dataKey="time" tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis
                  domain={[0, 2]}
                  ticks={[0, 1, 2]}
                  tickFormatter={(v) => (v === 2 ? 'Carrera' : v === 1 ? 'Caminar' : 'Inactivo')}
                  tick={{ fill: '#cbd5e1', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={62}
                />
                <Tooltip
                  formatter={(v) => (v === 2 ? 'Carrera' : v === 1 ? 'Caminar' : 'Inactivo')}
                  contentStyle={tooltipStyle}
                />
                <Area type="stepAfter" dataKey="state" stroke="#64e5ff" fill="#64e5ff33" strokeWidth={2} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <div className={powerZoneTotal > 0 ? 'pair zones-pair' : ''}>
        <section className="glass">
          <h2>
            <HeartPulse /> Zonas cardíacas
          </h2>
          <div className="big-measure">{duration(zoneTotal)}</div>
          {zoneTotal > 0 ? (
            <>
              <div className="zone-array">
                {zoneColors.map((color, i) => {
                  const sec = zones[i] ?? 0
                  const pct = zoneTotal ? (sec * 100) / zoneTotal : 0
                  const floor = zoneConfig?.floors[i]
                  const next = zoneConfig?.floors[i + 1]
                  const top = next ? next - 1 : zoneConfig?.max
                  const range = floor ? (top ? `${floor}–${top}` : `${floor}+`) + ' ppm' : ''
                  return (
                    <div key={i}>
                      <strong style={{ color }}>Z{i + 1}</strong>
                      <span title={range}>{sec ? clockShort(sec) : '—'}{range ? ` · ${range}` : ''}</span>
                      <div className="track">
                        <div style={{ background: color, width: pct + '%' }} />
                      </div>
                      <span>{sec ? num(pct) + ' %' : '—'}</span>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="mt-4">Sin desglose de zonas cardíacas para esta sesión.</p>
          )}
        </section>

        {powerZoneTotal > 0 && (
          <section className="glass">
            <div className="between flex-wrap">
              <h2>
                <Zap /> Zonas de potencia (Watios)
              </h2>
              <span className="badge">FTP {refFtp} W</span>
            </div>
            <div className="big-measure">{duration(powerZoneTotal)}</div>
            <div className="zone-array">
              {powerZoneColors.map((color, i) => {
                const sec = powerZoneSeconds[i]
                const pct = powerZoneTotal ? (sec * 100) / powerZoneTotal : 0
                const low = i === 0 ? 0 : Math.round(powerBounds[i - 1] * refFtp) + 1
                const high = i < 6 ? Math.round(powerBounds[i] * refFtp) : null
                const range = high ? `${low}–${high} W` : `${low}+ W`
                return (
                  <div key={i}>
                    <strong style={{ color }}>Z{i + 1}</strong>
                    <span title={range}>
                      {sec ? clockShort(sec) : '—'} · {range}
                    </span>
                    <div className="track">
                      <div style={{ background: color, width: pct + '%' }} />
                    </div>
                    <span>{sec ? num(pct) + ' %' : '—'}</span>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>

      {(teAerobic != null || teAnaerobic != null || s?.trainingEffectLabel != null) && (
        <section className="glass">
          <div className="between flex-wrap gap-2">
            <h2>
              <Zap /> Training Effect
            </h2>
            {s?.trainingEffectLabel && (
              <span className="badge">{formatTeLabel(s.trainingEffectLabel)}</span>
            )}
          </div>
          {teAerobic != null || teAnaerobic != null ? (
            <div className="te-gauges">
              {teAerobic != null && <TrainingEffectGauge label="Aeróbica" value={teAerobic} />}
              {teAnaerobic != null && <TrainingEffectGauge label="Anaeróbico" value={teAnaerobic} />}
            </div>
          ) : (
            <small className="mt-2 block">
              Garmin no incluyó los valores numéricos de Training Effect en esta sesión.
            </small>
          )}
        </section>
      )}

      <section className="glass">
        <h2>
          <Flame /> Estadísticas, nutrición e intensidad
        </h2>
        <div className="detail detail-4">
          {(
            [
              ['Ritmo medio', isPaceSport ? avgPace : null, ''],
              ['Ritmo en movim.', isPaceSport ? movingPace : null, ''],
              ['Ritmo óptimo', isPaceSport ? bestPace : null, ''],
              ['Vel. media movim.', s?.avgMovingSpeed != null ? num(s.avgMovingSpeed * 3.6, 1) : null, ' km/h'],
              ['Velocidad máx.', s?.maxSpeed != null ? num(s.maxSpeed * 3.6, 1) : null, ' km/h'],
              ['Tiempo en movim.', s?.movingSeconds != null ? clockShort(s.movingSeconds) : null, ''],
              ['Tiempo transcurrido', s?.elapsedSeconds != null ? clockShort(s.elapsedSeconds) : null, ''],
              ['Tiempo de carrera', s?.runSeconds != null ? clockShort(s.runSeconds) : null, ''],
              ['Tiempo de caminar', s?.walkSeconds != null ? clockShort(s.walkSeconds) : null, ''],
              ['Tiempo inactivo', s?.idleSeconds != null ? clockShort(s.idleSeconds) : null, ''],
              ['Beneficio principal', formatTeLabel(s?.trainingEffectLabel), ''],
              ['TE Aeróbico', ins?.aerobic ?? null, ' / 5'],
              ['TE Anaeróbico', ins?.anaerobic ?? null, ' / 5'],
              ['Carga', a.load, ''],
              ['TSS', a.tss, ''],
              ['VO₂ máx.', ins?.vo2 ?? null, ' ml/kg/min'],
              ['Umbral LTHR', ins?.threshold ?? null, ' ppm'],
              ['Min. intensidad', totalIntensity, ' min'],
              ['Min. moderados', s?.moderateMinutes ?? null, ' min'],
              ['Min. vigorosos (×2)', s?.vigorousMinutes ?? null, ' min'],
              ['Calorías activas', s?.activeCalories ?? null, ' kcal'],
              ['Calorías en reposo', s?.bmrCalories ?? null, ' kcal'],
              ['Pérdida líquidos', s?.waterMl ?? null, ' ml'],
              ['Body Battery', s?.bodyBatteryDiff ?? null, ''],
              ['Potencia media', a.power, ' W'],
              ['Potencia norm. (NP)', s?.normalizedPower ?? null, ' W'],
              ['Factor intensidad', s?.intensityFactor ?? null, ''],
              ['Cadencia media', s?.avgCadence ?? null, a.sport === 'cycling' ? ' rpm' : ' ppm'],
              ['Cadencia máx.', s?.maxCadence ?? null, a.sport === 'cycling' ? ' rpm' : ' ppm'],
              ['Zancada media', s?.strideLength != null ? num(s.strideLength / 100, 2) : null, ' m'],
              ['Contacto suelo', s?.groundContactTime ?? null, ' ms'],
              ['Oscilación vert.', s?.verticalOscillation ?? null, ' cm'],
              ['Ratio vertical', s?.verticalRatio ?? null, ' %'],
              ['Altitud mín./máx.', s?.minElevation != null && s?.maxElevation != null ? `${num(s.minElevation)} / ${num(s.maxElevation)}` : null, ' m'],
              ['Pasos', s?.steps ?? null, ''],
            ] as const
          )
            .filter(([, v]) => v != null)
            .map(([label, val, unit]) => (
              <div key={label}>
                <small>{label}</small>
                {typeof val === 'number' ? num(val, 1) + unit : val + unit}
              </div>
            ))}
        </div>
        {!s && !ins?.aerobic && !a.load && !a.tss && (
          <small>Sincroniza con Garmin para obtener dinámica de carrera, minutos de intensidad y series temporales.</small>
        )}
      </section>

      {lapPoints.length > 0 && (
        <section className="glass">
          <h2>
            <Timer /> Vueltas e intervalos ({lapPoints.length})
          </h2>
          <div className="detail-charts mt-4">
            {lapPoints.some((p) => (isPaceSport ? p.pace != null : p.speed != null)) && (
              <div className="detail-plot">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={lapPoints} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
            )}
            {lapPoints.some((p) => p.hr != null) && (
              <div className="detail-plot">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={lapPoints} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#ffffff1a" strokeDasharray="3 4" />
                    <XAxis dataKey="name" tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis domain={['auto', 'auto']} tick={{ fill: '#cbd5e1', fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Area type="monotone" dataKey="hr" name="FC media" stroke="#ff9aac" fill="#ff9aac24" strokeWidth={2} isAnimationActive={false} />
                    <Area type="monotone" dataKey="maxHr" name="FC máx." stroke="#ffda79" fill="transparent" strokeDasharray="4 4" strokeWidth={1.5} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className="lap-table lap-table-full">
            <div className="lap-head">
              <span>Vuelta</span>
              <span>Distancia</span>
              <span>Tiempo</span>
              <span>{isPaceSport ? 'Ritmo' : 'Vel.'}</span>
              <span>FC media</span>
              <span>Desnivel +</span>
            </div>
            {lapPoints.map((l) => (
              <div className="lap-row" key={l.name}>
                <span>{l.name}</span>
                <span>{l.meters != null ? num(l.meters / 1000, 2) + ' km' : '—'}</span>
                <span>{l.seconds != null ? clockShort(l.seconds) : '—'}</span>
                <span>
                  {isPaceSport
                    ? paceText(l.seconds, l.meters) ?? '—'
                    : l.speed != null
                      ? num(l.speed, 1) + ' km/h'
                      : '—'}
                </span>
                <span>{l.hr != null ? l.hr + ' ppm' : '—'}</span>
                <span>{l.elevation != null ? '+' + num(l.elevation) + ' m' : '—'}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {ins?.splits && ins.splits.some((v) => v && v > 0) && (
        <section className="glass">
          <h2>
            <Trophy /> Mejores parciales de la sesión
          </h2>
          <div className="detail detail-3">
            {['1 km', '5 km', '10 km', 'Media maratón', 'Maratón'].map((label, i) =>
              ins.splits[i] ? (
                <div key={label}>
                  <small>{label}</small>
                  {clockShort(ins.splits[i]!)}
                </div>
              ) : null,
            )}
          </div>
        </section>
      )}
    </div>
  )
}
