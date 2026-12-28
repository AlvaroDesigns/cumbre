import test from 'node:test'
import assert from 'node:assert/strict'
import { compareTrainingPeriods, defaultLastTwoFullWeeks } from './analytics'

test('compareTrainingPeriods: 40 km vs 50 km returns +10 km / +25%', () => {
  const res = compareTrainingPeriods(
    [
      { id: '1', day: '2026-12-15', sport: 'running', provider: 'garmin', externalId: 'a1', seconds: 14400, meters: 40000, elevation: 300 },
      { id: '2', day: '2026-12-22', sport: 'running', provider: 'garmin', externalId: 'a2', seconds: 18000, meters: 50000, elevation: 400 },
    ],
    {
      periodA: { start: '2026-12-14', end: '2026-12-21' },
      periodB: { start: '2026-12-21', end: '2026-12-28' },
      nowDay: '2026-12-28',
      sport: 'running',
      lastSyncAt: '2026-12-28T10:00:00.000Z',
    },
  )
  assert.equal(res.metrics.meters.previous, 40000)
  assert.equal(res.metrics.meters.current, 50000)
  assert.equal(res.metrics.meters.deltaAbs, 10000)
  assert.equal(res.metrics.meters.deltaPct, 25)
  assert.equal(res.periods.a.partial, false)
  assert.equal(res.periods.b.partial, false)
})

test('compareTrainingPeriods: deduplicates repeated externalId', () => {
  const res = compareTrainingPeriods(
    [
      { id: '1', day: '2026-12-15', sport: 'running', provider: 'garmin', externalId: 'dup', seconds: 3600, meters: 10000, elevation: 50 },
      { id: '2', day: '2026-12-15', sport: 'running', provider: 'garmin', externalId: 'dup', seconds: 3600, meters: 10000, elevation: 50 },
    ],
    {
      periodA: { start: '2026-12-14', end: '2026-12-21' },
      periodB: { start: '2026-12-21', end: '2026-12-28' },
      nowDay: '2026-12-28',
    },
  )
  assert.equal(res.periods.a.sessions, 1)
  assert.equal(res.periods.a.meters, 10000)
  assert.equal(res.periods.b.sessions, 0)
  assert.equal(res.periods.b.meters, null)
  assert.equal(res.metrics.meters.deltaPct, null)
})

test('compareTrainingPeriods: previous zero yields null pct with reason', () => {
  const res = compareTrainingPeriods(
    [
      { id: '1', day: '2026-12-22', sport: 'cycling', provider: 'garmin', externalId: 'b1', seconds: 3600, meters: 25000, elevation: 200 },
    ],
    {
      periodA: { start: '2026-12-14', end: '2026-12-21' },
      periodB: { start: '2026-12-21', end: '2026-12-28' },
      nowDay: '2026-12-28',
      lastSyncAt: '2026-12-28T10:00:00.000Z',
    },
  )
  assert.equal(res.metrics.sessions.previous, 0)
  assert.equal(res.metrics.sessions.current, 1)
  assert.equal(res.metrics.sessions.deltaPct, null)
  assert.ok(res.metrics.sessions.reason)
})

test('compareTrainingPeriods: flags partial current week', () => {
  const res = compareTrainingPeriods([], {
    periodA: { start: '2026-12-14', end: '2026-12-21' },
    periodB: { start: '2026-12-21', end: '2026-12-28' },
    nowDay: '2026-12-25',
  })
  assert.equal(res.periods.b.partial, true)
  assert.ok(res.warnings.some((w) => w.includes('incompleto')))
})

test('defaultLastTwoFullWeeks returns Mon-Sun intervals in Europe/Madrid', () => {
  const weeks = defaultLastTwoFullWeeks('2026-12-28')
  assert.deepEqual(weeks.a, { start: '2026-12-14', end: '2026-12-21' })
  assert.deepEqual(weeks.b, { start: '2026-12-21', end: '2026-12-28' })
})
