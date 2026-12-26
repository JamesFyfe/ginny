/**
 * Low-detail height field for the whole map, built from the layout in
 * config/map.ts. Everything here is in world metres; the layout is converted
 * once and cached.
 */
import { plateauGrade, plateauProfile, roverRoutePlan, routeWaypoints, type MapLayout, type PlanPoint, windTuning } from '../config/map.ts'
import { deposits } from '../config/deposits.ts'
import { landingSites, sites, spheruleStains } from '../config/sites.ts'
import { fbm, hash2 } from './noise.ts'
import { compileHill, dipOffset, hillRise, ledges, type Hill } from './hills.ts'
import { compileLava, lavaAt, lavaSample } from './lava.ts'
import { volcanoFoot, volcanoHeight, type VolcanoShape } from './volcano.ts'

type P = { x: number; z: number }
type Poly = { points: P[]; minX: number; maxX: number; minZ: number; maxZ: number }
type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
type Rise = { from: P; dirX: number; dirZ: number; length: number; toLevel: number }
type CanyonStation = { p: P; along: number; across: number; floor: number; halfWidth: number; rimHalfWidth: number; rim: number }

type Spot = { x: number; z: number; inner: number; outer: number }
type Feat =
  | { k: 'c'; x: number; z: number; radius: number; depth: number; rim: number; seed: number }
  | { k: 'h'; x: number; z: number; rx: number; ry: number; yaw: number; height: number; seed: number }
  | { k: 'w'; x: number; z: number; yaw: number; length: number; half: number; height: number; seed: number }
  | { k: 'p'; x: number; z: number; radius: number; amp: number; seed: number }
  | { k: 'r'; x: number; z: number; long: number; deep: number; yaw: number; wave: number; height: number; seed: number }

type Field = {
  cell: number
  feats: Map<number, Feat[]>
  spots: Map<number, Spot[]>
  hills: Map<number, Hill[]>
}

export type Compiled = {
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
  mounds: { p: P; rx: number; ry: number; cos: number; sin: number; height: number; flat: number; rocky?: boolean; tint?: string }[]
  mesas: { p: P; radius: number; top: number; terraced?: boolean; eastRadius?: number }[]
  craters: { p: P; radius: number; depth: number; rim: number; pedestal: number; floorRadius: number }[]
  dunes: { p: P; radius: number; height: number }[]
  quarry: { p: P; radius: number; floorRadius: number; rim: number; floor: number }
  fracture: { poly: Poly; spacing: number; depth: number; acrossX: number; acrossZ: number }
  canyons: { east: boolean; stations: CanyonStation[]; reach: Box }[]
  fans: { p: P; top: number; angle: number; length: number; drop: number; spread: number }[]
  volcano: VolcanoShape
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
  outletDrop: number
  levelZ: number
  /** The main tube, then its side passages. */
  ways: TubeWay[]
  halls: { p: P; radius: number; wider: number; higher: number }[]
  pillars: { p: P; radius: number }[]
  /** Everything above. */
  reach: Box
}

/** One passage: the main tube or a branch. */
export type TubeWay = {
  points: P[]
  cumulative: number[]
  length: number
  halfWidth: number
  height: number
  /** The branch comes back to the main tube at its far end. */
  loops: boolean
  seed: number
  reach: Box
}

const cache = new WeakMap<MapLayout, Compiled>()
const lava = lavaSample()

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

function compileTube(tube: MapLayout['tube'], levelZ: number): CompiledTube {
  const wayOf = (plan: readonly PlanPoint[], halfWidth: number, height: number, seed: number, main?: P[]): TubeWay => {
    const points = plan.map((point) => toWorld(point))
    const cumulative = [0]
    for (let i = 1; i < points.length; i += 1) {
      cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
    }
    const end = points[points.length - 1]
    const wider = Math.max(0, ...tube.halls.map((hall) => hall.wider))
    return {
      points, cumulative, halfWidth, height, seed,
      length: cumulative[cumulative.length - 1],
      loops: main !== undefined && polylineDistance(end.x, end.z, main).distance < 2,
      reach: box(points, halfWidth * 1.4 + wider + tube.wall + 7),
    }
  }
  const main = wayOf(tube.points, tube.halfWidth, tube.ceiling - tube.floor, 0)
  const ways = [main, ...tube.branches.map((branch, k) => wayOf(branch.points, branch.halfWidth, branch.height, 40 + k * 7, main.points))]
  return {
    points: main.points,
    cumulative: main.cumulative,
    length: main.length,
    ways,
    halls: tube.halls.map((hall) => ({ ...hall, p: toWorld(hall.at) })),
    pillars: tube.pillars.map((pillar) => ({ p: toWorld(pillar.at), radius: pillar.radius })),
    halfWidth: tube.halfWidth,
    wall: tube.wall,
    floor: tube.floor,
    ceiling: tube.ceiling,
    chokeLength: tube.chokeLength,
    outletDrop: tube.outletDrop,
    levelZ,
    reach: {
      minX: Math.min(...ways.map((way) => way.reach.minX)),
      maxX: Math.max(...ways.map((way) => way.reach.maxX)),
      minZ: Math.min(...ways.map((way) => way.reach.minZ)),
      maxZ: Math.max(...ways.map((way) => way.reach.maxZ)),
    },
  }
}

/** Where the cliff over the lakeward mouth stands, metres downhill of the lip: ragged, and set back over the opening. */
function mouthFront(dx: number): number {
  return -5 + 5 * fbm(dx + 40, 0, 26, 2, 675) + 1.6 * fbm(dx, 9, 6, 2, 678) + 0.004 * dx * dx
}

/** The lakeward end: a cave mouth in the foot of a low lava cliff, open to the slope below. */
function outletEdge(x: number, z: number, tube: CompiledTube) {
  const lip = tube.points[1]
  const down = z - lip.z
  const dx = x - lip.x
  if (Math.abs(dx) > 80 || down < -65 || down > 130) return Infinity
  const joints = fbm(x, z, 5, 3, 676) * 1.5
  const below = down - mouthFront(dx)
  return Math.max(Math.abs(dx + 0.8) - 10.5 + joints, joints * 0.3 - below * 0.9, below - 3.2 + joints * 0.4)
}

/** Signed metres to sky, shared by the terrain cut, vault and rock scatter. */
export function openingEdge(x: number, z: number, map: Compiled): number {
  let edge = outletEdge(x, z, map.tube)
  for (const { p, radius } of map.skylights) {
    const dx = x - p.x
    const dz = z - p.z
    if (Math.abs(dx) > radius + 60 || Math.abs(dz) > radius + 60) continue
    const r = Math.hypot(dx + 0.24 * dz, dz * 1.12)
    const fracture = fbm(x, z, 5, 4, 671) * 2.8 + fbm(x, z, 1.8, 2, 679) * 0.75
    edge = Math.min(edge, r - radius + fracture)
  }
  return edge
}

/** A shared bevel normal where the plateau turns into the shaft wall. */
export function rimNormal(x: number, z: number, map: Compiled) {
  const nx = openingEdge(x - 1, z, map) - openingEdge(x + 1, z, map)
  const nz = openingEdge(x, z - 1, map) - openingEdge(x, z + 1, map)
  const length = Math.hypot(nx, 0.85, nz)
  return { x: nx / length, y: 0.85 / length, z: nz / length }
}

/** Follow the falling scarp below the first skylight and keep level ground at the ice. */
export function tubeDatum(z: number, tube: CompiledTube) {
  const lip = tube.points[1].z
  return tube.floor - tube.outletDrop * smoothstep(tube.levelZ, lip, z) - 0.054 * Math.max(0, z - lip)
}

export type TubeHit = {
  way: TubeWay
  floor: number
  /** Metres from the centreline, and from it to the wall. */
  distance: number
  width: number
  /** Metres from floor to roof in the middle. */
  height: number
  /** Metres along the passage. */
  along: number
}

