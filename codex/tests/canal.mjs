import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const args = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
const dir = process.env.SHOTS || 'test-results'
await mkdir(dir, { recursive: true })
const full = args.includes('--full')
const gl = args.includes('--gl')
const page = await browser.newPage({
  viewport: { width: full ? 1920 : 1280, height: full ? 1080 : 720 },
})
if (process.env.OFFLINE) await page.context().setOffline(true)
const errors = []
let warnings = 0
page.on('pageerror', (e) => {
  errors.push(e.message)
  if (errors.length < 3) console.error(e.message, e.stack?.slice(0, 280))
})
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type) && warnings++ < 6)
    console.log(m.type(), m.text().slice(0, 350))
})
async function visit(name) {
  await page.goto(
    (process.env.URL || 'http://127.0.0.1:5173/') +
      '?room=02&clean&test&view=' +
      name +
      (gl ? '&webgl' : ''),
  )
  await page.waitForSelector('#play:enabled', { state: 'attached', timeout: 45000 })
  console.log(name, await page.evaluate(() => window.inspectGame?.().backend || 'production'))
}
try {
  if (args.includes('--check')) {
    await visit('bay')
    const wait = (f) => page.waitForFunction(f, null, { timeout: 9000 })
    await page.keyboard.press('Digit0')
    assert.equal(await page.evaluate(() => window.inspectGame().view.lab.decals.root.visible), false)
    await page.keyboard.press('Digit0')
    await page.mouse.click(640, 360)
    await wait(() => !window.inspectGame().paused)
    await page.mouse.move(524, 416)
    await wait(() => window.inspectGame().game.gun.focus?.prop.mass === 20)
    await page.mouse.down({ button: 'right' })
    await page.mouse.up({ button: 'right' })
    await wait(() => window.inspectGame().game.gun.held?.mass === 20)
    await page.mouse.move(595, 301)
    await page.waitForTimeout(500)
    await page.mouse.down()
    await page.mouse.up()
    await wait(() => window.inspectGame().view.lab.decals.live.length > 0)
    await page.keyboard.press('KeyR')
    await wait(() => window.inspectGame().view.lab.decals.live.length === 0)
    await page.keyboard.down('KeyS')
    await wait(() => window.inspectGame().game.eye.z > 10.1)
    await page.keyboard.up('KeyS')
    const cameraError = await page.evaluate(() => {
      const v = window.inspectGame().view
      return v.lab.skybox.camera.position.clone().multiplyScalar(16).distanceTo(v.camera.position)
    })
    assert.ok(cameraError < 0.00001)
    await page.keyboard.press('Digit9')
    await page.waitForTimeout(230)
    console.log('Impact, reset, doorway and 1/16 camera checks passed')
  }
  const selected = args.filter((x) => !x.startsWith('--'))
  const frames = selected.length
    ? selected
    : args.includes('--check')
      ? []
      : ['bay', 'ground', 'wall', 'canal']
  for (const name of frames) {
    await visit(name)
    await page.waitForTimeout(650)
    await page.screenshot({ path: dir + '/' + name + '.png' })
    if (name === 'ground' && args.includes('--alpha')) {
      await page.keyboard.press('Digit9')
      await page.waitForTimeout(380)
      await page.screenshot({ path: dir + '/ground-alpha.png' })
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
