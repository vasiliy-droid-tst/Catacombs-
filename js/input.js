// Keyboard + mouse and touch input, turned into one command per frame.
// phone controls only when the main pointer is a finger: a PC with a touch screen still has a mouse, so it gets
// mouse and keyboard. The start screen can override this either way (remembered on each device).
export const isTouchDevice = () => {
  const o = localStorage.getItem('cata.controls');
  if (o === 'touch') return true;
  if (o === 'mouse') return false;
  return matchMedia('(pointer: coarse)').matches;
};
const clamp1 = v => Math.max(-1, Math.min(1, v));

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.free = { x: 0, y: 0 }; this.freeMax = null; this.yaw = 0; this.pitch = 0;
    this.sens = parseFloat(localStorage.getItem('cata.sens') || '0.0022');
    this.touchSens = parseFloat(localStorage.getItem('cata.touchSens') || '0.006');
    this.fireHeld = false; this.firePressed = false;
    this.locked = false;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0, sprint: false };
    this.lookIds = new Map();
    this.touchFire = false;
    this.blockHeld = false; this.touchBlock = false;
    this.touchLean = 0; this.touchCrouch = false;
    this.onKey = null; this.onWheel = null;

    addEventListener('keydown', e => {
      if (this.typing?.()) return;          // the chat box has the keyboard
      // while playing, keep the browser's own shortcuts away from the game: Ctrl is crouch, so Ctrl+S, Ctrl+D, Ctrl+F,
      // Alt (menu bar) and the like would otherwise pop up dialogs mid-fight. Ctrl+W / Ctrl+T / Ctrl+N belong to the
      // browser and only a fullscreen keyboard lock can hold them (see main.js); F5, F11 and F12 still work.
      if (this.playing?.() && !['F5', 'F11', 'F12'].includes(e.code)) e.preventDefault();
      else if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space') this.jumpPressed = true;
      this.keys.add(e.code);
      this.onKey?.(e.code);
    });
    addEventListener('keyup', e => { this.keys.delete(e.code); if (this.playing?.() && !this.typing?.()) e.preventDefault(); });
    // a dialog or another window can swallow a key's release: forget every held key so nothing stays stuck down
    addEventListener('blur', () => { this.keys.clear(); this.fireHeld = false; this.blockHeld = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.fireHeld = false; this.blockHeld = false; } });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.keys.clear(); this.fireHeld = false; this.blockHeld = false; }
      this.onLockChange?.(this.locked);
    });
    addEventListener('mousemove', e => {
      if (!this.locked) return;
      this.turn(e.movementX * this.sens, e.movementY * this.sens);
    });
    canvas.addEventListener('mousedown', e => {
      if (this.locked && e.button === 0) { this.fireHeld = true; this.firePressed = true; }
      if (this.locked && e.button === 2) this.blockHeld = true;
      if (this.locked && e.button === 1) { e.preventDefault(); this.onKey?.('Lock'); }
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.fireHeld = false; if (e.button === 2) this.blockHeld = false; });
    addEventListener('wheel', e => {
      if (e.ctrlKey && this.playing?.()) e.preventDefault();      // Ctrl + wheel would zoom the page
      if (this.locked && Math.abs(e.deltaY) > 0) this.onWheel?.(Math.sign(e.deltaY));
    }, { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }

  turn(dx, dy) {
    const k = this.aimScale ?? 1; dx *= k; dy *= k;      // steadier while aiming down the sights
    // free aim: while aiming, the gun moves first inside a small box round the middle of the screen;
    // only what pushes past its edge turns the view
    const f = this.free, mx = this.freeMax?.x || 0, my = this.freeMax?.y || 0;
    if (mx > 0) {
      const fx = f.x + dx, fy = f.y + dy;
      f.x = Math.max(-mx, Math.min(mx, fx)); f.y = Math.max(-my, Math.min(my, fy));
      dx = fx - f.x; dy = fy - f.y;
    }
    this.yaw += dx;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy));
  }

  lock() { try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch (_) {} }

  attachTouch(ui) {
    const R = 55;
    const stop = e => { e.preventDefault(); e.stopPropagation(); };
    const look = (id, x, y) => {
      const prev = this.lookIds.get(id);
      if (prev) this.turn((x - prev.x) * this.touchSens, (y - prev.y) * this.touchSens);
      this.lookIds.set(id, { x, y });
    };
    ui.stickZone.addEventListener('pointerdown', e => {
      stop(e);
      if (this.stick.id !== null) return;
      ui.stickZone.setPointerCapture(e.pointerId);
      Object.assign(this.stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
      ui.stickBase.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      ui.stickBase.classList.add('on');
      ui.stickKnob.style.transform = 'translate(-50%, -50%)';
    });
    ui.stickZone.addEventListener('pointermove', e => {
      if (e.pointerId !== this.stick.id) return;
      stop(e);
      let dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy;
      const d = Math.hypot(dx, dy);
      this.stick.sprint = d > R * 1.3 && (this.anyRun || -dy > Math.abs(dx));
      if (d > R) { dx *= R / d; dy *= R / d; }
      this.stick.x = dx / R; this.stick.y = dy / R;
      ui.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      ui.stickBase.classList.toggle('sprint', this.stick.sprint);
    });
    const stickEnd = e => {
      if (e.pointerId !== this.stick.id) return;
      Object.assign(this.stick, { id: null, x: 0, y: 0, sprint: false });
      ui.stickBase.classList.remove('on', 'sprint');
    };
    ui.stickZone.addEventListener('pointerup', stickEnd);
    ui.stickZone.addEventListener('pointercancel', stickEnd);

    ui.lookZone.addEventListener('pointerdown', e => { stop(e); ui.lookZone.setPointerCapture(e.pointerId); look(e.pointerId, e.clientX, e.clientY); });
    ui.lookZone.addEventListener('pointermove', e => { if (this.lookIds.has(e.pointerId)) { stop(e); look(e.pointerId, e.clientX, e.clientY); } });
    const lookEnd = e => this.lookIds.delete(e.pointerId);
    ui.lookZone.addEventListener('pointerup', lookEnd);
    ui.lookZone.addEventListener('pointercancel', lookEnd);

    // fire button also aims while held
    const f = ui.fire;
    f.addEventListener('pointerdown', e => { stop(e); f.setPointerCapture(e.pointerId); f.classList.add('down'); this.touchFire = true; this.firePressed = true; look(e.pointerId, e.clientX, e.clientY); });
    f.addEventListener('pointermove', e => { if (this.lookIds.has(e.pointerId)) { stop(e); look(e.pointerId, e.clientX, e.clientY); } });
    const fEnd = e => { f.classList.remove('down'); this.touchFire = false; this.lookIds.delete(e.pointerId); };
    f.addEventListener('pointerup', fEnd);
    f.addEventListener('pointercancel', fEnd);
    // hold buttons: shield and peeking; tap button: switch weapon
    const hold = (el, on, off) => {
      el.addEventListener('pointerdown', e => { stop(e); el.setPointerCapture(e.pointerId); el.classList.add('down'); on(); });
      const end = e => { el.classList.remove('down'); off(); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    };
    hold(ui.block, () => { this.touchBlock = true; }, () => { this.touchBlock = false; });
    hold(ui.leanL, () => { this.touchLean = -1; }, () => { if (this.touchLean < 0) this.touchLean = 0; });
    hold(ui.leanR, () => { this.touchLean = 1; }, () => { if (this.touchLean > 0) this.touchLean = 0; });
    hold(ui.swap, () => this.onKey?.('Swap'), () => {});
    // crouch is a toggle on the phone (holding a button the whole time would tie up a thumb)
    ui.crouch.addEventListener('pointerdown', e => { stop(e); this.touchCrouch = !this.touchCrouch; ui.crouch.classList.toggle('down', this.touchCrouch); });
    // torch: a tap puts it away or lights it again
    if (ui.torch) ui.torch.addEventListener('pointerdown', e => { stop(e); this.onKey?.('Torch'); });
    if (ui.lock) ui.lock.addEventListener('pointerdown', e => { stop(e); this.onKey?.('Lock'); });
    if (ui.bolt) ui.bolt.addEventListener('pointerdown', e => { stop(e); this.onKey?.('Bolt'); });
    if (ui.view) ui.view.addEventListener('pointerdown', e => { stop(e); this.onKey?.('View'); });
    if (ui.reload) ui.reload.addEventListener('pointerdown', e => { stop(e); this.onKey?.('Reload'); });
    if (ui.jump) ui.jump.addEventListener('pointerdown', e => { stop(e); this.jumpPressed = true; ui.jump.classList.add('down'); setTimeout(() => ui.jump.classList.remove('down'), 150); });
    this.touchUI = ui;
  }

  resetTouch() {
    Object.assign(this.stick, { id: null, x: 0, y: 0, sprint: false });
    this.lookIds.clear(); this.touchFire = false; this.touchBlock = false; this.touchLean = 0; this.touchCrouch = false;
    for (const b of ['block', 'leanL', 'leanR', 'swap', 'fire', 'crouch']) this.touchUI?.[b]?.classList.remove('down');
    this.touchUI?.stickBase.classList.remove('on', 'sprint');
  }

  setSens(v) { this.sens = v; localStorage.setItem('cata.sens', String(v)); }
  setTouchSens(v) { this.touchSens = v; localStorage.setItem('cata.touchSens', String(v)); }

  command() {
    const k = c => this.keys.has(c);
    const cmd = {
      forward: clamp1((k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0) - this.stick.y),
      strafe: clamp1((k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0) + this.stick.x),
      sprint: k('ShiftLeft') || k('ShiftRight') || this.stick.sprint,
      yaw: this.yaw, pitch: this.pitch,
      fire: this.fireHeld || this.touchFire, firePressed: this.firePressed,
      jump: this.jumpPressed,
      block: this.blockHeld || this.touchBlock,
      crouch: k('ControlLeft') || k('ControlRight') || k('KeyC') || this.touchCrouch,
      lean: clamp1((k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0) + this.touchLean),
    };
    this.firePressed = false; this.jumpPressed = false;
    return cmd;
  }
}
