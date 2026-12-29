import { expect, it } from 'vitest'
import { defaultPreferences, lookSpeedRange } from '../config/preferences.ts'
import { soundPreferences } from './preferences.ts'

it('reads settings back, and mends what is missing or out of range', () => {
  const kept = { lookSpeed: 1.4, invertLook: true, vibration: false, frameRate: true }
  expect(soundPreferences(kept, defaultPreferences)).toEqual(kept)
  expect(soundPreferences(null, defaultPreferences)).toEqual(defaultPreferences)
  expect(soundPreferences({ lookSpeed: 50, invertLook: 'yes' }, defaultPreferences)).toEqual({ ...defaultPreferences, lookSpeed: lookSpeedRange.max })
  expect(soundPreferences({ lookSpeed: Number.NaN }, defaultPreferences)).toEqual(defaultPreferences)
})
