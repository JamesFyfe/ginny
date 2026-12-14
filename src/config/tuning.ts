/** Scene defaults. Components read this file; Leva starts from these values. */
export const sceneTuning = {
  background: '#c4a484',
  groundColor: '#8d5a3c',
  cameraFov: 50,
  cameraNear: 0.1,
  cameraFar: 200,
  cameraHeight: 8,
  cameraHeightMin: 2,
  cameraHeightMax: 40,
  cameraDistance: 16,
  groundSize: 24,
  ambientIntensity: 0.55,
  sunIntensity: 1.6,
  forceWebGL: false,
} as const

/** Mars flight constants from docs/plan.md. The flight model will import these. */
export const physics = {
  /** Surface gravity, m/s². */
  gravity: 3.72,
  /** Air density relative to Earth. Drag stays small, so braking is mostly tilt. */
  airDensityRatio: 0.01,
} as const

/** Browser save. Gameplay fields arrive in later phases. */
export const saveConfig = {
  key: 'ginny-save',
  schemaVersion: 1,
} as const
