import type { Mood } from '../src/config/music.ts'

/** The picture behind each piece: a still landscape, painted once per size. */

export type Look = {
  /** Sky from the top down to the horizon. */
  sky: readonly [string, string]
  /** Page colour, and the nearest land, so the picture runs into the page. */
  ground: string
  /** The melody's lights and the page's highlights. */
  light: string
  /** Ginny's legs and rotors, to show against this sky. */
  line: string
}

export const looks: Record<Mood, Look> = {
  lake: { sky: ['#80523a', '#dba87c'], ground: '#43261a', light: '#ffe9c4', line: '#1b1412' },
  canyon: { sky: ['#6b3526', '#c97a4d'], ground: '#35170f', light: '#ffd3a1', line: '#1b1412' },
  ember: { sky: ['#5e3a46', '#e0956a'], ground: '#40212a', light: '#ffd9c2', line: '#1b1412' },
  tube: { sky: ['#0d0a0c', '#2a1c1a'], ground: '#120c0c', light: '#d8c6b4', line: '#b9aea6' },
  volcano: { sky: ['#43292c', '#b0614a'], ground: '#2b1517', light: '#ffc09a', line: '#1b1412' },
  night: { sky: ['#0e0c11', '#33323f'], ground: '#17131a', light: '#c9dafc', line: '#b9aea6' },
  carried: { sky: ['#0f1518', '#182226'], ground: '#0c1113', light: '#d6f3ee', line: '#b9aea6' },
  city: { sky: ['#1a1120', '#543036'], ground: '#1e1219', light: '#ffd68c', line: '#e0c6b4' },
}

type Ctx = CanvasRenderingContext2D

/** The same numbers every time, so a place always looks like itself. */
function dice(seed: number): () => number {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Fills the land under `top`, which gives a height share for each x share. */
function land(c: Ctx, w: number, h: number, color: string, top: (x: number) => number) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(0, h)
  const steps = Math.ceil(w / 3)
  for (let i = 0; i <= steps; i++) c.lineTo((i / steps) * w, top(i / steps) * h)
  c.lineTo(w, h)
  c.fill()
}

const wave = (x: number, seed: number) => Math.sin(x * 7 + seed) * 0.5 + Math.sin(x * 17 + seed * 2.3) * 0.28 + Math.sin(x * 41 + seed * 4.1) * 0.12 + Math.sin(x * 97 + seed) * 0.05
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function glow(c: Ctx, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}

function stars(c: Ctx, w: number, h: number, count: number, seed: number) {
  const next = dice(seed)
  c.fillStyle = '#e8ecff'
  for (let i = 0; i < count; i++) {
    c.globalAlpha = 0.15 + next() * 0.6
    const size = 0.6 + next() * 1.1
    c.fillRect(next() * w, next() ** 1.3 * h, size, size)
  }
  c.globalAlpha = 1
}

