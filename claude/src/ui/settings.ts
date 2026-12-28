import type { GameAudio } from '../audio/audio';
import type { Input } from '../input';
import type { AutoScale } from '../render/autoScale';

const KEY = 'pumping-station.settings';
const DEFAULTS = { sensitivity: 1, volume: 100, resolution: 'auto', raw: 'off' };
type Values = typeof DEFAULTS;

/** The settings in the menu, kept between visits. */
export class Settings {
  private readonly values: Values = { ...DEFAULTS };

  constructor(private readonly input: Input, private readonly audio: GameAudio, private readonly scale: AutoScale, private readonly persist: boolean) {
    if (persist) {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Values>;
        if (Number(saved.sensitivity) > 0) this.values.sensitivity = Number(saved.sensitivity);
        if (Number(saved.volume) >= 0) this.values.volume = Math.min(100, Number(saved.volume));
        if (typeof saved.resolution === 'string') this.values.resolution = saved.resolution;
        if (saved.raw === 'on') this.values.raw = 'on';
      } catch {
        // Unreadable settings are the same as none
      }
    }
    for (const key of Object.keys(DEFAULTS) as (keyof Values)[]) {
      const field = this.field(key);
      field.addEventListener('input', () => this.set(key, field.value));
    }
    this.apply();
  }

  get sensitivity(): number {
    return this.values.sensitivity;
  }

  set sensitivity(v: number) {
    this.set('sensitivity', String(v));
  }

  private field(key: keyof Values): HTMLInputElement | HTMLSelectElement {
    return document.getElementById(`set-${key}`) as HTMLInputElement | HTMLSelectElement;
  }

  private set(key: keyof Values, value: string): void {
    if (key === 'resolution' || key === 'raw') this.values[key] = value;
    else this.values[key] = Number(value);
    this.apply();
    if (this.persist) localStorage.setItem(KEY, JSON.stringify(this.values));
  }

  private apply(): void {
    const { sensitivity, volume, resolution, raw } = this.values;
    this.input.sensitivity = sensitivity;
    this.input.raw = raw === 'on';
    this.audio.volume = volume / 100;
    this.scale.setFixed(Number(resolution) > 0 ? Number(resolution) : null);
    for (const key of Object.keys(DEFAULTS) as (keyof Values)[]) this.field(key).value = String(this.values[key]);
    document.getElementById('out-sensitivity')!.textContent = sensitivity.toFixed(2);
    document.getElementById('out-volume')!.textContent = `${volume}%`;
  }
}
