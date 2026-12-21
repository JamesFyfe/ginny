/**
 * Low-detail height field for the whole map, built from the layout in
 * config/map.ts. Everything here is in world metres; the layout is converted
 * once and cached.
 */
import { roverRoutePlan, type MapLayout, type PlanPoint } from '../config/map.ts'
import { deposits } from '../config/deposits.ts'
import { landingSites, sites, spheruleStains } from '../config/sites.ts'
import { fbm, hash2 } from './noise.ts'

type P = { x: number; z: number }
type Poly = { points: P[]; minX: number; maxX: number; minZ: number; maxZ: number }
type Line = { points: P[]; halfWidth: number; height: number; flat: number; reach: Box }
type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
type Rise = { from: P; dirX: number; dirZ: number; length: number; toLevel: number }
type CanyonStation = { p: P; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }

type Spot = { x: number; z: number; inner: number; outer: number }
type Feat =
  | { k: 'c'; x: number; z: number; radius: number; depth: number; rim: number; seed: number }
  | { k: 'h'; x: number; z: number; rx: number; ry: number; yaw: number; height: number; seed: number }
  | { k: 'w'; x: number; z: number; yaw: number; length: number; half: number; height: number; seed: number }
  | { k: 'p'; x: number; z: number; radius: number; amp: number; seed: number }

type Field = {
  cell: number
  feats: Map<number, Feat[]>
  spots: Map<number, Spot[]>
}

type Compiled = {
  skirt: { p: P; level: number }[]
  regions: {
    name: string
    poly: Poly
    level: number
    feather: number
    rise?: Rise
    rough?: { amplitude: number; wavelength: number }
    scarp?: boolean
  }[]
  mounds: { p: P; rx: number; ry: number; cos: number; sin: number; height: number; flat: number; tint?: string }[]
  mesas: { p: P; radius: number; top: number }[]
  craters: { p: P; radius: number; depth: number; rim: number; pedestal: number; floorRadius: number }[]
  dunes: { p: P; radius: number; height: number }[]
  ridges: Line[]
  troughs: Line[]
  quarry: { p: P; radius: number; floorRadius: number; rim: number; floor: number }
  fracture: { poly: Poly; spacing: number; depth: number; acrossX: number; acrossZ: number }
  canyons: { stations: CanyonStation[]; reach: Box }[]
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
  field: Field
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
      name: region.name,
      poly: compilePoly(region.outline),
      level: region.level,
      feather: region.feather,
      rise: region.rise ? compileRise(region.rise) : undefined,
      rough: region.rough,
      scarp: region.scarp,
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
    field: buildField(layout),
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

/**
 * Height fraction of a canyon wall. Talus, then two cliffs and a bench whose
 * edges wander, so the wall is not one stack of contour lines.
 * `t` is 0 at the floor edge and 1 at the rim.
 */
function wallProfile(t: number, x: number, z: number): number {
  if (t <= 0) return 0
  if (t >= 1.15) return 1 + (t - 1) * 0.4
  const talus = smoothstep(0.02, 0.16, t) * 0.16
  const beds = [0.22, 0.58, 0.84]
  const gains = [0.3, 0.28, 0.26]
  let frac = talus
  for (let i = 0; i < beds.length; i += 1) {
    const shift = fbm(x, z, 120, 2, 940 + i) * 0.1
    const edge = beds[i] + shift
    frac += gains[i] * smoothstep(edge, edge + 0.055, t)
  }
  return frac
}

type CanyonFrame = {
  distance: number
  floor: number
  halfWidth: number
  rimHalfWidth: number
  rim: number
  along: number
}

/** Cross-section at one segment. */
function canyonSection(stations: readonly CanyonStation[], segment: number, t: number) {
  const a = stations[segment]
  const b = stations[segment + 1]
  return {
    floor: lerp(a.floor, b.floor, t),
    halfWidth: lerp(a.halfWidth, b.halfWidth, t),
    rimHalfWidth: lerp(a.rimHalfWidth, b.rimHalfWidth, t),
    rim: lerp(a.rim, b.rim, t),
  }
}

/**
 * Nearest cross-section. Where two segments are about equally near, their
 * sections blend, so a joint does not leave a slit in the floor.
 */
function canyonFrame(x: number, z: number, stations: readonly CanyonStation[]): CanyonFrame {
  const points = stations.map((station) => station.p)
  let best = { distance: Infinity, segment: 0, t: 0 }
  let second = { distance: Infinity, segment: 0, t: 0 }
  for (let i = 1; i < points.length; i += 1) {
    const hit = segmentDistance(x, z, points[i - 1], points[i])
    const rec = { distance: hit.distance, segment: i - 1, t: hit.t }
    if (rec.distance < best.distance) {
      second = best
      best = rec
    } else if (rec.distance < second.distance) second = rec
  }
  const primary = canyonSection(stations, best.segment, best.t)
  let along = 0
  for (let i = 0; i < best.segment; i += 1) {
    along += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z)
  }
  along += best.t * Math.hypot(points[best.segment + 1].x - points[best.segment].x, points[best.segment + 1].z - points[best.segment].z)
  const gap = second.distance - best.distance
  const nearJoint = best.t < 0.15 || best.t > 0.85
  if (!nearJoint || gap > 36 || second.distance === Infinity) return { distance: best.distance, ...primary, along }
  const mix = smoothstep(0, 36, gap)
  const other = canyonSection(stations, second.segment, second.t)
  // The floor stays with the nearest segment. Blending it tips the landings
  // that sit on a joint. The walls still meet.
  return {
    distance: best.distance,
    floor: primary.floor,
    halfWidth: lerp(other.halfWidth, primary.halfWidth, mix),
    rimHalfWidth: lerp(other.rimHalfWidth, primary.rimHalfWidth, mix),
    rim: lerp(other.rim, primary.rim, mix),
    along,
  }
}

