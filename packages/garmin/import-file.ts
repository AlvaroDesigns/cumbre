import { unzipSync } from 'fflate'
import { Decoder, Stream } from '@garmin/fitsdk'
import { createHash } from 'node:crypto'
import { discipline, type ActivitySeriesPoint, type GarminLap, type ImportRow } from './index'

export type ParsedActivityFile = {
  row: ImportRow
  laps: GarminLap[]
  series: ActivitySeriesPoint[]
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function toMadridParts(date: Date) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return {
    day: `${get('year')}-${get('month')}-${get('day')}`,
    localTime: `${get('hour')}:${get('minute')}:${get('second')}`,
  }
}

function downsample<T>(arr: T[], max = 220): T[] {
  if (arr.length <= max) return arr
  const step = arr.length / max
  return Array.from({ length: max }, (_, i) => arr[Math.min(arr.length - 1, Math.floor(i * step))])
}

function parseFitBytes(bytes: Uint8Array, filename: string): ParsedActivityFile[] {
  const stream = Stream.fromByteArray(bytes)
  const decoder = new Decoder(stream)
  const { messages } = decoder.read() as {
    messages: {
      sessionMesgs?: Record<string, unknown>[]
      lapMesgs?: Record<string, unknown>[]
      recordMesgs?: Record<string, unknown>[]
    }
  }
  const num = (obj: Record<string, unknown>, ...keys: string[]) => {
    for (const k of keys) {
      const v = obj[k]
      if (typeof v === 'number' && Number.isFinite(v)) return v
    }
    return null
  }
  const sess = messages.sessionMesgs?.[0] ?? messages.lapMesgs?.[0] ?? {}
  const sportRaw = String(sess.sport ?? 'other').toLowerCase()
  const sport = discipline(sportRaw)
  const isRun = sport === 'running'
  const start =
    sess.startTime instanceof Date
      ? sess.startTime
      : messages.recordMesgs?.[0]?.timestamp instanceof Date
        ? (messages.recordMesgs[0].timestamp as Date)
        : new Date()
  const { day, localTime } = toMadridParts(start)
  const seconds = num(sess, 'totalTimerTime', 'totalElapsedTime')
  const meters = num(sess, 'totalDistance')
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16)
  const laps: GarminLap[] = (messages.lapMesgs ?? []).map((l, i) => ({
    lap: i + 1,
    meters: num(l, 'totalDistance'),
    seconds: num(l, 'totalTimerTime', 'totalElapsedTime'),
    speed: num(l, 'enhancedAvgSpeed', 'avgSpeed'),
    heartRate: num(l, 'avgHeartRate'),
    maxHR: num(l, 'maxHeartRate'),
    elevation: num(l, 'totalAscent'),
    power: num(l, 'avgPower'),
    cadence: num(l, 'avgRunningCadence', 'avgCadence'),
    calories: num(l, 'totalCalories'),
  }))
  const recs = messages.recordMesgs ?? []
  const t0 = recs[0]?.timestamp instanceof Date ? recs[0].timestamp.getTime() : start.getTime()
  const series: ActivitySeriesPoint[] = downsample(
    recs.map((r, i) => {
      const ts = r.timestamp instanceof Date ? r.timestamp.getTime() : t0 + i * 1000
      const rawCad = num(r, 'cadence')
      return {
        t: Math.max(0, Math.round((ts - t0) / 1000)),
        meters: num(r, 'distance'),
        hr: num(r, 'heartRate'),
        speed: num(r, 'enhancedSpeed', 'speed'),
        elevation: num(r, 'enhancedAltitude', 'altitude'),
        cadence: rawCad != null ? (isRun ? rawCad * 2 : rawCad) : null,
        power: num(r, 'power'),
      }
    }),
  )
  return [
    {
      row: {
        externalId: 'fit-' + hash,
        title: filename.replace(/\.(fit|zip)$/i, '') || sportRaw,
        sport,
        subtype: sportRaw,
        start,
        day,
        localTime,
        seconds,
        meters,
        elevation: num(sess, 'totalAscent'),
        calories: num(sess, 'totalCalories'),
        heartRate: num(sess, 'avgHeartRate'),
        maxHR: num(sess, 'maxHeartRate'),
        speed: num(sess, 'enhancedAvgSpeed', 'avgSpeed') ?? (seconds && meters ? meters / seconds : null),
        power: num(sess, 'avgPower'),
        load: null,
        tss: null,
      },
      laps,
      series,
    },
  ]
}

