import { describe, expect, it } from 'vitest'
import { film } from '../config/ending.ts'
import { giftId } from '../config/gift.ts'
import { flightTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign, isEnded, stepCampaign, type Campaign } from './campaign.ts'
import { filmAt, filmLength, sceneStart, wakeFromEnding, withGift } from './ending.ts'
import { advanceFlight, createFlightState, zeroFlightInput } from './flight.ts'
import { jumpToMission } from './missionJump.ts'
import { noObstacles } from './obstacles.ts'
import { fullBattery } from './power.ts'
import { clockAt, sunAt } from './time.ts'
import { flightConfigFor, isOwned, powerFor, upgrades } from './upgrades.ts'

const atTheVent = () => jumpToMission(createCampaign(), 'the-source')

describe('the film', () => {
  it('plays every scene in order and ends black', () => {
    const seen: string[] = []
    for (let t = 0; t <= filmLength + 5; t += 0.05) {
      const { scene } = filmAt(t)
      if (seen[seen.length - 1] !== scene) seen.push(scene)
    }
    expect(seen).toEqual(film.map((part) => part.scene))
    expect(filmAt(filmLength + 100)).toMatchObject({ scene: 'gone', sight: 0 })
  })

  it('fades in and out of each scene, and stays black longest at the end', () => {
    for (const part of film) {
      const start = sceneStart(part.scene)
      if (part.open === 0) {
        expect(filmAt(start + part.seconds / 2).sight).toBe(0)
        continue
      }
      expect(filmAt(start + 0.001).sight).toBeLessThan(0.01)
      expect(filmAt(start + part.seconds - 0.001).sight).toBeLessThan(0.01)
      const best = Math.max(...Array.from({ length: 100 }, (_, i) => filmAt(start + (part.seconds * i) / 100).sight))
      expect(best).toBeGreaterThan(0.95)
    }
    expect(film[film.length - 1].seconds).toBeGreaterThan(film[0].seconds)
  })
})

describe('waking on the summit', () => {
  it('finishes the last mission some sols later, in daylight, with a full battery and the science team overjoyed', () => {
    const before = { ...atTheVent(), batteryWh: 0, panelDust: 0.6 }
    expect(isEnded(before)).toBe(false)
    const after = wakeFromEnding(before)
    expect(isEnded(after)).toBe(true)
    expect(after.batteryWh).toBe(fullBattery(powerFor(after)))
    expect(after.panelDust).toBe(0)
    expect(clockAt(after.absSeconds, timeTuning).sol - clockAt(before.absSeconds, timeTuning).sol).toBeGreaterThanOrEqual(2)
    expect(sunAt(after.absSeconds, timeTuning).elevation).toBeGreaterThan(0)
    const told = after.messages.filter((item) => !before.messages.some((old) => old.id === item.id))
    expect(told).toHaveLength(1)
    expect(told[0].text).toContain('Ginny is back')
  })

  it('does not end by landing on a ledge on the way down', () => {
    const before = atTheVent()
    const landed = { ...before, landed: false, peakAgl: 40 }
    const after = stepCampaign(landed, {
      dt: 0.1, drawWatts: 0, clockRate: 1, roverDistance: 1200, agl: 0, speed: 0, rotorSpeed: 0, airborne: false, grounded: true, onPad: false,
      craft: { x: 5000, z: -1700, agl: 0 },
    } as Parameters<typeof stepCampaign>[1])
    expect(isEnded(after)).toBe(false)
  })

  it('gives the gift to games that ended before there was one, and takes it off when the ending is undone', () => {
    const ended = wakeFromEnding(atTheVent())
    const old: Campaign = { ...ended, owned: ended.owned.filter((id) => id !== giftId) }
    expect(isOwned(withGift(old), giftId)).toBe(true)
    expect(withGift(ended)).toBe(ended)
    expect(isOwned(jumpToMission(ended, 'the-source'), giftId)).toBe(false)
    expect(isOwned(withGift(atTheVent()), giftId)).toBe(false)
  })
})

describe('the gift', () => {
  const parts = upgrades.map((def) => def.id)
  const plain = flightConfigFor(flightTuning, parts)
  const gifted = flightConfigFor(flightTuning, [...parts, giftId])

  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
  function fly(config: typeof plain, input: Partial<ReturnType<typeof zeroFlightInput>>, seconds: number) {
    let state = createFlightState({ position: { x: 0, y: 300, z: 0 }, airborne: true })
    state.rotorSpeed = 0.8
    state.collective = 0.8
    let accumulator = 0
    for (let t = 0; t < seconds; t += 1 / 60) {
      const step = advanceFlight(state, { ...zeroFlightInput(), controlMode: 'assisted', ...input }, 1 / 60, accumulator, config, flat, noObstacles)
      state = step.state
      accumulator = step.accumulator
    }
    return state
  }

  it('is far faster and lasts far longer than every part together', () => {
    const speed = (config: typeof plain) => {
      const { velocity } = fly(config, { pitch: 1, collective: 0.4 }, 25)
      return Math.hypot(velocity.x, velocity.z)
    }
    const [before, after] = [speed(plain), speed(gifted)]
    expect(after).toBeGreaterThan(before * 1.8)
    expect(after).toBeLessThan(80)
    const seconds = (owned: string[], config: typeof plain) => (powerFor({ owned }).capacityWh * 3600) / config.hoverPowerWatts
    expect(seconds([...parts, giftId], gifted)).toBeGreaterThan(seconds(parts, plain) * 5)
  })

  it('still hovers hands off', () => {
    const { position, velocity } = fly(gifted, {}, 20)
    expect(Math.abs(velocity.y)).toBeLessThan(0.3)
    expect(Math.abs(position.y - 300)).toBeLessThan(40)
  })

  it('is never for sale', () => {
    expect(upgrades.some((def) => def.id === giftId)).toBe(false)
  })
})
