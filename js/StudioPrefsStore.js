/**
 * StudioPrefsStore
 * Unified preference storage adapter:
 * - Synchronous localStorage cache for zero-flicker boot
 * - Automatic chrome.storage.sync / browser.storage.sync mirroring inside extensions
 */
class StudioPrefsStore {
  static _syncApi() {
    const ext = (typeof chrome !== 'undefined' && chrome?.storage?.sync)
      ? chrome.storage.sync
      : ((typeof browser !== 'undefined' && browser?.storage?.sync) ? browser.storage.sync : null);
    return ext || null;
  }

  static isExtensionSyncAvailable() {
    return Boolean(StudioPrefsStore._syncApi());
  }

  static loadSync(key, defaults = {}) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      return { ...defaults, ...raw };
    } catch (e) {
      return { ...defaults };
    }
  }

  static hydrate(key, defaults = {}, onHydrated = null) {
    const sync = StudioPrefsStore._syncApi();
    if (!sync || typeof sync.get !== 'function') return Promise.resolve(null);

    return new Promise((resolve) => {
      try {
        const done = (items) => {
          const remote = items?.[key];
          if (remote && typeof remote === 'object') {
            const merged = { ...defaults, ...remote };
            try { localStorage.setItem(key, JSON.stringify(merged)); } catch (e) {}
            if (typeof onHydrated === 'function') onHydrated(merged);
            resolve(merged);
            return;
          }
          resolve(null);
        };
        const maybePromise = sync.get([key], done);
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(done).catch(() => resolve(null));
        }
      } catch (e) {
        resolve(null);
      }
    });
  }

  static save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {}

    const sync = StudioPrefsStore._syncApi();
    if (!sync || typeof sync.set !== 'function') return;
    try {
      sync.set({ [key]: value }, () => {});
    } catch (e) {}
  }

  static clear(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {}

    const sync = StudioPrefsStore._syncApi();
    if (!sync || typeof sync.remove !== 'function') return;
    try {
      sync.remove([key], () => {});
    } catch (e) {}
  }
}

globalThis.StudioPrefsStore = StudioPrefsStore;
if (typeof module !== 'undefined' && module.exports) module.exports = StudioPrefsStore;