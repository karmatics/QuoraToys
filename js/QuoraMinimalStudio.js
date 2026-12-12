/**
 * QuoraMinimalStudio
 * Slim core studio orchestrator: viewport, pan/zoom, image plates,
 * undo/redo history, and intent-driven key/pointer routing.
 */
class QuoraMinimalStudio {
  static activeInstance = null;

  static render(container, options = {}) {
    if (!container) return null;
    if (QuoraMinimalStudio.activeInstance) QuoraMinimalStudio.activeInstance.destroy();
    container.innerHTML = '';
    const inst = new QuoraMinimalStudio(options);
    QuoraMinimalStudio.activeInstance = inst;
    inst.build(container);
    return inst;
  }

  constructor(options = {}) {
          this.options = options;
          this.plates = [];
          this.annotations = [];
          this.zOrder = [];
          this.selectedId = null;
          this.selectedAnnId = null;
          this.activeKnotIdx = 0;
          this.previewBg = 'alpha';
          this.zoom = 1.0;
          this.panX = 0;
          this.panY = 0;
          this._lastRenderedZoom = 1.0;
          this.history = [];
          this.redoHistory = [];
          this._maxHistory = 60;
          this._isSpaceDown = false;
          this._isDraggingStageItem = false;
          this._hoverKey = null;
          this._activePopover = null;
          this._activePointerDrag = null;
          this._activeTouchPointers = new Map();
          this._touchGestureMeta = null;
          this._pinchPrev = null;
          this._lastTrackpadPanAt = 0;
          this._unsubEvents = [];
          this.sessionStore = typeof StudioSessionStore !== 'undefined' ? new StudioSessionStore(this) : null;
          this.matting = new MinimalStudioMatting(this);
          this.vector = new MinimalStudioVector(this);
          this.layersExport = new MinimalStudioLayersExport(this);
          this.pageSlicer = typeof MinimalStudioPageSlicer !== 'undefined' ? new MinimalStudioPageSlicer(this) : null;
          this.atlasLab = typeof MinimalStudioAtlasLab !== 'undefined' ? new MinimalStudioAtlasLab(this) : null;
        }

  build(container) {
              this.rootContainer = container;
              this._initStudioPrefs();
              this._ensureFontLoaded(this.prefs.fontFamily);

              this.fileInput = makeElement('input', {
                type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' },
                onchange: (e) => { Array.from(e.target.files || []).forEach((f) => this._loadFileAsPlate(f)); e.target.value = ''; }
              });
              this.projectFileInput = makeElement('input', {
                type: 'file', accept: '.json,application/json', style: { display: 'none' },
                onchange: (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) this.sessionStore?.importProjectFile(f);
                }
              });
              this.secondBgFileInput = makeElement('input', {
                type: 'file', accept: 'image/*', style: { display: 'none' },
                onchange: (e) => {
                  const f = e.target.files?.[0], targetPlate = this._pendingSecondBgPlate, anchorBtn = this._pendingPairAnchorBtn;
                  this._pendingSecondBgPlate = null; this._pendingPairAnchorBtn = null; e.target.value = '';
                  if (f && targetPlate) this._loadFileAsImage(f, (img) => this.matting.handleSuppliedPairImage(targetPlate, img, anchorBtn));
                }
              });

              this.toolBtns = {};
              const toolGroup = makeElement('div', { className: 'qms-seg', title: 'Active mode' });
              [
                ['select', '↖ Pointer', 'Smart Pointer: drag objects to slide, drag canvas/paper to draw, dbl-click canvas for text [V]'],
                ['draw', '✏️ Draw', 'Kinetic drawstring tool [Hold/Tap D]'],
                ['text', '💬 Text', 'Place callout text [T]']
              ].forEach(([id, lbl, title]) => {
                const btn = makeElement('button', { className: `qms-seg-btn ${this.activeTool === id ? 'active' : ''}`, title, onclick: () => this._setTool(id) }, lbl);
                this.toolBtns[id] = btn;
                toolGroup.appendChild(btn);
              });

              this.undoBtn = makeElement('button', { className: 'qms-btn', disabled: true, title: 'Nothing to undo [Ctrl+Z]', onclick: () => this.undo() }, '↺');
              this.redoBtn = makeElement('button', { className: 'qms-btn', disabled: true, title: 'Nothing to redo [Ctrl+Shift+Z]', onclick: () => this.redo() }, '↻');
              this.zoomBtn = makeElement('button', { className: 'qms-btn', title: 'Zoom & Fit to View [Shift+1]', onclick: (e) => { e.stopPropagation(); this._openZoomPopover(this.zoomBtn); } }, '100%');

              this.alphaMainBtn = makeElement('button', {
                className: `qms-seg-btn ${this.previewBg === 'alpha' ? 'active' : ''}`,
                title: 'Alpha transparency grid backdrop (click ▾ for grid settings)',
                onclick: (e) => { e.stopPropagation(); if (this.previewBg !== 'alpha') this._setPreviewBg('alpha'); else this._openAlphaSettingsPopover(this.alphaCaretBtn); }
              }, '🏁 Alpha');
              this.alphaCaretBtn = makeElement('button', {
                className: `qms-seg-btn qms-seg-caret ${this.previewBg === 'alpha' ? 'active' : ''}`,
                title: 'Alpha grid size, brightness & animation settings',
                onclick: (e) => { e.stopPropagation(); if (this.previewBg !== 'alpha') this._setPreviewBg('alpha'); this._openAlphaSettingsPopover(this.alphaCaretBtn); }
              }, '▾');
              this.colorSwatchDot = makeElement('span', { className: 'qms-bg-swatch-dot', style: { background: this.previewColor } });
              this.colorMainBtn = makeElement('button', {
                className: `qms-seg-btn qms-color-seg-btn ${this.previewBg === 'color' ? 'active' : ''}`,
                title: 'Solid studio backdrop color',
                onclick: (e) => { e.stopPropagation(); this._setPreviewBg('color'); this._openBackdropColorPicker(this.colorMainBtn); }
              }, [this.colorSwatchDot, makeElement('span', {}, 'Color')]);
              const bgGroup = makeElement('div', { className: 'qms-seg' }, [makeElement('div', { className: 'qms-alpha-split' }, [this.alphaMainBtn, this.alphaCaretBtn]), this.colorMainBtn]);
              this.exportTopBtn = makeElement('button', {
                className: 'qms-btn primary',
                title: 'Preview/adjust export border, then Copy to Clipboard or Save PNG [Ctrl+C copies fast]',
                onclick: (e) => { e.stopPropagation(); this.layersExport.openExportDialog(this.exportTopBtn); }
              }, '📤 Export');
              this.moreBtn = makeElement('button', { className: 'qms-btn', title: 'Atlas Lab, Layers, Project Files, Wheel Mode & Docs', onclick: (e) => { e.stopPropagation(); this._openTopMoreMenu(this.moreBtn); } }, '⋯ More ▾');

              const topBar = makeElement('div', { className: 'qms-topbar' }, [
                makeElement('div', { className: 'qms-group' }, [
                  makeElement('div', { className: 'qms-brand' }, [makeElement('span', {}, '✨'), makeElement('strong', {}, 'QuoraToys')]),
                  toolGroup,
                  makeElement('button', { className: 'qms-btn', title: 'Choose image(s) from disk', onclick: () => this.fileInput.click() }, '📁 Add'),
                  makeElement('button', { className: 'qms-btn', title: 'Paste image [Ctrl+V]', onclick: () => this._pasteFromClipboardButton() }, '📥 Paste'),
                  this.undoBtn, this.redoBtn, this.zoomBtn
                ]),
                makeElement('div', { className: 'qms-group' }, [bgGroup]),
                makeElement('div', { className: 'qms-group' }, [
                  makeElement('button', {
                    className: 'qms-btn',
                    style: { color: '#00e676', borderColor: 'rgba(0, 230, 118, 0.4)' },
                    title: 'Dual-BG Sprite Atlas Lab — Gemini 2-BG alpha strip & flexible region slicer [Shift+A]',
                    onclick: () => this.atlasLab?.toggle({ autoloadHandoff: true })
                  }, '✨ Atlas Lab'),
                  this.exportTopBtn,
                  this.moreBtn
                ])
              ]);

              this.stageLayer = makeElement('div', { className: 'qms-stage' });
              this.svgDefs = makeElement('svg:defs');
              this.hoverLayer = makeElement('svg:g', { className: 'qms-hover-layer', style: { pointerEvents: 'none' } });
              this.controlsLayer = makeElement('svg:g', { className: 'qms-controls-layer' });
              this.transientLayer = makeElement('svg:g', { className: 'qms-transient-layer', style: { pointerEvents: 'none' } });
              this.svgSurface = makeElement('svg:svg', { className: 'qms-svg-surface', style: { zIndex: '9000' } }, [this.svgDefs, this.hoverLayer, this.controlsLayer, this.transientLayer]);

              this.zoomScaffold = makeElement('div', { className: 'qms-zoom-scaffold' }, [this.stageLayer, this.svgSurface]);
              this.floatingHeaderHost = makeElement('div', { className: 'qms-floating-host' });
              this.pickHudHost = makeElement('div', { className: 'qms-pick-hud-host' });
              this.drawInspectorBar = makeElement('div', { className: 'qms-draw-bar' });
              this.whisperEl = makeElement('div', { className: 'qms-whisper' });
              this.toastEl = makeElement('div', { className: 'qms-toast' });
              this.emptyStateEl = makeElement('div', { className: 'qms-empty' }, [
                makeElement('div', { className: 'qms-empty-card' }, [
                  makeElement('div', { className: 'qms-empty-icon' }, '🖼️'),
                  makeElement('h2', { className: 'qms-empty-title' }, 'Drop an Image or Press Ctrl+V'),
                  makeElement('p', { className: 'qms-empty-sub' }, 'Drag to draw arrows, double-click anywhere for text, or launch the Dual-BG Sprite Atlas Lab to turn Gemini sheets into razor-sharp transparent sprites.'),
                  makeElement('div', { className: 'qms-empty-actions' }, [
                    makeElement('button', { className: 'qms-btn primary', style: { padding: '8px 16px', fontSize: '12.5px' }, onclick: () => this.fileInput.click() }, '📁 Choose Image'),
                    makeElement('button', { className: 'qms-btn', style: { padding: '8px 14px', fontSize: '12.5px' }, onclick: () => this._pasteFromClipboardButton() }, '📥 Paste Clipboard'),
                    makeElement('button', { className: 'qms-btn', style: { padding: '8px 14px', fontSize: '12.5px', color: '#00e676', borderColor: 'rgba(0,230,118,0.45)' }, onclick: () => this.atlasLab?.open({ autoloadHandoff: true }) }, '✨ Dual-BG Atlas Lab'),
                    makeElement('button', { className: 'qms-btn', style: { padding: '8px 14px', fontSize: '12.5px', color: '#38bdf8' }, onclick: () => this.projectFileInput.click() }, '📂 Open Project')
                  ]),
                  makeElement('div', { style: { marginTop: '14px', fontSize: '11px', color: '#64748b' } }, '🔒 Local by default — images never leave your machine • Auto-saved in browser')
                ])
              ]);

              this.viewport = makeElement('div', { className: 'qms-viewport', style: { touchAction: 'none' } }, [this.zoomScaffold, this.emptyStateEl, this.floatingHeaderHost, this.pickHudHost, this.drawInspectorBar, this.whisperEl, this.toastEl]);
              this.rootEl = makeElement('div', { className: `qms-root ${this.options?.embedded ? 'qms-embedded' : ''}` }, [this.fileInput, this.projectFileInput, this.secondBgFileInput, topBar, this.viewport]);

