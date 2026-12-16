// The follow side. Runs the whole loop in one x.com tab:
//   feed pass:   /home is read, busy posts are ranked, and their authors are queued
//   follow pass: /<author>/verified_followers is opened and content.js follows people there
// then back to the feed. Pacing, batches, breaks, the daily cap and stopping all live here,
// so a page reload or a crashed tab never loses count.
// Loaded by background.js. Every message it answers starts with FOLLOW_, so it never answers the unfollow side's messages.

const HOME = 'https://x.com/home';
const RESUME_ALARM = 'xvf-resume';
const WATCH_ALARM = 'xvf-watch';
const STALL_MS = 4 * 60 * 1000;

const IDLE_RUN = { running: false, phase: 'idle', tabId: null, queue: [], current: null, batchCount: 0, followedHere: 0, emptyScans: 0, stalls: 0, breakUntil: 0, lastSeen: 0, note: '' };

// ---------- state, with one writer at a time ----------
let chain = Promise.resolve();
function locked(fn) {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}
async function getRun() {
  const { run } = await chrome.storage.local.get('run');
  return { ...IDLE_RUN, ...(run || {}) };
}
const setRun = (run) => chrome.storage.local.set({ run });

async function log(line) {
  const { activity = [] } = await chrome.storage.local.get('activity');
  activity.push(`${new Date().toLocaleTimeString()} ${line}`);
  console.log('[verified-follow]', line);
  await chrome.storage.local.set({ activity: activity.slice(-200) });
}

