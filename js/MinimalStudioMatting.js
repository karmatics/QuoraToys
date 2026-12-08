/**
 * MinimalStudioMatting
 * Handles dual-background alpha knockout, connected color/hue removal,
 * shading-preserving recolor, garbage/protect masks, and the soft brush engine.
 */
class MinimalStudioMatting {
  constructor(studio) {
    this.studio = studio;
    this._brushReticleEl = null;
    this._colorLoupeEl = null;
    this._pickHudPill = null;
    this._brushPopoverControls = null;
    this._lastBrushPlateId = null;
    this._lastBrushEndNorm = null;
  }

  destroy() {
    this.hideBrushReticle();
    this.hideColorLoupe();
    if (this._brushReticleEl) { this._brushReticleEl.remove(); this._brushReticleEl = null; }
    if (this._colorLoupeEl) { this._colorLoupeEl.remove(); this._colorLoupeEl = null; }
  }

  parseRgbTuple(colorStr) {
    const arr = (typeof AppColorUtils !== 'undefined' && AppColorUtils.rgbStringToRgbArray)
      ? AppColorUtils.rgbStringToRgbArray(colorStr) : null;
    return arr || [255, 45, 130];
  }

  colorToHex(colorStr) {
    if (!colorStr) return '#0284c7';
    const str = String(colorStr).trim();
    if (str.startsWith('#')) return str;
    const m = str.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
    if (!m) return '#0284c7';
    const hx = (n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
    return `#${hx(m[1])}${hx(m[2])}${hx(m[3])}`;
  }

  rgbToHsvTuple(r, g, b) {
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const delta = mx - mn;
    if (delta < 1e-4) return [0, 0, mx / 255, 0];
    let h = mx === r ? ((g - b) / delta) % 6 : (mx === g ? (b - r) / delta + 2 : (r - g) / delta + 4);
    h *= 60;
    if (h < 0) h += 360;
    return [h, mx > 0 ? delta / mx : 0, mx / 255, delta];
  }

  hsvToRgbTuple(hDeg, s, v) {
    const h = (((hDeg % 360) + 360) % 360) / 60;
    const c = v * s;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 1) { r = c; g = x; }
    else if (h < 2) { r = x; g = c; }
    else if (h < 3) { g = c; b = x; }
    else if (h < 4) { g = x; b = c; }
    else if (h < 5) { r = x; b = c; }
    else { r = c; b = x; }
    return [
      Math.max(0, Math.min(255, Math.round((r + m) * 255))),
      Math.max(0, Math.min(255, Math.round((g + m) * 255))),
      Math.max(0, Math.min(255, Math.round((b + m) * 255)))
    ];
  }

  ensurePlatePixelBase(plate) {
    if (!plate) return false;
    if (!plate._hueBaseImg || (plate._lastHueOutputCanvas && plate.img !== plate._lastHueOutputCanvas)) {
      plate._hueBaseImg = plate.img;
      plate._hueBaseData = null;
      plate._lastHueOutputCanvas = null;
    }
    const base = plate._hueBaseImg;
    const w = base.naturalWidth || base.width;
    const h = base.naturalHeight || base.height;
    if (!w || !h) return false;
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
    return true;
  }

  samplePlatePixelAtEvent(plate, e) {
    const s = this.studio;
    if (!plate || !this.ensurePlatePixelBase(plate) || !s.viewport) return null;
    const [wx, wy] = s._vpToStage(e);
    const px = Math.floor(((wx - plate.x) / Math.max(1, plate.width)) * plate._hueBaseW);
    const py = Math.floor(((wy - plate.y) / Math.max(1, plate.height)) * plate._hueBaseH);
    if (px < 0 || px >= plate._hueBaseW || py < 0 || py >= plate._hueBaseH) return null;
    const idx = (py * plate._hueBaseW + px) * 4;
    const r = plate._hueBaseData[idx], g = plate._hueBaseData[idx + 1], b = plate._hueBaseData[idx + 2], a = plate._hueBaseData[idx + 3];
    const [hue, sat, val, delta] = this.rgbToHsvTuple(r, g, b);
    return { px, py, r, g, b, a, hue, sat, val, delta };
  }

  ensurePlateGarbageMask(plate) {
    if (!plate) return null;
    if (plate.garbageMask?.canvas) return plate.garbageMask;
    const base = plate.originalImg || plate.img;
    const w = base.naturalWidth || base.width || plate.width;
    const h = base.naturalHeight || base.height || plate.height;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    plate.garbageMask = {
      canvas: c, w, h, invert: false,
      color: this.studio.prefs.maskColor || 'rgb(255, 45, 130)'
    };
    return plate.garbageMask;
  }

  buildGarbageMaskAlphaArray(plate) {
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
    const data = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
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

  recolorMaskCanvas(plate, newColorStr) {
    const gm = plate?.garbageMask;
    if (!gm || !gm.canvas) return;
    gm.color = newColorStr;
    const [mr, mg, mb] = this.parseRgbTuple(newColorStr);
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

  createMaskCanvasFromAlpha(w, h, alphaBytes, colorStr) {
    const [mr, mg, mb] = this.parseRgbTuple(colorStr);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const out = img.data;
    for (let i = 0; i < w * h; i++) {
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

  reapplyActiveMaskEffect(plate) {
    const hasLive = Boolean(plate?._hueBaseData && plate?._lastHueOutputCanvas);
    if (hasLive && plate.recolorInfo) {
      this.applyRecolorToPlate(plate, plate.recolorInfo.fromHue, plate.recolorInfo.targetColor, plate.recolorInfo.tol, false);
    } else if (hasLive && plate.removeInfo?.mode === 'rgb' && plate.removeInfo.seedRgb) {
      const rm = plate.removeInfo;
      this.applyColorKeyToAlpha(plate, rm.seedPt, rm.seedRgb, rm.tol, rm.feather, rm.connectedOnly, false);
    } else if (hasLive && plate.hueInfo) {
      this.applyHueToAlpha(plate, plate.hueInfo.hue, plate.hueInfo.tolerance, plate.backdropFill || null, false);
    } else {
      this.studio._renderAll();
    }
  }

  estimateBackgroundPair(d1, d2, w, h) {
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
      return { idx, c1, c2, mag: Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]) };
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
      if (score > bestScore) { bestScore = score; bestCluster = members; }
    });

    const b1 = [0, 1, 2].map(k => median(bestCluster.map(p => p.c1[k])));
    const b2 = [0, 1, 2].map(k => median(bestCluster.map(p => p.c2[k])));
    const deltaMag = Math.hypot(b1[0] - b2[0], b1[1] - b2[1], b1[2] - b2[2]);
    const clusterIndices = new Set(bestCluster.map(p => p.idx));
    const cornerField = [0, 1, 2, 3].every(i => clusterIndices.has(i))
      ? { c1: [0, 1, 2, 3].map(i => patches[i].c1), c2: [0, 1, 2, 3].map(i => patches[i].c2) }
      : null;
    return { b1, b2, deltaMag, cornerField };
  }

  applyDualKnockout(plate, secondImg) {
    const s = this.studio;
    if (!plate || !secondImg) return;
    const baseImg = plate.originalImg || plate.img;
    const w = baseImg.naturalWidth || baseImg.width;
    const h = baseImg.naturalHeight || baseImg.height;
    if (!w || !h) return;

    const readPixels = (src) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(src, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const d1 = readPixels(baseImg);
    const d2 = readPixels(secondImg);
    const { b1, b2, deltaMag, cornerField } = this.estimateBackgroundPair(d1, d2, w, h);
    if (deltaMag < 18) {
      s.showToast('⚠️ Both backgrounds look identical — use two different BG colors (e.g. white + black or gray)');
      return;
    }

    const neutralWeight = (bg) => {
      const n = 1 / (1 + (Math.max(bg[0], bg[1], bg[2]) - Math.min(bg[0], bg[1], bg[2])) / 45);
      return n * n;
    };
    const nw1 = neutralWeight(b1), nw2 = neutralWeight(b2);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w; outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    const outImgData = outCtx.createImageData(w, h);
    const out = outImgData.data;

    const bilerp = (tl, tr, bl, br, u, v) => (tl * (1 - u) + tr * u) * (1 - v) + (bl * (1 - u) + br * u) * v;
    const unpremult = (v1, bg1, v2, bg2, alphaQ, oma) => {
      const f1 = (v1 - oma * bg1) / alphaQ;
      const f2 = (v2 - oma * bg2) / alphaQ;
      const c1M = (bg1 > 160 ? Math.min(24, 255 - v1) : (bg1 < 95 ? Math.min(24, v1) : 24)) + 1;
      const c2M = (bg2 > 160 ? Math.min(24, 255 - v2) : (bg2 < 95 ? Math.min(24, v2) : 24)) + 1;
      const w1 = c1M * nw1, w2 = c2M * nw2;
      return Math.max(0, Math.min(255, Math.round((f1 * w1 + f2 * w2) / Math.max(1e-4, w1 + w2))));
    };

    const invW = 1 / Math.max(1, w - 1), invH = 1 / Math.max(1, h - 1);
    const constDbLenSq = (b1[0] - b2[0]) ** 2 + (b1[1] - b2[1]) ** 2 + (b1[2] - b2[2]) ** 2;

    for (let y = 0; y < h; y++) {
      const v = y * invH;
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r1 = d1[idx], g1 = d1[idx + 1], b1p = d1[idx + 2], a1 = d1[idx + 3];
        const r2 = d2[idx], g2 = d2[idx + 1], b2p = d2[idx + 2], a2 = d2[idx + 3];
        if (a1 < 10 && a2 < 10) { out[idx + 3] = 0; continue; }

        let lb1R = b1[0], lb1G = b1[1], lb1B = b1[2], lb2R = b2[0], lb2G = b2[1], lb2B = b2[2];
        if (cornerField) {
          const u = x * invW;
          lb1R = bilerp(cornerField.c1[0][0], cornerField.c1[1][0], cornerField.c1[2][0], cornerField.c1[3][0], u, v);
          lb1G = bilerp(cornerField.c1[0][1], cornerField.c1[1][1], cornerField.c1[2][1], cornerField.c1[3][1], u, v);
          lb1B = bilerp(cornerField.c1[0][2], cornerField.c1[1][2], cornerField.c1[2][2], cornerField.c1[3][2], u, v);
          lb2R = bilerp(cornerField.c2[0][0], cornerField.c2[1][0], cornerField.c2[2][0], cornerField.c2[3][0], u, v);
          lb2G = bilerp(cornerField.c2[0][1], cornerField.c2[1][1], cornerField.c2[2][1], cornerField.c2[3][1], u, v);
          lb2B = bilerp(cornerField.c2[0][2], cornerField.c2[1][2], cornerField.c2[2][2], cornerField.c2[3][2], u, v);
        }

        const dbR = lb1R - lb2R, dbG = lb1G - lb2G, dbB = lb1B - lb2B;
        const dbLenSq = Math.max(constDbLenSq * 0.25, dbR * dbR + dbG * dbG + dbB * dbB);
        const dbLen = Math.sqrt(dbLenSq);
        const diR = r1 - r2, diG = g1 - g2, diB = b1p - b2p;

        let oma = Math.max(0, Math.min(1, (diR * dbR + diG * dbG + diB * dbB) / dbLenSq));
        const perpMag = Math.hypot(diR - oma * dbR, diG - oma * dbG, diB - oma * dbB);
        const distB1 = Math.hypot(r1 - lb1R, g1 - lb1G, b1p - lb1B);
        const distB2 = Math.hypot(r2 - lb2R, g2 - lb2G, b2p - lb2B);

        if ((distB1 < 14 && distB2 < 14) || (oma >= 0.90 && perpMag < Math.max(28, dbLen * 0.16))) oma = 1.0;
        else if (oma < 0.04) oma = 0.0;
        else if (oma < 0.85 && perpMag > 24) oma *= Math.max(0, 1 - (perpMag - 24) / Math.max(40, dbLen * 0.35));

        const alphaByte = Math.round(Math.max(0, Math.min(1, 1 - oma)) * 255);
        if (alphaByte <= 12) { out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0; continue; }
        if (alphaByte === 255) {
          const wSum = nw1 + nw2;
          out[idx] = Math.round((r1 * nw1 + r2 * nw2) / wSum);
          out[idx + 1] = Math.round((g1 * nw1 + g2 * nw2) / wSum);
          out[idx + 2] = Math.round((b1p * nw1 + b2p * nw2) / wSum);
          out[idx + 3] = 255;
          continue;
        }
        const alphaQ = alphaByte / 255;
        const omaQ = 1 - alphaQ;
        out[idx] = unpremult(r1, lb1R, r2, lb2R, alphaQ, omaQ);
        out[idx + 1] = unpremult(g1, lb1G, g2, lb2G, alphaQ, omaQ);
        out[idx + 2] = unpremult(b1p, lb1B, b2p, lb2B, alphaQ, omaQ);
        out[idx + 3] = alphaByte;
      }
    }

    outCtx.putImageData(outImgData, 0, 0);
    s._pushHistory('Background Removal');
    plate.img = outCanvas;
    plate.hasAlpha = true;
    plate.mattingInfo = { b1, b2 };
    plate._hueBaseImg = null; plate._hueBaseData = null; plate._lastHueOutputCanvas = null;
    plate._brushOrigCanvas = null; plate._alphaCache = null;
    s._renderAll();
    s.showToast(`✨ Background removed (rgb(${b1.join(',')}) vs rgb(${b2.join(',')}))`);
  }

