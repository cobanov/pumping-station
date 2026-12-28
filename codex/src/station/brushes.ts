import type { Finish, XYZ, Lamp } from '../lab/layout.ts'
import { gates } from './plan.ts'
type BrushTools = {
  box: (m: Finish, c: XYZ, size: XYZ, collide?: boolean, spacing?: number) => void
  pipe: (m: Finish, c: XYZ, r: number, len: number, axis: 'y' | 'z', sides?: number) => void
  quad: (m: Finish, c: XYZ, t: XYZ, b: XYZ, w: number, h: number, spacing?: number) => void
  solid: (c: XYZ, s: XYZ) => unknown
  lamps: Lamp[]
}
export function station({ box, pipe, quad, solid, lamps }: BrushTools) {
  const X: XYZ = [1, 0, 0],
    Y: XYZ = [0, 1, 0],
    Z: XYZ = [0, 0, 1],
    NZ: XYZ = [0, 0, -1]
  const slab = (x: number, y: number, z: number, w: number, d: number, m: Finish = 'stone') => {
    solid([x, y - 0.21, z], [w, 0.42, d])
    quad(m, [x, y, z], X, NZ, w, d)
  }
  // Open joint below the raised landings exposes a retaining wall.
  slab(0, 0, -14.55, 12, 17.1)
  slab(0, 2.2, -29.05, 12, 11.9)
  slab(0, -0.5, -38.5, 12, 7)
  slab(0, 3.1, -46, 12, 8)
  slab(0, 3.1, -60.5, 14, 21)
  slab(0, 3.1, -84, 20, 26)
  slab(0, 3.1, -99, 6, 4)
  box('tide', [0, 0.87, -23.25], [12, 2.56, 0.3], true)
  for (const [z, h] of [
    [-34.85, 2.2],
    [-42.15, 3.1],
  ])
    box('tide', [0, h / 2 - 0.25, z], [12, h + 0.5, 0.3], true)
  const lamp = (x: number, y: number, z: number, warm: boolean) => {
    box('iron', [x, y + 0.21, z], [2.3, 0.21, 0.52])
    box(warm ? 'bulb' : 'cool', [x, y + 0.08, z], [2.07, 0.12, 0.36])
    lamps.push({
      at: [x, y - 0.07, z],
      power: warm ? [14, 7.1, 2.6] : [9, 12, 13],
      down: true,
      span: [2, 0, 0.34],
    })
  }
  const riser = (x: number, base: number, z: number, h: number, r: number) => {
    pipe('rust', [x, base + h / 2, z], r, h, 'y')
    solid([x, base + h / 2, z], [2 * r, h, 2 * r])
    for (const y of [0.52, h * 0.5, h - 0.46]) pipe('iron', [x, base + y, z], r + 0.08, 0.18, 'y', 12)
    box('iron', [x, base + h, z], [r * 1.88, 0.11, r * 1.88])
    box('zinc', [x, base + 0.22, z], [r * 2.45, 0.44, r * 2.45], true)
  }
  for (const [zone, [near, far, side, base, top]] of [
    [6, 28, 6, 0, 8.5],
    [28, 50, 6, -0.5, 9],
    [50, 71, 7, 3.1, 10],
    [71, 97, 10, 3.1, 10.5],
  ].entries()) {
    const z = -(near + far) / 2,
      d = far - near,
      h = top - base,
      band = zone === 1 ? 4.2 : base + 2.12
    const inside = zone === 0 || zone === 2
    if (inside) {
      quad('blocks', [0, top, z], X, Z, 2 * side, d)
      solid([0, top + 0.16, z], [2 * side, 0.32, d])
    }
    for (const s of [-1, 1]) {
      const x = side * s,
        t = s === 1 ? Z : NZ
      solid([x + s * 0.18, base + h / 2, z], [0.36, h, d])
      quad('tide', [x, (band + base) / 2, z], t, Y, d, band - base)
      box('ivory', [x - s * 0.03, band, z], [0.07, 0.12, d])
      if (inside && s === -1) {
        // High, glazed sawtooth lights.
        quad('blocks', [x, (band + top - 3.25) / 2, z], t, Y, d, top - 3.25 - band)
        quad('blocks', [x, top - 0.36, z], t, Y, d, 0.72)
        for (const y of [top - 3.25, top - 2, top - 0.72])
          box('iron', [x + 0.054, y, z], [0.19, 0.09, d])
        for (let j = 0; j < 20; j++)
          box('iron', [x + 0.042, top - 2, z + d * (j / 20 - 0.5)], [0.095, 2.58, 0.067])
      } else quad('blocks', [x, (band + top) / 2, z], t, Y, d, top - band)
      box('iron', [x - s * 0.06, top, z], [0.35, 0.26, d])
      for (let j = 0; j < 5; j++) {
        const az = -near - ((j + 0.5) * d) / 5
        box('stone', [x - s * 0.18, base + h / 2, az], [0.39, h, 0.48], true)
        box('iron', [x - s * 0.29, top - 0.84, az], [0.61, 1.05, 0.66])
        if (s === 1 && (inside || j === 0 || j === 4)) {
          box('iron', [0, top - 0.66, az], [2 * side, 0.47, 0.21])
          for (const dy of [-0.24, 0.24]) box('zinc', [0, top - 0.66 + dy, az], [2 * side, 0.075, 0.39])
          if (j % 2 === 0) lamp(0, top - 1.26, az, j !== 2)
        }
        if (j % 2 === 0) {
          const py = band + 1.38
          box('iron', [x - s * 0.45, py, az], [0.21, 0.95, 0.42])
          box('bulb', [x - s * 0.59, py, az], [0.1, 0.7, 0.24])
          lamps.push({ at: [x - s * 0.76, py, az], power: [6.2, 2.91, 1] })
        }
      }
      for (const r of [0.12, 0.24]) {
        const px = x - s * (1.05 + 3 * r)
        pipe(r > 0.2 ? 'rust' : 'iron', [px, top - 1.19, z], r, d, 'z', 12)
        solid([px, top - 1.19, z], [r * 2, r * 2, d])
        for (const dz of [-0.32, 0, 0.32])
          pipe('zinc', [px, top - 1.19, z + dz * d], r + 0.042, 0.14, 'z', 10)
      }
      for (const dz of [-0.3, 0.3]) riser(x - s * 0.84, base, z + dz * d, h - 1.24, 0.34)
    }
  }
  // Reinforced bulkheads separate the halls. Gate openings are 3.55 m by 3.52 m.
  for (const [i, [, y, z]] of gates.entries()) {
    if (!i) continue
    const w = [0, 6, 7, 10, 10][i],
      roof = [0, 9, 10, 10.5, 11][i]
    for (const s of [-1, 1]) {
      const x = s * (w + 1.775) * 0.5
      box('tide', [x, y + 1.02, z], [w - 1.775, 2.04, 0.38], true)
      box('blocks', [x, y + 2.8, z], [w - 1.775, 1.52, 0.38], true)
      box('ivory', [x, y + 2.04, z], [w - 1.775, 0.08, 0.42])
      box('iron', [s * 1.89, y + 1.81, z], [0.24, 3.62, 0.62], true)
      quad('stripe', [s * 1.89, y + 1.13, z + 0.315], X, Y, 0.231, 2.26)
    }
    box('blocks', [0, (roof + y + 3.56) / 2, z], [w * 2, roof - y - 3.56, 0.38], true)
    box('iron', [0, y + 3.67, z], [4.15, 0.28, 0.72], true)
    lamp(0, y + 3.85, z + 0.75, true)
  }
  box('iron', [0, 5.2, -101], [6, 4.2, 0.3], true)
  for (const s of [-1, 1]) {
    box('tide', [s * 3, 5.2, -99], [0.35, 4.2, 4], true)
    // Pivot bearings, pit rails, tide markings.
    box('iron', [s * 1.99, 0.58, -18], [0.45, 1.16, 1.27], true)
    box('ochre', [s * 1.99, 1.23, -18], [0.49, 0.17, 0.85])
    for (const [y, z, d] of [
      [0, -9.74, 6.58],
      [2.2, -29, 10.5],
      [3.1, -46, 7.5],
      [3.1, -84, 24],
    ]) {
      quad('ochre', [s * 2.02, y + 0.006, z], X, NZ, 0.09, d)
      quad('ivory', [s * 2.15, y + 0.006, z], X, NZ, 0.033, d)
    }
    for (const z of [-35.52, -41.44]) {
      riser(s * 2.46, -0.47, z, 5.74, 0.19)
      for (let j = 0; j < 5; j++) pipe('ochre', [s * 2.46, 1.66 + j * 0.39, z], 0.197, 0.115, 'y', 10)
    }
    box('iron', [s * 4.55, 2.67, -34.88], [2.87, 0.94, 0.13], true)
    box('ochre', [s * 4.55, 3.18, -34.88], [2.94, 0.08, 0.18])
    // Turbine hall baffles make the carried cell travel the length of the switchback.
    const z = s > 0 ? -57.5 : -64.5
    box('tide', [s * 1.93, 5.04, z], [9.88, 3.88, 0.47], true)
    box('iron', [s * 1.93, 7, z], [9.94, 0.21, 0.67])
    box('zinc', [-s * 3, 5.1, z], [0.24, 4.04, 0.66], true)
    quad('stripe', [-s * 3, 4.2, z + 0.337], X, Y, 0.231, 2.16)
    for (let j = 0; j < 3; j++) {
      const x = s * (j * 1.84 + 0.33)
      box('iron', [x, 4.63, z + 0.44], [1.59, 3.05, 0.4], true)
      box('shutter', [x, 4.86, z + 0.66], [1.46, 2.36, 0.09])
      quad('vent', [x, 5.6, z + 0.711], X, Y, 1.23, 0.51)
      box('ochre', [x - 0.54, 4.6, z + 0.748], [0.074, 0.42, 0.072])
      box('cool', [x + 0.46, 4.87, z + 0.72], [0.18, 0.07, 0.044])
    }
    lamp(-s * 4.27, 6.66, z + 0.95, true)
    box('iron', [-s * 4.27, 7.06, z + 0.95], [5.26, 0.21, 0.38])
    // Low blast walls alternate with high, bolt-on cover.
    for (const [x, z, h] of [
      [4.6, -81, 1.28],
      [7.5, -84, 2.55],
      [3.82, -90.25, 1.36],
    ]) {
      box('stone', [s * x, 3.1 + h / 2, z], [2.45, h, 0.74], true)
      box('iron', [s * x, 3.1 + h, z], [2.53, 0.09, 0.82])
      for (const dx of [-0.94, 0.94])
        quad('stripe', [s * x + dx, 3.1 + h * 0.5, z + 0.376], X, Y, 0.17, h)
    }
    for (const z of [-77, -92]) riser(s * 8.3, 3.1, z, 6.61, 0.69)
  }
  box('iron', [4.5, 3.485, -53.5], [1.51, 0.77, 1.41], true)
  box('ochre', [4.5, 3.825, -53.5], [1.56, 0.082, 1.45])
  lamp(4.5, 6.24, -53.5, false)
  for (const x of [3.65, 5.35]) box('iron', [x, 8.2, -53.5], [0.04, 3.53, 0.04])
  box('iron', [4.35, 4.43, -70.62], [1.7, 2.66, 0.48], true)
  lamps.push({ at: [4.35, 5.66, -69.43], power: [4.9, 3.02, 1.41] })
}
