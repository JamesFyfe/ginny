import { create } from 'zustand'
import { releaseMouse } from './pointer.ts'

/** Whether the rover workshop window is open. F beside the rover toggles it. */
export const useWorkshop = create<{ open: boolean }>(() => ({ open: false }))

export function setWorkshopOpen(open: boolean) {
  if (useWorkshop.getState().open === open) return
  useWorkshop.setState({ open })
  // The window needs the mouse, so give it back from the flight view.
  if (open) releaseMouse()
}
