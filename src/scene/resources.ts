import { create } from 'zustand'
import { useMapView } from './mapView.ts'
import { releaseMouse } from './pointer.ts'
import { setWorkshopTab, useWorkshop } from './workshop.ts'

export type ResourcesView = 'store' | 'journal'

/** Whether the Resources window is open (Resources.tsx), and which side of it shows, in the workshop's tab too. */
export const useResources = create<{ open: boolean; view: ResourcesView }>(() => ({ open: false, view: 'store' }))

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

/** C: from the store to the field journal and back. */
export function turnResources() {
  useResources.setState((state) => ({ view: state.view === 'store' ? 'journal' : 'store' }))
}
