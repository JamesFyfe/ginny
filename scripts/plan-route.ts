/**
 * Plan Percy's drive over the ground as it lies and write it to
 * src/config/route.json. The terrain knows nothing of the route: this finds the
 * gentlest way between the stops, round the slopes and craters, the way the real
 * rover's drivers do. Run it again after changing the relief or a stop.
 *
 *     node scripts/plan-route.ts
 */
import { writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { deposits } from '../src/config/deposits.ts'
import { mapLayout, routeStops, routeWaypoints, type PlanPoint } from '../src/config/map.ts'
import { siteRockRadius, siteRocks, sites, spheruleStains } from '../src/config/sites.ts'
import { terrainTuning } from '../src/config/tuning.ts'
import { polylineDistance, resamplePolyline } from '../src/game/map.ts'
import { terrainHeight } from '../src/game/terrain.ts'

/** Grid cell, and how far either side of the straight line between waypoints to look, metres. */
const cell = 2.5
const reach = 420
/** Metres between the points of the finished route. */
const spacing = 11
/** Steepest side slope and climb a leg may use, as rise over run. The test allows a little more. */
const maxRoll = Math.tan((6.5 * Math.PI) / 180)
const maxPitch = 0.2
/** Half the wheel track, metres. */
const track = 1.1

/** The full relief everywhere: the play area follows the route, so it cannot help choose it. */
const ground = { ...terrainTuning, playArea: undefined }
const known = new Map<number, number>()
function heightAt(east: number, north: number): number {
  const key = Math.round(east * 20) * 1e6 + Math.round(north * 20)
  let h = known.get(key)
  if (h === undefined) known.set(key, (h = terrainHeight(east, -north, ground)))
  return h
}

/** Circles Percy keeps out of: standing rocks, sample spots and the finds on the ground. */
const keepOff = [
  ...siteRocks.map((rock) => ({ x: rock.x, y: -rock.z, r: siteRockRadius(rock) + 7.5 })),
  ...spheruleStains.map((stain) => ({ x: stain.x, y: -stain.z, r: stain.stainRadius + 7.5 })),
  ...deposits.map((deposit) => ({ x: deposit.x, y: -deposit.z, r: deposit.radius + 4 })),
  ...(['ventifacts', 'tracks-1', 'tracks-2', 'spherules', 'float-rock', 'pedestal-crater', 'knoll-top'] as const)
    .map((id) => ({ x: sites[id].x, y: -sites[id].z, r: 14 })),
]
const tube = mapLayout.tube.points.map(([x, y]) => ({ x, z: y }))
const fins = mapLayout.ridges.map((ridge) => ridge.points.map(([x, y]) => ({ x, z: y })))

const butte = mapLayout.mesas.find((mesa) => mesa.eastRadius)!

function blocked(x: number, y: number): boolean {
  if (Math.hypot((x - butte.at[0]) / (butte.eastRadius! * 1.5), (y - butte.at[1]) / (butte.radius + 18)) < 1) return true
  for (const spot of keepOff) if (Math.hypot(x - spot.x, y - spot.y) < spot.r) return true
  if (x > -900 && x < -100 && y > 1200 && fins.some((fin) => polylineDistance(x, y, fin).distance < 8.5)) return true
  return x > 2400 && x < 3300 && polylineDistance(x, y, tube).distance < mapLayout.tube.halfWidth + mapLayout.tube.wall + 18
}

/** Extra metres for each metre driven beside a drop. */
function exposure(x: number, y: number): number {
  const h = heightAt(x, y)
  for (let k = 0; k < 8; k += 1) {
    if (h - heightAt(x + 14 * Math.cos((k * Math.PI) / 4), y + 14 * Math.sin((k * Math.PI) / 4)) > 7) return 15
  }
  return 0
}

/** Extra metres each metre costs for its slopes. Past the limits it climbs steeply but stays finite. */
function strain(pitch: number, roll: number): number {
  const p = Math.abs(pitch) / maxPitch
  const r = Math.abs(roll) / maxRoll
  return 1.1 * p * p + 1.6 * r * r + 60 * Math.max(0, p - 1) + 60 * Math.max(0, r - 1)
}

const moves: [number, number][] = []
for (let i = -3; i <= 3; i += 1) {
  for (let j = -3; j <= 3; j += 1) {
    let a = Math.abs(i), b = Math.abs(j)
    while (b) [a, b] = [b, a % b]
    if (a === 1) moves.push([i, j])
  }
}

/** A* over the grid from a to b. */
function search(a: PlanPoint, b: PlanPoint): PlanPoint[] {
  const x0 = Math.min(a[0], b[0]) - reach, y0 = Math.min(a[1], b[1]) - reach
  const w = Math.ceil((Math.max(a[0], b[0]) + reach - x0) / cell), h = Math.ceil((Math.max(a[1], b[1]) + reach - y0) / cell)
  const east = (k: number) => x0 + (k % w) * cell
  const north = (k: number) => y0 + Math.floor(k / w) * cell
  const at = (p: PlanPoint) => Math.round((p[1] - y0) / cell) * w + Math.round((p[0] - x0) / cell)
  const from = at(a), to = at(b)
  const heights = new Float32Array(w * h).fill(NaN)
  const height = (k: number) => {
    if (Number.isNaN(heights[k])) heights[k] = heightAt(east(k), north(k))
    return heights[k]
  }
  // About 14 m away on every side, as in exposure().
  const drops = [6, -6, 6 * w, -6 * w, 4 * w + 4, 4 * w - 4, 4 - 4 * w, -4 * w - 4]
  // What each cell costs to stand on, worked out once: -1 is out of bounds.
  const toll = new Float32Array(w * h).fill(NaN)
  const tollAt = (k: number) => {
    if (Number.isNaN(toll[k])) {
      const x = east(k), y = north(k), cx = k % w, cy = Math.floor(k / w)
      const near = Math.hypot(x - a[0], y - a[1]) < 16 || Math.hypot(x - b[0], y - b[1]) < 16
      toll[k] = cx < 7 || cy < 7 || cx > w - 8 || cy > h - 8 || (!near && blocked(x, y)) ? -1 : drops.some((n) => height(k) - height(k + n) > 7) ? 15 : 0
    }
    return toll[k]
  }
  const cost = new Float64Array(w * h).fill(Infinity)
  const back = new Int32Array(w * h).fill(-1)
  const done = new Uint8Array(w * h)
  const heap: [number, number][] = [[0, from]]
  cost[from] = 0
  while (heap.length) {
    const k = heap[0][1]
    const last = heap.pop()!
    if (heap.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c += 1
        if (heap[c][0] >= last[0]) break
        heap[i] = heap[c]
        i = c
      }
      heap[i] = last
    }
    if (done[k]) continue
    done[k] = 1
    if (k === to) break
    // The steeper side of the cell each way: the average across a sharp crest reads as level.
    const steeper = (n: number) => {
      const ahead = height(k + n) - height(k), behind = height(k) - height(k - n)
      return (Math.abs(ahead) > Math.abs(behind) ? ahead : behind) / cell
    }
    const gx = steeper(1)
    const gy = steeper(w)
    for (const [i, j] of moves) {
      const n = k + j * w + i
      if (done[n] || tollAt(n) < 0) continue
      const run = Math.hypot(i, j)
      // The slope underfoot as well as over the whole move, so a short step in the ground shows.
      const pitch = Math.max(Math.abs(height(n) - height(k)) / (run * cell), Math.abs(gx * i + gy * j) / run)
      const next = cost[k] + run * cell * (1 + tollAt(n) + strain(pitch, (gy * i - gx * j) / run))
      if (next >= cost[n]) continue
      cost[n] = next
      back[n] = k
      heap.push([next + Math.hypot(east(n) - b[0], north(n) - b[1]), n])
      let c = heap.length - 1
      while (c > 0) {
        const p = (c - 1) >> 1
        if (heap[p][0] <= heap[c][0]) break
        ;[heap[p], heap[c]] = [heap[c], heap[p]]
        c = p
      }
    }
  }
  const out: PlanPoint[] = []
  for (let k = to; k !== -1; k = back[k]) out.push([east(k), north(k)])
  out.reverse()
  out[0] = a
  out[out.length - 1] = b
  return out
}

