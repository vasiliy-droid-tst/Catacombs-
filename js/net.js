// Co-op networking: WebRTC data channels through PeerJS, joined by a 4-letter room code.
// The host's game is the authority (skeletons, damage, health); guests send their position and their hits.
import { Peer } from '../vendor/peerjs.js';

const PREFIX = 'catacombs-room-v1-';
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';   // no I, L or O, so codes are easy to read out loud
export const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

// ?peer=localhost:9000 uses a local PeerJS server (for testing); otherwise the free public PeerJS server
function peerOptions() {
  const q = new URLSearchParams(location.search).get('peer');
  if (!q) return { debug: 1 };
  const [host, port] = q.split(':');
  return { host, port: +port || 9000, path: '/', secure: location.protocol === 'https:', debug: 1 };
}

export class Net {
  constructor() {
    this.peer = null; this.role = null; this.code = null;
    this.conns = new Map();     // guest id -> connection (host side)
    this.hostConn = null;       // connection to the host (guest side)
    this.onMessage = null;      // (msg, fromId) => void
    this.onJoin = null;         // (id, name, look) => void      host only
    this.pickId = null;         // () => a free player id, or null when the room is full   host only
    this.onLeave = null;        // (id) => void            host: a guest left; guest: lost the host
    this.onStatus = null;       // (text) => void
    this.nextId = 1;
  }

  status(t) { this.onStatus?.(t); }

  host(name, tries = 0) {
    return new Promise((resolve, reject) => {
      this.role = 'host'; this.code = makeCode();
      this.status('Opening a room…');
      const peer = this.peer = new Peer(PREFIX + this.code, peerOptions());
      peer.on('open', () => { this.status('Room open'); resolve(this.code); });
      peer.on('error', err => {
        if (err.type === 'unavailable-id' && tries < 5) { peer.destroy(); this.host(name, tries + 1).then(resolve, reject); return; }
        this.status('Connection problem: ' + (err.type || err.message));
        reject(err);
      });
      peer.on('connection', conn => {
        conn.on('open', () => {
          // a free place (up to 8 players with the host; main.js may make room by sending a bot home)
          const id = this.pickId ? this.pickId() : (this.conns.size < 7 ? this.nextId++ : null);
          if (id == null) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
          conn.gid = id;
          this.conns.set(id, conn);
          conn.on('data', msg => {
            if (msg.t === 'hello') this.onJoin?.(id, String(msg.name || 'Guest').slice(0, 16), msg.look === 'f' || msg.look === 'd' ? msg.look : 'm');
            else this.onMessage?.(msg, id);
          });
          conn.on('close', () => { this.conns.delete(id); this.onLeave?.(id); });
          conn.on('error', () => {});
        });
      });
      peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); });
    });
  }

  join(code, name, look = 'm') {
    return new Promise((resolve, reject) => {
      this.role = 'guest'; this.code = code.toUpperCase().trim();
      this.status('Looking for room ' + this.code + '…');
      const peer = this.peer = new Peer(peerOptions());
      let done = false;
      const fail = msg => { if (done) return; done = true; this.status(msg); reject(new Error(msg)); };
      peer.on('error', err => fail(err.type === 'peer-unavailable' ? `No room called ${this.code}. Check the code with the host.` : 'Connection problem: ' + (err.type || err.message)));
      peer.on('open', () => {
        const conn = this.hostConn = peer.connect(PREFIX + this.code, { reliable: true });
        const timer = setTimeout(() => fail('The host did not answer. Try again, or both use the same Wi-Fi.'), 15000);
        conn.on('open', () => {
          clearTimeout(timer);
          conn.send({ t: 'hello', name, look });
          this.status('Connected');
        });
        conn.on('data', msg => {
          if (msg.t === 'full') { fail('That room is full (8 players).'); return; }
          if (msg.t === 'welcome' && !done) { done = true; resolve(msg); }
          this.onMessage?.(msg, 0);
        });
        conn.on('close', () => { if (done) this.onLeave?.(0); else fail('The host closed the connection.'); });
        conn.on('error', () => {});
      });
    });
  }

  // host: to every guest (or all but one); guest: to the host
  send(msg, exceptId = null) {
    if (this.role === 'host') { for (const [id, c] of this.conns) if (id !== exceptId && c.open) c.send(msg); }
    else if (this.hostConn?.open) this.hostConn.send(msg);
  }
  sendTo(id, msg) { const c = this.conns.get(id); if (c?.open) c.send(msg); }

  close() { try { this.peer?.destroy(); } catch (_) {} this.conns.clear(); this.hostConn = null; this.role = null; }
}
