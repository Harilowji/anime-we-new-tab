<p align="center">
  <img src="./assets/itachi-logo.png" width="84" alt="Anime WE New Tab Logo" />
</p>

# Anime WE New Tab — Full Stack Transparency Ecosystem

![Manifest V3](https://img.shields.io/badge/Manifest-V3-e4e4e7?style=flat-square)
![Vanilla JS](https://img.shields.io/badge/Vanilla-ESM%20%2F%20CSS%20%40layer-a1a1aa?style=flat-square)
![Windhawk Stack](https://img.shields.io/badge/Windhawk-100%25%20Transparent%20%2B%20Acrylic-71717a?style=flat-square)
![Wallpaper Engine](https://img.shields.io/badge/Wallpaper%20Engine-Live%20Sync-52525b?style=flat-square)

![Fallback Preview](./assets/fallback.jpg)

A complete **Full Stack Transparency** desktop browsing setup for **Google Chrome** + **Windows 11**:
- **Chrome New Tab Extension (Manifest V3):** Neutral Frosted Glass UI synchronized in real time with **Wallpaper Engine**, single-shot `16×16` **Adaptive Accent** extraction, **Lower Third** artwork-safe layout, overflow-safe **Bookmarks Capsule**, **Command Search**, **Quick Dock**, **Zen Mode (`H`)**, and strict GPU/RAM pause-on-hide protection.
- **Zero-Dependency Local Bridge (`bridge/`):** Streams Wallpaper Engine videos (`206 Partial Content` Range requests), images, and Workshop Scene previews with origin-restricted CORS (`chrome-extension://` / `localhost`) and live SSE/WebSocket updates.
- **100% Transparent Taskbar + Chrome Acrylic Titlebar + Translucent Windows (`scripts/windhawk-presets/`):** Automated Windhawk stack with registry backup/restore and game anti-cheat exclusions.

## Full Stack Transparency Setup

### 1. Load the Chrome Extension
1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this repository folder.
4. Go to `chrome://settings/appearance` and set **Theme → Reset to default** and **Mode → Dark**.
5. *(Recommended for clean full-screen)*: Press `Ctrl + Shift + B` to hide Chrome's duplicate bookmarks bar and set `chrome://flags/#ntp-footer` to **Disabled**.

### 2. Start Bridge & Windows Automation
Run in PowerShell:
```powershell
.\scripts\setup-windows.ps1 -AutoStartBridge
```
Then open **PowerShell as Administrator** and apply the full Windhawk transparency stack (100% Transparent Taskbar + Chrome Acrylic Titlebar + Translucent Windows exclusions):
```powershell
.\scripts\apply-windhawk-stack.ps1
```
*(Add `-RestartChrome` to cleanly restart all Chrome processes, or roll back anytime with `.\scripts\restore-windhawk-stack.ps1`.)*

### 3. Windhawk Presets Included (`scripts/windhawk-presets/`)
- [`taskbar-styler-transparent.json`](scripts/windhawk-presets/taskbar-styler-transparent.json) — **Windows 11 Taskbar Styler** (`Background:=Transparent`, `Fill:=Transparent` for 100% transparent taskbar).
- [`chrome-acrylic-titlebar.json`](scripts/windhawk-presets/chrome-acrylic-titlebar.json) — **Chrome Acrylic Titlebar** (`Acrylic` backdrop, transparent inactive tabs & toolbar, translucent controls, hide duplicate caption buttons, download symbols).
- [`translucent-windows.json`](scripts/windhawk-presets/translucent-windows.json) — **Translucent Windows** (`Acrylic`, cleared `IncludeCustom`, `ExcludeCustom` for `explorer.exe`, `chrome.exe`, `vgc.exe`, `vgtray.exe`, `RiotClientServices.exe`, `VALORANT-Win64-Shipping.exe`, `TslGame.exe`, `BEService.exe`).

### Important Notes for Chrome Acrylic Titlebar
- **First-time Symbol Download:** After enabling **Chrome Acrylic Titlebar**, open Chrome and wait **~3–5 minutes** on first launch while Windhawk downloads Google's debug symbols (~1.1 GB). Once Windhawk's **Network** column drops to `0 Mbps`, end all `chrome.exe` tasks in Task Manager (or run `.\scripts\apply-windhawk-stack.ps1 -RestartChrome`) and reopen Chrome.
- **Chrome Updates Cleanup:** When Chrome updates to a new version, you can delete stale cached symbols from `C:\ProgramData\Windhawk\Engine\Symbols` to free disk space.

## Related Projects

- [spotify-wallpaper-engine-sync](https://github.com/Harilowji/spotify-wallpaper-engine-sync) — Sync Spotify playback with Wallpaper Engine.
- [antigravity-wallpaper-engine-theme](https://github.com/nimosocute/antigravity-wallpaper-engine-theme) — Neutral Frosted Glass design language & Wallpaper Engine companion.
