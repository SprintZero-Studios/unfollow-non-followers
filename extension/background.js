// One service worker for both sides of the extension.
importScripts('shared.js', 'interactions.js', 'follow-runner.js');

// Up to 1.2.x the unfollow delays were stored as minDelaySec / maxDelaySec. Move them to their new names
// so an update keeps your settings.
chrome.runtime.onInstalled.addListener(async () => {
  const old = await chrome.storage.sync.get(['minDelaySec', 'maxDelaySec', 'unfollowMinDelaySec', 'unfollowMaxDelaySec']);
  const moved = {};
  if (old.minDelaySec !== undefined && old.unfollowMinDelaySec === undefined) moved.unfollowMinDelaySec = old.minDelaySec;
  if (old.maxDelaySec !== undefined && old.unfollowMaxDelaySec === undefined) moved.unfollowMaxDelaySec = old.maxDelaySec;
  if (Object.keys(moved).length) await chrome.storage.sync.set(moved);
  await chrome.storage.sync.remove(['minDelaySec', 'maxDelaySec']);
});