/** Every passage at a point, walls included. At a junction there are several, and the space is all of them together. */
export function tubeWaysAt(x: number, z: number, tube: CompiledTube, margin = 0): TubeHit[] {
  if (!inBox(x, z, tube.reach)) return []
  const hits: TubeHit[] = []
  for (const way of tube.ways) {
    if (!inBox(x, z, way.reach)) continue
    const hit = polylineDistance(x, z, way.points)
    let wider = 0
    let higher = 0
    for (const hall of tube.halls) {
      const r = Math.hypot(x - hall.p.x, z - hall.p.z)
      if (r >= hall.radius) continue
      const share = 1 - smoothstep(hall.radius * 0.3, hall.radius, r)
      wider += hall.wider * share
      higher += hall.higher * share
    }
    const main = way === tube.ways[0]
    // Halls belong to the passage they open from, so a branch beside one keeps its own size.
    if (hit.distance >= way.halfWidth * (main ? 1 : 1.4) + wider + tube.wall + 4 + margin) continue
    const a = way.cumulative[hit.segment]
    const along = lerp(a, way.cumulative[hit.segment + 1], hit.t)
    const rise = main ? 1 - smoothstep(0, tube.chokeLength, way.length - along) : 0
    // Long constrictions and wider reaches, with independent broken edges.
    const long = fbm(x, z, 34, 2, 690 + way.seed)
    const broken = fbm(x, z, 7, 3, 693 + way.seed)
    const width = main
      ? Math.max(6.6, Math.min(tube.halfWidth + 3.5, tube.halfWidth + 4.2 * long + 1.1 * broken))
      : way.halfWidth * Math.max(0.66, Math.min(1.4, 1 + 0.55 * long + 0.2 * broken))
    hits.push({
      way,
      along,
      distance: Math.max(0, hit.distance + fbm(x, z, 2.3, 2, 699) * 0.48),
      width: width + wider,
      height: way.height * (1 + 0.42 * fbm(x, z, 52, 2, 705 + way.seed)) + higher,
      floor: tubeDatum(z, tube) + (tube.ceiling - tube.floor + 3) * rise,
    })
  }
  return hits
}

/** The passage a point is deepest inside, or null in solid rock. */
export function tubeFloorAt(x: number, z: number, tube: CompiledTube, margin = 0): TubeHit | null {
  let best: TubeHit | null = null
  for (const hit of tubeWaysAt(x, z, tube, margin)) {
    if (!best || hit.distance - hit.width < best.distance - best.width) best = hit
  }
  return best
}

/** Metres above the floor where a pillar is thinnest. */
export const pillarWaist = 2.6

/** Metres out from the thinnest part of a pillar. */
export function fromPillar(x: number, z: number, { p, radius }: CompiledTube['pillars'][number]): number {
  return Math.hypot(x - p.x, z - p.z) + 0.6 * fbm(x, z, 2.2, 2, 795) - radius
}

/** Metres to the nearest daylight by way of the passages: a side passage gets only what comes round the corner. */
export function tubeToDaylight(x: number, z: number, map: Compiled): number {
  const { tube } = map
  const lip = tube.points[1]
  const direct = (px: number, pz: number) => {
    let distance = Math.hypot(px - lip.x, Math.min(0, pz - lip.z)) - tube.halfWidth
    for (const { p, radius } of map.skylights) distance = Math.min(distance, Math.hypot(px - p.x, pz - p.z) - radius)
    return distance
  }
  const hit = tubeFloorAt(x, z, tube, 3)
  if (!hit || hit.way === tube.ways[0]) return direct(x, z)
  const { points, length, loops } = hit.way
  const end = points[points.length - 1]
  const near = direct(points[0].x, points[0].z) + hit.along
  return loops ? Math.min(near, direct(end.x, end.z) + length - hit.along) : near
}

export function compileMap(layout: MapLayout): Compiled {
  const hit = cache.get(layout)
  if (hit) return hit
  // The fracture joints run along `along` ([east, north]); `across` is perpendicular, in world x/z.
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
      rocky: mound.rocky,
      flat: mound.flat ?? 0,
      tint: mound.tint,
    })),
    mesas: layout.mesas.map((mesa) => ({ ...mesa, p: toWorld(mesa.at) })),
    craters: layout.craters.map((crater) => ({
      p: toWorld(crater.at),
      radius: crater.radius,
      depth: crater.depth,
      rim: crater.rim,
      pedestal: crater.pedestal ?? 0,
      floorRadius: crater.floorRadius ?? 0,
    })),
    dunes: layout.dunes.map((dune) => ({ p: toWorld(dune.at), radius: dune.radius, height: dune.height })),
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
      const east = canyon.axis === 'east'
      const stations = canyon.stations.map((station) => ({
        ...station,
        p: toWorld(station.at),
        along: station.at[east ? 0 : 1],
        across: station.at[east ? 1 : 0],
      }))
      const widest = Math.max(...stations.map((station) => station.rimHalfWidth))
      return { east, stations, reach: box(stations.map((station) => station.p), widest * 1.5) }
    }),
    fans: layout.fans.map((fan) => {
      const p = toWorld(fan.head)
      const toe = toWorld(fan.toe)
      return {
        p,
        top: fan.top,
        angle: Math.atan2(toe.z - p.z, toe.x - p.x),
        length: Math.hypot(toe.x - p.x, toe.z - p.z),
        drop: fan.top - fan.floor,
        spread: fan.spread,
      }
    }),
    volcano: {
      ...layout.volcano,
      p: toWorld(layout.volcano.at),
      ledges: layout.volcano.ledges.map((ledge) => ({ p: toWorld(ledge.at), radius: ledge.radius, top: ledge.top })),
      lava: layout.volcano.lava.map((flow) => compileLava(flow.points.map(toWorld), flow.halfWidths, flow.thickness)),
    },
    pads: layout.pads.map((pad) => ({ p: toWorld(pad.at), radius: pad.radius, top: pad.top })),
    skylights: layout.skylights.map((light) => ({ p: toWorld(light.at), radius: light.radius })),
    tubeFloor: layout.tubeFloor,
    tube: compileTube(layout.tube, -layout.skylights[0].at[1]),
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

// Interpolate each bank along a single axis. Nearest-segment projections can
// jump across an entire bend on the inside wall of a wide canyon.
function canyonFrame(x: number, z: number, { stations, east }: Compiled['canyons'][number]) {
  const along = east ? x : -z
  const across = east ? -z : x
  let i = 0
  while (i + 2 < stations.length && along > stations[i + 1].along) i++
  const a = stations[i]
  const b = stations[i + 1]
  const span = b.along - a.along
  const t = Math.min(1, Math.max(0, (along - a.along) / span))
  // Monotone Hermite slopes keep tight bends and narrowing throats from overshooting.
  function curve(key: 'across' | 'halfWidth' | 'rimHalfWidth') {
    const slope = (b[key] - a[key]) / span
    function tangent(p: CanyonStation, q: CanyonStation) {
      const d = (q[key] - p[key]) / (q.along - p.along)
      return d * slope > 0 ? 2 * d * slope / (d + slope) : 0
    }
    const left = i > 0 ? tangent(stations[i - 1], a) : 0
    const right = i + 2 < stations.length ? tangent(b, stations[i + 2]) : 0
    return lerp(a[key], b[key], t * t * (3 - 2 * t)) + span * t * (1 - t) * ((1 - t) * left - t * right)
  }
  const offset = across - curve('across')
  return {
    offset,
    distance: Math.hypot(offset, along - lerp(a.along, b.along, t)),
    halfWidth: curve('halfWidth'),
    rimHalfWidth: curve('rimHalfWidth'),
    floor: lerp(a.floor, b.floor, t),
    rim: lerp(a.rim, b.rim, t),
  }
}

// The Narrows and the dry falls have little room for a debris apron.
// At the outlet it grades away into the lake, keeping the fan open.
function talusExtent(x: number, halfWidth: number) {
  return smoothstep(-180, 90, x) * smoothstep(15, 45, halfWidth) * (1 - smoothstep(1580, 1670, x))
}

function quarryRim(dx: number, dz: number, qr: number, radius: number) {
  // Sample the rim along each bearing. The outline and height vary
  // independently, with the surveyed eastern crest held in place.
  const scale = radius / Math.max(qr, 1)
  const u = dx * scale, v = dz * scale
  // The east side abuts the hills and the route past the butte.
  const freedom = smoothstep(0, 390, Math.hypot(u - radius, v))
  const offset = freedom * (100 * fbm(u, v, 270, 2, 4409) + 16 * fbm(u, v, 120, 2, 219))
  return { u, v, freedom, offset }
}

/** Metres inward from the local crest, negative on the ejecta. */
export function quarryInset(x: number, z: number, layout: MapLayout): number {
  const { at, radius } = layout.quarry
  const dx = x - at[0], dz = z + at[1]
  const r = Math.hypot(dx, dz)
  return radius + quarryRim(dx, dz, r, radius).offset - r
}

