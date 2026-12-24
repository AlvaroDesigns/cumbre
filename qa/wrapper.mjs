import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'

const base = new URL(process.env.QA_URL || 'http://127.0.0.1:3000')
assert(['localhost', '127.0.0.1'].includes(base.hostname))
const output = 'qa/output/'
await mkdir(output, { recursive: true })
const activities = [15, 18, 10, 19, 23, 14, 9, 16, 23, 20, 14, 8].flatMap((count, m) =>
  Array.from({ length: count }, (_, i) => ({
    sport: 'running',
    day: new Date(Date.UTC(2026, m, i + 1)).toISOString().slice(0, 10),
    seconds: 2700,
  })),
)
activities.push({ day: '2026-09-11', sport: 'cycling', seconds: 15447, meters: 107400, elevation: 1842 })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.clock.setFixedTime(new Date('2026-12-24T11:00:00Z'))
  const data = {
    'auth/session': { authenticated: true, ready: true, demo: true, name: 'Demo' },
    'integrations/garmin/status': { configured: true, demo: true },
    'ai/status': { configured: false },
    'dashboard/summary': { current: {}, sports: [] },
    'performance/summary': { oxygen: [], fitness: [] },
    'sleep/summary': { hrvs: [], nights: [] },
    calendar: { activities },
  }
  await page.route('**/api/**', (route) =>
    route.fulfill({ json: data[new URL(route.request().url()).pathname.slice(5)] ?? {} }),
  )
  await page.goto(new URL('/settings', base).href)
  const card = page.locator('dialog canvas')
  const button = (name) => page.locator('dialog').getByRole('button', { name, exact: true })
  const select = (name) => page.locator('dialog').getByRole('combobox', { name, exact: true })
  const check = async (pattern) => assert.match(await card.getAttribute('aria-label'), pattern)
  const capture = async (name, height) => {
    await card.screenshot({ path: output + name + '.png' })
    assert.equal(await card.evaluate((c) => c.height), height)
    if (page.viewportSize().width !== 375) return
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 20000 }),
      button('Descargar PNG').click(),
    ])
    const file = await readFile(await download.path())
    assert.equal(file.readUInt32BE(16), 1080)
    assert.equal(file.readUInt32BE(20), height)
    assert.ok(file.toString('base64') === (await card.evaluate((c) => c.toDataURL().split(',')[1])))
  }
  for (const [width, height, theme] of [
    [375, 812, 'strava'],
    [768, 1024, 'neon'],
    [1440, 900, 'cumbre'],
  ]) {
    await page.setViewportSize({ width, height })
    await page.locator('.wrapper-logo').click()
    await select('Estilo').selectOption(theme)
    assert.equal(await page.locator('.wrapped-progress button').count(), 6)
    for (const format of ['story', 'post']) {
      const h = format === 'story' ? 1920 : 1350
      await select('Formato').selectOption(format)
      await button('Tu mes más activo').click()
      await check(/Septiembre.*23 días activos.*Sesiones 24.*Tiempo total 21:32:27/)
      await capture('month-' + width + '-' + format, h)
      await page.keyboard.press('ArrowRight')
      await check(/4:17:27.*Ciclismo.*11 de septiembre.*107,4 km.*1\.842 m/)
      await capture('longest-' + width + '-' + format, h)
      await button('Siguiente').click()
      await check(/Deporte más destacado/)
    }
    await select('Año').selectOption('2025')
    await button('Tu mes más activo').click()
    await check(/Sin actividades/)
    await button('Tu sesión más larga').click()
    await check(/Sin sesiones/)
    await page.keyboard.press('Escape')
    console.log(width, theme, 'OK')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
