import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeSceneChildren, markShared } from './dispose';
import { getConcreteWallTexture, getWoodFloorTexture } from './materials';

export interface SafeHouseExteriorController {
  root: THREE.Group;
  snowGroup: THREE.Group;
  windowMats: THREE.MeshLambertMaterial[];
  interactiveMeshes: THREE.Object3D[];
  setWeatherAndPower: (mode: WeatherVisualMode, hasPower: boolean) => void;
  update: (dt: number, t: number) => void;
  dispose: () => void;
}

const extTexCache = new Map<string, THREE.CanvasTexture>();

function makeCachedTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const cached = extTexCache.get(key);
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
  extTexCache.set(key, tex);
  return tex;
}

function getTimberCladdingTexture(): THREE.CanvasTexture {
  return makeCachedTex(
    'ext_timber_cladding',
    256,
    256,
    (ctx, w, h) => {
      const slats = 10;
      const sw = w / slats;
      const tones = ['#cc9254', '#be8447', '#d79d5f', '#b57b40', '#c78d50'];
      for (let i = 0; i < slats; i++) {
        const x = i * sw;
        ctx.fillStyle = tones[i % tones.length];
        ctx.fillRect(x, 0, sw, h);

        // Soft vertical grain streaks
        for (let g = 0; g < 8; g++) {
          ctx.fillStyle = g % 2 === 0 ? 'rgba(255, 240, 212, 0.1)' : 'rgba(94, 54, 22, 0.08)';
          ctx.fillRect(x + 3 + ((g * 5) % Math.max(4, sw - 6)), 0, 2, h);
        }

        // Soft tongue-and-groove seam
        ctx.fillStyle = 'rgba(90, 52, 22, 0.3)';
        ctx.fillRect(x + sw - 2, 0, 2, h);
        ctx.fillStyle = 'rgba(255, 242, 216, 0.18)';
        ctx.fillRect(x, 0, 1.5, h);
      }
    },
    2,
    1
  );
}

function getWarmBayWindowTexture(): THREE.CanvasTexture {
  return makeCachedTex('ext_lounge_bay_window', 512, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffdf9e');
    grad.addColorStop(0.5, '#ffb754');
    grad.addColorStop(1, '#d97b2c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Warm indoor pendant halos & cozy silhouette hints
    const halo1 = ctx.createRadialGradient(w * 0.34, h * 0.38, 8, w * 0.34, h * 0.38, 95);
    halo1.addColorStop(0, 'rgba(255, 252, 232, 0.95)');
    halo1.addColorStop(0.5, 'rgba(255, 210, 118, 0.45)');
    halo1.addColorStop(1, 'rgba(255, 165, 65, 0)');
    ctx.fillStyle = halo1;
    ctx.fillRect(0, 0, w, h);

    const halo2 = ctx.createRadialGradient(w * 0.68, h * 0.42, 8, w * 0.68, h * 0.42, 86);
    halo2.addColorStop(0, 'rgba(255, 248, 220, 0.9)');
    halo2.addColorStop(0.55, 'rgba(255, 198, 102, 0.4)');
    halo2.addColorStop(1, 'rgba(255, 155, 58, 0)');
    ctx.fillStyle = halo2;
    ctx.fillRect(0, 0, w, h);

    // Subtle draped curtain shadows at left & right edges
    ctx.fillStyle = 'rgba(110, 56, 22, 0.32)';
    ctx.fillRect(0, 0, 38, h);
    ctx.fillRect(w - 38, 0, 38, h);

    // Subtle blind-box cozy interior table / steam silhouette
    ctx.fillStyle = 'rgba(104, 48, 18, 0.25)';
    ctx.beginPath();
    ctx.roundRect(w * 0.36, h * 0.66, w * 0.28, h * 0.34, 8);
    ctx.fill();

    // Diagonal glass specular sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(w * 0.12, 0);
    ctx.lineTo(w * 0.24, 0);
    ctx.lineTo(w * 0.06, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  });
}

function getFrostedSpaWindowTexture(): THREE.CanvasTexture {
  return makeCachedTex('ext_frosted_spa_window', 256, 160, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#fff2df');
    grad.addColorStop(0.55, '#ffd7b3');
    grad.addColorStop(1, '#f0b284');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Horizontal frosted privacy glass ribs
    for (let y = 12; y < h; y += 16) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.fillRect(0, y, w, 4);
      ctx.fillStyle = 'rgba(166, 108, 72, 0.12)';
      ctx.fillRect(0, y + 4, w, 2);
    }
  });
}

