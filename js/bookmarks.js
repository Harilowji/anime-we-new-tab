const SVG_NS = 'http://www.w3.org/2000/svg';
const BAR_TITLE_RE = /^(bookmarks?\s*bar|thanh dấu trang)$/i;

function createSvgIcon(className, pathD) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', pathD);
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.4');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

function createFolderSvg() {
  return createSvgIcon(
    'bookmark-svg',
    'M1.75 4.25A1.25 1.25 0 0 1 3 3h2.85c.38 0 .74.17.98.47l.72.9c.14.18.36.28.59.28H13A1.25 1.25 0 0 1 14.25 5.9v5.85A1.25 1.25 0 0 1 13 13H3a1.25 1.25 0 0 1-1.25-1.25V4.25Z'
  );
}

function createGlobeSvg() {
  return createSvgIcon(
    'bookmark-svg',
    'M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5ZM2.15 8h11.7M8 1.75c1.72 1.75 2.6 3.83 2.6 6.25S9.72 12.5 8 14.25C6.28 12.5 5.4 10.42 5.4 8S6.28 3.5 8 1.75Z'
  );
}

function createChevronSvg() {
  return createSvgIcon('bookmark-chevron', 'M4.5 6.25 8 9.75l3.5-3.5');
}

function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'ftp:';
  } catch {
    return false;
  }
}

