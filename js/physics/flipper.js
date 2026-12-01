import { maxOmega } from '../config/tableLayout.js';
import { clamp } from './vector.js';
export class Flipper {
  constructor(spec) {
    Object.assign(this, spec);
    this.angle = this.rest;
    this.update(false, 1);
  }
  update(held, dt) {
    this.previous = this.angle;
    const delta = (held ? this.raised : this.rest) - this.angle;
    const limit = (held ? maxOmega : 14) * dt;
    this.angle += clamp(delta, -limit, limit);
    this.omega = (this.angle - this.previous) / dt;
    this.b = { x: this.a.x + this.length * Math.cos(this.angle),
               z: this.a.z + this.length * Math.sin(this.angle) };
  }
}
