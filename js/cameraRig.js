import * as THREE from '../vendor/three.module.min.js';

/**
 * Named architectural shots tuned to our meter-scale Japanese street crossing.
 * Camera is strictly level (no pitch) so verticals stay vertical like an illustration.
 *   x, y : camera horizontal offset & base height (m)
 *   zf   : focus plane Z coordinate (m)
 *   W    : horizontal width framed at the focus plane (m)
 *   fov  : horizontal field of view (degrees) — ~2 deg flattens depth; 28-90 deg opens deep 3D
 *   H    : vertical lens shift (-1 horizon at bottom, 0 center, +1 top)
 *   el   : architectural elevation look-down angle (deg) achieved via camera height + lens shift
 *   yaw  : orbit angle around focus point (deg)
 *   lay  : hidden depth-swap morph [0 = flat row, 1 = deep diagonal]
 *   cs   : swap-cone scale compensation
 */
export const SHOTS = {
  flat:   { x: 0.0,  y: 3.6, zf: -14.0, W: 26.5, fov: 2.0,  H: -0.46, el: 0,  yaw: 0,   lay: 0, cs: 1.0 },
  worm:   { x: 0.25, y: 0.85, zf: 2.2,  W: 16.5, fov: 88.0, H: -0.62, el: 0,  yaw: 0,   lay: 0, cs: 1.0 },
  high:   { x: 0.0,  y: 8.8, zf: -2.0,  W: 18.0, fov: 42.0, H: 1.25,  el: 0,  yaw: 0,   lay: 0, cs: 1.0 },
  diag:   { x: 0.35, y: 5.2, zf: 1.8,   W: 13.5, fov: 78.0, H: 0.62,  el: 0,  yaw: 0,   lay: 0, cs: 1.0 },
  low:    { x: -0.2, y: 2.4, zf: 2.4,   W: 12.2, fov: 74.0, H: 0.08,  el: 0,  yaw: 0,   lay: 0, cs: 1.0 },
  // Right corner view pair: starts flat telephoto (isometric drawing look), then opens into 3D
  corRT:  { x: 1.4,  y: 1.8, zf: 0.5,   W: 17.5, fov: 3.6,  H: -0.10, el: 12, yaw: -24, lay: 0, cs: 1.0 },
  corRW:  { x: 1.4,  y: 1.8, zf: 0.5,   W: 14.5, fov: 32.0, H: -0.10, el: 12, yaw: -24, lay: 0, cs: 1.0 },
  // Left corner view pair: flat telephoto first, then opens deep into 3D
  corLT:  { x: -0.8, y: 1.3, zf: -2.5,  W: 20.5, fov: 3.6,  H: -0.18, el: 20, yaw: 32,  lay: 0, cs: 1.0 },
  corLW:  { x: -0.8, y: 1.3, zf: -2.5,  W: 15.8, fov: 46.0, H: -0.18, el: 20, yaw: 32,  lay: 0, cs: 1.0 },
  // Bullet-time heroic sweeping corner low-angle
  bulletA:{ x: 0.5,  y: 1.45, zf: 0.2,  W: 14.2, fov: 80.0, H: -0.35, el: 4,  yaw: -26, lay: 0, cs: 1.0 },
  bulletB:{ x: -0.5, y: 2.1,  zf: -0.6, W: 13.8, fov: 76.0, H: -0.10, el: 10, yaw: 28,  lay: 0, cs: 1.0 },
};

function drift(base, mod) {
  const out = { ...base };
  for (const [k, v] of Object.entries(mod)) {
    if (k === 'W') out.W = base.W * v;
    else if (k === 'lay' || k === 'cs' || k === 'fov') out[k] = v;
    else out[k] = (base[k] ?? 0) + v;
  }
  return out;
}

