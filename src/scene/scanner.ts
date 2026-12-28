import { create } from 'zustand'
import { scannerTuning } from '../config/exploration.ts'
import { materialScanColour } from '../game/materials.ts'
import type { ScanHit } from '../game/scanner.ts'

/**
 * The last Resource scanner pulse (G), for the labels, tagging and the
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

/** Opacity shared by the label and its ground outline. T can use a scan only while its label is up. */
export function scanOpacity(pulse: ScanPulse, hit: ScanHit, now: number): number {
  if (pulse.range <= 0) return 0
  const age = now - pulse.at
  const since = age - (hit.metres / pulse.range) * scannerTuning.sweepSeconds
  if (since < 0) return 0
  const fade = hit === pulse.hits[0]
    ? (scannerTuning.showSeconds - age) / scannerTuning.fadeSeconds
    : (scannerTuning.flashSeconds - since) / scannerTuning.flashFadeSeconds
  return Math.max(0, Math.min(1, fade))
}

export function activeScanIds(pulse: ScanPulse, now = realSeconds()): Set<string> {
  return new Set(pulse.hits.filter((hit) => scanOpacity(pulse, hit, now) > 0).map((hit) => hit.deposit.id))
}

/** The one find a pulse marks on the map (pulseScanner puts it first). */
export function markedScanHit(pulse: ScanPulse, now = realSeconds()): ScanHit | null {
  const hit = pulse.hits[0]
  return hit && scanOpacity(pulse, hit, now) > 0 ? hit : null
}

/** A hit's marker colour: its material's scan colour. */
export function scanColor(hit: ScanHit): string {
  return materialScanColour(hit.deposit.material)
}
