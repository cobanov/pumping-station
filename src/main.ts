import { MathUtils, Vector3 } from 'three/webgpu';
import { GameAudio } from './audio/audio';
import { TICK, TUNING } from './config/tuning';
import { Input } from './input';
import { buildGreybox } from './level/greybox';
import { loadRoom } from './level/loadRoom';
import { ROOMS } from './level/rooms';
import { DebugDraw } from './render/debugDraw';
import { Effects } from './render/effects';
import { GunView } from './render/gunView';
import { LitStage } from './render/litStage';
import { PropViews } from './render/propView';
import { View } from './render/renderer';
import { buildWorldView } from './render/worldView';
import { initPhysics } from './sim/physics';
import { Sim, type SimEvent } from './sim/sim';
import { DebugPanel } from './ui/debugPanel';
import { Hud } from './ui/hud';
import { Settings } from './ui/settings';

/** Longest catch-up after a stall. Beyond this the game slows down instead of spiraling. */
const MAX_FRAME = 0.1;
const SAVE_KEY = 'pumping-station.checkpoint';

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const automated = params.has('test');
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const menu = document.getElementById('menu')!;
  const startButton = document.getElementById('start') as HTMLButtonElement;
  const again = document.getElementById('again') as HTMLButtonElement;

  await initPhysics();
  const sim = new Sim();
  const room = ROOMS[params.get('room') ?? 'station'];
  const greybox = room ? null : buildGreybox(sim);
  if (room) loadRoom(sim, room);
  const { level } = sim;
  if (level) {
    const saved = Number(params.get('checkpoint') ?? (automated ? 0 : localStorage.getItem(SAVE_KEY)));
    sim.restart(saved > 0 && saved < level.data.checkpoints.length ? saved : 0);
    sim.drainEvents();
  }

  const view = new View(canvas, params.has('webgl'), !room);
  await view.init();
  const props = new PropViews(sim.physics.props);
  const gunView = new GunView();
  const debug = new DebugDraw();
  const effects = new Effects();
  view.scene.add(props.root, debug.root, effects.root);
  view.gunMount.add(gunView.root);
  if (greybox) view.scene.add(buildWorldView(greybox));
  props.update(1);
  const stage = room ? await LitStage.create(view, sim, room, props, gunView.root, (share) => {
    startButton.textContent = `Loading ${Math.round(share * 100)}%`;
  }) : null;

  const audio = new GameAudio();
  const hud = new Hud();
  const input = new Input(canvas, automated, () => syncMenu());
  const reset = () => {
    if (level) sim.restart(level.checkpoint);
    else sim.resetProps();
    hud.toast(level ? 'Back to the checkpoint' : 'Props reset');
  };
  const panel = new DebugPanel(new Settings(input, audio, view.autoScale, !automated), reset);
  const running = () => input.active || panel.open;
  const story = document.getElementById('story')!;
  const goal = story.textContent;
  const syncMenu = () => {
    menu.classList.toggle('hidden', running());
    document.body.classList.toggle('paused', !running());
    const begun = !!level && (level.checkpoint > 0 || level.won);
    again.hidden = !begun;
    again.classList.toggle('plain', !level?.won);
    startButton.hidden = !!level?.won;
    if (begun) startButton.textContent = `Continue from the ${level.data.checkpoints[level.checkpoint].name.toLowerCase()}`;
  };

  input.yaw = sim.player.yaw;
  const start = () => {
    audio.unlock();
    void input.lock();
  };
  startButton.textContent = 'Click to play';
  startButton.disabled = false;
  startButton.addEventListener('click', start);
  again.addEventListener('click', () => {
    sim.restart(0);
    localStorage.removeItem(SAVE_KEY);
    hud.banner('', 0);
    story.textContent = goal;
    start();
  });
  canvas.addEventListener('mousedown', () => audio.unlock());
  input.bind('KeyR', reset);
  if (!level) story.textContent = 'Test room';
  for (const n of [1, 2, 3, 4, 5] as const) {
    input.bind(`Digit${n}`, () => hud.toast(stage?.toggle(n) ?? 'This view needs a baked room'));
  }
  input.bind('Digit6', () => {
    debug.showColliders = !debug.showColliders;
    hud.toast(`Colliders ${debug.showColliders ? 'on' : 'off'}`);
  });
  input.bind('Digit7', () => {
    debug.showGun = hud.showReadout = !debug.showGun;
    hud.toast(`Gun target and error ${debug.showGun ? 'on' : 'off'}`);
  });
  const togglePanel = () => {
    panel.toggle();
    if (panel.open) document.exitPointerLock();
    syncMenu();
  };
  input.bind('Backquote', togglePanel);
  input.bind('KeyP', togglePanel);
  syncMenu();

  const eye = new Vector3();
  const forward = new Vector3();
  // Critically damped spring for the view kick
  const kick = { angle: 0, speed: 0, roll: 0, rollSpeed: 0 };
  const KICK_RATE = 15;
  let acc = 0;
  let last = performance.now();
  let frames = 0;

  const down = new Vector3(0, -1, 0);
  /** The canal side of the building is open air. */
  const indoors = (p: Vector3) => !!level && p.z > 4;
  let clock = 0;
  let smokeAt = 0;
  /** Pictures and text for things that happened in the sim. */
  const show = (e: SimEvent) => {
    switch (e.type) {
      case 'impact': {
        const at = e.prop.pos.clone().setY(e.prop.pos.y - e.prop.half.y * 0.5);
        if (e.speed > 9 && (e.surface === 'metal' || e.other === 'metal')) effects.sparks(at, null, 8);
        else if (e.speed > 9) effects.dust(at, 4);
        return;
      }
      case 'explode': {
        const to = e.pos.clone().sub(eye);
        const seen = sim.physics.ray(eye, to.clone().normalize(), Math.max(0.1, to.length() - 0.5), true) === null;
        return effects.explosion(e.pos, sim.physics.ray(e.pos, down, 1.6, true)?.point ?? null, eye, seen);
      }
      case 'splash': return effects.splash(e.pos.clone().setY(sim.physics.water!.surfaceAt(e.pos.x, e.pos.y, e.pos.z) ?? e.pos.y), e.strength);
      case 'stick': return effects.chips(e.prop.pos, forward);
      case 'bolt': return effects.flare(e.pos, 0.35, [0.4, 0.8, 1]);
      case 'boltHit':
        effects.flare(e.pos, 0.3, [0.4, 0.8, 1]);
        return effects.sparks(e.pos, e.normal, 6, 3);
      case 'droneUp': return effects.flare(e.prop.pos, 0.6, [1, 0.6, 0.25], 0.3);
      case 'droneHit': return effects.sparks(e.prop.pos, null, 10);
      case 'droneDown':
        effects.sparks(e.prop.pos, null, 26, 8);
        effects.flare(e.prop.pos, 0.9, [1, 0.7, 0.4], 0.14);
        for (let i = 0; i < 5; i++) effects.smoke(e.prop.pos, 0.2);
        return;
      case 'hurt': return hud.hurt(e.amount);
      case 'respawn':
        effects.clear();
        input.yaw = sim.player.yaw;
        input.pitch = sim.player.pitch;
        return;
      case 'checkpoint':
        if (!automated) localStorage.setItem(SAVE_KEY, String(e.index));
        return hud.banner(e.name);
      case 'wave': return hud.banner(`Wave ${e.wave} of ${e.of}`);
      case 'cleared': return hud.banner(level!.checkpoint === level!.data.checkpoints.length - 1 ? 'The way to the landing is open' : 'Clear');
      case 'win': {
        localStorage.removeItem(SAVE_KEY);
        const s = Math.round(e.time);
        const deaths = e.deaths === 0 ? 'no deaths' : e.deaths === 1 ? '1 death' : `${e.deaths} deaths`;
        const text = `You made it out in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}, ${deaths}`;
        story.textContent = `${text}. Thanks for playing.`;
        return hud.banner(text, 3600);
      }
    }
  };

  /** Smoothed main thread time per frame, for the benchmark. */
  let frameMs = 0;
  const frame = (now: number) => {
    const now0 = performance.now();
    const gap = now - last;
    const dt = MathUtils.clamp(gap / 1000, 0, MAX_FRAME);
    last = now;

    clock += dt;
    // Automated runs share the GPU with others, so their picture must not depend on speed
    if (!automated || params.has('autoscale')) view.autoScale.frame(gap, frameMs);
    if (running()) {
      sim.player.yaw = input.yaw;
      sim.player.pitch = input.pitch;
      acc += dt;
      while (acc >= TICK) {
        acc -= TICK;
        sim.tick(input.sample());
      }
    }
    for (const e of sim.drainEvents()) {
      audio.play(e);
      show(e);
      if (e.type === 'launch' || e.type === 'punt') {
        hud.fire();
        gunView.fire();
        const push = MathUtils.degToRad(TUNING.feedback.viewKick) * KICK_RATE * Math.E;
        kick.speed += push;
        kick.rollSpeed += push * (Math.random() - 0.5) * 0.35;
      }
    }

    const steps = Math.max(1, Math.ceil(dt / 0.004));
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      kick.speed += (-KICK_RATE * KICK_RATE * kick.angle - 2 * KICK_RATE * kick.speed) * h;
      kick.angle += kick.speed * h;
      kick.rollSpeed += (-KICK_RATE * KICK_RATE * kick.roll - 2 * KICK_RATE * kick.rollSpeed) * h;
      kick.roll += kick.rollSpeed * h;
    }

    const alpha = acc / TICK;
    eye.lerpVectors(sim.player.prevEye, sim.player.currEye, alpha);
    view.camera.position.copy(eye);
    const shake = effects.shake ** 2 * 0.035;
    const wobble = (f: number) => Math.sin(clock * f) * shake;
    view.camera.rotation.set(input.pitch + kick.angle + wobble(71), input.yaw + wobble(57), kick.roll + wobble(43), 'YXZ');
    view.camera.updateMatrixWorld();
    props.update(alpha);
    props.tiltBlade(sim.gun.held?.prop ?? null, view.camera, dt);
    props.updateDrones(sim.drones, clock);
    gunView.update(dt, sim.gun, sim.player, input.yaw, input.pitch);
    stage?.update(dt, eye, alpha);
    for (const b of sim.drones.bolts) effects.trail(b.pos);
    if (clock > smokeAt) {
      smokeAt = clock + 0.12;
      for (const d of sim.drones.list) {
        if (d.state === 'stunned' || (d.state === 'dead' && !d.prop.body.isSleeping())) effects.smoke(d.prop.pos, 0.06);
      }
    }
    effects.update(running() ? dt : 0, view.camera);
    debug.update(sim);
    hud.update(dt, sim, view.backend, !!stage?.underwater);
    audio.update(eye, sim.player.forward(forward), sim.gun.held?.prop.mass ?? null, sim.gun.candidateInRange || !!sim.gun.held, sim.drones, !!stage?.underwater, indoors(eye));
    view.render();
    frames++;
    frameMs += (performance.now() - now0 - frameMs) * 0.05;
  };
  void view.renderer.setAnimationLoop(frame);

  if (automated) {
    Object.assign(window, { __game: { sim, input, view, debug, stage, audio, get frames() { return frames; }, get frameMs() { return frameMs; } } });
  }
}

main().catch((e: Error) => {
  console.error(e);
  const menu = document.getElementById('menu')!;
  menu.classList.remove('hidden');
  menu.querySelector('.panel')!.textContent = `The game could not start: ${e.message}`;
});
