/**
 * MinimalStudioVector
 * Handles kinetic drawstring strokes, cubic Bezier vector bands, arrowheads,
 * on-curve knots, counterfactual tangency rays, inline text editing, and mask stamping.
 */
class MinimalStudioVector {
  constructor(studio) {
    this.studio = studio;
    this._measureCtx = null;
  }

  cloneAnnotation(ann) {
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
    if (ann.beziers) copy.beziers = ann.beziers.map(seg => seg.map(pt => pt.slice()));
    return copy;
  }

  measureTextBounds(text, fontSize = 20, fontFamily = "'Architects Daughter', cursive, sans-serif") {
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

  getCurveTextAnchorInfo(ann) {
      if (ann.isClosed && ann.beziers?.length) {
        let cx = 0, cy = 0, count = 0;
        let bestPt = ann.beziers[0][0];
        ann.beziers.forEach(seg => {
          cx += seg[0][0]; cy += seg[0][1]; count++;
          if (seg[0][0] > bestPt[0]) bestPt = seg[0];
        });
        cx /= Math.max(1, count);
        cy /= Math.max(1, count);
        const anchorPt = [bestPt[0], bestPt[1]];
        const outVec = [anchorPt[0] - cx, anchorPt[1] - cy];
        const exitVec = Math.hypot(outVec[0], outVec[1]) > 1e-2 ? outVec : [1, 0];
        return { isAtEnd: false, anchorPt, exitVec };
      }
      const isAtEnd = (ann.textEnd === 'end');
      const seg = isAtEnd ? ann.beziers[ann.beziers.length - 1] : ann.beziers[0];
      const anchorPt = isAtEnd ? seg[3] : seg[0];
      const exitVec = isAtEnd
        ? [seg[3][0] - seg[2][0], seg[3][1] - seg[2][1]]
        : [seg[0][0] - seg[1][0], seg[0][1] - seg[1][1]];
      return { isAtEnd, anchorPt, exitVec };
    }
  createVectorBandSvg(anns, zIndex, interactive, zoomOverride = null) {
      const s = this.studio;
      const z = zoomOverride || s.zoom || 1.0;
      const p = s.prefs || {};
      const visibleAnns = (anns || []).filter(a => a && !a._hidden);

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const expand = (x, y, pad = 60) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        minX = Math.min(minX, x - pad);
        minY = Math.min(minY, y - pad);
        maxX = Math.max(maxX, x + pad);
        maxY = Math.max(maxY, y + pad);
      };
      visibleAnns.forEach(ann => {
        if (ann.type === 'curve' && ann.beziers?.length) {
          ann.beziers.forEach(seg => seg.forEach(pt => expand(pt[0], pt[1], 160)));
        } else if (ann.type === 'text_badge') {
          expand(ann.x, ann.y, 280);
        }
      });
      if (!Number.isFinite(minX)) { minX = -200; minY = -200; maxX = 1200; maxY = 900; }
      const fx = Math.floor(minX), fy = Math.floor(minY);
      const fw = Math.max(400, Math.ceil(maxX - fx)), fh = Math.max(400, Math.ceil(maxY - fy));
      const uid = `${zIndex}_${Math.random().toString(36).slice(2, 6)}`;
      const neonGlowId = `qms-neon-glow-${uid}`;
      const textGlowId = `qms-text-glow-${uid}`;
      const blurDev = Math.max(1.2, 4.4 / z).toFixed(2);
      const tightTextDev = Math.max(0.6, 1.5 / z).toFixed(2);
      const wideTextDev = Math.max(1.2, 4.2 / z).toFixed(2);

      const svg = makeElement('svg:svg', {
        className: 'qms-svg-band',
        style: {
          position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
          overflow: 'visible', pointerEvents: 'none', zIndex: String(zIndex)
        }
      });

      const defs = makeElement('svg:defs');
      defs.innerHTML = `
        <filter id="${neonGlowId}" filterUnits="userSpaceOnUse" x="${fx}" y="${fy}" width="${fw}" height="${fh}">
          <feGaussianBlur in="SourceGraphic" stdDeviation="${blurDev}" />
        </filter>
        <filter id="${textGlowId}" filterUnits="userSpaceOnUse" x="${fx}" y="${fy}" width="${fw}" height="${fh}">
          <feGaussianBlur in="SourceGraphic" stdDeviation="${tightTextDev}" result="tight" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="${wideTextDev}" result="wide" />
          <feMerge result="merged"><feMergeNode in="wide" /><feMergeNode in="tight" /></feMerge>
        </filter>`;

      const glowG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const shadowG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const strokeG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      const textG = makeElement('svg:g', { style: { pointerEvents: 'none' } });
      svg.append(defs, glowG, shadowG, strokeG, textG);

      const filterIds = { neonGlowId, textGlowId };
      visibleAnns.forEach(ann => {
        const isSelected = interactive && (ann.id === s.selectedAnnId);
        if (ann.type === 'curve') {
          this.renderCurveIntoLayers(ann, glowG, shadowG, strokeG, textG, z, p, isSelected, false, filterIds);
        } else if (ann.type === 'text_badge') {
          this.renderTextBadgeIntoLayers(ann, glowG, shadowG, textG, p, isSelected, false, filterIds);
        }
      });
      return svg;
    }

