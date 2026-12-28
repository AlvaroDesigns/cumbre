export type Style = 'strava' | 'cumbre' | 'neon'
export const palettes = {
  strava: {
    name: 'Energía Naranja',
    high: '#ffb147',
    main: '#ff5d0c',
    dark: '#a51c06',
    base: '#201613',
  },
  cumbre: { name: 'Cumbre Alpino', high: '#b0fff6', main: '#39d2fa', dark: '#115aa7', base: '#10223a' },
  neon: { name: 'Noche Neón', high: '#f8caff', main: '#ab80ff', dark: '#631ec9', base: '#211733' },
}
type Palette = (typeof palettes)[Style]
type Ctx = CanvasRenderingContext2D
type Ink = string | CanvasGradient
export type Slide = 'cover' | 'year' | 'streak' | 'trophies' | 'recovery' | 'month' | 'longest' | 'cycling'
export type Row = { label: string; value: string; change?: number | null; badge?: string }
export type Highlight = { title: string; caption: string; rows: Row[] } & (
  | { kind: 'month'; bars: { label: string; days: number; selected: boolean }[] }
  | { kind: 'longest'; sport: string }
)
export const emptyHighlight = {
  month: 'Sin actividades este año',
  longest: 'Sin sesiones con duración registrada',
}
export type Streak = {
  weeks: { active: boolean; inRun: boolean }[]
  count: number
  dates: string
  last: number
}
export type Artwork = {
  slide: Slide
  style: Style
  year: string
  sport: string
  sportName: string
  initial: string
  photo: HTMLImageElement | null
  custom: boolean
  rows: Row[]
  streak: Streak
  highlight: Highlight | null
}
const W = 1080,
  center = W / 2,
  white = '#fffdf9',
  tau = 2 * Math.PI
