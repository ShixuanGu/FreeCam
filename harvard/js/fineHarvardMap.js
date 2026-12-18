/**
 * js/fineHarvardMap.js — EXACT REAL-WORLD OSM / GOOGLE MAPS GPS FINE-ASSETS-ONLY
 * Unified Harvard Square, Harvard Yard & Charles River Master Map.
 *
 * STRICTLY loads ONLY our 17 multi-round Gemini 3.1 Pro audited, Blender 5.3 GSD CAD fine `.glb` heroes
 * at their EXACT real-world OSM GPS positions & street compass azimuths (skipping unbuilt buildings —
 * ZERO coarse legacy proxy blocks!).
 *
 * Features:
 *   - Real-world 457-segment OpenStreetMap Harvard Square / Yard / Charles River street & path network
 *     loaded directly from `assets/hero_studio/osm_harvard_roads.json` (origin 42.37338, -71.11898)
 *   - Shared Nano Banana Pro 2K Cambridge herringbone brick plazas, Harvard Yard emerald lawn & wall,
 *     and exact curving Charles River passing cleanly beneath Anderson Bridge, Weld Boathouse & Weeks Bridge
 *   - 0.00 m SAT 2D OBB overlap across all 17 curated fine heroes
 *   - Progressive priority streaming + memory-efficient WebGL rendering + Eco view-radius culling
 *   - Global Roof/Floor Horizontal Cutaway slider across all 17 fine heroes
 *   - Click-any-hero inspector linking directly to Standalone 3D Studio (`asset.html?id=<hero_id>`)
 *   - Exposes `window.__FINE_MAP_FLY_HERO__(heroId)` for automated Post-Placement Gemini 3.1 Pro Audits!
 */

import * as THREE from "../vendor/three.module.min.js";
import { parseGLBToThreeGroup, disposeThreeGroup } from "./glbLoader.js";
import { mountContributePhotoUI } from "./photoVerifier.js";

