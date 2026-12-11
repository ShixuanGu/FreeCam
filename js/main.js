import * as THREE from '../vendor/three.module.min.js';
import { MaterialLibrary } from './materials.js';
import { buildHarvardYardScene } from './sceneHarvardYard.js';
import { buildHarvardSquareScene } from './sceneHarvardSquare.js';
import { buildCharlesBridgesScene } from './sceneCharlesBridges.js';
import { buildBostonScene } from './sceneBoston.js';
import { buildCrowd } from './walkers.js';
import { ArchitecturalCameraRig, PRESETS, SHOTS, getRegionFrame, getBevDefaults } from './cameraRig.js';
import { DualPostPipeline } from './postPipeline.js';
import { CameraVisualizer } from './cameraVisualizer.js';
import { initStudioUI } from './ui.js';

const params = new URLSearchParams(window.location.search);
const isRenderMode = params.get('render') === '1';
const scaleParam = parseFloat(params.get('scale') || '1') || 1;
const fixedW = parseInt(params.get('w') || '1920', 10) || 1920;
const fixedH = parseInt(params.get('h') || '1080', 10) || 1080;

if (isRenderMode) {
  document.body.classList.add('render-mode');
}

const viewportWrap = document.getElementById('viewport-wrap');
const canvas = document.getElementById('frame');
const sideRenderCanvas = document.getElementById('side-render-canvas');
const sideRenderCtx = sideRenderCanvas ? sideRenderCanvas.getContext('2d') : null;
const curvesCanvas = document.getElementById('curves-canvas');

