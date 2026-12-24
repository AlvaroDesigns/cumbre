import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Award,
  Bike,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Dumbbell,
  Flame,
  Footprints,
  Mountain,
  Pause,
  Play,
  Share2,
  Sparkles,
  Trophy,
  Waves,
  X,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
import { distances, monday, shift, today, type Activity as ActivityItem, type Summary } from '@cumbre/types'
import { meta, num, Select, useData } from './shared'
import { clock, usePerformance } from './kpis'

type Format = 'story' | 'post'
type SlideId = 'year' | 'streak' | 'trophies' | 'recovery'
type Theme = 'strava' | 'cumbre' | 'neon'

const SLIDES: { id: SlideId; label: string }[] = [
  { id: 'year', label: 'Deporte más destacado' },
  { id: 'streak', label: 'Serie semanal' },
  { id: 'trophies', label: 'Vitrina de trofeos' },
  { id: 'recovery', label: 'Forma y sueño' },
]

const themes: Record<Theme, { name: string; bg1: string; bg2: string; accent: string }> = {
  strava: { name: 'Energía Naranja', bg1: '#151210', bg2: '#2d160c', accent: '#fc5200' },
  cumbre: { name: 'Cumbre Alpino', bg1: '#0a162b', bg2: '#132a4f', accent: '#78e7fa' },
  neon: { name: 'Noche Neón', bg1: '#0d0b1a', bg2: '#1f163b', accent: '#b3a0ff' },
}

function pctDiff(curr: number | null, prev: number | null) {
  if (!curr || !prev) return null
  const d = ((curr / prev) - 1) * 100
  return {
    up: d >= 0,
    text: `${num(Math.abs(d), 0)} %`,
  }
}

function SportGlyph({ sport, color }: { sport: string; color: string }) {
  const props = { size: 54, strokeWidth: 2.1, style: { color, filter: `drop-shadow(0 8px 18px ${color}55)` } }
  if (sport.includes('cycling') || sport.includes('biking')) return <Bike {...props} />
  if (sport.includes('running')) return <Footprints {...props} />
  if (sport.includes('strength') || sport.includes('training')) return <Dumbbell {...props} />
  if (sport.includes('swimming')) return <Waves {...props} />
  if (sport.includes('hiking')) return <Mountain {...props} />
  return <Activity {...props} />
}

function formatShortDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${Number(d)}/${Number(m)}/${y}`
}

function computeWeeklyStreak(activities: ActivityItem[], year: string, upTo: string) {
  const activeWeeks = new Set(activities.map((a) => monday(a.day)))
  const firstMonday = monday(`${year}-01-04`)
  const lastMonday = monday(upTo)
  const weeks: { key: string; active: boolean }[] = []
  let cursor = firstMonday
  while (cursor <= lastMonday && weeks.length < 53) {
    weeks.push({ key: cursor, active: activeWeeks.has(cursor) })
    cursor = shift(cursor, 7)
  }

  let bestLen = 0
  let bestStart = ''
  let bestEnd = ''
  let curLen = 0
  let curStart = ''

  for (const w of weeks) {
    if (w.active) {
      if (curLen === 0) curStart = w.key
      curLen += 1
      if (curLen >= bestLen) {
        bestLen = curLen
        bestStart = curStart
        bestEnd = shift(w.key, 6)
      }
    } else {
      curLen = 0
    }
  }

  return {
    weeks,
    activeCount: weeks.filter((w) => w.active).length,
    bestLen,
    bestStart: bestStart || firstMonday,
    bestEnd: bestEnd > upTo ? upTo : bestEnd || upTo,
  }
}

export function WrappedModal({
  open,
  onClose,
  userName,
  defaultYear,
}: {
  open: boolean
  onClose: () => void
  userName?: string | null
  defaultYear?: number
}) {
  const currentYear = Number(today().slice(0, 4))
  const [year, setYear] = useState(String(defaultYear ?? currentYear))
  const [format, setFormat] = useState<Format>('story')
  const [index, setIndex] = useState(0)
  const [theme, setTheme] = useState<Theme>('strava')
  const [exporting, setExporting] = useState(false)
  const [paused, setPaused] = useState(false)
  const SLIDE_MS = 5500

  const from = `${year}-01-01`
  const to = year === String(currentYear) ? today() : `${year}-12-31`

  const { data: summary } = useData<Summary>(`dashboard/summary?from=${from}&to=${to}`)
  const { data: calendar } = useData<{ activities: ActivityItem[] }>(`calendar?from=${from}&to=${to}`)
  const { data: perf } = usePerformance()
  const { data: sleep } = useData<{ nights: { hours: number | null }[]; hrvs: { hrv: number | null }[] }>('sleep/summary')

  const slide = SLIDES[index]!.id

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1) % SLIDES.length)
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 + SLIDES.length) % SLIDES.length)
      if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || paused) return
    const timer = window.setTimeout(() => {
      setIndex((i) => (i + 1) % SLIDES.length)
    }, SLIDE_MS)
    return () => window.clearTimeout(timer)
  }, [open, paused, index])

  const streak = useMemo(
    () => computeWeeklyStreak(calendar?.activities ?? [], year, to),
    [calendar?.activities, year, to],
  )

  if (!open) return null

  const topSport = [...(summary?.sports ?? [])].sort((a, b) => b.count - a.count)[0]
  const [topSportName] = meta(topSport?.sport ?? 'running')
  const c = summary?.current
  const p = summary?.previous

  const validNights = (sleep?.nights ?? []).filter((n) => n.hours != null)
  const avgSleep = validNights.length
    ? validNights.reduce((s, n) => s + (n.hours ?? 0), 0) / validNights.length
    : null
  const validHrvs = (sleep?.hrvs ?? []).filter((h) => h.hrv != null)
  const avgHrv = validHrvs.length
    ? validHrvs.reduce((s, h) => s + (h.hrv ?? 0), 0) / validHrvs.length
    : null
  const vo2 = perf?.oxygen.filter((o) => o.metric === 'generic').at(-1)?.value ?? null
  const lastFit = perf?.fitness.at(-1)
  const t = themes[theme]

  const yearRows = [
    ['Días de actividad', c ? num(c.days) : '—', pctDiff(c?.days ?? null, p?.days ?? null)],
    [
      'Distancia total',
      c?.meters != null ? num(c.meters / 1000, 0) + ' km' : '—',
      pctDiff(c?.meters ?? null, p?.meters ?? null),
    ],
    [
      'Tiempo total',
      c?.seconds != null ? num(c.seconds / 3600, 0) + ' h' : '—',
      pctDiff(c?.seconds ?? null, p?.seconds ?? null),
    ],
    [
      'Desnivel total',
      c?.elevation != null ? num(c.elevation, 0) + ' m' : '—',
      pctDiff(c?.elevation ?? null, p?.elevation ?? null),
    ],
  ] as const

  const trophyRows = [3, 2, 1, 0].map((idx) => {
    const m = distances[idx]!
    const mark = perf?.records.find((r) => r.meters === m)
    return {
      label: ['1 km', '5 km', '10 km', 'Media maratón'][idx]!,
      value: mark ? clock(mark.seconds) : '—',
    }
  })

  const recoveryRows = [
    ['VO₂ máx.', vo2 != null ? num(vo2, 1) + ' ml/kg/min' : '—'],
    ['Fitness (CTL)', lastFit ? num(lastFit.ctl, 1) : '—'],
    ['Sueño medio', avgSleep != null ? num(avgSleep, 1) + ' h' : '—'],
    ['HRV nocturno', avgHrv != null ? num(avgHrv, 0) + ' ms' : '—'],
  ] as const

  const renderCanvasBlob = async (): Promise<Blob> => {
    const W = 1080
    const H = format === 'story' ? 1920 : 1350
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!

    const grad = ctx.createLinearGradient(0, 0, W * 0.4, H)
    grad.addColorStop(0, t.bg1)
    grad.addColorStop(1, t.bg2)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)

    const glow = ctx.createRadialGradient(W * 0.5, H * 0.92, 40, W * 0.5, H * 0.92, 680)
    glow.addColorStop(0, t.accent + '44')
    glow.addColorStop(1, 'transparent')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, W, H)

    const pad = 88
    const topY = format === 'story' ? 160 : 105

    if (slide === 'year') {
      ctx.fillStyle = '#f8fafc'
      ctx.font = '700 44px system-ui, -apple-system, sans-serif'
      ctx.fillText('Deporte más destacado', pad, topY)

      ctx.fillStyle = t.accent
      ctx.font = '800 72px system-ui, -apple-system, sans-serif'
      ctx.fillText(topSportName, pad, topY + 95)

      let y = topY + (format === 'story' ? 300 : 220)
      const step = format === 'story' ? 270 : 195
      for (const [label, val, diff] of yearRows) {
        ctx.fillStyle = '#e2e8f0'
        ctx.font = '600 36px system-ui, -apple-system, sans-serif'
        ctx.fillText(label, pad, y)
        ctx.fillStyle = '#ffffff'
        ctx.font = '800 92px system-ui, -apple-system, sans-serif'
        ctx.fillText(val, pad, y + 96)
        if (diff) {
          ctx.fillStyle = '#ffffff'
          ctx.font = '700 34px system-ui, -apple-system, sans-serif'
          ctx.textAlign = 'right'
          ctx.fillText(`${diff.up ? '▲' : '▼'} ${diff.text}`, W - pad, y + 54)
          ctx.fillStyle = '#94a3b8'
          ctx.font = '500 28px system-ui, -apple-system, sans-serif'
          ctx.fillText(`vs. ${Number(year) - 1}`, W - pad, y + 92)
          ctx.textAlign = 'left'
        }
        y += step
      }
    } else if (slide === 'streak') {
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '700 36px system-ui, -apple-system, sans-serif'
      ctx.fillText('SERIE SEMANAL MÁS LARGA', pad, topY)

      const cx = W / 2
      const cy = topY + (format === 'story' ? 360 : 260)
      ctx.strokeStyle = t.accent
      ctx.lineWidth = 18
      ctx.beginPath()
      ctx.arc(cx, cy, 210, 0, Math.PI * 2)
      ctx.stroke()

      ctx.fillStyle = t.accent
      ctx.beginPath()
      ctx.arc(cx, cy, 172, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.font = '800 132px system-ui, -apple-system, sans-serif'
      ctx.fillText(String(streak.bestLen), cx, cy + 36)
      ctx.font = '700 34px system-ui, -apple-system, sans-serif'
      ctx.fillText('SEMANAS', cx, cy + 105)

      ctx.font = '700 54px system-ui, -apple-system, sans-serif'
      ctx.fillText(`${formatShortDate(streak.bestStart)} - ${formatShortDate(streak.bestEnd)}`, cx, cy + 310)
      ctx.textAlign = 'left'

      const cols = 13
      const cellW = (W - pad * 2) / cols
      const gridTop = cy + (format === 'story' ? 400 : 370)
      streak.weeks.slice(0, 52).forEach((w, idx) => {
        const gx = pad + (idx % cols) * cellW + cellW / 2
        const gy = gridTop + Math.floor(idx / cols) * 76
        ctx.fillStyle = w.active ? t.accent : 'rgba(255,255,255,0.08)'
        ctx.beginPath()
        ctx.arc(gx, gy, 24, 0, Math.PI * 2)
        ctx.fill()
      })
    } else if (slide === 'trophies') {
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '700 36px system-ui, -apple-system, sans-serif'
      ctx.fillText('VITRINA DE TROFEOS', pad, topY)

      const labels = ['21K', '10K', '5K', '1K']
      const badgeY = topY + (format === 'story' ? 320 : 230)
      labels.forEach((lbl, idx) => {
        const cx = pad + 150 + idx * 205
        ctx.save()
        ctx.translate(cx, badgeY)
        ctx.rotate(Math.PI / 4)
        ctx.fillStyle = t.accent
        ctx.beginPath()
        ctx.roundRect(-82, -82, 164, 164, 24)
        ctx.fill()
        ctx.restore()
        ctx.fillStyle = '#ffffff'
        ctx.font = '800 42px system-ui, -apple-system, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('PR', cx, badgeY - 4)
        ctx.font = '700 26px system-ui, -apple-system, sans-serif'
        ctx.fillText(lbl, cx, badgeY + 34)
      })
      ctx.textAlign = 'left'

      const gridY = badgeY + (format === 'story' ? 320 : 230)
      trophyRows.forEach((row, idx) => {
        const col = idx % 2
        const rIdx = Math.floor(idx / 2)
        const x = pad + col * 460
        const ry = gridY + rIdx * (format === 'story' ? 240 : 185)
        ctx.fillStyle = '#cbd5e1'
        ctx.font = '600 34px system-ui, -apple-system, sans-serif'
        ctx.fillText(row.label, x, ry)
        ctx.fillStyle = '#ffffff'
        ctx.font = '800 84px system-ui, -apple-system, sans-serif'
        ctx.fillText(row.value, x, ry + 92)
      })
    } else {
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '700 36px system-ui, -apple-system, sans-serif'
      ctx.fillText('ESTADO Y RECUPERACIÓN', pad, topY)
      ctx.fillStyle = t.accent
      ctx.font = '800 72px system-ui, -apple-system, sans-serif'
      ctx.fillText('Forma física', pad, topY + 95)

      let y = topY + (format === 'story' ? 300 : 220)
      const step = format === 'story' ? 270 : 195
      for (const [label, val] of recoveryRows) {
        ctx.fillStyle = '#e2e8f0'
        ctx.font = '600 36px system-ui, -apple-system, sans-serif'
        ctx.fillText(label, pad, y)
        ctx.fillStyle = '#ffffff'
        ctx.font = '800 88px system-ui, -apple-system, sans-serif'
        ctx.fillText(val, pad, y + 94)
        y += step
      }
    }

    const barH = 112
    ctx.fillStyle = t.accent
    ctx.fillRect(0, H - barH, W, barH)
    ctx.fillStyle = '#091326'
    ctx.font = '800 38px system-ui, -apple-system, sans-serif'
    ctx.fillText(`CUMBRE · TU AÑO DEPORTIVO ${year}`, pad, H - 42)

    return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
  }

  const downloadPng = async () => {
    setExporting(true)
    try {
      const blob = await renderCanvasBlob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `cumbre-${slide}-${year}-${format}.png`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  const sharePng = async () => {
    setExporting(true)
    try {
      const blob = await renderCanvasBlob()
      const file = new File([blob], `cumbre-${slide}-${year}-${format}.png`, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Cumbre · Año deportivo ${year}` })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        URL.revokeObjectURL(url)
      }
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="wrapped-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Tu año deportivo ${year}`} onClick={onClose}>
      <div className="wrapped-modal" onClick={(e) => e.stopPropagation()}>
        <div className="wrapped-modal-top">
          <div className="wrapped-progress" aria-label="Progreso">
            {SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={s.label}
                className={i < index ? 'done' : i === index ? (paused ? 'current paused' : 'current') : ''}
                onClick={() => setIndex(i)}
              >
                <span
                  key={i === index ? `${index}-${paused}` : s.id}
                  style={
                    i === index
                      ? { background: t.accent, animationDuration: `${SLIDE_MS}ms` }
                      : i < index
                        ? { background: t.accent }
                        : undefined
                  }
                />
              </button>
            ))}
          </div>
          <div className="wrapped-toolbar">
            <div className="wrapped-controls">
              <Select label="Año" value={year} set={setYear}>
                {[currentYear, currentYear - 1].map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </Select>
              <Select label="Formato" value={format} set={(v) => setFormat(v as Format)}>
                <option value="story">9:16</option>
                <option value="post">4:5</option>
              </Select>
              <Select label="Estilo" value={theme} set={(v) => setTheme(v as Theme)}>
                {Object.entries(themes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                className="wrapped-close"
                aria-label={paused ? 'Reanudar' : 'Pausar'}
                title={paused ? 'Reanudar' : 'Pausar'}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button type="button" className="wrapped-close" aria-label="Cerrar" onClick={onClose}>
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        <div className="wrapped-carousel">
          <button
            type="button"
            className="wrapped-nav"
            aria-label="Anterior"
            onClick={() => setIndex((i) => (i - 1 + SLIDES.length) % SLIDES.length)}
          >
            <ChevronLeft size={22} />
          </button>

          <div
            className={'wrapped-card ' + format}
            style={{
              background: `linear-gradient(160deg, ${t.bg1} 0%, ${t.bg2} 100%)`,
              '--w-accent': t.accent,
            } as React.CSSProperties}
          >
            <div className="wrapped-inner">
              {slide === 'year' && (
                <>
                  <div className="wrapped-head-row">
                    <div>
                      <small className="wrapped-kicker-plain">Deporte más destacado</small>
                      <div className="mt-2">
                        <SportGlyph sport={topSport?.sport ?? 'running'} color={t.accent} />
                      </div>
                    </div>
                    <div className="wrapped-user-shield" style={{ borderColor: t.accent }}>
                      <div>{userName?.[0]?.toUpperCase() || 'C'}</div>
                      <span style={{ color: t.accent }}>ATLETA</span>
                    </div>
                  </div>

                  <div className="wrapped-rows">
                    {yearRows.map(([label, val, diff]) => (
                      <div className="between" key={label}>
                        <div>
                          <small>{label}</small>
                          <strong>{val}</strong>
                        </div>
                        {diff && (
                          <span className="wrapped-diff">
                            <b>
                              {diff.up ? '▲' : '▼'} {diff.text}
                            </b>
                            <small>vs. {Number(year) - 1}</small>
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}

              {slide === 'streak' && (
                <>
                  <small className="wrapped-kicker">SERIE SEMANAL MÁS LARGA</small>
                  <div className="wrapped-streak-ring" style={{ borderColor: t.accent }}>
                    <div className="wrapped-streak-flame" style={{ background: t.accent }}>
                      <Flame size={22} className="mb-1 opacity-80" />
                      <strong>{streak.bestLen}</strong>
                      <span>SEMANAS</span>
                    </div>
                  </div>
                  <div className="wrapped-streak-dates">
                    {formatShortDate(streak.bestStart)} - {formatShortDate(streak.bestEnd)}
                  </div>
                  <div className="wrapped-weeks-grid">
                    {streak.weeks.slice(0, 52).map((w, idx) => (
                      <span
                        key={w.key + idx}
                        className={w.active ? 'active' : ''}
                        style={w.active ? { background: t.accent } : undefined}
                      >
                        {w.active && <Check size={9} strokeWidth={3} />}
                      </span>
                    ))}
                  </div>
                </>
              )}

              {slide === 'trophies' && (
                <>
                  <small className="wrapped-kicker">VITRINA DE TROFEOS</small>
                  <div className="wrapped-prs">
                    {['21K', '10K', '5K', '1K'].map((b) => (
                      <div key={b} className="wrapped-diamond" style={{ background: t.accent }}>
                        <div>
                          <Trophy size={14} />
                          <b>PR</b>
                          <span>{b}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="wrapped-grid">
                    {trophyRows.map((r) => (
                      <div key={r.label}>
                        <small>{r.label}</small>
                        <strong>{r.value}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {slide === 'recovery' && (
                <>
                  <small className="wrapped-kicker">ESTADO Y RECUPERACIÓN</small>
                  <strong className="wrapped-hero" style={{ color: t.accent }}>
                    Forma física
                  </strong>
                  <div className="wrapped-rows">
                    {recoveryRows.map(([label, val]) => (
                      <div key={label}>
                        <small>{label}</small>
                        <strong>{val}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="wrapped-banner" style={{ background: t.accent }}>
              CUMBRE · TU AÑO DEPORTIVO {year}
            </div>
          </div>

          <button
            type="button"
            className="wrapped-nav"
            aria-label="Siguiente"
            onClick={() => setIndex((i) => (i + 1) % SLIDES.length)}
          >
            <ChevronRight size={22} />
          </button>
        </div>

        <div className="wrapped-modal-actions">
          <Button disabled={exporting} onClick={downloadPng}>
            <Download size={16} />{' '}
            {exporting ? 'Generando…' : `Descargar PNG (${format === 'story' ? '1080×1920' : '1080×1350'})`}
          </Button>
          <Button variant="outline" disabled={exporting} onClick={sharePng}>
            <Share2 size={16} /> Compartir
          </Button>
        </div>
      </div>
    </div>
  )
}

export { Sparkles, Award }
