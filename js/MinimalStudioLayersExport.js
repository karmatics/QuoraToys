/**
 * MinimalStudioLayersExport
 * Handles Z-order synchronization, Layers Rail UI, X-Ray Peek, Depth Fan,
 * right-click stack context menu, custom export crop, and PNG export/clipboard.
 */
class MinimalStudioLayersExport {
  constructor(studio) {
    this.studio = studio;
    this.layersPanelEl = null;
  }

  destroy() {
    if (this.layersPanelEl) {
      this.layersPanelEl.remove();
      this.layersPanelEl = null;
    }
    document.getElementById('qms-knot-menu')?.remove();
  }

  syncZOrder() {
    const s = this.studio;
    const plateIds = new Set(s.plates.map(p => p.id));
    const annById = new Map((s.annotations || []).map(a => [a.id, a]));
    const next = [];
    const seen = new Set();

    (s.zOrder || []).forEach(entry => {
      if (!entry || seen.has(entry.id)) return;
      if ((entry.kind === 'plate' && plateIds.has(entry.id)) || (entry.kind === 'ann' && annById.has(entry.id))) {
        next.push({ kind: entry.kind, id: entry.id });
        seen.add(entry.id);
      }
    });

    s.plates.forEach(p => {
      if (seen.has(p.id)) return;
      const firstInk = next.findIndex(e => e.kind === 'ann' && !annById.get(e.id)?._tucked);
      if (firstInk === -1) next.push({ kind: 'plate', id: p.id });
      else next.splice(firstInk, 0, { kind: 'plate', id: p.id });
      seen.add(p.id);
    });

    (s.annotations || []).forEach(a => {
      if (!seen.has(a.id)) {
        next.push({ kind: 'ann', id: a.id });
        seen.add(a.id);
      }
    });
    s.zOrder = next;
  }

  moveElementZ(kind, id, delta) {
    const s = this.studio;
    this.syncZOrder();
    const idx = s.zOrder.findIndex(e => e.kind === kind && e.id === id);
    if (idx === -1) return false;

    const annById = new Map((s.annotations || []).map(a => [a.id, a]));
    let targetIdx;
    if (delta === 'front') {
      if (kind === 'plate') {
        let last = -1;
        for (let i = 0; i < s.zOrder.length; i++) {
          if (s.zOrder[i].kind === 'plate' || annById.get(s.zOrder[i].id)?._tucked) last = i;
        }
        targetIdx = Math.max(0, last);
      } else {
        targetIdx = s.zOrder.length - 1;
      }
    } else if (delta === 'back') {
      targetIdx = 0;
    } else {
      targetIdx = Math.max(0, Math.min(s.zOrder.length - 1, idx + delta));
    }

    if (targetIdx === idx) return false;
    s._pushHistory('Reorder Layer');
    const [entry] = s.zOrder.splice(idx, 1);
    s.zOrder.splice(targetIdx, 0, entry);
    if (entry.kind === 'ann') {
      const ann = annById.get(entry.id);
      if (ann) ann._tucked = s.zOrder.slice(targetIdx + 1).some(e => e.kind === 'plate');
    }
    s._renderAll();
    s.showToast(targetIdx > idx ? '▲ Moved layer forward' : '▼ Moved layer backward');
    return true;
  }

  getXrayDimmedPlateIds() {
      const s = this.studio;
      const dimmed = new Set();
      if (!s._xrayActive || s.plates.length === 0) return dimmed;
      this.syncZOrder();

      const hits = s._lastStagePt ? s._findHitsAtPoint(s._lastStagePt).filter(h => h.kind === 'plate' && h.opaque) : [];
      if (hits.length > 1) {
        dimmed.add(hits[0].id);
        return dimmed;
      }

      if (s.selectedId) {
        const selIdx = s.zOrder.findIndex(z => z.kind === 'plate' && z.id === s.selectedId);
        if (selIdx !== -1) {
          for (let i = selIdx + 1; i < s.zOrder.length; i++) {
            if (s.zOrder[i].kind === 'plate') dimmed.add(s.zOrder[i].id);
          }
          if (dimmed.size > 0) return dimmed;
        }
      }

      for (let i = s.zOrder.length - 1; i >= 0; i--) {
        if (s.zOrder[i].kind === 'plate') {
          dimmed.add(s.zOrder[i].id);
          break;
        }
      }
      return dimmed;
    }
  applyXrayPeek(active) {
    const s = this.studio;
    const next = Boolean(active);
    if (s._xrayActive === next && !next) return;
    s._xrayActive = next;
    const dimmedIds = this.getXrayDimmedPlateIds();
    s.stageLayer?.querySelectorAll('.qms-plate').forEach(el => {
      el.classList.toggle('xray-dimmed', dimmedIds.has(el.getAttribute('data-plate-id')));
    });
    if (next && dimmedIds.size > 0) s.showToast('🩻 X-Ray Peek active — click through to grab behind');
  }

  showKeepForwardChip(plate) {
    const s = this.studio;
    if (!plate || !s.viewport) return;
    s.viewport.querySelector('.qms-keep-forward-chip')?.remove();
    const vpW = s.viewport.clientWidth || 800;
    const vpH = s.viewport.clientHeight || 500;
    const chip = makeElement('div', {
      className: 'qms-keep-forward-chip',
      style: {
        left: `${Math.round(Math.max(12, Math.min(vpW - 190, (plate.x + plate.width / 2) * s.zoom + s.panX - 85)))}px`,
        top: `${Math.round(Math.max(54, Math.min(vpH - 46, (plate.y + plate.height) * s.zoom + s.panY + 10)))}px`
      },
      onmousedown: (e) => e.stopPropagation()
    }, [
      makeElement('span', { style: { color: '#94a3b8' } }, 'Returned to layer'),
      makeElement('button', {
        className: 'qms-hdr-btn',
        style: { color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.5)' },
        onclick: () => { chip.remove(); this.moveElementZ('plate', plate.id, 'front'); }
      }, '📌 Keep forward')
    ]);
    s.viewport.appendChild(chip);
    setTimeout(() => { if (chip.isConnected) chip.remove(); }, 3400);
  }