/** Scatter under broken cliffs, sparse in the old river bed. */
export function cliffRubble(x: number, z: number, layout: MapLayout): number {
  const map = compileMap(layout)
  const quarry = map.quarry
  const east = x - quarry.p.x, south = z - quarry.p.z
  if (Math.abs(east) < quarry.radius + 150 && Math.abs(south) < quarry.radius + 150) {
    const r = Math.hypot(east, south)
    const hills = 1 - smoothstep(46, 108, Math.hypot(east + south * 0.38, south))
    let rubble = hills
    if (Math.abs(r - quarry.radius) < 200) {
      const inset = quarry.radius + quarryRim(east, south, r, quarry.radius).offset - r
      rubble = smoothstep(-22, 3, inset) * (1 - smoothstep(34, 84, inset))
    }
    if (rubble > 0) return rubble * smoothstep(-0.48, 0.36, fbm(x, z, 24, 3, 232))
  }
  const lip = map.tube.points[1]
  const dx = x - lip.x, down = z - lip.z
  if (Math.abs(dx) < 46 && down > -12 && down < 44) {
    // Blocks off the cliff lie along its foot and a little way down, leaving the flight path open.
    const side = smoothstep(4.5, 9, Math.abs(dx)) * (1 - smoothstep(26, 46, Math.abs(dx)))
    const below = down - mouthFront(dx)
    return side * smoothstep(0, 3, below) * (1 - smoothstep(9, 40, below))
  }
  const trunk = map.canyons[0]
  if (!trunk || !inBox(x, z, trunk.reach)) return 0
  const { distance, halfWidth, rimHalfWidth } = canyonFrame(x, z, trunk)
  const bank = (distance - halfWidth) / (rimHalfWidth - halfWidth)
  const apron = talusExtent(x, halfWidth) * smoothstep(8, 32, distance) * (1 - smoothstep(0, 0.46, bank))
  // Piles on broken benches and just above the lip, with clear stretches between.
  const ledges = smoothstep(0.25, 0.6, bank) * (1 - smoothstep(1, 1.23, bank))
  return Math.max(apron, ledges * 0.74 * smoothstep(-0.3, 0.48, fbm(x, z, 34, 3, 967)))
}

/** Wind-scoured gravel between pale sand bars along the old trunk channel. */
export function channelGravel(x: number, z: number, height: number, map: Compiled): number {
  const trunk = map.canyons[0]
  if (!trunk || !inBox(x, z, trunk.reach)) return 0
  const { distance, halfWidth, offset, floor } = canyonFrame(x, z, trunk)
  if (distance >= halfWidth || height > floor + 4) return 0
  const bank = 1 - smoothstep(0.72, 1, distance / halfWidth)
  const bend = fbm(x, z * 0.35, 185, 3, 959) * 0.58
  const bar = fbm(x, z * 3, 85, 3, 961)
  const course = Math.abs(offset / halfWidth - bend + 0.15 * bar)
  return bank * (1 - smoothstep(0.06, 0.39, course)) * (0.72 + 0.28 * bar)
}

/** Resistant ledges follow the same dip on both banks and the rock tower.
 * Ease out at the top and bottom to preserve the surveyed surfaces. */
function erodedBeds(x: number, z: number, base: number, top: number, rise: number) {
  const height = lerp(base, top, rise)
  const { from, to } = plateauProfile.rise
  const uplift = (Math.max(from[0], Math.min(to[0], x)) - from[0]) * plateauGrade
  const level = height - uplift + 1.8 * fbm(x, z, 48, 3, 950)
  const phase = level / 12 - Math.floor(level / 12)
  const ledge = smoothstep(0.24, 0.76, phase) - phase
  const strength = smoothstep(0, 12, Math.min(height - base, top - height))
  return height + strength * (4.5 * ledge + 1.5 * fbm(x, z, 6, 3, 951))
}

/** Scree slopes between resistant beds. Erosion pushes the rim back
 * farther than the foot, leaving projecting spurs between drainage cuts. */
function canyonSurface(x: number, z: number, frame: ReturnType<typeof canyonFrame>, ground: number) {
  const { distance, halfWidth, rimHalfWidth, floor } = frame
  const width = rimHalfWidth - halfWidth
  // Small fans of rubble project onto the wide flats. Leave narrow
  // channels clear and keep the foot well inside the matching rim.
  if (distance > rimHalfWidth + width * 0.5 + 16) return ground
  const fan = Math.min(32, width * 0.4, Math.max(0, halfWidth - 24) * 0.32)
  const debris = fan > 0 ? fan * fbm(x, z, 82, 3, 955) : 0
  const foot = halfWidth - debris
  const t = (distance - foot) / (rimHalfWidth - foot)
  if (ground <= floor || t >= 1.5) return ground

  // A concave runout from a gently rounded toe to the base of the cliff.
  // Limit the fill to a share of the available relief on the low banks.
  const extent = talusExtent(x, halfWidth)
  const channel = Math.min(halfWidth * 0.42, 13 + 5 * fbm(x, z, 105, 2, 957))
  const run = Math.max(1, foot - channel)
  const v = Math.min(1, Math.max(0, (distance - channel) / run))
  const scree = extent * Math.min(run * 0.36, (ground - floor) * 0.30)
  const rough = fbm(x, z, 30, 3, 956) * 0.09 + fbm(x, z, 8, 2, 962) * 0.035
  const base = floor + scree * v * (0.53 + 0.47 * v + rough)
  if (t <= 0) return base
  const spur = fbm(x, z, 158, 3, 920)
  const joints = fbm(x, z, 61, 3, 927)
  const ravine = Math.max(0, 1 - Math.abs(spur + joints * 0.32) * 4)
  const retreat = 0.36 * spur + 0.16 * joints + 0.30 * smoothstep(0, 1, ravine)
  // Break up the outline at block scale without moving the channel.
  const blocks = fbm(x, z, 19, 3, 943) + 0.42 * fbm(x, z, 6, 2, 947)
  const u = t / (1 + Math.min(0.49, retreat + 0.052 * blocks))
  if (u >= 1) return ground
  const lower = 0.24 + 0.08 * fbm(x, z, 86, 2, 940)
  const middle = 0.53 + 0.09 * fbm(x, z, 116, 3, 941)
  const cap = 0.84 + 0.07 * fbm(x, z, 74, 2, 942)
  const rise = 0.31 * u + 0.12 * smoothstep(0, 0.32, u)
    + 0.15 * smoothstep(lower, lower + 0.07, u)
    + 0.22 * smoothstep(middle, middle + 0.085, u)
    + 0.2 * smoothstep(cap, cap + 0.065, u)
  return erodedBeds(x, z, base, ground, rise)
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

function coverHill(hills: Map<number, Hill[]>, hill: Hill): void {
  const reach = Math.max(hill.rx, hill.ry)
  for (let ix = Math.floor((hill.x - reach) / FIELD_CELL); ix <= Math.floor((hill.x + reach) / FIELD_CELL); ix += 1) {
    for (let iz = Math.floor((hill.z - reach) / FIELD_CELL); iz <= Math.floor((hill.z + reach) / FIELD_CELL); iz += 1) {
      const key = fieldKey(ix, iz)
      const bucket = hills.get(key)
      if (bucket) bucket.push(hill)
      else hills.set(key, [hill])
    }
  }
}

/** 0 on a landing or measured point; 1 out in the wild. */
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
  if (feat.k === 'w') return feat.length * 0.5 + feat.half * 2 + feat.length * 0.16
  if (feat.k === 'r') return Math.max(feat.long, feat.deep) * 1.25
  return feat.radius
}

/**
 * Scattered craters, hummocks, wrinkle ridges and rocky patches.
 * Nothing is placed on a landing or a measured height point. Percy's route is not
 * one: the ground knows nothing of it, and scripts/plan-route.ts finds a way over it.
 */
