// The unfollow side. Runs on x.com. Does nothing until the popup sends a START message while you are on /<you>/following.
(() => {
  if (window.__tufLoaded) return;
  window.__tufLoaded = true;

  const state = { running: false, mode: 'auto', done: 0, checked: 0, skippedFollowsYou: 0, skippedInteracted: 0, limit: 0, status: 'idle', note: '' };
  const seen = new Set();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  // A wait that ends early when you press Stop.
  const pause = async (ms) => { const end = Date.now() + ms; while (state.running && Date.now() < end) await sleep(200); };

  // Run log, kept in chrome.storage.local "lastRun" and printed to the console with an [unfollow] prefix.
  let runLog = [];
  function log(msg, extra) {
    const line = `${new Date().toLocaleTimeString()} ${msg}`;
    runLog.push(extra ? `${line}\n${extra}` : line);
    console.log('[unfollow]', msg, extra || '');
    chrome.storage.local.set({ lastRun: { at: Date.now(), mode: state.mode, done: state.done, checked: state.checked, lines: runLog.slice(-200) } });
  }
  const snippet = (el) => (el?.outerHTML || '').replace(/\s+/g, ' ').slice(0, 1500);

  const onFollowingPage = () => /^\/[^/]+\/following\/?$/.test(location.pathname);
  const myHandle = () => (location.pathname.split('/')[1] || '').toLowerCase();

  // ---------- on-page badge ----------
  const badge = document.createElement('div');
  badge.style.cssText = 'position:fixed;right:20px;bottom:80px;z-index:99999;background:#0f1419;color:#fff;font:600 13px system-ui;padding:10px 14px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.35);display:none;max-width:260px;line-height:1.4';
  document.documentElement.appendChild(badge);
  function render() {
    badge.style.display = state.status === 'idle' ? 'none' : 'block';
    badge.innerHTML =
      `<div>${{ auto: 'Unfollowing non-followers', review: 'Building your review list', apply: 'Unfollowing the accounts you ticked' }[state.mode]}</div>` +
      `<div style="font-size:22px;margin:4px 0">${state.mode === 'review' ? state.found : state.done} / ${state.limit}</div>` +
      `<div style="font-weight:400;opacity:.8">Checked ${state.checked}: ${state.skippedFollowsYou} follow you, ${state.skippedInteracted} kept for recent interactions</div>` +
      (state.note ? `<div style="font-weight:400;margin-top:4px">${state.note}</div>` : '');
  }

  // ---------- reading X's page ----------
  // X changes its markup often, so every lookup has a fallback that does not depend on data-testid.
  const RESERVED = new Set(['home', 'explore', 'notifications', 'messages', 'i', 'settings', 'compose', 'search', 'jobs', 'premium_sign_up']);
  const txt = (el) => (el?.innerText || el?.textContent || '').trim();

  // The button you press to unfollow: shows "Following" (or "Unfollow" while hovered).
  function isFollowingButton(b) {
    if (/-unfollow$/.test(b.getAttribute('data-testid') || '')) return true;
    // New X UI ("xds"): the button on someone you follow opens a confirm dialog; a plain "Follow" button does not.
    if (b.getAttribute('data-slot') === 'xds-button' && b.getAttribute('aria-haspopup') === 'dialog' && b.closest('[id^="urt:following:"] li[data-index], [data-testid="UserCell"]')) return true;
    if (/^(following|unfollow) @/i.test(b.getAttribute('aria-label') || '')) return true;
    return /^(following|unfollow)$/i.test(txt(b));
  }
  function followingButtons() {
    const root = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main') || document.body;
    return Array.from(root.querySelectorAll('button, [role="button"]')).filter((b) => !b.closest('[role="tablist"]') && isFollowingButton(b));
  }
  // The row a button belongs to: the UserCell if X still tags it, otherwise the largest ancestor that holds only this one button.
  function rowOf(btn) {
    const cell = btn.closest('[data-testid="UserCell"], [id^="urt:following:"] li[data-index]');
    if (cell) return cell;
    let row = btn;
    while (row.parentElement && row.parentElement !== document.body) {
      const p = row.parentElement;
      if (Array.from(p.querySelectorAll('button, [role="button"]')).filter(isFollowingButton).length > 1) break;
      row = p;
    }
    return row;
  }
  function followsYou(cell) {
    if (cell.querySelector('[data-testid="userFollowIndicator"]')) return true;
    return Array.from(cell.querySelectorAll('span, div')).some((el) => el.children.length === 0 && /^follows you$/i.test(txt(el)));
  }
  function handleOf(cell, btn) {
    const label = btn?.getAttribute('aria-label') || '';
    const m = label.match(/@([A-Za-z0-9_]{1,15})/);
    if (m) return m[1].toLowerCase();
    const h = Array.from(cell.querySelectorAll('a[href^="/"]')).map((x) => x.getAttribute('href')).find((h) => /^\/[A-Za-z0-9_]{1,15}$/.test(h) && !RESERVED.has(h.slice(1).toLowerCase()));
    if (h) return h.slice(1).toLowerCase();
    const at = txt(cell).match(/@([A-Za-z0-9_]{1,15})/);
    return at ? at[1].toLowerCase() : '';
  }
  async function findConfirm(timeout = 5000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const xds = Array.from(document.querySelectorAll('[role="dialog"][data-slot="xds-modal-surface"] button[data-slot="xds-button"]'));
      const el = document.querySelector('[data-testid="confirmationSheetConfirm"]') ||
        xds.find((b) => /^unfollow/i.test(txt(b))) || xds[xds.length - 1] ||
        Array.from(document.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button, [role="alertdialog"] [role="button"], [role="dialog"] [role="button"]')).find((b) => /^unfollow/i.test(txt(b)));
      if (el) return el;
      await sleep(150);
    }
    return null;
  }

  // X shows a toast when you hit a limit; stop if we see one.
  function rateLimited() {
    const t = (document.querySelector('[data-testid="toast"]')?.innerText || '').toLowerCase();
    return /rate limit|try again later|too many|unable to unfollow|something went wrong/.test(t);
  }

  async function unfollow(cell, btn, handle) {
    btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await sleep(rand(400, 900));
    btn.click();
    const confirm = await findConfirm();
    if (!confirm) {
      log(`@${handle}: clicked Following but no Unfollow confirm appeared`, 'BUTTON: ' + snippet(btn) + '\nDIALOGS: ' + Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')).map(snippet).join(' | '));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return false;
    }
    await sleep(rand(250, 600));
    confirm.click();
    await sleep(800);
    if (isFollowingButton(btn) && btn.isConnected && /^(following|unfollow)$/i.test(txt(btn))) log(`@${handle}: confirm clicked but button still says ${txt(btn)}`, 'CONFIRM: ' + snippet(confirm));
    else log(`@${handle}: unfollowed`);
    await sleep(1200);
    if (rateLimited()) return 'limited';
    await chrome.storage.local.set({ unfollowLog: [...(await getLog()), { handle, at: Date.now() }] });
    return true;
  }

  // mode: 'auto' unfollows right away, 'review' only collects candidates for the review panel,
  // 'apply' unfollows only the handles you ticked in that panel.
  async function run(mode, selected) {
    if (state.running) return;
    if (!onFollowingPage()) { state.status = 'error'; state.note = 'Open your profile, then Following, and try again.'; render(); return; }

    if (await followBusy()) { state.status = 'error'; state.note = 'A follow run is going. Stop it in the Follow tab first.'; render(); return; }

    const s = await getSettings();
    const whitelist = new Set(s.whitelist.map((h) => h.toLowerCase().replace(/^@/, '')));
    const used24h = await countLast24h();
    const actions24h = await actionsLast24h(); // follows count too: one shared daily cap
    const roomToday = Math.max(0, s.dailyCap - actions24h);
    const pick = mode === 'apply' ? new Set(selected) : null;

    Object.assign(state, { running: true, mode, done: 0, found: 0, checked: 0, skippedFollowsYou: 0, skippedInteracted: 0, status: 'running', note: '',
      limit: mode === 'apply' ? Math.min(pick.size, s.maxPerRun, roomToday) : Math.min(s.maxPerRun, mode === 'review' ? s.maxPerRun : roomToday) });
    seen.clear();
    runLog = [];
    beat();
    const candidates = [];
    log(`${mode} run started on ${location.pathname}, limit ${state.limit}, ${used24h} unfollowed and ${actions24h - used24h} followed in last 24h`);
    if (mode !== 'review' && state.limit === 0) { state.note = roomToday === 0 ? `Daily cap reached (${actions24h} follows + unfollows in the last 24h, cap ${s.dailyCap}). Try again later.` : 'Nothing selected.'; return finish('capped'); }

    // Who you interacted with recently (cached for 6 hours).
    let interacted = {};
    if (s.keepInteracted && mode !== 'apply') {
      state.note = `Checking who you interacted with in the last ${s.interactionDays} days. This can take a few minutes the first time…`; render();
      const r = await chrome.runtime.sendMessage({ type: 'GET_INTERACTIONS', me: myHandle() });
      if (!r || r.error || (r.timedOut && !Object.keys(r.counts || {}).length)) { state.note = 'Could not check recent interactions, so nothing was unfollowed. ' + (r?.error || ''); return finish('capped'); }
      interacted = r.counts || {};
      log(`Interactions: ${Object.keys(interacted).length} people from ${r.notifItems} notifications and ${r.myPosts} of your posts${r.timedOut || r.partial ? ' (scan hit its time limit, so older interactions may be missing)' : ''}`);
      state.note = '';
      if (!state.running) return finish('finished');
    }
    // Start from wherever you have scrolled to and only work downwards.
    const startY = window.scrollY;
    const aboveStart = (btn) => btn.getBoundingClientRect().bottom + window.scrollY < startY;

    const visible = followingButtons();
    log(`Found ${visible.length} Following buttons on screen, ${visible.filter((b) => followsYou(rowOf(b))).length} rows say "Follows you"`, visible[0] ? 'FIRST ROW: ' + snippet(rowOf(visible[0])) : 'MAIN: ' + snippet(document.querySelector('[data-testid="primaryColumn"], main')));
    render();

    const target = () => (mode === 'review' ? state.found : state.done);
    let idleScrolls = 0, fails = 0;
    while (state.running && target() < state.limit) {
      if (!onFollowingPage()) { state.note = 'You left the Following page, stopped.'; break; }
      let didSomething = false;

      for (const btn of followingButtons()) {
        if (!state.running || target() >= state.limit) break;
        if (!btn.isConnected || !isFollowingButton(btn)) continue;
        const cell = rowOf(btn);
        const handle = handleOf(cell, btn);
        if (!handle || seen.has(handle)) continue;
        if (aboveStart(btn)) continue; // rows above where you started are left alone
        seen.add(handle);
        didSomething = true;

        if (pick) { if (!pick.has(handle)) continue; }
        else {
          state.checked++;
          if (followsYou(cell)) { state.skippedFollowsYou++; render(); continue; }
          if (whitelist.has(handle)) { log(`@${handle}: on never-unfollow list`); continue; }
          if ((interacted[handle] || 0) >= s.interactionMin) { state.skippedInteracted++; log(`@${handle}: kept, ${interacted[handle]} interactions recently`); render(); continue; }
        }

        if (mode === 'review') {
          const name = txt(cell.querySelector('a[href="/' + handle + '" i] [dir="auto"], a[href] [dir="auto"]')) || handle;
          candidates.push({ handle, name: name.slice(0, 60), avatar: cell.querySelector('img')?.src || '' });
          state.found++; render();
          continue;
        }

        const r = await unfollow(cell, btn, handle);
        if (r === false && ++fails >= 3) { state.note = 'Stopped: X did not show the Unfollow confirm 3 times. Copy the debug log and send it over.'; state.running = false; break; }
        if (r === true) fails = 0;
        if (r === 'limited') { state.note = 'X showed a limit warning. Stopped. Wait a few hours.'; state.running = false; break; }
        if (r) { state.done++; pick?.delete(handle); render(); }
        if (pick && pick.size === 0) break;
        if (state.running && target() < state.limit) await pause(rand(s.unfollowMinDelaySec, s.unfollowMaxDelaySec) * 1000);
      }

      if (!state.running || target() >= state.limit || (pick && pick.size === 0)) break;
      const before = document.documentElement.scrollHeight;
      window.scrollBy({ top: window.innerHeight * 0.9, behavior: 'smooth' });
      await sleep(rand(mode === 'review' ? 900 : 1800, mode === 'review' ? 1500 : 3000));
      if (!didSomething && document.documentElement.scrollHeight === before) {
        if (++idleScrolls >= 4) { state.note = 'Reached the end of your Following list.'; break; }
      } else idleScrolls = 0;
    }
    if (!state.note && mode === 'apply') state.note = `Done. Unfollowed ${state.done} of the accounts you ticked.`;
    if (!state.note && target() >= state.limit && mode === 'auto') state.note = `Run limit reached (${state.limit}). Done for this run.`;
    log(`Run ended (${mode}): ${state.done} unfollowed, ${state.found} listed, ${state.checked} checked, ${state.skippedFollowsYou} follow you, ${state.skippedInteracted} kept for interactions. ${state.note}`);
    if (mode === 'review') { finish('finished'); state.status = 'idle'; render(); window.scrollTo({ top: startY }); await sleep(1200); return showReview(candidates); }
    finish('finished');
  }

  // ---------- review panel ----------
  let panel;
  function showReview(list) {
    panel?.remove();
    panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;right:20px;top:20px;bottom:20px;width:340px;z-index:100000;background:#fff;color:#0f1419;font:14px system-ui;border-radius:16px;box-shadow:0 8px 32px rgba(0,0,0,.4);display:flex;flex-direction:column;overflow:hidden';
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    panel.innerHTML = `
      <div style="padding:14px 16px;border-bottom:1px solid #eff3f4">
        <div style="font:700 17px system-ui">Review before unfollowing</div>
        <div style="color:#536471;margin-top:2px">${list.length ? `${list.length} accounts don't follow you back. Untick anyone you want to keep.` : 'Nobody to unfollow right now.'}</div>
        ${list.length ? '<label style="display:block;margin-top:8px;color:#536471"><input type="checkbox" id="tuf-all" checked> Select all</label>' : ''}
      </div>
      <div id="tuf-list" style="flex:1;overflow:auto;padding:4px 0">${list.map((c) => `
        <label style="display:flex;align-items:center;gap:10px;padding:8px 16px;cursor:pointer">
          <input type="checkbox" data-h="${esc(c.handle)}" checked>
          ${c.avatar ? `<img src="${esc(c.avatar)}" style="width:32px;height:32px;border-radius:50%">` : ''}
          <span style="min-width:0"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</div><div style="color:#536471">@${esc(c.handle)}</div></span>
        </label>`).join('')}</div>
      <div style="padding:12px 16px;border-top:1px solid #eff3f4;display:flex;gap:8px">
        <button id="tuf-cancel" style="flex:1;padding:10px;border-radius:999px;border:1px solid #cfd9de;background:#fff;font-weight:700;cursor:pointer">Close</button>
        ${list.length ? '<button id="tuf-go" style="flex:2;padding:10px;border-radius:999px;border:0;background:#f4212e;color:#fff;font-weight:700;cursor:pointer"></button>' : ''}
      </div>`;
    document.documentElement.appendChild(panel);
    const boxes = () => Array.from(panel.querySelectorAll('#tuf-list input'));
    const go = panel.querySelector('#tuf-go');
    const update = () => { if (go) go.textContent = `Unfollow ${boxes().filter((b) => b.checked).length} selected`; };
    panel.querySelector('#tuf-all')?.addEventListener('change', (e) => { boxes().forEach((b) => (b.checked = e.target.checked)); update(); });
    panel.querySelector('#tuf-list').addEventListener('change', update);
    panel.querySelector('#tuf-cancel').onclick = () => panel.remove();
    if (go) go.onclick = () => {
      const handles = boxes().filter((b) => b.checked).map((b) => b.dataset.h);
      panel.remove();
      if (handles.length) run('apply', handles);
    };
    update();
  }

  // Tells the follow side an unfollow run is going, so the two never run at once.
  function beat() {
    if (!state.running) return;
    chrome.storage.local.set({ unfollowBeat: Date.now() });
    setTimeout(beat, 10000);
  }

  function finish(status) {
    state.running = false;
    chrome.storage.local.set({ unfollowBeat: 0 });
    state.status = status;
    render();
    setTimeout(() => { if (!state.running) { state.status = 'idle'; render(); } }, 20000);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!/^UNFOLLOW_/.test(msg?.type || '')) return false; // the follow side's messages
    if (msg.type === 'UNFOLLOW_START') run(msg.mode === 'review' ? 'review' : 'auto');
    if (msg.type === 'UNFOLLOW_STOP') { if (state.running) { state.running = false; state.note = 'Stopped by you.'; } }
    reply({ ...state, onFollowingPage: onFollowingPage(), version: chrome.runtime.getManifest().version });
    return false;
  });
})();