const KEYS_LIB = {
  ...SHOTS,
  flat2:   drift(SHOTS.flat,   { W: 0.965 }),
  flatD:   drift(SHOTS.flat,   { W: 0.985, lay: 0 }),
  flat2D:  drift(SHOTS.flat,   { W: 0.965, lay: 0 }),
  worm2:   drift(SHOTS.worm,   { x: 0.35, W: 0.94 }),
  high2:   drift(SHOTS.high,   { x: -0.4, W: 0.94 }),
  diag2:   drift(SHOTS.diag,   { x: -0.3, W: 0.93 }),
  low2:    drift(SHOTS.low,    { x: 0.35, W: 0.94 }),
  corRT2:  drift(SHOTS.corRT,  { W: 0.96, yaw: 2.2 }),
  corRW2:  drift(SHOTS.corRW,  { W: 0.95, yaw: -2.0 }),
  corLT2:  drift(SHOTS.corLT,  { W: 0.96, yaw: -2.2 }),
  corLW2:  drift(SHOTS.corLW,  { W: 0.95, yaw: 2.0 }),
  corLT_0: drift(SHOTS.corLT,  { lay: 0 }),
  corLT2_0:drift(SHOTS.corLT,  { W: 0.96, yaw: -2.2, lay: 0 }),
  corLW_0: drift(SHOTS.corLW,  { lay: 0 }),
  corLW2_0:drift(SHOTS.corLW,  { W: 0.95, yaw: 2.0, lay: 0 }),
};

/**
 * Compile a keyframe timeline into a Fritsch-Carlson monotone cubic interpolator.
 * W and fov are interpolated in log space so dolly-zoom visual velocity is silky smooth.
 */
function compileTimeline(durationMs, keyframes, timeWarper = null) {
  const times = keyframes.map((k) => k[0]);
  const vals = keyframes.map((k) => {
    const s = typeof k[1] === 'string' ? KEYS_LIB[k[1]] : k[1];
    return [
      s.x,
      s.y,
      s.zf,
      Math.log(Math.max(0.5, s.W)),
      Math.log(Math.max(0.5, s.fov)),
      s.H,
      s.lay ?? 0,
      s.cs ?? 1.25,
      s.yaw ?? 0,
      s.el ?? 0,
    ];
  });

  const dims = vals[0].length;
  const n = times.length;

  // Fritsch-Carlson monotone Hermite tangents per channel
  const slopes = Array.from({ length: dims }, (_, j) => {
    const d = [];
    const m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      d.push((vals[i + 1][j] - vals[i][j]) / Math.max(1e-6, times[i + 1] - times[i]));
    }
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) {
      m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) * 0.5;
    }
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) {
        m[i] = 0;
        m[i + 1] = 0;
        continue;
      }
      const a = m[i] / d[i];
      const b = m[i + 1] / d[i];
      const h2 = a * a + b * b;
      if (h2 > 9) {
        const t = 3 / Math.sqrt(h2);
        m[i] = t * a * d[i];
        m[i + 1] = t * b * d[i];
      }
    }
    m[0] = 0;
    m[n - 1] = 0;
    return m;
  });

  function sample(ms) {
    const t = ((ms % durationMs) + durationMs) % durationMs;
    let k = 0;
    while (k < n - 2 && t >= times[k + 1]) k++;
    const h = Math.max(1e-6, times[k + 1] - times[k]);
    const u = Math.min(1, Math.max(0, (t - times[k]) / h));
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    const v = new Array(dims);
    for (let j = 0; j < dims; j++) {
      v[j] = h00 * vals[k][j] + h10 * h * slopes[j][k] + h01 * vals[k + 1][j] + h11 * h * slopes[j][k + 1];
    }

    return {
      x: v[0],
      y: v[1],
      zf: v[2],
      W: Math.exp(v[3]),
      fov: Math.exp(v[4]),
      H: v[5],
      lay: Math.min(1, Math.max(0, v[6])),
      cs: v[7],
      yaw: v[8],
      el: v[9],
    };
  }

  return {
    durationMs,
    sample,
    crowdTimeNorm(ms) {
      const u = (((ms % durationMs) + durationMs) % durationMs) / durationMs;
      return timeWarper ? timeWarper(u) : u;
    },
  };
}

// Smoothstep helper for 4D Bullet-Time warp
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * Built-in Optical Illusion Presets.
 * Every preset is a seamless loop ready for real-time preview OR offline MP4 export.
 */
