import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Garmin, origin, Strava, stravaOrigin } from '@cumbre/garmin'
import { monday, shift, filter, deviceSetupSchema } from '@cumbre/types'
import { aggregate } from './summary'
const activity = {
  activityId: 101,
  activityName: 'Salida',
  startTimeGMT: '2026-03-28 23:10:00',
  startTimeLocal: '2026-03-29 00:10:00',
  duration: 1800,
  distance: 7000,
  activityType: { typeKey: 'road_cycling' },
  ownerFullName: 'omit',
}
const jwt = (n: number) =>
  new Response(
    'x.' +
      Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, n })).toString(
        'base64url',
      ) +
      '.y',
  )
test('Garmin pages, caches token, rotates on 401, honors 429 and deduplicates', async () => {
  let tokenCount = 0,
    attempt = 0
  const sleep: number[] = []
  const client = new Garmin(
    'test',
    async (url, options) => {
      const u = new URL(String(url))
      assert.equal(u.origin, origin)
      if (options?.method === 'POST') {
        assert.equal(u.pathname, '/personalapitoken-service/personal-api/personal-api-key/token')
        assert.equal(new Headers(options.headers).get('Authorization'), 'ApiKey test')
        return jwt(++tokenCount)
      }
      assert.match(new Headers(options?.headers).get('Authorization')!, /^Bearer x\./)
      assert.equal(u.pathname, '/activitylist-service/activities/search/activities')
      assert.equal(u.searchParams.get('startDate'), '2026-01-01')
      if (attempt++ === 0) return new Response('', { status: 401 })
      if (attempt === 2) return new Response('', { status: 429, headers: { 'Retry-After': '4' } })
      const page = Number(u.searchParams.get('start'))
      return Response.json(
        page === 0
          ? [activity]
          : page === 1
            ? [activity, { ...activity, activityId: 102, distance: null }]
            : [],
      )
    },
    async (ms) => {
      sleep.push(ms)
    },
  )
  const rows = await client.activities('2026-01-01', '2026-03-30')
  assert.equal(rows.length, 2)
  assert.equal(tokenCount, 2)
  assert.ok(sleep[0] >= 4000)
  assert.equal(rows[0].sport, 'cycling')
  assert.equal(rows[0].day, '2026-03-29')
  assert.equal(rows[0].start.toISOString(), '2026-03-28T23:10:00.000Z')
  assert.ok(!('ownerFullName' in rows[0]))
  const data = aggregate(
    rows.map((r) => ({ ...r, id: r.externalId, provider: 'garmin' })),
    '2026-03-29',
    '2026-03-30',
  )
  assert.equal(data.current.meters, 7000)
  assert.equal(data.current.seconds, 3600)
  assert.equal(data.current.days, 1)
  assert.equal(data.current.calories, null)
  assert.equal(data.buckets.length, 2)
  assert.equal(data.sports[0].count, 2)
})
test('Transient failures are bounded and never echo credentials', async () => {
  const delays: number[] = []
  const client = new Garmin(
    'private',
    async () => new Response('private', { status: 503 }),
    async (ms) => {
      delays.push(Math.floor(ms / 1000))
    },
  )
  await assert.rejects(
    client.activities('2026-01-01', '2026-03-30'),
    (e) => e instanceof Error && !e.message.includes('private'),
  )
  assert.deepEqual(delays, [1, 2, 4, 8])
})
test('Schema changes fail the batch instead of silently skipping records', async () => {
  const client = new Garmin('test', async (_, init) =>
    init?.method === 'POST' ? jwt(1) : Response.json([{}]),
  )
  await assert.rejects(client.activities('2026-01-01', '2026-03-30'), /Formato/)
})
test('Local calendar across DST and year boundaries', () => {
  assert.equal(monday('2026-01-01'), '2025-12-29')
  assert.equal(shift('2026-03-29', 1), '2026-03-30')
  assert.equal(filter.safeParse({ from: '2026-02-29', to: '2026-03-01' }).success, false)
  assert.equal(filter.safeParse({ to: '2026-01-01', from: '2026-03-01' }).success, false)
})
test('Device setup validates provider and required credentials', () => {
  assert.equal(deviceSetupSchema.safeParse({ provider: 'garmin', apiKey: 'secret-key-123' }).success, true)
  assert.equal(deviceSetupSchema.safeParse({ provider: 'xiaomi', deviceModel: 'Xiaomi Watch S2', apiKey: 'mi-token-123' }).success, true)
  assert.equal(deviceSetupSchema.safeParse({ provider: 'garmin' }).success, false)
  assert.equal(deviceSetupSchema.safeParse({ provider: 'xiaomi', deviceModel: 'Xiaomi Watch S2' }).success, false)
  assert.equal(deviceSetupSchema.safeParse({ provider: 'strava', apiKey: 'strava-token-123' }).success, true)
  assert.equal(deviceSetupSchema.safeParse({ provider: 'other', deviceModel: 'Manual' }).success, true)
})
test('Strava refreshes expired token on 401 and normalizes activities', async () => {
  let refreshed = false
  const client = new Strava(
    JSON.stringify({ accessToken: 'old', refreshToken: 'ref', clientId: '1', clientSecret: 'sec' }),
    async (url, init) => {
      const u = new URL(String(url))
      assert.equal(u.origin, stravaOrigin)
      if (u.pathname === '/oauth/token') {
        refreshed = true
        return Response.json({ access_token: 'fresh', refresh_token: 'ref2' })
      }
      assert.equal(u.pathname, '/api/v3/athlete/activities')
      if (new Headers(init?.headers).get('Authorization') === 'Bearer old') {
        return new Response('', { status: 401 })
      }
      if (u.searchParams.get('page') !== '1') return Response.json([])
      return Response.json([
        {
          id: 9001,
          name: 'Rodaje Strava',
          sport_type: 'Run',
          start_date: '2026-12-20T08:00:00Z',
          start_date_local: '2026-12-20T09:00:00Z',
          moving_time: 2400,
          distance: 8000,
          total_elevation_gain: 85,
          average_heartrate: 152,
        },
      ])
    },
    async () => {},
  )
  const rows = await client.activities('2026-12-01', '2026-12-24')
  assert.equal(refreshed, true)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].sport, 'running')
  assert.equal(rows[0].meters, 8000)
  assert.equal(client.credentials.refreshToken, 'ref2')
})

import { directUrl } from '@cumbre/database/direct.cjs'
test('Neon session locks bypass the transaction pool and preserve TLS parameters', () => {
  const url = 'postgresql://example-pooler.region.neon.tech/db?sslmode=require&channel_binding=require'
  assert.equal(directUrl(url), url.replace('-pooler', ''))
  assert.equal(directUrl('postgresql://localhost:5432/db'), 'postgresql://localhost:5432/db')
})
