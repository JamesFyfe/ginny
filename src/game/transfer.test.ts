import { describe, expect, it } from 'vitest'
import { radioTuning, type RadioConfig } from '../config/radio.ts'
import {
  beginTransfer,
  linkBytesPerSecond,
  signalBars,
  signalMaxBars,
  stepTransfer,
  transferDone,
  transferRemainingSeconds,
} from './transfer.ts'

/** Fixed numbers for the maths, so tuning the real radio does not break these. */
const cfg: RadioConfig = { nearBytesPerSecond: 80_000, falloffMetres: 15, maxRangeMetres: 280 }
const imageBytes = 1_600_000

describe('linkBytesPerSecond', () => {
  it('is 80000 at 0 m', () => {
    expect(linkBytesPerSecond(0, cfg)).toBe(80_000)
  })

  it('needs 20 s for a 1_600_000 byte image at 0 m', () => {
    const rate = linkBytesPerSecond(0, cfg)
    expect(imageBytes / rate).toBe(20)
  })

  it('is half rate at 15 m', () => {
    expect(linkBytesPerSecond(15, cfg)).toBe(40_000)
  })

  it('still links at exactly 280 m', () => {
    expect(linkBytesPerSecond(280, cfg)).toBeGreaterThan(0)
  })

  it('is zero at 281 m', () => {
    expect(linkBytesPerSecond(281, cfg)).toBe(0)
  })

  it('is zero for negative distance', () => {
    expect(linkBytesPerSecond(-1, cfg)).toBe(0)
  })
})

describe('the stock radio', () => {
  it('takes about 40 s for a photo beside Percy, and no longer at the edge of its range than it ever did', () => {
    expect(imageBytes / linkBytesPerSecond(0, radioTuning)).toBe(40)
    // The first tuning: twice as fast close up, the same far out.
    expect(linkBytesPerSecond(280, radioTuning) / linkBytesPerSecond(280, cfg)).toBeCloseTo(1, 2)
  })
})

describe('stepTransfer', () => {
  it('sends 800_000 bytes in 10 s at 0 m on a 1_600_000 byte file', () => {
    const t = beginTransfer(imageBytes)
    const next = stepTransfer(t, 10, 0, cfg)
    expect(next.bytesSent).toBe(800_000)
  })

  it('does not exceed bytesTotal', () => {
    const t = beginTransfer(imageBytes)
    const next = stepTransfer(t, 100, 0, cfg)
    expect(next.bytesSent).toBe(imageBytes)
  })

  it('adds nothing out of range', () => {
    const t = beginTransfer(imageBytes)
    const next = stepTransfer(t, 10, 300, cfg)
    expect(next.bytesSent).toBe(0)
  })

  it('does not mutate the input transfer', () => {
    const t = beginTransfer(imageBytes)
    const before = t.bytesSent
    stepTransfer(t, 10, 0, cfg)
    expect(t.bytesSent).toBe(before)
  })
})

describe('transferRemainingSeconds', () => {
  it('is 20 for a fresh 1_600_000 byte file at 0 m', () => {
    const t = beginTransfer(imageBytes)
    expect(transferRemainingSeconds(t, 0, cfg)).toBe(20)
  })

  it('is null out of range', () => {
    const t = beginTransfer(imageBytes)
    expect(transferRemainingSeconds(t, 300, cfg)).toBeNull()
  })

  it('is 0 for a finished transfer', () => {
    const t = { bytesTotal: imageBytes, bytesSent: imageBytes }
    expect(transferRemainingSeconds(t, 0, cfg)).toBe(0)
    expect(transferDone(t)).toBe(true)
  })
})

describe('signalBars', () => {
  it('is full beside the rover, fades with distance, and is zero out of range', () => {
    expect(signalBars(0, cfg)).toBe(signalMaxBars)
    const bars = [0, 20, 60, 150, 270].map((d) => signalBars(d, cfg))
    for (let i = 1; i < bars.length; i += 1) expect(bars[i]).toBeLessThanOrEqual(bars[i - 1]!)
    expect(signalBars(270, cfg)).toBeGreaterThan(0)
    expect(signalBars(cfg.maxRangeMetres + 1, cfg)).toBe(0)
  })
})
