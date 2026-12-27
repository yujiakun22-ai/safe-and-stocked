import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { CABLEWAY_HILLTOP_POS, type CablewayStatus } from '../data/locations';
import {
  FARM_PLOT_DEFS,
  GARDEN_SLOT_DEFS,
  type FarmCropId,
  type FarmPlotState,
  type GardenSlotState,
  type GardenSpeciesId,
  type SpringWaterStatus,
} from '../data/yard';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeObject3D, disposeSceneChildren, markShared } from './dispose';
import { getConcreteWallTexture, getHazardStripeTexture, getWoodFloorTexture } from './materials';

export type FishingVisualPhase = 'idle' | 'waiting' | 'bite';

export interface SafeHouseYardsController {
  root: THREE.Group;
  snowGroup: THREE.Group;
  farmHitbox: THREE.Mesh;
  farmToolsHitbox: THREE.Mesh;
  farmPlotHitboxes: Map<string, THREE.Mesh>;
  gardenSlotHitboxes: Map<string, THREE.Mesh>;
  pondHitbox: THREE.Mesh;
  gardenHitbox: THREE.Mesh;
  springSluiceHitbox: THREE.Mesh;
  pondDriftHitbox: THREE.Mesh;
  cablewayLandingHitbox: THREE.Mesh;
  syncFarmPlots: (plots: FarmPlotState[], canopyClosed: boolean) => void;
  triggerPlotBounce: (plotId?: string) => void;
  setFishingVisual: (phase: FishingVisualPhase) => void;
  syncGardenSlots: (slots: GardenSlotState[], weatherMode: WeatherVisualMode) => void;
  triggerGardenBounce: (slotId?: string) => void;
  syncSpringSystem: (status: SpringWaterStatus) => void;
  syncCablewayCrates: (status: CablewayStatus) => void;
  setWeatherAndPower: (mode: WeatherVisualMode, hasPower: boolean) => void;
  update: (dt: number, t: number) => void;
  dispose: () => void;
}

const yardTexCache = new Map<string, THREE.CanvasTexture>();

function makeYardTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const cached = yardTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  markShared(tex);
  yardTexCache.set(key, tex);
  return tex;
}

function getLushLawnTexture(): THREE.CanvasTexture {
  return makeYardTex(
    'yard_alpine_lawn',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#6ab356';
      ctx.fillRect(0, 0, w, h);

      // Soft sunlit Nintendo meadow clover patches
      for (let i = 0; i < 180; i++) {
        const x = (i * 71 + 13) % w;
        const y = (i * 103 + 29) % h;
        const r = 6 + (i % 15);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 204, 110, 0.38)' : 'rgba(90, 158, 72, 0.26)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bright grass blade flecks & tiny cream clover dots
      for (let i = 0; i < 240; i++) {
        const x = (i * 43 + 7) % w;
        const y = (i * 61 + 19) % h;
        if (i % 19 === 0) {
          ctx.fillStyle = 'rgba(255, 250, 224, 0.62)';
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(146, 218, 122, 0.36)';
          ctx.fillRect(x, y, 2.5, 5);
        }
      }
    },
    3,
    4
  );
}

function getWarmCobblePathTexture(): THREE.CanvasTexture {
  return makeYardTex(
    'yard_warm_cobble',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8f8476';
      ctx.fillRect(0, 0, w, h);

      const rows = 6;
      const cols = 4;
      const rw = w / cols;
      const rh = h / rows;

      const stoneTones = ['#dcd2c2', '#cfc4b2', '#e5dcd0', '#c4b8a6', '#d6cbb9'];
      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : rw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * rw + offset;
          const y = r * rh;
          ctx.fillStyle = stoneTones[Math.abs(r * 7 + c * 11) % stoneTones.length];
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, rw - 6, rh - 6, 8);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 250, 240, 0.32)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    3,
    1
  );
}

function getTilledSoilTexture(): THREE.CanvasTexture {
  return makeYardTex(
    'yard_tilled_soil',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#7c563a';
      ctx.fillRect(0, 0, w, h);

      // Clean parallel warm terracotta-cocoa tilled ridges
      for (let y = 0; y < h; y += 28) {
        const grad = ctx.createLinearGradient(0, y, 0, y + 28);
        grad.addColorStop(0, '#69462d');
        grad.addColorStop(0.45, '#946949');
        grad.addColorStop(0.75, '#7c563a');
        grad.addColorStop(1, '#69462d');
        ctx.fillStyle = grad;
        ctx.fillRect(0, y, w, 28);
      }

      // Subtle warm clay & compost speckles
      for (let i = 0; i < 240; i++) {
        const x = (i * 59 + 11) % w;
        const y = (i * 83 + 17) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(182, 138, 102, 0.28)' : 'rgba(68, 42, 24, 0.24)';
        ctx.fillRect(x, y, 3, 3);
      }
    },
    1,
    1
  );
}

