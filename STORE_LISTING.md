# Chrome Web Store listing

Upload `unfollow-non-followers-<version>.zip` (the contents of the `extension` folder) in the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole). Registering a developer account costs a one-time $5.

## Store listing tab
**Name:** Unfollow Non-Followers for X

**Summary (132 characters max):**
Unfollow accounts on X that don't follow you back. 50 per run, human pace, keeps people you interact with. Review list optional.

**Category:** Social & Communication (Productivity also fits)

**Language:** English

**Description:**
Clean up who you follow on X without risking your account.

Open your Following list, click the extension, and pick one of two modes:
• Unfollow now: works through the list for you and skips anyone with a "Follows you" label.
• Review list: shows everyone who doesn't follow you back with checkboxes. Untick the people you want to keep, then unfollow the rest.

Built to be safe:
• At most 50 unfollows per run, which is a hard limit
• A random 4 to 9 second wait between unfollows, like a person
• A daily cap (500 by default) across all runs
• Stops on its own if X shows a limit warning

Keeps the people you actually talk to:
• Before each run it checks your notifications and your recent posts
• Anyone you interacted with 2+ times in the last 7 days is kept, and both numbers can be changed
• A never-unfollow list for friends and favourite accounts

Also includes:
• A CSV export of everyone it unfollowed, so you can follow them again later
• A debug log of the last run

Private by design: there's no server, no analytics and no tracking. It only reads the X page you have open, and everything it stores stays in your browser.

Not affiliated with or endorsed by X Corp.

**Graphics (in `store/`):**
- Icon: `icon-128.png` (128×128)
- Screenshots (1280×800): `screenshot-s1.png`, `screenshot-s2.png`, `screenshot-s3.png`
- Small promo tile: `promo-small-440x280.png`

## Privacy tab
**Single purpose:** Unfollow X accounts that don't follow the user back, from the user's own Following page, at a safe pace.

**Permission justifications:**
- `storage`: saves the user's settings, never-unfollow list, unfollow history (for the daily cap and CSV export) and the last run's log, all on the user's own device.
- Host permission `https://x.com/*` (and `https://twitter.com/*`): needed to read the Following list and "Follows you" labels and to click the Following and Unfollow buttons on the page the user opened. It also reads the user's Notifications and a search of their own recent posts to find accounts they interact with.
- Background service worker: opens two background x.com tabs (Notifications and a search of the user's own posts) to count recent interactions, then closes them.

**Remote code:** No, all code is in the package.

**Data usage:** Select "Website content" only. Declare that data is not sold, not used for anything unrelated to the item's single purpose, and not used for credit decisions.

**Privacy policy URL:** a public link to `PRIVACY.md`. That link only works once the repo is public, or once the file is hosted somewhere public (for example GitHub Pages).

## Risks to know about
- X's rules prohibit aggressive automated following and unfollowing. The run cap, random waits and daily cap keep usage close to a person's pace, but X can still limit an account.
- Chrome Web Store reviewers sometimes reject automation extensions for third-party sites. If that happens, point to the limits above and the single-purpose statement.
- "X" is a trademark. Keep "for X" in the name and the line saying it isn't affiliated with X Corp.
