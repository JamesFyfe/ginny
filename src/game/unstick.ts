/**
 * Ginny must never be stuck. Three things, all plain data in and out:
 *
 * - `safeSpawn`: where a restart or a load really puts her. The saved spot if she can
 *   stand and take off there now, otherwise the nearest place she can. Percy may have
 *   stopped over it, or a rock or the lava tube's roof may be there.
 * - `stepRescue`: run every frame. It notices when she is sunk into something, pinned
 *   under full power, or lying tipped against something, and moves her to free ground.
 * - `askRescue`: the same on request (Menu, Unstick Ginny).
 *
 * All of them ask the physics world (`SolidWorld`) what is really there, so rocks, Percy
 * and the tube are the ones she would hit.
 */

import { playArea } from '../config/playArea.ts'
import { roverPadTuning } from '../config/rover.ts'
import { flightTuning } from '../config/tuning.ts'
import { unstickTuning as tuning, type StandRules } from '../config/unstick.ts'
import { attitudeFromUp } from './contact.ts'
import { feet } from './craft.ts'
import { createFlightState, flightFixedDt, stepFlight, zeroFlightInput, type FlightState } from './flight.ts'
import type { SolidWorld } from './physics.ts'
import { outsideWorld } from './playArea.ts'
import { axesFromQuat, eulerToQuat, localToWorld, quatToEuler } from './quat.ts'
import { roverGap, soundSpawn, spawnStart, type SpawnPose } from './rover.ts'
import { inRoverFrame, onRoverPad, padSeat, type RoverBody } from './roverPad.ts'
import type { TerrainSampler } from './terrain.ts'
import { normalize, type Vec3 } from './vec.ts'

export type RescueWorld = {
  solids: SolidWorld
  terrain: TerrainSampler
  /** Percy on its wheels, where it is now. */
  rover: RoverBody
  /** Its deck pad is in use (padUnlocked): the last resort when there is no free ground at all. */
  padUnlocked: boolean
}

/** Where she ends up, and how it was found. `kept` is the spot asked for. */
export type SafeSpot = { position: Vec3; yaw: number; how: 'kept' | 'near' | 'percy' | 'pad' }

function finite(...values: (number | undefined)[]): boolean {
  return values.every((value) => value === undefined || Number.isFinite(value))
}

/** The ground she means at (x, z): over the lava tube there is its floor and the plain above; the one nearer `y`. */
function groundNear(x: number, z: number, y: number | undefined, terrain: TerrainSampler): number {
  const low = terrain.height(x, z)
  const high = terrain.surfaceHeight?.(x, z) ?? low
  return y !== undefined && Math.abs(high - y) < Math.abs(low - y) ? high : low
}

/**
 * Whether she can stand at (x, z) and take off again, and the height of her feet there.
 * `y` is about how high she stood, when known. What passes every look at it is flown (canLeave).
 */
export function standAt(x: number, z: number, y: number | undefined, yaw: number, rules: StandRules, world: RescueWorld): Vec3 | null {
  const { solids, terrain } = world
  if (!finite(x, z, y) || outsideWorld(x, z, playArea)) return null
  if (roverGap({ ...world.rover.position, yaw: quatToEuler(world.rover.orientation).yaw }, x, z) < rules.roverGap) return null
  const from = groundNear(x, z, y, terrain) + tuning.lookFrom
  const down = (dx: number, dz: number) => {
    const hit = solids.surfaceUnder({ x: x + dx, y: from, z: z + dz }, tuning.lookFrom * 2.5, terrain)
    // Looking from inside a big rock, or onto Percy's deck: no place to stand.
    return !hit || hit.surface === 'rover' || hit.surface === 'pad' || hit.y > from - 0.05 ? null : hit.y
  }
  const centre = down(0, 0)
  if (centre === null) return null
  const heights: number[] = []
  for (const foot of feet) {
    const height = down(foot.at.x, foot.at.z)
    if (height === null) return null
    heights.push(height)
  }
  const [a, b, c, d] = heights
  const span = 0.578
  const slopeX = (a + c - b - d) / (2 * span)
  const slopeZ = (a + b - c - d) / (2 * span)
  const slope = Math.atan(Math.hypot(slopeX, slopeZ))
  // Four points on a plane have equal diagonals; a bump under her belly counts too.
  const rough = Math.max(Math.abs(a + d - b - c) / 2, centre - (a + b + c + d) / 4)
  if (slope > rules.slope || rough > rules.rough) return null
  const feetY = Math.max(...heights)
  const mid = (a + b + c + d) / 4
  if (solids.underground({ x, y: feetY + 0.2, z }, terrain)) return null
  // She leans with the ground: her body and legs, her blades, then the way straight up.
  const attitude = attitudeFromUp(normalize({ x: -slopeX, y: 1, z: -slopeZ }), 0)
  const lean = eulerToQuat(attitude.pitch, 0, attitude.roll)
  const base = { x, y: mid, z }
  if (!solids.columnClear(base, 0.13, 0.3, rules.legRadius, terrain, lean)) return null
  if (!solids.columnClear(base, 0.25, 0.6, rules.rotorRadius, terrain, lean)) return null
  if (!solids.columnClear(base, 0.6 + Math.tan(slope) * rules.rotorRadius, tuning.headroom, rules.rotorRadius, terrain)) return null
  const spot = { x, y: feetY + 0.01, z }
  return canLeave(spot, yaw, world) ? spot : null
}