const rand = (a, b) => a + Math.random() * (b - a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const followersUrl = (h) => `https://x.com/${h}/verified_followers`;

async function tabAlive(id) {
  if (id == null) return false;
  try { await chrome.tabs.get(id); return true; } catch { return false; }
}

// Wait a few human seconds, then load the next page in the run's tab.
async function go(run, url) {
  await setRun(run);
  await sleep(rand(3000, 8000));
  const now = await getRun();
  if (!now.running || now.tabId !== run.tabId) return;
  if (!(await tabAlive(run.tabId))) return stopNow('The X tab was closed, so the run stopped.');
  await chrome.tabs.update(run.tabId, { url });
}

// stopNow is for code already holding the lock; stop() is for everything else.
async function stopNow(note) {
  const run = await getRun();
  if (run.running && run.tabId != null) chrome.tabs.sendMessage(run.tabId, { type: 'FOLLOW_STOP_PAGE' }).catch(() => {});
  await chrome.alarms.clear(RESUME_ALARM);
  await chrome.alarms.clear(WATCH_ALARM);
  // keep the queue, so the next Start carries on with the same authors
  await setRun({ ...IDLE_RUN, queue: run.current ? [run.current, ...run.queue] : run.queue, note: note || 'Stopped.' });
  await log(note || 'Stopped.');
}
const stop = (note) => locked(() => stopNow(note));

// Move to the next author in the queue, or back to the feed when the queue is empty.
async function next(run) {
  run.followedHere = 0;
  if (run.queue.length) {
    run.current = run.queue.shift();
    run.phase = 'follow';
    run.note = `Opening @${run.current}'s verified followers (${run.queue.length} more queued).`;
    await log(run.note);
    return go(run, followersUrl(run.current));
  }
  run.current = null;
  run.phase = 'feed';
  run.note = 'Reading your feed for busy posts.';
  await log(run.note);
  return go(run, HOME);
}

async function takeBreak(run, minutes, why) {
  run.phase = 'break';
  run.breakUntil = Date.now() + minutes * 60000;
  run.note = `${why} Resuming at ${new Date(run.breakUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
  await setRun(run);
  await chrome.alarms.create(RESUME_ALARM, { when: run.breakUntil });
  await log(run.note);
}

// ---------- start ----------
async function start() {
  return locked(async () => {
    const s = await getSettings();
    const capNote = await capReached(s);
    if (capNote) {
      const run = { ...IDLE_RUN, queue: (await getRun()).queue, note: `${capNote} Try again later.` };
      await setRun(run);
      return run;
    }
    if (await unfollowBusy()) {
      const run = { ...(await getRun()), note: 'An unfollow run is going. Start following once it has finished.' };
      if (!run.running) await setRun(run);
      return run;
    }
    const used = await followsLast24h();
    let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/(x|twitter)\.com\//.test(tab.url || '')) {
      [tab] = await chrome.tabs.query({ url: ['https://x.com/*', 'https://twitter.com/*'] });
    }
    if (!tab) tab = await chrome.tabs.create({ url: 'about:blank', active: true });

    const old = await getRun();
    if (old.running && (await tabAlive(old.tabId))) return old;
    // a stopped run keeps its queue, so a restart carries on with the same authors
    const run = { ...IDLE_RUN, running: true, tabId: tab.id, lastSeen: Date.now(), queue: old.queue };
    await chrome.alarms.clear(RESUME_ALARM);
    await chrome.alarms.create(WATCH_ALARM, { periodInMinutes: 1 });
    await log(`Run started. ${used} follows in the last 24 hours (follow cap ${s.followDailyCap}), ${await actionsLast24h()} follows + unfollows (shared cap ${s.dailyCap}).`);
    next(run); // not awaited: the popup gets its answer right away
    return run;
  });
}

// Either cap reached? Returns the reason, or ''.
async function capReached(s) {
  const follows = await followsLast24h();
  if (follows >= s.followDailyCap) return `${follows} follows in the last 24 hours, which is your follow cap of ${s.followDailyCap}.`;
  const actions = await actionsLast24h();
  if (actions >= s.dailyCap) return `${actions} follows + unfollows in the last 24 hours, which is the shared daily cap of ${s.dailyCap}.`;
  return '';
}

// ---------- what the page should do ----------
async function taskFor(run, tabId, url) {
  if (!run.running || tabId !== run.tabId || run.phase === 'break') return { type: 'IDLE' };
  const path = new URL(url).pathname.toLowerCase().replace(/\/$/, '');
  const s = await getSettings();
  if (run.phase === 'feed' && path === '/home') return { type: 'SCAN_FEED', settings: s };
  if (run.phase === 'follow' && run.current && path === `/${run.current.toLowerCase()}/verified_followers`) {
    return { type: 'FOLLOW_LIST', author: run.current, settings: s };
  }
  return { type: 'IDLE' };
}

async function onFeedResult(run, msg) {
  const s = await getSettings();
  const { visited = {} } = await chrome.storage.local.get('visited');
  const cutoff = Date.now() - s.revisitDays * 864e5;
  const skip = new Set(s.skipAuthors);
  const fresh = (msg.authors || []).filter((a) => !skip.has(a.handle.toLowerCase()) && !((visited[a.handle.toLowerCase()] || 0) > cutoff));
  await log(`Feed pass: ${msg.posts || 0} posts read, ${(msg.authors || []).length} busy authors, ${fresh.length} not visited recently.`);
  if (!fresh.length) {
    run.emptyScans++;
    if (run.emptyScans >= 3) return stopNow('Stopped: three feed passes in a row found no new busy posts. Try again later, or lower "minimum likes" in Settings.');
    return takeBreak(run, 10, 'No new busy posts in the feed yet.');
  }
  run.emptyScans = 0;
  run.queue = fresh.slice(0, s.authorsPerScan).map((a) => a.handle);
  await log(`Queued: ${run.queue.map((h) => '@' + h).join(', ')}`);
  return next(run);
}

async function onFollowed(run, msg) {
  const s = await getSettings();
  const followLog = await getFollowLog();
  followLog.push({ handle: msg.handle, from: run.current, at: Date.now() });
  await chrome.storage.local.set({ followLog: followLog.slice(-5000) });
  run.batchCount++;
  run.followedHere++;
  const used = await followsLast24h();
  await log(`Followed @${msg.handle} (from @${run.current}). ${used} in the last 24 hours.`);
  const capNote = await capReached(s);
  if (capNote) {
    await setRun(run);
    await stopNow(`Done for today. ${capNote}`);
    return { continue: false };
  }
  if (run.batchCount >= s.batchSize) {
    run.batchCount = 0;
    run.queue.unshift(run.current); // come back to this author after the break
    run.followedHere = 0;
    await takeBreak(run, Math.round(rand(s.breakMinMin, s.breakMaxMin)), `Batch of ${s.batchSize} done, taking a break.`);
    return { continue: false };
  }
  if (run.followedHere >= s.perAuthorMax) { await setRun(run); return { continue: false, reason: 'author' }; }
  await setRun(run);
  return { continue: true };
}

async function onListDone(run, msg) {
  if (run.phase !== 'follow' || msg.author?.toLowerCase() !== run.current?.toLowerCase()) return;
  const { visited = {} } = await chrome.storage.local.get('visited');
  visited[run.current.toLowerCase()] = Date.now();
  for (const [h, t] of Object.entries(visited)) if (Date.now() - t > 90 * 864e5) delete visited[h];
  await chrome.storage.local.set({ visited });
  await log(`@${run.current}: ${msg.reason}`);
  return next(run);
}

// ---------- messages ----------
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (typeof msg?.type !== 'string' || !msg.type.startsWith('FOLLOW_')) return false; // not ours
  const tabId = sender.tab?.id;
  const handle = async () => {
    if (msg.type === 'FOLLOW_START') return start();
    if (msg.type === 'FOLLOW_STOP') { await stop('Stopped by you.'); return getRun(); }
    if (msg.type === 'FOLLOW_STATE') {
      const [run, used, actions, s, { activity = [] }] = await Promise.all([getRun(), followsLast24h(), actionsLast24h(), getSettings(), chrome.storage.local.get('activity')]);
      return { run, used, cap: s.followDailyCap, actions, sharedCap: s.dailyCap, activity: activity.slice(-12) };
    }
    return locked(async () => {
      const run = await getRun();
      if (!run.running || tabId !== run.tabId) return { type: 'IDLE', continue: false };
      run.lastSeen = Date.now();
      run.stalls = 0;
      switch (msg.type) {
        case 'FOLLOW_HELLO': await setRun(run); return taskFor(run, tabId, sender.tab.url || msg.url);
        case 'FOLLOW_HEARTBEAT': await setRun(run); return { ok: true };
        case 'FOLLOW_FEED_RESULT': if (run.phase === 'feed') await onFeedResult(run, msg); return { ok: true };
        case 'FOLLOW_FOLLOWED': return onFollowed(run, msg);
        case 'FOLLOW_LIST_DONE': await onListDone(run, msg); return { ok: true };
        case 'FOLLOW_LIMIT_HIT':
          await setRun(run);
          await stopNow(`Stopped: X showed a warning ("${(msg.text || '').slice(0, 140)}"). Give it a few hours before the next run.`);
          return { ok: true };
        case 'FOLLOW_PAGE_ERROR':
          await setRun(run);
          await stopNow(`Stopped: ${msg.text}`);
          return { ok: true };
      }
      return { ok: false };
    });
  };
  handle().then(reply, (e) => { console.error(e); reply({ error: String(e) }); });
  return true;
});

// ---------- breaks and the stall check ----------
chrome.alarms.onAlarm.addListener((alarm) => locked(async () => {
  const run = await getRun();
  if (!run.running) return;
  if (!(await tabAlive(run.tabId))) return stopNow('The X tab was closed, so the run stopped.');
  if (alarm.name === RESUME_ALARM && run.phase === 'break') {
    await log('Break over.');
    run.lastSeen = Date.now();
    return next(run);
  }
  if (alarm.name === WATCH_ALARM && run.phase !== 'break' && Date.now() - run.lastSeen > STALL_MS) {
    // The page stopped reporting (navigated away, X failed to load...). Reload once, then give up.
    run.stalls++;
    run.lastSeen = Date.now();
    if (run.stalls >= 2) { await setRun(run); return stopNow('Stopped: the X tab stopped responding twice. Make sure you are logged in, then start again.'); }
    await log('The page went quiet, reloading it.');
    return go(run, run.phase === 'follow' && run.current ? followersUrl(run.current) : HOME);
  }
}));

chrome.tabs.onRemoved.addListener(async (id) => {
  const run = await getRun();
  if (run.running && run.tabId === id) stop('The X tab was closed, so the run stopped.');
});

// A browser restart ends any run that was going.
chrome.runtime.onStartup.addListener(async () => {
  const run = await getRun();
  if (run.running) await setRun({ ...IDLE_RUN, queue: run.current ? [run.current, ...run.queue] : run.queue, note: 'The browser was restarted, so the run stopped.' });
});
