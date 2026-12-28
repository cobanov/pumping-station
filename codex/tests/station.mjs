import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const args = process.argv.slice(2),
  gl = args.includes('--gl'),
  offline = args.includes('--offline')
const test = args.includes('--check')
const dir = process.env.SHOTS || 'test-results/station'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
const width = args.includes('--full') ? 1920 : 1280,
  height = (width * 9) / 16
const page = await browser.newPage({ viewport: { width, height }, offline })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error('Runtime error', e.message.slice(0, 350), e.stack?.slice(0, 380))
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text())
    console.log(m.text().slice(0, 280))
  }
  if (m.type() === 'warning' && m.text().includes('Shader')) console.log(m.text().slice(0, 180))
})
const wait = (f) => page.waitForFunction(f, undefined, { timeout: 15000 })
const base = offline
  ? pathToFileURL('dist/Counterflow.html').href
  : process.env.URL || 'http://127.0.0.1:5173/'
const names = ['induction', 'ramp', 'lift', 'cell', 'spillway']
async function visit(stage) {
  await page.goto(base + '?room=04&test&stage=' + stage + (gl ? '&webgl' : ''))
  await page.waitForSelector('#play:enabled', { timeout: 35000 })
  console.log(names[stage], await page.evaluate(() => window.inspectGame?.().backend || 'offline'))
  if (stage === 0 && args.includes('--menu')) await snap('start')
  await page.mouse.click(width / 2, height / 2)
  await page.waitForSelector('.playing', { state: 'attached' })
  await page.waitForTimeout(400)
}
async function snap(name) {
  await page.waitForTimeout(420)
  await page.screenshot({ path: dir + '/' + name + '.png' })
}
try {
  if (test) {
    await visit(0)
    assert.equal(await page.evaluate(() => window.inspectGame().backend), gl ? 'WebGL2' : 'WebGPU')
    await page.keyboard.press('m')
    await wait(() => window.inspectGame().sound.muted)
    await page.keyboard.press('m')
    await wait(() => !window.inspectGame().sound.muted)
    await page.mouse.click(width / 2, height / 2, { button: 'right' })
    await wait(() => window.inspectGame().game.gun.held?.mass === 20)
    await page.mouse.move(width / 2 + 67, height / 2 - 115)
    await page.waitForTimeout(600)
    await page.mouse.click(width / 2 + 67, height / 2 - 115)
    await wait(() => window.inspectGame().game.mission.solved)
    await page.waitForTimeout(920)
    await page.keyboard.down('w')
    await wait(() => window.inspectGame().game.mission.checkpoint === 1)
    await page.keyboard.up('w')
    await page.keyboard.press('r')
    await wait(() => Math.abs(window.inspectGame().game.eye.z + 7.75) < 0.2)
    assert.equal(await page.evaluate(() => window.inspectGame().sound.ctx.state), 'running')
    await page.keyboard.press('Shift+r')
    await wait(() => window.inspectGame().game.mission.checkpoint === 0)
    console.log('Playable gate, checkpoint, reset, audio and restart verified')
    await page.keyboard.press('Escape')
    await wait(() => window.inspectGame().paused)
    const result = await page.evaluate(async () => {
      const { pilot, route } = await import('/tests/route.ts')
      const { game, input } = window.inspectGame()
      const controls = pilot(game, input)
      const progress = []
      for (const step of route) {
        step(controls)
        progress.push(game.mission.checkpoint)
      }
      return { progress, done: game.mission.complete, kills: game.mission.arena.kills }
    })
    assert.deepEqual(result, { progress: [1, 2, 3, 4, 4], done: true, kills: 8 })
    await page.keyboard.press('Digit1')
    await page.waitForSelector('#result:visible')
    if (args.includes('--menu')) await snap('complete')
    console.log('All five areas completed, eight drones and exit verified')
  } else if (args.includes('--blast')) {
    await visit(4)
    await page.evaluate(async () => {
      const { pilot } = await import('/tests/route.ts')
      const { game, input } = window.inspectGame()
      const { props, aim, take, run, m } = pilot(game, input)
      take(props.find((p) => p.paint === 3))
      aim(game.eye.clone().set(-4.5, 4.1, -81))
      run(32)
      input.left = true
      for (let i = 0; i < 40 && !m.effects.some((e) => e.name === 'blast'); i++) run(1)
    })
    await wait(() => window.inspectGame().game.mission.effects.some((e) => e.name === 'blast'))
    await page.waitForTimeout(100)
    await page.screenshot({ path: dir + '/blast.png' })
  } else if (args.includes('--solved')) {
    for (const i of [1, 2, 3]) {
      await visit(i)
      await page.evaluate(async (i) => {
        const { pilot, route } = await import('/tests/route.ts')
        const { game, input } = window.inspectGame()
        route[i](pilot(game, input), true)
      }, i)
      await wait(() => window.inspectGame().game.mission.solved)
      await snap(names[i] + '-solved')
    }
  } else {
    const selected = args.filter((a) => names.includes(a))
    for (const name of selected.length ? selected : names) {
      await visit(names.indexOf(name))
      if (name === 'induction') await page.mouse.move(width / 2 + 60, height / 2 - 57)
      if (name === 'ramp') {
        await page.keyboard.down('a')
        await page.waitForTimeout(480)
        await page.keyboard.up('a')
        await page.mouse.move(width / 2 + 211, height / 2 + 7)
      }
      if (name === 'lift') await page.mouse.move(width / 2 + 22, height / 2 + 21)
      if (name === 'cell') await page.mouse.move(width / 2 + 452, height / 2 + 71)
      if (name === 'spillway') {
        await page.mouse.move(width / 2 + 22, height / 2 + 24)
        await page.waitForTimeout(2700)
      }
      await snap(name)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
