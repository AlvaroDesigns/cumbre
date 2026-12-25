import { useState } from 'react'
import { Link } from 'wouter'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Flag, Plus, Pencil, Trash2, Trophy } from 'lucide-react'
import { Button } from '@cumbre/ui'
import { phases, shift, span, today, type Race } from '@cumbre/types'
import { api, date, meta, Modal, num, Pending, SportOptions } from './shared'
import { clock, Fitness, pace, usePerformance, ZonesCard } from './kpis'

const phaseColors: Record<string, string> = {
  Base: '#64e5ff',
  Construcción: '#b3a0ff',
  Intensidad: '#ff9aac',
  Competición: '#c3ef89',
  Recuperación: '#ffda79',
}

function parseClock(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const parts = s.split(':').map(Number)
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2])
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1])
  return null
}

function RaceModal({ race, close }: { race?: Race; close: () => void }) {
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (f: FormData) => {
      const payload = {
        title: String(f.get('title')),
        day: String(f.get('day')),
        sport: String(f.get('sport')),
        meters: Math.round(Number(f.get('km')) * 1000),
        targetSeconds: parseClock(String(f.get('target'))),
        actualSeconds: parseClock(String(f.get('actual'))),
        priority: Number(f.get('priority')),
      }
      return race ? api('goals/' + race.id, 'PATCH', payload) : api('goals', 'POST', payload)
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['performance/summary'] })
      close()
    },
  })
  const del = useMutation({
    mutationFn: () => api('goals/' + race!.id, 'DELETE'),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['performance/summary'] })
      close()
    },
  })
  return (
    <Modal title={race ? 'Editar competición' : 'Nueva competición'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(new FormData(e.currentTarget))
        }}
      >
        <label>
          Nombre
          <input name="title" required maxLength={90} defaultValue={race?.title ?? ''} placeholder="Ej. Media Maratón de Berlín" />
        </label>
        <div className="pair">
          <label>
            Fecha
            <input name="day" type="date" required defaultValue={race?.day ?? shift(today(), 90)} />
          </label>
          <label>
            Deporte
            <select name="sport" defaultValue={race?.sport ?? 'running'}>
              <SportOptions />
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Distancia (km)
            <input name="km" type="number" step="0.01" min="0.1" max="5000" required defaultValue={race ? race.meters / 1000 : 21.1} />
          </label>
          <label>
            Prioridad
            <select name="priority" defaultValue={String(race?.priority ?? 1)}>
              <option value="1">A · Objetivo principal</option>
              <option value="2">B · Preparatoria</option>
              <option value="3">C · Control / Test</option>
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Tiempo objetivo (h:mm:ss)
            <input name="target" placeholder="1:25:00" defaultValue={race?.targetSeconds ? clock(race.targetSeconds) : ''} />
          </label>
          <label>
            Marca real (opcional)
            <input name="actual" placeholder="1:24:10" defaultValue={race?.actualSeconds ? clock(race.actualSeconds) : ''} />
          </label>
        </div>
        <div className="between">
          {race ? (
            <Button type="button" variant="outline" disabled={del.isPending} onClick={() => del.mutate()}>
              <Trash2 size={15} /> Eliminar
            </Button>
          ) : (
            <span />
          )}
          <Button disabled={save.isPending}>Guardar competición</Button>
        </div>
        {(save.error || del.error) && <p role="alert">{(save.error || del.error)?.message}</p>}
      </form>
    </Modal>
  )
}

function BlockModal({ close }: { close: () => void }) {
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (f: FormData) =>
      api('season/blocks', 'POST', {
        name: String(f.get('name')),
        fromDay: String(f.get('fromDay')),
        toDay: String(f.get('toDay')),
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['performance/summary'] })
      close()
    },
  })
  return (
    <Modal title="Nuevo bloque de temporada" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate(new FormData(e.currentTarget))
        }}
      >
        <label>
          Fase
          <select name="name" defaultValue="Base">
            {phases.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label>
            Desde
            <input name="fromDay" type="date" required defaultValue={today()} />
          </label>
          <label>
            Hasta
            <input name="toDay" type="date" required defaultValue={shift(today(), 28)} />
          </label>
        </div>
        <Button disabled={save.isPending}>Añadir bloque</Button>
        {save.error && <p role="alert">{save.error.message}</p>}
      </form>
    </Modal>
  )
}

