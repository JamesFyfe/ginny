/**
 * When the game offers a sleep. Awake, the clock already runs fast (timeTuning.clockRate),
 * so a sleep is only offered when waiting would be long or there is nothing to do:
 * at night, while a charge or a send has a while to go, or while Ginny waits on Percy
 * with no mission to fly. Plain data in, plain data out; the scene shows the prompt.
 */

import { campaignTuning } from '../config/campaign.ts'
import { roverTuning, roverVisitTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { heatingWatts } from './cold.ts'
import {
  chargingFromPercy,
  percyChargeWatts,
  sendRemainingSeconds,
  sunriseWakeSeconds,
  type Campaign,
  type SleepGoal,
} from './campaign.ts'
import { panelFactor } from './dust.ts'
import { analysisEtaSeconds } from './lab.ts'
import { batteryFraction, stepBattery } from './power.ts'
import { roverDrivePlan, roverNextPark, type CraftNearRover } from './rover.ts'
import { clockAt, marsHourSeconds, sunAt, sunFactor } from './time.ts'
import { powerFor } from './upgrades.ts'

export type SleepOffer = {
  goal: SleepGoal
  /** Why the prompt is up: "Sending to Percy · 2 min left". Empty when the button says it all (a charge). */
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
}

/** Charge estimates look this far ahead; a slower charge is a night's job ("until morning"). */
const chargeLookahead = 6 * marsHourSeconds(timeTuning)
const chargeStep = 60

/**
 * Game seconds until the pack is full where Ginny is parked, or null when it will
 * not fill within the lookahead (night, a dark panel). Battery only: cheap enough
 * for the HUD.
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

/** Late day (a bit before Percy's drive window closes) or night: "until morning" makes sense. */
export function eveningOrNight(now: number): boolean {
  const hour = clockAt(now, timeTuning).hour
  return sunAt(now, timeTuning).elevation <= 0 || hour >= roverTuning.driveEndHour - campaignTuning.eveningLeadHours
}

/** Percy is inside its daytime drive window. */
function percyDriveWindow(now: number): boolean {
  const hour = clockAt(now, timeTuning).hour
  return hour >= roverTuning.driveStartHour && hour < roverTuning.driveEndHour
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
  const long = (gameSeconds: number) => gameSeconds / Math.max(rate, 1e-6) >= campaignTuning.promptMinRealSeconds
  const now = campaign.absSeconds
  const offers: SleepOffer[] = []

  if (eveningOrNight(now)) {
    const sunrise = sunriseWakeSeconds(now)
    if (sunrise != null) {
      const dark = sunAt(now, timeTuning).elevation <= 0
      offers.push({
        goal: 'sunrise',
        reason: dark
          ? 'Night · nothing charges from the sun until morning'
          : percyDriveWindow(now)
            ? 'Evening · Percy stops driving soon'
            : 'Evening · Percy has stopped driving for the day',
        action: 'Sleep until morning',
        gameSeconds: sunrise,
      })
    }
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
  const charge = offers.some((offer) => offer.goal === 'sunrise') && context.onPad !== true ? null : chargeEtaSeconds(campaign, context)
  if (charge != null && charge > 0 && long(charge)) {
    offers.push({
      goal: 'charge',
      reason: '',
      action: 'Sleep until charged',
      gameSeconds: charge,
    })
  }
  return offers
}
