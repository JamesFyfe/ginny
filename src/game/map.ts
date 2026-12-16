/**
 * Low-detail height field for the whole map, built from the layout in
 * config/map.ts. Everything here is in world metres; the layout is converted
 * once and cached.
 */
import type { MapLayout, PlanPoint } from '../config/map.ts'
import { fbm } from './noise.ts'

type P = { x: number; z: number }
type Poly = { points: P[]; minX: number; maxX: number; minZ: number; maxZ: number }
type Line = { points: P[]; halfWidth: number; height: number; flat: number; reach: Box }
type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
type Rise = { from: P; dirX: number; dirZ: number; length: number; toLevel: number }
type CanyonStation = { p: P; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }

type Compiled = {
  skirt: { p: P; level: number }[]
  regions: { poly: Poly; level: number; feather: number; rise?: Rise; rough?: { amplitude: number; wavelength: number } }[]
  mounds: { p: P; rx: number; ry: number; cos: number; sin: number; height: number; flat: number; tint?: string }[]
  mesas: { p: P; radius: number; top: number }[]
  craters: { p: P; radius: number; depth: number; rim: number; pedestal: number; floorRadius: number }[]
  dunes: { p: P; radius: number; height: number }[]
  ridges: Line[]
  troughs: Line[]
  quarry: { p: P; radius: number; floorRadius: number; rim: number; floor: number }
  fracture: { poly: Poly; spacing: number; depth: number; acrossX: number; acrossZ: number }
  canyons: { stations: CanyonStation[]; reach: Box }[]
  canyonWall: { t: number; f: number }[]
  ramps: { points: P[]; levels: number[]; halfWidth: number; feather: number; reach: Box }[]
  volcano: {
    p: P
    baseRadius: number
    top: number
    profile: number
    roughness: number
    gullies: number
    craterRadius: number
    craterDepth: number
    ventRadius: number
    ventDepth: number
    ledges: { p: P; radius: number; top: number }[]
  }
  pads: { p: P; radius: number; top: number }[]
  skylights: { p: P; radius: number }[]
  tubeFloor: number
  tube: CompiledTube
  quietRadius: number
  swell: { wavelength: number; amplitude: number }
}

export type CompiledTube = {
  points: P[]
  /** Metres along the centreline at each point. */
  cumulative: number[]
  length: number
  halfWidth: number
  wall: number
  floor: number
  ceiling: number
  chokeLength: number
  reach: Box
}

const cache = new WeakMap<MapLayout, Compiled>()

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Plan points are [east, north] metres; world z points south. */
function toWorld(point: PlanPoint): P {
  return { x: point[0], z: point[1] === 0 ? 0 : -point[1] }
}

function box(points: P[], pad: number): Box {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of points) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z)
    maxZ = Math.max(maxZ, p.z)
  }
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad }
}

function inBox(x: number, z: number, b: Box): boolean {
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ
}

function compilePoly(points: readonly PlanPoint[]): Poly {
  const world = points.map((point) => toWorld(point))
  return { points: world, ...box(world, 0) }
}

function compileLine(line: { points: readonly PlanPoint[]; halfWidth: number; height: number; flat?: number }): Line {
  const points = line.points.map((point) => toWorld(point))
  return { points, halfWidth: line.halfWidth, height: line.height, flat: line.flat ?? 0, reach: box(points, line.halfWidth * 2) }
}

/** Raised-cosine profile across a line: 1 on the flat crest, 0 at the half-width. */
function lineProfile(d: number, line: Line): number {
  if (d >= line.halfWidth) return 0
  if (d <= line.flat) return 1
  return 0.5 * (1 + Math.cos((Math.PI * (d - line.flat)) / (line.halfWidth - line.flat)))
}

function compileTube(tube: MapLayout['tube']): CompiledTube {
  const points = tube.points.map((point) => toWorld(point))
  const cumulative = [0]
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
  }
  return {
    points,
    cumulative,
    length: cumulative[cumulative.length - 1],
    halfWidth: tube.halfWidth,
    wall: tube.wall,
    floor: tube.floor,
    ceiling: tube.ceiling,
    chokeLength: tube.chokeLength,
    reach: box(points, tube.halfWidth + tube.wall + 1),
  }
}

/**
 * Floor of the tube trench at a point, or null outside it. The floor is level
 * except the last `chokeLength` metres, which rise past the ceiling: the choke.
 */
