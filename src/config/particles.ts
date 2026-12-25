/**
 * Dust and gas puffs. Colours are linear-ish RGB, 0..1. Rotor wash is the dust
 * Ginny kicks up near the ground; the rest belong to Percy's arm.
 */
export const particleTuning = {
  maxParticles: 1400,
  /** Mars regolith in sunlight. */
  dust: { r: 0.6, g: 0.335, b: 0.18 },
  /** Ginny's downwash near the ground (scene/rotorWash.ts): a sheet of dust racing out along it, and puffs rolling up off its edge. */
  rotorWash: {
    /** Metres above ground where the downwash stops lifting dust. A little above the panel-dust height. */
    height: 4.5,
    /** Puffs per second at full rotor speed on the ground. Few and large: what costs is the screen they cover. */
    rate: 34,
    /** Radius of the ring the puffs start on, metres, and its spread. */
    ring: 0.55,
    ringSpread: 0.75,
    /** Outward speed at full strength, m/s, and its spread. */
    speed: 4.2,
    speedSpread: 2.6,
    /** Upward speed, m/s, and the acceleration as the flow curls up, m/s². */
    lift: 0.22,
    rise: 0.16,
    life: 1.3,
    lifeSpread: 1.7,
    size: 0.62,
    grow: 2.9,
    alpha: 0.38,
    drag: 1.9,
    /** Height of a puff as a share of its width: it hugs the ground. */
    flat: 0.5,
    sheet: {
      /** Radius of the sheet at full strength, m. */
      radius: 3.4,
      /** Height over the ground, m. */
      lift: 0.05,
      /** Outward speed of its streaks, m/s. */
      speed: 5,
      alpha: 0.5,
    },
  },
  /** The arm's compressed-gas jet: faint and fast. */
  airJet: { rate: 90, speed: 7, size: 0.035, grow: 5, alpha: 0.14, colour: { r: 0.92, g: 0.9, b: 0.86 } },
  /** Dust blown off Ginny's panel. Per second at a fully coated panel. */
  panelDust: { rate: 110, speed: 1.6, size: 0.05, grow: 3.2, alpha: 0.38, life: 1.6 },
  /** Grit from the abrasion tool and the drill: many faint puffs, so they run together as a haze. */
  rockDust: { rate: 46, speed: 0.35, size: 0.05, grow: 6, alpha: 0.1, life: 1.8 },
  /** Cuttings blown off the rock between rounds of the drill. */
  clearing: { rate: 95, speed: 1.5, size: 0.05, grow: 6, alpha: 0.17, life: 1 },
  /** Off the ground as Ginny's scoop or drill takes a sample. */
  sampleDust: { rate: 40, speed: 0.22, size: 0.04, grow: 5, alpha: 0.16, life: 0.9 },
  /** Dust off Percy's treads: a faint trail rolling, thrown back harder when a wheel slips. */
  wheelDust: { speed: 0.12, slipSpeed: 1.1, lift: 0.08, slipLift: 0.9, life: 1.5, size: 0.14, grow: 2.6, alpha: 0.13 },
} as const
