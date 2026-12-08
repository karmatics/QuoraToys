/**
 * StudioSessionStore
 * Local-only IndexedDB session autosave/restore and portable .json project export/import.
 * Images and project data never leave the user's machine.
 */
class StudioSessionStore {
  static DB_NAME = 'QuoraToys_StudioSession_DB';
  static DB_VERSION = 1;
  static STORE_NAME = 'sessions';
  static SESSION_KEY = 'active_session';

  constructor(studio) {
    this.studio = studio;
    this._saveTimer = null;
    this._isRestoring = false;
    this._isSaving = false;
    this._destroyed = false;
  }

  static _openDB() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(StudioSessionStore.DB_NAME, StudioSessionStore.DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(StudioSessionStore.STORE_NAME)) {
            db.createObjectStore(StudioSessionStore.STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  static async _idbGet(key) {
    const db = await StudioSessionStore._openDB();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(StudioSessionStore.STORE_NAME, 'readonly');
        const req = tx.objectStore(StudioSessionStore.STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (err) {
        resolve(null);
      }
    });
  }

  static async _idbPut(key, value) {
    const db = await StudioSessionStore._openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(StudioSessionStore.STORE_NAME, 'readwrite');
        const req = tx.objectStore(StudioSessionStore.STORE_NAME).put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  }

  static async _idbDelete(key) {
    const db = await StudioSessionStore._openDB();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(StudioSessionStore.STORE_NAME, 'readwrite');
        const req = tx.objectStore(StudioSessionStore.STORE_NAME).delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (err) {
        resolve(false);
      }
    });
  }

  static _mediaToDataUrl(imgOrCanvas) {
    if (!imgOrCanvas) return null;
    if (imgOrCanvas instanceof HTMLCanvasElement) {
      try { return imgOrCanvas.toDataURL('image/png'); } catch (e) { return null; }
    }
    if (typeof imgOrCanvas.src === 'string' && imgOrCanvas.src.startsWith('data:')) {
      return imgOrCanvas.src;
    }
    const w = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    const h = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    if (!w || !h) return imgOrCanvas.src || null;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      c.getContext('2d').drawImage(imgOrCanvas, 0, 0, w, h);
      return c.toDataURL('image/png');
    } catch (e) {
      return imgOrCanvas.src || null;
    }
  }

  static _dataUrlToImage(src) {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  static async _dataUrlToCanvas(src, w, h) {
    const img = await StudioSessionStore._dataUrlToImage(src);
    if (!img) return null;
    const cw = w || img.naturalWidth || img.width || 1;
    const ch = h || img.naturalHeight || img.height || 1;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    c.getContext('2d').drawImage(img, 0, 0, cw, ch);
    return c;
  }

  static serializeStudio(studio) {
      if (!studio) return null;
      studio.layersExport?.syncZOrder();

      return {
        version: 1,
        app: 'QuoraToys-MinimalStudio',
        savedAt: Date.now(),
        zoom: studio.zoom || 1.0,
        panX: studio.panX || 0,
        panY: studio.panY || 0,
        previewBg: studio.previewBg || 'alpha',
        previewColor: studio.previewColor || 'rgb(15, 23, 42)',
        exportRect: studio.exportRect ? { ...studio.exportRect } : null,
        zOrder: (studio.zOrder || []).map(z => ({ kind: z.kind, id: z.id })),
        plates: (studio.plates || []).map(p => ({
          id: p.id,
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          aspect: p.aspect,
          hasAlpha: Boolean(p.hasAlpha),
          showMask: Boolean(p.showMask),
          _hidden: Boolean(p._hidden),
          roleOverride: p.roleOverride || null,
          backdropFill: p.backdropFill || null,
          isCropped: Boolean(p.isCropped),
          initialDisplaySize: p.initialDisplaySize ? { ...p.initialDisplaySize } : null,
          hueInfo: p.hueInfo ? { ...p.hueInfo } : null,
          removeInfo: p.removeInfo ? {
            ...p.removeInfo,
            seedRgb: p.removeInfo.seedRgb?.slice() || null,
            seedPt: p.removeInfo.seedPt?.slice() || null
          } : null,
          recolorInfo: p.recolorInfo ? { ...p.recolorInfo } : null,
          mattingInfo: p.mattingInfo ? {
            b1: p.mattingInfo.b1?.slice() || null,
            b2: p.mattingInfo.b2?.slice() || null
          } : null,
          stereogramInfo: p.stereogramInfo ? {
            ...p.stereogramInfo,
            palette: Array.isArray(p.stereogramInfo.palette) ? p.stereogramInfo.palette.map(c => c.slice()) : []
          } : null,
          slices: Array.isArray(p.slices) ? p.slices.map(sl => ({ ...sl })) : [],
          imgSrc: StudioSessionStore._mediaToDataUrl(p.img),
          originalImgSrc: (p.originalImg && p.originalImg !== p.img)
            ? StudioSessionStore._mediaToDataUrl(p.originalImg) : null,
          initialOriginalImgSrc: (p.initialOriginalImg && p.initialOriginalImg !== p.originalImg && p.initialOriginalImg !== p.img)
            ? StudioSessionStore._mediaToDataUrl(p.initialOriginalImg) : null,
          garbageMask: p.garbageMask ? {
            w: p.garbageMask.w,
            h: p.garbageMask.h,
            invert: Boolean(p.garbageMask.invert),
            color: p.garbageMask.color || 'rgb(255, 45, 130)',
            sourceType: p.garbageMask.sourceType || null,
            canvasSrc: StudioSessionStore._mediaToDataUrl(p.garbageMask.canvas)
          } : null
        })),
        annotations: (studio.annotations || []).map(a => {
          const c = studio.vector ? studio.vector.cloneAnnotation(a) : { ...a };
          delete c._isEditingText;
          return c;
        })
      };
    }

  static async hydrateStudio(studio, data, options = {}) {
      if (!studio || !data || (!Array.isArray(data.plates) && !Array.isArray(data.annotations))) {
        return false;
      }
      if (options.pushUndo) {
        studio._pushHistory('Open Project');
      }

      const hydratedPlates = (await Promise.all((data.plates || []).map(async (raw) => {
        const img = await StudioSessionStore._dataUrlToImage(raw.imgSrc);
        if (!img) return null;
        const originalImg = raw.originalImgSrc ? (await StudioSessionStore._dataUrlToImage(raw.originalImgSrc) || img) : img;
        const initialOriginalImg = raw.initialOriginalImgSrc ? (await StudioSessionStore._dataUrlToImage(raw.initialOriginalImgSrc) || undefined) : undefined;

        let garbageMask = null;
        if (raw.garbageMask?.canvasSrc) {
          const maskCanvas = await StudioSessionStore._dataUrlToCanvas(raw.garbageMask.canvasSrc, raw.garbageMask.w, raw.garbageMask.h);
          if (maskCanvas) {
            garbageMask = {
              canvas: maskCanvas,
              w: maskCanvas.width,
              h: maskCanvas.height,
              invert: Boolean(raw.garbageMask.invert),
              color: raw.garbageMask.color || 'rgb(255, 45, 130)',
              sourceType: raw.garbageMask.sourceType || null
            };
          }
        }

        const plate = {
          id: raw.id || ('plate_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
          img,
          originalImg,
          x: Math.round(raw.x || 0),
          y: Math.round(raw.y || 0),
          width: Math.max(20, Math.round(raw.width || img.naturalWidth || img.width || 200)),
          height: Math.max(20, Math.round(raw.height || img.naturalHeight || img.height || 150)),
          aspect: raw.aspect || ((raw.width || 200) / Math.max(1, raw.height || 150)),
          hasAlpha: Boolean(raw.hasAlpha),
          showMask: Boolean(raw.showMask),
          _hidden: Boolean(raw._hidden),
          roleOverride: raw.roleOverride || null,
          backdropFill: raw.backdropFill || null,
          isCropped: Boolean(raw.isCropped),
          initialDisplaySize: raw.initialDisplaySize ? { ...raw.initialDisplaySize } : null,
          hueInfo: raw.hueInfo ? { ...raw.hueInfo } : null,
          removeInfo: raw.removeInfo ? { ...raw.removeInfo } : null,
          recolorInfo: raw.recolorInfo ? { ...raw.recolorInfo } : null,
          mattingInfo: raw.mattingInfo ? { ...raw.mattingInfo } : null,
          stereogramInfo: raw.stereogramInfo ? { ...raw.stereogramInfo } : null,
          slices: Array.isArray(raw.slices) ? raw.slices.map(sl => ({ ...sl })) : [],
          garbageMask
        };
        if (initialOriginalImg) plate.initialOriginalImg = initialOriginalImg;
        return plate;
      }))).filter(Boolean);

      studio.plates = hydratedPlates;
      studio.annotations = (data.annotations || []).map(a =>
        studio.vector ? studio.vector.cloneAnnotation(a) : { ...a }
      );
      studio.zOrder = Array.isArray(data.zOrder) ? data.zOrder.map(z => ({ kind: z.kind, id: z.id })) : [];
      studio.exportRect = data.exportRect ? { ...data.exportRect } : null;
      studio.selectedId = null;
      studio.selectedAnnId = null;
      studio.activeKnotIdx = 0;

      if (!options.preserveCamera) {
        studio.zoom = typeof data.zoom === 'number' ? data.zoom : 1.0;
        studio.panX = typeof data.panX === 'number' ? data.panX : 0;
        studio.panY = typeof data.panY === 'number' ? data.panY : 0;
        if (data.previewColor) {
          studio.previewColor = data.previewColor;
          if (studio.colorSwatchDot) studio.colorSwatchDot.style.background = data.previewColor;
        }
        if (data.previewBg) {
          studio._setPreviewBg(data.previewBg, false);
        }
      }

      studio._applyTransform();
      studio._renderAll();
      return true;
    }
  scheduleSave(delayMs = 700) {
    if (this._destroyed || this._isRestoring || this.studio?.options?.disableSessionRestore) return;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, delayMs);
  }

  async saveNow() {
    if (this._destroyed || this._isRestoring || this._isSaving || !this.studio) return false;
    this._isSaving = true;
    try {
      if ((this.studio.plates?.length || 0) === 0 && (this.studio.annotations?.length || 0) === 0) {
        await StudioSessionStore._idbDelete(StudioSessionStore.SESSION_KEY);
        return true;
      }
      const payload = StudioSessionStore.serializeStudio(this.studio);
      if (!payload) return false;
      return await StudioSessionStore._idbPut(StudioSessionStore.SESSION_KEY, payload);
    } finally {
      this._isSaving = false;
    }
  }

  async restoreIfAvailable() {
    if (this._destroyed || !this.studio || this.studio.options?.disableSessionRestore) return false;
    this._isRestoring = true;
    try {
      const saved = await StudioSessionStore._idbGet(StudioSessionStore.SESSION_KEY);
      if (!saved) return false;
      const hasContent = (saved.plates?.length || 0) > 0 || (saved.annotations?.length || 0) > 0;
      if (!hasContent) return false;
      if ((this.studio.plates?.length || 0) > 0 || (this.studio.annotations?.length || 0) > 0) return false;

      const ok = await StudioSessionStore.hydrateStudio(this.studio, saved);
      if (ok) {
        const count = (this.studio.plates?.length || 0) + (this.studio.annotations?.length || 0);
        this.studio.showToast(`↺ Restored local session (${count} item${count === 1 ? '' : 's'})`);
      }
      return ok;
    } finally {
      this._isRestoring = false;
    }
  }

  exportProjectFile() {
    const s = this.studio;
    if (!s) return false;
    if ((s.plates?.length || 0) === 0 && (s.annotations?.length || 0) === 0) {
      s.showToast('Add an image or curve before saving a project file');
      return false;
    }
    if (s._commitActiveTextEditor) s._commitActiveTextEditor();
    const payload = StudioSessionStore.serializeStudio(s);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `QuoraToys_Project_${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    s.showToast('💾 Saved local .json project file');
    return true;
  }

  async importProjectFile(file) {
    const s = this.studio;
    if (!s || !file) return false;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      if (!parsed || (!Array.isArray(parsed.plates) && !Array.isArray(parsed.annotations))) {
        s.showToast('⚠️ Not a valid QuoraToys project .json file');
        return false;
      }
      this._isRestoring = true;
      const ok = await StudioSessionStore.hydrateStudio(s, parsed, { pushUndo: true });
      this._isRestoring = false;
      if (ok) {
        this.scheduleSave(200);
        s.showToast(`📂 Loaded project (${s.plates.length} image${s.plates.length === 1 ? '' : 's'}, ${s.annotations.length} annotation${s.annotations.length === 1 ? '' : 's'})`);
      }
      return ok;
    } catch (err) {
      this._isRestoring = false;
      s.showToast('⚠️ Could not parse project .json file');
      return false;
    }
  }

  async forgetEverything() {
      const s = this.studio;
      if (!s) return false;
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      this._isRestoring = true;
      try {
        await StudioSessionStore._idbDelete(StudioSessionStore.SESSION_KEY);
        if (typeof StudioPrefsStore !== 'undefined') {
          StudioPrefsStore.clear('quoratoys_minimal_prefs_v1');
          StudioPrefsStore.clear('quoratoys_page_slicer_v1');
        } else {
          try { localStorage.removeItem('quoratoys_minimal_prefs_v1'); localStorage.removeItem('quoratoys_page_slicer_v1'); } catch (e) {}
        }
        if (s._closePopover) s._closePopover();
        s.pageSlicer?.close?.();
        s.plates = [];
        s.annotations = [];
        s.zOrder = [];
        s.exportRect = null;
        s.selectedId = null;
        s.selectedAnnId = null;
        s.activeKnotIdx = 0;
        s.history = [];
        s.redoHistory = [];
        s.zoom = 1.0;
        s.panX = 0;
        s.panY = 0;
        s._initStudioPrefs();
        s._setPreviewBg(s.previewBg, false);
        s._syncHistoryButtons();
        s._applyTransform();
        s._renderAll();
        s.showToast('🧹 Cleared local session & prefs — images never leave your device');
        return true;
      } finally {
        this._isRestoring = false;
      }
    }
  destroy() {
    this._destroyed = true;
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
  }
}

globalThis.StudioSessionStore = StudioSessionStore;
if (typeof module !== 'undefined' && module.exports) module.exports = StudioSessionStore;