function gradient(c: Ctx, x: number, y: number, x2: number, y2: number, ...colors: string[]) {
  const g = c.createLinearGradient(x, y, x2, y2)
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
function glow(c: Ctx, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function text(
  c: Ctx,
  value: string,
  x: number,
  y: number,
  size: number,
  weight: number,
  ink: Ink = white,
  align: CanvasTextAlign = 'left',
  max = 960,
  spacing = -0.035,
) {
  c.font = weight + ' ' + size + 'px Wrapper, sans-serif'
  c.letterSpacing = size * spacing + 'px'
  c.textAlign = align
  c.fillStyle = ink
  c.fillText(value, x, y, max)
}
function path(c: Ctx, d: string, fill: Ink, stroke?: Ink, width = 1) {
  const p = new Path2D(d)
  c.fillStyle = fill
  c.fill(p)
  if (stroke) {
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke(p)
  }
}
function circle(c: Ctx, x: number, y: number, r: number, color: Ink, width = 0) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  if (width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}
function local(c: Ctx, x: number, y: number, scale: number, fn: () => void) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  fn()
  c.restore()
}
const peaks = 'M-40 24 -13 -21 1 1 12 -15 39 24 24 24 12 5 6 13 13 24 -1 24 -13 3 -26 24Z'
function shield(c: Ctx, p: Palette, model: Artwork, scale: number) {
  local(c, W - 90 - 126 * scale, 86 + 128 * scale, scale, () => {
    const frame =
      'M-122 -93Q-122 -124 -90 -124H90Q122 -124 122 -93V62Q122 84 100 94L14 137Q0 144 -14 137L-100 94Q-122 84 -122 62Z'
    c.shadowColor = '#0009'
    c.shadowBlur = 22
    c.shadowOffsetY = 12
    path(c, frame, gradient(c, -130, -105, 100, 150, p.high, p.main, p.dark, p.main))
    c.shadowColor = 'transparent'
    local(c, 0, 0, 0.91, () => {
      c.clip(new Path2D(frame))
      c.fillStyle = '#182437'
      c.fillRect(-125, -125, 250, 275)
      const img = model.photo
      if (img) {
        const scale = Math.max(246 / img.naturalWidth, 270 / img.naturalHeight)
        const w = img.naturalWidth * scale,
          h = img.naturalHeight * scale
        c.drawImage(img, -w / 2, 8 - h / 2, w, h)
      }
      if (!model.custom) {
        c.fillStyle = '#11131e42'
        c.fillRect(-125, -125, 250, 275)
        c.shadowColor = '#080a15'
        c.shadowBlur = 16
        text(c, model.initial, 0, 51, 134, 900, white, 'center', 173)
      }
    })
    text(c, 'ATLETA', 0, 199, 34, 850, p.main, 'center', 220, 0.12)
  })
}
function sportIcon(c: Ctx, p: Palette, sport: string) {
  const glyph = new Path2D()
  if (sport === 'cycling') {
    for (const x of [-80, 80]) {
      glyph.moveTo(x + 45, 32)
      glyph.arc(x, 32, 45, 0, tau)
    }
    glyph.addPath(
      new Path2D(
        'M-80 32 -33 -43 4 32H-80M4 32 56 -39H-30L-45 -63M-65 -63H-24M80 32 45 -68H75Q100 -68 88 -45',
      ),
    )
  } else if (sport === 'running') {
    glyph.addPath(
      new Path2D(
        'M-105 -54Q-104 -68 -82 -73Q-64 -39 -37 -50L-12 -67Q35 -14 57 -5L100 12Q118 19 118 36L113 50Q47 75 -12 54L-68 24L-105 18Z M-103 -15L-63 -10L2 25Q62 44 117 20 M7 -43L-14 -24M31 -25L10 -7M-122 54H-68M-103 77H-38',
      ),
    )
  } else if (sport === 'strength') {
    glyph.moveTo(-63, 0)
    glyph.lineTo(63, 0)
    for (const dir of [-1, 1]) {
      glyph.roundRect(dir * 72 - 17, -65, 34, 130, 10)
      glyph.roundRect(dir * 108 - 16, -42, 32, 84, 10)
      glyph.moveTo(dir * 126, 0)
      glyph.lineTo(dir * 140, 0)
    }
  } else if (sport === 'walking') {
    glyph.addPath(new Path2D('M-123 68 -35 -67 9 -3 43 -48 125 68Z M-75 -6 -37 11 -7 -19 M8 -4 54 68'))
  } else if (sport === 'swimming') {
    glyph.arc(66, -49, 21, 0, tau)
    glyph.addPath(
      new Path2D(
        'M-94 15L-22 -35 20 12M-22 -35L-62 -76H6M-117 32q30 -20 60 0t60 0t60 0t60 0M-117 67q30 -20 60 0t60 0t60 0t60 0',
      ),
    )
  } else glyph.addPath(new Path2D('M-128 8H-65L-24 -79 19 77 58 -12 73 8H125'))
  c.rotate(sport === 'strength' ? -0.62 : -0.13)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  glow(c, 0, 0, 180, p.main + '25')
  for (const [dy, width, ink] of [
    [12, 23, p.dark],
    [4, 23, p.main],
    [0, 20, gradient(c, -65, -92, 25, 100, p.high, p.main, p.dark, p.main)],
    [-5, 4, '#fff6b644'],
  ] as const) {
    c.save()
    c.translate(0, dy)
    c.strokeStyle = ink
    c.lineWidth = width
    c.stroke(glyph)
    c.restore()
  }
}
function banner(c: Ctx, p: Palette, h: number, story: boolean, year: string) {
  const height = story ? 127 : 99
  local(c, 0, h - height, 1, () => {
    c.fillStyle = gradient(c, 0, 0, W, 0, p.main, p.high, p.main)
    c.fillRect(0, 0, W, height)
    const ink = '#141316'
    local(c, 66, height / 2, 0.84, () => path(c, peaks, ink))
    text(c, 'CUMBRE', 122, height / 2 + 21, 59, 900, ink, 'left', 290, -0.055)
    text(c, 'TU AÑO DEPORTIVO ' + year, 441, height / 2 + 18, 47, 780, ink, 'left', 600, 0.005)
  })
}
function drawRows(c: Ctx, p: Palette, model: Artwork, story: boolean) {
  const y0 = story ? 615 : 432
  const gap = story ? 301 : 218
  model.rows.forEach(({ label, value, change }, i) => {
    const y = y0 + gap * i
    text(c, label, 88, y, story ? 54 : 45, 640, white, 'left', 810, -0.018)
    text(
      c,
      value,
      84,
      y + (story ? 133 : 102),
      story ? 119 : 94,
      775,
      white,
      'left',
      change == null ? 908 : 645,
      -0.022,
    )
    if (change != null) {
      const cx = 985,
        cy = y + (story ? 67 : 44)
      const percent = Math.round(Math.abs(change)).toLocaleString('es-ES') + ' %'
      text(c, percent, cx, cy, 57, 750, white, 'right', 207)
      const offset = Math.min(c.measureText(percent).width, 207)
      local(c, cx - offset - 40, cy - 21, 0.98, () => {
        if (Math.round(Math.abs(change)) === 0) {
          c.fillStyle = white
          c.fillRect(-17, -3, 34, 6)
        } else {
          if (change < 0) c.rotate(Math.PI)
          path(c, 'M-21 13 0 -19 21 13Z', change > 0 ? white : p.high)
        }
      })
      text(c, 'vs. ' + (Number(model.year) - 1), cx, cy + 58, 40, 520, '#d7cfc9', 'right')
    }
    if (i < 3) {
      c.fillStyle = gradient(c, 88, 0, 996, 0, '#ffffff21', '#ffffff04')
      c.fillRect(88, y + gap - (story ? 97 : 67), 902, 2)
    }
  })
}
const flame =
  'M-5 -310C-1 -205 -170 -154 -204 -27C-243 125 -144 234 0 237C138 237 232 122 210 -15C197 -93 156 -134 130 -186C143 -109 90 -59 63 -49C106 -181 31 -243 -5 -310Z'
function fire(c: Ctx, p: Palette) {
  c.shadowBlur = 36
  c.shadowColor = p.main + '77'
  path(c, flame, gradient(c, -100, -291, 20, 228, p.high, p.main, p.main, p.dark), p.main, 5)
  c.shadowBlur = 0
  path(c, 'M-6 -299C-23 -168 -238 -115 -190 81Q-201 -7 -84 -90Q-3 -160 -6 -299Z', p.high + '99')
  path(
    c,
    'M-92 215Q-169 149 -114 51Q-118 107 -77 110Q-94 24 2 -71Q9 3 82 71Q152 144 81 220Q-5 253 -92 215',
    gradient(c, 0, -94, 0, 236, p.high + '00', p.high + '99'),
  )
}
function seasonYear(c: Ctx, p: Palette, year: string, story: boolean) {
  local(c, center, story ? 1068 : 740, story ? 1 : 0.79, () => {
    c.transform(1, 0, -0.21, 1, 0, 0)
    for (const side of [-1, 1]) {
      local(c, 0, 0, 1, () => {
        c.scale(side, 1)
        path(
          c,
          'M258 -14H441L258 -2Z M258 5H380L258 17Z',
          gradient(c, 258, 0, 441, 0, p.high, p.main, p.dark),
        )
      })
    }
    text(c, year, 0, 64, 158, 900, p.dark, 'center', 440, -0.025)
    text(c, year, 0, 59, 158, 900, p.main, 'center', 440, -0.025)
    text(c, year, 0, 54, 158, 900, white, 'center', 440, -0.025)
  })
}
function run(c: Ctx, p: Palette, s: Streak, year: string, story: boolean) {
  const cy = story ? 560 : 398
  local(c, center, cy, story ? 1.19 : 0.82, () => {
    glow(c, 0, 0, 460, p.main + '37')
    circle(c, 0, 0, 288, gradient(c, -200, -235, 80, 286, p.high, p.main, p.dark, p.main), 31)
    circle(c, 0, 0, 305, p.high + 'aa', 3)
    circle(c, 0, 0, 269, '#ffffff33', 2)
    fire(c, p)
    c.shadowColor = '#6920097a'
    c.shadowBlur = 9
    c.shadowOffsetY = 7
    text(
      c,
      String(s.count),
      0,
      126,
      185,
      900,
      gradient(c, 0, 0, 0, 135, '#fff', '#ffefdf'),
      'center',
      330,
      -0.015,
    )
    c.shadowBlur = 0
    c.shadowOffsetY = 0
    const word = s.count === 1 ? 'SEMANA' : 'SEMANAS'
    Array.from(word).forEach((letter, i) =>
      local(c, 0, 0, 1, () => {
        c.rotate(((word.length - 1) / 2 - i) * 0.121)
        text(c, letter, 0, 282, 29, 850, white, 'center')
      }),
    )
  })
  seasonYear(c, p, year, story)
  const cols = s.weeks.length > 52 ? 14 : 13
  const step = 936 / cols,
    dy = story ? 114 : 86
  const start = story ? 1248 : 863
  s.weeks.forEach((w, i) => {
    const x = center + ((i % cols) - (cols - 1) / 2) * step
    const y = start + Math.floor(i / cols) * dy
    local(c, x, y, 1, () => {
      if (i === s.last) {
        local(c, 0, -2, 0.176, () => fire(c, p))
        text(c, String(s.count), 0, 13, 35, 900, '#18110d', 'center', 55)
      } else if (w.active) {
        c.globalAlpha = w.inRun ? 0.55 + (0.45 * (i + 1)) / s.weeks.length : 0.32
        circle(c, 0, 0, 26, gradient(c, -10, -20, 12, 22, p.high, p.main))
        c.lineCap = 'round'
        c.lineJoin = 'round'
        c.lineWidth = 6
        c.strokeStyle = '#1d1513'
        c.stroke(new Path2D('M-11 0 -3 8 12 -8'))
      } else circle(c, 0, 0, 23, '#ffffff39', 3)
    })
  })
}
function medal(c: Ctx, p: Palette, label: string, available: boolean) {
  const base = new Path2D()
  base.roundRect(-148, -148, 296, 296, 47)
  c.save()
  c.rotate(Math.PI / 4)
  c.shadowColor = '#000c'
  c.shadowBlur = 32
  c.shadowOffsetY = 26
  c.shadowOffsetX = 10
  c.fillStyle = available ? p.dark : '#232325'
  c.fill(base)
  c.shadowColor = 'transparent'
  c.fillStyle = available
    ? gradient(c, -140, -100, 155, 100, p.main, p.high, p.main, p.dark, p.main)
    : gradient(c, -140, -100, 155, 100, '#635852', '#2a2827')
  c.fill(base)
  c.strokeStyle = available ? p.high : '#716760'
  c.lineWidth = 5
  c.stroke(base)
  c.scale(0.93, 0.93)
  c.fillStyle = available ? gradient(c, -136, -105, 145, 145, p.high, p.main, p.main, p.dark) : '#302e2e'
  c.fill(base)
  c.strokeStyle = '#ffffff88'
  c.lineWidth = 3
  c.stroke(base)
  c.clip(base)
  for (let i = -240; i <= 240; i += 10) {
    c.strokeStyle = '#ffffff13'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(i, -151)
    c.lineTo(i - 97, 151)
    c.stroke()
  }
  c.scale(0.89, 0.89)
  c.lineWidth = 2
  c.strokeStyle = '#ffffff40'
  c.stroke(base)
  c.restore()
  const ink = available ? '#fffdf4' : '#aca4a1'
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(sign, 1)
    path(c, 'M3 -98 17 -71H5L0 -81 -3 -74 -7 -80Z', ink)
    for (let j = 0; j < 3; j++) {
      local(c, 0, j * 15, 1, () => path(c, 'M56 -50 110 -64 98 -50 57 -39Z', ink))
    }
    c.restore()
  }
  circle(c, 0, -15, 51, '#ffffff18')
  circle(c, 0, -15, 55, ink, 5)
  text(c, available ? 'PR' : '—', 0, 3, 49, 900, ink, 'center', 87, -0.02)
  text(c, label, 0, 99, 42, 820, ink, 'center', 146, 0.02)
}
function trophies(c: Ctx, p: Palette, rows: Row[], story: boolean) {
  const cy = story ? 568 : 385
  glow(c, 520, cy, 690, p.main + '29')
  rows.forEach(({ badge, value }, i) => {
    local(c, 139 + i * 267, cy + [6, -35, -16, 28][i], story ? 1.15 : 0.97, () => {
      c.rotate([-0.14, 0.09, -0.1, 0.19][i])
      medal(c, p, badge!, value !== '—')
    })
  })
  rows.forEach(({ label, value }, i) => {
    const x = 75 + (i % 2) * 492,
      y = (story ? 1120 : 774) + Math.floor(i / 2) * (story ? 316 : 242)
    text(c, label, x, y, story ? 50 : 43, 640, white, 'left', 443)
    text(c, value, x - 3, y + (story ? 127 : 105), story ? 109 : 94, 760, white, 'left', 436, -0.05)
  })
}
function monthChart(
  c: Ctx,
  p: Palette,
  highlight: Extract<Highlight, { kind: 'month' }>,
  story: boolean,
) {
  const baseline = story ? 1195 : 838
  const height = story ? 435 : 290
  const max = Math.max(...highlight.bars.map((bar) => bar.days), 1)
  glow(c, center, story ? 372 : 274, 560, p.main + '27')
  local(c, center, story ? 409 : 299, 1, () => {
    c.transform(1, 0, -0.15, 1, 0, 0)
    text(c, highlight.title.toUpperCase(), 0, 7, story ? 169 : 139, 900, p.dark, 'center', 914)
    text(c, highlight.title.toUpperCase(), 0, 0, story ? 169 : 139, 900, white, 'center', 914)
  })
  text(c, highlight.caption, center, story ? 555 : 408, story ? 76 : 64, 740, p.high, 'center')
  for (let i = 0; i <= 4; i++) {
    c.fillStyle = i === 0 ? '#ffffff55' : '#ffffff19'
    c.fillRect(79, baseline - (i * height) / 4, 922, 2)
  }
  highlight.bars.forEach(({ label, days, selected }, i) => {
    const x = center + (i - 5.5) * 77
    const y = baseline - (days / max) * height
    if (days) {
      if (selected) glow(c, x, y, 143, p.main + '55')
      c.fillStyle = selected
        ? gradient(c, x, y, x, baseline, '#fff3d9', p.high, p.main)
        : gradient(c, x, y, x, baseline, p.main + 'bc', p.dark + '88')
      c.beginPath()
      c.roundRect(x - 25, y, 50, baseline - y, [14, 14, 0, 0])
      c.fill()
      text(c, String(days), x, y - 22, selected ? 48 : 36, 790, selected ? p.high : white, 'center', 68)
    }
    text(
      c,
      label.toUpperCase(),
      x,
      baseline + 57,
      29,
      760,
      selected ? p.high : '#ddd6d2',
      'center',
      68,
      0,
    )
  })
}

