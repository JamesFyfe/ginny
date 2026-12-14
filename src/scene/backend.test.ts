import { describe, expect, it } from 'vitest'
import { rendererBackendName } from './backend.ts'

describe('rendererBackendName', () => {
  it('reports WebGPU when that backend is active', () => {
    expect(rendererBackendName({ backend: { isWebGPUBackend: true } })).toBe('WebGPU')
  })

  it('reports WebGL for the fallback backend', () => {
    expect(rendererBackendName({ backend: { isWebGLBackend: true } })).toBe('WebGL')
  })

  it('reports WebGL when the renderer has no backend flag', () => {
    expect(rendererBackendName({})).toBe('WebGL')
  })
})
