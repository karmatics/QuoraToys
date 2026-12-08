/**
 * MinimalStudioPageSlicer
 * Page-to-HTML Asset Slicer:
 * - Color-coded hatched crop boxes + top/left pixel rulers on any page mockup
 * - Movable floating dialog docked in the studio viewport for renaming, folder picking & saving full-res PNGs
 * - Separate clipboard outputs: Annotated Spec Image (with rulers, colored rectangles & studio scribbles)
 *   and structured Spec Text (Markdown or JSON mapping each color -> filename & dimensions)
 */
class MinimalStudioPageSlicer {
  static PALETTE = [
    { name: 'Green', hex: '#00e676' },
    { name: 'Cyan', hex: '#38bdf8' },
    { name: 'Orange', hex: '#f97316' },
    { name: 'Magenta', hex: '#f472b6' },
    { name: 'Purple', hex: '#a78bfa' },
    { name: 'Yellow', hex: '#facc15' },
    { name: 'Red', hex: '#ef4444' },
    { name: 'Teal', hex: '#14b8a6' }
  ];

  constructor(studio) {
    this.studio = studio;
    this.activePlateId = null;
    this.isDrawSliceMode = false;
    this.selectedSliceId = null;
    this.dialogEl = null;
    this.dirHandle = null;
    this.lastSavedInfo = null;
    this._dialogRefresh = null;
    this._dialogEls = null;
    this.settings = this._loadSettings();
  }

  _loadSettings() {
      const defaults = {
        createImagesSubfolder: true,
        webPathPrefix: '',
        lastFolderName: '',
        pageNotes: '',
        textFormat: 'markdown',
        showCoordGrid: false
      };
      const loaded = typeof StudioPrefsStore !== 'undefined'
        ? StudioPrefsStore.loadSync('quoratoys_page_slicer_v1', defaults)
        : (() => { try { return { ...defaults, ...JSON.parse(localStorage.getItem('quoratoys_page_slicer_v1') || '{}') }; } catch (e) { return defaults; } })();
      if (typeof StudioPrefsStore !== 'undefined' && StudioPrefsStore.isExtensionSyncAvailable()) {
        StudioPrefsStore.hydrate('quoratoys_page_slicer_v1', defaults, (synced) => {
          this.settings = { ...defaults, ...synced };
          this._dialogRefresh?.();
        });
      }
      return loaded;
    }

  _saveSettings() {
      if (typeof StudioPrefsStore !== 'undefined') {
        StudioPrefsStore.save('quoratoys_page_slicer_v1', this.settings);
        return;
      }
      try { localStorage.setItem('quoratoys_page_slicer_v1', JSON.stringify(this.settings)); } catch (e) {}
    }
  getSliceColor(idx) {
    return MinimalStudioPageSlicer.PALETTE[idx % MinimalStudioPageSlicer.PALETTE.length];
  }

  getActivePlate() {
    if (!this.activePlateId) return null;
    return this.studio.plates.find(p => p.id === this.activePlateId) || null;
  }

  ensureSlices(plate) {
    if (!plate) return [];
    if (!Array.isArray(plate.slices)) plate.slices = [];
    return plate.slices;
  }

  getNativeSize(plate) {
    const img = plate?.img;
    return {
      natW: Math.max(1, img?.naturalWidth || img?.width || plate?.width || 1),
      natH: Math.max(1, img?.naturalHeight || img?.height || plate?.height || 1)
    };
  }

  stageToNative(plate, sx, sy) {
    const { natW, natH } = this.getNativeSize(plate);
    const nx = ((sx - plate.x) / Math.max(1, plate.width)) * natW;
    const ny = ((sy - plate.y) / Math.max(1, plate.height)) * natH;
    return [
      Math.max(0, Math.min(natW, Math.round(nx))),
      Math.max(0, Math.min(natH, Math.round(ny)))
    ];
  }

  sliceToStageRect(plate, slice) {
    const { natW, natH } = this.getNativeSize(plate);
    return {
      x: plate.x + slice.x * (plate.width / natW),
      y: plate.y + slice.y * (plate.height / natH),
      width: slice.w * (plate.width / natW),
      height: slice.h * (plate.height / natH)
    };
  }

