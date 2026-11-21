/**
 * QuoraMinimalStudio
 * Step 1 of the clean UI rebuild:
 * - Zero-clutter multi-image canvas with checkerboard transparency preview
 * - Fluid Ctrl+V paste, drag-and-drop, resize, move, and 1-click Copy PNG
 * - Viewport-clamped floating header per selected image (never off-screen)
 * - Single smart "2nd BG" button (drop target + clipboard/canvas/disk picker)
 * - Automatic 1-step Dual-Background Alpha Knockout across any two BG colors
 */
class QuoraMinimalStudio {
  static activeInstance = null;

  static render(container, options = {}) {
    if (!container) return null;
    if (QuoraMinimalStudio.activeInstance) {
      QuoraMinimalStudio.activeInstance.destroy();
    }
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
      this.previewBg = 'checker';
      this.zoom = 1.0;
      this.panX = 0;
      this.panY = 0;
      this.history = [];
      this._maxHistory = 30;
      this._isSpaceDown = false;
      this._activePopover = null;
      this._layersPanelEl = null;
      this._unsubEvents = [];
      this._renderedBands = [];
    }
  build(container) {
      this.rootContainer = container;
      this._initStudioPrefs();
      this._ensureFontLoaded(this.prefs.fontFamily);
      this._injectStyles();

      this.fileInput = makeElement('input', {
        type: 'file',
        accept: 'image/*',
        multiple: true,
        style: { display: 'none' },
        onchange: (e) => {
          const files = Array.from(e.target.files || []);
          files.forEach((f) => this._loadFileAsPlate(f));
          e.target.value = '';
        }
      });

      this.secondBgFileInput = makeElement('input', {
        type: 'file',
        accept: 'image/*',
        style: { display: 'none' },
        onchange: (e) => {
          const f = e.target.files?.[0];
          const targetPlate = this._pendingSecondBgPlate;
          const anchorBtn = this._pendingPairAnchorBtn;
          this._pendingSecondBgPlate = null;
          this._pendingPairAnchorBtn = null;
          e.target.value = '';
          if (f && targetPlate) {
            this._loadFileAsImage(f, (img) => this._handleSuppliedPairImage(targetPlate, img, anchorBtn));
          }
        }
      });

      this.toolBtns = {};
      const toolGroup = makeElement('div', { className: 'qms-seg', title: 'Active tool' });
      [
        ['select', '↖ Select', 'Select, move, resize images or bend/edit curves [V]'],
        ['draw', '✏️ Draw', 'Unified kinetic drawstring tool for Curves, Garbage Masks & Transparency [D]'],
        ['text', '💬 Text', 'Click canvas to place callout text [T]']
      ].forEach(([id, lbl, title]) => {
        const btn = makeElement('button', {
          className: `qms-seg-btn ${this.activeTool === id ? 'active' : ''}`,
          title,
          onclick: () => this._setTool(id)
        }, lbl);
        this.toolBtns[id] = btn;
        toolGroup.appendChild(btn);
      });

      this.undoBtn = makeElement('button', {
        className: 'qms-btn',
        disabled: true,
        title: 'Undo last action [Ctrl+Z]',
        onclick: () => this.undo()
      }, '↺ Undo');

      this.zoomBtn = makeElement('button', {
        className: 'qms-btn',
        title: 'Click to reset zoom & pan [100%]',
        onclick: () => {
          this.zoom = 1.0;
          this.panX = 0;
          this.panY = 0;
          this._applyTransform();
        }
      }, '100%');

      this.layersBtn = makeElement('button', {
        className: 'qms-btn',
        style: { color: '#00e676' },
        title: 'View and reorder all layers (images, curves, text)',
        onclick: (e) => {
          e.stopPropagation();
          this._openLayersPopover(e.currentTarget);
        }
      }, '📑 Layers');

      this.shadowToggleBtn = makeElement('button', {
        className: `qms-btn ${this.prefs.showPlateShadow ? 'active' : ''}`,
        title: 'Toggle drop shadow around image plates',
        onclick: () => {
          this.prefs.showPlateShadow = !this.prefs.showPlateShadow;
          this.shadowToggleBtn.classList.toggle('active', this.prefs.showPlateShadow);
          this.shadowToggleBtn.textContent = this.prefs.showPlateShadow ? '🌑 Shadow: ON' : '🌑 Shadow: OFF';
          this._saveStudioPrefs();
          this._renderAll();
        }
      }, this.prefs.showPlateShadow ? '🌑 Shadow: ON' : '🌑 Shadow: OFF');

      this.alphaMainBtn = makeElement('button', {
        className: `qms-seg-btn ${this.previewBg === 'alpha' ? 'active' : ''}`,
        title: 'Alpha transparency grid backdrop (click again or use ▾ to tweak grid & animation)',
        onclick: (e) => {
          e.stopPropagation();
          if (this.previewBg !== 'alpha') {
            this._setPreviewBg('alpha');
          } else {
            this._openAlphaSettingsPopover(this.alphaCaretBtn);
          }
        }
      }, '🏁 Alpha');

      this.alphaCaretBtn = makeElement('button', {
        className: `qms-seg-btn qms-seg-caret ${this.previewBg === 'alpha' ? 'active' : ''}`,
        title: 'Alpha grid size, brightness, contrast & animation settings',
        onclick: (e) => {
          e.stopPropagation();
          if (this.previewBg !== 'alpha') this._setPreviewBg('alpha');
          this._openAlphaSettingsPopover(this.alphaCaretBtn);
        }
      }, '▾');

      this.colorSwatchDot = makeElement('span', {
        className: 'qms-bg-swatch-dot',
        style: { background: this.previewColor }
      });

      this.colorMainBtn = makeElement('button', {
        className: `qms-seg-btn qms-color-seg-btn ${this.previewBg === 'color' ? 'active' : ''}`,
        title: 'Solid studio backdrop color — click to open Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          this._setPreviewBg('color');
          this._openBackdropColorPicker(this.colorMainBtn);
        }
      }, [this.colorSwatchDot, makeElement('span', {}, 'Color')]);

      const bgGroup = makeElement('div', {
        className: 'qms-seg',
        title: 'Preview backdrop (Alpha copies transparent PNG; Color copies with solid backdrop)'
      }, [
        makeElement('div', { className: 'qms-alpha-split' }, [this.alphaMainBtn, this.alphaCaretBtn]),
        this.colorMainBtn
      ]);

      this.cropExportBtn = makeElement('button', {
        className: 'qms-btn',
        style: { color: '#ffd700' },
        title: 'Drag a custom crop box for Copy PNG / Save',
        onclick: () => this._toggleExportCropMode()
      }, '📐 Crop');

      this.exportScaleBtn = makeElement('button', {
        className: 'qms-btn',
        style: { color: '#00f2fe', padding: '5px 8px', fontFamily: 'monospace' },
        title: 'Cycle PNG export resolution scale (1x / 2x / 3x)',
        onclick: () => {
          const scales = [1, 2, 3];
          const cur = this.prefs.exportScale || 2;
          const next = scales[(scales.indexOf(cur) + 1) % scales.length];
          this.prefs.exportScale = next;
          this._saveStudioPrefs();
          this.exportScaleBtn.textContent = `${next}x`;
          this.showToast(`Export Resolution: ${next}x PNG`);
        }
      }, `${this.prefs.exportScale || 2}x`);

      const topBar = makeElement('div', { className: 'qms-topbar' }, [
        makeElement('div', { className: 'qms-group' }, [
          makeElement('div', { className: 'qms-brand' }, [
            makeElement('span', {}, '✨'),
            makeElement('strong', {}, 'QuoraToys')
          ]),
          toolGroup,
          makeElement('button', {
            className: 'qms-btn',
            title: 'Choose image(s) from disk',
            onclick: () => this.fileInput.click()
          }, '📁 Add Image'),
          makeElement('button', {
            className: 'qms-btn',
            title: 'Paste image from clipboard [Ctrl+V]',
            onclick: () => this._pasteFromClipboardButton()
          }, '📥 Paste'),
          this.undoBtn,
          this.zoomBtn
        ]),
        makeElement('div', { className: 'qms-group' }, [
          bgGroup,
          this.layersBtn,
          this.shadowToggleBtn
        ]),
        makeElement('div', { className: 'qms-group' }, [
          this.cropExportBtn,
          this.exportScaleBtn,
          makeElement('button', {
            className: 'qms-btn primary',
            title: 'Copy composite PNG to clipboard [Ctrl+C]',
            onclick: (e) => this._copyCompositeToClipboard(e.currentTarget)
          }, '📋 Copy PNG'),
          makeElement('button', {
            className: 'qms-btn',
            title: 'Download PNG file',
            onclick: () => this._downloadCompositePng()
          }, '💾'),
          makeElement('button', {
            className: 'qms-btn',
            style: { color: '#38bdf8' },
            title: 'Open Spot-the-Difference Comparator',
            onclick: () => this._openSpotDiff()
          }, '🧩 Spot Diff'),
          makeElement('button', {
            className: 'qms-btn qms-legacy-btn',
            title: 'Open the full legacy studio UI',
            onclick: () => this._openLegacyUi()
          }, '🎛️ Legacy / Full UI'),
          makeElement('button', {
            className: 'qms-btn',
            title: 'Open Living Docs & Step-by-Step Plan',
            onclick: () => {
              if (globalThis._quoraToysAppInstance?.openDocsView) {
                globalThis._quoraToysAppInstance.openDocsView('studio');
              } else {
                window.open('documentation.html', '_blank');
              }
            }
          }, '📖 Docs')
        ])
      ]);

      this.stageLayer = makeElement('div', { className: 'qms-stage' });

      this.svgDefs = makeElement('svg:defs');
      this.glowLayer = makeElement('svg:g', { className: 'qms-glow-layer', style: { pointerEvents: 'none' } });
      this.shadowLayer = makeElement('svg:g', { className: 'qms-shadow-layer', style: { pointerEvents: 'none' } });
      this.strokeLayer = makeElement('svg:g', { className: 'qms-stroke-layer' });
      this.textLayer = makeElement('svg:g', { className: 'qms-text-layer' });
      this.controlsLayer = makeElement('svg:g', { className: 'qms-controls-layer' });
      this.transientLayer = makeElement('svg:g', { className: 'qms-transient-layer', style: { pointerEvents: 'none' } });

      this.svgSurface = makeElement('svg:svg', {
        className: 'qms-svg-surface',
        style: { zIndex: '9000' }
      }, [
        this.svgDefs,
        this.controlsLayer,
        this.transientLayer
      ]);
      this._syncSvgFilters();

      this.zoomScaffold = makeElement('div', { className: 'qms-zoom-scaffold' }, [
        this.stageLayer,
        this.svgSurface
      ]);

      this.floatingHeaderHost = makeElement('div', { className: 'qms-floating-host' });
      this.pickHudHost = makeElement('div', { className: 'qms-pick-hud-host' });
      this.drawInspectorBar = makeElement('div', { className: 'qms-draw-bar' });
      this.toastEl = makeElement('div', { className: 'qms-toast' });
      this.emptyStateEl = this._buildEmptyState();

      this.viewport = makeElement('div', { className: 'qms-viewport' }, [
        this.zoomScaffold,
        this.emptyStateEl,
        this.floatingHeaderHost,
        this.pickHudHost,
        this.drawInspectorBar,
        this.toastEl
      ]);

      this.rootEl = makeElement('div', { className: 'qms-root' }, [
        this.fileInput,
        this.secondBgFileInput,
        topBar,
        this.viewport
      ]);

