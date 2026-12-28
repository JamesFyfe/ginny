import { describe, expect, it } from 'vitest'
import { depositById } from '../config/deposits.ts'
import { scannerTuning } from '../config/exploration.ts'
import { createCampaign } from '../game/campaign.ts'
import { activeScanIds, markedScanHit, scanCompassMarks, type ScanPulse } from './scanner.ts'

describe('tagging by scan label', () => {
  it('follows the sweep and keeps only the marked deposit available after the flash', () => {
    const live = createCampaign()
    const marked = { deposit: depositById('pad-drift')!, metres: 100 }
    const other = { deposit: depositById('flats-glass-west')!, metres: 50 }
    const pulse: ScanPulse = { at: 50, x: 0, y: 0, z: 0, range: 100, hits: [marked, other] }
    expect(activeScanIds(pulse, pulse.at).size).toBe(0)
    const halfway = pulse.at + scannerTuning.sweepSeconds * 0.75
    expect(activeScanIds(pulse, halfway)).toEqual(new Set([other.deposit.id]))
    expect(markedScanHit(pulse, live, halfway)).toBeNull()
    const swept = pulse.at + scannerTuning.sweepSeconds + 0.1
    expect(activeScanIds(pulse, swept)).toEqual(new Set([marked.deposit.id, other.deposit.id]))
    expect(activeScanIds(pulse, swept + 25)).toEqual(new Set([marked.deposit.id, other.deposit.id]))
    const later = swept + scannerTuning.flashSeconds
    expect(activeScanIds(pulse, later)).toEqual(new Set([marked.deposit.id]))
    expect(markedScanHit(pulse, live, later)).toBeNull()
    live.analysed = ['basalt-sand']
    expect(markedScanHit(pulse, live, later)).toBe(marked)
    expect(activeScanIds(pulse, pulse.at + 110)).toEqual(new Set([marked.deposit.id]))
    const end = pulse.at + scannerTuning.showSeconds
    expect(activeScanIds(pulse, end).size).toBe(0)
    expect(markedScanHit(pulse, live, end)).toBeNull()
  })

  it('shows each active find on the compass unless it is tagged or sampled out', () => {
    const live = createCampaign()
    const sand = depositById('pad-drift')!
    const glass = depositById('flats-glass-west')!
    const pulse: ScanPulse = {
      at: 0, x: 0, y: 0, z: 0, range: 200,
      hits: [{ deposit: sand, metres: 106 }, { deposit: glass, metres: 200 }],
    }
    const marks = (now: number) => scanCompassMarks(pulse, live, sand.x, sand.z + 10, now)
    expect(marks(20)).toEqual([])
    live.analysed = ['basalt-sand', 'spherule-glass']
    expect(marks(0)).toEqual([])
    expect(marks(1)).toMatchObject([{ id: sand.id, marked: true, metres: 10, bearing: 0 }])
    expect(marks(20).map((mark) => mark.id)).toEqual([sand.id, glass.id])
    expect(marks(31)[1].opacity).toBeLessThan(1)
    expect(marks(33).map((mark) => mark.id)).toEqual([sand.id])
    expect(marks(120)).toEqual([])
    live.waypoints = [{ deposit: sand.id, color: 0 }]
    expect(marks(20)).toMatchObject([{ id: glass.id, marked: false }])
    live.deposits[glass.id] = 1
    expect(marks(20)).toEqual([])
  })
})
