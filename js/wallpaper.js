import {
  BACKOFF_DELAYS_MS,
  DEFAULT_BRIDGE_HOST,
  FALLBACK_SVG_PATH,
  FETCH_TIMEOUT_MS
} from './config.js';
import { getState, subscribe } from './state.js';
import { loadLocalMedia } from './media-db.js';
import { disposeColorExtractor, extractAccentRgb } from './color-extractor.js';

const VIDEO_EXT_RE = /\.(mp4|webm|ogg|ogv|m4v|mov)(?:[?#].*)?$/i;
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|avif|bmp)(?:[?#].*)?$/i;
const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;
const DEFAULT_ACCENT_RGB = '255, 255, 255';

export function initWallpaper({ onStatusChange } = {}) {
  const fallbackEl = document.getElementById('bg-fallback');
  const imageEl = document.getElementById('bg-image');
  const videoEl = document.getElementById('bg-video');

  if (!fallbackEl || !imageEl || !videoEl) {
    return {
      reconnect() {},
      refreshLocalFallback() {},
      destroy() {}
    };
  }

  let activeMode = 'fallback';
  let activeSource = 'fallback';
  let activeTitle = '';
  let bridgeState = 'connecting';
  let currentPayloadKey = '';
  let mediaToken = 0;
  let isWindowBlurred = false;
  let destroyed = false;

  let currentBlobUrl = null;
  let fetchController = null;
  let retryTimer = null;
  let retryAttempt = 0;
  let sseSource = null;

  let activeImageCleanup = null;
  let activeVideoCleanup = null;
  let videoFrameTimer = null;

  function emitStatus() {
    if (typeof onStatusChange === 'function') {
      onStatusChange({
        bridgeState,
        activeSource,
        activeMode,
        title: activeTitle
      });
    }
  }

  function applyAccentRgb(rgbStr) {
    document.documentElement.style.setProperty('--accent-rgb', rgbStr || DEFAULT_ACCENT_RGB);
  }

  function parseHexToRgb(hex) {
    if (typeof hex !== 'string') {
      return null;
    }
    const m = HEX_COLOR_RE.exec(hex.trim());
    if (!m) {
      return null;
    }
    const n = parseInt(m[1], 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function updateAdaptiveColor(mediaEl, serverHex) {
    if (!getState().adaptiveAccent) {
      applyAccentRgb(DEFAULT_ACCENT_RGB);
      return;
    }
    const extracted = extractAccentRgb(mediaEl);
    if (extracted !== DEFAULT_ACCENT_RGB) {
      applyAccentRgb(extracted);
      return;
    }
    applyAccentRgb(parseHexToRgb(serverHex) || DEFAULT_ACCENT_RGB);
  }

  function getOrigin(port) {
    return `http://${DEFAULT_BRIDGE_HOST}:${port}`;
  }

  function resolveMediaUrl(rawUrl, port) {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      return null;
    }
    try {
      const base = rawUrl.trim().startsWith('/') ? getOrigin(port) : window.location.href;
      const parsed = new URL(rawUrl.trim(), base);
      if (
        parsed.protocol === 'http:' ||
        parsed.protocol === 'https:' ||
        parsed.protocol === 'chrome-extension:' ||
        parsed.protocol === 'blob:'
      ) {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  function revokeBlobUrl() {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
  }

  function clearActiveImageListeners() {
    if (activeImageCleanup) {
      activeImageCleanup();
      activeImageCleanup = null;
    }
  }

  function clearActiveVideoListeners() {
    if (videoFrameTimer !== null) {
      window.clearTimeout(videoFrameTimer);
      videoFrameTimer = null;
    }
    if (activeVideoCleanup) {
      activeVideoCleanup();
      activeVideoCleanup = null;
    }
  }

  function canPlayVideoNow() {
    if (destroyed || activeMode !== 'video' || document.hidden) {
      return false;
    }
    if (getState().pauseOnWindowBlur && isWindowBlurred) {
      return false;
    }
    return true;
  }

  function pauseVideoSafely() {
    if (!videoEl.paused) {
      videoEl.pause();
    }
  }

  function playVideoSafely() {
    if (!canPlayVideoNow() || !videoEl.getAttribute('src')) {
      return;
    }
    const p = videoEl.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  }

  function syncVideoPlayback() {
    if (activeMode !== 'video') {
      return;
    }
    if (canPlayVideoNow()) {
      playVideoSafely();
    } else {
      pauseVideoSafely();
    }
  }

  function releaseVideo() {
    clearActiveVideoListeners();
    videoEl.classList.remove('is-visible');
    pauseVideoSafely();
    if (videoEl.hasAttribute('src')) {
      videoEl.removeAttribute('src');
      delete videoEl.dataset.activeSrc;
      videoEl.load();
    }
  }

  function releaseImage() {
    clearActiveImageListeners();
    imageEl.classList.remove('is-visible');
    if (imageEl.hasAttribute('src')) {
      imageEl.removeAttribute('src');
      delete imageEl.dataset.activeSrc;
    }
  }

  function showSvgFallback() {
    mediaToken += 1;
    activeMode = 'fallback';
    activeSource = 'fallback';
    currentPayloadKey = '';

    releaseVideo();
    releaseImage();
    revokeBlobUrl();

    if (fallbackEl.getAttribute('src') !== FALLBACK_SVG_PATH) {
      fallbackEl.src = FALLBACK_SVG_PATH;
    }
    fallbackEl.classList.add('is-visible');
    applyAccentRgb(DEFAULT_ACCENT_RGB);
    emitStatus();
  }

  function showImage(url, sourceType, title, serverHex) {
    const token = ++mediaToken;
    activeMode = 'image';
    activeSource = sourceType;
    activeTitle = title || '';

    releaseVideo();
    clearActiveImageListeners();

    if (imageEl.dataset.activeSrc === url && imageEl.complete && imageEl.naturalWidth > 0) {
      imageEl.classList.add('is-visible');
      fallbackEl.classList.remove('is-visible');
      updateAdaptiveColor(imageEl, serverHex);
      emitStatus();
      return;
    }

    function onLoad() {
      clearActiveImageListeners();
      if (destroyed || token !== mediaToken) {
        return;
      }
      imageEl.classList.add('is-visible');
      fallbackEl.classList.remove('is-visible');
      updateAdaptiveColor(imageEl, serverHex);
      emitStatus();
    }

    function onError() {
      clearActiveImageListeners();
      if (destroyed || token !== mediaToken) {
        return;
      }
      if (sourceType === 'bridge') {
        activateFallbackChain();
      } else {
        showSvgFallback();
      }
    }

    activeImageCleanup = () => {
      imageEl.removeEventListener('load', onLoad);
      imageEl.removeEventListener('error', onError);
    };

    imageEl.addEventListener('load', onLoad);
    imageEl.addEventListener('error', onError);
    imageEl.dataset.activeSrc = url;
    imageEl.src = url;
  }

  function showVideo(url, sourceType, title, serverHex) {
    const token = ++mediaToken;
    activeMode = 'video';
    activeSource = sourceType;
    activeTitle = title || '';

    releaseImage();
    clearActiveVideoListeners();

    if (videoEl.dataset.activeSrc === url && videoEl.readyState >= 2) {
      videoEl.classList.add('is-visible');
      fallbackEl.classList.remove('is-visible');
      updateAdaptiveColor(videoEl, serverHex);
      syncVideoPlayback();
      emitStatus();
      return;
    }

    let extractedOnce = false;

    function extractVideoColorOnce() {
      if (destroyed || token !== mediaToken || extractedOnce) {
        return;
      }
      if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        extractedOnce = true;
        updateAdaptiveColor(videoEl, serverHex);
      }
    }

    function onPlaying() {
      if (destroyed || token !== mediaToken || extractedOnce) {
        return;
      }
      videoFrameTimer = window.setTimeout(() => {
        videoFrameTimer = null;
        extractVideoColorOnce();
      }, 150);
    }

    function onLoadedData() {
      if (destroyed || token !== mediaToken) {
        return;
      }
      videoEl.classList.add('is-visible');
      fallbackEl.classList.remove('is-visible');
      extractVideoColorOnce();
      syncVideoPlayback();
      emitStatus();
    }

    function onError() {
      clearActiveVideoListeners();
      if (destroyed || token !== mediaToken || !videoEl.getAttribute('src')) {
        return;
      }
      if (sourceType === 'bridge') {
        activateFallbackChain();
      } else {
        showSvgFallback();
      }
    }

    activeVideoCleanup = () => {
      videoEl.removeEventListener('loadeddata', onLoadedData);
      videoEl.removeEventListener('playing', onPlaying);
      videoEl.removeEventListener('error', onError);
    };

    videoEl.addEventListener('loadeddata', onLoadedData);
    videoEl.addEventListener('playing', onPlaying);
    videoEl.addEventListener('error', onError);
    videoEl.dataset.activeSrc = url;
    videoEl.src = url;

    if (canPlayVideoNow()) {
      playVideoSafely();
    } else {
      pauseVideoSafely();
    }
  }

  async function activateFallbackChain() {
    if (destroyed) {
      return;
    }
    currentPayloadKey = '';
    const record = await loadLocalMedia();
    if (destroyed) {
      return;
    }
    if (record?.blob) {
      revokeBlobUrl();
      const blobUrl = URL.createObjectURL(record.blob);
      currentBlobUrl = blobUrl;
      const title = record.fileName || 'Local Wallpaper';
      if (record.kind === 'video') {
        showVideo(blobUrl, 'local', title, '');
      } else {
        showImage(blobUrl, 'local', title, '');
      }
      return;
    }
    activeTitle = '';
    showSvgFallback();
  }

  function applyBridgePayload(rawPayload) {
    if (destroyed || !rawPayload || typeof rawPayload !== 'object') {
      return;
    }
    const payload =
      rawPayload.data && typeof rawPayload.data === 'object'
        ? rawPayload.data
        : rawPayload;

    const port = getState().bridgePort;
    const type = typeof payload.type === 'string' ? payload.type.trim().toLowerCase() : '';
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    const serverHex = typeof payload.accentColor === 'string' ? payload.accentColor : '';
    const url = resolveMediaUrl(payload.url, port);
    const key = `${type}|${url || ''}|${payload.timestamp || ''}|${title}`;

    if (key === currentPayloadKey && activeSource === 'bridge') {
      return;
    }
    currentPayloadKey = key;

    if (type === 'video' && url) {
      revokeBlobUrl();
      showVideo(url, 'bridge', title, serverHex);
      return;
    }

    if (type === 'image' && url) {
      revokeBlobUrl();
      showImage(url, 'bridge', title, serverHex);
      return;
    }

    if (type === 'scene') {
      if (url && VIDEO_EXT_RE.test(url)) {
        revokeBlobUrl();
        showVideo(url, 'bridge', title, serverHex);
        return;
      }
      if (url && IMAGE_EXT_RE.test(url)) {
        revokeBlobUrl();
        showImage(url, 'bridge', title, serverHex);
        return;
      }
    }

    activateFallbackChain();
  }

  function closeRealtimeChannel() {
    if (sseSource) {
      sseSource.close();
      sseSource = null;
    }
  }

  function clearRetryTimer() {
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function scheduleBackoffFetch() {
    if (destroyed || document.hidden || retryTimer !== null) {
      return;
    }
    const idx = Math.min(retryAttempt, BACKOFF_DELAYS_MS.length - 1);
    const delay = BACKOFF_DELAYS_MS[idx];
    retryAttempt += 1;

    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      if (!destroyed && !document.hidden) {
        connectBridge();
      }
    }, delay);
  }

  function openRealtimeChannel(port) {
    closeRealtimeChannel();
    if (destroyed || typeof EventSource !== 'function') {
      return;
    }

    const es = new EventSource(`${getOrigin(port)}/api/events`);
    sseSource = es;

    es.addEventListener('wallpaper', (event) => {
      if (destroyed || sseSource !== es) {
        return;
      }
      try {
        bridgeState = 'live';
        applyBridgePayload(JSON.parse(event.data));
      } catch {
        // Ignore malformed event payloads
      }
    });

    es.onerror = () => {
      if (sseSource !== es) {
        return;
      }
      es.close();
      sseSource = null;
      if (!destroyed) {
        bridgeState = 'offline';
        emitStatus();
        scheduleBackoffFetch();
      }
    };
  }

  async function connectBridge() {
    if (destroyed) {
      return;
    }

    clearRetryTimer();
    closeRealtimeChannel();
    if (fetchController) {
      fetchController.abort();
    }

    const port = getState().bridgePort;
    const controller = new AbortController();
    fetchController = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    bridgeState = 'connecting';
    emitStatus();

    try {
      const res = await fetch(`${getOrigin(port)}/api/current-wallpaper`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();
      if (destroyed) {
        return;
      }

      retryAttempt = 0;
      bridgeState = 'live';
      applyBridgePayload(data);
      openRealtimeChannel(port);
    } catch {
      if (destroyed || (controller.signal.aborted && document.hidden)) {
        return;
      }
      bridgeState = 'offline';
      emitStatus();
      if (activeSource === 'bridge' || activeMode === 'fallback') {
        await activateFallbackChain();
      }
      scheduleBackoffFetch();
    } finally {
      window.clearTimeout(timeoutId);
      if (fetchController === controller) {
        fetchController = null;
      }
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      pauseVideoSafely();
      clearRetryTimer();
      closeRealtimeChannel();
      if (fetchController) {
        fetchController.abort();
        fetchController = null;
      }
    } else {
      if (document.hasFocus()) {
        isWindowBlurred = false;
      }
      syncVideoPlayback();
      if (!sseSource && !fetchController && retryTimer === null) {
        connectBridge();
      }
    }
  }

  function handleWindowBlur() {
    isWindowBlurred = true;
    if (getState().pauseOnWindowBlur) {
      pauseVideoSafely();
    }
  }

  function handleWindowFocus() {
    isWindowBlurred = false;
    syncVideoPlayback();
  }

  const unsubscribe = subscribe((next, prev) => {
    if (next.bridgePort !== prev.bridgePort) {
      retryAttempt = 0;
      currentPayloadKey = '';
      connectBridge();
    }
    if (next.pauseOnWindowBlur !== prev.pauseOnWindowBlur) {
      syncVideoPlayback();
    }
    if (next.adaptiveAccent !== prev.adaptiveAccent) {
      if (!next.adaptiveAccent) {
        applyAccentRgb(DEFAULT_ACCENT_RGB);
      } else if (activeMode === 'video') {
        updateAdaptiveColor(videoEl, '');
      } else if (activeMode === 'image') {
        updateAdaptiveColor(imageEl, '');
      }
    }
  });

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('blur', handleWindowBlur);
  window.addEventListener('focus', handleWindowFocus);

  connectBridge();

  return {
    reconnect() {
      retryAttempt = 0;
      currentPayloadKey = '';
      connectBridge();
    },
    async refreshLocalFallback() {
      if (bridgeState !== 'live' || activeSource !== 'bridge') {
        await activateFallbackChain();
      }
    },
    destroy() {
      destroyed = true;
      unsubscribe();
      clearRetryTimer();
      closeRealtimeChannel();
      if (fetchController) {
        fetchController.abort();
        fetchController = null;
      }
      releaseVideo();
      releaseImage();
      revokeBlobUrl();
      disposeColorExtractor();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    }
  };
}
