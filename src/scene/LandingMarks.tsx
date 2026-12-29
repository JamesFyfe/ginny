import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { markLook } from '../config/flightRecord.ts'
import type { LandingMark } from '../game/flightRecord.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'
import { drawnMarks } from './landingMarkNodes.ts'

/** Hands the ground the marks nearest the camera, and brings a new one out as the dust settles. */
export function LandingMarks() {
  const shown = useRef<WeakMap<LandingMark, number> | null>(null)

  useFrame(({ camera }, dt) => {
    const { marks } = useCampaign.getState().live.record
    if (!shown.current) {
      // Those from a save were there before.
      shown.current = new WeakMap(marks.map((mark) => [mark, 1]))
    }
    const { x, z } = camera.position
    const away = (mark: LandingMark) => (mark.x - x) ** 2 + (mark.z - z) ** 2
    const near = marks.length > markLook.drawn ? [...marks].sort((a, b) => away(a) - away(b)) : marks
    const step = useFlightHud.getState().paused ? 0 : dt / markLook.showSeconds
    drawnMarks.forEach((slot, index) => {
      const mark = near[index]
      if (!mark) {
        slot.value.w = 0
        return
      }
      const out = Math.min(1, (shown.current?.get(mark) ?? 0) + step)
      shown.current?.set(mark, out)
      slot.value.set(mark.x, mark.z, mark.yaw, out)
    })
  })

  return null
}
