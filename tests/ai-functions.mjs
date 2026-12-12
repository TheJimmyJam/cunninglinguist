// Mocked tests for the AI endpoints (Paris v2, stage 5): netlify/lib/ai-guard.js,
// netlify/functions/converse.js, netlify/functions/translate.js.
// Every outside call is stubbed: globalThis.fetch answers Supabase /auth/v1/user
// and api.anthropic.com from hand-written fixtures and throws on anything else;
// the usage store is an in-memory fake (or a broken one for the fail-open path).
// Resend (usage notices) is stubbed too, and the guard's clock is a fake.
// Run: node tests/ai-functions.mjs   (no network, no paid calls)
import assert from 'node:assert/strict';

process.env.ANTHROPIC_API_KEY = 'test-anthropic-key-not-real';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.CL_RESEND_API_KEY;

const G = await import('../netlify/lib/ai-guard.js');
const converse = (await import('../netlify/functions/converse.js')).default;
const translate = (await import('../netlify/functions/translate.js')).default;

const ORIGIN = 'https://apps.cannoncodeconnect.com';
const GOOD_TOKEN = 'good.jwt.token-aaaaaaaaaaaaaaaaaaaa';
const BAD_TOKEN = 'bad.jwt.token-bbbbbbbbbbbbbbbbbbbbbb';
const USER = { id: '11111111-2222-3333-4444-555555555555', email: 'tester@example.test' };
const MARK = 'ZQXMARKER-croissant-' + Date.now(); // user text that must never reach a log

// ── fetch stub ───────────────────────────────────────────────
let calls = [];
let anthropicReply = null; // () => { status, body }
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  calls.push({ url, init, headers });
  if (url.endsWith('/auth/v1/user')) {
    assert.ok(!/service/i.test(headers.apikey || ''), 'auth check uses the anon key');
    if (headers.authorization === 'Bearer ' + GOOD_TOKEN) return new Response(JSON.stringify(USER), { status: 200 });
    return new Response(JSON.stringify({ msg: 'invalid JWT' }), { status: 401 });
  }
  if (url === 'https://api.anthropic.com/v1/messages') {
    const r = anthropicReply();
    return new Response(JSON.stringify(r.body), { status: r.status || 200 });
  }
  if (url === 'https://api.resend.com/emails') return resendReply(init);
  throw new Error('unexpected fetch ' + url);
};
let resendReply = null; // (init) => Response
const anthropicCalls = () => calls.filter(c => c.url.includes('anthropic.com'));
const notices = () => calls.filter(c => c.url.includes('resend.com')).map(c => JSON.parse(c.init.body));
const msg = (obj, extra) => ({ status: 200, body: { id: 'msg_test', model: extra?.model || 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }], usage: { input_tokens: 1200, output_tokens: 300 }, ...(extra || {}) } });

// ── usage stores ─────────────────────────────────────────────
// In-memory fake with @netlify/blobs ETag semantics: getWithMetadata returns
// { data, etag }; setJSON honours onlyIfMatch / onlyIfNew and returns
// { modified, etag }. Every call yields to the event loop so parallel callers interleave.
const tick = () => new Promise(r => setImmediate(r));
function memStore() {
  const m = new Map(); const tags = new Map(); let n = 0;
  const st = {
    m, writes: 0,
    async get(k, o) { await tick(); const v = m.get(k); return v == null ? null : (o && o.type === 'json' ? JSON.parse(v) : v); },
    async getWithMetadata(k, o) {
      await tick();
      const v = m.get(k);
      if (v == null) return null;
      if (!tags.has(k)) tags.set(k, 'e' + (++n));
      return { data: o && o.type === 'json' ? JSON.parse(v) : v, etag: tags.get(k), metadata: {} };
    },
    async setJSON(k, v, o = {}) {
      await tick();
      if (o.onlyIfNew && m.has(k)) return { modified: false };
      if (o.onlyIfMatch && (!m.has(k) || tags.get(k) !== o.onlyIfMatch)) return { modified: false };
      m.set(k, JSON.stringify(v)); tags.set(k, 'e' + (++n)); st.writes++;
      return { modified: true, etag: tags.get(k) };
    }
  };
  return st;
}
const brokenStore = {
  async get() { throw new Error('MissingBlobsEnvironmentError'); },
  async getWithMetadata() { throw new Error('MissingBlobsEnvironmentError'); },
  async setJSON() { throw new Error('nope'); }
};

// ── log spy ──────────────────────────────────────────────────
let logs = [];
const realLog = console.log, realErr = console.error, realWarn = console.warn;
function spyLogs() { logs = []; console.log = console.error = console.warn = (...a) => logs.push(a.map(String).join(' ')); }
function unspy() { console.log = realLog; console.error = realErr; console.warn = realWarn; }

