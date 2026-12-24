import { useMutation } from '@tanstack/react-query'
import { Flame, Gauge, HeartPulse, Moon, Scale, Sparkles, TrendingUp, Zap } from 'lucide-react'
import { Button } from '@cumbre/ui'
import { api, num, Pending, useData } from './shared'
import { usePerformance, cyan, lime, pink, violet } from './kpis'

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
