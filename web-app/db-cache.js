/**
 * IndexedDB Cache cho từ vựng & file audio WAV đã ghép sẵn
 * Giúp mở app hiện ngay từ mới nhất và phát mượt ngay cả khi mất sóng lúc lái xe.
 */
const DB_NAME = 'dd_vocab_cache_v1';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('state')) {
        db.createObjectStore('state');
      }
      if (!db.objectStoreNames.contains('audioTracks')) {
        db.createObjectStore('audioTracks');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(storeName, key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (_) {
    return null;
  }
}

async function idbSet(storeName, key, value) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (_) {
    return false;
  }
}

async function idbDelete(storeName, key) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (_) {
    return false;
  }
}

window.DbCache = {
  async saveConfig(config) {
    return idbSet('state', 'appConfig', config);
  },
  async loadConfig() {
    return idbGet('state', 'appConfig');
  },
  async saveVocabSnapshot(words, lists) {
    return idbSet('state', 'vocabSnapshot', {
      words,
      lists,
      savedAt: Date.now(),
    });
  },
  async loadVocabSnapshot() {
    return idbGet('state', 'vocabSnapshot');
  },
  async saveAudioTrack(cacheKey, blob, segments) {
    return idbSet('audioTracks', cacheKey, {
      blob,
      segments,
      savedAt: Date.now(),
    });
  },
  async loadAudioTrack(cacheKey) {
    return idbGet('audioTracks', cacheKey);
  },
  async deleteAudioTrack(cacheKey) {
    return idbDelete('audioTracks', cacheKey);
  },
};