              container.appendChild(this.rootEl);
              this._syncSvgFilters();
              this._bindInteractions();
              this._setPreviewBg(this.previewBg, false);
              this._syncHistoryButtons();
              this._renderAll();
              if (!this.options?.disableSessionRestore) {
                this.sessionStore?.restoreIfAvailable();
              }
            }
  _initStudioPrefs() {
        const defaults = {
          previewBg: 'alpha', previewColor: 'rgb(15, 23, 42)', showPlateShadow: false, exportScale: 2,
          wheelMode: 'auto', penPressure: true,
          alphaGridSize: 24, alphaBrightness: 14, alphaContrast: 10, alphaAnimEnabled: false,
          alphaAnimSpeed: 1.0, alphaPulseSize: true, alphaPulseAmount: 22, alphaOrbit: true, alphaOrbitRadius: 16,
          drawTarget: 'annotate', drawMaskAction: 'paint', drawAlphaAction: 'erase', drawClosedFill: false,
          drawWidth: 28, drawFeather: 40, brushTarget: 'image', brushMode: 'erase', brushFlavor: 'erase',
          brushFlow: false, maskBrushAction: 'paint', brushSize: 44, brushSoftness: 65, brushStrength: 100,
          edgeViewMode: 'none', maskColor: 'rgb(255, 45, 130)', maskTolerance: 42, maskFeather: 18, maskInvert: false,
          lineStyle: 'classic', arrowMode: 'end', arrowStyle: 'concave', currentColor: 'rgb(0, 230, 118)',
          strokeWidth: 3.2, fontSize: 20, fontFamily: "'Architects Daughter', cursive, sans-serif",
          boxStyle: 'bracket', tetherLength: 32, eraseRadius: 20
        };
        const normalize = (raw) => {
          const merged = { ...defaults, ...raw };
          if (merged.previewBg !== 'alpha' && merged.previewBg !== 'color') merged.previewBg = 'alpha';
          if (!['auto', 'pan', 'zoom'].includes(merged.wheelMode)) merged.wheelMode = 'auto';
          merged.edgeViewMode = 'none';
          if (merged.arrowMode === 'tip') merged.arrowMode = 'start';
          if (merged.arrowMode === 'tail') merged.arrowMode = 'end';
          return merged;
        };
        const loaded = typeof StudioPrefsStore !== 'undefined'
          ? StudioPrefsStore.loadSync('quoratoys_minimal_prefs_v1', defaults)
          : (() => { try { return JSON.parse(localStorage.getItem('quoratoys_minimal_prefs_v1') || '{}'); } catch (e) { return {}; } })();
        this.prefs = normalize(loaded);
        this.previewBg = this.prefs.previewBg;
        this.previewColor = this.prefs.previewColor;
        this.activeTool = 'select';
        this.moveWholeCurveMode = false;
        this._animPhase = 0; this._animRafId = null; this._animLastTs = null;
        this._pickMode = null; this._pickPlateId = null; this._maskOverlayPlateId = null;
        this._loadedFonts = new Set();

        if (typeof StudioPrefsStore !== 'undefined' && StudioPrefsStore.isExtensionSyncAvailable()) {
          StudioPrefsStore.hydrate('quoratoys_minimal_prefs_v1', defaults, (synced) => {
            if (!this.rootEl?.isConnected) return;
            this.prefs = normalize(synced);
            this.previewColor = this.prefs.previewColor;
            if (this.colorSwatchDot) this.colorSwatchDot.style.background = this.previewColor;
            this._setPreviewBg(this.prefs.previewBg, false);
            this._renderAll();
          });
        }
      }

  _saveStudioPrefs() {
      this.prefs.previewBg = this.previewBg;
      this.prefs.previewColor = this.previewColor;
      if (typeof StudioPrefsStore !== 'undefined') {
        StudioPrefsStore.save('quoratoys_minimal_prefs_v1', this.prefs);
        return;
      }
      try { localStorage.setItem('quoratoys_minimal_prefs_v1', JSON.stringify(this.prefs)); } catch (e) {}
    }
  _ensureFontLoaded(fontFamily) {
    if (!fontFamily) return;
    const ensure = (key, param) => {
      if (this._loadedFonts.has(key)) return;
      this._loadedFonts.add(key);
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${param}&display=swap`;
      document.head.appendChild(link);
    };
    if (fontFamily.includes('Architects Daughter')) ensure('Architects Daughter', 'Architects+Daughter');
    if (fontFamily.includes('Plus Jakarta Sans')) ensure('Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@600;700;800');
  }

  _syncSvgFilters() {
        if (!this.svgDefs) return;
        const z = this.zoom || 1.0;
        const dev = Math.max(1.2, 4.4 / z).toFixed(2);
        const vpW = (this.viewport?.clientWidth || 1200) / z;
        const vpH = (this.viewport?.clientHeight || 800) / z;
        const vx = Math.floor((-this.panX) / z - 800);
        const vy = Math.floor((-this.panY) / z - 600);
        const vw = Math.ceil(vpW + 1600);
        const vh = Math.ceil(vpH + 1200);
        const region = `filterUnits="userSpaceOnUse" x="${vx}" y="${vy}" width="${vw}" height="${vh}"`;
        this.svgDefs.innerHTML = `
          <filter id="qms-neon-glow" ${region}><feGaussianBlur in="SourceGraphic" stdDeviation="${dev}" /></filter>
          <filter id="qms-text-glow" ${region}>
            <feGaussianBlur in="SourceGraphic" stdDeviation="${Math.max(0.6, 1.5 / z).toFixed(2)}" result="tight" />
            <feGaussianBlur in="SourceGraphic" stdDeviation="${Math.max(1.2, 4.2 / z).toFixed(2)}" result="wide" />
            <feMerge result="merged"><feMergeNode in="wide" /><feMergeNode in="tight" /></feMerge>
          </filter>`;
      }
  _setPreviewBg(mode, persist = true) {
    this.previewBg = mode === 'color' ? 'color' : 'alpha';
    this.alphaMainBtn?.classList.toggle('active', this.previewBg === 'alpha');
    this.alphaCaretBtn?.classList.toggle('active', this.previewBg === 'alpha');
    this.colorMainBtn?.classList.toggle('active', this.previewBg === 'color');
    if (this.previewBg === 'alpha' && this.prefs.alphaAnimEnabled && (this.prefs.alphaPulseSize || this.prefs.alphaOrbit)) this._startAlphaAnimLoop();
    else this._stopAlphaAnimLoop();
    this._updateBackdropRender();
    if (persist) this._saveStudioPrefs();
  }

  _updateBackdropRender() {
    if (!this.viewport) return;
    const edgeView = this.prefs?.edgeViewMode || 'none';
    if (['black', 'white', 'pink', 'matte'].includes(edgeView)) {
      this.viewport.style.backgroundImage = 'none'; this.viewport.style.backgroundSize = ''; this.viewport.style.backgroundPosition = '';
      this.viewport.style.backgroundColor = edgeView === 'white' ? '#ffffff' : (edgeView === 'pink' ? '#ff1493' : '#000000');
      return;
    }
    if (edgeView === 'checker') {
      this.viewport.style.backgroundColor = '#1e293b';
      this.viewport.style.backgroundImage = 'conic-gradient(#cbd5e1 90deg, #1e293b 90deg 180deg, #cbd5e1 180deg 270deg, #1e293b 270deg)';
      this.viewport.style.backgroundSize = '24px 24px'; this.viewport.style.backgroundPosition = '0 0';
      return;
    }
    if (this.previewBg === 'color') {
      this.viewport.style.backgroundImage = 'none'; this.viewport.style.backgroundSize = ''; this.viewport.style.backgroundPosition = '';
      this.viewport.style.backgroundColor = this.previewColor || 'rgb(15, 23, 42)';
      return;
    }
    const p = this.prefs, mid = (Math.max(0, Math.min(100, p.alphaBrightness)) / 100) * 255, halfSpan = (Math.max(0, Math.min(100, p.alphaContrast)) / 100) * 127.5;
    const light = Math.round(Math.max(0, Math.min(255, mid + halfSpan))), dark = Math.round(Math.max(0, Math.min(255, mid - halfSpan)));
    const cLight = `rgb(${light},${light},${light})`, cDark = `rgb(${dark},${dark},${dark})`;
    let sq = Math.max(6, Math.min(120, p.alphaGridSize || 24)), ox = 0, oy = 0;
    if (p.alphaAnimEnabled) {
      if (p.alphaPulseSize && p.alphaPulseAmount > 0) sq = Math.max(4, sq * (1 + Math.sin(this._animPhase) * Math.min(0.65, p.alphaPulseAmount / 100)));
      if (p.alphaOrbit && p.alphaOrbitRadius > 0) { ox = Math.cos(this._animPhase * 0.85) * p.alphaOrbitRadius; oy = Math.sin(this._animPhase * 0.85) * p.alphaOrbitRadius; }
    }
    const tile = sq * 2;
    this.viewport.style.backgroundColor = cDark;
    this.viewport.style.backgroundImage = `conic-gradient(${cLight} 90deg, ${cDark} 90deg 180deg, ${cLight} 180deg 270deg, ${cDark} 270deg)`;
    this.viewport.style.backgroundSize = `${tile.toFixed(2)}px ${tile.toFixed(2)}px`;
    this.viewport.style.backgroundPosition = `${((this.viewport.clientWidth || 800) / 2 + ox).toFixed(2)}px ${((this.viewport.clientHeight || 600) / 2 + oy).toFixed(2)}px`;
  }

  _startAlphaAnimLoop() {
    if (this._animRafId) return;
    this._animLastTs = performance.now();
    const tick = (now) => {
      if (!this.rootEl?.isConnected || this.previewBg !== 'alpha' || !this.prefs.alphaAnimEnabled || (!this.prefs.alphaPulseSize && !this.prefs.alphaOrbit)) { this._animRafId = null; return; }
      const dt = Math.min(0.1, (now - (this._animLastTs || now)) / 1000);
      this._animLastTs = now;
      this._animPhase += dt * Math.max(0.05, Math.min(5.0, this.prefs.alphaAnimSpeed || 1.0)) * 1.4;
      this._updateBackdropRender();
      this._animRafId = requestAnimationFrame(tick);
    };
    this._animRafId = requestAnimationFrame(tick);
  }

  _stopAlphaAnimLoop() { if (this._animRafId) { cancelAnimationFrame(this._animRafId); this._animRafId = null; } this._animLastTs = null; }

  _openBackdropColorPicker(anchorBtn) {
    if (typeof ColorPicker === 'undefined') return;
    if (!this._colorPicker) this._colorPicker = new ColorPicker();
    this._colorPicker.openSmartPicker(anchorBtn, this.previewColor || 'rgb(15, 23, 42)', (newCol) => {
      this.previewColor = newCol;
      if (this.colorSwatchDot) this.colorSwatchDot.style.background = newCol;
      if (this.previewBg === 'color') this._updateBackdropRender();
      this._saveStudioPrefs();
    });
  }

  _openAlphaSettingsPopover(anchorBtn) {
    if (this._activePopover?.classList.contains('qms-alpha-popover')) { this._closePopover(); return; }
    this._closePopover();
    const p = this.prefs, pop = makeElement('div', { className: 'qms-popover qms-alpha-popover', onmousedown: (e) => e.stopPropagation() });
    const syncAnim = () => { if (this.previewBg === 'alpha' && p.alphaAnimEnabled && (p.alphaPulseSize || p.alphaOrbit)) this._startAlphaAnimLoop(); else this._stopAlphaAnimLoop(); this._updateBackdropRender(); this._saveStudioPrefs(); };
    const mkS = (l, min, max, st, g, sv, f) => {
      const valEl = makeElement('span', { className: 'qms-tol-val' }, f(g())), input = makeElement('input', { type: 'range', min: String(min), max: String(max), step: String(st), value: String(g()), style: { flex: '1', accentColor: '#00f2fe', cursor: 'pointer' }, oninput: (e) => { const v = parseFloat(e.target.value); sv(v); valEl.textContent = f(v); syncAnim(); } });
      return { row: makeElement('div', { className: 'qms-tol-row' }, [makeElement('span', { className: 'qms-alpha-lbl' }, l), input, valEl]), sync: () => { input.value = String(g()); valEl.textContent = f(g()); } };
    };
    const mkT = (l, g, sv) => { const cb = makeElement('input', { type: 'checkbox', checked: !!g(), style: { accentColor: '#00e676', cursor: 'pointer' }, onchange: (e) => { sv(e.target.checked); syncAnim(); } }); return { el: makeElement('label', { className: 'qms-alpha-chk' }, [cb, makeElement('span', {}, l)]), sync: () => { cb.checked = !!g(); } }; };

    const sSize = mkS('Grid Size', 8, 80, 1, () => p.alphaGridSize, (v) => { p.alphaGridSize = v; }, (v) => `${Math.round(v)}px`);
    const sBright = mkS('Brightness', 0, 100, 1, () => p.alphaBrightness, (v) => { p.alphaBrightness = v; }, (v) => `${Math.round(v)}%`);
    const sContrast = mkS('Contrast', 0, 100, 1, () => p.alphaContrast, (v) => { p.alphaContrast = v; }, (v) => `${Math.round(v)}%`);
    const tAnim = mkT('Animate Grid', () => p.alphaAnimEnabled, (v) => { p.alphaAnimEnabled = v; });
    const sSpeed = mkS('Speed', 0.1, 3.0, 0.1, () => p.alphaAnimSpeed, (v) => { p.alphaAnimSpeed = v; }, (v) => `${v.toFixed(1)}x`);
    const tPulse = mkT('Pulse Size', () => p.alphaPulseSize, (v) => { p.alphaPulseSize = v; });
    const sPulseAmt = mkS('Pulse Depth', 0, 50, 1, () => p.alphaPulseAmount, (v) => { p.alphaPulseAmount = v; }, (v) => `±${Math.round(v)}%`);
    const tOrbit = mkT('Circle Orbit', () => p.alphaOrbit, (v) => { p.alphaOrbit = v; });
    const sOrbitR = mkS('Orbit Radius', 0, 48, 1, () => p.alphaOrbitRadius, (v) => { p.alphaOrbitRadius = v; }, (v) => `${Math.round(v)}px`);

    pop.append(
      makeElement('div', { className: 'qms-hue-hdr-row' }, [makeElement('span', { className: 'qms-pop-title' }, '🏁 Alpha Grid'), makeElement('div', { style: { display: 'flex', gap: '4px' } }, [
        makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px', color: '#ffd700' }, onclick: () => { Object.assign(p, { alphaGridSize: 24, alphaBrightness: 14, alphaContrast: 10, alphaAnimEnabled: false, alphaAnimSpeed: 1.0, alphaPulseSize: true, alphaPulseAmount: 22, alphaOrbit: true, alphaOrbitRadius: 16 }); [sSize, sBright, sContrast, tAnim, sSpeed, tPulse, sPulseAmt, tOrbit, sOrbitR].forEach(c => c.sync()); syncAnim(); } }, '↺ Reset'),
        makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' }, onclick: () => this._closePopover() }, '✕')
      ])]),
      sSize.row, sBright.row, sContrast.row, makeElement('div', { className: 'qms-alpha-divider' }, [tAnim.el]), sSpeed.row, makeElement('div', { className: 'qms-alpha-pair' }, [tPulse.el, tOrbit.el]), sPulseAmt.row, sOrbitR.row
    );
    this._positionAndBindPopover(pop, anchorBtn, ''); pop.style.top = '10px';
  }

  _setTool(toolId) {
    if (!['select', 'draw', 'text'].includes(toolId)) return;
    this._closePopover?.();
    this.activeTool = toolId;
    Object.entries(this.toolBtns || {}).forEach(([k, btn]) => btn.classList.toggle('active', k === toolId));
    if (toolId !== 'select') { this.selectedId = null; this.selectedAnnId = null; }
    if (this.viewport) this.viewport.style.cursor = toolId === 'draw' ? 'crosshair' : (toolId === 'text' ? 'text' : '');
    this._renderAll();
  }

  _clonePlateForSnapshot(p, frozenImg = null, frozenMaskCanvas = null) {
      const copy = { ...p, _alphaCache: null, _liveMediaEl: null, _liveMaskEl: null, _stereogramChainCtx: null };
      if (frozenImg) {
        copy.img = frozenImg;
        copy._lastHueOutputCanvas = null;
        copy._hueBaseImg = null;
        copy._hueBaseData = null;
      }
      if (p.hueInfo) copy.hueInfo = { ...p.hueInfo };
      if (p.recolorInfo) copy.recolorInfo = { ...p.recolorInfo };
      if (p.removeInfo) copy.removeInfo = { ...p.removeInfo, seedRgb: p.removeInfo.seedRgb?.slice() || null, seedPt: p.removeInfo.seedPt?.slice() || null };
      if (p.mattingInfo) copy.mattingInfo = { b1: p.mattingInfo.b1?.slice() || null, b2: p.mattingInfo.b2?.slice() || null };
      if (p.stereogramInfo) copy.stereogramInfo = { ...p.stereogramInfo, palette: Array.isArray(p.stereogramInfo.palette) ? p.stereogramInfo.palette.map(c => c.slice()) : [] };
      if (p.garbageMask) copy.garbageMask = { ...p.garbageMask, canvas: frozenMaskCanvas || p.garbageMask.canvas };
      if (Array.isArray(p.slices)) copy.slices = p.slices.map(sl => ({ ...sl }));
      return copy;
    }
  _captureSnapshot(label = 'Edit', overrides = null) {
    this.layersExport.syncZOrder();
    const targetId = overrides?.plateId || null;
    return {
      label, selectedId: this.selectedId, selectedAnnId: this.selectedAnnId, activeKnotIdx: this.activeKnotIdx,
      exportRect: this.exportRect ? { ...this.exportRect } : null,
      zOrder: this.zOrder.map(z => ({ ...z })),
      plates: this.plates.map(p => p.id === targetId ? this._clonePlateForSnapshot(p, overrides.frozenImg || null, overrides.frozenMaskCanvas || null) : this._clonePlateForSnapshot(p)),
      annotations: (this.annotations || []).map(a => this.vector.cloneAnnotation(a))
    };
  }

  _commitSnapshot(snap) {
      if (!snap) return;
      this.history.push(snap);
      if (this.history.length > this._maxHistory) this.history.shift();
      this.redoHistory = [];
      this._syncHistoryButtons();
      this.sessionStore?.scheduleSave();
    }
  _pushHistory(label = 'Edit', overrides = null) { this._commitSnapshot(this._captureSnapshot(label, overrides)); }

  _applySnapshot(snap) {
      if (!snap) return;
      this.plates = snap.plates.map(p => this._clonePlateForSnapshot(p));
      this.annotations = (snap.annotations || []).map(a => this.vector.cloneAnnotation(a));
      this.zOrder = (snap.zOrder || []).map(z => ({ ...z }));
      this.layersExport.syncZOrder();
      this.exportRect = snap.exportRect ? { ...snap.exportRect } : null;
      this.selectedId = snap.selectedId ?? null; this.selectedAnnId = snap.selectedAnnId ?? null; this.activeKnotIdx = snap.activeKnotIdx || 0;
      this.sessionStore?.scheduleSave();
    }
  _syncHistoryButtons() {
    if (this.undoBtn) { const topU = this.history[this.history.length - 1]; this.undoBtn.disabled = !topU; this.undoBtn.title = topU ? `Undo ${topU.label} [Ctrl+Z]` : 'Nothing to undo [Ctrl+Z]'; }
    if (this.redoBtn) { const topR = this.redoHistory[this.redoHistory.length - 1]; this.redoBtn.disabled = !topR; this.redoBtn.title = topR ? `Redo ${topR.label} [Ctrl+Shift+Z]` : 'Nothing to redo [Ctrl+Shift+Z]'; }
  }

  undo() {
    if (this.history.length === 0) return false;
    const prev = this.history.pop(); this.redoHistory.push(this._captureSnapshot(prev.label));
    this._applySnapshot(prev); this._syncHistoryButtons(); this._closePopover(); this._renderAll(); this.showToast(`↺ Undid ${prev.label}`);
    return true;
  }

  redo() {
    if (this.redoHistory.length === 0) return false;
    const next = this.redoHistory.pop(); this.history.push(this._captureSnapshot(next.label));
    this._applySnapshot(next); this._syncHistoryButtons(); this._closePopover(); this._renderAll(); this.showToast(`↻ Redid ${next.label}`);
    return true;
  }

  getSelectedPlate() { return this.selectedId ? (this.plates.find(p => p.id === this.selectedId) || null) : null; }
  _getSelectedAnnotation() { return this.selectedAnnId ? (this.annotations.find(a => a.id === this.selectedAnnId) || null) : null; }
  selectPlate(plate) { const nextId = plate ? plate.id : null; if (this.selectedId === nextId) return; this.selectedId = nextId; this._closePopover(); this._renderAll(); }

  _computeSmartDisplaySize(natW, natH) {
    const vpW = this.viewport?.clientWidth || 1000, vpH = this.viewport?.clientHeight || 680;
    const maxW = Math.max(320, Math.round((vpW - 64) * 0.72)), maxH = Math.max(240, Math.round((vpH - 96) * 0.72));
    if (natW <= maxW && natH <= maxH) return { dispW: natW, dispH: natH };
    const ratio = Math.min(maxW / natW, maxH / natH);
    return { dispW: Math.round(natW * ratio), dispH: Math.round(natH * ratio) };
  }

  _findNonOverlappingOrigin(dispW, dispH, preferredCenter = null) {
    const vpW = this.viewport?.clientWidth || 1000, vpH = this.viewport?.clientHeight || 680, z = this.zoom || 1.0;
    const viewLeft = (-this.panX) / z + 24 / z, viewTop = (-this.panY) / z + 58 / z, viewRight = (vpW - this.panX) / z - 24 / z, viewBottom = (vpH - this.panY) / z - 24 / z;
    const clampPt = (x, y) => ({ x: Math.round(Math.max(viewLeft, Math.min(Math.max(viewLeft, viewRight - dispW), x))), y: Math.round(Math.max(viewTop, Math.min(Math.max(viewTop, viewBottom - dispH), y))) });
    const vcx = (viewLeft + viewRight) / 2, vcy = (viewTop + viewBottom) / 2;
    if (this.plates.length === 0 || preferredCenter) return clampPt((preferredCenter ? preferredCenter.x : vcx) - dispW / 2, (preferredCenter ? preferredCenter.y : vcy) - dispH / 2);

    const gap = 24 / z, last = this.plates[this.plates.length - 1];
    const candidates = [{ x: last.x + 38 / z, y: last.y + 38 / z }, { x: viewLeft, y: viewTop }, { x: vcx - dispW / 2, y: vcy - dispH / 2 }];
    this.plates.forEach(p => { candidates.push({ x: p.x + p.width + gap, y: p.y }, { x: p.x - dispW - gap, y: p.y }, { x: p.x, y: p.y + p.height + gap }); });
    let best = clampPt(last.x + 38 / z, last.y + 38 / z), bestScore = Infinity;
    candidates.forEach(raw => {
      const pt = clampPt(raw.x, raw.y); let overlap = 0;
      this.plates.forEach(p => { overlap += Math.max(0, Math.min(pt.x + dispW, p.x + p.width) - Math.max(pt.x, p.x)) * Math.max(0, Math.min(pt.y + dispH, p.y + p.height) - Math.max(pt.y, p.y)); });
      const exactDup = this.plates.some(p => Math.abs(p.x - pt.x) < 8 && Math.abs(p.y - pt.y) < 8) ? 500000 : 0;
      const score = overlap * 10 + exactDup + Math.hypot((pt.x + dispW / 2) - vcx, (pt.y + dispH / 2) - vcy) * 0.25;
      if (score < bestScore) { bestScore = score; best = pt; }
    });
    return best;
  }

  addImagePlate(img, worldX = null, worldY = null) {
    if (!img) return null;
    this._pushHistory('Add Image');
    const natW = img.naturalWidth || img.width || 400, natH = img.naturalHeight || img.height || 300;
    const { dispW, dispH } = this._computeSmartDisplaySize(natW, natH);
    const pt = this._findNonOverlappingOrigin(dispW, dispH, (worldX !== null && worldY !== null) ? { x: worldX, y: worldY } : null);
    const plate = { id: 'plate_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), img, originalImg: img, x: Math.round(pt.x), y: Math.round(pt.y), width: dispW, height: dispH, aspect: dispW / Math.max(1, dispH), hasAlpha: false, showMask: false, garbageMask: null, mattingInfo: null };
    this.plates.push(plate); this.layersExport.syncZOrder();
    const annById = new Map((this.annotations || []).map(a => [a.id, a]));
    const firstInkIdx = this.zOrder.findIndex(e => e.kind === 'ann' && !annById.get(e.id)?._tucked);
    const entry = { kind: 'plate', id: plate.id };
    if (firstInkIdx === -1) this.zOrder.push(entry); else this.zOrder.splice(firstInkIdx, 0, entry);
    this.selectedId = plate.id; this.selectedAnnId = null; this._renderAll();
    this.showToast(`Added image (${natW}×${natH}px)`);
    return plate;
  }

  _clonePlate(plate) {
    if (!plate) return null;
    this._pushHistory('Clone Image'); this._closePopover();
    let clonedMask = null;
    if (plate.garbageMask?.canvas) {
      const mc = document.createElement('canvas'); mc.width = plate.garbageMask.w; mc.height = plate.garbageMask.h;
      mc.getContext('2d').drawImage(plate.garbageMask.canvas, 0, 0); clonedMask = { ...plate.garbageMask, canvas: mc };
    }
    const clone = { ...plate, id: 'plate_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6), x: plate.x + 28, y: plate.y + 28, garbageMask: clonedMask, hueInfo: plate.hueInfo ? { ...plate.hueInfo } : null, mattingInfo: plate.mattingInfo ? { ...plate.mattingInfo } : null, _liveMediaEl: null, _liveMaskEl: null };
    this.plates.push(clone); this.zOrder.push({ kind: 'plate', id: clone.id });
    this.selectedId = clone.id; this.selectedAnnId = null; this._renderAll(); this.showToast('⧉ Cloned image plate');
    return clone;
  }

  _deleteSelectedPlate() {
    const plate = this.getSelectedPlate(); if (!plate) return;
    this._pushHistory('Delete Image');
    this.plates = this.plates.filter(p => p.id !== plate.id); this.zOrder = this.zOrder.filter(z => z.id !== plate.id);
    this.selectedId = this.plates.length > 0 ? this.plates[this.plates.length - 1].id : null;
    this._closePopover(); this._renderAll(); this.showToast('🗑️ Removed image');
  }

  _revertPlate(plate) {
    if (!plate) return;
    this._closePopover(); this._pushHistory('Revert to Original');
    const origSource = plate.initialOriginalImg || plate.originalImg || plate.img;
    if (plate.initialDisplaySize) { plate.width = plate.initialDisplaySize.width; plate.height = plate.initialDisplaySize.height; plate.aspect = plate.width / Math.max(1, plate.height); }
    plate.originalImg = origSource; plate.img = origSource; delete plate.initialOriginalImg; delete plate.initialDisplaySize;
    Object.assign(plate, { isCropped: false, hasAlpha: false, mattingInfo: null, hueInfo: null, removeInfo: null, recolorInfo: null, stereogramInfo: null, backdropFill: null, garbageMask: null, showMask: false, _hueBaseImg: null, _hueBaseData: null, _lastHueOutputCanvas: null, _stereogramDepthData: null, _stereogramChainCtx: null, _maskImg: null, _maskData: null, _maskPreviewCanvas: null, _brushOrigCanvas: null, _alphaCache: null });
    this._renderAll(); this.showToast('↺ Restored original image');
  }

  _setPlateBackdropFill(plate, hexOrNull, recordHistory = true) {
    if (!plate) return;
    if (recordHistory) this._pushHistory(hexOrNull ? 'Set Image Backdrop' : 'Clear Image Backdrop');
    plate.backdropFill = hexOrNull;
    if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas && plate.hueInfo) {
      this.matting.applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill, false);
    } else this._renderAll();
  }

  _startPlateCrop(plate) {
    if (!plate || !plate.img || !this.zoomScaffold) return;
    this._closePopover(); if (this._activePlateCropCleanup) this._activePlateCropCleanup();
    const inv = 1 / (this.zoom || 1.0);
    const overlay = makeElement('div', { className: 'qms-crop-overlay', style: { position: 'absolute', left: `${plate.x}px`, top: `${plate.y}px`, width: `${plate.width}px`, height: `${plate.height}px`, border: `${2 * inv}px dashed #00f2fe`, boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)', zIndex: '9500', cursor: 'crosshair', boxSizing: 'border-box' } }, [
      makeElement('div', { style: { position: 'absolute', top: `${-30 * inv}px`, left: '0', background: 'rgba(11, 17, 32, 0.96)', border: '1px solid #00f2fe', borderRadius: '12px', padding: '3px 10px', color: '#00f2fe', fontSize: '11px', fontWeight: '700', whiteSpace: 'nowrap', transformOrigin: '0 100%', transform: `scale(${inv.toFixed(3)})` } }, '✂️ Drag inside image to crop • Esc to cancel')
    ]);
    let sx = 0, sy = 0, drawing = false, box = null;
    const toLocal = (ev) => { const r = overlay.getBoundingClientRect(); return [Math.max(0, Math.min(plate.width, (ev.clientX - r.left) / this.zoom)), Math.max(0, Math.min(plate.height, (ev.clientY - r.top) / this.zoom))]; };
    const cleanup = () => { overlay.remove(); window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); this._activePlateCropCleanup = null; };
    this._activePlateCropCleanup = cleanup;
    overlay.addEventListener('mousedown', (e) => { e.stopPropagation(); [sx, sy] = toLocal(e); drawing = true; box = makeElement('div', { style: { position: 'absolute', left: `${sx}px`, top: `${sy}px`, width: '0', height: '0', border: `${2 * inv}px solid #00e676`, background: 'rgba(0, 230, 118, 0.2)', pointerEvents: 'none' } }); overlay.appendChild(box); });
    const onMove = (ev) => { if (!drawing || !box) return; const [cx, cy] = toLocal(ev); box.style.left = `${Math.min(sx, cx)}px`; box.style.top = `${Math.min(sy, cy)}px`; box.style.width = `${Math.abs(cx - sx)}px`; box.style.height = `${Math.abs(cy - sy)}px`; };
    const onUp = (ev) => {
      if (!drawing) return; drawing = false; const [ex, ey] = toLocal(ev), cw = Math.abs(ex - sx), ch = Math.abs(ey - sy), cx = Math.min(sx, ex), cy = Math.min(sy, ey);
      cleanup(); if (cw < 12 || ch < 12) return;
      const natW = plate.img.naturalWidth || plate.img.width || plate.width, natH = plate.img.naturalHeight || plate.img.height || plate.height;
      const outW = Math.max(1, Math.round(cw * (natW / plate.width))), outH = Math.max(1, Math.round(ch * (natH / plate.height)));
      const cropCanvas = (src) => { const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height, c = document.createElement('canvas'); c.width = outW; c.height = outH; c.getContext('2d').drawImage(src, Math.round(cx * (sw / plate.width)), Math.round(cy * (sh / plate.height)), Math.max(1, Math.round(cw * (sw / plate.width))), Math.max(1, Math.round(ch * (sh / plate.height))), 0, 0, outW, outH); return c; };
      this._pushHistory('Crop Image');
      if (!plate.initialOriginalImg) { plate.initialOriginalImg = plate.originalImg || plate.img; plate.initialDisplaySize = { width: plate.width, height: plate.height }; }
      plate.img = cropCanvas(plate.img); plate.originalImg = cropCanvas(plate.originalImg || plate.img);
      if (plate.garbageMask?.canvas) plate.garbageMask = { ...plate.garbageMask, canvas: cropCanvas(plate.garbageMask.canvas), w: outW, h: outH };
      Object.assign(plate, { isCropped: true, _hueBaseImg: null, _hueBaseData: null, _lastHueOutputCanvas: null, _brushOrigCanvas: null, _alphaCache: null, x: Math.round(plate.x + cx), y: Math.round(plate.y + cy), width: Math.round(cw), height: Math.round(ch), aspect: Math.round(cw) / Math.max(1, Math.round(ch)) });
      this._renderAll(); this.showToast(`✂️ Cropped image (${outW}×${outH}px)`);
    };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
    this.zoomScaffold.appendChild(overlay);
  }

  _classifyPlateRole(plate) { return (!plate || plate.roleOverride !== 'paper') ? 'object' : 'paper'; }

  _togglePlateRole(plate) {
    if (!plate) return;
    this._pushHistory('Toggle Image Role');
    const next = this._classifyPlateRole(plate) === 'paper' ? 'object' : 'paper';
    plate.roleOverride = next; this._renderAll();
    this.showToast(next === 'paper' ? '📄 Role: Paper (drag draws, Alt drags)' : '🧩 Role: Object (drag slides, Alt/D draws)');
  }

  _renderAll() {
            this.layersExport.syncZOrder();
            this._syncSvgFilters();
            this.stageLayer.innerHTML = ''; this.controlsLayer.innerHTML = '';
            this.emptyStateEl.style.display = (this.plates.length > 0 || (this.annotations && this.annotations.length > 0)) ? 'none' : 'flex';
            const inv = 1 / (this.zoom || 1.0), useShadow = Boolean(this.prefs?.showPlateShadow);
            const plateById = new Map(this.plates.map(p => [p.id, p])), annById = new Map((this.annotations || []).map(a => [a.id, a]));
            const dimmedIds = this.layersExport.getXrayDimmedPlateIds(), isMatteView = (this.prefs?.edgeViewMode === 'matte');
            let curBandAnns = [], curBandStartIdx = 0;

            const flushAnnBand = () => { if (curBandAnns.length) { this.stageLayer.appendChild(this.vector.createVectorBandSvg(curBandAnns, (curBandStartIdx + 1) * 10, this.activeTool === 'select')); curBandAnns = []; } };
            this.zOrder.forEach((entry, zIdx) => {
              if (entry.kind === 'ann') { const ann = annById.get(entry.id); if (ann && !ann._hidden) { if (!curBandAnns.length) curBandStartIdx = zIdx; curBandAnns.push(ann); } return; }
              flushAnnBand();
              const plate = plateById.get(entry.id); if (!plate || plate._hidden) return;
              const isSelected = plate.id === this.selectedId;
              const maskCanvasToShow = (plate.showMask && plate.garbageMask?.canvas) ? plate.garbageMask.canvas : (this._maskOverlayPlateId === plate.id ? plate._maskPreviewCanvas : null);
              const box = makeElement('div', {
                className: `qms-plate ${isSelected ? 'selected' : ''} ${useShadow ? 'with-shadow' : ''} ${dimmedIds.has(plate.id) ? 'xray-dimmed' : ''}`,
                'data-plate-id': plate.id,
                style: { left: `${plate.x}px`, top: `${plate.y}px`, width: `${plate.width}px`, height: `${plate.height}px`, zIndex: String((zIdx + 1) * 10), backgroundColor: (plate.backdropFill && !plate._lastHueOutputCanvas && !isMatteView) ? plate.backdropFill : 'transparent', pointerEvents: 'none', outline: 'none' }
              });
              const mediaEl = this._makeMediaElement((isSelected && isMatteView) ? (this.matting.makeAlphaMatteCanvas(plate.img) || plate.img) : plate.img);
              mediaEl.className = 'qms-plate-media'; plate._liveMediaEl = mediaEl; box.appendChild(mediaEl);
              if (maskCanvasToShow) { const maskEl = this._makeMediaElement(maskCanvasToShow); maskEl.className = 'qms-plate-mask-overlay'; plate._liveMaskEl = maskEl; box.appendChild(maskEl); } else plate._liveMaskEl = null;
              this.stageLayer.appendChild(box);
            });
            flushAnnBand();

            const selPlate = this.getSelectedPlate();
            if (selPlate && !selPlate._hidden) {
              const isPicking = this._pickPlateId === selPlate.id, isBrushing = this._brushPlateId === selPlate.id;
              const selZIdx = this.zOrder.findIndex(z => z.kind === 'plate' && z.id === selPlate.id);
              const isBuried = selZIdx !== -1 && this.zOrder.slice(selZIdx + 1).some(z => z.kind === 'plate');
              const outlineCol = isBrushing ? '#f59e0b' : (isPicking ? '#ffd700' : '#00f2fe');
              this.controlsLayer.appendChild(makeElement('svg:rect', {
                className: 'qms-sel-plate-outline',
                x: selPlate.x, y: selPlate.y, width: selPlate.width, height: selPlate.height,
                fill: 'none', stroke: outlineCol, 'stroke-width': String(2 * inv),
                'stroke-dasharray': isBuried ? `${6 * inv},${4 * inv}` : 'none',
                style: { pointerEvents: 'none' }
              }));

              if (!isBrushing && !isPicking && this.activeTool === 'select' && !(this.pageSlicer?.activePlateId === selPlate.id && this.pageSlicer?.isDrawSliceMode)) {
                const gSize = Math.max(8, 11 * inv), half = gSize / 2;
                [
                  { id: 'nw', x: selPlate.x, y: selPlate.y, cursor: 'nwse-resize' },
                  { id: 'ne', x: selPlate.x + selPlate.width, y: selPlate.y, cursor: 'nesw-resize' },
                  { id: 'se', x: selPlate.x + selPlate.width, y: selPlate.y + selPlate.height, cursor: 'nwse-resize' },
                  { id: 'sw', x: selPlate.x, y: selPlate.y + selPlate.height, cursor: 'nesw-resize' }
                ].forEach(c => {
                  const hit = makeElement('svg:rect', {
                    className: 'qms-sel-plate-grip-hit qms-grip',
                    'data-corner': c.id,
                    x: c.x - 10 * inv, y: c.y - 10 * inv, width: 20 * inv, height: 20 * inv,
                    fill: 'transparent', stroke: 'none',
                    style: { cursor: c.cursor, pointerEvents: 'all' },
                    title: 'Drag to resize (hold Shift for free aspect)'
                  });
                  const grip = makeElement('svg:rect', {
                    className: 'qms-sel-plate-grip',
                    'data-corner': c.id,
                    x: c.x - half, y: c.y - half, width: gSize, height: gSize, rx: String(2 * inv),
                    fill: '#00f2fe', stroke: '#070a13', 'stroke-width': String(1.6 * inv),
                    style: { pointerEvents: 'none' }
                  });
                  hit.addEventListener('pointerdown', (e) => { e.stopPropagation(); this._closePopover(); this._startResizePlate(selPlate, c.id, e); });
                  this.controlsLayer.append(hit, grip);
                });
              }
            }

            const selAnn = this._getSelectedAnnotation();
            if (selAnn && !selAnn._hidden && selAnn.type === 'curve') this.vector.renderCurveControls(selAnn, inv);
            this._renderFloatingHeader();
            this.layersExport.renderExportCropOverlay();
            this.pageSlicer?.renderOverlay();
            this.atlasLab?.renderOverlay();
            this.matting.renderPickGuidanceHud();
            this._renderContextualDrawBar();
            this.layersExport.refreshLayersPanel();
          }
  _makeMediaElement(imgOrCanvas) {
    if (imgOrCanvas instanceof HTMLCanvasElement) { const c = document.createElement('canvas'); c.width = imgOrCanvas.width; c.height = imgOrCanvas.height; c.getContext('2d').drawImage(imgOrCanvas, 0, 0); c.draggable = false; return c; }
    const img = document.createElement('img'); img.src = imgOrCanvas.src; img.draggable = false; return img;
  }

  _renderFloatingHeader() {
      this.floatingHeaderHost.innerHTML = '';
      const plate = this.getSelectedPlate();
      if (!plate) {
        const selAnn = this._getSelectedAnnotation();
        if (selAnn?.type === 'curve' && !selAnn._isEditingText && (!selAnn.text || !selAnn.text.trim()) && this.activeTool !== 'text' && selAnn.beziers?.length) {
          const { anchorPt, exitVec } = this.vector.getCurveTextAnchorInfo(selAnn);
          const [ux, uy] = StudioGeometry.normalize(exitVec || [1, 0]);
          const isArmed = this._armedNoteCurveId === selAnn.id;
          const pill = makeElement('button', {
            className: `qms-ghost-note-pill ${isArmed ? 'is-armed' : 'is-muted'}`,
            title: 'Click or start typing to add text to this curve',
            onmousedown: (e) => e.stopPropagation(),
            onclick: (e) => {
              e.stopPropagation();
              this.vector.openInlineTextEditor(selAnn, anchorPt, null);
            }
          }, isArmed ? '✎ Type text…' : '+ Note');
          this.floatingHeaderHost.appendChild(pill);
          const vpW = this.viewport?.clientWidth || 800, vpH = this.viewport?.clientHeight || 500;
          const pw = pill.offsetWidth || 90, ph = pill.offsetHeight || 24;
          const rawX = anchorPt[0] * this.zoom + this.panX + ux * 16 - (ux < -0.25 ? pw : (Math.abs(ux) <= 0.25 ? pw / 2 : 0));
          const rawY = anchorPt[1] * this.zoom + this.panY + uy * 16 - ph / 2;
          pill.style.left = `${Math.round(Math.max(8, Math.min(vpW - pw - 8, rawX)))}px`;
          pill.style.top = `${Math.round(Math.max(8, Math.min(vpH - ph - 8, rawY)))}px`;
        }
        return;
      }

      const natW = plate.img.naturalWidth || plate.img.width || plate.width, natH = plate.img.naturalHeight || plate.img.height || plate.height;
      if (this._stereogramPlateId === plate.id && plate.stereogramInfo && plate.stereogramInfo.showDots !== false) {
        const cx = (plate.x + plate.width / 2) * this.zoom + this.panX, cy = (plate.y + 22) * this.zoom + this.panY;
        const halfSepPx = (plate.stereogramInfo.maxSep * (plate.width / Math.max(1, natW)) * this.zoom) / 2;
        [cx - halfSepPx, cx + halfSepPx].forEach((dx) => this.floatingHeaderHost.appendChild(makeElement('div', { style: { position: 'absolute', left: `${Math.round(dx - 7)}px`, top: `${Math.round(cy - 7)}px`, width: '14px', height: '14px', borderRadius: '50%', background: '#090d16', border: '2.5px solid rgba(255,255,255,0.94)', boxShadow: '0 2px 10px rgba(0,0,0,0.75)', pointerEvents: 'none' } })));
      }
      const role = this._classifyPlateRole(plate), isMod = Boolean(plate.hasAlpha || plate.backdropFill || plate.garbageMask || plate.stereogramInfo || plate.isCropped);
      const zIdx = this.zOrder.findIndex(z => z.kind === 'plate' && z.id === plate.id);
      const showOrder = this.zOrder.length > 1;
      const headerPill = makeElement('div', { className: 'qms-plate-header', onmousedown: (e) => e.stopPropagation() }, [
        makeElement('span', { className: 'qms-dim-badge', title: 'Native pixel resolution' }, `${natW}×${natH}`),
        makeElement('button', { className: 'qms-hdr-btn', style: { color: role === 'paper' ? '#ffd700' : '#00f2fe' }, title: 'Toggle Paper (drag draws) vs Object (drag slides)', onclick: (e) => { e.stopPropagation(); this._togglePlateRole(plate); } }, role === 'paper' ? '📄 Paper' : '🧩 Object'),
        showOrder ? makeElement('button', { className: 'qms-hdr-btn', disabled: zIdx <= 0, style: { padding: '2px 6px' }, title: 'Send image backward [Ctrl+[]', onclick: (e) => { e.stopPropagation(); this.layersExport.moveElementZ('plate', plate.id, -1); } }, '▼') : null,
        showOrder ? makeElement('span', { className: 'qms-dim-badge', style: { color: '#00e676', cursor: 'pointer' }, title: 'Open Layers Rail [Shift+L]', onclick: (e) => { e.stopPropagation(); this.layersExport.openLayersPopover(); } }, `L${zIdx + 1}/${this.zOrder.length}`) : null,
        showOrder ? makeElement('button', { className: 'qms-hdr-btn', disabled: zIdx >= this.zOrder.length - 1, style: { padding: '2px 6px' }, title: 'Bring image forward [Ctrl+]]', onclick: (e) => { e.stopPropagation(); this.layersExport.moveElementZ('plate', plate.id, 1); } }, '▲') : null,
        makeElement('button', { className: 'qms-hdr-btn', style: { color: '#00e676' }, title: 'Copy this image PNG to clipboard', onclick: (e) => { e.stopPropagation(); this.layersExport.copySinglePlateToClipboard(plate, e.currentTarget); } }, '📋 Copy'),
        isMod ? makeElement('button', { className: 'qms-hdr-btn', style: { color: '#ffd700' }, title: 'Revert to original image (undoable)', onclick: (e) => { e.stopPropagation(); this._revertPlate(plate); } }, '↺ Original') : null,
        makeElement('button', { className: 'qms-hdr-btn', style: { color: '#ff7b72', padding: '3px 7px' }, title: 'Delete image [Del]', onclick: (e) => { e.stopPropagation(); this._deleteSelectedPlate(); } }, '✕')
      ].filter(Boolean));
      this.floatingHeaderHost.appendChild(headerPill);
      this._positionFloatingHeader(plate, headerPill);
    }

  _positionFloatingHeader(plate, headerPill) {
      if (!plate || !headerPill || !this.viewport) return;
      const vpW = this.viewport.clientWidth || 800, vpH = this.viewport.clientHeight || 500, pillW = headerPill.offsetWidth || 260, pillH = headerPill.offsetHeight || 32, pad = 8;
      const rulerLift = (this.pageSlicer?.activePlateId === plate.id) ? 22 : 0;
      let top = plate.y * this.zoom + this.panY - pillH - 8 - rulerLift;
      if (top < pad) top = Math.max(pad, Math.min(vpH - pillH - pad, plate.y * this.zoom + this.panY + 8));
      else if (top > vpH - pillH - pad) top = vpH - pillH - pad;
      headerPill.style.left = `${Math.round(Math.max(pad, Math.min(vpW - pillW - pad, plate.x * this.zoom + this.panX)))}px`;
      headerPill.style.top = `${Math.round(top)}px`;
    }
  _closePopover() {
        StereogramEngine?.stopMagicEye?.(this);
        const hadMode = Boolean(this._huePickPlateId || this._removePlateId || this._recolorPlateId || this._brushPlateId || this._stereogramPlateId || this._pickMode || this._maskOverlayPlateId || this._isExportDialogOpen || this._exportPreviewRect);
        this._huePickPlateId = this._removePlateId = this._recolorPlateId = this._brushPlateId = this._stereogramPlateId = this._pickMode = this._pickPlateId = this._pickAnchorBtn = this._maskOverlayPlateId = null;
        this._isExportDialogOpen = false;
        this._exportPreviewRect = null;
        if (this.layersExport) this.layersExport._updateExportDialogStats = null;
        this.matting?.hideBrushReticle(); this.matting?.hideColorLoupe();
        if (this._activePopover) { this._activePopover.remove(); this._activePopover = null; }
        if (this._onPopOutside) { window.removeEventListener('pointerdown', this._onPopOutside); this._onPopOutside = null; }
        if (hadMode) this._renderAll();
      }
  _positionAndBindPopover(pop, anchorOrSelector, extraIgnoreSelector = '') {
        if (!pop || !this.viewport) return;
        pop.style.maxHeight = 'calc(100% - 20px)'; pop.style.overflowY = 'auto';
        this.viewport.appendChild(pop); this._activePopover = pop;
        const vpRect = this.viewport.getBoundingClientRect();
        let anchorEl = typeof anchorOrSelector === 'string' ? this.floatingHeaderHost?.querySelector(anchorOrSelector) : anchorOrSelector;
        if (anchorEl && !anchorEl.isConnected) anchorEl = this.floatingHeaderHost?.querySelector('.qms-plate-header') || null;
        const popW = pop.offsetWidth || 284, popH = pop.offsetHeight || 190, pad = 10;
        let left = Math.round((vpRect.width - popW) / 2), top = 14;
        if (anchorEl?.isConnected) {
          const aRect = anchorEl.getBoundingClientRect();
          if (aRect.width > 0 || aRect.height > 0) {
            left = aRect.left - vpRect.left;
            const below = aRect.bottom - vpRect.top + 8, above = aRect.top - vpRect.top - popH - 8;
            top = (below + popH <= vpRect.height - pad) ? below : (above >= pad ? above : below);
          }
        }
        pop.style.left = `${Math.round(Math.max(pad, Math.min(Math.max(pad, vpRect.width - popW - pad), left)))}px`;
        pop.style.top = `${Math.round(Math.max(pad, Math.min(Math.max(pad, vpRect.height - popH - pad), top)))}px`;

        const dragHeader = pop.firstElementChild; if (dragHeader) dragHeader.style.cursor = 'grab';
        pop.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.target.closest('button, input, select, label, a')) return;
          e.preventDefault(); e.stopPropagation();
          const sx = e.clientX, sy = e.clientY, ox = parseFloat(pop.style.left) || 0, oy = parseFloat(pop.style.top) || 0;
          if (dragHeader) dragHeader.style.cursor = 'grabbing';
          this.trackPointerDrag(e, {
            onMove: (ev) => {
              const curVp = this.viewport.getBoundingClientRect();
              pop.style.right = 'auto';
              pop.style.left = `${Math.round(Math.max(pad, Math.min(Math.max(pad, curVp.width - (pop.offsetWidth || popW) - pad), ox + ev.clientX - sx)))}px`;
              pop.style.top = `${Math.round(Math.max(pad, Math.min(Math.max(pad, curVp.height - (pop.offsetHeight || popH) - pad), oy + ev.clientY - sy)))}px`;
            },
            onUp: () => { if (dragHeader) dragHeader.style.cursor = 'grab'; }
          });
        });

        this._onPopOutside = (ev) => {
          if (!this._activePopover || this._activePopover.contains(ev.target)) return;
          if (anchorEl?.isConnected && (ev.target === anchorEl || anchorEl.contains(ev.target))) return;
          if (extraIgnoreSelector && ev.target.closest?.(extraIgnoreSelector)) return;
          if (this._activePopover.classList.contains('qms-export-pop') && this.viewport?.contains(ev.target)) return;
          const activePlateId = this._brushPlateId || this._huePickPlateId || this._pickPlateId;
          if (activePlateId && this.viewport?.contains(ev.target) && !ev.target.closest('.qms-plate-header, .qms-draw-bar, .qms-layers-dock')) {
            const ap = this.plates.find(p => p.id === activePlateId);
            if (ap && this._isInsidePlate(ap, this._vpToStage(ev))) return;
          }
          this._closePopover();
        };
        setTimeout(() => window.addEventListener('pointerdown', this._onPopOutside), 20);
      }

  _startMovePlate(plate, e, opts = {}) {
        const startX = e.clientX, startY = e.clientY, origX = plate.x, origY = plate.y;
        let moved = false, snap = null, keepForward = false;
        const myZIdx = this.zOrder.findIndex(z => z.kind === 'plate' && z.id === plate.id);
        const isBuried = myZIdx !== -1 && this.zOrder.slice(myZIdx + 1).some(z => z.kind === 'plate');
        const liveBox = this.stageLayer?.querySelector(`.qms-plate[data-plate-id="${plate.id}"]`), origZStyle = liveBox ? liveBox.style.zIndex : '';
        const onDragKey = (ev) => { if (ev.key?.toLowerCase() === 'f' && moved && isBuried) { ev.preventDefault(); keepForward = !keepForward; this.showToast(keepForward ? '📌 Will keep forward on drop' : '↩ Will return to original layer on drop'); } };

        this.trackPointerDrag(e, {
          onMove: (ev) => {
            const dx = Math.round((ev.clientX - startX) / this.zoom), dy = Math.round((ev.clientY - startY) / this.zoom);
            if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
              if (this._pickPlateId === plate.id) return;
              moved = true; this._isDraggingStageItem = true; this._clearHoverIndicator(); snap = this._captureSnapshot('Move Image');
              if (liveBox) { liveBox.classList.add('qms-plate-lifted'); if (isBuried) { liveBox.style.zIndex = '8500'; window.addEventListener('keydown', onDragKey); } }
            }
            if (!moved) return;
            plate.x = origX + dx; plate.y = origY + dy;
            if (!this._syncPlateBoxGeometry(plate)) this._renderAll();
          },
          onUp: (ev) => {
            window.removeEventListener('keydown', onDragKey);
            this._isDraggingStageItem = false;
            if (liveBox) { liveBox.classList.remove('qms-plate-lifted'); if (origZStyle) liveBox.style.zIndex = origZStyle; }
            if (moved && snap) {
              this._commitSnapshot(snap);
              if (keepForward && isBuried) this.layersExport.moveElementZ('plate', plate.id, 'front');
              else { this._renderAll(); if (isBuried) this.layersExport.showKeepForwardChip(plate); }
            } else if (!moved && this._pickPlateId === plate.id) {
              if (this._pickMode === 'remove') this.matting.handleRemovePickClick(plate, ev);
              else if (this._pickMode === 'recolor') this.matting.handleRecolorPickClick(plate, ev);
              else if (this._pickMode === 'mask') this.matting.handleMaskPickClick(plate, ev);
            } else if (!moved && opts.wasAlreadySelected && opts.cycleCandidates?.length > 1) {
              const nextIdx = (opts.cycleCandidates.findIndex(h => h.id === plate.id) + 1) % opts.cycleCandidates.length;
              this._selectHit(opts.cycleCandidates[nextIdx], `${nextIdx + 1} of ${opts.cycleCandidates.length} · `);
            }
          },
          onCancel: () => {
            window.removeEventListener('keydown', onDragKey);
            this._isDraggingStageItem = false;
            if (liveBox) { liveBox.classList.remove('qms-plate-lifted'); if (origZStyle) liveBox.style.zIndex = origZStyle; }
            if (moved) { plate.x = origX; plate.y = origY; this._renderAll(); }
          }
        });
      }

  _startResizePlate(plate, cornerId, e) {
      const startX = e.clientX, startY = e.clientY, sw = plate.width, sh = plate.height, px = plate.x, py = plate.y;
      const snap = this._captureSnapshot('Resize Image'); let resized = false;
      this.trackPointerDrag(e, {
        onMove: (ev) => {
          const dx = (ev.clientX - startX) / this.zoom, dy = (ev.clientY - startY) / this.zoom;
          if (!resized && Math.hypot(dx, dy) > 2) { resized = true; this._isDraggingStageItem = true; this._clearHoverIndicator(); }
          if (!resized) return;
          const nw = Math.max(40, Math.round(cornerId.includes('e') ? sw + dx : sw - dx));
          let nh; if (ev.shiftKey) { nh = Math.max(40, Math.round(cornerId.includes('s') ? sh + dy : sh - dy)); plate.aspect = nw / nh; } else nh = Math.max(30, Math.round(nw / (plate.aspect || (sw / sh))));
          plate.x = cornerId.includes('w') ? px + sw - nw : px; plate.y = cornerId.includes('n') ? py + sh - nh : py;
          plate.width = nw; plate.height = nh;
          if (!this._syncPlateBoxGeometry(plate)) this._renderAll();
        },
        onUp: () => { this._isDraggingStageItem = false; if (resized) { this._commitSnapshot(snap); this._renderAll(); } },
        onCancel: () => { this._isDraggingStageItem = false; if (resized) { plate.x = px; plate.y = py; plate.width = sw; plate.height = sh; this._renderAll(); } }
      });
    }
  _syncPlateBoxGeometry(plate) {
      if (!plate || !this.stageLayer) return false;
      const box = this.stageLayer.querySelector(`.qms-plate[data-plate-id="${plate.id}"]`); if (!box) return false;
      box.style.left = `${plate.x}px`; box.style.top = `${plate.y}px`; box.style.width = `${plate.width}px`; box.style.height = `${plate.height}px`;
      if (this.controlsLayer && plate.id === this.selectedId) {
        const outline = this.controlsLayer.querySelector('.qms-sel-plate-outline');
        if (outline) {
          outline.setAttribute('x', plate.x); outline.setAttribute('y', plate.y);
          outline.setAttribute('width', plate.width); outline.setAttribute('height', plate.height);
        }
        const inv = 1 / (this.zoom || 1.0), gSize = Math.max(8, 11 * inv), half = gSize / 2;
        const pts = {
          nw: [plate.x, plate.y],
          ne: [plate.x + plate.width, plate.y],
          se: [plate.x + plate.width, plate.y + plate.height],
          sw: [plate.x, plate.y + plate.height]
        };
        this.controlsLayer.querySelectorAll('.qms-sel-plate-grip-hit').forEach(el => {
          const pt = pts[el.getAttribute('data-corner')];
          if (pt) { el.setAttribute('x', pt[0] - 10 * inv); el.setAttribute('y', pt[1] - 10 * inv); }
        });
        this.controlsLayer.querySelectorAll('.qms-sel-plate-grip').forEach(el => {
          const pt = pts[el.getAttribute('data-corner')];
          if (pt) { el.setAttribute('x', pt[0] - half); el.setAttribute('y', pt[1] - half); }
        });
      }
      const headerPill = this.floatingHeaderHost?.querySelector('.qms-plate-header');
      if (headerPill) this._positionFloatingHeader(plate, headerPill);
      return true;
    }

  _applyTransform() {
        this.zoomScaffold.style.transform = `translate3d(${Math.round(this.panX)}px, ${Math.round(this.panY)}px, 0) scale(${this.zoom})`;
        if (this.zoomBtn) this.zoomBtn.textContent = `${Math.round(this.zoom * 100)}%`;
        if ((this.plates.length > 0 || (this.annotations && this.annotations.length > 0))) {
          this.sessionStore?.scheduleSave(900);
        }
        if (Math.abs((this._lastRenderedZoom || 1.0) - this.zoom) > 1e-4) { this._lastRenderedZoom = this.zoom; this._renderAll(); return; }
        const selPlate = this.getSelectedPlate(), headerPill = this.floatingHeaderHost?.querySelector('.qms-plate-header');
        if (selPlate && headerPill) this._positionFloatingHeader(selPlate, headerPill);
        else if (this.selectedAnnId || (this.layersExport.getActiveExportRect() && !selPlate)) this._renderAll();
        this.matting.renderPickGuidanceHud();
      }
  _vpToStage(ev) { const r = this.viewport.getBoundingClientRect(); return [(ev.clientX - r.left - this.panX) / this.zoom, (ev.clientY - r.top - this.panY) / this.zoom]; }
  _isInsidePlate(plate, pt) { return Boolean(plate && pt && pt[0] >= plate.x && pt[0] <= plate.x + plate.width && pt[1] >= plate.y && pt[1] <= plate.y + plate.height); }

  _hitTestPlate(pt) {
    this.layersExport.syncZOrder();
    const plateById = new Map(this.plates.map(p => [p.id, p]));
    for (let i = this.zOrder.length - 1; i >= 0; i--) { if (this.zOrder[i].kind === 'plate') { const p = plateById.get(this.zOrder[i].id); if (p && this._isInsidePlate(p, pt)) return p; } }
    return null;
  }

  _isPlateOpaqueAt(plate, pt) {
    if (!this._isInsidePlate(plate, pt) || !plate.img) return false;
    if (plate.backdropFill && !plate._lastHueOutputCanvas) return true;
    const img = plate.img, natW = img.naturalWidth || img.width || plate.width, natH = img.naturalHeight || img.height || plate.height;
    if (!natW || !natH) return true;
    if (!plate._alphaCache || plate._alphaCache.srcRef !== img) {
      const scale = Math.min(1, 512 / Math.max(natW, natH)), cw = Math.max(1, Math.round(natW * scale)), ch = Math.max(1, Math.round(natH * scale)), c = document.createElement('canvas'); c.width = cw; c.height = ch;
      try { const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, cw, ch); plate._alphaCache = { srcRef: img, w: cw, h: ch, data: ctx.getImageData(0, 0, cw, ch).data }; }
      catch (e) { plate._alphaCache = { srcRef: img, w: 0, h: 0, data: null }; }
    }
    const cache = plate._alphaCache; if (!cache?.data || !cache.w || !cache.h) return true;
    const cx = Math.max(0, Math.min(cache.w - 1, Math.floor(((pt[0] - plate.x) / Math.max(1, plate.width)) * cache.w))), cy = Math.max(0, Math.min(cache.h - 1, Math.floor(((pt[1] - plate.y) / Math.max(1, plate.height)) * cache.h)));
    for (let dy = -1; dy <= 1; dy++) { const yy = cy + dy; if (yy < 0 || yy >= cache.h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = cx + dx; if (xx >= 0 && xx < cache.w && cache.data[(yy * cache.w + xx) * 4 + 3] >= 24) return true; } }
    return false;
  }

  _findHitsAtPoint(pt) {
    this.layersExport.syncZOrder();
    const plateById = new Map(this.plates.map(p => [p.id, p])), annById = new Map((this.annotations || []).map(a => [a.id, a]));
    const tol = 16 / (this.zoom || 1.0), p = this.prefs || {}, hits = [];
    for (let i = this.zOrder.length - 1; i >= 0; i--) {
      const entry = this.zOrder[i];
      if (entry.kind === 'ann') {
        const ann = annById.get(entry.id); if (!ann || ann._hidden) continue;
        if (ann.type === 'text_badge') {
          const boxStyle = ann.boxStyle || p.boxStyle || 'bracket', padX = boxStyle !== 'none' ? 8 : 4, padY = boxStyle !== 'none' ? 4 : 2;
          const b = this.vector.measureTextBounds(ann.text || '', ann.fontSize || p.fontSize || 20, ann.fontFamily || p.fontFamily);
          if (pt[0] >= ann.x - 6 && pt[0] <= ann.x + b.maxW + padX * 2 + 6 && pt[1] >= ann.y - 6 && pt[1] <= ann.y + b.totalH + padY * 2 + 6) hits.push({ kind: 'ann', part: 'text', id: ann.id, item: ann, opaque: true, zIdx: i });
          continue;
        }
        if (ann.type === 'curve' && ann.beziers?.length) {
          let hitText = false;
          if (ann.text?.trim()) {
            const { anchorPt, exitVec } = this.vector.getCurveTextAnchorInfo(ann), boxStyle = ann.boxStyle || p.boxStyle || 'bracket', padX = boxStyle !== 'none' ? 8 : 4, padY = boxStyle !== 'none' ? 4 : 2;
            const b = this.vector.measureTextBounds(ann.text, ann.fontSize || p.fontSize || 20, ann.fontFamily || p.fontFamily);
            const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, b.maxW + padX * 2, b.totalH + padY * 2, (ann.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : null, 15);
            if (pt[0] >= pl.posX - 6 && pt[0] <= pl.posX + pl.boxW + 6 && pt[1] >= pl.posY - 6 && pt[1] <= pl.posY + pl.boxH + 6) { hitText = true; hits.push({ kind: 'ann', part: 'text', id: ann.id, item: ann, opaque: true, zIdx: i }); }
          }
          if (!hitText) { const cHit = StudioGeometry.findNearestCurveHit([ann], pt, tol); if (cHit) hits.push({ kind: 'ann', part: 'curve', id: ann.id, item: ann, opaque: true, segIdx: cHit.segIdx, t: cHit.t, zIdx: i }); }
        }
      } else if (entry.kind === 'plate') {
        const plate = plateById.get(entry.id);
        if (plate && !plate._hidden && this._isInsidePlate(plate, pt)) hits.push({ kind: 'plate', part: 'plate', id: plate.id, item: plate, opaque: this._isPlateOpaqueAt(plate, pt), zIdx: i });
      }
    }
    return hits;
  }

  _handleSelectPointerDown(e, pt) {
      if (this._pickMode && this._pickPlateId) {
        const pickPlate = this.plates.find(p => p.id === this._pickPlateId);
        if (this._isInsidePlate(pickPlate, pt)) {
          if (this._pickMode === 'remove') this.matting.handleRemovePickClick(pickPlate, e);
          else if (this._pickMode === 'recolor') this.matting.handleRecolorPickClick(pickPlate, e);
          else if (this._pickMode === 'mask') this.matting.handleMaskPickClick(pickPlate, e);
          return true;
        }
      }
      if (this._brushPlateId) { const bP = this.plates.find(p => p.id === this._brushPlateId); if (this._isInsidePlate(bP, pt)) { this.matting.startBrushStroke(bP, e); return true; } }

      const hits = this._findHitsAtPoint(pt), dimmedIds = this.layersExport.getXrayDimmedPlateIds();
      const visibleHits = hits.filter(h => !dimmedIds.has(h.id)), realHits = visibleHits.filter(h => h.kind === 'ann' || h.opaque);
      const pool = realHits.length > 0 ? realHits : visibleHits, curSelId = this.selectedAnnId || this.selectedId;
      const selectedHit = curSelId ? pool.find(h => h.id === curSelId) : null;
      const topHit = pool[0] || hits[0] || null;
      const keepDived = Boolean(
        selectedHit && topHit && (
          selectedHit.id === topHit.id ||
          selectedHit.id === this._divedSelectionId ||
          (selectedHit.kind === 'ann' && topHit.kind !== 'ann')
        )
      );
      const chosen = keepDived ? selectedHit : topHit;
      const wasAlreadySelected = Boolean(chosen && chosen.id === curSelId);
      if (!wasAlreadySelected) this._divedSelectionId = null;

      if (!chosen) { this._divedSelectionId = null; this.vector.startDrawstringStroke(e, { onNoDragClick: () => { if (this.selectedId || this.selectedAnnId) { this.selectedId = null; this.selectedAnnId = null; this._renderAll(); } } }); return true; }
      if (chosen.kind === 'plate') {
        const wantsDraw = this._classifyPlateRole(chosen.item) === 'paper' ? !e.altKey : e.altKey;
        if (wantsDraw && this._pickPlateId !== chosen.id && this._huePickPlateId !== chosen.id) {
          this.vector.startDrawstringStroke(e, { onNoDragClick: () => { this._closePopover(); if (wasAlreadySelected && pool.length > 1) { const nextIdx = (pool.findIndex(h => h.id === chosen.id) + 1) % pool.length; this._selectHit(pool[nextIdx], `${nextIdx + 1} of ${pool.length} · `); } else { this.selectedId = chosen.id; this.selectedAnnId = null; this._renderAll(); } } });
          return true;
        }
        if (this._pickPlateId !== chosen.id && this._huePickPlateId !== chosen.id) this._closePopover();
        if (this.selectedId !== chosen.id || this.selectedAnnId) { this.selectedId = chosen.id; this.selectedAnnId = null; this._renderAll(); }
        this._startMovePlate(chosen.item, e, { wasAlreadySelected, cycleCandidates: pool });
        return true;
      }
      this._closePopover();
      if (chosen.part === 'text') this.vector.handleTextLabelMouseDown(chosen.item, e);
      else this.vector.handleCurveBodyMouseDown(chosen.item, e, { wasAlreadySelected, cycleCandidates: pool });
      return true;
    }

  _selectHit(hit, prefix = '') {
        if (!hit) return;
        if (prefix) {
          this._lastCycleAt = Date.now();
          this._divedSelectionId = hit.id;
        } else {
          this._divedSelectionId = null;
        }
        this._armedNoteCurveId = null;
        if (hit.kind === 'plate') { this.selectedId = hit.id; this.selectedAnnId = null; this.showToast(`${prefix}🖼️ Image #${this.zOrder.findIndex(z => z.kind === 'plate' && z.id === hit.id) + 1} (${hit.item.width}×${hit.item.height})`); }
        else { this.selectedAnnId = hit.id; this.selectedId = null; this.showToast(`${prefix}${hit.item.type === 'text_badge' ? `💬 "${(hit.item.text || '').slice(0, 14)}"` : (hit.item.isClosed ? '○ Highlight Ring' : '➔ Curve')}`); }
        this._renderAll();
      }
  _clearHoverIndicator() { this._hoverKey = null; if (this.hoverLayer) this.hoverLayer.innerHTML = ''; }

  _updateHoverIndicator(pt) {
    if (!this.hoverLayer) return;
    if (this.activeTool !== 'select' || this._pickMode || this._brushPlateId || this._isSpaceDown || this._isDraggingStageItem) { this._clearHoverIndicator(); return; }
    const hits = this._findHitsAtPoint(pt), dimmedIds = this.layersExport.getXrayDimmedPlateIds(), visibleHits = hits.filter(h => !dimmedIds.has(h.id));
    const pool = visibleHits.filter(h => h.kind === 'ann' || h.opaque), poolToUse = pool.length > 0 ? pool : visibleHits, curSelId = this.selectedAnnId || this.selectedId;
    const hoverHit = (curSelId ? poolToUse.find(h => h.id === curSelId) : null) || poolToUse[0] || hits[0] || null;
    if (!hoverHit) { this._clearHoverIndicator(); return; }
    const isAlreadySel = hoverHit.id === curSelId, nextKey = `${hoverHit.kind}:${hoverHit.id}:${hoverHit.part}:${isAlreadySel ? 1 : 0}`;
    if (this._hoverKey === nextKey) return;
    this._hoverKey = nextKey; this.hoverLayer.innerHTML = '';
    if (isAlreadySel) return;
    const inv = 1 / (this.zoom || 1.0);
    if (hoverHit.kind === 'plate') { const p = hoverHit.item; this.hoverLayer.appendChild(makeElement('svg:rect', { x: p.x, y: p.y, width: p.width, height: p.height, fill: 'rgba(0, 242, 254, 0.02)', stroke: 'rgba(0, 242, 254, 0.55)', 'stroke-width': String(1.4 * inv), 'stroke-dasharray': `${5 * inv},${3 * inv}` })); }
    else if (hoverHit.kind === 'ann') {
      const ann = hoverHit.item;
      if (ann.type === 'curve' && ann.beziers?.length) this.hoverLayer.appendChild(makeElement('svg:path', { d: StudioGeometry.beziersToSvgD(ann.beziers, ann.isClosed), fill: 'none', stroke: '#00f2fe', 'stroke-opacity': '0.42', 'stroke-width': String(((ann.strokeWidth || 3.2) + 8) * inv), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      else if (ann.type === 'text_badge') { const b = this.vector.measureTextBounds(ann.text || '', ann.fontSize || 20, ann.fontFamily); this.hoverLayer.appendChild(makeElement('svg:rect', { x: ann.x - 3, y: ann.y - 3, width: b.maxW + 22, height: b.totalH + 14, rx: '6', fill: 'none', stroke: 'rgba(0, 242, 254, 0.65)', 'stroke-width': String(1.4 * inv), 'stroke-dasharray': `${4 * inv},${3 * inv}` })); }
    }
  }

  _bindInteractions() {
        this._initKeyRouter();
        const clearDropHi = () => this.stageLayer.querySelectorAll('.qms-plate.drop-hover').forEach(el => el.classList.remove('drop-hover'));

        const onTouchCapDown = (e) => {
          if (e.pointerType !== 'touch') return;
          if (e.target.closest('.qms-plate-header, .qms-ghost-note-pill, .qms-popover, .qms-empty-card, .qms-draw-bar, .qms-inline-editor, .qms-layers-dock, .qms-depth-fan, #qms-cmd-palette, #qms-knot-menu, .smart-picker-surface')) return;
          this._activeTouchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
          const n = this._activeTouchPointers.size;
          if (n === 1) {
            this._touchGestureMeta = { maxFingers: 1, startAt: performance.now(), maxMovePx: 0 };
            this._pinchPrev = null;
          } else {
            if (!this._touchGestureMeta) this._touchGestureMeta = { maxFingers: n, startAt: performance.now(), maxMovePx: 0 };
            else this._touchGestureMeta.maxFingers = Math.max(this._touchGestureMeta.maxFingers, n);
            this._activePointerDrag?.cancel();
            this._pinchPrev = n === 2 ? this._measureTwoTouchState() : null;
          }
        };

        const onTouchWinMove = (e) => {
          if (e.pointerType !== 'touch' || !this._activeTouchPointers.has(e.pointerId)) return;
          const rec = this._activeTouchPointers.get(e.pointerId);
          rec.x = e.clientX; rec.y = e.clientY;
          if (this._touchGestureMeta) {
            this._touchGestureMeta.maxMovePx = Math.max(this._touchGestureMeta.maxMovePx, Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY));
          }
          if (this._activeTouchPointers.size === 2 && this._pinchPrev) {
            const cur = this._measureTwoTouchState();
            if (cur) {
              const rect = this.viewport.getBoundingClientRect();
              const oldZ = this.zoom;
              const newZ = Math.max(0.15, Math.min(6.0, oldZ * (cur.dist / this._pinchPrev.dist)));
              const midX = cur.cx - rect.left, midY = cur.cy - rect.top;
              const sx = (midX - this.panX) / oldZ, sy = (midY - this.panY) / oldZ;
              this.zoom = newZ;
              this.panX = midX - sx * newZ + (cur.cx - this._pinchPrev.cx);
              this.panY = midY - sy * newZ + (cur.cy - this._pinchPrev.cy);
              this._pinchPrev = cur;
              this._applyTransform();
            }
          }
        };

        const onTouchWinUp = (e) => {
          if (e.pointerType !== 'touch' || !this._activeTouchPointers.has(e.pointerId)) return;
          this._activeTouchPointers.delete(e.pointerId);
          if (this._activeTouchPointers.size < 2) this._pinchPrev = null;
          if (this._activeTouchPointers.size === 0 && this._touchGestureMeta) {
            const { maxFingers, startAt, maxMovePx } = this._touchGestureMeta;
            const dt = performance.now() - startAt;
            this._touchGestureMeta = null;
            if (e.type === 'pointerup' && maxFingers === 2 && dt < 280 && maxMovePx < 14) {
              this.undo();
            } else if (e.type === 'pointerup' && maxFingers === 3 && dt < 340 && maxMovePx < 18) {
              this.redo();
            }
          }
        };

        this.viewport.addEventListener('pointerdown', onTouchCapDown, true);
        window.addEventListener('pointermove', onTouchWinMove, true);
        window.addEventListener('pointerup', onTouchWinUp, true);
        window.addEventListener('pointercancel', onTouchWinUp, true);

        this.viewport.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch' && this._activeTouchPointers.size > 1) return;
          this._onViewportMouseDown(e);
        });
        this.viewport.addEventListener('pointermove', (e) => {
          if (e.pointerType === 'touch' && this._activeTouchPointers.size > 1) return;
          this._onViewportMouseMove(e);
        });
        this.viewport.addEventListener('wheel', (e) => this._onViewportWheel(e), { passive: false });
        this.viewport.addEventListener('drop', (e) => this._onViewportDrop(e));
        this.viewport.addEventListener('pointerleave', () => { this.matting.hideBrushReticle(); this.matting.hideColorLoupe(); this._clearHoverIndicator(); });
        this.viewport.addEventListener('dblclick', (e) => {
          if (this.activeTool !== 'select' || e.target.closest('.qms-plate-header, .qms-ghost-note-pill, .qms-popover, .qms-draw-bar, .qms-inline-editor, .qms-layers-dock, .qms-export-overlay, .qms-grip')) return;
          if (this._lastCycleAt && (Date.now() - this._lastCycleAt < 700)) return;
          const pt = this._vpToStage(e);
          const hits = this._findHitsAtPoint(pt);
          const realHits = hits.filter(h => h.kind === 'ann' || h.opaque);
          const annHit = realHits.find(h => h.kind === 'ann');
          if (annHit) { const ann = annHit.item; this.vector.openInlineTextEditor(ann, ann.type === 'curve' ? this.vector.getCurveTextAnchorInfo(ann).anchorPt : [ann.x, ann.y], null); return; }
          if (realHits.length > 1) return;
          const plateHit = realHits.find(h => h.kind === 'plate');
          if (plateHit) { this.selectedId = plateHit.id; this.selectedAnnId = null; this.matting.handleRecolorPickClick(plateHit.item, e, null); return; }
          this.vector.openInlineTextEditor(null, pt, 'left');
        });
        this.viewport.addEventListener('contextmenu', (e) => {
          if (this._brushPlateId && e.ctrlKey) { e.preventDefault(); e.stopPropagation(); return; }
          if (this.activeTool !== 'select' || e.target.closest('.qms-plate-header, .qms-ghost-note-pill, .qms-popover, .qms-draw-bar, .qms-inline-editor, .qms-layers-dock')) return;
          e.preventDefault(); e.stopPropagation(); this.layersExport.openPointContextMenu(this._vpToStage(e), e);
        });
        this.viewport.addEventListener('dragover', (e) => { if (e.target.closest('.qms-drop-target-btn')) return; e.preventDefault(); this.viewport.classList.add('qms-drag-over'); clearDropHi(); const hitPlate = this._hitTestPlate(this._vpToStage(e)); if (hitPlate) this.stageLayer.querySelector(`.qms-plate[data-plate-id="${hitPlate.id}"]`)?.classList.add('drop-hover'); });
        this.viewport.addEventListener('dragleave', (e) => { if (!this.viewport.contains(e.relatedTarget)) { this.viewport.classList.remove('qms-drag-over'); clearDropHi(); } });

        const onPaste = (e) => { if (!this.rootEl?.isConnected || e.target?.closest?.('input, textarea, [contenteditable="true"]')) return; for (const item of (e.clipboardData?.items || [])) { if (item.type.startsWith('image/')) { const file = item.getAsFile(); if (file) { e.preventDefault(); this._loadFileAsPlate(file); return; } } } };
        const onSpaceMod = (e, isDown) => {
          if (this._brushPlateId && ['Control', 'Meta', 'Alt'].includes(e.key) && this._lastMouseEvt) this.matting.updateBrushReticle({ clientX: this._lastMouseEvt.clientX, clientY: this._lastMouseEvt.clientY, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey });
          if (e.code === 'Space' && !e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) { this._isSpaceDown = isDown; this.viewport.style.cursor = isDown ? 'grab' : (this.activeTool === 'draw' ? 'crosshair' : (this.activeTool === 'text' ? 'text' : '')); }
        };
        const onKD = (e) => onSpaceMod(e, true), onKU = (e) => onSpaceMod(e, false), onBlur = () => { this._isSpaceDown = false; this._activeTouchPointers.clear(); this._pinchPrev = null; if (this._xrayActive) this.layersExport.applyXrayPeek(false); };
        window.addEventListener('paste', onPaste); window.addEventListener('keydown', onKD); window.addEventListener('keyup', onKU); window.addEventListener('blur', onBlur);

        if (typeof ResizeObserver !== 'undefined') { this._resizeObs = new ResizeObserver(() => { this._renderFloatingHeader(); this.matting.renderPickGuidanceHud(); if (this.previewBg === 'alpha') this._updateBackdropRender(); }); this._resizeObs.observe(this.viewport); }
        this._unsubEvents.push(() => {
          this.viewport.removeEventListener('pointerdown', onTouchCapDown, true);
          window.removeEventListener('pointermove', onTouchWinMove, true);
          window.removeEventListener('pointerup', onTouchWinUp, true);
          window.removeEventListener('pointercancel', onTouchWinUp, true);
          window.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKD); window.removeEventListener('keyup', onKU); window.removeEventListener('blur', onBlur);
          this.keyRouter?.destroy(); this._resizeObs?.disconnect();
        });
      }

  _onViewportMouseDown(e) {
            if (e.target.closest('.qms-plate-header, .qms-ghost-note-pill, .qms-popover, .qms-empty-card, .qms-drop-choice-card, .qms-pick-hud, .qms-draw-bar, .qms-inline-editor, .qms-crop-overlay, .qms-grip, .qms-export-overlay, .qms-slicer-overlay, .qms-slicer-dock, .qms-atlas-dock, .qms-layers-dock, .qms-depth-fan, .qms-keep-forward-chip, #qms-cmd-palette, #qms-knot-menu, .smart-picker-surface')) return;
            if (this._commitActiveTextEditor) this._commitActiveTextEditor();
            this._armedNoteCurveId = null;
            this._clearHoverIndicator();
            const stagePt = this._vpToStage(e); this._lastStagePt = stagePt;
            if (e.button === 0 && !this._isSpaceDown) {
              if (this._pickMode && this._pickPlateId) {
                const pickPlate = this.plates.find(p => p.id === this._pickPlateId);
                if (this._isInsidePlate(pickPlate, stagePt)) {
                  if (this._pickMode === 'remove') this.matting.handleRemovePickClick(pickPlate, e);
                  else if (this._pickMode === 'recolor') this.matting.handleRecolorPickClick(pickPlate, e);
                  else if (this._pickMode === 'mask') this.matting.handleMaskPickClick(pickPlate, e);
                  return;
                }
              }
              if (this._brushPlateId) { const bP = this.plates.find(p => p.id === this._brushPlateId); if (this._isInsidePlate(bP, stagePt)) { this.keyRouter?.markHoldUsed(); this.matting.startBrushStroke(bP, e); return; } }
              if (this.pageSlicer?.handlePointerDown(e, stagePt)) return;
            }
            if (!this._isExportDialogOpen) this._closePopover();
            if (e.button === 0 && !this._isSpaceDown) {
              if (this._isDrawingExportCrop) { this.layersExport.startExportCropDraw(e); return; }
              if (this.activeTool === 'draw') { this.vector.startDrawstringStroke(e); return; }
              if (this.activeTool === 'text') { this.vector.openInlineTextEditor(null, stagePt, 'left'); return; }
              if (this.activeTool === 'select' && this._handleSelectPointerDown(e, stagePt)) return;
            }
            if (e.button === 1 || e.button === 0) {
              const sx = e.clientX, sy = e.clientY, ipx = this.panX, ipy = this.panY; this.viewport.style.cursor = 'grabbing';
              const resetCur = () => { this.viewport.style.cursor = this._isSpaceDown ? 'grab' : (this.activeTool === 'draw' ? 'crosshair' : (this.activeTool === 'text' ? 'text' : '')); };
              this.trackPointerDrag(e, {
                onMove: (ev) => { this.panX = Math.round(ipx + ev.clientX - sx); this.panY = Math.round(ipy + ev.clientY - sy); this._applyTransform(); },
                onUp: resetCur,
                onCancel: resetCur
              });
            }
          }
  _onViewportMouseMove(e) {
      const pt = this._vpToStage(e); this._lastStagePt = pt; const insideSelPlate = this._isInsidePlate(this.getSelectedPlate(), pt);
      if (this._xrayActive) this.layersExport.applyXrayPeek(true);
      if (this._pickMode && this._pickPlateId && insideSelPlate) this.matting.updateColorLoupe(e); else this.matting.hideColorLoupe();
      if (this._brushPlateId && insideSelPlate) { this._lastMouseEvt = e; this.matting.updateBrushReticle(e); } else this.matting.hideBrushReticle();
      if (this._isSpaceDown || this._isDrawingExportCrop) return;
      if (this.pageSlicer?.activePlateId && this.pageSlicer?.isDrawSliceMode && !e.target.closest('.qms-slicer-dock')) {
        const sp = this.pageSlicer.getActivePlate();
        this._clearHoverIndicator();
        if (e.altKey || !this._isInsidePlate(sp, pt)) {
          this.viewport.style.cursor = 'grab';
        } else {
          this.viewport.style.cursor = MinimalStudioPageSlicer.getDrawCursor();
        }
        return;
      }
      if ((this._pickMode || this._brushPlateId) && insideSelPlate) { this.viewport.style.cursor = 'crosshair'; this._clearHoverIndicator(); return; }
      if (this.activeTool === 'select' && !this._pickMode && !this._brushPlateId) {
        if (e.target.closest('.qms-plate-header, .qms-popover, .qms-draw-bar, .qms-slicer-dock, .qms-layers-dock, .qms-grip, .qms-depth-fan, .qms-keep-forward-chip, #qms-cmd-palette')) { this._clearHoverIndicator(); return; }
        const hits = this._findHitsAtPoint(pt), hit = hits.find(h => h.kind === 'ann' || h.opaque) || hits[0];
        if (!hit) this.viewport.style.cursor = 'default';
        else if (hit.kind === 'ann') this.viewport.style.cursor = 'pointer';
        else this.viewport.style.cursor = (this._classifyPlateRole(hit.item) === 'paper' ? !e.altKey : e.altKey) ? 'crosshair' : 'move';
        this._updateHoverIndicator(pt);
      }
    }
  _onViewportWheel(e) {
      e.preventDefault();
      const action = this._classifyWheelAction(e);
      if (action === 'pan') {
        this.panX = Math.round(this.panX - e.deltaX);
        this.panY = Math.round(this.panY - e.deltaY);
        this._applyTransform();
        if (this._brushPlateId && this._lastMouseEvt) this.matting.updateBrushReticle(this._lastMouseEvt);
        return;
      }

      const rect = this.viewport.getBoundingClientRect();
      const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
      const oldZ = this.zoom;
      const factor = (e.ctrlKey && Math.abs(e.deltaY) < 40)
        ? Math.exp(-e.deltaY * 0.012)
        : (e.deltaY < 0 ? 1.15 : 1 / 1.15);
      const newZ = Math.max(0.15, Math.min(6.0, oldZ * factor));
      if (Math.abs(newZ - oldZ) < 0.001) return;
      const sx = (cx - this.panX) / oldZ, sy = (cy - this.panY) / oldZ;
      this.zoom = newZ;
      this.panX = cx - sx * newZ;
      this.panY = cy - sy * newZ;
      this._applyTransform();
      if (this._brushPlateId && this._lastMouseEvt) this.matting.updateBrushReticle(this._lastMouseEvt);
    }

  _onViewportDrop(e) {
      if (e.target.closest('.qms-drop-target-btn')) return; e.preventDefault();
      this.viewport.classList.remove('qms-drag-over'); this.stageLayer.querySelectorAll('.qms-plate.drop-hover').forEach(el => el.classList.remove('drop-hover'));

      const jsonFile = Array.from(e.dataTransfer?.files || []).find(f => f.name?.toLowerCase().endsWith('.json') || f.type === 'application/json');
      if (jsonFile && this.sessionStore) {
        this.sessionStore.importProjectFile(jsonFile);
        return;
      }

      const rect = this.viewport.getBoundingClientRect(), [wx, wy] = this._vpToStage(e).map(Math.round), hitPlate = this._hitTestPlate([wx, wy]);
      this._extractImageFromDataTransfer(e.dataTransfer, (img, idx = 0) => {
        if (hitPlate && idx === 0) {
          const base = hitPlate.originalImg || hitPlate.img;
          if (Math.abs((img.naturalWidth || img.width) - (base.naturalWidth || base.width)) <= 2 && Math.abs((img.naturalHeight || img.height) - (base.naturalHeight || base.height)) <= 2) {
            this.matting.showDropOnPlateChoice(hitPlate, img, e.clientX - rect.left, e.clientY - rect.top, true); return;
          }
          this.addImagePlate(img); return;
        }
        this.addImagePlate(img, idx === 0 && !hitPlate ? wx : null, idx === 0 && !hitPlate ? wy : null);
      });
    }
  _extractImageFromDataTransfer(dt, onImage) {
    if (!dt) return;
    const files = Array.from(dt.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length > 0) { files.forEach((f, idx) => this._loadFileAsImage(f, (img) => onImage(img, idx))); return; }
    let url = dt.getData('text/uri-list') || dt.getData('URL');
    if (!url) { const m = (dt.getData('text/html') || '').match(/<img[^>]+src=["']([^"']+)["']/i); if (m) url = m[1]; }
    if (!url) return;
    const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => onImage(img, 0);
    img.onerror = async () => {
      if (typeof this.options?.fetchExternalImage === 'function') { try { const cleanUrl = await this.options.fetchExternalImage(url); if (cleanUrl) { const ext = new Image(); ext.onload = () => onImage(ext, 0); ext.src = cleanUrl; return; } } catch (e) {} }
      this.showToast('⚠️ Site blocked direct image pixels — right-click image → Copy Image → Ctrl+V');
    };
    img.src = url;
  }

  _loadFileAsImage(file, onLoad) { const r = new FileReader(); r.onload = (ev) => { const img = new Image(); img.onload = () => onLoad(img); img.src = ev.target.result; }; r.readAsDataURL(file); }
  _loadFileAsPlate(file, wx = null, wy = null) { this._loadFileAsImage(file, (img) => this.addImagePlate(img, wx, wy)); }
  _blobToImage(blob) { return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = (ev) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = ev.target.result; }; r.onerror = reject; r.readAsDataURL(blob); }); }

  async _pasteFromClipboardButton() {
      try {
        if (!navigator.clipboard?.read) {
          this.showToast('📋 Clipboard button unsupported here — press Ctrl+V (or Cmd+V), or drag & drop an image');
          return;
        }
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find(t => t.startsWith('image/'));
          if (type) { this.addImagePlate(await this._blobToImage(await item.getType(type))); return; }
        }
        this.showToast('📋 Clipboard has no image — copy an image or drag & drop from disk');
      } catch (e) {
        this.showToast('📋 Clipboard permission denied — press Ctrl+V (or Cmd+V) directly, or drag & drop an image');
      }
    }
  _renderContextualDrawBar() {
    const bar = this.drawInspectorBar; if (!bar) return; bar.innerHTML = '';
    const selPlate = this.getSelectedPlate(), selAnn = this._getSelectedAnnotation(), isDraw = this.activeTool === 'draw', isText = this.activeTool === 'text';
    if (this._stereogramPlateId) { const mP = this.plates.find(p => p.id === this._stereogramPlateId) || selPlate; if (mP) { bar.style.display = 'flex'; StereogramEngine.renderStrip(this, bar, mP); return; } }
    if (this._brushPlateId) { const bP = this.plates.find(p => p.id === this._brushPlateId) || selPlate; if (bP) { bar.style.display = 'flex'; this.matting.renderBrushStrip(bar, bP); return; } }
    if (this._recolorPlateId) { const rP = this.plates.find(p => p.id === this._recolorPlateId) || selPlate; if (rP) { bar.style.display = 'flex'; this.matting.renderRecolorStrip(bar, rP); return; } }
    if (this._removePlateId) { const rmP = this.plates.find(p => p.id === this._removePlateId) || selPlate; if (rmP) { bar.style.display = 'flex'; this.matting.renderRemoveStrip(bar, rmP); return; } }
    if (isDraw || isText || selAnn) { bar.style.display = 'flex'; this.vector.renderAnnotationStrip(bar, selAnn, isDraw, isText); return; }
    if (selPlate) { bar.style.display = 'flex'; this._renderImageChipsStrip(bar, selPlate); return; }
    if (this.plates.length === 0 && (this.annotations || []).length === 0) { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    bar.append(makeElement('span', { style: { fontSize: '11px', color: '#94a3b8' } }, 'Click an image for tools • Drag canvas to draw'), makeElement('button', { className: 'qms-btn', style: { padding: '3px 9px', fontSize: '10.5px', color: '#00f2fe' }, onclick: () => this._openCommandPalette() }, '⌘ Commands [/]'));
  }

  _renderImageChipsStrip(bar, plate) {
        const bgChip = makeElement('span', { className: `qms-plate-bg-chip ${plate.backdropFill ? '' : 'is-alpha'}`, style: plate.backdropFill ? { background: plate.backdropFill } : {} });
        const bgBtn = makeElement('button', {
          className: 'qms-btn', style: { padding: '4px 9px', fontSize: '11px' }, title: 'Set per-image backdrop fill',
          onclick: (e) => {
            e.stopPropagation(); if (typeof ColorPicker === 'undefined') return; if (!this._colorPicker) this._colorPicker = new ColorPicker();
            const snap = this._captureSnapshot('Image Backdrop Color'); let committed = false;
            this._colorPicker.openSmartPicker(bgBtn, plate.backdropFill || 'rgb(2, 132, 199)', (col) => { if (!committed) { committed = true; this._commitSnapshot(snap); } this._setPlateBackdropFill(plate, this.matting.colorToHex(col), false); });
          }
        }, [bgChip, makeElement('span', {}, 'BG')]);

        const addChip = (l, c, t, fn) => bar.appendChild(makeElement('button', { className: 'qms-btn', style: { padding: '4px 10px', fontSize: '11px', color: c }, title: t, onclick: (e) => { e.stopPropagation(); fn(e.currentTarget); } }, l));
        addChip('🪄 Remove [R]', '#00e676', 'Remove background or color [R]', () => this.matting.handleRemoveButtonClick(plate));
        addChip('🎨 Recolor [C]', '#c084fc', 'Recolor a hue while keeping highlights & shadows [C or Dbl-Click color]', (btn) => this.matting.handleRecolorButtonClick(plate, btn));
        addChip('🧹 Brush [B]', '#fbbf24', 'Soft alpha/smooth/defringe/protect brush [B]', () => this.matting.handleSoftBrushButtonClick(plate));
        addChip('🌀 Magic Eye [M]', '#38bdf8', 'Generate Magic Eye stereogram [M]', () => StereogramEngine.handleButtonClick(this, plate));
        addChip('✨ Atlas Lab', '#00e676', 'Open Dual-BG Sprite Atlas Lab for this sheet [Shift+A]', () => this.atlasLab?.open({ plate }));
        addChip('🧩 HTML Slice', '#34d399', 'Slice page mockup into full-res PNGs + LLM layout spec', () => this.pageSlicer?.toggleForPlate(plate));
        addChip('🎭 Pair/Mask', '#f472b6', 'Pair 2nd background or attach garbage mask', (btn) => this.matting.handlePairMaskButtonClick(plate, btn));
        addChip('✂️ Crop [E]', '#cbd5e1', 'Crop image plate [E]', () => this._startPlateCrop(plate));
        addChip('⧉ Clone', '#00f2fe', 'Clone image [Ctrl+D]', () => this._clonePlate(plate));
        bar.appendChild(bgBtn);
        if (plate.backdropFill) addChip('×', '#94a3b8', 'Clear per-image backdrop', () => this._setPlateBackdropFill(plate, null, true));
        if (plate.garbageMask) addChip(plate.showMask ? '🎭 Mask: ON' : '🎭 Mask: OFF', '#f9a8d4', 'Protect mask options', (btn) => this.matting.openGarbageMaskPopover(plate, btn));
      }
  _elSeg(items, cur, onPick) {
      const seg = makeElement('div', { className: 'qms-seg' });
      items.forEach(([id, lbl, title]) => {
        const btn = makeElement('button', {
          className: `qms-seg-btn ${cur === id ? 'active' : ''}`,
          title: title || '',
          onmousedown: (e) => e.preventDefault(),
          onclick: (e) => {
            e.stopPropagation();
            seg.querySelectorAll('.qms-seg-btn').forEach(b => b.classList.toggle('active', b === btn));
            onPick(id);
          }
        }, lbl);
        seg.appendChild(btn);
      });
      return seg;
    }
  _elSlider(label, min, max, step, val, fmt, onInput, accent = '#00f2fe', width = '72px') {
    const valEl = makeElement('span', { className: 'qms-tol-val', style: { minWidth: '38px', color: accent } }, fmt(val));
    const input = makeElement('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val), style: { width, accentColor: accent, cursor: 'pointer' }, oninput: (e) => { const v = parseFloat(e.target.value); valEl.textContent = fmt(v); onInput(v); } });
    return { el: makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } }, [makeElement('span', { style: { fontSize: '10px', color: '#94a3b8', whiteSpace: 'nowrap' } }, label), input, valEl]), input, valEl };
  }

  _openTopMoreMenu(anchorBtn) {
            if (this._activePopover?.classList.contains('qms-more-menu')) { this._closePopover(); return; }
            this._closePopover();
            const p = this.prefs, scales = [1, 2, 3], pop = makeElement('div', { className: 'qms-popover qms-more-menu', style: { width: '268px' }, onmousedown: (e) => e.stopPropagation() });
            const addRow = (lbl, col, fn) => pop.appendChild(makeElement('button', { className: 'qms-btn', style: { width: '100%', justifyContent: 'space-between', color: col || '#e2e8f0' }, onclick: () => { this._closePopover(); fn(); } }, lbl));
            const wheelLabels = { auto: 'Auto (Trackpad Pan / Wheel Zoom)', pan: 'Always Pan', zoom: 'Always Zoom' };

            pop.appendChild(makeElement('div', { className: 'qms-pop-title' }, 'Studio & Workspace'));
            addRow('✨ Dual-BG Sprite Atlas Lab [Shift+A]', '#00e676', () => this.atlasLab?.toggle({ autoloadHandoff: true }));
            addRow('🧩 HTML Asset Slicer [Shift+S]', '#34d399', () => this.pageSlicer?.toggleForPlate(this.getSelectedPlate() || this.plates[0]));
            addRow('🥞 Flatten to Image Plate', '#fbbf24', () => this.layersExport.flattenCompositeToPlate());
            addRow(this._isDrawingExportCrop ? '📐 Cancel Export Crop' : '📐 Draw Export Crop Box', '#ffd700', () => this.layersExport.toggleExportCropMode());
            addRow('📋 Quick Copy PNG [Ctrl+C]', '#00e676', () => this.layersExport.copyCompositeToClipboard());
            addRow(`🖼️ Export Scale: ${p.exportScale || 2}x PNG`, '#00f2fe', () => { p.exportScale = scales[(scales.indexOf(p.exportScale || 2) + 1) % scales.length]; this._saveStudioPrefs(); this.showToast(`Export Resolution: ${p.exportScale}x PNG`); });
            addRow(`🖱️ Wheel: ${wheelLabels[p.wheelMode || 'auto']}`, '#38bdf8', () => {
              const order = ['auto', 'pan', 'zoom'];
              p.wheelMode = order[(order.indexOf(p.wheelMode || 'auto') + 1) % order.length];
              this._saveStudioPrefs();
              this.showToast(`🖱️ Wheel mode: ${wheelLabels[p.wheelMode]}`);
            });
            addRow(`🌑 Plate Shadows: ${p.showPlateShadow ? 'ON' : 'OFF'}`, '#cbd5e1', () => { p.showPlateShadow = !p.showPlateShadow; this._saveStudioPrefs(); this._renderAll(); });
            addRow('📑 Layers Rail [Shift+L]', '#00e676', () => this.layersExport.openLayersPopover());
            addRow('⌘ Command Bar [/]', '#00f2fe', () => this._openCommandPalette());

            pop.appendChild(makeElement('div', { className: 'qms-alpha-divider', style: { marginTop: '2px' } }, [
              makeElement('span', { className: 'qms-pop-title', style: { color: '#94a3b8' } }, 'Local Session & Files')
            ]));
            addRow('💾 Save Project (.json)', '#00e676', () => this.sessionStore?.exportProjectFile());
            addRow('📂 Open Project (.json)', '#38bdf8', () => this.projectFileInput?.click());
            addRow('🧹 Forget Everything (Local Clear)', '#ff7b72', () => {
              if (confirm('Clear saved local session, studio preferences, and current canvas? (Images never leave your machine.)')) {
                this.sessionStore?.forgetEverything();
              }
            });

            pop.appendChild(makeElement('div', { className: 'qms-alpha-divider', style: { marginTop: '2px' } }));
            addRow('🧩 Spot-the-Difference', '#38bdf8', () => this._openSpotDiff());
            addRow('📖 Living Docs & Plan', '#c084fc', () => { if (globalThis._quoraToysAppInstance?.openDocsView) globalThis._quoraToysAppInstance.openDocsView('studio'); else window.open('documentation.html', '_blank'); });
            this._positionAndBindPopover(pop, anchorBtn);
          }
  _openSpotDiff() {
      if (typeof QuoraToys === 'undefined') { this.showToast('⚠️ Spot-the-Difference module not loaded'); return; }
      this._activeSpotDiffApp?.destroy?.();
      this._activeSpotDiffApp = null;
      document.getElementById('qms-spotdiff-modal')?.remove(); document.getElementById('qms-spotdiff-close-btn')?.remove();
      const host = document.createElement('div'); host.id = 'qms-spotdiff-modal'; host.style.cssText = 'position:fixed;inset:0;z-index:200000;background:rgba(11,15,25,0.98);display:flex;flex-direction:column;overflow:hidden;'; document.body.appendChild(host);
      const app = new QuoraToys();
      this._activeSpotDiffApp = app;
      const closeAll = () => {
        app.destroy();
        if (this._activeSpotDiffApp === app) this._activeSpotDiffApp = null;
        host.remove();
        closeBtn.remove();
      };
      const closeBtn = document.createElement('button'); closeBtn.id = 'qms-spotdiff-close-btn'; closeBtn.textContent = '✕ Return to Studio'; closeBtn.className = 'qms-btn'; closeBtn.style.cssText = 'position:fixed;top:12px;right:18px;z-index:2147483647;border-color:#00e676;color:#00e676;background:#0f172a;';
      closeBtn.onclick = closeAll; document.body.appendChild(closeBtn);
      app.run({ container: host, onSendToStudio: (dataset) => { closeAll(); this.importSpotDiffDataset(dataset); } });
      const plate = this.getSelectedPlate() || this.plates[0];
      if (plate?.img) { const src = plate.img instanceof HTMLCanvasElement ? plate.img.toDataURL() : plate.img.src; if (src) setTimeout(() => app.loadImageFromUrl(src, 'Studio Image'), 80); }
    }
  importSpotDiffDataset(dataset) {
    if (!dataset?.sourceImage) return;
    const { sourceImage, activeCrop, diffCircles } = dataset, crop = activeCrop || { x: 0, y: 0, width: sourceImage.naturalWidth || sourceImage.width, height: sourceImage.naturalHeight || sourceImage.height };
    const cropped = document.createElement('canvas'); cropped.width = Math.max(1, Math.round(crop.width)); cropped.height = Math.max(1, Math.round(crop.height));
    cropped.getContext('2d').drawImage(sourceImage, crop.x, crop.y, crop.width, crop.height, 0, 0, cropped.width, cropped.height);
    const plate = this.addImagePlate(cropped); if (!plate) return;
    const scale = plate.width / Math.max(1, crop.width), list = Array.isArray(diffCircles) ? diffCircles : [];
    list.forEach((diff, idx) => {
      const cx = plate.x + diff.cropX * scale, cy = plate.y + diff.cropY * scale, r = Math.max(10, (diff.radius || 18) * scale), k = 0.5522847498 * r;
      const beziers = [[[cx, cy - r], [cx + k, cy - r], [cx + r, cy - k], [cx + r, cy]], [[cx + r, cy], [cx + r, cy + k], [cx + k, cy + r], [cx, cy + r]], [[cx, cy + r], [cx - k, cy + r], [cx - r, cy + k], [cx - r, cy]], [[cx - r, cy], [cx - r, cy - k], [cx - k, cy - r], [cx, cy - r]]];
      const rec = { id: 'diff_ring_' + Date.now() + '_' + idx, type: 'curve', beziers, vertices: StudioGeometry.beziersToVertices(beziers, []), color: diff.color || 'rgb(0, 230, 118)', strokeWidth: this.prefs.strokeWidth || 3.2, lineStyle: this.prefs.lineStyle || 'classic', arrowEnd: 'none', arrowStyle: 'concave', textEnd: 'start', isClosed: true, text: `#${idx + 1}`, boxStyle: 'none', fontFamily: this.prefs.fontFamily, fontSize: Math.max(14, Math.min(20, this.prefs.fontSize || 18)), connectEdge: 'right', manualEdge: true };
      this.annotations.push(rec); this.zOrder.push({ kind: 'ann', id: rec.id });
    });
    this._setTool('select'); this._renderAll(); this.showToast(`🧩 Imported Spot-Diff (${list.length} highlight ring${list.length === 1 ? '' : 's'})`);
  }

  _armVerb(verb, { borrowed = false } = {}) {
    if (verb === 'draw' || verb === 'text' || verb === 'select') { this._borrowedReturnTool = borrowed ? this.activeTool : null; this._setTool(verb); return; }
    const plate = this.getSelectedPlate() || this.plates[0]; if (!plate) { this.showToast('Add an image first'); return; }
    this.selectedId = plate.id; this.selectedAnnId = null;
    if (verb === 'brush') { if (this._brushPlateId !== plate.id) this.matting.handleSoftBrushButtonClick(plate); this._borrowedVerb = borrowed ? 'brush' : null; }
    else if (verb === 'remove') { this.matting.handleRemoveButtonClick(plate); this._borrowedVerb = borrowed ? 'remove' : null; }
    else if (verb === 'magicEye') StereogramEngine.handleButtonClick(this, plate);
    else if (verb === 'crop') this._startPlateCrop(plate);
  }

  _unwindMode() {
        this.getPopupHost?.()?.querySelector?.('#qms-knot-menu')?.remove();
        document.getElementById('qms-knot-menu')?.remove();
        document.getElementById('qms-cmd-palette')?.remove();
        if (this._xrayActive) this.layersExport.applyXrayPeek(false);
        if (this._activePlateCropCleanup) { this._activePlateCropCleanup(); return; }
        if (this._isDrawingExportCrop) { this.layersExport.toggleExportCropMode(false); return; }
        if (this.pageSlicer?.isDrawSliceMode) { this.pageSlicer.setDrawSliceMode(false); this.showToast('✏️ Switched to Annotate mode (Slicer stays open)'); return; }
        if (this._activePopover || this._brushPlateId || this._huePickPlateId || this._pickMode || this._isExportDialogOpen) { this._closePopover(); return; }
        if (this._armedNoteCurveId) {
          this._armedNoteCurveId = null;
          this._renderFloatingHeader();
          this.showToast('Curve commands ready (A: arrow, L: loop, X: flip, K: cusp, T: text)');
          return;
        }
        if (this.activeTool !== 'select') { this._setTool('select'); return; }
        if (this.selectedId || this.selectedAnnId) { this.selectedId = null; this.selectedAnnId = null; this._renderAll(); }
      }
  _openCommandPalette() {
    const existing = document.getElementById('qms-cmd-palette'); if (existing) { existing.remove(); return; }
    if (!this.keyRouter || !this.viewport) return;
    const input = makeElement('input', { type: 'text', placeholder: 'Type a command or key (e.g. Brush, Loop, Remove, Undo)...', style: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', background: '#050811', color: '#f8fafc', border: '1px solid #334155', borderRadius: '8px', fontSize: '12px', outline: 'none' } });
    const listEl = makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '3px', maxHeight: '240px', overflowY: 'auto' } });
    const palette = makeElement('div', { id: 'qms-cmd-palette', className: 'qms-popover', style: { width: '340px', top: '14px', left: '50%', transform: 'translateX(-50%)', zIndex: '95' }, onmousedown: (e) => e.stopPropagation() }, [
      makeElement('div', { className: 'qms-hue-hdr-row' }, [makeElement('span', { className: 'qms-pop-title' }, '⌘ Command Bar'), makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' }, onclick: () => close() }, 'Esc')]), input, listEl
    ]);
    let matches = [];
    const runMatch = (cmd) => { close(); if (cmd) (cmd.holdVerb ? cmd.onLatch : cmd.run)?.(this); };
    const renderList = () => { listEl.innerHTML = ''; matches = this.keyRouter.search(input.value).slice(0, 14); matches.forEach((cmd, idx) => listEl.appendChild(makeElement('button', { className: `qms-btn ${idx === 0 ? 'active' : ''}`, style: { justifyContent: 'space-between', width: '100%', border: 'none' }, onclick: () => runMatch(cmd) }, [makeElement('span', {}, cmd.label), makeElement('span', { style: { fontFamily: 'monospace', fontSize: '10px', color: '#00f2fe' } }, cmd.displayKey)]))); };
    const close = () => { palette.remove(); window.removeEventListener('mousedown', onOut); };
    const onOut = (e) => { if (!palette.contains(e.target)) close(); };
    input.addEventListener('input', renderList);
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Enter' && matches[0]) { e.preventDefault(); runMatch(matches[0]); } });
    this.viewport.appendChild(palette); renderList(); input.focus();
    setTimeout(() => window.addEventListener('mousedown', onOut), 20);
  }

  _initKeyRouter() {
          if (this.keyRouter) this.keyRouter.destroy();
          if (typeof StudioKeyRouter === 'undefined') return null;
          const hasCurve = (s) => s._getSelectedAnnotation()?.type === 'curve', hasCurveSel = (s) => hasCurve(s) && s._getSelectedAnnotation().vertices?.length > 0;
          const isBrushing = (s) => Boolean(s._brushPlateId), isDrawing = (s) => hasCurve(s) || (s.activeTool === 'draw' && (s.prefs.drawTarget || 'annotate') === 'annotate');

          const r = new StudioKeyRouter({ studio: this, holdThresholdMs: 200 });
          r.register({ id: 'tool.select', label: 'Pointer (Default)', category: 'tools', key: 'v', run: (s) => s._setTool('select') })
           .register({ id: 'tool.draw', label: 'Draw Curve', category: 'tools', key: 'd', holdVerb: true, onBorrow: (s) => s._armVerb('draw', { borrowed: true }), onLatch: (s) => s._armVerb('draw', { borrowed: false }), onRelease: (s) => { if (s._borrowedReturnTool && s._borrowedReturnTool !== 'draw') s._setTool(s._borrowedReturnTool); s._borrowedReturnTool = null; } })
           .register({ id: 'tool.brush', label: 'Soft Brush', category: 'tools', key: 'b', holdVerb: true, onBorrow: (s) => s._armVerb('brush', { borrowed: true }), onLatch: (s) => s._armVerb('brush', { borrowed: false }), onRelease: (s) => { if (s._borrowedVerb === 'brush') { s._borrowedVerb = null; s._closePopover(); } } })
           .register({ id: 'tool.text', label: 'Text Callout', category: 'tools', key: 't', run: (s) => { const cv = s._getSelectedAnnotation(); if (cv?.type === 'curve') s.vector.openInlineTextEditor(cv, s.vector.getCurveTextAnchorInfo(cv).anchorPt, null); else s._setTool('text'); } })
           .register({ id: 'verb.remove', label: 'Remove Background / Color', category: 'verbs', key: 'r', run: (s) => { const p = s.getSelectedPlate() || s.plates[0]; if (p) { s.selectPlate(p); s.matting.handleRemoveButtonClick(p); } } })
           .register({ id: 'verb.color', label: 'Color / Recolor', category: 'verbs', key: 'c', run: (s) => {
             const ann = s._getSelectedAnnotation();
             if (ann && typeof ColorPicker !== 'undefined') {
               if (!s._colorPicker) s._colorPicker = new ColorPicker();
               const anchor = s.drawInspectorBar?.querySelector('.qms-btn') || s.viewport, snap = s._captureSnapshot('Change Color'); let committed = false;
               s._colorPicker.openSmartPicker(anchor, ann.color || s.prefs.currentColor, (col) => { if (!committed) { committed = true; s._commitSnapshot(snap); } s.prefs.currentColor = col; s._saveStudioPrefs(); ann.color = col; s._renderAll(); });
             } else { const p = s.getSelectedPlate() || s.plates[0]; if (p) { s.selectPlate(p); s.matting.handleRecolorButtonClick(p, s.drawInspectorBar); } }
           } })
           .register({ id: 'verb.magicEye', label: 'Magic Eye Stereogram', category: 'verbs', key: 'm', run: (s) => s._armVerb('magicEye') })
           .register({ id: 'verb.atlasLab', label: 'Dual-BG Sprite Atlas Lab', category: 'verbs', key: 'shift+a', run: (s) => s.atlasLab?.toggle({ autoloadHandoff: true }) })
           .register({ id: 'verb.slice', label: 'HTML Asset Slicer', category: 'verbs', key: 'shift+s', run: (s) => s.pageSlicer?.toggleForPlate(s.getSelectedPlate() || s.plates[0]) })
           .register({ id: 'verb.crop', label: 'Crop Image / Export Frame', category: 'verbs', key: 'e', run: (s) => { const p = s.getSelectedPlate(); if (p) s._startPlateCrop(p); else s.layersExport.toggleExportCropMode(); } })
           .register({ id: 'view.fit', label: 'Fit All to View', category: 'view', key: 'shift+1', run: (s) => s.fitAllToViewport() })
           .register({ id: 'view.xray', label: 'X-Ray Peek Through Top Layer', category: 'view', key: 'g', holdVerb: true, onBorrow: (s) => s.layersExport.applyXrayPeek(true), onLatch: (s) => s.layersExport.applyXrayPeek(!s._xrayActive), onRelease: (s) => s.layersExport.applyXrayPeek(false) })
           .register({ id: 'view.edge', label: 'Cycle Edge Inspection View', category: 'view', key: '\\', run: (s) => s.matting.cycleEdgeView() })
           .register({ id: 'view.layers', label: 'Toggle Layers Rail', category: 'view', key: 'shift+l', run: (s) => s.layersExport.openLayersPopover() })
           .register({ id: 'view.palette', label: 'Open Command Bar', category: 'view', keys: ['/', 'mod+k'], run: (s) => s._openCommandPalette() })
           .register({ id: 'edit.undo', label: 'Undo', category: 'edit', key: 'mod+z', run: (s) => s.undo() })
           .register({ id: 'edit.redo', label: 'Redo', category: 'edit', keys: ['mod+shift+z', 'mod+y'], run: (s) => s.redo() })
           .register({ id: 'edit.copy', label: 'Copy Composite PNG', category: 'edit', key: 'mod+c', run: (s) => s.layersExport.copyCompositeToClipboard() })
           .register({ id: 'edit.export', label: 'Open Export Dialog (Copy / Save)', category: 'edit', key: 'mod+s', run: (s) => s.layersExport.openExportDialog(s.exportTopBtn) })
           .register({ id: 'edit.flatten', label: 'Flatten / Bake to Image Plate', category: 'edit', key: 'mod+shift+e', run: (s) => s.layersExport.flattenCompositeToPlate() })
           .register({ id: 'edit.clone', label: 'Clone Selected Item', category: 'edit', key: 'mod+d', run: (s) => s._cloneSelection() })
           .register({ id: 'edit.delete', label: 'Delete Selected', category: 'edit', keys: ['delete', 'backspace'], run: (s) => {
             if (s.selectedAnnId) s.vector.deleteSelectedAnnotation();
             else if (s.pageSlicer?.activePlateId && s.pageSlicer?.selectedSliceId) s.pageSlicer.deleteSlice(s.pageSlicer.getActivePlate(), s.pageSlicer.selectedSliceId);
             else if (s.selectedId) s._deleteSelectedPlate();
           } })
           .register({ id: 'mode.unwind', label: 'Unwind Mode / Deselect', category: 'nav', key: 'escape', run: (s) => s._unwindMode() })
           .register({ id: 'curve.arrow', label: 'Cycle Arrowhead', category: 'curve', key: 'a', run: (s) => {
             const cycle = ['end', 'start', 'both', 'none'], cv = s._getSelectedAnnotation();
             if (cv?.type === 'curve' && !cv.isClosed) {
               s._pushHistory('Cycle Arrow'); let cur = cv.arrowEnd || 'none'; if (cur === 'tip') cur = 'start'; if (cur === 'tail') cur = 'end';
               const nxt = cycle[(cycle.indexOf(cur) + 1) % cycle.length]; cv.arrowEnd = nxt;
               if (nxt === 'start') cv.textEnd = 'end'; else if (nxt === 'end') cv.textEnd = 'start';
               s.prefs.arrowMode = nxt; s._saveStudioPrefs(); s._renderAll();
             } else { const nxt = cycle[(cycle.indexOf(s.prefs.arrowMode || 'end') + 1) % cycle.length]; s.prefs.arrowMode = nxt; s._saveStudioPrefs(); s._renderContextualDrawBar(); s.showToast(`Arrow: ${nxt.toUpperCase()}`); }
           } })
           .register({ id: 'curve.loop', label: 'Toggle Curve Loop', category: 'curve', key: 'l', when: hasCurve, run: (s) => s.vector.toggleCurveLoop(s._getSelectedAnnotation()) })
           .register({ id: 'curve.flip', label: 'Flip Curve Ends', category: 'curve', key: 'x', when: hasCurve, run: (s) => s.vector.flipCurveTerminals(s._getSelectedAnnotation()) })
           .register({ id: 'curve.cusp', label: 'Toggle Knot Corner (Cusp)', category: 'curve', key: 'k', when: hasCurve, run: (s) => s.vector.toggleActiveKnotCusp(s._getSelectedAnnotation()) })
           .register({ id: 'curve.resetKnot', label: 'Reset Active Knot', category: 'curve', key: '0', when: hasCurve, run: (s) => s.vector.resetKnotConstraints(s._getSelectedAnnotation(), s.activeKnotIdx || 0) })
           .register({ id: 'curve.straighten', label: 'Straighten Curve', category: 'curve', key: 's', when: (s) => hasCurve(s) && s._getSelectedAnnotation().vertices?.length > 2, run: (s) => {
             const cv = s._getSelectedAnnotation();
             s._pushHistory('Straighten');
             const v0 = cv.vertices[0], v1 = cv.vertices[cv.vertices.length - 1];
             [v0, v1].forEach(v => Object.assign(v, { tangentAngleOffset: 0, cuspInAngleOffset: 0, cuspOutAngleOffset: 0, curvature: 1.0, balance: 1.0, isCusp: false, isExplicitTangent: false }));
             cv.isClosed = false;
             cv.vertices = [v0, v1];
             cv.beziers = StudioGeometry.verticesToBeziers(cv.vertices, false);
             s.activeKnotIdx = 0; s._renderAll(); s.showToast('📏 Straightened into line');
           } })
           .register({ id: 'curve.nextKnot', label: 'Next Knot', category: 'curve', key: 'tab', when: hasCurveSel, run: (s) => { const cv = s._getSelectedAnnotation(); s.activeKnotIdx = ((s.activeKnotIdx || 0) + 1) % cv.vertices.length; s._renderAll(); s.showToast(`Knot #${s.activeKnotIdx + 1}/${cv.vertices.length}`); } })
           .register({ id: 'curve.prevKnot', label: 'Previous Knot', category: 'curve', key: 'shift+tab', when: hasCurveSel, run: (s) => { const cv = s._getSelectedAnnotation(); s.activeKnotIdx = ((s.activeKnotIdx || 0) - 1 + cv.vertices.length) % cv.vertices.length; s._renderAll(); s.showToast(`Knot #${s.activeKnotIdx + 1}/${cv.vertices.length}`); } })
           .register({ id: 'brush.stepDown', label: 'Decrease Brush / Stroke Size', category: 'size', key: '[', when: (s) => isBrushing(s) || isDrawing(s), run: (s) => {
             if (isBrushing(s)) { const cur = s.prefs.brushSize || 44; s.prefs.brushSize = Math.max(1, cur - Math.max(1, Math.round(cur * 0.16))); s._saveStudioPrefs(); s.matting._brushPopoverControls?.syncSize?.(); if (s._lastMouseEvt) s.matting.updateBrushReticle(s._lastMouseEvt); s.showToast(`Brush Size: ${s.prefs.brushSize}px`); }
             else s.vector.stepCurveWidth(-0.5);
           } })
           .register({ id: 'brush.stepUp', label: 'Increase Brush / Stroke Size', category: 'size', key: ']', when: (s) => isBrushing(s) || isDrawing(s), run: (s) => {
             if (isBrushing(s)) { const cur = s.prefs.brushSize || 44; s.prefs.brushSize = Math.min(2000, cur + Math.max(1, Math.round(cur * 0.16))); s._saveStudioPrefs(); s.matting._brushPopoverControls?.syncSize?.(); if (s._lastMouseEvt) s.matting.updateBrushReticle(s._lastMouseEvt); s.showToast(`Brush Size: ${s.prefs.brushSize}px`); }
             else s.vector.stepCurveWidth(0.5);
           } })
           .register({ id: 'layer.fwd', label: 'Bring Layer Forward', category: 'layer', key: 'mod+]', run: (s) => { const id = s.selectedAnnId || s.selectedId; if (id) s.layersExport.moveElementZ(s.selectedAnnId ? 'ann' : 'plate', id, 1); } })
           .register({ id: 'layer.back', label: 'Send Layer Backward', category: 'layer', key: 'mod+[', run: (s) => { const id = s.selectedAnnId || s.selectedId; if (id) s.layersExport.moveElementZ(s.selectedAnnId ? 'ann' : 'plate', id, -1); } })
           .register({ id: 'layer.front', label: 'Bring Layer to Front', category: 'layer', key: 'mod+shift+]', run: (s) => { const id = s.selectedAnnId || s.selectedId; if (id) s.layersExport.moveElementZ(s.selectedAnnId ? 'ann' : 'plate', id, 'front'); } })
           .register({ id: 'layer.toBack', label: 'Send Layer to Back', category: 'layer', key: 'mod+shift+[', run: (s) => { const id = s.selectedAnnId || s.selectedId; if (id) s.layersExport.moveElementZ(s.selectedAnnId ? 'ann' : 'plate', id, 'back'); } });

          ['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].forEach(arrow => {
            const dir = arrow.slice(5);
            const makeNudge = (step) => (s) => s._nudgeSelection(dir === 'left' ? -step : (dir === 'right' ? step : 0), dir === 'up' ? -step : (dir === 'down' ? step : 0));
            r.register({ id: `nudge.${dir}`, label: `Nudge ${dir}`, category: 'edit', key: arrow, run: makeNudge(1) }).register({ id: `nudge.${dir}.10`, label: `Nudge ${dir} 10px`, category: 'edit', key: `shift+${arrow}`, run: makeNudge(10) });
          });
          r.attach(); this.keyRouter = r; return r;
        }
  _nudgeSelection(dx, dy) {
      if (!this.selectedAnnId && this.pageSlicer?.activePlateId && this.pageSlicer?.selectedSliceId) {
        if (this.pageSlicer.nudgeSelectedSlice(dx, dy)) return true;
      }
      const selPlate = this.getSelectedPlate(), selAnn = !selPlate ? this._getSelectedAnnotation() : null;
      if (!selPlate && !selAnn) return false;
      const targetId = selPlate ? selPlate.id : selAnn.id, now = Date.now();
      if (this._lastNudgeTargetId !== targetId || (now - (this._lastNudgeAt || 0)) > 650) this._pushHistory(selPlate ? 'Nudge Image' : 'Nudge Annotation');
      this._lastNudgeTargetId = targetId; this._lastNudgeAt = now;
      if (selPlate) { selPlate.x = Math.round(selPlate.x + dx); selPlate.y = Math.round(selPlate.y + dy); if (!this._syncPlateBoxGeometry(selPlate)) this._renderAll(); return true; }
      if (selAnn.type === 'text_badge') { selAnn.x = Math.round(selAnn.x + dx); selAnn.y = Math.round(selAnn.y + dy); }
      else if (selAnn.type === 'curve' && selAnn.vertices?.length) {
        if (this.moveWholeCurveMode) selAnn.vertices.forEach(v => { v.point[0] += dx; v.point[1] += dy; });
        else { const kv = selAnn.vertices[this.activeKnotIdx || 0]; if (kv) { kv.point[0] += dx; kv.point[1] += dy; } }
        selAnn.beziers = StudioGeometry.verticesToBeziers(selAnn.vertices, Boolean(selAnn.isClosed));
      }
      this._renderAll(); return true;
    }
  showToast(msg) {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg; this.toastEl.classList.add('visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { if (this.toastEl) this.toastEl.classList.remove('visible'); }, 2200);
  }

  destroy() {
          this._stopAlphaAnimLoop();
          StereogramEngine?.stopMagicEye?.(this);
          this._activePointerDrag?.cancel();
          this._closePopover();
          this._activeSpotDiffApp?.destroy?.();
          this._activeSpotDiffApp = null;
          this.pageSlicer?.destroy();
          this.atlasLab?.destroy();
          this.sessionStore?.destroy();
          this.matting?.destroy();
          this.layersExport?.destroy();
          document.getElementById('qms-spotdiff-modal')?.remove();
          document.getElementById('qms-spotdiff-close-btn')?.remove();
          this._unsubEvents.forEach(fn => { try { fn(); } catch (e) {} });
          this._unsubEvents = [];
          if (QuoraMinimalStudio.activeInstance === this) QuoraMinimalStudio.activeInstance = null;
        }
  static async runStageSelfTest() {
        const results = [], mount = document.createElement('div');
        mount.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:900px;height:600px;';
        document.body.appendChild(mount);
        let studio = null;
        try {
          studio = new QuoraMinimalStudio({ disableSessionRestore: true }); studio.build(mount);
          const mkCanvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
          const bgPhoto = mkCanvas(240, 140, (ctx, w, h) => { ctx.fillStyle = '#0284c7'; ctx.fillRect(0, 0, w, h); });
          const cutout = mkCanvas(240, 140, (ctx) => { ctx.fillStyle = '#ef4444'; ctx.fillRect(100, 40, 60, 60); });
          const pBg = studio.addImagePlate(bgPhoto, 40, 260), pCut = studio.addImagePlate(cutout, 40, 260); pCut.hasAlpha = true;

          const hitClear = studio._findHitsAtPoint([60, 285]).filter(h => h.kind === 'ann' || h.opaque);
          const defRoleOk = studio._classifyPlateRole(pBg) === 'object' && studio._classifyPlateRole(pCut) === 'object';
          studio._togglePlateRole(pBg);
          results.push({ name: 'Click-through + Object default + Paper toggle + KeyRouter zero collisions', pass: hitClear.length === 1 && hitClear[0].id === pBg.id && defRoleOk && studio._classifyPlateRole(pBg) === 'paper' && studio.keyRouter?.collisions.length === 0 });

          const whiteScene = mkCanvas(80, 80, (ctx) => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 80, 80); ctx.fillStyle = '#111827'; ctx.fillRect(20, 20, 40, 40); ctx.fillStyle = '#ffffff'; ctx.fillRect(32, 32, 16, 16); });
          const pScene = studio.addImagePlate(whiteScene, 320, 100);
          studio.matting.applyAutoCornersRemove(pScene);
          const sData = pScene.img.getContext('2d').getImageData(0, 0, 80, 80).data;
          results.push({ name: 'Connected Remove clears white BG while keeping interior white solid', pass: sData[(4 * 80 + 4) * 4 + 3] === 0 && sData[(40 * 80 + 40) * 4 + 3] === 255 });

          const carCanvas = mkCanvas(80, 60, (ctx) => { ctx.fillStyle = '#dc2626'; ctx.fillRect(0, 0, 80, 60); ctx.fillStyle = '#ffffff'; ctx.fillRect(30, 20, 20, 10); });
          const pCar = studio.addImagePlate(carCanvas, 320, 260);
          studio.matting.applyRecolorToPlate(pCar, 0, 'rgb(20, 160, 240)', 42, false);
          const cData = pCar.img.getContext('2d').getImageData(0, 0, 80, 60).data, pIdx = (5 * 80 + 5) * 4, hIdx = (25 * 80 + 40) * 4;
          results.push({ name: 'Recolor shifts red paint to blue while preserving white specular highlight', pass: cData[pIdx + 2] > cData[pIdx] && cData[hIdx] === 255 && cData[hIdx + 1] === 255 && cData[hIdx + 2] === 255 });

          const cutImgData = cutout.getContext('2d').getImageData(0, 0, 240, 140);
          const depthBuf = StereogramEngine.extractDepthBuffer(cutImgData, { depthSource: 'alpha', depthSmooth: 0 });
          const ssCtx = StereogramEngine.createContext(cutImgData, { depthSource: 'alpha', supersample: 2, maxSep: 64, depthPop: 16 });
          StereogramEngine.stepClusteringPass(ssCtx, 2);
          const ssCanvas = StereogramEngine.renderToCanvas(ssCtx, { seamMode: 'auto', blobRadius: 2 });
          results.push({ name: 'Magic Eye 2 cutout relief dome + 2x supersampled render', pass: depthBuf[10 * 240 + 10] === 0 && depthBuf[70 * 240 + 130] > 0.7 && ssCanvas.width === 240 && ssCanvas.height === 140 });

          const tpPan = studio._classifyWheelAction({ deltaMode: 0, deltaX: 4, deltaY: 12, ctrlKey: false, metaKey: false }) === 'pan';
          const pinchZoom = studio._classifyWheelAction({ deltaMode: 0, deltaX: 0, deltaY: -10, ctrlKey: true, metaKey: false }) === 'zoom';
          studio._lastTrackpadPanAt = 0;
          const mouseZoom = studio._classifyWheelAction({ deltaMode: 0, deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: false }) === 'zoom';
          const serialized = StudioSessionStore.serializeStudio(studio);
          const plateCountBefore = studio.plates.length;
          studio.plates = [];
          await StudioSessionStore.hydrateStudio(studio, serialized);
          results.push({ name: 'Wheel trackpad/mouse classification + SessionStore serialize/hydrate', pass: tpPan && pinchZoom && mouseZoom && studio.plates.length === plateCountBefore });

          const sl = studio.pageSlicer.addSlice(pBg, { x: 10, y: 12, w: 80, h: 50 });
          studio.pageSlicer.renameSlice(pBg, sl.id, 'hero_art');
          const specData = studio.pageSlicer.buildSpecData(pBg);
          const specCanvas = await studio.pageSlicer.buildSpecImageCanvas(pBg);
          results.push({ name: 'Page Slicer full-res spec canvas + color-coded manifest', pass: specData.assets.length === 1 && specData.assets[0].filename === 'hero_art.png' && specData.assets[0].markerColor === 'Green' && specCanvas.width === 240 + 60 && specCanvas.height === 140 + 50 });

          const triPts = [[[0, 0], [30, 0], [70, 0], [100, 0]], [[100, 0], [100, 30], [70, 80], [50, 100]], [[50, 100], [30, 80], [0, 30], [0, 0]]];
          const ring = { id: 'ring_test', type: 'curve', beziers: triPts, vertices: StudioGeometry.beziersToVertices(triPts, [], true), isClosed: true, color: '#00e676', strokeWidth: 3, text: 'Ring' };
          studio.annotations.push(ring); studio.zOrder.push({ kind: 'ann', id: ring.id });
          studio.selectedId = null; studio.selectedAnnId = ring.id; studio.activeKnotIdx = 0;
          studio.vector.toggleActiveKnotCusp(ring);
          studio._nudgeSelection(4, 2);
          results.push({ name: 'Closed-ring knot-0 cusp toggle + Arrow nudge preserves closure', pass: ring.vertices[0].isCusp === true && ring.isClosed === true && ring.beziers.length === 3 });

          const baked = await studio.layersExport.flattenCompositeToPlate();
          const hiddenCount = studio.plates.filter(p => p._hidden).length;
          const undoOk = studio.undo();
          results.push({ name: 'Flatten to Alpha Plate hides originals + clean Undo restore', pass: Boolean(baked?.hasAlpha) && hiddenCount >= 1 && undoOk && !studio.plates.some(p => p.id === baked.id) });
        } catch (err) {
          results.push({ name: 'Exception in self-test', pass: false, error: err.message });
        } finally {
          if (studio) studio.destroy();
          mount.remove();
        }
        return { passed: results.filter(r => r.pass).length, total: results.length, results };
      }
  trackPointerDrag(startEvent, handlers = {}) {
      const pointerId = startEvent?.pointerId;
      const captureEl = handlers.captureTarget || null;
      if (captureEl && pointerId != null && typeof captureEl.setPointerCapture === 'function') {
        try { captureEl.setPointerCapture(pointerId); } catch (e) {}
      }

      let finished = false;
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
        if (captureEl && pointerId != null && typeof captureEl.releasePointerCapture === 'function') {
          try { captureEl.releasePointerCapture(pointerId); } catch (e) {}
        }
        if (this._activePointerDrag?.cancel === cancel) {
          this._activePointerDrag = null;
        }
      };

      const onMove = (ev) => {
        if (finished) return;
        if (pointerId != null && ev.pointerId != null && ev.pointerId !== pointerId) return;
        handlers.onMove?.(ev);
      };

      const onUp = (ev) => {
        if (finished) return;
        if (pointerId != null && ev.pointerId != null && ev.pointerId !== pointerId) return;
        finished = true;
        cleanup();
        handlers.onUp?.(ev);
      };

      const onCancel = (ev) => {
        if (finished) return;
        if (pointerId != null && ev.pointerId != null && ev.pointerId !== pointerId) return;
        finished = true;
        cleanup();
        if (handlers.onCancel) handlers.onCancel(ev);
        else handlers.onUp?.(ev);
      };

      const cancel = () => {
        if (finished) return;
        finished = true;
        cleanup();
        if (handlers.onCancel) handlers.onCancel(startEvent);
      };

      this._activePointerDrag = { pointerId, cancel, startedAt: performance.now() };
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      return cancel;
    }

  _measureTwoTouchState() {
      const pts = Array.from(this._activeTouchPointers.values());
      if (pts.length < 2) return null;
      const [a, b] = pts;
      return {
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        dist: Math.max(8, Math.hypot(b.x - a.x, b.y - a.y))
      };
    }

  _classifyWheelAction(e) {
      const mode = this.prefs?.wheelMode || 'auto';
      if (e.ctrlKey || e.metaKey) return 'zoom';
      if (mode === 'zoom') return 'zoom';
      if (mode === 'pan') return 'pan';

      const now = performance.now();
      const isTrackpadDelta = e.deltaMode === 0 && (
        Math.abs(e.deltaX) > 0 ||
        (Math.abs(e.deltaY) > 0 && Math.abs(e.deltaY) < 48) ||
        !Number.isInteger(e.deltaY)
      );
      if (isTrackpadDelta) {
        this._lastTrackpadPanAt = now;
        return 'pan';
      }
      if (this._lastTrackpadPanAt && (now - this._lastTrackpadPanAt) < 350 && e.deltaMode === 0) {
        this._lastTrackpadPanAt = now;
        return 'pan';
      }
      return 'zoom';
    }

  _setWhisper(msg = '') {
      if (!this.whisperEl) return;
      if (!msg) {
        this.whisperEl.classList.remove('visible');
        return;
      }
      if (this.whisperEl.textContent !== msg) this.whisperEl.textContent = msg;
      this.whisperEl.classList.add('visible');
    }

  _cloneSelection() {
      const plate = this.getSelectedPlate();
      if (plate) return this._clonePlate(plate);
      const ann = this._getSelectedAnnotation();
      if (!ann) return null;
      this._pushHistory('Clone Annotation');
      const copy = this.vector.cloneAnnotation(ann);
      copy.id = `${ann.type === 'text_badge' ? 'text' : 'curve'}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      if (copy.type === 'text_badge') {
        copy.x = Math.round((copy.x || 0) + 24);
        copy.y = Math.round((copy.y || 0) + 24);
      } else if (copy.type === 'curve' && copy.vertices) {
        copy.vertices.forEach(v => { v.point[0] += 24; v.point[1] += 24; });
        copy.beziers = StudioGeometry.verticesToBeziers(copy.vertices, Boolean(copy.isClosed));
      }
      this.annotations.push(copy);
      this.zOrder.push({ kind: 'ann', id: copy.id });
      this.selectedAnnId = copy.id;
      this.selectedId = null;
      this._renderAll();
      this.showToast('⧉ Cloned annotation');
      return copy;
    }

  fitAllToViewport() {
      if (!this.viewport) return;
      const visPlates = this.plates.filter(p => !p._hidden);
      const visAnns = (this.annotations || []).filter(a => !a._hidden);
      if (visPlates.length === 0 && visAnns.length === 0) {
        this.zoom = 1.0; this.panX = 0; this.panY = 0; this._applyTransform();
        return;
      }
      const b = StudioGeometry.computeExportBounds(
        { placedImages: visPlates, annotations: visAnns, fontSize: this.prefs.fontSize, fontFamily: this.prefs.fontFamily },
        (t, fs, ff) => this.vector.measureTextBounds(t, fs, ff)
      );
      const vpW = this.viewport.clientWidth || 1000;
      const vpH = this.viewport.clientHeight || 680;
      const padX = 48, padTop = 64, padBot = 78;
      const availW = Math.max(200, vpW - padX * 2);
      const availH = Math.max(160, vpH - padTop - padBot);
      const z = Math.max(0.15, Math.min(2.0, Math.min(availW / Math.max(1, b.width), availH / Math.max(1, b.height))));
      this.zoom = Number(z.toFixed(3));
      this.panX = Math.round(padX + (availW - b.width * this.zoom) / 2 - b.x * this.zoom);
      this.panY = Math.round(padTop + (availH - b.height * this.zoom) / 2 - b.y * this.zoom);
      this._applyTransform();
      this.showToast(`⌖ Fit to view (${Math.round(this.zoom * 100)}%)`);
    }

  _openZoomPopover(anchorBtn) {
      if (this._activePopover?.classList.contains('qms-zoom-pop')) { this._closePopover(); return; }
      this._closePopover();

      const setCenteredZoom = (targetZoom) => {
        const vpW = this.viewport?.clientWidth || 1000;
        const vpH = this.viewport?.clientHeight || 680;
        const cx = vpW / 2, cy = vpH / 2;
        const oldZ = this.zoom || 1.0;
        const newZ = Math.max(0.15, Math.min(6.0, targetZoom));
        const sx = (cx - this.panX) / oldZ, sy = (cy - this.panY) / oldZ;
        this.zoom = Number(newZ.toFixed(3));
        this.panX = Math.round(cx - sx * this.zoom);
        this.panY = Math.round(cy - sy * this.zoom);
        this._applyTransform();
      };

      const pop = makeElement('div', {
        className: 'qms-popover qms-zoom-pop',
        style: { width: '204px' },
        onmousedown: (e) => e.stopPropagation()
      }, [
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('span', { className: 'qms-pop-title' }, '🔍 View & Zoom'),
          makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' }, onclick: () => this._closePopover() }, '✕')
        ]),
        makeElement('div', { style: { display: 'flex', gap: '5px' } }, [
          makeElement('button', { className: 'qms-btn', style: { flex: '1', justifyContent: 'center' }, onclick: () => setCenteredZoom(this.zoom / 1.25) }, '− Out'),
          makeElement('button', { className: 'qms-btn', style: { flex: '1', justifyContent: 'center' }, onclick: () => setCenteredZoom(this.zoom * 1.25) }, '+ In')
        ]),
        makeElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '4px' } }, [
          makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px' }, onclick: () => { setCenteredZoom(0.5); this._closePopover(); } }, '50%'),
          makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#00f2fe' }, onclick: () => { this.zoom = 1.0; this.panX = 0; this.panY = 0; this._applyTransform(); this._closePopover(); } }, '100%'),
          makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px' }, onclick: () => { setCenteredZoom(2.0); this._closePopover(); } }, '200%')
        ]),
        makeElement('button', {
          className: 'qms-btn primary',
          style: { width: '100%', justifyContent: 'center', fontSize: '11px' },
          onclick: () => { this._closePopover(); this.fitAllToViewport(); }
        }, '⌖ Fit All [Shift+1]')
      ]);

      this._positionAndBindPopover(pop, anchorBtn, '');
      pop.style.top = '10px';
    }

  getPopupHost() {
      if (this.options?.popupHost) return this.options.popupHost;
      const rootNode = this.rootEl?.getRootNode?.();
      if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) return rootNode;
      return document.body;
    }
}

globalThis.QuoraMinimalStudio = QuoraMinimalStudio;
if (typeof module !== 'undefined' && module.exports) module.exports = QuoraMinimalStudio;