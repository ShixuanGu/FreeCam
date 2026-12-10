import * as THREE from '../vendor/three.module.min.js';
import { createRNG, makeCanvasTexture, mergeStaticMeshes } from './materials.js';
import { HARVARD_YARD_BUILDINGS, HARVARD_YARD_PATHS, HARVARD_YARD_LANDMARKS } from './harvardYardData.js';
import { buildWalkerFigure, randomArchetype } from './walkers.js';
import { createGiantTRexPair } from './trexIllusion.js';

/**
 * Environment 4: Entire Real-World Harvard Yard (Old Yard + Tercentenary Theatre + New Yard)
 * built from actual OpenStreetMap building footprints & crisscrossing brick walkways!
 *
 * Aligned to Harvard Yard's architectural axes (+X = Yard East, -Z = Yard North):
 *  - Old Yard West: Johnston Gate, Massachusetts Hall, Harvard Hall, Hollis, Stoughton, Holworthy, Matthews, Grays, Straus
 *  - Old Yard East: University Hall (white granite) + iconic Bronze John Harvard Statue (with shiny golden left shoe!)
 *  - Tercentenary Theatre: Widener Library (South, 12 columns & grand steps), Memorial Church (North, white portico & spire),
 *      Weld Hall & Thayer Hall (West), Sever Hall (East, Richardson Romanesque), Emerson, Robinson, Boylston, Houghton, Lamont
 *  - Supports Region-Based Illusion Shots (each region anchors swap chairs, walkers & camera frame cleanly!)
 */
