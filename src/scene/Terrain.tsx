import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Fog, Vector3, type Group } from 'three'
import { terrainMaterial } from './terrainMaterial.ts'
import { strataSteps } from './strataRelief.ts'
import { createGrainTexture } from './grainTexture.ts'
import { UmbraTube } from './UmbraTube.tsx'
import { Vent } from './Vent.tsx'
import { Rocks } from './Rocks.tsx'
import { releaseTerrain, takeTerrain, type TerrainStreamer } from './terrainStreamer.ts'
import { qualityPresets } from '../config/graphics.ts'
import { useGraphics } from '../state/graphics.ts'
import { landingRuts, rutsUntil } from '../game/wheelTracks.ts'
import { useCampaign } from '../state/campaign.ts'
import { landingLive, landingOn } from './landing.ts'
import { rutsBacked, rutsEnd } from './wheelTrackNodes.ts'
import { reportLoading, useLoading } from '../state/loading.ts'

const cameraAt = new Vector3()

/**
 * The whole map as streamed chunks: fine near the camera, coarse far off,
 * hidden past the last hazed silhouettes. The nearest level is the same surface the physics
 * collides with.
 */
export function Terrain({ color }: { color: string }) {
  const group = useRef<Group>(null)
  const grain = useMemo(() => createGrainTexture(), [])
  const material = useMemo(() => terrainMaterial(grain), [grain])
  const [streamer, setStreamer] = useState<TerrainStreamer | null>(null)
  const quality = useGraphics((state) => state.quality)
  const preset = qualityPresets[quality]
  // The far shadow map (Quality) lets ridges and canyon walls shade the ground beyond them.
  const castShadow = preset.terrainShadowMapSize > 0

  useEffect(() => {
    material.color.set(color)
  }, [material, color])

  // Uniforms, so changing the setting does not rebuild the ground.
  useEffect(() => {
    strataSteps.view.value = preset.strataSteps.view
    strataSteps.sun.value = preset.strataSteps.sun
  }, [preset])

  useEffect(() => {
    if (!group.current) return
    setStreamer(takeTerrain(group.current, material))
    return releaseTerrain
  }, [material])

  useEffect(
    () => () => {
      material.dispose()
      grain.dispose()
    },
    [material, grain],
  )

  useFrame(({ camera, scene }) => {
    rutsEnd.value = rutsUntil(useCampaign.getState().live.rover.distance)
    rutsBacked.value = landingOn() ? -landingLive.rolled : landingRuts.metres
    if (!streamer) return
    camera.getWorldPosition(cameraAt)
    const hideBeyond = scene.fog instanceof Fog ? scene.fog.far : Number.POSITIVE_INFINITY
    streamer.update(cameraAt, hideBeyond, castShadow)
    if (!useLoading.getState().open) reportLoading('ground', streamer.progress())
  })

  return (
    <>
      <group ref={group} />
      <UmbraTube grain={grain} />
      <Vent grain={grain} />
      <Suspense fallback={null}>
        <Rocks quality={quality} />
      </Suspense>
    </>
  )
}
