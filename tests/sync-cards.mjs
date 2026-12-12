// node tests/sync-cards.mjs — isolated browser state and in-memory Supabase.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../js/' + file, import.meta.url), 'utf8');
const { languages } = runInNewContext(read('catalog.js') + '\nCL_CATALOG');
const script = read('supabase-sync.js');
const user = { id: 'test-user', email: 'test@example.org' };
const saved = '2026-01-01T00:00:00Z';

function device(lang, { cards = [], local, progress = null, failRead = '' } = {}) {
  let authChange, inAuth = false;
  const events = [], timers = [];
  const storage = new Map([['state', JSON.stringify(local)]]);
  const rows = cards.map(card => ({ ...card, lang, user_id: user.id }));
  const client = {
    auth: { onAuthStateChange(callback) { authChange = callback; } },
    from(table) {
      assert.equal(inAuth, false, 'database work must run after Supabase releases the auth lock');
      const where = {};
      return {
        select() { return this; },
        eq(key, value) { where[key] = value; return this; },
        async maybeSingle() {
          assert.equal(table, 'cl_user_progress');
          assert.deepEqual(where, { user_id: user.id, lang });
          if (failRead === table) return {error:new Error('offline')};
          return { data: progress };
        },
        async order() {
          assert.equal(table, 'cl_saved_translations');
          assert.equal(where.user_id, user.id);
          if (failRead === table) return {error:new Error('offline')};
          return { data: rows.filter(row => row.lang === where.lang && row.user_id === where.user_id) };
        },
        async upsert(row, { onConflict }) {
          assert.equal(row.user_id, user.id);
          if (table === 'cl_user_progress') {
            progress = row;
            return {};
          }
          assert.equal(table, 'cl_saved_translations');
          assert.equal(onConflict, 'user_id,lang,english');
          const previous = rows.find(r => r.lang === row.lang && r.english === row.english);
          if (previous) Object.assign(previous, row);
          else rows.push({ ...row, saved_at: saved });
          return {};
        }
      };
    }
  };
  const window = {
    dispatchEvent: event => events.push(event.type),
    applySyncedProgress: () => events.push('applied'),
    preserveTranslatorDraft: () => events.push('draft'),
    location: { reload: () => events.push('reload') }
  };
  runInNewContext(script, {
    window, Event, currentLang: lang, getStorageKey: () => 'state',
    document: { readyState: 'complete', getElementById: () => null },
    localStorage: { getItem: key => storage.get(key), setItem: (k, v) => storage.set(k, v) },
    location: { hash: '' }, supabase: { createClient: () => client },
    setTimeout: (fn, delay) => timers.push({ fn, delay }), clearTimeout() {}, showToast() {}
  });
  return {
    sync: window.cllSync, rows, events, timers,
    state: () => JSON.parse(storage.get('state')),
    progress: () => progress,
    auth: async (event, drain = true) => {
      inAuth = true;
      const result = authChange(event, event === 'SIGNED_OUT' ? null : { user });
      inAuth = false;
      assert.equal(result, undefined);
      if (drain && timers[0]?.delay === 0) await timers.shift().fn();
    }
  };
}

const dev = device('en-fr');
await dev.auth('INITIAL_SESSION');
assert.deepEqual(dev.events, ['cll-auth-change']);
let count = 0;
for (const source of languages) for (const target of languages) {
  if (source === target) continue;
  const lang = source + '-' + target;
  const word = target + ' – destino', meaning = source + ' – sens';
  const item = { word, fr: word, en: meaning, [source]: meaning, [target]: word, ipa: 'ɛ', phonetic: 'eh' };
  await dev.sync.pushTranslation(lang, item);
  const row = dev.rows.at(-1);
  assert.equal(row.lang, lang);
  assert.equal(row.english, target === 'en' ? word : meaning, lang);
  assert.equal(row.translation, target === 'en' ? meaning : word, lang);
  const cards = await dev.sync.pullTranslations(lang);
  assert.equal(cards.length, 1, lang);
  assert.deepEqual({ ...cards[0] }, { ...item, savedAt: Date.parse(saved), source: 'translator' }, lang);
  count++;
}
assert.equal(count, 420);
await dev.auth('SIGNED_OUT');
assert.equal(dev.events.at(-1), 'cll-auth-change');
assert.equal((await dev.sync.pullTranslations('en-fr')).length, 0);

