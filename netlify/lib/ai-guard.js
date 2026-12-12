// Shared guard for the AI endpoints (translate, converse): who is calling
// (Supabase session, checked against Supabase auth with the user's own JWT and
// the public anon key), how much they used today (per-user daily cap in
// Netlify Blobs), the Anthropic call (structured output) and a cost line in
// the function log.
//
// Env (Netlify site settings):
//   ANTHROPIC_API_KEY            required, server-side only
//   SUPABASE_URL, SUPABASE_ANON_KEY   optional; default to the public CCC
//                                project values js/supabase-sync.js uses
// Netlify Blobs needs no env: the platform provides its context to functions.
//
//   CL_RESEND_API_KEY            optional; usage notices to Jimmy (skipped if unset)
//
// Day record: store 'cll-ai-usage', key '<userId>:<YYYY-MM-DD>' (UTC day),
// value { converse, translate, usd, ts, strikes, sent }:
//   converse, translate  calls taken today (capped by CAPS)
//   usd                  list-price spend today, added after each AI call
//   ts                   ms timestamps of attempts in the last 60 s (max 60),
//                        both endpoints, accepted and refused
//   strikes              rapid-call refusals today
//   sent                 { half, cap, suspended }: notices already emailed today
// Every write is a compare-and-swap: read with its ETag, write with onlyIfMatch
// (onlyIfNew for a fresh key), retry on a lost race (5 tries, then 429
// 'cap_contention' for a take; a spend write gives up quietly), so parallel
// calls can't pass the cap or send a notice twice. Calls in one function
// instance also queue per key. Counts, spend and strikes used are the larger of
// Blobs and an in-memory per-instance record, so if Blobs can't be read or
// written the call is allowed and logged but still capped in memory.
// Rules, in order, on every call:
//   1. Suspended ('ban:<userId>' in the same store, { at, reason, email,
//      strikes }, never expires; scripts/cl-suspend.mjs lifts it) → 403
//      'suspended'. If the ban can't be read the call goes on (one log line);
//      bans this instance wrote or saw stay in memory.
//   2. More than RAPID.shortMax attempts in 10 s or RAPID.longMax in 60 s →
//      429 'slow_down', one strike, no quota used. STRIKES_TO_SUSPEND strikes
//      in a day writes the ban → 403 'suspended'.
//   3. At the daily cap → 429 'cap'.
// Notices to Jimmy (Resend), each at most once per account per UTC day:
// 'half' (HALF_SHARE of either cap, or HALF_USD spent), 'cap', 'suspended'.
// Auth never fails open.

export const CAPS = { converse: 60, translate: 100 };
export const HALF_SHARE = 0.5;   // half notice at this share of either cap...
export const HALF_USD = 0.50;    // ...or at this much spend in a day
export const RAPID = { shortMs: 10000, shortMax: 8, longMs: 60000, longMax: 20, keep: 60 };
export const STRIKES_TO_SUSPEND = 5;
export const NOTICE_TIMEOUT_MS = 3000;
const NOTIFY_TO = 'jimmy@cannoncodeconnect.com';
const NOTIFY_FROM = 'Cunning Linguist <noreply@cannoncodeconnect.com>';
const BLOB_STORE = 'cll-ai-usage';
const DEFAULT_SUPABASE_URL = 'https://azkyohtmhlvnkziuvgvk.supabase.co';
const DEFAULT_SUPABASE_ANON = 'sb_publishable_C4F7zGYkDVm9hP5hxMRvLg_ral9g3y1';
export const ALLOWED_ORIGINS = new Set([
  'https://apps.cannoncodeconnect.com',
  'https://cunninglinguist.netlify.app'
]);

// List prices per 1M tokens (USD), claude-api skill table cached 2026-11-03.
// Haiku 5.5 is $0.10/$0.50 up to 100K prompt tokens (these prompts are tiny).
export const PRICES = {
  'claude-sonnet-5-5': { in: 2.00, out: 10.00, cacheRead: 0.10, cacheWrite: 2.50 },
  'claude-sonnet-5': { in: 2.00, out: 10.00, cacheRead: 0.20, cacheWrite: 2.50 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-opus-4-8': { in: 5.00, out: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
  'claude-opus-5-5': { in: 4.00, out: 20.00, cacheRead: 0.20, cacheWrite: 5.00 }
};

export function json(status, obj, extra) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(extra || {}) }
  });
}

