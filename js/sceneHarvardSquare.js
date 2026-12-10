import * as THREE from '../vendor/three.module.min.js';
import { createRNG, makeCanvasTexture, mergeStaticMeshes } from './materials.js';
import { HARVARD_SQ_BUILDINGS, HARVARD_SQ_ROADS } from './harvardSquareData.js';

/**
 * Environment 5: Real-World Harvard Square (Cambridge, MA) built directly from
 * actual OpenStreetMap / Google Maps building footprints & road geometries!
 *
 * Coordinate alignment (+X = ENE toward Harvard Yard, -Z = NNW along Mass Ave):
 *  - Center axis (x = 0): Massachusetts Avenue running between Out of Town News & Lehman Hall
 *  - Left foreground (-X): Triangular Harvard Square Red-Brick Plaza containing
 *      Out of Town News (0 Harvard Sq), MBTA Red Line Headhouse, & Visitor Info Center,
 *      backed by Cambridge Savings Bank, Brattle Street fork, Harvard Coop (1400 Mass Ave), & 1414 Mass Ave
 *  - Right side (+X): Harvard Yard brick wall & wrought-iron fence, Lehman Hall,
 *      yellow colonial Wadsworth House, Straus Hall, Matthews Hall, Grays Hall & Massachusetts Hall
 *  - North vista (-Z): 1420-1432 Mass Ave curved brick corner & First Parish Church steeple
 */
