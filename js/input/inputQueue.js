export class InputQueue {
  constructor() { this.clear(); }
  clear() { this.events = []; this.held = {}; this.deferred = new Set(); }
  push(event) { this.events.push(event); }
  consume(endTime) {
    const released = new Set(this.deferred), pressed = new Set();
    for (const action of released) this.held[action] = false;
    this.deferred.clear();
    while (this.events.length && this.events[0].time <= endTime) {
      const { action, pressed: down } = this.events.shift();
      if (down) {
        pressed.add(action); this.held[action] = true; this.deferred.delete(action);
      } else if (pressed.has(action)) {
        this.deferred.add(action);
      } else {
        released.add(action); this.held[action] = false;
      }
    }
    return { nudgeX: Number(pressed.has('nudgeRight')) - Number(pressed.has('nudgeLeft')),
      nudgeZ: -Number(pressed.has('nudgeUp')), leftFlipper: !!this.held.leftFlipper, rightFlipper: !!this.held.rightFlipper,
      plungerHeld: !!this.held.plunger, plungerReleased: released.has('plunger') };
  }
}
