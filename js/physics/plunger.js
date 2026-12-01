import { table } from '../config/tableLayout.js';
export class Plunger {
  charge = 0;
  ready = true;
  update(ball, input, dt) {
    if (!this.ready) return false;
    if (input.plungerHeld) this.charge = Math.min(1, this.charge + dt / 0.8);
    if (!input.plungerReleased) return false;
    ball.vz = -(14 + 22 * this.charge);
    this.ready = false;
    this.charge = 0;
    return true;
  }
  catchReturn(ball) {
    if (ball.x > table.gate.a.x && ball.z >= table.spawn.z && ball.vz > 0) {
      Object.assign(ball, table.spawn, { vx: 0, vz: 0 });
      this.ready = true;
    }
  }
}
