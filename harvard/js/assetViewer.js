/**
 * js/assetViewer.js — Standalone Independent 3D Asset & Interior Studio (`asset.html?id=<asset_id>`).
 *
 * Visualizes every single one of the 72 independent Harvard Square & Harvard Yard `.glb` assets
 * (13 Photo-Detailed Flagships + 51 Core CityAgent Articulated Buildings + 8 Harvard Yard Sculpted Landmarks)
 * with:
 *   - Interactive GPU Horizontal Z-Slice Cutaway (peel roof & upper floors to inspect walk-in shop interiors!)
 *   - Storefront Glass X-Ray / Hide toggle + Warm Interior Inspection Lighting
 *   - Walk-In Shop Interior & Macro Close-Up Camera Presets (Joe's Pizza 3D Pizzas, Gold Left Shoe, Bookstore Aisles...)
 *   - CityAgent Look Modes (RGB / Clay / Semantic / Instance) & Live Articulation Slider (0–100% + Play + Highlight Moving)
 *   - Side-by-Side Real Google Maps / Internet Reference Photo Strip with Click-to-Zoom Lightbox
 *   - 360° Orbit, Pan, Macro Zoom (down to 0.15m), & WASD/QE Walk-In Navigation
 */

import * as THREE from "../vendor/three.module.min.js";
import { parseGLBToThreeGroup, disposeThreeGroup } from "./glbLoader.js";
import { buildPBRTextureSet } from "./pbrTextures.js";
import { applyMacroWeathering } from "./macroWeathering.js";
import { CityAgentLookController, CITY_AGENT_SEMANTICS } from "./cityAgentLook.js";
import { mountContributePhotoUI } from "./photoVerifier.js";
import { mountFeedbackTool } from "./feedbackTool.js";

const REF_VERDICT_KEY = "harvard_twin_ref_verdicts_v1";

const REVIEW_SECTIONS = [
  {
    key: "A",
    title: "A. Connected Multi-Building Blocks",
    ids: [
      "hero_abbot_coop_block",
      "hero_arrow_st_block",
      "hero_brattle_block",
    ],
  },
  {
    key: "B",
    title: "B. Pipeline V2 & 20R Storefronts",
    ids: [
      "hero_jp_licks_gnomon",
      "hero_leavitt_peirce",
      "hero_warby_parker",
      "hero_zinnekens_1154",
      "hero_blank_street_coffee",
      "hero_le_macaron_pastries",
      "hero_the_friendly_toast",
      "hero_hokkaido_ramen_santouka",
      "hero_blue_bottle_coffee",
      "hero_zinnia_jewelry",
      "hero_petali_flowers",
    ],
  },
  {
    key: "C",
    title: "C. Earlier Standalone Storefronts",
    ids: [
      "hero_brattle_square_florist",
      "hero_van_leeuwen_ice_cream",
      "hero_tatte_bakery",
      "hero_harvard_mbta_plaza",
      "hero_harvard_book_store",
      "hero_out_of_town_news",
    ],
  },
  {
    key: "D",
    title: "D. Block Sub-Components",
    ids: [
      "hero_harvard_triangle_corner",
      "hero_the_garage_tasty_burger",
      "hero_harvard_coop",
      "hero_russell_house_tavern",
      "hero_cvs_pharmacy",
      "hero_brattle_theatre",
      "hero_faro_cafe",
      "hero_cardullos",
      "hero_topdrawer",
      "hero_ben_jerrys_37jfk",
      "hero_capital_one_cafe",
      "hero_palmer_bofa",
      "hero_garage_annex_30jfk",
      "hero_charles_schwab_1426",
      "hero_berryline",
      "hero_one_brattle_optical",
      "hero_alden_harlow",
    ],
  },
  {
    key: "E",
    title: "E. Harvard Landmarks",
    ids: [
      "hero_harvard_sec",
      "hero_john_harvard_yard",
      "hero_widener_library",
      "hero_harvard_lampoon",
      "hero_memorial_church",
      "hero_weeks_footbridge",
      "hero_weld_boathouse",
      "hero_anderson_bridge",
    ],
  },
];

const REVIEW_ORDER_MAP = new Map();
{
  let idx = 1;
  for (const sec of REVIEW_SECTIONS) {
    for (const id of sec.ids) {
      REVIEW_ORDER_MAP.set(id, { num: idx++, sectionKey: sec.key, sectionTitle: sec.title });
    }
  }
}

function buildStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 32, 20);
  const pos = skyGeo.attributes.position;
  const cols = [];
  const cZenith = new THREE.Color(0x2d74dc);
  const cHorizon = new THREE.Color(0xd9ecff);
  const cMid = new THREE.Color(0x52657c);
  const cGround = new THREE.Color(0x283240);
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 50;
    const c = new THREE.Color();
    if (ny > 0.08) c.copy(cHorizon).lerp(cZenith, Math.pow((ny - 0.08) / 0.92, 0.55));
    else if (ny >= -0.08) c.copy(cMid).lerp(cHorizon, (ny + 0.08) / 0.16);
    else c.copy(cMid).lerp(cGround, Math.min(1, (-ny - 0.08) * 2.4));
    cols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  envScene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  // Soft studio specular key bounce cards so bronze patina, 24K gold shoe, and glass cases catch authentic highlights!
  const keyCard = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff8eb, side: THREE.DoubleSide })
  );
  keyCard.position.set(22, 24, 24);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const rimCard = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 14),
    new THREE.MeshBasicMaterial({ color: 0xb7dcff, side: THREE.DoubleSide })
  );
  rimCard.position.set(-24, 18, -20);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const rt = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  return rt.texture;
}

class IndependentAssetStudio {
  constructor() {
    this.canvas = document.getElementById("studio-canvas");
    this.catalog = [];
    this.studioMeta = {};
    this.activeItem = null;
    this.activeGroup = null;
    this.activeJoints = [];
    this.activeSize = new THREE.Vector3(20, 12, 20);
    this.pbrCache = {};
    this.filterKind = "all";
    this.refFilter = "all";
    this.activeRefPhotos = [];
    this.auditCatFilter = "all";
    this.auditStFilter = "all";
    this.auditSearch = "";
    this.searchQuery = "";

    // Camera & Orbit state
    this.target = new THREE.Vector3(0, 5, 0);
    this.spherical = { radius: 28, phi: 1.15, theta: 0.65 };
    this.camAnim = null;
    this.autoSpin = false;
    this.keys = new Set();

    // Interior Cutaway & X-Ray state
    this.slicePlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);
    this.sliceEnabled = false;
    this.sliceY = 999;
    this.glassXray = false;
    this.interiorLightOn = true;

    // CityAgent Look & Articulation Controller
    this.lookCtrl = new CityAgentLookController();
    this._lastFrameMs = performance.now();
    this._needsRender = true;
    this._shadowDirty = true;

    // Async load cancellation & dedicated scene root to guarantee ZERO overlapping assets!
    this._loadSeq = 0;
    this._loadAbortCtrl = null;
    this.showExtCams = false;
    this.showIntCams = false;
    this.hideExtWalls = false;
    this.refCamMeshes = [];
    this.raycaster = new THREE.Raycaster();
    this.refTexLoader = new THREE.TextureLoader();

