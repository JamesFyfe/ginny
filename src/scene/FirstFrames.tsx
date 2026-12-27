import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { reportLoading, sceneLoaded, useLoading } from '../state/loading.ts'

/** Smooth frames in a row that count as settled. */
const steadyFrames = 4
/** A frame this quick is not held up by shaders compiling or meshes uploading, seconds. */
const steadyDt = 0.1
/** A slow machine never gets there: long enough for its shaders, then show the game anyway, seconds. */
const longestWait = 4
/** Most of that wait one frame can use up. Shaders new to the machine can stall a single frame for longer than all of it. */
const longestFrame = 0.5

/**
 * The last loading step. The first frames with everything in them stall while the
 * graphics card compiles and uploads, so the loading screen stays up until they run smoothly.
 */
export function FirstFrames() {
  const steady = useRef(0)
  const waited = useRef(0)
  useFrame((_, dt) => {
    if (useLoading.getState().open || !sceneLoaded()) return
    waited.current += Math.min(dt, longestFrame)
    steady.current = dt < steadyDt ? steady.current + 1 : 0
    if (steady.current >= steadyFrames || waited.current > longestWait) reportLoading('frames')
  }, 2) // After PostEffects has drawn.
  return null
}