      container.appendChild(this.rootEl);
      this._bindInteractions();
      this._setPreviewBg(this.previewBg, false);
      this._renderAll();
    }
  _buildEmptyState() {
      return makeElement('div', { className: 'qms-empty' }, [
        makeElement('div', { className: 'qms-empty-card' }, [
          makeElement('div', { className: 'qms-empty-icon' }, '🖼️'),
          makeElement('h2', { className: 'qms-empty-title' }, 'Drop an Image or Press Ctrl+V'),
          makeElement('p', { className: 'qms-empty-sub' },
            'Resize or drop multiple images freely. Select any image to strip a 2nd background in one step, or strip a single hue to transparency for instant recoloring.'
          ),
          makeElement('div', { className: 'qms-empty-actions' }, [
            makeElement('button', {
              className: 'qms-btn primary',
              style: { padding: '8px 16px', fontSize: '12.5px' },
              onclick: () => this.fileInput.click()
            }, '📁 Choose Image'),
            makeElement('button', {
              className: 'qms-btn',
              style: { padding: '8px 14px', fontSize: '12.5px' },
              onclick: () => this._pasteFromClipboardButton()
            }, '📥 Paste Clipboard'),
            makeElement('button', {
              className: 'qms-btn',
              style: { padding: '8px 14px', fontSize: '12.5px', color: '#00f2fe', borderColor: 'rgba(0,242,254,0.4)' },
              onclick: () => this._loadTwoBackgroundDemo()
            }, '🧪 Try 2-BG Demo'),
            makeElement('button', {
              className: 'qms-btn',
              style: { padding: '8px 14px', fontSize: '12.5px', color: '#c084fc', borderColor: 'rgba(192,132,252,0.45)' },
              onclick: () => this._loadHueDemo()
            }, '🎨 Hue Demo')
          ])
        ])
      ]);
    }

  _setPreviewBg(mode, persist = true) {
      this.previewBg = (mode === 'color') ? 'color' : 'alpha';

      if (this.alphaMainBtn) this.alphaMainBtn.classList.toggle('active', this.previewBg === 'alpha');
      if (this.alphaCaretBtn) this.alphaCaretBtn.classList.toggle('active', this.previewBg === 'alpha');
      if (this.colorMainBtn) this.colorMainBtn.classList.toggle('active', this.previewBg === 'color');

      if (this.previewBg === 'alpha' && this.prefs.alphaAnimEnabled && (this.prefs.alphaPulseSize || this.prefs.alphaOrbit)) {
        this._startAlphaAnimLoop();
      } else {
        this._stopAlphaAnimLoop();
      }

      this._updateBackdropRender();
      if (persist) this._saveStudioPrefs();
    }

  _pushHistory(label = 'Edit') {
      this._syncZOrder();
      this.history.push({
        label,
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => this._clonePlateForSnapshot(p)),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      });
      if (this.history.length > this._maxHistory) this.history.shift();
      if (this.undoBtn) this.undoBtn.disabled = false;
    }

  undo() {
      if (this.history.length === 0) return false;
      const prev = this.history.pop();
      this.plates = prev.plates.map(p => this._clonePlateForSnapshot(p));
      this.annotations = (prev.annotations || []).map(a => this._cloneAnnotation(a));
      this.zOrder = (prev.zOrder || []).map(z => ({ ...z }));
      this._syncZOrder();
      this.selectedId = prev.selectedId;
      this.selectedAnnId = prev.selectedAnnId || null;
      this.activeKnotIdx = prev.activeKnotIdx || 0;
      if (this.undoBtn) this.undoBtn.disabled = this.history.length === 0;
      this._closePopover();
      this._renderAll();
      this.showToast(`↺ Undid ${prev.label}`);
      return true;
    }
  getSelectedPlate() {
    if (!this.selectedId) return null;
    return this.plates.find(p => p.id === this.selectedId) || null;
  }

  selectPlate(plate) {
    const nextId = plate ? plate.id : null;
    if (this.selectedId === nextId) return;
    this.selectedId = nextId;
    this._closePopover();
    this._renderAll();
  }

  addImagePlate(img, worldX = null, worldY = null) {
      if (!img) return null;
      this._pushHistory('Add Image');

      const natW = img.naturalWidth || img.width || 400;
      const natH = img.naturalHeight || img.height || 300;
      const { dispW, dispH } = this._computeSmartDisplaySize(natW, natH);

      const pt = (worldX !== null && worldY !== null)
        ? this._findNonOverlappingOrigin(dispW, dispH, { x: worldX, y: worldY })
        : this._findNonOverlappingOrigin(dispW, dispH, null);

      const plate = {
        id: 'plate_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        img,
        originalImg: img,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        width: dispW,
        height: dispH,
        aspect: dispW / Math.max(1, dispH),
        hasAlpha: false,
        showMask: false,
        garbageMask: null,
        mattingInfo: null
      };

      this.plates.push(plate);
      this.zOrder.push({ kind: 'plate', id: plate.id });
      this.selectedId = plate.id;
      this.selectedAnnId = null;
      this._renderAll();
      this.showToast(`Added image (${natW}×${natH}px)`);
      return plate;
    }

  _renderAll() {
      this._syncZOrder();
      this.stageLayer.innerHTML = '';
      this.controlsLayer.innerHTML = '';
      this._renderedBands = [];

      const hasContent = this.plates.length > 0 || (this.annotations && this.annotations.length > 0);
      this.emptyStateEl.style.display = hasContent ? 'none' : 'flex';

      const inv = 1 / (this.zoom || 1.0);
      const useShadow = Boolean(this.prefs?.showPlateShadow);
      const plateById = new Map(this.plates.map(p => [p.id, p]));
      const annById = new Map((this.annotations || []).map(a => [a.id, a]));

      let curBandAnns = [];
      let curBandStartIdx = 0;

      const flushAnnBand = () => {
        if (curBandAnns.length === 0) return;
        const bandSvg = this._createVectorBandSvg(curBandAnns, (curBandStartIdx + 1) * 10, this.activeTool === 'select');
        this.stageLayer.appendChild(bandSvg);
        this._renderedBands.push({ svg: bandSvg, anns: [...curBandAnns] });
        curBandAnns = [];
      };

      this.zOrder.forEach((entry, zIdx) => {
        if (entry.kind === 'ann') {
          const ann = annById.get(entry.id);
          if (ann && !ann._hidden) {
            if (curBandAnns.length === 0) curBandStartIdx = zIdx;
            curBandAnns.push(ann);
          }
          return;
        }

        flushAnnBand();
        const plate = plateById.get(entry.id);
        if (!plate || plate._hidden) return;

        const isSelected = plate.id === this.selectedId;
        const isPicking = this._pickPlateId === plate.id;
        const isBrushing = this._brushPlateId === plate.id;
        const maskCanvasToShow = (plate.showMask && plate.garbageMask?.canvas)
          ? plate.garbageMask.canvas
          : (this._maskOverlayPlateId === plate.id ? plate._maskPreviewCanvas : null);

        const box = makeElement('div', {
          className: `qms-plate ${isSelected ? 'selected' : ''} ${useShadow ? 'with-shadow' : ''}`,
          'data-plate-id': plate.id,
          style: {
            left: `${plate.x}px`,
            top: `${plate.y}px`,
            width: `${plate.width}px`,
            height: `${plate.height}px`,
            zIndex: String((zIdx + 1) * 10),
            backgroundColor: (plate.backdropFill && !plate._lastHueOutputCanvas) ? plate.backdropFill : 'transparent',
            pointerEvents: 'none',
            outline: isSelected
              ? `${(2 * inv).toFixed(2)}px solid ${isBrushing ? '#f59e0b' : (isPicking ? '#ffd700' : '#00f2fe')}`
              : 'none'
          }
        });

        const mediaEl = this._makeMediaElement(plate.img);
        mediaEl.className = 'qms-plate-media';
        plate._liveMediaEl = mediaEl;
        box.appendChild(mediaEl);

        if (maskCanvasToShow) {
          const maskEl = this._makeMediaElement(maskCanvasToShow);
          maskEl.className = 'qms-plate-mask-overlay';
          plate._liveMaskEl = maskEl;
          box.appendChild(maskEl);
        } else {
          plate._liveMaskEl = null;
        }

        if (isSelected && !isBrushing && !isPicking && this.activeTool === 'select') {
          const gSize = Math.max(8, 11 * inv);
          const half = gSize / 2;
          [
            { id: 'nw', left: -half, top: -half, cursor: 'nwse-resize' },
            { id: 'ne', left: plate.width - half, top: -half, cursor: 'nesw-resize' },
            { id: 'se', left: plate.width - half, top: plate.height - half, cursor: 'nwse-resize' },
            { id: 'sw', left: -half, top: plate.height - half, cursor: 'nesw-resize' }
          ].forEach(c => {
            const grip = makeElement('div', {
              className: 'qms-grip',
              style: {
                left: `${c.left}px`,
                top: `${c.top}px`,
                width: `${gSize}px`,
                height: `${gSize}px`,
                borderWidth: `${Math.max(1, 1.6 * inv)}px`,
                cursor: c.cursor,
                pointerEvents: 'auto'
              },
              title: 'Drag to resize (hold Shift for free aspect)',
              onmousedown: (e) => {
                e.stopPropagation();
                this._closePopover();
                this._startResizePlate(plate, c.id, e);
              }
            });
            box.appendChild(grip);
          });
        }

        this.stageLayer.appendChild(box);
      });

      flushAnnBand();

      const selAnn = this._getSelectedAnnotation();
      if (selAnn && !selAnn._hidden && selAnn.type === 'curve') {
        this._renderCurveControls(selAnn, inv);
        if (!selAnn.text?.trim() && !selAnn._isEditingText) {
          this._renderCurveGhostNote(selAnn);
        }
      }

      this._renderFloatingHeader();
      if (typeof this._renderExportCropOverlay === 'function') this._renderExportCropOverlay();
      if (typeof this._renderPickGuidanceHud === 'function') this._renderPickGuidanceHud();
      if (typeof this._renderContextualDrawBar === 'function') this._renderContextualDrawBar();
      if (this._refreshLayersPanel) this._refreshLayersPanel();
    }
  _makeMediaElement(imgOrCanvas) {
    if (imgOrCanvas instanceof HTMLCanvasElement) {
      const clone = document.createElement('canvas');
      clone.width = imgOrCanvas.width;
      clone.height = imgOrCanvas.height;
      clone.getContext('2d').drawImage(imgOrCanvas, 0, 0);
      clone.draggable = false;
      return clone;
    }
    const img = document.createElement('img');
    img.src = imgOrCanvas.src;
    img.draggable = false;
    return img;
  }

  _renderFloatingHeader() {
      this.floatingHeaderHost.innerHTML = '';
      const plate = this.getSelectedPlate();
      if (!plate) return;

      const natW = plate.img.naturalWidth || plate.img.width || plate.width;
      const natH = plate.img.naturalHeight || plate.img.height || plate.height;

      const pairBtn = makeElement('button', {
        className: 'qms-hdr-btn qms-drop-target-btn',
        title: 'Drop or pick a matching-size image for 2-BG Knockout or Garbage Mask',
        onclick: (e) => {
          e.stopPropagation();
          this._handlePairMaskButtonClick(plate, pairBtn);
        }
      }, '🪄 Pair / Mask');

      pairBtn.addEventListener('dragenter', (e) => { e.preventDefault(); e.stopPropagation(); pairBtn.classList.add('drag-over'); });
      pairBtn.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); pairBtn.classList.add('drag-over'); });
      pairBtn.addEventListener('dragleave', (e) => { e.preventDefault(); e.stopPropagation(); pairBtn.classList.remove('drag-over'); });
      pairBtn.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        pairBtn.classList.remove('drag-over');
        this._extractImageFromDataTransfer(e.dataTransfer, (img) => {
          this._handleSuppliedPairImage(plate, img, pairBtn);
        });
      });

      const maskGroup = plate.garbageMask ? makeElement('div', { className: 'qms-plate-bg-group' }, [
        makeElement('button', {
          className: 'qms-hdr-btn qms-mask-active-btn',
          title: 'Garbage Mask options (Invert, Color, Draw, Clear)',
          onclick: (e) => {
            e.stopPropagation();
            this._openGarbageMaskPopover(plate, e.currentTarget);
          }
        }, '🎭 Mask'),
        makeElement('button', {
          className: `qms-hdr-btn qms-mask-eye-btn ${plate.showMask ? 'active' : ''}`,
          title: plate.showMask ? 'Hide Garbage Mask overlay' : 'Show Garbage Mask overlay',
          onclick: (e) => {
            e.stopPropagation();
            plate.showMask = !plate.showMask;
            this._renderAll();
          }
        }, plate.showMask ? '👁️' : '🙈')
      ]) : null;

      const hueBtn = makeElement('button', {
        className: `qms-hdr-btn qms-hue-btn ${(this._huePickPlateId === plate.id || (this._pickMode === 'hue' && this._pickPlateId === plate.id)) ? 'active' : ''}`,
        title: 'Click a hue on the image to strip it to transparency or color-shift it (blocked by Garbage Mask)',
        onclick: (e) => {
          e.stopPropagation();
          this._handleHueAlphaButtonClick(plate, hueBtn);
        }
      }, '🎨 Hue → Alpha');

      const brushBtn = makeElement('button', {
        className: `qms-hdr-btn qms-brush-btn ${this._brushPlateId === plate.id ? 'active' : ''}`,
        title: 'Soft Brush — paint image transparency or paint/erase the Garbage Mask layer',
        onclick: (e) => {
          e.stopPropagation();
          this._handleSoftBrushButtonClick(plate, brushBtn);
        }
      }, '🧹 Soft Brush');

      const plateBgBtn = makeElement('button', {
        className: `qms-hdr-btn qms-plate-bg-btn ${plate.backdropFill ? 'has-color' : ''}`,
        title: 'Per-image background / Hue-Shift target color — click to open Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          this._colorPicker.openSmartPicker(plateBgBtn, plate.backdropFill || 'rgb(2, 132, 199)', (newCol) => {
            this._setPlateBackdropFill(plate, this._colorToHex(newCol));
          });
        }
      }, [
        makeElement('span', {
          className: `qms-plate-bg-chip ${plate.backdropFill ? '' : 'is-alpha'}`,
          style: plate.backdropFill ? { background: plate.backdropFill } : {}
        }),
        makeElement('span', {}, 'BG')
      ]);

      const plateBgClearBtn = plate.backdropFill ? makeElement('button', {
        className: 'qms-hdr-btn qms-plate-bg-clear',
        title: 'Clear per-image background back to transparent',
        onclick: (e) => {
          e.stopPropagation();
          this._setPlateBackdropFill(plate, null);
          this.showToast('🏁 Image background cleared to transparent');
        }
      }, '×') : null;

      const showReorder = (this.zOrder?.length || 0) > 1;
      const zIdx = showReorder ? this.zOrder.findIndex(z => z.kind === 'plate' && z.id === plate.id) : -1;
      const atTop = zIdx >= this.zOrder.length - 1;
      const atBot = zIdx <= 0;
      const reorderGroup = showReorder ? makeElement('div', { className: 'qms-plate-bg-group' }, [
        makeElement('span', {
          style: { fontSize: '10px', fontFamily: 'monospace', color: '#00e676', padding: '0 4px', fontWeight: '700' },
          title: `Layer ${zIdx + 1} of ${this.zOrder.length}`
        }, `L${zIdx + 1}/${this.zOrder.length}`),
        makeElement('button', {
          className: 'qms-hdr-btn',
          disabled: atTop,
          style: { padding: '3px 6px', opacity: atTop ? '0.35' : '1' },
          title: 'Bring to Front [Ctrl+Shift+]]',
          onclick: (e) => { e.stopPropagation(); this._moveElementZ('plate', plate.id, 'front'); }
        }, '⤒'),
        makeElement('button', {
          className: 'qms-hdr-btn',
          disabled: atTop,
          style: { padding: '3px 6px', opacity: atTop ? '0.35' : '1' },
          title: 'Bring Forward [Ctrl+]]',
          onclick: (e) => { e.stopPropagation(); this._moveElementZ('plate', plate.id, 1); }
        }, '▲'),
        makeElement('button', {
          className: 'qms-hdr-btn',
          disabled: atBot,
          style: { padding: '3px 6px', opacity: atBot ? '0.35' : '1' },
          title: 'Send Backward [Ctrl+[]',
          onclick: (e) => { e.stopPropagation(); this._moveElementZ('plate', plate.id, -1); }
        }, '▼'),
        makeElement('button', {
          className: 'qms-hdr-btn',
          disabled: atBot,
          style: { padding: '3px 6px', opacity: atBot ? '0.35' : '1' },
          title: 'Send to Back [Ctrl+Shift+[]',
          onclick: (e) => { e.stopPropagation(); this._moveElementZ('plate', plate.id, 'back'); }
        }, '⤓')
      ]) : null;

      const headerPill = makeElement('div', {
        className: 'qms-plate-header',
        onmousedown: (e) => e.stopPropagation()
      }, [
        makeElement('span', { className: 'qms-dim-badge', title: 'Native pixel resolution' }, `${natW}×${natH}`),
        reorderGroup,
        makeElement('div', { className: 'qms-plate-bg-group' }, [plateBgBtn, plateBgClearBtn].filter(Boolean)),
        pairBtn,
        maskGroup,
        hueBtn,
        brushBtn,
        makeElement('button', {
          className: 'qms-hdr-btn',
          style: { color: '#38bdf8' },
          title: 'Crop image plate to a sub-rectangle',
          onclick: (e) => { e.stopPropagation(); this._startPlateCrop(plate); }
        }, '✂️ Crop'),
        makeElement('button', {
          className: 'qms-hdr-btn',
          style: { color: '#00f2fe' },
          title: 'Duplicate image plate',
          onclick: (e) => { e.stopPropagation(); this._clonePlate(plate); }
        }, '⧉ Clone'),
        (plate.hasAlpha || plate.backdropFill || plate.garbageMask) ? makeElement('button', {
          className: 'qms-hdr-btn',
          style: { color: '#ffd700' },
          title: 'Restore original image & clear mask',
          onclick: (e) => {
            e.stopPropagation();
            this._closePopover();
            this._pushHistory('Revert Image');
            plate.img = plate.originalImg;
            plate.hasAlpha = false;
            plate.mattingInfo = null;
            plate.hueInfo = null;
            plate.backdropFill = null;
            plate.garbageMask = null;
            plate.showMask = false;
            plate._hueBaseImg = null;
            plate._hueBaseData = null;
            plate._lastHueOutputCanvas = null;
            plate._maskImg = null;
            plate._maskData = null;
            plate._maskPreviewCanvas = null;
            this._renderAll();
            this.showToast('↺ Restored original image');
          }
        }, '↺ Revert') : null,
        makeElement('button', {
          className: 'qms-hdr-btn',
          style: { color: '#00e676' },
          title: 'Copy this image directly to clipboard',
          onclick: (e) => {
            e.stopPropagation();
            this._copySinglePlateToClipboard(plate, e.currentTarget);
          }
        }, '📋 Copy'),
        makeElement('button', {
          className: 'qms-hdr-btn',
          style: { color: '#ff7b72', padding: '3px 7px' },
          title: 'Remove image [Del]',
          onclick: (e) => {
            e.stopPropagation();
            this._deleteSelectedPlate();
          }
        }, '✕')
      ].filter(Boolean));

      this.floatingHeaderHost.appendChild(headerPill);
      this._positionFloatingHeader(plate, headerPill);
    }
  _positionFloatingHeader(plate, headerPill) {
    if (!plate || !headerPill || !this.viewport) return;
    const vpW = this.viewport.clientWidth || 800;
    const vpH = this.viewport.clientHeight || 500;
    const screenLeft = plate.x * this.zoom + this.panX;
    const screenTop = plate.y * this.zoom + this.panY;

    const pillW = headerPill.offsetWidth || 260;
    const pillH = headerPill.offsetHeight || 32;
    const pad = 8;

    // Preferred: directly above the image; clamped cleanly inside the viewport so it NEVER goes off-screen!
    let top = screenTop - pillH - 8;
    if (top < pad) {
      top = Math.max(pad, Math.min(vpH - pillH - pad, screenTop + 8));
    } else if (top > vpH - pillH - pad) {
      top = vpH - pillH - pad;
    }

    const left = Math.max(pad, Math.min(vpW - pillW - pad, screenLeft));
    headerPill.style.left = `${Math.round(left)}px`;
    headerPill.style.top = `${Math.round(top)}px`;
  }

  async _handleSecondBgButtonClick(plate, anchorBtn) {
    if (this._activePopover) {
      this._closePopover();
      return;
    }

    let clipboardImg = null;
    try {
      if (navigator.clipboard && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const imgType = item.types.find(t => t.startsWith('image/'));
          if (imgType) {
            const blob = await item.getType(imgType);
            clipboardImg = await this._blobToImage(blob);
            break;
          }
        }
      }
    } catch (err) {
      // Clipboard permission unavailable or empty
    }

    const otherPlates = this.plates.filter(p => p.id !== plate.id);

    // If neither clipboard image nor another canvas image is available, go straight to disk picker
    if (!clipboardImg && otherPlates.length === 0) {
      this._pendingSecondBgPlate = plate;
      this.secondBgFileInput.click();
      return;
    }

    this._openSecondBgPopover(plate, anchorBtn, clipboardImg, otherPlates);
  }

  _openSecondBgPopover(plate, anchorBtn, clipboardImg, otherPlates) {
    this._closePopover();

    const pop = makeElement('div', {
      className: 'qms-popover',
      onmousedown: (e) => e.stopPropagation()
    });

    pop.appendChild(makeElement('div', { className: 'qms-pop-title' }, 'Select 2nd Background Image'));

    if (clipboardImg) {
      const cw = clipboardImg.naturalWidth || clipboardImg.width;
      const ch = clipboardImg.naturalHeight || clipboardImg.height;
      const clipRow = makeElement('button', {
        className: 'qms-pop-option',
        onclick: () => {
          this._closePopover();
          this._applyDualKnockout(plate, clipboardImg);
        }
      }, [
        makeElement('img', { src: clipboardImg.src, className: 'qms-pop-thumb' }),
        makeElement('div', { className: 'qms-pop-meta' }, [
          makeElement('strong', { style: { color: '#00e676' } }, '📋 Use Clipboard Image'),
          makeElement('span', {}, `${cw}×${ch}px • 1-Click Knockout`)
        ])
      ]);
      pop.appendChild(clipRow);
    }

    otherPlates.forEach((other, idx) => {
      const srcImg = other.originalImg || other.img;
      const thumbSrc = (srcImg instanceof HTMLCanvasElement) ? srcImg.toDataURL() : srcImg.src;
      const ow = srcImg.naturalWidth || srcImg.width;
      const oh = srcImg.naturalHeight || srcImg.height;
      pop.appendChild(makeElement('button', {
        className: 'qms-pop-option',
        onclick: () => {
          this._closePopover();
          this._applyDualKnockout(plate, srcImg);
        }
      }, [
        makeElement('img', { src: thumbSrc, className: 'qms-pop-thumb' }),
        makeElement('div', { className: 'qms-pop-meta' }, [
          makeElement('strong', { style: { color: '#00f2fe' } }, `🖼️ Use Canvas Image #${idx + 1}`),
          makeElement('span', {}, `${ow}×${oh}px • Pair & Strip BG`)
        ])
      ]));
    });

    pop.appendChild(makeElement('button', {
      className: 'qms-pop-disk-btn',
      onclick: () => {
        this._closePopover();
        this._pendingSecondBgPlate = plate;
        this.secondBgFileInput.click();
      }
    }, '📁 Choose Image from Disk...'));

    this.viewport.appendChild(pop);
    this._activePopover = pop;

    const vpRect = this.viewport.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    const popW = pop.offsetWidth || 250;
    const popH = pop.offsetHeight || 150;

    let left = btnRect.left - vpRect.left;
    let top = btnRect.bottom - vpRect.top + 6;
    if (left + popW > vpRect.width - 10) left = Math.max(10, vpRect.width - popW - 10);
    if (top + popH > vpRect.height - 10) top = Math.max(10, btnRect.top - vpRect.top - popH - 6);

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    this._onPopOutside = (ev) => {
      if (this._activePopover && !this._activePopover.contains(ev.target) && ev.target !== anchorBtn) {
        this._closePopover();
      }
    };
    setTimeout(() => window.addEventListener('mousedown', this._onPopOutside), 20);
  }

  _closePopover() {
      const hadInteractiveMode = Boolean(
        this._huePickPlateId || this._brushPlateId || this._pickMode || this._maskOverlayPlateId
      );
      this._huePickPlateId = null;
      this._huePopoverControls = null;
      this._brushPlateId = null;
      this._brushPopoverControls = null;
      this._pickMode = null;
      this._pickPlateId = null;
      this._pickAnchorBtn = null;
      this._maskOverlayPlateId = null;
      this._hideBrushReticle();
      this._hideColorLoupe();

      if (this._activePopover) {
        this._activePopover.remove();
        this._activePopover = null;
      }
      if (this._onPopOutside) {
        window.removeEventListener('mousedown', this._onPopOutside);
        this._onPopOutside = null;
      }
      if (hadInteractiveMode) {
        this._renderAll();
      }
    }

  _applyDualKnockout(plate, secondImg) {
      if (!plate || !secondImg) return;
      const baseImg = plate.originalImg || plate.img;
      const w = baseImg.naturalWidth || baseImg.width;
      const h = baseImg.naturalHeight || baseImg.height;
      if (!w || !h) return;

      const c1 = document.createElement('canvas');
      c1.width = w;
      c1.height = h;
      const ctx1 = c1.getContext('2d', { willReadFrequently: true });
      ctx1.drawImage(baseImg, 0, 0, w, h);
      const d1 = ctx1.getImageData(0, 0, w, h).data;

      const c2 = document.createElement('canvas');
      c2.width = w;
      c2.height = h;
      const ctx2 = c2.getContext('2d', { willReadFrequently: true });
      ctx2.drawImage(secondImg, 0, 0, w, h);
      const d2 = ctx2.getImageData(0, 0, w, h).data;

      const est = this._estimateBackgroundPair(d1, d2, w, h);
      const { b1, b2, deltaMag, cornerField } = est;
      if (deltaMag < 18) {
        this.showToast('⚠️ Both backgrounds look identical — use two different BG colors (e.g. white + black or gray)');
        return;
      }

      const neutralWeight = (bg) => {
        const mx = Math.max(bg[0], bg[1], bg[2]);
        const mn = Math.min(bg[0], bg[1], bg[2]);
        return 1 / (1 + (mx - mn) / 45);
      };
      const nw1 = neutralWeight(b1);
      const nw2 = neutralWeight(b2);

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      const outImgData = outCtx.createImageData(w, h);
      const out = outImgData.data;

      const bilerp = (tl, tr, bl, br, u, v) => {
        const top = tl * (1 - u) + tr * u;
        const bot = bl * (1 - u) + br * u;
        return top * (1 - v) + bot * v;
      };

      const invW = 1 / Math.max(1, w - 1);
      const invH = 1 / Math.max(1, h - 1);
      const constDbR = b1[0] - b2[0];
      const constDbG = b1[1] - b2[1];
      const constDbB = b1[2] - b2[2];
      const constDbLenSq = constDbR * constDbR + constDbG * constDbG + constDbB * constDbB;

      for (let y = 0; y < h; y++) {
        const v = y * invH;
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const r1 = d1[idx], g1 = d1[idx + 1], b1p = d1[idx + 2], a1 = d1[idx + 3];
          const r2 = d2[idx], g2 = d2[idx + 1], b2p = d2[idx + 2], a2 = d2[idx + 3];

          if (a1 < 10 && a2 < 10) {
            out[idx + 3] = 0;
            continue;
          }

          let lb1R = b1[0], lb1G = b1[1], lb1B = b1[2];
          let lb2R = b2[0], lb2G = b2[1], lb2B = b2[2];
          if (cornerField) {
            const u = x * invW;
            lb1R = bilerp(cornerField.c1[0][0], cornerField.c1[1][0], cornerField.c1[2][0], cornerField.c1[3][0], u, v);
            lb1G = bilerp(cornerField.c1[0][1], cornerField.c1[1][1], cornerField.c1[2][1], cornerField.c1[3][1], u, v);
            lb1B = bilerp(cornerField.c1[0][2], cornerField.c1[1][2], cornerField.c1[2][2], cornerField.c1[3][2], u, v);
            lb2R = bilerp(cornerField.c2[0][0], cornerField.c2[1][0], cornerField.c2[2][0], cornerField.c2[3][0], u, v);
            lb2G = bilerp(cornerField.c2[0][1], cornerField.c2[1][1], cornerField.c2[2][1], cornerField.c2[3][1], u, v);
            lb2B = bilerp(cornerField.c2[0][2], cornerField.c2[1][2], cornerField.c2[2][2], cornerField.c2[3][2], u, v);
          }

          const dbR = lb1R - lb2R;
          const dbG = lb1G - lb2G;
          const dbB = lb1B - lb2B;
          const dbLenSq = Math.max(constDbLenSq * 0.25, dbR * dbR + dbG * dbG + dbB * dbB);
          const dbLen = Math.sqrt(dbLenSq);

          const diR = r1 - r2;
          const diG = g1 - g2;
          const diB = b1p - b2p;

          let oneMinusAlpha = (diR * dbR + diG * dbG + diB * dbB) / dbLenSq;
          if (oneMinusAlpha < 0) oneMinusAlpha = 0;
          if (oneMinusAlpha > 1) oneMinusAlpha = 1;

          const perpR = diR - oneMinusAlpha * dbR;
          const perpG = diG - oneMinusAlpha * dbG;
          const perpB = diB - oneMinusAlpha * dbB;
          const perpMag = Math.sqrt(perpR * perpR + perpG * perpG + perpB * perpB);

          const distB1 = Math.hypot(r1 - lb1R, g1 - lb1G, b1p - lb1B);
          const distB2 = Math.hypot(r2 - lb2R, g2 - lb2G, b2p - lb2B);

          // Ensure 100% full alpha = 0 in background regions despite minor AI vignette or compression noise
          const perpBgTol = Math.max(28, dbLen * 0.16);
          if (distB1 < 14 && distB2 < 14) {
            oneMinusAlpha = 1.0;
          } else if (oneMinusAlpha >= 0.90 && perpMag < perpBgTol) {
            oneMinusAlpha = 1.0;
          } else if (oneMinusAlpha < 0.04) {
            oneMinusAlpha = 0.0;
          } else if (oneMinusAlpha < 0.85 && perpMag > 24) {
            const penalty = Math.max(0, 1 - (perpMag - 24) / Math.max(40, dbLen * 0.35));
            oneMinusAlpha *= penalty;
          }

          const alpha = Math.max(0, Math.min(1, 1 - oneMinusAlpha));
          const alphaByte = Math.round(alpha * 255);
          if (alphaByte <= 12) {
            out[idx] = 0;
            out[idx + 1] = 0;
            out[idx + 2] = 0;
            out[idx + 3] = 0;
            continue;
          }

          if (alphaByte >= 246) {
            const wSum = nw1 + nw2;
            out[idx] = Math.round((r1 * nw1 + r2 * nw2) / wSum);
            out[idx + 1] = Math.round((g1 * nw1 + g2 * nw2) / wSum);
            out[idx + 2] = Math.round((b1p * nw1 + b2p * nw2) / wSum);
            out[idx + 3] = 255;
            continue;
          }

          const oma = 1 - alpha;
          const f1R = (r1 - oma * lb1R) / alpha;
          const f1G = (g1 - oma * lb1G) / alpha;
          const f1B = (b1p - oma * lb1B) / alpha;

          const f2R = (r2 - oma * lb2R) / alpha;
          const f2G = (g2 - oma * lb2G) / alpha;
          const f2B = (b2p - oma * lb2B) / alpha;

          const clipMargin1 = Math.min(Math.min(r1, g1, b1p), 255 - Math.max(r1, g1, b1p)) + 8;
          const clipMargin2 = Math.min(Math.min(r2, g2, b2p), 255 - Math.max(r2, g2, b2p)) + 8;
          const w1 = clipMargin1 * nw1;
          const w2 = clipMargin2 * nw2;
          const wSum = Math.max(1e-4, w1 + w2);

          out[idx] = Math.max(0, Math.min(255, Math.round((f1R * w1 + f2R * w2) / wSum)));
          out[idx + 1] = Math.max(0, Math.min(255, Math.round((f1G * w1 + f2G * w2) / wSum)));
          out[idx + 2] = Math.max(0, Math.min(255, Math.round((f1B * w1 + f2B * w2) / wSum)));
          out[idx + 3] = alphaByte;
        }
      }

      outCtx.putImageData(outImgData, 0, 0);

      this._pushHistory('Background Removal');
      plate.img = outCanvas;
      plate.hasAlpha = true;
      plate.mattingInfo = { b1, b2 };
      this._renderAll();

      const rgbFmt = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
      this.showToast(`✨ Background removed (${rgbFmt(b1)} vs ${rgbFmt(b2)})`);
    }

  _estimateBackgroundPair(d1, d2, w, h) {
      const patchSize = Math.max(4, Math.min(10, Math.floor(Math.min(w, h) * 0.04)));
      const inset = 2;
      const anchors = [
        [inset, inset],
        [Math.max(0, w - patchSize - inset), inset],
        [inset, Math.max(0, h - patchSize - inset)],
        [Math.max(0, w - patchSize - inset), Math.max(0, h - patchSize - inset)],
        [Math.floor((w - patchSize) / 2), inset],
        [Math.floor((w - patchSize) / 2), Math.max(0, h - patchSize - inset)],
        [inset, Math.floor((h - patchSize) / 2)],
        [Math.max(0, w - patchSize - inset), Math.floor((h - patchSize) / 2)]
      ];

      const median = (arr) => {
        const s = arr.slice().sort((a, b) => a - b);
        return s[Math.floor(s.length / 2)] || 0;
      };

      const patches = anchors.map(([ax, ay], idx) => {
        const r1 = [], g1 = [], b1 = [], r2 = [], g2 = [], b2 = [];
        for (let py = ay; py < Math.min(h, ay + patchSize); py++) {
          for (let px = ax; px < Math.min(w, ax + patchSize); px++) {
            const pIdx = (py * w + px) * 4;
            r1.push(d1[pIdx]); g1.push(d1[pIdx + 1]); b1.push(d1[pIdx + 2]);
            r2.push(d2[pIdx]); g2.push(d2[pIdx + 1]); b2.push(d2[pIdx + 2]);
          }
        }
        const c1 = [median(r1), median(g1), median(b1)];
        const c2 = [median(r2), median(g2), median(b2)];
        const delta = [c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]];
        const mag = Math.hypot(delta[0], delta[1], delta[2]);
        return { idx, c1, c2, delta, mag };
      });

      let bestCluster = [patches[0]];
      let bestScore = -1;

      patches.forEach((seed) => {
        if (seed.mag < 15) return;
        const members = patches.filter(p =>
          Math.hypot(p.c1[0] - seed.c1[0], p.c1[1] - seed.c1[1], p.c1[2] - seed.c1[2]) < 36 &&
          Math.hypot(p.c2[0] - seed.c2[0], p.c2[1] - seed.c2[1], p.c2[2] - seed.c2[2]) < 36
        );
        const score = members.length * 1000 + seed.mag;
        if (score > bestScore) {
          bestScore = score;
          bestCluster = members;
        }
      });

      const b1 = [
        median(bestCluster.map(p => p.c1[0])),
        median(bestCluster.map(p => p.c1[1])),
        median(bestCluster.map(p => p.c1[2]))
      ];
      const b2 = [
        median(bestCluster.map(p => p.c2[0])),
        median(bestCluster.map(p => p.c2[1])),
        median(bestCluster.map(p => p.c2[2]))
      ];
      const deltaMag = Math.hypot(b1[0] - b2[0], b1[1] - b2[1], b1[2] - b2[2]);

      // If all 4 corners (indices 0,1,2,3) belong to the consensus cluster, enable subtle gradient/vignette compensation
      const clusterIndices = new Set(bestCluster.map(p => p.idx));
      const hasAllCorners = [0, 1, 2, 3].every(i => clusterIndices.has(i));
      const cornerField = hasAllCorners
        ? {
            c1: [patches[0].c1, patches[1].c1, patches[2].c1, patches[3].c1],
            c2: [patches[0].c2, patches[1].c2, patches[2].c2, patches[3].c2]
          }
        : null;

      return { b1, b2, deltaMag, cornerField };
    }
  _startMovePlate(plate, e) {
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = plate.x;
      const origY = plate.y;
      let moved = false;
      let snap = null;

      const onMove = (ev) => {
        const dx = Math.round((ev.clientX - startX) / this.zoom);
        const dy = Math.round((ev.clientY - startY) / this.zoom);
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
          if (this._pickPlateId === plate.id) return; // Lock position during active color-pick click
          moved = true;
          snap = { label: 'Move Image', selectedId: this.selectedId, plates: this.plates.map(p => ({ ...p })) };
        }
        if (!moved) return;
        plate.x = origX + dx;
        plate.y = origY + dy;
        this._renderAll();
      };

      const onUp = (ev) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved && snap) {
          this.history.push(snap);
          if (this.history.length > this._maxHistory) this.history.shift();
          if (this.undoBtn) this.undoBtn.disabled = false;
        } else if (!moved && this._pickPlateId === plate.id) {
          if (this._pickMode === 'hue') {
            this._handleHuePickClick(plate, ev);
          } else if (this._pickMode === 'mask') {
            this._handleMaskPickClick(plate, ev);
          }
        } else if (!moved && this._huePickPlateId === plate.id) {
          this._samplePlateHueAtEvent(plate, ev);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }
  _startResizePlate(plate, cornerId, e) {
    const startX = e.clientX;
    const startY = e.clientY;
    const sw = plate.width;
    const sh = plate.height;
    const px = plate.x;
    const py = plate.y;
    const snap = { label: 'Resize Image', selectedId: this.selectedId, plates: this.plates.map(p => ({ ...p })) };
    let resized = false;

    const onMove = (ev) => {
      const dx = (ev.clientX - startX) / this.zoom;
      const dy = (ev.clientY - startY) / this.zoom;
      if (!resized && Math.hypot(dx, dy) > 2) resized = true;
      if (!resized) return;

      let nw = Math.max(40, Math.round(cornerId.includes('e') ? sw + dx : sw - dx));
      let nh;
      if (ev.shiftKey) {
        nh = Math.max(40, Math.round(cornerId.includes('s') ? sh + dy : sh - dy));
        plate.aspect = nw / nh;
      } else {
        nh = Math.max(30, Math.round(nw / (plate.aspect || (sw / sh))));
      }

      plate.x = cornerId.includes('w') ? px + sw - nw : px;
      plate.y = cornerId.includes('n') ? py + sh - nh : py;
      plate.width = nw;
      plate.height = nh;
      this._renderAll();
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (resized) {
        this.history.push(snap);
        if (this.history.length > this._maxHistory) this.history.shift();
        if (this.undoBtn) this.undoBtn.disabled = false;
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  _deleteSelectedPlate() {
      const plate = this.getSelectedPlate();
      if (!plate) return;
      this._pushHistory('Delete Image');
      this.plates = this.plates.filter(p => p.id !== plate.id);
      this.zOrder = this.zOrder.filter(z => z.id !== plate.id);
      this.selectedId = this.plates.length > 0 ? this.plates[this.plates.length - 1].id : null;
      this._closePopover();
      this._renderAll();
      this.showToast('🗑️ Removed image');
    }
  _applyTransform() {
    this.zoomScaffold.style.transform = `translate3d(${Math.round(this.panX)}px, ${Math.round(this.panY)}px, 0) scale(${this.zoom})`;
    if (this.zoomBtn) this.zoomBtn.textContent = `${Math.round(this.zoom * 100)}%`;
    this._renderAll();
  }

  _bindInteractions() {
      const vpToStage = (ev) => {
        const rect = this.viewport.getBoundingClientRect();
        return [
          (ev.clientX - rect.left - this.panX) / this.zoom,
          (ev.clientY - rect.top - this.panY) / this.zoom
        ];
      };

      const onVpMouseDown = (e) => {
        if (e.target.closest('.qms-plate-header, .qms-popover, .qms-empty-card, .qms-drop-choice-card, .qms-pick-hud, .qms-draw-bar, .qms-inline-editor, .qms-crop-overlay, .qms-grip, .qms-layers-dock, #qms-knot-menu')) return;
        if (this._commitActiveTextEditor) this._commitActiveTextEditor();
        this._closePopover();

        if (e.button === 0 && !this._isSpaceDown) {
          if (this._isDrawingExportCrop) {
            this._startExportCropDraw(e);
            return;
          }
          if (this.activeTool === 'draw') {
            this._startDrawstringStroke(e);
            return;
          }
          if (this.activeTool === 'text') {
            this._openInlineTextEditor(null, vpToStage(e), 'left');
            return;
          }
          if (this.activeTool === 'select') {
            const handled = this._handleSelectPointerDown(e, vpToStage(e));
            if (handled) return;
          }
        }

        if (e.button === 1 || e.button === 0) {
          const sx = e.clientX, sy = e.clientY;
          const ipx = this.panX, ipy = this.panY;
          this.viewport.style.cursor = 'grabbing';
          const onMove = (ev) => {
            this.panX = Math.round(ipx + (ev.clientX - sx));
            this.panY = Math.round(ipy + (ev.clientY - sy));
            this._applyTransform();
          };
          const onUp = () => {
            this.viewport.style.cursor = this._isSpaceDown ? 'grab' : (this.activeTool === 'draw' ? 'crosshair' : (this.activeTool === 'text' ? 'text' : ''));
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }
      };
      this.viewport.addEventListener('mousedown', onVpMouseDown);

      this.viewport.addEventListener('dblclick', (e) => {
        if (this.activeTool !== 'select') return;
        if (e.target.closest('.qms-plate-header, .qms-popover, .qms-draw-bar, .qms-inline-editor, .qms-layers-dock')) return;
        const pt = vpToStage(e);
        const hits = this._findHitsAtPoint(pt).filter(h => h.kind === 'ann');
        if (hits.length > 0) {
          const ann = hits[0].item;
          const anchorPt = ann.type === 'curve' ? this._getCurveTextAnchorInfo(ann).anchorPt : [ann.x, ann.y];
          this._openInlineTextEditor(ann, anchorPt, null);
        }
      });

      this.viewport.addEventListener('contextmenu', (e) => {
        if (this.activeTool !== 'select') return;
        if (e.target.closest('.qms-plate-header, .qms-popover, .qms-draw-bar, .qms-inline-editor, .qms-layers-dock')) return;
        e.preventDefault();
        e.stopPropagation();
        this._openPointContextMenu(vpToStage(e), e);
      });

      this.viewport.addEventListener('mousemove', (e) => {
        const pt = vpToStage(e);
        const selPlate = this.getSelectedPlate();
        const insideSelPlate = Boolean(
          selPlate && pt[0] >= selPlate.x && pt[0] <= selPlate.x + selPlate.width && pt[1] >= selPlate.y && pt[1] <= selPlate.y + selPlate.height
        );

        if (this._pickMode && this._pickPlateId && insideSelPlate) {
          this._updateColorLoupe(e);
        } else if (this._colorLoupeEl) {
          this._hideColorLoupe();
        }

        if (this._brushPlateId && insideSelPlate) {
          this._lastMouseEvt = e;
          this._updateBrushReticle(e);
        } else if (this._brushReticleEl) {
          this._hideBrushReticle();
        }

        if (!this._isSpaceDown && this.activeTool === 'select' && !this._isDrawingExportCrop && !this._pickMode && !this._brushPlateId) {
          if (e.target.closest('.qms-plate-header, .qms-popover, .qms-draw-bar, .qms-layers-dock, .qms-grip')) return;
          const hits = this._findHitsAtPoint(pt).filter(h => h.kind === 'ann' || h.opaque);
          this.viewport.style.cursor = hits.length > 0 ? (hits[0].kind === 'ann' ? 'pointer' : 'move') : 'default';
        }
      });
      this.viewport.addEventListener('mouseleave', () => {
        this._hideBrushReticle();
        this._hideColorLoupe();
      });

      this.viewport.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = this.viewport.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const oldZ = this.zoom;
        const newZ = Math.max(0.15, Math.min(6.0, oldZ * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        if (Math.abs(newZ - oldZ) < 0.001) return;

        const sx = (cx - this.panX) / oldZ;
        const sy = (cy - this.panY) / oldZ;
        this.zoom = newZ;
        this.panX = cx - sx * newZ;
        this.panY = cy - sy * newZ;
        this._applyTransform();
        if (this._brushPlateId && this._lastMouseEvt) this._updateBrushReticle(this._lastMouseEvt);
      }, { passive: false });

      const clearPlateDropHighlights = () => {
        this.stageLayer.querySelectorAll('.qms-plate.drop-hover').forEach(el => el.classList.remove('drop-hover'));
      };

      this.viewport.addEventListener('dragover', (e) => {
        if (e.target.closest('.qms-drop-target-btn')) return;
        e.preventDefault();
        this.viewport.classList.add('qms-drag-over');
        clearPlateDropHighlights();
        const pt = vpToStage(e);
        const hitPlate = this._hitTestPlate(pt);
        if (hitPlate) {
          const el = this.stageLayer.querySelector(`.qms-plate[data-plate-id="${hitPlate.id}"]`);
          if (el) el.classList.add('drop-hover');
        }
      });
      this.viewport.addEventListener('dragleave', (e) => {
        if (!this.viewport.contains(e.relatedTarget)) {
          this.viewport.classList.remove('qms-drag-over');
          clearPlateDropHighlights();
        }
      });
      this.viewport.addEventListener('drop', (e) => {
        if (e.target.closest('.qms-drop-target-btn')) return;
        e.preventDefault();
        this.viewport.classList.remove('qms-drag-over');
        clearPlateDropHighlights();

        const rect = this.viewport.getBoundingClientRect();
        const wx = Math.round((e.clientX - rect.left - this.panX) / this.zoom);
        const wy = Math.round((e.clientY - rect.top - this.panY) / this.zoom);
        const hitPlate = this._hitTestPlate([wx, wy]);

        this._extractImageFromDataTransfer(e.dataTransfer, (img, idx = 0) => {
          if (hitPlate && idx === 0) {
            const base = hitPlate.originalImg || hitPlate.img;
            const baseW = base.naturalWidth || base.width;
            const baseH = base.naturalHeight || base.height;
            const dropW = img.naturalWidth || img.width;
            const dropH = img.naturalHeight || img.height;

            if (Math.abs(dropW - baseW) <= 2 && Math.abs(dropH - baseH) <= 2) {
              this._showDropOnPlateChoice(hitPlate, img, e.clientX - rect.left, e.clientY - rect.top, true);
              return;
            }
            this.addImagePlate(img);
            return;
          }

          if (idx === 0 && !hitPlate) {
            this.addImagePlate(img, wx, wy);
          } else {
            this.addImagePlate(img);
          }
        });
      });

      const onPaste = (e) => {
        if (!this.rootEl?.isConnected) return;
        if (e.target?.closest?.('input, textarea, [contenteditable="true"]')) return;
        for (const item of (e.clipboardData?.items || [])) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              this._loadFileAsPlate(file);
              return;
            }
          }
        }
      };

      const onKeyDown = (e) => {
        if (!this.rootEl?.isConnected) return;
        if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
        const mod = e.ctrlKey || e.metaKey;
        const k = e.key.toLowerCase();

        if (e.code === 'Space') {
          this._isSpaceDown = true;
          this.viewport.style.cursor = 'grab';
          return;
        }
        if (mod && (e.key === '[' || e.key === ']' || e.code === 'BracketLeft' || e.code === 'BracketRight')) {
          const curKind = this.selectedAnnId ? 'ann' : (this.selectedId ? 'plate' : null);
          const curId = this.selectedAnnId || this.selectedId;
          if (curKind && curId) {
            e.preventDefault();
            const isUp = (e.key === ']' || e.code === 'BracketRight');
            this._moveElementZ(curKind, curId, e.shiftKey ? (isUp ? 'front' : 'back') : (isUp ? 1 : -1));
            return;
          }
        }
        if (e.key === '[' || e.key === ']') {
          if (this._brushPlateId) {
            e.preventDefault();
            const delta = e.key === ']' ? 6 : -6;
            this.prefs.brushSize = Math.max(6, Math.min(180, (this.prefs.brushSize || 44) + delta));
            this._saveStudioPrefs();
            this._brushPopoverControls?.syncSize?.();
            if (this._lastMouseEvt) this._updateBrushReticle(this._lastMouseEvt);
            this.showToast(`Brush Size: ${this.prefs.brushSize}px`);
            return;
          }
          const selAnn = this._getSelectedAnnotation();
          if (selAnn?.type === 'curve' || (this.activeTool === 'draw' && (this.prefs.drawTarget || 'annotate') === 'annotate')) {
            e.preventDefault();
            this._stepCurveWidth(e.key === ']' ? 0.5 : -0.5);
            return;
          }
        }
        if (mod && k === 'z') {
          e.preventDefault();
          this.undo();
          return;
        }
        if (mod && k === 'c') {
          e.preventDefault();
          this._copyCompositeToClipboard();
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (this.selectedAnnId) {
            e.preventDefault();
            this._deleteSelectedAnnotation();
          } else if (this.selectedId) {
            e.preventDefault();
            this._deleteSelectedPlate();
          }
          return;
        }
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          const step = e.shiftKey ? 10 : 1;
          const dx = e.key === 'ArrowLeft' ? -step : (e.key === 'ArrowRight' ? step : 0);
          const dy = e.key === 'ArrowUp' ? -step : (e.key === 'ArrowDown' ? step : 0);
          const selPlate = this.getSelectedPlate();
          const selAnn = this._getSelectedAnnotation();
          if (selPlate) {
            e.preventDefault();
            selPlate.x = Math.round(selPlate.x + dx);
            selPlate.y = Math.round(selPlate.y + dy);
            this._renderAll();
            return;
          }
          if (selAnn) {
            e.preventDefault();
            if (selAnn.type === 'text_badge') {
              selAnn.x = Math.round(selAnn.x + dx);
              selAnn.y = Math.round(selAnn.y + dy);
            } else if (selAnn.type === 'curve' && selAnn.vertices?.length) {
              if (this.moveWholeCurveMode || e.altKey) {
                selAnn.vertices.forEach(v => { v.point[0] += dx; v.point[1] += dy; });
              } else {
                const kv = selAnn.vertices[this.activeKnotIdx || 0];
                if (kv) { kv.point[0] += dx; kv.point[1] += dy; }
              }
              selAnn.beziers = StudioGeometry.verticesToBeziers(selAnn.vertices);
            }
            this._renderAll();
            return;
          }
        }
        if (e.key === 'Tab') {
          const selCurve = this._getSelectedAnnotation();
          if (selCurve?.type === 'curve' && selCurve.vertices?.length > 0) {
            e.preventDefault();
            const len = selCurve.vertices.length;
            this.activeKnotIdx = ((this.activeKnotIdx || 0) + (e.shiftKey ? -1 : 1) + len) % len;
            this._renderAll();
            this.showToast(`Knot #${this.activeKnotIdx + 1}/${len}`);
            return;
          }
        }
        if (e.key === 'Escape') {
          document.getElementById('qms-knot-menu')?.remove();
          if (this._activePlateCropCleanup) {
            this._activePlateCropCleanup();
          } else if (this._isDrawingExportCrop) {
            this._toggleExportCropMode(false);
          } else if (this._activePopover || this._brushPlateId || this._huePickPlateId || this._pickMode) {
            this._closePopover();
          } else if (this.selectedId || this.selectedAnnId) {
            this.selectedId = null;
            this.selectedAnnId = null;
            this._renderAll();
          } else if (this.activeTool !== 'select') {
            this._setTool('select');
          }
          return;
        }
        if (!mod && !e.altKey) {
          const selCurve = this._getSelectedAnnotation();
          if (k === 'v') { e.preventDefault(); this._setTool('select'); }
          else if (k === 'd') { e.preventDefault(); this._setTool('draw'); }
          else if (k === 't') {
            e.preventDefault();
            if (selCurve?.type === 'curve') {
              this._openInlineTextEditor(selCurve, this._getCurveTextAnchorInfo(selCurve).anchorPt, null);
            } else {
              this._setTool('text');
            }
          }
          else if (k === 'm') {
            e.preventDefault();
            this.moveWholeCurveMode = !this.moveWholeCurveMode;
            this._renderContextualDrawBar();
            this.showToast(this.moveWholeCurveMode ? '✥ Move whole curve: ON' : '🪢 Bend curve mode: ON');
          }
          else if (k === 'a') {
            e.preventDefault();
            const cycle = ['end', 'start', 'both', 'none'];
            if (selCurve?.type === 'curve' && !selCurve.isClosed) {
              this._pushHistory('Cycle Arrow');
              let cur = selCurve.arrowEnd || 'none';
              if (cur === 'tip') cur = 'start';
              if (cur === 'tail') cur = 'end';
              const nxt = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
              selCurve.arrowEnd = nxt;
              if (nxt === 'start') selCurve.textEnd = 'end';
              else if (nxt === 'end') selCurve.textEnd = 'start';
              this.prefs.arrowMode = nxt;
              this._saveStudioPrefs();
              this._renderAll();
            } else {
              const nxt = cycle[(cycle.indexOf(this.prefs.arrowMode || 'end') + 1) % cycle.length];
              this.prefs.arrowMode = nxt;
              this._saveStudioPrefs();
              this._renderContextualDrawBar();
              this.showToast(`Arrow: ${nxt.toUpperCase()}`);
            }
          }
          else if (k === 'l' && selCurve?.type === 'curve') { e.preventDefault(); this._toggleCurveLoop(selCurve); }
          else if (k === 'x' && selCurve?.type === 'curve') { e.preventDefault(); this._flipCurveTerminals(selCurve); }
          else if (k === 'c' && selCurve?.type === 'curve') { e.preventDefault(); this._toggleActiveKnotCusp(selCurve); }
          else if (k === 's' && selCurve?.type === 'curve' && selCurve.vertices?.length > 2) {
            e.preventDefault();
            this._pushHistory('Straighten');
            selCurve.vertices = [selCurve.vertices[0], selCurve.vertices[selCurve.vertices.length - 1]];
            selCurve.beziers = StudioGeometry.verticesToBeziers(selCurve.vertices);
            this.activeKnotIdx = 0;
            this._renderAll();
            this.showToast('📏 Straightened into line');
          }
        }
      };

      const onKeyUp = (e) => {
        if (e.code === 'Space') {
          this._isSpaceDown = false;
          this.viewport.style.cursor = this.activeTool === 'draw' ? 'crosshair' : (this.activeTool === 'text' ? 'text' : '');
        }
      };

      window.addEventListener('paste', onPaste);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      if (typeof ResizeObserver !== 'undefined') {
        this._resizeObs = new ResizeObserver(() => {
          this._renderFloatingHeader();
          this._renderPickGuidanceHud();
          if (this.previewBg === 'alpha') this._updateBackdropRender();
        });
        this._resizeObs.observe(this.viewport);
      }

      this._unsubEvents.push(() => {
        window.removeEventListener('paste', onPaste);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        if (this._resizeObs) this._resizeObs.disconnect();
      });
    }
  _extractImageFromDataTransfer(dt, onImage) {
    if (!dt) return;
    const files = Array.from(dt.files || []).filter(f => f.type.startsWith('image/'));
    if (files.length > 0) {
      files.forEach((f, idx) => this._loadFileAsImage(f, (img) => onImage(img, idx)));
      return;
    }

    let url = dt.getData('text/uri-list') || dt.getData('URL');
    if (!url) {
      const html = dt.getData('text/html');
      const m = html ? html.match(/<img[^>]+src=["']([^"']+)["']/i) : null;
      if (m) url = m[1];
    }
    if (url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => onImage(img, 0);
      img.onerror = () => this.showToast('⚠️ Could not read dropped URL (try copying image instead)');
      img.src = url;
    }
  }

  _loadFileAsImage(file, onLoad) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => onLoad(img);
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  _loadFileAsPlate(file, worldX = null, offsetX = 0, offsetY = 0) {
    this._loadFileAsImage(file, (img) => {
      this.addImagePlate(img, worldX !== null ? worldX + offsetX : null, worldX !== null ? worldX + offsetY : null);
    });
  }

  _blobToImage(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async _pasteFromClipboardButton() {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(t => t.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          const img = await this._blobToImage(blob);
          this.addImagePlate(img);
          return;
        }
      }
      this.showToast('Clipboard has no image — copy an image or press Ctrl+V');
    } catch (e) {
      this.showToast('Press Ctrl+V to paste image directly');
    }
  }

  _renderCompositeCanvas() {
      if (this.plates.length === 0) return null;

      if (this.plates.length === 1) {
        const p = this.plates[0];
        const nw = p.img.naturalWidth || p.img.width || p.width;
        const nh = p.img.naturalHeight || p.img.height || p.height;
        const c = document.createElement('canvas');
        c.width = nw;
        c.height = nh;
        const ctx = c.getContext('2d');
        if (p.backdropFill && !p._lastHueOutputCanvas) {
          ctx.fillStyle = p.backdropFill;
          ctx.fillRect(0, 0, nw, nh);
        }
        ctx.drawImage(p.img, 0, 0, nw, nh);
        return c;
      }

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      this.plates.forEach(p => {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x + p.width);
        maxY = Math.max(maxY, p.y + p.height);
      });

      const scale = 2;
      const w = Math.max(1, Math.round(maxX - minX));
      const h = Math.max(1, Math.round(maxY - minY));
      const c = document.createElement('canvas');
      c.width = w * scale;
      c.height = h * scale;
      const ctx = c.getContext('2d');
      ctx.scale(scale, scale);

      this.plates.forEach(p => {
        if (p.backdropFill && !p._lastHueOutputCanvas) {
          ctx.fillStyle = p.backdropFill;
          ctx.fillRect(p.x - minX, p.y - minY, p.width, p.height);
        }
        ctx.drawImage(p.img, p.x - minX, p.y - minY, p.width, p.height);
      });
      return c;
    }
  _copySinglePlateToClipboard(plate, btn = null) {
      if (!plate || !plate.img) return;
      const nw = plate.img.naturalWidth || plate.img.width || plate.width;
      const nh = plate.img.naturalHeight || plate.img.height || plate.height;
      const c = document.createElement('canvas');
      c.width = nw;
      c.height = nh;
      const ctx = c.getContext('2d');
      if (plate.backdropFill && !plate._lastHueOutputCanvas) {
        ctx.fillStyle = plate.backdropFill;
        ctx.fillRect(0, 0, nw, nh);
      }
      ctx.drawImage(plate.img, 0, 0, nw, nh);
      this._canvasToClipboard(c, btn, `📋 Copied PNG (${nw}×${nh})`);
    }

  async _copyCompositeToClipboard(btn = null) {
      if (this._commitActiveTextEditor) this._commitActiveTextEditor();
      const c = await this._buildExportCanvas();
      if (!c) {
        this.showToast('Add an image or draw a curve first before copying');
        return;
      }
      this._canvasToClipboard(c, btn, `📋 Copied PNG (${c.width}×${c.height}) to clipboard`);
    }
  _canvasToClipboard(canvas, btn, toastMsg) {
    canvas.toBlob((blob) => {
      if (!blob) return;
      if (navigator.clipboard && navigator.clipboard.write) {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => {
          if (btn) {
            const orig = btn.textContent;
            btn.textContent = '✓ Copied!';
            setTimeout(() => { btn.textContent = orig; }, 1600);
          }
          this.showToast(toastMsg);
        }).catch(() => this.showToast('⚠️ Clipboard write blocked by browser'));
      }
    }, 'image/png');
  }

  async _downloadCompositePng() {
      if (this._commitActiveTextEditor) this._commitActiveTextEditor();
      const c = await this._buildExportCanvas();
      if (!c) {
        this.showToast('Add an image or draw a curve first before saving');
        return;
      }
      c.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `QuoraToys_${c.width}x${c.height}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.showToast(`💾 Saved ${c.width}×${c.height} PNG`);
      }, 'image/png');
    }
  _loadTwoBackgroundDemo() {
    const makeSample = (bgColor) => {
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = 320;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, 420, 320);

      // Soft cast shadow on background
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(210, 268, 105, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crisp subject (glossy sphere + dark ring + bright highlight)
      const grad = ctx.createRadialGradient(180, 125, 16, 210, 155, 102);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#38bdf8');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(210, 155, 96, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(210, 160, 134, 34, -0.22, 0, Math.PI * 2);
      ctx.stroke();

      return c;
    };

    const imgWhiteBg = makeSample('#ffffff');
    const imgBlackBg = makeSample('#000000');
    const plate = this.addImagePlate(imgWhiteBg);
    setTimeout(() => {
      this._applyDualKnockout(plate, imgBlackBg);
    }, 60);
  }

  _openLegacyUi() {
    if (globalThis._quoraToysAppInstance?.openLegacyAppView) {
      globalThis._quoraToysAppInstance.openLegacyAppView();
    } else if (typeof QuoraAnnotationComponent !== 'undefined') {
      QuoraAnnotationComponent.render(this.rootContainer);
    }
  }

  showToast(msg) {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.classList.remove('visible');
    }, 2200);
  }

  destroy() {
      this._stopAlphaAnimLoop();
      this._closePopover();
      if (this._layersPanelEl) {
        this._layersPanelEl.remove();
        this._layersPanelEl = null;
      }
      document.getElementById('qms-knot-menu')?.remove();
      this._unsubEvents.forEach(fn => { try { fn(); } catch (e) {} });
      this._unsubEvents = [];
      if (QuoraMinimalStudio.activeInstance === this) {
        QuoraMinimalStudio.activeInstance = null;
      }
    }
  _injectStyles() {
      if (typeof applyCss !== 'function') return;
      applyCss(`
        .qms-root {
          display: flex; flex-direction: column; width: 100%; height: 100vh;
          background: #070a13; color: #f8fafc;
          font-family: system-ui, -apple-system, sans-serif;
          user-select: none; overflow: hidden;
        }
        .qms-topbar {
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
          padding: 8px 14px; background: rgba(15, 23, 42, 0.96);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          flex-shrink: 0; flex-wrap: wrap; z-index: 30;
        }
        .qms-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .qms-brand {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 13.5px; color: #00f2fe; padding-right: 6px;
        }
        .qms-btn {
          background: rgba(255, 255, 255, 0.05); color: #e2e8f0;
          border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 8px;
          padding: 5px 11px; font-size: 11.5px; font-weight: 600;
          cursor: pointer; display: inline-flex; align-items: center; gap: 5px;
          transition: all 0.14s ease; white-space: nowrap;
        }
        .qms-btn:hover:not(:disabled) {
          background: rgba(0, 242, 254, 0.14); color: #ffffff;
          border-color: rgba(0, 242, 254, 0.5);
        }
        .qms-btn.active {
          background: rgba(0, 242, 254, 0.2); color: #00f2fe;
          border-color: #00f2fe;
        }
        .qms-btn:disabled { opacity: 0.35; cursor: default; }
        .qms-btn.primary {
          background: #238636; color: #ffffff; border-color: #2ea043; font-weight: 700;
        }
        .qms-btn.primary:hover {
          background: #2ea043; box-shadow: 0 0 12px rgba(46, 160, 67, 0.45);
        }
        .qms-legacy-btn {
          color: #94a3b8; border-style: dashed;
        }
        .qms-seg {
          display: inline-flex; align-items: center; gap: 3px;
          background: #050811; border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 16px; padding: 2px 3px;
        }
        .qms-alpha-split {
          display: inline-flex; align-items: center; gap: 1px;
        }
        .qms-seg-btn {
          background: transparent; border: none; color: #94a3b8;
          padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;
          cursor: pointer; transition: all 0.12s ease; white-space: nowrap;
          display: inline-flex; align-items: center; gap: 6px;
        }
        .qms-seg-caret {
          padding: 4px 7px; border-radius: 0 12px 12px 0;
        }
        .qms-alpha-split .qms-seg-btn:first-child {
          border-radius: 12px 0 0 12px; padding-right: 7px;
        }
        .qms-seg-btn:hover { color: #ffffff; background: rgba(255, 255, 255, 0.06); }
        .qms-seg-btn.active { background: #0284c7; color: #ffffff; }
        .qms-bg-swatch-dot {
          width: 13px; height: 13px; border-radius: 4px;
          border: 1.5px solid rgba(255, 255, 255, 0.85);
          display: inline-block; flex-shrink: 0;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
        }
        .qms-viewport {
          position: relative; flex: 1; min-height: 0; overflow: hidden;
        }
        .qms-viewport.qms-drag-over {
          box-shadow: inset 0 0 0 3px #00f2fe;
        }
        .qms-zoom-scaffold {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          transform-origin: 0 0; pointer-events: none;
        }
        .qms-stage {
          position: relative; width: 100%; height: 100%; pointer-events: none;
        }
        .qms-svg-surface {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          overflow: visible; pointer-events: none; z-index: 15;
        }
        .qms-plate {
          position: absolute; cursor: move; pointer-events: auto;
          box-shadow: none !important; filter: none !important; border: none;
        }
        .qms-plate.with-shadow {
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55) !important;
        }
        .qms-plate.drop-hover {
          outline: 2.5px dashed #00e676 !important;
          box-shadow: 0 0 24px rgba(0, 230, 118, 0.45) !important;
        }
        .qms-plate-media {
          width: 100%; height: 100%; display: block; object-fit: fill;
          pointer-events: none;
        }
        .qms-plate-mask-overlay {
          position: absolute; inset: 0; width: 100%; height: 100%;
          object-fit: fill; opacity: 0.62; pointer-events: none;
        }
        .qms-grip {
          position: absolute; background: #00f2fe; border: 1.5px solid #070a13;
          border-radius: 3px; box-sizing: border-box;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.7);
        }
        .qms-floating-host, .qms-pick-hud-host {
          position: absolute; inset: 0; pointer-events: none; z-index: 40;
        }
        .qms-pick-hud-host { z-index: 52; }
        .qms-plate-header {
          position: absolute; pointer-events: auto;
          display: inline-flex; align-items: center; gap: 5px;
          background: rgba(11, 17, 32, 0.94); backdrop-filter: blur(12px);
          border: 1px solid rgba(0, 242, 254, 0.5); border-radius: 20px;
          padding: 4px 8px; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.75);
          white-space: nowrap;
        }
        .qms-dim-badge {
          font-family: monospace; font-size: 10.5px; color: #94a3b8; padding: 0 5px;
        }
        .qms-plate-bg-group {
          display: inline-flex; align-items: center; gap: 2px;
        }
        .qms-plate-bg-btn {
          display: inline-flex; align-items: center; gap: 5px;
          padding: 3px 8px !important;
        }
        .qms-plate-bg-btn.has-color {
          border-color: rgba(255, 255, 255, 0.4);
        }
        .qms-plate-bg-chip {
          width: 12px; height: 12px; border-radius: 3px;
          border: 1px solid rgba(255, 255, 255, 0.85);
          display: inline-block; flex-shrink: 0;
        }
        .qms-plate-bg-chip.is-alpha {
          background-color: #1e293b;
          background-image: conic-gradient(#475569 90deg, #0f172a 90deg 180deg, #475569 180deg 270deg, #0f172a 270deg);
          background-size: 8px 8px;
        }
        .qms-plate-bg-clear {
          padding: 3px 6px !important; color: #cbd5e1 !important;
        }
        .qms-hdr-btn {
          background: rgba(255, 255, 255, 0.06); color: #f8fafc;
          border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 14px;
          padding: 3px 10px; font-size: 11px; font-weight: 700;
          cursor: pointer; transition: all 0.14s ease; white-space: nowrap;
        }
        .qms-hdr-btn:hover {
          background: rgba(0, 242, 254, 0.2); border-color: #00f2fe; color: #ffffff;
        }
        .qms-drop-target-btn {
          background: rgba(0, 230, 118, 0.14);
          border-color: rgba(0, 230, 118, 0.55);
          color: #00e676;
        }
        .qms-drop-target-btn.drag-over {
          background: #00e676; color: #070a13; transform: scale(1.08);
          box-shadow: 0 0 18px rgba(0, 230, 118, 0.7);
        }
        .qms-mask-active-btn {
          background: rgba(244, 114, 182, 0.16);
          border-color: rgba(244, 114, 182, 0.55);
          color: #f9a8d4;
        }
        .qms-mask-eye-btn {
          padding: 3px 7px !important;
        }
        .qms-mask-eye-btn.active {
          background: rgba(244, 114, 182, 0.28);
          border-color: #f472b6;
        }
        .qms-hue-btn {
          background: rgba(192, 132, 252, 0.14);
          border-color: rgba(192, 132, 252, 0.5);
          color: #d8b4fe;
        }
        .qms-hue-btn.active {
          background: #9333ea; border-color: #e9d5ff; color: #ffffff;
        }
        .qms-brush-btn {
          background: rgba(245, 158, 11, 0.14);
          border-color: rgba(245, 158, 11, 0.5);
          color: #fbbf24;
        }
        .qms-brush-btn.active {
          background: #d97706; border-color: #fde68a; color: #ffffff;
        }
        .qms-hue-picker-swatch {
          width: 22px; height: 22px; border-radius: 50%; padding: 0;
          border: 2px solid #ffffff; cursor: pointer; flex-shrink: 0;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.65);
        }
        .qms-pick-hud {
          position: absolute; pointer-events: auto;
          display: inline-flex; align-items: center; gap: 9px;
          background: rgba(11, 17, 32, 0.92); backdrop-filter: blur(16px);
          border: 1.5px solid #ffd700; border-radius: 24px;
          padding: 6px 12px 6px 14px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.8), 0 0 22px rgba(255, 215, 0, 0.28);
          font-size: 12px; font-weight: 700; color: #f8fafc;
          white-space: nowrap;
        }
        .qms-pick-hud.is-mask {
          border-color: #f472b6;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.8), 0 0 22px rgba(244, 114, 182, 0.3);
        }
        .qms-pick-pulse-dot {
          width: 9px; height: 9px; border-radius: 50%; background: #ffd700;
          box-shadow: 0 0 10px #ffd700; animation: qms-pulse 1.3s infinite ease-in-out;
          flex-shrink: 0;
        }
        .qms-pick-hud.is-mask .qms-pick-pulse-dot {
          background: #f472b6; box-shadow: 0 0 10px #f472b6;
        }
        @keyframes qms-pulse {
          0%, 100% { transform: scale(0.85); opacity: 0.7; }
          50% { transform: scale(1.25); opacity: 1; }
        }
        @keyframes qms-shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          75% { transform: translateX(6px); }
        }
        .qms-pick-hud.warn-shake {
          animation: qms-shake 0.28s ease;
          border-color: #ff7b72;
        }
        .qms-color-loupe {
          position: absolute; pointer-events: none; z-index: 70;
          display: none; align-items: center; gap: 7px;
          background: rgba(11, 17, 32, 0.95); backdrop-filter: blur(10px);
          border: 1.5px solid rgba(255, 255, 255, 0.45); border-radius: 20px;
          padding: 4px 10px 4px 5px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.85);
          font-family: monospace; font-size: 10.5px; font-weight: 700; color: #f8fafc;
          white-space: nowrap;
        }
        .qms-loupe-swatch {
          width: 20px; height: 20px; border-radius: 50%;
          border: 2px solid #ffffff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
          flex-shrink: 0;
        }
        .qms-brush-reticle {
          position: absolute; pointer-events: none; z-index: 55;
          border: 1.8px solid #00f2fe; border-radius: 50%;
          transform: translate(-50%, -50%);
          display: none; align-items: center; justify-content: center;
          box-shadow: 0 0 6px rgba(0, 0, 0, 0.8);
        }
        .qms-brush-reticle-inner {
          border: 1px dashed rgba(0, 242, 254, 0.55);
          border-radius: 50%; pointer-events: none;
        }
        .qms-draw-bar {
          position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%);
          background: rgba(11, 17, 32, 0.95); backdrop-filter: blur(14px);
          border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 24px;
          padding: 5px 12px; display: none; align-items: center; gap: 7px;
          box-shadow: 0 12px 32px rgba(0, 0, 0, 0.78); z-index: 60;
          max-width: calc(100% - 28px); overflow-x: auto;
        }
        .qms-inline-editor {
          position: absolute; z-index: 75; outline: none; min-width: 64px; max-width: 280px;
          padding: 4px 8px; border-radius: 6px; font-weight: bold; white-space: pre-wrap;
          word-break: break-word; background: rgba(15, 23, 42, 0.78);
          border: 1px dashed rgba(0, 242, 254, 0.7); user-select: text;
        }
        .qms-knot-menu {
          position: fixed; z-index: 2147483647; min-width: 155px;
          background: rgba(11, 17, 32, 0.98); border: 1px solid #00f2fe;
          border-radius: 8px; padding: 4px; display: flex; flex-direction: column; gap: 2px;
          box-shadow: 0 12px 30px rgba(0, 0, 0, 0.85);
        }
        .qms-popover {
          position: absolute; z-index: 60; width: 286px;
          background: rgba(11, 17, 32, 0.98); backdrop-filter: blur(14px);
          border: 1.5px solid #00f2fe; border-radius: 12px; padding: 11px;
          display: flex; flex-direction: column; gap: 8px;
          box-shadow: 0 16px 40px rgba(0, 0, 0, 0.85);
        }
        .qms-brush-popover { border-color: #f59e0b; }
        .qms-mask-popover { border-color: #f472b6; }
        .qms-alpha-popover { width: 286px; }
        .qms-alpha-lbl {
          color: #cbd5e1; font-size: 10.5px; min-width: 72px;
        }
        .qms-alpha-divider {
          border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 7px;
          display: flex; align-items: center; justify-content: space-between;
        }
        .qms-alpha-pair {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
        }
        .qms-alpha-chk {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 11px; font-weight: 700; color: #e2e8f0; cursor: pointer;
        }
        .qms-drop-pair-preview {
          display: flex; align-items: center; justify-content: center; gap: 10px;
          padding: 4px 0;
        }
        .qms-hue-popover { border-color: #c084fc; }
        .qms-hue-hdr-row {
          display: flex; justify-content: space-between; align-items: center; gap: 6px;
        }
        .qms-hue-readout {
          font-family: monospace; font-size: 11px; color: #c084fc; font-weight: 700;
        }
        .qms-tol-row {
          display: flex; align-items: center; gap: 8px;
        }
        .qms-tol-val {
          font-family: monospace; font-size: 10.5px; color: #ffd700;
          min-width: 36px; text-align: right; font-weight: 700;
        }
        .qms-pop-title {
          font-size: 11px; font-weight: 800; color: #00f2fe;
          text-transform: uppercase; letter-spacing: 0.05em;
        }
        .qms-pop-option {
          display: flex; align-items: center; gap: 10px; width: 100%;
          background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 8px; padding: 6px 8px; cursor: pointer; text-align: left;
          transition: all 0.14s ease;
        }
        .qms-pop-option:hover {
          background: rgba(0, 242, 254, 0.14); border-color: #00f2fe;
        }
        .qms-pop-thumb {
          width: 46px; height: 36px; object-fit: contain; border-radius: 4px;
          background: #050811; border: 1px solid #1e293b; flex-shrink: 0;
        }
        .qms-pop-meta {
          display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: #94a3b8;
        }
        .qms-pop-disk-btn {
          background: rgba(255, 255, 255, 0.05); color: #e2e8f0;
          border: 1px dashed rgba(255, 255, 255, 0.25); border-radius: 8px;
          padding: 7px 10px; font-size: 11.5px; font-weight: 600; cursor: pointer;
        }
        .qms-pop-disk-btn:hover {
          border-color: #00f2fe; color: #ffffff;
        }
        .qms-empty {
          position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
          padding: 20px; pointer-events: none; z-index: 10;
        }
        .qms-empty-card {
          max-width: 520px; width: 100%; text-align: center;
          background: rgba(11, 17, 32, 0.88); backdrop-filter: blur(12px);
          border: 1.5px dashed rgba(0, 242, 254, 0.45); border-radius: 16px;
          padding: 28px 24px; pointer-events: auto;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);
        }
        .qms-empty-icon { font-size: 40px; margin-bottom: 10px; }
        .qms-empty-title { margin: 0 0 8px 0; font-size: 19px; color: #f8fafc; }
        .qms-empty-sub { margin: 0 0 18px 0; font-size: 12.5px; color: #94a3b8; line-height: 1.55; }
        .qms-empty-actions { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
        .qms-toast {
          position: absolute; bottom: 56px; left: 50%; transform: translateX(-50%);
          background: rgba(11, 17, 32, 0.96); border: 1.5px solid #00f2fe; color: #00f2fe;
          padding: 6px 16px; border-radius: 20px; font-family: monospace; font-size: 11.5px;
          font-weight: 700; pointer-events: none; z-index: 80; opacity: 0;
          transition: opacity 0.2s ease;
        }
        .qms-toast.visible { opacity: 1; }
      `, 'QuoraMinimalStudioStyles');
    }

  _handleHueAlphaButtonClick(plate, anchorBtn) {
      if ((this._huePickPlateId === plate.id && this._activePopover) ||
          (this._pickMode === 'hue' && this._pickPlateId === plate.id)) {
        this._closePopover();
        return;
      }

      this._closePopover();
      plate.peekMask = false;

      if (!plate._hueBaseImg || (plate._lastHueOutputCanvas && plate.img !== plate._lastHueOutputCanvas)) {
        plate._hueBaseImg = plate.img;
        plate._hueBaseData = null;
      }

      const base = plate._hueBaseImg;
      const w = base.naturalWidth || base.width;
      const h = base.naturalHeight || base.height;
      if (!w || !h) return;

      if (!plate._hueBaseData || plate._hueBaseW !== w || plate._hueBaseH !== h) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(base, 0, 0, w, h);
        plate._hueBaseData = ctx.getImageData(0, 0, w, h).data;
        plate._hueBaseW = w;
        plate._hueBaseH = h;
      }

      if (plate.hueInfo && plate._lastHueOutputCanvas) {
        this._huePickPlateId = plate.id;
        this._renderAll();
        const liveHueBtn = this.floatingHeaderHost?.querySelector('.qms-hue-btn');
        this._openHueAlphaPopover(plate, liveHueBtn || anchorBtn);
        return;
      }

      this._pickMode = 'hue';
      this._pickPlateId = plate.id;
      this._pickAnchorBtn = anchorBtn;
      this._renderAll();
    }
  _openHueAlphaPopover(plate, anchorBtn) {
      const pop = makeElement('div', {
        className: 'qms-popover qms-hue-popover',
        onmousedown: (e) => e.stopPropagation()
      });

      const hueInfo = plate.hueInfo || { hue: 0, tolerance: 42 };
      const hueSwatch = makeElement('button', {
        className: 'qms-hue-picker-swatch',
        title: 'Click to fine-tune target hue with your Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          const initRgb = this._hslToRgbString(plate.hueInfo.hue);
          this._colorPicker.openSmartPicker(hueSwatch, initRgb, (newCol) => {
            const parsedHue = this._rgbStringToHue(newCol);
            if (parsedHue !== null) {
              plate.hueInfo.hue = parsedHue;
              syncHueUi();
              this._applyHueToAlpha(plate, parsedHue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
            }
          });
        }
      });
      const hueLabel = makeElement('span', { className: 'qms-hue-readout' });

      const tolLabel = makeElement('span', { className: 'qms-tol-val' }, `${Math.round(hueInfo.tolerance)}°`);
      const tolSlider = makeElement('input', {
        type: 'range',
        min: '8',
        max: '110',
        step: '1',
        value: String(Math.round(hueInfo.tolerance)),
        style: { flex: '1', accentColor: '#c084fc', cursor: 'pointer' },
        oninput: (e) => {
          const tol = parseInt(e.target.value, 10);
          plate.hueInfo.tolerance = tol;
          tolLabel.textContent = `${tol}°`;
          this._applyHueToAlpha(plate, plate.hueInfo.hue, tol, plate.backdropFill || null, false);
        }
      });

      const syncHueUi = () => {
        const h = Math.round(plate.hueInfo.hue);
        hueSwatch.style.background = `hsl(${h}, 100%, 50%)`;
        hueLabel.textContent = `${h}°`;
      };
      syncHueUi();

      const fillBtn = makeElement('button', {
        className: 'qms-hdr-btn qms-plate-bg-btn',
        title: 'Pick a per-image background fill color using your Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          this._colorPicker.openSmartPicker(fillBtn, plate.backdropFill || 'rgb(2, 132, 199)', (newCol) => {
            const hex = this._colorToHex(newCol);
            plate.backdropFill = hex;
            syncFillUi();
            this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, hex, false);
          });
        }
      }, [
        makeElement('span', { className: 'qms-plate-bg-chip' }),
        makeElement('span', {}, 'Color Picker')
      ]);

      const fillClearBtn = makeElement('button', {
        className: 'qms-hdr-btn',
        style: { padding: '3px 8px', color: '#cbd5e1' },
        title: 'Reset to transparent',
        onclick: () => {
          plate.backdropFill = null;
          syncFillUi();
          this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, null, false);
        }
      }, '🏁 Transparent');

      const syncFillUi = () => {
        const chip = fillBtn.firstElementChild;
        if (plate.backdropFill) {
          chip.classList.remove('is-alpha');
          chip.style.background = plate.backdropFill;
          fillClearBtn.style.display = 'inline-flex';
        } else {
          chip.classList.add('is-alpha');
          chip.style.background = '';
          fillClearBtn.style.display = 'none';
        }
      };
      syncFillUi();

      pop.append(
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '7px' } }, [
            hueSwatch,
            makeElement('strong', { style: { fontSize: '11px', color: '#e2e8f0' } }, 'Target Hue'),
            hueLabel
          ]),
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '2px 8px', fontSize: '10.5px', color: '#ffd700' },
            onclick: () => {
              this._closePopover();
              this._pickMode = 'hue';
              this._pickPlateId = plate.id;
              this._renderAll();
            }
          }, '🎯 Repick')
        ]),
        makeElement('div', { className: 'qms-tol-row' }, [
          makeElement('span', { style: { color: '#94a3b8', fontSize: '10.5px' } }, 'Range'),
          tolSlider,
          tolLabel
        ]),
        makeElement('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } }, [
          makeElement('span', { style: { color: '#94a3b8', fontSize: '10.5px' } }, 'Image BG'),
          makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px' } }, [fillBtn, fillClearBtn])
        ]),
        makeElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '6px', marginTop: '2px' } }, [
          makeElement('button', {
            className: 'qms-btn primary',
            style: { padding: '4px 12px', fontSize: '11px' },
            onclick: () => this._closePopover()
          }, '✓ Done')
        ])
      );

      this._huePopoverControls = { syncHueUi };
      this._positionAndBindPopover(pop, anchorBtn || '.qms-hue-btn', '.qms-plate.selected, .smart-picker-surface');
    }
  _applyHueToAlpha(plate, hueDeg, tolDeg = 42, backdropHex = null, announce = true) {
      if (!plate || !plate._hueBaseData) return;
      const w = plate._hueBaseW;
      const h = plate._hueBaseH;
      const src = plate._hueBaseData;
      const maskAlphaArr = plate.garbageMask ? this._buildGarbageMaskAlphaArray(plate) : null;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      const outImg = outCtx.createImageData(w, h);
      const out = outImg.data;

      let fillRgb = null;
      if (backdropHex && backdropHex.startsWith('#')) {
        let hex = backdropHex.slice(1);
        if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
        if (hex.length === 6) {
          fillRgb = [
            parseInt(hex.slice(0, 2), 16) || 0,
            parseInt(hex.slice(2, 4), 16) || 0,
            parseInt(hex.slice(4, 6), 16) || 0
          ];
        }
      }

      const softEdge = Math.max(4, tolDeg * 0.28);
      const hardLimit = tolDeg - softEdge;
      const total = w * h;

      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        const r = src[idx], g = src[idx + 1], b = src[idx + 2], a0 = src[idx + 3];
        if (a0 < 4) {
          out[idx + 3] = 0;
          continue;
        }

        // Garbage mask: drawn (1.0) => protected (allowEffect = 0.0), transparent (0.0) => full effect (allowEffect = 1.0)
        const allowEffect = maskAlphaArr ? (1.0 - maskAlphaArr[i]) : 1.0;
        if (allowEffect <= 0.004) {
          out[idx] = r;
          out[idx + 1] = g;
          out[idx + 2] = b;
          out[idx + 3] = a0;
          continue;
        }

        const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
        const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
        const delta = mx - mn;

        if (delta < 2) {
          out[idx] = r;
          out[idx + 1] = g;
          out[idx + 2] = b;
          out[idx + 3] = a0;
          continue;
        }

        let pxHue;
        if (mx === r) pxHue = ((g - b) / delta) % 6;
        else if (mx === g) pxHue = (b - r) / delta + 2;
        else pxHue = (r - g) / delta + 4;
        pxHue *= 60;
        if (pxHue < 0) pxHue += 360;

        let dH = Math.abs(pxHue - hueDeg);
        if (dH > 180) dH = 360 - dH;

        if (dH >= tolDeg) {
          out[idx] = r;
          out[idx + 1] = g;
          out[idx + 2] = b;
          out[idx + 3] = a0;
          continue;
        }

        const rawWeight = (dH <= hardLimit) ? 1.0 : Math.max(0, (tolDeg - dH) / softEdge);
        const weight = rawWeight * allowEffect;
        const chroma = delta / 255;
        const stripAlpha = Math.max(0, Math.min(1, 1 - weight * chroma));

        if (fillRgb) {
          const numR = r - weight * (r - mn);
          const numG = g - weight * (g - mn);
          const numB = b - weight * (b - mn);
          const oma = 1 - stripAlpha;
          out[idx] = Math.max(0, Math.min(255, Math.round(numR + oma * fillRgb[0])));
          out[idx + 1] = Math.max(0, Math.min(255, Math.round(numG + oma * fillRgb[1])));
          out[idx + 2] = Math.max(0, Math.min(255, Math.round(numB + oma * fillRgb[2])));
          out[idx + 3] = a0;
        } else {
          const finalA = Math.round((a0 / 255) * stripAlpha * 255);
          if (stripAlpha <= 0.004 || finalA === 0) {
            out[idx] = 0;
            out[idx + 1] = 0;
            out[idx + 2] = 0;
            out[idx + 3] = 0;
          } else {
            const numR = r - weight * (r - mn);
            const numG = g - weight * (g - mn);
            const numB = b - weight * (b - mn);
            out[idx] = Math.max(0, Math.min(255, Math.round(numR / stripAlpha)));
            out[idx + 1] = Math.max(0, Math.min(255, Math.round(numG / stripAlpha)));
            out[idx + 2] = Math.max(0, Math.min(255, Math.round(numB / stripAlpha)));
            out[idx + 3] = finalA;
          }
        }
      }

      outCtx.putImageData(outImg, 0, 0);
      plate._lastHueOutputCanvas = outCanvas;
      plate.img = outCanvas;
      plate.hasAlpha = true;
      this._renderAll();

      if (announce) {
        this.showToast(`🎨 Stripped hue ${Math.round(hueDeg)}° (±${Math.round(tolDeg)}°)${maskAlphaArr ? ' with Garbage Mask' : ''}`);
      }
    }
  _detectDominantHue(data, w, h) {
      const bins = new Float64Array(36);
      const total = w * h;
      const step = Math.max(1, Math.floor(total / 10000));
      let totalWeight = 0;

      for (let i = 0; i < total; i += step) {
        const idx = i * 4;
        if (data[idx + 3] < 40) continue;
        const r = data[idx], g = data[idx + 1], b = data[idx + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const delta = mx - mn;
        if (delta < 22) continue;

        let hue;
        if (mx === r) hue = ((g - b) / delta) % 6;
        else if (mx === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;
        hue *= 60;
        if (hue < 0) hue += 360;

        const bin = Math.min(35, Math.floor(hue / 10));
        bins[bin] += delta;
        totalWeight += delta;
      }

      if (totalWeight <= 0) return { found: false, hue: 0 };

      let peakBin = 0;
      for (let b = 1; b < 36; b++) {
        if (bins[b] > bins[peakBin]) peakBin = b;
      }

      const peakCenter = peakBin * 10 + 5;
      let sumSin = 0, sumCos = 0;
      for (let b = 0; b < 36; b++) {
        const c = b * 10 + 5;
        let d = Math.abs(c - peakCenter);
        if (d > 180) d = 360 - d;
        if (d <= 20 && bins[b] > 0) {
          const rad = (c * Math.PI) / 180;
          sumSin += Math.sin(rad) * bins[b];
          sumCos += Math.cos(rad) * bins[b];
        }
      }

      let finalHue = (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
      if (finalHue < 0) finalHue += 360;
      return { found: true, hue: finalHue };
    }

  _samplePlateHueAtEvent(plate, e) {
      if (!plate || !plate._hueBaseData || !this.viewport) return;
      const vpRect = this.viewport.getBoundingClientRect();
      const wx = (e.clientX - vpRect.left - this.panX) / this.zoom;
      const wy = (e.clientY - vpRect.top - this.panY) / this.zoom;

      const px = Math.floor(((wx - plate.x) / plate.width) * plate._hueBaseW);
      const py = Math.floor(((wy - plate.y) / plate.height) * plate._hueBaseH);
      if (px < 0 || px >= plate._hueBaseW || py < 0 || py >= plate._hueBaseH) return;

      const idx = (py * plate._hueBaseW + px) * 4;
      const r = plate._hueBaseData[idx];
      const g = plate._hueBaseData[idx + 1];
      const b = plate._hueBaseData[idx + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const delta = mx - mn;

      if (delta < 12) {
        this.showToast('Pick a colored pixel (or drag the rainbow Hue bar)');
        return;
      }

      let hue;
      if (mx === r) hue = ((g - b) / delta) % 6;
      else if (mx === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue *= 60;
      if (hue < 0) hue += 360;

      plate.hueInfo.hue = hue;
      if (this._huePopoverControls?.syncHueUi) {
        this._huePopoverControls.syncHueUi();
      }
      this._applyHueToAlpha(plate, hue, plate.hueInfo.tolerance, plate.backdropFill || null, true);
    }

  _loadHueDemo() {
      const c = document.createElement('canvas');
      c.width = 440;
      c.height = 300;
      const ctx = c.getContext('2d');

      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 0, 440, 300);

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(220, 232, 148, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createLinearGradient(80, 90, 360, 210);
      bodyGrad.addColorStop(0, '#ff8a8a');
      bodyGrad.addColorStop(0.35, '#ef233c');
      bodyGrad.addColorStop(0.75, '#b91c1c');
      bodyGrad.addColorStop(1, '#450a0a');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(64, 195);
      ctx.quadraticCurveTo(66, 152, 118, 146);
      ctx.lineTo(165, 102);
      ctx.quadraticCurveTo(222, 92, 286, 106);
      ctx.lineTo(342, 148);
      ctx.quadraticCurveTo(382, 156, 382, 195);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(174, 108);
      ctx.quadraticCurveTo(224, 100, 276, 112);
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(172, 114);
      ctx.lineTo(272, 118);
      ctx.lineTo(314, 146);
      ctx.lineTo(136, 146);
      ctx.closePath();
      ctx.fill();

      [132, 308].forEach(wx => {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(wx, 200, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(wx, 200, 17, 0, Math.PI * 2);
        ctx.fill();
      });

      const plate = this.addImagePlate(c);
      setTimeout(() => {
        const btn = this.floatingHeaderHost.querySelector('.qms-hue-btn');
        if (btn) this._handleHueAlphaButtonClick(plate, btn);
      }, 60);
    }

  _initStudioPrefs() {
      const defaults = {
        previewBg: 'alpha',
        previewColor: 'rgb(15, 23, 42)',
        showPlateShadow: false,
        exportScale: 2,
        alphaGridSize: 24,
        alphaBrightness: 14,
        alphaContrast: 10,
        alphaAnimEnabled: false,
        alphaAnimSpeed: 1.0,
        alphaPulseSize: true,
        alphaPulseAmount: 22,
        alphaOrbit: true,
        alphaOrbitRadius: 16,
        drawTarget: 'annotate',
        drawMaskAction: 'paint',
        drawAlphaAction: 'erase',
        drawClosedFill: false,
        drawWidth: 28,
        drawFeather: 40,
        brushTarget: 'image',
        brushMode: 'erase',
        maskBrushAction: 'paint',
        brushSize: 44,
        brushSoftness: 65,
        brushStrength: 100,
        maskColor: 'rgb(255, 45, 130)',
        maskTolerance: 42,
        maskFeather: 18,
        maskInvert: false,
        lineStyle: 'classic',
        arrowMode: 'end',
        arrowStyle: 'concave',
        currentColor: 'rgb(0, 230, 118)',
        strokeWidth: 3.2,
        fontSize: 20,
        fontFamily: "'Architects Daughter', cursive, sans-serif",
        boxStyle: 'bracket',
        tetherLength: 32,
        eraseRadius: 20
      };

      let saved = {};
      try {
        saved = JSON.parse(localStorage.getItem('quoratoys_minimal_prefs_v1') || '{}');
      } catch (e) {}

      this.prefs = { ...defaults, ...saved };
      if (this.prefs.previewBg !== 'alpha' && this.prefs.previewBg !== 'color') {
        this.prefs.previewBg = 'alpha';
      }
      if (this.prefs.arrowMode === 'tip') this.prefs.arrowMode = 'start';
      if (this.prefs.arrowMode === 'tail') this.prefs.arrowMode = 'end';

      this.previewBg = this.prefs.previewBg;
      this.previewColor = this.prefs.previewColor;
      this.activeTool = 'select';
      this.annotations = this.annotations || [];
      this.zOrder = this.zOrder || [];
      this.selectedAnnId = null;
      this.activeKnotIdx = 0;
      this.moveWholeCurveMode = false;
      this._animPhase = 0;
      this._animRafId = null;
      this._animLastTs = null;
      this._pickMode = null;
      this._pickPlateId = null;
      this._maskOverlayPlateId = null;
      this._loadedFonts = this._loadedFonts || new Set();
    }
  _saveStudioPrefs() {
      try {
        this.prefs.previewBg = this.previewBg;
        this.prefs.previewColor = this.previewColor;
        localStorage.setItem('quoratoys_minimal_prefs_v1', JSON.stringify(this.prefs));
      } catch (e) {}
    }

  _updateBackdropRender() {
      if (!this.viewport) return;

      if (this.previewBg === 'color') {
        this.viewport.style.backgroundImage = 'none';
        this.viewport.style.backgroundSize = '';
        this.viewport.style.backgroundPosition = '';
        this.viewport.style.backgroundColor = this.previewColor || 'rgb(15, 23, 42)';
        return;
      }

      const p = this.prefs;
      const mid = (Math.max(0, Math.min(100, p.alphaBrightness)) / 100) * 255;
      const halfSpan = (Math.max(0, Math.min(100, p.alphaContrast)) / 100) * 127.5;
      const light = Math.round(Math.max(0, Math.min(255, mid + halfSpan)));
      const dark = Math.round(Math.max(0, Math.min(255, mid - halfSpan)));

      const cLight = `rgb(${light}, ${light}, ${light})`;
      const cDark = `rgb(${dark}, ${dark}, ${dark})`;

      let sq = Math.max(6, Math.min(120, p.alphaGridSize || 24));
      let ox = 0;
      let oy = 0;

      if (p.alphaAnimEnabled) {
        if (p.alphaPulseSize && p.alphaPulseAmount > 0) {
          const amp = Math.max(0, Math.min(0.65, p.alphaPulseAmount / 100));
          sq = Math.max(4, sq * (1 + Math.sin(this._animPhase) * amp));
        }
        if (p.alphaOrbit && p.alphaOrbitRadius > 0) {
          const r = p.alphaOrbitRadius;
          ox = Math.cos(this._animPhase * 0.85) * r;
          oy = Math.sin(this._animPhase * 0.85) * r;
        }
      }

      const tile = sq * 2;
      const vpW = this.viewport.clientWidth || 800;
      const vpH = this.viewport.clientHeight || 600;
      const posX = (vpW / 2) + ox;
      const posY = (vpH / 2) + oy;

      this.viewport.style.backgroundColor = cDark;
      this.viewport.style.backgroundImage = `conic-gradient(${cLight} 90deg, ${cDark} 90deg 180deg, ${cLight} 180deg 270deg, ${cDark} 270deg)`;
      this.viewport.style.backgroundSize = `${tile.toFixed(2)}px ${tile.toFixed(2)}px`;
      this.viewport.style.backgroundPosition = `${posX.toFixed(2)}px ${posY.toFixed(2)}px`;
    }

  _startAlphaAnimLoop() {
      if (this._animRafId) return;
      this._animLastTs = performance.now();

      const tick = (now) => {
        if (!this.rootEl?.isConnected || this.previewBg !== 'alpha' || !this.prefs.alphaAnimEnabled || (!this.prefs.alphaPulseSize && !this.prefs.alphaOrbit)) {
          this._animRafId = null;
          return;
        }
        const dt = Math.min(0.1, (now - (this._animLastTs || now)) / 1000);
        this._animLastTs = now;
        const speed = Math.max(0.05, Math.min(5.0, this.prefs.alphaAnimSpeed || 1.0));
        this._animPhase += dt * speed * 1.4;
        this._updateBackdropRender();
        this._animRafId = requestAnimationFrame(tick);
      };

      this._animRafId = requestAnimationFrame(tick);
    }

  _stopAlphaAnimLoop() {
      if (this._animRafId) {
        cancelAnimationFrame(this._animRafId);
        this._animRafId = null;
      }
      this._animLastTs = null;
    }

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
      if (this._activePopover && this._activePopover.classList.contains('qms-alpha-popover')) {
        this._closePopover();
        return;
      }
      this._closePopover();

      const p = this.prefs;
      const pop = makeElement('div', {
        className: 'qms-popover qms-alpha-popover',
        onmousedown: (e) => e.stopPropagation()
      });

      const syncAnimState = () => {
        if (this.previewBg === 'alpha' && p.alphaAnimEnabled && (p.alphaPulseSize || p.alphaOrbit)) {
          this._startAlphaAnimLoop();
        } else {
          this._stopAlphaAnimLoop();
        }
        this._updateBackdropRender();
        this._saveStudioPrefs();
      };

      const makeSlider = (label, min, max, step, getVal, setVal, fmt) => {
        const valEl = makeElement('span', { className: 'qms-tol-val' }, fmt(getVal()));
        const input = makeElement('input', {
          type: 'range', min: String(min), max: String(max), step: String(step), value: String(getVal()),
          style: { flex: '1', accentColor: '#00f2fe', cursor: 'pointer' },
          oninput: (e) => {
            const v = parseFloat(e.target.value);
            setVal(v);
            valEl.textContent = fmt(v);
            syncAnimState();
          }
        });
        return {
          row: makeElement('div', { className: 'qms-tol-row' }, [makeElement('span', { className: 'qms-alpha-lbl' }, label), input, valEl]),
          sync: () => { input.value = String(getVal()); valEl.textContent = fmt(getVal()); }
        };
      };

      const makeToggle = (label, getVal, setVal) => {
        const cb = makeElement('input', {
          type: 'checkbox', checked: !!getVal(), style: { accentColor: '#00e676', cursor: 'pointer' },
          onchange: (e) => { setVal(e.target.checked); syncAnimState(); }
        });
        return {
          el: makeElement('label', { className: 'qms-alpha-chk' }, [cb, makeElement('span', {}, label)]),
          sync: () => { cb.checked = !!getVal(); }
        };
      };

      const sSize = makeSlider('Grid Size', 8, 80, 1, () => p.alphaGridSize, (v) => { p.alphaGridSize = v; }, (v) => `${Math.round(v)}px`);
      const sBright = makeSlider('Brightness', 0, 100, 1, () => p.alphaBrightness, (v) => { p.alphaBrightness = v; }, (v) => `${Math.round(v)}%`);
      const sContrast = makeSlider('Contrast', 0, 100, 1, () => p.alphaContrast, (v) => { p.alphaContrast = v; }, (v) => `${Math.round(v)}%`);
      const tAnim = makeToggle('Animate Grid', () => p.alphaAnimEnabled, (v) => { p.alphaAnimEnabled = v; });
      const sSpeed = makeSlider('Speed', 0.1, 3.0, 0.1, () => p.alphaAnimSpeed, (v) => { p.alphaAnimSpeed = v; }, (v) => `${v.toFixed(1)}x`);
      const tPulse = makeToggle('Pulse Size', () => p.alphaPulseSize, (v) => { p.alphaPulseSize = v; });
      const sPulseAmt = makeSlider('Pulse Depth', 0, 50, 1, () => p.alphaPulseAmount, (v) => { p.alphaPulseAmount = v; }, (v) => `±${Math.round(v)}%`);
      const tOrbit = makeToggle('Circle Orbit', () => p.alphaOrbit, (v) => { p.alphaOrbit = v; });
      const sOrbitR = makeSlider('Orbit Radius', 0, 48, 1, () => p.alphaOrbitRadius, (v) => { p.alphaOrbitRadius = v; }, (v) => `${Math.round(v)}px`);

      const resetBtn = makeElement('button', {
        className: 'qms-btn',
        style: { padding: '2px 7px', fontSize: '10px', color: '#ffd700' },
        onclick: () => {
          Object.assign(p, {
            alphaGridSize: 24, alphaBrightness: 14, alphaContrast: 10,
            alphaAnimEnabled: false, alphaAnimSpeed: 1.0,
            alphaPulseSize: true, alphaPulseAmount: 22, alphaOrbit: true, alphaOrbitRadius: 16
          });
          [sSize, sBright, sContrast, tAnim, sSpeed, tPulse, sPulseAmt, tOrbit, sOrbitR].forEach(c => c.sync());
          syncAnimState();
        }
      }, '↺ Reset');

      pop.append(
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('span', { className: 'qms-pop-title' }, '🏁 Alpha Grid'),
          makeElement('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } }, [
            resetBtn,
            makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' }, onclick: () => this._closePopover() }, '✕')
          ])
        ]),
        sSize.row,
        sBright.row,
        sContrast.row,
        makeElement('div', { className: 'qms-alpha-divider' }, [tAnim.el]),
        sSpeed.row,
        makeElement('div', { className: 'qms-alpha-pair' }, [tPulse.el, tOrbit.el]),
        sPulseAmt.row,
        sOrbitR.row
      );

      this._positionAndBindPopover(pop, anchorBtn, '');
      pop.style.top = '10px';
    }
  _findNonOverlappingOrigin(dispW, dispH, preferredCenter = null) {
      const vpW = this.viewport?.clientWidth || 1000;
      const vpH = this.viewport?.clientHeight || 680;
      const z = this.zoom || 1.0;

      const padX = 24 / z;
      const padTop = 58 / z; // Keep room for floating header above plate
      const padBot = 24 / z;

      const viewLeft = (-this.panX) / z + padX;
      const viewTop = (-this.panY) / z + padTop;
      const viewRight = (vpW - this.panX) / z - padX;
      const viewBottom = (vpH - this.panY) / z - padBot;

      const maxX = Math.max(viewLeft, viewRight - dispW);
      const maxY = Math.max(viewTop, viewBottom - dispH);
      const clampPt = (x, y) => ({
        x: Math.round(Math.max(viewLeft, Math.min(maxX, x))),
        y: Math.round(Math.max(viewTop, Math.min(maxY, y)))
      });

      const viewCenterX = (viewLeft + viewRight) / 2;
      const viewCenterY = (viewTop + viewBottom) / 2;

      if (this.plates.length === 0) {
        if (preferredCenter) {
          return clampPt(preferredCenter.x - dispW / 2, preferredCenter.y - dispH / 2);
        }
        return clampPt(viewCenterX - dispW / 2, viewCenterY - dispH / 2);
      }

      if (preferredCenter) {
        return clampPt(preferredCenter.x - dispW / 2, preferredCenter.y - dispH / 2);
      }

      const gap = 24 / z;
      const candidates = [];
      const last = this.plates[this.plates.length - 1];

      // Candidate slots around existing plates + staggered cascade
      this.plates.forEach(p => {
        candidates.push({ x: p.x + p.width + gap, y: p.y });
        candidates.push({ x: p.x - dispW - gap, y: p.y });
        candidates.push({ x: p.x, y: p.y + p.height + gap });
      });
      candidates.push({ x: last.x + 38 / z, y: last.y + 38 / z });
      candidates.push({ x: viewLeft, y: viewTop });
      candidates.push({ x: viewCenterX - dispW / 2, y: viewCenterY - dispH / 2 });

      const overlapArea = (ax, ay, aw, ah, bx, by, bw, bh) => {
        const ix = Math.max(0, Math.min(ax + aw, bx + bw) - Math.max(ax, bx));
        const iy = Math.max(0, Math.min(ay + ah, by + bh) - Math.max(ay, by));
        return ix * iy;
      };

      let best = clampPt(last.x + 38 / z, last.y + 38 / z);
      let bestScore = Infinity;

      candidates.forEach(raw => {
        const pt = clampPt(raw.x, raw.y);
        let overlap = 0;
        this.plates.forEach(p => {
          overlap += overlapArea(pt.x, pt.y, dispW, dispH, p.x, p.y, p.width, p.height);
        });
        // Slight tie-breaker favoring clean proximity to center & avoiding exact duplicate corner
        const exactDup = this.plates.some(p => Math.abs(p.x - pt.x) < 8 && Math.abs(p.y - pt.y) < 8) ? 500000 : 0;
        const distCenter = Math.hypot((pt.x + dispW / 2) - viewCenterX, (pt.y + dispH / 2) - viewCenterY);
        const score = overlap * 10 + exactDup + distCenter * 0.25;
        if (score < bestScore) {
          bestScore = score;
          best = pt;
        }
      });

      return best;
    }
  _showDropOnPlateChoice(targetPlate, droppedImg, vpX, vpY, showAddSeparate = true) {
      this._closePopover();
      const dw = droppedImg.naturalWidth || droppedImg.width;
      const dh = droppedImg.naturalHeight || droppedImg.height;
      const base = targetPlate.originalImg || targetPlate.img;
      const baseSrc = (base instanceof HTMLCanvasElement) ? base.toDataURL() : base.src;
      const dropSrc = (droppedImg instanceof HTMLCanvasElement) ? droppedImg.toDataURL() : droppedImg.src;

      const card = makeElement('div', {
        className: 'qms-popover qms-drop-choice-card',
        onmousedown: (e) => e.stopPropagation()
      }, [
        makeElement('div', { className: 'qms-pop-title' }, `Same Size Image (${dw}×${dh})`),
        makeElement('div', { className: 'qms-drop-pair-preview' }, [
          makeElement('img', { src: baseSrc, className: 'qms-pop-thumb' }),
          makeElement('span', { style: { color: '#00f2fe', fontWeight: '800', fontSize: '13px' } }, '+'),
          makeElement('img', { src: dropSrc, className: 'qms-pop-thumb' })
        ]),
        makeElement('button', {
          className: 'qms-btn primary',
          style: { justifyContent: 'center', width: '100%', padding: '7px 10px' },
          onclick: () => {
            this._closePopover();
            this.selectPlate(targetPlate);
            this._applyDualKnockout(targetPlate, droppedImg);
          }
        }, '🪄 Strip Background (2-BG Diff)'),
        makeElement('button', {
          className: 'qms-btn',
          style: { justifyContent: 'center', width: '100%', padding: '7px 10px', color: '#f472b6', borderColor: 'rgba(244, 114, 182, 0.5)' },
          onclick: () => {
            this._closePopover();
            this.selectPlate(targetPlate);
            this._startGarbageMaskFlow(targetPlate, droppedImg);
          }
        }, '🎭 Attach as Garbage Mask'),
        showAddSeparate ? makeElement('button', {
          className: 'qms-btn',
          style: { justifyContent: 'center', width: '100%', padding: '6px 10px' },
          onclick: () => {
            this._closePopover();
            this.addImagePlate(droppedImg);
          }
        }, '🖼️ Add as Separate Image') : null,
        makeElement('button', {
          className: 'qms-btn',
          style: { justifyContent: 'center', width: '100%', padding: '4px 8px', fontSize: '10.5px', color: '#94a3b8' },
          onclick: () => this._closePopover()
        }, 'Cancel')
      ].filter(Boolean));

      this.viewport.appendChild(card);
      this._activePopover = card;

      const vpW = this.viewport.clientWidth || 800;
      const vpH = this.viewport.clientHeight || 500;
      const cw = card.offsetWidth || 280;
      const ch = card.offsetHeight || 235;
      card.style.left = `${Math.round(Math.max(12, Math.min(vpW - cw - 12, vpX - cw / 2)))}px`;
      card.style.top = `${Math.round(Math.max(12, Math.min(vpH - ch - 12, vpY - ch / 2)))}px`;

      this._onPopOutside = (ev) => {
        if (this._activePopover && !this._activePopover.contains(ev.target)) {
          this._closePopover();
        }
      };
      setTimeout(() => window.addEventListener('mousedown', this._onPopOutside), 20);
    }
  _colorToHex(colorStr) {
      if (!colorStr) return '#0284c7';
      const str = String(colorStr).trim();
      if (str.startsWith('#')) return str;
      const m = str.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
      if (!m) return '#0284c7';
      const toHex = (n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
      return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
    }

  _handleSoftBrushButtonClick(plate, anchorBtn) {
      if (this._brushPlateId === plate.id && this._activePopover) {
        this._closePopover();
        return;
      }

      this._closePopover();
      this._brushPlateId = plate.id;
      if (this.prefs.brushTarget === 'mask') {
        this._ensurePlateGarbageMask(plate);
        plate.showMask = true;
      }
      this._renderAll();
      this._openSoftBrushPopover(plate, anchorBtn);
      this.showToast('🧹 Soft Brush active • [ / ] resizes brush');
    }

  _openSoftBrushPopover(plate, anchorBtn) {
      const p = this.prefs;
      const pop = makeElement('div', {
        className: 'qms-popover qms-brush-popover',
        onmousedown: (e) => e.stopPropagation()
      });

      const targetImageBtn = makeElement('button', {
        className: `qms-seg-btn ${p.brushTarget !== 'mask' ? 'active' : ''}`,
        style: { flex: '1', justifyContent: 'center' }
      }, '🖼️ Image Alpha');

      const targetMaskBtn = makeElement('button', {
        className: `qms-seg-btn ${p.brushTarget === 'mask' ? 'active' : ''}`,
        style: { flex: '1', justifyContent: 'center' }
      }, '🎭 Garbage Mask');

      const actionLeftBtn = makeElement('button', { className: 'qms-seg-btn', style: { flex: '1', justifyContent: 'center' } });
      const actionRightBtn = makeElement('button', { className: 'qms-seg-btn', style: { flex: '1', justifyContent: 'center' } });

      const maskExtraRow = makeElement('div', { className: 'qms-alpha-divider', style: { gap: '6px' } });
      const showMaskCb = makeElement('input', {
        type: 'checkbox',
        checked: !!plate.showMask,
        style: { accentColor: '#f472b6', cursor: 'pointer' },
        onchange: (e) => {
          plate.showMask = e.target.checked;
          this._renderAll();
        }
      });
      const maskColorDot = makeElement('span', {
        className: 'qms-plate-bg-chip',
        style: { background: plate.garbageMask?.color || p.maskColor || 'rgb(255, 45, 130)' }
      });
      const maskColorBtn = makeElement('button', {
        className: 'qms-hdr-btn qms-plate-bg-btn',
        title: 'Pick Garbage Mask display color using your Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          const cur = plate.garbageMask?.color || p.maskColor || 'rgb(255, 45, 130)';
          this._colorPicker.openSmartPicker(maskColorBtn, cur, (newCol) => {
            p.maskColor = newCol;
            this._saveStudioPrefs();
            maskColorDot.style.background = newCol;
            if (plate.garbageMask) {
              this._recolorMaskCanvas(plate, newCol);
              plate.showMask = true;
              showMaskCb.checked = true;
              this._renderAll();
            }
          });
        }
      }, [maskColorDot, makeElement('span', {}, 'Color')]);

      const invertMaskBtn = makeElement('button', {
        className: 'qms-btn',
        style: { padding: '3px 7px', fontSize: '10px', color: '#f472b6' },
        title: 'Invert Garbage Mask',
        onclick: () => {
          const gm = this._ensurePlateGarbageMask(plate);
          gm.invert = !gm.invert;
          p.maskInvert = gm.invert;
          this._saveStudioPrefs();
          if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
            this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
          } else {
            this._renderAll();
          }
          this.showToast(gm.invert ? '⇄ Mask inverted' : '⇄ Mask normal');
        }
      }, '⇄ Invert');

      maskExtraRow.append(
        makeElement('label', { className: 'qms-alpha-chk' }, [showMaskCb, makeElement('span', {}, 'Show')]),
        maskColorBtn,
        invertMaskBtn
      );

      const syncModeUi = () => {
        const isMask = p.brushTarget === 'mask';
        targetImageBtn.classList.toggle('active', !isMask);
        targetMaskBtn.classList.toggle('active', isMask);
        maskExtraRow.style.display = isMask ? 'flex' : 'none';
        if (isMask) {
          actionLeftBtn.textContent = '🖌️ Paint Mask';
          actionRightBtn.textContent = '🧹 Erase Mask';
          actionLeftBtn.classList.toggle('active', p.maskBrushAction !== 'erase');
          actionRightBtn.classList.toggle('active', p.maskBrushAction === 'erase');
        } else {
          actionLeftBtn.textContent = '🧹 Erase Alpha';
          actionRightBtn.textContent = '✨ Restore';
          actionLeftBtn.classList.toggle('active', p.brushMode !== 'restore');
          actionRightBtn.classList.toggle('active', p.brushMode === 'restore');
        }
      };

      targetImageBtn.onclick = () => { p.brushTarget = 'image'; this._saveStudioPrefs(); syncModeUi(); };
      targetMaskBtn.onclick = () => {
        p.brushTarget = 'mask';
        this._ensurePlateGarbageMask(plate);
        plate.showMask = true;
        showMaskCb.checked = true;
        this._saveStudioPrefs();
        syncModeUi();
        this._renderAll();
      };
      actionLeftBtn.onclick = () => {
        if (p.brushTarget === 'mask') p.maskBrushAction = 'paint'; else p.brushMode = 'erase';
        this._saveStudioPrefs();
        syncModeUi();
      };
      actionRightBtn.onclick = () => {
        if (p.brushTarget === 'mask') p.maskBrushAction = 'erase'; else p.brushMode = 'restore';
        this._saveStudioPrefs();
        syncModeUi();
      };
      syncModeUi();

      const makeSlider = (label, min, max, step, getVal, setVal, fmt) => {
        const valEl = makeElement('span', { className: 'qms-tol-val' }, fmt(getVal()));
        const input = makeElement('input', {
          type: 'range', min: String(min), max: String(max), step: String(step), value: String(getVal()),
          style: { flex: '1', accentColor: '#f59e0b', cursor: 'pointer' },
          oninput: (e) => {
            const v = parseInt(e.target.value, 10);
            setVal(v);
            valEl.textContent = fmt(v);
            this._saveStudioPrefs();
          }
        });
        return {
          row: makeElement('div', { className: 'qms-tol-row' }, [makeElement('span', { className: 'qms-alpha-lbl' }, label), input, valEl]),
          sync: () => { input.value = String(getVal()); valEl.textContent = fmt(getVal()); }
        };
      };

      const sSize = makeSlider('Size [ / ]', 6, 180, 2, () => p.brushSize, (v) => { p.brushSize = v; }, (v) => `${v}px`);
      const sBlur = makeSlider('Edge Blur', 0, 100, 1, () => p.brushSoftness, (v) => { p.brushSoftness = v; }, (v) => `${v}%`);
      const sStrength = makeSlider('Strength', 10, 100, 5, () => p.brushStrength, (v) => { p.brushStrength = v; }, (v) => `${v}%`);

      pop.append(
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('span', { className: 'qms-pop-title', style: { color: '#f59e0b' } }, '🧹 Soft Brush'),
          makeElement('button', {
            className: 'qms-btn primary',
            style: { padding: '3px 10px', fontSize: '10.5px' },
            onclick: () => this._closePopover()
          }, '✓ Done')
        ]),
        makeElement('div', { className: 'qms-seg', style: { width: '100%', boxSizing: 'border-box' } }, [targetImageBtn, targetMaskBtn]),
        makeElement('div', { className: 'qms-seg', style: { width: '100%', boxSizing: 'border-box' } }, [actionLeftBtn, actionRightBtn]),
        sSize.row,
        sBlur.row,
        sStrength.row,
        maskExtraRow
      );

      this._brushPopoverControls = { syncSize: () => sSize.sync() };
      this._positionAndBindPopover(pop, anchorBtn || '.qms-brush-btn', '.qms-plate.selected, .smart-picker-surface');
    }
  _startBrushStroke(plate, e) {
      const isMaskTarget = this.prefs.brushTarget === 'mask';
      const base = plate.originalImg || plate.img;
      const w = base.naturalWidth || base.width;
      const h = base.naturalHeight || base.height;
      if (!w || !h) return;

      const scaleX = w / plate.width;
      const scaleY = h / plate.height;
      const radiusNative = Math.max(2, (this.prefs.brushSize / 2) * ((scaleX + scaleY) / 2));
      const softness = Math.max(0, Math.min(1, (this.prefs.brushSoftness ?? 65) / 100));
      const strength = Math.max(0.05, Math.min(1, (this.prefs.brushStrength ?? 100) / 100));

      const toNativePt = (ev) => {
        const vpRect = this.viewport.getBoundingClientRect();
        const wx = (ev.clientX - vpRect.left - this.panX) / this.zoom;
        const wy = (ev.clientY - vpRect.top - this.panY) / this.zoom;
        return [(wx - plate.x) * scaleX, (wy - plate.y) * scaleY];
      };

      if (isMaskTarget) {
        const gm = this._ensurePlateGarbageMask(plate);
        plate.showMask = true;

        const preMaskSnapshot = document.createElement('canvas');
        preMaskSnapshot.width = gm.w;
        preMaskSnapshot.height = gm.h;
        preMaskSnapshot.getContext('2d').drawImage(gm.canvas, 0, 0);

        const workMask = document.createElement('canvas');
        workMask.width = gm.w;
        workMask.height = gm.h;
        const workCtx = workMask.getContext('2d');
        workCtx.drawImage(preMaskSnapshot, 0, 0);

        this.history.push({
          label: this.prefs.maskBrushAction === 'erase' ? 'Erase Mask' : 'Paint Mask',
          selectedId: this.selectedId,
          selectedAnnId: this.selectedAnnId,
          activeKnotIdx: this.activeKnotIdx,
          plates: this.plates.map(p => (p.id === plate.id ? this._clonePlateForSnapshot(p, null, preMaskSnapshot) : this._clonePlateForSnapshot(p))),
          annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
        });
        if (this.history.length > this._maxHistory) this.history.shift();
        if (this.undoBtn) this.undoBtn.disabled = false;

        if (!plate._liveMaskEl) this._renderAll();
        const liveMaskEl = plate._liveMaskEl;

        const syncLiveMask = () => {
          if (liveMaskEl instanceof HTMLCanvasElement) {
            const lCtx = liveMaskEl.getContext('2d');
            lCtx.clearRect(0, 0, gm.w, gm.h);
            lCtx.drawImage(workMask, 0, 0);
          }
        };

        const mode = this.prefs.maskBrushAction === 'erase' ? 'erase' : 'paint-mask';
        const maskRgb = this._parseRgbTuple(gm.color || this.prefs.maskColor);
        let prevPt = toNativePt(e);
        this._dabBrush(workCtx, null, gm.w, gm.h, prevPt[0], prevPt[1], radiusNative, softness, strength, mode, maskRgb);
        syncLiveMask();
        this._updateBrushReticle(e);

        const stepDist = Math.max(1.5, radiusNative * (strength < 0.9 ? 0.34 : 0.22));
        const onMove = (ev) => {
          this._updateBrushReticle(ev);
          const pt = toNativePt(ev);
          const dist = Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
          const steps = Math.max(1, Math.ceil(dist / stepDist));
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            this._dabBrush(workCtx, null, gm.w, gm.h, prevPt[0] + (pt[0] - prevPt[0]) * t, prevPt[1] + (pt[1] - prevPt[1]) * t, radiusNative, softness, strength, mode, maskRgb);
          }
          prevPt = pt;
          syncLiveMask();
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          gm.canvas = workMask;
          if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
            this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
          } else {
            this._renderAll();
          }
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return;
      }

      // Image Alpha Erase / Restore
      const curImg = plate.img;
      const preSnapshotCanvas = document.createElement('canvas');
      preSnapshotCanvas.width = w;
      preSnapshotCanvas.height = h;
      preSnapshotCanvas.getContext('2d').drawImage(curImg, 0, 0, w, h);

      const workCanvas = document.createElement('canvas');
      workCanvas.width = w;
      workCanvas.height = h;
      const workCtx = workCanvas.getContext('2d');
      workCtx.drawImage(preSnapshotCanvas, 0, 0);

      let liveCanvas = plate._liveMediaEl;
      if (!(liveCanvas instanceof HTMLCanvasElement)) {
        liveCanvas = document.createElement('canvas');
        liveCanvas.width = w;
        liveCanvas.height = h;
        liveCanvas.className = 'qms-plate-media';
        if (plate._liveMediaEl && plate._liveMediaEl.parentElement) {
          plate._liveMediaEl.parentElement.replaceChild(liveCanvas, plate._liveMediaEl);
        }
        plate._liveMediaEl = liveCanvas;
      }

      if (!plate._brushOrigCanvas) {
        const orig = plate.originalImg || curImg;
        const oc = document.createElement('canvas');
        oc.width = w;
        oc.height = h;
        oc.getContext('2d').drawImage(orig, 0, 0, w, h);
        plate._brushOrigCanvas = oc;
      }

      this.history.push({
        label: this.prefs.brushMode === 'restore' ? 'Restore Brush' : 'Soft Alpha Brush',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        plates: this.plates.map(p => (p.id === plate.id ? this._clonePlateForSnapshot(p, preSnapshotCanvas) : this._clonePlateForSnapshot(p))),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      });
      if (this.history.length > this._maxHistory) this.history.shift();
      if (this.undoBtn) this.undoBtn.disabled = false;

      const mode = this.prefs.brushMode === 'restore' ? 'restore' : 'erase';
      const syncLiveCanvas = () => {
        const lCtx = liveCanvas.getContext('2d');
        lCtx.clearRect(0, 0, w, h);
        lCtx.drawImage(workCanvas, 0, 0);
      };

      let prevPt = toNativePt(e);
      this._dabBrush(workCtx, plate._brushOrigCanvas, w, h, prevPt[0], prevPt[1], radiusNative, softness, strength, mode);
      syncLiveCanvas();
      this._updateBrushReticle(e);

      const stepDist = Math.max(1.5, radiusNative * (strength < 0.9 ? 0.34 : 0.22));
      const onMove = (ev) => {
        this._updateBrushReticle(ev);
        const pt = toNativePt(ev);
        const dist = Math.hypot(pt[0] - prevPt[0], pt[1] - prevPt[1]);
        const steps = Math.max(1, Math.ceil(dist / stepDist));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          this._dabBrush(workCtx, plate._brushOrigCanvas, w, h, prevPt[0] + (pt[0] - prevPt[0]) * t, prevPt[1] + (pt[1] - prevPt[1]) * t, radiusNative, softness, strength, mode);
        }
        prevPt = pt;
        syncLiveCanvas();
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        plate.img = workCanvas;
        plate.hasAlpha = true;
        this._renderAll();
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _dabBrush(ctx, origCanvas, w, h, lx, ly, r, softness, strength, mode, maskRgb = [255, 45, 130]) {
      const innerR = r * Math.max(0, 1 - softness * 0.95);

      if (mode === 'erase') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const grad = ctx.createRadialGradient(lx, ly, innerR, lx, ly, r);
        grad.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
        grad.addColorStop(0.5, `rgba(0, 0, 0, ${strength * (softness > 0.2 ? 0.45 : 0.85)})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      if (mode === 'paint-mask') {
        const [mr, mg, mb] = maskRgb;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        const grad = ctx.createRadialGradient(lx, ly, innerR, lx, ly, r);
        grad.addColorStop(0, `rgba(${mr}, ${mg}, ${mb}, ${strength})`);
        grad.addColorStop(0.5, `rgba(${mr}, ${mg}, ${mb}, ${strength * (softness > 0.2 ? 0.45 : 0.85)})`);
        grad.addColorStop(1, `rgba(${mr}, ${mg}, ${mb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const sx = Math.max(0, Math.floor(lx - r - 1));
      const sy = Math.max(0, Math.floor(ly - r - 1));
      const sw = Math.min(w - sx, Math.ceil(lx + r + 1) - sx);
      const sh = Math.min(h - sy, Math.ceil(ly + r + 1) - sy);
      if (sw <= 0 || sh <= 0 || !origCanvas) return;

      if (!this._brushScratch) this._brushScratch = document.createElement('canvas');
      const scratch = this._brushScratch;
      scratch.width = sw;
      scratch.height = sh;
      const sCtx = scratch.getContext('2d');

      sCtx.clearRect(0, 0, sw, sh);
      sCtx.globalCompositeOperation = 'source-over';
      sCtx.drawImage(origCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

      const cx = lx - sx;
      const cy = ly - sy;
      const grad = sCtx.createRadialGradient(cx, cy, innerR, cx, cy, r);
      grad.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      grad.addColorStop(0.5, `rgba(0, 0, 0, ${strength * (softness > 0.2 ? 0.45 : 0.85)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.globalCompositeOperation = 'destination-in';
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, sw, sh);

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratch, sx, sy);
      ctx.restore();
    }

  _updateBrushReticle(e) {
      if (!this._brushPlateId || !this.viewport || !e) {
        this._hideBrushReticle();
        return;
      }
      const vpRect = this.viewport.getBoundingClientRect();
      const mx = e.clientX - vpRect.left;
      const my = e.clientY - vpRect.top;
      if (mx < 0 || my < 0 || mx > vpRect.width || my > vpRect.height) {
        this._hideBrushReticle();
        return;
      }

      if (!this._brushReticleEl) {
        this._brushReticleEl = makeElement('div', { className: 'qms-brush-reticle' }, [
          makeElement('div', { className: 'qms-brush-reticle-inner' })
        ]);
        this.viewport.appendChild(this._brushReticleEl);
      }

      const isMask = this.prefs.brushTarget === 'mask';
      const ringCol = isMask
        ? (this.prefs.maskBrushAction === 'erase' ? '#ffd700' : (this.prefs.maskColor || '#f472b6'))
        : (this.prefs.brushMode === 'restore' ? '#00e676' : '#00f2fe');

      const diam = Math.max(6, (this.prefs.brushSize || 44) * this.zoom);
      const softness = Math.max(0, Math.min(1, (this.prefs.brushSoftness ?? 65) / 100));
      const innerDiam = Math.max(2, diam * Math.max(0.05, 1 - softness * 0.95));

      this._brushReticleEl.style.display = 'flex';
      this._brushReticleEl.style.width = `${diam}px`;
      this._brushReticleEl.style.height = `${diam}px`;
      this._brushReticleEl.style.left = `${mx}px`;
      this._brushReticleEl.style.top = `${my}px`;
      this._brushReticleEl.style.borderColor = ringCol;

      const inner = this._brushReticleEl.firstElementChild;
      if (inner) {
        inner.style.width = `${innerDiam}px`;
        inner.style.height = `${innerDiam}px`;
        inner.style.borderColor = ringCol;
        inner.style.opacity = '0.6';
      }
    }
  _hideBrushReticle() {
      if (this._brushReticleEl) {
        this._brushReticleEl.style.display = 'none';
      }
    }

  _setPlateBackdropFill(plate, hexOrNull) {
      if (!plate) return;
      plate.backdropFill = hexOrNull;
      if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
        this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill, false);
      } else {
        this._renderAll();
      }
    }

  async _handlePairMaskButtonClick(plate, anchorBtn) {
      if (this._activePopover && this._activePopover.classList.contains('qms-pair-popover')) {
        this._closePopover();
        return;
      }

      let clipboardImg = null;
      try {
        if (navigator.clipboard && navigator.clipboard.read) {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imgType = item.types.find(t => t.startsWith('image/'));
            if (imgType) {
              const blob = await item.getType(imgType);
              clipboardImg = await this._blobToImage(blob);
              break;
            }
          }
        }
      } catch (err) {}

      const otherPlates = this.plates.filter(p => p.id !== plate.id);
      this._openPairSourcePopover(plate, anchorBtn, clipboardImg, otherPlates);
    }

  _openPairSourcePopover(plate, anchorBtn, clipboardImg, otherPlates) {
      this._closePopover();

      const pop = makeElement('div', {
        className: 'qms-popover qms-pair-popover',
        onmousedown: (e) => e.stopPropagation()
      });

      pop.appendChild(makeElement('div', { className: 'qms-pop-title' }, 'Background Removal & Masking'));

      if (clipboardImg) {
        const cw = clipboardImg.naturalWidth || clipboardImg.width;
        const ch = clipboardImg.naturalHeight || clipboardImg.height;
        pop.appendChild(makeElement('button', {
          className: 'qms-pop-option',
          onclick: () => {
            this._closePopover();
            this._handleSuppliedPairImage(plate, clipboardImg, anchorBtn);
          }
        }, [
          makeElement('img', { src: clipboardImg.src, className: 'qms-pop-thumb' }),
          makeElement('div', { className: 'qms-pop-meta' }, [
            makeElement('strong', { style: { color: '#00e676' } }, '📋 Use Clipboard Image'),
            makeElement('span', {}, `${cw}×${ch}px • 2-BG or Garbage Mask`)
          ])
        ]));
      }

      otherPlates.forEach((other, idx) => {
        const srcImg = other.originalImg || other.img;
        const thumbSrc = (srcImg instanceof HTMLCanvasElement) ? srcImg.toDataURL() : srcImg.src;
        const ow = srcImg.naturalWidth || srcImg.width;
        const oh = srcImg.naturalHeight || srcImg.height;
        pop.appendChild(makeElement('button', {
          className: 'qms-pop-option',
          onclick: () => {
            this._closePopover();
            this._handleSuppliedPairImage(plate, srcImg, anchorBtn);
          }
        }, [
          makeElement('img', { src: thumbSrc, className: 'qms-pop-thumb' }),
          makeElement('div', { className: 'qms-pop-meta' }, [
            makeElement('strong', { style: { color: '#00f2fe' } }, `🖼️ Use Canvas Image #${idx + 1}`),
            makeElement('span', {}, `${ow}×${oh}px • 2-BG or Garbage Mask`)
          ])
        ]));
      });

      pop.appendChild(makeElement('button', {
        className: 'qms-pop-disk-btn',
        onclick: () => {
          this._closePopover();
          this._pendingSecondBgPlate = plate;
          this._pendingPairAnchorBtn = anchorBtn;
          this.secondBgFileInput.click();
        }
      }, '📁 Choose 2nd BG / Mask from Disk...'));

      pop.appendChild(makeElement('button', {
        className: 'qms-pop-disk-btn',
        style: { color: '#c084fc', borderColor: 'rgba(192, 132, 252, 0.45)' },
        onclick: () => {
          this._closePopover();
          this._openMattingStudio(plate);
        }
      }, '✨ Soft-Edge AI / Closed-Form Matte...'));

      this._positionAndBindPopover(pop, anchorBtn || '.qms-drop-target-btn', '');
    }
  _handleSuppliedPairImage(targetPlate, suppliedImg, anchorEl = null) {
      if (!targetPlate || !suppliedImg) return;
      const base = targetPlate.originalImg || targetPlate.img;
      const baseW = base.naturalWidth || base.width;
      const baseH = base.naturalHeight || base.height;
      const dropW = suppliedImg.naturalWidth || suppliedImg.width;
      const dropH = suppliedImg.naturalHeight || suppliedImg.height;

      if (Math.abs(dropW - baseW) > 2 || Math.abs(dropH - baseH) > 2) {
        this.showToast(`⚠️ Dimensions must match (${baseW}×${baseH} vs ${dropW}×${dropH}) to pair or mask`);
        return;
      }

      const vpRect = this.viewport.getBoundingClientRect();
      let vpX = (targetPlate.x + targetPlate.width / 2) * this.zoom + this.panX;
      let vpY = (targetPlate.y + targetPlate.height / 2) * this.zoom + this.panY;
      if (anchorEl) {
        const r = anchorEl.getBoundingClientRect();
        vpX = r.left - vpRect.left + r.width / 2;
        vpY = r.bottom - vpRect.top + 90;
      }
      this._showDropOnPlateChoice(targetPlate, suppliedImg, vpX, vpY, false);
    }

  _handleHuePickClick(plate, e) {
      if (!plate || !plate._hueBaseData || !this.viewport) return;
      const vpRect = this.viewport.getBoundingClientRect();
      const wx = (e.clientX - vpRect.left - this.panX) / this.zoom;
      const wy = (e.clientY - vpRect.top - this.panY) / this.zoom;

      const px = Math.floor(((wx - plate.x) / plate.width) * plate._hueBaseW);
      const py = Math.floor(((wy - plate.y) / plate.height) * plate._hueBaseH);
      if (px < 0 || px >= plate._hueBaseW || py < 0 || py >= plate._hueBaseH) return;

      const idx = (py * plate._hueBaseW + px) * 4;
      const r = plate._hueBaseData[idx];
      const g = plate._hueBaseData[idx + 1];
      const b = plate._hueBaseData[idx + 2];
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const delta = mx - mn;

      if (delta < 12) {
        this._pulsePickHudWarning('That spot is neutral gray — click a colored area to strip its hue');
        return;
      }

      let hue;
      if (mx === r) hue = ((g - b) / delta) % 6;
      else if (mx === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue *= 60;
      if (hue < 0) hue += 360;

      this._pickMode = null;
      this._pickPlateId = null;
      this._pickAnchorBtn = null;
      this._hideColorLoupe();

      this._pushHistory('Hue to Alpha');
      plate.hueInfo = { hue, tolerance: plate.hueInfo?.tolerance || 42 };
      this._huePickPlateId = plate.id;
      this._applyHueToAlpha(plate, hue, plate.hueInfo.tolerance, plate.backdropFill || null, true);

      // Query live header button after _renderAll() rebuilt the floating header
      const liveHueBtn = this.floatingHeaderHost?.querySelector('.qms-hue-btn');
      this._openHueAlphaPopover(plate, liveHueBtn);
    }
  _startGarbageMaskFlow(plate, maskImg) {
      if (!plate || !maskImg) return;
      const base = plate.originalImg || plate.img;
      const w = base.naturalWidth || base.width;
      const h = base.naturalHeight || base.height;
      if (!w || !h) return;

      const tempC = document.createElement('canvas');
      tempC.width = w;
      tempC.height = h;
      const mCtx = tempC.getContext('2d', { willReadFrequently: true });
      mCtx.drawImage(maskImg, 0, 0, w, h);
      const maskData = mCtx.getImageData(0, 0, w, h).data;

      let minAlpha = 255;
      let maxAlpha = 0;
      let maxChroma = 0;
      let minLuma = 255;
      let maxLuma = 0;

      const total = w * h;
      const step = Math.max(1, Math.floor(total / 8000));
      for (let i = 0; i < total; i += step) {
        const idx = i * 4;
        const r = maskData[idx], g = maskData[idx + 1], b = maskData[idx + 2], a = maskData[idx + 3];
        if (a < minAlpha) minAlpha = a;
        if (a > maxAlpha) maxAlpha = a;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        if (mx - mn > maxChroma) maxChroma = mx - mn;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }

      const maskColor = this.prefs.maskColor || 'rgb(255, 45, 130)';
      const hasNativeAlpha = (minAlpha < 245 && maxAlpha > 15);
      const isGrayscaleOpaque = (!hasNativeAlpha && maxChroma < 22 && (maxLuma - minLuma) > 20);

      if (hasNativeAlpha || isGrayscaleOpaque) {
        this._pushHistory('Attach Garbage Mask');
        const alphaBytes = new Uint8ClampedArray(total);
        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          alphaBytes[i] = hasNativeAlpha
            ? maskData[idx + 3]
            : Math.round(0.299 * maskData[idx] + 0.587 * maskData[idx + 1] + 0.114 * maskData[idx + 2]);
        }

        const maskCanvas = this._createMaskCanvasFromAlpha(w, h, alphaBytes, maskColor);
        plate.garbageMask = {
          canvas: maskCanvas,
          w,
          h,
          invert: Boolean(this.prefs.maskInvert),
          color: maskColor,
          sourceType: hasNativeAlpha ? 'alpha' : 'grayscale'
        };
        plate.showMask = true;

        if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
          this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
          this.showToast(`🎭 ${hasNativeAlpha ? 'Garbage mask' : 'Grayscale mask'} attached — protected areas updated`);
        } else {
          this._renderAll();
          this.showToast(`🎭 ${hasNativeAlpha ? 'Garbage mask' : 'Grayscale mask (white=protected)'} attached — ready for 🎨 Hue → Alpha`);
        }
        return;
      }

      // Opaque chromatic mask (e.g. hot pink painted over white): prompt user to click the background color to derive mask
      plate._maskImg = maskImg;
      plate._maskPreviewCanvas = tempC;
      plate._maskData = maskData;
      plate._maskW = w;
      plate._maskH = h;
      this._maskOverlayPlateId = plate.id;
      this._pickMode = 'mask';
      this._pickPlateId = plate.id;
      this._pickAnchorBtn = this.floatingHeaderHost.querySelector('.qms-mask-active-btn, .qms-drop-target-btn');
      this._renderAll();
    }

  _handleMaskPickClick(plate, e) {
      if (!plate || !plate._maskData || !this.viewport) return;
      const vpRect = this.viewport.getBoundingClientRect();
      const wx = (e.clientX - vpRect.left - this.panX) / this.zoom;
      const wy = (e.clientY - vpRect.top - this.panY) / this.zoom;

      const px = Math.floor(((wx - plate.x) / plate.width) * plate._maskW);
      const py = Math.floor(((wy - plate.y) / plate.height) * plate._maskH);
      if (px < 0 || px >= plate._maskW || py < 0 || py >= plate._maskH) return;

      const idx = (py * plate._maskW + px) * 4;
      const key = [plate._maskData[idx], plate._maskData[idx + 1], plate._maskData[idx + 2]];
      const w = plate._maskW;
      const h = plate._maskH;
      const total = w * h;
      const tol = Math.max(4, this.prefs.maskTolerance ?? 42);
      const feather = Math.max(1, this.prefs.maskFeather ?? 18);
      const alphaBytes = new Uint8ClampedArray(total);

      for (let i = 0; i < total; i++) {
        const mIdx = i * 4;
        const dist = Math.hypot(
          plate._maskData[mIdx] - key[0],
          plate._maskData[mIdx + 1] - key[1],
          plate._maskData[mIdx + 2] - key[2]
        );
        let a;
        if (dist <= tol) a = 0;
        else if (dist >= tol + feather) a = 255;
        else a = Math.round(((dist - tol) / feather) * 255);
        alphaBytes[i] = a;
      }

      const maskColor = this.prefs.maskColor || 'rgb(255, 45, 130)';
      const maskCanvas = this._createMaskCanvasFromAlpha(w, h, alphaBytes, maskColor);

      this._pickMode = null;
      this._pickPlateId = null;
      this._pickAnchorBtn = null;
      this._maskOverlayPlateId = null;
      plate._maskPreviewCanvas = null;
      plate._maskData = null;
      this._hideColorLoupe();

      this._pushHistory('Attach Garbage Mask');
      plate.garbageMask = {
        canvas: maskCanvas,
        w,
        h,
        invert: Boolean(this.prefs.maskInvert),
        color: maskColor,
        sourceType: 'color-derived'
      };
      plate.showMask = true;

      if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
        this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
      } else {
        this._renderAll();
      }

      const maskBtn = this.floatingHeaderHost.querySelector('.qms-mask-active-btn');
      if (maskBtn) this._openGarbageMaskPopover(plate, maskBtn);
      this.showToast('🎭 Single-color Garbage Mask ready — drawn area protected from Hue → Alpha');
    }
  _applyGarbageMask(plate, announce = true) {
      if (!plate || !plate._maskData || !plate.maskSettings) return;
      const w = plate._maskW;
      const h = plate._maskH;
      const mData = plate._maskData;
      const ms = plate.maskSettings;
      const tol = Math.max(2, ms.tolerance ?? 42);
      const feather = Math.max(1, ms.feather ?? 18);
      const key = ms.keyColor;

      // Build normalized keepAlpha[i] in [0, 1] (0 = transparent/cutout, 1 = opaque/kept)
      const keepMask = new Float32Array(w * h);
      const total = w * h;

      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        let keep;
        if (ms.hasNativeAlpha || !key) {
          keep = mData[idx + 3] / 255;
        } else {
          const dr = mData[idx] - key[0];
          const dg = mData[idx + 1] - key[1];
          const db = mData[idx + 2] - key[2];
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          // Closer to keyColor -> closer to 0 (transparent in mask)
          if (dist <= tol) keep = 0;
          else if (dist >= tol + feather) keep = 1;
          else keep = (dist - tol) / feather;
        }
        if (ms.invert) keep = 1 - keep;
        keepMask[i] = Math.max(0, Math.min(1, keep));
      }

      if (ms.mode === 'scope-hue') {
        // Mask scopes where Hue -> Alpha is allowed to strip!
        // keepMask === 0 means masked-out/protected from Hue strip (1 - keepMask = stripMask, or keepMask = allowStrip):
        // Wait: if user clicked hot pink over the background, keepMask=0 on hot pink, so (1 - keepMask) is 1 on background and 0 on car!
        // Even clearer: in scope-hue mode, keepMask=0 is the TRANSPARENT/STRIPPED region or PROTECTED region.
        // Let's make stripWeight = 1 - keepMask when inverted? No: if user paints pink over the CAR and clicks pink:
        // keepMask = 0 on car -> clicking "Invert" flips keepMask = 1 on car.
        // Better: let plate._hueScopeMask be (1 - keepMask) if they painted the car, OR keepMask!
        // Specifically: in Cutout mode, clicked color becomes transparent (keepMask=0).
        // In Scope Hue mode, clicked color is the region WHERE hue is stripped (stripRegion = 1 - keepMask),
        // so painting pink on the car and clicking pink strips hue ONLY on the car, and "Invert" flips it!
        const scopeMask = new Float32Array(total);
        for (let i = 0; i < total; i++) scopeMask[i] = 1 - keepMask[i];
        plate._hueScopeMask = scopeMask;

        const baseSrc = plate._preMaskImg || plate.originalImg || plate.img;
        plate._hueBaseImg = baseSrc;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(baseSrc, 0, 0, w, h);
        plate._hueBaseData = ctx.getImageData(0, 0, w, h).data;
        plate._hueBaseW = w;
        plate._hueBaseH = h;

        if (!plate.hueInfo) {
          this._renderAll();
          if (announce) this.showToast('🎭 Mask scoped! Now click 🎨 Hue → Alpha and pick the hue to strip');
          return;
        }
        this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, announce);
        return;
      }

      // Direct Alpha Cutout mode: mask purely drives image transparency
      plate._hueScopeMask = null;
      const baseSrc = plate._preMaskImg || plate.originalImg || plate.img;
      const srcC = document.createElement('canvas');
      srcC.width = w;
      srcC.height = h;
      const sCtx = srcC.getContext('2d', { willReadFrequently: true });
      sCtx.drawImage(baseSrc, 0, 0, w, h);
      const sData = sCtx.getImageData(0, 0, w, h).data;

      const outC = document.createElement('canvas');
      outC.width = w;
      outC.height = h;
      const oCtx = outC.getContext('2d');
      const oImg = oCtx.createImageData(w, h);
      const out = oImg.data;

      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        const aOut = Math.round(sData[idx + 3] * keepMask[i]);
        if (aOut <= 6) {
          out[idx] = 0;
          out[idx + 1] = 0;
          out[idx + 2] = 0;
          out[idx + 3] = 0;
        } else {
          out[idx] = sData[idx];
          out[idx + 1] = sData[idx + 1];
          out[idx + 2] = sData[idx + 2];
          out[idx + 3] = aOut >= 250 ? 255 : aOut;
        }
      }

      oCtx.putImageData(oImg, 0, 0);
      plate.img = outC;
      plate.hasAlpha = true;
      this._renderAll();
      if (announce) this.showToast('🎭 Applied garbage mask transparency');
    }

  _renderPickGuidanceHud() {
      if (!this.pickHudHost) return;
      this.pickHudHost.innerHTML = '';

      if (!this._pickMode || !this._pickPlateId) return;
      const plate = this.plates.find(p => p.id === this._pickPlateId);
      if (!plate) return;

      const isMask = this._pickMode === 'mask';
      const msg = isMask
        ? '🎭 Click the background color on the opaque mask (drawn color stays protected)'
        : '🎯 Click any color on the image to strip its hue to transparency';

      const pill = makeElement('div', {
        className: `qms-pick-hud ${isMask ? 'is-mask' : 'is-hue'}`,
        onmousedown: (e) => e.stopPropagation()
      }, [
        makeElement('span', { className: 'qms-pick-pulse-dot' }),
        makeElement('span', { className: 'qms-pick-msg' }, msg),
        makeElement('button', {
          className: 'qms-btn',
          style: { padding: '2px 8px', fontSize: '10.5px' },
          onclick: () => this._closePopover()
        }, 'Cancel [Esc]')
      ]);

      this.pickHudHost.appendChild(pill);
      this._pickHudPill = pill;

      const vpW = this.viewport.clientWidth || 800;
      const vpH = this.viewport.clientHeight || 500;
      const screenCx = (plate.x + plate.width / 2) * this.zoom + this.panX;
      const screenTop = plate.y * this.zoom + this.panY;
      const pw = pill.offsetWidth || 380;
      const ph = pill.offsetHeight || 36;

      const left = Math.max(12, Math.min(vpW - pw - 12, screenCx - pw / 2));
      let top = screenTop + 14;
      if (top < 54) top = 54;
      if (top > vpH - ph - 16) top = Math.max(12, vpH - ph - 16);

      pill.style.left = `${Math.round(left)}px`;
      pill.style.top = `${Math.round(top)}px`;
    }
  _pulsePickHudWarning(text) {
      if (this._pickHudPill) {
        const msgEl = this._pickHudPill.querySelector('.qms-pick-msg');
        if (msgEl) msgEl.textContent = `⚠️ ${text}`;
        this._pickHudPill.classList.remove('warn-shake');
        void this._pickHudPill.offsetWidth;
        this._pickHudPill.classList.add('warn-shake');
      } else {
        this.showToast(text);
      }
    }

  _updateColorLoupe(e) {
      if (!this._pickMode || !this._pickPlateId || !this.viewport) {
        this._hideColorLoupe();
        return;
      }
      const plate = this.plates.find(p => p.id === this._pickPlateId);
      if (!plate) {
        this._hideColorLoupe();
        return;
      }

      const srcData = this._pickMode === 'mask' ? plate._maskData : plate._hueBaseData;
      const srcW = this._pickMode === 'mask' ? plate._maskW : plate._hueBaseW;
      const srcH = this._pickMode === 'mask' ? plate._maskH : plate._hueBaseH;
      if (!srcData || !srcW || !srcH) return;

      const vpRect = this.viewport.getBoundingClientRect();
      const mx = e.clientX - vpRect.left;
      const my = e.clientY - vpRect.top;
      const wx = (mx - this.panX) / this.zoom;
      const wy = (my - this.panY) / this.zoom;
      const px = Math.floor(((wx - plate.x) / plate.width) * srcW);
      const py = Math.floor(((wy - plate.y) / plate.height) * srcH);

      if (px < 0 || px >= srcW || py < 0 || py >= srcH) {
        this._hideColorLoupe();
        return;
      }

      const idx = (py * srcW + px) * 4;
      const r = srcData[idx], g = srcData[idx + 1], b = srcData[idx + 2];

      if (!this._colorLoupeEl) {
        this._colorLoupeEl = makeElement('div', { className: 'qms-color-loupe' }, [
          makeElement('div', { className: 'qms-loupe-swatch' }),
          makeElement('span', { className: 'qms-loupe-label' })
        ]);
        this.viewport.appendChild(this._colorLoupeEl);
      }

      const swatchEl = this._colorLoupeEl.firstElementChild;
      const labelEl = this._colorLoupeEl.lastElementChild;
      swatchEl.style.background = `rgb(${r}, ${g}, ${b})`;

      if (this._pickMode === 'hue') {
        const mxC = Math.max(r, g, b), mnC = Math.min(r, g, b), delta = mxC - mnC;
        if (delta < 12) {
          labelEl.textContent = 'Neutral Gray';
        } else {
          let h;
          if (mxC === r) h = ((g - b) / delta) % 6;
          else if (mxC === g) h = (b - r) / delta + 2;
          else h = (r - g) / delta + 4;
          h *= 60;
          if (h < 0) h += 360;
          labelEl.textContent = `Hue ${Math.round(h)}°`;
        }
      } else {
        labelEl.textContent = `${r}, ${g}, ${b}`;
      }

      this._colorLoupeEl.style.display = 'inline-flex';
      this._colorLoupeEl.style.left = `${Math.round(Math.min(vpRect.width - 125, mx + 18))}px`;
      this._colorLoupeEl.style.top = `${Math.round(Math.max(10, my - 38))}px`;
    }

  _hideColorLoupe() {
      if (this._colorLoupeEl) {
        this._colorLoupeEl.style.display = 'none';
      }
    }

  _rebuildColorMaskPreview(plate) {
      if (!plate || !plate.garbageMask || plate.garbageMask.hasNativeAlpha) return;
      const gm = plate.garbageMask;
      const alphaArr = this._buildGarbageMaskAlphaArray(plate);
      if (!alphaArr) return;

      const c = document.createElement('canvas');
      c.width = gm.w;
      c.height = gm.h;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(gm.w, gm.h);
      const out = img.data;
      const src = gm.data;
      const total = gm.w * gm.h;
      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        out[idx] = src[idx];
        out[idx + 1] = src[idx + 1];
        out[idx + 2] = src[idx + 2];
        out[idx + 3] = Math.round(alphaArr[i] * 255);
      }
      ctx.putImageData(img, 0, 0);
      plate._maskPreviewCanvas = c;
    }

  _buildGarbageMaskAlphaArray(plate) {
      const gm = plate?.garbageMask;
      if (!gm || !gm.canvas) return null;
      const w = plate._hueBaseW || gm.w;
      const h = plate._hueBaseH || gm.h;
      let srcCanvas = gm.canvas;
      if (gm.w !== w || gm.h !== h) {
        srcCanvas = document.createElement('canvas');
        srcCanvas.width = w;
        srcCanvas.height = h;
        srcCanvas.getContext('2d').drawImage(gm.canvas, 0, 0, w, h);
      }
      const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
      const data = ctx.getImageData(0, 0, w, h).data;
      const total = w * h;
      const maskAlpha = new Float32Array(total);
      const invert = Boolean(gm.invert);

      for (let i = 0; i < total; i++) {
        let a = data[i * 4 + 3] / 255;
        if (invert) a = 1 - a;
        maskAlpha[i] = Math.max(0, Math.min(1, a));
      }
      return maskAlpha;
    }
  _computeSmartDisplaySize(natW, natH) {
      const vpW = this.viewport?.clientWidth || 1000;
      const vpH = this.viewport?.clientHeight || 680;
      const maxW = Math.max(320, Math.round((vpW - 64) * 0.72));
      const maxH = Math.max(240, Math.round((vpH - 96) * 0.72));

      let dispW = natW;
      let dispH = natH;
      if (dispW > maxW || dispH > maxH) {
        const ratio = Math.min(maxW / dispW, maxH / dispH);
        dispW = Math.round(dispW * ratio);
        dispH = Math.round(dispH * ratio);
      }
      return { dispW, dispH };
    }

  _clonePlateForSnapshot(p, frozenImg = null, frozenMaskCanvas = null) {
      const copy = { ...p };
      if (frozenImg) copy.img = frozenImg;
      if (p.garbageMask) {
        copy.garbageMask = {
          ...p.garbageMask,
          canvas: frozenMaskCanvas || p.garbageMask.canvas
        };
      }
      return copy;
    }

  _ensurePlateGarbageMask(plate) {
      if (!plate) return null;
      if (plate.garbageMask?.canvas) return plate.garbageMask;

      const base = plate.originalImg || plate.img;
      const w = base.naturalWidth || base.width || plate.width;
      const h = base.naturalHeight || base.height || plate.height;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      plate.garbageMask = {
        canvas: c,
        w,
        h,
        invert: false,
        color: this.prefs.maskColor || 'rgb(255, 45, 130)'
      };
      return plate.garbageMask;
    }

  _parseRgbTuple(colorStr) {
      const arr = (typeof AppColorUtils !== 'undefined' && AppColorUtils.rgbStringToRgbArray)
        ? AppColorUtils.rgbStringToRgbArray(colorStr)
        : null;
      return arr || [255, 45, 130];
    }

  _recolorMaskCanvas(plate, newColorStr) {
      const gm = plate?.garbageMask;
      if (!gm || !gm.canvas) return;
      gm.color = newColorStr;
      const [mr, mg, mb] = this._parseRgbTuple(newColorStr);
      const ctx = gm.canvas.getContext('2d', { willReadFrequently: true });
      const imgData = ctx.getImageData(0, 0, gm.w, gm.h);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 0) {
          data[i] = mr;
          data[i + 1] = mg;
          data[i + 2] = mb;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

  _createMaskCanvasFromAlpha(w, h, alphaBytes, colorStr) {
      const [mr, mg, mb] = this._parseRgbTuple(colorStr);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(w, h);
      const out = img.data;
      const total = w * h;
      for (let i = 0; i < total; i++) {
        const a = alphaBytes[i];
        if (a > 0) {
          const idx = i * 4;
          out[idx] = mr;
          out[idx + 1] = mg;
          out[idx + 2] = mb;
          out[idx + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);
      return c;
    }

  _openGarbageMaskPopover(plate, anchorBtn) {
      const gm = plate?.garbageMask;
      if (!gm) return;
      if (this._activePopover && this._activePopover.classList.contains('qms-mask-popover')) {
        this._closePopover();
        return;
      }
      this._closePopover();

      const pop = makeElement('div', {
        className: 'qms-popover qms-mask-popover',
        onmousedown: (e) => e.stopPropagation()
      });

      const refreshEffect = () => {
        if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
          this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
        } else {
          this._renderAll();
        }
      };

      const showCb = makeElement('input', {
        type: 'checkbox',
        checked: !!plate.showMask,
        style: { accentColor: '#f472b6', cursor: 'pointer' },
        onchange: (e) => {
          plate.showMask = e.target.checked;
          this._renderAll();
        }
      });

      const invertCb = makeElement('input', {
        type: 'checkbox',
        checked: !!gm.invert,
        style: { accentColor: '#f472b6', cursor: 'pointer' },
        onchange: (e) => {
          gm.invert = e.target.checked;
          this.prefs.maskInvert = gm.invert;
          this._saveStudioPrefs();
          refreshEffect();
        }
      });

      const maskColorDot = makeElement('span', {
        className: 'qms-plate-bg-chip',
        style: { background: gm.color || this.prefs.maskColor || 'rgb(255, 45, 130)' }
      });
      const maskColorBtn = makeElement('button', {
        className: 'qms-hdr-btn qms-plate-bg-btn',
        title: 'Change Garbage Mask overlay color with your Color Picker',
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          this._colorPicker.openSmartPicker(maskColorBtn, gm.color || 'rgb(255, 45, 130)', (newCol) => {
            this.prefs.maskColor = newCol;
            this._saveStudioPrefs();
            maskColorDot.style.background = newCol;
            this._recolorMaskCanvas(plate, newCol);
            plate.showMask = true;
            showCb.checked = true;
            this._renderAll();
          });
        }
      }, [maskColorDot, makeElement('span', {}, 'Mask Color')]);

      pop.append(
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('span', { className: 'qms-pop-title', style: { color: '#f472b6' } }, '🎭 Garbage Mask'),
          makeElement('button', {
            className: 'qms-btn primary',
            style: { padding: '3px 10px', fontSize: '10.5px' },
            onclick: () => this._closePopover()
          }, '✓ Done')
        ]),
        makeElement('div', { style: { fontSize: '11px', color: '#94a3b8', lineHeight: '1.4' } },
          'Drawn areas on the mask are protected from 🎨 Hue → Alpha; transparent areas receive the effect.'
        ),
        makeElement('div', { className: 'qms-alpha-pair' }, [
          makeElement('label', { className: 'qms-alpha-chk' }, [showCb, makeElement('span', {}, '👁️ Show Mask')]),
          maskColorBtn
        ]),
        makeElement('label', { className: 'qms-alpha-chk' }, [invertCb, makeElement('span', {}, '⇄ Invert Mask')]),
        makeElement('div', { className: 'qms-alpha-divider', style: { gap: '6px' } }, [
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '4px 9px', fontSize: '10.5px', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.45)' },
            onclick: () => {
              this.prefs.brushTarget = 'mask';
              this._saveStudioPrefs();
              this._closePopover();
              const brushBtn = this.floatingHeaderHost?.querySelector('.qms-brush-btn');
              if (brushBtn) this._handleSoftBrushButtonClick(plate, brushBtn);
            }
          }, '🖌️ Paint on Mask'),
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '4px 8px', fontSize: '10.5px', color: '#ff7b72', marginLeft: 'auto' },
            onclick: () => {
              this._pushHistory('Remove Garbage Mask');
              plate.garbageMask = null;
              plate.showMask = false;
              this._closePopover();
              if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
                this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
              } else {
                this._renderAll();
              }
              this.showToast('🗑️ Garbage mask removed');
            }
          }, '🗑️ Remove')
        ])
      );

      this._positionAndBindPopover(pop, anchorBtn || '.qms-mask-active-btn', '.smart-picker-surface');
    }

  _ensureFontLoaded(fontFamily) {
      if (!fontFamily) return;
      if (!this._loadedFonts) this._loadedFonts = new Set();
      const ensureGoogleFont = (key, familyParam) => {
        if (this._loadedFonts.has(key)) return;
        this._loadedFonts.add(key);
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `https://fonts.googleapis.com/css2?family=${familyParam}&display=swap`;
        document.head.appendChild(link);
      };
      if (fontFamily.includes('Architects Daughter')) {
        ensureGoogleFont('Architects Daughter', 'Architects+Daughter');
      }
      if (fontFamily.includes('Plus Jakarta Sans')) {
        ensureGoogleFont('Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@600;700;800');
      }
    }
  _syncSvgFilters() {
      if (!this.svgDefs) return;
      const region = 'filterUnits="userSpaceOnUse" x="-4000" y="-4000" width="12000" height="12000"';
      this.svgDefs.innerHTML = `
        <filter id="qms-neon-glow" ${region}><feGaussianBlur in="SourceGraphic" stdDeviation="6.0" /></filter>
        <filter id="qms-neon-core" ${region}><feGaussianBlur in="SourceGraphic" stdDeviation="0.5" /></filter>
        <filter id="qms-text-glow" ${region}>
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="tight" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="5.5" result="wide" />
          <feMerge result="merged"><feMergeNode in="wide" /><feMergeNode in="tight" /></feMerge>
          <feComponentTransfer in="merged"><feFuncA type="linear" slope="1.8" /></feComponentTransfer>
        </filter>
      `;
    }

  _setTool(toolId) {
      if (!['select', 'draw', 'text'].includes(toolId)) return;
      this._closePopover?.();
      this.activeTool = toolId;
      Object.entries(this.toolBtns || {}).forEach(([k, btn]) => btn.classList.toggle('active', k === toolId));
      if (toolId !== 'select') {
        this.selectedId = null;
        this.selectedAnnId = null;
      }
      if (this.viewport) {
        this.viewport.style.cursor = toolId === 'draw' ? 'crosshair' : (toolId === 'text' ? 'text' : '');
      }
      this._renderAll();
    }

  _cloneAnnotation(ann) {
      const copy = { ...ann };
      if (ann.vertices) {
        copy.vertices = ann.vertices.map(v => ({
          point: v.point.slice(),
          controlPoints: [v.controlPoints[0].slice(), v.controlPoints[1].slice()],
          tangents: v.tangents ? [v.tangents[0]?.slice() || null, v.tangents[1]?.slice() || null] : [null, null],
          curvature: v.curvature,
          balance: v.balance,
          pointType: v.pointType,
          isCusp: !!v.isCusp,
          isExplicitTangent: !!v.isExplicitTangent,
          tangentAngleOffset: v.tangentAngleOffset || 0,
          cuspInAngleOffset: v.cuspInAngleOffset || 0,
          cuspOutAngleOffset: v.cuspOutAngleOffset || 0
        }));
      }
      if (ann.beziers) copy.beziers = ann.beziers.map(s => s.map(pt => pt.slice()));
      return copy;
    }

  _getSelectedAnnotation() {
      if (!this.selectedAnnId || !this.annotations) return null;
      return this.annotations.find(a => a.id === this.selectedAnnId) || null;
    }

  _measureTextBounds(text, fontSize = 20, fontFamily = "'Architects Daughter', cursive, sans-serif") {
      if (!this._measureCtx) {
        this._measureCtx = document.createElement('canvas').getContext('2d');
      }
      const ctx = this._measureCtx;
      ctx.font = `bold ${fontSize}px ${fontFamily}`;
      const raw = String(text || '').trim();
      const lineHeight = Math.round(fontSize * 1.25);
      if (!raw) return { lines: [''], maxW: 60, totalH: lineHeight, lineHeight };

      const targetColW = 260;
      const lines = [];
      raw.split('\n').forEach(para => {
        const t = para.trim();
        if (!t) { lines.push(''); return; }
        let cur = '';
        t.split(/\s+/).forEach(w => {
          const cand = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(cand).width > targetColW && cur) {
            lines.push(cur);
            cur = w;
          } else {
            cur = cand;
          }
        });
        if (cur) lines.push(cur);
      });

      let maxW = 0;
      lines.forEach(l => {
        const w = Math.ceil(ctx.measureText(l).width);
        if (w > maxW) maxW = w;
      });
      return { lines, maxW, totalH: Math.max(lineHeight, lines.length * lineHeight), lineHeight };
    }

  _positionAndBindPopover(pop, anchorOrSelector, extraIgnoreSelector = '') {
      if (!pop || !this.viewport) return;

      pop.style.maxHeight = 'calc(100% - 20px)';
      pop.style.overflowY = 'auto';
      this.viewport.appendChild(pop);
      this._activePopover = pop;

      const vpRect = this.viewport.getBoundingClientRect();
      let anchorEl = (typeof anchorOrSelector === 'string')
        ? this.floatingHeaderHost?.querySelector(anchorOrSelector)
        : anchorOrSelector;

      if (anchorEl && !anchorEl.isConnected) {
        anchorEl = this.floatingHeaderHost?.querySelector('.qms-plate-header') || null;
      }

      const popW = pop.offsetWidth || 284;
      const popH = pop.offsetHeight || 190;
      const pad = 10;

      let left = Math.round((vpRect.width - popW) / 2);
      let top = 14;

      if (anchorEl && anchorEl.isConnected) {
        const aRect = anchorEl.getBoundingClientRect();
        if (aRect.width > 0 || aRect.height > 0) {
          left = aRect.left - vpRect.left;
          const belowTop = aRect.bottom - vpRect.top + 8;
          const aboveTop = aRect.top - vpRect.top - popH - 8;
          top = (belowTop + popH <= vpRect.height - pad)
            ? belowTop
            : (aboveTop >= pad ? aboveTop : belowTop);
        }
      }

      left = Math.max(pad, Math.min(Math.max(pad, vpRect.width - popW - pad), left));
      top = Math.max(pad, Math.min(Math.max(pad, vpRect.height - popH - pad), top));
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;

      // Make the popover draggable from its header or non-control surfaces
      const dragHeader = pop.firstElementChild;
      if (dragHeader) dragHeader.style.cursor = 'grab';
      pop.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('button, input, select, label, a')) return;
        e.preventDefault();
        e.stopPropagation();
        const sx = e.clientX, sy = e.clientY;
        const ox = parseFloat(pop.style.left) || 0;
        const oy = parseFloat(pop.style.top) || 0;
        if (dragHeader) dragHeader.style.cursor = 'grabbing';

        const onMove = (ev) => {
          const curVp = this.viewport.getBoundingClientRect();
          const curW = pop.offsetWidth || popW;
          const curH = pop.offsetHeight || popH;
          const nx = Math.max(pad, Math.min(Math.max(pad, curVp.width - curW - pad), ox + (ev.clientX - sx)));
          const ny = Math.max(pad, Math.min(Math.max(pad, curVp.height - curH - pad), oy + (ev.clientY - sy)));
          pop.style.left = `${Math.round(nx)}px`;
          pop.style.top = `${Math.round(ny)}px`;
        };
        const onUp = () => {
          if (dragHeader) dragHeader.style.cursor = 'grab';
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      this._onPopOutside = (ev) => {
        if (!this._activePopover || this._activePopover.contains(ev.target)) return;
        if (anchorEl && anchorEl.isConnected && (ev.target === anchorEl || anchorEl.contains(ev.target))) return;
        if (extraIgnoreSelector && ev.target.closest?.(extraIgnoreSelector)) return;
        if (pop.classList.contains('qms-mask-popover')) {
          const selPlate = this.getSelectedPlate?.();
          if (selPlate) selPlate.peekMask = false;
        }
        this._closePopover();
      };
      setTimeout(() => window.addEventListener('mousedown', this._onPopOutside), 20);
    }

  _toggleExportCropMode(forceState = null) {
      this._isDrawingExportCrop = (forceState !== null) ? Boolean(forceState) : !this._isDrawingExportCrop;
      if (this.cropExportBtn) {
        this.cropExportBtn.classList.toggle('active', this._isDrawingExportCrop);
        this.cropExportBtn.textContent = this._isDrawingExportCrop ? '📐 Drag Box...' : '📐 Crop';
      }
      if (this.viewport) {
        this.viewport.style.cursor = this._isDrawingExportCrop ? 'crosshair' : '';
      }
      if (this._isDrawingExportCrop) {
        this._closePopover();
        this.showToast('📐 Drag a rectangle on the canvas to frame export • Esc to cancel');
      }
    }

  _startExportCropDraw(e) {
      const vpRect = this.viewport.getBoundingClientRect();
      const toStage = (ev) => [
        (ev.clientX - vpRect.left - this.panX) / this.zoom,
        (ev.clientY - vpRect.top - this.panY) / this.zoom
      ];
      const startPt = toStage(e);
      const inv = 1 / (this.zoom || 1.0);

      const onMove = (ev) => {
        const pt = toStage(ev);
        const x = Math.min(startPt[0], pt[0]);
        const y = Math.min(startPt[1], pt[1]);
        const w = Math.abs(pt[0] - startPt[0]);
        const h = Math.abs(pt[1] - startPt[1]);
        this.transientLayer.innerHTML = '';
        this.transientLayer.appendChild(makeElement('svg:rect', {
          x, y, width: w, height: h,
          fill: 'rgba(255, 215, 0, 0.12)', stroke: '#ffd700',
          'stroke-width': String(2 * inv), 'stroke-dasharray': `${6 * inv},${4 * inv}`
        }));
      };

      const onUp = (ev) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        this.transientLayer.innerHTML = '';
        const pt = toStage(ev);
        const x = Math.round(Math.min(startPt[0], pt[0]));
        const y = Math.round(Math.min(startPt[1], pt[1]));
        const w = Math.round(Math.abs(pt[0] - startPt[0]));
        const h = Math.round(Math.abs(pt[1] - startPt[1]));
        this._toggleExportCropMode(false);
        if (w > 20 && h > 20) {
          this._pushHistory('Set Export Crop');
          this.exportRect = { x, y, width: w, height: h };
          this._renderAll();
          this.showToast(`📐 Export Crop set: ${w}×${h}px`);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _renderExportCropOverlay() {
      if (!this.exportRect || !this.controlsLayer) return;
      const r = this.exportRect;
      const inv = 1 / (this.zoom || 1.0);
      const big = 10000;
      const maskPath = `M -${big} -${big} H ${big} V ${big} H -${big} Z M ${r.x} ${r.y} V ${r.y + r.height} H ${r.x + r.width} V ${r.y} Z`;

      this.controlsLayer.appendChild(makeElement('svg:path', {
        d: maskPath, fill: 'rgba(0, 0, 0, 0.42)', 'fill-rule': 'evenodd', style: { pointerEvents: 'none' }
      }));

      const frame = makeElement('svg:rect', {
        x: r.x, y: r.y, width: r.width, height: r.height,
        fill: 'none', stroke: '#ffd700', 'stroke-width': String(2 * inv),
        'stroke-dasharray': `${7 * inv},${4 * inv}`,
        style: { cursor: 'move', pointerEvents: 'stroke' }
      });
      frame.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const sx = e.clientX, sy = e.clientY, ox = r.x, oy = r.y;
        const onMove = (ev) => {
          r.x = Math.round(ox + (ev.clientX - sx) / this.zoom);
          r.y = Math.round(oy + (ev.clientY - sy) / this.zoom);
          this._renderAll();
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      this.controlsLayer.appendChild(frame);

      const gSize = 10 * inv, half = gSize / 2;
      [
        { id: 'nw', x: r.x, y: r.y, cursor: 'nwse-resize' },
        { id: 'ne', x: r.x + r.width, y: r.y, cursor: 'nesw-resize' },
        { id: 'se', x: r.x + r.width, y: r.y + r.height, cursor: 'nwse-resize' },
        { id: 'sw', x: r.x, y: r.y + r.height, cursor: 'nesw-resize' }
      ].forEach(c => {
        const grip = makeElement('svg:rect', {
          x: c.x - half, y: c.y - half, width: gSize, height: gSize, rx: String(2 * inv),
          fill: '#ffd700', stroke: '#070a13', 'stroke-width': String(1.5 * inv),
          style: { cursor: c.cursor, pointerEvents: 'all' }
        });
        grip.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          const sx = e.clientX, sy = e.clientY, stR = { ...r };
          const onMove = (ev) => {
            const dx = (ev.clientX - sx) / this.zoom, dy = (ev.clientY - sy) / this.zoom;
            if (c.id.includes('e')) r.width = Math.max(40, Math.round(stR.width + dx));
            if (c.id.includes('s')) r.height = Math.max(40, Math.round(stR.height + dy));
            if (c.id.includes('w')) { const nw = Math.max(40, Math.round(stR.width - dx)); r.x = Math.round(stR.x + (stR.width - nw)); r.width = nw; }
            if (c.id.includes('n')) { const nh = Math.max(40, Math.round(stR.height - dy)); r.y = Math.round(stR.y + (stR.height - nh)); r.height = nh; }
            this._renderAll();
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });
        this.controlsLayer.appendChild(grip);
      });

      if (this.floatingHeaderHost && !this.selectedId) {
        const vpW = this.viewport?.clientWidth || 800;
        const vpH = this.viewport?.clientHeight || 500;
        const pill = makeElement('div', {
          className: 'qms-plate-header',
          style: { borderColor: '#ffd700' },
          onmousedown: (e) => e.stopPropagation()
        }, [
          makeElement('span', { className: 'qms-dim-badge', style: { color: '#ffd700', fontWeight: '700' } }, `📐 Crop: ${r.width}×${r.height}`),
          makeElement('button', {
            className: 'qms-hdr-btn',
            style: { color: '#ff7b72' },
            onclick: () => {
              this._pushHistory('Reset Export Crop');
              this.exportRect = null;
              this._renderAll();
              this.showToast('📐 Export crop reset to Auto');
            }
          }, '✕ Auto')
        ]);
        this.floatingHeaderHost.appendChild(pill);
        const pw = pill.offsetWidth || 180;
        const ph = pill.offsetHeight || 30;
        const left = Math.max(10, Math.min(vpW - pw - 10, r.x * this.zoom + this.panX));
        const top = Math.max(10, Math.min(vpH - ph - 10, r.y * this.zoom + this.panY - ph - 8));
        pill.style.left = `${Math.round(left)}px`;
        pill.style.top = `${Math.round(top)}px`;
      }
    }

  async _buildExportCanvas() {
      this._syncZOrder();
      const visibleOrder = this.zOrder.filter(entry => {
        const item = entry.kind === 'plate'
          ? this.plates.find(p => p.id === entry.id)
          : (this.annotations || []).find(a => a.id === entry.id);
        return item && !item._hidden;
      });
      if (visibleOrder.length === 0) return null;

      const visiblePlates = this.plates.filter(p => !p._hidden);
      const visibleAnns = (this.annotations || []).filter(a => !a._hidden);
      const hasVectors = visibleAnns.length > 0;

      if (!hasVectors && !this.exportRect && visiblePlates.length === 1 && this.previewBg === 'alpha') {
        const p = visiblePlates[0];
        const nw = p.img.naturalWidth || p.img.width || p.width;
        const nh = p.img.naturalHeight || p.img.height || p.height;
        const c = document.createElement('canvas');
        c.width = nw;
        c.height = nh;
        const ctx = c.getContext('2d');
        if (p.backdropFill && !p._lastHueOutputCanvas) {
          ctx.fillStyle = p.backdropFill;
          ctx.fillRect(0, 0, nw, nh);
        }
        ctx.drawImage(p.img, 0, 0, nw, nh);
        return c;
      }

      const bounds = StudioGeometry.computeExportBounds(
        {
          placedImages: visiblePlates,
          annotations: visibleAnns,
          exportRect: this.exportRect || null,
          fontSize: this.prefs.fontSize,
          fontFamily: this.prefs.fontFamily
        },
        (t, s, f) => this._measureTextBounds(t, s, f)
      );

      const scale = this.prefs.exportScale || 2;
      const out = document.createElement('canvas');
      out.width = Math.round(bounds.width * scale);
      out.height = Math.round(bounds.height * scale);
      const ctx = out.getContext('2d');
      ctx.scale(scale, scale);

      if (this.previewBg === 'color') {
        ctx.fillStyle = this.previewColor || 'rgb(15, 23, 42)';
        ctx.fillRect(0, 0, bounds.width, bounds.height);
      }

      const plateById = new Map(visiblePlates.map(p => [p.id, p]));
      const annById = new Map(visibleAnns.map(a => [a.id, a]));

      const drawAnnBatch = async (anns) => {
        if (!anns.length) return;
        const svgBand = this._createVectorBandSvg(anns, 1, false);
        svgBand.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svgBand.setAttribute('width', String(bounds.width));
        svgBand.setAttribute('height', String(bounds.height));
        svgBand.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
        svgBand.removeAttribute('style');
        if (this.svgDefs) svgBand.insertBefore(this.svgDefs.cloneNode(true), svgBand.firstChild);

        const xml = new XMLSerializer().serializeToString(svgBand);
        const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
        await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, 0, 0, bounds.width, bounds.height);
            URL.revokeObjectURL(url);
            resolve();
          };
          img.onerror = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          img.src = url;
        });
      };

      let pendingAnns = [];
      for (const entry of visibleOrder) {
        if (entry.kind === 'ann') {
          const a = annById.get(entry.id);
          if (a) pendingAnns.push(a);
        } else if (entry.kind === 'plate') {
          if (pendingAnns.length > 0) {
            await drawAnnBatch(pendingAnns);
            pendingAnns = [];
          }
          const p = plateById.get(entry.id);
          if (p) {
            if (p.backdropFill && !p._lastHueOutputCanvas) {
              ctx.fillStyle = p.backdropFill;
              ctx.fillRect(p.x - bounds.x, p.y - bounds.y, p.width, p.height);
            }
            ctx.drawImage(p.img, p.x - bounds.x, p.y - bounds.y, p.width, p.height);
          }
        }
      }

      if (pendingAnns.length > 0) {
        await drawAnnBatch(pendingAnns);
      }

      return out;
    }
  _openSpotDiff() {
      if (typeof QuoraToys === 'undefined') {
        this.showToast('⚠️ Spot-the-Difference module not loaded');
        return;
      }

      document.getElementById('qms-spotdiff-modal')?.remove();
      document.getElementById('qms-spotdiff-close-btn')?.remove();

      const host = document.createElement('div');
      host.id = 'qms-spotdiff-modal';
      host.style.cssText = 'position:fixed;inset:0;z-index:200000;background:rgba(11,15,25,0.98);display:flex;flex-direction:column;overflow:hidden;';
      document.body.appendChild(host);

      const closeBtn = document.createElement('button');
      closeBtn.id = 'qms-spotdiff-close-btn';
      closeBtn.textContent = '✕ Return to Studio';
      closeBtn.className = 'qms-btn';
      closeBtn.style.cssText = 'position:fixed;top:12px;right:18px;z-index:2147483647;border-color:#00e676;color:#00e676;background:#0f172a;';
      closeBtn.onclick = () => {
        host.remove();
        closeBtn.remove();
      };
      document.body.appendChild(closeBtn);

      const app = new QuoraToys();
      app.run({
        container: host,
        onSendToStudio: (dataset) => {
          host.remove();
          closeBtn.remove();
          this.importSpotDiffDataset(dataset);
        }
      });

      const plate = this.getSelectedPlate() || this.plates[0];
      if (plate?.img) {
        const src = (plate.img instanceof HTMLCanvasElement) ? plate.img.toDataURL() : plate.img.src;
        if (src) {
          setTimeout(() => app.loadImageFromUrl(src, 'Studio Image'), 80);
        }
      }
    }
  _syncZOrder() {
      const plateIds = new Set(this.plates.map(p => p.id));
      const annIds = new Set((this.annotations || []).map(a => a.id));
      const next = [];
      const seen = new Set();

      (this.zOrder || []).forEach(entry => {
        if (!entry || seen.has(entry.id)) return;
        if (entry.kind === 'plate' && plateIds.has(entry.id)) {
          next.push({ kind: 'plate', id: entry.id });
          seen.add(entry.id);
        } else if (entry.kind === 'ann' && annIds.has(entry.id)) {
          next.push({ kind: 'ann', id: entry.id });
          seen.add(entry.id);
        }
      });

      this.plates.forEach(p => {
        if (!seen.has(p.id)) {
          next.push({ kind: 'plate', id: p.id });
          seen.add(p.id);
        }
      });

      (this.annotations || []).forEach(a => {
        if (!seen.has(a.id)) {
          next.push({ kind: 'ann', id: a.id });
          seen.add(a.id);
        }
      });

      this.zOrder = next;
    }

  _moveElementZ(kind, id, delta) {
      this._syncZOrder();
      const idx = this.zOrder.findIndex(e => e.kind === kind && e.id === id);
      if (idx === -1) return false;

      let targetIdx;
      if (delta === 'front') targetIdx = this.zOrder.length - 1;
      else if (delta === 'back') targetIdx = 0;
      else targetIdx = Math.max(0, Math.min(this.zOrder.length - 1, idx + delta));

      if (targetIdx === idx) return false;

      this._pushHistory('Reorder Layer');
      const [entry] = this.zOrder.splice(idx, 1);
      this.zOrder.splice(targetIdx, 0, entry);
      this._renderAll();
      this.showToast(targetIdx > idx ? '▲ Moved layer forward' : '▼ Moved layer backward');
      return true;
    }

  _openLayersPopover(anchorBtn) {
      if (this._layersPanelEl && this._layersPanelEl.isConnected) {
        this._layersPanelEl.remove();
        this._layersPanelEl = null;
        this.layersBtn?.classList.remove('active');
        return;
      }

      this._closePopover();
      this._syncZOrder();

      const listEl = makeElement('div', {
        className: 'qms-layers-list',
        style: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '340px', overflowY: 'auto' }
      });

      const headerEl = makeElement('div', {
        className: 'qms-hue-hdr-row',
        style: { cursor: 'grab' }
      }, [
        makeElement('span', { className: 'qms-pop-title' }, '📑 Layers (Top → Bottom)'),
        makeElement('button', {
          className: 'qms-btn',
          style: { padding: '2px 7px', fontSize: '10px' },
          onclick: () => {
            panel.remove();
            this._layersPanelEl = null;
            this.layersBtn?.classList.remove('active');
          }
        }, '✕')
      ]);

      const panel = makeElement('div', {
        className: 'qms-popover qms-layers-dock',
        style: { width: '320px', top: '12px', right: '12px', zIndex: '65' },
        onmousedown: (e) => e.stopPropagation()
      }, [
        headerEl,
        makeElement('div', { style: { fontSize: '10.5px', color: '#94a3b8' } }, 'Click to select buried items • Shift+Click on canvas cycles layers under cursor'),
        listEl
      ]);

      panel.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('button, input, select')) return;
        e.preventDefault();
        e.stopPropagation();
        const vpRect = this.viewport.getBoundingClientRect();
        const pRect = panel.getBoundingClientRect();
        const sx = e.clientX, sy = e.clientY;
        const ox = pRect.left - vpRect.left;
        const oy = pRect.top - vpRect.top;
        panel.style.right = 'auto';
        panel.style.left = `${Math.round(ox)}px`;
        panel.style.top = `${Math.round(oy)}px`;
        headerEl.style.cursor = 'grabbing';

        const onMove = (ev) => {
          const nx = Math.max(8, Math.min(vpRect.width - pRect.width - 8, ox + (ev.clientX - sx)));
          const ny = Math.max(8, Math.min(vpRect.height - pRect.height - 8, oy + (ev.clientY - sy)));
          panel.style.left = `${Math.round(nx)}px`;
          panel.style.top = `${Math.round(ny)}px`;
        };
        const onUp = () => {
          headerEl.style.cursor = 'grab';
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      this.viewport.appendChild(panel);
      this._layersPanelEl = panel;
      this.layersBtn?.classList.add('active');
      this._refreshLayersPanel();
    }
  _createVectorBandSvg(anns, zIndex, interactive) {
      const svg = makeElement('svg:svg', {
        className: 'qms-svg-band',
        style: {
          position: 'absolute',
          top: '0',
          left: '0',
          width: '100%',
          height: '100%',
          overflow: 'visible',
          pointerEvents: 'none',
          zIndex: String(zIndex)
        }
      });

      const glowG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const shadowG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const strokeG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const textG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      svg.append(glowG, shadowG, strokeG, textG);

      const z = this.zoom || 1.0;
      const p = this.prefs || {};

      anns.forEach(ann => {
        if (ann._hidden) return;
        const isSelected = interactive && (ann.id === this.selectedAnnId);
        if (ann.type === 'curve') {
          this._renderCurveIntoLayers(ann, glowG, shadowG, strokeG, textG, z, p, isSelected, false);
        } else if (ann.type === 'text_badge') {
          this._renderTextBadgeIntoLayers(ann, glowG, shadowG, textG, p, isSelected, false);
        }
      });

      return svg;
    }
  _renderCurveIntoLayers(ann, glowG, shadowG, strokeG, textG, z, p, isSelected, interactive) {
      if (!ann.beziers || ann.beziers.length === 0) return;
      const d = StudioGeometry.beziersToSvgD(ann.beziers, ann.isClosed);
      const baseW = ann.strokeWidth || 3.2;
      const sw = baseW / z;
      const lineStyle = ann.lineStyle || 'classic';
      const arrowStyle = ann.arrowStyle || p.arrowStyle || 'concave';
      const col = ann.color || 'rgb(0, 230, 118)';

      if (lineStyle === 'neon') {
        const coreTint = StudioGeometry.getLuminousCoreColor(col, 0.3);
        glowG.appendChild(makeElement('svg:path', {
          d, stroke: col, 'stroke-width': String((baseW + 10) / z),
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
          style: { filter: 'url(#qms-neon-glow)', opacity: '0.9' }
        }));
        strokeG.appendChild(makeElement('svg:path', {
          d, stroke: coreTint, 'stroke-width': String(Math.max(2.0, baseW * 0.78) / z),
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
          style: { filter: 'url(#qms-neon-core)', pointerEvents: 'none' }
        }));
      } else {
        shadowG.appendChild(makeElement('svg:path', {
          d, transform: 'translate(2, 2)',
          stroke: 'rgba(10, 15, 25, 0.95)', 'stroke-width': String((baseW + 2.3) / z),
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none'
        }));
        strokeG.appendChild(makeElement('svg:path', {
          d, stroke: col, 'stroke-width': String(sw),
          'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
          style: { pointerEvents: 'none' }
        }));
      }

      if (!ann.isClosed && ann.beziers.length > 0) {
        let mode = ann.arrowEnd || 'none';
        if (mode === 'tip') mode = 'start';
        if (mode === 'tail') mode = 'end';

        if (mode === 'start' || mode === 'both') {
          const p0 = ann.beziers[0][0], p1 = ann.beziers[0][1];
          this._appendArrowheadMarker(glowG, shadowG, strokeG, p0, StudioGeometry.normalize([p1[0] - p0[0], p1[1] - p0[1]]), col, baseW, lineStyle, z, arrowStyle);
        }
        if (mode === 'end' || mode === 'both') {
          const last = ann.beziers[ann.beziers.length - 1];
          const p2 = last[2], p3 = last[3];
          this._appendArrowheadMarker(glowG, shadowG, strokeG, p3, StudioGeometry.normalize([p2[0] - p3[0], p2[1] - p3[1]]), col, baseW, lineStyle, z, arrowStyle);
        }
      }

      if (interactive) {
        const hitPath = makeElement('svg:path', {
          d,
          stroke: 'transparent',
          'stroke-width': String(Math.max(18, baseW + 14) / z),
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          fill: 'none',
          style: { cursor: 'pointer', pointerEvents: 'stroke' }
        });
        hitPath.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || this._isSpaceDown || this.activeTool !== 'select') return;
          e.stopPropagation();
          this._handleCurveBodyMouseDown(ann, e);
        });
        hitPath.addEventListener('dblclick', (e) => {
          if (this.activeTool !== 'select') return;
          e.stopPropagation();
          const isEnd = ann.textEnd === 'end';
          const seg = isEnd ? ann.beziers[ann.beziers.length - 1] : ann.beziers[0];
          this._openInlineTextEditor(ann, isEnd ? seg[3] : seg[0], null);
        });
        strokeG.appendChild(hitPath);
      }

      if (ann.text && ann.text.trim() && !ann._isEditingText) {
        this._renderCurveAttachedText(ann, glowG, shadowG, textG, p, interactive);
      }
    }

  _appendArrowheadMarker(glowG, shadowG, strokeG, p0, exitVec, color, baseW, lineStyle, z, arrowStyle = 'concave') {
      const geo = StudioGeometry.computeTerminalMarker(p0, exitVec, baseW, z, arrowStyle);
      const coreTint = StudioGeometry.getLuminousCoreColor(color, 0.3);

      if (geo.kind === 'circle') {
        if (lineStyle === 'neon') {
          glowG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r + 2.5 / z),
            fill: color, stroke: 'none', style: { filter: 'url(#qms-neon-glow)', opacity: '0.9' }
          }));
          strokeG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r),
            fill: coreTint, stroke: 'none', style: { filter: 'url(#qms-neon-core)', pointerEvents: 'none' }
          }));
        } else {
          shadowG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r + 0.8 / z),
            transform: 'translate(2, 2)', fill: 'rgba(10, 15, 25, 0.95)', stroke: 'none'
          }));
          strokeG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r),
            fill: color, stroke: 'none', style: { pointerEvents: 'none' }
          }));
        }
        return;
      }

      if (lineStyle === 'neon') {
        glowG.appendChild(makeElement('svg:path', {
          d: geo.d, stroke: color, 'stroke-width': String(geo.glowWidth), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          style: { filter: 'url(#qms-neon-glow)', opacity: '0.9' }
        }));
        strokeG.appendChild(makeElement('svg:path', {
          d: geo.d, stroke: coreTint, 'stroke-width': String(geo.coreWidth), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          style: { filter: 'url(#qms-neon-core)', pointerEvents: 'none' }
        }));
      } else {
        shadowG.appendChild(makeElement('svg:path', {
          d: geo.d, transform: 'translate(2, 2)',
          stroke: 'rgba(10, 15, 25, 0.95)', 'stroke-width': String(geo.shadowWidth), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round'
        }));
        strokeG.appendChild(makeElement('svg:path', {
          d: geo.d, stroke: color, 'stroke-width': String(geo.effectiveWidth), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          style: { pointerEvents: 'none' }
        }));
      }
    }

  _getCurveTextAnchorInfo(ann) {
      const isAtEnd = (ann.textEnd === 'end');
      const seg = isAtEnd ? ann.beziers[ann.beziers.length - 1] : ann.beziers[0];
      const anchorPt = isAtEnd ? seg[3] : seg[0];
      const exitVec = isAtEnd
        ? [seg[3][0] - seg[2][0], seg[3][1] - seg[2][1]]
        : [seg[0][0] - seg[1][0], seg[0][1] - seg[1][1]];
      return { isAtEnd, anchorPt, exitVec };
    }

  _renderCurveGhostNote(ann) {
      if (!ann || !ann.beziers || ann.beziers.length === 0) return;
      const { anchorPt, exitVec } = this._getCurveTextAnchorInfo(ann);
      const fontS = ann.fontSize || this.prefs.fontSize || 20;
      const fontF = ann.fontFamily || this.prefs.fontFamily;
      const col = ann.color || 'rgb(0, 230, 118)';
      const manualEdge = (ann.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : null;

      const ghostSize = Math.min(14, Math.max(11, Math.round(fontS * 0.65)));
      const gb = this._measureTextBounds('Note…', ghostSize, fontF);
      const gw = Math.max(64, gb.maxW + 16);
      const gh = Math.max(24, gb.lineHeight + 8);
      const gp = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, gw, gh, manualEdge, 15);

      const g = makeElement('svg:g', {
        className: 'qms-ghost-note',
        style: { cursor: 'text', opacity: '0.78', pointerEvents: 'all' },
        title: 'Click to type a callout note'
      });
      g.appendChild(makeElement('svg:rect', {
        x: gp.posX, y: gp.posY, width: gw, height: gh, rx: '5',
        fill: 'rgba(15, 23, 42, 0.72)', stroke: 'rgba(255, 255, 255, 0.35)',
        'stroke-width': '1', 'stroke-dasharray': '3,2'
      }));
      if (gp.dBracket) {
        g.appendChild(makeElement('svg:path', {
          d: gp.dBracket, fill: 'none', stroke: col, 'stroke-width': '1.8', 'stroke-opacity': '0.85'
        }));
      }
      const gx = gp.textAnchorType === 'end' ? (gp.posX + gw - 8) : (gp.textAnchorType === 'middle' ? (gp.posX + gw / 2) : (gp.posX + 8));
      g.appendChild(makeElement('svg:text', {
        x: gx, y: gp.posY + 4 + ghostSize * 0.88, fill: 'rgba(248, 250, 252, 0.75)',
        'font-family': fontF, 'font-size': `${ghostSize}px`, 'font-style': 'italic', 'font-weight': '600',
        'text-anchor': gp.textAnchorType
      }, 'Note…'));

      g.addEventListener('mousedown', (e) => {
        if (e.button === 2) return;
        e.stopPropagation();
        this._openInlineTextEditor(ann, anchorPt, manualEdge);
      });
      this.controlsLayer.appendChild(g);
    }

  _renderCurveAttachedText(ann, glowG, shadowG, textG, p, interactive) {
      const { anchorPt, exitVec } = this._getCurveTextAnchorInfo(ann);
      const fontS = ann.fontSize || p.fontSize || 20;
      const fontF = ann.fontFamily || p.fontFamily;
      const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
      const manualEdge = (ann.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : null;
      const bounds = this._measureTextBounds(ann.text, fontS, fontF);
      const padX = boxStyle !== 'none' ? 8 : 4;
      const padY = boxStyle !== 'none' ? 4 : 2;
      const boxW = bounds.maxW + padX * 2;
      const boxH = bounds.totalH + padY * 2;
      const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, boxW, boxH, manualEdge, 15);
      ann.connectEdge = pl.connectEdge;

      let textAnchorX = pl.posX + padX;
      if (pl.textAnchorType === 'end') textAnchorX = pl.posX + boxW - padX;
      else if (pl.textAnchorType === 'middle') textAnchorX = pl.posX + boxW / 2;

      this._emitVectorTextGroup(
        ann, glowG, shadowG, textG, bounds,
        pl.posX, pl.posY, boxW, boxH, textAnchorX, pl.posY + padY + fontS * 0.88,
        pl.textAnchorType, pl.dBracket, boxStyle, fontS, fontF, false, interactive
      );
    }

  _renderTextBadgeIntoLayers(ann, glowG, shadowG, textG, p, isSelected, interactive) {
      if (ann._isEditingText) return;
      const fontS = ann.fontSize || p.fontSize || 20;
      const fontF = ann.fontFamily || p.fontFamily;
      const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
      const bounds = this._measureTextBounds(ann.text || '', fontS, fontF);
      const padX = boxStyle !== 'none' ? 8 : 4;
      const padY = boxStyle !== 'none' ? 4 : 2;
      const boxW = bounds.maxW + padX * 2;
      const boxH = bounds.totalH + padY * 2;
      const bD = `M ${ann.x} ${ann.y} L ${ann.x} ${ann.y + boxH} L ${ann.x + boxW} ${ann.y + boxH}`;

      this._emitVectorTextGroup(
        ann, glowG, shadowG, textG, bounds,
        ann.x, ann.y, boxW, boxH, ann.x + padX, ann.y + padY + fontS * 0.88,
        'start', bD, boxStyle, fontS, fontF, isSelected, interactive
      );
    }

  _emitVectorTextGroup(ann, glowG, shadowG, textG, bounds, posX, posY, boxW, boxH, textAnchorX, textY, textAnchorType, dBracket, boxStyle, fontS, fontF, drawSelRect, interactive) {
      const col = ann.color || 'rgb(0, 230, 118)';
      const isNeon = ann.lineStyle === 'neon';
      const textFill = isNeon ? StudioGeometry.getLuminousCoreColor(col, 0.3) : col;
      const borderW = 2.4;

      if (!isNeon) {
        const sg = makeElement('svg:g', { transform: 'translate(2, 2)', style: { pointerEvents: 'none' } });
        if (boxStyle === 'bracket' && dBracket) {
          sg.appendChild(makeElement('svg:path', { d: dBracket, fill: 'none', stroke: 'rgba(10, 15, 25, 0.95)', 'stroke-width': String(borderW + 2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        } else if (boxStyle === 'box' || boxStyle === 'pill') {
          sg.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'none', stroke: 'rgba(10, 15, 25, 0.95)', 'stroke-width': String(borderW + 2) }));
        }
        const ts = makeElement('svg:text', { x: textAnchorX, y: textY, fill: 'rgba(10, 15, 25, 0.92)', 'font-family': fontF, 'font-size': `${fontS}px`, 'font-weight': 'bold', 'text-anchor': textAnchorType });
        bounds.lines.forEach((l, i) => ts.appendChild(makeElement('svg:tspan', { x: textAnchorX, dy: i === 0 ? '0' : `${bounds.lineHeight}px` }, l)));
        sg.appendChild(ts);
        shadowG.appendChild(sg);
      } else {
        const gg = makeElement('svg:g', { style: { pointerEvents: 'none', opacity: '0.92' } });
        if (boxStyle === 'bracket' && dBracket) {
          gg.appendChild(makeElement('svg:path', { d: dBracket, fill: 'none', stroke: col, 'stroke-width': String(borderW + 10), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { filter: 'url(#qms-neon-glow)' } }));
        } else if (boxStyle === 'box' || boxStyle === 'pill') {
          gg.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'none', stroke: col, 'stroke-width': String(borderW + 10), style: { filter: 'url(#qms-neon-glow)' } }));
        }
        const tg = makeElement('svg:text', { x: textAnchorX, y: textY, fill: col, stroke: col, 'stroke-width': '3.5', 'stroke-linejoin': 'round', 'font-family': fontF, 'font-size': `${fontS}px`, 'font-weight': 'bold', 'text-anchor': textAnchorType, style: { filter: 'url(#qms-text-glow)' } });
        bounds.lines.forEach((l, i) => tg.appendChild(makeElement('svg:tspan', { x: textAnchorX, dy: i === 0 ? '0' : `${bounds.lineHeight}px` }, l)));
        gg.appendChild(tg);
        glowG.appendChild(gg);
      }

      const g = makeElement('svg:g', {
        style: {
          cursor: interactive ? 'move' : 'default',
          userSelect: 'none',
          pointerEvents: interactive ? 'all' : 'none'
        }
      });
      g.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'rgba(255,255,255,0.001)' }));

      if (drawSelRect) {
        g.appendChild(makeElement('svg:rect', {
          x: posX - 3, y: posY - 3, width: boxW + 6, height: boxH + 6, rx: '6',
          fill: 'none', stroke: '#00f2fe', 'stroke-width': '1.5', 'stroke-dasharray': '3,3',
          style: { pointerEvents: 'none' }
        }));
      }

      if (boxStyle === 'bracket' && dBracket) {
        g.appendChild(makeElement('svg:path', { d: dBracket, fill: 'none', stroke: textFill, 'stroke-width': String(borderW), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      } else if (boxStyle === 'box' || boxStyle === 'pill') {
        g.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'none', stroke: textFill, 'stroke-width': String(borderW) }));
      }

      const txt = makeElement('svg:text', { x: textAnchorX, y: textY, fill: textFill, 'font-family': fontF, 'font-size': `${fontS}px`, 'font-weight': 'bold', 'text-anchor': textAnchorType });
      bounds.lines.forEach((l, i) => txt.appendChild(makeElement('svg:tspan', { x: textAnchorX, dy: i === 0 ? '0' : `${bounds.lineHeight}px` }, l)));
      g.appendChild(txt);

      if (interactive) {
        g.addEventListener('mousedown', (e) => {
          if (e.button === 2 || this.activeTool !== 'select') return;
          e.stopPropagation();
          this._handleTextLabelMouseDown(ann, e);
        });
      }

      textG.appendChild(g);
    }

  _renderCurveControls(curve, invScale) {
      if (!curve.vertices || this.activeTool === 'text') return;
      const activeIdx = Math.min(this.activeKnotIdx || 0, Math.max(0, curve.vertices.length - 1));
      this.activeKnotIdx = activeIdx;
      const vActive = curve.vertices[activeIdx];

      if (this.activeTool === 'select' && vActive && curve.vertices.length >= 2) {
        const pt = vActive.point;
        const rayLen = 58 * invScale;
        const isStart = activeIdx === 0;
        const isEnd = activeIdx === curve.vertices.length - 1;
        const isInterior = !isStart && !isEnd;

        const drawHandle = (dir, side, color, title) => {
          const end = [pt[0] + dir[0] * rayLen, pt[1] + dir[1] * rayLen];
          this.controlsLayer.appendChild(makeElement('svg:line', {
            x1: pt[0], y1: pt[1], x2: end[0], y2: end[1],
            stroke: color, 'stroke-width': String(1.4 * invScale), 'stroke-linecap': 'round',
            style: { pointerEvents: 'none' }
          }));
          const hit = makeElement('svg:circle', {
            cx: end[0], cy: end[1], r: String(14 * invScale), fill: 'transparent',
            style: { cursor: 'crosshair', pointerEvents: 'all' }, title
          });
          const node = makeElement('svg:circle', {
            cx: end[0], cy: end[1], r: String(5.2 * invScale),
            fill: color, stroke: '#070a13', 'stroke-width': String(1.6 * invScale),
            style: { pointerEvents: 'none' }
          });
          hit.addEventListener('mousedown', (e) => {
            if (e.button === 2) return;
            e.stopPropagation();
            this._handleTangentRayDrag(curve, activeIdx, side, e);
          });
          hit.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            this._resetKnotConstraints(curve, activeIdx);
          });
          this.controlsLayer.append(hit, node);
        };

        if (isStart && vActive.controlPoints?.[1]) {
          const dir = StudioGeometry.normalize([pt[0] - vActive.controlPoints[1][0], pt[1] - vActive.controlPoints[1][1]]);
          drawHandle(dir, 'endpoint', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag to adjust start angle');
        } else if (isEnd && vActive.controlPoints?.[0]) {
          const dir = StudioGeometry.normalize([pt[0] - vActive.controlPoints[0][0], pt[1] - vActive.controlPoints[0][1]]);
          drawHandle(dir, 'endpoint', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag to adjust end angle');
        } else if (isInterior) {
          const outDir = StudioGeometry.normalize([vActive.controlPoints[1][0] - pt[0], vActive.controlPoints[1][1] - pt[1]]);
          if (vActive.isCusp) {
            const inDir = StudioGeometry.normalize([vActive.controlPoints[0][0] - pt[0], vActive.controlPoints[0][1] - pt[1]]);
            drawHandle(inDir, 'in', '#f59e0b', 'Drag incoming tangency (snap 0° to make smooth)');
            drawHandle(outDir, 'out', '#f59e0b', 'Drag outgoing tangency (snap 0° to make smooth)');
          } else {
            const oppEnd = [pt[0] - outDir[0] * (rayLen * 0.72), pt[1] - outDir[1] * (rayLen * 0.72)];
            this.controlsLayer.appendChild(makeElement('svg:line', {
              x1: pt[0], y1: pt[1], x2: oppEnd[0], y2: oppEnd[1],
              stroke: vActive.isExplicitTangent ? 'rgba(255, 215, 0, 0.4)' : 'rgba(0, 242, 254, 0.35)',
              'stroke-width': String(1.2 * invScale), 'stroke-dasharray': `${3 * invScale},${3 * invScale}`,
              style: { pointerEvents: 'none' }
            }));
            drawHandle(outDir, 'out', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag tangent (Alt+Drag to break into cusp)');
          }
        }
      }

      if (this.activeTool === 'select') {
        curve.vertices.forEach((v, idx) => {
          const isSel = idx === activeIdx;
          const isCusp = !!v.isCusp;
          const hit = makeElement('svg:circle', {
            cx: v.point[0], cy: v.point[1], r: String(14 * invScale), fill: 'transparent',
            style: { cursor: 'move', pointerEvents: 'all' }
          });

          let marker;
          if (isCusp) {
            const s = (isSel ? 10 : 8.5) * invScale;
            marker = makeElement('svg:rect', {
              x: v.point[0] - s / 2, y: v.point[1] - s / 2, width: s, height: s, rx: String(1.5 * invScale),
              transform: `rotate(45, ${v.point[0]}, ${v.point[1]})`,
              fill: isSel ? '#00f2fe' : '#f59e0b', stroke: '#fff', 'stroke-width': String(1.6 * invScale),
              style: { pointerEvents: 'none' }
            });
          } else {
            marker = makeElement('svg:circle', {
              cx: v.point[0], cy: v.point[1], r: String((isSel ? 5.5 : 4.0) * invScale),
              fill: isSel ? '#00f2fe' : '#00e676', stroke: '#fff', 'stroke-width': String(1.6 * invScale),
              style: { pointerEvents: 'none' }
            });
          }

          hit.addEventListener('mousedown', (e) => {
            if (e.button === 2) return;
            e.stopPropagation();
            this._handleKnotMouseDown(curve, idx, e);
          });
          hit.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this._openKnotContextMenu(curve, idx, e);
          });

          this.controlsLayer.append(hit, marker);
        });

        if (curve.beziers && curve.beziers.length > 0) {
          curve.beziers.forEach((seg, segIdx) => {
            const mid = StudioGeometry.evalCubicBezier(seg, 0.5);
            const midHit = makeElement('svg:circle', {
              cx: mid[0], cy: mid[1], r: String(11 * invScale), fill: 'transparent',
              style: { cursor: 'pointer', pointerEvents: 'all' },
              title: 'Click or drag to split segment with a new knot'
            });
            const midDot = makeElement('svg:circle', {
              cx: mid[0], cy: mid[1], r: String(3.2 * invScale),
              fill: '#f59e0b', stroke: '#fff', 'stroke-width': String(1 * invScale),
              opacity: '0.8', style: { pointerEvents: 'none' }
            });
            midHit.addEventListener('mousedown', (e) => {
              if (e.button === 2) return;
              e.stopPropagation();
              this._handleMidpointSplit(curve, segIdx, e);
            });
            this.controlsLayer.append(midHit, midDot);
          });
        }
      }
    }

  _startDrawstringStroke(e) {
      const vpRect = this.viewport.getBoundingClientRect();
      const toStagePt = (ev) => [
        (ev.clientX - vpRect.left - this.panX) / this.zoom,
        (ev.clientY - vpRect.top - this.panY) / this.zoom
      ];

      const startPt = toStagePt(e);
      const drawTarget = this.prefs.drawTarget || 'annotate';
      let targetPlate = null;

      if (drawTarget === 'mask' || drawTarget === 'alpha') {
        targetPlate = this.getSelectedPlate() || this._hitTestPlate(startPt) || (this.plates.length === 1 ? this.plates[0] : null);
        if (!targetPlate) {
          this.showToast('Add or select an image first before drawing on Mask / Transparency');
          return;
        }
        this.selectedId = targetPlate.id;
        this.selectedAnnId = null;
        if (drawTarget === 'mask') {
          this._ensurePlateGarbageMask(targetPlate);
          targetPlate.showMask = true;
        }
      }

      let prevCursorPt = startPt;
      let points = [startPt];
      let hasExceededDeadzone = false;
      let tetherState = { cuspIndices: [], inSlackRedirect: false, slackIncomingDir: null, cuspAngleDeg: 45 };
      const invScale = 1 / (this.zoom || 1.0);

      const renderPreview = (pts, curTip, cursorPt, isSlack, didRewind, pendingCusp, isLoopClosing) => {
        this.transientLayer.innerHTML = '';
        const pathD = StudioGeometry.smoothPolylineToSvgD(pts);

        if (drawTarget === 'annotate') {
          const col = isLoopClosing ? '#00f2fe' : (this.prefs.currentColor || 'rgb(0, 230, 118)');
          const baseW = this.prefs.strokeWidth || 3.2;
          if (this.prefs.lineStyle === 'neon') {
            this.transientLayer.appendChild(makeElement('svg:path', {
              d: pathD, stroke: col, 'stroke-width': String((baseW + 10) / this.zoom),
              fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
              style: { filter: 'url(#qms-neon-glow)', opacity: '0.88' }
            }));
            this.transientLayer.appendChild(makeElement('svg:path', {
              d: pathD, stroke: StudioGeometry.getLuminousCoreColor(col),
              'stroke-width': String(Math.max(2.0, baseW * 0.78) / this.zoom),
              fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
            }));
          } else {
            this.transientLayer.appendChild(makeElement('svg:path', {
              d: pathD, stroke: col, 'stroke-width': String(baseW / this.zoom),
              fill: isLoopClosing ? 'rgba(0, 242, 254, 0.08)' : 'none',
              'stroke-linecap': 'round', 'stroke-linejoin': 'round'
            }));
          }

          const mode = this.prefs.arrowMode || 'end';
          const aStyle = this.prefs.arrowStyle || 'concave';
          if (!isLoopClosing && pts.length >= 2) {
            const drawPrevArrow = (p0, exitVec) => {
              const geo = StudioGeometry.computeTerminalMarker(p0, exitVec, baseW, this.zoom, aStyle);
              if (geo.kind === 'circle') {
                this.transientLayer.appendChild(makeElement('svg:circle', {
                  cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r), fill: col, stroke: 'none'
                }));
              } else {
                this.transientLayer.appendChild(makeElement('svg:path', {
                  d: geo.d, stroke: col, 'stroke-width': String(geo.effectiveWidth),
                  fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
                }));
              }
            };
            if (mode === 'start' || mode === 'both') {
              drawPrevArrow(pts[0], StudioGeometry.normalize([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]));
            }
            if (mode === 'end' || mode === 'both') {
              const n = pts.length;
              drawPrevArrow(pts[n - 1], StudioGeometry.normalize([pts[n - 2][0] - pts[n - 1][0], pts[n - 2][1] - pts[n - 1][1]]));
            }
          }
        } else {
          const isMask = drawTarget === 'mask';
          const strokeCol = isMask
            ? (this.prefs.drawMaskAction === 'erase' ? '#ffd700' : (this.prefs.maskColor || 'rgb(255, 45, 130)'))
            : (this.prefs.drawAlphaAction === 'restore' ? '#00e676' : '#00f2fe');
          const fillCol = isMask
            ? (this.prefs.drawMaskAction === 'erase' ? 'rgba(255, 215, 0, 0.16)' : 'rgba(255, 45, 130, 0.22)')
            : (this.prefs.drawAlphaAction === 'restore' ? 'rgba(0, 230, 118, 0.16)' : 'rgba(0, 242, 254, 0.18)');
          const willFill = isLoopClosing || Boolean(this.prefs.drawClosedFill);

          if (willFill && pts.length >= 3) {
            this.transientLayer.appendChild(makeElement('svg:path', {
              d: `${pathD} Z`,
              fill: fillCol,
              stroke: strokeCol,
              'stroke-width': String(2 * invScale),
              'stroke-dasharray': `${5 * invScale},${3 * invScale}`
            }));
          } else {
            this.transientLayer.appendChild(makeElement('svg:path', {
              d: pathD,
              stroke: strokeCol,
              'stroke-opacity': '0.52',
              'stroke-width': String(this.prefs.drawWidth || 28),
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
              fill: 'none'
            }));
          }
        }

        if (cursorPt && curTip) {
          this.transientLayer.appendChild(makeElement('svg:line', {
            x1: curTip[0], y1: curTip[1], x2: cursorPt[0], y2: cursorPt[1],
            stroke: didRewind ? '#f59e0b' : (isSlack ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.9)'),
            'stroke-width': String(1.6 * invScale),
            'stroke-dasharray': isSlack ? `${3 * invScale},${3 * invScale}` : 'none'
          }));
        }

        if (curTip) {
          this.transientLayer.appendChild(makeElement('svg:circle', {
            cx: curTip[0], cy: curTip[1], r: String(3.8 * invScale),
            fill: '#ffffff', stroke: didRewind ? '#f59e0b' : '#00e676', 'stroke-width': String(1.6 * invScale)
          }));
        }

        const tetherLen = this.prefs.tetherLength || 32;
        const eraseR = Math.max(8, Math.min(this.prefs.eraseRadius || 20, Math.round(tetherLen * 0.62)));
        if (cursorPt && hasExceededDeadzone) {
          this.transientLayer.appendChild(makeElement('svg:circle', {
            cx: cursorPt[0], cy: cursorPt[1], r: String(eraseR),
            fill: didRewind ? 'rgba(245, 158, 11, 0.14)' : 'rgba(255, 255, 255, 0.03)',
            stroke: didRewind ? '#f59e0b' : 'rgba(255, 255, 255, 0.5)',
            'stroke-width': String(1.2 * invScale),
            'stroke-dasharray': `${3 * invScale},${3 * invScale}`
          }));
        }

        (tetherState.cuspIndices || []).forEach(idx => {
          const cp = points[idx];
          if (!cp) return;
          const s = 9 * invScale;
          this.transientLayer.appendChild(makeElement('svg:rect', {
            x: cp[0] - s / 2, y: cp[1] - s / 2, width: s, height: s, rx: String(1.5 * invScale),
            transform: `rotate(45, ${cp[0]}, ${cp[1]})`,
            fill: '#f59e0b', stroke: '#ffffff', 'stroke-width': String(1.5 * invScale)
          }));
        });

        if (pendingCusp && curTip) {
          const s = 11 * invScale;
          this.transientLayer.appendChild(makeElement('svg:rect', {
            x: curTip[0] - s / 2, y: curTip[1] - s / 2, width: s, height: s, rx: String(1.5 * invScale),
            transform: `rotate(45, ${curTip[0]}, ${curTip[1]})`,
            fill: 'rgba(245, 158, 11, 0.35)', stroke: '#ffd700', 'stroke-width': String(1.8 * invScale)
          }));
        }
      };

      renderPreview(points, startPt, startPt, false, false, false, false);

      const onMove = (ev) => {
        const pt = toStagePt(ev);
        if (ev.shiftKey) {
          hasExceededDeadzone = true;
          points = [startPt, pt];
          tetherState = { cuspIndices: [], inSlackRedirect: false, slackIncomingDir: null, cuspAngleDeg: 45 };
          renderPreview(points, pt, pt, false, false, false, false);
          return;
        }

        if (!hasExceededDeadzone && StudioGeometry.dist(pt, startPt) > 4) {
          hasExceededDeadzone = true;
        }
        if (!hasExceededDeadzone) {
          prevCursorPt = pt;
          renderPreview(points, startPt, pt, false, false, false, false);
          return;
        }

        const tetherLen = this.prefs.tetherLength || 32;
        const eraseR = Math.max(8, Math.min(this.prefs.eraseRadius || 20, Math.round(tetherLen * 0.62)));
        const step = StudioGeometry.stepDrawstringTether(points, pt, tetherLen, eraseR, prevCursorPt, tetherState);
        points = step.points;
        prevCursorPt = pt;
        tetherState.cuspIndices = step.cuspIndices;
        tetherState.inSlackRedirect = step.inSlackRedirect;
        tetherState.slackIncomingDir = step.slackIncomingDir;

        const isLoopClosing = points.length > 8 && StudioGeometry.dist(step.curTip, startPt) < 24;
        const ptsForPreview = isLoopClosing ? [...points, startPt] : (points.length === 1 ? [step.curTip, step.curTip] : points);
        renderPreview(ptsForPreview, step.curTip, pt, step.isSlack, step.didRewind, step.pendingCusp, isLoopClosing);
      };

      const onUp = (ev) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        this.transientLayer.innerHTML = '';

        if (!hasExceededDeadzone || points.length < 2) {
          if (drawTarget === 'annotate') {
            const hit = StudioGeometry.findNearestAnnotation(
              this.annotations || [], startPt, 18 / (this.zoom || 1),
              (t, s, f) => this._measureTextBounds(t, s, f)
            );
            if (hit) {
              this.selectedAnnId = hit.item.id;
              this.selectedId = null;
              this._renderAll();
            }
          }
          return;
        }

        const pts = [...points];
        const isLoopClosing = pts.length > 8 && StudioGeometry.dist(pts[pts.length - 1], startPt) < 24;
        if (isLoopClosing) pts[pts.length - 1] = [startPt[0], startPt[1]];

        const fitted = StudioGeometry.fitPolylineWithCusps(pts, tetherState.cuspIndices || []);
        if (!fitted.beziers || fitted.beziers.length === 0) return;

        if (drawTarget === 'mask' && targetPlate) {
          this._applyBezierToGarbageMask(targetPlate, fitted.beziers, isLoopClosing || Boolean(this.prefs.drawClosedFill));
          return;
        }

        if (drawTarget === 'alpha' && targetPlate) {
          this._applyBezierToPlateAlpha(targetPlate, fitted.beziers, isLoopClosing || Boolean(this.prefs.drawClosedFill));
          return;
        }

        const vertices = StudioGeometry.beziersToVertices(fitted.beziers, fitted.vertexCuspIndices);
        const arrowMode = isLoopClosing ? 'none' : (this.prefs.arrowMode || 'end');
        const textEnd = arrowMode === 'start' ? 'end' : 'start';

        this._pushHistory('Draw Curve');
        const rec = {
          id: 'curve_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          type: 'curve',
          beziers: fitted.beziers,
          vertices,
          color: this.prefs.currentColor || 'rgb(0, 230, 118)',
          strokeWidth: this.prefs.strokeWidth || 3.2,
          lineStyle: this.prefs.lineStyle || 'classic',
          arrowEnd: arrowMode,
          arrowStyle: this.prefs.arrowStyle || 'concave',
          textEnd,
          isClosed: isLoopClosing,
          text: '',
          boxStyle: this.prefs.boxStyle || 'bracket',
          fontFamily: this.prefs.fontFamily,
          fontSize: this.prefs.fontSize || 20,
          connectEdge: null,
          manualEdge: false
        };

        this.annotations.push(rec);
        this.zOrder.push({ kind: 'ann', id: rec.id });
        this.selectedAnnId = rec.id;
        this.selectedId = null;
        this.activeKnotIdx = 0;
        this._renderAll();

        if (isLoopClosing) {
          this.showToast('🔄 Closed highlight ring');
        } else if (fitted.vertexCuspIndices.length > 0) {
          this.showToast(`◆ Locked ${fitted.vertexCuspIndices.length} cusp corner(s)`);
        } else {
          this.showToast('✓ Curve drawn • Click "Note…" to type or switch to Select [V] to bend');
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _rasterizeBeziersMask(plate, beziers, closeAndFill = false) {
      const base = plate.originalImg || plate.img;
      const natW = base.naturalWidth || base.width || plate.width;
      const natH = base.naturalHeight || base.height || plate.height;
      const scaleX = natW / Math.max(1, plate.width);
      const scaleY = natH / Math.max(1, plate.height);
      const avgScale = (scaleX + scaleY) / 2;

      const nativeW = Math.max(2, (this.prefs.drawWidth || 28) * avgScale);
      const featherPct = Math.max(0, Math.min(100, this.prefs.drawFeather ?? 40)) / 100;
      const blurPx = featherPct * Math.max(1, nativeW * 0.42);

      const shapeCanvas = document.createElement('canvas');
      shapeCanvas.width = natW;
      shapeCanvas.height = natH;
      const ctx = shapeCanvas.getContext('2d');

      ctx.save();
      if (blurPx > 0.6) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      ctx.beginPath();
      beziers.forEach((seg, idx) => {
        const p0x = (seg[0][0] - plate.x) * scaleX;
        const p0y = (seg[0][1] - plate.y) * scaleY;
        const c1x = (seg[1][0] - plate.x) * scaleX;
        const c1y = (seg[1][1] - plate.y) * scaleY;
        const c2x = (seg[2][0] - plate.x) * scaleX;
        const c2y = (seg[2][1] - plate.y) * scaleY;
        const p3x = (seg[3][0] - plate.x) * scaleX;
        const p3y = (seg[3][1] - plate.y) * scaleY;
        if (idx === 0) ctx.moveTo(p0x, p0y);
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p3x, p3y);
      });

      if (closeAndFill) {
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = nativeW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      ctx.restore();

      return { shapeCanvas, natW, natH };
    }

  _applyBezierToGarbageMask(plate, beziers, closeAndFill = false) {
      if (!plate || !beziers?.length) return;
      const gm = this._ensurePlateGarbageMask(plate);
      plate.showMask = true;

      const preMaskSnap = document.createElement('canvas');
      preMaskSnap.width = gm.w;
      preMaskSnap.height = gm.h;
      preMaskSnap.getContext('2d').drawImage(gm.canvas, 0, 0);

      this.history.push({
        label: this.prefs.drawMaskAction === 'erase' ? 'Draw Erase Mask' : 'Draw Garbage Mask',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => (p.id === plate.id ? this._clonePlateForSnapshot(p, null, preMaskSnap) : this._clonePlateForSnapshot(p))),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      });
      if (this.history.length > this._maxHistory) this.history.shift();
      if (this.undoBtn) this.undoBtn.disabled = false;

      const { shapeCanvas, natW, natH } = this._rasterizeBeziersMask(plate, beziers, closeAndFill);
      const workMask = document.createElement('canvas');
      workMask.width = gm.w;
      workMask.height = gm.h;
      const wCtx = workMask.getContext('2d');
      wCtx.drawImage(preMaskSnap, 0, 0);

      if (this.prefs.drawMaskAction === 'erase') {
        wCtx.save();
        wCtx.globalCompositeOperation = 'destination-out';
        wCtx.drawImage(shapeCanvas, 0, 0, gm.w, gm.h);
        wCtx.restore();
      } else {
        const coloredShape = document.createElement('canvas');
        coloredShape.width = natW;
        coloredShape.height = natH;
        const cCtx = coloredShape.getContext('2d');
        cCtx.drawImage(shapeCanvas, 0, 0);
        cCtx.globalCompositeOperation = 'source-in';
        const [mr, mg, mb] = this._parseRgbTuple(gm.color || this.prefs.maskColor);
        cCtx.fillStyle = `rgb(${mr}, ${mg}, ${mb})`;
        cCtx.fillRect(0, 0, natW, natH);
        wCtx.drawImage(coloredShape, 0, 0, gm.w, gm.h);
      }

      gm.canvas = workMask;
      if (plate._hueBaseData && plate._lastHueOutputCanvas && plate.hueInfo) {
        this._applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
      } else {
        this._renderAll();
      }

      this.showToast(
        this.prefs.drawMaskAction === 'erase'
          ? `🧹 Erased ${closeAndFill ? 'filled loop' : 'stroke'} from Garbage Mask`
          : `🎭 Added ${closeAndFill ? 'filled loop' : 'stroke'} to Garbage Mask`
      );
    }

  _applyBezierToPlateAlpha(plate, beziers, closeAndFill = false) {
      if (!plate || !beziers?.length) return;
      const base = plate.originalImg || plate.img;
      const w = base.naturalWidth || base.width;
      const h = base.naturalHeight || base.height;
      if (!w || !h) return;

      const preImgSnap = document.createElement('canvas');
      preImgSnap.width = w;
      preImgSnap.height = h;
      preImgSnap.getContext('2d').drawImage(plate.img, 0, 0, w, h);

      if (!plate._brushOrigCanvas) {
        const oc = document.createElement('canvas');
        oc.width = w;
        oc.height = h;
        oc.getContext('2d').drawImage(base, 0, 0, w, h);
        plate._brushOrigCanvas = oc;
      }

      this.history.push({
        label: this.prefs.drawAlphaAction === 'restore' ? 'Draw Restore Alpha' : 'Draw Erase Alpha',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => (p.id === plate.id ? this._clonePlateForSnapshot(p, preImgSnap) : this._clonePlateForSnapshot(p))),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      });
      if (this.history.length > this._maxHistory) this.history.shift();
      if (this.undoBtn) this.undoBtn.disabled = false;

      const { shapeCanvas } = this._rasterizeBeziersMask(plate, beziers, closeAndFill);
      const work = document.createElement('canvas');
      work.width = w;
      work.height = h;
      const ctx = work.getContext('2d');
      ctx.drawImage(preImgSnap, 0, 0);

      if (this.prefs.drawAlphaAction === 'restore') {
        const patch = document.createElement('canvas');
        patch.width = w;
        patch.height = h;
        const pCtx = patch.getContext('2d');
        pCtx.drawImage(plate._brushOrigCanvas, 0, 0, w, h);
        pCtx.globalCompositeOperation = 'destination-in';
        pCtx.drawImage(shapeCanvas, 0, 0, w, h);
        ctx.drawImage(patch, 0, 0);
      } else {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(shapeCanvas, 0, 0, w, h);
        ctx.restore();
      }

      plate.img = work;
      plate.hasAlpha = true;
      this._renderAll();

      this.showToast(
        this.prefs.drawAlphaAction === 'restore'
          ? `✨ Restored ${closeAndFill ? 'filled loop' : 'stroke'} from original`
          : `🏁 Erased ${closeAndFill ? 'filled loop' : 'stroke'} to transparency`
      );
    }

  _hitTestPlate(pt) {
      this._syncZOrder();
      const plateById = new Map(this.plates.map(p => [p.id, p]));
      for (let i = this.zOrder.length - 1; i >= 0; i--) {
        const entry = this.zOrder[i];
        if (entry.kind !== 'plate') continue;
        const p = plateById.get(entry.id);
        if (p && pt[0] >= p.x && pt[0] <= p.x + p.width && pt[1] >= p.y && pt[1] <= p.y + p.height) {
          return p;
        }
      }
      return null;
    }

  _renderContextualDrawBar() {
      const bar = this.drawInspectorBar;
      if (!bar) return;
      bar.innerHTML = '';

      const selAnn = this._getSelectedAnnotation();
      const isDraw = this.activeTool === 'draw';
      const isText = this.activeTool === 'text';

      if (!isDraw && !isText && !selAnn) {
        bar.style.display = 'none';
        return;
      }

      bar.style.display = 'flex';
      const p = this.prefs;

      const makeSeg = (items, cur, onPick) => {
        const seg = makeElement('div', { className: 'qms-seg' });
        items.forEach(([id, lbl, title]) => {
          seg.appendChild(makeElement('button', {
            className: `qms-seg-btn ${cur === id ? 'active' : ''}`,
            title: title || '',
            onmousedown: (e) => e.preventDefault(),
            onclick: (e) => { e.stopPropagation(); onPick(id); }
          }, lbl));
        });
        return seg;
      };

      if (isDraw) {
        bar.appendChild(makeSeg([
          ['annotate', '🪢 Annotate', 'Draw smooth vector curves, arrows & highlight rings'],
          ['mask', '🎭 Garbage Mask', 'Draw smooth strokes or filled loops onto the image Garbage Mask'],
          ['alpha', '🏁 Transparency', 'Draw smooth strokes or filled loops to erase/restore image alpha']
        ], p.drawTarget || 'annotate', (id) => {
          p.drawTarget = id;
          this._saveStudioPrefs();
          this._renderContextualDrawBar();
        }));
      }

      const activeTarget = isDraw ? (p.drawTarget || 'annotate') : 'annotate';

      if (isDraw && (activeTarget === 'mask' || activeTarget === 'alpha')) {
        if (activeTarget === 'mask') {
          bar.appendChild(makeSeg([
            ['paint', '🖌️ Paint', 'Protect areas from Hue → Alpha'],
            ['erase', '🧹 Erase', 'Unprotect areas']
          ], p.drawMaskAction || 'paint', (id) => {
            p.drawMaskAction = id;
            this._saveStudioPrefs();
            this._renderContextualDrawBar();
          }));
        } else {
          bar.appendChild(makeSeg([
            ['erase', '🧹 Erase Alpha', 'Cut out transparent strokes/loops'],
            ['restore', '✨ Restore', 'Restore original pixels']
          ], p.drawAlphaAction || 'erase', (id) => {
            p.drawAlphaAction = id;
            this._saveStudioPrefs();
            this._renderContextualDrawBar();
          }));
        }

        bar.appendChild(makeSeg([
          ['stroke', '〰️ Stroke', 'Draw smooth stroke (closing loop near start auto-fills)'],
          ['fill', '⬭ Fill Loop', 'Always close & fill the interior of your drawn shape']
        ], p.drawClosedFill ? 'fill' : 'stroke', (id) => {
          p.drawClosedFill = (id === 'fill');
          this._saveStudioPrefs();
          this._renderContextualDrawBar();
        }));

        const wLbl = makeElement('span', { style: { fontSize: '10.5px', color: '#00f2fe', fontWeight: '700', minWidth: '34px' } }, `${p.drawWidth || 28}px`);
        const wSlider = makeElement('input', {
          type: 'range', min: '4', max: '120', step: '2', value: String(p.drawWidth || 28),
          style: { width: '74px', accentColor: '#00f2fe', cursor: 'pointer' },
          oninput: (e) => {
            p.drawWidth = parseInt(e.target.value, 10);
            wLbl.textContent = `${p.drawWidth}px`;
            this._saveStudioPrefs();
          }
        });

        const fLbl = makeElement('span', { style: { fontSize: '10.5px', color: '#ffd700', fontWeight: '700', minWidth: '36px' } }, `${p.drawFeather ?? 40}%`);
        const fSlider = makeElement('input', {
          type: 'range', min: '0', max: '100', step: '5', value: String(p.drawFeather ?? 40),
          style: { width: '68px', accentColor: '#ffd700', cursor: 'pointer' },
          oninput: (e) => {
            p.drawFeather = parseInt(e.target.value, 10);
            fLbl.textContent = `${p.drawFeather}%`;
            this._saveStudioPrefs();
          }
        });

        bar.append(
          makeElement('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Width'), wSlider, wLbl,
          makeElement('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Feather'), fSlider, fLbl
        );

        if (activeTarget === 'mask') {
          const plate = this.getSelectedPlate() || (this.plates.length === 1 ? this.plates[0] : null);
          if (plate?.garbageMask) {
            bar.appendChild(makeElement('button', {
              className: `qms-btn ${plate.showMask ? 'active' : ''}`,
              style: { padding: '3px 8px', fontSize: '10.5px' },
              onclick: () => { plate.showMask = !plate.showMask; this._renderAll(); }
            }, plate.showMask ? '👁️ Mask' : '🙈 Mask'));
          }
        }
        return;
      }

      const showTypography = Boolean(
        selAnn?.type === 'curve' || selAnn?.type === 'text_badge' || isText || (isDraw && activeTarget === 'annotate')
      );
      if (showTypography) {
        const fontChoices = [
          ["'Architects Daughter', cursive, sans-serif", '✏️ Architects Daughter'],
          ["system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", 'Aa Clean Sans'],
          ["'Plus Jakarta Sans', system-ui, sans-serif", '✨ Modern Sans'],
          ["ui-monospace, 'JetBrains Mono', monospace", '⌨️ Tech Mono'],
          ["Georgia, 'Lora', serif", '📰 Editorial Serif'],
          ["Impact, 'Arial Black', sans-serif", '💥 Bold Impact']
        ];
        const curFont = selAnn?.fontFamily || p.fontFamily || fontChoices[0][0];
        const fontSel = makeElement('select', {
          style: {
            background: '#050811', color: '#ffd700', border: '1px solid rgba(255, 215, 0, 0.35)',
            borderRadius: '12px', padding: '3px 8px', fontSize: '11px', fontWeight: '700',
            outline: 'none', maxWidth: '155px', cursor: 'pointer'
          },
          title: 'Choose Callout Font Family',
          onchange: (e) => {
            const val = e.target.value;
            this._ensureFontLoaded(val);
            p.fontFamily = val;
            this._saveStudioPrefs();
            if (selAnn) {
              if (!selAnn._isEditingText) this._pushHistory('Font Family');
              selAnn.fontFamily = val;
            }
            if (this._syncActiveInlineEditor) this._syncActiveInlineEditor();
            else this._renderAll();
          }
        }, fontChoices.map(([val, lbl]) => makeElement('option', { value: val, selected: curFont === val }, lbl)));

        const curFs = selAnn?.fontSize || p.fontSize || 20;
        const sizeOptions = [12, 14, 16, 18, 20, 22, 26, 30, 36, 44, 54];
        const closestPreset = sizeOptions.includes(curFs) ? curFs : null;
        const sizeSel = makeElement('select', {
          style: {
            background: 'transparent', color: '#ffd700', border: 'none',
            fontSize: '11px', fontWeight: '800', outline: 'none', cursor: 'pointer',
            padding: '0 2px', textAlign: 'center'
          },
          title: 'Pick exact font size (or scroll wheel over pill)',
          onchange: (e) => {
            const v = parseInt(e.target.value, 10);
            if (!Number.isNaN(v)) this._setFontSize(v);
          }
        }, (closestPreset ? sizeOptions : [...sizeOptions, curFs].sort((a, b) => a - b)).map(sz =>
          makeElement('option', { value: String(sz), selected: sz === curFs, style: { background: '#0b1120', color: '#ffd700' } }, `${sz}px`)
        ));

        const sizePill = makeElement('div', {
          className: 'qms-seg',
          title: 'Adjust Font Size (click A-/A+, pick size, or scroll wheel)'
        }, [
          makeElement('button', {
            className: 'qms-seg-btn',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => this._stepFontSize(-2)
          }, 'A-'),
          sizeSel,
          makeElement('button', {
            className: 'qms-seg-btn',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => this._stepFontSize(2)
          }, 'A+')
        ]);
        sizePill.addEventListener('wheel', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._stepFontSize(e.deltaY < 0 ? 2 : -2);
        }, { passive: false });

        const curFrame = selAnn?.boxStyle || p.boxStyle || 'bracket';
        bar.append(
          fontSel,
          sizePill,
          makeSeg([
            ['bracket', '◺', '2-Sided Architectural Bracket'],
            ['box', '◻', 'Full Box'],
            ['pill', '💊', 'Pill'],
            ['none', 'Plain', 'No border']
          ], curFrame, (v) => {
            p.boxStyle = v;
            this._saveStudioPrefs();
            if (selAnn) {
              if (!selAnn._isEditingText) this._pushHistory('Frame Style');
              selAnn.boxStyle = v;
            }
            if (this._syncActiveInlineEditor) this._syncActiveInlineEditor();
            else this._renderAll();
          })
        );
      }

      const curColor = selAnn?.color || p.currentColor || 'rgb(0, 230, 118)';
      const colorBtn = makeElement('button', {
        className: 'qms-btn',
        style: { padding: '3px 9px' },
        title: 'Pick Color (ColorPicker)',
        onmousedown: (e) => e.preventDefault(),
        onclick: (e) => {
          e.stopPropagation();
          if (typeof ColorPicker === 'undefined') return;
          if (!this._colorPicker) this._colorPicker = new ColorPicker();
          this._colorPicker.openSmartPicker(e.currentTarget, curColor, (newCol) => {
            p.currentColor = newCol;
            this._saveStudioPrefs();
            if (selAnn) selAnn.color = newCol;
            if (this._syncActiveInlineEditor) this._syncActiveInlineEditor();
            else this._renderAll();
          });
        }
      }, [
        makeElement('span', {
          style: { width: '12px', height: '12px', borderRadius: '3px', background: curColor, border: '1px solid #fff', display: 'inline-block' }
        }),
        makeElement('span', {}, 'Color')
      ]);
      bar.appendChild(colorBtn);

      const curLineStyle = selAnn?.lineStyle || p.lineStyle || 'classic';
      bar.appendChild(makeSeg([
        ['classic', '🖋️ Ink'],
        ['neon', '💡 Neon']
      ], curLineStyle, (v) => {
        p.lineStyle = v;
        this._saveStudioPrefs();
        if (selAnn) {
          if (!selAnn._isEditingText) this._pushHistory('Line Style');
          selAnn.lineStyle = v;
        }
        if (this._syncActiveInlineEditor) this._syncActiveInlineEditor();
        else this._renderAll();
      }));

      const showArrowCtrls = (selAnn?.type === 'curve') || (!selAnn && isDraw);
      if (showArrowCtrls) {
        let curArrow = selAnn ? (selAnn.arrowEnd || 'none') : (p.arrowMode || 'end');
        if (curArrow === 'tip') curArrow = 'start';
        if (curArrow === 'tail') curArrow = 'end';

        bar.appendChild(makeSeg([
          ['end', '➔ End', 'Arrowhead at the end where your stroke finishes [A]'],
          ['start', '⬅ Start', 'Arrowhead at the start point where you began [A]'],
          ['both', '↔ Both', 'Arrowheads on both ends [A]'],
          ['none', 'Off', 'No arrowhead [A]']
        ], curArrow, (v) => {
          p.arrowMode = v;
          this._saveStudioPrefs();
          if (selAnn && selAnn.type === 'curve' && !selAnn.isClosed) {
            this._pushHistory('Arrow Mode');
            selAnn.arrowEnd = v;
            if (v === 'start') selAnn.textEnd = 'end';
            else if (v === 'end') selAnn.textEnd = 'start';
          }
          this._renderAll();
        }));

        const curTipStyle = selAnn?.arrowStyle || p.arrowStyle || 'concave';
        bar.appendChild(makeSeg([
          ['concave', 'Swept'],
          ['architectural', 'Arch'],
          ['dot', '● Dot']
        ], curTipStyle, (v) => {
          p.arrowStyle = v;
          this._saveStudioPrefs();
          if (selAnn && selAnn.type === 'curve') {
            this._pushHistory('Arrow Tip');
            selAnn.arrowStyle = v;
          }
          this._renderAll();
        }));

        const curW = selAnn?.strokeWidth || p.strokeWidth || 3.2;
        bar.appendChild(makeElement('div', { className: 'qms-seg' }, [
          makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this._stepCurveWidth(-0.5) }, '−'),
          makeElement('span', { style: { fontSize: '10.5px', color: '#00f2fe', padding: '0 4px', fontWeight: '700' } }, `${curW}px`),
          makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this._stepCurveWidth(0.5) }, '+')
        ]));
      }

      if (selAnn?.type === 'curve') {
        const activeK = selAnn.vertices?.[this.activeKnotIdx];
        const dockVal = (selAnn.manualEdge && selAnn.connectEdge) ? selAnn.connectEdge : 'auto';
        bar.append(
          makeElement('button', {
            className: `qms-btn ${this.moveWholeCurveMode ? 'active' : ''}`,
            style: { padding: '3px 8px', fontSize: '10.5px' },
            title: 'Toggle move-whole-curve vs bend-wire dragging [M]',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => {
              this.moveWholeCurveMode = !this.moveWholeCurveMode;
              this._renderContextualDrawBar();
            }
          }, '✥ Move'),
          makeElement('button', {
            className: `qms-btn ${selAnn.isClosed ? 'active' : ''}`,
            style: { padding: '3px 8px', fontSize: '10.5px' },
            title: 'Toggle closed ring [L]',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => this._toggleCurveLoop(selAnn)
          }, '○ Loop'),
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '3px 8px', fontSize: '10.5px' },
            title: 'Swap arrow and text ends [X]',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => this._flipCurveTerminals(selAnn)
          }, '⇄ Flip'),
          makeElement('select', {
            style: { background: '#050811', color: '#00f2fe', border: '1px solid rgba(255,255,255,0.14)', borderRadius: '10px', padding: '2px 6px', fontSize: '10.5px', outline: 'none' },
            title: 'Text Dock Edge',
            onchange: (e) => {
              this._pushHistory('Dock Edge');
              const v = e.target.value;
              selAnn.manualEdge = (v !== 'auto');
              selAnn.connectEdge = (v === 'auto') ? null : v;
              if (this._syncActiveInlineEditor) this._syncActiveInlineEditor();
              else this._renderAll();
            }
          }, [
            ['auto', 'Dock: Auto'], ['left', 'Dock: L'], ['right', 'Dock: R'], ['top', 'Dock: T'], ['bottom', 'Dock: B']
          ].map(([val, lbl]) => makeElement('option', { value: val, selected: dockVal === val }, lbl))),
          (selAnn.vertices?.length >= 3 && this.activeKnotIdx > 0 && this.activeKnotIdx < selAnn.vertices.length - 1) ? makeElement('button', {
            className: `qms-btn ${activeK?.isCusp ? 'active' : ''}`,
            style: { padding: '3px 8px', fontSize: '10.5px', color: activeK?.isCusp ? '#f59e0b' : '' },
            title: 'Toggle sharp corner cusp / smooth knot [C]',
            onmousedown: (e) => e.preventDefault(),
            onclick: () => this._toggleActiveKnotCusp(selAnn)
          }, activeK?.isCusp ? '◆ Cusp' : '● Smooth') : null,
          makeElement('button', {
            className: 'qms-btn',
            style: { padding: '3px 8px', fontSize: '10.5px', color: '#ffd700' },
            title: 'Add or edit attached note [T]',
            onclick: () => {
              const { anchorPt } = this._getCurveTextAnchorInfo(selAnn);
              this._openInlineTextEditor(selAnn, anchorPt, null);
            }
          }, '💬 Note'),
          this.plates.length > 0 ? makeElement('button', {
            className: 'qms-btn',
            style: { padding: '3px 8px', fontSize: '10.5px', color: '#f472b6' },
            title: 'Stamp this curve/ring onto underlying image Garbage Mask',
            onclick: () => this._stampCurveToTarget(selAnn, 'mask')
          }, '🎭 To Mask') : null,
          this.plates.length > 0 ? makeElement('button', {
            className: 'qms-btn',
            style: { padding: '3px 8px', fontSize: '10.5px', color: '#38bdf8' },
            title: 'Stamp this curve/ring onto underlying image Transparency',
            onclick: () => this._stampCurveToTarget(selAnn, 'alpha')
          }, '🏁 To Alpha') : null
        );
      }

      if (selAnn) {
        if ((this.zOrder?.length || 0) > 1) {
          const zIdx = this.zOrder.findIndex(z => z.kind === 'ann' && z.id === selAnn.id);
          const atTop = zIdx >= this.zOrder.length - 1;
          const atBot = zIdx <= 0;
          bar.appendChild(makeElement('div', { className: 'qms-seg' }, [
            makeElement('span', { style: { fontSize: '10px', fontFamily: 'monospace', color: '#00e676', padding: '0 4px', fontWeight: '700' } }, `L${zIdx + 1}/${this.zOrder.length}`),
            makeElement('button', { className: 'qms-seg-btn', disabled: atTop, title: 'Bring to Front [Ctrl+Shift+]]', onclick: () => this._moveElementZ('ann', selAnn.id, 'front') }, '⤒'),
            makeElement('button', { className: 'qms-seg-btn', disabled: atTop, title: 'Bring Forward [Ctrl+]]', onclick: () => this._moveElementZ('ann', selAnn.id, 1) }, '▲'),
            makeElement('button', { className: 'qms-seg-btn', disabled: atBot, title: 'Send Backward [Ctrl+[]', onclick: () => this._moveElementZ('ann', selAnn.id, -1) }, '▼'),
            makeElement('button', { className: 'qms-seg-btn', disabled: atBot, title: 'Send to Back [Ctrl+Shift+[]', onclick: () => this._moveElementZ('ann', selAnn.id, 'back') }, '⤓')
          ]));
        }

        bar.appendChild(makeElement('button', {
          className: 'qms-btn',
          style: { padding: '3px 8px', fontSize: '10.5px', color: '#ff7b72' },
          title: 'Delete selected item [Del]',
          onclick: () => this._deleteSelectedAnnotation()
        }, '🗑️'));
      }
    }
  _handleCurveBodyMouseDown(ann, e) {
      this.selectedAnnId = ann.id;
      this.selectedId = null;

      const vpRect = this.viewport.getBoundingClientRect();
      const toStage = (ev) => [
        (ev.clientX - vpRect.left - this.panX) / this.zoom,
        (ev.clientY - vpRect.top - this.panY) / this.zoom
      ];
      const startPt = toStage(e);
      const hit = StudioGeometry.findNearestCurveHit([ann], startPt, 26 / (this.zoom || 1));
      const segIdx = hit ? hit.segIdx : 0;
      const hitT = hit ? hit.t : 0.5;
      this.activeKnotIdx = hit ? (hitT < 0.5 ? segIdx : Math.min((ann.vertices?.length || 1) - 1, segIdx + 1)) : 0;
      this._renderAll();

      const isWholeMove = Boolean(e.altKey || e.metaKey || this.moveWholeCurveMode);
      const snap = {
        label: isWholeMove ? 'Move Curve' : 'Bend Curve',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => this._clonePlateForSnapshot(p)),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      };
      const origVerts = (ann.vertices || []).map(v => [v.point[0], v.point[1]]);
      let didDrag = false;
      let inserted = false;

      const onMove = (ev) => {
        const pt = toStage(ev);
        const dx = pt[0] - startPt[0];
        const dy = pt[1] - startPt[1];
        if (!didDrag && Math.hypot(dx, dy) <= 4) return;
        didDrag = true;

        if (isWholeMove) {
          ann.vertices.forEach((v, idx) => {
            if (origVerts[idx]) {
              v.point[0] = Math.round(origVerts[idx][0] + dx);
              v.point[1] = Math.round(origVerts[idx][1] + dy);
            }
          });
        } else {
          if (!inserted && ann.beziers?.[segIdx]) {
            const { leftSeg, rightSeg } = StudioGeometry.splitBezierAtT(ann.beziers[segIdx], hitT);
            const prevFlags = ann.vertices.map(v => ({
              isExplicit: !!v.isExplicitTangent, offset: v.tangentAngleOffset || 0,
              isCusp: !!v.isCusp, cuspIn: v.cuspInAngleOffset || 0, cuspOut: v.cuspOutAngleOffset || 0
            }));
            prevFlags.splice(segIdx + 1, 0, { isExplicit: false, offset: 0, isCusp: false, cuspIn: 0, cuspOut: 0 });
            ann.beziers.splice(segIdx, 1, leftSeg, rightSeg);
            ann.vertices = StudioGeometry.beziersToVertices(ann.beziers);
            ann.vertices.forEach((nv, k) => {
              const f = prevFlags[k];
              if (f) {
                nv.isCusp = f.isCusp;
                nv.cuspInAngleOffset = f.cuspIn;
                nv.cuspOutAngleOffset = f.cuspOut;
                if (f.isExplicit) { nv.isExplicitTangent = true; nv.tangentAngleOffset = f.offset; }
              }
            });
            this.activeKnotIdx = segIdx + 1;
            inserted = true;
          }
          const k = ann.vertices?.[this.activeKnotIdx];
          if (k) {
            k.point[0] = Math.round(pt[0]);
            k.point[1] = Math.round(pt[1]);
          }
        }

        ann.beziers = StudioGeometry.verticesToBeziers(ann.vertices);
        this._renderAll();
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (didDrag) {
          this.history.push(snap);
          if (this.history.length > this._maxHistory) this.history.shift();
          if (this.undoBtn) this.undoBtn.disabled = false;
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _handleKnotMouseDown(curve, idx, e) {
      this.selectedAnnId = curve.id;
      this.selectedId = null;
      this.activeKnotIdx = idx;
      this._renderAll();

      const knot = curve.vertices?.[idx];
      if (!knot) return;

      const snap = {
        label: 'Move Knot',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: idx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => this._clonePlateForSnapshot(p)),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      };

      const sx = e.clientX, sy = e.clientY;
      const ox = knot.point[0], oy = knot.point[1];
      let moved = false;

      const onMove = (ev) => {
        const dx = (ev.clientX - sx) / this.zoom;
        const dy = (ev.clientY - sy) / this.zoom;
        if (!moved && Math.hypot(dx, dy) > 2) moved = true;
        knot.point[0] = Math.round(ox + dx);
        knot.point[1] = Math.round(oy + dy);
        curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
        this._renderAll();
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved) {
          this.history.push(snap);
          if (this.history.length > this._maxHistory) this.history.shift();
          if (this.undoBtn) this.undoBtn.disabled = false;
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _handleTangentRayDrag(curve, knotIdx, side, e) {
      const vertices = curve.vertices;
      const v = vertices?.[knotIdx];
      if (!v) return;

      const snap = {
        label: 'Adjust Tangency',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: knotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => this._clonePlateForSnapshot(p)),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      };

      const isStart = knotIdx === 0;
      const isInterior = !isStart && knotIdx !== vertices.length - 1;
      const pt = v.point;
      const vpRect = this.viewport.getBoundingClientRect();

      if (isInterior && !v.isCusp && e.altKey) {
        StudioGeometry.setVertexCuspState(vertices, knotIdx, true);
        curve.beziers = StudioGeometry.verticesToBeziers(vertices);
        this._renderAll();
        this.showToast('◆ Broke smooth knot into cusp');
      }

      let snappedToSmooth = false;
      let collinearSmoothDir = null;
      let moved = false;

      const onMove = (ev) => {
        moved = true;
        const mx = (ev.clientX - vpRect.left - this.panX) / this.zoom;
        const my = (ev.clientY - vpRect.top - this.panY) / this.zoom;
        const cursorAngle = Math.atan2(my - pt[1], mx - pt[0]);
        const r = 64 / (this.zoom || 1);

        if (isInterior && v.isCusp) {
          const otherCp = side === 'in' ? v.controlPoints[1] : v.controlPoints[0];
          const otherDir = StudioGeometry.normalize([otherCp[0] - pt[0], otherCp[1] - pt[1]]);
          const colAng = Math.atan2(-otherDir[1], -otherDir[0]);
          const kink = StudioGeometry.normalizeAngle(cursorAngle - colAng);
          snappedToSmooth = Math.abs(kink) < 0.095;
          const finalAng = snappedToSmooth ? colAng : cursorAngle;
          collinearSmoothDir = side === 'out' ? [Math.cos(colAng), Math.sin(colAng)] : otherDir;

          if (side === 'in') {
            const nIn = v._naturalInTangent || [-1, 0];
            v.cuspInAngleOffset = StudioGeometry.normalizeAngle(finalAng - Math.atan2(nIn[1], nIn[0]));
          } else {
            const nOut = v._naturalOutTangent || [1, 0];
            v.cuspOutAngleOffset = StudioGeometry.normalizeAngle(finalAng - Math.atan2(nOut[1], nOut[0]));
          }
          curve.beziers = StudioGeometry.verticesToBeziers(vertices);
          this._renderAll();

          this.transientLayer.innerHTML = '';
          if (snappedToSmooth) {
            this.transientLayer.appendChild(makeElement('svg:line', {
              x1: pt[0] - collinearSmoothDir[0] * r, y1: pt[1] - collinearSmoothDir[1] * r,
              x2: pt[0] + collinearSmoothDir[0] * r, y2: pt[1] + collinearSmoothDir[1] * r,
              stroke: '#00f2fe', 'stroke-width': String(1.5 / this.zoom), 'stroke-dasharray': `${4 / this.zoom},${3 / this.zoom}`
            }));
          }
          return;
        }

        const natBase = (typeof UpdateControlPoints !== 'undefined' && UpdateControlPoints.computeCounterfactualTangent)
          ? UpdateControlPoints.computeCounterfactualTangent(vertices, knotIdx)
          : [1, 0];
        const natRay = isStart ? [-natBase[0], -natBase[1]] : natBase;
        const delta = StudioGeometry.normalizeAngle(cursorAngle - Math.atan2(natRay[1], natRay[0]));
        const isNaturalSnap = Math.abs(delta) < 0.087;
        v.isExplicitTangent = !isNaturalSnap;
        v.tangentAngleOffset = isNaturalSnap ? 0 : delta;
        curve.beziers = StudioGeometry.verticesToBeziers(vertices);
        this._renderAll();

        this.transientLayer.innerHTML = '';
        if (isNaturalSnap) {
          this.transientLayer.appendChild(makeElement('svg:line', {
            x1: pt[0], y1: pt[1], x2: pt[0] + natRay[0] * r, y2: pt[1] + natRay[1] * r,
            stroke: '#00f2fe', 'stroke-width': String(1.5 / this.zoom), 'stroke-dasharray': `${4 / this.zoom},${3 / this.zoom}`
          }));
        }
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        this.transientLayer.innerHTML = '';

        if (isInterior && v.isCusp && snappedToSmooth && collinearSmoothDir) {
          StudioGeometry.setVertexCuspState(vertices, knotIdx, false, collinearSmoothDir);
          curve.beziers = StudioGeometry.verticesToBeziers(vertices);
          this.showToast('● Snapped 0° Smooth Point');
        }
        if (moved) {
          this.history.push(snap);
          if (this.history.length > this._maxHistory) this.history.shift();
          if (this.undoBtn) this.undoBtn.disabled = false;
        }
        this._renderAll();
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _handleMidpointSplit(curve, segIdx, e) {
      if (!curve?.beziers?.[segIdx]) return;
      this._pushHistory('Split Curve');
      const { leftSeg, rightSeg } = StudioGeometry.splitBezierAtT(curve.beziers[segIdx], 0.5);
      const prevFlags = curve.vertices.map(v => ({
        isExplicit: !!v.isExplicitTangent, offset: v.tangentAngleOffset || 0,
        isCusp: !!v.isCusp, cuspIn: v.cuspInAngleOffset || 0, cuspOut: v.cuspOutAngleOffset || 0
      }));
      prevFlags.splice(segIdx + 1, 0, { isExplicit: false, offset: 0, isCusp: false, cuspIn: 0, cuspOut: 0 });
      curve.beziers.splice(segIdx, 1, leftSeg, rightSeg);
      curve.vertices = StudioGeometry.beziersToVertices(curve.beziers);
      curve.vertices.forEach((nv, k) => {
        const f = prevFlags[k];
        if (f) {
          nv.isCusp = f.isCusp;
          nv.cuspInAngleOffset = f.cuspIn;
          nv.cuspOutAngleOffset = f.cuspOut;
          if (f.isExplicit) { nv.isExplicitTangent = true; nv.tangentAngleOffset = f.offset; }
        }
      });
      this._handleKnotMouseDown(curve, segIdx + 1, e);
    }

  _openKnotContextMenu(curve, idx, e) {
      document.getElementById('qms-knot-menu')?.remove();
      const menu = makeElement('div', {
        id: 'qms-knot-menu',
        className: 'qms-knot-menu',
        style: { top: `${e.clientY + 4}px`, left: `${e.clientX + 4}px` }
      });
      const addOpt = (label, fn) => {
        menu.appendChild(makeElement('button', {
          className: 'qms-btn',
          style: { border: 'none', justifyContent: 'flex-start', width: '100%' },
          onclick: () => { menu.remove(); fn(); }
        }, label));
      };

      if (idx > 0 && idx < curve.vertices.length - 1) {
        addOpt(curve.vertices[idx]?.isCusp ? '● Smooth Point [C]' : '◆ Sharp Cusp [C]', () => {
          this.activeKnotIdx = idx;
          this._toggleActiveKnotCusp(curve);
        });
      }
      addOpt('↺ Reset Knot', () => this._resetKnotConstraints(curve, idx));
      if (curve.vertices.length > 2) {
        addOpt('📏 Straighten Line', () => {
          this._pushHistory('Straighten');
          curve.vertices = [curve.vertices[0], curve.vertices[curve.vertices.length - 1]];
          curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
          this.activeKnotIdx = 0;
          this._renderAll();
        });
        addOpt('🗑️ Delete Knot', () => {
          this._pushHistory('Delete Knot');
          curve.vertices.splice(idx, 1);
          curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
          this.activeKnotIdx = Math.max(0, Math.min(idx, curve.vertices.length - 1));
          this._renderAll();
        });
      }

      document.body.appendChild(menu);
      const close = (ev) => {
        if (!menu.contains(ev.target)) {
          menu.remove();
          document.removeEventListener('mousedown', close);
        }
      };
      setTimeout(() => document.addEventListener('mousedown', close), 40);
    }

  _handleTextLabelMouseDown(ann, e) {
      this.selectedAnnId = ann.id;
      this.selectedId = null;

      const isCurve = ann.type === 'curve';
      const isEnd = isCurve && ann.textEnd === 'end';
      const origVerts = isCurve ? ann.vertices.map(v => [v.point[0], v.point[1]]) : null;
      const ox = isCurve ? 0 : ann.x;
      const oy = isCurve ? 0 : ann.y;
      const sx = e.clientX, sy = e.clientY;
      const moveEndOnly = isCurve && Boolean(e.altKey || e.metaKey);

      const snap = {
        label: 'Move Text',
        selectedId: this.selectedId,
        selectedAnnId: this.selectedAnnId,
        activeKnotIdx: this.activeKnotIdx,
        zOrder: this.zOrder.map(z => ({ ...z })),
        plates: this.plates.map(p => this._clonePlateForSnapshot(p)),
        annotations: (this.annotations || []).map(a => this._cloneAnnotation(a))
      };

      let moved = false;
      const onMove = (ev) => {
        const dx = (ev.clientX - sx) / this.zoom;
        const dy = (ev.clientY - sy) / this.zoom;
        if (!moved && Math.hypot(dx, dy) <= 4) return;
        moved = true;

        if (isCurve) {
          if (moveEndOnly) {
            const kIdx = isEnd ? ann.vertices.length - 1 : 0;
            ann.vertices[kIdx].point[0] = Math.round(origVerts[kIdx][0] + dx);
            ann.vertices[kIdx].point[1] = Math.round(origVerts[kIdx][1] + dy);
          } else {
            ann.vertices.forEach((v, i) => {
              v.point[0] = Math.round(origVerts[i][0] + dx);
              v.point[1] = Math.round(origVerts[i][1] + dy);
            });
          }
          ann.beziers = StudioGeometry.verticesToBeziers(ann.vertices);
        } else {
          ann.x = Math.round(ox + dx);
          ann.y = Math.round(oy + dy);
        }
        this._renderAll();
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved) {
          this.history.push(snap);
          if (this.history.length > this._maxHistory) this.history.shift();
          if (this.undoBtn) this.undoBtn.disabled = false;
        } else {
          const anchorPt = isCurve ? this._getCurveTextAnchorInfo(ann).anchorPt : [ann.x, ann.y];
          this._openInlineTextEditor(ann, anchorPt, null);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }

  _openInlineTextEditor(ann, anchorPt, forcedEdge = null) {
      if (this._commitActiveTextEditor) this._commitActiveTextEditor();
      const p = this.prefs;

      const getCurFontS = () => ann?.fontSize || this.prefs.fontSize || 20;
      const getCurFontF = () => ann?.fontFamily || this.prefs.fontFamily;
      const getCurCol = () => ann?.color || this.prefs.currentColor || 'rgb(0, 230, 118)';
      let curEdge = (ann?.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge))
        ? ann.connectEdge
        : (forcedEdge || 'auto');
      let curBoxStyle = ann?.boxStyle || p.boxStyle || 'bracket';

      const syncEditorVisualsAndPos = (editor) => {
        const fS = getCurFontS();
        const fF = getCurFontF();
        const c = getCurCol();
        editor.style.fontSize = `${fS}px`;
        editor.style.fontFamily = fF;
        editor.style.color = c;
        editor.style.lineHeight = `${Math.round(fS * 1.25)}px`;

        if (!ann || ann.type !== 'curve' || !ann.beziers?.length) {
          editor.style.left = `${anchorPt[0]}px`;
          editor.style.top = `${anchorPt[1]}px`;
          return;
        }
        const { exitVec } = this._getCurveTextAnchorInfo(ann);
        const val = (editor.innerText || '').trim() || 'Note…';
        const b = this._measureTextBounds(val, fS, fF);
        const edgeArg = curEdge === 'auto' ? null : curEdge;
        const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, b.maxW + 16, b.totalH + 8, edgeArg);
        editor.style.left = `${pl.posX}px`;
        editor.style.top = `${pl.posY}px`;
      };

      if (ann) {
        ann._isEditingText = true;
        this._renderAll();
      }

      const editor = makeElement('div', {
        className: 'qms-inline-editor',
        contentEditable: 'true',
        style: {
          left: `${anchorPt[0]}px`,
          top: `${anchorPt[1]}px`
        }
      });
      editor.textContent = ann?.text || '';
      syncEditorVisualsAndPos(editor);
      this.zoomScaffold.appendChild(editor);

      this._syncActiveInlineEditor = () => {
        if (ann) {
          curBoxStyle = ann.boxStyle || this.prefs.boxStyle || curBoxStyle;
          if (ann.type === 'curve') {
            curEdge = (ann.manualEdge && ann.connectEdge) ? ann.connectEdge : 'auto';
          }
        }
        syncEditorVisualsAndPos(editor);
      };

      let done = false;
      const commit = () => {
        if (done) return;
        done = true;
        this._commitActiveTextEditor = null;
        this._syncActiveInlineEditor = null;
        window.removeEventListener('mousedown', onOut);
        const val = (editor.innerText || '').trim();
        editor.remove();

        if (ann) {
          if (val !== (ann.text || '')) this._pushHistory('Edit Text');
          ann._isEditingText = false;
          ann.text = val;
          ann.fontSize = getCurFontS();
          ann.fontFamily = getCurFontF();
          ann.boxStyle = curBoxStyle;
          if (ann.type === 'curve') {
            ann.manualEdge = curEdge !== 'auto';
            ann.connectEdge = curEdge === 'auto' ? null : curEdge;
          }
          this._renderAll();
        } else if (val) {
          this._pushHistory('Add Text');
          const badge = {
            id: 'text_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            type: 'text_badge',
            x: Math.round(anchorPt[0]),
            y: Math.round(anchorPt[1]),
            text: val,
            fontSize: getCurFontS(),
            fontFamily: getCurFontF(),
            boxStyle: curBoxStyle,
            lineStyle: p.lineStyle || 'classic',
            color: getCurCol()
          };
          this.annotations.push(badge);
          this.zOrder.push({ kind: 'ann', id: badge.id });
          this.selectedAnnId = badge.id;
          this.selectedId = null;
          if (this.activeTool === 'text') this._setTool('select');
          else this._renderAll();
        } else {
          this._renderAll();
        }
      };

      this._commitActiveTextEditor = commit;
      const onOut = (ev) => {
        if (ev.target === editor || editor.contains(ev.target)) return;
        if (ev.target.closest?.('.qms-draw-bar, .smart-picker-surface')) return;
        commit();
      };

      editor.addEventListener('input', () => syncEditorVisualsAndPos(editor));
      editor.addEventListener('keydown', (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) {
          ev.preventDefault();
          ev.stopPropagation();
          this._stepFontSize(ev.key === 'ArrowUp' ? 2 : -2);
          return;
        }
        if (ev.key === 'Tab') {
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.shiftKey) {
            const styles = ['bracket', 'box', 'pill', 'none'];
            curBoxStyle = styles[(styles.indexOf(curBoxStyle) + 1) % styles.length];
            if (ann) ann.boxStyle = curBoxStyle;
            this.prefs.boxStyle = curBoxStyle;
            this._saveStudioPrefs();
            this._renderContextualDrawBar();
            this.showToast(`Frame: ${curBoxStyle.toUpperCase()}`);
          } else if (ann?.type === 'curve') {
            const edges = ['auto', 'left', 'right', 'bottom', 'top'];
            curEdge = edges[(edges.indexOf(curEdge) + 1) % edges.length];
            ann.manualEdge = curEdge !== 'auto';
            ann.connectEdge = curEdge === 'auto' ? null : curEdge;
            syncEditorVisualsAndPos(editor);
            this._renderContextualDrawBar();
            this.showToast(`Dock: ${curEdge.toUpperCase()}`);
          }
          return;
        }
        if ((ev.key === 'Enter' && !ev.shiftKey) || ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          commit();
        }
      });

      setTimeout(() => {
        editor.focus();
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const sel = window.getSelection();
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        window.addEventListener('mousedown', onOut);
      }, 10);
    }
  _deleteSelectedAnnotation() {
      const ann = this._getSelectedAnnotation();
      if (!ann) return false;
      this._pushHistory('Delete Annotation');
      this.annotations = this.annotations.filter(a => a.id !== ann.id);
      this.zOrder = this.zOrder.filter(z => z.id !== ann.id);
      this.selectedAnnId = null;
      this._renderAll();
      this.showToast('🗑️ Deleted annotation');
      return true;
    }

  _toggleCurveLoop(curve) {
      if (!curve || curve.type !== 'curve') return;
      this._pushHistory('Toggle Loop');
      curve.isClosed = !curve.isClosed;
      curve.arrowEnd = curve.isClosed ? 'none' : (this.prefs.arrowMode || 'end');
      curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
      this._renderAll();
      this.showToast(curve.isClosed ? '● Closed loop ring' : '○ Open curve');
    }

  _flipCurveTerminals(curve) {
      if (!curve || curve.type !== 'curve') return;
      this._pushHistory('Flip Ends');
      let cur = curve.arrowEnd || 'none';
      if (cur === 'tip') cur = 'start';
      if (cur === 'tail') cur = 'end';

      if (cur === 'start' || cur === 'end') {
        curve.arrowEnd = cur === 'end' ? 'start' : 'end';
        curve.textEnd = curve.arrowEnd === 'start' ? 'end' : 'start';
      } else {
        curve.textEnd = curve.textEnd === 'end' ? 'start' : 'end';
      }
      this._renderAll();
      this.showToast('⇄ Flipped arrow & text ends');
    }

  _toggleActiveKnotCusp(curve) {
      if (!curve?.vertices) return;
      const idx = this.activeKnotIdx;
      if (idx <= 0 || idx >= curve.vertices.length - 1) return;
      this._pushHistory('Toggle Cusp');
      const makeCusp = !curve.vertices[idx].isCusp;
      StudioGeometry.setVertexCuspState(curve.vertices, idx, makeCusp);
      curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
      this._renderAll();
      this.showToast(makeCusp ? '◆ Sharp Cusp Corner' : '● Smooth Tangent Knot');
    }

  _resetKnotConstraints(curve, idx) {
      const v = curve?.vertices?.[idx];
      if (!v) return;
      this._pushHistory('Reset Knot');
      v.tangentAngleOffset = 0;
      v.cuspInAngleOffset = 0;
      v.cuspOutAngleOffset = 0;
      v.curvature = 1.0;
      v.balance = 1.0;
      v.isCusp = false;
      v.isExplicitTangent = false;
      curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices);
      this._renderAll();
      this.showToast('↺ Knot reset to smooth baseline');
    }

  _stepCurveWidth(delta) {
      const nextW = Math.max(1.0, Math.min(20.0, Math.round(((this.prefs.strokeWidth || 3.2) + delta) * 10) / 10));
      this.prefs.strokeWidth = nextW;
      this._saveStudioPrefs();
      const sel = this._getSelectedAnnotation();
      if (sel && sel.type === 'curve') {
        this._pushHistory('Stroke Width');
        sel.strokeWidth = nextW;
      }
      this._renderAll();
      this.showToast(`Width: ${nextW}px`);
    }

  _stepFontSize(delta) {
      const sel = this._getSelectedAnnotation();
      const cur = sel?.fontSize || this.prefs.fontSize || 20;
      this._setFontSize(cur + delta);
    }
  _clonePlate(plate) {
      if (!plate) return null;
      this._pushHistory('Clone Image');
      this._closePopover();

      let clonedMask = null;
      if (plate.garbageMask?.canvas) {
        const mc = document.createElement('canvas');
        mc.width = plate.garbageMask.w;
        mc.height = plate.garbageMask.h;
        mc.getContext('2d').drawImage(plate.garbageMask.canvas, 0, 0);
        clonedMask = { ...plate.garbageMask, canvas: mc };
      }

      const clone = {
        ...plate,
        id: 'plate_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        x: plate.x + 28,
        y: plate.y + 28,
        garbageMask: clonedMask,
        hueInfo: plate.hueInfo ? { ...plate.hueInfo } : null,
        mattingInfo: plate.mattingInfo ? { ...plate.mattingInfo } : null,
        _liveMediaEl: null,
        _liveMaskEl: null
      };

      this.plates.push(clone);
      this.zOrder.push({ kind: 'plate', id: clone.id });
      this.selectedId = clone.id;
      this.selectedAnnId = null;
      this._renderAll();
      this.showToast('⧉ Cloned image plate');
      return clone;
    }

  _startPlateCrop(plate) {
      if (!plate || !plate.img || !this.zoomScaffold) return;
      this._closePopover();
      if (this._activePlateCropCleanup) this._activePlateCropCleanup();

      const inv = 1 / (this.zoom || 1.0);
      const overlay = makeElement('div', {
        className: 'qms-crop-overlay',
        style: {
          position: 'absolute',
          left: `${plate.x}px`,
          top: `${plate.y}px`,
          width: `${plate.width}px`,
          height: `${plate.height}px`,
          border: `${2 * inv}px dashed #00f2fe`,
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
          zIndex: '9500',
          cursor: 'crosshair',
          boxSizing: 'border-box'
        }
      });

      const banner = makeElement('div', {
        style: {
          position: 'absolute',
          top: `${-30 * inv}px`,
          left: '0',
          background: 'rgba(11, 17, 32, 0.96)',
          border: '1px solid #00f2fe',
          borderRadius: '12px',
          padding: '3px 10px',
          color: '#00f2fe',
          fontSize: '11px',
          fontWeight: '700',
          whiteSpace: 'nowrap',
          transformOrigin: '0 100%',
          transform: `scale(${inv.toFixed(3)})`
        }
      }, '✂️ Drag inside image to crop • Esc to cancel');
      overlay.appendChild(banner);

      let sx = 0, sy = 0, drawing = false, box = null;
      const toLocal = (ev) => {
        const rect = overlay.getBoundingClientRect();
        return [
          Math.max(0, Math.min(plate.width, (ev.clientX - rect.left) / this.zoom)),
          Math.max(0, Math.min(plate.height, (ev.clientY - rect.top) / this.zoom))
        ];
      };

      const cleanup = () => {
        overlay.remove();
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        this._activePlateCropCleanup = null;
      };
      this._activePlateCropCleanup = cleanup;

      overlay.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        [sx, sy] = toLocal(e);
        drawing = true;
        box = makeElement('div', {
          style: {
            position: 'absolute',
            left: `${sx}px`,
            top: `${sy}px`,
            width: '0',
            height: '0',
            border: `${2 * inv}px solid #00e676`,
            background: 'rgba(0, 230, 118, 0.2)',
            pointerEvents: 'none'
          }
        });
        overlay.appendChild(box);
      });

      const onMove = (ev) => {
        if (!drawing || !box) return;
        const [cx, cy] = toLocal(ev);
        box.style.left = `${Math.min(sx, cx)}px`;
        box.style.top = `${Math.min(sy, cy)}px`;
        box.style.width = `${Math.abs(cx - sx)}px`;
        box.style.height = `${Math.abs(cy - sy)}px`;
      };

      const onUp = (ev) => {
        if (!drawing) return;
        drawing = false;
        const [ex, ey] = toLocal(ev);
        const cw = Math.abs(ex - sx);
        const ch = Math.abs(ey - sy);
        const cx = Math.min(sx, ex);
        const cy = Math.min(sy, ey);
        cleanup();

        if (cw < 12 || ch < 12) return;

        const natW = plate.img.naturalWidth || plate.img.width || plate.width;
        const natH = plate.img.naturalHeight || plate.img.height || plate.height;
        const rx = natW / plate.width;
        const ry = natH / plate.height;
        const srcX = Math.round(cx * rx);
        const srcY = Math.round(cy * ry);
        const outW = Math.max(1, Math.round(cw * rx));
        const outH = Math.max(1, Math.round(ch * ry));

        const cropCanvas = (src) => {
          const sw = src.naturalWidth || src.width;
          const sh = src.naturalHeight || src.height;
          const c = document.createElement('canvas');
          c.width = outW;
          c.height = outH;
          c.getContext('2d').drawImage(src, Math.round(cx * (sw / plate.width)), Math.round(cy * (sh / plate.height)), Math.max(1, Math.round(cw * (sw / plate.width))), Math.max(1, Math.round(ch * (sh / plate.height))), 0, 0, outW, outH);
          return c;
        };

        this._pushHistory('Crop Image');
        const croppedImg = cropCanvas(plate.img);
        const croppedOrig = cropCanvas(plate.originalImg || plate.img);

        if (plate.garbageMask?.canvas) {
          plate.garbageMask = {
            ...plate.garbageMask,
            canvas: cropCanvas(plate.garbageMask.canvas),
            w: outW,
            h: outH
          };
        }

        plate.img = croppedImg;
        plate.originalImg = croppedOrig;
        plate._hueBaseImg = null;
        plate._hueBaseData = null;
        plate._lastHueOutputCanvas = null;
        plate._brushOrigCanvas = null;
        plate.x = Math.round(plate.x + cx);
        plate.y = Math.round(plate.y + cy);
        plate.width = Math.round(cw);
        plate.height = Math.round(ch);
        plate.aspect = plate.width / Math.max(1, plate.height);

        this._renderAll();
        this.showToast(`✂️ Cropped image (${outW}×${outH}px)`);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      this.zoomScaffold.appendChild(overlay);
    }

  _stampCurveToTarget(curve, target = 'mask') {
      if (!curve?.beziers?.length || this.plates.length === 0) return;

      const verts = curve.vertices || [];
      let cx = 0, cy = 0;
      verts.forEach(v => { cx += v.point[0]; cy += v.point[1]; });
      const center = verts.length > 0 ? [cx / verts.length, cy / verts.length] : curve.beziers[0][0];

      const plate = this._hitTestPlate(center) || this.getSelectedPlate() || this.plates[0];
      if (!plate) return;

      const fill = Boolean(curve.isClosed || this.prefs.drawClosedFill);
      const prevW = this.prefs.drawWidth;
      if (!fill) this.prefs.drawWidth = Math.max(4, Math.round((curve.strokeWidth || 3.2) * 3));

      if (target === 'mask') {
        this._applyBezierToGarbageMask(plate, curve.beziers, fill);
      } else {
        this._applyBezierToPlateAlpha(plate, curve.beziers, fill);
      }
      this.prefs.drawWidth = prevW;
    }

  importSpotDiffDataset(dataset) {
      if (!dataset || !dataset.sourceImage) return;
      const { sourceImage, activeCrop, diffCircles } = dataset;

      const crop = activeCrop || {
        x: 0,
        y: 0,
        width: sourceImage.naturalWidth || sourceImage.width,
        height: sourceImage.naturalHeight || sourceImage.height
      };

      const cropped = document.createElement('canvas');
      cropped.width = Math.max(1, Math.round(crop.width));
      cropped.height = Math.max(1, Math.round(crop.height));
      cropped.getContext('2d').drawImage(sourceImage, crop.x, crop.y, crop.width, crop.height, 0, 0, cropped.width, cropped.height);

      const plate = this.addImagePlate(cropped);
      if (!plate) return;

      const scale = plate.width / Math.max(1, crop.width);
      const list = Array.isArray(diffCircles) ? diffCircles : [];

      list.forEach((diff, idx) => {
        const cx = plate.x + diff.cropX * scale;
        const cy = plate.y + diff.cropY * scale;
        const r = Math.max(10, (diff.radius || 18) * scale);
        const k = 0.5522847498 * r;

        const beziers = [
          [[cx, cy - r], [cx + k, cy - r], [cx + r, cy - k], [cx + r, cy]],
          [[cx + r, cy], [cx + r, cy + k], [cx + k, cy + r], [cx, cy + r]],
          [[cx, cy + r], [cx - k, cy + r], [cx - r, cy + k], [cx - r, cy]],
          [[cx - r, cy], [cx - r, cy - k], [cx - k, cy - r], [cx, cy - r]]
        ];
        const vertices = StudioGeometry.beziersToVertices(beziers, []);
        const rec = {
          id: 'diff_ring_' + Date.now() + '_' + idx,
          type: 'curve',
          beziers,
          vertices,
          color: diff.color || 'rgb(0, 230, 118)',
          strokeWidth: this.prefs.strokeWidth || 3.2,
          lineStyle: this.prefs.lineStyle || 'classic',
          arrowEnd: 'none',
          arrowStyle: 'concave',
          textEnd: 'start',
          isClosed: true,
          text: `#${idx + 1}`,
          boxStyle: 'none',
          fontFamily: this.prefs.fontFamily,
          fontSize: Math.max(14, Math.min(20, this.prefs.fontSize || 18)),
          connectEdge: 'right',
          manualEdge: true
        };
        this.annotations.push(rec);
        this.zOrder.push({ kind: 'ann', id: rec.id });
      });

      this._setTool('select');
      this._renderAll();
      this.showToast(`🧩 Imported Spot-Diff (${list.length} highlight ring${list.length === 1 ? '' : 's'})`);
    }

  _setFontSize(nextSize) {
      const nextS = Math.max(11, Math.min(72, Math.round(nextSize)));
      this.prefs.fontSize = nextS;
      this._saveStudioPrefs();
      const sel = this._getSelectedAnnotation();
      if (sel && (sel.type === 'curve' || sel.type === 'text_badge')) {
        if (!sel._isEditingText) this._pushHistory('Font Size');
        sel.fontSize = nextS;
      }
      if (this._syncActiveInlineEditor) {
        this._syncActiveInlineEditor();
        this._renderContextualDrawBar();
      } else {
        this._renderAll();
      }
      this.showToast(`Text: ${nextS}px`);
    }

  async _openMattingStudio(targetPlate = null) {
      const plate = targetPlate || this.getSelectedPlate() || this.plates[0] || null;
      if (typeof QuoraMattingStudio === 'undefined' && typeof LunoLoader !== 'undefined' && typeof LunoLoader.lazyLoad === 'function') {
        this.showToast('✨ Loading AlphaChannelMagic Studio...');
        await LunoLoader.lazyLoad([
          '../AlphaChannelMagic/js/SimplifiedHSV.js',
          '../AlphaChannelMagic/js/Interpolator.js',
          '../AlphaChannelMagic/js/ColorToAlphaProcessor.js',
          '../AlphaChannelMagic/js/QuoraMattingStudio.js'
        ]);
      }
      if (typeof QuoraMattingStudio !== 'undefined') {
        const studioBridge = {
          addNewImagePlate: (img, x, y) => this.addImagePlate(img, x, y),
          renderStage: () => {
            if (plate) plate.hasAlpha = true;
            this._renderAll();
          },
          showKnotToast: (msg) => this.showToast(msg)
        };
        QuoraMattingStudio.open({
          initialImage: plate?.img || null,
          targetPlate: plate,
          sourceComponent: studioBridge
        });
      } else {
        this.showToast('⚠️ Could not load AlphaChannelMagic');
      }
    }

  _isPlateOpaqueAt(plate, pt) {
      if (!plate || !plate.img) return false;
      if (pt[0] < plate.x || pt[0] > plate.x + plate.width || pt[1] < plate.y || pt[1] > plate.height) {
        return false;
      }
      if (plate.backdropFill && !plate._lastHueOutputCanvas) return true;

      const img = plate.img;
      const natW = img.naturalWidth || img.width || plate.width;
      const natH = img.naturalHeight || img.height || plate.height;
      if (!natW || !natH) return true;

      if (!plate._alphaCache || plate._alphaCache.srcRef !== img) {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const cw = Math.max(1, Math.round(natW * scale));
        const ch = Math.max(1, Math.round(natH * scale));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        try {
          ctx.drawImage(img, 0, 0, cw, ch);
          const data = ctx.getImageData(0, 0, cw, ch).data;
          plate._alphaCache = { srcRef: img, w: cw, h: ch, data };
        } catch (e) {
          plate._alphaCache = { srcRef: img, w: 0, h: 0, data: null };
        }
      }

      const cache = plate._alphaCache;
      if (!cache?.data || !cache.w || !cache.h) return true;

      const u = (pt[0] - plate.x) / Math.max(1, plate.width);
      const v = (pt[1] - plate.y) / Math.max(1, plate.height);
      const cx = Math.max(0, Math.min(cache.w - 1, Math.floor(u * cache.w)));
      const cy = Math.max(0, Math.min(cache.h - 1, Math.floor(v * cache.h)));

      let maxAlpha = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= cache.h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = cx + dx;
          if (xx < 0 || xx >= cache.w) continue;
          const a = cache.data[(yy * cache.w + xx) * 4 + 3];
          if (a > maxAlpha) maxAlpha = a;
        }
      }
      return maxAlpha >= 24;
    }

  _findHitsAtPoint(pt) {
      this._syncZOrder();
      const plateById = new Map(this.plates.map(p => [p.id, p]));
      const annById = new Map((this.annotations || []).map(a => [a.id, a]));
      const tol = 16 / (this.zoom || 1.0);
      const p = this.prefs || {};
      const hits = [];

      for (let i = this.zOrder.length - 1; i >= 0; i--) {
        const entry = this.zOrder[i];
        if (entry.kind === 'ann') {
          const ann = annById.get(entry.id);
          if (!ann || ann._hidden) continue;

          if (ann.type === 'text_badge') {
            const fontS = ann.fontSize || p.fontSize || 20;
            const fontF = ann.fontFamily || p.fontFamily;
            const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
            const padX = boxStyle !== 'none' ? 8 : 4;
            const padY = boxStyle !== 'none' ? 4 : 2;
            const b = this._measureTextBounds(ann.text || '', fontS, fontF);
            const w = b.maxW + padX * 2;
            const h = b.totalH + padY * 2;
            if (pt[0] >= ann.x - 6 && pt[0] <= ann.x + w + 6 && pt[1] >= ann.y - 6 && pt[1] <= ann.y + h + 6) {
              hits.push({ kind: 'ann', part: 'text', id: ann.id, item: ann, opaque: true, zIdx: i });
            }
            continue;
          }

          if (ann.type === 'curve' && ann.beziers?.length) {
            let hitText = false;
            if (ann.text && ann.text.trim()) {
              const { anchorPt, exitVec } = this._getCurveTextAnchorInfo(ann);
              const fontS = ann.fontSize || p.fontSize || 20;
              const fontF = ann.fontFamily || p.fontFamily;
              const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
              const padX = boxStyle !== 'none' ? 8 : 4;
              const padY = boxStyle !== 'none' ? 4 : 2;
              const b = this._measureTextBounds(ann.text, fontS, fontF);
              const manualEdge = (ann.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : null;
              const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, b.maxW + padX * 2, b.totalH + padY * 2, manualEdge, 15);
              if (pt[0] >= pl.posX - 6 && pt[0] <= pl.posX + pl.boxW + 6 && pt[1] >= pl.posY - 6 && pt[1] <= pl.posY + pl.boxH + 6) {
                hitText = true;
                hits.push({ kind: 'ann', part: 'text', id: ann.id, item: ann, opaque: true, zIdx: i });
              }
            }
            if (!hitText) {
              const cHit = StudioGeometry.findNearestCurveHit([ann], pt, tol);
              if (cHit) {
                hits.push({ kind: 'ann', part: 'curve', id: ann.id, item: ann, opaque: true, segIdx: cHit.segIdx, t: cHit.t, zIdx: i });
              }
            }
          }
        } else if (entry.kind === 'plate') {
          const plate = plateById.get(entry.id);
          if (!plate || plate._hidden) continue;
          if (pt[0] >= plate.x && pt[0] <= plate.x + plate.width && pt[1] >= plate.y && pt[1] <= plate.y + plate.height) {
            const opaque = this._isPlateOpaqueAt(plate, pt);
            hits.push({ kind: 'plate', part: 'plate', id: plate.id, item: plate, opaque, zIdx: i });
          }
        }
      }

      return hits;
    }

  _handleSelectPointerDown(e, pt) {
      if (this._pickMode && this._pickPlateId) {
        const pickPlate = this.plates.find(p => p.id === this._pickPlateId);
        if (pickPlate && pt[0] >= pickPlate.x && pt[0] <= pickPlate.x + pickPlate.width && pt[1] >= pickPlate.y && pt[1] <= pickPlate.y + pickPlate.height) {
          if (this._pickMode === 'hue') this._handleHuePickClick(pickPlate, e);
          else if (this._pickMode === 'mask') this._handleMaskPickClick(pickPlate, e);
          return true;
        }
      }

      if (this._brushPlateId) {
        const brushPlate = this.plates.find(p => p.id === this._brushPlateId);
        if (brushPlate && pt[0] >= brushPlate.x && pt[0] <= brushPlate.x + brushPlate.width && pt[1] >= brushPlate.y && pt[1] <= brushPlate.y + brushPlate.height) {
          this._startBrushStroke(brushPlate, e);
          return true;
        }
      }

      const hits = this._findHitsAtPoint(pt);
      const realHits = hits.filter(h => h.kind === 'ann' || h.opaque);
      const pool = realHits.length > 0 ? realHits : hits;

      let chosen = null;
      if (e.shiftKey && hits.length > 1) {
        const curId = this.selectedAnnId || this.selectedId;
        const curIdx = hits.findIndex(h => h.id === curId);
        chosen = hits[(curIdx + 1) % hits.length];
        const lbl = chosen.kind === 'plate'
          ? `🖼️ Image (${chosen.item.width}×${chosen.item.height})`
          : (chosen.item.type === 'text_badge' ? `💬 "${(chosen.item.text || '').slice(0, 14)}"` : '➔ Curve');
        this.showToast(`🎯 Picked layer ${chosen.zIdx + 1}/${this.zOrder.length}: ${lbl}`);
      } else if (realHits.length > 0) {
        chosen = realHits[0];
      } else if (hits.length > 0 && hits[0].kind === 'plate' && hits[0].id === this.selectedId) {
        chosen = hits[0];
      }

      if (!chosen) {
        if (this.selectedId || this.selectedAnnId) {
          this.selectedId = null;
          this.selectedAnnId = null;
          this._renderAll();
        }
        return false;
      }

      if (chosen.kind === 'plate') {
        if (this._pickPlateId !== chosen.id && this._huePickPlateId !== chosen.id) {
          this._closePopover();
        }
        if (this.selectedId !== chosen.id || this.selectedAnnId) {
          this.selectedId = chosen.id;
          this.selectedAnnId = null;
          this._renderAll();
        }
        this._startMovePlate(chosen.item, e);
        return true;
      }

      this._closePopover();
      if (chosen.part === 'text') {
        this._handleTextLabelMouseDown(chosen.item, e);
      } else {
        this._handleCurveBodyMouseDown(chosen.item, e);
      }
      return true;
    }

  _openPointContextMenu(pt, e) {
      document.getElementById('qms-knot-menu')?.remove();
      const hits = this._findHitsAtPoint(pt);
      const curSelId = this.selectedAnnId || this.selectedId;
      const curSelEntry = curSelId ? this.zOrder.find(z => z.id === curSelId) : null;

      if (hits.length === 0 && !curSelEntry) return;

      const menu = makeElement('div', {
        id: 'qms-knot-menu',
        className: 'qms-knot-menu',
        style: {
          top: `${Math.min(window.innerHeight - 260, e.clientY + 4)}px`,
          left: `${Math.min(window.innerWidth - 230, e.clientX + 4)}px`,
          minWidth: '215px'
        },
        onmousedown: (ev) => ev.stopPropagation()
      });

      if (hits.length > 0) {
        menu.appendChild(makeElement('div', {
          style: { fontSize: '10px', color: '#00f2fe', fontWeight: '800', padding: '4px 8px', textTransform: 'uppercase', letterSpacing: '0.05em' }
        }, hits.length > 1 ? `Pick Under Cursor (${hits.length} layers)` : 'Target Under Cursor'));

        hits.forEach((h) => {
          const isSel = h.id === curSelId;
          const name = h.kind === 'plate'
            ? `🖼️ Image (${h.item.width}×${h.item.height})${h.opaque ? '' : ' [clear]'}`
            : (h.item.type === 'text_badge' ? `💬 "${(h.item.text || '').slice(0, 16)}"` : (h.item.isClosed ? '○ Highlight Ring' : '➔ Curve'));
          menu.appendChild(makeElement('button', {
            className: `qms-btn ${isSel ? 'active' : ''}`,
            style: { border: 'none', justifyContent: 'space-between', width: '100%' },
            onclick: () => {
              menu.remove();
              if (h.kind === 'plate') {
                this.selectedId = h.id;
                this.selectedAnnId = null;
              } else {
                this.selectedAnnId = h.id;
                this.selectedId = null;
              }
              this._renderAll();
            }
          }, [
            makeElement('span', {}, name),
            makeElement('span', { style: { fontSize: '9.5px', color: '#94a3b8' } }, `L${h.zIdx + 1}`)
          ]));
        });
      }

      const targetEntry = curSelEntry || (hits[0] ? { kind: hits[0].kind, id: hits[0].id } : null);
      if (targetEntry) {
        const zIdx = this.zOrder.findIndex(z => z.id === targetEntry.id);
        const itemRef = targetEntry.kind === 'plate'
          ? this.plates.find(p => p.id === targetEntry.id)
          : this.annotations.find(a => a.id === targetEntry.id);

        menu.appendChild(makeElement('div', {
          style: { borderTop: '1px solid rgba(255,255,255,0.1)', margin: '4px 0' }
        }));

        const addAct = (lbl, disabled, fn) => {
          menu.appendChild(makeElement('button', {
            className: 'qms-btn',
            disabled,
            style: { border: 'none', justifyContent: 'flex-start', width: '100%' },
            onclick: () => { menu.remove(); fn(); }
          }, lbl));
        };

        addAct('⤒ Bring to Front', zIdx >= this.zOrder.length - 1, () => this._moveElementZ(targetEntry.kind, targetEntry.id, 'front'));
        addAct('▲ Move Forward', zIdx >= this.zOrder.length - 1, () => this._moveElementZ(targetEntry.kind, targetEntry.id, 1));
        addAct('▼ Move Backward', zIdx <= 0, () => this._moveElementZ(targetEntry.kind, targetEntry.id, -1));
        addAct('⤓ Send to Back', zIdx <= 0, () => this._moveElementZ(targetEntry.kind, targetEntry.id, 'back'));

        if (itemRef) {
          addAct(itemRef._hidden ? '👁️ Show Layer' : '🙈 Hide Layer', false, () => {
            itemRef._hidden = !itemRef._hidden;
            this._renderAll();
          });
        }

        addAct('🗑️ Delete', false, () => {
          if (targetEntry.kind === 'plate') {
            this.selectedId = targetEntry.id;
            this._deleteSelectedPlate();
          } else {
            this.selectedAnnId = targetEntry.id;
            this._deleteSelectedAnnotation();
          }
        });
      }

      document.body.appendChild(menu);
      const close = (ev) => {
        if (!menu.contains(ev.target)) {
          menu.remove();
          document.removeEventListener('mousedown', close);
        }
      };
      setTimeout(() => document.addEventListener('mousedown', close), 40);
    }

  _refreshLayersPanel() {
      if (!this._layersPanelEl || !this._layersPanelEl.isConnected) return;
      const listEl = this._layersPanelEl.querySelector('.qms-layers-list');
      if (!listEl) return;

      this._syncZOrder();
      listEl.innerHTML = '';

      if (this.zOrder.length === 0) {
        listEl.appendChild(makeElement('div', {
          style: { padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '11.5px', fontStyle: 'italic' }
        }, 'Canvas is empty. Add an image or draw a curve.'));
        return;
      }

      const plateById = new Map(this.plates.map(p => [p.id, p]));
      const annById = new Map((this.annotations || []).map(a => [a.id, a]));

      for (let i = this.zOrder.length - 1; i >= 0; i--) {
        const entry = this.zOrder[i];
        const item = entry.kind === 'plate' ? plateById.get(entry.id) : annById.get(entry.id);
        if (!item) continue;

        let label = '';
        let isSel = false;
        let dotColor = '#00f2fe';

        if (entry.kind === 'plate') {
          label = `🖼️ Image (${item.width}×${item.height})${item.garbageMask ? ' 🎭' : ''}`;
          isSel = this.selectedId === item.id;
          dotColor = '#38bdf8';
        } else {
          isSel = this.selectedAnnId === item.id;
          dotColor = item.color || '#00e676';
          if (item.type === 'curve') {
            const preview = item.text?.trim() ? ` "${item.text.trim().slice(0, 14)}"` : '';
            label = `${item.isClosed ? '○ Ring' : '➔ Curve'}${preview}`;
          } else if (item.type === 'text_badge') {
            label = `💬 "${(item.text || '').slice(0, 16)}"`;
          } else {
            label = item.type;
          }
        }

        const atTop = i >= this.zOrder.length - 1;
        const atBot = i <= 0;

        const row = makeElement('div', {
          style: {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px',
            padding: '5px 7px', borderRadius: '8px', cursor: 'pointer',
            opacity: item._hidden ? '0.48' : '1',
            background: isSel ? 'rgba(0, 242, 254, 0.16)' : 'rgba(255, 255, 255, 0.03)',
            border: `1px solid ${isSel ? '#00f2fe' : 'rgba(255, 255, 255, 0.08)'}`
          },
          onclick: () => {
            if (entry.kind === 'plate') {
              this.selectedId = entry.id;
              this.selectedAnnId = null;
            } else {
              this.selectedAnnId = entry.id;
              this.selectedId = null;
            }
            this._renderAll();
          }
        }, [
          makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: '0', flex: '1' } }, [
            makeElement('span', { style: { fontSize: '9.5px', fontFamily: 'monospace', color: '#64748b', minWidth: '18px' } }, `#${i + 1}`),
            makeElement('span', { style: { width: '8px', height: '8px', borderRadius: '50%', background: dotColor, flexShrink: '0' } }),
            makeElement('span', { style: { fontSize: '11px', color: isSel ? '#ffffff' : '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label)
          ]),
          makeElement('div', { style: { display: 'inline-flex', gap: '2px', flexShrink: '0' } }, [
            makeElement('button', {
              className: 'qms-btn',
              style: { padding: '2px 5px', fontSize: '10px' },
              title: item._hidden ? 'Show layer' : 'Hide layer',
              onclick: (e) => { e.stopPropagation(); item._hidden = !item._hidden; this._renderAll(); }
            }, item._hidden ? '🙈' : '👁️'),
            makeElement('button', {
              className: 'qms-btn', disabled: atTop, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'To Front',
              onclick: (e) => { e.stopPropagation(); this._moveElementZ(entry.kind, entry.id, 'front'); }
            }, '⤒'),
            makeElement('button', {
              className: 'qms-btn', disabled: atTop, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'Move Up',
              onclick: (e) => { e.stopPropagation(); this._moveElementZ(entry.kind, entry.id, 1); }
            }, '▲'),
            makeElement('button', {
              className: 'qms-btn', disabled: atBot, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'Move Down',
              onclick: (e) => { e.stopPropagation(); this._moveElementZ(entry.kind, entry.id, -1); }
            }, '▼'),
            makeElement('button', {
              className: 'qms-btn', disabled: atBot, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'To Back',
              onclick: (e) => { e.stopPropagation(); this._moveElementZ(entry.kind, entry.id, 'back'); }
            }, '⤓'),
            makeElement('button', {
              className: 'qms-btn', style: { padding: '2px 5px', fontSize: '9.5px', color: '#ff7b72' }, title: 'Delete layer',
              onclick: (e) => {
                e.stopPropagation();
                if (entry.kind === 'plate') { this.selectedId = entry.id; this._deleteSelectedPlate(); }
                else { this.selectedAnnId = entry.id; this._deleteSelectedAnnotation(); }
              }
            }, '✕')
          ])
        ]);

        listEl.appendChild(row);
      }
    }
}

globalThis.QuoraMinimalStudio = QuoraMinimalStudio;
if (typeof module !== 'undefined' && module.exports) module.exports = QuoraMinimalStudio;