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
import { crossingTime, crossingToFilm, crossingWakeSeconds } from './phobosMission.ts'
import { batteryFraction, stepBattery } from './power.ts'
import { roverDrivePlan, roverNextPark, type CraftNearRover } from './rover.ts'
import { clockAt, formatLocalTime, sunAt, sunFactor } from './time.ts'
import { powerFor } from './upgrades.ts'
import { loadingCargo, waitsFor } from './winch.ts'

export type SleepOffer = {
  goal: SleepGoal
  /** Why the prompt is up: "Sending to Percy · 2 min left". Empty when the button says it all (a charge done by sunset). */
  reason: string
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

/** "about 4 min", "under a minute": real time, as the player will wait it. */
export function realWait(gameSeconds: number, clockRate: number = timeTuning.clockRate): string {
  const real = gameSeconds / Math.max(clockRate, 1e-6)
  if (real < 60) return 'under a minute'
  return `about ${Math.round(real / 60)} min`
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
      reason: 'Wake when the air clears',
      action: 'Sleep through the storm',
      gameSeconds: storm.gameSecondsLeft,
    })
    return offers
  }

  // Phobos is about to cross the sun: every sleep would end at once.
  const crossing = crossingWakeSeconds(campaign)
  if (crossing === 0) return offers
  const film = crossingToFilm(campaign)
  if (crossing != null && film && long(crossing)) {
    offers.push({
      goal: 'crossing',
      reason: `Phobos crosses the sun at ${crossingTime(film)}`,
      action: 'Sleep until just before the crossing',
      gameSeconds: crossing,
    })
  }

  // The mission on the board wants the night: until dark for its next step, or until morning for gear left out.
  const waits = waitsFor(campaign)
  const untilDark = waits === 'dark' ? darkWakeSeconds(now) : null
  if (untilDark != null && long(untilDark)) {
    offers.push({ goal: 'dark', reason: 'The next step needs the night', action: 'Sleep until dark', gameSeconds: untilDark })
  }

  const evening = eveningOrNight(now)
  const morning = sunriseWakeSeconds(now)
  if (anytime || waits === 'morning' || (evening && long(morning))) {
    const dark = sunAt(now, timeTuning).elevation <= 0
    offers.push({
      goal: 'sunrise',
      reason: waits === 'morning'
        ? 'The gear on the ground needs a night'
        : !evening
        ? ''
        : dark
          ? 'Night · nothing charges from the sun until morning'
          : clockAt(now, timeTuning).hour < roverTuning.driveStartHour
            ? 'Dawn · Percy sets off soon'
            : 'Evening · Percy has stopped driving for the day',
      action: 'Sleep until morning',
      gameSeconds: morning,
    })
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
        reason: rendezvous ? 'Waiting for Percy to reach the photo site' : park.arrives
          ? `Nothing to fly until Percy reaches ${park.area}`
          : 'Nothing to fly while Percy drives',
        action: park.arrives ? `Sleep until Percy reaches ${park.area}` : 'Sleep until Percy parks',
        gameSeconds: park.seconds,
      })
    } else {
      const analysis = analysisEtaSeconds(campaign)
      if (analysis != null && analysis > 0) {
        offers.push({
          goal: 'analysis',
          reason: `Waiting on Percy's analysis · ${realWait(analysis, rate)}`,
          action: 'Sleep until the result',
          gameSeconds: analysis,
        })
      }
    }
  }

  const send = campaign.outbound.length > 0 ? sendRemainingSeconds(campaign, context.roverDistance) : null
  if (send != null && send > 0 && long(send)) {
    offers.push({
      goal: 'send',
      reason: `Sending to Percy · ${realWait(send, rate)} left`,
      action: 'Sleep until sent',
      gameSeconds: send,
    })
  }

  // At night the morning is the answer; a charge is offered by day, or on Percy's pad.
  const charge = evening && offers.some((offer) => offer.goal === 'sunrise') && context.onPad !== true ? null : chargeEtaSeconds(campaign, context)
  if (charge != null && charge > 0 && long(charge)) {
    // Too low to fill before sunset: say so, since the sleep then runs into tomorrow.
    const full = clockAt(now + charge, timeTuning)
    const nights = context.onPad === true ? 0 : full.sol - clockAt(now, timeTuning).sol
    offers.push({
      goal: 'charge',
      reason:
        nights > 0
          ? `Not full before sunset · ready about ${formatLocalTime(full)} ${nights === 1 ? 'tomorrow' : `on sol ${full.sol}`}`
          : '',
      action: 'Sleep until charged',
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