const getTargetSize = () => {
  if (isRenderMode) {
    return {
      w: Math.max(2, Math.round(fixedW * scaleParam)),
      h: Math.max(2, Math.round(fixedH * scaleParam)),
    };
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cw = viewportWrap?.clientWidth || window.innerWidth;
  const ch = viewportWrap?.clientHeight || window.innerHeight;
  return {
    w: Math.max(2, Math.round(cw * dpr)),
    h: Math.max(2, Math.round(ch * dpr)),
  };
};

const initSize = getTargetSize();
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  preserveDrawingBuffer: isRenderMode,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(1);
renderer.setSize(initSize.w, initSize.h, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

if (isRenderMode) {
  canvas.style.width = `${initSize.w}px`;
  canvas.style.height = `${initSize.h}px`;
}

// Scene, shared material library, lazy-built environments, crowd, camera rig, pipeline & visualizer
const scene = new THREE.Scene();
const matLib = new MaterialLibrary();
const envBuilders = {
  harvard_yard: buildHarvardYardScene,
  harvard_square: buildHarvardSquareScene,
  charles_bridges: buildCharlesBridgesScene,
  boston_charles: buildBostonScene,
};
const envInstances = {};
let activeEnv = null;

function setLightsVisible(env, vis) {
  env.lights.ambLight.visible = vis;
  env.lights.sunLight.visible = vis;
  env.lights.hemiLight.visible = vis;
  env.lights.nightPoints.forEach((p) => { p.visible = vis; });
}

function getOrCreateEnv(id) {
  const key = envBuilders[id] ? id : 'harvard_yard';
  if (!envInstances[key]) {
    envInstances[key] = envBuilders[key](scene, matLib);
    envInstances[key].root.visible = false;
    setLightsVisible(envInstances[key], false);
  }
  return envInstances[key];
}

const crowd = buildCrowd(scene, matLib);
const cameraRig = new ArchitecturalCameraRig(initSize.w / initSize.h);
cameraRig.setViewportSize(initSize.w, initSize.h);
const pipeline = new DualPostPipeline(renderer, initSize.w, initSize.h);
const visualizer = new CameraVisualizer(scene);

// Initial config from URL query params (defaults to featured Harvard Yard!)
const initialEnv = envBuilders[params.get('env')] ? params.get('env') : 'harvard_yard';
const initialRegion = params.get('region') || null;
const initialPreset = PRESETS[params.get('preset')] ? params.get('preset') : 'full_loop';
const initialStyle = params.get('style') === 'realistic' ? 'realistic' : 'ink';
const initialTime = params.get('time') === 'night' ? 'night' : 'day';
const initialSky = Number(params.get('sky') ?? (initialStyle === 'realistic' ? 1 : 0));
const initialBev = params.get('bev') === '1';
const initialBevTilt = parseFloat(params.get('bevtilt') || '');
const initialDofParam = params.get('dof');
const initialDofOn = initialDofParam !== null ? (initialDofParam === '1' || initialDofParam === 'true') : true;
const initialAperture = Math.max(1.2, Math.min(22, parseFloat(params.get('fstop') || '3.5') || 3.5));
const initialFocusOff = Math.max(-40, Math.min(40, parseFloat(params.get('focusoff') || '0') || 0));
const initialFisheyeMode = Math.max(0, Math.min(2, parseInt(params.get('fisheye') || '0', 10) || 0));
const initialFisheyeK = Math.max(0, Math.min(1, parseFloat(params.get('fishk') || '0.72') || 0.72));
const initialFisheyeFov = Math.max(85, Math.min(136, parseFloat(params.get('fishfov') || '122') || 122));
const initialTiltParam = params.get('tilt');
const initialTiltOn = initialTiltParam !== null && Math.abs(parseFloat(initialTiltParam) || 0) > 0.05;
const initialTiltDeg = initialTiltOn ? Math.max(-15, Math.min(15, parseFloat(initialTiltParam))) : 8.5;
const initialTiltPos = Math.max(-0.45, Math.min(0.45, parseFloat(params.get('tiltpos') || '0') || 0));
const initialTiltAng = Math.max(-90, Math.min(90, parseFloat(params.get('tiltang') || '0') || 0));
const initialShiftX = Math.max(-0.8, Math.min(0.8, parseFloat(params.get('shiftx') || '0') || 0));

const studio = {
  canvas,
  visualizer,
  mode: 'preset',
  cameraParams: { ...SHOTS.flat },
  bev: getBevDefaults(initialEnv),
  state: {
    envId: initialEnv,
    regionId: initialRegion,
    presetId: initialPreset,
    style: initialStyle,
    timeOfDay: initialTime,
    skyStyle: Number.isFinite(initialSky) ? initialSky : 0,
    inkWeight: 1.0,
    hatchOn: true,
    showCrowd: true,
    showSwapWalkers: true,
    showCones: true,
    crowdDensity: 1.0,
    playing: true,
    timelineMs: 0,
    speed: 1.0,
    freeze4D: false,
    manualCrowdT: 0,
    lastCrowdTNorm: 0,
    visualizerMode: false,
    bevMode: initialBev,
    // Optical Camera Intrinsics (Aperture DoF, Fisheye & Scheimpflug Tilt-Shift)
    dofOn: initialDofOn,
    aperture: initialAperture,
    focusOffset: initialFocusOff,
    fisheyeMode: initialFisheyeMode, // 0=Rectilinear, 1=Diagonal Fisheye, 2=Circular 180°
    fisheyeStrength: initialFisheyeK,
    fisheyeFov: initialFisheyeFov,
    tiltOn: initialTiltOn,
    tiltDeg: initialTiltDeg,
    tiltPos: initialTiltPos,
    tiltAngleDeg: initialTiltAng,
    shiftX: initialShiftX,
  },

  getOptics() {
    return {
      dofOn: this.state.dofOn && !this.state.bevMode,
      aperture: this.state.aperture,
      focusOffset: this.state.focusOffset,
      fisheyeMode: this.state.bevMode ? 0 : this.state.fisheyeMode,
      fisheyeStrength: this.state.fisheyeStrength,
      fisheyeFov: this.state.fisheyeFov,
      tiltOn: this.state.tiltOn,
      tiltDeg: this.state.tiltDeg,
      tiltPos: this.state.tiltPos,
      tiltAngleDeg: this.state.tiltAngleDeg,
      shiftX: this.state.bevMode ? 0 : this.state.shiftX,
    };
  },

  getPreset() {
    return PRESETS[this.state.presetId] || PRESETS.full_loop;
  },

  getDurationMs() {
    return this.getPreset().timeline.durationMs;
  },

  getRegionFrame() {
    return getRegionFrame(this.state.envId, this.state.regionId);
  },

  setEnvironment(envId, regionId = null) {
    const key = envBuilders[envId] ? envId : 'harvard_yard';
    if (activeEnv) {
      activeEnv.root.visible = false;
      setLightsVisible(activeEnv, false);
    }
    this.state.envId = key;
    activeEnv = getOrCreateEnv(key);
    activeEnv.root.visible = true;
    setLightsVisible(activeEnv, true);
    crowd.setEnvironment(key);
    this.bev = getBevDefaults(key);
    if (Number.isFinite(initialBevTilt) && this.state.bevMode) {
      this.bev.tiltDeg = initialBevTilt;
    }
    this.setRegion(regionId);
  },

  setBevMode(enabled) {
    this.state.bevMode = !!enabled;
    if (this.state.bevMode) {
      this.bev = getBevDefaults(this.state.envId);
    }
    this.applyPipelineOptions();
  },

  resetBev(preset = 'fit') {
    const def = getBevDefaults(this.state.envId);
    if (preset === 'fit') {
      Object.assign(this.bev, def);
    } else if (preset === 'top') {
      this.bev.tiltDeg = 88.5;
      this.bev.yawDeg = 0;
    } else if (preset === 'aerial') {
      this.bev.tiltDeg = 54.0;
      this.bev.yawDeg = -28.0;
    }
  },

  setRegion(regionId) {
    const rf = getRegionFrame(this.state.envId, regionId);
    this.state.regionId = rf.id;
    cameraRig.setRegionFrame(rf);
    visualizer.setRegionFrame(rf);
    visualizer.rebuildTrajectory(this.getPreset(), 16 / 9);
    this.applyPipelineOptions();
  },

  applyPipelineOptions() {
    matLib.setStyle(this.state.style);
    matLib.setTimeOfDay(this.state.timeOfDay);
    if (activeEnv) {
      activeEnv.setLighting(this.state.style, this.state.timeOfDay);
    }
    const rf = this.getRegionFrame();
    pipeline.setOptions({
      style: this.state.style,
      timeOfDay: this.state.timeOfDay,
      skyStyle: this.state.skyStyle,
      inkWeight: this.state.inkWeight,
      hatchOn: this.state.hatchOn,
      bevMode: this.state.bevMode,
      hazeCenter: this.state.bevMode ? [this.bev.x || 0, this.bev.z || 0] : [rf.ox || 0, (rf.oz || 0) - 10],
      dofOn: this.state.dofOn && !this.state.bevMode,
      aperture: this.state.aperture,
      fisheyeMode: this.state.bevMode ? 0 : this.state.fisheyeMode,
      fisheyeStrength: this.state.fisheyeStrength,
      tiltOn: this.state.tiltOn,
      tiltDeg: this.state.tiltDeg,
      tiltPos: this.state.tiltPos,
      tiltAngleDeg: this.state.tiltAngleDeg,
    });
  },

  setStyle(style) {
    this.state.style = style;
    if (style === 'realistic' && this.state.skyStyle === 0) {
      this.state.skyStyle = 1;
    }
    this.applyPipelineOptions();
  },

  setTimeOfDay(timeOfDay) {
    this.state.timeOfDay = timeOfDay;
    this.applyPipelineOptions();
  },

  setSkyStyle(skyIdx) {
    this.state.skyStyle = skyIdx;
    this.applyPipelineOptions();
  },

  selectPreset(id) {
    if (!PRESETS[id]) return;
    this.state.presetId = id;
    this.mode = 'preset';
    this.state.timelineMs = 0;
    this.state.playing = true;
    window.LOOP = this.getDurationMs();
    visualizer.rebuildTrajectory(this.getPreset(), 16 / 9);
  },

  enterManualMode() {
    this.mode = 'manual';
  },

  setVisualizerMode(enabled) {
    this.state.visualizerMode = !!enabled;
    visualizer.group.visible = this.state.visualizerMode;
    if (this.state.visualizerMode) {
      visualizer.rebuildTrajectory(this.getPreset(), 16 / 9);
    }
  },

  handleResize() {
    const sz = getTargetSize();
    renderer.setSize(sz.w, sz.h, false);
    if (this.state.visualizerMode) {
      const side = computeSideRenderSize(sz.w, sz.h);
      cameraRig.setViewportSize(side.w, side.h);
      pipeline.resize(side.w, side.h);
    } else {
      cameraRig.setViewportSize(sz.w, sz.h);
      pipeline.resize(sz.w, sz.h);
    }
  },
};

function computeSideRenderSize(canvasW, canvasH) {
  let w = Math.min(864, canvasW);
  let h = Math.round((w * 9) / 16);
  if (h > canvasH) {
    h = canvasH;
    w = Math.round((h * 16) / 9);
  }
  return { w: Math.max(16, w), h: Math.max(9, h) };
}

studio.setEnvironment(initialEnv, initialRegion);

function prepareFrameAt(ms, jx = 0, jy = 0) {
  const preset = studio.getPreset();
  const dur = preset.timeline.durationMs;
  const wrappedMs = ((ms % dur) + dur) % dur;

  if (studio.mode === 'preset') {
    Object.assign(studio.cameraParams, preset.timeline.sample(wrappedMs));
  }

  let crowdTNorm;
  let timeSec;
  const loopSec = dur / 1000;
  if (studio.state.freeze4D) {
    crowdTNorm = studio.state.manualCrowdT;
    timeSec = crowdTNorm * loopSec;
  } else if (studio.mode === 'preset') {
    crowdTNorm = preset.timeline.crowdTimeNorm(wrappedMs);
    // Continuous seconds in interactive view (no 10s snap!), deterministic loop seconds in render mode
    const cycleIdx = isRenderMode ? 0 : Math.floor(ms / dur);
    timeSec = (cycleIdx + crowdTNorm) * loopSec;
  } else {
    crowdTNorm = wrappedMs / dur;
    timeSec = isRenderMode ? (crowdTNorm * loopSec) : (ms / 1000);
  }
  studio.state.lastCrowdTNorm = crowdTNorm;

  const isNight = studio.state.timeOfDay === 'night';
  const rf = studio.getRegionFrame();
  activeEnv.update(crowdTNorm, studio.cameraParams.lay, studio.cameraParams.cs, {
    isNight,
    showCones: studio.state.showCones,
    regionFrame: rf,
    isBev: studio.state.bevMode,
    timeSec,
  });
  crowd.update(crowdTNorm, studio.cameraParams.lay, {
    isNight,
    showCrowd: studio.state.showCrowd,
    showSwapWalkers: studio.state.showSwapWalkers,
    density: studio.state.crowdDensity,
    regionFrame: rf,
    localRegionCrowd: studio.state.envId === 'charles_bridges',
    obstacles: activeEnv.obstacles || null,
    walkPolylines: activeEnv.walkPolylines || null,
    timeSec,
  });

  cameraRig.setJitter(jx, jy);
  const optics = studio.getOptics();
  const metrics = studio.state.bevMode
    ? cameraRig.applyBev(studio.bev)
    : cameraRig.apply(studio.cameraParams, optics);

  // Sync live thin-lens focal length, focus plane distance, DoF, Tilt-Shift & Fisheye every frame
  pipeline.setOptions({
    dofOn: optics.dofOn,
    aperture: optics.aperture,
    focalMm: metrics.focalMm,
    focusDist: metrics.focusDist ?? metrics.D,
    fisheyeMode: optics.fisheyeMode,
    fisheyeStrength: optics.fisheyeStrength,
    tiltOn: optics.tiltOn,
    tiltDeg: optics.tiltDeg,
    tiltPos: optics.tiltPos,
    tiltAngleDeg: optics.tiltAngleDeg,
  });

  // Zero-lag camera-coupled scene elements (e.g. Giant Convex T-Rex SO(3) head tracking)
  if (activeEnv.updateForCamera) {
    activeEnv.updateForCamera(cameraRig.camera, isNight);
  }

  return { crowdTNorm, metrics, wrappedMs, dur };
}

const PROBE_PTS = [];
for (const x of [-16, -8, 0, 8, 16]) {
  for (const y of [0, 4, 10]) {
    for (const z of [6, -6, -22, -48]) {
      PROBE_PTS.push(new THREE.Vector3(x, y, z));
    }
  }
}

// =========================================================================
// HEADLESS RENDERER CONTRACT
// =========================================================================
window.LOOP = studio.getDurationMs();

window.setJitter = (jx, jy) => {
  cameraRig.setJitter(jx, jy);
};

window.probe = (ms) => {
  const preset = studio.getPreset();
  const s = preset.timeline.sample(ms);
  cameraRig.setJitter(0, 0);
  cameraRig.apply(s);
  return PROBE_PTS.map((pt) => {
    const q = pt.clone().project(cameraRig.camera);
    return [q.x * (cameraRig.pixelWidth * 0.5), q.y * (cameraRig.pixelHeight * 0.5), q.z];
  });
};

window.render = (ms) => {
  visualizer.group.visible = false;
  const { crowdTNorm } = prepareFrameAt(ms, cameraRig.jitterX, cameraRig.jitterY);
  pipeline.render(scene, cameraRig.camera, activeEnv, crowdTNorm, null);
};

window.renderMany = (samples) => {
  visualizer.group.visible = false;
  pipeline.renderAccumulated(
    samples,
    (ms, jx, jy) => prepareFrameAt(ms, jx, jy).crowdTNorm,
    scene,
    cameraRig.camera,
    activeEnv,
  );
  cameraRig.setJitter(0, 0);
};

window.setConfig = (cfg = {}) => {
  if (cfg.env) studio.setEnvironment(cfg.env);
  if (cfg.preset && PRESETS[cfg.preset]) studio.selectPreset(cfg.preset);
  if (cfg.style) studio.setStyle(cfg.style);
  if (cfg.timeOfDay) studio.setTimeOfDay(cfg.timeOfDay);
  if (cfg.skyStyle !== undefined) studio.setSkyStyle(cfg.skyStyle);
  window.LOOP = studio.getDurationMs();
};

window.__info = () => ({
  env: studio.state.envId,
  calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  walkers: crowd.count,
  loopMs: window.LOOP,
  size: [cameraRig.pixelWidth, cameraRig.pixelHeight],
  bev: studio.state.bevMode,
});

// Automated solid-collision audit across N timestamps (checks every walker against every building & chair!)
window.__auditCollisions = (steps = 40) => {
  const obs = activeEnv?.obstacles;
  if (!obs) return { checked: 0, polyHits: 0, circleHits: 0 };
  const polys = obs.polys || [];
  const circles = obs.circles || [];
  const ptInPoly = (px, pz, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
      if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) inside = !inside;
    }
    return inside;
  };
  let polyHits = 0;
  let circleHits = 0;
  let checked = 0;
  const dur = studio.getDurationMs();
  for (let s = 0; s < steps; s++) {
    prepareFrameAt((s / steps) * dur, 0, 0);
    const allFigs = [...crowd.walkers.map((w) => w.fig), ...crowd.swapWalkers.map((w) => w.fig)];
    for (const fig of allFigs) {
      if (!fig.group.visible) continue;
      const x = fig.group.position.x;
      const y = fig.group.position.y;
      const z = fig.group.position.z;
      checked++;
      if (y < 1.5) {
        for (const b of polys) {
          if (x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && ptInPoly(x, z, b.pts)) {
            polyHits++;
            break;
          }
        }
      }
      for (const c of circles) {
        if (Math.abs((c.y ?? 0) - y) > 2.0) continue;
        if (Math.hypot(x - c.x, z - c.z) < c.r * 0.92) {
          circleHits++;
          break;
        }
      }
    }
  }
  return { checked, polyHits, circleHits };
};

