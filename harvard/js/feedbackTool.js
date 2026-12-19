/**
 * js/feedbackTool.js — Interactive Visual Defect Feedback & Side-by-Side Comparison Tool
 *
 * Lets reviewers capture the current 3D viewport view, select/upload/paste a reference
 * photo, annotate BOTH images (circle, box, arrow, freehand pen, undo, clear), save
 * structured defect reports to localStorage (review queue), export an annotated
 * side-by-side comparison PNG + companion JSON, and open a pre-filled GitHub Issue.
 */

const STORAGE_KEY = "harvard_twin_feedback_v1";
const REPO_ISSUES_URL = "https://github.com/ShixuanGu/FreeCam/issues/new";

const CATEGORIES = [
  "Missing Detail",
  "Wrong Logo / Font Style",
  "Interior Layout Wrong",
  "Geometry / Proportions",
  "Texture / Material",
  "Building Overlap / Misalignment",
];

function loadQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function saveQueue(arr) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
  } catch (e) {
    console.warn("[FeedbackTool] localStorage save failed (quota?):", e);
  }
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function triggerDownload(url, filename) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
}

class AnnotCanvas {
  constructor(canvasEl, getTool, getColor) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext("2d");
    this.getTool = getTool;
    this.getColor = getColor;
    this.bgImage = null;
    this.shapes = [];
    this.activeShape = null;
    this.placeholder = "No image loaded";
    this._bind();
    this.render();
  }

  setPlaceholder(text) {
    this.placeholder = text;
    if (!this.bgImage) this.render();
  }

  async setImageSrc(src) {
    if (!src) {
      this.bgImage = null;
      this.shapes = [];
      this.render();
      return;
    }
    try {
      const img = await loadImage(src);
      this.bgImage = img;
      this.shapes = [];
      // Fit backing resolution cleanly to preserve sharpness up to 960px wide
      const maxW = 960;
      const maxH = 640;
      const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
      this.canvas.width = Math.max(320, Math.round(img.naturalWidth * scale));
      this.canvas.height = Math.max(240, Math.round(img.naturalHeight * scale));
      this.render();
    } catch (_) {
      this.bgImage = null;
      this.render();
    }
  }

  undo() {
    this.shapes.pop();
    this.render();
  }

  clearShapes() {
    this.shapes = [];
    this.render();
  }

  _canvasPoint(evt) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((evt.clientX - r.left) / Math.max(1, r.width)) * this.canvas.width,
      y: ((evt.clientY - r.top) / Math.max(1, r.height)) * this.canvas.height,
    };
  }

  _bind() {
    let down = false;
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.bgImage) return;
      down = true;
      this.canvas.setPointerCapture(e.pointerId);
      const p = this._canvasPoint(e);
      const tool = this.getTool();
      const color = this.getColor();
      if (tool === "pen") {
        this.activeShape = { tool, color, pts: [p] };
      } else {
        this.activeShape = { tool, color, x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      }
      this.render();
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!down || !this.activeShape) return;
      const p = this._canvasPoint(e);
      if (this.activeShape.tool === "pen") {
        this.activeShape.pts.push(p);
      } else {
        this.activeShape.x1 = p.x;
        this.activeShape.y1 = p.y;
      }
      this.render();
    });
    const finish = () => {
      if (!down) return;
      down = false;
      if (this.activeShape) {
        this.shapes.push(this.activeShape);
        this.activeShape = null;
        this.render();
      }
    };
    this.canvas.addEventListener("pointerup", finish);
    this.canvas.addEventListener("pointercancel", finish);
  }

  _drawShape(ctx, s) {
    const lw = Math.max(3, Math.round(this.canvas.width / 210));
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.65)";
    ctx.shadowBlur = 4;

    if (s.tool === "circle") {
      const cx = (s.x0 + s.x1) * 0.5;
      const cy = (s.y0 + s.y1) * 0.5;
      const rx = Math.max(6, Math.abs(s.x1 - s.x0) * 0.5);
      const ry = Math.max(6, Math.abs(s.y1 - s.y0) * 0.5);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.tool === "box") {
      ctx.strokeRect(
        Math.min(s.x0, s.x1),
        Math.min(s.y0, s.y1),
        Math.abs(s.x1 - s.x0),
        Math.abs(s.y1 - s.y0)
      );
    } else if (s.tool === "arrow") {
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.lineTo(s.x1, s.y1);
      ctx.stroke();
      const ang = Math.atan2(s.y1 - s.y0, s.x1 - s.x0);
      const head = lw * 4.2;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x1 - head * Math.cos(ang - 0.45), s.y1 - head * Math.sin(ang - 0.45));
      ctx.lineTo(s.x1 - head * Math.cos(ang + 0.45), s.y1 - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    } else if (s.tool === "pen" && s.pts && s.pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(s.pts[0].x, s.pts[0].y);
      for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  render() {
    const { width: w, height: h } = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#08101c";
    ctx.fillRect(0, 0, w, h);
    if (this.bgImage) {
      ctx.drawImage(this.bgImage, 0, 0, w, h);
    } else {
      ctx.fillStyle = "#7a95b8";
      ctx.font = "600 15px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.placeholder, w * 0.5, h * 0.5);
    }
    for (const s of this.shapes) this._drawShape(ctx, s);
    if (this.activeShape) this._drawShape(ctx, this.activeShape);
  }

  toDataURL(maxW = 900) {
    if (!this.bgImage) return null;
    if (this.canvas.width <= maxW) return this.canvas.toDataURL("image/png");
    const scale = maxW / this.canvas.width;
    const tmp = document.createElement("canvas");
    tmp.width = Math.round(this.canvas.width * scale);
    tmp.height = Math.round(this.canvas.height * scale);
    tmp.getContext("2d").drawImage(this.canvas, 0, 0, tmp.width, tmp.height);
    return tmp.toDataURL("image/png");
  }
}

