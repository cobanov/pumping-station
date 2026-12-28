import * as T from 'three/webgpu'
import { vec3 } from 'three/tsl'
import { rnm } from '../src/lab/shader'
// Exercise the exact node graph on the active backend. The target uses linear RGBA8.
export async function readFlat(renderer: T.WebGPURenderer) {
  const target = new T.RenderTarget(4, 4, { depthBuffer: false })
  const material = new T.MeshBasicNodeMaterial()
  material.colorNode = rnm(vec3(0, 0, 1), vec3(1, 0, 0), vec3(0, 1, 0), vec3(0, 0, 1))
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  const scene = new T.Scene()
  scene.add(mesh)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5)
  camera.position.z = 1
  renderer.setRenderTarget(target)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  const bytes = await renderer.readRenderTargetPixelsAsync(target, 1, 1, 1, 1)
  target.dispose()
  mesh.geometry.dispose()
  material.dispose()
  return [bytes[0], bytes[1], bytes[2]]
}