// Automated walking-speed, always-moving & obstacle-turning audit
window.__auditMotion = (t0Ms = 500, dtMs = 500) => {
  prepareFrameAt(t0Ms, 0, 0);
  const p0 = crowd.walkers.map((w) => ({
    vis: w.fig.group.visible,
    x: w.fig.group.position.x,
    z: w.fig.group.position.z,
    yaw: w.fig.group.rotation.y,
    hip: Math.abs(w.fig.legL.hip.rotation.x),
  }));
  prepareFrameAt(t0Ms + dtMs, 0, 0);
  let visibleCount = 0;
  let minSpd = 999, maxSpd = 0, sumSpd = 0, treadmills = 0, stopped = 0;
  const dtS = dtMs / 1000;
  for (let i = 0; i < crowd.walkers.length; i++) {
    const w = crowd.walkers[i];
    if (!p0[i].vis || !w.fig.group.visible) continue;
    visibleCount++;
    const spd = Math.hypot(w.fig.group.position.x - p0[i].x, w.fig.group.position.z - p0[i].z) / dtS;
    const hip = Math.max(p0[i].hip, Math.abs(w.fig.legL.hip.rotation.x));
    if (spd < 0.25 && hip > 0.12) treadmills++;
    if (spd < 0.45) stopped++;
    if (spd < minSpd) minSpd = spd;
    if (spd > maxSpd) maxSpd = spd;
    sumSpd += spd;
  }
  // Track how many walkers actively changed direction (>15 deg) across the 10-second loop!
  const yawsStart = p0.map((p) => p.yaw);
  const maxYawDelta = new Array(crowd.walkers.length).fill(0);
  for (let s = 1; s <= 20; s++) {
    prepareFrameAt(s * 500, 0, 0);
    for (let i = 0; i < crowd.walkers.length; i++) {
      if (!crowd.walkers[i].fig.group.visible) continue;
      let d = crowd.walkers[i].fig.group.rotation.y - yawsStart[i];
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > maxYawDelta[i]) maxYawDelta[i] = Math.abs(d);
    }
  }
  const turners = maxYawDelta.filter((a) => a > 0.26).length;
  return {
    visibleCrowd: visibleCount,
    avgSpeedMs: visibleCount ? Number((sumSpd / visibleCount).toFixed(2)) : 0,
    minSpeedMs: visibleCount ? Number(minSpd.toFixed(2)) : 0,
    maxSpeedMs: visibleCount ? Number(maxSpd.toFixed(2)) : 0,
    stopped,
    treadmills,
    turners,
  };
};

