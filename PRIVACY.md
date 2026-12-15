# Privacy Policy: Unfollow Non-Followers for X

_Last updated: 15 December 2026_

Unfollow Non-Followers for X ("the extension") is published by SprintZero Studios.

## What the extension does with data
The extension reads the X (x.com) pages you open in your own browser. It reads the list of accounts you follow, the "Follows you" labels, your notifications and your recent posts. It uses this to decide which accounts to unfollow, and it clicks X's own buttons for you.

## What it stores
Everything is stored only in your browser, using Chrome's extension storage:
- **Your settings:** limits, delays, interaction thresholds and your never-unfollow list. These are saved with `chrome.storage.sync`, so Chrome may sync them between your own signed-in browsers.
- **A history of the accounts it unfollowed:** handle and time, so it can enforce the daily cap and let you export a CSV.
- **A count of recent interactions per handle:** kept for up to 6 hours.
- **A debug log of the last run:** status lines and short snippets of the page's markup.

## What it does not do
- It doesn't send any data to SprintZero Studios or any other server. The extension has no server.
- It doesn't use analytics, trackers or ads.
- It doesn't read your password, cookies, direct messages or payment details.
- It doesn't sell or share data with anyone.

## Removing your data
**Clear history** on the Settings page deletes the unfollow history. Removing the extension deletes everything it stored.

## Contact
Open an issue on the project's GitHub repository.
