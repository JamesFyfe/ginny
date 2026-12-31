import { describe, expect, it } from 'vitest'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { rockAssets } from '../config/rocks.ts'
import { sites } from '../config/sites.ts'
import { createFlightState, flightFixedDt, flightReadout, stepFlight, type FlightInput, type FlightState } from './flight.ts'
import { createMeshSolids, loadCollisionLibrary } from './physics.ts'
import { eulerToQuat } from './quat.ts'
import { onRoverPad, padCentre } from './roverPad.ts'
import { createTerrain, terrainHeight, terrainNormal } from './terrain.ts'
import { spawnStart } from './rover.ts'
import { createCampaign, stepCampaign, takePhoto, waitSeconds, type Campaign } from './campaign.ts'

// Start on the ground beside Percy. Also check the hop from the pad for returning players.
const terrain = createTerrain(terrainTuning)
const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }

async function opening(fromPad: boolean) {
  const library = await loadCollisionLibrary()
  const solids = createMeshSolids(terrain, [], rockAssets, roverPlacement, library)
  const y = terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning)
  const rover = { position: { x: roverPlacement.x, y, z: roverPlacement.z }, orientation: eulerToQuat(0, roverPlacement.yaw, 0) }
  solids.setRover(rover.position, rover.orientation)
  const fresh = createCampaign()
  const start = spawnStart(fresh.spawn, terrain.height)
  const { x, z } = start.position
  const checked = takePhoto(fresh, {
    x, z, yaw: start.yaw, agl: 0, airborne: false, grounded: true, crashed: false,
    rover: { x: roverPlacement.x, z: roverPlacement.z, y: y + 1 },
    view: { x, z, y: start.position.y + 0.3, dx: -Math.sin(start.yaw), dy: 0, dz: -Math.cos(start.yaw) },
  })
  const campaign = waitSeconds(checked, 60, Math.hypot(roverPlacement.x - x, roverPlacement.z - z))
  expect(missionStatus(campaign, 'check-on-percy')).toBe('complete')
  expect(hopStatus(campaign)).toBe('available')
  const state = createFlightState(fromPad ? { position: padCentre(rover), yaw: roverPlacement.yaw } : start)
  return { rover, index: { query: () => [], solids }, state, campaign }
}

/**
 * Climb past 6 m, then come down. `holdIntoGround` keeps Shift held all the way;
 * otherwise the descent is eased off until the sink is slow, then power down
 * finishes the last bit so the rotors cut.
 */
async function hop(pitch: number, holdIntoGround = false, fromPad = true) {
  const { rover, index, campaign: start, state: first } = await opening(fromPad)
  let state: FlightState = first
  let campaign = stepCampaign(start, tick(state, rover))
  let down = false
  let landed = false
  for (let i = 0; i < 40 / flightFixedDt && !landed; i += 1) {
    const reading = flightReadout(state, config, terrain)
    if (reading.agl > 6) down = true
    let collective = 1
    if (down) {
      if (holdIntoGround) collective = -1
      else if (Math.abs(reading.verticalSpeed) > 0.35) collective = 0
      else collective = -1
    }
    const input: FlightInput = {
      pitch: down ? 0 : pitch,
      roll: 0,
      yaw: 0,
      collective,
      controlMode: 'assisted',
    }
    const before = state
    state = stepFlight(state, input, flightFixedDt, config, terrain, index)
    if (before.airborne && !state.airborne && !state.crashed) {
      landed = down
    }
    campaign = stepCampaign(campaign, tick(state, rover))
  }
  return { rover, state, campaign, landed }
}

function tick(state: FlightState, rover: { position: { x: number; y: number; z: number }; orientation: ReturnType<typeof eulerToQuat> }) {
  const agl = flightReadout(state, config, terrain).agl
  const grounded = !state.airborne
  return {
    dt: flightFixedDt,
    drawWatts: 0,
    clockRate: 0,
    roverDistance: 5,
    agl,
    rotorSpeed: state.rotorSpeed,
    airborne: state.airborne,
    grounded,
    onPad: grounded && !state.crashed && onRoverPad(rover, state.position),
    craft: { x: state.position.x, z: state.position.z, agl },
  }
}

const hopStatus = (campaign: Campaign) => campaign.missions.find((m) => m.id === 'first-hop')?.status
const missionStatus = (campaign: Campaign, id: string) => campaign.missions.find((m) => m.id === id)?.status

function maxSlopeDeg(x: number, z: number, radius: number): number {
  let worst = 0
  for (let ring = 0; ring <= 4; ring += 1) {
    const r = (radius * ring) / 4
    const steps = ring === 0 ? 1 : 24
    for (let k = 0; k < steps; k += 1) {
      const a = (k / steps) * Math.PI * 2
      const n = terrainNormal(x + Math.cos(a) * r, z + Math.sin(a) * r, terrainTuning)
      worst = Math.max(worst, (Math.acos(Math.min(1, n.y)) * 180) / Math.PI)
    }
  }
  return worst
}

describe('the opening flights', () => {
  it('puts Land on the hill on a ridge the pad can see', () => {
    const hill = sites['first-hop']
    const height = terrainHeight(hill.x, hill.z, terrainTuning)
    expect(height).toBeGreaterThan(5)
    expect(Math.hypot(hill.x, hill.z)).toBeGreaterThan(60)
    expect(Math.hypot(hill.x, hill.z)).toBeLessThan(120)
    expect(maxSlopeDeg(hill.x, hill.z, 6)).toBeLessThan(5)
    // From a standing eye on the crest the pad is in sight: Percy is the landmark.
    const eye = height + 1.6
    for (let t = 0.1; t < 0.9; t += 0.1) {
      const x = hill.x * (1 - t)
      const z = hill.z * (1 - t)
      expect(terrainHeight(x, z, terrainTuning)).toBeLessThan(eye * (1 - t) + 0.4)
    }
  })

  it('flies the first hop from the new game ground position after the camera check', async () => {
    const { rover, state, campaign, landed } = await hop(0, false, false)
    expect(landed).toBe(true)
    expect(onRoverPad(rover, state.position)).toBe(false)
    expect(hopStatus(campaign)).toBe('complete')
    expect(missionStatus(campaign, 'land-on-the-hill')).toBe('available')
    expect(campaign.insight).toBe(5)
  }, 30000)

  it('completes the five-metre hop flown off Percy’s pad and landed on the ground', async () => {
    const { rover, state, campaign, landed } = await hop(0.3)
    expect(landed).toBe(true)
    expect(state.crashed).toBe(false)
    expect(onRoverPad(rover, state.position)).toBe(false)
    expect(hopStatus(campaign)).toBe('complete')
    expect(missionStatus(campaign, 'land-on-the-hill')).toBe('available')
    expect(missionStatus(campaign, 'percys-pad')).toBe('locked')
  }, 30000)

  it('does not complete it landed back on the pad: the hop ends on the ground', async () => {
    const { rover, state, campaign, landed } = await hop(0)
    expect(landed).toBe(true)
    expect(onRoverPad(rover, state.position)).toBe(true)
    expect(hopStatus(campaign)).toBe('active')
    // The pad landing of the hop is not Land on Percy's pad: that job comes after the hill.
    expect(missionStatus(campaign, 'percys-pad')).toBe('locked')
  }, 30000)

  it('crashes when power down is held into the ground without easing off', async () => {
    const { state, landed } = await hop(0, true)
    expect(landed).toBe(false)
    expect(state.crashed).toBe(true)
  }, 30000)
})
