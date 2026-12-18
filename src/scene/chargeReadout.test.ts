import { describe, expect, it } from 'vitest'
import { chargeReadout } from './chargeReadout.ts'

const parked = {
  fraction: 0.4,
  panelWatts: 8,
  sun: 0.8,
  panel: 0.9,
  air: 1,
  grounded: true,
  spinning: false,
  crashed: false,
  heating: 0,
  besidePercy: false,
  linked: false,
  percyWatts: 10,
}

describe('chargeReadout', () => {
  it('charges from the panel alone away from Percy, with the slow look', () => {
    const r = chargeReadout(parked)
    expect(r.percy.state).toBe('off')
    expect(r.solar.watts).toBe(8)
    expect(r.net).toBe(8)
    expect(r.source).toBe('solar')
    expect(r.solar.effectiveness).toBeCloseTo(0.72)
  })

  it('shows the charge arm reaching over before Percy\'s power counts, then the fast look', () => {
    const connecting = chargeReadout({ ...parked, besidePercy: true })
    expect(connecting.percy).toEqual({ watts: 0, state: 'connecting' })
    expect(connecting.source).toBe('solar')
    const plugged = chargeReadout({ ...parked, besidePercy: true, linked: true })
    expect(plugged.percy).toEqual({ watts: 10, state: 'on' })
    expect(plugged.net).toBe(18)
    expect(plugged.source).toBe('percy')
  })

  it('counts nothing from the sun at night, and shows the heater draining', () => {
    const night = chargeReadout({ ...parked, sun: 0, panelWatts: 0, heating: 0.07 })
    expect(night.solar.state).toBe('down')
    expect(night.net).toBeCloseTo(-0.07)
    expect(night.charging).toBe(false)
  })

  it('says the rotors block charging on the ground, and nothing in the air', () => {
    expect(chargeReadout({ ...parked, spinning: true }).rotorsBlock).toBe(true)
    const flying = chargeReadout({ ...parked, grounded: false, spinning: true })
    expect(flying.rotorsBlock).toBe(false)
    expect(flying.parked).toBe(false)
    expect(flying.net).toBe(0)
  })

  it('takes dust in the air into the panel\'s effectiveness', () => {
    expect(chargeReadout({ ...parked, air: 0.5 }).solar.effectiveness).toBeCloseTo(0.36)
  })
})