  sanitizeFilename(raw, fallback = 'asset.png') {
    const base = String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/\.png$/i, '')
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return (base || fallback.replace(/\.png$/i, '')) + '.png';
  }

  generateSmartName(plate, rect) {
    const { natW, natH } = this.getNativeSize(plate);
    const slices = this.ensureSlices(plate);
    const used = new Set(slices.map(sl => (sl.name || '').toLowerCase()));
    const wFrac = rect.w / natW;
    const yFrac = rect.y / natH;
    const aspect = rect.w / Math.max(1, rect.h);

    let stem = 'figure';
    if (yFrac < 0.14 && wFrac < 0.28 && rect.h < natH * 0.16) stem = 'logo';
    else if (yFrac < 0.25 && wFrac > 0.55) stem = 'hero_banner';
    else if (aspect > 2.2 && wFrac > 0.45) stem = 'banner';
    else if (Math.abs(aspect - 1) < 0.28 && rect.w < natW * 0.24) stem = 'icon';
    else if (rect.x > natW * 0.62 && wFrac < 0.38) stem = 'sidebar_graphic';
    else if (yFrac > 0.78) stem = 'footer_graphic';

    if (!used.has(`${stem}.png`)) return `${stem}.png`;
    let n = 2;
    while (used.has(`${stem}_${String(n).padStart(2, '0')}.png`)) n++;
    return `${stem}_${String(n).padStart(2, '0')}.png`;
  }

  _shouldNestImagesDir(dirName = '') {
    return Boolean(
      this.settings.createImagesSubfolder &&
      String(dirName || '').trim().toLowerCase() !== 'images'
    );
  }

  getWebAssetDir() {
    const rawPrefix = String(this.settings.webPathPrefix || '').trim().replace(/^\/+|\/+$/g, '');
    if (rawPrefix) {
      if (this.settings.createImagesSubfolder && !/(^|\/)images$/i.test(rawPrefix)) {
        return `${rawPrefix}/images`;
      }
      return rawPrefix;
    }
    return this.settings.createImagesSubfolder ? 'images' : '';
  }

  openForPlate(plate) {
      const target = plate || this.studio.getSelectedPlate() || this.studio.plates[0];
      if (!target) {
        this.studio.showToast('Add or paste a page image first to slice assets');
        return;
      }
      this.studio._closePopover?.();
      this.activePlateId = target.id;
      this.ensureSlices(target);
      this.isDrawSliceMode = true;
      this.studio.selectedId = target.id;
      this.studio.selectedAnnId = null;
      this.openDialog();

      const s = this.studio;
      const vpW = s.viewport?.clientWidth || 1000;
      const rightEdge = (target.x + target.width) * s.zoom + s.panX;
      const dlgLeft = vpW - (this.dialogEl?.offsetWidth || 336) - 20;
      if (rightEdge > dlgLeft || target.x * s.zoom + s.panX < 24) {
        this.fitPlateBesideDialog(target);
      }
      if (s.viewport) s.viewport.style.cursor = MinimalStudioPageSlicer.getDrawCursor();
      s._renderAll();
      s.showToast('🧩 Drag rectangles on page • Drag outside or Alt+Drag to pan • Click #tag to rename');
    }
  toggleForPlate(plate) {
    const target = plate || this.studio.getSelectedPlate() || this.studio.plates[0];
    if (target && this.activePlateId === target.id && this.dialogEl?.isConnected) {
      this.close();
      return;
    }
    this.openForPlate(target);
  }

  setDrawSliceMode(enabled) {
      this.isDrawSliceMode = Boolean(enabled);
      if (this.studio.viewport) {
        this.studio.viewport.style.cursor = this.isDrawSliceMode ? MinimalStudioPageSlicer.getDrawCursor() : '';
      }
      this._dialogRefresh?.();
    }
  close() {
    this.activePlateId = null;
    this.isDrawSliceMode = false;
    this.selectedSliceId = null;
    if (this.dialogEl) {
      this.dialogEl.remove();
      this.dialogEl = null;
    }
    this._dialogEls = null;
    this._dialogRefresh = null;
    if (this.studio.viewport) this.studio.viewport.style.cursor = '';
    this.studio._renderAll();
  }

  destroy() {
    if (this.dialogEl) {
      this.dialogEl.remove();
      this.dialogEl = null;
    }
    this._dialogEls = null;
    this._dialogRefresh = null;
    this.activePlateId = null;
    this.isDrawSliceMode = false;
    this.selectedSliceId = null;
  }

  addSlice(plate, nativeRect) {
    if (!plate || !nativeRect) return null;
    const { natW, natH } = this.getNativeSize(plate);
    const x = Math.max(0, Math.min(natW - 1, Math.round(nativeRect.x)));
    const y = Math.max(0, Math.min(natH - 1, Math.round(nativeRect.y)));
    const w = Math.max(8, Math.min(natW - x, Math.round(nativeRect.w)));
    const h = Math.max(8, Math.min(natH - y, Math.round(nativeRect.h)));

    this.studio._pushHistory('Add Asset Slice');
    const slices = this.ensureSlices(plate);
    const slice = {
      id: 'slice_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      name: this.generateSmartName(plate, { x, y, w, h }),
      x, y, w, h,
      note: ''
    };
    slices.push(slice);
    this.selectedSliceId = slice.id;
    this.studio._renderAll();
    this._dialogRefresh?.();
    this.studio.showToast(`✂️ #${slices.length} ${slice.name} (${w}×${h}px)`);
    return slice;
  }

  renameSlice(plate, sliceId, rawName) {
    const sl = this.ensureSlices(plate).find(item => item.id === sliceId);
    if (!sl) return false;
    const nextName = this.sanitizeFilename(rawName, sl.name);
    if (nextName === sl.name) return false;
    this.studio._pushHistory('Rename Asset Slice');
    sl.name = nextName;
    this.studio._renderAll();
    this._dialogRefresh?.();
    return true;
  }

  deleteSlice(plate, sliceId) {
    const slices = this.ensureSlices(plate);
    const idx = slices.findIndex(item => item.id === sliceId);
    if (idx === -1) return false;
    this.studio._pushHistory('Delete Asset Slice');
    const [removed] = slices.splice(idx, 1);
    if (this.selectedSliceId === sliceId) {
      this.selectedSliceId = slices[slices.length - 1]?.id || null;
    }
    this.studio._renderAll();
    this._dialogRefresh?.();
    this.studio.showToast(`🗑️ Removed slice ${removed.name}`);
    return true;
  }

  // ── Canvas Interaction & Overlay ──────────────────────────────────────────

  handlePointerDown(e, stagePt) {
      if (!this.activePlateId || !this.isDrawSliceMode) return false;
      const plate = this.getActivePlate();
      if (!plate) return false;

      if (e.altKey || !this.studio._isInsidePlate(plate, stagePt)) {
        this._startPanViewport(e);
        return true;
      }

      const s = this.studio;
      const inv = 1 / (s.zoom || 1.0);
      const nextCol = this.getSliceColor(this.ensureSlices(plate).length).hex;
      const clampPt = (pt) => [
        Math.max(plate.x, Math.min(plate.x + plate.width, pt[0])),
        Math.max(plate.y, Math.min(plate.y + plate.height, pt[1]))
      ];
      const start = clampPt(stagePt);

      s.trackPointerDrag(e, {
        onMove: (ev) => {
          const cur = clampPt(s._vpToStage(ev));
          const rx = Math.min(start[0], cur[0]);
          const ry = Math.min(start[1], cur[1]);
          const rw = Math.abs(cur[0] - start[0]);
          const rh = Math.abs(cur[1] - start[1]);
          const [nx0, ny0] = this.stageToNative(plate, rx, ry);
          const [nx1, ny1] = this.stageToNative(plate, rx + rw, ry + rh);

          s.transientLayer.innerHTML = '';
          s.transientLayer.appendChild(makeElement('svg:rect', {
            x: rx, y: ry, width: rw, height: rh,
            fill: `${nextCol}22`, stroke: nextCol,
            'stroke-width': String(2 * inv), 'stroke-dasharray': `${6 * inv},${4 * inv}`
          }));
          if (rw > 36 * inv && rh > 20 * inv) {
            s.transientLayer.appendChild(makeElement('svg:text', {
              x: rx + 6 * inv, y: ry + 15 * inv,
              fill: nextCol, 'font-family': 'monospace', 'font-weight': '700',
              'font-size': `${11 * inv}px`
            }, `${Math.max(0, nx1 - nx0)}×${Math.max(0, ny1 - ny0)}px`));
          }
        },
        onUp: (ev) => {
          s.transientLayer.innerHTML = '';
          const cur = clampPt(s._vpToStage(ev));
          const [nx0, ny0] = this.stageToNative(plate, Math.min(start[0], cur[0]), Math.min(start[1], cur[1]));
          const [nx1, ny1] = this.stageToNative(plate, Math.max(start[0], cur[0]), Math.max(start[1], cur[1]));
          if (nx1 - nx0 >= 12 && ny1 - ny0 >= 12) {
            this.addSlice(plate, { x: nx0, y: ny0, w: nx1 - nx0, h: ny1 - ny0 });
          }
        },
        onCancel: () => { s.transientLayer.innerHTML = ''; }
      });
      return true;
    }
  _ensureHatchPattern(colorHex, idx, inv) {
    const defs = this.studio.svgDefs;
    const id = `qms-slice-hatch-${idx % MinimalStudioPageSlicer.PALETTE.length}`;
    if (!defs) return id;
    let pat = defs.querySelector(`#${id}`);
    const step = Math.max(6, 12 * inv);
    if (!pat) {
      pat = makeElement('svg:pattern', {
        id,
        patternUnits: 'userSpaceOnUse',
        patternTransform: 'rotate(45)'
      }, [
        makeElement('svg:line', { x1: '0', y1: '0', x2: '0', y2: '100', stroke: colorHex, 'stroke-opacity': '0.38' })
      ]);
      defs.appendChild(pat);
    }
    pat.setAttribute('width', String(step));
    pat.setAttribute('height', String(step));
    const line = pat.firstElementChild;
    if (line) {
      line.setAttribute('y2', String(step));
      line.setAttribute('stroke-width', String(Math.max(1, 2.2 * inv)));
    }
    return id;
  }

  renderOverlay() {
      if (!this.activePlateId || !this.studio.controlsLayer) return;
      const plate = this.getActivePlate();
      if (!plate) { this.close(); return; }
      if (plate._hidden) {
        this.studio.controlsLayer.querySelector('.qms-slicer-overlay-root')?.remove();
        return;
      }

      const s = this.studio;
      const inv = 1 / (s.zoom || 1.0);
      s.controlsLayer.querySelector('.qms-slicer-overlay-root')?.remove();

      const rootG = makeElement('svg:g', { className: 'qms-slicer-overlay-root' });
      this._renderEdgeRulers(rootG, plate, inv);
      const slices = this.ensureSlices(plate);
      slices.forEach((slice, idx) => this._renderSliceBox(rootG, plate, slice, idx, inv));
      s.controlsLayer.appendChild(rootG);

      if (this.dialogEl?.isConnected && !this.dialogEl.contains(document.activeElement)) {
        const sig = `${slices.length}:${this.selectedSliceId || ''}:${slices.map(sl => `${sl.id},${sl.name},${sl.x},${sl.y},${sl.w},${sl.h}`).join('|')}`;
        if (this._lastRenderedSig !== sig) {
          this._lastRenderedSig = sig;
          this._dialogRefresh?.();
        }
      }
    }
  _renderEdgeRulers(parentG, plate, inv) {
      const { natW, natH } = this.getNativeSize(plate);
      const scaleX = plate.width / natW;
      const scaleY = plate.height / natH;
      const tickStep = Math.max(natW, natH) > 1600 ? 200 : (Math.max(natW, natH) < 500 ? 50 : 100);
      const band = 18 * inv;
      const rulerG = makeElement('svg:g', { className: 'qms-slicer-overlay' });

      const bindPan = (el) => {
        el.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          this._startPanViewport(e);
        });
        return el;
      };

      rulerG.appendChild(bindPan(makeElement('svg:rect', {
        x: plate.x, y: plate.y - band, width: plate.width, height: band,
        fill: 'rgba(11, 17, 32, 0.9)', stroke: 'rgba(56, 189, 248, 0.35)', 'stroke-width': String(1 * inv),
        style: { cursor: 'grab', pointerEvents: 'all' },
        title: 'Drag ruler to slide page'
      })));
      rulerG.appendChild(bindPan(makeElement('svg:rect', {
        x: plate.x - band, y: plate.y, width: band, height: plate.height,
        fill: 'rgba(11, 17, 32, 0.9)', stroke: 'rgba(56, 189, 248, 0.35)', 'stroke-width': String(1 * inv),
        style: { cursor: 'grab', pointerEvents: 'all' },
        title: 'Drag ruler to slide page'
      })));

      const gridOn = Boolean(this.settings.showCoordGrid);
      for (let px = 0; px <= natW; px += tickStep) {
        const sx = plate.x + px * scaleX;
        if (gridOn && px > 0 && px < natW) {
          rulerG.appendChild(makeElement('svg:line', {
            x1: sx, y1: plate.y, x2: sx, y2: plate.y + plate.height,
            stroke: 'rgba(56, 189, 248, 0.22)', 'stroke-width': String(0.9 * inv),
            'stroke-dasharray': `${4 * inv},${4 * inv}`, style: { pointerEvents: 'none' }
          }));
        }
        rulerG.appendChild(makeElement('svg:line', {
          x1: sx, y1: plate.y - 6 * inv, x2: sx, y2: plate.y,
          stroke: '#38bdf8', 'stroke-width': String(1.1 * inv), style: { pointerEvents: 'none' }
        }));
        if (px > 0 && px < natW - tickStep * 0.45) {
          rulerG.appendChild(makeElement('svg:text', {
            x: sx + 2 * inv, y: plate.y - 7 * inv,
            fill: '#94a3b8', 'font-family': 'monospace', 'font-size': `${8.5 * inv}px`, style: { pointerEvents: 'none' }
          }, String(px)));
        }
      }

      for (let py = 0; py <= natH; py += tickStep) {
        const sy = plate.y + py * scaleY;
        if (gridOn && py > 0 && py < natH) {
          rulerG.appendChild(makeElement('svg:line', {
            x1: plate.x, y1: sy, x2: plate.x + plate.width, y2: sy,
            stroke: 'rgba(56, 189, 248, 0.22)', 'stroke-width': String(0.9 * inv),
            'stroke-dasharray': `${4 * inv},${4 * inv}`, style: { pointerEvents: 'none' }
          }));
        }
        rulerG.appendChild(makeElement('svg:line', {
          x1: plate.x - 6 * inv, y1: sy, x2: plate.x, y2: sy,
          stroke: '#38bdf8', 'stroke-width': String(1.1 * inv), style: { pointerEvents: 'none' }
        }));
        if (py > 0 && py < natH - tickStep * 0.45) {
          rulerG.appendChild(makeElement('svg:text', {
            x: plate.x - 8 * inv, y: sy + 3 * inv,
            fill: '#94a3b8', 'font-family': 'monospace', 'font-size': `${8.5 * inv}px`,
            'text-anchor': 'end', style: { pointerEvents: 'none' }
          }, String(py)));
        }
      }

      rulerG.appendChild(makeElement('svg:text', {
        x: plate.x + plate.width - 4 * inv, y: plate.y - 6 * inv,
        fill: '#38bdf8', 'font-family': 'monospace', 'font-weight': '700',
        'font-size': `${9.5 * inv}px`, 'text-anchor': 'end', style: { pointerEvents: 'none' }
      }, `${natW}px`));

      rulerG.appendChild(makeElement('svg:text', {
        x: plate.x - 4 * inv, y: plate.y + plate.height - 4 * inv,
        fill: '#38bdf8', 'font-family': 'monospace', 'font-weight': '700',
        'font-size': `${9.5 * inv}px`, 'text-anchor': 'end', style: { pointerEvents: 'none' }
      }, `${natH}`));

      parentG.appendChild(rulerG);
    }

  _renderSliceBox(parentG, plate, slice, idx, inv) {
      const r = this.sliceToStageRect(plate, slice);
      const isSel = slice.id === this.selectedSliceId;
      const col = this.getSliceColor(idx).hex;
      const patId = this._ensureHatchPattern(col, idx, inv);
      const sw = (isSel ? 2.6 : 1.9) * inv;
      const inset = sw / 2;
      const ix = r.x + inset;
      const iy = r.y + inset;
      const iw = Math.max(1, r.width - sw);
      const ih = Math.max(1, r.height - sw);

      const g = makeElement('svg:g', { className: 'qms-slicer-overlay', 'data-slice-id': slice.id });

      const body = makeElement('svg:rect', {
        x: ix, y: iy, width: iw, height: ih,
        fill: `url(#${patId})`, stroke: col, 'stroke-width': String(sw),
        style: { cursor: 'grab', pointerEvents: 'all' },
        title: 'Drag to move slice • Double-click to rename'
      });
      body.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        this._startMoveSlice(plate, slice, e);
      });
      body.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this.openInlineSliceRename(plate, slice);
      });
      g.appendChild(body);

      const stem = this.getNameStem(slice.name);
      const fullText = `#${idx + 1} ${stem}`;
      const shortText = `#${idx + 1}`;
      const padIn = sw + 2 * inv;
      const maxTagW = Math.max(0, r.width - padIn * 2);
      const maxTagH = Math.max(0, r.height - padIn * 2);
      const fullW = (fullText.length * 6.3 + 12) * inv;
      const shortW = (shortText.length * 6.8 + 10) * inv;
      const showText = fullW <= maxTagW ? fullText : (shortW <= maxTagW ? shortText : '');
      const badgeW = showText ? Math.min(maxTagW, showText === fullText ? fullW : shortW) : 0;
      const badgeH = Math.min(maxTagH, 17 * inv);

      if (showText && badgeW > 12 * inv && badgeH >= 11 * inv) {
        const bx = r.x + padIn;
        const by = r.y + padIn;
        const tagG = makeElement('svg:g', {
          style: { cursor: 'text', pointerEvents: 'all' },
          title: `Click to rename "${stem}"`
        });
        tagG.appendChild(makeElement('svg:rect', {
          x: bx, y: by, width: badgeW, height: badgeH, rx: String(3 * inv),
          fill: 'rgba(7, 10, 19, 0.88)', stroke: col, 'stroke-width': String(1 * inv)
        }));
        tagG.appendChild(makeElement('svg:text', {
          x: bx + 5 * inv, y: by + badgeH * 0.72,
          fill: col, 'font-family': 'monospace', 'font-weight': '800',
          'font-size': `${10 * inv}px`, style: { pointerEvents: 'none' }
        }, showText));
        tagG.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          this.selectedSliceId = slice.id;
          this.openInlineSliceRename(plate, slice);
        });
        g.appendChild(tagG);
      }

      if (isSel) {
        const gSize = Math.min(9 * inv, Math.max(5 * inv, Math.min(iw, ih) * 0.25));
        const half = gSize / 2;
        const lx = r.x + sw + half, rxEdge = r.x + r.width - sw - half;
        const ty = r.y + sw + half, byEdge = r.y + r.height - sw - half;
        const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
        const handles = [
          { id: 'nw', x: lx, y: ty, cursor: 'nwse-resize' },
          { id: 'n', x: cx, y: ty, cursor: 'ns-resize' },
          { id: 'ne', x: rxEdge, y: ty, cursor: 'nesw-resize' },
          { id: 'e', x: rxEdge, y: cy, cursor: 'ew-resize' },
          { id: 'se', x: rxEdge, y: byEdge, cursor: 'nwse-resize' },
          { id: 's', x: cx, y: byEdge, cursor: 'ns-resize' },
          { id: 'sw', x: lx, y: byEdge, cursor: 'nesw-resize' },
          { id: 'w', x: lx, y: cy, cursor: 'ew-resize' }
        ];
        handles.forEach(h => {
          const hit = makeElement('svg:rect', {
            x: h.x - 8 * inv, y: h.y - 8 * inv, width: 16 * inv, height: 16 * inv,
            fill: 'transparent', style: { cursor: h.cursor, pointerEvents: 'all' }
          });
          const grip = makeElement('svg:rect', {
            x: h.x - half, y: h.y - half, width: gSize, height: gSize, rx: String(1.5 * inv),
            fill: '#ffffff', stroke: col, 'stroke-width': String(1.6 * inv),
            style: { pointerEvents: 'none' }
          });
          hit.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            this._startResizeSlice(plate, slice, h.id, e);
          });
          g.append(hit, grip);
        });
      }

      parentG.appendChild(g);
    }
  _startMoveSlice(plate, slice, e) {
    const s = this.studio;
    this.selectedSliceId = slice.id;
    this.renderOverlay();
    this._dialogRefresh?.();

    const { natW, natH } = this.getNativeSize(plate);
    const snap = s._captureSnapshot('Move Asset Slice');
    const sx = e.clientX, sy = e.clientY, ox = slice.x, oy = slice.y;
    const pxPerStageX = natW / Math.max(1, plate.width);
    const pxPerStageY = natH / Math.max(1, plate.height);
    let moved = false;

    s.trackPointerDrag(e, {
      onMove: (ev) => {
        const dx = Math.round(((ev.clientX - sx) / s.zoom) * pxPerStageX);
        const dy = Math.round(((ev.clientY - sy) / s.zoom) * pxPerStageY);
        if (!moved && (dx || dy)) moved = true;
        slice.x = Math.max(0, Math.min(natW - slice.w, ox + dx));
        slice.y = Math.max(0, Math.min(natH - slice.h, oy + dy));
        this.renderOverlay();
        this._dialogRefresh?.();
      },
      onUp: () => { if (moved) s._commitSnapshot(snap); },
      onCancel: () => { if (moved) { s._applySnapshot(snap); s._renderAll(); this._dialogRefresh?.(); } }
    });
  }

  _startResizeSlice(plate, slice, handleId, e) {
    const s = this.studio;
    const { natW, natH } = this.getNativeSize(plate);
    const snap = s._captureSnapshot('Resize Asset Slice');
    const sx = e.clientX, sy = e.clientY;
    const orig = { x: slice.x, y: slice.y, w: slice.w, h: slice.h };
    const pxPerStageX = natW / Math.max(1, plate.width);
    const pxPerStageY = natH / Math.max(1, plate.height);
    let resized = false;

    s.trackPointerDrag(e, {
      onMove: (ev) => {
        const dx = Math.round(((ev.clientX - sx) / s.zoom) * pxPerStageX);
        const dy = Math.round(((ev.clientY - sy) / s.zoom) * pxPerStageY);
        if (!resized && (dx || dy)) resized = true;
        if (handleId.includes('e')) slice.w = Math.max(12, Math.min(natW - orig.x, orig.w + dx));
        if (handleId.includes('s')) slice.h = Math.max(12, Math.min(natH - orig.y, orig.h + dy));
        if (handleId.includes('w')) {
          const nextX = Math.max(0, Math.min(orig.x + orig.w - 12, orig.x + dx));
          slice.w = orig.x + orig.w - nextX;
          slice.x = nextX;
        }
        if (handleId.includes('n')) {
          const nextY = Math.max(0, Math.min(orig.y + orig.h - 12, orig.y + dy));
          slice.h = orig.y + orig.h - nextY;
          slice.y = nextY;
        }
        this.renderOverlay();
        this._dialogRefresh?.();
      },
      onUp: () => { if (resized) s._commitSnapshot(snap); },
      onCancel: () => { if (resized) { s._applySnapshot(snap); s._renderAll(); this._dialogRefresh?.(); } }
    });
  }

  // ── Movable Floating Dialog (Docked in Studio Viewport) ───────────────────

  _ensureStyles() {
    if (typeof applyCss !== 'function') return;
    applyCss(`
      .qms-slicer-dock { position:absolute; top:12px; right:12px; width:336px; max-width:calc(100% - 24px); max-height:calc(100% - 24px); z-index:72; background:rgba(11,17,32,0.97); backdrop-filter:blur(14px); border:1.5px solid #34d399; border-radius:12px; padding:10px 11px; box-sizing:border-box; display:flex; flex-direction:column; gap:9px; box-shadow:0 18px 44px rgba(0,0,0,0.88); color:#e2e8f0; font-family:system-ui,-apple-system,sans-serif; font-size:11.5px; pointer-events:auto; }
      .qms-slicer-hdr { display:flex; align-items:center; justify-content:space-between; gap:6px; cursor:grab; padding-bottom:4px; border-bottom:1px solid rgba(255,255,255,0.08); }
      .qms-slicer-card { background:rgba(5,8,17,0.72); border:1px solid rgba(255,255,255,0.1); border-radius:9px; padding:8px 9px; display:flex; flex-direction:column; gap:6px; }
      .qms-slicer-row { display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; }
      .qms-slicer-input { background:#050811; color:#f8fafc; border:1px solid rgba(255,255,255,0.16); border-radius:6px; padding:4px 7px; font-size:11px; font-family:monospace; outline:none; box-sizing:border-box; }
      .qms-slicer-input:focus { border-color:#00f2fe; }
      .qms-slicer-list { flex:1; min-height:92px; max-height:240px; overflow-y:auto; display:flex; flex-direction:column; gap:6px; padding-right:2px; }
      .qms-slice-item { display:flex; align-items:flex-start; gap:7px; padding:6px 7px; border-radius:8px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.08); cursor:pointer; }
      .qms-slice-item:hover { border-color:rgba(0,242,254,0.45); background:rgba(0,242,254,0.05); }
      .qms-slice-item.selected { border-color:#ffd700; background:rgba(255,215,0,0.08); }
      .qms-slice-thumb { width:38px; height:30px; border-radius:4px; background:#050811; border:1px solid #1e293b; flex-shrink:0; display:block; }
      .qms-slice-fields { flex:1; min-width:0; display:flex; flex-direction:column; gap:3px; }
      .qms-slice-meta { font-family:monospace; font-size:10px; color:#94a3b8; display:flex; align-items:center; justify-content:space-between; gap:5px; }
      .qms-slice-chip { display:inline-flex; align-items:center; gap:4px; font-weight:800; }
      .qms-slice-dot { width:9px; height:9px; border-radius:2px; display:inline-block; flex-shrink:0; }
      .qms-slicer-footer { display:flex; flex-direction:column; gap:6px; border-top:1px solid rgba(255,255,255,0.1); padding-top:8px; flex-shrink:0; }
      .qms-slicer-btn-grid { display:grid; grid-template-columns:1fr 1fr; gap:6px; }
    `, 'MinimalStudioPageSlicerStyles');
  }

  _makeSliceThumb(plate, slice) {
    const c = document.createElement('canvas');
    c.width = 38;
    c.height = 30;
    c.className = 'qms-slice-thumb';
    if (!plate?.img || slice.w <= 0 || slice.h <= 0) return c;
    const ctx = c.getContext('2d');
    const sc = Math.min(c.width / slice.w, c.height / slice.h);
    const dw = Math.max(1, Math.round(slice.w * sc));
    const dh = Math.max(1, Math.round(slice.h * sc));
    try {
      ctx.drawImage(plate.img, slice.x, slice.y, slice.w, slice.h, Math.floor((c.width - dw) / 2), Math.floor((c.height - dh) / 2), dw, dh);
    } catch (e) {}
    return c;
  }

  _buildModeBar() {
    const drawBtn = makeElement('button', {
      className: 'qms-seg-btn', style: { flex: '1', justifyContent: 'center' },
      onclick: () => this.setDrawSliceMode(true)
    }, '✂️ Draw Slices');
    const scribbleBtn = makeElement('button', {
      className: 'qms-seg-btn', style: { flex: '1', justifyContent: 'center' },
      onclick: () => {
        this.setDrawSliceMode(false);
        this.studio.showToast('✏️ Annotate mode — scribble arrows/notes; slices stay visible');
      }
    }, '✏️ Annotate');
    return { el: makeElement('div', { className: 'qms-seg', style: { width: '100%', boxSizing: 'border-box' } }, [drawBtn, scribbleBtn]), drawBtn, scribbleBtn };
  }

  _buildDestCard() {
    const folderBadge = makeElement('span', {
      style: { fontFamily: 'monospace', fontSize: '10.5px', color: '#38bdf8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1' }
    }, '📁 No folder picked');

    const pickBtn = makeElement('button', {
      className: 'qms-btn',
      style: { padding: '4px 9px', fontSize: '10.5px', color: '#00f2fe', borderColor: 'rgba(0,242,254,0.4)' },
      onclick: () => this.pickDirectory()
    }, '📁 Pick Folder');

    const subCb = makeElement('input', {
      type: 'checkbox', checked: Boolean(this.settings.createImagesSubfolder),
      style: { accentColor: '#00e676', cursor: 'pointer' },
      onchange: (e) => { this.settings.createImagesSubfolder = e.target.checked; this._saveSettings(); this._dialogRefresh?.(); }
    });

    const pathInput = makeElement('input', {
      type: 'text', className: 'qms-slicer-input', value: this.settings.webPathPrefix || '',
      placeholder: 'Web/server path (e.g. MySite/images)', style: { width: '100%' },
      oninput: (e) => { this.settings.webPathPrefix = e.target.value; this._saveSettings(); this._dialogRefresh?.(); }
    });

    const resolvedHint = makeElement('div', { style: { fontFamily: 'monospace', fontSize: '9.5px', color: '#64748b' } }, '');

    const card = makeElement('div', { className: 'qms-slicer-card' }, [
      makeElement('div', { className: 'qms-slicer-row' }, [folderBadge, pickBtn]),
      makeElement('label', { className: 'qms-alpha-chk', style: { fontSize: '10.5px' } }, [subCb, makeElement('span', {}, 'Save inside images/ subfolder')]),
      pathInput,
      resolvedHint
    ]);
    return { el: card, folderBadge, resolvedHint };
  }

  _buildFooterActions() {
      const notesInput = makeElement('input', {
        type: 'text', className: 'qms-slicer-input', value: this.settings.pageNotes || '',
        placeholder: 'Optional LLM note (e.g. build responsive HTML)...', style: { width: '100%' },
        oninput: (e) => { this.settings.pageNotes = e.target.value; this._saveSettings(); }
      });

      const saveBtn = makeElement('button', {
        className: 'qms-btn primary',
        style: { width: '100%', justifyContent: 'center', padding: '6px 10px', fontSize: '11.5px' },
        onclick: () => this.saveAllSlicesToDisk(saveBtn)
      }, '💾 Save Full-Res PNGs');

      const gridCb = makeElement('input', {
        type: 'checkbox', checked: Boolean(this.settings.showCoordGrid),
        style: { accentColor: '#38bdf8', cursor: 'pointer' },
        onchange: (e) => {
          this.settings.showCoordGrid = e.target.checked;
          this._saveSettings();
          this.renderOverlay();
        }
      });

      const fmtSeg = this.studio._elSeg([['markdown', 'Text'], ['json', 'JSON']], this.settings.textFormat || 'markdown', (fmt) => {
        this.settings.textFormat = fmt;
        this._saveSettings();
        this._dialogRefresh?.();
      });

      const copyImgBtn = makeElement('button', {
        className: 'qms-btn',
        style: { flex: '1', justifyContent: 'center', padding: '6px 7px', fontSize: '11px', color: '#00f2fe', borderColor: 'rgba(0,242,254,0.45)' },
        title: 'Copy full-resolution page with pixel rulers, colored boxes & scribbles',
        onclick: () => this.copySpecImageToClipboard(copyImgBtn)
      }, '🖼️ Copy Image');

      const dlImgBtn = makeElement('button', {
        className: 'qms-btn',
        style: { padding: '6px 7px', fontSize: '11px', color: '#38bdf8', borderColor: 'rgba(56,189,248,0.35)' },
        title: 'Download Full-Res Spec PNG',
        onclick: () => this.downloadSpecImage()
      }, '⬇');

      const copyTxtBtn = makeElement('button', {
        className: 'qms-btn',
        style: { justifyContent: 'center', padding: '6px 8px', fontSize: '11px', color: '#ffd700', borderColor: 'rgba(255,215,0,0.45)' },
        title: 'Copy asset colors, filenames & pixel coordinates for the LLM',
        onclick: () => this.copySpecTextToClipboard(copyTxtBtn)
      }, '📋 Copy Text');

      const el = makeElement('div', { className: 'qms-slicer-footer' }, [
        notesInput,
        saveBtn,
        makeElement('div', { className: 'qms-slicer-row' }, [
          makeElement('label', { className: 'qms-alpha-chk', style: { fontSize: '10.5px', color: '#94a3b8' } }, [gridCb, makeElement('span', {}, '# Coord Grid')]),
          fmtSeg
        ]),
        makeElement('div', { className: 'qms-slicer-btn-grid' }, [
          makeElement('div', { style: { display: 'flex', gap: '4px' } }, [copyImgBtn, dlImgBtn]),
          copyTxtBtn
        ])
      ]);
      return { el, saveBtn, copyImgBtn, copyTxtBtn };
    }
  _renderSliceList(listEl, countBadge, clearBtn = null) {
      const plate = this.getActivePlate();
      const slices = plate ? this.ensureSlices(plate) : [];
      const { natW, natH } = plate ? this.getNativeSize(plate) : { natW: 0, natH: 0 };

      if (countBadge) countBadge.textContent = `${slices.length} · ${natW}×${natH}px`;
      if (clearBtn) clearBtn.style.display = slices.length > 0 ? 'inline-flex' : 'none';
      listEl.innerHTML = '';

      if (slices.length === 0) {
        listEl.appendChild(makeElement('div', {
          style: { padding: '14px 8px', textAlign: 'center', color: '#64748b', fontSize: '11px', lineHeight: '1.5', fontStyle: 'italic' }
        }, 'Drag boxes on the page to slice PNGs — or click Copy Image right away for a full-res page with pixel rulers.'));
        return;
      }

      slices.forEach((sl, idx) => {
        const isSel = sl.id === this.selectedSliceId;
        const col = this.getSliceColor(idx);

        const nameInput = makeElement('input', {
          type: 'text', className: 'qms-slicer-input', value: this.getNameStem(sl.name),
          style: { flex: '1', minWidth: '0', padding: '3px 6px', fontSize: '11px', color: col.hex },
          onclick: (e) => e.stopPropagation(),
          onchange: (e) => this.renameSlice(plate, sl.id, e.target.value),
          onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }
        });

        const nameRow = makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, [
          nameInput,
          makeElement('span', { style: { fontFamily: 'monospace', fontSize: '10px', color: '#64748b', flexShrink: '0' } }, '.png')
        ]);

        const noteInput = makeElement('input', {
          type: 'text', className: 'qms-slicer-input', value: sl.note || '',
          placeholder: 'Optional note (alt / role)...',
          style: { width: '100%', padding: '2px 6px', fontSize: '10px', color: '#cbd5e1', borderColor: 'rgba(255,255,255,0.08)' },
          onclick: (e) => e.stopPropagation(),
          oninput: (e) => { sl.note = e.target.value; this.studio.sessionStore?.scheduleSave(); }
        });

        const delBtn = makeElement('button', {
          className: 'qms-btn', style: { padding: '2px 6px', fontSize: '10px', color: '#ff7b72', flexShrink: '0' },
          title: 'Remove slice [Del]',
          onclick: (e) => { e.stopPropagation(); this.deleteSlice(plate, sl.id); }
        }, '✕');

        listEl.appendChild(makeElement('div', {
          className: `qms-slice-item ${isSel ? 'selected' : ''}`,
          onclick: () => { this.selectedSliceId = sl.id; this.renderOverlay(); this._dialogRefresh?.(); }
        }, [
          this._makeSliceThumb(plate, sl),
          makeElement('div', { className: 'qms-slice-fields' }, [
            makeElement('div', { className: 'qms-slice-meta' }, [
              makeElement('span', { className: 'qms-slice-chip', style: { color: col.hex } }, [
                makeElement('span', { className: 'qms-slice-dot', style: { background: col.hex } }),
                `#${idx + 1} ${col.name}`
              ]),
              makeElement('span', {}, `${sl.w}×${sl.h} @ ${sl.x},${sl.y}`)
            ]),
            nameRow,
            noteInput
          ]),
          delBtn
        ]));
      });
    }
  _bindDialogDrag(panel, headerEl) {
    const s = this.studio;
    headerEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input, select')) return;
      e.preventDefault();
      e.stopPropagation();
      const vpRect = s.viewport.getBoundingClientRect();
      const pRect = panel.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      const ox = pRect.left - vpRect.left, oy = pRect.top - vpRect.top;
      panel.style.right = 'auto';
      panel.style.left = `${Math.round(ox)}px`;
      panel.style.top = `${Math.round(oy)}px`;
      headerEl.style.cursor = 'grabbing';
      s.trackPointerDrag(e, {
        onMove: (ev) => {
          panel.style.left = `${Math.round(Math.max(8, Math.min(vpRect.width - pRect.width - 8, ox + ev.clientX - sx)))}px`;
          panel.style.top = `${Math.round(Math.max(8, Math.min(vpRect.height - pRect.height - 8, oy + ev.clientY - sy)))}px`;
        },
        onUp: () => { headerEl.style.cursor = 'grab'; }
      });
    });
  }

  openDialog() {
      this._ensureStyles();
      if (!this.studio.viewport) return;
      if (this.dialogEl?.isConnected) {
        this._dialogRefresh?.();
        return;
      }

      const headerEl = makeElement('div', { className: 'qms-slicer-hdr' }, [
        makeElement('span', { className: 'qms-pop-title', style: { color: '#34d399' } }, '🧩 HTML Asset Slicer'),
        makeElement('div', { style: { display: 'inline-flex', gap: '4px' } }, [
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '2px 7px', fontSize: '10px', color: '#38bdf8' },
            title: 'Fit & center page beside this panel',
            onclick: () => this.fitPlateBesideDialog()
          }, '⌖ Fit'),
          makeElement('button', { className: 'qms-btn', style: { padding: '2px 8px', fontSize: '10.5px' }, onclick: () => this.close() }, '✕ Done')
        ])
      ]);

      const modeBar = this._buildModeBar();
      const destCard = this._buildDestCard();
      const countBadge = makeElement('span', { style: { fontFamily: 'monospace', fontSize: '10.5px', color: '#94a3b8' } }, '');
      const clearBtn = makeElement('button', {
        className: 'qms-btn',
        style: { padding: '1px 6px', fontSize: '9.5px', color: '#ff7b72', display: 'none' },
        title: 'Clear all slices on this image',
        onclick: () => this.clearAllSlices(this.getActivePlate())
      }, 'Clear');
      const listEl = makeElement('div', { className: 'qms-slicer-list' });
      const footer = this._buildFooterActions();

      const panel = makeElement('div', {
        className: 'qms-slicer-dock',
        onmousedown: (e) => e.stopPropagation(),
        onwheel: (e) => e.stopPropagation()
      }, [
        headerEl,
        modeBar.el,
        destCard.el,
        makeElement('div', { className: 'qms-slicer-row', style: { padding: '0 2px' } }, [
          makeElement('span', { className: 'qms-pop-title', style: { color: '#94a3b8' } }, 'Sliced Images'),
          makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, [countBadge, clearBtn])
        ]),
        listEl,
        footer.el
      ]);

      this._bindDialogDrag(panel, headerEl);
      this.studio.viewport.appendChild(panel);
      this.dialogEl = panel;
      this._dialogEls = { modeBar, destCard, countBadge, clearBtn, listEl, footer };

      this._dialogRefresh = () => {
        if (!this._dialogEls) return;
        const plate = this.getActivePlate();
        const slices = plate ? this.ensureSlices(plate) : [];
        modeBar.drawBtn.classList.toggle('active', this.isDrawSliceMode);
        modeBar.scribbleBtn.classList.toggle('active', !this.isDrawSliceMode);

        const folderPath = this.getDisplayFolderPath();
        destCard.folderBadge.textContent = folderPath
          ? `📁 ${folderPath}${this.dirHandle ? '' : ' (click Pick)'}`
          : '📁 No folder picked';
        destCard.folderBadge.style.color = this.dirHandle ? '#00e676' : '#38bdf8';

        const webDir = this.getWebAssetDir();
        destCard.resolvedHint.textContent = `src → "${webDir ? webDir + '/' : ''}${slices[0]?.name || 'figure.png'}"`;

        footer.saveBtn.textContent = `💾 Save Full-Res PNGs (${slices.length})`;
        footer.saveBtn.disabled = slices.length === 0;
        footer.copyTxtBtn.textContent = this.settings.textFormat === 'json' ? '📋 Copy JSON' : '📋 Copy Text';
        this._renderSliceList(listEl, countBadge, clearBtn);
      };

      this._dialogRefresh();
      this._restoreDirHandle();
    }
  // ── Full-Res PNG Disk Export & Folder Persistence ─────────────────────────

  _openHandleDb() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      try {
        const req = indexedDB.open('QuoraToys_PageSlicer_DB', 1);
        req.onupgradeneeded = (e) => {
          if (!e.target.result.objectStoreNames.contains('handles')) e.target.result.createObjectStore('handles');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }

  async _storeDirHandle(handle) {
    const db = await this._openHandleDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const req = db.transaction('handles', 'readwrite').objectStore('handles').put(handle, 'last_dir');
        req.onsuccess = () => resolve(true);
        req.onerror = () => resolve(false);
      } catch (e) { resolve(false); }
    });
  }

  async _restoreDirHandle() {
    if (this.dirHandle) return this.dirHandle;
    const db = await this._openHandleDb();
    if (!db) return null;
    const handle = await new Promise((resolve) => {
      try {
        const req = db.transaction('handles', 'readonly').objectStore('handles').get('last_dir');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    if (handle) {
      this.dirHandle = handle;
      if (handle.name && this.settings.lastFolderName !== handle.name) {
        this.settings.lastFolderName = handle.name;
        this._saveSettings();
      }
      this._dialogRefresh?.();
    }
    return this.dirHandle;
  }

  async _ensureWritePermission(handle) {
    if (!handle) return false;
    try {
      const opts = { mode: 'readwrite' };
      if (typeof handle.queryPermission === 'function' && (await handle.queryPermission(opts)) === 'granted') return true;
      if (typeof handle.requestPermission === 'function') return (await handle.requestPermission(opts)) === 'granted';
      return true;
    } catch (e) { return false; }
  }

  _getUniqueSliceNames(slices) {
    const seen = new Set();
    return slices.map((sl, idx) => {
      const clean = this.sanitizeFilename(sl.name, `asset_${String(idx + 1).padStart(2, '0')}.png`);
      let name = clean, n = 2;
      while (seen.has(name.toLowerCase())) name = clean.replace(/\.png$/i, `_${n++}.png`);
      seen.add(name.toLowerCase());
      return { slice: sl, filename: name, color: this.getSliceColor(idx) };
    });
  }

  _renderSliceToBlob(plate, slice) {
    return new Promise((resolve) => {
      if (!plate?.img) { resolve(null); return; }
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(slice.w));
      c.height = Math.max(1, Math.round(slice.h));
      const ctx = c.getContext('2d');
      if (plate.backdropFill && !plate._lastHueOutputCanvas) {
        ctx.fillStyle = plate.backdropFill;
        ctx.fillRect(0, 0, c.width, c.height);
      }
      ctx.drawImage(plate.img, slice.x, slice.y, slice.w, slice.h, 0, 0, c.width, c.height);
      c.toBlob((blob) => resolve(blob || null), 'image/png');
    });
  }

  async _downloadBlobsFallback(entries) {
    for (let i = 0; i < entries.length; i++) {
      const { filename, blob } = entries[i];
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      if (i < entries.length - 1) await new Promise(r => setTimeout(r, 140));
    }
  }

  async pickDirectory() {
    if (typeof window.showDirectoryPicker !== 'function') {
      this.studio.showToast('⚠️ Direct folder picker needs Chrome/Edge — Save will download PNGs');
      return null;
    }
    try {
      const opts = { id: 'quoratoys_asset_slicer', mode: 'readwrite' };
      if (this.dirHandle) opts.startIn = this.dirHandle;
      const handle = await window.showDirectoryPicker(opts);
      this.dirHandle = handle;
      this.settings.lastFolderName = handle.name || '';
      this._saveSettings();
      await this._storeDirHandle(handle);
      this._dialogRefresh?.();
      const sub = this._shouldNestImagesDir(handle.name) ? '/images' : '';
      this.studio.showToast(`📁 Destination set: ${handle.name}${sub}`);
      return handle;
    } catch (err) {
      if (err?.name !== 'AbortError') this.studio.showToast('⚠️ Could not open folder picker');
      return null;
    }
  }

  async saveAllSlicesToDisk(btn = null) {
    const plate = this.getActivePlate();
    const slices = plate ? this.ensureSlices(plate) : [];
    if (!plate || slices.length === 0) {
      this.studio.showToast('Draw at least one slice box on the image first');
      return false;
    }

    const rendered = [];
    for (const item of this._getUniqueSliceNames(slices)) {
      const blob = await this._renderSliceToBlob(plate, item.slice);
      if (blob) rendered.push({ ...item, blob });
    }
    if (rendered.length === 0) {
      this.studio.showToast('⚠️ Could not render slice pixels');
      return false;
    }

    if (typeof window.showDirectoryPicker !== 'function') {
      await this._downloadBlobsFallback(rendered);
      this.studio.showToast(`💾 Downloaded ${rendered.length} full-res PNG${rendered.length === 1 ? '' : 's'}`);
      return true;
    }

    if (!this.dirHandle) await this._restoreDirHandle();
    if (!this.dirHandle && !(await this.pickDirectory())) return false;

    if (!(await this._ensureWritePermission(this.dirHandle))) {
      const repicked = await this.pickDirectory();
      if (!repicked || !(await this._ensureWritePermission(repicked))) {
        this.studio.showToast('⚠️ Write permission denied — pick a writable folder');
        return false;
      }
    }

    try {
      const nestImages = this._shouldNestImagesDir(this.dirHandle.name);
      const targetDir = nestImages
        ? await this.dirHandle.getDirectoryHandle('images', { create: true })
        : this.dirHandle;

      for (const entry of rendered) {
        const fh = await targetDir.getFileHandle(entry.filename, { create: true });
        const writable = await fh.createWritable();
        await writable.write(entry.blob);
        await writable.close();
      }

      const folderLabel = `${this.dirHandle.name}${nestImages ? '/images' : ''}`;
      this.lastSavedInfo = { folderName: this.dirHandle.name, nestedImages: nestImages, folderLabel, files: rendered.map(r => r.filename), savedAt: Date.now() };
      this._dialogRefresh?.();

      if (btn) {
        const orig = btn.textContent;
        btn.textContent = `✓ Saved ${rendered.length} PNG${rendered.length === 1 ? '' : 's'}!`;
        setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 1800);
      }
      this.studio.showToast(`💾 Wrote ${rendered.length} full-res PNG${rendered.length === 1 ? '' : 's'} → ${folderLabel}/`);
      return true;
    } catch (err) {
      this.studio.showToast(`⚠️ Write failed: ${err?.message || 'check folder access'}`);
      return false;
    }
  }

  // ── Spec Image & Spec Text (Markdown / JSON) Clipboard Outputs ────────────

  _makeHatchPatternCanvas(colorHex) {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 16;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(7, 10, 19, 0.22)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.strokeStyle = colorHex;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, 16); ctx.lineTo(16, -4);
    ctx.moveTo(0, 20); ctx.lineTo(20, 0);
    ctx.stroke();
    return c;
  }

  _drawSpecRulers(ctx, natW, natH, drawW, drawH, rulerLeft, rulerTop, slices) {
      const sx = drawW / Math.max(1, natW);
      const sy = drawH / Math.max(1, natH);
      const tickStep = Math.max(natW, natH) > 1600 ? 200 : (Math.max(natW, natH) < 500 ? 50 : 100);
      const gridOn = Boolean(this.settings.showCoordGrid);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(rulerLeft, 0, drawW, rulerTop);
      ctx.fillRect(0, rulerTop, rulerLeft, drawH);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, rulerLeft, rulerTop);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rulerLeft + 0.5, rulerTop + 0.5, drawW, drawH);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('px', rulerLeft / 2, rulerTop / 2);

      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      for (let px = 0; px <= natW; px += tickStep) {
        const x = Math.round(rulerLeft + px * sx) + 0.5;
        if (gridOn && px > 0 && px < natW) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(x, rulerTop); ctx.lineTo(x, rulerTop + drawH); ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath(); ctx.moveTo(x, rulerTop - 8); ctx.lineTo(x, rulerTop); ctx.stroke();
        if (px < natW - tickStep * 0.45) {
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(String(px), x + 3, rulerTop - 10);
        }
      }

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let py = 0; py <= natH; py += tickStep) {
        const y = Math.round(rulerTop + py * sy) + 0.5;
        if (gridOn && py > 0 && py < natH) {
          ctx.save();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(rulerLeft, y); ctx.lineTo(rulerLeft + drawW, y); ctx.stroke();
          ctx.restore();
        }
        ctx.strokeStyle = '#38bdf8';
        ctx.beginPath(); ctx.moveTo(rulerLeft - 8, y); ctx.lineTo(rulerLeft, y); ctx.stroke();
        if (py < natH - tickStep * 0.45) {
          ctx.fillStyle = '#94a3b8';
          ctx.fillText(String(py), rulerLeft - 10, y);
        }
      }

      (slices || []).forEach((sl, idx) => {
        ctx.fillStyle = this.getSliceColor(idx).hex;
        ctx.fillRect(rulerLeft + sl.x * sx, rulerTop - 4, Math.max(2, sl.w * sx), 3);
        ctx.fillRect(rulerLeft - 4, rulerTop + sl.y * sy, 3, Math.max(2, sl.h * sy));
      });

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`W: ${natW}px`, rulerLeft + drawW - 4, rulerTop - 12);
      ctx.fillText(`${natH}`, rulerLeft - 6, rulerTop + drawH - 4);
    }

  _drawSpecSlices(ctx, natW, natH, drawW, drawH, rulerLeft, rulerTop, namedSlices) {
      const sx = drawW / Math.max(1, natW);
      const sy = drawH / Math.max(1, natH);

      namedSlices.forEach(({ slice: sl, color }, idx) => {
        const rx = Math.round(rulerLeft + sl.x * sx);
        const ry = Math.round(rulerTop + sl.y * sy);
        const rw = Math.max(4, Math.round(sl.w * sx));
        const rh = Math.max(4, Math.round(sl.h * sy));

        ctx.save();
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();

        const pat = ctx.createPattern(this._makeHatchPatternCanvas(color.hex), 'repeat');
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(rx, ry, rw, rh);
        }

        ctx.strokeStyle = '#070a13';
        ctx.lineWidth = 4;
        ctx.strokeRect(rx + 2, ry + 2, Math.max(1, rw - 4), Math.max(1, rh - 4));
        ctx.strokeStyle = color.hex;
        ctx.lineWidth = 2.4;
        ctx.strokeRect(rx + 2, ry + 2, Math.max(1, rw - 4), Math.max(1, rh - 4));

        const tag = `#${idx + 1}`;
        const pillW = Math.min(rw - 6, 30);
        const pillH = Math.min(rh - 6, 20);
        if (pillW >= 16 && pillH >= 13) {
          ctx.fillStyle = color.hex;
          ctx.fillRect(rx + 3, ry + 3, pillW, pillH);
          ctx.fillStyle = '#070a13';
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, rx + 3 + pillW / 2, ry + 3 + pillH / 2 + 0.5);
        }
        ctx.restore();
      });
    }
  async _drawStudioAnnotationsOnSpec(ctx, plate, drawW, drawH, rulerLeft, rulerTop, totalW, totalH) {
    const visibleAnns = (this.studio.annotations || []).filter(a => a && !a._hidden);
    if (visibleAnns.length === 0) return;

    const pxPerStageX = drawW / Math.max(1, plate.width);
    const pxPerStageY = drawH / Math.max(1, plate.height);
    const vx = plate.x - rulerLeft / pxPerStageX;
    const vy = plate.y - rulerTop / pxPerStageY;
    const vw = totalW / pxPerStageX;
    const vh = totalH / pxPerStageY;

    const svgBand = this.studio.vector.createVectorBandSvg(visibleAnns, 1, false, 1);
    svgBand.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svgBand.setAttribute('width', String(totalW));
    svgBand.setAttribute('height', String(totalH));
    svgBand.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
    svgBand.removeAttribute('style');

    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgBand)], { type: 'image/svg+xml;charset=utf-8' }));
    await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 0, 0, totalW, totalH); URL.revokeObjectURL(url); resolve(); };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      img.src = url;
    });
  }

  async buildSpecImageCanvas(plate) {
      if (!plate?.img) return null;
      const { natW, natH } = this.getNativeSize(plate);
      const drawW = natW;
      const drawH = natH;
      const rulerLeft = 46, rulerTop = 36, padRight = 14, padBottom = 14;
      const totalW = rulerLeft + drawW + padRight;
      const totalH = rulerTop + drawH + padBottom;

      const out = document.createElement('canvas');
      out.width = totalW; out.height = totalH;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#070a13';
      ctx.fillRect(0, 0, totalW, totalH);

      if (plate.backdropFill && !plate._lastHueOutputCanvas) {
        ctx.fillStyle = plate.backdropFill;
        ctx.fillRect(rulerLeft, rulerTop, drawW, drawH);
      }
      ctx.drawImage(plate.img, 0, 0, natW, natH, rulerLeft, rulerTop, drawW, drawH);

      const slices = this.ensureSlices(plate);
      const namedSlices = this._getUniqueSliceNames(slices);
      this._drawSpecRulers(ctx, natW, natH, drawW, drawH, rulerLeft, rulerTop, slices);
      this._drawSpecSlices(ctx, natW, natH, drawW, drawH, rulerLeft, rulerTop, namedSlices);
      await this._drawStudioAnnotationsOnSpec(ctx, plate, drawW, drawH, rulerLeft, rulerTop, totalW, totalH);
      return out;
    }
  buildSpecData(plate) {
      const { natW, natH } = this.getNativeSize(plate);
      const webDir = this.getWebAssetDir();
      const diskFolder = this.lastSavedInfo?.folderLabel || this.getDisplayFolderPath() || null;
      const pct = (v, tot) => Number(((v / Math.max(1, tot)) * 100).toFixed(1));

      const assets = this._getUniqueSliceNames(this.ensureSlices(plate)).map(({ slice: sl, filename, color }, idx) => ({
        index: idx + 1,
        markerColor: color.name,
        markerHex: color.hex,
        filename,
        src: webDir ? `${webDir}/${filename}` : filename,
        rectPx: { x: sl.x, y: sl.y, width: sl.w, height: sl.h },
        rectPct: { left: pct(sl.x, natW), top: pct(sl.y, natH), width: pct(sl.w, natW), height: pct(sl.h, natH) },
        note: (sl.note || '').trim() || undefined
      }));

      return {
        pageDimensionsPx: { width: natW, height: natH },
        webAssetDir: webDir || './',
        savedDiskFolder: diskFolder || undefined,
        authorNotes: (this.settings.pageNotes || '').trim() || undefined,
        hasDrawnAnnotations: (this.studio.annotations || []).some(a => a && !a._hidden),
        assets
      };
    }
  buildSpecText(plate) {
    if (!plate) return '';
    const data = this.buildSpecData(plate);
    if (this.settings.textFormat === 'json') {
      return JSON.stringify(data, null, 2);
    }

    const lines = [
      '# HTML Page Build Spec — Extracted Image Assets',
      '',
      `- **Page Dimensions:** \`${data.pageDimensionsPx.width} × ${data.pageDimensionsPx.height} px\``,
      `- **Web Asset Base Path:** \`${data.webAssetDir === './' ? './' : data.webAssetDir + '/'}\``
    ];
    if (data.savedDiskFolder) lines.push(`- **Saved Disk Folder:** \`${data.savedDiskFolder}/\``);
    if (data.authorNotes) lines.push(`- **Author Notes:** ${data.authorNotes}`);
    if (data.hasDrawnAnnotations) lines.push('- **Drawn Markups:** Arrows, circles, and labels drawn on the attached image are layout instructions.');

    lines.push('', `## Color-Coded Extracted PNGs (${data.assets.length})`, '');
    if (data.assets.length === 0) {
      lines.push('_No cropped images marked — build the page layout programmatically in HTML/CSS/SVG._');
    } else {
      lines.push('| # | Box Color | File (`src`) | Size (px) | Position (`x, y`) | Page % (`left, top, w, h`) | Notes |');
      lines.push('|---:|---|---|---|---|---|---|');
      data.assets.forEach(a => {
        const r = a.rectPx, p = a.rectPct;
        const note = (a.note || '').replace(/\|/g, '/') || '—';
        lines.push(`| #${a.index} | **${a.markerColor}** | \`${a.src}\` | \`${r.width}×${r.height}\` | \`${r.x}, ${r.y}\` | \`${p.left}%, ${p.top}%, ${p.width}%, ${p.height}%\` | ${note} |`);
      });
    }

    lines.push(
      '',
      '## Instructions',
      '1. Use `<img src="...">` pointing to the exact extracted PNG files above for each colored hatched box on the attached spec image — do **not** recreate those illustrations/photos in SVG.',
      '2. Build all text, fonts, backgrounds, borders, layout grids, and simple icons programmatically with clean HTML, CSS, and lightweight SVG.'
    );
    return lines.join('\n');
  }

  async copySpecImageToClipboard(btn = null) {
    const plate = this.getActivePlate();
    if (!plate) return false;
    this.studio._commitActiveTextEditor?.();
    const canvas = await this.buildSpecImageCanvas(plate);
    if (!canvas) {
      this.studio.showToast('⚠️ Could not build Spec Image');
      return false;
    }
    this.studio.layersExport.canvasToClipboard(
      canvas,
      btn,
      `🖼️ Copied Spec Image (${canvas.width}×${canvas.height}) — paste into LLM`
    );
    return true;
  }

  async downloadSpecImage() {
    const plate = this.getActivePlate();
    if (!plate) return false;
    this.studio._commitActiveTextEditor?.();
    const canvas = await this.buildSpecImageCanvas(plate);
    if (!canvas) return false;
    const { natW, natH } = this.getNativeSize(plate);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `PageSpec_${natW}x${natH}.png`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.studio.showToast(`💾 Downloaded PageSpec_${natW}x${natH}.png`);
    }, 'image/png');
    return true;
  }

  async copySpecTextToClipboard(btn = null) {
    const plate = this.getActivePlate();
    if (!plate) return false;
    const txt = this.buildSpecText(plate);
    const label = this.settings.textFormat === 'json' ? 'JSON' : 'Text';
    const flash = () => {
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = `✓ Copied ${label}!`;
        setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 1600);
      }
      this.studio.showToast(`📋 Copied Spec ${label} to clipboard`);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(txt);
        flash();
        return true;
      }
    } catch (e) {}

    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); flash(); } catch (e) {}
    document.body.removeChild(ta);
    return true;
  }

  getDisplayFolderPath() {
      const base = this.dirHandle?.name || this.settings.lastFolderName || '';
      if (!base) return '';
      return `${base}${this._shouldNestImagesDir(base) ? '/images' : ''}`;
    }

  clearAllSlices(plate) {
      const slices = this.ensureSlices(plate);
      if (slices.length === 0) return false;
      this.studio._pushHistory('Clear Asset Slices');
      plate.slices = [];
      this.selectedSliceId = null;
      this.studio._renderAll();
      this._dialogRefresh?.();
      this.studio.showToast('🧹 Cleared all slices (Ctrl+Z to undo)');
      return true;
    }

  nudgeSelectedSlice(dx, dy) {
      const plate = this.getActivePlate();
      if (!plate || !this.selectedSliceId) return false;
      const sl = this.ensureSlices(plate).find(item => item.id === this.selectedSliceId);
      if (!sl) return false;
      const { natW, natH } = this.getNativeSize(plate);
      const now = Date.now();
      if (this._lastNudgeSliceId !== sl.id || (now - (this._lastNudgeAt || 0)) > 650) {
        this.studio._pushHistory('Nudge Asset Slice');
      }
      this._lastNudgeSliceId = sl.id;
      this._lastNudgeAt = now;
      sl.x = Math.max(0, Math.min(natW - sl.w, sl.x + dx));
      sl.y = Math.max(0, Math.min(natH - sl.h, sl.y + dy));
      this.renderOverlay();
      this._dialogRefresh?.();
      this.studio.sessionStore?.scheduleSave();
      return true;
    }

  static getDrawCursor() {
      if (!this._drawCursor) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">' +
          '<path d="M10 2v16M2 10h16" stroke="#070a13" stroke-width="3.2" stroke-linecap="round"/>' +
          '<path d="M10 2v16M2 10h16" stroke="#00f2fe" stroke-width="1.6" stroke-linecap="round"/>' +
          '<rect x="14" y="14" width="11" height="9" rx="1.5" fill="rgba(0,230,118,0.22)" stroke="#070a13" stroke-width="2.4"/>' +
          '<rect x="14" y="14" width="11" height="9" rx="1.5" fill="none" stroke="#00e676" stroke-width="1.3" stroke-dasharray="2.5,1.5"/>' +
          '</svg>';
        this._drawCursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 10 10, crosshair`;
      }
      return this._drawCursor;
    }

  getNameStem(name = '') {
      return String(name || '').replace(/\.png$/i, '');
    }

  fitPlateBesideDialog(plate = null) {
      const s = this.studio;
      const p = plate || this.getActivePlate();
      if (!p || !s.viewport) return;
      const vpW = s.viewport.clientWidth || 1000;
      const vpH = s.viewport.clientHeight || 680;
      const dlgW = this.dialogEl?.isConnected ? (this.dialogEl.offsetWidth || 336) + 24 : 360;
      const availW = Math.max(240, vpW - dlgW - 44);
      const availH = Math.max(220, vpH - 110);
      const fitZoom = Math.max(0.2, Math.min(1.5, Math.min(availW / (p.width + 40), availH / (p.height + 40))));
      s.zoom = Number(fitZoom.toFixed(3));
      s.panX = Math.round(32 + (availW - p.width * s.zoom) / 2 - p.x * s.zoom);
      s.panY = Math.round(62 + (availH - p.height * s.zoom) / 2 - p.y * s.zoom);
      s._applyTransform();
    }

  _startPanViewport(e) {
      const s = this.studio;
      const sx = e.clientX, sy = e.clientY, ipx = s.panX, ipy = s.panY;
      if (s.viewport) s.viewport.style.cursor = 'grabbing';
      const resetCur = () => {
        if (s.viewport) s.viewport.style.cursor = this.isDrawSliceMode ? MinimalStudioPageSlicer.getDrawCursor() : '';
      };
      s.trackPointerDrag(e, {
        onMove: (ev) => {
          s.panX = Math.round(ipx + ev.clientX - sx);
          s.panY = Math.round(ipy + ev.clientY - sy);
          s._applyTransform();
        },
        onUp: resetCur,
        onCancel: resetCur
      });
    }

  openInlineSliceRename(plate, slice) {
      const s = this.studio;
      if (!plate || !slice || !s.viewport) return;
      s.viewport.querySelector('.qms-slice-inline-edit')?.remove();

      const r = this.sliceToStageRect(plate, slice);
      const vpW = s.viewport.clientWidth || 800;
      const vpH = s.viewport.clientHeight || 500;
      const left = Math.round(Math.max(8, Math.min(vpW - 180, r.x * s.zoom + s.panX + 4)));
      const top = Math.round(Math.max(8, Math.min(vpH - 36, r.y * s.zoom + s.panY + 4)));

      const input = makeElement('input', {
        type: 'text',
        value: this.getNameStem(slice.name),
        style: {
          width: '124px', background: '#050811', color: '#ffd700',
          border: 'none', outline: 'none', fontFamily: 'monospace',
          fontSize: '11.5px', fontWeight: '700', padding: '2px 4px'
        }
      });

      const wrap = makeElement('div', {
        className: 'qms-slice-inline-edit',
        style: {
          position: 'absolute', left: `${left}px`, top: `${top}px`, zIndex: '85',
          display: 'inline-flex', alignItems: 'center', gap: '3px',
          background: 'rgba(7, 10, 19, 0.96)', border: '1.5px solid #ffd700',
          borderRadius: '6px', padding: '2px 6px', boxShadow: '0 8px 22px rgba(0,0,0,0.85)'
        },
        onmousedown: (e) => e.stopPropagation()
      }, [
        input,
        makeElement('span', { style: { fontFamily: 'monospace', fontSize: '10px', color: '#64748b' } }, '.png')
      ]);

      let finished = false;
      const commit = (save) => {
        if (finished) return;
        finished = true;
        wrap.remove();
        if (save && input.value.trim()) {
          this.renameSlice(plate, slice.id, input.value);
        }
      };

      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); commit(true); }
        else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
      });
      input.addEventListener('blur', () => commit(true));

      s.viewport.appendChild(wrap);
      input.focus();
      input.select();
    }
}

globalThis.MinimalStudioPageSlicer = MinimalStudioPageSlicer;
if (typeof module !== 'undefined' && module.exports) module.exports = MinimalStudioPageSlicer;