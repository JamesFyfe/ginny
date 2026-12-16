/**
 * Dust and gas puffs. Colours are linear-ish RGB, 0..1. Rotor wash is the dust
 * Ginny kicks up near the ground; the rest belong to Percy's arm.
 */
export const particleTuning = {
  maxParticles: 1400,
  /** Mars regolith in sunlight. */
  dust: { r: 0.66, g: 0.45, b: 0.31 },
  rotorWash: {
    /** Metres above ground where the downwash stops lifting dust. A little above the panel-dust height. */
    height: 4,
    /** Puffs per second at full rotor speed on the ground. */
    rate: 95,
    /** Radius of the ring the puffs start on, metres, and its spread. */
    ring: 0.35,
    ringSpread: 0.55,
    /** Outward speed at full strength, m/s, and its spread. */
    speed: 2.6,
    speedSpread: 1.6,
    lift: 0.55,
    life: 1.6,
    lifeSpread: 0.9,
    size: 0.28,
    grow: 2.6,
    alpha: 0.2,
    drag: 1.3,
  },
  /** The arm's compressed-gas jet: faint and fast. */
  airJet: { rate: 90, speed: 7, size: 0.035, grow: 5, alpha: 0.14, colour: { r: 0.92, g: 0.9, b: 0.86 } },
  /** Dust blown off Ginny's panel. Per second at a fully coated panel. */
  panelDust: { rate: 110, speed: 1.6, size: 0.05, grow: 3.2, alpha: 0.38, life: 1.6 },
  /** Grit from the abrasion tool and the drill. */
  rockDust: { rate: 18, speed: 0.35, size: 0.05, grow: 3, alpha: 0.35, life: 2 },
} as const