function injectStyles() {
  if (document.getElementById("fb-tool-styles")) return;
  const st = document.createElement("style");
  st.id = "fb-tool-styles";
  st.textContent = `
    #fb-modal {
      position: fixed; inset: 0; z-index: 140; display: none;
      background: rgba(5, 10, 18, 0.90); backdrop-filter: blur(10px);
      align-items: center; justify-content: center; padding: 14px;
    }
    #fb-modal.open { display: flex; }
    .fb-shell {
      width: min(1320px, 97vw); max-height: 94vh;
      background: #0d1626; border: 1px solid rgba(94, 174, 255, 0.55); border-radius: 14px;
      display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 30px 90px rgba(0,0,0,0.8);
    }
    .fb-head {
      padding: 10px 14px; border-bottom: 1px solid rgba(132,168,222,0.24);
      display: flex; align-items: center; justify-content: space-between; gap: 10px; background: #09111f;
    }
    .fb-head h2 { font-size: 14px; color: #f2f7ff; margin: 0; }
    .fb-meta { font-size: 10.5px; color: #8eb4df; margin-top: 2px; }
    .fb-toolbar {
      padding: 7px 14px; border-bottom: 1px solid rgba(132,168,222,0.2);
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap; background: #0b1424;
    }
    .fb-tool-btn, .fb-col-btn {
      padding: 4px 8px; border-radius: 6px; border: 1px solid rgba(132,168,222,0.28);
      background: rgba(255,255,255,0.05); color: #dcebff; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .fb-tool-btn.active { background: #4da3ff; color: #051120; border-color: #4da3ff; }
    .fb-col-btn { width: 22px; height: 22px; padding: 0; border-radius: 50%; border-width: 2px; }
    .fb-col-btn.active { border-color: #fff; transform: scale(1.12); }
    .fb-body {
      padding: 10px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px;
    }
    .fb-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
    }
    @media (max-width: 900px) { .fb-grid { grid-template-columns: 1fr; } }
    .fb-pane {
      background: #0a1220; border: 1px solid rgba(132,168,222,0.24); border-radius: 10px;
      padding: 8px; display: flex; flex-direction: column; gap: 6px;
    }
    .fb-pane-head {
      display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
      font-size: 11px; font-weight: 700; color: #a9cbff;
    }
    .fb-canvas {
      width: 100%; height: 290px; object-fit: contain; border-radius: 7px;
      border: 1px solid rgba(132,168,222,0.25); background: #060b14; cursor: crosshair;
    }
    .fb-ref-strip {
      display: flex; gap: 5px; overflow-x: auto; padding-bottom: 3px; scrollbar-width: thin;
    }
    .fb-ref-thumb {
      width: 62px; height: 42px; flex-shrink: 0; object-fit: cover; border-radius: 5px;
      border: 2px solid transparent; cursor: pointer; opacity: 0.78;
    }
    .fb-ref-thumb:hover, .fb-ref-thumb.active { border-color: #4da3ff; opacity: 1; }
    .fb-form {
      display: grid; grid-template-columns: 240px 1fr; gap: 10px; align-items: start;
    }
    @media (max-width: 800px) { .fb-form { grid-template-columns: 1fr; } }
    .fb-select, .fb-textarea {
      width: 100%; padding: 7px 9px; border-radius: 7px;
      background: #070e1b; border: 1px solid rgba(132,168,222,0.3); color: #eef5ff; font-size: 11.5px;
    }
    .fb-textarea { min-height: 62px; resize: vertical; font-family: inherit; }
    .fb-actions {
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: space-between;
      padding: 9px 14px; border-top: 1px solid rgba(132,168,222,0.24); background: #09111f;
    }
    .fb-queue-wrap {
      border-top: 1px solid rgba(132,168,222,0.2); padding-top: 8px;
    }
    .fb-queue-list {
      display: flex; flex-direction: column; gap: 5px; max-height: 150px; overflow-y: auto; margin-top: 6px;
    }
    .fb-q-item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 5px 8px; border-radius: 6px; background: rgba(255,255,255,0.04);
      border: 1px solid rgba(132,168,222,0.18); font-size: 11px; color: #d5e6fc;
    }
    .fb-badge-cnt {
      display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px;
      padding: 0 4px; border-radius: 999px; background: #c83349; color: #fff; font-size: 9.5px; font-weight: 800;
      margin-left: 3px;
    }
    .fb-status-msg { font-size: 11px; color: #8ff8ce; font-weight: 600; }
  `;
  document.head.appendChild(st);
}

