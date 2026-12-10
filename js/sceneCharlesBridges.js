import * as THREE from '../vendor/three.module.min.js';
import { createRNG, makeCanvasTexture, mergeStaticMeshes } from './materials.js';
import {
  BRIDGES_BUILDINGS,
  BRIDGES_ROADS,
  CHARLES_RIVER_CENTERLINE,
  CHARLES_RIVER_POLY,
  WELD_DOCK_POLY,
} from './charlesBridgesData.js';

/**
 * Environment: Harvard Charles River Bridges District
 * Built from real OpenStreetMap building footprints, roads, riverbanks & bridge geometry:
 *  - John W. Weeks Memorial Footbridge (McKim, Mead & White 1927 — 3-arch brick & limestone pedestrian bridge)
 *  - Anderson Memorial Bridge (Wheelwright, Haven & Hoyt 1915 — 3-arch JFK St bridge with corner stone pylons)
 *  - Exact Charles River channel with 2 animated 4D Harvard Crimson 8-oared crew shells gliding under BOTH bridges
 *  - Weld Boathouse (cream stucco, red hipped roof & exact OSM wooden rowing dock)
 *  - Eliot House (cobalt-blue Georgian bell tower dome), Winthrop House (Standish & Gore cupolas),
 *    Leverett House / McKinlock / F & G Towers, Harvard Business School & Harvard Kennedy School
 *  - Animated 4D Harvard Crimson Shuttle crossing Anderson Memorial Bridge
 */
