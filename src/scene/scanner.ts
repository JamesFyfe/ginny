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

/** Real seconds since the sweep reached `hit`, or null before it does. */
export function scanHitAge(pulse: ScanPulse, hit: ScanHit, now = realSeconds()): number | null {
  if (pulse.range <= 0) return null
  const age = now - pulse.at - (hit.metres / pulse.range) * scannerTuning.sweepSeconds
  return age >= 0 ? age : null
}

/** The one find a pulse marks, the nearest to Ginny when it went out, while its mark shows. */
export function markedScanHit(pulse: ScanPulse, now = realSeconds()): ScanHit | null {
  const hit = pulse.hits[0]
  if (!hit || now - pulse.at > scannerTuning.showSeconds) return null
  return scanHitAge(pulse, hit, now) == null ? null : hit
}

/** A hit's marker colour: its material's. */
export function scanColor(hit: ScanHit): string {
  return materialById(hit.deposit.material)?.colour ?? scannerTuning.color
}
