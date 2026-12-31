import type { WebGPURenderer } from 'three/webgpu'
import { useLoading } from '../state/loading.ts'

/**
 * While the game loads, the shaders its picture needs are built in the background. Building one
 * the usual way holds up the browser's graphics process, which also puts the opening scene's video
 * on screen, so the video stuck for seconds. Until its shader is there a thing is not drawn: three
 * checks that itself. Once the game is open they are built on the spot as usual, so nothing is
 * ever missing from play.
 */
type Create = (renderObject: unknown, promises: Promise<unknown>[] | null) => void

let drawing = false
let waiting = 0

/** Shaders still being built. */
export function shadersWaiting(): number {
  return waiting
}

/** Draws the picture with `render`, leaving shaders it lacks to the background while the game loads, or `always`. */
export function drawWhileCompiling(render: () => void, always = false) {
  drawing = always || !useLoading.getState().open
  try {
    render()
  } finally {
    drawing = false
  }
}

/** Teaches `renderer` to. Only pictures drawn through drawWhileCompiling: a texture made once must be made whole. */
export function compileInBackground(renderer: WebGPURenderer) {
  const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean; createRenderPipeline: Create }
  if (!backend.isWebGPUBackend) return
  const create = backend.createRenderPipeline.bind(backend)
  backend.createRenderPipeline = (renderObject, promises) => {
    if (promises || !drawing) return create(renderObject, promises)
    const built: Promise<unknown>[] = []
    create(renderObject, built)
    waiting += 1
    void Promise.allSettled(built).then(() => {
      waiting -= 1
    })
  }
}
