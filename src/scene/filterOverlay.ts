import type { Group } from 'three'

/** The mineral filter's outline group (DepositFilter.tsx), so the shutter can leave it out of photos. */
export const filterOverlay: { group: Group | null } = { group: null }

/** The waypoint markers (WaypointMarkers.tsx), also left out of photos. */
export const waypointOverlay: { group: Group | null } = { group: null }

/** The Resource scanner's labels and dotted outlines (ResourceScanner.tsx), also left out of photos. */
export const scannerOverlay: { group: Group | null } = { group: null }

/** The radar's dashes on the ground (RadarMarks.tsx), also left out of photos. */
export const radarOverlay: { group: Group | null } = { group: null }

/** The star names and constellation lines (starChart.ts), also left out of photos. */
export const starChartOverlay: { group: Group | null } = { group: null }

/** Where the load on the winch will land (Winch.tsx), also left out of photos. */
export const winchOverlay: { group: Group | null } = { group: null }
