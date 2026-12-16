/**
 * Flight, power, and transfer rules live in this folder as plain TypeScript.
 * Rendering stays in src/scene.
 */
export {
  advanceFlight,
  bodyAxes,
  createFlightState,
  flightFixedDt,
  flightPowerWatts,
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
  bonusTargetSol,
  campaignFromSave,
  cloneCampaign,
  createCampaign,
  describeTransfer,
  focusMission,
  formatDuration,
  hasUnsavedProgress,
  refreshMissions,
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
  focusedMission,
  framing,
  initialMissions,
  isOpen,
  judgeMissionShot,
  judgeShot,
  lockReasons,
  markComplete,
  missionById,
  missions,
  normalizeMissions,
  openMissions,
  openShots,
  parseMissions,
  recordShot,
  refreshAvailability,
  shotTarget,
  takesShots,
} from './mission.ts'
export type {
  CameraView,
  LockReason,
  MissionDef,
  MissionState,
  MissionStatus,
  ShotDef,
  ShotRefusal,
  ShotVerdict,
  ShutterContext,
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