export function buildHarvardSquareScene(scene, matLib, seed = 163605) {
  const rng = createRNG(seed);
  const NOINK = [];
  const GLOW = [];
  const keepSet = new Set();

  const root = new THREE.Group();
  root.name = 'HarvardSquareRealMap';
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
  // 1. REAL-WORLD HARVARD SQUARE GROUND MAP (ASPHALT ROADS, BRICK PLAZA, YARD LAWN)
  // =========================================================================
  const MAP_SIZE = 280; // covers [-140..+140] in X and [-160..+120] in Z
  const MAP_Z_CENTER = -20;

  const groundTex = makeCanvasTexture(2048, 2048, (g, w, h) => {
    const wx = (x) => ((x + MAP_SIZE / 2) / MAP_SIZE) * w;
    const wz = (z) => ((z - (MAP_Z_CENTER - MAP_SIZE / 2)) / MAP_SIZE) * h;
    const sc = (m) => (m / MAP_SIZE) * w;

    // 1. Base Cambridge warm red-brick sidewalks everywhere outside roadways
    g.fillStyle = '#A85847';
    g.fillRect(0, 0, w, h);

    // Subtle brick paving lines across the square
    g.strokeStyle = 'rgba(85, 35, 25, 0.22)';
    g.lineWidth = 1.5;
    for (let y = 0; y < h; y += 16) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }

    // 2. Lush Harvard Yard green lawn on the eastern (+X) campus side behind the perimeter wall!
    g.fillStyle = '#568046';
    g.beginPath();
    g.moveTo(wx(9.5), wz(95));
    g.lineTo(wx(8.8), wz(16));
    g.lineTo(wx(8.2), wz(-29));
    g.lineTo(wx(12.2), wz(-42));
    g.lineTo(wx(12.5), wz(-110));
    g.lineTo(wx(140), wz(-110));
    g.lineTo(wx(140), wz(95));
    g.closePath();
    g.fill();

    // Yard interior red-brick walkways connecting Lehman, Straus, Matthews & Wadsworth
    g.strokeStyle = '#A85847';
    g.lineWidth = sc(3.4);
    for (const [x0, z0, x1, z1] of [
      [8.5, -33, 60, -33],
      [38, 20, 38, -95],
      [12, 16, 45, 5],
      [13, -38, 44, -60],
    ]) {
      g.beginPath(); g.moveTo(wx(x0), wz(z0)); g.lineTo(wx(x1), wz(z1)); g.stroke();
    }

    // 3. Draw EVERY real OpenStreetMap roadway (curb border + dark asphalt + lane dashes!)
    // Pass A: granite curb outer stroke
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const r of HARVARD_SQ_ROADS) {
      if (r.pts.length < 2) continue;
      g.strokeStyle = '#C6C3BC';
      g.lineWidth = sc(r.w + 0.9);
      g.beginPath();
      r.pts.forEach((p, idx) => (idx === 0 ? g.moveTo(wx(p[0]), wz(p[1])) : g.lineTo(wx(p[0]), wz(p[1]))));
      g.stroke();
    }

    // Pass B: dark Mass Ave / Brattle / JFK asphalt
    for (const r of HARVARD_SQ_ROADS) {
      if (r.pts.length < 2) continue;
      g.strokeStyle = '#525661';
      g.lineWidth = sc(r.w);
      g.beginPath();
      r.pts.forEach((p, idx) => (idx === 0 ? g.moveTo(wx(p[0]), wz(p[1])) : g.lineTo(wx(p[0]), wz(p[1]))));
      g.stroke();
    }

    // Pass C: double-yellow centerlines on primary roads (Mass Ave, Brattle St, JFK St)
    for (const r of HARVARD_SQ_ROADS) {
      if (r.hw !== 'primary' || r.pts.length < 2) continue;
      g.strokeStyle = '#E6B438';
      g.lineWidth = sc(0.32);
      g.setLineDash([sc(3.0), sc(2.2)]);
      g.beginPath();
      r.pts.forEach((p, idx) => (idx === 0 ? g.moveTo(wx(p[0]), wz(p[1])) : g.lineTo(wx(p[0]), wz(p[1]))));
      g.stroke();
    }
    g.setLineDash([]);

    // 4. Iconic Triangular Central Harvard Square Red-Brick Plaza Island (Out of Town News + MBTA + Visitor Booth!)
    g.fillStyle = '#C8C4BC'; // granite plaza perimeter curb
    g.beginPath();
    g.moveTo(wx(-8.0), wz(-26.5));
    g.lineTo(wx(-27.0), wz(-25.5));
    g.lineTo(wx(-36.5), wz(-7.5));
    g.lineTo(wx(-31.5), wz(14.5));
    g.lineTo(wx(-14.0), wz(14.5));
    g.lineTo(wx(-8.0), wz(2.0));
    g.closePath();
    g.fill();

    g.fillStyle = '#B25E4B'; // warm Cambridge plaza red brick
    g.beginPath();
    g.moveTo(wx(-8.6), wz(-25.8));
    g.lineTo(wx(-26.4), wz(-24.8));
    g.lineTo(wx(-35.6), wz(-7.5));
    g.lineTo(wx(-30.8), wz(13.8));
    g.lineTo(wx(-14.5), wz(13.8));
    g.lineTo(wx(-8.6), wz(1.8));
    g.closePath();
    g.fill();

    // Subtle concentric granite plaza circle right in front of Out of Town News
    g.strokeStyle = '#D8D3C8';
    g.lineWidth = sc(0.45);
    g.beginPath();
    g.arc(wx(-17.5), wz(-3.5), sc(5.8), 0, Math.PI * 2);
    g.stroke();

    // 5. Protected green Cambridge bike lane along Mass Ave (x = -6.8)
    g.fillStyle = '#3B7E57';
    g.fillRect(wx(-7.6), wz(-62), sc(1.35), sc(76));
    g.fillStyle = '#EAE8E0';
    g.fillRect(wx(-6.22), wz(-62), sc(0.15), sc(76));

    // 6. Crisp Boston zebra crosswalks connecting Harvard Yard <-> Out of Town News Plaza <-> Coop!
    const drawCrosswalk = (x0, z0, x1, z1, widthM = 3.0) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const nx = -dz / len;
      const nz = dx / len;
      g.strokeStyle = '#ECEAE2';
      g.lineWidth = sc(0.46);
      const count = Math.floor(len / 0.96);
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const px = x0 + dx * t;
        const pz = z0 + dz * t;
        g.beginPath();
        g.moveTo(wx(px - nx * widthM * 0.5), wz(pz - nz * widthM * 0.5));
        g.lineTo(wx(px + nx * widthM * 0.5), wz(pz + nz * widthM * 0.5));
        g.stroke();
      }
    };
    drawCrosswalk(-7.8, 3.8, 7.8, 3.8, 3.2);       // Near Mass Ave crossing (by Lehman & MBTA)
    drawCrosswalk(-7.8, -6.5, 7.8, -6.5, 3.0);     // Plaza crossing straight to Out of Town News!
    drawCrosswalk(-7.8, -26.5, 9.5, -26.5, 3.0);   // North plaza crossing (between Lehman & Straus!)
    drawCrosswalk(-26.5, -24.0, -42.5, -31.5, 2.8); // Brattle St crossing to Harvard Coop!
  });

  const groundMat = matLib.create({
    color: '#FFFFFF',
    nightColor: '#72798F',
    map: groundTex,
    roughness: 0.85,
    nightRoughness: 0.26,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, MAP_Z_CENTER);
  ground.receiveShadow = true;
  matLib.bind(ground, groundMat);
  keepSet.add(ground);
  root.add(ground);

  // Raised brick pedestrian plaza curb slab (subtle 0.14m lift around Out of Town News + MBTA + Visitor Booth)
  const plazaPts = [
    [-8.4, -25.8], [-26.4, -24.8], [-35.6, -7.5], [-30.8, 13.8], [-14.5, 13.8], [-8.4, 1.8],
  ];
  const plazaShape = new THREE.Shape();
  plazaPts.forEach(([x, z], i) => (i === 0 ? plazaShape.moveTo(x, -z) : plazaShape.lineTo(x, -z)));
  plazaShape.closePath();
  const plazaGeo = new THREE.ExtrudeGeometry(plazaShape, { depth: 0.14, bevelEnabled: false });
  plazaGeo.rotateX(-Math.PI / 2);
  const plazaSlabMat = matLib.color('#B05B48', { nightColor: '#6D545B', roughness: 0.84, nightRoughness: 0.34 });
  const plazaSlab = new THREE.Mesh(plazaGeo);
  plazaSlab.receiveShadow = true;
  plazaSlab.castShadow = false;
  matLib.bind(plazaSlab, plazaSlabMat);
  root.add(plazaSlab);

  // =========================================================================
  // 2. PROCEDURAL FACADE TEXTURES (TILEABLE BY REAL METERS FOR ANY POLYGON!)
  // =========================================================================
  const ironBlack = matLib.color('#1C2029', { roughness: 0.42, metalness: 0.58 });
  const limestone = matLib.color('#E4DFD4', { nightColor: '#8B909F', roughness: 0.78 });
  const copperGreen = matLib.color('#4D8E77', { nightColor: '#305950', roughness: 0.48, metalness: 0.38 });
  const slateRoof = matLib.color('#383E4A', { nightColor: '#242936', roughness: 0.74 });
  const crimson = matLib.color('#A51C30', { roughness: 0.72 });

  // Build repeatable 1-bay x 1-floor architectural wall tile (repeats seamlessly across any polygon edge!)
  const facadeMatCache = new Map();
  function getArchitecturalWallMat(wallHex, trimHex, role) {
    const key = `${wallHex}_${trimHex}_${role}`;
    if (facadeMatCache.has(key)) return facadeMatCache.get(key);

    const isKiosk = role === 'kiosk' || role === 'visitor' || role === 'headhouse';
    const isGeorgian = role === 'yard' || role === 'wadsworth';
    const isBank = role === 'bank';

    const paint = (g, w, h, em) => {
      g.fillStyle = em ? '#000000' : wallHex;
      g.fillRect(0, 0, w, h);

      if (!em) {
        // Horizontal masonry cornice / belt stripe per floor
        g.fillStyle = trimHex;
        g.fillRect(0, 0, w, isKiosk ? 20 : 14);
        if (!isKiosk) {
          g.fillStyle = 'rgba(20, 15, 12, 0.10)';
          for (let y = 24; y < h; y += 22) g.fillRect(0, y, w, 2);
        }
      }

      // Draw 2 crisp window bays per 512px tile (= 5.2 m real width)
      for (let col = 0; col < 2; col++) {
        const lit = ((col + wallHex.charCodeAt(1)) % 2 === 0) || isKiosk;
        const bx = col * 256;
        const wx = bx + (isKiosk ? 22 : 52);
        const ww = isKiosk ? 212 : 152;
        const wy = isKiosk ? 42 : 56;
        const wh = isKiosk ? 180 : 158;

        if (em) {
          if (lit) {
            g.fillStyle = isKiosk ? '#FFE6AE' : (col === 0 ? '#FFE1A0' : '#D2EDFF');
            g.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
            if (isGeorgian) {
              g.fillStyle = '#181512';
              g.fillRect(wx + ww * 0.48, wy + 5, 4, wh - 10);
              g.fillRect(wx + 5, wy + wh * 0.48, ww - 10, 4);
            }
          }
        } else {
          // Architectural lintel + sill
          g.fillStyle = trimHex;
          g.fillRect(wx - 10, wy - 14, ww + 20, 14);
          g.fillRect(wx - 8, wy + wh + 2, ww + 16, 10);
          // Frame
          g.fillStyle = isBank ? '#EAE5DA' : (isGeorgian ? '#F2EFE6' : '#252B38');
          g.fillRect(wx - 4, wy - 3, ww + 8, wh + 6);
          // Glass
          g.fillStyle = isKiosk ? '#2D4359' : '#283549';
          g.fillRect(wx, wy, ww, wh);
          // Diagonal soft sky sheen
          g.fillStyle = 'rgba(180, 212, 240, 0.20)';
          g.beginPath();
          g.moveTo(wx, wy + wh * 0.6);
          g.lineTo(wx + ww * 0.65, wy);
          g.lineTo(wx + ww * 0.9, wy);
          g.lineTo(wx, wy + wh * 0.85);
          g.closePath();
          g.fill();
          // Mullions
          g.fillStyle = isGeorgian ? '#EFECE4' : '#1E2430';
          g.fillRect(wx + ww * 0.48, wy, 4, wh);
          g.fillRect(wx, wy + wh * 0.48, ww, 4);
        }
      }
    };

    const map = makeCanvasTexture(512, 256, (g, w, h) => paint(g, w, h, false), {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });
    const emMap = makeCanvasTexture(512, 256, (g, w, h) => paint(g, w, h, true), {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });
    const mat = matLib.create({
      color: '#FFFFFF',
      nightColor: '#98A0B8',
      map,
      emissive: '#FFFFFF',
      emissiveMap: emMap,
      dayEmissive: isKiosk ? 0.12 : 0.0,
      nightEmissive: isKiosk ? 1.65 : 1.38,
      roughness: 0.78,
    });
    facadeMatCache.set(key, mat);
    return mat;
  }

  /**
   * Extrude any real OpenStreetMap building footprint with true world-meter window UVs
   * along every angled wall edge + clean parapet & architectural roof!
   */
  function buildPolygonBuilding(b) {
    const pts = b.pts;
    const n = pts.length;
    const h = b.h;
    const floors = Math.max(1, b.floors);
    const yBase = 0.0;

    // 1. Build clean wall BufferGeometry with per-edge real-world UVs (1 tile = 5.2 m wide x 1 storey tall!)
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

      // Outward normal for poly_area > 0 in (x, z): (+dz, 0, -dx) points strictly OUTWARD!
      const nx = dz / edgeLen;
      const nz = -dx / edgeLen;
      const uTiles = Math.max(0.5, Math.round((edgeLen / 5.2) * 2) / 2);

      // Two outward-facing triangles (right-hand cross product = (+dz, 0, -dx)!)
      pos.push(
        x0, yBase, z0,   x1, yBase + h, z1,   x1, yBase, z1,
        x0, yBase, z0,   x0, yBase + h, z0,   x1, yBase + h, z1,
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

    const wallMat = getArchitecturalWallMat(b.wall, b.trim, b.role);
    const wallMesh = new THREE.Mesh(wallGeo);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    matLib.bind(wallMesh, wallMat);
    root.add(wallMesh);

    // 2. Flat architectural parapet cornice cap matching exact polygon footprint!
    const shape = new THREE.Shape();
    pts.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x, -z) : shape.lineTo(x, -z)));
    shape.closePath();

    const capH = b.role === 'kiosk' ? 0.25 : 0.48;
    const capGeo = new THREE.ExtrudeGeometry(shape, { depth: capH, bevelEnabled: false });
    capGeo.rotateX(-Math.PI / 2);
    const capMat = b.roof === 'copper'
      ? copperGreen
      : matLib.color(b.trim, { nightColor: '#5B6275', roughness: 0.78 });
    const capMesh = new THREE.Mesh(capGeo);
    capMesh.position.y = h;
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    matLib.bind(capMesh, capMat);
    root.add(capMesh);

    // 3. Distinctive real Harvard Square roof silhouettes!
    const minx = Math.min(...pts.map((p) => p[0]));
    const maxx = Math.max(...pts.map((p) => p[0]));
    const minz = Math.min(...pts.map((p) => p[1]));
    const maxz = Math.max(...pts.map((p) => p[1]));
    const bw = maxx - minx;
    const bd = maxz - minz;
    const midX = (minx + maxx) * 0.5;
    const midZ = (minz + maxz) * 0.5;

    if (b.role === 'kiosk' || b.role === 'visitor') {
      // Iconic oxidized green-copper hipped pyramid/pagoda roof of Out of Town News & Visitor Info!
      const roofH = b.role === 'kiosk' ? 2.4 : 1.7;
      const pyrGeo = new THREE.ConeGeometry(Math.min(bw, bd) * 0.68, roofH, b.role === 'visitor' ? 8 : 6);
      const pyr = new THREE.Mesh(pyrGeo);
      pyr.scale.set(bw / Math.min(bw, bd) * 0.92, 1, bd / Math.min(bw, bd) * 0.92);
      pyr.position.set(midX, h + capH + roofH * 0.5, midZ);
      pyr.castShadow = true;
      matLib.bind(pyr, copperGreen);
      root.add(pyr);
      // Rooftop lantern finial
      addCyl(root, 0.22, 0.34, 0.75, 8, limestone, midX, h + capH + roofH + 0.25, midZ);
    } else if (b.role === 'headhouse') {
      // Modern curved glass & steel MBTA Harvard Station entrance canopy!
      const canopyMat = matLib.create({
        color: '#5C82A0', emissive: '#D6ECFF', dayEmissive: 0.1, nightEmissive: 0.95, roughness: 0.22,
      });
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(bd * 0.38, bd * 0.38, bw * 0.9, 14, 1, false, 0, Math.PI));
      arch.rotation.z = Math.PI / 2;
      arch.position.set(midX, h + 0.1, midZ);
      arch.castShadow = true;
      matLib.bind(arch, canopyMat);
      root.add(arch);
    } else if (b.roof === 'hip') {
      // Classic Harvard Yard Georgian slate pitched roof + brick chimneys!
      const roofH = Math.min(3.6, Math.min(bw, bd) * 0.18 + 1.4);
      const rGeo = new THREE.CylinderGeometry(Math.min(bw, bd) * 0.28, Math.min(bw, bd) * 0.62, roofH, 4);
      rGeo.rotateY(Math.PI / 4);
      const rMesh = new THREE.Mesh(rGeo);
      rMesh.scale.set((bw / Math.min(bw, bd)) * 0.84, 1, (bd / Math.min(bw, bd)) * 0.84);
      rMesh.position.set(midX, h + capH + roofH * 0.5, midZ);
      rMesh.castShadow = true;
      matLib.bind(rMesh, slateRoof);
      root.add(rMesh);

      const brickSolid = matLib.color(b.wall, { nightColor: '#663E3B', roughness: 0.86 });
      addBox(root, 1.1, 3.2, 1.4, brickSolid, midX, h + capH + roofH * 0.65, midZ - bd * 0.22);
      addBox(root, 1.1, 3.2, 1.4, brickSolid, midX, h + capH + roofH * 0.65, midZ + bd * 0.22);
    } else if (b.label && b.label.includes('First Parish')) {
      // Historic white spire of First Parish in Cambridge rising cleanly at the north end of Harvard Square!
      addBox(root, 4.2, 7.0, 4.2, limestone, midX + 6, h + 3.5, midZ + 6);
      const sp = new THREE.Mesh(new THREE.ConeGeometry(2.0, 9.5, 8));
      sp.position.set(midX + 6, h + 11.5, midZ + 6);
      sp.castShadow = true;
      matLib.bind(sp, limestone);
      root.add(sp);
    }
  }

  // Instantiate ALL 26 real OpenStreetMap Harvard Square buildings!
  for (const b of HARVARD_SQ_BUILDINGS) {
    buildPolygonBuilding(b);
  }

  // =========================================================================
  // 3. REAL-WORLD HARVARD SQUARE MBTA (T) ROUNDELS, YARD FENCE & STREETLAMPS
  // =========================================================================
  // Iconic upright MBTA Red Line "(T)" Roundel Poles at the real subway plaza entrances!
  const tSignTex = makeCanvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#FAF9F5';
    g.beginPath(); g.arc(w / 2, h / 2, 240, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#181A22'; g.lineWidth = 28; g.stroke();
    g.fillStyle = '#181A22';
    g.fillRect(w / 2 - 140, h / 2 - 125, 280, 56);
    g.fillRect(w / 2 - 32, h / 2 - 70, 64, 210);
  });
  const tSignMat = matLib.create({
    color: '#FFFFFF', map: tSignTex, emissive: '#FFFFFF', emissiveMap: tSignTex,
    dayEmissive: 0.15, nightEmissive: 1.65,
  });

  for (const [tx, tz] of [[-9.2, -4.8], [-15.8, 2.5], [7.8, -4.8]]) {
    addCyl(root, 0.08, 0.10, 4.6, 8, ironBlack, tx, 2.4, tz);
    addCyl(root, 0.11, 0.11, 0.55, 8, matLib.color('#DA291C'), tx, 3.6, tz);
    addCyl(root, 0.65, 0.65, 0.14, 24, ironBlack, tx, 4.72, tz, Math.PI / 2, 0, 0);
    for (const [dz, ry] of [[0.08, 0], [-0.08, Math.PI]]) {
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.61, 24));
      face.position.set(tx, 4.72, tz + dz);
      face.rotation.y = ry;
      matLib.bind(face, tSignMat);
      GLOW.push(face);
      keepSet.add(face);
      root.add(face);
    }
  }

  // Real Harvard Yard Red-Brick Perimeter Wall & Wrought-Iron Fence along Mass Ave (+X edge!)
  const yardBrick = matLib.color('#9F4436', { nightColor: '#663C39', roughness: 0.86 });
  for (let z = 24; z >= -72; z -= 5.0) {
    const wallX = z < -32 ? 12.2 : 8.4;
    // Leave clean Yard Gate openings at z ≈ -32 (between Lehman & Straus!) and z ≈ +16
    if ((z < -28 && z > -38) || (z > 13 && z < 19)) continue;
    addBox(root, 0.62, 2.7, 0.62, yardBrick, wallX, 1.35, z);
    addBox(root, 0.78, 0.22, 0.78, limestone, wallX, 2.78, z);
    addBox(root, 0.42, 0.82, 4.6, yardBrick, wallX, 0.41, z - 2.5);
    addBox(root, 0.08, 0.08, 4.6, ironBlack, wallX, 2.42, z - 2.5);
    for (let fz = 0.5; fz < 4.4; fz += 0.55) {
      addCyl(root, 0.024, 0.024, 1.6, 5, ironBlack, wallX, 1.62, z - fz);
    }
  }

  // Classic Cambridge Black Fluted Streetlamps & Autumn Harvard Square Trees
  const lampGlobe = matLib.create({ color: '#FFF6D8', emissive: '#FFE29A', dayEmissive: 0.05, nightEmissive: 2.3 });
  for (let z = 14; z >= -52; z -= 11) {
    for (const lx of [-8.2, 7.6]) {
      addCyl(root, 0.12, 0.18, 0.65, 8, ironBlack, lx, 0.32, z);
      addCyl(root, 0.065, 0.095, 4.6, 8, ironBlack, lx, 2.8, z);
      addBox(root, 0.42, 0.50, 0.42, lampGlobe, lx, 5.3, z, 0, 0, 0, { glow: true, cast: false });
      addBox(root, 0.52, 0.12, 0.52, ironBlack, lx, 5.6, z);
    }
  }

  const trunkMat = matLib.color('#523E30', { roughness: 0.9 });
  const leafPal = [
    matLib.color('#BF3E2E', { nightColor: '#5C272C' }),
    matLib.color('#D98F2E', { nightColor: '#6D4B2B' }),
    matLib.color('#4E7A45', { nightColor: '#25402E' }),
  ];
  // Real tree clusters around the plaza & inside Harvard Yard edge!
  const sqTrees = [
    [-12.5, -2.5, 0], [-25.5, -5.5, 1], [-18.0, 9.5, 2], [-31.0, -19.5, 0],
    [11.5, -33.0, 1], [15.5, 18.0, 2], [16.5, -36.5, 0], [-28.0, -35.0, 1],
  ];
  for (const [tx, tz, idx] of sqTrees) {
    const g = new THREE.Group();
    g.position.set(tx, 0.14, tz);
    root.add(g);
    addCyl(g, 0.14, 0.20, 2.8, 7, trunkMat, 0, 1.4, 0);
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 1));
    s.position.set(0, 3.8, 0); s.scale.set(1.15, 0.9, 1.15); s.castShadow = s.receiveShadow = true;
    matLib.bind(s, leafPal[idx]); g.add(s);
  }

  // =========================================================================
  // 4. 4D ANIMATED HARVARD CRIMSON SHUTTLE + SWAP "THE CRIMSON" BOXES
  // =========================================================================
  const shuttle = new THREE.Group();
  shuttle.userData.noMerge = true;
  keepSet.add(shuttle);
  const busWhite = matLib.color('#F2F0EB', { nightColor: '#A0A6B8', roughness: 0.35 });
  const busWin = matLib.create({ color: '#2B3A50', emissive: '#FFE4A4', dayEmissive: 0.05, nightEmissive: 1.65 });
  const busHead = matLib.create({ color: '#FFF7D6', emissive: '#FFF0B8', dayEmissive: 0.3, nightEmissive: 2.5 });
  const busTail = matLib.create({ color: '#E82E26', emissive: '#FF3628', dayEmissive: 0.3, nightEmissive: 2.2 });

  addBox(shuttle, 2.45, 2.65, 9.4, busWhite, 0, 1.72, 0, 0, 0, 0, { noMerge: true });
  addBox(shuttle, 2.50, 0.65, 9.44, crimson, 0, 1.05, 0, 0, 0, 0, { noMerge: true });
  addBox(shuttle, 2.51, 0.95, 7.8, busWin, 0, 2.15, -0.1, 0, 0, 0, { noMerge: true, glow: true, cast: false });
  for (const wx of [-1.2, 1.2]) {
    for (const wz of [-2.8, 2.8]) {
      addCyl(shuttle, 0.44, 0.44, 0.28, 12, ironBlack, wx, 0.44, wz, 0, 0, Math.PI / 2, { noMerge: true });
    }
  }
  addBox(shuttle, 0.42, 0.22, 0.1, busHead, -0.85, 0.92, 4.72, 0, 0, 0, { noMerge: true, glow: true, cast: false });
  addBox(shuttle, 0.42, 0.22, 0.1, busHead, 0.85, 0.92, 4.72, 0, 0, 0, { noMerge: true, glow: true, cast: false });
  addBox(shuttle, 0.42, 0.22, 0.1, busTail, -0.85, 0.92, -4.72, 0, 0, 0, { noMerge: true, glow: true, cast: false });
  addBox(shuttle, 0.42, 0.22, 0.1, busTail, 0.85, 0.92, -4.72, 0, 0, 0, { noMerge: true, glow: true, cast: false });
  shuttle.position.set(2.8, 0, -24);
  root.add(shuttle);

  // 5 Permanent Static "THE CRIMSON" Newspaper Boxes fixed along real Harvard Square curbs (NEVER move or scale!)
  const paperTex = makeCanvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#F2EFE6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#A51C30'; g.fillRect(0, 0, w, 64);
    g.fillStyle = '#FAF8F2'; g.font = 'bold 30px Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('THE CRIMSON', w / 2, 34);
    g.fillStyle = '#2B2F3A';
    for (let y = 90; y < 220; y += 26) g.fillRect(24, y, w - 48, 12);
  });
  const paperMat = matLib.create({ color: '#FFFFFF', map: paperTex, roughness: 0.6 });
  const fixedBoxSpots = [
    [-8.6,  -5.5,  Math.PI / 2],
    [-8.6,  -4.4,  Math.PI / 2],
    [-8.6,  -3.3,  Math.PI / 2],
    [ 7.2,  -7.8, -Math.PI / 2],
    [ 7.2,  -6.7, -Math.PI / 2],
  ];
  const staticSqCircles = [];
  for (const [bx, bz, ry] of fixedBoxSpots) {
    const g = new THREE.Group();
    g.position.set(bx, 0.14, bz);
    g.rotation.y = ry;
    addBox(g, 0.48, 0.12, 0.46, ironBlack, 0, 0.06, 0);
    addBox(g, 0.52, 0.82, 0.44, crimson, 0, 0.53, 0);
    addBox(g, 0.42, 0.42, 0.04, paperMat, 0, 0.66, 0.22);
    root.add(g);
    staticSqCircles.push({ x: bx, z: bz, r: 0.48 });
  }
  for (let z = 14; z >= -52; z -= 11) {
    staticSqCircles.push({ x: -8.2, z, r: 0.34 });
    staticSqCircles.push({ x:  7.6, z, r: 0.34 });
  }

  // =========================================================================
  // 5. RAIN & LIGHTING RIG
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
    x: (rng() - 0.5) * 48,
    y0: rng() * 24,
    z: 18 - rng() * 82,
    rotY: rng() * Math.PI,
    speedMul: 1 + Math.floor(rng() * 2),
  }));
  const _dummy = new THREE.Object3D();

  const ambLight = new THREE.AmbientLight('#FFFFFF', 2.08);
  scene.add(ambLight);

  const sunLight = new THREE.DirectionalLight('#FFF5E4', 1.12);
  sunLight.position.set(-22, 22, 24);
  sunLight.target.position.set(0, 0, -18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -48;
  sunLight.shadow.camera.right = 48;
  sunLight.shadow.camera.top = 48;
  sunLight.shadow.camera.bottom = -48;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 160;
  sunLight.shadow.bias = -0.0006;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight, sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#D0E2FF', '#7A6E66', 0);
  scene.add(hemiLight);

  const nightPoints = [
    new THREE.PointLight('#FFCC80', 0, 28, 1.5),
    new THREE.PointLight('#FF8866', 0, 30, 1.5),
    new THREE.PointLight('#FFCC80', 0, 28, 1.5),
    new THREE.PointLight('#FF8870', 0, 34, 1.4),
  ];
  nightPoints[0].position.set(-14, 5.5, -14);
  nightPoints[1].position.set(-18, 5.5, 4);
  nightPoints[2].position.set(6.5, 5.5, -12);
  nightPoints[3].position.set(-8, 10.5, -52);
  nightPoints.forEach((p) => scene.add(p));

  mergeStaticMeshes(root, matLib, keepSet);

  function setLighting(style, timeOfDay) {
    const isNight = timeOfDay === 'night';
    const isInk = style === 'ink';
    if (isNight) {
      ambLight.color.set('#5868A6');
      ambLight.intensity = isInk ? 0.92 : 0.56;
      sunLight.color.set('#96B0EC');
      sunLight.intensity = isInk ? 0.68 : 0.85;
      hemiLight.color.set('#3A4D80');
      hemiLight.groundColor.set('#222436');
      hemiLight.intensity = isInk ? 0.0 : 0.45;
      nightPoints.forEach((p) => { p.intensity = isInk ? 20 : 30; });
    } else {
      ambLight.color.set('#FFFFFF');
      ambLight.intensity = isInk ? 2.12 : 0.72;
      sunLight.color.set('#FFF5E4');
      sunLight.intensity = isInk ? 1.0 : 2.35;
      hemiLight.color.set('#CFE6FF');
      hemiLight.groundColor.set('#7C746C');
      hemiLight.intensity = isInk ? 0.0 : 0.65;
      nightPoints.forEach((p) => { p.intensity = 0; });
    }
    rainMesh.visible = isNight;
  }

  function update(tNorm, lay = 0, cs = 1.0, opts = {}) {
    const u = ((tNorm % 1) + 1) % 1;
    const isNight = !!opts.isNight;

    // Harvard Crimson Shuttle glides north along real Mass Ave!
    shuttle.position.z = -12 - ((u * 46) % 46);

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

  const obstacles = {
    polys: HARVARD_SQ_BUILDINGS.map((b) => ({
      minx: b.minx, maxx: b.maxx, minz: b.minz, maxz: b.maxz, pts: b.pts,
    })),
    circles: [...sqTrees.map(([tx, tz]) => ({ x: tx, z: tz, r: 0.65 })), ...staticSqCircles],
  };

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
