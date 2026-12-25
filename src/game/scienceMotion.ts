/**
 * What the tool on Percy's arm does over a rock, `seconds` after it got there. Coring and
 * abrading go in rounds: the drill comes down onto its two prongs, the bit runs up and is
 * fed out between them into the rock, is drawn back, the drill lifts off, and a puff of gas
 * blows the cuttings away. A close-up eases in on its focus at each spot. For show only:
 * how long Percy works is a rule in rover.ts.
 */
import { roverScienceMotion as tuning, type RoverScienceKind } from '../config/rover.ts'
import { smooth } from './motion.ts'

export type ScienceMotion = {
  /** Height of the tool's front (the drill's prongs, the camera's lens) over the rock, metres. */
  height: number
  /** How far the bit is fed out from where it sits drawn in, metres. */
  feed: number
  /** The bit's speed, 0..1. */
  spin: number
  /** Rock dust coming off the cut, 0..1. */
  grit: number
  /** The gas puff is on. */
  puff: boolean
}

/** Real seconds in one round of coring or abrading. */
export function scienceRoundSeconds(kind: 'drill' | 'abrade'): number {
  const { lower, spinUp, raise, puffSeconds, rest } = tuning.round
  return lower + spinUp + tuning[kind].workSeconds + raise + puffSeconds + rest
}

export function scienceMotion(kind: RoverScienceKind, seconds: number, out: ScienceMotion): ScienceMotion {
  const t = Math.max(0, seconds)
  out.feed = 0
  out.spin = 0
  out.grit = 0
  out.puff = false
  if (kind === 'proximity') {
    const { near, far, focusSeconds, spotSeconds } = tuning.closeUp
    out.height = near + (far - near) * (1 - smooth((t % spotSeconds) / focusSeconds))
    return out
  }
  const { depth, workSeconds, grit } = tuning[kind]
  const { clear, lower, spinUp, raise, puffSeconds } = tuning.round
  const at = t % scienceRoundSeconds(kind)
  const work = at - lower - spinUp
  const back = work - workSeconds
  const blow = back - raise
  // The bit is running before it touches, and still turning as it is drawn out.
  out.spin = Math.min(smooth((at - lower * 0.6) / spinUp), 1 - smooth((back - raise * 0.4) / (raise * 0.6)))
  out.height = clear * (at < lower ? 1 - smooth(at / lower) : smooth((back - raise * 0.4) / (raise * 0.6)))
  if (work < 0) out.feed = tuning.bitBack * smooth((at - lower) / spinUp)
  else if (back < 0) {
    // Fed in fast at first, slower as it gets deeper, and the cut shakes the turret.
    const share = work / workSeconds
    out.feed = tuning.bitBack + depth * (1 - (1 - share) ** 2)
    out.grit = grit * Math.min(1, work / 1.5)
    out.height = Math.abs(Math.sin(t * tuning.shakeRate)) * tuning.shake
  } else {
    out.feed = (tuning.bitBack + depth) * (1 - smooth(back / (raise * 0.6)))
    out.puff = blow >= 0 && blow < puffSeconds
  }
  return out
}
