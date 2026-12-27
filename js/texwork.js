// Background worker: draws the rooms' materials (texgen.js) while the menu is up, so the game never stops for them.
import { compute } from './texgen.js';
self.onmessage = e => { const { kind, S } = e.data, { d, n } = compute(kind, S); self.postMessage({ kind, S, d, n }, [d.buffer, n.buffer]); };
