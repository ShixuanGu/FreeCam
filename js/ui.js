import { PRESETS, SHOTS, getRegionsForEnv } from './cameraRig.js';

const FOV_MIN = 0.4;
const FOV_MAX = 135.0;
const LOG_FOV_RATIO = Math.log(FOV_MAX / FOV_MIN);

const W_MIN = 0.6;
const W_MAX = 350.0;
const LOG_W_RATIO = Math.log(W_MAX / W_MIN);

export function fovToSlider(fov) {
  const c = Math.max(FOV_MIN, Math.min(FOV_MAX, fov));
  return Math.round((Math.log(c / FOV_MIN) / LOG_FOV_RATIO) * 1000);
}

export function sliderToFov(val) {
  return FOV_MIN * Math.exp((Number(val) / 1000) * LOG_FOV_RATIO);
}

export function widthToSlider(w) {
  const c = Math.max(W_MIN, Math.min(W_MAX, w));
  return Math.round((Math.log(c / W_MIN) / LOG_W_RATIO) * 1000);
}

export function sliderToWidth(val) {
  return W_MIN * Math.exp((Number(val) / 1000) * LOG_W_RATIO);
}

function setBar(el, frac) {
  el.style.width = `${(Math.max(0, Math.min(1, frac)) * 100).toFixed(1)}%`;
}

function setBipolarBar(el, val, minVal, maxVal) {
  const norm = val >= 0
    ? Math.min(1, val / Math.max(1e-6, maxVal))
    : -Math.min(1, Math.abs(val) / Math.max(1e-6, Math.abs(minVal)));
  const half = Math.abs(norm) * 50;
  if (norm >= 0) {
    el.style.left = '50%';
    el.style.width = `${half.toFixed(1)}%`;
  } else {
    el.style.left = `${(50 - half).toFixed(1)}%`;
    el.style.width = `${half.toFixed(1)}%`;
  }
}

