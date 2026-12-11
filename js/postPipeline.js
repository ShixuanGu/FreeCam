import * as THREE from '../vendor/three.module.min.js';

const FULLSCREEN_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAG = `
  precision highp float;

  uniform sampler2D tC;
  uniform sampler2D tN;
  uniform sampler2D tD;
  uniform sampler2D tS;
  uniform sampler2D tA;

  uniform mat4 invVP;
  uniform mat4 VP;
  uniform mat3 camRot;
  uniform vec3 camPos;
  uniform vec3 sunDir;
  uniform vec2 res;
  uniform float near;
  uniform float far;
  uniform float uMode;     // 0.0 = Ink Illustration, 1.0 = Realistic 3D
  uniform float uNight;    // 0.0 = Day, 1.0 = Rainy Night
  uniform float uSkyStyle; // 0.0 = Graphic Vermilion, 1.0 = Crisp Anime Blue, 2.0 = Golden Dusk
  uniform float uTime;     // normalized loop time [0, 1)
  uniform float uInkWeight;
  uniform float uHatchOn;
  uniform float uBevMode;
  uniform vec2 uHazeCenter;
  uniform vec3 inkColor;
  // Optical thin-lens Depth-of-Field & Scheimpflug Tilt-Shift parameters
  uniform float uDofOn;
  uniform float uAperture;
  uniform float uFocalMm;
  uniform float uFocusDist;
  uniform float uMaxBlurPx;
  uniform float uTiltOn;
  uniform float uTiltDeg;
  uniform float uTiltPos;
  uniform float uTiltAngle;

  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float a = 0.5;
    float v = 0.0;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(17.1, 9.3);
      a *= 0.5;
    }
    return v;
  }

  float linDepth(float d) {
    return near * far / max(1e-5, far - d * (far - near));
  }

  vec3 toSRGB(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  vec3 acesToneMap(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  // View-direction sky: clouds stay fixed in world direction regardless of camera focal length or shift!
  vec3 skyAt(vec3 dir) {
    float e = dir.y;
    vec2 q = dir.xz / (max(e, 0.0) + 0.14);
    float n = fbm(q * 1.15 + vec2(0.4, -0.7));

    if (uNight > 0.5) {
      // Lit metropolis rainy night sky: warm magenta-amber city horizon to deep indigo zenith
      vec3 hor = vec3(0.46, 0.22, 0.34);
      vec3 low = vec3(0.18, 0.14, 0.32);
      vec3 mid = vec3(0.06, 0.08, 0.22);
      vec3 zen = vec3(0.015, 0.022, 0.085);
      vec3 sky = mix(hor, low, smoothstep(-0.02, 0.08, e));
      sky = mix(sky, mid, smoothstep(0.08, 0.26, e));
      sky = mix(sky, zen, smoothstep(0.26, 0.72, e));

      // Soft clouds underlit by city neon
      float cl = smoothstep(0.46, 0.72, n) * smoothstep(0.02, 0.16, e) * (1.0 - smoothstep(0.45, 0.85, e));
      vec3 cloudCol = mix(vec3(0.22, 0.15, 0.30), vec3(0.42, 0.23, 0.34), smoothstep(0.5, 0.8, n));
      sky = mix(sky, cloudCol, cl * 0.55);
      return sky;
    }

    // Daytime sky options
    vec3 sky;
    if (uSkyStyle < 0.5 && uMode < 0.5) {
      // Iconic graphic Japanese print vermilion-coral sky (inspired by street_plus)
      vec3 hor = vec3(0.95, 0.42, 0.16);
      vec3 mid = vec3(0.84, 0.20, 0.04);
      vec3 zen = vec3(0.62, 0.10, 0.04);
      sky = mix(hor, mid, smoothstep(-0.02, 0.18, e));
      sky = mix(sky, zen, smoothstep(0.18, 0.65, e));
      float cl = smoothstep(0.52, 0.72, n) * smoothstep(0.02, 0.15, e);
      sky = mix(sky, vec3(0.98, 0.82, 0.64), cl * 0.48);
    } else if (uSkyStyle > 1.5) {
      // Golden dusk peach-to-cobalt anime sky
      vec3 hor = vec3(0.98, 0.64, 0.42);
      vec3 mid = vec3(0.45, 0.52, 0.76);
      vec3 zen = vec3(0.14, 0.22, 0.52);
      sky = mix(hor, mid, smoothstep(-0.01, 0.18, e));
      sky = mix(sky, zen, smoothstep(0.18, 0.65, e));
      float cl = smoothstep(0.50, 0.68, n) * smoothstep(0.03, 0.16, e);
      sky = mix(sky, vec3(1.0, 0.84, 0.70), cl * 0.65);
    } else {
      // Crisp bright Japanese anime blue sky with luminous painted cumulus clouds
      vec3 hor = vec3(0.84, 0.92, 0.99);
      vec3 mid = vec3(0.38, 0.66, 0.94);
      vec3 zen = vec3(0.14, 0.36, 0.76);
      sky = mix(hor, mid, smoothstep(-0.02, 0.18, e));
      sky = mix(sky, zen, smoothstep(0.18, 0.68, e));
      float cl = smoothstep(0.48, 0.68, n) * smoothstep(0.02, 0.16, e) * (1.0 - smoothstep(0.55, 0.9, e));
      float rim = smoothstep(0.60, 0.76, n);
      vec3 cloudCol = mix(vec3(0.76, 0.83, 0.92), vec3(0.99, 0.98, 0.96), rim);
      sky = mix(sky, cloudCol, cl * 0.82);
    }
    return sky;
  }

  float g_ecol;
  float edgeAt(vec2 uv, float r, float cdens) {
    vec2 px = r / res;
    vec3 ac = texture2D(tA, uv).rgb;
    float dc = texture2D(tD, uv).r;
    bool skyC = dc > 0.99995;
    float zc = linDepth(dc);
    vec3 nc = normalize(texture2D(tN, uv).xyz * 2.0 - 1.0);

    float e = 0.0;
    g_ecol = 0.0;
    for (int k = 0; k < 4; k++) {
      float a = float(k) * 0.78539816;
      vec2 o = vec2(cos(a), sin(a)) * px;

      float d1 = texture2D(tD, uv + o).r;
      float d2 = texture2D(tD, uv - o).r;
      bool s1 = d1 > 0.99995;
      bool s2 = d2 > 0.99995;
      if (skyC != s1 || skyC != s2) {
        e = 1.0;
        continue;
      }
      if (skyC) continue;

      float z1 = linDepth(d1);
      float z2 = linDepth(d2);
      // Second difference prevents grazing flat planes (road from worm's eye) from false-inking!
      float kz = 1.0 + zc / 18.0;
      e = max(e, smoothstep(0.006 * kz, 0.020 * kz, abs(z1 + z2 - 2.0 * zc) / max(0.5, zc)));

      vec3 n1 = normalize(texture2D(tN, uv + o).xyz * 2.0 - 1.0);
      vec3 n2 = normalize(texture2D(tN, uv - o).xyz * 2.0 - 1.0);
      e = max(e, smoothstep(0.24, 0.48, 1.0 - min(dot(nc, n1), dot(nc, n2))));

      vec3 a1 = texture2D(tA, uv + o).rgb;
      vec3 a2 = texture2D(tA, uv - o).rgb;
      float dcol = max(length(a1 - ac), length(a2 - ac));
      g_ecol = max(g_ecol, smoothstep(0.08, 0.13, dcol) * cdens);
    }
    return e;
  }

  void main() {
    float d = texture2D(tD, vUv).r;
    bool isSky = d > 0.99995;

    // Reconstruct world position and view ray
    vec4 wpFar = invVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    wpFar /= wpFar.w;
    vec3 viewDir = normalize(wpFar.xyz - camPos);

    vec4 wp0 = invVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    wp0 /= wp0.w;
    float foot = length(fwidth(wp0.xyz)); // metres per pixel

    vec3 c = isSky ? skyAt(viewDir) : texture2D(tC, vUv).rgb;
    vec3 nC = normalize(texture2D(tN, vUv).xyz * 2.0 - 1.0);
    vec3 nw = normalize(camRot * nC);

    // -----------------------------------------------------------------
    // INK ILLUSTRATION MODE: two-tone shading, world-space hatching, crisp lines
    // -----------------------------------------------------------------
    float inkEdge = 0.0;
    if (uMode < 0.5) {
      float zl = linDepth(d);
      float scaleFactor = res.y / 1080.0;
      float w = mix(1.35, 0.92, smoothstep(8.0, 65.0, zl)) * scaleFactor * uInkWeight;
      float cdens = 1.0 - smoothstep(0.025, 0.065, foot);
      float e = edgeAt(vUv, w, cdens);

      if (!isSky) {
        float lit = texture2D(tS, vUv).r;
        float graze = smoothstep(0.16, 0.38, abs(nC.z));
        vec3 an = abs(nw);
        float thr = an.y > 0.7 ? 0.36 : 0.60;
        float sh = (1.0 - smoothstep(thr - 0.05, thr + 0.05, lit)) * graze;

        // Crisp cool shadow tone step (stronger in day, deeper blue-violet at night)
        vec3 shadowTint = uNight > 0.5 ? vec3(0.68, 0.70, 0.88) : vec3(0.74, 0.77, 0.91);
        // Protect bright emissive faces (signs, lit panes) from being darkened by shadow step
        float isGlow = smoothstep(0.85, 1.15, max(c.r, max(c.g, c.b)));
        c *= mix(vec3(1.0), shadowTint, sh * (1.0 - isGlow));

        // World-space diagonal hatching strictly inside cast shadows!
        if (uHatchOn > 0.5 && uNight < 0.5) {
          vec2 q = an.y > 0.7 ? wp0.xz : (an.x > an.z ? wp0.zy : wp0.xy);
          float hv = (q.x + q.y) * 9.5;
          float fw = fwidth(hv);
          float st = 1.0 - smoothstep(0.0, fw * 1.4 + 0.08, abs(fract(hv) - 0.5) - 0.30);
          float castOnly = smoothstep(0.12, 0.24, dot(nw, sunDir));
          float hatchOn = sh * castOnly * (1.0 - smoothstep(0.14, 0.26, fw)) * (1.0 - isGlow);
          c = mix(c, c * vec3(0.62, 0.65, 0.82), st * hatchOn * 0.68);
        }
      }

      float colW = isSky ? 0.0 : (nw.y > 0.72 ? 0.34 : 1.0);
      inkEdge = max(smoothstep(0.36, 0.66, e), smoothstep(0.36, 0.66, g_ecol) * colW);
    }

    // -----------------------------------------------------------------
    // RAINY NIGHT WET ASPHALT SSR REFLECTIONS + RAIN RIPPLE RINGS
    // -----------------------------------------------------------------
    if (uNight > 0.5 && !isSky && nw.y > 0.85 && wp0.y < 0.25) {
      vec3 P = wp0.xyz;
      float pud = fbm(P.xz * 0.14 + vec2(3.2, -1.8));
      float wet = smoothstep(0.34, 0.64, pud) * 0.88 + 0.12;
      vec3 V = normalize(P - camPos);
      vec3 Rdir = reflect(V, normalize(nw + vec3(
        (noise(P.xz * 2.2) - 0.5) * 0.025,
        0.0,
        (noise(P.xz * 2.2 + 9.1) - 0.5) * 0.025
      )));
      float fres = pow(1.0 - max(dot(-V, nw), 0.0), 3.0) * 0.82 + 0.18;

      vec3 refl = skyAt(Rdir) * 0.75;
      float stepLen = 0.32;
      float dist = 0.25;
      for (int i = 0; i < 34; i++) {
        dist += stepLen;
        stepLen *= 1.08;
        vec3 sp = P + Rdir * dist;
        vec4 clip = VP * vec4(sp, 1.0);
        if (clip.w <= 0.0) break;
        vec3 ndc = clip.xyz / clip.w;
        vec2 suv = ndc.xy * 0.5 + 0.5;
        if (suv.x < 0.01 || suv.x > 0.99 || suv.y < 0.01 || suv.y > 0.99) break;
        float sd = texture2D(tD, suv).r;
        if (sd > 0.99995) continue;
        float sz = linDepth(sd);
        float rz = linDepth(ndc.z * 0.5 + 0.5);
        if (rz > sz && rz - sz < stepLen * 2.4 + 0.6) {
          vec3 hitc = texture2D(tC, suv).rgb;
          float borderFade = smoothstep(0.0, 0.08, suv.x) * smoothstep(1.0, 0.92, suv.x)
                           * smoothstep(0.0, 0.08, suv.y) * smoothstep(1.0, 0.92, suv.y)
                           * (1.0 - float(i) / 36.0);
          refl = mix(refl, hitc, borderFade);
          break;
        }
      }
      c = mix(c * (1.0 - 0.34 * wet), refl, clamp(wet * fres * (uMode > 0.5 ? 0.78 : 0.56), 0.0, 0.72));

      // World-grid rain ripple rings (exact integer cycles per loop!)
      vec2 cl2 = floor(P.xz * 1.5);
      vec2 fc = fract(P.xz * 1.5) - 0.5;
      float hh = hash(cl2);
      float rph = fract(uTime * 6.0 + hh);
      vec2 oc = (vec2(hash(cl2 + 3.1), hash(cl2 + 7.7)) - 0.5) * 0.38;
      float rr = length(fc - oc);
      float ring = (1.0 - smoothstep(0.0, 0.045, abs(rr - rph * 0.44)))
                 * (1.0 - rph) * step(0.32, hh) * (1.0 - smoothstep(0.008, 0.028, foot));
      c += ring * wet * 0.34 * vec3(0.72, 0.80, 1.0);
    }

    // World-region-anchored atmospheric haze (stays crystal-clear across entire map in BEV mode!)
    if (!isSky) {
      float worldDist = length(wp0.xz - uHazeCenter);
      vec3 hazeCol = uNight > 0.5
        ? vec3(0.14, 0.11, 0.24)
        : (uSkyStyle < 0.5 && uMode < 0.5 ? vec3(0.92, 0.54, 0.36) : vec3(0.76, 0.85, 0.95));
      float hStart = uBevMode > 0.5 ? 420.0 : 45.0;
      float hEnd   = uBevMode > 0.5 ? 920.0 : 140.0;
      float hazeAmt = smoothstep(hStart, hEnd, worldDist) * (uNight > 0.5 ? 0.38 : 0.22);
      c = mix(c, hazeCol, hazeAmt);
    }

    // Apply crisp ink outlines in Ink mode
    if (uMode < 0.5) {
      c = mix(c, inkColor, inkEdge * (uNight > 0.5 ? 0.86 : 0.95));
    }

    // Soft bloom on bright neon / lit screens / headlights (strictly thresholded > 0.85)
    if (uNight > 0.5 || uMode > 0.5) {
      vec3 gsum = vec3(0.0);
      float rScale = res.y / 1080.0;
      for (int k = 0; k < 16; k++) {
        float ang = float(k) * 2.3999632;
        float rad = (3.5 + float(k) * 1.6) * rScale;
        vec3 sc = texture2D(tC, vUv + vec2(cos(ang), sin(ang)) * rad / res).rgb;
        gsum += max(sc - vec3(0.86), vec3(0.0)) * (1.0 - float(k) / 18.0);
      }
      c += gsum * (uNight > 0.5 ? 0.14 : 0.05);
    }

    // Filmic tone mapping for Realistic PBR mode; HDR-safe graphic contrast for Ink mode
    if (uMode > 0.5) {
      c = acesToneMap(c * (uNight > 0.5 ? 1.12 : 1.02));
    } else if (uNight > 0.5) {
      // Soft shoulder compress HDR highlights BEFORE saturation/S-curve so bright windows never wrap negative!
      c = c / (vec3(1.0) + max(c - vec3(0.85), vec3(0.0)) * 0.65);
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(lum), c, 1.14), vec3(0.0));
      vec3 cs = clamp(c, 0.0, 1.0);
      c = mix(cs, cs * cs * (3.0 - 2.0 * cs), 0.25);
    }

    // Subtle photographic vignette (disabled when Circular Fisheye draws its own barrel mask)
    float vig = mix(1.0, uNight > 0.5 ? 0.78 : 0.90, smoothstep(0.60, 1.15, length((vUv - 0.5) * vec2(1.5, 1.0))));
    c *= vig;

    // Exact thin-lens signed Circle of Confusion (CoC) + Scheimpflug Tilt-Shift plane of focus:
    //   negative = foreground out-of-focus, 0 = razor-sharp focus plane/band, positive = background
    float cocPx = 0.0;
    if (uDofOn > 0.5 && uBevMode < 0.5) {
      float zLin = isSky ? max(far, uFocusDist * 6.0) : linDepth(d);
      float fM = max(0.008, uFocalMm * 0.001);
      float denom = max(0.02, uAperture * max(0.15, uFocusDist - fM));
      float cocMm = ((fM * fM) / denom) * ((zLin - uFocusDist) / max(0.25, zLin)) * 1000.0;
      float pxPerMm = res.x / 36.0;
      // Large-format architectural sensor factor (2.4x) for rich, clear optical DoF
      cocPx = cocMm * pxPerMm * 2.4;
    }

    if (uTiltOn > 0.5 && abs(uTiltDeg) > 0.05) {
      // Scheimpflug tilted plane of sharp focus across sensor perpendicular to uTiltAngle
      vec2 rel = vUv - vec2(0.5, 0.5 + uTiltPos);
      float cA = cos(uTiltAngle);
      float sA = sin(uTiltAngle);
      float s = rel.y * cA - rel.x * sA;
      float tiltSlope = tan(radians(clamp(uTiltDeg, -18.0, 18.0)));
      // Gradual optical Scheimpflug focus wedge transitioning smoothly into creamy miniature bokeh
      float distBand = max(0.0, abs(s) - 0.04);
      float bandShape = sign(s) * smoothstep(0.0, 0.24, distBand) * distBand;
      float apGain = 3.2 / max(1.35, uAperture);
      float tiltPx = tiltSlope * bandShape * (res.y / 1080.0) * 320.0 * apGain;
      cocPx += tiltPx;
    }

    float cocNorm = clamp(cocPx, -uMaxBlurPx, uMaxBlurPx) / max(1.0, uMaxBlurPx);

    // Keep linear HDR RGB in fxRT for physically accurate bokeh highlights (toSRGB runs in lensPass!)
    gl_FragColor = vec4(max(c, vec3(0.0)), cocNorm);
  }
`;