function req(path, body, opts = {}) {
  const headers = { 'content-type': 'application/json' };
  if (opts.origin !== null) headers.origin = opts.origin || ORIGIN;
  if (opts.token !== null) headers.authorization = 'Bearer ' + (opts.token || GOOD_TOKEN);
  return new Request('https://cunninglinguist.netlify.app' + path, { method: opts.method || 'POST', headers, body: opts.method === 'GET' ? undefined : JSON.stringify(body) });
}
const TURN_BODY = { scene: 'cafe', variant: 0, mode: 'turn', turns: [{ who: 'npc', fr: 'Bonjour ! Qu\'est-ce que je vous sers ?' }, { who: 'you', fr: 'Bonjour, un café ' + MARK }] };
const TURN_OUT = { npc_line_fr: 'Très bien, un café. Autre chose ?', npc_line_en: 'Very good, a coffee. Anything else?', goal_progress: 'in_progress', correction: { said: 'un café', better_fr: 'Un café, s\'il vous plaît.', en: 'A coffee, please.', note_en: 'Add s\'il vous plaît.' } };
const DEBRIEF_OUT = { summary_en: 'You ordered and paid.', goal_done: true, corrections: [1, 2, 3, 4, 5, 6, 7].map(i => ({ said: 'x' + i, better_fr: 'Phrase ' + i, en: 'Sentence ' + i, note_en: '' })) };
const TRANS_OUT = { word: 'un croissant', meaning: 'a croissant', ipa: '/kʁwa.sɑ̃/', phonetic: 'krwah-SAHN', gender: 'm', literal: '', example: 'Un croissant, s\'il vous plaît.', exampleEn: 'A croissant, please.' };

let failures = 0, passes = 0;
// Fake clocks. BASE is mid-morning UTC so a test never crosses midnight.
// stepClock: every read moves on `step` ms (so back-to-back requests look like
// a person's pace). T / setT: a hand-moved clock.
const BASE = Date.parse('2026-12-12T09:00:00Z');
const stepClock = (step) => { let t = BASE - step; return () => (t += step); };
let T = BASE;
const handClock = () => { T = BASE; G.setClock(() => T); };
const todayKey = () => USER.id + ':' + G.dayKey(T);

async function check(name, fn) {
  calls = []; G.resetMemUsage(); G.setUsageStore(memStore());
  G.setClock(stepClock(3500));
  delete process.env.CL_RESEND_API_KEY;
  resendReply = () => new Response(JSON.stringify({ id: 'email_test' }), { status: 200 });
  anthropicReply = () => msg(TURN_OUT);
  spyLogs();
  try { await fn(); unspy(); passes++; console.log('ok   ' + name); }
  catch (e) { unspy(); failures++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); }
}

// ── guard ────────────────────────────────────────────────────
await check('no Authorization → 401, no Anthropic call', async () => {
  const r = await converse(req('/api/converse', TURN_BODY, { token: null }));
  assert.equal(r.status, 401);
  assert.equal(anthropicCalls().length, 0);
  assert.equal(calls.length, 0);
});
await check('invalid JWT → 401 (checked against Supabase), no Anthropic call', async () => {
  const r = await translate(req('/api/translate', { text: 'hello' }, { token: BAD_TOKEN }));
  assert.equal(r.status, 401);
  assert.equal(calls.filter(c => c.url.endsWith('/auth/v1/user')).length, 1);
  assert.equal(anthropicCalls().length, 0);
});
await check('auth check sends the bearer JWT + public anon key, no service role key anywhere', async () => {
  await converse(req('/api/converse', TURN_BODY));
  const a = calls.find(c => c.url.endsWith('/auth/v1/user'));
  assert.equal(a.headers.authorization, 'Bearer ' + GOOD_TOKEN);
  assert.match(a.headers.apikey, /^sb_publishable_/);
  assert.ok(!calls.some(c => c.url.includes('/admin/')), 'no admin API call');
});
await check('bad Origin → 403', async () => {
  const r = await converse(req('/api/converse', TURN_BODY, { origin: 'https://evil.example' }));
  assert.equal(r.status, 403);
  assert.equal(calls.length, 0);
});
await check('GET → 405', async () => {
  const r = await translate(req('/api/translate', null, { method: 'GET' }));
  assert.equal(r.status, 405);
});
await check('Supabase auth down → 503 (auth never fails open)', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => { if (String(u).endsWith('/auth/v1/user')) throw new Error('ECONNRESET'); return real(u); };
  try {
    const r = await converse(req('/api/converse', TURN_BODY));
    assert.equal(r.status, 503);
  } finally { globalThis.fetch = real; }
});

// ── daily cap (Netlify Blobs) ────────────────────────────────
await check('caps are 60 converse / 100 translate', async () => {
  assert.equal(G.CAPS.converse, 60);
  assert.equal(G.CAPS.translate, 100);
});
await check('counter key is <userId>:<YYYY-MM-DD> and increments only that kind', async () => {
  const st = memStore(); G.setUsageStore(st);
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 200);
  const key = USER.id + ':' + G.dayKey(BASE);
  const d = JSON.parse(st.m.get(key));
  assert.equal(d.converse, 1);
  assert.equal(d.translate, 0);
  assert.equal((await r.json()).left, 59);
});
await check('converse at cap (60) → 429, no Anthropic call', async () => {
  const st = memStore(); G.setUsageStore(st);
  st.m.set(USER.id + ':' + G.dayKey(), JSON.stringify({ converse: 60, translate: 3 }));
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 429);
  assert.equal((await r.json()).code, 'cap');
  assert.equal(anthropicCalls().length, 0);
});
await check('translate at cap (100) → 429; converse still allowed', async () => {
  const st = memStore(); G.setUsageStore(st);
  st.m.set(USER.id + ':' + G.dayKey(), JSON.stringify({ converse: 5, translate: 100 }));
  assert.equal((await translate(req('/api/translate', { text: 'croissant' }))).status, 429);
  assert.equal(anthropicCalls().length, 0);
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
});
await check("yesterday's count doesn't carry over", async () => {
  const st = memStore(); G.setUsageStore(st);
  const yesterday = G.dayKey(BASE - 86400000);
  st.m.set(USER.id + ':' + yesterday, JSON.stringify({ converse: 60, translate: 100 }));
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
});
await check('Blobs unavailable → call allowed, logged, capped in memory', async () => {
  G.setUsageStore(brokenStore);
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 200);
  assert.ok(logs.some(l => l.includes('quota_store') && l.includes('unavailable')), 'logged');
  // the in-memory fallback still enforces the cap
  for (let i = 1; i < 60; i++) {
    const q = await G.takeQuota(USER, 'converse', process.env);
    assert.ok(!q.res, 'call ' + (i + 1) + ' allowed');
  }
  const over = await G.takeQuota(USER, 'converse', process.env);
  assert.equal(over.res.status, 429);
});
await check('real @netlify/blobs with no Netlify context → allowed and logged', async () => {
  G.setUsageStore(null);
  delete process.env.NETLIFY_BLOBS_CONTEXT;
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 200);
  assert.ok(logs.some(l => l.includes('quota_store')));
  assert.ok(!calls.some(c => !c.url.endsWith('/auth/v1/user') && !c.url.includes('anthropic.com')), 'no other network call');
});
await check('Blobs write failure → allowed and logged', async () => {
  const st = memStore(); st.setJSON = async () => { throw new Error('write failed'); };
  G.setUsageStore(st);
  const q = await G.takeQuota(USER, 'translate', process.env);
  assert.ok(!q.res);
  assert.ok(logs.some(l => l.includes('"op":"write"')));
});

