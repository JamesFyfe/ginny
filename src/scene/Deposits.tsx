import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useCampaign } from '../state/campaign.ts'
import { deposits } from '../config/deposits.ts'
import { depositRemaining } from '../game/deposits.ts'
import { DepositBeds } from './depositBeds.ts'
import { useFlightHud } from './hud.ts'

/**
 * Sand drifts, ripples, beads, pebbles and veins. A deposit slowly goes once sampled; ones already
 * used up when the game loads are simply not there.
 */
export function Deposits() {
  // The spent ones as one string, so this runs only when a deposit comes or goes.
  const spent = useCampaign((state) => deposits.filter((deposit) => !depositRemaining(state.live, deposit)).map((deposit) => deposit.id).join())
  const beds = useMemo(() => new DepositBeds(deposits), [])
  const last = useRef<ReadonlySet<string> | null>(null)
  useLayoutEffect(() => {
    const gone = new Set(spent.split(','))
    const before = last.current
    last.current = gone
    // A reset to the last save brings a bed back whole, and one sample uses up one bed:
    // several at once is another campaign loading.
    const fresh = before ? [...gone].filter((id) => id !== '' && !before.has(id)) : []
    beds.show(gone, fresh.length === 1 ? fresh[0] : null)
  }, [spent, beds])
  useFrame(({ camera }, dt) => beds.update(camera.position, useFlightHud.getState().paused ? 0 : Math.min(dt, 0.1)))
  useEffect(() => () => beds.dispose(), [beds])
  return <primitive object={beds.group} />
}
