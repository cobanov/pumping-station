/**
 * Radiosity normal mapping, shared by the baker and the world shader.
 *
 * Both sides must agree on the tangent frame:
 *   T = direction of increasing texture u
 *   B = direction of increasing texture v
 *   N = T x B, pointing out of the surface
 * Normal maps store n = nx*T + ny*B + nz*N, and texture row 0 is v = 0 (no flip on load).
 */
export type Vec3 = [number, number, number];

export const RNM_BASIS: readonly [Vec3, Vec3, Vec3] = [
  [0.8165, 0.0, 0.5774],
  [-0.4082, 0.7071, 0.5774],
  [-0.4082, -0.7071, 0.5774],
];

/** Lightmap array layers. */
export const LAYER_FLAT = 0;
export const LAYER_BASIS = 1;
export const LAYER_COUNT = 4;

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Normalized blend weights for a tangent-space normal. The shader does the same math in TSL. */
export function rnmWeights(n: Vec3): Vec3 {
  const w = RNM_BASIS.map((b) => Math.min(Math.max(dot(n, b), 0), 1) ** 2);
  const sum = w[0] + w[1] + w[2];
  return [w[0] / sum, w[1] / sum, w[2] / sum];
}

/** Tangent-space vector to world space. */
export function toWorld(v: Vec3, t: Vec3, b: Vec3, n: Vec3): Vec3 {
  return [
    v[0] * t[0] + v[1] * b[0] + v[2] * n[0],
    v[0] * t[1] + v[1] * b[1] + v[2] * n[1],
    v[0] * t[2] + v[1] * b[2] + v[2] * n[2],
  ];
}