const trialConfig = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }

/** Flies it, with stock parts and in still air: she comes to rest there, and full power takes her up and away. */
function canLeave(spot: Vec3, yaw: number, world: RescueWorld): boolean {
  const index = { query: () => [], solids: world.solids }
  const fly = (state: FlightState, collective: number) =>
    stepFlight(state, { ...zeroFlightInput(), collective, controlMode: 'assisted' }, flightFixedDt, trialConfig, world.terrain, index)
  let state = createFlightState({ position: spot, yaw })
  for (let t = 0; t < tuning.restSeconds; t += flightFixedDt) state = fly(state, 0)
  const slip = Math.hypot(state.position.x - spot.x, state.position.y - spot.y, state.position.z - spot.z)
  if (slip > tuning.restSlip) return false
  const top = state.position.y + tuning.trialHeight
  // The blades start from rest: on a slope it is while they spin up that she can tip over.
  for (let t = 0; t < tuning.trialSeconds; t += flightFixedDt) {
    state = fly(state, 1)
    if (state.crashed) return false
    if (state.position.y > top) return true
  }
  return false
}

/**
 * Places on rings round (x, z), nearest ring first, from `inner` out to `outer` metres. The
 * rings are ringStep apart, or `share` of their radius when that is more.
 */
function* rings(x: number, z: number, inner: number, outer: number, share = 0): Generator<{ x: number; z: number }> {
  let step: number = tuning.ringStep
  for (let radius = inner; radius <= outer; radius += step) {
    step = Math.max(tuning.ringStep, radius * share)
    const count = Math.max(8, Math.round((Math.PI * 2 * radius) / Math.max(tuning.ringSpacing, step * 0.8)))
    for (let index = 0; index < count; index += 1) {
      // Each ring starts at its own angle, so a wall on one side does not hide the gaps.
      const angle = (index / count) * Math.PI * 2 + radius * 0.7
      yield { x: x + Math.cos(angle) * radius, z: z + Math.sin(angle) * radius }
    }
  }
}

/** The bare ground is far too steep there: not worth loading its rocks to look closer. */
function hopeless(x: number, z: number, y: number | undefined, rules: StandRules, terrain: TerrainSampler): boolean {
  if (outsideWorld(x, z, playArea)) return true
  const onRoof = y !== undefined && groundNear(x, z, y, terrain) !== terrain.height(x, z)
  return !onRoof && terrain.normal(x, z).y < Math.cos(rules.slope + tuning.steepSlack)
}