await check('70 parallel converse quota takes from one user → exactly 60 pass', async () => {
  const st = memStore(); G.setUsageStore(st);
  const rs = await Promise.all(Array.from({ length: 70 }, () => G.takeQuota(USER, 'converse', process.env)));
  assert.equal(rs.filter(r => !r.res).length, 60);
  assert.equal(rs.filter(r => r.res && r.res.status === 429).length, 10);
  assert.equal(JSON.parse(st.m.get(USER.id + ':' + G.dayKey())).converse, 60);
});
await check('70 parallel converse requests (full endpoint) → exactly 60 reach Anthropic', async () => {
  const st = memStore(); G.setUsageStore(st);
  const rs = await Promise.all(Array.from({ length: 70 }, () => converse(req('/api/converse', TURN_BODY))));
  assert.equal(rs.filter(r => r.status === 200).length, 60);
  assert.equal(rs.filter(r => r.status === 429).length, 10);
  assert.equal(anthropicCalls().length, 60);
});
await check('Blobs read ok, write fails → 70 parallel still cap at 60 (memory floor)', async () => {
  const st = memStore(); st.setJSON = async () => { await tick(); throw new Error('write failed'); };
  G.setUsageStore(st);
  const rs = await Promise.all(Array.from({ length: 70 }, () => G.takeQuota(USER, 'converse', process.env)));
  assert.equal(rs.filter(r => !r.res).length, 60);
});
await check('Blobs count below memory count → memory wins (max of both)', async () => {
  const st = memStore(); G.setUsageStore(st);
  for (let i = 0; i < 60; i++) assert.ok(!(await G.takeQuota(USER, 'converse', process.env)).res);
  st.m.set(USER.id + ':' + G.dayKey(), JSON.stringify({ converse: 2, translate: 0 })); // store lost writes
  assert.equal((await G.takeQuota(USER, 'converse', process.env)).res.status, 429);
});
await check('lost race (foreign write between read and write) → retried, no count lost', async () => {
  const st = memStore(); G.setUsageStore(st);
  const key = USER.id + ':' + G.dayKey();
  st.m.set(key, JSON.stringify({ converse: 10, translate: 0 }));
  const realGet = st.getWithMetadata; let raced = 0;
  st.getWithMetadata = async (k, o) => {
    const r = await realGet(k, o);
    if (raced++ < 2) await st.setJSON(k, { converse: r.data.converse + 1, translate: 0 }); // another instance
    return r;
  };
  const q = await G.takeQuota(USER, 'converse', process.env);
  assert.ok(!q.res);
  assert.equal(JSON.parse(st.m.get(key)).converse, 13);
});
await check('race never settles → 429 cap_contention after 5 tries', async () => {
  const st = memStore(); G.setUsageStore(st);
  let tries = 0;
  st.setJSON = async () => { tries++; await tick(); return { modified: false }; };
  const q = await G.takeQuota(USER, 'converse', process.env);
  assert.equal(q.res.status, 429);
  assert.equal((await q.res.json()).code, 'cap_contention');
  assert.equal(tries, 5);
});
await check('body over 32 KB → 413 before parsing (converse and translate)', async () => {
  const big = { text: 'x'.repeat(40000), scene: 'cafe', turns: [] };
  const sized = (path) => { const r = req(path, big); const h = new Headers(r.headers); h.set('content-length', String(JSON.stringify(big).length)); return new Request(r.url, { method: 'POST', headers: h, body: JSON.stringify(big) }); };
  assert.equal((await converse(sized('/api/converse'))).status, 413);
  assert.equal((await translate(sized('/api/translate'))).status, 413);
  assert.equal(anthropicCalls().length, 0);
});

