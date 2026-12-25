import type { Campaign } from '../game/campaign.ts'
import type { MissionDef } from '../game/mission.ts'
import type { HudState } from './hud.ts'
import { clearReadout } from './readoutClear.ts'
import { filmReadout } from './readoutFilm.ts'
import { traceReadout } from './readoutTrace.ts'
import { winchReadout } from './readoutWinch.ts'

/** The live reading beside a worked step on the board: what is left to do, in a few words. */
export type Readout = { text: string; good: boolean } | undefined

export function workReadout(def: MissionDef, index: number, hud: HudState, live: Campaign): Readout {
  switch (def.shots[index]?.work?.kind) {
    case 'clear':
      return clearReadout(def, index, hud, live)
    case 'film':
      return filmReadout(def, index, hud, live)
    case 'trace':
      return traceReadout(def, index, hud, live)
    case 'winch':
      return winchReadout(def, index, hud, live)
    default:
      return undefined
  }
}
