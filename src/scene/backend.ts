export type RendererBackendName = 'WebGPU' | 'WebGL'

/** Names the backend Three picked. WebGPURenderer falls back to WebGL when WebGPU is missing. */
export function rendererBackendName(renderer: object): RendererBackendName {
  if (!('backend' in renderer)) return 'WebGL'

  const backend = renderer.backend
  if (
    typeof backend === 'object' &&
    backend !== null &&
    'isWebGPUBackend' in backend &&
    backend.isWebGPUBackend === true
  ) {
    return 'WebGPU'
  }

  return 'WebGL'
}
