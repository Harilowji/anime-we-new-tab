import { applyStateToDom, getState, setZenMode, toggleZenMode } from './state.js';
import { initWallpaper } from './wallpaper.js';
import { initBookmarks } from './bookmarks.js';
import { initClock } from './clock.js';
import { initSearch } from './search.js';
import { initQuickDock } from './quick-dock.js';
import { initCustomizer } from './customizer.js';

function isEditableTarget(target) {
  if (!(target instanceof Element)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function bootstrap() {
  applyStateToDom(getState());

  let customizer = null;

  const wallpaper = initWallpaper({
    onStatusChange(status) {
      customizer?.updateBridgeStatus(status);
    }
  });

  const destroyBookmarks = initBookmarks();
  const destroyClock = initClock();
  const search = initSearch();
  const destroyDock = initQuickDock();

  customizer = initCustomizer({ wallpaperController: wallpaper });

  function handleGlobalKeyDown(e) {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    if (e.key === '/' && !isEditableTarget(e.target) && !customizer.isOpen()) {
      e.preventDefault();
      if (document.body.dataset.zen === 'true') {
        setZenMode(false);
      }
      search.focus();
      return;
    }

    if ((e.key === 'h' || e.key === 'H') && !isEditableTarget(e.target) && !customizer.isOpen()) {
      e.preventDefault();
      toggleZenMode();
    }
  }

  document.addEventListener('keydown', handleGlobalKeyDown);

  let tornDown = false;
  function teardownAll() {
    if (tornDown) {
      return;
    }
    tornDown = true;
    document.removeEventListener('keydown', handleGlobalKeyDown);
    const cleanups = [
      () => customizer?.destroy(),
      destroyDock,
      () => search.destroy(),
      destroyClock,
      destroyBookmarks,
      () => wallpaper.destroy()
    ];
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // Ensure remaining cleanups finish
      }
    }
  }

  window.addEventListener('pagehide', teardownAll, { once: true });
  window.addEventListener('beforeunload', teardownAll, { once: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
