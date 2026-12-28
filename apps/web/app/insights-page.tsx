import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CalendarRange, Flame, Gauge, HeartPulse, Moon, Scale, Sparkles, TrendingUp, Zap } from 'lucide-react'
import { Button } from '@cumbre/ui'
import { api, num, Pending, Select, SportOptions, stamp, useData } from './shared'
import { usePerformance, cyan, lime, pink, violet } from './kpis'

type CompareMetric = {
  previous: number | null
  current: number | null
  unit: string
  deltaAbs: number | null
  deltaPct: number | null
  reason: string | null
}
type PeriodComparison = {
  periods: {
    a: { start: string; end: string; partial: boolean; days: number; sessions: number; meters: number | null; seconds: number | null; elevation: number | null }
    b: { start: string; end: string; partial: boolean; days: number; sessions: number; meters: number | null; seconds: number | null; elevation: number | null }
  }
  sport: string | null
  metrics: {
    sessions: CompareMetric
    meters: CompareMetric
    seconds: CompareMetric
    elevation: CompareMetric
  }
  source: string
  lastSyncAt: string | null
  warnings: string[]
}
type CompareResponse = {
  comparison: PeriodComparison
  summary: string
  mode: 'deterministic' | 'ai'
  provider: string | null
  model: string | null
}

