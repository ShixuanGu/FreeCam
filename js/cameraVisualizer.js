import * as THREE from '../vendor/three.module.min.js';
import { getBevDefaults } from './cameraRig.js';

/**
 * 3D Camera Motion Visualizer + Interactive Observer Orbit Camera + Live Parameter Curves Plotter.
 * Renders:
 *  - Physical 3D cinema camera rig moving through the scene (with optional log compression for 750m telephoto!)
 *  - Live 3D frustum pyramid + glowing cyan focus-plane frame (exact framed width W & lens shift H!)
 *  - Ground altitude drop-line & optical axis ray
 *  - Full closed 3D preset trajectory curve with keyframe dots
 *  - 2D real-time parameter curves canvas (FOV, Dist D, Shift Hs, Yaw, Swap lay) with playhead
 */
export class CameraVisualizer {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'CameraMotionVisualizer';
    this.group.visible = false;
    this.scene.add(this.group);

    this.compressTelephoto = true; // true = keeps 750m telephoto visible near crossing; false = true 1:1 meters
    this.regionFrame = { ox: 0, oz: 0, headingDeg: 0, scaleW: 1.0 };

    // Interactive third-person Observer Camera
    this.observerCam = new THREE.PerspectiveCamera(44, 16 / 9, 0.5, 2500);
    this.orbit = {
      theta: 0.62,    // azimuth around target (rad)
      phi: 0.54,      // elevation angle above ground (rad)
      radius: 56,     // distance from target (m)
      target: new THREE.Vector3(0, 4, 2),
    };
    this.updateObserverCamera(16 / 9);