  openDepthFan(hits, e) {
    const s = this.studio;
    if (!hits || hits.length < 2 || !s.viewport) return;
    s._closePopover();
    const vpRect = s.viewport.getBoundingClientRect();
    const fan = makeElement('div', { className: 'qms-depth-fan', onmousedown: (ev) => ev.stopPropagation() });
    const cards = [];
    let activeIdx = 0;
    const hi = (idx) => {
      activeIdx = Math.max(0, Math.min(cards.length - 1, idx));
      cards.forEach((c, i) => c.classList.toggle('active', i === activeIdx));
    };

    hits.forEach((h, idx) => {
      const thumbEl = h.kind === 'plate'
        ? makeElement('img', { src: h.item.img instanceof HTMLCanvasElement ? h.item.img.toDataURL() : h.item.img.src, className: 'qms-pop-thumb' })
        : makeElement('div', { className: 'qms-pop-thumb', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', color: h.item.color || '#00e676' } }, h.item.type === 'text_badge' ? '💬' : (h.item.isClosed ? '○' : '➔'));
      const title = h.kind === 'plate' ? `Image (${h.item.width}×${h.item.height})` : (h.item.type === 'text_badge' ? `"${(h.item.text || '').slice(0, 14)}"` : (h.item.isClosed ? 'Highlight Ring' : 'Curve'));
      const card = makeElement('button', {
        className: `qms-fan-card ${idx === 0 ? 'active' : ''}`,
        onmouseenter: () => hi(idx),
        onclick: () => { cleanup(); s._selectHit(h, `Layer ${idx + 1}/${hits.length}: `); }
      }, [thumbEl, makeElement('div', { className: 'qms-pop-meta' }, [makeElement('strong', { style: { color: '#f8fafc' } }, title), makeElement('span', {}, `Depth #${h.zIdx + 1}`)])]);
      cards.push(card);
      fan.appendChild(card);
    });

    s.viewport.appendChild(fan);
    s._activePopover = fan;
    fan.style.left = `${Math.round(Math.max(10, Math.min(vpRect.width - (fan.offsetWidth || 210) - 10, e.clientX - vpRect.left + 12)))}px`;
    fan.style.top = `${Math.round(Math.max(10, Math.min(vpRect.height - (fan.offsetHeight || 160) - 10, e.clientY - vpRect.top - (fan.offsetHeight || 160) / 2)))}px`;

    const onWheel = (ev) => { ev.preventDefault(); ev.stopPropagation(); hi((activeIdx + (ev.deltaY > 0 ? 1 : -1) + cards.length) % cards.length); };
    const onKey = (ev) => { if (ev.key === 'Escape') cleanup(); else if (ev.key === 'Enter') { cleanup(); s._selectHit(hits[activeIdx], `Layer ${activeIdx + 1}/${hits.length}: `); } };
    const onOut = (ev) => { if (!fan.contains(ev.target)) cleanup(); };
    const cleanup = () => {
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOut);
      if (fan.isConnected) fan.remove();
      if (s._activePopover === fan) s._activePopover = null;
    };
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('keydown', onKey);
    setTimeout(() => window.addEventListener('mousedown', onOut), 20);
  }

  openPointContextMenu(pt, e) {
      const s = this.studio;
      const host = s.getPopupHost ? s.getPopupHost() : document.body;
      host.querySelector?.('#qms-knot-menu')?.remove();
      const hits = s._findHitsAtPoint(pt);
      const curSelId = s.selectedAnnId || s.selectedId;
      const curSelEntry = curSelId ? s.zOrder.find(z => z.id === curSelId) : null;
      if (hits.length === 0 && !curSelEntry) return;

      const menu = makeElement('div', {
        id: 'qms-knot-menu',
        className: 'qms-knot-menu',
        style: { top: `${Math.min(window.innerHeight - 260, e.clientY + 4)}px`, left: `${Math.min(window.innerWidth - 230, e.clientX + 4)}px`, minWidth: '215px' },
        onmousedown: (ev) => ev.stopPropagation()
      });
      if (hits.length > 1) {
        menu.appendChild(makeElement('button', {
          className: 'qms-btn',
          style: { border: 'none', justifyContent: 'flex-start', width: '100%', color: '#00f2fe' },
          onclick: () => { menu.remove(); this.openDepthFan(hits.filter(h => h.kind === 'ann' || h.opaque), e); }
        }, `🌀 Depth Fan (${hits.length} layers)`));
      }
      if (hits.length > 0) {
        menu.appendChild(makeElement('div', { style: { fontSize: '10px', color: '#00f2fe', fontWeight: '800', padding: '4px 8px', textTransform: 'uppercase' } }, hits.length > 1 ? `Pick Under Cursor (${hits.length})` : 'Target Under Cursor'));
        hits.forEach((h) => {
          const name = h.kind === 'plate' ? `🖼️ Image (${h.item.width}×${h.item.height})${h.opaque ? '' : ' [clear]'}` : (h.item.type === 'text_badge' ? `💬 "${(h.item.text || '').slice(0, 16)}"` : (h.item.isClosed ? '○ Highlight Ring' : '➔ Curve'));
          menu.appendChild(makeElement('button', {
            className: `qms-btn ${h.id === curSelId ? 'active' : ''}`,
            style: { border: 'none', justifyContent: 'space-between', width: '100%' },
            onclick: () => { menu.remove(); if (h.kind === 'plate') { s.selectedId = h.id; s.selectedAnnId = null; } else { s.selectedAnnId = h.id; s.selectedId = null; } s._renderAll(); }
          }, [makeElement('span', {}, name), makeElement('span', { style: { fontSize: '9.5px', color: '#94a3b8' } }, `L${h.zIdx + 1}`)]));
        });
      }

      const targetEntry = curSelEntry || (hits[0] ? { kind: hits[0].kind, id: hits[0].id } : null);
      if (targetEntry) {
        const zIdx = s.zOrder.findIndex(z => z.id === targetEntry.id);
        const itemRef = targetEntry.kind === 'plate' ? s.plates.find(p => p.id === targetEntry.id) : s.annotations.find(a => a.id === targetEntry.id);
        menu.appendChild(makeElement('div', { style: { borderTop: '1px solid rgba(255,255,255,0.1)', margin: '4px 0' } }));
        const addAct = (lbl, disabled, fn) => menu.appendChild(makeElement('button', { className: 'qms-btn', disabled, style: { border: 'none', justifyContent: 'flex-start', width: '100%' }, onclick: () => { menu.remove(); fn(); } }, lbl));
        addAct('⤒ Bring to Front', zIdx >= s.zOrder.length - 1, () => this.moveElementZ(targetEntry.kind, targetEntry.id, 'front'));
        addAct('▲ Move Forward', zIdx >= s.zOrder.length - 1, () => this.moveElementZ(targetEntry.kind, targetEntry.id, 1));
        addAct('▼ Move Backward', zIdx <= 0, () => this.moveElementZ(targetEntry.kind, targetEntry.id, -1));
        addAct('⤓ Send to Back', zIdx <= 0, () => this.moveElementZ(targetEntry.kind, targetEntry.id, 'back'));
        if (itemRef) {
          addAct(itemRef._hidden ? '👁️ Show Layer' : '🙈 Hide Layer', false, () => { s._pushHistory(itemRef._hidden ? 'Show Layer' : 'Hide Layer'); itemRef._hidden = !itemRef._hidden; s._renderAll(); });
        }
        addAct('🗑️ Delete', false, () => {
          if (targetEntry.kind === 'plate') { s.selectedId = targetEntry.id; s._deleteSelectedPlate(); }
          else { s.selectedAnnId = targetEntry.id; s.vector.deleteSelectedAnnotation(); }
        });
      }
      host.appendChild(menu);
      const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('mousedown', close); } };
      setTimeout(() => document.addEventListener('mousedown', close), 40);
    }
  openLayersPopover() {
      const s = this.studio;
      if (this.layersPanelEl?.isConnected) { this.layersPanelEl.remove(); this.layersPanelEl = null; return; }
      s._closePopover();
      this.syncZOrder();
      const listEl = makeElement('div', { className: 'qms-layers-list', style: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '340px', overflowY: 'auto' } });
      const headerEl = makeElement('div', { className: 'qms-hue-hdr-row', style: { cursor: 'grab' } }, [
        makeElement('span', { className: 'qms-pop-title' }, '📑 Layers (Top → Bottom)'),
        makeElement('button', { className: 'qms-btn', style: { padding: '2px 7px', fontSize: '10px' }, onclick: () => { panel.remove(); this.layersPanelEl = null; } }, '✕')
      ]);
      const panel = makeElement('div', {
        className: 'qms-popover qms-layers-dock',
        style: { width: '320px', top: '12px', right: '12px', zIndex: '65' },
        onmousedown: (e) => e.stopPropagation()
      }, [headerEl, makeElement('div', { style: { fontSize: '10.5px', color: '#94a3b8' } }, 'Click to select buried items • Click again on canvas to cycle'), listEl]);

      panel.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button, input, select')) return;
        e.preventDefault(); e.stopPropagation();
        const vpRect = s.viewport.getBoundingClientRect(), pRect = panel.getBoundingClientRect();
        const sx = e.clientX, sy = e.clientY, ox = pRect.left - vpRect.left, oy = pRect.top - vpRect.top;
        panel.style.right = 'auto'; panel.style.left = `${Math.round(ox)}px`; panel.style.top = `${Math.round(oy)}px`; headerEl.style.cursor = 'grabbing';
        s.trackPointerDrag(e, {
          onMove: (ev) => { panel.style.left = `${Math.round(Math.max(8, Math.min(vpRect.width - pRect.width - 8, ox + ev.clientX - sx)))}px`; panel.style.top = `${Math.round(Math.max(8, Math.min(vpRect.height - pRect.height - 8, oy + ev.clientY - sy)))}px`; },
          onUp: () => { headerEl.style.cursor = 'grab'; }
        });
      });
      s.viewport.appendChild(panel);
      this.layersPanelEl = panel;
      this.refreshLayersPanel();
    }
  refreshLayersPanel() {
      const s = this.studio;
      if (!this.layersPanelEl?.isConnected) return;
      const listEl = this.layersPanelEl.querySelector('.qms-layers-list');
      if (!listEl) return;
      this.syncZOrder();
      listEl.innerHTML = '';
      if (s.zOrder.length === 0) {
        listEl.appendChild(makeElement('div', { style: { padding: '16px', textAlign: 'center', color: '#64748b', fontSize: '11.5px', fontStyle: 'italic' } }, 'Canvas is empty. Add an image or draw a curve.'));
        return;
      }

      let dragFromZ = null;
      const plateById = new Map(s.plates.map(p => [p.id, p])), annById = new Map((s.annotations || []).map(a => [a.id, a]));
      for (let i = s.zOrder.length - 1; i >= 0; i--) {
        const entry = s.zOrder[i], item = entry.kind === 'plate' ? plateById.get(entry.id) : annById.get(entry.id);
        if (!item) continue;
        const isSel = entry.kind === 'plate' ? s.selectedId === item.id : s.selectedAnnId === item.id;
        const dotColor = entry.kind === 'plate' ? '#38bdf8' : (item.color || '#00e676');
        const label = entry.kind === 'plate'
          ? `Image (${item.width}×${item.height})${item.garbageMask ? ' 🎭' : ''}`
          : (item.type === 'curve' ? `${item.isClosed ? '○ Ring' : '➔ Curve'}${item.text?.trim() ? ` "${item.text.trim().slice(0, 14)}"` : ''}` : (item.type === 'text_badge' ? `💬 "${(item.text || '').slice(0, 16)}"` : item.type));
        const atTop = i >= s.zOrder.length - 1, atBot = i <= 0;

        const thumb = entry.kind === 'plate'
          ? makeElement('img', {
              src: item.img instanceof HTMLCanvasElement ? item.img.toDataURL() : item.img.src,
              style: { width: '24px', height: '18px', objectFit: 'contain', borderRadius: '3px', background: '#050811', border: '1px solid #1e293b', flexShrink: '0' }
            })
          : makeElement('span', { style: { width: '10px', height: '10px', borderRadius: '50%', background: dotColor, flexShrink: '0' } });

        const row = makeElement('div', {
          className: 'qms-layer-row',
          draggable: 'true',
          style: {
            opacity: item._hidden ? '0.48' : '1',
            background: isSel ? 'rgba(0, 242, 254, 0.16)' : 'rgba(255, 255, 255, 0.03)',
            border: `1px solid ${isSel ? '#00f2fe' : 'rgba(255, 255, 255, 0.08)'}`
          },
          onclick: () => { if (entry.kind === 'plate') { s.selectedId = entry.id; s.selectedAnnId = null; } else { s.selectedAnnId = entry.id; s.selectedId = null; } s._renderAll(); }
        }, [
          makeElement('div', { style: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: '0', flex: '1' } }, [
            makeElement('span', { style: { fontSize: '11px', color: '#64748b', cursor: 'grab' }, title: 'Drag row to reorder' }, '⋮⋮'),
            makeElement('span', { style: { fontSize: '9.5px', fontFamily: 'monospace', color: '#64748b', minWidth: '18px' } }, `#${i + 1}`),
            thumb,
            makeElement('span', { style: { fontSize: '11px', color: isSel ? '#ffffff' : '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label)
          ]),
          makeElement('div', { style: { display: 'inline-flex', gap: '2px', flexShrink: '0' } }, [
            makeElement('button', { className: 'qms-btn', style: { padding: '2px 5px', fontSize: '10px' }, title: 'Show/Hide', onclick: (e) => { e.stopPropagation(); s._pushHistory(item._hidden ? 'Show Layer' : 'Hide Layer'); item._hidden = !item._hidden; s._renderAll(); } }, item._hidden ? '🙈' : '👁️'),
            makeElement('button', { className: 'qms-btn', disabled: atTop, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'Move up', onclick: (e) => { e.stopPropagation(); this.moveElementZ(entry.kind, entry.id, 1); } }, '▲'),
            makeElement('button', { className: 'qms-btn', disabled: atBot, style: { padding: '2px 5px', fontSize: '9.5px' }, title: 'Move down', onclick: (e) => { e.stopPropagation(); this.moveElementZ(entry.kind, entry.id, -1); } }, '▼'),
            makeElement('button', { className: 'qms-btn', style: { padding: '2px 5px', fontSize: '9.5px', color: '#ff7b72' }, title: 'Delete', onclick: (e) => { e.stopPropagation(); if (entry.kind === 'plate') { s.selectedId = entry.id; s._deleteSelectedPlate(); } else { s.selectedAnnId = entry.id; s.vector.deleteSelectedAnnotation(); } } }, '✕')
          ])
        ]);

        row.addEventListener('dragstart', (e) => {
          dragFromZ = i;
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(i));
          row.style.opacity = '0.5';
        });
        row.addEventListener('dragend', () => {
          row.style.opacity = item._hidden ? '0.48' : '1';
          listEl.querySelectorAll('.qms-layer-row').forEach(r => r.classList.remove('drop-above', 'drop-below'));
        });
        row.addEventListener('dragover', (e) => {
          if (dragFromZ === null || dragFromZ === i) return;
          e.preventDefault();
          const rect = row.getBoundingClientRect();
          const topHalf = (e.clientY - rect.top) < rect.height / 2;
          row.classList.toggle('drop-above', topHalf);
          row.classList.toggle('drop-below', !topHalf);
        });
        row.addEventListener('dragleave', () => {
          row.classList.remove('drop-above', 'drop-below');
        });
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('drop-above', 'drop-below');
          if (dragFromZ === null || dragFromZ === i) return;
          const rect = row.getBoundingClientRect();
          const topHalf = (e.clientY - rect.top) < rect.height / 2;
          let targetZ = topHalf ? i + 1 : i;
          if (dragFromZ < targetZ) targetZ--;
          targetZ = Math.max(0, Math.min(s.zOrder.length - 1, targetZ));
          if (targetZ === dragFromZ) return;
          s._pushHistory('Reorder Layer');
          const [movedEntry] = s.zOrder.splice(dragFromZ, 1);
          s.zOrder.splice(targetZ, 0, movedEntry);
          if (movedEntry.kind === 'ann') {
            const movedAnn = annById.get(movedEntry.id);
            if (movedAnn) movedAnn._tucked = s.zOrder.slice(targetZ + 1).some(z => z.kind === 'plate');
          }
          dragFromZ = null;
          s._renderAll();
          s.showToast('📑 Layer order updated');
        });

        listEl.appendChild(row);
      }
    }
  toggleExportCropMode(forceState = null) {
    const s = this.studio;
    s._isDrawingExportCrop = forceState !== null ? Boolean(forceState) : !s._isDrawingExportCrop;
    if (s.viewport) s.viewport.style.cursor = s._isDrawingExportCrop ? 'crosshair' : '';
    if (s._isDrawingExportCrop) { s._closePopover(); s.showToast('📐 Drag a rectangle on the canvas to frame export • Esc to cancel'); }
  }

  startExportCropDraw(e) {
        const s = this.studio, startPt = s._vpToStage(e), inv = 1 / (s.zoom || 1.0);
        s.trackPointerDrag(e, {
          onMove: (ev) => {
            const pt = s._vpToStage(ev);
            s.transientLayer.innerHTML = '';
            s.transientLayer.appendChild(makeElement('svg:rect', { x: Math.min(startPt[0], pt[0]), y: Math.min(startPt[1], pt[1]), width: Math.abs(pt[0] - startPt[0]), height: Math.abs(pt[1] - startPt[1]), fill: 'rgba(255, 215, 0, 0.12)', stroke: '#ffd700', 'stroke-width': String(2 * inv), 'stroke-dasharray': `${6 * inv},${4 * inv}` }));
          },
          onUp: (ev) => {
            s.transientLayer.innerHTML = '';
            const pt = s._vpToStage(ev), w = Math.round(Math.abs(pt[0] - startPt[0])), h = Math.round(Math.abs(pt[1] - startPt[1]));
            this.toggleExportCropMode(false);
            if (w > 20 && h > 20) {
              s._pushHistory('Set Export Crop');
              s.exportRect = { x: Math.round(Math.min(startPt[0], pt[0])), y: Math.round(Math.min(startPt[1], pt[1])), width: w, height: h };
              s._exportPreviewRect = null;
              s._renderAll();
              this._updateExportDialogStats?.();
              s.showToast(`📐 Export Crop set: ${w}×${h}px`);
            }
          },
          onCancel: () => {
            s.transientLayer.innerHTML = '';
            this.toggleExportCropMode(false);
          }
        });
      }

  renderExportCropOverlay() {
        const s = this.studio;
        const r = this.getActiveExportRect();
        if (!r || !s.controlsLayer) return;

        const inv = 1 / (s.zoom || 1.0), big = 10000;
        const ensureEditableRect = () => {
          if (!s.exportRect && s._exportPreviewRect) {
            s.exportRect = { ...s._exportPreviewRect };
            s._exportPreviewRect = null;
          }
          return s.exportRect || r;
        };

        s.controlsLayer.appendChild(makeElement('svg:path', {
          d: `M -${big} -${big} H ${big} V ${big} H -${big} Z M ${r.x} ${r.y} V ${r.y + r.height} H ${r.x + r.width} V ${r.y} Z`,
          fill: 'rgba(0, 0, 0, 0.45)', 'fill-rule': 'evenodd', style: { pointerEvents: 'none' }
        }));

        const frameHit = makeElement('svg:rect', {
          className: 'qms-export-overlay',
          x: r.x, y: r.y, width: r.width, height: r.height,
          fill: 'none', stroke: 'transparent', 'stroke-width': String(16 * inv),
          style: { cursor: 'move', pointerEvents: 'stroke' }
        });
        const frame = makeElement('svg:rect', {
          className: 'qms-export-overlay',
          x: r.x, y: r.y, width: r.width, height: r.height,
          fill: 'none', stroke: '#ffd700', 'stroke-width': String(2.2 * inv),
          'stroke-dasharray': `${8 * inv},${5 * inv}`, style: { pointerEvents: 'none' }
        });

        frameHit.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return; e.stopPropagation();
          const snap = s._captureSnapshot('Move Export Crop'), sx = e.clientX, sy = e.clientY;
          const targetR = ensureEditableRect();
          const ox = targetR.x, oy = targetR.y;
          let moved = false;
          s.trackPointerDrag(e, {
            onMove: (ev) => {
              const dx = Math.round((ev.clientX - sx) / s.zoom), dy = Math.round((ev.clientY - sy) / s.zoom);
              if (!moved && (dx || dy)) moved = true;
              targetR.x = ox + dx; targetR.y = oy + dy;
              s.controlsLayer.innerHTML = '';
              this.renderExportCropOverlay();
              this._updateExportDialogStats?.();
            },
            onUp: () => { if (moved) { s._commitSnapshot(snap); s._renderAll(); } },
            onCancel: () => { if (moved) { s._applySnapshot(snap); s._renderAll(); } }
          });
        });
        s.controlsLayer.append(frameHit, frame);

        const gSize = 10 * inv, half = gSize / 2;
        const handles = [
          { id: 'nw', x: r.x, y: r.y, cursor: 'nwse-resize' },
          { id: 'n', x: r.x + r.width / 2, y: r.y, cursor: 'ns-resize' },
          { id: 'ne', x: r.x + r.width, y: r.y, cursor: 'nesw-resize' },
          { id: 'e', x: r.x + r.width, y: r.y + r.height / 2, cursor: 'ew-resize' },
          { id: 'se', x: r.x + r.width, y: r.y + r.height, cursor: 'nwse-resize' },
          { id: 's', x: r.x + r.width / 2, y: r.y + r.height, cursor: 'ns-resize' },
          { id: 'sw', x: r.x, y: r.y + r.height, cursor: 'nesw-resize' },
          { id: 'w', x: r.x, y: r.y + r.height / 2, cursor: 'ew-resize' }
        ];
        handles.forEach(c => {
          const hit = makeElement('svg:rect', {
            className: 'qms-export-overlay',
            x: c.x - 10 * inv, y: c.y - 10 * inv, width: 20 * inv, height: 20 * inv,
            fill: 'transparent', style: { cursor: c.cursor, pointerEvents: 'all' }
          });
          const grip = makeElement('svg:rect', {
            className: 'qms-export-overlay',
            x: c.x - half, y: c.y - half, width: gSize, height: gSize, rx: String(2 * inv),
            fill: '#ffd700', stroke: '#070a13', 'stroke-width': String(1.5 * inv),
            style: { pointerEvents: 'none' }
          });
          hit.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            const snap = s._captureSnapshot('Resize Export Crop'), sx = e.clientX, sy = e.clientY;
            const targetR = ensureEditableRect(), stR = { ...targetR };
            let resized = false;
            s.trackPointerDrag(e, {
              onMove: (ev) => {
                const dx = (ev.clientX - sx) / s.zoom, dy = (ev.clientY - sy) / s.zoom;
                if (!resized && Math.hypot(dx, dy) > 1) resized = true;
                if (c.id.includes('e')) targetR.width = Math.max(40, Math.round(stR.width + dx));
                if (c.id.includes('s')) targetR.height = Math.max(40, Math.round(stR.height + dy));
                if (c.id.includes('w')) { const nw = Math.max(40, Math.round(stR.width - dx)); targetR.x = Math.round(stR.x + (stR.width - nw)); targetR.width = nw; }
                if (c.id.includes('n')) { const nh = Math.max(40, Math.round(stR.height - dy)); targetR.y = Math.round(stR.y + (stR.height - nh)); targetR.height = nh; }
                s.controlsLayer.innerHTML = '';
                this.renderExportCropOverlay();
                this._updateExportDialogStats?.();
              },
              onUp: () => { if (resized) { s._commitSnapshot(snap); s._renderAll(); } },
              onCancel: () => { if (resized) { s._applySnapshot(snap); s._renderAll(); } }
            });
          });
          s.controlsLayer.append(hit, grip);
        });

        if (s.floatingHeaderHost && !s.selectedId && !s._isExportDialogOpen && s.exportRect) {
          const vpW = s.viewport?.clientWidth || 800, vpH = s.viewport?.clientHeight || 500;
          const pill = makeElement('div', { className: 'qms-plate-header', style: { borderColor: '#ffd700' }, onmousedown: (e) => e.stopPropagation() }, [
            makeElement('span', { className: 'qms-dim-badge', style: { color: '#ffd700', fontWeight: '700' } }, `📐 Crop: ${r.width}×${r.height}`),
            makeElement('button', { className: 'qms-hdr-btn', style: { color: '#00e676' }, onclick: () => this.openExportDialog() }, '📤 Export'),
            makeElement('button', { className: 'qms-hdr-btn', style: { color: '#ff7b72' }, onclick: () => { s._pushHistory('Reset Export Crop'); s.exportRect = null; s._renderAll(); s.showToast('📐 Export crop reset to Auto'); } }, '✕ Auto')
          ]);
          s.floatingHeaderHost.appendChild(pill);
          pill.style.left = `${Math.round(Math.max(10, Math.min(vpW - (pill.offsetWidth || 210) - 10, r.x * s.zoom + s.panX)))}px`;
          pill.style.top = `${Math.round(Math.max(10, Math.min(vpH - (pill.offsetHeight || 30) - 10, r.y * s.zoom + s.panY - (pill.offsetHeight || 30) - 8)))}px`;
        }
      }

  async buildExportCanvas(options = {}) {
        const res = await this.buildExportComposite(options);
        return res ? res.canvas : null;
      }
  copySinglePlateToClipboard(plate, btn = null) {
    if (!plate?.img) return;
    const nw = plate.img.naturalWidth || plate.img.width || plate.width, nh = plate.img.naturalHeight || plate.img.height || plate.height;
    const c = document.createElement('canvas'); c.width = nw; c.height = nh;
    const ctx = c.getContext('2d');
    if (plate.backdropFill && !plate._lastHueOutputCanvas) { ctx.fillStyle = plate.backdropFill; ctx.fillRect(0, 0, nw, nh); }
    ctx.drawImage(plate.img, 0, 0, nw, nh);
    this.canvasToClipboard(c, btn, `📋 Copied PNG (${nw}×${nh})`);
  }

  async copyCompositeToClipboard(btn = null) {
    const s = this.studio;
    if (s._commitActiveTextEditor) s._commitActiveTextEditor();
    const c = await this.buildExportCanvas();
    if (!c) { s.showToast('Add an image or draw a curve first before copying'); return; }
    this.canvasToClipboard(c, btn, `📋 Copied PNG (${c.width}×${c.height}) to clipboard`);
  }

  canvasToClipboard(canvas, btn, toastMsg) {
      const s = this.studio;
      canvas.toBlob((blob) => {
        if (!blob) return;
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
          s.showToast('⚠️ Clipboard PNG write unsupported here — use 📤 Export → 💾 Save PNG');
          return;
        }
        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => {
          if (btn) { const orig = btn.textContent; btn.textContent = '✓ Copied!'; setTimeout(() => { btn.textContent = orig; }, 1600); }
          s.showToast(toastMsg);
        }).catch(() => s.showToast('⚠️ Browser blocked clipboard write — click 📤 Export → 💾 Save PNG to download directly'));
      }, 'image/png');
    }
  async downloadCompositePng() {
    const s = this.studio;
    if (s._commitActiveTextEditor) s._commitActiveTextEditor();
    const c = await this.buildExportCanvas();
    if (!c) { s.showToast('Add an image or draw a curve first before saving'); return; }
    c.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = `QuoraToys_${c.width}x${c.height}.png`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
      s.showToast(`💾 Saved ${c.width}×${c.height} PNG`);
    }, 'image/png');
  }

  getActiveExportRect() {
      const s = this.studio;
      if (s.exportRect && s.exportRect.width > 10 && s.exportRect.height > 10) return s.exportRect;
      if (s._exportPreviewRect && s._exportPreviewRect.width > 10 && s._exportPreviewRect.height > 10) return s._exportPreviewRect;
      return null;
    }

  openExportDialog(anchorBtn = null) {
      const s = this.studio;
      if (s._commitActiveTextEditor) s._commitActiveTextEditor();
      if (s._activePopover?.classList.contains('qms-export-pop')) {
        s._closePopover();
        return;
      }

      this.syncZOrder();
      const visiblePlates = s.plates.filter(p => !p._hidden);
      const visibleAnns = (s.annotations || []).filter(a => !a._hidden);
      if (visiblePlates.length === 0 && visibleAnns.length === 0) {
        s.showToast('Add an image or draw a curve first before exporting');
        return;
      }

      s._closePopover();
      if (!s.exportRect) {
        const autoBounds = StudioGeometry.computeExportBounds(
          { placedImages: visiblePlates, annotations: visibleAnns, exportRect: null, fontSize: s.prefs.fontSize, fontFamily: s.prefs.fontFamily },
          (t, fs, ff) => s.vector.measureTextBounds(t, fs, ff)
        );
        s._exportPreviewRect = { x: autoBounds.x, y: autoBounds.y, width: autoBounds.width, height: autoBounds.height };
      }
      s._isExportDialogOpen = true;
      s._renderAll();

      const p = s.prefs;
      const statsEl = makeElement('div', { style: { fontFamily: 'monospace', fontSize: '11.5px', color: '#ffd700', fontWeight: '700' } });
      const statusHint = makeElement('div', { style: { fontSize: '11px', color: '#94a3b8', lineHeight: '1.4' } });

      const refreshStats = () => {
        const r = this.getActiveExportRect();
        const sc = p.exportScale || 2;
        if (r) {
          statsEl.textContent = `${Math.round(r.width)} × ${Math.round(r.height)} px  (${Math.round(r.width * sc)} × ${Math.round(r.height * sc)} @ ${sc}x)`;
        }
        statusHint.textContent = s.exportRect
          ? '✂️ Custom dashed crop active — drag corners/edges to adjust.'
          : '📐 Proposed export border shown — drag dashed handles to crop, or export as-is.';
      };
      this._updateExportDialogStats = refreshStats;
      refreshStats();

      const scaleSeg = s._elSeg([['1', '1x'], ['2', '2x'], ['3', '3x']], String(p.exportScale || 2), (val) => {
        p.exportScale = parseInt(val, 10) || 2;
        s._saveStudioPrefs();
        refreshStats();
        pop.querySelectorAll('.qms-exp-scale-btn').forEach(b => b.classList.toggle('active', b.dataset.sc === val));
      });

      const bgSeg = s._elSeg([['alpha', '🏁 Transparent'], ['color', '🎨 Backdrop']], s.previewBg, (mode) => {
        s._setPreviewBg(mode);
      });

      const fitAllBtn = makeElement('button', {
        className: 'qms-btn',
        style: { flex: '1', justifyContent: 'center', fontSize: '11px' },
        title: 'Reset dashed export border to fit all visible items',
        onclick: () => {
          if (s.exportRect) { s._pushHistory('Reset Export Crop'); s.exportRect = null; }
          const autoB = StudioGeometry.computeExportBounds(
            { placedImages: s.plates.filter(pl => !pl._hidden), annotations: (s.annotations || []).filter(a => !a._hidden), exportRect: null, fontSize: s.prefs.fontSize, fontFamily: s.prefs.fontFamily },
            (t, fs, ff) => s.vector.measureTextBounds(t, fs, ff)
          );
          s._exportPreviewRect = { x: autoB.x, y: autoB.y, width: autoB.width, height: autoB.height };
          s._renderAll();
          refreshStats();
        }
      }, '↺ Fit All');

      const drawBoxBtn = makeElement('button', {
        className: 'qms-btn',
        style: { flex: '1', justifyContent: 'center', fontSize: '11px', color: '#ffd700' },
        title: 'Drag a fresh export box directly on the canvas',
        onclick: () => {
          this.toggleExportCropMode(true);
        }
      }, '⬚ Draw Box');

      const copyBtn = makeElement('button', {
        className: 'qms-btn primary',
        style: { flex: '1', justifyContent: 'center', padding: '7px 10px', fontSize: '11.5px' },
        onclick: async () => {
          await this.copyCompositeToClipboard(copyBtn);
        }
      }, '📋 Copy Clipboard');

      const saveBtn = makeElement('button', {
        className: 'qms-btn',
        style: { flex: '1', justifyContent: 'center', padding: '7px 10px', fontSize: '11.5px', color: '#00f2fe', borderColor: 'rgba(0, 242, 254, 0.5)' },
        onclick: async () => {
          await this.downloadCompositePng();
        }
      }, '💾 Save PNG');

      const pop = makeElement('div', {
        className: 'qms-popover qms-export-pop',
        onmousedown: (e) => e.stopPropagation()
      }, [
        makeElement('div', { className: 'qms-hue-hdr-row' }, [
          makeElement('span', { className: 'qms-pop-title', style: { color: '#ffd700' } }, '📤 Export Frame'),
          makeElement('button', {
            className: 'qms-btn', style: { padding: '2px 8px', fontSize: '10.5px' },
            onclick: () => s._closePopover()
          }, '✕ Done')
        ]),
        statsEl,
        statusHint,
        makeElement('div', { className: 'qms-alpha-pair' }, [
          makeElement('span', { className: 'qms-alpha-lbl' }, 'Resolution'),
          scaleSeg
        ]),
        makeElement('div', { className: 'qms-alpha-pair' }, [
          makeElement('span', { className: 'qms-alpha-lbl' }, 'Background'),
          bgSeg
        ]),
        makeElement('div', { style: { display: 'flex', gap: '6px' } }, [fitAllBtn, drawBoxBtn]),
        makeElement('div', { className: 'qms-alpha-divider', style: { gap: '7px' } }, [copyBtn, saveBtn])
      ]);

      s._positionAndBindPopover(pop, anchorBtn || s.exportTopBtn || '.qms-topbar', '.qms-export-overlay');
      if (s.viewport) {
        pop.style.left = 'auto';
        pop.style.right = '12px';
        pop.style.top = '10px';
      }
    }

  async buildExportComposite(options = {}) {
        const s = this.studio;
        this.syncZOrder();
        const visibleOrder = s.zOrder.filter(entry => {
          const item = entry.kind === 'plate' ? s.plates.find(p => p.id === entry.id) : (s.annotations || []).find(a => a.id === entry.id);
          return item && !item._hidden;
        });
        if (visibleOrder.length === 0) return null;
        const visiblePlates = s.plates.filter(p => !p._hidden), visibleAnns = (s.annotations || []).filter(a => !a._hidden);
        const activeRect = options.ignoreExportRect ? null : this.getActiveExportRect();
        const hasCustomRect = Boolean(!options.ignoreExportRect && s.exportRect && s.exportRect.width > 10 && s.exportRect.height > 10);
        const wantAlpha = Boolean(options.forceAlpha || s.previewBg === 'alpha');

        if (!visibleAnns.length && !hasCustomRect && visiblePlates.length === 1 && wantAlpha) {
          const p = visiblePlates[0], nw = p.img.naturalWidth || p.img.width || p.width, nh = p.img.naturalHeight || p.img.height || p.height;
          const c = document.createElement('canvas'); c.width = nw; c.height = nh;
          const ctx = c.getContext('2d');
          if (p.backdropFill && !p._lastHueOutputCanvas) { ctx.fillStyle = p.backdropFill; ctx.fillRect(0, 0, nw, nh); }
          ctx.drawImage(p.img, 0, 0, nw, nh);
          return { canvas: c, bounds: { x: p.x, y: p.y, width: p.width, height: p.height } };
        }

        const bounds = StudioGeometry.computeExportBounds(
          { placedImages: visiblePlates, annotations: visibleAnns, exportRect: activeRect, fontSize: s.prefs.fontSize, fontFamily: s.prefs.fontFamily },
          (t, fs, ff) => s.vector.measureTextBounds(t, fs, ff)
        );
        const scale = options.scale || s.prefs.exportScale || 2;
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(bounds.width * scale));
        out.height = Math.max(1, Math.round(bounds.height * scale));
        const ctx = out.getContext('2d'); ctx.scale(scale, scale);
        if (!wantAlpha && s.previewBg === 'color') {
          ctx.fillStyle = s.previewColor || 'rgb(15, 23, 42)';
          ctx.fillRect(0, 0, bounds.width, bounds.height);
        }

        const plateById = new Map(visiblePlates.map(p => [p.id, p])), annById = new Map(visibleAnns.map(a => [a.id, a]));
        const drawAnnBatch = async (anns) => {
          if (!anns.length) return;
          const svgBand = s.vector.createVectorBandSvg(anns, 1, false, 1);
          svgBand.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          svgBand.setAttribute('width', String(bounds.width)); svgBand.setAttribute('height', String(bounds.height));
          svgBand.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
          svgBand.removeAttribute('style');
          const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svgBand)], { type: 'image/svg+xml;charset=utf-8' }));
          await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => { ctx.drawImage(img, 0, 0, bounds.width, bounds.height); URL.revokeObjectURL(url); resolve(); };
            img.onerror = () => { URL.revokeObjectURL(url); resolve(); };
            img.src = url;
          });
        };

        let pendingAnns = [];
        for (const entry of visibleOrder) {
          if (entry.kind === 'ann') { const a = annById.get(entry.id); if (a) pendingAnns.push(a); }
          else if (entry.kind === 'plate') {
            if (pendingAnns.length > 0) { await drawAnnBatch(pendingAnns); pendingAnns = []; }
            const p = plateById.get(entry.id);
            if (p) {
              if (p.backdropFill && !p._lastHueOutputCanvas) { ctx.fillStyle = p.backdropFill; ctx.fillRect(p.x - bounds.x, p.y - bounds.y, p.width, p.height); }
              ctx.drawImage(p.img, p.x - bounds.x, p.y - bounds.y, p.width, p.height);
            }
          }
        }
        if (pendingAnns.length > 0) await drawAnnBatch(pendingAnns);
        return { canvas: out, bounds };
      }

  async flattenCompositeToPlate() {
        const s = this.studio;
        if (s._commitActiveTextEditor) s._commitActiveTextEditor();
        s._closePopover();

        const res = await this.buildExportComposite({ forceAlpha: true });
        if (!res || !res.canvas) {
          s.showToast('Add an image or draw a curve first before flattening');
          return null;
        }

        s._pushHistory('Flatten to Image Plate');
        s.plates.forEach(p => { if (!p._hidden) p._hidden = true; });
        (s.annotations || []).forEach(a => { if (!a._hidden) a._hidden = true; });

        const { canvas, bounds } = res;
        const plate = {
          id: 'plate_baked_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          img: canvas,
          originalImg: canvas,
          x: Math.round(bounds.x),
          y: Math.round(bounds.y),
          width: Math.max(20, Math.round(bounds.width)),
          height: Math.max(20, Math.round(bounds.height)),
          aspect: Math.max(20, Math.round(bounds.width)) / Math.max(1, Math.round(bounds.height)),
          hasAlpha: true,
          showMask: false,
          garbageMask: null,
          mattingInfo: null
        };

        s.plates.push(plate);
        s.zOrder.push({ kind: 'plate', id: plate.id });
        s.selectedId = plate.id;
        s.selectedAnnId = null;
        s._renderAll();
        s.showToast(`🥞 Baked ${canvas.width}×${canvas.height} plate (originals hidden in Layers • Ctrl+Z to undo)`);
        return plate;
      }
}

globalThis.MinimalStudioLayersExport = MinimalStudioLayersExport;
if (typeof module !== 'undefined' && module.exports) module.exports = MinimalStudioLayersExport;