/** The nearest free ground at least `skip` metres from a place, or beside Percy, or its pad. */
export function nearestFree(at: { x: number; y?: number; z: number }, yaw: number, world: RescueWorld, skip = 0): SafeSpot {
  const heading = finite(yaw) ? yaw : 0
  const inner = Math.max(tuning.ringStep, skip)
  const tries: [StandRules, number, number, number][] = finite(at.x, at.z, at.y)
    ? [
        [tuning.found, inner, tuning.nearRadius, 0],
        [tuning.steep, inner, tuning.nearRadius, 0],
        [tuning.steep, tuning.nearRadius, tuning.farRadius, tuning.farRingShare],
      ]
    : []
  for (const [rules, from, to, share] of tries) {
    for (const place of rings(at.x, at.z, from, to, share)) {
      if (hopeless(place.x, place.z, at.y, rules, world.terrain)) continue
      const spot = standAt(place.x, place.z, at.y, heading, rules, world)
      if (spot) return { position: spot, yaw: heading, how: 'near' }
    }
  }
  return besidePercy(heading, world)
}

function besidePercy(yaw: number, world: RescueWorld): SafeSpot {
  const { x, z } = world.rover.position
  for (const rules of [tuning.found, tuning.steep]) {
    for (const place of rings(x, z, tuning.besideFrom, tuning.besideTo)) {
      const spot = standAt(place.x, place.z, undefined, yaw, rules, world)
      if (spot) return { position: spot, yaw, how: 'percy' }
    }
  }
  if (world.padUnlocked) return onPad(0, world)
  // Percy stands somewhere with no room round it at all. The pad where the game starts is kept clear.
  const start = spawnStart(null, world.terrain.height)
  return { ...start, how: 'percy' }
}

function onPad(padYaw: number, world: RescueWorld): SafeSpot {
  const seat = padSeat(world.rover, padYaw)
  return { position: seat.position, yaw: quatToEuler(seat.orientation).yaw, how: 'pad' }
}

/**
 * Where a restart or a load puts Ginny: on Percy's pad if she was on it, the spot she left
 * if she can still take off from it, otherwise the nearest place she can. No spot (a new
 * game), or one that makes no sense, is the start beside Percy. `skip` throws the spot
 * itself out and everything within that many metres of it: it has already failed her.
 * Percy's pad gets a second chance.
 */
export function safeSpawn(spawn: SpawnPose | null, world: RescueWorld, skip = 0): SafeSpot {
  const good = soundSpawn(spawn)
  if (good?.padYaw != null && skip <= tuning.skipStep) return onPad(good.padYaw, world)
  const start = spawnStart(good && { x: good.x, z: good.z, yaw: good.yaw }, world.terrain.height)
  const y = good?.y
  if (skip <= 0) {
    const kept = standAt(start.position.x, start.position.z, y, start.yaw, tuning.kept, world)
    if (kept) return { position: kept, yaw: start.yaw, how: 'kept' }
  }
  // A save that says nowhere real (off the map) starts again beside Percy.
  if (outsideWorld(start.position.x, start.position.z, playArea)) return besidePercy(start.yaw, world)
  return nearestFree({ ...start.position, y }, start.yaw, world, skip)
}

/** Why she had to be moved. */
export type StuckReason = 'sunk' | 'pinned' | 'tipped' | 'under-pad'

type Move = { from: FlightState; to: SafeSpot; elapsed: number }

export type Rescue = {
  /** Under way: she is being lifted across to free ground. */
  move: Move | null
  /** Seconds each sign of being stuck has lasted, and where she was when it began. */
  sunk: number
  pinned: number
  tipped: number
  still: Vec3 | null
  sinceCheck: number
  /**
   * Where the trouble began and how many places she has been given since she last flew
   * (`at` is the latest), and whether she has tried to leave it. A second time means the
   * place given was no good.
   */
  from: { x: number; y: number; z: number; tries: number } | null
  at: Vec3 | null
  attempted: boolean
}

export function createRescue(): Rescue {
  return { move: null, sunk: 0, pinned: 0, tipped: 0, still: null, sinceCheck: 0, from: null, at: null, attempted: false }
}

/** How far out the next place must be, after `tries` that did not work. */
function skipFor(tries: number): number {
  return Math.min(tuning.skipMax, tries * tuning.skipStep)
}

/** Percy's pad has opened over her standing on its deck: she belongs on top of it. */
function underPad(state: FlightState, rover: RoverBody): boolean {
  const local = inRoverFrame(rover, state.position)
  const pad = roverPadTuning
  return Math.hypot(local.x - pad.x, local.z - pad.z) <= pad.radius + 0.3 && local.y > 1 && local.y < pad.y - pad.heightBelow
}

