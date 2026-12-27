import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { useLocation, Link } from 'wouter'
import { motion, MotionConfig, useReducedMotion } from 'motion/react'
import {
  LayoutDashboard,
  CalendarDays,
  Activity,
  Settings2,
  RefreshCw,
  ChevronRight,
  SlidersHorizontal,
  LockKeyhole,
  HeartPulse,
  Flag,
  Dumbbell,
  Moon,
  Sparkles,
  Eye,
  EyeOff,
  LogOut,
  KeyRound,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
import {
  api,
  getAuthToken,
  Modal,
  Pending,
  periodRange,
  periods,
  Select,
  setAuthToken,
  SportOptions,
  stamp,
  date,
  useData,
} from './shared'
import { Status, today } from '@cumbre/types'
import { Dashboard, Activities } from './dashboard'
import Calendar from './calendar'
import { Settings } from './settings'
import { Kpis, KpisSkeleton } from './kpis'
import { Strength } from './strength'
import { Season } from './season'
import { Sleep } from './sleep'
import { InsightsPage } from './insights-page'
import { WrapperLogo } from './wrapper-logo'
import { WrappedModal } from './wrapped'
import { ActivityDetail, ActivityDetailSkeleton } from './activity-detail'
import { AiChat } from './ai-chat'
const nav = [
  ['', 'Resumen', LayoutDashboard],
  ['kpis', 'KPIs', HeartPulse],
  ['season', 'Temporada', Flag],
  ['strength', 'Fuerza', Dumbbell],
  ['sleep', 'Sueño', Moon],
  ['insights', 'Insights', Sparkles],
  ['calendar', 'Calendario', CalendarDays],
  ['activities', 'Actividades', Activity],
  ['settings', 'Configuración', Settings2],
] as const
type Session = {
  localSetup: boolean
  setup: boolean
  ready: boolean
  authenticated: boolean
  name: string
  demo: boolean
}
function Brand() {
  return (
    <Link href="/" className="brand">
      <svg
        width="40"
        height="32"
        viewBox="0 0 42 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden
      >
        <path d="M2 27 16 5l7 11 5-7 12 18H26L16 12M10 27l6-9 5 9H10" />
      </svg>
      Cumbre
    </Link>
  )
}
function GarminLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M16 4L28 26H4L16 4Z" fill="#007CC3" />
    </svg>
  )
}
function XiaomiLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="#FF6900" />
      <path d="M9 22V12h6c2.2 0 3.5 1.3 3.5 3.5V22h-2.5v-6.2c0-.9-.5-1.5-1.4-1.5H11.5V22H9Zm4.2 0v-5h2.2v5h-2.2Zm7.3 0V12H23v10h-2.5Z" fill="#fff" />
    </svg>
  )
}
function Login({ ready, setup, localSetup }: Pick<Session, 'ready' | 'setup' | 'localSetup'>) {
  const cache = useQueryClient()
  const [mode, setMode] = useState<'login' | 'register'>(setup ? 'register' : 'login')
  const [deviceProvider, setDeviceProvider] = useState<'garmin' | 'xiaomi'>('garmin')
  const [showPassword, setShowPassword] = useState(false)
  const registering = mode === 'register' && localSetup
  const login = useMutation({
    mutationFn: async (form: FormData) => {
      const password = String(form.get('password') || '')
      const username = String(form.get(registering ? 'email' : 'username') || '').trim()
      if (registering) {
        const name = String(form.get('name') || '').trim()
        const device = {
          provider: deviceProvider,
          apiKey: String(form.get('apiKey') || '').trim() || undefined,
        }
        await api('auth/register', 'POST', { name, email: username, password, device })
      }
      const loginRes = await api<{ ok: boolean; token?: string }>('auth/login', 'POST', { username, password })
      setAuthToken(loginRes.token ?? null)
      const session = await api<Session>('auth/session')
      if (!session.authenticated) {
        setAuthToken(null)
        throw new Error(
          'El servidor aceptó tus datos, pero la sesión no se ha guardado. Actualiza la página y vuelve a entrar.',
        )
      }
      return session
    },
    gcTime: 0,
    onSuccess: async (session) => {
      const queryKey = ['auth/session']
      await cache.cancelQueries({ queryKey })
      cache.setQueryData(queryKey, session)
    },
  })
  return (
    <main className="gate">
      <section className="glass">
        <Brand />
        <h1>{registering ? 'Crear cuenta' : 'Acceso privado'}</h1>
        {ready && localSetup && (
          <div className="auth-tabs" role="tablist" aria-label="Modo de acceso">
            <button
              type="button"
              role="tab"
              aria-selected={!registering}
              onClick={() => {
                setMode('login')
                login.reset()
              }}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={registering}
              onClick={() => {
                setMode('register')
                login.reset()
              }}
            >
              Crear cuenta
            </button>
          </div>
        )}
        {ready && (!setup || localSetup) ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              login.mutate(new FormData(e.currentTarget))
            }}
          >
            {registering ? (
              <>
                <label>
                  Nombre
                  <input
                    autoComplete="name"
                    name="name"
                    minLength={2}
                    maxLength={80}
                    required
                    placeholder="Tu nombre"
                  />
                </label>
                <label>
                  Email
                  <input
                    autoComplete="email"
                    type="email"
                    name="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={120}
                    required
                    placeholder="tu@email.com"
                  />
                </label>
              </>
            ) : (
              <label>
                Email o usuario
                <input
                  autoComplete="username"
                  name="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
            )}
            <label>
              Contraseña
              <div className="password-field">
                <input
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 12 : undefined}
                  maxLength={256}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {registering && <small>Elige una contraseña de 12 a 256 caracteres.</small>}
            {registering && (
              <>
                <div className="device-field">
                  <span className="device-label">Dispositivo principal</span>
                  <div className="device-cards" role="radiogroup" aria-label="Dispositivo principal">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={deviceProvider === 'garmin'}
                      className="device-card"
                      onClick={() => setDeviceProvider('garmin')}
                    >
                      <GarminLogo />
                      <strong>Garmin</strong>
                      <small>Personal API</small>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={deviceProvider === 'xiaomi'}
                      className="device-card"
                      onClick={() => setDeviceProvider('xiaomi')}
                    >
                      <XiaomiLogo />
                      <strong>Xiaomi</strong>
                      <small>Watch S2 / S3 / Mi Fitness</small>
                    </button>
                  </div>
                </div>
                <a
                  className="key-help"
                  href={
                    deviceProvider === 'garmin'
                      ? 'https://connect.garmin.com/modern/settings'
                      : 'https://account.xiaomi.com/'
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {deviceProvider === 'garmin'
                    ? 'Obtener Garmin Personal API Key →'
                    : 'Ir a tu cuenta Xiaomi / Mi Fitness →'}
                </a>
                <label>
                  {deviceProvider === 'garmin'
                    ? 'Garmin Personal API Key'
                    : 'Token / Clave de Mi Fitness (Zepp)'}
                  <input
                    name="apiKey"
                    type="password"
                    minLength={6}
                    maxLength={512}
                    required
                    placeholder={
                      deviceProvider === 'garmin'
                        ? 'Pega tu Garmin Personal API Key'
                        : 'Introduce tu token o clave de vinculación'
                    }
                  />
                </label>
              </>
            )}
            {login.error && <p role="alert">{login.error.message}</p>}
            <Button disabled={login.isPending}>
              {login.isPending ? 'Entrando…' : registering ? 'Crear cuenta y entrar' : 'Entrar'}
              <ChevronRight size={17} />
            </Button>
          </form>
        ) : (
          <p>
            <LockKeyhole className="mb-3" />
            {!ready
              ? 'Configura SESSION_SECRET en el servidor y reinicia la API.'
              : 'Crea la primera cuenta desde el servidor antes de iniciar sesión.'}
          </p>
        )}
      </section>
    </main>
  )
}
function preference<T>(action: () => T): T | undefined {
  try {
    return action()
  } catch {
    // Preferences are optional in privacy-restricted browsers.
    return undefined
  }
}
function Shell({ path, session }: { path: string; session: Session }) {
  const cache = useQueryClient()
  const { data: status, error } = useQuery({
    queryKey: ['status'],
    queryFn: () => api<Status>('integrations/garmin/status'),
    refetchInterval: (q) => (q.state.data?.latest?.status === 'running' ? 1300 : 30000),
  })
  const reduce = useReducedMotion()
  const latest = status?.latest
  const running = latest?.status === 'running'
  useEffect(() => {
    if (latest?.finished)
      void cache.invalidateQueries({
        predicate: (q) => !['status', 'auth/session'].includes(String(q.queryKey[0])),
      })
  }, [latest?.finished, cache])
  const sync = useMutation({
    mutationFn: (mode: string) => api('integrations/garmin/' + mode, 'POST'),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['status'] }),
  })
  const [, setLocation] = useLocation()
  const open = (activityId: string) => setLocation('/activities/' + activityId)
  const isActivityDetail = path.startsWith('activities/') && path.split('/').length === 2
  const [wrappedOpen, setWrappedOpen] = useState(false)
  const [avatarOpen, setAvatarOpen] = useState(false)
  const [pwdOpen, setPwdOpen] = useState(false)
  const logout = useMutation({
    mutationFn: () => api('auth/logout', 'POST'),
    onSuccess: () => {
      setAuthToken(null)
      preference(() => sessionStorage.removeItem('filters'))
      location.replace('/')
    },
  })
  const changePassword = useMutation({
    mutationFn: (form: FormData) =>
      api('auth/password', 'POST', { current: form.get('current'), password: form.get('password') }),
    gcTime: 0,
    onSuccess: () => {
      setAuthToken(null)
      location.replace('/')
    },
  })
  const month = today().slice(5, 7)
  const isWrappedSeason = month === '12' || month === '01'
  const wrappedYear = month === '01' ? Number(today().slice(0, 4)) - 1 : Number(today().slice(0, 4))
  const [sport, setSport] = useState('')
  const [period, setPeriod] = useState(periods[0])
  const [custom, setCustom] = useState(periodRange(periods[2]))
  useEffect(() => {
    const saved = preference(() => sessionStorage.getItem('filters'))
    if (saved) {
      const f = JSON.parse(saved)
      setPeriod(f.period)
      setSport(f.sport)
      setCustom(f.custom)
    }
  }, [])
  useEffect(() => {
    preference(() => sessionStorage.setItem('filters', JSON.stringify({ sport, period, custom })))
  }, [sport, period, custom])
  const [bg, setBg] = useState('')
  useEffect(() => setBg(preference(() => localStorage.getItem('background')) || ''), [])
  const { from, to } = period === periods[6] ? custom : periodRange(period)
  const query = new URLSearchParams({ from, to, ...(sport && { sport }) }).toString()
  const filtering = !path || path === 'activities'
  const busy = running || sync.isPending
  const title = isActivityDetail ? 'Detalle de actividad' : (nav.find(([p]) => p === path)?.[1] ?? 'Resumen')
  const message = busy
    ? 'Sincronizando…'
    : latest?.status === 'error'
      ? 'Error de sincronización'
      : session.demo
        ? 'Modo demo'
        : status?.lastSuccess
          ? 'Actualizado ' + stamp(status.lastSuccess)
          : status?.configured
            ? 'Sin sincronizar'
            : 'Sin configurar'
  return (
    <>
      <div className={'wall ' + bg} />
      <main className="wrap">
        <header className="between">
          <div className="brand-group">
            <Brand />
            {isWrappedSeason && <WrapperLogo year={wrappedYear} open={()=>setWrappedOpen(true)}/>}
          </div>
          <div className="flex items-center gap-3">
            <Link className="sync-label" href="/integrations">
              <b className={latest?.status === 'error' || !status?.configured ? 'off' : ''} />
              {session.demo
                ? 'Demostración'
                : status?.deviceProvider === 'strava'
                  ? 'Strava'
                  : status?.deviceProvider === 'xiaomi'
                    ? status.deviceModel || 'Xiaomi'
                    : status?.deviceProvider === 'other'
                      ? status.deviceModel || 'Manual'
                      : 'Garmin Connect'}
              <small>
                {session.demo && !busy && status?.lastSuccess
                  ? 'Actualizado ' + stamp(status.lastSuccess)
                  : message}
              </small>
            </Link>
            <Button
              variant="outline"
              size="icon"
              aria-label="Sincronizar"
              title="Sincronizar"
              disabled={busy}
              onClick={() =>
                status?.configured ? sync.mutate('sync') : location.assign('/integrations')
              }
            >
              <RefreshCw size={17} className={busy ? 'animate-spin' : ''} />
            </Button>
            <div className="avatar-menu">
              <button
                type="button"
                className="avatar"
                aria-label="Menú de cuenta"
                aria-expanded={avatarOpen}
                onClick={() => setAvatarOpen((v) => !v)}
              >
                {session.name?.[0] || 'C'}
              </button>
              {avatarOpen && (
                <>
                  <div className="avatar-backdrop" onClick={() => setAvatarOpen(false)} />
                  <div className="avatar-dropdown" role="menu">
                    <div className="avatar-dropdown-head">
                      <strong>{session.name || 'Atleta'}</strong>
                      <small>{session.demo ? 'Modo demo' : 'Cuenta personal'}</small>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAvatarOpen(false)
                        setLocation('/settings')
                      }}
                    >
                      <Settings2 size={15} /> Configuración
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAvatarOpen(false)
                        setPwdOpen(true)
                      }}
                    >
                      <KeyRound size={15} /> Cambiar contraseña
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      disabled={logout.isPending}
                      onClick={() => logout.mutate()}
                    >
                      <LogOut size={15} /> {logout.isPending ? 'Cerrando…' : 'Cerrar sesión'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        {(error || sync.error) && <Pending error={error || sync.error} />}
        {!isActivityDetail && (
          <div className="hero between">
            <div>
              <p>
                {filtering
                  ? session.name
                    ? 'Hola, ' + session.name.trim().split(/\s+/)[0]
                    : 'Hola'
                  : date(today(), { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
              <h1>{title}</h1>
            </div>
            {filtering && (
              <div className="filters">
                <Select
                  value={sport}
                  label="Deporte"
                  icon={<SlidersHorizontal size={16} />}
                  set={setSport}
                >
                  <option value="">Todos los deportes</option>
                  <SportOptions />
                </Select>
                <Select value={period} label="Periodo" icon={<CalendarDays size={16} />} set={setPeriod}>
                  {periods.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        )}
        {filtering && period === periods[6] && (
          <div className="dates">
            <input
              aria-label="Desde"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setCustom({ ...custom, from: e.target.value })}
            />
            <input
              aria-label="Hasta"
              type="date"
              min={from}
              value={to}
              onChange={(e) => setCustom({ ...custom, to: e.target.value })}
            />
          </div>
        )}
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0 : 0.26 }}
        >
          {filtering && (!from || !to || from > to) ? (
            <p>Selecciona un intervalo válido.</p>
          ) : isActivityDetail ? (
            <ActivityDetail id={path.slice('activities/'.length)} />
          ) : !path ? (
            <Dashboard query={query} open={open} />
          ) : path === 'kpis' ? (
            <Kpis />
          ) : path === 'season' ? (
            <Season />
          ) : path === 'strength' ? (
            <Strength />
          ) : path === 'sleep' ? (
            <Sleep />
          ) : path === 'insights' ? (
            <InsightsPage />
          ) : path === 'activities' ? (
            <Activities key={query} query={query} open={open} />
          ) : path === 'calendar' ? (
            <Calendar open={open} />
          ) : path === 'integrations' || path === 'settings' ? (
            <Settings
              key={path}
              bg={bg}
              change={(s) => {
                setBg(s)
                preference(() => localStorage.setItem('background', s))
              }}
              status={status}
              busy={busy}
              run={(s) => sync.mutate(s)}
              initialTab={path === 'integrations' ? 'integrations' : 'profile'}
            />
          ) : (
            <Dashboard query={query} open={open} />
          )}
        </motion.div>
      </main>
      <nav aria-label="Principal">
        {nav.map(([route, name, Icon]) => (
          <Link
            aria-label={name}
            aria-current={
              path === route ||
              (isActivityDetail && route === 'activities') ||
              (path === 'integrations' && route === 'settings')
                ? 'page'
                : undefined
            }
            className={route === 'settings' ? 'nav-sep' : undefined}
            href={'/' + route}
            key={route}
          >
            <Icon size={22} strokeWidth={1.8} />
            <span>{name}</span>
          </Link>
        ))}
      </nav>
      <AiChat />
      {pwdOpen && (
        <Modal title="Cambiar contraseña" close={() => setPwdOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              changePassword.mutate(new FormData(e.currentTarget))
            }}
          >
            <label>
              Contraseña actual
              <input name="current" type="password" autoComplete="current-password" required />
            </label>
            <label>
              Nueva contraseña
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={256}
                required
              />
            </label>
            <small>Usa al menos 12 caracteres. Se cerrarán todas las sesiones abiertas.</small>
            <Button disabled={changePassword.isPending}>Actualizar contraseña</Button>
            {changePassword.error && <p role="alert">{changePassword.error.message}</p>}
          </form>
        </Modal>
      )}
      {isWrappedSeason && (
        <WrappedModal
          open={wrappedOpen}
          onClose={() => setWrappedOpen(false)}
          userName={session.name}
          defaultYear={wrappedYear}
        />
      )}
    </>
  )
}
function Access() {
  const [location] = useLocation()
  const path = location.replace(/^\/+/, '').replace(/\/+$/, '')
  const { data, error } = useData<Session>('auth/session')
  if (!data) {
    if (getAuthToken()) {
      return (
        <>
          <div className="wall" />
          <main className="wrap">
            <header className="between">
              <Brand />
              <div className="skel skel-pill" />
            </header>
            <div className="hero">
              <div className="skel skel-sm mb-2" />
              <div className="skel skel-hero" />
            </div>
            {error ? (
              <Pending error={error} />
            ) : path === 'kpis' ? (
              <KpisSkeleton />
            ) : path.startsWith('activities/') && path.split('/').length === 2 ? (
              <ActivityDetailSkeleton />
            ) : (
              <Pending />
            )}
          </main>
        </>
      )
    }
    return (
      <main className="gate">
        <section className="glass" aria-busy={!error}>
          <Brand />
          {error ? (
            <Pending error={error} />
          ) : (
            <div className="stack mt-6">
              <div className="skel skel-lg" style={{ width: '55%' }} />
              <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
              <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
              <div className="skel skel-bar" style={{ height: 44, borderRadius: 999, marginTop: 6 }} />
            </div>
          )}
        </section>
      </main>
    )
  }
  return data.authenticated ? (
    <Shell path={path} session={data} />
  ) : (
    <Login ready={data.ready} setup={data.setup} localSetup={data.localSetup} />
  )
}
export default function Client() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 10000 } } }),
  )
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={client}>
        <Access />
      </QueryClientProvider>
    </MotionConfig>
  )
}
