/**
 * The shape of the volcano: a broad cone of loose cinder over broken lava, with
 * straight ribs and chutes, old slides, crags under a ragged rim and a crater that opens west, toward the approach.
 * groundColor.ts reads the same shape back through `VolcanoTone`, so dark scree
 * lies in the gullies and dust on the ridges between them.
 */
import { lavaAt, lavaSample, type LavaFlow } from './lava.ts'
import { fbm, hash2 } from './noise.ts'

type P = { x: number; z: number }

export type VolcanoShape = {
  p: P
  baseRadius: number
  spread: number
  top: number
  profile: number
  roughness: number
  gullies: number
  craterRadius: number
  craterDepth: number
  breach: number
  ventRadius: number
  ventDepth: number
  ledges: readonly { p: P; radius: number; top: number }[]
  lava: readonly LavaFlow[]
}

/** What the surface is at a point, for its colour. */
export type VolcanoTone = {
  /** -1 in the bed of a gully, 1 on the crest of a ridge. */
  ridge: number
  /** 0..1 on bare broken rock: the faces of the crags and the crater wall. */
  crag: number
  /** 0..1 inside the crater. */
  bowl: number
  /** 0..1 up the crater wall. */
  wall: number
  /** 0 at the rim, 1 at the foot. */
  down: number
}

