// The AI model that can lead the bots, the monsters, or both. It runs on the host's own computer (Ollama, LM Studio, llama.cpp's
// server or anything else that speaks the OpenAI chat API). Every few seconds, and straight after someone says
// something in chat, it is told how things stand, and answers with an order for each bot (and now and then a line for a
// bot to say) or for each pack of monsters (tactics.js carries those out). The two sides are asked in turn, each knowing only
// its own business. Nothing leaves the computer: the game talks only to the address given here.
const KEY = 'cata.ai';
const DEFAULTS = { url: 'http://localhost:11434/v1', model: '', on: false, foes: false };
const EVERY = 6;          // seconds between looks at the battle when nobody speaks
const QUICK = 0.8;        // after a chat line, seconds before asking (so a burst of lines goes together)
const TIMEOUT = 45000;

const SYSTEM = `You command the computer-played adventurers ("bots") in Catacombs, a first-person game in candle-lit catacombs.
In co-op the players and bots fight what lives down there together (the undead, goblins and orcs, evil men and their sorcerers); in a deathmatch everyone fights everyone.
Each turn you get the situation and the chat. Answer with JSON only, no other text:
{"bots":[{"name":"<bot name>","do":"<order>","who":"<a player's name, or empty>","say":"<optional short line>"}]}
Orders:
- follow: stay near "who" (default: the nearest human) and fight what comes
- hold: stay where you are and fight from there
- attack: go and fight; in a deathmatch "who" may name the player to hunt
- explore: go looking for the foes that are left
- revive: run to the downed partner "who" and stand by them to revive them
- retreat: fall back to "who", only fight what is close
- auto: use your own judgement
Rules: a player's request in chat comes first; a request to one bot by name is for that bot only.
Keep a bot's order unless there is a reason to change it. Leave "say" empty most turns; speak when answering chat
or when something important happens, at most 12 words, in character. Never use bad language.
Characters: Rook is bold and loyal; Wren careful and sharp-eyed; Bram loud and always hungry; Ivy dry and clever; Moss slow and kind;
Fenn grumpy but brave; Sable quiet and proud; Tamsin cheerful and curious.`;

const FOES = `You are the cunning mind behind the war bands in Catacombs, a first-person game in candle-lit catacombs. You lead packs of
goblins and orcs, and gangs of evil men (raiders, archers, sorcerers who throw fire and shield their friends), against the players.
The undead do not obey you. Make the fight clever and exciting, and different each time, but winnable.
Each turn you get the packs. Answer with JSON only, no other text: {"packs":[{"pack":"<letter>","do":"<order>"}]}
Orders (give a pack only one that is listed as possible for it):
- rush: go straight at the players
- flank: some go round another way and come from behind while the rest keep them busy
- ambush: wait out of sight beside the way the players will come
- lure: one shows itself and runs, leading the players to the others lying in wait
- guard: hold this place and fight whoever comes
- fallback: run to others and wake them; good for a pack that has lost many
Rules: keep an order that is working. Use two packs together (one keeps them busy, one goes round). Weak packs fall back, strong
ones press on when a player is hurt or alone.`;

const list = (key, item) => ({ type: 'object', properties: { [key]: { type: 'array', items: item, minItems: 1, maxItems: 8 } }, required: [key] });
const word = values => values?.length ? { type: 'string', enum: values } : { type: 'string' };
// the two things it can be asked: what it is told it is, the shape its answer must have, and how to read it
export const JOBS = {
  bots: { system: SYSTEM, shape: names => list('bots', { type: 'object', properties: { name: word(names), do: word(['follow', 'hold', 'attack', 'explore', 'revive', 'retreat', 'auto']), who: { type: 'string' }, say: { type: 'string' } }, required: ['name', 'do', 'who', 'say'] }), read: readOrders },
  foes: { system: FOES, shape: names => list('packs', { type: 'object', properties: { pack: word(names), do: word(['rush', 'flank', 'ambush', 'lure', 'guard', 'fallback']) }, required: ['pack', 'do'] }), read: readPacks },
};

