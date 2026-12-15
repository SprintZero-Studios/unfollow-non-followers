// Runs only in the background tabs that background.js opens (URL ends with #tuf-scan:<me>:<days>).
// On /notifications it counts people who liked, replied to, reposted, quoted or mentioned you.
// On the search of your own recent posts it counts people you replied to, mentioned or quoted.
(() => {
  const m = location.hash.match(/^#tuf-scan:([a-z0-9_]{1,15}):(\d+)$/i);
  if (!m || window.__tufScan) return;
  window.__tufScan = true;
  const me = m[1].toLowerCase();
  const days = Number(m[2]);
  const cutoff = Date.now() - days * 864e5;
  const isNotif = location.pathname.startsWith('/notifications');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (el) => (el?.innerText || el?.textContent || '').trim();
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const RESERVED = new Set(['home', 'explore', 'notifications', 'messages', 'i', 'settings', 'compose', 'search', 'hashtag']);

  // X shows "2m", "5h", "3d", "Dec 9" or "Dec 9, 2025".
  function itemTime(item) {
    for (const el of item.querySelectorAll('time, a, span, div')) {
      if (el.tagName === 'TIME' && el.getAttribute('datetime')) return Date.parse(el.getAttribute('datetime'));
      if (el.children.length) continue;
      const t = txt(el);
      let r = t.match(/^(\d+)([smhd])$/);
      if (r) return Date.now() - Number(r[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[r[2]];
      r = t.match(/^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?$/);
      if (r && MONTHS.includes(r[1].toLowerCase())) {
        const now = new Date();
        const d = new Date(r[3] ? Number(r[3]) : now.getFullYear(), MONTHS.indexOf(r[1].toLowerCase()), Number(r[2]));
        if (!r[3] && d > now) d.setFullYear(d.getFullYear() - 1);
        return d.getTime();
      }
    }
    return null;
  }
  const handlesIn = (item) => new Set(Array.from(item.querySelectorAll('a[href^="/"]'))
    .map((a) => a.getAttribute('href'))
    .filter((h) => /^\/[A-Za-z0-9_]{1,15}$/.test(h))
    .map((h) => h.slice(1).toLowerCase())
    .filter((h) => h !== me && !RESERVED.has(h)));

  async function scan() {
    const counts = {};
    const seen = new Set();
    let items = 0, idle = 0, old = 0;
    await sleep(3500);
    const deadline = Date.now() + 280000; // Chrome slows hidden tabs down hard after 5 minutes
    let partial = false;
    for (let i = 0; i < 300 && idle < 5 && old < 6; i++) {
      if (Date.now() > deadline) { partial = true; break; }
      let fresh = 0;
      for (const item of document.querySelectorAll('main section ul > li[data-index], main [data-testid="cellInnerDiv"]')) {
        const key = (item.querySelector('[data-href]')?.getAttribute('data-href') || '') + '|' + txt(item).slice(0, 120);
        if (seen.has(key)) continue;
        seen.add(key);
        fresh++;
        const t = itemTime(item);
        if (t !== null && t < cutoff) { old++; continue; }
        const text = txt(item);
        if (isNotif) {
          if (/followed you/i.test(text)) continue;
          // only notifications about you or your posts
          const aboutMe = Array.from(item.querySelectorAll('a[href]')).some((a) => new RegExp(`^/${me}(/status/|$)`, 'i').test(a.getAttribute('href')));
          if (!aboutMe) continue;
        }
        items++;
        for (const h of handlesIn(item)) counts[h] = (counts[h] || 0) + 1;
      }
      idle = fresh ? 0 : idle + 1;
      window.scrollBy(0, window.innerHeight * 1.5);
      await sleep(1100);
    }
    chrome.runtime.sendMessage({ type: 'SCAN_RESULT', result: { counts, items, partial } });
  }
  scan();
})();
