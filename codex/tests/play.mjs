import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
const folder = process.env.SHOTS || 'test-results'
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-gpu'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log('Error', e.message.slice(0, 400), e.stack?.slice(0, 500))
})
page.on('console', (m) => {
  if (['warning', 'error'].includes(m.type)) console.log(m.type(), m.text().slice(0, 300))
})
const snap = async (name) => {
  await page.waitForTimeout(750)
  await page.screenshot({ path: folder + '/' + name + '.png', timeout: 12000 })
}
try {
  await page.goto(
    (process.env.URL || 'http://127.0.0.1:5173/') +
      '?room=01&test' +
      (process.argv.includes('--gl') ? '&webgl' : ''),
  )
  await page.waitForSelector('#play:enabled', { timeout: 25000 })
  console.log(await page.evaluate(() => window.inspectGame().backend))
  await snap('ready')
  const check = (fn) => page.waitForFunction(fn, null, { timeout: 12000 })
  await page.locator('#play').click()
  await check(() => !window.inspectGame().paused)
  await page.mouse.down({ button: 'right' })
  await page.mouse.up({ button: 'right' })
  await check(() => window.inspectGame().game.gun.held?.mass === 20)
  await page.waitForFunction(() => window.inspectGame().game.gun.error < 0.08)
  await snap('hold')
  await page.mouse.down()
  await page.mouse.up()
  await check(() => !window.inspectGame().game.gun.held)
  await check(() => window.inspectGame().game.gun.cooldown === 0)
  await page.keyboard.down('KeyW')
  await check(() => window.inspectGame().game.eye.z < 8.5)
  await page.keyboard.up('KeyW')
  await page.keyboard.down('KeyC')
  await check(() => window.inspectGame().game.eye.y < 1.08)
  await page.keyboard.up('KeyC')
  await check(() => window.inspectGame().game.eye.y > 1.6)
  await page.keyboard.press('Space')
  await check(() => window.inspectGame().game.eye.y > 1.88)
  await check(() => window.inspectGame().game.grounded)
  await page.keyboard.press('KeyR')
  await check(() => window.inspectGame().game.gun.focus?.prop.mass === 20)
  await page.mouse.down()
  await page.mouse.up()
  await check(() => [...window.inspectGame().game.props.values()][0].body.translation().z < 2)
  await snap('punt')
  // The red five-kilo can is fourteen metres down the center line.
  await page.mouse.move(720, 806)
  await check(() => window.inspectGame().game.gun.focus?.prop.mass === 5)
  await page.mouse.down({ button: 'right' })
  await check(() => window.inspectGame().game.gun.pulling?.mass === 5)
  await check(() => window.inspectGame().game.gun.held?.mass === 5)
  await page.mouse.up({ button: 'right' })
  await page.mouse.down({ button: 'right' })
  await page.mouse.up({ button: 'right' })
  await check(() => !window.inspectGame().game.gun.held)
  await page.keyboard.press('KeyT')
  await page.locator('#tuning details summary').first().click()
  await page.locator('#tuning input').first().fill('14')
  await page.locator('#tuning button').getByText('Defaults').click()
  await page.locator('#tuning button').getByText('Resume').click()
  await check(() => !window.inspectGame().paused)
  await page.keyboard.press('KeyH')
  assert.ok(await page.locator('#help').isVisible())
  await page.keyboard.press('KeyH')
  await check(() => !window.inspectGame().paused)
  await page.keyboard.press('F2')
  await page.keyboard.press('F3')
  await check(() => window.inspectGame().view.colliderView && window.inspectGame().view.targetView)
  await page.waitForTimeout(200)
  await page.keyboard.press('F2')
  await page.keyboard.press('F3')
  console.log('Browser interaction checks passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