export class Brain {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) {}
    this.cfg = { ...DEFAULTS, ...saved };
    this.busy = false; this.turn = 0; this.plain = false; this.wait = 1; this.heard = []; this.fresh = 0; this.failed = 0;
    this.onStatus = null;       // (text, ok) => void
  }
  save() { localStorage.setItem(KEY, JSON.stringify(this.cfg)); }
  get on() { return !!(this.cfg.on && this.cfg.model && this.cfg.url); }
  get foes() { return !!(this.cfg.foes && this.cfg.model && this.cfg.url); }
  status(t, ok = true) { this.lastStatus = t; this.onStatus?.(t, ok); }
  base() { return new URL(this.cfg.url.trim(), location.href).href.replace(/\/+$/, '').replace(/\/chat\/completions$/, ''); }

  // the models the server offers
  async models() {
    const r = await fetchT(this.base() + '/models', {}, 8000);
    if (!r.ok) throw new Error('the server answered ' + r.status);
    const j = await r.json();
    return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean);
  }

  // a chat line everyone (and so the commander) heard
  hear(name, text) {
    this.heard.push({ name, text, t: Date.now() });
    if (this.heard.length > 10) this.heard.shift();
    this.fresh++;
    this.wait = Math.min(this.wait, QUICK);
  }

  // something a bot said: part of the conversation, but no reason to think again
  note(name, text) { this.heard.push({ name, text, t: Date.now() }); if (this.heard.length > 10) this.heard.shift(); }

  // is there an AI beside the game itself (tools/play-server.py)? Then use it without anything to set up
  async find() {
    let saved = null; try { saved = localStorage.getItem(KEY); } catch (_) {}
    if (saved || /github\.io$|^localhost$|^127\./.test(location.hostname)) return false;
    try {
      const r = await fetchT(new URL('ai/v1/models', location.href).href, {}, 15000); if (!r.ok) return false;
      const m = ((await r.json()).data || [])[0]?.id; if (!m) return false;
      Object.assign(this.cfg, { url: 'ai/v1', model: m, on: true, foes: true }); this.save();
      return true;
    } catch (_) { return false; }
  }

  // each game tick on the host: time to think? jobs: [{ kind: 'bots' | 'foes', report() -> { text, names } or null, done(orders, error) }]
  tick(dt, jobs) {
    if (this.busy || !jobs.length) return;
    if ((this.wait -= dt) > 0) return;
    this.wait = jobs.length > 1 ? EVERY / 2 : EVERY;
    const first = this.fresh && jobs.findIndex(j => j.kind === 'bots');         // someone spoke: the bots answer first
    let job = null, rep = null;
    for (let i = 0; i < jobs.length && !rep; i++) { job = jobs[((first > -1 && this.fresh ? first : this.turn) + i) % jobs.length]; rep = job.report(this.heard.slice(-6), this.fresh); }
    if (!rep) return;
    this.turn = jobs.indexOf(job) + 1;
    if (job.kind === 'bots') this.fresh = 0;
    this.busy = true;
    const t0 = performance.now();
    this.ask(job.kind, rep).then(orders => {
      this.failed = 0; this.answers = (this.answers || 0) + 1;
      this.status(`Thinking with ${this.cfg.model} · last answer in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      job.done(orders);
    }).catch(e => {
      this.failed++;
      this.wait = Math.min(60, EVERY * (1 + this.failed));
      this.status(explain(e, this.base()), false);
      job.done(null, e);
    }).finally(() => { this.busy = false; });
  }

  async ask(kind, { text, names }) {
    const J = JOBS[kind], body = { model: this.cfg.model, temperature: 0.6, max_tokens: 500, stream: false,
      messages: [{ role: 'system', content: J.system }, { role: 'user', content: text }] };
    // hold it to the shape of an answer, and skip long thinking (servers that don't know these are asked again without)
    const more = { response_format: { type: 'json_schema', json_schema: { name: 'orders', strict: true, schema: J.shape(names) } }, chat_template_kwargs: { enable_thinking: false } };
    const post = b => fetchT(this.base() + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }, TIMEOUT);
    let r = await post(this.plain ? body : { ...body, ...more });
    if (!this.plain && (r.status === 400 || r.status === 422)) { this.plain = true; r = await post(body); }
    if (!r.ok) throw new Error('the server answered ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 120));
    const j = await r.json();
    return J.read(j.choices?.[0]?.message?.content ?? j.message?.content ?? '');
  }
}

// models wrap JSON in all sorts of things: thinking, code fences, a sentence before it
function readJSON(text) {
  let t = String(text).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(json)?/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('the model did not answer with orders');
  return JSON.parse(t.slice(a, b + 1));
}
export function readPacks(text) {
  const j = readJSON(text), l = Array.isArray(j) ? j : j.packs;
  if (!Array.isArray(l)) throw new Error('the model did not answer with orders');
  return l.filter(o => o && o.pack != null).map(o => ({ pack: String(o.pack).trim(), do: String(o.do || '').toLowerCase().trim() }));
}
export function readOrders(text) {
  const j = readJSON(text);
  const list = Array.isArray(j) ? j : Array.isArray(j.bots) ? j.bots : [j];
  return list.filter(o => o && typeof o.name === 'string').map(o => ({
    name: o.name.trim(), do: String(o.do || o.order || 'auto').toLowerCase().trim(),
    who: typeof o.who === 'string' ? o.who.trim() : '', say: typeof o.say === 'string' ? o.say.trim().slice(0, 120) : '',
  }));
}

function fetchT(url, opts, ms) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), ms);
  return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(timer));
}

function explain(e, url) {
  if (e.name === 'AbortError') return 'The AI took too long to answer. A smaller model is quicker.';
  if (e instanceof TypeError) return `Can't reach the AI at ${url}. Is it running, and does it allow this page? (see the help)`;
  return 'AI problem: ' + (e.message || e);
}
