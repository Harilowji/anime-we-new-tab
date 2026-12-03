export const DEFAULT_BRIDGE_HOST = '127.0.0.1';
export const DEFAULT_BRIDGE_PORT = 47291;

export const FALLBACK_SVG_PATH = 'assets/fallback.svg';

export const BACKOFF_DELAYS_MS = Object.freeze([3000, 6000, 15000, 30000]);
export const FETCH_TIMEOUT_MS = 1800;

export const SEARCH_ENGINES = Object.freeze([
  Object.freeze({
    id: 'google',
    name: 'Google',
    bang: '!g',
    url: 'https://www.google.com/search?q=',
    placeholder: 'Search Google or enter URL...',
    svgPath:
      'M12.24 10.28v3.72h5.22c-.22 1.2-.9 2.22-1.92 2.9v2.4h3.1c1.8-1.66 2.84-4.1 2.84-7 0-.68-.06-1.34-.18-1.96h-9.06Z M12 21c2.6 0 4.78-.86 6.38-2.34l-3.1-2.4c-.86.58-1.96.92-3.28.92-2.52 0-4.66-1.7-5.42-4H3.38v2.48A9.62 9.62 0 0 0 12 21Z M6.58 13.18A5.78 5.78 0 0 1 6.28 11.4c0-.62.12-1.22.3-1.78V7.14H3.38A9.62 9.62 0 0 0 2.38 11.4c0 1.56.38 3.04 1 4.26l3.2-2.48Z M12 5.62c1.42 0 2.68.48 3.68 1.44l2.76-2.76C16.76 2.74 14.58 1.8 12 1.8a9.62 9.62 0 0 0-8.62 5.34l3.2 2.48c.76-2.3 2.9-4 5.42-4Z'
  }),
  Object.freeze({
    id: 'youtube',
    name: 'YouTube',
    bang: '!yt',
    url: 'https://www.youtube.com/results?search_query=',
    placeholder: 'Search YouTube...',
    svgPath:
      'M21.6 7.2a2.76 2.76 0 0 0-1.94-1.95C17.94 4.8 12 4.8 12 4.8s-5.94 0-7.66.45A2.76 2.76 0 0 0 2.4 7.2 28.8 28.8 0 0 0 2 12a28.8 28.8 0 0 0 .4 4.8 2.76 2.76 0 0 0 1.94 1.95c1.72.45 7.66.45 7.66.45s5.94 0 7.66-.45a2.76 2.76 0 0 0 1.94-1.95A28.8 28.8 0 0 0 22 12a28.8 28.8 0 0 0-.4-4.8ZM10 15.1V8.9l5.2 3.1-5.2 3.1Z'
  }),
  Object.freeze({
    id: 'github',
    name: 'GitHub',
    bang: '!gh',
    url: 'https://github.com/search?q=',
    placeholder: 'Search GitHub repositories...',
    svgPath:
      'M12 2C6.47 2 2 6.48 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.15-1.11-1.46-1.11-1.46-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.55-1.11-4.55-4.95 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02A9.56 9.56 0 0 1 12 6.84c.85 0 1.71.12 2.51.34 1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10.02 10.02 0 0 0 22 12c0-5.52-4.48-10-10-10Z'
  }),
  Object.freeze({
    id: 'codeforces',
    name: 'Codeforces',
    bang: '!cf',
    url: 'https://codeforces.com/search?query=',
    placeholder: 'Search Codeforces...',
    svgPath:
      'M4.5 10.5A1.5 1.5 0 0 1 6 12v6a1.5 1.5 0 0 1-3 0v-6a1.5 1.5 0 0 1 1.5-1.5Zm7.5-6A1.5 1.5 0 0 1 13.5 6v12a1.5 1.5 0 0 1-3 0V6A1.5 1.5 0 0 1 12 4.5Zm7.5 3A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-3 0V9a1.5 1.5 0 0 1 1.5-1.5Z'
  })
]);

export const DEFAULT_QUICK_DOCK = Object.freeze([
  { id: 'github', name: 'GitHub', url: 'https://github.com/' },
  { id: 'codeforces', name: 'Codeforces', url: 'https://codeforces.com/' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/' },
  { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/' },
  { id: 'facebook', name: 'Facebook', url: 'https://www.facebook.com/' }
]);

export const LAYOUT_PRESETS = Object.freeze([
  { id: 'lower-third', label: 'Lower Third', wireframeClass: 'wf-lower-third' },
  { id: 'center', label: 'Center', wireframeClass: 'wf-center' },
  { id: 'editorial-left', label: 'Editorial Left', wireframeClass: 'wf-editorial' },
  { id: 'minimal', label: 'Minimal', wireframeClass: 'wf-minimal' }
]);

export const DEFAULT_SETTINGS = Object.freeze({
  layout: 'lower-third',
  glassBlur: 18,
  glassOpacity: 0.42,
  glassSat: 145,
  wallpaperDim: 0.14,
  accentStrength: 0.65,
  showBookmarks: true,
  showClock: true,
  showSeconds: false,
  use24Hour: true,
  showDock: true,
  adaptiveAccent: true,
  pauseOnWindowBlur: true,
  bridgePort: DEFAULT_BRIDGE_PORT,
  quickDock: DEFAULT_QUICK_DOCK.map((item) => ({ ...item }))
});
