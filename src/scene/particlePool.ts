import { particleTuning } from '../config/particles.ts'

/**
 * Soft billboard puffs for dust and gas: rotor wash, the arm's air jet, rock dust.
 * One instanced sprite draws them all. Anything can call emitParticle; the
 * component steps and draws the pool each frame.
 */
export type Puff = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Seconds. */
  life: number
  /** Diameter at birth, metres. */
  size: number
  /** Diameter at death is size · (1 + grow). */
  grow: number
  r: number
  g: number
  b: number
  /** Peak opacity. */
  alpha: number
  /** How fast the puff's own speed gives way to the wind, 1/s. */
  drag: number
  /** Upward acceleration, m/s². Negative falls. */
  rise: number
  /** A ragged cloud of dust lit by the sun, rather than a plain soft disc. */
  dusty?: boolean
  /** Bright by itself, like a spark: the light on it makes no difference. */
  glows?: boolean
  /** Height as a share of width, seen from the side. 1 when left out. */
  flat?: number
}

const max = particleTuning.maxParticles

export const pool = {
  count: 0,
  px: new Float32Array(max),
  py: new Float32Array(max),
  pz: new Float32Array(max),
  vx: new Float32Array(max),
  vy: new Float32Array(max),
  vz: new Float32Array(max),
  age: new Float32Array(max),
  life: new Float32Array(max),
  size: new Float32Array(max),
  grow: new Float32Array(max),
  alpha: new Float32Array(max),
  drag: new Float32Array(max),
  rise: new Float32Array(max),
  r: new Float32Array(max),
  g: new Float32Array(max),
  b: new Float32Array(max),
  /** 1 for dust, 0 for a plain puff, -1 for one that glows. */
  kind: new Float32Array(max),
  flat: new Float32Array(max),
  /** Picks each puff's own piece of the noise. */
  seed: new Float32Array(max),
}

/** The air the puffs drift in, m/s. FlightWorld writes the current wind here. */
export const particleWind = { x: 0, z: 0 }

export function emitParticle(p: Puff) {
  let i = pool.count
  if (i >= max) {
    // Full: replace the oldest-looking slot, so new effects still show.
    i = Math.floor(Math.random() * max)
  } else {
    pool.count += 1
  }
  pool.px[i] = p.x
  pool.py[i] = p.y
  pool.pz[i] = p.z
  pool.vx[i] = p.vx
  pool.vy[i] = p.vy
  pool.vz[i] = p.vz
  pool.age[i] = 0
  pool.life[i] = Math.max(0.05, p.life)
  pool.size[i] = p.size
  pool.grow[i] = p.grow
  pool.alpha[i] = p.alpha
  pool.drag[i] = p.drag
  pool.rise[i] = p.rise
  pool.r[i] = p.r
  pool.g[i] = p.g
  pool.b[i] = p.b
  pool.kind[i] = p.glows ? -1 : p.dusty ? 1 : 0
  pool.flat[i] = p.flat ?? 1
  pool.seed[i] = Math.random()
}

/** Emit `rate` per second over `dt` on average, keeping the fractional remainder. */
export function emitCount(rate: number, dt: number, carry: { value: number }): number {
  carry.value += Math.max(0, rate) * Math.max(0, dt)
  const whole = Math.floor(carry.value)
  carry.value -= whole
  return whole
}

export function removeParticle(i: number) {
  const last = pool.count - 1
  if (i !== last) {
    for (const key of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'grow', 'alpha', 'drag', 'rise', 'r', 'g', 'b', 'kind', 'flat', 'seed'] as const) {
      pool[key][i] = pool[key][last]
    }
  }
  pool.count = last
}

