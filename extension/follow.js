// The follow side. Runs on x.com. Asks the background worker what to do on this page, does it, and reports back.
// It never decides on its own to follow anyone: the worker owns the run, the counts and the limits.
(() => {
  if (window.__xvfLoaded) return;
  window.__xvfLoaded = true;

  let active = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pause = async (ms) => { const end = Date.now() + ms; while (active && Date.now() < end) await sleep(250); };
  const txt = (el) => (el?.innerText || el?.textContent || '').trim();
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
  const RESERVED = new Set(['home', 'explore', 'notifications', 'messages', 'i', 'settings', 'compose', 'search', 'hashtag', 'jobs', 'premium_sign_up', 'communities', 'lists']);
  const HANDLE_PATH = /^\/([A-Za-z0-9_]{1,15})$/;

  // ---------- on-page badge ----------
  const badge = document.createElement('div');
  badge.style.cssText = 'position:fixed;right:20px;bottom:80px;z-index:99999;background:#0f1419;color:#fff;font:600 13px system-ui;padding:10px 14px;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.35);display:none;max-width:280px;line-height:1.4';
  document.documentElement.appendChild(badge);
  function show(title, detail) {
    badge.style.display = title ? 'block' : 'none';
    badge.textContent = '';
    const t = document.createElement('div'); t.textContent = title || '';
    const d = document.createElement('div'); d.style.cssText = 'font-weight:400;opacity:.85;margin-top:2px'; d.textContent = detail || '';
    badge.append(t, d);
  }

  async function waitFor(fn, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(300); }
    return null;
  }

  // X shows a toast or a sheet when you hit a limit or look automated. Stop on any of them.
  const LIMIT_RE = /limit|unable to follow|try again later|too many|something went wrong|automated|suspicious|temporarily/i;
  function limitMessage() {
    for (const el of document.querySelectorAll('[data-testid="toast"], [role="alert"], [role="alertdialog"], [role="dialog"], [data-testid="sheetDialog"]')) {
      const t = txt(el);
      if (t && LIMIT_RE.test(t)) return t.replace(/\s+/g, ' ');
    }
    return '';
  }

  // ---------- feed pass ----------
  function num(s) {
    const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*([KkMm])?/);
    if (!m) return 0;
    return Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1));
  }
  function metrics(article) {
    const out = { replies: 0, reposts: 0, likes: 0, views: 0 };
    // Older design: one aria-label like "12 replies, 34 reposts, 567 likes, 8 bookmarks, 12345 views"
    const label = article.querySelector('[role="group"][aria-label]')?.getAttribute('aria-label') || '';
    for (const m of label.replace(/,(?=\d)/g, '').matchAll(/([\d.]+\s*[KkMm]?)\s+(repl|repost|like|view)/gi)) {
      const k = m[2].toLowerCase();
      out[k === 'repl' ? 'replies' : k + 's'] = num(m[1]);
    }
    if (out.likes || out.views) return out;
    // Fallback: the numbers printed on each button
    const btn = (id) => num(txt(article.querySelector(`[data-testid="${id}"], [data-testid="un${id}"]`)));
    out.replies = btn('reply'); out.reposts = btn('retweet'); out.likes = btn('like');
    out.views = num(article.querySelector('a[href$="/analytics"]')?.getAttribute('aria-label') || txt(article.querySelector('a[href$="/analytics"]')));
    return out;
  }
  function authorOf(article) {
    const a = article.querySelector('[data-testid="User-Name"] a[href^="/"]') ||
      Array.from(article.querySelectorAll('a[href^="/"]')).find((x) => !x.closest('[data-testid="socialContext"]') && HANDLE_PATH.test(x.getAttribute('href')) && !RESERVED.has(x.getAttribute('href').slice(1).toLowerCase()));
    const m = (a?.getAttribute('href') || '').match(HANDLE_PATH);
    return m ? m[1] : '';
  }
  function isAd(article) {
    const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
    if (cell.querySelector('[data-testid="placementTracking"]')) return true;
    return Array.from(article.querySelectorAll('span')).some((s) => s.children.length === 0 && /^(ad|promoted)$/i.test(txt(s)));
  }
  function me() {
    const h = document.querySelector('a[data-testid="AppTabBar_Profile_Link"], nav a[aria-label="Profile"]')?.getAttribute('href') || '';
    return (h.match(HANDLE_PATH)?.[1] || '').toLowerCase();
  }

  async function scanFeed(s) {
    show('Reading your feed', 'Looking for busy posts…');
    const first = await waitFor(() => document.querySelector('article'), 25000);
    if (!first) return send({ type: 'FOLLOW_PAGE_ERROR', text: 'the home feed did not load. Check that you are logged in to X in this tab.' });
    await sleep(rand(1500, 3000));
    const mine = me();
    const authors = new Map();
    const seenPosts = new Set();
    for (let i = 0; i < s.feedScrolls && active; i++) {
      for (const article of document.querySelectorAll('article')) {
        const link = article.querySelector('a[href*="/status/"] time')?.closest('a')?.getAttribute('href') || '';
        const key = link || txt(article).slice(0, 80);
        if (seenPosts.has(key)) continue;
        seenPosts.add(key);
        if (isAd(article)) continue;
        const handle = authorOf(article);
        if (!handle || handle.toLowerCase() === mine) continue;
        const m = metrics(article);
        if (m.likes < s.minLikes) continue;
        const score = m.likes + 2 * m.reposts + m.replies + m.views / 100;
        const prev = authors.get(handle.toLowerCase());
        if (!prev || prev.score < score) authors.set(handle.toLowerCase(), { handle, score, likes: m.likes, views: m.views });
      }
      show('Reading your feed', `${seenPosts.size} posts read, ${authors.size} busy authors so far`);
      window.scrollBy({ top: window.innerHeight * rand(0.8, 1.2), behavior: 'smooth' });
      await pause(rand(1800, 3500));
    }
    if (!active) return;
    const ranked = [...authors.values()].sort((a, b) => b.score - a.score);
    show('Feed read', `${ranked.length} busy authors found`);
    await send({ type: 'FOLLOW_FEED_RESULT', authors: ranked, posts: seenPosts.size });
  }

  // ---------- follow pass ----------
  const rowOf = (b) => b.closest('[data-testid="UserCell"], [data-testid="cellInnerDiv"], li[data-index]');
  function isFollowButton(b) {
    if (b.closest('[role="tablist"], [role="dialog"]')) return false;
    const id = b.getAttribute('data-testid') || '';
    if (/-follow$/.test(id)) return true;
    if (/-(unfollow|cancel)$/.test(id)) return false;
    if (/^follow( back)? @/i.test(b.getAttribute('aria-label') || '')) return true;
    return /^follow( back)?$/i.test(txt(b));
  }
  function alreadyFollowing(row) {
    return !!row && Array.from(row.querySelectorAll('button, [role="button"]')).some((b) =>
      /-(unfollow|cancel)$/.test(b.getAttribute('data-testid') || '') ||
      /^(following|unfollow|pending|cancel)\b/i.test(b.getAttribute('aria-label') || '') ||
      /^(following|pending)$/i.test(txt(b)));
  }
  function handleOf(row, btn) {
    const m = (btn.getAttribute('aria-label') || '').match(/@([A-Za-z0-9_]{1,15})/);
    if (m) return m[1];
    const h = Array.from(row.querySelectorAll('a[href^="/"]')).map((a) => a.getAttribute('href')).find((x) => HANDLE_PATH.test(x) && !RESERVED.has(x.slice(1).toLowerCase()));
    return h ? h.slice(1) : '';
  }
  // X recycles rows while you scroll, so after a click look the person up again by handle.
  function followedNow(handle, row) {
    if (alreadyFollowing(row)) return true;
    const h = handle.toLowerCase();
    return Array.from(document.querySelectorAll('[data-testid="UserCell"], [data-testid="cellInnerDiv"], li[data-index]'))
      .some((r) => (Array.from(r.querySelectorAll('a[href^="/"]')).map((x) => x.getAttribute('href') || '').find((x) => HANDLE_PATH.test(x)) || '').toLowerCase() === '/' + h && alreadyFollowing(r));
  }
  function followButtons() {
    const root = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main') || document.body;
    return Array.from(root.querySelectorAll('button, [role="button"]')).filter((b) => isFollowButton(b) && rowOf(b));
  }

  async function followList(author, s) {
    const label = `Following @${author}'s verified followers`;
    show(label, 'Waiting for the list…');
    const loaded = await waitFor(() => document.querySelector('[data-testid="UserCell"], [data-testid="emptyState"]') || (followButtons().length ? true : null), 25000);
    if (!active) return;
    if (!loaded || document.querySelector('[data-testid="emptyState"]')) return send({ type: 'FOLLOW_LIST_DONE', author, reason: 'no verified followers shown' });
    await sleep(rand(1500, 3000));

    const seen = new Set();
    const mine = me();
    let followed = 0, misses = 0, idle = 0;
    while (active) {
      const btn = followButtons().find((b) => { const r = rowOf(b); return b.isConnected && !alreadyFollowing(r) && !seen.has(handleOf(r, b).toLowerCase()); });
      if (!btn) {
        const before = document.documentElement.scrollHeight;
        window.scrollBy({ top: window.innerHeight * 0.9, behavior: 'smooth' });
        await pause(rand(1800, 3000));
        if (document.documentElement.scrollHeight === before && ++idle >= 4) return send({ type: 'FOLLOW_LIST_DONE', author, reason: `end of list, ${followed} followed` });
        continue;
      }
      idle = 0;
      const row = rowOf(btn);
      const handle = handleOf(row, btn);
      seen.add(handle.toLowerCase());
      if (!handle || handle.toLowerCase() === mine || handle.toLowerCase() === author.toLowerCase()) continue;

      btn.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await pause(rand(700, 1600));
      if (!active) return;
      btn.click();
      const stuck = await waitFor(() => followedNow(handle, row) || (limitMessage() ? 'limit' : null), 5000);
      const warning = limitMessage();
      if (warning) return send({ type: 'FOLLOW_LIMIT_HIT', text: warning });
      if (!stuck) {
        if (++misses >= 3) return send({ type: 'FOLLOW_PAGE_ERROR', text: 'three Follow clicks in a row did not take. X may have changed its page, or is quietly blocking follows.' });
        continue;
      }
      misses = 0;
      followed++;
      show(label, `${followed} followed here. Last: @${handle}`);
      const r = await send({ type: 'FOLLOW_FOLLOWED', handle });
      if (!r?.continue) {
        if (r?.reason === 'author') return send({ type: 'FOLLOW_LIST_DONE', author, reason: `per-author limit reached, ${followed} followed` });
        show('', '');
        return; // break, daily cap or stop: the worker takes it from here
      }
      await pause(rand(s.followMinDelaySec, s.followMaxDelaySec) * 1000);
    }
  }

  // ---------- wiring ----------
  async function begin() {
    const task = await send({ type: 'FOLLOW_HELLO', url: location.href });
    if (!task || task.type === 'IDLE') return;
    active = true;
    const beat = setInterval(() => send({ type: 'FOLLOW_HEARTBEAT' }), 30000);
    try {
      if (task.type === 'SCAN_FEED') await scanFeed(task.settings);
      if (task.type === 'FOLLOW_LIST') await followList(task.author, task.settings);
    } catch (e) {
      await send({ type: 'FOLLOW_PAGE_ERROR', text: 'the page script failed: ' + String(e).slice(0, 200) });
    } finally {
      clearInterval(beat);
      active = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'FOLLOW_STOP_PAGE') { active = false; show('Stopped', ''); setTimeout(() => show('', ''), 4000); }
  });
  begin();
})();