// A first login with no cloud data should neither reload nor upload guest
// cards from the browser. A pending progress write should stop on sign-out.
const first = device('en-fr', { local: { savedVocab: [{ en: 'hello', fr: 'bonjour' }] } });
await first.auth('SIGNED_IN');
assert.equal(first.rows.length, 0);
assert.deepEqual(first.timers.map(t => t.delay), [2000]);
await first.auth('SIGNED_OUT');
await first.timers[0].fn();
assert.equal(first.progress(), null);

// French was formerly a target alias, even when French was the source.
const cross = device('fr-pt', {
  local: { savedVocab: [{ word: 'olá', fr: 'olá', en: 'bonjour', savedAt: 123 }] },
  cards: [{ english: 'bonjour', translation: 'olá' }, { english: 'merci', translation: 'obrigado' }],
  progress: { current_day: 4 }
});
await cross.auth('SIGNED_IN');
assert.equal(cross.state().currentDay, 4);
assert.deepEqual(cross.state().savedVocab.map(c => [c.word, c.fr, c.pt]), [
  ['obrigado', 'merci', 'obrigado'], ['olá', 'bonjour', 'olá']
]);
assert.equal(cross.state().savedVocab[1].savedAt, 123);
assert.deepEqual(cross.events.slice(-1), ['applied']);
assert.equal(cross.timers.length, 0);

// A restored session pulls once, without bouncing the learner through a reload.
const restored = device('en-fr', {
  progress: {current_day: 3}, cards: [{english:'hello',translation:'bonjour'}, {english:'bye',translation:'salut'}],
  local: {removedCardWords:['salut']}
});
await restored.auth('INITIAL_SESSION');
await restored.auth('SIGNED_IN');
assert.deepEqual(restored.events, ['cll-auth-change','applied','cll-auth-change']);
assert.equal(restored.state().currentDay,3);
assert.deepEqual(restored.state().savedVocab.map(c=>c.word),['bonjour']);
assert.equal(restored.timers.length,0);
const cancelled = device('en-fr', {progress:{current_day: 7},local:{}});
await cancelled.auth('SIGNED_IN',false);
await cancelled.auth('SIGNED_OUT');
assert.deepEqual(cancelled.state(),{});
for (const table of ['cl_user_progress','cl_saved_translations']) {
  const offline = device('en-fr', {failRead:table, local:{currentDay:2},progress:{current_day: 7}});
  await offline.auth('SIGNED_IN');
  offline.sync.pushProgress('en-fr', {currentDay:2});
  assert.equal(offline.timers.length,0);
  assert.equal(offline.progress().current_day,7);
  assert.equal(offline.state().currentDay,2);
}
const reset = device('en-fr', {progress:{current_day: 7},local:{currentDay:1,resetLocally:true}});
await reset.auth('INITIAL_SESSION');
assert.equal(reset.state().currentDay,1);

// Before a progress row exists, cards must still restore into usable state.
const reverse = device('fr-en', {
  cards: [{ english: 'hello', translation: 'bonjour' }, { english: 'hi', translation: 'bonjour' }]
});
await reverse.auth('SIGNED_IN');
assert.deepEqual(reverse.state().savedVocab.map(c => [c.word, c.fr, c.en]), [
  ['hello', 'bonjour', 'hello'], ['hi', 'bonjour', 'hi']
]);
assert.equal(reverse.progress().current_day, 1);
assert.deepEqual(reverse.state().quizScore, { correct: 0, total: 0 });

// Some old non-French → English rows lost the input. Keep the copy with it.
const old = device('pt-en', {
  local: { savedVocab: [{ word: 'hello', en: 'hello', fr: 'hello', pt: 'olá' }, { en: 'thanks', fr: 'thanks' }] },
  cards: [{ english: 'hello', translation: 'hello' }, { english: 'thanks', translation: 'obrigado' }]
});
await old.auth('SIGNED_IN');
assert.deepEqual(old.state().savedVocab.map(c => [c.en, c.pt]), [['hello', 'olá'], ['thanks', 'obrigado']]);

console.log('Passed', count, 'saved-card round trips, legacy merges, first sync and login hooks.');
