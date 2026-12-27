import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { today, shift } from '@cumbre/types'
test(
  'Nest + PostgreSQL: access, sync, planning, activity details, logout',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const url = process.env.TEST_DATABASE_URL!
    assert.ok(new URL(url).pathname.endsWith('_test'))
    const password = randomBytes(16).toString('hex')
    const username = 'atleta'
    Object.assign(process.env, {
      DATABASE_URL: url,
      DEMO_MODE: 'true',
      GARMIN_API_KEY: '',
      GARMIN_SYNC_START_DATE: shift(today(), -31),
      SESSION_SECRET: randomBytes(32).toString('hex'),

      WEB_URL: 'http://localhost:3000',
    })
    const { createApp } = await import('./app')
    const app = await createApp()
    await app.listen(0, '127.0.0.1')
    const root = await app.getUrl()
    let cookie = ''
    const send = (path: string, method = 'GET', body?: object) =>
      fetch(root + path, {
        method,
        headers: { cookie, origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    try {
      assert.equal((await send('/healthz')).status, 200)
      assert.equal((await send('/activities')).status, 401)
      assert.equal((await send('/auth/login', 'POST', { username, password: 'bad' })).status, 401)
      const { Db } = await import('./db')
      const db = app.get(Db)
      await db.user.update({ where: { id: 'demo' }, data: { passwordHash: null } })
      assert.equal((await send('/auth/setup', 'POST', { username: '', password })).status, 400)
      assert.equal((await send('/auth/setup', 'POST', { username, password })).status, 201)
      assert.equal((await send('/auth/setup', 'POST', { username, password })).status, 409)
      const row = await db.user.findUniqueOrThrow({ where: { id: 'demo' } })
      assert.ok(row.passwordHash?.startsWith('scrypt-v1$') && !row.passwordHash.includes(password))
      assert.equal((await send('/auth/login', 'POST', { username, password: 'incorrect' })).status, 401)
      assert.equal((await send('/auth/login', 'POST', { username: 'distinto', password })).status, 401)
      const res = await send('/auth/login', 'POST', { username, password })
      assert.equal(res.status, 201)
      assert.match(res.headers.get('set-cookie')!, /HttpOnly/)
      cookie = res.headers.get('set-cookie')!.split(';')[0]
      const path = '/integrations/garmin/'
      async function finish() {
        for (let n = 0; n < 200; n++) {
          const status = await (await send(path + 'status')).json()
          if (status.latest && status.latest.status !== 'running') {
            assert.equal(status.latest.status, 'success')
            return
          }
          await wait(50)
        }
        assert.fail('Sync timeout')
      }
      await finish()
      const before = await (await send('/activities')).json()
      assert.ok(before.items.length)
      assert.equal((await send(path + 'backfill', 'POST')).status, 202)
      await finish()
      assert.equal((await (await send('/activities')).json()).total, before.total)
      const id = before.items[0].id
      assert.equal((await send('/activities/' + id)).status, 200)
      assert.equal((await send('/activities/missing')).status, 404)
      assert.equal((await send('/dashboard/summary?from=bad')).status, 400)
      const plan = { day: today(), sport: 'running', minutes: 30, title: 'Test' }
      const workout = await (await send('/calendar/workouts', 'POST', plan)).json()
      assert.ok(workout.id)
      const route = '/calendar/workouts/' + workout.id
      assert.equal((await send(route, 'PATCH', { day: shift(today(), 1) })).status, 200)
      assert.equal((await send(route, 'DELETE')).status, 200)
      const next = randomBytes(24).toString('hex')
      assert.equal(
        (await send('/auth/password', 'POST', { current: password, password: next })).status,
        201,
      )
      assert.equal((await send('/activities')).status, 401)
      assert.equal((await send('/auth/login', 'POST', { username, password })).status, 401)
      const second = await fetch(root + '/auth/login', {
        method: 'POST',
        headers: { authorization: 'Bearer expired', origin: 'http://localhost:3000', 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: next }),
      })
      assert.equal(second.status, 201)
      const { token } = await second.json()
      const check = (value: string) => fetch(root + '/auth/session', {headers:{authorization:'Bearer ' + value}}).then(r=>r.json())
      assert.equal((await check(token)).authenticated, true)
      assert.equal((await check('expired')).authenticated, false)
      cookie = second.headers.get('set-cookie')!.split(';')[0]
      await send('/auth/logout', 'POST')
      assert.equal((await send('/dashboard/summary')).status, 401)
    } finally {
      await app.close()
    }
  },
)
