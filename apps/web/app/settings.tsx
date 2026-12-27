import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import {
  ExternalLink,
  History,
  Palette,
  Plug,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  User,
  Watch,
} from 'lucide-react'
import { Button } from '@cumbre/ui'
import { Log, Profile, Status, type DeviceProvider } from '@cumbre/types'
import { useData, stamp, api, apiBase, Pending } from './shared'

function GarminMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M16 4L29 26H3L16 4Z" fill="#007CC3" />
    </svg>
  )
}

function StravaMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M10.4 3L5 14h4l1.4-2.8L11.8 14h4L10.4 3Z" fill="#fc5200" />
      <path d="M14.3 14l-1.9 3.8L10.5 14H7.7l4.7 9 4.7-9h-2.8Z" fill="#ff8f5c" />
    </svg>
  )
}

function XiaomiMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="#FF6900" />
      <path d="M9 22V12h6c2.2 0 3.5 1.3 3.5 3.5V22h-2.5v-6.2c0-.9-.5-1.5-1.4-1.5H11.5V22H9Zm4.2 0v-5h2.2v5h-2.2Zm7.3 0V12H23v10h-2.5Z" fill="#fff" />
    </svg>
  )
}
type StravaStatus = {
  canAuthorize: boolean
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
  const callback = new URL(apiBase + '/integrations/strava/callback', location.origin)
  const { data: strava, error: stravaError } = useQuery<StravaStatus>({
    queryKey: ['integrations/strava/status'],
    queryFn: () => api<StravaStatus>('integrations/strava/status'),
    refetchInterval: (q) => (q.state.data?.latest?.status === 'running' ? 1300 : 15000),
  })
  const { mutate: syncStrava, isPending: startingStrava, error: syncError } = useMutation({
    mutationFn: (mode: 'sync' | 'backfill') => api('integrations/strava/' + mode, 'POST'),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ['integrations/strava/status'] })
      void cache.invalidateQueries({ queryKey: ['integrations/garmin/logs'] })
    },
  })
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const state = params.get('strava')
    if (!state) return
    const msgs: Record<string, { kind: 'ok' | 'error'; text: string }> = {
      ok: { kind: 'ok', text: 'Strava autorizado correctamente.' },
      missing_scope: { kind: 'error', text: 'Falta el permiso de actividades. Marca la casilla en Strava.' },
      missing_client: { kind: 'error', text: 'Faltan Client ID o Client Secret de Strava.' },
      auth_error: { kind: 'error', text: 'No se pudo validar la sesión de autorización con Strava.' },
      token_error: { kind: 'error', text: 'Strava no devolvió un token válido. Revisa tu Client Secret.' },
      error: { kind: 'error', text: 'Autorización de Strava cancelada o con error.' },
    }
    const found = msgs[state]
    if (found) setStravaNotice(found)
    if (state === 'ok') syncStrava('sync')
    params.delete('strava')
    const clean = params.toString()
    history.replaceState(null, '', location.pathname + (clean ? '?' + clean : ''))
  }, [syncStrava])
  useEffect(() => {
    if (strava?.latest?.finished && strava.latest.status === 'success') {
      void cache.invalidateQueries({
        predicate: (q) => !['auth/session', 'integrations/strava/status'].includes(String(q.queryKey[0])),
      })
    }
  }, [strava?.latest?.finished, strava?.latest?.status, cache])
  const [stravaConfig, setStravaConfig] = useState(false)
  const [stravaNotice, setStravaNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [provider, setProvider] = useState<DeviceProvider>(s?.deviceProvider ?? 'garmin')
  const [model, setModel] = useState(s?.deviceModel ?? '')
  const saveStrava = useMutation({
    gcTime: 0,
    mutationFn: async (form: FormData | null) => {
      if (form) {
        const value = (name: string) => String(form.get(name) || '').trim() || undefined
        const accessToken = value('accessToken')
        const refreshToken = value('refreshToken')
        const clientId = value('clientId')
        const clientSecret = value('clientSecret')
        if (!(clientId && clientSecret) && (clientId || clientSecret || refreshToken || !accessToken))
          throw new Error('Introduce Client ID y Client Secret, o un token de acceso válido.')
        await api('integrations/strava', 'PATCH', { accessToken, clientId, clientSecret, refreshToken })
        if (accessToken || refreshToken) return
      }
      const {url} = await api<{url: string}>(
        'integrations/strava/auth-url?redirectUri=' + encodeURIComponent(callback.href),
      )
      location.assign(url)
    },
    onSuccess: () => setStravaConfig(false),
    onSettled: () => cache.invalidateQueries({queryKey: ['integrations/strava/status']}),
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
    onSuccess: () => cache.invalidateQueries({ predicate: q => ['status','integrations/strava/status'].includes(String(q.queryKey[0])) }),
  })
  const deviceTitle =
    s?.deviceProvider === 'strava'
      ? 'Strava'
      : s?.deviceProvider === 'xiaomi'
        ? s.deviceModel || 'Xiaomi (Mi Fitness)'
        : s?.deviceProvider === 'other'
          ? s.deviceModel || 'Otro dispositivo'
          : 'Garmin Connect'
  const stravaBusy = startingStrava || strava?.latest?.status === 'running'
  return (
    <div className="stack">
      <div className="int-grid">
        <section className="glass int-card">
          <div className="int-head">
            <div className="int-brand">
              <div className="int-icon garmin">
                {s?.deviceProvider === 'xiaomi' ? <XiaomiMark /> : s?.deviceProvider === 'strava' ? <StravaMark /> : <GarminMark />}
              </div>
              <div>
                <h2>{deviceTitle}</h2>
                <small>
                  {s?.demo
                    ? 'Modo demostración activo'
                    : s?.enabled
                      ? `Auto-sync cada ${s.interval} min`
                      : 'Sincronización manual'}
                </small>
              </div>
            </div>
            <span className={'int-status ' + (s?.demo ? 'demo' : s?.configured ? 'ok' : 'off')}>
              <i />
              {s?.demo ? 'Demo' : s?.configured ? 'Conectado' : 'Pendiente'}
            </span>
          </div>

          <p className="int-desc">
            {s?.demo
              ? 'Datos simulados para probar el panel sin cuenta vinculada.'
              : !s?.configured
                ? 'Configura la clave de tu dispositivo más abajo o en el servidor.'
                : s.deviceProvider === 'xiaomi'
                  ? `Dispositivo ${s.deviceModel || 'Xiaomi'} vinculado con clave guardada.`
                  : s.deviceProvider === 'strava' ? 'Actividades importadas desde tu cuenta de Strava.' : 'Actividades, zonas cardíacas, sueño, HRV y métricas avanzadas.'}
          </p>

          <div className="int-meta">
            <div>
              <small>Desde</small>
              <strong>{s?.since ?? '—'}</strong>
            </div>
            <div>
              <small>Última actualización</small>
              <strong>{s?.lastSuccess ? stamp(s.lastSuccess) : 'Pendiente'}</strong>
            </div>
          </div>

          <div className="int-actions">
            <Button disabled={busy || !s?.configured} onClick={() => run('sync')}>
              <RefreshCw size={15} className={busy ? 'animate-spin' : ''} />
              {busy ? 'Sincronizando…' : 'Sincronizar ahora'}
            </Button>
            <Button disabled={busy || !s?.configured} variant="outline" onClick={() => run('backfill')}>
              <History size={15} />
              Histórico
            </Button>
          </div>
        </section>

        <section className="glass int-card">
          <div className="int-head">
            <div className="int-brand">
              <div className="int-icon strava">
                <StravaMark />
              </div>
              <div>
                <h2>Strava</h2>
                <small>API v3 · OAuth 2.0</small>
              </div>
            </div>
            <span className={'int-status ' + (strava?.configured ? 'ok' : 'off')}>
              <i />
              {strava?.configured ? 'Conectado' : strava?.canAuthorize ? 'Falta autorizar' : 'Sin conectar'}
            </span>
          </div>

          {!stravaConfig ? (
            <>
              <p className="int-desc">
                {strava?.configured
                  ? 'Cuenta vinculada para importar entrenamientos desde Strava.'
                  : 'Conecta tu cuenta de Strava para sincronizar carreras, ciclismo y más.'}
              </p>

              <div className="int-meta">
                <div>
                  <small>Desde</small>
                  <strong>{strava?.since ?? '—'}</strong>
                </div>
                <div>
                  <small>Última actualización</small>
                  <strong>{strava?.lastSuccess ? stamp(strava.lastSuccess) : 'Pendiente'}</strong>
                </div>
              </div>

              {stravaError && <p role="alert">{stravaError.message}</p>}
              {stravaNotice && (
                <p role={stravaNotice.kind === 'error' ? 'alert' : 'status'}>
                  {stravaNotice.text}
                </p>
              )}
              {strava?.latest?.error && <p role="alert">{strava.latest.error}</p>}
              {!strava?.latest?.error && strava?.latest?.status === 'success' && (
                <small>Última sincronización: {strava.latest.count} actividad(es) procesadas.</small>
              )}

              <div className="int-actions">
                <Button disabled={stravaBusy || !strava?.configured} onClick={() => syncStrava('sync')}>
                  <RefreshCw size={15} className={stravaBusy ? 'animate-spin' : ''} />
                  {stravaBusy ? 'Sincronizando…' : 'Sincronizar'}
                </Button>
                {strava?.canAuthorize && (
                  <Button variant="outline" disabled={stravaBusy || saveStrava.isPending} onClick={() => saveStrava.mutate(null)}>
                    {strava.configured ? 'Volver a autorizar' : 'Autorizar con Strava'}
                  </Button>
                )}
                {strava?.configured && (
                  <Button variant="outline" disabled={stravaBusy} onClick={() => syncStrava('backfill')}>
                    <History size={15} /> Histórico
                  </Button>
                )}
                <Button variant="outline" disabled={stravaBusy || saveStrava.isPending} onClick={() => setStravaConfig(true)}>
                  {strava?.configured ? 'Configurar' : 'Conectar Strava'}
                </Button>
              </div>
              {saveStrava.error && <p role="alert">{saveStrava.error.message}</p>}
              {syncError && <p role="alert">{syncError.message}</p>}
            </>
          ) : (
            <form
              className="mt-3"
              onSubmit={(e) => {
                e.preventDefault()
                saveStrava.mutate(new FormData(e.currentTarget))
              }}
            >
              <small className="mb-3">
                Introduce tu <strong>Client ID</strong> y <strong>Client Secret</strong> para autorizar con OAuth (permiso{' '}
                <code>activity:read_all</code>). En Strava configura el dominio de devolución como <strong style={{overflowWrap:'anywhere'}}>{callback.hostname}</strong>.
              </small>
              <div className="pair">
                <label>
                  Client ID
                  <input name="clientId" inputMode="numeric" pattern="[0-9]+" autoComplete="off" maxLength={64} placeholder="Ej. 148980" />
                </label>
                <label>
                  Client Secret
                  <input name="clientSecret" type="password" autoComplete="new-password" maxLength={128} />
                </label>
              </div>
              <a
                className="key-help"
                href="https://www.strava.com/settings/api"
                target="_blank"
                rel="noreferrer"
              >
                Abrir Strava API Settings <ExternalLink size={12} />
              </a>
              <details className="mt-2 mb-3">
                <summary className="cursor-pointer text-xs opacity-75">
                  Avanzado: introducir tokens manualmente (solo si ya tienen activity:read_all)
                </summary>
                <div className="stack mt-2" style={{ gap: 10 }}>
                  <label>
                    Access Token
                    <input name="accessToken" type="password" autoComplete="new-password" minLength={6} maxLength={512} />
                  </label>
                  <label>
                    Refresh Token
                    <input name="refreshToken" type="password" autoComplete="new-password" maxLength={256} />
                  </label>
                </div>
              </details>
              <div className="int-actions">
                <Button disabled={saveStrava.isPending}>Autorizar / Guardar</Button>
                <Button type="button" variant="outline" onClick={() => setStravaConfig(false)}>
                  Cancelar
                </Button>
              </div>
              {saveStrava.error && <p role="alert">{saveStrava.error.message}</p>}
            </form>
          )}
        </section>
      </div>

      <section className="glass int-card">
        <div className="int-head">
          <div className="int-brand">
            <div className="int-icon neutral">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h2>Dispositivo y credenciales</h2>
              <small>Las claves se almacenan cifradas en el servidor</small>
            </div>
          </div>
        </div>

        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault()
            saveDevice.mutate(new FormData(e.currentTarget))
          }}
        >
          <div className="int-providers" role="radiogroup" aria-label="Marca o ecosistema">
            {(
              [
                ['garmin', 'Garmin', <GarminMark key="g" />],
                ['strava', 'Strava', <StravaMark key="s" />],
                ['xiaomi', 'Xiaomi', <XiaomiMark key="x" />],
                ['other', 'Otro', <Watch key="o" size={20} />],
              ] as const
            ).map(([key, label, icon]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={provider === key}
                className={'int-provider-btn ' + (provider === key ? 'active' : '')}
                onClick={() => {
                  setProvider(key)
                  if (key === 'xiaomi' && !model) setModel('Xiaomi Watch S2')
                }}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="pair mt-4">
            <label>
              Modelo del dispositivo
              <input
                name="deviceModel"
                autoComplete="off"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                maxLength={80}
                placeholder={provider === 'xiaomi' ? 'Xiaomi Watch S2' : 'Forerunner 965'}
              />
            </label>
            {provider !== 'other' && !(provider === 'strava' && strava?.configured) && (
              <label>
                {provider === 'garmin'
                  ? 'Garmin Personal API Key'
                  : provider === 'strava'
                    ? 'Strava Access Token'
                    : 'Token / Clave de Mi Fitness (Zepp)'}
                <input
                  name="apiKey"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={512}
                  required
                  placeholder={
                    provider === 'strava'
                      ? 'Pega tu Access Token de Strava'
                      : 'Introduce la nueva clave o token'
                  }
                />
              </label>
            )}
          </div>
          {provider === 'xiaomi' && (
            <small className="mb-3">
              Xiaomi Mi Fitness no dispone de API pública oficial. Para sincronizar tus entrenos tienes dos opciones:{' '}
              <strong>1)</strong> vincular <strong>Mi Fitness → Strava</strong> y conectar Strava arriba (automática), o{' '}
              <strong>2)</strong> exportar tus archivos <code>.fit / .gpx / .tcx / .zip</code> y subirlos en{' '}
              <strong>Importar archivos</strong>.
            </small>
          )}
          {provider === 'strava' && strava?.configured && (
            <small>Se usará la cuenta de Strava que ya has conectado.</small>
          )}
          {provider === 'strava' && !strava?.configured && (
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
          <div className="int-actions">
            <Button disabled={saveDevice.isPending}>Guardar dispositivo</Button>
          </div>
          {saveDevice.isSuccess && <p role="status">Dispositivo y clave actualizados.</p>}
          {saveDevice.error && <p role="alert">{saveDevice.error.message}</p>}
        </form>
      </section>

      <section className="glass int-card">
        <div className="int-head">
          <div className="int-brand">
            <div className="int-icon neutral">
              <UploadCloud size={20} />
            </div>
            <div>
              <h2>Importar archivos</h2>
              <small>Xiaomi Mi Fitness, Apple Health, Garmin (.fit, .gpx, .tcx, .zip)</small>
            </div>
          </div>
        </div>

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
          <div className="int-actions">
            <Button disabled={importFile.isPending}>
              <UploadCloud size={15} />
              {importFile.isPending ? 'Importando…' : 'Importar actividades'}
            </Button>
          </div>
          {importFile.isSuccess && (
            <p role="status">
              Importación completada: {importFile.data.imported} actividad(es) guardadas.
            </p>
          )}
          {importFile.error && <p role="alert">{importFile.error.message}</p>}
        </form>
      </section>
    </div>
  )
}
export function Settings({
  bg,
  change,
  status,
  busy,
  run,
  initialTab = 'profile',
}: {
  bg: string
  change: (s: string) => void
  status?: Status
  busy: boolean
  run: (mode: string) => void
  initialTab?: 'profile' | 'integrations'
}) {
  const [tab, setTab] = useState<'profile' | 'integrations'>(initialTab)
  const cache = useQueryClient()
  const { data, error } = useData<Profile>('profile')
  const [warning, warn] = useState('')
  const save = useMutation({
    mutationFn: (v: Profile) => api('profile', 'PATCH', v),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['profile'] }),
  })
  return (
    <div className="stack">
      <div className="settings-tabs" role="tablist" aria-label="Configuración">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'integrations'}
          onClick={() => setTab('integrations')}
        >
          <Plug size={16} /> Dispositivos e integraciones
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'profile'}
          onClick={() => setTab('profile')}
        >
          <User size={16} /> Perfil y cuenta
        </button>
      </div>

      {tab === 'integrations' ? (
        <Integrations status={status} busy={busy} run={run} />
      ) : (
        <div className="stack">
          <div className="int-grid">
            <section className="glass int-card">
              <div className="int-head">
                <div className="int-brand">
                  <div className="int-icon neutral">
                    <User size={20} />
                  </div>
                  <div>
                    <h2>Perfil del atleta</h2>
                    <small>Datos para zonas, FTP y estimaciones de rendimiento</small>
                  </div>
                </div>
              </div>
              {!data ? (
                error ? (
                  <Pending error={error} />
                ) : (
                  <div className="stack mt-2" aria-busy="true" aria-label="Cargando perfil">
                    <div className="pair">
                      <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
                      <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
                      <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
                      <div className="skel skel-bar" style={{ height: 42, borderRadius: 12 }} />
                    </div>
                    <div className="skel skel-bar" style={{ height: 40, width: 140, borderRadius: 999 }} />
                  </div>
                )
              ) : (
                <form
                  className="mt-2"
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
                  <div className="pair">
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
                  </div>
                  <label className="settings-check">
                    <input type="checkbox" defaultChecked={data.ftpEstimated} name="ftpEstimated" />
                    <span>FTP estimado automáticamente</span>
                  </label>
                  <div className="int-actions mt-4">
                    <Button disabled={save.isPending}>
                      {save.isPending ? 'Guardando…' : 'Guardar perfil'}
                    </Button>
                  </div>
                  {save.isSuccess && <p role="status">Cambios guardados.</p>}
                  {save.error && <p role="alert">{save.error.message}</p>}
                </form>
              )}
            </section>

            <section className="glass int-card">
              <div className="int-head">
                <div className="int-brand">
                  <div className="int-icon neutral">
                    <Palette size={20} />
                  </div>
                  <div>
                    <h2>Apariencia</h2>
                    <small>Preferencia local · Zona horaria Europe/Madrid</small>
                  </div>
                </div>
              </div>
              <div className="bg-choices" role="radiogroup" aria-label="Fondo de pantalla">
                {(
                  [
                    ['', 'Cumbre al amanecer', 'linear-gradient(135deg, #1b3054, #c57a6d)'],
                    ['night', 'Noche alpina', 'linear-gradient(135deg, #071022, #18365b)'],
                    ['plain', 'Azul oscuro', 'linear-gradient(135deg, #0a1426, #0f1f3a)'],
                  ] as const
                ).map(([val, label, swatch]) => (
                  <button
                    key={val || 'default'}
                    type="button"
                    role="radio"
                    aria-checked={bg === val}
                    className={'bg-choice ' + (bg === val ? 'active' : '')}
                    onClick={() => {
                      try {
                        change(val)
                      } catch {
                        warn('No se pudo guardar el fondo')
                      }
                    }}
                  >
                    <span className="bg-swatch" style={{ background: swatch }} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              {warning && <p role="alert">{warning}</p>}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
