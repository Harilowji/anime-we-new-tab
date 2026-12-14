const DB_NAME = 'anime_we_media_v2';
const DB_VERSION = 1;
const STORE_NAME = 'wallpapers';
const RECORD_KEY = 'custom_local';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveLocalMedia(file) {
  if (!(file instanceof Blob)) {
    throw new Error('Invalid file');
  }
  const mime = file.type || '';
  const kind = mime.startsWith('video/') ? 'video' : 'image';
  const record = {
    blob: file,
    mimeType: mime,
    kind,
    fileName: typeof file.name === 'string' ? file.name : 'Custom Wallpaper',
    updatedAt: Date.now()
  };

  const db = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Save failed'));
      tx.onabort = () => reject(tx.error || new Error('Save aborted'));
    });
    return record;
  } finally {
    db.close();
  }
}

export async function loadLocalMedia() {
  try {
    const db = await openDatabase();
    try {
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearLocalMedia() {
  try {
    const db = await openDatabase();
    try {
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(RECORD_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore cleanup failures
  }
}
