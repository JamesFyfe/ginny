/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse from Ginny, from any
 * camera view, and every deposit within the fitted tier's range that still gives
 * samples is marked for a while, whether or not the player has met its material.
 * Tuning in src/config/exploration.ts (scannerTuning).
 */
import { deposits as allDeposits, depositDistance, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining } from './deposits.ts'
import { materialName } from './materials.ts'
import { formatScanRange, scanRangeFor } from './upgrades.ts'

export type ScanHit = { deposit: Deposit; metres: number }

/** Deposits a pulse from (x, z) finds with `range` metres of reach: every material, not sampled out, nearest first. */
export function scanDeposits(
  campaign: Pick<Campaign, 'deposits'>,
  x: number,
  z: number,
  range: number,
  list: readonly Deposit[] = allDeposits,
): ScanHit[] {
  if (range <= 0) return []
  const hits: ScanHit[] = []
  for (const deposit of list) {
    if (depositRemaining(campaign, deposit) <= 0) continue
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
  campaign: Pick<Campaign, 'deposits' | 'owned'>,
  x: number,
  z: number,
  now: number,
  lastPulse: number,
  crashed = false,
): ScanVerdict {
  const range = scanRangeFor(campaign.owned)
  if (range <= 0) return { ok: false, message: 'Fit a resource scanner in the workshop.' }
  if (crashed) return { ok: false, message: 'The helicopter is down.' }
  const wait = scannerCooldownLeft(now, lastPulse)
  if (wait > 0) return { ok: false, message: `Scanner recharging: ${Math.ceil(wait)} s.` }
  const hits = scanDeposits(campaign, x, z, range)
  const message = `Scan: ${scanSummary(hits.length, range, hits[0])}.`
  return { ok: true, range, hits, message }
}

/** "6 deposits within 400 m, nearest Clay at 120 m". */
export function scanSummary(count: number, range: number, nearest?: ScanHit): string {
  if (count === 0 || !nearest) return `no deposits within ${formatScanRange(range)}`
  const what = count === 1 ? '1 deposit' : `${count} deposits`
  return `${what} within ${formatScanRange(range)}, nearest ${materialName(nearest.deposit.material)} at ${Math.round(nearest.metres)} m`
}

/** The HUD's scanner line, or null without a scanner fitted. */
export type ScannerStatus = { ready: boolean; text: string }

/**
 * What the HUD says beside G: ready or recharging, and what the last pulse found
 * while its marks still show. `last` is that pulse: when, how far and what.
 */
export function scannerStatus(
  owned: readonly string[],
  now: number,
  last: { at: number; range: number; hits: readonly ScanHit[] },
): ScannerStatus | null {
  const range = scanRangeFor(owned)
  if (range <= 0) return null
  const wait = scannerCooldownLeft(now, last.at)
  const state = wait > 0 ? `recharging ${Math.ceil(wait)} s` : 'ready'
  const showing = now - last.at <= scannerTuning.showSeconds
  const detail = showing ? scanSummary(last.hits.length, last.range, last.hits[0]) : `finds deposits within ${formatScanRange(range)}`
  return { ready: wait <= 0, text: `Scanner ${state} · ${detail}` }
}

/** Real seconds until the scanner can pulse again, 0 when ready. */
export function scannerCooldownLeft(now: number, lastPulse: number): number {
  return Math.max(0, lastPulse + scannerTuning.cooldownSeconds - now)
}
