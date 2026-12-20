import { describe, expect, it } from 'vitest'
import { flightTuning, roverPlacement, terrainTuning } from '../config/tuning.ts'
import { rockAssets } from '../config/rocks.ts'
import { createFlightState, flightFixedDt, flightReadout, stepFlight, type FlightInput, type FlightState } from './flight.ts'
import { createMeshSolids, loadCollisionLibrary } from './physics.ts'
import { eulerToQuat } from './quat.ts'
import { onRoverPad, padCentre } from './roverPad.ts'
import { createTerrain, terrainHeight } from './terrain.ts'
import { createCampaign, stepCampaign, type Campaign } from './campaign.ts'
import { landOnLegs } from './legs.ts'

// The opening as the game flies it: physics and campaign stepped together, from Percy's deck pad.
const terrain = createTerrain(terrainTuning)
const config = { ...flightTuning, windX: 0, windZ: 0, windAccelX: 0, windAccelZ: 0 }

async function opening() {
  const library = await loadCollisionLibrary()
  const solids = createMeshSolids(terrain, [], rockAssets, roverPlacement, library)
  const y = terrainHeight(roverPlacement.x, roverPlacement.z, terrainTuning)
  const rover = { position: { x: roverPlacement.x, y, z: roverPlacement.z }, orientation: eulerToQuat(0, roverPlacement.yaw, 0) }
  solids.setRover(rover.position, rover.orientation)
  const state = createFlightState({ airborne: false, position: { ...padCentre(rover) }, yaw: roverPlacement.yaw })
  const fresh = createCampaign()
  // Check on Percy is a picture from the pad; mark it done.
  const campaign: Campaign = {
    ...fresh,
    missions: fresh.missions.map((m) => (m.id === 'test-flight' ? { ...m, status: 'complete' as const } : m)),
  }
  return { rover, index: { query: () => [], solids }, state, campaign }
}

/**
 * Climb past 6 m, then come down. `holdIntoGround` keeps Shift held all the way;
 * otherwise the descent is eased off until the sink is slow, then power down
 * finishes the last bit so the rotors cut.
 */
async function hop(pitch: number, holdIntoGround = false) {
  const { rover, index, campaign: start, state: first } = await opening()
  let state: FlightState = first
  let campaign = stepCampaign(start, tick(state))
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
      campaign = landOnLegs(campaign, state.touchdown)
      landed = down
    }
    campaign = stepCampaign(campaign, tick(state))
  }
  return { rover, state, campaign, landed }
}

function tick(state: FlightState) {
  const agl = flightReadout(state, config, terrain).agl
  return {
    dt: flightFixedDt,
    drawWatts: 0,
    clockRate: 0,
    roverDistance: 5,
    agl,
    rotorSpeed: state.rotorSpeed,
    airborne: state.airborne,
    grounded: !state.airborne,
    craft: { x: state.position.x, z: state.position.z, agl },
  }
}

const hopStatus = (campaign: Campaign) => campaign.missions.find((m) => m.id === 'five-metre-hop')?.status

describe('the opening flights', () => {
  it('completes the five-metre hop flown off Percy’s pad and landed on the ground', async () => {
    const { rover, state, campaign, landed } = await hop(0.3)
    expect(landed).toBe(true)
    expect(state.crashed).toBe(false)
    expect(onRoverPad(rover, state.position)).toBe(false)
    expect(hopStatus(campaign)).toBe('complete')
  }, 30000)

  it('completes it landed back on the pad too', async () => {
    const { rover, state, campaign, landed } = await hop(0)
    expect(landed).toBe(true)
    expect(onRoverPad(rover, state.position)).toBe(true)
    expect(hopStatus(campaign)).toBe('complete')
  }, 30000)

  it('crashes when power down is held into the ground without easing off', async () => {
    const { state, landed } = await hop(0, true)
    expect(landed).toBe(false)
    expect(state.crashed).toBe(true)
  }, 30000)
})
