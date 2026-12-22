import { create } from 'zustand'
import { scannerTuning } from '../config/exploration.ts'
import { materialById } from '../game/materials.ts'
import type { ScanHit } from '../game/scanner.ts'

/**
 * The last Resource scanner pulse (G), for the world rings, the compass and the
 * map. Real seconds (performance.now), not the game clock, and not saved.
 */
export type ScanPulse = {
  /** Real seconds the pulse went out. -Infinity before the first. */
  at: number
  x: number
  /** Height the ring sweeps at, world metres. */
  y: number
  z: number
  range: number
  hits: ScanHit[]
}

export const useScanner = create<ScanPulse>(() => ({ at: Number.NEGATIVE_INFINITY, x: 0, y: 0, z: 0, range: 0, hits: [] }))

export function realSeconds(): number {
  return performance.now() / 1000
}

/** The hits still shown at real time `now`: each after the sweep reaches it, until showSeconds have passed. */
export function shownScanHits(pulse: ScanPulse, now = realSeconds()): ScanHit[] {
  const age = now - pulse.at
  if (age < 0 || age > scannerTuning.showSeconds || pulse.range <= 0) return []
  return pulse.hits.filter((hit) => age >= (hit.metres / pulse.range) * scannerTuning.sweepSeconds)
}

/** A hit's marker colour: its material's. */
export function scanColor(hit: ScanHit): string {
  return materialById(hit.deposit.material)?.colour ?? scannerTuning.color
}
