import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Button } from '@cumbre/ui'
import { today, shift, monday, span, type Activity, type Workout } from '@cumbre/types'
import { date, api, useData, Modal, meta, Rows, duration, num, Pending, SportOptions } from './shared'
import { Heat } from './dashboard'
function move(d: string, n: number) {
  const dt = new Date(d.slice(0, 7) + '-01')
  dt.setUTCMonth(dt.getUTCMonth() + n)
  return dt.toISOString().slice(0, 10)
}
export default function Calendar({ open }: { open: (id: string) => void }) {
  const [view, change] = useState('Mes'),
    [focus, go] = useState(today),
    [selected, select] = useState(''),
    [adding, add] = useState(false),
    [manual, setManual] = useState(false)
  const year = Number(focus.slice(0, 4))
  const from =
    view === 'Año' ? year + '-01-01' : monday(view === 'Mes' ? focus.slice(0, 7) + '-01' : focus)
  const to =
    view === 'Año'
      ? year + '-12-31'
      : view === 'Semana'
        ? shift(from, 6)
        : shift(monday(shift(move(focus, 1), -1)), 6)
  const { data, error } = useData<{ activities: Activity[]; plans: Workout[] }>(
    'calendar?from=' + from + '&to=' + to,
  )
  const activities = data?.activities ?? [],
    plans = data?.plans ?? []
  const cache = useQueryClient()
  const mutation = useMutation({
    mutationFn: ({ id, body, actual }: { id?: string; body?: object; actual?: boolean }) =>
      api(
        'calendar/' + (actual ? 'activities' : 'workouts') + (id ? '/' + id : ''),
        id ? (body ? 'PATCH' : 'DELETE') : 'POST',
        body,
      ),
    onSuccess: async (_, v) => {
      await cache.invalidateQueries()
      if (!v.id && v.body && 'day' in v.body) {
        go(String(v.body.day))
        select(String(v.body.day))
      }
      add(false)
      setManual(false)
    },
  })
  const choose = (day: string) => {
    select(day)
    add(false)
    setManual(false)
    mutation.reset()
  }
  const step = (n: number) =>
    go(view === 'Semana' ? shift(focus, 7 * n) : move(focus, n * (view === 'Mes' ? 1 : 12)))
  const week = monday(focus)
  const weekly = activities.filter((a) => a.day >= week && a.day <= shift(week, 6))
  const total = (key: 'seconds' | 'meters') => weekly.reduce((n, a) => n + (a[key] ?? 0), 0)
  const has = (key: 'seconds' | 'meters') => weekly.some((a) => a[key] !== null)
  function planned(w: Workout) {
    return (
      <button
        key={w.id}
        className="event plan"
        aria-label={w.title}
        style={{ color: meta(w.sport)[1] }}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/plain', w.id)}
        onClick={() => choose(w.day)}
      >
        {w.completed ? '✓ ' : ''}
        {w.title}
      </button>
    )
  }
  return (
    <section className="glass calendar">
      <div className="between flex-wrap mb-5">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Anterior" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <h2>
            {view === 'Año'
              ? year
              : view === 'Mes'
                ? date(focus, { month: 'long', year: 'numeric' })
                : date(from) + ' – ' + date(to)}
          </h2>
          <Button variant="ghost" size="icon" aria-label="Siguiente" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {['Semana', 'Mes', 'Año'].map((v) => (
            <Button key={v} variant={view === v ? 'outline' : 'ghost'} onClick={() => change(v)}>
              {v}
            </Button>
          ))}
          <Button variant="ghost" onClick={() => go(today())}>
            Hoy
          </Button>
        </div>
        <Button
          onClick={() => {
            choose(focus)
            add(true)
          }}
        >
          <Plus size={17} />
          Entrenamiento
        </Button>
      </div>
      {!data ? (
        <Pending error={error} />
      ) : (
        <>
          <p className="mb-5">
            {activities.length} actividades · {plans.length} planes · Cumplimiento{' '}
            {plans.length
              ? num((100 * plans.filter((w) => w.completed).length) / plans.length) + ' %'
              : '—'}
          </p>
          {view === 'Año' ? (
            <>
              <Heat year={year} select={choose} />
              <h2 className="mt-6">Entrenamientos planificados</h2>
              {plans.map((w) => (
                <div className="flex gap-4 my-2" key={w.id}>
                  {w.day}
                  {planned(w)}
                </div>
              ))}
            </>
          ) : (
            <>
              <div className={'grid7 ' + (view === 'Semana' ? 'week' : '')}>
                {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                  <small key={d}>{d}</small>
                ))}
                {Array.from({ length: span(from, to) }, (_, i) => {
                  const day = shift(from, i)
                  return (
                    <div
                      key={day}
                      className={'cell ' + (day === today() ? 'now' : '')}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        const id = e.dataTransfer.getData('text/plain')
                        if (plans.some((p) => p.id === id)) mutation.mutate({ id, body: { day } })
                      }}
                    >
                      <button className="day" aria-label={day} onClick={() => choose(day)}>
                        {Number(day.slice(-2))}
                      </button>
                      {activities
                        .filter((a) => a.day === day)
                        .map((a) => (
                          <button
                            key={a.id}
                            onClick={() => open(a.id)}
                            className="event"
                            title={a.title}
                            aria-label={a.title}
                            style={{ color: meta(a.sport)[1] }}
                          >
                            {a.title}
                          </button>
                        ))}
                      {plans.filter((w) => w.day === day).map(planned)}
                    </div>
                  )
                })}
              </div>
              <p className="mt-5">
                Semana del {date(week)} · {has('seconds') ? duration(total('seconds')) : '—'} ·{' '}
                {has('meters') ? num(total('meters') / 1000, 1) + ' km' : '—'}
              </p>
              <small>
                Los planes aparecen con borde discontinuo. Arrástralos a otro día o toca la fecha para
                editarlos.
              </small>
            </>
          )}
          {!selected && mutation.error?.message}
        </>
      )}
      {selected && (
        <Modal title={date(selected, { dateStyle: 'long' })} close={() => choose('')}>
          {!adding ? (
            <>
              <Rows items={activities.filter((a) => a.day === selected)} open={open} />
              {plans
                .filter((w) => w.day === selected)
                .map((w) => (
                  <div key={w.id} className="my-4">
                    <strong>
                      {w.title} · {w.minutes} min
                    </strong>
                    <div className="between flex-wrap mt-2">
                      <input
                        type="date"
                        aria-label="Mover plan"
                        value={w.day}
                        onChange={(e) =>
                          e.target.value && mutation.mutate({ id: w.id, body: { day: e.target.value } })
                        }
                      />
                      <label>
                        <input
                          type="checkbox"
                          disabled={mutation.isPending}
                          checked={
                            mutation.isPending &&
                            mutation.variables?.id === w.id &&
                            mutation.variables.body &&
                            'completed' in mutation.variables.body
                              ? Boolean(mutation.variables.body.completed)
                              : w.completed
                          }
                          onChange={(e) =>
                            mutation.mutate({ id: w.id, body: { completed: e.target.checked } })
                          }
                        />{' '}
                        Completado
                      </label>
                      <Button
                        aria-label="Eliminar plan"
                        variant="ghost"
                        onClick={() => confirm('¿Eliminar este plan?') && mutation.mutate({ id: w.id })}
                      >
                        <Trash2 size={17} />
                      </Button>
                    </div>
                  </div>
                ))}
              <Button className="mt-4" onClick={() => add(true)}>
                Añadir entrenamiento
              </Button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                mutation.mutate({
                  actual: manual,
                  body: {
                    day: f.get('day'),
                    title: f.get('title'),
                    sport: f.get('sport'),
                    minutes: Number(f.get('minutes')),
                    ...(f.get('km') && { km: Number(f.get('km')) }),
                  },
                })
              }}
            >
              <select
                aria-label="Tipo de registro"
                value={manual ? 'actual' : 'plan'}
                onChange={(e) => setManual(e.target.value === 'actual')}
              >
                <option value="plan">Planificado</option>
                <option value="actual">Realizado</option>
              </select>
              <label>
                Nombre
                <input name="title" maxLength={100} required />
              </label>
              <label>
                Fecha
                <input
                  type="date"
                  name="day"
                  defaultValue={selected}
                  required
                  max={manual ? today() : undefined}
                />
              </label>
              <label>
                Deporte
                <select name="sport">
                  <SportOptions />
                </select>
              </label>
              <label>
                Minutos
                <input name="minutes" type="number" defaultValue={60} min={1} max={1440} required />
              </label>
              {manual && (
                <label>
                  Distancia (km)
                  <input name="km" type="number" min={0} step=".01" />
                </label>
              )}
              <Button disabled={mutation.isPending}>Guardar entrenamiento</Button>
            </form>
          )}
          <p role="alert">{mutation.error?.message}</p>
        </Modal>
      )}
    </section>
  )
}
