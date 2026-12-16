import { CanvasTexture, LinearFilter } from 'three'

/**
 * Dust on Ginny's solar panel, drawn once per level as a greyscale mask (the
 * green channel is what an alphaMap reads). Level 1 is a light speckle, level 4
 * a caked panel with only a few cells showing. Seeded, so the dust looks the same
 * every time and simply thickens from one level to the next.
 */
export type DustLevel = {
  /** Even film over the whole panel, 0..1. */
  film: number
  /** Specks per 10,000 px². */
  specks: number
  /** Soft drifts that build along the edges and in streaks. */
  drifts: number
  /** Extra coverage toward the panel's edges, 0..1. */
  rim: number
}

export const dustLevels: readonly DustLevel[] = [
  { film: 0.06, specks: 12, drifts: 3, rim: 0.1 },
  { film: 0.18, specks: 26, drifts: 8, rim: 0.22 },
  { film: 0.36, specks: 42, drifts: 16, rim: 0.36 },
  { film: 0.62, specks: 64, drifts: 30, rim: 0.5 },
]

const width = 512
const height = 200

function rng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function makeDustTextures(): CanvasTexture[] {
  return dustLevels.map((level) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const v = Math.round(level.film * 255)
    ctx.fillStyle = `rgb(${v},${v},${v})`
    ctx.fillRect(0, 0, width, height)

    // Edges and corners hold more dust than the middle of the cells.
    const rim = ctx.createRadialGradient(width / 2, height / 2, height * 0.35, width / 2, height / 2, width * 0.62)
    rim.addColorStop(0, 'rgba(255,255,255,0)')
    rim.addColorStop(1, `rgba(255,255,255,${level.rim})`)
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, width, height)

    // Same seed for every level: heavier levels keep the lighter ones' marks and add to them.
    const random = rng(907)
    for (let i = 0; i < level.drifts; i += 1) {
      const x = random() * width
      const y = random() * height
      const rx = 20 + random() * 90
      const ry = 6 + random() * 22
      const alpha = 0.12 + random() * 0.25
      const drift = ctx.createRadialGradient(x, y, 0, x, y, rx)
      drift.addColorStop(0, `rgba(255,255,255,${alpha})`)
      drift.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.save()
      ctx.translate(x, y)
      // Wind lays drifts out roughly along one direction.
      ctx.rotate(-0.25 + random() * 0.5)
      ctx.scale(1, ry / rx)
      ctx.translate(-x, -y)
      ctx.fillStyle = drift
      ctx.beginPath()
      ctx.arc(x, y, rx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    const specks = Math.round((level.specks * width * height) / 10000)
    for (let i = 0; i < specks; i += 1) {
      const x = random() * width
      const y = random() * height
      const r = 0.5 + random() * random() * 2.6
      const shade = 150 + Math.round(random() * 105)
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.5 + random() * 0.5})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    const texture = new CanvasTexture(canvas)
    texture.minFilter = LinearFilter
    texture.magFilter = LinearFilter
    texture.generateMipmaps = false
    return texture
  })
}
