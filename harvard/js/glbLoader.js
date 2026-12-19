/**
 * js/glbLoader.js — Zero-Dependency Full glTF 2.0 (.glb) Parser & GPU Memory Disposal Helpers.
 *
 * Supports:
 *  - Smooth vertex normals, UV0/UV1, vertex colors (COLOR_0), node transforms (TRS + matrix),
 *    indexed & non-indexed meshes.
 *  - FULL embedded glTF 2.0 PBR textures (`images` + `textures` + `samplers`):
 *      • `baseColorTexture` (sRGB)
 *      • `normalTexture` (linear + normalScale)
 *      • `metallicRoughnessTexture` (linear)
 *      • `occlusionTexture` (linear + aoMapIntensity)
 *      • `emissiveTexture` (sRGB + emissiveFactor)
 *      • `alphaMode` ("OPAQUE" | "MASK" | "BLEND") & physical reflective glass!
 *  - Clean GPU disposal of all BufferGeometries, owned Materials, and embedded Textures on LRU eviction!
 */

import * as THREE from "../vendor/three.module.min.js";
import { applyMacroWeathering, classifyWeatheringKind } from "./macroWeathering.js";

function _decodeGltfImage(arrayBuffer, binOffset, imgDef, gltf, onTextureLoaded) {
  let blob = null;
  if (imgDef.bufferView !== undefined) {
    const bv = gltf.bufferViews[imgDef.bufferView];
    const start = binOffset + (bv.byteOffset || 0);
    const slice = arrayBuffer.slice(start, start + bv.byteLength);
    blob = new Blob([slice], { type: imgDef.mimeType || "image/png" });
  } else if (imgDef.uri && imgDef.uri.startsWith("data:")) {
    const parts = imgDef.uri.split(",");
    const mime = parts[0].match(/:(.*?);/)?.[1] || "image/png";
    const bin = atob(parts[1]);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    blob = new Blob([u8], { type: mime });
  }
  if (!blob) return null;

  const tex = new THREE.Texture();
  tex.flipY = false; // glTF 2.0 UV convention!
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const notifyLoaded = () => {
    tex.needsUpdate = true;
    if (typeof onTextureLoaded === "function") {
      try { onTextureLoaded(tex); } catch (_) {}
    }
  };

  if (typeof createImageBitmap === "function") {
    // Off-main-thread worker decode -> eliminates frame stutters when streaming HD GLBs!
    createImageBitmap(blob).then((bmp) => {
      tex.image = bmp;
      notifyLoaded();
    }).catch(() => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { tex.image = img; notifyLoaded(); URL.revokeObjectURL(url); };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    });
  } else {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      tex.image = img;
      notifyLoaded();
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }
  return tex;
}

function _applyNodeTransform(obj, nodeDef) {
  if (!nodeDef) return;
  if (Array.isArray(nodeDef.matrix) && nodeDef.matrix.length === 16) {
    const m = new THREE.Matrix4().fromArray(nodeDef.matrix);
    m.decompose(obj.position, obj.quaternion, obj.scale);
  } else {
    if (Array.isArray(nodeDef.translation)) obj.position.fromArray(nodeDef.translation);
    if (Array.isArray(nodeDef.rotation)) obj.quaternion.fromArray(nodeDef.rotation);
    if (Array.isArray(nodeDef.scale)) obj.scale.fromArray(nodeDef.scale);
  }
}

const _PAD_MESH_RE = /(^|_)(pad|plz_pad|ground_base|sea_pad|sw_pad)$/i;

/**
 * Lightweight runtime safety-net merger for unmerged static GLBs (>400 static meshes, zero joints).
 * Preserves exact materials, UVs, normals, vertex colors, negative-determinant winding, and disposal metadata.
 */