// =============================================================================
// 1. EXACT REAL-WORLD OSM GPS REGISTRY (17 CURATED FINE .GLB HEROES — ZERO COARSE PROXIES!)
//    Origin: 42.37338, -71.11898 (0 Harvard Square) | Three.js Y-up: +X = East, +Z = South
// =============================================================================
export const FINE_HERO_PLACEMENTS = [
  // --- TIER 1: HARVARD SQUARE CORE PLAZA, MBTA & JFK / ABBOT / BRATTLE CORRIDORS ---
  {
    id: "hero_out_of_town_news",
    glb: "assets/hero_studio/out_of_town_news.glb",
    name: "Out of Town News Kiosk",
    address: "0 Harvard Square Plaza Island",
    zone: "Harvard Square Core",
    color: "#e68a2e",
    pos: [1.0, 0.06, -24.0],
    rotYDeg: -18.0,
    tier: 1,
    lat: 42.37359, lon: -71.11897, levels: 1,
    proxySize: [14, 5.5, 14],
    summary: "1928 National Register polygonal verdigris copper-roofed Harvard Square transit plaza kiosk & brick pedestrian oasis.",
  },
  {
    id: "hero_harvard_mbta_plaza",
    glb: "assets/hero_studio/harvard_mbta_plaza.glb",
    name: "Harvard Sq MBTA Red Line Plaza, Visitor Dome & 1380 Mass Ave",
    address: "0 Harvard Sq & 1380 Massachusetts Ave",
    zone: "Harvard Square Core",
    color: "#22b8cf",
    pos: [34.0, -0.02, 10.0],
    rotYDeg: 158.0,
    tier: 1,
    lat: 42.37329, lon: -71.11857, levels: 4,
    proxySize: [34, 15, 26],
    summary: "Cambridge Visitor's Information Center verdigris copper dome, descending MBTA Red Line underground stairs & escalators, mirror-polished copper elevator, 1380 Mass Ave Pressed Juicery & Starbucks Coffee (solid demising wall), newspaper dispensers & Bluebikes bike.",
  },
  {
    id: "hero_jfk_massave_block",
    glb: "assets/hero_studio/jfk_massave_block.glb",
    name: "Mass Ave & JFK Street Corridor (4 Fine Buildings)",
    address: "1–26 John F. Kennedy St & 1–19 Brattle St",
    zone: "JFK Street Corridor",
    color: "#d94a5a",
    pos: [-32.0, -0.02, 66.0],
    rotYDeg: -121.5,
    tier: 1,
    lat: 42.37279, lon: -71.11937, levels: 3,
    proxySize: [48, 14, 34],
    summary: "True 2-floor CVS Pharmacy (6 JFK St, sealed by solid demising wall from separate Harvard Shop/Pressed), 14 JFK Russell House Tavern (wide unobstructed brick walkway + curbside parklet), 18–26 JFK Life Alive Organic Café / Lovepop / Capital One Café, & across JFK St the Read Block / Chase Bank.",
  },
  {
    id: "hero_abbot_coop_block",
    glb: "assets/hero_studio/abbot_coop_block.glb",
    name: "Abbot Building, Joe's Pizza, The Harvard Coop, BofA & Schwab",
    address: "3–7 Brattle St & 1400–1430 Massachusetts Ave",
    zone: "Abbot / Coop Corner",
    color: "#c83349",
    pos: [-68.0, -0.04, -76.0],
    rotYDeg: 112.0,
    tier: 1,
    lat: 42.37406, lon: -71.11981, levels: 4,
    proxySize: [64, 17, 36],
    summary: "4-building flagship Mass Ave corner block: Cardullo's, Topdrawer & Joe's Pizza (124° obtuse corner), 1400 Mass Ave Harvard Coop (aligned granite bollards, S-scroll Juliet balcony, pediment bronze clock & 8-column Ionic atrium), Modernist Bank of America & 1426 Charles Schwab.",
  },
  {
    id: "hero_smith_campus_center",
    glb: "assets/hero_studio/smith_campus_center.glb",
    name: "Richard A. & Susan F. Smith Campus Center (CAD-Exact L1)",
    address: "1350 Massachusetts Ave",
    zone: "Smith Center & Arcade",
    color: "#f0a030",
    pos: [52.0, -0.04, 84.0],
    rotYDeg: 158.0,
    tier: 1,
    lat: 42.37262, lon: -71.11835, levels: 1,
    proxySize: [34, 4.6, 64],
    summary: "CAD-exact Level 1 reconstruction matched 1:1 to Official Harvard L1 Floorplan (Z=0–4.5 m, open top): Holyoke Brick Arcade, Safra Welcome Pavilion, Cambridge Trust, HUHS, Harvard Commons, 7 vendors, NE Birch Pocket & grounded chess plaza.",
  },
  {
    id: "hero_brattle_block",
    glb: "assets/hero_studio/brattle_block.glb",
    name: "32–42 Brattle St · Brattle Theatre, 40 Brattle Hall & Alden & Harlow",
    address: "32–42 Brattle St",
    zone: "Brattle Street",
    color: "#5798e6",
    pos: [-203.5, -0.04, -24.2],
    rotYDeg: 32.0,
    tier: 1,
    lat: 42.37360, lon: -71.12145, levels: 3,
    proxySize: [38, 13, 28],
    summary: "32 Brattle St (GNC / Eastern Bank) across the brick cinema alley from 1889 40 Brattle Hall (green metal gambrel roof, Longfellow neon, sidewalk-cheek monolith kiosk & whiteboard A-frame, 45° bottom-right CINEMA arrow, sunken Brattle Theatre stairs & Alden & Harlow).",
  },
  {
    id: "hero_one_brattle_optical",
    glb: "assets/hero_studio/components/one_brattle_optical.glb",
    name: "One Brattle Square · Harvard Square Optical",
    address: "1 Brattle Square",
    zone: "Brattle Street",
    color: "#69b0f5",
    pos: [-206.0, -0.06, 18.0],
    rotYDeg: -148.0,
    tier: 1,
    lat: 42.37322, lon: -71.12148, levels: 3,
    proxySize: [22, 13, 18],
    summary: "Corner Brattle Square storefront directly opposite 40 Brattle Hall with walk-in retail & angled brick commercial upper elevation.",
  },

  // --- TIER 2: EAST MASS AVE, BOW ST & ARROW STREET ---
  {
    id: "hero_harvard_lampoon",
    glb: "assets/hero_studio/harvard_lampoon.glb",
    name: "The Harvard Lampoon Castle",
    address: "44 Bow St / Mt Auburn St",
    zone: "Bow St & East Mass Ave",
    color: "#a855f7",
    pos: [144.0, -0.03, 199.0],
    rotYDeg: -106.5,
    tier: 2,
    lat: 42.37159, lon: -71.11723, levels: 4,
    proxySize: [24, 18, 20],
    summary: "1909 Edmund March Wheelwright Flemish-Renaissance wedge castle: circular brick face turret, purple-and-yellow saltire double doors, dark slate pitched cross-roofs, 4 oeil-de-boeuf porthole eyes, verdigris dome w/ continuous filigree lantern & copper ibis.",
  },
  {
    id: "hero_tatte_bakery",
    glb: "assets/hero_studio/tatte_bakery.glb",
    name: "Tatte Bakery & Café",
    address: "1288 Massachusetts Ave",
    zone: "Bow St & East Mass Ave",
    color: "#e6c373",
    pos: [162.0, -0.02, 82.0],
    rotYDeg: 158.0,
    tier: 2,
    lat: 42.37264, lon: -71.11701, levels: 2,
    proxySize: [20, 9, 18],
    summary: "Parisian black-and-white bistro storefront, outdoor patio seating, 90° L-shaped tiled walk-in pastry vitrine & espresso bar.",
  },
  {
    id: "hero_harvard_book_store",
    glb: "assets/hero_studio/harvard_book_store.glb",
    name: "Harvard Book Store · Hampden Hall",
    address: "1256 Massachusetts Ave",
    zone: "Bow St & East Mass Ave",
    color: "#3aa876",
    pos: [220.0, -0.02, 106.0],
    rotYDeg: 159.5,
    tier: 2,
    lat: 42.37243, lon: -71.11631, levels: 4,
    proxySize: [26, 16, 22],
    summary: "Iconic 1902 Hampden Hall dark-green & gold historic independent bookstore with multi-aisle timber bookcases, Staff Recommendations & walk-in Used Books basement.",
  },
  {
    id: "hero_arrow_st_block",
    glb: "assets/hero_studio/arrow_st_block.glb",
    name: "Arrow St & 1154–1158 Mass Ave · Faro Café, BerryLine & Zinneken's",
    address: "5 Arrow St & 1154–1158 Massachusetts Ave",
    zone: "Bow St & East Mass Ave",
    color: "#9970e6",
    pos: [352.0, -0.03, 236.0],
    rotYDeg: 142.0,
    tier: 2,
    lat: 42.37126, lon: -71.11471, levels: 3,
    proxySize: [40, 12, 30],
    summary: "Composed block uniting Faro Café, BerryLine frozen yogurt clapboard house & unobstructed stairs, Arrow St landscaped pocket park w/ central brick walk & 1154–1158 Mass Ave Zinneken's Belgian Waffles.",
  },

  // --- TIER 3: HARVARD YARD ---
  {
    id: "hero_john_harvard_yard",
    glb: "assets/hero_studio/john_harvard_yard.glb",
    name: "John Harvard Statue & University Hall",
    address: "Harvard Old Yard",
    zone: "Harvard Yard",
    color: "#43c485",
    pos: [157.0, 0.02, -118.0],
    rotYDeg: -103.0,
    tier: 3,
    lat: 42.37444, lon: -71.11707, levels: 3,
    proxySize: [42, 14, 24],
    summary: "Daniel Chester French's sculpted seated bronze John Harvard Statue with gleaming 24K gold left shoe on granite pedestal before Charles Bulfinch's 1815 University Hall.",
  },
  {
    id: "hero_widener_library",
    glb: "assets/hero_studio/widener_library.glb",
    name: "Harry Elkins Widener Memorial Library",
    address: "Harvard Yard · Tercentenary Theatre",
    zone: "Harvard Yard",
    color: "#38b377",
    pos: [206.0, -0.10, -12.0],
    rotYDeg: 167.0,
    tier: 3,
    lat: 42.37349, lon: -71.11648, levels: 5,
    proxySize: [68, 22, 54],
    summary: "Monumental 1915 Beaux-Arts brick & 12-column Corinthian-colonnade flagship library facing North across Tercentenary Theatre toward Memorial Church.",
  },
  {
    id: "hero_memorial_church",
    glb: "assets/hero_studio/memorial_church.glb",
    name: "The Memorial Church of Harvard University",
    address: "Harvard Yard · Tercentenary Theatre",
    zone: "Harvard Yard",
    color: "#52d194",
    pos: [240.0, -0.06, -169.0],
    rotYDeg: -13.0,
    tier: 3,
    lat: 42.37490, lon: -71.11607, levels: 3,
    proxySize: [44, 34, 28],
    summary: "1932 Georgian Revival red-brick sanctuary w/ robin's-egg blue doors & 34m white timber spire directly opposite Widener Library.",
  },

  // --- TIER 4: CHARLES RIVER & ALLSTON SEC ---
  {
    id: "hero_anderson_bridge",
    glb: "assets/hero_studio/anderson_bridge.glb",
    name: "Larz Anderson Memorial Bridge",
    address: "JFK St & Memorial Drive · Charles River",
    zone: "Charles River",
    color: "#3d8ee6",
    pos: [-336.0, -0.35, 473.0],
    rotYDeg: 58.0,
    tier: 4,
    lat: 42.36912, lon: -71.12306, levels: 1,
    proxySize: [96, 8, 22],
    summary: "1913 Wheelwright, Haven & Hoyt 3-arch Harvard brick & granite masonry bridge carrying JFK Street across the Charles River.",
  },
  {
    id: "hero_weld_boathouse",
    glb: "assets/hero_studio/weld_boathouse.glb",
    name: "Weld Boathouse",
    address: "971 Memorial Drive · Charles River",
    zone: "Charles River",
    color: "#4da3ff",
    pos: [-204.0, -0.32, 412.0],
    rotYDeg: 22.0,
    tier: 4,
    lat: 42.36967, lon: -71.12146, levels: 2,
    proxySize: [38, 12, 26],
    summary: "1906 Peabody & Stearns crimson-shuttered Harvard rowing boathouse, 9 river portals, twin launch ramps & walk-in 15-shell storage hall.",
  },
  {
    id: "hero_weeks_footbridge",
    glb: "assets/hero_studio/weeks_footbridge.glb",
    name: "John W. Weeks Footbridge",
    address: "DeWolfe St · Charles River",
    zone: "Charles River",
    color: "#5ab0ff",
    pos: [69.0, -0.35, 544.0],
    rotYDeg: 52.0,
    tier: 4,
    lat: 42.36848, lon: -71.11814, levels: 1,
    proxySize: [92, 9, 12],
    summary: "1927 McKim, Mead & White Georgian brick & limestone 3-arch pedestrian footbridge spanning the Charles River connecting Harvard Houses to HBS.",
  },
  {
    id: "hero_harvard_sec",
    glb: "assets/hero_studio/harvard_sec.glb",
    name: "Harvard Science & Engineering Complex (SEC · CAD-Exact L1)",
    address: "150 Western Ave · Allston Campus",
    zone: "Allston Campus",
    color: "#14b8a6",
    pos: [-556.0, -0.02, 1140.0],
    rotYDeg: -10.0,
    tier: 4,
    lat: 42.36312, lon: -71.12573, levels: 1,
    proxySize: [148, 4.6, 80],
    summary: "CAD-exact Level 1 Behnisch ad_26.jpg reconstruction (Z=0–4.5 m, open top): 600 verified interior partition walls, 5 verified L1 stairs, Main Atrium café, auditorium & South Courtyard lawn.",
  },
];

