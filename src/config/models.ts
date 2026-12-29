/** NASA/JPL-Caltech models, exported in metres. Not a NASA endorsement. */

export const modelFiles = {
  ingenuity: 'models/ingenuity.glb',
  perseverance: 'models/perseverance.glb',
  /** Percy's deck pad mechanism, ours (scripts/generate-pad.py). */
  deckPad: 'models/deck_pad.glb',
  /** Ginny's belly charge socket, ours (scripts/generate-charge-port.py). */
  chargePort: 'models/charge_port.glb',
  /** The hardware of Ginny's upgrades, and Percy's Sample rack, ours (scripts/generate-upgrades.py). */
  ginnyParts: 'models/ginny_parts.glb',
  sampleRack: 'models/sample_rack.glb',
  /** The stage that lowers Percy in the opening scene, ours (scripts/generate-skycrane.py). */
  skycrane: 'models/skycrane.glb',
} as const

export function modelUrl(file: string): string {
  return `${import.meta.env.BASE_URL}${file}`
}

/** Named empties on the helicopter. Later upgrades share these origins. */
export const attachmentPoints = [
  'attach_solar',
  'attach_rotor_upper',
  'attach_rotor_lower',
  'attach_camera',
  'attach_antenna',
  'attach_battery',
  'attach_spectrometer',
  'attach_radar',
  'attach_sampler',
] as const

export const rotorNames = {
  upper: 'rotor_upper',
  lower: 'rotor_lower',
} as const

/** Parent chain from the shoulder out to the instrument turret. */
export const armJoints = [
  'arm_shoulder',
  'arm_upper',
  'arm_elbow',
  'arm_forearm',
  'arm_turret',
] as const