export function mergeStaticPrimitivesByMaterial(rootGroup, minMeshThreshold = 400) {
  if (!rootGroup) return 0;
  rootGroup.updateMatrixWorld(true);

  const staticMeshes = [];
  let hasMovingOrMeta = false;
  rootGroup.traverse((obj) => {
    if (obj.userData?.joint) { hasMovingOrMeta = true; return; }
    if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes?.position) return;
    if (obj.userData?.isMovingPart || obj.geometry.attributes.aCityMeta) {
      hasMovingOrMeta = true;
      return;
    }
    if (Array.isArray(obj.material)) return;
    if (_PAD_MESH_RE.test(obj.name || "")) return;
    staticMeshes.push(obj);
  });

  if (hasMovingOrMeta || staticMeshes.length <= minMeshThreshold) return 0;

  const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
  const buckets = new Map();
  const tmpMat = new THREE.Matrix4();
  const tmpNrmMat = new THREE.Matrix3();
  const tmpV = new THREE.Vector3();

  for (const mesh of staticMeshes) {
    const geom = mesh.geometry;
    const pos = geom.attributes.position;
    const nrm = geom.attributes.normal || null;
    const uv0 = geom.attributes.uv || null;
    const uv1 = geom.attributes.uv1 || null;
    const col = geom.attributes.color || null;
    const colSize = col ? col.itemSize : 0;
    const key = `${mesh.material.uuid}|${nrm ? 1 : 0}|${uv0 ? 1 : 0}|${uv1 ? 1 : 0}|${colSize}`;

    let b = buckets.get(key);
    if (!b) {
      b = {
        mat: mesh.material,
        ownsMaterial: Boolean(mesh.userData?.ownsMaterial),
        materialName: mesh.userData?.materialName || "merged",
        castShadow: false,
        receiveShadow: false,
        hasNrm: Boolean(nrm),
        hasUV0: Boolean(uv0),
        hasUV1: Boolean(uv1),
        colSize,
        vertCount: 0,
        idxCount: 0,
        items: [],
      };
      buckets.set(key, b);
    }
    const vc = pos.count;
    const ic = geom.index ? geom.index.count : vc;
    if (ic < 3) continue;
    b.vertCount += vc;
    b.idxCount += ic;
    b.castShadow = b.castShadow || mesh.castShadow;
    b.receiveShadow = b.receiveShadow || mesh.receiveShadow;
    b.items.push(mesh);
  }

  const mergedHolder = new THREE.Group();
  mergedHolder.name = "runtime_merged_static";
  const oldGeoms = new Set();

  for (const b of buckets.values()) {
    if (b.items.length === 0 || b.vertCount === 0) continue;
    const posOut = new Float32Array(b.vertCount * 3);
    const nrmOut = b.hasNrm ? new Float32Array(b.vertCount * 3) : null;
    const uv0Out = b.hasUV0 ? new Float32Array(b.vertCount * 2) : null;
    const uv1Out = b.hasUV1 ? new Float32Array(b.vertCount * 2) : null;
    const colOut = b.colSize ? new Float32Array(b.vertCount * b.colSize) : null;
    const idxOut = b.vertCount > 65535 ? new Uint32Array(b.idxCount) : new Uint16Array(b.idxCount);

    let vCursor = 0;
    let iCursor = 0;
    for (const mesh of b.items) {
      const geom = mesh.geometry;
      oldGeoms.add(geom);
      const pos = geom.attributes.position;
      const nrm = geom.attributes.normal;
      const uv0 = geom.attributes.uv;
      const uv1 = geom.attributes.uv1;
      const col = geom.attributes.color;
      const vc = pos.count;

      tmpMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      const det = tmpMat.determinant();
      const flip = det < 0;
      if (nrmOut && nrm) tmpNrmMat.getNormalMatrix(tmpMat);

      for (let i = 0; i < vc; i++) {
        const o3 = (vCursor + i) * 3;
        tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(tmpMat);
        posOut[o3] = tmpV.x;
        posOut[o3 + 1] = tmpV.y;
        posOut[o3 + 2] = tmpV.z;

        if (nrmOut && nrm) {
          tmpV.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).applyMatrix3(tmpNrmMat).normalize();
          nrmOut[o3] = tmpV.x;
          nrmOut[o3 + 1] = tmpV.y;
          nrmOut[o3 + 2] = tmpV.z;
        }
        if (uv0Out && uv0) {
          const o2 = (vCursor + i) * 2;
          uv0Out[o2] = uv0.getX(i);
          uv0Out[o2 + 1] = uv0.getY(i);
        }
        if (uv1Out && uv1) {
          const o2 = (vCursor + i) * 2;
          uv1Out[o2] = uv1.getX(i);
          uv1Out[o2 + 1] = uv1.getY(i);
        }
        if (colOut && col) {
          const oc = (vCursor + i) * b.colSize;
          colOut[oc] = col.getX(i);
          colOut[oc + 1] = col.getY(i);
          colOut[oc + 2] = col.getZ(i);
          if (b.colSize === 4) colOut[oc + 3] = col.getW(i);
        }
      }

      const idx = geom.index;
      const ic = idx ? idx.count : vc;
      const triEnd = ic - (ic % 3);
      for (let t = 0; t < triEnd; t += 3) {
        const i0 = vCursor + (idx ? idx.getX(t) : t);
        const i1 = vCursor + (idx ? idx.getX(t + 1) : t + 1);
        const i2 = vCursor + (idx ? idx.getX(t + 2) : t + 2);
        idxOut[iCursor++] = i0;
        idxOut[iCursor++] = flip ? i2 : i1;
        idxOut[iCursor++] = flip ? i1 : i2;
      }
      vCursor += vc;
    }

    const mg = new THREE.BufferGeometry();
    mg.setAttribute("position", new THREE.BufferAttribute(posOut, 3));
    if (nrmOut) mg.setAttribute("normal", new THREE.BufferAttribute(nrmOut, 3));
    if (uv0Out) mg.setAttribute("uv", new THREE.BufferAttribute(uv0Out, 2));
    if (uv1Out) mg.setAttribute("uv1", new THREE.BufferAttribute(uv1Out, 2));
    if (colOut) mg.setAttribute("color", new THREE.BufferAttribute(colOut, b.colSize));
    mg.setIndex(new THREE.BufferAttribute(idxOut.subarray(0, iCursor), 1));
    mg.computeBoundingBox();
    mg.computeBoundingSphere();

    const isGlassMat = Boolean(b.mat.transparent && b.mat.opacity <= 0.85);
    const mergedMesh = new THREE.Mesh(mg, b.mat);
    mergedMesh.castShadow = !isGlassMat && (mg.boundingSphere?.radius ?? 0) >= 0.55;
    mergedMesh.receiveShadow = true;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.updateMatrix();
    mergedMesh.userData.ownsMaterial = b.ownsMaterial;
    mergedMesh.userData.materialName = b.materialName;
    mergedHolder.add(mergedMesh);
  }

  for (const m of staticMeshes) {
    if (m.parent) m.parent.remove(m);
  }
  for (const g of oldGeoms) g.dispose();

  // Prune empty intermediate groups
  const pruneEmpty = (obj) => {
    for (let i = obj.children.length - 1; i >= 0; i--) {
      const ch = obj.children[i];
      pruneEmpty(ch);
      if (!ch.isMesh && ch.children.length === 0 && !ch.userData?.joint) {
        obj.remove(ch);
      }
    }
  };
  pruneEmpty(rootGroup);

  mergedHolder.matrixAutoUpdate = false;
  mergedHolder.updateMatrix();
  rootGroup.add(mergedHolder);
  return staticMeshes.length;
}

