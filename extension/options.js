const $ = (id) => document.getElementById(id);
const fields = ['maxPerRun', 'minDelaySec', 'maxDelaySec', 'dailyCap', 'interactionMin', 'interactionDays'];

async function load() {
  const s = await getSettings();
  fields.forEach((f) => ($(f).value = s[f]));
  $('whitelist').value = s.whitelist.join('\n');
  $('keepInteracted').checked = s.keepInteracted;
  const log = await getLog();
  $('hist').textContent = `${log.length} unfollowed in total, ${await countLast24h()} in the last 24 hours.`;
}

$('save').onclick = async () => {
  const s = Object.fromEntries(fields.map((f) => [f, Number($(f).value)]));
  s.maxPerRun = Math.min(HARD_MAX_PER_RUN, Math.max(1, s.maxPerRun || HARD_MAX_PER_RUN));
  s.whitelist = $('whitelist').value.split(/[\s,]+/).map((h) => h.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
  s.keepInteracted = $('keepInteracted').checked;
  await chrome.storage.sync.set(s);
  await chrome.storage.local.remove('interactions'); // rescan with the new settings
  $('saved').textContent = 'Saved';
  setTimeout(() => ($('saved').textContent = ''), 1500);
  load();
};

$('export').onclick = async () => {
  const rows = (await getLog()).map((e) => `${e.handle},https://x.com/${e.handle},${new Date(e.at).toISOString()}`);
  const blob = new Blob([['handle,profile,unfollowed_at', ...rows].join('\n')], { type: 'text/csv' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'unfollowed.csv' });
  a.click();
};

$('clear').onclick = async () => {
  if (!confirm('Clear the unfollow history? The daily cap count resets too.')) return;
  await chrome.storage.local.set({ unfollowLog: [] });
  load();
};

load();