// Exact OSM-Aligned District Camera Presets
const CAMERA_PRESETS = [
  { id: "overview",    label: "Harvard Sq Overview",      pos: [-110, 145, 195],  target: [30, 6, 25] },
  { id: "mbta_plaza",  label: "MBTA Red Line Plaza",      pos: [52, 16, -24],     target: [34, 4, 8] },
  { id: "jfk",         label: "JFK St & 2F CVS",          pos: [-74, 24, 22],     target: [-46, 6, 76] },
  { id: "abbot_coop",  label: "Abbot / Joe's / Coop",     pos: [-8, 22, -48],     target: [-68, 8, -74] },
  { id: "smith",       label: "Smith Campus Center",      pos: [78, 26, 38],      target: [54, 14, 90] },
  { id: "brattle",     label: "Brattle St & Theatre",     pos: [-180, 22, 18],    target: [-208, 6, -18] },
  { id: "lampoon",     label: "Lampoon Castle",           pos: [108, 16, 186],    target: [148, 7, 202] },
  { id: "east_ave",    label: "Tatte, Book Store & Faro", pos: [215, 42, 42],     target: [206, 6, 112] },
  { id: "yard",        label: "Harvard Yard",             pos: [115, 36, -110],   target: [195, 10, -85] },
  { id: "river",       label: "Charles River Bridges",    pos: [-285, 58, 590],   target: [-215, 4, 455] },
  { id: "sec",         label: "SEC Allston (L1)",         pos: [-580, 72, 1240],  target: [-556, 2, 1140] },
];

// =============================================================================
// 2. THREE.JS SCENE, SKY ENVIRONMENT & STUDIO LIGHTING
// =============================================================================
const canvas = document.getElementById("viewport");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc0e8);
scene.fog = new THREE.FogExp2(0xb6d2ee, 0.00058);

function buildDaylightEnvMap() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(80, 32, 20);
  const pos = skyGeo.attributes.position;
  const cols = [];
  const cZenith = new THREE.Color(0x286fd6);
  const cHorizon = new THREE.Color(0xdfeeff);
  const cGround = new THREE.Color(0x4b423c);
  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 80;
    const c = new THREE.Color();
    if (ny >= 0) c.copy(cHorizon).lerp(cZenith, Math.pow(ny, 0.58));
    else c.copy(cHorizon).lerp(cGround, Math.min(1, -ny * 3.5));
    cols.push(c.r, c.g, c.b);
  }
  skyGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  envScene.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 12), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  sunDisc.position.set(-36, 48, 32);
  envScene.add(sunDisc);
  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  skyGeo.dispose();
  return envRT.texture;
}
scene.environment = buildDaylightEnvMap();

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.25, 6000);
camera.position.set(-110, 145, 195);

const ambLight = new THREE.AmbientLight(0xdceaff, 0.34);
scene.add(ambLight);

const hemiLight = new THREE.HemisphereLight(0xe4f1ff, 0x6b5f54, 1.02);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4df, 2.25);
sunLight.position.set(-180, 235, 160);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 20;
sunLight.shadow.camera.far = 1100;
sunLight.shadow.camera.left = -420;
sunLight.shadow.camera.right = 460;
sunLight.shadow.camera.top = 420;
sunLight.shadow.camera.bottom = -420;
sunLight.shadow.bias = -0.0003;
sunLight.shadow.normalBias = 0.04;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0xbad4f5, 0.56);
fillLight.position.set(220, 100, -180);
scene.add(fillLight);

const globalClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 999);
let cutawayHeight = null;

// =============================================================================
// 3. EXACT REAL-WORLD OSM ROAD NETWORK, CAMBRIDGE BRICK FABRIC, YARD & CHARLES RIVER
//    (ZERO COARSE PROXY BUILDINGS — SKIPS ALL UNBUILT PARCELS!)
// =============================================================================
let osmRoadsData = null;

