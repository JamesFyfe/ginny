/**
 * Every place the rock scatter leaves clear, in one list for the scene, the
 * rock worker and the collision world. Each part is owned by its own config:
 * the pad and parked rover (tuning.ts), mission landing sites (sites.ts), and
 * the rover's driving corridor (rover.ts).
 */
import type { RockKeepOut } from '../game/rocks.ts'
import { routeKeepOuts } from './rover.ts'
import { siteKeepOuts } from './sites.ts'
import { spawnKeepOuts } from './tuning.ts'

export const rockKeepOuts: readonly RockKeepOut[] = [...spawnKeepOuts, ...siteKeepOuts, ...routeKeepOuts]
