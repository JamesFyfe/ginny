import { OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect } from 'react'
import { PerspectiveCamera } from 'three'
import { mapLayout } from '../config/map.ts'
import { cameraTuning } from '../config/tuning.ts'
import { surveyTuning, useSurvey } from './survey.ts'

const { minX, maxX, minZ, maxZ } = mapLayout.bounds
const centre = { x: (minX + maxX) / 2, y: 20, z: (minZ + maxZ) / 2 }

/** M toggles an orbit camera over the whole map: drag to turn, scroll to zoom, right-drag to pan. */
export function SurveyCamera() {
  const on = useSurvey((state) => state.on)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'KeyM' || event.repeat) return
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      useSurvey.getState().toggle()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    if (on) {
      if (document.pointerLockElement) document.exitPointerLock()
      const [ox, oy, oz] = surveyTuning.offset
      camera.position.set(centre.x + ox, centre.y + oy, centre.z + oz)
      camera.up.set(0, 1, 0)
      camera.near = surveyTuning.near
    } else {
      camera.near = cameraTuning.near
    }
    camera.updateProjectionMatrix()
  }, [on, camera])

  if (!on) return null
  return (
    <OrbitControls
      makeDefault
      target={[centre.x, centre.y, centre.z]}
      minDistance={40}
      maxDistance={5000}
      maxPolarAngle={Math.PI * 0.47}
      screenSpacePanning={false}
    />
  )
}
