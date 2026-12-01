export class Nudge {
  heat = 0;
  tilted = false;
  warningUntil = 0;
  step(dt, requested, time) {
    this.heat *= Math.exp(-dt / 1.8);
    if (this.tilted || !requested) return;
    this.heat++;
    if (this.heat >= 2.55) {
      this.tilted = true;
      return 'tilt';
    }
    if (this.heat >= 1.65) {
      this.warningUntil = time + 1.5;
      return 'tilt_warning';
    }
    return 'nudge';
  }
}