function buildField(layout: MapLayout): Field {
  const feats = new Map<number, Feat[]>()
  const spots = new Map<number, Spot[]>()
  const hills = new Map<number, Hill[]>()
  const keeps: { x: number; z: number; r: number }[] = []
  const mark = (x: number, z: number, r: number, inner: number, outer: number) => {
    keeps.push({ x, z, r })
    coverSpot(spots, { x, z, inner, outer })
  }

  for (const landing of landingSites) {
    const site = sites[landing.id]
    mark(site.x, site.z, landing.radius + 22, Math.max(landing.radius, 6), Math.max(landing.radius, 6) + 16)
  }
  for (const deposit of deposits) mark(deposit.x, deposit.z, deposit.radius + 18, deposit.radius + 1, deposit.radius + 14)
  for (const stain of spheruleStains) mark(stain.x, stain.z, stain.stainRadius + 14, stain.stainRadius + 1, stain.stainRadius + 10)
  for (const crater of layout.craters.slice(0, 6)) mark(crater.at[0], -crater.at[1], 55, 34, 48)
  for (const canyon of layout.canyons) {
    for (const station of canyon.stations) {
      const p = toWorld(station.at)
      mark(p.x, p.z, 24, 16, 28)
    }
  }
  for (const mesa of layout.mesas) {
    const p = toWorld(mesa.at)
    mark(p.x, p.z, (mesa.eastRadius ?? mesa.radius) * 0.55, 10, 18)
  }
  const quarry = toWorld(layout.quarry.at)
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
    // A ridge centred outside the bowl can still cut across the upper wall.
    // Allow for the maximum outward displacement of the crest (100 + 16 m).
    if (Math.hypot(x - quarry.x, z - quarry.z) < layout.quarry.radius + 116 + reach) return true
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

  // The placed hills, and the loose rock that lies on each.
  const big = layout.hills.map(compileHill)
  for (const hill of big) {
    coverHill(hills, hill)
    const radius = Math.max(hill.rx, hill.ry)
    coverFeat(feats, { k: 'p', x: hill.x, z: hill.z, radius, amp: 1.2, seed: 827 }, radius)
  }
  const stops = routeWaypoints.map(toWorld)
  /** A small layered hill, if nothing else needs the ground. */
  const knob = (hill: Hill) => {
    const reach = Math.max(hill.rx, hill.ry)
    if (blocked(hill.x, hill.z, reach)) return
    if (big.some((other) => Math.hypot(other.x - hill.x, other.z - hill.z) < reach + Math.max(other.rx, other.ry) * 0.85)) return
    if (stops.some((stop) => Math.hypot(stop.x - hill.x, stop.z - hill.z) < reach + 45)) return
    if (layout.fans.some((fan) => segmentDistance(hill.x, hill.z, toWorld(fan.head), toWorld(fan.toe)).distance < 190 + reach)) return
    // The scarp and the canyon's walls have their own shapes, and the volcano its lava.
    if (hill.x > 2950 || layout.canyons.some((canyon) => {
      const near = polylineDistance(hill.x, hill.z, canyon.stations.map((station) => toWorld(station.at)))
      return near.distance < canyon.stations[near.segment].rimHalfWidth * 1.5 + reach
    })) return
    if (polylineDistance(hill.x, hill.z, layout.tube.points.map(toWorld)).distance < reach + 60) return
    coverHill(hills, hill)
    coverFeat(feats, { k: 'p', x: hill.x, z: hill.z, radius: reach, amp: 0.8, seed: 828 }, reach)
  }

  // Loose landforms that would not be where a rover drives. The route was planned without them.
  const track = roverRoutePlan.map(toWorld)
  const open = (x: number, z: number, reach: number) =>
    !blocked(x, z, reach)
    && polylineDistance(x, z, track).distance > reach + windTuning.offRoute
    && !big.some((hill) => Math.hypot(hill.x - x, hill.z - z) < reach + Math.max(hill.rx, hill.ry))
    && !layout.mesas.some((mesa) => Math.hypot(mesa.at[0] - x, -mesa.at[1] - z) < reach + mesa.radius)
    && !layout.mounds.some((mound) => mound.height > 6 && Math.hypot(mound.at[0] - x, -mound.at[1] - z) < reach * 0.6 + Math.max(mound.rx, mound.ry))
    && !layout.fans.some((fan) => segmentDistance(x, z, toWorld(fan.head), toWorld(fan.toe)).distance < 190 + reach)

  const accept = (feat: Feat) => {
    if (blocked(feat.x, feat.z, featReach(feat))) return
    if (feat.k === 'w') {
      // Long thrust ridges cut straight across the volcanic flows and gullies.
      if (feat.x + feat.length / 2 > 3000) return
      // A debris fan is younger than the ridges, and lies over them.
      if (layout.fans.some((fan) => {
        const head = toWorld(fan.head), toe = toWorld(fan.toe)
        return segmentDistance(feat.x, feat.z, head, toe).distance < Math.hypot(toe.x - head.x, toe.z - head.z) * 0.6
      })) return
      const c = Math.cos(feat.yaw)
      const s = Math.sin(feat.yaw)
      for (let t = -0.5; t <= 0.5; t += 0.25) {
        if (blocked(feat.x + c * feat.length * t, feat.z + s * feat.length * t, feat.half + 20)) return
      }
    }
    coverFeat(feats, feat, featReach(feat))
  }

  // Give each broken spur its own concentration of loose rock.
  for (const mound of layout.mounds) {
    if (!mound.rocky) continue
    const radius = Math.max(mound.rx, mound.ry)
    coverFeat(feats, { k: 'p', ...toWorld(mound.at), radius, amp: 1.6, seed: 827 }, radius)
  }

  const lowLand = (x: number, z: number) => Math.hypot(x, z) < 1050
  accept({ k: 'c', x: 1680, z: 220, radius: 88, depth: 16, rim: 3.5, seed: 3 })
  accept({ k: 'c', x: 480, z: -2520, radius: 110, depth: 20, rim: 4.5, seed: 4 })
  accept({ k: 'c', x: 2680, z: 360, radius: 64, depth: 11, rim: 2.6, seed: 5 })
  accept({ k: 'h', x: 860, z: -2460, rx: 150, ry: 64, yaw: 0.45, height: 26, seed: 6 })
  accept({ k: 'h', x: 720, z: 40, rx: 64, ry: 30, yaw: 0.15, height: 5, seed: 7 })
  accept({ k: 'w', x: 260, z: -2360, yaw: 0.55, length: 640, half: 46, height: 11, seed: 8 })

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
      if (hash2(ix, iz, 21) < 0.55) {
        const height = low ? 1.8 + hash2(ix, iz, 22) * 3.6 : 4 + hash2(ix, iz, 22) * 16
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
      // One or two small layered hills to a cell, often side by side.
      for (let k = 0; k < 2; k += 1) {
        if (hash2(ix, iz, 34 + k) > (low ? 0.5 : 0.42)) continue
        const size = 26 + 46 * hash2(ix, iz, 36 + k) ** 1.6
        knob(compileHill({
          at: [x - 90 + 180 * hash2(ix, iz, 38 + k), -z - 90 + 180 * hash2(ix, iz, 40 + k)],
          rx: size,
          ry: size * (0.5 + 0.3 * hash2(ix, iz, 42 + k)),
          yaw: hash2(ix, iz, 44 + k) * Math.PI,
          height: size * (0.2 + 0.18 * hash2(ix, iz, 46 + k)),
          crag: 0.25 + 0.6 * hash2(ix, iz, 48 + k),
          seed: 900 + ix * 37 + iz * 5 + k,
        }))
      }
      if (!low && hash2(ix, iz, 26) < 0.14) {
        accept({
          k: 'w',
          x,
          z: z + 50,
          yaw: hash2(ix, iz, 27) * Math.PI,
          length: 140 + hash2(ix, iz, 28) * 280,
          half: 28 + hash2(ix, iz, 29) * 26,
          height: 4 + hash2(ix, iz, 30) * 7,
          seed: 40 + ix + iz * 9,
        })
      }
      const { ripples, yardangs } = windTuning
      const pick = (salt: number, [from, to]: readonly [number, number]) => from + (to - from) * hash2(ix, iz, salt)
      for (let k = 0; k < 2; k += 1) {
        if (hash2(ix, iz, 60 + k) > ripples.chance) continue
        const train = {
          k: 'r' as const,
          x: gx + hash2(ix, iz, 62 + k) * step,
          z: gz + hash2(ix, iz, 64 + k) * step,
          long: pick(66 + k, ripples.long),
          deep: pick(68 + k, ripples.deep),
          yaw: (hash2(ix, iz, 70 + k) - 0.5) * 2 * ripples.turn,
          wave: pick(72 + k, ripples.wave),
          height: pick(74 + k, ripples.height),
          seed: 3000 + ix * 41 + iz * 7 + k,
        }
        // Sand gathers on level ground, below the lava.
        if (train.x < windTuning.lavaFrom && open(train.x, train.z, featReach(train))) coverFeat(feats, train, featReach(train))
      }
      if (hash2(ix, iz, 80) < yardangs.chance) {
        const count = Math.round(pick(81, yardangs.count))
        const cx = gx + hash2(ix, iz, 82) * step
        const cz = gz + hash2(ix, iz, 83) * step
        for (let k = 0; k < count; k += 1) {
          const roll = (salt: number) => hash2(ix * 31 + k, iz, salt)
          const half = yardangs.half[0] + (yardangs.half[1] - yardangs.half[0]) * roll(84)
          const long = half * (yardangs.stretch[0] + (yardangs.stretch[1] - yardangs.stretch[0]) * roll(85))
          const x = cx + (k - (count - 1) / 2) * yardangs.apart + (roll(86) - 0.5) * 12
          const z = cz + (roll(87) - 0.5) * 90
          if (!open(x, z, long)) continue
          knob(compileHill({
            at: [x, -z], rx: long, ry: half, yaw: Math.PI / 2 + (roll(88) - 0.5) * 0.16,
            height: half * (0.5 + 0.25 * roll(89)), crag: 0.55 + 0.4 * roll(90), seed: 5000 + ix * 53 + iz * 11 + k,
          }))
        }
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

  return { cell: FIELD_CELL, feats, spots, hills }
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
  // The crest wanders and breaks up, as a thrust does; it never runs as a straight bar.
  const across = -dx * s + dz * c + feat.length * 0.16 * fbm(along, feat.seed * 13, feat.length * 0.45, 2, 734) + feat.half * 0.7 * fbm(x, z, 38, 2, 735)
  const end = 1 - smoothstep(feat.length * 0.2, feat.length * 0.5, Math.abs(along) + feat.length * 0.12 * fbm(x, z, 90, 2, 736))
  if (end <= 0) return 0
  const side = across / feat.half
  let profile = 0
  if (side >= 0 && side < 1.7) profile = Math.exp(-side * side * 2.4)
  else if (side < 0 && side > -0.42) profile = 1 + side / 0.42
  if (profile <= 0) return 0
  const jag = 0.78 + 0.22 * Math.sin(along * 0.05 + feat.seed)
  return feat.height * profile * end * jag
}

/**
 * A train of megaripples: sharp crests across the north wind, metres apart, that wander, fork
 * and die out. Returns the height, and how far up its ridge the point is, 0..1.
 */
function rippleAt(x: number, z: number, feat: Extract<Feat, { k: 'r' }>, out: { height: number; crest: number; cover: number }) {
  out.height = out.crest = out.cover = 0
  const dx = x - feat.x
  const dz = z - feat.z
  const c = Math.cos(feat.yaw)
  const s = Math.sin(feat.yaw)
  const along = dx * c + dz * s
  const across = -dx * s + dz * c
  const r = Math.hypot(along / feat.long, across / feat.deep)
  if (r > 1.25) return out
  const cover = 1 - smoothstep(0.5, 1, r + 0.25 * fbm(x, z, 38, 2, feat.seed))
  if (cover <= 0) return out
  const phase = (across + 1.5 * feat.wave * fbm(along, across * 0.4, 46, 2, feat.seed + 1)) / feat.wave
  const row = Math.floor(phase)
  const at = phase - row
  // Steeper on the lee side, to the south.
  const ridge = at < 0.56 ? at / 0.56 : (1 - at) / 0.44
  const runs = smoothstep(-0.42, 0.08, fbm(along + row * 37.7, row * 11.3, 30, 2, feat.seed + 2))
  out.cover = cover
  out.crest = ridge * runs
  out.height = feat.height * cover * runs * ridge ** 1.55 * (0.65 + 0.6 * hash2(row, feat.seed, 5))
  return out
}

const rippleHere = { height: 0, crest: 0, cover: 0 }

/** The megaripples at a point, for the ground's colour: bright dust on the crests, dark grit between. */
export function rippleShade(x: number, z: number, map: Compiled): { crest: number; cover: number } {
  const { field } = map
  const bucket = field.feats.get(fieldKey(Math.floor(x / field.cell), Math.floor(z / field.cell)))
  let crest = 0
  let cover = 0
  for (const feat of bucket ?? []) {
    if (feat.k !== 'r') continue
    rippleAt(x, z, feat, rippleHere)
    if (rippleHere.cover <= cover) continue
    cover = rippleHere.cover
    crest = rippleHere.crest
  }
  return { crest, cover: cover * shelterAt(x, z, field) }
}

function featureHeight(x: number, z: number, feat: Feat): number {
  if (feat.k === 'r') return rippleAt(x, z, feat, rippleHere).height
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

/** Height of a debris fan's surface. It steepens gently toward its head and runs out in uneven lobes. */
function fanHeight(x: number, z: number, fan: Compiled['fans'][number]): number {
  if (Math.hypot(x - fan.p.x, z - fan.p.z) > fan.length * 1.8) return -Infinity
  // Bend the whole outline, so neither the flanks nor the washes run straight.
  const dx = x - fan.p.x + 62 * fbm(x, z, 210, 3, 731)
  const dz = z - fan.p.z + 62 * fbm(x, z, 210, 3, 732)
  const r = Math.hypot(dx, dz)
  const turn = Math.atan2(dz, dx) - fan.angle
  const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
  // A broad brow at the head instead of a point.
  const t = (Math.hypot(r, 70) - 70) / (fan.length - 60)
  // Slabs and hollows left by the slide, stretched downhill.
  const slump = 5 * fbm(x, z, 150, 3, 733) * smoothstep(0.05, 0.35, t)
  // Metres of arc past the flank. The head has none, so the fan leaves the crest narrow.
  const flank = Math.max(0, off - fan.spread) * r
  return fan.top - fan.drop * t * (1.16 - 0.16 * t) + slump - 0.26 * roundedRamp(flank - 50, 50)
}

/** The higher of two surfaces, with the crease between them filled in. */
function buriedUnder(ground: number, cover: number, blend: number): number {
  const gap = cover - ground
  if (gap <= -blend) return ground
  if (gap >= blend) return cover
  return ground + (gap + blend) ** 2 / (4 * blend)
}

/** The higher eastern table sheds a much wider apron onto the lake bed.
 * Keep the western shoulder compact where the ramp climbs to the canyon entrance. */
function scarpWeight(x: number, z: number, distance: number, reach: number): number {
  const shoulder = smoothstep(0, 720, x)
  const east = smoothstep(530, 1500, x)
  const west = 1 - smoothstep(-390, 40, x)
  const toe = reach * (0.16 + 0.35 * shoulder + 0.39 * east + 0.24 * west)
  const crest = 64 + 172 * shoulder + 60 * west
  if (distance <= -crest) return 1
  if (distance >= toe) return 0
  const u = (distance + crest) / (toe + crest)
  const folds = fbm(x, z, 310, 3, 640) + 0.32 * fbm(x, z, 105, 2, 641)
  return 1 - smoothstep(0, 1, u + 0.32 * folds * u * (1 - u))
}

/** 1 well inside, 0 beyond the feather outside. `scarp` spreads the plateau rise across the shore. */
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
  return compileMap(layout).canyons.some((canyon) => {
    if (!inBox(x, z, canyon.reach)) return false
    const frame = canyonFrame(x, z, canyon)
    return frame.distance < frame.rimHalfWidth && y < frame.rim
  })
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
  // The eastern plateau and apron already have long slopes. Widening them
  // again in the sand fade would lift the ground into a ring around the foot.
  soften *= 1 - smoothstep(2250, 3050, x)
  let h = skirtLevel(x, z, map)
  for (const region of map.regions) {
    // `soften` widens each border, so a scarp out on the plain sand is a long gentle slope.
    const w = regionWeight(x, z, region.poly, region.feather + soften, region.scarp)
    if (w > 0) h = lerp(h, regionLevel(x, z, region), w)
  }
  return h * smoothstep(map.quietRadius, map.quietRadius + 60, fromPad)
}

/** Wind strips the softer beds back from a resistant lip. The disturbance
 * dies out on the landing patch and at the buried foot of the slope. */
export function erodedHill(x: number, z: number, radial: number, flat: number, width: number, seed: number): number {
  // Leave a shallow crown on surveyed tops, with a few centimetres of
  // weathering across the landing zone and larger ribs around its edge.
  const crown = flat > 0 && radial < flat + 0.17
    ? (1 - smoothstep(flat, flat + 0.17, radial)) *
      (0.012 * fbm(x, z, 12, 2, seed + 11) + 0.038 * smoothstep(flat * 0.74, flat + 0.09, radial) * fbm(x, z, 6, 2, seed + 16))
    : 0
  if (radial <= flat) return 1 + crown
  const t = (radial - flat) / (1 - flat)
  const broken = fbm(x, z, width * 0.55, 3, seed)
  const chips = fbm(x, z, 4, 2, seed + 5)
  const edge = smoothstep(0, 0.32, t) * (1 - smoothstep(0.58, 1, t))
  const warped = t + edge * (broken * 0.13 + chips * 0.021)
  const lip = smoothstep(0.21, 0.53, warped + 0.08 * broken)
  return 1 + crown - 0.86 * smoothstep(0, 1, warped) - 0.14 * lip + edge * chips * 0.029
}

/** Intersecting joints divide a continuous tilted bed into uneven shelves.
 * The second joint set dies out where windblown sand fills the cracks. */
function pavement(x: number, z: number, f: Compiled['fracture']): number {
  const u = x * f.acrossX + z * f.acrossZ
  const v = z * f.acrossX - x * f.acrossZ
  // A pair of non-periodic joint networks cuts through broad slabs.
  // Sand fills sections of the joints without forming parallel ridges.
  const chip = fbm(x, z, 4, 2, 949)
  const bed = fbm(u, v, f.spacing * 1.8, 3, 912)
  const joint = fbm(u, v * 0.74, f.spacing, 3, 916) + chip * 0.14
  const cross = fbm(u + v * 0.38, v, f.spacing * 1.36, 3, 923)
  const crack = 1 - smoothstep(0, 0.17, Math.min(Math.abs(joint), Math.abs(cross) * 1.45))
  const sand = smoothstep(-0.48, 0.42, fbm(x, z, 22, 3, 943))
  return f.depth * (0.44 + bed * 0.93 + chip * 0.25
    + (1 - sand * 0.8) * (0.43 * smoothstep(-0.1, 0.1, joint) - 0.78 * crack))
}

/** Interlocking cliff faces share a talus apron. The cap retreats farther
 * on the south end, leaving a lower, split promontory above the pavement. */
function forkButte(x: number, z: number, u: number, v: number): number {
  const joint = fbm(x, z, 32, 4, 861)
  const cracks = fbm(x, z, 9, 3, 865)
  const block = Math.max(Math.abs(u + 0.14 * v), Math.abs(v - 0.07 * u),
    Math.abs(0.83 * u + 0.6 * v), Math.abs(0.69 * u - 0.78 * v))
  const wall = block + 0.18 * joint + 0.043 * cracks
  const crest = wall + 0.13 * v + 0.13 * fbm(x, z, 24, 3, 871)
  const apron = 1 - smoothstep(0.18, 1, block + joint * 0.07)
  const beds = 0.34 * apron + 0.19 * (1 - smoothstep(0.54, 0.69, wall))
    + 0.27 * (1 - smoothstep(0.41, 0.49, wall + 0.05 * u))
    + 0.2 * (1 - smoothstep(0.24, 0.32, crest))
  // Detached remnants of the lower beds stand proud of the main wall.
  const spur = Math.min(
    Math.max(Math.abs(u - 0.41) * 1.3, Math.abs(v - 0.42 + 0.38 * u)),
    Math.max(Math.abs(u - 0.21 + 0.14 * v), Math.abs(v + 0.47) * 1.24),
    Math.max(Math.abs(u + 0.41) * 1.25, Math.abs(v - 0.33) * 0.85),
  ) + joint * 0.12 + cracks * 0.044
  const toe = (0.22 * (1 - smoothstep(0.15, 0.43, spur))
    + 0.21 * (1 - smoothstep(0.11, 0.18, spur))
    + 0.14 * (1 - smoothstep(0.055, 0.095, spur + 0.05 * joint))) * (1 - 0.48 * v)
  return (Math.max(beds, toe) + smoothstep(0, 0.13, block) * apron * (0.085 * joint + 0.042 * cracks - 0.1 * v)) *
    (1 - smoothstep(0.89, 1.18, Math.hypot(u * 0.79, v)))
}

/** Rocky mounds at least this tall show their beds; lower ones are only broken rock. Metres. */
const layeredFrom = 13

export type HillCover = {
  /** How far the ground here belongs to a layered hill, 0 to 1. */
  cover: number
  /** Metres to take off a height for its level in the beds, between `from` and `to` (dipOffset). */
  dip: number
  from: number
  to: number
}

/** Writes which layered hill, if any, a point lies on. For the colours and the ground's shader. */
export function hillCover(x: number, z: number, map: Compiled, out: HillCover): HillCover {
  out.cover = out.dip = out.from = out.to = 0
  const hills = map.field.hills.get(fieldKey(Math.floor(x / FIELD_CELL), Math.floor(z / FIELD_CELL)))
  if (hills) {
    let rise = 0
    for (const hill of hills) {
      const up = hill.height * hillRise(x, z, hill)
      if (up <= rise) continue
      rise = up
      out.dip = out.from = out.to = 0
      if (hill.dip) {
        out.dip = dipOffset(x, z, (hill.dip.from + hill.dip.to) / 2, hill)
        out.from = hill.dip.from
        out.to = hill.dip.to
      }
    }
    out.cover = smoothstep(0.6, 3.5, rise)
  }
  // The impact cut through the same beds. They show in the cliff under the crater's rim.
  const { p: centre, radius } = map.quarry
  const cx = x - centre.x, cz = z - centre.z
  const r = Math.hypot(cx, cz)
  if (Math.abs(r - radius) < 190) {
    const inset = radius + quarryRim(cx, cz, r, radius).offset - r
    out.cover = Math.max(out.cover, smoothstep(1, 7, inset) * (1 - smoothstep(14, 26, inset)))
  }
  for (const mesa of map.mesas) {
    if (!mesa.eastRadius) continue
    const dx = x - mesa.p.x, dz = z - mesa.p.z
    if (Math.abs(dx) > mesa.eastRadius * 1.5 || Math.abs(dz) > mesa.radius * 1.2) continue
    out.cover = Math.max(out.cover, smoothstep(0.02, 0.1, forkButte(x, z, dx / mesa.eastRadius, dz / mesa.radius)))
  }
  for (const mound of map.mounds) {
    if (!mound.rocky || mound.height < layeredFrom) continue
    const dx = x - mound.p.x, dz = z - mound.p.z
    const reach = Math.max(mound.rx, mound.ry)
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
    const rise = mound.height * rockySpur(x, z, (dx * mound.cos + dz * mound.sin) / mound.rx, (-dx * mound.sin + dz * mound.cos) / mound.ry)
    out.cover = Math.max(out.cover, smoothstep(1, 4, rise))
  }
  // The cliff over the lava tube's mouth shows the flows it is built of.
  const lip = map.tube.points[1]
  const dx = x - lip.x, down = z - lip.z
  if (Math.abs(dx) < 48 && down > -24 && down < 24) {
    out.cover = Math.max(out.cover, (1 - smoothstep(5, 13, Math.abs(down - mouthFront(dx)))) * (1 - smoothstep(26, 46, Math.abs(dx))))
  }
  return out
}

/** Angular blocks above a sloping rubble skirt. Warp the two scarps
 * independently so their edges break up into buttresses and recesses. */
function rockySpur(x: number, z: number, u: number, v: number): number {
  const r = Math.hypot(u, v)
  if (r >= 1) return 0
  const block = Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v) * 0.74, Math.abs(u - v) * 0.83)
  const joints = fbm(x, z, 44, 4, 821)
  const chips = ridged(x, z, 17, 822)
  const shoulder = block + 0.18 * joints + 0.055 * chips
  const cap = shoulder + 0.12 * fbm(x, z, 29, 3, 826) + 0.13 * u
  const relief = 0.5 * (1 - smoothstep(0.12, 1, r))
    + 0.25 * (1 - smoothstep(0.39, 0.55, shoulder))
    + 0.25 * (1 - smoothstep(0.17, 0.29, cap))
  return (relief + 0.09 * joints + 0.065 * chips) * (1 - smoothstep(0.68, 1, r))
}

