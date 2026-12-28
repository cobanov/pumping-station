import { MathUtils, Vector3 } from 'three/webgpu';
import { GameAudio } from './audio/audio';
import { TICK, TUNING } from './config/tuning';
import { Input } from './input';
import { buildGreybox } from './level/greybox';
import { loadRoom } from './level/loadRoom';
import { ROOMS } from './level/rooms';
import { DebugDraw } from './render/debugDraw';
import { GunView } from './render/gunView';
import { LitStage } from './render/litStage';
import { PropViews } from './render/propView';
import { View } from './render/renderer';
import { buildWorldView } from './render/worldView';
import { initPhysics } from './sim/physics';
import { Sim } from './sim/sim';
import { DebugPanel } from './ui/debugPanel';
import { Hud } from './ui/hud';

/** Longest catch-up after a stall. Beyond this the game slows down instead of spiraling. */
const MAX_FRAME = 0.1;

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const automated = params.has('test');
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const menu = document.getElementById('menu')!;

  await initPhysics();
  const sim = new Sim();
  const room = ROOMS[params.get('room') ?? 'lighting'];
  const greybox = room ? null : buildGreybox(sim);
  if (room) loadRoom(sim, room);

  const view = new View(canvas, params.has('webgl'), !room);
  await view.init();
  const props = new PropViews(sim.physics.props);
  const gunView = new GunView();
  const debug = new DebugDraw();
  view.scene.add(props.root, debug.root);
  view.gunMount.add(gunView.root);
  if (greybox) view.scene.add(buildWorldView(greybox));
  props.update(1);
  const stage = room ? await LitStage.create(view, sim, room, props, gunView.root) : null;

  const audio = new GameAudio();
  const hud = new Hud();
  const input = new Input(canvas, automated, () => syncMenu());
  const panel = new DebugPanel(input, () => sim.resetProps());
  const running = () => input.active || panel.open;
  const syncMenu = () => menu.classList.toggle('hidden', running());

  input.yaw = sim.player.yaw;
  const start = () => {
    audio.unlock();
    void input.lock();
  };
  document.getElementById('start')!.addEventListener('click', start);
  canvas.addEventListener('mousedown', () => audio.unlock());
  input.bind('KeyR', () => {
    sim.resetProps();
    hud.toast('Props reset');
  });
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

  const frame = (now: number) => {
    const dt = MathUtils.clamp((now - last) / 1000, 0, MAX_FRAME);
    last = now;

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
    view.camera.rotation.set(input.pitch + kick.angle, input.yaw, kick.roll, 'YXZ');
    props.update(alpha);
    gunView.update(dt, sim.gun, sim.player, input.yaw, input.pitch);
    stage?.update(dt, eye);
    debug.update(sim);
    hud.update(dt, sim, view.backend);
    audio.update(eye, sim.player.forward(forward), sim.gun.held?.prop.mass ?? null, sim.gun.candidateInRange || !!sim.gun.held);
    view.render();
    frames++;
  };
  void view.renderer.setAnimationLoop(frame);

  if (automated) {
    Object.assign(window, { __game: { sim, input, view, debug, stage, get frames() { return frames; } } });
  }
}

main().catch((e: Error) => {
  console.error(e);
  const menu = document.getElementById('menu')!;
  menu.classList.remove('hidden');
  menu.querySelector('.panel')!.textContent = `The game could not start: ${e.message}`;
});
