/**
 * When the game offers a sleep. Awake, the clock already runs fast (timeTuning.clockRate),
 * so a sleep is only offered when waiting would be long or there is nothing to do:
 * once Percy has stopped for the day, while a charge or a send has a while to go, or while Ginny waits on Percy
 * with no mission to fly. Plain data in, plain data out; the scene shows the prompt.
 */

import { campaignTuning } from '../config/campaign.ts'
import { roverTuning, roverVisitTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { heatingWatts } from './cold.ts'
import {
  chargingFromPercy,
  darkWakeSeconds,
  percyChargeWatts,
  sendRemainingSeconds,
  pressingStorm,
  sunriseWakeSeconds,
  type Campaign,
  type SleepGoal,
} from './campaign.ts'
import { panelFactor } from './dust.ts'
import { analysisEtaSeconds, canCollect } from './lab.ts'
import { meteoriteFalling, waitForDark } from './meteorite.ts'
import { earthTime, earthToShoot, earthWakeSeconds } from './earthMission.ts'
import { crossingTime, crossingToFilm, crossingWakeSeconds } from './phobosMission.ts'
import { batteryFraction, stepBattery } from './power.ts'
import { roverDrivePlan, roverNextPark, type CraftNearRover } from './rover.ts'
import { clockAt, formatLocalTime, sunAt, sunFactor } from './time.ts'
import { powerFor } from './upgrades.ts'
import { loadingCargo, waitsFor } from './winch.ts'

export type SleepOffer = {
  goal: SleepGoal
  /** Under the action, only when the player needs it to choose: when Phobos crosses, when Earth is up, or a charge that runs into tomorrow. */
  note?: string
  /** The button: "Sleep until charged". */
  action: string
  /** Game seconds the sleep should take, as estimated now. */
  gameSeconds: number
}

export type SleepContext = {
  /** Metres to Percy, as the radio path. */
  roverDistance: number
  /** Parked on Percy's deck pad, where its charge arm reaches her. Default off. */
  onPad?: boolean
  /** Where Ginny is parked. */
  craft?: Pick<CraftNearRover, 'x' | 'z'> | null
  /** Game seconds per real second. Default timeTuning.clockRate. */
  clockRate?: number
  /**
   * Sandbox: sleep is always on offer. Morning is offered at any hour, and a charge
   * or a send is offered however short. Default off.
   */
  anytime?: boolean
}

/**
 * Charge estimates look this far ahead: past the night, so a pack too low to fill before
 * sunset still has a charge to sleep toward (it carries on in the morning sun).
 */
const chargeLookahead = 2 * timeTuning.solSeconds
const chargeStep = 60

/**
 * Game seconds until the pack is full where Ginny is parked, any night in between
 * included, or null when it will not fill within the lookahead (a buried panel).
 * Battery only.
 */
export function chargeEtaSeconds(campaign: Campaign, context: SleepContext): number | null {
  const power = powerFor(campaign)
  if (batteryFraction(campaign.batteryWh, power) >= campaignTuning.chargedFraction) return 0
  const panel = panelFactor(campaign.panelDust)
  // On the pad Percy charges her whenever the pack is not full.
  const topUp = percyChargeWatts(context.onPad === true, campaign.owned)
  const full = power.capacityWh * campaignTuning.chargedFraction
  let wh = campaign.batteryWh
  for (let t = 0; t < chargeLookahead; t += chargeStep) {
    const at = campaign.absSeconds + t
    const sun = sunFactor(sunAt(at, timeTuning).elevation)
    const draw = heatingWatts(campaign.owned, at, context.craft ?? null) - topUp
    wh = stepBattery(wh, chargeStep, draw, sun, campaignTuning.weather, panel, power)
    if (wh >= full) return t + chargeStep
  }
  return null
}

/** From just after Percy stops for the day until just before it sets off: "until morning" makes sense. */
export function eveningOrNight(now: number): boolean {
  const hour = clockAt(now, timeTuning).hour
  return (
    hour >= roverTuning.driveEndHour + campaignTuning.eveningDelayHours ||
    hour < roverTuning.driveStartHour - campaignTuning.morningLeadHours
  )
}

/** Nothing on the board to fly: every open mission is waiting on files or an analysis. */
export function nothingToFly(campaign: Pick<Campaign, 'missions'>): boolean {
  return !campaign.missions.some((mission) => mission.status === 'available' || mission.status === 'active')
}

/**
 * The sleeps worth offering now, most useful first, for Ginny parked on the ground.
 * Empty most of the time: the clock is already fast.
 */
export function sleepOffers(campaign: Campaign, context: SleepContext): SleepOffer[] {
  const rate = context.clockRate ?? timeTuning.clockRate
  const anytime = context.anytime === true
  const long = (gameSeconds: number) => anytime || gameSeconds / Math.max(rate, 1e-6) >= campaignTuning.promptMinRealSeconds
  const now = campaign.absSeconds
  const offers: SleepOffer[] = []
  // Percy's arm is collecting a sample, or it is hanging cargo on the winch: a few seconds, not to be slept through.
  if (context.onPad === true && (canCollect(campaign) || loadingCargo(campaign))) return offers

  // A dust storm: nothing else is worth waiting for, and nothing can be flown until it is over.
  const storm = pressingStorm(campaign)
  if (storm) {
    offers.push({
      goal: 'storm',
      action: 'Sleep through the storm',
      gameSeconds: storm.gameSecondsLeft,
    })
    return offers
  }

  // The meteorite is coming down: something to watch, not to sleep through.
  if (meteoriteFalling(campaign)) return offers

  // Phobos is about to cross the sun: every sleep would end at once.
  const crossing = crossingWakeSeconds(campaign)
  if (crossing === 0) return offers
  const film = crossingToFilm(campaign)
  if (crossing != null && film && long(crossing)) {
    offers.push({
      goal: 'crossing',
      note: `Phobos crosses the sun at ${crossingTime(film)}`,
      action: 'Sleep until just before the crossing',
      gameSeconds: crossing,
    })
  }

  // The picture of Earth is on the board: this sleep covers any other wait of the evening. While
  // Earth is up there is something to look at, not to sleep through.
  const evening = earthToShoot(campaign)
  const untilEarth = earthWakeSeconds(campaign)
  if (evening && untilEarth != null) {
    if (untilEarth === 0 || !long(untilEarth)) return []
    return [{ goal: 'earth', note: `Earth comes out at ${earthTime(evening)}`, action: 'Sleep until Earth is up', gameSeconds: untilEarth }]
  }

  // The mission on the board wants the night: until dark for its next step, or until morning for gear left out.
  const waits = waitsFor(campaign)
  // With the board empty until the meteorite falls, the night is what it waits for too.
  const untilDark = waits === 'dark' ? darkWakeSeconds(now) : waitForDark(campaign)
  if (untilDark != null && long(untilDark)) {
    offers.push({ goal: 'dark', action: 'Sleep until dark', gameSeconds: untilDark })
  }

  const lateHours = eveningOrNight(now)
  const morning = sunriseWakeSeconds(now)
  if (anytime || waits === 'morning' || (lateHours && long(morning))) {
    offers.push({ goal: 'sunrise', action: 'Sleep until morning', gameSeconds: morning })
  }

  const plan = roverDrivePlan(campaign.rover, campaign.missions, now)
  // A photo rendezvous depends on Percy reaching the site, even with its card open.
  const rendezvous = plan.waitAt != null && !campaign.rover.held
  if (nothingToFly(campaign) || rendezvous) {
    // With holdForGinny, charging from Percy holds it: it cannot drive off while she sleeps
    // there. On its pad she rides along instead.
    const held = roverVisitTuning.holdForGinny && chargingFromPercy(campaign, context.onPad === true)
    const park = held ? null : roverNextPark(campaign.rover, now, plan.canDepart, undefined, undefined, undefined, plan)
    if (park) {
      offers.push({
        goal: 'parked',
        action: park.arrives ? `Sleep until Percy reaches ${park.area}` : 'Sleep until Percy parks',
        gameSeconds: park.seconds,
      })
    } else {
      const analysis = analysisEtaSeconds(campaign)
      if (analysis != null && analysis > 0) {
        offers.push({ goal: 'analysis', action: "Sleep until Percy's analysis is done", gameSeconds: analysis })
      }
    }
  }

  const send = campaign.outbound.length > 0 ? sendRemainingSeconds(campaign, context.roverDistance) : null
  if (send != null && send > 0 && long(send)) {
    offers.push({ goal: 'send', action: 'Sleep until the files are sent', gameSeconds: send })
  }

  // At night the morning is the answer; a charge is offered by day, or on Percy's pad.
  const charge = lateHours && offers.some((offer) => offer.goal === 'sunrise') && context.onPad !== true ? null : chargeEtaSeconds(campaign, context)
  if (charge != null && charge > 0 && long(charge)) {
    // Too low to fill before sunset: say so, since the sleep then runs into tomorrow.
    const full = clockAt(now + charge, timeTuning)
    const nights = context.onPad === true ? 0 : full.sol - clockAt(now, timeTuning).sol
    offers.push({
      goal: 'charge',
      action: 'Sleep until charged',
      ...(nights > 0 ? { note: `Not full before sunset · ready about ${formatLocalTime(full)} ${nights === 1 ? 'tomorrow' : `on sol ${full.sol}`}` } : {}),
      gameSeconds: charge,
    })
  }
  return offers
}

/** The one sleep to show: the shortest of the offers, or null when there are none. */
export function shortestOffer(offers: readonly SleepOffer[]): SleepOffer | null {
  let best: SleepOffer | null = null
  for (const offer of offers) if (!best || offer.gameSeconds < best.gameSeconds) best = offer
  return best
}
