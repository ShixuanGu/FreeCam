/**
 * js/macroWeathering.js — GPU World-Space Anti-Tiling Weathering & Micro-Variation Shader
 * for Three.js r170 MeshStandardMaterial / MeshPhysicalMaterial.
 *
 * Breaks up texture tiling across large brick, stone, granite, concrete, slate, stucco,
 * grass, asphalt, and sidewalk surfaces with:
 *  - 3-octave world-position fBm albedo/hue/value macro variation (zero repeating grids!)
 *  - Authentic vertical rainwater runoff & cornice-drip staining on vertical masonry faces
 *  - Ground-contact moisture / sidewalk splash darkening (worldY = 0 .. 1.35m)
 *  - Organic surface roughness modulation so brick/stone/concrete catches lifelike sun sheen!
 */

const _WEATHERING_GLSL_HELPERS = /* glsl */ `
  varying vec3 vMwWorldPos;
  varying vec3 vMwWorldNrm;

  float mwHash3(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float mwNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = mwHash3(i + vec3(0.0, 0.0, 0.0));
    float n100 = mwHash3(i + vec3(1.0, 0.0, 0.0));
    float n010 = mwHash3(i + vec3(0.0, 1.0, 0.0));
    float n110 = mwHash3(i + vec3(1.0, 1.0, 0.0));
    float n001 = mwHash3(i + vec3(0.0, 0.0, 1.0));
    float n101 = mwHash3(i + vec3(1.0, 0.0, 1.0));
    float n011 = mwHash3(i + vec3(0.0, 1.0, 1.0));
    float n111 = mwHash3(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
  }
  float mwFbm(vec3 p) {
    float v = 0.62 * mwNoise3(p);
    v += 0.38 * mwNoise3(p * 2.17 + vec3(13.7, 7.3, 19.1));
    return v;
  }
`;

export function classifyWeatheringKind(matName) {
  const n = (matName || "").toLowerCase();
  if (!n) return null;
  // Never weather glass, emissives, signage, posters, books, food, flags, gold, bronze, water
  if (/glass|wglass|sglass|uglass|bulb|neon|led|poster|sign|marquee|fascia|oval|decal|aframe|menu|order|book|spine|page|pizza|cookie|wine|cheese|flag|gold|brass|water|turf|screen|cooler|art|celeb|label|portrait/.test(n)) {
    return null;
  }
  if (/grass|park|lawn|meadow/.test(n)) return "grass";
  if (/asphalt|road|street/.test(n)) return "asphalt";
  if (/sidewalk|paver|cobble|plaza|walkway/.test(n)) return "sidewalk";
  if (/brick|clinker/.test(n)) return "brick";
  if (/concrete|anderson_stone/.test(n)) return "concrete";
  if (/granite|limestone|sandstone|stone|chelmsford|trim_white|white_trim|marble|stucco|terracotta/.test(n)) return "stone";
  if (/slate|roof/.test(n)) return "slate";
  if (/wood|oak|walnut|mahogany|plank|bark/.test(n)) return "wood";
  return null;
}

