/**
 * StereogramEngine
 * 1993-style Multi-Color Anti-Aliased Blob Stereogram (SIRDS) generator:
 * 1. Row-wise Union-Find equivalence chains with ray-slope hidden-surface occlusion
 * 2. Fast O(W*H) separable 2D neighborhood blurring + chain-voting cellular automaton (3 or 7 colors)
 * 3. Smooth 5x5 anti-aliased white borders along blob seams (zero burned-in dots)
 * 4. Studio popover builder + screen-calibrated UI guide dots
 */
class StereogramEngine {
  static PALETTE_3 = [
    [238, 28, 46],    // Red
    [16, 210, 74],    // Green
    [24, 128, 255]    // Electric Blue
  ];

  static PALETTE_7 = [
    [242, 30, 46],    // 1. Red
    [255, 132, 12],   // 2. Orange
    [250, 222, 24],   // 3. Yellow
    [22, 212, 72],    // 4. Green
    [18, 138, 255],   // 5. Electric Blue (green-shifted away from purple)
    [158, 92, 252],   // 6. Purple (lightened with white so it isn't dark)
    [245, 42, 178]    // 7. Magenta
  ];

  static getPaletteForMode(mode = 'blobs7') {
    return mode === 'blobs3' ? StereogramEngine.PALETTE_3 : StereogramEngine.PALETTE_7;
  }

  static createContext(depthImageData, options = {}) {
      const outW = depthImageData.width;
      const outH = depthImageData.height;
      const ss = Math.max(1, Math.min(8, Math.round(options.supersample || 1)));
      const w = outW * ss;
      const h = outH;
      const total = w * h;

      const baseDepth = this.extractDepthBuffer(depthImageData, options);
      let depth;
      if (ss === 1) {
        depth = baseDepth;
      } else {
        depth = new Float32Array(total);
        for (let y = 0; y < h; y++) {
          const bRow = y * outW;
          const sRow = y * w;
          for (let sx = 0; sx < w; sx++) {
            const fx = sx / ss;
            const x0 = Math.floor(fx);
            const x1 = Math.min(outW - 1, x0 + 1);
            const frac = fx - x0;
            depth[sRow + sx] = baseDepth[bRow + x0] * (1 - frac) + baseDepth[bRow + x1] * frac;
          }
        }
      }

      const maxSep = Math.max(48, Math.min(260, Math.round(options.maxSep ?? 116))) * ss;
      const depthPop = Math.max(8 * ss, Math.min(maxSep - 16 * ss, Math.round((options.depthPop ?? 34) * ss)));
      const palette = (Array.isArray(options.palette) && options.palette.length >= 2)
        ? options.palette
        : (options.mode === 'blobs3' ? StereogramEngine.PALETTE_3 : StereogramEngine.getStarterPalettes().dusk.colors);
      const numColors = palette.length;
      const seed = (options.seed ?? Date.now()) >>> 0;

      const chainOfPixel = new Int32Array(total);
      const parent = new Int32Array(w);
      const rowChainId = new Int32Array(w);
      const raySlope = 2.0 / Math.max(4, depthPop);
      const maxOcclusionStep = Math.ceil(depthPop * 0.55);

      let globalChainCount = 0;

      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) parent[x] = x;

        const findRoot = (i) => {
          let r = i;
          while (parent[r] !== r) r = parent[r];
          let c = i;
          while (parent[c] !== r) {
            const nxt = parent[c];
            parent[c] = r;
            c = nxt;
          }
          return r;
        };

        for (let x = 0; x < w; x++) {
          const z = depth[rowOff + x];
          const sep = Math.round(maxSep - z * depthPop);
          const left = x - (sep >> 1);
          const right = left + sep;
          if (left < 0 || right >= w) continue;

          let visible = true;
          const limit = Math.min(maxOcclusionStep, sep >> 1);
          for (let t = ss; t <= limit; t += ss) {
            const zRay = z + t * raySlope;
            if (zRay > 1.005) break;
            if ((x - t >= 0 && depth[rowOff + x - t] >= zRay) ||
                (x + t < w && depth[rowOff + x + t] >= zRay)) {
              visible = false;
              break;
            }
          }
          if (!visible) continue;

          const rL = findRoot(left);
          const rR = findRoot(right);
          if (rL !== rR) {
            if (rL < rR) parent[rR] = rL;
            else parent[rL] = rR;
          }
        }

