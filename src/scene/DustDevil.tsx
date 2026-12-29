import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import type { WebGPURenderer } from 'three/webgpu'
import { qualityPresets } from '../config/graphics.ts'
import { timeTuning } from '../config/time.ts'
import { terrainTuning } from '../config/tuning.ts'
import { dustDevilLook } from '../config/urgent.ts'
import { devilTrackMetres, dustDevilAt } from '../game/dustDevil.ts'
import { terrainHeight } from '../game/terrain.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { useGraphics } from '../state/graphics.ts'
import { createDevilColumn, devilUniforms } from './dustDevilColumn.ts'
import { dustLight } from './stormSky.ts'
import { freshTrack } from './trackNodes.ts'

/** The dust devil while it lasts (src/game/dustDevil.ts): its column, its shadow on the ground (devilShadow) and the track it leaves for good. */
export function DustDevil() {
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer
  const quality = useGraphics((state) => state.quality)
  const { devilSteps, devilScale } = qualityPresets[quality]
  const column = useMemo(() => createDevilColumn(devilSteps, devilScale), [devilSteps, devilScale])
  useEffect(() => () => column.dispose(), [column])

  useFrame(({ camera }) => {
    const live = useCampaign.getState().live
    const devil = dustDevilAt(live.missions, live.absSeconds)
    const u = devilUniforms
    freshTrack.value = devilTrackMetres(live.missions, live.absSeconds)
    u.strength.value = devil?.strength ?? 0
    column.mesh.visible = devil != null
    if (!devil) return
    const ground = (x: number, z: number) => terrainHeight(devil.x + x, devil.z + z, terrainTuning)
    u.foot.value.set(devil.x, ground(0, 0), devil.z)
    column.mesh.position.copy(u.foot.value)
    const reach = dustDevilLook.skirt.radius / 2
    u.slope.value.set((ground(reach, 0) - ground(-reach, 0)) / (reach * 2), (ground(0, reach) - ground(0, -reach)) / (reach * 2))
    u.toward.value.set(devil.toward.x, devil.toward.z)
    u.time.value = devil.age / timeTuning.clockRate
    u.light.value = dustLight(skyAt(live.absSeconds, timeTuning))
    column.draw(gl, camera)
  }, 0.5) // After the camera has moved, before PostEffects draws.

  return <primitive object={column.mesh} />
}