// ── converse ─────────────────────────────────────────────────
await check('converse turn: request shape (Sonnet 5.5, adaptive, effort low, json_schema, fallbacks)', async () => {
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 200);
  const [c] = anthropicCalls();
  const b = JSON.parse(c.init.body);
  assert.equal(b.model, 'claude-sonnet-5-5');
  assert.deepEqual(b.thinking, { type: 'adaptive' });
  assert.equal(b.output_config.effort, 'low');
  assert.equal(b.output_config.format.type, 'json_schema');
  assert.equal(b.fallbacks, 'default');
  assert.equal(c.headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(c.headers['x-api-key'], process.env.ANTHROPIC_API_KEY);
  assert.ok(!('temperature' in b));
  assert.match(b.system, /Café|café/);
});
await check('converse turn: structured output parsed', async () => {
  const d = await (await converse(req('/api/converse', TURN_BODY))).json();
  assert.equal(d.npc_line_fr, TURN_OUT.npc_line_fr);
  assert.equal(d.npc_line_en, TURN_OUT.npc_line_en);
  assert.equal(d.goal_progress, 'in_progress');
  assert.equal(d.correction.better_fr, TURN_OUT.correction.better_fr);
  assert.ok(d.usd > 0 && d.usd < 0.05, 'usd ' + d.usd);
});
await check('converse turn: odd goal_progress → in_progress, empty correction → null', async () => {
  anthropicReply = () => msg({ ...TURN_OUT, goal_progress: 'weird', correction: { said: '', better_fr: '', en: '', note_en: '' } });
  const d = await (await converse(req('/api/converse', TURN_BODY))).json();
  assert.equal(d.goal_progress, 'in_progress');
  assert.equal(d.correction, null);
});
await check('converse debrief: parsed, corrections capped at 5', async () => {
  anthropicReply = () => msg(DEBRIEF_OUT);
  const d = await (await converse(req('/api/converse', { ...TURN_BODY, mode: 'debrief' }))).json();
  assert.equal(d.goal_done, true);
  assert.equal(d.summary_en, DEBRIEF_OUT.summary_en);
  assert.equal(d.corrections.length, 5);
  const b = JSON.parse(anthropicCalls()[0].init.body);
  assert.ok(b.output_config.format.schema.properties.corrections, 'debrief schema');
});
await check('converse: unknown scene → 400, no Anthropic call, no quota taken', async () => {
  const st = memStore(); G.setUsageStore(st);
  const r = await converse(req('/api/converse', { ...TURN_BODY, scene: 'casino' }));
  assert.equal(r.status, 400);
  assert.equal(anthropicCalls().length, 0);
  assert.equal(st.m.size, 0);
});
await check('converse: refusal → 502 without echoing model output', async () => {
  anthropicReply = () => msg('I cannot help with that SECRETOUT', { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'general_harms' } });
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 502);
  const t = await r.text();
  assert.ok(!t.includes('SECRETOUT'));
  assert.match(t, /refusal/);
});
await check('converse: max_tokens → 502; bad JSON → 502; upstream 529 → 503', async () => {
  anthropicReply = () => msg('{"npc_line_fr": "Bon', { stop_reason: 'max_tokens' });
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 502);
  anthropicReply = () => msg('not json at all');
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 502);
  anthropicReply = () => ({ status: 529, body: { type: 'error', error: { type: 'overloaded_error' } } });
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 503);
});
await check('converse: the transcript is fenced and clipped', async () => {
  const long = 'a'.repeat(1000);
  await converse(req('/api/converse', { ...TURN_BODY, turns: [...TURN_BODY.turns.slice(0, 1), { who: 'you', fr: long }] }));
  const b = JSON.parse(anthropicCalls()[0].init.body);
  const content = b.messages[0].content;
  assert.match(content, /<transcript>/);
  assert.ok(!content.includes('a'.repeat(201)), 'clipped to 200');
});