export function buildHarvardYardScene(scene, matLib, seed = 163610) {
  const rng = createRNG(seed);
  const NOINK = [];
  const GLOW = [];
  const FLAT = [];
  const keepSet = new Set();

  const root = new THREE.Group();
  root.name = 'HarvardYardFull';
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
  // 1. ENTIRE HARVARD YARD GROUND MAP (420m x 420m LAWN + 432 REAL WALKWAYS!)
  // =========================================================================
  const MAP_SIZE = 440; // covers [-220..+220] in X and Z

  const groundTex = makeCanvasTexture(2048, 2048, (g, w, h) => {
    const wx = (x) => ((x + MAP_SIZE / 2) / MAP_SIZE) * w;
    const wz = (z) => ((z + MAP_SIZE / 2) / MAP_SIZE) * h;
    const sc = (m) => (m / MAP_SIZE) * w;

    // Lush New England Yard grass everywhere inside the Yard
    g.fillStyle = '#588247';
    g.fillRect(0, 0, w, h);

    // Subtle mowed stripes across Tercentenary Theatre & Old Yard
    g.fillStyle = '#517A42';
    for (let x = -180; x <= 180; x += 6.5) {
      g.fillRect(wx(x), 0, sc(3.2), h);
    }

    // Perimeter asphalt streets (Mass Ave west/south, Quincy St east, Broadway north)
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const p of HARVARD_YARD_PATHS) {
      if (!p.road || p.pts.length < 2) continue;
      g.strokeStyle = '#535762';
      g.lineWidth = sc(p.w);
      g.beginPath();
      p.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }

    // Real crisscrossing Harvard Yard brick walkways (granite edging + warm Cambridge brick!)
    for (const p of HARVARD_YARD_PATHS) {
      if (p.road || p.pts.length < 2) continue;
      g.strokeStyle = '#C9C4BA';
      g.lineWidth = sc(p.w + 0.5);
      g.beginPath();
      p.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }
    for (const p of HARVARD_YARD_PATHS) {
      if (p.road || p.pts.length < 2) continue;
      g.strokeStyle = '#A85745';
      g.lineWidth = sc(p.w);
      g.beginPath();
      p.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }

    // Highlight brick plaza centered right around the John Harvard Statue (-47.3, -18.0) & feeder walk!
    const [sx0, sz0] = HARVARD_YARD_LANDMARKS['John Harvard Statue'];
    const stX = sx0 - 5.2;
    const stZ = sz0;
    // Feeder brick promenade straight west from Statue plaza toward Johnston Gate
    g.fillStyle = '#C9C4BA';
    g.fillRect(wx(-148), wz(stZ - 2.6), sc(102), sc(5.2));
    g.fillStyle = '#A85745';
    g.fillRect(wx(-148), wz(stZ - 2.1), sc(102), sc(4.2));
    // Circular brick plaza around John Harvard Statue & photographers
    g.fillStyle = '#C9C4BA';
    g.beginPath(); g.arc(wx(stX - 1.2), wz(stZ), sc(9.2), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#A85745';
    g.beginPath(); g.arc(wx(stX - 1.2), wz(stZ), sc(8.5), 0, Math.PI * 2); g.fill();

    // Wide brick apron in front of Widener Library steps (X in [10..70], Z in [22..37])
    g.fillStyle = '#C9C4BA';
    g.fillRect(wx(10), wz(21.5), sc(60), sc(16));
    g.fillStyle = '#A85745';
    g.fillRect(wx(10.6), wz(22.1), sc(58.8), sc(14.8));
  });

  const groundMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#697488',
    map: groundTex,
    roughness: 0.86,
    nightRoughness: 0.30,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 0);
  ground.receiveShadow = true;
  matLib.bind(ground, groundMat);
  keepSet.add(ground);
  root.add(ground);

  // =========================================================================
  // 2. ARCHITECTURAL MATERIALS & ALL 41 REAL HARVARD YARD BUILDINGS
  // =========================================================================
  const limestone = matLib.color('#E6E1D6', { nightColor: '#8B909F', roughness: 0.76 });
  const granite = matLib.color('#BDBBB3', { nightColor: '#6F7482', roughness: 0.82 });
  const whiteWood = matLib.color('#F4F1E8', { nightColor: '#9DA3B2', roughness: 0.65 });
  const slateRoof = matLib.color('#383E4A', { nightColor: '#242936', roughness: 0.74 });
  const ironBlack = matLib.color('#1E222B', { roughness: 0.42, metalness: 0.58 });
  const copperGreen = matLib.color('#4E8E78', { nightColor: '#315A52', roughness: 0.50, metalness: 0.35 });

  const wallMatCache = new Map();
  function getYardWallMat(wallHex, trimHex, role) {
    const key = `${wallHex}_${trimHex}_${role}`;
    if (wallMatCache.has(key)) return wallMatCache.get(key);

    const isWhiteGranite = role === 'univhall' || role === 'stone';
    const isRomanesque = role === 'sever';

    const paint = (g, w, h, em) => {
      g.fillStyle = em ? '#000000' : wallHex;
      g.fillRect(0, 0, w, h);

      if (!em) {
        g.fillStyle = trimHex;
        g.fillRect(0, 0, w, 12);
        g.fillStyle = isWhiteGranite ? 'rgba(60,64,72,0.10)' : 'rgba(22,12,10,0.12)';
        for (let y = 24; y < h; y += 22) g.fillRect(0, y, w, 2);
      }

      for (let col = 0; col < 2; col++) {
        const lit = (col + wallHex.charCodeAt(2)) % 2 === 0;
        const bx = col * 256;
        const wx = bx + 56;
        const ww = 144;
        const wy = 52;
        const wh = 162;

        if (em) {
          if (lit) {
            g.fillStyle = col === 0 ? '#FFE2A4' : '#FFD38A';
            g.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
            g.fillStyle = '#1A1614';
            g.fillRect(wx + ww * 0.48, wy + 5, 4, wh - 10);
            g.fillRect(wx + 5, wy + wh * 0.48, ww - 10, 4);
          }
        } else {
          // Georgian lintel & sill (or Richardsonian brick arch for Sever Hall!)
          g.fillStyle = trimHex;
          g.fillRect(wx - 10, wy - 14, ww + 20, 14);
          g.fillRect(wx - 8, wy + wh + 2, ww + 16, 10);
          g.fillStyle = isRomanesque ? '#6D3329' : '#F3F0E6';
          g.fillRect(wx - 4, wy - 3, ww + 8, wh + 6);
          g.fillStyle = '#273448';
          g.fillRect(wx, wy, ww, wh);
          // 6-over-6 white sash muntins
          g.fillStyle = isRomanesque ? '#3A2A26' : '#EFECE3';
          g.fillRect(wx + ww * 0.48, wy, 4, wh);
          g.fillRect(wx, wy + wh * 0.34, ww, 3);
          g.fillRect(wx, wy + wh * 0.68, ww, 3);
        }
      }
    };

    const map = makeCanvasTexture(512, 256, (g, w, h) => paint(g, w, h, false), {
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    const emMap = makeCanvasTexture(512, 256, (g, w, h) => paint(g, w, h, true), {
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    const mat = matLib.create({
      color: '#FFFFFF', nightColor: '#969EB4', map,
      emissive: '#FFFFFF', emissiveMap: emMap,
      dayEmissive: 0.0, nightEmissive: 1.4, roughness: 0.80,
    });
    wallMatCache.set(key, mat);
    return mat;
  }

  function buildYardPolygonBuilding(b) {
    const pts = b.pts;
    const n = pts.length;
    const h = b.h;
    const floors = Math.max(1, b.floors);

    const pos = [];
    const nrm = [];
    const uvs = [];
    for (let i = 0; i < n; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[(i + 1) % n];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const edgeLen = Math.hypot(dx, dz);
      if (edgeLen < 0.05) continue;

      // Strict outward normal & winding for poly_area > 0 in (x, z)
      const nx = dz / edgeLen;
      const nz = -dx / edgeLen;
      const uTiles = Math.max(0.5, Math.round((edgeLen / 5.2) * 2) / 2);

      pos.push(
        x0, 0, z0,   x1, h, z1,   x1, 0, z1,
        x0, 0, z0,   x0, h, z0,   x1, h, z1,
      );
      for (let k = 0; k < 6; k++) nrm.push(nx, 0, nz);
      uvs.push(
        0, 0,   uTiles, floors,   uTiles, 0,
        0, 0,   0, floors,   uTiles, floors,
      );
    }

    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));

    const wallMesh = new THREE.Mesh(wallGeo);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    matLib.bind(wallMesh, getYardWallMat(b.wall, b.trim, b.role));
    root.add(wallMesh);

    // Architectural parapet cornice cap
    const shape = new THREE.Shape();
    pts.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
    shape.closePath();
    const capH = 0.55;
    const capGeo = new THREE.ExtrudeGeometry(shape, { depth: capH, bevelEnabled: false });
    capGeo.rotateX(-Math.PI / 2);
    const capMesh = new THREE.Mesh(capGeo);
    capMesh.position.y = h;
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    matLib.bind(capMesh, matLib.color(b.trim, { nightColor: '#666E80', roughness: 0.78 }));
    root.add(capMesh);

    const bw = b.maxx - b.minx;
    const bd = b.maxz - b.minz;
    const midX = (b.minx + b.maxx) * 0.5;
    const midZ = (b.minz + b.maxz) * 0.5;

    // Pitched slate roofs, brick chimneys, cupolas & steeples
    if (b.roof === 'hip' || b.roof === 'cupola') {
      const roofH = Math.min(3.8, Math.min(bw, bd) * 0.16 + 1.5);
      const rGeo = new THREE.CylinderGeometry(Math.min(bw, bd) * 0.28, Math.min(bw, bd) * 0.62, roofH, 4);
      rGeo.rotateY(Math.PI / 4);
      const rMesh = new THREE.Mesh(rGeo);
      rMesh.scale.set((bw / Math.min(bw, bd)) * 0.85, 1, (bd / Math.min(bw, bd)) * 0.85);
      rMesh.position.set(midX, h + capH + roofH * 0.5, midZ);
      rMesh.castShadow = true;
      matLib.bind(rMesh, slateRoof);
      root.add(rMesh);

      const brickSolid = matLib.color(b.wall, { nightColor: '#663E3B', roughness: 0.86 });
      const longAlongZ = bd > bw;
      for (const s of [-0.26, 0.26]) {
        addBox(root, 1.0, 3.2, 1.2, brickSolid,
          longAlongZ ? midX : midX + bw * s,
          h + capH + roofH * 0.7,
          longAlongZ ? midZ + bd * s : midZ);
      }
      if (b.roof === 'cupola') {
        // Classic white colonial cupola on Harvard Hall!
        addCyl(root, 1.2, 1.3, 2.8, 8, whiteWood, midX, h + capH + roofH + 1.1, midZ);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
        dome.position.set(midX, h + capH + roofH + 2.5, midZ);
        matLib.bind(dome, copperGreen);
        root.add(dome);
      }
    }
  }

  for (const b of HARVARD_YARD_BUILDINGS) {
    buildYardPolygonBuilding(b);
  }

  // =========================================================================
  // 3. HERO LANDMARK DETAILS ON WIDENER, MEMORIAL CHURCH, UNIVERSITY HALL & SEVER
  // =========================================================================
  // A) WIDENER LIBRARY North Portico (X = 39.8, Z = 36.2 facing -Z across Tercentenary Theatre!)
  {
    const wid = new THREE.Group();
    wid.position.set(39.8, 0, 36.2);
    root.add(wid);

    // Monumental 12-step wide granite staircase cascading north from Z = 36.2 toward Z = 26.5!
    for (let s = 0; s < 12; s++) {
      addBox(wid, 32.0 - s * 0.3, 0.28, 0.72, granite, 0, 0.14 + s * 0.25, -9.2 + s * 0.62);
    }
    // Flanking granite stair cheek walls
    addBox(wid, 1.6, 2.6, 7.6, limestone, -16.8, 1.3, -5.8);
    addBox(wid, 1.6, 2.6, 7.6, limestone, 16.8, 1.3, -5.8);

    // Portico deck & 12 towering white Corinthian columns!
    addBox(wid, 34.8, 3.1, 5.2, limestone, 0, 1.55, -1.6);
    for (let i = 0; i < 12; i++) {
      const cx = -14.85 + i * 2.7;
      addBox(wid, 0.95, 0.55, 0.95, limestone, cx, 3.38, -3.4);
      addCyl(wid, 0.36, 0.42, 11.4, 12, limestone, cx, 9.3, -3.4);
      addBox(wid, 1.05, 0.62, 1.05, limestone, cx, 15.2, -3.4);
    }
    // Entablature & carved WIDENER LIBRARY frieze + classical triangular pediment!
    const fTex = makeCanvasTexture(1024, 140, (g, w, h) => {
      g.fillStyle = '#E6E1D6'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#B8B1A2'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#2B2825'; g.font = 'bold 58px Georgia, serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('WIDENER LIBRARY', w / 2, h / 2 + 2);
    });
    const fMat = matLib.create({
      color: '#FFFFFF', nightColor: '#9EA4B4', map: fTex,
      emissive: '#FFE8BE', emissiveMap: fTex, dayEmissive: 0.0, nightEmissive: 0.45,
    });
    addBox(wid, 35.6, 2.1, 4.6, limestone, 0, 16.5, -1.8);
    addBox(wid, 34.0, 1.8, 0.12, fMat, 0, 16.5, -4.16, 0, Math.PI, 0, { glow: true, cast: false });

    const ped = new THREE.Shape();
    ped.moveTo(-18.2, 0); ped.lineTo(18.2, 0); ped.lineTo(0, 4.4); ped.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(ped, { depth: 4.8, bevelEnabled: false });
    pedGeo.translate(0, 17.55, -4.2);
    const pedM = new THREE.Mesh(pedGeo);
    pedM.castShadow = true;
    matLib.bind(pedM, limestone);
    wid.add(pedM);
  }

  // B) MEMORIAL CHURCH South Portico & Iconic Soaring White Spire (X = 39.8, Z = -76.1 facing +Z!)
  {
    const mc = new THREE.Group();
    mc.position.set(39.8, 0, -76.1);
    root.add(mc);

    // Wide white Georgian portico steps & 8 fluted white columns facing South across Tercentenary Theatre
    for (let s = 0; s < 6; s++) {
      addBox(mc, 22.0, 0.24, 0.65, granite, 0, 0.12 + s * 0.22, 5.8 - s * 0.52);
    }
    addBox(mc, 23.2, 1.4, 4.4, limestone, 0, 0.7, 2.2);
    for (let i = 0; i < 8; i++) {
      const cx = -9.8 + i * 2.8;
      addCyl(mc, 0.30, 0.35, 10.6, 12, whiteWood, cx, 6.7, 3.6);
      addBox(mc, 0.82, 0.48, 0.82, whiteWood, cx, 12.1, 3.6);
    }
    addBox(mc, 24.0, 1.7, 4.4, whiteWood, 0, 13.1, 2.2);
    const mPed = new THREE.Shape();
    mPed.moveTo(-12.4, 0); mPed.lineTo(12.4, 0); mPed.lineTo(0, 3.4); mPed.closePath();
    const mpGeo = new THREE.ExtrudeGeometry(mPed, { depth: 4.4, bevelEnabled: false });
    mpGeo.translate(0, 13.95, 0.0);
    const mpMesh = new THREE.Mesh(mpGeo);
    mpMesh.castShadow = true;
    matLib.bind(mpMesh, whiteWood);
    mc.add(mpMesh);

    // Iconic tall tiered Georgian white wooden & gilded Memorial Church Steeple (soars to 44 m!)
    addBox(mc, 6.2, 7.5, 6.2, whiteWood, 0, 18.2, -5.5);
    addBox(mc, 6.8, 0.55, 6.8, whiteWood, 0, 22.1, -5.5);
    addCyl(mc, 2.6, 2.8, 5.4, 8, whiteWood, 0, 25.0, -5.5);
    addCyl(mc, 1.85, 2.1, 4.2, 8, whiteWood, 0, 29.8, -5.5);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.85, 12.5, 8));
    spire.position.set(0, 38.1, -5.5);
    spire.castShadow = true;
    matLib.bind(spire, whiteWood);
    mc.add(spire);
    // Golden weathervane finial at top
    const vaneMat = matLib.color('#E8B938', { roughness: 0.25, metalness: 0.8 });
    addCyl(mc, 0.08, 0.08, 2.2, 6, vaneMat, 0, 45.1, -5.5);
  }

  // C) UNIVERSITY HALL Classical White Chelmsford-Granite Bulfinch Facade (directly behind John Harvard Statue!)
  {
    const uh = new THREE.Group();
    uh.position.set(-41.0, 0, -19.2);
    root.add(uh);

    const granDark = matLib.color('#B8B6AE', { nightColor: '#696F7E', roughness: 0.78 });
    const portalDark = matLib.color('#1E2634', { roughness: 0.45 });

    // Raised Chelmsford-granite West Terrace platform (y = 0..1.52) with molded cap
    addBox(uh, 2.75, 1.44, 16.4, limestone, -1.38, 0.72, 0);
    addBox(uh, 2.95, 0.14, 16.8, whiteWood, -1.42, 1.50, 0);

    // Classical carved granite balustrade along the West Terrace (individual balusters + top rail + finial piers!)
    addBox(uh, 0.22, 0.12, 16.2, whiteWood, -2.68, 2.46, 0);
    addBox(uh, 0.20, 0.10, 16.2, granDark,  -2.68, 1.60, 0);
    for (let bz = -7.6; bz <= 7.61; bz += 0.68) {
      if (Math.abs(bz) < 1.3) continue; // open center behind statue crest
      addCyl(uh, 0.048, 0.062, 0.80, 7, whiteWood, -2.68, 2.02, bz);
    }
    for (const pz of [-8.05, -2.65, 2.65, 8.05]) {
      addBox(uh, 0.42, 1.06, 0.42, limestone, -2.68, 2.04, pz);
      addBox(uh, 0.48, 0.10, 0.48, whiteWood, -2.68, 2.58, pz);
      const urn = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8));
      urn.position.set(-2.68, 2.74, pz);
      matLib.bind(urn, whiteWood);
      uh.add(urn);
    }

    // Twin symmetrical white-granite staircases with black wrought-iron handrails!
    for (const sz of [-9.4, 9.4]) {
      const dir = sz > 0 ? 1 : -1;
      for (let s = 0; s < 6; s++) {
        addBox(uh, 2.45, 0.25, 0.52, granite, -1.38, 0.125 + s * 0.25, sz + dir * (2.1 - s * 0.44));
      }
      // Wrought-iron stair handrails flanking each staircase
      for (const rx of [-0.28, -2.48]) {
        addBox(uh, 0.06, 0.06, 2.9, ironBlack, rx, 1.56, sz + dir * 0.95, dir * 0.48, 0, 0);
        addCyl(uh, 0.03, 0.03, 0.92, 6, ironBlack, rx, 0.46, sz + dir * 2.25);
        addCyl(uh, 0.03, 0.03, 0.92, 6, ironBlack, rx, 1.98, sz - dir * 0.35);
      }
    }

    // 4 Authentic Bulfinch Chelmsford-Granite Pilasters aligned STRICTLY on masonry piers BETWEEN windows!
    // (Central 15.38m facade has 6 window bays -> piers at pz = -7.82, -2.70, +2.42, +7.54!)
    for (const pz of [-7.82, -2.70, 2.42, 7.54]) {
      addBox(uh, 0.56, 0.55, 0.94, granDark,  -0.22, 1.84, pz); // molded plinth base
      addBox(uh, 0.44, 11.2, 0.68, whiteWood, -0.18, 7.65, pz); // tall fluted pilaster shaft
      addBox(uh, 0.62, 0.42, 0.98, whiteWood, -0.24, 13.38, pz); // classical Doric/Ionic capital
    }

    // Authentic Charles Bulfinch Center Wall Niche directly behind John Harvard Statue (z = -18.03 -> pz = +1.17)
    // Pale Chelmsford-granite recessed classical panel gives crisp bright contrast behind the dark bronze statue!
    const statueLocalZ = HARVARD_YARD_LANDMARKS['John Harvard Statue'][1] - (-19.2);
    addBox(uh, 0.30, 3.85, 3.60, whiteWood,  -0.14, 3.45, statueLocalZ);
    addBox(uh, 0.22, 3.25, 2.75, limestone,  -0.22, 3.35, statueLocalZ);
    addBox(uh, 0.44, 0.26, 3.95, whiteWood,  -0.22, 5.48, statueLocalZ); // classical cornice hood
    // Twin Bulfinch arched doors cleanly aligned at the top of the North & South granite staircases!
    for (const dz of [-9.4, 9.4]) {
      addBox(uh, 0.28, 3.20, 2.15, whiteWood,  -0.14, 3.12, dz);
      addBox(uh, 0.20, 2.65, 1.45, portalDark, -0.22, 2.84, dz);
    }

    // Projecting horizontal granite stringcourses & full-length classical cornice + rooftop balustrade + 4 chimneys!
    addBox(uh, 0.34, 0.28, 44.6, whiteWood, -0.16, 4.65, 0);
    addBox(uh, 0.34, 0.28, 44.6, whiteWood, -0.16, 9.25, 0);
    addBox(uh, 0.72, 0.58, 45.2, whiteWood, -0.34, 13.92, 0); // bold projecting Bulfinch roof cornice
    // Rooftop classical stone parapet balustrade spanning the entire 44.4m West front
    addBox(uh, 0.28, 0.14, 44.4, whiteWood, -0.22, 15.15, 0);
    for (let bz = -21.0; bz <= 21.01; bz += 1.4) {
      addBox(uh, 0.16, 0.85, 0.18, limestone, -0.22, 14.66, bz);
    }
    for (const pz of [-21.8, -14.5, -7.82, 7.54, 14.5, 21.8]) {
      addBox(uh, 0.42, 1.02, 0.58, whiteWood, -0.24, 14.72, pz);
    }
    // 4 Symmetrical Historic Granite Chimneys rising gracefully above University Hall's hipped roof!
    for (const cz of [-16.2, -5.8, 5.8, 16.2]) {
      addBox(uh, 1.35, 3.6, 1.95, limestone, 5.2, 15.8, cz);
      addBox(uh, 1.58, 0.26, 2.18, granDark,  5.2, 17.68, cz);
    }
  }

  // D) SEVER HALL Richardsonian Romanesque West Entrance Turrets & Arch (X = 85.7, Z = -39.1)
  {
    const sev = new THREE.Group();
    sev.position.set(85.7, 0, -39.1);
    root.add(sev);
    const sevBrick = matLib.color('#9D3E31', { nightColor: '#663432', roughness: 0.85 });
    const sevTrim = matLib.color('#B86348', { nightColor: '#6E4540', roughness: 0.82 });
    // Twin projecting cylindrical Romanesque turrets flanking the grand Syrian arch!
    addCyl(sev, 2.2, 2.35, 15.4, 14, sevBrick, -0.8, 7.7, -5.4);
    addCyl(sev, 2.2, 2.35, 15.4, 14, sevBrick, -0.8, 7.7, 5.4);
    const tCapA = new THREE.Mesh(new THREE.ConeGeometry(2.45, 4.2, 14));
    tCapA.position.set(-0.8, 17.5, -5.4); matLib.bind(tCapA, slateRoof); sev.add(tCapA);
    const tCapB = new THREE.Mesh(new THREE.ConeGeometry(2.45, 4.2, 14));
    tCapB.position.set(-0.8, 17.5, 5.4); matLib.bind(tCapB, slateRoof); sev.add(tCapB);
    // Syrian Romanesque entrance arch recess
    addBox(sev, 2.2, 4.8, 6.6, sevTrim, -0.9, 2.4, 0);
    addBox(sev, 1.4, 3.6, 4.4, ironBlack, -1.45, 1.8, 0);
  }

  // =========================================================================
  // 4. MUSEUM-GRADE ICONIC JOHN HARVARD BRONZE STATUE ("STATUE OF THREE LIES")
  //    Daniel Chester French (1884) — Sculpted bronze seated figure, turned colonial
  //    armchair, gleaming rubbed golden left shoe, multi-tiered granite pedestal,
  //    3 cast-bronze plaques (Inscription + Harvard VERITAS Shield + Emmanuel Shield),
  //    and crisp 3D granite-curbed brick circular plaza & promenade edging!
  // =========================================================================
  {
    const [jx, jz] = HARVARD_YARD_LANDMARKS['John Harvard Statue'];
    const stX = jx - 5.2;
    const stZ = jz;

    // A) Crisp 3D Granite-Curbed Brick Circular Plaza & Main Promenade Edging (razor-sharp up close!)
    const crispBrickMat = matLib.color('#A95848', { nightColor: '#5B3D3B', roughness: 0.86 });
    const plazaDisk = new THREE.Mesh(new THREE.CylinderGeometry(7.25, 7.25, 0.014, 40));
    plazaDisk.position.set(stX, 0.007, stZ);
    plazaDisk.receiveShadow = true;
    plazaDisk.castShadow = false;
    matLib.bind(plazaDisk, crispBrickMat);
    NOINK.push(plazaDisk);
    keepSet.add(plazaDisk);
    root.add(plazaDisk);

    // Outer granite curb ring around the circular plaza (leaving clean path openings West/North/South!)
    const curbSegs = 36;
    for (let k = 0; k < curbSegs; k++) {
      const ang = (k / curbSegs) * Math.PI * 2;
      const cx = stX + Math.cos(ang) * 7.42;
      const cz = stZ + Math.sin(ang) * 7.42;
      // Leave crisp openings for the main West promenade and North/South University Hall paths
      if (Math.cos(ang) < -0.92 && Math.abs(Math.sin(ang)) < 0.36) continue;
      if (Math.abs(Math.cos(ang)) < 0.34 && Math.abs(Math.sin(ang)) > 0.90) continue;
      addBox(root, 0.42, 0.11, 1.38, granite, cx, 0.055, cz, 0, -ang, 0, { cast: false });
    }
    // Crisp 3D granite curb rails framing the main East-West Johnston Gate -> Statue brick promenade!
    for (const dz of [-2.85, 2.85]) {
      addBox(root, 58.0, 0.09, 0.28, granite, stX - 36.2, 0.045, stZ + dz, 0, 0, 0, { cast: false });
    }

    const statue = new THREE.Group();
    statue.position.set(stX, 0, stZ);
    statue.rotation.y = -Math.PI / 2; // faces straight West (-X) across Old Yard toward Johnston Gate!
    root.add(statue);

    // 4-tone patinated sculptural bronze palette
    const bronze          = matLib.color('#3B5047', { nightColor: '#2E403D', roughness: 0.34, metalness: 0.74 });
    const bronzeHighlight = matLib.color('#567064', { nightColor: '#3E5550', roughness: 0.28, metalness: 0.72 });
    const bronzeDark      = matLib.color('#26352F', { nightColor: '#1F2C29', roughness: 0.42, metalness: 0.68 });
    const goldShoe = matLib.create({
      color: '#F6C842', nightColor: '#E5B838',
      emissive: '#6E500E', dayEmissive: 0.14, nightEmissive: 0.55,
      roughness: 0.12, metalness: 0.94,
    });
    const pedGranite = matLib.color('#CFCBC1', { nightColor: '#767D8D', roughness: 0.78 });
    const pedLight   = matLib.color('#E2DFD6', { nightColor: '#848B9B', roughness: 0.74 });

    // B) Authentic Multi-Tiered Classical Chelmsford-Granite Pedestal (total height = 2.58 m)
    addBox(statue, 3.05, 0.22, 3.05, granite,    0, 0.11, 0); // Step 1
    addBox(statue, 2.52, 0.22, 2.52, granite,    0, 0.33, 0); // Step 2
    addBox(statue, 2.08, 0.20, 2.08, pedGranite, 0, 0.54, 0); // Step 3 molded plinth
    addBox(statue, 1.82, 0.16, 1.82, pedLight,   0, 0.72, 0); // Cyma base collar
    addBox(statue, 1.56, 1.38, 1.56, pedGranite, 0, 1.49, 0); // Classical granite die shaft
    // Corner recessed architectural reveal ribs on pedestal shaft
    for (const sx of [-0.77, 0.77]) {
      for (const sz of [-0.77, 0.77]) {
        addBox(statue, 0.10, 1.36, 0.10, pedLight, sx, 1.49, sz);
      }
    }
    // Projecting classical entablature frieze & cornice cap
    addBox(statue, 1.72, 0.14, 1.72, pedLight,   0, 2.25, 0);
    addBox(statue, 1.98, 0.18, 1.98, pedLight,   0, 2.41, 0);
    addBox(statue, 1.74, 0.10, 1.74, pedGranite, 0, 2.54, 0);

    // THREE Real Cast-Bronze Pedestal Tablets (Front Inscription + Harvard VERITAS + Emmanuel College!)
    const plaqueTex = makeCanvasTexture(512, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#3C4E46'); gr.addColorStop(1, '#283630');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#C9A858'; g.lineWidth = 14; g.strokeRect(18, 18, w - 36, h - 36);
      g.strokeStyle = '#7C9486'; g.lineWidth = 4;  g.strokeRect(36, 36, w - 72, h - 72);
      // Corner bronze rosettes
      g.fillStyle = '#D4B668';
      for (const [rx, ry] of [[52, 52], [w - 52, 52], [52, h - 52], [w - 52, h - 52]]) {
        g.beginPath(); g.arc(rx, ry, 10, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#EFE2B8'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 52px Georgia, serif';
      g.fillText('JOHN HARVARD', w / 2, 168);
      g.fillStyle = '#C9A858';
      g.fillRect(w * 0.26, 218, w * 0.48, 4);
      g.fillStyle = '#E8D8A6';
      g.font = 'bold 42px Georgia, serif';
      g.fillText('FOUNDER', w / 2, 276);
      g.font = 'bold 46px Georgia, serif';
      g.fillText('1638', w / 2, 352);
    });
    const plaqueMat = matLib.create({ color: '#FFFFFF', map: plaqueTex, roughness: 0.34, metalness: 0.62 });
    addBox(statue, 1.04, 1.04, 0.08, bronzeDark, 0, 1.49, 0.78);
    addBox(statue, 0.96, 0.96, 0.06, plaqueMat,  0, 1.49, 0.81, 0, 0, 0, { cast: false });

    const makeCrestMat = (isHarvard) => {
      const tex = makeCanvasTexture(256, 256, (g, w, h) => {
        g.fillStyle = '#33453E'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#C9A858'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
        // Heraldic shield outline
        g.fillStyle = isHarvard ? '#59292B' : '#2C3E52';
        g.strokeStyle = '#DFC478'; g.lineWidth = 7;
        g.beginPath();
        g.moveTo(w * 0.24, 42); g.lineTo(w * 0.76, 42);
        g.lineTo(w * 0.76, 136); g.quadraticCurveTo(w * 0.76, 198, w * 0.5, 220);
        g.quadraticCurveTo(w * 0.24, 198, w * 0.24, 136); g.closePath();
        g.fill(); g.stroke();
        g.fillStyle = '#EFE2B8';
        if (isHarvard) {
          // Iconic 3 Open Books (VE-RI-TAS)
          for (const [bx, by] of [[w * 0.38, 86], [w * 0.62, 86], [w * 0.50, 152]]) {
            g.fillRect(bx - 19, by - 14, 17, 26);
            g.fillRect(bx + 2,  by - 14, 17, 26);
          }
          g.font = 'bold 20px Georgia, serif'; g.textAlign = 'center';
          g.fillText('VERITAS', w * 0.5, 196);
        } else {
          // Emmanuel College heraldic diamond & lion emblem
          g.beginPath();
          g.moveTo(w * 0.5, 68); g.lineTo(w * 0.66, 128); g.lineTo(w * 0.5, 188); g.lineTo(w * 0.34, 128);
          g.closePath(); g.fill();
        }
      });
      return matLib.create({ color: '#FFFFFF', map: tex, roughness: 0.36, metalness: 0.62 });
    };
    addBox(statue, 0.08, 0.86, 0.86, makeCrestMat(true),   0.80, 1.49, 0, 0, 0, 0, { cast: false });
    addBox(statue, 0.08, 0.86, 0.86, makeCrestMat(false), -0.80, 1.49, 0, 0, 0, 0, { cast: false });

    // C) Sculpted Heroic-Scale Bronze Monument (scale S = 1.24 atop pedestal y = 2.59 m!)
    const figRoot = new THREE.Group();
    figRoot.position.set(0, 2.59, 0);
    figRoot.scale.setScalar(1.24);
    statue.add(figRoot);

    // Molded bronze statue plinth
    addBox(figRoot, 1.16, 0.11, 1.24, bronzeDark, 0, 0.055, 0.02);
    addBox(figRoot, 1.06, 0.06, 1.14, bronze,     0, 0.135, 0.02);

    // 17th-Century Colonial Turned-Wood Armchair (open turned legs, spindle stretchers, acorn finials!)
    const cy = 0.16;
    // 4 turned corner legs
    for (const [lx, lz] of [[-0.38, -0.36], [0.38, -0.36], [-0.38, 0.24], [0.38, 0.24]]) {
      addCyl(figRoot, 0.048, 0.056, 0.62, 10, bronzeDark, lx, cy + 0.31, lz);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8));
      knob.position.set(lx, cy + 0.32, lz); matLib.bind(knob, bronze); figRoot.add(knob);
    }
    // Lower turned cross-stretchers (open daylight passes under chair!)
    addCyl(figRoot, 0.032, 0.032, 0.76, 8, bronzeDark, 0, cy + 0.18, -0.36, 0, 0, Math.PI / 2);
    addCyl(figRoot, 0.032, 0.032, 0.76, 8, bronzeDark, 0, cy + 0.18,  0.24, 0, 0, Math.PI / 2);
    addCyl(figRoot, 0.032, 0.032, 0.60, 8, bronzeDark, -0.38, cy + 0.18, -0.06, Math.PI / 2, 0, 0);
    addCyl(figRoot, 0.032, 0.032, 0.60, 8, bronzeDark,  0.38, cy + 0.18, -0.06, Math.PI / 2, 0, 0);
    // Molded seat & upholstered fringe apron
    addBox(figRoot, 0.86, 0.14, 0.72, bronzeDark, 0, cy + 0.60, -0.06);
    addBox(figRoot, 0.80, 0.08, 0.66, bronze,     0, cy + 0.69, -0.06);
    // Tall colonial backrest posts + iconic bronze acorn finials + carved arched crest rail!
    for (const sx of [-0.38, 0.38]) {
      addCyl(figRoot, 0.046, 0.050, 1.06, 10, bronzeDark, sx, cy + 1.14, -0.36);
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8));
      fin.scale.set(0.9, 1.35, 0.9);
      fin.position.set(sx, cy + 1.72, -0.36); matLib.bind(fin, bronzeHighlight); figRoot.add(fin);
      // Front arm-support balusters + gently curved armrests
      addCyl(figRoot, 0.038, 0.046, 0.34, 8, bronzeDark, sx, cy + 0.82, 0.22);
      addBox(figRoot, 0.10, 0.08, 0.68, bronze, sx, cy + 0.99, -0.06);
      const scrollEnd = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8));
      scrollEnd.position.set(sx, cy + 0.99, 0.29); matLib.bind(scrollEnd, bronzeHighlight); figRoot.add(scrollEnd);
    }
    // Carved back panel & scrolled crest
    addBox(figRoot, 0.72, 0.84, 0.09, bronzeDark, 0, cy + 1.14, -0.36);
    addBox(figRoot, 0.84, 0.12, 0.11, bronze,     0, cy + 1.56, -0.36);
    addCyl(figRoot, 0.06, 0.12, 0.16, 10, bronzeHighlight, 0, cy + 1.66, -0.36);

    // D) Sculpted Bronze Figure of John Harvard (heroic academic posture, Puritan collar, pleated cloak, open book & rubbed gold shoe!)
    // Sculpted Puritan doublet torso & shoulders
    addCyl(figRoot, 0.22, 0.27, 0.64, 14, bronze, 0, cy + 1.10, -0.04);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12));
    chest.scale.set(1.18, 0.86, 0.82);
    chest.position.set(0, cy + 1.34, -0.02); chest.castShadow = true;
    matLib.bind(chest, bronze); figRoot.add(chest);
    // Doublet button placket & belted waist sash
    addBox(figRoot, 0.05, 0.42, 0.04, bronzeHighlight, 0, cy + 1.12, 0.19);
    addCyl(figRoot, 0.26, 0.27, 0.08, 12, bronzeDark, 0, cy + 0.86, -0.03);

    // Iconic Broad 17th-Century Puritan Falling Linen Collar (two bright patinated collar tabs on chest!)
    addBox(figRoot, 0.34, 0.04, 0.26, bronzeHighlight, 0, cy + 1.49, 0.04, 0.22, 0, 0);
    addBox(figRoot, 0.11, 0.17, 0.04, bronzeHighlight, -0.075, cy + 1.40, 0.20, -0.18, 0.12, 0.08);
    addBox(figRoot, 0.11, 0.17, 0.04, bronzeHighlight,  0.075, cy + 1.40, 0.20, -0.18, -0.12, -0.08);

    // Flowing Asymmetric Academic Scholar's Gown / Cloak with 5 sculpted vertical drapery folds!
    const cloakMain = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.82, 14));
    cloakMain.position.set(0.04, cy + 1.08, -0.14);
    cloakMain.scale.set(1.12, 1.0, 0.92);
    cloakMain.castShadow = true;
    matLib.bind(cloakMain, bronze); figRoot.add(cloakMain);
    // Cascading pleated cloak folds draped over the left chair side & across the lap!
    const foldCoords = [
      [0.34, cy + 0.72, -0.12, 0.08, 0.78, 0.10],
      [0.42, cy + 0.56, -0.02, 0.07, 0.86, 0.08],
      [0.36, cy + 0.52,  0.10, 0.06, 0.72, 0.08],
      [-0.32, cy + 0.74, -0.14, 0.07, 0.68, 0.09],
      [0.06, cy + 0.76,  0.18, 0.28, 0.22, 0.44],
    ];
    for (const [fx, fy, fz, rw, rh, rd] of foldCoords) {
      addCyl(figRoot, rw * 0.75, rw, rh, 8, bronzeHighlight, fx, fy, fz, 0.10, 0, -fx * 0.25);
    }

    // Seated Thighs & Breeches
    addCyl(figRoot, 0.125, 0.105, 0.52, 10, bronze, -0.18, cy + 0.76, 0.20, Math.PI / 2 - 0.12, -0.08, 0);
    addCyl(figRoot, 0.125, 0.105, 0.56, 10, bronze,  0.19, cy + 0.76, 0.24, Math.PI / 2 - 0.08,  0.10, 0);

    // Right Lower Leg (tucked neatly back) + Colonial Buckled Bronze Shoe
    addCyl(figRoot, 0.092, 0.074, 0.58, 10, bronze, -0.21, cy + 0.42, 0.39, -0.14, 0, 0);
    addBox(figRoot, 0.13, 0.09, 0.28, bronzeDark, -0.21, cy + 0.10, 0.44);
    addBox(figRoot, 0.09, 0.05, 0.05, bronzeHighlight, -0.21, cy + 0.15, 0.48);

    // Left Lower Leg (extending proudly forward!) + ICONIC GLEAMING RUBBED GOLDEN LEFT SHOE!
    addCyl(figRoot, 0.094, 0.076, 0.62, 10, bronze, 0.23, cy + 0.42, 0.50, 0.30, 0, 0);
    const shoeGrp = new THREE.Group();
    shoeGrp.position.set(0.24, cy + 0.09, 0.65);
    shoeGrp.rotation.y = 0.14;
    figRoot.add(shoeGrp);
    addBox(shoeGrp, 0.14, 0.085, 0.18, goldShoe, 0, 0.01, -0.04); // arch & instep
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10));
    toeCap.scale.set(1.02, 0.68, 1.55);
    toeCap.position.set(0, 0.00, 0.08);
    matLib.bind(toeCap, goldShoe); shoeGrp.add(toeCap); // gleaming rubbed golden toe!
    addBox(shoeGrp, 0.11, 0.055, 0.09, bronzeDark, 0, -0.025, -0.11); // stacked pilgrim heel
    addBox(shoeGrp, 0.09, 0.055, 0.05, goldShoe,   0, 0.065, 0.03);   // colonial shoe buckle

    // Sculpted Open 17th-Century Folio Bible / Book resting on left knee!
    const book = new THREE.Group();
    book.position.set(0.18, cy + 0.90, 0.37);
    book.rotation.set(0.32, -0.18, -0.12);
    figRoot.add(book);
    addBox(book, 0.20, 0.04, 0.30, bronzeDark,      -0.10, 0.00, 0, 0, 0,  0.20);
    addBox(book, 0.20, 0.04, 0.30, bronzeDark,       0.10, 0.00, 0, 0, 0, -0.20);
    addBox(book, 0.18, 0.035, 0.27, bronzeHighlight, -0.09, 0.03, 0, 0, 0,  0.22);
    addBox(book, 0.18, 0.035, 0.27, bronzeHighlight,  0.09, 0.03, 0, 0, 0, -0.22);

    // Sculpted Arms, Cuffed Sleeves & Hands (right hand on armrest, left hand holding open book!)
    // Right arm resting on sculpted armrest
    addCyl(figRoot, 0.078, 0.068, 0.34, 10, bronze, -0.32, cy + 1.24, 0.02, 0.32, 0, 0.26);
    addCyl(figRoot, 0.068, 0.054, 0.32, 10, bronze, -0.38, cy + 1.04, 0.18, 1.35, 0, 0.06);
    addCyl(figRoot, 0.064, 0.060, 0.06, 8, bronzeHighlight, -0.38, cy + 1.03, 0.28, Math.PI / 2, 0, 0); // cuff
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8));
    rHand.scale.set(0.9, 0.75, 1.25);
    rHand.position.set(-0.38, cy + 1.03, 0.34); matLib.bind(rHand, bronzeHighlight); figRoot.add(rHand);
    // Left arm cradling the open folio book on left knee
    addCyl(figRoot, 0.078, 0.068, 0.34, 10, bronze, 0.31, cy + 1.24, 0.04, 0.45, 0, -0.24);
    addCyl(figRoot, 0.068, 0.054, 0.32, 10, bronze, 0.28, cy + 1.02, 0.22, 1.15, -0.35, 0);
    addCyl(figRoot, 0.064, 0.060, 0.06, 8, bronzeHighlight, 0.22, cy + 0.96, 0.32, 1.15, -0.35, 0); // cuff
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8));
    lHand.scale.set(1.1, 0.65, 1.2);
    lHand.position.set(0.18, cy + 0.94, 0.38); matLib.bind(lHand, bronzeHighlight); figRoot.add(lHand);

    // Noble Sculpted Head, Facial Planes & Flowing Shoulder-Length 17th-Century Cavalier Locks!
    const headGrp = new THREE.Group();
    headGrp.position.set(0, cy + 1.62, -0.01);
    headGrp.rotation.set(-0.04, 0.12, 0); // thoughtful slight gaze across Old Yard
    figRoot.add(headGrp);
    addCyl(headGrp, 0.068, 0.084, 0.16, 10, bronze, 0, -0.02, 0); // neck
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.158, 16, 14));
    cranium.scale.set(0.88, 1.14, 0.96);
    cranium.position.set(0, 0.16, 0.01); cranium.castShadow = true;
    matLib.bind(cranium, bronzeHighlight); headGrp.add(cranium);
    // Sculpted jaw, brow ridge & nose bridge catching warm bronze highlights!
    addBox(headGrp, 0.14, 0.042, 0.05, bronzeHighlight, 0, 0.20, 0.14); // brow
    addBox(headGrp, 0.036, 0.085, 0.06, bronzeHighlight, 0, 0.15, 0.165, -0.15, 0, 0); // nose
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8));
    chin.position.set(0, 0.04, 0.115); matLib.bind(chin, bronzeHighlight); headGrp.add(chin);
    // Flowing layered 17th-century shoulder-length wavy Puritan hair framing the face!
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.166, 14, 10));
    hairTop.scale.set(0.96, 0.78, 1.04);
    hairTop.position.set(0, 0.23, -0.02); matLib.bind(hairTop, bronzeDark); headGrp.add(hairTop);
    for (const [hx, hy, hz, rT, rB, hh, rz] of [
      [-0.14, 0.08, -0.01, 0.062, 0.076, 0.28,  0.14],
      [ 0.14, 0.08, -0.01, 0.062, 0.076, 0.28, -0.14],
      [-0.12, 0.06, -0.10, 0.068, 0.084, 0.30,  0.10],
      [ 0.12, 0.06, -0.10, 0.068, 0.084, 0.30, -0.10],
      [ 0.00, 0.05, -0.13, 0.095, 0.120, 0.32,  0.00],
    ]) {
      addCyl(headGrp, rT, rB, hh, 8, bronzeDark, hx, hy, hz, 0.12, 0, rz);
    }
  }

  // =========================================================================
  // 5. JOHNSTON GATE, YARD PERIMETER FENCE, LAMPS & AUTUMN NEW ENGLAND TREES
  // =========================================================================
  const brickPier = matLib.color('#9E4436', { nightColor: '#663B37', roughness: 0.86 });
  // Historic Johnston Gate at exact real-world position (-150.9, -17.2) between Mass Hall & Harvard Hall!
  {
    const [gx, gz] = HARVARD_YARD_LANDMARKS['Johnston Gate'];
    for (const dz of [-4.2, 4.2]) {
      addBox(root, 1.45, 4.8, 1.45, brickPier, gx, 2.4, gz + dz);
      addBox(root, 1.75, 0.40, 1.75, limestone, gx, 4.95, gz + dz);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8));
      ball.position.set(gx, 5.5, gz + dz);
      matLib.bind(ball, limestone);
      root.add(ball);
    }
    // Wrought-iron arch overthrow spanning Johnston Gate
    addBox(root, 0.18, 0.22, 8.4, ironBlack, gx, 4.55, gz);
    addBox(root, 0.14, 0.95, 2.8, ironBlack, gx, 5.1, gz);
  }

  // Wrought-iron perimeter brick wall along West edge (Mass Ave, X = -151)
  for (let z = -120; z <= 90; z += 7.0) {
    if (z > -24 && z < -10) continue; // Johnston Gate opening!
    addBox(root, 0.65, 2.6, 0.65, brickPier, -151, 1.3, z);
    addBox(root, 0.80, 0.22, 0.80, limestone, -151, 2.7, z);
    addBox(root, 0.42, 0.85, 6.4, brickPier, -151, 0.42, z + 3.5);
    addBox(root, 0.08, 0.08, 6.4, ironBlack, -151, 2.35, z + 3.5);
  }

  // Warm Harvard Yard wrought-iron lamp posts along Tercentenary & Old Yard walkways!
  const lanternGlow = matLib.create({
    color: '#FFF6D8', emissive: '#FFE29A', dayEmissive: 0.05, nightEmissive: 2.3,
  });
  const lampSpots = [
    // Tercentenary Theatre North-South axis (flanking Widener <-> Memorial Church)
    [22, 16], [58, 16], [22, -4], [58, -4], [22, -24], [58, -24], [22, -46], [58, -46], [22, -64], [58, -64],
    // Old Yard East-West axis (Johnston Gate -> John Harvard Statue; outer statue lamps framed cleanly beside T-Rexes)
    [-130, -10], [-130, -26], [-104, -10], [-104, -26], [-78, -10], [-78, -26], [-56.5, -5.0], [-56.5, -31.0],
    // Old Yard North-South quad
    [-78, -56], [-58, -56], [-78, -88], [-58, -88], [-78, 20], [-58, 20], [-78, 48], [-58, 48],
    // Sever Hall plaza
    [76, -22], [76, -52],
  ];
  for (const [lx, lz] of lampSpots) {
    // Classic fluted colonial cast-iron Harvard Yard lamppost with hexagonal lantern cage & finial!
    addCyl(root, 0.15, 0.23, 0.58, 8, ironBlack, lx, 0.29, lz);
    addCyl(root, 0.10, 0.15, 0.32, 8, ironBlack, lx, 0.72, lz);
    addCyl(root, 0.055, 0.085, 3.15, 8, ironBlack, lx, 2.42, lz);
    addBox(root, 0.42, 0.06, 0.06, ironBlack, lx, 3.85, lz); // ladder rest bar!
    addCyl(root, 0.24, 0.15, 0.48, 6, lanternGlow, lx, 4.24, lz, 0, 0, 0, { glow: true, cast: false });
    addCyl(root, 0.03, 0.29, 0.26, 6, ironBlack, lx, 4.60, lz); // hexagonal lantern cap + finial
  }

  // Lush New England Autumn Elms & Maples distributed cleanly across the real Yard lawns!
  const trunkMat = matLib.color('#4E3B2E', { roughness: 0.92 });
  const leafPal = [
    matLib.color('#4D7A43', { nightColor: '#243C2D', roughness: 0.88 }),
    matLib.color('#D98B2B', { nightColor: '#6E4B2B', roughness: 0.86 }),
    matLib.color('#BF3A2E', { nightColor: '#5F282C', roughness: 0.86 }),
    matLib.color('#648F4C', { nightColor: '#2B4734', roughness: 0.88 }),
  ];

  // Point-in-AABB helper to keep trees safely outside building footprints, chairs, lawn readers & key sightlines
  const treeCircles = [];
  const treeBlocked = (tx, tz) => {
    for (const b of HARVARD_YARD_BUILDINGS) {
      if (tx > b.minx - 3.8 && tx < b.maxx + 3.8 && tz > b.minz - 3.8 && tz < b.maxz + 3.8) return true;
    }
    // Keep narrow sightline corridors & lawn lounging clusters cleanly open!
    if (tx > -145 && tx < -42 && Math.abs(tz + 18) < 13.8) return true; // Johnston Gate -> Statue & Giant T-Rex sightline
    if (Math.abs(tx - 39.8) < 15 && tz > -74 && tz < 36) return true;   // Tercentenary center axis
    if (tx > -15 && tx < 85 && Math.abs(tz + 39) < 9.5) return true;    // Sever Hall sightline
    if (tx > -74 && tx < -54 && tz > -38 && tz < -2) return true;       // Old Yard chairs & lawn readers
    if (tx > 18 && tx < 62 && tz > -14 && tz < 14) return true;         // Tercentenary chairs & lawn readers
    return false;
  };

  let treeIdx = 0;
  for (let gx = -132; gx <= 102; gx += 18) {
    for (let gz = -118; gz <= 98; gz += 18) {
      const tx = gx + (rng() - 0.5) * 9;
      const tz = gz + (rng() - 0.5) * 9;
      if (treeBlocked(tx, tz)) continue;
      if (rng() < 0.25) continue;
      treeCircles.push({ x: tx, z: tz, r: 0.65 });
      const g = new THREE.Group();
      g.position.set(tx, 0, tz);
      root.add(g);
      addCyl(g, 0.18, 0.30, 3.6, 7, trunkMat, 0, 1.8, 0);
      const fm = leafPal[treeIdx++ % leafPal.length];
      const sc = 0.88 + rng() * 0.35;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3 * sc, 1));
      c1.position.set(0, 5.2 * sc, 0); c1.scale.set(1.18, 0.88, 1.18); c1.castShadow = c1.receiveShadow = true;
      matLib.bind(c1, fm); g.add(c1);
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 * sc, 1));
      c2.position.set((treeIdx % 2 ? 1 : -1) * 1.1, 4.3 * sc, 0.6); c2.castShadow = c2.receiveShadow = true;
      matLib.bind(c2, fm); g.add(c2);
    }
  }

  // =========================================================================
  // 6. FIXED COLORFUL HARVARD YARD CHAIRS (STATIC ON THE GROUND — NEVER MOVING!)
  //    PLUS LIVING CAMPUS LIFE: SEATED READERS, LAWN BOOK-READERS, STATUE PHOTOS & QUEUE!
  // =========================================================================
  const chairColors = ['#A51C30', '#E6A82E', '#1F4B7A', '#2D6B4F', '#E8613C', '#3A7CA5'];
  const solidCircles = [
    ...treeCircles,
    ...lampSpots.map(([lx, lz]) => ({ x: lx, z: lz, r: 0.42 })),
    // John Harvard Statue pedestal solid boundary
    { x: HARVARD_YARD_LANDMARKS['John Harvard Statue'][0] - 5.2, z: HARVARD_YARD_LANDMARKS['John Harvard Statue'][1], r: 2.55 },
    // Giant Concave (North) & Moving-Convex (South) T-Rex optical illusion sculptures flanking the Statue!
    { x: -52.2, z: -25.8, r: 2.35 },
    { x: -52.2, z: -10.2, r: 2.35 },
  ];

  // =========================================================================
  // 5B. GIANT FOLDED-PAPER T-REX PAIR (CONCAVE STATIC vs. CONVEX HEAD-TRACKING!)
  //     Flanking the John Harvard Statue symmetrically on Old Yard lawn:
  //       - North (-52.2, -25.8): 100% STATIC hollow concave paper T-Rex (~5.5 m tall)
  //       - South (-52.2, -10.2): Protruding solid convex 3D head rotating in SO(3)
  //         so from the front sweet spot BOTH giant T-Rexes look identical!
  // =========================================================================
  const trexPair = createGiantTRexPair(root, {
    FLAT,
    NOINK,
    keepSet,
    concavePos: [-52.2, 0.01, -25.8],
    convexPos: [-52.2, 0.01, -10.2],
    worldYawRad: -Math.PI / 2 - THREE.MathUtils.degToRad(34.0),
    scale: 4.6,
  });

  // Helper: build an open book prop (two angled cream pages + colored cover!)
  const pageMat = matLib.color('#F8F4EA', { roughness: 0.78 });
  const laptopSilver = matLib.color('#C9CED8', { roughness: 0.35, metalness: 0.65 });
  const screenGlow = matLib.create({
    color: '#D8EEFF', emissive: '#9CD4FF', dayEmissive: 0.25, nightEmissive: 1.4, roughness: 0.2,
  });
  const bookCovers = ['#A51C30', '#1E3A68', '#2E6247', '#B87A24', '#6E355B'];

  function makeOpenBook(coverHex) {
    const bk = new THREE.Group();
    bk.userData.noMerge = true;
    const cov = matLib.color(coverHex, { roughness: 0.75 });
    addBox(bk, 0.21, 0.02, 0.26, cov, -0.10, 0.0, 0, 0, 0, 0.22, { noMerge: true });
    addBox(bk, 0.21, 0.02, 0.26, cov, 0.10, 0.0, 0, 0, 0, -0.22, { noMerge: true });
    addBox(bk, 0.19, 0.022, 0.24, pageMat, -0.095, 0.015, 0, 0, 0, 0.22, { noMerge: true });
    addBox(bk, 0.19, 0.022, 0.24, pageMat, 0.095, 0.015, 0, 0, 0, -0.22, { noMerge: true });
    return bk;
  }

  function makeOpenLaptop() {
    const lp = new THREE.Group();
    lp.userData.noMerge = true;
    addBox(lp, 0.34, 0.02, 0.23, laptopSilver, 0, 0, 0, 0, 0, 0, { noMerge: true });
    addBox(lp, 0.34, 0.22, 0.018, laptopSilver, 0, 0.11, 0.11, -0.22, 0, 0, { noMerge: true });
    addBox(lp, 0.30, 0.18, 0.01, screenGlow, 0, 0.11, 0.10, -0.22, 0, 0, { noMerge: true });
    return lp;
  }

  // Build one FIXED iconic colorful Harvard Yard chair at (x, 0, z) rotated by ry
  function addFixedYardChair(x, z, ry, colorHex) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const cm = matLib.color(colorHex, { roughness: 0.54 });
    addBox(g, 0.56, 0.06, 0.52, cm, 0, 0.46, 0);
    addBox(g, 0.56, 0.52, 0.06, cm, 0, 0.72, -0.24, -0.14, 0, 0);
    addBox(g, 0.05, 0.48, 0.05, ironBlack, -0.24, 0.24, 0.21);
    addBox(g, 0.05, 0.48, 0.05, ironBlack, 0.24, 0.24, 0.21);
    addBox(g, 0.05, 0.48, 0.05, ironBlack, -0.24, 0.24, -0.21);
    addBox(g, 0.05, 0.48, 0.05, ironBlack, 0.24, 0.24, -0.21);
    addBox(g, 0.06, 0.05, 0.48, cm, -0.28, 0.64, -0.02);
    addBox(g, 0.06, 0.05, 0.48, cm, 0.28, 0.64, -0.02);
    root.add(g);
    // Register every fixed chair as a solid obstacle so walkers NEVER cross it!
    solidCircles.push({ x, z, r: 0.78 });
    return g;
  }

  // Living campus animated figures list (updated deterministically every frame!)
  const campusActors = [];

  function spawnSeatedPerson(x, z, ry, activity, idx) {
    const spec = randomArchetype(rng, idx % 2 === 0 ? 'student' : 'hoodie');
    spec.briefcase = false;
    spec.tote = null;
    spec.backpack = null; // avoids clipping chair backrest
    const fig = buildWalkerFigure(matLib, spec, rng);
    fig.group.position.set(x, -0.37 * fig.scale, z);
    fig.group.rotation.y = ry;
    // Natural seated leg pose over chair seat (y = 0.46m -> feet flush on ground)
    fig.legL.hip.rotation.x = -1.50;
    fig.legR.hip.rotation.x = -1.50;
    fig.legL.knee.rotation.x = 1.48;
    fig.legR.knee.rotation.x = 1.48;
    fig.upper.rotation.x = -0.06;

    if (activity === 'book' || activity === 'laptop') {
      fig.armL.sh.rotation.set(-0.52, 0, -0.14);
      fig.armL.el.rotation.set(-0.96, 0, 0);
      fig.armR.sh.rotation.set(-0.52, 0, 0.14);
      fig.armR.el.rotation.set(-0.96, 0, 0);
      fig.headGroup.rotation.x = 0.30;
      const prop = activity === 'book'
        ? makeOpenBook(bookCovers[idx % bookCovers.length])
        : makeOpenLaptop();
      prop.position.set(0, 0.14, 0.34);
      prop.rotation.x = activity === 'book' ? 0.36 : 0;
      fig.upper.add(prop);
    } else {
      // Relaxed chatting seated pose
      fig.armL.sh.rotation.set(-0.28, 0, -0.16);
      fig.armL.el.rotation.set(-0.78, 0, 0);
      fig.armR.sh.rotation.set(-0.42, 0, 0.12);
      fig.armR.el.rotation.set(-0.85, 0, 0);
    }
    keepSet.add(fig.group);
    root.add(fig.group);
    campusActors.push({ kind: 'seated', fig, activity, phase0: rng() * Math.PI * 2 });
  }

  // 30 FIXED Colorful Harvard Yard Chairs clustered naturally across Old Yard, Tercentenary Theatre & Sever Quad!
  // Each entry: [x, z, rotY, colorIdx, seatedActivity (null | 'book' | 'laptop' | 'chat')]
  const fixedChairSpecs = [
    // Old Yard North Lawn (beside John Harvard Statue & University Hall sightline)
    [-60.5, -24.8,  0.35, 0, 'book'],
    [-58.4, -25.4, -0.20, 1, 'chat'],
    [-62.6, -26.2,  0.85, 2, null],
    [-60.0, -27.2,  0.05, 3, 'laptop'],
    // Old Yard South Lawn (visible from statue & Johnston Gate shots)
    [-70.5, -10.5,  2.80, 4, 'book'],
    [-68.4, -10.0, -2.75, 0, 'chat'],
    [-72.6,  -9.8,  2.40, 1, null],
    [-70.2,  -8.2,  3.10, 5, null],
    // Old Yard Mid-West Lawn (facing Johnston Gate promenade)
    [-82.0, -24.5,  0.25, 2, 'book'],
    [-79.8, -25.0, -0.35, 3, null],
    [-84.0, -25.8,  0.60, 0, 'laptop'],
    [-81.5, -27.0,  0.00, 4, null],
    // Tercentenary Theatre West Lawn (in front of Widener Library & Memorial Church!)
    [25.5,  -4.5,  1.25, 0, 'book'],
    [25.0,  -6.8,  1.75, 1, 'chat'],
    [23.2,  -5.6,  1.45, 2, null],
    [27.4,  -8.2,  2.15, 3, 'laptop'],
    // Tercentenary Theatre East Lawn (facing Widener steps)
    [54.2,  -5.0, -1.30, 4, 'book'],
    [54.8,  -7.2, -1.80, 5, null],
    [56.5,  -6.0, -1.50, 0, 'chat'],
    [52.8,  -8.6, -2.10, 1, null],
    // North Tercentenary Lawn near Memorial Church portico
    [25.5, -42.5,  0.90, 2, 'book'],
    [24.0, -44.5,  0.40, 3, null],
    [27.2, -44.2,  1.40, 0, null],
    [54.5, -41.5, -0.95, 1, 'laptop'],
    [56.2, -43.5, -0.50, 4, null],
    [53.0, -43.2, -1.40, 5, null],
    // Sever Hall Quad Lawn (visible from Sever Hall shot!)
    [65.5, -31.5,  1.40, 0, 'book'],
    [64.5, -33.6,  1.85, 1, 'chat'],
    [63.2, -32.2,  1.60, 2, null],
    [66.2, -35.2,  2.10, 3, null],
  ];

  for (let i = 0; i < fixedChairSpecs.length; i++) {
    const [cx, cz, ry, cIdx, act] = fixedChairSpecs[i];
    addFixedYardChair(cx, cz, ry, chairColors[cIdx % chairColors.length]);
    if (act) spawnSeatedPerson(cx, cz, ry, act, i);
  }

  // =========================================================================
  // 6B. JOHN HARVARD STATUE PHOTO SCENE & VISITORS WAITING IN LINE!
  //     Statue sits at (-47.28, -18.03) facing West (-X).
  // =========================================================================
  {
    const stX = HARVARD_YARD_LANDMARKS['John Harvard Statue'][0] - 5.2;
    const stZ = HARVARD_YARD_LANDMARKS['John Harvard Statue'][1];

    const phoneBodyMat = matLib.color('#1A1D26', { roughness: 0.35, metalness: 0.5 });
    const flashMat = matLib.create({
      color: '#FFFFFF', emissive: '#FFF6D8', dayEmissive: 0.4, nightEmissive: 2.2, roughness: 0.15,
    });

    // A) 2 Posing Visitors right in front of the John Harvard Statue!
    // Visitor 1: Reaching up to touch the shiny golden left shoe while smiling West for the photo!
    {
      const p1 = buildWalkerFigure(matLib, {
        top: '#D94B38', bottom: '#232C3F', topStyle: 'coat', scarf: '#F4EFE4',
        hairStyle: 'bob', fem: true, scale: 0.96, hasUmbrella: true, umbrellaColor: '#E8EEF5',
      }, rng);
      p1.group.position.set(stX - 1.75, 0.01, stZ + 0.72);
      p1.group.rotation.y = -Math.PI * 0.48; // facing West toward photographer!
      p1.armL.sh.rotation.set(-1.35, 0, -0.45); // reaching up toward golden left shoe!
      p1.armL.el.rotation.set(-0.25, 0, 0);
      p1.armR.sh.rotation.set(-0.35, 0, 0.32);
      p1.armR.el.rotation.set(-0.65, 0, 0);
      keepSet.add(p1.group);
      root.add(p1.group);
      solidCircles.push({ x: stX - 1.75, z: stZ + 0.72, r: 0.65 });
      campusActors.push({ kind: 'poser', fig: p1, phase0: 0.2 });
    }
    // Visitor 2: Friend posing cheerfully right beside Visitor 1!
    {
      const p2 = buildWalkerFigure(matLib, {
        top: '#244A7C', bottom: '#2B303D', topStyle: 'jacket', shirt: '#F5F4EE',
        backpack: '#1E222B', scale: 1.02, hasUmbrella: true, umbrellaColor: '#233554',
      }, rng);
      p2.group.position.set(stX - 1.85, 0.01, stZ - 0.85);
      p2.group.rotation.y = -Math.PI * 0.54;
      p2.armR.sh.rotation.set(-2.35, 0, 0.38); // cheerful wave!
      p2.armR.el.rotation.set(-0.40, 0, 0);
      keepSet.add(p2.group);
      root.add(p2.group);
      solidCircles.push({ x: stX - 1.85, z: stZ - 0.85, r: 0.65 });
      campusActors.push({ kind: 'poser', fig: p2, phase0: 1.7 });
    }

    // B) 3 Photographers taking photos of the statue & posers!
    const photoSpecs = [
      // Standing photographer dead-ahead with smartphone raised
      { x: stX - 6.0, z: stZ + 0.15, ry: Math.PI * 0.50, crouch: false, dslr: false,
        look: { top: '#E6A82E', bottom: '#1F2533', topStyle: 'hoodie', backpack: '#2A2F3D', scale: 0.98, hasUmbrella: true } },
      // Crouching low-angle photographer with DSLR camera
      { x: stX - 6.8, z: stZ - 1.55, ry: Math.PI * 0.42, crouch: true, dslr: true,
        look: { top: '#2B6E68', bottom: '#232630', topStyle: 'jacket', hat: '#1E2028', hatStyle: 'cap', scale: 1.00, hasUmbrella: false } },
      // Side candid photographer snapping from slightly south
      { x: stX - 5.1, z: stZ + 2.55, ry: Math.PI * 0.68, crouch: false, dslr: false,
        look: { top: '#EFECE3', bottom: '#2D3A4F', topStyle: 'coat', hairStyle: 'ponytail', fem: true, scale: 0.94, hasUmbrella: true } },
    ];

    for (let i = 0; i < photoSpecs.length; i++) {
      const ps = photoSpecs[i];
      const fig = buildWalkerFigure(matLib, ps.look, rng);
      fig.group.position.set(ps.x, ps.crouch ? -0.28 : 0.01, ps.z);
      fig.group.rotation.y = ps.ry;
      if (ps.crouch) {
        fig.legL.hip.rotation.x = -0.95;
        fig.legL.knee.rotation.x = 1.65;
        fig.legR.hip.rotation.x = -0.55;
        fig.legR.knee.rotation.x = 1.25;
        fig.upper.rotation.x = 0.22;
      } else {
        fig.upper.rotation.x = -0.04;
      }
      // Raise both arms cradling phone / DSLR camera right in front of eyes aimed at the statue!
      fig.armL.sh.rotation.set(-1.12, 0, -0.34);
      fig.armL.el.rotation.set(-1.22, 0, -0.18);
      fig.armR.sh.rotation.set(-1.12, 0, 0.34);
      fig.armR.el.rotation.set(-1.22, 0, 0.18);
      // Camera / smartphone prop in hands
      const camProp = new THREE.Group();
      camProp.userData.noMerge = true;
      camProp.position.set(0, 0.56, 0.34);
      if (ps.dslr) {
        addBox(camProp, 0.18, 0.12, 0.11, phoneBodyMat, 0, 0, 0, 0, 0, 0, { noMerge: true });
        addCyl(camProp, 0.048, 0.052, 0.13, 10, phoneBodyMat, 0, 0, 0.09, Math.PI / 2, 0, 0, { noMerge: true });
        addBox(camProp, 0.05, 0.03, 0.02, flashMat, 0.04, 0.07, 0.05, 0, 0, 0, { noMerge: true });
      } else {
        addBox(camProp, 0.09, 0.16, 0.018, phoneBodyMat, 0, 0, 0, -0.15, 0, 0, { noMerge: true });
        addBox(camProp, 0.075, 0.135, 0.01, screenGlow, 0, 0, -0.012, -0.15, 0, 0, { noMerge: true });
      }
      fig.upper.add(camProp);
      keepSet.add(fig.group);
      root.add(fig.group);
      solidCircles.push({ x: ps.x, z: ps.z, r: 0.68 });
      campusActors.push({ kind: 'photographer', fig, phase0: i * 1.9 });
    }

    // C) 6 Visitors Waiting Naturally in a Gentle Curve for Statue Photos (leaves central & north paths wide open!)
    const queuePts = [
      [stX - 7.8,  stZ + 2.8],
      [stX - 8.9,  stZ + 3.8],
      [stX - 10.1, stZ + 4.7],
      [stX - 11.4, stZ + 5.4],
      [stX - 12.8, stZ + 5.9],
      [stX - 14.3, stZ + 6.2],
    ];
    for (let i = 0; i < queuePts.length; i++) {
      const [qx, qz] = queuePts[i];
      const nextPt = i === 0 ? [stX - 6.0, stZ + 0.15] : queuePts[i - 1];
      const ry = Math.atan2(nextPt[0] - qx, nextPt[1] - qz);
      const qSpec = randomArchetype(rng);
      const fig = buildWalkerFigure(matLib, qSpec, rng);
      fig.group.position.set(qx, 0.01, qz);
      fig.group.rotation.y = ry;
      // Some visitors in line check their phone while waiting!
      const checkingPhone = (i % 3 === 1);
      if (checkingPhone) {
        fig.armR.sh.rotation.set(-0.62, 0, 0.14);
        fig.armR.el.rotation.set(-1.10, 0, 0);
        fig.headGroup.rotation.x = 0.34;
        addBox(fig.upper, 0.075, 0.13, 0.014, phoneBodyMat, 0.12, 0.28, 0.28, -0.55, 0, 0, { noMerge: true });
      }
      keepSet.add(fig.group);
      root.add(fig.group);
      solidCircles.push({ x: qx, z: qz, r: 0.62 });
      campusActors.push({ kind: 'queue', fig, baseRy: ry, checkingPhone, phase0: i * 0.95 });
    }
  }

  // =========================================================================
  // 6C. STUDENTS LYING DOWN ON SUNNY HARVARD YARD LAWNS READING BOOKS!
  //     (Prone on elbows & reclining on colorful picnic blankets, solid obstacles!)
  // =========================================================================
  {
    const blanketColors = ['#A51C30', '#234C7C', '#D4922B', '#2E6A4E', '#6E3B63'];
    const mugMat = matLib.color('#F5F2EB', { roughness: 0.45 });

    // Verified open green lawn spots (all dist_bldg > 12m and clear of brick paths!)
    // [x, z, rotY, pose ('prone' | 'recline'), hasBlanket, colorIdx]
    const lawnReaders = [
      // Old Yard North & South Lawns (visible from statue & Johnston Gate shots!)
      [-64.5, -31.8,  0.55, 'prone',   true,  0],
      [-66.4, -33.0,  2.35, 'recline', true,  1],
      [-80.5, -10.5, -0.40, 'prone',   true,  2],
      [-57.8,  -7.2,  1.20, 'recline', true,  3],
      // Tercentenary Theatre Lawns (visible from Widener & Memorial Church shots!)
      [28.5,    6.5,  0.85, 'prone',   true,  1],
      [30.8,    5.6, -1.95, 'recline', true,  0],
      [50.8,    7.8, -0.90, 'prone',   true,  2],
      [26.2,  -24.5,  1.15, 'recline', true,  4],
      [53.6,  -25.8, -1.35, 'prone',   true,  3],
      // Sever Hall Quad Lawn
      [66.0,  -44.5,  0.40, 'recline', true,  2],
    ];

    for (let i = 0; i < lawnReaders.length; i++) {
      const [lx, lz, ry, pose, hasBlanket, cIdx] = lawnReaders[i];
      const spot = new THREE.Group();
      spot.position.set(lx, 0, lz);
      spot.rotation.y = ry;
      root.add(spot);

      if (hasBlanket) {
        const bMat = matLib.color(blanketColors[cIdx % blanketColors.length], { roughness: 0.90 });
        const trimB = matLib.color('#EFE8D8', { roughness: 0.90 });
        addBox(spot, 1.55, 0.028, 2.25, bMat, 0, 0.015, 0);
        addBox(spot, 1.56, 0.032, 0.16, trimB, 0, 0.016, -0.82);
        addBox(spot, 1.56, 0.032, 0.16, trimB, 0, 0.016, 0.82);
      }

      // Small backpack & coffee cup beside the reader on the blanket
      addBox(spot, 0.30, 0.18, 0.38, matLib.color('#273142', { roughness: 0.85 }), 0.52, 0.11, 0.55, 0, 0.35, 0);
      addCyl(spot, 0.042, 0.034, 0.12, 8, mugMat, -0.46, 0.08, 0.62);

      const rSpec = randomArchetype(rng, i % 2 === 0 ? 'hoodie' : 'student');
      rSpec.backpack = null;
      rSpec.briefcase = false;
      rSpec.tote = null;
      rSpec.skirt = null; // trousers read cleaner when lying down!
      rSpec.hasUmbrella = false;
      const fig = buildWalkerFigure(matLib, rSpec, rng);

      if (pose === 'prone') {
        // Lying on stomach propped up on elbows reading an open book right on the blanket!
        fig.group.position.set(0, 0.15, -0.55);
        fig.group.rotation.x = Math.PI * 0.5;
        fig.upper.rotation.x = -0.58; // chest lifted up off grass!
        fig.headGroup.rotation.x = -0.24; // looking forward/down at book!
        fig.armL.sh.rotation.set(-0.78, 0, -0.18);
        fig.armL.el.rotation.set(-1.25, 0, 0);
        fig.armR.sh.rotation.set(-0.78, 0, 0.18);
        fig.armR.el.rotation.set(-1.25, 0, 0);
        // Playfully lifted bent calves!
        fig.legL.knee.rotation.x = 0.85;
        fig.legR.knee.rotation.x = 1.28;
        // Open book resting directly on the blanket in front of their eyes!
        const bk = makeOpenBook(bookCovers[i % bookCovers.length]);
        bk.position.set(0, 0.06, 0.88);
        bk.rotation.y = Math.PI;
        spot.add(bk);
      } else {
        // Lying back snugly on picnic blanket (with folded sweater pillow under head) holding an open book!
        addBox(spot, 0.38, 0.12, 0.28, matLib.color('#D8CFC0', { roughness: 0.9 }), 0, 0.08, -0.82);
        fig.group.position.set(0, 0.08, 0.62);
        fig.group.rotation.x = -Math.PI * 0.48;
        fig.upper.rotation.x = 0.22;
        fig.headGroup.rotation.x = 0.46;
        fig.legL.hip.rotation.x = -0.88;
        fig.legL.knee.rotation.x = 1.62;
        fig.legR.hip.rotation.x = -0.78;
        fig.legR.knee.rotation.x = 1.54;
        fig.armL.sh.rotation.set(-1.02, 0, -0.18);
        fig.armL.el.rotation.set(-0.74, 0, 0);
        fig.armR.sh.rotation.set(-1.02, 0, 0.18);
        fig.armR.el.rotation.set(-0.74, 0, 0);
        const bk = makeOpenBook(bookCovers[(i + 2) % bookCovers.length]);
        bk.position.set(0, 0.38, 0.38);
        bk.rotation.x = 0.62;
        fig.upper.add(bk);
      }
      keepSet.add(fig.group);
      spot.add(fig.group);
      // Register solid obstacle circle so walkers NEVER step on a blanket or book-reader!
      solidCircles.push({ x: lx, z: lz, r: 1.55 });
      campusActors.push({ kind: pose, fig, phase0: i * 1.3 });
    }
  }

  // =========================================================================
  // 6D. SOLID BUILDING OBSTACLES & REAL VERIFIED HARVARD YARD WALKWAY NETWORK!
  // =========================================================================
  const solidPolys = HARVARD_YARD_BUILDINGS.map((b) => ({
    minx: b.minx, maxx: b.maxx, minz: b.minz, maxz: b.maxz, pts: b.pts,
  }));
  // Add exterior grand staircase boxes (Widener North Steps, MemChurch South Steps, Univ Hall West Steps)
  const addSolidBoxPoly = (minx, maxx, minz, maxz) => {
    solidPolys.push({
      minx, maxx, minz, maxz,
      pts: [[minx, minz], [maxx, minz], [maxx, maxz], [minx, maxz]],
    });
  };
  addSolidBoxPoly(22.0, 57.6, 26.2, 36.6);   // Widener Library 12-step staircase & portico
  addSolidBoxPoly(27.5, 52.1, -76.5, -69.5); // Memorial Church portico steps
  addSolidBoxPoly(-44.0, -40.8, -30.5, -7.8);// University Hall west granite stairs
  addSolidBoxPoly(83.2, 86.2, -46.5, -31.8); // Sever Hall turrets & entrance arch

  const obstacles = { polys: solidPolys, circles: solidCircles };

  // Pre-filter verified collision-free real OSM brick walkways inside Harvard Yard for walking crowd!
  function distToPolyList(px, pz) {
    let best = 999;
    for (let bi = 0; bi < solidPolys.length; bi++) {
      const b = solidPolys[bi];
      if (px < b.minx - 3 || px > b.maxx + 3 || pz < b.minz - 3 || pz > b.maxz + 3) continue;
      // quick point-in-poly check
      let inside = false;
      const pts = b.pts;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1];
        if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) inside = !inside;
      }
      if (inside) return -1;
      for (let i = 0; i < pts.length; i++) {
        const ax = pts[i][0], az = pts[i][1], bx = pts[(i + 1) % pts.length][0], bz = pts[(i + 1) % pts.length][1];
        const abx = bx - ax, abz = bz - az;
        const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz + 1e-9)));
        const d = Math.hypot(px - (ax + t * abx), pz - (az + t * abz));
        if (d < best) best = d;
      }
    }
    return best;
  }

  function compileWalkPolyline(pts) {
    const cumLen = [0];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      cumLen.push(total);
    }
    return { pts, cumLen, totalLen: total };
  }

  const walkPolylines = [
    // Old Yard foreground, midground & University Hall brick walkways right around John Harvard Statue!
    compileWalkPolyline([[-98.0, -18.0], [-74.0, -18.0], [-58.5, -18.0]]),       // Main Johnston Gate -> Statue promenade
    compileWalkPolyline([[-86.0, -32.0], [-66.0, -24.5], [-55.4, -23.6]]),       // Old Yard North-East diagonal past chairs & North T-Rex!
    compileWalkPolyline([[-86.0,  -4.0], [-66.0, -11.5], [-52.0,  -6.0]]),       // Old Yard South-East diagonal past lawn readers!
    compileWalkPolyline([[-68.0, -38.0], [-68.0, -18.0], [-68.0,   4.0]]),       // Foreground North-South Old Yard cross-walkway!
    compileWalkPolyline([[-57.5, -42.0], [-56.0, -25.0], [-56.0,  -9.0], [-57.5, 8.0]]), // Midground cross-walk in front of Statue!
    compileWalkPolyline([[-47.0, -44.0], [-48.0, -27.5]]),                       // University Hall North walk!
    compileWalkPolyline([[-47.0,  10.0], [-48.0,  -8.5]]),                       // University Hall South walk!
  ];
  for (const p of HARVARD_YARD_PATHS) {
    if (p.road || p.pts.length < 2) continue;
    const compiled = compileWalkPolyline(p.pts);
    if (compiled.totalLen < 20.0) continue;
    let ok = true;
    for (let i = 0; i < p.pts.length - 1 && ok; i++) {
      const [ax, az] = p.pts[i];
      const [bx, bz] = p.pts[i + 1];
      for (const s of [0, 0.33, 0.67, 1]) {
        const x = ax + (bx - ax) * s;
        const z = az + (bz - az) * s;
        if (x < -145 || x > 92 || z < -105 || z > 78) { ok = false; break; }
        if (distToPolyList(x, z) < 1.6) { ok = false; break; }
      }
    }
    if (ok) walkPolylines.push(compiled);
  }

  // =========================================================================
  // 7. RAIN & LIGHTING RIG (COVERS ENTIRE 350m YARD!)
  // =========================================================================
  const RAIN_COUNT = 2200;
  const rainMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.014, 1.15),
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
    dx: (rng() - 0.5) * 70,
    y0: rng() * 26,
    dz: (rng() - 0.5) * 90,
    rotY: rng() * Math.PI,
    speedMul: 1 + Math.floor(rng() * 2),
  }));
  const _dummy = new THREE.Object3D();

  const ambLight = new THREE.AmbientLight('#FFFFFF', 2.08);
  scene.add(ambLight);

  const sunLight = new THREE.DirectionalLight('#FFF3DC', 1.12);
  sunLight.position.set(-85, 110, 80);
  sunLight.target.position.set(0, 0, -10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -185;
  sunLight.shadow.camera.right = 185;
  sunLight.shadow.camera.top = 185;
  sunLight.shadow.camera.bottom = -185;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.bias = -0.0007;
  sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#D4E8FF', '#6C755E', 0);
  scene.add(hemiLight);

  const nightPoints = [
    new THREE.PointLight('#FFCF86', 0, 34, 1.5), // John Harvard Statue warm uplight!
    new THREE.PointLight('#FFE2B0', 0, 44, 1.4), // Widener Library grand portico
    new THREE.PointLight('#FFE2B0', 0, 44, 1.4), // Memorial Church portico
    new THREE.PointLight('#FFCF86', 0, 38, 1.4), // Sever Hall / Tercentenary
  ];
  nightPoints[0].position.set(-50, 6.5, -18);
  nightPoints[1].position.set(40, 12.0, 26);
  nightPoints[2].position.set(40, 12.0, -64);
  nightPoints[3].position.set(76, 9.0, -39);
  nightPoints.forEach((p) => scene.add(p));

  mergeStaticMeshes(root, matLib, keepSet);

  function setLighting(style, timeOfDay) {
    const isNight = timeOfDay === 'night';
    const isInk = style === 'ink';
    if (isNight) {
      ambLight.color.set('#55659E');
      ambLight.intensity = isInk ? 0.92 : 0.56;
      sunLight.color.set('#96B0EC');
      sunLight.intensity = isInk ? 0.65 : 0.85;
      hemiLight.color.set('#3A4D80');
      hemiLight.groundColor.set('#222633');
      hemiLight.intensity = isInk ? 0.0 : 0.45;
      nightPoints.forEach((p) => { p.intensity = isInk ? 26 : 38; });
    } else {
      ambLight.color.set('#FFFFFF');
      ambLight.intensity = isInk ? 2.12 : 0.72;
      sunLight.color.set('#FFF4E0');
      sunLight.intensity = isInk ? 1.0 : 2.35;
      hemiLight.color.set('#CFE6FF');
      hemiLight.groundColor.set('#7A8268');
      hemiLight.intensity = isInk ? 0.0 : 0.65;
      nightPoints.forEach((p) => { p.intensity = 0; });
    }
    rainMesh.visible = isNight;
  }

  function update(tNorm, lay = 0, cs = 1.35, opts = {}) {
    const u = ((tNorm % 1) + 1) % 1;
    const isNight = !!opts.isNight;
    const rf = opts.regionFrame || { ox: -64, oz: -18, headingDeg: -90 };

    // Subtle living 4D idle animations for photographers, statue posers, queue visitors, seated & lawn readers!
    const tau = u * Math.PI * 2;
    for (let i = 0; i < campusActors.length; i++) {
      const a = campusActors[i];
      const ph = tau * 2 + a.phase0;
      const fig = a.fig;
      if (fig.umbrellaGroup) {
        const openUmb = isNight && (a.kind === 'queue' || a.kind === 'poser');
        fig.umbrellaGroup.visible = openUmb;
        if (openUmb) {
          fig.armR.sh.rotation.x = -0.62;
          fig.armR.el.rotation.x = -0.58;
        }
      }
      if (a.kind === 'photographer') {
        // Subtle framing & breathing sway while taking statue photos
        fig.upper.rotation.z = Math.sin(ph) * 0.04;
        fig.headGroup.rotation.y = Math.sin(ph * 0.5) * 0.08;
      } else if (a.kind === 'poser') {
        fig.upper.rotation.z = Math.sin(ph) * 0.05;
        fig.headGroup.rotation.z = Math.cos(ph) * 0.04;
      } else if (a.kind === 'queue') {
        // Natural subtle waiting weight-shift & glance toward statue
        fig.upper.rotation.z = Math.sin(ph * 0.5) * 0.03;
        fig.headGroup.rotation.y = Math.sin(ph * 0.5) * (a.checkingPhone ? 0.08 : 0.24);
      } else if (a.kind === 'seated') {
        fig.headGroup.rotation.y = Math.sin(ph * 0.5) * (a.activity === 'chat' ? 0.26 : 0.08);
        fig.upper.rotation.z = Math.sin(ph * 0.5) * 0.025;
      } else if (a.kind === 'prone') {
        // Playful ankle sway while lying on stomach reading a book!
        fig.legL.knee.rotation.x = 0.85 + Math.sin(ph) * 0.22;
        fig.legR.knee.rotation.x = 1.28 - Math.sin(ph) * 0.22;
        fig.headGroup.rotation.y = Math.sin(ph * 0.5) * 0.10;
      } else if (a.kind === 'recline') {
        fig.headGroup.rotation.y = Math.sin(ph * 0.5) * 0.08;
      }
    }

    if (isNight) {
      rainMesh.visible = true;
      const boxH = 26;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const rs = rainSeeds[i];
        const y = ((rs.y0 - u * boxH * 6 * rs.speedMul) % boxH + boxH) % boxH;
        _dummy.position.set(rf.ox + rs.dx, y, rf.oz + rs.dz);
        _dummy.rotation.set(0, rs.rotY, 0.06);
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    } else {
      rainMesh.visible = false;
    }
  }

  setLighting('ink', 'day');
  update(0, 0, 1.35, { isNight: false });

  function updateForCamera(cam, isNight = false) {
    trexPair.updateForCamera(cam, isNight);
  }

  return {
    root,
    NOINK,
    GLOW,
    FLAT,
    ready: trexPair.ready,
    trexPair,
    obstacles,
    walkPolylines,
    lights: { ambLight, sunLight, hemiLight, nightPoints },
    setLighting,
    update,
    updateForCamera,
  };
}
