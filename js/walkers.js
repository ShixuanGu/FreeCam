import * as THREE from '../vendor/three.module.min.js';
import { createRNG, makeCanvasTexture } from './materials.js';

const SKIN_TONES = ['#F0CDB0', '#E4BC9A', '#F4D8C0', '#D9A984', '#CC966E'];
const HAIR_COLORS = ['#161312', '#221A15', '#2E2219', '#3E2B1E', '#111218', '#523B29'];
const UMBRELLA_COLORS = [
  '#E8EEF5', // classic Japanese clear-white vinyl umbrella
  '#D94136', // vermilion accent
  '#233554', // navy
  '#E6A82E', // mustard
  '#2C6E73', // teal
  '#EAE6DE', // cream
];

// Shared geometry caches so 55+ walkers reuse very few GPU buffers
const limbGeoCache = new Map();
function getLimbGeo(r0, r1, len, bulge = 0, bf = 0.32) {
  const key = `${r0}_${r1}_${len}_${bulge}_${bf}`;
  if (limbGeoCache.has(key)) return limbGeoCache.get(key);
  const pts = [];
  const segs = 12;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const cap = Math.sin(Math.min(1, Math.min(t, 1 - t) * 6.5) * Math.PI * 0.5);
    const r = (r0 + (r1 - r0) * t + bulge * Math.exp(-((t - bf) ** 2) / 0.032))
      * (i === 0 || i === segs ? 0 : 0.35 + 0.65 * cap);
    pts.push(new THREE.Vector2(Math.max(0.001, r), -t * len));
  }
  const geo = new THREE.LatheGeometry(pts, 12);
  limbGeoCache.set(key, geo);
  return geo;
}

const sharedHeadGeo = (() => {
  const g = new THREE.SphereGeometry(0.105, 18, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    if (y < 0) {
      const t = -y / 0.105;
      x *= 1 - 0.28 * t * t;
      if (z > 0) z *= 1 - 0.12 * t * t;
      y *= 1 + 0.08 * t;
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
})();

const sharedShoeGeo = new THREE.BoxGeometry(0.095, 0.068, 0.25);
const sharedHandGeo = new THREE.CapsuleGeometry(0.028, 0.04, 3, 6);
const sharedUmbrellaGeo = (() => {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = t * 0.54;
    const y = -0.19 * (t * t);
    pts.push(new THREE.Vector2(r, y));
  }
  const g = new THREE.LatheGeometry(pts, 10);
  g.computeVertexNormals();
  return g;
})();
const sharedShaftGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.86, 6);

const torsoGeoCache = new Map();
function getTorsoGeo(style, fem) {
  const key = `${style}_${fem ? 1 : 0}`;
  if (torsoGeoCache.has(key)) return torsoGeoCache.get(key);
  let profile;
  if (style === 'coat') {
    profile = [
      [0, -0.36], [0.22, -0.34], [0.19, -0.06], [0.155, 0.12],
      [0.175, 0.30], [0.195, 0.46], [0.135, 0.54], [0.055, 0.58], [0, 0.58],
    ];
  } else if (style === 'hoodie') {
    profile = [
      [0, 0.02], [0.175, 0.04], [0.178, 0.20], [0.195, 0.38],
      [0.205, 0.48], [0.15, 0.54], [0.065, 0.58], [0, 0.58],
    ];
  } else {
    const waist = fem ? 0.125 : 0.145;
    const sh = fem ? 0.168 : 0.192;
    profile = [
      [0, 0.03], [0.155, 0.05], [waist, 0.18], [0.152, 0.28],
      [sh, 0.42], [sh * 0.96, 0.50], [0.135, 0.545], [0.055, 0.58], [0, 0.58],
    ];
  }
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.scale(1, 1, style === 'hoodie' ? 0.72 : 0.64);
  torsoGeoCache.set(key, geo);
  return geo;
}

const pelvisGeo = (() => {
  const pts = [
    [0, 0.83], [0.148, 0.85], [0.162, 0.93], [0.148, 1.01], [0, 1.01],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 12);
  g.scale(1, 1, 0.66);
  return g;
})();

const skirtGeoCache = new Map();
function getSkirtGeo(len = 0.44) {
  if (skirtGeoCache.has(len)) return skirtGeoCache.get(len);
  const hipY = 0.92;
  const pts = [
    [0, hipY + 0.08 - len],
    [0.23 + len * 0.12, hipY + 0.08 - len],
    [0.165, hipY],
    [0.142, hipY + 0.09],
    [0, hipY + 0.09],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 14);
  g.scale(1, 1, 0.78);
  skirtGeoCache.set(len, g);
  return g;
}

function addMesh(parent, geo, matLib, matEntry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  matLib.bind(m, matEntry);
  parent.add(m);
  return m;
}

/**
 * Create a single articulated procedural human walker.
 * Returns { group, limbs, umbrellaGroup, strideAmp, stepCycles, ... }
 */
