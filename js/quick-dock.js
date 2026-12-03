import { getState, subscribe } from './state.js';

function buildFaviconUrl(pageUrl) {
  const getURL = globalThis.chrome?.runtime?.getURL;
  if (!getURL) {
    return null;
  }
  try {
    const iconUrl = new URL(getURL('/_favicon/'));
    iconUrl.searchParams.set('pageUrl', pageUrl);
    iconUrl.searchParams.set('size', '32');
    return iconUrl.toString();
  } catch {
    return null;
  }
}

function createLetterFallback(name) {
  const span = document.createElement('span');
  span.className = 'dock-letter';
  span.textContent = (name || '?').trim().charAt(0).toUpperCase() || '?';
  return span;
}

export function initQuickDock() {
  const dockEl = document.getElementById('quick-dock');
  if (!dockEl) {
    return () => {};
  }

  function renderDock(items) {
    const fragment = document.createDocumentFragment();

    for (const item of items) {
      const link = document.createElement('a');
      link.className = 'dock-item glass-surface';
      link.href = item.url;
      link.setAttribute('aria-label', item.name);

      const iconUrl = buildFaviconUrl(item.url);
      if (iconUrl) {
        const img = document.createElement('img');
        img.className = 'dock-icon';
        img.width = 20;
        img.height = 20;
        img.alt = '';
        img.decoding = 'async';
        img.src = iconUrl;
        img.addEventListener(
          'error',
          () => {
            if (img.parentNode) {
              img.replaceWith(createLetterFallback(item.name));
            }
          },
          { once: true }
        );
        link.appendChild(img);
      } else {
        link.appendChild(createLetterFallback(item.name));
      }

      const tooltip = document.createElement('span');
      tooltip.className = 'dock-tooltip';
      tooltip.textContent = item.name;
      link.appendChild(tooltip);

      fragment.appendChild(link);
    }

    dockEl.replaceChildren(fragment);
  }

  renderDock(getState().quickDock);

  const unsubscribe = subscribe((next, prev) => {
    if (next.quickDock !== prev.quickDock) {
      renderDock(next.quickDock);
    }
  });

  return function destroyQuickDock() {
    unsubscribe();
  };
}
