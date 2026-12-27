import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { useCampaign } from '../state/campaign.ts'
import { createMeteorite } from './meteoriteModel.ts'

/**
 * The meteorite that lands in the foothills (src/game/meteorite.ts): its fireball and flash, the
 * dust it throws up, the crater, and the one piece of it lying near by. All of it follows from the
 * campaign's clock, so a loaded game shows what is left.
 */
export function Meteorite() {
  const meteorite = useMemo(() => createMeteorite(), [])
  useEffect(() => () => meteorite.dispose(), [meteorite])
  useFrame(({ camera }) => {
    const { live, sleep } = useCampaign.getState()
    // Asleep, the clock runs too fast for anything but what stays.
    meteorite.update(live, camera, sleep != null && sleep.goal !== 'install')
  })
  return <primitive object={meteorite.group} />
}