export function buildWalkerFigure(matLib, spec, rng) {
  const root = new THREE.Group();
  root.userData.noMerge = true;

  const skin = matLib.color(spec.skin || SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)], { roughness: 0.72 });
  const topMat = matLib.color(spec.top, { roughness: 0.82 });
  const botMat = matLib.color(spec.bottom, { roughness: 0.85 });
  const shoeMat = matLib.color(spec.shoes || '#1B1C22', { roughness: 0.6 });
  const hairMat = matLib.color(spec.hair || HAIR_COLORS[Math.floor(rng() * HAIR_COLORS.length)], { roughness: 0.68 });
  const sockMat = spec.socks ? matLib.color(spec.socks, { roughness: 0.85 }) : botMat;

  const hipY = 0.90;
  const makeLeg = (sx) => {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.092, hipY, 0);
    addMesh(hip, getLimbGeo(0.086, 0.058, 0.42), matLib, botMat);

    const knee = new THREE.Group();
    knee.position.set(0, -0.40, 0);
    addMesh(knee, getLimbGeo(0.054, 0.036, 0.41, 0.011, 0.28), matLib, sockMat);
    addMesh(knee, sharedShoeGeo, matLib, shoeMat, 0, -0.43, 0.055);
    hip.add(knee);
    root.add(hip);
    return { hip, knee };
  };

  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  if (spec.skirt) {
    addMesh(root, getSkirtGeo(spec.skirtLen || 0.44), matLib, matLib.color(spec.skirt, { roughness: 0.82 }));
  } else {
    addMesh(root, pelvisGeo, matLib, botMat);
  }

  // Upper body group (sits snugly over pelvis so no dark seam splits the waist in ink mode)
  const upper = new THREE.Group();
  upper.position.set(0, 0.90, 0);
  upper.rotation.x = spec.stoop || 0.04;
  root.add(upper);

  addMesh(upper, getTorsoGeo(spec.topStyle || 'jacket', !!spec.fem), matLib, topMat);

  // Shirt & tie accent for salarymen / students
  if (spec.shirt) {
    addMesh(upper, new THREE.BoxGeometry(0.10, 0.22, 0.03), matLib, matLib.color(spec.shirt, { roughness: 0.78 }), 0, 0.42, 0.105);
  }
  if (spec.tie) {
    addMesh(upper, new THREE.BoxGeometry(0.038, 0.24, 0.025), matLib, matLib.color(spec.tie, { roughness: 0.65 }), 0, 0.37, 0.118);
  }
  if (spec.scarf) {
    addMesh(upper, new THREE.TorusGeometry(0.095, 0.032, 6, 12), matLib, matLib.color(spec.scarf, { roughness: 0.9 }), 0, 0.55, 0, Math.PI / 2);
  }
  if (spec.topStyle === 'coat') {
    addMesh(upper, new THREE.BoxGeometry(0.34, 0.045, 0.24), matLib, matLib.color(spec.belt || '#252630', { roughness: 0.7 }), 0, 0.06, 0);
  }

  // Backpack or tote
  if (spec.backpack) {
    const bpMat = matLib.color(spec.backpack, { roughness: 0.8 });
    addMesh(upper, new THREE.BoxGeometry(0.27, 0.34, 0.14), matLib, bpMat, 0, 0.32, -0.17);
    addMesh(upper, new THREE.BoxGeometry(0.23, 0.12, 0.05), matLib, matLib.color('#1E2028'), 0, 0.22, -0.25);
  }

  // Neck & head
  addMesh(upper, new THREE.CylinderGeometry(0.044, 0.052, 0.10, 8), matLib, skin, 0, 0.60, 0);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.71, 0.01);
  upper.add(headGroup);
  addMesh(headGroup, sharedHeadGeo, matLib, skin);

  // Stylized clean hair volumes (no uncanny tiny painted eyes that shimmer at 400m)
  const hairTop = new THREE.SphereGeometry(0.112, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  addMesh(headGroup, hairTop, matLib, hairMat, 0, 0.015, -0.008);
  if (spec.hairStyle === 'bob' || spec.hairStyle === 'long') {
    const backLen = spec.hairStyle === 'long' ? 0.24 : 0.13;
    addMesh(headGroup, new THREE.CapsuleGeometry(0.088, backLen, 4, 10), matLib, hairMat, 0, -backLen * 0.48, -0.055);
  } else if (spec.hairStyle === 'ponytail') {
    addMesh(headGroup, new THREE.ConeGeometry(0.055, 0.22, 8), matLib, hairMat, 0, -0.04, -0.14, -0.55);
  }
  if (spec.hat) {
    const hatMat = matLib.color(spec.hat, { roughness: 0.82 });
    addMesh(headGroup, new THREE.SphereGeometry(0.116, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48), matLib, hatMat, 0, 0.035, 0);
    if (spec.hatStyle === 'cap') {
      addMesh(headGroup, new THREE.BoxGeometry(0.15, 0.018, 0.11), matLib, hatMat, 0, 0.04, 0.11, 0.12);
    }
  }

  // Articulated arms
  const shoulderX = spec.fem ? 0.19 : 0.215;
  const makeArm = (sx) => {
    const sh = new THREE.Group();
    sh.position.set(sx * shoulderX, 0.48, 0);
    addMesh(sh, getLimbGeo(0.052, 0.040, 0.27), matLib, topMat);

    const el = new THREE.Group();
    el.position.set(0, -0.255, 0);
    addMesh(el, getLimbGeo(0.039, 0.028, 0.24), matLib, spec.shortSleeve ? skin : topMat);
    addMesh(el, sharedHandGeo, matLib, skin, 0, -0.26, 0);
    sh.add(el);
    upper.add(sh);
    return { sh, el };
  };

  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Briefcase or handbag in left hand
  if (spec.briefcase) {
    addMesh(armL.el, new THREE.BoxGeometry(0.08, 0.28, 0.38), matLib, matLib.color('#1A1B22', { roughness: 0.55 }), -0.03, -0.40, 0.03);
  } else if (spec.tote) {
    addMesh(armL.el, new THREE.BoxGeometry(0.09, 0.30, 0.28), matLib, matLib.color(spec.tote, { roughness: 0.82 }), -0.03, -0.39, 0.02);
  }

  // Umbrella mounted to right forearm (shown cleanly in Rainy Night mode)
  let umbrellaGroup = null;
  if (spec.hasUmbrella) {
    umbrellaGroup = new THREE.Group();
    umbrellaGroup.position.set(0, -0.24, 0.04);
    umbrellaGroup.rotation.x = 0.52; // counter-rotate raised arm so shaft points straight up
    const uCol = spec.umbrellaColor || UMBRELLA_COLORS[Math.floor(rng() * UMBRELLA_COLORS.length)];
    const uMat = matLib.color(uCol, {
      roughness: 0.35,
      side: THREE.DoubleSide,
      transparent: uCol === '#E8EEF5',
      opacity: uCol === '#E8EEF5' ? 0.84 : 1.0,
    });
    const shaftMat = matLib.color('#22242C', { roughness: 0.4, metalness: 0.5 });
    addMesh(umbrellaGroup, sharedShaftGeo, matLib, shaftMat, 0, 0.41, 0);
    addMesh(umbrellaGroup, sharedUmbrellaGeo, matLib, uMat, 0, 0.83, 0);
    umbrellaGroup.visible = false;
    armR.el.add(umbrellaGroup);
  }

  // Apply realistic height scale (kids ~0.70, adults 0.92-1.08)
  const scale = spec.scale ?? 1.0;
  root.scale.setScalar(scale);

  return {
    group: root,
    upper,
    headGroup,
    legL,
    legR,
    armL,
    armR,
    umbrellaGroup,
    hasUmbrella: !!spec.hasUmbrella,
    strideAmp: spec.stride ?? 0.44,
    stoop: spec.stoop ?? 0.04,
    scale,
  };
}

