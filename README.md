# X Unfollowers

An open-source, browser-based tool that lets you see who doesn't follow you back on **X (x.com)**, protect accounts in a local JSON whitelist, and unfollow selected handles in paced batches — directly from your browser DevTools Console with no extensions, passwords, or API keys.

## Desktop Usage

1. Copy the compiled script from the [X Unfollowers landing page](https://efekirbas.github.io/XUnfollowers/) by clicking **Copy script**.
2. Go to [x.com](https://x.com) and make sure you are signed in to your account.
3. Open the browser Developer Console:
   - **Windows / Linux:** `Ctrl + Shift + J` (Chromium) or `Ctrl + Shift + K` (Firefox)
   - **macOS:** `Cmd + Option + I` (or `Cmd + Option + J`)
4. If Chrome or Edge displays a paste warning, type `allow pasting` and press Enter once.
5. Paste the copied script into the console and press Enter. The **X Unfollowers** overlay opens over your current tab.
6. Click **Start scan** to navigate to `/{you}/following` and scroll through your Following list.
7. Filter between **Non-followers**, **All following**, and **Mutuals**, click **Whitelist** on accounts you want to protect, or select accounts and click **Unfollow** (or test safely with **Dry run** in Settings).

## Mobile Usage (Android)

1. Install [Eruda Android Browser](https://github.com/liriliri/eruda-android/releases/).
2. Open `x.com` inside Eruda Browser and sign in.
3. Copy the script from the landing page, open the floating Eruda console panel, paste it, and run it.

## Features

- **Non-destructive overlay UI**: Mounts over `x.com` without wiping the underlying page, with **Minimize / Expand**, **Close**, keyboard-shortcut isolation, and automatic X dark/light theme matching.
- **Live Following scan**: Reads `@handle`, display name, bio, verified/protected badges, default avatars, and `Follows you` indicators directly from your Following list.
- **Three network views & sorting**: Switch between **Non-followers**, **All following**, and **Mutuals**, search by `@handle`, name, or bio, and sort by **Scan order** or **A–Z**.
- **Persistent local whitelist**: Saved in `localStorage` (`xuf_whitelisted-results`) with JSON export and **Merge** / **Replace** import.
- **Three-stage unfollow & Dry run**: In-list unfollow, patient retry, and optional profile-page fallback, plus Pause/Resume/Stop controls and automatic cooldown detection.
- **Zero external servers**: Runs 100% locally in your active browser tab.

## Settings & Pacing Defaults

All pacing values can be adjusted inside **Settings** and are persisted locally under `xuf_timings`:

- **Delay between scroll steps:** `500 ms`
- **Pause every 10 scroll steps:** `2,500 ms`
- **Delay between unfollows:** `1,400 ms`
- **Cooldown after every 10 unfollows:** `15,000 ms`
- **Rate-limit cooldown:** `45,000 ms`
- **Dry run:** `false` (enable to simulate unfollows without modifying any account)
- **Profile-page fallback:** `true`

## Lite Script (`consolecode.js`)

If you prefer a minimal, no-UI script that automatically unfollows non-followers directly from the console without mounting the menu overlay, you can paste [`consolecode.js`](consolecode.js) instead:

- Automatically navigates to `/{you}/following` and unfollows accounts without a `Follows you` indicator.
- To stop it at any time while running, enter `window.__UF_STOP = true` in the console.

## Development

- Recommended Node version: see [`.nvmrc`](.nvmrc) (`20.18.1`)
- Install dependencies:

```bash
npm ci
```

- Build the console bundle (`dist/dist.js`) and export the static GitHub Pages site (`docs/`):

```bash
npm run build:pages
```

- Start the local development server (`http://localhost:8080`, `build-dev` also works):

```bash
npm run dev
```

- Run typecheck and lint:

```bash
npm run typecheck
npm run lint
```

### GitHub Pages Deployment

The repository works out of the box with GitHub Pages when **Settings → Pages → Build and deployment → Source** is set to **Deploy from a branch** (`main` → `/ (root)` or `/docs`). The manual workflow in [`.github/workflows/build_and_deploy_pages.yaml`](.github/workflows/build_and_deploy_pages.yaml) can also be triggered via **Actions** if you switch the Pages source to **GitHub Actions**.

## Legal & Risk Disclaimer

**Disclaimer:** This project is not affiliated with, associated with, authorized by, endorsed by, or officially connected with X Corp. Automated unfollow actions may trigger X rate limits or violate X's Terms of Service. Use Conservative pacing, test with **Dry run** first, and use this tool at your own risk.

Licensed under the [MIT License](LICENSE).