const paint: Record<Mood, (c: Ctx, w: number, h: number) => void> = {
  lake(c, w, h) {
    glow(c, w * 0.78, h * 0.5, h * 0.75, '#fff0d8bb')
    c.fillStyle = '#fffaf0'
    c.beginPath()
    c.arc(w * 0.78, h * 0.5, h * 0.026, 0, 7)
    c.fill()
    land(c, w, h, '#c08a64', (x) => 0.7 - 0.09 * smooth(0.02, 0.1, x) * (1 - smooth(0.3, 0.42, x)) - 0.05 * smooth(0.5, 0.56, x) + wave(x, 1) * 0.008)
    land(c, w, h, '#96603f', (x) => 0.77 - 0.06 * (1 - smooth(0.12, 0.3, x)) + wave(x, 4) * 0.01)
    land(c, w, h, '#6a4029', (x) => 0.85 + wave(x * 0.6, 2) * 0.01)
  },
  canyon(c, w, h) {
    glow(c, w * 0.5, h * 0.62, h * 0.6, '#ffc68f88')
    land(c, w, h, '#a95f3d', (x) => 0.66 + wave(x, 3) * 0.02)
    const wall = (color: string, foot: number, rim: number, seed: number) =>
      land(c, w, h, color, (x) => {
        const side = Math.abs(x - 0.5) * 2 + wave(x, seed) * 0.05
        // Terraces: the walls climb in steps.
        const climb = smooth(foot, 1, side) * 4
        return 0.88 - (Math.floor(climb) + smooth(0.55, 1, climb % 1)) * ((0.88 - rim) / 4)
      })
    wall('#85442b', 0.18, 0.4, 5)
    wall('#5c2b1b', 0.42, 0.34, 8)
  },
  ember(c, w, h) {
    glow(c, w * 0.2, h * 0.66, h * 0.65, '#ffd2a899')
    land(c, w, h, '#b06a5a', (x) => 0.68 - 0.08 * smooth(0.45, 0.75, x) + wave(x, 6) * 0.012)
    // Steam off the springs.
    for (const [x, tall] of [[0.34, 0.3], [0.58, 0.36], [0.83, 0.25]]) for (let i = 0; i < 9; i++) glow(c, w * x + Math.sin(i * 0.8 + x * 9) * i * 2.2, h * (0.8 - (i / 9) * tall), h * (0.02 + i * 0.008), '#fff0e626')
    land(c, w, h, '#7c4245', (x) => 0.79 - 0.05 * smooth(0.25, 0.32, x) - 0.03 * smooth(0.62, 0.68, x) + wave(x, 2) * 0.007)
    for (const [x, wide] of [[0.34, 0.06], [0.58, 0.075], [0.83, 0.05]]) {
      c.fillStyle = '#f0c9a8'
      c.beginPath()
      c.ellipse(w * x, h * 0.835, w * wide, h * 0.016, 0, 0, 7)
      c.fill()
      c.fillStyle = '#5aa09c'
      c.beginPath()
      c.ellipse(w * x, h * 0.836, w * wide * 0.72, h * 0.009, 0, 0, 7)
      c.fill()
    }
  },
  tube(c, w, h) {
    const shaft = c.createLinearGradient(0, 0, 0, h * 0.9)
    shaft.addColorStop(0, '#f1c79a99')
    shaft.addColorStop(1, '#f1c79a08')
    c.fillStyle = shaft
    c.beginPath()
    c.moveTo(w * 0.68, 0)
    c.lineTo(w * 0.77, 0)
    c.lineTo(w * 0.72, h * 0.9)
    c.lineTo(w * 0.5, h * 0.9)
    c.fill()
    const roof = (color: string, drop: number, seed: number) => {
      c.save()
      c.scale(1, -1)
      c.translate(0, -h)
      land(c, w, h, color, (x) => 1 - drop * (0.4 + 1.6 * Math.abs(x - 0.5)) * smooth(0.035, 0.1, Math.abs(x - 0.725)) - wave(x, seed) * 0.012)
      c.restore()
    }
    roof('#1d1413', 0.2, 3)
    land(c, w, h, '#241816', (x) => 0.84 - 0.16 * Math.abs(x - 0.5) ** 1.5 * 2 + wave(x, 7) * 0.012)
    glow(c, w * 0.61, h * 0.89, h * 0.2, '#f1c79a44')
  },
  volcano(c, w, h) {
    glow(c, w * 0.62, h * 0.55, h * 0.7, '#ffb08077')
    const cone = (x: number) => {
      const d = Math.abs(x - 0.62)
      return d < 0.055 ? 0.375 + 0.02 * Math.cos((d / 0.055) * 1.5) : 0.375 + 0.47 * (1 - Math.exp(-(d - 0.055) * 4.2))
    }
    land(c, w, h, '#7d3f38', (x) => cone(x) + wave(x * 2, 3) * 0.006)
    // The side away from the light.
    c.save()
    c.beginPath()
    c.moveTo(w * 0.62, 0)
    c.quadraticCurveTo(w * 0.62, h * 0.6, w * 0.74, h)
    c.lineTo(w, h)
    c.lineTo(w, 0)
    c.clip()
    land(c, w, h, '#64302d', (x) => cone(x) + wave(x * 2, 3) * 0.006)
    c.restore()
    land(c, w, h, '#4a2325', (x) => 0.82 - 0.05 * smooth(0.5, 0.1, x) + wave(x * 1.4, 9) * 0.03)
  },
  night(c, w, h) {
    stars(c, w, h * 0.8, Math.round(w / 3.5), 12)
    glow(c, w * 0.3, h * 0.85, h * 0.6, '#5c74a855')
    c.fillStyle = '#cfc8c4'
    c.beginPath()
    c.ellipse(w * 0.86, h * 0.2, h * 0.02, h * 0.016, 0.5, 0, 7)
    c.fill()
    land(c, w, h, '#2b2730', (x) => 0.76 + wave(x, 5) * 0.03)
    land(c, w, h, '#1f1a22', (x) => 0.85 + wave(x * 0.8, 1) * 0.02)
  },
  carried(c, w, h) {
    const beam = c.createLinearGradient(w * 0.3, 0, w * 0.7, 0)
    beam.addColorStop(0, '#d6f3ee00')
    beam.addColorStop(0.5, '#d6f3ee77')
    beam.addColorStop(1, '#d6f3ee00')
    c.fillStyle = beam
    c.fillRect(w * 0.3, 0, w * 0.4, h)
    glow(c, w * 0.5, h * 0.95, h * 0.6, '#d6f3ee66')
  },
  city(c, w, h) {
    glow(c, w * 0.5, h * 0.8, h * 0.95, '#ffb36a88')
    c.save()
    c.scale(1, -1)
    c.translate(0, -h)
    land(c, w, h, '#130c17', (x) => 1 - 0.05 - 0.5 * Math.abs(x - 0.5) ** 2.2 * 3 - wave(x, 5) * 0.015)
    c.restore()
    for (const [color, low, tall, seed] of [['#6b3c40', 0.8, 0.27, 5], ['#432531', 0.88, 0.24, 11]] as const) {
      const next = dice(seed)
      for (let x = -10; x < w; ) {
        const wide = 14 + next() * 26
        const middle = 1 - Math.abs(x / w - 0.5) * 1.5
        const height = h * tall * (0.25 + 0.75 * next()) * Math.max(0.25, middle)
        const top = h * low - height
        c.fillStyle = color
        c.fillRect(x, top, wide, h - top)
        if (next() > 0.55) c.fillRect(x + wide / 2 - 1, top - 12, 2, 12)
        c.fillStyle = '#ffd68c'
        for (let y = top + 7; y < h * 0.9; y += 8) for (let col = x + 4; col < x + wide - 4; col += 6) {
          if (next() < 0.6) continue
          c.globalAlpha = 0.35 + next() * 0.6
          c.fillRect(col, y, 2.4, 3.4)
        }
        c.globalAlpha = 1
        x += wide + next() * 6
      }
    }
  },
}

