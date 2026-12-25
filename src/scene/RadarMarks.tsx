import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, type Group } from 'three'
import { terrainTuning } from '../config/tuning.ts'
import { readStations } from '../game/radar.ts'
import { surveyById, type P } from '../game/survey.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { radarOverlay } from './filterOverlay.ts'
import { markColors, readDashes, surveyColor, trackDashes } from './radarMarks.ts'
import { openTrace } from './radarScope.ts'
import { recordingNow } from './recording.ts'

const look = { read: { width: 0.22, opacity: 0.32 }, track: { width: 0.16, opacity: 0.26 }, lift: 0.12, piece: 1.5 } as const

/**
 * Faint dashes on the ground where the open radar survey has been read, and Percy's planned
 * track where a survey starts from it. An overlay, like the waypoints: kept out of photos and clips. One
 * small mesh each, made again only when a stretch is read.
 */
export function RadarMarks() {
  const id = useCampaign((state) => openTrace(state.live)?.survey.def.id ?? null)
  const state = useCampaign((campaign) => (id ? campaign.live.surveys?.[id] : undefined))
  const group = useRef<Group>(null)
  const count = state?.stations.length ?? 0
  const survey = id ? surveyById(id) : undefined

  const read = useMemo(() => {
    if (!id || count === 0) return null
    const drawn = surveyById(id)!
    return dashes(readDashes(drawn, readStations(drawn, useCampaign.getState().live.surveys?.[id])), look.read.width)
  }, [id, count])
  const track = useMemo(() => {
    const line = id ? trackDashes(surveyById(id)!) : []
    return line.length > 0 ? dashes(line, look.track.width) : null
  }, [id])
  useEffect(() => () => read?.dispose(), [read])
  useEffect(() => () => track?.dispose(), [track])
  useEffect(() => {
    const root = group.current
    radarOverlay.group = root
    return () => {
      if (radarOverlay.group === root) radarOverlay.group = null
    }
  }, [])

  useFrame(() => {
    if (group.current) group.current.visible = !recordingNow()
  })

  return (
    <group ref={group}>
      {read && survey ? <Dashes geometry={read} color={surveyColor(survey)} opacity={look.read.opacity} /> : null}
      {track ? <Dashes geometry={track} color={markColors.track} opacity={look.track.opacity} /> : null}
    </group>
  )
}

function Dashes({ geometry, color, opacity }: { geometry: BufferGeometry; color: string; opacity: number }) {
  return (
    <mesh geometry={geometry} renderOrder={2}>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={DoubleSide} toneMapped={false} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
    </mesh>
  )
}

/** Flat strips laid on the ground, cut into short pieces so they follow it. */
function dashes(lines: readonly [P, P][], width: number): BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  for (const [a, b] of lines) {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-3) continue
    const side = { x: (-(b.z - a.z) / length) * (width / 2), z: ((b.x - a.x) / length) * (width / 2) }
    const pieces = Math.max(1, Math.ceil(length / look.piece))
    for (let i = 0; i <= pieces; i += 1) {
      const t = i / pieces
      for (const sign of [-1, 1]) {
        const x = a.x + (b.x - a.x) * t + side.x * sign
        const z = a.z + (b.z - a.z) * t + side.z * sign
        positions.push(x, terrainHeight(x, z, terrainTuning) + look.lift, z)
      }
      if (i === 0) continue
      const k = positions.length / 3 - 4
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  return geometry
}
