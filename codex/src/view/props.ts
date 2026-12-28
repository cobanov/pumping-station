import * as T from 'three/webgpu'
import type { Prop } from '../physics/room'
import { Kit, card, label, TAU, paint } from './kit'
const iron = 0x394041,
  edge = 0x818b84,
  dark = 0x222a2b,
  wood = 0xc09461
export const caution = paint(384, 96, (c) => {
  c.fillStyle = '#edba4b'
  c.fillRect(0, 0, 384, 96)
  c.fillStyle = '#343939'
  for (let x = -50; x < 384; x += 74) {
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x + 36, 0)
    c.lineTo(x + 88, 96)
    c.lineTo(x + 52, 96)
    c.fill()
  }
})
export function propModel(p: Prop, parent: T.Object3D) {
  const group = new T.Group(),
    k = new Kit()
  const [w, h, d] = p.size,
    alt = p.paint
  const mass = label(p.mass + ' KG', '#f4eee0', '#283434', 3.25)
  const tag = label('↑↑', '#433831', '', 1.4)
  switch (p.kind) {
    case 'crate': {
      k.box([0, 0, 0], [w * 0.88, h * 0.88, d * 0.88], 0x735737)
      for (let j = 0; j < 5; j++) {
        const pos = (j - 2) * 0.177
        const c = [0xad7f50, 0xb68a58, 0xbb905c, 0xb58752, 0xa77949][j]
        k.box([w * pos, 0, 0], [w * 0.172, h * 0.95, d * 0.93], c)
        k.box([0, 0, d * pos], [w * 0.93, h * 0.87, d * 0.173], c)
      }
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          k.box([w * 0.45 * a, 0, d * 0.45 * b], [w * 0.1, h * 0.99, d * 0.1], wood)
          k.box([0, h * 0.446 * a, d * 0.45 * b], [w * 0.83, h * 0.105, d * 0.1], wood)
          k.box([w * 0.45 * b, h * 0.446 * a, 0], [w * 0.1, h * 0.105, d * 0.83], 0xcfa976)
          for (const e of [-1, 1]) {
            k.cyl([w * 0.45 * a, h * 0.42 * e, d * 0.501 * b], 0.015, 0.005, iron, 'z', 7)
            k.box([w * 0.453 * a, h * 0.48 * e, d * 0.454 * b], [w * 0.097, h * 0.048, d * 0.098], iron)
          }
        }
        k.box([0, 0, d * 0.472 * a], [w * 1.02, h * 0.11, d * 0.047], 0xcc9f6d, [0, 0, 0.785 * a])
        k.box([w * 0.472 * a, 0, 0], [w * 0.047, h * 0.11, d * 1.02], 0xbe9360, [0.785 * a, 0, 0])
        card(group, mass, [-0.21 * a * w, 0.23 * h, 0.483 * a * d], 0.31 * w, 0.095 * h, [
          0,
          a === 1 ? 0 : Math.PI,
          0,
        ])
        card(group, tag, [0.27 * a * w, -0.23 * h, 0.475 * a * d], 0.17 * w, 0.15 * h, [
          0,
          a === 1 ? 0 : Math.PI,
          0,
        ])
      }
      k.box([0, h * 0.477, 0], [w * 0.85, 0.026, d * 0.11], wood)
      break
    }
    case 'drum': {
      const r = w / 2,
        c = alt === 2 ? 0x227daa : alt === 3 ? 0xd4311c : alt ? 0x547578 : 0xc95629
      k.cyl([0, 0, 0], r * 0.975, h * 0.98, c, 'y', 32)
      for (const y of [-0.48, -0.21, 0.21, 0.48]) {
        k.cyl([0, y * h, 0], r, 0.037, iron, 'y', 32)
        k.cyl([0, y * h + 0.015, 0], r + 0.001, 0.009, edge, 'y', 32)
      }
      k.cyl(
        [0, 0.314 * h, 0],
        r * 0.98,
        0.106 * h,
        alt === 3 ? 0xf3e8bb : alt ? 0xe6b84b : 0xe0d6bc,
        'y',
        32,
      )
      k.cyl([0, 0.392 * h, 0], r * 0.98, 0.014 * h, 0xe0d6bc, 'y', 32)
      k.cyl([r * 0.56, 0.494 * h, 0], r * 0.13, 0.017, iron, 'y', 12)
      if (alt >= 2) {
        const id = label(alt === 3 ? 'FUEL' : 'FLOAT', '#f7f1df', alt === 3 ? '#772012' : '#163b47', 2.9)
        for (const s of [-1, 1])
          card(group, id, [0, 0.163, r * 1.01 * s], 0.41, 0.135, [0, s > 0 ? 0 : Math.PI, 0])
        k.cyl([0, 0.497 * h, 0], r * 0.59, 0.009, alt === 3 ? 0xf4e4cc : 0xffb629, 'y', 32)
        k.cyl([0, 0.504 * h, 0], r * 0.42, 0.009, c, 'y', 32)
        if (alt === 3) {
          k.box([0, -0.38, r * 0.975], [0.23, 0.23, 0.01], 0xf7cc54, [0, 0, Math.PI / 4])
          k.box([0, -0.344, r * 0.994], [0.032, 0.1, 0.012], dark)
          k.box([0, -0.435, r * 0.994], [0.032, 0.032, 0.012], dark)
        }
      }
      k.box([0, 0, r * 0.97], [0.32, 0.167, 0.026], iron)
      card(group, mass, [0, 0, r * 1.007], 0.29, 0.095)
      break
    }
    case 'case': {
      const c = alt ? 0xbe7136 : 0x507574
      k.box([0, 0, 0], [w * 0.976, h * 0.946, d * 0.98], c, undefined, 0.05)
      for (const a of [-1, 1]) {
        k.box([0, a * h * 0.39, 0], [w, 0.085, d], iron)
        for (const b of [-1, 1]) {
          k.box([a * 0.36 * w, 0, b * 0.47 * d], [0.112, h * 0.95, 0.062], dark)
          k.box([a * 0.36 * w, 0.19 * h, b * 0.49 * d], [0.095, 0.12, 0.035], edge)
          k.box([a * 0.43 * w, b * 0.44 * h, 0], [0.13, 0.09, d * 0.98], iron)
        }
        k.box([a * 0.495 * w, 0, 0], [0.025, 0.158, d * 0.53], dark)
        k.box([a * 0.504 * w, 0.017, 0], [0.027, 0.048, d * 0.4], edge)
        for (let j = 0; j < 4; j++)
          k.box([(0.09 + j * 0.05) * w, -0.04, a * 0.491 * d], [0.025, 0.24, 0.015], iron)
        card(group, mass, [-a * 0.111 * w, 0.02, a * 0.498 * d], 0.4, 0.136, [
          0,
          a === 1 ? 0 : Math.PI,
          0,
        ])
      }
      card(group, caution, [0, 0.475 * h, 0], w * 0.56, d * 0.16, [-Math.PI / 2, 0, 0])
      break
    }
    case 'blade': {
      k.cyl([0, 0, 0], 0.445, 0.042, 0xbabeb3, 'y', 48)
      for (let i = 0; i < 28; i++) {
        const a = (TAU * i) / 28
        k.box([0.452 * Math.sin(a), 0, 0.452 * Math.cos(a)], [0.062, 0.041, 0.084], 0xeee9d8, [
          0,
          a + 0.44,
          0,
        ])
      }
      for (const [r, h, c] of [
        [0.35, 0.043, 0x838982],
        [0.335, 0.044, 0xb5b7ae],
        [0.187, 0.052, 0x505d5d],
        [0.146, 0.059, 0xf7b137],
        [0.063, 0.066, 0x212a28],
      ])
        k.cyl([0, 0, 0], r, h, c, 'y', 40)
      for (let j = 0; j < 6; j++)
        k.cyl(
          [0.25 * Math.cos((j * TAU) / 6), 0, 0.25 * Math.sin((j * TAU) / 6)],
          0.037,
          0.047,
          dark,
          'y',
          12,
        )
      break
    }
    case 'cell': {
      k.box([0, 0, 0], [w * 0.9, h * 0.86, d * 0.9], 0xd88618, undefined, 0.052)
      for (const s of [-1, 1]) {
        k.box([0, s * 0.337, 0], [w, 0.124, d], dark, undefined, 0.022)
        k.box([0, s * 0.26, 0], [w * 0.97, 0.045, d * 0.98], 0xffc341, undefined, 0, true)
        k.box([s * 0.225, 0, 0], [0.068, 0.6, d], iron)
        k.box([s * 0.296, 0, 0], [0.024, 0.372, 0.325], dark)
        for (let i = 0; i < 3; i++)
          k.box([s * 0.315, -0.085 + i * 0.085, 0], [0.018, 0.045, 0.217], 0xffcf4e, undefined, 0, true)
        k.cyl([0.13 * s, 0.41, 0], 0.066, 0.067, edge)
        k.box([0, 0, s * 0.252], [0.3, 0.35, 0.025], dark)
        for (let i = 0; i < 3; i++)
          k.box([0, -0.085 + i * 0.085, s * 0.271], [0.2, 0.045, 0.018], 0xffcf4e, undefined, 0, true)
      }
      break
    }
    case 'brick':
      k.box([0, 0, 0], [w, h, d], 0x9f9e92, undefined, 0.012)
      for (const a of [-1, 1])
        k.box([a * w * 0.235, h * 0.501, 0], [w * 0.322, 0.002, d * 0.63], 0x535754)
      if (alt === 2)
        for (const s of [-1, 1]) {
          card(group, mass, [0, 0, 0.502 * s * d], 0.39, 0.12, [0, s === 1 ? 0 : Math.PI, 0])
          k.box([0.38 * s * w, 0, 0], [0.055, h * 1.016, d * 1.016], 0xdf941c)
        }
      break
    case 'can':
      k.box([0, -0.04, 0], [w, 0.51, d], alt ? 0xb24e27 : 0xd3a239, undefined, 0.032)
      k.box([-0.12, 0.235, 0], [0.122, 0.063, 0.115], dark)
      k.box([0.08, 0.245, 0], [0.21, 0.041, 0.069], iron)
      for (const a of [-1, 1]) {
        k.box([0.08 + 0.085 * a, 0.222, 0], [0.045, 0.103, 0.069], iron)
        k.box([0, -0.05, 0.164], [0.385, 0.032, 0.016], 0xb6852d, [0, 0, 0.76 * a])
      }
      break
  }
  k.bake(group)
  group.position.copy(p.prev)
  group.quaternion.copy(p.rot)
  parent.add(group)
  return group
}
