import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = process.env.QA_URL || 'http://localhost:3000'
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname) && process.env.QA_PASSWORD)
const browser = await chromium.launch({ channel: 'chrome' })
const out = 'qa/output/'
await mkdir(out, { recursive: true })
try {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const p = await context.newPage()
  const isolated = process.env.QA_BACKEND
  if (isolated) {
    assert.equal(new URL(isolated).hostname, '127.0.0.1')
    await p.route('**/api/**', async (route) => {
      const url = new URL(route.request().url())
      const response = await route.fetch({ url: isolated + url.pathname.slice(4) + url.search })
      await route.fulfill({ response })
    })
  }
  p.setDefaultTimeout(7500)
  p.on('pageerror', (e) => console.log('Error', e.message))
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 200))
  })
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url())
  })
  await p.addInitScript(() => {
    window.metrics = { cls: 0, lcp: 0 }
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => {
        if (!e.hadRecentInput) window.metrics.cls += e.value
      }),
    ).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => (window.metrics.lcp = e.startTime)),
    ).observe({ type: 'largest-contentful-paint', buffered: true })
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const nav = (name) => p.getByRole('navigation').getByRole('link', { name, exact: true }).click()
  const snap = (name) => p.screenshot({ path: out + name + '.png' })
  const field = (name) => p.getByLabel(name, { exact: true })
  await p.goto(base)
  await field('Contraseña').waitFor()
  await snap('login')
  await p.keyboard.press('Tab')
  assert(await p.locator(':focus-visible').count())
  assert.equal(await p.locator('form input').count(), 2)
  await field('Email o usuario').fill(process.env.QA_USERNAME || 'atleta')
  await field('Contraseña').fill(process.env.QA_PASSWORD)
  await p.keyboard.press('Enter')
  await p.waitForSelector('.stat').catch(async () => {
    console.log((await p.locator('body').innerText()).slice(0, 500))
    throw Error('Resumen')
  })
  assert((await p.request.get((isolated || base + '/api') + '/auth/session').then((r) => r.json())).demo)
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [375, 812],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForSelector('.recharts-area')
    await p.waitForTimeout(500)
    await snap(String(width))
    console.log(width, await p.evaluate(() => [document.documentElement.scrollWidth, window.metrics]))
    const axe = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    console.log(
      'axe',
      axe.violations.map((v) => [v.id, v.nodes[0].html.slice(0, 120)]),
    )
  }
  await p.route(
    '**/api/dashboard/summary?*',
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 750))
      await route.fulfill({ status: 503, json: { message: 'Interrupción de prueba' } })
    },
    { times: 1 },
  )
  await field('Periodo').selectOption({ label: 'Últimos 7 días' })
  await p.getByText('Cargando…').first().waitFor()
  await snap('loading')
  await p.getByText('Interrupción de prueba', { exact: false }).first().waitFor()
  await snap('error')
  await click('Reintentar')
  await p.waitForSelector('.stat')
  await field('Periodo').selectOption({ label: 'Hoy' })
  await field('Deporte').selectOption('strength')
  await p.getByText('Sin actividades en este periodo').waitFor()
  await snap('empty')
  await field('Periodo').selectOption({ label: 'Año actual' })
  await field('Deporte').selectOption('')
  await nav('Actividades')
  await p.locator('.row').first().click()
  await p.getByText('FC media').waitFor()
  await snap('detail')
  await p.keyboard.press('Escape')
  await click('Siguiente')
  await p.getByText(/^2 \/ /).waitFor()
  await nav('Calendario')
  await p.waitForSelector('.cell')
  await snap('calendar')
  await click('Semana')
  await click('Año')
  await p.locator('.heat button').first().waitFor()
  await click('Mes')
  await click('Entrenamiento')
  await click('Guardar entrenamiento')
  assert(await field('Nombre').evaluate((el) => !el.validity.valid))
  const title = 'Sesión QA ' + Date.now()
  await field('Nombre').fill(title)
  await click('Guardar entrenamiento')
  await p.getByText(title + ' · 60 min').waitFor()
  await Promise.all([
    p.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok()),
    field('Completado').click(),
  ])
  await p.locator('input:checked:enabled').waitFor()
  p.once('dialog', (d) => d.accept())
  await click('Eliminar plan')
  await p.getByText(title + ' · 60 min').waitFor({ state: 'hidden' })
  await p.keyboard.press('Escape')
  await nav('Integraciones')
  await click('Sincronizar ahora')
  await p.getByText('Manual', { exact: true }).first().waitFor()
  await nav('Configuración')
  await click('Guardar perfil')
  await p.getByText('Cambios guardados').waitFor()
  await click('Cerrar sesión')
  await field('Contraseña').waitFor()
  console.log('QA OK')
} finally {
  await browser.close()
}