// Archetype generator for believable Japanese urban crowd
export function randomArchetype(rng, forcedType = null) {
  const types = ['salaryman', 'salaryman', 'coat', 'hoodie', 'student', 'fashion', 'coat', 'elder', 'fashion'];
  const kind = forcedType || types[Math.floor(rng() * types.length)];
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const hasUmbrella = rng() < 0.62;

  switch (kind) {
    case 'salaryman':
      return {
        scale: 0.96 + rng() * 0.10,
        topStyle: 'jacket',
        top: pick(['#1C2333', '#252834', '#2C3240', '#191D26']),
        bottom: pick(['#191E2B', '#222530', '#272C38']),
        shirt: '#F0F0EC',
        tie: pick(['#B8292F', '#29548A', '#D69E2E', '#2A6A56']),
        shoes: '#16161B',
        briefcase: rng() < 0.75,
        backpack: rng() < 0.25 ? '#1B1D24' : null,
        stride: 0.46,
        hasUmbrella,
      };
    case 'coat':
      return {
        scale: 0.93 + rng() * 0.11,
        fem: rng() < 0.55,
        topStyle: 'coat',
        top: pick(['#C8AD87', '#7F846E', '#3A4354', '#A67F5B', '#D5CFC3', '#523C36']),
        bottom: pick(['#232630', '#1E2028', '#3B4254']),
        scarf: rng() < 0.45 ? pick(['#C83E37', '#E8DEC8', '#2E5C6E']) : null,
        hairStyle: rng() < 0.5 ? 'bob' : 'short',
        tote: rng() < 0.5 ? pick(['#D9CFC0', '#2A2E38', '#8F4E3A']) : null,
        stride: 0.42,
        hasUmbrella,
      };
    case 'hoodie':
      return {
        scale: 0.94 + rng() * 0.10,
        topStyle: 'hoodie',
        top: pick(['#D94B38', '#2F6C8F', '#E2A73B', '#EAE6DC', '#396E52', '#353947']),
        bottom: pick(['#2D3A4F', '#1F222A', '#6D685E']),
        shoes: pick(['#ECEAE4', '#D94136', '#252830']),
        backpack: pick(['#1E222B', '#3E4C5E', '#8E3A32']),
        hat: rng() < 0.4 ? pick(['#1E2028', '#C83E37', '#D99E30']) : null,
        hatStyle: 'cap',
        stride: 0.45,
        hasUmbrella,
      };
    case 'student': {
      const fem = rng() < 0.58;
      return {
        scale: 0.88 + rng() * 0.08,
        fem,
        topStyle: 'jacket',
        top: pick(['#1F2A44', '#2C354C', '#D8D3C8']),
        bottom: fem ? '#1F2A44' : '#262C3B',
        skirt: fem ? pick(['#1F2A44', '#5A2A34', '#31425C']) : null,
        skirtLen: 0.40,
        socks: fem ? '#1D202A' : null,
        shirt: '#F4F3EE',
        tie: pick(['#C82838', '#24528A']),
        hairStyle: fem ? pick(['long', 'ponytail', 'bob']) : 'short',
        backpack: '#1B202C',
        stride: 0.44,
        hasUmbrella,
      };
    }
    case 'fashion': {
      const fem = rng() < 0.65;
      return {
        scale: 0.90 + rng() * 0.10,
        fem,
        topStyle: rng() < 0.4 ? 'coat' : 'jacket',
        top: pick(['#E35B3A', '#F0B63A', '#3B8A82', '#E8E3D8', '#C44569', '#4A6FA5']),
        bottom: pick(['#1E2029', '#DDD7CA', '#344763']),
        skirt: fem && rng() < 0.45 ? pick(['#222530', '#B84A39', '#D6C8B0']) : null,
        hairStyle: fem ? pick(['bob', 'long', 'ponytail']) : 'short',
        hat: rng() < 0.35 ? pick(['#20222A', '#B83830', '#D9B468']) : null,
        tote: pick(['#EFEAE0', '#D94B38', '#242936']),
        stride: 0.42,
        hasUmbrella,
      };
    }
    case 'elder':
      return {
        scale: 0.87 + rng() * 0.06,
        topStyle: 'coat',
        top: pick(['#6E6A61', '#515A68', '#8A7B6A']),
        bottom: '#2C2E36',
        hair: '#B8BDC4',
        stoop: 0.15,
        stride: 0.30,
        hasUmbrella,
      };
    case 'kid':
      return {
        scale: 0.68 + rng() * 0.06,
        topStyle: 'hoodie',
        top: pick(['#E6B038', '#E0513D', '#3D88B8', '#529E6E']),
        bottom: '#2B354B',
        hat: '#F0C43C',
        hatStyle: 'cap',
        backpack: pick(['#C92E2E', '#1F2B46']),
        stride: 0.48,
        hasUmbrella: false,
      };
    default:
      return randomArchetype(rng, 'coat');
  }
}

/**
 * Animate one articulated walker figure smoothly from gait phase (radians).
 */
function poseWalker(w, phase, umbrellasOpen) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const amp = w.strideAmp;

  // Legs with natural knee bend on swing-through
  w.legL.hip.rotation.x = s * amp;
  w.legL.knee.rotation.x = Math.max(0, -c) * amp * 1.35 + 0.06;

  w.legR.hip.rotation.x = -s * amp;
  w.legR.knee.rotation.x = Math.max(0, c) * amp * 1.35 + 0.06;

  // Arms swing opposite to legs (right arm holds umbrella upright in rain)
  w.armL.sh.rotation.x = -s * amp * 0.72;
  w.armL.el.rotation.x = -0.18 - Math.max(0, s) * 0.25;

  if (w.umbrellaGroup && umbrellasOpen) {
    w.umbrellaGroup.visible = true;
    w.armR.sh.rotation.x = -0.52 + s * 0.05;
    w.armR.el.rotation.x = -0.78;
  } else {
    if (w.umbrellaGroup) w.umbrellaGroup.visible = false;
    w.armR.sh.rotation.x = s * amp * 0.72;
    w.armR.el.rotation.x = -0.18 - Math.max(0, -s) * 0.25;
  }

  // Subtle vertical walking bounce (2 cycles per full stride) & hip sway
  const bob = Math.abs(s) * 0.036 * w.scale;
  w.group.position.y = (w.baseY ?? 0) + bob;
  w.upper.rotation.y = s * 0.06;
  w.upper.rotation.z = c * 0.025;
  w.headGroup.rotation.y = 0;
}

