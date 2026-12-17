/**
 * js/cityAgentLook.js — CityAgent (arXiv:2612.07444) Interactive Look-Mode & Kinematic Articulation Engine.
 *
 * Implements the exact 4 look modes & articulation controls of https://kyleleey.github.io/city_agent_web/:
 *   - "rgb"      : Photo-sampled PBR materials + procedural Harvard brick/stone/slate normal & roughness relief
 *   - "geometry" : Matte architectural clay rendering to inspect pure CSG carved openings & classical moldings
 *   - "semantic" : 20-class architectural semantic segmentation decoded directly from `_CITYAGENT_META.r`
 *   - "instance" : Distinct golden-ratio per-part instance coloring decoded from `_CITYAGENT_META.(g, b)`
 *   - Articulation slider q in [0, 1] animating every REVOLUTE hinged door & PRISMATIC sliding window sash
 *   - Highlight Moving Parts toggle illuminating all operable links in vivid CityAgent orange (#ff6a1a)
 */

import * as THREE from "../vendor/three.module.min.js";

// Exact 20-class semantic palette matching `bsdk_v4.building.SEMANTIC_CLASSES` (IDs 0..19)
export const CITY_AGENT_SEMANTICS = [
  { id: 0,  key: "other",        label: "Other",         hex: "#95a5a6" },
  { id: 1,  key: "wall",         label: "Wall Shell",    hex: "#d67a5c" },
  { id: 2,  key: "slab",         label: "Floor Slab",    hex: "#8e7f73" },
  { id: 3,  key: "roof",         label: "Roof",          hex: "#5c6f82" },
  { id: 4,  key: "window_frame", label: "Window Frame",  hex: "#f1c40f" },
  { id: 5,  key: "window_glass", label: "Window Glass",  hex: "#38bdf8" },
  { id: 6,  key: "window_sash",  label: "Moving Sash",   hex: "#ff7f11" },
  { id: 7,  key: "door",         label: "Hinged Door",   hex: "#e74c3c" },
  { id: 8,  key: "storefront",   label: "Storefront",    hex: "#2ecc71" },
  { id: 9,  key: "awning",       label: "Awning",        hex: "#e84393" },
  { id: 10, key: "signage",      label: "Signage",       hex: "#fdcb6e" },
  { id: 11, key: "cornice",      label: "Cornice",       hex: "#a29bfe" },
  { id: 12, key: "pilaster",     label: "Pilaster/Quoin",hex: "#6c5ce7" },
  { id: 13, key: "balcony",      label: "Balcony",       hex: "#00cec9" },
  { id: 14, key: "dormer",       label: "Dormer",        hex: "#74b9ff" },
  { id: 15, key: "chimney",      label: "Chimney",       hex: "#b33939" },
  { id: 16, key: "hvac",         label: "Rooftop HVAC",  hex: "#636e72" },
  { id: 17, key: "moulding",     label: "Belt Molding",  hex: "#d980fa" },
  { id: 18, key: "interior",     label: "Shop Interior", hex: "#ffeaa7" },
  { id: 19, key: "ornament",     label: "Ornament",      hex: "#55efc4" },
];

function _makePaletteGLSL() {
  const lines = ["vec3 citySemanticColor(int id) {"];
  for (const s of CITY_AGENT_SEMANTICS) {
    const c = new THREE.Color(s.hex);
    lines.push(`  if (id == ${s.id}) return vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)});`);
  }
  lines.push("  return vec3(0.65, 0.68, 0.72);");
  lines.push("}");
  return lines.join("\n");
}

