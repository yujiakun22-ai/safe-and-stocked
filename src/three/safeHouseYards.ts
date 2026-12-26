import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeObject3D, markShared } from './dispose';
import { getConcreteWallTexture, getWoodFloorTexture } from './materials';

export interface SafeHouseYardsController {
  root: THREE.Group;
  snowGroup: THREE.Group;
  farmHitbox: THREE.Mesh;
  pondHitbox: THREE.Mesh;
  gardenHitbox: THREE.Mesh;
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
      ctx.fillStyle = '#366944';
      ctx.fillRect(0, 0, w, h);

      // Soft mossy clover variations
      for (let i = 0; i < 180; i++) {
        const x = (i * 71 + 13) % w;
        const y = (i * 103 + 29) % h;
        const r = 6 + (i % 15);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(72, 140, 82, 0.34)' : 'rgba(34, 72, 46, 0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp grass blade flecks & tiny golden clover dots
      for (let i = 0; i < 240; i++) {
        const x = (i * 43 + 7) % w;
        const y = (i * 61 + 19) % h;
        ctx.fillStyle = i % 19 === 0 ? 'rgba(182, 232, 134, 0.45)' : 'rgba(104, 178, 108, 0.28)';
        ctx.fillRect(x, y, 2.5, 5);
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
      ctx.fillStyle = '#5c554c';
      ctx.fillRect(0, 0, w, h);

      const rows = 6;
      const cols = 4;
      const rw = w / cols;
      const rh = h / rows;

      const stoneTones = ['#9e9180', '#8d8274', '#a89a87', '#80766a', '#94897b'];
      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : rw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * rw + offset;
          const y = r * rh;
          ctx.fillStyle = stoneTones[Math.abs(r * 7 + c * 11) % stoneTones.length];
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, rw - 6, rh - 6, 6);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 245, 228, 0.22)';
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
      ctx.fillStyle = '#4b3322';
      ctx.fillRect(0, 0, w, h);

      // Clean parallel tilled earth ridges
      for (let y = 0; y < h; y += 28) {
        const grad = ctx.createLinearGradient(0, y, 0, y + 28);
        grad.addColorStop(0, '#362316');
        grad.addColorStop(0.45, '#66462f');
        grad.addColorStop(0.75, '#593c28');
        grad.addColorStop(1, '#332115');
        ctx.fillStyle = grad;
        ctx.fillRect(0, y, w, 28);
      }

      // Subtle mineral & compost speckles
      for (let i = 0; i < 240; i++) {
        const x = (i * 59 + 11) % w;
        const y = (i * 83 + 17) % h;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(130, 96, 68, 0.28)' : 'rgba(28, 16, 8, 0.32)';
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
    grad.addColorStop(0, '#5ce6e8');
    grad.addColorStop(0.45, '#2eb8cc');
    grad.addColorStop(0.82, '#1c7c96');
    grad.addColorStop(1, '#12536b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Gentle concentric water ripple arcs
    ctx.strokeStyle = 'rgba(210, 255, 255, 0.32)';
    ctx.lineWidth = 3;
    for (const r of [34, 62, 90]) {
      ctx.beginPath();
      ctx.arc(cx + 12, cy - 10, r, 0.2, Math.PI * 1.45);
      ctx.stroke();
    }

    // Subtle sunlit caustic sparkles
    ctx.fillStyle = 'rgba(225, 255, 255, 0.42)';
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
      ctx.fillStyle = '#9e978b';
      ctx.fillRect(0, 0, w, h);

      // Gentle zen raked gravel lines
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = 'rgba(255, 250, 240, 0.16)';
        ctx.fillRect(0, y, w, 4);
        ctx.fillStyle = 'rgba(72, 66, 58, 0.16)';
        ctx.fillRect(0, y + 8, w, 3);
      }
      for (let i = 0; i < 260; i++) {
        const x = (i * 53) % w;
        const y = (i * 89) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(50,45,40,0.14)';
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

  // ==================== SHARED MATERIALS ====================
  const plinthBaseMat = new THREE.MeshLambertMaterial({ color: 0x222b38 });
  const plinthLipMat = new THREE.MeshStandardMaterial({ color: 0x374457, roughness: 0.44, metalness: 0.55 });
  const curbConcreteMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xa4aeb9,
  });
  const lawnMat = new THREE.MeshLambertMaterial({
    map: getLushLawnTexture(),
    color: 0xffffff,
  });
  const cobblePathMat = new THREE.MeshLambertMaterial({
    map: getWarmCobblePathTexture(),
    color: 0xffffff,
  });
  const flagstoneMat = new THREE.MeshLambertMaterial({ color: 0x9b9286 });
  const flagstoneAltMat = new THREE.MeshLambertMaterial({ color: 0x8a8277 });
  const gravelMat = new THREE.MeshLambertMaterial({
    map: getGravelPadTexture(),
    color: 0xffffff,
  });
  const timberMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xc28a58,
  });
  const darkTimberMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0x7c5334,
  });
  const soilMat = new THREE.MeshLambertMaterial({
    map: getTilledSoilTexture(),
    color: 0xffffff,
  });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x2b3440 });
  const graniteMat = new THREE.MeshLambertMaterial({ color: 0x7f8892 });
  const riverStoneMat = new THREE.MeshLambertMaterial({ color: 0x67727d });
  const mossRockMat = new THREE.MeshLambertMaterial({ color: 0x526b5c });
  const leafBrightMat = new THREE.MeshLambertMaterial({ color: 0x56b858 });
  const leafDeepMat = new THREE.MeshLambertMaterial({ color: 0x2f7c46 });
  const blossomPinkMat = new THREE.MeshLambertMaterial({ color: 0xf48fb1 });
  const mapleRedMat = new THREE.MeshLambertMaterial({ color: 0xd95b43 });
  const marigoldMat = new THREE.MeshLambertMaterial({ color: 0xffbe3b });
  const lavenderMat = new THREE.MeshLambertMaterial({ color: 0xb388eb });
  const creamFlowerMat = new THREE.MeshLambertMaterial({ color: 0xfff3d6 });
  const clayPotMat = new THREE.MeshLambertMaterial({ color: 0xb05f3c });
  const ceramicPotMat = new THREE.MeshLambertMaterial({ color: 0x3b6e82 });
  const bambooMat = new THREE.MeshLambertMaterial({ color: 0x7ba84f });
  const snowMat = new THREE.MeshLambertMaterial({
    color: 0xeef7ff,
    emissive: 0x86c8eb,
    emissiveIntensity: 0.18,
  });

  // Dynamic glowing garden lamp material (ZERO PointLights!)
  const gardenLampMat = new THREE.MeshLambertMaterial({
    color: 0xfff5d6,
    emissive: 0xffb84d,
    emissiveIntensity: 3.0,
  });
  gardenLampMat.userData.noDedupe = true;

  // Dynamic pond water & shimmer materials (marked noDedupe & noMerge!)
  const pondWaterMat = new THREE.MeshLambertMaterial({
    map: getSpringWaterTexture(),
    color: 0x9cf2f5,
    emissive: 0x1b8aa3,
    emissiveIntensity: 0.62,
    transparent: true,
    opacity: 0.9,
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

  // --- A. Phase 1 Landscaped Farm Plot Meadow (x ∈ [-16.6, -11.4], z ∈ [-4.9, -0.5]) ---
  // Gravel/mulch base courtyard under the 6 raised beds
  addBox(5.85, 0.022, 4.7, -13.95, 0.011, -2.75, gravelMat, 0.01);

  const bedXs = [-15.65, -14.0, -12.35];
  const bedZs = [-3.85, -1.75];
  const bedW = 1.28;
  const bedD = 1.56;
  const bedH = 0.28;

  for (let r = 0; r < bedZs.length; r++) {
    for (let c = 0; c < bedXs.length; c++) {
      const bx = bedXs[c];
      const bz = bedZs[r];

      // Timber outer frame planks (4 sides + corner stakes)
      addBox(bedW, bedH, 0.09, bx, bedH * 0.5, bz - bedD * 0.5 + 0.045, timberMat, 0.015);
      addBox(bedW, bedH, 0.09, bx, bedH * 0.5, bz + bedD * 0.5 - 0.045, timberMat, 0.015);
      addBox(0.09, bedH, bedD - 0.16, bx - bedW * 0.5 + 0.045, bedH * 0.5, bz, timberMat, 0.015);
      addBox(0.09, bedH, bedD - 0.16, bx + bedW * 0.5 - 0.045, bedH * 0.5, bz, timberMat, 0.015);

      for (const sx of [-bedW * 0.5 + 0.05, bedW * 0.5 - 0.05]) {
        for (const sz of [-bedD * 0.5 + 0.05, bedD * 0.5 - 0.05]) {
          addBox(0.11, bedH + 0.06, 0.11, bx + sx, (bedH + 0.06) * 0.5, bz + sz, darkTimberMat, 0.01);
        }
      }

      // Rich dark tilled-earth soil bed inside
      addBox(bedW - 0.16, bedH - 0.05, bedD - 0.16, bx, (bedH - 0.05) * 0.5 + 0.01, bz, soilMat, 0.02);

      // Cute miniature corner starter sprouts & wooden garden crop tag!
      for (let s = 0; s < 3; s++) {
        const spX = bx - 0.3 + s * 0.3;
        const spZ = bz - 0.34 + ((r + c + s) % 2) * 0.62;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 5), leafDeepMat);
        stem.position.set(spX, bedH + 0.04, spZ);
        const leaf1 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), leafBrightMat);
        leaf1.scale.set(1.3, 0.55, 0.85);
        leaf1.position.set(spX + 0.04, bedH + 0.1, spZ);
        const leaf2 = leaf1.clone();
        leaf2.position.set(spX - 0.04, bedH + 0.09, spZ + 0.03);
        staticGroup.add(stem, leaf1, leaf2);
      }

      // Tiny wooden plot marker stake at south-east corner
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), darkTimberMat);
      stake.position.set(bx + 0.38, bedH + 0.1, bz + 0.52);
      const tag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.025), creamFlowerMat);
      tag.position.set(bx + 0.38, bedH + 0.21, bz + 0.52);
      staticGroup.add(stake, tag);

      // Blizzard frost blanket over each soil bed
      addSnow(bedW - 0.14, 0.065, bedD - 0.14, bx, bedH + 0.01, bz);
    }
  }

  // Rainwater collection barrel + wooden garden tool rack on east edge of farm meadow
  const barrelMat = new THREE.MeshLambertMaterial({ color: 0x2f6a94 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.78, 12), barrelMat);
  barrel.position.set(-10.82, 0.39, -4.45);
  const barrelRing1 = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 12), ironMat);
  barrelRing1.position.set(-10.82, 0.22, -4.45);
  const barrelRing2 = barrelRing1.clone();
  barrelRing2.position.y = 0.58;
  const barrelLid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 12), ironMat);
  barrelLid.position.set(-10.82, 0.79, -4.45);
  staticGroup.add(barrel, barrelRing1, barrelRing2, barrelLid);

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

  // --- A. Phase 1 Mountain Spring Pond (x ∈ [+12.6, +16.9], z ∈ [-4.8, +0.4]) ---
  const pondCX = 14.75;
  const pondCZ = -2.2;
  const pondRX = 2.05;
  const pondRZ = 2.45;

  // Deep sculpted basin rim bed
  const pondBed = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 0.85, 0.16, 20),
    new THREE.MeshLambertMaterial({ color: 0x164152 })
  );
  pondBed.scale.set(pondRX, 1, pondRZ);
  pondBed.position.set(pondCX, -0.07, pondCZ);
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
  const pondWaterMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.03, 22), pondWaterMat);
  pondWaterMesh.scale.set(pondRX - 0.06, 1, pondRZ - 0.06);
  pondWaterMesh.position.set(pondCX, 0.008, pondCZ);
  pondWaterMesh.castShadow = false;
  pondWaterMesh.receiveShadow = true;
  pondWaterMesh.userData.noMerge = true;
  root.add(pondWaterMesh);

  // Subtle animated shimmer ripple highlight ring on pond surface
  const waterShimmerMesh = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.92, 20), waterShimmerMat);
  waterShimmerMesh.rotation.x = -Math.PI / 2;
  waterShimmerMesh.scale.set(1.25, 1.45, 1);
  waterShimmerMesh.position.set(pondCX + 0.15, 0.028, pondCZ - 0.15);
  waterShimmerMesh.userData.noMerge = true;
  root.add(waterShimmerMesh);

  // Decorative floating lily pads & pink lotus blossoms
  const lilySpecs: [number, number, number, boolean][] = [
    [14.1, -3.35, 0.26, true],
    [14.55, -3.55, 0.2, false],
    [15.65, -1.15, 0.28, true],
    [15.25, -0.85, 0.19, false],
    [13.95, -0.75, 0.22, false],
  ];
  for (const [lx, lz, rad, hasLotus] of lilySpecs) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.018, 10), leafBrightMat);
    pad.position.set(lx, 0.03, lz);
    staticGroup.add(pad);
    if (hasLotus) {
      const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.1, 6), blossomPinkMat);
      lotus.position.set(lx, 0.08, lz);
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
    new THREE.MeshLambertMaterial({ color: 0xbef9ff, emissive: 0x5eeeff, emissiveIntensity: 1.4, transparent: true, opacity: 0.78 })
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

  // --- B. Phase 1 Bonsai & Flower Garden Terrace (x ∈ [+12.4, +16.9], z ∈ [+1.5, +5.2]) ---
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

  // 4 Miniature Sculpted Bonsai Trees on the display rack!
  const bonsaiSpecs: [number, number, number, THREE.Material, THREE.Material][] = [
    [rackX - 0.36, 0.4, rackZ - 0.68, ceramicPotMat, leafDeepMat],
    [rackX - 0.36, 0.4, rackZ + 0.68, clayPotMat, blossomPinkMat],
    [rackX, 0.76, rackZ, ceramicPotMat, mapleRedMat],
    [rackX + 0.36, 1.12, rackZ - 0.55, clayPotMat, leafBrightMat],
    [rackX + 0.36, 1.12, rackZ + 0.55, ceramicPotMat, leafDeepMat],
  ];
  for (const [bx, by, bz, potMat, foliageMat] of bonsaiSpecs) {
    const pot = new THREE.Mesh(optimizeRoundedBox(0.32, 0.12, 0.28, 1, 0.02), potMat);
    pot.position.set(bx, by + 0.06, bz);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.042, 0.28, 6), darkTimberMat);
    trunk.position.set(bx, by + 0.22, bz);
    trunk.rotation.z = 0.18;
    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), foliageMat);
    crown1.scale.set(1.25, 0.72, 1.1);
    crown1.position.set(bx - 0.04, by + 0.39, bz);
    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), foliageMat);
    crown2.scale.set(1.1, 0.68, 1.1);
    crown2.position.set(bx + 0.1, by + 0.33, bz + 0.08);
    staticGroup.add(pot, trunk, crown1, crown2);
  }

  // Two Stone-Bordered Flowerbeds (north & south of bench) with colorful starter blooms
  const flowerBeds: [number, number][] = [
    [14.1, 2.08],
    [14.1, 4.62],
  ];
  const flowerMats = [blossomPinkMat, marigoldMat, lavenderMat, creamFlowerMat];
  flowerBeds.forEach(([fx, fz], bedIdx) => {
    addBox(2.2, 0.18, 0.84, fx, 0.09, fz, graniteMat, 0.025);
    addBox(1.96, 0.14, 0.62, fx, 0.13, fz, soilMat, 0.015);
    for (let i = 0; i < 6; i++) {
      const lx = fx - 0.78 + i * 0.31;
      const lz = fz + (i % 2 === 0 ? -0.12 : 0.12);
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), i % 2 === 0 ? leafBrightMat : leafDeepMat);
      bush.scale.set(1.1, 0.75, 1.1);
      bush.position.set(lx, 0.25, lz);
      const petal = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 6, 5),
        flowerMats[(i + bedIdx * 2) % flowerMats.length]
      );
      petal.position.set(lx, 0.34, lz);
      staticGroup.add(bush, petal);
    }
    addSnow(1.94, 0.06, 0.6, fx, 0.22, fz);
  });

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
  // Front Yard lawn snow patches
  addSnow(6.8, 0.055, 1.5, -14.1, 0.028, -5.45);
  addSnow(2.8, 0.055, 1.6, -16.2, 0.028, 4.95);
  addSnow(5.4, 0.055, 0.85, -13.9, 0.028, 0.65);
  // South border snow strip
  addSnow(19.6, 0.05, 0.34, 0, 0.025, 6.32);
  // Back Yard lawn snow patches
  addSnow(6.4, 0.055, 1.15, 14.1, 0.028, -5.55);
  addSnow(5.2, 0.055, 0.9, 14.2, 0.028, 5.75);
  addSnow(1.8, 0.055, 2.2, 11.4, 0.028, -4.4);

  // ==================== 6. MERGE STATIC GEOMETRY & CREATE PHASE 1 INTERACTIVE HITBOXES ====================
  mergeStaticSubtree(staticGroup, { convertToLambert: true });
  mergeStaticSubtree(snowGroup, { convertToLambert: true });
  snowGroup.visible = false;
  snowGroup.userData.noMerge = true;

  const invisibleHitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

  const farmHitbox = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 4.5), invisibleHitMat);
  farmHitbox.position.set(-14.0, 0.48, -2.75);
  farmHitbox.name = 'front_farm_preview_hitbox';
  farmHitbox.userData.noMerge = true;

  const pondHitbox = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.9, 5.1), invisibleHitMat);
  pondHitbox.position.set(14.5, 0.45, -2.2);
  pondHitbox.name = 'back_pond_preview_hitbox';
  pondHitbox.userData.noMerge = true;

  const gardenHitbox = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.35, 3.65), invisibleHitMat);
  gardenHitbox.position.set(14.65, 0.68, 3.35);
  gardenHitbox.name = 'back_garden_preview_hitbox';
  gardenHitbox.userData.noMerge = true;

  root.add(farmHitbox, pondHitbox, gardenHitbox);

  // ==================== 7. WEATHER, BLACKOUT & WATER SHIMMER ANIMATION ====================
  let currentMode: WeatherVisualMode = 'clear_pre';
  let currentHasPower = true;

  const setWeatherAndPower = (mode: WeatherVisualMode, hasPower: boolean): void => {
    currentMode = mode;
    currentHasPower = hasPower;
    snowGroup.visible = mode === 'blizzard';

    // Garden bollard lamps & stone lanterns stay cozy when powered, shine extra bright during blackout!
    if (!hasPower) {
      gardenLampMat.emissiveIntensity = 0.25;
    } else if (mode === 'blackout') {
      gardenLampMat.emissiveIntensity = 4.2;
    } else if (mode === 'blizzard' || mode === 'blood_moon') {
      gardenLampMat.emissiveIntensity = 3.5;
    } else {
      gardenLampMat.emissiveIntensity = 2.9;
    }

    // Pond water mood palette by weather
    if (mode === 'blizzard') {
      pondWaterMat.color.setHex(0xbbeeff);
      pondWaterMat.emissive.setHex(0x4ba8cc);
      pondWaterMat.emissiveIntensity = 0.45;
      waterShimmerMat.color.setHex(0xe8fbff);
    } else if (mode === 'acid_rain') {
      pondWaterMat.color.setHex(0x6ee89a);
      pondWaterMat.emissive.setHex(0x2eb85c);
      pondWaterMat.emissiveIntensity = 0.72;
      waterShimmerMat.color.setHex(0xa8ffb8);
    } else if (mode === 'blood_moon') {
      pondWaterMat.color.setHex(0x6c4c70);
      pondWaterMat.emissive.setHex(0x521d38);
      pondWaterMat.emissiveIntensity = 0.52;
      waterShimmerMat.color.setHex(0xffa6b8);
    } else {
      pondWaterMat.color.setHex(0x9cf2f5);
      pondWaterMat.emissive.setHex(0x1b8aa3);
      pondWaterMat.emissiveIntensity = mode === 'blackout' ? 0.78 : 0.62;
      waterShimmerMat.color.setHex(0xc2fbff);
    }
  };

  const update = (_dt: number, t: number): void => {
    if (!root.visible) return;
    // Gentle spring pond surface shimmer & subtle ripple pulse
    const rippleScale = 1.0 + Math.sin(t * 1.45) * 0.14;
    waterShimmerMesh.scale.set(1.25 * rippleScale, 1.45 * rippleScale, 1);
    waterShimmerMesh.rotation.z = t * 0.22;
    waterShimmerMat.opacity = (currentMode === 'blizzard' ? 0.14 : 0.22) + Math.sin(t * 2.1) * 0.06;

    if (currentHasPower) {
      const lampBase = currentMode === 'blackout' ? 4.2 : 2.9;
      gardenLampMat.emissiveIntensity = lampBase + Math.sin(t * 2.3) * 0.18;
    }
  };

  setWeatherAndPower('clear_pre', true);

  return {
    root,
    snowGroup,
    farmHitbox,
    pondHitbox,
    gardenHitbox,
    setWeatherAndPower,
    update,
    dispose: () => {
      disposeObject3D(root);
    },
  };
}
