/**
 * Reads mesh vertices out of a GLB in the scene's local frame.
 * The same frame the model sits in when a group above it is moved.
 */

export type MeshCloud = {
  name: string
  vertices: Float32Array
}

type GltfNode = {
  name?: string
  mesh?: number
  children?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
}

type GltfPrimitive = {
  attributes: { POSITION?: number }
}

type GltfMesh = {
  primitives: GltfPrimitive[]
}

type GltfAccessor = {
  bufferView?: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
}

type GltfBufferView = {
  byteOffset?: number
  byteLength: number
  byteStride?: number
}

type Gltf = {
  nodes?: GltfNode[]
  meshes?: GltfMesh[]
  accessors?: GltfAccessor[]
  bufferViews?: GltfBufferView[]
}

const floatType = 5126

/**
 * `groupNames` merges every mesh under the nearest ancestor with one of those
 * names, so a leg's child meshes become one hull.
 */
export function meshesFromGlb(bytes: Uint8Array, groupNames: readonly string[] = []): MeshCloud[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))
  const gltf = JSON.parse(json) as Gltf
  // Chunk length includes the 4-byte padding, so the BIN header follows the JSON chunk.
  const binHeader = 20 + jsonLength
  const bin = bytes.subarray(binHeader + 8)

  const nodes = gltf.nodes ?? []
  const parent = new Array<number>(nodes.length).fill(-1)
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) parent[child] = index
  })

  const names = new Set(groupNames)
  const world = nodes.map((_, index) => worldMatrix(nodes, parent, index))
  const grouped = new Map<string, number[]>()
  const clouds: MeshCloud[] = []
  nodes.forEach((node, index) => {
    if (node.mesh == null) return
    const mesh = gltf.meshes?.[node.mesh]
    if (!mesh) return
    const points: number[] = []
    for (const primitive of mesh.primitives) {
      const accessor = gltf.accessors?.[primitive.attributes.POSITION ?? -1]
      if (!accessor || accessor.type !== 'VEC3') continue
      readPositions(bin, gltf, accessor, world[index], points)
    }
    if (points.length === 0) return
    if (names.size === 0) {
      clouds.push({ name: node.name ?? '', vertices: new Float32Array(points) })
      return
    }
    const group = ancestorName(nodes, parent, index, names) ?? node.name ?? ''
    const list = grouped.get(group)
    if (list) list.push(...points)
    else grouped.set(group, points)
  })
  if (names.size === 0) return clouds
  return [...grouped].map(([name, points]) => ({ name, vertices: new Float32Array(points) }))
}

function ancestorName(
  nodes: readonly GltfNode[],
  parent: readonly number[],
  index: number,
  names: ReadonlySet<string>,
): string | null {
  for (let cursor = index; cursor >= 0; cursor = parent[cursor]) {
    const name = nodes[cursor]?.name
    if (name && names.has(name)) return name
  }
  return null
}

export async function readModel(file: string): Promise<Uint8Array> {
  if (typeof window === 'undefined') {
    const specifier = 'node:fs'
    const { readFileSync } = (await import(specifier)) as {
      readFileSync: (path: URL) => Uint8Array
    }
    return new Uint8Array(readFileSync(new URL(`../../public/${file}`, import.meta.url)))
  }
  const response = await fetch(`${import.meta.env.BASE_URL}${file}`)
  if (!response.ok) throw new Error(`Missing model ${file}`)
  return new Uint8Array(await response.arrayBuffer())
}

function worldMatrix(nodes: readonly GltfNode[], parent: readonly number[], index: number): Float32Array {
  const chain: number[] = []
  for (let cursor = index; cursor >= 0; cursor = parent[cursor]) chain.push(cursor)
  chain.reverse()
  let world = identity()
  for (const nodeIndex of chain) {
    const node = nodes[nodeIndex]
    world = multiply(world, localMatrix(node))
  }
  return world
}

function localMatrix(node: GltfNode): Float32Array {
  const t = node.translation ?? [0, 0, 0]
  const r = node.rotation ?? [0, 0, 0, 1]
  const s = node.scale ?? [1, 1, 1]
  const x = r[0]
  const y = r[1]
  const z = r[2]
  const w = r[3]
  const x2 = x + x
  const y2 = y + y
  const z2 = z + z
  const xx = x * x2
  const xy = x * y2
  const xz = x * z2
  const yy = y * y2
  const yz = y * z2
  const zz = z * z2
  const wx = w * x2
  const wy = w * y2
  const wz = w * z2
  const matrix = identity()
  matrix[0] = (1 - (yy + zz)) * s[0]
  matrix[1] = (xy + wz) * s[0]
  matrix[2] = (xz - wy) * s[0]
  matrix[4] = (xy - wz) * s[1]
  matrix[5] = (1 - (xx + zz)) * s[1]
  matrix[6] = (yz + wx) * s[1]
  matrix[8] = (xz + wy) * s[2]
  matrix[9] = (yz - wx) * s[2]
  matrix[10] = (1 - (xx + yy)) * s[2]
  matrix[12] = t[0]
  matrix[13] = t[1]
  matrix[14] = t[2]
  return matrix
}

function readPositions(
  bin: Uint8Array,
  gltf: Gltf,
  accessor: GltfAccessor,
  transform: Float32Array,
  into: number[],
) {
  if (accessor.componentType !== floatType || accessor.bufferView == null) return
  const bufferView = gltf.bufferViews?.[accessor.bufferView]
  if (!bufferView) return
  const start = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  const stride = bufferView.byteStride ?? 12
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
  for (let index = 0; index < accessor.count; index += 1) {
    const offset = start + index * stride
    const x = view.getFloat32(offset, true)
    const y = view.getFloat32(offset + 4, true)
    const z = view.getFloat32(offset + 8, true)
    into.push(
      transform[0] * x + transform[4] * y + transform[8] * z + transform[12],
      transform[1] * x + transform[5] * y + transform[9] * z + transform[13],
      transform[2] * x + transform[6] * y + transform[10] * z + transform[14],
    )
  }
}

function identity(): Float32Array {
  const matrix = new Float32Array(16)
  matrix[0] = 1
  matrix[5] = 1
  matrix[10] = 1
  matrix[15] = 1
  return matrix
}

function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16)
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[row] * b[column * 4] +
        a[4 + row] * b[column * 4 + 1] +
        a[8 + row] * b[column * 4 + 2] +
        a[12 + row] * b[column * 4 + 3]
    }
  }
  return out
}