function summit(c: Ctx, p: Palette, verticalScale: number) {
  glow(c, center, 268, 545, p.main + '5c')
  local(c, center, 264, 1, () => {
    c.scale(verticalScale, 1)
    circle(c, 0, 0, 222, gradient(c, 0, -230, 0, 174, p.high, p.main, p.dark))
    circle(c, 0, 0, 244, p.high + '65', 2)
    circle(c, 0, 0, 266, p.high + '32', 2)
  })
  path(
    c,
    'M0 235 135 335 242 272 395 370 670 351 903 213 1080 314V611H0Z',
    gradient(c, 0, 200, 0, 610, p.main, p.dark, p.base, p.base + '00'),
  )
  path(
    c,
    'M0 500 144 408 214 435 363 303 398 316 540 150 615 246 648 262 797 418 884 381 1080 477V680H0Z',
    gradient(c, 0, 154, 0, 680, p.dark, p.base, '#111113', '#11111300'),
  )
  path(
    c,
    'M214 435 363 303 398 316 540 150 478 278 503 269 351 447 409 346 367 372 364 343Z',
    gradient(c, 0, 150, 0, 454, white, p.high, p.main, p.dark),
  )
  path(c, 'M540 150 615 246 648 262 797 418 637 306 620 313 572 232 593 294Z', p.main)
  path(
    c,
    'M0 365 184 487 286 470 442 559 568 508 620 518 764 428 824 446 1080 318V704H0Z',
    gradient(c, 0, 375, 0, 704, '#121216', '#12121600'),
  )
  path(c, 'M536 154V60H544V154Z M544 61 631 82 544 105Z', white)
}