function buildFaviconUrl(pageUrl) {
  const getURL = globalThis.chrome?.runtime?.getURL;
  if (!getURL || !isSafeHttpUrl(pageUrl)) {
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

function getNodeLabel(node) {
  const title = typeof node.title === 'string' ? node.title.trim() : '';
  if (title) {
    return title;
  }
  if (typeof node.url === 'string' && node.url) {
    try {
      return new URL(node.url).hostname || node.url;
    } catch {
      return node.url;
    }
  }
  return 'Untitled';
}

function collectNodes(nodes, predicate, out) {
  if (!Array.isArray(nodes)) {
    return;
  }
  for (const node of nodes) {
    if (predicate(node)) {
      out.push(node);
    }
    if (Array.isArray(node.children)) {
      collectNodes(node.children, predicate, out);
    }
  }
}

function resolveBookmarksBarChildren(tree) {
  const typedBars = [];
  collectNodes(tree, (n) => n.folderType === 'bookmarks-bar', typedBars);
  if (typedBars.length > 0) {
    const ordered = typedBars.slice().sort((a, b) => Number(Boolean(b.syncing)) - Number(Boolean(a.syncing)));
    const merged = [];
    for (const bar of ordered) {
      if (Array.isArray(bar.children) && bar.children.length > 0) {
        merged.push(...bar.children);
      }
    }
    if (merged.length > 0) {
      return merged;
    }
  }

  const byId = [];
  collectNodes(tree, (n) => n.id === '1' && Array.isArray(n.children) && n.children.length > 0, byId);
  if (byId.length > 0) {
    return byId[0].children;
  }

  const byTitle = [];
  collectNodes(
    tree,
    (n) => Array.isArray(n.children) && n.children.length > 0 && BAR_TITLE_RE.test((n.title || '').trim()),
    byTitle
  );
  if (byTitle.length > 0) {
    return byTitle[0].children;
  }

  const anyPopulated = [];
  collectNodes(
    tree,
    (n) =>
      n.id !== '0' &&
      Array.isArray(n.children) &&
      n.children.some((c) => Boolean(c.url) || (Array.isArray(c.children) && c.children.length > 0)),
    anyPopulated
  );
  return anyPopulated.length > 0 ? anyPopulated[0].children : [];
}

export function initBookmarks() {
  const wrapEl = document.getElementById('bookmarks-wrap');
  const trackEl = document.getElementById('bookmarks-track');
  const overflowBtn = document.getElementById('bookmarks-overflow-btn');
  const dropdownLayer = document.getElementById('bookmark-dropdown-layer');

  if (!wrapEl || !trackEl || !overflowBtn || !dropdownLayer) {
    return () => {};
  }

  const bookmarksApi = globalThis.chrome?.bookmarks;
  let activeTriggerBtn = null;
  let refreshTimerId = null;
  let layoutRafId = null;
  let destroyed = false;

  let renderedEntries = [];
  let overflowNodes = [];

  function createFavicon(pageUrl) {
    const iconUrl = buildFaviconUrl(pageUrl);
    if (!iconUrl) {
      return createGlobeSvg();
    }
    const img = document.createElement('img');
    img.className = 'bookmark-icon';
    img.width = 16;
    img.height = 16;
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.src = iconUrl;
    img.addEventListener(
      'error',
      () => {
        if (img.parentNode) {
          img.replaceWith(createGlobeSvg());
        }
      },
      { once: true }
    );
    return img;
  }

  function createBookmarkLink(node, linkClass, titleClass) {
    const link = document.createElement('a');
    link.className = linkClass;
    const label = getNodeLabel(node);

    if (isSafeHttpUrl(node.url)) {
      link.href = node.url;
      link.title = node.title ? `${label}\n${node.url}` : node.url;
    } else {
      link.href = '#';
      link.title = label;
      link.addEventListener('click', (e) => e.preventDefault());
    }

    link.appendChild(createFavicon(node.url));
    const span = document.createElement('span');
    span.className = titleClass;
    span.textContent = label;
    link.appendChild(span);
    return link;
  }

  function closeDropdown(restoreFocus = false) {
    if (activeTriggerBtn) {
      activeTriggerBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        activeTriggerBtn.focus({ preventScroll: true });
      }
    }
    activeTriggerBtn = null;
    dropdownLayer.hidden = true;
    dropdownLayer.replaceChildren();
  }

  function appendDropdownNodes(container, nodes) {
    if (!Array.isArray(nodes) || nodes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'dropdown-empty';
      empty.textContent = 'Empty folder';
      container.appendChild(empty);
      return;
    }

    for (const child of nodes) {
      if (Array.isArray(child.children)) {
        const subBtn = document.createElement('button');
        subBtn.type = 'button';
        subBtn.className = 'dropdown-entry dropdown-folder-toggle';
        subBtn.setAttribute('aria-expanded', 'false');
        subBtn.appendChild(createFolderSvg());

        const subTitle = document.createElement('span');
        subTitle.className = 'dropdown-entry-title';
        subTitle.textContent = getNodeLabel(child);
        subBtn.appendChild(subTitle);
        subBtn.appendChild(createChevronSvg());

        const subList = document.createElement('div');
        subList.className = 'dropdown-subfolder-children';
        subList.hidden = true;
        appendDropdownNodes(subList, child.children);

        subBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const open = subBtn.getAttribute('aria-expanded') === 'true';
          subBtn.setAttribute('aria-expanded', open ? 'false' : 'true');
          subList.hidden = open;
        });

        container.appendChild(subBtn);
        container.appendChild(subList);
      } else if (child.url) {
        const item = createBookmarkLink(child, 'dropdown-entry', 'dropdown-entry-title');
        item.setAttribute('role', 'menuitem');
        container.appendChild(item);
      }
    }
  }

  function positionDropdownWithCollision(triggerBtn) {
    const rect = triggerBtn.getBoundingClientRect();
    const margin = 10;

    dropdownLayer.style.left = '0px';
    dropdownLayer.style.top = '0px';
    dropdownLayer.hidden = false;

    const menuWidth = dropdownLayer.offsetWidth;
    const menuHeight = dropdownLayer.offsetHeight;

    let left = rect.left;
    if (left + menuWidth > window.innerWidth - margin) {
      left = rect.right - menuWidth;
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - menuWidth - margin));

    let top = rect.bottom + 8;
    if (top + menuHeight > window.innerHeight - margin && rect.top - menuHeight - 8 >= margin) {
      top = rect.top - menuHeight - 8;
    }

    dropdownLayer.style.left = `${Math.round(left)}px`;
    dropdownLayer.style.top = `${Math.round(top)}px`;
  }

  function openMenu(nodes, triggerBtn) {
    const alreadyOpen = activeTriggerBtn === triggerBtn && !dropdownLayer.hidden;
    closeDropdown(false);
    if (alreadyOpen) {
      return;
    }

    activeTriggerBtn = triggerBtn;
    triggerBtn.setAttribute('aria-expanded', 'true');

    const fragment = document.createDocumentFragment();
    appendDropdownNodes(fragment, nodes);
    dropdownLayer.replaceChildren(fragment);
    positionDropdownWithCollision(triggerBtn);
  }

  function recomputeOverflow() {
    if (destroyed || wrapEl.hidden || renderedEntries.length === 0) {
      return;
    }

    // Reset all items visible first to measure natural fit
    for (const entry of renderedEntries) {
      entry.el.hidden = false;
    }
    overflowBtn.hidden = true;
    overflowNodes = [];

    if (trackEl.scrollWidth <= trackEl.clientWidth + 1) {
      return;
    }

    // Reveal overflow button first so trackEl.clientWidth reflects space reserved for "..."
    overflowBtn.hidden = false;

    const hiddenTail = [];
    for (let i = renderedEntries.length - 1; i >= 0; i -= 1) {
      if (trackEl.scrollWidth <= trackEl.clientWidth + 1) {
        break;
      }
      const entry = renderedEntries[i];
      entry.el.hidden = true;
      hiddenTail.push(entry.node);
    }

    overflowNodes = hiddenTail.reverse();
    if (overflowNodes.length === 0) {
      overflowBtn.hidden = true;
    }
  }

  function scheduleOverflowCheck() {
    if (layoutRafId !== null) {
      window.cancelAnimationFrame(layoutRafId);
    }
    layoutRafId = window.requestAnimationFrame(() => {
      layoutRafId = null;
      recomputeOverflow();
    });
  }

  function renderBar(nodes) {
    closeDropdown(false);
    renderedEntries = [];
    overflowNodes = [];

    if (!Array.isArray(nodes) || nodes.length === 0) {
      wrapEl.hidden = true;
      overflowBtn.hidden = true;
      trackEl.replaceChildren();
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const node of nodes) {
      if (Array.isArray(node.children)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bookmark-item';
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-haspopup', 'menu');
        btn.title = getNodeLabel(node);

        btn.appendChild(createFolderSvg());
        const titleSpan = document.createElement('span');
        titleSpan.className = 'bookmark-title';
        titleSpan.textContent = getNodeLabel(node);
        btn.appendChild(titleSpan);
        btn.appendChild(createChevronSvg());

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          openMenu(node.children || [], btn);
        });

        renderedEntries.push({ el: btn, node });
        fragment.appendChild(btn);
      } else if (node.url) {
        const link = createBookmarkLink(node, 'bookmark-item', 'bookmark-title');
        renderedEntries.push({ el: link, node });
        fragment.appendChild(link);
      }
    }

    if (renderedEntries.length === 0) {
      wrapEl.hidden = true;
      overflowBtn.hidden = true;
      trackEl.replaceChildren();
      return;
    }

    wrapEl.hidden = false;
    trackEl.replaceChildren(fragment);
    recomputeOverflow();
    scheduleOverflowCheck();
  }

  async function loadBookmarks() {
    if (destroyed || !bookmarksApi?.getTree) {
      wrapEl.hidden = true;
      return;
    }
    try {
      const tree = await bookmarksApi.getTree();
      if (destroyed) {
        return;
      }
      renderBar(resolveBookmarksBarChildren(tree));
    } catch {
      if (!destroyed) {
        wrapEl.hidden = true;
      }
    }
  }

  function scheduleRefresh() {
    if (destroyed) {
      return;
    }
    if (refreshTimerId !== null) {
      window.clearTimeout(refreshTimerId);
    }
    refreshTimerId = window.setTimeout(() => {
      refreshTimerId = null;
      loadBookmarks();
    }, 150);
  }

  function handleOverflowClick(e) {
    e.stopPropagation();
    openMenu(overflowNodes, overflowBtn);
  }

  function handleDocClick(e) {
    if (dropdownLayer.hidden) {
      return;
    }
    if (dropdownLayer.contains(e.target) || (activeTriggerBtn && activeTriggerBtn.contains(e.target))) {
      return;
    }
    closeDropdown(false);
  }

  function handleDocKeyDown(e) {
    if (e.key === 'Escape' && !dropdownLayer.hidden) {
      e.preventDefault();
      closeDropdown(true);
    }
  }

  function handleResize() {
    if (!dropdownLayer.hidden) {
      closeDropdown(false);
    }
    scheduleOverflowCheck();
  }

  overflowBtn.addEventListener('click', handleOverflowClick);
  document.addEventListener('click', handleDocClick);
  document.addEventListener('keydown', handleDocKeyDown);
  window.addEventListener('resize', handleResize);

  const bookmarkEvents = [
    bookmarksApi?.onCreated,
    bookmarksApi?.onRemoved,
    bookmarksApi?.onChanged,
    bookmarksApi?.onMoved
  ];
  for (const evt of bookmarkEvents) {
    evt?.addListener?.(scheduleRefresh);
  }

  loadBookmarks();

  return function destroyBookmarks() {
    destroyed = true;
    if (refreshTimerId !== null) {
      window.clearTimeout(refreshTimerId);
      refreshTimerId = null;
    }
    if (layoutRafId !== null) {
      window.cancelAnimationFrame(layoutRafId);
      layoutRafId = null;
    }
    overflowBtn.removeEventListener('click', handleOverflowClick);
    document.removeEventListener('click', handleDocClick);
    document.removeEventListener('keydown', handleDocKeyDown);
    window.removeEventListener('resize', handleResize);
    for (const evt of bookmarkEvents) {
      evt?.removeListener?.(scheduleRefresh);
    }
    closeDropdown(false);
  };
}
