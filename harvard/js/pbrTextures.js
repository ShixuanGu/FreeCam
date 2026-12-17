/**
 * js/pbrTextures.js — High-Resolution (512x512) Procedural PBR Texture, Tangent-Space
 * Normal Map, Roughness Map, Volumetric Skydome, and GTA Foliage Cluster Generator.
 *
 * Zero external asset dependencies — generates rich weathered Cambridge/Boston materials,
 * interior-mapped reflective windows, multi-storey context facades, road lane markings,
 * animated Charles River wave normals, and botanical New England elm/maple leaf clusters.
 */

import * as THREE from "../vendor/three.module.min.js";

// Fast deterministic hash noise for crisp organic weathering & fBm
function hash2(x, y, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x, y, octaves = 4, seed = 1) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 31);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

function periodicNoise(u, v, periodX, periodY, seed = 1) {
  // Strictly seamless periodic 2D value noise over [0, 1)^2 -> ZERO tile seams & ZERO corduroy stripes!
  const gx = u * periodX, gy = v * periodY;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const xf = gx - x0, yf = gy - y0;
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const wx0 = ((x0 % periodX) + periodX) % periodX;
  const wx1 = (wx0 + 1) % periodX;
  const wy0 = ((y0 % periodY) + periodY) % periodY;
  const wy1 = (wy0 + 1) % periodY;
  const a = hash2(wx0, wy0, seed);
  const b = hash2(wx1, wy0, seed);
  const c = hash2(wx0, wy1, seed);
  const d = hash2(wx1, wy1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/**
 * Converts a 2D heightfield canvas into a true Tangent-Space Normal Map (THREE.CanvasTexture)
 * via Sobel gradient filtering — gives realistic micro-shadowing & specular catches like GTA V!
 */
function heightCanvasToNormalTexture(heightCanvas, strength = 2.6, repeat = true) {
  // Downsample to max 256x256 for 4x faster CPU startup while preserving crisp micro-relief normal maps!
  const srcW = heightCanvas.width, srcH = heightCanvas.height;
  let w = srcW, h = srcH, src;
  if (srcW > 256 || srcH > 256) {
    w = Math.min(256, srcW);
    h = Math.min(256, srcH);
    const tmp = document.createElement("canvas");
    tmp.width = w; tmp.height = h;
    tmp.getContext("2d").drawImage(heightCanvas, 0, 0, w, h);
    src = tmp.getContext("2d").getImageData(0, 0, w, h).data;
  } else {
    src = heightCanvas.getContext("2d").getImageData(0, 0, w, h).data;
  }
  const outCanvas = document.createElement("canvas");
  outCanvas.width = w; outCanvas.height = h;
  const outCtx = outCanvas.getContext("2d");
  const dst = outCtx.createImageData(w, h);
  const d = dst.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1), tc = sample(x, y - 1), tr = sample(x + 1, y - 1);
      const ml = sample(x - 1, y),                             mr = sample(x + 1, y);
      const bl = sample(x - 1, y + 1), bc = sample(x, y + 1), br = sample(x + 1, y + 1);

      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const idx = (y * w + x) * 4;
      d[idx]     = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function finalizeColorTex(canvas, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function finalizeDataTex(canvas, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Generates a full PBR material texture set `{ map, normalMap, roughnessMap }` for `kind`.
 */
export function buildPBRTextureSet(kind) {
  const S = 512;
  const diffC = document.createElement("canvas");
  diffC.width = diffC.height = S;
  const ctx = diffC.getContext("2d");

  const hC = document.createElement("canvas");
  hC.width = hC.height = S;
  const hctx = hC.getContext("2d");

  const rC = document.createElement("canvas");
  rC.width = rC.height = S;
  const rctx = rC.getContext("2d");

  if (kind === "brick" || kind === "brick_colonial" || kind === "brick_clinker" || kind === "brick_buff") {
    // Distinct Authentic New England Brick Bonds:
    //  - brick: classic Harvard Flemish-bond waterstruck brick
    //  - brick_colonial: 1720s antique hand-molded brick with wide pale lime mortar & warm plum variation
    //  - brick_clinker: heavily kiln-flashed mottled Harvard Coop / Brattle Hall clinker brick with charcoal headers!
    //  - brick_buff: smooth 1900s Roman golden-ochre/buff pressed commercial brick!
    const isCol = kind === "brick_colonial";
    const isClink = kind === "brick_clinker";
    const isBuff = kind === "brick_buff";
    ctx.fillStyle = isCol ? "#d4ccc0" : (isBuff ? "#cfc6b4" : "#b8afa3");
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#323232"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#ebebeb"; rctx.fillRect(0, 0, S, S);

    const rows = isBuff ? 40 : 36;
    const rh = S / rows;
    const mortarGap = isCol ? 3.0 : (isBuff ? 1.9 : 2.3);
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) ? -22 : 0;
      let col = 0;
      while (x < S + 48) {
        const isHeader = !isBuff && (col % 2 === 1);
        const bw = isBuff ? 56 : (isHeader ? 22 : 45);
        const n = hash2(col, r, isClink ? 67 : (isCol ? 53 : 41));
        let darkHeader = 0;
        if (isClink && (isHeader ? n > 0.30 : n > 0.78)) darkHeader = -78;
        else if (isCol && isHeader && n > 0.55) darkHeader = -42;
        else if (isHeader && n > 0.45) darkHeader = -28;

        const baseR = Math.min(255, Math.max(92, Math.round((isBuff ? 236 : 218) + (n - 0.5) * (isClink ? 62 : 46) + darkHeader)));
        const baseG = Math.min(255, Math.max(82, Math.round((isBuff ? 228 : 192) + (hash2(col, r, 73) - 0.5) * 36 + darkHeader * 0.85)));
        const baseB = Math.min(255, Math.max(76, Math.round((isBuff ? 205 : 182) + (hash2(col, r, 97) - 0.5) * 30 + darkHeader * 0.78)));
        const y = r * rh;

        ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
        ctx.fillRect(x + mortarGap * 0.5, y + mortarGap * 0.5, bw - mortarGap, rh - mortarGap);
        ctx.fillStyle = `rgba(36,16,12,${(0.06 + n * (isClink ? 0.18 : 0.11)).toFixed(2)})`;
        ctx.fillRect(x + mortarGap * 0.5, y + rh - 5.5, bw - mortarGap, 2.8);

        const hv = 195 + Math.round(n * 45);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(x + mortarGap * 0.6, y + mortarGap * 0.6, bw - mortarGap * 1.2, rh - mortarGap * 1.2);

        const rv = (isBuff ? 168 : 185) + Math.round(n * 38);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(x + mortarGap * 0.5, y + mortarGap * 0.5, bw - mortarGap, rh - mortarGap);

        x += bw;
        col++;
      }
    }
    for (let i = 0; i < 120; i++) {
      const gx = hash2(i, 1, 88) * S;
      const gy = hash2(i, 2, 88) * S;
      const gw = 16 + hash2(i, 3, 88) * 44;
      const gh = 30 + hash2(i, 4, 88) * 90;
      ctx.fillStyle = `rgba(30,26,22,0.045)`;
      ctx.fillRect(gx, gy, gw, gh);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, isCol ? 3.1 : 2.7),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "granite_speckled") {
    // Authentic monolithic speckled Chelmsford grey-pink New England granite (John Harvard pedestal — ZERO brick seams!)
    ctx.fillStyle = "#b8b4ad"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#888888"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#b8b8b8"; rctx.fillRect(0, 0, S, S);
    // Subtle natural mineral clouding
    for (let i = 0; i < 160; i++) {
      const gx = hash2(i, 1, 311) * S, gy = hash2(i, 2, 311) * S;
      const rad = 18 + hash2(i, 3, 311) * 48;
      ctx.fillStyle = (i % 2 === 0) ? "rgba(145,140,134,0.12)" : "rgba(225,222,216,0.12)";
      ctx.beginPath(); ctx.arc(gx, gy, rad, 0, Math.PI * 2); ctx.fill();
    }
    // Fine salt-and-pepper biotite/quartz/feldspar granite crystals
    for (let i = 0; i < 14000; i++) {
      const sx = hash2(i, 1, 419) * S, sy = hash2(i, 2, 419) * S;
      const sz = 1.0 + hash2(i, 3, 419) * 2.4;
      const t = hash2(i, 4, 419);
      if (t < 0.34) {
        ctx.fillStyle = "rgba(52,50,48,0.44)";
        hctx.fillStyle = "#6e6e6e";
      } else if (t < 0.72) {
        ctx.fillStyle = "rgba(235,232,226,0.38)";
        hctx.fillStyle = "#a2a2a2";
      } else {
        ctx.fillStyle = "rgba(186,168,158,0.30)";
        hctx.fillStyle = "#929292";
      }
      ctx.fillRect(sx, sy, sz, sz);
      hctx.fillRect(sx, sy, sz, sz);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.35),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "stone_rusticated") {
    // Deep horizontal-channeled rusticated Boston granite (Hampden Hall / Harvard Book Store base & Boylston Hall!)
    ctx.fillStyle = "#6e6a64"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#222222"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#d8d8d8"; rctx.fillRect(0, 0, S, S);
    const rows = 18, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const off = (r % 2) * 44;
      for (let col = -1; col < 7; col++) {
        const n = hash2(col, r, 241);
        const v = Math.round(218 + (n - 0.5) * 26);
        const bx = col * 88 + off;
        // Raised chiseled granite course with deep dark horizontal shadow groove
        ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        ctx.fillRect(bx + 1.5, y + 2.5, 85, rh - 5);
        ctx.fillStyle = "rgba(255,252,245,0.25)";
        ctx.fillRect(bx + 1.5, y + 2.5, 85, 2);
        ctx.fillStyle = "rgba(25,22,18,0.34)";
        ctx.fillRect(bx + 1.5, y + rh - 3.5, 85, 2);
        hctx.fillStyle = `rgb(${215 + Math.round(n * 30)},${215 + Math.round(n * 30)},${215 + Math.round(n * 30)})`;
        hctx.fillRect(bx + 2, y + 3, 84, rh - 6);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 3.0),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "stone_polychrome") {
    // H.H. Richardson Austin Hall / Memorial Hall polychrome Longmeadow brownstone + buff sandstone checkerboard bands!
    ctx.fillStyle = "#5c4238"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#363636"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#dedede"; rctx.fillRect(0, 0, S, S);
    const rows = 14, cols = 8;
    const rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const isBuffBand = (r === 2 || r === 9);
      const isChecker = (r === 5 || r === 6);
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const n = hash2(col, r, 317);
        const useBuff = isBuffBand || (isChecker && ((col + r) % 2 === 0));
        if (useBuff) {
          const v = Math.round(218 + (n - 0.5) * 24);
          ctx.fillStyle = `rgb(${v},${v - 14},${v - 38})`;
        } else {
          const rr = Math.round(138 + (n - 0.5) * 26);
          const gg = Math.round(68 + (n - 0.5) * 16);
          const bb = Math.round(54 + (n - 0.5) * 14);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        }
        const bx = col * cw + off, by = r * rh;
        ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 3.5);
        hctx.fillStyle = `rgb(${205 + Math.round(n * 35)},${205 + Math.round(n * 35)},${205 + Math.round(n * 35)})`;
        hctx.fillRect(bx + 2.5, by + 2.5, cw - 5, rh - 4.5);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.7),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "clapboard") {
    // Classic New England painted horizontal beveled wooden clapboard siding (Christ Church 1761, Cambridge homes!)
    const strips = 24, sh = S / strips;
    for (let r = 0; r < strips; r++) {
      const y = r * sh;
      const n = hash2(0, r, 412);
      const g = ctx.createLinearGradient(0, y, 0, y + sh);
      const topV = Math.round(232 + (n - 0.5) * 14);
      const botV = Math.round(204 + (n - 0.5) * 14);
      g.addColorStop(0.0, `rgb(${topV},${topV},${topV})`);
      g.addColorStop(0.82, `rgb(${botV},${botV},${botV})`);
      g.addColorStop(1.0, "#7a7a7a");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, S, sh);
      const hg = hctx.createLinearGradient(0, y, 0, y + sh);
      hg.addColorStop(0, "#787878"); hg.addColorStop(0.84, "#efefef"); hg.addColorStop(1, "#222222");
      hctx.fillStyle = hg;
      hctx.fillRect(0, y, S, sh);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.3),
      roughnessMap: null,
    };
  }

  if (kind === "terracotta_panel") {
    // Pei Cobb Freed CGIS North & South warm honey-terracotta horizontal fluted architectural rainscreen cladding!
    ctx.fillStyle = "#b5764c"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#909090"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#cbcbcb"; rctx.fillRect(0, 0, S, S);
    const rows = 16, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      for (let col = 0; col < 4; col++) {
        const bx = col * 128;
        const n = hash2(col, r, 619);
        const rr = Math.round(218 + (n - 0.5) * 24);
        const gg = Math.round(166 + (n - 0.5) * 20);
        const bb = Math.round(126 + (n - 0.5) * 16);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(bx + 2, y + 2, 124, rh - 4);
        // Fine horizontal ceramic flute shadow groove
        ctx.fillStyle = "rgba(72,38,18,0.28)";
        ctx.fillRect(bx + 2, y + rh * 0.5, 124, 2);
        hctx.fillStyle = "#dadada"; hctx.fillRect(bx + 2, y + 2, 124, rh - 4);
        hctx.fillStyle = "#525252"; hctx.fillRect(bx + 2, y + rh * 0.5, 124, 2);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.2),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "stone_fieldstone") {
    // Authentic Cambridge Roxbury puddingstone / dark charcoal fieldstone rubble masonry (Old Cambridge Baptist & Swedenborg!)
    ctx.fillStyle = "#a8a296"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#282828"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#e6e6e6"; rctx.fillRect(0, 0, S, S);
    const rows = 12, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = -((r * 29) % 48);
      let col = 0;
      while (x < S + 48) {
        const bw = 38 + Math.round(hash2(col, r, 731) * 44);
        const bh = rh - 4;
        const n = hash2(col, r, 739);
        const warm = hash2(col, r, 743) > 0.72 ? 18 : 0;
        const lum = Math.round(118 + (n - 0.5) * 62);
        ctx.fillStyle = `rgb(${lum + warm},${lum + Math.round(warm * 0.5)},${lum - 4})`;
        ctx.fillRect(x + 2.5, r * rh + 2, bw - 5, bh);
        const hv = 185 + Math.round(n * 55);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(x + 3, r * rh + 2.5, bw - 6, bh - 1);
        x += bw; col++;
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 3.0),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "brick_walk") {
    // Rich Harvard Yard / Harvard Square fine herringbone Cambridge terracotta brick pavers!
    ctx.fillStyle = "#5c4a40"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#363636"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#e6e6e6"; rctx.fillRect(0, 0, S, S);
    const step = 16;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        const horiz = (((x / step) + (y / step)) % 2 === 0);
        const n = hash2(x, y, 505);
        const rr = Math.round(198 + (n - 0.5) * 48);
        const gg = Math.round(162 + (n - 0.5) * 34);
        const bb = Math.round(148 + (n - 0.5) * 28);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        hctx.fillStyle = `rgb(${210 + Math.round(n * 30)},${210 + Math.round(n * 30)},${210 + Math.round(n * 30)})`;
        rctx.fillStyle = `rgb(${180 + Math.round(n * 45)},${180 + Math.round(n * 45)},${180 + Math.round(n * 45)})`;
        if (horiz) {
          ctx.fillRect(x + 1.5, y + 1.5, step - 3, step * 0.5 - 2);
          ctx.fillRect(x + 1.5, y + step * 0.5 + 1.5, step - 3, step * 0.5 - 2);
          hctx.fillRect(x + 2, y + 2, step - 4, step * 0.5 - 3);
          hctx.fillRect(x + 2, y + step * 0.5 + 2, step - 4, step * 0.5 - 3);
        } else {
          ctx.fillRect(x + 1.5, y + 1.5, step * 0.5 - 2, step - 3);
          ctx.fillRect(x + step * 0.5 + 1.5, y + 1.5, step * 0.5 - 2, step - 3);
          hctx.fillRect(x + 2, y + 2, step * 0.5 - 3, step - 4);
          hctx.fillRect(x + step * 0.5 + 2, y + 2, step * 0.5 - 3, step - 4);
        }
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.4),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "stone") {
    // Chiseled Indiana limestone / Chelmsford granite ashlar courses with subtle mineral veining
    ctx.fillStyle = "#9e9990"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#3a3a3a"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#dcdcdc"; rctx.fillRect(0, 0, S, S);
    const rows = 10, cols = 5;
    const rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const n = hash2(col, r, 111);
        const v = Math.round(226 + (n - 0.5) * 28);
        const bx = col * cw + off, by = r * rh;
        ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
        const hv = 205 + Math.round(n * 35);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(bx + 2.5, by + 2.5, cw - 5, rh - 5);
        const rv = 155 + Math.round(n * 48);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      }
    }
    // Mineral grain speckles
    for (let i = 0; i < 1200; i++) {
      const gx = hash2(i, 5, 22) * S, gy = hash2(i, 6, 22) * S;
      ctx.fillStyle = (i % 2 === 0) ? "rgba(80,76,70,0.08)" : "rgba(255,252,245,0.09)";
      ctx.fillRect(gx, gy, 3, 2);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.2),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "polychrome_slate") {
    // Photo-matched (`memorial_hall_canonical.jpg`): High Victorian Gothic Memorial Hall
    // striped & zig-zag diamond polychrome slate mosaic (pale sage-cream, dark charcoal, terracotta-crimson)!
    ctx.fillStyle = "#3e4652"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#3c3c3c"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#c8c8c8"; rctx.fillRect(0, 0, S, S);
    const rows = 16, cols = 16;
    const rh = S / rows, cw = S / cols;
    // Authentic horizontal polychrome stripe & diamond band sequence from `memorial_hall_canonical.jpg`!
    const bandPalette = [
      "dark", "dark", "red", "cream", "cream", "cream", "dark", "zigzag",
      "red", "dark", "cream", "cream", "dark", "red", "zigzag", "dark",
    ];
    for (let r = 0; r < rows; r++) {
      const band = bandPalette[r % bandPalette.length];
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const n = hash2(col, r, 389);
        const bx = col * cw + off, by = r * rh;
        let rr, gg, bb;
        const mode = (band === "zigzag") ? ((col % 2 === 0) ? "red" : "cream") : band;
        if (mode === "cream") {
          rr = Math.round(192 + (n - 0.5) * 24);
          gg = Math.round(188 + (n - 0.5) * 22);
          bb = Math.round(166 + (n - 0.5) * 20);
        } else if (mode === "red") {
          rr = Math.round(148 + (n - 0.5) * 28);
          gg = Math.round(62 + (n - 0.5) * 18);
          bb = Math.round(54 + (n - 0.5) * 16);
        } else {
          rr = Math.round(66 + (n - 0.5) * 22);
          gg = Math.round(76 + (n - 0.5) * 22);
          bb = Math.round(92 + (n - 0.5) * 24);
        }
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(bx + 1, by + 1, cw - 2, rh - 2);
        // Pointed diamond bottom tip shadow on zigzag courses
        ctx.fillStyle = "rgba(15,18,24,0.30)";
        ctx.fillRect(bx + 1, by + rh - 3.5, cw - 2, 2.5);
        const hv = 188 + Math.round(n * 48);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(bx + 1.5, by + 1.5, cw - 3, rh - 3);
        const rv = 140 + Math.round(n * 50);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(bx + 1, by + 1, cw - 2, rh - 2);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.35),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "slate") {
    // Hand-split New England slate roof tiles with layered shadow lap edges
    ctx.fillStyle = "#525861"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#3c3c3c"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#c8c8c8"; rctx.fillRect(0, 0, S, S);
    const rows = 18, cols = 12;
    const rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const n = hash2(col, r, 303);
        const v = Math.round(188 + (n - 0.5) * 46);
        const bx = col * cw + off, by = r * rh;
        ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
        ctx.fillRect(bx + 1.2, by + 1.2, cw - 2.4, rh - 2.4);
        // Overlapping bottom lap shadow
        ctx.fillStyle = "rgba(18,22,28,0.28)";
        ctx.fillRect(bx + 1.2, by + rh - 4, cw - 2.4, 3);
        const hv = 190 + Math.round(n * 45);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(bx + 1.5, by + 1.5, cw - 3, rh - 3);
        const rv = 138 + Math.round(n * 55);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(bx + 1.2, by + 1.2, cw - 2.4, rh - 2.4);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.5),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "sec_brushed") {
    // Behnisch SEC satin hydroformed stainless steel — subtle brushed metallic grain & micro-sheen (ZERO coarse polka dots!)
    ctx.fillStyle = "#eef2f6"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#808080"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#484848"; rctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 2) {
      const v = Math.round(234 + (hash2(1, y, 501) - 0.5) * 18);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(0, y, S, 2);
      const rv = Math.round(66 + (hash2(2, y, 501) - 0.5) * 28);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(0, y, S, 2);
      const hv = Math.round(128 + (hash2(3, y, 501) - 0.5) * 24);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(0, y, S, 2);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 0.8),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "sec_panel") {
    // Sleek matte architectural aluminum composite panels with crisp fine vertical joint seams (`sec_ext_tour.jpg`)
    ctx.fillStyle = "#f2f4f7"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#c8c8c8"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#888888"; rctx.fillRect(0, 0, S, S);
    const cols = 4, cw = S / cols;
    for (let c = 0; c < cols; c++) {
      const n = hash2(c, 1, 613);
      const v = Math.round(240 + (n - 0.5) * 10);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(c * cw + 2, 0, cw - 4, S);
      // Fine architectural shadow reveal seam
      ctx.fillStyle = "rgba(85,95,108,0.28)";
      ctx.fillRect(c * cw, 0, 2.5, S);
      hctx.fillStyle = "#484848";
      hctx.fillRect(c * cw, 0, 3, S);
    }
    ctx.fillStyle = "rgba(85,95,108,0.16)";
    ctx.fillRect(0, S * 0.5, S, 2);
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.3),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "sedum_green" || kind === "meadow_ochre") {
    // Natural botanical multi-tone sedum green terrace / ornamental autumn courtyard meadow (`sec_archdaily_02..05.jpg`)
    const isMeadow = kind === "meadow_ochre";
    ctx.fillStyle = isMeadow ? "#8d7c4c" : "#566f34";
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#7a7a7a"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#e4e4e4"; rctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 6500; i++) {
      const x = hash2(i, 1, 719) * S;
      const y = hash2(i, 2, 719) * S;
      const rad = 2.0 + hash2(i, 3, 719) * 6.5;
      const t = hash2(i, 4, 719);
      if (isMeadow) {
        ctx.fillStyle = t < 0.35 ? "rgba(164,132,68,0.65)" : (t < 0.68 ? "rgba(116,120,58,0.60)" : (t < 0.88 ? "rgba(186,154,88,0.55)" : "rgba(148,92,46,0.55)"));
      } else {
        ctx.fillStyle = t < 0.36 ? "rgba(74,104,42,0.65)" : (t < 0.68 ? "rgba(104,126,52,0.62)" : (t < 0.88 ? "rgba(60,84,36,0.60)" : "rgba(136,134,66,0.52)"));
      }
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
      const hv = Math.round(90 + t * 145);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(x, y, rad * 0.9, rad * 0.9);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.2),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "sec_slats") {
    // Behnisch SEC bright white linear acoustic ceiling baffles with crisp recessed white linear LED bars (`sec_main_atrium.jpg`)
    ctx.fillStyle = "#3a4048"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#282828"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#a8a8a8"; rctx.fillRect(0, 0, S, S);
    const nSlats = 32, sw = S / nSlats;
    for (let i = 0; i < nSlats; i++) {
      const y = i * sw;
      ctx.fillStyle = "#f4f5f7";
      ctx.fillRect(0, y + 2, S, sw - 4.5);
      hctx.fillStyle = "#e6e6e6";
      hctx.fillRect(0, y + 2, S, sw - 4.5);
      if (i % 4 === 1) {
        // Staggered bright linear LED fixture bars
        for (let k = 0; k < 3; k++) {
          const lx = ((i * 53 + k * 172) % (S - 72));
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(lx, y + 2.5, 64, sw - 5.5);
        }
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.0),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "metal") {
    // Behnisch SEC Hydroformed 3D Cellular Origami Brushed Stainless Steel!
    ctx.fillStyle = "#e6ebf0"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#808080"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#525252"; rctx.fillRect(0, 0, S, S);
    const cell = 32;
    for (let y = 0; y < S; y += cell) {
      for (let x = 0; x < S; x += cell) {
        const g = ctx.createLinearGradient(x, y, x + cell, y + cell);
        g.addColorStop(0.0, "#ffffff");
        g.addColorStop(0.45, "#cfd6df");
        g.addColorStop(0.55, "#edf2f7");
        g.addColorStop(1.0, "#bfc8d3");
        ctx.fillStyle = g;
        ctx.fillRect(x, y, cell, cell);

        // Deep hydroformed cellular crease + perforation pore
        ctx.fillStyle = "rgba(42,50,62,0.42)";
        ctx.beginPath();
        ctx.ellipse(x + cell * 0.5, y + cell * 0.5, cell * 0.24, cell * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();

        const hg = hctx.createLinearGradient(x, y, x + cell, y + cell);
        hg.addColorStop(0, "#ffffff"); hg.addColorStop(0.5, "#555555"); hg.addColorStop(1, "#e8e8e8");
        hctx.fillStyle = hg;
        hctx.fillRect(x, y, cell, cell);
        hctx.fillStyle = "#202020";
        hctx.beginPath();
        hctx.ellipse(x + cell * 0.5, y + cell * 0.5, cell * 0.22, cell * 0.12, 0, 0, Math.PI * 2);
        hctx.fill();
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 3.2),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "asphalt" || kind === "asphalt_plain" || kind === "asphalt_oneway" || kind === "asphalt_4lane") {
    // Realistic GTA-grade weathered dark Boston asphalt with true dark albedo (so lane paint stays vivid!),
    // fine stone aggregate, micro-cracks, glossy tire-wear tracks & lane-accurate Boston road markings!
    const hasMarkings = kind !== "asphalt_plain";
    const isOneWay = kind === "asphalt_oneway";
    const is4Lane = kind === "asphalt_4lane";
    const img = ctx.createImageData(S, S);
    const himg = hctx.createImageData(S, S);
    const rimg = rctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      const dashOn = ((v * 3.0) % 1.0) < 0.42;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const coarse = fbm(x * 0.035, y * 0.035, 3, 19);
        const fine = hash2(x, y, 77);
        const tireWear = is4Lane
          ? (Math.exp(-((u - 0.16) ** 2) * 85) + Math.exp(-((u - 0.36) ** 2) * 85) + Math.exp(-((u - 0.64) ** 2) * 85) + Math.exp(-((u - 0.84) ** 2) * 85))
          : (hasMarkings && !isOneWay
            ? (Math.exp(-((u - 0.27) ** 2) * 52) + Math.exp(-((u - 0.73) ** 2) * 52))
            : (Math.exp(-((u - 0.50) ** 2) * 18) * 0.65));
        // True dark charcoal asphalt RGB (~56-74) with specular tire sheen
        let lum = 64 + (coarse - 0.5) * 20 + (fine - 0.5) * 18 - tireWear * 10;
        let r = lum, g = lum + 1.5, b = lum + 4;
        let rough = 228 - tireWear * 55 + (fine - 0.5) * 24;

        if (hasMarkings) {
          // Crisp weathered Boston double-yellow centerline (2-way roads only!), dashed 4-lane white dividers & white shoulder edge stripes
          const isYellowLine = !isOneWay && ((Math.abs(u - 0.487) < 0.0075) || (Math.abs(u - 0.513) < 0.0075));
          const is4LaneDash = is4Lane && dashOn && ((Math.abs(u - 0.265) < 0.0065) || (Math.abs(u - 0.735) < 0.0065));
          const isEdgeLine = (u > 0.032 && u < 0.048) || (u > 0.952 && u < 0.968);
          if (isYellowLine) {
            const wear = 0.84 + fine * 0.16;
            r = 228 * wear; g = 180 * wear; b = 46 * wear; rough = 180;
          } else if (isEdgeLine || is4LaneDash) {
            const wear = 0.85 + fine * 0.15;
            r = 216 * wear; g = 220 * wear; b = 224 * wear; rough = 188;
          }
        }
        const i = (y * S + x) * 4;
        img.data[i] = Math.max(0, Math.min(255, r));
        img.data[i + 1] = Math.max(0, Math.min(255, g));
        img.data[i + 2] = Math.max(0, Math.min(255, b));
        img.data[i + 3] = 255;

        const hv = Math.max(0, Math.min(255, 115 + (fine - 0.5) * 95 + (coarse - 0.5) * 42));
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;

        const rv = Math.max(72, Math.min(250, rough));
        rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = rv; rimg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(himg, 0, 0);
    rctx.putImageData(rimg, 0, 0);
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.9),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "grass") {
    // Rich photographic New England campus turf (deep sunlit olive-emerald + clover/soil organic variation + crisp blades)
    const img = ctx.createImageData(S, S);
    const himg = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const n1 = periodicNoise(u, v, 4, 4, 401);
        const n2 = periodicNoise(u, v, 14, 14, 409);
        const n3 = periodicNoise(u, v, 32, 32, 421);
        const blade = hash2(x, y, 419);
        const mow = Math.sin(u * Math.PI * 6) * 7;
        const r = Math.max(62, Math.min(220, 128 + (n1 - 0.5) * 44 + (n2 - 0.5) * 28 + (blade - 0.5) * 28 + mow));
        const g = Math.max(92, Math.min(235, 168 + (n1 - 0.5) * 40 + (n2 - 0.5) * 32 + (n3 - 0.5) * 20 + mow));
        const b = Math.max(48, Math.min(180, 96 + (n1 - 0.5) * 30 + (blade - 0.5) * 22));
        const i = (y * S + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
        const hv = Math.round(70 + blade * 140 + n3 * 45);
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = Math.min(255, hv); himg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(himg, 0, 0);
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.3),
      roughnessMap: null,
    };
  }

  if (kind === "fluted_stone") {
    // Classical Corinthian/Doric monolithic fluted limestone shaft (20 crisp vertical flutes!)
    const img = ctx.createImageData(S, S);
    const himg = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const flute = Math.pow(Math.abs(Math.sin(u * Math.PI * 20)), 0.65);
        const grain = (hash2(x, y, 219) - 0.5) * 14;
        const lum = Math.max(170, Math.min(250, 212 + flute * 30 + grain));
        const i = (y * S + x) * 4;
        img.data[i] = lum; img.data[i + 1] = lum - 2; img.data[i + 2] = lum - 6; img.data[i + 3] = 255;
        const hv = Math.max(20, Math.min(250, Math.round(70 + flute * 175)));
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(himg, 0, 0);
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.1),
      roughnessMap: null,
    };
  }

  if (kind === "roof_gravel") {
    // Weathered dark commercial Boston tar-and-gravel flat roof membrane with drainage patches!
    const img = ctx.createImageData(S, S);
    const himg = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const p1 = periodicNoise(u, v, 6, 6, 511);
        const p2 = periodicNoise(u, v, 18, 18, 521);
        const grit = hash2(x, y, 533);
        const lum = Math.max(95, Math.min(235, 165 + (p1 - 0.5) * 52 + (p2 - 0.5) * 32 + (grit - 0.5) * 42));
        const i = (y * S + x) * 4;
        img.data[i] = lum; img.data[i + 1] = lum; img.data[i + 2] = lum + 3; img.data[i + 3] = 255;
        const hv = Math.max(20, Math.min(250, Math.round(115 + (grit - 0.5) * 110 + (p2 - 0.5) * 45)));
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = hv; himg.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(himg, 0, 0);
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.5),
      roughnessMap: null,
    };
  }

  if (kind === "water") {
    // Organic multi-octave seamless periodic turbulent Charles River wind ripples (ZERO corduroy stripes!)
    const himg = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const n1 = periodicNoise(u, v, 6, 10, 701) * 0.42;
        const n2 = periodicNoise(u, v, 14, 22, 719) * 0.28;
        const n3 = periodicNoise(u, v, 32, 46, 733) * 0.18;
        const n4 = periodicNoise(u, v, 64, 80, 751) * 0.12;
        const val = Math.max(0, Math.min(255, Math.round((n1 + n2 + n3 + n4) * 255)));
        const i = (y * S + x) * 4;
        himg.data[i] = himg.data[i + 1] = himg.data[i + 2] = val; himg.data[i + 3] = 255;
      }
    }
    hctx.putImageData(himg, 0, 0);
    return {
      map: null,
      normalMap: heightCanvasToNormalTexture(hC, 1.5),
      roughnessMap: null,
    };
  }

  if (kind === "wood") {
    // Warm honey-oak architectural planks (SEC atrium stairs & flooring)
    const planks = 12, ph = S / planks;
    for (let p = 0; p < planks; p++) {
      const py = p * ph;
      const tone = hash2(p, 7, 612);
      const r = Math.round(218 + (tone - 0.5) * 32);
      const g = Math.round(196 + (tone - 0.5) * 26);
      const b = Math.round(166 + (tone - 0.5) * 22);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(0, py, S, ph);
      for (let y = 0; y < ph; y += 2) {
        const wave = Math.sin((py + y) * 0.24 + tone * 8) * 14;
        ctx.fillStyle = wave > 0 ? `rgba(255,244,225,0.08)` : `rgba(82,52,24,0.09)`;
        ctx.fillRect(0, py + y, S, 2);
      }
      ctx.fillStyle = "rgba(65,42,22,0.35)";
      ctx.fillRect(0, py, S, 1.5);
      hctx.fillStyle = "#d8d8d8"; hctx.fillRect(0, py + 2, S, ph - 3);
      hctx.fillStyle = "#505050"; hctx.fillRect(0, py, S, 2);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.6),
      roughnessMap: null,
    };
  }

  if (kind === "concrete") {
    // Architectural board-formed & precast concrete with tie-holes & subtle weathering
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = fbm(x * 0.04, y * 0.04, 4, 811);
        const grain = hash2(x, y, 821);
        const v = Math.max(150, Math.min(248, Math.round(216 + (n - 0.5) * 36 + (grain - 0.5) * 20)));
        const i = (y * S + x) * 4;
        img.data[i] = v; img.data[i + 1] = v - 1; img.data[i + 2] = v - 4; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.fillStyle = "#c8c8c8"; hctx.fillRect(0, 0, S, S);
    // Panel seam lines + formwork tie-rod dots
    ctx.strokeStyle = "rgba(60,60,60,0.22)"; ctx.lineWidth = 2;
    hctx.strokeStyle = "#484848"; hctx.lineWidth = 2;
    for (let p = 0; p < S; p += 128) {
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      hctx.beginPath(); hctx.moveTo(0, p); hctx.lineTo(S, p); hctx.stroke();
      hctx.beginPath(); hctx.moveTo(p, 0); hctx.lineTo(p, S); hctx.stroke();
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.7),
      roughnessMap: null,
    };
  }

  if (kind === "sidewalk_paving") {
    // Weathered Boston/Cambridge cast-concrete sidewalk slabs with subtle warm stone mottling & crisp expansion joints!
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const p1 = periodicNoise(u, v, 5, 5, 841);
        const p2 = periodicNoise(u, v, 18, 18, 853);
        const grit = hash2(x, y, 863);
        const sx = Math.floor(x / 128), sy = Math.floor(y / 128);
        const slabShift = (hash2(sx, sy, 877) - 0.5) * 18;
        const lum = Math.max(132, Math.min(232, Math.round(188 + slabShift + (p1 - 0.5) * 30 + (p2 - 0.5) * 18 + (grit - 0.5) * 18)));
        const i = (y * S + x) * 4;
        img.data[i] = lum; img.data[i + 1] = lum - 2; img.data[i + 2] = lum - 6; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.fillStyle = "#cecece"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#dcdcdc"; rctx.fillRect(0, 0, S, S);
    // Crisp concrete expansion-joint grooves + weathered joint grime
    for (let p = 0; p < S; p += 128) {
      ctx.fillStyle = "rgba(42,38,34,0.44)";
      ctx.fillRect(0, p, S, 3);
      ctx.fillRect(p, 0, 3, S);
      ctx.fillStyle = "rgba(255,252,246,0.18)";
      ctx.fillRect(0, p + 3, S, 2);
      ctx.fillRect(p + 3, 0, 2, S);
      hctx.fillStyle = "#2c2c2c";
      hctx.fillRect(0, p, S, 3.5);
      hctx.fillRect(p, 0, 3.5, S);
      rctx.fillStyle = "#f2f2f2";
      rctx.fillRect(0, p, S, 4);
      rctx.fillRect(p, 0, 4, S);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.2),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind === "window_glass") {
    // Photorealistic deep dark-navy architectural glass with recessed interior room shadow,
    // subtle blinds, warm desk-lamp bounce, sharp angled sky specular reflection & fine 6-over-6 muntins!
    const grad = ctx.createLinearGradient(0, 0, S * 0.35, S);
    grad.addColorStop(0.0, "#0b1622");
    grad.addColorStop(0.38, "#16293d");
    grad.addColorStop(0.72, "#1c3247");
    grad.addColorStop(1.0, "#0c141e");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Subtle recessed window-reveal interior shadow frame
    ctx.strokeStyle = "rgba(5,8,12,0.72)";
    ctx.lineWidth = 22;
    ctx.strokeRect(11, 11, S - 22, S - 22);

    // Subtle realistic Venetian blinds on top 28% + soft warm interior study bounce
    ctx.fillStyle = "rgba(220,214,198,0.16)";
    for (let y = 20; y < S * 0.30; y += 13) {
      ctx.fillRect(18, y, S - 36, 5);
    }
    const warmGlow = ctx.createRadialGradient(S * 0.52, S * 0.66, 12, S * 0.52, S * 0.66, S * 0.44);
    warmGlow.addColorStop(0, "rgba(255,204,136,0.22)");
    warmGlow.addColorStop(1, "rgba(255,204,136,0.0)");
    ctx.fillStyle = warmGlow;
    ctx.fillRect(0, 0, S, S);

    // Crisp diagonal sunlit sky reflection streak across glass panes
    ctx.fillStyle = "rgba(185,220,252,0.20)";
    ctx.beginPath();
    ctx.moveTo(0, S * 0.14);
    ctx.lineTo(S * 0.62, 0);
    ctx.lineTo(S * 0.88, 0);
    ctx.lineTo(0, S * 0.40);
    ctx.closePath();
    ctx.fill();

    // Fine authentic Georgian 6-over-6 sash meeting rail & slender muntin bars
    ctx.fillStyle = "rgba(232,229,220,0.76)";
    ctx.fillRect(0, S * 0.485, S, S * 0.032);
    ctx.fillStyle = "rgba(232,229,220,0.44)";
    ctx.fillRect(S * 0.33, 0, S * 0.015, S);
    ctx.fillRect(S * 0.66, 0, S * 0.015, S);
    ctx.fillRect(0, S * 0.24, S, S * 0.013);
    ctx.fillRect(0, S * 0.74, S, S * 0.013);

    return { map: finalizeColorTex(diffC), normalMap: null, roughnessMap: null };
  }

  if (kind === "ctx_facade_garage") {
    // Authentic Cambridge/Allston multi-level precast concrete parking garage (Soldiers Field Park, Broadway, 808 Memorial, Harvard Sq!)
    ctx.fillStyle = "#b8b4ac"; ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = "#c8c8c8"; hctx.fillRect(0, 0, S, S);
    rctx.fillStyle = "#dcdcdc"; rctx.fillRect(0, 0, S, S);
    const rows = 4, rh = S / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // Thick precast concrete deck spandrel beam + bumper rail
      ctx.fillStyle = "#bdb9b0";
      ctx.fillRect(0, y, S, 46);
      ctx.fillStyle = "#cfcbc2";
      ctx.fillRect(0, y, S, 8);
      ctx.fillStyle = "#8f8b82";
      ctx.fillRect(0, y + 40, S, 6);
      // Deep shadowed open-air parking deck slot
      const g = ctx.createLinearGradient(0, y + 46, 0, y + rh);
      g.addColorStop(0.0, "#14181e");
      g.addColorStop(0.55, "#232a33");
      g.addColorStop(1.0, "#383e46");
      ctx.fillStyle = g;
      ctx.fillRect(0, y + 46, S, rh - 46);
      // Warm interior garage fluorescent light strip glow along ceiling
      ctx.fillStyle = "rgba(255,244,210,0.22)";
      ctx.fillRect(0, y + 48, S, 6);
      // Precast vertical concrete piers + dark safety cable rails
      for (let col = 0; col < 4; col++) {
        const px = col * 128;
        ctx.fillStyle = "#ada9a0";
        ctx.fillRect(px, y, 22, rh);
        hctx.fillStyle = "#eaeaea";
        hctx.fillRect(px, y, 22, rh);
      }
      ctx.fillStyle = "rgba(32,36,42,0.75)";
      ctx.fillRect(0, y + rh - 24, S, 4);
      ctx.fillRect(0, y + rh - 12, S, 4);
      hctx.fillStyle = "#e8e8e8"; hctx.fillRect(0, y, S, 46);
      hctx.fillStyle = "#181818"; hctx.fillRect(22, y + 46, 106, rh - 46);
      hctx.fillRect(150, y + 46, 106, rh - 46);
      hctx.fillRect(278, y + 46, 106, rh - 46);
      hctx.fillRect(406, y + 46, 106, rh - 46);
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 2.8),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  if (kind.startsWith("ctx_facade_")) {
    // Multi-Style Cambridge/Allston Context Facade Library (11 distinct real-footage regional materials!):
    const isModern = kind === "ctx_facade_modern";
    const isWarm = kind === "ctx_facade_warm";
    const isDarkBrick = kind === "ctx_facade_brick_dark";
    const isBuffBrick = kind === "ctx_facade_brick_buff";
    const isBrownstone = kind === "ctx_facade_brownstone";
    const isClapSage = kind === "ctx_facade_clap_sage";
    const isClapCream = kind === "ctx_facade_clap_cream";
    const isClapDove = kind === "ctx_facade_clap_dove";
    const isClapYellow = kind === "ctx_facade_clap_yellow";
    const isShingle = kind === "ctx_facade_shingle";
    const isWoodRes = isClapSage || isClapCream || isClapDove || isClapYellow || isShingle;

    if (isModern) {
      ctx.fillStyle = "#8d969f"; ctx.fillRect(0, 0, S, S);
      hctx.fillStyle = "#d8d8d8"; hctx.fillRect(0, 0, S, S);
      rctx.fillStyle = "#a8a8a8"; rctx.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 16) {
        const sh = (hash2(1, y, 911) - 0.5) * 14;
        ctx.fillStyle = sh > 0 ? "rgba(255,255,255,0.05)" : "rgba(18,24,32,0.06)";
        ctx.fillRect(0, y, S, 15);
      }
    } else if (isShingle) {
      // Weathered New England cedar shingle residential siding (Cambridge/Brattle/Allston!)
      ctx.fillStyle = "#7c7064"; ctx.fillRect(0, 0, S, S);
      hctx.fillStyle = "#484848"; hctx.fillRect(0, 0, S, S);
      rctx.fillStyle = "#e6e6e6"; rctx.fillRect(0, 0, S, S);
      const rows = 28, rh = S / rows;
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -12, col = 0;
        while (x < S + 24) {
          const bw = 18 + Math.round(hash2(col, r, 991) * 16);
          const n = hash2(col, r, 997);
          const rr = Math.round(146 + (n - 0.5) * 34);
          const gg = Math.round(132 + (n - 0.5) * 28);
          const bb = Math.round(116 + (n - 0.5) * 24);
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x + 1, r * rh + 1, bw - 2, rh - 2.5);
          hctx.fillStyle = "#d6d6d6";
          hctx.fillRect(x + 1, r * rh + 1, bw - 2, rh - 3);
          x += bw; col++;
        }
      }
    } else if (isWoodRes) {
      // Painted horizontal wood clapboard New England houses & triple-deckers (sage, cream, dove-grey, colonial yellow!)
      const baseRGB = isClapSage ? [136, 156, 138] : (isClapDove ? [168, 178, 186] : (isClapYellow ? [232, 206, 122] : [224, 216, 194]));
      const strips = 32, sh = S / strips;
      rctx.fillStyle = "#dedede"; rctx.fillRect(0, 0, S, S);
      for (let r = 0; r < strips; r++) {
        const y = r * sh;
        const n = (hash2(3, r, 961) - 0.5) * 12;
        ctx.fillStyle = `rgb(${Math.round(baseRGB[0] + n)},${Math.round(baseRGB[1] + n)},${Math.round(baseRGB[2] + n)})`;
        ctx.fillRect(0, y, S, sh - 2);
        ctx.fillStyle = "rgba(20,22,20,0.34)";
        ctx.fillRect(0, y + sh - 2, S, 2);
        hctx.fillStyle = "#dfdfdf"; hctx.fillRect(0, y, S, sh - 2.5);
        hctx.fillStyle = "#343434"; hctx.fillRect(0, y + sh - 2.5, S, 2.5);
      }
    } else if (isWarm || isBrownstone) {
      // Cream limestone/terracotta OR deep Boston chocolate brownstone ashlar courses!
      ctx.fillStyle = isBrownstone ? "#563b32" : "#968c7e"; ctx.fillRect(0, 0, S, S);
      hctx.fillStyle = "#6a6a6a"; hctx.fillRect(0, 0, S, S);
      rctx.fillStyle = "#dcdcdc"; rctx.fillRect(0, 0, S, S);
      const bh = 22, bw = 64;
      for (let y = 0; y < S; y += bh) {
        const off = ((y / bh) % 2) * 32;
        for (let x = -bw; x < S + bw; x += bw) {
          const n = hash2(x, y, isBrownstone ? 928 : 922);
          if (isBrownstone) {
            const rr = Math.round(112 + (n - 0.5) * 26);
            const gg = Math.round(74 + (n - 0.5) * 18);
            const bb = Math.round(62 + (n - 0.5) * 16);
            ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          } else {
            const v = Math.round(204 + (n - 0.5) * 26);
            ctx.fillStyle = `rgb(${v},${v - 10},${v - 24})`;
          }
          ctx.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 2.5);
          hctx.fillStyle = `rgb(${195 + Math.round(n * 30)},${195 + Math.round(n * 30)},${195 + Math.round(n * 30)})`;
          hctx.fillRect(x + off + 2, y + 2, bw - 4, bh - 3.5);
        }
      }
    } else {
      // Fine-scale authentic Cambridge brickwork (26 courses per floor = real ~7.5cm bricks, ZERO giant LEGO blocks!):
      ctx.fillStyle = isBuffBrick ? "#c4b698" : (isDarkBrick ? "#756a64" : "#8a7e72");
      ctx.fillRect(0, 0, S, S);
      hctx.fillStyle = "#a2a2a2"; hctx.fillRect(0, 0, S, S);
      rctx.fillStyle = "#e2e2e2"; rctx.fillRect(0, 0, S, S);
      const bh = 5;
      for (let r = 0; r < S / bh; r++) {
        let x = (r % 2) ? -7 : 0;
        let col = 0;
        while (x < S + 16) {
          const bw = isBuffBrick ? 18 : ((col % 2 === 1) ? 8 : 16);
          const n = hash2(col, r, isBuffBrick ? 977 : (isDarkBrick ? 967 : 933));
          const dark = (!isBuffBrick && col % 2 === 1 && n > 0.45) ? (isDarkBrick ? -34 : -22) : 0;
          let rr, gg, bb;
          if (isBuffBrick) {
            rr = Math.round(196 + (n - 0.5) * 32);
            gg = Math.round(166 + (n - 0.5) * 26);
            bb = Math.round(112 + (n - 0.5) * 22);
          } else if (isDarkBrick) {
            rr = Math.max(66, Math.round(112 + (n - 0.5) * 34 + dark));
            gg = Math.max(38, Math.round(58 + (n - 0.5) * 20 + dark * 0.6));
            bb = Math.max(36, Math.round(56 + (n - 0.5) * 18 + dark * 0.5));
          } else {
            rr = Math.max(92, Math.min(185, Math.round(142 + (n - 0.5) * 34 + dark)));
            gg = Math.max(42, Math.min(96, Math.round(68 + (hash2(col, r, 941) - 0.5) * 22 + dark * 0.6)));
            bb = Math.max(36, Math.min(82, Math.round(56 + (hash2(col, r, 953) - 0.5) * 18 + dark * 0.5)));
          }
          ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
          ctx.fillRect(x + 0.6, r * bh + 0.6, bw - 1.2, bh - 1.1);
          hctx.fillStyle = `rgb(${152 + Math.round(n * 22)},${152 + Math.round(n * 22)},${152 + Math.round(n * 22)})`;
          hctx.fillRect(x + 0.7, r * bh + 0.7, bw - 1.4, bh - 1.3);
          x += bw; col++;
        }
      }
    }

    // 4 storeys x 4 bays per 512px tile with refined, proportional historic/modern architectural windows!
    const rows = 4, cols = 4;
    const rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      // Architectural limestone beltcourse / dark aluminum floor spandrel (omitted on wood-frame residential homes!)
      if (!isWoodRes) {
        ctx.fillStyle = isModern ? "#4a535e" : "#cfc7ba";
        ctx.fillRect(0, r * rh, S, isModern ? 24 : 7);
        hctx.fillStyle = "#f2f2f2";
        hctx.fillRect(0, r * rh, S, isModern ? 24 : 7);
        ctx.fillStyle = "rgba(18,16,14,0.28)";
        ctx.fillRect(0, r * rh + (isModern ? 24 : 7), S, 4);
      }

      for (let col = 0; col < cols; col++) {
        const seed = hash2(col, r, isModern ? 910 : (isWarm ? 920 : 930));
        const wx = col * cw + (isModern ? 8 : 28);
        const wy = r * rh + (isModern ? 28 : 28);
        const ww = cw - (isModern ? 16 : 56);
        const wh = rh - (isModern ? 34 : 46);

        // Deep architectural window reveal shadow
        ctx.fillStyle = "rgba(18,16,14,0.68)";
        ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

        // Thin crisp window sash frame (dark bronze on modern, crisp white on wood residential, weathered cream on masonry!)
        ctx.fillStyle = isModern ? "#2c343d" : (isWoodRes ? "#f4f2ec" : "#d9d2c5");
        ctx.fillRect(wx - 3.5, wy - 3.5, ww + 7, wh + 7);

        if (isWoodRes) {
          // Classic New England louvered wooden shutters flanking residential windows (`ref_corridor_brattle_houses.jpg`!)
          const shutCol = (isClapYellow || isClapCream) ? "#1f3025" : "#242a32";
          ctx.fillStyle = shutCol;
          ctx.fillRect(wx - 17, wy - 2, 12, wh + 4);
          ctx.fillRect(wx + ww + 5, wy - 2, 12, wh + 4);
          ctx.fillStyle = "#f4f2ec";
          ctx.fillRect(wx - 6, wy - 9, ww + 12, 6);
          ctx.fillRect(wx - 5, wy + wh + 3, ww + 10, 5);
        } else if (!isModern) {
          // Chiseled limestone flat-arch lintel with subtle keystone + projecting window sill!
          ctx.fillStyle = "#d4ccc0";
          ctx.fillRect(wx - 6, wy - 12, ww + 12, 9);
          ctx.fillStyle = "#e0d8cc";
          ctx.fillRect(wx + ww * 0.5 - 6, wy - 14, 12, 11); // keystone
          ctx.fillStyle = "#c8bfb2";
          ctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 6);
          ctx.fillStyle = "rgba(18,16,14,0.34)";
          ctx.fillRect(wx - 5, wy + wh + 8, ww + 10, 3);
          hctx.fillStyle = "#f8f8f8";
          hctx.fillRect(wx - 6, wy - 12, ww + 12, 9);
          hctx.fillRect(wx - 5, wy + wh + 2, ww + 10, 6);
        }

        // Deep photorealistic dark charcoal-navy reflective glass (NEVER flat sky-blue paint!)
        const g = ctx.createLinearGradient(wx, wy, wx + ww * 0.4, wy + wh);
        if (seed > 0.76) {
          // Warm cozy sunlit / desk-lamp interior room depth
          g.addColorStop(0.0, "#1d2936");
          g.addColorStop(0.45, "#6b5d47");
          g.addColorStop(0.85, "#423a2e");
          g.addColorStop(1.0, "#1c1f24");
        } else {
          // Deep dark architectural glass catching subtle angled sky reflection
          g.addColorStop(0.0, "#142230");
          g.addColorStop(0.42, "#243b52");
          g.addColorStop(0.75, "#19293a");
          g.addColorStop(1.0, "#0f1924");
        }
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);

        // Subtle crisp angled sky specular reflection streak on glass
        ctx.fillStyle = "rgba(185,212,238,0.16)";
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh * 0.12);
        ctx.lineTo(wx + ww * 0.65, wy);
        ctx.lineTo(wx + ww * 0.88, wy);
        ctx.lineTo(wx, wy + wh * 0.36);
        ctx.closePath();
        ctx.fill();

        // Varied interior venetian blinds / shades
        if (seed > 0.32 && seed < 0.76) {
          const blindH = wh * (0.18 + (seed - 0.32) * 0.75);
          ctx.fillStyle = "rgba(218,214,204,0.28)";
          ctx.fillRect(wx + 2, wy + 2, ww - 4, blindH);
          ctx.fillStyle = "rgba(25,28,32,0.18)";
          for (let by = wy + 6; by < wy + blindH; by += 5) {
            ctx.fillRect(wx + 2, by, ww - 4, 1.5);
          }
        }

        // Ultra-thin refined window muntins / modern vertical mullions
        ctx.fillStyle = isModern ? "#2c343d" : "#dbd4c8";
        if (isModern) {
          ctx.fillRect(wx + ww * 0.33, wy, 2.5, wh);
          ctx.fillRect(wx + ww * 0.66, wy, 2.5, wh);
          ctx.fillRect(wx, wy + wh * 0.68, ww, 2);
        } else {
          ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
          ctx.fillRect(wx, wy + wh * 0.5 - 1.5, ww, 3);
        }

        // Deep recessed height in normal map + low glossy roughness in roughness map!
        hctx.fillStyle = "#1c1c1c"; hctx.fillRect(wx, wy, ww, wh);
        rctx.fillStyle = "#1e1e1e"; rctx.fillRect(wx, wy, ww, wh);
      }
    }
    return {
      map: finalizeColorTex(diffC),
      normalMap: heightCanvasToNormalTexture(hC, 1.35),
      roughnessMap: finalizeDataTex(rC),
    };
  }

  return { map: null, normalMap: null, roughnessMap: null };
}