/** Cost of driving a straight piece, sampled at every metre over the real wheel track. */
function driveCost(a: PlanPoint, b: PlanPoint): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length
  const count = Math.max(2, Math.ceil(length / 1.5))
  let sum = 0
  for (let i = 0; i < count; i += 1) {
    const d = ((i + 0.5) / count) * length
    const x = a[0] + ux * d, y = a[1] + uy * d
    const pitch = (heightAt(x + ux * 2, y + uy * 2) - heightAt(x - ux * 2, y - uy * 2)) / 4
    const roll = (heightAt(x - uy * track, y + ux * track) - heightAt(x + uy * track, y - ux * track)) / (2 * track)
    sum += 1 + strain(pitch, roll) + (blocked(x, y) ? 30 : 0) + (i % 3 === 1 ? exposure(x, y) * 3 : 0)
  }
  return (sum / count) * length
}

function bend(a: PlanPoint, b: PlanPoint, c: PlanPoint): number {
  const u = Math.atan2(b[1] - a[1], b[0] - a[0]), v = Math.atan2(c[1] - b[1], c[0] - b[0])
  const turn = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)))
  return 25 * turn * turn + 200 * Math.max(0, turn - 0.6)
}

/** Slide each point about until the drive between its neighbours is as easy and as straight as it gets. */
function relax(points: PlanPoint[]): PlanPoint[] {
  const line = [...points]
  for (const step of [12, 8, 5, 8, 5, 3, 2, 3, 2, 1.4, 1, 0.7, 0.5, 0.3]) {
    for (let i = 1; i < line.length - 1; i += 1) {
      const local = (p: PlanPoint) => driveCost(line[i - 1], p) + driveCost(p, line[i + 1]) + bend(line[i - 1], p, line[i + 1])
        + (i > 1 ? bend(line[i - 2], line[i - 1], p) : 0) + (i < line.length - 2 ? bend(p, line[i + 1], line[i + 2]) : 0)
        // Even spacing.
        + 0.05 * (Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) - Math.hypot(p[0] - line[i + 1][0], p[1] - line[i + 1][1])) ** 2
      let best = line[i], least = local(best)
      for (let k = 0; k < 8; k += 1) {
        const p: PlanPoint = [line[i][0] + step * Math.cos((k * Math.PI) / 4), line[i][1] + step * Math.sin((k * Math.PI) / 4)]
        const c = local(p)
        if (c < least) [best, least] = [p, c]
      }
      line[i] = best
    }
  }
  return line
}

