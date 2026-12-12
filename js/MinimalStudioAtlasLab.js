/**
 * MinimalStudioAtlasLab
 * Super-demoable Dual-Background Sprite Atlas Workshop inside QuoraToys:
 *   1. Receives flexible multi-size or grid SpriteAtlasKit handoffs from any app (or runs a built-in Demo)
 *   2. Generates clean Guide PNG + Pass 1 (BG 1) & Pass 2 (BG 2) Gemini prompts
 *   3. Runs auto-aligned Dual-Background Alpha Knockout right onto the QuoraToys stage
 *   4. Overlays flexible region boxes on stage + live aspect-preserving Sliced Sprite Inspector
 *   5. Exports transparent atlas.png, batch full-res slices to disk, LLM drop-in spec, or pushes LIVE back to source app
 */
class MinimalStudioAtlasLab {
  constructor(studio) {
    this.studio = studio;
    this.isOpen = false;
    this.dialogEl = null;
    this.spec = null;
    this.guideDataUrl = null;
    this.activePlateId = null;
    this.slotAImg = null;
    this.slotBImg = null;
    this.showOverlay = true;
    this.selectedKey = null;
    this.bg1Choice = 'pure solid white (#FFFFFF)';
    this.bg2Choice = 'pure solid black (#000000)';
    this.dirHandle = null;
    this._unsubHandoff = null;
    this._pasteHandler = null;
    this._refreshUI = null;

    if (typeof SpriteAtlasKit !== 'undefined') {
      this._unsubHandoff = SpriteAtlasKit.listenForHandoff((payload) => {
        this.open({ handoff: payload });
      });
    }
  }

  destroy() {
    this.close();
    if (this._unsubHandoff) {
      try { this._unsubHandoff(); } catch (e) {}
      this._unsubHandoff = null;
    }
  }

  getActivePlate() {
    if (this.activePlateId) {
      const hit = this.studio.plates.find(p => p.id === this.activePlateId);
      if (hit) return hit;
    }
    return this.studio.getSelectedPlate() || this.studio.plates[this.studio.plates.length - 1] || null;
  }

  async open(options = {}) {
    if (typeof SpriteAtlasKit === 'undefined') {
      this.studio.showToast('⚠️ SpriteAtlasKit library not loaded');
      return;
    }

    this.studio._closePopover?.();
    this.studio.pageSlicer?.close?.();
    this.isOpen = true;

    let handoff = options.handoff || null;
    if (!handoff && options.autoloadHandoff) {
      handoff = await SpriteAtlasKit.readHandoff();
    }

    if (handoff?.spec) {
      this.spec = SpriteAtlasKit.normalizeSpec(handoff.spec);
      this.guideDataUrl = handoff.guideDataUrl || null;
      this.slotAImg = null;
      this.slotBImg = null;
      this.selectedKey = this.spec.regions[0]?.key || null;

      if (this.guideDataUrl && this.studio.plates.length === 0) {
        try {
          const img = await SpriteAtlasKit.loadImage(this.guideDataUrl);
          const plate = this.studio.addImagePlate(img);
          if (plate) this.activePlateId = plate.id;
        } catch (e) {}
      }
      this.studio.showToast(`✨ Loaded handoff: ${this.spec.title}`);
    } else if (options.plate) {
      this.activePlateId = options.plate.id;
      const nw = options.plate.img.naturalWidth || options.plate.img.width || 800;
      const nh = options.plate.img.naturalHeight || options.plate.img.height || 600;
      if (!this.spec) {
        this.spec = SpriteAtlasKit.normalizeSpec({
          appId: 'CanvasAtlas',
          title: `Canvas Grid (${nw}×${nh})`,
          cols: 4,
          rows: 2,
          width: nw,
          height: nh
        });
      }
    } else if (!this.spec) {
      await this.loadDemoSheet(false);
    }

    this._openDialog();
    this._bindPasteCapture();
    this._fitPlateBesideDialog();
    this.studio._renderAll();
  }

  close() {
    this.isOpen = false;
    if (this._pasteHandler) {
      window.removeEventListener('paste', this._pasteHandler, true);
      this._pasteHandler = null;
    }
    if (this.dialogEl) {
      this.dialogEl.remove();
      this.dialogEl = null;
    }
    this._refreshUI = null;
    this.studio.controlsLayer?.querySelector('.qms-atlas-overlay-root')?.remove();
    this.studio._renderAll();
  }

  toggle(options = {}) {
    if (this.isOpen && this.dialogEl?.isConnected) {
      this.close();
      return;
    }
    this.open(options);
  }