/**
 * Generates a crisp 512x512 alpha-cutout botanical New England elm/maple leaf-cluster sprite
 * so trees have true dappled foliage silhouettes and cast real leaf-dappled shadows (ZERO lollipops!).
 */
export function buildBotanicalFoliageTexture(season = "summer") {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, S, S);

  // Inner subtle twig skeleton
  ctx.strokeStyle = "#3c2e22";
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(S * 0.5, S * 0.88); ctx.lineTo(S * 0.5, S * 0.28); ctx.stroke();
  ctx.lineWidth = 4;
  for (const [x1, y1, x2, y2] of [
    [0.5, 0.72, 0.24, 0.48], [0.5, 0.68, 0.76, 0.46],
    [0.5, 0.50, 0.28, 0.26], [0.5, 0.48, 0.72, 0.25],
  ]) {
    ctx.beginPath(); ctx.moveTo(x1 * S, y1 * S); ctx.lineTo(x2 * S, y2 * S); ctx.stroke();
  }

  const palettes = {
    summer: ["#1e3b17", "#274a1e", "#325c24", "#3f6e2c", "#508034", "#669440"],
    autumn: ["#6e2812", "#8f3816", "#b2501c", "#cf7222", "#e2982a", "#5c3b1a"],
    crimson: ["#5c1816", "#7d221c", "#9e2e22", "#bf4624", "#d66828", "#4a2416"],
  };
  const pal = palettes[season] || palettes.summer;

  // Paint 220 layered organic serrated elliptical leaves clustered around the bough
  for (let i = 0; i < 220; i++) {
    const a = hash2(i, 1, 777) * Math.PI * 2;
    const rad = Math.sqrt(hash2(i, 2, 777)) * (S * 0.39);
    const lx = S * 0.5 + Math.cos(a) * rad;
    const ly = S * 0.48 + Math.sin(a) * rad * 0.92;
    const lw = 16 + hash2(i, 3, 777) * 24;
    const lh = 9 + hash2(i, 4, 777) * 14;
    const rot = hash2(i, 5, 777) * Math.PI * 2;
    // Darker inner leaves, brighter sunlit outer leaves for natural 3D volume!
    const distFrac = rad / (S * 0.39);
    const colIdx = Math.min(pal.length - 1, Math.floor((distFrac * 0.65 + hash2(i, 6, 777) * 0.45) * pal.length));
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = pal[colIdx];
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle sunlit leaf vein highlight
    ctx.strokeStyle = "rgba(255,255,220,0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-lw * 0.7, 0); ctx.lineTo(lw * 0.7, 0); ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a physical Rayleigh/Mie Atmospheric Skydome Mesh with glowing solar disc
 * and volumetric-style lit cumulus clouds (GTA V sunny Boston afternoon sky!).
 */
export function createAtmosphericSkyDome() {
  const geo = new THREE.SphereGeometry(3900, 48, 28);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.45, 0.68, 0.55).normalize() },
      uTime: { value: 0.0 },
      uWarmth: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uWarmth;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 6; i++) {
          v += a * noise(p);
          p = p * 2.03 + vec2(1.7, 9.2);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = max(0.0, dir.y);

        // Rich photographic New England afternoon sky: deep cobalt-cerulean zenith -> soft luminous horizon scatter!
        vec3 zenithDay = vec3(0.09, 0.34, 0.78);
        vec3 midDay = vec3(0.32, 0.60, 0.90);
        vec3 horizonDay = vec3(0.76, 0.88, 0.97);
        vec3 zenithWarm = vec3(0.18, 0.28, 0.58);
        vec3 horizonWarm = vec3(0.96, 0.68, 0.46);

        vec3 zenith = mix(zenithDay, zenithWarm, uWarmth);
        vec3 horizon = mix(horizonDay, horizonWarm, uWarmth);
        vec3 sky = mix(horizon, mix(midDay, zenith, pow(y, 0.72)), pow(y, 0.42));

        // Mie forward scattering golden aureole & luminous solar disc
        vec3 sunN = normalize(uSunDir);
        float sunCos = max(0.0, dot(dir, sunN));
        vec3 sunCol = mix(vec3(1.0, 0.96, 0.88), vec3(1.0, 0.70, 0.38), uWarmth);
        sky += sunCol * pow(sunCos, 6.0) * 0.18;
        sky += sunCol * pow(sunCos, 32.0) * 0.24;
        sky += sunCol * smoothstep(0.9975, 0.9994, sunCos) * 1.65;

        // Multi-layer sunlit Boston fair-weather cumulus clouds + high wispy cirrus visible down to low horizon!
        if (dir.y > 0.012) {
          float horizonFade = smoothstep(0.012, 0.11, dir.y);
          // Layer 1: High-altitude wispy cirrus streaks
          vec2 uvHigh = dir.xz / (dir.y + 0.28) * 0.95 + vec2(uTime * 0.002, -uTime * 0.001);
          float cir = fbm(uvHigh * vec2(1.8, 0.75));
          float cirMask = smoothstep(0.56, 0.80, cir) * horizonFade * 0.34;
          sky = mix(sky, mix(vec3(0.95, 0.97, 1.0), vec3(1.0, 0.88, 0.76), uWarmth), cirMask);

          // Layer 2: Volumetric sunlit New England fair-weather cumulus clouds with self-shadowed bases!
          vec2 uvCum = dir.xz / (dir.y + 0.17) * 1.15 + vec2(uTime * 0.0045, uTime * 0.0018);
          float n1 = fbm(uvCum);
          float n2 = fbm(uvCum * 2.1 + vec2(4.2, -2.7));
          float density = n1 * 0.78 + n2 * 0.22;
          float cloudMask = smoothstep(0.49, 0.72, density) * horizonFade;
          float nSun = fbm(uvCum + sunN.xz * 0.11);
          float rimLight = clamp(0.54 + (n1 - nSun) * 3.1 + pow(sunCos, 3.0) * 0.28, 0.18, 1.0);
          vec3 cloudShadow = mix(vec3(0.52, 0.64, 0.79), vec3(0.56, 0.44, 0.44), uWarmth);
          vec3 cloudLit = mix(vec3(1.0, 0.99, 0.97), vec3(1.0, 0.86, 0.70), uWarmth);
          vec3 cloudCol = mix(cloudShadow, cloudLit, rimLight);
          sky = mix(sky, cloudCol, cloudMask * 0.86);
        }

        // Soft aerial horizon mist below y=0 matching distant metropolitan ground haze
        if (dir.y < 0.0) {
          sky = mix(horizon, vec3(0.42, 0.49, 0.50), min(1.0, -dir.y * 4.5));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
