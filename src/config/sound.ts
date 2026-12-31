/**
 * Sound levels and voicing. Everything here is synthesized with Web Audio, so
 * there are no sound files; only the music is recorded (config/songs.ts). Gains are linear, 0..1, before the master volume.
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
    /**
     * The lower rotor runs this much faster. The two tones beat slowly against each other,
     * the soft wobble of a real multirotor. Kept small: a wide beat throbs and grates.
     */
    detune: 1.02,
    /**
     * Blade-pass harmonics, fundamental first, for the tonal buzz that is the main rotor voice.
     * The 2nd to 4th lead, so it reads as a drone's buzz rather than a bass drone or a hiss.
     */
    harmonics: [0.55, 1, 0.8, 0.6, 0.42, 0.3, 0.2, 0.14, 0.1, 0.07, 0.05, 0.035] as readonly number[],
    /** Buzz level at full rotor speed. Grows with rotor speed squared, a little with load. */
    hum: 0.085,
    /** The buzz's low-pass, Hz: keeps the upper harmonics soft so it does not rasp. */
    humLowpassHz: 1300,
    /** Flight controllers trim motor speed constantly: how far each rotor's pitch wanders, cents. */
    jitterCents: 14,
    /**
     * Blade air: a little filtered noise pulsed at the blade rate, rising with power drawn.
     * Kept well under the buzz; a loud broad hiss sounded like a leaf blower.
     */
    chop: 0.2,
    chopCenterHz: 300,
    /** Motor whine at full speed, Hz, and its level. Only heard up close. */
    whineHz: 1180,
    whine: 0.006,
    /** Metres at which the rotor is at full level. The chase camera sits a little past this. */
    refDistance: 3,
  },

  /**
   * No steady wind bed (it read as constant noise): wind comes as occasional gusts that
   * swell and fade. Stronger wind brings them more often and louder.
   */
  wind: {
    /** A gust's peak level at the strongest expected wind. */
    gain: 0.14,
    /** Wind speed that counts as strong, m/s. */
    strongSpeed: 7,
    /** Noise filter centre, calm to strong, Hz. The gust's swell opens it further. */
    calmHz: 240,
    strongHz: 700,
    /** Seconds between gusts: calm air, strong wind. Randomised around these. */
    gapSeconds: { calm: 38, strong: 14 },
    /** Gust length, seconds. */
    gustSeconds: { min: 3, max: 6.5 },
    /** A dust storm roars without a break: its level at full strength, and how far its gusts swing that. */
    stormGain: 0.42,
    stormSwing: 0.3,
    stormHz: 950,
  },

  /**
   * The dust devil roars without a break, in uneven gusts, louder and brighter the nearer it
   * is. Well over the rotors when Ginny is close, about as loud as a dust storm.
   */
  devil: {
    /** Level right beside the column. */
    gain: 0.42,
    /** The roar and the gust that throws Ginny are squeezed under this together, so they are loud without crackling. */
    ceiling: 0.85,
    /** Full within this many metres of the column's side, and gone at `reach`. A higher `falloff` drops sooner. */
    near: 4,
    reach: 320,
    falloff: 3.5,
    /** The roar's low-pass, Hz: a far rumble, and beside it. */
    farHz: 220,
    nearHz: 1100,
    /** How far slow gusts and quick flutter swing its level, and slow gusts its brightness, as shares. */
    gusts: 0.4,
    flutter: 0.25,
    brighten: 0.5,
    /** How much of the wind's hollow howl is in it, and round what pitch, Hz. */
    howl: 0.5,
    howlHz: 420,
  },

  rover: {
    /**
     * Wheels on sand while Percy is moving: a soft rolling rumble with sand grains crunching
     * under it. Steady while it drives, easing in and out, with no rhythmic swell (that whooshed).
     */
    drive: 0.05,
    /** Share of the drive level that is the low rolling rumble; the rest is crunch. */
    driveRumble: 0.35,
    /** Seconds the drive sound eases in and out, and how long it holds between the campaign's steps. */
    driveEase: 0.45,
    driveHold: 1.6,
    /**
     * Arm servos at full joint speed: a soft geared motor tone with a little gear-tooth grit,
     * short-lived. Follows the arm's real motion, so it is silent while it holds still,
     * and slow creeping under armQuietBelow rad/s (a science stop's fine moves) is silent too.
     */
    arm: 0.04,
    armQuietBelow: 0.12,
    /** Joint speed that counts as full, rad/s. Jobs on Ginny run past it, at full tone. */
    armFullSpeed: 1.1,
    /** Motor tone, slow to full speed, Hz. The gear grit sits three times higher. */
    armLowHz: 190,
    armHighHz: 290,
    /** Fitting an upgrade: welder crackle in irregular bursts, with a faint electric buzz. */
    weld: 0.07,
    /** Seconds a weld burst lasts, and the gaps between them. */
    weldOn: { min: 0.35, max: 1.5 },
    weldOff: { min: 0.25, max: 1.1 },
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
  /** The winch's little motor: higher as it turns faster, and lower and louder with a load going up. */
  winch: {
    level: 0.05,
    refDistance: 3,
    lowHz: 90,
    highHz: 210,
    /** Line speed for the top note, m/s. */
    fullSpeed: 1.9,
    /** How much of the note a full load takes off it, winding in. */
    strain: 0.25,
    /** A knock softer than this, m/s, is not heard; this one is as loud as it gets. */
    knockFrom: 0.8,
    knockFull: 7,
  },

  /**
   * The tone on Ginny's radio (docs/story.md, src/config/tone.ts): a low pure note that beats
   * out of a wash of static. It comes through the headset, so the thin air does not muffle it.
   */
  tone: {
    /** The note, Hz, the same as in the ending, and the share of its octave that small speakers can carry. */
    hz: 196,
    overtone: 0.22,
    /** Levels of the clean note at full strength, and of the static round a poor one. */
    level: 0.22,
    static: 0.09,
    /** The static's centre, Hz. */
    staticHz: 780,
    /** Parked on in one place it sinks into the background: to this share, over this many seconds, after a while. */
    settled: 0.3,
    settleAfter: 40,
    settleOver: 25,
  },

  /** One-shot levels. */
  shot: {
    uiClick: 0.12,
    notice: 0.1,
    shutter: 0.32,
    record: 0.18,
    delivered: 0.16,
    landing: 0.5,
    crash: 0.65,
    alert: 0.12,
    warning: 0.07,
    storm: 0.13,
    sleep: 0.2,
    impact: 0.9,
    boost: 0.22,
    touchdown: 0.6,
    bridleCut: 0.3,
    thrown: 0.75,
    short: 0.4,
    toggle: 0.09,
    waypoint: 0.13,
    waypointOff: 0.07,
    radarPing: 0.05,
    roverTick: 0.09,
    roverChirp: 0.07,
  },

  /** The skycrane's engines: level right beside them, the distance that holds to, m, and how open the roar is near and far, Hz. */
  engines: { gain: 0.6, refDistance: 14, nearHz: 900, farHz: 190 },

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

/** The ending's film (src/audio/filmSound.ts). */
export const filmSoundTuning = {
  /** Overall, under the master volume. */
  level: 0.8,
  /** Seconds the caves and rooms ring for. */
  echo: 2.6,
  /** Low-pass with Ginny's sight gone and with it clear, Hz. */
  asleepHz: 170,
  awakeHz: 9000,
  /** The beds under it all. */
  beds: { cave: 0.16, ship: 0.05, tone: 0.09, machine: 0.05, change: 0.045, fault: 0.035 },
  /** Notes the parts ring with as they go back on, Hz. */
  chord: [196, 293.7, 392, 440, 587.3, 659.3, 784, 1174.7],
} as const