export function tubeFloorAt(x: number, z: number, tube: CompiledTube): { floor: number; distance: number } | null {
  if (!inBox(x, z, tube.reach)) return null
  const hit = polylineDistance(x, z, tube.points)
  if (hit.distance >= tube.halfWidth + tube.wall) return null
  const a = tube.cumulative[hit.segment]
  const b = tube.cumulative[hit.segment + 1]
  const remaining = tube.length - (a + (b - a) * hit.t)
  const rise = 1 - smoothstep(0, tube.chokeLength, remaining)
  return { floor: lerp(tube.floor, tube.ceiling + 3, rise), distance: hit.distance }
}

export function compileMap(layout: MapLayout): Compiled {
  const hit = cache.get(layout)
  if (hit) return hit
  // The fracture grooves run along `along` ([east, north]); `across` is perpendicular, in world x/z.
  const alongWorld = toWorld(layout.fracture.along)
  const across = { x: -alongWorld.z, z: alongWorld.x }
  const acrossLength = Math.hypot(across.x, across.z)
  const compiled: Compiled = {
    skirt: layout.skirt.map((anchor) => ({ p: toWorld(anchor.at), level: anchor.level })),
    regions: layout.regions.map((region) => ({
      poly: compilePoly(region.outline),
      level: region.level,
      feather: region.feather,
      rise: region.rise ? compileRise(region.rise) : undefined,
      rough: region.rough,
    })),
    mounds: layout.mounds.map((mound) => ({
      p: toWorld(mound.at),
      rx: mound.rx,
      ry: mound.ry,
      cos: Math.cos(mound.yaw ?? 0),
      sin: Math.sin(mound.yaw ?? 0),
      height: mound.height,
      flat: mound.flat ?? 0,
      tint: mound.tint,
    })),
    mesas: layout.mesas.map((mesa) => ({ p: toWorld(mesa.at), radius: mesa.radius, top: mesa.top })),
    craters: layout.craters.map((crater) => ({
      p: toWorld(crater.at),
      radius: crater.radius,
      depth: crater.depth,
      rim: crater.rim,
      pedestal: crater.pedestal ?? 0,
      floorRadius: crater.floorRadius ?? 0,
    })),
    dunes: layout.dunes.map((dune) => ({ p: toWorld(dune.at), radius: dune.radius, height: dune.height })),
    ridges: layout.ridges.map((line) => compileLine(line)),
    troughs: layout.troughs.map((line) => compileLine(line)),
    quarry: {
      p: toWorld(layout.quarry.at),
      radius: layout.quarry.radius,
      floorRadius: layout.quarry.floorRadius,
      rim: layout.quarry.rim,
      floor: layout.quarry.floor,
    },
    fracture: {
      poly: compilePoly(layout.fracture.outline),
      spacing: layout.fracture.spacing,
      depth: layout.fracture.depth,
      acrossX: across.x / acrossLength,
      acrossZ: across.z / acrossLength,
    },
    canyons: layout.canyons.map((canyon) => {
      const stations = canyon.stations.map((station) => ({ ...station, p: toWorld(station.at) }))
      const widest = Math.max(...stations.map((station) => station.rimHalfWidth))
      return { stations, reach: box(stations.map((station) => station.p), widest * 1.5) }
    }),
    canyonWall: layout.canyonWall.map(([t, f]) => ({ t, f })),
    ramps: layout.ramps.map((ramp) => {
      const points = ramp.points.map((point) => toWorld(point))
      return {
        points,
        levels: [...ramp.levels],
        halfWidth: ramp.halfWidth,
        feather: ramp.feather,
        reach: box(points, ramp.halfWidth + ramp.feather),
      }
    }),
    volcano: {
      ...layout.volcano,
      p: toWorld(layout.volcano.at),
      ledges: layout.volcano.ledges.map((ledge) => ({ p: toWorld(ledge.at), radius: ledge.radius, top: ledge.top })),
    },
    pads: layout.pads.map((pad) => ({ p: toWorld(pad.at), radius: pad.radius, top: pad.top })),
    skylights: layout.skylights.map((light) => ({ p: toWorld(light.at), radius: light.radius })),
    tubeFloor: layout.tubeFloor,
    tube: compileTube(layout.tube),
    quietRadius: layout.quietRadius,
    swell: layout.swell,
  }
  cache.set(layout, compiled)
  return compiled
}

function compileRise(rise: { from: PlanPoint; to: PlanPoint; toLevel: number }): Rise {
  const from = toWorld(rise.from)
  const to = toWorld(rise.to)
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  return { from, dirX: (to.x - from.x) / length, dirZ: (to.z - from.z) / length, length, toLevel: rise.toLevel }
}

