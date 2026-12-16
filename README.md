# Unfollow Non-Followers for X

A Chrome extension with two tabs:
- **Unfollow** removes the X accounts that don't follow you back, and skips the people you actually talk to.
- **Follow** does the daily follow routine: it reads your feed, picks the busiest posts, opens each author's **Verified followers** list, and follows people there.

Both work at a human pace and share one daily cap, because X looks at follows and unfollows together when it decides whether an account acts like a bot. The two never run at the same time.

## Shared limit
| Setting | Default | Hard limit |
|---|---|---|
| Follows + unfollows in any 24 hours | 400 | 500 |

Both sides stop (or won't start) once this is reached. Settings has one page for both sides.

## Unfollow
- **Unfollow now:** works through your Following list automatically and skips anyone with a "Follows you" label.
- **Review list:** builds a list of non-followers with checkboxes. Untick anyone you want to keep, then unfollow the rest.
- **Keeps people you interact with:** before a run it checks your Notifications (likes, replies, reposts, quotes, mentions) and your own recent posts (replies, mentions, quotes). Anyone you interacted with 2+ times in the last 7 days is kept. Both numbers can be changed in Settings.
- **Limits:** at most 50 unfollows per run (a hard limit) and a random 4 to 9 second wait between unfollows.
- **Stops on its own** if X shows a rate-limit or error message, if the Unfollow popup fails 3 times, or if you leave the page.
- **Never-unfollow list**, **CSV export** of everyone it unfollowed, and a **debug log** of the last run.

### Use
1. On x.com, open your profile, then **Following**.
2. Click the extension icon, open the **Unfollow** tab, then **Review list** or **Unfollow now**.
3. A badge in the bottom right shows progress. **Stop** works at any time.

The first run takes a few minutes longer because it scans your recent interactions in two background tabs. The result is cached for 6 hours.

## Follow
### How a run goes
1. **Feed pass:** opens x.com/home, reads about 10 screens of posts, skips ads and your own posts, and ranks authors by likes, reposts, replies and views. Posts under 200 likes are ignored.
2. **Follow pass:** opens `x.com/<author>/verified_followers` for the top 8 authors one by one and clicks **Follow** on people you don't follow yet, up to 20 per author.
3. Back to the feed for more authors, and so on until you press Stop or hit a cap.

Authors already used are skipped for 14 days, so every pass finds new people.

### Limits (all in Settings)
| Setting | Default | Hard limit |
|---|---|---|
| Follow cap (any 24 hours) | 300 | 380 (X allows 400) |
| Wait between follows | 20 to 45 s, random | at least 8 s |
| Follows per batch | 15 | 25 |
| Break after each batch | 15 to 30 min, random | at least 5 min |

At the defaults that works out to about 30 follows an hour. That is intentional: X's web limits are about bursts, and slow, steady follows are what keep the account safe.

**It stops on its own** when X shows any limit, "try again later" or "automated" warning, when three Follow clicks in a row don't take, when the tab is closed, or when the page stops responding.

### Use
1. Log in to x.com in a tab.
2. Click the extension icon, open the **Follow** tab, then **Start**. The run uses the X tab you're on (or opens one).
3. Leave that tab open. You can switch to other tabs; the run continues. A badge on the page shows progress, and the popup shows the count, the queue and a log.
4. **Stop** works at any time. Starting again carries on with the same queue.

Settings also has a CSV export of everyone it followed (with the author it found them through), and a "never use as a source" list.

## Install from source
1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Reload any open x.com tab.

Updating from 1.2.x keeps your unfollow settings and history.

Neither side calls X's API or sends data anywhere. They only read and click the pages you have open, and everything they store stays in your browser.

## Files
- `shared.js`: settings, the follow and unfollow histories, and the shared cap count.
- `background.js`: the service worker. Loads `interactions.js` (the unfollow side's interaction scan) and `follow-runner.js` (the follow loop: pages to open, batches, breaks, caps, stopping).
- `unfollow.js`: the unfollow side on the page. `scanner.js` runs in the interaction-scan tabs.
- `follow.js`: the follow side on the page. It reads the page it's told to and clicks Follow, then reports each follow back.
- `popup.*`, `options.*`: the popup with its Follow and Unfollow tabs, and the settings page.

## How it reads X
X serves two page designs, an older one with `data-testid` attributes and a newer "xds" design.

Unfollow:
- **Rows:** `[data-testid="UserCell"]`, or the `li[data-index]` that contains the Following button.
- **Following button:** `button[data-testid$="-unfollow"]`, a button whose `aria-label` starts with `Unfollow @`, or one whose text is "Following".
- **Follows you:** `[data-testid="userFollowIndicator"]`, or a text element that reads "Follows you".
- **Unfollow popup:** `[data-testid="confirmationSheetConfirm"]`, or the "Unfollow" button inside `[role="dialog"][data-slot="xds-modal-surface"]`.

Follow:
- **Feed posts:** `article`, author from `[data-testid="User-Name"] a`, numbers from the action bar's `aria-label` ("12 replies, 34 reposts, 567 likes…"), with a fallback to the numbers on the like/repost/reply buttons.
- **Ads:** `[data-testid="placementTracking"]`, or an "Ad"/"Promoted" label.
- **Follow button:** `data-testid` ending in `-follow`, an `aria-label` starting with `Follow @`, or the text "Follow"/"Follow back". Rows that already show Following or Pending are skipped.
- **Limit warnings:** text in `[data-testid="toast"]`, alerts and dialogs.

When X changes its page again, **Copy debug log of last run** in the Unfollow tab records what the page looked like, which makes fixes quick.

## Credits
Inspired by [twitter-mass-unfollow](https://github.com/codeshifu/twitter-mass-unfollow) (MIT).

## License
MIT
