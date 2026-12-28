import { Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
import type { Drones } from '../sim/drones';
import type { SimEvent } from '../sim/sim';

interface ImpactVoice {
  /** Resonant partials in Hz with their decay in seconds. */
  partials: [freq: number, decay: number, gain: number][];
  noise: { freq: number; q: number; decay: number; gain: number };
}

const IMPACTS: Record<Surface, ImpactVoice> = {
  wood: { partials: [[175, 0.09, 0.7], [310, 0.06, 0.4], [520, 0.04, 0.2]], noise: { freq: 900, q: 0.8, decay: 0.05, gain: 0.7 } },
  metal: { partials: [[290, 0.45, 0.35], [713, 0.35, 0.28], [1187, 0.28, 0.2], [1960, 0.18, 0.12]], noise: { freq: 2600, q: 0.7, decay: 0.04, gain: 0.5 } },
  concrete: { partials: [[95, 0.07, 0.7]], noise: { freq: 620, q: 0.5, decay: 0.08, gain: 1 } },
  plastic: { partials: [[260, 0.05, 0.6], [640, 0.04, 0.3]], noise: { freq: 1500, q: 1, decay: 0.035, gain: 0.5 } },
  rubber: { partials: [[82, 0.13, 0.9], [130, 0.08, 0.3]], noise: { freq: 300, q: 0.6, decay: 0.05, gain: 0.35 } },
  glass: { partials: [[2100, 0.2, 0.3], [3400, 0.14, 0.2]], noise: { freq: 5000, q: 0.8, decay: 0.05, gain: 0.5 } },
};

/** Drones close enough to hear at once. */
const MOTORS = 3;

const MASTER = 0.55;

/** Every sound is synthesized. Impacts depend on both surfaces and on the impulse. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private level = 1;
  private noise!: AudioBuffer;
  private humGain!: GainNode;
  private humOscs: OscillatorNode[] = [];
  private lastPull = 0;
  private bus!: BiquadFilterNode;
  private wind!: GainNode;
  private room!: GainNode;
  /** One motor voice for each of the nearest drones. */
  private motors: { gain: GainNode; pan: PannerNode; osc: OscillatorNode[] }[] = [];
  private wasOpen = false;

  /** Browsers only allow sound after a click. */
  /** 0 to 1. */
  set volume(v: number) {
    this.level = v;
    if (this.ctx) this.master.gain.setTargetAtTime(MASTER * v, this.ctx.currentTime, 0.02);
  }

  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 8, attack: 0.002, release: 0.12 });
    this.master = new GainNode(ctx, { gain: MASTER * this.level });
    // Closes under water
    this.bus = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.5 });
    this.master.connect(this.bus).connect(limiter).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.humGain = new GainNode(ctx, { gain: 0 });
    const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 420, Q: 2 });
    const wobble = new GainNode(ctx, { gain: 0.8 });
    const lfo = new OscillatorNode(ctx, { frequency: 7.3 });
    lfo.connect(new GainNode(ctx, { gain: 0.2 })).connect(wobble.gain);
    lfo.start();
    for (const [type, detune, gain] of [['sawtooth', 0, 0.3], ['sawtooth', 9, 0.3], ['sine', 1200, 0.35]] as const) {
      const o = new OscillatorNode(ctx, { type, detune, frequency: 62 });
      o.connect(new GainNode(ctx, { gain })).connect(low);
      o.start();
      this.humOscs.push(o);
    }
    low.connect(wobble).connect(this.humGain).connect(this.master);

    // Outside: wind over the canal. Inside: the hum of a large empty building.
    this.wind = this.bed(330, 0.6, 0.13);
    this.room = this.bed(95, 1.2, 0.07);
    for (const [f, g] of [[50, 0.35], [100.4, 0.12]] as const) {
      const o = new OscillatorNode(ctx, { frequency: f });
      o.connect(new GainNode(ctx, { gain: g })).connect(this.room);
      o.start();
    }
    for (let i = 0; i < MOTORS; i++) {
      const pan = this.panner(new Vector3());
      const gain = new GainNode(ctx, { gain: 0 });
      const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 620, Q: 0.7 });
      const osc = [148, 151.5, 297].map((f) => {
        const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f * (1 + i * 0.06) });
        o.connect(band);
        o.start();
        return o;
      });
      band.connect(gain).connect(pan).connect(this.master);
      this.motors.push({ gain, pan, osc });
    }
  }

  /** Looping filtered noise that breathes slowly. */
  private bed(freq: number, q: number, depth: number): GainNode {
    const ctx = this.ctx!;
    const src = new AudioBufferSourceNode(ctx, { buffer: this.noise, loop: true });
    const out = new GainNode(ctx, { gain: 0 });
    const swell = new GainNode(ctx, { gain: 1 });
    const filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: freq, Q: q });
    const lfo = new OscillatorNode(ctx, { frequency: depth });
    lfo.connect(new GainNode(ctx, { gain: 0.35 })).connect(swell.gain);
    lfo.connect(new GainNode(ctx, { gain: freq * 0.3 })).connect(filter.frequency);
    src.connect(filter).connect(swell).connect(out).connect(this.master);
    src.start();
    lfo.start();
    return out;
  }

  private panner(pos: Vector3, refDistance = 3): PannerNode {
    return new PannerNode(this.ctx!, {
      panningModel: 'equalpower', distanceModel: 'inverse', refDistance, rolloffFactor: 1.1,
      positionX: pos.x, positionY: pos.y, positionZ: pos.z,
    });
  }

  /** Output for a sound at a place in the world. */
  private from(pos: Vector3, refDistance?: number): AudioNode {
    const p = this.panner(pos, refDistance);
    p.connect(this.master);
    return p;
  }

  update(eye: Vector3, forward: Vector3, heldMass: number | null, open: boolean, drones: Drones, underwater: boolean, indoors: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = eye.x;
      l.positionY.value = eye.y;
      l.positionZ.value = eye.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
    }
    this.humGain.gain.setTargetAtTime(heldMass === null ? 0 : 0.2, t, heldMass === null ? 0.05 : 0.12);
    if (heldMass !== null) for (const o of this.humOscs) o.frequency.setTargetAtTime(74 - Math.min(heldMass, 250) * 0.1, t, 0.1);
    this.bus.frequency.setTargetAtTime(underwater ? 420 : 20000, t, 0.06);
    this.wind.gain.setTargetAtTime(indoors ? 0.015 : 0.11, t, 0.6);
    this.room.gain.setTargetAtTime(indoors ? 0.1 : 0.01, t, 0.6);
    const near = drones.list.filter((d) => d.state === 'flying' || d.state === 'stunned')
      .sort((a, b) => a.prop.pos.distanceToSquared(eye) - b.prop.pos.distanceToSquared(eye));
    this.motors.forEach((m, i) => {
      const d = near[i];
      m.gain.gain.setTargetAtTime(d ? 0.16 : 0, t, 0.08);
      if (!d) return;
      const { x, y, z } = d.prop.pos;
      m.pan.positionX.value = x;
      m.pan.positionY.value = y;
      m.pan.positionZ.value = z;
      // The motor winds up with the shot and sags when it is hit
      const pitch = d.state === 'stunned' ? 0.6 : 1 + d.charge * 0.5;
      m.osc.forEach((o, k) => o.frequency.setTargetAtTime([148, 151.5, 297][k] * (1 + i * 0.06) * pitch, t, 0.05));
    });
    if (open !== this.wasOpen) {
      this.wasOpen = open;
      this.burst(open ? 1500 : 1000, 5, 0.03, 0.1);
      this.tone(open ? 520 : 380, open ? 780 : 260, 0.05, 0.04, 'square');
    }
  }

  play(e: SimEvent): void {
    if (!this.ctx) return;
    switch (e.type) {
      case 'impact': return this.impact(e.surface, e.other, e.impulse, e.speed, e.prop.pos);
      case 'launch':
      case 'punt':
        this.tone(210, 38, 0.32, 0.85, 'sine');
        this.tone(900, 90, 0.16, 0.16, 'sawtooth');
        this.burst(700, 0.5, 0.22, 0.6);
        return this.burst(3800, 0.8, 0.06, 0.25);
      case 'grab':
        this.tone(95, 190, 0.14, 0.4, 'sine');
        return this.burst(1200, 2, 0.05, 0.3);
      case 'drop':
        this.tone(190, 80, 0.13, 0.32, 'sine');
        return this.burst(800, 2, 0.05, 0.2);
      case 'pull': {
        const t = this.ctx.currentTime;
        if (t - this.lastPull < 0.09) return;
        this.lastPull = t;
        this.tone(120, 165, 0.12, 0.16, 'triangle');
        return this.burst(420, 1.5, 0.12, 0.13);
      }
      case 'dry':
        this.tone(150, 105, 0.09, 0.22, 'square');
        return this.burst(2200, 3, 0.025, 0.28);
      case 'jump': return this.burst(480, 0.8, 0.06, 0.12);
      case 'land': return this.burst(240, 0.6, 0.1, Math.min(0.6, e.speed * 0.06));
      case 'step': return this.burst(380 + Math.random() * 160, 0.8, 0.055, 0.13);
      case 'splash': {
        const g = Math.min(0.7, 0.12 + e.strength / 260);
        const out = this.from(e.pos);
        this.burst(900, 0.5, 0.28, g, out);
        this.burst(2600, 0.6, 0.45, g * 0.4, out);
        return this.tone(210, 70, 0.16, g * 0.6, 'sine', out);
      }
      case 'stick': {
        const out = this.from(e.prop.pos);
        this.voice(IMPACTS.wood, 1, 1, out);
        this.tone(410, 402, 0.55, 0.2, 'triangle', out);
        return this.tone(655, 640, 0.35, 0.1, 'triangle', out);
      }
      case 'explode': {
        const out = this.from(e.pos, 9);
        this.tone(95, 24, 0.9, 1.5, 'sine', out);
        this.burst(140, 0.4, 0.8, 1.6, out);
        this.burst(900, 0.4, 0.3, 1, out);
        return this.burst(3200, 0.5, 0.1, 0.6, out);
      }
      case 'charge': return this.tone(500, 1500, 0.6, 0.32, 'triangle', this.from(e.prop.pos, 5));
      case 'bolt': {
        const out = this.from(e.pos, 5);
        this.tone(1700, 240, 0.16, 0.5, 'sawtooth', out);
        return this.burst(2400, 1, 0.06, 0.3, out);
      }
      case 'boltHit': return this.burst(3000, 1.2, 0.09, 0.4, this.from(e.pos));
      case 'droneUp': return this.tone(180, 520, 0.35, 0.32, 'triangle', this.from(e.prop.pos, 5));
      case 'droneHit': return this.tone(900, 420, 0.12, 0.34, 'square', this.from(e.prop.pos, 4));
      case 'droneDown': {
        const out = this.from(e.prop.pos, 5);
        this.tone(620, 60, 0.7, 0.4, 'sawtooth', out);
        this.burst(1800, 0.6, 0.22, 0.7, out);
        return this.voice(IMPACTS.metal, 1, 1.2, out);
      }
      case 'hurt':
        this.tone(130, 60, 0.16, 0.5, 'triangle');
        return this.burst(500, 0.7, 0.1, 0.4);
      case 'death': return this.tone(160, 32, 1.1, 0.6, 'triangle');
      case 'door': {
        const out = this.from(e.pos, 5);
        this.burst(180, 0.8, 1.1, 0.9, out);
        this.burst(420, 2, 1.3, 0.4, out);
        return this.tone(66, 52, 1.2, 0.35, 'sawtooth', out);
      }
      case 'plate': {
        const out = this.from(e.pos, 8);
        // Bell partials
        for (const [f, d, g] of [[392, 1.5, 0.4], [1078, 1, 0.22], [2110, 0.6, 0.12]] as const) this.tone(f, f * 0.998, d, g, 'sine', out);
        return;
      }
      case 'socket': {
        const out = this.from(e.pos, 5);
        this.voice(IMPACTS.metal, 0.9, 0.8, out);
        this.tone(55, 110, 0.9, 0.5, 'sawtooth', out);
        return this.tone(220, 440, 0.8, 0.15, 'sine', out);
      }
      case 'checkpoint':
      case 'cleared':
      case 'win':
        this.chime(392, 0);
        return this.chime(e.type === 'checkpoint' ? 523 : 587, 0.13);
      case 'wave': return this.tone(196, 294, 0.35, 0.26, 'triangle');
    }
  }

  private impact(a: Surface, b: Surface, impulse: number, speed: number, pos: Vector3): void {
    // Loudness follows the impulse, brightness follows the speed.
    const level = Math.min(1, Math.log10(1 + impulse) / 3.1) * Math.min(1, speed / 4);
    if (level < 0.03) return;
    const out = this.from(pos);
    const bright = 0.75 + Math.min(1, speed / 14) * 0.6;
    this.voice(IMPACTS[a], level, bright, out);
    if (b !== a) this.voice(IMPACTS[b], level * 0.45, bright, out);
  }

  private chime(freq: number, delay: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = new OscillatorNode(ctx, { frequency: freq });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.7);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.75);
  }

  private voice(v: ImpactVoice, level: number, bright: number, out: AudioNode): void {
    const pitch = 0.92 + Math.random() * 0.16;
    for (const [f, decay, g] of v.partials) this.tone(f * pitch * 1.06, f * pitch, decay * (0.7 + level), g * level, 'sine', out);
    this.burst(v.noise.freq * bright, v.noise.q, v.noise.decay * (0.8 + level), v.noise.gain * level, out);
  }

  private tone(from: number, to: number, time: number, gain: number, type: OscillatorType, out: AudioNode = this.master): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = new OscillatorNode(ctx, { type, frequency: from });
    o.frequency.exponentialRampToValueAtTime(Math.max(to, 1), t + time);
    const g = new GainNode(ctx, { gain });
    g.gain.exponentialRampToValueAtTime(0.0008, t + time * 1.6);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + time * 1.6);
  }

  private burst(freq: number, q: number, time: number, gain: number, out: AudioNode = this.master): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const s = new AudioBufferSourceNode(ctx, { buffer: this.noise });
    const f = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: freq, Q: q });
    const g = new GainNode(ctx, { gain });
    g.gain.exponentialRampToValueAtTime(0.0008, t + time * 1.8);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5, time * 1.8);
  }
}
