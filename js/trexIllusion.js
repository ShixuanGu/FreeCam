import * as THREE from '../vendor/three.module.min.js';

/**
 * Giant Folded-Paper T-Rex Concave vs. Moving-Convex Optical Illusion Rig
 *
 * Uses the exact Brusspup folded-paper geometry & RGBA cutout texture exported from
 * C:\Users\G00SE\Desktop\TRex into ./assets/trex/.
 *
 * - North Giant T-Rex (STATIC CONCAVE): 100% motionless hollow folded-inward head.
 * - South Giant T-Rex (MOVING CONVEX): depth-inverted protruding 3D head pivoting
 *   rigidly in SO(3) around its exact neck joint via:
 *       R_head = (I - 2 * v * v^T) * M_reflect
 *   where M_reflect = I - 2 * v0 * v0^T and v is the unit viewing vector from the
 *   neck pivot toward the active camera.
 *
 * For every screen axis e perpendicular to v:
 *   e . (R_head * x_convex) = e . (I - 2 v v^T) x_concave = e . x_concave
 *   v . (R_head * x_convex) = -(v . x_concave)
 * Hence from the front viewing sweet spot BOTH giant T-Rexes project identically
 * and appear to synchronously turn their heads to follow the camera, while side,
 * high, BEV, or 3D Camera Visualizer views expose the hollow static paper vs.
 * physically rotating convex 3D head!
 */

const TREX_COLOR_VERT = `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  void main() {
    vUv = uv;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TREX_COLOR_FRAG = `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uBrightness;
  uniform float uIsNight;
  varying vec2 vUv;
  varying vec3 vWorldNormal;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.5) discard;

    vec3 col;
    if (gl_FrontFacing) {
      // Printed front side: crisp even matte paper illumination so Concave & Convex
      // match pixel-for-pixel from the front sweet spot (no shading giveaway!).
      col = tex.rgb * uBrightness;
    } else {
      // Unprinted paper cardstock backside: softly shaded matte white paper folds so
      // side / overhead / BEV / 3D Visualizer reveal unmistakably shows hollow origami!
      vec3 n = normalize(-vWorldNormal);
      vec3 lDir = normalize(vec3(-0.55, 0.72, 0.42));
      float ndl = dot(n, lDir) * 0.5 + 0.5;
      vec3 paperBase = uIsNight > 0.5 ? vec3(0.46, 0.49, 0.58) : vec3(0.84, 0.82, 0.77);
      col = paperBase * (0.58 + 0.42 * ndl) * uBrightness;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

// Alpha-tested view-normal pass for DualPostPipeline (Pass 2: nrmRT)
// - Front printed faces write flat camera-facing normal (0.5, 0.5, 1.0): crisp outer
//   silhouette ink with ZERO internal concave-vs-convex normal-crease mismatch!
// - Back cardstock faces write true view-space normal: crisp ink lines on origami folds!
const TREX_NRM_VERT = `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  void main() {
    vUv = uv;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TREX_NRM_FRAG = `
  precision highp float;
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec3 vViewNormal;
  void main() {
    if (texture2D(uMap, vUv).a < 0.5) discard;
    if (gl_FrontFacing) {
      gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0);
    } else {
      vec3 n = normalize(-vViewNormal);
      gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
    }
  }
`;

// Alpha-tested flat albedo pass for DualPostPipeline (Pass 3: albRT)
// Uniform neutral value prevents background building color edges from bleeding onto paper.
const TREX_AUX_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TREX_ALB_FRAG = `
  precision highp float;
  uniform sampler2D uMap;
  varying vec2 vUv;
  void main() {
    if (texture2D(uMap, vUv).a < 0.5) discard;
    gl_FragColor = gl_FrontFacing ? vec4(0.45, 0.55, 0.42, 1.0) : vec4(0.82, 0.80, 0.76, 1.0);
  }
`;

// Alpha-tested sun-shadow mask pass for DualPostPipeline (Pass 4: shdRT)
// Front printed faces output 1.0 (fully lit -> zero shadow-tint / zero hatching giveaway!).
const TREX_SHD_FRAG = `
  precision highp float;
  uniform sampler2D uMap;
  varying vec2 vUv;
  void main() {
    if (texture2D(uMap, vUv).a < 0.5) discard;
    gl_FragColor = gl_FrontFacing ? vec4(1.0, 1.0, 1.0, 1.0) : vec4(0.78, 0.78, 0.78, 1.0);
  }