/** Distance past a bend, easing from zero to unit slope across its width. */
function roundedRamp(d: number, radius: number): number {
  if (d <= -radius) return 0
  if (d >= radius) return d
  return (d + radius) ** 2 / (4 * radius)
}

/** Where the cliff starts, metres inward from the crest, how far it runs before the rubble, and what shaped it. */
function quarryFace(u: number, v: number, rim: number, map: Compiled) {
  const { radius, p } = map.quarry
  // Keep the approach wide at the existing sample sites. Project along
  // each bearing so the wall never fades out halfway down a face.
  const scale = (rim - 2) / radius
  const clear = smoothstep(0.2, 1, shelterAt(p.x + u * scale, p.z + v * scale, map.field))
  const joint = fbm(u, v, 31, 3, 236)
  // Resistant blocks project beyond the softer, recessed stretches.
  const spur = smoothstep(-0.23, 0.31, fbm(u, v, 14, 2, 242))
  const edge = 4.1 + 4 * joint + 2.6 * spur + 9 * (1 - clear)
  const run = 5.1 + 1.5 * fbm(u, v, 25, 2, 237)
  return { clear, joint, edge, run }
}

/** Metres from the cliff's foot to where the fallen rubble has thinned out. */
const talusRun = 47

/** The parts of the big crater's edge, from the top down. */
export const craterParts = ['cliff', 'talus', 'slope'] as const
export type CraterPart = (typeof craterParts)[number]