  async loadDemoSheet(announce = true) {
    const demoSpec = SpriteAtlasKit.getDemoSpec();
    const guideCanvas = await SpriteAtlasKit.renderGuideCanvas(
      demoSpec,
      (r) => SpriteAtlasKit.renderDemoRegionSVG(r),
      { bg: '#ffffff', showGuides: false }
    );
    const guideUrl = guideCanvas.toDataURL('image/png');
    this.spec = demoSpec;
    this.guideDataUrl = guideUrl;
    this.slotAImg = null;
    this.slotBImg = null;
    this.selectedKey = demoSpec.regions[0]?.key || null;

    // Also synthesize a demo Pair (White BG + Black BG) if user wants an instant 1-click live demo!
    const img = await SpriteAtlasKit.loadImage(guideUrl);
    const plate = this.studio.addImagePlate(img);
    if (plate) this.activePlateId = plate.id;
    this._fitPlateBesideDialog();
    this._refreshUI?.();
    this.studio._renderAll();
    if (announce) this.studio.showToast('🎯 Loaded mixed-size Demo Sheet (1 tall hero + 4 props)');
  }

  /**
   * 1-Click Live Demo: renders synthetic White-BG and Black-BG versions of the Demo Sheet
   * (including a translucent glass potion!) and runs the real Dual-BG Alpha Knockout live!
   */
  async runInstantDualBgDemo() {
    const demoSpec = SpriteAtlasKit.getDemoSpec();
    const cWhite = await SpriteAtlasKit.renderGuideCanvas(demoSpec, (r) => SpriteAtlasKit.renderDemoRegionSVG(r), { bg: '#ffffff' });
    const cBlack = await SpriteAtlasKit.renderGuideCanvas(demoSpec, (r) => SpriteAtlasKit.renderDemoRegionSVG(r), { bg: '#000000' });
    this.spec = demoSpec;
    this.guideDataUrl = cWhite.toDataURL('image/png');
    this.slotAImg = cWhite;
    this.slotBImg = cBlack;
    this.selectedKey = 'potion';
    await this.runDualBgKnockout();
    this.studio.showToast('✨ Live Dual-BG Demo: notice the translucent glass potion & crisp edges!');
  }

  /* ---------------------------------------------------------------- Dual-BG Knockout (Auto-Aligned) */

  _resampleToSize(srcImg, targetW, targetH) {
    const sw = srcImg.naturalWidth || srcImg.width;
    const sh = srcImg.naturalHeight || srcImg.height;
    if (sw === targetW && sh === targetH) return srcImg;
    const c = document.createElement('canvas');
    c.width = targetW;
    c.height = targetH;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(srcImg, 0, 0, targetW, targetH);
    return c;
  }

  async runDualBgKnockout() {
    if (!this.slotAImg || !this.slotBImg) {
      this.studio.showToast('Drop or paste both Render A (BG 1) and Render B (BG 2) first');
      return false;
    }

    const wA = this.slotAImg.naturalWidth || this.slotAImg.width;
    const hA = this.slotAImg.naturalHeight || this.slotAImg.height;
    const alignedB = this._resampleToSize(this.slotBImg, wA, hA);

    let plate = this.getActivePlate();
    if (!plate || (plate.originalImg !== this.slotAImg && plate.img !== this.slotAImg)) {
      plate = this.studio.addImagePlate(this.slotAImg);
    }
    if (!plate) return false;

    this.activePlateId = plate.id;
    this.studio.selectedId = plate.id;
    this.studio.selectedAnnId = null;

    // Ensure originalImg is clean Render A so applyDualKnockout uses it
    plate.originalImg = this.slotAImg;
    this.studio.matting.applyDualKnockout(plate, alignedB);
    this._fitPlateBesideDialog(plate);
    this._refreshUI?.();
    this.studio._renderAll();
    return true;
  }

  runSingleBgFallback() {
    const targetImg = this.slotAImg || this.getActivePlate()?.img;
    if (!targetImg) {
      this.studio.showToast('Load an image first');
      return;
    }
    let plate = this.getActivePlate();
    if (this.slotAImg && (!plate || (plate.originalImg !== this.slotAImg && plate.img !== this.slotAImg))) {
      plate = this.studio.addImagePlate(this.slotAImg);
    }
    if (!plate) return;
    this.activePlateId = plate.id;
    this.studio.selectedId = plate.id;
    this.studio.matting.applyAutoCornersRemove(plate);
    this._refreshUI?.();
  }

  /* ---------------------------------------------------------------- Stage Region Overlay */