export const PRESETS = {
  full_loop: {
    id: 'full_loop',
    name: 'Full Illusion Loop',
    badge: 'SimCraft Signature',
    description: 'Flat 2° → Worm’s Eye 88° → Corner Flat→3D → Telephoto Hold → High Wide 78° → Left Corner → Flat.',
    timeline: compileTimeline(10000, [
      [0,     'flat2'],
      [580,   'flat'],
      [1150,  'worm'],
      [1820,  'worm2'],
      [2260,  'corRT'],
      [2720,  'corRT2'],
      [3380,  'corRW'],
      [3860,  'flat'],
      [4380,  'flatD'],   // hidden swap happens while 2° telephoto flattens depth!
      [4860,  'flat2D'],
      [5360,  'diag'],
      [6150,  'diag2'],
      [6600,  'corLT'],
      [7050,  'corLT2'],
      [7760,  'corLW'],
      [8220,  'low'],
      [9180,  'low2'],
      [9680,  'flat2D'],
      [9880,  'flat2'],
      [10000, 'flat2'],
    ]),
  },

  dolly_zoom: {
    id: 'dolly_zoom',
    name: 'Vertigo Dolly Zoom',
    badge: '2° ↔ 88°',
    description: 'Pure level dolly zoom keeping the crossing width locked while depth explodes from 500 m to 8 m.',
    timeline: compileTimeline(7000, [
      [0,    'flat'],
      [650,  'flat2'],
      [2400, 'worm'],
      [3500, 'worm2'],
      [4400, 'high'],
      [5100, 'high2'],
      [6450, 'flat2'],
      [7000, 'flat'],
    ]),
  },

  depth_swap: {
    id: 'depth_swap',
    name: 'Telephoto ↔ 3D Reveal',
    badge: '2° ↔ 78°',
    description: 'Alternates compressed 2° telephoto flatness with deep 78° architectural 3D while all static geometry stays anchored.',
    timeline: compileTimeline(8000, [
      [0,    'flat'],
      [600,  'flat2'],
      [1550, 'diag2'],   // brief wide glimpse while still row? Let's show row in 3D first!
      [1550, drift(SHOTS.diag, { lay: 0 })],
      [2300, drift(SHOTS.diag, { lay: 0, x: -0.3, W: 0.94 })],
      [3100, 'flat'],
      [3850, 'flatD'],   // SECRET DEPTH SWAP while view is completely flat!
      [4250, 'flat2D'],
      [5100, 'diag'],
      [6200, 'diag2'],
      [7100, 'flat2D'],
      [7700, 'flat'],    // swap back while flat
      [8000, 'flat'],
    ]),
  },

  corner_reveal: {
    id: 'corner_reveal',
    name: 'Corner Flat → 3D',
    badge: 'Isometric Pop',
    description: 'Swings to both street corners in flat 3.6° elevation that reads like a drawing, then pops into 3D.',
    timeline: compileTimeline(9000, [
      [0,    'flat2'],
      [650,  'flat'],
      [1500, 'corRT'],
      [2200, 'corRT2'],
      [3250, 'corRW'],
      [3900, 'corRW2'],
      [4700, 'flat'],
      [5450, 'corLT_0'],
      [6150, 'corLT2_0'],
      [7200, 'corLW_0'],
      [7850, 'corLW2_0'],
      [8700, 'flat'],
      [9000, 'flat2'],
    ]),
  },

  bullet_time: {
    id: 'bullet_time',
    name: '4D Bullet-Time Vertigo',
    badge: 'Time Freeze',
    description: 'Pedestrians freeze mid-stride as the camera dolly-zooms into an orbiting 80° street sweep.',
    timeline: compileTimeline(
      9000,
      [
        [0,    'flat'],
        [800,  'flat2'],
        [2100, 'bulletA'],
        [4500, 'worm'],
        [6800, 'bulletB'],
        [8350, 'flat2'],
        [9000, 'flat'],
      ],
      // Custom 4D time curve: walks from u=0..0.22, smoothly freezes mid-stride during u=0.22..0.78, then finishes loop to 1.0!
      (u) => {
        if (u < 0.22) {
          const p = u / 0.22;
          return 0.5 * (p - Math.sin(p * Math.PI * 0.5) * 0.0 + (1 - Math.cos(p * Math.PI * 0.5)) * 0) * 0
            + 0.5 * smoothstep(0, 1, p);
        }
        if (u < 0.78) {
          return 0.5; // FROZEN 4D MOMENT while camera orbits & dolly-zooms!
        }
        const p = (u - 0.78) / 0.22;
        return 0.5 + 0.5 * smoothstep(0, 1, p);
      },
    ),
  },

  trex_illusion: {
    id: 'trex_illusion',
    name: 'T-Rex Concave ↔ Convex',
    badge: 'Head-Follow 3D',
    description: 'Glides across the front sweet spot where BOTH Giant T-Rexes look identical & track you, then orbits sideways to reveal Hollow Static vs. Moving 3D Convex!',
    timeline: compileTimeline(11000, [
      [0,     { x: 0.0, y: 2.9, zf: 0.0, W: 24.0, fov: 3.0,  H: -0.26, el: 8,  yaw:   0, lay: 0, cs: 1.0 }],
      [600,   { x: 0.0, y: 2.9, zf: 0.0, W: 23.6, fov: 3.2,  H: -0.26, el: 8,  yaw:   0, lay: 0, cs: 1.0 }],
      [2200,  { x: 0.0, y: 2.9, zf: 0.0, W: 22.8, fov: 4.2,  H: -0.22, el: 15, yaw: -18, lay: 0, cs: 1.0 }],
      [4000,  { x: 0.0, y: 2.9, zf: 0.0, W: 22.8, fov: 4.6,  H: -0.28, el: 3,  yaw:  18, lay: 0, cs: 1.0 }],
      [5100,  { x: 0.0, y: 2.9, zf: 0.0, W: 22.6, fov: 5.5,  H: -0.24, el: 10, yaw:   4, lay: 0, cs: 1.0 }],
      // Side / elevated 3D reveal exposing static hollow concave paper vs. protruding moving convex head!
      [7300,  { x: -1.6, y: 2.6, zf: 0.0, W: 29.5, fov: 42.0, H:  0.22, el: 22, yaw:  62, lay: 0, cs: 1.0 }],
      [8700,  { x: -1.8, y: 2.6, zf: 0.0, W: 29.0, fov: 44.0, H:  0.24, el: 24, yaw:  66, lay: 0, cs: 1.0 }],
      // Smooth return to front sweet spot — both Giant T-Rexes snap back into identical twins!
      [10500, { x: 0.0, y: 2.9, zf: 0.0, W: 24.0, fov: 3.0,  H: -0.26, el: 8,  yaw:   0, lay: 0, cs: 1.0 }],
      [11000, { x: 0.0, y: 2.9, zf: 0.0, W: 24.0, fov: 3.0,  H: -0.26, el: 8,  yaw:   0, lay: 0, cs: 1.0 }],
    ]),
  },
};