export function Season() {
  const { data, error } = usePerformance()
  const cache = useQueryClient()
  const [raceModal, setRaceModal] = useState<Race | 'new' | null>(null)
  const [blockModal, setBlockModal] = useState(false)
  const delBlock = useMutation({
    mutationFn: (id: string) => api('season/blocks/' + id, 'DELETE'),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['performance/summary'] }),
  })
  if (!data) return <Pending error={error} />

  const now = today()
  const upcoming = data.races.filter((r) => r.day >= now)
  const nextRace = upcoming[0]
  const secondRace = upcoming[1]
  const daysLeft = nextRace ? Math.max(0, Math.round((Date.parse(nextRace.day) - Date.parse(now)) / 86400000)) : null
  const bestFor = (meters: number) =>
    data.records.find((r) => Math.abs(r.meters - meters) <= 250)?.seconds ?? null

  // Timeline bounds
  const dates = [
    now,
    ...data.races.map((r) => r.day),
    ...data.blocks.flatMap((b) => [b.fromDay, b.toDay]),
  ].sort()
  const minDay = dates[0] < shift(now, -30) ? dates[0] : shift(now, -30)
  const maxDay = dates.at(-1)! > shift(now, 180) ? dates.at(-1)! : shift(now, 180)
  const totalDays = Math.max(30, span(minDay, maxDay))
  const pct = (d: string) => Math.max(0, Math.min(100, ((span(minDay, d) - 1) / totalDays) * 100))

  const weekMinutes = data.weekly.reduce((s, w) => s + w.minutes, 0)
  const weekFrom = shift(now, -((new Date(now).getUTCDay() + 6) % 7))
  const weekTo = shift(weekFrom, 6)

  return (
    <div className="stack season">
      <div className="insight-banner">
        <div>
          <p className="eyebrow">
            {nextRace
              ? `${daysLeft} días para ${nextRace.title} · ${date(nextRace.day, { dateStyle: 'medium' })}`
              : 'Planificación anual y objetivos'}
          </p>
          <h2 className="insight-title">
            {nextRace ? (
              <>
                {daysLeft} días para {nextRace.title}.{' '}
                <span>
                  {nextRace.targetSeconds
                    ? `El objetivo es ${clock(nextRace.targetSeconds)}.`
                    : `${num(nextRace.meters / 1000, 1)} km · ${meta(nextRace.sport)[0]}.`}
                </span>
              </>
            ) : (
              <>
                Diseña tu temporada. <span>Añade competiciones y bloques de carga.</span>
              </>
            )}
          </h2>
          {nextRace && (
            <small>
              {nextRace.targetSeconds && nextRace.sport === 'running'
                ? `${pace(nextRace.targetSeconds, nextRace.meters)} necesario`
                : `${num(nextRace.meters / 1000, 1)} km`}
              {bestFor(nextRace.meters) ? ` · Mejor marca ${clock(bestFor(nextRace.meters)!)}` : ''}
              {secondRace
                ? ` · ${secondRace.title} en ${Math.round((Date.parse(secondRace.day) - Date.parse(now)) / 86400000)} días`
                : ''}
            </small>
          )}
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" onClick={() => setBlockModal(true)}>
            <Plus size={15} /> Bloque
          </Button>
          <Button onClick={() => setRaceModal('new')}>
            <Plus size={15} /> Competición
          </Button>
        </div>
      </div>

      <section className="glass timeline">
        <div className="between flex-wrap mb-4">
          <h2>
            <Flag /> Línea temporal de temporada
          </h2>
          <span className="badge">Fases y competiciones</span>
        </div>
        <div className="timeline-track">
          <div className="timeline-races">
            {data.races.map((r) => (
              <button
                key={r.id}
                type="button"
                className="timeline-pin"
                style={{ left: pct(r.day) + '%' }}
                onClick={() => setRaceModal(r)}
                title={`${r.title} · ${date(r.day)}`}
              >
                <Trophy size={12} />
                <span>{r.title}</span>
                <small>{date(r.day)}</small>
              </button>
            ))}
          </div>
          <div className="timeline-blocks">
            {data.blocks.length === 0 ? (
              <p className="timeline-empty" style={{ textAlign: 'center', width: '100%' }}>
                Sin bloques definidos. Pulsa «+ Bloque» para planificar fases (Base, Construcción, Competición…).
              </p>
            ) : (
              <div className="timeline-today" style={{ left: pct(now) + '%' }}>
                <span>Hoy</span>
              </div>
            )}
            {data.blocks.map((b) => {
              const left = pct(b.fromDay)
              const right = pct(b.toDay)
              const width = Math.max(4, right - left)
              const color = phaseColors[b.name] ?? '#64e5ff'
              return (
                <div
                  key={b.id}
                  className="timeline-block"
                  style={{ left: left + '%', width: width + '%', borderColor: color + '88', background: color + '22' }}
                  title={`${b.name}: ${date(b.fromDay)} – ${date(b.toDay)}`}
                >
                  <span>{b.name}</span>
                  <button
                    type="button"
                    aria-label={`Eliminar bloque ${b.name}`}
                    onClick={() => delBlock.mutate(b.id)}
                  >
                    ×
                  </button>
                </div>
              )
            })}
          </div>
          <div className="between mt-2">
            <small>{date(minDay, { month: 'short', year: 'numeric' })}</small>
            <small>{date(maxDay, { month: 'short', year: 'numeric' })}</small>
          </div>
        </div>
      </section>

      <div className={'season-mid' + (upcoming.slice(0, 2).length < 2 ? ' two' : '')}>
        {upcoming.slice(0, 2).map((r) => {
          const best = r.actualSeconds ?? bestFor(r.meters)
          const target = r.targetSeconds
          const ratio = best && target ? Math.min(100, (target / best) * 100) : null
          const gap = best && target ? best - target : null
          return (
            <section className="glass" key={r.id}>
              <div className="between">
                <h2>{r.title}</h2>
                <div className="flex items-center gap-1">
                  <span className="badge">Prioridad {['A', 'B', 'C'][r.priority - 1] ?? 'A'}</span>
                  <Button size="icon" variant="ghost" aria-label={`Editar ${r.title}`} onClick={() => setRaceModal(r)}>
                    <Pencil size={15} />
                  </Button>
                </div>
              </div>
              <div className="big-measure">
                {target ? clock(target) : num(r.meters / 1000, 1) + ' km'}
              </div>
              <small>
                {date(r.day, { dateStyle: 'long' })}
                {best ? ` · Mejor marca ${clock(best)}` : ' · Sin marca previa registrada'}
              </small>
              {target && (
                <div className="race-bars">
                  <div>
                    <span>Objetivo</span>
                    <div className="track">
                      <div style={{ width: '100%', background: '#64e5ff' }} />
                    </div>
                    <strong>{r.sport === 'running' ? pace(target, r.meters) : clock(target)}</strong>
                  </div>
                  {best && ratio != null && (
                    <div>
                      <span>Mejor</span>
                      <div className="track">
                        <div style={{ width: ratio + '%', background: '#c3ef89' }} />
                      </div>
                      <strong>{r.sport === 'running' ? pace(best, r.meters) : clock(best)}</strong>
                    </div>
                  )}
                </div>
              )}
              <small className="mt-3">
                {gap == null
                  ? `${num(r.meters / 1000, 1)} km · ${meta(r.sport)[0]}`
                  : gap > 0
                    ? `${clock(gap)} por recortar${r.sport === 'running' ? ` · ${num((gap * 1000) / r.meters, 0)} s/km` : ''}`
                    : 'Objetivo ya superado con tu mejor marca'}
              </small>
            </section>
          )
        })}
        {upcoming.length < 2 && (
          <section className="glass flex flex-col justify-between">
            <div>
              <h2>
                <Trophy /> {upcoming.length === 0 ? 'Próxima competición' : 'Segunda cita'}
              </h2>
              <p className="mt-3">
                Define tus competiciones objetivo para seguir la cuenta atrás, el ritmo necesario y la carga de temporada.
              </p>
            </div>
            <Button className="mt-4 self-start" variant="outline" onClick={() => setRaceModal('new')}>
              <Plus size={15} /> Añadir competición
            </Button>
          </section>
        )}
        <Fitness data={data} from={shift(now, -120)} compact />
      </div>

      <div className="columns">
        <section className="glass">
          <div className="between flex-wrap">
            <h2>
              <CalendarDays /> Esta semana
            </h2>
            <span className="badge">
              {date(weekFrom)} – {date(weekTo)}
            </span>
          </div>
          <div className="big-measure">
            {num(weekMinutes)} <small>min planificados</small>
          </div>
          {data.weekly.length === 0 ? (
            <p className="mt-4">No hay sesiones planificadas para esta semana.</p>
          ) : (
            <div className="week-list">
              {data.weekly.map((w) => {
                const [name, color] = meta(w.sport)
                return (
                  <div className="week-row" key={w.id}>
                    <i style={{ background: color }} />
                    <div className="min-w-0">
                      <strong className="block truncate">{w.title}</strong>
                      <small>
                        {date(w.day, { weekday: 'short', day: 'numeric', month: 'short' })} · {name} ·{' '}
                        {w.completed ? 'Completado' : 'Planificado'}
                      </small>
                    </div>
                    <span>{w.minutes} min</span>
                  </div>
                )
              })}
            </div>
          )}
          <Link className="more mt-4" href="/calendar">
            Abrir calendario →
          </Link>
        </section>
        <ZonesCard data={data} />
      </div>

      {raceModal && <RaceModal race={raceModal === 'new' ? undefined : raceModal} close={() => setRaceModal(null)} />}
      {blockModal && <BlockModal close={() => setBlockModal(false)} />}
    </div>
  )
}
