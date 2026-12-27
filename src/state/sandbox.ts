import { create } from 'zustand'
import { freeUpgrades, upgrades, type UpgradeDef } from '../game/upgrades.ts'

/**
 * Sandbox mode: a playground on the same save. The battery never runs down,
 * nothing breaks on impact, upgrades are free, the mission board can skip any mission
 * and the menu can jump to one.
 * Kept in the browser apart from the game save, like the sound settings.
 */
type Sandbox = { on: boolean }

const key = 'ginny-sandbox'

function load(): Sandbox {
  if (typeof localStorage === 'undefined') return { on: false }
  try {
    return { on: localStorage.getItem(key) === '1' }
  } catch {
    return { on: false }
  }
}

export const useSandbox = create<Sandbox>(() => load())

useSandbox.subscribe((state) => {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, state.on ? '1' : '0')
  } catch {
    // Private browsing or a full store: the setting just lasts for this visit.
  }
})

export function sandboxOn(): boolean {
  return useSandbox.getState().on
}

/** What the workshop sells: everything is free in the sandbox. */
export function workshopUpgrades(sandbox: boolean = sandboxOn()): readonly UpgradeDef[] {
  return sandbox ? freeUpgrades : upgrades
}

export function toggleSandbox() {
  useSandbox.setState((state) => ({ on: !state.on }))
}
