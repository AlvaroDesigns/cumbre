import { chromium, webkit } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// Both origins are intercepted. No real server, database or credentials are used.
const web = 'https://web.cumbre.test'
const api = 'https://api.provider.test'
await mkdir('qa/output', { recursive: true })
const dist = resolve(await mkdtemp('qa/output/login-'))
execFileSync('node_modules/.bin/vite', ['build', '--outDir', dist], {
  cwd: 'apps/web',
  env: { ...process.env, VITE_API_URL: api, VITE_BASE: '/' },
})
const isWebKit = process.env.QA_BROWSER === 'webkit'
const browser = isWebKit ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
try {
  for (const mode of [...(isWebKit ? [] : ['cookie']), 'bearer', 'restricted', 'missing']) {
    const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true })
    await page.addInitScript((mode) => {
      if (mode === 'restricted') {
        for (const key of ['localStorage', 'sessionStorage'])
          Object.defineProperty(window, key, {
            get() {
              throw new DOMException('Unavailable', 'SecurityError')
            },
          })
      } else if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('cumbre_token', 'expired')
        sessionStorage.setItem('seeded', '1')
      }
    }, mode)
    page.setDefaultTimeout(7500)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    let loginCount = 0
    let protectedRequests = 0
    let syncCount = 0
    let linked = false
    await page.route('**/*', async (route) => {
      const req = route.request()
      const { origin, pathname } = new URL(req.url())
      if (origin === web) {
        if (
          pathname === '/' ||
          pathname === '/integrations' ||
          /^\/(assets\/[\w.-]+|icon.svg|cumbre.png)$/.test(pathname)
        ) {
          return route.fulfill({
            path: dist + (pathname === '/' || pathname === '/integrations' ? '/index.html' : pathname),
          })
        }
        return route.abort()
      }
      if (origin !== api) return route.abort()
      const headers = {
        'access-control-allow-origin': web,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization',
        'cache-control': 'no-store',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const bearer = await req.headerValue('authorization')
      const authenticated =
        bearer === 'Bearer test-session' ||
        !!(await req.headerValue('cookie'))?.includes('cumbre_session=test-session')
      if (pathname === '/auth/login') {
        loginCount++
        if (bearer) errors.push('Token anterior durante el login')
        if (mode === 'cookie')
          headers['set-cookie'] = 'cumbre_session=test-session; HttpOnly; Secure; SameSite=None; Path=/'
        const token = ['bearer', 'restricted'].includes(mode) ? 'test-session' : undefined
        return route.fulfill({ headers, json: { ok: true, token } })
      }
      if (pathname === '/auth/session')
        return route.fulfill({
          headers,
          json: { ready: true, setup: false, localSetup: false, authenticated, name: 'Demo' },
        })
      protectedRequests++
      if (!authenticated) errors.push('Petición privada sin sesión')
      if (pathname === '/integrations/strava/status') {
        return route.fulfill({ headers, json: { configured: linked, canAuthorize: true, latest: null } })
      }
      if (pathname === '/integrations/strava/auth-url') {
        assert.equal(
          new URL(req.url()).searchParams.get('redirectUri'),
          api + '/integrations/strava/callback',
        )
        linked = true
        return route.fulfill({ headers, json: { url: web + '/integrations?strava=ok' } })
      }
      if (pathname === '/integrations/strava/sync') syncCount++
      const json = pathname === '/dashboard/summary' ? { current: { count: 0 } } : { configured: false }
      return route.fulfill({ headers, json })
    })
    await page.goto(web)
    await page.getByLabel('Email o usuario').fill('prueba')
    await page.locator('input[name=password]').fill('demo-local-only')
    await page.getByRole('button', { name: 'Entrar' }).click()
    if (mode !== 'missing') {
      const summary = page.getByText('Sin actividades en este periodo')
      await summary.waitFor()
      if (mode !== 'restricted') {
        await page.reload()
        await summary.waitFor()
      }
      assert.ok(protectedRequests >= 1)
      if (mode === 'cookie') {
        const session = (await page.context().cookies(api)).find((c) => c.name === 'cumbre_session')
        assert.ok(session?.httpOnly && session.secure)
      }
      if (mode === 'bearer') {
        await page.goto(web + '/integrations')
        await page.getByText('Falta autorizar', { exact: true }).waitFor()
        await page.getByRole('button', { name: 'Autorizar con Strava', exact: true }).click()
        await page.getByText('Strava autorizado correctamente.', { exact: true }).waitFor()
        await page.getByText('Conectado', { exact: true }).waitFor()
        assert.equal(syncCount, 1)
        assert.equal(new URL(page.url()).search, '')
      }
    } else {
      await page.getByRole('alert').filter({ hasText: 'sesión no se ha guardado' }).waitFor()
      assert.equal(protectedRequests, 0)
    }
    assert.equal(loginCount, 1)
    assert.deepEqual(errors, [])
    await page.close()
    console.log('OK login', mode)
  }
} finally {
  await browser.close()
}
