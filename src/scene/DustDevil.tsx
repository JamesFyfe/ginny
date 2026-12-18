import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, DoubleSide, RepeatWrapping, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { dustDevilTuning } from '../config/urgent.ts'
import { terrainTuning } from '../config/tuning.ts'
import { dustDevilAt } from '../game/dustDevil.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'

/**
 * The dust devil while it lasts (src/game/dustDevil.ts): two spinning, see-through
 * cones of streaked dust that flare as they rise. A placeholder look, to polish later.
 */
export function DustDevil() {
  const group = useRef<Group>(null)
  const outer = useRef<Mesh>(null)
  const inner = useRef<Mesh>(null)
  const texture = useMemo(() => streakTexture(), [])
  useEffect(() => () => texture.dispose(), [texture])
  const { coreRadius, topRadius, height } = dustDevilTuning

  useFrame((_, dt) => {
    const live = useCampaign.getState().live
    const devil = dustDevilAt(live.missions, live.absSeconds)
    const node = group.current
    if (!node) return
    node.visible = devil != null
    if (!devil) return
    node.position.set(devil.x, terrainHeight(devil.x, devil.z, terrainTuning), devil.z)
    // Spins in real time, whatever the game clock does.
    if (outer.current) outer.current.rotation.y += dt * 1.6
    if (inner.current) inner.current.rotation.y += dt * 2.6
    for (const mesh of [outer.current, inner.current]) {
      const material = mesh?.material as MeshBasicMaterial | undefined
      if (material) material.opacity = (mesh === inner.current ? 0.32 : 0.22) * devil.strength
    }
  })

  return (
    <group ref={group} visible={false}>
      <mesh ref={outer} position={[0, height / 2, 0]} renderOrder={2}>
        <cylinderGeometry args={[topRadius, coreRadius * 1.6, height, 32, 1, true]} />
        <meshBasicMaterial color="#c9a27a" map={texture} transparent depthWrite={false} side={DoubleSide} fog />
      </mesh>
      <mesh ref={inner} position={[0, height * 0.35, 0]} renderOrder={2}>
        <cylinderGeometry args={[topRadius * 0.45, coreRadius, height * 0.7, 24, 1, true]} />
        <meshBasicMaterial color="#b98a62" map={texture} transparent depthWrite={false} side={DoubleSide} fog />
      </mesh>
    </group>
  )
}

/** Slanted streaks of dust, thicker low down, fading out toward the top. */
function streakTexture(): CanvasTexture {
  const width = 256
  const height = 256
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, width, height)
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let i = 0; i < 140; i += 1) {
      const x = random() * width
      const y = random() * height
      const length = 40 + random() * 120
      ctx.strokeStyle = `rgba(255,255,255,${0.25 + random() * 0.6})`
      ctx.lineWidth = 2 + random() * 8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + length, y - length * 0.35)
      ctx.stroke()
    }
    // Fade out with height: the canvas's top is the column's top.
    const fade = ctx.createLinearGradient(0, 0, 0, height)
    fade.addColorStop(0, 'rgba(0,0,0,1)')
    fade.addColorStop(0.6, 'rgba(0,0,0,0.2)')
    fade.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, width, height)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.repeat.set(3, 1)
  return texture
}