/**
 * Which part of the big crater's edge (x, z) is on, all the way round: the cliff under
 * the rim, the steep talus (fallen rubble) at its foot, or the gentler lower slope down
 * to the floor. Null on the rim, outside, and on the floor.
 */
export function craterPartAt(x: number, z: number, layout: MapLayout): CraterPart | null {
  const map = compileMap(layout)
  const quarry = map.quarry
  const dx = x - quarry.p.x, dz = z - quarry.p.z
  const r = Math.hypot(dx, dz)
  if (r < 1 || r > quarry.radius * 1.5) return null
  const { u, v, offset } = quarryRim(dx, dz, r, quarry.radius)
  const rim = quarry.radius + offset
  const { edge, run } = quarryFace(u, v, rim, map)
  const down = rim - r - edge
  // The crest rounds over a little before the face proper.
  if (down < -2.35) return null
  if (down < run) return 'cliff'
  if (down < run + talusRun) return 'talus'
  return r > quarryToe(u, v, quarry.floorRadius) ? 'slope' : null
}

/** Radius at which the crater's slope meets its floor. */
function quarryToe(u: number, v: number, floorRadius: number): number {
  return floorRadius + 50 * fbm(u, v, 220, 2, 222)
}

/** A rounded crest, fractured face and continuous rubble slope. Heights
 * here are relative to the rim, before the broad bowl is applied. */