// Clock. Tests swap it with setClock(); null = Date.now.
let clock = () => Date.now();
export function setClock(fn) { clock = fn || (() => Date.now()); }

export function dayKey(now) { return new Date(now || clock()).toISOString().slice(0, 10); }

function sbConf(env) {
  return {
    url: (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    anon: env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON
  };
}

// Origin, method and session. Returns { user } or { res } (an error Response).
export async function guard(req, env) {
  if (!ALLOWED_ORIGINS.has(req.headers.get('origin') || '')) return { res: json(403, { error: 'Forbidden' }) };
  if (req.method !== 'POST') return { res: json(405, { error: 'Method not allowed' }) };
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/.exec(req.headers.get('authorization') || '');
  if (!m) return { res: json(401, { error: 'Sign in required', code: 'auth' }) };
  const sb = sbConf(env);
  let r;
  try {
    r = await fetch(sb.url + '/auth/v1/user', { headers: { apikey: sb.anon, authorization: 'Bearer ' + m[1] } });
  } catch (e) {
    return { res: json(503, { error: 'AI unavailable', code: 'auth_upstream' }) };
  }
  if (r.status === 401 || r.status === 403) return { res: json(401, { error: 'Sign in required', code: 'auth' }) };
  if (!r.ok) return { res: json(503, { error: 'AI unavailable', code: 'auth_upstream' }) };
  const user = await r.json().catch(() => null);
  if (!user || typeof user.id !== 'string' || !user.id) return { res: json(401, { error: 'Sign in required', code: 'auth' }) };
  if (!env.ANTHROPIC_API_KEY) return { res: json(503, { error: 'AI unavailable', code: 'config' }) };
  return { user };
}

// Usage store. Tests swap it with setUsageStore(); null = use Netlify Blobs.
let storeOverride = null;
export function setUsageStore(s) { storeOverride = s; }
async function usageStore() {
  if (storeOverride) return storeOverride;
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: BLOB_STORE, consistency: 'strong' });
}

// Per-instance day records: a floor under the Blobs record and the fallback
// when Blobs can't be read or written. memBans: userId → true (ban is in
// Blobs) or false (this instance couldn't write it, so memory holds it).
const memUsage = new Map();
const memBans = new Map();
export function resetMemUsage() { memUsage.clear(); memBans.clear(); }
const MAX_TRIES = 5;

// Calls for the same key in one instance run one at a time.
const keyLocks = new Map();
function withKeyLock(key, fn) {
  const run = (keyLocks.get(key) || Promise.resolve()).then(fn, fn);
  const tail = run.then(() => {}, () => {});
  keyLocks.set(key, tail);
  tail.then(() => { if (keyLocks.get(key) === tail) keyLocks.delete(key); });
  return run;
}

// A day record with every field present (fresh object).
function rec(d) {
  d = d || {};
  const s = d.sent || {};
  return {
    converse: Number(d.converse) || 0, translate: Number(d.translate) || 0, usd: Number(d.usd) || 0,
    ts: Array.isArray(d.ts) ? d.ts.filter(Number.isFinite) : [],
    strikes: Number(d.strikes) || 0,
    sent: { half: !!s.half, cap: !!s.cap, suspended: !!s.suspended }
  };
}
// `r` raised to the memory floor `m`: larger counts, spend and strikes, either
// notice flag; the timestamps stay r's.
function withFloor(r, m) {
  const out = rec(r);
  if (!m) return out;
  for (const f of ['converse', 'translate', 'usd', 'strikes']) out[f] = Math.max(out[f], m[f]);
  for (const f of ['half', 'cap', 'suspended']) out.sent[f] = out.sent[f] || m.sent[f];
  return out;
}
// Raise the memory record to at least `r` (never lowers it).
function bumpMem(key, r) { memUsage.set(key, withFloor(r, memUsage.get(key))); }
const id8 = (user) => String(user.id).slice(0, 8);
const pausedRes = () => json(403, { error: 'Account paused', code: 'suspended' });