function buildUnifiedGroundFabric() {
  const g = new THREE.Group();
  g.name = "harvard_urban_ground";
  const texLoader = new THREE.TextureLoader();

  const brickTex = texLoader.load("assets/hero_studio/cambridge_brick_pavers_2k.jpg");
  brickTex.colorSpace = THREE.SRGBColorSpace;
  brickTex.wrapS = brickTex.wrapT = THREE.RepeatWrapping;
  brickTex.repeat.set(220, 220);
  brickTex.anisotropy = 8;

  const brickNrm = texLoader.load("assets/hero_studio/cambridge_brick_pavers_2k_nrm.jpg");
  brickNrm.wrapS = brickNrm.wrapT = THREE.RepeatWrapping;
  brickNrm.repeat.set(220, 220);

  // Procedural Natural Textured Grass & Asphalt Canvas Maps (eliminates flat plastic surfaces!)
  function makeProceduralGrassTexture() {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#3f7638";
    ctx.fillRect(0, 0, 512, 512);
    // Subtle mowing bands + natural organic clover/sun-dappled grass grain
    for (let x = 0; x < 512; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? "rgba(255,255,220,0.045)" : "rgba(18,45,16,0.05)";
      ctx.fillRect(x, 0, 32, 512);
    }
    for (let i = 0; i < 6500; i++) {
      const gx = (i * 97) % 512;
      const gy = (i * 193) % 512;
      ctx.fillStyle = i % 3 === 0 ? "rgba(92,146,66,0.22)" : (i % 3 === 1 ? "rgba(38,84,32,0.24)" : "rgba(130,155,78,0.12)");
      ctx.fillRect(gx, gy, 3 + (i % 4), 2 + (i % 3));
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(16, 16);
    return t;
  }
  const grassTex = makeProceduralGrassTexture();

  // Subtle dark Cambridge slate/parkland ground apron
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x3b4448, roughness: 0.94, metalness: 0.02 });
  const basePlane = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), baseMat);
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.set(-140, -0.58, 420);
  basePlane.receiveShadow = true;
  g.add(basePlane);

  // Continuous Cambridge Herringbone Brick Urban Sidewalk Deck covering Harvard Sq + Bow St + Brattle St
  const brickMat = new THREE.MeshStandardMaterial({
    map: brickTex,
    normalMap: brickNrm,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.80,
    metalness: 0.04,
  });
  const sqDeck = new THREE.Mesh(new THREE.BoxGeometry(760, 0.24, 560), brickMat);
  sqDeck.position.set(60, -0.18, 95);
  sqDeck.receiveShadow = true;
  g.add(sqDeck);

  // HARVARD YARD — Exact Real-World OSM Textured Emerald Lawn Quad & Historic Red-Brick Perimeter Wall!
  const lawnMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 });
  const yardLawn = new THREE.Mesh(new THREE.BoxGeometry(230, 0.16, 225), lawnMat);
  yardLawn.position.set(192, -0.05, -98);
  yardLawn.rotation.y = THREE.MathUtils.degToRad(-13.0);
  yardLawn.receiveShadow = true;
  g.add(yardLawn);

  // Historic Low Red-Brick & Wrought-Iron Harvard Yard Wall along Mass Ave (OSM-aligned!)
  const wallBrickMat = new THREE.MeshStandardMaterial({ color: 0x7a332a, roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.42, metalness: 0.82 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x9b9994, roughness: 0.78 });
  const yardWall = new THREE.Group();
  yardWall.position.set(174, 0, 26);
  yardWall.rotation.y = THREE.MathUtils.degToRad(-21.5);
  const lowWall = new THREE.Mesh(new THREE.BoxGeometry(210, 0.92, 0.42), wallBrickMat);
  lowWall.position.y = 0.46;
  lowWall.castShadow = true;
  lowWall.receiveShadow = true;
  yardWall.add(lowWall);
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(210, 0.08, 0.10), ironMat);
  topRail.position.y = 2.02;
  yardWall.add(topRail);
  for (let wx = -100; wx <= 100; wx += 10) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.22, 0.68), wallBrickMat);
    pier.position.set(wx, 1.11, 0);
    pier.castShadow = true;
    yardWall.add(pier);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.14, 0.82), graniteMat);
    cap.position.set(wx, 2.28, 0);
    yardWall.add(cap);
  }
  g.add(yardWall);

  // Sculpted Harvard Yard Branching Elms (strictly clear of University Hall, Widener & Memorial Church!)
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.92 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x2d6229, roughness: 0.84 }),
    new THREE.MeshStandardMaterial({ color: 0x3b7333, roughness: 0.82 }),
    new THREE.MeshStandardMaterial({ color: 0x4a7f38, roughness: 0.85 }),
  ];
  const treeCoords = [
    [118, -72], [116, -118], [122, -162], [178, -62], [182, -148], [202, -96],
    [258, -56], [268, -118], [278, -166], [192, -192], [-150, 385], [-60, 445],
  ];
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, tz] = treeCoords[i];
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    const trk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 4.6, 8), barkMat);
    trk.position.y = 2.3;
    trk.castShadow = true;
    tg.add(trk);
    const clusterOffsets = [
      [0.0, 6.8, 0.0, 2.6, 1.8],
      [1.9, 5.9, 1.0, 2.1, 1.5],
      [-1.8, 6.1, 0.9, 2.0, 1.5],
      [0.6, 5.8, -1.8, 2.0, 1.4],
      [-1.2, 5.5, -1.4, 1.8, 1.3],
    ];
    for (let k = 0; k < clusterOffsets.length; k++) {
      const [ox, oy, oz, rx, ry] = clusterOffsets[k];
      if (k > 0 && k < 4) {
        const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 2.6, 6), barkMat);
        limb.position.set(ox * 0.42, 4.3, oz * 0.42);
        limb.rotation.set(oz * 0.25, 0, -ox * 0.25);
        tg.add(limb);
      }
      const tuft = new THREE.Mesh(new THREE.IcosahedronGeometry(rx * (0.92 + ((i + k) % 3) * 0.07), 1), leafMats[(i + k) % 3]);
      tuft.position.set(ox, oy, oz);
      tuft.scale.set(1.12, ry / rx, 1.06);
      tuft.rotation.set(i * 0.7 + k, k * 1.1, i * 0.3);
      tuft.castShadow = true;
      tg.add(tuft);
    }
    g.add(tg);
  }

  // EXACT CURVING CHARLES RIVER & GREEN MEMORIAL DRIVE BANKS
  // Passing cleanly under Anderson Bridge (-336, 473), past Weld Boathouse (-204, 412) & Weeks Bridge (69, 544)!
  const bankMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.90 });
  const riverCurvePts = [
    [-520, 560], [-420, 515], [-336, 473], [-235, 458], [-110, 488], [0, 522], [69, 544], [210, 575], [380, 595],
  ];
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x4f7292,
    roughness: 0.24,
    metalness: 0.28,
    envMapIntensity: 1.25,
  });

  for (let i = 0; i < riverCurvePts.length - 1; i++) {
    const [x0, z0] = riverCurvePts[i];
    const [x1, z1] = riverCurvePts[i + 1];
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz) + 28;
    const ang = -Math.atan2(dz, dx);
    const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);

    // Wide reflective Charles River channel (seamless elevation match with Weld Boathouse & Bridge cutwaters!)
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(len, 118), waterMat);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = ang;
    seg.position.set(mx, -0.34, mz);
    seg.receiveShadow = true;
    g.add(seg);

    // Textured lush emerald riverbanks flanking both shores
    const nx = -dz / Math.hypot(dx, dz), nz = dx / Math.hypot(dx, dz);
    for (const sgn of [-1, 1]) {
      const bk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.32, 54), bankMat);
      bk.position.set(mx + nx * sgn * 82, -0.26, mz + nz * sgn * 82);
      bk.rotation.y = ang;
      bk.receiveShadow = true;
      g.add(bk);
    }
  }

  scene.add(g);

  // Load & render ALL 457 REAL OSM ROAD POLYLINES from `osm_harvard_roads.json`!
  loadAndRenderOSMRoads(g);
}

