import GUI from 'lil-gui';
import { TUNING } from '../config/tuning';

type Section = Record<string, number>;

/** Sliders for every number in TUNING, built from the object itself. */
export class DebugPanel {
  private readonly gui = new GUI({ title: 'Tuning', width: 320 });
  open = false;

  constructor(view: { sensitivity: number }, onReset: () => void) {
    const defaults = structuredClone(TUNING) as unknown as Record<string, Section>;
    this.gui.add(view, 'sensitivity', 0.1, 4, 0.05).name('mouse sensitivity').listen();
    for (const [name, values] of Object.entries(TUNING as unknown as Record<string, Section>)) {
      const folder = this.gui.addFolder(name);
      for (const key of Object.keys(values)) {
        const v = values[key];
        const lo = v < 0 ? v * 3 : 0;
        const hi = v < 0 ? 0 : v <= 1 ? Math.max(1, v * 2) : v * 3;
        folder.add(values, key, lo, hi, v !== 0 && Math.abs(v) < 10 ? 0.01 : 0.1);
      }
      if (name !== 'hold' && name !== 'grab') folder.close();
    }
    const actions = {
      reset: () => {
        for (const [name, values] of Object.entries(defaults)) Object.assign((TUNING as unknown as Record<string, Section>)[name], values);
        for (const c of this.gui.controllersRecursive()) c.updateDisplay();
      },
      copy: () => void navigator.clipboard.writeText(JSON.stringify(TUNING, null, 2)),
      props: onReset,
    };
    this.gui.add(actions, 'props').name('Reset props');
    this.gui.add(actions, 'copy').name('Copy values as JSON');
    this.gui.add(actions, 'reset').name('Restore default values');
    this.gui.hide();
  }

  toggle(): void {
    this.open = !this.open;
    this.gui.show(this.open);
  }
}
