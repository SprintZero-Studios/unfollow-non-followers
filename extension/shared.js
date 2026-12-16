// Settings and history shared by the popup, the options page, the background worker and the content scripts.
// Follows and unfollows share one daily cap, because X looks at both together when it decides an account acts like a bot.

const HARD_MAX_PER_RUN = 50;     // unfollows in one run, whatever the settings say
const HARD_FOLLOW_DAILY = 380;   // X allows 400 follows a day; we never go past this
const HARD_DAILY_ACTIONS = 500;  // follows + unfollows in any 24 hours

const DEFAULTS = {
  // shared
  dailyCap: 400,               // follows + unfollows in any 24 hours (capped at HARD_DAILY_ACTIONS)

  // unfollow
  maxPerRun: 50,               // capped at HARD_MAX_PER_RUN
  unfollowMinDelaySec: 4,      // random wait between unfollows, in seconds
  unfollowMaxDelaySec: 9,
  whitelist: [],               // handles (lowercase, no @) that are never unfollowed
  keepInteracted: true,        // keep people you interacted with recently
  interactionMin: 2,           // ...at least this many times
  interactionDays: 7,          // ...within this many days

  // follow
  followDailyCap: 300,         // follows in any 24 hours (capped at HARD_FOLLOW_DAILY), also counts toward dailyCap
  batchSize: 15,               // follows before a long break
  breakMinMin: 15,             // long break, random between these, in minutes
  breakMaxMin: 30,
  followMinDelaySec: 20,       // random wait between two follows, in seconds
  followMaxDelaySec: 45,
  perAuthorMax: 20,            // follows from one author's verified followers per visit
  authorsPerScan: 8,           // busiest authors taken from one pass over the feed
  minLikes: 200,               // a post needs at least this many likes to count as busy
  feedScrolls: 10,             // screens of feed read per pass
  revisitDays: 14,             // don't open the same author's followers again for this many days
  skipAuthors: [],             // handles (lowercase, no @) never used as a source
};

async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  const num = (v, d, lo, hi = Infinity) => Math.min(hi, Math.max(lo, v !== '' && v !== null && Number.isFinite(Number(v)) ? Number(v) : d));
  s.dailyCap = num(s.dailyCap, DEFAULTS.dailyCap, 1, HARD_DAILY_ACTIONS);

  s.maxPerRun = num(s.maxPerRun, HARD_MAX_PER_RUN, 1, HARD_MAX_PER_RUN);
  s.unfollowMinDelaySec = num(s.unfollowMinDelaySec, DEFAULTS.unfollowMinDelaySec, 2);
  s.unfollowMaxDelaySec = num(s.unfollowMaxDelaySec, DEFAULTS.unfollowMaxDelaySec, s.unfollowMinDelaySec);
  s.interactionMin = num(s.interactionMin, DEFAULTS.interactionMin, 1);
  s.interactionDays = num(s.interactionDays, DEFAULTS.interactionDays, 1, 30);
  s.whitelist = Array.isArray(s.whitelist) ? s.whitelist : [];

  s.followDailyCap = num(s.followDailyCap, DEFAULTS.followDailyCap, 1, Math.min(HARD_FOLLOW_DAILY, s.dailyCap));
  s.batchSize = num(s.batchSize, DEFAULTS.batchSize, 1, 25);
  s.breakMinMin = num(s.breakMinMin, DEFAULTS.breakMinMin, 5);
  s.breakMaxMin = num(s.breakMaxMin, DEFAULTS.breakMaxMin, s.breakMinMin);
  s.followMinDelaySec = num(s.followMinDelaySec, DEFAULTS.followMinDelaySec, 8);
  s.followMaxDelaySec = num(s.followMaxDelaySec, DEFAULTS.followMaxDelaySec, s.followMinDelaySec);
  s.perAuthorMax = num(s.perAuthorMax, DEFAULTS.perAuthorMax, 1, 50);
  s.authorsPerScan = num(s.authorsPerScan, DEFAULTS.authorsPerScan, 1, 30);
  s.minLikes = num(s.minLikes, DEFAULTS.minLikes, 0);
  s.feedScrolls = num(s.feedScrolls, DEFAULTS.feedScrolls, 2, 40);
  s.revisitDays = num(s.revisitDays, DEFAULTS.revisitDays, 0, 365);
  s.skipAuthors = Array.isArray(s.skipAuthors) ? s.skipAuthors : [];
  return s;
}

// Every unfollow: [{handle, at}]. Every follow: [{handle, from, at}]. Both in local storage (no sync size limit).
async function getLog() {
  const { unfollowLog = [] } = await chrome.storage.local.get('unfollowLog');
  return unfollowLog;
}
async function getFollowLog() {
  const { followLog = [] } = await chrome.storage.local.get('followLog');
  return followLog;
}
const inLast24h = (log) => { const since = Date.now() - 864e5; return log.filter((e) => e.at >= since).length; };
async function countLast24h() { return inLast24h(await getLog()); }          // unfollows
async function followsLast24h() { return inLast24h(await getFollowLog()); }  // follows
async function actionsLast24h() {                                             // both, for the shared cap
  const [u, f] = await Promise.all([getLog(), getFollowLog()]);
  return inLast24h(u) + inLast24h(f);
}

// An unfollow run writes a heartbeat here so a follow run won't start alongside it (and the other way round).
const UNFOLLOW_BUSY_MS = 30000;
async function unfollowBusy() {
  const { unfollowBeat = 0 } = await chrome.storage.local.get('unfollowBeat');
  return Date.now() - unfollowBeat < UNFOLLOW_BUSY_MS;
}
async function followBusy() {
  const { run } = await chrome.storage.local.get('run');
  return !!run?.running;
}