// Optical Lens Pass: Real Fisheye / Rectilinear projection + Depth-Aware Linear Bokeh DoF + Tilt-Shift Miniature + sRGB
const LENS_FRAG = `
  precision highp float;

  uniform sampler2D tFx;
  uniform vec2 res;
  uniform float uAspect;
  uniform float uDofOn;
  uniform float uTiltOn;
  uniform float uTiltStrength;
  uniform float uMaxBlurPx;
  uniform float uFisheyeMode;     // 0 = Rectilinear, 1 = Diagonal Fisheye, 2 = Circular 180° Fisheye
  uniform float uFisheyeStrength; // [0..1] optical fisheye curvature
  uniform float uNight;

  varying vec2 vUv;

  vec3 toSRGB(vec3 c) {
    c = max(c, vec3(0.0));
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  }

  // Interleaved Gradient Noise (eliminates Vogel-disk spiral banding on large miniature tilt-shift blur!)
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  // Exact equidistant-fisheye -> rectilinear inverse coordinate warp
  // Returns (srcUv, mask) where mask = 1 inside lens image circle, 0 outside
  vec3 mapFisheye(vec2 uv, float chShift) {
    if (uFisheyeMode < 0.5 || uFisheyeStrength < 0.002) {
      return vec3(uv, 1.0);
    }
    vec2 p = (uv * 2.0 - 1.0) * vec2(uAspect, 1.0);
    float r = length(p);
    if (r < 1e-5) return vec3(0.5, 0.5, 1.0);

    float k = clamp(uFisheyeStrength, 0.0, 1.0);
    float mask = 1.0;
    vec2 pSrc = p;

    if (uFisheyeMode > 1.5) {
      // Circular 180°-style Fisheye: image circle fits vertical height (r = 0.96)
      float rCirc = 0.96;
      float rn = r / rCirc;
      mask = 1.0 - smoothstep(0.985, 1.008, rn);
      float rnC = min(rn, 1.0);
      float thetaMax = mix(0.22, 1.24, k); // up to ~71 deg half-angle (~142 deg circular fisheye!)
      float theta = rnC * thetaMax;
      float scale = (tan(theta) / max(1e-4, tan(thetaMax))) * (1.0 + chShift * rnC * rnC);
      // Preserve strict 1:1 isotropic circular angular projection (zero horizontal/vertical squash!)
      vec2 dir = p / r;
      vec2 uvCirc = vec2(0.5 + 0.5 * dir.x * scale / uAspect, 0.5 + 0.5 * dir.y * scale);
      return vec3(clamp(uvCirc, 0.001, 0.999), mask);
    } else {
      // Full-frame Diagonal Fisheye: fills entire 16:9 viewport edge-to-edge with spherical barrel curvature!
      float rDiag = length(vec2(uAspect, 1.0));
      float rn = r / rDiag;
      float thetaMax = mix(0.18, 1.18, k);
      float theta = rn * thetaMax;
      float rRect = (tan(theta) / max(1e-4, tan(thetaMax))) * rDiag * (1.0 + chShift * rn * rn);
      pSrc = (p / r) * rRect;
      vec2 outUv = (pSrc / vec2(uAspect, 1.0)) * 0.5 + 0.5;
      return vec3(clamp(outUv, 0.001, 0.999), 1.0);
    }
  }

  vec3 sampleLensBokeh(vec2 uv) {
    vec4 center = texture2D(tFx, uv);
    bool bokehActive = (uDofOn > 0.5) || (uTiltOn > 0.5);
    if (!bokehActive) return center.rgb;

    float cCoC = center.a * uMaxBlurPx;
    float absC = abs(cCoC);

    // Quick path only when center is sharp AND we still allow soft near-field bleed check
    float gatherR = max(absC, min(uMaxBlurPx * 0.65, 9.5));
    if (gatherR < 0.45) return center.rgb;

    vec2 px = 1.0 / res;
    vec3 acc = center.rgb;
    float wSum = 1.0;

    // 36-tap Golden-Angle Vogel Disk bokeh gather (buttery smooth, zero stippling/grain!)
    const float GOLDEN = 2.39996323;
    float baseAng = (ign(gl_FragCoord.xy) - 0.5) * 0.65;
    for (int i = 0; i < 36; i++) {
      float fi = float(i) + 0.5;
      float rn = sqrt(fi / 36.0);
      float ang = baseAng + fi * GOLDEN;
      float tapDist = rn * gatherR;
      vec2 off = vec2(cos(ang), sin(ang)) * tapDist * px;
      vec4 s = texture2D(tFx, clamp(uv + off, 0.001, 0.999));
      float sCoC = s.a * uMaxBlurPx;
      float absS = abs(sCoC);

      // Depth-aware gating: prevents background bokeh from bleeding over sharp foreground,
      // while allowing smooth continuous blur across tilted Scheimpflug planes!
      float isFgSample = step(sCoC, -0.35);
      float diskHit = smoothstep(tapDist - 1.15, tapDist + 1.15, absS);
      float bgAllowed = smoothstep(tapDist - 1.15, tapDist + 1.15, absC);
      float w = mix(diskHit * bgAllowed, diskHit, isFgSample);
      if (uTiltOn > 0.5) {
        float tiltW = smoothstep(tapDist - 1.4, tapDist + 1.4, max(absC, min(absS, absC + 2.5)));
        w = max(w, tiltW * 0.92);
      }

      // Gentle optical specular bokeh boost on bright linear highlights
      float lum = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
      float bokehBoost = 1.0 + smoothstep(0.72, 1.35, lum) * (uNight > 0.5 ? 1.15 : 0.45) * clamp(absS / 6.0, 0.0, 1.0);
      w *= bokehBoost;

      acc += s.rgb * w;
      wSum += w;
    }

    return acc / max(1e-4, wSum);
  }

  void main() {
    vec3 mG = mapFisheye(vUv, 0.0);
    if (mG.z < 0.001) {
      gl_FragColor = vec4(0.015, 0.018, 0.026, 1.0);
      return;
    }

    vec3 col;
    if (uFisheyeMode > 0.5 && uFisheyeStrength > 0.05) {
      // Subtle realistic optical lateral chromatic dispersion near fisheye lens rim
      float ca = 0.007 * uFisheyeStrength;
      vec3 mR = mapFisheye(vUv,  ca);
      vec3 mB = mapFisheye(vUv, -ca);
      if (uDofOn > 0.5 || uTiltOn > 0.5) {
        // Compute full bokeh once at green channel, plus subtle chromatic fringe at rim
        vec3 baseB = sampleLensBokeh(mG.xy);
        float cR = texture2D(tFx, mR.xy).r;
        float cG = texture2D(tFx, mG.xy).g;
        float cB = texture2D(tFx, mB.xy).b;
        float rimMix = clamp(length(vUv * 2.0 - 1.0) * 0.45 * uFisheyeStrength, 0.0, 0.45);
        col = vec3(mix(baseB.r, cR, rimMix * 0.35), baseB.g, mix(baseB.b, cB, rimMix * 0.35));
      } else {
        col = vec3(
          texture2D(tFx, mR.xy).r,
          texture2D(tFx, mG.xy).g,
          texture2D(tFx, mB.xy).b
        );
      }
      // Subtle optical barrel rim darkening for Circular Fisheye
      if (uFisheyeMode > 1.5) {
        vec2 p = (vUv * 2.0 - 1.0) * vec2(uAspect, 1.0);
        float rn = length(p) / 0.96;
        col *= mix(1.0, 0.62, smoothstep(0.72, 1.0, rn));
      }
    } else {
      col = sampleLensBokeh(mG.xy);
    }

    // Subtle iconic Tilt-Shift Miniature diorama saturation & micro-contrast pop
    if (uTiltOn > 0.5 && uTiltStrength > 0.01) {
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(mix(vec3(lum), col, 1.0 + 0.16 * uTiltStrength), vec3(0.0));
      vec3 cCl = clamp(col, 0.0, 1.0);
      col = mix(col, cCl * cCl * (3.0 - 2.0 * cCl), 0.10 * uTiltStrength);
    }

    col *= mG.z;
    gl_FragColor = vec4(toSRGB(clamp(col, 0.0, 1.0)), 1.0);
  }
`;

