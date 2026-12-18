/**
 * js/photoVerifier.js — Crowdsourced Photo Upload + Google Maps Coordinate Verification,
 * EXIF GPS Extractor, Multi-Signal Conflict Detector, Auto-Recheck Sweep, and
 * Survey-Protected 3D Asset Refinement & Extension Engine.
 *
 * Implements the Survey Protection & Consistency Verification principles of arXiv:2612.07444
 * (Sec. 3.1/A.1 quality filtering & Appendix A.2 survey protection rule).
 */

const STORAGE_KEY = "boston_twin_contributions_v1";

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointInPoly2D(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = (zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

/**
 * Pure-JS JPEG EXIF APP1 GPS & Compass Direction parser (zero dependencies).
 */
export function parseJpegExifGps(arrayBuffer) {
  try {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return null;
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        const len = view.getUint16(offset, false);
        const start = offset + 2;
        if (
          view.getUint8(start) === 0x45 && view.getUint8(start + 1) === 0x78 &&
          view.getUint8(start + 2) === 0x69 && view.getUint8(start + 3) === 0x66
        ) {
          const tiff = start + 6;
          const little = view.getUint16(tiff, false) === 0x4949;
          const ifd0Off = tiff + view.getUint32(tiff + 4, little);
          const entries = view.getUint16(ifd0Off, little);
          let gpsOff = null;
          for (let i = 0; i < entries; i++) {
            const e = ifd0Off + 2 + i * 12;
            const tag = view.getUint16(e, little);
            if (tag === 0x8825) {
              gpsOff = tiff + view.getUint32(e + 8, little);
              break;
            }
          }
          if (!gpsOff || gpsOff + 2 >= view.byteLength) return null;
          const gEntries = view.getUint16(gpsOff, little);
          let latRef = "N", lonRef = "W", latVals = null, lonVals = null, heading = null;
          const readRat = (pos) => {
            const num = view.getUint32(pos, little);
            const den = view.getUint32(pos + 4, little) || 1;
            return num / den;
          };
          for (let i = 0; i < gEntries; i++) {
            const e = gpsOff + 2 + i * 12;
            const tag = view.getUint16(e, little);
            const valOff = tiff + view.getUint32(e + 8, little);
            if (tag === 1) latRef = String.fromCharCode(view.getUint8(e + 8));
            else if (tag === 3) lonRef = String.fromCharCode(view.getUint8(e + 8));
            else if (tag === 2 && valOff + 24 <= view.byteLength) {
              latVals = [readRat(valOff), readRat(valOff + 8), readRat(valOff + 16)];
            } else if (tag === 4 && valOff + 24 <= view.byteLength) {
              lonVals = [readRat(valOff), readRat(valOff + 8), readRat(valOff + 16)];
            } else if (tag === 17 && valOff + 8 <= view.byteLength) {
              heading = readRat(valOff);
            }
          }
          if (latVals && lonVals) {
            let lat = latVals[0] + latVals[1] / 60 + latVals[2] / 3600;
            let lon = lonVals[0] + lonVals[1] / 60 + lonVals[2] / 3600;
            if (latRef === "S") lat = -lat;
            if (lonRef === "W") lon = -lon;
            return { lat, lon, heading };
          }
        }
        offset += len;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        const size = view.getUint16(offset, false);
        offset += size;
      }
    }
  } catch (_) {
    return null;
  }
  return null;
}

/**
 * Parse Google Maps URL or raw lat, lon text.
 */
export function parseGoogleMapsCoords(rawText) {
  if (!rawText) return null;
  const s = rawText.trim();
  // Pattern 1: @lat,lon
  let m = s.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lon: parseFloat(m[2]) };
  // Pattern 2: !3dlat!4dlon
  m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lon: parseFloat(m[2]) };
  // Pattern 3: q=lat,lon or ll=lat,lon
  m = s.match(/[?&](?:q|ll|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lon: parseFloat(m[2]) };
  // Pattern 4: plain "42.36312, -71.12636"
  m = s.match(/(-?\d+\.\d+)\s*[, ]\s*(-?\d+\.\d+)/);
  if (m) return { lat: parseFloat(m[1]), lon: parseFloat(m[2]) };
  return null;
}

/**
 * Analyze visual statistics of a 240x160 canvas (facade dominant color, sky fraction,
 * green foliage occlusion fraction, brightness/glare, vertical structural edge density).
 */
function analyzeCanvasVisuals(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const w = canvas.width, h = canvas.height;
  const data = ctx.getImageData(0, 0, w, h).data;

  let skyPx = 0, topTotal = 0;
  let greenPx = 0, totalPx = w * h;
  let lumSum = 0;
  let facR = 0, facG = 0, facB = 0, facN = 0;

  // Center-lower facade sampling box: x in [20%..80%], y in [38%..84%]
  const x0 = Math.floor(w * 0.2), x1 = Math.floor(w * 0.8);
  const y0 = Math.floor(h * 0.38), y1 = Math.floor(h * 0.84);
  const yTopLim = Math.floor(h * 0.34);

  let edgeSum = 0, edgeN = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumSum += lum;
      const [hue, sat, val] = rgbToHsv(r, g, b);

      // Sky detection in upper third
      if (y < yTopLim) {
        topTotal++;
        const isBlueSky = hue >= 185 && hue <= 245 && sat >= 0.14 && val >= 0.45;
        const isBrightOvercast = sat < 0.16 && val > 0.72;
        if (isBlueSky || isBrightOvercast) skyPx++;
      }

      // Foliage occlusion detection
      if (hue >= 68 && hue <= 165 && sat > 0.22 && val > 0.14 && val < 0.78) {
        greenPx++;
      }

      // Facade ROI average (excluding sky & foreground lawn/foliage so masonry chromaticity stays accurate!)
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        const isSky = hue >= 190 && hue <= 240 && sat > 0.2 && val > 0.65;
        const isGrass = hue >= 68 && hue <= 165 && sat > 0.22 && val > 0.14 && val < 0.78;
        if (!isSky && !isGrass) {
          facR += r; facG += g; facB += b; facN++;
        }
        if (x + 1 < x1) {
          const j = (y * w + (x + 1)) * 4;
          const lumNext = (0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]) / 255;
          edgeSum += Math.abs(lumNext - lum);
          edgeN++;
        }
      }
    }
  }

  const avgR = facN > 0 ? facR / facN : 128;
  const avgG = facN > 0 ? facG / facN : 128;
  const avgB = facN > 0 ? facB / facN : 128;
  const [facH, facS, facV] = rgbToHsv(avgR, avgG, avgB);

  return {
    facadeRGB: [Math.round(avgR), Math.round(avgG), Math.round(avgB)],
    facadeHex: "#" + [avgR, avgG, avgB].map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""),
    facadeHSV: [facH, facS, facV],
    skyRatio: topTotal > 0 ? skyPx / topTotal : 0,
    foliageRatio: greenPx / totalPx,
    meanLum: lumSum / totalPx,
    verticalEdgeDensity: edgeN > 0 ? edgeSum / edgeN : 0,
  };
}

export class PhotoVerificationEngine {
  constructor(manifest, hooks) {
    this.manifest = manifest;
    this.hooks = hooks; // { captureTwinPose(lat, lon, azimuthDeg, mode, targetCanvas), onApplyPatch(patch), onPinUpdate(lat,lon,az,status), onFlyTo(lat,lon,az) }
    this.currentImage = null;       // HTMLImageElement or HTMLCanvasElement
    this.currentExif = null;        // { lat, lon, heading } | null
    this.currentFilename = "";
    this.lastReport = null;
    this.contributions = this._loadContributions();

    this._bindUI();
    this._renderContribList();
  }

