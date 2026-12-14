/**
 * Flight, power, and transfer rules live in this folder as plain TypeScript.
 * Rendering stays in src/scene.
 */
export {
  advanceFlight,
  bodyAxes,
  createFlightState,
  flightFixedDt,
  flightReadout,
  groundEffectFactor,
  rotorPowerWatts,
  simulateFlight,
  stepFlight,
  thrustNewtons,
  zeroFlightInput,
} from './flight.ts'
export type {
  BodyAxes,
  ControlMode,
  CrashReason,
  FlightConfig,
  FlightInput,
  FlightReadout,
  FlightState,
} from './flight.ts'
export {
  createTerrain,
  terrainHeight,
  terrainNormal,
  terrainRockiness,
  sampleSurface,
  terrainBounds,
} from './terrain.ts'
export type { TerrainConfig, TerrainSampler } from './terrain.ts'
export { rockVisibleAtLod, scatterRocks } from './rocks.ts'
export type { RockBounds, RockInstance, ScatterAsset, ScatterRole } from './rocks.ts'
export {
  applyDeadzone,
  gamepadButtons,
  keyboardStick,
  mergeSticks,
  stickFromGamepad,
  zeroStick,
} from './input.ts'
export type { GamepadButtons, RawStick } from './input.ts'