// Fix clean monotonic depth_swap keyframe list (no duplicate timestamp 1550)
PRESETS.depth_swap.timeline = compileTimeline(8400, [
  [0,    'flat'],
  [550,  'flat2'],
  [1450, drift(SHOTS.diag, { lay: 0 })],
  [2350, drift(SHOTS.diag, { lay: 0, x: -0.35, W: 0.94 })],
  [3150, 'flat'],
  [3950, 'flatD'],   // secret depth swap while 2° telephoto hides Z motion
  [4350, 'flat2D'],
  [5250, 'diag'],
  [6450, 'diag2'],
  [7350, 'flat2D'],
  [8050, 'flat'],    // swap back while flat for seamless loop
  [8400, 'flat'],
]);

/**
 * Per-environment iconic regions for region-anchored optical illusion shots.
 * Each region defines a local coordinate frame `{ id, name, ox, oz, headingDeg, nearMargin, scaleW }`
 * so ALL 5 optical illusion presets (Flat->Deep, Dolly Zoom, Hidden Swap, Corner Reveal, Bullet-Time)
 * work seamlessly on every landmark!
 */
export const ENV_REGIONS = {
  harvard_yard: [
    { id: 'statue',    name: 'John Harvard Statue', ox: -64.0,  oz: -18.0, headingDeg: -90, nearMargin: 48, scaleW: 0.96, crowdCap: 32 },
    { id: 'trex_pair', name: 'Giant T-Rex Illusion',ox: -52.2,  oz: -18.0, headingDeg: -90, nearMargin: 44, scaleW: 1.06, crowdCap: 28 },
    { id: 'widener',   name: 'Widener Library',     ox: 39.8,   oz: -4.0,  headingDeg: 180, nearMargin: 56, scaleW: 1.18, crowdCap: 30 },
    { id: 'memchurch', name: 'Memorial Church',     ox: 39.8,   oz: -32.0, headingDeg: 0,   nearMargin: 52, scaleW: 1.15, crowdCap: 28 },
    { id: 'johnston',  name: 'Johnston Gate',       ox: -124.0, oz: -18.0, headingDeg: -90, nearMargin: 48, scaleW: 1.00, crowdCap: 26 },
    { id: 'sever',     name: 'Sever Hall',          ox: 48.0,   oz: -39.0, headingDeg: -90, nearMargin: 44, scaleW: 1.08, crowdCap: 26 },
  ],
  harvard_square: [
    { id: 'mass_ave',    name: 'Mass Ave & Kiosk',  ox: 0.0,   oz: 0.0,   headingDeg: 0,   nearMargin: 65, scaleW: 1.00 },
    { id: 'plaza_coop',  name: 'Plaza → The Coop',  ox: -18.0, oz: -14.0, headingDeg: 52,  nearMargin: 42, scaleW: 1.00 },
    { id: 'yard_corner', name: 'MBTA → Yard Edge',  ox: -8.0,  oz: 4.0,   headingDeg: -42, nearMargin: 40, scaleW: 0.96 },
  ],
  boston_charles: [
    { id: 'esplanade',      name: 'Back Bay Skyline',  ox: 0.0, oz: 0.0,  headingDeg: 0,   nearMargin: 88, scaleW: 1.00 },
    { id: 'charles_bridge', name: 'Charles & Bridge',  ox: 2.0, oz: -8.0, headingDeg: -34, nearMargin: 72, scaleW: 1.00 },
  ],
  charles_bridges: [
    { id: 'weeks_bridge',       name: 'Weeks Footbridge',    ox: 179.7,  oz: 104.5, headingDeg: -38.4, baseY: 4.5,  nearMargin: 50, scaleW: 0.88, crowdMode: 'bridge_narrow', swapSpread: 1.18, crowdCap: 10 },
    { id: 'anderson_bridge',    name: 'Anderson Bridge',     ox: -234.0, oz: 49.6,  headingDeg: -32.4, baseY: 4.5,  nearMargin: 48, scaleW: 0.96, crowdMode: 'bridge_wide',   swapSpread: 1.50, crowdCap: 14 },
    { id: 'charles_weeks_side', name: 'Weeks Arches (River)',ox: 146.0,  oz: 4.0,   headingDeg: -152.0,baseY: 0.0,  nearMargin: 20, scaleW: 1.18, crowdMode: 'waterfront',    swapSpread: 2.00, crowdCap: 14 },
    { id: 'weld_anderson_side', name: 'Weld Dock → Anderson',ox: -149.0, oz: 19.5,  headingDeg: 106.0, baseY: 0.55, nearMargin: 19, scaleW: 1.05, crowdMode: 'dock',          swapSpread: 1.75, crowdCap: 8 },
  ],
};