export function initStudioUI(studio) {
  const $ = (id) => document.getElementById(id);

  const hud = $('hud');
  const sidebar = $('sidebar');
  const toastEl = $('toast');
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  // Environment & Region Illusion Shot selector buttons
  const envBtns = [...document.querySelectorAll('button[data-env]')];
  const regionWrap = $('region-wrap');
  const regionChips = $('region-chips');

  function rebuildRegionChips() {
    const regions = getRegionsForEnv(studio.state.envId);
    regionChips.innerHTML = '';
    if (regions.length <= 1) {
      regionWrap.style.display = 'none';
      return;
    }
    regionWrap.style.display = 'block';
    for (const r of regions) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.dataset.region = r.id;
      btn.textContent = r.name;
      if (r.id === studio.state.regionId) {
        btn.style.background = 'rgba(240, 101, 67, 0.28)';
        btn.style.borderColor = '#f06543';
        btn.style.color = '#fff';
      }
      btn.addEventListener('click', () => {
        if (studio.state.bevMode) setBevMode(false);
        studio.setRegion(r.id);
        if (r.id === 'trex_pair') {
          studio.selectPreset('trex_illusion');
        } else {
          studio.mode = 'preset';
          studio.state.timelineMs = 0;
          studio.state.playing = true;
        }
        rebuildRegionChips();
        syncStaticControls();
        showToast(`Illusion Region: ${r.name}`);
      });
      regionChips.appendChild(btn);
    }
  }

  envBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      studio.setEnvironment(btn.dataset.env);
      rebuildRegionChips();
      syncStaticControls();
      showToast(`Environment: ${btn.textContent}`);
    });
  });
  rebuildRegionChips();

  // Build preset cards
  const presetList = $('preset-list');
  const presetButtons = new Map();
  for (const preset of Object.values(PRESETS)) {
    const btn = document.createElement('button');
    btn.className = 'preset-card';
    btn.dataset.preset = preset.id;
    btn.innerHTML = `
      <div class="preset-top">
        <span class="preset-name">${preset.name}</span>
        <span class="preset-tag">${preset.badge}</span>
      </div>
      <div class="preset-desc">${preset.description}</div>
    `;
    btn.addEventListener('click', () => {
      if (studio.state.bevMode) setBevMode(false);
      studio.selectPreset(preset.id);
      syncStaticControls();
    });
    presetList.appendChild(btn);
    presetButtons.set(preset.id, btn);
  }

  // Style & Atmosphere toggles
  const btnStyleInk = $('btn-style-ink');
  const btnStyleReal = $('btn-style-real');
  const btnTimeDay = $('btn-time-day');
  const btnTimeNight = $('btn-time-night');
  const daySkyRow = $('day-sky-row');
  const skyBtns = [...daySkyRow.querySelectorAll('button')];

  btnStyleInk.addEventListener('click', () => {
    studio.setStyle('ink');
    syncStaticControls();
  });
  btnStyleReal.addEventListener('click', () => {
    studio.setStyle('realistic');
    syncStaticControls();
  });
  btnTimeDay.addEventListener('click', () => {
    studio.setTimeOfDay('day');
    syncStaticControls();
  });
  btnTimeNight.addEventListener('click', () => {
    studio.setTimeOfDay('night');
    syncStaticControls();
  });
  skyBtns.forEach((b) => {
    b.addEventListener('click', () => {
      studio.setSkyStyle(Number(b.dataset.sky));
      syncStaticControls();
    });
  });

  // Full-Asset BEV (Bird's-Eye View) toggle & toolbar
  const btnBev = $('btn-bev');
  const bevChips = [...document.querySelectorAll('.viz-chip[data-bev]')];

  const setBevMode = (enabled) => {
    const on = !!enabled;
    if (on && studio.state.visualizerMode) {
      setVisualizerMode(false);
    }
    studio.setBevMode(on);
    document.body.classList.toggle('bev-mode', on);
    btnBev.classList.toggle('viz-active', on);
    btnBev.textContent = on ? '⊞ Exit BEV' : '⊞ Full BEV';
    if (on) {
      bevChips.forEach((b) => b.classList.toggle('active', b.dataset.bev === 'top'));
      showToast('Full-Asset BEV — Drag to pan, Wheel to zoom, Right/Alt+Drag to tilt');
    }
    syncStaticControls();
  };
  btnBev.addEventListener('click', () => setBevMode(!studio.state.bevMode));
  bevChips.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.bev;
      studio.resetBev(mode);
      if (mode === 'top' || mode === 'aerial') {
        bevChips.forEach((b) => b.classList.toggle('active', b.dataset.bev === mode));
      } else {
        bevChips.forEach((b) => b.classList.toggle('active', b.dataset.bev === 'top'));
      }
      studio.applyPipelineOptions();
    });
  });

  // Camera Visualizer toggle (Split View: 3D Observer + Parameter Curves + Side Rendered View)
  const btnVisualizer = $('btn-visualizer');
  const btnToggleSidebar = $('btn-toggle-sidebar');
  const setSidebarCollapsed = (collapsed) => {
    sidebar.classList.toggle('collapsed', collapsed);
    btnToggleSidebar.textContent = collapsed ? '◂ Controls' : 'Controls ▸';
  };
  const toggleSidebar = () => setSidebarCollapsed(!sidebar.classList.contains('collapsed'));
  btnToggleSidebar.addEventListener('click', toggleSidebar);

  const setVisualizerMode = (enabled) => {
    if (enabled && studio.state.bevMode) setBevMode(false);
    studio.setVisualizerMode(enabled);
    document.body.classList.toggle('visualizer-mode', enabled);
    btnVisualizer.classList.toggle('viz-active', enabled);
    btnVisualizer.textContent = enabled ? '◎ Exit Visualizer' : '◎ Camera Visualizer';
    if (enabled) {
      // Collapse right inspector so the Side Rendered View panel sits unobstructed (re-open anytime with Tab)
      setSidebarCollapsed(true);
    }
    syncStaticControls();
    // Wait for layout transition frame to resize WebGL viewport cleanly
    requestAnimationFrame(() => studio.handleResize());
    setTimeout(() => studio.handleResize(), 250);
  };
  btnVisualizer.addEventListener('click', () => setVisualizerMode(!studio.state.visualizerMode));

  // Observer Camera view presets & scale mode
  const obsChips = [...document.querySelectorAll('.viz-chip[data-obs]')];
  obsChips.forEach((btn) => {
    btn.addEventListener('click', () => {
      obsChips.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      studio.visualizer.setObserverView(btn.dataset.obs, studio.state.envId);
    });
  });

  const btnVizScale = $('btn-viz-scale');
  btnVizScale.addEventListener('click', () => {
    studio.visualizer.compressTelephoto = !studio.visualizer.compressTelephoto;
    btnVizScale.textContent = studio.visualizer.compressTelephoto ? 'Rail: Compressed' : 'Rail: True 1:1 m';
    btnVizScale.classList.toggle('active', !studio.visualizer.compressTelephoto);
    studio.visualizer.rebuildTrajectory(studio.getPreset(), 16 / 9);
    if (!studio.visualizer.compressTelephoto) {
      showToast('True 1:1 scale — scroll out on left pane to see 750m telephoto camera');
    }
  });

  // Scrubbing directly on the Parameter Motion Curves canvas!
  const curvesCanvas = $('curves-canvas');
  let scrubbingCurves = false;
  const scrubFromCurveEvent = (e) => {
    const rect = curvesCanvas.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    studio.state.timelineMs = u * studio.getDurationMs();
    if (studio.mode === 'preset') {
      studio.state.playing = false;
      syncStaticControls();
    }
  };
  curvesCanvas.addEventListener('pointerdown', (e) => {
    scrubbingCurves = true;
    curvesCanvas.setPointerCapture(e.pointerId);
    scrubFromCurveEvent(e);
  });
  curvesCanvas.addEventListener('pointermove', (e) => {
    if (scrubbingCurves) scrubFromCurveEvent(e);
  });
  curvesCanvas.addEventListener('pointerup', () => { scrubbingCurves = false; });

  // Manual Control mode button
  $('btn-manual-mode').addEventListener('click', () => {
    studio.enterManualMode();
    syncStaticControls();
    showToast('Manual camera control active');
  });

  // Quick architectural shot bookmarks
  document.querySelectorAll('.chip-btn[data-shot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = SHOTS[btn.dataset.shot];
      if (!s) return;
      studio.enterManualMode();
      Object.assign(studio.cameraParams, s);
      syncStaticControls();
      showToast(`Jumped to ${btn.textContent}`);
    });
  });

  // Mouse wheel mode toggle
  let wheelMode = 'zoom';
  const btnWheelZoom = $('btn-wheel-zoom');
  const btnWheelDolly = $('btn-wheel-dolly');
  btnWheelZoom.addEventListener('click', () => {
    wheelMode = 'zoom';
    btnWheelZoom.classList.add('active');
    btnWheelDolly.classList.remove('active');
    showToast('Mouse wheel: Zoom In / Out (W)');
  });
  btnWheelDolly.addEventListener('click', () => {
    wheelMode = 'dolly';
    btnWheelDolly.classList.add('active');
    btnWheelZoom.classList.remove('active');
    showToast('Mouse wheel: Dolly Zoom (FOV)');
  });

  // Optical camera parameter sliders
  const sliderSpecs = [
    { key: 'fov', el: $('sl-fov'), val: $('val-fov'), toSl: fovToSlider, fromSl: sliderToFov, fmt: (v) => `${v.toFixed(v < 10 ? 2 : 1)}°` },
    { key: 'W',   el: $('sl-W'),   val: $('val-W'),   toSl: widthToSlider, fromSl: sliderToWidth, fmt: (v) => `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} m` },
    { key: 'zf',  el: $('sl-zf'),  val: $('val-zf'),  fmt: (v) => `${v.toFixed(1)} m` },
    { key: 'H',   el: $('sl-H'),   val: $('val-H'),   fmt: (v) => v.toFixed(2) },
    { key: 'yaw', el: $('sl-yaw'), val: $('val-yaw'), fmt: (v) => `${v.toFixed(1)}°` },
    { key: 'el',  el: $('sl-el'),  val: $('val-el'),  fmt: (v) => `${v.toFixed(1)}°` },
    { key: 'x',   el: $('sl-x'),   val: $('val-x'),   fmt: (v) => `${v.toFixed(1)} m` },
    { key: 'y',   el: $('sl-y'),   val: $('val-y'),   fmt: (v) => `${v.toFixed(2)} m` },
  ];

  for (const sp of sliderSpecs) {
    sp.el.addEventListener('input', () => {
      if (studio.mode !== 'manual') {
        studio.enterManualMode();
        syncStaticControls();
      }
      studio.cameraParams[sp.key] = sp.fromSl ? sp.fromSl(sp.el.value) : Number(sp.el.value);
    });
  }

  // Aperture / Depth-of-Field & Fisheye Optical Controls (work live in BOTH Preset & Manual modes!)
  const fstopBtns = [...document.querySelectorAll('.fstop-btn')];
  const slAperture = $('sl-aperture');
  const slFocusOff = $('sl-focus-off');
  const lensBtns = [...document.querySelectorAll('.lens-btn')];
  const fisheyeParamsEl = $('fisheye-params');
  const slFishK = $('sl-fish-k');
  const slFishFov = $('sl-fish-fov');

  fstopBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = Number(btn.dataset.fstop);
      if (f <= 0) {
        studio.state.dofOn = false;
      } else {
        studio.state.dofOn = true;
        studio.state.aperture = f;
      }
      studio.applyPipelineOptions();
      syncStaticControls();
    });
  });

  slAperture.addEventListener('input', () => {
    studio.state.dofOn = true;
    studio.state.aperture = Number(slAperture.value);
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  slFocusOff.addEventListener('input', () => {
    studio.state.focusOffset = Number(slFocusOff.value);
    syncStaticControls();
  });

  lensBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      studio.state.fisheyeMode = Number(btn.dataset.lens);
      studio.applyPipelineOptions();
      syncStaticControls();
      const names = ['Rectilinear Lens', 'Diagonal Fisheye Lens', 'Circular 180° Fisheye'];
      showToast(names[studio.state.fisheyeMode] || 'Rectilinear Lens');
    });
  });

  slFishK.addEventListener('input', () => {
    studio.state.fisheyeStrength = Number(slFishK.value);
    if (studio.state.fisheyeMode === 0 && studio.state.fisheyeStrength > 0.02) {
      studio.state.fisheyeMode = 1;
    }
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  slFishFov.addEventListener('input', () => {
    studio.state.fisheyeFov = Number(slFishFov.value);
    if (studio.state.fisheyeMode === 0) studio.state.fisheyeMode = 1;
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  // Scheimpflug Tilt-Shift Lens Controls (Miniature Diorama + Horizontal Shift X)
  const tiltBtns = [...document.querySelectorAll('.tilt-btn')];
  const tiltParamsEl = $('tilt-params');
  const slTiltDeg = $('sl-tilt-deg');
  const slTiltPos = $('sl-tilt-pos');
  const slTiltAng = $('sl-tilt-ang');
  const slShiftX = $('sl-shift-x');

  tiltBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.tilt;
      if (mode === 'off') {
        studio.state.tiltOn = false;
        showToast('Tilt-Shift Off');
      } else if (mode === 'mini') {
        studio.state.tiltOn = true;
        studio.state.tiltDeg = 8.5;
        studio.state.tiltPos = 0.0;
        studio.state.tiltAngleDeg = 0;
        if (!studio.state.dofOn || studio.state.aperture > 2.8) {
          studio.state.dofOn = true;
          studio.state.aperture = 2.0;
        }
        showToast('Tilt-Shift: Miniature Diorama (Horizontal Focus Band)');
      } else if (mode === 'diag') {
        studio.state.tiltOn = true;
        studio.state.tiltDeg = 9.0;
        studio.state.tiltPos = 0.0;
        studio.state.tiltAngleDeg = -28;
        if (!studio.state.dofOn || studio.state.aperture > 2.8) {
          studio.state.dofOn = true;
          studio.state.aperture = 2.0;
        }
        showToast('Tilt-Shift: Diagonal Scheimpflug Focus Wedge');
      } else if (mode === 'vert') {
        studio.state.tiltOn = true;
        studio.state.tiltDeg = 9.5;
        studio.state.tiltPos = 0.0;
        studio.state.tiltAngleDeg = 90;
        if (!studio.state.dofOn || studio.state.aperture > 2.8) {
          studio.state.dofOn = true;
          studio.state.aperture = 2.0;
        }
        showToast('Tilt-Shift: Vertical Focus Slice');
      }
      studio.applyPipelineOptions();
      syncStaticControls();
    });
  });

  slTiltDeg.addEventListener('input', () => {
    studio.state.tiltDeg = Number(slTiltDeg.value);
    studio.state.tiltOn = Math.abs(studio.state.tiltDeg) > 0.05;
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  slTiltPos.addEventListener('input', () => {
    studio.state.tiltPos = Number(slTiltPos.value);
    if (!studio.state.tiltOn) studio.state.tiltOn = true;
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  slTiltAng.addEventListener('input', () => {
    studio.state.tiltAngleDeg = Number(slTiltAng.value);
    if (!studio.state.tiltOn) studio.state.tiltOn = true;
    studio.applyPipelineOptions();
    syncStaticControls();
  });

  slShiftX.addEventListener('input', () => {
    studio.state.shiftX = Number(slShiftX.value);
    syncStaticControls();
  });

  // Scene & shader checkboxes/sliders
  $('chk-crowd').addEventListener('change', (e) => { studio.state.showCrowd = e.target.checked; });
  $('chk-hatch').addEventListener('change', (e) => {
    studio.state.hatchOn = e.target.checked;
    studio.applyPipelineOptions();
  });
  $('chk-hud').addEventListener('change', (e) => {
    hud.classList.toggle('hidden', !e.target.checked);
  });

  $('sl-density').addEventListener('input', (e) => {
    studio.state.crowdDensity = Number(e.target.value);
    $('val-density').textContent = `${Math.round(studio.state.crowdDensity * 100)}%`;
  });
  $('sl-inkw').addEventListener('input', (e) => {
    studio.state.inkWeight = Number(e.target.value);
    $('val-inkw').textContent = studio.state.inkWeight.toFixed(2);
    studio.applyPipelineOptions();
  });

  // Timeline dock controls
  const btnPlay = $('btn-play');
  const slTimeline = $('sl-timeline');
  const btnFreeze4D = $('btn-freeze4d');
  const slCrowdT = $('sl-crowd-t');
  const slSpeed = $('sl-speed');

  btnPlay.addEventListener('click', () => {
    studio.state.playing = !studio.state.playing;
    syncStaticControls();
  });

  slTimeline.addEventListener('input', () => {
    const dur = studio.getDurationMs();
    studio.state.timelineMs = (Number(slTimeline.value) / 1000) * dur;
    if (studio.mode === 'preset') {
      studio.state.playing = false;
      syncStaticControls();
    }
  });

  btnFreeze4D.addEventListener('click', () => {
    studio.state.freeze4D = !studio.state.freeze4D;
    if (studio.state.freeze4D) {
      studio.state.manualCrowdT = studio.state.lastCrowdTNorm;
    }
    syncStaticControls();
    showToast(studio.state.freeze4D ? '4D Crowd Frozen (Bullet-Time)' : '4D Crowd Resumed');
  });

  slCrowdT.addEventListener('input', () => {
    studio.state.freeze4D = true;
    studio.state.manualCrowdT = Number(slCrowdT.value) / 1000;
    $('val-crowd-t').textContent = studio.state.manualCrowdT.toFixed(2);
    syncStaticControls();
  });

  slSpeed.addEventListener('input', () => {
    studio.state.speed = Number(slSpeed.value);
    $('val-speed').textContent = `${studio.state.speed.toFixed(1)}x`;
  });

  $('btn-copy-shot').addEventListener('click', async () => {
    const p = studio.cameraParams;
    const json = JSON.stringify({
      env: studio.state.envId,
      x: +p.x.toFixed(2),
      y: +p.y.toFixed(2),
      zf: +p.zf.toFixed(2),
      W: +p.W.toFixed(2),
      fov: +p.fov.toFixed(2),
      H: +p.H.toFixed(3),
      el: +p.el.toFixed(2),
      yaw: +p.yaw.toFixed(2),
      dofOn: studio.state.dofOn,
      aperture: +studio.state.aperture.toFixed(1),
      focusOffset: +studio.state.focusOffset.toFixed(1),
      fisheyeMode: studio.state.fisheyeMode,
      fisheyeStrength: +studio.state.fisheyeStrength.toFixed(2),
      fisheyeFov: Math.round(studio.state.fisheyeFov),
      tiltOn: studio.state.tiltOn,
      tiltDeg: +studio.state.tiltDeg.toFixed(1),
      tiltPos: +studio.state.tiltPos.toFixed(2),
      tiltAngleDeg: Math.round(studio.state.tiltAngleDeg),
      shiftX: +studio.state.shiftX.toFixed(2),
    });
    try {
      await navigator.clipboard.writeText(json);
      showToast('Copied camera shot JSON to clipboard');
    } catch {
      console.log('Shot JSON:', json);
      showToast('Shot JSON logged to DevTools console');
    }
  });

  // Live in-browser WebM video recorder
  const btnRecord = $('btn-record');
  let recorder = null;
  let chunks = [];
  btnRecord.addEventListener('click', () => {
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
      return;
    }
    const targetCanvas = studio.state.visualizerMode ? sideCanvas : studio.canvas;
    if (!targetCanvas.captureStream || typeof MediaRecorder === 'undefined') {
      showToast('Use render_video.py for full-quality MP4 export');
      return;
    }
    try {
      const stream = targetCanvas.captureStream(60);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 14_000_000 });
      chunks = [];
      recorder.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };
      recorder.onstop = () => {
        btnRecord.classList.remove('recording');
        btnRecord.textContent = '● Record WebM';
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${studio.state.envId}_${studio.state.presetId}_${studio.state.style}_${studio.state.timeOfDay}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        showToast('Saved WebM recording!');
      };
      recorder.start();
      btnRecord.classList.add('recording');
      btnRecord.textContent = '■ Stop Rec';
      showToast('Recording WebM (click Stop to save)');
    } catch (err) {
      console.error(err);
      showToast('Recording unavailable — use render_video.py');
    }
  });

  // Direct Canvas Mouse Interaction:
  // - In Normal mode: controls the architectural camera (orbit/pan/zoom)
  // - In Visualizer mode: orbits & zooms the 3D Observer camera around the scene + moving rig!
  const canvas = studio.canvas;
  let dragging = false;
  let dragMode = 'orbit';
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : (e.altKey ? 'shift' : 'orbit');
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    if (!studio.state.visualizerMode && !studio.state.bevMode && studio.mode !== 'manual') {
      studio.enterManualMode();
      syncStaticControls();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    if (studio.state.visualizerMode) {
      const o = studio.visualizer.orbit;
      if (dragMode === 'pan') {
        const s = o.radius * 0.0022;
        const cosT = Math.cos(o.theta);
        const sinT = Math.sin(o.theta);
        o.target.x -= dx * cosT * s;
        o.target.z += dx * sinT * s;
        o.target.y += dy * s;
      } else {
        o.theta -= dx * 0.007;
        o.phi += dy * 0.006;
      }
      return;
    }

    if (studio.state.bevMode) {
      const bev = studio.bev;
      if (dragMode === 'orbit') {
        // Left-drag pans smoothly across the entire BEV asset!
        const metersPerPx = bev.W / Math.max(300, canvas.clientWidth || 1200);
        const yr = (bev.yawDeg || 0) * Math.PI / 180;
        const cosY = Math.cos(yr);
        const sinY = Math.sin(yr);
        bev.x -= (dx * cosY + dy * sinY) * metersPerPx;
        bev.z -= (-dx * sinY + dy * cosY) * metersPerPx;
      } else {
        // Right-drag / Shift+drag / Alt+drag tilts & rotates BEV smoothly!
        bev.yawDeg = ((bev.yawDeg || 0) - dx * 0.30) % 360;
        bev.tiltDeg = Math.max(28, Math.min(89.2, (bev.tiltDeg ?? 88.5) + dy * 0.22));
      }
      studio.applyPipelineOptions();
      return;
    }

    const p = studio.cameraParams;
    if (dragMode === 'pan') {
      p.x = Math.max(-14, Math.min(14, p.x - dx * 0.035));
      p.y = Math.max(0.4, Math.min(16, p.y + dy * 0.03));
    } else if (dragMode === 'shift') {
      p.H = Math.max(-1.4, Math.min(1.9, p.H - dy * 0.004));
      p.yaw = Math.max(-65, Math.min(65, p.yaw - dx * 0.2));
    } else {
      p.yaw = Math.max(-65, Math.min(65, p.yaw - dx * 0.22));
      p.el = Math.max(-8, Math.min(42, p.el + dy * 0.16));
    }
  });

  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0014);

    if (studio.state.visualizerMode) {
      studio.visualizer.orbit.radius *= factor;
      return;
    }

    if (studio.state.bevMode) {
      studio.bev.W = Math.max(14, Math.min(960, studio.bev.W * factor));
      return;
    }

    if (studio.mode !== 'manual') {
      studio.enterManualMode();
      syncStaticControls();
    }
    const p = studio.cameraParams;
    const doDolly = (wheelMode === 'dolly') !== e.altKey;
    if (doDolly) {
      p.fov = Math.max(FOV_MIN, Math.min(FOV_MAX, p.fov * factor));
    } else {
      p.W = Math.max(W_MIN, Math.min(W_MAX, p.W * factor));
    }
  }, { passive: false });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.code === 'Space') {
      e.preventDefault();
      btnPlay.click();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      toggleSidebar();
    } else if (e.key === 'b' || e.key === 'B') {
      setBevMode(!studio.state.bevMode);
    } else if (e.key === 'v' || e.key === 'V') {
      setVisualizerMode(!studio.state.visualizerMode);
    } else if (e.key === 'i' || e.key === 'I') {
      studio.setStyle(studio.state.style === 'ink' ? 'realistic' : 'ink');
      syncStaticControls();
    } else if (e.key === 'n' || e.key === 'N') {
      studio.setTimeOfDay(studio.state.timeOfDay === 'day' ? 'night' : 'day');
      syncStaticControls();
    } else if (e.key === 'f' || e.key === 'F') {
      btnFreeze4D.click();
    } else if (e.key === 'm' || e.key === 'M') {
      studio.enterManualMode();
      syncStaticControls();
    } else if (e.key >= '1' && e.key <= '5') {
      const ids = Object.keys(PRESETS);
      const id = ids[Number(e.key) - 1];
      if (id) {
        studio.selectPreset(id);
        syncStaticControls();
      }
    }
  });

  function syncStaticControls() {
    envBtns.forEach((b) => b.classList.toggle('active', b.dataset.env === studio.state.envId));
    btnStyleInk.classList.toggle('active', studio.state.style === 'ink');
    btnStyleReal.classList.toggle('active', studio.state.style === 'realistic');
    btnTimeDay.classList.toggle('active', studio.state.timeOfDay === 'day');
    btnTimeNight.classList.toggle('active', studio.state.timeOfDay === 'night');
    daySkyRow.style.opacity = studio.state.timeOfDay === 'day' ? '1' : '0.35';
    skyBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.sky) === studio.state.skyStyle));

    for (const [id, btn] of presetButtons.entries()) {
      btn.classList.toggle('active', studio.mode === 'preset' && studio.state.presetId === id);
    }

    $('btn-manual-mode').style.borderColor = studio.mode === 'manual' ? '#4aa8ff' : '';
    $('btn-manual-mode').style.background = studio.mode === 'manual' ? 'rgba(74,168,255,0.22)' : '';
    btnPlay.textContent = studio.state.playing ? '❚❚' : '▶';
    btnFreeze4D.classList.toggle('active', studio.state.freeze4D);

    if (studio.mode === 'manual') {
      $('timeline-label').textContent = 'Manual Camera Control (4D active)';
    } else {
      const pr = PRESETS[studio.state.presetId];
      $('timeline-label').textContent = pr ? pr.name : 'Preset';
    }

    // Sync Aperture / Depth-of-Field & Fisheye lens UI
    $('val-aperture').textContent = studio.state.dofOn ? `f/${studio.state.aperture.toFixed(1)}` : '∞ (Off)';
    if (document.activeElement !== slAperture) slAperture.value = studio.state.aperture;
    slAperture.style.opacity = studio.state.dofOn ? '1' : '0.42';
    fstopBtns.forEach((b) => {
      const fv = Number(b.dataset.fstop);
      const isAct = fv === 0
        ? !studio.state.dofOn
        : (studio.state.dofOn && Math.abs(studio.state.aperture - fv) < 0.25);
      b.classList.toggle('active', isAct);
    });
    const fo = studio.state.focusOffset;
    $('val-focus-off').textContent = Math.abs(fo) < 0.05 ? '0.0 m (AF)' : `${fo > 0 ? '+' : ''}${fo.toFixed(1)} m`;
    if (document.activeElement !== slFocusOff) slFocusOff.value = fo;

    const lensLabels = ['Rectilinear', 'Diagonal Fisheye', 'Circular 180°'];
    $('val-lens-mode').textContent = lensLabels[studio.state.fisheyeMode] || 'Rectilinear';
    lensBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.lens) === studio.state.fisheyeMode));
    fisheyeParamsEl.classList.toggle('dimmed', studio.state.fisheyeMode === 0);
    $('val-fish-k').textContent = `${Math.round(studio.state.fisheyeStrength * 100)}%`;
    if (document.activeElement !== slFishK) slFishK.value = studio.state.fisheyeStrength;
    $('val-fish-fov').textContent = `${Math.round(studio.state.fisheyeFov)}°`;
    if (document.activeElement !== slFishFov) slFishFov.value = studio.state.fisheyeFov;

    // Sync Scheimpflug Tilt-Shift UI
    const tOn = studio.state.tiltOn && Math.abs(studio.state.tiltDeg) > 0.05;
    $('val-tilt-mode').textContent = tOn
      ? `${studio.state.tiltDeg > 0 ? '+' : ''}${studio.state.tiltDeg.toFixed(1)}° @ ${Math.round(studio.state.tiltAngleDeg)}°`
      : 'Off';
    tiltParamsEl.classList.toggle('dimmed', !tOn);
    tiltBtns.forEach((b) => {
      const m = b.dataset.tilt;
      let isAct = false;
      if (m === 'off') isAct = !tOn;
      else if (tOn && m === 'mini') isAct = Math.abs(studio.state.tiltAngleDeg) < 12;
      else if (tOn && m === 'vert') isAct = Math.abs(studio.state.tiltAngleDeg) > 75;
      else if (tOn && m === 'diag') isAct = Math.abs(studio.state.tiltAngleDeg) >= 12 && Math.abs(studio.state.tiltAngleDeg) <= 75;
      b.classList.toggle('active', isAct);
    });
    $('val-tilt-deg').textContent = `${studio.state.tiltDeg > 0 ? '+' : ''}${studio.state.tiltDeg.toFixed(1)}°`;
    if (document.activeElement !== slTiltDeg) slTiltDeg.value = studio.state.tiltDeg;
    $('val-tilt-pos').textContent = `${studio.state.tiltPos > 0 ? '+' : ''}${Math.round(studio.state.tiltPos * 100)}%`;
    if (document.activeElement !== slTiltPos) slTiltPos.value = studio.state.tiltPos;
    $('val-tilt-ang').textContent = `${Math.round(studio.state.tiltAngleDeg)}°`;
    if (document.activeElement !== slTiltAng) slTiltAng.value = studio.state.tiltAngleDeg;
    $('val-shift-x').textContent = studio.state.shiftX.toFixed(2);
    if (document.activeElement !== slShiftX) slShiftX.value = studio.state.shiftX;
  }

  // Cache HUD bar elements (Optics + Position)
  const barFocal    = $('bar-focal');
  const barFov      = $('bar-fov');
  const barAperture = $('bar-aperture');
  const barFocus    = $('bar-focus');
  const barLens     = $('bar-lens');
  const barTilt     = $('bar-tilt');
  const barShift    = $('bar-shift');
  const barW        = $('bar-w');
  const barCamX     = $('bar-camx');
  const barCamY     = $('bar-camy');
  const barCamZ     = $('bar-camz');
  const barYaw      = $('bar-yaw');
  const barEl       = $('bar-el');

  const fmtDist = (v) => (Math.abs(v) >= 1000
    ? `${(v / 1000).toFixed(2)}km`
    : (Math.abs(v) >= 100 ? `${v.toFixed(0)} m` : `${v.toFixed(1)} m`));

  function syncFrame(p, metrics, timelineMs, durationMs, crowdTNorm) {
    const isBev = studio.state.bevMode;
    const optics = studio.getOptics();
    const dispFov = isBev ? 22.0 : (metrics.effectiveFov ?? p.fov);
    const dispW   = isBev ? studio.bev.W : p.W;
    const dispYaw = isBev ? (studio.bev.yawDeg || 0) : p.yaw;
    const dispEl  = isBev ? (studio.bev.tiltDeg ?? 88.5) : p.el;
    const p9 = isBev ? 0 : -(metrics.Hs ?? p.H);
    const focalStr = metrics.focalMm >= 1000 ? `${(metrics.focalMm / 1000).toFixed(2)}k` : `${Math.round(metrics.focalMm)}mm`;
    const apStr = optics.dofOn ? `f/${optics.aperture.toFixed(1)}` : 'f/∞';
    const focusD = metrics.focusDist ?? metrics.D;
    const lensShort = optics.fisheyeMode === 2
      ? `Circ ${Math.round(optics.fisheyeStrength * 100)}%`
      : (optics.fisheyeMode === 1 ? `Fish ${Math.round(optics.fisheyeStrength * 100)}%` : 'Rect');
    const tiltActive = optics.tiltOn && Math.abs(optics.tiltDeg) > 0.05;
    const tiltShort = tiltActive ? `${optics.tiltDeg > 0 ? '+' : ''}${optics.tiltDeg.toFixed(1)}°` : 'Off';

    // Update left HUD: Group 1 (Camera Optics / Intrinsics)
    $('hud-focal-pill').textContent = isBev
      ? (tiltActive ? `BEV · TS ${tiltShort}` : 'BEV MAP')
      : `${Math.round(metrics.focalMm)}mm · ${apStr}${tiltActive ? ` · TS` : ''}`;
    $('hud-focal').textContent = focalStr;
    $('hud-fov').textContent = `${dispFov.toFixed(dispFov < 10 ? 2 : 1)}°`;
    $('hud-aperture').textContent = apStr;
    $('hud-focus').textContent = fmtDist(focusD);
    $('hud-lens').textContent = lensShort;
    $('hud-tilt').textContent = tiltShort;
    $('hud-shift').textContent = Math.abs(optics.shiftX) > 0.01 ? `${optics.shiftX.toFixed(1)}/${p9.toFixed(1)}` : p9.toFixed(2);
    $('hud-w').textContent = dispW >= 100 ? `${dispW.toFixed(0)} m` : `${dispW.toFixed(1)} m`;

    setBar(barFocal, Math.log(Math.max(8, metrics.focalMm) / 8) / Math.log(2500 / 8));
    setBar(barFov, Math.log(Math.max(FOV_MIN, dispFov) / FOV_MIN) / LOG_FOV_RATIO);
    // Wider aperture (smaller f-number like f/1.4) fills bar more (more bokeh light!)
    setBar(barAperture, optics.dofOn ? (1 - Math.log(optics.aperture / 1.2) / Math.log(22 / 1.2)) : 0.04);
    setBar(barFocus, Math.log(Math.max(1, focusD) / 1) / Math.log(1200));
    setBar(barLens, optics.fisheyeMode > 0 ? Math.max(0.15, optics.fisheyeStrength) : 0.0);
    setBipolarBar(barTilt, tiltActive ? optics.tiltDeg : 0, -15, 15);
    setBipolarBar(barShift, p9, -2.5, 2.5);
    setBar(barW, Math.log(Math.max(W_MIN, dispW) / W_MIN) / LOG_W_RATIO);

    // Update left HUD: Group 2 (Position & Pose / Extrinsics)
    $('hud-camx').textContent = fmtDist(metrics.camX);
    $('hud-camy').textContent = fmtDist(metrics.camY);
    $('hud-camz').textContent = fmtDist(metrics.camZ);
    $('hud-yaw').textContent = `${dispYaw.toFixed(0)}°`;
    $('hud-el').textContent = `${dispEl.toFixed(0)}°`;

    setBipolarBar(barCamX, metrics.camX, -250, 250);
    setBar(barCamY, Math.log(Math.max(0.5, metrics.camY + 1) / 0.5) / Math.log(1600 / 0.5));
    setBar(barCamZ, Math.log(Math.max(1, Math.abs(metrics.camZ) + 1) / 1) / Math.log(2500));
    setBipolarBar(barYaw, dispYaw, -180, 180);
    setBar(barEl, (dispEl - (-8)) / (90 - (-8)));

    // Update Side Visualizer telemetry & curves readout when active
    if (studio.state.visualizerMode) {
      const dofRange = optics.dofOn && Number.isFinite(metrics.dofNear)
        ? `${fmtDist(metrics.dofNear)}–${Number.isFinite(metrics.dofFar) ? fmtDist(metrics.dofFar) : '∞'}`
        : 'Deep Focus';
      $('viz-curves-readout').textContent = `D = ${fmtDist(metrics.D)} · ${dispFov.toFixed(dispFov < 10 ? 2 : 1)}° · ${apStr} · ${lensShort}`;
      $('tel-pos').textContent = `(${metrics.camX.toFixed(1)}, ${metrics.camY.toFixed(1)}, ${metrics.camZ.toFixed(1)}) m`;
      $('tel-focus').textContent = `F = ${fmtDist(focusD)} · DoF: ${dofRange}`;
      $('tel-lens').textContent = `${Math.round(metrics.focalMm)} mm ${apStr} · ${lensShort}`;
      $('tel-shift').textContent = `H = ${p.H.toFixed(2)} · P[9] = ${p9.toFixed(2)} · W = ${p.W.toFixed(1)} m`;
    }

    $('timeline-clock').textContent = `${(timelineMs / 1000).toFixed(2)} s / ${(durationMs / 1000).toFixed(2)} s`;
    slTimeline.value = Math.round(((timelineMs % durationMs) / durationMs) * 1000);

    if (!studio.state.freeze4D) {
      slCrowdT.value = Math.round((((crowdTNorm % 1) + 1) % 1) * 1000);
      $('val-crowd-t').textContent = (((crowdTNorm % 1) + 1) % 1).toFixed(2);
    }

    for (const sp of sliderSpecs) {
      const v = p[sp.key];
      sp.val.textContent = sp.fmt(v);
      const desired = sp.toSl ? sp.toSl(v) : v;
      if (document.activeElement !== sp.el) {
        sp.el.value = desired;
      }
    }
  }

  syncStaticControls();
  return { syncStaticControls, syncFrame, showToast, setVisualizerMode };
}
