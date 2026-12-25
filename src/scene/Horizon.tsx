import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { DoubleSide, type Mesh } from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { horizonTuning } from '../config/horizon.ts'
import { timeTuning } from '../config/time.ts'
import { currentStorm } from '../game/campaign.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { cameraDetached } from './freeFly.ts'
import { mountainGeometry, mountains, mountainsShown, paintMountains } from './mountains.ts'
import { roverLive } from './roverRig.ts'
import { viewDirection } from './skyNodes.ts'
import { stormGrade } from './stormSky.ts'

/** Drawn after the sky dome and before the ground, which covers the ring wherever it stands. */
export const horizonRenderOrder = -1

/**
 * Distant mountains and Olympus Mons: one closed band round Ginny, in one draw with
 * no depth. Its shader (mountains.ts) holds the slopes, their light and the haze.
 */
export function Horizon({ dayHorizon }: { dayHorizon: string }) {
  const mesh = useRef<Mesh>(null)
  const geometry = useMemo(() => mountainGeometry(), [])
  const material = useMemo(() => {
    const next = new MeshBasicNodeMaterial({ side: DoubleSide, depthWrite: false, depthTest: false, fog: false })
    next.colorNode = mountains(viewDirection()).rgb
    return next
  }, [])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useFrame(({ camera }) => {
    const ring = mesh.current
    if (!ring) return
    const detached = cameraDetached()
    if (detached) {
      // Free fly leaves Ginny behind: keep the ring on the camera so the map stays framed.
      ring.position.copy(camera.position)
    } else {
      // Follow Ginny, not the chase camera, so orbiting the view does not slide the ranges.
      // A little short of 1 lets them drift slightly as she crosses the map.
      const { follow } = horizonTuning
      ring.position.set(roverLive.craft.x * follow, roverLive.craft.y, roverLive.craft.z * follow)
    }
    const { live } = useCampaign.getState()
    const storm = detached ? null : currentStorm(live)
    paintMountains(stormGrade(skyAt(live.absSeconds, timeTuning, dayHorizon), storm), storm?.haze ?? 0, ring.position)
    // The ranges are far past a storm's haze.
    ring.visible = mountainsShown()
  })

  return (
    <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={horizonRenderOrder} />
  )
}
