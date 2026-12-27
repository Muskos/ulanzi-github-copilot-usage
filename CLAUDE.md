# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A plugin for Ulanzi Studio (Ulanzi Deck hardware) that shows GitHub Copilot usage on a key. It is currently a **skeleton**: `app.js` only logs `connected` and `keyUp` events, and `pi/index.html` is a placeholder. There is no Copilot usage logic yet.

There is no build step, package.json, linter, or test suite. The plugin is plain JS/HTML loaded directly by Ulanzi Studio.

## Layout

- `com.muskos.githubcopilotusage.ulanziPlugin/` is the plugin and the only shipped code. The folder name must equal the plugin ID, and the `Makefile` and the release workflow both depend on that.
  - `manifest.json` has the plugin metadata (capitalized keys such as `Version`, `CodePath`) and one action, `com.muskos.githubcopilotusage.action`, for the `Keypad` controller.
  - `app.js` is the main service (`CodePath`). It uses the global `$UD` event emitter supplied by the Ulanzi plugin SDK, which is not vendored in this folder.
  - `pi/index.html` is the Property Inspector (the settings UI shown in Studio).
- `ulanzi_plugin_example/` holds the SDK (`common-html`, `common-node`), demo plugins, and `UlanziDeckSimulator`. It is **gitignored**, so treat it as reference material and never commit changes to it. It is a local copy, so the checkout may not have it.
- `store.json` has the Ulanzi Community Store listing metadata (cover, tags, device types).
- `.claude/skills/ulanzi-plugin` and `.claude/skills/ulanzi-plugin-dev` hold the vendored Ulanzi plugin skills. `skills-lock.json` pins `ulanzi-plugin`. The skill's `references/` has the protocol V3.1.0 docs, and its `scripts/validate_plugin.py` validates a plugin folder.

## Commands

```sh
make package       # zip the plugin folder to dist/<plugin-id>.zip
make install       # symlink the plugin into ~/Library/Application Support/Ulanzi/UlanziDeck/Plugins and restart Ulanzi Studio (macOS only)
make restart       # quit and reopen Ulanzi Studio
make bump_patch    # also bump_minor / bump_major: edits Version in manifest.json (and package.json if present)
```

To debug without hardware, run the simulator, then open http://127.0.0.1:39069. Place the plugin in `UlanziDeckSimulator/plugins/` and start the plugin's main service yourself, because the simulator does not launch it.

```sh
cd ulanzi_plugin_example/UlanziDeckSimulator && npm install && npm start
```

The simulator output is only a reference. Real behavior must be confirmed in Ulanzi Studio on a device.

## Release flow

`.github/workflows/release.yml` runs on pushes to `main` that touch `*.ulanziPlugin/manifest.json`. It reads `Version` from the manifest, skips if the `v<Version>` release already exists, and otherwise zips the plugin folder and creates a GitHub Release. **To ship, bump the version** with `make bump_*` and merge to `main`.
