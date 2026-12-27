import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { today } from '@cumbre/types'
import { Strava, stravaOrigin } from '@cumbre/garmin'

function ride(id: number, day: string) {
  return {
    id,
    name: 'Ruta',
    sport_type: 'Ride',
    start_date: new Date(Date.parse(day) - 3600000).toISOString(),
    start_date_local: day + 'T01:00:00Z',
    moving_time: 2700,
    distance: 16000,
  }
}
test('Strava reads past short pages, deduplicates and filters by local day', async () => {
  const pages = [
    [ride(1, '2026-03-01'), ride(8, '2026-02-28')],
    [ride(1, '2026-03-01'), ride(2, '2026-03-31'), ride(3, '2026-04-01')],
    [],
  ]
  const client = new Strava(
    'example',
    async (url) => {
      const params = new URL(String(url)).searchParams
      assert.ok(Number(params.get('after')) * 1000 < Date.parse('2026-02-28T23:00:00Z'))
      return Response.json(pages[Number(params.get('page')) - 1])
    },
    async () => {},
  )
  const result = await client.activities('2026-03-01', '2026-03-31')
  assert.deepEqual(
    result.map((r) => r.externalId),
    ['1', '2'],
  )
})

test(
  'Strava OAuth: pending, consent, token rotation, interrupted import and retry',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const url = process.env.TEST_DATABASE_URL!
    assert.ok(new URL(url).pathname.endsWith('_test'))
    const secret = randomUUID(),
      uid = randomUUID(),
      bearer = randomUUID()
    const web = 'http://localhost:3000'
    Object.assign(process.env, {
      DATABASE_URL: url,
      DEMO_MODE: 'false',
      GARMIN_SYNC_ENABLED: 'false',
      GARMIN_API_KEY: '',
      GARMIN_SYNC_START_DATE: today(),
      SESSION_SECRET: secret,
      WEB_URL: web,
    })
    const { createApp } = await import('./app')
    const { Db } = await import('./db')
    const app = await createApp()
    await app.listen(0, '127.0.0.1')
    const db = app.get(Db)
    const root = await app.getUrl()
    const request = global.fetch
    let interrupted = true,
      rotations = 0
    t.mock.method(global, 'fetch', async (input: string, init?: RequestInit) => {
      const target = new URL(input)
      assert.equal(target.origin, stravaOrigin)
      if (target.pathname === '/oauth/token') {
        const body = JSON.parse(String(init?.body))
        if (body.grant_type === 'authorization_code')
          return Response.json({ access_token: 'old', refresh_token: 'refresh1' })
        rotations++
        assert.equal(body.refresh_token, 'refresh1')
        return Response.json({ access_token: 'fresh', refresh_token: 'refresh2' })
      }
      assert.equal(target.pathname, '/api/v3/athlete/activities')
      const header = new Headers(init?.headers).get('authorization')
      if (header === 'Bearer old') return new Response(null, { status: 401 })
      assert.equal(header, 'Bearer fresh')
      if (target.searchParams.get('page') === '1') return Response.json([ride(100, today())])
      if (interrupted) return new Response('private response body', { status: 403 })
      return Response.json([])
    })
    const send = (path: string, method = 'GET', body?: unknown) =>
      request(root + '/integrations/' + path, {
        method,
        redirect: 'manual',
        headers: { authorization: 'Bearer ' + bearer, origin: web, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    const status = async () => (await send('strava/status')).json()
    const sync = async () => {
      let res = await send('strava/sync', 'POST')
      for (let i = 0; res.status === 409 && i < 100; i++) {
        await wait(100)
        res = await send('strava/sync', 'POST')
      }
      assert.equal(res.status, 202)
      for (let i = 0; i < 100; i++) {
        const log = (await status()).latest
        if (log?.finished) return log
        await wait(50)
      }
      assert.fail('Sync timeout')
    }
    try {
      await db.user.create({
        data: {
          id: uid,
          sessions: {
            create: {
              hash: createHmac('sha256', secret).update(bearer).digest('hex'),
              expires: new Date(Date.now() + 60000),
            },
          },
        },
      })
      const configure = () => send('strava', 'PATCH', { clientId: '1234', clientSecret: 'fixture' })
      assert.equal((await configure()).status, 200)
      assert.equal((await status()).configured, false)
      assert.equal((await send('strava/sync', 'POST')).status, 503)
      assert.equal((await send('strava/auth-url?redirectUri=https://wrong.test/callback')).status, 400)
      const start = await send(
        'strava/auth-url?redirectUri=' + encodeURIComponent(web + '/api/integrations/strava/callback'),
      )
      const auth = new URL((await start.json()).url)
      assert.equal(auth.origin, stravaOrigin)
      const state = auth.searchParams.get('state')
      assert.ok(state)
      const callback = async (value: string, scope = 'read,activity:read_all') => {
        const params = new URLSearchParams({ state: value, scope, code: 'mock' })
        const res = await request(root + '/integrations/strava/callback?' + params, {
          redirect: 'manual',
        })
        assert.equal(res.status, 302)
        return new URL(res.headers.get('location')!).searchParams.get('strava')
      }
      assert.equal(await callback(state + 'x'), 'auth_error')
      assert.equal(await callback(state, 'read'), 'missing_scope')
      assert.equal(await callback(state), 'ok')
      assert.equal(await callback(state), 'auth_error')
      assert.equal((await status()).configured, true)
      assert.equal((await send('device', 'PATCH', { provider: 'strava' })).status, 200)
      const failed = await sync()
      assert.equal(failed.status, 'error')
      assert.doesNotMatch(failed.error, /private response body/)
      interrupted = false
      const complete = await sync()
      assert.equal(complete.status, 'success')
      assert.equal(complete.count, 1)
      assert.equal(rotations, 1)
      assert.equal(await db.activity.count({ where: { userId: uid, provider: 'strava' } }), 1)
      await configure()
      assert.equal((await status()).configured, true)
    } finally {
      const where = { userId: uid }
      await db.activity.deleteMany({ where })
      await db.syncLog.deleteMany({ where })
      await db.integration.deleteMany({ where })
      await db.session.deleteMany({ where })
      await db.userSettings.deleteMany({ where })
      await db.user.deleteMany({ where: { id: uid } })
      await app.close()
    }
  },
)
