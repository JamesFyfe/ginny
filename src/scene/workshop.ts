import { create } from 'zustand'
import { releaseMouse } from './pointer.ts'

export const workshopTabs = ['upgrades', 'resources', 'ginny'] as const
export type WorkshopTab = (typeof workshopTabs)[number]

/**
 * Whether the rover workshop window is open, and which tab it shows. E opens it on the
 * pad with the rotors stopped.
 */
export const useWorkshop = create<{ open: boolean; tab: WorkshopTab }>(() => ({ open: false, tab: 'upgrades' }))

export function setWorkshopOpen(open: boolean) {
  if (useWorkshop.getState().open === open) return
  // It opens on the upgrades.
  useWorkshop.setState(open ? { open, tab: 'upgrades' } : { open })
  // The window needs the mouse, so give it back from the flight view.
  if (open) releaseMouse()
}

export function setWorkshopTab(tab: WorkshopTab) {
  useWorkshop.setState({ tab })
}