/**
 * Calm natural standing pose (legs planted solidly, subtle breathing & head glance — NEVER walks in place!).
 */
function poseStandingIdle(w, idlePhase, umbrellasOpen) {
  const s = Math.sin(idlePhase);
  w.legL.hip.rotation.x = 0.04;
  w.legL.knee.rotation.x = 0.05;
  w.legR.hip.rotation.x = -0.04;
  w.legR.knee.rotation.x = 0.05;

  w.armL.sh.rotation.x = 0.04 + s * 0.02;
  w.armL.el.rotation.x = -0.14;
  if (w.umbrellaGroup && umbrellasOpen) {
    w.umbrellaGroup.visible = true;
    w.armR.sh.rotation.x = -0.52;
    w.armR.el.rotation.x = -0.78;
  } else {
    if (w.umbrellaGroup) w.umbrellaGroup.visible = false;
    w.armR.sh.rotation.x = -0.03 - s * 0.02;
    w.armR.el.rotation.x = -0.14;
  }

  w.group.position.y = w.baseY ?? 0;
  w.upper.rotation.y = s * 0.05;
  w.upper.rotation.z = Math.cos(idlePhase) * 0.015;
  w.headGroup.rotation.y = Math.sin(idlePhase * 0.65) * 0.16;
}

// Calibrated natural crowd caps per environment (keeps narrow spaces airy & realistic!)
const ENV_CROWD_CAPS = {
  harvard_yard: 28,
  harvard_square: 20,
  boston_charles: 16,
  charles_bridges: 12,
};

/**
 * Build the entire 4D always-moving, obstacle-steering pedestrian crowd.
 * Every pedestrian continuously walks at a natural human pace (1.18–1.51 m/s),
 * senses buildings, chairs, bollards, cones, trees, kiosks, statues & walkable bounds ahead,
 * and smoothly changes direction whenever blocked — NEVER stopping or walking in place!
 * Trajectories are deterministically chunk-baked (20 Hz) so interactive playback runs
 * smoothly forever AND headless CDP `render(ms)` / `renderMany` motion blur is 100% exact.
 */
