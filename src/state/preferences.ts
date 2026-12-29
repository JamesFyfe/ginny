import { create } from 'zustand'
import { defaultPreferences, lookSpeedRange } from '../config/preferences.ts'

/** The player's settings, kept in the browser apart from the game save so a restart keeps them. */
export type Preferences = { lookSpeed: number; invertLook: boolean; vibration: boolean; frameRate: boolean }

const key = 'ginny-preferences'

/** Settings as stored, with anything missing or out of range put right. */
export function soundPreferences(raw: unknown, fallback: Preferences): Preferences {
  if (typeof raw !== 'object' || raw === null) return fallback
  const saved = raw as Partial<Record<keyof Preferences, unknown>>
  const flag = (name: 'invertLook' | 'vibration' | 'frameRate') => (typeof saved[name] === 'boolean' ? saved[name] : fallback[name])
  return {
    lookSpeed: typeof saved.lookSpeed === 'number' && Number.isFinite(saved.lookSpeed) ? Math.min(lookSpeedRange.max, Math.max(lookSpeedRange.min, saved.lookSpeed)) : fallback.lookSpeed,
    invertLook: flag('invertLook'),
    vibration: flag('vibration'),
    frameRate: flag('frameRate'),
  }
}

function load(): Preferences {
  const fallback = { ...defaultPreferences, frameRate: defaultPreferences.frameRate || import.meta.env.DEV }
  if (typeof localStorage === 'undefined') return fallback
  try {
    return soundPreferences(JSON.parse(localStorage.getItem(key) ?? 'null'), fallback)
  } catch {
    return fallback
  }
}

export const usePreferences = create<Preferences>(() => load())

usePreferences.subscribe((state) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // Private browsing or a full store: the setting just lasts for this visit.
  }
})