const ACC_FRAG = `
  precision highp float;
  uniform sampler2D t;
  uniform float w;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(t, vUv).rgb * w, 1.0);
  }
`;

const COPY_FRAG = `
  precision highp float;
  uniform sampler2D t;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(texture2D(t, vUv).rgb, 1.0);
  }
`;

function makeQuadPass(fragmentShader, uniforms, extra = {}) {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    ...extra,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  const sc = new THREE.Scene();
  sc.add(mesh);
  return { scene: sc, mat };
}

/**
 * Dual-mode rendering pipeline:
 * - Ink Illustration: 4-pass color + normal/depth + flat-albedo + sun-shadow-mask -> post shader
 * - Realistic 3D: color + normal/depth -> PBR post shader with sky, wet SSR, bloom & ACES tonemapping
 * - Offline GPU Accumulator: renderMany() averages jittered / motion-blur subframes directly on GPU
 */
export class DualPostPipeline {
  constructor(renderer, width, height) {
    this.renderer = renderer;
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.shadowMat = new THREE.MeshLambertMaterial({ color: '#ffffff' });

    const accType = renderer.extensions.has('EXT_color_buffer_float')
      ? THREE.FloatType
      : THREE.HalfFloatType;
    this.accType = accType;

    this._createTargets(width, height);

    this.postPass = makeQuadPass(POST_FRAG, {
      tC: { value: this.colorRT.texture },
      tN: { value: this.nrmRT.texture },
      tD: { value: this.nrmRT.depthTexture },
      tS: { value: this.shdRT.texture },
      tA: { value: this.albRT.texture },
      invVP: { value: new THREE.Matrix4() },
      VP: { value: new THREE.Matrix4() },
      camRot: { value: new THREE.Matrix3() },
      camPos: { value: new THREE.Vector3() },
      sunDir: { value: new THREE.Vector3(-0.5, 0.6, 0.5) },
      res: { value: new THREE.Vector2(width, height) },
      near: { value: 0.2 },
      far: { value: 200 },
      uMode: { value: 0.0 },
      uNight: { value: 0.0 },
      uSkyStyle: { value: 0.0 },
      uTime: { value: 0.0 },
      uInkWeight: { value: 1.0 },
      uHatchOn: { value: 1.0 },
      uBevMode: { value: 0.0 },
      uHazeCenter: { value: new THREE.Vector2(0, -10) },
      inkColor: { value: new THREE.Color('#0C0E18') },
      uDofOn: { value: 0.0 },
      uAperture: { value: 4.0 },
      uFocalMm: { value: 50.0 },
      uFocusDist: { value: 30.0 },
      uMaxBlurPx: { value: 22.0 },
      uTiltOn: { value: 0.0 },
      uTiltDeg: { value: 0.0 },
      uTiltPos: { value: 0.0 },
      uTiltAngle: { value: 0.0 },
    });

    this.lensPass = makeQuadPass(LENS_FRAG, {
      tFx: { value: this.fxRT.texture },
      res: { value: new THREE.Vector2(width, height) },
      uAspect: { value: width / Math.max(1, height) },
      uDofOn: { value: 0.0 },
      uTiltOn: { value: 0.0 },
      uTiltStrength: { value: 0.0 },
      uMaxBlurPx: { value: 22.0 },
      uFisheyeMode: { value: 0.0 },
      uFisheyeStrength: { value: 0.0 },
      uNight: { value: 0.0 },
    });

    this.accPass = makeQuadPass(
      ACC_FRAG,
      { t: { value: this.frameRT.texture }, w: { value: 1.0 } },
      { transparent: true, blending: THREE.AdditiveBlending },
    );
    this.outPass = makeQuadPass(COPY_FRAG, { t: { value: this.accRT.texture } });
  }