/**
 * Whether the pad may become solid now. Not with her on the deck in its way: it would
 * close on her. stepRescue lifts her onto it first.
 */
export function padMayClose(state: FlightState, rover: RoverBody): boolean {
  return state.crashed || !underPad(state, rover)
}

/** A respawn: checks the spot she is about to be put on, and gives her that or a better one. */
export function rescueSpawn(rescue: Rescue, spawn: SpawnPose | null, world: RescueWorld): { rescue: Rescue; spot: SafeSpot } {
  // Back again after trying to leave and not getting away: do not give her the same place twice.
  const failed = rescue.from != null && rescue.attempted
  const tries = failed ? rescue.from!.tries + 1 : (rescue.from?.tries ?? 0)
  const spot = safeSpawn(spawn, world, skipFor(tries))
  return { rescue: { ...createRescue(), from: { ...spot.position, tries }, at: spot.position }, spot }
}

/** Starts moving her to free ground. Asked for again before she has flown, it looks farther out. */
function startMove(rescue: Rescue, state: FlightState, world: RescueWorld, reason: StuckReason | 'asked'): Rescue {
  // Percy's own pad is right there, and already hers.
  if (reason === 'under-pad' || (reason !== 'asked' && onRoverPad(world.rover, state.position) && world.padUnlocked)) {
    const yaw = state.yaw - quatToEuler(world.rover.orientation).yaw
    return { ...createRescue(), move: { from: state, to: onPad(yaw, world), elapsed: 0 } }
  }
  const from = rescue.from && rescue.from.tries > 0 ? rescue.from : { ...state.position, tries: 0 }
  const tries = from.tries + 1
  const to = nearestFree(from, state.yaw, world, skipFor(tries))
  return { ...createRescue(), from: { ...from, tries }, at: to.position, move: { from: state, to, elapsed: 0 } }
}

/** Menu, Unstick Ginny: on the ground (or caught on something) it starts the move; flying free it does nothing. */
export function askRescue(rescue: Rescue, state: FlightState, world: RescueWorld): { rescue: Rescue; ok: boolean } {
  if (rescue.move) return { rescue, ok: true }
  if (state.crashed) return { rescue, ok: false }
  if (state.airborne && !state.touching && !sunkIn(state, world)) return { rescue, ok: false }
  return { rescue: startMove(rescue, state, world, 'asked'), ok: true }
}

/** Below the ground, a foot well under its surface, or a part of her inside a rock or Percy. */
function sunkIn(state: FlightState, world: RescueWorld): boolean {
  const { solids, terrain } = world
  if (solids.embedded(state, terrain)) return true
  const body = localToWorld(state.position, state.orientation, { x: 0, y: 0.25, z: 0 })
  if (solids.underground(body, terrain)) return true
  return feet.some((foot) => {
    const at = localToWorld(state.position, state.orientation, foot.at)
    return solids.underground({ ...at, y: at.y + tuning.sunkDepth }, terrain)
  })
}

export type RescueStep = {
  rescue: Rescue
  /** Where she is now, when the rescue is holding her; null leaves her to the flight model. */
  state: FlightState | null
  /** A move has just begun, and why. */
  began?: { reason: StuckReason; to: SafeSpot['how'] }
}

/**
 * One frame, before the flight step. `power` is the stick's power input, -1..1, as the
 * flight model gets it (a flat battery holds nothing up). `padOut`: the deck pad is fully open.
 */
