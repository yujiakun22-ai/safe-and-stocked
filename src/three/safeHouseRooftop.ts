import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeSceneChildren, markShared } from './dispose';
import { getConcreteWallTexture, getWoodFloorTexture } from './materials';
import { getRooftopSolarTexture } from './safeHouseExterior';

export type RooftopHerbSpecies = 'rosemary' | 'mint' | 'aloe' | 'alpine_berry';
export type RooftopSniperRifleId = 'air_hunter' | 'bolt_precision' | 'rail_sniper';

export interface RooftopVisualState {
  solarCleanedToday: boolean;
  solarSnowBlocked: boolean;
  rainCoverClosed: boolean;
  rainBufferJugs: number;
  conservatorySlots: Array<{
    species: RooftopHerbSpecies;
    stage: 'growing' | 'ready';
    wateredToday: boolean;
  }>;
  sniperRifleId: RooftopSniperRifleId;
  ammoCrateClaimedToday: boolean;
  weatherMode: WeatherVisualMode;
  hasPower: boolean;
}

export interface RooftopModuleHitboxes {
  ladderHitbox: THREE.Mesh;       // accessible from Front Yard (-10.35, 0..4.45, 0.55)
  hatchHitbox: THREE.Mesh;        // on rooftop (3.15, 4.08, 4.05) to descend
  solarHitbox: THREE.Mesh;        // (-1.65, 4.08, 1.55)
  rainHitbox: THREE.Mesh;         // (-7.7, 4.08, -2.65)
  conservatoryHitbox: THREE.Mesh; // (6.9, 4.08, 2.1)
  sniperPerchHitbox: THREE.Mesh;  // (-8.75, 4.08, 1.35)
  ammoCrateHitbox: THREE.Mesh;    // (-8.65, 4.08, 2.75)
}

export interface SafeHouseRooftopController extends RooftopModuleHitboxes {
  root: THREE.Group;
  muzzleWorldAnchor: THREE.Object3D; // exact rifle barrel tip anchor for 3D muzzle flash & tracer beam!
  syncVisualState: (state: RooftopVisualState) => void;
  setSniperAimPoint: (worldTarget: THREE.Vector3 | null) => void; // aims visible rooftop rifle toward crosshair!
  update: (dt: number, t: number) => void;
  dispose: () => void;
}

// ==================== SHARED PROCEDURAL CLAY TEXTURES ====================
const rooftopTexCache = new Map<string, THREE.CanvasTexture>();

function makeRooftopTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const cached = rooftopTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  markShared(tex);
  rooftopTexCache.set(key, tex);
  return tex;
}

function getLadderPlaqueTexture(): THREE.CanvasTexture {
  return makeRooftopTex('rooftop_ladder_plaque', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8f0dc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f0bf4c';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
    ctx.strokeStyle = '#475566';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#2d3744';
    ctx.font = 'bold 34px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('▲ 天台 ROOF', w * 0.5, h * 0.52);
  });
}

function getInverterScreenTexture(): THREE.CanvasTexture {
  return makeRooftopTex('rooftop_inverter_dial', 256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#263544';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8fd4be';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    // Cute pastel bar graph
    const bars = [0.45, 0.68, 0.85, 0.92, 0.78];
    bars.forEach((val, idx) => {
      const bx = 28 + idx * 42;
      const bh = Math.round(val * 78);
      ctx.fillStyle = idx >= 3 ? '#7be3b3' : '#f7cf63';
      ctx.fillRect(bx, h - 28 - bh, 26, bh);
    });
    ctx.fillStyle = '#e8f7f0';
    ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
    ctx.fillText('SOLAR kW', 26, 36);
  });
}

function getAmmoStencilTexture(): THREE.CanvasTexture {
  return makeRooftopTex('rooftop_ammo_stencil', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#637552';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#46543a';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#f5cf64';
    ctx.fillRect(18, 22, w - 36, 10);
    ctx.fillRect(18, h - 32, w - 36, 10);
    ctx.font = 'bold 32px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('弹药 · AMMO', w * 0.5, h * 0.52);
  });
}