function _buildMetaModeMaterial(mode) {
  // mode: "geometry" | "semantic" | "instance"
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: mode === "geometry" ? 0.78 : 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  mat.userData.uHighlightMoving = { value: 0.0 };
  mat.customProgramCacheKey = () => `cityagent_look_${mode}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHighlightMoving = mat.userData.uHighlightMoving;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec4 aCityMeta;
varying vec4 vCityMeta;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vCityMeta = aCityMeta;`
      );

    const paletteFn = _makePaletteGLSL();
    const colorExpr =
      mode === "geometry"
        ? `vec3 modeCol = vec3(0.84, 0.82, 0.78);`
        : mode === "semantic"
          ? `int semId = int(floor(vCityMeta.r * 31.0 + 0.5));
vec3 modeCol = citySemanticColor(semId);`
          : `float instF = floor(vCityMeta.g * 255.0 + 0.5) + floor(vCityMeta.b * 255.0 + 0.5) * 256.0;
float hue = fract(instF * 0.61803398875 + 0.13);
float sat = 0.58 + 0.28 * fract(instF * 0.37);
float val = 0.72 + 0.22 * fract(instF * 0.71);
vec3 k3 = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
vec3 modeCol = val * mix(vec3(1.0), k3, sat);`;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uHighlightMoving;
varying vec4 vCityMeta;
${paletteFn}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
${colorExpr}
if (uHighlightMoving > 0.5 && vCityMeta.a > 0.5) {
  modeCol = vec3(1.0, 0.42, 0.08);
}
diffuseColor.rgb *= modeCol;`
      );
  };
  return mat;
}

export class CityAgentLookController {
  constructor() {
    this.mode = "rgb";            // "rgb" | "geometry" | "semantic" | "instance"
    this.articulationQ = 0.0;     // 0.0 (closed) .. 1.0 (fully open)
    this.highlightMoving = false;
    this.isPlaying = false;
    this._playPhase = 0.0;

    this.modeMaterials = {
      geometry: _buildMetaModeMaterial("geometry"),
      semantic: _buildMetaModeMaterial("semantic"),
      instance: _buildMetaModeMaterial("instance"),
    };
    this.movingHighlightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xff6a1a),
      emissive: new THREE.Color(0x9a3004),
      emissiveIntensity: 0.42,
      roughness: 0.42,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    this.movingHighlightGlassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xff8c38),
      emissive: new THREE.Color(0x883208),
      emissiveIntensity: 0.28,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
    });
    this._tmpAxis = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
  }

  /** Apply current look mode & moving-part highlight to one loaded CityAgent building group. */
  applyLookToGroup(group) {
    if (!group) return;
    const hmVal = this.highlightMoving ? 1.0 : 0.0;
    for (const m of Object.values(this.modeMaterials)) {
      m.userData.uHighlightMoving.value = hmVal;
    }

    group.traverse((obj) => {
      if (!obj.isMesh) return;
      if (!obj.userData.rgbMaterial) {
        obj.userData.rgbMaterial = obj.material;
      }
      const rgbMat = obj.userData.rgbMaterial;
      const isMovingNode = Boolean(obj.userData.isMovingPart);
      if (this.mode === "rgb") {
        if (this.highlightMoving && isMovingNode) {
          obj.material = rgbMat.transparent ? this.movingHighlightGlassMat : this.movingHighlightMat;
        } else {
          obj.material = rgbMat;
        }
      } else {
        obj.material = this.modeMaterials[this.mode] || rgbMat;
      }
    });
  }

  /** Apply current articulation parameter q in [0, 1] to all joints of a building. */
  applyArticulationToJoints(joints, q = this.articulationQ) {
    if (!joints || !joints.length) return;
    const t = Math.max(0.0, Math.min(1.0, q));
    for (const j of joints) {
      const obj = j.object3D;
      if (!obj) continue;
      const val = j.lower + (j.upper - j.lower) * t;
      const ox = j.origin[0], oy = j.origin[1], oz = j.origin[2];
      const ax = j.axis[0], ay = j.axis[1], az = j.axis[2];
      if (j.type === "revolute") {
        obj.position.set(ox, oy, oz);
        this._tmpAxis.set(ax, ay, az).normalize();
        this._tmpQuat.setFromAxisAngle(this._tmpAxis, val);
        obj.quaternion.copy(this._tmpQuat);
      } else if (j.type === "prismatic") {
        obj.position.set(ox + ax * val, oy + ay * val, oz + az * val);
        obj.quaternion.identity();
      }
    }
  }

  /** Advance smooth harmonic play animation and return updated q if playing, else null. */
  tick(dtSec) {
    if (!this.isPlaying) return null;
    this._playPhase += dtSec * 1.35;
    this.articulationQ = 0.5 - 0.5 * Math.cos(this._playPhase);
    return this.articulationQ;
  }
}
