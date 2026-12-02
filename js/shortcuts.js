(function (global) {
  'use strict';

  const AnimeWE = global.AnimeWE || (global.AnimeWE = {});
  const MAX_SHORTCUTS = 10;

  const AVATAR_COLORS = [
    '#5e81ac',
    '#8854d0',
    '#eb3b5a',
    '#20bf6b',
    '#fa8231',
    '#2d98da',
    '#a55eea',
    '#4b7bec'
  ];

  /**
   * Renders the 2x5 circular shortcut grid from chrome.topSites.
   * Uses textContent exclusively (never innerHTML) to prevent XSS.
   */
  function initShortcuts() {
    const gridEl = document.getElementById('shortcuts-grid');
    if (!gridEl) {
      return function noop() {};
    }

    const topSitesApi = global.chrome?.topSites;
    const runtimeApi = global.chrome?.runtime;
    let destroyed = false;

    function isSafeHttpUrl(rawUrl) {
      if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
        return false;
      }
      try {
        const parsed = new URL(rawUrl);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    }

    function buildFaviconUrl(pageUrl) {
      if (!runtimeApi?.getURL || !isSafeHttpUrl(pageUrl)) {
        return null;
      }
      try {
        const url = new URL(runtimeApi.getURL('/_favicon/'));
        url.searchParams.set('pageUrl', pageUrl);
        url.searchParams.set('size', '32');
        return url.toString();
      } catch {
        return null;
      }
    }

    function getShortLabel(site) {
      const rawTitle = typeof site.title === 'string' ? site.title.trim() : '';
      if (rawTitle) {
        return rawTitle;
      }
      try {
        return new URL(site.url).hostname.replace(/^www\./, '');
      } catch {
        return 'Site';
      }
    }

    function createLetterAvatar(label) {
      const badge = document.createElement('span');
      badge.className = 'shortcut-letter-avatar';
      const firstChar = (label || '?').charAt(0).toUpperCase();
      const colorIdx = firstChar.charCodeAt(0) % AVATAR_COLORS.length;
      badge.style.backgroundColor = AVATAR_COLORS[colorIdx];
      badge.textContent = firstChar;
      return badge;
    }

    function renderSites(sites) {
      if (destroyed) {
        return;
      }

      const validSites = (Array.isArray(sites) ? sites : [])
        .filter((s) => s && isSafeHttpUrl(s.url))
        .slice(0, MAX_SHORTCUTS);

      if (validSites.length === 0) {
        gridEl.replaceChildren();
        return;
      }

      const fragment = document.createDocumentFragment();

      for (const site of validSites) {
        const label = getShortLabel(site);

        const tile = document.createElement('a');
        tile.className = 'shortcut-tile';
        tile.href = site.url;
        tile.title = `${label}\n${site.url}`;

        const circle = document.createElement('div');
        circle.className = 'shortcut-icon-circle';

        const iconUrl = buildFaviconUrl(site.url);
        if (iconUrl) {
          const img = document.createElement('img');
          img.className = 'shortcut-icon';
          img.width = 24;
          img.height = 24;
          img.alt = '';
          img.decoding = 'async';
          img.src = iconUrl;
          img.addEventListener(
            'error',
            function onIconError() {
              if (img.parentNode) {
                img.replaceWith(createLetterAvatar(label));
              }
            },
            { once: true }
          );
          circle.appendChild(img);
        } else {
          circle.appendChild(createLetterAvatar(label));
        }

        const titleSpan = document.createElement('span');
        titleSpan.className = 'shortcut-title';
        titleSpan.textContent = label;

        tile.appendChild(circle);
        tile.appendChild(titleSpan);
        fragment.appendChild(tile);
      }

      gridEl.replaceChildren(fragment);
    }

    async function loadTopSites() {
      if (!topSitesApi?.get) {
        return;
      }
      try {
        const sites = await topSitesApi.get();
        renderSites(sites);
      } catch {
        // Keep empty grid silently on permission error
      }
    }

    loadTopSites();

    return function destroyShortcuts() {
      destroyed = true;
    };
  }

  AnimeWE.initShortcuts = initShortcuts;
})(window);
