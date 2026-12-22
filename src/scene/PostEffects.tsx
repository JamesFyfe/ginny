import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Fn, unpackRGBToNormal, packNormalToRGB, exp, float, max, mix, mrt, normalView, output, pass, sample, smoothstep, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { MaterialBlending } from 'three'
import { BlendMode, RenderPipeline, type WebGPURenderer } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { exposureTuning, postTuning, type QualityPreset } from '../config/graphics.ts'

/**
 * Rolls highlights off toward white above `knee`, leaving everything darker as it
 * was painted. Hue is kept (the brightest channel sets the scale), and very bright
 * light such as the sun's disc fades to white.
 */
export const softShoulder = Fn(([color]: [Node<'vec3'>]) => {
  const { knee, whiteAt } = exposureTuning
  const exposed = color.mul(exposureTuning.exposure)
  const peak = max(exposed.x, max(exposed.y, exposed.z)).max(1e-5)
  const over = peak.sub(knee).max(0)
  const mapped = float(knee).add(float(1 - knee).mul(float(1).sub(exp(over.div(-(1 - knee))))))
  const scaled = exposed.mul(mapped.div(peak).min(1))
  return mix(scaled, vec3(mapped), smoothstep(1, whiteAt, peak))
})

/**
 * The scene draws into a pass and is finished here: ambient occlusion (Quality),
 * bloom on what is brighter than white (Balanced and Quality), then the
 * highlight roll-off. The renderer itself does no tone mapping, so photos
 * (src/scene/photo.ts) keep the painted colours too.
 */
export function PostEffects({ preset }: { preset: QualityPreset }) {
  const gl = useThree((state) => state.gl) as unknown as WebGPURenderer
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)

  const pipeline = useMemo(() => {
    const scenePass = pass(scene, camera, { samples: preset.msaa })
    let color = scenePass.getTextureNode('output').rgb
    if (preset.ao) {
      // Normals from the same pass, carrying each surface's opacity: see-through things
      // (dust puffs, the landing light's beam) blend into the normal behind them instead
      // of stamping their whole quad over it.
      const targets = mrt({ output, normal: vec4(packNormalToRGB(normalView), output.a) })
      // Blend the normal like the colour, so transparency carries over to it.
      targets.setBlendMode('normal', new BlendMode(MaterialBlending))
      scenePass.setMRT(targets)
      const normalTexture = scenePass.getTextureNode('normal')
      const normal = sample((uv) => unpackRGBToNormal(normalTexture.sample(uv)))
      const aoPass = ao(scenePass.getTextureNode('depth'), normal, camera)
      aoPass.resolutionScale = postTuning.aoResolution
      aoPass.radius.value = postTuning.aoRadius
      aoPass.thickness.value = postTuning.aoThickness
      aoPass.distanceExponent.value = postTuning.aoDistanceExponent
      color = color.mul(mix(float(1), aoPass.getTextureNode().r, postTuning.aoStrength))
    }
    if (preset.bloom) {
      color = color.add(bloom(vec4(color.x, color.y, color.z, float(1)), postTuning.bloomStrength, postTuning.bloomRadius, postTuning.bloomThreshold).rgb)
    }
    const finished = softShoulder(color)
    return new RenderPipeline(gl, vec4(finished.x, finished.y, finished.z, float(1)))
  }, [gl, scene, camera, preset.msaa, preset.ao, preset.bloom])

  useEffect(() => () => pipeline.dispose(), [pipeline])

  // Priority 1 takes the frame's render over from react three fiber.
  useFrame(() => {
    pipeline.render()
  }, 1)

  return null
}
