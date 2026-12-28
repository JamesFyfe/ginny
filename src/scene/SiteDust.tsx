import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, Mesh } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { attribute, float, positionGeometry, positionLocal, smoothstep, texture, uniform, vec3 } from 'three/tsl'
import { siteDust, siteDustLook, type SiteDustDef } from '../config/rotorWash.ts'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { groundColor } from '../game/groundColor.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { missionById, missions } from '../game/mission.ts'
import { approach } from '../game/motion.ts'
import { fbm } from '../game/noise.ts'
import { clearedShare } from '../game/rotorWash.ts'
import { createTerrain, terrainHeight, terrainNormal } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { wisps } from './dustNoise.ts'

const terrain = createTerrain(terrainTuning)

/** Height over the ground, m, so the thin edge does not flicker against it. The polygon offset does the rest. */
const lift = 0.015

/**
 * Sand and dust lying over a site until Ginny's rotor wash has blown it away: banked against
 * the float rock's foot, spread over the quarry's mudstone. Each is one small mesh over the
 * ground that thins and draws in as the mission's clear step goes on. The ground itself never
 * changes, so nothing is rebuilt, and a loaded game shows what its save says is left.
 */
export function SiteDust() {
  return siteDust.map((def) => <DustLayer key={def.mission} def={def} />)
}

function DustLayer({ def }: { def: SiteDustDef }) {
  const mesh = useRef<Mesh>(null)
  const layer = useMemo(() => createLayer(def), [def])
  useEffect(
    () => () => {
      layer.geometry.dispose()
      layer.material.dispose()
    },
    [layer],
  )
  const shot = missionById(missions, def.mission)?.shots[def.step]
  const site = sites[def.site]

  useFrame(({ camera }, dt) => {
    const dust = mesh.current
    if (!dust) return
    const left = 1 - clearedShare(useCampaign.getState().live, shot, def.mission, def.step)
    const { cover } = layer
    // Out of sight, or just loaded, it is simply as the rules have it.
    cover.value = dust.visible ? cover.value + (left - cover.value) * approach(1 / siteDustLook.settleSeconds, Math.min(dt, 0.1)) : left
    dust.visible = cover.value > 0.004 && Math.hypot(camera.position.x - site.x, camera.position.z - site.z) < siteDustLook.seenWithin
  })

  return (
    <mesh
      ref={mesh}
      geometry={layer.geometry}
      material={layer.material}
      position={[site.x, 0, site.z]}
      renderOrder={0.5}
      visible={false}
      receiveShadow
    />
  )
}

function createLayer(def: SiteDustDef) {
  const cover = uniform(1)
  const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false })
  material.polygonOffset = true
  material.polygonOffsetFactor = -2
  material.polygonOffsetUnits = -2
  const edge = attribute<'float'>('edge', 'float')
  const bank = attribute<'float'>('bank', 'float')
  const spot = positionGeometry.xz
  const grain = texture(wisps, spot.div(3.1)).r
  const fine = texture(wisps, spot.div(0.83)).g
  const [r, g, b] = sandColor(def)
  material.positionNode = positionLocal.add(vec3(0, bank.mul(cover), 0))
  material.colorNode = vec3(r, g, b).mul(grain.sub(0.5).mul(0.3).add(fine.sub(0.5).mul(0.26)).add(1))
  // It goes from the edge inward, and in ragged patches: bare ground shows through before the last of it leaves.
  // Lying flat, it thins out from the middle, so it has no outline of its own.
  const flat = def.inner == null
  const thick = flat
    ? float(1).sub(edge).mul(cover.sqrt()).mul(1.7).sub(grain.mul(0.6)).sub(fine.mul(0.35))
    : float(1).sub(edge.mul(edge)).mul(cover.sqrt()).mul(1.5).sub(grain.mul(0.3)).sub(fine.mul(0.2))
  material.opacityNode = smoothstep(0, flat ? 0.6 : 0.3, thick)
  return { geometry: dustGeometry(def), material, cover }
}

/** The colour of the sand lying round about, as the ground's own shader shows it (terrainMaterial.ts groundTint). Linear. */
function sandColor(def: SiteDustDef): [number, number, number] {
  const { x, z } = sites[def.site]
  const one = new Float32Array(3)
  const sum = [0, 0, 0]
  const around = 8
  for (let i = 0; i < around; i += 1) {
    const angle = (i / around) * Math.PI * 2
    const px = x + Math.cos(angle) * def.colorFrom
    const pz = z + Math.sin(angle) * def.colorFrom
    groundColor(px, pz, terrainNormal(px, pz, terrainTuning), terrainTuning, one, 0, terrainHeight(px, pz, terrainTuning))
    for (let c = 0; c < 3; c += 1) sum[c] += one[c] / around
  }
  const { tint } = siteDustLook
  return [sum[0] * 0.71 * tint[0], sum[1] * 0.69 * tint[1], sum[2] * 0.68 * tint[2]]
}

/** Rings round the site over the drawn ground. `bank` is how deep the dust lies there when none has gone, `edge` how far out it is, 0..1. */
function dustGeometry(def: SiteDustDef): BufferGeometry {
  const { spokes, rings, tail } = siteDustLook
  const { x, z } = sites[def.site]
  const inner = def.inner ?? 0
  const positions: number[] = []
  const full: number[] = []
  const bank: number[] = []
  const edge: number[] = []
  const index: number[] = []
  for (let i = 0; i <= spokes; i += 1) {
    const angle = ((i % spokes) / spokes) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const ragged = 1 + (def.inner == null ? 0.55 : 0.18) * fbm(x + cos * 2.2, z + sin * 2.2, 2, 2, 517)
    // Sand gathers behind what stands in the wind, and the wind here is from the north.
    const reach = def.radius * ragged * (def.inner == null ? 1 : 1 + tail * Math.max(0, sin) ** 3)
    for (let j = 0; j <= rings; j += 1) {
      const share = j / rings
      const px = cos * reach * share
      const pz = sin * reach * share
      const out = Math.min(1, Math.max(0, (reach * share - inner) / (reach - inner)))
      const depth = def.depth * (1 - out) ** 1.6
      const ground = tileSurfaceHeight(heightTile(terrain, tileIndex(x + px), tileIndex(z + pz)), x + px, z + pz) + lift
      positions.push(px, ground, pz)
      full.push(px, ground + depth, pz)
      bank.push(depth)
      edge.push(share)
      const v = i * (rings + 1) + j
      if (i < spokes && j < rings) index.push(v, v + rings + 1, v + 1, v + 1, v + rings + 1, v + rings + 2)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setIndex(index)
  // Lit as the full bank; the few centimetres left at the end do not show the difference.
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(full), 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('bank', new BufferAttribute(new Float32Array(bank), 1))
  geometry.setAttribute('edge', new BufferAttribute(new Float32Array(edge), 1))
  return geometry
}
