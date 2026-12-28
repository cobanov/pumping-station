import { Overlay } from './view/overlay'
import { mode, names } from './lab/shader'
import R from '@dimforge/rapier3d-compat'
import * as T from 'three/webgpu'
import { Game, Input } from './physics/game'
import { Sound } from './audio'
import { View } from './view/world'
import { tuning as t, defaults, DT } from './tuning'

const el = (id: string) => document.getElementById(id)!
const canvas = el('game') as HTMLCanvasElement,
  play = el('play') as HTMLButtonElement
const panel = el('tuning'),
  help = el('help'),
  data = el('debug'),
  aim = el('reticle'),
  flash = el('flash')
const input = new Input(),
  sound = new Sound()
let redraw = 3
let paused = true,
  freeLook = false,
  started = false
let kick = 0,
  white = 0
const query = new URLSearchParams(location.search)
const room = query.get('room') ?? document.documentElement.dataset.room ?? '04'
const campaign = room !== '02' && room !== '01'
const lab = room !== '01'
const key = 'counterflow.station.1'
function progress(n?: number) {
  if (!campaign) return 0
  const explicit = query.has('test') && query.has('stage')
  try {
    if (n !== undefined && !explicit) localStorage.setItem(key, String(n))
    const saved = Number(explicit ? query.get('stage') : localStorage.getItem(key))
    if (Number.isInteger(saved) && saved >= 0 && saved < 5) return saved
  } catch {
    /* Private windows can still use the in-memory checkpoint. */
  }
  return 0
}
let saved = progress()
const overlay = campaign ? new Overlay() : undefined
const status = el('runState')
const audioControl = el('mute')
function mute(value: boolean) {
  sound.muted = value
  audioControl.setAttribute('aria-pressed', String(value))
  el('audioState').textContent = value ? 'Sound off' : 'Sound on'
  try {
    localStorage.setItem('counterflow.mute', value ? '1' : '0')
  } catch {}
}
try {
  if (localStorage.getItem('counterflow.mute') === '1') mute(true)
} catch {}
if (campaign) document.body.classList.add('campaign')
else document.title = 'Counterflow · Pump Hall 01'
function labelPlay() {
  play.textContent = started ? 'Resume' : saved ? 'Continue' : campaign ? 'Start shift' : 'Click to play'
  status.textContent = started ? 'SHIFT PAUSED' : saved ? 'SAVED CHECKPOINT' : 'CANAL PUMPING STATION'
}
function simulation() {
  const game = new Game(
    (c) => {
      sound.cue(c)
      if (c === 'punt' || c === 'launch') {
        kick = t.feedback.kick
        white = t.feedback.flashTime
      }
    },
    (k, i, d) => sound.impact(k, i, d),
    lab,
    campaign ? saved : undefined,
    (name, at) => sound.event(name, game.mission, at),
  )
  if (lab && !campaign) {
    const views: Record<string, number[]> = {
      canal: [-1.88, 13.1, 3.267, 0.162],
      ground: [2.15, 8.46, 2.63, -0.43],
      wall: [1.09, 11.12, -1.09, -0.034],
    }
    const pose = views[new URLSearchParams(location.search).get('view') ?? '']
    if (pose) {
      const [x, z, yaw, pitch] = pose
      game.body.setTranslation(new T.Vector3(x, 0.92, z), true)
      game.eye.set(x, 1.64, z)
      game.prev.copy(game.eye)
      game.yaw = yaw
      game.pitch = pitch
    }
  }
  return game
}
function inspector() {
  panel.innerHTML =
    '<h2>Live tuning</h2><p>Metres, seconds, kilograms and degrees. Changes apply immediately.</p>'
  for (const [name, values] of Object.entries(t)) {
    const group = document.createElement('details')
    group.innerHTML = '<summary>' + name + '</summary>'
    for (const [key, v] of Object.entries(values)) {
      const label = document.createElement('label'),
        field = document.createElement('input')
      label.textContent = key
      field.type = 'number'
      field.value = String(v)
      field.step = String(v >= 10 ? 1 : v >= 1 ? 0.1 : v >= 0.1 ? 0.01 : v >= 0.01 ? 0.001 : 0.0001)
      field.min = [
        'smoothing',
        'pullThreshold',
        'mass',
        'maxMass',
        'flashTime',
        'reach',
        'grabBox',
        'puntBox',
      ].includes(key)
        ? '0.0001'
        : '0'
      field.max = String(
        ['coneDot', 'flashAlpha', 'contactMin', 'volume'].includes(key)
          ? 1
          : key === 'pitch'
            ? 89
            : Math.max(5, v * 10),
      )
      field.oninput = () => {
        if (field.validity.valid && Number.isFinite(field.valueAsNumber))
          (values as Record<string, number>)[key] = field.valueAsNumber
      }
      label.append(field)
      group.append(label)
    }
    panel.append(group)
  }
  const reset = document.createElement('button'),
    close = document.createElement('button')
  reset.textContent = 'Defaults'
  close.textContent = 'Resume'
  reset.onclick = () => {
    Object.assign(t, structuredClone(defaults))
    inspector()
  }
  close.onclick = () => {
    panel.hidden = true
    void engage()
  }
  panel.append(reset, close)
}
function pause() {
  paused = true
  redraw = 3
  freeLook = false
  input.clear()
  document.body.classList.remove('playing')
  if (!play.disabled) labelPlay()
  if (document.pointerLockElement === canvas) document.exitPointerLock()
  sound.update(false, true)
}
async function engage() {
  if (
    document.body.classList.contains('finished') ||
    play.disabled ||
    !paused ||
    !panel.hidden ||
    !help.hidden
  )
    return
  play.blur()
  sound.start()
  try {
    await canvas.requestPointerLock()
  } catch {
    freeLook = true
  }
  started = true
  paused = false
  document.body.classList.add('playing')
}
async function main() {
  const params = new URLSearchParams(location.search)
  const renderer = new T.WebGPURenderer({ canvas, antialias: true, forceWebGL: params.has('webgl') })
  await Promise.all([renderer.init(), R.init()])
  const backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL2'
  let game = simulation()
  const view = new View(renderer, game)
  function clean(enabled: boolean) {
    view.clean = enabled
    document.body.classList.toggle('clean', enabled)
  }
  function select(n: number) {
    view.lab?.setMode(n)
    document.querySelector('.brand span')!.textContent =
      (campaign ? 'STATION' : '02') +
      ' / ' +
      (campaign && n === 1 ? 'LOWER CANAL' : names[n].toUpperCase())
  }
  if (campaign) {
    el('orders').hidden = false
    canvas.setAttribute('aria-label', 'Counterflow canal pumping station')
    document.querySelector('[data-key="KeyR"]')!.innerHTML = '<kbd>R</kbd> Checkpoint'
    help.querySelector('dl')!.innerHTML =
      help.querySelector('dl')!.innerHTML.replace('Reset bay', 'Retry checkpoint') +
      '<dt>Restart level</dt><dd>Shift + R</dd>'
    help.querySelector('p')!.textContent =
      'Use the gravity gun to restore the pumping station. Move sideways when a drone locks its red beam. Press R to retry the current area.'
  }
  if (view.lab) {
    document.title = campaign ? 'Counterflow · Canal station' : 'Counterflow · Canal bay 02'
    help
      .querySelector('dl')!
      .insertAdjacentHTML(
        'beforeend',
        '<dt>Normal / lightmap / flat</dt><dd>1 / 2 / 3</dd><dt>Basis layers</dt><dd>4 / 5 / 6</dd><dt>Probes / cubemaps</dt><dd>7 / 8</dd><dt>Ground alpha / Decals</dt><dd>9 / 0</dd><dt>Hide interface</dt><dd>V</dd>',
      )
    await view.lab.init(renderer, view.scene, view.models)
    select(1)
    clean(params.has('clean'))
  }
  let accumulator = 0,
    last = performance.now(),
    time = 0
  function reset(restart = false) {
    if (restart) {
      saved = 0
      progress(0)
    }
    el('result').hidden = true
    labelPlay()
    el('notice').hidden = true
    document.body.classList.remove('finished')
    el('hurt').style.opacity = '0'
    redraw = 4
    input.clear()
    game.dispose()
    view.lab?.decals.reset()
    game = simulation()
    accumulator = kick = white = 0
    game.step(input)
  }
  game.step(input)
  inspector()
  document.addEventListener('contextmenu', (e) => {
    if (e.target === canvas) e.preventDefault()
  })
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && !freeLook) pause()
  })
  window.addEventListener('blur', pause)
  window.addEventListener('resize', () => {
    view.resize()
    redraw = 3
  })
  play.onclick = () => void engage()
  canvas.addEventListener('mousedown', (e) => {
    if (paused) {
      void engage()
      return
    }
    if (e.button === 0) input.left = true
    if (e.button === 2) input.right = input.holding = true
  })
  document.addEventListener('mouseup', (e) => {
    if (e.button === 2) input.holding = false
  })
  document.addEventListener('mousemove', (e) => {
    if (paused) return
    game.yaw -= e.movementX * t.movement.sensitivity
    game.pitch = T.MathUtils.clamp(game.pitch - e.movementY * t.movement.sensitivity, -1.55, 1.55)
  })
  function action(code: string) {
    redraw = 3
    if (view.lab && /^Digit[1-9]$/.test(code)) select(Number(code.slice(-1)))
    if (view.lab && code === 'Digit0') {
      view.lab.decals.enabled = !view.lab.decals.enabled
      view.lab.setMode(mode.value)
    }
    if (view.lab && code === 'KeyV') clean(!view.clean)
    if (code === 'KeyM') {
      mute(!sound.muted)
      if (game.mission && !paused) game.mission.announce(el('audioState').textContent!)
    }
    switch (code) {
      case 'KeyH':
      case 'KeyT': {
        const menu = code === 'KeyH' ? help : panel
        const open = menu.hidden
        help.hidden = panel.hidden = true
        if (open) {
          pause()
          menu.hidden = false
        } else if (started) void engage()
        break
      }
      case 'StartOver':
        reset(true)
        void engage()
        break
      case 'KeyR':
        reset(!!game.mission?.complete)
        break
      case 'F2':
        view.colliderView = !view.colliderView
        break
      case 'F3':
        view.targetView = !view.targetView
        data.hidden = !view.targetView
        break
      case 'Escape':
        help.hidden = panel.hidden = true
        pause()
        break
    }
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-key]'))
    b.onclick = () => action(b.dataset.key!)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && paused && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
      void engage()
      return
    }
    if (e.target instanceof HTMLInputElement && e.code !== 'Escape') return
    if (
      e.code === 'F2' ||
      e.code === 'F3' ||
      e.code === 'Space' ||
      (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey)
    )
      e.preventDefault()
    if (e.metaKey || e.altKey || (e.ctrlKey && e.code === 'KeyR')) return
    if (!e.repeat) action(campaign && e.code === 'KeyR' && e.shiftKey ? 'StartOver' : e.code)
    if (!paused) {
      input.keys.add(e.code)
      if (e.code === 'Space' && !e.repeat) input.jump = true
    }
  })
  window.addEventListener('keyup', (e) => input.keys.delete(e.code))
  if (import.meta.env.DEV && params.has('test'))
    Object.assign(window, { inspectGame: () => ({ game, input, paused, backend, view, sound }) })
  let sampleStart = 0,
    frames = 0,
    rate = '—'
  function frame() {
    const now = performance.now()
    // Leave the last frame on screen when no view or input changed.
    if (paused && !play.disabled && redraw <= 0) {
      last = now
      return
    }
    if (paused) redraw--
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (!paused && game.mission?.dead) {
      game.mission.dead -= dt
      if (game.mission.dead <= 0) reset()
    }
    if (!paused) {
      time += dt
      accumulator += dt
      kick *= Math.exp(-t.feedback.kickDecay * dt)
      white = Math.max(0, white - dt)
      while (accumulator >= DT) {
        game.step(input)
        accumulator -= DT
      }
    }
    const m = game.mission
    if (m) {
      if (m.checkpoint !== saved) {
        saved = m.checkpoint
        progress(saved)
      }
      if (m.complete && !document.body.classList.contains('finished')) {
        pause()
        progress(0)
        document.body.classList.add('finished')
        el('result').hidden = false
      }
      sound.station(m)
      overlay?.update(m)
    }
    const g = game.gun
    sound.update(!!g.held, paused)
    const aimState = g.held ? 'held' : g.focus && !g.cooldown ? 'ready' : ''
    if (aim.className !== aimState) aim.className = aimState
    flash.style.opacity = String((t.feedback.flashAlpha * white) / t.feedback.flashTime)
    if (!data.hidden) {
      if (!sampleStart) sampleStart = now
      frames++
      if (now - sampleStart >= 400) {
        rate = ((1000 * frames) / (now - sampleStart)).toFixed(1)
        frames = 0
        sampleStart = now
      }
      data.textContent = [
        backend +
          '  /  ' +
          (paused ? 'paused' : rate + ' fps') +
          '  /  ' +
          canvas.width +
          ' × ' +
          canvas.height,
        'target   ' + (g.held?.mass ?? g.focus?.prop.mass ?? '—') + ' kg',
        'range    ' +
          (g.held ? game.eye.distanceTo(g.target) : (g.focus?.distance ?? 0)).toFixed(2) +
          ' m',
        'error    ' + g.error.toFixed(3) + ' m',
        'contact  ' + g.contact.toFixed(3),
        'state    ' + (g.held ? 'holding' : g.pulling ? 'pulling' : g.cooldown ? 'cooldown' : 'ready'),
      ].join('\n')
    } else {
      sampleStart = frames = 0
    }
    view.draw(game, accumulator / DT, dt, kick, time)
    if (play.disabled) {
      labelPlay()
      play.disabled = false
    }
  }
  await renderer.setAnimationLoop(frame)
}
main().catch((e) => {
  console.error(e)
  play.textContent = 'Unable to start · Check WebGL2'
})