function quarryProfile(x: number, z: number, u: number, v: number, inset: number, rim: number, map: Compiled): number {
  const survey = smoothstep(0, 18, Math.hypot(u - map.quarry.radius, v))
  const { clear, joint, edge, run } = quarryFace(u, v, rim, map)
  const exposure = smoothstep(-0.48, -0.12, fbm(u, v, 67, 3, 241))
  const d = inset - edge
  const grade = lerp(1.12, 2.04, exposure)
  // Integrate changes in slope, rounding both ends of the steep face.
  const shoulder = roundedRamp(d, 2.35)
  const foot = roundedRamp(d - run, 1.95)
  const approach = 0.09 * (inset - shoulder)
  const cliff = grade * (shoulder - foot)
  // The rubble begins directly at the foot and gradually thins out.
  const t = Math.min(1, foot / talusRun)
  const rubble = 12 * t * (2 - t)
  const crown = survey * clear * (1.15 + 1.7 * fbm(u, v, 28, 3, 234))
  let rock = 0
  if (d > -10 && inset < 25) {
    const fractures = fbm(x, z, 9, 3, 865)
    const blocks = ridged(x, z, 6, 238) + 0.7 * fbm(x, z, 16, 3, 240)
    const roughness = smoothstep(-10, 0, d) * (1 - smoothstep(13, 25, inset))
    // Offset the lower ledges independently so cracks do not run as
    // straight grooves down the full height of the face.
    const ledge = smoothstep(-0.12, 0.23, fractures + 0.3 * joint - d * 0.025)
    rock = roughness * (0.8 * fractures + 0.85 * blocks + 1.1 * ledge) * shelterAt(x, z, map.field)
  }
  return crown + approach - cliff - rubble + rock
}

/**
 * Height in metres above the flats datum. Zero near the pad, where the
 * detailed patch in terrain.ts owns the ground.
 */
