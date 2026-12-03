import { SEARCH_ENGINES } from './config.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;
const DOMAIN_OR_LOCAL_RE = /^(localhost(:\d+)?(\/.*)?|(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?|[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(\/.*)?)$/;

function createEngineIconSvg(pathD) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', pathD);
  svg.appendChild(path);
  return svg;
}

function resolveDirectNavigationUrl(rawInput) {
  const text = rawInput.trim();
  if (!text || /\s/.test(text)) {
    return null;
  }

  if (EXPLICIT_SCHEME_RE.test(text)) {
    try {
      const parsed = new URL(text);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }

  if (DOMAIN_OR_LOCAL_RE.test(text)) {
    const scheme = text.startsWith('localhost') || /^(\d{1,3}\.){3}\d{1,3}/.test(text) ? 'http://' : 'https://';
    try {
      return new URL(`${scheme}${text}`).toString();
    } catch {
      return null;
    }
  }

  return null;
}

export function initSearch() {
  const form = document.getElementById('search-form');
  const input = document.getElementById('search-input');
  const enginePill = document.getElementById('engine-pill');
  const engineIcon = document.getElementById('engine-icon');
  const engineLabel = document.getElementById('engine-label');
  const tabKeycap = document.getElementById('tab-keycap');
  const clearBtn = document.getElementById('search-clear');

  if (!form || !input || !enginePill || !engineIcon || !engineLabel) {
    return { focus() {}, destroy() {} };
  }

  let currentIndex = 0;

  function applyEngine(index) {
    const total = SEARCH_ENGINES.length;
    currentIndex = ((index % total) + total) % total;
    const engine = SEARCH_ENGINES[currentIndex];

    engineLabel.textContent = engine.name;
    engineIcon.replaceChildren(createEngineIconSvg(engine.svgPath));
    input.placeholder = engine.placeholder;
    enginePill.setAttribute(
      'aria-label',
      `Current search engine: ${engine.name}. Press Tab or click to switch.`
    );
  }

  function syncRightHint() {
    const hasText = input.value.length > 0;
    if (tabKeycap) {
      tabKeycap.hidden = hasText;
    }
    if (clearBtn) {
      clearBtn.hidden = !hasText;
    }
  }

  function handleInput() {
    const val = input.value;
    const lower = val.toLowerCase();
    for (let i = 0; i < SEARCH_ENGINES.length; i += 1) {
      const prefix = `${SEARCH_ENGINES[i].bang} `;
      if (lower.startsWith(prefix)) {
        applyEngine(i);
        input.value = val.slice(prefix.length);
        break;
      }
    }
    syncRightHint();
  }

  function handleKeyDown(e) {
    if (e.isComposing) {
      return;
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      applyEngine(currentIndex + (e.shiftKey ? -1 : 1));
    }
  }

  function handlePillClick() {
    applyEngine(currentIndex + 1);
    input.focus({ preventScroll: true });
  }

  function handleClearClick() {
    input.value = '';
    syncRightHint();
    input.focus({ preventScroll: true });
  }

  function handleSubmit(e) {
    e.preventDefault();
    const query = input.value.trim();
    if (!query) {
      input.focus({ preventScroll: true });
      return;
    }

    const directUrl = resolveDirectNavigationUrl(query);
    if (directUrl) {
      window.location.assign(directUrl);
      return;
    }

    const engine = SEARCH_ENGINES[currentIndex];
    window.location.assign(`${engine.url}${encodeURIComponent(query)}`);
  }

  applyEngine(0);
  syncRightHint();

  input.addEventListener('input', handleInput);
  input.addEventListener('keydown', handleKeyDown);
  enginePill.addEventListener('click', handlePillClick);
  clearBtn?.addEventListener('click', handleClearClick);
  form.addEventListener('submit', handleSubmit);

  try {
    input.focus({ preventScroll: true });
  } catch {
    input.focus();
  }

  return {
    focus() {
      input.focus({ preventScroll: true });
      input.select();
    },
    destroy() {
      input.removeEventListener('input', handleInput);
      input.removeEventListener('keydown', handleKeyDown);
      enginePill.removeEventListener('click', handlePillClick);
      clearBtn?.removeEventListener('click', handleClearClick);
      form.removeEventListener('submit', handleSubmit);
    }
  };
}
