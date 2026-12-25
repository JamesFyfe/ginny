import { workshopTuning } from '../config/workshop.ts'
import { bearingTo, compassPoint } from '../game/compass.ts'
import { formatPatchMetres, goalPatch, upgradeGoal, type UpgradeGoal } from '../game/goal.ts'
import type { Campaign } from '../game/campaign.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'

/**
 * The next upgrade, under the mission (src/game/goal.ts): what it still needs, and where
 * the nearest patch is. The compass and the map mark that patch.
 */
export function GoalCard() {
  const live = useCampaign((state) => state.live)
  const x = useFlightHud((state) => Math.round(state.craftX / 5) * 5)
  const z = useFlightHud((state) => Math.round(state.craftZ / 5) * 5)
  const goal = liveGoal(live)
  if (!goal) return null
  const patch = goalPatch(live, goal, x, z)
  const earned = live.insight >= goal.def.cost
  return (
    <section className="goal panel" aria-label="Next upgrade">
      <header className="goal-head">
        <span className="label">{goal.tracked ? 'Tracked upgrade' : 'Next upgrade'}</span>
        <h2>{goal.def.name}</h2>
      </header>
      <p className="goal-what">{goal.def.description}</p>
      <ul className="goal-needs">
        <li className={earned ? 'done' : undefined}>
          <span>Insight</span>
          <span>
            {Math.min(live.insight, goal.def.cost)} / {goal.def.cost}
          </span>
        </li>
        {goal.needs.map((need) => (
          <li key={need.material} className={need.have >= need.need ? 'done' : undefined}>
            <span>{need.name}</span>
            <span>
              {need.have < need.need && need.coming > 0 ? `+${need.coming} on the way · ` : ''}
              {Math.min(need.have, need.need)} / {need.need}
            </span>
          </li>
        ))}
      </ul>
      {goal.ready ? (
        <p className="goal-hint ready">Ready to fit. Land on Percy's pad and press E.</p>
      ) : patch ? (
        <p className="goal-hint">
          {goal.needs.find((need) => need.material === patch.deposit.material)?.name}: nearest patch {formatPatchMetres(patch.metres)}{' '}
          {compassPoint(bearingTo(x, z, patch.deposit.x, patch.deposit.z))}
        </p>
      ) : earned ? null : (
        <p className="goal-hint">Missions and samples earn Insight.</p>
      )}
    </section>
  )
}

/** The goal once the first patch is home: before that the missions are lesson enough. */
export function liveGoal(live: Campaign): UpgradeGoal | null {
  if (!live.missions.some((state) => state.id === workshopTuning.goalFrom && state.status === 'complete')) return null
  return upgradeGoal(live)
}
