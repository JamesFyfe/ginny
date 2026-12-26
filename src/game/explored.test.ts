import { describe, expect, it } from 'vitest'
import { exploreTuning } from '../config/exploration.ts'
import { campaignFromSave, createCampaign, exploreAt } from './campaign.ts'
import {
  decodeMask,
  emptyMask,
  encodeMask,
  exploreGrid,
  exploredShare,
  isExplored,
  maskBytes,
  revealAround,
  revealCircle,
  revealRadius,
  startMask,
} from './explored.ts'
import { saveFromCampaign } from '../state/save.ts'

describe('explored mask', () => {
  it('is compact: a bit per 25 m cell over the meshed world', () => {
    expect(exploreGrid.cell).toBe(25)
    expect(maskBytes()).toBeLessThan(16_000)
    expect(encodeMask(emptyMask()).length).toBeLessThan(22_000)
  })

  it('reveals a circle, and gives the same array back when nothing new is seen', () => {
    const empty = emptyMask()
    const seen = revealCircle(empty, 1000, -1000, 100)
    expect(seen).not.toBe(empty)
    expect(isExplored(empty, 1000, -1000)).toBe(false)
    expect(isExplored(seen, 1000, -1000)).toBe(true)
    expect(isExplored(seen, 1080, -1000)).toBe(true)
    expect(isExplored(seen, 1140, -1000)).toBe(false)
    expect(revealCircle(seen, 1000, -1000, 60)).toBe(seen)
    expect(revealCircle(seen, Number.NaN, 0, 60)).toBe(seen)
  })

  it('sees farther from higher up, to a cap', () => {
    expect(revealRadius(0)).toBe(exploreTuning.groundRadius)
    expect(revealRadius(-5)).toBe(exploreTuning.groundRadius)
    expect(revealRadius(100)).toBeCloseTo(exploreTuning.groundRadius + 100 * exploreTuning.perMetreAgl)
    expect(revealRadius(5000)).toBe(exploreTuning.maxRadius)
    const low = revealAround(emptyMask(), 2000, -1500, 0)
    const high = revealAround(emptyMask(), 2000, -1500, 120)
    expect(exploredShare(high)).toBeGreaterThan(exploredShare(low) * 5)
  })

  it('starts with the ground round the pad', () => {
    const mask = startMask()
    expect(isExplored(mask, 0, 0)).toBe(true)
    expect(isExplored(mask, 0, -exploreTuning.startRadius + 30)).toBe(true)
    expect(isExplored(mask, 2000, -1500)).toBe(false)
    expect(createCampaign().explored).toEqual(mask)
  })

  it('round-trips through base64 and rejects what does not fit', () => {
    const mask = revealCircle(revealCircle(startMask(), 3000, -1700, 400), -1200, -600, 90)
    const text = encodeMask(mask)
    expect(decodeMask(text)).toEqual(mask)
    expect(decodeMask(text.slice(4))).toBeNull()
    expect(decodeMask(`!${text.slice(1)}`)).toBeNull()
    expect(decodeMask(undefined)).toBeNull()
    // A save from before the map grew 500 m east keeps every cell where it was.
    const narrower = { ...exploreGrid, cols: exploreGrid.cols - 20 }
    const old = revealCircle(emptyMask(narrower), 1200, -900, 200, narrower)
    expect(decodeMask(encodeMask(old))).toEqual(revealCircle(emptyMask(), 1200, -900, 200))
  })

  it('is saved with the campaign, and an older save starts from the pad and Percy', () => {
    const flown = exploreAt(createCampaign(), 2500, -1600, 80)
    expect(exploreAt(flown, 2500, -1600, 80)).toBe(flown)
    const back = campaignFromSave(saveFromCampaign(flown))
    expect(isExplored(back.explored, 2500, -1600)).toBe(true)
    const older = campaignFromSave({ ...saveFromCampaign(flown), explored: undefined })
    expect(isExplored(older.explored, 2500, -1600)).toBe(false)
    expect(isExplored(older.explored, 0, 0)).toBe(true)
  })
})