  _loadContributions() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch (_) {
      return [];
    }
  }

  _saveContributions() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.contributions));
    } catch (_) {}
  }

  latLonToXZ(lat, lon) {
    const o = this.manifest.origin;
    return [(lon - o.lon) * o.meters_per_deg_lon, -(lat - o.lat) * o.meters_per_deg_lat];
  }

  setCoordinatesFromMap(lat, lon) {
    document.getElementById("pin-lat").value = lat.toFixed(5);
    document.getElementById("pin-lon").value = lon.toFixed(5);
    document.getElementById("gmaps-url").value = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    const az = Number(document.getElementById("pin-azimuth").value || 180);
    this.hooks.onPinUpdate?.(lat, lon, az, "neutral");
  }

  _bindUI() {
    const urlIn = document.getElementById("gmaps-url");
    const latIn = document.getElementById("pin-lat");
    const lonIn = document.getElementById("pin-lon");
    const azIn = document.getElementById("pin-azimuth");
    const fileIn = document.getElementById("photo-input");

    urlIn.addEventListener("input", () => {
      const parsed = parseGoogleMapsCoords(urlIn.value);
      if (parsed) {
        latIn.value = parsed.lat.toFixed(5);
        lonIn.value = parsed.lon.toFixed(5);
        this.hooks.onPinUpdate?.(parsed.lat, parsed.lon, Number(azIn.value), "neutral");
      }
    });

    const syncPin = () => {
      const lat = parseFloat(latIn.value);
      const lon = parseFloat(lonIn.value);
      const az = Number(azIn.value);
      document.getElementById("val-az").textContent = `${az}°`;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        this.hooks.onPinUpdate?.(lat, lon, az, "neutral");
      }
    };
    latIn.addEventListener("change", syncPin);
    lonIn.addEventListener("change", syncPin);
    azIn.addEventListener("input", syncPin);

    fileIn.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      this.currentFilename = file.name;
      const buf = await file.arrayBuffer();
      this.currentExif = parseJpegExifGps(buf);

      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        this.currentImage = img;
        let msg = `<strong>Loaded: ${file.name}</strong>`;
        if (this.currentExif) {
          msg += `<br/>EXIF GPS detected: ${this.currentExif.lat.toFixed(5)}, ${this.currentExif.lon.toFixed(5)}`;
          if (!urlIn.value.trim()) {
            latIn.value = this.currentExif.lat.toFixed(5);
            lonIn.value = this.currentExif.lon.toFixed(5);
            if (this.currentExif.heading != null) {
              azIn.value = Math.round(this.currentExif.heading) % 360;
              document.getElementById("val-az").textContent = `${azIn.value}°`;
            }
            syncPin();
          }
        } else {
          msg += `<br/>No EXIF GPS embedded — using pinned Google Maps coordinate.`;
        }
        document.getElementById("dropzone-label").innerHTML = msg;
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });

    document.getElementById("btn-run-verify").addEventListener("click", () => this.runVerification());
    document.getElementById("btn-fly-pin").addEventListener("click", () => {
      const lat = parseFloat(latIn.value);
      const lon = parseFloat(lonIn.value);
      const az = Number(azIn.value);
      if (Number.isFinite(lat) && Number.isFinite(lon)) this.hooks.onFlyTo?.(lat, lon, az);
    });
    document.getElementById("btn-recheck").addEventListener("click", () => this.runAutoRecheckSweep());
    document.getElementById("btn-apply-patch").addEventListener("click", () => this.applyCurrentPatch());
    document.getElementById("btn-export-patch").addEventListener("click", () => this.downloadPatchJson());

    // One-click built-in demo tests for immediate end-to-end verification
    document.getElementById("demo-refine").addEventListener("click", () => this.loadDemoScenario("refine_hbs"));
    document.getElementById("demo-extend").addEventListener("click", () => this.loadDemoScenario("extend_allston"));
    document.getElementById("demo-conflict").addEventListener("click", () => this.loadDemoScenario("conflict_mismatch"));
  }

  /**
   * Generate a realistic test photograph canvas + optional simulated EXIF GPS to demonstrate
   * all 3 pipeline behaviors: Verified Refinement, Verified Extension, and Conflict Warning!
   */
  loadDemoScenario(kind) {
    const c = document.createElement("canvas");
    c.width = 240; c.height = 160;
    const ctx = c.getContext("2d");

    if (kind === "refine_hbs") {
      // Sunny daytime photo of red-brick Neo-Georgian Baker Library facade at HBS
      const sky = ctx.createLinearGradient(0, 0, 0, 56);
      sky.addColorStop(0, "#4c89d4"); sky.addColorStop(1, "#9cc7f2");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, 240, 58);
      // Warm Georgian brick facade + white portico columns + slate roof
      ctx.fillStyle = "#3a4048"; ctx.fillRect(18, 42, 204, 16);
      ctx.fillStyle = "#9d4635"; ctx.fillRect(18, 56, 204, 86);
      ctx.fillStyle = "#eae4d6"; ctx.fillRect(72, 54, 96, 8);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = "#efeae0"; ctx.fillRect(78 + i * 16, 62, 6, 78);
      }
      ctx.fillStyle = "#2b3f54";
      for (let r = 0; r < 3; r++) {
        for (let k = 0; k < 3; k++) {
          ctx.fillRect(26 + k * 14, 66 + r * 22, 8, 13);
          ctx.fillRect(178 + k * 14, 66 + r * 22, 8, 13);
        }
      }
      ctx.fillStyle = "#5c8c4a"; ctx.fillRect(0, 142, 240, 18);

      this.currentImage = c;
      this.currentFilename = "hbs_baker_library_north_facade.jpg";
      this.currentExif = { lat: 42.36695, lon: -71.12285, heading: 176 };
      document.getElementById("pin-lat").value = "42.36692";
      document.getElementById("pin-lon").value = "-71.12282";
      document.getElementById("gmaps-url").value = "https://www.google.com/maps/@42.36692,-71.12282,19z";
      document.getElementById("pin-azimuth").value = "175";
      document.getElementById("val-az").textContent = "175°";
      document.getElementById("pin-mode").value = "exterior";
      document.getElementById("pin-levels").value = "4";
      document.getElementById("pin-note").value = "Warm red brick patina + 6-column North portico";
      document.getElementById("dropzone-label").innerHTML = "<strong>Demo Photo: Baker Library HBS (EXIF matched)</strong>";
    } else if (kind === "extend_allston") {
      // Modern light-terracotta & glass pavilion on an open Allston lot south-east of SEC
      const sky = ctx.createLinearGradient(0, 0, 0, 62);
      sky.addColorStop(0, "#4f8ed8"); sky.addColorStop(1, "#b4d6f5");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, 240, 64);
      ctx.fillStyle = "#c9b8a3"; ctx.fillRect(36, 62, 168, 78);
      ctx.fillStyle = "#6ca4c8";
      ctx.fillRect(46, 72, 148, 22);
      ctx.fillRect(46, 102, 148, 28);
      ctx.fillStyle = "#7a7d82"; ctx.fillRect(0, 140, 240, 20);

      this.currentImage = c;
      this.currentFilename = "allston_western_ave_pavilion.jpg";
      this.currentExif = { lat: 42.36368, lon: -71.12438, heading: 210 };
      document.getElementById("pin-lat").value = "42.36365";
      document.getElementById("pin-lon").value = "-71.12435";
      document.getElementById("gmaps-url").value = "https://www.google.com/maps/@42.36365,-71.12435,19z";
      document.getElementById("pin-azimuth").value = "210";
      document.getElementById("val-az").textContent = "210°";
      document.getElementById("pin-mode").value = "extension";
      document.getElementById("pin-levels").value = "3";
      document.getElementById("pin-note").value = "New Allston research annex near SEC plaza";
      document.getElementById("dropzone-label").innerHTML = "<strong>Demo Photo: Unmapped Allston Annex (EXIF matched)</strong>";
    } else {
      // CONFLICT SCENARIO: Indoor dark neon-blue interior photo pinned to Harvard Yard Widener Exterior,
      // WITH EXIF GPS 480m away at Charles River + contradictory 14-storey claim!
      ctx.fillStyle = "#121622"; ctx.fillRect(0, 0, 240, 160);
      ctx.fillStyle = "#183b6e"; ctx.fillRect(20, 28, 200, 100);
      ctx.fillStyle = "#29c76f"; ctx.fillRect(0, 70, 95, 90); // heavy green occlusion
      ctx.fillStyle = "#00c8ff"; ctx.fillRect(130, 48, 66, 44); // neon indoor display

      this.currentImage = c;
      this.currentFilename = "mismatched_indoor_neon_photo.jpg";
      this.currentExif = { lat: 42.36920, lon: -71.12100, heading: 45 }; // 480m away from Widener!
      document.getElementById("pin-lat").value = "42.37346";
      document.getElementById("pin-lon").value = "-71.11649";
      document.getElementById("gmaps-url").value = "https://www.google.com/maps/@42.37346,-71.11649,19z";
      document.getElementById("pin-azimuth").value = "180";
      document.getElementById("val-az").textContent = "180°";
      document.getElementById("pin-mode").value = "exterior";
      document.getElementById("pin-levels").value = "14"; // Widener is 5 levels!
      document.getElementById("pin-note").value = "Claims 14-story blue glass tower at Widener";
      document.getElementById("dropzone-label").innerHTML = "<strong>Demo Photo: Conflicting Photo + EXIF Mismatch</strong>";
    }

    this.runVerification();
  }

  _findNearestBuildingAndWater(x, z) {
    let best = null;
    let bestDist = Infinity;
    let insideBuilding = null;

    for (const b of this.manifest.buildings) {
      const dx = x - b.centroid_xz[0];
      const dz = z - b.centroid_xz[1];
      const dCenter = Math.hypot(dx, dz);
      // Approximate edge distance using footprint radius
      const approxR = Math.sqrt((b.area_m2 || 200) / Math.PI);
      const dEdge = Math.max(0, dCenter - approxR);
      if (b.footprint_xz && b.footprint_xz.length >= 3 && pointInPoly2D(x, z, b.footprint_xz)) {
        insideBuilding = b;
        best = b;
        bestDist = 0;
        break;
      }
      if (dEdge < bestDist) {
        bestDist = dEdge;
        best = b;
      }
    }

    let inWater = false;
    for (const wpoly of (this.manifest.map_overlay?.waters || [])) {
      if (wpoly.length >= 3 && pointInPoly2D(x, z, wpoly)) {
        inWater = true;
        break;
      }
    }
    return { nearest: best, distM: bestDist, insideBuilding, inWater };
  }

  _evaluatePose(lat, lon, azimuthDeg, mode, obsLevels, note) {
    const o = this.manifest.origin;
    const bbox = o.bbox;
    const [x, z] = this.latLonToXZ(lat, lon);

    // Draw uploaded photo into cmp-upload
    const upCanvas = document.getElementById("cmp-upload");
    const upCtx = upCanvas.getContext("2d");
    upCtx.fillStyle = "#101722";
    upCtx.fillRect(0, 0, upCanvas.width, upCanvas.height);
    if (this.currentImage) {
      upCtx.drawImage(this.currentImage, 0, 0, upCanvas.width, upCanvas.height);
    }

    // Render live 3D twin view at (lat, lon, azimuthDeg)
    const twinCanvas = document.getElementById("cmp-twin");
    this.hooks.captureTwinPose?.(lat, lon, azimuthDeg, mode, twinCanvas);

    const upStats = analyzeCanvasVisuals(upCanvas);
    const twinStats = analyzeCanvasVisuals(twinCanvas);
    const geo = this._findNearestBuildingAndWater(x, z);

    const checks = [];
    let score = 100;
    let conflicts = 0;
    let warnings = 0;
    const feedbackLines = [];

    // 1. Geo-Bounds & Target Footprint / Water Check
    const inBounds = lat >= bbox.south - 0.0005 && lat <= bbox.north + 0.0005 && lon >= bbox.west - 0.0005 && lon <= bbox.east + 0.0005;
    let actionType = "REFINE";
    let targetBuilding = geo.nearest;

    if (!inBounds) {
      conflicts++; score -= 45;
      checks.push({
        name: "1. Corridor Geo-Bounds",
        status: "CONFLICT",
        msg: `Pin (${lat.toFixed(5)}, ${lon.toFixed(5)}) is outside the Cambridge–Allston Harvard corridor.`,
      });
      feedbackLines.push("Move the Google Maps pin inside the Cambridge–Allston corridor (42.361–42.377°N, -71.129 to -71.113°W).");
    } else if (geo.inWater && mode !== "interior") {
      conflicts++; score -= 40;
      checks.push({
        name: "1. Geo-Footprint & Water Guard",
        status: "CONFLICT",
        msg: `Coordinate lands inside the Charles River water polygon — cannot place/refine building here.`,
      });
      feedbackLines.push("Pinned coordinate falls in the Charles River. Shift the pin onto the Cambridge or Allston riverbank.");
    } else if (mode === "extension" && geo.distM >= 14) {
      actionType = "EXTEND";
      targetBuilding = null;
      checks.push({
        name: "1. Unmapped Lot Extension Check",
        status: "PASS",
        msg: `Clear buildable lot (${geo.distM.toFixed(1)} m from nearest building ${geo.nearest?.name || ""}). Eligible to EXTEND twin.`,
      });
    } else if (geo.distM <= 36 && geo.nearest) {
      actionType = "REFINE";
      checks.push({
        name: "1. Building Footprint Match",
        status: "PASS",
        msg: `Matched to "${geo.nearest.name}" (${geo.distM.toFixed(1)} m edge distance, ${geo.nearest.district.toUpperCase()}).`,
      });
    } else {
      actionType = "EXTEND";
      targetBuilding = null;
      checks.push({
        name: "1. Unmapped Area Detected",
        status: "PASS",
        msg: `No surveyed building within 36 m (nearest is ${geo.distM.toFixed(0)} m away). Proposing new asset EXTENSION.`,
      });
    }

    // 2. EXIF GPS vs. Google Maps Pin Consistency
    if (this.currentExif) {
      const driftM = haversineMeters(lat, lon, this.currentExif.lat, this.currentExif.lon);
      if (driftM <= 35) {
        checks.push({
          name: "2. EXIF GPS vs. Google Maps Pin",
          status: "PASS",
          msg: `EXIF GPS agrees within ${driftM.toFixed(1)} m of pinned Google Maps location.`,
        });
      } else if (driftM <= 120) {
        warnings++; score -= 18;
        checks.push({
          name: "2. EXIF GPS vs. Google Maps Pin",
          status: "WARN",
          msg: `Photo EXIF GPS is ${driftM.toFixed(0)} m from pinned location — verify street vantage point.`,
        });
        feedbackLines.push(`EXIF GPS offset is ${driftM.toFixed(0)} m. Confirm whether you pinned the building target instead of the camera standing spot.`);
      } else {
        conflicts++; score -= 35;
        checks.push({
          name: "2. EXIF GPS vs. Google Maps Pin",
          status: "CONFLICT",
          msg: `Severe GPS contradiction: EXIF says (${this.currentExif.lat.toFixed(5)}, ${this.currentExif.lon.toFixed(5)}), ${driftM.toFixed(0)} m away!`,
        });
        feedbackLines.push(`CONFLICT: Embedded EXIF GPS is ${driftM.toFixed(0)} m away from your Google Maps pin. Re-pin to the photo's actual location or upload a photo taken at this site.`);
      }
    } else {
      checks.push({
        name: "2. EXIF GPS Metadata",
        status: "PASS",
        msg: "No EXIF GPS embedded (stripped by web/messenger). Relying on visual twin cross-check.",
      });
    }

    // 3. Visual Facade Material & Chromatic Consistency vs Live 3D Twin Render
    // Normalize illumination so shaded North facades (e.g. Baker Library / Widener North portico)
    // compare accurately by material chromaticity rather than raw shadow darkness!
    const [r1, g1, b1] = upStats.facadeRGB;
    const [r2, g2, b2] = twinStats.facadeRGB;
    const norm1 = Math.max(1, r1 + g1 + b1);
    const norm2 = Math.max(1, r2 + g2 + b2);
    const chromDist = Math.hypot((r1 / norm1 - r2 / norm2) * 255, (g1 / norm1 - g2 / norm2) * 255, (b1 / norm1 - b2 / norm2) * 255);
    const rgbDist = Math.hypot(r1 - r2, g1 - g2, b1 - b2);
    const hueDiffRaw = Math.abs(upStats.facadeHSV[0] - twinStats.facadeHSV[0]);
    const hueDiff = Math.min(hueDiffRaw, 360 - hueDiffRaw);

    if (actionType === "EXTEND") {
      checks.push({
        name: "3. New Structure Facade Extraction",
        status: "PASS",
        msg: `Extracted dominant facade swatch ${upStats.facadeHex} (edge score ${(upStats.verticalEdgeDensity * 100).toFixed(1)}) for new 3D asset.`,
      });
    } else if (chromDist <= 48 || rgbDist <= 95 || (hueDiff <= 48 && chromDist <= 60)) {
      checks.push({
        name: "3. Facade Color / Material Cross-Check",
        status: "PASS",
        msg: `Uploaded facade (${upStats.facadeHex}) matches 3D twin chromaticity (${twinStats.facadeHex}, ΔChroma=${chromDist.toFixed(0)}).`,
      });
    } else if (chromDist <= 72) {
      warnings++; score -= 18;
      checks.push({
        name: "3. Facade Color / Material Cross-Check",
        status: "WARN",
        msg: `Noticeable facade tone shift: photo ${upStats.facadeHex} vs twin ${twinStats.facadeHex} (ΔChroma=${chromDist.toFixed(0)}).`,
      });
      feedbackLines.push("Facade appearance differs moderately from the current 3D view. Try Auto-Recheck (±45° Azimuth Sweep) to check neighboring facades or lighting.");
    } else {
      conflicts++; score -= 28;
      checks.push({
        name: "3. Facade Color / Material Cross-Check",
        status: "CONFLICT",
        msg: `Major material mismatch: photo ${upStats.facadeHex} contradicts 3D twin ${twinStats.facadeHex} (ΔChroma=${chromDist.toFixed(0)}).`,
      });
      feedbackLines.push(`Facade color/material strongly contradicts "${targetBuilding?.name}". Double-check camera heading or building identity.`);
    }

    // 4. Storey / Structural Height Consistency (Survey Protection)
    if (obsLevels && targetBuilding) {
      const surveyLv = targetBuilding.levels || 3;
      const diffLv = Math.abs(obsLevels - surveyLv);
      if (diffLv <= 1) {
        checks.push({
          name: "4. Storey Count vs. OSM Survey",
          status: "PASS",
          msg: `Observed ${obsLevels} storeys matches surveyed ${surveyLv} storeys (within ±1).`,
        });
      } else if (diffLv <= 3) {
        warnings++; score -= 14;
        checks.push({
          name: "4. Storey Count vs. OSM Survey",
          status: "WARN",
          msg: `Observed ${obsLevels} storeys vs. surveyed ${surveyLv} storeys — flagged for human/second-angle recheck.`,
        });
        feedbackLines.push(`Storey count differs by ${diffLv} floors from the surveyed record (${surveyLv}). Provide a wide street-level shot showing roofline + ground plinth.`);
      } else {
        conflicts++; score -= 30;
        checks.push({
          name: "4. Storey Count vs. OSM Survey",
          status: "CONFLICT",
          msg: `Hard height conflict: claimed ${obsLevels} storeys vs. surveyed ${surveyLv} storeys on "${targetBuilding.name}".`,
        });
        feedbackLines.push(`Survey Guard blocked overwriting ${surveyLv}-storey "${targetBuilding.name}" with ${obsLevels} storeys. Verify your pin coordinates.`);
      }
    } else {
      checks.push({
        name: "4. Silhouette & Sky-Horizon Check",
        status: "PASS",
        msg: `Sky horizon ratio ${(upStats.skyRatio * 100).toFixed(0)}% (twin: ${(twinStats.skyRatio * 100).toFixed(0)}%).`,
      });
    }

    // 5. Image Quality, Occlusion & Indoor-vs-Exterior Consistency (arXiv:2612.07444 Sec. 3.1/A.1)
    const isLikelyIndoorOrDark = upStats.meanLum < 0.24 || (mode === "exterior" && upStats.skyRatio < 0.04 && upStats.meanLum < 0.42);
    const heavyOcclusion = upStats.foliageRatio > 0.34;
    if (mode === "exterior" && isLikelyIndoorOrDark) {
      conflicts++; score -= 24;
      checks.push({
        name: "5. Exterior / Lighting Quality Filter",
        status: "CONFLICT",
        msg: `Photo appears indoor or severely underexposed (lum=${(upStats.meanLum * 100).toFixed(0)}%, sky=${(upStats.skyRatio * 100).toFixed(0)}%) for an Exterior submission.`,
      });
      feedbackLines.push("Switch Capture Mode to 'Interior (SEC)' if photographing indoors, or upload a daylight exterior shot.");
    } else if (heavyOcclusion) {
      warnings++; score -= 15;
      checks.push({
        name: "5. Foliage / Scaffolding Occlusion Filter",
        status: "WARN",
        msg: `Foreground foliage/clutter covers ${(upStats.foliageRatio * 100).toFixed(0)}% of frame — facade partially occluded.`,
      });
      feedbackLines.push("Heavy tree foliage detected in foreground. Step closer or shoot from a clear angle so architectural bays are unobstructed.");
    } else {
      checks.push({
        name: "5. Evidence Quality & Occlusion Filter",
        status: "PASS",
        msg: `Clear daylight visibility (lum=${(upStats.meanLum * 100).toFixed(0)}%, occlusion=${(upStats.foliageRatio * 100).toFixed(0)}%).`,
      });
    }

    // 6. Survey Protection Rule (arXiv:2612.07444 Appendix A.2)
    checks.push({
      name: "6. OSM Survey Protection Guard",
      status: conflicts > 0 ? "WARN" : "PASS",
      msg: conflicts > 0
        ? "Protected: Surveyed footprint & height locked until conflicts are resolved."
        : actionType === "EXTEND"
          ? "Safe Extension: Zero overlap with existing OSM surveyed zones."
          : "Safe Refinement: Non-destructive facade material/evidence patch preserves OSM footprint.",
    });

    score = Math.max(0, Math.min(100, Math.round(score)));
    const verdict = conflicts > 0 ? "CONFLICT" : (warnings > 0 ? "WARNING" : "VERIFIED");

    if (feedbackLines.length === 0) {
      feedbackLines.push(
        actionType === "EXTEND"
          ? `Ready to EXTEND the Cambridge–Allston twin with a new ${obsLevels || 3}-storey asset (${upStats.facadeHex}) at (${lat.toFixed(5)}, ${lon.toFixed(5)}).`
          : `All consistency checks passed! Ready to REFINE "${targetBuilding?.name}" with verified photo swatch (${upStats.facadeHex}) & geotagged evidence pin.`
      );
    }

    const patch = {
      id: `patch_${Date.now()}`,
      timestamp: new Date().toISOString(),
      verdict,
      score,
      action: actionType,
      target_building_id: targetBuilding?.id || null,
      target_building_name: targetBuilding?.name || "New Proposed Structure",
      lat,
      lon,
      xz: [Number(x.toFixed(2)), Number(z.toFixed(2))],
      azimuth_deg: azimuthDeg,
      mode,
      observed_levels: obsLevels || (targetBuilding?.levels || 3),
      extracted_facade_hex: upStats.facadeHex,
      note: note || (actionType === "EXTEND" ? "Crowdsourced extension" : "Crowdsourced facade refinement"),
      filename: this.currentFilename || "uploaded_photo.jpg",
      exif_gps: this.currentExif,
      checks,
    };

    return { verdict, score, conflicts, warnings, checks, feedbackLines, patch };
  }

  runVerification(overrideAzimuth = null) {
    if (!this.currentImage) {
      // If user clicked verify before picking a file, politely alert & suggest demo
      const box = document.getElementById("verify-result");
      box.classList.add("visible");
      document.getElementById("verdict-banner").className = "verdict-banner warn";
      document.getElementById("verdict-label").textContent = "NO PHOTO UPLOADED";
      document.getElementById("verdict-score").textContent = "Select Photo";
      document.getElementById("verdict-summary").textContent = "Upload a JPG/PNG photo above or click one of the 3 built-in Test scenarios to run verification.";
      document.getElementById("check-list").innerHTML = "";
      document.getElementById("feedback-box").textContent = "Tip: Click 'Test: Valid Refine (HBS)', 'Test: Extend New Lot', or 'Test: Conflict Warning' to test all pipelines immediately.";
      return null;
    }

    const lat = parseFloat(document.getElementById("pin-lat").value);
    const lon = parseFloat(document.getElementById("pin-lon").value);
    const az = overrideAzimuth != null ? overrideAzimuth : Number(document.getElementById("pin-azimuth").value || 180);
    const mode = document.getElementById("pin-mode").value;
    const lvVal = parseInt(document.getElementById("pin-levels").value, 10);
    const obsLevels = Number.isFinite(lvVal) && lvVal >= 1 ? lvVal : null;
    const note = document.getElementById("pin-note").value.trim();

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    const report = this._evaluatePose(lat, lon, az, mode, obsLevels, note);
    this.lastReport = report;
    this._renderReport(report);
    const stCode = report.verdict === "VERIFIED" ? "ok" : (report.verdict === "WARNING" ? "warn" : "err");
    this.hooks.onPinUpdate?.(lat, lon, az, stCode);
    return report;
  }

  /**
   * Interactive Recheck Loop: sweeps camera azimuth ±45° in 5 steps, re-renders the 3D twin
   * at each angle, and reports whether re-alignment resolves visual/azimuth warnings!
   */
  runAutoRecheckSweep() {
    if (!this.currentImage) return;
    const baseAz = Number(document.getElementById("pin-azimuth").value || 180);
    const offsets = [-45, -22, 0, 22, 45];
    let bestRep = null;
    let bestAz = baseAz;

    for (const off of offsets) {
      const testAz = (baseAz + off + 360) % 360;
      const rep = this.runVerification(testAz);
      if (rep && (!bestRep || rep.score > bestRep.score)) {
        bestRep = rep;
        bestAz = testAz;
      }
    }
    if (bestRep) {
      document.getElementById("pin-azimuth").value = String(bestAz);
      document.getElementById("val-az").textContent = `${bestAz}°`;
      this.runVerification(bestAz);
      const fb = document.getElementById("feedback-box");
      fb.innerHTML = `<strong>Auto-Recheck Complete:</strong> Tested 5 azimuth angles (${offsets.map((o) => `${(baseAz + o + 360) % 360}°`).join(", ")}). Best alignment found at <strong>${bestAz}°</strong> (Score ${bestRep.score}/100).<br/><br/>` + fb.innerHTML;
    }
  }

  _renderReport(rep) {
    const container = document.getElementById("verify-result");
    container.classList.add("visible");

    const banner = document.getElementById("verdict-banner");
    const cls = rep.verdict === "VERIFIED" ? "ok" : (rep.verdict === "WARNING" ? "warn" : "err");
    banner.className = `verdict-banner ${cls}`;

    const actionVerb = rep.patch.action === "EXTEND" ? "READY TO EXTEND" : "READY TO REFINE";
    document.getElementById("verdict-label").textContent =
      rep.verdict === "VERIFIED"
        ? `✓ VERIFIED · ${actionVerb}`
        : rep.verdict === "WARNING"
          ? `⚠ WARNING · RECHECK RECOMMENDED`
          : `✕ CONFLICT DETECTED · SURVEY GUARD HOLD`;

    document.getElementById("verdict-score").textContent = `Score ${rep.score}/100`;
    document.getElementById("verdict-summary").textContent =
      rep.verdict === "VERIFIED"
        ? `Target: ${rep.patch.target_building_name}. Zero conflicts — safe to apply directly to the 3D twin.`
        : rep.verdict === "WARNING"
          ? `${rep.warnings} warning signal(s) raised on ${rep.patch.target_building_name}. Run Auto-Recheck or review warnings before applying.`
          : `${rep.conflicts} hard conflict(s) detected on ${rep.patch.target_building_name}. Auto-apply is locked to protect surveyed geometry.`;

    const listEl = document.getElementById("check-list");
    listEl.innerHTML = rep.checks.map((c) => `
      <div class="check-item">
        <div>
          <div class="cname">${c.name}</div>
          <div class="cmsg">${c.msg}</div>
        </div>
        <span class="check-pill ${c.status}">${c.status}</span>
      </div>
    `).join("");

    document.getElementById("feedback-box").innerHTML =
      `<strong>System Feedback:</strong><br/>` + rep.feedbackLines.map((l) => `• ${l}`).join("<br/>");

    const applyBtn = document.getElementById("btn-apply-patch");
    if (rep.verdict === "CONFLICT") {
      applyBtn.textContent = "Log Conflict Ticket (Blocked)";
      applyBtn.className = "btn warn small";
    } else {
      applyBtn.textContent = rep.patch.action === "EXTEND" ? "Apply 3D Asset Extension" : "Apply 3D Facade Refinement";
      applyBtn.className = "btn ok small";
    }
    // Auto-scroll drawer smoothly so the side-by-side comparison, 6 checks & feedback are immediately visible!
    const drawerBody = document.querySelector("#photo-drawer .drawer-body");
    if (drawerBody) drawerBody.scrollTop = Math.max(0, container.offsetTop - 52);
  }

  async applyCurrentPatch() {
    if (!this.lastReport) return;
    const p = this.lastReport.patch;
    const isConflict = p.verdict === "CONFLICT";

    this.contributions.unshift(p);
    this._saveContributions();
    this._renderContribList();

    // Try syncing to local Python server.py if running (silent fallback on static GitHub Pages)
    try {
      await fetch("/api/contributions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
    } catch (_) {}

    if (!isConflict) {
      this.hooks.onApplyPatch?.(p);
      document.getElementById("feedback-box").innerHTML +=
        `<br/><br/><strong style="color:#7ef5ae;">✓ Applied live to 3D Twin!</strong> (${p.action} on ${p.target_building_name} · persisted to session log).`;
    } else {
      this.hooks.onApplyPatch?.(p); // Still drops a red conflict review marker on the 3D/2D map!
      document.getElementById("feedback-box").innerHTML +=
        `<br/><br/><strong style="color:#ffd480;">⚠ Logged to Conflict Review Queue.</strong> Surveyed building geometry was NOT overwritten; red conflict marker placed for review.`;
    }
  }

  downloadPatchJson() {
    if (!this.lastReport) return;
    const blob = new Blob([JSON.stringify(this.lastReport.patch, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${this.lastReport.patch.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  _renderContribList() {
    const countEl = document.getElementById("contrib-count");
    const listEl = document.getElementById("contrib-list");
    countEl.textContent = `${this.contributions.length} item${this.contributions.length === 1 ? "" : "s"}`;
    if (this.contributions.length === 0) {
      listEl.innerHTML = `<div style="font-size:11px;color:var(--text-muted);">No community contributions applied yet.</div>`;
      return;
    }
    listEl.innerHTML = this.contributions.slice(0, 8).map((c) => {
      const cls = c.verdict === "VERIFIED" ? "ok" : (c.verdict === "WARNING" ? "warn" : "err");
      return `
        <div class="log-entry">
          <div>
            <strong>${c.action}: ${c.target_building_name}</strong>
            <div style="color:var(--text-muted);font-size:10px;">(${c.lat.toFixed(5)}, ${c.lon.toFixed(5)}) · ${c.note}</div>
          </div>
          <span class="badge ${cls}">${c.verdict}</span>
        </div>
      `;
    }).join("");
  }
}

/**
 * Mounts a self-contained "Contribute Photo" modal on BOTH index.html (Full Map) and asset.html (3D Studio).
 * Extracts JPEG EXIF GPS/compass heading, auto-populates GPS + camera azimuth/pitch, runs multi-signal
 * conflict/quality verification + ±45° Auto-Recheck, and submits to /api/contributions with static fallback.
 */
export function mountContributePhotoUI(getContextFn, triggerSelector = "#btn-contribute-photo") {
  const triggerBtn = document.querySelector(triggerSelector);
  if (!triggerBtn || document.getElementById("contrib-photo-modal")) return;

  const style = document.createElement("style");
  style.textContent = `
    #contrib-photo-modal {
      position: fixed; inset: 0; z-index: 120; display: none; align-items: center; justify-content: center;
      background: rgba(6, 11, 22, 0.78); backdrop-filter: blur(8px); padding: 16px;
    }
    #contrib-photo-modal.open { display: flex; }
    .cp-card {
      width: min(640px, 100%); max-height: 90vh; overflow-y: auto;
      background: #0d1628; border: 1px solid rgba(110, 165, 240, 0.35); border-radius: 14px;
      color: #e6f0ff; box-shadow: 0 24px 72px rgba(0, 0, 0, 0.72); padding: 16px 18px;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .cp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .cp-head h2 { margin: 0; font-size: 15px; font-weight: 700; color: #f4f9ff; }
    .cp-close { background: transparent; border: 1px solid rgba(140,175,225,0.28); color: #cbdcf4; border-radius: 7px; padding: 3px 9px; cursor: pointer; font-size: 14px; }
    .cp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
    .cp-field label { display: block; font-size: 10.5px; color: #90a8c8; margin-bottom: 3px; font-weight: 600; }
    .cp-field input, .cp-field select, .cp-field textarea {
      width: 100%; padding: 6px 8px; border-radius: 7px; background: #132038; color: #eef5ff;
      border: 1px solid rgba(120,165,230,0.28); font-size: 11.5px;
    }
    .cp-preview-row { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; padding: 8px; border-radius: 8px; background: rgba(255,255,255,0.03); border: 1px solid rgba(120,165,230,0.18); }
    .cp-thumb { width: 108px; height: 74px; border-radius: 6px; object-fit: cover; background: #09101c; border: 1px solid rgba(120,165,230,0.2); flex-shrink: 0; }
    .cp-checks { display: flex; flex-direction: column; gap: 5px; margin: 10px 0; }
    .cp-chk { font-size: 11px; padding: 5px 8px; border-radius: 6px; background: rgba(255,255,255,0.04); display: flex; justify-content: space-between; gap: 8px; }
    .cp-tag { font-size: 9.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; flex-shrink: 0; }
    .cp-tag.PASS { background: rgba(56,211,153,0.2); color: #7ef5c6; }
    .cp-tag.WARN { background: rgba(245,195,91,0.22); color: #ffd984; }
    .cp-tag.CONFLICT { background: rgba(235,85,105,0.24); color: #ff9eaa; }
    .cp-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
    .cp-btn { padding: 6px 12px; border-radius: 7px; font-size: 11.5px; font-weight: 600; cursor: pointer; border: 1px solid rgba(130,175,235,0.3); background: rgba(255,255,255,0.06); color: #e2eeff; }
    .cp-btn.primary { background: #4da3ff; border-color: #4da3ff; color: #041122; }
    .cp-btn.ok { background: #38d399; border-color: #38d399; color: #042117; }
    .cp-btn.warn { background: #f5c35b; border-color: #f5c35b; color: #241602; }
  `;
  document.head.appendChild(style);

  const modal = document.createElement("div");
  modal.id = "contrib-photo-modal";
  modal.innerHTML = `
    <div class="cp-card">
      <div class="cp-head">
        <h2>Contribute Street Photo &amp; GPS Verification</h2>
        <button id="cp-close-btn" class="cp-close">&times;</button>
      </div>
      <div class="cp-preview-row">
        <img id="cp-thumb" class="cp-thumb" alt="Photo Preview" />
        <div style="flex:1;min-width:0;">
          <input id="cp-file" type="file" accept="image/*" style="font-size:11px;color:#cfe2fa;width:100%;" />
          <div id="cp-exif-info" style="font-size:10.5px;color:#93acd0;margin-top:5px;">
            Upload a street/interior photo (JPEG EXIF GPS &amp; compass extracted automatically).
          </div>
        </div>
      </div>
      <div class="cp-grid">
        <div class="cp-field" style="grid-column:span 2;">
          <label for="cp-target">Target Asset / Location</label>
          <select id="cp-target"></select>
        </div>
        <div class="cp-field">
          <label for="cp-lat">Google Maps Latitude</label>
          <input id="cp-lat" type="number" step="0.00001" />
        </div>
        <div class="cp-field">
          <label for="cp-lon">Google Maps Longitude</label>
          <input id="cp-lon" type="number" step="0.00001" />
        </div>
        <div class="cp-field">
          <label for="cp-az">Camera Azimuth (°)</label>
          <input id="cp-az" type="number" step="1" min="0" max="360" />
        </div>
        <div class="cp-field">
          <label for="cp-pitch">Camera Pitch (°)</label>
          <input id="cp-pitch" type="number" step="1" min="-89" max="89" />
        </div>
        <div class="cp-field">
          <label for="cp-mode">Capture Mode</label>
          <select id="cp-mode">
            <option value="exterior">Exterior Street View</option>
            <option value="interior">Interior Architecture</option>
          </select>
        </div>
        <div class="cp-field">
          <label for="cp-levels">Observed Storeys</label>
          <input id="cp-levels" type="number" min="1" max="30" step="1" value="3" />
        </div>
        <div class="cp-field" style="grid-column:span 2;">
          <label for="cp-note">Observation / Refinement Note</label>
          <input id="cp-note" type="text" placeholder="e.g., Updated signage, window bay proportions, brick color…" />
        </div>
      </div>
      <div id="cp-verdict-banner" style="font-size:12px;font-weight:700;padding:7px 10px;border-radius:8px;background:rgba(77,163,255,0.14);border:1px solid rgba(77,163,255,0.32);">
        Ready to verify uploaded photo against Harvard Square GPS survey &amp; 3D twin.
      </div>
      <div id="cp-checks" class="cp-checks"></div>
      <div class="cp-actions">
        <button id="cp-btn-verify" class="cp-btn primary">Run Consistency Check</button>
        <button id="cp-btn-recheck" class="cp-btn">Auto-Recheck (±45° Azimuth)</button>
        <button id="cp-btn-submit" class="cp-btn ok">Submit Contribution</button>
        <button id="cp-btn-download" class="cp-btn">Download JSON</button>
      </div>
      <div id="cp-status" style="font-size:11px;color:#9cc0ea;margin-top:8px;"></div>
    </div>
  `;
  document.body.appendChild(modal);

  let photoStats = null;
  let photoExif = null;
  let photoB64 = null;
  let filename = "street_photo.jpg";
  let lastPatch = null;
  let ctxCache = { buildings: [] };

  const elTarget = document.getElementById("cp-target");
  const elLat = document.getElementById("cp-lat");
  const elLon = document.getElementById("cp-lon");
  const elAz = document.getElementById("cp-az");
  const elPitch = document.getElementById("cp-pitch");
  const elMode = document.getElementById("cp-mode");
  const elLevels = document.getElementById("cp-levels");
  const elNote = document.getElementById("cp-note");
  const elExif = document.getElementById("cp-exif-info");
  const elThumb = document.getElementById("cp-thumb");
  const elBanner = document.getElementById("cp-verdict-banner");
  const elChecks = document.getElementById("cp-checks");
  const elStatus = document.getElementById("cp-status");

  function analyzeImageData(img) {
    const w = 160, h = 110;
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const c2 = cv.getContext("2d");
    c2.drawImage(img, 0, 0, w, h);
    const d = c2.getImageData(0, 0, w, h).data;
    let sumLum = 0, foliage = 0, sky = 0, fr = 0, fg = 0, fb = 0, fn = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        sumLum += lum;
        const [hue, sat] = rgbToHsv(r, g, b);
        if (y < h * 0.25 && ((sat < 0.28 && lum > 0.65) || (hue > 180 && hue < 245))) sky++;
        if (hue >= 70 && hue <= 165 && sat > 0.22 && lum < 0.72) foliage++;
        if (y > h * 0.28 && y < h * 0.75) { fr += r; fg += g; fb += b; fn++; }
      }
    }
    const n = w * h;
    const R = Math.round(fr / Math.max(1, fn));
    const G = Math.round(fg / Math.max(1, fn));
    const B = Math.round(fb / Math.max(1, fn));
    const facadeHex = `#${((1 << 24) + (R << 16) + (G << 8) + B).toString(16).slice(1)}`;
    // Compact JPEG <= 512px for clean JSON POST
    const scale = Math.min(1, 512 / Math.max(img.width || 512, img.height || 512));
    const sw = Math.max(32, Math.round((img.width || 320) * scale));
    const sh = Math.max(32, Math.round((img.height || 240) * scale));
    const sc = document.createElement("canvas");
    sc.width = sw; sc.height = sh;
    sc.getContext("2d").drawImage(img, 0, 0, sw, sh);
    photoB64 = sc.toDataURL("image/jpeg", 0.80);
    return { meanLum: sumLum / n, foliageRatio: foliage / n, skyRatio: sky / n, facadeHex };
  }

  function runVerification(azOverride = null) {
    const lat = parseFloat(elLat.value) || 42.37338;
    const lon = parseFloat(elLon.value) || -71.11898;
    const az = azOverride !== null ? azOverride : (parseFloat(elAz.value) || 0);
    const pitch = parseFloat(elPitch.value) || 0;
    const mode = elMode.value;
    const obsLv = parseInt(elLevels.value, 10) || 3;
    const targetId = elTarget.value;
    const bld = (ctxCache.buildings || []).find((b) => b.id === targetId) || null;
    const isExtend = targetId === "__EXTEND__";

    const checks = [];
    let conflicts = 0, warnings = 0, score = 100;

    if (!photoStats) {
      elBanner.textContent = "Please choose a photo file first to run image + EXIF conflict checks.";
      return null;
    }

    // 1. Coordinate Pin / Survey Lookup
    if (isExtend) {
      let overlap = null;
      for (const b of ctxCache.buildings || []) {
        if (b.lat && b.lon && haversineMeters(lat, lon, b.lat, b.lon) < 22) { overlap = b; break; }
      }
      if (overlap) {
        warnings++; score -= 18;
        checks.push({ name: "1. Empty-Lot Extension Check", status: "WARN", msg: `Pin sits within 22m of "${overlap.name}" — consider Refining it instead.` });
      } else {
        checks.push({ name: "1. Empty-Lot Extension Check", status: "PASS", msg: `Free parcel verified at (${lat.toFixed(5)}, ${lon.toFixed(5)}).` });
      }
    } else if (bld && bld.lat && bld.lon) {
      const distPin = haversineMeters(lat, lon, bld.lat, bld.lon);
      if (distPin > 140) {
        conflicts++; score -= 28;
        checks.push({ name: "1. Target Building GPS Match", status: "CONFLICT", msg: `Pin is ${Math.round(distPin)}m away from "${bld.name}".` });
      } else if (distPin > 55) {
        warnings++; score -= 12;
        checks.push({ name: "1. Target Building GPS Match", status: "WARN", msg: `Pin is ${Math.round(distPin)}m from center of "${bld.name}".` });
      } else {
        checks.push({ name: "1. Target Building GPS Match", status: "PASS", msg: `Aligned with "${bld.name}" (${Math.round(distPin)}m offset).` });
      }
    } else {
      checks.push({ name: "1. Target Asset Identity", status: "PASS", msg: `Targeting "${bld ? bld.name : targetId}".` });
    }

    // 2. EXIF GPS Consistency
    if (photoExif) {
      const exifD = haversineMeters(photoExif.lat, photoExif.lon, lat, lon);
      if (exifD > 350) {
        conflicts++; score -= 32;
        checks.push({ name: "2. EXIF GPS vs Pin Cross-Check", status: "CONFLICT", msg: `EXIF GPS is ${Math.round(exifD)}m from pin (>350m hard conflict).` });
      } else if (exifD > 120) {
        warnings++; score -= 16;
        checks.push({ name: "2. EXIF GPS vs Pin Cross-Check", status: "WARN", msg: `EXIF GPS differs by ${Math.round(exifD)}m (>120m warning).` });
      } else {
        checks.push({ name: "2. EXIF GPS vs Pin Cross-Check", status: "PASS", msg: `EXIF GPS matches pin within ${Math.round(exifD)}m.` });
      }
    } else {
      checks.push({ name: "2. EXIF GPS Metadata", status: "PASS", msg: `Manual Google Maps pin accepted (${lat.toFixed(5)}, ${lon.toFixed(5)}).` });
    }

    // 3. Facade Swatch & Image Quality / Occlusion
    if (mode === "exterior" && photoStats.meanLum < 0.24) {
      conflicts++; score -= 24;
      checks.push({ name: "3. Daylight & Exposure Filter", status: "CONFLICT", msg: `Dark/indoor lighting (${(photoStats.meanLum * 100).toFixed(0)}% lum) for Exterior submission.` });
    } else if (photoStats.foliageRatio > 0.34) {
      warnings++; score -= 15;
      checks.push({ name: "3. Occlusion & Foliage Filter", status: "WARN", msg: `${(photoStats.foliageRatio * 100).toFixed(0)}% foreground foliage occlusion; facade swatch ${photoStats.facadeHex}.` });
    } else {
      checks.push({ name: "3. Facade Quality & Swatch", status: "PASS", msg: `Clear visibility (${(photoStats.meanLum * 100).toFixed(0)}% lum), swatch ${photoStats.facadeHex}.` });
    }

    // 4. Storey Survey Guard
    if (bld && bld.levels && !isExtend) {
      const diff = Math.abs(obsLv - bld.levels);
      if (diff > 3) {
        conflicts++; score -= 28;
        checks.push({ name: "4. Survey Storey Protection", status: "CONFLICT", msg: `Claimed ${obsLv}F vs surveyed ${bld.levels}F on "${bld.name}".` });
      } else if (diff > 1) {
        warnings++; score -= 12;
        checks.push({ name: "4. Survey Storey Protection", status: "WARN", msg: `Claimed ${obsLv}F vs surveyed ${bld.levels}F (±${diff}F).` });
      } else {
        checks.push({ name: "4. Survey Storey Protection", status: "PASS", msg: `${obsLv}F consistent with surveyed ${bld.levels}F.` });
      }
    }

    score = Math.max(0, Math.min(100, score));
    const verdict = conflicts > 0 ? "CONFLICT" : (warnings > 0 ? "WARNING" : "VERIFIED");
    elBanner.textContent = `Verdict: ${verdict} (${score}/100) · Action: ${isExtend ? "EXTEND" : "REFINE"} · Azimuth ${Math.round(az)}°`;
    elBanner.style.background = verdict === "VERIFIED" ? "rgba(56,211,153,0.16)" : (verdict === "WARNING" ? "rgba(245,195,91,0.18)" : "rgba(235,85,105,0.20)");
    elChecks.innerHTML = checks.map((c) => `
      <div class="cp-chk">
        <span><strong>${c.name}:</strong> ${c.msg}</span>
        <span class="cp-tag ${c.status}">${c.status}</span>
      </div>
    `).join("");

    lastPatch = {
      id: `contrib_${Date.now()}`,
      timestamp: new Date().toISOString(),
      verdict,
      score,
      action: isExtend ? "EXTEND" : "REFINE",
      target_building_id: isExtend ? null : (bld?.id || targetId),
      target_building_name: isExtend ? "New Proposed Location" : (bld?.name || targetId),
      lat,
      lon,
      azimuth_deg: Math.round(az),
      pitch_deg: Math.round(pitch),
      camera_pos: ctxCache.cameraPos || null,
      mode,
      observed_levels: obsLv,
      extracted_facade_hex: photoStats.facadeHex,
      note: elNote.value.trim() || (isExtend ? "New crowdsourced extension" : "Crowdsourced facade refinement"),
      filename,
      exif_gps: photoExif,
      image_data_url: photoB64,
      checks,
    };
    return lastPatch;
  }

  triggerBtn.addEventListener("click", () => {
    ctxCache = getContextFn ? (getContextFn() || {}) : {};
    const list = ctxCache.buildings || [];
    elTarget.innerHTML = `<option value="__EXTEND__">+ Extend New Location (Empty Lot)</option>` +
      list.map((b) => `<option value="${b.id}">${b.name}</option>`).join("");
    const active = ctxCache.activeBuilding || list[0] || null;
    if (active) {
      elTarget.value = active.id;
      elLat.value = (active.lat || 42.37338).toFixed(5);
      elLon.value = (active.lon || -71.11898).toFixed(5);
      elLevels.value = String(active.levels || 3);
    } else {
      elLat.value = "42.37338";
      elLon.value = "-71.11898";
    }
    elAz.value = String(ctxCache.azimuthDeg ?? 0);
    elPitch.value = String(ctxCache.pitchDeg ?? -5);
    elStatus.textContent = "";
    modal.classList.add("open");
  });

  elTarget.addEventListener("change", () => {
    const b = (ctxCache.buildings || []).find((x) => x.id === elTarget.value);
    if (b) {
      if (b.lat) elLat.value = b.lat.toFixed(5);
      if (b.lon) elLon.value = b.lon.toFixed(5);
      if (b.levels) elLevels.value = String(b.levels);
    }
  });

  document.getElementById("cp-close-btn").addEventListener("click", () => modal.classList.remove("open"));
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.remove("open"); });

  document.getElementById("cp-file").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    filename = f.name;
    const ab = await f.arrayBuffer();
    photoExif = parseJpegExifGps(ab);
    if (photoExif) {
      elLat.value = photoExif.lat.toFixed(5);
      elLon.value = photoExif.lon.toFixed(5);
      if (photoExif.heading != null) elAz.value = String(Math.round(photoExif.heading));
      elExif.textContent = `EXIF GPS detected: (${photoExif.lat.toFixed(5)}, ${photoExif.lon.toFixed(5)})` +
        (photoExif.heading != null ? ` · Compass ${Math.round(photoExif.heading)}°` : "");
    } else {
      elExif.textContent = "No embedded EXIF GPS found — using Google Maps pin coordinates below.";
    }
    const url = URL.createObjectURL(new Blob([ab]));
    const img = new Image();
    img.onload = () => {
      elThumb.src = url;
      photoStats = analyzeImageData(img);
      runVerification();
    };
    img.src = url;
  });

  document.getElementById("cp-btn-verify").addEventListener("click", () => runVerification());
  document.getElementById("cp-btn-recheck").addEventListener("click", () => {
    const baseAz = parseFloat(elAz.value) || 0;
    let best = null;
    for (const d of [-45, 0, 45]) {
      const rep = runVerification((baseAz + d + 360) % 360);
      if (rep && (!best || rep.score > best.score)) best = rep;
    }
    if (best) {
      elAz.value = String(best.azimuth_deg);
      runVerification(best.azimuth_deg);
      elStatus.textContent = `Auto-Recheck swept ±45° and selected azimuth ${best.azimuth_deg}° (${best.verdict}, ${best.score}/100).`;
    }
  });

  document.getElementById("cp-btn-submit").addEventListener("click", async () => {
    const patch = runVerification();
    if (!patch) return;
    try {
      const prev = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      prev.unshift({ ...patch, image_data_url: undefined });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prev.slice(0, 20)));
    } catch (_) {}

    let synced = false;
    for (const endpoint of ["/api/contributions", "http://127.0.0.1:8787/api/contributions"]) {
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (resp.ok) {
          const j = await resp.json();
          elStatus.innerHTML = `<strong style="color:#7ef5c6;">✓ Queued on contribution server (${endpoint})</strong> · id=<code>${j.id || patch.id}</code> · server verdict=${j.server_verdict || patch.verdict}`;
          synced = true;
          break;
        }
      } catch (_) {}
    }
    if (!synced) {
      elStatus.innerHTML = `<strong style="color:#ffd984;">Saved locally (static web mode)</strong> · Server offline, click <em>Download JSON</em> to export contribution package.`;
    }
  });

  document.getElementById("cp-btn-download").addEventListener("click", () => {
    const patch = lastPatch || runVerification();
    if (!patch) return;
    const blob = new Blob([JSON.stringify(patch, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${patch.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
}