function fmtDur(sec: number | null) {
  if (sec == null) return '—'
  const min = Math.round(sec / 60)
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

function deltaChip(m: CompareMetric, div = 1, unit = '') {
  if (m.deltaAbs == null) return m.reason ?? 'Sin datos'
  const val = m.deltaAbs / div
  const sign = val > 0 ? '+' : ''
  const abs = `${sign}${num(val, div === 1000 ? 1 : 0)}${unit ? ' ' + unit : ''}`
  const pct = m.deltaPct != null ? ` (${m.deltaPct > 0 ? '+' : ''}${num(m.deltaPct, 1)}%)` : m.reason ? ` · ${m.reason}` : ''
  return abs + pct
}

function WeeklyCompare() {
  const [sport, setSport] = useState('')
  const compare = useMutation({
    mutationFn: (selectedSport: string) =>
      api<CompareResponse>('ai/compare', 'POST', selectedSport ? { sport: selectedSport } : {}),
  })
  const cmp = compare.data?.comparison
  return (
    <section className="glass">
      <div className="between flex-wrap gap-3">
        <div>
          <h2>
            <CalendarRange /> Comparativa de dos semanas
          </h2>
          <small>
            {cmp
              ? `${cmp.periods.a.start} → ${cmp.periods.a.end} frente a ${cmp.periods.b.start} → ${cmp.periods.b.end}`
              : 'Compara tus dos últimas semanas completas (lunes a domingo, Europe/Madrid).'}
          </small>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select label="Deporte" value={sport} set={setSport}>
            <option value="">Todos los deportes</option>
            <SportOptions />
          </Select>
          <Button disabled={compare.isPending} onClick={() => compare.mutate(sport)}>
            <CalendarRange size={15} />
            {compare.isPending ? 'Comparando…' : 'Compara mis últimas dos semanas'}
          </Button>
        </div>
      </div>

      {compare.error && <p className="mt-3" role="alert">{compare.error.message}</p>}

      {cmp && (
        <div className="stack mt-4">
          <div className="stats">
            <div className="glass stat">
              <small>Sesiones</small>
              <strong>{cmp.periods.a.sessions} → {cmp.periods.b.sessions}</strong>
              <small style={{ color: (cmp.metrics.sessions.deltaAbs ?? 0) >= 0 ? lime : pink }}>
                {deltaChip(cmp.metrics.sessions, 1, 'ses.')}
              </small>
            </div>
            <div className="glass stat">
              <small>Distancia</small>
              <strong>
                {cmp.periods.a.meters != null ? num(cmp.periods.a.meters / 1000, 1) : '—'} →{' '}
                {cmp.periods.b.meters != null ? num(cmp.periods.b.meters / 1000, 1) : '—'} <em>km</em>
              </strong>
              <small style={{ color: (cmp.metrics.meters.deltaAbs ?? 0) >= 0 ? lime : pink }}>
                {deltaChip(cmp.metrics.meters, 1000, 'km')}
              </small>
            </div>
            <div className="glass stat">
              <small>Duración</small>
              <strong>{fmtDur(cmp.periods.b.seconds)}</strong>
              <small style={{ color: (cmp.metrics.seconds.deltaAbs ?? 0) >= 0 ? lime : pink }}>
                Previo {fmtDur(cmp.periods.a.seconds)} · {deltaChip(cmp.metrics.seconds, 60, 'min')}
              </small>
            </div>
            <div className="glass stat">
              <small>Desnivel</small>
              <strong>
                {cmp.periods.a.elevation != null ? num(cmp.periods.a.elevation, 0) : '—'} →{' '}
                {cmp.periods.b.elevation != null ? num(cmp.periods.b.elevation, 0) : '—'} <em>m</em>
              </strong>
              <small style={{ color: (cmp.metrics.elevation.deltaAbs ?? 0) >= 0 ? lime : pink }}>
                {deltaChip(cmp.metrics.elevation, 1, 'm')}
              </small>
            </div>
          </div>

          {cmp.warnings.length > 0 && (
            <small role="status">
              <strong>Avisos:</strong> {cmp.warnings.join(' · ')}
            </small>
          )}
          <div className="between flex-wrap gap-2">
            <small>
              Fuente: {cmp.source} · Última sincronización: {cmp.lastSyncAt ? stamp(cmp.lastSyncAt) : 'Sin registro'}
            </small>
            <span className="badge">
              {compare.data?.mode === 'deterministic' ? 'Resumen determinista (sin IA)' : `${compare.data?.provider} · ${compare.data?.model}`}
            </span>
          </div>
        </div>
      )}
    </section>
  )
}

type AiInsights = {
  verdict: string
  fatigueAdvice: string
  sleepAdvice: string
  zonesAdvice?: string
  fitnessTrend?: string
  improvements: string[]
  provider: string
  model: string
}

type SleepBrief = {
  nights: { hours: number | null; score: number | null }[]
  hrvs: { hrv: number | null }[]
  health?: { bodyBattery: number | null; stress: number | null; restHR: number | null }[]
}

export function InsightsPage() {
  const { data: perf, error } = usePerformance()
  const { data: sleep } = useData<SleepBrief>('sleep/summary')
  const { data: status } = useData<{ configured: boolean; provider: string | null; model: string | null }>('ai/status')
  const analyze = useMutation({
    mutationFn: () => api<AiInsights>('ai/insights', 'POST'),
  })

  if (!perf) return <Pending error={error} />

  const lastFit = perf.fitness.at(-1)
  const validNights = (sleep?.nights ?? []).filter((n) => n.hours != null)
  const last7Sleep = validNights.slice(-7)
  const avgSleep = last7Sleep.length
    ? last7Sleep.reduce((s, n) => s + (n.hours ?? 0), 0) / last7Sleep.length
    : null
  const lastScore = (sleep?.nights ?? []).filter((n) => n.score != null).at(-1)?.score ?? null
  const lastHrv = (sleep?.hrvs ?? []).filter((h) => h.hrv != null).at(-1)?.hrv ?? null
  const lastHealth = (sleep?.health ?? []).filter((h) => h.bodyBattery != null).at(-1)

  return (
    <div className="stack">
      <div className="insight-banner">
        <div>
          <p className="eyebrow">Entrenador IA · Análisis integral</p>
          <h2 className="insight-title">
            {analyze.data ? (
              <>
                {analyze.data.verdict}
              </>
            ) : (
              <>
                Cruza entreno, sueño y fatiga. <span>Obtén tu veredicto para hoy.</span>
              </>
            )}
          </h2>
          <small>
            {status?.configured
              ? `Conectado a ${status.provider} (${status.model}). Pulsa «Analizar rendimiento» para evaluar tus últimos datos.`
              : 'Configura tu clave gratuita en el botón circular de chat abajo a la derecha.'}
          </small>
        </div>
        {status?.configured && (
          <Button disabled={analyze.isPending} onClick={() => analyze.mutate()}>
            <Sparkles size={16} />{' '}
            {analyze.isPending ? 'Analizando…' : analyze.data ? 'Actualizar análisis' : 'Analizar rendimiento'}
          </Button>
        )}
      </div>

      <WeeklyCompare />

      <div className="stats">
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Flame size={19} color={cyan} /> Fitness · CTL
          </div>
          <strong>{lastFit ? num(lastFit.ctl, 1) : '—'}</strong>
          <small>Fatiga ATL {lastFit ? num(lastFit.atl, 1) : '—'}</small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Scale size={19} color={lime} /> Forma · TSB
          </div>
          <strong>{lastFit ? num(lastFit.balance, 1) : '—'}</strong>
          <small>Balance CTL − ATL</small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <Moon size={19} color={violet} /> Sueño 7d
          </div>
          <strong>{avgSleep != null ? num(avgSleep, 1) : '—'} <em>h</em></strong>
          <small>{lastScore != null ? `Última nota ${lastScore}/100` : `${last7Sleep.length} noches registradas`}</small>
        </section>
        <section className="glass stat">
          <div className="flex items-center gap-2">
            <HeartPulse size={19} color={pink} /> HRV y Body Battery
          </div>
          <strong>{lastHrv != null ? num(lastHrv) : '—'} <em>ms</em></strong>
          <small>{lastHealth?.bodyBattery != null ? `Body Battery ${num(lastHealth.bodyBattery)}` : 'Última lectura'}</small>
        </section>
      </div>

      {analyze.error && (
        <section className="glass">
          <p role="alert">{analyze.error.message}</p>
        </section>
      )}

      {analyze.data ? (
        <div className="ai-insights-grid">
          <section className="glass">
            <div className="flex items-center gap-2 mb-3">
              <Flame size={18} color="#ff9aac" />
              <h2>{analyze.data.verdict}</h2>
            </div>
            <p>{analyze.data.fatigueAdvice}</p>
          </section>
          <section className="glass">
            <div className="flex items-center gap-2 mb-3">
              <Moon size={18} color="#b3a0ff" />
              <h2>Sueño, fases y rendimiento</h2>
            </div>
            <p>{analyze.data.sleepAdvice}</p>
          </section>
          {analyze.data.zonesAdvice && (
            <section className="glass">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={18} color="#64e5ff" />
                <h2>Zonas, volumen y Training Effect</h2>
              </div>
              <p>{analyze.data.zonesAdvice}</p>
            </section>
          )}
          {analyze.data.fitnessTrend && (
            <section className="glass">
              <div className="flex items-center gap-2 mb-3">
                <Gauge size={18} color="#ffda79" />
                <h2>VO₂ máx., potencia y objetivos</h2>
              </div>
              <p>{analyze.data.fitnessTrend}</p>
            </section>
          )}
          {analyze.data.improvements.length > 0 && (
            <section className="glass ai-insight-wide">
              <div className="flex items-center gap-2 mb-3">
                <TrendingUp size={18} color="#c3ef89" />
                <h2>Cómo mejorar tu rendimiento</h2>
              </div>
              <ul className="ai-list">
                {analyze.data.improvements.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <section className="glass">
          <h2>
            <Sparkles /> ¿Qué analiza esta sección?
          </h2>
          <p className="mt-3">
            Al pulsar <strong>Analizar rendimiento</strong>, la IA evalúa tu carga aguda y crónica (CTL/ATL/TSB), si es recomendable correr o descansar hoy según tu fatiga, cómo influyen tus horas y fases de sueño (Profundo, Ligero, REM) en tu rendimiento y qué 3 ajustes concretos aplicar los próximos días.
          </p>
        </section>
      )}
    </div>
  )
}
