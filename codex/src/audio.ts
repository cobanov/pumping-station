import type { EventName, Mission } from './station/mission'
import { Vector3 } from 'three'
import { tuning as t } from './tuning'
import type { Cue } from './physics/gun'
import type { Kind } from './physics/room'
export class Sound {
  ctx?: AudioContext
  out?: GainNode
  hum?: GainNode
  osc?: OscillatorNode
  noise?: AudioBuffer
  wind?: GainNode
  rotors?: GainNode
  pump?: GainNode
  pan?: StereoPannerNode
  muted = false
  private ambientKey = -1
  private gain = -1
  private holding = false
  private lastHum = 0
  start() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const a = (this.ctx = new AudioContext())
    const out = (this.out = a.createGain())
    out.gain.value = this.muted ? 0 : t.feedback.volume
    const limiter = a.createDynamicsCompressor()
    out.connect(limiter).connect(a.destination)
    this.hum = a.createGain()
    this.hum.gain.value = 0
    this.hum.connect(out)
    this.osc = a.createOscillator()
    this.osc.type = 'triangle'
    this.osc.connect(this.hum)
    this.osc.start()
    this.noise = a.createBuffer(1, a.sampleRate, a.sampleRate)
    const samples = this.noise.getChannelData(0)
    for (let j = 0; j < samples.length; j++) samples[j] = Math.random() * 2 - 1
  }
  station(m: Mission) {
    const a = this.ctx
    if (!a) return
    if (!this.wind) {
      this.wind = a.createGain()
      this.rotors = a.createGain()
      this.pump = a.createGain()
      for (const gain of [this.wind, this.rotors, this.pump]) {
        gain.gain.value = 0
        gain.connect(this.out!)
      }
      const wind = a.createBufferSource(),
        filter = a.createBiquadFilter()
      wind.buffer = this.noise!
      wind.loop = true
      wind.playbackRate.value = 0.33
      filter.type = 'bandpass'
      filter.frequency.value = 410
      filter.Q.value = 0.45
      wind.connect(filter).connect(this.wind)
      wind.start()
      for (const hz of [48, 48.47, 95.91, 114, 119, 170]) {
        const osc = a.createOscillator()
        osc.frequency.value = hz
        osc.type = hz > 100 ? 'triangle' : 'sine'
        osc.connect(hz > 100 ? this.rotors : this.pump!)
        osc.start()
      }
    }
    const ambience = m.checkpoint * 2 + Number(m.arena.drones.some((d) => d.hp))
    if (this.ambientKey === ambience) return
    this.ambientKey = ambience
    const t = a.currentTime
    this.wind.gain.setTargetAtTime(
      m.checkpoint === 2 ? 0.28 : m.checkpoint === 4 ? 0.18 : 0.049,
      t,
      0.52,
    )
    this.pump!.gain.setTargetAtTime(m.checkpoint === 3 ? 0.043 : 0.019, t, 0.25)
    this.rotors!.gain.setTargetAtTime(m.arena.drones.some((d) => d.hp) ? 0.046 : 0, t, 0.18)
  }
  event(name: EventName, m?: Mission, at?: Vector3) {
    const a = this.ctx
    if (!a) return
    let gain = 1
    if (at && m) {
      const d = at.clone().sub(m.game.eye)
      gain = 1 / (1 + d.length() * 0.075)
      this.pan = a.createStereoPanner()
      this.pan.pan.value = d.normalize().dot(new Vector3(Math.cos(m.game.yaw), 0, -Math.sin(m.game.yaw)))
      this.pan.connect(this.out!)
    }
    const tone = (x: number, y: number, s: number, v: number) => this.burst(x, y, s, v * gain)
    const noise = (x: number, y: number, s: number, v: number) => this.burst(x, y, s, v * gain, true)
    switch (name) {
      case 'step':
        noise(850, 125, 0.14, 0.34)
        tone(110, 58, 0.098, 0.12)
        break
      case 'power':
        tone(82, 256, 0.84, 0.45)
        noise(4600, 145, 0.61, 0.61)
        break
      case 'relay':
        noise(2800, 270, 0.23, 0.6)
        tone(74, 138, 1.32, 0.57)
        noise(480, 1550, 1.34, 0.46)
        break
      case 'latch':
        tone(880, 620, 0.19, 0.24)
        noise(7300, 670, 0.14, 0.48)
        break
      case 'motor':
        tone(40, 170, 1.8, 0.62)
        noise(730, 350, 0.95, 0.47)
        break
      case 'splash':
        noise(480, 4100, 0.89, 1.14)
        noise(1550, 170, 1.16, 1.36)
        break
      case 'charge':
        tone(383, 1290, 0.94, 0.58)
        tone(390, 1303, 0.92, 0.26)
        break
      case 'shot':
        noise(8400, 1250, 0.18, 1.23)
        tone(1370, 83, 0.26, 0.87)
        break
      case 'blade':
        tone(3150, 948, 0.54, 0.67)
        noise(4230, 850, 0.27, 1.04)
        break
      case 'break':
        noise(7850, 240, 0.76, 1.26)
        tone(245, 26, 0.62, 1.21)
        break
      case 'blast':
        tone(122, 18, 1.42, 2.35)
        noise(8500, 110, 1.96, 2.6)
        noise(280, 80, 1.53, 2.1)
        break
      case 'hit':
        noise(3660, 189, 0.32, 0.79)
        tone(111, 38, 0.24, 0.8)
        break
      case 'lost':
        tone(411, 41, 1.52, 0.44)
        break
      case 'clear':
        tone(126, 64, 2.07, 0.41)
        noise(430, 1810, 1.57, 0.48)
        break
    }
    this.pan = undefined
  }
  update(held: boolean, paused: boolean) {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    // Schedule gains on transitions instead of growing automation queues
    // every display tick. Hum modulation only runs while the tool is active.
    if (held && (!this.holding || now - this.lastHum > 0.025)) {
      this.osc!.frequency.setTargetAtTime(t.feedback.humHz + Math.sin(now * 11) * 2, now, 0.03)
      this.lastHum = now
    }
    if (this.holding !== held) {
      this.hum!.gain.setTargetAtTime(held ? 0.24 : 0, now, 0.035)
      this.holding = held
    }
    const volume = paused || this.muted ? 0 : t.feedback.volume
    if (volume !== this.gain) {
      this.out!.gain.setTargetAtTime(volume, now, 0.022)
      this.gain = volume
    }
  }
  private burst(freq: number, to: number, len: number, vol: number, noise = false) {
    const a = this.ctx
    if (!a || !this.out) return
    const now = a.currentTime,
      g = a.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(vol, now + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, now + len)
    g.connect(this.pan ?? this.out)
    if (noise) {
      const f = a.createBiquadFilter(),
        n = a.createBufferSource()
      n.buffer = this.noise!
      f.type = 'lowpass'
      f.frequency.value = freq
      f.frequency.exponentialRampToValueAtTime(to, now + len)
      n.connect(f).connect(g)
      n.start()
      n.stop(now + len)
    } else {
      const osc = a.createOscillator()
      osc.frequency.value = freq
      osc.frequency.exponentialRampToValueAtTime(to, now + len)
      osc.connect(g)
      osc.start()
      osc.stop(now + len)
    }
  }
  cue(name: Cue) {
    switch (name) {
      case 'punt':
      case 'launch':
        this.burst(205, 29, 0.48, 1.4)
        this.burst(6600, 130, 0.41, 0.94, true)
        this.burst(910, 56, 0.26, 0.32)
        break
      case 'pull':
        this.burst(112, 249, 0.17, 0.27)
        break
      case 'grab':
        this.burst(116, 510, 0.23, 0.45)
        this.burst(2400, 145, 0.18, 0.44, true)
        break
      case 'drop':
        this.burst(288, 56, 0.22, 0.39)
        break
      case 'dry':
        this.burst(3800, 155, 0.075, 0.7, true)
        this.burst(480, 170, 0.085, 0.44)
    }
  }
  impact(kind: Kind, impulse: number, distance: number) {
    const v = Math.min(1.25, Math.sqrt(impulse) / 13) / (1 + distance * 0.13)
    if (kind === 'drum' || kind === 'case' || kind === 'can' || kind === 'cell' || kind === 'blade') {
      const base = kind === 'drum' ? 143 : kind === 'case' ? 117 : 317
      this.burst(base, base * 0.95, 0.45, v * 0.85)
      this.burst(base * 3.71, base * 3.59, 0.31, v * 0.51)
      this.burst(8100, 620, 0.19, v, true)
    } else {
      this.burst(kind === 'brick' ? 132 : 91, 40, 0.23, v * 1.2)
      this.burst(kind === 'brick' ? 5700 : 2100, 140, 0.26, v * 1.23, true)
    }
  }
}
