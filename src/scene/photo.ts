import { PerspectiveCamera, type Camera, type Object3D, type Scene } from 'three'
import { cameraTuning } from '../config/tuning.ts'
import { axesFromQuat } from '../game/quat.ts'

/** Saved pictures: the full image and the gallery thumbnail, in pixels across. JPEG quality 0..1. */
export const photoTuning = {
  width: 1280,
  thumbWidth: 320,
  quality: 0.88,
} as const

/** Ginny's onboard camera, posed every frame whichever view is on screen. Photos and the frame check use it. */
export function createOnboardCamera(): PerspectiveCamera {
  return new PerspectiveCamera(cameraTuning.fov, 16 / 9, cameraTuning.near, cameraTuning.far)
}

/**
 * Put `camera` on the craft's nose gimbal: `tilt` radians below the nose, from
 * level ahead to straight down. `at` is the craft's position.
 */
export function aimOnboard(
  camera: Camera,
  at: { x: number; y: number; z: number },
  orientation: { x: number; y: number; z: number; w: number },
  tilt: number,
) {
  const axes = axesFromQuat(orientation)
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  camera.position.set(
    at.x + axes.up.x * cameraTuning.droneHeight + axes.forward.x * cameraTuning.droneForward,
    at.y + axes.up.y * cameraTuning.droneHeight + axes.forward.y * cameraTuning.droneForward,
    at.z + axes.up.z * cameraTuning.droneHeight + axes.forward.z * cameraTuning.droneForward,
  )
  camera.up.set(
    axes.up.x * cos + axes.forward.x * sin,
    axes.up.y * cos + axes.forward.y * sin,
    axes.up.z * cos + axes.forward.z * sin,
  )
  camera.lookAt(
    camera.position.x + axes.forward.x * cos - axes.up.x * sin,
    camera.position.y + axes.forward.y * cos - axes.up.y * sin,
    camera.position.z + axes.forward.z * cos - axes.up.z * sin,
  )
  camera.updateMatrixWorld()
}

type Renderer = { render(scene: Scene, camera: Camera): unknown; domElement: HTMLCanvasElement }

/**
 * Render the scene once from the onboard camera and copy it out, sized for the
 * gallery. Runs inside a frame, before the normal render paints over it, so the
 * screen never shows it. `hide` (Ginny's own body) is left out of the shot.
 */
export function capturePhoto(
  gl: Renderer,
  scene: Scene,
  camera: PerspectiveCamera,
  hide: Object3D | null,
): { image: HTMLCanvasElement; thumb: HTMLCanvasElement } | null {
  const source = gl.domElement
  if (!source.width || !source.height) return null
  camera.aspect = source.width / source.height
  camera.updateProjectionMatrix()
  const wasVisible = hide?.visible ?? false
  if (hide) hide.visible = false
  try {
    gl.render(scene, camera)
  } finally {
    if (hide) hide.visible = wasVisible
  }
  return {
    image: copyCanvas(source, Math.min(photoTuning.width, source.width)),
    thumb: copyCanvas(source, photoTuning.thumbWidth),
  }
}

function copyCanvas(source: HTMLCanvasElement, width: number): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = Math.round(width)
  out.height = Math.round((width * source.height) / source.width)
  out.getContext('2d')?.drawImage(source, 0, 0, out.width, out.height)
  return out
}

export function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', photoTuning.quality))
}
