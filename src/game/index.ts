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
export {
  acceptTestFlight,
  campaignFromSave,
  cloneCampaign,
  createCampaign,
  describeTransfer,
  formatDuration,
  hasUnsavedProgress,
  skipLink,
  stepCampaign,
  takePhoto,
  waitSeconds,
  waitUntilCharged,
} from './campaign.ts'
export type { Campaign, CampaignTick, Outbound, StoredFile } from './campaign.ts'
export { insightOnDelivery } from './insight.ts'
export type { InsightAward } from './insight.ts'
export {
  acceptMission,
  activeMission,
  initialMissions,
  judgePhoto,
  markCaptured,
  markComplete,
  missionById,
  missions,
} from './mission.ts'
export type {
  MissionDef,
  MissionState,
  MissionStatus,
  ShutterReason,
  ShutterResult,
} from './mission.ts'
export {
  batteryFraction,
  chargeAcross,
  chargeRateWatts,
  fullBattery,
  secondsToFull,
  stepBattery,
} from './power.ts'
export type { BatteryConfig } from './power.ts'
export {
  addSeconds,
  clockAt,
  formatClock,
  skyAt,
  startSeconds,
  sunAt,
  sunFactor,
} from './time.ts'
export type { SkyGrade, SolClock, SunPosition, TimeConfig } from './time.ts'
export {
  beginTransfer,
  linkBytesPerSecond,
  stepTransfer,
  transferDone,
  transferRemainingSeconds,
} from './transfer.ts'
export type { Transfer } from './transfer.ts'
