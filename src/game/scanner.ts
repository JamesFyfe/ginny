/**
 * The Resource scanner (docs/upgrades.md): G sends a pulse from Ginny, from any
 * camera view. Percy can point out an unfamiliar deposit, but only a sample
 * teaches the scanner its name and colour. The nearest match for a mission
 * stays marked longer (src/scene/ResourceScanner.tsx).
 * Hills and crater walls hide what is behind them, so climbing finds more.
 * Tuning in src/config/exploration.ts (scannerTuning).
 */
import { deposits as allDeposits, depositDistance, depositSize, type Deposit } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { mapLayout } from '../config/map.ts'
import type { Campaign } from './campaign.ts'
import { depositRemaining, depositSubject, wantedMaterials, type DepositState } from './deposits.ts'
import { finds } from './finds.ts'
import { depositName, materialFound, unknownDeposit, type MaterialHistory } from './lab.ts'
import { hiddenByGround, isOpen, missions } from './mission.ts'
import { formatScanRange, scanRangeFor } from './upgrades.ts'

type ScannerState = DepositState & MaterialHistory
const patchMissions = missions.filter((def) => def.shots.some((shot) => shot.patch))
const observations = finds.filter((find) => find.noticed)

/** A briefing is a lead even before an ordered sample step, and during analysis.
 * Fixed-site cores keep their own directions and never point at unrelated patches. */
export function scanDiscovery(campaign: ScannerState, material: string): 'known' | 'noticed' | 'hidden' {
  if (materialFound(campaign, material)) return 'known'
  if (observations.some((find) => find.noticed === material && campaign.finds.includes(find.id))) return 'noticed'
  const briefed = patchMissions.some((def) => def.sample?.material === material &&
    campaign.missions.some((state) => state.id === def.id && isOpen(state)))
  return briefed ? 'noticed' : 'hidden'
}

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

/** Deposits a pulse from `eye` finds with `range` metres of reach: known materials and leads, in sight, not sampled out, nearest first. */
export function scanDeposits(
  campaign: ScannerState,
  eye: ScanEye,
  range: number,
  list: readonly Deposit[] = allDeposits,
): ScanHit[] {
  if (range <= 0) return []
  const hits: ScanHit[] = []
  for (const deposit of list) {
    const metres = depositDistance(deposit, eye.x, eye.z)
    if (metres > range || !depositRemaining(campaign, deposit)) continue
    if (scanDiscovery(campaign, deposit.material) === 'hidden' || !depositInSight(eye, deposit)) continue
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
  campaign: ScannerState & Pick<Campaign, 'owned'>,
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
  const message = `Scan: ${scanSummary(campaign, found, range, marked)}.`
  return { ok: true, range, hits, message }
}

/** "2 basalt sand and 1 clay in sight within 100 m. Marked: clay at 60 m". `hits` nearest first. */
export function scanSummary(campaign: MaterialHistory, hits: readonly ScanHit[], range: number, marked?: ScanHit): string {
  if (hits.length === 0 || !marked) return `no matching deposits in sight within ${formatScanRange(range)}`
  const markedName = depositName(campaign, marked.deposit.material).toLowerCase()
  if (hits.length === 1) return `${markedName} at ${Math.round(marked.metres)} m`
  const counts = new Map<string, number>()
  for (const { deposit } of hits) {
    const name = depositName(campaign, deposit.material)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const parts = [...counts].map(([name, count]) =>
    `${count} ${name.toLowerCase()}${name === unknownDeposit && count > 1 ? 's' : ''}`)
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]
  return `${list} in sight within ${formatScanRange(range)}. Marked: ${markedName} at ${Math.round(marked.metres)} m`
}

/** Whether a press of G would pulse now, for the HUD's scanner line. Null without a scanner fitted. */
export function scannerReady(owned: readonly string[], now: number, lastPulse: number): boolean | null {
  return scanRangeFor(owned) > 0 ? scannerCooldownLeft(now, lastPulse) <= 0 : null
}

/** Real seconds until the scanner can pulse again, 0 when ready. */
export function scannerCooldownLeft(now: number, lastPulse: number): number {
  return Math.max(0, lastPulse + scannerTuning.cooldownSeconds - now)
}