  renderCurveIntoLayers(ann, glowG, shadowG, strokeG, textG, z, p, isSelected, interactive, filterIds = null) {
        const s = this.studio;
        if (!ann.beziers || ann.beziers.length === 0) return;
        const d = StudioGeometry.beziersToSvgD(ann.beziers, ann.isClosed);
        const baseW = ann.strokeWidth || 3.2;
        const sw = baseW / z;
        const lineStyle = ann.lineStyle || 'classic';
        const arrowStyle = ann.arrowStyle || p.arrowStyle || 'concave';
        const col = ann.color || 'rgb(0, 230, 118)';
        const neonGlowUrl = `url(#${filterIds?.neonGlowId || 'qms-neon-glow'})`;

        if (lineStyle === 'neon') {
          const coreTint = StudioGeometry.getLuminousCoreColor(col, 0.42);
          glowG.appendChild(makeElement('svg:path', {
            d, stroke: col, 'stroke-width': String((baseW + 10) / z),
            'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
            style: { filter: neonGlowUrl, opacity: '0.72' }
          }));
          glowG.appendChild(makeElement('svg:path', {
            d, stroke: col, 'stroke-width': String((baseW + 3.0) / z),
            'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
            style: { opacity: '0.88' }
          }));
          strokeG.appendChild(makeElement('svg:path', {
            d, stroke: coreTint, 'stroke-width': String(Math.max(1.8, baseW * 0.62) / z),
            'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
            style: { pointerEvents: 'none' }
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

          const safeStemDir = (anchor, candidates) => {
            for (const pt of candidates) {
              const dx = pt[0] - anchor[0], dy = pt[1] - anchor[1];
              if (Math.hypot(dx, dy) > 1e-3) return StudioGeometry.normalize([dx, dy]);
            }
            return null;
          };

          if (mode === 'start' || mode === 'both') {
            const first = ann.beziers[0];
            const dir = safeStemDir(first[0], [first[1], first[2], first[3]]);
            if (dir) this.appendArrowheadMarker(glowG, shadowG, strokeG, first[0], dir, col, baseW, lineStyle, z, arrowStyle, filterIds);
          }
          if (mode === 'end' || mode === 'both') {
            const last = ann.beziers[ann.beziers.length - 1];
            const dir = safeStemDir(last[3], [last[2], last[1], last[0]]);
            if (dir) this.appendArrowheadMarker(glowG, shadowG, strokeG, last[3], dir, col, baseW, lineStyle, z, arrowStyle, filterIds);
          }
        }

        if (interactive) {
          const hitPath = makeElement('svg:path', {
            d, stroke: 'transparent', 'stroke-width': String(Math.max(18, baseW + 14) / z),
            'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none',
            style: { cursor: 'pointer', pointerEvents: 'stroke' }
          });
          hitPath.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || s._isSpaceDown || s.activeTool !== 'select') return;
            e.stopPropagation();
            this.handleCurveBodyMouseDown(ann, e);
          });
          hitPath.addEventListener('dblclick', (e) => {
            if (s.activeTool !== 'select') return;
            e.stopPropagation();
            const isEnd = ann.textEnd === 'end';
            const seg = isEnd ? ann.beziers[ann.beziers.length - 1] : ann.beziers[0];
            this.openInlineTextEditor(ann, isEnd ? seg[3] : seg[0], null);
          });
          strokeG.appendChild(hitPath);
        }

        if (ann.text && ann.text.trim() && !ann._isEditingText) {
          this.renderCurveAttachedText(ann, glowG, shadowG, textG, p, interactive, filterIds);
        }
      }
  appendArrowheadMarker(glowG, shadowG, strokeG, p0, exitVec, color, baseW, lineStyle, z, arrowStyle = 'concave', filterIds = null) {
      const geo = StudioGeometry.computeTerminalMarker(p0, exitVec, baseW, z, arrowStyle);
      const coreTint = StudioGeometry.getLuminousCoreColor(color, 0.42);
      const neonGlowUrl = `url(#${filterIds?.neonGlowId || 'qms-neon-glow'})`;

      if (geo.kind === 'circle') {
        if (lineStyle === 'neon') {
          glowG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r + 3.5 / z),
            fill: color, stroke: 'none', style: { filter: neonGlowUrl, opacity: '0.72' }
          }));
          glowG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r + 1.2 / z),
            fill: color, stroke: 'none', style: { opacity: '0.88' }
          }));
          strokeG.appendChild(makeElement('svg:circle', {
            cx: String(geo.cx), cy: String(geo.cy), r: String(Math.max(1.4, geo.r * 0.72)),
            fill: coreTint, stroke: 'none', style: { pointerEvents: 'none' }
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
          style: { filter: neonGlowUrl, opacity: '0.72' }
        }));
        glowG.appendChild(makeElement('svg:path', {
          d: geo.d, stroke: color, 'stroke-width': String(geo.midGlowWidth || (baseW + 3.0) / z), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          style: { opacity: '0.88' }
        }));
        strokeG.appendChild(makeElement('svg:path', {
          d: geo.d, stroke: coreTint, 'stroke-width': String(geo.coreWidth), fill: 'none',
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          style: { pointerEvents: 'none' }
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

  renderCurveAttachedText(ann, glowG, shadowG, textG, p, interactive, filterIds = null) {
      const { anchorPt, exitVec } = this.getCurveTextAnchorInfo(ann);
      const fontS = ann.fontSize || p.fontSize || 20;
      const fontF = ann.fontFamily || p.fontFamily;
      const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
      const manualEdge = (ann.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : null;
      const bounds = this.measureTextBounds(ann.text, fontS, fontF);
      const padX = boxStyle !== 'none' ? 8 : 4;
      const padY = boxStyle !== 'none' ? 4 : 2;
      const boxW = bounds.maxW + padX * 2;
      const boxH = bounds.totalH + padY * 2;
      const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, boxW, boxH, manualEdge, 15);
      ann.connectEdge = pl.connectEdge;

      let textAnchorX = pl.posX + padX;
      if (pl.textAnchorType === 'end') textAnchorX = pl.posX + boxW - padX;
      else if (pl.textAnchorType === 'middle') textAnchorX = pl.posX + boxW / 2;

      this.emitVectorTextGroup(
        ann, glowG, shadowG, textG, bounds,
        pl.posX, pl.posY, boxW, boxH, textAnchorX, pl.posY + padY + fontS * 0.88,
        pl.textAnchorType, pl.dBracket, boxStyle, fontS, fontF, false, interactive, filterIds
      );
    }

  renderTextBadgeIntoLayers(ann, glowG, shadowG, textG, p, isSelected, interactive, filterIds = null) {
      if (ann._isEditingText) return;
      const fontS = ann.fontSize || p.fontSize || 20;
      const fontF = ann.fontFamily || p.fontFamily;
      const boxStyle = ann.boxStyle || p.boxStyle || 'bracket';
      const bounds = this.measureTextBounds(ann.text || '', fontS, fontF);
      const padX = boxStyle !== 'none' ? 8 : 4;
      const padY = boxStyle !== 'none' ? 4 : 2;
      const boxW = bounds.maxW + padX * 2;
      const boxH = bounds.totalH + padY * 2;
      const bD = `M ${ann.x} ${ann.y} L ${ann.x} ${ann.y + boxH} L ${ann.x + boxW} ${ann.y + boxH}`;

      this.emitVectorTextGroup(
        ann, glowG, shadowG, textG, bounds,
        ann.x, ann.y, boxW, boxH, ann.x + padX, ann.y + padY + fontS * 0.88,
        'start', bD, boxStyle, fontS, fontF, isSelected, interactive, filterIds
      );
    }

  emitVectorTextGroup(ann, glowG, shadowG, textG, bounds, posX, posY, boxW, boxH, textAnchorX, textY, textAnchorType, dBracket, boxStyle, fontS, fontF, drawSelRect, interactive, filterIds = null) {
        const col = ann.color || 'rgb(0, 230, 118)';
        const isNeon = ann.lineStyle === 'neon';
        const textFill = isNeon ? StudioGeometry.getLuminousCoreColor(col, 0.42) : col;
        const borderW = 2.4;
        const neonGlowUrl = `url(#${filterIds?.neonGlowId || 'qms-neon-glow'})`;
        const textGlowUrl = `url(#${filterIds?.textGlowId || 'qms-text-glow'})`;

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
          const gg = makeElement('svg:g', { style: { pointerEvents: 'none', opacity: '0.84' } });
          if (boxStyle === 'bracket' && dBracket) {
            gg.appendChild(makeElement('svg:path', { d: dBracket, fill: 'none', stroke: col, 'stroke-width': String(borderW + 8), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { filter: neonGlowUrl } }));
            gg.appendChild(makeElement('svg:path', { d: dBracket, fill: 'none', stroke: col, 'stroke-width': String(borderW + 2.4), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
          } else if (boxStyle === 'box' || boxStyle === 'pill') {
            gg.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'none', stroke: col, 'stroke-width': String(borderW + 8), style: { filter: neonGlowUrl } }));
            gg.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'none', stroke: col, 'stroke-width': String(borderW + 2.4) }));
          }
          const tg = makeElement('svg:text', { x: textAnchorX, y: textY, fill: col, stroke: col, 'stroke-width': '3.0', 'stroke-linejoin': 'round', 'font-family': fontF, 'font-size': `${fontS}px`, 'font-weight': 'bold', 'text-anchor': textAnchorType, style: { filter: textGlowUrl } });
          bounds.lines.forEach((l, i) => tg.appendChild(makeElement('svg:tspan', { x: textAnchorX, dy: i === 0 ? '0' : `${bounds.lineHeight}px` }, l)));
          gg.appendChild(tg);
          glowG.appendChild(gg);
        }

        const g = makeElement('svg:g', {
          style: { cursor: interactive ? 'move' : 'default', userSelect: 'none', pointerEvents: interactive ? 'all' : 'none' }
        });
        g.appendChild(makeElement('svg:rect', { x: posX, y: posY, width: boxW, height: boxH, rx: boxStyle === 'pill' ? '18' : '5', fill: 'rgba(255,255,255,0.001)' }));

        if (drawSelRect) {
          g.appendChild(makeElement('svg:rect', {
            x: posX - 3, y: posY - 3, width: boxW + 6, height: boxH + 6, rx: '6',
            fill: 'none', stroke: '#00f2fe', 'stroke-width': '1.5', 'stroke-dasharray': '3,3', style: { pointerEvents: 'none' }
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
          g.addEventListener('pointerdown', (e) => {
            if (e.button === 2 || this.studio.activeTool !== 'select') return;
            e.stopPropagation();
            this.handleTextLabelMouseDown(ann, e);
          });
        }
        textG.appendChild(g);
      }

  renderCurveControls(curve, invScale) {
          const s = this.studio;
          if (!curve.vertices || s.activeTool === 'text') return;
          const activeIdx = Math.min(s.activeKnotIdx || 0, Math.max(0, curve.vertices.length - 1));
          s.activeKnotIdx = activeIdx;
          const vActive = curve.vertices[activeIdx];
          const isClosed = Boolean(curve.isClosed);

          if (s.activeTool === 'select' && vActive && curve.vertices.length >= 2) {
            const pt = vActive.point;
            const rayLen = 58 * invScale;
            const isStart = !isClosed && activeIdx === 0;
            const isEnd = !isClosed && activeIdx === curve.vertices.length - 1;
            const isInterior = isClosed || (!isStart && !isEnd);

            if (!vActive.isCusp && vActive.isExplicitTangent && typeof UpdateControlPoints !== 'undefined' && UpdateControlPoints.computeCounterfactualTangent) {
              const cf = UpdateControlPoints.computeCounterfactualTangent(curve.vertices, activeIdx, isClosed);
              const cfRay = isStart ? [-cf[0], -cf[1]] : cf;
              const cfEnd = [pt[0] + cfRay[0] * (rayLen - 4 * invScale), pt[1] + cfRay[1] * (rayLen - 4 * invScale)];
              s.controlsLayer.appendChild(makeElement('svg:line', {
                x1: pt[0], y1: pt[1],
                x2: cfEnd[0],
                y2: cfEnd[1],
                stroke: 'rgba(0, 242, 254, 0.5)', 'stroke-width': String(1.3 * invScale),
                'stroke-dasharray': `${3 * invScale},${3 * invScale}`, style: { pointerEvents: 'none' }
              }));
              s.controlsLayer.appendChild(makeElement('svg:circle', {
                cx: cfEnd[0], cy: cfEnd[1], r: String(2.5 * invScale),
                fill: 'none', stroke: 'rgba(0, 242, 254, 0.65)', 'stroke-width': String(1.1 * invScale),
                style: { pointerEvents: 'none' }
              }));
            }

            const drawHandle = (dir, side, color, title) => {
              const end = [pt[0] + dir[0] * rayLen, pt[1] + dir[1] * rayLen];
              s.controlsLayer.appendChild(makeElement('svg:line', {
                x1: pt[0], y1: pt[1], x2: end[0], y2: end[1],
                stroke: color, 'stroke-width': String(1.4 * invScale), 'stroke-linecap': 'round', style: { pointerEvents: 'none' }
              }));
              const hit = makeElement('svg:circle', {
                cx: end[0], cy: end[1], r: String(14 * invScale), fill: 'transparent',
                style: { cursor: 'crosshair', pointerEvents: 'all' }, title
              });
              const node = makeElement('svg:circle', {
                cx: end[0], cy: end[1], r: String(5.2 * invScale),
                fill: color, stroke: '#070a13', 'stroke-width': String(1.6 * invScale), style: { pointerEvents: 'none' }
              });
              hit.addEventListener('pointerdown', (e) => {
                if (e.button === 2) return;
                e.stopPropagation();
                this.handleTangentRayDrag(curve, activeIdx, side, e);
              });
              hit.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                this.resetKnotConstraints(curve, activeIdx);
              });
              hit.addEventListener('pointerenter', () => {
                s._setWhisper?.(vActive.isExplicitTangent
                  ? 'Tangent Handle · Drag to re-aim · Snap near dashed 0° auto ray or dbl-click to relax'
                  : 'Tangent Handle · Drag to aim angle (dashed preview shows natural path)');
              });
              s.controlsLayer.append(hit, node);
            };

            if (isStart && vActive.controlPoints?.[1]) {
              drawHandle(StudioGeometry.normalize([pt[0] - vActive.controlPoints[1][0], pt[1] - vActive.controlPoints[1][1]]), 'endpoint', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag to adjust start angle (dbl-click to reset)');
            } else if (isEnd && vActive.controlPoints?.[0]) {
              drawHandle(StudioGeometry.normalize([pt[0] - vActive.controlPoints[0][0], pt[1] - vActive.controlPoints[0][1]]), 'endpoint', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag to adjust end angle (dbl-click to reset)');
            } else if (isInterior) {
              const outDir = StudioGeometry.normalize([vActive.controlPoints[1][0] - pt[0], vActive.controlPoints[1][1] - pt[1]]);
              if (vActive.isCusp) {
                const inDir = StudioGeometry.normalize([vActive.controlPoints[0][0] - pt[0], vActive.controlPoints[0][1] - pt[1]]);
                drawHandle(inDir, 'in', '#f59e0b', 'Drag incoming tangency (snap 0° to make smooth)');
                drawHandle(outDir, 'out', '#f59e0b', 'Drag outgoing tangency (snap 0° to make smooth)');
              } else {
                const oppEnd = [pt[0] - outDir[0] * (rayLen * 0.72), pt[1] - outDir[1] * (rayLen * 0.72)];
                s.controlsLayer.appendChild(makeElement('svg:line', {
                  x1: pt[0], y1: pt[1], x2: oppEnd[0], y2: oppEnd[1],
                  stroke: vActive.isExplicitTangent ? 'rgba(255, 215, 0, 0.4)' : 'rgba(0, 242, 254, 0.35)',
                  'stroke-width': String(1.2 * invScale), 'stroke-dasharray': `${3 * invScale},${3 * invScale}`, style: { pointerEvents: 'none' }
                }));
                drawHandle(outDir, 'out', vActive.isExplicitTangent ? '#ffd700' : '#00f2fe', 'Drag tangent (Alt+Drag to break into cusp, dbl-click to reset)');
              }
            }
          }

          if (s.activeTool === 'select') {
            curve.vertices.forEach((v, idx) => {
              const isSel = idx === activeIdx, isCusp = !!v.isCusp;
              const hit = makeElement('svg:circle', { cx: v.point[0], cy: v.point[1], r: String(14 * invScale), fill: 'transparent', style: { cursor: 'move', pointerEvents: 'all' }, title: 'Drag knot to reshape (Right-click for options)' });
              let marker;
              if (isCusp) {
                const sz = (isSel ? 10 : 8.5) * invScale;
                marker = makeElement('svg:rect', {
                  x: v.point[0] - sz / 2, y: v.point[1] - sz / 2, width: sz, height: sz, rx: String(1.5 * invScale),
                  transform: `rotate(45, ${v.point[0]}, ${v.point[1]})`,
                  fill: isSel ? '#00f2fe' : '#f59e0b', stroke: '#fff', 'stroke-width': String(1.6 * invScale), style: { pointerEvents: 'none' }
                });
              } else {
                marker = makeElement('svg:circle', {
                  cx: v.point[0], cy: v.point[1], r: String((isSel ? 5.5 : 4.2) * invScale),
                  fill: isSel ? '#00f2fe' : '#00e676', stroke: '#fff', 'stroke-width': String(1.6 * invScale), style: { pointerEvents: 'none' }
                });
              }
              hit.addEventListener('pointerdown', (e) => { if (e.button === 2) return; e.stopPropagation(); this.handleKnotMouseDown(curve, idx, e); });
              hit.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); this.openKnotContextMenu(curve, idx, e); });
              hit.addEventListener('pointerenter', () => {
                const isEndpoint = !isClosed && (idx === 0 || idx === curve.vertices.length - 1);
                s._setWhisper?.(isEndpoint
                  ? `Endpoint #${idx + 1} · Drag to move (snaps near other endpoints/notes) · Right-click for knot menu`
                  : `Knot #${idx + 1} · Drag to reshape · K: ${isCusp ? 'Make smooth' : 'Sharp corner'} · Right-click for options`);
              });
              s.controlsLayer.append(hit, marker);
            });

            (curve.beziers || []).forEach((seg, segIdx) => {
              if (StudioGeometry.dist(seg[0], seg[3]) < 44 * invScale) return;
              const mid = StudioGeometry.evalCubicBezier(seg, 0.5);
              const midHit = makeElement('svg:circle', { cx: mid[0], cy: mid[1], r: String(11 * invScale), fill: 'transparent', style: { cursor: 'pointer', pointerEvents: 'all' }, title: 'Drag to split & bend segment here' });
              const midDot = makeElement('svg:circle', { cx: mid[0], cy: mid[1], r: String(3.2 * invScale), fill: '#f59e0b', stroke: '#fff', 'stroke-width': String(1 * invScale), opacity: '0.85', style: { pointerEvents: 'none' } });
              midHit.addEventListener('pointerdown', (e) => { if (e.button === 2) return; e.stopPropagation(); this.handleMidpointSplit(curve, segIdx, e); });
              midHit.addEventListener('pointerenter', () => { s._setWhisper?.('Segment Midpoint · Drag to add a knot & bend curve here'); });
              s.controlsLayer.append(midHit, midDot);
            });
          }
        }

  startDrawstringStroke(e, opts = {}) {
          const s = this.studio;
          const startPt = s._vpToStage(e);
          const drawTarget = s.activeTool === 'draw' ? (s.prefs.drawTarget || 'annotate') : 'annotate';
          let targetPlate = null;

          if (drawTarget === 'mask' || drawTarget === 'alpha') {
            targetPlate = s.getSelectedPlate() || s._hitTestPlate(startPt) || (s.plates.length === 1 ? s.plates[0] : null);
            if (!targetPlate) { s.showToast('Add or select an image first before drawing on Mask / Transparency'); return; }
            s.selectedId = targetPlate.id;
            s.selectedAnnId = null;
            s._armedNoteCurveId = null;
            if (drawTarget === 'mask') { s.matting.ensurePlateGarbageMask(targetPlate); targetPlate.showMask = true; }
          }

          let prevCursorPt = startPt, points = [startPt], hasExceededDeadzone = false, totalArcLen = 0;
          let tetherState = { cuspIndices: [], inSlackRedirect: false, slackIncomingDir: null, cuspAngleDeg: 45 };
          const invScale = 1 / (s.zoom || 1.0);
          const loopCloseRadius = Math.max(10, Math.min(28, 20 * invScale));
          const minLoopArc = 60 * invScale;

          const checkLoopClosing = (pts, tip) => {
            if (pts.length <= 6 || totalArcLen < minLoopArc) return false;
            return StudioGeometry.dist(tip, startPt) < loopCloseRadius;
          };

          const renderPreview = (pts, curTip, cursorPt, isSlack, didRewind, pendingCusp, isLoopClosing) => {
            s.transientLayer.innerHTML = '';
            const pathD = StudioGeometry.smoothPolylineToSvgD(pts);

            if (drawTarget === 'annotate') {
              const col = isLoopClosing ? '#00f2fe' : (s.prefs.currentColor || 'rgb(0, 230, 118)');
              const baseW = s.prefs.strokeWidth || 3.2;
              if (pts.length >= 2) {
                if (s.prefs.lineStyle === 'neon') {
                  s.transientLayer.appendChild(makeElement('svg:path', { d: pathD, stroke: col, 'stroke-width': String((baseW + 10) / s.zoom), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { filter: 'url(#qms-neon-glow)', opacity: '0.72' } }));
                  s.transientLayer.appendChild(makeElement('svg:path', { d: pathD, stroke: col, 'stroke-width': String((baseW + 3.0) / s.zoom), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', style: { opacity: '0.88' } }));
                  s.transientLayer.appendChild(makeElement('svg:path', { d: pathD, stroke: StudioGeometry.getLuminousCoreColor(col, 0.42), 'stroke-width': String(Math.max(1.8, baseW * 0.62) / s.zoom), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
                } else {
                  s.transientLayer.appendChild(makeElement('svg:path', { d: pathD, stroke: col, 'stroke-width': String(baseW / s.zoom), fill: isLoopClosing ? 'rgba(0, 242, 254, 0.08)' : 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
                }
              }
              if (isLoopClosing) {
                s.transientLayer.appendChild(makeElement('svg:circle', {
                  cx: startPt[0], cy: startPt[1], r: String(8 * invScale),
                  fill: 'rgba(0, 242, 254, 0.2)', stroke: '#00f2fe', 'stroke-width': String(1.6 * invScale)
                }));
              }
              let mode = s.prefs.arrowMode || 'end';
              if (mode === 'tip') mode = 'start';
              if (mode === 'tail') mode = 'end';
              const aStyle = s.prefs.arrowStyle || 'concave';
              if (!isLoopClosing && pts.length >= 2) {
                const drawPrevArrow = (p0, fromPt) => {
                  const dx = fromPt[0] - p0[0], dy = fromPt[1] - p0[1];
                  if (Math.hypot(dx, dy) < 1e-2) return;
                  const geo = StudioGeometry.computeTerminalMarker(p0, StudioGeometry.normalize([dx, dy]), baseW, s.zoom, aStyle);
                  if (geo.kind === 'circle') s.transientLayer.appendChild(makeElement('svg:circle', { cx: String(geo.cx), cy: String(geo.cy), r: String(geo.r), fill: col, stroke: 'none' }));
                  else s.transientLayer.appendChild(makeElement('svg:path', { d: geo.d, stroke: col, 'stroke-width': String(geo.effectiveWidth), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
                };
                if (mode === 'start' || mode === 'both') drawPrevArrow(pts[0], pts[1]);
                if (mode === 'end' || mode === 'both') drawPrevArrow(pts[pts.length - 1], pts[pts.length - 2]);
              }
            } else if (pts.length >= 2) {
              const isMask = drawTarget === 'mask';
              const strokeCol = isMask ? (s.prefs.drawMaskAction === 'erase' ? '#ffd700' : (s.prefs.maskColor || 'rgb(255, 45, 130)')) : (s.prefs.drawAlphaAction === 'restore' ? '#00e676' : '#00f2fe');
              const fillCol = isMask ? (s.prefs.drawMaskAction === 'erase' ? 'rgba(255, 215, 0, 0.16)' : 'rgba(255, 45, 130, 0.22)') : (s.prefs.drawAlphaAction === 'restore' ? 'rgba(0, 230, 118, 0.16)' : 'rgba(0, 242, 254, 0.18)');
              if ((isLoopClosing || s.prefs.drawClosedFill) && pts.length >= 3) {
                s.transientLayer.appendChild(makeElement('svg:path', { d: `${pathD} Z`, fill: fillCol, stroke: strokeCol, 'stroke-width': String(2 * invScale), 'stroke-dasharray': `${5 * invScale},${3 * invScale}` }));
              } else {
                s.transientLayer.appendChild(makeElement('svg:path', { d: pathD, stroke: strokeCol, 'stroke-opacity': '0.52', 'stroke-width': String(s.prefs.drawWidth || 28), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }));
              }
            }

            if (cursorPt && curTip) {
              s.transientLayer.appendChild(makeElement('svg:line', {
                x1: curTip[0], y1: curTip[1], x2: cursorPt[0], y2: cursorPt[1],
                stroke: didRewind ? '#f59e0b' : (isSlack ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.9)'),
                'stroke-width': String(1.6 * invScale), 'stroke-dasharray': isSlack ? `${3 * invScale},${3 * invScale}` : 'none'
              }));
            }
            if (curTip) s.transientLayer.appendChild(makeElement('svg:circle', { cx: curTip[0], cy: curTip[1], r: String(3.8 * invScale), fill: '#ffffff', stroke: didRewind ? '#f59e0b' : '#00e676', 'stroke-width': String(1.6 * invScale) }));

            const tetherLen = s.prefs.tetherLength || 32;
            const eraseR = Math.max(8, Math.min(s.prefs.eraseRadius || 20, Math.round(tetherLen * 0.62)));
            if (cursorPt && hasExceededDeadzone) {
              s.transientLayer.appendChild(makeElement('svg:circle', {
                cx: cursorPt[0], cy: cursorPt[1], r: String(eraseR),
                fill: didRewind ? 'rgba(245, 158, 11, 0.14)' : 'rgba(255, 255, 255, 0.03)',
                stroke: didRewind ? '#f59e0b' : 'rgba(255, 255, 255, 0.5)',
                'stroke-width': String(1.2 * invScale), 'stroke-dasharray': `${3 * invScale},${3 * invScale}`
              }));
            }
            (tetherState.cuspIndices || []).forEach(idx => {
              const cp = points[idx];
              if (!cp) return;
              const sz = 9 * invScale;
              s.transientLayer.appendChild(makeElement('svg:rect', { x: cp[0] - sz / 2, y: cp[1] - sz / 2, width: sz, height: sz, rx: String(1.5 * invScale), transform: `rotate(45, ${cp[0]}, ${cp[1]})`, fill: '#f59e0b', stroke: '#ffffff', 'stroke-width': String(1.5 * invScale) }));
            });
            if (pendingCusp && curTip) {
              const sz = 11 * invScale;
              s.transientLayer.appendChild(makeElement('svg:rect', { x: curTip[0] - sz / 2, y: curTip[1] - sz / 2, width: sz, height: sz, rx: String(1.5 * invScale), transform: `rotate(45, ${curTip[0]}, ${curTip[1]})`, fill: 'rgba(245, 158, 11, 0.35)', stroke: '#ffd700', 'stroke-width': String(1.8 * invScale) }));
            }
          };

          s.trackPointerDrag(e, {
            onMove: (ev) => {
              const pt = s._vpToStage(ev);
              if (ev.shiftKey) {
                hasExceededDeadzone = true;
                points = [startPt, pt];
                totalArcLen = StudioGeometry.dist(startPt, pt);
                tetherState = { cuspIndices: [], inSlackRedirect: false, slackIncomingDir: null, cuspAngleDeg: 45 };
                renderPreview(points, pt, pt, false, false, false, false);
                s._setWhisper?.(`Straight Line (${Math.round(totalArcLen)}px) · Release Shift for freehand curve`);
                return;
              }
              if (!hasExceededDeadzone && StudioGeometry.dist(pt, startPt) > 4) {
                hasExceededDeadzone = true;
                s.keyRouter?.markHoldUsed();
                renderPreview(points, startPt, pt, false, false, false, false);
              }
              if (!hasExceededDeadzone) { prevCursorPt = pt; return; }

              const tetherLen = s.prefs.tetherLength || 32;
              const eraseR = Math.max(8, Math.min(s.prefs.eraseRadius || 20, Math.round(tetherLen * 0.62)));
              const prevLen = points.length;
              const step = StudioGeometry.stepDrawstringTether(points, pt, tetherLen, eraseR, prevCursorPt, tetherState);
              points = step.points; prevCursorPt = pt;
              if (points.length > prevLen && points.length >= 2) {
                totalArcLen += StudioGeometry.dist(points[points.length - 2], points[points.length - 1]);
              }
              tetherState.cuspIndices = step.cuspIndices;
              tetherState.inSlackRedirect = step.inSlackRedirect;
              tetherState.slackIncomingDir = step.slackIncomingDir;

              const isLoopClosing = checkLoopClosing(points, step.curTip);
              renderPreview(isLoopClosing ? [...points, startPt] : points, step.curTip, pt, step.isSlack, step.didRewind, step.pendingCusp, isLoopClosing);

              if (isLoopClosing) s._setWhisper?.('○ Release to close into seamless Highlight Ring');
              else if (step.didRewind) s._setWhisper?.('↺ Backing up along curve tip…');
              else if (step.pendingCusp) s._setWhisper?.('◆ Sharp corner armed — pull out to lock cusp');
              else s._setWhisper?.('Drawing · Back into dashed circle to erase · Shift: Straight line · End at start: Ring');
            },
            onUp: () => {
              s.transientLayer.innerHTML = '';

              if (!hasExceededDeadzone || points.length < 2) {
                if (typeof opts.onNoDragClick === 'function') opts.onNoDragClick();
                else if (drawTarget === 'annotate') {
                  const hit = StudioGeometry.findNearestAnnotation(s.annotations || [], startPt, 18 / (s.zoom || 1), (t, fs, ff) => this.measureTextBounds(t, fs, ff));
                  if (hit) { s.selectedAnnId = hit.item.id; s.selectedId = null; s._armedNoteCurveId = null; s._renderAll(); }
                }
                return;
              }

              s.keyRouter?.markHoldUsed();
              const pts = [...points];
              const isLoopClosing = checkLoopClosing(pts, pts[pts.length - 1]);
              if (isLoopClosing) pts[pts.length - 1] = [startPt[0], startPt[1]];

              const fitted = StudioGeometry.fitPolylineWithCusps(pts, tetherState.cuspIndices || []);
              if (!fitted.beziers || fitted.beziers.length === 0) return;
              if (drawTarget === 'mask' && targetPlate) { this.applyBezierToGarbageMask(targetPlate, fitted.beziers, isLoopClosing || Boolean(s.prefs.drawClosedFill)); return; }
              if (drawTarget === 'alpha' && targetPlate) { this.applyBezierToPlateAlpha(targetPlate, fitted.beziers, isLoopClosing || Boolean(s.prefs.drawClosedFill)); return; }

              let vertices = StudioGeometry.beziersToVertices(fitted.beziers, fitted.vertexCuspIndices, isLoopClosing);
              let beziers = fitted.beziers;
              if (isLoopClosing && vertices.length >= 3) {
                beziers = StudioGeometry.verticesToBeziers(vertices, true);
              }

              let arrowMode = isLoopClosing ? 'none' : (s.prefs.arrowMode || 'end');
              if (arrowMode === 'tip') arrowMode = 'start';
              if (arrowMode === 'tail') arrowMode = 'end';

              s._pushHistory('Draw Curve');
              const rec = {
                id: 'curve_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                type: 'curve', beziers, vertices,
                color: s.prefs.currentColor || 'rgb(0, 230, 118)',
                strokeWidth: s.prefs.strokeWidth || 3.2,
                lineStyle: s.prefs.lineStyle || 'classic',
                arrowEnd: arrowMode, arrowStyle: s.prefs.arrowStyle || 'concave',
                textEnd: arrowMode === 'start' ? 'end' : 'start',
                isClosed: isLoopClosing, text: '',
                boxStyle: s.prefs.boxStyle || 'bracket',
                fontFamily: s.prefs.fontFamily, fontSize: s.prefs.fontSize || 20,
                connectEdge: null, manualEdge: false
              };
              s.annotations.push(rec);
              s.zOrder.push({ kind: 'ann', id: rec.id });
              s.selectedAnnId = rec.id; s.selectedId = null; s.activeKnotIdx = 0;
              s._armedNoteCurveId = rec.id;
              s._renderAll();
              s._setWhisper?.(isLoopClosing
                ? '○ Ring drawn · Press T/Enter or click "+ Note" to label · L: Open · Del: Remove'
                : 'Curve drawn · A: Arrow · X: Flip · L: Ring · T/Enter: Add note · D: Draw next');
            },
            onCancel: () => {
              s.transientLayer.innerHTML = '';
            }
          });
        }
  rasterizeBeziersMask(plate, beziers, closeAndFill = false) {
    const s = this.studio, base = plate.originalImg || plate.img;
    const natW = base.naturalWidth || base.width || plate.width, natH = base.naturalHeight || base.height || plate.height;
    const scaleX = natW / Math.max(1, plate.width), scaleY = natH / Math.max(1, plate.height);
    const nativeW = Math.max(2, (s.prefs.drawWidth || 28) * ((scaleX + scaleY) / 2));
    const blurPx = (Math.max(0, Math.min(100, s.prefs.drawFeather ?? 40)) / 100) * Math.max(1, nativeW * 0.42);

    const shapeCanvas = document.createElement('canvas');
    shapeCanvas.width = natW; shapeCanvas.height = natH;
    const ctx = shapeCanvas.getContext('2d');
    ctx.save();
    if (blurPx > 0.6) ctx.filter = `blur(${blurPx.toFixed(1)}px)`;
    ctx.beginPath();
    beziers.forEach((seg, idx) => {
      const p0x = (seg[0][0] - plate.x) * scaleX, p0y = (seg[0][1] - plate.y) * scaleY;
      const c1x = (seg[1][0] - plate.x) * scaleX, c1y = (seg[1][1] - plate.y) * scaleY;
      const c2x = (seg[2][0] - plate.x) * scaleX, c2y = (seg[2][1] - plate.y) * scaleY;
      const p3x = (seg[3][0] - plate.x) * scaleX, p3y = (seg[3][1] - plate.y) * scaleY;
      if (idx === 0) ctx.moveTo(p0x, p0y);
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p3x, p3y);
    });
    if (closeAndFill) { ctx.closePath(); ctx.fillStyle = '#ffffff'; ctx.fill(); }
    else { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = nativeW; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); }
    ctx.restore();
    return { shapeCanvas, natW, natH };
  }

  applyBezierToGarbageMask(plate, beziers, closeAndFill = false) {
    const s = this.studio;
    if (!plate || !beziers?.length) return;
    const gm = s.matting.ensurePlateGarbageMask(plate);
    plate.showMask = true;
    const preMaskSnap = document.createElement('canvas');
    preMaskSnap.width = gm.w; preMaskSnap.height = gm.h;
    preMaskSnap.getContext('2d').drawImage(gm.canvas, 0, 0);

    s._pushHistory(s.prefs.drawMaskAction === 'erase' ? 'Draw Erase Mask' : 'Draw Garbage Mask', { plateId: plate.id, frozenMaskCanvas: preMaskSnap });
    const { shapeCanvas, natW, natH } = this.rasterizeBeziersMask(plate, beziers, closeAndFill);
    const workMask = document.createElement('canvas');
    workMask.width = gm.w; workMask.height = gm.h;
    const wCtx = workMask.getContext('2d');
    wCtx.drawImage(preMaskSnap, 0, 0);

    if (s.prefs.drawMaskAction === 'erase') {
      wCtx.save(); wCtx.globalCompositeOperation = 'destination-out'; wCtx.drawImage(shapeCanvas, 0, 0, gm.w, gm.h); wCtx.restore();
    } else {
      const colored = document.createElement('canvas');
      colored.width = natW; colored.height = natH;
      const cCtx = colored.getContext('2d');
      cCtx.drawImage(shapeCanvas, 0, 0);
      cCtx.globalCompositeOperation = 'source-in';
      const [mr, mg, mb] = s.matting.parseRgbTuple(gm.color || s.prefs.maskColor);
      cCtx.fillStyle = `rgb(${mr}, ${mg}, ${mb})`;
      cCtx.fillRect(0, 0, natW, natH);
      wCtx.drawImage(colored, 0, 0, gm.w, gm.h);
    }

    gm.canvas = workMask;
    s.matting.reapplyActiveMaskEffect(plate);
    s.showToast(s.prefs.drawMaskAction === 'erase' ? `🧹 Erased ${closeAndFill ? 'filled loop' : 'stroke'} from Garbage Mask` : `🎭 Added ${closeAndFill ? 'filled loop' : 'stroke'} to Garbage Mask`);
  }

  applyBezierToPlateAlpha(plate, beziers, closeAndFill = false) {
    const s = this.studio;
    if (!plate || !beziers?.length) return;
    const base = plate.originalImg || plate.img;
    const w = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
    if (!w || !h) return;

    const preImgSnap = document.createElement('canvas');
    preImgSnap.width = w; preImgSnap.height = h;
    preImgSnap.getContext('2d').drawImage(plate.img, 0, 0, w, h);
    if (!plate._brushOrigCanvas) {
      const oc = document.createElement('canvas');
      oc.width = w; oc.height = h; oc.getContext('2d').drawImage(base, 0, 0, w, h);
      plate._brushOrigCanvas = oc;
    }

    s._pushHistory(s.prefs.drawAlphaAction === 'restore' ? 'Draw Restore Alpha' : 'Draw Erase Alpha', { plateId: plate.id, frozenImg: preImgSnap });
    const { shapeCanvas } = this.rasterizeBeziersMask(plate, beziers, closeAndFill);
    const work = document.createElement('canvas');
    work.width = w; work.height = h;
    const ctx = work.getContext('2d');
    ctx.drawImage(preImgSnap, 0, 0);

    if (s.prefs.drawAlphaAction === 'restore') {
      const patch = document.createElement('canvas');
      patch.width = w; patch.height = h;
      const pCtx = patch.getContext('2d');
      pCtx.drawImage(plate._brushOrigCanvas, 0, 0, w, h);
      pCtx.globalCompositeOperation = 'destination-in';
      pCtx.drawImage(shapeCanvas, 0, 0, w, h);
      ctx.drawImage(patch, 0, 0);
    } else {
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(shapeCanvas, 0, 0, w, h); ctx.restore();
    }

    plate.img = work; plate.hasAlpha = true; plate._lastHueOutputCanvas = null; plate._alphaCache = null;
    s._renderAll();
    s.showToast(s.prefs.drawAlphaAction === 'restore' ? `✨ Restored ${closeAndFill ? 'filled loop' : 'stroke'} from original` : `🏁 Erased ${closeAndFill ? 'filled loop' : 'stroke'} to transparency`);
  }

  handleCurveBodyMouseDown(ann, e, opts = {}) {
          const s = this.studio;
          s.selectedAnnId = ann.id; s.selectedId = null;
          s._divedSelectionId = null;
          const startPt = s._vpToStage(e);
          const hit = StudioGeometry.findNearestCurveHit([ann], startPt, 26 / (s.zoom || 1));
          const segIdx = hit ? hit.segIdx : 0, hitT = hit ? hit.t : 0.5;
          s.activeKnotIdx = hit ? (hitT < 0.5 ? segIdx : Math.min((ann.vertices?.length || 1) - 1, segIdx + 1)) : 0;
          s._renderAll();

          const shouldBend = Boolean(e.altKey || s.bendCurveMode);
          const snap = s._captureSnapshot(shouldBend ? 'Bend Curve' : 'Move Curve');
          const origVerts = (ann.vertices || []).map(v => [v.point[0], v.point[1]]);
          let didDrag = false, inserted = false;

          s.trackPointerDrag(e, {
            onMove: (ev) => {
              const pt = s._vpToStage(ev), dx = pt[0] - startPt[0], dy = pt[1] - startPt[1];
              if (!didDrag && Math.hypot(dx, dy) <= (5 / (s.zoom || 1))) return;
              didDrag = true;
              s._armedNoteCurveId = null;
              if (!shouldBend) {
                ann.vertices.forEach((v, idx) => { if (origVerts[idx]) { v.point[0] = Math.round(origVerts[idx][0] + dx); v.point[1] = Math.round(origVerts[idx][1] + dy); } });
                s._setWhisper?.(`Moving curve (${Math.round(dx)}, ${Math.round(dy)})`);
              } else {
                if (!inserted && ann.beziers?.[segIdx]) {
                  const { leftSeg, rightSeg } = StudioGeometry.splitBezierAtT(ann.beziers[segIdx], hitT);
                  const prevFlags = ann.vertices.map(v => ({ isExplicit: !!v.isExplicitTangent, offset: v.tangentAngleOffset || 0, isCusp: !!v.isCusp, cuspIn: v.cuspInAngleOffset || 0, cuspOut: v.cuspOutAngleOffset || 0 }));
                  prevFlags.splice(segIdx + 1, 0, { isExplicit: false, offset: 0, isCusp: false, cuspIn: 0, cuspOut: 0 });
                  ann.beziers.splice(segIdx, 1, leftSeg, rightSeg);
                  ann.vertices = StudioGeometry.beziersToVertices(ann.beziers, [], Boolean(ann.isClosed));
                  ann.vertices.forEach((nv, k) => {
                    const f = prevFlags[k];
                    if (f) { nv.isCusp = f.isCusp; nv.cuspInAngleOffset = f.cuspIn; nv.cuspOutAngleOffset = f.cuspOut; if (f.isExplicit) { nv.isExplicitTangent = true; nv.tangentAngleOffset = f.offset; } }
                  });
                  s.activeKnotIdx = segIdx + 1; inserted = true;
                }
                const k = ann.vertices?.[s.activeKnotIdx];
                if (k) { k.point[0] = Math.round(pt[0]); k.point[1] = Math.round(pt[1]); }
                s._setWhisper?.('Bending curve through cursor…');
              }
              ann.beziers = StudioGeometry.verticesToBeziers(ann.vertices, Boolean(ann.isClosed));
              s._renderAll();
            },
            onUp: () => {
              if (didDrag) s._commitSnapshot(snap);
              else if (opts.wasAlreadySelected && opts.cycleCandidates?.length > 1) {
                s._armedNoteCurveId = null;
                const curIdx = opts.cycleCandidates.findIndex(h => h.id === ann.id);
                const nextIdx = (curIdx + 1) % opts.cycleCandidates.length;
                s._selectHit(opts.cycleCandidates[nextIdx], `${nextIdx + 1} of ${opts.cycleCandidates.length} · `);
              }
            },
            onCancel: () => {
              if (didDrag) { s._applySnapshot(snap); s._renderAll(); }
            }
          });
        }

  handleKnotMouseDown(curve, idx, e) {
        const s = this.studio;
        s.selectedAnnId = curve.id; s.selectedId = null; s.activeKnotIdx = idx; s._renderAll();
        const knot = curve.vertices?.[idx];
        if (!knot) return;

        const snap = s._captureSnapshot('Move Knot');
        const sx = e.clientX, sy = e.clientY, ox = knot.point[0], oy = knot.point[1];
        const isEndpoint = !curve.isClosed && (idx === 0 || idx === curve.vertices.length - 1);
        const snapTol = 14 / (s.zoom || 1.0);
        const inv = 1 / (s.zoom || 1.0);
        let moved = false;

        const findSnapTarget = (x, y) => {
          if (!isEndpoint) return null;
          let best = null, bestD = snapTol;
          const p = s.prefs || {};
          (s.annotations || []).forEach(other => {
            if (other.id === curve.id || other._hidden) return;
            if (other.type === 'curve' && other.beziers?.length) {
              const cand = [other.beziers[0][0], other.beziers[other.beziers.length - 1][3]];
              cand.forEach(c => {
                const d = Math.hypot(c[0] - x, c[1] - y);
                if (d < bestD) { bestD = d; best = { pt: c, label: 'Connected to curve end' }; }
              });
            } else if (other.type === 'text_badge') {
              const boxStyle = other.boxStyle || p.boxStyle || 'bracket';
              const padX = boxStyle !== 'none' ? 8 : 4, padY = boxStyle !== 'none' ? 4 : 2;
              const b = this.measureTextBounds(other.text || '', other.fontSize || p.fontSize || 20, other.fontFamily || p.fontFamily);
              const bw = b.maxW + padX * 2, bh = b.totalH + padY * 2;
              const anchors = [
                [other.x, other.y + bh / 2],
                [other.x + bw, other.y + bh / 2],
                [other.x + bw / 2, other.y],
                [other.x + bw / 2, other.y + bh]
              ];
              anchors.forEach(a => {
                const d = Math.hypot(a[0] - x, a[1] - y);
                if (d < bestD) { bestD = d; best = { pt: a, label: 'Connected to note edge' }; }
              });
            }
          });
          return best;
        };

        s.trackPointerDrag(e, {
          onMove: (ev) => {
            const dx = (ev.clientX - sx) / s.zoom, dy = (ev.clientY - sy) / s.zoom;
            if (!moved && Math.hypot(dx, dy) > 2) moved = true;
            let nx = Math.round(ox + dx), ny = Math.round(oy + dy);
            s.transientLayer.innerHTML = '';
            const snapHit = !ev.shiftKey ? findSnapTarget(nx, ny) : null;
            if (snapHit) {
              nx = Math.round(snapHit.pt[0]);
              ny = Math.round(snapHit.pt[1]);
              s.transientLayer.appendChild(makeElement('svg:circle', {
                cx: nx, cy: ny, r: String(10 * inv),
                fill: 'rgba(0, 242, 254, 0.16)', stroke: '#00f2fe', 'stroke-width': String(1.6 * inv)
              }));
              s._setWhisper?.(`🧲 ${snapHit.label} (hold Shift for free move)`);
            } else {
              s._setWhisper?.(`Knot #${idx + 1} (${nx}, ${ny})${isEndpoint ? ' · Snap near note/curve end' : ''}`);
            }
            knot.point[0] = nx; knot.point[1] = ny;
            curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, Boolean(curve.isClosed));
            s._renderAll();
          },
          onUp: () => {
            s.transientLayer.innerHTML = '';
            if (moved) s._commitSnapshot(snap);
          },
          onCancel: () => {
            s.transientLayer.innerHTML = '';
            if (moved) { s._applySnapshot(snap); s._renderAll(); }
          }
        });
      }

  handleTangentRayDrag(curve, knotIdx, side, e) {
        const s = this.studio, vertices = curve.vertices, v = vertices?.[knotIdx];
        if (!v) return;
        const isClosed = Boolean(curve.isClosed);
        const snap = s._captureSnapshot('Adjust Tangency');
        const isStart = !isClosed && knotIdx === 0;
        const isInterior = isClosed || (!isStart && knotIdx !== vertices.length - 1);
        const pt = v.point;

        if (isInterior && !v.isCusp && e.altKey) {
          StudioGeometry.setVertexCuspState(vertices, knotIdx, true);
          curve.beziers = StudioGeometry.verticesToBeziers(vertices, isClosed);
          s._renderAll(); s.showToast('◆ Broke smooth knot into cusp');
        }

        if (!v._naturalTangent && typeof UpdateControlPoints !== 'undefined' && UpdateControlPoints.computeNaturalBaselines) {
          UpdateControlPoints.computeNaturalBaselines(vertices, 8, isClosed);
        }
        const baseNat = v._naturalTangent || [1, 0];
        const baseRay = isStart ? [-baseNat[0], -baseNat[1]] : baseNat;
        const baseAng = Math.atan2(baseRay[1], baseRay[0]);
        const cfBase = (typeof UpdateControlPoints !== 'undefined' && UpdateControlPoints.computeCounterfactualTangent)
          ? UpdateControlPoints.computeCounterfactualTangent(vertices, knotIdx, isClosed) : baseNat;
        const cfRay = isStart ? [-cfBase[0], -cfBase[1]] : cfBase;
        const cfAng = Math.atan2(cfRay[1], cfRay[0]);

        let cfGhostPathD = '';
        if (!v.isCusp) {
          const cfClones = vertices.map((cv, ci) => ({
            point: cv.point.slice(),
            controlPoints: [cv.point.slice(), cv.point.slice()],
            curvature: ci === knotIdx ? 1.0 : (cv.curvature || 1.0),
            balance: ci === knotIdx ? 1.0 : (cv.balance || 1.0),
            isCusp: ci === knotIdx ? false : Boolean(cv.isCusp),
            isExplicitTangent: ci === knotIdx ? false : Boolean(cv.isExplicitTangent),
            tangentAngleOffset: ci === knotIdx ? 0 : (cv.tangentAngleOffset || 0),
            cuspInAngleOffset: ci === knotIdx ? 0 : (cv.cuspInAngleOffset || 0),
            cuspOutAngleOffset: ci === knotIdx ? 0 : (cv.cuspOutAngleOffset || 0)
          }));
          const cfBeziers = StudioGeometry.verticesToBeziers(cfClones, isClosed);
          cfGhostPathD = StudioGeometry.beziersToSvgD(cfBeziers, isClosed);
        }

        const drawAngleHud = (refAng, curAng, deltaRad, isSnapped, accentCol, text) => {
          const inv = 1 / (s.zoom || 1.0), rayLen = 58 * inv, arcR = 24 * inv, badgeR = rayLen + 30 * inv;
          const ptAt = (a, r) => [pt[0] + Math.cos(a) * r, pt[1] + Math.sin(a) * r];
          s.transientLayer.innerHTML = '';

          if (cfGhostPathD && !isSnapped) {
            s.transientLayer.appendChild(makeElement('svg:path', {
              d: cfGhostPathD, fill: 'none', stroke: 'rgba(0, 242, 254, 0.34)',
              'stroke-width': String(Math.max(1.5, (curve.strokeWidth || 3.2) * 0.7) * inv),
              'stroke-dasharray': `${5 * inv},${4 * inv}`, 'stroke-linecap': 'round'
            }));
          }

          const refEnd = ptAt(refAng, rayLen);
          s.transientLayer.appendChild(makeElement('svg:line', {
            x1: pt[0], y1: pt[1], x2: refEnd[0], y2: refEnd[1],
            stroke: isSnapped ? '#00f2fe' : 'rgba(0, 242, 254, 0.55)',
            'stroke-width': String((isSnapped ? 2.0 : 1.3) * inv), 'stroke-dasharray': `${3 * inv},${3 * inv}`
          }));
          s.transientLayer.appendChild(makeElement('svg:circle', {
            cx: refEnd[0], cy: refEnd[1], r: String((isSnapped ? 6 : 3.5) * inv),
            fill: isSnapped ? 'rgba(0, 242, 254, 0.25)' : 'none', stroke: '#00f2fe', 'stroke-width': String(1.2 * inv)
          }));
          if (!isSnapped && Math.abs(deltaRad) > 0.015) {
            const a0 = ptAt(refAng, arcR), a1 = ptAt(curAng, arcR);
            s.transientLayer.appendChild(makeElement('svg:path', {
              d: `M ${a0[0]} ${a0[1]} A ${arcR} ${arcR} 0 ${Math.abs(deltaRad) > Math.PI ? 1 : 0} ${deltaRad > 0 ? 1 : 0} ${a1[0]} ${a1[1]}`,
              fill: 'none', stroke: accentCol, 'stroke-width': String(1.8 * inv), 'stroke-opacity': '0.85'
            }));
          }
          const lp = ptAt(curAng, badgeR), bw = Math.max(48, text.length * 7 + 14) * inv, bh = 19 * inv;
          s.transientLayer.appendChild(makeElement('svg:rect', { x: lp[0] - bw / 2, y: lp[1] - bh / 2, width: bw, height: bh, rx: String(5 * inv), fill: 'rgba(9, 13, 22, 0.95)', stroke: accentCol, 'stroke-width': String(1.2 * inv) }));
          s.transientLayer.appendChild(makeElement('svg:text', { x: lp[0], y: lp[1] + 0.5 * inv, fill: accentCol, 'font-size': `${10.5 * inv}px`, 'font-family': 'monospace', 'font-weight': '700', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text));
        };

        let snappedToSmooth = false, collinearSmoothDir = null, moved = false;
        s.trackPointerDrag(e, {
          onMove: (ev) => {
            moved = true;
            const [mx, my] = s._vpToStage(ev), cursorAngle = Math.atan2(my - pt[1], mx - pt[0]);
            if (isInterior && v.isCusp) {
              const otherCp = side === 'in' ? v.controlPoints[1] : v.controlPoints[0];
              const otherDir = StudioGeometry.normalize([otherCp[0] - pt[0], otherCp[1] - pt[1]]);
              const colAng = Math.atan2(-otherDir[1], -otherDir[0]), kink = StudioGeometry.normalizeAngle(cursorAngle - colAng);
              snappedToSmooth = Math.abs(kink) < 0.095;
              const finalAng = snappedToSmooth ? colAng : cursorAngle;
              collinearSmoothDir = side === 'out' ? [Math.cos(colAng), Math.sin(colAng)] : otherDir;
              if (side === 'in') v.cuspInAngleOffset = StudioGeometry.normalizeAngle(finalAng - Math.atan2((v._naturalInTangent || [-1, 0])[1], (v._naturalInTangent || [-1, 0])[0]));
              else v.cuspOutAngleOffset = StudioGeometry.normalizeAngle(finalAng - Math.atan2((v._naturalOutTangent || [1, 0])[1], (v._naturalOutTangent || [1, 0])[0]));
              curve.beziers = StudioGeometry.verticesToBeziers(vertices, isClosed);
              s._renderAll();
              const deg = Math.round(kink * (180 / Math.PI));
              drawAngleHud(colAng, finalAng, kink, snappedToSmooth, snappedToSmooth ? '#00f2fe' : '#f59e0b', snappedToSmooth ? '⚡ 0° SMOOTH' : `${deg > 0 ? '+' : ''}${deg}°`);
              s._setWhisper?.(snappedToSmooth ? '⚡ Snapped to smooth continuous tangent' : `Corner wing ${deg > 0 ? '+' : ''}${deg}° (swing to 0° to rejoin smooth)`);
              return;
            }

            const displayDelta = StudioGeometry.normalizeAngle(cursorAngle - cfAng);
            const isNaturalSnap = Math.abs(displayDelta) < 0.087;
            if (isNaturalSnap) { v.isExplicitTangent = false; v.tangentAngleOffset = 0; }
            else { v.isExplicitTangent = true; v.tangentAngleOffset = StudioGeometry.normalizeAngle(cursorAngle - baseAng); }
            curve.beziers = StudioGeometry.verticesToBeziers(vertices, isClosed);
            s._renderAll();
            const deg = Math.round(displayDelta * (180 / Math.PI));
            drawAngleHud(cfAng, isNaturalSnap ? cfAng : cursorAngle, displayDelta, isNaturalSnap, isNaturalSnap ? '#00f2fe' : '#ffd700', isNaturalSnap ? '⚡ 0° Auto' : `${deg > 0 ? '+' : ''}${deg}°`);
            s._setWhisper?.(isNaturalSnap ? '⚡ Auto natural tangent (dashed counterfactual path)' : `Explicit tangent ${deg > 0 ? '+' : ''}${deg}° vs natural counterfactual`);
          },
          onUp: () => {
            s.transientLayer.innerHTML = '';
            if (isInterior && v.isCusp && snappedToSmooth && collinearSmoothDir) {
              StudioGeometry.setVertexCuspState(vertices, knotIdx, false, collinearSmoothDir);
              curve.beziers = StudioGeometry.verticesToBeziers(vertices, isClosed);
              s.showToast('● Snapped 0° Smooth Point');
            }
            if (moved) s._commitSnapshot(snap);
            s._renderAll();
          },
          onCancel: () => {
            s.transientLayer.innerHTML = '';
            if (moved) { s._applySnapshot(snap); s._renderAll(); }
          }
        });
      }

  handleMidpointSplit(curve, segIdx, e) {
      const s = this.studio;
      if (!curve?.beziers?.[segIdx]) return;
      const isClosed = Boolean(curve.isClosed);
      s._pushHistory('Split Curve');
      const { leftSeg, rightSeg } = StudioGeometry.splitBezierAtT(curve.beziers[segIdx], 0.5);
      const prevFlags = curve.vertices.map(v => ({ isExplicit: !!v.isExplicitTangent, offset: v.tangentAngleOffset || 0, isCusp: !!v.isCusp, cuspIn: v.cuspInAngleOffset || 0, cuspOut: v.cuspOutAngleOffset || 0 }));
      prevFlags.splice(segIdx + 1, 0, { isExplicit: false, offset: 0, isCusp: false, cuspIn: 0, cuspOut: 0 });
      curve.beziers.splice(segIdx, 1, leftSeg, rightSeg);
      curve.vertices = StudioGeometry.beziersToVertices(curve.beziers, [], isClosed);
      curve.vertices.forEach((nv, k) => {
        const f = prevFlags[k];
        if (f) { nv.isCusp = f.isCusp; nv.cuspInAngleOffset = f.cuspIn; nv.cuspOutAngleOffset = f.cuspOut; if (f.isExplicit) { nv.isExplicitTangent = true; nv.tangentAngleOffset = f.offset; } }
      });
      this.handleKnotMouseDown(curve, segIdx + 1, e);
    }

  openKnotContextMenu(curve, idx, e) {
        const s = this.studio;
        const host = s.getPopupHost ? s.getPopupHost() : document.body;
        host.querySelector?.('#qms-knot-menu')?.remove();
        const isClosed = Boolean(curve.isClosed);
        const menu = makeElement('div', {
          id: 'qms-knot-menu',
          className: 'qms-knot-menu',
          style: {
            top: `${Math.max(8, Math.min(window.innerHeight - 180, e.clientY + 4))}px`,
            left: `${Math.max(8, Math.min(window.innerWidth - 180, e.clientX + 4))}px`
          },
          onmousedown: (ev) => ev.stopPropagation()
        });
        const addOpt = (label, fn) => menu.appendChild(makeElement('button', { className: 'qms-btn', style: { border: 'none', justifyContent: 'flex-start', width: '100%' }, onclick: () => { menu.remove(); fn(); } }, label));
        if (isClosed || (idx > 0 && idx < curve.vertices.length - 1)) addOpt(curve.vertices[idx]?.isCusp ? '● Smooth Point [K]' : '◆ Sharp Cusp [K]', () => { s.activeKnotIdx = idx; this.toggleActiveKnotCusp(curve); });
        addOpt('↺ Reset Knot [0]', () => this.resetKnotConstraints(curve, idx));
        if (curve.vertices.length > 2) {
          addOpt('📏 Straighten Line [S]', () => {
            s._pushHistory('Straighten');
            const v0 = curve.vertices[0], v1 = curve.vertices[curve.vertices.length - 1];
            [v0, v1].forEach(v => Object.assign(v, { tangentAngleOffset: 0, cuspInAngleOffset: 0, cuspOutAngleOffset: 0, curvature: 1.0, balance: 1.0, isCusp: false, isExplicitTangent: false }));
            curve.isClosed = false;
            curve.vertices = [v0, v1];
            curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, false);
            s.activeKnotIdx = 0; s._renderAll();
          });
          addOpt('🗑️ Delete Knot', () => {
            s._pushHistory('Delete Knot');
            curve.vertices.splice(idx, 1);
            if (curve.vertices.length < 3 && curve.isClosed) curve.isClosed = false;
            curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, Boolean(curve.isClosed));
            s.activeKnotIdx = Math.max(0, Math.min(idx, curve.vertices.length - 1));
            s._renderAll();
          });
        }
        host.appendChild(menu);
        const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('mousedown', close); } };
        setTimeout(() => document.addEventListener('mousedown', close), 40);
      }
  handleTextLabelMouseDown(ann, e) {
          const s = this.studio;
          s.selectedAnnId = ann.id; s.selectedId = null; s._armedNoteCurveId = null;
          const isCurve = ann.type === 'curve', isEnd = isCurve && ann.textEnd === 'end';
          const origVerts = isCurve ? ann.vertices.map(v => [v.point[0], v.point[1]]) : null;
          const ox = isCurve ? 0 : ann.x, oy = isCurve ? 0 : ann.y, sx = e.clientX, sy = e.clientY;
          const moveEndOnly = isCurve && !ann.isClosed && Boolean(e.altKey || e.metaKey);
          const snap = s._captureSnapshot('Move Text');
          let moved = false;

          s.trackPointerDrag(e, {
            onMove: (ev) => {
              const dx = (ev.clientX - sx) / s.zoom, dy = (ev.clientY - sy) / s.zoom;
              if (!moved && Math.hypot(dx, dy) <= 4) return;
              moved = true;
              if (isCurve) {
                if (moveEndOnly) { const kIdx = isEnd ? ann.vertices.length - 1 : 0; ann.vertices[kIdx].point[0] = Math.round(origVerts[kIdx][0] + dx); ann.vertices[kIdx].point[1] = Math.round(origVerts[kIdx][1] + dy); }
                else ann.vertices.forEach((v, i) => { v.point[0] = Math.round(origVerts[i][0] + dx); v.point[1] = Math.round(origVerts[i][1] + dy); });
                ann.beziers = StudioGeometry.verticesToBeziers(ann.vertices, Boolean(ann.isClosed));
              } else { ann.x = Math.round(ox + dx); ann.y = Math.round(oy + dy); }
              s._renderAll();
            },
            onUp: () => {
              if (moved) s._commitSnapshot(snap);
              else this.openInlineTextEditor(ann, isCurve ? this.getCurveTextAnchorInfo(ann).anchorPt : [ann.x, ann.y], null);
            },
            onCancel: () => {
              if (moved) { s._applySnapshot(snap); s._renderAll(); }
            }
          });
        }
  openInlineTextEditor(ann, anchorPt, forcedEdge = null, initialChar = null) {
      const s = this.studio;
      if (s._commitActiveTextEditor) s._commitActiveTextEditor();
      s._armedNoteCurveId = null;
      const p = s.prefs;
      const getCurFontS = () => ann?.fontSize || s.prefs.fontSize || 20;
      const getCurFontF = () => ann?.fontFamily || s.prefs.fontFamily;
      const getCurCol = () => ann?.color || s.prefs.currentColor || 'rgb(0, 230, 118)';
      const getCurLineStyle = () => ann?.lineStyle || s.prefs.lineStyle || 'classic';
      let curEdge = (ann?.manualEdge && ['left', 'right', 'top', 'bottom'].includes(ann.connectEdge)) ? ann.connectEdge : (forcedEdge || 'auto');
      let curBoxStyle = ann?.boxStyle || p.boxStyle || 'bracket';

      const syncEditorVisualsAndPos = (editor) => {
        const fS = getCurFontS(), fF = getCurFontF(), c = getCurCol(), isNeon = getCurLineStyle() === 'neon';
        const padX = curBoxStyle !== 'none' ? 8 : 4, padY = curBoxStyle !== 'none' ? 4 : 2;
        s._ensureFontLoaded(fF);
        editor.style.fontSize = `${fS}px`; editor.style.fontFamily = fF; editor.style.fontWeight = 'bold';
        editor.style.lineHeight = `${Math.round(fS * 1.25)}px`; editor.style.padding = `${padY}px ${padX}px`;
        editor.style.maxWidth = `${260 + padX * 2}px`; editor.style.borderRadius = curBoxStyle === 'pill' ? '18px' : '5px';
        editor.style.color = isNeon ? StudioGeometry.getLuminousCoreColor(c, 0.3) : c;
        editor.style.textShadow = isNeon ? `0 0 6px ${c}, 0 0 14px ${c}` : '2px 2px 0 rgba(10, 15, 25, 0.95)';
        editor.style.border = (curBoxStyle === 'box' || curBoxStyle === 'pill') ? `2px solid ${c}` : '1px dashed rgba(0, 242, 254, 0.55)';

        if (!ann || ann.type !== 'curve' || !ann.beziers?.length) {
          editor.style.left = `${anchorPt[0]}px`; editor.style.top = `${anchorPt[1]}px`; editor.style.textAlign = 'left'; return;
        }
        const { exitVec } = this.getCurveTextAnchorInfo(ann);
        const b = this.measureTextBounds((editor.innerText || '').trim() || 'Note…', fS, fF);
        const pl = StudioGeometry.computeTextBoxPlacement(anchorPt, exitVec, b.maxW + padX * 2, b.totalH + padY * 2, curEdge === 'auto' ? null : curEdge);
        editor.style.left = `${pl.posX}px`; editor.style.top = `${pl.posY}px`; editor.style.textAlign = pl.textAlign || 'left';
      };

      if (ann) { ann._isEditingText = true; s._renderAll(); }
      const editor = makeElement('div', { className: 'qms-inline-editor', contentEditable: 'true', style: { left: `${anchorPt[0]}px`, top: `${anchorPt[1]}px` } });
      const seedText = (initialChar && !ann?.text) ? initialChar : (ann?.text || '');
      editor.textContent = seedText;
      s.zoomScaffold.appendChild(editor);
      syncEditorVisualsAndPos(editor);

      s._syncActiveInlineEditor = (refocus = false) => {
        if (ann) {
          curBoxStyle = ann.boxStyle || s.prefs.boxStyle || curBoxStyle;
          if (ann.type === 'curve') curEdge = (ann.manualEdge && ann.connectEdge) ? ann.connectEdge : 'auto';
        } else curBoxStyle = s.prefs.boxStyle || curBoxStyle;
        syncEditorVisualsAndPos(editor);
        if (refocus) editor.focus();
      };

      let done = false;
      const commit = () => {
        if (done) return;
        done = true;
        s._commitActiveTextEditor = null; s._syncActiveInlineEditor = null;
        window.removeEventListener('mousedown', onOut);
        const val = (editor.innerText || '').trim();
        editor.remove();

        if (ann) {
          if (val !== (ann.text || '')) s._pushHistory('Edit Text');
          ann._isEditingText = false; ann.text = val;
          ann.fontSize = getCurFontS(); ann.fontFamily = getCurFontF();
          ann.boxStyle = curBoxStyle; ann.lineStyle = getCurLineStyle(); ann.color = getCurCol();
          if (ann.type === 'curve') { ann.manualEdge = curEdge !== 'auto'; ann.connectEdge = curEdge === 'auto' ? null : curEdge; }
          s._renderAll();
        } else if (val) {
          s._pushHistory('Add Text');
          const badge = {
            id: 'text_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), type: 'text_badge',
            x: Math.round(anchorPt[0]), y: Math.round(anchorPt[1]), text: val,
            fontSize: getCurFontS(), fontFamily: getCurFontF(), boxStyle: curBoxStyle, lineStyle: getCurLineStyle(), color: getCurCol()
          };
          s.annotations.push(badge); s.zOrder.push({ kind: 'ann', id: badge.id });
          s.selectedAnnId = badge.id; s.selectedId = null;
          if (s.activeTool === 'text') s._setTool('select'); else s._renderAll();
        } else s._renderAll();
      };

      s._commitActiveTextEditor = commit;
      const onOut = (ev) => {
        if (ev.target === editor || editor.contains(ev.target) || ev.target.closest?.('.qms-draw-bar, .smart-picker-surface')) return;
        commit();
      };
      editor.addEventListener('input', () => syncEditorVisualsAndPos(editor));
      editor.addEventListener('keydown', (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); ev.stopPropagation(); this.stepFontSize(ev.key === 'ArrowUp' ? 2 : -2); return; }
        if (ev.key === 'Tab') {
          ev.preventDefault(); ev.stopPropagation();
          if (ev.shiftKey) {
            const styles = ['bracket', 'box', 'pill', 'none'];
            curBoxStyle = styles[(styles.indexOf(curBoxStyle) + 1) % styles.length];
            if (ann) ann.boxStyle = curBoxStyle;
            s.prefs.boxStyle = curBoxStyle; s._saveStudioPrefs(); syncEditorVisualsAndPos(editor); s._renderContextualDrawBar();
            s.showToast(`Frame: ${curBoxStyle.toUpperCase()}`);
          } else if (ann?.type === 'curve') {
            const edges = ['auto', 'left', 'right', 'bottom', 'top'];
            curEdge = edges[(edges.indexOf(curEdge) + 1) % edges.length];
            ann.manualEdge = curEdge !== 'auto'; ann.connectEdge = curEdge === 'auto' ? null : curEdge;
            syncEditorVisualsAndPos(editor); s._renderContextualDrawBar(); s.showToast(`Dock: ${curEdge.toUpperCase()}`);
          }
          return;
        }
        if ((ev.key === 'Enter' && !ev.shiftKey) || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); commit(); }
      });

      editor.focus();
      try {
        const range = document.createRange(); range.selectNodeContents(editor); range.collapse(false);
        const sel = window.getSelection(); if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      } catch (err) {}
      setTimeout(() => { window.addEventListener('mousedown', onOut); }, 10);
    }
  deleteSelectedAnnotation() {
    const s = this.studio, ann = s._getSelectedAnnotation();
    if (!ann) return false;
    s._pushHistory('Delete Annotation');
    s.annotations = s.annotations.filter(a => a.id !== ann.id);
    s.zOrder = s.zOrder.filter(z => z.id !== ann.id);
    s.selectedAnnId = null;
    s._renderAll(); s.showToast('🗑️ Deleted annotation');
    return true;
  }

  toggleCurveLoop(curve) {
      const s = this.studio;
      if (!curve || curve.type !== 'curve' || !curve.vertices?.length) return;
      s._pushHistory('Toggle Loop');
      const makeClosed = !curve.isClosed;
      if (makeClosed && curve.vertices.length >= 3) {
        const first = curve.vertices[0], last = curve.vertices[curve.vertices.length - 1];
        if (StudioGeometry.dist(first.point, last.point) < 6) {
          curve.vertices.pop();
        }
      }
      curve.isClosed = makeClosed;
      curve.arrowEnd = curve.isClosed ? 'none' : (s.prefs.arrowMode || 'end');
      curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, Boolean(curve.isClosed));
      s.activeKnotIdx = Math.min(s.activeKnotIdx || 0, Math.max(0, curve.vertices.length - 1));
      s._renderAll();
      s.showToast(curve.isClosed ? '○ Closed loop ring' : '〰️ Opened loop into curve');
    }

  flipCurveTerminals(curve) {
      const s = this.studio;
      if (!curve || curve.type !== 'curve') return;
      s._pushHistory('Flip Ends');
      let cur = curve.arrowEnd || 'none';
      if (cur === 'tip') cur = 'start';
      if (cur === 'tail') cur = 'end';
      if (cur === 'start' || cur === 'end') {
        curve.arrowEnd = cur === 'end' ? 'start' : 'end';
        curve.textEnd = curve.arrowEnd === 'start' ? 'end' : 'start';
        s.showToast(`⇄ Arrow → ${curve.arrowEnd.toUpperCase()} · Text → ${curve.textEnd.toUpperCase()}`);
      } else {
        curve.textEnd = curve.textEnd === 'end' ? 'start' : 'end';
        s.showToast(`⇄ Text anchor moved to ${curve.textEnd.toUpperCase()}`);
      }
      s._renderAll();
    }

  toggleActiveKnotCusp(curve) {
        const s = this.studio, idx = s.activeKnotIdx;
        const isClosed = Boolean(curve?.isClosed);
        if (!curve?.vertices || (!isClosed && (idx <= 0 || idx >= curve.vertices.length - 1))) return;
        s._pushHistory('Toggle Cusp');
        const makeCusp = !curve.vertices[idx].isCusp;
        StudioGeometry.setVertexCuspState(curve.vertices, idx, makeCusp, null, isClosed);
        curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, isClosed);
        s._renderAll(); s.showToast(makeCusp ? '◆ Sharp Cusp Corner' : '● Smooth Tangent Knot');
      }
  resetKnotConstraints(curve, idx) {
      const s = this.studio, v = curve?.vertices?.[idx];
      if (!v) return;
      s._pushHistory('Reset Knot');
      Object.assign(v, { tangentAngleOffset: 0, cuspInAngleOffset: 0, cuspOutAngleOffset: 0, curvature: 1.0, balance: 1.0, isCusp: false, isExplicitTangent: false });
      curve.beziers = StudioGeometry.verticesToBeziers(curve.vertices, Boolean(curve.isClosed));
      s._renderAll(); s.showToast('↺ Knot reset to smooth baseline');
    }
  stepCurveWidth(delta) {
    const s = this.studio;
    const nextW = Math.max(1.0, Math.min(20.0, Math.round(((s.prefs.strokeWidth || 3.2) + delta) * 10) / 10));
    s.prefs.strokeWidth = nextW; s._saveStudioPrefs();
    const sel = s._getSelectedAnnotation();
    if (sel?.type === 'curve') { s._pushHistory('Stroke Width'); sel.strokeWidth = nextW; }
    s._renderAll(); s.showToast(`Width: ${nextW}px`);
  }

  stepFontSize(delta) {
    const s = this.studio, sel = s._getSelectedAnnotation();
    this.setFontSize((sel?.fontSize || s.prefs.fontSize || 20) + delta);
  }

  setFontSize(nextSize) {
    const s = this.studio, nextS = Math.max(11, Math.min(72, Math.round(nextSize)));
    s.prefs.fontSize = nextS; s._saveStudioPrefs();
    const sel = s._getSelectedAnnotation();
    if (sel && (sel.type === 'curve' || sel.type === 'text_badge')) {
      if (!sel._isEditingText) s._pushHistory('Font Size');
      sel.fontSize = nextS;
    }
    if (s._syncActiveInlineEditor) { s._syncActiveInlineEditor(); s._renderContextualDrawBar(); }
    else s._renderAll();
    s.showToast(`Text: ${nextS}px`);
  }

  stampCurveToTarget(curve, target = 'mask') {
    const s = this.studio;
    if (!curve?.beziers?.length || s.plates.length === 0) return;
    const verts = curve.vertices || [];
    const center = verts.length > 0
      ? [verts.reduce((a, v) => a + v.point[0], 0) / verts.length, verts.reduce((a, v) => a + v.point[1], 0) / verts.length]
      : curve.beziers[0][0];
    const plate = s._hitTestPlate(center) || s.getSelectedPlate() || s.plates[0];
    if (!plate) return;
    const fill = Boolean(curve.isClosed || s.prefs.drawClosedFill), prevW = s.prefs.drawWidth;
    if (!fill) s.prefs.drawWidth = Math.max(4, Math.round((curve.strokeWidth || 3.2) * 3));
    if (target === 'mask') this.applyBezierToGarbageMask(plate, curve.beziers, fill);
    else this.applyBezierToPlateAlpha(plate, curve.beziers, fill);
    s.prefs.drawWidth = prevW;
  }

  renderAnnotationStrip(bar, selAnn, isDraw, isText) {
        const s = this.studio, p = s.prefs;
        if (isDraw) {
          bar.appendChild(s._elSeg([['annotate', '🪢 Annotate', 'Draw smooth vector curves, arrows & rings'], ['mask', '🎭 Protect', 'Draw strokes or filled loops onto Protect Mask'], ['alpha', '🏁 Alpha', 'Draw strokes or filled loops onto image transparency']], p.drawTarget || 'annotate', (id) => { p.drawTarget = id; s._saveStudioPrefs(); s._renderContextualDrawBar(); }));
        }
        const activeTarget = isDraw ? (p.drawTarget || 'annotate') : 'annotate';
        if (isDraw && (activeTarget === 'mask' || activeTarget === 'alpha')) {
          if (activeTarget === 'mask') bar.appendChild(s._elSeg([['paint', '🖌️ Paint'], ['erase', '🧹 Erase']], p.drawMaskAction || 'paint', (id) => { p.drawMaskAction = id; s._saveStudioPrefs(); s._renderContextualDrawBar(); }));
          else bar.appendChild(s._elSeg([['erase', '🧹 Erase'], ['restore', '✨ Restore']], p.drawAlphaAction || 'erase', (id) => { p.drawAlphaAction = id; s._saveStudioPrefs(); s._renderContextualDrawBar(); }));
          bar.appendChild(s._elSeg([['stroke', '〰️ Stroke'], ['fill', '⬭ Fill Loop']], p.drawClosedFill ? 'fill' : 'stroke', (id) => { p.drawClosedFill = id === 'fill'; s._saveStudioPrefs(); s._renderContextualDrawBar(); }));
          bar.appendChild(s._elSlider('Width', 4, 120, 2, p.drawWidth || 28, (v) => `${v}px`, (v) => { p.drawWidth = v; s._saveStudioPrefs(); }).el);
          bar.appendChild(s._elSlider('Feather', 0, 100, 5, p.drawFeather ?? 40, (v) => `${v}%`, (v) => { p.drawFeather = v; s._saveStudioPrefs(); }, '#ffd700').el);
          return;
        }

        if (selAnn?.type === 'curve' || selAnn?.type === 'text_badge' || isText || (isDraw && activeTarget === 'annotate')) {
          const fontChoices = [
            ["'Architects Daughter', cursive, sans-serif", '✏️ Architects'],
            ["system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", 'Aa Sans'],
            ["'Plus Jakarta Sans', system-ui, sans-serif", '✨ Modern'],
            ["ui-monospace, 'JetBrains Mono', monospace", '⌨️ Mono'],
            ["Georgia, 'Lora', serif", '📰 Serif'],
            ["Impact, 'Arial Black', sans-serif", '💥 Impact']
          ];
          const curFont = selAnn?.fontFamily || p.fontFamily || fontChoices[0][0];
          const fontSelect = makeElement('select', {
            style: { background: '#050811', color: '#ffd700', border: '1px solid rgba(255,215,0,0.35)', borderRadius: '12px', padding: '3px 7px', fontSize: '11px', fontWeight: '700', outline: 'none', maxWidth: '112px', cursor: 'pointer' },
            onchange: (e) => {
              s._ensureFontLoaded(e.target.value); p.fontFamily = e.target.value; s._saveStudioPrefs();
              if (selAnn) { if (!selAnn._isEditingText) s._pushHistory('Font Family'); selAnn.fontFamily = e.target.value; }
              if (s._syncActiveInlineEditor) { s._syncActiveInlineEditor(true); s._renderContextualDrawBar(); } else s._renderAll();
            }
          }, fontChoices.map(([v, l]) => makeElement('option', { value: v, selected: curFont === v }, l)));

          const curFs = selAnn?.fontSize || p.fontSize || 20, sizes = [12, 14, 16, 18, 20, 22, 26, 30, 36, 44, 54];
          const allSizes = sizes.includes(curFs) ? sizes : [...sizes, curFs].sort((a, b) => a - b);
          const sizePill = makeElement('div', { className: 'qms-seg', title: 'Font size (scroll wheel or click)' }, [
            makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this.stepFontSize(-2) }, 'A-'),
            makeElement('select', {
              style: { background: 'transparent', color: '#ffd700', border: 'none', fontSize: '11px', fontWeight: '800', outline: 'none', cursor: 'pointer', padding: '0 2px' },
              onchange: (e) => { const v = parseInt(e.target.value, 10); if (!Number.isNaN(v)) { this.setFontSize(v); if (s._syncActiveInlineEditor) s._syncActiveInlineEditor(true); } }
            }, allSizes.map(sz => makeElement('option', { value: String(sz), selected: sz === curFs, style: { background: '#0b1120', color: '#ffd700' } }, `${sz}px`))),
            makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this.stepFontSize(2) }, 'A+')
          ]);
          sizePill.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); this.stepFontSize(e.deltaY < 0 ? 2 : -2); }, { passive: false });

          const frameSeg = s._elSeg([['bracket', '◺'], ['box', '◻'], ['pill', '💊'], ['none', 'Plain']], selAnn?.boxStyle || p.boxStyle || 'bracket', (v) => {
            p.boxStyle = v; s._saveStudioPrefs();
            if (selAnn) { if (!selAnn._isEditingText) s._pushHistory('Frame Style'); selAnn.boxStyle = v; }
            if (s._syncActiveInlineEditor) { s._syncActiveInlineEditor(true); s._renderContextualDrawBar(); } else s._renderAll();
          });

          bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, [fontSelect, sizePill, frameSeg]));
        }

        const curColor = selAnn?.color || p.currentColor || 'rgb(0, 230, 118)';
        const colorDot = makeElement('span', { style: { width: '12px', height: '12px', borderRadius: '3px', background: curColor, border: '1px solid #fff', display: 'inline-block' } });
        const colorBtn = makeElement('button', {
          className: 'qms-btn', style: { padding: '3px 9px' }, title: 'Color Picker [C]', onmousedown: (e) => e.preventDefault(),
          onclick: (e) => {
            e.stopPropagation();
            if (typeof ColorPicker === 'undefined') return;
            if (!s._colorPicker) s._colorPicker = new ColorPicker();
            const snap = (selAnn && !selAnn._isEditingText) ? s._captureSnapshot('Change Color') : null;
            let committed = false;
            s._colorPicker.openSmartPicker(e.currentTarget, curColor, (col) => {
              if (snap && !committed) { committed = true; s._commitSnapshot(snap); }
              p.currentColor = col; s._saveStudioPrefs();
              if (selAnn) selAnn.color = col;
              colorDot.style.background = col;
              if (s._syncActiveInlineEditor) s._syncActiveInlineEditor(false); else s._renderAll();
            });
          }
        }, [colorDot, makeElement('span', {}, 'Color')]);

        const styleSeg = s._elSeg([['classic', '🖋️ Ink'], ['neon', '💡 Neon']], selAnn?.lineStyle || p.lineStyle || 'classic', (v) => {
          p.lineStyle = v; s._saveStudioPrefs();
          if (selAnn) { if (!selAnn._isEditingText) s._pushHistory('Line Style'); selAnn.lineStyle = v; }
          if (s._syncActiveInlineEditor) { s._syncActiveInlineEditor(true); s._renderContextualDrawBar(); } else s._renderAll();
        });
        bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, [colorBtn, styleSeg]));

        if (selAnn?.type === 'curve' || (!selAnn && isDraw)) {
          let curArrow = selAnn ? (selAnn.arrowEnd || 'none') : (p.arrowMode || 'end');
          if (curArrow === 'tip') curArrow = 'start';
          if (curArrow === 'tail') curArrow = 'end';
          const arrowSeg = s._elSeg([['end', '➔ End'], ['start', '⬅ Start'], ['both', '↔ 2-Way'], ['none', '〰️ Plain']], curArrow, (v) => {
            p.arrowMode = v; s._saveStudioPrefs();
            if (selAnn?.type === 'curve') {
              s._pushHistory('Arrow Mode');
              if (selAnn.isClosed && v !== 'none') {
                selAnn.isClosed = false;
                selAnn.beziers = StudioGeometry.verticesToBeziers(selAnn.vertices, false);
              }
              selAnn.arrowEnd = v;
              if (v === 'start') selAnn.textEnd = 'end'; else if (v === 'end') selAnn.textEnd = 'start';
            }
            s._renderAll();
          });
          const tipSeg = s._elSeg([['concave', 'Swept'], ['architectural', 'Arch'], ['dot', '●']], selAnn?.arrowStyle || p.arrowStyle || 'concave', (v) => {
            p.arrowStyle = v; s._saveStudioPrefs();
            if (selAnn?.type === 'curve') { s._pushHistory('Arrow Tip'); selAnn.arrowStyle = v; }
            s._renderAll();
          });
          const widthSeg = makeElement('div', { className: 'qms-seg' }, [
            makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this.stepCurveWidth(-0.5) }, '−'),
            makeElement('span', { style: { fontSize: '10.5px', color: '#00f2fe', padding: '0 4px', fontWeight: '700' } }, `${selAnn?.strokeWidth || p.strokeWidth || 3.2}px`),
            makeElement('button', { className: 'qms-seg-btn', onmousedown: (e) => e.preventDefault(), onclick: () => this.stepCurveWidth(0.5) }, '+')
          ]);
          bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, [arrowSeg, tipSeg, widthSeg]));
        }

        if (selAnn?.type === 'curve') {
          const activeK = selAnn.vertices?.[s.activeKnotIdx];
          const canCusp = selAnn.isClosed || (selAnn.vertices?.length >= 3 && s.activeKnotIdx > 0 && s.activeKnotIdx < selAnn.vertices.length - 1);
          const curveActions = [
            makeElement('button', { className: `qms-btn ${s.bendCurveMode ? 'active' : ''}`, style: { padding: '3px 7px', fontSize: '10.5px' }, title: 'Toggle curve-body drag: Move whole (default) vs Bend/Split (or Alt+Drag)', onclick: () => { s.bendCurveMode = !s.bendCurveMode; s._renderContextualDrawBar(); s.showToast(s.bendCurveMode ? '➰ Curve drag: Bend / Split' : '✥ Curve drag: Move whole'); } }, s.bendCurveMode ? '➰ Bend' : '✥ Drag: Move'),
            makeElement('button', { className: `qms-btn ${selAnn.isClosed ? 'active' : ''}`, style: { padding: '3px 7px', fontSize: '10.5px' }, title: 'Toggle closed highlight ring [L]', onclick: () => this.toggleCurveLoop(selAnn) }, '○ Ring [L]'),
            !selAnn.isClosed ? makeElement('button', { className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px' }, title: 'Flip arrow & text ends [X]', onclick: () => this.flipCurveTerminals(selAnn) }, '⇄ Flip [X]') : null,
            canCusp ? makeElement('button', {
              className: `qms-btn ${activeK?.isCusp ? 'active' : ''}`, style: { padding: '3px 7px', fontSize: '10.5px', color: activeK?.isCusp ? '#f59e0b' : '' },
              title: 'Toggle sharp cusp vs smooth knot [K]',
              onclick: () => this.toggleActiveKnotCusp(selAnn)
            }, activeK?.isCusp ? '◆ Cusp [K]' : '● Smooth [K]') : null,
            selAnn.vertices?.length > 2 ? makeElement('button', {
              className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px', color: '#94a3b8' },
              title: 'Delete active knot',
              onclick: () => {
                const idx = Math.min(s.activeKnotIdx || 0, selAnn.vertices.length - 1);
                s._pushHistory('Delete Knot');
                selAnn.vertices.splice(idx, 1);
                if (selAnn.vertices.length < 3 && selAnn.isClosed) selAnn.isClosed = false;
                selAnn.beziers = StudioGeometry.verticesToBeziers(selAnn.vertices, Boolean(selAnn.isClosed));
                s.activeKnotIdx = Math.max(0, Math.min(idx, selAnn.vertices.length - 1));
                s._renderAll();
              }
            }, '− Knot') : null,
            makeElement('button', { className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px', color: '#ffd700' }, title: 'Add or edit attached text [T or Enter]', onclick: () => { s._armedNoteCurveId = null; this.openInlineTextEditor(selAnn, this.getCurveTextAnchorInfo(selAnn).anchorPt, null); } }, selAnn.text?.trim() ? '✏️ Text' : '💬 +Text [T]'),
            s.plates.length > 0 ? makeElement('button', { className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px', color: '#f472b6' }, title: 'Stamp curve onto Protect Mask', onclick: () => this.stampCurveToTarget(selAnn, 'mask') }, '🎭 Mask') : null,
            s.plates.length > 0 ? makeElement('button', { className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px', color: '#38bdf8' }, title: 'Stamp curve onto image transparency', onclick: () => this.stampCurveToTarget(selAnn, 'alpha') }, '🏁 Alpha') : null
          ].filter(Boolean);
          bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, curveActions));
        } else if (selAnn?.type === 'text_badge') {
          bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, [
            makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#ffd700' }, onclick: () => this.openInlineTextEditor(selAnn, [selAnn.x, selAnn.y], null) }, '✏️ Edit Text'),
            makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#00e676' }, title: 'Attach a pointer arrow to this text [A]', onclick: () => this.attachPointerToTextBadge(selAnn) }, '+ ➔ Arrow [A]')
          ]));
        }

        if (selAnn) {
          const tailBtns = [
            makeElement('button', { className: 'qms-btn', style: { padding: '3px 7px', fontSize: '10.5px', color: '#00f2fe' }, title: 'Clone annotation [Ctrl+D]', onclick: () => s._cloneSelection() }, '⧉')
          ];
          if (s.zOrder.length > 1) {
            const zIdx = s.zOrder.findIndex(z => z.kind === 'ann' && z.id === selAnn.id);
            tailBtns.push(
              makeElement('button', { className: 'qms-btn', disabled: zIdx <= 0, style: { padding: '3px 7px', fontSize: '10.5px' }, title: 'Send backward [Ctrl+[]', onclick: () => s.layersExport.moveElementZ('ann', selAnn.id, -1) }, '▼'),
              makeElement('button', { className: 'qms-btn', disabled: zIdx >= s.zOrder.length - 1, style: { padding: '3px 7px', fontSize: '10.5px' }, title: 'Bring forward [Ctrl+]]', onclick: () => s.layersExport.moveElementZ('ann', selAnn.id, 1) }, '▲')
            );
          }
          tailBtns.push(makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#ff7b72' }, title: 'Delete [Del]', onclick: () => this.deleteSelectedAnnotation() }, '🗑️'));
          bar.appendChild(makeElement('div', { className: 'qms-bar-cluster' }, tailBtns));
        }
      }
  attachPointerToTextBadge(badge) {
      const s = this.studio;
      if (!badge || badge.type !== 'text_badge') return null;
      const fS = badge.fontSize || s.prefs.fontSize || 20;
      const fF = badge.fontFamily || s.prefs.fontFamily;
      const boxStyle = badge.boxStyle || s.prefs.boxStyle || 'bracket';
      const padY = boxStyle !== 'none' ? 4 : 2;
      const b = this.measureTextBounds(badge.text || '', fS, fF);
      const boxH = b.totalH + padY * 2;
      const startPt = [Math.round(badge.x), Math.round(badge.y + boxH / 2)];
      const tipPt = [Math.round(badge.x - 96), Math.round(badge.y + boxH / 2)];
      const c1 = [Math.round(startPt[0] + (tipPt[0] - startPt[0]) / 3), startPt[1]];
      const c2 = [Math.round(startPt[0] + ((tipPt[0] - startPt[0]) * 2) / 3), tipPt[1]];
      const beziers = [[startPt, c1, c2, tipPt]];
      const vertices = StudioGeometry.beziersToVertices(beziers, []);

      s._pushHistory('Attach Pointer Arrow');
      const curve = {
        id: badge.id,
        type: 'curve',
        beziers,
        vertices,
        color: badge.color || s.prefs.currentColor || 'rgb(0, 230, 118)',
        strokeWidth: s.prefs.strokeWidth || 3.2,
        lineStyle: badge.lineStyle || s.prefs.lineStyle || 'classic',
        arrowEnd: 'end',
        arrowStyle: s.prefs.arrowStyle || 'concave',
        textEnd: 'start',
        isClosed: false,
        text: badge.text || '',
        boxStyle,
        fontFamily: fF,
        fontSize: fS,
        connectEdge: 'left',
        manualEdge: true,
        _hidden: badge._hidden,
        _tucked: badge._tucked
      };
      const idx = s.annotations.findIndex(a => a.id === badge.id);
      if (idx !== -1) s.annotations.splice(idx, 1, curve);
      else s.annotations.push(curve);
      s.selectedAnnId = curve.id;
      s.activeKnotIdx = curve.vertices.length - 1;
      s._renderAll();
      s.showToast('➔ Attached pointer arrow — drag the tip to aim');
      return curve;
    }
}

globalThis.MinimalStudioVector = MinimalStudioVector;
if (typeof module !== 'undefined' && module.exports) module.exports = MinimalStudioVector;