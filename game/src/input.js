// input.js — keyboard + mouse for LUMENHOLD.
// Pointer Lock when available; click-drag look as a fallback (and the only
// mode in headless testing). Also exposes edge-triggered action flags the
// game loop drains once per frame: mine, place, craft, ignite, sight, etc.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.yawDelta = 0;
    this.pitchDelta = 0;
    this.actions = { mine: false, place: false, craft: false, ignite: false, sight: false, lantern: false, pause: false, restart: false, jump: false };
    this.locked = false;
    this.dragging = false;
    this.lastX = 0; this.lastY = 0;
    this.hotbar = 0;
    this.onFirstGesture = null;
    this._bind();
  }

  _bind() {
    const canvas = this.canvas;
    window.addEventListener('keydown', (e) => {
      const k = e.code;
      // Add before the repeat guard: a blur (pointer-lock churn, alt-tab)
      // clears held keys, and repeat events must be able to re-add them.
      this.keys.add(k);
      if (e.repeat) return;
      if (k === 'Space') { this.actions.jump = true; e.preventDefault(); }
      if (k === 'KeyJ') this.actions.mine = true;
      if (k === 'KeyK') this.actions.place = true;
      if (k === 'KeyC') this.actions.craft = true;
      if (k === 'KeyE') this.actions.ignite = true;
      if (k === 'KeyF') this.actions.sight = true;
      if (k === 'KeyL') this.actions.lantern = true;
      if (k === 'KeyP' || k === 'Escape') this.actions.pause = true;
      if (k === 'KeyR') this.actions.restart = true;
      if (k.startsWith('Digit')) {
        const n = Number(k.slice(5));
        if (n >= 1 && n <= 5) this.hotbar = n - 1;
      }
      if (this.onFirstGesture) { this.onFirstGesture(); this.onFirstGesture = null; }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.yawDelta -= e.movementX * 0.0026;
        this.pitchDelta -= e.movementY * 0.0026;
      } else if (this.dragging) {
        this.yawDelta -= (e.clientX - this.lastX) * 0.004;
        this.pitchDelta -= (e.clientY - this.lastY) * 0.004;
        this.lastX = e.clientX; this.lastY = e.clientY;
      }
    });
    canvas.addEventListener('mousedown', (e) => {
      if (this.onFirstGesture) { this.onFirstGesture(); this.onFirstGesture = null; }
      if (e.button === 0) this.actions.mine = true;
      if (e.button === 2) this.actions.place = true;
      this.dragging = true;
      this.lastX = e.clientX; this.lastY = e.clientY;
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.hotbar = (this.hotbar + (e.deltaY > 0 ? 1 : 4)) % 5;
      e.preventDefault();
    }, { passive: false });
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { /* drag fallback */ });
    } catch { /* drag fallback */ }
  }

  get move() {
    const k = this.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    return { f, s };
  }
  get jumpHeld() { return this.keys.has('Space'); }
  get sneak() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  // Drain accumulated look deltas (called once per frame).
  drainLook() {
    const d = { yaw: this.yawDelta, pitch: this.pitchDelta };
    this.yawDelta = 0; this.pitchDelta = 0;
    return d;
  }
  // Drain one-shot actions (called once per frame).
  drainActions() {
    const a = { ...this.actions };
    for (const k in this.actions) this.actions[k] = false;
    return a;
  }
}
