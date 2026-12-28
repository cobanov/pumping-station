import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const args = process.argv.slice(2)
const webgl = args.includes('--gl')
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
const dir = process.env.SHOTS || 'test-results'
await mkdir(dir, { recursive: true })
const page = await browser.newPage({
  viewport: {
    width: args.includes('--full') ? 1920 : 1280,
    height: args.includes('--full') ? 1080 : 720,
  },
})
if (process.env.OFFLINE) await page.context().setOffline(true)
let errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  if (errors.length < 3) console.error(e.message, e.stack?.slice(0, 450))
})
let warnings = 0
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type) && warnings++ < 4)
    console.log(m.type(), m.text().slice(0, 650))
})
try {
  await page.goto(
    (process.env.URL || 'http://127.0.0.1:5173/') +
      (process.env.OFFLINE ? '?clean&test' : '?room=02&clean&test') +
      (webgl ? '&webgl' : ''),
  )
  await page.waitForSelector('#play:enabled', { state: 'attached', timeout: 25000 })
  console.log(await page.evaluate(() => window.inspectGame?.().backend || 'production'))
  if (process.env.OFFLINE) assert.ok((await page.title()).includes('02'))
  const modes = [
    'normal',
    'lightmap-only',
    'normal-map-off',
    'basis-0',
    'basis-1',
    'basis-2',
    'probes',
    'cubemaps',
  ]
  const requested = args.filter((a) => /^\d$/.test(a)).map(Number)
  for (const n of requested.length ? requested : args.includes('--check') ? [] : [1, 2, 3]) {
    await page.keyboard.press('Digit' + n)
    await page.waitForTimeout(780)
    await page.screenshot({ path: dir + '/' + modes[n - 1] + '.png' })
  }
  if (args.includes('--check')) {
    const rgb = await page.evaluate(async () => {
      const gpu = await import('/tests/lighting-gpu.ts')
      return gpu.readFlat(window.inspectGame().view.renderer)
    })
    console.log('Flat normal readback', rgb)
    assert.ok(rgb.every((v) => Math.abs(v - 85) <= 1))
    const wait = (fn) => page.waitForFunction(fn, null, { timeout: 6000 })
    await page.mouse.click(640, 360)
    await wait(() => !window.inspectGame().paused)
    await page.mouse.move(523, 412)
    await wait(() => window.inspectGame().game.gun.focus?.prop.mass === 20)
    await page.mouse.down({ button: 'right' })
    await page.mouse.up({ button: 'right' })
    await wait(() => !!window.inspectGame().game.gun.held)
    await page.waitForTimeout(750)
    const light = () => page.evaluate(() => window.inspectGame().view.lab.carriers[0].ambient[2].value.y)
    const a = await light()
    await page.keyboard.down('KeyD')
    await wait(() => window.inspectGame().game.eye.x > 3.3)
    await page.keyboard.up('KeyD')
    await page.waitForTimeout(650)
    const b = await light()
    console.log('Up-axis ambient before and after strafe', a, b)
    assert.ok(await page.evaluate(() => window.inspectGame().game.gun.held?.mass === 20))
    assert.ok(b < a)
    await page.mouse.down()
    await page.mouse.up()
    await wait(() => !window.inspectGame().game.gun.held)
    for (const key of [4, 5, 6, 7, 8, 1]) {
      await page.keyboard.press('Digit' + key)
      await page.waitForTimeout(190)
    }
    await page.keyboard.press('KeyR')
    await wait(() => window.inspectGame().game.eye.x < 1)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
