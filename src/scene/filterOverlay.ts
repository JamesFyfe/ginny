import type { Group } from 'three'

/** The Multispectral filter's outline group (DepositFilter.tsx), so the shutter can leave it out of photos. */
export const filterOverlay: { group: Group | null } = { group: null }

/** The waypoint markers (WaypointMarkers.tsx), also left out of photos. */
export const waypointOverlay: { group: Group | null } = { group: null }

/** The Resource scanner's rings and beacons (ResourceScanner.tsx), also left out of photos. */
export const scannerOverlay: { group: Group | null } = { group: null }