  renderOverlay() {
    const cl = this.studio.controlsLayer;
    if (!cl) return;
    cl.querySelector('.qms-atlas-overlay-root')?.remove();
    if (!this.isOpen || !this.showOverlay || !this.spec?.regions?.length) return;

    const plate = this.getActivePlate();
    if (!plate || plate._hidden) return;

    const inv = 1 / (this.studio.zoom || 1.0);
    const sx = plate.width / Math.max(1, this.spec.width);
    const sy = plate.height / Math.max(1, this.spec.height);

    const rootG = makeElement('svg:g', { className: 'qms-atlas-overlay-root', style: { pointerEvents: 'none' } });

    this.spec.regions.forEach((r, idx) => {
      const isSel = r.key === this.selectedKey;
      const rx = plate.x + r.x * sx;
      const ry = plate.y + r.y * sy;
      const rw = r.w * sx;
      const rh = r.h * sy;
      const strokeCol = isSel ? '#00e676' : 'rgba(56, 189, 248, 0.72)';

      rootG.appendChild(makeElement('svg:rect', {
        x: rx, y: ry, width: rw, height: rh,
        fill: isSel ? 'rgba(0, 230, 118, 0.12)' : 'none',
        stroke: strokeCol,
        'stroke-width': String((isSel ? 2.4 : 1.1) * inv),
        'stroke-dasharray': isSel ? 'none' : `${4 * inv},${3 * inv}`
      }));

      // Show tiny label on selected region or larger regions (avoid clutter on 70 tiny cells)
      if (isSel || this.spec.regions.length <= 24 || (rw * this.studio.zoom > 84 && rh * this.studio.zoom > 42)) {
        const tag = r.label || r.key || `#${idx + 1}`;
        const tw = Math.min(rw - 4 * inv, (tag.length * 5.8 + 10) * inv);
        const th = 14 * inv;
        if (tw > 18 * inv && th < rh) {
          rootG.appendChild(makeElement('svg:rect', {
            x: rx + 2 * inv, y: ry + 2 * inv, width: tw, height: th, rx: String(2.5 * inv),
            fill: isSel ? '#00e676' : 'rgba(7, 10, 19, 0.82)'
          }));
          rootG.appendChild(makeElement('svg:text', {
            x: rx + 6 * inv, y: ry + 11.5 * inv,
            fill: isSel ? '#04111d' : '#e2e8f0',
            'font-family': 'monospace', 'font-weight': '800', 'font-size': `${8.8 * inv}px`
          }, tag.slice(0, 18)));
        }
      }
    });

    cl.appendChild(rootG);
  }

  /* ---------------------------------------------------------------- Paste & Export Actions */

