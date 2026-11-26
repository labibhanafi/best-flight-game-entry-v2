// Ember Isles — player input. One clear job: keyboard + mouse into the same
// { pitch, roll, throttle } shape the flight model eats, plus screen keys
// (pause, restart, autopilot, mission select, camera). No game logic here.

export class PlayerInput {
  constructor() {
    this.keys = new Set();
    this.pitch = 0;
    this.roll = 0;
    this.throttle = 0.55;
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;
    this.pressed = new Set(); // one-shot keys, consumed by the game loop
    this.onKey = (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onMouseDown = (e) => {
      this.dragging = true;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
    };
    this.onMouseMove = (e) => {
      if (!this.dragging) return;
      // Drag like a yoke: pull down to climb, drag right to bank right
      // (positive roll banks left, so dragging right is negative roll).
      this.roll = Math.max(-1, Math.min(1, -(e.clientX - this.dragX) / 160));
      this.pitch = Math.max(-1, Math.min(1, (e.clientY - this.dragY) / 160));
    };
    this.onMouseUp = () => {
      this.dragging = false;
      this.roll = 0;
      this.pitch = 0;
    };
    this.onWheel = (e) => {
      e.preventDefault();
      this.throttle = Math.max(0, Math.min(1, this.throttle - Math.sign(e.deltaY) * 0.05));
    };
  }

  attach() {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: false });
  }

  detach() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
  }

  /** Was this key pressed since the last consume? */
  consume(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  /** Poll the held keys into a flight input. */
  poll() {
    let pitch = 0;
    let roll = 0;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) pitch += 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) pitch -= 1;
    // Arrow keys bank; Q / E are fine turns. (KeyA toggles the autopilot, so it
    // must not also roll the plane.) Positive roll banks left, toward decreasing
    // heading — so ArrowLeft adds roll and ArrowRight subtracts it.
    if (this.keys.has('ArrowLeft')) roll += 1;
    if (this.keys.has('ArrowRight')) roll -= 1;
    // Q / E bank without the arrow keys' full authority (fine turns).
    if (this.keys.has('KeyQ')) roll += 0.6;
    if (this.keys.has('KeyE')) roll -= 0.6;
    if (this.dragging) {
      pitch = this.pitch;
      roll = this.roll;
    }
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      this.throttle = Math.min(1, this.throttle + 0.35 * 0.016);
    }
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      this.throttle = Math.max(0, this.throttle - 0.35 * 0.016);
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttle: this.throttle,
    };
  }
}