export const DEFAULT_REGION = { id: 'default', name: 'Default', ox: 0, oz: 0, headingDeg: 0, baseY: 0, nearMargin: 88, scaleW: 1.0 };

/**
 * Full-asset Bird's-Eye View (BEV) default framing bounds per environment.
 * Centers & spans cover the ENTIRE built map tile cleanly in one top-down overview.
 */
export const ENV_BEV_BOUNDS = {
  harvard_yard:    { x: -10, z: -8,  W: 410, tiltDeg: 88.5, yawDeg: 0 },
  harvard_square:  { x: -10, z: -22, W: 225, tiltDeg: 88.5, yawDeg: 0 },
  charles_bridges: { x: -10, z:  42, W: 680, tiltDeg: 88.5, yawDeg: 0 },
  boston_charles:  { x:   0, z: -32, W: 195, tiltDeg: 88.5, yawDeg: 0 },
};

export function getBevDefaults(envId) {
  return { ...(ENV_BEV_BOUNDS[envId] || ENV_BEV_BOUNDS.harvard_yard) };
}

export function getRegionsForEnv(envId) {
  return ENV_REGIONS[envId] || [DEFAULT_REGION];
}

export function getRegionFrame(envId, regionId) {
  const list = getRegionsForEnv(envId);
  return list.find((r) => r.id === regionId) || list[0] || DEFAULT_REGION;
}

/**
 * Level architectural camera rig with exact dolly zoom, vertical lens shift,
 * region-frame anchoring, and GPU sub-pixel jitter.
 */