export function mapHeight(x: number, z: number, layout: MapLayout, surface = false): number {
  const map = compileMap(layout)
  const fromPad = Math.hypot(x, z)
  if (fromPad < map.quietRadius) return 0

  let h = skirtLevel(x, z, map)
  let rough = 0
  let silt = 0
  for (const region of map.regions) {
    const w = regionWeight(x, z, region.poly, region.feather, region.scarp)
    if (w <= 0) continue
    if (region.name === 'Flats') silt = Math.max(silt, w)
    h = lerp(h, regionLevel(x, z, region), w)
    // Ridged noise: sharp crests and pits, like a jagged lava flow field.
    if (region.rough) rough += w * region.rough.amplitude * ridged(x, z, region.rough.wavelength, 700)
  }
  // Broad rolls. Quieter on the flats so the photographed crater rims stay low.
  h += fbm(x, z, map.swell.wavelength, 2, 501) * map.swell.amplitude * (1 - 0.7 * silt) + rough

  const quarry = map.quarry
  const dx = x - quarry.p.x, dz = z - quarry.p.z
  const qr = Math.hypot(dx, dz)
  if (qr < quarry.radius * 3) {
    const { offset, u, v, freedom } = quarryRim(dx, dz, qr, quarry.radius)
    const rim = quarry.radius + offset
    const rimH = quarry.rim + freedom * (12 * fbm(u, v, 213, 2, 220) + 3 * fbm(u, v, 92, 2, 221))
    const inset = rim - qr
    if (qr < rim) {
      const toe = quarryToe(u, v, quarry.floorRadius)
      const t = smoothstep(toe, rim, qr)
      // Broken spurs and fans interrupt long, shallow lower slopes.
      const spurs = fbm(x, z, 125, 3, 223)
      const grade = (rimH - quarry.floor) / (rim - toe)
      const apron = t ** (1.38 + spurs * 0.21 - 0.42 * smoothstep(0.26, 0.35, grade))
      const profile = apron > 0 ? quarryProfile(x, z, u, v, inset, rim, map) : 0
      const wall = lerp(quarry.floor, rimH + profile, apron)
      const erosion = 4 * apron * (1 - apron)
      h = wall
        + erosion * (4.5 * fbm(x, z, 78, 3, 224) - 2.2 * Math.max(0, 1 - Math.abs(spurs) * 3))
      if (qr < quarry.floorRadius + 90) {
        // A low, broken uplift crosses the middle of the basin. Keep its
        // apron clear of the landing and sampling sites around the edges.
        const across = dx + dz * 0.38 + 7 * fbm(x, z, 40, 3, 225)
        const knoll = (east: number, south: number, width: number, length: number) =>
          (1 - smoothstep(0, 1, Math.hypot((across - east) / width, (dz - south) / length))) ** 1.4
        const peaks = 20 * knoll(-32, -32, 76, 86) + 13 * knoll(12, 40, 51, 66)
          + 8 * knoll(-54, 63, 46, 54) + 7 * knoll(47, -17, 50, 41)
        const rolls = 5 * fbm(x, z, 94, 3, 226) + 1.4 * fbm(x, z, 32, 3, 227)
        const blocks = rockySpur(x, z, (across + 32) / 52, (dz + 32) / 63)
          + 0.8 * rockySpur(x, z, (across - 12) / 38, (dz - 40) / 47)
        const broken = fbm(x, z, 17, 3, 228) * 2.4 + ridged(x, z, 8, 229) * 1.2
        h += peaks * 0.83 + 6 * blocks + smoothstep(1, 9, peaks) * broken
          + rolls * (1 - smoothstep(110, 255, qr)) * shelterAt(x, z, map.field)
      }
    } else {
      // Return to the undisturbed ejecta profile away from the crest.
      const d = qr - rim
      const distance = d + offset * smoothstep(0, 220, d)
      const fall = Math.exp(-3 * distance * smoothstep(0, 32, d) / quarry.radius)
      h = lerp(h, lerp(rimH, quarry.rim, smoothstep(0, 105, d)), fall)
    }
    if (inset <= 0 && inset > -25) {
      const approach = rimH + quarryProfile(x, z, u, v, inset, rim, map)
      h = lerp(h, approach, smoothstep(-25, -9, inset))
    }
  }

  let outcrop = 0
  let outcropTop = 0
  let moundCover = 0
  for (const mound of map.mounds) {
    const dx = x - mound.p.x
    const dz = z - mound.p.z
    const reach = Math.max(mound.rx, mound.ry)
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
    const lx = dx * mound.cos + dz * mound.sin
    const lz = -dx * mound.sin + dz * mound.cos
    if (mound.rocky) {
      const rise = mound.height * rockySpur(x, z, lx / mound.rx, lz / mound.ry)
      if (rise > outcrop) {
        outcrop = rise
        outcropTop = mound.height
      }
      continue
    }
    const radial = Math.hypot(lx / mound.rx, lz / mound.ry)
    if (radial < 1) {
      let dome: number
      if (mound.flat > 0) {
        dome = erodedHill(x, z, radial, mound.flat, mound.ry, 901)
      } else {
        const edge = smoothstep(0.18, 0.55, radial)
        const flank = 1 + edge * 0.14 * lz / mound.ry
        const jag = 1 + edge * 0.08 * Math.sin(Math.atan2(lz, lx) * 4 + mound.rx)
        dome = 0.5 * (1 + Math.cos(Math.PI * radial)) * flank * jag
      }
      h += mound.height * dome
      moundCover = Math.max(moundCover, dome)
    }
  }

  if (outcropTop >= layeredFrom) {
    h = ledges(x, z, h + outcrop, Math.min(9, outcropTop / 5), Math.min(outcrop, outcropTop * 1.05 - outcrop))
  } else h += outcrop

  const hills = map.field.hills.get(fieldKey(Math.floor(x / FIELD_CELL), Math.floor(z / FIELD_CELL)))
  if (hills) {
    let rise = 0
    let hill: Hill | undefined
    for (const item of hills) {
      const up = item.height * hillRise(x, z, item)
      if (up > rise) {
        rise = up
        hill = item
      }
    }
    if (hill) {
      const raw = h + rise
      h = ledges(x, z, raw, hill.bed, Math.min(rise, hill.height * 1.02 - rise), dipOffset(x, z, raw, hill))
    }
  }

  // The exposed beds disappear under the neighbouring knoll.
  const fracture = map.fracture
  const fw = regionWeight(x, z, fracture.poly, 17) * (1 - moundCover)
  if (fw > 0) h += fw * pavement(x, z, fracture)

  for (const dune of map.dunes) {
    const r = Math.hypot(x - dune.p.x, z - dune.p.z)
    if (r > dune.radius * 1.6) continue
    const body = Math.max(0, 1 - (r / dune.radius) ** 2)
    // The bite is offset downwind (south, +z), which leaves horns pointing south.
    const bite = Math.max(0, 1 - Math.hypot(x - dune.p.x, z - dune.p.z - dune.radius * 0.7) / (dune.radius * 0.85))
    h += dune.height * Math.max(0, body - bite * 1.2)
  }

  // Before the canyons, so the river's walls cut through a fan like any other ground.
  for (const fan of map.fans) h = buriedUnder(h, fanHeight(x, z, fan), 9)

  // Cut into the actual hillside so neither rim forms a lip across the outlet.
  // The east survey point controls only the incidental surface noise.
  let grain = Math.abs(dz) < 18 ? smoothstep(0, 18, Math.hypot(dx - quarry.radius, dz)) : 1
  for (const canyon of map.canyons) {
    if (!inBox(x, z, canyon.reach)) continue
    const frame = canyonFrame(x, z, canyon)
    h = canyonSurface(x, z, frame, h)
    grain = Math.min(grain, smoothstep(frame.halfWidth, frame.halfWidth + 18, frame.distance))
  }

  for (const mesa of map.mesas) {
    const dx = x - mesa.p.x
    const dz = z - mesa.p.z
    const r = Math.hypot(dx, dz)
    if (r > mesa.radius * 1.2) continue
    if (mesa.eastRadius) {
      if (Math.abs(dx) > mesa.eastRadius * 1.5) continue
      const w = forkButte(x, z, dx / mesa.eastRadius, dz / mesa.radius)
      const raw = lerp(h, mesa.top, Math.max(0, w))
      h = ledges(x, z, raw, 10, Math.min(raw - h, mesa.top - raw))
      continue
    }
    if (mesa.terraced) {
      // Joint planes cut an elongated, tilted fin with a broken shoulder.
      // Keep just the landing patch at the surveyed summit.
      const along = dx * 0.91 + dz * 0.41
      const across = dz * 0.91 - dx * 0.41
      const block = Math.max(Math.abs(along) * 0.92, Math.abs(across) * 1.4,
        Math.abs(along + across * 0.82) * 0.83, Math.abs(across - along * 0.64) * 1.08)
      const fracture = fbm(x, z, 21, 3, 952)
      const cleft = 1 - smoothstep(0, 5, Math.abs(along - 8 + 3 * fracture))
      const u = (block + fracture * 8 + 9 * cleft * smoothstep(7, 19, r)) / mesa.radius
      const shoulder = 0.38 + 0.09 * Math.sin(along * 0.14) + fracture * 0.07
      const cap = mesa.top - smoothstep(6, 21, r) * (11 + across * 0.32 + 7 * fracture)
      const w = 1 - 0.38 * smoothstep(shoulder, shoulder + 0.09, u)
        - 0.31 * smoothstep(0.53, 0.68, u) - 0.31 * smoothstep(0.61, 1, u)
      h = erodedBeds(x, z, h, cap, w * (1 - smoothstep(0.96, 1.2, r / mesa.radius)))
      continue
    }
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

  // The volcano: a concave, broken cone with gullies, landing ledges, a summit crater and its vent.
  const volcano = map.volcano
  const vr = Math.hypot(x - volcano.p.x, z - volcano.p.z)
  const foot = vr < volcano.baseRadius + volcano.spread
    ? volcanoFoot((x - volcano.p.x) / (vr || 1), (z - volcano.p.z) / (vr || 1), volcano) : 0
  if (vr < foot) {
    h = volcanoHeight(x - volcano.p.x, z - volcano.p.z, vr, h, volcano)
    // Preserve the long drainage lines under the scattered field of hummocks.
    const reach = vr / foot
    grain *= smoothstep(0.24, 0.38, reach) * (0.1 + 0.9 * smoothstep(0.75, 1, reach))
  }
  if (lavaAt(x, z, volcano.lava, lava)) {
    h += lava.height
    grain *= 1 - lava.bed
  }
  for (const ledge of volcano.ledges) h = ledgeShelf(h, x, z, ledge, volcano.p)
  if (vr < volcano.ventRadius * 1.3) {
    const floor = volcano.top - volcano.craterDepth - volcano.ventDepth
    h = lerp(h, floor, 1 - smoothstep(volcano.ventRadius * 0.8, volcano.ventRadius * 1.3, vr))
  }

  // Scattered craters, hummocks and ridges, then a sheltered grain of rock and rolls.
  // The canyon floors stay as surveyed: grain there would shift the stations and the alcove step.
  if (grain > 0) {
    const shelter = grain * shelterAt(x, z, map.field)
    if (shelter > 0) {
      h += fieldHeight(x, z, map.field) * shelter
      const detailAmp = lerp(3.6, 1.05, silt) * shelter
      h += fbm(x, z, 150, 3, 860) * detailAmp
      h += ridged(x, z, 46, 861) * lerp(1.35, 0.28, silt) * shelter
    }
  }

  for (const pad of map.pads) {
    const r = Math.hypot(x - pad.p.x, z - pad.p.z)
    const w = 1 - smoothstep(pad.radius * 0.7, pad.radius, r)
    if (w > 0) h = lerp(h, pad.top, w)
  }

  // Below the mouth the old lava bed is ordinary terrain: a shallow swale that widens
  // downhill and runs out onto the slope. Only the roof over the passage needs a second surface.
  const [toe, lip] = map.tube.points
  const down = z - lip.z
  const edge = openingEdge(x, z, map)
  let channel = h
  const side = x - lip.x
  if (down > -32 && z < toe.z && Math.abs(side) < 80) {
    const base = tubeDatum(z, map.tube)
    const slump = fbm(x, z, 13, 3, 645)
    const debris = fbm(x, z, 4, 3, 649) * 1.5 + fbm(x, z, 1.6, 2, 652) * 0.5
    const below = down - mouthFront(side)
    // The bed wanders and its sides rise gently, so it never reads as a trench.
    const across = Math.abs(side + slump * 3 + 9 * fbm(x, z, 47, 2, 655) * smoothstep(0, 25, down) + 5 * Math.sin(Math.max(0, down) * 0.035))
    const out = Math.max(0, across - 8 - 0.2 * Math.max(0, below))
    const bank = (out * out) / (out + 7) * (0.36 + 0.14 * slump)
    // Fallen blocks heap up against the foot of the cliff on both sides of the opening.
    const heap = (3.4 + 1.6 * slump) * Math.exp(-Math.max(0, below) / 8) * smoothstep(6, 13, across)
    const bed = base + 0.32 + bank + heap + debris * (0.12 + 0.5 * Math.min(1, out / 5))
    // Round the brow where the banks meet the hill, and let the bed run out at its foot.
    const brow = Math.max(0, 5 - Math.abs(h - bed)) ** 2 / 20
    const front = lerp(Math.min(h, bed) - brow, h, smoothstep(75, 118, down))
    channel = front
    // An arch over the passage, then a broken face up to the slope above.
    const arch = 8.4 * Math.max(0, 1 - (Math.abs(side + 0.8) / 11.5) ** 2.6) + 1.5 * slump
    const foot = lerp(Math.max(front, base + arch), front, smoothstep(0.9, 2.1, below))
    const depth = 3.6 + 2.6 * fbm(x, z, 11, 3, 653) + 4 * smoothstep(16, 42, Math.abs(side))
    const t = smoothstep(-depth, 0, below)
    const face = 0.55 * smoothstep(0, 0.42, t) + 0.45 * smoothstep(0.6, 1, t)
    h = lerp(h, Math.min(h, foot), face)
  } else if (edge < 13) {
    // Broken skylight rims slump toward the vault over several metres.
    const slump = fbm(x, z, 7, 3, 683)
    const depth = 7.2 + 2.4 * slump + fbm(x, z, 2.4, 2, 685) * 0.8
    h -= depth * (1 - smoothstep(-2, 10 + 3 * slump, edge))
  }

  if (!surface && down < 9) {
    const ways = tubeWaysAt(x, z, map.tube)
    if (ways.length || edge < 5) {
      const rubble = fbm(x, z, 2.5, 3, 688) * 0.32 + fbm(x, z, 0.9, 1, 689) * 0.09
      const shelter = shelterAt(x, z, map.field)
      const carve = (floor: number, d: number) => {
        // Lava stood along the walls as it drained, and left a low bench.
        const bank = smoothstep(-2, 1, d)
        const talus = smoothstep(-5, 1, edge) * (1 - smoothstep(2, 6, edge)) * smoothstep(-5, 0, d)
        const bed = floor + bank * 1.35 + talus * 2.5 + rubble * (shelter + bank * 2 + talus * 3)
        return lerp(Math.min(h, bed), h, smoothstep(0, map.tube.wall, d))
      }
      let cut = h
      for (const way of ways) cut = Math.min(cut, carve(way.floor, Math.min(way.distance - way.width, edge - 1.5)))
      if (!ways.length) cut = carve(tubeDatum(z, map.tube), edge - 1.5)
      for (const pillar of map.tube.pillars) {
        const out = fromPillar(x, z, pillar)
        if (out < 3) cut += (pillarWaist + 0.4) * (1 - Math.sqrt(Math.max(0, out) / 3))
      }
      // Outside the cliff there is only the slope.
      const below = down - mouthFront(x - lip.x)
      h = Math.abs(x - lip.x) < 80 ? lerp(cut, channel, smoothstep(-6, -0.5, below)) : cut
    }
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