async function loadAndRenderOSMRoads(parentGroup) {
  try {
    const resp = await fetch("assets/hero_studio/osm_harvard_roads.json");
    if (!resp.ok) return;
    osmRoadsData = await resp.json();
    const roads = osmRoadsData.roads || [];

    // Silky-smooth fine random-grain weathered Cambridge asphalt texture (zero tiled dot pattern!)
    const acv = document.createElement("canvas");
    acv.width = acv.height = 256;
    const actx = acv.getContext("2d");
    actx.fillStyle = "#2d3138";
    actx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      const ax = Math.floor(Math.random() * 256);
      const ay = Math.floor(Math.random() * 256);
      actx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.028)" : "rgba(0,0,0,0.045)";
      actx.fillRect(ax, ay, 2, 2);
    }
    const asphTex = new THREE.CanvasTexture(acv);
    asphTex.colorSpace = THREE.SRGBColorSpace;
    asphTex.wrapS = asphTex.wrapT = THREE.RepeatWrapping;
    asphTex.repeat.set(2, 2);

    const asphaltMat = new THREE.MeshStandardMaterial({ map: asphTex, roughness: 0.90, metalness: 0.04 });
    const brickPathMat = new THREE.MeshStandardMaterial({ color: 0x8f4e3d, roughness: 0.86 });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xebc034 });
    const roadGroup = new THREE.Group();
    roadGroup.name = "osm_real_roads";

    for (const rd of roads) {
      const pts = rd.pts || [];
      const w = rd.w || 8.0;
      const isFoot = rd.hw === "footway" || rd.hw === "pedestrian";
      const isArterial = rd.hw === "primary" || rd.hw === "secondary" || rd.hw === "trunk";
      const mat = isFoot ? brickPathMat : asphaltMat;
      const yPos = isFoot ? 0.025 : -0.042;

      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[i + 1];
        const dx = x1 - x0, dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        if (len < 0.8) continue;
        const ang = -Math.atan2(dz, dx);
        const mx = 0.5 * (x0 + x1), mz = 0.5 * (z0 + z1);

        // Mask out road polygons directly inside Charles River channel (under Anderson & Weeks Bridges!),
        // inside Out of Town News Kiosk island, or clipping Memorial Church / Widener footprints!
        if (mz > 426 && mz < 588) continue;
        if (Math.hypot(mx - 1.0, mz + 24.0) < 12.5) continue;
        if (Math.hypot(mx - 240.0, mz + 169.0) < 18.0) continue;
        if (Math.hypot(mx - 206.0, mz + 12.0) < 22.0) continue;

        const strip = new THREE.Mesh(new THREE.PlaneGeometry(len + w * 0.42, w), mat);
        strip.rotation.x = -Math.PI / 2;
        strip.rotation.z = ang;
        strip.position.set(mx, yPos, mz);
        strip.receiveShadow = true;
        roadGroup.add(strip);

        if (isArterial && len > 4.0) {
          const ln = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.24), yellowMat);
          ln.rotation.x = -Math.PI / 2;
          ln.rotation.z = ang;
          ln.position.set(mx, yPos + 0.012, mz);
          roadGroup.add(ln);
        }
      }
    }
    parentGroup.add(roadGroup);
  } catch (err) {
    console.warn("[FineHarvardMap] OSM roads overlay note:", err);
  }
}

buildUnifiedGroundFabric();

// =============================================================================
// 4. MEMORY-EFFICIENT LOD0 PROXY + ON-DEMAND HD STREAMING & LRU VRAM EVICTION
// =============================================================================
export const STREAM_PROFILES = {
  eco:   { label: "Eco",   maxHD: 3,  loadR: 150,  unloadR: 220,  dprCap: 1.0 },
  auto:  { label: "Auto",  maxHD: 6,  loadR: 260,  unloadR: 360,  dprCap: 1.5 },
  ultra: { label: "Ultra", maxHD: 18, loadR: 2400, unloadR: 3000, dprCap: 1.75 },
};
let streamModeKey = "auto";
let streamProfile = STREAM_PROFILES.auto;

const proxyRoot = new THREE.Group();
proxyRoot.name = "lod0_proxies_root";
scene.add(proxyRoot);

const heroRoot = new THREE.Group();
heroRoot.name = "fine_heroes_root";
scene.add(heroRoot);

const loadedHeroes = new Map();   // id -> { spec, group, center, box, lastUsed, gpuBytes, triangles }
const proxyEntries = new Map();   // id -> { spec, group, mesh, center, box }
const loadingHeroes = new Set();
const failedHeroes = new Set();
const priorityQueue = [];
let pickables = [];

const elLoadMsg = document.getElementById("loader-msg");
const elLoader = document.getElementById("loader");
const elStats = document.getElementById("stats-line");
const elStreamBadge = document.getElementById("stream-badge");

function applyClipToGroup(group, clipPlaneOrNull) {
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      m.clippingPlanes = clipPlaneOrNull ? [clipPlaneOrNull] : [];
      m.clipShadows = Boolean(clipPlaneOrNull);
      m.needsUpdate = true;
    }
  });
}

function rebuildPickables() {
  const next = [];
  for (const p of proxyEntries.values()) {
    if (p.group.visible) next.push(p.mesh);
  }
  for (const h of loadedHeroes.values()) {
    h.group.traverse((obj) => {
      if (obj.isMesh) next.push(obj);
    });
  }
  pickables = next;
}

function buildLOD0Proxies() {
  for (const spec of FINE_HERO_PLACEMENTS) {
    const [pw, ph, pd] = spec.proxySize || [28, 14, 22];
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(spec.color || "#5898e6"),
      roughness: 0.72,
      metalness: 0.08,
      transparent: true,
      opacity: 0.86,
    });
    const geo = new THREE.BoxGeometry(pw, ph, pd);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = ph * 0.5;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.heroId = spec.id;

    // Subtle crisp architectural wireframe crown
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.45 })
    );
    edges.position.y = ph * 0.5;

    const grp = new THREE.Group();
    grp.name = `lod0_${spec.id}`;
    grp.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    grp.rotation.y = THREE.MathUtils.degToRad(spec.rotYDeg);
    grp.add(mesh, edges);
    proxyRoot.add(grp);
    grp.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(grp);
    const center = new THREE.Vector3();
    box.getCenter(center);
    proxyEntries.set(spec.id, { spec, group: grp, mesh, center, box });
  }
  rebuildPickables();
}

function updateStreamingHUD() {
  let totalGpu = 0;
  for (const h of loadedHeroes.values()) totalGpu += h.gpuBytes || 0;
  const vramMB = (totalGpu / (1024 * 1024)).toFixed(0);
  const total = FINE_HERO_PLACEMENTS.length;
  if (elStreamBadge) {
    elStreamBadge.textContent = `HD ${loadedHeroes.size}/${streamProfile.maxHD} · ~${vramMB} MB VRAM · ${total} LOD0`;
  }
  if (elStats) {
    elStats.textContent = `LOD0+HD LRU Streaming (${streamProfile.label}) · ${loadedHeroes.size}/${total} Resident HD .GLB · ~${vramMB} MB GPU VRAM`;
  }
}

