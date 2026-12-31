/**
 * The meteorite that lands near Percy in the foothills (docs/missions.md, "The meteorite"):
 * when it falls, how the fall plays out, and what it leaves. The rules are in
 * src/game/meteorite.ts, the picture in src/scene/Meteorite.tsx. Times are real seconds.
 */
export const meteoriteTuning = {
  /** The mission it opens and the find that opens it (src/content). */
  mission: 'a-new-crater',
  find: 'meteorite',
  /** Where it lands, and where the piece of it lies (src/config/sites.ts). */
  site: 'impact',
  pieceSite: 'impact-piece',
  /** The material of the piece: the only one in the game. */
  material: 'pallasite',
  /** Only with the sun at least this far under the horizon, degrees: the sky is dark. */
  sunBelow: 7,
  /** From the event being due to the impact: time to wake, look round and be told. */
  lead: 16,
  /** How long the fireball burns before it hits. */
  burn: 8,
  /** From the impact to the mission opening: the flash, the thump and the dust come first. */
  missionAfter: 7,
  /** Never with Ginny this near the spot, m. */
  clearOf: 150,
  /** Speed of sound in the cold thin air, m/s. The thump comes late by it, up to `latest` seconds. */
  soundSpeed: 240,
  latest: 8,
}

/** What the fall looks like. */
export const meteoriteLook = {
  /** Where the fireball lights up, m from the impact: from Percy it comes down across the west. */
  from: { x: -3500, y: 3800, z: -3000 },
  /** Its glow on the ground, as a share of full daylight, and the flash at the impact. */
  glow: 0.3,
  flash: 1.5,
  flashSeconds: 0.9,
  /** Crater, m: radius to the crest of the rim, how high the rim stands, and how far its slope runs out. */
  crater: { radius: 2.1, rim: 0.5, skirt: 2.8 },
  /** The dark streaks thrown out across the dust, m from the middle. */
  streaks: { count: 17, reach: 62 },
  /**
   * The dust cloud: how tall and wide it grows, m, how fast it drifts, m/s, how long it stands,
   * its colour, and the least light on it by night, noon being 1.
   */
  cloud: { height: 130, radius: 30, drift: 0.35, seconds: 420, fade: 200, color: '#cc9570', night: 0.07 },
}
