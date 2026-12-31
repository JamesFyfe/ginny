import { create } from 'zustand'
import { useMapView } from './mapView.ts'
import { releaseMouse } from './pointer.ts'
import { useResources } from './resources.ts'
import { useWorkshop } from './workshop.ts'

/** Whether the mission log (MissionLog.tsx) is open. Like the map and Resources, it never holds the clock. */
export const useMissionLog = create<{ open: boolean }>(() => ({ open: false }))

/** K: open or close the mission log. Not over the workshop; it takes the place of the map or Resources. */
export function toggleMissionLog() {
  if (useWorkshop.getState().open) return
  const open = !useMissionLog.getState().open
  useMissionLog.setState({ open })
  if (open) {
    useMapView.setState({ open: false })
    useResources.setState({ open: false })
    releaseMouse()
  }
}