// ── translate ────────────────────────────────────────────────
await check('translate: Haiku 5.5, adaptive, effort low, json_schema, no fallbacks', async () => {
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  const r = await translate(req('/api/translate', { text: 'croissant ' + MARK, lang: 'fr', sourceLang: 'en' }));
  assert.equal(r.status, 200);
  const [c] = anthropicCalls();
  const b = JSON.parse(c.init.body);
  assert.equal(b.model, 'claude-haiku-5-5');
  assert.deepEqual(b.thinking, { type: 'adaptive' });
  assert.equal(b.output_config.effort, 'low');
  assert.equal(b.output_config.format.type, 'json_schema');
  assert.ok(!('fallbacks' in b));
  assert.ok(!c.headers['anthropic-beta']);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(b.system, /Paris.*vous.*tu/);
  assert.match(b.system, /idioms by intent/);
});
await check('translate: structured output parsed; heard direction passed through', async () => {
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  const d = await (await translate(req('/api/translate', { text: 'un croissant', dir: 'heard' }))).json();
  assert.equal(d.word, 'un croissant');
  assert.equal(d.meaning, 'a croissant');
  assert.equal(d.gender, 'm');
  assert.equal(d.dir, 'heard');
  assert.equal(d.left, 99);
  const b = JSON.parse(anthropicCalls()[0].init.body);
  assert.match(b.system, /French/);
  assert.match(b.system, /original wording and register/);
  assert.doesNotMatch(b.system, /Prefer vous/);
});
await check('translate: every shipped course routes the correct languages in both directions', async () => {
  const { readdirSync } = await import('node:fs');
  const pairs = readdirSync(new URL('../js/', import.meta.url))
    .flatMap(f => f.match(/^course-([a-z]{2}-[a-z]{2})\.js$/)?.slice(1) || []);
  const names = {
    ar:'Arabic', de:'German', el:'Greek', en:'English', es:'Spanish', fr:'French', hi:'Hindi', id:'Indonesian',
    it:'Italian', ja:'Japanese', ko:'Korean', nl:'Dutch', pl:'Polish', pt:'Portuguese (Brazilian)', ru:'Russian',
    sq:'Albanian', sw:'Swahili', th:'Thai', tr:'Turkish', vi:'Vietnamese', zh:'Chinese (Mandarin)'
  };
  assert.ok(pairs.length > 0);
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  for (const pair of pairs) {
    const [sourceLang, lang] = pair.split('-');
    for (const dir of ['to', 'heard']) {
      calls = []; G.resetMemUsage(); G.setUsageStore(memStore());
      const r = await translate(req('/api/translate', { text: 'test', sourceLang, lang, dir }));
      assert.equal(r.status, 200, pair);
      assert.equal((await r.json()).dir, dir);
      const { system } = JSON.parse(anthropicCalls().at(-1).init.body);
      assert.ok(system.includes(dir === 'heard' ? 'heard ' + names[lang] : 'from ' + names[sourceLang] + ' to everyday spoken ' + names[lang]), pair);
      assert.ok(system.includes('natural ' + names[sourceLang] + ' translation'), pair);
      assert.ok(system.includes('speakable ' + names[lang] + ' rendering'), pair);
      if (lang === 'zh') assert.match(system, /Pinyin with tone marks/);
      if (lang === 'ja') assert.match(system, /Hepburn romaji/);
    }
  }
});
await check('translate: heard Thai gives a Polish meaning and keeps the Thai phrase for speech', async () => {
  const out = { word: 'ขอบคุณ', meaning: 'Dziękuję', ipa: '', phonetic: '', gender: '', literal: '', example: '', exampleEn: '' };
  anthropicReply = () => msg({ ...out, gender: 'f' }, { model: 'claude-haiku-5-5' });
  const r = await translate(req('/api/translate', { text: out.word, dir: 'heard', lang: 'th', sourceLang: 'pl' }));
  assert.deepEqual(await r.json(), { ...out, dir: 'heard', left: 99 });
  const { system } = JSON.parse(anthropicCalls()[0].init.body);
  assert.match(system, /heard Thai.*natural Polish/);
  assert.match(system, /Polish note/);
});
await check('translate: bad pairs, bad direction and overlong input use no quota or model call', async () => {
  const st = memStore(); G.setUsageStore(st);
  for (const fields of [{ lang: 'xx' }, { sourceLang: 'constructor' }, { lang: 'en' }, { dir: 'back' },
    { text: 'x'.repeat(201) }, { text: ['test'] }]) {
    const r = await translate(req('/api/translate', { text: 'test', ...fields }));
    assert.equal(r.status, 400);
  }
  assert.equal(anthropicCalls().length, 0);
  assert.equal(st.m.size, 0);
});
await check('translate: full-length results stay intact and partial example pairs are suppressed', async () => {
  const out = { ...TRANS_OUT, word: 'une phrase '.repeat(25) + 'fin.', meaning: 'a phrase '.repeat(25) + 'end.',
    ipa: '/' + 'yn fʁaz '.repeat(25) + 'fɛ̃/', phonetic: 'ewn frahz '.repeat(25) + 'fehn', exampleEn: '' };
  anthropicReply = () => msg(out, { model: 'claude-haiku-5-5' });
  const r = await translate(req('/api/translate', { text: 'x'.repeat(200) }));
  assert.deepEqual(await r.json(), { ...out, example: '', dir: 'to', left: 99 });
});
await check('translate: missing meaning cannot produce a blank or reversed card', async () => {
  anthropicReply = () => msg({ ...TRANS_OUT, meaning: ' ' }, { model: 'claude-haiku-5-5' });
  const r = await translate(req('/api/translate', { text: 'bonjour', dir: 'heard' }));
  assert.equal(r.status, 502);
  assert.equal((await r.json()).code, 'empty');
});
await check('translate: empty word → 502; missing text → 400', async () => {
  anthropicReply = () => msg({ ...TRANS_OUT, word: '' }, { model: 'claude-haiku-5-5' });
  assert.equal((await translate(req('/api/translate', { text: 'x' }))).status, 502);
  assert.equal((await translate(req('/api/translate', { text: '' }))).status, 400);
});

// ── logs ─────────────────────────────────────────────────────
await check('logs: one [cll-ai] cost line with usd; never the user text or the full user id', async () => {
  anthropicReply = () => msg(TURN_OUT);
  await converse(req('/api/converse', TURN_BODY));
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  await translate(req('/api/translate', { text: 'croissant ' + MARK }));
  anthropicReply = () => msg('x', { stop_reason: 'refusal' });
  await converse(req('/api/converse', TURN_BODY));
  G.setUsageStore(brokenStore);
  anthropicReply = () => msg(TURN_OUT);
  await converse(req('/api/converse', TURN_BODY));
  const cost = logs.filter(l => l.startsWith('[cll-ai] ') && l.includes('"usd"'));
  assert.ok(cost.length >= 3, 'cost lines ' + cost.length);
  for (const l of logs) {
    assert.ok(!l.includes(MARK), 'user text leaked: ' + l.slice(0, 80));
    assert.ok(!l.includes(USER.id), 'full user id logged');
    assert.ok(!l.includes(USER.email), 'email logged');
    assert.ok(!l.includes(GOOD_TOKEN), 'token logged');
  }
  const one = JSON.parse(cost[0].slice('[cll-ai] '.length));
  assert.equal(one.user, USER.id.slice(0, 8));
  assert.ok(one.usd > 0);
});
await check('no reference to the service role key or app_metadata in the functions', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['netlify/lib/ai-guard.js', 'netlify/functions/converse.js', 'netlify/functions/translate.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!/SERVICE_ROLE|service_role|app_metadata|admin\/users/.test(src), f);
  }
});

