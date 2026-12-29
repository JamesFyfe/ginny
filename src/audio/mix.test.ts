import { describe, expect, it } from 'vitest'
import { soundTuning } from '../config/sound.ts'
import { armMix, batteryAlert, devilMix, distanceGain, gustEnvelope, gustGap, landingStrength, mastMix, rotorMix, toneMix, winchMix, windMix, windStrength } from './mix.ts'

describe('distanceGain', () => {
  it('is full inside the reference distance and falls off past it', () => {
    expect(distanceGain(0, 3)).toBe(1)
    expect(distanceGain(3, 3)).toBe(1)
    expect(distanceGain(6, 3)).toBeCloseTo(0.5)
    expect(distanceGain(300, 3)).toBeCloseTo(0.01)
  })
})

describe('rotorMix', () => {
  it('is silent with the rotors stopped', () => {
    const mix = rotorMix(0, 0, 1)
    expect(mix.hum).toBe(0)
    expect(mix.chop).toBe(0)
    expect(mix.whine).toBe(0)
  })

  it('reaches the blade-pass frequency at full speed', () => {
    expect(rotorMix(1, 1, 1).hz).toBeCloseTo(soundTuning.rotor.bladeHz)
  })

  it('gets louder with rotor speed and load, quieter with distance', () => {
    expect(rotorMix(0.9, 0.5, 3).hum).toBeGreaterThan(rotorMix(0.5, 0.5, 3).hum)
    expect(rotorMix(0.9, 0.9, 3).chop).toBeGreaterThan(rotorMix(0.9, 0.2, 3).chop)
    expect(rotorMix(0.9, 0.5, 30).hum).toBeLessThan(rotorMix(0.9, 0.5, 3).hum)
  })
})

describe('wind gusts', () => {
  it('is silent between gusts and rises with the gust and the wind', () => {
    expect(windMix(0.8, 0).gain).toBe(0)
    expect(windMix(0.8, 1).gain).toBeGreaterThan(windMix(0.8, 0.3).gain)
    expect(windMix(0.9, 1).gain).toBeGreaterThan(windMix(0.2, 1).gain)
    expect(windMix(0.9, 1).hz).toBeGreaterThan(windMix(0.2, 1).hz)
  })

  it('swells and fades smoothly over a gust', () => {
    expect(gustEnvelope(0, 4)).toBe(0)
    expect(gustEnvelope(4, 4)).toBe(0)
    expect(gustEnvelope(4 / 3, 4)).toBeCloseTo(1)
    expect(gustEnvelope(0.4, 4)).toBeLessThan(gustEnvelope(1, 4))
    expect(gustEnvelope(3.5, 4)).toBeLessThan(gustEnvelope(2.5, 4))
  })

  it('comes more often in strong wind', () => {
    expect(gustGap(1, 0.5)).toBeLessThan(gustGap(0, 0.5))
  })

  it('feels weaker where less of the wind reaches the craft', () => {
    expect(windStrength(6, 0.45)).toBeLessThan(windStrength(6, 1))
    expect(windStrength(100, 1)).toBe(1)
  })
})

describe('armMix', () => {
  it('is silent while the arm holds still or only creeps', () => {
    expect(armMix(0, 1).level).toBe(0)
    expect(armMix(soundTuning.rover.armQuietBelow, 1).level).toBe(0)
  })

  it('gets louder and higher as the joints turn faster, and quieter with distance', () => {
    const slow = armMix(0.3, 2)
    const fast = armMix(1.1, 2)
    expect(fast.level).toBeGreaterThan(slow.level)
    expect(fast.hz).toBeGreaterThan(slow.hz)
    expect(fast.hz).toBeCloseTo(soundTuning.rover.armHighHz)
    expect(armMix(1.1, 40).level).toBeLessThan(fast.level)
  })
})

describe('landingStrength', () => {
  it('makes no thud for a feather-light touchdown', () => {
    expect(landingStrength(0.05)).toBe(0)
  })

  it('grows with closing speed up to full', () => {
    expect(landingStrength(1)).toBeGreaterThan(landingStrength(0.4))
    expect(landingStrength(10)).toBe(1)
  })
})