function getSpringWaterTexture(): THREE.CanvasTexture {
  return makeYardTex('yard_spring_water', 256, 256, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.52);
    grad.addColorStop(0, '#8ce6eb');
    grad.addColorStop(0.45, '#56cadb');
    grad.addColorStop(0.82, '#38a6bd');
    grad.addColorStop(1, '#2a89a3');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Gentle concentric water ripple arcs
    ctx.strokeStyle = 'rgba(232, 255, 255, 0.42)';
    ctx.lineWidth = 3;
    for (const r of [34, 62, 90]) {
      ctx.beginPath();
      ctx.arc(cx + 12, cy - 10, r, 0.2, Math.PI * 1.45);
      ctx.stroke();
    }

    // Subtle sunlit caustic sparkles
    ctx.fillStyle = 'rgba(240, 255, 255, 0.5)';
    for (let i = 0; i < 26; i++) {
      const rx = 28 + ((i * 67) % (w - 56));
      const ry = 28 + ((i * 97) % (h - 56));
      ctx.beginPath();
      ctx.ellipse(rx, ry, 7 + (i % 5), 2.5, (i % 4) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function getGravelPadTexture(): THREE.CanvasTexture {
  return makeYardTex(
    'yard_zen_gravel',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#ece6da';
      ctx.fillRect(0, 0, w, h);

      // Crisp clean white-cream zen raked gravel grooves
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = 'rgba(255, 253, 248, 0.38)';
        ctx.fillRect(0, y, w, 4);
        ctx.fillStyle = '#d6cfc1';
        ctx.fillRect(0, y + 8, w, 3);
      }
      for (let i = 0; i < 260; i++) {
        const x = (i * 53) % w;
        const y = (i * 89) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(156,146,132,0.16)';
        ctx.fillRect(x, y, 2, 2);
      }
    },
    2,
    2
  );
}

export function createSafeHouseYards(): SafeHouseYardsController {
  const root = new THREE.Group();
  root.name = 'SafeHouseYards';

  const staticGroup = new THREE.Group();
  staticGroup.name = 'SafeHouseYardsStatic';
  root.add(staticGroup);

  const snowGroup = new THREE.Group();
  snowGroup.name = 'SafeHouseYardsSnow';
  root.add(snowGroup);

  const bedSnowGroup = new THREE.Group();
  bedSnowGroup.name = 'SafeHouseFarmBedSnow';
  root.add(bedSnowGroup);

  // Track shared dynamic geometries/materials/textures created per yard instance so per-plot rebuilds never
  // destroy shared resources while dispose() cleans everything up cleanly.
  const ownedSharedResources: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];
  const ownShared = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(res: T): T => {
    markShared(res);
    ownedSharedResources.push(res);
    return res;
  };

  // ==================== SHARED MATERIALS ====================
  const plinthBaseMat = new THREE.MeshLambertMaterial({ color: 0x58626e });
  const plinthLipMat = new THREE.MeshStandardMaterial({ color: 0x74808e, roughness: 0.62, metalness: 0.16 });
  const curbConcreteMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xf0e9dc,
  });
  const lawnMat = new THREE.MeshLambertMaterial({
    map: getLushLawnTexture(),
    color: 0xffffff,
  });
  const cobblePathMat = new THREE.MeshLambertMaterial({
    map: getWarmCobblePathTexture(),
    color: 0xffffff,
  });
  const flagstoneMat = new THREE.MeshLambertMaterial({ color: 0xd8cfc0 });
  const flagstoneAltMat = new THREE.MeshLambertMaterial({ color: 0xcbc1b1 });
  const gravelMat = new THREE.MeshLambertMaterial({
    map: getGravelPadTexture(),
    color: 0xffffff,
  });
  const timberMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xe3b17a,
  });
  const darkTimberMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xa87a50,
  });
  const soilMat = new THREE.MeshLambertMaterial({
    map: getTilledSoilTexture(),
    color: 0xffffff,
  });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x4c5866 });
  const graniteMat = new THREE.MeshLambertMaterial({ color: 0xc2bcb2 });
  const riverStoneMat = new THREE.MeshLambertMaterial({ color: 0xa5a29b });
  const mossRockMat = new THREE.MeshLambertMaterial({ color: 0x7c9c78 });
  const leafBrightMat = new THREE.MeshLambertMaterial({ color: 0x62c260 });
  const leafDeepMat = new THREE.MeshLambertMaterial({ color: 0x3f8f54 });
  const blossomPinkMat = new THREE.MeshLambertMaterial({ color: 0xf49bb9 });
  const marigoldMat = new THREE.MeshLambertMaterial({ color: 0xffc64d });
  const lavenderMat = new THREE.MeshLambertMaterial({ color: 0xb994ed });
  const creamFlowerMat = new THREE.MeshLambertMaterial({ color: 0xfff5dc });
  const clayPotMat = new THREE.MeshLambertMaterial({ color: 0xc9734d });
  const ceramicPotMat = new THREE.MeshLambertMaterial({ color: 0x528da3 });
  const bambooMat = new THREE.MeshLambertMaterial({ color: 0x88b85c });
  const snowMat = new THREE.MeshLambertMaterial({
    color: 0xf4f9fc,
    emissive: 0xd6ebf5,
    emissiveIntensity: 0.08,
  });

  // Dynamic glowing garden lamp material (ZERO PointLights!)
  const gardenLampMat = new THREE.MeshLambertMaterial({
    color: 0xfff5d6,
    emissive: 0xffc262,
    emissiveIntensity: 0.35,
  });
  gardenLampMat.userData.noDedupe = true;

  // Dynamic pond water & shimmer materials (marked noDedupe & noMerge!)
  // Clear translucent pastel aqua resin water (opacity 0.58) so the swimming koi school below glows clearly!
  const pondWaterMat = new THREE.MeshLambertMaterial({
    map: getSpringWaterTexture(),
    color: 0xaef4f7,
    emissive: 0x4cc4d4,
    emissiveIntensity: 0.12,
    transparent: true,
    opacity: 0.58,
  });
  pondWaterMat.userData.noDedupe = true;

  const waterShimmerMat = new THREE.MeshBasicMaterial({
    color: 0xc2fbff,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  waterShimmerMat.userData.noDedupe = true;

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    bevel = 0.025,
    rotY = 0
  ): THREE.Mesh => {
    const geo = bevel > 0 ? optimizeRoundedBox(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    staticGroup.add(mesh);
    return mesh;
  };

  const addSnow = (w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0) => {
    const m = new THREE.Mesh(optimizeRoundedBox(w, h, d, 1, Math.min(0.035, h * 0.45)), snowMat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = false;
    m.receiveShadow = true;
    snowGroup.add(m);
  };

  const addBollardLamp = (x: number, z: number, height = 0.54) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, height, 8), ironMat);
    post.position.set(x, height * 0.5, z);
    post.castShadow = false;
    post.receiveShadow = true;

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.14, 8), gardenLampMat);
    lantern.position.set(x, height + 0.06, z);
    lantern.castShadow = false;

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.08, 8), ironMat);
    cap.position.set(x, height + 0.16, z);
    cap.castShadow = false;

    staticGroup.add(post, lantern, cap);
  };

  const addStoneLantern = (x: number, z: number) => {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.14, 6), graniteMat);
    base.position.set(x, 0.07, z);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.42, 6), graniteMat);
    stem.position.set(x, 0.34, z);
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.08, 6), graniteMat);
    tray.position.set(x, 0.58, z);
    const firebox = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 6), gardenLampMat);
    firebox.position.set(x, 0.71, z);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 6), graniteMat);
    roof.position.set(x, 0.89, z);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), graniteMat);
    finial.position.set(x, 1.0, z);
    staticGroup.add(base, stem, tray, firebox, roof, finial);

    const snowCap = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.11, 6), snowMat);
    snowCap.position.set(x, 0.94, z);
    snowCap.castShadow = false;
    snowCap.receiveShadow = true;
    snowGroup.add(snowCap);
  };

  const addPedestalSection = (cx: number, cz: number, w: number, d: number) => {
    // Structural dark concrete pedestal base matching Safe House plinth (y = -0.74..-0.06)
    addBox(w, 0.68, d, cx, -0.4, cz, plinthBaseMat, 0.04);
    addBox(w + 0.06, 0.1, d + 0.06, cx, -0.7, cz, plinthLipMat, 0.02);
    // Lush mossy alpine grass lawn top slab (y = -0.06..0.0)
    addBox(w - 0.02, 0.06, d - 0.02, cx, -0.03, cz, lawnMat, 0.015);
  };

  // ==================== 1. RAISED ESTATE PEDESTALS (ZERO OVERLAP WITH HOUSE PLINTH!) ====================
  // Front Yard: x ∈ [-17.88, -10.28] (w = 7.60, cx = -14.08), z ∈ [-6.18, +6.48] (d = 12.66, cz = 0.15)
  addPedestalSection(-14.08, 0.15, 7.6, 12.66);
  // Back Yard: x ∈ [+10.28, +17.88] (w = 7.60, cx = +14.08), z ∈ [-6.18, +6.48] (d = 12.66, cz = 0.15)
  addPedestalSection(14.08, 0.15, 7.6, 12.66);
  // South Connecting Garden Path Strip: x ∈ [-10.28, +10.28] (w = 20.56, cx = 0), z ∈ [+5.56, +6.48] (d = 0.92, cz = +6.02)
  addPedestalSection(0, 6.02, 20.56, 0.92);
  // North Narrow Alpine Rim Strip: x ∈ [-10.28, +10.28] (w = 20.56, cx = 0), z ∈ [-6.18, -5.66] (d = 0.52, cz = -5.92)
  addPedestalSection(0, -5.92, 20.56, 0.52);

  // Clean concrete perimeter lawn trim curbs along outer estate border
  addBox(35.8, 0.09, 0.14, 0, 0.035, 6.44, curbConcreteMat, 0.02);
  addBox(35.8, 0.09, 0.14, 0, 0.035, -6.14, curbConcreteMat, 0.02);
  addBox(0.14, 0.09, 12.62, 17.84, 0.035, 0.15, curbConcreteMat, 0.02);
  // West border curb with clean driveway opening at Mountain Gate (z ∈ [1.7, 4.1])
  addBox(0.14, 0.09, 7.82, -17.84, 0.035, -2.25, curbConcreteMat, 0.02);
  addBox(0.14, 0.09, 2.38, -17.84, 0.035, 5.28, curbConcreteMat, 0.02);

  // ==================== 2. FRONT YARD (x ∈ [-17.85, -10.28], z ∈ [-6.15, +6.45]) ====================
  // Warm cobblestone driveway connecting Mountain Gate (-18.0, 2.9) -> Armored Front Door (-10.0, 2.9)
  addBox(7.58, 0.032, 1.78, -14.07, 0.016, 2.9, cobblePathMat, 0.01);
  // Decorative stone border edging along the driveway
  for (let ex = -17.4; ex <= -10.6; ex += 0.68) {
    addBox(0.56, 0.05, 0.14, ex, 0.025, 1.94, flagstoneMat, 0.015);
    addBox(0.56, 0.05, 0.14, ex, 0.025, 3.86, flagstoneMat, 0.015);
  }

  // Stepping-stone spur north into Farm Plot Meadow
  for (const sz of [1.45, 0.82, 0.2]) {
    addBox(0.72, 0.032, 0.44, -14.0, 0.016, sz, flagstoneAltMat, 0.015);
  }
  // Stepping-stone spur south into South Connecting Garden Path
  for (const sz of [4.32, 4.92, 5.48]) {
    addBox(0.68, 0.032, 0.44, -11.15, 0.016, sz, flagstoneAltMat, 0.015);
  }

  // Warm low emissive garden bollard lamps along Front Yard driveway (ZERO PointLights!)
  for (const bx of [-16.9, -14.0, -11.2]) {
    addBollardLamp(bx, 1.66);
    addBollardLamp(bx, 4.14);
  }

  // --- A. Phase 2 Live Interactive Front Yard Farm (x ∈ [-16.6, -11.4], z ∈ [-4.9, -0.5]) ---
  // Gravel/mulch base courtyard under the 6 raised beds
  addBox(5.85, 0.022, 4.7, -13.95, 0.011, -2.75, gravelMat, 0.01);

  const bedW = 1.28;
  const bedD = 1.56;
  const bedH = 0.28;
  const soilTopY = bedH - 0.04;

  // Shared lightweight MeshLambertMaterials & primitives for 4 crop species × 3 stages (ZERO PointLights!)
  const tilledSoilTex = getTilledSoilTexture();
  const soilDryMat = ownShared(
    new THREE.MeshLambertMaterial({
      map: tilledSoilTex,
      color: 0xffffff,
    })
  );
  soilDryMat.userData.noDedupe = true;
  const soilWetMat = ownShared(
    new THREE.MeshLambertMaterial({
      map: tilledSoilTex,
      color: 0x8c6d54,
    })
  );
  soilWetMat.userData.noDedupe = true;

  const sproutStemMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x3b8c42 }));
  const sproutLeafMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x73e060 }));
  const lettuceOuterMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x3ba84b }));
  const lettuceMidMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x6ce062 }));
  const lettuceHeartMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xc2f792 }));
  const berryLeafDarkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x2a733e }));
  const berryLeafMidMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x3f9650 }));
  const strawberryRedMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xff385c }));
  const blossomWhiteMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xfffcf2 }));
  const blossomCoreMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xffd24c }));
  const wheatGreenMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x5ab854 }));
  const wheatStalkGoldMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xdca832 }));
  const wheatEarGoldMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xf5c842 }));
  const chiliLeafMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x2d8543 }));
  const chiliLeafBrightMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x45a852 }));
  const chiliGreenPodMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x70c94f }));
  const chiliRedPodMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xff3b24 }));

  const ripeSparkleMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xfff5bd,
      emissive: 0xffce54,
      emissiveIntensity: 0.45,
    })
  );
  ripeSparkleMat.userData.noDedupe = true;

  const ripeBorderMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xffe88c,
      emissive: 0xffcb52,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  ripeBorderMat.userData.noDedupe = true;

  const soilBedGeo = ownShared(optimizeRoundedBox(bedW - 0.16, bedH - 0.05, bedD - 0.16, 1, 0.02));
  const sproutStemGeo = ownShared(new THREE.CylinderGeometry(0.014, 0.02, 0.11, 5));
  const sproutLeafGeo = ownShared(new THREE.SphereGeometry(0.068, 6, 5));
  const rosetteLeafGeo = ownShared(new THREE.SphereGeometry(0.095, 7, 5));
  const rosetteCoreGeo = ownShared(new THREE.SphereGeometry(0.085, 7, 5));
  const bushFoliageGeo = ownShared(new THREE.DodecahedronGeometry(0.14, 0));
  const berryGeo = ownShared(new THREE.SphereGeometry(0.048, 6, 5));
  const blossomGeo = ownShared(new THREE.SphereGeometry(0.032, 5, 4));
  const wheatStalkGeo = ownShared(new THREE.CylinderGeometry(0.011, 0.016, 0.34, 5));
  const wheatTallStalkGeo = ownShared(new THREE.CylinderGeometry(0.012, 0.018, 0.44, 5));
  const wheatEarGeo = ownShared(new THREE.CapsuleGeometry(0.026, 0.11, 4, 5));
  const chiliStemGeo = ownShared(new THREE.CylinderGeometry(0.018, 0.026, 0.2, 5));
  const chiliPodGeo = ownShared(new THREE.ConeGeometry(0.028, 0.125, 5));
  const ripeSparkleGeo = ownShared(new THREE.OctahedronGeometry(0.11, 0));
  const plotHitGeo = ownShared(new THREE.BoxGeometry(1.34, 0.85, 1.62));
  const invisibleHitMat = ownShared(
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );

  // Build 1 shared merged glowing border geometry for ripe Stage 3 beds
  const ripeBorderProto = new THREE.Group();
  const rbThickness = 0.045;
  const rbH = 0.042;
  const rbW = bedW + 0.08;
  const rbD = bedD + 0.08;
  const rbN = new THREE.Mesh(new THREE.BoxGeometry(rbW, rbH, rbThickness), ripeBorderMat);
  rbN.position.set(0, 0, -rbD * 0.5);
  const rbS = new THREE.Mesh(new THREE.BoxGeometry(rbW, rbH, rbThickness), ripeBorderMat);
  rbS.position.set(0, 0, rbD * 0.5);
  const rbWBar = new THREE.Mesh(new THREE.BoxGeometry(rbThickness, rbH, rbD - rbThickness), ripeBorderMat);
  rbWBar.position.set(-rbW * 0.5, 0, 0);
  const rbEBar = new THREE.Mesh(new THREE.BoxGeometry(rbThickness, rbH, rbD - rbThickness), ripeBorderMat);
  rbEBar.position.set(rbW * 0.5, 0, 0);
  ripeBorderProto.add(rbN, rbS, rbWBar, rbEBar);
  mergeStaticSubtree(ripeBorderProto);
  const ripeBorderGeo = ownShared(
    (ripeBorderProto.children[0] as THREE.Mesh).geometry.clone()
  );
  disposeObject3D(ripeBorderProto);

  interface FarmPlotVisual {
    id: string;
    index: number;
    soilMesh: THREE.Mesh;
    cropPivot: THREE.Group;
    cropGroup: THREE.Group;
    ripeSparkle: THREE.Mesh;
    ripeBorder: THREE.Mesh;
    hitbox: THREE.Mesh;
    lastFullSig: string;
    lastCropSig: string;
    stage: 0 | 1 | 2 | 3;
    bouncePhase: number;
  }

  const farmPlotVisuals = new Map<string, FarmPlotVisual>();
  const farmPlotHitboxes = new Map<string, THREE.Mesh>();

  const farmDynamicGroup = new THREE.Group();
  farmDynamicGroup.name = 'SafeHouseFarmDynamic';
  farmDynamicGroup.userData.noMerge = true;
  root.add(farmDynamicGroup);

  for (const def of FARM_PLOT_DEFS) {
    const bx = def.worldX;
    const bz = def.worldZ;

    // Static timber outer frame planks (4 sides + 4 corner stakes)
    addBox(bedW, bedH, 0.09, bx, bedH * 0.5, bz - bedD * 0.5 + 0.045, timberMat, 0.015);
    addBox(bedW, bedH, 0.09, bx, bedH * 0.5, bz + bedD * 0.5 - 0.045, timberMat, 0.015);
    addBox(0.09, bedH, bedD - 0.16, bx - bedW * 0.5 + 0.045, bedH * 0.5, bz, timberMat, 0.015);
    addBox(0.09, bedH, bedD - 0.16, bx + bedW * 0.5 - 0.045, bedH * 0.5, bz, timberMat, 0.015);

    for (const sx of [-bedW * 0.5 + 0.05, bedW * 0.5 - 0.05]) {
      for (const sz of [-bedD * 0.5 + 0.05, bedD * 0.5 - 0.05]) {
        addBox(0.11, bedH + 0.06, 0.11, bx + sx, (bedH + 0.06) * 0.5, bz + sz, darkTimberMat, 0.01);
      }
    }

    // Tiny wooden plot marker stake at south-east corner
    const stake = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), darkTimberMat);
    stake.position.set(bx + 0.42, bedH + 0.1, bz + 0.54);
    const tag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.025), creamFlowerMat);
    tag.position.set(bx + 0.42, bedH + 0.21, bz + 0.54);
    staticGroup.add(stake, tag);

    // Blizzard frost blanket over each soil bed (hidden when protective canopy is closed!)
    const bedSnow = new THREE.Mesh(
      optimizeRoundedBox(bedW - 0.14, 0.055, bedD - 0.14, 1, 0.025),
      snowMat
    );
    bedSnow.position.set(bx, bedH + 0.005, bz);
    bedSnow.castShadow = false;
    bedSnow.receiveShadow = true;
    bedSnowGroup.add(bedSnow);

    // Dynamic moisture-reactive soil mesh (unmerged, swaps dry/wet material!)
    const soilMesh = new THREE.Mesh(soilBedGeo, soilDryMat);
    soilMesh.position.set(bx, (bedH - 0.05) * 0.5 + 0.01, bz);
    soilMesh.castShadow = false;
    soilMesh.receiveShadow = true;
    soilMesh.userData.noMerge = true;

    // Dynamic crop pivot (anchored at soil surface so Q-elastic bounce & sway stay grounded!)
    const cropPivot = new THREE.Group();
    cropPivot.position.set(bx, soilTopY, bz);
    cropPivot.userData.noMerge = true;

    const cropGroup = new THREE.Group();
    cropGroup.name = `crop_group_${def.id}`;
    cropPivot.add(cropGroup);

    // Bobbing golden ripe sparkle diamond above ripe Stage 3 beds
    const ripeSparkle = new THREE.Mesh(ripeSparkleGeo, ripeSparkleMat);
    ripeSparkle.scale.set(0.84, 1.38, 0.84);
    ripeSparkle.position.set(bx, bedH + 0.82, bz);
    ripeSparkle.castShadow = false;
    ripeSparkle.visible = false;
    ripeSparkle.userData.noMerge = true;

    // Subtle glowing border highlight when ripe
    const ripeBorder = new THREE.Mesh(ripeBorderGeo, ripeBorderMat);
    ripeBorder.position.set(bx, bedH + 0.02, bz);
    ripeBorder.castShadow = false;
    ripeBorder.visible = false;
    ripeBorder.userData.noMerge = true;

    // Individual clickable hitbox per raised bed (1.34 × 0.85 × 1.62)
    const hitbox = new THREE.Mesh(plotHitGeo, invisibleHitMat);
    hitbox.position.set(bx, 0.44, bz);
    hitbox.name = `farm_plot_hitbox_${def.id}`;
    hitbox.castShadow = false;
    hitbox.receiveShadow = false;
    hitbox.userData.noMerge = true;

    farmDynamicGroup.add(soilMesh, cropPivot, ripeSparkle, ripeBorder, hitbox);
    farmPlotHitboxes.set(def.id, hitbox);
    farmPlotVisuals.set(def.id, {
      id: def.id,
      index: def.index,
      soilMesh,
      cropPivot,
      cropGroup,
      ripeSparkle,
      ripeBorder,
      hitbox,
      lastFullSig: '__init__',
      lastCropSig: '__init__',
      stage: 0,
      bouncePhase: 0,
    });
  }

  // --- 3D Protective Poly-Tunnel Canopy (x ∈ [-16.65, -11.35], z ∈ [-4.85, -0.75], arch height ~1.55m) ---
  const farmCanopyGroup = new THREE.Group();
  farmCanopyGroup.name = 'SafeHouseFarmCanopy';
  {
    const canopyXMin = -16.65;
    const canopyXMax = -11.35;
    const canopyCX = (canopyXMin + canopyXMax) * 0.5; // -14.0
    const canopyLen = canopyXMax - canopyXMin; // 5.30
    const canopyZMin = -4.85;
    const canopyZMax = -0.75;
    const canopyCZ = (canopyZMin + canopyZMax) * 0.5; // -2.80
    const halfSpanZ = (canopyZMax - canopyZMin) * 0.5; // 2.05
    const legH = 0.48;
    const archRise = 1.07; // peak = 1.55m

    const canopySteelMat = new THREE.MeshLambertMaterial({ color: 0xc2d2de });
    const canopyFilmMat = new THREE.MeshLambertMaterial({
      color: 0xdff6ff,
      emissive: 0x64c2e6,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Arch cross-section profile points in (z, y)
    const archSegs = 12;
    const profileZY: [number, number][] = [[canopyZMin, 0.02]];
    for (let i = 0; i <= archSegs; i++) {
      const theta = Math.PI * (1 - i / archSegs);
      profileZY.push([
        canopyCZ + Math.cos(theta) * halfSpanZ,
        legH + Math.sin(theta) * archRise,
      ]);
    }
    profileZY.push([canopyZMax, 0.02]);

    // 4 slim steel arch hoops spanning all 6 beds
    const hoopXs = [
      canopyXMin,
      canopyXMin + canopyLen / 3,
      canopyXMin + (canopyLen * 2) / 3,
      canopyXMax,
    ];
    for (const hx of hoopXs) {
      const curvePts = profileZY.map(([pz, py]) => new THREE.Vector3(hx, py, pz));
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const hoop = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.03, 6, false), canopySteelMat);
      hoop.castShadow = false;
      hoop.receiveShadow = true;
      farmCanopyGroup.add(hoop);
    }

    // 3 slim longitudinal steel purlins (ridge + 2 shoulders) + 2 ground base rails
    const purlinSpecs: [number, number, number][] = [
      [canopyCZ, legH + archRise, 0.026],
      [canopyCZ - halfSpanZ * 0.707, legH + archRise * 0.707, 0.022],
      [canopyCZ + halfSpanZ * 0.707, legH + archRise * 0.707, 0.022],
    ];
    for (const [pz, py, rad] of purlinSpecs) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, canopyLen + 0.04, 6), canopySteelMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(canopyCX, py, pz);
      bar.castShadow = false;
      bar.receiveShadow = false;
      farmCanopyGroup.add(bar);
    }
    for (const railZ of [canopyZMin, canopyZMax]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(canopyLen + 0.06, 0.06, 0.07), canopySteelMat);
      rail.position.set(canopyCX, 0.03, railZ);
      rail.castShadow = false;
      rail.receiveShadow = true;
      farmCanopyGroup.add(rail);
    }

    // Smooth translucent greenhouse poly film shell draped neatly over the 4 steel hoops
    const filmPositions: number[] = [];
    const filmIndices: number[] = [];
    const filmX0 = canopyXMin + 0.01;
    const filmX1 = canopyXMax - 0.01;
    const filmCount = profileZY.length;

    for (let i = 0; i < filmCount; i++) {
      const [pz, py] = profileZY[i];
      // Push film slightly outward (+0.02m) along radial direction from arch center to avoid Z-fighting with hoops
      const dz = pz - canopyCZ;
      const dy = Math.max(0, py - legH);
      const len = Math.hypot(dz, dy) || 1;
      const outZ = pz + (dz / len) * 0.022;
      const outY = i === 0 || i === filmCount - 1 ? py : py + (dy / len) * 0.022;

      filmPositions.push(filmX0, outY, outZ);
      filmPositions.push(filmX1, outY, outZ);
    }

    for (let i = 0; i < filmCount - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      filmIndices.push(a, b, c, b, d, c);
    }

    const filmGeo = new THREE.BufferGeometry();
    filmGeo.setAttribute('position', new THREE.Float32BufferAttribute(filmPositions, 3));
    filmGeo.setIndex(filmIndices);
    filmGeo.computeVertexNormals();

    const filmMesh = new THREE.Mesh(filmGeo, canopyFilmMat);
    filmMesh.castShadow = false;
    filmMesh.receiveShadow = false;
    farmCanopyGroup.add(filmMesh);

    mergeStaticSubtree(farmCanopyGroup, { convertToLambert: true });
    farmCanopyGroup.userData.noMerge = true;
    farmCanopyGroup.visible = false;
    root.add(farmCanopyGroup);
  }

  // Build lightweight blind-box 3D crops for 4 species × 3 stages (castShadow = false, ZERO PointLights!)
  const cropSpots: [number, number][] = [
    [-0.27, -0.36],
    [0.27, -0.36],
    [-0.27, 0.36],
    [0.27, 0.36],
  ];

  const addCropPart = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (sx !== 1 || sy !== 1 || sz !== 1) m.scale.set(sx, sy, sz);
    if (rx !== 0 || ry !== 0 || rz !== 0) m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    parent.add(m);
  };

  const rebuildPlotCropGroup = (
    cropGroup: THREE.Group,
    cropId: FarmCropId | null,
    stage: 0 | 1 | 2 | 3,
    plotIndex: number
  ): void => {
    disposeSceneChildren(cropGroup);
    if (!cropId || stage === 0) return;

    if (stage === 1) {
      // Stage 1 (幼苗): 4 cute bright-green twin-leaf sprouts emerging cleanly from soil ridges
      cropSpots.forEach(([sx, sz], idx) => {
        const yaw = (plotIndex * 1.1 + idx * 0.85) % (Math.PI * 2);
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        addCropPart(cropGroup, sproutStemGeo, sproutStemMat, sx, 0.055, sz);
        addCropPart(
          cropGroup,
          sproutLeafGeo,
          sproutLeafMat,
          sx + cos * 0.055,
          0.115,
          sz + sin * 0.055,
          1.35,
          0.46,
          0.82,
          0,
          -yaw,
          -0.28
        );
        addCropPart(
          cropGroup,
          sproutLeafGeo,
          sproutLeafMat,
          sx - cos * 0.055,
          0.11,
          sz - sin * 0.055,
          1.35,
          0.46,
          0.82,
          0,
          -yaw,
          0.28
        );
      });
    } else if (stage === 2) {
      // Stage 2 (成长): species-distinct mid-height leafy clumps / tall green wheat shoots / pepper bushes
      cropSpots.forEach(([sx, sz], idx) => {
        if (cropId === 'lettuce') {
          addCropPart(cropGroup, rosetteCoreGeo, lettuceHeartMat, sx, 0.1, sz, 0.9, 0.78, 0.9);
          for (let p = 0; p < 4; p++) {
            const ang = (p / 4) * Math.PI * 2 + idx * 0.5;
            addCropPart(
              cropGroup,
              rosetteLeafGeo,
              p % 2 === 0 ? lettuceMidMat : lettuceOuterMat,
              sx + Math.cos(ang) * 0.095,
              0.085,
              sz + Math.sin(ang) * 0.095,
              1.1,
              0.62,
              0.85,
              0,
              -ang,
              0
            );
          }
        } else if (cropId === 'strawberry') {
          addCropPart(cropGroup, bushFoliageGeo, berryLeafDarkMat, sx, 0.11, sz, 1.15, 0.72, 1.15, 0, idx * 0.7, 0);
          addCropPart(
            cropGroup,
            bushFoliageGeo,
            berryLeafMidMat,
            sx + 0.05,
            0.16,
            sz - 0.04,
            0.85,
            0.65,
            0.85,
            0,
            idx * 1.2,
            0
          );
          // Tiny white starter strawberry blossoms
          addCropPart(cropGroup, blossomGeo, blossomWhiteMat, sx + 0.08, 0.21, sz + 0.09);
          addCropPart(cropGroup, blossomGeo, blossomWhiteMat, sx - 0.09, 0.18, sz - 0.07);
        } else if (cropId === 'golden_wheat') {
          // Tall emerald-green wheat shoots fanning cleanly from each tuft
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2 + idx * 0.45;
            const lean = 0.14 + (k % 2) * 0.08;
            addCropPart(
              cropGroup,
              wheatStalkGeo,
              k % 2 === 0 ? wheatGreenMat : lettuceOuterMat,
              sx + Math.cos(ang) * 0.055,
              0.165,
              sz + Math.sin(ang) * 0.055,
              1,
              0.92 + (k % 3) * 0.08,
              1,
              Math.sin(ang) * lean,
              0,
              -Math.cos(ang) * lean
            );
          }
        } else {
          // chili_pepper: bushy mid-height emerald pepper shrub + tiny baby green pods
          addCropPart(cropGroup, chiliStemGeo, sproutStemMat, sx, 0.1, sz);
          addCropPart(cropGroup, bushFoliageGeo, chiliLeafMat, sx, 0.21, sz, 1.05, 0.82, 1.05, 0, idx * 0.6, 0);
          addCropPart(
            cropGroup,
            bushFoliageGeo,
            chiliLeafBrightMat,
            sx - 0.04,
            0.27,
            sz + 0.04,
            0.78,
            0.72,
            0.78,
            0,
            idx * 1.1,
            0
          );
          addCropPart(cropGroup, chiliPodGeo, chiliGreenPodMat, sx + 0.1, 0.18, sz + 0.06, 0.8, 0.72, 0.8, Math.PI, 0, -0.25);
        }
      });
    } else {
      // Stage 3 (成熟可采摘): rich, unmistakable blind-box 3D harvestable crops!
      if (cropId === 'lettuce') {
        // 4 plump layered crisp-green lettuce rosettes!
        cropSpots.forEach(([sx, sz], idx) => {
          addCropPart(cropGroup, rosetteCoreGeo, lettuceHeartMat, sx, 0.16, sz, 1.25, 1.05, 1.25);
          for (let p = 0; p < 5; p++) {
            const ang = (p / 5) * Math.PI * 2 + idx * 0.55;
            addCropPart(
              cropGroup,
              rosetteLeafGeo,
              p % 2 === 0 ? lettuceMidMat : lettuceOuterMat,
              sx + Math.cos(ang) * 0.135,
              0.125 + (p % 2) * 0.025,
              sz + Math.sin(ang) * 0.135,
              1.32,
              0.78,
              0.96,
              0,
              -ang,
              0.22
            );
          }
          for (let p = 0; p < 4; p++) {
            const ang = (p / 4) * Math.PI * 2 + 0.4 + idx * 0.35;
            addCropPart(
              cropGroup,
              rosetteLeafGeo,
              lettuceMidMat,
              sx + Math.cos(ang) * 0.085,
              0.205,
              sz + Math.sin(ang) * 0.085,
              1.02,
              0.68,
              0.84,
              0,
              -ang,
              0.35
            );
          }
        });
      } else if (cropId === 'strawberry') {
        // Lush dark-green leafy mounds dotted with vivid ruby-red strawberry globes (0xff385c) + tiny white blossoms!
        cropSpots.forEach(([sx, sz], idx) => {
          addCropPart(cropGroup, bushFoliageGeo, berryLeafDarkMat, sx, 0.13, sz, 1.48, 0.86, 1.48, 0, idx * 0.7, 0);
          addCropPart(
            cropGroup,
            bushFoliageGeo,
            berryLeafMidMat,
            sx + 0.04,
            0.21,
            sz - 0.03,
            1.12,
            0.76,
            1.12,
            0,
            idx * 1.3,
            0
          );
          // 5 plump ruby-red strawberries peeking vividly around each mound
          for (let b = 0; b < 5; b++) {
            const ang = (b / 5) * Math.PI * 2 + idx * 0.65;
            const r = b === 4 ? 0.06 : 0.165;
            const by = b === 4 ? 0.285 : 0.155 + (b % 2) * 0.045;
            addCropPart(
              cropGroup,
              berryGeo,
              strawberryRedMat,
              sx + Math.cos(ang) * r,
              by,
              sz + Math.sin(ang) * r,
              0.95,
              1.2,
              0.95
            );
          }
          // Tiny white blossoms with golden centers
          for (let f = 0; f < 2; f++) {
            const ang = f * Math.PI + 0.85 + idx * 0.5;
            const fx = sx + Math.cos(ang) * 0.13;
            const fz = sz + Math.sin(ang) * 0.13;
            addCropPart(cropGroup, blossomGeo, blossomWhiteMat, fx, 0.255, fz, 1.15, 0.7, 1.15);
            addCropPart(cropGroup, blossomGeo, blossomCoreMat, fx, 0.275, fz, 0.52, 0.52, 0.52);
          }
        });
      } else if (cropId === 'golden_wheat') {
        // Dense cluster of tall warm golden-amber wheat stalks (0xf5c842) with plump grain ears!
        const wheatTufts: [number, number][] = [
          [-0.31, -0.42],
          [0.31, -0.42],
          [0.0, -0.14],
          [-0.31, 0.14],
          [0.31, 0.14],
          [0.0, 0.44],
        ];
        wheatTufts.forEach(([sx, sz], idx) => {
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2 + idx * 0.48;
            const lean = 0.16 + (k % 2) * 0.09;
            const hScale = 0.92 + (k % 3) * 0.1;
            const lx = sx + Math.cos(ang) * 0.055;
            const lz = sz + Math.sin(ang) * 0.055;
            const rx = Math.sin(ang) * lean;
            const rz = -Math.cos(ang) * lean;
            addCropPart(cropGroup, wheatTallStalkGeo, wheatStalkGoldMat, lx, 0.21 * hScale, lz, 1, hScale, 1, rx, 0, rz);
            // Plump golden grain ear nodding gently at the stalk tip
            const tipX = lx + Math.cos(ang) * (0.42 * hScale * Math.sin(lean));
            const tipZ = lz + Math.sin(ang) * (0.42 * hScale * Math.sin(lean));
            const tipY = 0.43 * hScale;
            addCropPart(
              cropGroup,
              wheatEarGeo,
              wheatEarGoldMat,
              tipX,
              tipY,
              tipZ,
              1.1,
              1.05,
              1.1,
              rx * 1.4,
              0,
              rz * 1.4
            );
          }
        });
      } else {
        // chili_pepper: glossy emerald bushes hung with bright crimson chili pods (0xff3b24)!
        cropSpots.forEach(([sx, sz], idx) => {
          addCropPart(cropGroup, chiliStemGeo, sproutStemMat, sx, 0.12, sz, 1.15, 1.25, 1.15);
          addCropPart(cropGroup, bushFoliageGeo, chiliLeafMat, sx, 0.24, sz, 1.38, 1.05, 1.38, 0, idx * 0.7, 0);
          addCropPart(
            cropGroup,
            bushFoliageGeo,
            chiliLeafBrightMat,
            sx + 0.03,
            0.34,
            sz - 0.02,
            1.05,
            0.88,
            1.05,
            0,
            idx * 1.1,
            0
          );
          // 5 bright crimson chili pods hanging visibly around the bush exterior
          for (let c = 0; c < 5; c++) {
            const ang = (c / 5) * Math.PI * 2 + idx * 0.55;
            const px = sx + Math.cos(ang) * 0.16;
            const pz = sz + Math.sin(ang) * 0.16;
            const py = 0.2 + (c % 2) * 0.085;
            addCropPart(
              cropGroup,
              chiliPodGeo,
              chiliRedPodMat,
              px,
              py,
              pz,
              1.08,
              1.15,
              1.08,
              Math.PI + Math.sin(ang) * 0.28,
              0,
              -Math.cos(ang) * 0.28
            );
          }
        });
      }
    }

    // Batch all meshes of this bed's crops into 2-3 draw calls per bed!
    mergeStaticSubtree(cropGroup);
  };

  // Rainwater collection barrel + wooden garden tool rack on east edge of farm meadow
  const barrelMat = new THREE.MeshLambertMaterial({ color: 0x2f6a94 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.78, 12), barrelMat);
  barrel.position.set(-10.82, 0.39, -4.45);
  const barrelRing1 = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 12), ironMat);
  barrelRing1.position.set(-10.82, 0.22, -4.45);
  const barrelRing2 = barrelRing1.clone();
  barrelRing2.position.y = 0.58;
  const barrelRim = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.025, 6, 14), ironMat);
  barrelRim.rotation.x = Math.PI * 0.5;
  barrelRim.position.set(-10.82, 0.785, -4.45);
  staticGroup.add(barrel, barrelRing1, barrelRing2, barrelRim);

  // Shimmering open turquoise water surface inside Rain Barrel fed by Aqueduct Branch 1!
  const barrelWaterMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0x7cecf5,
      emissive: 0x36b5c8,
      emissiveIntensity: 0.22,
    })
  );
  barrelWaterMat.userData.noDedupe = true;
  const barrelWaterDisc = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.285, 0.285, 0.025, 12)), barrelWaterMat);
  barrelWaterDisc.position.set(-10.82, 0.765, -4.45);
  barrelWaterDisc.castShadow = false;
  barrelWaterDisc.receiveShadow = false;
  barrelWaterDisc.userData.noMerge = true;
  root.add(barrelWaterDisc);

  // Small wooden garden tool rack + watering can
  addBox(0.18, 0.92, 0.96, -10.82, 0.46, -2.55, darkTimberMat, 0.015);
  addBox(0.32, 0.06, 0.98, -10.86, 0.48, -2.55, timberMat, 0.01);
  // Shovel & rake handles leaning neatly on rack
  const handle1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.98, 6), timberMat);
  handle1.position.set(-10.94, 0.5, -2.76);
  handle1.rotation.z = -0.14;
  const handle2 = handle1.clone();
  handle2.position.z = -2.52;
  const wateringCan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.15, 0.22, 8),
    new THREE.MeshLambertMaterial({ color: 0x58c49c })
  );
  wateringCan.position.set(-10.94, 0.62, -2.26);
  staticGroup.add(handle1, handle2, wateringCan);

  // --- A2. Front Yard Supply Cableway Unload Platform at CABLEWAY_HILLTOP_POS (-15.15, 0, -5.58) ---
  // Centered in the sunlit north lawn corridor: clear of Watchtower silhouette, closed farm canopy (z >= -4.85), & north curb (z = -6.07)!
  const cwX = CABLEWAY_HILLTOP_POS.x;
  const cwZ = CABLEWAY_HILLTOP_POS.z;
  const cwPadX = cwX;
  const cwPadZ = cwZ;
  const cwPalletX = cwX;
  const cwPalletZ = cwZ;

  const cwSandstoneMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xe3d2b8,
  });
  const cwHazardMat = new THREE.MeshLambertMaterial({
    map: getHazardStripeTexture(),
  });
  const cwSteelDarkMat = new THREE.MeshLambertMaterial({ color: 0x3b4754 });
  const cwSteelMidMat = new THREE.MeshLambertMaterial({ color: 0x566677 });
  const cwBrassMat = new THREE.MeshLambertMaterial({ color: 0xdca74c });

  // Warm-sandstone pallet deck slab (y ∈ [0, 0.12], z ∈ [-6.07, -5.09] cleanly between north curb & farm canopy!)
  addBox(1.36, 0.12, 0.98, cwPadX, 0.06, cwPadZ, cwSandstoneMat, 0.028);
  // Subtle inset sandstone top apron lip
  addBox(1.24, 0.02, 0.86, cwPadX, 0.124, cwPadZ, flagstoneMat, 0.012);
  // Yellow-black hazard safety edge trims framing all 4 sides of the unload deck
  addBox(1.38, 0.064, 0.045, cwPadX, 0.088, cwPadZ + 0.478, cwHazardMat, 0.008);
  addBox(1.38, 0.064, 0.045, cwPadX, 0.088, cwPadZ - 0.478, cwHazardMat, 0.008);
  addBox(0.045, 0.064, 0.92, cwPadX - 0.668, 0.088, cwPadZ, cwHazardMat, 0.008);
  addBox(0.045, 0.064, 0.92, cwPadX + 0.668, 0.088, cwPadZ, cwHazardMat, 0.008);

  // Wooden cargo pallet rack seated on the sandstone deck (top surface y = 0.21)
  for (const rz of [-0.28, 0, 0.28]) {
    addBox(0.92, 0.048, 0.09, cwPalletX, 0.156, cwPalletZ + rz, darkTimberMat, 0.008);
  }
  for (const sx of [-0.36, -0.18, 0, 0.18, 0.36]) {
    addBox(0.145, 0.028, 0.74, cwPalletX + sx, 0.194, cwPalletZ, timberMat, 0.006);
  }
  // Low wooden corner cargo stops on the pallet corners
  for (const [bx, bz] of [
    [-0.44, -0.35],
    [0.44, -0.35],
    [-0.44, 0.35],
    [0.44, 0.35],
  ]) {
    addBox(0.055, 0.14, 0.055, cwPalletX + bx, 0.24, cwPalletZ + bz, darkTimberMat, 0.008);
  }

  // Twin matte-steel winch posts along the north edge of the pad + overhead pulley arch
  const cwGantryZ = cwPadZ - 0.34;
  const cwPostLeftX = cwPadX - 0.56;
  const cwPostRightX = cwPadX + 0.56;
  for (const px of [cwPostLeftX, cwPostRightX]) {
    addBox(0.22, 0.06, 0.22, px, 0.15, cwGantryZ, cwSteelMidMat, 0.012);
    addBox(0.11, 2.34, 0.11, px, 1.32, cwGantryZ, cwSteelDarkMat, 0.018);
    // Angled knee gussets supporting top crossbar
    const gusset = new THREE.Mesh(optimizeRoundedBox(0.065, 0.42, 0.065, 1, 0.01), cwSteelMidMat);
    gusset.position.set(px + (px < cwPadX ? 0.16 : -0.16), 2.26, cwGantryZ);
    gusset.rotation.z = px < cwPadX ? -0.76 : 0.76;
    gusset.castShadow = false;
    gusset.receiveShadow = true;
    staticGroup.add(gusset);
  }

  // Side mechanical hand-winch drum & crank handle mounted on the west steel post
  addBox(0.18, 0.32, 0.22, cwPostLeftX + 0.12, 0.96, cwGantryZ + 0.06, cwSteelMidMat, 0.015);
  const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.18, 10), cwBrassMat);
  winchDrum.rotation.z = Math.PI * 0.5;
  winchDrum.position.set(cwPostLeftX + 0.14, 0.96, cwGantryZ + 0.12);
  winchDrum.castShadow = false;
  winchDrum.receiveShadow = true;
  const winchHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 6), cwSteelDarkMat);
  winchHandle.position.set(cwPostLeftX + 0.26, 1.03, cwGantryZ + 0.12);
  winchHandle.rotation.x = 0.42;
  winchHandle.castShadow = false;
  staticGroup.add(winchDrum, winchHandle);

  // Overhead gantry crossbar + cantilevered hoist boom meeting HilltopEnvironment's overhead cable feed at (cwX, 2.52, cwZ)
  addBox(1.34, 0.13, 0.15, cwPadX, 2.48, cwGantryZ, cwSteelDarkMat, 0.02);
  addBox(0.96, 0.055, 0.165, cwPadX, 2.48, cwGantryZ, cwHazardMat, 0.008);
  addSnow(1.32, 0.06, 0.22, cwPadX, 2.58, cwGantryZ);

  // Forward hoist boom extending from arch center (cwPadX, 2.48, cwGantryZ) -> pulley head (cwX, 2.52, cwZ)
  const hoistBoom = new THREE.Mesh(optimizeRoundedBox(0.12, 0.11, 0.46, 1, 0.018), cwSteelDarkMat);
  hoistBoom.position.set((cwPadX + cwX) * 0.5, 2.5, (cwGantryZ + cwZ) * 0.5);
  hoistBoom.rotation.y = Math.atan2(cwX - cwPadX, cwZ - cwGantryZ);
  hoistBoom.castShadow = false;
  hoistBoom.receiveShadow = true;
  staticGroup.add(hoistBoom);

  // Overhead butter-brass pulley sheave + compact hanging hoist cable & hook at (cwX, 2.52, cwZ)
  const pulleyWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.085, 10), cwBrassMat);
  pulleyWheel.rotation.z = Math.PI * 0.5;
  pulleyWheel.position.set(cwX, 2.52, cwZ);
  pulleyWheel.castShadow = false;
  const pulleyHousing = new THREE.Mesh(optimizeRoundedBox(0.14, 0.18, 0.16, 1, 0.02), cwSteelMidMat);
  pulleyHousing.position.set(cwX, 2.54, cwZ);
  pulleyHousing.castShadow = false;
  const hoistCable = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), cwSteelDarkMat);
  hoistCable.position.set(cwX, 2.3, cwZ);
  hoistCable.castShadow = false;
  const hoistHookBar = new THREE.Mesh(optimizeRoundedBox(0.12, 0.065, 0.075, 1, 0.015), cwBrassMat);
  hoistHookBar.position.set(cwX, 2.12, cwZ);
  hoistHookBar.castShadow = false;
  staticGroup.add(pulleyWheel, pulleyHousing, hoistCable, hoistHookBar);

  // Beacon collar atop gantry arch center
  const beaconCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.125, 0.09, 8), cwSteelMidMat);
  beaconCollar.position.set(cwPadX, 2.58, cwGantryZ);
  beaconCollar.castShadow = false;
  staticGroup.add(beaconCollar);

  // Subtle flagstone stepping path linking Driveway -> Watchtower -> North Corridor Cableway Unload Platform
  const cwPathSteps: Array<[number, number]> = [
    [-17.16, -0.35],
    [-17.16, -1.45],
    [-17.16, -2.55],
    [-17.16, -3.65],
    [-17.05, -5.25],
    [-16.25, -5.45],
  ];
  cwPathSteps.forEach(([sx, sz], i) => {
    addBox(0.56, 0.028, 0.42, sx, 0.014, sz, i % 2 === 0 ? flagstoneMat : flagstoneAltMat, 0.014, ((i % 3) - 1) * 0.08);
  });

  // Dynamic butter-gold arrival indicator dome (noDedupe = true, ZERO PointLights!)
  const cablewayBeaconMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xd0c7b8,
      emissive: 0xffc84a,
      emissiveIntensity: 0.04,
    })
  );
  cablewayBeaconMat.userData.noDedupe = true;
  const cablewayBeaconDome = new THREE.Mesh(ownShared(new THREE.SphereGeometry(0.115, 10, 8)), cablewayBeaconMat);
  cablewayBeaconDome.scale.set(1, 1.15, 1);
  cablewayBeaconDome.position.set(cwPadX, 2.7, cwGantryZ);
  cablewayBeaconDome.castShadow = false;
  cablewayBeaconDome.receiveShadow = false;
  cablewayBeaconDome.userData.noMerge = true;
  root.add(cablewayBeaconDome);

  // Dynamic Cableway Supply Crates Stack (userData.noMerge = true on pivot, dirty-checked by boxesCount 0..9!)
  const cablewayCratesPivot = new THREE.Group();
  cablewayCratesPivot.name = 'SafeHouseCablewayCratesPivot';
  cablewayCratesPivot.position.set(cwPalletX, 0.208, cwPalletZ);
  cablewayCratesPivot.userData.noMerge = true;
  root.add(cablewayCratesPivot);

  const cablewayCratesGroup = new THREE.Group();
  cablewayCratesGroup.name = 'SafeHouseCablewayCratesGroup';
  cablewayCratesPivot.add(cablewayCratesGroup);

  const cwCrateBodyGeo = ownShared(optimizeRoundedBox(0.25, 0.21, 0.26, 1, 0.024));
  const cwCrateTapeGeo = ownShared(new THREE.BoxGeometry(0.258, 0.014, 0.056));
  const cwCrateLabelGeo = ownShared(new THREE.BoxGeometry(0.095, 0.062, 0.008));
  const cwCrateStripeGeo = ownShared(new THREE.BoxGeometry(0.072, 0.016, 0.01));

  const cwCrateMats = [
    ownShared(new THREE.MeshLambertMaterial({ color: 0xdcb179 })), // warm cardboard clay
    ownShared(new THREE.MeshLambertMaterial({ color: 0xf2cf7e })), // butter yellow crate
    ownShared(new THREE.MeshLambertMaterial({ color: 0x7ec486 })), // sage mint crate
    ownShared(new THREE.MeshLambertMaterial({ color: 0xe4846b })), // coral supply box
    ownShared(new THREE.MeshLambertMaterial({ color: 0x8ab8d6 })), // sky-slate parcel
  ];
  const cwCrateTapeMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xf7eedb }));
  const cwCrateLabelMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xfffaf0 }));
  const cwCrateStampMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xe26b52 }));

  // Tidy 9-crate 2-tier stack positions fitting cleanly inside the 0.94 × 0.74 wooden pallet!
  const cwCrateSlots: Array<{ x: number; y: number; z: number; yaw: number; colorIdx: number }> = [
    { x: -0.28, y: 0.105, z: -0.16, yaw: 0.04, colorIdx: 0 },
    { x: 0.0, y: 0.105, z: -0.16, yaw: -0.05, colorIdx: 1 },
    { x: 0.28, y: 0.105, z: -0.16, yaw: 0.03, colorIdx: 2 },
    { x: -0.28, y: 0.105, z: 0.16, yaw: -0.06, colorIdx: 3 },
    { x: 0.0, y: 0.105, z: 0.16, yaw: 0.05, colorIdx: 4 },
    { x: 0.28, y: 0.105, z: 0.16, yaw: -0.04, colorIdx: 0 },
    // Tier 2 (B1 power-boosted capacity crates 7..9!)
    { x: -0.18, y: 0.315, z: -0.04, yaw: 0.08, colorIdx: 1 },
    { x: 0.18, y: 0.315, z: -0.05, yaw: -0.09, colorIdx: 3 },
    { x: 0.0, y: 0.315, z: 0.14, yaw: 0.06, colorIdx: 2 },
  ];

  let lastCablewayBoxCount = -1;
  let cablewayBoxesCount = 0;
  let cablewayBouncePhase = 0;

  const syncCablewayCrates = (status: CablewayStatus): void => {
    const nextCount = Math.min(9, Math.max(0, Math.floor(status.boxesCount)));
    if (nextCount === lastCablewayBoxCount) return;

    const increased = lastCablewayBoxCount >= 0 && nextCount > lastCablewayBoxCount;
    lastCablewayBoxCount = nextCount;
    cablewayBoxesCount = nextCount;
    if (increased) {
      cablewayBouncePhase = 1.0;
    }

    disposeSceneChildren(cablewayCratesGroup);

    if (nextCount > 0) {
      for (let i = 0; i < nextCount; i++) {
        const slot = cwCrateSlots[i];
        const crateNode = new THREE.Group();
        crateNode.position.set(slot.x, slot.y, slot.z);
        crateNode.rotation.y = slot.yaw;

        const body = new THREE.Mesh(cwCrateBodyGeo, cwCrateMats[slot.colorIdx % cwCrateMats.length]);
        body.castShadow = false;
        body.receiveShadow = true;

        const tape = new THREE.Mesh(cwCrateTapeGeo, cwCrateTapeMat);
        tape.position.set(0, 0.106, 0);
        tape.castShadow = false;

        const label = new THREE.Mesh(cwCrateLabelGeo, cwCrateLabelMat);
        label.position.set(0.035, 0.015, 0.132);
        label.castShadow = false;

        const stamp = new THREE.Mesh(cwCrateStripeGeo, cwCrateStampMat);
        stamp.position.set(0.035, 0.03, 0.134);
        stamp.castShadow = false;

        crateNode.add(body, tape, label, stamp);
        cablewayCratesGroup.add(crateNode);
      }
      mergeStaticSubtree(cablewayCratesGroup);

      cablewayBeaconMat.color.setHex(0xfff3c4);
      cablewayBeaconMat.emissive.setHex(0xffc84a);
      cablewayBeaconMat.emissiveIntensity = 0.65;
    } else {
      cablewayBeaconMat.color.setHex(0xd0c7b8);
      cablewayBeaconMat.emissive.setHex(0xffc84a);
      cablewayBeaconMat.emissiveIntensity = 0.04;
    }
  };

  // --- B. Phase 1 Pet Sun-Lawn Corner (x ∈ [-16.4, -12.0], z ∈ [+4.2, +5.9]) ---
  // Cozy Timber Pet Kennel Silhouette (x = -15.4, z = 5.15, facing east)
  const kennelX = -15.4;
  const kennelZ = 5.15;
  addBox(0.96, 0.64, 0.82, kennelX, 0.32, kennelZ, timberMat, 0.02);
  // Dark arched doorway cutout panel facing east
  addBox(0.05, 0.44, 0.36, kennelX + 0.47, 0.22, kennelZ, new THREE.MeshLambertMaterial({ color: 0x1e1712 }), 0.01);
  // Pitched shingled kennel roof
  const kRoofL = new THREE.Mesh(optimizeRoundedBox(1.14, 0.08, 0.62, 1, 0.015), clayPotMat);
  kRoofL.position.set(kennelX, 0.78, kennelZ - 0.25);
  kRoofL.rotation.x = -0.52;
  const kRoofR = new THREE.Mesh(optimizeRoundedBox(1.14, 0.08, 0.62, 1, 0.015), clayPotMat);
  kRoofR.position.set(kennelX, 0.78, kennelZ + 0.25);
  kRoofR.rotation.x = 0.52;
  staticGroup.add(kRoofL, kRoofR);
  addSnow(1.08, 0.06, 0.92, kennelX, 0.9, kennelZ);

  // Warm outdoor pet sun-cushion mat + dual bowls (x = -13.85, z = 5.15)
  addBox(0.98, 0.07, 0.76, -13.85, 0.035, 5.15, new THREE.MeshLambertMaterial({ color: 0xe88862 }), 0.03);
  addBox(0.78, 0.04, 0.56, -13.85, 0.068, 5.15, creamFlowerMat, 0.02);
  const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.07, 8), ceramicPotMat);
  bowl1.position.set(-14.55, 0.04, 4.78);
  const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.07, 8), marigoldMat);
  bowl2.position.set(-14.55, 0.04, 5.04);
  staticGroup.add(bowl1, bowl2);

  // Garden Planter Bench (x = -12.35, z = 5.45)
  addBox(1.26, 0.08, 0.44, -12.35, 0.42, 5.45, timberMat, 0.015);
  addBox(1.26, 0.32, 0.07, -12.35, 0.66, 5.65, timberMat, 0.015);
  for (const lx of [-12.86, -11.84]) {
    addBox(0.08, 0.42, 0.38, lx, 0.21, 5.45, darkTimberMat, 0.01);
  }
  // Flanking planter box with bright blooms
  addBox(0.46, 0.38, 0.46, -16.65, 0.19, 5.25, darkTimberMat, 0.02);
  const bush1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), leafBrightMat);
  bush1.position.set(-16.65, 0.48, 5.25);
  const bloom1 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), marigoldMat);
  bloom1.position.set(-16.58, 0.62, 5.18);
  const bloom2 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), lavenderMat);
  bloom2.position.set(-16.74, 0.58, 5.32);
  staticGroup.add(bush1, bloom1, bloom2);

  // ==================== 3. SOUTH CONNECTING GARDEN PATH (x ∈ [-10.28, +10.28], z ∈ [+5.56, +6.48]) ====================
  // Stepping-stone walkway linking Front Yard & Back Yard seamlessly right along south facade!
  for (let sx = -10.0; sx <= 10.0; sx += 1.05) {
    const alt = Math.round(sx) % 2 === 0;
    addBox(0.74, 0.032, 0.46, sx, 0.016, 6.02, alt ? flagstoneMat : flagstoneAltMat, 0.015);
  }
  // Low ornamental shrubs & tiny blossoms tucked tight along house south base (never blocks walking!)
  const shrubXs = [-9.2, -5.8, -3.5, 0.5, 3.2, 8.6];
  shrubXs.forEach((sx, i) => {
    const sh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), i % 2 === 0 ? leafDeepMat : leafBrightMat);
    sh.scale.set(1.4, 0.82, 0.75);
    sh.position.set(sx, 0.12, 5.66);
    staticGroup.add(sh);
  });
  // 3 low path lanterns along south curb
  for (const lx of [-5.4, 0.0, 5.4]) {
    addBollardLamp(lx, 6.32, 0.42);
  }

  // ==================== 4. BACK YARD (x ∈ [+10.28, +17.88], z ∈ [-6.18, +6.48]) ====================
  // Flagstone Patio directly outside Back Garden Glass Door (10.0, 0.55)
  addBox(2.05, 0.034, 2.75, 11.32, 0.017, 0.55, flagstoneMat, 0.015);
  // Subtle geometric stone tile accents on patio
  addBox(1.75, 0.014, 2.42, 11.32, 0.036, 0.55, flagstoneAltMat, 0.01);
  // Cozy warm welcome mat outside glass sliding door
  addBox(0.56, 0.025, 1.18, 10.65, 0.044, 0.55, new THREE.MeshLambertMaterial({ color: 0x9c6e46 }), 0.01);

  // Winding stepping-stone path linking South Connecting Path -> Back Patio -> Fishing Deck & Bonsai Terrace
  const backPathSteps: [number, number][] = [
    [11.05, 5.95],
    [11.2, 5.15],
    [11.25, 4.35],
    [11.3, 3.55],
    [11.35, 2.75],
    [11.35, 2.08],
    // North leg from patio to Fishing Deck
    [11.45, -0.95],
    [11.65, -1.55],
    // East spur to Bonsai Terrace bench
    [12.05, 3.35],
  ];
  backPathSteps.forEach(([px, pz], i) => {
    addBox(0.66, 0.032, 0.48, px, 0.016, pz, i % 2 === 0 ? flagstoneMat : flagstoneAltMat, 0.015, (i % 3 - 1) * 0.12);
  });

  // --- A. Phase 3 Mountain Spring Pond (x ∈ [+12.6, +16.9], z ∈ [-4.8, +0.4]) ---
  const pondCX = 14.75;
  const pondCZ = -2.2;
  const pondRX = 2.05;
  const pondRZ = 2.45;

  // Deep sculpted basin rim bed (top at y = 0.003, cleanly above lawn slab y = 0 and below fish layer!)
  const pondBed = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 0.85, 0.14, 20),
    new THREE.MeshLambertMaterial({ color: 0x2a768a })
  );
  pondBed.scale.set(pondRX, 1, pondRZ);
  pondBed.position.set(pondCX, -0.067, pondCZ);
  pondBed.receiveShadow = true;
  staticGroup.add(pondBed);

  // Sculpted organic rounded cobblestone & moss-rock rim around the pond perimeter
  const rimCount = 24;
  for (let i = 0; i < rimCount; i++) {
    const a = (i / rimCount) * Math.PI * 2;
    const rx = pondCX + Math.cos(a) * (pondRX + 0.04);
    const rz = pondCZ + Math.sin(a) * (pondRZ + 0.04);
    // Leave clean opening on west shore for the timber fishing deck (x < 13.1, z ∈ [-2.8, -1.2])
    if (rx < 13.15 && rz > -2.85 && rz < -1.15) continue;
    // Leave clean openings for NE Mountain Spring Weir Cascade (x ≈ 15.85, z < -4.05) & East Overflow Spillway (x > 16.55, z ≈ -2.6)
    if (rx > 15.25 && rx < 16.45 && rz < -4.05) continue;
    if (rx > 16.55 && rz > -3.02 && rz < -2.18) continue;

    const stoneMat = i % 3 === 0 ? mossRockMat : i % 2 === 0 ? riverStoneMat : graniteMat;
    const rad = 0.28 + (i % 3) * 0.08;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), stoneMat);
    stone.scale.set(1.25, 0.62 + (i % 2) * 0.2, 1.15);
    stone.position.set(rx, 0.08 + (i % 3) * 0.03, rz);
    stone.rotation.set(i * 0.3, i * 0.7, 0);
    stone.castShadow = false;
    stone.receiveShadow = true;
    staticGroup.add(stone);

    if (i % 2 === 0) {
      const snowRock = new THREE.Mesh(new THREE.DodecahedronGeometry(rad * 0.85, 0), snowMat);
      snowRock.scale.set(1.15, 0.32, 1.05);
      snowRock.position.set(rx, 0.22 + (i % 3) * 0.03, rz);
      snowGroup.add(snowRock);
    }
  }

  // Glowing clear cyan-teal reflective water surface (unmerged so weather/shimmer can animate smoothly!)
  // Top surface at y = 0.033 so swimming koi (y = 0.014, below clear surface) shine vividly with zero clipping!
  const pondWaterMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.014, 22), pondWaterMat);
  pondWaterMesh.scale.set(pondRX - 0.06, 1, pondRZ - 0.06);
  pondWaterMesh.position.set(pondCX, 0.026, pondCZ);
  pondWaterMesh.castShadow = false;
  pondWaterMesh.receiveShadow = true;
  pondWaterMesh.userData.noMerge = true;
  root.add(pondWaterMesh);

  // Subtle animated shimmer ripple highlight ring on pond surface
  const waterShimmerMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.92, 20), waterShimmerMat);
  waterShimmerMesh.rotation.x = -Math.PI / 2;
  waterShimmerMesh.scale.set(1.25, 1.45, 1);
  waterShimmerMesh.position.set(pondCX + 0.15, 0.035, pondCZ - 0.15);
  waterShimmerMesh.userData.noMerge = true;
  root.add(waterShimmerMesh);

  // Subtle translucent frosted ice-rim ring framing the steaming spring pond ONLY during 'blizzard' (0 PointLights!)
  const pondFrostRimMat = new THREE.MeshLambertMaterial({
    color: 0xeaf8ff,
    emissive: 0xbce6f7,
    emissiveIntensity: 0.1,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  });
  pondFrostRimMat.userData.noDedupe = true;
  const pondFrostRim = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.99, 24), pondFrostRimMat);
  pondFrostRim.rotation.x = -Math.PI / 2;
  pondFrostRim.scale.set(pondRX - 0.04, pondRZ - 0.04, 1);
  pondFrostRim.position.set(pondCX, 0.036, pondCZ);
  pondFrostRim.castShadow = false;
  pondFrostRim.receiveShadow = true;
  pondFrostRim.visible = false;
  pondFrostRim.userData.noMerge = true;
  root.add(pondFrostRim);

  // --- A1. Live Swimming Pond Fish School (4 low-poly koi/fish, castShadow = false, ZERO PointLights!) ---
  interface PondFishActor {
    group: THREE.Group;
    tail: THREE.Mesh;
    kind: 'ellipse' | 'figure8_x' | 'figure8_z';
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
    yBase: number;
  }

  const pondFishGroup = new THREE.Group();
  pondFishGroup.name = 'SafeHousePondFish';
  pondFishGroup.userData.noMerge = true;
  root.add(pondFishGroup);

  const fishBodyGeo = ownShared(new THREE.SphereGeometry(0.115, 7, 5));
  const fishTailGeo = ownShared(new THREE.ConeGeometry(0.068, 0.145, 4));

  const fishConfigs: Array<{
    bodyColor: number;
    emissive: number;
    tailColor: number;
    scale: number;
    kind: PondFishActor['kind'];
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
  }> = [
    // Orange-white koi
    {
      bodyColor: 0xff6e2e,
      emissive: 0xb83c10,
      tailColor: 0xfff4e0,
      scale: 1.05,
      kind: 'ellipse',
      cx: pondCX + 0.1,
      cz: pondCZ - 0.12,
      rx: 0.92,
      rz: 1.22,
      speed: 0.46,
      phase: 0.4,
    },
    // Gold koi
    {
      bodyColor: 0xffc830,
      emissive: 0xa8740c,
      tailColor: 0xffeb8c,
      scale: 0.98,
      kind: 'figure8_x',
      cx: pondCX + 0.04,
      cz: pondCZ + 0.02,
      rx: 1.08,
      rz: 0.78,
      speed: 0.4,
      phase: 2.1,
    },
    // Silver carp
    {
      bodyColor: 0xdaf0f8,
      emissive: 0x457b94,
      tailColor: 0x98cce0,
      scale: 1.0,
      kind: 'ellipse',
      cx: pondCX - 0.06,
      cz: pondCZ + 0.1,
      rx: 1.15,
      rz: 1.44,
      speed: -0.36,
      phase: 4.0,
    },
    // Turquoise trout
    {
      bodyColor: 0x40e0c6,
      emissive: 0x168075,
      tailColor: 0x96faff,
      scale: 0.92,
      kind: 'figure8_z',
      cx: pondCX + 0.08,
      cz: pondCZ - 0.06,
      rx: 0.64,
      rz: 1.24,
      speed: 0.52,
      phase: 5.2,
    },
  ];

  const pondFishActors: PondFishActor[] = fishConfigs.map((cfg) => {
    const fg = new THREE.Group();
    const bodyMat = ownShared(
      new THREE.MeshLambertMaterial({
        color: cfg.bodyColor,
        emissive: cfg.emissive,
        emissiveIntensity: 0.12,
      })
    );
    const tailMat = ownShared(
      new THREE.MeshLambertMaterial({
        color: cfg.tailColor,
        emissive: cfg.emissive,
        emissiveIntensity: 0.08,
      })
    );

    const body = new THREE.Mesh(fishBodyGeo, bodyMat);
    body.scale.set(0.58 * cfg.scale, 0.24 * cfg.scale, 1.55 * cfg.scale);
    body.castShadow = false;
    body.receiveShadow = false;

    const tail = new THREE.Mesh(fishTailGeo, tailMat);
    tail.scale.set(0.35 * cfg.scale, 0.92 * cfg.scale, 0.95 * cfg.scale);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 0, -0.175 * cfg.scale);
    tail.castShadow = false;
    tail.receiveShadow = false;

    fg.add(body, tail);
    fg.position.set(cfg.cx, 0.014, cfg.cz);
    pondFishGroup.add(fg);

    return {
      group: fg,
      tail,
      kind: cfg.kind,
      cx: cfg.cx,
      cz: cfg.cz,
      rx: cfg.rx,
      rz: cfg.rz,
      speed: cfg.speed,
      phase: cfg.phase,
      yBase: 0.014,
    };
  });

  // --- A2. 3D Casting Fishing Rod + Bobber + Bite Splash Ring (ZERO PointLights!) ---
  const fishingVisualGroup = new THREE.Group();
  fishingVisualGroup.name = 'SafeHouseFishingVisual';
  fishingVisualGroup.userData.noMerge = true;
  fishingVisualGroup.visible = false;
  root.add(fishingVisualGroup);

  const rodPivot = new THREE.Group();
  rodPivot.position.set(12.66, 0.64, -2.0);
  rodPivot.rotation.z = -1.04; // tilts bamboo rod gracefully through (12.85, 0.72, -2.0) out over pond
  fishingVisualGroup.add(rodPivot);

  const rodGripMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x6b4426 }));
  const rodBambooMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xb7cc58 }));
  const rodTipMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xe6f08c }));

  const rodGrip = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 6)), rodGripMat);
  rodGrip.position.set(0, 0.06, 0);
  rodGrip.castShadow = false;

  const rodPole = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.01, 0.022, 1.56, 6)), rodBambooMat);
  rodPole.position.set(0, 0.96, 0);
  rodPole.castShadow = false;

  const rodTipSeg = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.006, 0.01, 0.32, 5)), rodTipMat);
  rodTipSeg.position.set(0, 1.88, 0);
  rodTipSeg.castShadow = false;

  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, 2.04, 0);
  rodPivot.add(rodGrip, rodPole, rodTipSeg, rodTipAnchor);

  // Red-and-white bobber floating at (14.35, 0.036, -2.05)
  const bobberBaseX = 14.35;
  const bobberBaseY = 0.036;
  const bobberBaseZ = -2.05;

  const bobberGroup = new THREE.Group();
  bobberGroup.position.set(bobberBaseX, bobberBaseY, bobberBaseZ);
  fishingVisualGroup.add(bobberGroup);

  const bobberRedMat = ownShared(
    new THREE.MeshLambertMaterial({ color: 0xff4c4c, emissive: 0x8f1818, emissiveIntensity: 0.1 })
  );
  const bobberWhiteMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xfffaf2 }));
  const bobberPinMat = ownShared(
    new THREE.MeshLambertMaterial({ color: 0xffe45e, emissive: 0xffc830, emissiveIntensity: 0.25 })
  );

  const bobberTop = new THREE.Mesh(
    ownShared(new THREE.SphereGeometry(0.075, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    bobberRedMat
  );
  bobberTop.castShadow = false;
  const bobberBottom = new THREE.Mesh(
    ownShared(new THREE.SphereGeometry(0.075, 8, 5, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
    bobberWhiteMat
  );
  bobberBottom.castShadow = false;
  const bobberPin = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.008, 0.011, 0.13, 5)), bobberPinMat);
  bobberPin.position.set(0, 0.1, 0);
  bobberPin.castShadow = false;
  bobberGroup.add(bobberTop, bobberBottom, bobberPin);

  // Delicate fishing line connecting rod tip to bobber pin (updated in-place with zero allocations!)
  const fishingLinePositions = new Float32Array([14.2, 1.52, -2.0, bobberBaseX, bobberBaseY + 0.14, bobberBaseZ]);
  const fishingLineGeo = ownShared(new THREE.BufferGeometry());
  fishingLineGeo.setAttribute('position', new THREE.BufferAttribute(fishingLinePositions, 3));
  const fishingLineMat = ownShared(
    new THREE.LineBasicMaterial({ color: 0xe6faff, transparent: true, opacity: 0.78 })
  );
  const fishingLine = new THREE.Line(fishingLineGeo, fishingLineMat);
  fishingLine.frustumCulled = false;
  fishingVisualGroup.add(fishingLine);

  // Subtle pale cyan expanding waiting water ring
  const waitingRingMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xb8f9ff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    })
  );
  waitingRingMat.userData.noDedupe = true;
  const waitingRingMesh = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.14, 0.21, 20)), waitingRingMat);
  waitingRingMesh.rotation.x = -Math.PI / 2;
  waitingRingMesh.position.set(bobberBaseX, 0.039, bobberBaseZ);
  fishingVisualGroup.add(waitingRingMesh);

  // Bright golden glowing bite splash rings (0xffdd57) + lively splash droplets!
  const biteRingOuterMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xffdd57,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  biteRingOuterMat.userData.noDedupe = true;
  const biteRingInnerMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xfff6b8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  biteRingInnerMat.userData.noDedupe = true;

  const biteRingOuter = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.22, 0.4, 24)), biteRingOuterMat);
  biteRingOuter.rotation.x = -Math.PI / 2;
  biteRingOuter.position.set(bobberBaseX, 0.043, bobberBaseZ);
  biteRingOuter.visible = false;

  const biteRingInner = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.12, 0.25, 20)), biteRingInnerMat);
  biteRingInner.rotation.x = -Math.PI / 2;
  biteRingInner.position.set(bobberBaseX, 0.045, bobberBaseZ);
  biteRingInner.visible = false;
  fishingVisualGroup.add(biteRingOuter, biteRingInner);

  const biteDropletGeo = ownShared(new THREE.SphereGeometry(0.036, 5, 4));
  const biteDropletMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xfff1a6,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  const biteDroplets: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const drop = new THREE.Mesh(biteDropletGeo, biteDropletMat);
    drop.visible = false;
    fishingVisualGroup.add(drop);
    biteDroplets.push(drop);
  }

  const rodTipWorldPos = new THREE.Vector3();
  let fishingVisualPhase: FishingVisualPhase = 'idle';
  let fishSimClock = 0;

  // --- A3. North-Wall Stone Arch Aqueduct Culvert + 3-Step Cascading Spring Weir + Interactive Brass Sluice Wheel ---
  // Plus East Pond Bank Mossy Stone Overflow Spillway & Pond Surface Waterfall Drift Treasure Node (0 PointLights!)
  const bluestoneMat = new THREE.MeshLambertMaterial({ color: 0x8d9ca6 });
  const bluestoneDarkMat = new THREE.MeshLambertMaterial({ color: 0x6f7f8c });
  const culvertShadowMat = new THREE.MeshLambertMaterial({ color: 0x263440 });
  const brassSluiceMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xdfa742 }));
  const brassDarkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xa67728 }));

  const weirX = 15.85;

  // 1) Stone Arch Aqueduct Culvert framed against North Blast Wall (x = 15.85, z = -6.22, y = 0..1.50)
  addBox(0.32, 1.28, 0.38, weirX - 0.42, 0.64, -6.2, bluestoneDarkMat, 0.025);
  addBox(0.32, 1.28, 0.38, weirX + 0.42, 0.64, -6.2, bluestoneDarkMat, 0.025);
  addBox(1.22, 0.24, 0.44, weirX, 1.36, -6.2, bluestoneMat, 0.03);
  addBox(0.36, 0.26, 0.48, weirX, 1.44, -6.18, graniteMat, 0.025); // Keystone crown
  addBox(0.56, 0.34, 0.14, weirX, 1.08, -6.32, culvertShadowMat, 0.01); // Dark arch mouth recess
  // Cute mossy cap boulders atop the culvert arch
  for (const [mx, my, mz, r] of [
    [weirX - 0.36, 1.5, -6.18, 0.15],
    [weirX + 0.34, 1.48, -6.16, 0.14],
  ] as [number, number, number, number][]) {
    const capRock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mossRockMat);
    capRock.scale.set(1.3, 0.56, 1.1);
    capRock.position.set(mx, my, mz);
    capRock.castShadow = false;
    capRock.receiveShadow = true;
    staticGroup.add(capRock);
  }

  // 2) 3-Step Cascading Mountain Spring Weir stepping south into Koi Pond NE corner (z = -6.12 -> -4.28)
  // Step 1 upper catch basin (yTop = 0.94, z = -5.84)
  addBox(0.88, 0.94, 0.56, weirX, 0.47, -5.84, bluestoneDarkMat, 0.03);
  addBox(0.14, 1.06, 0.62, weirX - 0.42, 0.53, -5.84, bluestoneMat, 0.02);
  addBox(0.14, 1.06, 0.62, weirX + 0.42, 0.53, -5.84, bluestoneMat, 0.02);
  // Step 2 middle cascade basin (yTop = 0.60, z = -5.24)
  addBox(0.98, 0.6, 0.64, weirX, 0.3, -5.24, bluestoneDarkMat, 0.03);
  addBox(0.16, 0.72, 0.68, weirX - 0.46, 0.36, -5.24, bluestoneMat, 0.02);
  addBox(0.16, 0.72, 0.68, weirX + 0.46, 0.36, -5.24, bluestoneMat, 0.02);
  // Step 3 lower splash basin & pond lip (yTop = 0.27, z = -4.60)
  addBox(1.08, 0.27, 0.68, weirX, 0.135, -4.6, bluestoneDarkMat, 0.03);
  addBox(0.18, 0.38, 0.72, weirX - 0.5, 0.19, -4.6, bluestoneMat, 0.02);
  addBox(0.18, 0.38, 0.72, weirX + 0.5, 0.19, -4.6, bluestoneMat, 0.02);

  // Sculpted mossy rockery flanking the 3-step weir so it blends organically into the pond shore
  const weirSideRocks: Array<[number, number, number, number, number, number, boolean]> = [
    [15.22, 0.42, -5.94, 0.32, 0.46, 0.34, true],
    [16.48, 0.48, -5.86, 0.34, 0.52, 0.34, false],
    [15.16, 0.24, -5.12, 0.28, 0.28, 0.3, false],
    [16.54, 0.26, -5.08, 0.3, 0.32, 0.32, true],
    [15.26, 0.14, -4.32, 0.28, 0.22, 0.28, true],
    [16.44, 0.15, -4.34, 0.3, 0.22, 0.28, false],
  ];
  for (const [rx, ry, rz, sx, sy, sz, mossy] of weirSideRocks) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mossy ? mossRockMat : riverStoneMat);
    rock.position.set(rx, ry, rz);
    rock.scale.set(sx, sy, sz);
    rock.rotation.set(rx * 0.3, rz * 0.5, 0.1);
    rock.castShadow = false;
    rock.receiveShadow = true;
    staticGroup.add(rock);
  }

  // Cast-iron sluice valve pedestal mounted on the west cheek of Step 1/2 at (15.22, 0..1.04, -5.52)
  const valveBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.86, 8), ironMat);
  valveBase.position.set(15.22, 0.43, -5.52);
  valveBase.castShadow = false;
  valveBase.receiveShadow = true;
  const valveBonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 8), brassDarkMat);
  valveBonnet.position.set(15.22, 0.94, -5.52);
  valveBonnet.castShadow = false;
  const valveCrossPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 8), ironMat);
  valveCrossPipe.rotation.z = Math.PI * 0.5;
  valveCrossPipe.position.set(15.38, 0.72, -5.52);
  valveCrossPipe.castShadow = false;
  staticGroup.add(valveBase, valveBonnet, valveCrossPipe);

  // 3) East Pond Bank Mossy Stone Overflow Spillway Culvert ((16.76, 0.05, -2.6) -> (18.18, -0.20, -2.6))
  const spillZ = -2.6;
  // Carved bluestone trough floor & north/south side curbing
  addBox(1.26, 0.08, 0.52, 17.34, -0.02, spillZ, bluestoneDarkMat, 0.015);
  addBox(1.26, 0.18, 0.11, 17.34, 0.07, spillZ - 0.25, bluestoneMat, 0.02);
  addBox(1.26, 0.18, 0.11, 17.34, 0.07, spillZ + 0.25, bluestoneMat, 0.02);
  // Charming flat mossy stone footbridge slab spanning the narrow east shore path (x = 17.28)
  addBox(0.48, 0.07, 0.76, 17.28, 0.14, spillZ, flagstoneMat, 0.02);
  // Arched stone drain culvert portal at east estate perimeter (x = 17.92) + cliffside outflow spout (x = 18.16)
  addBox(0.24, 0.36, 0.14, 17.92, 0.16, spillZ - 0.24, bluestoneDarkMat, 0.02);
  addBox(0.24, 0.36, 0.14, 17.92, 0.16, spillZ + 0.24, bluestoneDarkMat, 0.02);
  addBox(0.28, 0.14, 0.66, 17.92, 0.36, spillZ, bluestoneMat, 0.025);
  addBox(0.36, 0.1, 0.38, 18.12, -0.14, spillZ, bluestoneDarkMat, 0.02);
  // Framing mossy boulders on east spillway bank
  for (const [ox, oy, oz] of [
    [16.82, 0.14, spillZ - 0.34],
    [16.84, 0.13, spillZ + 0.34],
    [17.94, 0.44, spillZ - 0.12],
  ] as [number, number, number][]) {
    const mRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), mossRockMat);
    mRock.scale.set(1.25, 0.62, 1.15);
    mRock.position.set(ox, oy, oz);
    mRock.castShadow = false;
    mRock.receiveShadow = true;
    staticGroup.add(mRock);
  }

  // 4) Dynamic Spring Cascade Water, Interactive Brass Sluice Wheel, Moss Clumps & Overflow Water (userData.noMerge = true!)
  const cascadeCanvas = document.createElement('canvas');
  cascadeCanvas.width = 128;
  cascadeCanvas.height = 256;
  const cCtx = cascadeCanvas.getContext('2d')!;
  const cGrad = cCtx.createLinearGradient(0, 0, 128, 0);
  cGrad.addColorStop(0, '#58cbd8');
  cGrad.addColorStop(0.28, '#8af0f5');
  cGrad.addColorStop(0.5, '#c6fbff');
  cGrad.addColorStop(0.72, '#86eef4');
  cGrad.addColorStop(1, '#58cbd8');
  cCtx.fillStyle = cGrad;
  cCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 28; i++) {
    const sx = (i * 29 + 9) % 128;
    const sy = (i * 47 + 11) % 256;
    const sh = 24 + (i % 4) * 14;
    cCtx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.54)' : 'rgba(204, 252, 255, 0.38)';
    cCtx.fillRect(sx, sy, 4 + (i % 5), sh);
    if (sy + sh > 256) cCtx.fillRect(sx, sy - 256, 4 + (i % 5), sh);
  }
  const springCascadeTex = ownShared(new THREE.CanvasTexture(cascadeCanvas));
  springCascadeTex.colorSpace = THREE.SRGBColorSpace;
  springCascadeTex.wrapS = THREE.RepeatWrapping;
  springCascadeTex.wrapT = THREE.RepeatWrapping;
  springCascadeTex.needsUpdate = true;

  const springCascadeMat = ownShared(
    new THREE.MeshLambertMaterial({
      map: springCascadeTex,
      color: 0xffffff,
      emissive: 0x3ec4d6,
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    })
  );
  springCascadeMat.userData.noDedupe = true;

  const springFoamMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xeaffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  springFoamMat.userData.noDedupe = true;

  const springDynamicGroup = new THREE.Group();
  springDynamicGroup.name = 'SafeHouseSpringDynamic';
  springDynamicGroup.userData.noMerge = true;
  root.add(springDynamicGroup);

  // Build 1 clean merged dynamic BufferGeometry for all 3 cascade tiers + pools + east overflow spillway (1 draw call!)
  const casPos: number[] = [];
  const casNorm: number[] = [];
  const casUv: number[] = [];
  const casIdx: number[] = [];
  const appendWaterStrip = (pts: THREE.Vector3[], width: number, uvScale = 1.1) => {
    const base = casPos.length / 3;
    let dist = 0;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i > 0) dist += p.distanceTo(pts[i - 1]);
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tang = new THREE.Vector3().subVectors(next, prev);
      const horiz = new THREE.Vector3(tang.x, 0, tang.z);
      if (horiz.lengthSq() < 1e-5) horiz.set(0, 0, 1);
      horiz.normalize();
      const side = new THREE.Vector3().crossVectors(horiz, up).normalize();
      const halfW = width * 0.5;
      const l = p.clone().addScaledVector(side, -halfW);
      const r = p.clone().addScaledVector(side, halfW);
      casPos.push(l.x, l.y, l.z, r.x, r.y, r.z);
      const segT = tang.lengthSq() > 1e-6 ? tang.clone().normalize() : new THREE.Vector3(0, 0, 1);
      const n = new THREE.Vector3().crossVectors(side, segT).normalize();
      if (n.y < 0) n.negate();
      casNorm.push(n.x, n.y, n.z, n.x, n.y, n.z);
      const v = -dist / uvScale;
      casUv.push(0, v, 1, v);
      if (i < pts.length - 1) {
        const b = base + i * 2;
        casIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
  };

  // Main 3-step cascading spring waterfall pouring cleanly from North Culvert into NE Koi Pond!
  appendWaterStrip(
    [
      new THREE.Vector3(weirX, 1.18, -6.26),
      new THREE.Vector3(weirX, 1.12, -6.04),
      new THREE.Vector3(weirX, 0.96, -5.94), // Drop onto Step 1
      new THREE.Vector3(weirX, 0.96, -5.58), // Step 1 pool
      new THREE.Vector3(weirX, 0.62, -5.46), // Drop onto Step 2
      new THREE.Vector3(weirX, 0.62, -4.96), // Step 2 pool
      new THREE.Vector3(weirX, 0.29, -4.84), // Drop onto Step 3
      new THREE.Vector3(weirX, 0.29, -4.3), // Step 3 spillway lip
      new THREE.Vector3(weirX, 0.04, -4.16), // Plunge into Koi Pond NE corner!
    ],
    0.58,
    0.95
  );

  // East pond bank overflow spillway ribbon draining out through east cliff perimeter!
  appendWaterStrip(
    [
      new THREE.Vector3(16.72, 0.036, spillZ),
      new THREE.Vector3(17.12, 0.03, spillZ),
      new THREE.Vector3(17.78, 0.015, spillZ),
      new THREE.Vector3(18.08, -0.08, spillZ),
      new THREE.Vector3(18.22, -0.22, spillZ),
      new THREE.Vector3(18.26, -0.52, spillZ),
    ],
    0.26,
    0.9
  );

  const springCascadeGeo = ownShared(new THREE.BufferGeometry());
  springCascadeGeo.setAttribute('position', new THREE.Float32BufferAttribute(casPos, 3));
  springCascadeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(casNorm, 3));
  springCascadeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(casUv, 2));
  springCascadeGeo.setIndex(casIdx);
  const springCascadeMesh = new THREE.Mesh(springCascadeGeo, springCascadeMat);
  springCascadeMesh.castShadow = false;
  springCascadeMesh.receiveShadow = false;
  springCascadeMesh.userData.noMerge = true;
  springDynamicGroup.add(springCascadeMesh);

  // Pulsing white-aqua plunge splash foam ring where the 3-step weir hits the Koi Pond!
  const springPlungeFoam = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.16, 0.42, 18)), springFoamMat);
  springPlungeFoam.rotation.x = -Math.PI * 0.5;
  springPlungeFoam.position.set(weirX, 0.042, -4.14);
  springPlungeFoam.castShadow = false;
  springPlungeFoam.userData.noMerge = true;
  springDynamicGroup.add(springPlungeFoam);

  // Interactive rotating Brass Sluice Valve Wheel + Status Jewel on west cheek (15.22, 1.08, -5.52)
  const sluiceWheelMount = new THREE.Group();
  sluiceWheelMount.position.set(15.22, 1.12, -5.52);
  sluiceWheelMount.rotation.set(0.32, -0.35, 0);
  sluiceWheelMount.userData.noMerge = true;

  const sluiceWheelSpin = new THREE.Group();
  const wheelRim = new THREE.Mesh(ownShared(new THREE.TorusGeometry(0.24, 0.036, 8, 16)), brassSluiceMat);
  const wheelSpoke1 = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 6)), brassDarkMat);
  const wheelSpoke2 = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 6)), brassDarkMat);
  wheelSpoke2.rotation.z = Math.PI * 0.5;
  const wheelHub = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8)), brassSluiceMat);
  wheelHub.rotation.x = Math.PI * 0.5;
  for (const part of [wheelRim, wheelSpoke1, wheelSpoke2, wheelHub]) {
    part.castShadow = false;
    part.receiveShadow = true;
  }
  sluiceWheelSpin.add(wheelRim, wheelSpoke1, wheelSpoke2, wheelHub);
  sluiceWheelMount.add(sluiceWheelSpin);

  const sluiceStatusGemMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0x8ef7ff,
      emissive: 0x35d6e6,
      emissiveIntensity: 0.55,
    })
  );
  sluiceStatusGemMat.userData.noDedupe = true;
  const sluiceStatusGem = new THREE.Mesh(ownShared(new THREE.OctahedronGeometry(0.075, 0)), sluiceStatusGemMat);
  sluiceStatusGem.position.set(15.22, 1.46, -5.52);
  sluiceStatusGem.castShadow = false;
  sluiceStatusGem.userData.noMerge = true;
  springDynamicGroup.add(sluiceWheelMount, sluiceStatusGem);

  // Cute removable olive moss tufts on the weir steps (visible when open & not yet cleared/maintained today!)
  const sluiceMossGroup = new THREE.Group();
  sluiceMossGroup.userData.noMerge = true;
  const weirMossMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x5c9648 }));
  const weirMossGeo = ownShared(new THREE.DodecahedronGeometry(0.11, 0));
  for (const [mx, my, mz] of [
    [weirX - 0.16, 0.99, -5.66],
    [weirX + 0.18, 0.66, -5.06],
    [weirX - 0.1, 0.34, -4.42],
  ] as [number, number, number][]) {
    const tuft = new THREE.Mesh(weirMossGeo, weirMossMat);
    tuft.position.set(mx, my, mz);
    tuft.scale.set(1.35, 0.62, 1.1);
    tuft.castShadow = false;
    sluiceMossGroup.add(tuft);
  }
  springDynamicGroup.add(sluiceMossGroup);

  // 5) Dynamic Waterfall Drift Treasure Node on Koi Pond surface at (15.15, 0.05, -1.65) (0 PointLights!)
  const driftBaseX = 15.15;
  const driftBaseY = 0.05;
  const driftBaseZ = -1.65;

  const pondDriftGroup = new THREE.Group();
  pondDriftGroup.name = 'SafeHousePondDrift';
  pondDriftGroup.position.set(driftBaseX, 0, driftBaseZ);
  pondDriftGroup.userData.noMerge = true;
  pondDriftGroup.visible = false;
  root.add(pondDriftGroup);

  const driftFloatPivot = new THREE.Group();
  driftFloatPivot.position.set(0, driftBaseY, 0);
  pondDriftGroup.add(driftFloatPivot);

  // Variant A: Charming matte-clay Glass Drift Bottle with rolled treasure map scroll & cork!
  const driftBottleGroup = new THREE.Group();
  const driftGlassMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xaef7f2,
      emissive: 0x48c4ba,
      emissiveIntensity: 0.28,
      transparent: true,
      opacity: 0.78,
    })
  );
  const driftScrollMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xfff2cc,
      emissive: 0xffcf66,
      emissiveIntensity: 0.25,
    })
  );
  const driftCorkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xb87c4b }));
  const driftGoldBandMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xffda66,
      emissive: 0xf5b336,
      emissiveIntensity: 0.35,
    })
  );

  const bottleTilt = new THREE.Group();
  bottleTilt.rotation.set(0.28, 0.4, 0.56);
  const bBody = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.13, 0.14, 0.34, 10)), driftGlassMat);
  bBody.position.y = 0.06;
  const bNeck = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.055, 0.095, 0.14, 8)), driftGlassMat);
  bNeck.position.y = 0.28;
  const bCork = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.052, 0.044, 0.09, 8)), driftCorkMat);
  bCork.position.y = 0.36;
  const bScroll = new THREE.Mesh(ownShared(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 8)), driftScrollMat);
  bScroll.position.y = 0.08;
  const bTwine = new THREE.Mesh(ownShared(new THREE.TorusGeometry(0.135, 0.02, 6, 12)), driftGoldBandMat);
  bTwine.rotation.x = Math.PI * 0.5;
  bTwine.position.y = 0.16;
  for (const part of [bBody, bNeck, bCork, bScroll, bTwine]) {
    part.castShadow = false;
  }
  bottleTilt.add(bBody, bNeck, bCork, bScroll, bTwine);
  driftBottleGroup.add(bottleTilt);
  driftFloatPivot.add(driftBottleGroup);

  // Variant B: Waterproof Matte-Clay Floating Supply Crate with brass bands & glowing clasp!
  const driftCrateGroup = new THREE.Group();
  const driftCrateWoodMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xc98c4f }));
  const driftCrateBody = new THREE.Mesh(ownShared(optimizeRoundedBox(0.42, 0.28, 0.34, 1, 0.035)), driftCrateWoodMat);
  driftCrateBody.position.y = 0.11;
  const driftCrateStrap1 = new THREE.Mesh(ownShared(optimizeRoundedBox(0.44, 0.05, 0.36, 1, 0.01)), driftGoldBandMat);
  driftCrateStrap1.position.y = 0.19;
  const driftCrateStrap2 = new THREE.Mesh(ownShared(optimizeRoundedBox(0.44, 0.05, 0.36, 1, 0.01)), driftGoldBandMat);
  driftCrateStrap2.position.y = 0.05;
  const driftCrateClasp = new THREE.Mesh(ownShared(optimizeRoundedBox(0.11, 0.09, 0.08, 1, 0.015)), driftScrollMat);
  driftCrateClasp.position.set(0, 0.18, 0.17);
  for (const part of [driftCrateBody, driftCrateStrap1, driftCrateStrap2, driftCrateClasp]) {
    part.castShadow = false;
  }
  driftCrateGroup.add(driftCrateBody, driftCrateStrap1, driftCrateStrap2, driftCrateClasp);
  driftCrateGroup.visible = false;
  driftFloatPivot.add(driftCrateGroup);

  // Pulsing warm-gold concentric water ripple rings around drift treasure node
  const driftRingOuterMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xffd954,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  driftRingOuterMat.userData.noDedupe = true;
  const driftRingInnerMat = ownShared(
    new THREE.MeshBasicMaterial({
      color: 0xfff3b5,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  driftRingInnerMat.userData.noDedupe = true;

  const driftRingOuter = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.24, 0.34, 24)), driftRingOuterMat);
  driftRingOuter.rotation.x = -Math.PI * 0.5;
  driftRingOuter.position.set(0, 0.044, 0);
  const driftRingInner = new THREE.Mesh(ownShared(new THREE.RingGeometry(0.16, 0.25, 20)), driftRingInnerMat);
  driftRingInner.rotation.x = -Math.PI * 0.5;
  driftRingInner.position.set(0, 0.046, 0);

  const driftSparkleMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xfff6c4,
      emissive: 0xffcc42,
      emissiveIntensity: 0.72,
    })
  );
  driftSparkleMat.userData.noDedupe = true;
  const driftSparkle = new THREE.Mesh(ownShared(new THREE.OctahedronGeometry(0.085, 0)), driftSparkleMat);
  driftSparkle.scale.set(0.82, 1.35, 0.82);
  driftSparkle.position.set(0, 0.58, 0);
  driftSparkle.castShadow = false;
  pondDriftGroup.add(driftRingOuter, driftRingInner, driftSparkle);

  // Decorative floating lily pads & pink lotus blossoms
  const lilySpecs: [number, number, number, boolean][] = [
    [14.1, -3.35, 0.26, true],
    [14.55, -3.55, 0.2, false],
    [15.65, -1.15, 0.28, true],
    [15.25, -0.85, 0.19, false],
    [13.95, -0.75, 0.22, false],
  ];
  for (const [lx, lz, rad, hasLotus] of lilySpecs) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.016, 10), leafBrightMat);
    pad.position.set(lx, 0.039, lz);
    staticGroup.add(pad);
    if (hasLotus) {
      const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.1, 6), blossomPinkMat);
      lotus.position.set(lx, 0.088, lz);
      lotus.rotation.x = Math.PI;
      staticGroup.add(lotus);
    }
  }

  // Decorative Bamboo Water Spout (Shishi-odoshi) on NE rocks (x = 16.3, z = -3.85)
  const bambooPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 6), bambooMat);
  bambooPost.position.set(16.38, 0.36, -3.95);
  const bambooPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.78, 6), bambooMat);
  bambooPipe.position.set(16.12, 0.56, -3.72);
  bambooPipe.rotation.set(0.32, 0.65, 1.22);
  const spoutStream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.032, 0.44, 6),
    new THREE.MeshLambertMaterial({ color: 0xdbfaff, emissive: 0x8ae8f2, emissiveIntensity: 0.3, transparent: true, opacity: 0.78 })
  );
  spoutStream.position.set(15.86, 0.26, -3.5);
  staticGroup.add(bambooPost, bambooPipe, spoutStream);

  // Timber Waterside Fishing Deck Stub on west shore (x ∈ [11.65, 13.05], z ∈ [-2.75, -1.25], y = 0.08)
  for (const [px, pz] of [
    [11.75, -2.65],
    [12.95, -2.65],
    [11.75, -1.35],
    [12.95, -1.35],
  ]) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.26, 6), darkTimberMat);
    pile.position.set(px, 0.02, pz);
    staticGroup.add(pile);
  }
  // Weathered cedar deck planks
  for (let i = 0; i < 6; i++) {
    const plankX = 11.78 + i * 0.23;
    addBox(0.2, 0.07, 1.54, plankX, 0.065, -2.0, i % 2 === 0 ? timberMat : darkTimberMat, 0.01);
  }
  // Short timber mooring bollards on fishing deck outer corners + cute tackle crate
  for (const bz of [-2.68, -1.32]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.34, 7), darkTimberMat);
    bollard.position.set(12.96, 0.24, bz);
    staticGroup.add(bollard);
  }
  // Small glowing deck lantern on north bollard
  const deckLantern = new THREE.Mesh(new THREE.SphereGeometry(0.065, 7, 6), gardenLampMat);
  deckLantern.position.set(12.96, 0.44, -2.68);
  staticGroup.add(deckLantern);
  addSnow(1.34, 0.05, 0.36, 12.35, 0.12, -2.58);

  // --- B. Phase 3 Dynamic 6-Slot Bonsai & Flower Garden Terrace (x ∈ [+12.4, +16.9], z ∈ [+1.5, +5.2]) ---
  // Zen gravel garden terrace pad
  addBox(4.5, 0.024, 3.75, 14.65, 0.012, 3.35, gravelMat, 0.015);
  // Subtle stone edging border around terrace
  addBox(4.58, 0.07, 0.1, 14.65, 0.035, 1.48, graniteMat, 0.015);
  addBox(4.58, 0.07, 0.1, 14.65, 0.035, 5.22, graniteMat, 0.015);
  addBox(0.1, 0.07, 3.78, 16.9, 0.035, 3.35, graniteMat, 0.015);

  // Stepped Timber Bonsai Display Rack (x = 16.05, z = 3.35, facing west!)
  const rackX = 16.05;
  const rackZ = 3.35;
  // 3 stepped cedar shelves
  addBox(0.46, 0.07, 2.65, rackX - 0.36, 0.36, rackZ, timberMat, 0.015);
  addBox(0.46, 0.07, 2.65, rackX, 0.72, rackZ, timberMat, 0.015);
  addBox(0.46, 0.07, 2.65, rackX + 0.36, 1.08, rackZ, timberMat, 0.015);
  // Vertical support frames
  for (const rz of [rackZ - 1.18, rackZ, rackZ + 1.18]) {
    addBox(0.08, 0.38, 0.08, rackX - 0.36, 0.19, rz, darkTimberMat, 0.01);
    addBox(0.08, 0.74, 0.08, rackX, 0.37, rz, darkTimberMat, 0.01);
    addBox(0.08, 1.1, 0.08, rackX + 0.36, 0.55, rz, darkTimberMat, 0.01);
  }

  // Two Stone-Bordered Flowerbeds (north & south of bench) — plants rendered dynamically via syncGardenSlots()!
  const flowerBeds: [number, number][] = [
    [14.1, 2.08],
    [14.1, 4.62],
  ];
  flowerBeds.forEach(([fx, fz]) => {
    addBox(2.2, 0.18, 0.84, fx, 0.09, fz, graniteMat, 0.025);
    addBox(1.96, 0.14, 0.62, fx, 0.13, fz, soilMat, 0.015);
    addSnow(1.94, 0.06, 0.6, fx, 0.22, fz);
  });

  // Shared materials & primitives for the 6 dynamic bonsai/flower slots (MeshLambertMaterial, castShadow = false, ZERO PointLights!)
  const gardenSoilDryMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x5c3e29 }));
  gardenSoilDryMat.userData.noDedupe = true;
  const gardenSoilWetMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x2f1f14 }));
  gardenSoilWetMat.userData.noDedupe = true;

  const gardenBarkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x5a3924 }));
  const gardenBarkDarkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x42291a }));
  const gardenLeafDeepMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x2f7c46 }));
  const gardenLeafBrightMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x56b858 }));
  const sakuraPinkMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xf79bc1 }));
  const sakuraSoftMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xffcfe4 }));
  const sunflowerStemMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x3b8f42 }));
  const sunflowerLeafMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x4fb352 }));
  const sunflowerPetalMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xffd147 }));
  const sunflowerAmberMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xeba11c }));
  const sunflowerCoreMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x4e2d18 }));
  const mapleCrimsonMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xe85d43 }));
  const mapleSunlitMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xff8152 }));
  const mapleDeepMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xb83524 }));
  const succulentJadeMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x6ee09c }));
  const succulentOuterMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x49bf7d }));
  const succulentDewMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xb4fad1 }));
  const succulentTipMat = ownShared(new THREE.MeshLambertMaterial({ color: 0xf0a698 }));
  const orchidLeafMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x25695b }));
  const orchidStemMat = ownShared(new THREE.MeshLambertMaterial({ color: 0x35826c }));

  // Soft bioluminescent Moon Orchid materials (subtle pastel glow in day, gentle lantern glow in Blackout / Blood Moon — ZERO PointLights!)
  const moonOrchidPetalMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xdcf7f5,
      emissive: 0x8ee6de,
      emissiveIntensity: 0.48,
    })
  );
  moonOrchidPetalMat.userData.noDedupe = true;
  const moonOrchidHeartMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xeadcf7,
      emissive: 0xb494e8,
      emissiveIntensity: 0.45,
    })
  );
  moonOrchidHeartMat.userData.noDedupe = true;

  // Shimmering petal/sparkle indicator material for blooming Stage 3 slots
  const bloomSparkleMat = ownShared(
    new THREE.MeshLambertMaterial({
      color: 0xfff5d4,
      emissive: 0xffc6e0,
      emissiveIntensity: 0.42,
    })
  );
  bloomSparkleMat.userData.noDedupe = true;

  const gardenPotSoilGeo = ownShared(new THREE.BoxGeometry(0.32, 0.032, 0.28));
  const gardenBedSoilSmallGeo = ownShared(new THREE.CylinderGeometry(0.31, 0.35, 0.045, 10));
  const gardenBedSoilWideGeo = ownShared(new THREE.CylinderGeometry(0.42, 0.46, 0.045, 10));
  const gardenStemThinGeo = ownShared(new THREE.CylinderGeometry(0.014, 0.02, 0.16, 5));
  const gardenTrunkSegGeo = ownShared(new THREE.CylinderGeometry(0.024, 0.038, 0.22, 6));
  const gardenBranchGeo = ownShared(new THREE.CylinderGeometry(0.014, 0.022, 0.18, 5));
  const gardenCloudGeo = ownShared(new THREE.DodecahedronGeometry(0.135, 0));
  const gardenLeafFlatGeo = ownShared(new THREE.SphereGeometry(0.078, 6, 5));
  const gardenPetalGeo = ownShared(new THREE.SphereGeometry(0.048, 6, 4));
  const gardenDiskGeo = ownShared(new THREE.CylinderGeometry(0.095, 0.095, 0.036, 10));
  const gardenSuccPetalGeo = ownShared(new THREE.ConeGeometry(0.045, 0.11, 5));
  const gardenSparkleGeo = ownShared(new THREE.OctahedronGeometry(0.048, 0));

  const rackSlotHitGeo = ownShared(new THREE.BoxGeometry(0.52, 0.72, 0.56));
  const bedSlotSmallHitGeo = ownShared(new THREE.BoxGeometry(0.94, 0.86, 0.84));
  const bedSlotWideHitGeo = ownShared(new THREE.BoxGeometry(1.52, 0.88, 0.88));

  interface GardenSlotVisual {
    id: string;
    index: number;
    kind: 'rack' | 'bed';
    soilMesh: THREE.Mesh;
    plantPivot: THREE.Group;
    plantGroup: THREE.Group;
    bloomSparkle: THREE.Group;
    hitbox: THREE.Mesh;
    lastFullSig: string;
    lastPlantSig: string;
    stage: 0 | 1 | 2 | 3;
    speciesId: GardenSpeciesId | null;
    bouncePhase: number;
    sparkleBaseY: number;
  }

  const gardenSlotVisuals = new Map<string, GardenSlotVisual>();
  const gardenSlotHitboxes = new Map<string, THREE.Mesh>();

  const gardenDynamicGroup = new THREE.Group();
  gardenDynamicGroup.name = 'SafeHouseGardenDynamic';
  gardenDynamicGroup.userData.noMerge = true;
  root.add(gardenDynamicGroup);

  for (const def of GARDEN_SLOT_DEFS) {
    const gx = def.worldX;
    const gy = def.worldY;
    const gz = def.worldZ;

    let soilMesh: THREE.Mesh;
    let plantAnchorY: number;
    let hitbox: THREE.Mesh;

    if (def.kind === 'rack') {
      // Static decorative ceramic/clay bonsai pot + thin rim seated cleanly on cedar shelf
      const potMat = def.index % 2 === 0 ? ceramicPotMat : clayPotMat;
      const potBody = new THREE.Mesh(optimizeRoundedBox(0.38, 0.115, 0.34, 1, 0.02), potMat);
      potBody.position.set(gx, gy + 0.058, gz);
      potBody.castShadow = false;
      potBody.receiveShadow = true;
      const potRim = new THREE.Mesh(optimizeRoundedBox(0.42, 0.026, 0.38, 1, 0.01), potMat);
      potRim.position.set(gx, gy + 0.116, gz);
      potRim.castShadow = false;
      potRim.receiveShadow = true;
      staticGroup.add(potBody, potRim);

      soilMesh = new THREE.Mesh(gardenPotSoilGeo, gardenSoilDryMat);
      soilMesh.position.set(gx, gy + 0.122, gz);
      soilMesh.castShadow = false;
      soilMesh.receiveShadow = true;
      soilMesh.userData.noMerge = true;

      plantAnchorY = gy + 0.132;

      hitbox = new THREE.Mesh(rackSlotHitGeo, invisibleHitMat);
      hitbox.position.set(gx, gy + 0.36, gz);
    } else {
      const isSouthMain = def.id === 'garden_5';
      soilMesh = new THREE.Mesh(
        isSouthMain ? gardenBedSoilWideGeo : gardenBedSoilSmallGeo,
        gardenSoilDryMat
      );
      soilMesh.position.set(gx, gy + 0.018, gz);
      soilMesh.castShadow = false;
      soilMesh.receiveShadow = true;
      soilMesh.userData.noMerge = true;

      plantAnchorY = gy + 0.036;

      hitbox = new THREE.Mesh(isSouthMain ? bedSlotWideHitGeo : bedSlotSmallHitGeo, invisibleHitMat);
      hitbox.position.set(gx, gy + 0.44, gz);
    }

    hitbox.name = `garden_slot_hitbox_${def.id}`;
    hitbox.castShadow = false;
    hitbox.receiveShadow = false;
    hitbox.userData.noMerge = true;

    const plantPivot = new THREE.Group();
    plantPivot.position.set(gx, plantAnchorY, gz);
    plantPivot.userData.noMerge = true;

    const plantGroup = new THREE.Group();
    plantGroup.name = `garden_plant_${def.id}`;
    plantPivot.add(plantGroup);

    // Gentle shimmering floating petal/sparkle pair above blooming Stage 3 plants
    const bloomSparkle = new THREE.Group();
    const sparkleBaseY = plantAnchorY + (def.kind === 'rack' ? 0.56 : 0.68);
    bloomSparkle.position.set(gx, sparkleBaseY, gz);
    bloomSparkle.visible = false;
    bloomSparkle.userData.noMerge = true;

    const sp1 = new THREE.Mesh(gardenSparkleGeo, bloomSparkleMat);
    sp1.position.set(0.14, 0.04, 0.08);
    sp1.scale.set(0.85, 1.35, 0.85);
    sp1.castShadow = false;
    const sp2 = new THREE.Mesh(gardenSparkleGeo, bloomSparkleMat);
    sp2.position.set(-0.13, -0.02, -0.09);
    sp2.scale.set(0.68, 1.1, 0.68);
    sp2.castShadow = false;
    bloomSparkle.add(sp1, sp2);

    gardenDynamicGroup.add(soilMesh, plantPivot, bloomSparkle, hitbox);
    gardenSlotHitboxes.set(def.id, hitbox);
    gardenSlotVisuals.set(def.id, {
      id: def.id,
      index: def.index,
      kind: def.kind,
      soilMesh,
      plantPivot,
      plantGroup,
      bloomSparkle,
      hitbox,
      lastFullSig: '__init__',
      lastPlantSig: '__init__',
      stage: 0,
      speciesId: null,
      bouncePhase: 0,
      sparkleBaseY,
    });
  }

  const addGardenPart = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rx = 0,
    ry = 0,
    rz = 0
  ): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (sx !== 1 || sy !== 1 || sz !== 1) m.scale.set(sx, sy, sz);
    if (rx !== 0 || ry !== 0 || rz !== 0) m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    parent.add(m);
  };

  const rebuildGardenPlantGroup = (
    plantGroup: THREE.Group,
    speciesId: GardenSpeciesId | null,
    stage: 0 | 1 | 2 | 3,
    kind: 'rack' | 'bed',
    slotIndex: number
  ): void => {
    disposeSceneChildren(plantGroup);
    if (!speciesId || stage === 0) return;

    const sc = kind === 'bed' ? 1.18 : 0.96;

    if (stage === 1) {
      // Stage 1 (幼苗): tender green shoot (or baby jade rosette for succulent)
      if (speciesId === 'succulent_jade') {
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2 + slotIndex * 0.4;
          addGardenPart(
            plantGroup,
            gardenSuccPetalGeo,
            p % 2 === 0 ? succulentJadeMat : succulentOuterMat,
            Math.cos(ang) * 0.045 * sc,
            0.045 * sc,
            Math.sin(ang) * 0.045 * sc,
            0.78 * sc,
            0.68 * sc,
            0.78 * sc,
            Math.sin(ang) * 0.55,
            0,
            -Math.cos(ang) * 0.55
          );
        }
      } else {
        const isWoody = speciesId === 'sakura_bonsai' || speciesId === 'red_maple';
        addGardenPart(
          plantGroup,
          gardenStemThinGeo,
          isWoody ? gardenBarkMat : sproutStemMat,
          0,
          0.07 * sc,
          0,
          sc,
          0.85 * sc,
          sc,
          0,
          0,
          isWoody ? 0.14 : 0
        );
        const yaw = slotIndex * 0.9;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const leafMat =
          speciesId === 'moon_orchid'
            ? orchidLeafMat
            : speciesId === 'red_maple'
              ? mapleSunlitMat
              : sproutLeafMat;
        addGardenPart(
          plantGroup,
          gardenLeafFlatGeo,
          leafMat,
          c * 0.055 * sc,
          0.135 * sc,
          s * 0.055 * sc,
          1.1 * sc,
          0.42 * sc,
          0.72 * sc,
          0,
          -yaw,
          -0.25
        );
        addGardenPart(
          plantGroup,
          gardenLeafFlatGeo,
          leafMat,
          -c * 0.052 * sc,
          0.125 * sc,
          -s * 0.052 * sc,
          1.05 * sc,
          0.42 * sc,
          0.72 * sc,
          0,
          -yaw,
          0.25
        );
      }
      mergeStaticSubtree(plantGroup);
      return;
    }

    if (stage === 2) {
      // Stage 2 (含苞): sculpted miniature trunk/stems with budding foliage & species-tinted buds
      if (speciesId === 'sakura_bonsai' || speciesId === 'red_maple') {
        const budMat = speciesId === 'sakura_bonsai' ? sakuraPinkMat : mapleCrimsonMat;
        addGardenPart(plantGroup, gardenTrunkSegGeo, gardenBarkMat, 0, 0.1 * sc, 0, 0.9 * sc, sc, 0.9 * sc, 0.08, 0, 0.22);
        addGardenPart(plantGroup, gardenBranchGeo, gardenBarkDarkMat, -0.05 * sc, 0.22 * sc, 0.02 * sc, 0.85 * sc, 0.85 * sc, 0.85 * sc, -0.1, 0, -0.35);
        addGardenPart(plantGroup, gardenCloudGeo, gardenLeafDeepMat, -0.06 * sc, 0.29 * sc, 0.02 * sc, 1.0 * sc, 0.65 * sc, 0.92 * sc);
        addGardenPart(plantGroup, gardenCloudGeo, gardenLeafBrightMat, 0.07 * sc, 0.24 * sc, -0.03 * sc, 0.72 * sc, 0.58 * sc, 0.72 * sc);
        // Tiny colored buds hinting at upcoming bloom
        addGardenPart(plantGroup, gardenPetalGeo, budMat, -0.11 * sc, 0.34 * sc, 0.06 * sc, 0.9 * sc, 0.9 * sc, 0.9 * sc);
        addGardenPart(plantGroup, gardenPetalGeo, budMat, 0.08 * sc, 0.29 * sc, -0.05 * sc, 0.85 * sc, 0.85 * sc, 0.85 * sc);
      } else if (speciesId === 'sunflower') {
        addGardenPart(plantGroup, gardenStemThinGeo, sunflowerStemMat, 0, 0.16 * sc, 0, 1.25 * sc, 2.0 * sc, 1.25 * sc);
        addGardenPart(plantGroup, gardenLeafFlatGeo, sunflowerLeafMat, 0.08 * sc, 0.14 * sc, 0.04 * sc, 1.25 * sc, 0.38 * sc, 0.85 * sc, 0.2, 0.3, -0.3);
        addGardenPart(plantGroup, gardenLeafFlatGeo, sunflowerLeafMat, -0.08 * sc, 0.2 * sc, -0.03 * sc, 1.15 * sc, 0.38 * sc, 0.82 * sc, -0.15, -0.4, 0.32);
        addGardenPart(plantGroup, gardenCloudGeo, sunflowerPetalMat, 0, 0.34 * sc, 0, 0.68 * sc, 0.62 * sc, 0.68 * sc);
      } else if (speciesId === 'succulent_jade') {
        for (let p = 0; p < 6; p++) {
          const ang = (p / 6) * Math.PI * 2;
          addGardenPart(
            plantGroup,
            gardenSuccPetalGeo,
            succulentOuterMat,
            Math.cos(ang) * 0.085 * sc,
            0.055 * sc,
            Math.sin(ang) * 0.085 * sc,
            1.1 * sc,
            0.88 * sc,
            1.1 * sc,
            Math.sin(ang) * 0.72,
            0,
            -Math.cos(ang) * 0.72
          );
        }
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2 + 0.35;
          addGardenPart(
            plantGroup,
            gardenSuccPetalGeo,
            succulentJadeMat,
            Math.cos(ang) * 0.042 * sc,
            0.088 * sc,
            Math.sin(ang) * 0.042 * sc,
            0.85 * sc,
            0.78 * sc,
            0.85 * sc,
            Math.sin(ang) * 0.38,
            0,
            -Math.cos(ang) * 0.38
          );
        }
      } else {
        // moon_orchid budding: glossy basal leaves + arching stem with glowing cyan buds
        for (let l = 0; l < 3; l++) {
          const ang = (l / 3) * Math.PI * 2 + 0.4;
          addGardenPart(
            plantGroup,
            gardenLeafFlatGeo,
            orchidLeafMat,
            Math.cos(ang) * 0.08 * sc,
            0.06 * sc,
            Math.sin(ang) * 0.08 * sc,
            1.35 * sc,
            0.3 * sc,
            0.65 * sc,
            Math.sin(ang) * 0.35,
            -ang,
            -Math.cos(ang) * 0.35
          );
        }
        addGardenPart(plantGroup, gardenStemThinGeo, orchidStemMat, -0.02 * sc, 0.16 * sc, 0, 0.8 * sc, 2.0 * sc, 0.8 * sc, 0.1, 0, 0.24);
        addGardenPart(plantGroup, gardenPetalGeo, moonOrchidPetalMat, -0.06 * sc, 0.31 * sc, 0.02 * sc, 0.9 * sc, 1.15 * sc, 0.9 * sc);
        addGardenPart(plantGroup, gardenPetalGeo, moonOrchidHeartMat, -0.03 * sc, 0.24 * sc, -0.02 * sc, 0.75 * sc, 0.95 * sc, 0.75 * sc);
      }
      mergeStaticSubtree(plantGroup);
      return;
    }

    // ==================== STAGE 3 (盛放 BLOOMING): 5 ICONIC 3D SPECIES SILHOUETTES ====================
    if (speciesId === 'sakura_bonsai') {
      // Gnarled dark-wood bonsai trunk crowned with lush pink sakura blossom clouds (0xf79bc1)
      addGardenPart(plantGroup, gardenTrunkSegGeo, gardenBarkDarkMat, 0.02 * sc, 0.1 * sc, 0, 1.25 * sc, 1.05 * sc, 1.2 * sc, 0.08, 0, 0.34);
      addGardenPart(plantGroup, gardenTrunkSegGeo, gardenBarkMat, -0.04 * sc, 0.24 * sc, 0.02 * sc, 0.95 * sc, 1.05 * sc, 0.95 * sc, -0.1, 0, -0.32);
      addGardenPart(plantGroup, gardenBranchGeo, gardenBarkMat, 0.07 * sc, 0.26 * sc, -0.04 * sc, 0.9 * sc, 1.05 * sc, 0.9 * sc, -0.18, 0, -0.68);
      addGardenPart(plantGroup, gardenBranchGeo, gardenBarkDarkMat, -0.09 * sc, 0.34 * sc, 0.04 * sc, 0.82 * sc, 0.92 * sc, 0.82 * sc, 0.14, 0, 0.58);

      // Lush layered sakura pink clouds + sunlit soft-pink highlights
      addGardenPart(plantGroup, gardenCloudGeo, sakuraPinkMat, -0.06 * sc, 0.43 * sc, 0.02 * sc, 1.48 * sc, 0.84 * sc, 1.32 * sc, 0, 0.4, 0);
      addGardenPart(plantGroup, gardenCloudGeo, sakuraSoftMat, -0.09 * sc, 0.49 * sc, 0.06 * sc, 1.02 * sc, 0.68 * sc, 0.98 * sc, 0, 1.1, 0);
      addGardenPart(plantGroup, gardenCloudGeo, sakuraPinkMat, 0.14 * sc, 0.35 * sc, -0.05 * sc, 1.18 * sc, 0.74 * sc, 1.08 * sc, 0, 0.9, 0);
      addGardenPart(plantGroup, gardenCloudGeo, sakuraSoftMat, 0.16 * sc, 0.4 * sc, -0.02 * sc, 0.78 * sc, 0.56 * sc, 0.78 * sc, 0, 1.7, 0);
      addGardenPart(plantGroup, gardenCloudGeo, sakuraPinkMat, -0.16 * sc, 0.37 * sc, 0.09 * sc, 0.96 * sc, 0.66 * sc, 0.94 * sc, 0, 2.2, 0);

      // Fallen sakura petals resting gently on soil
      addGardenPart(plantGroup, gardenPetalGeo, sakuraSoftMat, 0.11 * sc, 0.014, 0.08 * sc, 0.65, 0.25, 0.65);
      addGardenPart(plantGroup, gardenPetalGeo, sakuraPinkMat, -0.09 * sc, 0.014, -0.07 * sc, 0.58, 0.25, 0.58);
    } else if (speciesId === 'sunflower') {
      // Tall leafy stalks crowned with bright golden sunflower ray disks (0xffd147) + dark brown seed center
      const stalks: Array<[number, number, number, number]> =
        kind === 'bed'
          ? [
              [0, 0, 0.54, 1.05],
              [-0.17, 0.08, 0.43, 0.84],
              [0.18, -0.07, 0.46, 0.88],
            ]
          : [
              [-0.04, 0.01, 0.47, 0.96],
              [0.1, -0.05, 0.37, 0.76],
            ];

      for (const [sx, sz, h, headScale] of stalks) {
        const hs = headScale * sc;
        const height = h * sc;
        addGardenPart(plantGroup, gardenStemThinGeo, sunflowerStemMat, sx * sc, height * 0.5, sz * sc, 1.35 * sc, height / 0.16, 1.35 * sc);
        // Broad leafy pairs along stalk
        addGardenPart(
          plantGroup,
          gardenLeafFlatGeo,
          sunflowerLeafMat,
          (sx + 0.085) * sc,
          height * 0.42,
          (sz + 0.03) * sc,
          1.35 * hs,
          0.36 * hs,
          0.88 * hs,
          0.2,
          0.35,
          -0.36
        );
        addGardenPart(
          plantGroup,
          gardenLeafFlatGeo,
          sunflowerLeafMat,
          (sx - 0.085) * sc,
          height * 0.58,
          (sz - 0.025) * sc,
          1.28 * hs,
          0.36 * hs,
          0.84 * hs,
          -0.18,
          -0.4,
          0.36
        );

        // Sunflower blossom tilted toward SW camera (-X, +Z) so golden disk gleams brightly!
        const headGroup = new THREE.Group();
        headGroup.position.set(sx * sc, height + 0.03 * hs, sz * sc);
        headGroup.rotation.set(0.45, -0.68, 0.15);

        const core = new THREE.Mesh(gardenDiskGeo, sunflowerCoreMat);
        core.rotation.x = Math.PI / 2;
        core.scale.set(0.88 * hs, 0.95 * hs, 0.88 * hs);
        core.castShadow = false;
        headGroup.add(core);

        const innerRing = new THREE.Mesh(gardenDiskGeo, sunflowerAmberMat);
        innerRing.rotation.x = Math.PI / 2;
        innerRing.position.z = -0.012 * hs;
        innerRing.scale.set(1.12 * hs, 0.65 * hs, 1.12 * hs);
        innerRing.castShadow = false;
        headGroup.add(innerRing);

        for (let r = 0; r < 9; r++) {
          const ang = (r / 9) * Math.PI * 2;
          const ray = new THREE.Mesh(gardenPetalGeo, sunflowerPetalMat);
          ray.position.set(Math.cos(ang) * 0.125 * hs, Math.sin(ang) * 0.125 * hs, -0.008 * hs);
          ray.rotation.z = ang;
          ray.scale.set(1.48 * hs, 0.72 * hs, 0.34 * hs);
          ray.castShadow = false;
          headGroup.add(ray);
        }

        plantGroup.add(headGroup);
      }
    } else if (speciesId === 'red_maple') {
      // Sculpted zen trunk crowned with tiered fiery crimson maple foliage pads (0xe85d43)
      addGardenPart(plantGroup, gardenTrunkSegGeo, gardenBarkDarkMat, -0.02 * sc, 0.1 * sc, 0, 1.3 * sc, 1.05 * sc, 1.25 * sc, -0.06, 0, -0.34);
      addGardenPart(plantGroup, gardenTrunkSegGeo, gardenBarkMat, 0.04 * sc, 0.25 * sc, 0, 0.98 * sc, 1.12 * sc, 0.98 * sc, 0.08, 0, 0.28);
      addGardenPart(plantGroup, gardenBranchGeo, gardenBarkMat, -0.08 * sc, 0.28 * sc, 0.03 * sc, 0.85 * sc, 1.1 * sc, 0.85 * sc, 0.12, 0, 0.76);
      addGardenPart(plantGroup, gardenBranchGeo, gardenBarkDarkMat, 0.1 * sc, 0.21 * sc, -0.03 * sc, 0.85 * sc, 0.95 * sc, 0.85 * sc, -0.1, 0, -0.78);

      // Tiered flat crimson maple pads (low-right, mid-left, dramatic apex crown)
      addGardenPart(plantGroup, gardenCloudGeo, mapleDeepMat, 0.16 * sc, 0.26 * sc, -0.04 * sc, 1.22 * sc, 0.48 * sc, 1.05 * sc, 0, 0.5, 0);
      addGardenPart(plantGroup, gardenCloudGeo, mapleCrimsonMat, 0.17 * sc, 0.3 * sc, -0.03 * sc, 0.96 * sc, 0.42 * sc, 0.88 * sc, 0, 1.2, 0);

      addGardenPart(plantGroup, gardenCloudGeo, mapleCrimsonMat, -0.15 * sc, 0.35 * sc, 0.05 * sc, 1.28 * sc, 0.5 * sc, 1.1 * sc, 0, 0.8, 0);
      addGardenPart(plantGroup, gardenCloudGeo, mapleSunlitMat, -0.15 * sc, 0.39 * sc, 0.06 * sc, 0.92 * sc, 0.38 * sc, 0.84 * sc, 0, 1.9, 0);

      addGardenPart(plantGroup, gardenCloudGeo, mapleCrimsonMat, 0.01 * sc, 0.46 * sc, 0, 1.52 * sc, 0.54 * sc, 1.28 * sc, 0, 0.3, 0);
      addGardenPart(plantGroup, gardenCloudGeo, mapleSunlitMat, 0.02 * sc, 0.51 * sc, 0.02 * sc, 1.08 * sc, 0.42 * sc, 0.96 * sc, 0, 1.5, 0);
    } else if (speciesId === 'succulent_jade') {
      // Plump geometric jade-green succulent rosette cluster (0x6ee09c) + cute side baby rosettes
      const buildRosette = (rx: number, ry: number, rz: number, rScale: number) => {
        // Outer fleshy petal ring
        for (let p = 0; p < 7; p++) {
          const ang = (p / 7) * Math.PI * 2 + rx * 4;
          addGardenPart(
            plantGroup,
            gardenSuccPetalGeo,
            succulentOuterMat,
            rx + Math.cos(ang) * 0.115 * rScale,
            ry + 0.055 * rScale,
            rz + Math.sin(ang) * 0.115 * rScale,
            1.28 * rScale,
            1.02 * rScale,
            1.28 * rScale,
            Math.sin(ang) * 0.84,
            0,
            -Math.cos(ang) * 0.84
          );
        }
        // Mid jade petal ring
        for (let p = 0; p < 6; p++) {
          const ang = (p / 6) * Math.PI * 2 + 0.35 + rz * 3;
          addGardenPart(
            plantGroup,
            gardenSuccPetalGeo,
            succulentJadeMat,
            rx + Math.cos(ang) * 0.068 * rScale,
            ry + 0.095 * rScale,
            rz + Math.sin(ang) * 0.068 * rScale,
            1.1 * rScale,
            0.92 * rScale,
            1.1 * rScale,
            Math.sin(ang) * 0.52,
            0,
            -Math.cos(ang) * 0.52
          );
        }
        // Dew-jade plump center crown + tiny blush tip
        addGardenPart(
          plantGroup,
          gardenPetalGeo,
          succulentDewMat,
          rx,
          ry + 0.125 * rScale,
          rz,
          1.15 * rScale,
          1.05 * rScale,
          1.15 * rScale
        );
        addGardenPart(
          plantGroup,
          gardenPetalGeo,
          succulentTipMat,
          rx,
          ry + 0.155 * rScale,
          rz,
          0.52 * rScale,
          0.45 * rScale,
          0.52 * rScale
        );
      };

      buildRosette(0, 0, 0, 1.08 * sc);
      buildRosette(-0.14 * sc, -0.01, 0.1 * sc, 0.62 * sc);
      buildRosette(0.14 * sc, -0.01, -0.08 * sc, 0.58 * sc);
      if (kind === 'bed') {
        buildRosette(0.11 * sc, -0.01, 0.13 * sc, 0.54 * sc);
      }
    } else {
      // moon_orchid: slender arched stalks bearing glowing emissive cyan-violet orchid blooms (ZERO PointLights!)
      for (let l = 0; l < 5; l++) {
        const ang = (l / 5) * Math.PI * 2 + 0.25;
        addGardenPart(
          plantGroup,
          gardenLeafFlatGeo,
          orchidLeafMat,
          Math.cos(ang) * 0.105 * sc,
          0.055 * sc,
          Math.sin(ang) * 0.105 * sc,
          1.55 * sc,
          0.28 * sc,
          0.66 * sc,
          Math.sin(ang) * 0.42,
          -ang,
          -Math.cos(ang) * 0.42
        );
      }

      const archAngles = kind === 'bed' ? [-0.6, 1.55, 3.65] : [-0.45, 2.35];
      archAngles.forEach((az, idx) => {
        const dirX = Math.cos(az);
        const dirZ = Math.sin(az);
        const hMult = (idx === 0 ? 1.08 : 0.94) * sc;

        // Lower ascending stem segment
        addGardenPart(
          plantGroup,
          gardenStemThinGeo,
          orchidStemMat,
          dirX * 0.03 * hMult,
          0.16 * hMult,
          dirZ * 0.03 * hMult,
          0.75 * sc,
          2.05 * hMult,
          0.75 * sc,
          dirZ * 0.22,
          0,
          -dirX * 0.22
        );
        // Upper gracefully arching stem segment
        addGardenPart(
          plantGroup,
          gardenStemThinGeo,
          orchidStemMat,
          dirX * 0.115 * hMult,
          0.37 * hMult,
          dirZ * 0.115 * hMult,
          0.65 * sc,
          1.45 * hMult,
          0.65 * sc,
          dirZ * 0.62,
          0,
          -dirX * 0.62
        );

        // 3 cascading luminous cyan-violet orchid blooms per arched stem
        const bloomOffsets: Array<[number, number, number]> = [
          [0.09, 0.34, 0.92],
          [0.165, 0.43, 1.04],
          [0.215, 0.36, 0.85],
        ];
        for (const [rOut, yOut, bScale] of bloomOffsets) {
          const bx = dirX * rOut * hMult;
          const by = yOut * hMult;
          const bz = dirZ * rOut * hMult;
          const bs = bScale * sc;

          // 3 star-shaped cyan glowing orchid petals
          for (let p = 0; p < 3; p++) {
            const pa = (p / 3) * Math.PI * 2 + az;
            addGardenPart(
              plantGroup,
              gardenPetalGeo,
              moonOrchidPetalMat,
              bx + Math.cos(pa) * 0.044 * bs,
              by + Math.sin(pa) * 0.036 * bs,
              bz + Math.sin(pa) * 0.032 * bs,
              1.18 * bs,
              0.78 * bs,
              0.68 * bs,
              0.3,
              pa,
              0.2
            );
          }
          // Glowing violet orchid heart
          addGardenPart(
            plantGroup,
            gardenPetalGeo,
            moonOrchidHeartMat,
            bx,
            by,
            bz,
            0.72 * bs,
            0.72 * bs,
            0.72 * bs
          );
        }
      });
    }

    // Batch all meshes of this garden slot cleanly (2-4 draw calls per slot, ZERO PointLights!)
    mergeStaticSubtree(plantGroup);
  };

  // Cozy Wooden Garden Bench in Back Yard Bonsai Terrace (x = 13.7, z = 3.35, facing east toward bonsai rack)
  addBox(0.46, 0.08, 1.32, 13.7, 0.42, 3.35, timberMat, 0.015);
  addBox(0.07, 0.34, 1.32, 13.48, 0.66, 3.35, timberMat, 0.015);
  for (const lz of [2.82, 3.88]) {
    addBox(0.4, 0.42, 0.08, 13.7, 0.21, lz, darkTimberMat, 0.01);
  }

  // 3 Warm Emissive Japanese Stone Lanterns (Tōrō) illuminating Back Yard (ZERO PointLights!)
  addStoneLantern(12.55, 1.55);
  addStoneLantern(16.62, 0.75);
  addStoneLantern(16.62, 4.92);

  // ==================== 5. BLIZZARD YARD SNOW BLANKETS (merged, visible ONLY in 'blizzard') ====================
  // Front Yard lawn snow patches (trimmed cleanly east of x = -14.35 so North Cableway Unload Platform stays crisp!)
  addSnow(3.65, 0.055, 1.5, -12.525, 0.028, -5.45);
  addSnow(2.8, 0.055, 1.6, -16.2, 0.028, 4.95);
  addSnow(5.4, 0.055, 0.85, -13.9, 0.028, 0.65);
  // South border snow strip
  addSnow(19.6, 0.05, 0.34, 0, 0.025, 6.32);
  // Back Yard lawn snow patches (trimmed cleanly west of x = 15.0 so steaming spring weir stays crisp!)
  addSnow(4.1, 0.055, 1.15, 12.95, 0.028, -5.55);
  addSnow(5.2, 0.055, 0.9, 14.2, 0.028, 5.75);
  addSnow(1.8, 0.055, 2.2, 11.4, 0.028, -4.4);

  // ==================== 6. MERGE STATIC GEOMETRY & CREATE INTERACTIVE HITBOXES ====================
  mergeStaticSubtree(staticGroup, { convertToLambert: true });
  mergeStaticSubtree(snowGroup, { convertToLambert: true });
  mergeStaticSubtree(bedSnowGroup, { convertToLambert: true });
  snowGroup.visible = false;
  snowGroup.userData.noMerge = true;
  bedSnowGroup.visible = false;
  bedSnowGroup.userData.noMerge = true;

  // Clickable hitbox covering rainwater collection barrel + wooden garden tool rack
  const farmToolsHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 2.95), invisibleHitMat);
  farmToolsHitbox.position.set(-10.88, 0.58, -3.4);
  farmToolsHitbox.name = 'farm_tools_hitbox';
  farmToolsHitbox.castShadow = false;
  farmToolsHitbox.receiveShadow = false;
  farmToolsHitbox.userData.noMerge = true;

  const pondHitbox = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.9, 4.82), invisibleHitMat);
  pondHitbox.position.set(14.5, 0.45, -2.08);
  pondHitbox.name = 'back_pond_preview_hitbox';
  pondHitbox.castShadow = false;
  pondHitbox.receiveShadow = false;
  pondHitbox.userData.noMerge = true;

  // Clickable hitbox for Back Yard Stone Arch Cascade & Brass Sluice Valve Wheel (strictly north of pondHitbox!)
  const springSluiceHitbox = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.58, 1.78), invisibleHitMat);
  springSluiceHitbox.position.set(15.72, 0.78, -5.45);
  springSluiceHitbox.name = 'spring_sluice_hitbox';
  springSluiceHitbox.castShadow = false;
  springSluiceHitbox.receiveShadow = false;
  springSluiceHitbox.userData.noMerge = true;

  // Clickable hitbox for Koi Pond Waterfall Drift Bottle / Supply Crate (positioned slightly higher so ray hits it before pondHitbox!)
  const pondDriftHitbox = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.15, 1.18), invisibleHitMat);
  pondDriftHitbox.position.set(driftBaseX, 0.56, driftBaseZ);
  pondDriftHitbox.name = 'pond_drift_hitbox';
  pondDriftHitbox.castShadow = false;
  pondDriftHitbox.receiveShadow = false;
  pondDriftHitbox.visible = false;
  pondDriftHitbox.userData.noMerge = true;

  // Low base terrace hitbox (y ∈ [0, 0.14]) so clicking the gravel pad/open garden opens the modal
  // while NEVER blocking raycasts to the 6 elevated individual gardenSlotHitboxes above it!
  const gardenHitbox = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.14, 3.7), invisibleHitMat);
  gardenHitbox.position.set(14.65, 0.07, 3.35);
  gardenHitbox.name = 'back_garden_preview_hitbox';
  gardenHitbox.castShadow = false;
  gardenHitbox.receiveShadow = false;
  gardenHitbox.userData.noMerge = true;

  // Invisible generous click hitbox covering Front Yard Cableway Unload Platform (zero overlap with plot_0/plot_1!)
  const cablewayLandingHitbox = new THREE.Mesh(new THREE.BoxGeometry(1.48, 2.55, 1.06), invisibleHitMat);
  cablewayLandingHitbox.position.set(cwPadX, 1.28, cwPadZ);
  cablewayLandingHitbox.name = 'cableway_landing_hitbox';
  cablewayLandingHitbox.castShadow = false;
  cablewayLandingHitbox.receiveShadow = false;
  cablewayLandingHitbox.userData.noMerge = true;

  root.add(farmToolsHitbox, pondHitbox, springSluiceHitbox, pondDriftHitbox, gardenHitbox, cablewayLandingHitbox);

  // ==================== 7. LIVE FARM SYNC, WEATHER, BLACKOUT & ANIMATION ====================
  let currentMode: WeatherVisualMode = 'clear_pre';
  let currentHasPower = true;
  let currentCanopyClosed = false;
  let anyRipePlot = false;
  let anyBloomingGarden = false;
  let anyMoonOrchid = false;
  let springSluiceOpen = true;
  let springMaintained = false;
  let springStateInitialized = false;
  let sluiceSpinBoost = 0;
  let hasActiveDrift = false;

  const applySpringDewAndCascadeVisuals = (): void => {
    // 1. Front Yard farm bed subtle refreshed morning-dew soil sheen & rain barrel water glow
    if (springSluiceOpen) {
      soilWetMat.color.setHex(springMaintained ? 0x735b49 : 0x806550);
      soilWetMat.emissive.setHex(0x1b4f58);
      soilWetMat.emissiveIntensity = springMaintained ? 0.15 : 0.09;
      soilDryMat.emissive.setHex(0x133840);
      soilDryMat.emissiveIntensity = springMaintained ? 0.06 : 0.035;

      barrelWaterMat.color.setHex(springMaintained ? 0x9cf8ff : 0x7cecf5);
      barrelWaterMat.emissive.setHex(0x36b5c8);
      barrelWaterMat.emissiveIntensity = springMaintained ? 0.35 : 0.2;
    } else {
      soilWetMat.color.setHex(0x8c6d54);
      soilWetMat.emissive.setHex(0x000000);
      soilWetMat.emissiveIntensity = 0;
      soilDryMat.emissive.setHex(0x000000);
      soilDryMat.emissiveIntensity = 0;

      barrelWaterMat.color.setHex(0x4b7485);
      barrelWaterMat.emissive.setHex(0x0d222b);
      barrelWaterMat.emissiveIntensity = 0.04;
    }

    // 2. Back Yard 3-step weir cascade water, plunge foam, moss tufts & brass sluice status jewel
    if (springSluiceOpen) {
      springCascadeMat.opacity = springMaintained ? 0.94 : 0.84;
      springCascadeMat.emissiveIntensity = springMaintained ? 0.34 : 0.2;
      springPlungeFoam.visible = true;
      sluiceStatusGemMat.color.setHex(springMaintained ? 0xb4fff2 : 0x8ef7ff);
      sluiceStatusGemMat.emissive.setHex(springMaintained ? 0x42e8b8 : 0x35c8e6);
      sluiceStatusGemMat.emissiveIntensity = springMaintained ? 0.72 : 0.48;
    } else {
      springCascadeMat.opacity = 0.22;
      springCascadeMat.emissiveIntensity = 0.04;
      springPlungeFoam.visible = false;
      sluiceStatusGemMat.color.setHex(0xffc978);
      sluiceStatusGemMat.emissive.setHex(0xd68428);
      sluiceStatusGemMat.emissiveIntensity = 0.42;
    }

    sluiceMossGroup.visible = springSluiceOpen && !springMaintained;
  };

  const syncSpringSystem = (status: SpringWaterStatus): void => {
    const stateChanged =
      springStateInitialized &&
      (status.sluiceOpen !== springSluiceOpen || status.maintainedToday !== springMaintained);
    springSluiceOpen = status.sluiceOpen;
    springMaintained = status.maintainedToday;
    springStateInitialized = true;
    if (stateChanged) {
      sluiceSpinBoost = 1.0;
    }

    hasActiveDrift = status.driftKind !== null && !status.driftClaimedToday;
    pondDriftGroup.visible = hasActiveDrift;
    pondDriftHitbox.visible = hasActiveDrift;
    if (hasActiveDrift) {
      driftBottleGroup.visible = status.driftKind === 'bottle';
      driftCrateGroup.visible = status.driftKind === 'crate';
    }

    applySpringDewAndCascadeVisuals();
  };

  const updateMoonOrchidGlow = (mode: WeatherVisualMode, t = 0): void => {
    const isNightGlow = mode === 'blackout' || mode === 'blood_moon';
    const pulse = Math.sin(t * 2.4) * (isNightGlow ? 0.08 : 0.05);
    moonOrchidPetalMat.emissiveIntensity = (isNightGlow ? 0.87 : 0.5) + pulse;
    moonOrchidHeartMat.emissiveIntensity = (isNightGlow ? 0.87 : 0.48) + pulse * 0.7;
  };

  const setFishingVisual = (phase: FishingVisualPhase): void => {
    fishingVisualPhase = phase;
    fishingVisualGroup.visible = phase !== 'idle';
    waitingRingMesh.visible = phase === 'waiting';
    biteRingOuter.visible = phase === 'bite';
    biteRingInner.visible = phase === 'bite';
    for (const drop of biteDroplets) {
      drop.visible = phase === 'bite';
    }
    if (phase === 'waiting') {
      rodPivot.rotation.z = -1.04;
      bobberGroup.position.set(bobberBaseX, bobberBaseY, bobberBaseZ);
      bobberGroup.rotation.set(0, 0, 0);
    }
  };

  const syncGardenSlots = (slots: GardenSlotState[], weatherMode: WeatherVisualMode): void => {
    let hasBlooming = false;
    let hasOrchid = false;

    for (const slot of slots) {
      const visual = gardenSlotVisuals.get(slot.id);
      if (!visual) continue;

      if (slot.speciesId && slot.stage >= 3) hasBlooming = true;
      if (slot.speciesId === 'moon_orchid' && slot.stage >= 2) hasOrchid = true;

      const fullSig = `${slot.speciesId ?? 'none'}:${slot.stage}:${slot.wateredToday ? 1 : 0}`;
      if (fullSig === visual.lastFullSig) continue;
      visual.lastFullSig = fullSig;

      visual.soilMesh.material = slot.wateredToday ? gardenSoilWetMat : gardenSoilDryMat;
      visual.stage = slot.stage;
      visual.speciesId = slot.speciesId;
      visual.bloomSparkle.visible = slot.stage >= 3 && slot.speciesId !== null;

      const plantSig = `${slot.speciesId ?? 'none'}:${slot.stage}`;
      if (plantSig !== visual.lastPlantSig) {
        visual.lastPlantSig = plantSig;
        rebuildGardenPlantGroup(visual.plantGroup, slot.speciesId, slot.stage, visual.kind, visual.index);
      }
    }

    anyBloomingGarden = hasBlooming;
    anyMoonOrchid = hasOrchid;
    updateMoonOrchidGlow(weatherMode);
  };

  const triggerGardenBounce = (slotId?: string): void => {
    if (slotId) {
      const visual = gardenSlotVisuals.get(slotId);
      if (visual) visual.bouncePhase = 1.0;
      return;
    }
    for (const visual of gardenSlotVisuals.values()) {
      visual.bouncePhase = 1.0;
    }
  };

  const syncFarmPlots = (plots: FarmPlotState[], canopyClosed: boolean): void => {
    currentCanopyClosed = canopyClosed;
    farmCanopyGroup.visible = canopyClosed;
    bedSnowGroup.visible = currentMode === 'blizzard' && !canopyClosed;

    let hasRipe = false;
    for (const plot of plots) {
      const visual = farmPlotVisuals.get(plot.id);
      if (!visual) continue;

      if (plot.stage >= 3) hasRipe = true;

      const fullSig = `${plot.cropId ?? 'none'}:${plot.stage}:${plot.wateredToday ? 1 : 0}`;
      if (fullSig === visual.lastFullSig) continue;
      visual.lastFullSig = fullSig;

      // Update soil moisture tint immediately (dry = 0xffffff, dark glossy wet = 0x6c5442)
      visual.soilMesh.material = plot.wateredToday ? soilWetMat : soilDryMat;

      // Toggle ripe Stage 3 golden sparkle & glowing rim border
      const isRipe = plot.stage >= 3 && plot.cropId !== null;
      visual.ripeSparkle.visible = isRipe;
      visual.ripeBorder.visible = isRipe;
      visual.stage = plot.stage;

      // Rebuild 3D crop meshes ONLY when species or stage changes
      const cropSig = `${plot.cropId ?? 'none'}:${plot.stage}`;
      if (cropSig !== visual.lastCropSig) {
        visual.lastCropSig = cropSig;
        rebuildPlotCropGroup(visual.cropGroup, plot.cropId, plot.stage, visual.index);
      }
    }
    anyRipePlot = hasRipe;
  };

  const triggerPlotBounce = (plotId?: string): void => {
    if (plotId) {
      const visual = farmPlotVisuals.get(plotId);
      if (visual) visual.bouncePhase = 1.0;
      return;
    }
    for (const visual of farmPlotVisuals.values()) {
      visual.bouncePhase = 1.0;
    }
  };

  const setWeatherAndPower = (mode: WeatherVisualMode, hasPower: boolean): void => {
    currentMode = mode;
    currentHasPower = hasPower;
    snowGroup.visible = mode === 'blizzard';
    bedSnowGroup.visible = mode === 'blizzard' && !currentCanopyClosed;
    pondFrostRim.visible = mode === 'blizzard';

    // Garden bollard lamps & stone lanterns stay calm matte in daylight, cozy warm during blackout!
    if (!hasPower) {
      gardenLampMat.emissiveIntensity = 0.1;
    } else if (mode === 'blackout') {
      gardenLampMat.emissiveIntensity = 0.85;
    } else if (mode === 'blizzard' || mode === 'blood_moon') {
      gardenLampMat.emissiveIntensity = 0.55;
    } else {
      gardenLampMat.emissiveIntensity = 0.35;
    }

    // Pond water & spring weir cascade mood palette by weather
    if (mode === 'blizzard') {
      pondWaterMat.color.setHex(0xc8f0ff);
      pondWaterMat.emissive.setHex(0x88cde6);
      pondWaterMat.emissiveIntensity = 0.1;
      pondWaterMat.opacity = 0.68;
      waterShimmerMat.color.setHex(0xeefaff);
      springCascadeMat.color.setHex(0xd8f5ff);
      springCascadeMat.emissive.setHex(0x52aac4);
    } else if (mode === 'acid_rain') {
      pondWaterMat.color.setHex(0x8ec99a);
      pondWaterMat.emissive.setHex(0x5aa368);
      pondWaterMat.emissiveIntensity = 0.14;
      pondWaterMat.opacity = 0.6;
      waterShimmerMat.color.setHex(0xc8e8c8);
      springCascadeMat.color.setHex(0xb8e6c4);
      springCascadeMat.emissive.setHex(0x469664);
    } else if (mode === 'blood_moon') {
      pondWaterMat.color.setHex(0x996d84);
      pondWaterMat.emissive.setHex(0x7a4259);
      pondWaterMat.emissiveIntensity = 0.12;
      pondWaterMat.opacity = 0.62;
      waterShimmerMat.color.setHex(0xf2b8c4);
      springCascadeMat.color.setHex(0xd8b2c6);
      springCascadeMat.emissive.setHex(0x753c58);
    } else {
      pondWaterMat.color.setHex(0xaef4f7);
      pondWaterMat.emissive.setHex(0x4cc4d4);
      pondWaterMat.emissiveIntensity = mode === 'blackout' ? 0.18 : 0.08;
      pondWaterMat.opacity = 0.58;
      waterShimmerMat.color.setHex(0xd4fcff);
      springCascadeMat.color.setHex(mode === 'blackout' ? 0x8cc2d4 : 0xffffff);
      springCascadeMat.emissive.setHex(mode === 'blackout' ? 0x26748a : 0x3ec4d6);
    }

    applySpringDewAndCascadeVisuals();
    updateMoonOrchidGlow(mode);
  };

  const evalFishPos = (fish: PondFishActor, u: number, out: { x: number; z: number }): void => {
    if (fish.kind === 'ellipse') {
      out.x = fish.cx + Math.cos(u) * fish.rx;
      out.z = fish.cz + Math.sin(u) * fish.rz;
    } else if (fish.kind === 'figure8_x') {
      out.x = fish.cx + Math.sin(u) * fish.rx;
      out.z = fish.cz + Math.sin(u * 2) * fish.rz;
    } else {
      out.x = fish.cx + Math.sin(u * 2) * fish.rx;
      out.z = fish.cz + Math.cos(u) * fish.rz;
    }
  };
  const fishPosNow = { x: 0, z: 0 };
  const fishPosAhead = { x: 0, z: 0 };

  const update = (dt: number, t: number): void => {
    if (!root.visible) return;
    // Gentle spring pond surface shimmer & subtle ripple pulse
    const rippleScale = 1.0 + Math.sin(t * 1.45) * 0.14;
    waterShimmerMesh.scale.set(1.25 * rippleScale, 1.45 * rippleScale, 1);
    waterShimmerMesh.rotation.z = t * 0.22;
    waterShimmerMat.opacity = (currentMode === 'blizzard' ? 0.14 : 0.22) + Math.sin(t * 2.1) * 0.06;

    // 3-step cascading spring weir & east spillway flow animation + brass sluice wheel feedback
    const cascadeSpeed = !springSluiceOpen ? 0.04 : springMaintained ? 1.24 : 0.78;
    springCascadeTex.offset.y = (springCascadeTex.offset.y + dt * cascadeSpeed) % 1;
    if (springPlungeFoam.visible) {
      const foamPulse = 0.84 + Math.sin(t * (springMaintained ? 4.4 : 3.0)) * 0.22;
      springPlungeFoam.scale.set(foamPulse, foamPulse, 1);
      springFoamMat.opacity = (springMaintained ? 0.78 : 0.62) + Math.sin(t * 3.6) * 0.14;
    }
    if (sluiceSpinBoost > 0) {
      sluiceSpinBoost = Math.max(0, sluiceSpinBoost - dt * 1.4);
      sluiceWheelSpin.rotation.z -= dt * (5.2 * sluiceSpinBoost + 0.5);
    } else if (springSluiceOpen) {
      sluiceWheelSpin.rotation.z -= dt * (springMaintained ? 0.42 : 0.18);
    }
    sluiceStatusGem.rotation.y = t * 1.4;
    sluiceStatusGem.position.y = 1.46 + Math.sin(t * 2.4) * 0.025;

    // Waterfall Drift Treasure Node bobbing + pulsing warm-gold water ripples
    if (hasActiveDrift) {
      driftFloatPivot.position.y = driftBaseY + Math.sin(t * 2.45) * 0.024;
      driftFloatPivot.rotation.z = Math.sin(t * 1.9) * 0.09;
      driftFloatPivot.rotation.x = Math.cos(t * 1.55) * 0.07;
      driftFloatPivot.rotation.y = Math.sin(t * 0.85) * 0.35;

      const d1 = (t * 0.92) % 1;
      const ds1 = 0.72 + d1 * 2.15;
      driftRingOuter.scale.set(ds1, ds1, 1);
      driftRingOuterMat.opacity = (1 - d1) * 0.88;

      const d2 = (t * 0.92 + 0.5) % 1;
      const ds2 = 0.68 + d2 * 1.95;
      driftRingInner.scale.set(ds2, ds2, 1);
      driftRingInnerMat.opacity = (1 - d2) * 0.82;

      driftSparkle.position.y = 0.58 + Math.sin(t * 3.1) * 0.085;
      driftSparkle.rotation.y = t * 2.2;
      driftSparkleMat.emissiveIntensity = 0.68 + Math.sin(t * 3.6) * 0.16;
    }

    // Live swimming koi & fish school gliding smoothly below the spring water surface
    const swimSpeedMult = currentMode === 'blizzard' ? 0.55 : fishingVisualPhase === 'bite' ? 1.45 : 1.0;
    fishSimClock += dt * swimSpeedMult;
    for (let i = 0; i < pondFishActors.length; i++) {
      const fish = pondFishActors[i];
      const u = fishSimClock * fish.speed + fish.phase;
      const du = fish.speed >= 0 ? 0.05 : -0.05;
      evalFishPos(fish, u, fishPosNow);
      evalFishPos(fish, u + du, fishPosAhead);

      // On bite, gently draw the golden koi slightly toward the bobber splash!
      let fx = fishPosNow.x;
      let fz = fishPosNow.z;
      let vx = fishPosAhead.x - fishPosNow.x;
      let vz = fishPosAhead.z - fishPosNow.z;
      if (fishingVisualPhase === 'bite' && i === 1) {
        const orbitAng = t * 4.6;
        fx = bobberBaseX + Math.cos(orbitAng) * 0.34;
        fz = bobberBaseZ + Math.sin(orbitAng) * 0.34;
        vx = -Math.sin(orbitAng);
        vz = Math.cos(orbitAng);
      }

      fish.group.position.set(fx, fish.yBase + Math.sin(t * 2.2 + fish.phase) * 0.003, fz);
      fish.group.rotation.y = Math.atan2(vx, vz);
      fish.tail.rotation.y = Math.sin(t * (fishingVisualPhase === 'bite' ? 14 : 7.5) + fish.phase) * 0.38;
    }

    // 3D Bamboo Fishing Rod, Floating Bobber & Bite Splash Ring animations
    if (fishingVisualPhase !== 'idle') {
      if (fishingVisualPhase === 'waiting') {
        rodPivot.rotation.z = -1.04 + Math.sin(t * 1.4) * 0.014;
        const bobY = bobberBaseY + Math.sin(t * 3.2) * 0.015;
        bobberGroup.position.set(bobberBaseX, bobY, bobberBaseZ);
        bobberGroup.rotation.set(Math.cos(t * 1.9) * 0.05, 0, Math.sin(t * 2.3) * 0.07);

        const ringPhase = (t * 0.65) % 1;
        const ringScale = 0.68 + ringPhase * 2.15;
        waitingRingMesh.scale.set(ringScale, ringScale, 1);
        waitingRingMat.opacity = (1 - ringPhase) * 0.52;
      } else {
        // BITE! Rod flexes downward + bobber plunges & jitters + bold golden splash rings pulse!
        rodPivot.rotation.z = -1.2 + Math.sin(t * 26) * 0.048;
        const jitterX = bobberBaseX + Math.cos(t * 28) * 0.032;
        const jitterZ = bobberBaseZ + Math.sin(t * 33) * 0.032;
        const plungeY = bobberBaseY - 0.034 + Math.sin(t * 30) * 0.024;
        bobberGroup.position.set(jitterX, plungeY, jitterZ);
        bobberGroup.rotation.set(Math.sin(t * 22) * 0.24, 0, Math.cos(t * 25) * 0.3);

        const p1 = (t * 1.85) % 1;
        const s1 = 0.72 + p1 * 2.35;
        biteRingOuter.scale.set(s1, s1, 1);
        biteRingOuterMat.opacity = (1 - p1) * 0.95;

        const p2 = (t * 1.85 + 0.5) % 1;
        const s2 = 0.62 + p2 * 2.05;
        biteRingInner.scale.set(s2, s2, 1);
        biteRingInnerMat.opacity = (1 - p2) * 0.9;

        for (let i = 0; i < biteDroplets.length; i++) {
          const dp = (t * 2.4 + i * 0.25) % 1;
          const ang = (i / biteDroplets.length) * Math.PI * 2 + t * 1.4;
          const rad = 0.1 + dp * 0.36;
          const arcY = 0.04 + Math.sin(dp * Math.PI) * 0.26;
          biteDroplets[i].position.set(bobberBaseX + Math.cos(ang) * rad, arcY, bobberBaseZ + Math.sin(ang) * rad);
          const ds = 1.0 - dp * 0.55;
          biteDroplets[i].scale.setScalar(ds);
        }
      }

      // Keep taut fishing line anchored cleanly from flexing rod tip to bobber pin
      rodPivot.updateMatrixWorld(true);
      rodTipAnchor.getWorldPosition(rodTipWorldPos);
      fishingVisualGroup.worldToLocal(rodTipWorldPos);
      fishingLinePositions[0] = rodTipWorldPos.x;
      fishingLinePositions[1] = rodTipWorldPos.y;
      fishingLinePositions[2] = rodTipWorldPos.z;
      fishingLinePositions[3] = bobberGroup.position.x;
      fishingLinePositions[4] = bobberGroup.position.y + 0.14;
      fishingLinePositions[5] = bobberGroup.position.z;
      (fishingLineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    if (currentHasPower) {
      const lampBase =
        currentMode === 'blackout' ? 0.8 : currentMode === 'blizzard' || currentMode === 'blood_moon' ? 0.55 : 0.35;
      gardenLampMat.emissiveIntensity = lampBase + Math.sin(t * 2.3) * 0.05;
    }

    // Gently pulse Cableway Unload Platform arrival indicator dome when cargo crates await pickup!
    if (cablewayBoxesCount > 0) {
      cablewayBeaconMat.emissiveIntensity = 0.62 + Math.sin(t * 3.4) * 0.22;
    }
    if (cablewayBouncePhase > 0) {
      cablewayBouncePhase = Math.max(0, cablewayBouncePhase - dt * 4.0);
      if (cablewayBouncePhase === 0) {
        cablewayCratesPivot.scale.set(1, 1, 1);
      } else {
        const wave = Math.sin(cablewayBouncePhase * Math.PI * 2) * cablewayBouncePhase;
        cablewayCratesPivot.scale.set(1 - wave * 0.08, 1 + wave * 0.18, 1 - wave * 0.08);
      }
    }

    if (anyRipePlot) {
      ripeBorderMat.emissiveIntensity = 0.28 + Math.sin(t * 2.8) * 0.06;
      ripeSparkleMat.emissiveIntensity = 0.45 + Math.sin(t * 3.4) * 0.08;
    }

    if (anyMoonOrchid) {
      updateMoonOrchidGlow(currentMode, t);
    }

    if (anyBloomingGarden) {
      bloomSparkleMat.emissiveIntensity = 0.42 + Math.sin(t * 3.1) * 0.08;
    }

    // Animate ripe Stage 3 golden sparkles, Q-elastic plot bounces & gentle crop breeze sway
    for (const visual of farmPlotVisuals.values()) {
      if (visual.bouncePhase > 0) {
        visual.bouncePhase = Math.max(0, visual.bouncePhase - dt * 4.2);
        if (visual.bouncePhase === 0) {
          visual.cropPivot.scale.set(1, 1, 1);
          visual.soilMesh.scale.set(1, 1, 1);
        } else {
          const wave = Math.sin(visual.bouncePhase * Math.PI * 2) * visual.bouncePhase;
          const scaleY = 1 + wave * 0.26;
          const scaleXZ = 1 - wave * 0.12;
          visual.cropPivot.scale.set(scaleXZ, scaleY, scaleXZ);
          visual.soilMesh.scale.set(1, 1 + Math.sin(visual.bouncePhase * Math.PI) * 0.14, 1);
        }
      }

      if (visual.stage === 3) {
        visual.cropPivot.rotation.z = Math.sin(t * 1.85 + visual.index * 0.9) * 0.045;
        visual.cropPivot.rotation.x = Math.cos(t * 1.45 + visual.index * 1.3) * 0.024;
      } else if (visual.stage === 2) {
        visual.cropPivot.rotation.z = Math.sin(t * 1.65 + visual.index * 0.9) * 0.02;
        if (visual.cropPivot.rotation.x !== 0) visual.cropPivot.rotation.x = 0;
      } else if (visual.cropPivot.rotation.z !== 0 || visual.cropPivot.rotation.x !== 0) {
        visual.cropPivot.rotation.set(0, 0, 0);
      }

      if (visual.ripeSparkle.visible) {
        visual.ripeSparkle.position.y = bedH + 0.82 + Math.sin(t * 2.8 + visual.index * 1.1) * 0.09;
        visual.ripeSparkle.rotation.y = t * 1.8 + visual.index;
      }
    }

    // Animate Backyard 6-Slot Bonsai & Flower Garden Q-elastic bounces, breeze sway & blooming sparkles
    for (const visual of gardenSlotVisuals.values()) {
      if (visual.bouncePhase > 0) {
        visual.bouncePhase = Math.max(0, visual.bouncePhase - dt * 4.2);
        if (visual.bouncePhase === 0) {
          visual.plantPivot.scale.set(1, 1, 1);
        } else {
          const wave = Math.sin(visual.bouncePhase * Math.PI * 2) * visual.bouncePhase;
          const scaleY = 1 + wave * 0.24;
          const scaleXZ = 1 - wave * 0.11;
          visual.plantPivot.scale.set(scaleXZ, scaleY, scaleXZ);
        }
      }

      if (visual.stage === 3 && visual.speciesId !== 'succulent_jade') {
        visual.plantPivot.rotation.z = Math.sin(t * 1.6 + visual.index * 1.1) * 0.036;
        visual.plantPivot.rotation.x = Math.cos(t * 1.3 + visual.index * 0.8) * 0.02;
      } else if (visual.stage === 2 && visual.speciesId !== 'succulent_jade') {
        visual.plantPivot.rotation.z = Math.sin(t * 1.4 + visual.index * 1.1) * 0.018;
        if (visual.plantPivot.rotation.x !== 0) visual.plantPivot.rotation.x = 0;
      } else if (visual.plantPivot.rotation.z !== 0 || visual.plantPivot.rotation.x !== 0) {
        visual.plantPivot.rotation.set(0, 0, 0);
      }

      if (visual.bloomSparkle.visible) {
        visual.bloomSparkle.position.y = visual.sparkleBaseY + Math.sin(t * 2.2 + visual.index * 1.2) * 0.065;
        visual.bloomSparkle.rotation.y = t * 1.35 + visual.index;
      }
    }
  };

  setWeatherAndPower('clear_pre', true);

  return {
    root,
    snowGroup,
    farmHitbox: farmToolsHitbox,
    farmToolsHitbox,
    farmPlotHitboxes,
    gardenSlotHitboxes,
    pondHitbox,
    gardenHitbox,
    springSluiceHitbox,
    pondDriftHitbox,
    cablewayLandingHitbox,
    syncFarmPlots,
    triggerPlotBounce,
    setFishingVisual,
    syncGardenSlots,
    triggerGardenBounce,
    syncSpringSystem,
    syncCablewayCrates,
    setWeatherAndPower,
    update,
    dispose: () => {
      disposeSceneChildren(root);
      for (const res of ownedSharedResources) {
        res.dispose();
      }
      ownedSharedResources.length = 0;
      farmPlotVisuals.clear();
      farmPlotHitboxes.clear();
      gardenSlotVisuals.clear();
      gardenSlotHitboxes.clear();
      pondFishActors.length = 0;
      biteDroplets.length = 0;
      lastCablewayBoxCount = -1;
      cablewayBoxesCount = 0;
      cablewayBouncePhase = 0;
    },
  };
}