// ── spend, notices, rapid calls, suspension ─────────────────
const KEY_ON = () => { process.env.CL_RESEND_API_KEY = 're_test_not_real'; };
const dayRec = (st, k) => JSON.parse(st.m.get(k || todayKey()) || 'null');
const seed = (st, v, k) => st.m.set(k || todayKey(), JSON.stringify(v));
const BIG = { usage: { input_tokens: 0, output_tokens: 26000 } }; // $0.26 on Sonnet 5.5

await check('thresholds exported next to CAPS', async () => {
  assert.equal(G.HALF_SHARE, 0.5);
  assert.equal(G.HALF_USD, 0.5);
  assert.deepEqual(G.RAPID, { shortMs: 10000, shortMax: 8, longMs: 60000, longMax: 20, keep: 60 });
  assert.equal(G.STRIKES_TO_SUSPEND, 5);
  assert.equal(G.NOTICE_TIMEOUT_MS, 3000);
});
await check('spend accumulates across calls and endpoints (list price)', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  for (let i = 0; i < 3; i++) { T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200); }
  const c1 = G.costUsd('claude-sonnet-5-5', { input_tokens: 1200, output_tokens: 300 });
  assert.ok(Math.abs(dayRec(st).usd - 3 * c1) < 1e-9, 'usd ' + dayRec(st).usd);
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  T += 5000; assert.equal((await translate(req('/api/translate', { text: 'croissant' }))).status, 200);
  const c2 = G.costUsd('claude-haiku-5-5', { input_tokens: 1200, output_tokens: 300 });
  assert.ok(Math.abs(dayRec(st).usd - (3 * c1 + c2)) < 1e-9);
  // an AI error that still billed tokens counts too
  anthropicReply = () => msg('x', { stop_reason: 'refusal' });
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 502);
  assert.ok(Math.abs(dayRec(st).usd - (4 * c1 + c2)) < 1e-9);
});
await check('half notice at 30 converse: once, not twice in a day, again the next day', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 28, translate: 0 });
  T += 5000; await converse(req('/api/converse', TURN_BODY));
  assert.equal(notices().length, 0, 'no notice at 29');
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(notices().length, 1, 'notice at 30');
  const n = notices()[0];
  assert.equal(n.subject, "Cunning Linguist usage: " + USER.email + " at half today's limit");
  assert.equal(n.from, 'Cunning Linguist <noreply@cannoncodeconnect.com>');
  assert.deepEqual(n.to, ['jimmy@cannoncodeconnect.com']);
  assert.match(n.html, /Converse today: 30 \/ 60/);
  assert.match(n.html, /Translate today: 0 \/ 100/);
  assert.match(n.html, /Estimated spend today: \$\d+\.\d\d/);
  for (let i = 0; i < 3; i++) { T += 5000; await converse(req('/api/converse', TURN_BODY)); }
  assert.equal(notices().length, 1, 'never twice in a day');
  // next UTC day
  T = BASE + 86400000; seed(st, { converse: 29, translate: 0 });
  await converse(req('/api/converse', TURN_BODY));
  assert.equal(notices().length, 2, 'again the next day');
});
await check('half notice at 50 translate', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  anthropicReply = () => msg(TRANS_OUT, { model: 'claude-haiku-5-5' });
  seed(st, { converse: 0, translate: 48 });
  T += 5000; await translate(req('/api/translate', { text: 'croissant' }));
  assert.equal(notices().length, 0);
  T += 5000; await translate(req('/api/translate', { text: 'croissant' }));
  assert.equal(notices().length, 1);
  assert.match(notices()[0].html, /Translate today: 50 \/ 100/);
});
await check('half notice at $0.50 of spend (before any count threshold), once', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  anthropicReply = () => msg(TURN_OUT, BIG);
  T += 5000; await converse(req('/api/converse', TURN_BODY));
  assert.equal(notices().length, 0, '$0.26');
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(notices().length, 1, '$0.52');
  assert.match(notices()[0].subject, /at half today's limit/);
  assert.match(notices()[0].html, /Estimated spend today: \$0\.52/);
  assert.match(notices()[0].html, /Converse today: 2 \/ 60/);
  T += 5000; await converse(req('/api/converse', TURN_BODY));
  assert.equal(notices().length, 1);
  assert.equal(dayRec(st).sent.half, true);
});
await check('cap notice fires once when the cap is hit', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 59, translate: 0, sent: { half: true } });
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(notices().length, 1);
  assert.equal(notices()[0].subject, "Cunning Linguist usage: " + USER.email + " hit today's limit");
  assert.match(notices()[0].html, /Converse today: 60 \/ 60/);
  for (let i = 0; i < 3; i++) { T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 429); }
  assert.equal(notices().length, 1);
});
await check('9th attempt inside 10 s → 429 slow_down, one strike, no quota, no Anthropic call', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  for (let i = 0; i < 8; i++) { T += 1000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200, 'call ' + (i + 1)); }
  T += 1000;
  const r = await translate(req('/api/translate', { text: 'croissant' })); // both endpoints count together
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: 'Slow down a moment', code: 'slow_down' });
  const d = dayRec(st);
  assert.equal(d.strikes, 1);
  assert.equal(d.converse, 8);
  assert.equal(d.translate, 0);
  assert.equal(anthropicCalls().length, 8);
  assert.equal(d.ts.length, 9, 'refused attempts are kept too');
});
await check('21st attempt inside 60 s → 429 slow_down, one strike, no quota', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  for (let i = 0; i < 20; i++) { T += 2900; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200, 'call ' + (i + 1)); }
  T += 2900;
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 429);
  assert.equal((await r.json()).code, 'slow_down');
  assert.equal(dayRec(st).strikes, 1);
  assert.equal(dayRec(st).converse, 20);
  assert.equal(anthropicCalls().length, 20);
});
await check('5 strikes → ban written, one suspended notice, then 403 suspended', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  const codes = [];
  for (let i = 0; i < 13; i++) { T += 100; const r = await converse(req('/api/converse', TURN_BODY)); codes.push(r.status + ':' + ((await r.json()).code || '')); }
  assert.deepEqual(codes.slice(8), ['429:slow_down', '429:slow_down', '429:slow_down', '429:slow_down', '403:suspended']);
  const ban = JSON.parse(st.m.get('ban:' + USER.id));
  assert.equal(ban.reason, 'rapid_calls');
  assert.equal(ban.email, USER.email);
  assert.equal(ban.strikes, 5);
  assert.ok(!Number.isNaN(Date.parse(ban.at)));
  const sus = notices().filter(n => /suspended/.test(n.subject));
  assert.equal(sus.length, 1);
  assert.equal(sus[0].subject, 'Cunning Linguist suspended: ' + USER.email);
  assert.ok(sus[0].html.includes('Say &quot;unsuspend') || sus[0].html.includes('Say "unsuspend ' + USER.email + ' on Cunning Linguist" to lift it.'));
  T += 60000;
  const r = await converse(req('/api/converse', TURN_BODY));
  assert.equal(r.status, 403);
  assert.equal(notices().filter(n => /suspended/.test(n.subject)).length, 1, 'no second notice');
  assert.equal(anthropicCalls().length, 8);
});
await check('banned account → 403 suspended on both endpoints, no Anthropic call, no quota', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  st.m.set('ban:' + USER.id, JSON.stringify({ at: '2026-12-01T00:00:00Z', reason: 'manual', email: USER.email, strikes: 0 }));
  for (const r of [await converse(req('/api/converse', TURN_BODY)), await translate(req('/api/translate', { text: 'x' }))]) {
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { error: 'Account paused', code: 'suspended' });
  }
  assert.equal(anthropicCalls().length, 0);
  assert.equal(st.m.get(todayKey()), undefined, 'no day record written');
});
await check('lifted ban (key deleted) → allowed again in the same instance', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  st.m.set('ban:' + USER.id, JSON.stringify({ reason: 'manual' }));
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 403);
  st.m.delete('ban:' + USER.id);
  T += 5000;
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
});
await check('ban read fails → allowed, one log line; a ban held in memory still applies', async () => {
  const st = memStore(); st.get = async () => { throw new Error('blobs down'); };
  G.setUsageStore(st); handClock();
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(logs.filter(l => l.includes('"ban_store":"unavailable"')).length, 1);
  // drive this instance to a suspension while the ban read keeps failing
  for (let i = 0; i < 12; i++) { T += 100; await converse(req('/api/converse', TURN_BODY)); }
  T += 60000;
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 403, 'memory floor');
});
await check('a second instance that can\'t read the ban does not send the suspended notice again', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  for (let i = 0; i < 13; i++) { T += 100; await converse(req('/api/converse', TURN_BODY)); }
  assert.equal(notices().filter(n => /suspended/.test(n.subject)).length, 1);
  G.resetMemUsage(); // a fresh instance
  st.get = async () => { throw new Error('blobs down'); };
  for (let i = 0; i < 3; i++) { T += 100; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 403); }
  assert.equal(notices().filter(n => /suspended/.test(n.subject)).length, 1);
  assert.equal(anthropicCalls().length, 8);
});
await check('Blobs down entirely → rapid calls still refused from memory', async () => {
  G.setUsageStore(brokenStore); handClock();
  for (let i = 0; i < 8; i++) { T += 500; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200); }
  T += 500;
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 429);
});
await check('parallel: 70 takes at a human pace cap at 60 with one half and one cap notice', async () => {
  const st = memStore(); G.setUsageStore(st); KEY_ON(); // step clock: 3.5 s per read
  const rs = await Promise.all(Array.from({ length: 70 }, () => G.takeQuota(USER, 'converse', process.env)));
  assert.equal(rs.filter(r => !r.res).length, 60);
  assert.equal(notices().filter(n => /at half/.test(n.subject)).length, 1);
  assert.equal(notices().filter(n => /hit today/.test(n.subject)).length, 1);
});
await check('another instance sends the notice first (lost race) → this one does not send it again', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 29, translate: 0 });
  const realGet = st.getWithMetadata; let raced = 0;
  st.getWithMetadata = async (k, o) => {
    const r = await realGet(k, o);
    if (k === todayKey() && raced++ === 0) await st.setJSON(k, { ...r.data, converse: 30, sent: { half: true } }); // other instance won
    return r;
  };
  T += 5000;
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(notices().length, 0);
  assert.equal(dayRec(st).converse, 31);
});
await check('parallel spend writes: none lost, one half notice', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  const u = { input_tokens: 0, output_tokens: 6000 }; // $0.06 each
  await Promise.all(Array.from({ length: 10 }, () => G.recordSpend(USER, 'claude-sonnet-5-5', u, process.env)));
  assert.ok(Math.abs(dayRec(st).usd - 0.6) < 1e-9, 'usd ' + dayRec(st).usd);
  assert.equal(notices().length, 1);
});
await check('a person at one call every 3 s for 2 minutes is never refused', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  anthropicReply = () => msg(TURN_OUT);
  for (let i = 0; i < 40; i++) {
    T = BASE + i * 3000;
    const r = i % 2 ? await translate(req('/api/translate', { text: 'pain' })) : await converse(req('/api/converse', TURN_BODY));
    assert.notEqual(r.status, 429, 'call ' + (i + 1) + ' refused');
    assert.notEqual(r.status, 403);
  }
  assert.equal(dayRec(st).strikes, 0);
});
await check('missing CL_RESEND_API_KEY → no email, nothing breaks', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  seed(st, { converse: 59, translate: 0 });
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(notices().length, 0);
  assert.equal(dayRec(st).sent.cap, true);
});
await check('Resend failing (500 or throw) → request still 200, one log line, no user text', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 29, translate: 0 });
  resendReply = () => new Response('{"message":"bad"}', { status: 500 });
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  seed(st, { converse: 59, translate: 0, sent: { half: true } });
  resendReply = () => { throw new Error('ECONNRESET'); };
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.equal(logs.filter(l => l.includes('send_failed')).length, 2);
  assert.ok(!logs.some(l => l.includes(MARK) || l.includes(USER.email)));
});
await check('Resend hanging → response within the 3 s notice timeout', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 29, translate: 0 });
  resendReply = (init) => new Promise((_, rej) => init.signal && init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
  const t0 = Date.now();
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  const ms = Date.now() - t0;
  assert.ok(ms < 3600, 'took ' + ms + ' ms');
});
await check('with a Netlify context the notice goes to waitUntil and does not hold the response', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  seed(st, { converse: 29, translate: 0 });
  resendReply = (init) => new Promise((_, rej) => init.signal && init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
  const waited = [];
  const ctx = { waitUntil: (p) => waited.push(p) };
  const t0 = Date.now();
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY), ctx)).status, 200);
  assert.ok(Date.now() - t0 < 1000, 'held the response');
  assert.ok(waited.length >= 1);
  await Promise.all(waited); // the hung send is aborted at 3 s and swallowed
  assert.equal(dayRec(st).sent.half, true);
});
await check('spend write failing → request still 200', async () => {
  const st = memStore(); G.setUsageStore(st); handClock();
  const realSet = st.setJSON; let n = 0;
  st.setJSON = async (k, v, o) => { if (n++ >= 1) throw new Error('write failed'); return realSet(k, v, o); };
  T += 5000; assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
  assert.ok(logs.some(l => l.includes('"spend_store":"unavailable"')));
});
await check('notice body: escaped email, short user id, counts and spend, never user text', async () => {
  const m = G.noticeMail('suspended', { id: USER.id, email: 'a<b>"x"@example.test' }, { converse: 3, translate: 4, usd: 0.123, strikes: 5 });
  assert.equal(m.subject, 'Cunning Linguist suspended: a<b>"x"@example.test');
  assert.ok(m.html.includes('a&lt;b&gt;&quot;x&quot;@example.test'));
  assert.ok(!m.html.includes('<b>'));
  assert.ok(m.html.includes(USER.id.slice(0, 8)) && !m.html.includes(USER.id));
  assert.match(m.html, /Converse today: 3 \/ 60/);
  assert.match(m.html, /Translate today: 4 \/ 100/);
  assert.match(m.html, /Estimated spend today: \$0\.12/);
  assert.ok(m.html.includes('Say "unsuspend a&lt;b&gt;&quot;x&quot;@example.test on Cunning Linguist" to lift it.'));
});
await check('no email body ever carries what the user typed', async () => {
  const st = memStore(); G.setUsageStore(st); handClock(); KEY_ON();
  for (let i = 0; i < 13; i++) { T += 100; await converse(req('/api/converse', TURN_BODY)); }
  assert.ok(notices().length >= 1);
  for (const n of notices()) assert.ok(!JSON.stringify(n).includes(MARK));
});

