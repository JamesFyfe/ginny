import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Color, DoubleSide, type Mesh } from 'three'
import { attribute, mix, vertexColor } from 'three/tsl'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { horizonTuning } from '../config/horizon.ts'
import { timeTuning } from '../config/time.ts'
import { buildHorizon } from '../game/horizon.ts'
import { currentStorm } from '../game/campaign.ts'
import { skyAt } from '../game/time.ts'
import { useCampaign } from '../state/campaign.ts'
import { cameraDetached } from './freeFly.ts'
import { roverLive } from './roverRig.ts'
import { stormGrade } from './stormSky.ts'
import { hazeColor, viewDirection } from './skyNodes.ts'

/** Drawn after the sky dome and before the ground, which covers the ring wherever it stands. */
export const horizonRenderOrder = -1

/**
 * Distant mountains and Olympus Mons: one flat ring of silhouettes around the
 * camera, coloured from the sky's horizon so the haze and the time of day carry
 * over. No depth, no lighting, no fog: a few thousand vertices in one draw. The
 * haze toward each peak is the sky's own colour in that direction (skyNodes.ts).
 */
export function Horizon({ dayHorizon }: { dayHorizon: string }) {
  const mesh = useRef<Mesh>(null)
  const built = useMemo(() => buildHorizon(horizonTuning), [])
  const geometry = useMemo(() => {
    const next = new BufferGeometry()
    next.setAttribute('position', new BufferAttribute(built.positions, 3))
    next.setAttribute('color', new BufferAttribute(new Float32Array(built.haze.length * 3), 3))
    next.setAttribute('haze', new BufferAttribute(built.haze, 1))
    next.setIndex(new BufferAttribute(built.indices, 1))
    next.computeBoundingSphere()
    return next
  }, [built])
  const paint = useMemo(() => new HorizonPaint(), [])
  const material = useMemo(() => {
    const next = new MeshBasicNodeMaterial({ side: DoubleSide, depthWrite: false, depthTest: false, fog: false })
    next.colorNode = mix(vertexColor(), hazeColor(viewDirection()), attribute('haze', 'float'))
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
    const meshNow = mesh.current
    if (meshNow) {
      if (cameraDetached()) {
        // Free fly leaves Ginny behind: keep the ring on the camera so the map stays framed.
        meshNow.position.copy(camera.position)
      } else {
        // Follow Ginny, not the chase camera, so orbiting the view does not slide the ranges.
        // A little short of 1 lets them drift slightly as she crosses the map.
        const follow = horizonTuning.follow
        meshNow.position.set(roverLive.craft.x * follow, roverLive.craft.y, roverLive.craft.z * follow)
      }
    }
    const live = useCampaign.getState().live
    const storm = cameraDetached() ? null : currentStorm(live)
    // The ranges are far past a storm's haze.
    if (meshNow) meshNow.visible = (storm?.haze ?? 0) < 0.6
    paint.paint(geometry, built.bearing, stormGrade(skyAt(live.absSeconds, timeTuning, dayHorizon), storm))
  })

  return (
    <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={horizonRenderOrder} />
  )
}

class HorizonPaint {
  private readonly horizon = new Color()
  private readonly sun = new Color()
  private readonly shade = new Color()
  private readonly lit = new Color()
  private readonly rock = new Color()
  private lastKey = ''

  paint(
    geometry: BufferGeometry,
    bearing: Float32Array,
    grade: { horizon: string; sun: string; sunIntensity: number; direction: { x: number; y: number; z: number } },
  ) {
    const sunBearing = Math.atan2(grade.direction.x, -grade.direction.z)
    // The sky moves slowly; skip the repaint while nothing visible has changed.
    const key = `${grade.horizon}|${grade.sun}|${sunBearing.toFixed(2)}|${grade.direction.y.toFixed(2)}`
    if (key === this.lastKey) return
    this.lastKey = key
    const colors = geometry.attributes.color as BufferAttribute
    this.horizon.set(grade.horizon)
    this.sun.set(grade.sun)
    this.shade.copy(this.horizon).multiplyScalar(horizonTuning.shade)
    this.lit.copy(this.horizon).multiplyScalar(horizonTuning.lit).lerp(this.sun, horizonTuning.sunWarmth)
    // Only a sun above the horizon lights one side more than the other.
    const sunUp = Math.min(1, Math.max(0, grade.direction.y * 4))
    for (let index = 0; index < bearing.length; index += 1) {
      // Ranges toward the sun are backlit; the ones behind the camera face it. The shader adds the haze.
      const facing = 0.5 - 0.5 * Math.cos(bearing[index] - sunBearing) * sunUp
      this.rock.copy(this.shade).lerp(this.lit, facing)
      colors.setXYZ(index, this.rock.r, this.rock.g, this.rock.b)
    }
    colors.needsUpdate = true
  }
}