export function volcanoTone(): VolcanoTone {
  return { ridge: 0, crag: 0, bowl: 0, wall: 0, down: 1 }
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

const lava = lavaSample()
const stripe = { crest: 0, slope: 0 }

/**
 * Ridges about one cell apart that run square to `(dirX, dirZ)`. Each cell has
 * its own phase and they blend, so ridges fork and die out as erosion leaves
 * them. `wrap` repeats the cells along x, to close a ring. Writes the height, -1..1, and its rate of change along the direction.
 */
function stripes(x: number, z: number, dirX: number, dirZ: number, seed: number, wrap = 0) {
  const cx = Math.floor(x)
  const cz = Math.floor(z)
  let cos = 0
  let sin = 0
  let total = 0
  for (let i = cx - 1; i <= cx + 1; i += 1) {
    for (let j = cz - 1; j <= cz + 1; j += 1) {
      const cell = wrap ? ((i % wrap) + wrap) % wrap : i
      const dx = x - i - 0.2 - 0.6 * hash2(cell, j, seed)
      const dz = z - j - 0.2 - 0.6 * hash2(cell, j, seed + 1)
      const near = 1 - (dx * dx + dz * dz) / 1.44
      if (near <= 0) continue
      const weight = near * near * near
      const phase = (dx * dirX + dz * dirZ) * Math.PI * 2
      cos += Math.cos(phase) * weight
      sin += Math.sin(phase) * weight
      total += weight
    }
  }
  // Where neighbouring cells cancel out, bring the ridge partly back to full height.
  const scale = 1 / Math.max(total * 0.45, Math.hypot(cos, sin), 1e-6)
  stripe.crest = cos * scale
  stripe.slope = -sin * scale * Math.PI * 2
}

/** How far the foot reaches in the direction (east, south): short toward the camp and the ledges. */
export function volcanoFoot(east: number, south: number, v: VolcanoShape): number {
  const north = smoothstep(-0.92, -0.15, east)
  const other = smoothstep(-0.15, 0.55, east)
  return v.baseRadius + v.spread * lerp(north, other, smoothstep(-0.4, 0.4, south))
}

/** Metres from the vent to the smooth line of the rim. It bulges north, and south-east past the landing. */
function rimRadius(east: number, south: number, v: VolcanoShape, free: number): number {
  return v.craterRadius + 66 * (1 - south) + 26 * east * east
    + free * 58 * smoothstep(0, 0.4, east) * smoothstep(0.1, 0.75, south)
}

/** Height of the rim in the direction (east, south) of the vent, a unit vector. */
function rimCrest(east: number, south: number, v: VolcanoShape, free: number): number {
  // Two shoulders stand either side of the breach, with a lower wall between them at the back.
  const shoulders = 40 * smoothstep(-0.5, 0.25, east) - 20 * smoothstep(0.6, 1, east)
  const north = 22 * smoothstep(0.3, 0.95, -south)
  const sag = v.breach * smoothstep(0.28, 0.8, -east)
  const crest = v.top + free * (28 + shoulders + north - sag
    + 24 * fbm(east, south, 0.42, 2, 812))
  // Even at its lowest the rim stands well clear of the crater floor.
  return Math.max(crest, v.top - v.craterDepth + 34 + 8 * fbm(east, south, 0.2, 2, 827))
}

/** The smooth cone at `rise` (0 at the foot, 1 at the rim). */
function cone(rise: number, base: number, crest: number, v: VolcanoShape): number {
  return lerp(base, crest, rise ** v.profile)
}

/** Old slides: metres the ground dropped in each scar and piled up below it. */
function slides(x: number, z: number, down: number, v: VolcanoShape): number {
  if (down < 0.12 || down > 0.92) return 0
  const angle = Math.atan2(z, x) + 0.05 * fbm(x, z, 210, 2, 840)
  const sectors = 11
  const at = (angle / (Math.PI * 2)) * sectors
  let sum = 0
  for (let k = Math.floor(at); k <= Math.floor(at) + 1; k += 1) {
    const cell = ((k % sectors) + sectors) % sectors
    if (hash2(cell, 1, 841) < 0.35) continue
    const head = 0.2 + 0.28 * hash2(cell, 2, 841)
    const length = 0.3 + 0.16 * hash2(cell, 3, 841)
    const side = (at - k - 0.36 * (hash2(cell, 4, 841) - 0.5)) / (0.16 + 0.12 * hash2(cell, 5, 841))
    // The head bows uphill in the middle.
    const t = (down - head - 0.05 * side * side) / length
    if (t <= 0 || t >= 1 || Math.abs(side) >= 1.3) continue
    const wide = 1 - smoothstep(0.55 + 0.25 * t, 1.05 + 0.25 * t, Math.abs(side) + 0.2 * fbm(x, z, 60, 2, 842))
    const scar = smoothstep(0, 0.09, t) * (1 - smoothstep(0.34, 0.6, t))
    const tongue = smoothstep(0.45, 0.68, t) * (1 - smoothstep(0.84, 1, t))
    sum += wide * (tongue * (7 + 4 * fbm(x, z, 45, 3, 843)) - scar * 11)
  }
  return sum * (v.roughness / 15)
}

/** Metres east and south of the vent, `r` from it. `base` is the ground the cone stands on. */
export function volcanoHeight(
  x: number,
  z: number,
  r: number,
  base: number,
  v: VolcanoShape,
  tone?: VolcanoTone,
): number {
  const floor = v.top - v.craterDepth
  if (r <= v.ventRadius) {
    if (tone) Object.assign(tone, { ridge: 0, crag: 0, bowl: 1, wall: 0, down: 0 })
    return floor
  }
  const east = x / r
  const south = z / r
  // The south lip is surveyed: the climb ends there. Everywhere else the rim is broken.
  const free = 1 - smoothstep(0.9, 0.985, south)
  const line = rimRadius(east, south, v, free) + free * 20 * fbm(east, south, 0.4, 2, 811)
  const bite = free * 12 * fbm(east, south, 0.1, 2, 821)
  const rim = line + bite
  const crest = rimCrest(east, south, v, free)
  // Teeth along the very top of the rim. They fade out just below it, on both sides.
  // The low west lip turns up in a narrow berm, so the bowl still has an edge there.
  const berm = free * 9 * smoothstep(0.45, 0.8, -east)
  const teeth = berm + free * 15 * fbm(east, south, 0.09, 3, 820) * (0.6 + 0.4 * smoothstep(-0.95, -0.4, east))

  if (r < rim) {
    const t = r / rim
    // Fluted cliffs under the rim stand on a cone of fallen rock.
    const flute = free * (1 - smoothstep(0.93, 1, t)) * (0.075 * fbm(east, south, 0.13, 3, 822) + 0.03 * fbm(x, z, 24, 2, 823))
    const talus = smoothstep(0.3, 0.9, t + flute * 0.6)
    const cliff = smoothstep(0.74, 0.97, t + flute)
    const up = 0.42 * talus + 0.58 * cliff
    const beds = 5 * Math.sin((floor + up * (crest - floor)) * 0.24 + 4 * fbm(x, z, 70, 2, 824)) * smoothstep(0.02, 0.2, cliff) * (1 - smoothstep(0.85, 1, cliff))
    if (tone) Object.assign(tone, { ridge: flute * 9, crag: cliff, bowl: smoothstep(1, 0.94, t), wall: up, down: 0 })
    return lerp(floor, crest + teeth, up) + (beds + 5 * fbm(x, z, 30, 3, 813) * talus * (1 - cliff)) * free
  }

  // The step down to the landing, and the bites and teeth of the rim, die away below it.
  // Carried on down the cone, each would leave a straight furrow to the foot.
  const below = smoothstep(0, 250, r - rim)
  let edge = lerp(rim, line, below)
  let lip = crest
  if (south > 0.6) {
    const wide = 1 - smoothstep(0.7, 1, south)
    const turn = below * smoothstep(0.6, 0.75, south)
    edge = lerp(edge, rimRadius(east, south, v, wide), turn)
    lip = lerp(crest, rimCrest(east, south, v, wide), turn)
  }
  const down = Math.min(1, Math.max(0, r - edge) / (volcanoFoot(east, south, v) - edge))
  const rise = 1 - down
  let h = cone(rise, base, lip, v) + teeth * (1 - smoothstep(0, 0.07, down))

  // Near a landing shelf the slope is quieter and passes through the shelf's height.
  let quiet = 1
  for (const ledge of v.ledges) {
    const lx = ledge.p.x - v.p.x
    const lz = ledge.p.z - v.p.z
    const d = Math.hypot(x - lx, z - lz)
    const reach = 60 + ledge.radius * 2.4
    if (d >= reach) continue
    const near = 1 - smoothstep(ledge.radius * 0.6, reach, d)
    const away = Math.hypot(lx, lz)
    quiet = Math.min(quiet, 1 - 0.9 * near)
    if (away < v.craterRadius * 1.2) continue
    const le = lx / away
    const ls = lz / away
    const open = 1 - smoothstep(0.7, 1, ls)
    const lr = rimRadius(le, ls, v, open)
    const lc = rimCrest(le, ls, v, open)
    h += (ledge.top - cone(1 - (away - lr) / (volcanoFoot(le, ls, v) - lr), base, lc, v)) * near
  }

  // A flow filled the gullies it ran down and buried the ridges it crossed.
  if (lavaAt(x + v.p.x, z + v.p.z, v.lava, lava)) quiet *= 1 - 0.85 * lava.bed

  // The main ridges run from the rim to the apron and widen as they go. Measure
  // them round the cone, so they stay long and close up where the ring meets.
  const around = (Math.atan2(z, x) / (Math.PI * 2)) * v.gullies + 0.62 * fbm(x, z, 460, 3, 814)
  stripes(around, r / 520, 1, 0, 830, v.gullies)
  const across = (Math.PI * 2 * r) / v.gullies
  const main = v.roughness * Math.min(1, across / 230)
  let relief = main * stripe.crest
  let shade = 0.55 * stripe.crest
  // No water ran here. Finer ribs and chutes of loose cinder lie straight down the fall
  // line, and only bend a little off the sides of the broad ridges.
  const fall = 0.66 - 0.26 * down
  const lean = (main / across) * stripe.slope * 0.22
  let gx = -east * fall - south * lean + 0.14 * fbm(x, z, 300, 2, 815)
  let gz = -south * fall + east * lean + 0.14 * fbm(x, z, 300, 2, 819)
  let width = 105
  // The toes are buried in dust, so only the broad ridges show there.
  let height = v.roughness * 0.3 * (0.6 + 0.4 * smoothstep(0.12, 0.34, down) - 0.45 * smoothstep(0.35, 0.8, down))
  for (let octave = 0; octave < 3; octave += 1) {
    const steep = Math.hypot(gx, gz) || 1
    const dirX = -gz / steep
    const dirZ = gx / steep
    stripes(x / width + octave * 7.3, z / width - octave * 3.1, dirX, dirZ, 834 + octave * 2)
    relief += height * stripe.crest
    shade += stripe.crest * (0.32 - 0.07 * octave)
    const pull = (height / width) * stripe.slope * 0.2
    gx += pull * dirX
    gz += pull * dirZ
    width *= 0.48
    height *= 0.46
  }

  // Ridges start under the rim, are deepest on the open flank and end in blunt toes on the apron.
  const body = smoothstep(0, 0.15, down) * (1 - 0.3 * down) * (1 - smoothstep(0.8, 1, down))
  h += relief * body * (0.85 + 0.6 * fbm(x, z, 480, 2, 816)) * quiet

  // Here and there the loose flank let go: a shallow scar under a curved head, and the
  // slumped cinder in a low tongue below it.
  h += slides(x, z, down, v) * quiet

  // Broken ribs of harder lava stand out high on the cone.
  const high = 1 - smoothstep(0.08, 0.5, down)
  const crag = high * quiet * smoothstep(-0.06, 0.1, fbm(x, z, 150, 3, 817) + 0.14 * high - 0.05)
    * smoothstep(0, 0.04, down)
  let exposed = 0
  if (crag > 0) {
    const step = 30
    const level = (h + 34 * fbm(x, z, 120, 4, 818)) / step
    const shelf = Math.floor(level)
    const part = level - shelf
    // Each bed is exposed along its own short stretches, so the cliffs never line up as terraces.
    const bare = smoothstep(0, 0.16, fbm(x + shelf * 131, z - shelf * 77, 100, 2, 825))
    exposed = crag * bare * smoothstep(0.35, 0.6, part) * (1 - smoothstep(0.88, 1, part))
    h += (smoothstep(0.5, 0.86, part) - part) * step * crag * bare * (1 + 0.4 * hash2(shelf, 3, 826))
  }
  h += (4.5 * fbm(x, z, 36, 3, 813)) * smoothstep(0, 0.06, down) * (1 - smoothstep(0.8, 1, down)) * quiet

  if (tone) Object.assign(tone, { ridge: shade, crag: exposed, bowl: 0, wall: 0, down })
  return Math.max(base, h)
}
