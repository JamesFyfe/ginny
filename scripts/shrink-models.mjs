/**
 * Shrinks the two NASA models for the web. Run it on a fresh export, never on its own output:
 *
 *   npm install --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
 *   node scripts/shrink-models.mjs perseverance.glb public/models/perseverance.glb --geometry
 *   node scripts/shrink-models.mjs ingenuity.glb public/models/ingenuity.glb
 *
 * The full-size exports are in git: `git show 02e23eb:public/models/perseverance.glb`.
 *
 * Nodes, pivots, names and materials stay exactly as they were: the game finds and moves
 * parts by name. `--geometry` packs the meshes too. Not for ingenuity.glb: the physics reads
 * its corners straight from the file (src/game/glbMesh.ts), and its size is all textures.
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions'
import { reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

/** The least a texture may match its original, dB. Differences this small do not show. */
const leastMatch = 45
/** A texture that would shrink by less than this share is left as it was. */
const worthwhile = 0.8
/** Corners are rounded to at most this, metres, normals and texture coordinates to these steps. */
const cornerStep = 0.00003
const normalSteps = 512
const uvSteps = 16384

const [from, to, ...flags] = process.argv.slice(2)
if (!from || !to) throw new Error('Usage: node scripts/shrink-models.mjs <from.glb> <to.glb> [--geometry]')

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const model = await io.read(from)
const root = model.getRoot()
if (root.listExtensionsRequired().length > 0) throw new Error(`${from} is already shrunk. Start from the full-size export.`)

const pixels = (image) => sharp(image).ensureAlpha().toColourspace('srgb').raw().toBuffer()

/** How closely two pictures match, dB. */
function match(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2
  return sum === 0 ? Infinity : 10 * Math.log10(255 ** 2 / (sum / a.length))
}

async function shrinkTexture(texture) {
  const source = Buffer.from(texture.getImage())
  const original = await pixels(source)
  const tries = [80, 85, 90, 95].map((quality) => ['image/webp', (image) => image.webp({ quality, smartSubsample: true, effort: 6 })])
  tries.push(['image/webp', (image) => image.webp({ nearLossless: true, quality: 60, effort: 6 })])
  // JPEG can keep colour at full detail, which normal maps need. It has no transparency.
  if ((await sharp(source).stats()).isOpaque) {
    for (const quality of [85, 90, 95]) tries.push(['image/jpeg', (image) => image.jpeg({ quality, chromaSubsampling: '4:4:4', mozjpeg: true })])
  }
  let best = { type: texture.getMimeType(), data: source, limit: source.length * worthwhile }
  for (const [type, encode] of tries) {
    const data = await encode(sharp(source)).toBuffer()
    if (data.length < best.limit && match(original, await pixels(data)) >= leastMatch) best = { type, data, limit: data.length }
  }
  console.log(`${texture.getName()}: ${source.length} -> ${best.data.length} ${best.type}`)
  if (best.data === source) return
  texture.setImage(new Uint8Array(best.data)).setMimeType(best.type)
  if (best.type === 'image/webp') model.createExtension(EXTTextureWebP).setRequired(true)
}

/** Rounds to a power of two, so the numbers pack well and stay exact. */
function round(accessor, steps) {
  const values = accessor.getArray().slice()
  for (let i = 0; i < values.length; i += 1) values[i] = Math.round(values[i] * steps) / steps
  accessor.setArray(values)
}

async function shrinkGeometry() {
  /** The largest each mesh is drawn at: some parts are modelled far bigger or smaller than they appear. */
  const scales = new Map()
  for (const node of root.listNodes()) {
    const mesh = node.getMesh()
    if (mesh) scales.set(mesh, Math.max(scales.get(mesh) ?? 0, ...node.getWorldScale().map(Math.abs)))
  }
  const steps = new Map()
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      // No material reads the second and third sets of texture coordinates.
      for (const name of ['TEXCOORD_1', 'TEXCOORD_2']) primitive.getAttribute(name)?.dispose()
      const corners = primitive.getAttribute('POSITION')
      const needed = 2 ** Math.ceil(Math.log2(scales.get(mesh) / cornerStep))
      steps.set(corners, Math.max(steps.get(corners) ?? 0, needed))
      if (primitive.getAttribute('NORMAL')) steps.set(primitive.getAttribute('NORMAL'), normalSteps)
      if (primitive.getAttribute('TEXCOORD_0')) steps.set(primitive.getAttribute('TEXCOORD_0'), uvSteps)
    }
  }
  for (const [accessor, count] of steps) round(accessor, count)
  await model.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  model.createExtension(EXTMeshoptCompression).setRequired(true)
}

for (const material of root.listMaterials()) {
  for (const kind of ['BaseColor', 'Normal', 'MetallicRoughness', 'Occlusion', 'Emissive']) {
    if (material[`get${kind}Texture`]() && material[`get${kind}TextureInfo`]().getTexCoord() !== 0) {
      throw new Error(`${material.getName()} reads a texture coordinate set this script would drop.`)
    }
  }
}
await Promise.all(root.listTextures().map(shrinkTexture))
if (flags.includes('--geometry')) await shrinkGeometry()
await io.write(to, model)
