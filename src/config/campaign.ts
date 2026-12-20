/**
 * Percy's charge, the waits the board can offer, and panel dust. A visit to Percy is a
 * landing on its deck pad (roverPadTuning in rover.ts). Weather stays at 1 until storms exist.
 */

import { timeTuning } from './time.ts'

export const campaignTuning = {
  /**
   * Horizontal metres from Percy's centre: landed on the ground this close, E or F says
   * to land on its pad instead (the workshop, hand-over, cleaning and charge are all there).
   */
  armRadius: 4.5,
  /**
   * Parked on Percy's deck pad with the rotors stopped, Percy shares its RTG's power
   * through the umbilical, day or night, W. The real Ingenuity charged from
   * Perseverance the same way before it was set down. With the panel, an empty
   * 10 Wh pack fills in about 35 game minutes (under 2 real minutes) at midday.
   */
  percyChargeWatts: 10,
  /**
   * Real seconds Percy's pad charger takes to rise from the hub and plug into
   * Ginny once she is parked on its pad, rotors stopped, pack not full. Percy's power
   * only flows once it is in; the scene plays the charger on the same timeline.
   */
  chargeLinkSeconds: 3,
  /**
   * With roverVisitTuning.holdForGinny: real seconds Percy waits, stopped and watching, for Ginny landed near it while she
   * is not using it: before she opens the workshop, and again after
   * she finishes (no workshop, no arm job, no charge from Percy). Then it drives on, or
   * carries on with its science stop.
   */
  besideWaitSeconds: 30,
  /** A crash restart below this charge share says so, and suggests charging before flying again. */
  restartChargeHint: 0.6,
  weather: 1,
  /** Sleeping to send files will not skip more than two sols. */
  maxWaitSeconds: timeTuning.solSeconds * 2,
  /** Sleep-until-charged runs until the pack is full; this only guards a panel that can never fill it. */
  maxChargeSeconds: timeTuning.solSeconds * 5,
  /** Sleep-until-sunrise wakes this long after the sun is up, so the panel is already charging. Game seconds (30 Mars minutes). */
  sunriseExtraSeconds: timeTuning.solSeconds / 48,
  /**
   * Mars hours before Percy's drive window closes that the sleep prompt offers
   * "until morning" (it always does with the sun down). A bit before sunset, while
   * Percy is still finishing the day's drive.
   */
  eveningLeadHours: 0.5,
  /**
   * The sleep prompt offers to skip a charge or a send only when it would take at
   * least this many real seconds awake; anything shorter is quicker to wait out.
   */
  promptMinRealSeconds: 20,
  /** Close enough to call the pack full. The taper never needs the last sliver. */
  chargedFraction: 0.995,
  /**
   * The sleep fast-forward, in real seconds: a short sleep (shortGameSeconds of
   * game time) plays over shortSeconds, a full sol or more over maxSeconds, on a
   * square-root curve between, so Percy and the sun can be seen moving.
   * Never faster than minSeconds.
   */
  sleepAnimShortGameSeconds: 15 * 60,
  sleepAnimShortSeconds: 3,
  sleepAnimMaxSeconds: 12,
  sleepAnimMinSeconds: 1.5,
  /**
   * Real seconds Percy's arm takes to fit any upgrade. No fast-forward: the
   * game clock runs at its usual rate meanwhile.
   */
  installSeconds: 6,
} as const

/**
 * The sleep time-lapse: while a sleep plays, the camera pulls out to a high
 * three-quarter view framing Percy (and Ginny when she is near it) and slowly
 * circles, so the sun crossing and Percy's drive can be seen; it eases back to
 * the normal view at wake. Metres, radians and real seconds.
 */
