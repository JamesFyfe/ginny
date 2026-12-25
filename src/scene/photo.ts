import { PerspectiveCamera, type Camera, type Object3D, type Scene } from 'three'
import { shadowLayers } from '../config/graphics.ts'
import { cameraTuning } from '../config/tuning.ts'
import { timeTuning } from '../config/time.ts'
import { lightShining } from '../game/campaign.ts'
import { axesFromQuat } from '../game/quat.ts'
import { sunAt } from '../game/time.ts'
import { clamp } from '../game/vec.ts'
import { useCampaign } from '../state/campaign.ts'

/** Saved pictures: the full image and the gallery thumbnail, in pixels across. JPEG quality 0..1. */
export const photoTuning = {
  width: 1280,
  thumbWidth: 320,
  quality: 0.88,
} as const

/**
 * Night exposure (docs/missions.md "Night and cold"): the onboard camera cannot
 * see in the dark, so a night picture comes out nearly black, with a faint
 * starlight left. With the landing light the middle of the frame, where the
 * beam lands, keeps its brightness and the edges fall to black.
 */
export const nightPhotoTuning = {
  /** Sun elevation, radians, where pictures start to darken (the horizon) and are fully dark (about -4°). */
  fadeFrom: 0,
  fadeTo: (-4 * Math.PI) / 180,
  /** What is left in full dark: a faint starlight. */
  starlight: 0.05,
  /** With the light: the lit pool's centre (fractions of width and height from the top left) and radius (of the width). */
  poolX: 0.5,
  poolY: 0.62,
  poolInner: 0.12,
  poolOuter: 0.55,
} as const

export type PhotoExposure = {
  /** 1 by day; falls to `starlight` in full dark. */
  level: number
  /** The landing light is on: keep a lit pool in the middle instead of darkening evenly. */
  lit: boolean
}

/** How bright a picture comes out at sun `elevation`, with or without the landing light. */
export function photoExposure(elevation: number, lightOn: boolean): PhotoExposure {
  const t = clamp((nightPhotoTuning.fadeFrom - elevation) / (nightPhotoTuning.fadeFrom - nightPhotoTuning.fadeTo), 0, 1)
  const smooth = t * t * (3 - 2 * t)
  return { level: 1 - (1 - nightPhotoTuning.starlight) * smooth, lit: lightOn }
}

/** The exposure for a picture taken now, from the campaign's clock and light. */
export function currentExposure(): PhotoExposure {
  const live = useCampaign.getState().live
  return photoExposure(sunAt(live.absSeconds, timeTuning).elevation, lightShining(live))
}

/** Ginny's onboard camera, posed every frame whichever view is on screen. Photos and the frame check use it. */
export function createOnboardCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(cameraTuning.fov, 16 / 9, cameraTuning.near, cameraTuning.far)
  // The terrain's own layer (see src/scene/sunShadowNode.ts).
  camera.layers.enable(shadowLayers.terrain)
  return camera
}

/**
 * Put `camera` on the craft's nose gimbal: `pan` radians right of the nose, then
 * `tilt` radians below level, up to straight down. `at` is the craft's position.
 */
export function aimOnboard(
  camera: Camera,
  at: { x: number; y: number; z: number },
  orientation: { x: number; y: number; z: number; w: number },
  tilt: number,
  pan = 0,
) {
  const body = axesFromQuat(orientation)
  const panCos = Math.cos(pan)
  const panSin = Math.sin(pan)
  // The gimbal's own ahead: the nose swung about the craft's up axis.
  const ahead = {
    x: body.forward.x * panCos + body.right.x * panSin,
    y: body.forward.y * panCos + body.right.y * panSin,
    z: body.forward.z * panCos + body.right.z * panSin,
  }
  const axes = { up: body.up, forward: ahead }
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  camera.position.set(
    at.x + body.up.x * cameraTuning.droneHeight + body.forward.x * cameraTuning.droneForward,
    at.y + body.up.y * cameraTuning.droneHeight + body.forward.y * cameraTuning.droneForward,
    at.z + body.up.z * cameraTuning.droneHeight + body.forward.z * cameraTuning.droneForward,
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
  exposure: PhotoExposure = currentExposure(),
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
  const image = copyCanvas(source, Math.min(photoTuning.width, source.width), exposure)
  // The thumbnail comes from the small copy, already darkened: reading the screen back twice is slow.
  return { image, thumb: copyCanvas(image, photoTuning.thumbWidth) }
}

export function copyCanvas(source: HTMLCanvasElement, width: number, exposure: PhotoExposure = { level: 1, lit: false }): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = Math.round(width)
  out.height = Math.round((width * source.height) / source.width)
  const context = out.getContext('2d')
  if (!context) return out
  context.drawImage(source, 0, 0, out.width, out.height)
  darken(context, out.width, out.height, exposure)
  return out
}

/** Black laid over the picture: even without the light, a pool left clear with it. */
export function darken(context: CanvasRenderingContext2D, width: number, height: number, exposure: PhotoExposure) {
  const dark = 1 - exposure.level
  if (dark <= 0.001) return
  context.save()
  if (exposure.lit) {
    const n = nightPhotoTuning
    const x = width * n.poolX
    const y = height * n.poolY
    const gradient = context.createRadialGradient(x, y, width * n.poolInner, x, y, width * n.poolOuter)
    gradient.addColorStop(0, 'rgba(0,0,0,0)')
    gradient.addColorStop(1, `rgba(0,0,0,${dark})`)
    context.fillStyle = gradient
  } else {
    context.fillStyle = `rgba(0,0,0,${dark})`
  }
  context.fillRect(0, 0, width, height)
  context.restore()
}

export function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', photoTuning.quality))
}
