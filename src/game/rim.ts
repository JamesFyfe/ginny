/**
 * Clip the plateau and its underside to the same zero contour. A crossing
 * belongs to an edge, so adjacent triangles share the new vertex. The roof
 * uses the plateau height at every crossing to seal the lip.
 */
export function openingRim(distance: ArrayLike<number>, vertexCount: number) {
  const cuts: { a: number; b: number; t: number }[] = []
  const shared = new Map<number, number>()
  const indices: number[] = []

  function crossing(a: number, b: number): number {
    if (distance[a] < 0) return crossing(b, a)
    if (distance[a] === 0) return a
    const key = a * vertexCount + b
    const known = shared.get(key)
    if (known !== undefined) return known
    const index = vertexCount + cuts.length
    shared.set(key, index)
    cuts.push({ a, b, t: distance[a] / (distance[a] - distance[b]) })
    return index
  }

  // Rotate the triangle to put the lone inside or outside vertex first.
  function triangle(a: number, b: number, c: number): void {
    const keepA = distance[a] >= 0
    const keepB = distance[b] >= 0
    const keepC = distance[c] >= 0
    if (keepA === keepB && keepB === keepC) {
      if (keepA) indices.push(a, b, c)
      return
    }
    if (keepA === keepB) return triangle(c, a, b)
    if (keepA === keepC) return triangle(b, c, a)
    const ab = crossing(a, b)
    const ac = crossing(a, c)
    if (keepA) {
      if (a !== ab && a !== ac) indices.push(a, ab, ac)
    } else {
      if (ab !== b) indices.push(ab, b, c)
      if (ac !== c) indices.push(ab, c, ac)
    }
  }

  function extend(data: Float32Array, stride: number, source = data) {
    if (!cuts.length) return data
    const result = new Float32Array(data.length + cuts.length * stride)
    result.set(data)
    let next = data.length
    for (const { a, b, t } of cuts) {
      for (let k = 0; k < stride; k++) {
        const start = source[a * stride + k]
        result[next++] = start + (source[b * stride + k] - start) * t
      }
    }
    return result
  }

  return { indices, triangle, extend }
}