function parseGpxText(xml: string, filename: string): ParsedActivityFile[] {
  const nameMatch = xml.match(/<trk>[\s\S]*?<name>([^<]+)<\/name>/i) ?? xml.match(/<name>([^<]+)<\/name>/i)
  const typeMatch = xml.match(/<type>([^<]+)<\/type>/i)
  const pts = [...xml.matchAll(/<trkpt\s+lat="([^"]+)"\s+lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi)]
  if (!pts.length) return []

  let dist = 0,
    elevGain = 0,
    hrSum = 0,
    hrCount = 0,
    maxHr = 0
  let prevLat: number | null = null,
    prevLon: number | null = null,
    prevEle: number | null = null,
    prevTime: number | null = null,
    firstTime: Date | null = null
  const series: ActivitySeriesPoint[] = []

  for (const m of pts) {
    const lat = Number(m[1]),
      lon = Number(m[2]),
      inner = m[3]
    const eleM = inner.match(/<ele>([^<]+)<\/ele>/i)
    const timeM = inner.match(/<time>([^<]+)<\/time>/i)
    const hrM = inner.match(/<(?:gpxtpx:)?hr>([^<]+)<\/(?:gpxtpx:)?hr>/i)
    const cadM = inner.match(/<(?:gpxtpx:)?cad>([^<]+)<\/(?:gpxtpx:)?cad>/i)
    const ele = eleM ? Number(eleM[1]) : null
    const tMs = timeM ? Date.parse(timeM[1]) : NaN
    const hr = hrM ? Number(hrM[1]) : null
    const cad = cadM ? Number(cadM[1]) : null
    if (!firstTime && Number.isFinite(tMs)) firstTime = new Date(tMs)
    let segDist = 0
    if (prevLat != null && prevLon != null) {
      segDist = haversine(prevLat, prevLon, lat, lon)
      dist += segDist
    }
    if (ele != null && prevEle != null && ele > prevEle) elevGain += ele - prevEle
    if (hr != null && Number.isFinite(hr)) {
      hrSum += hr
      hrCount++
      if (hr > maxHr) maxHr = hr
    }
    const dt = prevTime != null && Number.isFinite(tMs) ? (tMs - prevTime) / 1000 : 0
    const speed = dt > 0 ? segDist / dt : null
    const t = firstTime && Number.isFinite(tMs) ? Math.max(0, Math.round((tMs - firstTime.getTime()) / 1000)) : series.length * 5
    series.push({ t, meters: Math.round(dist), hr, speed, elevation: ele, cadence: cad, power: null })
    prevLat = lat
    prevLon = lon
    if (ele != null) prevEle = ele
    if (Number.isFinite(tMs)) prevTime = tMs
  }

  const start = firstTime ?? new Date()
  const { day, localTime } = toMadridParts(start)
  const seconds = series.at(-1)?.t || null
  const subtype = (typeMatch?.[1] ?? 'other').toLowerCase()
  const hash = createHash('sha256').update(xml).digest('hex').slice(0, 16)
  return [
    {
      row: {
        externalId: 'gpx-' + hash,
        title: nameMatch?.[1]?.trim() || filename.replace(/\.gpx$/i, ''),
        sport: discipline(subtype),
        subtype,
        start,
        day,
        localTime,
        seconds,
        meters: dist > 0 ? Math.round(dist) : null,
        elevation: elevGain > 0 ? Math.round(elevGain) : null,
        calories: null,
        heartRate: hrCount ? Math.round(hrSum / hrCount) : null,
        maxHR: maxHr || null,
        speed: seconds && dist > 0 ? dist / seconds : null,
        power: null,
        load: null,
        tss: null,
      },
      laps: [],
      series: downsample(series),
    },
  ]
}

function parseTcxText(xml: string, filename: string): ParsedActivityFile[] {
  const sportM = xml.match(/<Activity\s+Sport="([^"]+)"/i)
  const idM = xml.match(/<Id>([^<]+)<\/Id>/i)
  const start = idM && !Number.isNaN(Date.parse(idM[1])) ? new Date(idM[1]) : new Date()
  const { day, localTime } = toMadridParts(start)
  const sumNum = (tag: string) => {
    const matches = [...xml.matchAll(new RegExp(`<${tag}>([^<]+)</${tag}>`, 'gi'))]
    return matches.length ? matches.reduce((s, m) => s + Number(m[1] || 0), 0) : null
  }
  const seconds = sumNum('TotalTimeSeconds')
  const meters = sumNum('DistanceMeters')
  const calories = sumNum('Calories')
  const hrM = xml.match(/<AverageHeartRateBpm>\s*<Value>([^<]+)<\/Value>/i)
  const maxHrM = xml.match(/<MaximumHeartRateBpm>\s*<Value>([^<]+)<\/Value>/i)
  const subtype = (sportM?.[1] ?? 'other').toLowerCase()
  const hash = createHash('sha256').update(xml).digest('hex').slice(0, 16)
  return [
    {
      row: {
        externalId: 'tcx-' + hash,
        title: filename.replace(/\.tcx$/i, ''),
        sport: discipline(subtype),
        subtype,
        start,
        day,
        localTime,
        seconds,
        meters,
        elevation: null,
        calories,
        heartRate: hrM ? Number(hrM[1]) : null,
        maxHR: maxHrM ? Number(maxHrM[1]) : null,
        speed: seconds && meters ? meters / seconds : null,
        power: null,
        load: null,
        tss: null,
      },
      laps: [],
      series: [],
    },
  ]
}

export function parseActivityFile(filename: string, bytes: Uint8Array): ParsedActivityFile[] {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.fit')) return parseFitBytes(bytes, filename)
  if (lower.endsWith('.gpx')) return parseGpxText(Buffer.from(bytes).toString('utf8'), filename)
  if (lower.endsWith('.tcx')) return parseTcxText(Buffer.from(bytes).toString('utf8'), filename)
  if (lower.endsWith('.zip')) {
    const files = unzipSync(bytes)
    const out: ParsedActivityFile[] = []
    for (const [name, data] of Object.entries(files)) {
      if (/\.(fit|gpx|tcx)$/i.test(name)) {
        out.push(...parseActivityFile(name.split('/').pop() || name, data))
      }
    }
    return out
  }
  return []
}