export class ArchitecturalCameraRig {
  constructor(aspect = 16 / 9) {
    this.camera = new THREE.PerspectiveCamera(30, aspect, 0.2, 1600);
    this.aspect = aspect;
    this.jitterX = 0;
    this.jitterY = 0;
    this.pixelWidth = 1920;
    this.pixelHeight = 1080;
    this.regionFrame = { ...DEFAULT_REGION };
    this.lastMetrics = { D: 400, focalMm: 1030, camPos: new THREE.Vector3() };
  }

  setRegionFrame(rf) {
    this.regionFrame = rf ? { ...DEFAULT_REGION, ...rf } : { ...DEFAULT_REGION };
  }

  setViewportSize(w, h) {
    this.pixelWidth = Math.max(1, w);
    this.pixelHeight = Math.max(1, h);
    this.aspect = this.pixelWidth / this.pixelHeight;
    this.camera.aspect = this.aspect;
  }

  setJitter(jx, jy) {
    this.jitterX = jx;
    this.jitterY = jy;
  }

  /**
   * Apply camera parameters `{ x, y, zf, W, fov, H, el, yaw }` inside the active region frame,
   * with optional optical lens settings `{ fisheyeMode, fisheyeStrength, fisheyeFov, dofOn, aperture, focusOffset }`.
   * Returns optical telemetry `{ D, focalMm, effectiveFov, focusDist, dofNear, dofFar, camX, camY, camZ, Hs }`.
   */
  apply(p, optics = null) {
    const cam = this.camera;
    const rf = this.regionFrame;
    const baseFov = Math.max(0.35, Math.min(138, p.fov));
    const fishMode = optics?.fisheyeMode || 0;
    const fishK = fishMode > 0 ? Math.max(0, Math.min(1, optics?.fisheyeStrength ?? 0.75)) : 0;
    const fishTargetFov = Math.max(80, Math.min(138, optics?.fisheyeFov ?? 122));

    // When Fisheye lens mode is active, widen the internal rectilinear projection FOV so the
    // fisheye re-projection pulls in genuine curved wide-angle peripheral architecture!
    let fovClamped = baseFov;
    if (fishMode === 2 && fishK > 0.01) {
      fovClamped = Math.min(138, Math.max(baseFov, THREE.MathUtils.lerp(baseFov, fishTargetFov, Math.min(1, 0.55 + fishK * 0.45))));
    } else if (fishMode === 1 && fishK > 0.01) {
      fovClamped = Math.min(136, THREE.MathUtils.lerp(baseFov, Math.max(baseFov, fishTargetFov), fishK * 0.82));
    }

    const widthClamped = Math.max(0.5, Math.min(500, p.W * (rf.scaleW ?? 1.0)));
    const hf = THREE.MathUtils.degToRad(fovClamped);
    const halfTanH = Math.tan(hf * 0.5);

    // Exact dolly-zoom distance: keeps framed width W constant at focus plane zf!
    const D = (widthClamped * 0.5) / halfTanH;

    // Transform local focus point (p.x, p.zf) into world space using active region frame
    const hRad = THREE.MathUtils.degToRad(rf.headingDeg || 0);
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);
    const focusX = (rf.ox || 0) + p.x * cosH + p.zf * sinH;
    const focusZ = (rf.oz || 0) - p.x * sinH + p.zf * cosH;

    // Orbit around world focus point by (p.yaw + region heading), strictly level!
    const worldYawRad = THREE.MathUtils.degToRad((p.yaw || 0) + (rf.headingDeg || 0));
    const sinY = Math.sin(worldYawRad);
    const cosY = Math.cos(worldYawRad);
    const camX = focusX + sinY * D;
    const camZ = focusZ + cosY * D;