`;

// Shared asset cache so switching environments back to Harvard Yard is instantaneous
let _cachedAssetsPromise = null;

function loadTRexAssets() {
  if (_cachedAssetsPromise) return _cachedAssetsPromise;
  _cachedAssetsPromise = (async () => {
    const [metaRes, binRes] = await Promise.all([
      fetch('./assets/trex/trex_meta.json'),
      fetch('./assets/trex/trex_meshes.bin'),
    ]);
    if (!metaRes.ok) throw new Error(`Failed to load trex_meta.json (${metaRes.status})`);
    if (!binRes.ok) throw new Error(`Failed to load trex_meshes.bin (${binRes.status})`);
    const [meta, binBuf] = await Promise.all([metaRes.json(), binRes.arrayBuffer()]);

    const tex = await new Promise((resolve, reject) => {
      const loader = new THREE.TextureLoader();
      loader.load(
        './assets/trex/trex_texture.png',
        (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.flipY = true;
          t.anisotropy = 8;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          t.wrapS = THREE.ClampToEdgeWrapping;
          t.wrapT = THREE.ClampToEdgeWrapping;
          t.needsUpdate = true;
          resolve(t);
        },
        undefined,
        reject,
      );
    });

    const buildGeo = (partInfo) => {
      const pos = new Float32Array(binBuf, partInfo.posOffset, partInfo.posBytes / 4);
      const nrm = new Float32Array(binBuf, partInfo.nrmOffset, partInfo.nrmBytes / 4);
      const uv = new Float32Array(binBuf, partInfo.uvOffset, partInfo.uvBytes / 4);
      const idx = new Uint32Array(binBuf, partInfo.idxOffset, partInfo.idxBytes / 4);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingSphere();
      return geo;
    };

    const geos = {
      body: buildGeo(meta.parts.body),
      headConcave: buildGeo(meta.parts.head_concave),
      headConvex: buildGeo(meta.parts.head_convex),
    };

    return { meta, geos, tex };
  })();
  return _cachedAssetsPromise;
}

function wrapPi(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Exact identity for |x| <= exactLim, smooth C^1 hyperbolic-tangent saturation up to maxLim.
 */
function softClampSym(x, exactLim, maxLim) {
  const ax = Math.abs(x);
  if (ax <= exactLim) return x;
  const span = Math.max(1e-4, maxLim - exactLim);
  return Math.sign(x) * (exactLim + span * Math.tanh((ax - exactLim) / span));
}

function softClampAsym(x, negExact, negMax, posExact, posMax) {
  if (x >= 0) {
    if (x <= posExact) return x;
    const span = Math.max(1e-4, posMax - posExact);
    return posExact + span * Math.tanh((x - posExact) / span);
  }
  if (x >= negExact) return x;
  const span = Math.max(1e-4, Math.abs(negMax - negExact));
  return negExact - span * Math.tanh((Math.abs(x) - Math.abs(negExact)) / span);
}

/**
 * Build and mount a symmetric Giant Concave + Moving Convex T-Rex pair.
 */
export function createGiantTRexPair(parentGroup, opts = {}) {
  const {
    FLAT = [],
    NOINK = [],
    keepSet = null,
    concavePos = [-52.2, 0.01, -25.8],
    convexPos = [-52.2, 0.01, -10.2],
    worldYawRad = -Math.PI / 2 - THREE.MathUtils.degToRad(34.0),
    scale = 4.6,
  } = opts;

  const group = new THREE.Group();
  group.name = 'GiantTRexIllusionPair';
  parentGroup.add(group);
  if (keepSet) keepSet.add(group);

  // Static Concave T-Rex root (NEVER moves!)
  const concaveRoot = new THREE.Group();
  concaveRoot.name = 'GiantTRex_StaticConcave';
  concaveRoot.position.set(concavePos[0], concavePos[1], concavePos[2]);
  concaveRoot.rotation.y = worldYawRad;
  concaveRoot.scale.setScalar(scale);
  group.add(concaveRoot);

  // Moving Convex T-Rex root (body stays static; ONLY convexHeadGroup rotates in SO(3)!)
  const convexRoot = new THREE.Group();
  convexRoot.name = 'GiantTRex_MovingConvex';
  convexRoot.position.set(convexPos[0], convexPos[1], convexPos[2]);
  convexRoot.rotation.y = worldYawRad;
  convexRoot.scale.setScalar(scale);
  group.add(convexRoot);

  // Subtle grounded contact shadow ellipses under both giant paper pyramids
  const shadowGeo = new THREE.CircleGeometry(1.0, 28);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#1A2B16',
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
  });
  for (const [px, pz] of [[concavePos[0], concavePos[2]], [convexPos[0], convexPos[2]]]) {
    const disc = new THREE.Mesh(shadowGeo, shadowMat);
    disc.rotation.x = -Math.PI / 2;
    disc.scale.set(2.05, 1.55, 1.0);
    disc.position.set(px, 0.012, pz);
    disc.renderOrder = 1;
    group.add(disc);
    NOINK.push(disc);
    if (keepSet) keepSet.add(disc);
  }

  let loaded = false;
  let meta = null;
  let colorMat = null;
  let convexHeadGroup = null;
  let yaw0Rad = 0;
  let pitch0Rad = 0;
  let M = null; // 3x3 array-of-arrays (M_reflect in Three.js Y-up coords)
  let lastCam = null;
  let lastNight = false;

  const invRootQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -worldYawRad);
  const _camPos = new THREE.Vector3();
  const _pivotWorld = new THREE.Vector3();
  const _vLocal = new THREE.Vector3();
  const _vEff = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();

  const ready = loadTRexAssets().then(({ meta: m, geos, tex }) => {
    meta = m;
    M = meta.M_reflect;

    const v0 = meta.v0;
    yaw0Rad = Math.atan2(v0[0], v0[2]);
    pitch0Rad = Math.asin(Math.max(-1, Math.min(1, v0[1])));

    // Horizontal centroid offset so concavePos / convexPos sit at exact footprint centers
    const cx = 0.5 * (meta.min[0] + meta.max[0]);
    const cz = 0.5 * (meta.min[2] + meta.max[2]);
    const [px, py, pz] = meta.pivot;

    colorMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uBrightness: { value: 0.84 },
        uIsNight: { value: 0.0 },
      },
      vertexShader: TREX_COLOR_VERT,
      fragmentShader: TREX_COLOR_FRAG,
      side: THREE.DoubleSide,
      transparent: false,
    });

    const nrmMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex } },
      vertexShader: TREX_NRM_VERT,
      fragmentShader: TREX_NRM_FRAG,
      side: THREE.DoubleSide,
    });

    const albMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex } },
      vertexShader: TREX_AUX_VERT,
      fragmentShader: TREX_ALB_FRAG,
      side: THREE.DoubleSide,
    });

    const shdMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex } },
      vertexShader: TREX_AUX_VERT,
      fragmentShader: TREX_SHD_FRAG,
      side: THREE.DoubleSide,
    });

    const makePaperMesh = (geo, name) => {
      const mesh = new THREE.Mesh(geo, colorMat);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.layers.enable(2); // dedicated layer for DualPostPipeline FLAT pass
      mesh.userData.nrmMat = nrmMat;
      mesh.userData.albMat = albMat;
      mesh.userData.shdMat = shdMat;
      FLAT.push(mesh);
      if (keepSet) keepSet.add(mesh);
      return mesh;
    };

    // 1. STATIC CONCAVE T-REX (North Lawn beside Statue)
    const concInner = new THREE.Group();
    concInner.position.set(-cx, 0, -cz);
    concaveRoot.add(concInner);

    concInner.add(makePaperMesh(geos.body, 'TRex_Concave_Body'));
    const concHead = makePaperMesh(geos.headConcave, 'TRex_Concave_Head');
    concHead.position.set(px, py, pz);
    concInner.add(concHead);

    // 2. MOVING CONVEX T-REX (South Lawn beside Statue)
    const convInner = new THREE.Group();
    convInner.position.set(-cx, 0, -cz);
    convexRoot.add(convInner);

    convInner.add(makePaperMesh(geos.body, 'TRex_Convex_Body'));

    convexHeadGroup = new THREE.Group();
    convexHeadGroup.name = 'TRex_Convex_HeadPivot';
    convexHeadGroup.position.set(px, py, pz);
    // Mark ONLY the intentionally rotating convex head as dynamic so __auditStaticAssets()
    // strictly audits the static Concave T-Rex & both bodies for 0.0000m drift!
    convexHeadGroup.userData.noMerge = true;
    convInner.add(convexHeadGroup);

    const convHead = makePaperMesh(geos.headConvex, 'TRex_Convex_Head');
    convHead.userData.noMerge = true;
    convexHeadGroup.add(convHead);

    loaded = true;
    if (lastCam) updateForCamera(lastCam, lastNight);
    return true;
  });

  // Exact SO(3) camera-tracking update for the Convex T-Rex head!
  const YAW_EXACT_LIM = THREE.MathUtils.degToRad(28.0);
  const YAW_MAX_LIM = THREE.MathUtils.degToRad(38.0);
  const PITCH_NEG_EXACT = THREE.MathUtils.degToRad(-14.0);
  const PITCH_NEG_MAX = THREE.MathUtils.degToRad(-20.0);
  const PITCH_POS_EXACT = THREE.MathUtils.degToRad(20.0);
  const PITCH_POS_MAX = THREE.MathUtils.degToRad(26.0);

  function updateForCamera(camera, isNight = false) {
    lastCam = camera;
    lastNight = isNight;
    if (!loaded || !camera || !convexHeadGroup) return;

    colorMat.uniforms.uBrightness.value = isNight ? 0.54 : 0.84;
    colorMat.uniforms.uIsNight.value = isNight ? 1.0 : 0.0;
    shadowMat.opacity = isNight ? 0.44 : 0.28;

    // World position of main camera & convex T-Rex neck pivot
    _camPos.setFromMatrixPosition(camera.matrixWorld);
    convexHeadGroup.parent.updateMatrixWorld(true);
    _pivotWorld.setFromMatrixPosition(convexHeadGroup.matrixWorld);

    // Viewing ray FROM neck pivot TOWARD main camera, expressed in T-Rex local frame
    _vLocal.subVectors(_camPos, _pivotWorld);
    if (_vLocal.lengthSq() < 1e-8) return;
    _vLocal.normalize().applyQuaternion(invRootQuat);

    // Spherical offset from neutral sweet-spot direction v0
    const curYaw = Math.atan2(_vLocal.x, _vLocal.z);
    const curPitch = Math.asin(Math.max(-0.9999, Math.min(0.9999, _vLocal.y)));
    const dYaw = wrapPi(curYaw - yaw0Rad);
    const dPitch = curPitch - pitch0Rad;

    // 100% exact inside front sweet spot (|dYaw| <= 28 deg, dPitch in [-14, +20] deg);
    // smooth C^1 saturation when orbiting to side/back/BEV for the 3D reveal!
    const dYawEff = softClampSym(dYaw, YAW_EXACT_LIM, YAW_MAX_LIM);
    const dPitchEff = softClampAsym(dPitch, PITCH_NEG_EXACT, PITCH_NEG_MAX, PITCH_POS_EXACT, PITCH_POS_MAX);

    const effYaw = yaw0Rad + dYawEff;
    const effPitch = pitch0Rad + dPitchEff;
    const cp = Math.cos(effPitch);
    _vEff.set(cp * Math.sin(effYaw), Math.sin(effPitch), cp * Math.cos(effYaw)).normalize();

    // Compute exact rigid rotation R_head = (I - 2 * vEff * vEff^T) * M_reflect in SO(3)
    const vx = _vEff.x, vy = _vEff.y, vz = _vEff.z;
    const h00 = 1 - 2 * vx * vx, h01 = -2 * vx * vy,     h02 = -2 * vx * vz;
    const h10 = h01,             h11 = 1 - 2 * vy * vy,  h12 = -2 * vy * vz;
    const h20 = h02,             h21 = h12,              h22 = 1 - 2 * vz * vz;

    const m00 = M[0][0], m01 = M[0][1], m02 = M[0][2];
    const m10 = M[1][0], m11 = M[1][1], m12 = M[1][2];
    const m20 = M[2][0], m21 = M[2][1], m22 = M[2][2];

    const r00 = h00 * m00 + h01 * m10 + h02 * m20;
    const r01 = h00 * m01 + h01 * m11 + h02 * m21;
    const r02 = h00 * m02 + h01 * m12 + h02 * m22;

    const r10 = h10 * m00 + h11 * m10 + h12 * m20;
    const r11 = h10 * m01 + h11 * m11 + h12 * m21;
    const r12 = h10 * m02 + h11 * m12 + h12 * m22;

    const r20 = h20 * m00 + h21 * m10 + h22 * m20;
    const r21 = h20 * m01 + h21 * m11 + h22 * m21;
    const r22 = h20 * m02 + h21 * m12 + h22 * m22;

    _rotMat.set(
      r00, r01, r02, 0,
      r10, r11, r12, 0,
      r20, r21, r22, 0,
      0,   0,   0,   1,
    );
    convexHeadGroup.quaternion.setFromRotationMatrix(_rotMat);
  }

  return {
    ready,
    group,
    concaveRoot,
    convexRoot,
    get convexHeadGroup() { return convexHeadGroup; },
    get loaded() { return loaded; },
    updateForCamera,
  };
}