export function mountFeedbackTool(getContext) {
  injectStyles();
  const triggerBtn = document.getElementById("btn-feedback");
  if (!triggerBtn) return;

  const badgeEl = document.createElement("span");
  badgeEl.className = "fb-badge-cnt";
  badgeEl.style.display = "none";
  triggerBtn.appendChild(badgeEl);

  const updateBadge = () => {
    const n = loadQueue().length;
    badgeEl.textContent = String(n);
    badgeEl.style.display = n > 0 ? "inline-flex" : "none";
  };
  updateBadge();

  const modal = document.createElement("div");
  modal.id = "fb-modal";
  modal.innerHTML = `
    <div class="fb-shell">
      <div class="fb-head">
        <div>
          <h2>📝 Visual Defect Feedback &amp; Side-by-Side Comparison</h2>
          <div id="fb-meta" class="fb-meta">Asset context loading…</div>
        </div>
        <button id="fb-close" class="btn small">✕ Close</button>
      </div>
      <div class="fb-toolbar">
        <span style="font-size:10.5px;color:#93abc9;font-weight:700;">ANNOTATE:</span>
        <button class="fb-tool-btn active" data-tool="circle">⭕ Circle</button>
        <button class="fb-tool-btn" data-tool="box">▭ Box</button>
        <button class="fb-tool-btn" data-tool="arrow">➜ Arrow</button>
        <button class="fb-tool-btn" data-tool="pen">✏ Pen</button>
        <span style="width:8px;"></span>
        <button class="fb-col-btn active" data-color="#ff3b30" style="background:#ff3b30;" title="Red"></button>
        <button class="fb-col-btn" data-color="#ffd60a" style="background:#ffd60a;" title="Yellow"></button>
        <button class="fb-col-btn" data-color="#38bdf8" style="background:#38bdf8;" title="Cyan"></button>
        <span style="margin-left:auto;font-size:10.5px;color:#8ea9c9;">Tip: Press <b>Ctrl+V</b> anytime to paste a reference screenshot!</span>
      </div>
      <div class="fb-body">
        <div class="fb-grid">
          <div class="fb-pane">
            <div class="fb-pane-head">
              <span>1. 3D Asset View (Annotated)</span>
              <div style="display:flex;gap:4px;">
                <button id="fb-recap-3d" class="btn small">📸 Re-Capture</button>
                <button id="fb-up-3d" class="btn small">📁 Upload</button>
                <button id="fb-undo-3d" class="btn small">↩</button>
                <button id="fb-clr-3d" class="btn small">🗑</button>
                <input id="fb-file-3d" type="file" accept="image/*" style="display:none;" />
              </div>
            </div>
            <canvas id="fb-canvas-3d" class="fb-canvas" width="800" height="500"></canvas>
          </div>
          <div class="fb-pane">
            <div class="fb-pane-head">
              <span>2. Reference Photo (Annotated)</span>
              <div style="display:flex;gap:4px;">
                <button id="fb-up-ref" class="btn small">📁 Upload / Paste</button>
                <button id="fb-undo-ref" class="btn small">↩</button>
                <button id="fb-clr-ref" class="btn small">🗑</button>
                <input id="fb-file-ref" type="file" accept="image/*" style="display:none;" />
              </div>
            </div>
            <canvas id="fb-canvas-ref" class="fb-canvas" width="800" height="500"></canvas>
            <div id="fb-ref-strip" class="fb-ref-strip"></div>
          </div>
        </div>
        <div class="fb-form">
          <div>
            <label style="display:block;font-size:10.5px;color:#9dc0ea;font-weight:700;margin-bottom:4px;">Defect Category</label>
            <select id="fb-category" class="fb-select">
              ${CATEGORIES.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join("")}
            </select>
          </div>
          <div>
            <label style="display:block;font-size:10.5px;color:#9dc0ea;font-weight:700;margin-bottom:4px;">What is missing or wrong? (Point out details circled above)</label>
            <textarea id="fb-notes" class="fb-textarea" placeholder="Example: Missing circular hanging sign on roof overhang; font on fascia should be condensed serif matching official website…"></textarea>
          </div>
        </div>
        <div class="fb-queue-wrap" id="fb-queue-wrap" style="display:none;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:10.5px;font-weight:700;color:#8ebeff;text-transform:uppercase;">Saved Review Queue (<span id="fb-q-cnt">0</span>)</span>
            <button id="fb-export-queue" class="btn small">⬇ Export Queue JSON</button>
          </div>
          <div id="fb-queue-list" class="fb-queue-list"></div>
        </div>
      </div>
      <div class="fb-actions">
        <span id="fb-status" class="fb-status-msg"></span>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          <button id="fb-save-queue" class="btn small">💾 Save to Review Queue</button>
          <button id="fb-download-comp" class="btn primary small">⬇ Download Comparison PNG + JSON</button>
          <button id="fb-submit-gh" class="btn warn small">🐙 Submit GitHub Issue</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let currentTool = "circle";
  let currentColor = "#ff3b30";
  let activeCtx = null;
  let selectedRefLabel = "";
  let selectedRefUrl = "";

  const canvas3d = new AnnotCanvas(
    modal.querySelector("#fb-canvas-3d"),
    () => currentTool,
    () => currentColor
  );
  const canvasRef = new AnnotCanvas(
    modal.querySelector("#fb-canvas-ref"),
    () => currentTool,
    () => currentColor
  );
  canvasRef.setPlaceholder("Pick a reference thumbnail below, Upload, or press Ctrl+V");

  const setStatus = (msg) => {
    modal.querySelector("#fb-status").textContent = msg;
    if (msg) setTimeout(() => {
      if (modal.querySelector("#fb-status").textContent === msg) {
        modal.querySelector("#fb-status").textContent = "";
      }
    }, 3500);
  };

  const renderQueue = () => {
    const q = loadQueue();
    const wrap = modal.querySelector("#fb-queue-wrap");
    const list = modal.querySelector("#fb-queue-list");
    modal.querySelector("#fb-q-cnt").textContent = String(q.length);
    wrap.style.display = q.length ? "block" : "none";
    list.innerHTML = q
      .map((item, idx) => `
        <div class="fb-q-item">
          <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
            <strong>${item.review_num != null ? `#${item.review_num} ` : ""}${escHtml(item.asset_name)}</strong>
            <span style="color:#ffd984;">[${escHtml(item.category)}]</span>
            <span style="color:#9cb5d6;">${escHtml((item.notes || "").slice(0, 75))}</span>
          </div>
          <button class="btn small fb-del-q" data-idx="${idx}" style="padding:2px 6px;font-size:10px;">✕</button>
        </div>`)
      .join("");
    list.querySelectorAll(".fb-del-q").forEach((b) => {
      b.addEventListener("click", () => {
        const arr = loadQueue();
        arr.splice(Number(b.dataset.idx), 1);
        saveQueue(arr);
        updateBadge();
        renderQueue();
      });
    });
  };

  const buildReportObj = (includeImages = false) => {
    const c = activeCtx || getContext();
    const obj = {
      id: `fb_${Date.now()}`,
      timestamp: new Date().toISOString(),
      review_num: c.reviewNum ?? null,
      asset_id: c.assetId || "",
      asset_name: c.assetName || "",
      category: modal.querySelector("#fb-category").value,
      notes: modal.querySelector("#fb-notes").value.trim(),
      reference_label: selectedRefLabel,
      reference_url: selectedRefUrl,
      camera: {
        pos: c.cameraPos,
        target: c.cameraTarget,
        fov: c.fov,
        slice_y: c.sliceY,
        glass_xray: c.glassXray,
      },
      shapes_3d_count: canvas3d.shapes.length,
      shapes_ref_count: canvasRef.shapes.length,
    };
    if (includeImages) {
      obj.image_3d_png = canvas3d.toDataURL(720);
      obj.image_ref_png = canvasRef.toDataURL(720);
    }
    return obj;
  };

  const buildCompositeCanvas = () => {
    const c = activeCtx || getContext();
    const panelW = 760;
    const panelH = 480;
    const headerH = 74;
    const footerH = 66;
    const out = document.createElement("canvas");
    out.width = panelW * 2 + 30;
    out.height = headerH + panelH + footerH;
    const ctx = out.getContext("2d");

    ctx.fillStyle = "#0b1322";
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.fillStyle = "#f2f7ff";
    ctx.font = "bold 20px -apple-system, BlinkMacSystemFont, sans-serif";
    const title = `${c.reviewNum != null ? `#${c.reviewNum} · ` : ""}${c.assetName || c.assetId}  [${modal.querySelector("#fb-category").value}]`;
    ctx.fillText(title, 18, 30);

    ctx.fillStyle = "#93b8e8";
    ctx.font = "13px ui-monospace, Consolas, monospace";
    const meta = `id=${c.assetId} | cam=(${(c.cameraPos || []).join(",")}) | tgt=(${(c.cameraTarget || []).join(",")}) | slice=${c.sliceY ?? "OFF"} | ${new Date().toISOString()}`;
    ctx.fillText(meta, 18, 54);

    // Draw Left (3D) & Right (Ref)
    const drawFit = (srcCanvas, x, y, w, h, label) => {
      ctx.fillStyle = "#060b14";
      ctx.fillRect(x, y, w, h);
      const sw = srcCanvas.width;
      const sh = srcCanvas.height;
      const sc = Math.min(w / sw, h / sh);
      const dw = sw * sc;
      const dh = sh * sc;
      ctx.drawImage(srcCanvas, x + (w - dw) * 0.5, y + (h - dh) * 0.5, dw, dh);
      ctx.strokeStyle = "#4da3ff";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = "rgba(9,17,31,0.86)";
      ctx.fillRect(x + 8, y + 8, 220, 24);
      ctx.fillStyle = "#eaf4ff";
      ctx.font = "bold 12px -apple-system, sans-serif";
      ctx.fillText(label, x + 15, y + 24);
    };

    drawFit(canvas3d.canvas, 10, headerH, panelW, panelH, "3D ASSET VIEW (ANNOTATED)");
    drawFit(canvasRef.canvas, panelW + 20, headerH, panelW, panelH, "REFERENCE PHOTO (ANNOTATED)");

    ctx.fillStyle = "#dbeafe";
    ctx.font = "14px -apple-system, BlinkMacSystemFont, sans-serif";
    const note = (modal.querySelector("#fb-notes").value.trim() || "(no notes entered)").slice(0, 180);
    ctx.fillText(`Notes: ${note}`, 18, headerH + panelH + 38);
    return out;
  };

  const capture3D = () => {
    const c = getContext();
    activeCtx = c;
    if (c.canvasEl) {
      try {
        const dataUrl = c.canvasEl.toDataURL("image/png");
        canvas3d.setImageSrc(dataUrl);
      } catch (e) {
        console.warn("[FeedbackTool] Canvas capture failed:", e);
      }
    }
  };

  const openModal = () => {
    activeCtx = getContext();
    const c = activeCtx;
    modal.querySelector("#fb-meta").textContent =
      `${c.reviewNum != null ? `#${c.reviewNum} · ` : ""}${c.assetName} (${c.assetId}) · cam=[${(c.cameraPos || []).join(", ")}] · slice=${c.sliceY != null ? `${c.sliceY}m` : "OFF"}`;
    capture3D();

    const strip = modal.querySelector("#fb-ref-strip");
    const refs = c.refPhotos || [];
    strip.innerHTML = refs
      .map((rp, i) => `<img class="fb-ref-thumb${i === 0 ? " active" : ""}" src="${escHtml(rp.url)}" title="${escHtml(rp.label)}" data-idx="${i}" />`)
      .join("");
    if (refs.length) {
      selectedRefLabel = refs[0].label || "";
      selectedRefUrl = refs[0].url || "";
      canvasRef.setImageSrc(refs[0].url);
    } else {
      selectedRefLabel = "";
      selectedRefUrl = "";
      canvasRef.setImageSrc(null);
    }
    strip.querySelectorAll(".fb-ref-thumb").forEach((img) => {
      img.addEventListener("click", () => {
        strip.querySelectorAll(".fb-ref-thumb").forEach((x) => x.classList.remove("active"));
        img.classList.add("active");
        const rp = refs[Number(img.dataset.idx)];
        selectedRefLabel = rp.label || "";
        selectedRefUrl = rp.url || "";
        canvasRef.setImageSrc(rp.url);
      });
    });
    renderQueue();
    modal.classList.add("open");
  };

  triggerBtn.addEventListener("click", openModal);
  modal.querySelector("#fb-close").addEventListener("click", () => modal.classList.remove("open"));
  modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.remove("open"); });

  modal.querySelectorAll(".fb-tool-btn").forEach((b) => {
    b.addEventListener("click", () => {
      currentTool = b.dataset.tool;
      modal.querySelectorAll(".fb-tool-btn").forEach((x) => x.classList.toggle("active", x === b));
    });
  });
  modal.querySelectorAll(".fb-col-btn").forEach((b) => {
    b.addEventListener("click", () => {
      currentColor = b.dataset.color;
      modal.querySelectorAll(".fb-col-btn").forEach((x) => x.classList.toggle("active", x === b));
    });
  });

  modal.querySelector("#fb-recap-3d").addEventListener("click", () => {
    capture3D();
    setStatus("Captured current 3D view");
  });
  modal.querySelector("#fb-undo-3d").addEventListener("click", () => canvas3d.undo());
  modal.querySelector("#fb-clr-3d").addEventListener("click", () => canvas3d.clearShapes());
  modal.querySelector("#fb-undo-ref").addEventListener("click", () => canvasRef.undo());
  modal.querySelector("#fb-clr-ref").addEventListener("click", () => canvasRef.clearShapes());

  const bindUpload = (btnSel, inpSel, targetCanvas, isRef) => {
    const inp = modal.querySelector(inpSel);
    modal.querySelector(btnSel).addEventListener("click", () => inp.click());
    inp.addEventListener("change", () => {
      const f = inp.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        if (isRef) {
          selectedRefLabel = f.name;
          selectedRefUrl = "(uploaded)";
        }
        targetCanvas.setImageSrc(String(r.result));
      };
      r.readAsDataURL(f);
      inp.value = "";
    });
  };
  bindUpload("#fb-up-3d", "#fb-file-3d", canvas3d, false);
  bindUpload("#fb-up-ref", "#fb-file-ref", canvasRef, true);

  window.addEventListener("paste", (e) => {
    if (!modal.classList.contains("open")) return;
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const blob = it.getAsFile();
        if (!blob) continue;
        const r = new FileReader();
        r.onload = () => {
          selectedRefLabel = "Clipboard Screenshot";
          selectedRefUrl = "(pasted)";
          canvasRef.setImageSrc(String(r.result));
          setStatus("Pasted reference image from clipboard!");
        };
        r.readAsDataURL(blob);
        e.preventDefault();
        break;
      }
    }
  });

  modal.querySelector("#fb-save-queue").addEventListener("click", () => {
    const q = loadQueue();
    q.push(buildReportObj(true));
    saveQueue(q);
    updateBadge();
    renderQueue();
    setStatus(`Saved to review queue (${q.length} total)`);
  });

  modal.querySelector("#fb-export-queue").addEventListener("click", () => {
    const q = loadQueue();
    downloadJson({ exported_at: new Date().toISOString(), count: q.length, items: q }, "harvard_feedback_bundle.json");
    setStatus("Downloaded harvard_feedback_bundle.json");
  });

  modal.querySelector("#fb-download-comp").addEventListener("click", () => {
    const rep = buildReportObj(false);
    const slug = `${rep.asset_id || "asset"}_${Date.now()}`;
    const comp = buildCompositeCanvas();
    triggerDownload(comp.toDataURL("image/png"), `feedback_${slug}.png`);
    downloadJson(rep, `feedback_${slug}.json`);
    setStatus("Downloaded annotated comparison PNG + JSON!");
  });

  modal.querySelector("#fb-submit-gh").addEventListener("click", () => {
    const rep = buildReportObj(false);
    const title = `[Asset Feedback] ${rep.review_num != null ? `#${rep.review_num} ` : ""}${rep.asset_name}: ${rep.category}`;
    const body = [
      `### Asset`,
      `- **Review #:** ${rep.review_num ?? "N/A"}`,
      `- **Asset ID:** \`${rep.asset_id}\``,
      `- **Category:** ${rep.category}`,
      `- **Camera Pose:** pos=\`${JSON.stringify(rep.camera.pos)}\`, target=\`${JSON.stringify(rep.camera.target)}\`, slice=\`${rep.camera.slice_y ?? "OFF"}\``,
      `- **Reference Used:** ${rep.reference_label || "N/A"}`,
      ``,
      `### Notes / Missing Details`,
      rep.notes || "(add description)",
      ``,
      `### Comparison Screenshot`,
      `*(Click "Download Comparison PNG + JSON" in the Feedback tool and drag/paste the PNG here.)*`,
    ].join("\n");
    const url = `${REPO_ISSUES_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    window.open(url, "_blank", "noopener");
    setStatus("Opened pre-filled GitHub Issue draft");
  });
}