export function buildCharlesBridgesScene(scene, matLib, seed = 192705) {
  const rng = createRNG(seed);
  const NOINK = [];
  const GLOW = [];
  const keepSet = new Set();

  const root = new THREE.Group();
  root.name = 'HarvardCharlesBridges';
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

  // Point-in-polygon helper for keeping trees/props cleanly out of the Charles River & buildings
  function pointInPoly(px, pz, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1];
      const xj = poly[j][0], zj = poly[j][1];
      const hit = ((zi > pz) !== (zj > pz))
        && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  // =========================================================================
  // 1. REAL-WORLD GROUND MAP + EXACT CHARLES RIVER CHANNEL (960m x 760m)
  // =========================================================================
  const MAP_W = 980;
  const MAP_H = 780;
  const MAP_CX = 0;
  const MAP_CZ = 25;

  const groundTex = makeCanvasTexture(2048, 2048, (g, w, h) => {
    const wx = (x) => ((x - (MAP_CX - MAP_W / 2)) / MAP_W) * w;
    const wz = (z) => ((z - (MAP_CZ - MAP_H / 2)) / MAP_H) * h;
    const scX = (m) => (m / MAP_W) * w;

    // Lush New England riverfront parkland
    g.fillStyle = '#567F45';
    g.fillRect(0, 0, w, h);

    // Subtle parkland lawn stripes
    g.fillStyle = '#4F7740';
    for (let x = -480; x <= 480; x += 12) {
      g.fillRect(wx(x), 0, scX(5.5), h);
    }

    // Real OSM streets (Memorial Drive, Soldiers Field Rd, JFK St, Mt Auburn St)
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const r of BRIDGES_ROADS) {
      if (!r.road || r.pts.length < 2) continue;
      g.strokeStyle = '#C8C3B8';
      g.lineWidth = Math.max(2, scX(r.w + 1.4));
      g.beginPath();
      r.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }
    for (const r of BRIDGES_ROADS) {
      if (!r.road || r.pts.length < 2) continue;
      g.strokeStyle = '#4B505C';
      g.lineWidth = Math.max(1.5, scX(r.w));
      g.beginPath();
      r.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }

    // Real OSM brick walkways & Charles River bike/pedestrian promenades
    for (const r of BRIDGES_ROADS) {
      if (r.road || r.pts.length < 2) continue;
      g.strokeStyle = '#C8C2B7';
      g.lineWidth = Math.max(1.4, scX(r.w + 0.6));
      g.beginPath();
      r.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }
    for (const r of BRIDGES_ROADS) {
      if (r.road || r.pts.length < 2) continue;
      g.strokeStyle = '#A65B48';
      g.lineWidth = Math.max(1.0, scX(r.w));
      g.beginPath();
      r.pts.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
      g.stroke();
    }

    // Granite riverbank seawall rim + Charles River basin cutout
    g.beginPath();
    CHARLES_RIVER_POLY.forEach((pt, idx) => (idx === 0 ? g.moveTo(wx(pt[0]), wz(pt[1])) : g.lineTo(wx(pt[0]), wz(pt[1]))));
    g.closePath();
    g.lineWidth = scX(4.4);
    g.strokeStyle = '#C6C0B4';
    g.stroke();
    g.fillStyle = '#245873';
    g.fill();
  });

  const groundMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#677389',
    map: groundTex,
    roughness: 0.86,
    nightRoughness: 0.30,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(MAP_CX, 0, MAP_CZ);
  ground.receiveShadow = true;
  matLib.bind(ground, groundMat);
  keepSet.add(ground);
  root.add(ground);

  // Shimmering Charles River water surface mesh from exact OSM shoreline polygon!
  const waterTex = makeCanvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#2A6A8C';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(135, 205, 232, 0.16)';
    for (let i = 0; i < 90; i++) {
      const rx = (i * 73) % w;
      const ry = (i * 41) % h;
      g.fillRect(rx, ry, 42 + (i % 5) * 14, 3);
    }
    g.fillStyle = 'rgba(16, 48, 72, 0.18)';
    for (let i = 0; i < 70; i++) {
      const rx = (i * 97 + 20) % w;
      const ry = (i * 53 + 11) % h;
      g.fillRect(rx, ry, 36 + (i % 4) * 12, 3);
    }
  }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, repeat: [18, 18] });

  const waterShape = new THREE.Shape();
  CHARLES_RIVER_POLY.forEach(([x, z], i) => (i === 0 ? waterShape.moveTo(x, -z) : waterShape.lineTo(x, -z)));
  waterShape.closePath();
  const waterGeo = new THREE.ShapeGeometry(waterShape);
  waterGeo.rotateX(-Math.PI / 2);
  // Normalize UVs cleanly in meters for crisp water ripples
  const wPos = waterGeo.attributes.position;
  const wUvs = new Float32Array(wPos.count * 2);
  for (let i = 0; i < wPos.count; i++) {
    wUvs[i * 2] = wPos.getX(i) / 36;
    wUvs[i * 2 + 1] = wPos.getZ(i) / 36;
  }
  waterGeo.setAttribute('uv', new THREE.BufferAttribute(wUvs, 2));

  const waterMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#2B4469',
    map: waterTex,
    roughness: 0.16,
    metalness: 0.24,
    nightRoughness: 0.12,
  });
  const waterMesh = new THREE.Mesh(waterGeo);
  waterMesh.position.y = 0.04;
  waterMesh.receiveShadow = true;
  matLib.bind(waterMesh, waterMat);
  NOINK.push(waterMesh);
  keepSet.add(waterMesh);
  root.add(waterMesh);

  // =========================================================================
  // 2. ARCHITECTURAL MATERIALS & ALL 54 REAL OSM RIVERFRONT BUILDINGS
  // =========================================================================
  const harvardBrick = matLib.color('#9E4133', { nightColor: '#663430', roughness: 0.84 });
  const warmBrick = matLib.color('#A94B3B', { nightColor: '#6C3A34', roughness: 0.84 });
  const limestone = matLib.color('#EAE4D6', { nightColor: '#8F96A8', roughness: 0.72 });
  const granite = matLib.color('#B8B5AC', { nightColor: '#6E7382', roughness: 0.82 });
  const concreteArch = matLib.color('#DDD8CC', { nightColor: '#8890A2', roughness: 0.76 });
  const whiteWood = matLib.color('#F5F2E9', { nightColor: '#9DA4B5', roughness: 0.65 });
  const slateRoof = matLib.color('#383E4A', { nightColor: '#242936', roughness: 0.74 });
  const terracottaRoof = matLib.color('#9B3E2E', { nightColor: '#5C2C27', roughness: 0.78 });
  const ironBlack = matLib.color('#1D212A', { roughness: 0.42, metalness: 0.58 });
  const copperGreen = matLib.color('#4E8E78', { nightColor: '#315A52', roughness: 0.48, metalness: 0.36 });
  const eliotBlue = matLib.color('#2155A4', { nightColor: '#1A3E78', roughness: 0.42, metalness: 0.18 });
  const goldAccent = matLib.color('#E8BA46', { nightColor: '#C99A34', roughness: 0.34, metalness: 0.62 });
  const crimsonMat = matLib.color('#A51C30', { nightColor: '#851828', roughness: 0.52 });
  const dockWoodMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#7A8396',
    map: makeCanvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#B89B74';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        g.fillStyle = (y / 16) % 2 === 0 ? 'rgba(90,66,40,0.12)' : 'rgba(255,244,225,0.08)';
        g.fillRect(0, y, w, 14);
        g.fillStyle = 'rgba(48,34,20,0.34)';
        g.fillRect(0, y + 14, w, 2);
      }
    }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }),
    roughness: 0.84,
  });

  const lampGlassMat = matLib.create({
    color: '#FFF6DE',
    nightColor: '#FFF0C2',
    emissive: '#FFD68A',
    dayEmissive: 0.12,
    nightEmissive: 2.8,
    roughness: 0.2,
  });

  const wallMatCache = new Map();
  function getWallMat(wallHex, trimHex, role) {
    const key = `${wallHex}_${trimHex}_${role}`;
    if (wallMatCache.has(key)) return wallMatCache.get(key);

    const isTower = role === 'tower';
    const isBoathouse = role === 'boathouse';
    const baseHex = isBoathouse ? '#EFE5C6' : wallHex;
    const tHex = isBoathouse ? '#7A2724' : trimHex;

    const paint = (g, w, h, em) => {
      g.fillStyle = em ? '#000000' : baseHex;
      g.fillRect(0, 0, w, h);

      if (!em) {
        g.fillStyle = tHex;
        g.fillRect(0, 0, w, isTower ? 18 : 12);
        g.fillStyle = isBoathouse ? 'rgba(110,85,60,0.08)' : 'rgba(22,12,10,0.11)';
        for (let y = 26; y < h; y += 22) g.fillRect(0, y, w, 2);
      }

      const cols = isTower ? 3 : 2;
      const cell = w / cols;
      for (let col = 0; col < cols; col++) {
        const lit = (col + baseHex.charCodeAt(2) + (isTower ? 1 : 0)) % 2 === 0;
        const bx = col * cell;
        const wx = bx + cell * 0.22;
        const ww = cell * 0.56;
        const wy = isTower ? 46 : 54;
        const wh = isTower ? 166 : 158;

        if (em) {
          if (lit) {
            g.fillStyle = col % 2 === 0 ? '#FFE2A4' : '#FFD38A';
            g.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
            g.fillStyle = '#1A1614';
            g.fillRect(wx + ww * 0.48, wy + 5, 4, wh - 10);
            g.fillRect(wx + 5, wy + wh * 0.48, ww - 10, 4);
          }
        } else {
          g.fillStyle = tHex;
          g.fillRect(wx - 8, wy - 12, ww + 16, 12);
          g.fillRect(wx - 6, wy + wh + 2, ww + 12, 9);
          g.fillStyle = isTower ? '#3A414E' : '#F3F0E6';
          g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
          g.fillStyle = '#253348';
          g.fillRect(wx, wy, ww, wh);
          g.fillStyle = isTower ? '#7D8798' : '#EFECE3';
          g.fillRect(wx + ww * 0.48, wy, 4, wh);
          g.fillRect(wx, wy + wh * 0.35, ww, 3);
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
      color: '#FFFFFF',
      nightColor: '#969EB4',
      map,
      emissive: '#FFFFFF',
      emissiveMap: emMap,
      dayEmissive: 0.0,
      nightEmissive: 1.45,
      roughness: 0.80,
    });
    wallMatCache.set(key, mat);
    return mat;
  }

  function buildPolygonBuilding(b) {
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
      const uTiles = Math.max(0.5, Math.round((edgeLen / 5.6) * 2) / 2);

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
    matLib.bind(wallMesh, getWallMat(b.wall, b.trim, b.role));
    root.add(wallMesh);

    // Cornice cap extruded cleanly from real footprint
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
    matLib.bind(capMesh, matLib.color(b.role === 'boathouse' ? '#7A2724' : b.trim, { nightColor: '#666E80', roughness: 0.78 }));
    root.add(capMesh);

    const bw = b.maxx - b.minx;
    const bd = b.maxz - b.minz;
    const midX = (b.minx + b.maxx) * 0.5;
    const midZ = (b.minz + b.maxz) * 0.5;

    // Pitched hipped roofs, terracotta roof for Weld Boathouse, Winthrop cupolas & Eliot House blue bell tower!
    if (b.roof === 'gable' && b.role === 'boathouse') {
      // Weld Boathouse iconic red hipped roof (aligned slightly with riverfront ~9 deg)
      const roofH = 4.6;
      const rGeo = new THREE.CylinderGeometry(7.2, 16.5, roofH, 4);
      rGeo.rotateY(Math.PI / 4);
      const rMesh = new THREE.Mesh(rGeo);
      rMesh.scale.set(2.05, 1, 1.08);
      rMesh.rotation.y = -0.15;
      rMesh.position.set(midX, h + capH + roofH * 0.5, midZ);
      rMesh.castShadow = true;
      matLib.bind(rMesh, terracottaRoof);
      root.add(rMesh);

      // Iconic boathouse central cupola / clock lantern
      addBox(root, 4.6, 2.2, 4.6, whiteWood, midX, h + capH + roofH + 0.6, midZ, 0, -0.15, 0);
      const cCap = new THREE.Mesh(new THREE.ConeGeometry(3.4, 2.6, 4));
      cCap.position.set(midX, h + capH + roofH + 3.0, midZ);
      cCap.rotation.y = Math.PI / 4 - 0.15;
      matLib.bind(cCap, terracottaRoof);
      root.add(cCap);
    } else if (b.roof === 'hip' || b.roof === 'cupola') {
      const minDim = Math.max(4, Math.min(bw, bd));
      const roofH = Math.min(4.2, minDim * 0.13 + 1.4);
      const rGeo = new THREE.CylinderGeometry(minDim * 0.24, minDim * 0.54, roofH, 4);
      rGeo.rotateY(Math.PI / 4);
      const rMesh = new THREE.Mesh(rGeo);
      rMesh.scale.set((bw / minDim) * 0.72, 1, (bd / minDim) * 0.72);
      rMesh.position.set(midX, h + capH + roofH * 0.5, midZ);
      rMesh.castShadow = true;
      matLib.bind(rMesh, slateRoof);
      root.add(rMesh);

      if (b.roof === 'cupola') {
        // Winthrop House (Standish Hall & Gore Hall) white Georgian cupola & copper dome
        const cx = b.cx;
        const cz = b.cz - 10;
        addBox(root, 5.2, 4.2, 5.2, whiteWood, cx, h + capH + 2.1, cz);
        addCyl(root, 2.1, 2.3, 4.5, 8, whiteWood, cx, h + capH + 6.4, cz);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(2.25, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
        dome.position.set(cx, h + capH + 8.6, cz);
        matLib.bind(dome, copperGreen);
        root.add(dome);
        addCyl(root, 0.08, 0.12, 3.2, 6, goldAccent, cx, h + capH + 12.2, cz);
      }
    } else if (b.roof === 'eliot_tower') {
      // Iconic ELIOT HOUSE Georgian Bell Tower with unmistakable cobalt-blue dome overlooking Anderson Bridge!
      const tx = -80.5;
      const tz = -63.0;
      const baseTop = h + capH;
      addBox(root, 9.2, 6.2, 9.2, harvardBrick, tx, baseTop + 3.1, tz);
      addBox(root, 9.8, 0.7, 9.8, limestone, tx, baseTop + 6.3, tz);
      addBox(root, 6.6, 5.6, 6.6, whiteWood, tx, baseTop + 9.4, tz);
      addCyl(root, 3.1, 3.3, 5.2, 8, whiteWood, tx, baseTop + 14.8, tz);
      // Signature Eliot House Cobalt-Blue Bell Dome!
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54));
      dome.position.set(tx, baseTop + 17.3, tz);
      dome.scale.set(1, 1.25, 1);
      dome.castShadow = true;
      matLib.bind(dome, eliotBlue);
      root.add(dome);
      // Golden cupola finial & spire
      addCyl(root, 0.45, 0.62, 1.6, 8, goldAccent, tx, baseTop + 21.8, tz);
      addCyl(root, 0.08, 0.14, 3.8, 6, goldAccent, tx, baseTop + 24.4, tz);
    }
  }

  for (const b of BRIDGES_BUILDINGS) {
    buildPolygonBuilding(b);
  }

  // =========================================================================
  // 2B. WELD BOATHOUSE WOODEN ROWING DOCK APRON & BOATHOUSE BAY DOORS
  // =========================================================================
  {
    // Continuous timber launch apron & floating rowing dock along Weld Boathouse riverfront
    const dockHull = [
      [-162.2, 7.2], [-161.6, 24.0], [-160.8, 28.0],
      [-136.9, 24.4], [-106.4, 19.6], [-107.0, 15.2],
      [-115.0, 0.4], [-146.3, 5.6],
    ];
    const dockShape = new THREE.Shape();
    dockHull.forEach(([x, z], i) => (i === 0 ? dockShape.moveTo(x, -z) : dockShape.lineTo(x, -z)));
    dockShape.closePath();
    const dockGeo = new THREE.ExtrudeGeometry(dockShape, { depth: 0.55, bevelEnabled: false });
    dockGeo.rotateX(-Math.PI / 2);
    const dp = dockGeo.attributes.position;
    const duv = dockGeo.attributes.uv;
    for (let i = 0; i < dp.count; i++) {
      duv.setXY(i, dp.getX(i) / 4.0, dp.getZ(i) / 4.0);
    }
    const dockMesh = new THREE.Mesh(dockGeo);
    dockMesh.position.y = 0.0;
    dockMesh.castShadow = true;
    dockMesh.receiveShadow = true;
    matLib.bind(dockMesh, dockWoodMat);
    root.add(dockMesh);

    // Timber pilings & crimson safety bollards along Weld Dock riverfront edge
    const dockEdgePts = [[-161.2, 27.2], [-152.0, 25.8], [-142.0, 24.3], [-131.0, 22.6], [-120.0, 20.9], [-108.0, 19.0]];
    for (const [px, pz] of dockEdgePts) {
      addCyl(root, 0.16, 0.18, 1.15, 8, ironBlack, px, 0.58, pz);
      addCyl(root, 0.18, 0.18, 0.14, 8, crimsonMat, px, 1.18, pz);
    }

    // 4 arched dark-crimson boathouse rowing bay doors along Weld Boathouse south face
    const bayGroup = new THREE.Group();
    bayGroup.position.set(-140.5, 0, 5.1);
    bayGroup.rotation.y = -0.15;
    root.add(bayGroup);
    const doorWood = matLib.color('#5B2220', { nightColor: '#3C1918', roughness: 0.72 });
    for (let i = 0; i < 4; i++) {
      const bx = -13.5 + i * 9.0;
      addBox(bayGroup, 5.2, 3.6, 0.35, limestone, bx, 1.85, 0);
      addBox(bayGroup, 4.4, 3.2, 0.45, doorWood, bx, 1.65, 0.08);
    }
  }

  // =========================================================================
  // 3. SHARED SCULPTURAL 3-ARCH BRIDGE BUILDER (TRUE OPEN ARCHES!)
  // =========================================================================
  /**
   * Extrude a solid brick/limestone spandrel wall with 3 true cut-out elliptical arches!
   * Built in local YZ (z along bridge, y vertical) then placed at x = ±halfW.
   */
  function makeThreeArchSpandrelGeo(spanHalf, deckY, archList, thickness) {
    const sh = new THREE.Shape();
    sh.moveTo(-spanHalf, -0.3);
    sh.lineTo(-spanHalf, deckY);
    sh.lineTo(spanHalf, deckY);
    sh.lineTo(spanHalf, -0.3);

    // Trace arches from right (+spanHalf) back to left (-spanHalf) along the bottom edge!
    const sortedDesc = [...archList].sort((a, b) => b.z1 - a.z1);
    for (const ar of sortedDesc) {
      const zc = (ar.z0 + ar.z1) * 0.5;
      const rx = (ar.z1 - ar.z0) * 0.5;
      const springY = ar.springY ?? 0.55;
      const ry = ar.crownY - springY;
      sh.lineTo(ar.z1, -0.3);
      sh.lineTo(ar.z1, springY);
      const segs = 22;
      for (let s = 1; s <= segs; s++) {
        const ang = (s / segs) * Math.PI; // 0 -> PI (right to left over arch crown!)
        sh.lineTo(zc + Math.cos(ang) * rx, springY + Math.sin(ang) * ry);
      }
      sh.lineTo(ar.z0, -0.3);
    }
    sh.lineTo(-spanHalf, -0.3);

    const geo = new THREE.ExtrudeGeometry(sh, { depth: thickness, bevelEnabled: false });
    // Shape X = bridge Z, Shape Y = world Y, Extrude Z = thickness -> map (x, y, z) to (-z_thick, y, x_bridge)
    geo.rotateY(Math.PI / 2);
    // After rotateY(+PI/2): local X' = +Z_ext, Y' = Y, Z' = -X_shape (symmetric if arches symmetric!)
    // Center along X' so thickness spans [-thickness/2, +thickness/2]
    geo.translate(-thickness * 0.5, 0, 0);
    return geo;
  }

  /**
   * Build crisp limestone arch voussoir ring trim following the exact elliptical curve of an arch.
   */
  function addArchRingTrim(parent, xPos, z0, z1, springY, crownY, ringThick, matEntry) {
    const zc = (z0 + z1) * 0.5;
    const rx = (z1 - z0) * 0.5;
    const ry = crownY - springY;
    const segs = 16;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const pz = zc + Math.cos(am) * (rx + 0.16);
      const py = springY + Math.sin(am) * (ry + 0.16);
      const dz = Math.cos(a1) * rx - Math.cos(a0) * rx;
      const dy = Math.sin(a1) * ry - Math.sin(a0) * ry;
      const segLen = Math.hypot(dz, dy) + 0.08;
      const tiltX = Math.atan2(dy, dz);
      addBox(parent, ringThick, 0.42, segLen, matEntry, xPos, py, pz, -tiltX, 0, 0);
    }
    // Keystone at crown
    addBox(parent, ringThick + 0.14, 0.72, 0.65, matEntry, xPos, crownY + 0.24, zc);
  }

  /**
   * Build the curved underside masonry vault soffit spanning across the full bridge width under each arch!
   */
  function addArchVaultSoffit(parent, bridgeWidth, z0, z1, springY, crownY, matEntry) {
    const zc = (z0 + z1) * 0.5;
    const rx = (z1 - z0) * 0.5;
    const ry = crownY - springY;
    const segs = 14;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI;
      const a1 = ((s + 1) / segs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const pz = zc + Math.cos(am) * rx;
      const py = springY + Math.sin(am) * ry;
      const dz = Math.cos(a1) * rx - Math.cos(a0) * rx;
      const dy = Math.sin(a1) * ry - Math.sin(a0) * ry;
      const segLen = Math.hypot(dz, dy) + 0.12;
      const tiltX = Math.atan2(dy, dz);
      addBox(parent, bridgeWidth - 0.3, 0.28, segLen, matEntry, 0, py, pz, -tiltX, 0, 0);
    }
  }

  /**
   * Build a clean tapered right-triangle masonry approach embankment wedge directly under a sloped bridge ramp.
   * Starts at z = endSign * flatHalf (height deckY - 0.18) and tapers linearly down to y = 0 at z = endSign * (flatHalf + rampLen).
   */
  function addApproachWedge(parent, width, deckY, flatHalf, rampLen, endSign, matEntry) {
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.2);
    sh.lineTo(0, deckY - 0.22);
    sh.lineTo(rampLen, -0.2);
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false });
    // After rotateY(+PI/2): local X' = +Z_ext, Y' = Y, Z' = -X_shape (extends toward -Z!)
    // For endSign = -1 (north ramp extending toward -Z): keep Z' = -X_shape!
    // For endSign = +1 (south ramp extending toward +Z): rotateY(-PI/2) so Z' = +X_shape!
    if (endSign < 0) {
      geo.rotateY(Math.PI / 2);
      geo.translate(-width * 0.5, 0, -flatHalf);
    } else {
      geo.rotateY(-Math.PI / 2);
      geo.translate(width * 0.5, 0, flatHalf);
    }
    const m = new THREE.Mesh(geo);
    m.castShadow = true;
    m.receiveShadow = true;
    matLib.bind(m, matEntry);
    parent.add(m);
  }

  // =========================================================================
  // 4. HERO BRIDGE 1: JOHN W. WEEKS MEMORIAL FOOTBRIDGE (REAL OSM POSE!)
  // =========================================================================
  const WEEKS_DECK_Y = 4.5;
  {
    const weeks = new THREE.Group();
    weeks.name = 'JohnWWeeksFootbridge';
    // Exact OSM center & heading: South (152.1, 139.2) -> North (219.7, 54.1), L = 108.8m
    weeks.position.set(185.95, 0, 96.65);
    weeks.rotation.y = Math.atan2(-0.6214, 0.7835); // -38.42 deg: local -Z points NE across Charles!
    root.add(weeks);

    const W_OUTER = 7.4;
    const W_WALK = 6.3;
    const FLAT_HALF = 41.5;
    const arches = [
      { z0: -40.5, z1: -19.5, springY: 0.45, crownY: 3.65 },
      { z0: -16.0, z1: 16.0,  springY: 0.50, crownY: 3.98 },
      { z0: 19.5,  z1: 40.5,  springY: 0.45, crownY: 3.65 },
    ];

    // Twin brick spandrel side-walls with 3 true open elliptical arches
    const spGeo = makeThreeArchSpandrelGeo(FLAT_HALF, WEEKS_DECK_Y, arches, 0.65);
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(spGeo);
      sp.position.set(sx * (W_OUTER * 0.5 - 0.32), 0, 0);
      sp.castShadow = true;
      sp.receiveShadow = true;
      matLib.bind(sp, harvardBrick);
      weeks.add(sp);

      // Limestone arch voussoir rings & keystones on both river elevations!
      for (const ar of arches) {
        addArchRingTrim(weeks, sx * (W_OUTER * 0.5 + 0.04), ar.z0, ar.z1, ar.springY, ar.crownY, 0.24, limestone);
      }
      // Continuous limestone stringcourse cornice right at deck level
      addBox(weeks, 0.32, 0.36, FLAT_HALF * 2 + 1.0, limestone, sx * (W_OUTER * 0.5 + 0.08), WEEKS_DECK_Y - 0.05, 0);
    }

    // Arch underside concrete barrel vaults
    for (const ar of arches) {
      addArchVaultSoffit(weeks, W_OUTER - 0.6, ar.z0, ar.z1, ar.springY, ar.crownY, concreteArch);
    }

    // 2 Monumental Granite/Limestone River Piers with pointed cutwaters (at z = ±17.75, strictly below deck!)
    for (const pz of [-17.75, 17.75]) {
      const pierH = WEEKS_DECK_Y - 0.52;
      addBox(weeks, W_OUTER + 0.9, pierH, 3.6, granite, 0, pierH * 0.5 - 0.1, pz);
      for (const sx of [-1, 1]) {
        // Pointed triangular cutwater nose facing upstream & downstream
        const cw = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 2.8, 3));
        cw.position.set(sx * (W_OUTER * 0.5 + 0.65), 1.3, pz);
        cw.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        cw.castShadow = true;
        matLib.bind(cw, granite);
        weeks.add(cw);
        // Sculpted limestone pier pilaster & circular medallion relief plaque
        addBox(weeks, 0.32, 3.6, 2.4, limestone, sx * (W_OUTER * 0.5 + 0.14), 2.5, pz);
        addCyl(weeks, 0.52, 0.52, 0.16, 14, limestone, sx * (W_OUTER * 0.5 + 0.32), 3.1, pz, 0, 0, Math.PI / 2);
      }
    }

    // Herringbone Harvard Brick Pedestrian Bridge Deck (flat at y = 4.5m across [-41.5..+41.5])
    const weeksDeckTex = makeCanvasTexture(512, 1024, (g, w, h) => {
      g.fillStyle = '#B35B48';
      g.fillRect(0, 0, w, h);
      // Warm brick pavers
      for (let y = 0; y < h; y += 16) {
        const off = ((y / 16) % 2) * 16;
        for (let x = -16; x < w + 16; x += 32) {
          g.fillStyle = ((x + y) % 64 === 0) ? '#A24E3C' : '#BB6450';
          g.fillRect(x + off + 1, y + 1, 30, 14);
        }
      }
      // Crisp white Indiana limestone edge coping strips along both sides
      g.fillStyle = '#E6E0D3';
      g.fillRect(0, 0, 38, h);
      g.fillRect(w - 38, 0, 38, h);
      // Center stone divider strip
      g.fillStyle = 'rgba(232,226,214,0.38)';
      g.fillRect(w * 0.5 - 6, 0, 12, h);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping, repeat: [1, 14] });

    const weeksDeckMat = matLib.create({
      color: '#FFFFFF',
      nightColor: '#7B8498',
      map: weeksDeckTex,
      roughness: 0.80,
      nightRoughness: 0.24,
    });
    addBox(weeks, W_WALK, 0.42, FLAT_HALF * 2, weeksDeckMat, 0, WEEKS_DECK_Y - 0.21, 0);

    // Classic Harvard Brick & Limestone Balustrade Parapets (y = 4.5 .. 5.65m)
    for (const sx of [-1, 1]) {
      const px = sx * (W_WALK * 0.5 + 0.26);
      // Continuous low brick knee-wall + limestone cap rail
      addBox(weeks, 0.52, 0.96, FLAT_HALF * 2, warmBrick, px, WEEKS_DECK_Y + 0.48, 0);
      addBox(weeks, 0.68, 0.16, FLAT_HALF * 2 + 0.6, limestone, px, WEEKS_DECK_Y + 1.04, 0);
      // Periodic limestone balustrade piers + glowing Victorian black-iron globe lamps!
      const postZs = [-41.0, -30.5, -17.75, -8.5, 0.0, 8.5, 17.75, 30.5, 41.0];
      for (let pi = 0; pi < postZs.length; pi++) {
        const pz = postZs[pi];
        const isPier = Math.abs(Math.abs(pz) - 17.75) < 0.5 || Math.abs(pz) > 40;
        addBox(weeks, isPier ? 0.92 : 0.72, 1.24, isPier ? 1.45 : 0.78, limestone, px, WEEKS_DECK_Y + 0.62, pz);
        // Classic Weeks Footbridge black cast-iron streetlamp + glowing globe!
        const lx = px;
        const baseY = WEEKS_DECK_Y + 1.24;
        addCyl(weeks, 0.10, 0.16, 0.45, 8, ironBlack, lx, baseY + 0.22, pz);
        addCyl(weeks, 0.055, 0.085, 2.35, 8, ironBlack, lx, baseY + 1.60, pz);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10));
        globe.position.set(lx, baseY + 2.94, pz);
        matLib.bind(globe, lampGlassMat);
        weeks.add(globe);
        // Finial cap on lamp globe
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.20, 8));
        cap.position.set(lx, baseY + 3.22, pz);
        matLib.bind(cap, ironBlack);
        weeks.add(cap);
      }
    }

    // Approach Ramps & Brick Abutment Piers at both riverbanks (z = ±41.5 -> ±55.5 sloping smoothly 4.5m -> 0m)
    const rampLen = 14.5;
    const rampAng = Math.atan2(WEEKS_DECK_Y, rampLen);
    const rampHyp = Math.hypot(WEEKS_DECK_Y, rampLen);
    for (const endSign of [-1, 1]) {
      const zMid = endSign * (FLAT_HALF + rampLen * 0.5 - 0.2);
      // Sloped brick ramp deck
      addBox(weeks, W_WALK, 0.42, rampHyp, weeksDeckMat, 0, WEEKS_DECK_Y * 0.5 - 0.18, zMid, endSign * rampAng, 0, 0);
      // Tapered brick approach embankment wedge seamlessly following ramp slope!
      addApproachWedge(weeks, W_OUTER - 0.1, WEEKS_DECK_Y, FLAT_HALF, rampLen, endSign, harvardBrick);
      for (const sx of [-1, 1]) {
        const px = sx * (W_WALK * 0.5 + 0.26);
        addBox(weeks, 0.54, 1.05, rampHyp, warmBrick, px, WEEKS_DECK_Y * 0.5 + 0.42, zMid, endSign * rampAng, 0, 0);
        addBox(weeks, 0.68, 0.15, rampHyp, limestone, px, WEEKS_DECK_Y * 0.5 + 0.98, zMid, endSign * rampAng, 0, 0);
        // Terminal limestone entry pillar at riverbank sidewalk
        addBox(weeks, 1.15, 2.2, 1.15, harvardBrick, px, 1.1, endSign * (FLAT_HALF + rampLen));
        addBox(weeks, 1.32, 0.26, 1.32, limestone, px, 2.28, endSign * (FLAT_HALF + rampLen));
      }
    }
  }

  // =========================================================================
  // 5. HERO BRIDGE 2: ANDERSON MEMORIAL BRIDGE (REAL OSM POSE & 3 ARCHES!)
  // =========================================================================
  const ANDERSON_DECK_Y = 4.5;
  const ANDERSON_CENTER = new THREE.Vector3(-229.75, 0, 42.80);
  const ANDERSON_RY = Math.atan2(-0.5357, 0.8444); // -32.39 deg: local -Z points NE along JFK St!
  {
    const anderson = new THREE.Group();
    anderson.name = 'AndersonMemorialBridge';
    anderson.position.copy(ANDERSON_CENTER);
    anderson.rotation.y = ANDERSON_RY;
    root.add(anderson);

    const A_OUTER = 22.0;
    const A_ROAD = 13.6;
    const A_SIDEWALK = 3.6;
    const FLAT_HALF = 35.5;
    const arches = [
      { z0: -33.0, z1: -15.4, springY: 0.45, crownY: 3.55 },
      { z0: -12.0, z1: 12.0,  springY: 0.50, crownY: 3.92 },
      { z0: 15.4,  z1: 33.0,  springY: 0.45, crownY: 3.55 },
    ];

    // Twin sculpted Harvard brick spandrel elevations with 3 true open concrete-ribbed arches
    const spGeo = makeThreeArchSpandrelGeo(FLAT_HALF, ANDERSON_DECK_Y, arches, 0.95);
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(spGeo);
      sp.position.set(sx * (A_OUTER * 0.5 - 0.47), 0, 0);
      sp.castShadow = true;
      sp.receiveShadow = true;
      matLib.bind(sp, harvardBrick);
      anderson.add(sp);

      for (const ar of arches) {
        addArchRingTrim(anderson, sx * (A_OUTER * 0.5 + 0.06), ar.z0, ar.z1, ar.springY, ar.crownY, 0.34, concreteArch);
      }
      addBox(anderson, 0.42, 0.42, FLAT_HALF * 2 + 1.2, limestone, sx * (A_OUTER * 0.5 + 0.12), ANDERSON_DECK_Y - 0.05, 0);
    }

    // Wide open underside concrete arch vaults spanning the full 22m bridge width!
    for (const ar of arches) {
      addArchVaultSoffit(anderson, A_OUTER - 1.0, ar.z0, ar.z1, ar.springY, ar.crownY, concreteArch);
    }

    // 2 Wide Stone/Brick River Piers at z = ±13.7m with semi-circular cutwaters (strictly below roadway!)
    for (const pz of [-13.7, 13.7]) {
      const pierH = ANDERSON_DECK_Y - 0.55;
      addBox(anderson, A_OUTER + 1.2, pierH, 3.6, granite, 0, pierH * 0.5 - 0.1, pz);
      for (const sx of [-1, 1]) {
        addCyl(anderson, 1.55, 1.75, 2.8, 12, granite, sx * (A_OUTER * 0.5 + 0.7), 1.3, pz);
        addBox(anderson, 0.42, 3.8, 2.8, limestone, sx * (A_OUTER * 0.5 + 0.16), 2.5, pz);
      }
    }

    // Detailed JFK Street Asphalt Roadway + Dual Red-Brick Sidewalks Texture
    const andersonDeckTex = makeCanvasTexture(1024, 1024, (g, w, h) => {
      // Sidewalks (left 18% & right 18%): warm Cambridge brick!
      g.fillStyle = '#AE5A48';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        g.fillStyle = (y / 16) % 2 === 0 ? 'rgba(65,24,18,0.12)' : 'rgba(255,235,215,0.06)';
        g.fillRect(0, y, w, 14);
      }
      // Granite curbs
      const roadL = w * 0.19;
      const roadW = w * 0.62;
      g.fillStyle = '#D5D0C5';
      g.fillRect(roadL - 16, 0, 16, h);
      g.fillRect(roadL + roadW, 0, 16, h);
      // 4-lane asphalt JFK St roadway
      g.fillStyle = '#474D59';
      g.fillRect(roadL, 0, roadW, h);
      // Double yellow centerline
      g.fillStyle = '#EAB308';
      g.fillRect(w * 0.5 - 9, 0, 6, h);
      g.fillRect(w * 0.5 + 3, 0, 6, h);
      // Dashed white lane dividers
      g.fillStyle = '#E5E7EB';
      for (let y = 24; y < h; y += 72) {
        g.fillRect(roadL + roadW * 0.25 - 3, y, 6, 36);
        g.fillRect(roadL + roadW * 0.75 - 3, y, 6, 36);
      }
      // Bike lane edge stripes
      g.fillStyle = 'rgba(240,242,248,0.75)';
      g.fillRect(roadL + 22, 0, 5, h);
      g.fillRect(roadL + roadW - 27, 0, 5, h);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping, repeat: [1, 6] });

    const andersonDeckMat = matLib.create({
      color: '#FFFFFF',
      nightColor: '#768096',
      map: andersonDeckTex,
      roughness: 0.78,
      nightRoughness: 0.22,
    });
    addBox(anderson, A_OUTER - 1.1, 0.48, FLAT_HALF * 2, andersonDeckMat, 0, ANDERSON_DECK_Y - 0.24, 0);

    // Brick-and-Limestone Parapets + 4 Monumental Corner Pylons + Vintage Bridge Lamps!
    for (const sx of [-1, 1]) {
      const px = sx * (A_OUTER * 0.5 - 0.36);
      addBox(anderson, 0.62, 1.05, FLAT_HALF * 2, warmBrick, px, ANDERSON_DECK_Y + 0.52, 0);
      addBox(anderson, 0.78, 0.18, FLAT_HALF * 2 + 0.6, limestone, px, ANDERSON_DECK_Y + 1.12, 0);

      // Streetlamps lining both bridge balustrades
      const lampZs = [-30.0, -21.5, -13.7, -4.5, 4.5, 13.7, 21.5, 30.0];
      for (const lz of lampZs) {
        const isPier = Math.abs(Math.abs(lz) - 13.7) < 0.5;
        addBox(anderson, isPier ? 1.05 : 0.80, 1.32, isPier ? 1.65 : 0.85, limestone, px, ANDERSON_DECK_Y + 0.66, lz);
        const by = ANDERSON_DECK_Y + 1.32;
        addCyl(anderson, 0.08, 0.14, 2.9, 8, ironBlack, px, by + 1.45, lz);
        // Classic Boston double-globe crossbar
        addBox(anderson, 0.88, 0.08, 0.08, ironBlack, px, by + 2.86, lz);
        for (const gx of [-0.38, 0.38]) {
          const globe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8));
          globe.position.set(px + gx, by + 3.06, lz);
          matLib.bind(globe, lampGlassMat);
          anderson.add(globe);
        }
      }

      // 4 Iconic Monumental End Pylons (red brick + limestone cornice + crimson Harvard shield!)
      for (const ez of [-FLAT_HALF, FLAT_HALF]) {
        const py = ANDERSON_DECK_Y;
        addBox(anderson, 2.2, 3.8, 2.2, harvardBrick, px, py + 1.9, ez);
        addBox(anderson, 2.55, 0.42, 2.55, limestone, px, py + 3.9, ez);
        addBox(anderson, 1.4, 0.65, 1.4, limestone, px, py + 4.4, ez);
        // Crimson crest plaque on inward & river faces
        addBox(anderson, 0.18, 0.95, 0.78, crimsonMat, px - sx * 1.12, py + 2.4, ez);
        addBox(anderson, 0.78, 0.95, 0.18, crimsonMat, px, py + 2.4, ez - Math.sign(ez) * 1.12);
      }
    }

    // Approach Roadway Ramps sloping smoothly from y = 4.5m (z = ±35.5) down to JFK St / North Harvard St (z = ±50.0)
    const rampLen = 14.5;
    const rampAng = Math.atan2(ANDERSON_DECK_Y, rampLen);
    const rampHyp = Math.hypot(ANDERSON_DECK_Y, rampLen);
    for (const endSign of [-1, 1]) {
      const zMid = endSign * (FLAT_HALF + rampLen * 0.5 - 0.2);
      addBox(anderson, A_OUTER - 1.1, 0.48, rampHyp, andersonDeckMat, 0, ANDERSON_DECK_Y * 0.5 - 0.22, zMid, endSign * rampAng, 0, 0);
      addApproachWedge(anderson, A_OUTER - 0.1, ANDERSON_DECK_Y, FLAT_HALF, rampLen, endSign, harvardBrick);
      for (const sx of [-1, 1]) {
        const px = sx * (A_OUTER * 0.5 - 0.36);
        addBox(anderson, 0.62, 1.05, rampHyp, warmBrick, px, ANDERSON_DECK_Y * 0.5 + 0.46, zMid, endSign * rampAng, 0, 0);
        addBox(anderson, 0.78, 0.16, rampHyp, limestone, px, ANDERSON_DECK_Y * 0.5 + 1.04, zMid, endSign * rampAng, 0, 0);
      }
    }
  }

  // =========================================================================
  // 6. 4D ANIMATED HARVARD CRIMSON 8-OARED CREW SHELLS (GLIDING UNDER BOTH BRIDGES!)
  // =========================================================================
  const riverCurvePts = CHARLES_RIVER_CENTERLINE.map(([x, z]) => new THREE.Vector3(x, 0.12, z));
  const riverCurve = new THREE.CatmullRomCurve3(riverCurvePts, false, 'centripetal');

  function buildCrewShell(shellColor, oarBladeColor) {
    const boat = new THREE.Group();
    boat.userData.noMerge = true;

    const hullMat = matLib.color(shellColor, { roughness: 0.38 });
    const deckMat = matLib.color('#F5F2EB', { roughness: 0.45 });
    const bladeMat = matLib.color(oarBladeColor, { roughness: 0.42 });
    const shirtMat = matLib.color(oarBladeColor, { roughness: 0.78 });
    const skinMat = matLib.color('#EAC29F', { roughness: 0.72 });
    const hairMat = matLib.color('#221B17', { roughness: 0.72 });

    // Sleek 17m racing shell hull (tapered bow & stern along +Z / -Z)
    addBox(boat, 0.56, 0.24, 11.5, hullMat, 0, 0.12, 0, 0, 0, 0, { noMerge: true });
    addBox(boat, 0.44, 0.08, 10.6, deckMat, 0, 0.26, 0, 0, 0, 0, { noMerge: true });
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 3.2, 6));
      cone.position.set(0, 0.14, s * 7.35);
      cone.rotation.x = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      cone.scale.set(1.0, 1.0, 0.45);
      cone.castShadow = true;
      matLib.bind(cone, hullMat);
      boat.add(cone);
    }

    // 8 articulated rowers + 8 sweeping oars (alternating port/starboard)
    const oars = [];
    for (let i = 0; i < 8; i++) {
      const rz = -4.2 + i * 1.22;
      const side = i % 2 === 0 ? 1 : -1;
      // Rower torso + head
      addBox(boat, 0.32, 0.48, 0.22, shirtMat, 0, 0.58, rz, 0, 0, 0, { noMerge: true });
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6));
      hd.position.set(0, 0.94, rz);
      matLib.bind(hd, skinMat);
      boat.add(hd);
      const hr = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55));
      hr.position.set(0, 0.96, rz);
      matLib.bind(hr, hairMat);
      boat.add(hr);

      // Sweeping oar pivot at rigger
      const piv = new THREE.Group();
      piv.position.set(side * 0.52, 0.34, rz);
      addBox(piv, 3.0, 0.04, 0.04, whiteWood, side * 1.15, 0, 0, 0, 0, 0, { noMerge: true });
      addBox(piv, 0.58, 0.16, 0.03, bladeMat, side * 2.65, -0.04, 0, 0, 0, 0, { noMerge: true });
      boat.add(piv);
      oars.push({ piv, side });
    }
    // Coxswain at stern
    addBox(boat, 0.28, 0.36, 0.20, matLib.color('#1C2434'), 0, 0.50, -5.2, 0, 0, 0, { noMerge: true });

    keepSet.add(boat);
    root.add(boat);
    return { group: boat, oars };
  }

  // 4 Harvard & Charles River 8-oared Crew Shells timed so shells glide right past BOTH Anderson & Weeks bridges!
  const crewShells = [
    { ...buildCrewShell('#F4F1EA', '#A51C30'), dir: 1,  tStart: 0.20, tEnd: 0.86, lateral: -8.5, phase0: 0.06 },
    { ...buildCrewShell('#1C2638', '#E8B838'), dir: -1, tStart: 0.84, tEnd: 0.18, lateral: +8.5, phase0: 0.28 },
    { ...buildCrewShell('#F4F1EA', '#A51C30'), dir: 1,  tStart: 0.20, tEnd: 0.86, lateral: -2.0, phase0: 0.58 },
    { ...buildCrewShell('#F4F1EA', '#2563EB'), dir: -1, tStart: 0.84, tEnd: 0.18, lateral: +2.0, phase0: 0.78 },
  ];

  // =========================================================================
  // 7. 4D ANIMATED HARVARD CRIMSON CAMPUS SHUTTLE (CROSSING ANDERSON BRIDGE!)
  // =========================================================================
  const shuttle = new THREE.Group();
  shuttle.rotation.order = 'YXZ';
  shuttle.userData.noMerge = true;
  {
    const busWhite = matLib.color('#F2EFE8', { nightColor: '#98A0B4', roughness: 0.45 });
    const busGlass = matLib.create({
      color: '#263448', nightColor: '#FFE0A4',
      emissive: '#FFCC78', dayEmissive: 0.0, nightEmissive: 1.5, roughness: 0.22,
    });
    const headLight = matLib.create({
      color: '#FFF8DF', nightColor: '#FFF8DF',
      emissive: '#FFF2B8', dayEmissive: 0.15, nightEmissive: 3.2, roughness: 0.15,
    });
    const tailLight = matLib.create({
      color: '#DC2626', nightColor: '#FF4444',
      emissive: '#FF2A2A', dayEmissive: 0.1, nightEmissive: 2.6, roughness: 0.2,
    });
    // Bus body (2.5m wide, 2.9m tall, 9.4m long)
    addBox(shuttle, 2.45, 1.25, 9.2, crimsonMat, 0, 1.05, 0, 0, 0, 0, { noMerge: true });
    addBox(shuttle, 2.42, 1.25, 9.0, busWhite, 0, 2.25, 0, 0, 0, 0, { noMerge: true });
    addBox(shuttle, 2.50, 0.92, 7.6, busGlass, 0, 2.15, 0.25, 0, 0, 0, { noMerge: true });
    addBox(shuttle, 2.18, 1.05, 0.12, busGlass, 0, 2.10, -4.55, 0, 0, 0, { noMerge: true });
    // Headlights & taillights
    for (const sx of [-0.82, 0.82]) {
      addBox(shuttle, 0.34, 0.22, 0.10, headLight, sx, 0.92, -4.62, 0, 0, 0, { noMerge: true, glow: true });
      addBox(shuttle, 0.34, 0.22, 0.10, tailLight, sx, 0.92, 4.62, 0, 0, 0, { noMerge: true, glow: true });
      for (const wz of [-2.8, 2.8]) {
        addCyl(shuttle, 0.44, 0.44, 0.30, 10, ironBlack, sx * 1.38, 0.44, wz, 0, 0, Math.PI / 2, { noMerge: true });
      }
    }
    keepSet.add(shuttle);
    root.add(shuttle);
  }

  // =========================================================================
  // 8. NEW ENGLAND RIVERFRONT TREES (KEPT CLEANLY OUTSIDE RIVER, BRIDGES & SIGHTLINES!)
  // =========================================================================
  const trunkMat = matLib.color('#574436', { nightColor: '#312A27', roughness: 0.92 });
  const leafPal = [
    matLib.color('#3B6D38', { nightColor: '#223A2A', roughness: 0.85 }),
    matLib.color('#4E823C', { nightColor: '#28432C', roughness: 0.85 }),
    matLib.color('#C87932', { nightColor: '#69442A', roughness: 0.85 }), // New England autumn amber
    matLib.color('#A93C2C', { nightColor: '#582825', roughness: 0.85 }), // Harvard autumn crimson maple
    matLib.color('#D8A63B', { nightColor: '#725A2C', roughness: 0.85 }), // Autumn golden elm
  ];

  // Check distance to bridge centerlines so no tree pokes through bridge deck or ramps
  const distToSegment = (px, pz, ax, az, bx, bz) => {
    const abx = bx - ax, abz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz + 1e-9)));
    return Math.hypot(px - (ax + t * abx), pz - (az + t * abz));
  };

  const treeBlocked = (tx, tz) => {
    // Keep strictly outside Charles River water + 6m shoreline margin
    if (pointInPoly(tx, tz, CHARLES_RIVER_POLY)) return true;
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
      if (pointInPoly(tx + dx, tz + dz, CHARLES_RIVER_POLY)) return true;
    }
    // Keep outside all 54 buildings (+4m margin)
    for (const b of BRIDGES_BUILDINGS) {
      if (tx >= b.minx - 4 && tx <= b.maxx + 4 && tz >= b.minz - 4 && tz <= b.maxz + 4) {
        return true;
      }
    }
    // Keep outside Weeks Footbridge & Anderson Bridge footprints + approaches
    if (distToSegment(tx, tz, 142, 152, 230, 41) < 15.0) return true;
    if (distToSegment(tx, tz, -264, 96, -196, -10) < 22.0) return true;
    // Keep outside Weld Boathouse dock & camera sightline from Weld Dock to Anderson Bridge
    if (tx >= -176 && tx <= -100 && tz >= -28 && tz <= 36) return true;
    // Keep clear of Cambridge riverbank viewing corridor for Weeks Arches region (146, 4) -> Weeks Bridge (186, 97)
    if (distToSegment(tx, tz, 118, -42, 186, 97) < 28.0) return true;
    return false;
  };

  let treeIdx = 0;
  for (let gx = -320; gx <= 340; gx += 22) {
    for (let gz = -180; gz <= 230; gz += 22) {
      const tx = gx + (rng() - 0.5) * 12;
      const tz = gz + (rng() - 0.5) * 12;
      if (treeBlocked(tx, tz)) continue;
      if (rng() < 0.30) continue;
      const g = new THREE.Group();
      g.position.set(tx, 0, tz);
      root.add(g);
      addCyl(g, 0.22, 0.34, 4.2, 7, trunkMat, 0, 2.1, 0);
      const fm = leafPal[treeIdx++ % leafPal.length];
      const sc = 0.95 + rng() * 0.45;
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 * sc, 1));
      c1.position.set(0, 5.8 * sc, 0);
      c1.scale.set(1.22, 0.88, 1.22);
      c1.castShadow = c1.receiveShadow = true;
      matLib.bind(c1, fm);
      g.add(c1);
      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.7 * sc, 1));
      c2.position.set((treeIdx % 2 ? 1 : -1) * 1.2, 4.8 * sc, 0.7);
      c2.castShadow = c2.receiveShadow = true;
      matLib.bind(c2, fm);
      g.add(c2);
    }
  }

  // =========================================================================
  // 9. PERMANENT STATIC HARVARD LANTERN BOLLARDS ON REAL APPROACHES & DOCK (NEVER MOVE OR SCALE!)
  // =========================================================================
  const propAccent = ['#A51C30', '#E6A82E', '#1F4B7A', '#2D6B4F', '#E8613C'];
  const staticBridgeCircles = [];
  const fixedBridgeBollards = [
    // Flanking Weld Boathouse dock entrance corners (y = 0.55)
    [-147.8, 16.0, 0.55, 0],
    [-149.8, 22.8, 0.55, 1],
    // Flanking Weeks Riverbank overlook bench edge (y = 0.0)
    [142.0,  2.0, 0.0, 2],
    [149.5,  5.8, 0.0, 3],
    // Weeks Footbridge deck approach entry edge (y = 4.5)
    [178.0, 102.5, 4.5, 4],
  ];
  for (const [bx, bz, by, ci] of fixedBridgeBollards) {
    const g = new THREE.Group();
    g.position.set(bx, by, bz);
    const cm = matLib.color(propAccent[ci % propAccent.length], { roughness: 0.50 });
    addCyl(g, 0.22, 0.28, 0.22, 10, limestone, 0, 0.11, 0);
    addCyl(g, 0.14, 0.18, 0.72, 10, ironBlack, 0, 0.56, 0);
    addCyl(g, 0.16, 0.16, 0.22, 10, cm, 0, 0.86, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8));
    bulb.position.set(0, 1.10, 0);
    matLib.bind(bulb, lampGlassMat);
    g.add(bulb);
    root.add(g);
    staticBridgeCircles.push({ x: bx, z: bz, y: by, r: 0.45 });
  }

  // =========================================================================
  // 10. RAIN & DYNAMIC REGION-TRACKED LIGHTING RIG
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
    dx: (rng() - 0.5) * 76,
    y0: rng() * 28,
    dz: (rng() - 0.5) * 96,
    rotY: rng() * Math.PI,
    speedMul: 1 + Math.floor(rng() * 2),
  }));
  const _dummy = new THREE.Object3D();

  const ambLight = new THREE.AmbientLight('#FFFFFF', 2.08);
  scene.add(ambLight);

  const sunLight = new THREE.DirectionalLight('#FFF3DC', 1.12);
  sunLight.position.set(110, 95, 165);
  sunLight.target.position.set(186, 0, 97);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -165;
  sunLight.shadow.camera.right = 165;
  sunLight.shadow.camera.top = 165;
  sunLight.shadow.camera.bottom = -165;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.bias = -0.0007;
  sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#D4E8FF', '#6C755E', 0);
  scene.add(hemiLight);

  const nightPoints = [
    new THREE.PointLight('#FFD088', 0, 62, 1.4), // Weeks Footbridge center warm lamp glow
    new THREE.PointLight('#FFD088', 0, 66, 1.4), // Anderson Memorial Bridge center warm lamp glow
    new THREE.PointLight('#FFE2B0', 0, 54, 1.4), // Weld Boathouse & wooden dock
    new THREE.PointLight('#A0C4FF', 0, 58, 1.4), // Eliot House blue bell tower uplight
  ];
  nightPoints[0].position.set(186, 10.5, 97);
  nightPoints[1].position.set(-230, 11.0, 43);
  nightPoints[2].position.set(-142, 7.0, 12);
  nightPoints[3].position.set(-80, 30.0, -63);
  nightPoints.forEach((p) => scene.add(p));

  mergeStaticMeshes(root, matLib, keepSet);

  function setLighting(style, timeOfDay) {
    const isNight = timeOfDay === 'night';
    const isInk = style === 'ink';
    if (isNight) {
      ambLight.color.set('#53649E');
      ambLight.intensity = isInk ? 0.94 : 0.56;
      sunLight.color.set('#96B0EC');
      sunLight.intensity = isInk ? 0.65 : 0.85;
      hemiLight.color.set('#3A4D80');
      hemiLight.groundColor.set('#222633');
      hemiLight.intensity = isInk ? 0.0 : 0.45;
      nightPoints.forEach((p) => { p.intensity = isInk ? 28 : 42; });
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

  // Reusable scratch vectors for 4D river shells
  const _pt = new THREE.Vector3();
  const _tan = new THREE.Vector3();

  function update(tNorm, lay = 0, cs = 1.25, opts = {}) {
    const u = ((tNorm % 1) + 1) % 1;
    const isNight = !!opts.isNight;
    const showCones = opts.showCones ?? true;
    const rf = opts.regionFrame || { ox: 179.7, oz: 104.5, headingDeg: -38.4, baseY: 4.5, swapSpread: 1.15 };
    const hRad = THREE.MathUtils.degToRad(rf.headingDeg || 0);
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);
    const baseY = rf.baseY || 0;
    const spread = rf.swapSpread ?? 2.0;

    // Keep crisp 2048x2048 directional shadow frustum centered on active landmark (or full river corridor in BEV!)
    if (opts.isBev) {
      if (sunLight.shadow.camera.right !== 360) {
        sunLight.shadow.camera.left = -360;
        sunLight.shadow.camera.right = 360;
        sunLight.shadow.camera.top = 360;
        sunLight.shadow.camera.bottom = -360;
        sunLight.shadow.camera.far = 700;
        sunLight.shadow.camera.updateProjectionMatrix();
      }
      sunLight.target.position.set(-20, 0, 45);
      sunLight.position.set(-140, 210, 185);
    } else {
      if (sunLight.shadow.camera.right !== 165) {
        sunLight.shadow.camera.left = -165;
        sunLight.shadow.camera.right = 165;
        sunLight.shadow.camera.top = 165;
        sunLight.shadow.camera.bottom = -165;
        sunLight.shadow.camera.far = 420;
        sunLight.shadow.camera.updateProjectionMatrix();
      }
      sunLight.target.position.set(rf.ox, baseY, rf.oz);
      sunLight.position.set(rf.ox - 75, 95, rf.oz + 68);
    }
    sunLight.target.updateMatrixWorld();

    // 1. Static granite bridge bollards stay permanently rooted in world space (zero dolly drift!)

    // 2. Animate 3 Harvard Crew 8-Oared Rowing Shells smoothly along Charles River centerline!
    for (let sIdx = 0; sIdx < crewShells.length; sIdx++) {
      const csObj = crewShells[sIdx];
      const frac = (u + csObj.phase0) % 1;
      const curveT = csObj.tStart + (csObj.tEnd - csObj.tStart) * frac;
      riverCurve.getPointAt(Math.max(0.01, Math.min(0.99, curveT)), _pt);
      riverCurve.getTangentAt(Math.max(0.01, Math.min(0.99, curveT)), _tan);
      const tx = _tan.x * csObj.dir;
      const tz = _tan.z * csObj.dir;
      // Lateral lane offset perpendicular to river flow
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;
      csObj.group.position.set(_pt.x + nx * csObj.lateral, 0.10, _pt.z + nz * csObj.lateral);
      csObj.group.rotation.y = Math.atan2(tx, tz);

      // Synchronized rhythmic rowing oar sweep (8 strokes per loop!)
      const stroke = u * Math.PI * 16 + sIdx * 1.4;
      const sweepY = Math.sin(stroke) * 0.42;
      const dipZ = Math.cos(stroke) * 0.14;
      for (const oar of csObj.oars) {
        oar.piv.rotation.y = oar.side * sweepY;
        oar.piv.rotation.z = -oar.side * (0.06 + dipZ);
      }
    }

    // 3. Animate Harvard Crimson Shuttle smoothly crossing Anderson Memorial Bridge!
    {
      const zLocal = 46.0 - u * 92.0; // travels NE across Anderson Bridge from South to North
      const xLane = 4.95; // outer northbound JFK St lane (clear of center swap walkers & sidewalks!)
      let yBus = ANDERSON_DECK_Y;
      let pitchBus = 0;
      const rampStart = 35.5;
      const rampLen = 14.5;
      if (Math.abs(zLocal) > rampStart) {
        const d = Math.min(rampLen, Math.abs(zLocal) - rampStart);
        yBus = ANDERSON_DECK_Y * (1 - d / rampLen);
        pitchBus = (zLocal > 0 ? 1 : -1) * Math.atan2(ANDERSON_DECK_Y, rampLen);
      }
      const cA = Math.cos(ANDERSON_RY);
      const sA = Math.sin(ANDERSON_RY);
      const bx = ANDERSON_CENTER.x + xLane * cA + zLocal * sA;
      const bz = ANDERSON_CENTER.z - xLane * sA + zLocal * cA;
      shuttle.position.set(bx, yBus, bz);
      shuttle.rotation.set(pitchBus, ANDERSON_RY, 0);
    }

    // 4. Region-anchored rain in Rainy Night mode
    if (isNight) {
      rainMesh.visible = true;
      const boxH = 28;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const rs = rainSeeds[i];
        const y = ((rs.y0 - u * boxH * 6 * rs.speedMul) % boxH + boxH) % boxH;
        _dummy.position.set(rf.ox + rs.dx, baseY + y, rf.oz + rs.dz);
        _dummy.rotation.set(0, rs.rotY, 0.06);
        _dummy.updateMatrix();
        rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    } else {
      rainMesh.visible = false;
    }
  }

  const obstacles = {
    polys: BRIDGES_BUILDINGS.map((b) => ({
      minx: b.minx, maxx: b.maxx, minz: b.minz, maxz: b.maxz, pts: b.pts,
    })),
    circles: staticBridgeCircles,
  };

  setLighting('ink', 'day');
  update(0, 0, 1.25, { isNight: false });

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