// Rule 1. Returns a 403 Response or null.
async function checkBan(user) {
  let ban;
  try {
    const store = await usageStore();
    ban = await store.get('ban:' + user.id, { type: 'json' });
  } catch (e) {
    console.log('[cll-ai] ' + JSON.stringify({ ban_store: 'unavailable', user: id8(user) }));
    return memBans.has(user.id) ? pausedRes() : null;
  }
  if (ban) { if (!memBans.has(user.id)) memBans.set(user.id, true); return pausedRes(); }
  if (memBans.get(user.id) === false) return pausedRes();
  memBans.delete(user.id); // lifted
  return null;
}

// Rules 2 and 3 plus the count notices, applied to one attempt (mutates r).
function applyAttempt(r, kind, now) {
  const recent = r.ts.filter(t => t > now - RAPID.longMs && t <= now);
  const short = recent.filter(t => t > now - RAPID.shortMs).length;
  r.ts = recent.concat(now).slice(-RAPID.keep);
  const notices = [];
  if (short + 1 > RAPID.shortMax || recent.length + 1 > RAPID.longMax) {
    r.strikes += 1;
    if (r.strikes < STRIKES_TO_SUSPEND) return { refuse: 'slow', notices };
    if (!r.sent.suspended) { r.sent.suspended = true; notices.push('suspended'); }
    return { refuse: 'suspend', notices };
  }
  let refuse = null;
  if (r[kind] >= CAPS[kind]) refuse = 'cap';
  else r[kind] += 1;
  if (r[kind] >= CAPS[kind] && !r.sent.cap) { r.sent.cap = true; notices.push('cap'); }
  if (!r.sent.half && (r.converse >= CAPS.converse * HALF_SHARE || r.translate >= CAPS.translate * HALF_SHARE || r.usd >= HALF_USD)) {
    r.sent.half = true; notices.push('half');
  }
  return { refuse, notices };
}

// Count one call against today's cap; refuse when suspended, too fast or at
// the cap. Returns { left } or { res }. ctx: the Netlify function context.
export function takeQuota(user, kind, env, ctx) {
  const now = clock();
  const key = user.id + ':' + dayKey(now);
  return withKeyLock(key, () => takeQuotaLocked(user, kind, key, now, env, ctx));
}

async function takeQuotaLocked(user, kind, key, now, env, ctx) {
  const paused = await checkBan(user);
  if (paused) return { res: paused };
  let store = null;
  let failed = '';
  let seen = null; // last record read from Blobs
  try { store = await usageStore(); } catch (e) { failed = 'read'; }
  for (let attempt = 0; !failed && attempt < MAX_TRIES; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 5 + Math.floor(Math.random() * 20 * attempt)));
    let entry;
    try { entry = await store.getWithMetadata(key, { type: 'json' }); } catch (e) { failed = 'read'; break; }
    seen = (entry && entry.data) || null;
    const next = withFloor(seen, memUsage.get(key));
    const out = applyAttempt(next, kind, now);
    let w;
    try {
      w = await store.setJSON(key, next, entry ? (entry.etag ? { onlyIfMatch: entry.etag } : {}) : { onlyIfNew: true });
    } catch (e) { failed = 'write'; break; }
    if (w && w.modified === false) { bumpMem(key, seen); continue; } // lost the race: re-read
    bumpMem(key, next);
    return finishTake(user, kind, out, next, store, now, env, ctx);
  }
  if (!failed) return { res: json(429, { error: 'Busy, try again', code: 'cap_contention', cap: CAPS[kind] }) };
  // Blobs unavailable: use the memory record (no await between read and write here).
  const m = memUsage.get(key);
  const next = withFloor(seen, m);
  if (m) next.ts = m.ts.slice();
  const out = applyAttempt(next, kind, now);
  memUsage.set(key, next);
  console.log('[cll-ai] ' + JSON.stringify({ quota_store: 'unavailable', op: failed, kind, user: id8(user) }));
  return finishTake(user, kind, out, next, failed === 'write' ? store : null, now, env, ctx);
}

