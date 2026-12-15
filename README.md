# Unfollow Non-Followers for X

A Chrome extension that unfollows the X accounts that don't follow you back. It works at a human pace and skips the people you actually talk to.

## Features
- **Unfollow now:** works through your Following list automatically and skips anyone with a "Follows you" label.
- **Review list:** builds a list of non-followers with checkboxes. Untick anyone you want to keep, then unfollow the rest.
- **Keeps people you interact with:** before a run it checks your Notifications (likes, replies, reposts, quotes, mentions) and your own recent posts (replies, mentions, quotes). Anyone you interacted with 2+ times in the last 7 days is kept. Both numbers can be changed in Settings.
- **Safe limits:** at most 50 unfollows per run (a hard limit), a random 4 to 9 second wait between unfollows, and a daily cap (500 by default).
- **Stops on its own** if X shows a rate-limit or error message, if the Unfollow popup fails 3 times, or if you leave the page.
- **Never-unfollow list**, **CSV export** of everyone it unfollowed, and a **debug log** of the last run.
- Doesn't call X's API and doesn't send data anywhere. It only reads and clicks the page you have open, and everything it stores stays in your browser.

## Install from source
1. Download or clone this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Reload any open x.com tab.

## Use
1. On x.com, open your profile, then **Following**.
2. Click the extension icon, then **Review list** or **Unfollow now**.
3. A badge in the bottom right shows progress. **Stop** works at any time.

The first run takes a few minutes longer because it scans your recent interactions in two background tabs. The result is cached for 6 hours.

## How it reads X
X serves two page designs, an older one with `data-testid` attributes and a newer "xds" design. The extension supports both:
- **Rows:** `[data-testid="UserCell"]`, or the `li[data-index]` that contains the Following button.
- **Following button:** `button[data-testid$="-unfollow"]`, a button whose `aria-label` starts with `Unfollow @`, or one whose text is "Following".
- **Follows you:** `[data-testid="userFollowIndicator"]`, or a text element that reads "Follows you".
- **Unfollow popup:** `[data-testid="confirmationSheetConfirm"]`, or the "Unfollow" button inside `[role="dialog"][data-slot="xds-modal-surface"]`.

When X changes its page again, **Copy debug log of last run** in the popup records what the page looked like, which makes fixes quick.

## Credits
Inspired by [twitter-mass-unfollow](https://github.com/codeshifu/twitter-mass-unfollow) (MIT).

## License
MIT
