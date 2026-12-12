// ============================================================
// Cunning Linguist — Supabase Sync Layer
// Loaded after app.js. Exposes window.cllSync.
// Gracefully falls back to localStorage if Supabase unreachable.
// ============================================================

(function () {
  const SB_URL  = 'https://azkyohtmhlvnkziuvgvk.supabase.co';  // CannonCodeConnect project (moved 2026-11-19)
  const SB_ANON = 'sb_publishable_C4F7zGYkDVm9hP5hxMRvLg_ral9g3y1';

  // An invite or password-reset link lands here with type=invite|recovery in the hash.
  // Read it before supabase-js consumes the hash.
  const LINK_TYPE = (/[#&]type=(invite|recovery)\b/.exec(location.hash) || [])[1] || null;

  let sb        = null;
  let user      = null;
  let pushTimer = null;
  let progressReady = false;
  let authVersion = 0;

  // ── Init — loads Supabase CDN lazily so it never blocks the page ──
  function init() {
    if (typeof supabase !== 'undefined') {
      // Already on the page (shouldn't happen with lazy load, but handle it)
      setupClient();
      return;
    }
    // Inject CDN script dynamically — completely non-blocking
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
    script.async = true;
    script.onload = setupClient;
    script.onerror = () => console.warn('cllSync: Supabase CDN failed to load — running local-only.');
    document.head.appendChild(script);
  }

  function setupClient() {
    if (typeof supabase === 'undefined') return;
    sb = supabase.createClient(SB_URL, SB_ANON);

    sb.auth.onAuthStateChange((event, session) => {
      const previousId = user?.id;
      user = session?.user || null;
      const changed = previousId !== user?.id;
      if (changed) {
        authVersion++;
        progressReady = false;
        clearTimeout(pushTimer);
      }
      updateAuthUI();

      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && LINK_TYPE && changed)) {
        const m = document.getElementById('auth-setpw-modal');
        if (m) m.style.display = 'flex';
      }
      if (changed && user && ['SIGNED_IN', 'INITIAL_SESSION', 'PASSWORD_RECOVERY'].includes(event)) {
        // Supabase can hold the session lock until this callback returns.
        const version = authVersion;
        setTimeout(async () => {
          if (version !== authVersion || !user) return;
          try {
            await syncOnLogin(version, event === 'SIGNED_IN');
          } catch {
            if (version !== authVersion) return;
            progressReady = false;
            toast('Sync unavailable. Progress stays on this device. Reload to retry.');
          }
        }, 0);
      }
      if (event === 'SIGNED_OUT') {
        toast('Signed out — progress is saved locally.', 3000);
      }
    });
  }

  // ── State ↔ Row mappers ──────────────────────────────────────
  function stateToRow(lang, s) {
    return {
      lang,
      current_day:     s.currentDay            || 1,
      completed_days:  s.completedDays          || [],
      streak:          s.streak                 || 0,
      last_visit:      s.lastVisit              || null,
      mastered_vocab:  s.masteredVocab          || {},
      need_work_vocab: s.needWorkVocab          || {},
      quiz_correct:    s.quizScore?.correct     || 0,
      quiz_total:      s.quizScore?.total       || 0,
      grace_used:      s.graceUsed              || 0,
      grace_month:     s.graceMonth             || null,
    };
  }

  function rowToState(row) {
    return {
      currentDay:    row.current_day,
      completedDays: row.completed_days  || [],
      streak:        row.streak          || 0,
      lastVisit:     row.last_visit      || null,
      masteredVocab: row.mastered_vocab  || {},
      needWorkVocab: row.need_work_vocab || {},
      quizScore:     { correct: row.quiz_correct || 0, total: row.quiz_total || 0 },
      graceUsed:     row.grace_used      || 0,
      graceMonth:    row.grace_month     || null,
    };
  }

  // Merge local + remote — take the "further ahead" value everywhere
  function mergeStates(local, remote) {
    const merged = Object.assign({}, local);

    // completedDays — union
    const days = new Set([...(local.completedDays || []), ...(remote.completedDays || [])]);
    merged.completedDays = [...days].sort((a, b) => a - b);

    // currentDay / streak — furthest
    merged.currentDay = Math.max(local.currentDay || 1, remote.currentDay || 1);
    merged.streak     = Math.max(local.streak     || 0, remote.streak     || 0);

    if (remote.lastVisit && (!local.lastVisit || Date.parse(remote.lastVisit) > Date.parse(local.lastVisit))) {
      merged.lastVisit = remote.lastVisit;
      // Rebuild lastSessionDay from the more recent visit in app.js.
      merged.lastSessionDay = undefined;
    }

    // masteredVocab / needWorkVocab — max count per word
    const mv = Object.assign({}, local.masteredVocab || {});
    for (const [k, v] of Object.entries(remote.masteredVocab || {})) {
      mv[k] = Math.max(mv[k] || 0, v);
    }
    merged.masteredVocab = mv;

    const nw = Object.assign({}, local.needWorkVocab || {});
    for (const [k, v] of Object.entries(remote.needWorkVocab || {})) {
      nw[k] = Math.max(nw[k] || 0, v);
    }
    merged.needWorkVocab = nw;

    // quizScore — take whichever has more attempts
    if ((remote.quizScore?.total || 0) > (local.quizScore?.total || 0)) {
      merged.quizScore = remote.quizScore;
    }

    // graceUsed — max
    merged.graceUsed = Math.max(local.graceUsed || 0, remote.graceUsed || 0);

    return merged;
  }

  // ── Push progress to Supabase (debounced 2s) ─────────────────
  function pushProgress(lang, state, immediate = false) {
    if (!sb || !user || !progressReady) return;
    clearTimeout(pushTimer);
    const userId = user.id;
    const write = async () => {
      if (user?.id !== userId) return;
      const row = Object.assign({ user_id: userId }, stateToRow(lang, state));
      const { error } = await sb
        .from('cl_user_progress')
        .upsert(row, { onConflict: 'user_id,lang' });
      if (error) console.warn('cllSync push error:', error.message);
    };
    if (immediate) return write();
    pushTimer = setTimeout(write, 2000);
  }

  // ── Pull progress for a language ─────────────────────────────
  async function pullProgress(lang) {
    if (!sb || !user) return null;
    const { data, error } = await sb
      .from('cl_user_progress')
      .select('*')
      .eq('user_id', user.id)
      .eq('lang', lang)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return rowToState(data);
  }

  // Historic single-code keys describe English → target. In the database,
  // "english" is the English side whenever present, otherwise the source.
  // Keeping that convention also keeps existing user_id,lang,english keys.
  function translationPair(lang) {
    return lang.includes('-') ? lang.split('-') : ['en', lang];
  }

  function savedCard(lang, item) {
    const [source, target] = translationPair(lang);
    const word = item.word || item[target] || item.fr || '';
    // Older cross-language cards used fr for the target and en for the
    // meaning, even for French → Portuguese, where fr now means the source.
    const legacyFrench = source === 'fr' && target !== 'en' && !item[target];
    const meaning = (!legacyFrench && item[source]) ||
      (target === 'en' ? item.fr : item.en) || '';
    return { ...item, word, fr: word, en: meaning, [source]: meaning, [target]: word };
  }

  // ── Push a translator card to Supabase ───────────────────────
  async function pushTranslation(lang, item) {
    if (!sb || !user) return;
    const [source, target] = translationPair(lang);
    const card = savedCard(lang, item);
    if (!card.word || !card[source]) return;
    const { error } = await sb.from('cl_saved_translations').upsert({
      user_id:     user.id,
      lang,
      english:     target === 'en' ? card.word : card[source],
      translation: target === 'en' ? card[source] : card.word,
      ipa:         item.ipa      || null,
      phonetic:    item.phonetic || null,
    }, { onConflict: 'user_id,lang,english' });
    if (error) console.warn('cllSync card push error:', error.message);
  }

  // ── Pull saved translations ───────────────────────────────────
  async function pullTranslations(lang) {
    if (!sb || !user) return [];
    const { data, error } = await sb
      .from('cl_saved_translations')
      .select('*')
      .eq('user_id', user.id)
      .eq('lang', lang)
      .order('saved_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(r => savedCard(lang, {
      fr:       r.translation,
      en:       r.english,
      ipa:      r.ipa      || '',
      phonetic: r.phonetic || '',
      savedAt:  Date.parse(r.saved_at) || Date.now(),
      source:   'translator',
    }));
  }

  function mergeSavedCards(lang, local, remote) {
    const [source, target] = translationPair(lang);
    const cards = local.map(item => savedCard(lang, item));
    const existing = new Map(cards.map(card => [card.word, card]));
    const added = [];
    for (const card of remote) {
      const match = existing.get(card.word);
      if (!match) {
        added.push(card);
        existing.set(card.word, card);
      } else if (target === 'en' && match[source] === match.word && card[source] && card[source] !== card.word) {
        // Earlier English-target saves sometimes duplicated the English
        // output on both sides. Prefer the copy with the original input.
        match[source] = card[source];
      }
    }
    return [...added, ...cards];
  }

  // Merge in place so sign-in never interrupts an in-flight translation.
  async function syncOnLogin(version, explicit) {
    const lang = (typeof currentLang !== 'undefined') ? currentLang : 'fr';
    const storageKey = (typeof getStorageKey === 'function') ? getStorageKey()
      : lang + '_learner_v1';

    // Cards save immediately, while progress is debounced. A new device may
    // find cards before the progress row has ever been written.
    const [remote, remoteTrans] = await Promise.all([pullProgress(lang), pullTranslations(lang)]);
    if (version !== authVersion || !user) return;
    const local = JSON.parse(localStorage.getItem(storageKey) || '{}');
    progressReady = true;
    if (!remote && !remoteTrans.length) {
      if (explicit) pushProgress(lang, local);
      return;
    }

    // Respect an explicit local course reset and locally unsaved cards.
    if (explicit) delete local.resetLocally;
    const progress = local.resetLocally ? {} : remote || {};
    const merged = mergeStates({ ...rowToState({ current_day: 1 }), ...local }, progress);
    const localSaved = Array.isArray(local.savedVocab) ? local.savedVocab : [];
    const removed = new Set(local.removedCardWords || []);
    const toRestore = local.resetLocally ? [] : remoteTrans.filter(card => !removed.has(card.word));
    merged.savedVocab = mergeSavedCards(lang, localSaved, toRestore);
    if (JSON.stringify(local) !== JSON.stringify(merged)) {
      localStorage.setItem(storageKey, JSON.stringify(merged));
      window.applySyncedProgress?.(merged);
    }
    if (explicit && !remote) await pushProgress(lang, merged, true);
  }

  // ── Auth actions ─────────────────────────────────────────────
  async function signUp(email, password) {
    if (!sb) return { error: { message: 'Supabase not available' } };
    return sb.auth.signUp({ email, password });
  }

  async function signIn(email, password) {
    if (!sb) return { error: { message: 'Supabase not available' } };
    return sb.auth.signInWithPassword({ email, password });
  }

  async function signInWithGoogle() {
    if (!sb) return;
    window.preserveTranslatorDraft?.();
    await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    });
  }

  async function signOut() {
    closeAuthModal();
    if (sb) await sb.auth.signOut();
    user = null;
    updateAuthUI();
    toast('Signed out — progress is saved locally.', 2500);
  }

  // ── Auth UI ───────────────────────────────────────────────────
  function updateAuthUI() {
    window.dispatchEvent(new Event('cll-auth-change'));
    const btn = document.getElementById('auth-btn');
    if (!btn) return;
    if (user) {
      const initial = (user.user_metadata?.full_name || user.email || 'U')
        .charAt(0).toUpperCase();
      btn.textContent = initial + ' ·sync';
      btn.classList.add('signed-in');
      btn.title = `Signed in as ${user.email} — click to manage`;
    } else {
      btn.textContent = labels.signIn;
      btn.classList.remove('signed-in');
      btn.title = 'Sign in to sync progress across devices';
    }
  }

  function showAuthModal() {
    if (user) { showSignedInModal(); return; }
    const modal = document.getElementById('auth-modal');
    if (!modal) return;
    const translator = document.body.classList.contains('in-translator');
    modal.dir = currentSource() === 'ar' ? 'rtl' : 'ltr';
    const fields = {
      '#auth-title': translator ? labels.signInToTranslate : labels.signIn,
      '#auth-tab-signin, #auth-btn-signin': labels.signIn,
      '#auth-tab-signup, #auth-btn-signup': labels.invite,
      'label[for^="auth-email-"]': labels.email,
      'label[for="auth-pw-signin"]': labels.password,
      'label[for="auth-code-signin"]': labels.code,
      'label[for="auth-name-signup"]': labels.name,
      '.auth-divider': labels.or, '#auth-btn-sendcode': labels.emailCode,
      '#auth-btn-verifycode': labels.verify, '#auth-panel-signup .auth-sub': labels.inviteNote
    };
    for (const [selector, value] of Object.entries(fields)) {
      modal.querySelectorAll(selector).forEach(el => el.textContent = value);
    }
    clearAuthMsg();
    // Default to sign-in tab
    switchAuthTab('signin');
    modal.showModal();
  }

  function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal?.open) modal.close();
    const m2 = document.getElementById('auth-signedin-modal');
    if (m2) m2.style.display = 'none';
  }

  function showSignedInModal() {
    const modal = document.getElementById('auth-signedin-modal');
    if (!modal) return;
    const nameEl = document.getElementById('auth-si-name');
    if (nameEl) nameEl.textContent = user.email;
    modal.style.display = 'flex';
  }

  function switchAuthTab(tab) {
    document.getElementById('auth-tab-signin').classList.toggle('active', tab === 'signin');
    document.getElementById('auth-tab-signup').classList.toggle('active', tab === 'signup');
    document.getElementById('auth-panel-signin').style.display = tab === 'signin' ? '' : 'none';
    document.getElementById('auth-panel-signup').style.display = tab === 'signup' ? '' : 'none';
  }

  function clearAuthMsg() {
    ['auth-error-signin','auth-error-signup'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  const expandJimmy = v => (v.trim().toLowerCase() === 'jimmy' ? 'jimmy@cannoncodeconnect.com' : v);

  // Called by the HTML form buttons
  window.cllAuthSubmitSignIn = async function () {
    const emailEl  = document.getElementById('auth-email-signin');
    const email    = expandJimmy(emailEl.value.trim());
    if (email !== emailEl.value.trim()) emailEl.value = email;
    const password = document.getElementById('auth-pw-signin').value;
    const errEl    = document.getElementById('auth-error-signin');
    const btn      = document.getElementById('auth-btn-signin');
    if (!email || !password) { errEl.textContent = 'Please fill in both fields.'; return; }
    btn.disabled = true; btn.textContent = 'Signing in…';
    const { error } = await signIn(email, password);
    btn.disabled = false; btn.textContent = labels.signIn;
    if (error) { errEl.textContent = error.message; return; }
    closeAuthModal();
  };

  // Code sign-in: existing accounts only (shouldCreateUser false; project sign-ups are off too).
  window.cllAuthSendCode = async function () {
    const emailEl = document.getElementById('auth-email-signin');
    const email   = expandJimmy(emailEl.value.trim()).toLowerCase();
    if (email !== emailEl.value.trim()) emailEl.value = email;
    const errEl = document.getElementById('auth-error-signin');
    const btn   = document.getElementById('auth-btn-sendcode');
    errEl.style.color = '';
    if (!email) { errEl.textContent = 'Enter your email first.'; return; }
    if (!sb) { errEl.textContent = 'Sync is offline. Try again in a minute.'; return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    btn.disabled = false; btn.textContent = labels.emailCode;
    if (error) {
      errEl.textContent = /signup|not found|not allowed/i.test(error.message)
        ? "That email doesn't have an account yet. Request an invite."
        : error.message;
      return;
    }
    document.getElementById('auth-code-row').style.display = '';
    errEl.style.color = '#7ecb8a';
    errEl.textContent = 'Check your email for a 6-digit code from CannonCodeConnect.';
    document.getElementById('auth-code-signin').focus();
  };

  window.cllAuthVerifyCode = async function () {
    const email = document.getElementById('auth-email-signin').value.trim().toLowerCase();
    const token = document.getElementById('auth-code-signin').value.replace(/\D/g, '');
    const errEl = document.getElementById('auth-error-signin');
    const btn   = document.getElementById('auth-btn-verifycode');
    errEl.style.color = '';
    if (!email || token.length !== 6) { errEl.textContent = 'Enter your email and the 6-digit code.'; return; }
    btn.disabled = true; btn.textContent = 'Signing in…';
    const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
    btn.disabled = false; btn.textContent = labels.verify;
    if (error) { errEl.textContent = 'That code didn’t work. Use the newest one, or email yourself a new code.'; return; }
    closeAuthModal();
  };

  // Accounts are invite-only: the second tab sends an invite request instead.
  window.cllAuthSubmitSignUp = async function () {
    const email  = document.getElementById('auth-email-signup').value.trim();
    const name   = (document.getElementById('auth-name-signup') || {}).value || '';
    const website = (document.getElementById('auth-website-signup') || {}).value || '';
    const errEl  = document.getElementById('auth-error-signup');
    const btn    = document.getElementById('auth-btn-signup');
    errEl.style.color = '';
    if (!email) { errEl.textContent = 'Enter your email.'; return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    const r = await window.cllRequestInvite({ email, name, website });
    btn.disabled = false; btn.textContent = labels.invite;
    if (r.error) { errEl.textContent = r.error; return; }
    errEl.style.color = '#7ecb8a';
    errEl.textContent = "✓ Got it. We'll email you an invite.";
  };

  window.cllAuthSetPassword = async function () {
    const pw    = document.getElementById('auth-pw-new').value;
    const errEl = document.getElementById('auth-error-setpw');
    const btn   = document.getElementById('auth-btn-setpw');
    if (!pw || pw.length < 8) { errEl.textContent = 'Use at least 8 characters.'; return; }
    if (!sb) { errEl.textContent = 'Sync is offline. Try again in a minute.'; return; }
    btn.disabled = true; btn.textContent = 'Saving…';
    const { error } = await sb.auth.updateUser({ password: pw });
    btn.disabled = false; btn.textContent = 'Save password';
    if (error) { errEl.textContent = error.message; return; }
    document.getElementById('auth-setpw-modal').style.display = 'none';
    history.replaceState(null, '', location.pathname + location.search);
    toast('✓ Password saved.');
  };

  window.cllAuthGoogleSignIn  = signInWithGoogle;
  window.cllAuthSignOut       = signOut;
  window.cllAuthSwitchTab     = switchAuthTab;
  window.cllAuthCloseModal    = closeAuthModal;

  // ── Toast helper ──────────────────────────────────────────────
  function toast(msg, ms) {
    if (typeof showToast === 'function') showToast(msg, ms || 3500);
    else console.log('cllSync:', msg);
  }

  // ── Expose public API ─────────────────────────────────────────
  window.cllSync = {
    init,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
    pushProgress,
    pullProgress,
    pushTranslation,
    pullTranslations,
    getUser: () => user,
    getAccessToken: async () => {
      try { return (sb && (await sb.auth.getSession()).data.session?.access_token) || null; }
      catch (e) { return null; }
    },
    showAuthModal,
    closeAuthModal,
    updateAuthUI,
  };

  // Auto-init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAndCheck);
  } else {
    initAndCheck();
  }

  function initAndCheck() {
    init();
    // If user clicked "Sign in" on the landing page, open auth modal automatically
    try {
      if (localStorage.getItem('cll_open_auth') === '1') {
        localStorage.removeItem('cll_open_auth');
        // Wait a beat for the modal DOM to be ready
        setTimeout(showAuthModal, 600);
      }
    } catch(e) {}
  }
})();