export function buildCrowd(scene, matLib, seed = 4042026) {
  const rng = createRNG(seed);
  const crowdGroup = new THREE.Group();
  crowdGroup.name = 'WalkingCrowd4D';
  crowdGroup.userData.noMerge = true;
  scene.add(crowdGroup);

  const TOTAL_POOL = 36;
  const walkers = [];

  // First 5 walkers wear the iconic vivid outfits (and now actively walk & steer like everyone else!)
  const heroSpecs = [
    { top: '#E04433', bottom: '#1D2230', topStyle: 'hoodie', backpack: '#191B22', hat: '#191B22', hatStyle: 'cap', hasUmbrella: true, umbrellaColor: '#E04433', scale: 1.02 },
    { top: '#E8AC30', bottom: '#232836', topStyle: 'coat', scarf: '#F4EFE4', hairStyle: 'bob', fem: true, tote: '#F2EDE2', hasUmbrella: true, umbrellaColor: '#E8EEF5', scale: 0.97 },
    { top: '#287D82', bottom: '#1E212B', topStyle: 'jacket', shirt: '#F5F4EE', tie: '#D94136', briefcase: true, hasUmbrella: true, umbrellaColor: '#233554', scale: 1.03 },
    { top: '#EFECE3', bottom: '#2B3A54', topStyle: 'hoodie', backpack: '#D94436', hairStyle: 'ponytail', fem: true, umbrellaColor: '#E6A82E', hasUmbrella: true, scale: 0.96 },
    { top: '#314C8C', bottom: '#1C202B', topStyle: 'coat', scarf: '#D94436', hasUmbrella: true, umbrellaColor: '#E8EEF5', scale: 1.00 },
  ];

  for (let i = 0; i < TOTAL_POOL; i++) {
    const spec = i < heroSpecs.length ? { ...heroSpecs[i], stride: 0.44 } : randomArchetype(rng);
    const fig = buildWalkerFigure(matLib, spec, rng);
    fig.baseY = 0.01;
    crowdGroup.add(fig.group);
    walkers.push({
      fig,
      speed: 1.18 + (i % 7) * 0.055, // natural human strolling speed: 1.18 - 1.51 m/s
      turnBias: i % 2 === 0 ? 1 : -1,
      stepPhase0: rng() * Math.PI * 2,
      meanderPhase: rng() * Math.PI * 2,
      seedU: (i + 0.37) / TOTAL_POOL,
    });
  }

  // Legacy empty array kept for API compatibility (zero stationary/sliding mannequins!)
  const swapWalkers = [];

  // =========================================================================
  // SOLID OBSTACLE & WALKABLE BOUNDS GEOMETRY QUERIES
  // =========================================================================
  function pointInPoly2D(px, pz, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], zi = pts[i][1];
      const xj = pts[j][0], zj = pts[j][1];
      if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function isPointBlocked(px, pz, obstacles, pad, boundsContains, groundY = 0) {
    if (boundsContains && !boundsContains(px, pz)) return true;
    if (!obstacles) return false;

    if (groundY < 1.5) {
      const polys = obstacles.polys || [];
      const pad2 = pad * pad;
      for (let bi = 0; bi < polys.length; bi++) {
        const b = polys[bi];
        if (px < b.minx - pad || px > b.maxx + pad || pz < b.minz - pad || pz > b.maxz + pad) continue;
        if (pointInPoly2D(px, pz, b.pts)) return true;
        const pts = b.pts;
        for (let i = 0; i < pts.length; i++) {
          const ax = pts[i][0], az = pts[i][1];
          const bx = pts[(i + 1) % pts.length][0], bz = pts[(i + 1) % pts.length][1];
          const abx = bx - ax, abz = bz - az;
          const len2 = abx * abx + abz * abz;
          if (len2 < 1e-6) continue;
          const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / len2));
          const dx = px - (ax + t * abx);
          const dz = pz - (az + t * abz);
          if (dx * dx + dz * dz < pad2) return true;
        }
      }
    }

    const circles = obstacles.circles || [];
    for (let ci = 0; ci < circles.length; ci++) {
      const c = circles[ci];
      if (Math.abs((c.y ?? 0) - groundY) > 2.0) continue;
      const minD = c.r + pad;
      const dx = px - c.x;
      const dz = pz - c.z;
      if (dx * dx + dz * dz < minD * minD) return true;
    }
    return false;
  }

  function resolveSolidObstacles(x, z, obstacles, walkerR = 0.45, groundY = 0) {
    if (!obstacles) return [x, z];
    let px = x;
    let pz = z;
    const polys = obstacles.polys || [];
    const circles = obstacles.circles || [];
    const polyPad = walkerR + 0.14;

    for (let pass = 0; pass < 3; pass++) {
      if (groundY < 1.5) {
        for (let bi = 0; bi < polys.length; bi++) {
          const b = polys[bi];
          if (px < b.minx - polyPad || px > b.maxx + polyPad || pz < b.minz - polyPad || pz > b.maxz + polyPad) continue;
          const pts = b.pts;
          const inside = pointInPoly2D(px, pz, pts);
          let bestD2 = Infinity;
          let bestQx = px, bestQz = pz, bestNx = 1, bestNz = 0;
          for (let i = 0; i < pts.length; i++) {
            const ax = pts[i][0], az = pts[i][1];
            const bx = pts[(i + 1) % pts.length][0], bz = pts[(i + 1) % pts.length][1];
            const abx = bx - ax, abz = bz - az;
            const len2 = abx * abx + abz * abz;
            if (len2 < 1e-6) continue;
            const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / len2));
            const qx = ax + t * abx;
            const qz = az + t * abz;
            const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
            if (d2 < bestD2) {
              bestD2 = d2;
              bestQx = qx;
              bestQz = qz;
              const len = Math.sqrt(len2);
              bestNx = abz / len;
              bestNz = -abx / len;
            }
          }
          if (inside) {
            px = bestQx + bestNx * (polyPad + 0.08);
            pz = bestQz + bestNz * (polyPad + 0.08);
          } else if (bestD2 < polyPad * polyPad) {
            const d = Math.sqrt(bestD2);
            if (d > 1e-4) {
              const push = (polyPad - d + 0.04) / d;
              px += (px - bestQx) * push;
              pz += (pz - bestQz) * push;
            } else {
              px = bestQx + bestNx * (polyPad + 0.04);
              pz = bestQz + bestNz * (polyPad + 0.04);
            }
          }
        }
      }

      for (let ci = 0; ci < circles.length; ci++) {
        const c = circles[ci];
        if (Math.abs((c.y ?? 0) - groundY) > 2.0) continue;
        const minDist = c.r + walkerR;
        const dx = px - c.x;
        const dz = pz - c.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          if (d > 1e-4) {
            const s = (minDist + 0.04) / d;
            px = c.x + dx * s;
            pz = c.z + dz * s;
          } else {
            px = c.x + minDist + 0.04;
          }
        }
      }
    }
    return [px, pz];
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function lerpAngle(a, b, t) {
    return a + wrapAngle(b - a) * t;
  }

  // Probe clear straight-line runway along `yaw` up to `maxDist` meters
  const PROBE_STEPS = [0.35, 0.72, 1.12, 1.55, 2.05];
  function probeClearance(x, z, yaw, maxDist, obstacles, pad, boundsContains, groundY = 0) {
    const sx = Math.sin(yaw);
    const sz = Math.cos(yaw);
    for (let k = 0; k < PROBE_STEPS.length; k++) {
      const d = PROBE_STEPS[k];
      if (d > maxDist) break;
      if (isPointBlocked(x + sx * d, z + sz * d, obstacles, pad, boundsContains, groundY)) {
        return k === 0 ? 0 : PROBE_STEPS[k - 1];
      }
    }
    return maxDist;
  }

  // =========================================================================
  // ENVIRONMENT & REGION WALKABLE BOUNDS + INITIAL SPAWN GENERATOR
  // =========================================================================
  function makeRectBounds(minX, maxX, minZ, maxZ, narrowAxisZ = false) {
    return {
      contains: (x, z) => x >= minX && x <= maxX && z >= minZ && z <= maxZ,
      clamp: (x, z) => [Math.max(minX, Math.min(maxX, x)), Math.max(minZ, Math.min(maxZ, z))],
      narrowAxisZ,
      centerX: (minX + maxX) * 0.5,
      hRad: 0,
    };
  }

  function makeLocalRegionBounds(rf, minLx, maxLx, minLz, maxLz, narrowAxisZ = false) {
    const ox = rf.ox || 0;
    const oz = rf.oz || 0;
    const hRad = THREE.MathUtils.degToRad(rf.headingDeg || 0);
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);
    const toLocal = (wx, wz) => {
      const dx = wx - ox;
      const dz = wz - oz;
      return [dx * cosH - dz * sinH, dx * sinH + dz * cosH];
    };
    const toWorld = (lx, lz) => [ox + lx * cosH + lz * sinH, oz - lx * sinH + lz * cosH];
    return {
      contains: (wx, wz) => {
        const [lx, lz] = toLocal(wx, wz);
        return lx >= minLx && lx <= maxLx && lz >= minLz && lz <= maxLz;
      },
      clamp: (wx, wz) => {
        const [lx, lz] = toLocal(wx, wz);
        return toWorld(Math.max(minLx, Math.min(maxLx, lx)), Math.max(minLz, Math.min(maxLz, lz)));
      },
      narrowAxisZ,
      hRad,
      toWorld,
    };
  }

  function getBoundsForWalker(envKey, rf, walkerIdx) {
    if (envKey === 'charles_bridges') {
      const cm = rf.crowdMode || 'bridge_narrow';
      if (cm === 'bridge_narrow') return makeLocalRegionBounds(rf, -2.15, 2.15, -35.0, 8.5, true);
      if (cm === 'bridge_wide') {
        const isLeft = (walkerIdx % 2) === 0;
        return makeLocalRegionBounds(rf, isLeft ? -9.45 : 7.35, isLeft ? -7.35 : 9.45, -33.0, 9.0, true);
      }
      if (cm === 'waterfront') return makeLocalRegionBounds(rf, -11.0, 10.0, -1.0, 4.6, false);
      if (cm === 'dock') return makeLocalRegionBounds(rf, -4.3, 6.4, -3.1, 3.7, false);
    }
    switch (envKey) {
      case 'boston_charles': return makeRectBounds(-6.6,  5.0,  -56.0, 14.0, false);
      case 'harvard_square': return makeRectBounds(-38.0, 26.0, -56.0, 20.0, false);
      case 'harvard_yard':   return makeRectBounds(-132.0, 102.0, -106.0, 86.0, false);
      default:               return makeRectBounds(-132.0, 102.0, -106.0, 86.0, false);
    }
  }

  function computeGroundY(envKey, rf, x, z) {
    if (envKey === 'charles_bridges') return (rf.baseY || 0) + 0.01;
    return 0.01;
  }

  function getInitialSpawn(envKey, rf, walkPolylines, obstacles, bounds, idx, count) {
    let x = 0, z = 0, yaw = 0;
    const u = (idx + 0.35) / Math.max(1, count);

    if (walkPolylines && walkPolylines.length > 0) {
      let polyPool = walkPolylines;
      // On giant multi-region maps like 350m Harvard Yard, focus ~65% of walkers near the active landmark
      // so dolly zooms & perspective illusions always have rich foreground & midground walking parallax!
      if (envKey === 'harvard_yard' && rf && (rf.ox !== undefined || rf.oz !== undefined)) {
        const rox = rf.ox || 0;
        const roz = rf.oz || 0;
        const distToRegion = (pl) => {
          let best = 9999;
          for (const pt of pl.pts) {
            const d = Math.hypot(pt[0] - rox, pt[1] - roz);
            if (d < best) best = d;
          }
          return best;
        };
        const nearPolys = walkPolylines.filter((pl) => distToRegion(pl) < 32);
        const farPolys = walkPolylines.filter((pl) => distToRegion(pl) >= 32);
        const nearCut = Math.round(count * 0.68);
        if (idx < nearCut && nearPolys.length > 0) {
          polyPool = nearPolys;
        } else if (farPolys.length > 0) {
          polyPool = farPolys;
        }
      }
      const poly = polyPool[idx % polyPool.length];
      const frac = ((Math.floor(idx / polyPool.length) * 0.31 + 0.12 + (idx % 3) * 0.19) % 0.84) + 0.08;
      const target = frac * poly.totalLen;
      let seg = 0;
      while (seg < poly.pts.length - 2 && poly.cumLen[seg + 1] < target) seg++;
      const segLen = Math.max(1e-5, poly.cumLen[seg + 1] - poly.cumLen[seg]);
      const t = Math.max(0, Math.min(1, (target - poly.cumLen[seg]) / segLen));
      const ax = poly.pts[seg][0], az = poly.pts[seg][1];
      const bx = poly.pts[seg + 1][0], bz = poly.pts[seg + 1][1];
      const dir = (idx % 2 === 0) ? 1 : -1;
      x = ax + (bx - ax) * t;
      z = az + (bz - az) * t;
      yaw = Math.atan2((bx - ax) * dir, (bz - az) * dir);
    } else if (envKey === 'charles_bridges') {
      const cm = rf.crowdMode || 'bridge_narrow';
      let lx = 0, lz = 0, lyaw = 0;
      if (cm === 'bridge_narrow') {
        lx = -1.55 + ((idx * 1.13) % 3.10);
        lz = -32.0 + u * 38.0;
        lyaw = (idx % 2 === 0) ? 0 : Math.PI;
      } else if (cm === 'bridge_wide') {
        const isLeft = (idx % 2) === 0;
        lx = isLeft ? (-8.85 + (idx % 3) * 0.45) : (7.85 + (idx % 3) * 0.45);
        lz = -30.0 + u * 36.0;
        lyaw = (idx % 4 < 2) ? 0 : Math.PI;
      } else if (cm === 'waterfront') {
        lx = -9.5 + u * 18.0;
        lz = -0.3 + ((idx * 1.21) % 4.2);
        lyaw = (idx % 2 === 0) ? Math.PI / 2 : -Math.PI / 2;
      } else {
        lx = -3.4 + u * 8.8;
        lz = -2.4 + ((idx * 1.33) % 5.2);
        lyaw = (idx % 2 === 0) ? Math.PI / 2 : -Math.PI / 2;
      }
      [x, z] = bounds.toWorld(lx, lz);
      yaw = lyaw + bounds.hRad;
    } else if (envKey === 'boston_charles') {
      x = -5.4 + ((idx * 1.71) % 9.4);
      z = -48.0 + u * 58.0;
      yaw = (idx % 2 === 0) ? Math.PI : 0;
    } else if (envKey === 'harvard_square') {
      const lane = idx % 3;
      if (lane === 0) {
        x = -5.5 + ((idx * 1.63) % 10.5);
        z = -44.0 + u * 54.0;
        yaw = (idx % 2 === 0) ? Math.PI : 0;
      } else if (lane === 1) {
        x = -26.0 + u * 24.0;
        z = -18.0 + ((idx * 3.1) % 16.0);
        yaw = (idx % 2 === 0) ? Math.PI / 2 : -Math.PI / 2;
      } else {
        x = -14.0 + ((idx * 2.3) % 24.0);
        z = -4.0 + ((idx * 2.7) % 14.0);
        yaw = (idx * 1.1) % (Math.PI * 2);
      }
    } else {
      x = -70.0 + u * 28.0;
      z = -24.0 + ((idx * 3.3) % 12.0);
      yaw = (idx % 2 === 0) ? Math.PI / 2 : -Math.PI / 2;
    }

    const gy = computeGroundY(envKey, rf, x, z);
    [x, z] = bounds.clamp(x, z);
    const pad = 0.56;
    if (isPointBlocked(x, z, obstacles, pad, bounds.contains, gy)) {
      let found = false;
      for (let rad = 0.8; rad <= 8.0 && !found; rad += 0.8) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const cx = x + Math.cos(ang) * rad;
          const cz = z + Math.sin(ang) * rad;
          if (!isPointBlocked(cx, cz, obstacles, pad, bounds.contains, gy)) {
            x = cx; z = cz; found = true; break;
          }
        }
      }
      if (!found) {
        [x, z] = resolveSolidObstacles(x, z, obstacles, 0.48, gy);
        [x, z] = bounds.clamp(x, z);
      }
    }

    if (probeClearance(x, z, yaw, 1.5, obstacles, 0.48, bounds.contains, gy) < 1.2) {
      let bestYaw = yaw, bestClr = -1;
      for (let k = 0; k < 12; k++) {
        const cy = (k / 12) * Math.PI * 2;
        const clr = probeClearance(x, z, cy, 2.1, obstacles, 0.48, bounds.contains, gy);
        if (clr > bestClr) { bestClr = clr; bestYaw = cy; }
      }
      yaw = bestYaw;
    }
    return { x, z, yaw };
  }

  // =========================================================================
  // DETERMINISTIC STEERED OBSTACLE-AVOIDANCE TRAJECTORY CACHE (20 Hz)
  // =========================================================================
  const SIM_DT = 0.05; // 20 Hz simulation steps
  const TURN_CANDIDATES = [
    0.48, -0.48,   // ±28° gentle veer around chair/bollard/person
    0.96, -0.96,   // ±55° medium steer around tree/cart/bench
    1.52, -1.52,   // ±87° crisp corner turn
    2.12, -2.12,   // ±121° strong turnaround
    2.68, -2.68,   // ±154° near-reversal
    Math.PI,       // 180° clean turnaround at dead-end/dock edge
  ];

  let activeEnvKey = 'harvard_yard';
  let simCache = null;

  function initSimCache(envKey, rf, obstacles, walkPolylines) {
    const cap = Math.min(walkers.length, rf.crowdCap ?? ENV_CROWD_CAPS[envKey] ?? 24);
    const states = [];
    for (let i = 0; i < cap; i++) {
      const bounds = getBoundsForWalker(envKey, rf, i);
      const sp = getInitialSpawn(envKey, rf, walkPolylines, obstacles, bounds, i, cap);
      states.push({
        x: sp.x,
        z: sp.z,
        yaw: sp.yaw,
        faceYaw: sp.yaw,
        cumDist: 0,
        activeTurnDir: walkers[i].turnBias,
        turnHoldSteps: 0,
        bounds,
      });
    }
    const f0 = new Float32Array(cap * 4);
    for (let i = 0; i < cap; i++) {
      f0[i * 4] = states[i].x;
      f0[i * 4 + 1] = states[i].z;
      f0[i * 4 + 2] = states[i].faceYaw;
      f0[i * 4 + 3] = 0;
    }
    const cache = {
      key: `${envKey}|${rf.id || 'default'}|${cap}`,
      envKey,
      rf,
      cap,
      obstacles,
      states,
      frames: [f0],
    };
    extendSimCache(cache, 12.0);
    return cache;
  }

  function extendSimCache(cache, targetSec) {
    const neededIdx = Math.min(12000, Math.ceil(Math.max(0, targetSec) / SIM_DT) + 2);
    const { cap, states, obstacles, frames } = cache;
    const OB_PAD = 0.48;
    const LOOK_AHEAD = 2.05;

    while (frames.length <= neededIdx) {
      const stepNum = frames.length;
      const tNow = stepNum * SIM_DT;
      const frame = new Float32Array(cap * 4);

      for (let i = 0; i < cap; i++) {
        const st = states[i];
        const w = walkers[i];
        const b = st.bounds;
        const gy = computeGroundY(cache.envKey, cache.rf, st.x, st.z);

        // 1. Sense solid assets & walkable bounds ahead
        let clearAhead = probeClearance(st.x, st.z, st.yaw, LOOK_AHEAD, obstacles, OB_PAD, b.contains, gy);

        // 2. Also sense oncoming / nearby pedestrians directly ahead so people smoothly sidestep each other
        const fwdX = Math.sin(st.yaw);
        const fwdZ = Math.cos(st.yaw);
        for (let j = 0; j < cap; j++) {
          if (j === i) continue;
          const dx = states[j].x - st.x;
          const dz = states[j].z - st.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < 2.25 && d2 > 1e-4) {
            const d = Math.sqrt(d2);
            const dot = (dx * fwdX + dz * fwdZ) / d;
            if (dot > 0.72) {
              clearAhead = Math.min(clearAhead, Math.max(0, d - 0.58));
            }
          }
        }

        // 3. BLOCKED -> actively choose clearest open direction and CHANGE DIRECTION!
        if (clearAhead < 1.75) {
          let bestYaw = st.yaw;
          let bestScore = -999;
          let chosenSign = st.activeTurnDir;
          const prefSign = st.turnHoldSteps > 0 ? st.activeTurnDir : w.turnBias;

          for (let ci = 0; ci < TURN_CANDIDATES.length; ci++) {
            const rawOff = TURN_CANDIDATES[ci];
            const off = (ci % 2 === 0) ? Math.abs(rawOff) * prefSign : -Math.abs(rawOff) * prefSign;
            const candYaw = wrapAngle(st.yaw + off);
            let clr = probeClearance(st.x, st.z, candYaw, LOOK_AHEAD, obstacles, OB_PAD, b.contains, gy);

            const cx = Math.sin(candYaw), cz = Math.cos(candYaw);
            for (let j = 0; j < cap; j++) {
              if (j === i) continue;
              const dx = states[j].x - st.x;
              const dz = states[j].z - st.z;
              const d2 = dx * dx + dz * dz;
              if (d2 < 1.6 && d2 > 1e-4) {
                const d = Math.sqrt(d2);
                if ((dx * cx + dz * cz) / d > 0.80) clr = Math.min(clr, Math.max(0, d - 0.55));
              }
            }

            const score = clr - 0.14 * (Math.abs(off) / Math.PI) + (Math.sign(off) === prefSign ? 0.04 : 0);
            if (score > bestScore) {
              bestScore = score;
              bestYaw = candYaw;
              chosenSign = off >= 0 ? 1 : -1;
            }
          }

          st.activeTurnDir = chosenSign;
          st.turnHoldSteps = 12;
          const diff = wrapAngle(bestYaw - st.yaw);
          const maxTurn = (clearAhead < 0.60 ? 12.0 : 5.8) * SIM_DT;
          if (Math.abs(diff) <= maxTurn || clearAhead < 0.35) {
            st.yaw = bestYaw;
          } else {
            st.yaw = wrapAngle(st.yaw + Math.sign(diff) * maxTurn);
          }
        } else {
          // 4. Unobstructed -> smooth organic stroll
          if (st.turnHoldSteps > 0) st.turnHoldSteps--;
          if (b.narrowAxisZ) {
            const axisA = b.hRad;
            const axisB = wrapAngle(b.hRad + Math.PI);
            const dA = Math.abs(wrapAngle(axisA - st.yaw));
            const dB = Math.abs(wrapAngle(axisB - st.yaw));
            const targetAxis = dA <= dB ? axisA : axisB;
            st.yaw = wrapAngle(st.yaw + wrapAngle(targetAxis - st.yaw) * 0.08);
          } else {
            st.yaw = wrapAngle(st.yaw + Math.sin(tNow * 0.42 + w.meanderPhase) * 0.10 * SIM_DT);
          }
        }

        // 5. Advance walker at full natural walking speed & enforce airtight solid-obstacle + bounds guarantees
        const stepGoal = w.speed * SIM_DT;
        let nx = st.x + Math.sin(st.yaw) * stepGoal;
        let nz = st.z + Math.cos(st.yaw) * stepGoal;
        [nx, nz] = b.clamp(nx, nz);
        if (obstacles) {
          [nx, nz] = resolveSolidObstacles(nx, nz, obstacles, 0.44, gy);
          [nx, nz] = b.clamp(nx, nz);
        }

        let dx = nx - st.x;
        let dz = nz - st.z;
        let disp = Math.hypot(dx, dz);

        // 6. Anti-stall escape: if wedged in a tight corner, immediately turn to clearest 360° open direction!
        if (disp < stepGoal * 0.55) {
          let escYaw = wrapAngle(st.yaw + Math.PI);
          let escClr = -1;
          for (let k = 0; k < 16; k++) {
            const cy = (k / 16) * Math.PI * 2;
            const clr = probeClearance(st.x, st.z, cy, LOOK_AHEAD, obstacles, OB_PAD, b.contains, gy);
            if (clr > escClr) { escClr = clr; escYaw = cy; }
          }
          st.yaw = escYaw;
          nx = st.x + Math.sin(escYaw) * stepGoal;
          nz = st.z + Math.cos(escYaw) * stepGoal;
          [nx, nz] = b.clamp(nx, nz);
          if (obstacles) {
            [nx, nz] = resolveSolidObstacles(nx, nz, obstacles, 0.44, gy);
            [nx, nz] = b.clamp(nx, nz);
          }
          dx = nx - st.x;
          dz = nz - st.z;
          disp = Math.hypot(dx, dz);
        }

        st.x = nx;
        st.z = nz;
        st.cumDist += disp;
        if (disp > 0.008) {
          st.faceYaw = lerpAngle(st.faceYaw, Math.atan2(dx, dz), 0.45);
        }

        frame[i * 4] = st.x;
        frame[i * 4 + 1] = st.z;
        frame[i * 4 + 2] = st.faceYaw;
        frame[i * 4 + 3] = st.cumDist;
      }

      frames.push(frame);
    }
  }

  /**
   * Deterministic 4D update:
   * @param {number} tNorm  Normalized loop time [0, 1)
   * @param {number} lay    Unused (neither static props nor people artificially slide with camera effects)
   * @param {object} opts   { isNight, showCrowd, density, regionFrame, obstacles, walkPolylines, timeSec }
   */
  function update(tNorm, lay = 0, opts = {}) {
    const isNight = !!opts.isNight;
    const showCrowd = opts.showCrowd ?? true;
    const density = opts.density ?? 1.0;
    const rf = opts.regionFrame || { id: 'default', ox: 0, oz: 0, headingDeg: 0 };
    const obstacles = opts.obstacles || null;
    const walkPolylines = opts.walkPolylines || null;
    const tSec = Math.max(0, opts.timeSec ?? (((tNorm % 1) + 1) % 1) * 10.0);

    const baseCap = Math.min(walkers.length, rf.crowdCap ?? ENV_CROWD_CAPS[activeEnvKey] ?? 24);
    const cacheKey = `${activeEnvKey}|${rf.id || 'default'}|${baseCap}`;
    if (!simCache || simCache.key !== cacheKey) {
      simCache = initSimCache(activeEnvKey, rf, obstacles, walkPolylines);
    }
    extendSimCache(simCache, tSec);

    const maxVisible = Math.min(baseCap, Math.round(baseCap * Math.max(0, Math.min(1, density))));
    const fFloat = tSec / SIM_DT;
    const k0 = Math.min(simCache.frames.length - 1, Math.floor(fFloat));
    const k1 = Math.min(simCache.frames.length - 1, k0 + 1);
    const alpha = Math.max(0, Math.min(1, fFloat - k0));
    const fr0 = simCache.frames[k0];
    const fr1 = simCache.frames[k1];

    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const vis = showCrowd && i < maxVisible;
      w.fig.group.visible = vis;
      if (!vis) continue;

      const off = i * 4;
      const wx = fr0[off] + (fr1[off] - fr0[off]) * alpha;
      const wz = fr0[off + 1] + (fr1[off + 1] - fr0[off + 1]) * alpha;
      const yaw = lerpAngle(fr0[off + 2], fr1[off + 2], alpha);
      const dist = fr0[off + 3] + (fr1[off + 3] - fr0[off + 3]) * alpha;

      w.fig.baseY = computeGroundY(activeEnvKey, rf, wx, wz);
      w.fig.group.position.x = wx;
      w.fig.group.position.z = wz;
      w.fig.group.rotation.y = yaw;

      // Gait strictly locked to true physical distance walked — ALWAYS moving, zero foot-sliding!
      const strideLen = 1.38 * w.fig.scale;
      const gaitPhase = (dist / strideLen) * Math.PI * 2 + w.stepPhase0;
      poseWalker(w.fig, gaitPhase, isNight);
    }
  }

  function setEnvironment(envId = 'harvard_yard') {
    const valid = ['harvard_yard', 'harvard_square', 'boston_charles', 'charles_bridges'];
    activeEnvKey = valid.includes(envId) ? envId : 'harvard_yard';
    simCache = null;
  }

  // Initial pose
  update(0, 0, { isNight: false });

  return {
    group: crowdGroup,
    walkers,
    swapWalkers,
    setEnvironment,
    update,
    count: walkers.length,
  };
}
