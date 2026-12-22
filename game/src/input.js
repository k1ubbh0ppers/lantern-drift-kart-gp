// Lantern Drift GP — keyboard and mouse input.
// Held keys are polled for driving; discrete presses are queued so menus,
// pause and item use never miss a tap between frames.

export class Input {
  constructor(canvas, viewWidth, viewHeight) {
    this.canvas = canvas;
    this.viewWidth = viewWidth;
    this.viewHeight = viewHeight;
    this.held = new Set();
    this.pressedQueue = [];
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.anyGesture = false; // first key/click unlocks WebAudio

    window.addEventListener('keydown', (event) => {
      const code = event.code;
      if (DRIVING_KEYS.has(code)) event.preventDefault();
      if (!event.repeat) {
        this.pressedQueue.push(code);
        this.anyGesture = true;
      }
      this.held.add(code);
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('mousemove', (event) => this.trackMouse(event));
    canvas.addEventListener('mousedown', (event) => {
      this.trackMouse(event);
      this.mouse.down = true;
      this.mouse.clicked = true;
      this.anyGesture = true;
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
  }

  trackMouse(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = ((event.clientX - rect.left) / rect.width) * this.viewWidth;
    this.mouse.y = ((event.clientY - rect.top) / rect.height) * this.viewHeight;
  }

  // Driving axes, -1..1. Arrows and WASD both work.
  steerAxis() {
    const left = this.held.has('ArrowLeft') || this.held.has('KeyA');
    const right = this.held.has('ArrowRight') || this.held.has('KeyD');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  throttleAxis() {
    const up = this.held.has('ArrowUp') || this.held.has('KeyW');
    const down = this.held.has('ArrowDown') || this.held.has('KeyS');
    return (up ? 1 : 0) - (down ? 1 : 0);
  }

  driftHeld() {
    return this.held.has('Space') || this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }

  // Consume one discrete press; returns true when it was waiting.
  consumePress(...codes) {
    const index = this.pressedQueue.findIndex((code) => codes.includes(code));
    if (index < 0) return false;
    this.pressedQueue.splice(index, 1);
    return true;
  }

  peekPress(...codes) {
    return this.pressedQueue.some((code) => codes.includes(code));
  }

  // Called once per frame after the game has read input.
  endFrame() {
    this.pressedQueue.length = 0;
    this.mouse.clicked = false;
  }

  clearAll() {
    this.held.clear();
    this.pressedQueue.length = 0;
    this.mouse.clicked = false;
  }
}

const DRIVING_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
]);