/** Canyon surface height at a point: the floor, then walls rising past the rim. */
function canyonSurface(x: number, z: number, stations: readonly CanyonStation[]): number {
  const frame = canyonFrame(x, z, stations)
  const { floor, halfWidth, rimHalfWidth, rim } = frame
  // The floor, including every station, stays put. The walls wander.
  if (frame.distance <= halfWidth * 0.9) return floor
  const n = fbm(x, z, 88, 3, 920)
  const n2 = fbm(x, z, 170, 2, 921)
  const dist = frame.distance + n * 18 + n2 * 12
  let t = (dist - halfWidth) / Math.max(1, rimHalfWidth - halfWidth)
  // A gully every hundred metres or so, running down the face. Close spacing reads as contours.
  const gully = Math.max(0, Math.sin(frame.along / 48 + n * 2)) ** 16
  if (t > 0.14 && t < 0.94) t += gully * 0.2
  let height = floor + (rim - floor) * wallProfile(t, x, z)
  if (t > 0.05 && t < 0.95) {
    const face = Math.sin(Math.PI * Math.min(1, Math.max(0, t)))
    height += fbm(x, z, 70, 2, 923) * Math.min(5, (rim - floor) * 0.028) * face
    height -= gully * Math.min(18, (rim - floor) * 0.1) * face
  }
  return height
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

const FIELD_CELL = 72

function fieldKey(ix: number, iz: number): number {
  return ix * 4096 + iz
}

function coverFeat(feats: Map<number, Feat[]>, feat: Feat, reach: number): void {
  const minX = Math.floor((feat.x - reach) / FIELD_CELL)
  const maxX = Math.floor((feat.x + reach) / FIELD_CELL)
  const minZ = Math.floor((feat.z - reach) / FIELD_CELL)
  const maxZ = Math.floor((feat.z + reach) / FIELD_CELL)
  for (let ix = minX; ix <= maxX; ix += 1) {
    for (let iz = minZ; iz <= maxZ; iz += 1) {
      const key = fieldKey(ix, iz)
      const bucket = feats.get(key)
      if (bucket) bucket.push(feat)
      else feats.set(key, [feat])
    }
  }
}

function coverSpot(spots: Map<number, Spot[]>, spot: Spot): void {
  const minX = Math.floor((spot.x - spot.outer) / FIELD_CELL)
  const maxX = Math.floor((spot.x + spot.outer) / FIELD_CELL)
  const minZ = Math.floor((spot.z - spot.outer) / FIELD_CELL)
  const maxZ = Math.floor((spot.z + spot.outer) / FIELD_CELL)
  for (let ix = minX; ix <= maxX; ix += 1) {
    for (let iz = minZ; iz <= maxZ; iz += 1) {
      const key = fieldKey(ix, iz)
      const bucket = spots.get(key)
      if (bucket) bucket.push(spot)
      else spots.set(key, [spot])
    }
  }
}

/** 0 on a route, landing or measured point; 1 out in the wild. */
function shelterAt(x: number, z: number, field: Field): number {
  const bucket = field.spots.get(fieldKey(Math.floor(x / field.cell), Math.floor(z / field.cell)))
  if (!bucket) return 1
  let keep = 1
  for (const spot of bucket) {
    const d = Math.hypot(x - spot.x, z - spot.z)
    if (d <= spot.inner) return 0
    if (d < spot.outer) keep = Math.min(keep, (d - spot.inner) / (spot.outer - spot.inner))
  }
  return keep
}

function featReach(feat: Feat): number {
  if (feat.k === 'c') return feat.radius * 2.35
  if (feat.k === 'h') return Math.max(feat.rx, feat.ry) * 1.25
  if (feat.k === 'w') return feat.length * 0.5 + feat.half * 2
  return feat.radius
}

/**
 * Scattered craters, hummocks, wrinkle ridges and rocky patches.
 * Nothing is placed on the route, a landing, or a measured height point.
 */
function buildField(layout: MapLayout): Field {
  const feats = new Map<number, Feat[]>()
  const spots = new Map<number, Spot[]>()
  const route = roverRoutePlan.map((point) => toWorld(point))
  const keeps: { x: number; z: number; r: number }[] = []
  const mark = (x: number, z: number, r: number, inner: number, outer: number) => {
    keeps.push({ x, z, r })
    coverSpot(spots, { x, z, inner, outer })
  }

  const routeSamples = resamplePolyline(route, 14)
  for (const p of routeSamples) mark(p.x, p.z, 26, 11, 34)
  for (const ramp of layout.ramps) {
    const points = ramp.points.map((point) => toWorld(point))
    for (const p of resamplePolyline(points, 12)) mark(p.x, p.z, ramp.halfWidth + ramp.feather + 8, ramp.halfWidth, ramp.halfWidth + ramp.feather)
  }
  for (const landing of landingSites) {
    const site = sites[landing.id]
    mark(site.x, site.z, landing.radius + 22, Math.max(landing.radius, 6), Math.max(landing.radius, 6) + 16)
  }
  for (const deposit of deposits) mark(deposit.x, deposit.z, deposit.radius + 18, deposit.radius + 1, deposit.radius + 14)
  for (const stain of spheruleStains) mark(stain.x, stain.z, stain.stainRadius + 14, stain.stainRadius + 1, stain.stainRadius + 10)
  for (const id of ['pedestal-crater', 'chain-1', 'chain-2'] as const) {
    mark(sites[id].x, sites[id].z, 55, 34, 48)
  }
  for (const canyon of layout.canyons) {
    for (const station of canyon.stations) {
      const p = toWorld(station.at)
      mark(p.x, p.z, 24, 16, 28)
    }
  }
  for (const mesa of layout.mesas) {
    const p = toWorld(mesa.at)
    mark(p.x, p.z, mesa.radius * 0.55, 10, 18)
  }
  const quarry = toWorld(layout.quarry.at)
  mark(quarry.x, quarry.z, layout.quarry.floorRadius, 12, 20)
  mark(quarry.x + layout.quarry.radius, quarry.z, 18, 10, 16)
  const volcano = toWorld(layout.volcano.at)
  mark(volcano.x, volcano.z, layout.volcano.ventRadius + 8, 8, 14)
  const southRim = { x: volcano.x, z: volcano.z + layout.volcano.craterRadius }
  mark(southRim.x, southRim.z, 16, 8, 14)
  for (const ledge of layout.volcano.ledges) {
    const p = toWorld(ledge.at)
    mark(p.x, p.z, ledge.radius * 0.55, 8, 16)
  }
  for (const pad of layout.pads) {
    const p = toWorld(pad.at)
    mark(p.x, p.z, pad.radius + 6, pad.radius * 0.7, pad.radius + 4)
  }
  for (const light of layout.skylights) {
    const p = toWorld(light.at)
    mark(p.x, p.z, light.radius + 8, light.radius, light.radius + 6)
  }

  const blocked = (x: number, z: number, reach: number) => {
    if (Math.hypot(x, z) < layout.quietRadius + 70) return true
    if (Math.hypot(x - quarry.x, z - quarry.z) < layout.quarry.radius * 0.82) return true
    if (Math.hypot(x - volcano.x, z - volcano.z) < layout.volcano.craterRadius * 1.25) return true
    for (const canyon of layout.canyons) {
      const stations = canyon.stations.map((station) => toWorld(station.at))
      const hit = polylineDistance(x, z, stations)
      const a = canyon.stations[hit.segment]
      const b = canyon.stations[hit.segment + 1]
      if (hit.distance < lerp(a.halfWidth, b.halfWidth, hit.t) + 12) return true
    }
    for (const keep of keeps) {
      if (Math.hypot(x - keep.x, z - keep.z) < keep.r + reach) return true
    }
    return false
  }

  const accept = (feat: Feat) => {
    if (blocked(feat.x, feat.z, featReach(feat))) return
    if (feat.k === 'w') {
      const c = Math.cos(feat.yaw)
      const s = Math.sin(feat.yaw)
      for (let t = -0.5; t <= 0.5; t += 0.25) {
        if (blocked(feat.x + c * feat.length * t, feat.z + s * feat.length * t, feat.half + 20)) return
      }
    }
    coverFeat(feats, feat, featReach(feat))
  }

  const lowLand = (x: number, z: number) => Math.hypot(x, z) < 1050
  accept({ k: 'c', x: 1680, z: 220, radius: 88, depth: 16, rim: 3.5, seed: 3 })
  accept({ k: 'c', x: 480, z: -2520, radius: 110, depth: 20, rim: 4.5, seed: 4 })
  accept({ k: 'c', x: 2680, z: 360, radius: 64, depth: 11, rim: 2.6, seed: 5 })
  accept({ k: 'h', x: 860, z: -2460, rx: 150, ry: 64, yaw: 0.45, height: 26, seed: 6 })
  accept({ k: 'h', x: 720, z: 40, rx: 64, ry: 30, yaw: 0.15, height: 5, seed: 7 })
  accept({ k: 'w', x: 260, z: -2360, yaw: 0.55, length: 640, half: 26, height: 12, seed: 8 })
  accept({ k: 'w', x: 3480, z: -2280, yaw: -0.35, length: 380, half: 18, height: 8, seed: 9 })

  const { minX, maxX, minZ, maxZ } = layout.bounds
  const step = 250
  for (let gx = minX; gx < maxX; gx += step) {
    for (let gz = minZ; gz < maxZ; gz += step) {
      const ix = Math.floor(gx / step)
      const iz = Math.floor(gz / step)
      const x = gx + hash2(ix, iz, 11) * step
      const z = gz + hash2(ix, iz, 12) * step
      const low = lowLand(x, z)
      const roll = hash2(ix, iz, 13)
      if (roll < 0.58) {
        const u = hash2(ix, iz, 14)
        let radius = u < 0.72 ? 7 + hash2(ix, iz, 15) * 16 : u < 0.93 ? 24 + hash2(ix, iz, 16) * 32 : 58 + hash2(ix, iz, 17) * 48
        if (low) radius = Math.min(radius, 24)
        const depth = radius * (0.15 + 0.05 * hash2(ix, iz, 18))
        accept({
          k: 'c',
          x,
          z,
          radius,
          depth: low ? Math.min(depth, 3.2) : depth,
          rim: (low ? Math.min(depth, 3.2) : depth) * (0.16 + 0.08 * hash2(ix, iz, 19)),
          seed: 20 + ix * 17 + iz,
        })
      }
      if (hash2(ix, iz, 21) < 0.42) {
        const height = low ? 1.6 + hash2(ix, iz, 22) * 2.4 : 4 + hash2(ix, iz, 22) * 16
        const rx = 18 + hash2(ix, iz, 23) * (low ? 28 : 70)
        accept({
          k: 'h',
          x: x + 40,
          z: z - 30,
          rx,
          ry: rx * (0.38 + 0.28 * hash2(ix, iz, 24)),
          yaw: hash2(ix, iz, 25) * Math.PI,
          height,
          seed: 30 + ix * 13 + iz,
        })
      }
      if (!low && hash2(ix, iz, 26) < 0.2) {
        accept({
          k: 'w',
          x,
          z: z + 50,
          yaw: hash2(ix, iz, 27) * Math.PI,
          length: 140 + hash2(ix, iz, 28) * 280,
          half: 10 + hash2(ix, iz, 29) * 16,
          height: 4 + hash2(ix, iz, 30) * 10,
          seed: 40 + ix + iz * 9,
        })
      }
      if (hash2(ix, iz, 31) < 0.28) {
        accept({
          k: 'p',
          x: x - 20,
          z: z + 20,
          radius: 18 + hash2(ix, iz, 32) * (low ? 22 : 55),
          amp: low ? 0.6 + hash2(ix, iz, 33) * 0.5 : 1.1 + hash2(ix, iz, 33) * 1.6,
          seed: 50 + ix * 3 + iz,
        })
      }
    }
  }

  return { cell: FIELD_CELL, feats, spots }
}

function craterShape(r: number, radius: number, depth: number, rim: number, floorRadius: number, angle: number, seed: number): number {
  const warp = 1 + 0.065 * Math.sin(angle * 5 + seed) + 0.03 * Math.sin(angle * 11 + seed * 1.7)
  const t = r / (radius * warp)
  if (t < 1) {
    const floorFrac = radius > 0 ? floorRadius / radius : 0
    const u = floorFrac >= 1 ? 0 : Math.max(0, (t - floorFrac) / (1 - floorFrac))
    const smooth = u * u * (3 - 2 * u)
    // Power above 1 is flat at the centre, then steeper up the wall.
    const shape = floorRadius > 0 ? smooth : u ** 1.55
    let height = -depth + (depth + rim) * shape
    if (radius > 28 && u > 0.22 && u < 0.9) {
      height -= depth * 0.055 * Math.max(0, Math.sin(angle * 7 + seed)) ** 4 * Math.sin(Math.PI * u)
    }
    return height
  }
  if (t > 2.4) return 0
  const fall = Math.exp(-((t - 1) * 2.35))
  const rays = 0.6 + 0.4 * Math.abs(Math.sin(angle * 6 + seed))
  return rim * fall * rays
}

function hummockHeight(x: number, z: number, feat: Extract<Feat, { k: 'h' }>): number {
  const dx = x - feat.x
  const dz = z - feat.z
  const c = Math.cos(feat.yaw)
  const s = Math.sin(feat.yaw)
  const along = dx * c + dz * s
  const across = -dx * s + dz * c
  const ang = Math.atan2(across, along)
  const warp = 1 + 0.12 * Math.sin(ang * 3 + feat.seed) + 0.05 * Math.sin(ang * 8 + feat.seed)
  const t = Math.hypot(along / feat.rx, across / feat.ry) / warp
  if (t >= 1) return 0
  const flank = 0.7 + 0.35 * Math.max(-1, Math.min(1, across / feat.ry))
  const crest = 0.84 + 0.16 * Math.sin(along / feat.rx * 3.1 + feat.seed)
  return feat.height * Math.cos(t * Math.PI * 0.5) ** 1.05 * flank * crest
}

/** Wrinkle ridge: a gentle back and a steep front, like a thrust in basalt. */
function wrinkleHeight(x: number, z: number, feat: Extract<Feat, { k: 'w' }>): number {
  const dx = x - feat.x
  const dz = z - feat.z
  const c = Math.cos(feat.yaw)
  const s = Math.sin(feat.yaw)
  const along = dx * c + dz * s
  const across = -dx * s + dz * c
  const end = 1 - smoothstep(feat.length * 0.32, feat.length * 0.5, Math.abs(along))
  if (end <= 0) return 0
  const side = across / feat.half
  let profile = 0
  if (side >= 0 && side < 1.7) profile = Math.exp(-side * side * 2.4)
  else if (side < 0 && side > -0.42) profile = 1 + side / 0.42
  if (profile <= 0) return 0
  const jag = 0.78 + 0.22 * Math.sin(along * 0.05 + feat.seed)
  return feat.height * profile * end * jag
}

function featureHeight(x: number, z: number, feat: Feat): number {
  if (feat.k === 'h') return hummockHeight(x, z, feat)
  if (feat.k === 'w') return wrinkleHeight(x, z, feat)
  if (feat.k === 'p') {
    const d = Math.hypot(x - feat.x, z - feat.z) / feat.radius
    if (d >= 1) return 0
    const mask = 0.5 * (1 + Math.cos(Math.PI * d))
    return feat.amp * mask * (0.35 + 0.65 * Math.abs(fbm(x, z, 14, 2, feat.seed)))
  }
  const dx = x - feat.x
  const dz = z - feat.z
  const r = Math.hypot(dx, dz)
  if (r > feat.radius * 2.35) return 0
  return craterShape(r, feat.radius, feat.depth, feat.rim, 0, Math.atan2(dz, dx), feat.seed)
}

function fieldHeight(x: number, z: number, field: Field): number {
  const bucket = field.feats.get(fieldKey(Math.floor(x / field.cell), Math.floor(z / field.cell)))
  if (!bucket) return 0
  let height = 0
  for (const feat of bucket) height += featureHeight(x, z, feat)
  return height
}

/** Extra rock scatter where a rocky patch sits. 0–1. */
export function mapRockiness(x: number, z: number, layout: MapLayout): number {
  const field = compileMap(layout).field
  const bucket = field.feats.get(fieldKey(Math.floor(x / field.cell), Math.floor(z / field.cell)))
  if (!bucket) return 0
  let rock = 0
  for (const feat of bucket) {
    if (feat.k !== 'p') continue
    const d = Math.hypot(x - feat.x, z - feat.z) / feat.radius
    if (d < 1) rock = Math.max(rock, 0.5 * (1 + Math.cos(Math.PI * d)))
  }
  return rock
}

/**
 * Plateau edge: talus, a cliff and spurs, instead of one smooth blend.
 * A long `reach` (the sand margin) relaxes it into a slope.
 */
function scarpWeight(x: number, z: number, distance: number, reach: number): number {
  const gentle = reach > 320
  const n = fbm(x, z, 150, 3, 640)
  const n2 = fbm(x, z, 62, 2, 641)
  // The rim wanders. The toe stays north of the scarp-foot road, about 100 m out.
  const wander = n * (gentle ? 16 : 14) + n2 * 6
  const warped = distance - wander * smoothstep(-20, 28, distance)
  if (gentle) return 1 - smoothstep(-reach * 0.22, reach, warped)
  if (warped < -18) return 1
  if (warped > reach) return 0
  // A cliff at the rim, then a short talus apron that dies out before the road.
  const cliff = smoothstep(-6, 34, warped)
  const talus = smoothstep(28, 74, warped)
  return 1 - Math.min(1, cliff * 0.8 + talus * 0.2)
}

/** 1 well inside, 0 beyond the feather outside. `scarp` breaks the border into cliff and talus. */
export function regionWeight(x: number, z: number, poly: Poly, feather: number, scarp = false): number {
  if (x < poly.minX - feather || x > poly.maxX + feather || z < poly.minZ - feather || z > poly.maxZ + feather) {
    return 0
  }
  const distance = polygonDistance(x, z, poly.points)
  if (!scarp) return 1 - smoothstep(-feather, feather, distance)
  return scarpWeight(x, z, distance, feather)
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

/**
 * A contour shelf cut into the volcano flank. Level at the landing point,
 * long along the slope and short down it, with a ragged edge.
 */
function ledgeShelf(
  h: number,
  x: number,
  z: number,
  ledge: { p: P; radius: number; top: number },
  volcano: P,
): number {
  const dx = x - ledge.p.x
  const dz = z - ledge.p.z
  const rx = ledge.p.x - volcano.x
  const rz = ledge.p.z - volcano.z
  const len = Math.hypot(rx, rz) || 1
  const downX = rx / len
  const downZ = rz / len
  const along = -dx * downZ + dz * downX
  const down = dx * downX + dz * downZ
  const wobble = 1 + 0.22 * Math.sin(along * 0.055 + down * 0.04 + ledge.top * 0.01)
  const alongR = ledge.radius * 1.7 * wobble
  const downR = ledge.radius * 0.55
  const t = Math.hypot(along / alongR, down / downR)
  const dist = Math.hypot(dx, dz)
  // A small level patch at the landing, then a ragged contour shelf.
  const core = 1 - smoothstep(6.5, 12, dist)
  if (t > 1.15 && core <= 0) return h
  const weight = Math.max(core, 1 - smoothstep(0.5, 1.05, t))
  const ripple = Math.sin(along * 0.14) * Math.sin(down * 0.11) * 0.45 * smoothstep(8, 14, dist)
  return lerp(h, ledge.top - down * 0.01 + ripple, weight)
}

/** Between the walls below the surrounding rim, where the radio path can be blocked. */
export function inCanyon({ x, y, z }: P & { y: number }, layout: MapLayout): boolean {
  return compileMap(layout).canyons.some(({ stations, reach }) => {
    if (!inBox(x, z, reach)) return false
    const frame = canyonFrame(x, z, stations)
    return frame.distance < frame.rimHalfWidth && y < frame.rim
  })
}

/** True on a canyon floor, inside the flat, so later grain does not move the stations. */
function onCanyonFloor(x: number, z: number, map: Compiled): boolean {
  for (const canyon of map.canyons) {
    if (!inBox(x, z, canyon.reach)) continue
    const hit = polylineDistance(
      x,
      z,
      canyon.stations.map((station) => station.p),
    )
    const half = lerp(canyon.stations[hit.segment].halfWidth, canyon.stations[hit.segment + 1].halfWidth, hit.t)
    if (hit.distance <= half * 0.92) return true
  }
  return false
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
    const w = regionWeight(x, z, region.poly, region.feather + soften, region.scarp)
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
  let silt = 0
  for (const region of map.regions) {
    const w = regionWeight(x, z, region.poly, region.feather, region.scarp)
    if (w <= 0) continue
    if (region.name === 'Silt Flats') silt = Math.max(silt, w)
    h = lerp(h, regionLevel(x, z, region), w)
    // Ridged noise: sharp crests and pits, like a jagged lava flow field.
    if (region.rough) rough += w * region.rough.amplitude * ridged(x, z, region.rough.wavelength, 700)
  }
  // Broad rolls. Quieter on the Silt Flats so the photographed crater rims stay low.
  h += fbm(x, z, map.swell.wavelength, 2, 501) * map.swell.amplitude * (1 - 0.7 * silt) + rough

  // Quarry: bowl from floor to rim, then ejecta falling back to the ground.
  // Before the small features, so the floor dune and the pit sit in the bowl.
  const quarry = map.quarry
  const qr = Math.hypot(x - quarry.p.x, z - quarry.p.z)
  if (qr < quarry.radius * 3) {
    if (qr < quarry.radius) {
      const t = smoothstep(quarry.floorRadius, quarry.radius, qr)
      const wall = t ** 0.62
      const ang = Math.atan2(z - quarry.p.z, x - quarry.p.x)
      // The layout test samples the east rim, where this scallop is zero.
      const scallop = (1 - Math.cos(ang)) * 0.5
      const rimH = quarry.rim + (Math.sin(ang * 5) * 4 + Math.sin(ang * 9) * 1.4) * scallop
      h = quarry.floor + (rimH - quarry.floor) * wall
      if (qr > quarry.floorRadius && t < 0.92) {
        h -= Math.max(0, Math.sin(ang * 8)) ** 6 * 3.5 * (1 - scallop * 0.25)
      }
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
    const radial = Math.hypot(lx / mound.rx, lz / mound.ry)
    if (radial < 1) {
      const flat = mound.flat
      let dome = 1
      if (radial > flat) {
        const t = (radial - flat) / (1 - flat)
        const edge = smoothstep(0.18, 0.55, t)
        const flank = 1 + edge * 0.14 * Math.max(-1, Math.min(1, lz / mound.ry))
        const jag = 1 + edge * 0.08 * Math.sin(Math.atan2(lz, lx) * 4 + mound.rx)
        dome = 0.5 * (1 + Math.cos(Math.PI * Math.min(1, t))) * flank * jag
      }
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
  // Past the rim the cut eases back to the ground over a short, uneven apron,
  // so the plateau beside the canyon is not a long linear ramp.
  for (const canyon of map.canyons) {
    if (!inBox(x, z, canyon.reach)) continue
    const frame = canyonFrame(x, z, canyon.stations)
    const warp = fbm(x, z, 88, 3, 920) * 16 + fbm(x, z, 170, 2, 921) * 10
    const rimDist = frame.rimHalfWidth - warp
    const apron = 26 + 18 * (0.5 + 0.5 * fbm(x, z, 64, 2, 930))
    if (frame.distance > rimDist + apron) continue
    const surface = canyonSurface(x, z, canyon.stations)
    if (surface >= h) continue
    if (frame.distance <= rimDist) h = surface
    else h = lerp(surface, h, smoothstep(rimDist, rimDist + apron, frame.distance))
  }

  for (const mesa of map.mesas) {
    const dx = x - mesa.p.x
    const dz = z - mesa.p.z
    const r = Math.hypot(dx, dz)
    const ang = Math.atan2(dz, dx)
    const ragged = mesa.radius * (0.9 + 0.05 * Math.sin(ang * 2 + 0.7) + 0.035 * Math.sin(ang * 3 + 2.1))
    const w = 1 - smoothstep(ragged * 0.78, ragged, r)
    if (w > 0) h = lerp(h, mesa.top, w)
  }

  for (const crater of map.craters) {
    const dx = x - crater.p.x
    const dz = z - crater.p.z
    const r = Math.hypot(dx, dz)
    const ang = Math.atan2(dz, dx)
    if (crater.pedestal > 0) {
      const edge = crater.radius * (1.75 + 0.2 * Math.sin(ang * 4 + 0.7) + 0.08 * Math.sin(ang * 9))
      h += crater.pedestal * (1 - smoothstep(crater.radius * 1.2, edge, r))
    }
    if (r < crater.radius * 2.4) {
      h += craterShape(r, crater.radius, crater.depth, crater.rim, crater.floorRadius, ang, crater.radius)
    }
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
    if (vr < volcano.craterRadius) {
      const t = vr / volcano.craterRadius
      cone -= volcano.craterDepth * (1 - t * t)
      // Terraces on the inner wall. The south rim (the measured point) and the floor stay put.
      if (t > 0.22 && t < 0.86) {
        const ang = Math.atan2(z - volcano.p.z, x - volcano.p.x)
        const bench = Math.sin(t * Math.PI * 3 + ang * 1.6)
        cone += Math.max(0, bench) ** 5 * 2.6 * (0.5 + 0.5 * Math.sin(ang * 3 + 0.4))
      }
    }
    h = Math.max(h, cone)
  }
  for (const ledge of volcano.ledges) h = ledgeShelf(h, x, z, ledge, volcano.p)
  if (vr < volcano.ventRadius * 1.3) {
    const floor = volcano.top - volcano.craterDepth - volcano.ventDepth
    h = lerp(h, floor, 1 - smoothstep(volcano.ventRadius * 0.8, volcano.ventRadius * 1.3, vr))
  }

  // Scattered craters, hummocks and ridges, then a sheltered grain of rock and rolls.
  // The canyon floors stay as surveyed: grain there would shift the stations and the alcove step.
  if (!onCanyonFloor(x, z, map)) {
    const shelter = shelterAt(x, z, map.field)
    if (shelter > 0) {
      h += fieldHeight(x, z, map.field) * shelter
      const detailAmp = lerp(3.6, 1.05, silt) * shelter
      h += fbm(x, z, 150, 3, 860) * detailAmp
      h += ridged(x, z, 46, 861) * lerp(1.35, 0.28, silt) * shelter
    }
  }

  // Graded tracks sit on top of the carved ground, so a wall cannot eat the Stair.
  for (const ramp of map.ramps) {
    if (!inBox(x, z, ramp.reach)) continue
    const hit = polylineDistance(x, z, ramp.points)
    const w = 1 - smoothstep(ramp.halfWidth, ramp.halfWidth + ramp.feather, hit.distance)
    if (w > 0) h = lerp(h, lerp(ramp.levels[hit.segment], ramp.levels[hit.segment + 1], hit.t), w)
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