    this._initThree();
    this._bindUI();
    this._bindNavigation();
    this._init();
  }

  _initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.10;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x132033);
    this.scene.environment = buildStudioEnvMap(this.renderer);

    this.camera = new THREE.PerspectiveCamera(44, 1.6, 0.05, 1800);

    // Three-point architectural lighting + dedicated warm ground-floor interior lights
    this.hemiLight = new THREE.HemisphereLight(0xdcedff, 0x3b4452, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff6e6, 2.35);
    this.sunLight.position.set(55, 88, 62);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -55;
    this.sunLight.shadow.camera.right = 55;
    this.sunLight.shadow.camera.top = 55;
    this.sunLight.shadow.camera.bottom = -55;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x9bc8ff, 0.72);
    this.rimLight.position.set(-55, 42, -48);
    this.scene.add(this.rimLight);

    // 3 warm interior fill lights automatically distributed along ground floor span when a building loads!
    this.interiorLights = [];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xffebd0, 14.0, 26.0, 1.6);
      pl.position.set(0, 2.5, 0);
      this.scene.add(pl);
      this.interiorLights.push(pl);
    }

    // Subtle studio architectural turntable plinth + metric grid
    this.plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 37.2, 0.36, 64),
      new THREE.MeshStandardMaterial({ color: 0x202d40, roughness: 0.86, metalness: 0.08 })
    );
    this.plinth.position.y = -0.19;
    this.plinth.receiveShadow = true;
    this.scene.add(this.plinth);

    this.grid = new THREE.GridHelper(64, 32, 0x3c5a80, 0x22334a);
    this.grid.position.y = -0.005;
    this.scene.add(this.grid);

    // Dedicated containers so switching assets or toggling ref cameras is 100% atomic!
    this.assetRoot = new THREE.Group();
    this.assetRoot.name = "ACTIVE_ASSET_ROOT";
    this.scene.add(this.assetRoot);

    this.refCamGroup = new THREE.Group();
    this.refCamGroup.name = "REF_CAMERA_FRUSTUMS";
    this.scene.add(this.refCamGroup);

    window.addEventListener("resize", () => this._resize());
    this._resize();
  }

  requestRender() {
    this._needsRender = true;
  }

  markShadowDirty() {
    this._shadowDirty = true;
    this.renderer.shadowMap.needsUpdate = true;
    this._needsRender = true;
  }

  _resize() {
    const wrap = document.getElementById("viewport-wrap");
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  _resolveCityAgentMaterial(matName, gmat) {
    const pbr = gmat?.pbrMetallicRoughness || {};
    const bc = pbr.baseColorFactor || [0.76, 0.74, 0.70, 1.0];
    const pbrType = String(gmat?.extras?.pbr_type || "none").toLowerCase();
    const lname = String(matName || "").toLowerCase();
    const transparent = (gmat?.alphaMode === "BLEND") || bc[3] < 0.99;
    const isGlass = transparent || pbrType === "glass" || lname.includes("glass");

    let texKey = null;
    if (!isGlass) {
      if (pbrType === "brick" || lname.includes("brick")) texKey = "brick";
      else if (pbrType === "stone" || pbrType === "limestone" || pbrType === "granite" || lname.includes("stone") || lname.includes("marble") || lname.includes("trim")) texKey = "stone";
      else if (pbrType === "slate" || lname.includes("slate") || lname.includes("roof")) texKey = "slate";
      else if (pbrType === "concrete" || lname.includes("concrete")) texKey = "concrete";
      else if (pbrType === "wood" || lname.includes("wood")) texKey = "clapboard";
    }
    let texSet = { normalMap: null, roughnessMap: null };
    if (texKey) {
      if (!this.pbrCache[texKey]) this.pbrCache[texKey] = buildPBRTextureSet(texKey);
      texSet = this.pbrCache[texKey];
    }

    const col = new THREE.Color(bc[0], bc[1], bc[2]);
    const rough = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : (isGlass ? 0.05 : 0.76);
    const metal = pbr.metallicFactor !== undefined ? pbr.metallicFactor : (isGlass ? 0.12 : 0.05);
    const nScale = texKey === "brick" ? 1.05 : (texKey === "stone" ? 0.80 : (texKey === "slate" ? 0.95 : 0.65));

    const opts = {
      color: col,
      roughness: rough,
      metalness: metal,
      normalMap: texSet.normalMap || null,
      normalScale: new THREE.Vector2(nScale, nScale),
      roughnessMap: (!isGlass && texSet.roughnessMap) ? texSet.roughnessMap : null,
      emissive: gmat?.emissiveFactor ? new THREE.Color(...gmat.emissiveFactor) : new THREE.Color(0x000000),
      emissiveIntensity: gmat?.emissiveFactor ? 1.0 : 0.0,
      transparent,
      opacity: isGlass ? Math.max(0.20, bc[3]) : bc[3],
      depthWrite: !transparent || bc[3] > 0.85,
      side: (transparent || gmat?.doubleSided) ? THREE.DoubleSide : THREE.FrontSide,
      envMapIntensity: isGlass ? 2.4 : (metal > 0.4 ? 1.55 : 0.72),
    };
    let mat;
    if (isGlass) {
      opts.clearcoat = 1.0;
      opts.clearcoatRoughness = 0.03;
      opts.reflectivity = 1.0;
      opts.ior = 1.52;
      mat = new THREE.MeshPhysicalMaterial(opts);
    } else {
      mat = new THREE.MeshStandardMaterial(opts);
    }
    if (texKey === "brick" || texKey === "stone" || texKey === "concrete") {
      applyMacroWeathering(mat, texKey);
    }
    return mat;
  }

  async _init() {
    // Populate semantic legend chips
    const legEl = document.getElementById("sem-legend");
    if (legEl) {
      legEl.innerHTML = CITY_AGENT_SEMANTICS.filter((s) => s.id > 0)
        .map((s) => `<span style="display:inline-flex;align-items:center;gap:4px;font-size:9.5px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,0.06);"><i style="width:7px;height:7px;border-radius:2px;background:${s.hex};display:inline-block;"></i>${s.label}</span>`)
        .join("");
    }

    try {
      const bust = `v=${Date.now()}`;
      const [heroResp, compResp] = await Promise.all([
        fetch(`assets/hero_studio/hero_manifest.json?${bust}`),
        fetch(`assets/hero_studio/components_manifest.json?${bust}`).catch(() => null),
      ]);
      const heroManifest = (heroResp && heroResp.ok) ? await heroResp.json() : { hero_assets: [] };
      const compManifest = (compResp && compResp.ok) ? await compResp.json() : { component_assets: [] };
      const manifestRev = heroManifest.build_rev || compManifest.build_rev || String(Date.now());
      this.manifestRev = manifestRev;
      const manifest = { sculpted_lod_assets: [], buildings: [], city_agent_buildings: [] };
      const caManifest = { buildings: [] };
      this.studioMeta = {};

      const items = [];
      const componentItems = [];
      const supersededIds = new Set();
      // 0. Standalone Blender 5.3 Museum-Grade Hero ArchViz Assets (PINNED FIRST! Automatically supersede coarse duplicates!)
      for (const h of heroManifest.hero_assets || []) {
        for (const repId of h.replaces || []) supersededIds.add(repId);
        this.studioMeta[h.id] = {
          featured_rank: h.rank ?? 0,
          subtitle: h.subtitle,
          default_slice_y: h.default_slice_y ?? 3.5,
          highlights: h.highlights || [],
          ref_photos: h.ref_photos || [],
          views: h.views || [],
        };
        items.push({
          id: h.id,
          name: h.name,
          kind: "hero",
          category: h.category || "building",
          status: h.status || "ACTIVE",
          reviewState: h.review_state || (h.status === "LOCKED_GOLD" ? "FINALIZED" : "PENDING"),
          build_rev: h.build_rev || manifestRev,
          isHero: true,
          url: h.url,
          filename: h.filename || `${h.id}.glb`,
          kb: h.kb || 0,
          parts: 0,
          joints: 0,
          rank: h.rank ?? 0,
          subtitle: h.subtitle || "Standalone Blender 5.3 Hero ArchViz",
          hasInterior: true,
        });
      }
      for (const c of compManifest.component_assets || []) {
        this.studioMeta[c.id] = {
          featured_rank: c.rank ?? 50,
          subtitle: c.subtitle,
          default_slice_y: c.default_slice_y ?? 3.5,
          highlights: c.highlights || [],
          ref_photos: c.ref_photos || [],
          views: c.views || [],
        };
        items.push({
          id: c.id,
          name: c.name,
          kind: "component",
          category: c.category || "building",
          status: c.status || "ACTIVE",
          reviewState: c.review_state || (c.status === "LOCKED_GOLD" ? "FINALIZED" : "PENDING"),
          build_rev: c.build_rev || manifestRev,
          isHero: true,
          isComponent: true,
          url: c.url,
          filename: c.filename || `${c.id}.glb`,
          kb: c.kb || 0,
          parts: 0,
          joints: 0,
          rank: (c.rank ?? 50) + 100,
          subtitle: c.subtitle || "Standalone Building .GLB",
          hasInterior: true,
        });
        componentItems.push(items[items.length - 1]);
      }
      this.componentCatalog = componentItems;
      // 1. Harvard Yard Sculpted Landmarks (filtered so Hero Studio versions cleanly supersede duplicates!)
      for (const s of manifest.sculpted_lod_assets || []) {
        if (supersededIds.has(s.id)) continue;
        const sm = this.studioMeta[s.id] || {};
        items.push({
          id: s.id,
          name: s.name,
          kind: s.id === "john_harvard_statue" ? "flagship" : "sculpted",
          isSculpted: true,
          url: s.url,
          filename: s.filename || `${s.id}.glb`,
          kb: s.kb || 0,
          parts: 0,
          joints: 0,
          rank: sm.featured_rank ?? (s.id === "john_harvard_statue" ? 1 : 22),
          subtitle: sm.subtitle || `Harvard Yard Sculpted Monument · ${s.district || "harvard_yard"}`,
          hasInterior: false,
        });
      }

      // 2. Non-Superseded CityAgent Articulated Harvard Square Buildings (coarse Abbot/Coop/Smith/Brattle duplicates automatically replaced!)
      const bldgById = {};
      for (const b of manifest.buildings || []) bldgById[b.id] = b;

      for (const ca of caManifest.buildings || manifest.city_agent_buildings || []) {
        if (supersededIds.has(ca.id)) continue;
        const sm = this.studioMeta[ca.id] || {};
        const mb = bldgById[ca.id] || {};
        const isFlagship = Boolean(ca.has_photo_interior || sm.featured_rank <= 15);
        const rawName = ca.name || mb.name || ca.id;
        items.push({
          id: ca.id,
          name: rawName,
          kind: isFlagship ? "flagship" : "ca",
          isCityAgent: true,
          url: ca.url || `assets/city_agent/${ca.id}.glb`,
          filename: `${ca.id}.glb`,
          kb: ca.size_kb || 0,
          parts: ca.part_count || 0,
          joints: ca.moving_joints || 0,
          db: ca.shape_diversity_Db || null,
          tier: ca.tier || "evolve",
          style: ca.style || mb.style || "",
          rank: sm.featured_rank ?? (isFlagship ? 15 : 50),
          subtitle: sm.subtitle || `${String(ca.tier || "evolve").toUpperCase()} · ${ca.storeys || mb.levels || "?"} fl · ${ca.moving_joints || 0} operable joints`,
          hasInterior: isFlagship,
        });
      }

      for (const it of items) {
        const reviewMeta = REVIEW_ORDER_MAP.get(it.id);
        it.reviewNum = reviewMeta ? reviewMeta.num : null;
        it.reviewSectionKey = reviewMeta ? reviewMeta.sectionKey : "Z";
        it.reviewSectionTitle = reviewMeta ? reviewMeta.sectionTitle : "Other Local Assets";
      }
      items.sort((a, b) => {
        const ra = a.reviewNum ?? (1000 + a.rank);
        const rb = b.reviewNum ?? (1000 + b.rank);
        return (ra - rb) || a.name.localeCompare(b.name);
      });
      this.catalog = items;
      const statsEl = document.getElementById("asset-stats");
      if (statsEl) {
        const bCount = items.filter((x) => x.category === "building").length;
        const blkCount = items.filter((x) => x.category === "block").length;
        const lCount = items.filter((x) => x.category === "landmark").length;
        statsEl.textContent = `${blkCount} Blocks · ${bCount} Buildings · ${lCount} Landmarks`;
      }
      const params = new URLSearchParams(window.location.search);
      const reqId = (params.get("id") || "").trim();
      this.filterKind = reqId ? "all" : "fresh";
      document.querySelectorAll("#catalog-panel .cf-btn").forEach((x) => x.classList.toggle("active", x.dataset.filter === this.filterKind));
      this._renderCatalog();

      let initial = items.find((x) => x.id === reqId || x.id === reqId.replace(/^l6_/, ""))
        || componentItems.find((x) => x.id === reqId);
      if (!initial && reqId) {
        const repHero = (heroManifest.hero_assets || []).find((h) => (h.replaces || []).includes(reqId));
        if (repHero) initial = items.find((x) => x.id === repHero.id);
      }
      if (!initial) {
        const freshList = this._getFilteredCatalog();
        initial = freshList[0] || items.find((x) => x.isHero) || items[0];
      }
      if (initial) {
        await this.loadAsset(initial.id, params.get("view") || null);
      }

      this._exposeHandle();
      this._animate();
    } catch (err) {
      console.error("[AssetStudio] init error:", err);
      document.getElementById("vp-loader-msg").textContent = `Error: ${err.message}`;
    }
  }

  _getFilteredCatalog() {
    const q = this.searchQuery.trim().toLowerCase();
    return this.catalog.filter((it) => {
      const isFinal = it.status === "LOCKED_GOLD" || it.reviewState === "FINALIZED";
      const isFresh = it.reviewState === "FRESH_REVIEW" && it.category !== "block" && !isFinal;
      if (this.filterKind === "fresh" && !isFresh) return false;
      if (this.filterKind === "finalized" && !isFinal) return false;
      if (this.filterKind === "building" && (it.category !== "building" || isFinal)) return false;
      if (this.filterKind === "block" && it.category !== "block") return false;
      if (this.filterKind === "landmark" && (it.category !== "landmark" || isFinal)) return false;
      if (this.filterKind === "hero" && !it.isHero) return false;
      if (q) {
        const numStr = it.reviewNum != null ? `#${it.reviewNum} ${it.reviewNum}` : "";
        const hit = it.name.toLowerCase().includes(q)
          || it.id.toLowerCase().includes(q)
          || it.subtitle.toLowerCase().includes(q)
          || (numStr && (q === `#${it.reviewNum}` || q === `${it.reviewNum}` || numStr.includes(q)));
        if (!hit) return false;
      }
      return true;
    });
  }

  _syncStepButtons() {
    const prevBtn = document.getElementById("btn-prev-asset");
    const nextBtn = document.getElementById("btn-next-asset");
    if (!prevBtn || !nextBtn) return;
    const filtered = this._getFilteredCatalog();
    const list = filtered.some((x) => x.id === this.activeItem?.id) ? filtered : this.catalog;
    const idx = list.findIndex((x) => x.id === this.activeItem?.id);
    if (idx < 0 || list.length === 0) {
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      return;
    }
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx >= list.length - 1;
    const prevIt = list[idx - 1];
    const nextIt = list[idx + 1];
    prevBtn.title = prevIt
      ? `Previous: ${prevIt.reviewNum != null ? `#${prevIt.reviewNum} ` : ""}${prevIt.name} ([)`
      : "At first asset";
    nextBtn.title = nextIt
      ? `Next: ${nextIt.reviewNum != null ? `#${nextIt.reviewNum} ` : ""}${nextIt.name} (])`
      : "At last asset";
  }

  stepAsset(delta) {
    const filtered = this._getFilteredCatalog();
    const list = filtered.some((x) => x.id === this.activeItem?.id) ? filtered : this.catalog;
    if (!list.length) return;
    const idx = list.findIndex((x) => x.id === this.activeItem?.id);
    const targetIdx = idx < 0 ? 0 : Math.max(0, Math.min(list.length - 1, idx + delta));
    if (targetIdx === idx && idx >= 0) return;
    this.loadAsset(list[targetIdx].id);
  }

  _renderCatalog() {
    const listEl = document.getElementById("cat-list");
    const filtered = this._getFilteredCatalog();

    const wfGroup = (it) => {
      const isFinal = it.status === "LOCKED_GOLD" || it.reviewState === "FINALIZED";
      if (this.filterKind === "all") {
        if (isFinal) return { order: 4, title: "🔒 Finalized (Gold)" };
        if (it.reviewState === "FRESH_REVIEW" && it.category !== "block") return { order: 0, title: "🆕 Fresh to Review (Individual)" };
        if (it.category === "landmark") return { order: 2, title: "Harvard Landmarks" };
        if (it.category === "block") return { order: 3, title: "Connected Multi-Building Blocks" };
        return { order: 1, title: "Individual Storefronts & Buildings" };
      }
      return { order: 0, title: it.reviewSectionTitle || "Other Local Assets" };
    };

    const grouped = filtered.map((it) => ({ it, g: wfGroup(it) }));
    if (this.filterKind === "all") {
      grouped.sort((a, b) => (a.g.order - b.g.order) || ((a.it.reviewNum ?? 999) - (b.it.reviewNum ?? 999)));
    }

    const secCounts = new Map();
    for (const row of grouped) {
      secCounts.set(row.g.title, (secCounts.get(row.g.title) || 0) + 1);
    }

    const parts = [];
    let lastSec = null;
    for (const { it, g } of grouped) {
      if (g.title !== lastSec) {
        parts.push(`<div class="cat-sec-hdr">${this._escHtml(g.title)} (${secCounts.get(g.title)})</div>`);
        lastSec = g.title;
      }
      const isGold = it.status === "LOCKED_GOLD";
      const isFresh = it.reviewState === "FRESH_REVIEW" && !isGold && it.category !== "block";
      const badgeCls = isGold ? "flagship" : (isFresh ? "sculpted" : (it.category === "block" ? "hero" : (it.category === "landmark" ? "sculpted" : "ca")));
      const badgeTxt = isGold ? "🔒 GOLD" : (isFresh ? "🆕 FRESH" : (it.category === "block" ? "BLOCK" : (it.category === "landmark" ? "LANDMARK" : "BLDG")));
      const activeCls = this.activeItem?.id === it.id ? " active" : "";
      const numBadge = it.reviewNum != null ? `<span class="cat-num">#${it.reviewNum}</span>` : "";
      parts.push(`
          <div class="cat-item${activeCls}" data-id="${it.id}">
            <div class="cat-item-top">
              <div class="cat-name-wrap">
                ${numBadge}
                <div class="cat-name">${this._escHtml(it.name)}</div>
              </div>
              <span class="cat-badge ${badgeCls}">${badgeTxt}</span>
            </div>
            <div class="cat-sub">${it.kb ? `${Math.round(it.kb)} KB` : ""}${it.joints ? ` · ${it.joints} joints` : ""} · ${this._escHtml(it.subtitle)}</div>
          </div>`);
    }
    listEl.innerHTML = parts.join("");

    listEl.querySelectorAll(".cat-item").forEach((el) => {
      el.addEventListener("click", () => this.loadAsset(el.dataset.id));
    });
    listEl.querySelector(".cat-item.active")?.scrollIntoView({ block: "nearest" });
    this._syncStepButtons();
  }

  _clearRefCameraFrustums() {
    this.refCamMeshes = [];
    if (!this.refCamGroup) return;
    while (this.refCamGroup.children.length > 0) {
      disposeThreeGroup(this.refCamGroup.children[0]);
    }
  }

  _clearActiveAsset() {
    if (this.activeGroup) {
      disposeThreeGroup(this.activeGroup);
      this.activeGroup = null;
    }
    if (this.assetRoot) {
      while (this.assetRoot.children.length > 0) {
        disposeThreeGroup(this.assetRoot.children[0]);
      }
    }
    this.activeJoints = [];
    this._clearRefCameraFrustums();
  }

  async loadAsset(assetId, initialViewId = null) {
    const item = this.catalog.find((x) => x.id === assetId || x.id === assetId.replace(/^l6_/, ""))
      || (this.componentCatalog || []).find((x) => x.id === assetId);
    if (!item) return;

    // Cancel any previous in-flight GLB load so two assets can NEVER overlap!
    const seq = ++this._loadSeq;
    if (this._loadAbortCtrl) {
      try { this._loadAbortCtrl.abort(); } catch (_) {}
    }
    const abortCtrl = new AbortController();
    this._loadAbortCtrl = abortCtrl;

    this.exitRefAlign();
    this.activeItem = item;
    this._renderCatalog();

    // Update shareable URL cleanly without reloading page
    const url = new URL(window.location.href);
    url.searchParams.set("id", item.id);
    window.history.replaceState({}, "", url.toString());

    const loader = document.getElementById("vp-loader");
    const loaderMsg = document.getElementById("vp-loader-msg");
    loader.classList.remove("hidden");
    loaderMsg.textContent = `Loading ${item.name} (${item.filename})…`;

    document.getElementById("asset-title").textContent =
      item.reviewNum != null ? `#${item.reviewNum} · ${item.name}` : item.name;
    document.getElementById("asset-subtitle").textContent = item.subtitle;
    const dl = document.getElementById("btn-download");
    dl.href = item.url;
    dl.download = item.filename;

    this._clearActiveAsset();
    this.requestRender();

    const fetchUrl = `${item.url}${item.url.includes("?") ? "&" : "?"}v=${encodeURIComponent(item.build_rev || this.manifestRev || "1")}`;
    let buf;
    try {
      const resp = await fetch(fetchUrl, { signal: abortCtrl.signal });
      if (seq !== this._loadSeq) return;
      if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${item.url}`);
      buf = await resp.arrayBuffer();
      if (seq !== this._loadSeq) return;
    } catch (err) {
      if (err?.name === "AbortError" || seq !== this._loadSeq) return;
      console.error("[AssetStudio] fetch error:", err);
      loaderMsg.textContent = `Error loading ${item.name}: ${err.message}`;
      return;
    }

    const parsed = parseGLBToThreeGroup(
      buf,
      item.isCityAgent ? (mName, gmat) => this._resolveCityAgentMaterial(mName, gmat) : null,
      () => this.requestRender()
    );
    const { group, triCount, materialCount, joints } = parsed;
    if (seq !== this._loadSeq) {
      disposeThreeGroup(group);
      return;
    }

    // Defensive clear right before mount so assetRoot ALWAYS has strictly 1 child!
    this._clearActiveAsset();

    // Recenter on studio origin with ground plane strictly at y = 0
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    group.position.set(-center.x, -box.min.y, -center.z);
    group.updateMatrixWorld(true);
    this.assetRoot.add(group);
    this.activeGroup = group;
    this.activeJoints = joints || [];
    this.activeSize.copy(size);

    // Scale studio plinth, shadow frustum & multi-story interior fill lights cleanly to this asset!
    const hSpan = Math.max(size.x, size.z, 3.0);
    const span = Math.max(size.x, size.y, size.z, 3.0);
    const pScale = Math.max(0.14, Math.min(4.8, (hSpan * 0.78) / 36));
    this.plinth.scale.set(pScale, 1, pScale);
    this.grid.scale.set(pScale, 1, pScale);

    const sc = Math.max(12, span * 0.95);
    this.sunLight.shadow.camera.left = -sc;
    this.sunLight.shadow.camera.right = sc;
    this.sunLight.shadow.camera.top = sc;
    this.sunLight.shadow.camera.bottom = -sc;
    if (span > 70) {
      this.sunLight.shadow.camera.near = 1.0;
      this.sunLight.shadow.camera.far = Math.max(140, span * 3.5);
    }
    this.sunLight.shadow.camera.updateProjectionMatrix();

    // Distribute 3 warm interior point lights along the asset's longer horizontal axis (and mid-atrium elevation on tall buildings)!
    const longX = size.x >= size.z;
    const isTall = size.y > 14.0;
    for (let i = 0; i < this.interiorLights.length; i++) {
      const f = (i - 1) * 0.28;
      const pl = this.interiorLights[i];
      const ly = isTall
        ? (i === 1 ? Math.min(size.y * 0.48, 12.0) : Math.min(4.0, size.y * 0.25))
        : Math.min(2.6, size.y * 0.42);
      pl.position.set(longX ? f * size.x : 0, ly, longX ? 0 : f * size.z);
      pl.distance = isTall ? Math.max(20, hSpan * 0.95) : Math.max(12, hSpan * 0.85);
      pl.intensity = this.interiorLightOn && !item.isSculpted ? (isTall ? 28.0 : 16.0) : 0.0;
    }

    // Configure Z-slice slider range to asset height!
    const maxH = Math.max(2.0, Math.ceil((size.y + 0.5) * 10) / 10);
    const sSl = document.getElementById("slider-slice");
    sSl.min = "0.5";
    sSl.max = String(maxH);
    sSl.value = String(maxH);
    this.setSliceY(null);
    this.setGlassXray(false);
    this.setHideExtWalls(false);

    // Reset CityAgent look & articulation
    this.lookCtrl.mode = "rgb";
    this.lookCtrl.articulationQ = 0;
    this.lookCtrl.highlightMoving = false;
    this.lookCtrl.isPlaying = false;
    document.getElementById("btn-art-play").textContent = "▶ Play";
    document.getElementById("slider-art").value = "0";
    document.getElementById("val-art").textContent = "0%";
    document.getElementById("chk-hl-moving").checked = false;
    document.querySelectorAll("#look-mode-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === "rgb"));
    document.getElementById("sem-legend").style.display = "none";

    const caSec = document.getElementById("sec-cityagent");
    caSec.style.display = item.isCityAgent ? "block" : "none";
    document.getElementById("ca-joint-pill").textContent = `${this.activeJoints.length} operable joints`;

    // Update top stats pill
    document.getElementById("asset-stats").textContent =
      `${triCount.toLocaleString()} tris · ${materialCount} mats · ${size.x.toFixed(1)}×${size.z.toFixed(1)}×${size.y.toFixed(1)}m · ${Math.round(item.kb || buf.byteLength / 1024)} KB`;

    // Populate Highlights & Real Reference Photos
    const meta = this.studioMeta[item.id] || {};
    const hiSec = document.getElementById("sec-highlights");
    const hiList = document.getElementById("hi-list");
    if (meta.highlights && meta.highlights.length) {
      hiSec.style.display = "block";
      hiList.innerHTML = meta.highlights.map((h) => `<li>${h}</li>`).join("");
    } else {
      hiSec.style.display = "none";
    }

    const refSec = document.getElementById("sec-refs");
    this.activeRefPhotos = meta.ref_photos || [];
    this.refFilter = "all";
    if (this.activeRefPhotos.length) {
      refSec.style.display = "block";
      this._renderRefCards();
    } else {
      refSec.style.display = "none";
    }

    // Build dynamic bottom camera view chips!
    const views = this._buildViewsForAsset(item, size, meta);
    this.activeViews = views;
    const vBar = document.getElementById("view-bar");
    vBar.innerHTML = views
      .map((v) => {
        const isInt = v.slice != null || /walk-in|interior|cutaway|shoe/i.test(v.label);
        return `<button class="v-chip${isInt ? " interior-chip" : ""}" data-vid="${v.id}">${v.label}</button>`;
      })
      .join("");
    vBar.querySelectorAll(".v-chip").forEach((b) => {
      b.addEventListener("click", () => this.applyView(b.dataset.vid, false));
    });

    const pickView = (initialViewId && views.find((v) => v.id === initialViewId)) ? initialViewId : views[0].id;
    this.applyView(pickView, true);
    if (this.showIntCams) {
      const defY = meta.default_slice_y ?? Math.min(3.5, Math.max(2.2, size.y * 0.35));
      this.setSliceY(defY);
      this.setGlassXray(true);
      this.setHideExtWalls(true);
    }
    if (this.showExtCams || this.showIntCams) this._rebuildRefCameraFrustums();
    this.markShadowDirty();

    loader.classList.add("hidden");
  }

  _buildViewsForAsset(item, size, meta) {
    const span = Math.max(size.x, size.y, size.z, 3.0);
    const h = size.y;
    const sliceDef = meta.default_slice_y ?? Math.min(3.5, Math.max(2.2, h * 0.35));

    if (meta.views && meta.views.length) {
      const hasTop = meta.views.some((v) => v.id === "topdown");
      const out = [...meta.views];
      if (!hasTop && !item.isSculpted) {
        out.push({
          id: "topdown",
          label: "Top-Down Floorplan",
          pos: [0.01, Math.max(14, span * 1.15), Math.max(2.5, span * 0.14)],
          target: [0, 1.0, 0],
          slice: sliceDef,
        });
      }
      return out;
    }

    const base = [
      { id: "ext", label: "Exterior 3/4", pos: [span * 0.95, h * 0.68 + 1.5, span * 1.05], target: [0, h * 0.42, 0], slice: null },
      { id: "front", label: "Front Elevation", pos: [0, Math.max(2.2, h * 0.45), span * 1.25], target: [0, h * 0.42, 0], slice: null },
    ];
    if (!item.isSculpted) {
      base.push({
        id: "cutaway",
        label: `Interior Cutaway (z=${sliceDef.toFixed(1)}m)`,
        pos: [span * 0.45, Math.max(11, span * 0.78), span * 0.72],
        target: [0, 1.2, 0],
        slice: sliceDef,
      });
      base.push({
        id: "topdown",
        label: "Top-Down Floorplan",
        pos: [0.01, Math.max(14, span * 1.15), Math.max(2.0, span * 0.12)],
        target: [0, 1.0, 0],
        slice: sliceDef,
      });
    } else {
      base.push({
        id: "closeup",
        label: "Detail Close-Up",
        pos: [span * 0.42, h * 0.56, span * 0.48],
        target: [0, h * 0.48, 0],
        slice: null,
      });
    }
    return base;
  }

  applyView(viewId, instant = false) {
    const v = (this.activeViews || []).find((x) => x.id === viewId);
    if (!v) return;
    document.querySelectorAll("#view-bar .v-chip").forEach((c) => c.classList.toggle("active", c.dataset.vid === viewId));
    this.autoSpin = false;
    document.getElementById("btn-spin").classList.remove("active");

    if (v.slice !== undefined) {
      this.setSliceY(v.slice);
    }
    if (v.xray_glass !== undefined) {
      this.setGlassXray(Boolean(v.xray_glass));
    } else if (v.slice == null) {
      this.setGlassXray(false);
    }
    this.flyTo(v.pos, v.target, instant ? 0 : 0.65);
  }

  setSliceY(yVal) {
    const maxH = Number(document.getElementById("slider-slice").max) || 30;
    const isOff = yVal == null || Number(yVal) >= maxH - 0.15;
    this.sliceEnabled = !isOff;
    this.sliceY = isOff ? maxH + 10 : Number(yVal);
    this.slicePlane.constant = this.sliceY;

    const sSl = document.getElementById("slider-slice");
    sSl.value = String(isOff ? maxH : this.sliceY);
    document.getElementById("val-slice").textContent = isOff ? "Full Exterior" : `Cutaway @ ${this.sliceY.toFixed(1)}m`;
    document.getElementById("val-slice-m").textContent = isOff ? "OFF" : `${this.sliceY.toFixed(1)}m`;

    const planes = this.sliceEnabled ? [this.slicePlane] : [];
    // Apply clipping planes to EVERY RGB material AND CityAgent mode material cleanly!
    for (const m of Object.values(this.lookCtrl.modeMaterials)) {
      m.clippingPlanes = planes;
      m.clipShadows = true;
    }
    this.lookCtrl.movingHighlightMat.clippingPlanes = planes;
    this.lookCtrl.movingHighlightGlassMat.clippingPlanes = planes;
    if (this.activeGroup) {
      this.activeGroup.traverse((obj) => {
        if (!obj.isMesh) return;
        const mats = [];
        if (obj.material) mats.push(obj.material);
        if (obj.userData.rgbMaterial && obj.userData.rgbMaterial !== obj.material) mats.push(obj.userData.rgbMaterial);
        for (const m of mats) {
          m.clippingPlanes = planes;
          m.clipShadows = true;
        }
      });
    }
    this.markShadowDirty();
  }

  _isExteriorShellObj(obj) {
    const nm = `${obj.name || ""} ${obj.userData?.materialName || ""} ${obj.material?.name || ""}`.toLowerCase();
    const keepRe = /(floor|slab|terrazzo|paver|sidewalk|curb|street|asphalt|int_|_int|counter|shelf|shelv|table|chair|booth|stool|cooler|bar|case|display|sign|logo|decal|rug|kilim|duct|pipe|lamp|light|plant|vase|flower|bean|waffle|pizza|book|mug|cup|bag|tv|menu|register|pos|espresso|burner|grill|hood|oven|sink|rack|bin|stanchion|door_handle)/;
    if (keepRe.test(nm)) return false;
    const extRe = /(ext_wall|ext_facade|ext_brick|ext_clap|ext_siding|ext_upper|ext_pier|ext_cornice|ext_parapet|ext_roof|upper_|_roof|roof_|parapet|cornice|fascia|gable|dormer|eave|shingle|pilaster|spandrel|bulkhead|storefront_wall|facade|clapboard|wall_ext|ext_front_wall|ext_side_wall|ext_rear_wall|ext_shell)/;
    return extRe.test(nm);
  }

  _applyVisibilityFlags() {
    if (!this.activeGroup) return;
    this.activeGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = obj.userData.rgbMaterial || obj.material;
      const nm = String(mat?.name || "").toLowerCase();
      const isTransGlass = Boolean(mat?.transparent && !mat?.map) || nm.includes("glass_clear") || nm.includes("glass_window");
      if (isTransGlass && (this.glassXray || this.hideExtWalls)) {
        obj.visible = false;
        return;
      }
      if (this.hideExtWalls && this._isExteriorShellObj(obj)) {
        obj.visible = false;
        return;
      }
      obj.visible = true;
    });
    this.markShadowDirty();
  }

  setGlassXray(on) {
    this.glassXray = Boolean(on);
    const el = document.getElementById("chk-glass-xray");
    if (el) el.checked = this.glassXray;
    this._applyVisibilityFlags();
  }

  setHideExtWalls(on) {
    this.hideExtWalls = Boolean(on);
    const el = document.getElementById("chk-hide-ext-walls");
    if (el) el.checked = this.hideExtWalls;
    this._applyVisibilityFlags();
  }

  setLookMode(mode) {
    if (!this.activeItem?.isCityAgent) return;
    this.lookCtrl.mode = mode;
    document.querySelectorAll("#look-mode-group .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    document.getElementById("sem-legend").style.display = mode === "semantic" ? "flex" : "none";
    this.lookCtrl.applyLookToGroup(this.activeGroup);
    this.setSliceY(this.sliceEnabled ? this.sliceY : null);
    this.markShadowDirty();
  }

  setArticulation(q) {
    const clamped = Math.max(0, Math.min(1, Number(q) || 0));
    this.lookCtrl.articulationQ = clamped;
    const pct = Math.round(clamped * 100);
    document.getElementById("val-art").textContent = `${pct}%`;
    document.getElementById("slider-art").value = String(pct);
    this.lookCtrl.applyArticulationToJoints(this.activeJoints, clamped);
    this.markShadowDirty();
  }

  setSunAngle(deg) {
    const rad = (Number(deg) * Math.PI) / 180;
    const r = 82;
    this.sunLight.position.set(Math.sin(rad) * r, 86, Math.cos(rad) * r);
    document.getElementById("val-sun").textContent = `${Math.round(deg)}°`;
    this.markShadowDirty();
  }

  _refBadgeMeta(status) {
    const s = String(status || "COLLAGE_REVIEW").toUpperCase();
    if (s === "VALID_CURRENT") return { cls: "valid", txt: "✓ VALID" };
    if (s === "OUTDATED") return { cls: "outdated", txt: "⚠ OUTDATED" };
    if (s === "WRONG_BUILDING") return { cls: "wrong", txt: "✕ WRONG TARGET" };
    return { cls: "review", txt: "ℹ REVIEW" };
  }

  _escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _computeRefCameraPose(rp, idx, extIdx, extTotal, intIdx, intTotal, size) {
    const hSpan = Math.max(size.x, size.z, 4.0);
    const h = Math.max(size.y, 3.0);
    const isInt = rp.view_type === "interior";
    const cp = rp.camera_pose;
    if (cp && typeof cp.azimuth_deg === "number") {
      const az = (cp.azimuth_deg * Math.PI) / 180;
      const el = ((cp.elevation_deg ?? (isInt ? 10 : 12)) * Math.PI) / 180;
      const df = cp.dist_factor ?? (isInt ? 0.6 : 1.15);
      const dist = isInt ? Math.max(2.6, hSpan * Math.min(0.85, df)) : Math.max(5.5, hSpan * df + 2.5);
      const tn = Array.isArray(cp.target_norm) && cp.target_norm.length === 3 ? cp.target_norm : [0, 0.35, 0];
      const target = new THREE.Vector3(tn[0] * size.x, Math.max(0.6, tn[1] * h), tn[2] * size.z);
      const pos = new THREE.Vector3(
        target.x + dist * Math.cos(el) * Math.sin(az),
        Math.max(isInt ? 1.4 : 1.6, target.y + dist * Math.sin(el)),
        target.z + dist * Math.cos(el) * Math.cos(az)
      );
      return { pos, target, fovDeg: cp.fov_deg || 48, viewType: isInt ? "interior" : "exterior", region: cp.region || "" };
    }
    if (isInt) {
      const frac = intTotal > 1 ? intIdx / intTotal : 0;
      const ang = frac * Math.PI * 2 + 0.35;
      const r = Math.max(2.4, Math.min(hSpan * 0.42, 7.5));
      const target = new THREE.Vector3(0, Math.min(1.6, h * 0.25), 0);
      const pos = new THREE.Vector3(Math.sin(ang) * r, Math.min(2.8, h * 0.42), Math.cos(ang) * r);
      return { pos, target, fovDeg: 54, viewType: "interior", region: "Ground Interior" };
    }
    const isFull360 = this.activeItem?.category === "block" || this.activeItem?.category === "landmark";
    const frac = extTotal > 1 ? extIdx / (isFull360 ? extTotal : extTotal - 1) : 0.5;
    const azDeg = isFull360 ? -150 + frac * 360 : -62 + frac * 124;
    const az = (azDeg * Math.PI) / 180;
    const el = ((8 + (extIdx % 3) * 6) * Math.PI) / 180;
    const dist = Math.max(7.5, hSpan * 0.92 + 5.0);
    const target = new THREE.Vector3(0, Math.min(3.4, h * 0.40), 0);
    const pos = new THREE.Vector3(
      target.x + dist * Math.cos(el) * Math.sin(az),
      Math.max(1.8, target.y + dist * Math.sin(el)),
      target.z + dist * Math.cos(el) * Math.cos(az)
    );
    return { pos, target, fovDeg: 46, viewType: "exterior", region: "" };
  }

  _rebuildRefCameraFrustums() {
    this._clearRefCameraFrustums();
    if ((!this.showExtCams && !this.showIntCams) || !this.activeItem || !this.activeRefPhotos.length) {
      this.requestRender();
      return;
    }
    const size = this.activeSize;
    const hSpan = Math.max(size.x, size.z, 4.0);
    const planeDist = Math.max(1.1, Math.min(3.4, hSpan * 0.13));
    const extList = this.activeRefPhotos.filter((r) => r.view_type !== "interior");
    const intList = this.activeRefPhotos.filter((r) => r.view_type === "interior");
    let ei = 0, ii = 0;

    this.activeRefPhotos.forEach((rp, idx) => {
      const isInt = rp.view_type === "interior";
      const curEi = isInt ? 0 : ei++;
      const curIi = isInt ? ii++ : 0;
      if (isInt ? !this.showIntCams : !this.showExtCams) return;
      const pose = this._computeRefCameraPose(rp, idx, curEi, extList.length, curIi, intList.length, size);
      const colHex = isInt ? 0xf5c35b : 0x4da3ff;
      const g = new THREE.Group();
      g.position.copy(pose.pos);
      g.lookAt(pose.target);

      const distToTgt = pose.pos.distanceTo(pose.target);
      const halfH = Math.tan(((pose.fovDeg || 48) * Math.PI) / 360) * planeDist;
      const halfW = halfH * (4 / 3);

      // Camera optical center node
      const nodeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(0.14, planeDist * 0.09), 12, 10),
        new THREE.MeshBasicMaterial({ color: colHex })
      );
      nodeMesh.userData.ownsMaterial = true;
      g.add(nodeMesh);

      // Frustum pyramid wireframe pointing toward +Z (lookAt convention)
      const c = [
        [-halfW, -halfH, planeDist],
        [halfW, -halfH, planeDist],
        [halfW, halfH, planeDist],
        [-halfW, halfH, planeDist],
      ];
      const verts = [];
      for (let k = 0; k < 4; k++) {
        verts.push(0, 0, 0, ...c[k]);
        verts.push(...c[k], ...c[(k + 1) % 4]);
      }
      // Sightline from optical center to observed target region on the building
      verts.push(0, 0, planeDist, 0, 0, distToTgt);
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      const fMat = new THREE.LineBasicMaterial({ color: colHex, transparent: true, opacity: 0.78 });
      const lines = new THREE.LineSegments(fGeo, fMat);
      lines.userData.ownsMaterial = true;
      g.add(lines);

      // Target region ring on the observed face
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.18, planeDist * 0.14), Math.max(0.28, planeDist * 0.21), 20),
        new THREE.MeshBasicMaterial({ color: colHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.position.set(0, 0, distToTgt);
      ring.userData.ownsMaterial = true;
      g.add(ring);

      // Back-projected textured reference image plane (clickable to align camera!)
      const tex = this.refTexLoader.load(rp.url, () => this.requestRender());
      tex.colorSpace = THREE.SRGBColorSpace;
      const pMat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.94,
      });
      const imgPlane = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, halfH * 2), pMat);
      imgPlane.position.set(0, 0, -planeDist * 0.12);
      imgPlane.userData = { ownsMaterial: true, refPhoto: rp, refPose: pose };
      g.userData.ownedTextures = [tex];
      g.add(imgPlane);
      this.refCamMeshes.push(imgPlane);

      this.refCamGroup.add(g);
    });
    this.requestRender();
  }

  toggleExtCameras(forceVal = null) {
    this.showExtCams = forceVal != null ? Boolean(forceVal) : !this.showExtCams;
    const btn = document.getElementById("btn-ext-cams");
    if (btn) btn.classList.toggle("active", this.showExtCams);
    if (this.showExtCams) {
      this.refFilter = "exterior";
      this._renderRefCards();
    }
    this._rebuildRefCameraFrustums();
    this.requestRender();
  }

  toggleIntCameras(forceVal = null) {
    this.showIntCams = forceVal != null ? Boolean(forceVal) : !this.showIntCams;
    const btn = document.getElementById("btn-int-cams");
    if (btn) btn.classList.toggle("active", this.showIntCams);
    if (this.showIntCams) {
      const meta = this.studioMeta[this.activeItem?.id] || {};
      const y = meta.default_slice_y ?? Math.min(3.5, Math.max(2.2, this.activeSize.y * 0.35));
      this.setSliceY(y);
      this.setGlassXray(true);
      this.setHideExtWalls(true);
      this.refFilter = "interior";
      this._renderRefCards();
    } else {
      this.setHideExtWalls(false);
      this.setGlassXray(false);
      this.setSliceY(null);
    }
    this._rebuildRefCameraFrustums();
    this.requestRender();
  }

  toggleRefCameras(forceVal = null) {
    const next = forceVal != null ? Boolean(forceVal) : !(this.showExtCams && this.showIntCams);
    this.toggleExtCameras(next);
    this.toggleIntCameras(next);
  }

  alignToRefPhoto(rp, pose) {
    if (!rp || !pose) return;
    if (pose.viewType === "interior") {
      const meta = this.studioMeta[this.activeItem?.id] || {};
      const y = meta.default_slice_y ?? Math.min(3.5, Math.max(2.2, this.activeSize.y * 0.35));
      this.setSliceY(y);
      this.setGlassXray(true);
    }
    this.flyTo([pose.pos.x, pose.pos.y, pose.pos.z], [pose.target.x, pose.target.y, pose.target.z], 0.55);
    const ghost = document.getElementById("ref-ghost-img");
    const bar = document.getElementById("ref-align-bar");
    const lbl = document.getElementById("ref-align-label");
    const sl = document.getElementById("slider-ref-ghost");
    const val = document.getElementById("val-ref-ghost");
    if (ghost && bar) {
      ghost.src = rp.url;
      ghost.style.display = "block";
      const op = Number(sl?.value ?? 35);
      ghost.style.opacity = String(op / 100);
      if (val) val.textContent = `${op}%`;
      if (lbl) lbl.textContent = `${pose.viewType === "interior" ? "INT" : "EXT"} · ${rp.label}`;
      bar.classList.add("open");
    }
  }

  exitRefAlign() {
    const ghost = document.getElementById("ref-ghost-img");
    const bar = document.getElementById("ref-align-bar");
    if (ghost) ghost.style.display = "none";
    if (bar) bar.classList.remove("open");
  }

  _loadRefVerdicts() {
    try {
      const raw = localStorage.getItem(REF_VERDICT_KEY);
      const obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === "object") ? obj : {};
    } catch (_) {
      return {};
    }
  }

  _saveRefVerdict(assetId, rp, verdict) {
    const map = this._loadRefVerdicts();
    const key = `${assetId}|${rp.url}`;
    if (map[key]?.verdict === verdict) {
      delete map[key];
    } else {
      map[key] = {
        asset_id: assetId,
        photo_url: rp.url,
        source_url: rp.source_url || "",
        maps_url: rp.maps_url || "",
        label: rp.label || "",
        verdict,
        timestamp: new Date().toISOString(),
      };
    }
    try { localStorage.setItem(REF_VERDICT_KEY, JSON.stringify(map)); } catch (_) {}
    this._syncRefVerdictExportBtns();
  }

  _syncRefVerdictExportBtns() {
    const n = Object.keys(this._loadRefVerdicts()).length;
    const b1 = document.getElementById("btn-export-ref-fixes");
    const b2 = document.getElementById("btn-audit-export-fixes");
    if (b1) {
      b1.textContent = `⬇ Fixes (${n})`;
      b1.style.display = n > 0 ? "inline-flex" : "none";
    }
    if (b2) {
      b2.textContent = `⬇ Export Corrections (${n})`;
      b2.style.display = n > 0 ? "inline-flex" : "none";
    }
  }

  _exportRefVerdicts() {
    const map = this._loadRefVerdicts();
    const items = Object.values(map);
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), count: items.length, items }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "harvard_ref_corrections.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  _renderRefSourceLink(rp) {
    if (rp.source_url && /^https?:\/\//i.test(rp.source_url)) {
      let host = "Source";
      try { host = new URL(rp.source_url).hostname.replace(/^www\./, ""); } catch (_) {}
      return `<a class="ref-src-link" href="${this._escHtml(rp.source_url)}" target="_blank" rel="noopener" title="${this._escHtml(rp.source_url)}">🔗 ${this._escHtml(host)} ↗</a>`;
    }
    if (rp.maps_url && /^https?:\/\//i.test(rp.maps_url)) {
      return `<a class="ref-src-link" href="${this._escHtml(rp.maps_url)}" target="_blank" rel="noopener" title="Search on Google Maps">🗺 Maps Ref ↗</a>`;
    }
    return "";
  }

  _renderRefCards() {
    const refGrid = document.getElementById("ref-grid");
    const all = this.activeRefPhotos || [];
    const verdicts = this._loadRefVerdicts();
    const aid = this.activeItem?.id || "";
    this._syncRefVerdictExportBtns();
    const extCnt = all.filter((r) => r.view_type === "exterior").length;
    const intCnt = all.filter((r) => r.view_type === "interior").length;
    const tabs = document.querySelectorAll("#ref-tabs .ref-tab");
    tabs.forEach((t) => {
      const k = t.dataset.rf;
      if (k === "all") t.textContent = `All (${all.length})`;
      else if (k === "exterior") t.textContent = `Exterior (${extCnt})`;
      else if (k === "interior") t.textContent = `Interior (${intCnt})`;
      t.classList.toggle("active", k === this.refFilter);
    });
    const list = all.filter((r) => this.refFilter === "all" || r.view_type === this.refFilter);
    refGrid.innerHTML = list.length
      ? list
          .map((rp) => {
            const globalIdx = all.indexOf(rp);
            const bm = this._refBadgeMeta(rp.validity_status);
            const vt = rp.view_type === "interior" ? "int" : "ext";
            const vtTxt = vt === "int" ? "INTERIOR" : "EXTERIOR";
            const note = rp.annotation_note || "";
            const era = rp.estimated_era || "";
            const posBadge = rp.camera_pose?.region ? ` · ${rp.camera_pose.region}` : "";
            const uv = verdicts[`${aid}|${rp.url}`]?.verdict || "";
            const cardCls = uv === "valid" ? " user-ok" : (uv === "wrong_shop" ? " user-wrong" : (uv === "outdated" ? " user-old" : ""));
            let tierPill = "";
            if (rp.view_type === "interior" && rp.registration_tier) {
              const t = String(rp.registration_tier).toUpperCase();
              if (t.includes("TIER_1")) tierPill = `<span class="r-pill t1" title="Anchored to exterior door/window/logo">T1 ANCHOR</span>`;
              else if (t.includes("TIER_2")) tierPill = `<span class="r-pill t2" title="Overlaps Tier-1 interior fixtures">T2 OVERLAP</span>`;
              else tierPill = `<span class="r-pill t3" title="Close-up / detail item placed hierarchically last">T3 DETAIL</span>`;
            }
            const srcLink = this._renderRefSourceLink(rp);
            return `
            <div class="ref-card${cardCls}" data-gidx="${globalIdx}" data-src="${this._escHtml(rp.url)}" data-cap="${this._escHtml(rp.label)}" data-note="${this._escHtml(`[${vtTxt} · ${bm.txt} · ${era}] ${note}`)}">
              <div class="ref-card-meta">
                <span class="r-pill ${vt}">${vtTxt}</span>
                <span class="r-pill ${bm.cls}">${bm.txt}</span>
                ${tierPill}
                <span class="r-era">${this._escHtml(era)}</span>
              </div>
              <img src="${this._escHtml(rp.url)}" alt="${this._escHtml(rp.label)}" />
              <div class="ref-cap">
                <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;">${this._escHtml(rp.label)}${this._escHtml(posBadge)}</span>
                <button class="ref-align-btn" type="button" data-gidx="${globalIdx}" title="Fly camera to reference viewpoint with overlay">👁 Align Cam</button>
              </div>
              ${note ? `<div class="ref-note">${this._escHtml(note)}</div>` : ""}
              ${srcLink ? `<div style="padding:0 8px 5px;background:rgba(15,25,43,0.92);">${srcLink}</div>` : ""}
              <div class="ref-verdict-row">
                <button class="rv-btn ok${uv === "valid" ? " active" : ""}" type="button" data-gidx="${globalIdx}" data-v="valid" title="Confirm this photo matches the exact shop">✓ Valid</button>
                <button class="rv-btn bad${uv === "wrong_shop" ? " active" : ""}" type="button" data-gidx="${globalIdx}" data-v="wrong_shop" title="Flag this photo as a different/wrong shop">✕ Wrong Shop</button>
                <button class="rv-btn old${uv === "outdated" ? " active" : ""}" type="button" data-gidx="${globalIdx}" data-v="outdated" title="Flag as outdated/renovated">⏳ Outdated</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div style="font-size:10.5px;color:#8ea6c7;padding:8px 2px;">No ${this.refFilter} reference photos assigned to this asset yet.</div>`;
    refGrid.querySelectorAll(".ref-src-link").forEach((a) => {
      a.addEventListener("click", (e) => e.stopPropagation());
    });
    refGrid.querySelectorAll(".rv-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const rp = all[Number(b.dataset.gidx)];
        if (!rp) return;
        this._saveRefVerdict(aid, rp, b.dataset.v);
        this._renderRefCards();
      });
    });
    refGrid.querySelectorAll(".ref-align-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        const gi = Number(b.dataset.gidx);
        const rp = all[gi];
        if (!rp) return;
        const eList = all.filter((r) => r.view_type !== "interior");
        const iList = all.filter((r) => r.view_type === "interior");
        const eIdx = eList.indexOf(rp);
        const iIdx = iList.indexOf(rp);
        const pose = this._computeRefCameraPose(rp, gi, Math.max(0, eIdx), eList.length, Math.max(0, iIdx), iList.length, this.activeSize);
        this.alignToRefPhoto(rp, pose);
      });
    });
    refGrid.querySelectorAll(".ref-card").forEach((c) => {
      c.addEventListener("click", () => this._openLightbox(c.dataset.src, c.dataset.cap, c.dataset.note));
    });
  }

  _renderAuditModal() {
    const tbody = document.getElementById("audit-tbody");
    const statsEl = document.getElementById("audit-stats");
    const q = this.auditSearch.trim().toLowerCase();
    const verdicts = this._loadRefVerdicts();
    this._syncRefVerdictExportBtns();
    let totAssets = 0, totPh = 0, totExt = 0, totInt = 0, totVal = 0, totFlag = 0;
    const rows = [];
    for (const it of this.catalog || []) {
      if (this.auditCatFilter !== "all" && it.category !== this.auditCatFilter) continue;
      const meta = this.studioMeta[it.id] || {};
      const rps = meta.ref_photos || [];
      const matching = rps.filter((rp) => {
        const isValid = rp.validity_status === "VALID_CURRENT" && rp.matches_target !== false;
        if (this.auditStFilter === "valid" && !isValid) return false;
        if (this.auditStFilter === "flagged" && isValid) return false;
        if (q) {
          const hay = `${it.name} ${it.id} ${rp.label} ${rp.annotation_note} ${rp.validity_status} ${rp.view_type} ${rp.source_url || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (!matching.length) continue;
      totAssets++;
      rows.push(`<tr class="asset-grp"><td colspan="6">${it.reviewNum != null ? `#${it.reviewNum} · ` : ""}${this._escHtml(it.name)} <span style="color:#89b8ff;font-weight:500;">(${this._escHtml(it.id)} · ${String(it.category || "building").toUpperCase()} · ${matching.length} shown)</span></td></tr>`);
      for (const rp of matching) {
        totPh++;
        if (rp.view_type === "interior") totInt++; else totExt++;
        const isValid = rp.validity_status === "VALID_CURRENT" && rp.matches_target !== false;
        if (isValid) totVal++; else totFlag++;
        const bm = this._refBadgeMeta(rp.validity_status);
        const vt = rp.view_type === "interior" ? "int" : "ext";
        const vtTxt = vt === "int" ? "INTERIOR" : "EXTERIOR";
        const uv = verdicts[`${it.id}|${rp.url}`]?.verdict || "";
        const srcLink = this._renderRefSourceLink(rp);
        rows.push(`
          <tr>
            <td><img class="audit-thumb" src="${this._escHtml(rp.url)}" alt="" data-src="${this._escHtml(rp.url)}" data-cap="${this._escHtml(rp.label)}" data-note="${this._escHtml(`[${vtTxt} · ${bm.txt}] ${rp.annotation_note || ""}`)}" /></td>
            <td><strong>${this._escHtml(rp.label)}</strong><div style="margin-top:3px;">${srcLink}</div></td>
            <td><span class="r-pill ${vt}">${vtTxt}</span></td>
            <td><span class="r-pill ${bm.cls}">${bm.txt}</span></td>
            <td style="white-space:nowrap;">
              <button class="rv-btn ok${uv === "valid" ? " active" : ""}" data-aid="${this._escHtml(it.id)}" data-url="${this._escHtml(rp.url)}" data-v="valid">✓</button>
              <button class="rv-btn bad${uv === "wrong_shop" ? " active" : ""}" data-aid="${this._escHtml(it.id)}" data-url="${this._escHtml(rp.url)}" data-v="wrong_shop">✕</button>
              <button class="rv-btn old${uv === "outdated" ? " active" : ""}" data-aid="${this._escHtml(it.id)}" data-url="${this._escHtml(rp.url)}" data-v="outdated">⏳</button>
            </td>
            <td style="line-height:1.35;">${this._escHtml(rp.annotation_note || "")}</td>
          </tr>`);
      }
    }
    statsEl.innerHTML = `<span><b>${totAssets}</b> assets</span><span><b>${totPh}</b> photos (${totExt} ext / ${totInt} int)</span><span style="color:#8ff8ce;"><b>${totVal}</b> valid</span><span style="color:#fcd381;"><b>${totFlag}</b> flagged</span>`;
    tbody.innerHTML = rows.join("") || `<tr><td colspan="6" style="padding:18px;text-align:center;color:#8ea6c7;">No matching reference photos.</td></tr>`;
    tbody.querySelectorAll(".audit-thumb").forEach((img) => {
      img.addEventListener("click", () => this._openLightbox(img.dataset.src, img.dataset.cap, img.dataset.note));
    });
    tbody.querySelectorAll(".rv-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const meta = this.studioMeta[b.dataset.aid] || {};
        const rp = (meta.ref_photos || []).find((x) => x.url === b.dataset.url);
        if (!rp) return;
        this._saveRefVerdict(b.dataset.aid, rp, b.dataset.v);
        this._renderAuditModal();
        if (this.activeItem?.id === b.dataset.aid) this._renderRefCards();
      });
    });
  }

  _openLightbox(src, cap, note) {
    document.getElementById("lightbox-img").src = src;
    document.getElementById("lightbox-cap").textContent = cap || "";
    const nEl = document.getElementById("lightbox-note");
    if (nEl) nEl.textContent = note || "";
    document.getElementById("lightbox").classList.add("open");
  }

  _bindUI() {
    document.getElementById("btn-toggle-cat").addEventListener("click", (e) => {
      const p = document.getElementById("catalog-panel");
      p.classList.toggle("collapsed");
      e.currentTarget.classList.toggle("active", !p.classList.contains("collapsed"));
      setTimeout(() => this._resize(), 220);
    });
    document.getElementById("btn-ext-cams")?.addEventListener("click", () => this.toggleExtCameras());
    document.getElementById("btn-int-cams")?.addEventListener("click", () => this.toggleIntCameras());
    document.getElementById("chk-hide-ext-walls")?.addEventListener("change", (e) => {
      this.setHideExtWalls(e.target.checked);
    });
    document.getElementById("slider-ref-ghost")?.addEventListener("input", (e) => {
      const v = Number(e.target.value);
      const ghost = document.getElementById("ref-ghost-img");
      if (ghost) ghost.style.opacity = String(v / 100);
      const valEl = document.getElementById("val-ref-ghost");
      if (valEl) valEl.textContent = `${v}%`;
    });
    document.getElementById("btn-exit-ref-align")?.addEventListener("click", () => this.exitRefAlign());
    document.getElementById("btn-prev-asset")?.addEventListener("click", () => this.stepAsset(-1));
    document.getElementById("btn-next-asset")?.addEventListener("click", () => this.stepAsset(1));
    document.getElementById("btn-toggle-insp").addEventListener("click", (e) => {
      const p = document.getElementById("inspector-panel");
      p.classList.toggle("collapsed");
      e.currentTarget.classList.toggle("active", !p.classList.contains("collapsed"));
      setTimeout(() => this._resize(), 220);
    });
    document.getElementById("btn-spin").addEventListener("click", (e) => {
      this.autoSpin = !this.autoSpin;
      e.currentTarget.classList.toggle("active", this.autoSpin);
    });
    document.getElementById("cat-search").addEventListener("input", (e) => {
      this.searchQuery = e.target.value || "";
      this._renderCatalog();
    });
    document.querySelectorAll("#catalog-panel .cf-btn").forEach((b) => {
      b.addEventListener("click", () => {
        this.filterKind = b.dataset.filter;
        document.querySelectorAll("#catalog-panel .cf-btn").forEach((x) => x.classList.toggle("active", x === b));
        this._renderCatalog();
      });
    });
    document.getElementById("btn-export-ref-fixes")?.addEventListener("click", () => this._exportRefVerdicts());
    document.getElementById("btn-audit-export-fixes")?.addEventListener("click", () => this._exportRefVerdicts());

    // Z-Slice Cutaway Controls
    document.getElementById("slider-slice").addEventListener("input", (e) => {
      this.setSliceY(Number(e.target.value));
    });
    document.getElementById("btn-peel-interior").addEventListener("click", () => {
      const meta = this.studioMeta[this.activeItem?.id] || {};
      const y = meta.default_slice_y ?? Math.min(3.5, Math.max(2.2, this.activeSize.y * 0.35));
      this.setSliceY(y);
      const cutV = (this.activeViews || []).find((v) => v.id === "cutaway");
      if (cutV) this.flyTo(cutV.pos, cutV.target, 0.55);
    });
    document.getElementById("btn-full-exterior").addEventListener("click", () => {
      this.setSliceY(null);
      this.setGlassXray(false);
      this.setHideExtWalls(false);
    });
    document.getElementById("chk-glass-xray").addEventListener("change", (e) => {
      this.setGlassXray(e.target.checked);
    });
    document.getElementById("chk-int-light").addEventListener("change", (e) => {
      this.interiorLightOn = e.target.checked;
      for (const pl of this.interiorLights) {
        pl.intensity = this.interiorLightOn && !this.activeItem?.isSculpted ? 16.0 : 0.0;
      }
      this.requestRender();
    });

    // CityAgent Controls
    document.querySelectorAll("#look-mode-group .seg-btn").forEach((b) => {
      b.addEventListener("click", () => this.setLookMode(b.dataset.mode));
    });
    document.getElementById("slider-art").addEventListener("input", (e) => {
      this.lookCtrl.isPlaying = false;
      document.getElementById("btn-art-play").textContent = "▶ Play";
      this.setArticulation(Number(e.target.value) / 100);
    });
    document.getElementById("btn-art-play").addEventListener("click", () => {
      this.lookCtrl.isPlaying = !this.lookCtrl.isPlaying;
      document.getElementById("btn-art-play").textContent = this.lookCtrl.isPlaying ? "⏸ Pause" : "▶ Play";
    });
    document.getElementById("chk-hl-moving").addEventListener("change", (e) => {
      this.lookCtrl.highlightMoving = e.target.checked;
      this.lookCtrl.applyLookToGroup(this.activeGroup);
      this.setSliceY(this.sliceEnabled ? this.sliceY : null);
    });
    document.getElementById("slider-sun").addEventListener("input", (e) => {
      this.setSunAngle(Number(e.target.value));
    });

    document.getElementById("lightbox").addEventListener("click", () => {
      document.getElementById("lightbox").classList.remove("open");
    });

    document.querySelectorAll("#ref-tabs .ref-tab").forEach((b) => {
      b.addEventListener("click", () => {
        this.refFilter = b.dataset.rf;
        this._renderRefCards();
      });
    });

    const aModal = document.getElementById("audit-modal");
    document.getElementById("btn-audit-table")?.addEventListener("click", () => {
      this._renderAuditModal();
      aModal.classList.add("open");
    });
    document.getElementById("btn-close-audit")?.addEventListener("click", () => aModal.classList.remove("open"));
    aModal?.addEventListener("click", (e) => { if (e.target === aModal) aModal.classList.remove("open"); });
    document.querySelectorAll(".audit-cat-btn").forEach((b) => {
      b.addEventListener("click", () => {
        this.auditCatFilter = b.dataset.acat;
        document.querySelectorAll(".audit-cat-btn").forEach((x) => x.classList.toggle("active", x === b));
        this._renderAuditModal();
      });
    });
    document.querySelectorAll(".audit-st-btn").forEach((b) => {
      b.addEventListener("click", () => {
        this.auditStFilter = b.dataset.ast;
        document.querySelectorAll(".audit-st-btn").forEach((x) => x.classList.toggle("active", x === b));
        this._renderAuditModal();
      });
    });
    document.getElementById("audit-search")?.addEventListener("input", (e) => {
      this.auditSearch = e.target.value || "";
      this._renderAuditModal();
    });
  }

  // ---------------- Camera Orbit, Pan, Macro Zoom (0.15m) & WASD Walk-In ----------------
  _setSphericalFromPos(pos, tgt) {
    const off = pos.clone().sub(tgt);
    const r = Math.max(0.15, off.length());
    this.spherical.radius = r;
    this.spherical.phi = Math.max(0.03, Math.min(Math.PI * 0.92, Math.acos(Math.max(-1, Math.min(1, off.y / r)))));
    this.spherical.theta = Math.atan2(off.x, off.z);
  }

  _syncCamera() {
    const { radius, phi, theta } = this.spherical;
    const sinP = Math.sin(phi);
    this.camera.position.set(
      this.target.x + radius * sinP * Math.sin(theta),
      Math.max(0.12, this.target.y + radius * Math.cos(phi)),
      this.target.z + radius * sinP * Math.cos(theta)
    );
    const targetNear = Math.max(0.03, Math.min(0.65, radius * 0.012));
    if (Math.abs(targetNear - this.camera.near) > 0.003) {
      this.camera.near = targetNear;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.target);
    this.requestRender();
  }

  flyTo(posArr, tgtArr, durationSec = 0.65) {
    const dstPos = new THREE.Vector3(posArr[0], posArr[1], posArr[2]);
    const dstTgt = new THREE.Vector3(tgtArr[0], tgtArr[1], tgtArr[2]);
    if (durationSec <= 0.01) {
      this.camAnim = null;
      this.target.copy(dstTgt);
      this._setSphericalFromPos(dstPos, dstTgt);
      this._syncCamera();
      return;
    }
    this.camAnim = {
      t0: performance.now(),
      dur: durationSec * 1000,
      srcPos: this.camera.position.clone(),
      srcTgt: this.target.clone(),
      dstPos,
      dstTgt,
    };
  }

  _bindNavigation() {
    let dragging = false;
    let mode = "orbit";
    let lastX = 0, lastY = 0;
    let downX = 0, downY = 0;

    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener("pointerdown", (e) => {
      this.camAnim = null;
      this.autoSpin = false;
      document.getElementById("btn-spin").classList.remove("active");
      dragging = true;
      mode = (e.button === 2 || e.shiftKey) ? "pan" : "orbit";
      lastX = e.clientX;
      lastY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (mode === "orbit") {
        this.spherical.theta -= dx * 0.006;
        this.spherical.phi = Math.max(0.03, Math.min(Math.PI * 0.92, this.spherical.phi - dy * 0.0055));
      } else {
        const ps = Math.max(0.0025, this.spherical.radius * 0.0014);
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
        this.target.addScaledVector(right, -dx * ps);
        this.target.addScaledVector(up, dy * ps);
      }
      this._syncCamera();
    });
    this.canvas.addEventListener("pointerup", (e) => {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      dragging = false;
      if (moved < 5 && (this.showExtCams || this.showIntCams) && this.refCamMeshes.length) {
        const rect = this.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.raycaster.setFromCamera(ndc, this.camera);
        const hits = this.raycaster.intersectObjects(this.refCamMeshes, false);
        if (hits.length) {
          const ud = hits[0].object.userData;
          this.alignToRefPhoto(ud.refPhoto, ud.refPose);
        }
      }
    });

    this.canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.camAnim = null;
      const factor = Math.pow(1.0016, e.deltaY);
      this.spherical.radius = Math.max(0.15, Math.min(260, this.spherical.radius * factor));
      this._syncCamera();
    }, { passive: false });

    window.addEventListener("keydown", (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "[") {
        this.stepAsset(-1);
        return;
      }
      if (e.key === "]") {
        this.stepAsset(1);
        return;
      }
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameMs) / 1000));
    this._lastFrameMs = now;

    if (this.camAnim) {
      const t = Math.min(1, (now - this.camAnim.t0) / this.camAnim.dur);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const pos = this.camAnim.srcPos.clone().lerp(this.camAnim.dstPos, ease);
      const tgt = this.camAnim.srcTgt.clone().lerp(this.camAnim.dstTgt, ease);
      this.target.copy(tgt);
      this._setSphericalFromPos(pos, tgt);
      this._syncCamera();
      if (t >= 1) this.camAnim = null;
    } else if (this.autoSpin) {
      this.spherical.theta += dt * 0.45;
      this._syncCamera();
    }

    // Smooth WASD / QE walk-in camera translation
    if (this.keys.size > 0) {
      const spd = Math.max(1.2, this.spherical.radius * 0.45) * dt;
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-4) fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      let moved = false;
      if (this.keys.has("w")) { this.target.addScaledVector(fwd, spd); moved = true; }
      if (this.keys.has("s")) { this.target.addScaledVector(fwd, -spd); moved = true; }
      if (this.keys.has("d")) { this.target.addScaledVector(right, spd); moved = true; }
      if (this.keys.has("a")) { this.target.addScaledVector(right, -spd); moved = true; }
      if (this.keys.has("e")) { this.target.y += spd * 0.65; moved = true; }
      if (this.keys.has("q")) { this.target.y = Math.max(0.2, this.target.y - spd * 0.65); moved = true; }
      if (moved) this._syncCamera();
    }

    const q = this.lookCtrl.tick(dt);
    if (q !== null) {
      this.setArticulation(q);
    }

    if (this._needsRender || this._shadowDirty) {
      if (this._shadowDirty) {
        this.renderer.shadowMap.needsUpdate = true;
        this._shadowDirty = false;
      }
      this.renderer.render(this.scene, this.camera);
      this._needsRender = false;
    }
  }

  _exposeHandle() {
    window.__PERF_STATS__ = () => ({
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    });
    window.__assetStudio = {
      loadAsset: (id, viewId) => this.loadAsset(id, viewId),
      applyView: (vid, instant = true) => this.applyView(vid, instant),
      setSliceY: (y) => this.setSliceY(y),
      setGlassXray: (on) => this.setGlassXray(on),
      setLookMode: (m) => this.setLookMode(m),
      setArticulation: (q) => this.setArticulation(q),
      flyTo: (p, t) => this.flyTo(p, t, 0),
      getCatalogCount: () => this.catalog.length,
      getCatalogOrder: () => this.catalog.map((x) => ({ num: x.reviewNum, id: x.id, section: x.reviewSectionKey })),
      getAssetRootCount: () => this.assetRoot ? this.assetRoot.children.length : 0,
      getRefCamCount: () => this.refCamGroup ? this.refCamGroup.children.length : 0,
      getExtCamCount: () => this.refCamMeshes.filter((m) => m.userData?.refPose?.viewType !== "interior").length,
      getIntCamCount: () => this.refCamMeshes.filter((m) => m.userData?.refPose?.viewType === "interior").length,
      toggleExtCameras: (v) => this.toggleExtCameras(v),
      toggleIntCameras: (v) => this.toggleIntCameras(v),
      setHideExtWalls: (v) => this.setHideExtWalls(v),
      isHideExtWalls: () => this.hideExtWalls,
      toggleRefCameras: (v) => this.toggleRefCameras(v),
      getRefVerdictCount: () => Object.keys(this._loadRefVerdicts()).length,
      getFilterKind: () => this.filterKind,
      getActive: () => ({
        id: this.activeItem?.id,
        name: this.activeItem?.name,
        joints: this.activeJoints.length,
        views: (this.activeViews || []).map((v) => v.id),
        sliceEnabled: this.sliceEnabled,
        sliceY: this.sliceY,
      }),
    };
  }
}