function regionLevel(x: number, z: number, region: { level: number; rise?: Rise }): number {
  const rise = region.rise
  if (!rise) return region.level
  const along = ((x - rise.from.x) * rise.dirX + (z - rise.from.z) * rise.dirZ) / rise.length
  return lerp(region.level, rise.toLevel, Math.min(1, Math.max(0, along)))
}

/** Ridged noise around zero: sharp crests and broad hollows. */
function ridged(x: number, z: number, wavelength: number, seed: number): number {
  return (1 - Math.abs(fbm(x, z, wavelength, 3, seed))) ** 3 - 0.35
}

/** Height fraction of a canyon wall at fraction `t` of the way from the floor edge to the rim. */
function wallProfile(t: number, points: readonly { t: number; f: number }[]): number {
  if (t <= 0) return 0
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    if (t <= b.t) return lerp(a.f, b.f, (t - a.t) / (b.t - a.t))
  }
  // Past the rim the last cliff keeps its slope until it meets the ground around.
  const a = points[points.length - 2]
  const b = points[points.length - 1]
  return b.f + ((t - b.t) * (b.f - a.f)) / (b.t - a.t)
}

/** Canyon surface height at a point: the floor, then walls rising past the rim. */
function canyonSurface(
  x: number,
  z: number,
  stations: readonly CanyonStation[],
  wall: readonly { t: number; f: number }[],
): number {
  const hit = polylineDistance(
    x,
    z,
    stations.map((station) => station.p),
  )
  const a = stations[hit.segment]
  const b = stations[hit.segment + 1]
  const floor = lerp(a.floor, b.floor, hit.t)
  const halfWidth = lerp(a.halfWidth, b.halfWidth, hit.t)
  const rimHalfWidth = lerp(a.rimHalfWidth, b.rimHalfWidth, hit.t)
  const rim = lerp(a.rim, b.rim, hit.t)
  const t = (hit.distance - halfWidth) / Math.max(1, rimHalfWidth - halfWidth)
  return floor + (rim - floor) * wallProfile(t, wall)
}

/** Signed distance to a polygon outline: negative inside. */
export function polygonDistance(x: number, z: number, points: readonly P[]): number {
  let best = Infinity
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[j]
    const b = points[i]
    best = Math.min(best, segmentDistance(x, z, a, b).distance)
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside ? -best : best
}

function segmentDistance(x: number, z: number, a: P, b: P): { distance: number; t: number } {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / lengthSq)) : 0
  return { distance: Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)), t }
}

/** Nearest point on a polyline: distance and the segment index and fraction. */
export function polylineDistance(
  x: number,
  z: number,
  points: readonly P[],
): { distance: number; segment: number; t: number } {
  let best = { distance: Infinity, segment: 0, t: 0 }
  for (let i = 1; i < points.length; i += 1) {
    const hit = segmentDistance(x, z, points[i - 1], points[i])
    if (hit.distance < best.distance) best = { distance: hit.distance, segment: i - 1, t: hit.t }
  }
  return best
}

/** 1 well inside, 0 beyond the feather outside. */
export function regionWeight(x: number, z: number, poly: Poly, feather: number): number {
  if (x < poly.minX - feather || x > poly.maxX + feather || z < poly.minZ - feather || z > poly.maxZ + feather) {
    return 0
  }
  return 1 - smoothstep(-feather, feather, polygonDistance(x, z, poly.points))
}

function skirtLevel(x: number, z: number, map: Compiled): number {
  let sum = 0
  let weights = 0
  for (const anchor of map.skirt) {
    const d2 = (x - anchor.p.x) ** 2 + (z - anchor.p.z) ** 2 + 1
    const w = 1 / d2
    sum += anchor.level * w
    weights += w
  }
  return sum / weights
}

function craterProfile(r: number, radius: number, depth: number, rim: number, floorRadius = 0): number {
  const t = r / radius
  if (t < 1) {
    const u = Math.max(0, (r - floorRadius) / (radius - floorRadius))
    return -depth + (depth + rim) * u * u
  }
  return rim * Math.exp(-((t - 1) * 3.2))
}

/**
 * The ground's broad level only: the skirt and the regions, with no swell and
 * no features. This is the plain sand away from the play area. With no
 * `soften` it is the level mapHeight builds its features on, so the two blend
 * without a step.
 */
