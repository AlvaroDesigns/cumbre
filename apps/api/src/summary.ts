import { Activity, Totals, span, shift, monday, sports } from '@cumbre/types'
export function totals(rows: Activity[], days: number): Totals {
  function sum(key: 'seconds' | 'meters' | 'elevation' | 'calories' | 'load') {
    const available = rows.flatMap((row) => row[key] ?? [])
    return available.length ? available.reduce((a, b) => a + b, 0) : null
  }
  const seconds = sum('seconds')
  return {
    count: rows.length,
    days: new Set(rows.map((r) => r.day)).size,
    seconds,
    weekly: seconds === null ? null : (seconds * 7) / days,
    meters: sum('meters'),
    elevation: sum('elevation'),
    calories: sum('calories'),
    load: sum('load'),
  }
}
export function aggregate(all: Activity[], from: string, to: string) {
  const rows = all.filter((a) => a.day >= from)
  const days = span(from, to)
  const key = (d: string) => (days > 90 ? d.slice(0, 7) : days > 31 ? monday(d) : d)
  const buckets = new Map<string, Activity[]>()
  const daily: Record<string, number> = {}
  for (let d = from; d <= to; d = shift(d, 1)) buckets.set(key(d), [])
  for (const row of rows) {
    buckets.get(key(row.day))?.push(row)
    daily[row.day] = (daily[row.day] ?? 0) + 1
  }
  return {
    current: totals(rows, days),
    previous: totals(
      all.filter((a) => a.day < from),
      days,
    ),
    recent: rows.slice(0, 5),
    daily,
    partial: rows.some((a) => [a.seconds, a.meters, a.elevation, a.calories].includes(null)),
    buckets: Array.from(buckets, ([label, items]) => ({ label, ...totals(items, days) })),
    sports: sports
      .map((sport) => ({
        sport,
        ...totals(
          rows.filter((a) => a.sport === sport),
          days,
        ),
      }))
      .filter((s) => s.count)
      .sort((a, b) => b.count - a.count),
  }
}