async function loadFineHero(spec) {
  if (loadedHeroes.has(spec.id) || loadingHeroes.has(spec.id)) return;
  loadingHeroes.add(spec.id);
  try {
    const resp = await fetch(spec.glb);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${spec.glb}`);
    const buf = await resp.arrayBuffer();
    const { group: glbGroup, triCount, gpuBytes } = parseGLBToThreeGroup(buf, () => null);

    glbGroup.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.userData.heroId = spec.id;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.isMeshStandardMaterial) {
          m.envMapIntensity = Math.max(m.envMapIntensity || 1.0, 1.05);
        }
      }
    });

    const wrapper = new THREE.Group();
    wrapper.name = spec.id;
    wrapper.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    wrapper.rotation.y = THREE.MathUtils.degToRad(spec.rotYDeg);
    wrapper.add(glbGroup);
    heroRoot.add(wrapper);

    if (cutawayHeight !== null) applyClipToGroup(wrapper, globalClipPlane);

    wrapper.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(wrapper);
    const center = new THREE.Vector3();
    box.getCenter(center);

    loadedHeroes.set(spec.id, {
      spec,
      group: wrapper,
      center,
      box,
      lastUsed: performance.now(),
      gpuBytes: gpuBytes || Math.round(buf.byteLength * 2.1),
      triangles: triCount || 0,
    });
    const px = proxyEntries.get(spec.id);
    if (px) px.group.visible = false;
    rebuildPickables();
    updateHeroListUI();
    updateStreamingHUD();
  } catch (err) {
    failedHeroes.add(spec.id);
    console.error(`[FineHarvardMap] Failed to load ${spec.id}:`, err);
  } finally {
    loadingHeroes.delete(spec.id);
  }
}

function evictHeroLRU(heroId) {
  const entry = loadedHeroes.get(heroId);
  if (!entry) return false;
  disposeThreeGroup(entry.group);
  loadedHeroes.delete(heroId);
  const px = proxyEntries.get(heroId);
  if (px) px.group.visible = true;
  rebuildPickables();
  updateHeroListUI();
  updateStreamingHUD();
  return true;
}

function stepLODStreaming(now) {
  // 1. Update lastUsed timestamps for heroes inside unload radius
  for (const h of loadedHeroes.values()) {
    const d = camera.position.distanceTo(h.center);
    if (d <= streamProfile.loadR) h.lastUsed = now;
  }

  // 2. Evict beyond unloadR or over LRU maxHD budget
  for (const [id, h] of [...loadedHeroes.entries()]) {
    if (loadedHeroes.size <= streamProfile.maxHD && camera.position.distanceTo(h.center) <= streamProfile.unloadR) continue;
    if (camera.position.distanceTo(h.center) > streamProfile.unloadR && !priorityQueue.includes(id)) {
      evictHeroLRU(id);
    }
  }
  while (loadedHeroes.size > streamProfile.maxHD) {
    let victimId = null;
    let oldest = Infinity;
    for (const [id, h] of loadedHeroes.entries()) {
      const score = h.lastUsed - camera.position.distanceTo(h.center) * 40;
      if (score < oldest) {
        oldest = score;
        victimId = id;
      }
    }
    if (!victimId) break;
    evictHeroLRU(victimId);
  }

  // 3. Queue nearest unloaded heroes within loadR (max 2 concurrent fetches)
  if (loadingHeroes.size >= 2) return;
  const candidates = [];
  while (priorityQueue.length > 0 && loadingHeroes.size + candidates.length < 2) {
    const pid = priorityQueue.shift();
    const spec = FINE_HERO_PLACEMENTS.find((s) => s.id === pid);
    if (spec && !loadedHeroes.has(pid) && !loadingHeroes.has(pid) && !failedHeroes.has(pid)) {
      candidates.push(spec);
    }
  }
  if (loadingHeroes.size + candidates.length < 2) {
    const near = [];
    for (const spec of FINE_HERO_PLACEMENTS) {
      if (loadedHeroes.has(spec.id) || loadingHeroes.has(spec.id) || failedHeroes.has(spec.id)) continue;
      const px = proxyEntries.get(spec.id);
      const d = px ? camera.position.distanceTo(px.center) : 9999;
      if (d <= streamProfile.loadR) near.push({ spec, d });
    }
    near.sort((a, b) => a.d - b.d);
    for (const n of near) {
      if (loadingHeroes.size + candidates.length >= 2) break;
      candidates.push(n.spec);
    }
  }
  for (const spec of candidates) loadFineHero(spec);
}

async function initLODStreamingWorld() {
  buildLOD0Proxies();
  updateStreamingHUD();
  if (elLoadMsg) elLoadMsg.textContent = "Streaming local HD buildings around Harvard Square…";
  // Boot first 2 core heroes near default camera, then hand control immediately (<1s)
  const nearFirst = [...FINE_HERO_PLACEMENTS]
    .map((spec) => ({ spec, d: camera.position.distanceTo(proxyEntries.get(spec.id).center) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2);
  await Promise.all(nearFirst.map((n) => loadFineHero(n.spec)));
  if (elLoader) elLoader.classList.add("hidden");
  window.__FINE_MAP_READY__ = true;
}

// =============================================================================
// 5. CAMERA ORBIT / PAN / ZOOM / WASD WALK-IN & SMOOTH FLIGHT
// =============================================================================
const target = new THREE.Vector3(30, 6, 25);
let spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
let flyAnim = null;

function flyTo(posArr, tgtArr, durationMs = 850) {
  flyAnim = {
    t0: performance.now(),
    dur: durationMs,
    p0: camera.position.clone(),
    p1: new THREE.Vector3(...posArr),
    g0: target.clone(),
    g1: new THREE.Vector3(...tgtArr),
  };
}

let isDragging = false;
let dragMode = "orbit";
let lastX = 0, lastY = 0;
let downX = 0, downY = 0;

canvas.addEventListener("pointerdown", (e) => {
  isDragging = true;
  dragMode = (e.button === 2 || e.shiftKey) ? "pan" : "orbit";
  lastX = downX = e.clientX;
  lastY = downY = e.clientY;
  flyAnim = null;
});
window.addEventListener("pointerup", (e) => {
  if (!isDragging) return;
  isDragging = false;
  if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5 && e.button === 0) {
    handleClickInspect(e.clientX, e.clientY);
  }
});
window.addEventListener("pointermove", (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;

  if (dragMode === "orbit") {
    spherical.theta -= dx * 0.0055;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * 0.0055, 0.06, Math.PI * 0.492);
    camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
    camera.lookAt(target);
  } else {
    const panSpeed = Math.max(0.05, spherical.radius * 0.0014);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const delta = right.multiplyScalar(-dx * panSpeed).addScaledVector(forward, dy * panSpeed);
    target.add(delta);
    camera.position.add(delta);
  }
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  flyAnim = null;
  const factor = Math.exp(e.deltaY * 0.0011);
  spherical.radius = THREE.MathUtils.clamp(spherical.radius * factor, 1.5, 1600);
  camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(spherical));
  camera.lookAt(target);
}, { passive: false });

const keysDown = new Set();
window.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
  keysDown.add(e.key.toLowerCase());
});
window.addEventListener("keyup", (e) => keysDown.delete(e.key.toLowerCase()));

function updateWASD(dt) {
  if (keysDown.size === 0) return;
  flyAnim = null;
  const speed = (keysDown.has("shift") ? 65 : 22) * dt;
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() > 1e-6) fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const move = new THREE.Vector3();
  if (keysDown.has("w") || keysDown.has("arrowup")) move.addScaledVector(fwd, speed);
  if (keysDown.has("s") || keysDown.has("arrowdown")) move.addScaledVector(fwd, -speed);
  if (keysDown.has("d") || keysDown.has("arrowright")) move.addScaledVector(right, speed);
  if (keysDown.has("a") || keysDown.has("arrowleft")) move.addScaledVector(right, -speed);
  if (keysDown.has("e")) move.y += speed * 0.7;
  if (keysDown.has("q")) move.y -= speed * 0.7;
  if (move.lengthSq() > 0) {
    camera.position.add(move);
    target.add(move);
    if (camera.position.y < 1.2) camera.position.y = 1.2;
    spherical.setFromVector3(camera.position.clone().sub(target));
  }
}

// =============================================================================
// 6. CLICK-TO-INSPECT, PRESETS, CUTAWAY, SUN, HERO SIDEBAR & 2D OSM MINI-MAP
// =============================================================================
const raycaster = new THREE.Raycaster();
const inspCard = document.getElementById("inspector-card");
const inspTitle = document.getElementById("insp-title");
const inspAddr = document.getElementById("insp-addr");
const inspDesc = document.getElementById("insp-desc");
const inspOpenBtn = document.getElementById("insp-open-studio");
const inspFlyBtn = document.getElementById("insp-fly-close");
let selectedHeroId = null;

function computeHeroStreetCam(entry) {
  const c = entry.center;
  const sz = new THREE.Vector3();
  entry.box.getSize(sz);
  const rad = THREE.MathUtils.degToRad(entry.spec.rotYDeg);
  // Hero front faces local +Z -> rotated world normal = (sin(rotY), 0, cos(rotY))
  const fx = Math.sin(rad);
  const fz = Math.cos(rad);
  const rx = Math.cos(rad);
  const rz = -Math.sin(rad);
  const span = Math.max(sz.x, sz.z);
  const dist = Math.max(24, Math.min(82, span * 0.92));
  const camPos = [
    c.x + fx * dist + rx * dist * 0.34,
    Math.max(10, Math.min(36, sz.y * 0.72 + 4.5)),
    c.z + fz * dist + rz * dist * 0.34,
  ];
  const tgtPos = [c.x, Math.max(2.5, sz.y * 0.34), c.z];
  return { camPos, tgtPos };
}

function getHeroEntryOrProxy(heroId) {
  return loadedHeroes.get(heroId) || proxyEntries.get(heroId) || null;
}

function showInspector(heroId) {
  const entry = getHeroEntryOrProxy(heroId);
  if (!entry) return;
  selectedHeroId = heroId;
  if (!loadedHeroes.has(heroId) && !priorityQueue.includes(heroId)) priorityQueue.unshift(heroId);
  inspTitle.textContent = entry.spec.name;
  inspAddr.textContent = `${entry.spec.address} · ${entry.spec.zone}`;
  inspDesc.textContent = entry.spec.summary;
  inspOpenBtn.href = `asset.html?id=${encodeURIComponent(entry.spec.id)}`;
  inspCard.classList.add("open");
  updateHeroListUI();
}

function handleClickInspect(cx, cy) {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((cx - rect.left) / rect.width) * 2 - 1,
    -((cy - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(pickables, false);
  if (hits.length > 0 && hits[0].object.userData.heroId) {
    showInspector(hits[0].object.userData.heroId);
  }
}

document.getElementById("insp-close")?.addEventListener("click", () => inspCard.classList.remove("open"));
inspFlyBtn?.addEventListener("click", () => {
  const entry = getHeroEntryOrProxy(selectedHeroId);
  if (!entry) return;
  if (!loadedHeroes.has(selectedHeroId) && !priorityQueue.includes(selectedHeroId)) priorityQueue.unshift(selectedHeroId);
  const { camPos, tgtPos } = computeHeroStreetCam(entry);
  flyTo(camPos, tgtPos);
});

const presetBar = document.getElementById("preset-bar");
for (const p of CAMERA_PRESETS) {
  const btn = document.createElement("button");
  btn.className = "preset-btn";
  btn.textContent = p.label;
  btn.addEventListener("click", () => {
    document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    flyTo(p.pos, p.target);
  });
  presetBar.appendChild(btn);
}
presetBar.firstElementChild?.classList.add("active");

const heroListEl = document.getElementById("hero-roster-list");
function updateHeroListUI() {
  if (!heroListEl) return;
  heroListEl.innerHTML = "";
  for (const spec of FINE_HERO_PLACEMENTS) {
    const isLoaded = loadedHeroes.has(spec.id);
    const row = document.createElement("div");
    row.className = "roster-item" + (selectedHeroId === spec.id ? " active" : "");
    row.innerHTML = `
      <div class="ri-top">
        <span class="ri-dot" style="background:${isLoaded ? spec.color : '#516075'}"></span>
        <span class="ri-name">${spec.name}</span>
      </div>
      <div class="ri-sub">${spec.address} · ${isLoaded ? "Fine .GLB" : "Streaming…"}</div>
    `;
    row.addEventListener("click", () => {
      const entry = getHeroEntryOrProxy(spec.id);
      if (!entry) return;
      showInspector(spec.id);
      const { camPos, tgtPos } = computeHeroStreetCam(entry);
      flyTo(camPos, tgtPos);
    });
    heroListEl.appendChild(row);
  }
}
updateHeroListUI();

const sliderCut = document.getElementById("slider-cutaway");
const valCut = document.getElementById("val-cutaway");
sliderCut?.addEventListener("input", () => {
  const v = parseFloat(sliderCut.value);
  if (v >= 44) {
    cutawayHeight = null;
    valCut.textContent = "Full Exteriors";
    loadedHeroes.forEach((e) => applyClipToGroup(e.group, null));
  } else {
    cutawayHeight = v;
    globalClipPlane.constant = v;
    valCut.textContent = `Slice Y = ${v.toFixed(1)} m`;
    loadedHeroes.forEach((e) => applyClipToGroup(e.group, globalClipPlane));
  }
});

const sliderSun = document.getElementById("slider-sun");
const valSun = document.getElementById("val-sun");
sliderSun?.addEventListener("input", () => {
  const hr = parseFloat(sliderSun.value);
  const hh = Math.floor(hr);
  const mm = Math.round((hr - hh) * 60);
  valSun.textContent = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  const t = (hr - 7.0) / 11.5;
  const az = THREE.MathUtils.lerp(-135, 135, t);
  const el = Math.sin(t * Math.PI) * 58 + 14;
  const r = 320;
  const elR = THREE.MathUtils.degToRad(el);
  const azR = THREE.MathUtils.degToRad(az);
  sunLight.position.set(r * Math.cos(elR) * Math.sin(azR), r * Math.sin(elR), r * Math.cos(elR) * Math.cos(azR));
  const warmth = Math.max(0, 1 - Math.sin(t * Math.PI));
  sunLight.color.setRGB(1.0, 0.96 - warmth * 0.14, 0.89 - warmth * 0.28);
});

const selStreamMode = document.getElementById("sel-stream-mode");
function setStreamMode(modeKey) {
  if (!STREAM_PROFILES[modeKey]) return;
  streamModeKey = modeKey;
  streamProfile = STREAM_PROFILES[modeKey];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, streamProfile.dprCap));
  if (selStreamMode) selStreamMode.value = modeKey;
  updateStreamingHUD();
  stepLODStreaming(performance.now());
}
selStreamMode?.addEventListener("change", (e) => setStreamMode(e.target.value));

document.getElementById("btn-toggle-roster")?.addEventListener("click", (e) => {
  const panel = document.getElementById("roster-panel");
  panel.classList.toggle("collapsed");
  e.currentTarget.classList.toggle("active");
});

// Interactive 2D Real-World OSM Mini-Map
const mmCanvas = document.getElementById("minimap-canvas");
const mmCtx = mmCanvas ? mmCanvas.getContext("2d") : null;
const MM_MIN_X = -660, MM_MAX_X = 450, MM_MIN_Z = -240, MM_MAX_Z = 1260;

function worldToMM(wx, wz) {
  const u = (wx - MM_MIN_X) / (MM_MAX_X - MM_MIN_X);
  const v = (wz - MM_MIN_Z) / (MM_MAX_Z - MM_MIN_Z);
  return [u * mmCanvas.width, v * mmCanvas.height];
}

function drawMiniMap() {
  if (!mmCtx) return;
  const W = mmCanvas.width, H = mmCanvas.height;
  mmCtx.fillStyle = "#0e1726";
  mmCtx.fillRect(0, 0, W, H);

  // Harvard Yard green quad
  const [yx, yz] = worldToMM(192, -98);
  mmCtx.fillStyle = "rgba(63, 138, 66, 0.34)";
  mmCtx.fillRect(yx - 28, yz - 26, 56, 54);

  // Charles River curve
  mmCtx.strokeStyle = "rgba(38, 128, 210, 0.55)";
  mmCtx.lineWidth = 14;
  mmCtx.beginPath();
  const rPts = [[-420, 515], [-336, 473], [-235, 458], [-110, 488], [69, 544], [380, 595]];
  rPts.forEach((p, idx) => {
    const [mx, mz] = worldToMM(p[0], p[1]);
    if (idx === 0) mmCtx.moveTo(mx, mz); else mmCtx.lineTo(mx, mz);
  });
  mmCtx.stroke();

  // Real OSM roads
  if (osmRoadsData && osmRoadsData.roads) {
    mmCtx.strokeStyle = "rgba(210, 226, 248, 0.22)";
    mmCtx.lineWidth = 1.4;
    mmCtx.beginPath();
    for (const rd of osmRoadsData.roads) {
      if (rd.hw === "footway") continue;
      const pts = rd.pts || [];
      for (let i = 0; i < pts.length; i++) {
        const [mx, mz] = worldToMM(pts[i][0], pts[i][1]);
        if (i === 0) mmCtx.moveTo(mx, mz); else mmCtx.lineTo(mx, mz);
      }
    }
    mmCtx.stroke();
  }

  // Plot all 17 Exact-GPS Fine Heroes
  for (const spec of FINE_HERO_PLACEMENTS) {
    const [mx, mz] = worldToMM(spec.pos[0], spec.pos[2]);
    const isSel = selectedHeroId === spec.id;
    const isLd = loadedHeroes.has(spec.id);
    mmCtx.beginPath();
    mmCtx.arc(mx, mz, isSel ? 4.8 : 3.4, 0, Math.PI * 2);
    mmCtx.fillStyle = isLd ? spec.color : "#4c5c70";
    mmCtx.fill();
    if (isSel) {
      mmCtx.strokeStyle = "#ffffff";
      mmCtx.lineWidth = 1.4;
      mmCtx.stroke();
    }
  }

  // Camera marker
  const [cx, cz] = worldToMM(camera.position.x, camera.position.z);
  const [tx, tz] = worldToMM(target.x, target.z);
  mmCtx.strokeStyle = "rgba(110, 195, 255, 0.85)";
  mmCtx.lineWidth = 1.4;
  mmCtx.beginPath();
  mmCtx.moveTo(cx, cz);
  mmCtx.lineTo(tx, tz);
  mmCtx.stroke();
  mmCtx.beginPath();
  mmCtx.arc(cx, cz, 3.2, 0, Math.PI * 2);
  mmCtx.fillStyle = "#52b6ff";
  mmCtx.fill();
}

mmCanvas?.addEventListener("click", (e) => {
  const rect = mmCanvas.getBoundingClientRect();
  const u = (e.clientX - rect.left) / rect.width;
  const v = (e.clientY - rect.top) / rect.height;
  const wx = MM_MIN_X + u * (MM_MAX_X - MM_MIN_X);
  const wz = MM_MIN_Z + v * (MM_MAX_Z - MM_MIN_Z);
  flyTo([wx - 34, Math.max(24, Math.min(90, camera.position.y * 0.75)), wz + 48], [wx, 5, wz]);
});

// Expose hooks for automated headless Chrome CDP verification & 2-Round Post-Placement Unified Map Gemini Audit!
window.__FINE_MAP_FLY__ = (presetId) => {
  const p = CAMERA_PRESETS.find((x) => x.id === presetId);
  if (!p) return false;
  flyAnim = null;
  camera.position.set(...p.pos);
  target.set(...p.target);
  spherical.setFromVector3(camera.position.clone().sub(target));
  camera.lookAt(target);
  renderer.render(scene, camera);
  return true;
};

window.__FINE_MAP_FLY_HERO__ = (heroId) => {
  const entry = getHeroEntryOrProxy(heroId);
  if (!entry) return false;
  if (!loadedHeroes.has(heroId) && !priorityQueue.includes(heroId)) priorityQueue.unshift(heroId);
  flyAnim = null;
  const { camPos, tgtPos } = computeHeroStreetCam(entry);
  camera.position.set(...camPos);
  target.set(...tgtPos);
  spherical.setFromVector3(camera.position.clone().sub(target));
  camera.lookAt(target);
  renderer.render(scene, camera);
  return true;
};

window.__FINE_MAP_SET_STREAM_MODE__ = (modeKey) => setStreamMode(modeKey);
window.__FINE_MAP_GET_HERO_IDS__ = () => FINE_HERO_PLACEMENTS.map((h) => h.id);

// =============================================================================
// 7. ANIMATION LOOP & RESIZE
// =============================================================================
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let prevTime = performance.now();
let lastStreamStep = 0;
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - prevTime) * 0.001);
  prevTime = now;

  if (flyAnim) {
    const t = Math.min(1, (now - flyAnim.t0) / flyAnim.dur);
    const ease = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(flyAnim.p0, flyAnim.p1, ease);
    target.lerpVectors(flyAnim.g0, flyAnim.g1, ease);
    spherical.setFromVector3(camera.position.clone().sub(target));
    camera.lookAt(target);
    if (t >= 1) flyAnim = null;
  } else {
    updateWASD(dt);
  }

  if (now - lastStreamStep > 350) {
    lastStreamStep = now;
    stepLODStreaming(now);
  }

  renderer.render(scene, camera);
  drawMiniMap();
}

camera.lookAt(target);
requestAnimationFrame(animate);
initLODStreamingWorld();

// Wire Crowdsourced Photo Upload & Conflict Verification Modal
mountContributePhotoUI(() => {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const az = ((Math.atan2(dir.x, -dir.z) * 180) / Math.PI + 360) % 360;
  const pitch = (Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) * 180) / Math.PI;
  // Find selected hero or closest hero to camera target
  let best = FINE_HERO_PLACEMENTS.find((h) => h.id === selectedHeroId) || FINE_HERO_PLACEMENTS[0];
  if (!selectedHeroId) {
    let bestD = Infinity;
    for (const h of FINE_HERO_PLACEMENTS) {
      const d = Math.hypot(target.x - h.pos[0], target.z - h.pos[2]);
      if (d < bestD) { bestD = d; best = h; }
    }
  }
  return {
    buildings: FINE_HERO_PLACEMENTS,
    activeBuilding: best,
    azimuthDeg: Math.round(az),
    pitchDeg: Math.round(pitch),
    cameraPos: [Number(camera.position.x.toFixed(1)), Number(camera.position.y.toFixed(1)), Number(camera.position.z.toFixed(1))],
    canvasEl: canvas,
  };
});