// ── scripts/cl-suspend.mjs ───────────────────────────────────
await check('cl-suspend: set, list, lift (by email and by id) against a mock store', async () => {
  const { run } = await import('../scripts/cl-suspend.mjs');
  const st = memStore();
  st.list = async ({ prefix }) => ({ blobs: [...st.m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) });
  st.delete = async (k) => { st.m.delete(k); };
  const out = []; const p = (l) => out.push(l);
  const OTHER = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  assert.equal(await run(['set', USER.id, USER.email], st, p, BASE), 0);
  assert.equal(JSON.parse(st.m.get('ban:' + USER.id)).reason, 'manual');
  assert.equal(await run(['set', OTHER], st, p, BASE), 0);
  out.length = 0;
  assert.equal(await run(['list'], st, p, BASE), 0);
  assert.equal(out.length, 2);
  assert.ok(out.some(l => l.includes(USER.email) && l.includes(USER.id) && l.includes('manual') && l.includes('2026-12-12')));
  seed(st, { converse: 3, translate: 0, strikes: 5, sent: { suspended: true } }, USER.id + ':' + G.dayKey(BASE));
  assert.equal(await run(['lift', USER.email.toUpperCase()], st, p, BASE), 0);
  assert.equal(st.m.has('ban:' + USER.id), false);
  assert.equal(dayRec(st, USER.id + ':' + G.dayKey(BASE)).strikes, 0, "today's strikes reset");
  assert.equal(await run(['lift', OTHER], st, p, BASE), 0);
  out.length = 0;
  await run(['list'], st, p, BASE);
  assert.deepEqual(out, ['No suspended accounts.']);
  assert.equal(await run(['lift', 'nobody@example.test'], st, p, BASE), 1);
  assert.equal(await run(['set', 'not a uuid!'], st, p, BASE), 2);
  assert.equal(await run([], st, p, BASE), 2);
  // a lifted account gets through the endpoint again
  G.setUsageStore(st); handClock();
  assert.equal((await converse(req('/api/converse', TURN_BODY))).status, 200);
});

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
