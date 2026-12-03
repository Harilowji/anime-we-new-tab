import { LAYOUT_PRESETS } from './config.js';
import { getState, resetState, subscribe, updateState } from './state.js';
import { clearLocalMedia, loadLocalMedia, saveLocalMedia } from './media-db.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function createCloseSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', 'M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.6');
  p.setAttribute('stroke-linecap', 'round');
  svg.appendChild(p);
  return svg;
}

function createSection(titleText) {
  const sec = el('section', 'drawer-section');
  sec.appendChild(el('div', 'section-label', titleText));
  return sec;
}

export function initCustomizer({ wallpaperController }) {
  const triggerBtn = document.getElementById('customizer-trigger');
  const backdrop = document.getElementById('drawer-backdrop');
  const drawer = document.getElementById('customizer-drawer');

  if (!triggerBtn || !backdrop || !drawer) {
    return { isOpen: () => false, updateBridgeStatus() {}, destroy() {} };
  }

  let open = false;
  let lastStatus = { bridgeState: 'connecting', activeSource: 'fallback', title: '' };

  const header = el('div', 'drawer-header');
  header.appendChild(el('h2', 'drawer-title', 'Customize New Tab'));
  const closeBtn = el('button', 'drawer-close-btn');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Close Customizer');
  closeBtn.appendChild(createCloseSvg());
  header.appendChild(closeBtn);

  const body = el('div', 'drawer-body');

  const bridgeSection = createSection('Wallpaper Engine Bridge');
  const bridgeCard = el('div', 'bridge-card');
  const statusRow = el('div', 'bridge-status-row');
  const bridgeDot = el('span', 'bridge-dot');
  bridgeDot.dataset.state = 'connecting';
  const bridgeStatusText = el('span', 'bridge-status-text', 'CONNECTING');
  const bridgeWpTitle = el('span', 'bridge-wp-title', '');
  statusRow.append(bridgeDot, bridgeStatusText, bridgeWpTitle);

  const bridgeControls = el('div', 'bridge-controls');
  const portInput = el('input', 'drawer-input drawer-input-mono');
  portInput.type = 'number';
  portInput.min = '1';
  portInput.max = '65535';
  portInput.value = String(getState().bridgePort);
  portInput.setAttribute('aria-label', 'Bridge Port');

  const reconnectBtn = el('button', 'drawer-btn', 'Reconnect');
  reconnectBtn.type = 'button';
  bridgeControls.append(portInput, reconnectBtn);
  bridgeCard.append(statusRow, bridgeControls);
  bridgeSection.appendChild(bridgeCard);
  body.appendChild(bridgeSection);

  const layoutSection = createSection('Layout Presets');
  const layoutGrid = el('div', 'layout-grid');
  const layoutButtons = new Map();

  for (const preset of LAYOUT_PRESETS) {
    const card = el('button', 'layout-card');
    card.type = 'button';
    card.dataset.layoutId = preset.id;

    const wf = el('div', `layout-wireframe ${preset.wireframeClass}`);
    wf.append(el('span', 'wf-bar'), el('span', 'wf-clock'), el('span', 'wf-search'), el('span', 'wf-dock'));
    card.append(wf, el('span', 'layout-card-name', preset.label));

    card.addEventListener('click', () => updateState({ layout: preset.id }));
    layoutButtons.set(preset.id, card);
    layoutGrid.appendChild(card);
  }
  layoutSection.appendChild(layoutGrid);
  body.appendChild(layoutSection);

  const glassSection = createSection('Glass & Atmosphere');
  const sliderSpecs = [
    { key: 'glassBlur', label: 'Glass Blur', min: 0, max: 32, step: 1, fmt: (v) => `${v}px` },
    { key: 'glassOpacity', label: 'Glass Opacity', min: 0.15, max: 0.75, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
    { key: 'glassSat', label: 'Glass Saturation', min: 100, max: 200, step: 5, fmt: (v) => `${v}%` },
    { key: 'wallpaperDim', label: 'Wallpaper Dim', min: 0, max: 0.65, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
    { key: 'accentStrength', label: 'Accent Glow Intensity', min: 0, max: 1, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` }
  ];

  const sliderInputs = new Map();
  for (const spec of sliderSpecs) {
    const row = el('div', 'slider-row');
    const meta = el('div', 'slider-meta');
    meta.appendChild(el('span', '', spec.label));
    const valSpan = el('span', 'slider-val');
    meta.appendChild(valSpan);

    const range = el('input', 'drawer-range');
    range.type = 'range';
    range.min = String(spec.min);
    range.max = String(spec.max);
    range.step = String(spec.step);
    range.setAttribute('aria-label', spec.label);

    range.addEventListener('input', () => {
      const num = Number(range.value);
      valSpan.textContent = spec.fmt(num);
      updateState({ [spec.key]: num });
    });

    sliderInputs.set(spec.key, { range, valSpan, fmt: spec.fmt });
    row.append(meta, range);
    glassSection.appendChild(row);
  }
  body.appendChild(glassSection);

  const toggleSection = createSection('Visibility & Modules');
  const toggleSpecs = [
    { key: 'showBookmarks', label: 'Bookmarks Bar' },
    { key: 'showClock', label: 'Hero Clock' },
    { key: 'showSeconds', label: 'Show Seconds' },
    { key: 'use24Hour', label: '24-Hour Format' },
    { key: 'showDock', label: 'Quick Dock' },
    { key: 'adaptiveAccent', label: 'Adaptive Accent Color' },
    { key: 'pauseOnWindowBlur', label: 'Pause Video on Window Blur' }
  ];

  const toggleInputs = new Map();
  for (const spec of toggleSpecs) {
    const row = el('label', 'toggle-row');
    row.appendChild(el('span', '', spec.label));

    const wrap = el('span', 'toggle-switch');
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.addEventListener('change', () => updateState({ [spec.key]: chk.checked }));
    wrap.append(chk, el('span', 'toggle-track'));
    row.appendChild(wrap);

    toggleInputs.set(spec.key, chk);
    toggleSection.appendChild(row);
  }
  body.appendChild(toggleSection);

  const mediaSection = createSection('Local Fallback Media');
  const mediaActions = el('div', 'row-actions');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.mp4,.webm,.jpg,.jpeg,.png,.webp,video/mp4,video/webm,image/*';
  fileInput.hidden = true;

  const chooseMediaBtn = el('button', 'drawer-btn', 'Choose File...');
  chooseMediaBtn.type = 'button';
  const clearMediaBtn = el('button', 'drawer-btn drawer-btn-subtle', 'Clear Custom Media');
  clearMediaBtn.type = 'button';
  const localMediaNote = el('div', 'local-media-note', 'No local fallback file saved');

  chooseMediaBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) {
      return;
    }
    try {
      const rec = await saveLocalMedia(file);
      localMediaNote.textContent = `Saved: ${rec.fileName}`;
      await wallpaperController.refreshLocalFallback();
    } catch {
      localMediaNote.textContent = 'Unable to save selected file';
    }
  });

  clearMediaBtn.addEventListener('click', async () => {
    await clearLocalMedia();
    localMediaNote.textContent = 'No local fallback file saved';
    await wallpaperController.refreshLocalFallback();
  });

  mediaActions.append(chooseMediaBtn, clearMediaBtn, fileInput);
  mediaSection.append(mediaActions, localMediaNote);
  body.appendChild(mediaSection);

  const dockSection = createSection('Quick Dock Shortcuts');
  const dockList = el('div', 'dock-editor-list');
  const addForm = el('form', 'dock-add-form');
  const addInputs = el('div', 'dock-add-inputs');
  const nameInput = el('input', 'drawer-input');
  nameInput.type = 'text';
  nameInput.placeholder = 'Name';
  nameInput.maxLength = 40;
  const urlInput = el('input', 'drawer-input');
  urlInput.type = 'text';
  urlInput.placeholder = 'https://...';
  const addBtn = el('button', 'drawer-btn', 'Add');
  addBtn.type = 'submit';
  addInputs.append(nameInput, urlInput, addBtn);
  addForm.appendChild(addInputs);

  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    let rawUrl = urlInput.value.trim();
    if (!name || !rawUrl) {
      return;
    }
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return;
      }
      const nextDock = [
        ...getState().quickDock,
        { id: `custom_${Date.now()}`, name, url: parsed.toString() }
      ];
      updateState({ quickDock: nextDock });
      nameInput.value = '';
      urlInput.value = '';
    } catch {
      // Ignore invalid URL
    }
  });

  dockSection.append(dockList, addForm);
  body.appendChild(dockSection);

  const footer = el('div', 'drawer-footer');
  const resetBtn = el('button', 'drawer-btn drawer-btn-subtle', 'Reset Defaults');
  resetBtn.type = 'button';
  resetBtn.addEventListener('click', () => resetState());
  footer.append(resetBtn, el('span', 'shortcut-hints', 'H: Zen • /: Search • Tab: Engine'));

  drawer.replaceChildren(header, body, footer);

  function renderDockEditor(items) {
    const frag = document.createDocumentFragment();
    items.forEach((item, index) => {
      const row = el('div', 'dock-editor-row');
      const info = el('div', 'dock-editor-info');
      info.append(el('span', 'dock-editor-name', item.name), el('span', 'dock-editor-url', item.url));

      const rmBtn = el('button', 'dock-remove-btn');
      rmBtn.type = 'button';
      rmBtn.setAttribute('aria-label', `Remove ${item.name}`);
      rmBtn.appendChild(createCloseSvg());
      rmBtn.addEventListener('click', () => {
        const next = getState().quickDock.filter((_, idx) => idx !== index);
        updateState({ quickDock: next });
      });

      row.append(info, rmBtn);
      frag.appendChild(row);
    });
    dockList.replaceChildren(frag);
  }

  function syncControlsFromState(st) {
    if (document.activeElement !== portInput) {
      portInput.value = String(st.bridgePort);
    }
    for (const [id, card] of layoutButtons.entries()) {
      card.setAttribute('aria-pressed', String(st.layout === id));
    }
    for (const [key, entry] of sliderInputs.entries()) {
      entry.range.value = String(st[key]);
      entry.valSpan.textContent = entry.fmt(st[key]);
    }
    for (const [key, chk] of toggleInputs.entries()) {
      chk.checked = Boolean(st[key]);
    }
    renderDockEditor(st.quickDock);
  }

  function applyPortAndReconnect() {
    const parsedPort = parseInt(portInput.value, 10);
    if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
      if (parsedPort !== getState().bridgePort) {
        updateState({ bridgePort: parsedPort });
        return;
      }
    }
    wallpaperController.reconnect();
  }

  reconnectBtn.addEventListener('click', applyPortAndReconnect);
  portInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyPortAndReconnect();
    }
  });

  function setDrawerOpen(nextOpen) {
    open = Boolean(nextOpen);
    document.body.dataset.drawerOpen = String(open);
    triggerBtn.setAttribute('aria-expanded', String(open));
    drawer.setAttribute('aria-hidden', String(!open));
    drawer.classList.toggle('is-open', open);
    backdrop.classList.toggle('is-open', open);
    if (open) {
      closeBtn.focus({ preventScroll: true });
    } else {
      triggerBtn.focus({ preventScroll: true });
    }
  }

  function handleDocKeyDown(e) {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      setDrawerOpen(false);
    }
  }

  function updateBridgeStatus(info) {
    lastStatus = info || lastStatus;
    bridgeDot.dataset.state = lastStatus.bridgeState || 'offline';
    if (lastStatus.bridgeState === 'live') {
      bridgeStatusText.textContent = 'WE: LIVE';
    } else if (lastStatus.bridgeState === 'connecting') {
      bridgeStatusText.textContent = 'SYNCING...';
    } else {
      bridgeStatusText.textContent = lastStatus.activeSource === 'local' ? 'OFFLINE / LOCAL' : 'OFFLINE / FALLBACK';
    }
    bridgeWpTitle.textContent = lastStatus.title || '';
    bridgeWpTitle.title = lastStatus.title || '';
  }

  triggerBtn.addEventListener('click', () => setDrawerOpen(!open));
  closeBtn.addEventListener('click', () => setDrawerOpen(false));
  backdrop.addEventListener('click', () => setDrawerOpen(false));
  document.addEventListener('keydown', handleDocKeyDown);

  const unsubscribe = subscribe((next) => syncControlsFromState(next));
  syncControlsFromState(getState());
  loadLocalMedia().then((rec) => {
    if (rec?.fileName) {
      localMediaNote.textContent = `Saved: ${rec.fileName}`;
    }
  });

  return {
    isOpen: () => open,
    updateBridgeStatus,
    destroy() {
      unsubscribe();
      document.removeEventListener('keydown', handleDocKeyDown);
    }
  };
}