async function finishTake(user, kind, out, r, store, now, env, ctx) {
  if (out.refuse === 'suspend') {
    let written = false;
    if (store) {
      try {
        await store.setJSON('ban:' + user.id,
          { at: new Date(now).toISOString(), reason: 'rapid_calls', email: String(user.email || ''), strikes: r.strikes },
          { onlyIfNew: true });
        written = true;
      } catch (e) { /* memory holds it */ }
    }
    if (!written) console.log('[cll-ai] ' + JSON.stringify({ ban_store: 'unavailable', op: 'write', user: id8(user) }));
    memBans.set(user.id, written);
  }
  for (const n of out.notices) await sendNotice(n, user, r, env, ctx);
  if (out.refuse === 'suspend') return { res: pausedRes() };
  if (out.refuse === 'slow') return { res: json(429, { error: 'Slow down a moment', code: 'slow_down' }) };
  const cap = CAPS[kind];
  if (out.refuse === 'cap') return { res: json(429, { error: 'Daily limit reached', code: 'cap', cap }) };
  return { left: cap - r[kind], used: r[kind], cap };
}

// Add one AI call's list-price cost to today's record (and the 'half' notice
// at HALF_USD). Never throws: a failed spend write must not fail the request.
// With a Netlify context the write runs after the response (waitUntil).
export function recordSpend(user, model, usage, env, ctx) {
  const usd = costUsd(model, usage);
  if (!(usd > 0)) return Promise.resolve();
  const key = user.id + ':' + dayKey();
  const p = withKeyLock(key, () => recordSpendLocked(user, usd, key, env, ctx)).catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') { ctx.waitUntil(p); return Promise.resolve(); }
  return p;
}

async function recordSpendLocked(user, usd, key, env, ctx) {
  const addTo = (r) => {
    r.usd += usd;
    if (r.sent.half || r.usd < HALF_USD) return null;
    r.sent.half = true;
    return 'half';
  };
  let store = null;
  let failed = 'contention';
  let seen = null;
  try { store = await usageStore(); } catch (e) { failed = 'read'; store = null; }
  for (let attempt = 0; store && attempt < MAX_TRIES; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 5 + Math.floor(Math.random() * 20 * attempt)));
    let entry;
    try { entry = await store.getWithMetadata(key, { type: 'json' }); } catch (e) { failed = 'read'; break; }
    seen = (entry && entry.data) || null;
    const next = withFloor(seen, memUsage.get(key));
    const notice = addTo(next);
    let w;
    try {
      w = await store.setJSON(key, next, entry ? (entry.etag ? { onlyIfMatch: entry.etag } : {}) : { onlyIfNew: true });
    } catch (e) { failed = 'write'; break; }
    if (w && w.modified === false) { bumpMem(key, seen); continue; }
    bumpMem(key, next);
    if (notice) await sendNotice(notice, user, next, env, ctx);
    return;
  }
  const m = memUsage.get(key);
  const next = withFloor(seen, m);
  if (m) next.ts = m.ts.slice();
  const notice = addTo(next);
  memUsage.set(key, next);
  console.log('[cll-ai] ' + JSON.stringify({ spend_store: 'unavailable', op: failed, user: id8(user) }));
  if (notice) await sendNotice(notice, user, next, env, ctx);
}

// ── Notices to Jimmy ─────────────────────────────────────────
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function noticeMail(type, user, r) {
  const email = String(user.email || '(no email)');
  const subject = type === 'half' ? `Cunning Linguist usage: ${email} at half today's limit`
    : type === 'cap' ? `Cunning Linguist usage: ${email} hit today's limit`
    : `Cunning Linguist suspended: ${email}`;
  const what = type === 'half' ? `Reached half of a daily limit or $${HALF_USD.toFixed(2)} of spend today.`
    : type === 'cap' ? 'Hit a daily limit. More calls of that kind are refused until midnight UTC.'
    : `Auto-suspended after ${r.strikes} rapid-call strikes today. Every AI call now gets "Account paused".`;
  const lines = [
    `Account: ${esc(email)}`,
    `User id: ${esc(id8(user))}`,
    `Converse today: ${r.converse} / ${CAPS.converse}`,
    `Translate today: ${r.translate} / ${CAPS.translate}`,
    `Estimated spend today: $${r.usd.toFixed(2)}`,
    `What happened: ${what}`
  ];
  if (type === 'suspended') lines.push(`Say "unsuspend ${esc(email)} on Cunning Linguist" to lift it.`);
  return { subject, html: lines.map(l => `<p>${l}</p>`).join('') };
}

