/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse from Ginny, from any
 * camera view, and every deposit within the fitted tier's range that still gives
 * samples and that she has a clear line to is marked for a while, whether or not the
 * player has met its material. Hills and crater walls hide what is behind them, so
 * climbing finds more.
 * Tuning in src/config/exploration.ts (scannerTuning).
 */
import { deposits as allDeposits, depositDistance, depositSize, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { mapLayout } from '../config/map.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, depositSubject, type DepositState } from './deposits.ts'
import { materialName } from './materials.ts'
import { hiddenByGround } from './mission.ts'
import { formatScanRange, scanRangeFor } from './upgrades.ts'

export type ScanHit = { deposit: Deposit; metres: number }

/** Where the scanner looks from: Ginny, world metres. */
export type ScanEye = { x: number; y: number; z: number }

/** Whether the scanner at `eye` has a clear line to the deposit: no ground, and no cave roof, in between. */
export function depositInSight(eye: ScanEye, deposit: Deposit): boolean {
  const { ceiling } = mapLayout.tube
  // The ground under a cave is its floor: the roof over the ice is not in the heights.
  if (deposit.material === 'ice' && eye.y > ceiling) return false
  return !hiddenByGround(eye, depositSubject(deposit), depositSize(deposit))
}

/** Deposits a pulse from `eye` finds with `range` metres of reach: every material, in sight, not sampled out, nearest first. */
export function scanDeposits(
  campaign: DepositState,
  eye: ScanEye,
  range: number,
  list: readonly Deposit[] = allDeposits,
): ScanHit[] {
  if (range <= 0) return []
  const hits: ScanHit[] = []
  for (const deposit of list) {
    const metres = depositDistance(deposit, eye.x, eye.z)
    if (metres > range || !depositRemaining(campaign, deposit) || !depositInSight(eye, deposit)) continue
    hits.push({ deposit, metres })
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
  campaign: DepositState & Pick<Campaign, 'owned'>,
  eye: ScanEye,
  now: number,
  lastPulse: number,
  crashed = false,
): ScanVerdict {
  const range = scanRangeFor(campaign.owned)
  if (range <= 0) return { ok: false, message: 'Fit a resource scanner in the workshop.' }
  if (crashed) return { ok: false, message: 'The helicopter is down.' }
  const wait = scannerCooldownLeft(now, lastPulse)
  if (wait > 0) return { ok: false, message: `Scanner recharging: ${Math.ceil(wait)} s.` }
  const hits = scanDeposits(campaign, eye, range)
  const message = `Scan: ${scanSummary(hits.length, range, hits[0])}.`
  return { ok: true, range, hits, message }
}

/** "3 deposits in sight within 100 m, nearest Clay at 60 m". */
export function scanSummary(count: number, range: number, nearest?: ScanHit): string {
  if (count === 0 || !nearest) return `no deposits in sight within ${formatScanRange(range)}`
  const what = count === 1 ? '1 deposit' : `${count} deposits`
  return `${what} in sight within ${formatScanRange(range)}, nearest ${materialName(nearest.deposit.material)} at ${Math.round(nearest.metres)} m`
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
  const detail = showing ? scanSummary(last.hits.length, last.range, last.hits[0]) : `finds deposits in sight within ${formatScanRange(range)}`
  return { ready: wait <= 0, text: `Scanner ${state} · ${detail}` }
}

/** Real seconds until the scanner can pulse again, 0 when ready. */
export function scannerCooldownLeft(now: number, lastPulse: number): number {
  return Math.max(0, lastPulse + scannerTuning.cooldownSeconds - now)
}
