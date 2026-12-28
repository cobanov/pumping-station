// Run against the unmodified production bundle. Fresh contexts, no dev overlay.
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const args = process.argv.slice(2)
const gl = args.includes('--gl'),
  unlocked = args.includes('--uncapped')
const root = resolve(process.env.DIST || 'dist')
const duration = Number(process.env.SECONDS_PER_ROOM || 8) * 1000
const warmup = 2000
const names = ['induction', 'ramp', 'lift', 'cell', 'spillway']
const pick = args.filter((x) => names.includes(x))
const dest = process.env.RESULTS || 'test-results/bench'
mkdirSync(dest, { recursive: true })
const files = new Map()
function asset(file) {
  if (!files.has(file)) {
    const raw = readFileSync(file),
      zip = gzipSync(raw, { level: 6 })
    files.set(file, { raw, zip })
  }
  return files.get(file)
}
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.hdr': 'application/octet-stream',
}
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = join(root, path === '/' ? 'index.html' : path)
  if (!file.startsWith(root + '/') || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
    res.writeHead(404).end()
    return
  }
  const { raw, zip } = asset(file)
  const compressed = zip.length < raw.length && req.headers['accept-encoding']?.includes('gzip')
  const bytes = compressed ? zip : raw
  res.writeHead(200, {
    'Content-Type': mime[extname(file)] || 'application/octet-stream',
    'Content-Length': bytes.length,
    'Cache-Control': 'no-store',
    ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
  })
  res.end(bytes)
})
// Precompress before the browser starts the timer.
const entry = asset(join(root, 'index.html')).raw.toString()
for (const [, path] of entry.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) asset(join(root, path))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-gpu', ...(unlocked ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])],
})
const cdp = await browser.newBrowserCDPSession()
const { gpu } = await cdp.send('SystemInfo.getInfo')
const info = {
  chrome: browser.version(),
  backend: gl ? 'WebGL2' : 'WebGPU',
  unlocked,
  device: gpu.auxAttributes?.glRenderer || gpu.devices[0].deviceString,
  viewport: [1920, 1080],
  warmup,
  duration,
  standaloneBytes: statSync(join(root, 'Counterflow.html')).size,
  rooms: [],
}
console.log(info.chrome, info.device, info.backend, 'uncapped', unlocked)
try {
  for (const name of pick.length ? pick : names) {
    const stage = names.indexOf(name)
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 260))
    })
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        const context = get.call(this, name, ...args)
        if (this.id === 'game' && context) window.actualCanvas = name
        return context
      }
      window.draws = 0
      if (window.GPUCanvasContext) {
        const proto = GPUCanvasContext.prototype
        const current = proto.getCurrentTexture,
          configure = proto.configure
        let last
        proto.configure = function (config) {
          if (this.canvas.id === 'game') window.queue = config.device.queue
          return configure.call(this, config)
        }
        proto.getCurrentTexture = function () {
          const texture = current.call(this)
          // Multiple passes in one animation frame target the same drawable.
          if (this.canvas.id === 'game' && last !== texture) {
            last = texture
            window.draws++
          }
          return texture
        }
      }
      // Detect first playable frame even if events arrive after the renderer starts.
      new MutationObserver(() => {
        const b = document.querySelector('#play')
        if (b && !b.disabled && !window.readyMs) window.readyMs = performance.now()
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['disabled'] })
    })
    await page.goto(
      'http://127.0.0.1:' +
        server.address().port +
        '/?room=04&test&stage=' +
        stage +
        (gl ? '&webgl' : ''),
    )
    try {
      await page.waitForSelector('#play:enabled', { timeout: 60000 })
    } catch (error) {
      console.error(name, 'Start button did not become ready', errors)
      throw error
    }
    const cold = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter()
      const entries = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ].filter((r) => r.name.startsWith(location.origin + '/'))
      const game = document.querySelector('#game')
      return {
        backend: window.actualCanvas,
        adapter: adapter
          ? [adapter.info.vendor, adapter.info.architecture, adapter.info.description]
          : null,
        canvas: [game.width, game.height],
        readyMs: Math.round(window.readyMs),
        requests: entries.map((e) => ({
          name: new URL(e.name).pathname,
          encoded: e.encodedBodySize,
          decoded: e.decodedBodySize,
          transfer: e.transferSize,
        })),
      }
    })
    assert.equal(cold.backend, gl ? 'webgl2' : 'webgpu')
    assert.deepEqual(cold.canvas, [1920, 1080])
    assert.ok(!/swiftshader|llvmpipe|software rasterizer/i.test(info.device + ' ' + cold.adapter))
    const sum = (k) => cold.requests.reduce((a, r) => a + r[k], 0)
    assert.ok(sum('decoded') > 1e6)
    for (const bytes of [sum('decoded'), sum('transfer'), info.standaloneBytes]) {
      assert.ok(bytes < 60_000_000, 'First-load budget exceeded: ' + bytes)
    }
    await page.mouse.click(960, 540)
    await page.waitForSelector('body.playing', { state: 'attached' })
    const data = await page.evaluate(
      async ({ stage, duration, warmup }) => {
        const next = () => new Promise(requestAnimationFrame)
        const canvas = document.querySelector('#game')
        const key = (code, down) =>
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
        const click = (button) => {
          canvas.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true }))
          document.dispatchEvent(new MouseEvent('mouseup', { button, bubbles: true }))
        }
        let x = 0,
          y = 0
        function move(dx, dy) {
          const a = Math.round(dx),
            b = Math.round(dy)
          document.dispatchEvent(
            new MouseEvent('mousemove', { movementX: a - x, movementY: b - y, bubbles: true }),
          )
          x = a
          y = b
        }
        const start = await next()
        const stamps = []
        let startCount, wallStart
        let held = '',
          fired = false
        if (stage === 0) click(2)
        if (stage === 3) move(393, 57)
        if (stage === 4) move(-310, 123)
        for (;;) {
          const now = await next(),
            t = now - start - warmup
          if (!document.body.classList.contains('playing') || document.hidden)
            throw Error('Inactive game during sample')
          if (t < 0) {
            if ((stage === 3 || stage === 4) && !held && t > -1350) {
              click(2)
              held = 'grab'
            }
            continue
          }
          if (held === 'grab') held = ''
          if (!stamps.length) {
            startCount = window.draws
            wallStart = performance.now()
          }
          stamps.push(now)
          const seconds = t / 1000
          const strafe = Math.floor((seconds + 0.34) / 0.68) % 2 === 0 ? 'KeyA' : 'KeyD'
          if (held !== strafe) {
            if (held) key(held, false)
            key(strafe, true)
            held = strafe
          }
          const sweep = stage === 4 ? Math.min(1, seconds * 1.5) : 1
          move(
            (stage === 3 ? 373 : stage === 4 ? -310 * (1 - sweep) : 0) + Math.sin(seconds * 1.75) * 148,
            (stage === 4 ? 123 * (1 - sweep) - 53 * sweep : stage === 3 ? 57 : 4) +
              Math.sin(seconds * 2.56) * 57,
          )
          if (!fired && ((stage === 0 && seconds > 2.3) || (stage === 4 && seconds > 1.65))) {
            click(0)
            fired = true
          }
          if (t > duration && stamps.length > 1) break
        }
        key(held, false)
        const acquired = window.draws - startCount
        const fence = window.queue?.onSubmittedWorkDone()
        if (fence) await fence
        const wallMs = performance.now() - wallStart
        return {
          acquired,
          wallMs,
          intervals: stamps.slice(1).map((t, i) => +(t - stamps[i]).toFixed(3)),
          goal: document.querySelector('#goal')?.textContent,
        }
      },
      { stage, duration, warmup },
    )
    const sorted = [...data.intervals].sort((a, b) => a - b),
      count = sorted.length
    const elapsed = sorted.reduce((a, b) => a + b, 0)
    const p = (q) => sorted[Math.ceil(count * q) - 1]
    if (!gl)
      assert.ok(
        Math.abs(count - data.acquired) <= 2,
        'Animation frames diverged from actual WebGPU draws ' + count + ' vs ' + data.acquired,
      )
    const row = {
      name,
      drainedFps: +(((gl ? count : data.acquired) * 1000) / data.wallMs).toFixed(2),
      frames: count,
      elapsedMs: +elapsed.toFixed(2),
      fps: +((count * 1000) / elapsed).toFixed(2),
      p50: p(0.5),
      p95: p(0.95),
      p99: p(0.99),
      max: p(1),
      over25: sorted.filter((n) => n > 25).length,
      bytes: sum('transfer'),
      uncompressed: sum('decoded'),
      ...cold,
      ...data,
    }
    info.rooms.push(row)
    console.log(
      name,
      row.fps,
      'fps',
      row.drainedFps,
      'drained',
      row.p95,
      'p95',
      row.over25,
      '>25ms',
      row.readyMs,
      'ready',
      row.bytes,
      'wire',
      row.uncompressed,
      'raw',
      row.goal,
    )
    writeFileSync(join(dest, 'results.json'), JSON.stringify(info, null, 2))
    await page.close()
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
  server.close()
}
