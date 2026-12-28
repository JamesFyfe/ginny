import { describe, expect, it } from 'vitest'
import { depositById } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { activeScanIds, markedScanHit, type ScanPulse } from './scanner.ts'

describe('tagging by scan label', () => {
  it('follows the sweep and keeps only the marked deposit available after the flash', () => {
    const marked = { deposit: depositById('pad-drift')!, metres: 150 }
    const other = { deposit: depositById('flats-glass-west')!, metres: 75 }
    const pulse: ScanPulse = { at: 50, x: 0, y: 0, z: 0, range: 150, hits: [marked, other] }
    expect(activeScanIds(pulse, pulse.at).size).toBe(0)
    const halfway = pulse.at + scannerTuning.sweepSeconds * 0.75
    expect(activeScanIds(pulse, halfway)).toEqual(new Set([other.deposit.id]))
    expect(markedScanHit(pulse, halfway)).toBeNull()
    const swept = pulse.at + scannerTuning.sweepSeconds + 0.1
    expect(activeScanIds(pulse, swept)).toEqual(new Set([marked.deposit.id, other.deposit.id]))
    expect(activeScanIds(pulse, swept + 25)).toEqual(new Set([marked.deposit.id, other.deposit.id]))
    const later = swept + scannerTuning.flashSeconds
    expect(activeScanIds(pulse, later)).toEqual(new Set([marked.deposit.id]))
    expect(markedScanHit(pulse, later)).toBe(marked)
    expect(activeScanIds(pulse, pulse.at + 110)).toEqual(new Set([marked.deposit.id]))
    const end = pulse.at + scannerTuning.showSeconds
    expect(activeScanIds(pulse, end).size).toBe(0)
    expect(markedScanHit(pulse, end)).toBeNull()
  })
})