export const timeLapseTuning = {
  /** Sleeps that play shorter than this keep the normal view: too quick to cut away. */
  minPlaySeconds: 2.5,
  /** Real seconds to blend into and back out of the time-lapse view. */
  easeInSeconds: 1.2,
  easeOutSeconds: 1.4,
  /** Camera distance from the framed point: base, plus this share of the Percy–Ginny span. */
  baseDistance: 28,
  spanDistance: 1.1,
  maxDistance: 220,
  /** Ginny is framed with Percy while within near metres of it, fading out by far. */
  frameNear: 60,
  frameFar: 160,
  /** Height angle of the view above the framed point. */
  elevation: 0.5,
  /** Orbit speed around the framed point, rad per real second. */
  orbitRate: 0.12,
  /** How quickly the framing follows Percy, 1/s. */
  follow: 2.5,
  /** Look at this far above the ground under the framed point. */
  lookHeight: 1.2,
  /** Never below this height over the ground under the camera. */
  clearance: 4,
} as const

/**
 * Rotor wash near the ground lifts dust onto the solar panel.
 * Rate per second = perSecond · rotorSpeed² · (1 − agl / height) · (1 − dust),
 * so it is strongest spooled up on the ground and saturates as the panel coats.
 * A 30 s hover at 1.5 m adds about 0.07; a normal take-off and landing about 0.01–0.02.
 */
export const dustTuning = {
  /** Metres above ground where the wash stops reaching the panel. */
  height: 3,
  perSecond: 0.006,
  /** Panel output is 1 − panelLoss · dust: a fully coated panel gives 30%. */
  panelLoss: 0.7,
  /** Below this the HUD stays quiet about dust. */
  showAbove: 0.05,
  /** From here the HUD and the workshop flag the panel loudly: time to have Percy clean it. */
  warnAbove: 0.5,
  /**
   * Dust at which the panel art steps to its next texture: light, moderate, heavy, caked.
   * Below the first the panel shows clean.
   */
  levels: [0.05, 0.2, 0.4, 0.65],
} as const

/** Names for rover stops, for "offered at …" lines. Index is the stop number. */
export const stopNames = [
  'the pad',
  'Silt Flats',
  'the Knolls',
  'Quarry rim',
  'the Stillwater shore',
  'Kite Butte',
  'the canyon mouth',
  'the canyon head',
  'Sinter Terrace',
  'Umbra',
  'the foothills',
] as const


/** Mission rules that are numbers (docs/missions.md). */
export const missionTuning = {
  /** An optional mission left untouched this many sols expires, so the board never piles up. */
  optionalLifeSols: 1.5,
  /** Height above the ground of a site's subject for the frame check, m, unless the shot says otherwise. */
  subjectHeight: 0.5,
  /**
   * Ginny's sample arm: a telescoping rod stowed in her body. Landed, or hovering with
   * her feet at most this high (m) over the site, it reaches the ground for F.
   */
  sampleReachAgl: 0.6,
  /** Percy as a picture's subject, metres across. */
  roverSize: 3,
  /**
   * The farthest a picture of a subject counts from, m: base + perSize × its size
   * (Percy 40 m, the ventifacts 65 m, a crater 175 m), at 1× zoom.
   */
  reachMetres: { base: 25, perSize: 5 },
  /**
   * Reach and air-photo radii grow with the onboard camera's zoom to this power
   * (src/game/zoom.ts): 2× (stock) about 1.19×, 4× (Camera II) about 1.41×.
   */
  zoomReachExponent: 0.25,
  /** A close-up: within base + perSize × size of the subject, m. */
  closeUpMetres: { base: 4, perSize: 1 },
  /**
   * The whole subject fits in from this many of its sizes away: 1 / (2 tan 25°),
   * for the onboard camera's 50° lens.
   */
  wholePerSize: 1.07,
  /**
   * In the picture: the subject's middle within the frame cone, give or take this
   * share of its own angular radius (a close-up of a big thing need not be centred).
   */
  edgeShare: 0.5,
  /** Line of sight: test the ground every this many metres along the line to the subject. */
  sightStepMetres: 2,
  /** The ground may rise this far above the line to the subject before it hides it, m. */
  sightSlackMetres: 0.3,
} as const

/** Bottom-left updates: each clears itself after this many real seconds on screen (it stays in Menu · Log). */
export const updateTuning = {
  expireSeconds: 20,
} as const