export function applyMacroWeathering(mat, kind) {
  if (!mat || !kind || mat.userData?._mwApplied) return mat;
  mat.userData = mat.userData || {};
  mat.userData._mwApplied = kind;

  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => "";
  mat.customProgramCacheKey = () => `${prevKey()}_mw_${kind}_v2`;

  let fragColorSnippet = "";
  let fragRoughSnippet = "";

  if (kind === "brick" || kind === "stone" || kind === "concrete" || kind === "slate") {
    const isConc = kind === "concrete";
    const isBrick = kind === "brick";
    const varAmp = isConc ? "0.24" : (isBrick ? "0.20" : "0.18");
    const streakAmp = isConc ? "0.18" : "0.12";
    const dampAmp = isConc ? "0.22" : "0.16";
    fragColorSnippet = /* glsl */ `
      {
        vec3 wp = vMwWorldPos;
        vec3 wn = normalize(vMwWorldNrm);
        float vertMask = 1.0 - abs(wn.y);
        // Large + medium world-space macro breakup (kills visible tile periodicity on long facades!)
        float nMacro = mwFbm(wp * 0.085);
        float nMed   = mwFbm(wp * 0.34 + vec3(4.1, 1.9, 8.3));
        float macroShift = (nMacro - 0.5) * ${varAmp} + (nMed - 0.5) * 0.09;
        // Authentic vertical rainwater & soot runoff streaks on exterior walls & bridge arches
        float nStreak = mwFbm(vec3(wp.x * 0.62 + wp.z * 0.62, wp.y * 0.09, wp.z * 0.38 - wp.x * 0.38));
        float streakDark = smoothstep(0.56, 0.88, nStreak) * vertMask * ${streakAmp};
        // Subtle ground-splash moisture & grime darkening along sidewalk/foundation base (y = 0 .. 1.35m)
        float damp = (1.0 - smoothstep(0.0, 1.35, max(0.0, wp.y))) * vertMask * ${dampAmp};
        // Subtle warm/cool mineral variation so brick & stone never read as flat RGB
        vec3 mineralTint = mix(vec3(0.95, 0.96, 1.02), vec3(1.04, 1.00, 0.94), nMacro);
        float shade = clamp(1.0 + macroShift - streakDark - damp, 0.68, 1.18);
        diffuseColor.rgb *= mineralTint * shade;
      }
    `;
    fragRoughSnippet = /* glsl */ `
      {
        float nR = mwFbm(vMwWorldPos * 0.24 + vec3(9.2, 3.1, 5.7));
        float dampR = (1.0 - smoothstep(0.0, 0.9, max(0.0, vMwWorldPos.y))) * 0.10;
        roughnessFactor = clamp(roughnessFactor + (nR - 0.5) * 0.22 - dampR, 0.22, 0.98);
      }
    `;
  } else if (kind === "grass") {
    fragColorSnippet = /* glsl */ `
      {
        vec3 wp = vMwWorldPos;
        float nBig = mwFbm(wp * 0.045);
        float nMid = mwFbm(wp * 0.19 + vec3(7.1, 0.0, 3.3));
        float nFine = mwNoise3(wp * 1.15);
        vec3 lush = vec3(0.74, 0.88, 0.62);
        vec3 drySun = vec3(1.04, 0.98, 0.72);
        vec3 shadeMoss = vec3(0.62, 0.78, 0.56);
        vec3 tint = mix(shadeMoss, mix(lush, drySun, smoothstep(0.35, 0.78, nBig)), nMid);
        diffuseColor.rgb *= tint * (0.86 + nFine * 0.22);
      }
    `;
    fragRoughSnippet = /* glsl */ `
      roughnessFactor = clamp(roughnessFactor + (mwNoise3(vMwWorldPos * 0.4) - 0.5) * 0.16, 0.72, 0.99);
    `;
  } else if (kind === "asphalt" || kind === "sidewalk") {
    const isRoad = kind === "asphalt";
    fragColorSnippet = /* glsl */ `
      {
        vec3 wp = vMwWorldPos;
        float nBig = mwFbm(wp * 0.075);
        float nWear = mwFbm(wp * 0.36 + vec3(2.4, 0.0, 6.8));
        float nOil = smoothstep(0.66, 0.90, mwFbm(wp * 0.28 + vec3(14.0, 0.0, 9.0)));
        float mult = 1.0 + (nBig - 0.5) * ${isRoad ? "0.22" : "0.18"} + (nWear - 0.5) * 0.10 - nOil * ${isRoad ? "0.16" : "0.10"};
        diffuseColor.rgb *= clamp(mult, 0.70, 1.16);
      }
    `;
    fragRoughSnippet = /* glsl */ `
      {
        float nR = mwFbm(vMwWorldPos * 0.22 + vec3(5.0, 0.0, 11.0));
        roughnessFactor = clamp(roughnessFactor + (nR - 0.5) * 0.26, 0.35, 0.98);
      }
    `;
  } else if (kind === "wood") {
    fragColorSnippet = /* glsl */ `
      {
        float nW = mwFbm(vMwWorldPos * 0.65);
        diffuseColor.rgb *= (0.88 + nW * 0.22);
      }
    `;
  }

  if (!fragColorSnippet) return mat;

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vMwWorldPos;\nvarying vec3 vMwWorldNrm;\n`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
         vec4 mwWp = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           mwWp = instanceMatrix * mwWp;
         #endif
         mwWp = modelMatrix * mwWp;
         vMwWorldPos = mwWp.xyz;
         mat3 mwNrmMat = mat3( modelMatrix );
         #ifdef USE_INSTANCING
           mwNrmMat = mwNrmMat * mat3( instanceMatrix );
         #endif
         vMwWorldNrm = normalize( mwNrmMat * objectNormal );
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${_WEATHERING_GLSL_HELPERS}\n`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${fragColorSnippet}\n`);

    if (fragRoughSnippet) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>\n${fragRoughSnippet}\n`
      );
    }
  };
  mat.needsUpdate = true;
  return mat;
}