function drawHighlight(c: Ctx, p: Palette, highlight: Highlight, story: boolean) {
  if (highlight.kind === 'month') monthChart(c, p, highlight, story)
  else {
    local(c, 0, story ? 229 : 148, 1, () => {
      const verticalScale = story ? 1 : 0.72
      c.scale(1, verticalScale)
      summit(c, p, verticalScale)
    })
    const y = story ? 1038 : 733
    text(c, highlight.title, center, y, story ? 203 : 164, 880, white, 'center', 926, -0.01)
    text(
      c,
      highlight.caption,
      center,
      y + (story ? 128 : 96),
      story ? 63 : 55,
      700,
      p.high,
      'center',
      922,
    )
  }
  const y = story ? 1496 : 1059
  c.fillStyle = gradient(c, 82, 0, 998, 0, '#ffffff05', '#ffffff55', '#ffffff05')
  c.fillRect(82, y - (story ? 123 : 86), 916, 2)
  if (!highlight.rows.length && highlight.kind === 'longest') {
    local(c, center, y + 34, story ? 1.12 : 0.84, () => sportIcon(c, p, highlight.sport))
  }
  highlight.rows.forEach(({ label, value }, i) => {
    const x = highlight.rows.length === 1 ? center : 302 + i * 476
    text(c, label, x, y, story ? 49 : 42, 610, '#e6ded9', 'center', 428)
    text(c, value, x, y + (story ? 123 : 99), story ? 94 : 80, 800, white, 'center', 438)
  })
}