  _createTargets(w, h) {
    const pw = Math.max(2, Math.floor(w));
    const ph = Math.max(2, Math.floor(h));
    this.width = pw;
    this.height = ph;

    this.colorRT = new THREE.WebGLRenderTarget(pw, ph, { samples: 4, type: THREE.HalfFloatType });
    this.nrmRT = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType });
    this.nrmRT.depthTexture = new THREE.DepthTexture(pw, ph, THREE.FloatType);
    this.shdRT = new THREE.WebGLRenderTarget(pw, ph);
    this.albRT = new THREE.WebGLRenderTarget(pw, ph);
    this.fxRT = new THREE.WebGLRenderTarget(pw, ph, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.frameRT = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType });
    this.accRT = new THREE.WebGLRenderTarget(pw, ph, { type: this.accType });
  }

  resize(w, h) {
    const pw = Math.max(2, Math.floor(w));
    const ph = Math.max(2, Math.floor(h));
    if (pw === this.width && ph === this.height) return;

    this.colorRT.dispose();
    this.nrmRT.depthTexture?.dispose();
    this.nrmRT.dispose();
    this.shdRT.dispose();
    this.albRT.dispose();
    this.fxRT.dispose();
    this.frameRT.dispose();
    this.accRT.dispose();

    this._createTargets(pw, ph);

    const u = this.postPass.mat.uniforms;
    u.tC.value = this.colorRT.texture;
    u.tN.value = this.nrmRT.texture;
    u.tD.value = this.nrmRT.depthTexture;
    u.tS.value = this.shdRT.texture;
    u.tA.value = this.albRT.texture;
    u.res.value.set(pw, ph);
    u.uMaxBlurPx.value = Math.max(10.0, (ph / 1080.0) * 18.0);

    const lu = this.lensPass.mat.uniforms;
    lu.tFx.value = this.fxRT.texture;
    lu.res.value.set(pw, ph);
    lu.uAspect.value = pw / Math.max(1, ph);
    lu.uMaxBlurPx.value = u.uMaxBlurPx.value;

    this.accPass.mat.uniforms.t.value = this.frameRT.texture;
    this.outPass.mat.uniforms.t.value = this.accRT.texture;
  }

  setOptions({
    style, timeOfDay, skyStyle, inkWeight, hatchOn, bevMode, hazeCenter,
    dofOn, aperture, focalMm, focusDist, fisheyeMode, fisheyeStrength,
    tiltOn, tiltDeg, tiltPos, tiltAngleDeg,
  }) {
    const u = this.postPass.mat.uniforms;
    const lu = this.lensPass.mat.uniforms;
    if (style !== undefined) u.uMode.value = style === 'realistic' ? 1.0 : 0.0;
    if (timeOfDay !== undefined) {
      const nv = timeOfDay === 'night' ? 1.0 : 0.0;
      u.uNight.value = nv;
      lu.uNight.value = nv;
    }
    if (skyStyle !== undefined) u.uSkyStyle.value = skyStyle;
    if (inkWeight !== undefined) u.uInkWeight.value = inkWeight;
    if (hatchOn !== undefined) u.uHatchOn.value = hatchOn ? 1.0 : 0.0;
    if (bevMode !== undefined) u.uBevMode.value = bevMode ? 1.0 : 0.0;
    if (hazeCenter !== undefined) u.uHazeCenter.value.set(hazeCenter[0], hazeCenter[1]);
    if (dofOn !== undefined) {
      const dv = dofOn ? 1.0 : 0.0;
      u.uDofOn.value = dv;
      lu.uDofOn.value = dv;
    }
    if (aperture !== undefined) u.uAperture.value = Math.max(0.95, aperture);
    if (focalMm !== undefined) u.uFocalMm.value = Math.max(6.0, focalMm);
    if (focusDist !== undefined) u.uFocusDist.value = Math.max(0.5, focusDist);
    if (fisheyeMode !== undefined) lu.uFisheyeMode.value = fisheyeMode;
    if (fisheyeStrength !== undefined) lu.uFisheyeStrength.value = Math.max(0, Math.min(1, fisheyeStrength));
    if (tiltOn !== undefined) {
      const tv = tiltOn ? 1.0 : 0.0;
      u.uTiltOn.value = tv;
      lu.uTiltOn.value = tv;
    }
    if (tiltDeg !== undefined) {
      u.uTiltDeg.value = Math.max(-18, Math.min(18, tiltDeg));
      lu.uTiltStrength.value = Math.min(1.0, Math.abs(tiltDeg) / 10.0);
    }
    if (tiltPos !== undefined) u.uTiltPos.value = Math.max(-0.48, Math.min(0.48, tiltPos));
    if (tiltAngleDeg !== undefined) u.uTiltAngle.value = THREE.MathUtils.degToRad(tiltAngleDeg);
  }

  /**
   * Render one frame to `target` (default null = screen canvas).
   */
  render(scene, cam, street, tNorm = 0, target = null) {
    const R = this.renderer;
    const { ambLight, sunLight, hemiLight, nightPoints } = street.lights;
    const { NOINK, GLOW } = street;
    const FLAT = street.FLAT || [];
    const u = this.postPass.mat.uniforms;
    const isInk = u.uMode.value < 0.5;

    // Pass 1: Lit scene colour
    R.setRenderTarget(this.colorRT);
    R.setClearColor(0x000000, 1);
    R.clear();
    R.render(scene, cam);

    // Helper: draw custom alpha-tested FLAT/illusion meshes into current bound RT (depth-tested!)
    const prevFlatVis = FLAT.length ? FLAT.map((o) => o.visible) : null;
    const prevFlatMat = FLAT.length ? FLAT.map((o) => o.material) : null;
    const renderFlatLayer = (matKey) => {
      if (!FLAT.length) return;
      for (let i = 0; i < FLAT.length; i++) {
        FLAT[i].visible = prevFlatVis[i];
        if (FLAT[i].userData[matKey]) FLAT[i].material = FLAT[i].userData[matKey];
      }
      const prevAutoClear = R.autoClear;
      R.autoClear = false;
      cam.layers.set(2);
      R.render(scene, cam);
      cam.layers.set(0);
      R.autoClear = prevAutoClear;
      for (let i = 0; i < FLAT.length; i++) {
        FLAT[i].material = prevFlatMat[i];
        FLAT[i].visible = false;
      }
    };

    // Pass 2: Normals + Float Depth (needed in BOTH Ink & Realistic for sky/SSR/haze!)
    const prevNoinkVis = NOINK.map((o) => o.visible);
    NOINK.forEach((o) => { o.visible = false; });
    FLAT.forEach((o) => { o.visible = false; });

    scene.overrideMaterial = this.normalMat;
    R.setRenderTarget(this.nrmRT);
    R.setClearColor(0x000000, 0);
    R.clear();
    R.render(scene, cam);
    if (FLAT.length) {
      scene.overrideMaterial = null;
      renderFlatLayer('nrmMat');
    }

    // Passes 3 & 4: Flat Albedo & Sun Shadow Mask (only needed in Ink Illustration mode!)
    if (isInk) {
      const prevGlowVis = GLOW.map((o) => o.visible);
      GLOW.forEach((o) => { o.visible = false; });

      // Pass 3: Flat unlit albedo for crisp color-boundary ink lines
      scene.overrideMaterial = null;
      sunLight.visible = false;
      const prevPt = nightPoints.map((p) => p.visible);
      nightPoints.forEach((p) => { p.visible = false; });
      R.setRenderTarget(this.albRT);
      R.setClearColor(0x000000, 1);
      R.clear();
      R.render(scene, cam);
      if (FLAT.length) renderFlatLayer('albMat');
      sunLight.visible = true;

      // Pass 4: Sun-only shadow mask (intensity = 2*PI cancels Three.js Lambert 1/PI factor)
      const prevSunInt = sunLight.intensity;
      const prevAmbVis = ambLight.visible;
      const prevHemiVis = hemiLight.visible;
      sunLight.intensity = 2 * Math.PI;
      ambLight.visible = false;
      hemiLight.visible = false;
      scene.overrideMaterial = this.shadowMat;
      R.setRenderTarget(this.shdRT);
      R.setClearColor(0x000000, 1);
      R.clear();
      R.render(scene, cam);
      if (FLAT.length) {
        scene.overrideMaterial = null;
        renderFlatLayer('shdMat');
      }

      // Restore lighting & visibility
      sunLight.intensity = prevSunInt;
      ambLight.visible = prevAmbVis;
      hemiLight.visible = prevHemiVis;
      nightPoints.forEach((p, idx) => { p.visible = prevPt[idx]; });
      GLOW.forEach((o, idx) => { o.visible = prevGlowVis[idx]; });
    }

    scene.overrideMaterial = null;
    NOINK.forEach((o, idx) => { o.visible = prevNoinkVis[idx]; });
    if (FLAT.length) {
      for (let i = 0; i < FLAT.length; i++) {
        FLAT[i].material = prevFlatMat[i];
        FLAT[i].visible = prevFlatVis[i];
      }
    }

    // Update post uniforms
    u.near.value = cam.near;
    u.far.value = cam.far;
    u.uTime.value = ((tNorm % 1) + 1) % 1;
    u.camPos.value.copy(cam.position);
    u.VP.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    u.invVP.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
    u.camRot.value.setFromMatrix4(cam.matrixWorld);
    u.sunDir.value.copy(sunLight.position).sub(sunLight.target.position).normalize();

    // Pass 5: Composite Ink/Realistic linear HDR + thin-lens signed CoC into fxRT
    R.setRenderTarget(this.fxRT);
    R.render(this.postPass.scene, this.postCam);

    // Pass 6: Optical Lens Projection (Rectilinear / Fisheye) + Linear Bokeh DoF + sRGB output
    R.setRenderTarget(target);
    R.render(this.lensPass.scene, this.postCam);
  }

  /**
   * GPU subframe accumulator: renders `samples` = [[ms, jx, jy], ...] and averages them on the GPU
   * for crisp anti-aliasing and gapless motion blur in a single frame output.
   */
  renderAccumulated(samples, prepareSubframe, scene, cam, street) {
    const R = this.renderer;
    R.setRenderTarget(this.accRT);
    R.setClearColor(0x000000, 1);
    R.clear();
    this.accPass.mat.uniforms.w.value = 1.0 / Math.max(1, samples.length);

    for (let i = 0; i < samples.length; i++) {
      const [ms, jx, jy] = samples[i];
      const tNorm = prepareSubframe(ms, jx, jy);
      this.render(scene, cam, street, tNorm, this.frameRT);

      const prevAutoClear = R.autoClear;
      R.autoClear = false;
      R.setRenderTarget(this.accRT);
      R.render(this.accPass.scene, this.postCam);
      R.autoClear = prevAutoClear;
    }

    R.setRenderTarget(null);
    R.render(this.outPass.scene, this.postCam);
  }
}
