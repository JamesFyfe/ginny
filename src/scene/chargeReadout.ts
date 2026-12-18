import { campaignTuning } from '../config/campaign.ts'

/**
 * What the HUD's battery block shows about charging: each source and what it gives,
 * how well the panel is working and why, and the net. Pure, so it can be tested.
 */
export type ChargeReadout = {
  /** Panel output, W, and what limits it: the sun's height, dust on the panel, dust in the air. */
  solar: {
    watts: number
    state: 'on' | 'low' | 'down'
    /** Share of the panel's peak it can give right now, 0..1: sun × panel × air. */
    effectiveness: number
    sun: number
    panel: number
    air: number
  }
  /** Percy's charge arm: away, reaching over to plug in, or plugged in with power flowing. */
  percy: { watts: number; state: 'off' | 'connecting' | 'on' }
  /** Battery heater draw at night, W (0 by day or in flight). */
  heater: number
  /** Net into the pack, W. */
  net: number
  /** The pack is filling on the ground. */
  charging: boolean
  /** What the charging animation shows: Percy's fast charge, the panel's slow one, or none. */
  source: 'percy' | 'solar' | null
  /** On the ground, not full, rotors turning: nothing charges until they stop. */
  rotorsBlock: boolean
  /** Parked: the sources row is worth showing. */
  parked: boolean
}

/** Below this much sun (its factor, 0..1) the panel counts as weak. */
export const lowSun = 0.35

export function chargeReadout(input: {
  fraction: number
  /** Panel output this moment at the pack's taper, W, before the sun-down check. */
  panelWatts: number
  sun: number
  panel: number
  air: number
  grounded: boolean
  spinning: boolean
  crashed: boolean
  heating: number
  /** Parked within reach of Percy's arm and not full: its charge arm is reaching for her. */
  besidePercy: boolean
  /** The charge arm is plugged in. */
  linked: boolean
  /** What Percy gives through the arm once plugged in, W. */
  percyWatts: number
}): ChargeReadout {
  const parked = input.grounded && !input.spinning && !input.crashed
  const full = input.fraction >= campaignTuning.chargedFraction
  const solarWatts = parked && input.sun > 0 ? Math.max(0, input.panelWatts) : 0
  const solarState = input.sun <= 0 ? 'down' : input.sun < lowSun || input.panelWatts < 0.05 ? 'low' : 'on'
  const percyState = !parked || !input.besidePercy || full ? 'off' : input.linked ? 'on' : 'connecting'
  const percyWatts = percyState === 'on' ? input.percyWatts : 0
  const heater = parked ? input.heating : 0
  const net = solarWatts + percyWatts - heater
  const charging = parked && net > 0.01 && !full
  return {
    solar: {
      watts: solarWatts,
      state: solarState,
      effectiveness: Math.max(0, input.sun) * input.panel * input.air,
      sun: Math.max(0, input.sun),
      panel: input.panel,
      air: input.air,
    },
    percy: { watts: percyWatts, state: percyState },
    heater,
    net,
    charging,
    source: !charging ? null : percyWatts > 0 ? 'percy' : 'solar',
    rotorsBlock: input.grounded && input.spinning && !input.crashed && !full,
    parked,
  }
}
