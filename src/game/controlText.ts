/**
 * Text written for the keyboard, reworded for a gamepad while one is in use, so
 * "Press F to scoop" reads "Press □ to scoop". Copy is written once, with keys.
 */
export type PadFamily = 'playstation' | 'xbox'

/** What each key is on a gamepad, by its PlayStation name and its Xbox one. */
const padNames: Readonly<Record<string, readonly [string, string]>> = {
  P: ['✕', 'A'],
  Enter: ['✕', 'A'],
  F: ['□', 'X'],
  E: ['□', 'X'],
  C: ['△', 'Y'],
  B: ['○', 'B'],
  Z: ['○', 'B'],
  V: ['Create', 'View'],
  T: ['R3', 'RS'],
  J: ['L3', 'LS'],
  L: ['D-pad ←', 'D-pad ←'],
  G: ['D-pad →', 'D-pad →'],
  M: ['Touchpad', 'Menu'],
  R: ['Options', 'Menu'],
  K: ['Options', 'Menu'],
  // In the workshop and Resources these do something else than in flight (windowControls.ts).
  'Window Q': ['L1', 'LB'],
  'Window E': ['R1', 'RB'],
  'Window Esc': ['○', 'B'],
  'Window ↑ ↓': ['D-pad', 'D-pad'],
  Esc: ['Options', 'Menu'],
  Space: ['R2', 'RT'],
  'Left Shift': ['L2', 'LT'],
}

/** Which names to show, from the id the browser gives the gamepad. */
export function padFamily(id: string): PadFamily {
  return /playstation|dualsense|dualshock|054c/i.test(id) || /^wireless controller/i.test(id) ? 'playstation' : 'xbox'
}

/** The name of `key` for whatever is flying: itself on the keyboard (null). */
export function keyName(key: string, pad: PadFamily | null): string {
  const names = pad ? padNames[key] : undefined
  return names ? names[pad === 'playstation' ? 0 : 1] : key.replace('Window ', '')
}

const keys = '(Left Shift|Space|[A-Z])'
/** The ways the copy names a key. A capital on its own ("E" for east) is left alone. */
const mentions = [
  new RegExp(`\\b((?:[Pp]ress|[Hh]old|then) )${keys}(?![\\w'])`, 'g'),
  new RegExp(`(\\()${keys}(?=[),])`, 'g'),
  new RegExp(`(^)${keys}(?= to )`, 'g'),
  // A readout on the mission card: "P", or "4.2 m · P".
  new RegExp(`(^|· )${keys}$`, 'g'),
]

/**
 * `text` cut where it names a key, for drawing the keys as key caps: every odd part is a key,
 * by its keyboard name.
 */
export function keyParts(text: string): string[] {
  return mentions.reduce((line, mention) => line.replace(mention, '$1\n$2\n'), text).split('\n')
}

export function controlText(text: string, pad: PadFamily | null): string {
  if (!pad) return text
  const spoken = text
    .replace(/\bJ or the right mouse button/g, 'J')
    .replace(/\b(aim|[Uu]se) (with )?the mouse\b/g, (_, verb: string, by?: string) => `${verb} ${by ?? ''}the right stick`)
    .replace('or click it on the map (M)', 'or use the map (M)')
  return mentions.reduce((line, mention) => line.replace(mention, (_, before: string, key: string) => before + keyName(key, pad)), spoken)
}
