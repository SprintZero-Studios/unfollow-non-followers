# Privacy Policy: Unfollow Non-Followers for X

_Last updated: 16 December 2026_

Unfollow Non-Followers for X ("the extension") is published by SprintZero Studios.

## What the extension does with data
The extension reads the X (x.com) pages you open in your own browser. It reads the list of accounts you follow, the "Follows you" labels, your notifications and your recent posts, your home feed (post authors and their like, repost, reply and view counts) and other accounts' verified-followers lists. It uses this to decide which accounts to unfollow or follow, and it clicks X's own buttons for you.

## What it stores
Everything is stored only in your browser, using Chrome's extension storage:
- **Your settings:** limits, delays, interaction thresholds, your never-unfollow list and your never-use-as-a-source list. These are saved with `chrome.storage.sync`, so Chrome may sync them between your own signed-in browsers.
- **A history of the accounts it unfollowed:** handle and time, so it can enforce the daily cap and let you export a CSV.
- **A history of the accounts it followed:** handle, the author it found them through, and time, so it can enforce the daily caps and let you export a CSV.
- **The authors whose followers it already opened,** with the time, so it doesn't open them again too soon (kept up to 90 days).
- **A count of recent interactions per handle:** kept for up to 6 hours.
- **A debug log of the last run** and **an activity log of the follow run:** status lines and short snippets of the page's markup.

## What it does not do
- It doesn't send any data to SprintZero Studios or any other server. The extension has no server.
- It doesn't use analytics, trackers or ads.
- It doesn't read your password, cookies, direct messages or payment details.
- It doesn't sell or share data with anyone.

## Removing your data
**Clear unfollow history** and **Forget visited authors** on the Settings page delete those records. Removing the extension deletes everything it stored.

## Contact
Open an issue on the project's GitHub repository.
