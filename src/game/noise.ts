export function hash2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function fade(t: number): number {
  return t * t * (3 - 2 * t)
}

export function valueNoise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  const tx = fade(x - x0)
  const tz = fade(z - z0)
  const v00 = hash2(x0, z0, seed)
  const v10 = hash2(x0 + 1, z0, seed)
  const v01 = hash2(x0, z0 + 1, seed)
  const v11 = hash2(x0 + 1, z0 + 1, seed)
  const alongX0 = v00 + (v10 - v00) * tx
  const alongX1 = v01 + (v11 - v01) * tx
  return alongX0 + (alongX1 - alongX0) * tz
}

export function fbm(
  x: number,
  z: number,
  wavelength: number,
  octaves: number,
  seed: number,
): number {
  if (octaves <= 0 || wavelength === 0) return 0
  let sum = 0
  let amplitude = 1
  let frequency = 1
  let amplitudeSum = 0
  for (let octave = 0; octave < octaves; octave += 1) {
    const sample = valueNoise((x * frequency) / wavelength, (z * frequency) / wavelength, seed + octave)
    sum += (sample * 2 - 1) * amplitude
    amplitudeSum += amplitude
    amplitude *= 0.5
    frequency *= 2
  }
  return sum / amplitudeSum
}
