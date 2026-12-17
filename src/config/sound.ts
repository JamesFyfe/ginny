/**
 * Sound levels and voicing. Everything is synthesized with Web Audio, so there
 * are no sound files. Gains are linear, 0..1, before the master volume.
 *
 * Mars air is about 1% as dense as Earth's and carries high frequencies poorly,
 * so the whole mix goes through a low-pass and stays quiet. Ingenuity's real
 * recording is a soft hum near 84 Hz, the blade-pass rate at about 2,500 rpm.
 */
export const soundTuning = {
  /** Default master volume, 0..1. The menu slider changes it. */
  volume: 0.7,
  /** World sounds above this frequency are muffled by the thin air, Hz. UI and alerts skip it. */
  marsLowpassHz: 2600,

  rotor: {
    /** Blade-pass frequency at full rotor speed, Hz: two blades at about 2,540 rpm. */
    bladeHz: 84,
    /** The lower rotor runs this much faster. Kept small: a wide beat throbs and grates. */
    detune: 1.006,
    /** Hum level at full rotor speed. Level grows with rotor speed squared. Kept low so it does not drone. */
    hum: 0.1,
    /** The hum's low-pass, Hz. Low, so only the soft body comes through. */
    humLowpassHz: 200,
    /** Blade chop: filtered noise pulsed at the blade rate. Grows with power drawn. The main rotor voice. */
    chop: 0.26,
    chopCenterHz: 420,
    /** Motor whine at full speed, Hz, and its level. Only heard up close. */
    whineHz: 1180,
    whine: 0.004,
    /** Metres at which the rotor is at full level. The chase camera sits a little past this. */
    refDistance: 3,
  },

  wind: {
    /** Level at the strongest expected wind. */
    gain: 0.16,
    /** Wind speed that counts as strong, m/s. */
    strongSpeed: 7,
    /** Noise filter centre, calm to strong, Hz. */
    calmHz: 260,
    strongHz: 820,
  },

  rover: {
    /**
     * Wheels on gravel while Percy is moving: crunching noise that bumps with the
     * wheels' turn. No motor tone, which droned over the long drives.
     */
    drive: 0.06,
    /** Wheel bumps a second, and how deep they modulate the crunch, 0..1. */
    driveBumpHz: 1.4,
    driveBumpDepth: 0.45,
    /**
     * Arm servos at full joint speed: a short-lived gear whirr of pulsed, filtered noise,
     * no steady tone. Follows the arm's real motion, so it is silent while it holds still,
     * and slow creeping under armQuietBelow rad/s (a science stop's fine moves) is silent too.
     */
    arm: 0.05,
    armQuietBelow: 0.12,
    /** Joint speed that counts as full, rad/s: the cleaning pace. */
    armFullSpeed: 1.1,
    /** Centre of the whirr's noise band, slow to full speed, Hz. Its gear-tooth pulse runs at a twentieth of it. */
    armLowHz: 650,
    armHighHz: 1000,
    /** The cleaning puff of air. */
    puff: 0.2,
    refDistance: 4,
    /**
     * Mast head motors: a soft, breathy tick of gears with a faint low tone under it,
     * quieter than the arm. Slow tracking moves below mastQuietBelow rad/s make no sound,
     * so following Ginny does not drone. Hz is the gear noise's centre, slow to fast.
     */
    mast: 0.035,
    mastQuietBelow: 0.3,
    mastFullSpeed: 1.6,
    mastLowHz: 520,
    mastHighHz: 820,
    /** Relay clicks and soft electronic ticks while it sits, seconds apart, heard within tickRange metres. */
    tickSeconds: { min: 4, max: 11 },
    tickRange: 14,
  },

  /** One-shot levels. */
  shot: {
    uiClick: 0.12,
    notice: 0.1,
    shutter: 0.32,
    delivered: 0.16,
    landing: 0.5,
    crash: 0.65,
    alert: 0.12,
    warning: 0.07,
    sleep: 0.2,
    toggle: 0.09,
    roverTick: 0.09,
    roverChirp: 0.07,
  },

  /** Touchdowns slower than this make no thud; the thud is full at hardSpeed, m/s. */
  landing: { softSpeed: 0.15, hardSpeed: 2.5 },
  /** Battery fractions that sound an alert when crossed going down. */
  batteryAlerts: [0.3, 0.15] as readonly number[],
  /** Seconds between warning beeps while a landing warning shows. */
  warningInterval: 0.42,
  /** A single frame that advances the clock this far is a sleep, seconds. */
  sleepJumpSeconds: 120,
} as const

export type SoundTuning = typeof soundTuning
