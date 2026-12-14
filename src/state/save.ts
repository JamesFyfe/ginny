import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { saveConfig } from '../config/tuning.ts'

type SaveState = {
  schemaVersion: typeof saveConfig.schemaVersion
}

const memory = new Map<string, string>()

/**
 * localStorage in the browser. A memory map under Vitest, where `window` is absent.
 */
const storage = createJSONStorage(() => {
  if (typeof window === 'undefined') {
    return {
      getItem: (name) => memory.get(name) ?? null,
      setItem: (name, value) => {
        memory.set(name, value)
      },
      removeItem: (name) => {
        memory.delete(name)
      },
    }
  }

  return localStorage
})

export const useSave = create<SaveState>()(
  persist(
    () => ({
      schemaVersion: saveConfig.schemaVersion,
    }),
    {
      name: saveConfig.key,
      version: saveConfig.schemaVersion,
      storage,
    },
  ),
)

// The creator returns state without calling `set`, so persist would not write
// until the first real change. Seed the key when the module loads.
useSave.setState(useSave.getState())