    // Vertical FOV matching horizontal fov & current aspect
    const halfTanV = halfTanH / this.aspect;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfTanV));

    // Architectural elevation: raise camera by D*tan(el) and compensate with vertical lens shift (zero pitch!)
    const baseY = rf.baseY || 0;
    const te = Math.tan(THREE.MathUtils.degToRad(p.el || 0));
    const camY = baseY + p.y + D * te;
    const Hs = (p.H || 0) + te / halfTanV;

    cam.position.set(camX, camY, camZ);
    cam.lookAt(camX - sinY, camY, camZ - cosY);

    // Tight region-aware dynamic near/far clipping maximizes depth precision AND cleanly slices
    // behind-camera buildings when firing a 2 deg telephoto lens inside an enclosed campus quad!
    const sceneMargin = rf.nearMargin ?? 88;
    cam.near = D > sceneMargin + 6
      ? D - sceneMargin
      : Math.max(0.05, Math.min(0.85, D * 0.06));
    cam.far = Math.max(D + 260, 280);
    cam.updateProjectionMatrix();

    // 2-axis architectural lens shift (Horizontal Shift X = P[8], Vertical Shift H = P[9]) + GPU AA jitter
    const shiftX = optics?.shiftX || 0;
    cam.projectionMatrix.elements[8] = -shiftX + (2 * this.jitterX) / this.pixelWidth;
    cam.projectionMatrix.elements[9] = -Hs + (2 * this.jitterY) / this.pixelHeight;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld(true);

    // Effective 35mm-equivalent focal length (equidistant f = 18/theta for fisheye, 18/tan(theta) for rectilinear)
    const focalMm = fishMode > 0 && fishK > 0.05
      ? THREE.MathUtils.lerp(18 / halfTanH, 18 / Math.max(0.15, hf * 0.5), fishK)
      : 18 / halfTanH;

    // Physical thin-lens Depth-of-Field near/far limits (36mm sensor, 0.03mm circle of confusion)
    const focusDist = Math.max(0.6, D + (optics?.focusOffset || 0));
    const N = Math.max(0.95, optics?.aperture ?? 4.0);
    const fM = focalMm * 0.001;
    const cocLim = 0.000030 / 2.4; // matches shader's large-format DoF sensor scale
    const H_hyp = (fM * fM) / (N * cocLim) + fM;
    const dofNear = (H_hyp * focusDist) / Math.max(1e-4, H_hyp + (focusDist - fM));
    const dofFar = focusDist >= H_hyp ? Infinity : (H_hyp * focusDist) / Math.max(1e-4, H_hyp - (focusDist - fM));

    this.lastMetrics = {
      D,
      focalMm,
      effectiveFov: fovClamped,
      focusDist,
      dofNear,
      dofFar,
      camX,
      camY,
      camZ,
      Hs,
    };
    return this.lastMetrics;
  }

  /**
   * Apply Full-Asset Bird's-Eye View (BEV) camera:
   * Steep top-down (up to 89.2 deg near-orthographic plan) or tilted aerial overview
   * with interactive pan (x, z), zoom (W), compass rotation (yawDeg), and tilt (tiltDeg).
   */
  applyBev(bev) {
    const cam = this.camera;
    const fovH = 22.0; // crisp narrow architectural plan FOV (minimal perspective roof distortion!)
    const hf = THREE.MathUtils.degToRad(fovH);
    const halfTanH = Math.tan(hf * 0.5);
    const halfTanV = halfTanH / this.aspect;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfTanV));

    const W = Math.max(12, Math.min(980, bev.W || 240));
    const D = (W * 0.5) / halfTanH;
    const tiltRad = THREE.MathUtils.degToRad(Math.max(25, Math.min(89.2, bev.tiltDeg ?? 88.5)));
    const yawRad = THREE.MathUtils.degToRad(bev.yawDeg || 0);

    const horiz = Math.cos(tiltRad) * D;
    const camX = (bev.x || 0) + Math.sin(yawRad) * horiz;
    const camY = Math.sin(tiltRad) * D;
    const camZ = (bev.z || 0) + Math.cos(yawRad) * horiz;

    cam.up.set(0, 1, 0);
    cam.position.set(camX, camY, camZ);
    cam.lookAt(bev.x || 0, 0, bev.z || 0);

    // Tight depth bracket around altitude maximizes 32-bit float depth precision & ink edges!
    cam.near = Math.max(5.0, D - 240);
    cam.far = D + 340;
    cam.updateProjectionMatrix();

    // Optional GPU sub-pixel AA jitter for ultra-clean BEV still/video renders
    cam.projectionMatrix.elements[8] += (2 * this.jitterX) / this.pixelWidth;
    cam.projectionMatrix.elements[9] += (2 * this.jitterY) / this.pixelHeight;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld(true);

    const focalMm = 18 / halfTanH;
    this.lastMetrics = { D, focalMm, camX, camY, camZ, Hs: 0 };
    return this.lastMetrics;
  }
}
