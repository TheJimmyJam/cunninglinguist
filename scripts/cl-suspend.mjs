// Cunning Linguist suspensions (Netlify Blobs store 'cll-ai-usage', keys 'ban:<userId>').
//
//   NETLIFY_SITE_ID=... NETLIFY_AUTH_TOKEN=... node scripts/cl-suspend.mjs list
//   ... node scripts/cl-suspend.mjs lift <email-or-userId>     lift a suspension
//   ... node scripts/cl-suspend.mjs set <userId> [email]       suspend by hand
//
// list prints every ban (email, user id, when, reason). lift deletes the ban and
// zeroes today's strikes so the account starts the day clean. The site id and
// token come from the environment and are never printed.
// Rules: netlify/lib/ai-guard.js.

const BAN = 'ban:';

async function bans(store) {
  const { blobs } = await store.list({ prefix: BAN });
  const out = [];
  for (const b of blobs || []) {
    const v = (await store.get(b.key, { type: 'json' })) || {};
    out.push({ userId: b.key.slice(BAN.length), ...v });
  }
  return out;
}

export async function run(args, store, print = console.log, now = Date.now()) {
  const [cmd, a, b] = args;
  if (cmd === 'list') {
    const all = await bans(store);
    if (!all.length) print('No suspended accounts.');
    for (const x of all) print([x.email || '(no email)', x.userId, x.at || '?', x.reason || '?', x.strikes != null ? x.strikes + ' strikes' : ''].join('  ').trim());
    return 0;
  }
  if (cmd === 'lift' && a) {
    const want = String(a).trim();
    const hits = (await bans(store)).filter(x => x.userId === want || (want.includes('@') && String(x.email || '').toLowerCase() === want.toLowerCase()));
    if (!hits.length) { print('No suspension found for ' + want + '.'); return 1; }
    const day = new Date(now).toISOString().slice(0, 10);
    for (const x of hits) {
      await store.delete(BAN + x.userId);
      const today = await store.get(x.userId + ':' + day, { type: 'json' });
      if (today) await store.setJSON(x.userId + ':' + day, { ...today, strikes: 0, sent: { ...(today.sent || {}), suspended: false } });
      print('Lifted: ' + (x.email || '(no email)') + '  ' + x.userId);
    }
    return 0;
  }
  if (cmd === 'set' && a && /^[0-9a-f-]{8,64}$/i.test(a)) {
    await store.setJSON(BAN + a, { at: new Date(now).toISOString(), reason: 'manual', email: b ? String(b).trim().toLowerCase() : '', strikes: 0 });
    print('Suspended: ' + (b || '(no email)') + '  ' + a);
    return 0;
  }
  print('Usage: node scripts/cl-suspend.mjs list | lift <email-or-userId> | set <userId> [email]');
  return 2;
}

const direct = process.argv[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href;
if (direct) {
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN;
  if (!siteID || !token) { console.error('Set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN.'); process.exit(2); }
  const { getStore } = await import('@netlify/blobs');
  const store = getStore({ name: 'cll-ai-usage', siteID, token });
  process.exit(await run(process.argv.slice(2), store));
}