  _bindPasteCapture() {
    if (this._pasteHandler) window.removeEventListener('paste', this._pasteHandler, true);
    this._pasteHandler = (e) => {
      if (!this.isOpen || !this.dialogEl?.isConnected) return;
      if (e.target?.closest?.('input, textarea, [contenteditable="true"]')) return;
      for (const it of (e.clipboardData?.items || [])) {
        if (it.type?.startsWith('image/')) {
          const file = it.getAsFile();
          if (file) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this._acceptSlotBlob(file, !this.slotAImg ? 'A' : 'B');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', this._pasteHandler, true);
  }

  _acceptSlotBlob(fileOrBlob, slot) {
    const r = new FileReader();
    r.onload = () => {
      const im = new Image();
      im.onload = () => {
        if (slot === 'A') {
          this.slotAImg = im;
          this.studio.showToast(`📥 Loaded Render A (${im.naturalWidth}×${im.naturalHeight}) — now paste Render B!`);
        } else {
          this.slotBImg = im;
          this.studio.showToast(`📥 Loaded Render B (${im.naturalWidth}×${im.naturalHeight})`);
        }
        this._refreshUI?.();
        if (this.slotAImg && this.slotBImg) {
          this.runDualBgKnockout();
        }
      };
      im.src = r.result;
    };
    r.readAsDataURL(fileOrBlob);
  }

  async _copyCanvasPng(imgOrCanvas, btn, msg) {
    if (!imgOrCanvas) return;
    const nw = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    const nh = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    const c = document.createElement('canvas');
    c.width = nw; c.height = nh;
    c.getContext('2d').drawImage(imgOrCanvas, 0, 0, nw, nh);
    this.studio.layersExport.canvasToClipboard(c, btn, msg || `📋 Copied PNG (${nw}×${nh})`);
  }

  async _copyText(txt, btn, msg) {
    try {
      await navigator.clipboard.writeText(txt);
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = '✓ Copied!';
        setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 1500);
      }
      this.studio.showToast(msg);
    } catch (e) {
      this.studio.showToast('⚠️ Clipboard blocked');
    }
  }

  async sendLiveToApp(btn = null) {
    const plate = this.getActivePlate();
    if (!plate?.img || !this.spec) {
      this.studio.showToast('Strip or load an atlas image first');
      return;
    }
    const nw = plate.img.naturalWidth || plate.img.width;
    const nh = plate.img.naturalHeight || plate.img.height;
    const c = document.createElement('canvas');
    c.width = nw; c.height = nh;
    c.getContext('2d').drawImage(plate.img, 0, 0, nw, nh);
    const dataUrl = c.toDataURL('image/png');
    await SpriteAtlasKit.publishResult(this.spec.appId, dataUrl, {
      autoCenter: this.spec.autoCenter,
      insetPct: this.spec.insetPct
    });
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = `✓ Sent Live to ${this.spec.appId}!`;
      setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 2000);
    }
    this.studio.showToast(`⚡ Pushed transparent atlas live to ${this.spec.appId}!`);
  }

  saveAtlasPng() {
    const plate = this.getActivePlate();
    if (!plate?.img) return;
    const nw = plate.img.naturalWidth || plate.img.width;
    const nh = plate.img.naturalHeight || plate.img.height;
    const c = document.createElement('canvas');
    c.width = nw; c.height = nh;
    c.getContext('2d').drawImage(plate.img, 0, 0, nw, nh);
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'atlas.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.studio.showToast(`💾 Saved transparent atlas.png (${nw}×${nh})`);
    }, 'image/png');
  }

  async saveAllSlicesToDisk(btn = null) {
    const plate = this.getActivePlate();
    if (!plate?.img || !this.spec) return;
    const entries = await SpriteAtlasKit.sliceToBlobs(plate.img, this.spec, { fullRes: true });
    if (!entries.length) return;

    if (typeof window.showDirectoryPicker === 'function') {
      try {
        const handle = await window.showDirectoryPicker({ id: 'quoratoys_atlas_slices', mode: 'readwrite' });
        for (const item of entries) {
          const fh = await handle.getFileHandle(item.filename, { create: true });
          const w = await fh.createWritable();
          await w.write(item.blob);
          await w.close();
        }
        if (btn) {
          const orig = btn.textContent;
          btn.textContent = `✓ Saved ${entries.length} PNGs!`;
          setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 1800);
        }
        this.studio.showToast(`📂 Wrote ${entries.length} transparent PNGs → ${handle.name}/`);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    for (let i = 0; i < entries.length; i++) {
      const url = URL.createObjectURL(entries[i].blob);
      const a = document.createElement('a');
      a.href = url; a.download = entries[i].filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      if (i < entries.length - 1) await new Promise(r => setTimeout(r, 120));
    }
    this.studio.showToast(`💾 Downloaded ${entries.length} sliced PNGs`);
  }

  /* ---------------------------------------------------------------- Docked Movable UI */

  _ensureStyles() {
    if (typeof applyCss !== 'function') return;
    applyCss(`
      .qms-atlas-dock { position:absolute; top:12px; right:12px; width:366px; max-width:calc(100% - 24px); max-height:calc(100% - 24px); z-index:74; background:rgba(11,17,32,0.97); backdrop-filter:blur(16px); border:1.5px solid #00e676; border-radius:12px; padding:10px 11px; box-sizing:border-box; display:flex; flex-direction:column; gap:8px; box-shadow:0 20px 50px rgba(0,0,0,0.9); color:#e2e8f0; font-family:system-ui,-apple-system,sans-serif; font-size:11.5px; pointer-events:auto; overflow-y:auto; }
      .qms-atlas-hdr { display:flex; align-items:center; justify-content:space-between; gap:6px; cursor:grab; padding-bottom:5px; border-bottom:1px solid rgba(255,255,255,0.08); }
      .qms-atlas-sec { background:rgba(5,8,17,0.74); border:1px solid rgba(255,255,255,0.1); border-radius:9px; padding:8px 9px; display:flex; flex-direction:column; gap:6px; }
      .qms-atlas-step { font-size:10px; font-weight:800; letter-spacing:0.06em; text-transform:uppercase; color:#00f2fe; display:flex; align-items:center; justify-content:space-between; gap:6px; }
      .qms-atlas-slots { display:grid; grid-template-columns:1fr 1fr; gap:7px; }
      .qms-atlas-slot { border:1.5px dashed rgba(148,163,184,0.45); border-radius:8px; padding:7px 6px; text-align:center; background:#070a13; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:4px; min-height:74px; justify-content:center; transition:border-color 0.14s ease; }
      .qms-atlas-slot:hover, .qms-atlas-slot.filled { border-color:#00e676; border-style:solid; }
      .qms-atlas-slot img { max-width:100%; max-height:54px; object-fit:contain; border-radius:4px; }
      .qms-atlas-grid-prev { display:flex; flex-wrap:wrap; gap:6px; max-height:170px; overflow-y:auto; padding:4px; background:#050811; border-radius:7px; border:1px solid rgba(255,255,255,0.07); }
      .qms-atlas-tile { display:flex; flex-direction:column; align-items:center; gap:2px; padding:3px; border-radius:6px; border:1px solid rgba(255,255,255,0.1); background:rgba(255,255,255,0.03); cursor:pointer; width:64px; }
      .qms-atlas-tile.sel { border-color:#00e676; background:rgba(0,230,118,0.12); }
      .qms-atlas-tile-box { width:56px; height:56px; border-radius:5px; overflow:hidden; display:flex; align-items:center; justify-content:center; background:repeating-conic-gradient(#334155 0% 25%, #0f172a 0% 50%) 50% / 10px 10px; }
      .qms-atlas-tile-box img { max-width:100%; max-height:100%; object-fit:contain; display:block; }
      .qms-atlas-tile-lbl { font-size:9px; color:#cbd5e1; font-family:monospace; max-width:60px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .qms-atlas-num { width:44px; background:#050811; color:#00f2fe; border:1px solid rgba(255,255,255,0.18); border-radius:5px; padding:2px 5px; font-family:monospace; font-size:11px; text-align:center; }
    `, 'MinimalStudioAtlasLabStyles');
  }

  _fitPlateBesideDialog(plate = null) {
    const s = this.studio;
    const p = plate || this.getActivePlate();
    if (!p || !s.viewport) return;
    const vpW = s.viewport.clientWidth || 1000;
    const vpH = s.viewport.clientHeight || 680;
    const dlgW = this.dialogEl?.isConnected ? (this.dialogEl.offsetWidth || 366) + 24 : 390;
    const availW = Math.max(240, vpW - dlgW - 40);
    const availH = Math.max(220, vpH - 120);
    const z = Math.max(0.2, Math.min(1.5, Math.min(availW / (p.width + 30), availH / (p.height + 30))));
    s.zoom = Number(z.toFixed(3));
    s.panX = Math.round(24 + (availW - p.width * s.zoom) / 2 - p.x * s.zoom);
    s.panY = Math.round(58 + (availH - p.height * s.zoom) / 2 - p.y * s.zoom);
    s._applyTransform();
  }

  _openDialog() {
    this._ensureStyles();
    if (!this.studio.viewport) return;
    if (this.dialogEl?.isConnected) {
      this._refreshUI?.();
      return;
    }

    const s = this.studio;
    const headerEl = makeElement('div', { className: 'qms-atlas-hdr' }, [
      makeElement('span', { className: 'qms-pop-title', style: { color: '#00e676' } }, '✨ Dual-BG Sprite Atlas Lab'),
      makeElement('div', { style: { display: 'inline-flex', gap: '4px' } }, [
        makeElement('button', {
          className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px', color: '#ffd700' },
          title: 'Run instant 1-click Dual-BG demo with mixed-size sprites & translucent glass',
          onclick: () => this.runInstantDualBgDemo()
        }, '🎬 Live Demo'),
        makeElement('button', {
          className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px', color: '#38bdf8' },
          title: 'Fit sheet beside panel',
          onclick: () => this._fitPlateBesideDialog()
        }, '⌖ Fit'),
        makeElement('button', {
          className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' },
          onclick: () => this.close()
        }, '✕')
      ])
    ]);

    const bodyEl = makeElement('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });

    const panel = makeElement('div', {
      className: 'qms-atlas-dock',
      onmousedown: (e) => e.stopPropagation(),
      onwheel: (e) => e.stopPropagation()
    }, [headerEl, bodyEl]);

    headerEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, input, select')) return;
      e.preventDefault(); e.stopPropagation();
      const vpRect = s.viewport.getBoundingClientRect();
      const pRect = panel.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY, ox = pRect.left - vpRect.left, oy = pRect.top - vpRect.top;
      panel.style.right = 'auto'; panel.style.left = `${Math.round(ox)}px`; panel.style.top = `${Math.round(oy)}px`;
      headerEl.style.cursor = 'grabbing';
      s.trackPointerDrag(e, {
        onMove: (ev) => {
          panel.style.left = `${Math.round(Math.max(8, Math.min(vpRect.width - pRect.width - 8, ox + ev.clientX - sx)))}px`;
          panel.style.top = `${Math.round(Math.max(8, Math.min(vpRect.height - pRect.height - 8, oy + ev.clientY - sy)))}px`;
        },
        onUp: () => { headerEl.style.cursor = 'grab'; }
      });
    });

    this.studio.viewport.appendChild(panel);
    this.dialogEl = panel;

    const renderBody = () => {
      bodyEl.innerHTML = '';
      const spec = this.spec || SpriteAtlasKit.getDemoSpec();
      const plate = this.getActivePlate();
      const isAppBridged = spec.appId && spec.appId !== 'QuoraToys_Demo' && spec.appId !== 'CanvasAtlas';

      // --- Step 1: Guide & Dual-BG Prompts ---
      const sec1 = makeElement('div', { className: 'qms-atlas-sec' }, [
        makeElement('div', { className: 'qms-atlas-step' }, [
          makeElement('span', {}, `1. Guide & Gemini Prompts`),
          makeElement('span', { style: { color: '#94a3b8', fontFamily: 'monospace', fontSize: '9.5px' } }, `${spec.regions.length} regions · ${spec.width}×${spec.height}`)
        ]),
        makeElement('div', { style: { fontSize: '11px', color: '#cbd5e1', fontWeight: '700' } }, spec.title),
        makeElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' } }, [
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#38bdf8' },
            onclick: async (e) => {
              if (this.guideDataUrl) {
                const im = await SpriteAtlasKit.loadImage(this.guideDataUrl);
                this._copyCanvasPng(im, e.currentTarget, '📋 Copied clean Guide PNG — paste into Gemini!');
              } else if (plate?.img) {
                this._copyCanvasPng(plate.img, e.currentTarget, '📋 Copied stage image as Guide PNG!');
              }
            }
          }, '📋 Copy Guide PNG'),
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#ffd700' },
            onclick: (e) => this._copyText(SpriteAtlasKit.buildPass1Prompt(spec, { bg1Name: this.bg1Choice }), e.currentTarget, '✨ Copied Pass 1 Prompt (White BG)')
          }, '✨ Pass 1 Prompt'),
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#c084fc', gridColumn: '1 / -1' },
            onclick: (e) => this._copyText(SpriteAtlasKit.buildPass2Prompt(spec, { bg2Name: this.bg2Choice }), e.currentTarget, '🌑 Copied Pass 2 Prompt (2nd BG for exact alpha!)')
          }, '🌑 Copy Pass 2 Prompt (Same Art on Black BG)')
        ])
      ]);

      // --- Step 2: Dual-BG Drop/Paste Slots ---
      const makeSlot = (which, title, imgRef) => {
        const fileIn = makeElement('input', {
          type: 'file', accept: 'image/*', style: { display: 'none' },
          onchange: (e) => { if (e.target.files?.[0]) this._acceptSlotBlob(e.target.files[0], which); e.target.value = ''; }
        });
        const thumbSrc = imgRef ? (imgRef instanceof HTMLCanvasElement ? imgRef.toDataURL() : imgRef.src) : null;
        const slot = makeElement('div', {
          className: `qms-atlas-slot ${imgRef ? 'filled' : ''}`,
          onclick: () => fileIn.click()
        }, [
          fileIn,
          thumbSrc
            ? makeElement('img', { src: thumbSrc })
            : makeElement('span', { style: { fontSize: '18px' } }, which === 'A' ? '⬜' : '⬛'),
          makeElement('strong', { style: { fontSize: '10.5px', color: imgRef ? '#00e676' : '#e2e8f0' } }, title),
          makeElement('span', { style: { fontSize: '9.5px', color: '#64748b' } }, imgRef ? `${imgRef.naturalWidth || imgRef.width}×${imgRef.naturalHeight || imgRef.height}` : 'Drop / Click / Ctrl+V')
        ]);
        slot.ondragover = (e) => { e.preventDefault(); slot.style.borderColor = '#00f2fe'; };
        slot.ondragleave = () => { slot.style.borderColor = ''; };
        slot.ondrop = (e) => {
          e.preventDefault(); e.stopPropagation(); slot.style.borderColor = '';
          const f = e.dataTransfer?.files?.[0];
          if (f) this._acceptSlotBlob(f, which);
        };
        return slot;
      };

      const edgeSeg = s._elSeg([
        ['none', '🏁 Grid'],
        ['black', '⬛'],
        ['white', '⬜'],
        ['pink', '🩷']
      ], s.prefs.edgeViewMode || 'none', (mode) => {
        s.prefs.edgeViewMode = mode;
        s._updateBackdropRender();
        s._renderAll();
      });

      const sec2 = makeElement('div', { className: 'qms-atlas-sec' }, [
        makeElement('div', { className: 'qms-atlas-step' }, [
          makeElement('span', {}, '2. Strip Background (Dual-BG Magic)'),
          makeElement('span', { style: { color: '#64748b', fontSize: '9.5px' } }, 'Ctrl+V fills A → B')
        ]),
        makeElement('div', { className: 'qms-atlas-slots' }, [
          makeSlot('A', 'Render A (BG 1)', this.slotAImg),
          makeSlot('B', 'Render B (BG 2)', this.slotBImg)
        ]),
        makeElement('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } }, [
          makeElement('button', {
            className: 'qms-btn primary',
            disabled: !(this.slotAImg && this.slotBImg),
            style: { flex: '1', justifyContent: 'center', fontSize: '11px' },
            onclick: () => this.runDualBgKnockout()
          }, '⚡ Dual-BG Strip'),
          makeElement('button', {
            className: 'qms-btn',
            style: { fontSize: '10.5px', color: '#ffd700' },
            title: 'Fallback: strip a single solid-color background from corners',
            onclick: () => this.runSingleBgFallback()
          }, '🪄 1-BG Strip'),
          plate ? makeElement('button', {
            className: 'qms-btn',
            style: { fontSize: '10.5px', color: '#fbbf24' },
            title: 'Touch up any stray alpha pixel with the Soft Brush [B]',
            onclick: () => s.matting.handleSoftBrushButtonClick(plate)
          }, '🧹 Brush') : null
        ].filter(Boolean)),
        makeElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' } }, [
          makeElement('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Inspect Alpha:'),
          edgeSeg
        ])
      ]);

      // --- Step 3: Flexible Region Overlay & Live Sliced Inspector ---
      const autoCenterCb = makeElement('input', {
        type: 'checkbox', checked: Boolean(spec.autoCenter),
        style: { accentColor: '#00e676', cursor: 'pointer' },
        onchange: (e) => { spec.autoCenter = e.target.checked; renderBody(); }
      });
      const overlayCb = makeElement('input', {
        type: 'checkbox', checked: Boolean(this.showOverlay),
        style: { accentColor: '#38bdf8', cursor: 'pointer' },
        onchange: (e) => { this.showOverlay = e.target.checked; this.renderOverlay(); }
      });
      const trimSlider = s._elSlider('Trim', 0, 10, 0.5, spec.insetPct ?? 2.5, (v) => `${v}%`, (v) => {
        spec.insetPct = v;
        refreshPreviewTiles();
      }, '#38bdf8', '64px');

      const previewGrid = makeElement('div', { className: 'qms-atlas-grid-prev' });
      const refreshPreviewTiles = () => {
        previewGrid.innerHTML = '';
        const p = this.getActivePlate();
        if (!p?.img) {
          previewGrid.appendChild(makeElement('div', { style: { padding: '12px', color: '#64748b', fontSize: '10.5px', fontStyle: 'italic' } }, 'Load or strip an atlas image to preview sliced sprites.'));
          return;
        }
        try {
          const sliced = SpriteAtlasKit.sliceImage(p.img, spec, { outMaxDim: 96 });
          // Show up to 24 representative slices (always including non-square / hero regions first!)
          const nonSquare = sliced.regions.filter(r => Math.abs(r.w - r.h) > 4 || r.group === 'hero' || r.group === 'prop');
          const rest = sliced.regions.filter(r => !nonSquare.includes(r));
          const display = [...nonSquare, ...rest].slice(0, 28);
          display.forEach(item => {
            const tile = makeElement('div', {
              className: `qms-atlas-tile ${item.key === this.selectedKey ? 'sel' : ''}`,
              title: `${item.label} (${Math.round(item.w)}×${Math.round(item.h)} → ${item.outWidth}×${item.outHeight})`,
              onclick: () => {
                this.selectedKey = item.key;
                this.renderOverlay();
                previewGrid.querySelectorAll('.qms-atlas-tile').forEach(el => el.classList.remove('sel'));
                tile.classList.add('sel');
              }
            }, [
              makeElement('div', { className: 'qms-atlas-tile-box' }, [
                makeElement('img', { src: item.dataUrl })
              ]),
              makeElement('span', { className: 'qms-atlas-tile-lbl' }, item.label || item.key)
            ]);
            previewGrid.appendChild(tile);
          });
          if (sliced.regions.length > display.length) {
            previewGrid.appendChild(makeElement('div', {
              style: { width: '100%', textAlign: 'center', fontSize: '9.5px', color: '#64748b', paddingTop: '3px' }
            }, `+ ${sliced.regions.length - display.length} more regions ready on export`));
          }
        } catch (err) {
          previewGrid.appendChild(makeElement('div', { style: { color: '#ff7b72', fontSize: '10.5px' } }, err.message));
        }
      };

      const gridControls = spec.isUniformGrid ? (() => {
        const cIn = makeElement('input', {
          type: 'number', min: '1', max: '20', value: String(spec.cols || 4), className: 'qms-atlas-num',
          onchange: () => {
            const nc = Math.max(1, Math.min(20, parseInt(cIn.value, 10) || 1));
            const nr = Math.max(1, Math.min(20, parseInt(rIn.value, 10) || 1));
            this.spec = SpriteAtlasKit.normalizeSpec({ ...spec, regions: null, cells: null, cols: nc, rows: nr, width: 0, height: 0 });
            this.renderOverlay();
            refreshPreviewTiles();
          }
        });
        const rIn = makeElement('input', {
          type: 'number', min: '1', max: '20', value: String(spec.rows || 4), className: 'qms-atlas-num',
          onchange: () => cIn.dispatchEvent(new Event('change'))
        });
        return makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', color: '#94a3b8' } }, [
          'Grid:', cIn, '×', rIn
        ]);
      })() : makeElement('span', { style: { fontSize: '10px', color: '#34d399', fontFamily: 'monospace' } }, '📐 Flexible Mixed-Size Regions');

      const sec3 = makeElement('div', { className: 'qms-atlas-sec' }, [
        makeElement('div', { className: 'qms-atlas-step' }, [
          makeElement('span', {}, '3. Sliced Sprite Preview'),
          gridControls
        ]),
        makeElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' } }, [
          makeElement('label', { className: 'qms-alpha-chk', style: { fontSize: '10.5px' } }, [autoCenterCb, 'Center Alpha']),
          makeElement('label', { className: 'qms-alpha-chk', style: { fontSize: '10.5px' } }, [overlayCb, 'Boxes']),
          trimSlider.el
        ]),
        previewGrid
      ]);
      refreshPreviewTiles();

      // --- Step 4: Export & Live Send Back ---
      const sec4 = makeElement('div', { className: 'qms-atlas-sec' }, [
        makeElement('div', { className: 'qms-atlas-step' }, [
          makeElement('span', {}, '4. Export & Reuse Anywhere')
        ]),
        isAppBridged ? makeElement('button', {
          className: 'qms-btn primary',
          style: { width: '100%', justifyContent: 'center', padding: '7px 10px', fontSize: '12px' },
          onclick: (e) => this.sendLiveToApp(e.currentTarget)
        }, `⚡ Send Live to ${spec.appId}`) : null,
        makeElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '5px' } }, [
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#00e676' },
            onclick: (e) => plate?.img && this._copyCanvasPng(plate.img, e.currentTarget, '📋 Copied transparent Atlas PNG!')
          }, '📋 Copy Atlas PNG'),
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#38bdf8' },
            onclick: () => this.saveAtlasPng()
          }, '💾 Save atlas.png'),
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#fbbf24' },
            onclick: (e) => this.saveAllSlicesToDisk(e.currentTarget)
          }, `📂 Save ${spec.regions.length} Slices`),
          makeElement('button', {
            className: 'qms-btn', style: { justifyContent: 'center', fontSize: '10.5px', color: '#c084fc' },
            title: 'Copy compact SpriteAtlasKit integration guide & code to hand an LLM for any new app',
            onclick: (e) => this._copyText(SpriteAtlasKit.getLlmDropInRecipe(), e.currentTarget, '🤖 Copied SpriteAtlasKit LLM Drop-In Spec!')
          }, '🤖 Copy LLM Spec')
        ])
      ].filter(Boolean));

      bodyEl.append(sec1, sec2, sec3, sec4);
    };

    this._refreshUI = renderBody;
    renderBody();
  }
}

globalThis.MinimalStudioAtlasLab = MinimalStudioAtlasLab;
if (typeof module !== 'undefined' && module.exports) module.exports = MinimalStudioAtlasLab;