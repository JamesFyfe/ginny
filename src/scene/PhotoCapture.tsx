import { useFrame, useThree } from '@react-three/fiber'
import type { Object3D } from 'three'
import { useGallery } from '../state/gallery.ts'
import { filterOverlay, radarOverlay, scannerOverlay, starChartOverlay, waypointOverlay, winchOverlay } from './filterOverlay.ts'
import { canvasToJpeg, copyCanvas, currentExposure, photoTuning, shutter } from './photo.ts'
import { shadePhoto } from './photoShade.ts'

/** Overlays left out of that frame, to put back once it is copied. */
let hidden: Object3D[] = []

/**
 * Takes photos from the screen. They are only shot through the onboard camera, so the frame
 * being drawn is already the picture and is copied like a clip's (ClipRecorder.tsx). Do not
 * render the scene again for it: a render outside PostEffects needs its own shader for every
 * material, which froze the game for up to seconds on the first photo.
 */
export function PhotoCapture() {
  const gl = useThree((state) => state.gl)

  useFrame(() => {
    if (!shutter.pressed) return
    // The filter's outlines, the scanner's labels, the waypoints, the radar's dashes, the winch's marks
    // and the star names are not in the picture. They miss this one frame on screen, just before the flash.
    hidden = [filterOverlay, scannerOverlay, waypointOverlay, radarOverlay, winchOverlay, starChartOverlay].flatMap(({ group }) => (group?.visible ? [group] : []))
    for (const group of hidden) group.visible = false
    // By night the ground comes out dark and the stars do not.
    shadePhoto(currentExposure())
  }, 0.5) // After everything has moved, before PostEffects draws.

  useFrame(() => {
    if (!shutter.pressed) return
    const meta = shutter.pressed
    shutter.pressed = null
    for (const group of hidden) group.visible = true
    hidden = []
    shadePhoto(null)
    const source = gl.domElement
    if (!source.width || !source.height) return
    const image = copyCanvas(source, Math.min(photoTuning.width, source.width))
    // From the small copy: reading the screen twice is slow.
    const thumb = copyCanvas(image, photoTuning.thumbWidth)
    void Promise.all([canvasToJpeg(image), canvasToJpeg(thumb)]).then(([full, small]) => {
      if (full && small) void useGallery.getState().add(meta, full, small)
    })
  }, 2) // After PostEffects has drawn, in the same task: later the canvas may be blank.

  return null
}
