const $ = (id) => document.getElementById(id);

// ---------- tabs ----------
async function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + name));
  await chrome.storage.local.set({ popupTab: name });
}
document.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

// ---------- follow ----------
const PHASE = { feed: 'Reading the feed', follow: 'Following', break: 'On a break', idle: 'Not running' };

async function refreshFollow(busyUnfollowing) {
  const st = await chrome.runtime.sendMessage({ type: 'FOLLOW_STATE' }).catch(() => null);
  if (!st) { $('fstatus').textContent = 'The extension is starting up. Open this again in a moment.'; return; }
  const { run, used, cap, actions, sharedCap, activity } = st;
  $('fcount').textContent = `${used} / ${cap} follows in the last 24 hours`;
  const lines = [run.running ? PHASE[run.phase] || run.phase : 'Not running'];
  if (run.running && run.current) lines.push(`Source: @${run.current}`);
  if (run.queue?.length) lines.push(`Queued: ${run.queue.slice(0, 6).map((h) => '@' + h).join(', ')}${run.queue.length > 6 ? '…' : ''}`);
  if (!run.running && busyUnfollowing) lines.push('An unfollow run is going. Follow can start once it finishes.');
  if (run.note) lines.push(run.note);
  $('fstatus').textContent = lines.join('\n');
  $('flog').textContent = activity.slice().reverse().join('\n');
  $('fgo').disabled = run.running || used >= cap || actions >= sharedCap || busyUnfollowing;
  $('fstop').disabled = !run.running;
}

$('fgo').onclick = async () => { $('fgo').disabled = true; await chrome.runtime.sendMessage({ type: 'FOLLOW_START' }); refresh(); };
$('fstop').onclick = async () => { await chrome.runtime.sendMessage({ type: 'FOLLOW_STOP' }); refresh(); };

// ---------- unfollow ----------
async function tab() { return (await chrome.tabs.query({ active: true, currentWindow: true }))[0]; }
async function send(type, extra = {}) {
  const t = await tab();
  if (!t || !/^https:\/\/(x|twitter)\.com\//.test(t.url || '')) return null;
  try { return await chrome.tabs.sendMessage(t.id, { type, ...extra }); } catch { return null; }
}

async function refreshUnfollow(s, busyFollowing) {
  $('max').textContent = s.maxPerRun;
  const st = await send('UNFOLLOW_PING');
  let text;
  const ver = chrome.runtime.getManifest().version;
  if (!st) text = 'Reload the x.com tab (Cmd+R), then open this again.';
  else if (st.version !== ver) { $('status').textContent = `The X tab is still running an old copy of the extension. Reload the x.com tab (Cmd+R), then open this again.`; $('review').disabled = $('go').disabled = true; $('stop').disabled = !st.running; return; }
  else if (st.running) text = (st.note ? st.note + '\n' : '') + `${st.mode === 'review' ? 'Listing' : 'Unfollowed'}: ${st.mode === 'review' ? st.found : st.done} / ${st.limit}\nChecked ${st.checked}: ${st.skippedFollowsYou} follow you, ${st.skippedInteracted} kept for interactions.`;
  else if (busyFollowing) text = 'A follow run is going. Stop it in the Follow tab before unfollowing.';
  else if (!st.onFollowingPage) text = 'Go to your profile > Following first.';
  else text = st.note || 'Ready.';
  $('status').textContent = `${text}\nUnfollowed in the last 24h: ${await countLast24h()}`;
  const busy = !!st?.running;
  $('review').disabled = $('go').disabled = busy || busyFollowing || !st?.onFollowingPage;
  $('stop').disabled = !busy;
}

$('review').onclick = () => send('UNFOLLOW_START', { mode: 'review' }).then(() => window.close());
$('go').onclick = () => send('UNFOLLOW_START', { mode: 'auto' }).then(refresh);
$('stop').onclick = () => send('UNFOLLOW_STOP').then(refresh);
$('copylog').onclick = async (e) => {
  e.preventDefault();
  const { lastRun } = await chrome.storage.local.get('lastRun');
  const text = lastRun ? `Run at ${new Date(lastRun.at).toString()} (${lastRun.mode || 'auto'})\n` + lastRun.lines.join('\n') : 'No run recorded yet.';
  await navigator.clipboard.writeText(text);
  $('copied').textContent = 'Copied';
  setTimeout(() => ($('copied').textContent = ''), 1500);
};

// ---------- both ----------
$('opts').onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };

async function refresh() {
  const [s, actions, busyUnfollowing, busyFollowing] = await Promise.all([getSettings(), actionsLast24h(), unfollowBusy(), followBusy()]);
  $('shared').textContent = `Follows + unfollows in the last 24 hours: ${actions} / ${s.dailyCap} (shared daily cap)`;
  await Promise.all([refreshFollow(busyUnfollowing), refreshUnfollow(s, busyFollowing)]);
}

(async () => {
  const { popupTab } = await chrome.storage.local.get('popupTab');
  await showTab(popupTab === 'follow' ? 'follow' : 'unfollow');
  refresh();
  setInterval(refresh, 1000);
})();
