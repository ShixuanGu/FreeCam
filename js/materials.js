import * as THREE from '../vendor/three.module.min.js';

// Deterministic Mulberry32 PRNG so every render/frame/crowd layout is 100% reproducible
export function createRNG(seed = 20261210) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// High-anisotropy canvas texture helper (drawn in code for crisp lettering & facades)
export function makeCanvasTexture(w, h, paint, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  paint(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 16;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  } else if (opts.wrapS || opts.wrapT) {
    tex.wrapS = opts.wrapS ?? THREE.ClampToEdgeWrapping;
    tex.wrapT = opts.wrapT ?? THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

// Two-tone cel shading gradient ramp (cool slight-blue shadow tint like Japanese illustration)
function createToonRamp() {
  const data = new Uint8Array([
    148, 152, 174, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dual-mode Material Manager:
 * Every material registered here maintains both an Ink/Toon material and a Realistic PBR material,
 * plus day/night emissive presets so switching visual style or time-of-day is instantaneous.
 */
export class MaterialLibrary {
  constructor() {
    this.ramp = createToonRamp();
    this.entries = [];
    this.cache = new Map();
    this.meshes = [];
    this.style = 'ink';   // 'ink' | 'realistic'
    this.timeOfDay = 'day'; // 'day' | 'night'
  }

  /**
   * Create or retrieve a dual-mode material descriptor.
   * Returns a proxy reference `{ id, toon, pbr, opts }` — pass `get(desc)` or use `bindMesh(mesh, desc)`.
   */
  create(opts = {}) {
    const color = opts.color ?? '#cccccc';
    const key = opts.cacheKey ?? (opts.map || opts.emissiveMap ? null : JSON.stringify(opts));
    if (key && this.cache.has(key)) return this.cache.get(key);

    const side = opts.side ?? THREE.FrontSide;
    const transparent = !!opts.transparent;
    const opacity = opts.opacity ?? 1.0;

    // Toon material for Japanese ink illustration mode
    let toon;
    if (opts.unlit) {
      toon = new THREE.MeshBasicMaterial({
        color,
        map: opts.map ?? null,
        side,
        transparent,
        opacity,
      });
    } else {
      toon = new THREE.MeshToonMaterial({
        color,
        map: opts.map ?? null,
        gradientMap: this.ramp,
        emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
        emissiveMap: opts.emissiveMap ?? null,
        emissiveIntensity: opts.dayEmissive ?? 0,
        side,
        transparent,
        opacity,
      });
    }

    // Physically based material for Realistic 3D mode
    let pbr;
    if (opts.unlit) {
      pbr = new THREE.MeshBasicMaterial({
        color,
        map: opts.map ?? null,
        side,
        transparent,
        opacity,
      });
    } else {
      pbr = new THREE.MeshStandardMaterial({
        color,
        map: opts.map ?? null,
        roughness: opts.roughness ?? 0.78,
        metalness: opts.metalness ?? 0.05,
        emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
        emissiveMap: opts.emissiveMap ?? null,
        emissiveIntensity: opts.dayEmissive ?? 0,
        side,
        transparent,
        opacity,
      });
    }

    const entry = {
      id: this.entries.length,
      toon,
      pbr,
      opts,
      dayEmissive: opts.dayEmissive ?? 0,
      nightEmissive: opts.nightEmissive ?? opts.dayEmissive ?? 0,
      dayColor: new THREE.Color(color),
      nightColor: opts.nightColor ? new THREE.Color(opts.nightColor) : null,
      roughnessDay: opts.roughness ?? 0.78,
      roughnessNight: opts.nightRoughness ?? opts.roughness ?? 0.78,
    };

    this.entries.push(entry);
    if (key) this.cache.set(key, entry);
    this._syncEntry(entry);
    return entry;
  }

  color(hex, extra = {}) {
    return this.create({ color: hex, ...extra });
  }

  currentMaterial(entry) {
    return this.style === 'ink' ? entry.toon : entry.pbr;
  }

  bind(mesh, entry) {
    mesh.material = this.currentMaterial(entry);
    mesh.userData.matEntry = entry;
    this.meshes.push(mesh);
    return mesh;
  }

  _syncEntry(entry) {
    const isNight = this.timeOfDay === 'night';
    const ei = isNight ? entry.nightEmissive : entry.dayEmissive;
    if ('emissiveIntensity' in entry.toon) {
      entry.toon.emissiveIntensity = ei;
    }
    if ('emissiveIntensity' in entry.pbr) {
      entry.pbr.emissiveIntensity = ei;
      entry.pbr.roughness = isNight ? entry.roughnessNight : entry.roughnessDay;
    }
    if (entry.nightColor) {
      const col = isNight ? entry.nightColor : entry.dayColor;
      entry.toon.color.copy(col);
      entry.pbr.color.copy(col);
    }
  }

  setStyle(style) {
    if (this.style === style) return;
    this.style = style;
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      const entry = m.userData.matEntry;
      if (entry) m.material = this.currentMaterial(entry);
    }
  }

  setTimeOfDay(timeOfDay) {
    if (this.timeOfDay === timeOfDay) return;
    this.timeOfDay = timeOfDay;
    for (let i = 0; i < this.entries.length; i++) {
      this._syncEntry(this.entries[i]);
    }
  }
}

/**
 * Pure-Three static geometry merger grouped by MaterialLibrary entry.
 * Turns thousands of static architectural meshes into ~40 draw calls for 60fps interactive performance.
 */
export function mergeStaticMeshes(root, matLib, keepSet) {
  root.updateMatrixWorld(true);

  const isKept = (obj) => {
    let cur = obj;
    while (cur) {
      if (keepSet.has(cur) || cur.userData?.noMerge) return true;
      cur = cur.parent;
    }
    return false;
  };

  const buckets = new Map(); // key -> { entry, castShadow, receiveShadow, items: [{geo, mat}] }
  const toRemove = [];

  root.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh) return;
    if (isKept(obj)) return;
    const entry = obj.userData?.matEntry;
    if (!entry) return;

    const bKey = `${entry.id}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}`;
    if (!buckets.has(bKey)) {
      buckets.set(bKey, {
        entry,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        items: [],
      });
    }
    buckets.get(bKey).items.push({ geo: obj.geometry, worldMatrix: obj.matrixWorld.clone() });
    toRemove.push(obj);
  });

  // Clean up original individual meshes from their parents
  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }
  // Remove dropped meshes from matLib tracking array
  const dropSet = new Set(toRemove);
  matLib.meshes = matLib.meshes.filter((m) => !dropSet.has(m));

  const mergedGroup = new THREE.Group();
  mergedGroup.name = 'MergedStaticStreet';

  for (const bucket of buckets.values()) {
    const mergedGeo = mergeGeometryList(bucket.items);
    if (!mergedGeo) continue;
    const mesh = new THREE.Mesh(mergedGeo);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    matLib.bind(mesh, bucket.entry);
    mergedGroup.add(mesh);
  }

  root.add(mergedGroup);
  return mergedGroup;
}

function mergeGeometryList(items) {
  let totalVerts = 0;
  const prepared = [];

  for (const { geo, worldMatrix } of items) {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
    nonIdx.applyMatrix4(worldMatrix);
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    const pos = nonIdx.attributes.position;
    if (!pos) continue;
    const count = pos.count;
    const nrm = nonIdx.attributes.normal;
    const uv = nonIdx.attributes.uv;
    prepared.push({ pos, nrm, uv, count, nonIdx });
    totalVerts += count;
  }

  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const p of prepared) {
    positions.set(p.pos.array, offset * 3);
    normals.set(p.nrm.array, offset * 3);
    if (p.uv) {
      uvs.set(p.uv.array, offset * 2);
    }
    offset += p.count;
    p.nonIdx.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}
