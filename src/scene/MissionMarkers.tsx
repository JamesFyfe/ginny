import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, type Group } from 'three'
import { markerTuning } from '../config/markers.ts'
import { terrainTuning } from '../config/tuning.ts'
import { focusedMission, missionById, missions, openShots, roverSite, shotTarget, subjectSize, type ShotDef } from '../game/mission.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { roverPose } from '../game/rover.ts'
import { createTerrain } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'

/**
 * A thin dotted circle on the ground around each place the open mission's next
 * shot is taken from, or, for a picture of something, a small one round the subject. Nothing else: the briefing says how to find it. Follows the
 * mission picked on the board. Nothing when the board is empty.
 */
export function MissionMarkers() {
  // A primitive key, so the component only re-renders when the wanted shots change.
  const key = useCampaign((state) => {
    const open = focusedMission(state.live.missions, missions, state.live.focus)
    if (!open) return ''
    return openShots(open.def, open.state)
      .map((index) => `${open.def.id}:${index}`)
      .join(',')
  })
  if (!key) return null
  return (
    <>
      {key.split(',').map((entry) => {
        const [id, index] = entry.split(':')
        const shot = missionById(missions, id)?.shots[Number(index)]
        // A picture of Percy needs no ring: the rover is easy to find, and a ring round it only gets in the way.
        return shot?.site && shot.frame !== roverSite ? <ShotMarker key={entry} shot={shot} /> : null
      })}
    </>
  )
}

const terrain = createTerrain(terrainTuning)

/**
 * Height of the ground as drawn up close: the 1 m grid's triangles, which is what
 * the nearest terrain chunks show. The smooth height function sits below those
 * triangles in hollows and on slopes, and a ring draped on it clips under the ground.
 */
function drawnHeight(x: number, z: number): number {
  return tileSurfaceHeight(heightTile(terrain, tileIndex(x), tileIndex(z)), x, z)
}

function ShotMarker({ shot }: { shot: ShotDef }) {
  const group = useRef<Group>(null)
  // A framed picture rings its subject (about its size); a landing, sample or arrival marks the area to land in.
  const radius = shot.frame ? Math.max(markerTuning.subjectRingMetres, subjectSize(shot) / 2) : (shot.radius ?? 5)
  // Percy moves: a landing ring round Percy follows it.
  const moving = shot.site === roverSite
  const ring = useMemo(() => dottedRing(radius), [radius])
  const placed = useRef<{ x: number; z: number } | null>(null)
  useEffect(() => () => ring.dispose(), [ring])

  useFrame(() => {
    const node = group.current
    if (!node) return
    const target = shotTarget(shot, roverPose(useCampaign.getState().live.rover))
    if (!target) return
    const last = placed.current
    if (
      last &&
      (!moving ||
        Math.hypot(last.x - target.x, last.z - target.z) < markerTuning.followRebuildMetres)
    ) {
      return
    }
    placed.current = { x: target.x, z: target.z }
    const ground = drawnHeight(target.x, target.z)
    node.position.set(target.x, ground, target.z)
    drape(ring, target.x, target.z, ground)
  })

  return (
    <group ref={group}>
      <mesh geometry={ring} renderOrder={2}>
        <meshBasicMaterial
          color={markerTuning.color}
          toneMapped={false}
          transparent
          opacity={markerTuning.opacity}
          depthWrite={false}
          side={DoubleSide}
          polygonOffset
          polygonOffsetFactor={-4}
          polygonOffsetUnits={-4}
        />
      </mesh>
    </group>
  )
}

/** Short flat dashes around a circle in local metres; drape() lifts each vertex onto the terrain. */
function dottedRing(radius: number): BufferGeometry {
  const { dashPeriod, dashFill, minDashes, dashSegments } = markerTuning
  const lineWidth = Math.max(markerTuning.lineWidth, radius * markerTuning.lineWidthPerRadius)
  const dashes = Math.max(minDashes, Math.round((Math.PI * 2 * radius) / dashPeriod))
  const inner = Math.max(0.02, radius - lineWidth / 2)
  const outer = radius + lineWidth / 2
  const step = (Math.PI * 2) / dashes
  const points = dashSegments + 1
  const positions = new Float32Array(dashes * points * 2 * 3)
  const index: number[] = []
  for (let dash = 0; dash < dashes; dash += 1) {
    const base = dash * points * 2
    for (let i = 0; i < points; i += 1) {
      const angle = dash * step + (i / dashSegments) * step * dashFill
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      positions.set([c * inner, 0, s * inner, c * outer, 0, s * outer], (base + i * 2) * 3)
      if (i < dashSegments) {
        const a = base + i * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setIndex(index)
  return geometry
}

/** Sets each ring vertex's height to the terrain under it, relative to the centre. */
function drape(geometry: BufferGeometry, cx: number, cz: number, ground: number) {
  const attribute = geometry.getAttribute('position') as BufferAttribute
  const array = attribute.array as Float32Array
  for (let i = 0; i < attribute.count; i += 1) {
    const x = array[i * 3]
    const z = array[i * 3 + 2]
    array[i * 3 + 1] = drawnHeight(cx + x, cz + z) - ground + markerTuning.lift
  }
  attribute.needsUpdate = true
  geometry.computeBoundingSphere()
}