        for (let x = 0; x < w; x++) {
          const r = findRoot(x);
          rowChainId[x] = r === x ? globalChainCount++ : rowChainId[r];
          chainOfPixel[rowOff + x] = rowChainId[x];
        }
      }

      const chainLabel = new Uint8Array(globalChainCount);
      let rng = seed || 1337;
      for (let c = 0; c < globalChainCount; c++) {
        rng = (rng * 1664525 + 1013904223) >>> 0;
        chainLabel[c] = rng % numColors;
      }

      const pixelLabel = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        pixelLabel[i] = chainLabel[chainOfPixel[i]];
      }

      const votes = [];
      for (let k = 0; k < numColors; k++) {
        votes.push(new Float32Array(globalChainCount));
      }

      return {
        width: w,
        height: h,
        outWidth: outW,
        outHeight: outH,
        ss,
        total,
        maxSep,
        depthPop,
        numColors,
        palette,
        depth,
        chainCount: globalChainCount,
        chainOfPixel,
        chainLabel,
        pixelLabel,
        passIndex: 0,
        maskBuf: new Float32Array(total),
        tmpBuf: new Float32Array(total),
        blurBuf: new Float32Array(total),
        votes
      };
    }
  static _boxBlur2D(src, tmp, dst, w, h, rx, ry) {
      const radX = Math.max(0, Math.round(rx || 0));
      const radY = Math.max(0, Math.round(ry !== undefined ? ry : radX));
      if (radX <= 0 && radY <= 0) {
        dst.set(src);
        return;
      }

      if (radX > 0) {
        for (let y = 0; y < h; y++) {
          const off = y * w;
          let sum = 0;
          let count = 0;
          const initMax = Math.min(radX, w - 1);
          for (let x = 0; x <= initMax; x++) {
            sum += src[off + x];
            count++;
          }
          tmp[off] = sum / count;
          for (let x = 1; x < w; x++) {
            const addX = x + radX;
            if (addX < w) { sum += src[off + addX]; count++; }
            const remX = x - radX - 1;
            if (remX >= 0) { sum -= src[off + remX]; count--; }
            tmp[off + x] = sum / count;
          }
        }
      } else {
        tmp.set(src);
      }

      if (radY > 0) {
        for (let x = 0; x < w; x++) {
          let sum = 0;
          let count = 0;
          const initMax = Math.min(radY, h - 1);
          for (let y = 0; y <= initMax; y++) {
            sum += tmp[y * w + x];
            count++;
          }
          dst[x] = sum / count;
          for (let y = 1; y < h; y++) {
            const addY = y + radY;
            if (addY < h) { sum += tmp[addY * w + x]; count++; }
            const remY = y - radY - 1;
            if (remY >= 0) { sum -= tmp[remY * w + x]; count--; }
            dst[y * w + x] = sum / count;
          }
        }
      } else {
        dst.set(tmp);
      }
    }

  static stepClusteringPass(ctx, blobRadius = 2) {
      const {
        width: w,
        height: h,
        ss = 1,
        total,
        numColors,
        chainCount,
        chainOfPixel,
        chainLabel,
        pixelLabel,
        maskBuf,
        tmpBuf,
        blurBuf,
        votes
      } = ctx;

      const targetR = Math.max(1, Math.min(12, Math.round(blobRadius)));
      const ry = ctx.passIndex === 0 ? Math.min(targetR, 2) : targetR;
      const rx = ry * ss;
      const inertia = ctx.passIndex < 3 ? 0.002 : 0.015;

      for (let k = 0; k < numColors; k++) {
        const voteK = votes[k];
        voteK.fill(0);

        for (let i = 0; i < total; i++) {
          maskBuf[i] = pixelLabel[i] === k ? 1.0 : 0.0;
        }

        if (ry <= 2) {
          this._boxBlur2D(maskBuf, tmpBuf, blurBuf, w, h, rx, ry);
        } else {
          const ry1 = Math.max(1, Math.ceil(ry * 0.55));
          const ry2 = Math.max(1, Math.floor(ry * 0.45));
          this._boxBlur2D(maskBuf, tmpBuf, blurBuf, w, h, ry1 * ss, ry1);
          this._boxBlur2D(blurBuf, tmpBuf, blurBuf, w, h, ry2 * ss, ry2);
        }

        for (let i = 0; i < total; i++) {
          voteK[chainOfPixel[i]] += blurBuf[i] + (pixelLabel[i] === k ? inertia : 0);
        }
      }

      for (let c = 0; c < chainCount; c++) {
        const curLbl = chainLabel[c];
        let bestLbl = curLbl;
        let bestScore = votes[curLbl][c];
        for (let k = 0; k < numColors; k++) {
          const sc = votes[k][c];
          if (sc > bestScore) {
            bestScore = sc;
            bestLbl = k;
          }
        }
        chainLabel[c] = bestLbl;
      }

      for (let i = 0; i < total; i++) {
        pixelLabel[i] = chainLabel[chainOfPixel[i]];
      }
      ctx.passIndex++;
    }

  static renderToCanvas(ctx, options = {}, sourceImageData = null) {
      const px = this.renderToPixels(ctx, options, sourceImageData);
      const canvas = document.createElement('canvas');
      canvas.width = px.width;
      canvas.height = px.height;
      const c2d = canvas.getContext('2d');
      c2d.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
      return canvas;
    }
  static generate(depthImageData, options = {}) {
    const ctx = this.createContext(depthImageData, options);
    const passes = options.mode === 'noise' ? 0 : Math.max(0, Math.min(40, Math.round(options.passes ?? 10)));
    const blobRadius = options.blobRadius ?? 2;
    for (let p = 0; p < passes; p++) {
      this.stepClusteringPass(ctx, blobRadius);
    }
    return this.renderToCanvas(ctx, options, options.sourceImageData || null);
  }

  static openPopover(studio, plate, anchorBtn) {
    if (!studio || !plate || !plate.stereogramInfo) return;
    const cfg = plate.stereogramInfo;

    const pop = makeElement('div', {
      className: 'qms-popover',
      style: { borderColor: '#38bdf8', width: '310px' },
      onmousedown: (e) => e.stopPropagation()
    });

    const modeBtns = {};
    const seg = makeElement('div', { className: 'qms-seg', style: { width: '100%', boxSizing: 'border-box' } });
    [
      ['blobs7', '🌈 7-Color'],
      ['blobs3', '🔴🟢🔵 3-Color'],
      ['noise', '🎞️ Static']
    ].forEach(([id, lbl]) => {
      const btn = makeElement('button', {
        className: `qms-seg-btn ${cfg.mode === id ? 'active' : ''}`,
        style: { flex: '1', justifyContent: 'center' },
        onclick: () => {
          studio._stopStereogramAnim?.();
          cfg.mode = id;
          Object.entries(modeBtns).forEach(([k, b]) => b.classList.toggle('active', k === id));
          studio._renderStereogramForPlate(plate, true);
        }
      }, lbl);
      modeBtns[id] = btn;
      seg.appendChild(btn);
    });

    const makeSlider = (label, min, max, step, getVal, setVal, fmt, rebuildOnCommit = true, instantRender = false) => {
      const valEl = makeElement('span', { className: 'qms-tol-val' }, fmt(getVal()));
      const input = makeElement('input', {
        type: 'range',
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(getVal()),
        style: { flex: '1', accentColor: '#38bdf8', cursor: 'pointer' },
        oninput: (e) => {
          studio._stopStereogramAnim?.();
          const v = parseFloat(e.target.value);
          setVal(v);
          valEl.textContent = fmt(v);
          if (instantRender) {
            studio._renderStereogramForPlate(plate, false);
          } else if (label === 'Eye Width') {
            studio._renderAll();
          }
        },
        onchange: () => {
          if (!instantRender) {
            studio._renderStereogramForPlate(plate, rebuildOnCommit);
          }
        }
      });
      return makeElement('div', { className: 'qms-tol-row' }, [
        makeElement('span', { className: 'qms-alpha-lbl', style: { minWidth: '80px' } }, label),
        input,
        valEl
      ]);
    };

    const sBlob = makeSlider('Cluster Size', 1, 10, 1, () => cfg.blobRadius, (v) => { cfg.blobRadius = v; }, (v) => `${v}px`, true, false);
    const sPasses = makeSlider('Passes', 0, 30, 1, () => cfg.passes, (v) => { cfg.passes = v; }, (v) => `${v}`, true, false);
    const sSeams = makeSlider('White Seams', 0, 100, 5, () => Math.round(cfg.borderStrength * 100), (v) => { cfg.borderStrength = v / 100; }, (v) => `${v}%`, false, true);
    const sSep = makeSlider('Eye Width', 48, 240, 4, () => cfg.maxSep, (v) => { cfg.maxSep = v; }, (v) => `${v}px`, true, false);
    const sDepth = makeSlider('3D Depth', 8, 72, 2, () => cfg.depthPop, (v) => { cfg.depthPop = v; }, (v) => `${v}px`, true, false);
    const sBlend = makeSlider('Show Depth', 0, 100, 2, () => Math.round(cfg.sourceBlend * 100), (v) => { cfg.sourceBlend = v / 100; }, (v) => `${v}%`, false, true);

    const invertCb = makeElement('input', {
      type: 'checkbox',
      checked: !!cfg.invertDepth,
      style: { accentColor: '#38bdf8', cursor: 'pointer' },
      onchange: (e) => {
        studio._stopStereogramAnim?.();
        cfg.invertDepth = e.target.checked;
        studio._renderStereogramForPlate(plate, true);
      }
    });

    const dotsCb = makeElement('input', {
      type: 'checkbox',
      checked: cfg.showDots !== false,
      style: { accentColor: '#00e676', cursor: 'pointer' },
      onchange: (e) => {
        cfg.showDots = e.target.checked;
        studio._renderAll();
      }
    });

    const watchBtn = makeElement('button', {
      className: 'qms-btn',
      style: { padding: '4px 8px', fontSize: '10.5px', color: '#ffd700' },
      title: 'Watch the cellular automaton cluster static noise into smooth blobs pass by pass',
      onclick: () => {
        studio._stopStereogramAnim?.();
        if (cfg.mode === 'noise') cfg.mode = 'blobs7';
        Object.entries(modeBtns).forEach(([k, b]) => b.classList.toggle('active', k === cfg.mode));

        plate._stereogramChainCtx = StereogramEngine.createContext(plate._stereogramDepthData, {
          mode: cfg.mode,
          maxSep: cfg.maxSep,
          depthPop: cfg.depthPop,
          invertDepth: cfg.invertDepth,
          seed: cfg.seed
        });

        const totalPasses = Math.max(1, cfg.passes || 10);
        let curPass = 0;

        const stepFrame = () => {
          if (!studio._stereogramPlateId || studio._stereogramPlateId !== plate.id) {
            studio._stereogramAnimRaf = null;
            return;
          }
          if (curPass > 0) {
            StereogramEngine.stepClusteringPass(plate._stereogramChainCtx, cfg.blobRadius);
          }
          plate.img = StereogramEngine.renderToCanvas(plate._stereogramChainCtx, {
            mode: cfg.mode,
            borderStrength: cfg.borderStrength,
            sourceBlend: cfg.sourceBlend
          }, plate._stereogramDepthData);
          plate._alphaCache = null;
          studio._renderAll();

          curPass++;
          if (curPass <= totalPasses) {
            studio._stereogramAnimRaf = requestAnimationFrame(stepFrame);
          } else {
            studio._stereogramAnimRaf = null;
            studio.showToast(`🌀 Clustered ${totalPasses} passes`);
          }
        };

        studio._stereogramAnimRaf = requestAnimationFrame(stepFrame);
      }
    }, '▶ Watch');

    const reseedBtn = makeElement('button', {
      className: 'qms-btn',
      style: { padding: '4px 8px', fontSize: '10.5px' },
      title: 'Generate a fresh random seed',
      onclick: () => {
        studio._stopStereogramAnim?.();
        cfg.seed = (cfg.seed + 7919) >>> 0;
        studio._renderStereogramForPlate(plate, true);
      }
    }, '🎲 Seed');

    const spawnBtn = makeElement('button', {
      className: 'qms-btn',
      style: { padding: '4px 8px', fontSize: '10.5px', color: '#00e676' },
      title: 'Duplicate this stereogram onto its own new plate & restore this depth map',
      onclick: () => {
        studio._stopStereogramAnim?.();
        const copyCanvas = document.createElement('canvas');
        copyCanvas.width = plate.img.width;
        copyCanvas.height = plate.img.height;
        copyCanvas.getContext('2d').drawImage(plate.img, 0, 0);

        plate.img = plate.originalImg;
        plate.stereogramInfo = null;
        plate._stereogramDepthData = null;
        plate._stereogramChainCtx = null;
        studio._closePopover();
        studio.addImagePlate(copyCanvas);
        studio.showToast('🌀 Spawned Stereogram onto new plate');
      }
    }, '➕ New Plate');

    pop.append(
      makeElement('div', { className: 'qms-hue-hdr-row' }, [
        makeElement('span', { className: 'qms-pop-title', style: { color: '#38bdf8' } }, '🌀 Magic Eye Stereogram'),
        makeElement('button', {
          className: 'qms-btn primary',
          style: { padding: '3px 10px', fontSize: '10.5px' },
          onclick: () => studio._closePopover()
        }, '✓ Done')
      ]),
      seg,
      sBlob,
      sPasses,
      sSeams,
      sSep,
      sDepth,
      sBlend,
      makeElement('div', { className: 'qms-alpha-pair' }, [
        makeElement('label', { className: 'qms-alpha-chk' }, [dotsCb, makeElement('span', {}, '● ● Guide Dots (UI)')]),
        makeElement('label', { className: 'qms-alpha-chk' }, [invertCb, makeElement('span', {}, 'Invert Depth')])
      ]),
      makeElement('div', { className: 'qms-alpha-divider', style: { gap: '5px' } }, [
        watchBtn,
        reseedBtn,
        spawnBtn
      ])
    );

    studio._positionAndBindPopover(pop, anchorBtn || '.qms-stereogram-btn', '.qms-plate.selected');
  }

  static createDemoDepthCanvas(w = 640, h = 420) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#000000');
    bgGrad.addColorStop(1, '#323232');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const rx = w * 0.31;
    const ry = h * 0.50;
    const ringR = Math.min(w, h) * 0.22;
    const tubeR = ringR * 0.34;
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    const sx = w * 0.69;
    const sy = h * 0.48;
    const sphereR = Math.min(w, h) * 0.24;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let zVal = d[idx];

        const distRing = Math.hypot(x - rx, y - ry);
        const tubeDist = Math.abs(distRing - ringR);
        if (tubeDist < tubeR) {
          const hNorm = Math.sqrt(1 - (tubeDist / tubeR) ** 2);
          const tz = Math.round(95 + hNorm * 155);
          if (tz > zVal) zVal = tz;
        }

        const distSphere = Math.hypot(x - sx, y - sy);
        if (distSphere < sphereR) {
          const sNorm = Math.sqrt(1 - (distSphere / sphereR) ** 2);
          const sz = Math.round(80 + sNorm * 175);
          if (sz > zVal) zVal = sz;
        }

        d[idx] = zVal;
        d[idx + 1] = zVal;
        d[idx + 2] = zVal;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    ctx.fillStyle = '#dcdcdc';
    ctx.beginPath();
    ctx.moveTo(w * 0.50, h * 0.35);
    ctx.lineTo(w * 0.56, h * 0.50);
    ctx.lineTo(w * 0.50, h * 0.65);
    ctx.lineTo(w * 0.44, h * 0.50);
    ctx.closePath();
    ctx.fill();

    return c;
  }

  static getStarterPalettes() {
      return {
        dusk: {
          label: 'Dusk',
          colors: [[255, 138, 31], [255, 77, 109], [224, 47, 160], [139, 77, 240], [31, 194, 200]]
        },
        reef: {
          label: 'Reef',
          colors: [[6, 182, 212], [20, 184, 166], [94, 234, 212], [251, 113, 133], [2, 132, 199]]
        },
        ember: {
          label: 'Ember',
          colors: [[251, 191, 36], [249, 115, 22], [239, 68, 68], [159, 18, 57]]
        },
        mono: {
          label: 'Mono',
          colors: [[226, 232, 240], [71, 85, 105]]
        },
        classic7: {
          label: '7-Hue',
          colors: StereogramEngine.PALETTE_7.map(c => c.slice())
        }
      };
    }

  static extractDepthBuffer(depthImageData, options = {}) {
      const w = depthImageData.width;
      const h = depthImageData.height;
      const src = depthImageData.data;
      const total = w * h;
      const sourceMode = options.depthSource || 'luma';
      const invertDepth = Boolean(options.invertDepth);
      const smoothRadius = Math.max(0, Math.min(10, Math.round(options.depthSmooth ?? 1)));

      const depth = new Float32Array(total);

      if (sourceMode === 'alpha') {
        const dist = new Float32Array(total);
        const INF = 1e6;
        for (let i = 0; i < total; i++) {
          dist[i] = src[i * 4 + 3] >= 24 ? INF : 0;
        }

        for (let y = 0; y < h; y++) {
          const row = y * w;
          for (let x = 0; x < w; x++) {
            const i = row + x;
            let d = dist[i];
            if (d === 0) continue;
            if (x > 0) d = Math.min(d, dist[i - 1] + 1);
            if (y > 0) {
              d = Math.min(d, dist[i - w] + 1);
              if (x > 0) d = Math.min(d, dist[i - w - 1] + 1.414);
              if (x + 1 < w) d = Math.min(d, dist[i - w + 1] + 1.414);
            }
            dist[i] = d;
          }
        }

        let maxD = 0;
        for (let y = h - 1; y >= 0; y--) {
          const row = y * w;
          for (let x = w - 1; x >= 0; x--) {
            const i = row + x;
            let d = dist[i];
            if (d === 0) continue;
            if (x + 1 < w) d = Math.min(d, dist[i + 1] + 1);
            if (y + 1 < h) {
              d = Math.min(d, dist[i + w] + 1);
              if (x > 0) d = Math.min(d, dist[i + w - 1] + 1.414);
              if (x + 1 < w) d = Math.min(d, dist[i + w + 1] + 1.414);
            }
            dist[i] = d;
            if (d < INF && d > maxD) maxD = d;
          }
        }

        const domeR = Math.max(6, Math.min(maxD || 6, Math.min(w, h) * 0.22));
        for (let i = 0; i < total; i++) {
          if (dist[i] <= 0 || dist[i] >= INF) {
            depth[i] = 0;
          } else {
            const t = Math.min(1, dist[i] / domeR);
            const dome = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
            depth[i] = 0.14 + 0.86 * dome;
          }
        }
      } else {
        for (let i = 0; i < total; i++) {
          const idx = i * 4;
          const a = src[idx + 3] / 255;
          const luma = (0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2]) / 255;
          depth[i] = luma * a;
        }
      }

      if (smoothRadius > 0) {
        const tmp = new Float32Array(total);
        const dst = new Float32Array(total);
        this._boxBlur2D(depth, tmp, dst, w, h, smoothRadius, smoothRadius);
        depth.set(dst);
      }

      if (invertDepth) {
        for (let i = 0; i < total; i++) depth[i] = 1 - depth[i];
      }

      return depth;
    }

  static renderToPixels(ctx, options = {}, sourceImageData = null) {
      const w = ctx.width;
      const h = ctx.height;
      const outW = ctx.outWidth || w;
      const outH = ctx.outHeight || h;
      const ss = ctx.ss || 1;
      const labels = ctx.pixelLabel;
      const blobRadius = options.blobRadius !== undefined ? options.blobRadius : (options.mode === 'noise' ? 0 : 2);
      const seamMode = options.seamMode || 'auto';
      const borderStrength = seamMode === 'none' ? 0 : Math.max(0, Math.min(1, options.borderStrength ?? 0.85));
      const sourceBlend = Math.max(0, Math.min(1, options.sourceBlend ?? 0));
      const pal = (Array.isArray(options.palette) && options.palette.length >= 2) ? options.palette : ctx.palette;

      const subData = new Uint8ClampedArray(ctx.total * 4);

      if (blobRadius <= 0 || borderStrength <= 0.02) {
        for (let i = 0; i < ctx.total; i++) {
          const idx = i * 4;
          const col = pal[labels[i] % pal.length];
          subData[idx] = col[0];
          subData[idx + 1] = col[1];
          subData[idx + 2] = col[2];
          subData[idx + 3] = 255;
        }
      } else {
        const gain = 1.6 + borderStrength * 3.4;

        for (let y = 0; y < h; y++) {
          const rowOff = y * w;
          const ym1 = y > 0 ? y - 1 : 0;
          const yp1 = y + 1 < h ? y + 1 : h - 1;
          const ym2 = y > 1 ? y - 2 : ym1;
          const yp2 = y + 2 < h ? y + 2 : yp1;

          for (let x = 0; x < w; x++) {
            const i = rowOff + x;
            const idx = i * 4;
            const c = labels[i];
            const baseCol = pal[c % pal.length];

            const xm1 = Math.max(0, x - ss);
            const xp1 = Math.min(w - 1, x + ss);
            const xm2 = Math.max(0, x - 2 * ss);
            const xp2 = Math.min(w - 1, x + 2 * ss);

            let sameW = 6;
            if (labels[ym1 * w + x] === c) sameW += 4;
            if (labels[yp1 * w + x] === c) sameW += 4;
            if (labels[rowOff + xm1] === c) sameW += 4;
            if (labels[rowOff + xp1] === c) sameW += 4;
            if (labels[ym1 * w + xm1] === c) sameW += 3;
            if (labels[ym1 * w + xp1] === c) sameW += 3;
            if (labels[yp1 * w + xm1] === c) sameW += 3;
            if (labels[yp1 * w + xp1] === c) sameW += 3;
            if (labels[ym2 * w + x] === c) sameW += 1.5;
            if (labels[yp2 * w + x] === c) sameW += 1.5;
            if (labels[rowOff + xm2] === c) sameW += 1.5;
            if (labels[rowOff + xp2] === c) sameW += 1.5;
            if (labels[ym2 * w + xm1] === c) sameW += 1;
            if (labels[ym2 * w + xp1] === c) sameW += 1;
            if (labels[yp2 * w + xm1] === c) sameW += 1;
            if (labels[yp2 * w + xp1] === c) sameW += 1;
            if (labels[ym1 * w + xm2] === c) sameW += 1;
            if (labels[ym1 * w + xp2] === c) sameW += 1;
            if (labels[yp1 * w + xm2] === c) sameW += 1;
            if (labels[yp1 * w + xp2] === c) sameW += 1;

            const diffFrac = 1.0 - (sameW / 44);
            if (diffFrac <= 0.005) {
              subData[idx] = baseCol[0];
              subData[idx + 1] = baseCol[1];
              subData[idx + 2] = baseCol[2];
              subData[idx + 3] = 255;
            } else {
              const t = Math.min(1.0, diffFrac * gain);
              const amt = t * t * (3 - 2 * t);
              if (seamMode === 'transparent') {
                subData[idx] = baseCol[0];
                subData[idx + 1] = baseCol[1];
                subData[idx + 2] = baseCol[2];
                subData[idx + 3] = Math.round(255 * (1 - amt));
              } else {
                let sr, sg, sb;
                if (seamMode === 'white') { sr = 255; sg = 255; sb = 255; }
                else if (seamMode === 'black') { sr = 8; sg = 12; sb = 22; }
                else { sr = Math.round(baseCol[0] * 0.42); sg = Math.round(baseCol[1] * 0.42); sb = Math.round(baseCol[2] * 0.42); }
                subData[idx] = Math.round(baseCol[0] + (sr - baseCol[0]) * amt);
                subData[idx + 1] = Math.round(baseCol[1] + (sg - baseCol[1]) * amt);
                subData[idx + 2] = Math.round(baseCol[2] + (sb - baseCol[2]) * amt);
                subData[idx + 3] = 255;
              }
            }
          }
        }
      }

      let finalData;
      if (ss === 1) {
        finalData = subData;
      } else {
        finalData = new Uint8ClampedArray(outW * outH * 4);
        for (let y = 0; y < outH; y++) {
          const sRow = y * w;
          const dRow = y * outW;
          for (let x = 0; x < outW; x++) {
            let rSum = 0, gSum = 0, bSum = 0, aSum = 0;
            const sx0 = x * ss;
            for (let k = 0; k < ss; k++) {
              const si = (sRow + sx0 + k) * 4;
              const sa = subData[si + 3];
              rSum += subData[si] * sa;
              gSum += subData[si + 1] * sa;
              bSum += subData[si + 2] * sa;
              aSum += sa;
            }
            const di = (dRow + x) * 4;
            const avgA = Math.round(aSum / ss);
            if (aSum <= 0) {
              finalData[di + 3] = 0;
            } else {
              finalData[di] = Math.round(rSum / aSum);
              finalData[di + 1] = Math.round(gSum / aSum);
              finalData[di + 2] = Math.round(bSum / aSum);
              finalData[di + 3] = avgA;
            }
          }
        }
      }

      const srcData = sourceImageData?.data || null;
      if (srcData && sourceBlend > 0.005) {
        const keep = 1 - sourceBlend;
        const outTotal = outW * outH;
        for (let i = 0; i < outTotal; i++) {
          const idx = i * 4;
          finalData[idx] = Math.round(finalData[idx] * keep + srcData[idx] * sourceBlend);
          finalData[idx + 1] = Math.round(finalData[idx + 1] * keep + srcData[idx + 1] * sourceBlend);
          finalData[idx + 2] = Math.round(finalData[idx + 2] * keep + srcData[idx + 2] * sourceBlend);
        }
      }

      return { width: outW, height: outH, data: finalData };
    }

  static renderFinalAsync(depthImageData, options = {}) {
      const ss = Math.max(2, Math.min(8, Math.round(options.supersample || 4)));
      const runSync = () => {
        const ctx = StereogramEngine.createContext(depthImageData, { ...options, supersample: ss });
        const blobR = options.blobRadius !== undefined ? options.blobRadius : 2;
        const passes = blobR <= 0 ? 0 : Math.max(0, Math.min(40, Math.round(options.passes ?? 10)));
        for (let p = 0; p < passes; p++) StereogramEngine.stepClusteringPass(ctx, blobR);
        return StereogramEngine.renderToCanvas(ctx, options, options.sourceImageData || null);
      };

      if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
        return Promise.resolve(runSync());
      }

      return new Promise((resolve) => {
        try {
          const workerSrc = `${StereogramEngine.toString()}\nself.onmessage = function(e) {\n  const { depthData, w, h, opts, srcData } = e.data;\n  const imgObj = { width: w, height: h, data: depthData };\n  const srcObj = srcData ? { width: w, height: h, data: srcData } : null;\n  const ctx = StereogramEngine.createContext(imgObj, opts);\n  const blobR = opts.blobRadius !== undefined ? opts.blobRadius : 2;\n  const passes = blobR <= 0 ? 0 : Math.max(0, Math.min(40, Math.round(opts.passes ?? 10)));\n  for (let p = 0; p < passes; p++) StereogramEngine.stepClusteringPass(ctx, blobR);\n  const px = StereogramEngine.renderToPixels(ctx, opts, srcObj);\n  self.postMessage({ width: px.width, height: px.height, data: px.data }, [px.data.buffer]);\n};`;

          const blobUrl = URL.createObjectURL(new Blob([workerSrc], { type: 'application/javascript' }));
          const worker = new Worker(blobUrl);

          worker.onmessage = (ev) => {
            URL.revokeObjectURL(blobUrl);
            worker.terminate();
            const { width, height, data } = ev.data;
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
            resolve(canvas);
          };
          worker.onerror = () => {
            URL.revokeObjectURL(blobUrl);
            worker.terminate();
            resolve(runSync());
          };

          const dCopy = new Uint8ClampedArray(depthImageData.data);
          const sCopy = options.sourceImageData?.data ? new Uint8ClampedArray(options.sourceImageData.data) : null;
          const cleanOpts = {
            depthSource: options.depthSource || 'luma',
            depthSmooth: options.depthSmooth ?? 1,
            invertDepth: Boolean(options.invertDepth),
            maxSep: options.maxSep ?? 116,
            depthPop: options.depthPop ?? 34,
            blobRadius: options.blobRadius ?? 2,
            passes: options.passes ?? 10,
            seamMode: options.seamMode || 'auto',
            borderStrength: options.borderStrength ?? 0.85,
            sourceBlend: options.sourceBlend ?? 0,
            palette: options.palette,
            seed: options.seed,
            supersample: ss
          };
          const transfers = sCopy ? [dCopy.buffer, sCopy.buffer] : [dCopy.buffer];
          worker.postMessage({ depthData: dCopy, w: depthImageData.width, h: depthImageData.height, opts: cleanOpts, srcData: sCopy }, transfers);
        } catch (e) {
          resolve(runSync());
        }
      });
    }

  static stopMagicEye(studio) {
      if (studio?._stereogramAnimRaf) {
        cancelAnimationFrame(studio._stereogramAnimRaf);
        studio._stereogramAnimRaf = null;
      }
      if (studio?._stereogramFinalTimer) {
        clearTimeout(studio._stereogramFinalTimer);
        studio._stereogramFinalTimer = null;
      }
      if (studio) studio._stereogramRenderSeq = (studio._stereogramRenderSeq || 0) + 1;
    }

  static handleButtonClick(studio, plate) {
      if (!studio || !plate) return;
      if (studio._stereogramPlateId === plate.id) { studio._closePopover(); return; }
      studio._closePopover();
      studio._stereogramPlateId = plate.id;

      const base = plate.stereogramInfo ? (plate.originalImg || plate.img) : plate.img;
      const w = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
      if (!w || !h) return;

      if (!plate._stereogramDepthData || plate._stereogramDepthData.width !== w || plate._stereogramDepthData.height !== h) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(base, 0, 0, w, h);
        plate._stereogramDepthData = ctx.getImageData(0, 0, w, h);
      }

      if (!plate.stereogramInfo) {
        const preSnapCanvas = document.createElement('canvas');
        preSnapCanvas.width = w; preSnapCanvas.height = h;
        preSnapCanvas.getContext('2d').drawImage(plate.img, 0, 0, w, h);
        studio._pushHistory('Magic Eye Stereogram', { plateId: plate.id, frozenImg: preSnapCanvas });

        const defSep = Math.max(72, Math.min(168, Math.round(w * 0.15)));
        const defPop = Math.max(20, Math.min(48, Math.round(defSep * 0.28)));
        const dusk = StereogramEngine.getStarterPalettes().dusk.colors;
        const savedPal = Array.isArray(studio.prefs.stereogramPalette) && studio.prefs.stereogramPalette.length >= 2
          ? studio.prefs.stereogramPalette.map(c => c.slice()) : dusk.map(c => c.slice());

        plate.stereogramInfo = {
          depthSource: plate.hasAlpha ? 'alpha' : 'luma', depthSmooth: 1, blobRadius: 2, passes: 10,
          seamMode: 'auto', borderStrength: 0.85, maxSep: defSep, depthPop: defPop,
          invertDepth: false, showDots: true, sourceBlend: 0, palette: savedPal, seed: Date.now() >>> 0
        };
        plate._stereogramChainCtx = null;
      }

      StereogramEngine.renderForPlate(studio, plate, true);
      StereogramEngine.scheduleFinal(studio, plate);
    }

  static renderForPlate(studio, plate, rebuildChains = false) {
      if (!plate || !plate._stereogramDepthData || !plate.stereogramInfo) return;
      const cfg = plate.stereogramInfo;
      if (rebuildChains || !plate._stereogramChainCtx) {
        plate._stereogramChainCtx = StereogramEngine.createContext(plate._stereogramDepthData, {
          depthSource: cfg.depthSource || 'luma', depthSmooth: cfg.depthSmooth ?? 1,
          maxSep: cfg.maxSep, depthPop: cfg.depthPop, invertDepth: cfg.invertDepth,
          palette: cfg.palette, seed: cfg.seed, supersample: 1
        });
        if ((cfg.blobRadius ?? 2) > 0) {
          for (let p = 0; p < (cfg.passes ?? 10); p++) StereogramEngine.stepClusteringPass(plate._stereogramChainCtx, cfg.blobRadius);
        }
      }
      plate.img = StereogramEngine.renderToCanvas(plate._stereogramChainCtx, {
        blobRadius: cfg.blobRadius ?? 2, seamMode: cfg.seamMode || 'auto',
        borderStrength: cfg.borderStrength, sourceBlend: cfg.sourceBlend, palette: cfg.palette
      }, plate._stereogramDepthData);
      plate._alphaCache = null;
      studio._renderAll();
    }

  static scheduleFinal(studio, plate) {
      StereogramEngine.stopMagicEye(studio);
      if (!plate?.stereogramInfo || !plate._stereogramDepthData) return;
      const seq = studio._stereogramRenderSeq, cfg = plate.stereogramInfo;
      studio._stereogramFinalTimer = setTimeout(async () => {
        if (seq !== studio._stereogramRenderSeq || studio._stereogramPlateId !== plate.id) return;
        const finalCanvas = await StereogramEngine.renderFinalAsync(plate._stereogramDepthData, { ...cfg, supersample: 4, sourceImageData: plate._stereogramDepthData });
        if (seq !== studio._stereogramRenderSeq || studio._stereogramPlateId !== plate.id) return;
        plate.img = finalCanvas;
        plate._alphaCache = null;
        studio._renderAll();
        studio.showToast('✨ Anti-Aliased 4× Magic Eye ready');
      }, 550);
    }

  static renderStrip(studio, bar, plate) {
      const cfg = plate?.stereogramInfo;
      if (!cfg) return;
      const starters = StereogramEngine.getStarterPalettes();
      const refreshDraftAndFinal = (rebuild) => {
        StereogramEngine.stopMagicEye(studio);
        StereogramEngine.renderForPlate(studio, plate, rebuild);
        StereogramEngine.scheduleFinal(studio, plate);
      };

      const srcSeg = studio._elSeg([['luma', '☀️ Photo', 'Use photo brightness / depth map'], ['alpha', '🗿 Cutout', 'Inflate transparent cutout silhouette into 3D dome']], cfg.depthSource || 'luma', (id) => { cfg.depthSource = id; refreshDraftAndFinal(true); });
      const lookSeg = studio._elSeg([['through', '👀 Look Through'], ['cross', 'Cross Eyes']], cfg.invertDepth ? 'cross' : 'through', (id) => { cfg.invertDepth = id === 'cross'; refreshDraftAndFinal(true); });

      const palChipsWrap = makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '3px' } });
      const savePal = () => { studio.prefs.stereogramPalette = cfg.palette.map(c => c.slice()); studio._saveStudioPrefs(); };
      const renderChips = () => {
        palChipsWrap.innerHTML = '';
        cfg.palette.forEach((rgb, idx) => {
          const rgbStr = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
          const chip = makeElement('button', {
            className: 'qms-swatch', style: { background: rgbStr, width: '17px', height: '17px' },
            title: 'Click to edit color • Right-click to remove',
            onclick: (e) => {
              e.stopPropagation();
              if (typeof ColorPicker === 'undefined') return;
              if (!studio._colorPicker) studio._colorPicker = new ColorPicker();
              studio._colorPicker.openSmartPicker(chip, rgbStr, (newCol) => {
                cfg.palette[idx] = studio.matting ? studio.matting.parseRgbTuple(newCol) : studio._parseRgbTuple(newCol);
                chip.style.background = newCol; savePal(); refreshDraftAndFinal(false);
              });
            },
            oncontextmenu: (e) => {
              e.preventDefault(); e.stopPropagation();
              if (cfg.palette.length <= 2) { studio.showToast('Keep at least 2 colors'); return; }
              cfg.palette.splice(idx, 1); savePal(); renderChips(); refreshDraftAndFinal(true);
            }
          });
          palChipsWrap.appendChild(chip);
        });
        if (cfg.palette.length < 10) {
          palChipsWrap.appendChild(makeElement('button', {
            className: 'qms-btn', style: { padding: '1px 6px', fontSize: '10px' }, title: 'Add palette color',
            onclick: () => {
              const last = cfg.palette[cfg.palette.length - 1] || [0, 200, 255];
              cfg.palette.push([Math.min(255, last[0] + 40), Math.max(20, last[1] - 30), Math.min(255, last[2] + 30)]);
              savePal(); renderChips(); refreshDraftAndFinal(true);
            }
          }, '+'));
        }
      };
      renderChips();

      const presetSel = makeElement('select', {
        style: { background: '#050811', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.4)', borderRadius: '10px', padding: '2px 6px', fontSize: '10.5px', outline: 'none' },
        onchange: (e) => {
          const pal = starters[e.target.value]; if (!pal) return;
          cfg.palette = pal.colors.map(c => c.slice()); savePal(); renderChips(); refreshDraftAndFinal(true);
        }
      }, [makeElement('option', { value: '' }, 'Palette…'), ...Object.entries(starters).map(([id, p]) => makeElement('option', { value: id }, p.label))]);

      const seamSel = makeElement('select', {
        style: { background: '#050811', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.16)', borderRadius: '10px', padding: '2px 6px', fontSize: '10.5px', outline: 'none' },
        onchange: (e) => { cfg.seamMode = e.target.value; refreshDraftAndFinal(false); }
      }, [['auto', 'Seam: Auto'], ['white', 'Seam: White'], ['black', 'Seam: Black'], ['transparent', 'Seam: Clear'], ['none', 'Seam: None']].map(([v, l]) => makeElement('option', { value: v, selected: (cfg.seamMode || 'auto') === v }, l)));

      const sBlob = studio._elSlider('Blob', 0, 10, 1, cfg.blobRadius ?? 2, (v) => v === 0 ? 'Dots' : `${v}px`, (v) => { cfg.blobRadius = v; refreshDraftAndFinal(true); }, '#38bdf8', '54px');
      const sDepth = studio._elSlider('3D', 10, 64, 2, cfg.depthPop ?? 34, (v) => `${v}px`, (v) => { cfg.depthPop = v; refreshDraftAndFinal(true); }, '#38bdf8', '54px');
      const sShow = studio._elSlider('Reveal', 0, 100, 5, Math.round((cfg.sourceBlend || 0) * 100), (v) => `${v}%`, (v) => { cfg.sourceBlend = v / 100; StereogramEngine.renderForPlate(studio, plate, false); }, '#ffd700', '50px');

      const watchBtn = makeElement('button', {
        className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#ffd700' },
        onclick: () => {
          StereogramEngine.stopMagicEye(studio);
          if ((cfg.blobRadius ?? 2) <= 0) cfg.blobRadius = 2;
          plate._stereogramChainCtx = StereogramEngine.createContext(plate._stereogramDepthData, { ...cfg, supersample: 1 });
          const totalPasses = Math.max(1, cfg.passes || 10);
          let cur = 0;
          const tick = () => {
            if (studio._stereogramPlateId !== plate.id) { studio._stereogramAnimRaf = null; return; }
            if (cur > 0) StereogramEngine.stepClusteringPass(plate._stereogramChainCtx, cfg.blobRadius);
            plate.img = StereogramEngine.renderToCanvas(plate._stereogramChainCtx, cfg, plate._stereogramDepthData);
            plate._alphaCache = null; studio._renderAll();
            cur++;
            if (cur <= totalPasses) studio._stereogramAnimRaf = requestAnimationFrame(tick);
            else { studio._stereogramAnimRaf = null; StereogramEngine.scheduleFinal(studio, plate); }
          };
          studio._stereogramAnimRaf = requestAnimationFrame(tick);
        }
      }, '▶ Watch');

      const spawnBtn = makeElement('button', {
        className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#00e676' },
        onclick: () => {
          StereogramEngine.stopMagicEye(studio);
          const copy = document.createElement('canvas');
          copy.width = plate.img.width; copy.height = plate.img.height;
          copy.getContext('2d').drawImage(plate.img, 0, 0);
          plate.img = plate.originalImg; plate.stereogramInfo = null; plate._stereogramDepthData = null; plate._stereogramChainCtx = null;
          studio._closePopover(); studio.addImagePlate(copy); studio.showToast('🌀 Created Magic Eye on new plate');
        }
      }, '➕ New Plate');

      bar.append(srcSeg, lookSeg, presetSel, palChipsWrap, seamSel, sBlob.el, sDepth.el, sShow.el, watchBtn, spawnBtn, makeElement('button', { className: 'qms-btn primary', style: { padding: '3px 10px', fontSize: '11px' }, onclick: () => studio._closePopover() }, '✓ Done [Esc]'));
    }
}

globalThis.StereogramEngine = StereogramEngine;
if (typeof module !== 'undefined' && module.exports) module.exports = StereogramEngine;