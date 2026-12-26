/**
 * Percy's charge, the waits the board can offer, and panel dust. A visit to Percy is a
 * landing on its deck pad (roverPadTuning in rover.ts). Weather is clear air's; a dust storm (storm.ts) cuts the sun on top of it.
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
   * 10 Wh pack fills in about 35 game minutes (a little over a real minute) at midday.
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
  /**
   * Sleep-until-morning wakes this many Mars hours before Percy's drive window opens
   * (3 Mars minutes, about 6 real seconds): the sun is up and Percy is about to set off.
   */
  morningLeadHours: 0.05,
  /** "Until dark" wakes this long after the sun is down, game seconds. */
  afterDarkSeconds: 300,
  /**
   * "Until morning" is offered this many Mars hours after Percy's drive window closes
   * (about 6 real seconds): Percy has visibly stopped for the day first.
   */
  eveningDelayHours: 0.05,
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
   * Never faster than minSeconds. It eases in from the normal clock over
   * easeInSeconds and back down over easeOutSeconds (each at most easeMaxShare of the whole).
   */
  sleepAnimShortGameSeconds: 15 * 60,
  sleepAnimShortSeconds: 3,
  sleepAnimMaxSeconds: 12,
  sleepAnimMinSeconds: 1.5,
  sleepAnimEaseInSeconds: 1.6,
  sleepAnimEaseOutSeconds: 1,
  sleepAnimEaseMaxShare: 0.4,
  /**
   * Real seconds Percy's arm works on Ginny to fit any upgrade, counted from when its
   * tool reaches her. No fast-forward: the game clock runs at its usual rate meanwhile.
   */
  installSeconds: 8,
  /** Real seconds a software upgrade takes over the radio: about an install with the arm's reach. */
  uploadSeconds: 11,
  /** Real seconds the arm may take to reach her before the fitting starts anyway. */
  installReachSeconds: 14,
  /**
   * Real seconds Percy may take over collecting a sample (reach, grab, draw back) before
   * it goes into the store anyway. Longer than the arm ever needs: only a safety net.
   */
  collectTimeoutSeconds: 20,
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

/** Mission rules that are numbers (docs/missions.md). */
export const missionTuning = {
  /** An optional mission left untouched this many sols expires, so the board never piles up. */
  optionalLifeSols: 1.5,
  /** Real seconds Percy's lab takes to analyse a sample from outside a mission. A mission's goes straight to the store. */
  analysisRealSeconds: 25,
  /** Height above the ground of a site's subject for the frame check, m, unless the shot says otherwise. */
  subjectHeight: 0.5,
  /**
   * Ginny's sample arm: a telescoping rod stowed in her body. Landed, or hovering with
   * her feet at most this high (m) over the site, it reaches the ground for F.
   */
  sampleReachAgl: 0.6,
  /** A resource patch as a picture's subject, metres across (its sampling circle, config/deposits.ts). */
  patchSize: 8,
  /** Percy as a picture's subject, metres across. */
  roverSize: 3,
  /**
   * The farthest a picture of a subject counts from, m: base + perSize × its size
   * (Percy 40 m, the ventifacts 65 m, a crater 175 m), at 1× zoom.
   */
  reachMetres: { base: 25, perSize: 5 },
  /**
   * Reach and air-photo radii grow with the onboard camera's zoom to this power
   * (src/game/zoom.ts). 1: a 10 m shot counts from 40 m at 4× (Telephoto element) and
   * from 80 m at 8× (Long lens), where the subject looks just as big.
   */
  zoomReachExponent: 1,
  /** A close-up: within base + perSize × size of the subject, m, times the zoom. */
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

/**
 * Bottom-left toasts: each fades after its reading time on screen (it stays in Menu · Log),
 * about `charsPerSecond` plus `baseSeconds`, kept between the bounds.
 */
export const updateTuning = {
  baseSeconds: 3,
  charsPerSecond: 14,
  minSeconds: 6,
  maxSeconds: 40,
  /** Toasts on screen at once; the rest wait behind "+N more". */
  visible: 1,
} as const