export function mapBroadHeight(x: number, z: number, layout: MapLayout, soften = 0): number {
  const map = compileMap(layout)
  const fromPad = Math.hypot(x, z)
  if (fromPad < map.quietRadius) return 0
  let h = skirtLevel(x, z, map)
  for (const region of map.regions) {
    // `soften` widens each border, so a scarp out on the plain sand is a long gentle slope.
    const w = regionWeight(x, z, region.poly, region.feather + soften)
    if (w > 0) h = lerp(h, regionLevel(x, z, region), w)
  }
  return h * smoothstep(map.quietRadius, map.quietRadius + 60, fromPad)
}

/**
 * Height in metres above the Silt Flats datum. Zero near the pad, where the
 * detailed patch in terrain.ts owns the ground.
 */
export function mapHeight(x: number, z: number, layout: MapLayout): number {
  const map = compileMap(layout)
  const fromPad = Math.hypot(x, z)
  if (fromPad < map.quietRadius) return 0

  let h = skirtLevel(x, z, map)
  let rough = 0
  for (const region of map.regions) {
    const w = regionWeight(x, z, region.poly, region.feather)
    if (w <= 0) continue
    h = lerp(h, regionLevel(x, z, region), w)
    // Ridged noise: sharp crests and pits, like a jagged lava flow field.
    if (region.rough) rough += w * region.rough.amplitude * ridged(x, z, region.rough.wavelength, 700)
  }
  h += fbm(x, z, map.swell.wavelength, 3, 501) * map.swell.amplitude + rough

  // Graded tracks: cut and fill to a straight grade.
  for (const ramp of map.ramps) {
    if (!inBox(x, z, ramp.reach)) continue
    const hit = polylineDistance(x, z, ramp.points)
    const w = 1 - smoothstep(ramp.halfWidth, ramp.halfWidth + ramp.feather, hit.distance)
    if (w > 0) h = lerp(h, lerp(ramp.levels[hit.segment], ramp.levels[hit.segment + 1], hit.t), w)
  }

  // Quarry: bowl from floor to rim, then ejecta falling back to the ground.
  // Before the small features, so the floor dune and the pit sit in the bowl.
  const quarry = map.quarry
  const qr = Math.hypot(x - quarry.p.x, z - quarry.p.z)
  if (qr < quarry.radius * 3) {
    if (qr < quarry.radius) {
      const t = smoothstep(quarry.floorRadius, quarry.radius, qr)
      h = quarry.floor + (quarry.rim - quarry.floor) * t ** 1.4 // inside the rim the crater owns the ground
    } else {
      const fall = Math.exp(-((qr / quarry.radius - 1) * 3))
      h = lerp(h, quarry.rim, fall)
    }
  }

  let moundCover = 0
  for (const mound of map.mounds) {
    const dx = x - mound.p.x
    const dz = z - mound.p.z
    const lx = dx * mound.cos + dz * mound.sin
    const lz = -dx * mound.sin + dz * mound.cos
    const t = Math.max(0, (Math.hypot(lx / mound.rx, lz / mound.ry) - mound.flat) / (1 - mound.flat))
    if (t < 1) {
      const dome = 0.5 * (1 + Math.cos(Math.PI * t))
      h += mound.height * dome
      moundCover = Math.max(moundCover, dome)
    }
  }

  // Fracture pavement: parallel grooves across the raised slab, fading up a knoll's sides.
  const fracture = map.fracture
  const fw = regionWeight(x, z, fracture.poly, 10) * (1 - moundCover)
  if (fw > 0) {
    const u = (x * fracture.acrossX + z * fracture.acrossZ) / fracture.spacing
    h -= fracture.depth * Math.abs(Math.sin(Math.PI * u)) ** 6 * fw
  }

  for (const dune of map.dunes) {
    const r = Math.hypot(x - dune.p.x, z - dune.p.z)
    if (r > dune.radius * 1.6) continue
    const body = Math.max(0, 1 - (r / dune.radius) ** 2)
    // The bite is offset downwind (south, +z), which leaves horns pointing south.
    const bite = Math.max(0, 1 - Math.hypot(x - dune.p.x, z - dune.p.z - dune.radius * 0.7) / (dune.radius * 0.85))
    h += dune.height * Math.max(0, body - bite * 1.2)
  }

  for (const ridge of map.ridges) {
    if (!inBox(x, z, ridge.reach)) continue
    h += ridge.height * lineProfile(polylineDistance(x, z, ridge.points).distance, ridge)
  }

  // Canyons: carve the floor and walls out of whatever stands there.
  for (const canyon of map.canyons) {
    if (!inBox(x, z, canyon.reach)) continue
    const surface = canyonSurface(x, z, canyon.stations, map.canyonWall)
    if (surface < h) h = surface
  }

  for (const mesa of map.mesas) {
    const r = Math.hypot(x - mesa.p.x, z - mesa.p.z)
    const w = 1 - smoothstep(mesa.radius * 0.7, mesa.radius, r)
    if (w > 0) h = lerp(h, mesa.top, w)
  }

  for (const crater of map.craters) {
    const r = Math.hypot(x - crater.p.x, z - crater.p.z)
    if (crater.pedestal > 0) {
      h += crater.pedestal * (1 - smoothstep(crater.radius * 1.6, crater.radius * 2, r))
    }
    if (r < crater.radius * 2.2) h += craterProfile(r, crater.radius, crater.depth, crater.rim, crater.floorRadius)
  }

  for (const trough of map.troughs) {
    if (!inBox(x, z, trough.reach)) continue
    h -= trough.height * lineProfile(polylineDistance(x, z, trough.points).distance, trough)
  }

  // Cinder Mons: a concave, broken cone with gullies, landing ledges, a summit crater and its vent.
  const volcano = map.volcano
  const vr = Math.hypot(x - volcano.p.x, z - volcano.p.z)
  if (vr < volcano.baseRadius) {
    const shoulder = volcano.craterRadius * 1.1
    const rise = 1 - Math.min(1, Math.max(0, (vr - shoulder) / (volcano.baseRadius - shoulder)))
    // Zero at the foot and at the crest, so the roughness never moves the rim or the base.
    const bell = Math.sin(Math.PI * rise)
    let cone = lerp(h, volcano.top, rise ** volcano.profile)
    cone += volcano.roughness * bell * (fbm(x, z, 160, 4, 811) + 0.5 * ridged(x, z, 45, 812))
    const angle = Math.atan2(z - volcano.p.z, x - volcano.p.x) + fbm(x, z, 260, 2, 813) * 0.35
    cone -= volcano.roughness * 0.8 * bell * Math.abs(Math.sin((angle * volcano.gullies) / 2)) ** 6
    if (vr < volcano.craterRadius) cone -= volcano.craterDepth * (1 - (vr / volcano.craterRadius) ** 2)
    h = Math.max(h, cone)
  }
  for (const ledge of volcano.ledges) {
    const r = Math.hypot(x - ledge.p.x, z - ledge.p.z)
    const w = 1 - smoothstep(ledge.radius * 0.7, ledge.radius, r)
    if (w > 0) h = lerp(h, ledge.top, w)
  }
  if (vr < volcano.ventRadius * 1.3) {
    const floor = volcano.top - volcano.craterDepth - volcano.ventDepth
    h = lerp(h, floor, 1 - smoothstep(volcano.ventRadius * 0.8, volcano.ventRadius * 1.3, vr))
  }

  for (const pad of map.pads) {
    const r = Math.hypot(x - pad.p.x, z - pad.p.z)
    const w = 1 - smoothstep(pad.radius * 0.7, pad.radius, r)
    if (w > 0) h = lerp(h, pad.top, w)
  }

  for (const light of map.skylights) {
    const r = Math.hypot(x - light.p.x, z - light.p.z)
    if (r < light.radius) h = lerp(h, map.tubeFloor, 1 - smoothstep(light.radius * 0.75, light.radius, r))
  }

  // Umbra Tube: a trench cut to the tube floor, roofed in game/tube.ts.
  const tube = tubeFloorAt(x, z, map.tube)
  if (tube) {
    const cut = lerp(tube.floor, h, smoothstep(map.tube.halfWidth, map.tube.halfWidth + map.tube.wall, tube.distance))
    h = Math.min(h, cut)
  }

  // Ease in from the detailed patch so its edge meets the map without a step.
  return h * smoothstep(map.quietRadius, map.quietRadius + 60, fromPad)
}

/** World metres along a polyline, resampled every `step` metres. */
export function resamplePolyline(points: readonly P[], step: number): P[] {
  const out: P[] = []
  if (points.length === 0) return out
  out.push(points[0])
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const count = Math.max(1, Math.ceil(length / step))
    for (let k = 1; k <= count; k += 1) {
      const t = k / count
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    }
  }
  return out
}

export function polylineLength(points: readonly P[]): number {
  let length = 0
  for (let i = 1; i < points.length; i += 1) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z)
  }
  return length
}
