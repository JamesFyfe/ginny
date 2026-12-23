import { create } from 'zustand'
import { releaseMouse } from './pointer.ts'

export type WorkshopTab = 'upgrades' | 'resources'

/**
 * Whether the rover workshop window is open, which tab it shows, and the ids of its
 * unfolded sections. E opens it on the pad with the rotors stopped.
 */
export const useWorkshop = create<{ open: boolean; tab: WorkshopTab; sections: readonly string[] }>(() => ({ open: false, tab: 'upgrades', sections: [] }))

export function setWorkshopOpen(open: boolean) {
  if (useWorkshop.getState().open === open) return
  // It opens on the upgrades.
  useWorkshop.setState(open ? { open, tab: 'upgrades' } : { open })
  // The window needs the mouse, so give it back from the flight view.
  if (open) releaseMouse()
}

/** Opens or closes one folding section. */
export function toggleWorkshopSection(id: string) {
  const { sections } = useWorkshop.getState()
  useWorkshop.setState({ sections: sections.includes(id) ? sections.filter((item) => item !== id) : [...sections, id] })
}

export function setWorkshopTab(tab: WorkshopTab) {
  useWorkshop.setState({ tab })
}