function getHousePlaqueTexture(): THREE.CanvasTexture {
  return makeCachedTex('ext_house_plaque', 512, 128, (ctx, w, h) => {
    // Warm matte milk-cream clay nameplate
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#faf5eb');
    grad.addColorStop(0.5, '#f6efe2');
    grad.addColorStop(1, '#eee5d5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp charcoal-brown border + corner rivets
    ctx.strokeStyle = '#5b4e42';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#7a6a5b';
    for (const [rx, ry] of [
      [24, 24],
      [w - 24, 24],
      [24, h - 24],
      [w - 24, h - 24],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bold dark espresso Chinese + English title
    ctx.fillStyle = '#3a2f26';
    ctx.font = 'bold 38px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛰️ 山顶堡垒 · SAFE HOUSE', w * 0.5, h * 0.52);
  });
}

function getRooftopSolarTexture(): THREE.CanvasTexture {
  return makeCachedTex('ext_rooftop_solar', 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#102d63');
    grad.addColorStop(0.5, '#194994');
    grad.addColorStop(1, '#0c234d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(182, 226, 255, 0.58)';
    ctx.lineWidth = 2;
    for (let x = 32; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 42; y < h; y += 42) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(215, 242, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.58, 0);
    ctx.lineTo(0, h * 0.52);
    ctx.closePath();
    ctx.fill();
  });
}

function getConservatoryGlassTexture(): THREE.CanvasTexture {
  return makeCachedTex('ext_conservatory_glass', 256, 256, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e8faf4');
    grad.addColorStop(0.5, '#cbeee2');
    grad.addColorStop(1, '#9cd9c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle sunlit ceiling ribs seen softly through clear conservatory glass
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(16, h * 0.24, w - 32, 10);
    ctx.fillRect(16, h * 0.52, w - 32, 10);

    // Fresh leafy green botanical silhouettes inside the sunlit greenhouse
    ctx.fillStyle = 'rgba(72, 178, 98, 0.38)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(32 + i * 38, h * 0.72 + (i % 2) * 14, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp white diagonal glass specular reflection
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.moveTo(w * 0.15, 0);
    ctx.lineTo(w * 0.32, 0);
    ctx.lineTo(w * 0.08, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
  });
}

interface WindowGlowEntry {
  mat: THREE.MeshLambertMaterial;
  baseEmissiveIntensity: number;
}

export function createSafeHouseExterior(): SafeHouseExteriorController {
  const root = new THREE.Group();
  root.name = 'SafeHouseExteriorShell';

  const staticGroup = new THREE.Group();
  staticGroup.name = 'SafeHouseExteriorStatic';
  root.add(staticGroup);

  const snowGroup = new THREE.Group();
  snowGroup.name = 'SafeHouseExteriorSnow';
  root.add(snowGroup);

  const windowEntries: WindowGlowEntry[] = [];
  const windowMats: THREE.MeshLambertMaterial[] = [];

  const registerWindowMat = (mat: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial => {
    mat.userData.noDedupe = true;
    windowMats.push(mat);
    windowEntries.push({ mat, baseEmissiveIntensity: mat.emissiveIntensity });
    return mat;
  };

  // ==================== SHARED MATERIALS ====================
  const concreteMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xf5efe2,
  });
  const concreteDarkMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0xd6ccbc,
  });
  const timberMat = new THREE.MeshLambertMaterial({
    map: getTimberCladdingTexture(),
    color: 0xffffff,
  });
  const warmWoodMat = new THREE.MeshLambertMaterial({
    map: getWoodFloorTexture(),
    color: 0xf0cfa4,
  });
  const roofDeckMat = new THREE.MeshLambertMaterial({
    map: getConcreteWallTexture(),
    color: 0x9ea8b2,
  });
  const steelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x4e5b6a,
    roughness: 0.58,
    metalness: 0.28,
  });
  const steelMidMat = new THREE.MeshStandardMaterial({
    color: 0x6e7d8e,
    roughness: 0.58,
    metalness: 0.28,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xc28558,
    roughness: 0.52,
    metalness: 0.32,
  });
  const glassFrameWhiteMat = new THREE.MeshLambertMaterial({
    color: 0x9bd6be,
  });
  const awningGlassMat = new THREE.MeshLambertMaterial({
    color: 0xbce8f5,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const snowMat = new THREE.MeshLambertMaterial({
    color: 0xf4f9fc,
    emissive: 0xd6ebf5,
    emissiveIntensity: 0.08,
  });

  // Dynamic glowing exterior window & fairy-light materials (ZERO PointLights!)
  const loungeWindowMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      map: getWarmBayWindowTexture(),
      color: 0xfff5df,
      emissive: 0xffba5c,
      emissiveIntensity: 0.42,
    })
  );
  const spaWindowMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      map: getFrostedSpaWindowTexture(),
      color: 0xfff6eb,
      emissive: 0xffcfa6,
      emissiveIntensity: 0.34,
    })
  );
  const airlockWindowMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      color: 0xffeed0,
      emissive: 0xffc46b,
      emissiveIntensity: 0.38,
    })
  );
  const medbayWindowMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      color: 0xe6faf0,
      emissive: 0x7fd9ad,
      emissiveIntensity: 0.26,
    })
  );
  const conservatoryGlassMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      map: getConservatoryGlassTexture(),
      color: 0xe8faf4,
      emissive: 0xb8ebd9,
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
    })
  );
  const conservatoryGrowStripMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      color: 0xfffdf5,
      emissive: 0xfff1c9,
      emissiveIntensity: 0.25,
    })
  );
  const fairyBulbMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      color: 0xfff8de,
      emissive: 0xffc466,
      emissiveIntensity: 0.75,
    })
  );
  const plaqueMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      map: getHousePlaqueTexture(),
      color: 0xffffff,
      emissive: 0xfff3dc,
      emissiveIntensity: 0.12,
    })
  );

  const addStaticBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = false,
    receiveShadow = true,
    bevel = 0.03
  ): THREE.Mesh => {
    const geo = bevel > 0 ? optimizeRoundedBox(w, h, d, 1, bevel) : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    staticGroup.add(mesh);
    return mesh;
  };

  const addSnowSlab = (w: number, h: number, d: number, x: number, y: number, z: number, rotZ = 0, rotX = 0) => {
    const s = new THREE.Mesh(optimizeRoundedBox(w, h, d, 1, Math.min(0.04, h * 0.45)), snowMat);
    s.position.set(x, y, z);
    s.rotation.set(rotX, 0, rotZ);
    s.castShadow = false;
    s.receiveShadow = true;
    snowGroup.add(s);
  };

  // ==================== 1. MAIN ENCLOSED OUTER SHELL WALLS (castShadow = true) ====================
  // South Front Facade (z = +5.42, x ∈ [-10.22, +10.22], h = 3.92)
  addStaticBox(20.44, 3.92, 0.34, 0, 1.96, 5.42, concreteMat, true, true, 0.04);
  // Concrete darker foundation wainscot band along south facade base
  addStaticBox(20.52, 0.72, 0.38, 0, 0.36, 5.43, concreteDarkMat, false, true, 0.02);

  // Cozy warm vertical timber cladding flanking the Lounge bay & Spa upper section
  addStaticBox(6.8, 2.95, 0.08, -1.5, 2.24, 5.61, timberMat, false, true, 0.02);
  addStaticBox(4.8, 2.7, 0.08, 6.0, 2.22, 5.61, timberMat, false, true, 0.02);

  // Reinforced steel corner buttresses & vertical structural pilasters along South Facade
  for (const bx of [-10.16, -5.18, 2.18, 10.16]) {
    const isCorner = Math.abs(bx) > 9;
    addStaticBox(isCorner ? 0.42 : 0.28, 3.98, isCorner ? 0.52 : 0.44, bx, 1.99, 5.45, steelDarkMat, false, true, 0.03);
    addStaticBox(isCorner ? 0.5 : 0.34, 0.22, isCorner ? 0.6 : 0.5, bx, 0.11, 5.46, steelMidMat, false, true, 0.02);
  }

  // North Back Exterior Wall (z = -5.45, x ∈ [-10.22, +10.22], h = 3.92)
  addStaticBox(20.44, 3.92, 0.38, 0, 1.96, -5.45, concreteMat, true, true, 0.04);
  for (const bx of [-10.16, -3.6, 2.4, 10.16]) {
    addStaticBox(0.32, 3.96, 0.46, bx, 1.98, -5.46, steelDarkMat, false, true, 0.02);
  }

  // West Entrance Wall (x = -10.05) flanking Armored Front Door at z = 2.9 (opening z ∈ [2.01, 3.79], y ∈ [0, 2.68])
  // North main section: z ∈ [-5.64, +2.02] -> len = 7.66, center = -1.81
  addStaticBox(0.42, 3.92, 7.66, -10.05, 1.96, -1.81, concreteMat, true, true, 0.04);
  // Warm timber inset accent on north-west wall facing Front Yard farm
  addStaticBox(0.08, 2.45, 4.6, -10.27, 2.15, -2.55, timberMat, false, true, 0.02);
  // Upper wall fill above Armored Front Door: z ∈ [+2.01, +3.79], y ∈ [2.66, 3.92] -> h = 1.26, cy = 3.29
  addStaticBox(0.42, 1.26, 1.82, -10.05, 3.29, 2.9, concreteMat, true, true, 0.03);
  // South pier flanking Armored Front Door: z ∈ [+3.78, +5.58] -> len = 1.80, center = 4.68
  addStaticBox(0.42, 3.92, 1.82, -10.05, 1.96, 4.68, concreteMat, true, true, 0.04);

  // East Garden Wall (x = +10.05) flanking Back Garden Glass Sliding Door at z = 0.55 (opening z ∈ [-0.25, +1.35], y ∈ [0, 2.42])
  // North section below 2F glasshouse: z ∈ [-5.64, -0.25] -> len = 5.39, center = -2.945
  addStaticBox(0.42, 3.92, 5.4, 10.05, 1.96, -2.94, concreteMat, true, true, 0.04);
  // Upper wall header above Back Garden Glass Sliding Door: z ∈ [-0.25, +1.35], y ∈ [2.42, 3.92] -> h = 1.50, cy = 3.17
  addStaticBox(0.42, 1.5, 1.62, 10.05, 3.17, 0.55, concreteMat, true, true, 0.03);
  // South section behind 1F Spa facing Back Yard Bonsai Terrace: z ∈ [+1.35, +5.58] -> len = 4.23, center = 3.465
  addStaticBox(0.42, 3.92, 4.24, 10.05, 1.96, 3.46, concreteMat, true, true, 0.04);
  // Cozy cedar cladding panel on east garden wall
  addStaticBox(0.08, 2.55, 3.3, 10.27, 2.1, 3.45, timberMat, false, true, 0.02);

  // ==================== 2. WARM GLOWING ARMORED PANORAMIC WINDOWS (ZERO PointLights!) ====================
  // A. Living Lounge Warm Amber Panoramic Bay Window (center south facade: x = -1.5, y = 2.02, z = 5.62)
  addStaticBox(5.38, 1.88, 0.24, -1.5, 2.02, 5.66, steelDarkMat, false, true, 0.03);
  addStaticBox(5.52, 0.14, 0.36, -1.5, 1.08, 5.72, steelMidMat, false, true, 0.02); // heavy sill
  addStaticBox(5.52, 0.12, 0.34, -1.5, 2.98, 5.71, steelMidMat, false, true, 0.02); // rain hood
  addStaticBox(5.06, 1.58, 0.08, -1.5, 2.02, 5.74, loungeWindowMat, false, false, 0.01);
  // Vertical armored window mullions
  for (const mx of [-3.18, -1.5, 0.18]) {
    addStaticBox(0.11, 1.62, 0.14, mx, 2.02, 5.77, steelDarkMat, false, false, 0.01);
  }
  addStaticBox(5.1, 0.08, 0.12, -1.5, 2.48, 5.77, steelDarkMat, false, false, 0.01);
  // Subtle snow ledge on bay window hood
  addSnowSlab(5.46, 0.07, 0.32, -1.5, 3.07, 5.72);

  // B. Spa Soft Frosted Warm Window (east south facade: x = 6.0, y = 2.12, z = 5.62)
  addStaticBox(3.72, 1.42, 0.18, 6.0, 2.12, 5.65, steelDarkMat, false, true, 0.02);
  addStaticBox(3.84, 0.1, 0.28, 6.0, 1.41, 5.69, steelMidMat, false, true, 0.02);
  addStaticBox(3.84, 0.1, 0.28, 6.0, 2.84, 5.69, steelMidMat, false, true, 0.02);
  addStaticBox(3.44, 1.16, 0.06, 6.0, 2.12, 5.71, spaWindowMat, false, false, 0.01);
  for (const mx of [4.85, 6.0, 7.15]) {
    addStaticBox(0.08, 1.2, 0.1, mx, 2.12, 5.73, steelDarkMat, false, false, 0.01);
  }
  addSnowSlab(3.78, 0.06, 0.26, 6.0, 2.91, 5.69);

  // C. Airlock Reinforced Slit Window (west south facade: x = -7.6, y = 2.45, z = 5.60)
  addStaticBox(2.58, 0.78, 0.18, -7.6, 2.45, 5.62, steelDarkMat, false, true, 0.02);
  addStaticBox(2.3, 0.52, 0.06, -7.6, 2.45, 5.68, airlockWindowMat, false, false, 0.01);
  // Protective armored steel vertical bars across slit window
  for (let bx = -8.45; bx <= -6.75; bx += 0.425) {
    addStaticBox(0.06, 0.56, 0.1, bx, 2.45, 5.71, steelMidMat, false, false, 0.008);
  }
  addSnowSlab(2.54, 0.055, 0.2, -7.6, 2.86, 5.63);

  // D. West Facade Medbay Reinforced Window facing Front Yard Farm (x = -10.30, y = 2.35, z = -2.55)
  addStaticBox(0.16, 0.84, 2.35, -10.3, 2.35, -2.55, steelDarkMat, false, true, 0.02);
  addStaticBox(0.06, 0.6, 2.08, -10.36, 2.35, -2.55, medbayWindowMat, false, false, 0.01);
  for (const bz of [-3.18, -2.55, -1.92]) {
    addStaticBox(0.09, 0.64, 0.06, -10.38, 2.35, bz, steelDarkMat, false, false, 0.008);
  }

  // E. East Facade Frosted Garden Window facing Back Yard Bonsai Terrace (x = +10.30, y = 2.15, z = 3.45)
  addStaticBox(0.16, 1.18, 2.15, 10.3, 2.15, 3.45, steelDarkMat, false, true, 0.02);
  addStaticBox(0.06, 0.94, 1.88, 10.36, 2.15, 3.45, spaWindowMat, false, false, 0.01);
  addStaticBox(0.09, 0.98, 0.07, 10.38, 2.15, 3.45, steelDarkMat, false, false, 0.008);

  // ==================== 3. HOUSE PLAQUE, INDUSTRIAL VENTS, PIPES & SOUTH EAVES FAIRY LIGHTS ====================
  // Subtle illuminated house plaque ("⛰️ 山顶堡垒 · SAFE HOUSE") on South-West Front Facade
  addStaticBox(2.52, 0.64, 0.1, -7.6, 1.38, 5.63, steelDarkMat, false, true, 0.02);
  addStaticBox(2.4, 0.54, 0.05, -7.6, 1.38, 5.68, plaqueMat, false, false, 0.01);

  // Industrial exhaust vents, conduit pipe & outdoor heat-pump condenser on south/west facade
  const pipeSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 19.6, 8), steelMidMat);
  pipeSouth.rotation.z = Math.PI / 2;
  pipeSouth.position.set(0, 3.56, 5.66);
  pipeSouth.castShadow = false;
  pipeSouth.receiveShadow = true;
  staticGroup.add(pipeSouth);

  const pipeCopperSouth = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 19.2, 8), copperMat);
  pipeCopperSouth.rotation.z = Math.PI / 2;
  pipeCopperSouth.position.set(0, 3.38, 5.65);
  pipeCopperSouth.castShadow = false;
  staticGroup.add(pipeCopperSouth);

  // Industrial louver vents flanking south facade
  for (const vx of [-9.25, 9.15]) {
    addStaticBox(0.68, 0.56, 0.14, vx, 2.95, 5.63, steelDarkMat, false, true, 0.02);
    for (let vy = -0.16; vy <= 0.16; vy += 0.105) {
      addStaticBox(0.56, 0.045, 0.16, vx, 2.95 + vy, 5.66, steelMidMat, false, false, 0.006);
    }
  }

  // Warm fairy-light rim draped gently beneath the South roof eaves (ZERO PointLights!)
  const bulbGeo = new THREE.SphereGeometry(0.068, 7, 6);
  const wireMat = new THREE.MeshLambertMaterial({ color: 0x1f252e });
  const fairyCount = 19;
  const fairyPts: THREE.Vector3[] = [];
  for (let i = 0; i < fairyCount; i++) {
    const u = i / (fairyCount - 1);
    const fx = THREE.MathUtils.lerp(-9.65, 9.55, u);
    const sag = Math.abs(Math.sin(u * Math.PI * 4)) * 0.16;
    const fy = 3.74 - sag;
    const fz = 5.76;
    fairyPts.push(new THREE.Vector3(fx, fy + 0.04, fz));
    const bulb = new THREE.Mesh(bulbGeo, fairyBulbMat);
    bulb.position.set(fx, fy, fz);
    bulb.castShadow = false;
    staticGroup.add(bulb);
  }
  const fairyCurve = new THREE.CatmullRomCurve3(fairyPts);
  const fairyWire = new THREE.Mesh(new THREE.TubeGeometry(fairyCurve, 32, 0.012, 4, false), wireMat);
  fairyWire.castShadow = false;
  staticGroup.add(fairyWire);

  // ==================== 4. WEST FRONT PORCH RAIN AWNING (x ∈ [-11.3, -10.0], y = 2.85, z ∈ [1.6, 4.2]) ====================
  const frontAwningGroup = new THREE.Group();
  frontAwningGroup.position.set(-10.68, 2.88, 2.9);

  // Sloped steel & glass rain canopy
  const frontCanopyFrame = new THREE.Mesh(optimizeRoundedBox(1.38, 0.1, 2.66, 1, 0.02), steelDarkMat);
  frontCanopyFrame.rotation.z = 0.12;
  frontCanopyFrame.castShadow = false;
  frontCanopyFrame.receiveShadow = true;

  const frontCanopyGlass = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 2.42), awningGlassMat);
  frontCanopyGlass.position.y = 0.03;
  frontCanopyGlass.rotation.z = 0.12;

  // Cross steel rafters & glowing warm under-eave porch welcome strip
  for (const rz of [-0.85, 0, 0.85]) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.06, 0.07), steelMidMat);
    rafter.position.set(0, -0.02, rz);
    rafter.rotation.z = 0.12;
    frontAwningGroup.add(rafter);
  }
  const frontSoffitStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 2.1), fairyBulbMat);
  frontSoffitStrip.position.set(0.32, -0.07, 0);
  frontAwningGroup.add(frontCanopyFrame, frontCanopyGlass, frontSoffitStrip);

  // Diagonal cantilevered steel support struts bracing awning to west wall
  for (const sz of [-1.12, 1.12]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.15, 6), steelDarkMat);
    strut.position.set(0.18, -0.34, sz);
    strut.rotation.z = -0.82;
    frontAwningGroup.add(strut);
  }
  staticGroup.add(frontAwningGroup);

  // Matching west porch mini house badge above the awning
  addStaticBox(0.08, 0.44, 1.72, -10.3, 3.45, 2.9, steelDarkMat, false, true, 0.015);
  const westPlaque = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.36, 0.04), plaqueMat);
  westPlaque.position.set(-10.35, 3.45, 2.9);
  westPlaque.rotation.y = -Math.PI / 2;
  westPlaque.castShadow = false;
  westPlaque.receiveShadow = false;
  staticGroup.add(westPlaque);

  // Blizzard snow cap on front porch rain awning
  addSnowSlab(1.32, 0.09, 2.58, -10.68, 2.97, 2.9, 0.12);

  // ==================== 5. EAST BACK GARDEN PORCH OVERHANG (x ∈ [10.0, 11.2], y = 2.75, z ∈ [-0.6, 1.7]) ====================
  const backPorchGroup = new THREE.Group();
  backPorchGroup.position.set(10.62, 2.76, 0.55);

  const backCanopyBeam = new THREE.Mesh(optimizeRoundedBox(1.24, 0.11, 2.34, 1, 0.02), warmWoodMat);
  backCanopyBeam.rotation.z = -0.11;
  backCanopyBeam.castShadow = false;
  backCanopyBeam.receiveShadow = true;

  const backCanopyRoof = new THREE.Mesh(optimizeRoundedBox(1.28, 0.055, 2.38, 1, 0.015), steelDarkMat);
  backCanopyRoof.position.y = 0.06;
  backCanopyRoof.rotation.z = -0.11;

  for (const rz of [-0.95, -0.32, 0.32, 0.95]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.065, 0.075), warmWoodMat);
    slat.position.set(0, -0.04, rz);
    slat.rotation.z = -0.11;
    backPorchGroup.add(slat);
  }
  const backSoffitLed = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 1.8), fairyBulbMat);
  backSoffitLed.position.set(-0.28, -0.08, 0);

  for (const sz of [-1.0, 1.0]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.02, 6), steelDarkMat);
    strut.position.set(-0.18, -0.31, sz);
    strut.rotation.z = 0.78;
    backPorchGroup.add(strut);
  }

  backPorchGroup.add(backCanopyBeam, backCanopyRoof, backSoffitLed);
  staticGroup.add(backPorchGroup);
  addSnowSlab(1.24, 0.085, 2.3, 10.62, 2.86, 0.55, -0.11);

  // ==================== 6. FULL BUNKER FLAT ROOF DECK, PARAPETS & ROOFTOP UTILITIES ====================
  // Main 1F Roof Slab A: West & Center section (x ∈ [-10.24, +2.46], z ∈ [-5.62, +5.58], y = 3.96)
  addStaticBox(12.72, 0.24, 11.2, -3.89, 3.96, -0.02, roofDeckMat, true, true, 0.04);
  // Main 1F Roof Slab B: Southeast Spa section (x ∈ [+2.4, +10.24], z ∈ [-0.4, +5.58], y = 3.96)
  addStaticBox(7.84, 0.24, 5.98, 6.32, 3.96, 2.59, roofDeckMat, true, true, 0.04);

  // Raised Bunkered Roof Parapet Walls & Dark Steel Coping Trim (y = 4.08..4.40)
  // South parapet (full length)
  addStaticBox(20.52, 0.34, 0.32, 0, 4.24, 5.44, concreteDarkMat, false, true, 0.02);
  addStaticBox(20.6, 0.08, 0.38, 0, 4.43, 5.44, steelDarkMat, false, true, 0.015);
  // West parapet (full length)
  addStaticBox(0.32, 0.34, 11.16, -10.1, 4.24, -0.02, concreteDarkMat, false, true, 0.02);
  addStaticBox(0.38, 0.08, 11.24, -10.1, 4.43, -0.02, steelDarkMat, false, true, 0.015);
  // North parapet west of 2F conservatory (x ∈ [-10.22, +2.44])
  addStaticBox(12.66, 0.34, 0.32, -3.89, 4.24, -5.46, concreteDarkMat, false, true, 0.02);
  addStaticBox(12.74, 0.08, 0.38, -3.89, 4.43, -5.46, steelDarkMat, false, true, 0.015);
  // East parapet south of 2F conservatory (z ∈ [-0.4, +5.56])
  addStaticBox(0.32, 0.34, 5.96, 10.1, 4.24, 2.58, concreteDarkMat, false, true, 0.02);
  addStaticBox(0.38, 0.08, 6.02, 10.1, 4.43, 2.58, steelDarkMat, false, true, 0.015);

  // --- A. Rooftop Galvanized Water Tank (NW roof: x = -7.7, z = -2.65) ---
  const tankGroup = new THREE.Group();
  tankGroup.position.set(-7.7, 4.08, -2.65);
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xb6c3cf, roughness: 0.52, metalness: 0.3 });
  const tankBandMat = new THREE.MeshLambertMaterial({ color: 0x5ea8dc });
  for (const [lx, lz] of [
    [-0.62, -0.62],
    [0.62, -0.62],
    [-0.62, 0.62],
    [0.62, 0.62],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.68, 6), steelDarkMat);
    leg.position.set(lx, 0.34, lz);
    tankGroup.add(leg);
  }
  const tankPlatform = new THREE.Mesh(optimizeRoundedBox(1.56, 0.1, 1.56, 1, 0.02), steelDarkMat);
  tankPlatform.position.y = 0.68;
  const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 1.38, 14), tankMat);
  tankBody.position.y = 1.42;
  const tankBand = new THREE.Mesh(new THREE.CylinderGeometry(0.785, 0.785, 0.16, 14), tankBandMat);
  tankBand.position.y = 1.52;
  const tankRoof = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.32, 14), steelMidMat);
  tankRoof.position.y = 2.26;
  const tankPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 6), copperMat);
  tankPipe.position.set(0.86, 0.6, 0.25);
  tankGroup.add(tankPlatform, tankBody, tankBand, tankRoof, tankPipe);
  staticGroup.add(tankGroup);

  // --- B. Tilted Blue Photovoltaic Solar Array (Central Roof: x ∈ [-4.4, +1.1], z ∈ [-3.2, +1.8]) ---
  const solarCellMat = new THREE.MeshLambertMaterial({
    map: getRooftopSolarTexture(),
    color: 0xffffff,
    emissive: 0x1e4378,
    emissiveIntensity: 0.12,
  });
  const aluMat = new THREE.MeshStandardMaterial({ color: 0xd6e0e8, roughness: 0.45, metalness: 0.35 });
  const solarLedMat = registerWindowMat(
    new THREE.MeshLambertMaterial({
      color: 0xdffaf0,
      emissive: 0x63cfa0,
      emissiveIntensity: 0.35,
    })
  );

  for (const rowZ of [-2.45, 0.55]) {
    for (const colX of [-3.6, -1.65, 0.3]) {
      const panelGroup = new THREE.Group();
      panelGroup.position.set(colX, 4.08, rowZ);

      for (const sx of [-0.54, 0.54]) {
        const rearLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.76, 6), steelDarkMat);
        rearLeg.position.set(sx, 0.38, -0.35);
        const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.32, 6), steelDarkMat);
        frontLeg.position.set(sx, 0.16, 0.35);
        panelGroup.add(rearLeg, frontLeg);
      }

      const tilt = new THREE.Group();
      tilt.position.set(0, 0.56, 0);
      tilt.rotation.x = 0.42;
      const pFrame = new THREE.Mesh(optimizeRoundedBox(1.66, 0.07, 1.18, 1, 0.015), aluMat);
      const pGlass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.035, 1.08), solarCellMat);
      pGlass.position.y = 0.032;
      const pLed = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 5), solarLedMat);
      pLed.position.set(0.68, 0.055, 0.46);
      tilt.add(pFrame, pGlass, pLed);
      panelGroup.add(tilt);
      staticGroup.add(panelGroup);
    }
  }

  // --- C. Cozy Insulated Chimney Flue Stack (x = -6.8, z = 2.6) ---
  const chimneyBase = new THREE.Mesh(optimizeRoundedBox(0.72, 0.42, 0.72, 1, 0.03), concreteDarkMat);
  chimneyBase.position.set(-6.8, 4.28, 2.6);
  const chimneyStack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.55, 10), steelDarkMat);
  chimneyStack.position.set(-6.8, 5.18, 2.6);
  const chimneyCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 10), copperMat);
  chimneyCollar.position.set(-6.8, 4.62, 2.6);
  const chimneyCap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.22, 10), steelMidMat);
  chimneyCap.position.set(-6.8, 6.1, 2.6);
  staticGroup.add(chimneyBase, chimneyStack, chimneyCollar, chimneyCap);

  // --- D. Shortwave Comms Dish & Antenna Mast (x = -4.9, z = -4.35) ---
  const antennaGroup = new THREE.Group();
  antennaGroup.position.set(-4.9, 4.08, -4.35);
  const mastBase = new THREE.Mesh(optimizeRoundedBox(0.68, 0.16, 0.68, 1, 0.02), steelDarkMat);
  mastBase.position.y = 0.08;
  const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.068, 2.45, 8), steelMidMat);
  mastPole.position.y = 1.28;
  const crossBar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.18, 6), aluMat);
  crossBar1.rotation.z = Math.PI / 2;
  crossBar1.position.y = 2.18;
  const crossBar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.82, 6), aluMat);
  crossBar2.rotation.x = Math.PI / 2;
  crossBar2.position.y = 1.92;
  const dish = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshLambertMaterial({ color: 0xdbe5ef, side: THREE.DoubleSide })
  );
  dish.position.set(0.18, 1.38, 0.22);
  dish.rotation.set(0.95, 0.45, -0.35);
  const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 0.34, 6), steelDarkMat);
  feedHorn.position.set(0.32, 1.52, 0.42);
  feedHorn.rotation.set(0.95, 0.45, -0.35);
  const beaconTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 8, 6),
    registerWindowMat(
      new THREE.MeshLambertMaterial({
        color: 0xffe4d6,
        emissive: 0xf06b59,
        emissiveIntensity: 0.65,
      })
    )
  );
  beaconTip.position.y = 2.56;
  antennaGroup.add(mastBase, mastPole, crossBar1, crossBar2, dish, feedHorn, beaconTip);
  staticGroup.add(antennaGroup);

  // --- E. Southeast Roof HVAC Condenser & Access Hatch (above Spa: x = 6.2, z = 2.4) ---
  addStaticBox(1.36, 0.68, 0.88, 7.2, 4.42, 2.8, steelMidMat, false, true, 0.03);
  const fanGrill = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 12), steelDarkMat);
  fanGrill.position.set(7.2, 4.78, 2.8);
  staticGroup.add(fanGrill);
  addStaticBox(1.26, 0.24, 1.26, 4.4, 4.2, 2.5, steelDarkMat, false, true, 0.02); // roof hatch

  // ==================== 7. 2F GLOWING GLASS CONSERVATORY DOME/ROOF (x ∈ [2.4, 9.85], z ∈ [-5.45, -0.4], y = 3.92..5.55) ====================
  const consMinX = 2.45;
  const consMaxX = 9.95;
  const consMinZ = -5.45;
  const consMaxZ = -0.45;
  const consW = consMaxX - consMinX; // 7.50
  const consD = consMaxZ - consMinZ; // 5.00
  const consCX = (consMinX + consMaxX) * 0.5; // 6.20
  const consCZ = (consMinZ + consMaxZ) * 0.5; // -2.95
  const consBaseY = 3.92;
  const consWallH = 1.05; // walls up to y = 4.97
  const consRidgeY = 5.55; // pitched gable ridge

  // Low white-steel sill curb around conservatory base
  addStaticBox(consW + 0.16, 0.16, consD + 0.16, consCX, consBaseY + 0.08, consCZ, glassFrameWhiteMat, false, true, 0.02);

  // Translucent glowing magenta-violet vertical glasshouse walls (South, North, West, East)
  addStaticBox(consW - 0.14, consWallH, 0.05, consCX, consBaseY + 0.12 + consWallH * 0.5, consMaxZ, conservatoryGlassMat, false, false, 0);
  addStaticBox(consW - 0.14, consWallH, 0.05, consCX, consBaseY + 0.12 + consWallH * 0.5, consMinZ, conservatoryGlassMat, false, false, 0);
  addStaticBox(0.05, consWallH, consD - 0.14, consMinX, consBaseY + 0.12 + consWallH * 0.5, consCZ, conservatoryGlassMat, false, false, 0);
  addStaticBox(0.05, consWallH, consD - 0.14, consMaxX, consBaseY + 0.12 + consWallH * 0.5, consCZ, conservatoryGlassMat, false, false, 0);

  // Crisp white-steel vertical frame posts & top eave ring
  const consColsX = [consMinX, consMinX + consW * 0.25, consCX, consMaxX - consW * 0.25, consMaxX];
  for (const cx of consColsX) {
    addStaticBox(0.09, consWallH + 0.08, 0.09, cx, consBaseY + 0.12 + consWallH * 0.5, consMaxZ, glassFrameWhiteMat, false, false, 0.01);
    addStaticBox(0.09, consWallH + 0.08, 0.09, cx, consBaseY + 0.12 + consWallH * 0.5, consMinZ, glassFrameWhiteMat, false, false, 0.01);
  }
  for (const cz of [consMinZ + consD * 0.33, consMaxZ - consD * 0.33]) {
    addStaticBox(0.09, consWallH + 0.08, 0.09, consMinX, consBaseY + 0.12 + consWallH * 0.5, cz, glassFrameWhiteMat, false, false, 0.01);
    addStaticBox(0.09, consWallH + 0.08, 0.09, consMaxX, consBaseY + 0.12 + consWallH * 0.5, cz, glassFrameWhiteMat, false, false, 0.01);
  }
  const eaveY = consBaseY + 0.12 + consWallH; // 5.09
  addStaticBox(consW + 0.14, 0.09, 0.11, consCX, eaveY, consMaxZ, glassFrameWhiteMat, false, false, 0.01);
  addStaticBox(consW + 0.14, 0.09, 0.11, consCX, eaveY, consMinZ, glassFrameWhiteMat, false, false, 0.01);
  addStaticBox(0.11, 0.09, consD + 0.14, consMinX, eaveY, consCZ, glassFrameWhiteMat, false, false, 0.01);
  addStaticBox(0.11, 0.09, consD + 0.14, consMaxX, eaveY, consCZ, glassFrameWhiteMat, false, false, 0.01);

  // Pitched conservatory glass roof slopes (South slope & North slope meeting at ridge y = 5.55)
  const rise = consRidgeY - eaveY; // 0.46
  const halfRun = consD * 0.5; // 2.50
  const slopeLen = Math.hypot(halfRun, rise);
  const slopeAngle = Math.atan2(rise, halfRun);

  for (const side of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(consW - 0.1, 0.045, slopeLen), conservatoryGlassMat);
    pane.position.set(consCX, eaveY + rise * 0.5, consCZ + side * halfRun * 0.5);
    pane.rotation.x = side * slopeAngle;
    pane.castShadow = false;
    pane.receiveShadow = false;
    staticGroup.add(pane);

    // Roof rafters matching vertical posts
    for (const cx of consColsX) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.08, slopeLen + 0.08), glassFrameWhiteMat);
      rafter.position.set(cx, eaveY + rise * 0.5 + 0.02, consCZ + side * halfRun * 0.5);
      rafter.rotation.x = side * slopeAngle;
      staticGroup.add(rafter);
    }
  }
  // Ridge beam crown
  addStaticBox(consW + 0.18, 0.1, 0.12, consCX, consRidgeY + 0.02, consCZ, glassFrameWhiteMat, false, false, 0.01);

  // Subtle warm daylight ribs & lush bright clay botanical silhouette inside the glass conservatory
  const greenerySilhouetteMat = new THREE.MeshLambertMaterial({
    color: 0x57b868,
    emissive: 0x2b6e3a,
    emissiveIntensity: 0.1,
  });
  for (const gx of [4.35, 6.45, 8.35]) {
    addStaticBox(1.55, 0.07, 0.16, gx, 4.92, -3.55, conservatoryGrowStripMat, false, false, 0.01);
    addStaticBox(1.42, 0.65, 0.72, gx, 4.32, -3.55, greenerySilhouetteMat, false, false, 0.04);
  }
  addStaticBox(5.4, 0.06, 0.14, 6.2, 4.86, -1.95, conservatoryGrowStripMat, false, false, 0.01);

  // ==================== 8. BLIZZARD SNOW CAP BATCH (merged, visible ONLY in 'blizzard'!) ====================
  // Main roof snow blankets
  addSnowSlab(12.2, 0.13, 10.6, -3.9, 4.13, -0.02);
  addSnowSlab(7.35, 0.13, 5.45, 6.32, 4.13, 2.59);
  // Parapet snow caps
  addSnowSlab(20.4, 0.09, 0.34, 0, 4.5, 5.44);
  addSnowSlab(0.34, 0.09, 11.0, -10.1, 4.5, -0.02);
  addSnowSlab(12.5, 0.09, 0.34, -3.89, 4.5, -5.46);
  addSnowSlab(0.34, 0.09, 5.8, 10.1, 4.5, 2.58);
  // Conservatory roof ridge snow drifts (thin strips along edges so purple grow glow still shines!)
  addSnowSlab(consW - 0.1, 0.075, 0.42, consCX, consRidgeY + 0.08, consCZ);
  addSnowSlab(consW - 0.2, 0.07, 0.48, consCX, eaveY + 0.09, consMaxZ - 0.22, 0, slopeAngle);
  addSnowSlab(consW - 0.2, 0.07, 0.48, consCX, eaveY + 0.09, consMinZ + 0.22, 0, -slopeAngle);
  // Rooftop water tank snow cap
  const tankSnow = new THREE.Mesh(new THREE.ConeGeometry(0.84, 0.22, 12), snowMat);
  tankSnow.position.set(-7.7, 6.42, -2.65);
  tankSnow.castShadow = false;
  tankSnow.receiveShadow = true;
  snowGroup.add(tankSnow);

  // ==================== 9. STATIC BATCHING & CLICKABLE HOUSE PROXY ====================
  mergeStaticSubtree(staticGroup, { convertToLambert: true });
  mergeStaticSubtree(snowGroup, { convertToLambert: true });
  snowGroup.visible = false;
  snowGroup.userData.noMerge = true;

  // Generous invisible click proxy covering the enclosed house (excluding front & back doors so doors win raycast cleanly)
  const houseClickProxy = new THREE.Mesh(
    new THREE.BoxGeometry(19.6, 4.3, 10.7),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  houseClickProxy.position.set(-0.1, 2.15, 0);
  houseClickProxy.name = 'exterior_house_hitbox';
  houseClickProxy.castShadow = false;
  houseClickProxy.receiveShadow = false;
  houseClickProxy.userData.noMerge = true;
  root.add(houseClickProxy);

  const interactiveMeshes: THREE.Object3D[] = [houseClickProxy];

  // ==================== 10. DYNAMIC WEATHER & BLACKOUT GLOW SYNC ====================
  let currentMode: WeatherVisualMode = 'clear_pre';
  let currentHasPower = true;
  let glowMultiplier = 1.0;

  const setWeatherAndPower = (mode: WeatherVisualMode, hasPower: boolean): void => {
    currentMode = mode;
    currentHasPower = hasPower;
    snowGroup.visible = mode === 'blizzard';

    if (!hasPower) {
      glowMultiplier = 0.22;
    } else if (mode === 'blackout') {
      // Cozy glowing refuge windows pop warmly against the indigo twilight blackout!
      glowMultiplier = 1.45;
    } else if (mode === 'blizzard' || mode === 'blood_moon') {
      glowMultiplier = 1.15;
    } else if (mode === 'rain_calm' || mode === 'acid_rain') {
      glowMultiplier = 0.95;
    } else {
      glowMultiplier = 0.75;
    }

    for (const entry of windowEntries) {
      entry.mat.emissiveIntensity = entry.baseEmissiveIntensity * glowMultiplier;
    }
  };

  const update = (_dt: number, t: number): void => {
    if (!root.visible || !currentHasPower) return;
    // Gentle warm hearth breathing shimmer on the Living Lounge bay window & fairy lights
    const pulse = currentMode === 'blackout' ? 0.12 : 0.05;
    const wave = 1 + Math.sin(t * 1.9) * pulse;
    loungeWindowMat.emissiveIntensity = 0.42 * glowMultiplier * wave;
    fairyBulbMat.emissiveIntensity = 0.75 * glowMultiplier * (1 + Math.sin(t * 2.6 + 1.1) * 0.08);
  };

  setWeatherAndPower('clear_pre', true);

  return {
    root,
    snowGroup,
    windowMats,
    interactiveMeshes,
    setWeatherAndPower,
    update,
    dispose: () => {
      disposeSceneChildren(root);
      windowEntries.length = 0;
      windowMats.length = 0;
      interactiveMeshes.length = 0;
    },
  };
}
