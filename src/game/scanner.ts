/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse from Ginny, from any
 * camera view, and finds every deposit within the fitted tier's range that still gives
 * samples and that she has a clear line to, whether or not the player has met its
 * material. Each is named in its own colour; the nearest one, of the material a mission
 * wants if there is any, stays marked for a while (src/scene/ResourceScanner.tsx).
 * Hills and crater walls hide what is behind them, so climbing finds more.
 * Tuning in src/config/exploration.ts (scannerTuning).
 */
import { deposits as allDeposits, depositDistance, depositSize, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { mapLayout } from '../config/map.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, depositSubject, wantedMaterials, type DepositState } from './deposits.ts'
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
  const found = scanDeposits(campaign, eye, range)
  const wanted = wantedMaterials(campaign.missions)
  const marked = found.find((hit) => wanted.includes(hit.deposit.material)) ?? found[0]
  // The marked one goes first.
  const hits = marked ? [marked, ...found.filter((hit) => hit !== marked)] : found
  const message = `Scan: ${scanSummary(found, range, marked)}.`
  return { ok: true, range, hits, message }
}

/** "2 basalt sand and 1 clay in sight within 150 m. Marked: clay at 60 m". `hits` nearest first. */
export function scanSummary(hits: readonly ScanHit[], range: number, marked?: ScanHit): string {
  if (hits.length === 0 || !marked) return `no deposits in sight within ${formatScanRange(range)}`
  const counts = new Map<string, number>()
  for (const { deposit } of hits) counts.set(deposit.material, (counts.get(deposit.material) ?? 0) + 1)
  const parts = [...counts].map(([material, count]) => `${count} ${materialName(material).toLowerCase()}`)
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]
  return `${list} in sight within ${formatScanRange(range)}. Marked: ${materialName(marked.deposit.material).toLowerCase()} at ${Math.round(marked.metres)} m`
}

/** Whether a press of G would pulse now, for the HUD's scanner line. Null without a scanner fitted. */
export function scannerReady(owned: readonly string[], now: number, lastPulse: number): boolean | null {
  return scanRangeFor(owned) > 0 ? scannerCooldownLeft(now, lastPulse) <= 0 : null
}

/** Real seconds until the scanner can pulse again, 0 when ready. */
export function scannerCooldownLeft(now: number, lastPulse: number): number {
  return Math.max(0, lastPulse + scannerTuning.cooldownSeconds - now)
}
