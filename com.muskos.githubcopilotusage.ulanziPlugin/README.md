# GitHub Copilot Usage (Ulanzi Studio)

A key that shows how much of your monthly GitHub Copilot **premium request** allowance is left.

- Card layout: COPILOT header, big remaining % (or used %), LEFT/USED label, progress bar, footer line
- Dot and bar turn green / amber / red at your Warn and Critical levels
- Second line: `used/total` requests, or days until the monthly reset
- **Press the key to refresh now**; otherwise it refreshes every N minutes
- Designed for D200X; also listed for D200 / D200H (keys only)

## 1. Install
1. Quit Ulanzi Studio. Copy this `com.muskos.githubcopilotusage.ulanziPlugin` folder to
   - macOS: `~/Library/Application Support/Ulanzi/UlanziDeck/Plugins/`
   - Windows: `%APPDATA%\Ulanzi\UlanziDeck\Plugins\`
   (or from the repo run `make install`, which symlinks it on macOS and restarts Studio).
2. Start Ulanzi Studio.

## 2. Find
Select your D200X/D200 in Studio, clear the action search box, and search **Copilot Usage** (category **AI**).

## 3. Use
1. Drag **Copilot Usage** onto a key.
2. Create a token: GitHub - Settings - Developer settings - Fine-grained personal access tokens. Set *Resource owner* to your own account, then under *Account permissions* set **Plan: Read-only**.
3. In the key's settings enter your GitHub username and the token, then pick your plan (Free 50, Pro 300, Pro+ 1500, Business 300, Enterprise 1000, or Custom).
4. Set refresh minutes, warn and critical levels (they compare against the **remaining** %).

## Account types
| Account type | Data source | Needs |
| --- | --- | --- |
| Personal | GitHub billing API (documented) | username, token with Account permissions: Plan = Read-only, plan choice |
| Enterprise / managed | Copilot quota endpoint (undocumented, what editors use; may change) | token only; allowance and reset date come from Copilot |
| Auto (default) | tries the quota endpoint, then Personal billing | token (+ username and plan only if it falls back to billing) |

Enterprise-managed accounts (usernames like `name_COMPANY`) have no user billing API, so they use the quota endpoint. Whether a fine-grained token is accepted there is unverified; if it fails, the log (`com.muskos.copilot.log` in Studio's `logs` folder) says why.

## Settings
| Setting | Default | Notes |
| --- | --- | --- |
| Refresh (min) | 15 | 1-1440 |
| Warn below % | 30 | amber |
| Critical below % | 10 | red; clamped to <= warn |
| Plan / Monthly requests | Pro (300) | Personal accounts only; the billing API reports usage, not your allowance |
| Show | Remaining % | or Used % |
| Second line | Used/total | or Days to reset, or none |

## Key states
`...` loading - first fetch. `!` + *Setup needed / Check token / Check user / Offline* - nothing to show yet. A red dot top-right means the last refresh failed and the number is stale. Usage over the allowance shows `0%` and `+N over`.

## Notes and limits
- Data comes from GitHub's billing REST API (`/users/{username}/settings/billing/premium_request/usage`), current UTC month; the allowance resets on the 1st, 00:00 UTC.
- Counts are gross premium requests (includes the ones covered by your plan). Org/enterprise-managed seats may not have user-level billing access.
- The token is stored in Ulanzi Studio's key settings in plain text; use a read-only, short-lived token.
- Icons use the GitHub Copilot mascot logo, which is a GitHub trademark. This plugin is unofficial and not affiliated with GitHub. Check GitHub's logo usage guidelines before publishing it publicly.
- `libs/` is the Ulanzi plugin SDK (Apache-2.0, see `libs/LICENSE-ulanzi-sdk.txt`).

## Troubleshooting
- Action not visible: check the device selected in Studio and clear the search box.
- `Check token`: token expired, or missing *Plan: read*. `Check user`: wrong username / no billing data.
- Edited files but nothing changed: restart Ulanzi Studio.
