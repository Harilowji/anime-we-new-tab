# Anime WE New Tab — Full Neutral Frosted Glass Chrome Ecosystem

![Manifest V3](https://img.shields.io/badge/Manifest-V3-e4e4e7?style=flat-square)
![Vanilla JS](https://img.shields.io/badge/Vanilla-ESM%20%2F%20CSS%20%40layer-a1a1aa?style=flat-square)
![Windhawk Ready](https://img.shields.io/badge/Windhawk-Acrylic%20%2B%20Dock-71717a?style=flat-square)
![Wallpaper Engine](https://img.shields.io/badge/Wallpaper%20Engine-Live%20Sync-52525b?style=flat-square)

![Preview](./assets/preview.png)

A complete **Neutral Frosted Glass** desktop browsing ecosystem for **Google Chrome** + **Windows 11**:
- **Chrome New Tab Extension (Manifest V3):** Neutral Smoke Glass UI with real-time **Wallpaper Engine** sync, single-shot `16×16` **Adaptive Accent** extraction, **Lower Third** artwork-safe layout, overflow-safe **Bookmarks Capsule**, **Command Search**, **Quick Dock**, **Zen Mode (`H`)**, and strict GPU/RAM pause-on-hide protection.
- **Zero-Dependency Local Bridge (`bridge/`):** Streams Wallpaper Engine videos (`206 Partial Content` Range requests), images, and Workshop Scene previews (`preview.gif` / `preview.jpg`) with `Access-Control-Allow-Origin: *` and real-time SSE/WebSocket updates.
- **Windhawk Presets (`scripts/windhawk-presets/`):** Ready-to-import configs for **Translucent Windows** (Acrylic Chrome tab strip + game anti-cheat exclusions) and **Windows 11 Taskbar Styler** (`DockLike` floating glass taskbar).
- **Liquid Glass Chrome Icon (`scripts/apply-glass-icon.py`):** Converts a dark-background Chrome logo into a multi-size `#F5F7FA` translucent `.ico` via Luminance-to-Alpha and updates pinned Chrome shortcuts.

## Quick Start

### 1. Load the Chrome Extension
1. Open Chrome and go to `chrome://extensions/`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this repository folder.
4. *(Recommended for clean full-screen)*: Press `Ctrl + Shift + B` to hide Chrome's duplicate bookmarks bar and disable `chrome://flags/#ntp-footer`.

### 2. Configure Windows, Wallpaper Engine & Auto-Start Bridge
Run in PowerShell:
```powershell
.\scripts\setup-windows.ps1 -AutoStartBridge
```
Optional flags:
- `-CleanTaskbar`: Hides Taskbar Search box, Task View, and Widgets.
- Rollback anytime with `.\scripts\restore-windows.ps1`.

To test the Local Bridge manually with console logs:
```powershell
node bridge/server.js
```

### 3. Import Windhawk Presets
Open **Windhawk** and import the JSON settings from [`scripts/windhawk-presets/`](scripts/windhawk-presets/):
- [`translucent-windows.json`](scripts/windhawk-presets/translucent-windows.json) → **Translucent Windows** mod (Acrylic mode + anti-cheat exclusions for Valorant/PUBG/BattlEye).
- [`taskbar-styler.json`](scripts/windhawk-presets/taskbar-styler.json) → **Windows 11 Taskbar Styler** mod (`DockLike` floating glass dock; pair with *Taskbar height and icon size* `42` / `24` and *Taskbar Clock Customization* `HH:mm` / `ddd dd/MM`).

### 4. Apply Liquid Glass Chrome Icon (Optional)
Place your raw dark-background logo at `assets/chrome-logo-raw.png` (or `.jpg`) and run:
```powershell
.\scripts\apply-glass-icon.ps1
```

## Related Projects

- [spotify-wallpaper-engine-sync](https://github.com/Harilowji/spotify-wallpaper-engine-sync) — Sync Spotify playback with Wallpaper Engine.
- [antigravity-wallpaper-engine-theme](https://github.com/nimosocute/antigravity-wallpaper-engine-theme) — Neutral Frosted Glass design language & Wallpaper Engine companion.
