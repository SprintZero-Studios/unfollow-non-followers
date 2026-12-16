const $ = (id) => document.getElementById(id);
const fields = ['dailyCap',
  'followDailyCap', 'followMinDelaySec', 'followMaxDelaySec', 'batchSize', 'breakMinMin', 'breakMaxMin', 'minLikes', 'feedScrolls', 'authorsPerScan', 'perAuthorMax', 'revisitDays',
  'maxPerRun', 'unfollowMinDelaySec', 'unfollowMaxDelaySec', 'interactionMin', 'interactionDays'];
const handles = (text) => text.split(/[\s,]+/).map((h) => h.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);

async function load() {
  const s = await getSettings();
  fields.forEach((f) => ($(f).value = s[f]));
  $('skipAuthors').value = s.skipAuthors.join('\n');
  $('whitelist').value = s.whitelist.join('\n');
  $('keepInteracted').checked = s.keepInteracted;
  const [follows, unfollows, { visited = {} }] = await Promise.all([getFollowLog(), getLog(), chrome.storage.local.get('visited')]);
  $('hist').textContent = `${follows.length} followed in total, ${await followsLast24h()} in the last 24 hours. ` +
    `${unfollows.length} unfollowed in total, ${await countLast24h()} in the last 24 hours. ${Object.keys(visited).length} authors visited.`;
}

$('save').onclick = async () => {
  const s = Object.fromEntries(fields.map((f) => [f, Number($(f).value)]));
  s.skipAuthors = handles($('skipAuthors').value);
  s.whitelist = handles($('whitelist').value);
  s.keepInteracted = $('keepInteracted').checked;
  await chrome.storage.sync.set(s);
  await chrome.storage.local.remove('interactions'); // rescan with the new settings
  load(); // getSettings clamps anything out of range, and the form shows the clamped values
  $('saved').textContent = 'Saved';
  setTimeout(() => ($('saved').textContent = ''), 1500);
};

function download(name, header, rows) {
  const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
  Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }).click();
}
$('exportFollow').onclick = async () => download('followed.csv', 'handle,profile,found_via,followed_at',
  (await getFollowLog()).map((e) => `${e.handle},https://x.com/${e.handle},${e.from || ''},${new Date(e.at).toISOString()}`));
$('exportUnfollow').onclick = async () => download('unfollowed.csv', 'handle,profile,unfollowed_at',
  (await getLog()).map((e) => `${e.handle},https://x.com/${e.handle},${new Date(e.at).toISOString()}`));

$('clearVisited').onclick = async () => {
  if (!confirm('Forget which authors were already visited? Their followers lists can then be opened again.')) return;
  await chrome.storage.local.set({ visited: {} });
  load();
};
$('clear').onclick = async () => {
  if (!confirm('Clear the unfollow history? Unfollows then stop counting toward the daily cap.')) return;
  await chrome.storage.local.set({ unfollowLog: [] });
  load();
};

load();
