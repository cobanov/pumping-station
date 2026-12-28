import { Vector3 } from 'three';
import type { Surface } from '../config/surfaces';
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

/** Every sound is synthesized. Impacts depend on both surfaces and on the impulse. */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private humGain!: GainNode;
  private humOscs: OscillatorNode[] = [];
  private lastPull = 0;
  private wasOpen = false;

  /** Browsers only allow sound after a click. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 8, attack: 0.002, release: 0.12 });
    this.master = new GainNode(ctx, { gain: 0.55 });
    this.master.connect(limiter).connect(ctx.destination);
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
  }

  update(eye: Vector3, forward: Vector3, heldMass: number | null, open: boolean): void {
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
    }
  }

  private impact(a: Surface, b: Surface, impulse: number, speed: number, pos: Vector3): void {
    const ctx = this.ctx!;
    // Loudness follows the impulse, brightness follows the speed.
    const level = Math.min(1, Math.log10(1 + impulse) / 3.1) * Math.min(1, speed / 4);
    if (level < 0.03) return;
    const out = new PannerNode(ctx, {
      panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 3, rolloffFactor: 1.1,
      positionX: pos.x, positionY: pos.y, positionZ: pos.z,
    });
    out.connect(this.master);
    const bright = 0.75 + Math.min(1, speed / 14) * 0.6;
    this.voice(IMPACTS[a], level, bright, out);
    if (b !== a) this.voice(IMPACTS[b], level * 0.45, bright, out);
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
