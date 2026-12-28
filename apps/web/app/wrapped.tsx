import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Pause,
  Play,
  Share2,
  X,
  ImageMinus,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
import {
  distances,
  monday,
  shift,
  today,
  type Activity,
  type Summary,
  type Insights,
} from '@cumbre/types'
import { date, meta, num, Select, useData } from './shared'
import { clock, usePerformance } from './kpis'
import {
  emptyHighlight,
  paint,
  palettes,
  type Artwork,
  type Highlight,
  type Style,
  type Row,
  type Streak,
  type Slide,
} from './wrapper-art'

const slides: { id: Slide; label: string }[] = [
  { id: 'cover', label: 'Portada Wrapped' },
  { id: 'year', label: 'Deporte más destacado' },
  { id: 'streak', label: 'Serie semanal más larga' },
  { id: 'trophies', label: 'Vitrina de trofeos' },
  { id: 'recovery', label: 'Forma y sueño' },
  { id: 'month', label: 'Tu mes más activo' },
  { id: 'longest', label: 'Tu sesión más larga' },
  { id: 'cycling', label: 'Tu año en bici' },
]
type Session = Activity & {
  insights?: Insights | null
  maxSpeed?: number | null
  maxPower?: number | null
}
type Props = { open: boolean; onClose: () => void; userName?: string | null; defaultYear?: number }
type Sleep = {
  nights: { day: string; hours: number | null }[]
  hrvs: { day: string; hrv: number | null }[]
}
const slideMs = 6500
function formatDay(day: string) {
  const [y, m, d] = day.split('-')
  return Number(d) + '/' + Number(m) + '/' + y
}
function weeklyStreak(activities: Session[], from: string, to: string): Streak {
  const active = new Set(activities.map((a) => monday(a.day)))
  const weeks = []
  let count = 0,
    current = 0,
    last = -1
  const first = monday(from)
  for (let cursor = first; cursor <= to; cursor = shift(cursor, 7)) {
    const hit = active.has(cursor)
    current = hit ? current + 1 : 0
    weeks.push({ active: hit, inRun: false })
    if (current > 0 && current >= count) {
      count = current
      last = weeks.length - 1
    }
  }
  for (let i = last - count + 1; i <= last; i++) weeks[i].inRun = true
  const start = shift(first, (last - count + 1) * 7)
  const end = shift(first, last * 7 + 6)
  return {
    count,
    last,
    weeks,
    dates: count ? formatDay(start) + ' – ' + formatDay(end > to ? to : end) : 'Sin semanas activas',
  }
}
function yearStats(c: Summary['current'] | undefined, p: Summary['current'] | undefined) {
  return (
    [
      ['days', 'Días de actividad', 1, ''],
      ['meters', 'Distancia total', 1000, ' km'],
      ['seconds', 'Tiempo total', 3600, ' h'],
      ['elevation', 'Desnivel total', 1, ' m'],
    ] as const
  ).map(([field, label, divisor, unit]) => {
    const a = c?.[field],
      b = p?.[field]
    return {
      label,
      value: a != null ? num(a / divisor) + unit : '—',
      change: a != null && b ? (a / b - 1) * 100 : null,
    }
  })
}
function trophies(activities: Session[]): Row[] {
  return [3, 2, 1, 0].map((i) => {
    const times = activities
      .flatMap((a) => (a.sport === 'running' ? (a.insights?.splits?.[i] ?? []) : []))
      .filter((s) => s > 0)
    const seconds = times.length ? Math.min(...times) : null
    return {
      label: ['1 km', '5 km', '10 km', 'Media maratón'][i],
      badge: Math.floor(distances[i] / 1000) + 'K',
      value: seconds ? clock(seconds).replace(/^0:/, '') : '—',
    }
  })
}
function bestMonth(sessions: Session[], year: string): Highlight | null {
  if (!sessions.length) return null
  const months = Array.from({ length: 12 }, (_, i) => ({
    first: year + '-' + String(i + 1).padStart(2, '0') + '-01',
    days: new Set<string>(),
    count: 0,
    seconds: 0,
    complete: true,
  }))
  for (const session of sessions) {
    const month = months[Number(session.day.slice(5, 7)) - 1]
    month.days.add(session.day)
    month.count++
    if (session.seconds == null) month.complete = false
    else month.seconds += session.seconds
  }
  // En caso de empate, priorizar más sesiones y después el primer mes.
  const best = months.reduce((a, b) =>
    b.days.size > a.days.size || (b.days.size === a.days.size && b.count > a.count) ? b : a,
  )
  const name = date(best.first, { month: 'long' })
  return {
    kind: 'month',
    title: name[0].toUpperCase() + name.slice(1),
    caption: best.days.size + (best.days.size === 1 ? ' día activo' : ' días activos'),
    bars: months.map((m) => ({
      label: date(m.first, { month: 'short' }).slice(0, 3),
      days: m.days.size,
      selected: m === best,
    })),
    rows: [
      { label: 'Sesiones', value: num(best.count) },
      { label: 'Tiempo total', value: best.complete ? clock(best.seconds) : '—' },
    ],
  }
}
function longestSession(sessions: Session[]): Highlight | null {
  let best: Session | undefined
  for (const session of sessions) {
    if ((session.seconds ?? 0) > (best?.seconds ?? 0)) best = session
  }
  if (!best?.seconds) return null
  const rows: Row[] = []
  if (best.meters && best.meters > 0) {
    const distance = best.meters < 1000 ? num(best.meters) + ' m' : num(best.meters / 1000, 2) + ' km'
    rows.push({ label: 'Distancia', value: distance })
  }
  if (best.elevation && best.elevation > 0)
    rows.push({ label: 'Desnivel', value: num(best.elevation) + ' m' })
  if (best.calories && best.calories > 0)
    rows.push({ label: 'Energía', value: num(best.calories) + ' kcal' })
  if (best.heartRate && best.heartRate > 0)
    rows.push({ label: 'FC media', value: num(best.heartRate) + ' ppm' })
  return {
    kind: 'longest',
    sport: best.sport,
    title: clock(best.seconds),
    caption: meta(best.sport)[0] + ' · ' + date(best.day, { day: 'numeric', month: 'long' }),
    rows: rows.slice(0, 2),
  }
}
function describeHighlight(highlight: Highlight | null, slide: 'month' | 'longest') {
  if (!highlight) return emptyHighlight[slide]
  return [
    highlight.title,
    highlight.caption,
    ...highlight.rows.map(({ label, value }) => label + ' ' + value),
    ...(highlight.kind === 'month' ? highlight.bars.map(({ label, days }) => label + ' ' + days) : []),
  ].join('. ')
}
function average(values: (number | null)[], unit: string, digits: number) {
  const valid = values.filter((v) => v !== null)
  return valid.length ? num(valid.reduce((s, n) => s + n, 0) / valid.length, digits) + unit : '—'
}
function loadImage(src: string) {
  const img = new Image()
  img.src = src
  return img.decode().then(() => img)
}
export function WrappedModal(props: Props) {
  return props.open ? <Viewer {...props} /> : null
}
function Viewer({ defaultYear, onClose, userName }: Props) {
  const currentYear = Number(today().slice(0, 4))
  const year = String(defaultYear ?? currentYear)
  const [format, setFormat] = useState('story')
  const [index, setIndex] = useState(0)
  const [theme, setTheme] = useState<Style>('strava')
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [exporting, setExporting] = useState(false)
  const [notice, setNotice] = useState('')
  const [assets, setAssets] = useState<{ mountain: HTMLImageElement | null }>()
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const touch = useRef<number | null>(null)
  const from = year + '-01-01',
    to = +year === currentYear ? today() : year + '-12-31'
  const prior = Number(year) - 1
  const priorEnd = prior + to.slice(4)
  const summary = useData<Summary>('dashboard/summary?from=' + from + '&to=' + to)
  const previous = useData<Summary>('dashboard/summary?from=' + prior + '-01-01&to=' + priorEnd)
  const calendar = useData<{ activities: Session[] }>('calendar?from=' + from + '&to=' + to)
  const perf = usePerformance()
  const sleep = useData<Sleep>('sleep/summary')
  const hasCycling = (calendar.data?.activities ?? []).some(
    (a) => a.day >= from && a.day <= to && a.sport === 'cycling',
  )
  const activeSlides = useMemo(
    () => (hasCycling ? slides : slides.filter((s) => s.id !== 'cycling')),
    [hasCycling],
  )
  const safeIndex = index < activeSlides.length ? index : 0
  const slide = activeSlides[safeIndex].id
  const pending =
    slide === 'year'
      ? summary.isPending || previous.isPending
      : slide === 'recovery'
        ? perf.isPending || sleep.isPending
        : calendar.isPending
  const error =
    slide === 'year' ? summary.error : slide === 'recovery' ? perf.error && sleep.error : calendar.error
  const ready = !!assets && !pending && !error
  const art = useMemo<Artwork>(() => {
    const top = summary.data?.sports.slice().sort((a, b) => b.count - a.count)[0]
    const inYear = (v: { day: string }) => v.day >= from && v.day <= to
    const oxygen = perf.data?.oxygen.filter((o) => o.metric === 'generic' && inYear(o)).at(-1)?.value
    const ctl = perf.data?.fitness.filter(inYear).at(-1)?.ctl
    const sessions = calendar.data?.activities.filter(inYear) ?? []
    const cycling = sessions.filter((s) => s.sport === 'cycling')
    const bikeMeters = cycling.reduce((sum, s) => sum + (s.meters ?? 0), 0)
    const bestSpeedPeak = cycling
      .filter((s) => (s.maxSpeed ?? 0) > 0)
      .sort((a, b) => (b.maxSpeed ?? 0) - (a.maxSpeed ?? 0))[0]
    const bestSpeedAvg = cycling
      .filter((s) => (s.speed ?? 0) > 0)
      .sort((a, b) => (b.speed ?? 0) - (a.speed ?? 0))[0]
    const bestPowerPeak = cycling
      .filter((s) => (s.maxPower ?? 0) > 0)
      .sort((a, b) => (b.maxPower ?? 0) - (a.maxPower ?? 0))[0]
    const bestPowerAvg = cycling
      .filter((s) => (s.power ?? 0) > 0)
      .sort((a, b) => (b.power ?? 0) - (a.power ?? 0))[0]
    const speedSource = bestSpeedPeak ?? bestSpeedAvg
    const powerSource = bestPowerPeak ?? bestPowerAvg
    const maxBikeSpeed = bestSpeedPeak
      ? (bestSpeedPeak.maxSpeed ?? 0) * 3.6
      : bestSpeedAvg
        ? (bestSpeedAvg.speed ?? 0) * 3.6
        : null
    const maxBikePower = bestPowerPeak
      ? bestPowerPeak.maxPower ?? 0
      : bestPowerAvg
        ? bestPowerAvg.power ?? 0
        : null
    const rows =
      slide === 'year'
        ? yearStats(summary.data?.current, previous.data?.current)
        : slide === 'trophies'
          ? trophies(sessions)
          : slide === 'cycling'
            ? [
                { label: 'Km totales en bici', value: bikeMeters > 0 ? num(bikeMeters / 1000, 0) + ' km' : '—' },
                {
                  label: bestSpeedPeak ? 'Velocidad máxima' : 'Mejor vel. media',
                  value: maxBikeSpeed != null ? num(maxBikeSpeed, 1) + ' km/h' : '—',
                  badge: speedSource?.title ? speedSource.title.slice(0, 18) : undefined,
                },
                {
                  label: bestPowerPeak ? 'Watios máximos' : 'Mejor potencia media',
                  value: maxBikePower != null ? num(maxBikePower, 0) + ' W' : '—',
                  badge: powerSource?.title ? powerSource.title.slice(0, 18) : undefined,
                },
                { label: 'Salidas en bici', value: num(cycling.length, 0) },
              ]
            : slide === 'recovery'
            ? [
                { label: 'VO₂ máx.', value: oxygen == null ? '—' : num(oxygen, 1) + ' ml/kg/min' },
                { label: 'Fitness (CTL)', value: ctl == null ? '—' : num(ctl, 1) },
                {
                  label: 'Sueño medio',
                  value: average(sleep.data?.nights.filter(inYear).map((n) => n.hours) ?? [], ' h', 1),
                },
                {
                  label: 'HRV nocturno',
                  value: average(sleep.data?.hrvs.filter(inYear).map((n) => n.hrv) ?? [], ' ms', 0),
                },
              ]
            : []
    return {
      year,
      slide,
      style: theme,
      initial: userName?.trim()[0]?.toUpperCase() || 'C',
      photo: photo ?? assets?.mountain ?? null,
      custom: !!photo,
      sport: top?.sport ?? '',
      sportName: top ? meta(top.sport)[0] : '',
      streak: weeklyStreak(sessions, from, to),
      highlight:
        slide === 'month'
          ? bestMonth(sessions, year)
          : slide === 'longest'
            ? longestSession(sessions)
            : null,
      rows,
    }
  }, [
    year,
    slide,
    theme,
    userName,
    photo,
    assets,
    from,
    to,
    summary.data,
    previous.data,
    calendar.data,
    perf.data,
    sleep.data,
  ])

  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    let cancelled = false
    Promise.all([
      loadImage('/cumbre.png').catch(() => null),
      document.fonts.load('800 64px Wrapper').catch(() => null),
    ]).then(([mountain]) => {
      if (!cancelled) setAssets({ mountain })
    })
    return () => {
      cancelled = true
      el.close()
      document.body.style.overflow = previousOverflow
    }
  }, [])
  useLayoutEffect(() => {
    if (canvas.current && ready) paint(canvas.current, art)
  }, [art, format, ready])
  const playing = ready && !paused && !exporting
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % activeSlides.length), slideMs)
    return () => clearTimeout(timer)
  }, [playing, safeIndex, activeSlides.length, year, format, theme])
  function move(delta: number) {
    setIndex((i) => (i + delta + activeSlides.length) % activeSlides.length)
    setNotice('')
  }
  async function pick(file?: File) {
    if (!file) return
    const url = URL.createObjectURL(file)
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Error()
      setPhoto(await loadImage(url))
      setNotice('')
    } catch {
      setNotice('Elige una imagen JPG, PNG o WebP válida.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  async function save(share: boolean) {
    const card = canvas.current
    if (!card || !ready || exporting) return
    dialog.current?.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus()
    setExporting(true)
    setNotice('')
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        card.toBlob((b) => (b ? resolve(b) : reject(Error())), 'image/png'),
      )
      const file = new File([blob], 'cumbre-' + slide + '-' + year + '-' + format + '.png', {
        type: 'image/png',
      })
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Cumbre · Tu año deportivo ' + year })
      } else {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setNotice('No se pudo guardar la tarjeta. Prueba a descargarla de nuevo.')
    } finally {
      setExporting(false)
    }
  }
  const description =
    slide === 'month' || slide === 'longest'
      ? describeHighlight(art.highlight, slide)
      : slide === 'streak'
        ? art.streak.count + (art.streak.count === 1 ? ' semana · ' : ' semanas · ') + art.streak.dates
        : art.rows
            .map(
              (r) =>
                r.label +
                ' ' +
                r.value +
                (r.change == null ? '' : ' (' + num(r.change) + ' % frente a ' + prior + ')'),
            )
            .join('. ')
  return (
    <dialog
      ref={dialog}
      className="wrapped-modal-backdrop"
      aria-label={'Tu año deportivo ' + year}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
        if (e.key === 'ArrowRight') move(1)
        if (e.key === 'ArrowLeft') move(-1)
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault()
          setPaused((p) => !p)
        }
      }}
    >
      <div className="wrapped-modal">
        <div className="wrapped-modal-top">
          <div className="wrapped-progress" aria-label="Tarjetas">
            {activeSlides.map((s, i) => (
              <button
                type="button"
                key={s.id}
                aria-label={s.label}
                aria-current={index === i ? 'step' : undefined}
                className={i < index ? 'done' : i === index ? (playing ? 'current' : 'done') : ''}
                onClick={() => {
                  setIndex(i)
                  setNotice('')
                }}
              >
                <span
                  key={[index, playing, year, format, theme].join('-')}
                  style={{ background: palettes[theme].main, animationDuration: slideMs + 'ms' }}
                />
              </button>
            ))}
          </div>
          <div className="wrapped-toolbar">
            <div className="wrapped-controls">
              <Select label="Formato" value={format} set={setFormat}>
                <option value="story">9:16</option>
                <option value="post">4:5</option>
              </Select>
              <Select label="Estilo" value={theme} set={(v) => setTheme(v as Style)}>
                {Object.entries(palettes).map(([k, p]) => (
                  <option value={k} key={k}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <button
                className="wrapped-close"
                aria-label={paused ? 'Reanudar' : 'Pausar'}
                onClick={() => setPaused((v) => !v)}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button className="wrapped-close" aria-label="Cerrar" onClick={onClose}>
                <X size={18} />
              </button>
            </div>
          </div>
        </div>
        <div className="wrapped-carousel">
          <button className="wrapped-nav" aria-label="Anterior" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <div
            className="wrapped-stage"
            onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const delta = (touch.current ?? 0) - e.changedTouches[0].clientX
              if (touch.current != null && Math.abs(delta) > 45) move(Math.sign(delta))
              touch.current = null
            }}
          >
            {ready ? (
              <canvas
                ref={canvas}
                key={slide}
                className="wrapped-card"
                width={1080}
                height={format === 'story' ? 1920 : 1350}
                role="img"
                aria-label={
                  activeSlides[safeIndex].label +
                  ' · ' +
                  year +
                  (slide === 'year' && art.sportName ? ' · ' + art.sportName : '') +
                  '. ' +
                  description
                }
              />
            ) : error ? (
              <div className="notice" role="alert">
                No se pudo cargar la tarjeta.
                <Button
                  onClick={() => {
                    dialog.current?.querySelector<HTMLButtonElement>('[aria-current="step"]')?.focus()
                    if (slide === 'year') void summary.refetch()
                    else if (slide === 'recovery') {
                      void perf.refetch()
                      void sleep.refetch()
                    } else void calendar.refetch()
                  }}
                >
                  Reintentar
                </Button>
              </div>
            ) : (
              <p role="status">Preparando tarjeta…</p>
            )}
          </div>
          <button className="wrapped-nav" aria-label="Siguiente" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
        {notice && <p role="alert">{notice}</p>}
        <div className="wrapped-modal-actions">
          {slide === 'year' && (
            <>
              <input
                ref={input}
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  void pick(e.currentTarget.files?.[0])
                  e.currentTarget.value = ''
                }}
              />
              <Button
                variant="outline"
                aria-label={photo ? 'Quitar foto' : 'Añadir foto'}
                title={photo ? 'Quitar foto' : 'Añadir foto al escudo solo en este dispositivo'}
                onClick={() => {
                  setPaused(true)
                  if (photo) setPhoto(null)
                  else input.current?.click()
                }}
              >
                {photo ? <ImageMinus size={17} /> : <Camera size={17} />}
                <span>{photo ? 'Quitar foto' : 'Foto'}</span>
              </Button>
            </>
          )}
          <Button disabled={!ready || exporting} onClick={() => save(false)}>
            <Download size={16} />
            {exporting ? 'Generando…' : 'Descargar PNG'}
          </Button>
          <Button
            variant="outline"
            aria-label="Compartir"
            disabled={!ready || exporting}
            onClick={() => save(true)}
          >
            <Share2 size={16} />
            <span>Compartir</span>
          </Button>
        </div>
      </div>
    </dialog>
  )
}
