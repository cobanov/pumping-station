import { TUNING } from '../config/tuning';
import type { Sim } from '../sim/sim';

const el = (id: string) => document.getElementById(id)!;

export class Hud {
  private readonly flashEl = el('flash');
  private readonly cross = el('crosshair');
  private readonly read = el('readout');
  private readonly toastEl = el('toast');
  private flash = 0;
  private toastTime = 0;
  private fps = 60;
  showReadout = false;

  fire(): void {
    this.flash = 1;
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.style.opacity = '1';
    this.toastTime = 1.4;
  }

  update(dt: number, sim: Sim, backend: string): void {
    const { gun, player } = sim;
    this.flash = Math.max(0, this.flash - dt / TUNING.feedback.flashTime);
    this.flashEl.style.opacity = String(this.flash * TUNING.feedback.flashOpacity);
    this.cross.className = gun.held ? 'held' : gun.candidateInRange ? 'near' : gun.candidate ? 'far' : '';
    if (this.toastTime > 0 && (this.toastTime -= dt) <= 0) this.toastEl.style.opacity = '0';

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
