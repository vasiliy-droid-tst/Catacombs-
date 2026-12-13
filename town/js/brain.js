// The bots' commander: an AI model running on the host's own computer (Ollama, LM Studio, llama.cpp's server or
// anything else that speaks the OpenAI chat API). Every few seconds, and straight after someone says something in
// chat, it is told what the bots can see and what was said, and answers with an order for each bot (and now and
// then a line for a bot to say). Nothing leaves the computer: the game talks only to the address given here.
const KEY = 'cata.ai';
const DEFAULTS = { url: 'http://localhost:11434/v1', model: '', on: false };
const EVERY = 6;          // seconds between looks at the battle when nobody speaks
const QUICK = 0.8;        // after a chat line, seconds before asking (so a burst of lines goes together)
const TIMEOUT = 45000;

const SYSTEM = `You command the computer-played adventurers ("bots") in Catacombs, a first-person game in candle-lit catacombs.
In co-op the players and bots fight the undead together (skeletons, zombies, goblins, brutes); in a deathmatch everyone fights everyone.
Each turn you get the situation and the chat. Answer with JSON only, no other text:
{"bots":[{"name":"<bot name>","do":"<order>","who":"<a player's name, or empty>","say":"<optional short line>"}]}
Orders:
- follow: stay near "who" (default: the nearest human) and fight what comes
- hold: stay where you are and fight from there
- attack: go and fight; in a deathmatch "who" may name the player to hunt
- explore: go looking for the undead that are left
- revive: run to the downed partner "who" and stand by them to revive them
- retreat: fall back to "who", only fight what is close
- auto: use your own judgement
Rules: a player's request in chat comes first; a request to one bot by name is for that bot only.
Keep a bot's order unless there is a reason to change it. Leave "say" empty most turns; speak when answering chat
or when something important happens, at most 12 words, in character as a brave, friendly adventurer. Never use bad language.`;

export class Brain {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) {}
    this.cfg = { ...DEFAULTS, ...saved };
    this.busy = false; this.wait = 1; this.heard = []; this.fresh = 0; this.failed = 0;
    this.onStatus = null;       // (text, ok) => void
  }
  save() { localStorage.setItem(KEY, JSON.stringify(this.cfg)); }
  get on() { return !!(this.cfg.on && this.cfg.model && this.cfg.url); }
  status(t, ok = true) { this.lastStatus = t; this.onStatus?.(t, ok); }
  base() { return this.cfg.url.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, ''); }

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

  // each game tick on the host: time to think? situation() builds the report; done(orders) gets the answer
  tick(dt, situation, done) {
    if (!this.on || this.busy) return;
    if ((this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const report = situation(this.heard.slice(-6), this.fresh);
    if (!report) return;
    this.fresh = 0;
    this.busy = true;
    const t0 = performance.now();
    this.ask(report).then(orders => {
      this.failed = 0;
      this.status(`Thinking with ${this.cfg.model} · last answer in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      done(orders);
    }).catch(e => {
      this.failed++;
      this.wait = Math.min(60, EVERY * (1 + this.failed));
      this.status(explain(e, this.base()), false);
      done(null, e);
    }).finally(() => { this.busy = false; });
  }

  async ask(report) {
    const r = await fetchT(this.base() + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.cfg.model, temperature: 0.6, max_tokens: 400, stream: false,
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: report }] }),
    }, TIMEOUT);
    if (!r.ok) throw new Error('the server answered ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 120));
    const j = await r.json();
    const text = j.choices?.[0]?.message?.content ?? j.message?.content ?? '';
    return readOrders(text);
  }
}

// models wrap JSON in all sorts of things: thinking, code fences, a sentence before it
export function readOrders(text) {
  let t = String(text).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(json)?/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('the model did not answer with orders');
  const j = JSON.parse(t.slice(a, b + 1));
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