/** Drop the points a straight line does without, so level ground is driven straight. */
function thin(line: PlanPoint[]): PlanPoint[] {
  if (line.length < 3) return line
  const [a, b] = [line[0], line[line.length - 1]]
  let far = 0, at = 0
  for (let i = 1; i < line.length - 1; i += 1) {
    const { distance } = polylineDistance(line[i][0], line[i][1], [{ x: a[0], z: a[1] }, { x: b[0], z: b[1] }])
    if (distance > far) [far, at] = [distance, i]
  }
  if (far < 0.35) return [a, b]
  return [...thin(line.slice(0, at + 1)), ...thin(line.slice(at)).slice(1)]
}

/** Waypoints Percy must stand on: the start off the pad, and the stops. The others just say which way to go. */
const isStop = (at: PlanPoint, i: number) => i < 3 || routeStops.some((stop) => stop.at[0] === at[0] && stop.at[1] === at[1])

/** One leg, from a stop to the next through the waypoints between them. */
function planLeg(waypoints: readonly PlanPoint[]): PlanPoint[] {
  const points = [waypoints[0]]
  for (let i = 1; i < waypoints.length; i += 1) {
    const dense = resamplePolyline(search(waypoints[i - 1], waypoints[i]).map(([x, y]) => ({ x, z: y })), 1)
    const pieces = Math.max(1, Math.round(dense.length / spacing))
    for (let k = 1; k < pieces; k += 1) {
      const p = dense[Math.round((k * (dense.length - 1)) / pieces)]
      points.push([p.x, p.z])
    }
    points.push(waypoints[i])
  }
  return thin(relax(points)).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])
}

if (!isMainThread) {
  parentPort!.postMessage(planLeg(workerData as PlanPoint[]))
  process.exit()
}

// Each leg stands alone between two stops, so they are planned side by side.
const legs: PlanPoint[][] = []
routeWaypoints.forEach((at, i) => {
  legs.at(-1)?.push(at)
  if (isStop(at, i) && i < routeWaypoints.length - 1) legs.push([at])
})
const planned = await Promise.all(legs.map((leg) => new Promise<PlanPoint[]>((resolve, reject) => {
  const worker = new Worker(new URL(import.meta.url), { workerData: leg })
  worker.once('message', resolve)
  worker.once('error', reject)
})))
const route = [routeWaypoints[0], ...planned.flatMap((leg) => leg.slice(1))]
writeFileSync(new URL('../src/config/route.json', import.meta.url), `[\n${route.map(([x, y]) => `  [${x}, ${y}]`).join(',\n')}\n]\n`)

let length = 0
const worst: { at: PlanPoint; roll: number; pitch: number }[] = []
for (let i = 1; i < route.length; i += 1) {
  const [a, b] = [route[i - 1], route[i]]
  const run = Math.hypot(b[0] - a[0], b[1] - a[1])
  const ux = (b[0] - a[0]) / run, uy = (b[1] - a[1]) / run
  length += run
  for (let d = 0; d < run; d += 1) {
    const x = a[0] + ux * d, y = a[1] + uy * d
    const roll = Math.atan(Math.abs(heightAt(x - uy * track, y + ux * track) - heightAt(x + uy * track, y - ux * track)) / (2 * track))
    const pitch = Math.atan(Math.abs(heightAt(x + ux * 1.15, y + uy * 1.15) - heightAt(x - ux * 1.15, y - uy * 1.15)) / 2.3)
    worst.push({ at: [Math.round(x), Math.round(y)], roll: (roll * 180) / Math.PI, pitch: (pitch * 180) / Math.PI })
  }
}
const steepest = (key: 'roll' | 'pitch') => [...worst].sort((a, b) => b[key] - a[key]).slice(0, 1)
  .map((w) => `${w[key].toFixed(1)}° at ${w.at.join(', ')}`).join('; ')
console.log(`${route.length} points, ${(length / 1000).toFixed(2)} km. Steepest side slope ${steepest('roll')}, climb ${steepest('pitch')}.`)
if (process.argv.includes('--steep')) for (const w of worst) if (w.roll > 7.5 || w.pitch > 13) console.log(w.at.join(', '), `roll ${w.roll.toFixed(1)} pitch ${w.pitch.toFixed(1)}`)
