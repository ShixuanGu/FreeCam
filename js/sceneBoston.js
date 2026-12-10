import * as THREE from '../vendor/three.module.min.js';
import { createRNG, makeCanvasTexture, mergeStaticMeshes } from './materials.js';

/**
 * Environment 6: Boston Back Bay & Charles River Esplanade.
 * Features:
 *  - Left side: Classic Beacon Hill / Back Bay bow-front red-brick brownstones with stoops & gaslamps
 *  - Center axis (-z): Commonwealth Ave / Esplanade brick & granite promenade lined with autumn elms
 *  - Right side: The Charles River with granite seawall, Weeks-style 3-arch brick footbridge & 4D Rowing Shell!
 *  - Distant Vista (-z): Iconic Boston Skyline (Prudential Tower + Hancock Glass Tower + Red/White Beacon Sign!)
 *  - Swap props: 5 classic Boston cast-iron gaslamp bollards morphing Row <-> Deep Diagonal!
 */
export function buildBostonScene(scene, matLib, seed = 163003) {
  const rng = createRNG(seed);
  const NOINK = [];
  const GLOW = [];
  const keepSet = new Set();
  const solidPolys = [];
  const solidCircles = [];
  const registerSolidBox = (cx, cz, w, d) => {
    const minx = cx - w * 0.5, maxx = cx + w * 0.5;
    const minz = cz - d * 0.5, maxz = cz + d * 0.5;
    solidPolys.push({ minx, maxx, minz, maxz, pts: [[minx, minz], [maxx, minz], [maxx, maxz], [minx, maxz]] });
  };

  const root = new THREE.Group();
  root.name = 'BostonCharles';
  scene.add(root);

  const addBox = (parent, w, h, d, entry, x, y, z, rx = 0, ry = 0, rz = 0, opts = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.receive ?? true;
    matLib.bind(m, entry);
    parent.add(m);
    if (opts.noMerge) m.userData.noMerge = true;
    if (opts.glow) { GLOW.push(m); keepSet.add(m); }
    if (opts.noink) { NOINK.push(m); keepSet.add(m); }
    return m;
  };

  const addCyl = (parent, rt, rb, h, segs, entry, x, y, z, rx = 0, ry = 0, rz = 0, opts = {}) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.receive ?? true;
    matLib.bind(m, entry);
    parent.add(m);
    if (opts.noMerge) m.userData.noMerge = true;
    if (opts.glow) { GLOW.push(m); keepSet.add(m); }
    if (opts.noink) { NOINK.push(m); keepSet.add(m); }
    return m;
  };

  // =========================================================================
  // 1. SINGLE-PLANE ESPLANADE BRICK MALL + LAWN + CHARLES RIVER WATER
  // =========================================================================
  const GROUND_W = 140;
  const GROUND_L = 220;
  const GROUND_Z = -14;

  const groundTex = makeCanvasTexture(2048, 2048, (g, w, h) => {
    const wx = (x) => ((x + GROUND_W / 2) / GROUND_W) * w;
    const sw = (m) => (m / GROUND_W) * w;

    // Back Bay red-brick sidewalk base
    g.fillStyle = '#A65645';
    g.fillRect(0, 0, w, h);

    // Granite promenade center walkway (x in [-6.8, +7.8])
    g.fillStyle = '#CFCBC3';
    g.fillRect(wx(-6.8), 0, sw(14.6), h);

    // Warm brick herringbone center runner strip
    g.fillStyle = '#A65341';
    g.fillRect(wx(-3.2), 0, sw(6.4), h);
    g.strokeStyle = '#8C4334';
    g.lineWidth = 2;
    for (let y = 0; y < h; y += 36) {
      g.beginPath(); g.moveTo(wx(-6.8), y); g.lineTo(wx(7.8), y); g.stroke();
    }

    // Esplanade green grass border along seawall
    g.fillStyle = '#537E49';
    g.fillRect(wx(6.0), 0, sw(2.6), h);

    // Iconic deep Charles River water on right side (x > 8.6)
    const river = g.createLinearGradient(wx(8.6), 0, wx(58), 0);
    river.addColorStop(0, '#1F4B6E');
    river.addColorStop(0.5, '#2A638C');
    river.addColorStop(1, '#1B3F5E');
    g.fillStyle = river;
    g.fillRect(wx(8.6), 0, sw(62), h);

    // Soft glistening river ripples
    g.fillStyle = 'rgba(215, 238, 255, 0.22)';
    for (let i = 0; i < 480; i++) {
      g.fillRect(wx(9.4 + rng() * 38), rng() * h, 18 + rng() * 36, 3);
    }
  });

  const groundMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#6C768F',
    map: groundTex,
    roughness: 0.78,
    nightRoughness: 0.24,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_W, GROUND_L));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, GROUND_Z);
  ground.receiveShadow = true;
  matLib.bind(ground, groundMat);
  keepSet.add(ground);
  root.add(ground);

  // =========================================================================
  // 2. BEACON HILL / BACK BAY BOW-FRONT BROWNSTONES (LEFT SIDE)
  // =========================================================================
  const brownstone = matLib.color('#7F5C4D', { nightColor: '#4E3C3C', roughness: 0.85 });
  const limestone = matLib.color('#DED9CE', { nightColor: '#848A9A', roughness: 0.80 });
  const ironBlack = matLib.color('#1C2029', { roughness: 0.42, metalness: 0.58 });
  const mansardSlate = matLib.color('#343A46', { nightColor: '#232734', roughness: 0.72 });

  function makeBrownstoneFacade(brickHex) {
    const litMask = Array.from({ length: 12 }, () => rng() < 0.55);
    const paint = (g, w, h, em) => {
      g.fillStyle = em ? '#000000' : brickHex;
      g.fillRect(0, 0, w, h);
      const cols = 3;
      const rows = 4;
      const cw = (w - 40) / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = litMask[r * cols + c];
          const wx = 20 + c * cw + cw * 0.22;
          const wy = r * ch + ch * 0.22;
          const ww = cw * 0.56;
          const wh = ch * 0.60;
          if (em) {
            if (lit) {
              g.fillStyle = (r + c) % 2 === 0 ? '#FFE2A0' : '#FFD38A';
              g.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
            }
          } else {
            // Black Beacon Hill shutters flanking each window!
            g.fillStyle = '#1E232D';
            g.fillRect(wx - 18, wy, 14, wh);
            g.fillRect(wx + ww + 4, wy, 14, wh);
            // Brownstone lintel & sill
            g.fillStyle = '#8B6B5A';
            g.fillRect(wx - 6, wy - 9, ww + 12, 9);
            g.fillRect(wx - 5, wy + wh + 2, ww + 10, 7);
            // Multi-pane colonial glass
            g.fillStyle = '#263244';
            g.fillRect(wx, wy, ww, wh);
            g.fillStyle = '#EAE6DC';
            g.fillRect(wx + ww * 0.48, wy, 3, wh);
            g.fillRect(wx, wy + wh * 0.48, ww, 3);
          }
        }
      }
    };
    const map = makeCanvasTexture(512, 512, (g, w, h) => paint(g, w, h, false));
    const emMap = makeCanvasTexture(512, 512, (g, w, h) => paint(g, w, h, true));
    return matLib.create({
      color: '#FFFFFF',
      nightColor: '#959CB2',
      map,
      emissive: '#FFFFFF',
      emissiveMap: emMap,
      dayEmissive: 0.0,
      nightEmissive: 1.5,
      roughness: 0.80,
    });
  }

  const bsColors = ['#9D4638', '#8B5A48', '#AC4F3D', '#7B5749', '#A34B3A'];
  for (let i = 0; i < 8; i++) {
    const bz = 18 - i * 9.5;
    const bh = 12.2 + (i % 3) * 1.4;
    const grp = new THREE.Group();
    grp.position.set(-14.6, 0, bz);
    root.add(grp);
    registerSolidBox(-14.6, bz, 11.4, 9.4);

    const fm = makeBrownstoneFacade(bsColors[i % bsColors.length]);
    addBox(grp, 9.6, 1.4, 9.2, brownstone, 0, 0.7, 0);
    addBox(grp, 9.4, bh, 9.2, fm, 0, 1.4 + bh / 2, 0);
    // Iconic Boston Back Bay projecting bow-front bay window!
    addBox(grp, 1.25, bh - 1.2, 4.4, fm, 5.15, 1.4 + bh / 2, -1.2);
    // Mansard slate top cornice
    addBox(grp, 9.8, 1.6, 9.4, mansardSlate, 0, 1.4 + bh + 0.8, 0);
    // Classic brownstone entrance stoop steps
    addBox(grp, 1.6, 1.1, 2.2, brownstone, 5.3, 0.55, 2.6);
    addBox(grp, 0.08, 0.9, 2.2, ironBlack, 6.05, 1.45, 2.6);
  }

  // =========================================================================
  // 3. GRANITE SEAWALL, BEACON HILL GASLAMPS, AUTUMN ELMS & WEEKS FOOTBRIDGE
  // =========================================================================
  // Granite Charles River seawall + black iron railing (x = +8.5)
  addBox(root, 0.75, 0.78, 185, limestone, 8.5, 0.39, -18);
  addBox(root, 0.08, 0.08, 185, ironBlack, 8.5, 1.18, -18);

  // Warm flickering Beacon Hill Victorian Gaslamps down BOTH sides of the Esplanade!
  const gasFlame = matLib.create({
    color: '#FFEBB8',
    emissive: '#FFC966',
    dayEmissive: 0.15,
    nightEmissive: 2.4,
    roughness: 0.18,
  });

  for (let z = 14; z >= -58; z -= 9) {
    for (const sx of [-1, 1]) {
      const lx = sx > 0 ? 7.6 : -7.6;
      addCyl(root, 0.12, 0.18, 0.65, 8, ironBlack, lx, 0.32, z);
      solidCircles.push({ x: lx, z, r: 0.34 });
      addCyl(root, 0.055, 0.085, 3.6, 8, ironBlack, lx, 2.3, z);
      // Hexagonal Victorian gas lantern top
      addCyl(root, 0.24, 0.16, 0.52, 6, gasFlame, lx, 4.35, z, 0, 0, 0, { glow: true, cast: false });
      addCyl(root, 0.04, 0.30, 0.26, 6, ironBlack, lx, 4.72, z);
    }
  }

  // Autumn New England Elms along Commonwealth Ave / Esplanade
  const trunkMat = matLib.color('#4E3B2E', { roughness: 0.92 });
  const leafPal = [
    matLib.color('#D98828', { nightColor: '#6E4B2B' }),
    matLib.color('#C23D2D', { nightColor: '#5F282C' }),
    matLib.color('#4F7C46', { nightColor: '#25402E' }),
  ];
  for (let i = 0; i < 7; i++) {
    const tz = 10 - i * 10.5;
    for (const sx of [-1, 1]) {
      const tx = sx > 0 ? 6.6 : -8.5;
      if (sx > 0 && i % 2 === 1) continue; // keep river & Weeks bridge views open!
      const g = new THREE.Group();
      g.position.set(tx, 0, tz);
      root.add(g);
      solidCircles.push({ x: tx, z: tz, r: 0.65 });
      addCyl(g, 0.14, 0.22, 3.1, 7, trunkMat, 0, 1.55, 0);
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 1));
      c1.position.set(0, 4.3, 0); c1.scale.set(1.15, 0.9, 1.15); c1.castShadow = c1.receiveShadow = true;
      matLib.bind(c1, leafPal[(i + (sx > 0 ? 1 : 0)) % leafPal.length]);
      g.add(c1);
    }
  }

  // Iconic John W. Weeks Brick & Limestone 3-Arch Footbridge spanning the Charles River (z = -36, x = +8..+44)!
  const bridge = new THREE.Group();
  bridge.position.set(24, 0, -36);
  root.add(bridge);
  const bridgeBrick = matLib.color('#A3493B', { nightColor: '#663B38', roughness: 0.85 });
  // Bridge deck & limestone balustrade
  addBox(bridge, 34, 0.65, 3.8, limestone, 0, 3.6, 0);
  addBox(bridge, 34, 0.95, 0.35, bridgeBrick, 0, 4.35, 1.75);
  addBox(bridge, 34, 0.95, 0.35, bridgeBrick, 0, 4.35, -1.75);
  // 4 masonry river piers with limestone caps
  for (const px of [-14, -4.8, 4.8, 14]) {
    addBox(bridge, 2.2, 3.5, 4.4, bridgeBrick, px, 1.75, 0);
    addBox(bridge, 2.6, 0.35, 4.8, limestone, px, 3.35, 0);
  }
  // Bridge top lanterns
  for (const px of [-9.5, 0, 9.5]) {
    addCyl(bridge, 0.06, 0.08, 1.8, 6, ironBlack, px, 5.5, 1.75);
    addBox(bridge, 0.3, 0.38, 0.3, gasFlame, px, 6.55, 1.75, 0, 0, 0, { glow: true, cast: false });
  }

  // =========================================================================
  // 4. ICONIC BOSTON SKYLINE AT FAR -Z VISTA (PRUDENTIAL + HANCOCK + BEACON SIGN!)
  // =========================================================================
  const skyline = new THREE.Group();
  skyline.position.set(0, 0, -76);
  root.add(skyline);

  // Glass tower facade texture
  const makeGlassTower = (tintHex) => {
    const lit = Array.from({ length: 120 }, () => rng() < 0.42);
    const paint = (g, w, h, em) => {
      g.fillStyle = em ? '#000000' : tintHex;
      g.fillRect(0, 0, w, h);
      const cols = 8;
      const rows = 15;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (em) {
            if (lit[r * cols + c]) {
              g.fillStyle = (r + c) % 3 === 0 ? '#C8EAFF' : '#FFE8B0';
              g.fillRect(c * cw + 5, r * ch + 4, cw - 10, ch - 8);
            }
          } else {
            g.strokeStyle = 'rgba(20, 32, 48, 0.38)';
            g.lineWidth = 3;
            g.strokeRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
          }
        }
      }
    };
    const map = makeCanvasTexture(512, 1024, (g, w, h) => paint(g, w, h, false));
    const emMap = makeCanvasTexture(512, 1024, (g, w, h) => paint(g, w, h, true));
    return matLib.create({
      color: '#FFFFFF', nightColor: '#8CA0C2', map, emissive: '#FFFFFF', emissiveMap: emMap,
      dayEmissive: 0.0, nightEmissive: 1.5, roughness: 0.25, metalness: 0.45,
    });
  };

  const pruMat = makeGlassTower('#8FA4BC');
  const hancockMat = makeGlassTower('#4E7BA3');
  const beaconRed = matLib.create({ color: '#E03428', emissive: '#FF4034', dayEmissive: 0.25, nightEmissive: 2.2 });
  const beaconWhite = matLib.create({ color: '#F6F7FA', emissive: '#FFFFFF', dayEmissive: 0.2, nightEmissive: 2.0 });

  // Prudential-inspired stepped tower + spire (left-center)
  addBox(skyline, 10.5, 22.0, 9.5, pruMat, -6.5, 11.0, 0);
  addBox(skyline, 6.2, 3.2, 6.2, limestone, -6.5, 23.6, 0);
  addCyl(skyline, 0.14, 0.32, 7.5, 8, limestone, -6.5, 28.8, 0);

  // 200 Clarendon / Hancock-inspired sleek blue glass slab (right-center)
  addBox(skyline, 11.5, 26.5, 6.5, hancockMat, 7.5, 13.25, -4);

  // Classic Kenmore / Boston glowing red-triangle skyline sign (crisp canvas graphic on steel gantry!)
  const kenmoreTex = makeCanvasTexture(512, 420, (g, w, h) => {
    g.fillStyle = '#F6F5F0';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1E2433';
    g.lineWidth = 18;
    g.strokeRect(9, 9, w - 18, h - 18);
    // Symmetrical iconic red triangle
    g.fillStyle = '#D92B24';
    g.beginPath();
    g.moveTo(w / 2, 54);
    g.lineTo(w / 2 + 128, 276);
    g.lineTo(w / 2 - 128, 276);
    g.closePath();
    g.fill();
    // Bold navy BOSTON wordmark underneath
    g.fillStyle = '#1B3A6B';
    g.font = '900 76px "Segoe UI", "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('BOSTON', w / 2, 344);
  });
  const kenmoreMat = matLib.create({
    color: '#FFFFFF',
    map: kenmoreTex,
    emissive: '#FFFFFF',
    emissiveMap: kenmoreTex,
    dayEmissive: 0.08,
    nightEmissive: 1.25,
    roughness: 0.3,
  });
  addBox(skyline, 0.35, 11.0, 0.35, ironBlack, -2.6, 5.5, 6.2);
  addBox(skyline, 0.35, 11.0, 0.35, ironBlack, 3.6, 5.5, 6.2);
  addBox(skyline, 7.6, 6.0, 0.4, ironBlack, 0.5, 11.6, 6.2);
  addBox(skyline, 7.2, 5.6, 0.1, kenmoreMat, 0.5, 11.6, 6.46, 0, 0, 0, { glow: true, cast: false });

  // =========================================================================
  // 5. ANIMATED 4D HARVARD CRIMSON CREW ROWING SHELL ON THE CHARLES RIVER!
  // =========================================================================
  const shell = new THREE.Group();
  shell.userData.noMerge = true;
  keepSet.add(shell);
  const crimsonMat = matLib.color('#A51C30', { roughness: 0.35 });
  const oarWhite = matLib.color('#F4F2EA', { roughness: 0.5 });

  // Sleek long needle-thin racing shell hull
  addCyl(shell, 0.04, 0.32, 13.5, 10, crimsonMat, 0, 0.18, 0, Math.PI / 2, 0, 0, { noMerge: true });
  // 4 crew rowers & sweeping crimson-bladed oars!
  const oarsL = [];
  const oarsR = [];
  for (let i = 0; i < 4; i++) {
    const rz = -3.4 + i * 2.2;
    addCyl(shell, 0.16, 0.14, 0.65, 8, oarWhite, 0, 0.52, rz, 0, 0, 0, { noMerge: true });
    addCyl(shell, 0.11, 0.11, 0.22, 8, matLib.color('#E8C4A2'), 0, 0.96, rz, 0, 0, 0, { noMerge: true });

    const oL = new THREE.Group();
    oL.position.set(-0.22, 0.48, rz);
    addBox(oL, 2.8, 0.05, 0.06, oarWhite, -1.4, 0, 0, 0, 0, 0.14, { noMerge: true });
    addBox(oL, 0.58, 0.04, 0.18, crimsonMat, -2.75, -0.18, 0, 0, 0, 0.14, { noMerge: true });
    shell.add(oL);
    oarsL.push(oL);

    const oR = new THREE.Group();
    oR.position.set(0.22, 0.48, rz);
    addBox(oR, 2.8, 0.05, 0.06, oarWhite, 1.4, 0, 0, 0, 0, -0.14, { noMerge: true });
    addBox(oR, 0.58, 0.04, 0.18, crimsonMat, 2.75, -0.18, 0, 0, 0, -0.14, { noMerge: true });
    shell.add(oR);
    oarsR.push(oR);
  }
  shell.position.set(16.0, 0.06, -12);
  root.add(shell);

  // Permanent Static Boston Granite & Cast-Iron Gaslamp Bollards along Esplanade edge (NEVER move or scale!)
  for (const bz of [6.0, -4.0, -14.0, -24.0, -34.0]) {
    const g = new THREE.Group();
    g.position.set(5.45, 0, bz);
    addCyl(g, 0.22, 0.26, 0.22, 8, limestone, 0, 0.11, 0);
    addCyl(g, 0.12, 0.16, 0.56, 8, ironBlack, 0, 0.48, 0);
    addCyl(g, 0.16, 0.12, 0.24, 6, gasFlame, 0, 0.86, 0, 0, 0, 0, { glow: true, cast: false });
    addCyl(g, 0.03, 0.20, 0.14, 6, ironBlack, 0, 1.04, 0);
    root.add(g);
    solidCircles.push({ x: 5.45, z: bz, r: 0.46 });
  }

  // =========================================================================
  // 6. RAIN & LIGHTING RIG
  // =========================================================================
  const RAIN_COUNT = 1800;
  const rainMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.014, 1.1),
    new THREE.MeshBasicMaterial({ color: '#B8CEFF', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    RAIN_COUNT,
  );
  rainMesh.frustumCulled = false;
  rainMesh.visible = false;
  rainMesh.userData.noMerge = true;
  NOINK.push(rainMesh);
  keepSet.add(rainMesh);
  root.add(rainMesh);

  const rainSeeds = Array.from({ length: RAIN_COUNT }, () => ({
    x: (rng() - 0.5) * 44,
    y0: rng() * 24,
    z: 18 - rng() * 82,
    rotY: rng() * Math.PI,
    speedMul: 1 + Math.floor(rng() * 2),
  }));
  const _dummy = new THREE.Object3D();

  const ambLight = new THREE.AmbientLight('#FFFFFF', 2.08);
  scene.add(ambLight);

  const sunLight = new THREE.DirectionalLight('#FFF3DC', 1.12);
  sunLight.position.set(-24, 19, 24);
  sunLight.target.position.set(0, 0, -16);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -40;
  sunLight.shadow.camera.right = 40;
  sunLight.shadow.camera.top = 40;
  sunLight.shadow.camera.bottom = -40;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 150;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#D4E8FF', '#7A7265', 0);
  scene.add(hemiLight);

  const nightPoints = [
    new THREE.PointLight('#FFC970', 0, 26, 1.5),
    new THREE.PointLight('#FFC970', 0, 26, 1.5),
    new THREE.PointLight('#88C4FF', 0, 30, 1.5),
    new THREE.PointLight('#FF6858', 0, 34, 1.4),
  ];
  nightPoints[0].position.set(-7.6, 4.6, 4);
  nightPoints[1].position.set(7.6, 4.6, -16);
  nightPoints[2].position.set(16, 6.0, -36);
  nightPoints[3].position.set(0, 13.0, -64);
  nightPoints.forEach((p) => scene.add(p));

  mergeStaticMeshes(root, matLib, keepSet);

  function setLighting(style, timeOfDay) {
    const isNight = timeOfDay === 'night';
    const isInk = style === 'ink';
    if (isNight) {
      ambLight.color.set('#54649E');
      ambLight.intensity = isInk ? 0.90 : 0.56;
      sunLight.color.set('#96B0EC');
      sunLight.intensity = isInk ? 0.65 : 0.85;
      hemiLight.color.set('#3A4D80');
      hemiLight.groundColor.set('#222436');
      hemiLight.intensity = isInk ? 0.0 : 0.45;
      nightPoints.forEach((p) => { p.intensity = isInk ? 18 : 28; });
    } else {
      ambLight.color.set('#FFFFFF');
      ambLight.intensity = isInk ? 2.12 : 0.72;
      sunLight.color.set('#FFF4E0');
      sunLight.intensity = isInk ? 1.0 : 2.35;
      hemiLight.color.set('#CFE6FF');
      hemiLight.groundColor.set('#7C756A');
      hemiLight.intensity = isInk ? 0.0 : 0.65;
      nightPoints.forEach((p) => { p.intensity = 0; });
    }
    rainMesh.visible = isNight;
  }

  function update(tNorm, lay = 0, cs = 1.0, opts = {}) {
    const u = ((tNorm % 1) + 1) % 1;
    const isNight = !!opts.isNight;

    // 4D Harvard Crimson Crew Shell rows seamlessly down the Charles River!
    shell.position.z = 22 - u * 84;
    const stroke = Math.sin(u * Math.PI * 16);
    const lift = Math.cos(u * Math.PI * 16) * 0.14;
    for (let i = 0; i < oarsL.length; i++) {
      oarsL[i].rotation.y = stroke * 0.42;
      oarsL[i].rotation.z = lift;
      oarsR[i].rotation.y = -stroke * 0.42;
      oarsR[i].rotation.z = -lift;
    }

    if (isNight) {
      rainMesh.visible = true;
      const boxH = 24;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const rs = rainSeeds[i];
        const y = ((rs.y0 - u * boxH * 6 * rs.speedMul) % boxH + boxH) % boxH;
        _dummy.position.set(rs.x, y, rs.z);
        _dummy.rotation.set(0, rs.rotY, 0.06);
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    } else {
      rainMesh.visible = false;
    }
  }

  const obstacles = { polys: solidPolys, circles: solidCircles };
  setLighting('ink', 'day');
  update(0, 0, 1.0, { isNight: false });

  return {
    root,
    NOINK,
    GLOW,
    obstacles,
    lights: { ambLight, sunLight, hemiLight, nightPoints },
    setLighting,
    update,
  };
}
