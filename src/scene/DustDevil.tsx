import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { qualityPresets } from '../config/graphics.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { dustDevilAt } from '../game/dustDevil.ts'
import { terrainHeight } from '../game/terrain.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGraphics } from '../state/graphics.ts'
import { createDevilColumn, devilUniforms } from './dustDevilColumn.ts'
import { dustLight } from './stormSky.ts'

/** The dust devil while it lasts (src/game/dustDevil.ts): its column, and its shadow on the ground (devilShadow). */
export function DustDevil() {
  const quality = useGraphics((state) => state.quality)
  const { devilSteps } = qualityPresets[quality]
  const column = useMemo(() => createDevilColumn(devilSteps), [devilSteps])
  useEffect(() => () => column.dispose(), [column])

  useFrame(() => {
    const live = useCampaign.getState().live
    const devil = dustDevilAt(live.missions, live.absSeconds)
    const u = devilUniforms
    u.strength.value = devil?.strength ?? 0
    column.mesh.visible = devil != null
    if (!devil) return
    u.foot.value.set(devil.x, terrainHeight(devil.x, devil.z, terrainTuning), devil.z)
    column.mesh.position.copy(u.foot.value)
    u.toward.value.set(devil.toward.x, devil.toward.z)
    u.time.value = devil.age / timeTuning.clockRate
    u.light.value = dustLight(skyAt(live.absSeconds, timeTuning))
  })

  return <primitive object={column.mesh} />
}
