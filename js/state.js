import { DEFAULT_BRIDGE_PORT, DEFAULT_SETTINGS, LAYOUT_PRESETS } from './config.js';

const STORAGE_KEY = 'anime_we_v2_settings';
const VALID_LAYOUTS = new Set(LAYOUT_PRESETS.map((p) => p.id));

function clamp(num, min, max, fallback) {
  const n = Number(num);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, n));
}

function sanitizeDockItems(items) {
  if (!Array.isArray(items)) {
    return DEFAULT_SETTINGS.quickDock.map((item) => ({ ...item }));
  }
  const clean = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 40) : '';
    const url = typeof item.url === 'string' ? item.url.trim() : '';
    if (!name || !url) {
      continue;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        clean.push({
          id: typeof item.id === 'string' && item.id ? item.id : `custom_${clean.length}`,
          name,
          url: parsed.toString()
        });
      }
    } catch {
      // Skip invalid URLs
    }
    if (clean.length >= 12) {
      break;
    }
  }
  return clean;
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const port = Math.trunc(clamp(src.bridgePort, 1, 65535, DEFAULT_BRIDGE_PORT));
  return {
    layout: VALID_LAYOUTS.has(src.layout) ? src.layout : DEFAULT_SETTINGS.layout,
    glassBlur: clamp(src.glassBlur, 0, 32, DEFAULT_SETTINGS.glassBlur),
    glassOpacity: clamp(src.glassOpacity, 0.15, 0.75, DEFAULT_SETTINGS.glassOpacity),
    glassSat: clamp(src.glassSat, 100, 200, DEFAULT_SETTINGS.glassSat),
    wallpaperDim: clamp(src.wallpaperDim, 0, 0.65, DEFAULT_SETTINGS.wallpaperDim),
    accentStrength: clamp(src.accentStrength, 0, 1, DEFAULT_SETTINGS.accentStrength),
    showBookmarks: typeof src.showBookmarks === 'boolean' ? src.showBookmarks : DEFAULT_SETTINGS.showBookmarks,
    showClock: typeof src.showClock === 'boolean' ? src.showClock : DEFAULT_SETTINGS.showClock,
    showSeconds: typeof src.showSeconds === 'boolean' ? src.showSeconds : DEFAULT_SETTINGS.showSeconds,
    use24Hour: typeof src.use24Hour === 'boolean' ? src.use24Hour : DEFAULT_SETTINGS.use24Hour,
    showDock: typeof src.showDock === 'boolean' ? src.showDock : DEFAULT_SETTINGS.showDock,
    adaptiveAccent: typeof src.adaptiveAccent === 'boolean' ? src.adaptiveAccent : DEFAULT_SETTINGS.adaptiveAccent,
    pauseOnWindowBlur:
      typeof src.pauseOnWindowBlur === 'boolean' ? src.pauseOnWindowBlur : DEFAULT_SETTINGS.pauseOnWindowBlur,
    bridgePort: port,
    quickDock: sanitizeDockItems(src.quickDock)
  };
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return sanitizeSettings(JSON.parse(raw));
    }
  } catch {
    // Ignore storage read errors
  }
  return sanitizeSettings(DEFAULT_SETTINGS);
}

let state = loadInitialState();
let zenMode = false;
const listeners = new Set();

export function applyStateToDom(currentState) {
  const rootStyle = document.documentElement.style;
  const elevatedOpacity = Math.min(0.88, Math.max(currentState.glassOpacity + 0.24, 0.58));

  rootStyle.setProperty('--glass-blur', `${currentState.glassBlur}px`);
  rootStyle.setProperty('--glass-opacity', String(currentState.glassOpacity));
  rootStyle.setProperty('--glass-elevated-opacity', elevatedOpacity.toFixed(2));
  rootStyle.setProperty('--glass-sat', `${currentState.glassSat}%`);
  rootStyle.setProperty('--wallpaper-dim', String(currentState.wallpaperDim));
  rootStyle.setProperty('--accent-strength', String(currentState.accentStrength));

  if (document.body) {
    document.body.dataset.layout = currentState.layout;
    document.body.dataset.showBookmarks = String(currentState.showBookmarks);
    document.body.dataset.showClock = String(currentState.showClock);
    document.body.dataset.showDock = String(currentState.showDock);
    document.body.dataset.zen = String(zenMode);
  }
}

function persistState(nextState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
  } catch {
    // Ignore storage quota errors
  }
}

function notify(prevState) {
  for (const fn of listeners) {
    try {
      fn(state, prevState);
    } catch {
      // Keep remaining subscribers running
    }
  }
}

export function getState() {
  return state;
}

export function isZenMode() {
  return zenMode;
}

export function setZenMode(active) {
  zenMode = Boolean(active);
  if (document.body) {
    document.body.dataset.zen = String(zenMode);
  }
}

export function toggleZenMode() {
  setZenMode(!zenMode);
  return zenMode;
}

export function updateState(patch) {
  const prevState = state;
  state = sanitizeSettings({ ...state, ...patch });
  applyStateToDom(state);
  persistState(state);
  notify(prevState);
  return state;
}

export function resetState() {
  const prevState = state;
  state = sanitizeSettings(DEFAULT_SETTINGS);
  applyStateToDom(state);
  persistState(state);
  notify(prevState);
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

applyStateToDom(state);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const prevState = state;
      state = sanitizeSettings(JSON.parse(e.newValue));
      applyStateToDom(state);
      notify(prevState);
    } catch {}
  });
}