describe('batteryAlert', () => {
  it('fires once as each threshold is crossed going down', () => {
    expect(batteryAlert(0.31, 0.29, [0.3, 0.15])).toBe(0)
    expect(batteryAlert(0.16, 0.14, [0.3, 0.15])).toBe(1)
    expect(batteryAlert(0.29, 0.28, [0.3, 0.15])).toBe(-1)
  })

  it('ignores charging back up', () => {
    expect(batteryAlert(0.14, 0.31, [0.3, 0.15])).toBe(-1)
  })

  it('sounds the most urgent alert for a big drop', () => {
    expect(batteryAlert(0.5, 0.1, [0.3, 0.15])).toBe(1)
  })
})

describe('mastMix', () => {
  it('is silent while the head holds still and rises in pitch as it turns faster', () => {
    expect(mastMix(0, 2).level).toBe(0)
    expect(mastMix(soundTuning.rover.mastQuietBelow, 2).level).toBe(0)
    expect(mastMix(1.6, 2).hz).toBeCloseTo(soundTuning.rover.mastHighHz)
    expect(mastMix(1.6, 2).level).toBeGreaterThan(mastMix(0.4, 2).level)
    expect(mastMix(1.6, 40).level).toBeLessThan(mastMix(1.6, 2).level)
  })
})



describe('devilMix', () => {
  const { gain, near, reach } = soundTuning.devil

  it('is loudest beside the column, falls off all the way out, and is silent past its reach', () => {
    expect(devilMix(0, 1, 0).level).toBe(gain)
    expect(devilMix(near, 1, 0).level).toBe(gain)
    for (const [closer, farther] of [[near, 40], [40, 100], [100, 200]]) expect(devilMix(closer, 1, 0).level).toBeGreaterThan(devilMix(farther, 1, 0).level)
    expect(devilMix(reach, 1, 0).level).toBe(0)
    expect(devilMix(Infinity, 0, 0)).toMatchObject({ level: 0, pan: 0 })
  })

  it('is brighter close by, fades with the column, and comes from its side of the view', () => {
    expect(devilMix(20, 1, 0).hz).toBeGreaterThan(devilMix(200, 1, 0).hz * 2)
    expect(devilMix(20, 0.5, 0).level).toBeCloseTo(devilMix(20, 1, 0).level / 2)
    expect(devilMix(80, 1, 1).pan).toBeGreaterThan(0.5)
    expect(Math.abs(devilMix(0, 1, 1).pan)).toBe(0)
  })
})

describe('winchMix', () => {
  it('is silent with the drum still, rises with its speed, and labours lifting a load', () => {
    expect(winchMix(0, true, 2).level).toBe(0)
    expect(winchMix(1.6, false, 2).hz).toBeGreaterThan(winchMix(0.6, false, 2).hz)
    expect(winchMix(-1.9, true, 2).hz).toBeLessThan(winchMix(-1.9, false, 2).hz)
    expect(winchMix(-1.9, true, 2).level).toBeGreaterThan(winchMix(-1.9, false, 2).level)
  })
})

describe('toneMix', () => {
  const note = (strength: number, pulse = 1, parked = 0) => toneMix(strength, strength, 0, pulse, parked)

  it('is silent with nothing heard, and between beats leaves only static', () => {
    expect(toneMix(0, 0.5, 0, 1, 0)).toEqual({ note: 0, static: 0, pan: 0 })
    expect(note(0.2, 0).note).toBe(0)
    expect(note(0.2, 0).static).toBeGreaterThan(0)
  })

  it('trades static for a clean note toward the source', () => {
    expect(note(1).note).toBeGreaterThan(note(0.25).note * 2)
    expect(note(1).static).toBe(0)
  })

  it('sits on the side it comes from and sinks back after a while', () => {
    expect(toneMix(0.5, 0.5, 90, 1, 0).pan).toBeGreaterThan(0.5)
    expect(toneMix(0.5, 0.5, -90, 1, 0).pan).toBeLessThan(-0.5)
    expect(note(0.5, 1, 1000).note).toBeCloseTo(note(0.5).note * soundTuning.tone.settled)
  })
})