    this._buildCameraModel();
    this._buildFrustumGeometry();
    this._buildTrajectoryGeometry();
    this._buildGroundGrid();
  }

  _buildCameraModel() {
    this.camModel = new THREE.Group();
    const bodyMat = new THREE.MeshBasicMaterial({ color: '#1F2433' });
    const trimMat = new THREE.MeshBasicMaterial({ color: '#FF6B4A' });
    const lensMat = new THREE.MeshBasicMaterial({ color: '#58C4FF' });
    const beaconMat = new THREE.MeshBasicMaterial({ color: '#FF3B30' });

    // Cinema camera chassis (scaled generously so it reads clearly from observer distance!)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.55), bodyMat);
    body.position.set(0, 0, 0.55);
    this.camModel.add(body);

    // Top handle / accent stripe
    const accent = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.14, 1.60), trimMat);
    accent.position.set(0, 0.45, 0.55);
    this.camModel.add(accent);

    // Lens barrel pointing toward -Z
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.95, 16), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0, -0.52);
    this.camModel.add(barrel);

    // Glowing front glass lens ring
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.08, 16), lensMat);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(0, 0, -0.98);
    this.camModel.add(glass);

    // Glowing red REC indicator beacon on top
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), beaconMat);
    beacon.position.set(0, 0.72, 0.35);
    this.camModel.add(beacon);

    this.group.add(this.camModel);
  }

  _buildFrustumGeometry() {
    // 1. Frustum edge wireframe (4 rays from lens -> 4 corners of focus plane + 4 edges of focus plane = 8 segments)
    const frustumPos = new Float32Array(8 * 2 * 3);
    const frustumGeo = new THREE.BufferGeometry();
    frustumGeo.setAttribute('position', new THREE.BufferAttribute(frustumPos, 3));
    this.frustumLines = new THREE.LineSegments(
      frustumGeo,
      new THREE.LineBasicMaterial({ color: '#FF784F', transparent: true, opacity: 0.95 }),
    );
    this.frustumLines.frustumCulled = false;
    this.group.add(this.frustumLines);

    // 2. Focus-plane bold cyan rectangle (exact width W & shifted height locked at zf!)
    const focusBorderPos = new Float32Array(5 * 3);
    const focusBorderGeo = new THREE.BufferGeometry();
    focusBorderGeo.setAttribute('position', new THREE.BufferAttribute(focusBorderPos, 3));
    this.focusBorder = new THREE.Line(
      focusBorderGeo,
      new THREE.LineBasicMaterial({ color: '#47E5FF' }),
    );
    this.focusBorder.frustumCulled = false;
    this.group.add(this.focusBorder);

    // 3. Subtle translucent cyan fill inside the focus plane so you immediately see the framed area
    const quadGeo = new THREE.BufferGeometry();
    quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 3), 3));
    this.focusFill = new THREE.Mesh(
      quadGeo,
      new THREE.MeshBasicMaterial({
        color: '#38D9FF',
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.focusFill.frustumCulled = false;
    this.group.add(this.focusFill);

    // 4. Depth-of-Field Near & Far Focus Zone wireframes (mint green when Aperture DoF is active!)
    const makeDofBorder = (opacity) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 3), 3));
      const line = new THREE.Line(
        g,
        new THREE.LineBasicMaterial({ color: '#38D399', transparent: true, opacity }),
      );
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(line);
      return line;
    };
    this.dofNearBorder = makeDofBorder(0.75);
    this.dofFarBorder = makeDofBorder(0.55);

    // 5. Optical center ray (camera lens -> focus center) & ground drop-line (camera -> y=0)
    const auxGeo = new THREE.BufferGeometry();
    auxGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3), 3));
    this.auxLines = new THREE.LineSegments(
      auxGeo,
      new THREE.LineBasicMaterial({ color: '#FACC15', transparent: true, opacity: 0.85 }),
    );
    this.auxLines.frustumCulled = false;
    this.group.add(this.auxLines);

    // Ground projection disc directly beneath camera
    this.groundMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.75, 20),
      new THREE.MeshBasicMaterial({ color: '#FACC15', side: THREE.DoubleSide }),
    );
    this.groundMarker.rotation.x = -Math.PI / 2;
    this.groundMarker.position.y = 0.08;
    this.group.add(this.groundMarker);
  }

  _buildTrajectoryGeometry() {
    const MAX_PTS = 200;
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_PTS * 3), 3));
    this.trajectoryLine = new THREE.Line(
      trajGeo,
      new THREE.LineBasicMaterial({ color: '#F59E0B', transparent: true, opacity: 0.85 }),
    );
    this.trajectoryLine.frustumCulled = false;
    this.group.add(this.trajectoryLine);
    this._lastPresetId = null;
    this._lastCompress = null;
  }

  _buildGroundGrid() {
    // Subtle reference scale ring / grid around the active region center
    this.groundGrid = new THREE.GridHelper(130, 26, '#3B82F6', '#475569');
    this.groundGrid.position.set(0, 0.03, -8);
    this.groundGrid.material.transparent = true;
    this.groundGrid.material.opacity = 0.26;
    this.group.add(this.groundGrid);
  }

  setRegionFrame(rf) {
    this.regionFrame = rf || { ox: 0, oz: 0, headingDeg: 0, baseY: 0, scaleW: 1.0 };
    this._lastPresetId = null;
    const by = this.regionFrame.baseY || 0;
    if (this.groundGrid) {
      this.groundGrid.position.set(this.regionFrame.ox || 0, 0.03, this.regionFrame.oz || 0);
    }
    this.orbit.target.set(this.regionFrame.ox || 0, by + 5, this.regionFrame.oz || 0);
    this.orbit.theta = THREE.MathUtils.degToRad((this.regionFrame.headingDeg || 0) + 38);
  }

  /**
   * Map real optical distance D to visual display distance (optional log compression above 24 m).
   */
  _visDistance(D) {
    if (!this.compressTelephoto || D <= 24) return D;
    return 24 + 16 * Math.log10(D / 24);
  }

  _computeDisplayPose(p, aspect = 16 / 9, optics = null) {
    const rf = this.regionFrame || { ox: 0, oz: 0, headingDeg: 0, scaleW: 1.0 };
    const baseFov = Math.max(0.35, Math.min(138, p.fov));
    const fishMode = optics?.fisheyeMode || 0;
    const fishK = fishMode > 0 ? Math.max(0, Math.min(1, optics?.fisheyeStrength ?? 0.72)) : 0;
    const fishTargetFov = Math.max(80, Math.min(138, optics?.fisheyeFov ?? 122));
    let fovClamped = baseFov;
    if (fishMode === 2 && fishK > 0.01) {
      fovClamped = Math.min(138, Math.max(baseFov, THREE.MathUtils.lerp(baseFov, fishTargetFov, Math.min(1, 0.55 + fishK * 0.45))));
    } else if (fishMode === 1 && fishK > 0.01) {
      fovClamped = Math.min(136, THREE.MathUtils.lerp(baseFov, Math.max(baseFov, fishTargetFov), fishK * 0.82));
    }
    const W = Math.max(0.5, Math.min(500, p.W * (rf.scaleW ?? 1.0)));
    const hf = THREE.MathUtils.degToRad(fovClamped);
    const halfTanH = Math.tan(hf * 0.5);
    const D_real = (W * 0.5) / halfTanH;
    const D_vis = this._visDistance(D_real);

    const hRad = THREE.MathUtils.degToRad(rf.headingDeg || 0);
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);
    const focusX = (rf.ox || 0) + p.x * cosH + p.zf * sinH;
    const focusZ = (rf.oz || 0) - p.x * sinH + p.zf * cosH;

    const yw = THREE.MathUtils.degToRad((p.yaw || 0) + (rf.headingDeg || 0));
    const sinY = Math.sin(yw);
    const cosY = Math.cos(yw);

    const baseY = rf.baseY || 0;
    const te = Math.tan(THREE.MathUtils.degToRad(p.el || 0));
    const camX = focusX + sinY * D_vis;
    const camZ = focusZ + cosY * D_vis;
    const camY = baseY + p.y + D_vis * te;

    const H_world = W / aspect;
    const yCenter = baseY + p.y - (p.H || 0) * (H_world * 0.5);
    const rightX = cosY;
    const rightZ = -sinY;

    const hw = W * 0.5;
    const hh = H_world * 0.5;
    const fc = new THREE.Vector3(focusX, yCenter, focusZ);
    const cTL = new THREE.Vector3(fc.x - rightX * hw, fc.y + hh, fc.z - rightZ * hw);
    const cTR = new THREE.Vector3(fc.x + rightX * hw, fc.y + hh, fc.z + rightZ * hw);
    const cBR = new THREE.Vector3(fc.x + rightX * hw, fc.y - hh, fc.z + rightZ * hw);
    const cBL = new THREE.Vector3(fc.x - rightX * hw, fc.y - hh, fc.z - rightZ * hw);

    return {
      pos: new THREE.Vector3(camX, camY, camZ),
      yawRad: yw,
      D_real,
      D_vis,
      fc,
      corners: [cTL, cTR, cBR, cBL],
    };
  }

  rebuildTrajectory(preset, aspect = 16 / 9) {
    if (!preset) return;
    this._lastPresetId = preset.id;
    this._lastCompress = this.compressTelephoto;
    const dur = preset.timeline.durationMs;
    const N = 180;
    const arr = this.trajectoryLine.geometry.attributes.position.array;
    for (let i = 0; i <= N; i++) {
      const ms = (i / N) * dur;
      const s = preset.timeline.sample(ms);
      const pose = this._computeDisplayPose(s, aspect);
      arr[i * 3] = pose.pos.x;
      arr[i * 3 + 1] = pose.pos.y;
      arr[i * 3 + 2] = pose.pos.z;
    }
    this.trajectoryLine.geometry.setDrawRange(0, N + 1);
    this.trajectoryLine.geometry.attributes.position.needsUpdate = true;
  }

  update(p, preset, aspect = 16 / 9, optics = null, metrics = null) {
    if (preset && (preset.id !== this._lastPresetId || this.compressTelephoto !== this._lastCompress)) {
      this.rebuildTrajectory(preset, aspect);
    }

    const pose = this._computeDisplayPose(p, aspect, optics);
    const { pos, yawRad, fc, corners, D_real } = pose;
    const [cTL, cTR, cBR, cBL] = corners;

    // Position & level-orient the 3D camera body (strictly level, matching architectural rig!)
    this.camModel.position.copy(pos);
    this.camModel.rotation.set(0, yawRad, 0);
    // Keep camera icon nicely readable even if observer zooms way out
    const obsDist = this.observerCam.position.distanceTo(pos);
    const iconScale = Math.max(0.85, Math.min(3.2, obsDist / 48));
    this.camModel.scale.setScalar(iconScale);

    // Update frustum rays (4 rays from lens -> focus plane corners + 4 focus edges)
    const fArr = this.frustumLines.geometry.attributes.position.array;
    const segs = [
      [pos, cTL], [pos, cTR], [pos, cBR], [pos, cBL],
      [cTL, cTR], [cTR, cBR], [cBR, cBL], [cBL, cTL],
    ];
    let k = 0;
    for (const [a, b] of segs) {
      fArr[k++] = a.x; fArr[k++] = a.y; fArr[k++] = a.z;
      fArr[k++] = b.x; fArr[k++] = b.y; fArr[k++] = b.z;
    }
    this.frustumLines.geometry.attributes.position.needsUpdate = true;

    // Update cyan focus-plane border
    const bArr = this.focusBorder.geometry.attributes.position.array;
    const loop = [cTL, cTR, cBR, cBL, cTL];
    for (let i = 0; i < 5; i++) {
      bArr[i * 3] = loop[i].x;
      bArr[i * 3 + 1] = loop[i].y;
      bArr[i * 3 + 2] = loop[i].z;
    }
    this.focusBorder.geometry.attributes.position.needsUpdate = true;

    // Update translucent focus-plane quad
    const qArr = this.focusFill.geometry.attributes.position.array;
    const tris = [cTL, cTR, cBR, cTL, cBR, cBL];
    for (let i = 0; i < 6; i++) {
      qArr[i * 3] = tris[i].x;
      qArr[i * 3 + 1] = tris[i].y;
      qArr[i * 3 + 2] = tris[i].z;
    }
    this.focusFill.geometry.attributes.position.needsUpdate = true;

    // Update yellow optical axis + vertical altitude drop-line to ground
    const aArr = this.auxLines.geometry.attributes.position.array;
    // Ray 1: camera -> focus center
    aArr[0] = pos.x; aArr[1] = pos.y; aArr[2] = pos.z;
    aArr[3] = fc.x;  aArr[4] = fc.y;  aArr[5] = fc.z;
    // Ray 2: camera -> ground projection
    aArr[6] = pos.x; aArr[7] = pos.y; aArr[8] = pos.z;
    aArr[9] = pos.x; aArr[10] = 0.08; aArr[11] = pos.z;
    this.auxLines.geometry.attributes.position.needsUpdate = true;

    // Update mint Depth-of-Field Near & Far focus planes when Aperture DoF is enabled
    const showDof = Boolean(optics?.dofOn && metrics && Number.isFinite(metrics.dofNear));
    this.dofNearBorder.visible = showDof;
    this.dofFarBorder.visible = showDof && Number.isFinite(metrics.dofFar) && metrics.dofFar < D_real * 3.5;
    if (showDof) {
      const writeScaledPlane = (line, frac) => {
        const f = Math.max(0.08, Math.min(2.6, frac));
        const arr = line.geometry.attributes.position.array;
        const pts = [cTL, cTR, cBR, cBL, cTL];
        for (let i = 0; i < 5; i++) {
          arr[i * 3]     = pos.x + (pts[i].x - pos.x) * f;
          arr[i * 3 + 1] = pos.y + (pts[i].y - pos.y) * f;
          arr[i * 3 + 2] = pos.z + (pts[i].z - pos.z) * f;
        }
        line.geometry.attributes.position.needsUpdate = true;
      };
      writeScaledPlane(this.dofNearBorder, metrics.dofNear / Math.max(0.5, D_real));
      if (this.dofFarBorder.visible) {
        writeScaledPlane(this.dofFarBorder, metrics.dofFar / Math.max(0.5, D_real));
      }
    }

    this.groundMarker.position.set(pos.x, 0.08, pos.z);
  }

  setObserverView(viewName, envId = null) {
    const ox = this.regionFrame?.ox || 0;
    const oz = this.regionFrame?.oz || 0;
    const by = this.regionFrame?.baseY || 0;
    const hDeg = this.regionFrame?.headingDeg || 0;
    if (viewName === 'iso') {
      this.orbit.theta = THREE.MathUtils.degToRad(hDeg + 38);
      this.orbit.phi = 0.52;
      this.orbit.radius = 64;
      this.orbit.target.set(ox, by + 4, oz);
    } else if (viewName === 'top') {
      const bd = getBevDefaults(envId || 'harvard_yard');
      this.orbit.theta = 0;
      this.orbit.phi = 1.50;
      this.orbit.radius = Math.max(140, bd.W * 1.12);
      this.orbit.target.set(bd.x, 0, bd.z);
    } else if (viewName === 'side') {
      this.orbit.theta = THREE.MathUtils.degToRad(hDeg + 90);
      this.orbit.phi = 0.16;
      this.orbit.radius = 68;
      this.orbit.target.set(ox, by + 5, oz);
    }
  }

  updateObserverCamera(aspect) {
    const o = this.orbit;
    o.phi = Math.max(0.06, Math.min(1.52, o.phi));
    o.radius = Math.max(12, Math.min(900, o.radius));
    const cx = o.target.x + o.radius * Math.cos(o.phi) * Math.sin(o.theta);
    const cy = o.target.y + o.radius * Math.sin(o.phi);
    const cz = o.target.z + o.radius * Math.cos(o.phi) * Math.cos(o.theta);
    this.observerCam.aspect = Math.max(0.2, aspect);
    this.observerCam.position.set(cx, cy, cz);
    this.observerCam.lookAt(o.target);
    this.observerCam.updateProjectionMatrix();
    this.observerCam.updateMatrixWorld(true);
  }

  /**
   * Draw live parameter-change curves (FOV, Dist D, Lens Shift H, Yaw, Swap lay) onto a 2D canvas.
   */
  drawCurves(canvas, preset, currentMs, mode, liveParams) {
    if (!canvas || !preset) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || 500;
    const cssH = canvas.clientHeight || 110;
    const pw = Math.round(cssW * dpr);
    const ph = Math.round(cssH * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }

    const g = canvas.getContext('2d');
    g.save();
    g.scale(dpr, dpr);
    g.clearRect(0, 0, cssW, cssH);

    const padL = 8;
    const padR = 8;
    const padT = 22;
    const padB = 10;
    const plotW = Math.max(20, cssW - padL - padR);
    const plotH = Math.max(20, cssH - padT - padB);

    // Subtle horizontal guide lines (0%, 50%, 100%)
    g.strokeStyle = 'rgba(255,255,255,0.08)';
    g.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const y = padT + plotH * f;
      g.beginPath();
      g.moveTo(padL, y);
      g.lineTo(padL + plotW, y);
      g.stroke();
    }

    const dur = preset.timeline.durationMs;
    const N = 120;

    // Curve definitions normalized cleanly to [0, 1]
    const curves = [
      {
        label: 'FOV',
        color: '#ff7854',
        fn: (s) => Math.log(Math.max(0.5, s.fov) / 0.5) / Math.log(120 / 0.5),
      },
      {
        label: 'Dist D',
        color: '#5bb8ff',
        fn: (s) => {
          const D = (s.W * 0.5) / Math.tan(THREE.MathUtils.degToRad(Math.max(0.5, s.fov)) * 0.5);
          return Math.log(Math.max(2, D) / 2) / Math.log(1200 / 2);
        },
      },
      {
        label: 'Shift H',
        color: '#facc15',
        fn: (s) => (s.H + 1.4) / 3.2,
      },
      {
        label: 'Yaw',
        color: '#b896ff',
        fn: (s) => (s.yaw + 60) / 120,
      },
      {
        label: 'Elev el',
        color: '#4de0a5',
        fn: (s) => ((s.el ?? 0) + 8) / 50,
      },
    ];

    // Legend along top edge
    g.font = '600 10px Consolas, monospace';
    g.textBaseline = 'middle';
    let lx = padL + 2;
    for (const c of curves) {
      g.fillStyle = c.color;
      g.fillRect(lx, 9, 8, 3);
      g.fillStyle = 'rgba(235, 240, 250, 0.85)';
      g.fillText(c.label, lx + 12, 10.5);
      lx += g.measureText(c.label).width + 24;
    }

    // Sample preset curves
    const samples = [];
    for (let i = 0; i <= N; i++) {
      samples.push(preset.timeline.sample((i / N) * dur));
    }

    for (const c of curves) {
      g.strokeStyle = c.color;
      g.lineWidth = 1.7;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const x = padL + (i / N) * plotW;
        const v = Math.max(0.04, Math.min(0.96, c.fn(samples[i])));
        const y = padT + (1 - v) * plotH;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }

    // Playhead cursor & live riding dots
    const u = (((currentMs % dur) + dur) % dur) / dur;
    const px = padL + u * plotW;
    g.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    g.lineWidth = 1.25;
    g.beginPath();
    g.moveTo(px, padT - 2);
    g.lineTo(px, padT + plotH + 2);
    g.stroke();

    const curS = mode === 'manual' ? liveParams : preset.timeline.sample(currentMs);
    for (const c of curves) {
      const v = Math.max(0.04, Math.min(0.96, c.fn(curS)));
      const y = padT + (1 - v) * plotH;
      g.fillStyle = c.color;
      g.beginPath();
      g.arc(px, y, 3.6, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#0d1018';
      g.lineWidth = 1;
      g.stroke();
    }

    g.restore();
  }
}
