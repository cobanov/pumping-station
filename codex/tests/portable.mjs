import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-gpu'],
})
const page = await browser.newPage({ offline: true, viewport: { width: 1920, height: 1080 } })
const errors = []
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log(e.message.slice(0, 250))
})
try {
  await page.goto(pathToFileURL(process.argv[2] || 'dist/Counterflow.html').href)
  await page.waitForSelector('#play:enabled', { timeout: 15000 })
  await page.locator('#play').click()
  await page.waitForSelector('.playing', { state: 'attached', timeout: 6000 })
  await page.mouse.down({ button: 'right' })
  await page.mouse.up({ button: 'right' })
  await page.waitForSelector('#reticle.held', { state: 'attached', timeout: 6000 })
  await page.waitForTimeout(600)
  await page.keyboard.press('F3')
  await page.waitForFunction(() => /\d+\.\d fps/.test(document.querySelector('#debug').textContent))
  await page.waitForTimeout(500)
  assert.match(await page.locator('#debug').textContent(), /1920 × 1080/)
  console.log(await page.locator('#debug').textContent())
  await page.screenshot({ path: 'test-results/portable.png' })
  await page.keyboard.press('F3')
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForSelector('#reticle:not(.held)', { state: 'attached', timeout: 6000 })
  await page.keyboard.press('KeyR')
  await page.waitForSelector('#reticle.ready', { state: 'attached', timeout: 6000 })
  assert.deepEqual(errors, [])
  console.log('Offline check passed')
} finally {
  await browser.close()
}
