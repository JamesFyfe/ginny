import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { Euler, PerspectiveCamera, Vector3 } from 'three'
import { cameraTuning } from '../config/tuning.ts'
import { useSandbox } from '../state/sandbox.ts'
import { freeFlyTuning, toggleFreeFly, useFreeFly } from './freeFly.ts'
import { useFlightHud } from './hud.ts'
import { useMenu } from './menu.ts'

const forward = new Vector3()
const right = new Vector3()
const move = new Vector3()
const look = new Euler(0, 0, 0, 'YXZ')
const pitchLimit = Math.PI / 2 - 0.01

/**
 * Sandbox free fly camera. With the mouse captured: the mouse looks, W/A/S/D move,
 * Space or E climbs, Q descends, Shift goes faster and the wheel sets the speed.
 * V toggles it (sandbox only), except in the onboard view, where V records.
 */
export function FreeFlyCamera() {
  const on = useFreeFly((state) => state.on)
  const camera = useThree((state) => state.camera)
  const held = useRef(new Set<string>())
  const speed = useRef<number>(freeFlyTuning.speed)
  const yaw = useRef(0)
  const pitch = useRef(0)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
      if (event.code !== 'KeyV' || event.repeat || !useSandbox.getState().on) return
      // Through the onboard camera V records (useFlightInput.ts); it still brings free fly back from anywhere.
      if (!useFreeFly.getState().on && useFlightHud.getState().cameraMode === 'drone') return
      toggleFreeFly()
      // Used up: the same press must not start a recording as well.
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!on) return
    const keys = held.current
    const onKeyDown = (event: KeyboardEvent) => keys.add(event.code)
    const onKeyUp = (event: KeyboardEvent) => keys.delete(event.code)
    const onBlur = () => keys.clear()
    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement === null) return
      yaw.current -= event.movementX * freeFlyTuning.lookSensitivity
      pitch.current = Math.max(
        -pitchLimit,
        Math.min(pitchLimit, pitch.current - event.movementY * freeFlyTuning.lookSensitivity),
      )
    }
    const onWheel = (event: WheelEvent) => {
      if (document.pointerLockElement === null) return
      const step = event.deltaY < 0 ? freeFlyTuning.wheelStep : 1 / freeFlyTuning.wheelStep
      speed.current = Math.max(freeFlyTuning.minSpeed, Math.min(freeFlyTuning.maxSpeed, speed.current * step))
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('wheel', onWheel, { passive: true })
    return () => {
      keys.clear()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('wheel', onWheel)
    }
  }, [on])

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    if (on) {
      // Start from wherever the camera already is, looking the same way.
      look.setFromQuaternion(camera.quaternion, 'YXZ')
      yaw.current = look.y
      pitch.current = Math.max(-pitchLimit, Math.min(pitchLimit, look.x))
      camera.up.set(0, 1, 0)
      camera.far = freeFlyTuning.far
    } else {
      camera.far = cameraTuning.far
    }
    camera.updateProjectionMatrix()
  }, [on, camera])

  useFrame((_, dt) => {
    if (!on || useMenu.getState().page != null) return
    look.set(pitch.current, yaw.current, 0, 'YXZ')
    camera.quaternion.setFromEuler(look)

    // Keys only move the camera while the mouse is captured, like flying.
    if (document.pointerLockElement === null) return
    const down = (code: string) => held.current.has(code)
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    move.set(0, 0, 0)
    move.addScaledVector(forward, (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0))
    move.addScaledVector(right, (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0))
    move.y += (down('Space') || down('KeyE') ? 1 : 0) - (down('KeyQ') ? 1 : 0)
    if (move.lengthSq() === 0) return
    const boost = down('ShiftLeft') || down('ShiftRight') ? freeFlyTuning.boost : 1
    move.normalize().multiplyScalar(speed.current * boost * Math.min(dt, 0.1))
    camera.position.add(move)
  })

  return null
}