window.addEventListener("DOMContentLoaded", () => {
  const studio = new IndependentAssetStudio();
  mountFeedbackTool(() => ({
    reviewNum: studio.activeItem?.reviewNum ?? null,
    assetId: studio.activeItem?.id || "",
    assetName: studio.activeItem?.name || "",
    refPhotos: studio.activeRefPhotos || [],
    cameraPos: [
      Number(studio.camera.position.x.toFixed(2)),
      Number(studio.camera.position.y.toFixed(2)),
      Number(studio.camera.position.z.toFixed(2)),
    ],
    cameraTarget: [
      Number(studio.target.x.toFixed(2)),
      Number(studio.target.y.toFixed(2)),
      Number(studio.target.z.toFixed(2)),
    ],
    fov: studio.camera.fov,
    sliceY: studio.sliceEnabled ? Number(studio.sliceY.toFixed(2)) : null,
    glassXray: studio.glassXray,
    canvasEl: studio.canvas,
  }));
  mountContributePhotoUI(() => {
    const dir = new THREE.Vector3();
    studio.camera.getWorldDirection(dir);
    const az = ((Math.atan2(dir.x, -dir.z) * 180) / Math.PI + 360) % 360;
    const pitch = (Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * 180) / Math.PI;
    return {
      buildings: studio.catalog || [],
      activeBuilding: studio.activeItem || null,
      azimuthDeg: Math.round(az),
      pitchDeg: Math.round(pitch),
      cameraPos: [
        Number(studio.camera.position.x.toFixed(1)),
        Number(studio.camera.position.y.toFixed(1)),
        Number(studio.camera.position.z.toFixed(1)),
      ],
      canvasEl: studio.canvas,
    };
  });
});