function drawRipples(c: Ctx, p: Palette, h: number) {
  const drawCluster = (cy: number, dir: 1 | -1) => {
    const rings = [
      { rx: 560, ry: 210, lw: 42, col: p.main + '55' },
      { rx: 430, ry: 150, lw: 34, col: p.high + '40' },
      { rx: 310, ry: 98, lw: 30, col: '#7c3aed66' },
      { rx: 200, ry: 56, lw: 26, col: p.main + '66' },
    ]
    c.save()
    c.filter = 'blur(18px)'
    for (const r of rings) {
      c.strokeStyle = r.col
      c.lineWidth = r.lw
      c.beginPath()
      c.ellipse(center, cy, r.rx, r.ry, 0, dir === 1 ? 0 : Math.PI, dir === 1 ? Math.PI : Math.PI * 2)
      c.stroke()
    }
    c.restore()
  }
  drawCluster(-10, 1)
  drawCluster(h + 10, -1)
}

export function paint(canvas: HTMLCanvasElement, model: Artwork) {
  const c = canvas.getContext('2d')!
  const h = canvas.height,
    story = h === 1920,
    p = palettes[model.style]
  c.save()
  c.fillStyle = model.slide === 'cover' ? '#09090b' : gradient(c, 0, 0, W, h, '#101114', p.base, '#0e1014')
  c.fillRect(0, 0, W, h)
  if (model.slide === 'cover') {
    drawRipples(c, p, h)
    local(c, center, story ? 740 : 455, 1.55, () => path(c, peaks, p.main))
    text(c, model.year, center, story ? 990 : 695, story ? 245 : 210, 900, p.main, 'center', 900, -0.04)
    c.save()
    c.translate(center, story ? 1135 : 828)
    c.transform(1, 0, -0.14, 1, 0, 0)
    text(c, 'WRAPPED', 0, 0, story ? 128 : 112, 900, white, 'center', 900, -0.02)
    c.restore()
    text(
      c,
      'Un año de kilómetros, vatios y constancia.',
      center,
      story ? 1265 : 945,
      story ? 40 : 35,
      500,
      '#cbd5e1',
      'center',
      820,
    )
    banner(c, p, h, story, model.year)
    c.restore()
    return
  }
  glow(c, 970, h * 0.94, 760, p.main + '21')
  glow(c, 40, 60, 650, '#ffffff08')
  if (model.slide === 'year') {
    text(
      c,
      'Deporte más destacado',
      85,
      story ? 162 : 123,
      story ? 50 : 48,
      720,
      white,
      'left',
      585,
      -0.035,
    )
    shield(c, p, model, story ? 1 : 0.82)
    if (model.sport) {
      local(c, 234, story ? 344 : 248, story ? 1.13 : 0.85, () => sportIcon(c, p, model.sport))
      text(
        c,
        model.sportName.toUpperCase(),
        story ? 417 : 383,
        story ? 365 : 266,
        38,
        800,
        p.high,
        'left',
        308,
        0.045,
      )
    } else text(c, 'Sin actividad', 86, story ? 358 : 266, 63, 750, p.main)
    drawRows(c, p, model, story)
  } else {
    const title = {
      cover: 'WRAPPED',
      streak: 'SERIE SEMANAL MÁS LARGA',
      trophies: 'VITRINA DE TROFEOS',
      recovery: 'ESTADO Y RECUPERACIÓN',
      month: 'TU MES MÁS ACTIVO',
      longest: 'TU SESIÓN MÁS LARGA',
      cycling: 'TU AÑO EN BICI',
    }[model.slide]
    text(c, title, 83, story ? 153 : 106, story ? 50 : 44, 680, white, 'left', 837, 0.012)
    local(c, 956, story ? 132 : 90, 0.97, () => path(c, peaks, p.main))
    if (model.slide === 'streak') run(c, p, model.streak, model.year, story)
    if (model.slide === 'trophies') trophies(c, p, model.rows, story)
    if (model.slide === 'month' || model.slide === 'longest') {
      if (model.highlight) drawHighlight(c, p, model.highlight, story)
      else {
        seasonYear(c, p, model.year, story)
        text(c, emptyHighlight[model.slide], center, story ? 855 : 568, 54, 680, white, 'center', 914)
      }
    }
    if (model.slide === 'recovery') {
      text(c, 'Forma física', 85, story ? 363 : 264, 109, 830, p.main)
      drawRows(c, p, model, story)
    }
    if (model.slide === 'cycling') {
      local(c, 234, story ? 344 : 248, story ? 1.13 : 0.85, () => sportIcon(c, p, 'cycling'))
      text(
        c,
        'CICLISMO',
        story ? 417 : 383,
        story ? 365 : 266,
        38,
        800,
        p.high,
        'left',
        308,
        0.045,
      )
      drawRows(c, p, model, story)
    }
  }
  banner(c, p, h, story, model.year)
  c.restore()
}
