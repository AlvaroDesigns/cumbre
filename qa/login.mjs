import { chromium } from 'playwright'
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
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const acceptCookie of [true, false]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(7500)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    let loginCount = 0
    let protectedRequests = 0
    await page.route('**/*', async (route) => {
      const req = route.request()
      const { origin, pathname } = new URL(req.url())
      if (origin === web) {
        if (pathname === '/' || /^\/(assets\/[\w.-]+|icon.svg|cumbre.png)$/.test(pathname)) {
          return route.fulfill({ path: dist + (pathname === '/' ? '/index.html' : pathname) })
        }
        return route.abort()
      }
      if (origin !== api) return route.abort()
      const headers = {
        'access-control-allow-origin': web,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Content-Type',
        'cache-control': 'no-store',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const authenticated =
        (await req.headerValue('cookie'))?.includes('cumbre_session=test-session') ?? false
      if (pathname === '/auth/login') {
        loginCount++
        if (acceptCookie)
          headers['set-cookie'] = 'cumbre_session=test-session; HttpOnly; Secure; SameSite=None; Path=/'
        return route.fulfill({ headers, json: { ok: true } })
      }
      if (pathname === '/auth/session')
        return route.fulfill({
          headers,
          json: { ready: true, setup: false, localSetup: false, authenticated, name: 'Demo' },
        })
      protectedRequests++
      if (!authenticated) errors.push('Petición privada sin cookie')
      const json = pathname === '/dashboard/summary' ? { current: { count: 0 } } : { configured: false }
      return route.fulfill({ headers, json })
    })
    await page.goto(web)
    await page.getByLabel('Email o usuario').fill('prueba')
    await page.getByLabel('Contraseña').fill('demo-local-only')
    await page.getByRole('button', { name: 'Entrar' }).click()
    if (acceptCookie) {
      const summary = page.getByText('Sin actividades en este periodo')
      await summary.waitFor()
      await page.reload()
      await summary.waitFor()
      assert.ok(protectedRequests >= 2)
      const session = (await page.context().cookies(api)).find((c) => c.name === 'cumbre_session')
      assert.ok(session?.httpOnly && session.secure)
    } else {
      await page.getByRole('alert').filter({ hasText: 'sesión no se ha guardado' }).waitFor()
      assert.equal(protectedRequests, 0)
    }
    assert.equal(loginCount, 1)
    assert.deepEqual(errors, [])
    await page.close()
    console.log(acceptCookie ? 'OK sesión tras recargar' : 'OK aviso por falta de cookie')
  }
} finally {
  await browser.close()
}