// Automated static-asset invariance audit: verifies ZERO static props drift or scale during dolly / presets!
window.__auditStaticAssets = () => {
  const staticMeshes = [];
  const collectStatic = (obj) => {
    // Skip dynamic subtrees (noMerge vehicles, trains, boats, steam, rain, petals, seated actors)
    if (obj.userData && obj.userData.noMerge) return;
    if (obj.isMesh && !obj.isInstancedMesh) {
      staticMeshes.push(obj);
    }
    if (obj.children) {
      for (const ch of obj.children) collectStatic(ch);
    }
  };
  collectStatic(activeEnv.root);
  const snap = (ms) => {
    prepareFrameAt(ms, 0, 0);
    activeEnv.root.updateMatrixWorld(true);
    const vPos = new THREE.Vector3();
    const vQuat = new THREE.Quaternion();
    const vScale = new THREE.Vector3();
    return staticMeshes.map((m) => {
      m.matrixWorld.decompose(vPos, vQuat, vScale);
      return [vPos.x, vPos.y, vPos.z, vScale.x, vScale.y, vScale.z];
    });
  };
  const base = snap(200);
  let maxPosDrift = 0;
  let maxScaleDrift = 0;
  for (const ms of [1400, 3200, 4600, 5800, 8200]) {
    const cur = snap(ms);
    for (let i = 0; i < cur.length; i++) {
      const pd = Math.hypot(cur[i][0] - base[i][0], cur[i][1] - base[i][1], cur[i][2] - base[i][2]);
      const sd = Math.max(
        Math.abs(cur[i][3] - base[i][3]),
        Math.abs(cur[i][4] - base[i][4]),
        Math.abs(cur[i][5] - base[i][5]),
      );
      if (pd > maxPosDrift) maxPosDrift = pd;
      if (sd > maxScaleDrift) maxScaleDrift = sd;
    }
  }
  return {
    checkedMeshes: staticMeshes.length,
    maxPosDrift: Number(maxPosDrift.toFixed(6)),
    maxScaleDrift: Number(maxScaleDrift.toFixed(6)),
  };
};

