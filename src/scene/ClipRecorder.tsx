import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { filmFrame, stopRecording } from './recording.ts'

/** Feeds the onboard camera's recording from the screen, in the same task that drew it: later the canvas may be blank. */
export function ClipRecorder() {
  const gl = useThree((state) => state.gl)

  useFrame((_, dt) => filmFrame(gl.domElement, dt), 2) // After PostEffects has drawn.

  useEffect(() => {
    // A hidden page draws nothing: the clip would stand still.
    const onHide = () => {
      if (document.hidden) stopRecording(true)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      stopRecording(true)
    }
  }, [])

  return null
}