export function parseGLBToThreeGroup(arrayBuffer, resolveMaterialFn, onTextureLoaded) {
  const dv = new DataView(arrayBuffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error("Invalid GLB magic header");

  let offset = 12;
  let gltf = null;
  let binOffset = 0;
  let binLength = 0;

  while (offset + 8 <= arrayBuffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    if (chunkType === 0x4e4f534a) {
      const jsonStr = new TextDecoder("utf-8").decode(new Uint8Array(arrayBuffer, offset, chunkLen));
      gltf = JSON.parse(jsonStr);
    } else if (chunkType === 0x004e4942) {
      binOffset = offset;
      binLength = chunkLen;
    }
    offset += chunkLen;
  }
  if (!gltf || !binLength) throw new Error("Incomplete GLB chunks");

  const getAccessorArray = (accIdx) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const compSize = acc.type === "VEC4" ? 4 : (acc.type === "VEC3" ? 3 : (acc.type === "VEC2" ? 2 : 1));
    const byteStride = bv.byteStride || 0;
    const elemBytes = acc.componentType === 5126 ? 4 : (acc.componentType === 5125 ? 4 : (acc.componentType === 5123 ? 2 : 1));
    const start = binOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const len = acc.count * compSize;

    // Fast contiguous slice
    if (!byteStride || byteStride === compSize * elemBytes) {
      if (acc.componentType === 5126) return new Float32Array(arrayBuffer.slice(start, start + len * 4));
      if (acc.componentType === 5125) return new Uint32Array(arrayBuffer.slice(start, start + len * 4));
      if (acc.componentType === 5123) return new Uint16Array(arrayBuffer.slice(start, start + len * 2));
      if (acc.componentType === 5121) return new Uint8Array(arrayBuffer.slice(start, start + len));
    } else {
      // Interleaved bufferView stride unpacking (Blender & external glTF exporters!)
      const out = acc.componentType === 5126 ? new Float32Array(len) : (acc.componentType === 5123 ? new Uint16Array(len) : new Uint32Array(len));
      for (let i = 0; i < acc.count; i++) {
        const base = start + i * byteStride;
        for (let c = 0; c < compSize; c++) {
          const p = base + c * elemBytes;
          if (acc.componentType === 5126) out[i * compSize + c] = dv.getFloat32(p, true);
          else if (acc.componentType === 5123) out[i * compSize + c] = dv.getUint16(p, true);
          else out[i * compSize + c] = dv.getUint32(p, true);
        }
      }
      return out;
    }
    throw new Error(`Unsupported accessor componentType ${acc.componentType}`);
  };

  // Decode embedded glTF textures on demand (cached per image index + colorSpace)
  const decodedTextures = new Map();
  const ownedTextures = [];
  const getTexture = (texInfo, isSRGB = false) => {
    if (!texInfo || texInfo.index === undefined) return null;
    const tdef = (gltf.textures || [])[texInfo.index];
    if (!tdef || tdef.source === undefined) return null;
    const xform = texInfo.extensions?.KHR_texture_transform;
    const xKey = xform ? `_${(xform.scale || [1, 1]).join(",")}_${(xform.offset || [0, 0]).join(",")}` : "";
    const key = `${tdef.source}_${isSRGB ? "s" : "l"}${xKey}`;
    if (decodedTextures.has(key)) return decodedTextures.get(key);
    const imgDef = (gltf.images || [])[tdef.source];
    if (!imgDef) return null;
    const tex = _decodeGltfImage(arrayBuffer, binOffset, imgDef, gltf, onTextureLoaded);
    if (!tex) return null;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    const samp = tdef.sampler !== undefined ? (gltf.samplers || [])[tdef.sampler] : null;
    if (samp) {
      if (samp.wrapS === 33071) tex.wrapS = THREE.ClampToEdgeWrapping;
      if (samp.wrapT === 33071) tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    if (xform) {
      if (Array.isArray(xform.scale)) tex.repeat.set(xform.scale[0], xform.scale[1]);
      if (Array.isArray(xform.offset)) tex.offset.set(xform.offset[0], xform.offset[1]);
      if (typeof xform.rotation === "number") tex.rotation = xform.rotation;
    }
    decodedTextures.set(key, tex);
    ownedTextures.push(tex);
    return tex;
  };

  // Build materials (preferring embedded glTF PBR textures whenever present; otherwise falling back to shared procedural PBR palette!)
  const matCache = new Map();
  const resolveMat = (matIdx) => {
    if (matCache.has(matIdx)) return matCache.get(matIdx);
    const gmat = (gltf.materials || [])[matIdx] || {};
    const pbr = gmat.pbrMetallicRoughness || {};
    const hasEmbeddedTex = Boolean(
      pbr.baseColorTexture || pbr.metallicRoughnessTexture || gmat.normalTexture || gmat.occlusionTexture || gmat.emissiveTexture
    );

    let mat = null;
    let ownsMat = false;
    // If material carries baked photo/Blender PBR textures OR explicit custom alphaMode, construct a dedicated PBR material!
    if (!hasEmbeddedTex && resolveMaterialFn) {
      mat = resolveMaterialFn(gmat.name, gmat);
    }
    if (!mat) {
      const bc = pbr.baseColorFactor || [1.0, 1.0, 1.0, 1.0];
      const map = getTexture(pbr.baseColorTexture, true);
      const mrMap = getTexture(pbr.metallicRoughnessTexture, false);
      const normalMap = getTexture(gmat.normalTexture, false);
      const aoMap = getTexture(gmat.occlusionTexture, false);
      const emissiveMap = getTexture(gmat.emissiveTexture, true);

      const alphaMode = gmat.alphaMode || (bc[3] < 0.99 ? "BLEND" : "OPAQUE");
      const transparent = alphaMode === "BLEND";
      const lname = (gmat.name || "").toLowerCase();
      const isAlphaCard = transparent && Boolean(map) && (/sign|decal|transom|logo|gold/.test(lname) || (!lname.includes("glass") && !lname.includes("pendant")));
      const isFoliageCard = isAlphaCard && /fern|leaf|plant|foliage|tree|bush|flower|eucal/.test(lname);
      const isGlass = (!isAlphaCard && transparent) || (lname.includes("glass") && !isAlphaCard);
      const isGold = lname.includes("gold");
      const isClearGlass = isGlass && transparent && !map;
      const isLightFixture = /bulb|wled|neon|npurp|rpend|pendant|tiff|box|menu|order|poster|res|sign|fascia|marquee|oval|decal|cooler|cled|exit|coke/.test(lname);
      // Attenuate diffuse-surface emissive slightly so raytraced vertex AO & real cast shadows carve rich photographic depth!
      const emMult = isLightFixture ? 1.0 : 0.48;

      const weatherKind = classifyWeatheringKind(gmat.name);
      const baseNrmScale = gmat.normalTexture?.scale ?? 1.0;
      const nrmBoost = (weatherKind === "brick" || weatherKind === "concrete" || weatherKind === "stone" || weatherKind === "slate") ? Math.max(baseNrmScale * 1.55, 1.45) : baseNrmScale;

      const isIndoorMetal = !isGlass && !isGold && ((pbr.metallicFactor ?? 0) > 0.55 || /steel|chrome|alum|iron|oven|tray/.test(lname));
      const opts = {
        color: new THREE.Color(bc[0], bc[1], bc[2]),
        roughness: isIndoorMetal ? Math.max(pbr.roughnessFactor ?? 0.34, 0.30) : (pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : (mrMap ? 1.0 : 0.72)),
        metalness: isIndoorMetal ? Math.min(pbr.metallicFactor ?? 0.75, 0.68) : (pbr.metallicFactor !== undefined ? pbr.metallicFactor : (mrMap ? 1.0 : 0.05)),
        map,
        normalMap,
        normalScale: new THREE.Vector2(nrmBoost, nrmBoost),
        roughnessMap: mrMap,
        metalnessMap: mrMap,
        aoMap,
        aoMapIntensity: gmat.occlusionTexture?.strength ?? 0.9,
        emissive: gmat.emissiveFactor ? new THREE.Color(...gmat.emissiveFactor) : new THREE.Color(0x000000),
        emissiveMap,
        emissiveIntensity: (gmat.emissiveFactor || emissiveMap) ? emMult : 0.0,
        transparent: isFoliageCard ? false : transparent,
        opacity: isClearGlass ? Math.max(bc[3], 0.16) : bc[3],
        premultipliedAlpha: isClearGlass,
        alphaTest: isFoliageCard ? 0.35 : (alphaMode === "MASK" ? (gmat.alphaCutoff ?? 0.5) : 0.0),
        depthWrite: isFoliageCard ? true : (isAlphaCard ? false : (!transparent || bc[3] > 0.85)),
        side: (gmat.doubleSided || isFoliageCard || isClearGlass) ? THREE.DoubleSide : THREE.FrontSide,
        envMapIntensity: isClearGlass ? 3.8 : (isGlass ? 2.4 : (isGold ? 1.85 : (isIndoorMetal ? 0.38 : 0.85))),
      };
      if (isGlass || isGold) {
        opts.clearcoat = isGlass ? 1.0 : 0.75;
        opts.clearcoatRoughness = isGlass ? 0.02 : 0.14;
        opts.reflectivity = isGlass ? 1.0 : 0.88;
        opts.ior = 1.52;
        mat = new THREE.MeshPhysicalMaterial(opts);
      } else {
        mat = new THREE.MeshStandardMaterial(opts);
      }
      if (weatherKind) {
        applyMacroWeathering(mat, weatherKind);
      }
      ownsMat = true;
    }
    const entry = { mat, ownsMat, name: gmat.name || "default" };
    matCache.set(matIdx, entry);
    return entry;
  };

  let triCount = 0;
  let gpuBytes = 0;

  const buildMeshObject = (meshIdx) => {
    const meshDef = (gltf.meshes || [])[meshIdx];
    const holder = new THREE.Group();
    if (!meshDef) return holder;
    for (const prim of meshDef.primitives || []) {
      const geom = new THREE.BufferGeometry();
      if (prim.attributes.POSITION !== undefined) {
        const arr = getAccessorArray(prim.attributes.POSITION);
        geom.setAttribute("position", new THREE.BufferAttribute(arr, 3));
        gpuBytes += arr.byteLength;
      }
      if (prim.attributes.NORMAL !== undefined) {
        const arr = getAccessorArray(prim.attributes.NORMAL);
        geom.setAttribute("normal", new THREE.BufferAttribute(arr, 3));
        gpuBytes += arr.byteLength;
      } else {
        geom.computeVertexNormals();
      }
      if (prim.attributes.TEXCOORD_0 !== undefined) {
        const arr = getAccessorArray(prim.attributes.TEXCOORD_0);
        geom.setAttribute("uv", new THREE.BufferAttribute(arr, 2));
        // Mirror UV0 to UV1 so Three.js aoMap works seamlessly if TEXCOORD_1 is absent
        if (prim.attributes.TEXCOORD_1 === undefined) {
          geom.setAttribute("uv1", new THREE.BufferAttribute(arr, 2));
        }
        gpuBytes += arr.byteLength;
      }
      if (prim.attributes.TEXCOORD_1 !== undefined) {
        const arr = getAccessorArray(prim.attributes.TEXCOORD_1);
        geom.setAttribute("uv1", new THREE.BufferAttribute(arr, 2));
        gpuBytes += arr.byteLength;
      }
      if (prim.attributes.COLOR_0 !== undefined) {
        const acc = gltf.accessors[prim.attributes.COLOR_0];
        const comp = acc.type === "VEC4" ? 4 : 3;
        const arr = getAccessorArray(prim.attributes.COLOR_0);
        geom.setAttribute("color", new THREE.BufferAttribute(arr, comp, acc.componentType !== 5126));
        gpuBytes += arr.byteLength;
      }
      if (prim.attributes._CITYAGENT_META !== undefined) {
        const acc = gltf.accessors[prim.attributes._CITYAGENT_META];
        const arr = getAccessorArray(prim.attributes._CITYAGENT_META);
        geom.setAttribute("aCityMeta", new THREE.BufferAttribute(arr, 4, acc.componentType !== 5126));
        gpuBytes += arr.byteLength;
      }
      if (prim.indices !== undefined) {
        const idx = getAccessorArray(prim.indices);
        geom.setIndex(new THREE.BufferAttribute(idx, 1));
        triCount += Math.floor(idx.length / 3);
        gpuBytes += idx.byteLength;
      } else if (geom.attributes.position) {
        triCount += Math.floor(geom.attributes.position.count / 3);
      }
      geom.computeBoundingBox();
      geom.computeBoundingSphere();

      const { mat, ownsMat, name } = resolveMat(prim.material);
      if (geom.attributes.color && ownsMat) {
        mat.vertexColors = true;
      }
      const mesh = new THREE.Mesh(geom, mat);
      const isTransparentGlass = Boolean(mat.transparent && mat.opacity <= 0.85);
      const radius = geom.boundingSphere?.radius ?? 0;
      mesh.castShadow = !isTransparentGlass && radius >= 0.55;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.userData.ownsMaterial = ownsMat;
      mesh.userData.materialName = name;
      holder.add(mesh);
    }
    return holder;
  };

  const group = new THREE.Group();
  group.userData.ownedTextures = ownedTextures;
  const joints = [];

  // Respect glTF scene/node hierarchy & transforms (including CityAgent articulated joint nodes!)
  const nodes = gltf.nodes || [];
  const scenes = gltf.scenes || [];
  const rootScene = scenes[gltf.scene ?? 0];
  if (rootScene && Array.isArray(rootScene.nodes) && nodes.length > 0) {
    const buildNode = (nodeIdx, insideMoving = false) => {
      const nd = nodes[nodeIdx];
      const ng = new THREE.Group();
      ng.name = nd?.name || `node_${nodeIdx}`;
      _applyNodeTransform(ng, nd);
      const jMeta = nd?.extras?.joint || null;
      const isMoving = insideMoving || Boolean(jMeta);
      if (jMeta) {
        ng.userData.joint = jMeta;
        joints.push({
          object3D: ng,
          name: jMeta.node || ng.name,
          type: jMeta.type,
          origin: jMeta.origin_yup || [ng.position.x, ng.position.y, ng.position.z],
          axis: jMeta.axis_yup || [0, 1, 0],
          lower: Number(jMeta.lower ?? 0),
          upper: Number(jMeta.upper ?? 0),
        });
      }
      if (nd?.mesh !== undefined) {
        const mo = buildMeshObject(nd.mesh);
        if (isMoving) {
          mo.traverse((c) => {
            if (c.isMesh) {
              c.userData.isMovingPart = true;
              c.matrixAutoUpdate = true;
            }
          });
        } else {
          mo.matrixAutoUpdate = false;
          mo.updateMatrix();
        }
        ng.add(mo);
      }
      if (!isMoving) {
        ng.matrixAutoUpdate = false;
        ng.updateMatrix();
      }
      for (const ch of nd?.children || []) {
        ng.add(buildNode(ch, isMoving));
      }
      return ng;
    };
    for (const rootIdx of rootScene.nodes) {
      group.add(buildNode(rootIdx, false));
    }
  } else {
    for (let mi = 0; mi < (gltf.meshes || []).length; mi++) {
      group.add(buildMeshObject(mi));
    }
  }

  if (joints.length === 0) {
    mergeStaticPrimitivesByMaterial(group, 400);
  }

  return { group, triCount, gpuBytes, materialCount: (gltf.materials || []).length, joints, extras: gltf.extras || {} };
}

/**
 * Cleanly release all GPU BufferGeometry vertex/index buffers, owned materials, and embedded textures
 * inside a streamed Group without destroying shared procedural PBR material caches.
 */
export function disposeThreeGroup(group) {
  if (!group) return;
  const disposedMats = new Set();
  group.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.userData?.ownsMaterial && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    }
  });
  for (const tex of group.userData?.ownedTextures || []) {
    try { tex.dispose(); } catch (_) {}
  }
  if (group.parent) group.parent.remove(group);
}
