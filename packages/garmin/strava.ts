import { z } from 'zod'
import type { Sport } from '@cumbre/types'
import type { ImportRow } from './index'

export const stravaOrigin = 'https://www.strava.com'

const stravaActivity = z.object({
  id: z.number().int().positive(),
  name: z.string().nullish(),
  sport_type: z.string().nullish(),
  type: z.string().nullish(),
  start_date: z.string(),
  start_date_local: z.string(),
  moving_time: z.number().nullish(),
  elapsed_time: z.number().nullish(),
  distance: z.number().nullish(),
  total_elevation_gain: z.number().nullish(),
  calories: z.number().nullish(),
  kilojoules: z.number().nullish(),
  average_heartrate: z.number().nullish(),
  max_heartrate: z.number().nullish(),
  average_speed: z.number().nullish(),
  average_watts: z.number().nullish(),
  suffer_score: z.number().nullish(),
})

export class StravaError extends Error {}

export function stravaDiscipline(raw: string): Sport {
  const key = raw.toLowerCase()
  if (/ride|cycling|biking|velomobile/.test(key)) return 'cycling'
  if (/run/.test(key)) return 'running'
  if (/weighttraining|workout|crossfit/.test(key)) return 'strength'
  if (/swim/.test(key)) return 'swimming'
  if (/walk|hike/.test(key)) return 'walking'
  return 'other'
}

export function normalizeStrava(a: z.output<typeof stravaActivity>): ImportRow {
  const subtype = (a.sport_type || a.type || 'other').toLowerCase()
  const local = a.start_date_local.replace('Z', '')
  const calories =
    a.calories != null
      ? a.calories
      : a.kilojoules != null
        ? Math.round(a.kilojoules * 1.05)
        : null
  return {
    externalId: String(a.id),
    title: a.name?.trim() || subtype.replaceAll('_', ' '),
    sport: stravaDiscipline(subtype),
    subtype,
    start: new Date(a.start_date),
    day: local.slice(0, 10),
    localTime: local.slice(11, 19),
    seconds: a.moving_time ?? a.elapsed_time ?? null,
    meters: a.distance ?? null,
    elevation: a.total_elevation_gain ?? null,
    calories,
    heartRate: a.average_heartrate ?? null,
    maxHR: a.max_heartrate ?? null,
    speed: a.average_speed ?? null,
    power: a.average_watts ?? null,
    load: a.suffer_score ?? null,
    tss: null,
  }
}

export type StravaCredentials = {
  accessToken?: string
  refreshToken?: string
  clientId?: string
  clientSecret?: string
  pending?: { clientId: string; clientSecret: string; nonce?: string }
}

export function stravaConfigured(creds: StravaCredentials) {
  return Boolean(creds.accessToken || (creds.refreshToken && creds.clientId && creds.clientSecret))
}

export function parseStravaCredentials(raw: string): StravaCredentials {
  const trimmed = raw.trim()
  if (!trimmed) return {}
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as StravaCredentials
    } catch {
      return {}
    }
  }
  return { accessToken: trimmed }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export class Strava {
  private creds: StravaCredentials
  constructor(
    rawCredentials: string,
    private readonly request = fetch,
    private readonly sleep = wait,
    private readonly onRefresh?: (credentials: StravaCredentials) => Promise<void>,
  ) {
    this.creds = parseStravaCredentials(rawCredentials)
  }

  get credentials() {
    return this.creds
  }

  private async refreshAccessToken(): Promise<string> {
    if (!this.creds.refreshToken || !this.creds.clientId || !this.creds.clientSecret) {
      throw new StravaError('Token de Strava caducado. Actualízalo en Integraciones o añade Client ID, Secret y Refresh Token.')
    }
    const r = await this.request(stravaOrigin + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: this.creds.clientId,
        client_secret: this.creds.clientSecret,
        refresh_token: this.creds.refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null)
    if (!r?.ok) throw new StravaError('No se pudo renovar el token de Strava')
    const data = (await r.json()) as { access_token?: string; refresh_token?: string }
    if (!data.access_token) throw new StravaError('Respuesta de token de Strava no válida')
    this.creds = {
      ...this.creds,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || this.creds.refreshToken,
    }
    // Strava invalidates the previous refresh token before the first page is read.
    await this.onRefresh?.(this.creds)
    return data.access_token
  }

  private async send(path: string): Promise<Response> {
    for (let i = 0; i < 3; i++) {
      const token = this.creds.accessToken || (await this.refreshAccessToken())
      const r = await this.request(stravaOrigin + path, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(25000),
      }).catch(() => null)
      if (r?.ok) return r
      if (r?.status === 401 && i === 0 && this.creds.refreshToken && this.creds.clientId && this.creds.clientSecret) {
        await r.body?.cancel()
        this.creds.accessToken = undefined
        await this.refreshAccessToken()
        continue
      }
      if (r?.status === 401) {
        await r.body?.cancel()
        throw new StravaError(
          'Strava rechazó el token. Vuelve a autorizar la cuenta con permiso de lectura de actividades.',
        )
      }
      if (r?.status === 403) {
        const body = await r.text().catch(() => '')
        if (body.includes('Inactive'))
          throw new StravaError(
            'Tu aplicación de Strava está inactiva (Status: Inactive). Revísala o crea una nueva en strava.com/settings/api.',
          )
        throw new StravaError(
          'Strava rechazó el acceso (403). Comprueba los permisos y el estado de la aplicación en Strava.',
        )
      }
      await r?.body?.cancel()
      if (r?.status === 429) {
        if (i < 2) {
          await this.sleep(2000 * (i + 1))
          continue
        }
        throw new StravaError('Límite de peticiones de Strava alcanzado')
      }
      if (r && r.status < 500) throw new StravaError('Strava HTTP ' + r.status)
      if (i < 2) await this.sleep(1000 * 2 ** i)
    }
    throw new StravaError('Strava no disponible en este momento')
  }

  async activities(from: string, to: string): Promise<ImportRow[]> {
    // The API filters UTC instants, while Cumbre groups sessions by their local day.
    const after = Date.parse(from + 'T00:00:00Z') / 1000 - 86400
    const before = Date.parse(to + 'T00:00:00Z') / 1000 + 2 * 86400
    const rows = new Map<string, ImportRow>()
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({
        after: String(after),
        before: String(before),
        page: String(page),
        per_page: '100',
      })
      const r = await this.send('/api/v3/athlete/activities?' + query)
      const parsed = z.array(stravaActivity).safeParse(await r.json())
      if (!parsed.success) throw new StravaError('Formato de actividad de Strava inesperado')
      if (!parsed.data.length) return [...rows.values()]
      for (const item of parsed.data) {
        const row = normalizeStrava(item)
        if (row.day >= from && row.day <= to) rows.set(row.externalId, row)
      }
      await this.sleep(250)
    }
  }
}
