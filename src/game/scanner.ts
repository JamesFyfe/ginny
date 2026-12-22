/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse from Ginny, and every
 * deposit within the fitted tier's range whose material the player already knows
 * (found, or identified by tagging) and that still gives samples is marked for a
 * while. It never reveals a material the player has not met. Tuning in
 * src/config/exploration.ts (scannerTuning).
 */
import { deposits as allDeposits, depositDistance, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining } from './deposits.ts'
import { materialFound } from './lab.ts'
import { materialIds } from './materials.ts'
import { scanRangeFor } from './upgrades.ts'
import { materialIdentified } from './waypoints.ts'

type KnowsMaterials = Pick<Campaign, 'store' | 'analysed' | 'depositsAnalysed' | 'finds' | 'identified'>

/** Materials the scanner can look for: found (sampled, analysed, in store, or Percy's find) or tagged from the camera. */
export function knownMaterials(campaign: KnowsMaterials): Set<string> {
  return new Set(materialIds.filter((id) => materialIdentified(campaign, id, materialFound(campaign, id))))
}

export type ScanHit = { deposit: Deposit; metres: number }

/** Deposits a pulse from (x, z) finds with `range` metres of reach: known material, not sampled out, nearest first. */
export function scanDeposits(
  campaign: KnowsMaterials & Pick<Campaign, 'deposits'>,
  x: number,
  z: number,
  range: number,
  list: readonly Deposit[] = allDeposits,
): ScanHit[] {
  if (range <= 0) return []
  const known = knownMaterials(campaign)
  const hits: ScanHit[] = []
  for (const deposit of list) {
    if (!known.has(deposit.material) || depositRemaining(campaign, deposit) <= 0) continue
    const metres = depositDistance(deposit, x, z)
    if (metres <= range) hits.push({ deposit, metres })
  }
  return hits.sort((a, b) => a.metres - b.metres)
}

export type ScanVerdict =
  | { ok: true; range: number; hits: ScanHit[]; message: string }
  | { ok: false; message: string }

/**
 * G: a pulse now, at real time `now` (seconds), after the last at `lastPulse`.
 * Refused without a scanner, while it recharges, or with the craft down.
 */
export function pulseScanner(
  campaign: KnowsMaterials & Pick<Campaign, 'deposits' | 'owned'>,
  x: number,
  z: number,
  now: number,
  lastPulse: number,
  crashed = false,
): ScanVerdict {
  const range = scanRangeFor(campaign.owned)
  if (range <= 0) return { ok: false, message: 'No resource scanner fitted. Percy can build one at its workshop.' }
  if (crashed) return { ok: false, message: 'The helicopter is down.' }
  const wait = scannerCooldownLeft(now, lastPulse)
  if (wait > 0) return { ok: false, message: `Scanner recharging: ${Math.ceil(wait)} s.` }
  if (knownMaterials(campaign).size === 0) {
    return { ok: false, message: 'The scanner has nothing to look for yet: find or tag a material first.' }
  }
  const hits = scanDeposits(campaign, x, z, range)
  const message =
    hits.length === 0
      ? `Scan: no known deposits within ${range} m.`
      : `Scan: ${hits.length} known ${hits.length === 1 ? 'deposit' : 'deposits'} within ${range} m, nearest ${Math.round(hits[0].metres)} m.`
  return { ok: true, range, hits, message }
}

/** Real seconds until the scanner can pulse again, 0 when ready. */
export function scannerCooldownLeft(now: number, lastPulse: number): number {
  return Math.max(0, lastPulse + scannerTuning.cooldownSeconds - now)
}