export function stepRescue(rescue: Rescue, state: FlightState, input: { dt: number; power: number; padOut: boolean }, world: RescueWorld): RescueStep {
  const dt = Math.max(0, input.dt)
  if (rescue.move) return stepMove(rescue, rescue.move, dt, world)
  if (state.crashed) return { rescue: { ...rescue, sunk: 0, pinned: 0, tipped: 0, still: null, attempted: true }, state: null }

  let next = rescue
  const begin = (reason: StuckReason): RescueStep => {
    const started = startMove(next, state, world, reason)
    return { ...stepMove(started, started.move!, 0, world), began: { reason, to: started.move!.to.how } }
  }

  const powered = input.power > 0 && state.rotorSpeed >= tuning.pinnedRotor
  if (powered && !next.attempted) next = { ...next, attempted: true }
  if (next.at && state.airborne && !state.touching && away(state.position, next.at)) {
    next = { ...next, from: null, at: null, attempted: false }
  }

  // Clear of everything, only the ground below needs watching: nothing should ever get her under it.
  const free = state.airborne && !state.touching
  const moved = next.still
    ? Math.hypot(state.position.x - next.still.x, state.position.y - next.still.y, state.position.z - next.still.z)
    : Number.POSITIVE_INFINITY
  if (free || moved > tuning.stillMetres) next = { ...next, pinned: 0, tipped: 0, still: free ? null : { ...state.position } }
  if (!free) {
    // On the ground full power always lifts her, whatever the wind: held there, something has her,
    // or she is on too steep a slope. With a foot down in a storm's downdraught it may not, so
    // without a cause to be seen it takes longer: a leg can be hooked under the edge of a rock.
    const rate = !powered ? 0 : !state.airborne || caught(state, world) ? 1 : tuning.pinnedSeconds / tuning.hookedSeconds
    // Down on one side and never settling, she cannot charge, sleep or be saved.
    const lying = state.airborne && state.rotorSpeed < tuning.tippedRotor && input.power <= 0
    next = { ...next, pinned: powered ? next.pinned + dt * rate : 0, tipped: lying ? next.tipped + dt : 0 }
    if (next.pinned >= tuning.pinnedSeconds) return begin('pinned')
    if (next.tipped >= tuning.tippedSeconds) return begin('tipped')
    if (input.padOut && underPad(state, world.rover)) return begin('under-pad')
  }

  const sinceCheck = next.sinceCheck + dt
  if (sinceCheck < tuning.checkEvery) return { rescue: { ...next, sinceCheck }, state: null }
  const sunk = (free ? wellUnder(state, world) : sunkIn(state, world)) ? next.sunk + sinceCheck : 0
  next = { ...next, sinceCheck: 0, sunk }
  return sunk >= tuning.sunkSeconds ? begin('sunk') : { rescue: next, state: null }
}

/** Flown off from where she was put: well up, or well to the side. */
function away(now: Vec3, at: Vec3): boolean {
  return now.y > at.y + tuning.flownHeight || Math.hypot(now.x - at.x, now.z - at.z) > tuning.flownMetres
}

/** Below the lowest ground there is. Cheap enough to ask in open flight. */
function wellUnder(state: FlightState, world: RescueWorld): boolean {
  return state.position.y < world.terrain.height(state.position.x, state.position.z) - 1
}

/** With a foot down under power: something is over her, or she is tipped too far to climb. */
function caught(state: FlightState, world: RescueWorld): boolean {
  if (axesFromQuat(state.orientation).up.y < 0.85) return true
  const { x, y, z } = state.position
  return !world.solids.columnClear({ x, y, z }, 0.6, 1.6, 0.5, world.terrain) || sunkIn(state, world)
}

/** Lifts her up, across and down onto the spot, turning upright on the way. */
function stepMove(rescue: Rescue, move: Move, dt: number, world: RescueWorld): RescueStep {
  const elapsed = move.elapsed + dt
  const t = Math.min(1, elapsed / tuning.moveSeconds)
  const share = t * t * (3 - 2 * t)
  // Percy may still be rolling to a stop: its pad is wherever it is now.
  const to = move.to.how === 'pad' ? { ...move.to, position: padSeat(world.rover, 0).position } : move.to
  const from = move.from
  const blend = (a: number, b: number) => a + (b - a) * share
  const turn = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw))
  const state = createFlightState({
    position: {
      x: blend(from.position.x, to.position.x),
      y: blend(from.position.y, to.position.y) + tuning.moveLift * Math.sin(Math.PI * share),
      z: blend(from.position.z, to.position.z),
    },
    pitch: from.pitch * (1 - share),
    roll: from.roll * (1 - share),
    yaw: from.yaw + turn * share,
  })
  // The next flight step finds her carried here, not left behind by Percy.
  world.solids.carry(createFlightState({ position: state.position, crashed: true }), 0)
  return { rescue: { ...rescue, move: t >= 1 ? null : { ...move, elapsed } }, state }
}
