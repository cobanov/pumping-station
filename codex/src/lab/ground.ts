// Weights are sampled only at vertices. The rasterizer interpolates the alpha channel.
function hash(x: number, z: number) {
  let n = Math.imul(x, 18473779) ^ Math.imul(z, 19349663)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}
function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j
  return (
    (1 - v) * (hash(i, j) * (1 - u) + hash(i + 1, j) * u) +
    v * (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u)
  )
}
export function gravelWeight(x: number, z: number) {
  const path = x + 0.75 * Math.sin(z * 0.69) + 0.33 * Math.cos(z * 1.33)
  const shoulder = 1.3 - Math.abs(path) * 0.57
  const rut = Math.exp(-Math.pow((Math.abs(path) - 0.935) * 7.8, 2))
  const wet = Math.exp(-Math.pow((z - 12.3 + 0.48 * x) * 1.7, 2))
  const rough =
    (noise(x * 0.83, z * 0.8) - 0.5) * 1.35 +
    (noise(x * 3.4, z * 3.4) - 0.5) * 0.87 +
    (noise(x * 10, z * 10) - 0.5) * 0.48
  const t = Math.min(1, Math.max(0, shoulder + rough - wet * 0.69 - rut * 0.86))
  return t * t * (3 - 2 * t)
}

export function groundLattice(width: number, height: number) {
  const cols = Math.ceil(width / 0.075),
    rows = Math.ceil(height / 0.075)
  const coords: number[][] = [],
    indices: number[] = []
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= cols; x++) {
      const i = coords.length
      coords.push([x / cols, y / rows])
      if (x < cols && y < rows) indices.push(i, i + 1, i + cols + 2, i, i + cols + 2, i + cols + 1)
    }
  return { coords, indices }
}