// Diagnostic helper for Giant Concave vs. Moving-Convex T-Rex illusion verification
window.__getTRexState = () => {
  const tp = activeEnv?.trexPair;
  if (!tp || !tp.loaded) return { loaded: false };
  const q = tp.convexHeadGroup.quaternion;
  const angDeg = Number((2 * Math.acos(Math.min(1, Math.max(-1, Math.abs(q.w)))) * (180 / Math.PI)).toFixed(2));
  return {
    loaded: true,
    concavePos: tp.concaveRoot.position.toArray(),
    convexPos: tp.convexRoot.position.toArray(),
    convexHeadAngleDeg: angDeg,
    convexHeadQuat: [q.x, q.y, q.z, q.w].map((v) => Number(v.toFixed(4))),
  };
};

// Interactive Studio vs Headless Render Mode
let ui = null;
const obsBgDay = new THREE.Color('#273245');
const obsBgNight = new THREE.Color('#131826');

if (!isRenderMode) {
  ui = initStudioUI(studio);
  window.addEventListener('resize', () => studio.handleResize());

  // Optional `?viz=1` launches straight into Camera Motion Visualizer split-screen!
  if (params.get('viz') === '1') {
    ui.setVisualizerMode(true);
  }

  let prevPerf = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(80, now - prevPerf);
    prevPerf = now;

    if (studio.state.playing) {
      studio.state.timelineMs += dt * studio.state.speed;
    }

    const { crowdTNorm, metrics, wrappedMs, dur } = prepareFrameAt(studio.state.timelineMs, 0, 0);

    if (studio.state.visualizerMode) {
      // Pass A: Render actual moving camera output into 16:9 side preview canvas
      if (sideRenderCtx) {
        const side = computeSideRenderSize(canvas.width, canvas.height);
        if (pipeline.width !== side.w || pipeline.height !== side.h) {
          pipeline.resize(side.w, side.h);
          cameraRig.setViewportSize(side.w, side.h);
          cameraRig.apply(studio.cameraParams, studio.getOptics());
        }
        visualizer.group.visible = false;
        renderer.setViewport(0, 0, side.w, side.h);
        renderer.setScissor(0, 0, side.w, side.h);
        renderer.setScissorTest(true);
        pipeline.render(scene, cameraRig.camera, activeEnv, crowdTNorm, null);
        renderer.setScissorTest(false);

        // Copy WebGL bottom-left sub-rect to crisp 16:9 side preview canvas
        sideRenderCtx.drawImage(
          canvas,
          0,
          canvas.height - side.h,
          side.w,
          side.h,
          0,
          0,
          sideRenderCanvas.width,
          sideRenderCanvas.height,
        );
      }

      // Pass B: Render interactive 3D Observer Camera showing scene + moving camera frustum + trajectory!
      visualizer.group.visible = true;
      visualizer.update(studio.cameraParams, studio.getPreset(), 16 / 9, studio.getOptics(), metrics);
      visualizer.updateObserverCamera(canvas.width / Math.max(1, canvas.height));

      renderer.setViewport(0, 0, canvas.width, canvas.height);
      renderer.setRenderTarget(null);
      scene.background = studio.state.timeOfDay === 'night' ? obsBgNight : obsBgDay;
      const prevOutCS = renderer.outputColorSpace;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.clear();
      renderer.render(scene, visualizer.observerCam);
      renderer.outputColorSpace = prevOutCS;
      scene.background = null;

      // Pass C: Update live 2D parameter curves canvas
      visualizer.drawCurves(curvesCanvas, studio.getPreset(), wrappedMs, studio.mode, studio.cameraParams);
    } else {
      visualizer.group.visible = false;
      renderer.setViewport(0, 0, canvas.width, canvas.height);
      pipeline.render(scene, cameraRig.camera, activeEnv, crowdTNorm, null);
    }

    ui.syncFrame(studio.cameraParams, metrics, wrappedMs, dur, crowdTNorm);
  }
  requestAnimationFrame(animate);
} else {
  window.render(0);
}

window.READY = Promise.all([
  document.fonts ? document.fonts.ready : Promise.resolve(),
  activeEnv && activeEnv.ready ? activeEnv.ready : Promise.resolve(),
]).then(() => {
  if (isRenderMode) window.render(0);
  return true;
});
