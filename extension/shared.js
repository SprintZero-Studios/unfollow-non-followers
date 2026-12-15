// Settings shared by the popup, the options page, the background worker and the content scripts.
const HARD_MAX_PER_RUN = 50; // never more than this in one run, whatever the settings say

const DEFAULTS = {
  maxPerRun: 50,          // capped at HARD_MAX_PER_RUN
  minDelaySec: 4,         // random wait between unfollows, in seconds
  maxDelaySec: 9,
  dailyCap: 500,          // stop a run early once this many unfollows happened in the last 24h
  whitelist: [],          // handles (lowercase, no @) that are never unfollowed
  keepInteracted: true,   // keep people you interacted with recently
  interactionMin: 2,      // ...at least this many times
  interactionDays: 7,     // ...within this many days
};

async function getSettings() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  s.maxPerRun = Math.min(HARD_MAX_PER_RUN, Math.max(1, Number(s.maxPerRun) || HARD_MAX_PER_RUN));
  s.minDelaySec = Math.max(2, Number(s.minDelaySec) || DEFAULTS.minDelaySec);
  s.maxDelaySec = Math.max(s.minDelaySec, Number(s.maxDelaySec) || DEFAULTS.maxDelaySec);
  s.dailyCap = Math.max(1, Number(s.dailyCap) || DEFAULTS.dailyCap);
  s.interactionMin = Math.max(1, Number(s.interactionMin) || DEFAULTS.interactionMin);
  s.interactionDays = Math.min(30, Math.max(1, Number(s.interactionDays) || DEFAULTS.interactionDays));
  return s;
}

// Log of every unfollow: [{handle, at}] kept in local storage (no sync size limit).
async function getLog() {
  const { unfollowLog = [] } = await chrome.storage.local.get('unfollowLog');
  return unfollowLog;
}
async function countLast24h() {
  const since = Date.now() - 24 * 60 * 60 * 1000;
  return (await getLog()).filter((e) => e.at >= since).length;
}
