# ALBATROSS — YouTube Retro Control Center

A personal Firefox extension that automatically applies your preferred YouTube settings (speed, quality, volume, subtitles, theater mode and more) in a retro 90s pixel-art control panel.

> **Status:** early version (v1.0.0), desktop Firefox only. Unofficial; not affiliated with or endorsed by YouTube or Google.

![All screens](docs/screenshots/all-screens.png)

*Screenshots are renders of the real UI in headless Chromium with sample data. In Firefox the sliders use the pixel styling.*

## Features

- Applies your defaults on page load, when you navigate to another video, and when YouTube replaces the player.
- **Default preferences:** speed 1.5×, quality 1080p, volume 80%, captions off. All configurable.
- **Respects you:** if you change speed or volume yourself, ALBATROSS stops touching it until the next video. If YouTube changes it instead, ALBATROSS re-applies (max 3 times per video). Quality is set once per video and never chased, so network-driven quality drops are left alone.
- Honest status: the Home screen and "Last apply report" show what was actually applied, and mark anything unconfirmed as pending or failed.
- Per-video speed/volume memory (optional, last 200 video IDs, local only), mute/pause when the tab is hidden, loop, skip first N seconds, hide end-screen cards, subtitle language and style options.
- Import/export settings as JSON (settings only, no history).

### Fully supported (standard browser APIs)
Settings storage, popup and options page, import/export, per-feature switches, SPA navigation detection, manual-override handling, tab-hidden mute/pause/resume, loop, skip intro, end-screen hiding, live settings updates.

### Best-effort (YouTube internals; may be overridden or break)
Video quality, speed beyond YouTube's menu range, volume through the player API, subtitle on/off/language/track choice, subtitle styling (CSS), autoplay toggle, theater mode, embeds, live streams.

### Not implemented
Resume position (YouTube already does it), loudness normalization and dark theme (not exposed to extensions), forced fullscreen (browsers require a click), Firefox for Android (see below).

## Install

Requires Firefox 128 or newer on desktop.

### Temporary (testing)
1. Download this repo (Code → Download ZIP) or the ZIP from Releases, and unzip it.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and pick `manifest.json`.
4. In `about:addons` → ALBATROSS → **Permissions**, allow access to youtube.com.
5. Open the puzzle-piece menu and pin ALBATROSS to the toolbar.

Temporary add-ons are removed when Firefox restarts.

### Permanent
Release Firefox only runs signed add-ons.
- **Unlisted signing (recommended):** zip the files with `manifest.json` at the zip root, then upload at <https://addons.mozilla.org/developers/> as "On your own". Install the signed `.xpi` you get back. CLI: `web-ext sign --channel=unlisted --api-key=… --api-secret=…`.
- **Developer Edition / Nightly / ESR:** set `xpinstall.signatures.required` to `false` in `about:config`, then install from file.

The add-on ID is `albatross@local.personal`. Change it in `manifest.json` if AMO says it is taken.

## Privacy

- Permissions: `storage`, and host access to `youtube.com` (plus `youtube-nocookie.com/embed`).
- No network requests, analytics or telemetry. Nothing leaves your device.
- Stored locally: your settings, plus (only if you enable per-video memory) up to 200 video IDs with a speed/volume. "Clear video memory" in System deletes them.

## How it works

| File | Role |
|---|---|
| `manifest.json` | Manifest V3, permissions, content scripts |
| `settings.js` | Defaults, validation, storage helpers (shared) |
| `page.js` | Runs in YouTube's page world; talks to the player API (best-effort) |
| `content.js` | Decides what to apply and when; navigation events, manual-change detection |
| `popup.html`, `options.html`, `ui.js`, `ui.css` | Retro control center UI |

Design: event-driven (`yt-navigate-finish` plus media events), one bounded retry timer, no polling loops, no MutationObserver.

## Development

```bash
node tests/logic.test.js     # settings validation + player-bridge logic with a mock player
npx web-ext lint             # manifest/permissions lint
npx web-ext run              # launch Firefox with the extension loaded
```

The tests use a mock player. They do not test real YouTube or Firefox.

## Known limitations

- YouTube's player API is undocumented and changes often; best-effort features can stop working after a YouTube update.
- If you change a setting with something other than keyboard, mouse or touch (for example a hardware media key or another extension), ALBATROSS can't tell it from YouTube and may re-apply your default.
- Not available on Firefox for Android: the manifest matches `www.youtube.com` only and the popup is desktop-sized.

## Credits and licenses

- Code: [MIT](LICENSE).
- Fonts: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) and [VT323](https://fonts.google.com/specimen/VT323), SIL Open Font License 1.1 (bundled via Fontsource).