function getRainGaugeTickTexture(): THREE.CanvasTexture {
  return makeRooftopTex('rooftop_rain_gauge', 64, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(220, 245, 252, 0.28)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#44586a';
    for (let y = 24; y <= h - 24; y += 34) {
      ctx.fillRect(8, y, w * 0.45, 5);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

interface PotSlotVisual {
  potGroup: THREE.Group;
  soilMat: THREE.MeshLambertMaterial;
  foliagePivot: THREE.Group;
  speciesGroups: Record<RooftopHerbSpecies, THREE.Group>;
  bloomGroups: Record<RooftopHerbSpecies, THREE.Group>;
  readySparkle: THREE.Mesh;
  isReady: boolean;
  phaseOffset: number;
}

const DECK_Y = 4.08;

/**
 * Builds the 6 interactive Nintendo matte-clay miniature rooftop features mounted on `y = 4.08`:
 * 1. West Exterior Caged Steel Access Ladder (-10.35, 0..4.48, 0.55)
 * 2. Roof Access Hatch Bulkhead (3.15, 4.08, 4.05)
 * 3. Interactive Solar Array & Inverter Console (x ∈ [-4.45, +1.15], z ∈ [-3.15, +1.25], console (-1.65, 4.08, 1.55))
 * 4. Interactive Rainwater Collector & Roof Cistern with animated Acid-Rain Cover (-7.7, 4.08, -2.65)
 * 5. SE Terrace Rooftop Potting Conservatory with 4 dynamic terracotta herb pots (x ∈ [5.4, 9.2], z ∈ [0.4, 3.8])
 * 6. West-Edge Tactical Sniper Perch (live pivoting rifle + muzzleWorldAnchor) & Ammo Supply Crate
 *
 * STRICT PERFORMANCE: ZERO PointLights, static structures merged via mergeStaticSubtree({ convertToLambert: true }),
 * dynamic parts marked userData.noMerge = true, zero per-frame allocations in update().
 */
export function createSafeHouseRooftop(): SafeHouseRooftopController {
  const root = new THREE.Group();
  root.name = 'SafeHouseRooftopModules';

  const staticGroup = new THREE.Group();
  staticGroup.name = 'SafeHouseRooftopStatic';
  root.add(staticGroup);

  const dynamicGroup = new THREE.Group();
  dynamicGroup.name = 'SafeHouseRooftopDynamic';
  dynamicGroup.userData.noMerge = true;
  root.add(dynamicGroup);

  // ==================== SHARED MATTE CLAY PALETTE (ZERO PointLights!) ====================
  const creamConcreteMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xf4ede0,
  });
  const concreteCurbMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xe3dacb,
  });
  const honeyWoodMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xe8bc82,
  });
  const cedarWoodMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xc98b55,
  });
  const slateSteelMat = new THREE.MeshLambertMaterial({ color: 0x55677a });
  const slateDarkMat = new THREE.MeshLambertMaterial({ color: 0x3f4c5a });
  const silverAluMat = new THREE.MeshLambertMaterial({ color: 0xd3dde6 });
  const butterYellowMat = new THREE.MeshLambertMaterial({ color: 0xf2c95a });
  const coralClayMat = new THREE.MeshLambertMaterial({ color: 0xe67c6a });
  const mintFrameMat = new THREE.MeshLambertMaterial({ color: 0x9cd9c2 });
  const mintGlassMat = new THREE.MeshLambertMaterial({
    color: 0xd6f5ea,
    emissive: 0x9de0c9,
    emissiveIntensity: 0.08,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const aquaTankMat = new THREE.MeshLambertMaterial({ color: 0xdcebf0 });
  const aquaBandMat = new THREE.MeshLambertMaterial({ color: 0x72b9d6 });
  const copperPipeMat = new THREE.MeshLambertMaterial({ color: 0xc78458 });
  const terracottaMat = new THREE.MeshLambertMaterial({ color: 0xd47652 });
  const sandbagMatA = new THREE.MeshLambertMaterial({ color: 0xc8b392 });
  const sandbagMatB = new THREE.MeshLambertMaterial({ color: 0xbda582 });
  const oliveCrateMat = new THREE.MeshLambertMaterial({ color: 0x697c56 });
  const oliveDarkMat = new THREE.MeshLambertMaterial({ color: 0x4d5c3f });
  const snowClayMat = new THREE.MeshLambertMaterial({
    color: 0xf3f9fc,
    emissive: 0xd5ebf7,
    emissiveIntensity: 0.08,
  });
  const ladderPlaqueMat = new THREE.MeshLambertMaterial({ map: getLadderPlaqueTexture() });
  const inverterScreenMat = new THREE.MeshLambertMaterial({
    map: getInverterScreenTexture(),
    emissive: 0x7bcfa9,
    emissiveIntensity: 0.16,
  });
  const ammoStencilMat = new THREE.MeshLambertMaterial({ map: getAmmoStencilTexture() });
  const rainGaugeTickMat = new THREE.MeshLambertMaterial({
    map: getRainGaugeTickTexture(),
    transparent: true,
    depthWrite: false,
  });

  // Dynamic materials (never deduplicated so visual state sync never leaks across static batches)
  const makeDynamicMat = (params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial => {
    const m = new THREE.MeshLambertMaterial(params);
    m.userData.noDedupe = true;
    return m;
  };

  const addStaticMesh = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotX = 0,
    rotY = 0,
    rotZ = 0
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = false;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // ==================== 1. WEST EXTERIOR CAGED STEEL ACCESS LADDER (-10.35, 0..4.48, 0.55) ====================
  const ladderGroup = new THREE.Group();
  ladderGroup.name = 'rooftop_west_ladder';
  ladderGroup.position.set(-10.35, 0, 0.55);

  const railGeo = new THREE.CylinderGeometry(0.032, 0.032, 4.92, 6);
  for (const rz of [-0.27, 0.27]) {
    // Vertical climbing rail (x = -0.10 -> world -10.45)
    addStaticMesh(ladderGroup, railGeo, slateSteelMat, -0.1, 2.48, rz);
    // Curved gooseneck handrail arching smoothly over west parapet onto roof deck
    const archTop = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.03, 6, 10, Math.PI),
      butterYellowMat
    );
    archTop.position.set(0.22, 4.94, rz);
    archTop.castShadow = false;
    archTop.receiveShadow = true;
    ladderGroup.add(archTop);
    // Landing stanchion dropping neatly inside the parapet to deck y = 4.08
    addStaticMesh(
      ladderGroup,
      new THREE.CylinderGeometry(0.03, 0.032, 0.88, 6),
      slateSteelMat,
      0.54,
      4.52,
      rz
    );
    // Standoff wall brackets anchoring to west concrete wall (world x = -10.26)
    for (const by of [0.85, 2.15, 3.45]) {
      addStaticMesh(ladderGroup, new THREE.BoxGeometry(0.24, 0.055, 0.06), slateDarkMat, 0.01, by, rz);
    }
  }

  // 13 matte butter-yellow & steel climbing rungs
  const rungGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.54, 6);
  for (let i = 0; i < 13; i++) {
    const ry = 0.32 + i * 0.335;
    addStaticMesh(
      ladderGroup,
      rungGeo,
      i % 2 === 0 ? butterYellowMat : silverAluMat,
      -0.1,
      ry,
      0,
      Math.PI / 2,
      0,
      0
    );
  }

  // 4 semicircular safety cage hoops facing west (-X) + rail mounting tabs + 3 vertical spine straps
  const hoopGeo = new THREE.TorusGeometry(0.41, 0.024, 6, 12, Math.PI);
  const hoopTabGeo = new THREE.BoxGeometry(0.045, 0.045, 0.16);
  for (const hy of [1.95, 2.75, 3.55, 4.35]) {
    const hoop = new THREE.Mesh(hoopGeo, slateSteelMat);
    hoop.position.set(-0.12, hy, 0);
    hoop.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    hoop.castShadow = false;
    hoop.receiveShadow = true;
    ladderGroup.add(hoop);
    for (const tz of [-0.34, 0.34]) {
      addStaticMesh(ladderGroup, hoopTabGeo, slateDarkMat, -0.11, hy, tz);
    }
  }
  const spineGeo = new THREE.BoxGeometry(0.035, 2.52, 0.035);
  for (const angle of [-Math.PI * 0.34, 0, Math.PI * 0.34]) {
    const sx = -0.12 - Math.cos(angle) * 0.41;
    const sz = Math.sin(angle) * 0.41;
    addStaticMesh(ladderGroup, spineGeo, slateDarkMat, sx, 3.15, sz);
  }

  // Parapet crossover landing tread & roof step-down pad (sits cleanly over parapet top y = 4.47)
  addStaticMesh(
    ladderGroup,
    optimizeRoundedBox(0.56, 0.07, 0.72, 1, 0.015),
    slateDarkMat,
    0.25,
    4.505,
    0
  );
  addStaticMesh(
    ladderGroup,
    optimizeRoundedBox(0.42, 0.16, 0.72, 1, 0.02),
    honeyWoodMat,
    0.62,
    4.16,
    0
  );

  // Cute mini safety sign plaque on west side of ladder cage
  addStaticMesh(ladderGroup, new THREE.BoxGeometry(0.04, 0.32, 0.56), slateDarkMat, -0.54, 1.98, 0);
  addStaticMesh(
    ladderGroup,
    new THREE.BoxGeometry(0.52, 0.28, 0.02),
    ladderPlaqueMat,
    -0.572,
    1.98,
    0,
    0,
    -Math.PI / 2,
    0
  );
  staticGroup.add(ladderGroup);

  // ==================== 2. ROOF ACCESS HATCH BULKHEAD (3.15, 4.08, 4.05) ====================
  const hatchGroup = new THREE.Group();
  hatchGroup.name = 'rooftop_access_hatch';
  hatchGroup.position.set(3.15, DECK_Y, 4.05);

  // Cream concrete bulkhead plinth curb + dark base trim
  addStaticMesh(hatchGroup, optimizeRoundedBox(1.48, 0.1, 1.48, 1, 0.02), slateDarkMat, 0, 0.05, 0);
  addStaticMesh(hatchGroup, optimizeRoundedBox(1.36, 0.3, 1.36, 1, 0.03), creamConcreteMat, 0, 0.22, 0);
  // Warm interior stairwell recess + glowing amber light band (ZERO PointLights!)
  const hatchWellGlowMat = makeDynamicMat({
    color: 0xffefc9,
    emissive: 0xffb859,
    emissiveIntensity: 0.45,
  });
  const hatchWellMesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 1.06), hatchWellGlowMat);
  hatchWellMesh.position.set(0, 0.355, 0);
  hatchWellMesh.castShadow = false;
  hatchWellMesh.userData.noMerge = true;
  hatchGroup.add(hatchWellMesh);

  // Two cute honey-wood interior step treads visible inside hatch rim
  addStaticMesh(hatchGroup, new THREE.BoxGeometry(0.92, 0.05, 0.24), honeyWoodMat, 0, 0.38, 0.24);
  addStaticMesh(hatchGroup, new THREE.BoxGeometry(0.92, 0.05, 0.24), cedarWoodMat, 0, 0.35, -0.06);

  // Propped-open slate steel hatch lid with pastel-mint skylight window pane
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.39, -0.58);
  lidGroup.rotation.x = -0.38;
  addStaticMesh(lidGroup, optimizeRoundedBox(1.24, 0.09, 1.22, 1, 0.02), slateSteelMat, 0, 0.04, 0.58);
  addStaticMesh(lidGroup, new THREE.BoxGeometry(0.86, 0.04, 0.82), mintGlassMat, 0, 0.075, 0.58);
  addStaticMesh(lidGroup, new THREE.BoxGeometry(0.88, 0.05, 0.055), mintFrameMat, 0, 0.085, 0.58);
  addStaticMesh(lidGroup, new THREE.BoxGeometry(0.055, 0.05, 0.84), mintFrameMat, 0, 0.085, 0.58);
  // Lid pull handle & pneumatic prop struts
  addStaticMesh(lidGroup, new THREE.BoxGeometry(0.32, 0.04, 0.05), butterYellowMat, 0, 0.11, 1.08);
  hatchGroup.add(lidGroup);
  for (const sx of [-0.52, 0.52]) {
    addStaticMesh(hatchGroup, new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), silverAluMat, sx, 0.54, 0.16, 0.22, 0, 0);
  }

  // U-shaped butter-yellow safety handrail around West, North, and East sides (South open for entry)
  const postGeo = new THREE.CylinderGeometry(0.026, 0.028, 0.68, 6);
  for (const [px, pz] of [
    [-0.64, -0.64],
    [0.64, -0.64],
    [-0.64, 0.6],
    [0.64, 0.6],
  ]) {
    addStaticMesh(hatchGroup, postGeo, butterYellowMat, px, 0.68, pz);
  }
  addStaticMesh(hatchGroup, new THREE.CylinderGeometry(0.024, 0.024, 1.3, 6), butterYellowMat, 0, 1.0, -0.64, 0, 0, Math.PI / 2);
  addStaticMesh(hatchGroup, new THREE.CylinderGeometry(0.024, 0.024, 1.26, 6), butterYellowMat, -0.64, 1.0, -0.02, Math.PI / 2, 0, 0);
  addStaticMesh(hatchGroup, new THREE.CylinderGeometry(0.024, 0.024, 1.26, 6), butterYellowMat, 0.64, 1.0, -0.02, Math.PI / 2, 0, 0);
  // Front warm coral-and-butter entry indicator stripe on south sill
  addStaticMesh(hatchGroup, optimizeRoundedBox(1.16, 0.07, 0.08, 1, 0.015), coralClayMat, 0, 0.34, 0.71);
  // Subtle glowing beacon dome on front-right rail post
  const hatchBeaconMat = makeDynamicMat({
    color: 0xfff0c7,
    emissive: 0xffbd59,
    emissiveIntensity: 0.55,
  });
  const hatchBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), hatchBeaconMat);
  hatchBeacon.position.set(3.15 + 0.64, DECK_Y + 1.06, 4.05 + 0.6);
  hatchBeacon.castShadow = false;
  hatchBeacon.userData.noMerge = true;
  dynamicGroup.add(hatchBeacon);
  staticGroup.add(hatchGroup);

  // ==================== 3. INTERACTIVE SOLAR ARRAY & INVERTER CONSOLE ====================
  // Footprint: x ∈ [-4.45, +1.15], z ∈ [-3.15, +1.25], inverter console at (-1.65, 4.08, 1.55)
  const solarStaticGroup = new THREE.Group();
  solarStaticGroup.name = 'rooftop_solar_static';

  const solarCellMat = makeDynamicMat({
    map: getRooftopSolarTexture(),
    color: 0xffffff,
    emissive: 0x1e4780,
    emissiveIntensity: 0.16,
  });

  const solarSnowOverlay = new THREE.Group();
  solarSnowOverlay.name = 'rooftop_solar_snow_overlay';
  solarSnowOverlay.userData.noMerge = true;

  const panelColsX = [-3.55, -1.65, 0.25];
  const panelRowsZ = [-2.45, 0.45];

  for (const rowZ of panelRowsZ) {
    // Low connecting aluminum rail running across the row
    addStaticMesh(solarStaticGroup, new THREE.BoxGeometry(5.1, 0.05, 0.08), slateDarkMat, -1.65, DECK_Y + 0.16, rowZ - 0.34);
    addStaticMesh(solarStaticGroup, new THREE.BoxGeometry(5.1, 0.05, 0.08), slateDarkMat, -1.65, DECK_Y + 0.12, rowZ + 0.34);

    for (const colX of panelColsX) {
      const panelHolder = new THREE.Group();
      panelHolder.position.set(colX, DECK_Y, rowZ);

      // Ballast feet & tilted tripod rack legs
      for (const sx of [-0.54, 0.54]) {
        addStaticMesh(panelHolder, optimizeRoundedBox(0.24, 0.09, 0.94, 1, 0.02), concreteCurbMat, sx, 0.045, 0);
        addStaticMesh(panelHolder, new THREE.CylinderGeometry(0.028, 0.034, 0.78, 6), slateSteelMat, sx, 0.41, -0.34);
        addStaticMesh(panelHolder, new THREE.CylinderGeometry(0.028, 0.034, 0.32, 6), slateSteelMat, sx, 0.18, 0.34);
      }

      // Tilted solar panel frame & photovoltaic glass cell plate
      const tiltGroup = new THREE.Group();
      tiltGroup.position.set(0, 0.58, 0);
      tiltGroup.rotation.x = 0.4;
      addStaticMesh(tiltGroup, optimizeRoundedBox(1.62, 0.07, 1.12, 1, 0.015), silverAluMat, 0, 0, 0);

      const cellPlate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.032, 1.0), solarCellMat);
      cellPlate.position.set(0, 0.032, 0);
      cellPlate.castShadow = false;
      cellPlate.receiveShadow = true;
      tiltGroup.add(cellPlate);
      panelHolder.add(tiltGroup);
      solarStaticGroup.add(panelHolder);

      // Matching dynamic blizzard snow blanket slab hovering cleanly above the tilted glass
      const snowHolder = new THREE.Group();
      snowHolder.position.set(colX, DECK_Y + 0.58, rowZ);
      snowHolder.rotation.x = 0.4;
      const snowDrift = new THREE.Mesh(optimizeRoundedBox(1.56, 0.09, 1.06, 1, 0.038), snowClayMat);
      snowDrift.position.set(0, 0.088, 0);
      snowDrift.castShadow = false;
      snowDrift.receiveShadow = true;
      snowHolder.add(snowDrift);
      solarSnowOverlay.add(snowHolder);
    }
  }

  // Cable conduit linking both rows to the inverter console at (-1.65, 4.08, 1.55)
  addStaticMesh(solarStaticGroup, new THREE.CylinderGeometry(0.035, 0.035, 3.85, 6), copperPipeMat, -1.65, DECK_Y + 0.06, -0.45, Math.PI / 2, 0, 0);

  // Inverter Control Console at (-1.65, 4.08, 1.55)
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(-1.65, DECK_Y, 1.55);
  addStaticMesh(consoleGroup, optimizeRoundedBox(0.84, 0.14, 0.54, 1, 0.025), concreteCurbMat, 0, 0.07, 0);
  addStaticMesh(consoleGroup, optimizeRoundedBox(0.74, 0.84, 0.42, 1, 0.04), creamConcreteMat, 0, 0.55, 0);
  addStaticMesh(consoleGroup, optimizeRoundedBox(0.78, 0.12, 0.48, 1, 0.025), slateSteelMat, 0, 0.99, -0.01, 0.08, 0, 0);
  // Front meter readout & butter-yellow breaker lever
  addStaticMesh(consoleGroup, new THREE.BoxGeometry(0.46, 0.28, 0.03), inverterScreenMat, -0.07, 0.68, 0.215);
  addStaticMesh(consoleGroup, optimizeRoundedBox(0.11, 0.22, 0.08, 1, 0.015), slateDarkMat, 0.24, 0.64, 0.22);
  addStaticMesh(consoleGroup, new THREE.BoxGeometry(0.05, 0.14, 0.09), butterYellowMat, 0.24, 0.68, 0.25, -0.35, 0, 0);
  // Decorative side cooling louvers
  for (let ly = 0.32; ly <= 0.52; ly += 0.08) {
    addStaticMesh(consoleGroup, new THREE.BoxGeometry(0.48, 0.032, 0.03), slateSteelMat, -0.04, ly, 0.212);
  }
  solarStaticGroup.add(consoleGroup);
  staticGroup.add(solarStaticGroup);

  // Dynamic inverter console snow cap (part of solarSnowOverlay)
  const consoleSnow = new THREE.Mesh(optimizeRoundedBox(0.76, 0.08, 0.46, 1, 0.032), snowClayMat);
  consoleSnow.position.set(-1.65, DECK_Y + 1.07, 1.54);
  consoleSnow.rotation.x = 0.08;
  consoleSnow.castShadow = false;
  consoleSnow.receiveShadow = true;
  solarSnowOverlay.add(consoleSnow);
  mergeStaticSubtree(solarSnowOverlay, { convertToLambert: true });
  solarSnowOverlay.userData.noMerge = true;
  solarSnowOverlay.visible = false;
  dynamicGroup.add(solarSnowOverlay);

  // Dynamic Inverter Status LED Pill (mint when cleaned / amber when dusty or snowed)
  const solarLedMat = makeDynamicMat({
    color: 0xdffbf0,
    emissive: 0x5be3a6,
    emissiveIntensity: 0.65,
  });
  const solarLedMesh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), solarLedMat);
  solarLedMesh.scale.set(1.25, 0.85, 0.7);
  solarLedMesh.position.set(-1.65 + 0.24, DECK_Y + 0.84, 1.55 + 0.22);
  solarLedMesh.castShadow = false;
  solarLedMesh.userData.noMerge = true;
  dynamicGroup.add(solarLedMesh);

  // ==================== 4. INTERACTIVE RAINWATER COLLECTOR & ROOF CISTERN (-7.7, 4.08, -2.65) ====================
  const rainStaticGroup = new THREE.Group();
  rainStaticGroup.name = 'rooftop_rain_cistern_static';
  rainStaticGroup.position.set(-7.7, DECK_Y, -2.65);

  // Concrete anchor pads & elevated slate-steel tripod/quad stand
  for (const [lx, lz] of [
    [-0.56, -0.56],
    [0.56, -0.56],
    [-0.56, 0.56],
    [0.56, 0.56],
  ]) {
    addStaticMesh(rainStaticGroup, optimizeRoundedBox(0.26, 0.14, 0.26, 1, 0.025), concreteCurbMat, lx, 0.07, lz);
    addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.052, 0.062, 0.68, 6), slateDarkMat, lx, 0.42, lz);
  }
  // Cross braces & circular steel support cradle
  addStaticMesh(rainStaticGroup, optimizeRoundedBox(1.48, 0.1, 1.48, 1, 0.025), slateSteelMat, 0, 0.74, 0);

  // Plump matte-cream/aqua cylindrical cistern body with soft aqua reinforcement bands
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.74, 0.76, 1.34, 16), aquaTankMat, 0, 1.44, 0);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.77, 0.77, 0.14, 16), aquaBandMat, 0, 1.15, 0);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.77, 0.77, 0.14, 16), aquaBandMat, 0, 1.78, 0);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.78, 0.76, 0.09, 16), slateSteelMat, 0, 2.1, 0);

  // Wide angled rain-catch funnel dish on top of the cistern
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.89, 0.44, 0.3, 16, 1, true), aquaBandMat, 0, 2.26, 0);
  addStaticMesh(rainStaticGroup, new THREE.TorusGeometry(0.89, 0.045, 6, 18), silverAluMat, 0, 2.4, 0, Math.PI / 2, 0, 0);
  // Central mint strainer grate & inner catch basin floor
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.45, 0.42, 0.06, 14), mintFrameMat, 0, 2.14, 0);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.24, 0.24, 0.07, 10), slateDarkMat, 0, 2.16, 0);

  // Copper downpipe dropping cleanly from cistern elbow toward B1
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.055, 0.055, 0.28, 6), copperPipeMat, 0.78, 1.05, 0.24, 0, 0, Math.PI / 2);
  addStaticMesh(rainStaticGroup, new THREE.SphereGeometry(0.075, 8, 6), copperPipeMat, 0.89, 1.05, 0.24);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.055, 0.055, 1.05, 6), copperPipeMat, 0.89, 0.52, 0.24);
  addStaticMesh(rainStaticGroup, new THREE.CylinderGeometry(0.12, 0.14, 0.14, 8), slateDarkMat, 0.89, 0.07, 0.24);

  // Water level gauge housing mounted on SE front face (local x = 0.44, z = 0.64)
  addStaticMesh(rainStaticGroup, optimizeRoundedBox(0.24, 1.04, 0.12, 1, 0.02), slateDarkMat, 0.44, 1.46, 0.64, 0, 0.58, 0);
  addStaticMesh(rainStaticGroup, new THREE.PlaneGeometry(0.16, 0.92), rainGaugeTickMat, 0.495, 1.46, 0.715, 0, 0.58, 0);
  staticGroup.add(rainStaticGroup);

  // Dynamic Animated Hinged Acid-Rain Cover Lid (rotates smoothly around north rim hinge!)
  const rainCoverPivot = new THREE.Group();
  rainCoverPivot.name = 'rooftop_rain_cover_pivot';
  rainCoverPivot.position.set(-7.7, DECK_Y + 2.41, -2.65 - 0.88);
  rainCoverPivot.userData.noMerge = true;

  const lidDome = new THREE.Mesh(
    new THREE.ConeGeometry(0.92, 0.26, 16),
    coralClayMat
  );
  lidDome.position.set(0, 0.14, 0.88);
  lidDome.castShadow = false;
  lidDome.receiveShadow = true;

  const lidRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.93, 0.93, 0.07, 16),
    creamConcreteMat
  );
  lidRim.position.set(0, 0.02, 0.88);
  lidRim.castShadow = false;
  lidRim.receiveShadow = true;

  const lidLatch = new THREE.Mesh(
    optimizeRoundedBox(0.28, 0.08, 0.14, 1, 0.02),
    butterYellowMat
  );
  lidLatch.position.set(0, 0.07, 1.76);
  lidLatch.castShadow = false;

  const hingeBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.38, 6),
    slateDarkMat
  );
  hingeBar.rotation.z = Math.PI / 2;
  hingeBar.castShadow = false;

  const rainSnowCap = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.16, 14), snowClayMat);
  rainSnowCap.position.set(0, 0.24, 0.88);
  rainSnowCap.castShadow = false;
  rainSnowCap.receiveShadow = true;
  rainSnowCap.visible = false;

  rainCoverPivot.add(lidDome, lidRim, lidLatch, hingeBar, rainSnowCap);
  dynamicGroup.add(rainCoverPivot);

  // Dynamic Red/Coral Valve Handwheel on south tank face (spins smoothly when toggled!)
  const rainValveWheel = new THREE.Group();
  rainValveWheel.position.set(-7.7 - 0.12, DECK_Y + 1.06, -2.65 + 0.8);
  rainValveWheel.userData.noMerge = true;
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.026, 6, 12), coralClayMat);
  const wheelSpokeA = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.028, 0.028), coralClayMat);
  const wheelSpokeB = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.26, 0.028), coralClayMat);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 8), butterYellowMat);
  wheelHub.rotation.x = Math.PI / 2;
  rainValveWheel.add(wheelRing, wheelSpokeA, wheelSpokeB, wheelHub);
  rainValveWheel.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });
  dynamicGroup.add(rainValveWheel);

  // Dynamic Visible Translucent Cyan Water Level Column inside the gauge bar
  const rainLevelMat = makeDynamicMat({
    color: 0x62dff2,
    emissive: 0x3ecbe0,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.88,
  });
  const rainLevelMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.06), rainLevelMat);
  rainLevelMesh.position.set(-7.7 + 0.475, DECK_Y + 1.46, -2.65 + 0.685);
  rainLevelMesh.rotation.y = 0.58;
  rainLevelMesh.castShadow = false;
  rainLevelMesh.userData.noMerge = true;
  dynamicGroup.add(rainLevelMesh);

  // ==================== 5. SE TERRACE ROOFTOP POTTING CONSERVATORY (x ∈ [5.4, 9.2], z ∈ [0.4, 3.8]) ====================
  // Center = (7.3, 4.08, 2.1), W = 3.8, D = 3.4, open west doorway facing x = 5.0, z = 2.1
  const consGroup = new THREE.Group();
  consGroup.name = 'rooftop_potting_conservatory_static';
  consGroup.position.set(7.3, DECK_Y, 2.1);

  const cW = 3.8;
  const cD = 3.4;
  const halfW = cW * 0.5; // 1.9
  const halfD = cD * 0.5; // 1.7
  const floorH = 0.14;
  const kneeH = 0.5;
  const eaveH = 1.88;
  const ridgeH = 2.48;

  // Raised honey-wood deck plank floor (clears blizzard roof snow cleanly!) + west doormat
  addStaticMesh(consGroup, optimizeRoundedBox(cW, floorH, cD, 1, 0.025), honeyWoodMat, 0, floorH * 0.5, 0);
  addStaticMesh(consGroup, optimizeRoundedBox(0.56, 0.05, 1.18, 1, 0.015), cedarWoodMat, -halfW - 0.28, 0.06, 0);

  // Cream plaster low kneewalls (North, East, South, and flanking West doorway z ∈ [-0.65, +0.65])
  const kneeY = floorH + kneeH * 0.5;
  addStaticMesh(consGroup, optimizeRoundedBox(cW, kneeH, 0.14, 1, 0.02), creamConcreteMat, 0, kneeY, -halfD + 0.07);
  addStaticMesh(consGroup, optimizeRoundedBox(cW, kneeH, 0.14, 1, 0.02), creamConcreteMat, 0, kneeY, halfD - 0.07);
  addStaticMesh(consGroup, optimizeRoundedBox(0.14, kneeH, cD, 1, 0.02), creamConcreteMat, halfW - 0.07, kneeY, 0);
  // West wall north & south piers flanking the 1.3m open doorway
  addStaticMesh(consGroup, optimizeRoundedBox(0.14, kneeH, 1.05, 1, 0.02), creamConcreteMat, -halfW + 0.07, kneeY, -1.175);
  addStaticMesh(consGroup, optimizeRoundedBox(0.14, kneeH, 1.05, 1, 0.02), creamConcreteMat, -halfW + 0.07, kneeY, 1.175);

  // Honey-wood sill caps along top of kneewalls
  const sillY = floorH + kneeH + 0.03;
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW + 0.06, 0.06, 0.2), honeyWoodMat, 0, sillY, -halfD + 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW + 0.06, 0.06, 0.2), honeyWoodMat, 0, sillY, halfD - 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.2, 0.06, cD + 0.06), honeyWoodMat, halfW - 0.07, sillY, 0);

  // Pastel-mint structural frame posts & eave ring beams
  const postH = eaveH - floorH;
  const postY = floorH + postH * 0.5;
  for (const px of [-halfW + 0.07, 0, halfW - 0.07]) {
    addStaticMesh(consGroup, new THREE.BoxGeometry(0.095, postH, 0.095), mintFrameMat, px, postY, -halfD + 0.07);
    addStaticMesh(consGroup, new THREE.BoxGeometry(0.095, postH, 0.095), mintFrameMat, px, postY, halfD - 0.07);
  }
  // East center post + West doorway jamb posts
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.095, postH, 0.095), mintFrameMat, halfW - 0.07, postY, 0);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.11, postH, 0.11), honeyWoodMat, -halfW + 0.07, postY, -0.66);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.11, postH, 0.11), honeyWoodMat, -halfW + 0.07, postY, 0.66);
  // Charming wooden doorway lintel arch header
  addStaticMesh(consGroup, optimizeRoundedBox(0.14, 0.12, 1.42, 1, 0.02), honeyWoodMat, -halfW + 0.07, eaveH - 0.08, 0);

  // Eave top beams
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW + 0.1, 0.09, 0.12), mintFrameMat, 0, eaveH, -halfD + 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW + 0.1, 0.09, 0.12), mintFrameMat, 0, eaveH, halfD - 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.12, 0.09, cD + 0.1), mintFrameMat, -halfW + 0.07, eaveH, 0);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.12, 0.09, cD + 0.1), mintFrameMat, halfW - 0.07, eaveH, 0);

  // Translucent pastel-mint vertical glass panes (leaving west doorway open!)
  const glassH = eaveH - (floorH + kneeH) - 0.08;
  const glassY = floorH + kneeH + 0.06 + glassH * 0.5;
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW - 0.22, glassH, 0.04), mintGlassMat, 0, glassY, -halfD + 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(cW - 0.22, glassH, 0.04), mintGlassMat, 0, glassY, halfD - 0.07);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.04, glassH, cD - 0.22), mintGlassMat, halfW - 0.07, glassY, 0);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.04, glassH, 0.92), mintGlassMat, -halfW + 0.07, glassY, -1.175);
  addStaticMesh(consGroup, new THREE.BoxGeometry(0.04, glassH, 0.92), mintGlassMat, -halfW + 0.07, glassY, 1.175);

  // Pitched pastel-mint & honey-wood gable glass roof (ridge running East-West along X)
  const consRise = ridgeH - eaveH;
  const consRun = halfD;
  const consSlopeLen = Math.hypot(consRun, consRise);
  const consSlopeAng = Math.atan2(consRise, consRun);

  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(cW - 0.14, 0.04, consSlopeLen), mintGlassMat);
    pane.position.set(0, eaveH + consRise * 0.5, side * consRun * 0.5);
    pane.rotation.x = side * consSlopeAng;
    pane.castShadow = false;
    pane.receiveShadow = false;
    consGroup.add(pane);

    for (const rx of [-halfW + 0.07, -0.62, 0.62, halfW - 0.07]) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.08, consSlopeLen + 0.1), mintFrameMat);
      rafter.position.set(rx, eaveH + consRise * 0.5 + 0.02, side * consRun * 0.5);
      rafter.rotation.x = side * consSlopeAng;
      rafter.castShadow = false;
      rafter.receiveShadow = true;
      consGroup.add(rafter);
    }
  }
  // Ridge beam + cute butter-yellow decorative ridge finials
  addStaticMesh(consGroup, optimizeRoundedBox(cW + 0.16, 0.1, 0.12, 1, 0.02), honeyWoodMat, 0, ridgeH + 0.02, 0);
  addStaticMesh(consGroup, new THREE.SphereGeometry(0.075, 8, 6), butterYellowMat, -halfW - 0.02, ridgeH + 0.1, 0);
  addStaticMesh(consGroup, new THREE.SphereGeometry(0.075, 8, 6), butterYellowMat, halfW + 0.02, ridgeH + 0.1, 0);

  // Cozy warm hanging conservatory lantern (subtle matte emissive, ZERO PointLights!)
  addStaticMesh(consGroup, new THREE.CylinderGeometry(0.015, 0.015, 0.34, 5), slateDarkMat, -0.25, ridgeH - 0.18, 0);
  const consLanternMat = makeDynamicMat({
    color: 0xfff5d6,
    emissive: 0xffc668,
    emissiveIntensity: 0.42,
  });
  const consLantern = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), consLanternMat);
  consLantern.position.set(7.3 - 0.25, DECK_Y + ridgeH - 0.38, 2.1);
  consLantern.castShadow = false;
  consLantern.userData.noMerge = true;
  dynamicGroup.add(consLantern);

  // Interior Cedar Potting Bench along East wall (local x = 0.92, z ∈ [-1.32, +1.32], top y = 0.94)
  addStaticMesh(consGroup, optimizeRoundedBox(0.92, 0.08, 2.74, 1, 0.02), cedarWoodMat, 0.92, 0.9, 0);
  addStaticMesh(consGroup, optimizeRoundedBox(0.84, 0.06, 2.6, 1, 0.015), honeyWoodMat, 0.92, 0.42, 0);
  for (const [bx, bz] of [
    [0.52, -1.24],
    [1.3, -1.24],
    [0.52, 1.24],
    [1.3, 1.24],
  ]) {
    addStaticMesh(consGroup, new THREE.BoxGeometry(0.08, 0.78, 0.08), cedarWoodMat, bx, 0.52, bz);
  }
  // Potting soil sack & stacked spare clay pots on lower bench shelf
  addStaticMesh(consGroup, optimizeRoundedBox(0.42, 0.28, 0.54, 1, 0.06), sandbagMatB, 0.92, 0.58, -0.78);
  addStaticMesh(consGroup, new THREE.CylinderGeometry(0.12, 0.085, 0.18, 10), terracottaMat, 0.88, 0.54, 0.72);
  addStaticMesh(consGroup, new THREE.CylinderGeometry(0.12, 0.085, 0.18, 10), terracottaMat, 0.96, 0.54, 0.98);

  // Cute Butter-Yellow Watering Can perched on a side cedar stool near doorway (local (-0.75, 0.56, -1.15))
  addStaticMesh(consGroup, optimizeRoundedBox(0.54, 0.44, 0.54, 1, 0.025), cedarWoodMat, -0.78, 0.36, -1.16);
  addStaticMesh(consGroup, new THREE.CylinderGeometry(0.13, 0.15, 0.24, 10), butterYellowMat, -0.78, 0.7, -1.16);
  addStaticMesh(consGroup, new THREE.CylinderGeometry(0.022, 0.036, 0.28, 6), butterYellowMat, -0.61, 0.76, -1.08, 0, 0, -0.95);
  addStaticMesh(consGroup, new THREE.SphereGeometry(0.045, 8, 6), silverAluMat, -0.49, 0.83, -1.04);
  addStaticMesh(consGroup, new THREE.TorusGeometry(0.09, 0.02, 6, 10, Math.PI), butterYellowMat, -0.91, 0.72, -1.18, 0, 0, Math.PI / 2);

  // Two cozy static entrance flower pots flanking the open west doorway
  for (const ez of [-0.95, 0.95]) {
    addStaticMesh(consGroup, new THREE.CylinderGeometry(0.19, 0.14, 0.28, 10), terracottaMat, -halfW - 0.26, 0.14, ez);
    addStaticMesh(consGroup, new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshLambertMaterial({ color: 0x62b56e }), -halfW - 0.26, 0.34, ez);
    addStaticMesh(consGroup, new THREE.SphereGeometry(0.06, 6, 5), coralClayMat, -halfW - 0.22, 0.47, ez + 0.05);
  }
  staticGroup.add(consGroup);

  // Dynamic Blizzard Snow Drift Strips for Conservatory Roof
  const consSnowGroup = new THREE.Group();
  consSnowGroup.position.set(7.3, DECK_Y, 2.1);
  consSnowGroup.userData.noMerge = true;
  const cRidgeSnow = new THREE.Mesh(optimizeRoundedBox(cW - 0.12, 0.08, 0.38, 1, 0.03), snowClayMat);
  cRidgeSnow.position.set(0, ridgeH + 0.08, 0);
  cRidgeSnow.castShadow = false;
  cRidgeSnow.receiveShadow = true;
  consSnowGroup.add(cRidgeSnow);
  for (const side of [-1, 1]) {
    const eaveSnow = new THREE.Mesh(optimizeRoundedBox(cW - 0.16, 0.075, 0.44, 1, 0.028), snowClayMat);
    eaveSnow.position.set(0, eaveH + 0.1, side * (halfD - 0.22));
    eaveSnow.rotation.x = side * consSlopeAng;
    eaveSnow.castShadow = false;
    eaveSnow.receiveShadow = true;
    consSnowGroup.add(eaveSnow);
  }
  mergeStaticSubtree(consSnowGroup, { convertToLambert: true });
  consSnowGroup.userData.noMerge = true;
  consSnowGroup.visible = false;
  dynamicGroup.add(consSnowGroup);

  // 4 Dynamic Terracotta Clay Plant Pots arranged along the Cedar Potting Bench
  const leafDarkMat = new THREE.MeshLambertMaterial({ color: 0x458c56 });
  const leafBrightMat = new THREE.MeshLambertMaterial({ color: 0x63c778 });
  const aloeMat = new THREE.MeshLambertMaterial({ color: 0x7ec99b });
  const rosemaryFlowerMat = new THREE.MeshLambertMaterial({ color: 0x9e8ce6 });
  const whiteBlossomMat = new THREE.MeshLambertMaterial({ color: 0xfff8e8 });
  const aloeBloomMat = new THREE.MeshLambertMaterial({ color: 0xf28b66 });
  const berryMat = new THREE.MeshLambertMaterial({ color: 0xe34b5c });
  const readySparkleMat = makeDynamicMat({
    color: 0xfff6c7,
    emissive: 0xffd25a,
    emissiveIntensity: 0.65,
  });

  const potSlots: PotSlotVisual[] = [];
  const potWorldZ = [1.08, 1.76, 2.44, 3.12];

  for (let i = 0; i < 4; i++) {
    const potGroup = new THREE.Group();
    potGroup.position.set(7.3 + 0.88, DECK_Y + 0.94, potWorldZ[i]);
    potGroup.userData.noMerge = true;

    // Terracotta pot + rolled rim + dynamic moisture-reactive soil disc
    const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.25, 10), terracottaMat);
    potBody.position.y = 0.125;
    potBody.castShadow = false;
    potBody.receiveShadow = true;
    const potRim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.215, 0.06, 10), terracottaMat);
    potRim.position.y = 0.24;
    potRim.castShadow = false;
    potRim.receiveShadow = true;
    const soilMat = makeDynamicMat({ color: 0x6e4c36 });
    const soilDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.03, 10), soilMat);
    soilDisc.position.y = 0.255;
    soilDisc.castShadow = false;
    potGroup.add(potBody, potRim, soilDisc);

    const foliagePivot = new THREE.Group();
    foliagePivot.position.y = 0.26;
    potGroup.add(foliagePivot);

    // Build species sub-groups upfront so syncVisualState only flips .visible (ZERO runtime allocations!)
    const makeSpecies = (): {
      speciesGroups: Record<RooftopHerbSpecies, THREE.Group>;
      bloomGroups: Record<RooftopHerbSpecies, THREE.Group>;
    } => {
      // A. Rosemary: upright aromatic herb sprigs + lavender buds
      const rosemaryG = new THREE.Group();
      const rosemaryBloom = new THREE.Group();
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const r = s === 0 ? 0 : 0.075;
        const sprig = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34 + (s % 2) * 0.07, 6), leafDarkMat);
        sprig.position.set(Math.cos(ang) * r, 0.17, Math.sin(ang) * r);
        sprig.rotation.set(Math.sin(ang) * 0.18, 0, -Math.cos(ang) * 0.18);
        sprig.castShadow = false;
        rosemaryG.add(sprig);

        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 5), rosemaryFlowerMat);
        bud.position.set(Math.cos(ang) * (r + 0.025), 0.34 + (s % 2) * 0.05, Math.sin(ang) * (r + 0.025));
        bud.castShadow = false;
        rosemaryBloom.add(bud);
      }
      rosemaryG.add(rosemaryBloom);

      // B. Mint: plump bright-emerald scalloped leaf clusters + delicate white tips
      const mintG = new THREE.Group();
      const mintBloom = new THREE.Group();
      for (let m = 0; m < 6; m++) {
        const ang = (m / 6) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.095, 7, 6), leafBrightMat);
        leaf.scale.set(1.1, 0.62, 0.9);
        leaf.position.set(Math.cos(ang) * 0.085, 0.1 + (m % 2) * 0.07, Math.sin(ang) * 0.085);
        leaf.castShadow = false;
        mintG.add(leaf);
      }
      const mintCrown = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), leafBrightMat);
      mintCrown.position.y = 0.22;
      mintCrown.castShadow = false;
      mintG.add(mintCrown);
      for (let b = 0; b < 4; b++) {
        const ang = (b / 4) * Math.PI * 2 + 0.4;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 5), whiteBlossomMat);
        tip.position.set(Math.cos(ang) * 0.09, 0.27 + (b % 2) * 0.05, Math.sin(ang) * 0.09);
        tip.castShadow = false;
        mintBloom.add(tip);
      }
      mintG.add(mintBloom);

      // C. Aloe: sculptural jade succulent rosette + coral flower spike
      const aloeG = new THREE.Group();
      const aloeBloom = new THREE.Group();
      for (let a = 0; a < 7; a++) {
        const ang = (a / 7) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.3, 5), aloeMat);
        blade.scale.set(1.0, 1.0, 0.45);
        blade.position.set(Math.cos(ang) * 0.085, 0.13, Math.sin(ang) * 0.085);
        blade.rotation.set(Math.sin(ang) * 0.48, -ang, -Math.cos(ang) * 0.48);
        blade.castShadow = false;
        aloeG.add(blade);
      }
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.36, 5), aloeMat);
      stalk.position.y = 0.2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.14, 6), aloeBloomMat);
      spike.position.y = 0.41;
      stalk.castShadow = false;
      spike.castShadow = false;
      aloeBloom.add(stalk, spike);
      aloeG.add(aloeBloom);

      // D. Alpine Berry: lush dark-green berry bush + ruby alpine berries & tiny white blossoms
      const berryG = new THREE.Group();
      const berryBloom = new THREE.Group();
      const bushA = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), leafDarkMat);
      bushA.position.set(-0.04, 0.14, -0.02);
      const bushB = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), leafBrightMat);
      bushB.position.set(0.06, 0.17, 0.04);
      const bushC = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), leafDarkMat);
      bushC.position.set(0.0, 0.24, -0.03);
      bushA.castShadow = false;
      bushB.castShadow = false;
      bushC.castShadow = false;
      berryG.add(bushA, bushB, bushC);
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2;
        const bMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.038, 6, 5),
          k % 4 === 0 ? whiteBlossomMat : berryMat
        );
        bMesh.position.set(Math.cos(ang) * 0.13, 0.17 + (k % 2) * 0.09, Math.sin(ang) * 0.13);
        bMesh.castShadow = false;
        berryBloom.add(bMesh);
      }
      berryG.add(berryBloom);

      return {
        speciesGroups: {
          rosemary: rosemaryG,
          mint: mintG,
          aloe: aloeG,
          alpine_berry: berryG,
        },
        bloomGroups: {
          rosemary: rosemaryBloom,
          mint: mintBloom,
          aloe: aloeBloom,
          alpine_berry: berryBloom,
        },
      };
    };

    const { speciesGroups, bloomGroups } = makeSpecies();
    foliagePivot.add(
      speciesGroups.rosemary,
      speciesGroups.mint,
      speciesGroups.aloe,
      speciesGroups.alpine_berry
    );

    // Subtle harvest-ready golden sparkle diamond hovering gently above ready plants
    const readySparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), readySparkleMat);
    readySparkle.position.set(0, 0.74, 0);
    readySparkle.castShadow = false;
    readySparkle.visible = false;
    potGroup.add(readySparkle);

    dynamicGroup.add(potGroup);
    potSlots.push({
      potGroup,
      soilMat,
      foliagePivot,
      speciesGroups,
      bloomGroups,
      readySparkle,
      isReady: false,
      phaseOffset: i * 1.45,
    });
  }

  // ==================== 6. WEST-EDGE TACTICAL SNIPER PERCH (-8.75, 4.08, 1.35) & AMMO CRATE (-8.65, 4.08, 2.75) ====================
  const perchStaticGroup = new THREE.Group();
  perchStaticGroup.name = 'rooftop_sniper_perch_static';
  perchStaticGroup.position.set(-8.95, DECK_Y, 1.35);

  // Slatted honey-wood duckboard mat (clears blizzard roof snow cleanly!)
  addStaticMesh(perchStaticGroup, optimizeRoundedBox(1.42, 0.1, 1.56, 1, 0.02), cedarWoodMat, 0.05, 0.05, 0);
  for (let dz = -0.62; dz <= 0.62; dz += 0.25) {
    addStaticMesh(perchStaticGroup, optimizeRoundedBox(1.36, 0.045, 0.16, 1, 0.01), honeyWoodMat, 0.05, 0.115, dz);
  }

  // Curved two-tier matte-clay sandbag parapet nest facing west (-X)
  const sandbagGeo = optimizeRoundedBox(0.32, 0.18, 0.44, 1, 0.07);
  const bagArc: Array<[number, number, number, number]> = [
    [-0.64, 0.21, -0.52, 0.24],
    [-0.72, 0.21, -0.06, 0.04],
    [-0.69, 0.21, 0.4, -0.18],
    [-0.5, 0.21, 0.74, -0.65],
    [-0.64, 0.37, -0.34, 0.15],
    [-0.71, 0.37, 0.14, -0.08],
    [-0.6, 0.37, 0.56, -0.45],
    [-0.68, 0.53, -0.12, 0.05],
    [-0.66, 0.53, 0.34, -0.16],
  ];
  bagArc.forEach(([bx, by, bz, rotY], idx) => {
    addStaticMesh(perchStaticGroup, sandbagGeo, idx % 2 === 0 ? sandbagMatA : sandbagMatB, bx, by, bz, 0, rotY, 0);
  });

  // Compact matte-clay spotting scope on mini tripod beside the sandbags
  addStaticMesh(perchStaticGroup, new THREE.CylinderGeometry(0.024, 0.032, 0.46, 6), slateDarkMat, -0.46, 0.48, 0.58);
  addStaticMesh(perchStaticGroup, new THREE.CylinderGeometry(0.055, 0.042, 0.36, 8), oliveCrateMat, -0.48, 0.74, 0.58, 0, 0, Math.PI / 2 + 0.18);
  addStaticMesh(perchStaticGroup, new THREE.CylinderGeometry(0.048, 0.048, 0.03, 8), mintGlassMat, -0.66, 0.71, 0.58, 0, 0, Math.PI / 2 + 0.18);

  // Heavy steel tripod pedestal mounting the live pivoting sniper rifle at local (-0.43, 0.62..1.02, 0)
  for (const [tx, tz, rx, rz] of [
    [-0.32, -0.22, -0.32, -0.2],
    [-0.32, 0.22, 0.32, -0.2],
    [-0.56, 0, 0, 0.28],
  ]) {
    addStaticMesh(perchStaticGroup, new THREE.CylinderGeometry(0.024, 0.03, 0.68, 6), slateDarkMat, tx, 0.44, tz, rx, 0, rz);
  }
  addStaticMesh(perchStaticGroup, new THREE.CylinderGeometry(0.07, 0.085, 0.24, 8), slateSteelMat, -0.43, 0.84, 0);
  staticGroup.add(perchStaticGroup);

  // Live Pivoting Matte-Clay Sniper Rifle (points along local -X at yaw=0, pitch=0!)
  const rifleYawPivot = new THREE.Group();
  rifleYawPivot.name = 'rooftop_sniper_rifle_yaw';
  rifleYawPivot.position.set(-9.38, DECK_Y + 1.0, 1.35);
  rifleYawPivot.userData.noMerge = true;

  const riflePitchPivot = new THREE.Group();
  riflePitchPivot.name = 'rooftop_sniper_rifle_pitch';
  rifleYawPivot.add(riflePitchPivot);

  const rifleStockMat = makeDynamicMat({ color: 0x99623b });
  const rifleBodyMat = makeDynamicMat({ color: 0x455260 });
  const rifleAccentMat = makeDynamicMat({
    color: 0xe3b859,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });

  // Base chassis & stock (shared geometry, recolored smoothly by rifle tier)
  const stockMesh = new THREE.Mesh(optimizeRoundedBox(0.56, 0.13, 0.09, 1, 0.025), rifleStockMat);
  stockMesh.position.set(0.32, -0.02, 0);
  const receiverMesh = new THREE.Mesh(optimizeRoundedBox(0.52, 0.125, 0.11, 1, 0.02), rifleBodyMat);
  receiverMesh.position.set(-0.08, 0.02, 0);
  const magazineMesh = new THREE.Mesh(optimizeRoundedBox(0.14, 0.17, 0.075, 1, 0.015), slateDarkMat);
  magazineMesh.position.set(-0.06, -0.1, 0);
  magazineMesh.rotation.z = -0.16;
  const barrelMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.88, 8), rifleBodyMat);
  barrelMesh.rotation.z = Math.PI / 2;
  barrelMesh.position.set(-0.66, 0.04, 0);
  const muzzleBrakeMesh = new THREE.Mesh(optimizeRoundedBox(0.12, 0.075, 0.075, 1, 0.012), rifleAccentMat);
  muzzleBrakeMesh.position.set(-1.08, 0.04, 0);
  // Optic scope assembly
  const scopeMount = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), slateDarkMat);
  scopeMount.position.set(-0.06, 0.11, 0);
  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.44, 8), slateDarkMat);
  scopeTube.rotation.z = Math.PI / 2;
  scopeTube.position.set(-0.08, 0.16, 0);
  const scopeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.08, 8), rifleAccentMat);
  scopeRing.rotation.z = Math.PI / 2;
  scopeRing.position.set(-0.29, 0.16, 0);

  // Tier 2 precision extras: cheek riser & heavy bipod sleeve
  const boltPrecisionExtras = new THREE.Group();
  const cheekRiser = new THREE.Mesh(optimizeRoundedBox(0.24, 0.06, 0.095, 1, 0.015), coralClayMat);
  cheekRiser.position.set(0.32, 0.06, 0);
  const heavyFlute = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.048, 0.42, 8), slateSteelMat);
  heavyFlute.rotation.z = Math.PI / 2;
  heavyFlute.position.set(-0.48, 0.04, 0);
  boltPrecisionExtras.add(cheekRiser, heavyFlute);
  boltPrecisionExtras.visible = false;

  // Tier 3 railgun extras: sleek matte-pearl twin rails + gentle pastel-mint emissive strips!
  const railSniperExtras = new THREE.Group();
  const railMintGlowMat = makeDynamicMat({
    color: 0xdffcf2,
    emissive: 0x62e0b4,
    emissiveIntensity: 0.55,
  });
  const topRailShroud = new THREE.Mesh(optimizeRoundedBox(0.84, 0.05, 0.125, 1, 0.015), aquaTankMat);
  topRailShroud.position.set(-0.62, 0.095, 0);
  const botRailShroud = new THREE.Mesh(optimizeRoundedBox(0.84, 0.05, 0.125, 1, 0.015), aquaTankMat);
  botRailShroud.position.set(-0.62, -0.015, 0);
  for (const sz of [-0.066, 0.066]) {
    const railStrip = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.026, 0.016), railMintGlowMat);
    railStrip.position.set(-0.64, 0.04, sz);
    railSniperExtras.add(railStrip);
  }
  const holoSight = new THREE.Mesh(optimizeRoundedBox(0.24, 0.12, 0.11, 1, 0.02), aquaTankMat);
  holoSight.position.set(-0.1, 0.17, 0);
  railSniperExtras.add(topRailShroud, botRailShroud, holoSight);
  railSniperExtras.visible = false;

  riflePitchPivot.add(
    stockMesh,
    receiverMesh,
    magazineMesh,
    barrelMesh,
    muzzleBrakeMesh,
    scopeMount,
    scopeTube,
    scopeRing,
    boltPrecisionExtras,
    railSniperExtras
  );
  riflePitchPivot.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = true;
    }
  });

  // Exact rifle barrel tip anchor for Wave 2 3D muzzle flash & tracer beam!
  const muzzleWorldAnchor = new THREE.Object3D();
  muzzleWorldAnchor.name = 'rooftop_sniper_muzzle_anchor';
  muzzleWorldAnchor.position.set(-1.14, 0.04, 0);
  riflePitchPivot.add(muzzleWorldAnchor);
  dynamicGroup.add(rifleYawPivot);

  // Rooftop Ammo Supply Crate at (-8.65, 4.08, 2.75)
  const ammoStaticGroup = new THREE.Group();
  ammoStaticGroup.name = 'rooftop_ammo_crate_static';
  ammoStaticGroup.position.set(-8.65, DECK_Y, 2.75);

  // Honey-wood skids + matte olive crate body + butter-yellow clasps & stencil faceplate
  addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.84, 0.08, 0.12), honeyWoodMat, 0, 0.04, -0.2);
  addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.84, 0.08, 0.12), honeyWoodMat, 0, 0.04, 0.2);
  addStaticMesh(ammoStaticGroup, optimizeRoundedBox(0.84, 0.44, 0.58, 1, 0.03), oliveCrateMat, 0, 0.28, 0);
  addStaticMesh(ammoStaticGroup, optimizeRoundedBox(0.88, 0.11, 0.62, 1, 0.025), oliveDarkMat, 0, 0.53, 0);
  // Stencil panels on South and East faces
  addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.68, 0.26, 0.02), ammoStencilMat, 0, 0.29, 0.295);
  addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.46, 0.26, 0.02), ammoStencilMat, 0.425, 0.29, 0, 0, Math.PI / 2, 0);
  // Butter-yellow brass latches & side carry handles
  for (const lx of [-0.24, 0.24]) {
    addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.08, 0.14, 0.05), butterYellowMat, lx, 0.46, 0.31);
  }
  for (const sx of [-0.43, 0.43]) {
    addStaticMesh(ammoStaticGroup, new THREE.BoxGeometry(0.05, 0.06, 0.24), butterYellowMat, sx, 0.36, 0);
  }
  staticGroup.add(ammoStaticGroup);

  // Dynamic Ammo Crate Bonus Cartridge Boxes + Pulsing Unclaimed Indicator
  const ammoUnclaimedGroup = new THREE.Group();
  ammoUnclaimedGroup.name = 'rooftop_ammo_unclaimed_indicator';
  ammoUnclaimedGroup.position.set(-8.65, DECK_Y + 0.58, 2.75);
  ammoUnclaimedGroup.userData.noMerge = true;

  const bonusPackA = new THREE.Mesh(optimizeRoundedBox(0.26, 0.14, 0.18, 1, 0.02), butterYellowMat);
  bonusPackA.position.set(-0.14, 0.07, 0.04);
  bonusPackA.rotation.y = 0.18;
  const bonusPackB = new THREE.Mesh(optimizeRoundedBox(0.24, 0.12, 0.16, 1, 0.02), coralClayMat);
  bonusPackB.position.set(0.16, 0.06, -0.05);
  bonusPackB.rotation.y = -0.22;
  const ammoBeaconMat = makeDynamicMat({
    color: 0xfff2b8,
    emissive: 0xffc647,
    emissiveIntensity: 0.72,
  });
  const ammoBeaconDiamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), ammoBeaconMat);
  ammoBeaconDiamond.position.set(0, 0.44, 0);
  ammoBeaconDiamond.castShadow = false;
  bonusPackA.castShadow = false;
  bonusPackB.castShadow = false;
  ammoUnclaimedGroup.add(bonusPackA, bonusPackB, ammoBeaconDiamond);
  dynamicGroup.add(ammoUnclaimedGroup);

  // ==================== STATIC BATCH MERGING ====================
  mergeStaticSubtree(staticGroup, { convertToLambert: true });

  // ==================== 7 DEDICATED NON-OVERLAPPING HITBOXES ====================
  const hitboxMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });

  const makeHitbox = (
    name: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number
  ): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitboxMat);
    m.name = name;
    m.position.set(x, y, z);
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.noMerge = true;
    root.add(m);
    return m;
  };

  const ladderHitbox = makeHitbox('rooftop_ladder_hitbox', 1.05, 4.75, 1.25, -10.45, 2.35, 0.55);
  const hatchHitbox = makeHitbox('rooftop_hatch_hitbox', 1.65, 1.25, 1.65, 3.15, DECK_Y + 0.6, 4.05);
  const solarHitbox = makeHitbox('rooftop_solar_hitbox', 5.85, 1.35, 4.95, -1.65, DECK_Y + 0.64, -0.65);
  const rainHitbox = makeHitbox('rooftop_rain_hitbox', 2.15, 2.65, 2.15, -7.7, DECK_Y + 1.32, -2.65);
  const conservatoryHitbox = makeHitbox('rooftop_conservatory_hitbox', 4.1, 2.3, 3.6, 7.15, DECK_Y + 1.15, 2.1);
  const sniperPerchHitbox = makeHitbox('rooftop_sniper_hitbox', 2.0, 1.65, 1.72, -8.9, DECK_Y + 0.82, 1.32);
  const ammoCrateHitbox = makeHitbox('rooftop_ammo_hitbox', 1.15, 0.95, 0.96, -8.65, DECK_Y + 0.47, 2.75);

  // ==================== ANIMATION & STATE SYNC (ZERO PER-FRAME ALLOCATIONS) ====================
  const REST_YAW = 0.04;
  const REST_PITCH = 0.24;
  let targetYaw = REST_YAW;
  let targetPitch = REST_PITCH;
  let currentYaw = REST_YAW;
  let currentPitch = REST_PITCH;
  let isAimingTarget = false;

  let targetRainCoverRotX = -Math.PI * 0.54; // open by default
  let currentRainCoverRotX = -Math.PI * 0.54;
  let targetWaterFill = 0.25;
  let currentWaterFill = 0.25;

  let currentHasPower = true;
  let currentAmmoUnclaimed = true;
  let currentSolarWarning = false;
  let hatchBeaconBaseIntensity = 0.52;

  // Scratch vectors reused across setSniperAimPoint calls
  const _pivotWorld = new THREE.Vector3();
  const _aimTargetWorld = new THREE.Vector3();

  const applyRifleRotation = () => {
    rifleYawPivot.rotation.y = currentYaw;
    riflePitchPivot.rotation.z = currentPitch;
  };
  applyRifleRotation();

  const syncVisualState = (state: RooftopVisualState): void => {
    currentHasPower = state.hasPower;
    currentAmmoUnclaimed = !state.ammoCrateClaimedToday;
    const isBlizzard = state.weatherMode === 'blizzard';
    const isAcidRain = state.weatherMode === 'acid_rain';
    const isBlackout = state.weatherMode === 'blackout';

    // 1. Solar snow blanket, panel sheen & inverter status LED
    solarSnowOverlay.visible = state.solarSnowBlocked;
    if (state.solarSnowBlocked) {
      solarCellMat.color.setHex(0x9fb5cc);
      solarCellMat.emissiveIntensity = 0.04;
    } else if (state.solarCleanedToday) {
      solarCellMat.color.setHex(0xffffff);
      solarCellMat.emissiveIntensity = state.hasPower ? 0.22 : 0.08;
    } else {
      solarCellMat.color.setHex(0xcfdbe6);
      solarCellMat.emissiveIntensity = state.hasPower ? 0.11 : 0.05;
    }

    currentSolarWarning = state.solarSnowBlocked || !state.solarCleanedToday;
    if (!state.hasPower) {
      solarLedMat.color.setHex(0x556270);
      solarLedMat.emissive.setHex(0x1f2833);
      solarLedMat.emissiveIntensity = 0.08;
    } else if (state.solarSnowBlocked) {
      solarLedMat.color.setHex(0xffd5c7);
      solarLedMat.emissive.setHex(0xf26d52);
      solarLedMat.emissiveIntensity = 0.72;
    } else if (!state.solarCleanedToday) {
      solarLedMat.color.setHex(0xfff0c4);
      solarLedMat.emissive.setHex(0xf2b544);
      solarLedMat.emissiveIntensity = 0.6;
    } else {
      solarLedMat.color.setHex(0xdffbf0);
      solarLedMat.emissive.setHex(0x5be3a6);
      solarLedMat.emissiveIntensity = 0.68;
    }

    // 2. Rainwater cistern cover lid target, snow cap & water level bar (0..3 jugs maps 16%..100%)
    targetRainCoverRotX = state.rainCoverClosed ? 0 : -Math.PI * 0.54;
    rainSnowCap.visible = isBlizzard && state.rainCoverClosed;
    targetWaterFill = THREE.MathUtils.clamp(0.16 + (state.rainBufferJugs / 3) * 0.84, 0.16, 1.0);
    if (isAcidRain && !state.rainCoverClosed) {
      rainLevelMat.color.setHex(0xb8d96c);
      rainLevelMat.emissive.setHex(0x88b33b);
    } else {
      rainLevelMat.color.setHex(0x62dff2);
      rainLevelMat.emissive.setHex(0x3ecbe0);
    }

    // 3. Conservatory snow, warm lantern glow & 4 dynamic terracotta plant pots
    consSnowGroup.visible = isBlizzard;
    const lanternScale = !state.hasPower ? 0.12 : isBlackout ? 0.82 : isBlizzard ? 0.62 : 0.36;
    consLanternMat.emissiveIntensity = lanternScale;
    hatchWellGlowMat.emissiveIntensity = !state.hasPower ? 0.1 : isBlackout ? 0.85 : 0.45;
    hatchBeaconBaseIntensity = !state.hasPower ? 0.08 : isBlackout ? 0.92 : 0.52;
    hatchBeaconMat.emissiveIntensity = hatchBeaconBaseIntensity;

    const allSpecies: RooftopHerbSpecies[] = ['rosemary', 'mint', 'aloe', 'alpine_berry'];
    for (let i = 0; i < potSlots.length; i++) {
      const slotVis = potSlots[i];
      const slotData = state.conservatorySlots[i];
      if (!slotData) {
        slotVis.foliagePivot.visible = false;
        slotVis.readySparkle.visible = false;
        slotVis.isReady = false;
        continue;
      }

      slotVis.foliagePivot.visible = true;
      slotVis.soilMat.color.setHex(slotData.wateredToday ? 0x452d1e : 0x7a573e);
      slotVis.isReady = slotData.stage === 'ready';

      const baseScale = slotVis.isReady ? 1.06 : 0.58;
      slotVis.foliagePivot.scale.setScalar(baseScale);
      slotVis.readySparkle.visible = slotVis.isReady;

      for (const sp of allSpecies) {
        const active = sp === slotData.species;
        slotVis.speciesGroups[sp].visible = active;
        slotVis.bloomGroups[sp].visible = active && slotVis.isReady;
      }
    }

    // 4. Sniper rifle visual tier styling + exact barrel tip anchor offset
    if (state.sniperRifleId === 'air_hunter') {
      rifleStockMat.color.setHex(0x9e663d);
      rifleBodyMat.color.setHex(0x4a5663);
      rifleAccentMat.color.setHex(0xe3b859);
      rifleAccentMat.emissive.setHex(0x000000);
      rifleAccentMat.emissiveIntensity = 0;
      boltPrecisionExtras.visible = false;
      railSniperExtras.visible = false;
      muzzleWorldAnchor.position.set(-1.12, 0.04, 0);
    } else if (state.sniperRifleId === 'bolt_precision') {
      rifleStockMat.color.setHex(0x3a444f);
      rifleBodyMat.color.setHex(0x2f3944);
      rifleAccentMat.color.setHex(0xe67c6a);
      rifleAccentMat.emissive.setHex(0x000000);
      rifleAccentMat.emissiveIntensity = 0;
      boltPrecisionExtras.visible = true;
      railSniperExtras.visible = false;
      muzzleWorldAnchor.position.set(-1.14, 0.04, 0);
    } else {
      rifleStockMat.color.setHex(0xd4e2ea);
      rifleBodyMat.color.setHex(0x3b4d5e);
      rifleAccentMat.color.setHex(0x88e6c6);
      rifleAccentMat.emissive.setHex(0x4fd4a8);
      rifleAccentMat.emissiveIntensity = state.hasPower ? 0.48 : 0.15;
      boltPrecisionExtras.visible = false;
      railSniperExtras.visible = true;
      muzzleWorldAnchor.position.set(-1.18, 0.04, 0);
    }

    // 5. Daily free Rooftop Ammo Crate indicator
    ammoUnclaimedGroup.visible = !state.ammoCrateClaimedToday;
  };

  const setSniperAimPoint = (worldTarget: THREE.Vector3 | null): void => {
    if (!worldTarget) {
      isAimingTarget = false;
      targetYaw = REST_YAW;
      targetPitch = REST_PITCH;
      return;
    }

    const wasAiming = isAimingTarget;
    isAimingTarget = true;
    _aimTargetWorld.copy(worldTarget);
    rifleYawPivot.getWorldPosition(_pivotWorld);

    const dx = _aimTargetWorld.x - _pivotWorld.x;
    const dy = _aimTargetWorld.y - _pivotWorld.y;
    const dz = _aimTargetWorld.z - _pivotWorld.z;
    const horiz = Math.max(0.25, Math.hypot(dx, dz));

    // Local -X is straight West: yaw rotates -X toward +Z (South), pitch rotates -X downward (-Y)
    targetYaw = THREE.MathUtils.clamp(Math.atan2(dz, Math.max(0.25, -dx)), -1.18, 1.18);
    targetPitch = THREE.MathUtils.clamp(-Math.atan2(dy, horiz), -0.52, 0.78);

    // Snap cleanly on initial aim lock so muzzleWorldAnchor aligns on the very first frame
    if (!wasAiming) {
      currentYaw = targetYaw;
      currentPitch = targetPitch;
      applyRifleRotation();
      rifleYawPivot.updateMatrixWorld(true);
    }
  };

  const update = (dt: number, t: number): void => {
    if (!root.visible) return;

    const clampedDt = Math.min(dt, 0.05);
    const smoothFast = 1 - Math.exp(-18 * clampedDt);
    const smoothMed = 1 - Math.exp(-7.5 * clampedDt);

    // 1. Smoothly pivot sniper rifle toward aim point (or resting West-Gate watch pose)
    currentYaw += (targetYaw - currentYaw) * smoothFast;
    currentPitch += (targetPitch - currentPitch) * smoothFast;
    applyRifleRotation();

    // 2. Smoothly animate hinged Acid-Rain Cover Lid + spinning handwheel valve
    const prevCover = currentRainCoverRotX;
    currentRainCoverRotX += (targetRainCoverRotX - currentRainCoverRotX) * smoothMed;
    rainCoverPivot.rotation.x = currentRainCoverRotX;
    if (Math.abs(currentRainCoverRotX - prevCover) > 0.0002) {
      rainValveWheel.rotation.z = currentRainCoverRotX * 3.4;
    }

    // 3. Smoothly animate cyan cistern water level gauge column
    currentWaterFill += (targetWaterFill - currentWaterFill) * smoothMed;
    rainLevelMesh.scale.y = currentWaterFill;
    rainLevelMesh.position.y = DECK_Y + 1.02 + 0.44 * currentWaterFill;

    // 4. Gentle herb sway & harvest-ready sparkle bob in Conservatory
    for (let i = 0; i < potSlots.length; i++) {
      const slot = potSlots[i];
      if (!slot.foliagePivot.visible) continue;
      slot.foliagePivot.rotation.z = Math.sin(t * 1.7 + slot.phaseOffset) * (slot.isReady ? 0.055 : 0.025);
      if (slot.isReady) {
        slot.readySparkle.position.y = 0.72 + Math.sin(t * 3.2 + slot.phaseOffset) * 0.045;
        slot.readySparkle.rotation.y = t * 1.8 + slot.phaseOffset;
      }
    }

    // 5. Pulsing daily unclaimed Ammo Crate indicator
    if (currentAmmoUnclaimed) {
      ammoBeaconDiamond.position.y = 0.44 + Math.sin(t * 3.4) * 0.055;
      ammoBeaconDiamond.rotation.y = t * 2.1;
      ammoBeaconMat.emissiveIntensity = 0.56 + Math.sin(t * 4.2) * 0.2;
    }

    // 6. Subtle solar inverter LED & hatch beacon breathing when powered
    if (currentHasPower) {
      if (currentSolarWarning) {
        solarLedMat.emissiveIntensity = 0.48 + Math.sin(t * 4.8) * 0.24;
      }
      hatchBeaconMat.emissiveIntensity = hatchBeaconBaseIntensity + Math.sin(t * 2.3) * 0.1;
    }
  };

  // Initialize sensible default visuals so rooftop looks vibrant immediately on mount
  syncVisualState({
    solarCleanedToday: false,
    solarSnowBlocked: false,
    rainCoverClosed: false,
    rainBufferJugs: 2,
    conservatorySlots: [
      { species: 'rosemary', stage: 'ready', wateredToday: true },
      { species: 'mint', stage: 'growing', wateredToday: true },
      { species: 'aloe', stage: 'growing', wateredToday: false },
      { species: 'alpine_berry', stage: 'ready', wateredToday: true },
    ],
    sniperRifleId: 'air_hunter',
    ammoCrateClaimedToday: false,
    weatherMode: 'clear_pre',
    hasPower: true,
  });

  return {
    root,
    ladderHitbox,
    hatchHitbox,
    solarHitbox,
    rainHitbox,
    conservatoryHitbox,
    sniperPerchHitbox,
    ammoCrateHitbox,
    muzzleWorldAnchor,
    syncVisualState,
    setSniperAimPoint,
    update,
    dispose: () => {
      disposeSceneChildren(root);
      potSlots.length = 0;
    },
  };
}