// Email one notice. Skipped without CL_RESEND_API_KEY. Never throws; with a
// Netlify context it runs after the response, otherwise it waits at most
// NOTICE_TIMEOUT_MS.
async function sendNotice(type, user, r, env, ctx) {
  const key = env && env.CL_RESEND_API_KEY;
  if (!key) return;
  const mail = noticeMail(type, user, r);
  const ac = new AbortController();
  const abortTimer = setTimeout(() => ac.abort(), NOTICE_TIMEOUT_MS);
  const p = (async () => {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: NOTIFY_FROM, to: [NOTIFY_TO], subject: mail.subject, html: mail.html }),
        signal: ac.signal
      });
      if (!resp.ok) throw new Error('status');
    } catch (e) {
      console.log('[cll-ai] ' + JSON.stringify({ notice: type, error: 'send_failed', user: id8(user) }));
    } finally { clearTimeout(abortTimer); }
  })();
  if (ctx && typeof ctx.waitUntil === 'function') { ctx.waitUntil(p); return; }
  let t;
  await Promise.race([p, new Promise(res => { t = setTimeout(res, NOTICE_TIMEOUT_MS); })]);
  clearTimeout(t);
}

export class AiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status || 502; }
}

// One Messages API call with a JSON-schema output. Returns { data, usage, model }.
export async function callClaude(opts, env) {
  const body = {
    model: opts.model,
    max_tokens: opts.maxTokens || 2000,
    thinking: { type: 'adaptive' },
    output_config: { effort: opts.effort || 'low', format: { type: 'json_schema', schema: opts.schema } },
    system: opts.system,
    messages: opts.messages
  };
  const headers = {
    'x-api-key': env.ANTHROPIC_API_KEY,
    'anthropic-version': '2026-10-21',
    'content-type': 'application/json'
  };
  if (opts.fallbacks) {
    body.fallbacks = 'default';
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  }
  let resp;
  try {
    // Pinned host: Netlify's AI Gateway can inject ANTHROPIC_BASE_URL into functions.
    resp = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (e) {
    throw new AiError('upstream_fetch', 502);
  }
  if (!resp.ok) throw new AiError('upstream_' + resp.status, resp.status === 429 || resp.status === 529 ? 503 : 502);
  const msg = await resp.json().catch(() => null);
  if (!msg) throw new AiError('upstream_body', 502);
  const usage = msg.usage || {};
  const model = msg.model || opts.model;
  if (msg.stop_reason === 'refusal') throw Object.assign(new AiError('refusal', 502), { usage, model });
  if (msg.stop_reason === 'max_tokens') throw Object.assign(new AiError('max_tokens', 502), { usage, model });
  const text = (msg.content || []).filter(b => b && b.type === 'text').map(b => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch (e) { throw Object.assign(new AiError('bad_json', 502), { usage, model }); }
  return { data, usage, model };
}

export function costUsd(model, usage) {
  const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
  const u = usage || {};
  return ((u.input_tokens || 0) * p.in + (u.output_tokens || 0) * p.out +
    (u.cache_read_input_tokens || 0) * p.cacheRead + (u.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
}

// One line per call: tokens and list-price cost. Never the user's text.
export function logCost(fn, model, usage, userId, extra) {
  const u = usage || {};
  console.log('[cll-ai] ' + JSON.stringify({
    fn, model,
    in: u.input_tokens || 0, out: u.output_tokens || 0,
    cache_read: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0,
    usd: Number(costUsd(model, u).toFixed(6)),
    user: String(userId || '').slice(0, 8),
    ...(extra || {})
  }));
}

// Bounded text from the client.
export function clip(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n); }