/** Paints a mood's landscape at `scale` device pixels per CSS pixel. */
export function paintScene(canvas: HTMLCanvasElement, mood: Mood, w: number, h: number, scale: number) {
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const c = canvas.getContext('2d')
  if (!c) return
  c.scale(scale, scale)
  const { sky, ground } = looks[mood]
  const g = c.createLinearGradient(0, 0, 0, h * 0.8)
  g.addColorStop(0, sky[0])
  g.addColorStop(1, sky[1])
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  paint[mood](c, w, h)
  land(c, w, h, ground, (x) => 0.93 + wave(x * 0.9, 8) * 0.018)
}

/** Ginny from the side, about 46 px across, centred on the body. */
export function paintGinny(c: Ctx, x: number, y: number, tilt: number, turn: number, line: string) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  c.lineCap = 'round'
  c.strokeStyle = line
  c.lineWidth = 1.6
  c.beginPath()
  for (const side of [-1, 1]) {
    c.moveTo(side * 4, 2)
    c.lineTo(side * 12, 15)
    c.moveTo(side * 3, 2)
    c.lineTo(side * 6, 15)
  }
  c.moveTo(0, -5)
  c.lineTo(0, -21)
  c.stroke()
  c.fillStyle = '#d9cdbd'
  c.fillRect(-6, -5, 12, 11)
  c.fillStyle = '#8d7f74'
  c.fillRect(1, -5, 5, 11)
  c.fillStyle = '#1b1412'
  c.fillRect(-4, 1, 3, 3)
  c.fillStyle = '#26344f'
  c.fillRect(-7, -23, 14, 2.4)
  c.strokeStyle = line
  c.lineWidth = 2
  for (const [at, phase] of [[-17, 0], [-11, 1.3]]) {
    const reach = 6 + 17 * Math.abs(Math.cos(turn + phase))
    c.globalAlpha = 0.25
    c.beginPath()
    c.moveTo(-23, at)
    c.lineTo(23, at)
    c.stroke()
    c.globalAlpha = 1
    c.beginPath()
    c.moveTo(-reach, at)
    c.lineTo(reach, at)
    c.stroke()
  }
  c.restore()
}
