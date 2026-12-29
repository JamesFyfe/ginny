import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Fn, unpackRGBToNormal, packNormalToRGB, exp, float, max, mix, mrt, normalView, output, pass, sample, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { MaterialBlending, Vector2, type PerspectiveCamera } from 'three'
import { BlendMode, RenderPipeline, type WebGPURenderer } from 'three/webgpu'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { drawWhileCompiling } from './backgroundCompile.ts'
import { drawBehindVideo } from './behindVideo.ts'
import { NearOcclusion, occlusionDepth, reaches } from './nearOcclusion.ts'
import { photoLevel } from './photoShade.ts'
import { skyUniforms } from './skyNodes.ts'
import { smoothOcclusion } from './smoothOcclusion.ts'
import { exposureTuning, postTuning, type QualityPreset } from '../config/graphics.ts'

const bufferSize = new Vector2()
/** Pixels on screen that aoRadius covers one metre away. Follows the window's size and the camera's zoom. */
const aoPixelsAtMetre = uniform(1)
/** The camera's near and far planes: the passes over the finished picture have a camera of their own. */
const near = uniform(0.1)
const far = uniform(1000)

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
 * Quality adds ambient occlusion and bloom before the highlight roll-off
 * shared by both presets. The renderer itself does no tone mapping. Photos and
 * clips are copies of the finished frame, so they carry all of this too.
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
      const depthTexture = occlusionDepth(scenePass.getTextureNode('depth'), postTuning.aoResolution)
      // Past this it has faded out below, by haze or by size, so it is not worked out.
      const wanted = () => reaches(depthTexture, skyUniforms.fogNear.min(aoPixelsAtMetre.div(postTuning.aoGonePixels)), near, far)
      const aoPass = new NearOcclusion(depthTexture, normal, camera, wanted)
      aoPass.resolutionScale = postTuning.aoResolution
      aoPass.samples.value = postTuning.aoSamples
      aoPass.radius.value = postTuning.aoRadius
      aoPass.thickness.value = postTuning.aoThickness
      aoPass.distanceExponent.value = postTuning.aoDistanceExponent
      // AO runs after fog. Keep it local so it cannot outline distant chunk edges in opaque haze.
      const depth = scenePass.getViewZNode().negate()
      const local = smoothstep(skyUniforms.fogNear.mul(0.5), skyUniforms.fogNear, depth).oneMinus()
      // Once its radius is only a few pixels wide, AO reads the wrong neighbours and draws a
      // grid over flat ground (worst when the window's height is odd). Free fly has no fog, so
      // this has to fade by size on screen, not by haze.
      const resolved = smoothstep(postTuning.aoGonePixels, postTuning.aoFullPixels, aoPixelsAtMetre.div(depth))
      const occlusion = smoothOcclusion(aoPass.getTextureNode(), depthTexture, near, far, wanted, postTuning.aoResolution)
      color = color.mul(mix(float(1), occlusion.r, local.mul(resolved).mul(postTuning.aoStrength)))
    }
    // A night photo's exposure, before the bloom: the sky comes in brighter by as much (photoShade.ts).
    color = color.mul(photoLevel())
    if (preset.bloom) {
      color = color.add(bloom(vec4(color.x, color.y, color.z, float(1)), postTuning.bloomStrength, postTuning.bloomRadius, postTuning.bloomThreshold).rgb)
    }
    const finished = softShoulder(color)
    return new RenderPipeline(gl, vec4(finished.x, finished.y, finished.z, float(1)))
  }, [gl, scene, camera, preset.msaa, preset.ao, preset.bloom])

  useEffect(() => () => pipeline.dispose(), [pipeline])

  // Priority 1 takes the frame's render over from react three fiber.
  useFrame(() => {
    const height = gl.getDrawingBufferSize(bufferSize).y
    aoPixelsAtMetre.value = (postTuning.aoRadius * camera.projectionMatrix.elements[5] * height) / 2
    near.value = (camera as PerspectiveCamera).near
    far.value = (camera as PerspectiveCamera).far
    drawBehindVideo(gl, () => drawWhileCompiling(() => pipeline.render()))
  }, 1)

  return null
}
