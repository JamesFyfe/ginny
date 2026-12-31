import { create } from 'zustand'
import { useMissionLog } from './missionLog.ts'
import { releaseMouse } from './pointer.ts'
import { useResources } from './resources.ts'
import { useWorkshop } from './workshop.ts'

/** Whether the pop-up map (MapWindow.tsx) is open. Like Resources, it never holds the clock. */
export const useMapView = create<{ open: boolean }>(() => ({ open: false }))

/** M: open or close the map. Not over the workshop; it takes the place of Resources or the mission log. */
export function toggleMap() {
  if (useWorkshop.getState().open) return
  const open = !useMapView.getState().open
  useMapView.setState({ open })
  if (open) {
    useResources.setState({ open: false })
    useMissionLog.setState({ open: false })
    // Dragging, zooming and clicking waypoints need the cursor.
    releaseMouse()
  }
}
