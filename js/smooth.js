// Automatic sharpness: when the game runs slowly it draws fewer pixels, and goes back up when there is room again.
// Only watches the time between pictures, so it works the same on every phone and computer. (No Babylon.)
export const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
const WINDOW = 40;          // pictures per judgement: the middle one counts, so a single hitch changes nothing
const SLOW = 20, FINE = 18; // milliseconds between pictures
export class Smooth {
  constructor() { this.reset(); }
  reset() { this.i = 0; this.a = []; this.slow = 0; this.fine = 0; this.from = null; this.hold = 0; this.rest = 90000; this.wait = 5; this.raised = false; }
  get k() { return STEPS[this.i]; }
  // ms since the last picture; true when the sharpness has to change
  frame(ms) {
    if (!(ms > 0) || ms > 250) { this.a.length = 0; return false; }      // the page was asleep, or a floor was being set up
    if (this.hold > 0) { this.hold -= ms; return false; }
    this.a.push(ms); if (this.a.length < WINDOW) return false;
    const m = this.a.sort((x, y) => x - y)[WINDOW >> 1]; this.a.length = 0;
    if (m > SLOW) {
      this.fine = 0; if (++this.slow < 2) return false; this.slow = 0;
      if (this.raised) { this.raised = false; this.wait = Math.min(200, this.wait * 2.5); }       // going up was too much: try again later
      if (this.from === null) this.from = { i: this.i, m }; else if (this.i < STEPS.length - 1) this.from.m = Math.max(this.from.m, m);   // (it may have got heavier on the way down)
      if (this.i < STEPS.length - 1) { this.i++; return true; }
      // as low as it goes. Not better than before? then the picture is not what is slow: put it back and leave it a while
      const f = this.from; this.from = null; this.hold = this.rest;
      if (f.i === this.i) { this.hold = 0; this.i = 0; return true; }      // still slow a good while later: find out afresh whether the softness is worth it
      if (f.i < this.i && m > f.m * 0.92) { this.rest = Math.min(900000, this.rest * 2.5); this.i = f.i; return true; }
      return false;
    }
    this.slow = 0; this.from = null;
    if (m < FINE && this.i > 0) { if (++this.fine >= this.wait) { this.fine = 0; this.i--; this.raised = true; return true; } } else this.fine = 0;
    if (this.raised && this.fine >= 3) this.raised = false;
    return false;
  }
}
