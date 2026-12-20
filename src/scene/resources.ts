import { create } from 'zustand'
import { useMapView } from './mapView.ts'
import { releaseMouse } from './pointer.ts'
import { setWorkshopTab, useWorkshop } from './workshop.ts'

/** Whether the Resources window is open (Resources.tsx). */
export const useResources = create<{ open: boolean }>(() => ({ open: false }))

/** R: in the workshop, switch to its Resources tab and back; anywhere else, open or close the window. */
export function toggleResources() {
  const workshop = useWorkshop.getState()
  if (workshop.open) {
    setWorkshopTab(workshop.tab === 'resources' ? 'upgrades' : 'resources')
    return
  }
  const open = !useResources.getState().open
  useResources.setState({ open })
  // One window at a time: Resources takes the map's place.
  if (open) useMapView.setState({ open: false })
  // The discard buttons need the cursor.
  if (open) releaseMouse()
}
