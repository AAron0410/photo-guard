/**
 * Photo Guard — 本地對抗性擾動
 * 靈感來自 MIT Photo Guard：以肉眼難以察覺的像素擾動干擾 AI 圖像編碼與編輯。
 * 全部在瀏覽器內執行，不上傳任何資料。
 */

(function (global) {
  "use strict";

  const MAX_DIMENSION = 2048;
  const NOISE_AMPLITUDE = 4.5;
  const HF_FREQ = 12;
  const HF_AMPLITUDE = 3.2;
  const LF_WAVELENGTH = 56;
  const LF_AMPLITUDE = 1.8;
  /** 邊緣區輕微色度擾動振幅，干擾 AI 對膚色／服裝顏色的語義分割，與亮度擾動互補 */
  const CHROMA_EDGE_AMPLITUDE = 1.2;
  /** 五官區額外擾動倍率（0～1），僅在推定臉部略增強度，保守以降低肉眼可見度 */
  const FACE_EXTRA_SCALE = 0.1;
  /** 五官區極輕微色度擾動，干擾換臉／深偽，幅度小以盡量不顯眼 */
  const FACE_CHROMA_AMPLITUDE = 0.35;
  /** 平坦區輕微色度擾動，干擾理解型 AI 對顏色／語義的穩定描述（如「黑裙」「膚色」），與邊緣擾動互補、不削弱生成型效果 */
  const FLAT_CHROMA_AMPLITUDE = 0.7;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function seededRandom(seed) {
    return function () {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
  }

  function luminance(R, G, B) {
    return 0.299 * R + 0.587 * G + 0.114 * B;
  }

  /**
   * 用積分圖（summed-area table）在 O(w*h) 內計算 5x5 局部變異，避免 O(w*h*25) 的巢狀迴圈造成卡頓
   */
  function computeLocalVarianceMap(data, width, height) {
    const n = width * height;
    const L = new Float32Array(n);
    const W = width + 1;
    const H = height + 1;
    let idx = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        L[idx++] = luminance(data[(y * width + x) * 4], data[(y * width + x) * 4 + 1], data[(y * width + x) * 4 + 2]);
      }
    }
    const I_sum = new Float32Array(W * H);
    const I_sumSq = new Float32Array(W * H);
    for (let y = 1; y <= height; y++) {
      for (let x = 1; x <= width; x++) {
        const i = y * W + x;
        const l = L[(y - 1) * width + (x - 1)];
        I_sum[i] = l + I_sum[i - 1] + I_sum[i - W] - I_sum[i - 1 - W];
        I_sumSq[i] = l * l + I_sumSq[i - 1] + I_sumSq[i - W] - I_sumSq[i - 1 - W];
      }
    }
    function rectSum(I, xa, ya, xb, yb) {
      if (xa > xb || ya > yb) return 0;
      const a = ya * W + xa;
      const b = ya * W + (xb + 1);
      const c = (yb + 1) * W + xa;
      const d = (yb + 1) * W + (xb + 1);
      return I[d] - I[b] - I[c] + I[a];
    }
    const varMap = new Float32Array(n);
    let maxVar = 0;
    const win = 2;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const xa = Math.max(0, x - win);
        const ya = Math.max(0, y - win);
        const xb = Math.min(width - 1, x + win);
        const yb = Math.min(height - 1, y + win);
        const count = (xb - xa + 1) * (yb - ya + 1);
        const sum = rectSum(I_sum, xa, ya, xb, yb);
        const sumSq = rectSum(I_sumSq, xa, ya, xb, yb);
        const mean = sum / count;
        const variance = Math.max(0, sumSq / count - mean * mean);
        const i = y * width + x;
        varMap[i] = variance;
        if (variance > maxVar) maxVar = variance;
      }
    }
    return { varMap: varMap, maxVar: maxVar || 1 };
  }

  /**
   * 計算亮度梯度強度（邊緣圖），用於在邊緣／關節區加強擾動，干擾 AI 對人體節點／姿態的判斷
   */
  function computeEdgeMap(data, width, height) {
    const n = width * height;
    const L = new Float32Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        L[y * width + x] = luminance(data[idx], data[idx + 1], data[idx + 2]);
      }
    }
    const edgeMap = new Float32Array(n);
    let maxEdge = 0;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const gx = L[y * width + (x + 1)] - L[y * width + (x - 1)];
        const gy = L[(y + 1) * width + x] - L[(y - 1) * width + x];
        const e = Math.sqrt(gx * gx + gy * gy);
        const i = y * width + x;
        edgeMap[i] = e;
        if (e > maxEdge) maxEdge = e;
      }
    }
    return { edgeMap: edgeMap, maxEdge: maxEdge || 1 };
  }

  /**
   * 推定五官區權重（0～1）：依位置假設臉多在畫面上方中央，軟衰減避免硬邊
   */
  function getFaceWeight(x, y, width, height) {
    const nx = (x + 0.5) / width;
    const ny = (y + 0.5) / height;
    const cx = (nx - 0.5) * 2;
    const cy = ny * 2;
    const d2 = cx * cx + (cy - 0.5) * (cy - 0.5);
    return Math.max(0, 1 - d2 / 0.6);
  }

  /**
   * 對 ImageData 施加防竄改擾動（高頻 + 低頻 + 噪聲；邊緣區額外加強以干擾關節／節點判斷；五官區輕微加強）
   * @param {number} strength - 保護強度倍率（預設 1）
   * @param {boolean} useAdaptive - 若為 true，依局部變異調整強度（平坦區較強、複雜區較弱）
   */
  function applyPerturbation(data, width, height, seed, strength, useAdaptive) {
    strength = strength == null || strength <= 0 ? 1 : strength;
    const rng = seededRandom(seed);
    const n = width * height * 4;
    let varMap = null;
    let maxVar = 1;
    if (useAdaptive) {
      const out = computeLocalVarianceMap(data, width, height);
      varMap = out.varMap;
      maxVar = out.maxVar;
    }
    const edgeOut = computeEdgeMap(data, width, height);
    const edgeMap = edgeOut.edgeMap;
    const maxEdge = edgeOut.maxEdge;

    for (let i = 0; i < n; i += 4) {
      const x = (i / 4) % width;
      const y = Math.floor(i / 4 / width);
      const pi = y * width + x;

      let scale = 1;
      if (useAdaptive && varMap) {
        const v = varMap[pi];
        const norm = maxVar > 0 ? Math.min(1, v / maxVar) : 0;
        scale = 1.0 + 0.5 * (1 - norm);
      }
      const edgeNorm = (x > 0 && x < width - 1 && y > 0 && y < height - 1 && maxEdge > 0)
        ? Math.min(1, edgeMap[pi] / maxEdge) : 0;
      const edgeScale = 1 + 1.0 * edgeNorm;

      const faceWeight = getFaceWeight(x, y, width, height);
      const faceScale = 1 + FACE_EXTRA_SCALE * faceWeight;

      const hfAmp = HF_AMPLITUDE * strength * scale * edgeScale * faceScale;
      const noiseAmp = NOISE_AMPLITUDE * strength * scale * edgeScale * faceScale;
      const lfScale = LF_AMPLITUDE * strength * scale * edgeScale * faceScale;

      const t = 2 * Math.PI;
      const hf =
        hfAmp *
        Math.sin((t * HF_FREQ * x) / width) *
        Math.sin((t * HF_FREQ * y) / height);
      const lf =
        lfScale *
        Math.sin((t * x) / LF_WAVELENGTH) *
        Math.sin((t * y) / LF_WAVELENGTH);
      const noise =
        noiseAmp * (2 * rng() - 1);

      var cr = CHROMA_EDGE_AMPLITUDE * strength * scale * edgeNorm * (2 * rng() - 1);
      var cg = CHROMA_EDGE_AMPLITUDE * strength * scale * edgeNorm * (2 * rng() - 1);
      var cb = CHROMA_EDGE_AMPLITUDE * strength * scale * edgeNorm * (2 * rng() - 1);
      if (faceWeight > 0) {
        cr += FACE_CHROMA_AMPLITUDE * strength * faceWeight * (2 * rng() - 1);
        cg += FACE_CHROMA_AMPLITUDE * strength * faceWeight * (2 * rng() - 1);
        cb += FACE_CHROMA_AMPLITUDE * strength * faceWeight * (2 * rng() - 1);
      }
      var flatWeight = (edgeNorm < 0.25) ? (1 - edgeNorm / 0.25) : 0;
      if (flatWeight > 0) {
        cr += FLAT_CHROMA_AMPLITUDE * strength * flatWeight * (2 * rng() - 1);
        cg += FLAT_CHROMA_AMPLITUDE * strength * flatWeight * (2 * rng() - 1);
        cb += FLAT_CHROMA_AMPLITUDE * strength * flatWeight * (2 * rng() - 1);
      }

      data[i] = clamp(Math.round(data[i] + hf + lf + noise + cr), 0, 255);
      data[i + 1] = clamp(Math.round(data[i + 1] + hf * 0.9 + lf * 0.85 + noise * 0.8 + cg), 0, 255);
      data[i + 2] = clamp(Math.round(data[i + 2] + hf * 1.1 + lf * 1.05 + noise * 0.9 + cb), 0, 255);
    }
  }

  /**
   * 將圖片繪製到 canvas 並依比例縮放（避免過大導致卡頓）
   * @param {number} maxDim - 最長邊上限，未傳則用 MAX_DIMENSION
   */
  function drawImageScaled(ctx, img, maxDim) {
    const limit = maxDim != null && maxDim > 0 ? maxDim : MAX_DIMENSION;
    let w = img.width;
    let h = img.height;
    if (w > limit || h > limit) {
      const r = Math.min(limit / w, limit / h);
      w = Math.round(w * r);
      h = Math.round(h * r);
    }
    ctx.canvas.width = w;
    ctx.canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
    return { w, h };
  }

  /**
   * 對單一圖片套用 Photo Guard 並回傳可下載的 Blob
   * @param {HTMLImageElement} img - 已載入的圖片
   * @param {number} seed - 擾動種子（可固定或隨機）
   * @param {{ strength?: number, adaptive?: boolean, maxDimension?: number }} options - strength 預設 1；adaptive 為 true 時依局部變異自適應；maxDimension 可壓低處理解析度以加速（未傳則 2048）
   * @returns {Promise<{ blob: Blob, canvas: HTMLCanvasElement }>}
   */
  function processImage(img, seed, options) {
    const strength = (options && options.strength != null) ? options.strength : 1;
    const useAdaptive = !!(options && options.adaptive);
    const maxDimension = (options && options.maxDimension != null) ? options.maxDimension : MAX_DIMENSION;
    return new Promise(function (resolve, reject) {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("無法取得 Canvas 2D 環境"));
          return;
        }

        const { w, h } = drawImageScaled(ctx, img, maxDimension);
        const imageData = ctx.getImageData(0, 0, w, h);
        applyPerturbation(imageData.data, w, h, seed, strength, useAdaptive);
        ctx.putImageData(imageData, 0, 0);

        canvas.toBlob(
          function (blob) {
            if (blob) resolve({ blob, canvas });
            else reject(new Error("無法匯出圖片"));
          },
          "image/png",
          0.95
        );
      } catch (e) {
        reject(e);
      }
    });
  }

  global.PhotoGuard = {
    processImage: processImage,
    MAX_DIMENSION: MAX_DIMENSION,
  };
})(typeof window !== "undefined" ? window : this);