  applyHueToAlpha(plate, hueDeg, tolDeg = 42, backdropHex = null, announce = true) {
    const s = this.studio;
    if (!plate || !plate._hueBaseData) return;
    const w = plate._hueBaseW, h = plate._hueBaseH, src = plate._hueBaseData;
    const maskAlphaArr = plate.garbageMask ? this.buildGarbageMaskAlphaArray(plate) : null;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w; outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;

    let fillRgb = null;
    if (backdropHex && backdropHex.startsWith('#')) {
      let hex = backdropHex.slice(1);
      if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
      if (hex.length === 6) fillRgb = [0, 2, 4].map(o => parseInt(hex.slice(o, o + 2), 16) || 0);
    }

    const softEdge = Math.max(4, tolDeg * 0.28), hardLimit = tolDeg - softEdge;
    for (let i = 0; i < w * h; i++) {
      const idx = i * 4;
      const r = src[idx], g = src[idx + 1], b = src[idx + 2], a0 = src[idx + 3];
      if (a0 < 4) { out[idx + 3] = 0; continue; }
      const allowEffect = maskAlphaArr ? (1.0 - maskAlphaArr[i]) : 1.0;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), delta = mx - mn;
      if (allowEffect <= 0.004 || delta < 2) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      const [pxHue] = this.rgbToHsvTuple(r, g, b);
      let dH = Math.abs(pxHue - hueDeg);
      if (dH > 180) dH = 360 - dH;
      if (dH >= tolDeg) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      const weight = (dH <= hardLimit ? 1.0 : Math.max(0, (tolDeg - dH) / softEdge)) * allowEffect;
      const stripAlpha = Math.max(0, Math.min(1, 1 - weight * (delta / 255)));
      if (fillRgb) {
        const oma = 1 - stripAlpha;
        out[idx] = Math.max(0, Math.min(255, Math.round(r - weight * (r - mn) + oma * fillRgb[0])));
        out[idx + 1] = Math.max(0, Math.min(255, Math.round(g - weight * (g - mn) + oma * fillRgb[1])));
        out[idx + 2] = Math.max(0, Math.min(255, Math.round(b - weight * (b - mn) + oma * fillRgb[2])));
        out[idx + 3] = a0;
      } else {
        const finalA = Math.round((a0 / 255) * stripAlpha * 255);
        if (stripAlpha <= 0.004 || finalA === 0) {
          out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0;
        } else {
          out[idx] = Math.max(0, Math.min(255, Math.round((r - weight * (r - mn)) / stripAlpha)));
          out[idx + 1] = Math.max(0, Math.min(255, Math.round((g - weight * (g - mn)) / stripAlpha)));
          out[idx + 2] = Math.max(0, Math.min(255, Math.round((b - weight * (b - mn)) / stripAlpha)));
          out[idx + 3] = finalA;
        }
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    plate._lastHueOutputCanvas = outCanvas;
    plate.img = outCanvas;
    plate.hasAlpha = true;
    plate._alphaCache = null;
    s._renderAll();
    if (announce) s.showToast(`🎨 Stripped hue ${Math.round(hueDeg)}° (±${Math.round(tolDeg)}°)${maskAlphaArr ? ' with Garbage Mask' : ''}`);
  }

  applyColorKeyToAlpha(plate, seedPt, seedRgb, tol = 32, feather = 22, connectedOnly = true, announce = true) {
    const s = this.studio;
    if (!plate || !this.ensurePlatePixelBase(plate)) return;
    const w = plate._hueBaseW, h = plate._hueBaseH, src = plate._hueBaseData, total = w * h;
    const maskAlphaArr = plate.garbageMask ? this.buildGarbageMaskAlphaArray(plate) : null;
    const [sr, sg, sb] = seedRgb;
    const hardTol = Math.max(2, tol * 0.45), maxReach = Math.max(hardTol + 4, tol + feather), maxReachSq = maxReach * maxReach;

    let reached = null;
    if (connectedOnly) {
      reached = new Uint8Array(total);
      const queue = new Int32Array(total);
      let head = 0, tail = 0;
      const trySeed = (sx, sy) => {
        if (sx < 0 || sx >= w || sy < 0 || sy >= h) return;
        const p = sy * w + sx;
        if (reached[p]) return;
        const i4 = p * 4;
        if (src[i4 + 3] < 10 || ((src[i4] - sr) ** 2 + (src[i4 + 1] - sg) ** 2 + (src[i4 + 2] - sb) ** 2) <= maxReachSq) {
          reached[p] = 1; queue[tail++] = p;
        }
      };
      if (seedPt) trySeed(seedPt[0], seedPt[1]);
      else [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].forEach(([cx, cy]) => trySeed(cx, cy));
      while (head < tail) {
        const cur = queue[head++], cx = cur % w, cy = (cur - cx) / w;
        if (cx > 0) trySeed(cx - 1, cy);
        if (cx + 1 < w) trySeed(cx + 1, cy);
        if (cy > 0) trySeed(cx, cy - 1);
        if (cy + 1 < h) trySeed(cx, cy + 1);
      }
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w; outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;
    const span = Math.max(1, maxReach - hardTol);

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = src[idx], g = src[idx + 1], b = src[idx + 2], a0 = src[idx + 3];
      if (a0 < 4) { out[idx + 3] = 0; continue; }
      const allowEffect = maskAlphaArr ? (1.0 - maskAlphaArr[i]) : 1.0;
      if (allowEffect <= 0.004 || (reached && !reached[i])) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      const dist = Math.hypot(r - sr, g - sg, b - sb);
      if (dist >= maxReach) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      let stripRatio = dist <= hardTol ? 1.0 : (1 - (dist - hardTol) / span);
      stripRatio = stripRatio * stripRatio * (3 - 2 * stripRatio) * allowEffect;
      const keepA = Math.max(0, Math.min(1, 1 - stripRatio));
      const finalA = Math.round((a0 / 255) * keepA * 255);
      if (finalA <= 6 || keepA <= 0.02) {
        out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0;
      } else {
        const oma = 1 - keepA, denom = Math.max(0.12, keepA);
        out[idx] = Math.max(0, Math.min(255, Math.round((r - oma * sr) / denom)));
        out[idx + 1] = Math.max(0, Math.min(255, Math.round((g - oma * sg) / denom)));
        out[idx + 2] = Math.max(0, Math.min(255, Math.round((b - oma * sb) / denom)));
        out[idx + 3] = finalA;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    plate._lastHueOutputCanvas = outCanvas;
    plate.img = outCanvas;
    plate.hasAlpha = true;
    plate._alphaCache = null;
    s._renderAll();
    if (announce) s.showToast(`🪄 Removed rgb(${sr},${sg},${sb}) (±${Math.round(tol)})`);
  }

  applyRecolorToPlate(plate, fromHueDeg, targetColorStr, tolDeg = 42, announce = true) {
    const s = this.studio;
    if (!plate || !this.ensurePlatePixelBase(plate)) return;
    const w = plate._hueBaseW, h = plate._hueBaseH, src = plate._hueBaseData, total = w * h;
    const maskAlphaArr = plate.garbageMask ? this.buildGarbageMaskAlphaArray(plate) : null;
    const targetRgb = this.parseRgbTuple(targetColorStr || 'rgb(0, 200, 255)');
    const [tH, tS, tV, tDelta] = this.rgbToHsvTuple(targetRgb[0], targetRgb[1], targetRgb[2]);
    const isNeutralTarget = tDelta < 14;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w; outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    const outImg = outCtx.createImageData(w, h);
    const out = outImg.data;
    const softEdge = Math.max(6, tolDeg * 0.34), hardLimit = tolDeg - softEdge;

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const r = src[idx], g = src[idx + 1], b = src[idx + 2], a0 = src[idx + 3];
      if (a0 < 4) { out[idx + 3] = 0; continue; }
      const allowEffect = maskAlphaArr ? (1.0 - maskAlphaArr[i]) : 1.0;
      const [pxHue, pxSat, pxVal, delta] = this.rgbToHsvTuple(r, g, b);
      if (allowEffect <= 0.004 || delta < 4) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      let dH = Math.abs(pxHue - fromHueDeg);
      if (dH > 180) dH = 360 - dH;
      if (dH >= tolDeg) {
        out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue;
      }
      const rawWeight = dH <= hardLimit ? 1.0 : Math.max(0, (tolDeg - dH) / softEdge);
      const weight = rawWeight * rawWeight * (3 - 2 * rawWeight) * allowEffect;
      let nr, ng, nb;
      if (isNeutralTarget) {
        const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        [nr, ng, nb] = this.hsvToRgbTuple(pxHue, pxSat * 0.08, Math.max(0, Math.min(1, luma * (0.35 + 1.15 * tV))));
      } else {
        [nr, ng, nb] = this.hsvToRgbTuple(tH, Math.max(0, Math.min(1, pxSat * (0.28 + 0.72 * tS))), Math.max(0, Math.min(1, pxVal * (0.78 + 0.28 * tV))));
      }
      out[idx] = Math.round(r + (nr - r) * weight);
      out[idx + 1] = Math.round(g + (ng - g) * weight);
      out[idx + 2] = Math.round(b + (nb - b) * weight);
      out[idx + 3] = a0;
    }
    outCtx.putImageData(outImg, 0, 0);
    plate._lastHueOutputCanvas = outCanvas;
    plate.img = outCanvas;
    plate._alphaCache = null;
    s._renderAll();
    if (announce) s.showToast(`🎨 Recolored hue ${Math.round(fromHueDeg)}° → ${targetColorStr}`);
  }

  applyAutoCornersRemove(plate) {
    const s = this.studio;
    if (!plate || !this.ensurePlatePixelBase(plate)) return;
    const w = plate._hueBaseW, h = plate._hueBaseH, src = plate._hueBaseData;
    const samples = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([cx, cy]) => {
      const i = (Math.max(0, cy) * w + Math.max(0, cx)) * 4;
      return [src[i], src[i + 1], src[i + 2], src[i + 3]];
    }).filter(c => c[3] > 20);

    if (samples.length === 0) { s.showToast('Corners are already transparent'); return; }
    const avg = [0, 1, 2].map(k => Math.round(samples.reduce((acc, c) => acc + c[k], 0) / samples.length));
    s._pushHistory('Auto Remove Background');
    const tol = plate.removeInfo?.tol ?? 36;
    const feather = plate.removeInfo?.feather ?? 22;
    plate.removeInfo = { mode: 'rgb', seedRgb: avg, seedPt: null, tol, feather, connectedOnly: true };
    s._removePlateId = plate.id;
    s._pickMode = null; s._pickPlateId = null;
    this.applyColorKeyToAlpha(plate, null, avg, tol, feather, true, true);
  }

  handleRemoveButtonClick(plate) {
    const s = this.studio;
    if (!plate) return;
    if (s._removePlateId === plate.id || (s._pickMode === 'remove' && s._pickPlateId === plate.id)) {
      s._closePopover(); return;
    }
    s._closePopover();
    if (!plate.removeInfo && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas) {
      plate._hueBaseImg = null; plate._hueBaseData = null; plate._lastHueOutputCanvas = null;
    }
    if (!this.ensurePlatePixelBase(plate)) return;
    if (plate.removeInfo && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas) {
      s._removePlateId = plate.id; s._renderAll(); return;
    }
    s._pickMode = 'remove'; s._pickPlateId = plate.id; s._removePlateId = plate.id;
    s._renderAll();
  }

  handleRecolorButtonClick(plate, anchorBtn = null) {
    const s = this.studio;
    if (!plate) return;
    if (s._recolorPlateId === plate.id && !s._pickMode) { s._closePopover(); return; }
    s._closePopover();
    if (!plate.recolorInfo && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas) {
      plate._hueBaseImg = null; plate._hueBaseData = null; plate._lastHueOutputCanvas = null;
    }
    if (!this.ensurePlatePixelBase(plate)) return;
    if (plate.recolorInfo && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas) {
      s._recolorPlateId = plate.id; s._renderAll();
      if (anchorBtn) this.openRecolorColorPicker(plate, anchorBtn);
      return;
    }
    s._pickMode = 'recolor'; s._pickPlateId = plate.id; s._recolorPlateId = plate.id;
    s._renderAll();
  }

  handleRemovePickClick(plate, e) {
    const s = this.studio;
    const px = this.samplePlatePixelAtEvent(plate, e);
    if (!px) return;
    if (px.a < 12) { this.pulsePickHudWarning('That spot is already transparent — click the background color to remove'); return; }
    const prefMode = plate.removeInfo?.mode || 'auto';
    const useHue = prefMode === 'hue' || (prefMode === 'auto' && px.delta >= 26);

    s._pickMode = null; s._pickPlateId = null; this.hideColorLoupe();
    s._pushHistory('Remove Background');
    if (useHue) {
      const tol = plate.hueInfo?.tolerance ?? 42;
      plate.hueInfo = { hue: px.hue, tolerance: tol };
      plate.removeInfo = { mode: 'hue', hue: px.hue, tol, feather: 18, connectedOnly: true };
      s._removePlateId = plate.id;
      this.applyHueToAlpha(plate, px.hue, tol, null, true);
    } else {
      const tol = plate.removeInfo?.tol ?? 36, feather = plate.removeInfo?.feather ?? 22;
      const connectedOnly = plate.removeInfo?.connectedOnly !== false;
      plate.removeInfo = { mode: 'rgb', seedRgb: [px.r, px.g, px.b], seedPt: [px.px, px.py], tol, feather, connectedOnly };
      s._removePlateId = plate.id;
      this.applyColorKeyToAlpha(plate, [px.px, px.py], [px.r, px.g, px.b], tol, feather, connectedOnly, true);
    }
  }

  handleRecolorPickClick(plate, e, anchorEl = null, opts = {}) {
      const s = this.studio;
      const px = this.samplePlatePixelAtEvent(plate, e);
      if (!px) return;
      if (px.a < 12) {
        if (!opts.quiet) this.pulsePickHudWarning('That spot is transparent — click a colored region to recolor');
        return;
      }
      if (px.delta < 12) {
        if (opts.quiet) s._setWhisper?.('Neutral gray/white spot — use C + click on a colored area to recolor');
        else this.pulsePickHudWarning('That spot is neutral gray — click a colored part of the subject');
        return;
      }

      s._pickMode = null; s._pickPlateId = null; this.hideColorLoupe();
      s._pushHistory('Recolor Subject');
      const prevTarget = plate.recolorInfo?.targetColor || 'rgb(0, 205, 255)';
      const tol = plate.recolorInfo?.tol ?? 42;
      plate.recolorInfo = { fromHue: px.hue, targetColor: prevTarget, tol };
      s._recolorPlateId = plate.id;
      this.applyRecolorToPlate(plate, px.hue, prevTarget, tol, false);

      const anchor = anchorEl || s.drawInspectorBar?.querySelector('.qms-recolor-swatch-btn') || s.floatingHeaderHost?.querySelector('.qms-plate-header');
      if (anchor) this.openRecolorColorPicker(plate, anchor);
    }
  openRecolorColorPicker(plate, anchorEl) {
    const s = this.studio;
    if (!plate?.recolorInfo || typeof ColorPicker === 'undefined') return;
    if (!s._colorPicker) s._colorPicker = new ColorPicker();
    const snap = s._captureSnapshot('Recolor Target');
    let committed = false;
    s._colorPicker.openSmartPicker(anchorEl, plate.recolorInfo.targetColor || 'rgb(0, 205, 255)', (newCol) => {
      if (!committed) { committed = true; s._commitSnapshot(snap); }
      plate.recolorInfo.targetColor = newCol;
      this.applyRecolorToPlate(plate, plate.recolorInfo.fromHue, newCol, plate.recolorInfo.tol, false);
    });
  }

  handleSoftBrushButtonClick(plate) {
    const s = this.studio;
    if (s._brushPlateId === plate.id) { s._closePopover(); return; }
    s._closePopover();
    s._brushPlateId = plate.id;
    if (s.prefs.brushTarget === 'mask') {
      this.ensurePlateGarbageMask(plate);
      plate.showMask = true;
    }
    s._renderAll();
    s.showToast('🧹 Brush ready • Ctrl: Invert • Alt: Smooth • [ / ]: Size • \\: Edge View');
  }

  brushSliderToPx(val) {
    return Math.max(1, Math.min(2000, Math.round(Math.pow(2000, Math.max(0, Math.min(1, Number(val) / 1000))))));
  }

  brushPxToSlider(px) {
    return Math.round((Math.log(Math.max(1, Math.min(2000, Number(px) || 44))) / Math.log(2000)) * 1000);
  }

  cycleEdgeView() {
    const s = this.studio;
    const modes = ['none', 'checker', 'black', 'white', 'pink', 'matte'];
    const labels = {
      none: 'Normal Backdrop', checker: 'High-Contrast Alpha Grid',
      black: 'Solid Black (Light Halos)', white: 'Solid White (Dark Halos)',
      pink: 'Hot Pink (All Halos)', matte: 'Grayscale Alpha Matte'
    };
    const next = modes[(modes.indexOf(s.prefs.edgeViewMode || 'none') + 1) % modes.length];
    s.prefs.edgeViewMode = next;
    s._updateBackdropRender();
    s._renderAll();
    this._brushPopoverControls?.syncEdgeView?.();
    s.showToast(`👁️ Edge View: ${labels[next]} [\\]`);
    return next;
  }

  makeAlphaMatteCanvas(srcImg) {
    if (!srcImg) return null;
    const w = srcImg.naturalWidth || srcImg.width, h = srcImg.naturalHeight || srcImg.height;
    if (!w || !h) return null;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(srcImg, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h), d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      d[i] = d[i + 1] = d[i + 2] = a;
      d[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  resolveBrushModeForEvent(e) {
    const p = this.studio.prefs;
    const isCtrl = Boolean(e?.ctrlKey || e?.metaKey);
    const isAlt = Boolean(e?.altKey);
    if (p.brushTarget === 'mask') {
      const baseErase = p.maskBrushAction === 'erase';
      return (isCtrl ? !baseErase : baseErase) ? 'erase-mask' : 'paint-mask';
    }
    if (isAlt) return 'smooth';
    if (p.brushFlavor === 'smooth') return 'smooth';
    if (p.brushFlavor === 'defringe') return 'defringe';
    const baseRestore = p.brushMode === 'restore';
    return (isCtrl ? !baseRestore : baseRestore) ? 'restore' : 'erase';
  }

  stampCoverageDab(covBuf, w, h, cx, cy, coreR, outerR, strength, isFlow) {
    const effR = Math.max(0.65, outerR);
    const x0 = Math.max(0, Math.floor(cx - effR)), y0 = Math.max(0, Math.floor(cy - effR));
    const x1 = Math.min(w, Math.ceil(cx + effR) + 1), y1 = Math.min(h, Math.ceil(cy + effR) + 1);
    if (x1 <= x0 || y1 <= y0) return null;
    const span = Math.max(1e-4, outerR - coreR), hasFeather = outerR > coreR + 0.25;
    const outerSq = effR * effR, coreSq = coreR * coreR;

    for (let y = y0; y < y1; y++) {
      const dy2 = (y - cy) ** 2, row = y * w;
      for (let x = x0; x < x1; x++) {
        const d2 = (x - cx) ** 2 + dy2;
        if (d2 > outerSq) continue;
        let falloff = 1.0;
        if (hasFeather && d2 > coreSq) {
          const u = (Math.sqrt(d2) - coreR) / span;
          falloff = u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u));
        }
        if (falloff <= 0.002) continue;
        const p = row + x;
        if (isFlow) covBuf[p] = Math.min(1, covBuf[p] + falloff * strength * 0.35);
        else if (falloff * strength > covBuf[p]) covBuf[p] = falloff * strength;
      }
    }
    return { x0, y0, x1, y1 };
  }

  applyBrushRegion(baseData, origData, covBuf, targetImgData, w, h, rx0, ry0, rx1, ry1, mode, maskRgb = [255, 45, 130]) {
    const out = targetImgData.data, base = baseData.data, orig = origData ? origData.data : null;
    const [mr, mg, mb] = maskRgb;

    for (let y = ry0; y < ry1; y++) {
      const row = y * w;
      for (let x = rx0; x < rx1; x++) {
        const p = row + x, c = covBuf[p];
        if (c <= 0.001) continue;
        const idx = p * 4;

        if (mode === 'erase' || mode === 'erase-mask') {
          const nextA = Math.round(base[idx + 3] * (1 - c));
          out[idx] = base[idx]; out[idx + 1] = base[idx + 1]; out[idx + 2] = base[idx + 2];
          out[idx + 3] = nextA <= 2 ? 0 : nextA;
        } else if (mode === 'paint-mask') {
          out[idx] = mr; out[idx + 1] = mg; out[idx + 2] = mb;
          out[idx + 3] = Math.max(base[idx + 3], Math.round(255 * c));
        } else if (mode === 'restore' && orig) {
          const a0 = base[idx + 3], a1 = orig[idx + 3];
          if (a0 < 8) { out[idx] = orig[idx]; out[idx + 1] = orig[idx + 1]; out[idx + 2] = orig[idx + 2]; }
          else {
            out[idx] = Math.round(base[idx] + (orig[idx] - base[idx]) * c);
            out[idx + 1] = Math.round(base[idx + 1] + (orig[idx + 1] - base[idx + 1]) * c);
            out[idx + 2] = Math.round(base[idx + 2] + (orig[idx + 2] - base[idx + 2]) * c);
          }
          out[idx + 3] = Math.round(a0 + (a1 - a0) * c);
        } else if (mode === 'smooth') {
          const ym2 = Math.max(0, y - 2), ym1 = Math.max(0, y - 1), yp1 = Math.min(h - 1, y + 1), yp2 = Math.min(h - 1, y + 2);
          const xm2 = Math.max(0, x - 2), xm1 = Math.max(0, x - 1), xp1 = Math.min(w - 1, x + 1), xp2 = Math.min(w - 1, x + 2);
          const sumA =
            base[(ym2 * w + xm1) * 4 + 3] + base[(ym2 * w + x) * 4 + 3] + base[(ym2 * w + xp1) * 4 + 3] +
            base[(ym1 * w + xm2) * 4 + 3] + base[(ym1 * w + xm1) * 4 + 3] * 2 + base[(ym1 * w + x) * 4 + 3] * 2 + base[(ym1 * w + xp1) * 4 + 3] * 2 + base[(ym1 * w + xp2) * 4 + 3] +
            base[(row + xm2) * 4 + 3] + base[(row + xm1) * 4 + 3] * 2 + base[(row + x) * 4 + 3] * 3 + base[(row + xp1) * 4 + 3] * 2 + base[(row + xp2) * 4 + 3] +
            base[(yp1 * w + xm2) * 4 + 3] + base[(yp1 * w + xm1) * 4 + 3] * 2 + base[(yp1 * w + x) * 4 + 3] * 2 + base[(yp1 * w + xp1) * 4 + 3] * 2 + base[(yp1 * w + xp2) * 4 + 3] +
            base[(yp2 * w + xm1) * 4 + 3] + base[(yp2 * w + x) * 4 + 3] + base[(yp2 * w + xp1) * 4 + 3];
          const a0 = base[idx + 3];
          out[idx] = base[idx]; out[idx + 1] = base[idx + 1]; out[idx + 2] = base[idx + 2];
          out[idx + 3] = Math.max(0, Math.min(255, Math.round(a0 + (sumA / 33 - a0) * c)));
        } else if (mode === 'defringe') {
          const a0 = base[idx + 3];
          if (a0 <= 4 || a0 >= 240) continue;
          let sumR = 0, sumG = 0, sumB = 0, wSum = 0;
          for (let ny = Math.max(0, y - 3); ny <= Math.min(h - 1, y + 3); ny++) {
            for (let nx = Math.max(0, x - 3); nx <= Math.min(w - 1, x + 3); nx++) {
              const nIdx = (ny * w + nx) * 4, na = base[nIdx + 3];
              if (na >= 210) { sumR += base[nIdx] * na; sumG += base[nIdx + 1] * na; sumB += base[nIdx + 2] * na; wSum += na; }
            }
          }
          if (wSum > 0) {
            out[idx] = Math.round(base[idx] + (sumR / wSum - base[idx]) * c);
            out[idx + 1] = Math.round(base[idx + 1] + (sumG / wSum - base[idx + 1]) * c);
            out[idx + 2] = Math.round(base[idx + 2] + (sumB / wSum - base[idx + 2]) * c);
            out[idx + 3] = a0;
          }
        }
      }
    }
  }

  startBrushStroke(plate, e) {
      const s = this.studio;
      const isMaskTarget = s.prefs.brushTarget === 'mask';
      const base = plate.originalImg || plate.img;
      const fullW = base.naturalWidth || base.width, fullH = base.naturalHeight || base.height;
      if (!fullW || !fullH) return;

      const mode = this.resolveBrushModeForEvent(e);
      const featherPct = Math.max(0, Math.min(400, s.prefs.brushSoftness ?? 65));
      const strength = Math.max(0.05, Math.min(1, (s.prefs.brushStrength ?? 100) / 100));
      const isFlow = Boolean(s.prefs.brushFlow);
      const usePressure = s.prefs.penPressure !== false;
      const getPressureScale = (ev) => (usePressure && ev?.pointerType === 'pen')
        ? Math.max(0.15, Math.min(1.0, (ev.pressure || 0.5) * 1.15))
        : 1.0;

      const stageCoreR = Math.max(0.5, (s.prefs.brushSize || 44) / 2) / Math.max(0.1, s.zoom);
      const fullAvgScale = ((fullW / Math.max(1, plate.width)) + (fullH / Math.max(1, plate.height))) / 2;
      const fullCoreR = Math.max(0.5, stageCoreR * fullAvgScale);
      const fullOuterR = fullCoreR * (1 + featherPct / 100);
      const toNormPt = (ev) => {
        const [wx, wy] = s._vpToStage(ev);
        return [(wx - plate.x) / Math.max(1, plate.width), (wy - plate.y) / Math.max(1, plate.height)];
      };

      const proxyScale = Math.min(1, 900 / Math.max(fullW, fullH));
      const pw = Math.max(1, Math.round(fullW * proxyScale)), ph = Math.max(1, Math.round(fullH * proxyScale));
      const pCoreR = Math.max(0.5, fullCoreR * proxyScale), pOuterR = pCoreR * (1 + featherPct / 100);
      const stepFrac = Math.max(1.2, Math.min(pCoreR * 0.45, pOuterR * 0.25));

      let preSnapCanvas, targetProxyCanvas, baseProxyData, origProxyData = null;
      let maskRgb = [255, 45, 130];

      if (isMaskTarget) {
        const gm = this.ensurePlateGarbageMask(plate);
        plate.showMask = true;
        maskRgb = this.parseRgbTuple(gm.color || s.prefs.maskColor);
        preSnapCanvas = document.createElement('canvas');
        preSnapCanvas.width = gm.w; preSnapCanvas.height = gm.h;
        preSnapCanvas.getContext('2d').drawImage(gm.canvas, 0, 0);
        s._pushHistory(mode === 'erase-mask' ? 'Unprotect Mask' : 'Protect Mask', { plateId: plate.id, frozenMaskCanvas: preSnapCanvas });
        if (!plate._liveMaskEl) s._renderAll();
        targetProxyCanvas = document.createElement('canvas');
        targetProxyCanvas.width = pw; targetProxyCanvas.height = ph;
        const tCtx = targetProxyCanvas.getContext('2d', { willReadFrequently: true });
        tCtx.drawImage(preSnapCanvas, 0, 0, pw, ph);
        baseProxyData = tCtx.getImageData(0, 0, pw, ph);
      } else {
        preSnapCanvas = document.createElement('canvas');
        preSnapCanvas.width = fullW; preSnapCanvas.height = fullH;
        preSnapCanvas.getContext('2d').drawImage(plate.img, 0, 0, fullW, fullH);
        if (!plate._brushOrigCanvas) {
          const oc = document.createElement('canvas');
          oc.width = fullW; oc.height = fullH;
          oc.getContext('2d').drawImage(base, 0, 0, fullW, fullH);
          plate._brushOrigCanvas = oc;
        }
        const histLabel = mode === 'restore' ? 'Restore Brush' : (mode === 'smooth' ? 'Smooth Edges' : (mode === 'defringe' ? 'Defringe Halos' : 'Soft Alpha Brush'));
        s._pushHistory(histLabel, { plateId: plate.id, frozenImg: preSnapCanvas });
        targetProxyCanvas = document.createElement('canvas');
        targetProxyCanvas.width = pw; targetProxyCanvas.height = ph;
        const tCtx = targetProxyCanvas.getContext('2d', { willReadFrequently: true });
        tCtx.drawImage(preSnapCanvas, 0, 0, pw, ph);
        baseProxyData = tCtx.getImageData(0, 0, pw, ph);
        if (mode === 'restore') {
          const ocProxy = document.createElement('canvas');
          ocProxy.width = pw; ocProxy.height = ph;
          const ocCtx = ocProxy.getContext('2d', { willReadFrequently: true });
          ocCtx.drawImage(plate._brushOrigCanvas, 0, 0, pw, ph);
          origProxyData = ocCtx.getImageData(0, 0, pw, ph);
        }
      }

      const workProxyImgData = new ImageData(new Uint8ClampedArray(baseProxyData.data), pw, ph);
      const workProxyCtx = targetProxyCanvas.getContext('2d', { willReadFrequently: true });
      const covProxy = new Float32Array(pw * ph);

      let liveEl = isMaskTarget ? plate._liveMaskEl : plate._liveMediaEl;
      if (!(liveEl instanceof HTMLCanvasElement)) {
        liveEl = document.createElement('canvas');
        liveEl.className = isMaskTarget ? 'qms-plate-mask-overlay' : 'qms-plate-media';
        if (plate._liveMediaEl?.parentElement) {
          if (isMaskTarget && plate._liveMaskEl) plate._liveMaskEl.parentElement.replaceChild(liveEl, plate._liveMaskEl);
          else if (!isMaskTarget) plate._liveMediaEl.parentElement.replaceChild(liveEl, plate._liveMediaEl);
        }
        if (isMaskTarget) plate._liveMaskEl = liveEl;
        else plate._liveMediaEl = liveEl;
      }
      liveEl.width = pw; liveEl.height = ph;
      const liveCtx = liveEl.getContext('2d');
      liveCtx.putImageData(workProxyImgData, 0, 0);

      const liveEffect = this._createLiveMaskEffectContext(plate, isMaskTarget, fullW, fullH, pw, ph, workProxyImgData);
      let effectRaf = null;

      const recordedNormPts = [];
      const stampSegment = (u0, v0, u1, v1, pressureScale = 1.0) => {
        const x0 = u0 * pw, y0 = v0 * ph, x1 = u1 * pw, y1 = v1 * ph;
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / stepFrac));
        const dabStr = Math.max(0.05, Math.min(1, strength * pressureScale));
        let minX = pw, minY = ph, maxX = 0, maxY = 0;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const box = this.stampCoverageDab(covProxy, pw, ph, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, pCoreR, pOuterR, dabStr, isFlow);
          if (box) { minX = Math.min(minX, box.x0); minY = Math.min(minY, box.y0); maxX = Math.max(maxX, box.x1); maxY = Math.max(maxY, box.y1); }
        }
        if (maxX > minX && maxY > minY) {
          this.applyBrushRegion(baseProxyData, origProxyData, covProxy, workProxyImgData, pw, ph, minX, minY, maxX, maxY, mode, maskRgb);
          workProxyCtx.putImageData(workProxyImgData, 0, 0, minX, minY, maxX - minX, maxY - minY);
          liveCtx.drawImage(targetProxyCanvas, minX, minY, maxX - minX, maxY - minY, minX, minY, maxX - minX, maxY - minY);
          if (liveEffect && !effectRaf) effectRaf = requestAnimationFrame(() => { effectRaf = null; liveEffect.render(); });
        }
      };

      const startNorm = toNormPt(e);
      const startP = getPressureScale(e);
      if (e.shiftKey && this._lastBrushPlateId === plate.id && this._lastBrushEndNorm) {
        recordedNormPts.push({ pt: this._lastBrushEndNorm, p: startP }, { pt: startNorm, p: startP });
        stampSegment(this._lastBrushEndNorm[0], this._lastBrushEndNorm[1], startNorm[0], startNorm[1], startP);
      } else {
        recordedNormPts.push({ pt: startNorm, p: startP });
        stampSegment(startNorm[0], startNorm[1], startNorm[0], startNorm[1], startP);
      }

      let prevNorm = startNorm;
      this.updateBrushReticle(e);

      s.trackPointerDrag(e, {
        onMove: (ev) => {
          s._lastMouseEvt = ev;
          this.updateBrushReticle(ev);
          const curNorm = toNormPt(ev);
          const pScale = getPressureScale(ev);
          recordedNormPts.push({ pt: curNorm, p: pScale });
          stampSegment(prevNorm[0], prevNorm[1], curNorm[0], curNorm[1], pScale);
          prevNorm = curNorm;
        },
        onUp: () => {
          if (effectRaf) { cancelAnimationFrame(effectRaf); effectRaf = null; }
          this._lastBrushPlateId = plate.id;
          this._lastBrushEndNorm = prevNorm;

          let finalCanvas;
          if (proxyScale >= 0.999) {
            finalCanvas = targetProxyCanvas;
          } else {
            finalCanvas = document.createElement('canvas');
            finalCanvas.width = fullW; finalCanvas.height = fullH;
            const fCtx = finalCanvas.getContext('2d', { willReadFrequently: true });
            fCtx.drawImage(preSnapCanvas, 0, 0, fullW, fullH);
            const fBase = fCtx.getImageData(0, 0, fullW, fullH);
            const fOrig = (mode === 'restore' && plate._brushOrigCanvas)
              ? plate._brushOrigCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, fullW, fullH) : null;
            const fOut = new ImageData(new Uint8ClampedArray(fBase.data), fullW, fullH);
            const fCov = new Float32Array(fullW * fullH);
            const fStep = Math.max(1.5, Math.min(fullCoreR * 0.45, fullOuterR * 0.25));
            let bMinX = fullW, bMinY = fullH, bMaxX = 0, bMaxY = 0;

            for (let st = 0; st < recordedNormPts.length; st++) {
              const prevRec = st === 0 ? recordedNormPts[0] : recordedNormPts[st - 1];
              const curRec = recordedNormPts[st];
              const [u0, v0] = prevRec.pt, [u1, v1] = curRec.pt;
              const dabStr = Math.max(0.05, Math.min(1, strength * curRec.p));
              const x0 = u0 * fullW, y0 = v0 * fullH, x1 = u1 * fullW, y1 = v1 * fullH;
              const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / fStep));
              for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const box = this.stampCoverageDab(fCov, fullW, fullH, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, fullCoreR, fullOuterR, dabStr, isFlow);
                if (box) { bMinX = Math.min(bMinX, box.x0); bMinY = Math.min(bMinY, box.y0); bMaxX = Math.max(bMaxX, box.x1); bMaxY = Math.max(bMaxY, box.y1); }
              }
            }
            if (bMaxX > bMinX && bMaxY > bMinY) {
              this.applyBrushRegion(fBase, fOrig, fCov, fOut, fullW, fullH, bMinX, bMinY, bMaxX, bMaxY, mode, maskRgb);
              fCtx.putImageData(fOut, 0, 0);
            }
          }

          if (isMaskTarget) {
            plate.garbageMask.canvas = finalCanvas;
            this.reapplyActiveMaskEffect(plate);
          } else {
            plate.img = finalCanvas;
            plate.hasAlpha = true;
            plate._lastHueOutputCanvas = null;
            plate._alphaCache = null;
            s._renderAll();
          }
          s.sessionStore?.scheduleSave();
        },
        onCancel: () => {
          if (effectRaf) { cancelAnimationFrame(effectRaf); effectRaf = null; }
          s.undo();
          if (s.redoHistory.length) {
            s.redoHistory.pop();
            s._syncHistoryButtons();
          }
        }
      });
    }

  _createLiveMaskEffectContext(plate, isMaskTarget, fullW, fullH, pw, ph, workProxyImgData) {
      const kind = (isMaskTarget && plate._hueBaseData && plate._lastHueOutputCanvas && plate.img === plate._lastHueOutputCanvas)
        ? (plate.recolorInfo ? 'recolor' : (plate.removeInfo?.mode === 'rgb' && plate.removeInfo.seedRgb ? 'removeRgb' : (plate.hueInfo ? 'hue' : null)))
        : null;
      if (!kind) return null;

      const bw = plate._hueBaseW || fullW, bh = plate._hueBaseH || fullH;
      const eScale = Math.min(1, 440 / Math.max(bw, bh));
      const ew = Math.max(1, Math.round(bw * eScale)), eh = Math.max(1, Math.round(bh * eScale)), eTotal = ew * eh;
      const eSrc = new Uint8ClampedArray(eTotal * 4), maskMap = new Int32Array(eTotal), bData = plate._hueBaseData;

      for (let ey = 0; ey < eh; ey++) {
        const by = Math.min(bh - 1, Math.floor((ey / eh) * bh)), py = Math.min(ph - 1, Math.floor((ey / eh) * ph));
        for (let ex = 0; ex < ew; ex++) {
          const bx = Math.min(bw - 1, Math.floor((ex / ew) * bw)), px = Math.min(pw - 1, Math.floor((ex / ew) * pw));
          const ei = ey * ew + ex, bi = (by * bw + bx) * 4, e4 = ei * 4;
          eSrc[e4] = bData[bi]; eSrc[e4 + 1] = bData[bi + 1]; eSrc[e4 + 2] = bData[bi + 2]; eSrc[e4 + 3] = bData[bi + 3];
          maskMap[ei] = (py * pw + px) * 4 + 3;
        }
      }

      let reached = null;
      if (kind === 'removeRgb' && plate.removeInfo.connectedOnly !== false) {
        reached = new Uint8Array(eTotal);
        const q = new Int32Array(eTotal);
        let head = 0, tail = 0;
        const [sr, sg, sb] = plate.removeInfo.seedRgb;
        const maxReachSq = Math.pow(Math.max((plate.removeInfo.tol ?? 36) * 0.45 + 4, (plate.removeInfo.tol ?? 36) + (plate.removeInfo.feather ?? 22)), 2);
        const trySeed = (sx, sy) => {
          if (sx < 0 || sx >= ew || sy < 0 || sy >= eh) return;
          const p = sy * ew + sx;
          if (reached[p]) return;
          const i4 = p * 4;
          if (eSrc[i4 + 3] < 10 || ((eSrc[i4] - sr) ** 2 + (eSrc[i4 + 1] - sg) ** 2 + (eSrc[i4 + 2] - sb) ** 2) <= maxReachSq) {
            reached[p] = 1; q[tail++] = p;
          }
        };
        if (plate.removeInfo.seedPt) trySeed(Math.floor((plate.removeInfo.seedPt[0] / bw) * ew), Math.floor((plate.removeInfo.seedPt[1] / bh) * eh));
        else [[1, 1], [ew - 2, 1], [1, eh - 2], [ew - 2, eh - 2]].forEach(([cx, cy]) => trySeed(cx, cy));
        while (head < tail) {
          const cur = q[head++], cx = cur % ew, cy = (cur - cx) / ew;
          if (cx > 0) trySeed(cx - 1, cy);
          if (cx + 1 < ew) trySeed(cx + 1, cy);
          if (cy > 0) trySeed(cx, cy - 1);
          if (cy + 1 < eh) trySeed(cx, cy + 1);
        }
      }

      let mediaEl = plate._liveMediaEl;
      if (!(mediaEl instanceof HTMLCanvasElement)) {
        mediaEl = document.createElement('canvas');
        mediaEl.className = 'qms-plate-media';
        if (plate._liveMediaEl?.parentElement) plate._liveMediaEl.parentElement.replaceChild(mediaEl, plate._liveMediaEl);
        plate._liveMediaEl = mediaEl;
      }
      mediaEl.width = ew; mediaEl.height = eh;
      const outCtx = mediaEl.getContext('2d'), outImg = outCtx.createImageData(ew, eh);
      const invertMask = Boolean(plate.garbageMask?.invert);

      return {
        render: () => {
          const out = outImg.data, mData = workProxyImgData.data;
          if (kind === 'recolor') {
            const { fromHue, targetColor, tol } = plate.recolorInfo;
            const tRgb = this.parseRgbTuple(targetColor || 'rgb(0, 200, 255)');
            const [tH, tS, tV, tDelta] = this.rgbToHsvTuple(tRgb[0], tRgb[1], tRgb[2]);
            const softEdge = Math.max(6, (tol || 42) * 0.34), hardLimit = (tol || 42) - softEdge;
            for (let i = 0; i < eTotal; i++) {
              const idx = i * 4, r = eSrc[idx], g = eSrc[idx + 1], b = eSrc[idx + 2], a0 = eSrc[idx + 3];
              if (a0 < 4) { out[idx + 3] = 0; continue; }
              let mA = mData[maskMap[i]] / 255;
              if (invertMask) mA = 1 - mA;
              const allow = 1 - mA;
              const [pxHue, pxSat, pxVal, delta] = this.rgbToHsvTuple(r, g, b);
              let dH = Math.abs(pxHue - fromHue); if (dH > 180) dH = 360 - dH;
              if (allow <= 0.004 || delta < 4 || dH >= (tol || 42)) { out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue; }
              const rawW = dH <= hardLimit ? 1.0 : Math.max(0, ((tol || 42) - dH) / softEdge);
              const wt = rawW * rawW * (3 - 2 * rawW) * allow;
              const [nr, ng, nb] = tDelta < 14
                ? this.hsvToRgbTuple(pxHue, pxSat * 0.08, Math.max(0, Math.min(1, ((0.299 * r + 0.587 * g + 0.114 * b) / 255) * (0.35 + 1.15 * tV))))
                : this.hsvToRgbTuple(tH, Math.max(0, Math.min(1, pxSat * (0.28 + 0.72 * tS))), Math.max(0, Math.min(1, pxVal * (0.78 + 0.28 * tV))));
              out[idx] = Math.round(r + (nr - r) * wt); out[idx + 1] = Math.round(g + (ng - g) * wt); out[idx + 2] = Math.round(b + (nb - b) * wt); out[idx + 3] = a0;
            }
          } else if (kind === 'removeRgb') {
            const [sr, sg, sb] = plate.removeInfo.seedRgb;
            const tol = plate.removeInfo.tol ?? 36, feather = plate.removeInfo.feather ?? 22;
            const hardTol = Math.max(2, tol * 0.45), maxReach = Math.max(hardTol + 4, tol + feather), span = Math.max(1, maxReach - hardTol);
            for (let i = 0; i < eTotal; i++) {
              const idx = i * 4, r = eSrc[idx], g = eSrc[idx + 1], b = eSrc[idx + 2], a0 = eSrc[idx + 3];
              if (a0 < 4) { out[idx + 3] = 0; continue; }
              let mA = mData[maskMap[i]] / 255; if (invertMask) mA = 1 - mA;
              const allow = 1 - mA, dist = Math.hypot(r - sr, g - sg, b - sb);
              if (allow <= 0.004 || (reached && !reached[i]) || dist >= maxReach) { out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue; }
              let srRatio = dist <= hardTol ? 1.0 : (1 - (dist - hardTol) / span);
              srRatio = srRatio * srRatio * (3 - 2 * srRatio) * allow;
              const keepA = Math.max(0, Math.min(1, 1 - srRatio)), finalA = Math.round((a0 / 255) * keepA * 255);
              if (finalA <= 6 || keepA <= 0.02) out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0;
              else {
                const oma = 1 - keepA, denom = Math.max(0.12, keepA);
                out[idx] = Math.max(0, Math.min(255, Math.round((r - oma * sr) / denom)));
                out[idx + 1] = Math.max(0, Math.min(255, Math.round((g - oma * sg) / denom)));
                out[idx + 2] = Math.max(0, Math.min(255, Math.round((b - oma * sb) / denom)));
                out[idx + 3] = finalA;
              }
            }
          } else if (kind === 'hue' && plate.hueInfo) {
            const hueDeg = plate.hueInfo.hue, tolDeg = plate.hueInfo.tolerance ?? 42;
            const softEdge = Math.max(4, tolDeg * 0.28), hardLimit = tolDeg - softEdge;
            for (let i = 0; i < eTotal; i++) {
              const idx = i * 4, r = eSrc[idx], g = eSrc[idx + 1], b = eSrc[idx + 2], a0 = eSrc[idx + 3];
              if (a0 < 4) { out[idx + 3] = 0; continue; }
              let mA = mData[maskMap[i]] / 255; if (invertMask) mA = 1 - mA;
              const allow = 1 - mA, [pxHue, , , delta] = this.rgbToHsvTuple(r, g, b);
              let dH = Math.abs(pxHue - hueDeg); if (dH > 180) dH = 360 - dH;
              if (allow <= 0.004 || delta < 2 || dH >= tolDeg) { out[idx] = r; out[idx + 1] = g; out[idx + 2] = b; out[idx + 3] = a0; continue; }
              const wt = (dH <= hardLimit ? 1.0 : Math.max(0, (tolDeg - dH) / softEdge)) * allow;
              const stripAlpha = Math.max(0, Math.min(1, 1 - wt * (delta / 255))), finalA = Math.round((a0 / 255) * stripAlpha * 255);
              if (stripAlpha <= 0.004 || finalA === 0) out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0;
              else {
                const mn = Math.min(r, g, b);
                out[idx] = Math.max(0, Math.min(255, Math.round((r - wt * (r - mn)) / stripAlpha)));
                out[idx + 1] = Math.max(0, Math.min(255, Math.round((g - wt * (g - mn)) / stripAlpha)));
                out[idx + 2] = Math.max(0, Math.min(255, Math.round((b - wt * (b - mn)) / stripAlpha)));
                out[idx + 3] = finalA;
              }
            }
          }
          outCtx.putImageData(outImg, 0, 0);
        }
      };
    }
  updateBrushReticle(e) {
    const s = this.studio;
    if (!s._brushPlateId || !s.viewport || !e) { this.hideBrushReticle(); return; }
    const vpRect = s.viewport.getBoundingClientRect();
    const mx = e.clientX - vpRect.left, my = e.clientY - vpRect.top;
    if (mx < 0 || my < 0 || mx > vpRect.width || my > vpRect.height) { this.hideBrushReticle(); return; }

    if (!this._brushReticleEl) {
      this._brushReticleEl = makeElement('div', { className: 'qms-brush-reticle' }, [makeElement('div', { className: 'qms-brush-reticle-inner' })]);
      s.viewport.appendChild(this._brushReticleEl);
    }
    const mode = this.resolveBrushModeForEvent(e);
    const ringCol = {
      erase: '#00f2fe', restore: '#00e676', smooth: '#c084fc', defringe: '#ffd700',
      'paint-mask': s.prefs.maskColor || '#f472b6', 'erase-mask': '#ffd700'
    }[mode] || '#00f2fe';

    const coreDiam = Math.max(4, s.prefs.brushSize || 44);
    const featherPct = Math.max(0, Math.min(400, s.prefs.brushSoftness ?? 65));
    const outerDiam = Math.max(coreDiam, coreDiam * (1 + featherPct / 100));

    this._brushReticleEl.style.display = 'flex';
    this._brushReticleEl.style.width = `${outerDiam}px`;
    this._brushReticleEl.style.height = `${outerDiam}px`;
    this._brushReticleEl.style.left = `${mx}px`;
    this._brushReticleEl.style.top = `${my}px`;
    this._brushReticleEl.style.borderColor = ringCol;
    this._brushReticleEl.style.borderStyle = featherPct > 4 ? 'dashed' : 'solid';
    const inner = this._brushReticleEl.firstElementChild;
    if (inner) {
      inner.style.width = `${coreDiam}px`;
      inner.style.height = `${coreDiam}px`;
      inner.style.borderStyle = 'solid';
      inner.style.borderColor = ringCol;
      inner.style.opacity = '0.9';
    }
  }

  hideBrushReticle() {
    if (this._brushReticleEl) this._brushReticleEl.style.display = 'none';
  }

  renderPickGuidanceHud() {
    const s = this.studio;
    if (!s.pickHudHost) return;
    s.pickHudHost.innerHTML = '';
    if (!s._pickMode || !s._pickPlateId) return;
    const plate = s.plates.find(p => p.id === s._pickPlateId);
    if (!plate) return;

    const isMask = s._pickMode === 'mask';
    const msg = isMask
      ? '🎭 Click the background color on the opaque mask (drawn color stays protected)'
      : (s._pickMode === 'recolor' ? '🎨 Click a colored region on the photo to recolor' : '🪄 Click the background color to remove (or ⚡ Auto Corners below)');

    const pill = makeElement('div', {
      className: `qms-pick-hud ${isMask ? 'is-mask' : 'is-hue'}`,
      onmousedown: (e) => e.stopPropagation()
    }, [
      makeElement('span', { className: 'qms-pick-pulse-dot' }),
      makeElement('span', { className: 'qms-pick-msg' }, msg),
      makeElement('button', { className: 'qms-btn', style: { padding: '2px 8px', fontSize: '10.5px' }, onclick: () => s._closePopover() }, 'Cancel [Esc]')
    ]);
    s.pickHudHost.appendChild(pill);
    this._pickHudPill = pill;

    const vpW = s.viewport.clientWidth || 800, vpH = s.viewport.clientHeight || 500;
    const pw = pill.offsetWidth || 380, ph = pill.offsetHeight || 36;
    const left = Math.max(12, Math.min(vpW - pw - 12, (plate.x + plate.width / 2) * s.zoom + s.panX - pw / 2));
    let top = Math.max(54, plate.y * s.zoom + s.panY + 14);
    if (top > vpH - ph - 16) top = Math.max(12, vpH - ph - 16);
    pill.style.left = `${Math.round(left)}px`;
    pill.style.top = `${Math.round(top)}px`;
  }

  pulsePickHudWarning(text) {
    if (this._pickHudPill) {
      const msgEl = this._pickHudPill.querySelector('.qms-pick-msg');
      if (msgEl) msgEl.textContent = `⚠️ ${text}`;
      this._pickHudPill.classList.remove('warn-shake');
      void this._pickHudPill.offsetWidth;
      this._pickHudPill.classList.add('warn-shake');
    } else {
      this.studio.showToast(text);
    }
  }

  updateColorLoupe(e) {
    const s = this.studio;
    if (!s._pickMode || !s._pickPlateId || !s.viewport) { this.hideColorLoupe(); return; }
    const plate = s.plates.find(p => p.id === s._pickPlateId);
    if (!plate) { this.hideColorLoupe(); return; }
    const isMask = s._pickMode === 'mask';
    if (!isMask) this.ensurePlatePixelBase(plate);
    const srcData = isMask ? plate._maskData : plate._hueBaseData;
    const srcW = isMask ? plate._maskW : plate._hueBaseW;
    const srcH = isMask ? plate._maskH : plate._hueBaseH;
    if (!srcData || !srcW || !srcH) { this.hideColorLoupe(); return; }

    const vpRect = s.viewport.getBoundingClientRect();
    const mx = e.clientX - vpRect.left, my = e.clientY - vpRect.top;
    const [wx, wy] = s._vpToStage(e);
    const px = Math.floor(((wx - plate.x) / plate.width) * srcW), py = Math.floor(((wy - plate.y) / plate.height) * srcH);
    if (px < 0 || px >= srcW || py < 0 || py >= srcH) { this.hideColorLoupe(); return; }

    const idx = (py * srcW + px) * 4;
    const r = srcData[idx], g = srcData[idx + 1], b = srcData[idx + 2], a = srcData[idx + 3];
    if (!this._colorLoupeEl) {
      this._colorLoupeEl = makeElement('div', { className: 'qms-color-loupe' }, [
        makeElement('div', { className: 'qms-loupe-swatch' }),
        makeElement('span', { className: 'qms-loupe-label' })
      ]);
      s.viewport.appendChild(this._colorLoupeEl);
    }
    const swatchEl = this._colorLoupeEl.firstElementChild, labelEl = this._colorLoupeEl.lastElementChild;
    if (!isMask && a < 12) {
      swatchEl.style.background = 'conic-gradient(#475569 90deg, #0f172a 90deg 180deg, #475569 180deg 270deg, #0f172a 270deg)';
      swatchEl.style.backgroundSize = '10px 10px';
      labelEl.textContent = 'Transparent';
    } else {
      swatchEl.style.background = `rgb(${r}, ${g}, ${b})`;
      swatchEl.style.backgroundSize = '';
      const [h, , , delta] = this.rgbToHsvTuple(r, g, b);
      labelEl.textContent = s._pickMode === 'recolor'
        ? (delta < 12 ? 'Neutral Gray' : `Hue ${Math.round(h)}°`)
        : (s._pickMode === 'remove' ? (delta < 26 ? `BG ${r},${g},${b}` : `Hue ${Math.round(h)}°`) : `${r}, ${g}, ${b}`);
    }
    this._colorLoupeEl.style.display = 'inline-flex';
    this._colorLoupeEl.style.left = `${Math.round(Math.min(vpRect.width - 125, mx + 18))}px`;
    this._colorLoupeEl.style.top = `${Math.round(Math.max(10, my - 38))}px`;
  }

  hideColorLoupe() {
    if (this._colorLoupeEl) this._colorLoupeEl.style.display = 'none';
  }

  async handlePairMaskButtonClick(plate, anchorBtn) {
    const s = this.studio;
    if (s._activePopover?.classList.contains('qms-pair-popover')) { s._closePopover(); return; }
    let clipboardImg = null;
    try {
      const items = await navigator.clipboard?.read?.();
      for (const item of (items || [])) {
        const imgType = item.types.find(t => t.startsWith('image/'));
        if (imgType) { clipboardImg = await s._blobToImage(await item.getType(imgType)); break; }
      }
    } catch (err) {}
    const otherPlates = s.plates.filter(p => p.id !== plate.id);
    s._closePopover();

    const pop = makeElement('div', { className: 'qms-popover qms-pair-popover', onmousedown: (e) => e.stopPropagation() });
    pop.appendChild(makeElement('div', { className: 'qms-pop-title' }, 'Background Removal & Masking'));
    if (clipboardImg) {
      const cw = clipboardImg.naturalWidth || clipboardImg.width, ch = clipboardImg.naturalHeight || clipboardImg.height;
      pop.appendChild(makeElement('button', {
        className: 'qms-pop-option',
        onclick: () => { s._closePopover(); this.handleSuppliedPairImage(plate, clipboardImg, anchorBtn); }
      }, [
        makeElement('img', { src: clipboardImg.src, className: 'qms-pop-thumb' }),
        makeElement('div', { className: 'qms-pop-meta' }, [makeElement('strong', { style: { color: '#00e676' } }, '📋 Use Clipboard Image'), makeElement('span', {}, `${cw}×${ch}px`)])
      ]));
    }
    otherPlates.forEach((other, idx) => {
      const srcImg = other.originalImg || other.img;
      const thumbSrc = (srcImg instanceof HTMLCanvasElement) ? srcImg.toDataURL() : srcImg.src;
      const ow = srcImg.naturalWidth || srcImg.width, oh = srcImg.naturalHeight || srcImg.height;
      pop.appendChild(makeElement('button', {
        className: 'qms-pop-option',
        onclick: () => { s._closePopover(); this.handleSuppliedPairImage(plate, srcImg, anchorBtn); }
      }, [
        makeElement('img', { src: thumbSrc, className: 'qms-pop-thumb' }),
        makeElement('div', { className: 'qms-pop-meta' }, [makeElement('strong', { style: { color: '#00f2fe' } }, `🖼️ Use Canvas Image #${idx + 1}`), makeElement('span', {}, `${ow}×${oh}px`)])
      ]));
    });
    pop.appendChild(makeElement('button', {
      className: 'qms-pop-disk-btn',
      onclick: () => { s._closePopover(); s._pendingSecondBgPlate = plate; s._pendingPairAnchorBtn = anchorBtn; s.secondBgFileInput.click(); }
    }, '📁 Choose 2nd BG / Mask from Disk...'));
    pop.appendChild(makeElement('button', {
      className: 'qms-pop-disk-btn', style: { color: '#c084fc', borderColor: 'rgba(192, 132, 252, 0.45)' },
      onclick: () => { s._closePopover(); this.openMattingStudio(plate); }
    }, '✨ Soft-Edge AI / Closed-Form Matte...'));
    s._positionAndBindPopover(pop, anchorBtn || '.qms-drop-target-btn', '');
  }

  handleSuppliedPairImage(targetPlate, suppliedImg, anchorEl = null) {
    const s = this.studio;
    if (!targetPlate || !suppliedImg) return;
    const base = targetPlate.originalImg || targetPlate.img;
    const bw = base.naturalWidth || base.width, bh = base.naturalHeight || base.height;
    const dw = suppliedImg.naturalWidth || suppliedImg.width, dh = suppliedImg.naturalHeight || suppliedImg.height;
    if (Math.abs(dw - bw) > 2 || Math.abs(dh - bh) > 2) {
      s.showToast(`⚠️ Dimensions must match (${bw}×${bh} vs ${dw}×${dh}) to pair or mask`); return;
    }
    const vpRect = s.viewport.getBoundingClientRect();
    let vpX = (targetPlate.x + targetPlate.width / 2) * s.zoom + s.panX;
    let vpY = (targetPlate.y + targetPlate.height / 2) * s.zoom + s.panY;
    if (anchorEl) { const r = anchorEl.getBoundingClientRect(); vpX = r.left - vpRect.left + r.width / 2; vpY = r.bottom - vpRect.top + 90; }
    this.showDropOnPlateChoice(targetPlate, suppliedImg, vpX, vpY, false);
  }

  showDropOnPlateChoice(targetPlate, droppedImg, vpX, vpY, showAddSeparate = true) {
      const s = this.studio;
      s._closePopover();
      const dw = droppedImg.naturalWidth || droppedImg.width, dh = droppedImg.naturalHeight || droppedImg.height;
      const base = targetPlate.originalImg || targetPlate.img;
      const baseSrc = (base instanceof HTMLCanvasElement) ? base.toDataURL() : base.src;
      const dropSrc = (droppedImg instanceof HTMLCanvasElement) ? droppedImg.toDataURL() : droppedImg.src;

      const card = makeElement('div', { className: 'qms-popover qms-drop-choice-card', onmousedown: (e) => e.stopPropagation() }, [
        makeElement('div', { className: 'qms-pop-title' }, `Same Size Image (${dw}×${dh})`),
        makeElement('div', { className: 'qms-drop-pair-preview' }, [
          makeElement('img', { src: baseSrc, className: 'qms-pop-thumb' }),
          makeElement('span', { style: { color: '#00f2fe', fontWeight: '800', fontSize: '13px' } }, '+'),
          makeElement('img', { src: dropSrc, className: 'qms-pop-thumb' })
        ]),
        makeElement('button', { className: 'qms-btn primary', style: { justifyContent: 'center', width: '100%', padding: '7px 10px' }, onclick: () => { s._closePopover(); s.selectPlate(targetPlate); this.applyDualKnockout(targetPlate, droppedImg); } }, '🪄 Strip Background (2-BG Diff)'),
        makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', width: '100%', padding: '7px 10px', color: '#f472b6', borderColor: 'rgba(244, 114, 182, 0.5)' }, onclick: () => { s._closePopover(); s.selectPlate(targetPlate); this.startGarbageMaskFlow(targetPlate, droppedImg); } }, '🎭 Attach as Garbage Mask'),
        showAddSeparate ? makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', width: '100%', padding: '6px 10px' }, onclick: () => { s._closePopover(); s.addImagePlate(droppedImg); } }, '🖼️ Add as Separate Image') : null,
        makeElement('button', { className: 'qms-btn', style: { justifyContent: 'center', width: '100%', padding: '4px 8px', fontSize: '10.5px', color: '#94a3b8' }, onclick: () => s._closePopover() }, 'Cancel')
      ].filter(Boolean));

      s.viewport.appendChild(card);
      s._activePopover = card;
      const vpW = s.viewport.clientWidth || 800, vpH = s.viewport.clientHeight || 500;
      const cw = card.offsetWidth || 280, ch = card.offsetHeight || 235;
      card.style.left = `${Math.round(Math.max(12, Math.min(vpW - cw - 12, vpX - cw / 2)))}px`;
      card.style.top = `${Math.round(Math.max(12, Math.min(vpH - ch - 12, vpY - ch / 2)))}px`;
      s._onPopOutside = (ev) => { if (s._activePopover && !s._activePopover.contains(ev.target)) s._closePopover(); };
      setTimeout(() => window.addEventListener('pointerdown', s._onPopOutside), 20);
    }
  startGarbageMaskFlow(plate, maskImg) {
    const s = this.studio;
    if (!plate || !maskImg) return;
    const base = plate.originalImg || plate.img;
    const w = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
    if (!w || !h) return;

    const tempC = document.createElement('canvas');
    tempC.width = w; tempC.height = h;
    const mCtx = tempC.getContext('2d', { willReadFrequently: true });
    mCtx.drawImage(maskImg, 0, 0, w, h);
    const maskData = mCtx.getImageData(0, 0, w, h).data;

    let minAlpha = 255, maxAlpha = 0, maxChroma = 0, minLuma = 255, maxLuma = 0;
    const total = w * h, step = Math.max(1, Math.floor(total / 8000));
    for (let i = 0; i < total; i += step) {
      const idx = i * 4, r = maskData[idx], g = maskData[idx + 1], b = maskData[idx + 2], a = maskData[idx + 3];
      if (a < minAlpha) minAlpha = a; if (a > maxAlpha) maxAlpha = a;
      maxChroma = Math.max(maxChroma, Math.max(r, g, b) - Math.min(r, g, b));
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luma < minLuma) minLuma = luma; if (luma > maxLuma) maxLuma = luma;
    }

    const maskColor = s.prefs.maskColor || 'rgb(255, 45, 130)';
    const hasNativeAlpha = (minAlpha < 245 && maxAlpha > 15);
    const isGrayscaleOpaque = (!hasNativeAlpha && maxChroma < 22 && (maxLuma - minLuma) > 20);

    if (hasNativeAlpha || isGrayscaleOpaque) {
      s._pushHistory('Attach Garbage Mask');
      const alphaBytes = new Uint8ClampedArray(total);
      for (let i = 0; i < total; i++) {
        const idx = i * 4;
        alphaBytes[i] = hasNativeAlpha ? maskData[idx + 3] : Math.round(0.299 * maskData[idx] + 0.587 * maskData[idx + 1] + 0.114 * maskData[idx + 2]);
      }
      plate.garbageMask = {
        canvas: this.createMaskCanvasFromAlpha(w, h, alphaBytes, maskColor),
        w, h, invert: Boolean(s.prefs.maskInvert), color: maskColor, sourceType: hasNativeAlpha ? 'alpha' : 'grayscale'
      };
      plate.showMask = true;
      this.reapplyActiveMaskEffect(plate);
      s.showToast(`🎭 ${hasNativeAlpha ? 'Garbage mask' : 'Grayscale mask'} attached`);
      return;
    }

    plate._maskImg = maskImg; plate._maskPreviewCanvas = tempC; plate._maskData = maskData; plate._maskW = w; plate._maskH = h;
    s._maskOverlayPlateId = plate.id; s._pickMode = 'mask'; s._pickPlateId = plate.id;
    s._renderAll();
  }

  handleMaskPickClick(plate, e) {
    const s = this.studio;
    if (!plate || !plate._maskData || !s.viewport) return;
    const [wx, wy] = s._vpToStage(e);
    const px = Math.floor(((wx - plate.x) / plate.width) * plate._maskW);
    const py = Math.floor(((wy - plate.y) / plate.height) * plate._maskH);
    if (px < 0 || px >= plate._maskW || py < 0 || py >= plate._maskH) return;

    const idx = (py * plate._maskW + px) * 4;
    const key = [plate._maskData[idx], plate._maskData[idx + 1], plate._maskData[idx + 2]];
    const w = plate._maskW, h = plate._maskH, total = w * h;
    const tol = Math.max(4, s.prefs.maskTolerance ?? 42), feather = Math.max(1, s.prefs.maskFeather ?? 18);
    const alphaBytes = new Uint8ClampedArray(total);
    for (let i = 0; i < total; i++) {
      const mIdx = i * 4;
      const dist = Math.hypot(plate._maskData[mIdx] - key[0], plate._maskData[mIdx + 1] - key[1], plate._maskData[mIdx + 2] - key[2]);
      alphaBytes[i] = dist <= tol ? 0 : (dist >= tol + feather ? 255 : Math.round(((dist - tol) / feather) * 255));
    }

    const maskColor = s.prefs.maskColor || 'rgb(255, 45, 130)';
    s._pickMode = null; s._pickPlateId = null; s._maskOverlayPlateId = null;
    plate._maskPreviewCanvas = null; plate._maskData = null; this.hideColorLoupe();
    s._pushHistory('Attach Garbage Mask');
    plate.garbageMask = {
      canvas: this.createMaskCanvasFromAlpha(w, h, alphaBytes, maskColor),
      w, h, invert: Boolean(s.prefs.maskInvert), color: maskColor, sourceType: 'color-derived'
    };
    plate.showMask = true;
    this.reapplyActiveMaskEffect(plate);
    s.showToast('🎭 Garbage Mask ready — drawn area protected');
  }

  openGarbageMaskPopover(plate, anchorBtn) {
    const s = this.studio;
    const gm = plate?.garbageMask;
    if (!gm) return;
    if (s._activePopover?.classList.contains('qms-mask-popover')) { s._closePopover(); return; }
    s._closePopover();

    const pop = makeElement('div', { className: 'qms-popover qms-mask-popover', onmousedown: (e) => e.stopPropagation() });
    const showCb = makeElement('input', { type: 'checkbox', checked: !!plate.showMask, style: { accentColor: '#f472b6', cursor: 'pointer' }, onchange: (e) => { plate.showMask = e.target.checked; s._renderAll(); } });
    const invertCb = makeElement('input', {
      type: 'checkbox', checked: !!gm.invert, style: { accentColor: '#f472b6', cursor: 'pointer' },
      onchange: (e) => { s._pushHistory('Invert Garbage Mask'); gm.invert = e.target.checked; s.prefs.maskInvert = gm.invert; s._saveStudioPrefs(); this.reapplyActiveMaskEffect(plate); }
    });
    const maskColorDot = makeElement('span', { className: 'qms-plate-bg-chip', style: { background: gm.color || s.prefs.maskColor || 'rgb(255, 45, 130)' } });
    const maskColorBtn = makeElement('button', {
      className: 'qms-hdr-btn qms-plate-bg-btn',
      onclick: (e) => {
        e.stopPropagation();
        if (typeof ColorPicker === 'undefined') return;
        if (!s._colorPicker) s._colorPicker = new ColorPicker();
        s._colorPicker.openSmartPicker(maskColorBtn, gm.color || 'rgb(255, 45, 130)', (newCol) => {
          s.prefs.maskColor = newCol; s._saveStudioPrefs(); maskColorDot.style.background = newCol;
          this.recolorMaskCanvas(plate, newCol); plate.showMask = true; showCb.checked = true; s._renderAll();
        });
      }
    }, [maskColorDot, makeElement('span', {}, 'Mask Color')]);

    pop.append(
      makeElement('div', { className: 'qms-hue-hdr-row' }, [
        makeElement('span', { className: 'qms-pop-title', style: { color: '#f472b6' } }, '🎭 Garbage Mask'),
        makeElement('button', { className: 'qms-btn primary', style: { padding: '3px 10px', fontSize: '10.5px' }, onclick: () => s._closePopover() }, '✓ Done')
      ]),
      makeElement('div', { style: { fontSize: '11px', color: '#94a3b8', lineHeight: '1.4' } }, 'Drawn areas on the mask are protected from 🎨 Recolor & 🪄 Remove.'),
      makeElement('div', { className: 'qms-alpha-pair' }, [makeElement('label', { className: 'qms-alpha-chk' }, [showCb, makeElement('span', {}, '👁️ Show Mask')]), maskColorBtn]),
      makeElement('label', { className: 'qms-alpha-chk' }, [invertCb, makeElement('span', {}, '⇄ Invert Mask')]),
      makeElement('div', { className: 'qms-alpha-divider', style: { gap: '6px' } }, [
        makeElement('button', { className: 'qms-btn', style: { padding: '4px 9px', fontSize: '10.5px', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.45)' }, onclick: () => { s.prefs.brushTarget = 'mask'; s._saveStudioPrefs(); s._closePopover(); this.handleSoftBrushButtonClick(plate); } }, '🖌️ Paint on Mask'),
        makeElement('button', { className: 'qms-btn', style: { padding: '4px 8px', fontSize: '10.5px', color: '#ff7b72', marginLeft: 'auto' }, onclick: () => { s._pushHistory('Remove Garbage Mask'); plate.garbageMask = null; plate.showMask = false; s._closePopover(); this.reapplyActiveMaskEffect(plate); s.showToast('🗑️ Garbage mask removed'); } }, '🗑️ Remove')
      ])
    );
    s._positionAndBindPopover(pop, anchorBtn || '.qms-mask-active-btn', '.smart-picker-surface');
  }

  renderBrushStrip(bar, plate) {
    const s = this.studio, p = s.prefs;
    bar.appendChild(s._elSeg([['image', '🖼️ Image', 'Brush image transparency or smooth edges'], ['mask', '🎭 Protect', 'Paint or unprotect areas from Remove / Recolor']], p.brushTarget === 'mask' ? 'mask' : 'image', (id) => {
      p.brushTarget = id;
      if (id === 'mask') { this.ensurePlateGarbageMask(plate); plate.showMask = true; }
      s._saveStudioPrefs(); s._renderAll();
    }));

    if (p.brushTarget === 'mask') {
      bar.appendChild(s._elSeg([['paint', '🖌️ Protect'], ['erase', '🧹 Unprotect']], p.maskBrushAction === 'erase' ? 'erase' : 'paint', (id) => {
        p.maskBrushAction = id; s._saveStudioPrefs(); s._renderContextualDrawBar();
      }));
      bar.appendChild(makeElement('button', { className: `qms-btn ${plate.showMask ? 'active' : ''}`, style: { padding: '3px 8px', fontSize: '10.5px', color: '#f472b6' }, onclick: () => { plate.showMask = !plate.showMask; s._renderAll(); } }, plate.showMask ? '👁️ Mask' : '🙈 Mask'));
    } else {
      bar.appendChild(s._elSeg([['erase', '🧹 Erase/Restore', 'Erase alpha (hold Ctrl/Cmd to Restore)'], ['smooth', '🫧 Smooth', 'Blur alpha edges only (or hold Alt)'], ['defringe', '✨ Defringe', 'Pull interior color into translucent rim']], p.brushFlavor || 'erase', (id) => {
        p.brushFlavor = id; if (id === 'erase') p.brushMode = 'erase'; s._saveStudioPrefs(); s._renderContextualDrawBar();
      }));
    }

    const natW = plate.img.naturalWidth || plate.img.width || plate.width;
    const fmtSize = (px) => `${px}px(${Math.max(1, Math.round((px / Math.max(0.1, s.zoom)) * (natW / Math.max(1, plate.width))))})`;
    const sizeValEl = makeElement('span', { className: 'qms-tol-val', style: { minWidth: '66px', color: '#f59e0b' } }, fmtSize(p.brushSize || 44));
    const sizeInput = makeElement('input', {
      type: 'range', min: '0', max: '1000', step: '5', value: String(this.brushPxToSlider(p.brushSize || 44)),
      style: { width: '78px', accentColor: '#f59e0b', cursor: 'pointer' },
      oninput: (e) => { p.brushSize = this.brushSliderToPx(e.target.value); sizeValEl.textContent = fmtSize(p.brushSize); s._saveStudioPrefs(); if (s._lastMouseEvt) this.updateBrushReticle(s._lastMouseEvt); }
    });
    bar.appendChild(makeElement('div', { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } }, [makeElement('span', { style: { fontSize: '10px', color: '#94a3b8' } }, 'Size'), sizeInput, sizeValEl]));

    const fS = s._elSlider('Feather', 0, 400, 5, p.brushSoftness ?? 65, (v) => `${v}%`, (v) => { p.brushSoftness = v; s._saveStudioPrefs(); if (s._lastMouseEvt) this.updateBrushReticle(s._lastMouseEvt); }, '#f59e0b', '60px');
    const stS = s._elSlider('Strength', 5, 100, 5, p.brushStrength ?? 100, (v) => `${v}%`, (v) => { p.brushStrength = v; s._saveStudioPrefs(); }, '#f59e0b', '54px');
    const edgeBtn = makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#00f2fe' }, onclick: () => this.cycleEdgeView() }, `👁️ ${(p.edgeViewMode || 'none').toUpperCase()} [\\]`);
    const flowCb = makeElement('input', { type: 'checkbox', checked: !!p.brushFlow, style: { accentColor: '#f59e0b', cursor: 'pointer' }, onchange: (e) => { p.brushFlow = e.target.checked; s._saveStudioPrefs(); } });

    bar.append(fS.el, stS.el, makeElement('label', { className: 'qms-alpha-chk', style: { fontSize: '10px' } }, [flowCb, 'Flow']), edgeBtn, makeElement('button', { className: 'qms-btn primary', style: { padding: '3px 10px', fontSize: '11px' }, onclick: () => s._closePopover() }, '✓ Done [Esc]'));

    this._brushPopoverControls = {
      syncSize: () => { sizeInput.value = String(this.brushPxToSlider(p.brushSize || 44)); sizeValEl.textContent = fmtSize(p.brushSize || 44); },
      syncEdgeView: () => { edgeBtn.textContent = `👁️ ${(p.edgeViewMode || 'none').toUpperCase()} [\\]`; }
    };
  }

  renderRemoveStrip(bar, plate) {
      const s = this.studio, info = plate.removeInfo || { mode: 'auto', tol: 36, feather: 22, connectedOnly: true };
      const isHue = info.mode === 'hue';
      bar.appendChild(s._elSeg([['auto', '✨ Auto'], ['rgb', '🎯 Color'], ['hue', '🌈 Hue']], info.mode || 'auto', (m) => {
        info.mode = m; plate.removeInfo = info;
        if (m === 'rgb' && info.seedRgb) this.applyColorKeyToAlpha(plate, info.seedPt, info.seedRgb, info.tol, info.feather, info.connectedOnly, false);
        else if (m === 'hue' && info.hue !== undefined) this.applyHueToAlpha(plate, info.hue, info.tol, null, false);
        else s._renderContextualDrawBar();
      }));

      if (!isHue) {
        bar.appendChild(s._elSeg([
          ['connected', '🔗 Contiguous', 'Only remove pixels connected to your click (keeps interior white safe)'],
          ['global', '🌐 Everywhere', 'Remove matching color anywhere in the image (clears enclosed islands)']
        ], info.connectedOnly === false ? 'global' : 'connected', (scope) => {
          s._pushHistory('Toggle Remove Scope');
          info.connectedOnly = scope !== 'global';
          plate.removeInfo = info;
          if (info.seedRgb) this.applyColorKeyToAlpha(plate, info.seedPt, info.seedRgb, info.tol, info.feather, info.connectedOnly, false);
          else s._renderContextualDrawBar();
        }));
      }

      bar.appendChild(makeElement('button', { className: 'qms-btn', style: { padding: '3px 9px', fontSize: '10.5px', color: '#00e676' }, onclick: () => this.applyAutoCornersRemove(plate) }, '⚡ Auto Corners'));
      bar.appendChild(makeElement('button', { className: 'qms-btn', style: { padding: '3px 9px', fontSize: '10.5px', color: '#ffd700' }, onclick: () => { s._pickMode = 'remove'; s._pickPlateId = plate.id; s._renderAll(); } }, '🎯 Pick'));

      const tolSlider = s._elSlider('Range', 6, 120, 2, isHue ? (plate.hueInfo?.tolerance || info.tol) : info.tol, (v) => `${Math.round(v)}`, (v) => {
        info.tol = v;
        if (isHue && info.hue !== undefined) { plate.hueInfo = { hue: info.hue, tolerance: v }; this.applyHueToAlpha(plate, info.hue, v, null, false); }
        else if (info.seedRgb) this.applyColorKeyToAlpha(plate, info.seedPt, info.seedRgb, v, info.feather, info.connectedOnly, false);
      }, '#00e676', '72px');
      let preSnap = null;
      tolSlider.input.addEventListener('pointerdown', () => { preSnap = s._captureSnapshot('Adjust Remove Range'); });
      tolSlider.input.addEventListener('change', () => { if (preSnap) { s._commitSnapshot(preSnap); preSnap = null; } });
      bar.appendChild(tolSlider.el);

      if (!isHue) {
        const fSlider = s._elSlider('Soft', 0, 80, 2, info.feather ?? 22, (v) => `${Math.round(v)}`, (v) => {
          info.feather = v;
          if (info.seedRgb) this.applyColorKeyToAlpha(plate, info.seedPt, info.seedRgb, info.tol, v, info.connectedOnly, false);
        }, '#38bdf8', '58px');
        let fSnap = null;
        fSlider.input.addEventListener('pointerdown', () => { fSnap = s._captureSnapshot('Adjust Remove Softness'); });
        fSlider.input.addEventListener('change', () => { if (fSnap) { s._commitSnapshot(fSnap); fSnap = null; } });
        bar.appendChild(fSlider.el);
      }

      bar.append(
        makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#f472b6' }, onclick: () => { s.prefs.brushTarget = 'mask'; s._saveStudioPrefs(); this.handleSoftBrushButtonClick(plate); } }, '🎭 Protect'),
        makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#fbbf24' }, onclick: () => { s.prefs.brushTarget = 'image'; s._saveStudioPrefs(); this.handleSoftBrushButtonClick(plate); } }, '🧹 Touch up [B]'),
        makeElement('button', { className: 'qms-btn primary', style: { padding: '3px 10px', fontSize: '11px' }, onclick: () => s._closePopover() }, '✓ Done [Esc]')
      );
    }
  renderRecolorStrip(bar, plate) {
    const s = this.studio, info = plate.recolorInfo || { fromHue: 0, targetColor: 'rgb(0, 205, 255)', tol: 42 };
    const swatchBtn = makeElement('button', { className: 'qms-btn qms-recolor-swatch-btn', style: { padding: '3px 9px', fontSize: '11px' }, onclick: (e) => { e.stopPropagation(); this.openRecolorColorPicker(plate, swatchBtn); } }, [
      makeElement('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: `hsl(${Math.round(info.fromHue || 0)}, 90%, 55%)`, border: '1px solid #fff', display: 'inline-block' } }),
      makeElement('span', { style: { color: '#94a3b8' } }, '→'),
      makeElement('span', { style: { width: '12px', height: '12px', borderRadius: '50%', background: info.targetColor, border: '1px solid #fff', display: 'inline-block' } }),
      makeElement('span', {}, 'Target')
    ]);
    const tolSlider = s._elSlider('Range', 8, 110, 1, info.tol || 42, (v) => `${Math.round(v)}°`, (v) => {
      info.tol = v;
      if (info.fromHue !== undefined) this.applyRecolorToPlate(plate, info.fromHue, info.targetColor, v, false);
    }, '#c084fc', '76px');
    let preSnap = null;
    tolSlider.input.addEventListener('mousedown', () => { preSnap = s._captureSnapshot('Adjust Recolor Range'); });
    tolSlider.input.addEventListener('change', () => { if (preSnap) { s._commitSnapshot(preSnap); preSnap = null; } });

    bar.append(
      swatchBtn, tolSlider.el,
      makeElement('button', { className: 'qms-btn', style: { padding: '3px 9px', fontSize: '10.5px', color: '#ffd700' }, onclick: () => { s._pickMode = 'recolor'; s._pickPlateId = plate.id; s._renderAll(); } }, '🎯 Repick'),
      makeElement('button', { className: 'qms-btn', style: { padding: '3px 8px', fontSize: '10.5px', color: '#f472b6' }, onclick: () => { s.prefs.brushTarget = 'mask'; s._saveStudioPrefs(); this.handleSoftBrushButtonClick(plate); } }, '🎭 Protect'),
      makeElement('button', { className: 'qms-btn primary', style: { padding: '3px 10px', fontSize: '11px' }, onclick: () => s._closePopover() }, '✓ Done [Esc]')
    );
  }

  async openMattingStudio(targetPlate = null) {
    const s = this.studio, plate = targetPlate || s.getSelectedPlate() || s.plates[0] || null;
    if (typeof QuoraMattingStudio === 'undefined' && typeof LunoLoader !== 'undefined' && typeof LunoLoader.lazyLoad === 'function') {
      s.showToast('✨ Loading AlphaChannelMagic Studio...');
      await LunoLoader.lazyLoad([
        '../AlphaChannelMagic/js/SimplifiedHSV.js',
        '../AlphaChannelMagic/js/Interpolator.js',
        '../AlphaChannelMagic/js/ColorToAlphaProcessor.js',
        '../AlphaChannelMagic/js/QuoraMattingStudio.js'
      ]);
    }
    if (typeof QuoraMattingStudio !== 'undefined') {
      QuoraMattingStudio.open({
        initialImage: plate?.img || null,
        targetPlate: plate,
        sourceComponent: {
          addNewImagePlate: (img, x, y) => s.addImagePlate(img, x, y),
          renderStage: () => { if (plate) plate.hasAlpha = true; s._renderAll(); },
          showKnotToast: (msg) => s.showToast(msg)
        }
      });
    } else {
      s.showToast('⚠️ Could not load AlphaChannelMagic');
    }
  }
}

globalThis.MinimalStudioMatting = MinimalStudioMatting;
if (typeof module !== 'undefined' && module.exports) module.exports = MinimalStudioMatting;