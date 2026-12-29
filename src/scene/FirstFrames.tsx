import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { shadersWaiting } from './backgroundCompile.ts'
import { frameDrawn } from './behindVideo.ts'
import { reportLoading, sceneLoaded, useLoading } from '../state/loading.ts'

/** Smooth frames in a row that count as settled. */
const steadyFrames = 4
/** A frame this quick is not held up by shaders compiling or meshes uploading, seconds. */
const steadyDt = 0.1
/** A slow machine never gets there: long enough for its shaders, then show the game anyway, seconds. */
const longestWait = 4
/** Most of that wait one frame can use up. Shaders new to the machine can stall a single frame for longer than all of it. */
const longestFrame = 0.5

/** Each view of the look around overlaps the last by this share, so nothing falls between two. */
const viewOverlap = 0.25

const up = new Vector3(0, 1, 0)

/** How many views it takes to see all the way round. */
function viewsAround(camera: PerspectiveCamera): number {
  const width = 2 * Math.atan(Math.tan(MathUtils.degToRad(camera.fov) / 2) * camera.aspect)
  return Math.ceil((2 * Math.PI) / (width * (1 - viewOverlap)))
}

/**
 * The last loading step. Things are compiled and uploaded the first time they are in view, which
 * stalls the frame, so the camera looks all the way round behind the loading screen before the
 * player can. Then the screen stays up until frames run smoothly.
 */
export function FirstFrames() {
  const steady = useRef(0)
  const waited = useRef(0)
  /** Views drawn so far, and the camera's own direction while it is turned away. */
  const looked = useRef(0)
  const ahead = useRef<Quaternion | null>(null)

  useFrame(({ camera }) => {
    if (useLoading.getState().open || !sceneLoaded() || !(camera instanceof PerspectiveCamera)) return
    if (looked.current >= viewsAround(camera)) return
    ahead.current = camera.quaternion.clone()
    camera.rotateOnWorldAxis(up, (looked.current / viewsAround(camera)) * 2 * Math.PI)
  }, 0.4) // After the flight camera moves, before Rocks picks what is in view.

  useFrame(({ camera }, dt) => {
    if (useLoading.getState().open || !sceneLoaded()) return
    if (ahead.current) {
      camera.quaternion.copy(ahead.current)
      ahead.current = null
      if (frameDrawn()) looked.current += 1
      return
    }
    // Shaders are still being built in the background, so not everything is drawn yet.
    if (shadersWaiting() > 0 || !frameDrawn()) return
    waited.current += Math.min(dt, longestFrame)
    steady.current = dt < steadyDt ? steady.current + 1 : 0
    if (steady.current >= steadyFrames || waited.current > longestWait) reportLoading('frames')
  }, 2) // After PostEffects has drawn.
  return null
}
