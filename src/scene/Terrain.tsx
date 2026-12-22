import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Fog, Vector3, type Group } from 'three'
import { terrainMaterial } from './terrainMaterial.ts'
import { createGrainTexture } from './grainTexture.ts'
import { UmbraTube } from './UmbraTube.tsx'
import { Rocks } from './Rocks.tsx'
import { TerrainStreamer } from './terrainStreamer.ts'

const cameraAt = new Vector3()

/**
 * The whole map as streamed chunks: fine near the camera, coarse far off,
 * hidden past the fog. The nearest level is the same surface the physics
 * collides with.
 */
export function Terrain({ color }: { color: string }) {
  const group = useRef<Group>(null)
  const grain = useMemo(() => createGrainTexture(), [])
  const material = useMemo(() => terrainMaterial(grain), [grain])
  const [streamer, setStreamer] = useState<TerrainStreamer | null>(null)

  useEffect(() => {
    material.color.set(color)
  }, [material, color])

  useEffect(() => {
    if (!group.current) return
    const next = new TerrainStreamer(group.current, material)
    setStreamer(next)
    return () => next.dispose()
  }, [material])

  useEffect(
    () => () => {
      material.dispose()
      grain.dispose()
    },
    [material, grain],
  )

  useFrame(({ camera, scene }) => {
    if (!streamer) return
    camera.getWorldPosition(cameraAt)
    const hideBeyond = scene.fog instanceof Fog ? scene.fog.far : Number.POSITIVE_INFINITY
    streamer.update(cameraAt, hideBeyond)
  })

  return (
    <>
      <group ref={group} />
      <UmbraTube grain={grain} />
      <Suspense fallback={null}>
        <Rocks shadows={false} dustMap={grain} />
      </Suspense>
    </>
  )
}
