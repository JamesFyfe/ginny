import { describe, expect, it } from 'vitest'
import missions from '../content/missions.json'
import upgrades from '../content/upgrades.json'
import { controlText, keyName, padFamily } from './controlText.ts'
import { waypointsFullHint } from './waypoints.ts'

describe('control text', () => {
  it('leaves the keys for the keyboard', () => {
    expect(controlText('Press F to scoop', null)).toBe('Press F to scoop')
    expect(keyName('Window E', null)).toBe('E')
  })

  it('names the buttons of the controller in use', () => {
    expect(keyName('Window E', 'playstation')).toBe('R1')
    expect(controlText('Press C for the onboard camera, then P for a photo.', 'playstation')).toBe('Press △ for the onboard camera, then ✕ for a photo.')
    expect(controlText('Press C for the onboard camera, then P for a photo.', 'xbox')).toBe('Press Y for the onboard camera, then A for a photo.')
    expect(controlText('Land clear of Percy\'s pad (Left Shift)', 'playstation')).toBe('Land clear of Percy\'s pad (L2)')
    expect(controlText('V to film · counts for Tracks', 'playstation')).toBe('Create to film · counts for Tracks')
    expect(controlText('2.1 m to go, hold B', 'playstation')).toBe('2.1 m to go, hold ○')
    expect(controlText('P', 'playstation')).toBe('✕')
    expect(controlText('In reach · F', 'playstation')).toBe('In reach · □')
    expect(controlText(waypointsFullHint, 'playstation')).toBe('3 waypoints set: press R3 on one, or use the map (Touchpad), to remove it.')
  })

  it('leaves other capitals alone', () => {
    for (const text of ['Fly 200 m E of Percy', 'A night in the canyon', 'Hold steady', 'Press on to the rim']) {
      expect(controlText(text, 'playstation')).toBe(text)
    }
  })

  it('leaves no key or mouse in the missions and upgrades', () => {
    const text = controlText(JSON.stringify([missions, upgrades]), 'playstation')
    expect(text.match(/\b([Pp]ress|[Hh]old|then) ([A-Z]|Space|Left Shift)\b(?!-)|\((Left Shift|[A-Z])[),]|mouse/g)).toBeNull()
  })

  it('tells a PlayStation controller by its id', () => {
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation')
    expect(padFamily('054c-0ce6-Wireless Controller')).toBe('playstation')
    expect(padFamily('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox')
  })
})
