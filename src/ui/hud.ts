import { TUNING } from '../config/tuning';
import type { Sim } from '../sim/sim';

const el = (id: string) => document.getElementById(id)!;

export class Hud {
  private readonly flashEl = el('flash');
  private readonly cross = el('crosshair');
  private readonly read = el('readout');
  private readonly toastEl = el('toast');
  private readonly hintEl = el('hint');
  private readonly bannerEl = el('banner');
  private readonly healthEl = el('health');
  private readonly hurtEl = el('hurt');
  private readonly fadeEl = el('fade');
  private readonly waterEl = el('water');
  private pain = 0;
  private fade = 0;
  private bannerTime = 0;
  private shownHealth = -1;
  private shownHint: string | null = null;
  private flash = 0;
  private toastTime = 0;
  private fps = 60;
  showReadout = false;

  fire(): void {
    this.flash = 1;
  }

  hurt(amount: number): void {
    this.pain = Math.min(1, this.pain + 0.25 + amount / 60);
  }

  /** Large text for checkpoints, waves and the ending. */
  banner(text: string, seconds = 2.6): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = '1';
    this.bannerTime = seconds;
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.style.opacity = '1';
    this.toastTime = 1.4;
  }

  private updateLevel(sim: Sim): void {
    if (!sim.level) return;
    const hint = sim.dead || sim.level.won ? null : sim.level.hint();
    if (hint !== this.shownHint) {
      this.shownHint = hint;
      if (hint) this.hintEl.textContent = hint;
      this.hintEl.style.opacity = hint ? '1' : '0';
    }
    const health = Math.ceil(sim.health);
    if (health === this.shownHealth) return;
    this.shownHealth = health;
    this.healthEl.style.display = 'flex';
    this.healthEl.className = health <= 30 ? 'low' : '';
    this.healthEl.querySelector('b')!.textContent = String(health);
    this.healthEl.querySelector('i')!.style.width = `${health}%`;
  }

  update(dt: number, sim: Sim, backend: string, underwater: boolean): void {
    const { gun, player } = sim;
    this.flash = Math.max(0, this.flash - dt / TUNING.feedback.flashTime);
    this.flashEl.style.opacity = String(this.flash * TUNING.feedback.flashOpacity);
    this.cross.className = gun.held ? 'held' : gun.candidateInRange ? 'near' : gun.candidate ? 'far' : '';
    if (this.toastTime > 0 && (this.toastTime -= dt) <= 0) this.toastEl.style.opacity = '0';

    if (this.bannerTime > 0 && (this.bannerTime -= dt) <= 0) this.bannerEl.style.opacity = '0';
    this.pain = Math.max(0, this.pain - dt * 1.3);
    this.hurtEl.style.opacity = String(sim.dead ? 1 : this.pain);
    this.fade = Math.min(1, Math.max(0, this.fade + (sim.dead ? dt / 1.5 : -dt / 0.5)));
    this.fadeEl.style.opacity = String(this.fade);
    this.waterEl.style.opacity = underwater ? '1' : '0';
    this.updateLevel(sim);

    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    this.read.style.display = this.showReadout ? 'block' : 'none';
    if (!this.showReadout) return;
    const h = gun.held;
    const p = h?.prop ?? gun.candidate;
    const v = p?.body.linvel();
    this.read.textContent = [
      `${backend}  ${this.fps.toFixed(0)} fps`,
      `player  ${Math.hypot(player.vel.x, player.vel.z).toFixed(2)} m/s  ${player.onGround ? 'ground' : 'air'}${player.crouched ? '  crouch' : ''}`,
      `prop    ${p ? `${p.type.name}  ${p.mass} kg  ${Math.hypot(v!.x, v!.y, v!.z).toFixed(2)} m/s` : '-'}`,
      `state   ${h ? 'holding' : gun.cooling ? 'cooldown' : gun.candidateInRange ? 'can grab' : gun.candidate ? 'can pull' : 'idle'}`,
      `error   ${h ? `${h.error.toFixed(3)} m (raw ${gun.rawError.toFixed(3)}, limit ${TUNING.hold.dropError})` : '-'}`,
      `contact ${h ? h.contactFactor.toFixed(2) : '-'}${gun.blocked && h ? '  close (static within half ray)' : ''}`,
    ].join('\n');
  }
}
