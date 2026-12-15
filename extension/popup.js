const $ = (id) => document.getElementById(id);

async function tab() { return (await chrome.tabs.query({ active: true, currentWindow: true }))[0]; }
async function send(type, extra = {}) {
  const t = await tab();
  if (!t || !/^https:\/\/(x|twitter)\.com\//.test(t.url || '')) return null;
  try { return await chrome.tabs.sendMessage(t.id, { type, ...extra }); } catch { return null; }
}

async function refresh() {
  const s = await getSettings();
  $('max').textContent = s.maxPerRun;
  const st = await send('PING');
  const used = await countLast24h();
  let text;
  const ver = chrome.runtime.getManifest().version;
  if (!st) text = 'Reload the x.com tab (Cmd+R), then open this again.';
  else if (st.version !== ver) { $('status').textContent = `The X tab is still running an old copy of the extension. Reload the x.com tab (Cmd+R), then open this again.`; $('review').disabled = $('go').disabled = true; $('stop').disabled = !st.running; return; }
  else if (!st.onFollowingPage && !st.running) text = 'Go to your profile > Following first.';
  else if (st.running) text = (st.note ? st.note + '\n' : '') + `${st.mode === 'review' ? 'Listing' : 'Unfollowed'}: ${st.mode === 'review' ? st.found : st.done} / ${st.limit}\nChecked ${st.checked}: ${st.skippedFollowsYou} follow you, ${st.skippedInteracted} kept for interactions.`;
  else text = st.note || 'Ready.';
  $('status').textContent = `${text}\nUnfollowed in the last 24h: ${used} (daily cap ${s.dailyCap})`;
  const busy = !!st?.running;
  $('review').disabled = $('go').disabled = busy || !st?.onFollowingPage;
  $('stop').disabled = !busy;
}

$('review').onclick = () => send('START', { mode: 'review' }).then(() => window.close());
$('go').onclick = () => send('START', { mode: 'auto' }).then(refresh);
$('stop').onclick = () => send('STOP').then(refresh);
$('opts').onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
$('copylog').onclick = async (e) => {
  e.preventDefault();
  const { lastRun } = await chrome.storage.local.get('lastRun');
  const text = lastRun ? `Run at ${new Date(lastRun.at).toString()} (${lastRun.mode || 'auto'})\n` + lastRun.lines.join('\n') : 'No run recorded yet.';
  await navigator.clipboard.writeText(text);
  $('copied').textContent = 'Copied';
  setTimeout(() => ($('copied').textContent = ''), 1500);
};
refresh();
setInterval(refresh, 1000);
