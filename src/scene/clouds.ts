import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three'
import { Fn, max, smoothstep, texture, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { periodicValue } from './grainTexture.ts'
import { sharedUniform } from './sharedUniform.ts'

// A small tile of smooth noise. Mipmaps soften the filaments as they recede into dust.
const cells = 64
function cloudNoise() {
  const size = 256
  const pixels = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixels[y * size + x] = Math.round(255 * periodicValue(x * cells / size, y * cells / size, cells, 432))
    }
  }
  const tile = new DataTexture(pixels, size, size, RedFormat)
  tile.wrapS = tile.wrapT = RepeatWrapping
  tile.magFilter = LinearFilter
  tile.minFilter = LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

const tile = cloudNoise()
const noise = (p: Node<'vec2'>) => texture(tile, p.div(cells)).r
export const cloudDrift = sharedUniform(0)

/** Thick and thin patches in a dust storm overhead, as a share of its brightness round 1. Even at the horizon, where the haze takes over. */
export const dustChurn = Fn(([dir, drift]: [Node<'vec3'>, Node<'vec2'>]) => {
  const p = dir.xz.div(max(dir.y, 0).add(0.3)).sub(drift)
  const bend = noise(p.mul(2.1)).sub(0.5)
  const q = p.add(vec2(bend, bend.negate()).mul(0.5))
  const dust = noise(q.mul(1.3).add(5)).mul(0.55).add(noise(q.mul(3.4)).mul(0.3)).add(noise(q.mul(8.6)).mul(0.15))
  return dust.sub(0.5).mul(1.5).mul(smoothstep(0.03, 0.35, dir.y)).add(1)
})

export const cloudOpacity = Fn(([dir]: [Node<'vec3'>]) => {
  // Project onto a high layer. The offset limits compression near the horizon.
  const p = dir.xz.div(max(dir.y, 0).add(0.08)).sub(vec2(cloudDrift, cloudDrift.mul(0.22)))
  const bend = noise(p.mul(2.4)).sub(0.5).mul(0.16)
    .add(noise(p.mul(8.7)).sub(0.5).mul(0.034))
    .add(noise(p.mul(31)).sub(0.5).mul(0.008))
  const flow = vec2(p.x, p.y.sub(p.x.mul(0.22)).add(bend))

  // Only the densest patches form clouds. Broad bands carry the body, with fine streaks at the edges.
  const patch = noise(flow.mul(vec2(1.6, 2.1)).add(13)).mul(0.68)
    .add(noise(flow.mul(vec2(3.8, 5.2))).mul(0.32))
  const strands = noise(flow.mul(vec2(4, 14))).mul(0.5)
    .add(noise(flow.mul(vec2(10, 43))).mul(0.32))
    .add(noise(flow.mul(vec2(27, 132))).mul(0.18))
  const body = smoothstep(0.72, 0.94, patch.add(strands.sub(0.5).mul(0.17)))
  return body.mul(strands.mul(0.38).add(0.25)).mul(smoothstep(0.04, 0.26, dir.y))
})
