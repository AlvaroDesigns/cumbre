import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@cumbre/ui'
import { Log, Profile, Status, type DeviceProvider } from '@cumbre/types'
import { useData, stamp, api, Pending, setAuthToken } from './shared'
type StravaStatus = {
  configured: boolean
  since: string
  lastSuccess: string | null
  latest: Log | null
}
export function Integrations({
  status: s,
  busy,
  run,
}: {
  status?: Status
  busy: boolean
  run: (mode: string) => void
}) {
  const cache = useQueryClient()
  const { data, error } = useData<Log[]>('integrations/garmin/logs')
  const { data: strava } = useData<StravaStatus>('integrations/strava/status')
  const [stravaConfig, setStravaConfig] = useState(false)
  const [provider, setProvider] = useState<DeviceProvider>(s?.deviceProvider ?? 'garmin')
  const [model, setModel] = useState(s?.deviceModel ?? '')
  const saveStrava = useMutation({
    mutationFn: (f: FormData) =>
      api('integrations/strava', 'PATCH', {
        accessToken: String(f.get('accessToken') || '').trim() || undefined,
        clientId: String(f.get('clientId') || '').trim() || undefined,
        clientSecret: String(f.get('clientSecret') || '').trim() || undefined,
        refreshToken: String(f.get('refreshToken') || '').trim() || undefined,
      }),
    onSuccess: async () => {
      setStravaConfig(false)
      await cache.invalidateQueries({ queryKey: ['integrations/strava/status'] })
    },
  })
  const runStrava = useMutation({
    mutationFn: (mode: 'sync' | 'backfill') => api('integrations/strava/' + mode, 'POST'),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['integrations/strava/status'] })
      void cache.invalidateQueries({ queryKey: ['integrations/garmin/logs'] })
    },
  })
  const [importSource, setImportSource] = useState<'xiaomi' | 'apple' | 'garmin' | 'other'>('xiaomi')
  const importFile = useMutation({
    mutationFn: async (file: File) => {
      const buf = await file.arrayBuffer()
      let binary = ''
      const bytes = new Uint8Array(buf)
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
      }
      return api<{ ok: boolean; imported: number }>('integrations/import', 'POST', {
        filename: file.name,
        contentBase64: btoa(binary),
        source: importSource,
      })
    },
    onSuccess: () => cache.invalidateQueries(),
  })
  const saveDevice = useMutation({
    mutationFn: (f: FormData) => {
      let apiKey = String(f.get('apiKey') || '').trim() || undefined
      if (provider === 'strava') {
        const refreshToken = String(f.get('stravaRefresh') || '').trim()
        const clientId = String(f.get('stravaClientId') || '').trim()
        const clientSecret = String(f.get('stravaClientSecret') || '').trim()
        if (refreshToken && clientId && clientSecret) {
          apiKey = JSON.stringify({ accessToken: apiKey, refreshToken, clientId, clientSecret })
        }
      }
      return api('integrations/device', 'PATCH', {
        provider,
        deviceModel: String(f.get('deviceModel') || '').trim() || undefined,
        apiKey,
      })
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ['status'] }),
  })
  const deviceTitle =
    s?.deviceProvider === 'strava'
      ? 'Strava'
      : s?.deviceProvider === 'xiaomi'
        ? s.deviceModel || 'Xiaomi (Mi Fitness)'
        : s?.deviceProvider === 'other'
          ? s.deviceModel || 'Otro dispositivo'
          : 'Garmin Connect'
  const stravaBusy = runStrava.isPending || strava?.latest?.status === 'running'
  return (
    <div className="stack">
      <div className="pair">
        <section className="glass">
          <h2>
            {deviceTitle} {s?.demo && '· Demostración'}
          </h2>
          {s && (
            <div className="my-4">
              <p>
                {s.demo
                  ? 'Datos simulados. El dispositivo está en modo demostración.'
                  : !s.configured
                    ? 'Configura la clave de tu dispositivo más abajo o en el servidor.'
                    : s.deviceProvider === 'xiaomi'
                      ? `Dispositivo ${s.deviceModel || 'Xiaomi'} vinculado con clave guardada.`
                      : s.enabled
                        ? 'Sincronización automática cada ' + s.interval + ' minutos'
                        : 'Sincronización automática desactivada'}
              </p>
              <p>
                Desde {s.since} · Última actualización correcta ·{' '}
                {s.lastSuccess ? stamp(s.lastSuccess) : 'Pendiente'}
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button disabled={busy || !s?.configured} onClick={() => run('sync')}>
              {busy ? 'Sincronizando…' : 'Sincronizar ahora'}
            </Button>
            <Button disabled={busy || !s?.configured} variant="outline" onClick={() => run('backfill')}>
              Reimportar histórico
            </Button>
          </div>
        </section>

        <section className="glass">
          <div className="between">
            <h2>Strava</h2>
            <Button variant="outline" onClick={() => setStravaConfig((v) => !v)}>
              {stravaConfig ? 'Cerrar' : strava?.configured ? 'Cambiar token' : 'Conectar Strava'}
            </Button>
          </div>
          {!stravaConfig ? (
            <>
              <div className="my-4">
                <p>
                  {strava?.configured
                    ? 'Cuenta de Strava conectada (API v3).'
                    : 'Conecta tu cuenta de Strava para importar actividades.'}
                </p>
                <p>
                  {strava
                    ? `Desde ${strava.since} · Última actualización · ${strava.lastSuccess ? stamp(strava.lastSuccess) : 'Pendiente'}`
                    : 'Cargando estado…'}
                </p>
                {strava?.latest?.error && <p role="alert">{strava.latest.error}</p>}
              </div>
              <div className="flex flex-wrap gap-3">
                <Button disabled={stravaBusy || !strava?.configured} onClick={() => runStrava.mutate('sync')}>
                  {stravaBusy ? 'Sincronizando…' : 'Sincronizar ahora'}
                </Button>
                <Button
                  disabled={stravaBusy || !strava?.configured}
                  variant="outline"
                  onClick={() => runStrava.mutate('backfill')}
                >
                  Reimportar histórico
                </Button>
              </div>
              {runStrava.error && <p role="alert">{runStrava.error.message}</p>}
            </>
          ) : (
            <form
              className="mt-4"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                const clientId = String(f.get('clientId') || '').trim()
                const clientSecret = String(f.get('clientSecret') || '').trim()
                const accessToken = String(f.get('accessToken') || '').trim()
                const refreshToken = String(f.get('refreshToken') || '').trim()
                if (clientId && clientSecret && !accessToken && !refreshToken) {
                  void api('integrations/strava', 'PATCH', { clientId, clientSecret }).then(() => {
                    const redirect = encodeURIComponent(location.origin + '/api/integrations/strava/callback')
                    location.assign(
                      `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${redirect}&approval_prompt=force&scope=read,activity:read_all`,
                    )
                  })
                  return
                }
                saveStrava.mutate(f)
              }}
            >
              <small className="mb-3">
                El token rápido de Strava solo tiene permiso <code>read</code>. Para leer tus actividades, introduce tu{' '}
                <strong>ID de cliente</strong> y <strong>Secreto de cliente</strong> y pulsa{' '}
                <strong>Autorizar con Strava</strong> (asegúrate de tener <code>localhost</code> como dominio de
                devolución de llamada en Strava).
              </small>
              <div className="pair">
                <label>
                  ID de cliente (Client ID)
                  <input name="clientId" maxLength={64} placeholder="Ej. 148980" />
                </label>
                <label>
                  Secreto de cliente (Client Secret)
                  <input name="clientSecret" type="password" maxLength={128} />
                </label>
              </div>
              <a
                className="key-help"
                href="https://www.strava.com/settings/api"
                target="_blank"
                rel="noreferrer"
              >
                Ver ID y Secreto en Strava API →
              </a>
              <label>
                Access Token (solo si ya tiene permiso activity:read_all)
                <input name="accessToken" type="password" minLength={6} maxLength={512} placeholder="Opcional si autorizas con OAuth" />
              </label>
              <label>
                Refresh Token (opcional)
                <input name="refreshToken" type="password" maxLength={256} />
              </label>
              <Button disabled={saveStrava.isPending}>Autorizar con Strava / Guardar</Button>
              {saveStrava.error && <p role="alert">{saveStrava.error.message}</p>}
            </form>
          )}
        </section>
      </div>
      <section className="glass">
        <h2>Dispositivo y credenciales</h2>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault()
            saveDevice.mutate(new FormData(e.currentTarget))
          }}
        >
          <div className="pair">
            <label>
              Marca / Ecosistema
              <select
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as DeviceProvider
                  setProvider(next)
                  if (next === 'xiaomi' && !model) setModel('Xiaomi Watch S2')
                }}
              >
                <option value="garmin">Garmin (Personal API)</option>
                <option value="strava">Strava (API v3 / OAuth)</option>
                <option value="xiaomi">Xiaomi (Watch S2 / S3 / Mi Fitness)</option>
                <option value="other">Otro dispositivo / Manual</option>
              </select>
            </label>
            <label>
              Modelo
              <input
                name="deviceModel"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                maxLength={80}
                placeholder={provider === 'xiaomi' ? 'Xiaomi Watch S2' : 'Forerunner 965'}
              />
            </label>
          </div>
          {provider !== 'other' && (
            <label>
              {provider === 'garmin'
                ? 'Garmin Personal API Key'
                : provider === 'strava'
                  ? 'Strava Access Token'
                  : 'Token / Clave de Mi Fitness (Zepp)'}
              <input
                name="apiKey"
                type="password"
                minLength={6}
                maxLength={512}
                required
                placeholder={
                  provider === 'strava'
                    ? 'Pega tu Access Token de Strava'
                    : 'Introduce la nueva clave o token para guardar'
                }
              />
            </label>
          )}
          {provider === 'strava' && (
            <>
              <small className="mb-2">
                Opcional: añade Client ID, Client Secret y Refresh Token para renovación automática de sesión en Strava.
              </small>
              <div className="pair">
                <label>
                  Client ID (opcional)
                  <input name="stravaClientId" maxLength={64} placeholder="Ej. 123456" />
                </label>
                <label>
                  Client Secret (opcional)
                  <input name="stravaClientSecret" type="password" maxLength={128} />
                </label>
              </div>
              <label>
                Refresh Token (opcional)
                <input name="stravaRefresh" type="password" maxLength={256} />
              </label>
            </>
          )}
          <Button disabled={saveDevice.isPending}>Guardar dispositivo</Button>
          {saveDevice.isSuccess && <p role="status">Dispositivo y clave actualizados.</p>}
          {saveDevice.error && <p role="alert">{saveDevice.error.message}</p>}
        </form>
      </section>

      <section className="glass">
        <h2>Importar archivos (Xiaomi, Apple Watch, .fit / .gpx / .tcx / .zip)</h2>
        <p className="mt-2">
          Sube entrenamientos exportados desde Xiaomi Mi Fitness, Apple Health o cualquier reloj compatible.
        </p>
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault()
            const input = e.currentTarget.elements.namedItem('activityFile') as HTMLInputElement | null
            const file = input?.files?.[0]
            if (file) importFile.mutate(file)
          }}
        >
          <div className="pair">
            <label>
              Origen del archivo
              <select
                value={importSource}
                onChange={(e) => setImportSource(e.target.value as 'xiaomi' | 'apple' | 'garmin' | 'other')}
              >
                <option value="xiaomi">Xiaomi Mi Fitness</option>
                <option value="apple">Apple Watch</option>
                <option value="garmin">Garmin (.fit / .zip)</option>
                <option value="other">Otro dispositivo</option>
              </select>
            </label>
            <label>
              Archivo (.fit, .gpx, .tcx, .zip)
              <input name="activityFile" type="file" accept=".fit,.gpx,.tcx,.zip" required />
            </label>
          </div>
          <Button disabled={importFile.isPending}>
            {importFile.isPending ? 'Importando…' : 'Importar actividades'}
          </Button>
          {importFile.isSuccess && (
            <p role="status">
              Importación completada: {importFile.data.imported} actividad(es) guardadas.
            </p>
          )}
          {importFile.error && <p role="alert">{importFile.error.message}</p>}
        </form>
      </section>
      <section className="glass">
        <h2 className="mb-4">Historial de sincronización</h2>
        {!data ? (
          <Pending error={error} />
        ) : !data.length ? (
          <p>Sin sincronizaciones todavía.</p>
        ) : (
          data.map((log) => (
            <div key={log.started} className="between border-t border-white/10 py-3">
              <span>
                {stamp(log.started)}
                <small>
                  {log.kind === 'auto' ? 'Automática' : log.kind === 'manual' ? 'Manual' : 'Histórico'}
                </small>
              </span>
              <span>
                {log.error ||
                  (log.status === 'running' ? 'En curso' : log.count + ' actividades procesadas')}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  )
}
export function Settings({ bg, change }: { bg: string; change: (s: string) => void }) {
  const cache = useQueryClient()
  const { data, error } = useData<Profile>('profile')
  const [warning, warn] = useState('')
  const save = useMutation({
    mutationFn: (v: Profile) => api('profile', 'PATCH', v),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['profile'] }),
  })
  const password = useMutation({
    mutationFn: (form: FormData) =>
      api('auth/password', 'POST', { current: form.get('current'), password: form.get('password') }),
    gcTime: 0,
    onSuccess: () => {
      setAuthToken(null)
      location.replace('/')
    },
  })
  const logout = useMutation({
    mutationFn: () => api('auth/logout', 'POST'),
    onSuccess: () => {
      setAuthToken(null)
      sessionStorage.removeItem('filters')
      location.replace('/')
    },
  })
  return (
    <div className="columns">
      <section className="glass">
        <h2>Perfil del atleta</h2>
        {!data ? (
          <Pending error={error} />
        ) : (
          <form
            className="mt-5"
            onChange={() => save.reset()}
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              save.mutate({
                age: Number(f.get('age')),
                weight: Number(f.get('weight')),
                height: Number(f.get('height')),
                ftp: Number(f.get('ftp')),
                ftpEstimated: f.has('ftpEstimated'),
              })
            }}
          >
            {(
              [
                ['weight', 'Peso (kg)'],
                ['height', 'Altura (cm)'],
                ['age', 'Edad'],
                ['ftp', 'FTP (W)'],
              ] as const
            ).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  required
                  type="number"
                  step={k === 'weight' || k === 'height' ? '.1' : '1'}
                  min="1"
                  name={k}
                  defaultValue={data[k]}
                />
              </label>
            ))}
            <label>
              <input type="checkbox" defaultChecked={data.ftpEstimated} name="ftpEstimated" /> FTP
              estimado
            </label>
            <Button disabled={save.isPending}>Guardar perfil</Button>
            <p role="status">{save.isSuccess ? 'Cambios guardados' : save.error?.message}</p>
          </form>
        )}
      </section>
      <section className="glass">
        <h2>Fondo de pantalla</h2>
        <p className="my-4">Preferencia de este dispositivo</p>
        <select
          aria-label="Fondo"
          value={bg}
          onChange={(e) => {
            try {
              change(e.target.value)
            } catch {
              warn('No se pudo guardar el fondo')
            }
          }}
        >
          <option value="">Cumbre al amanecer</option>
          <option value="night">Noche alpina</option>
          <option value="plain">Azul oscuro</option>
        </select>
        <p>{warning}</p>
        <hr />
        <p>Zona horaria · Europe/Madrid</p>
        <hr />
        <details>
          <summary className="cursor-pointer">Cambiar contraseña</summary>
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault()
              password.mutate(new FormData(e.currentTarget))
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
            <small>Usa al menos 12 caracteres. Se cerrarán todas las sesiones.</small>
            <Button disabled={password.isPending}>Actualizar contraseña</Button>
            {password.error && <p role="alert">{password.error.message}</p>}
          </form>
        </details>
        <Button className="mt-5" variant="outline" onClick={() => logout.mutate()}>
          Cerrar sesión
        </Button>
        {logout.error?.message}
      </section>
    </div>
  )
}
