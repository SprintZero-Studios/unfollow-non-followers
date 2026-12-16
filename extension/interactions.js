// The unfollow side's interaction scan: opens your Notifications and a search of your own recent posts in
// background tabs, lets scanner.js count who you interacted with, then closes the tabs. Results are cached for 6 hours.
// Loaded by background.js.

const CACHE_MS = 6 * 60 * 60 * 1000;
const pending = new Map(); // tabId -> resolve

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'SCAN_RESULT' && sender.tab && pending.has(sender.tab.id)) {
    pending.get(sender.tab.id)(msg.result);
    pending.delete(sender.tab.id);
    chrome.tabs.remove(sender.tab.id).catch(() => {});
    return false;
  }
  if (msg.type === 'GET_INTERACTIONS') {
    getInteractions(msg.me, !!msg.force).then(reply, (e) => reply({ error: String(e) }));
    return true;
  }
  return false;
});

function scanTab(url) {
  return new Promise(async (resolve) => {
    const tab = await chrome.tabs.create({ url, active: false });
    const timer = setTimeout(() => { if (pending.has(tab.id)) { pending.delete(tab.id); chrome.tabs.remove(tab.id).catch(() => {}); resolve({ counts: {}, items: 0, timedOut: true }); } }, 420000); // busy accounts can take a few minutes to scroll back a week
    pending.set(tab.id, (r) => { clearTimeout(timer); resolve(r); });
  });
}

async function getInteractions(me, force) {
  me = (me || '').toLowerCase();
  const s = await getSettings();
  const { interactions } = await chrome.storage.local.get('interactions');
  if (!force && interactions && interactions.me === me && interactions.days === s.interactionDays && Date.now() - interactions.at < CACHE_MS) return interactions;

  const since = new Date(Date.now() - s.interactionDays * 864e5).toISOString().slice(0, 10);
  const tag = `#tuf-scan:${me}:${s.interactionDays}`;
  const [notif, mine] = await Promise.all([
    scanTab(`https://x.com/notifications${tag}`),
    scanTab(`https://x.com/search?q=${encodeURIComponent(`from:${me} since:${since}`)}&f=live${tag}`),
  ]);
  const counts = {};
  for (const src of [notif.counts, mine.counts]) for (const [h, n] of Object.entries(src || {})) counts[h] = (counts[h] || 0) + n;
  const result = { me, at: Date.now(), days: s.interactionDays, counts, notifItems: notif.items, myPosts: mine.items, timedOut: !!(notif.timedOut || mine.timedOut), partial: !!(notif.partial || mine.partial) };
  if (!result.timedOut) await chrome.storage.local.set({ interactions: result });
  return result;
}
