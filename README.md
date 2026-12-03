# Anime WE New Tab — Zen Browser Acrylic Edition

![Windows 11](https://img.shields.io/badge/Windows%2011-Acrylic-e4e4e7?style=flat-square)
![Zen Browser](https://img.shields.io/badge/Zen%20Browser-Transparent-a1a1aa?style=flat-square)
![Wallpaper Engine](https://img.shields.io/badge/Wallpaper%20Engine-Zero%20Bridge-52525b?style=flat-square)

![Preview](./preview.png)

**Anime WE New Tab** has evolved from a Chrome extension + local media bridge into a zero-overhead **Zen Browser + Windows 11 Acrylic** automation toolkit. By passing native Windows Acrylic directly through Zen's transparent UI and `about:newtab` surface, you see your live **Wallpaper Engine** video/3D/scene wallpaper running directly on the desktop — with **zero duplicate video decoding** and minimal GPU/RAM usage.

## Features

- **Native Windows 11 Acrylic Pass-Through:** Enables Windows Transparency Effects, Mica/Acrylic backdrop flags (`widget.windows.mica.toplevel-backdrop = 2`), and strips opaque Chrome/content backgrounds.
- **Neutral Smoke Glass UI (`chrome/userChrome.css`, `chrome/userContent.css`):** Subtle neutral dark glass (`rgba(15, 15, 20, 0.30)`) with hairline borders and soft text shadows that adapt cleanly to any bright or dark anime wallpaper.
- **Smart Wallpaper Engine Playback Sync:** Automatically sets Wallpaper Engine to keep running when Zen Browser is focused or maximized, while keeping fullscreen pause/stop intact so gaming FPS is never impacted.
- **Idempotent Install & Safe Rollback:** Automatically backs up your existing Zen profile and Wallpaper Engine `config.json` into `backups/` before making any edits.

## Quick Start

Run the installer from PowerShell inside the repository folder:

```powershell
.\install.ps1
```

What `install.ps1` does automatically:
1. Enables **Windows 11 Transparency Effects** in the registry.
2. Detects **Zen Browser** (or installs `Zen-Team.Zen-Browser` via `winget`).
3. Backs up your active Zen profile (`user.js`, `chrome/`) and injects the marked Acrylic preferences + CSS.
4. Backs up Wallpaper Engine `config.json` and updates playback rules safely.
5. Restarts Wallpaper Engine and launches Zen Browser.

### Restore / Uninstall

To revert all Zen Browser and Wallpaper Engine changes from the latest backup:

```powershell
.\restore.ps1
```

## Recommended Zen Tips

- **Compact Mode:** Press `Ctrl + Alt + C` to auto-hide the sidebar and toolbar until hovered for a true full-screen anime view.
- **Remove Theme Tint:** Right-click the Zen sidebar/workspace background → **Change Theme Colors** → remove any solid/tinted color dots so Acrylic stays pure and clear.
- **Optional Ecosystem Add-ons:**
  - [Transparent Zen](https://zen-browser.app/mods) (Zen Mods) for extra per-element transparency polish.
  - **Zen Internet** add-on to make supported websites transparent over your wallpaper too.

## Related Projects

- [spotify-wallpaper-engine-sync](https://github.com/Harilowji/spotify-wallpaper-engine-sync) — Sync Spotify playback with Wallpaper Engine.
- [antigravity-wallpaper-engine-theme](https://github.com/nimosocute/antigravity-wallpaper-engine-theme) — Neutral Frosted Glass theme & Wallpaper Engine companion.
