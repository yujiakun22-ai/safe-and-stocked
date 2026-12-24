import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { WeatherVisualMode } from '../data/disasters';
import { disposeObject3D, markShared } from './dispose';
import { getConcreteWallTexture, getHazardStripeTexture } from './materials';

export interface HilltopEnvironmentOptions {
  onGateClick?: () => void;
}

interface ZapSpark {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface ValleyLightEntry {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseIntensity: number;
}

const envTexCache = new Map<string, THREE.CanvasTexture>();

function makeEnvTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const existing = envTexCache.get(key);
  if (existing) return existing;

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
  envTexCache.set(key, tex);
  return tex;
}

function getGraniteRockTexture(): THREE.CanvasTexture {
  return makeEnvTex(
    'hilltop_granite_strata',
    256,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#444e5c');
      grad.addColorStop(0.5, '#333b47');
      grad.addColorStop(1, '#252c36');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal stratified granite ledges & mineral fissures
      for (let y = 12; y < h; y += 22) {
        ctx.fillStyle = y % 44 === 12 ? 'rgba(135, 158, 186, 0.14)' : 'rgba(14, 18, 25, 0.34)';
        ctx.fillRect(0, y, w, 4 + ((y * 7) % 5));
      }

      // Stylized angular rock facets & subtle mineral speckles
      for (let i = 0; i < 320; i++) {
        const x = (i * 89 + 17) % w;
        const y = (i * 53 + 29) % h;
        const rw = 4 + (i % 14);
        const rh = 2 + (i % 6);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(180, 200, 224, 0.08)' : 'rgba(12, 16, 22, 0.16)';
        ctx.fillRect(x, y, rw, rh);
      }
    },
    2,
    2
  );
}

function getAlpineGrassTexture(): THREE.CanvasTexture {
  return makeEnvTex(
    'hilltop_alpine_moss',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#264937';
      ctx.fillRect(0, 0, w, h);

      // Soft mossy patches
      for (let i = 0; i < 160; i++) {
        const x = (i * 73 + 11) % w;
        const y = (i * 107 + 23) % h;
        const r = 6 + (i % 16);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(54, 114, 76, 0.28)' : 'rgba(24, 48, 36, 0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tiny alpine grass tufts & granite gravel flecks
      for (let i = 0; i < 220; i++) {
        const x = (i * 41 + 9) % w;
        const y = (i * 67 + 19) % h;
        ctx.fillStyle = i % 5 === 0 ? 'rgba(130, 148, 158, 0.18)' : 'rgba(92, 164, 108, 0.24)';
        ctx.fillRect(x, y, 3, 5);
      }
    },
    3,
    2
  );
}

function getValleyAsphaltTexture(): THREE.CanvasTexture {
  return makeEnvTex(
    'hilltop_valley_asphalt',
    512,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#1d2530';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 700; i++) {
        const x = (i * 83) % w;
        const y = (i * 47) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(6,10,16,0.1)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Faint edge gutters
      ctx.fillStyle = 'rgba(150, 185, 220, 0.18)';
      ctx.fillRect(0, 5, w, 3);
      ctx.fillRect(0, h - 8, w, 3);

      // Dashed yellow center lane lines
      ctx.fillStyle = '#e5b73b';
      for (let x = 16; x < w; x += 68) {
        ctx.beginPath();
        ctx.roundRect(x, h * 0.5 - 4, 38, 8, 3);
        ctx.fill();
      }
    },
    4,
    1
  );
}

function getBarrierStripeTexture(): THREE.CanvasTexture {
  return makeEnvTex('hilltop_barrier_stripe', 256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#fff6ec';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e63935';
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 24, h);
      ctx.lineTo(x + 24 + h * 0.6, 0);
      ctx.lineTo(x + h * 0.6, 0);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function getHighVoltageSignTexture(): THREE.CanvasTexture {
  return makeEnvTex('hilltop_hv_sign', 128, 128, (ctx, w, h) => {
    // Hazard yellow rounded plate
    ctx.fillStyle = '#ffd13b';
    ctx.fillRect(0, 0, w, h);

    // Bold black industrial border
    ctx.strokeStyle = '#1b1f26';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Crisp black warning triangle
    ctx.strokeStyle = '#1b1f26';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 20);
    ctx.lineTo(w - 22, h - 24);
    ctx.lineTo(22, h - 24);
    ctx.closePath();
    ctx.stroke();

    // Bold lightning bolt inside triangle
    ctx.fillStyle = '#1b1f26';
    ctx.beginPath();
    ctx.moveTo(w * 0.54, 38);
    ctx.lineTo(w * 0.37, 68);
    ctx.lineTo(w * 0.52, 68);
    ctx.lineTo(w * 0.44, 96);
    ctx.lineTo(w * 0.67, 62);
    ctx.lineTo(w * 0.52, 62);
    ctx.closePath();
    ctx.fill();
  });
}

function getMiniAwningTexture(): THREE.CanvasTexture {
  return makeEnvTex('hilltop_mini_awning', 128, 64, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#e88a2e' : '#fff4e0';
      ctx.fillRect(i * sw, 0, sw + 1, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, h - 8, w, 8);
  });
}

function getValleyMistTexture(): THREE.CanvasTexture {
  return makeEnvTex('hilltop_valley_mist', 256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.52, 'rgba(255,255,255,0.56)');
    grad.addColorStop(0.82, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft organic cloud wisps
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const dist = 24 + (i % 4) * 18;
      const cx = w * 0.5 + Math.cos(angle) * dist;
      const cy = h * 0.5 + Math.sin(angle) * dist;
      const r = 26 + (i % 3) * 14;
      const g2 = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g2.addColorStop(0, 'rgba(255,255,255,0.22)');
      g2.addColorStop(1, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function setShadowFlags(root: THREE.Object3D, cast = true, receive = true): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = cast;
      obj.receiveShadow = receive;
    }
  });
}

export class HilltopEnvironment {
  public readonly group = new THREE.Group();
  public readonly gateInteractiveMeshes: THREE.Object3D[] = [];

  private readonly onGateClick?: () => void;

  // Dynamic weather / power registries
  private readonly snowMeshes: THREE.Object3D[] = [];
  private readonly valleyLightMats: ValleyLightEntry[] = [];
  private readonly miniAcFans: THREE.Object3D[] = [];

  // Key shared materials synced on weather & power state
  private fenceCyanMat!: THREE.MeshStandardMaterial;
  private fenceInsulatorMat!: THREE.MeshStandardMaterial;
  private pulseBeadMat!: THREE.MeshStandardMaterial;
  private gateBeaconMat!: THREE.MeshStandardMaterial;
  private roadLampMat!: THREE.MeshStandardMaterial;
  private pharmacyCrossMat!: THREE.MeshStandardMaterial;
  private searchlightLensMat!: THREE.MeshStandardMaterial;
  private searchlightConeMat!: THREE.MeshBasicMaterial;
  private searchlightInnerMat!: THREE.MeshBasicMaterial;
  private valleyMistMat!: THREE.MeshBasicMaterial;
  private valleyMistUpperMat!: THREE.MeshBasicMaterial;
  private valleyMistMesh!: THREE.Mesh;
  private valleyMistUpperMesh!: THREE.Mesh;

  // Animated nodes & electric pulse loop
  private watchtowerHead!: THREE.Group;
  private readonly pulseBeads: THREE.Mesh[] = [];
  private readonly fenceLoopPoints: THREE.Vector3[] = [];
  private readonly fenceLoopCumLen: number[] = [];
  private fenceLoopTotalLen = 1;

  // Fence zap burst FX
  private readonly zapGroup = new THREE.Group();
  private readonly activeSparks: ZapSpark[] = [];
  private readonly zapShardGeo = new THREE.BoxGeometry(0.055, 0.055, 0.24);
  private readonly zapCoreGeo = new THREE.SphereGeometry(0.14, 10, 8);
  private readonly zapSparkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x78f6ff,
    emissiveIntensity: 5.2,
    roughness: 0.1,
  });

  // Runtime animation state
  private weatherMode: WeatherVisualMode = 'clear_pre';
  private hasPower = true;
  private elapsed = 0;
  private zapFlashTimer = 0;
  private baseFenceIntensity = 2.65;
  private baseMistOpacity = 0;
  private baseConeOpacity = 0.14;

  constructor(options?: HilltopEnvironmentOptions) {
    this.onGateClick = options?.onGateClick;
    this.group.name = 'HilltopEnvironment';
    if (this.onGateClick) {
      this.group.userData.onGateClick = this.onGateClick;
    }

    this.initDynamicMaterials();
    this.buildGraniteCliffAndAlpineSummit();
    this.buildElectricPerimeterFence();
    this.buildFortifiedGateAndWatchtower();
    this.buildSwitchbackRoadAndValleyTown();
    this.group.add(this.zapGroup);

    // Apply clean default weather & power state
    this.setWeatherAndPower('clear_pre', true);
  }

  private initDynamicMaterials(): void {
    this.fenceCyanMat = new THREE.MeshStandardMaterial({
      color: 0xdffcff,
      emissive: 0x4ef2ff,
      emissiveIntensity: 2.65,
      roughness: 0.14,
      metalness: 0.2,
    });

    this.fenceInsulatorMat = new THREE.MeshStandardMaterial({
      color: 0xe6fdff,
      emissive: 0x4ef2ff,
      emissiveIntensity: 2.8,
      roughness: 0.18,
      metalness: 0.1,
    });

    this.pulseBeadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x7ef8ff,
      emissiveIntensity: 4.5,
      roughness: 0.1,
    });

    this.gateBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d6,
      emissive: 0xffa82e,
      emissiveIntensity: 3.2,
      roughness: 0.14,
    });

    this.roadLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff4d4,
      emissive: 0xffc66b,
      emissiveIntensity: 2.5,
      roughness: 0.16,
    });

    this.pharmacyCrossMat = new THREE.MeshStandardMaterial({
      color: 0xeafff5,
      emissive: 0x4df0a0,
      emissiveIntensity: 3.3,
      roughness: 0.12,
    });

    this.searchlightLensMat = new THREE.MeshStandardMaterial({
      color: 0xfff7dc,
      emissive: 0xffca62,
      emissiveIntensity: 4.0,
      roughness: 0.12,
    });

    const beamAlphaTex = makeEnvTex('hilltop_searchlight_beam_alpha', 32, 128, (bctx) => {
      const bgrad = bctx.createLinearGradient(0, 0, 0, 128);
      bgrad.addColorStop(0.0, '#ffffff');
      bgrad.addColorStop(0.18, '#c8c8c8');
      bgrad.addColorStop(0.55, '#464646');
      bgrad.addColorStop(0.86, '#101010');
      bgrad.addColorStop(1.0, '#000000');
      bctx.fillStyle = bgrad;
      bctx.fillRect(0, 0, 32, 128);
    });

    this.searchlightConeMat = new THREE.MeshBasicMaterial({
      color: 0xffe29c,
      alphaMap: beamAlphaTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.searchlightInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfff3cc,
      alphaMap: beamAlphaTex,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const mistTex = getValleyMistTexture();
    this.valleyMistMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0x5cff68,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.valleyMistUpperMat = new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0x5cff68,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private registerValleyLight(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    this.valleyLightMats.push({
      mat,
      baseColor: mat.color.clone(),
      baseEmissive: mat.emissive.clone(),
      baseIntensity: mat.emissiveIntensity,
    });
    return mat;
  }

  private createSnowMat(): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: 0xeef7ff,
      emissive: 0x86c8eb,
      emissiveIntensity: 0.18,
      roughness: 0.56,
      metalness: 0.04,
    });
  }

  // ============================================================================
  // 1. MULTI-TIERED GRANITE CLIFF SUMMIT, ALPINE MOSS & 14 STYLIZED PINE TREES
  // ============================================================================
  private buildGraniteCliffAndAlpineSummit(): void {
    const cliffGroup = new THREE.Group();
    const graniteTex = getGraniteRockTexture();
    const mossTex = getAlpineGrassTexture();
    const snowMat = this.createSnowMat();

    const rockDark = new THREE.MeshStandardMaterial({
      map: graniteTex,
      color: 0x8493a6,
      roughness: 0.88,
      metalness: 0.08,
    });
    const rockMid = new THREE.MeshStandardMaterial({
      map: graniteTex,
      color: 0x9aa9bd,
      roughness: 0.84,
      metalness: 0.1,
    });
    const rockDeep = new THREE.MeshStandardMaterial({
      map: graniteTex,
      color: 0x677487,
      roughness: 0.9,
      metalness: 0.06,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      map: mossTex,
      roughness: 0.82,
      metalness: 0.04,
    });

    // Helper for beveled granite strata blocks
    const addRockBlock = (
      x: number,
      yTop: number,
      yBot: number,
      z: number,
      w: number,
      d: number,
      mat: THREE.Material,
      rotY = 0,
      rotZ = 0,
      rotX = 0,
      withSnowCap = false
    ) => {
      const h = Math.max(0.2, yTop - yBot);
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.18, h * 0.2)), mat);
      mesh.position.set(x, yBot + h * 0.5, z);
      mesh.rotation.set(rotX, rotY, rotZ);
      cliffGroup.add(mesh);

      if (withSnowCap) {
        const snow = new THREE.Mesh(new RoundedBoxGeometry(w * 0.92, 0.1, d * 0.92, 2, 0.04), snowMat);
        snow.position.set(x, yTop + 0.02, z);
        snow.rotation.set(rotX, rotY, rotZ);
        snow.visible = false;
        cliffGroup.add(snow);
        this.snowMeshes.push(snow);
      }
    };

    // --- A. Solid Mountain Summit Bedrock Core (strictly below Safe House plinth y = -0.76 & street y = -0.68) ---
    addRockBlock(-0.9, -0.74, -4.24, 0.05, 24.4, 13.0, rockDeep);
    addRockBlock(-0.7, -1.75, -4.26, 0.35, 25.8, 14.3, rockDark);
    addRockBlock(-0.8, -2.95, -4.28, 0.65, 27.0, 15.2, rockDeep);

    // --- B. Upper Summit Rim Shelves (flush with Safe House edges, ZERO clipping!) ---
    // North summit cliff shelf behind north wall (z ∈ [-7.4, -5.68])
    addRockBlock(-1.1, -0.1, -2.1, -6.54, 26.2, 1.72, rockMid, 0, 0, 0, true);
    // East summit cliff shelf beside east wall (x ∈ [+10.38, +12.15])
    addRockBlock(11.26, -0.1, -2.2, -0.35, 1.78, 13.9, rockMid, 0, 0, 0, true);
    // Front cliff ledge beneath front cutaway electric fence (z ∈ [+5.68, +6.68], x ∈ [-12.2, +11.9])
    addRockBlock(-0.15, -0.12, -1.75, 6.18, 24.1, 1.02, rockMid, 0, 0, 0, true);
    // West-North outer rocky shoulder (x ∈ [-14.55, -13.15], z ∈ [-6.9, +4.4])
    addRockBlock(-13.85, -0.14, -2.4, -1.25, 1.46, 11.3, rockDark, 0, 0, 0, true);
    // Compact stepped support pad directly beneath watchtower (x = -11.6, z = -2.2)
    addRockBlock(-11.6, -0.05, -0.75, -2.2, 1.38, 1.38, rockMid);

    // --- C. Sculpted Jagged Mid-Cliff Strata Buttresses & Angled Shelves ---
    const buttresses: [number, number, number, number, number, number, number, number, boolean][] = [
      // South cliff face overlooking the miniature Valley Town (z ≈ +6.3..+7.55)
      [-9.8, -0.65, -4.24, 6.72, 3.2, 1.45, 0.08, 0.05, true],
      [-6.4, -0.42, -4.24, 6.82, 3.7, 1.55, -0.07, -0.04, true],
      [-2.5, -0.58, -4.24, 6.9, 4.1, 1.65, 0.06, 0.03, true],
      [1.8, -0.38, -4.24, 6.86, 3.8, 1.55, -0.09, -0.03, true],
      [5.8, -0.52, -4.24, 6.78, 3.6, 1.6, 0.1, 0.05, true],
      [9.4, -0.62, -4.24, 6.62, 3.4, 1.75, -0.14, 0.06, true],
      // Secondary lower projecting granite crags along the south cliff foot
      [-8.2, -1.85, -4.26, 7.25, 2.9, 1.35, -0.15, 0.08, false],
      [-4.2, -1.62, -4.26, 7.36, 3.2, 1.38, 0.12, -0.06, true],
      [0.1, -1.78, -4.26, 7.42, 3.3, 1.42, -0.1, 0.05, false],
      [4.2, -1.55, -4.26, 7.32, 3.1, 1.36, 0.14, -0.05, true],
      [8.0, -1.92, -4.26, 7.2, 3.0, 1.48, -0.18, 0.07, false],
      // East cliff face cascading shelves (x ≈ +11.6..+12.35)
      [11.75, -1.15, -4.24, -4.8, 1.6, 4.1, 0.12, -0.08, true],
      [11.95, -1.0, -4.24, -0.2, 1.65, 4.5, -0.08, -0.06, true],
      [11.78, -1.25, -4.24, 4.1, 1.75, 4.2, 0.11, -0.09, true],
      // North back cliff shelves (z ≈ -7.1..-7.55)
      [-9.5, -1.15, -4.24, -7.12, 5.2, 1.45, -0.06, 0, false],
      [-2.8, -0.95, -4.24, -7.24, 6.0, 1.5, 0.05, 0, false],
      [4.4, -1.1, -4.24, -7.18, 5.6, 1.45, -0.07, 0, false],
      [10.2, -1.25, -4.24, -6.95, 3.6, 1.55, 0.14, 0, false],
      // West cliff shoulders framing the switchback slope (x ≈ -14.1..-14.8)
      [-14.35, -1.1, -4.24, -5.2, 1.6, 3.8, -0.14, 0.09, true],
      [-14.55, -1.35, -4.24, -1.2, 1.55, 4.0, 0.1, 0.1, true],
      [-14.42, -1.65, -4.24, 2.8, 1.5, 3.6, -0.12, 0.08, false],
    ];

    buttresses.forEach(([x, yTop, yBot, z, w, d, rotY, rotZ, snow], idx) => {
      const m = idx % 3 === 0 ? rockMid : idx % 3 === 1 ? rockDark : rockDeep;
      addRockBlock(x, yTop, yBot, z, w, d, m, rotY, rotZ, 0, snow);
    });

    // Faceted stylized talus rock boulders tucked around cliff corners & foothills
    const boulderGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const boulders: [number, number, number, number, number, number][] = [
      [-14.4, -3.95, 5.1, 1.4, 0.9, 1.2],
      [-11.2, -3.95, 7.65, 1.25, 0.85, 1.1],
      [-7.2, -3.98, 7.62, 1.3, 0.78, 0.95],
      [-3.1, -3.96, 7.68, 1.15, 0.82, 1.0],
      [1.2, -3.98, 7.64, 1.35, 0.76, 1.05],
      [6.4, -3.96, 7.55, 1.4, 0.88, 1.15],
      [10.8, -3.9, 6.9, 1.65, 1.15, 1.35],
      [11.6, -2.55, 5.95, 1.1, 0.8, 1.0],
      [-14.2, -0.35, -6.4, 1.0, 0.72, 0.95],
      [11.4, -0.25, -6.5, 1.05, 0.76, 0.92],
    ];
    boulders.forEach(([bx, by, bz, sx, sy, sz], i) => {
      const b = new THREE.Mesh(boulderGeo, i % 2 === 0 ? rockMid : rockDark);
      b.position.set(bx, by, bz);
      b.scale.set(sx, sy, sz);
      b.rotation.set(i * 0.4, i * 0.9, i * 0.25);
      cliffGroup.add(b);
    });

    // --- D. Dark Mossy Alpine Grass Summit Strips (bordering North, East, Front Ledge & NW Slope) ---
    const addMossStrip = (x: number, yTop: number, z: number, w: number, d: number, rotY = 0) => {
      const strip = new THREE.Mesh(new RoundedBoxGeometry(w, 0.14, d, 2, 0.05), mossMat);
      strip.position.set(x, yTop - 0.07, z);
      strip.rotation.y = rotY;
      cliffGroup.add(strip);

      // Matching thin frost-snow blanket when blizzard hits!
      const snowStrip = new THREE.Mesh(new RoundedBoxGeometry(w * 0.96, 0.075, d * 0.94, 2, 0.03), snowMat);
      snowStrip.position.set(x, yTop + 0.025, z);
      snowStrip.rotation.y = rotY;
      snowStrip.visible = false;
      cliffGroup.add(snowStrip);
      this.snowMeshes.push(snowStrip);
    };

    // North alpine grass border (z ∈ [-7.2, -5.65])
    addMossStrip(-0.9, -0.05, -6.42, 25.2, 1.55);
    // East alpine grass border (x ∈ [+10.38, +11.92])
    addMossStrip(11.15, -0.05, -0.15, 1.54, 13.1);
    // Front cliff ledge alpine grass strip (z ∈ [+5.68, +6.58], cleanly stopping at x = -11.0 before road apron)
    addMossStrip(0.35, -0.06, 6.12, 22.65, 0.92);
    // Northwest outer alpine grass terrace (x ∈ [-14.32, -13.18], z ∈ [-6.85, +2.0])
    addMossStrip(-13.75, -0.09, -2.4, 1.18, 8.9);

    // --- E. 14 Stylized Blind-Box Pine Trees (3-tier emerald cones + wood trunk + top snow-cap in snowMeshes[]) ---
    const trunkGeo = new THREE.CylinderGeometry(0.09, 0.15, 0.62, 8);
    const coneBotGeo = new THREE.ConeGeometry(0.68, 0.95, 9);
    const coneMidGeo = new THREE.ConeGeometry(0.54, 0.84, 9);
    const coneTopGeo = new THREE.ConeGeometry(0.39, 0.72, 9);
    const snowTopGeo = new THREE.ConeGeometry(0.415, 0.44, 9);
    const snowMidGeo = new THREE.ConeGeometry(0.555, 0.24, 9);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3e28, roughness: 0.85 });
    const pineBotMat = new THREE.MeshStandardMaterial({ color: 0x1a4a35, roughness: 0.74 });
    const pineMidMat = new THREE.MeshStandardMaterial({ color: 0x225c42, roughness: 0.72 });
    const pineTopMat = new THREE.MeshStandardMaterial({ color: 0x2d7050, roughness: 0.68 });

    const pineSpecs: [number, number, number, number][] = [
      // North Summit Rim (4 trees)
      [-12.65, -0.06, -6.58, 1.06],
      [-6.85, -0.06, -6.68, 1.18],
      [1.85, -0.06, -6.62, 1.12],
      [10.85, -0.06, -6.52, 1.02],
      // East Summit Slope (3 trees)
      [11.42, -0.06, -2.65, 1.08],
      [11.52, -0.06, 1.75, 0.96],
      [11.35, -0.06, 5.45, 0.88],
      // Northwest & West Cliff Shoulders (3 trees, clear of watchtower & zombie patrol zone!)
      [-13.88, -0.1, -5.05, 1.1],
      [-14.08, -0.1, -2.45, 0.95],
      [-13.92, -0.1, 0.65, 0.86],
      // Lower Slope Corners & Valley Foothills (4 trees, zero storefront obstruction!)
      [10.05, -0.62, 6.68, 0.82],
      [8.35, -4.2, 8.55, 0.92],
      [7.15, -4.2, 11.45, 0.78],
      [-13.72, -4.2, 9.25, 0.84],
    ];

    pineSpecs.forEach(([px, py, pz, scale], idx) => {
      const tree = new THREE.Group();
      tree.position.set(px, py, pz);
      tree.scale.setScalar(scale);
      tree.rotation.y = idx * 1.17;

      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.31;
      const c1 = new THREE.Mesh(coneBotGeo, pineBotMat);
      c1.position.y = 0.86;
      const c2 = new THREE.Mesh(coneMidGeo, pineMidMat);
      c2.position.y = 1.38;
      const c3 = new THREE.Mesh(coneTopGeo, pineTopMat);
      c3.position.y = 1.86;

      // Top & mid thin snow-cap cone overlays (hidden unless blizzard!)
      const snowTop = new THREE.Mesh(snowTopGeo, snowMat);
      snowTop.position.y = 2.02;
      snowTop.visible = false;

      const snowMid = new THREE.Mesh(snowMidGeo, snowMat);
      snowMid.position.y = 1.68;
      snowMid.visible = false;

      this.snowMeshes.push(snowTop, snowMid);
      tree.add(trunk, c1, c2, c3, snowTop, snowMid);
      cliffGroup.add(tree);
    });

    setShadowFlags(cliffGroup, true, true);
    // Prune shadow-casting on snow caps and distant valley-floor pines to keep the shadow pass lean
    for (const snow of this.snowMeshes) {
      snow.castShadow = false;
    }
    cliffGroup.traverse((obj) => {
      if (obj instanceof THREE.Group && obj.position.y < -1.0) {
        setShadowFlags(obj, false, true);
      }
    });
    this.group.add(cliffGroup);
  }

  // ============================================================================
  // 2. 360° HIGH-VOLTAGE ELECTRIC PERIMETER FENCE (ZERO INDOOR OCCLUSION!)
  // ============================================================================
  private buildElectricPerimeterFence(): void {
    const fenceGroup = new THREE.Group();

    const postSteelMat = new THREE.MeshStandardMaterial({ color: 0x34404e, roughness: 0.4, metalness: 0.74 });
    const meshWireMat = new THREE.MeshStandardMaterial({ color: 0x6f7f90, roughness: 0.36, metalness: 0.78 });
    const curbMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      color: 0x8d97a3,
      roughness: 0.76,
      metalness: 0.08,
    });

    const footingGeo = new RoundedBoxGeometry(0.22, 0.16, 0.22, 2, 0.03);
    const tallPostGeo = new THREE.CylinderGeometry(0.042, 0.052, 2.05, 8);
    const armGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.44, 8);
    const shortPostGeo = new THREE.CylinderGeometry(0.038, 0.046, 0.62, 8);
    const tallInsulatorGeo = new THREE.SphereGeometry(0.052, 10, 8);
    const shortInsulatorGeo = new THREE.SphereGeometry(0.042, 10, 8);

    const minX = -10.85;
    const maxX = 10.95;
    const minZ = -6.25;
    const maxZ = 6.15;
    const gateZStart = 1.65;
    const gateZEnd = 4.15;

    // Helper: create a tall industrial fence post with outward-angled electric arm + cyan insulators
    const addTallPost = (x: number, z: number, outX: number, outZ: number) => {
      const pGroup = new THREE.Group();
      pGroup.position.set(x, -0.05, z);

      const foot = new THREE.Mesh(footingGeo, curbMat);
      foot.position.y = 0.08;
      const post = new THREE.Mesh(tallPostGeo, postSteelMat);
      post.position.y = 1.025;
      pGroup.add(foot, post);

      // Angled security arm tilting outward by ~38°
      const arm = new THREE.Mesh(armGeo, postSteelMat);
      const len = Math.hypot(outX, outZ) || 1;
      const nx = outX / len;
      const nz = outZ / len;
      const tilt = 0.65;
      arm.position.set(nx * 0.13, 2.18, nz * 0.13);
      arm.rotation.z = -nx * tilt;
      arm.rotation.x = nz * tilt;
      pGroup.add(arm);

      // Ceramic glowing cyan insulators on top arm & upper rail
      const insMain = new THREE.Mesh(tallInsulatorGeo, this.fenceInsulatorMat);
      insMain.position.set(0, 1.98, 0);
      const insTip = new THREE.Mesh(tallInsulatorGeo, this.fenceInsulatorMat);
      insTip.position.set(nx * 0.24, 2.34, nz * 0.24);
      const insMid = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      insMid.position.set(0, 1.54, 0);
      pGroup.add(insMain, insTip, insMid);

      fenceGroup.add(pGroup);
    };

    // Helper: create a continuous horizontal wire cylinder between two 3D points
    const addWireSpan = (p1: THREE.Vector3, p2: THREE.Vector3, radius: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.001) return;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), mat);
      wire.position.copy(p1).addScaledVector(dir, 0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      fenceGroup.add(wire);
    };

    // Helper: build an entire tall industrial fence segment along a straight line
    const addTallSegment = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      outX: number,
      outZ: number,
      spacing = 2.2
    ) => {
      const dist = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(2, Math.round(dist / spacing));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        addTallPost(THREE.MathUtils.lerp(x1, x2, t), THREE.MathUtils.lerp(z1, z2, t), outX, outZ);
      }

      // 3 horizontal steel mesh wires
      for (const wy of [0.46, 1.0, 1.5]) {
        addWireSpan(new THREE.Vector3(x1, wy, z1), new THREE.Vector3(x2, wy, z2), 0.014, meshWireMat);
      }

      // Subtle vertical mesh ribs every 0.72 units for authentic chainlink-security readability
      const ribCount = Math.max(2, Math.floor(dist / 0.75));
      for (let i = 1; i < ribCount; i++) {
        const t = i / ribCount;
        const rx = THREE.MathUtils.lerp(x1, x2, t);
        const rz = THREE.MathUtils.lerp(z1, z2, t);
        addWireSpan(new THREE.Vector3(rx, 0.22, rz), new THREE.Vector3(rx, 1.54, rz), 0.008, meshWireMat);
      }

      // 2 slim glowing cyan energized wire rails (main crest + outer angled arm crest!)
      const len = Math.hypot(outX, outZ) || 1;
      const nx = outX / len;
      const nz = outZ / len;
      addWireSpan(new THREE.Vector3(x1, 1.93, z1), new THREE.Vector3(x2, 1.93, z2), 0.024, this.fenceCyanMat);
      addWireSpan(
        new THREE.Vector3(x1 + nx * 0.24, 2.29, z1 + nz * 0.24),
        new THREE.Vector3(x2 + nx * 0.24, 2.29, z2 + nz * 0.24),
        0.022,
        this.fenceCyanMat
      );
    };

    // 1) Back tall segment (z = -6.25, facing -Z)
    addTallSegment(minX, minZ, maxX, minZ, 0, -1, 2.18);
    // 2) East tall segment (x = +10.95, facing +X, stopping cleanly at z = +5.15 before stepping down to front cutaway!)
    addTallSegment(maxX, minZ, maxX, 5.15, 1, 0, 2.28);
    // 3) West-North tall segment (x = -10.85, z ∈ [-6.25, +1.65], facing -X)
    addTallSegment(minX, minZ, minX, gateZStart, -1, 0, 1.98);

    // 4) Front Cutaway Segment (z = +6.15, x ∈ [-10.85, +10.95], ZERO indoor occlusion!)
    const frontWidth = maxX - minX;
    const frontCurb = new THREE.Mesh(new RoundedBoxGeometry(frontWidth + 0.24, 0.24, 0.22, 2, 0.03), curbMat);
    frontCurb.position.set((minX + maxX) * 0.5, 0.06, maxZ);
    fenceGroup.add(frontCurb);

    const frontSteps = 10;
    for (let i = 0; i <= frontSteps; i++) {
      const fx = THREE.MathUtils.lerp(minX, maxX, i / frontSteps);
      const sp = new THREE.Mesh(shortPostGeo, postSteelMat);
      sp.position.set(fx, 0.26, maxZ);
      const topNub = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      topNub.position.set(fx, 0.56, maxZ);
      const lowNub = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      lowNub.scale.setScalar(0.75);
      lowNub.position.set(fx, 0.34, maxZ);
      fenceGroup.add(sp, topNub, lowNub);
    }
    // Thin steel lower wire + crisp glowing cyan electric wire at y = 0.56!
    addWireSpan(new THREE.Vector3(minX, 0.34, maxZ), new THREE.Vector3(maxX, 0.34, maxZ), 0.013, meshWireMat);
    addWireSpan(new THREE.Vector3(minX, 0.56, maxZ), new THREE.Vector3(maxX, 0.56, maxZ), 0.022, this.fenceCyanMat);

    // 5) East-South cutaway transition (x = +10.95, z = +5.15 -> +6.15)
    const eastEndCurb = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 1.12, 2, 0.03), curbMat);
    eastEndCurb.position.set(maxX, 0.06, 5.65);
    fenceGroup.add(eastEndCurb);
    addWireSpan(new THREE.Vector3(maxX, 1.93, 5.15), new THREE.Vector3(maxX, 0.56, maxZ), 0.022, this.fenceCyanMat);
    addWireSpan(new THREE.Vector3(maxX, 1.0, 5.15), new THREE.Vector3(maxX, 0.34, maxZ), 0.013, meshWireMat);

    // 6) West-South cutaway segment connecting south gate pillar (z = +4.15) to front-left corner (z = +6.15)
    const westSouthCurb = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 2.05, 2, 0.03), curbMat);
    westSouthCurb.position.set(minX, 0.06, 5.15);
    fenceGroup.add(westSouthCurb);
    for (const wz of [5.15]) {
      const sp = new THREE.Mesh(shortPostGeo, postSteelMat);
      sp.position.set(minX, 0.26, wz);
      const topNub = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      topNub.position.set(minX, 0.56, wz);
      fenceGroup.add(sp, topNub);
    }
    addWireSpan(new THREE.Vector3(minX, 0.34, gateZEnd), new THREE.Vector3(minX, 0.34, maxZ), 0.013, meshWireMat);
    addWireSpan(new THREE.Vector3(minX, 0.56, gateZEnd), new THREE.Vector3(minX, 0.56, maxZ), 0.022, this.fenceCyanMat);
    // Vertical energized feeder up the south & north gate pillars connecting to overhead gate conduit!
    addWireSpan(new THREE.Vector3(minX, 0.56, gateZEnd), new THREE.Vector3(minX, 2.98, gateZEnd), 0.02, this.fenceCyanMat);
    addWireSpan(
      new THREE.Vector3(minX, 2.98, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZStart),
      0.022,
      this.fenceCyanMat
    );
    addWireSpan(
      new THREE.Vector3(minX, 2.98, gateZStart),
      new THREE.Vector3(minX, 1.93, gateZStart),
      0.02,
      this.fenceCyanMat
    );

    // --- 7. Animated Electric Pulse Beads (4 glowing cyan-white orbs zipping around 360° wire!) ---
    this.fenceLoopPoints.push(
      new THREE.Vector3(minX, 1.93, minZ),
      new THREE.Vector3(maxX, 1.93, minZ),
      new THREE.Vector3(maxX, 1.93, 5.15),
      new THREE.Vector3(maxX, 0.56, maxZ),
      new THREE.Vector3(minX, 0.56, maxZ),
      new THREE.Vector3(minX, 0.56, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZStart),
      new THREE.Vector3(minX, 1.93, gateZStart),
      new THREE.Vector3(minX, 1.93, minZ)
    );

    let acc = 0;
    this.fenceLoopCumLen.push(0);
    for (let i = 1; i < this.fenceLoopPoints.length; i++) {
      acc += this.fenceLoopPoints[i - 1].distanceTo(this.fenceLoopPoints[i]);
      this.fenceLoopCumLen.push(acc);
    }
    this.fenceLoopTotalLen = Math.max(1, acc);

    const beadGeo = new THREE.SphereGeometry(0.085, 10, 8);
    for (let i = 0; i < 4; i++) {
      const bead = new THREE.Mesh(beadGeo, this.pulseBeadMat);
      bead.castShadow = false;
      bead.receiveShadow = false;
      this.pulseBeads.push(bead);
      fenceGroup.add(bead);
    }

    // Thin electric wires, mesh ribs & insulators do not need shadow-map casting (big shadow-pass savings!)
    setShadowFlags(fenceGroup, false, true);
    for (const bead of this.pulseBeads) {
      bead.castShadow = false;
      bead.receiveShadow = false;
    }
    this.group.add(fenceGroup);
  }

  private sampleFenceLoop(dist: number, out: THREE.Vector3): THREE.Vector3 {
    const wrapped = ((dist % this.fenceLoopTotalLen) + this.fenceLoopTotalLen) % this.fenceLoopTotalLen;
    for (let i = 1; i < this.fenceLoopCumLen.length; i++) {
      if (wrapped <= this.fenceLoopCumLen[i]) {
        const segStart = this.fenceLoopCumLen[i - 1];
        const segLen = Math.max(0.0001, this.fenceLoopCumLen[i] - segStart);
        const t = (wrapped - segStart) / segLen;
        return out.lerpVectors(this.fenceLoopPoints[i - 1], this.fenceLoopPoints[i], t);
      }
    }
    return out.copy(this.fenceLoopPoints[0]);
  }

  // ============================================================================
  // 3. FORTIFIED MOUNTAIN GATE, STRIPED BARRIER ARM & SEARCHLIGHT WATCHTOWER
  // ============================================================================
  private buildFortifiedGateAndWatchtower(): void {
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.42, metalness: 0.72 });
    const steelMid = new THREE.MeshStandardMaterial({ color: 0x4b5969, roughness: 0.36, metalness: 0.74 });
    const concreteMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      color: 0x9da7b2,
      roughness: 0.76,
      metalness: 0.08,
    });
    const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.48, metalness: 0.14 });
    const barrierMat = new THREE.MeshStandardMaterial({ map: getBarrierStripeTexture(), roughness: 0.36, metalness: 0.16 });
    const hvSignMat = new THREE.MeshStandardMaterial({
      map: getHighVoltageSignTexture(),
      emissive: 0xffc83b,
      emissiveIntensity: 0.32,
      roughness: 0.34,
    });
    const boomBoxMat = new THREE.MeshStandardMaterial({ color: 0xe6a629, roughness: 0.38, metalness: 0.3 });

    // --- A. Fortified Mountain Gate Assembly at x = -10.85, z = +2.90 ---
    const gateGroup = new THREE.Group();
    gateGroup.position.set(-10.85, -0.04, 2.9);

    // Twin tall concrete-steel fortified gate pillars (h = 3.1) at local z = -1.25 (+1.65) and +1.25 (+4.15)
    for (const pz of [-1.25, 1.25]) {
      const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.46, 3.1, 0.46, 2, 0.04), concreteMat);
      pillar.position.set(0, 1.55, pz);

      // Base yellow-black hazard armored plinth collar
      const baseCollar = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.42, 0.56, 2, 0.03), hazardMat);
      baseCollar.position.set(0, 0.21, pz);

      // Steel reinforcement bands & top cap
      const midBand = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.14, 0.5, 2, 0.02), steelDark);
      midBand.position.set(0, 1.65, pz);
      const topCap = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.14, 0.56, 2, 0.03), steelDark);
      topCap.position.set(0, 3.12, pz);

      // Glowing amber warning beacon dome + protective cage atop each pillar
      const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.1, 10), steelMid);
      beaconBase.position.set(0, 3.22, pz);
      const beaconDome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), this.gateBeaconMat);
      beaconDome.scale.set(1, 1.15, 1);
      beaconDome.position.set(0, 3.34, pz);

      gateGroup.add(pillar, baseCollar, midBand, topCap, beaconBase, beaconDome);
    }

    // Overhead reinforced gantry lintel spanning twin pillars at y = 2.96
    const gantryBeam = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.22, 2.66, 2, 0.03), steelDark);
    gantryBeam.position.set(0, 2.96, 0);
    const gantryHazard = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 2.08), hazardMat);
    gantryHazard.position.set(0, 2.94, 0);
    gateGroup.add(gantryBeam, gantryHazard);

    // Hazard yellow-black fortified steel gate leaves (slightly ajar for welcoming passage!)
    const buildGateLeaf = (hingeZ: number, swingDir: number) => {
      const leafPivot = new THREE.Group();
      leafPivot.position.set(0, 0.06, hingeZ);
      leafPivot.rotation.y = swingDir * 0.55; // angled slightly open outward

      const leafW = 0.88;
      const frame = new THREE.Mesh(new RoundedBoxGeometry(0.09, 1.82, leafW, 2, 0.02), steelDark);
      frame.position.set(0, 0.91, -swingDir * (leafW * 0.5));
      const kickPlate = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.44, leafW - 0.06, 2, 0.015), hazardMat);
      kickPlate.position.set(0, 0.34, -swingDir * (leafW * 0.5));

      // Horizontal steel security louvers
      for (const barY of [0.82, 1.16, 1.5]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, leafW - 0.1), steelMid);
        bar.position.set(0, barY, -swingDir * (leafW * 0.5));
        leafPivot.add(bar);
      }

      leafPivot.add(frame, kickPlate);
      gateGroup.add(leafPivot);
    };
    buildGateLeaf(-1.0, -1);
    buildGateLeaf(1.0, 1);

    // Mechanical Red-White Striped Barrier Arm & Yellow Motor Box mounted on west side of north pillar
    const boomBox = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.98, 0.38, 2, 0.04), boomBoxMat);
    boomBox.position.set(-0.36, 0.49, -1.38);
    const boomCap = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.1, 0.42, 2, 0.02), steelDark);
    boomCap.position.set(-0.36, 1.0, -1.38);

    const armPivot = new THREE.Group();
    armPivot.position.set(-0.42, 0.86, -1.26);
    armPivot.rotation.x = -0.58; // tilted up at ~33° cleanly clearing the path while unmistakable!

    const barrierArm = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.11, 2.55, 2, 0.02), barrierMat);
    barrierArm.position.set(0, 0, 1.24);
    const armCounterweight = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.16, 0.32, 2, 0.02), steelDark);
    armCounterweight.position.set(0, 0, -0.18);
    const armTipLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd6d6, emissive: 0xff3b3b, emissiveIntensity: 3.0 })
    );
    armTipLed.position.set(0, 0, 2.52);
    armPivot.add(barrierArm, armCounterweight, armTipLed);
    gateGroup.add(boomBox, boomCap, armPivot);

    // High-Voltage Yellow Lightning Warning Sign mounted on north gate pillar west face!
    const hvSignPlate = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.54, 0.54, 2, 0.015), hvSignMat);
    hvSignPlate.position.set(-0.26, 1.98, -1.25);
    gateGroup.add(hvSignPlate);

    // Second crisp HV plaque mounted on south front fence corner for extra readability
    const hvSignSouth = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.42, 0.42, 2, 0.01), hvSignMat);
    hvSignSouth.position.set(-0.26, 1.92, 1.25);
    gateGroup.add(hvSignSouth);

    setShadowFlags(gateGroup, true, true);

    // Invisible generous click hitbox covering the fortified gate & barrier arm for crisp clicking!
    const gateClickBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 3.4, 3.1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    gateClickBox.position.set(-0.15, 1.65, 0);
    gateClickBox.castShadow = false;
    gateClickBox.receiveShadow = false;
    gateGroup.add(gateClickBox);

    // Push ALL Mesh leaves into gateInteractiveMeshes (required because DioramaEngine raycasts non-recursively!)
    gateGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.gateInteractiveMeshes.push(child);
      }
    });
    this.group.add(gateGroup);

    // --- B. Guard Watchtower (`x = -11.6, z = -2.2`, h = 4.3) with Sweeping Volumetric Searchlight ---
    const towerGroup = new THREE.Group();
    towerGroup.position.set(-11.6, -0.04, -2.2);

    const legBotOff = 0.48;
    const legTopOff = 0.36;
    const platformY = 3.18;

    // 4 tapered steel corner legs
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [cx, cz] of corners) {
      const pBot = new THREE.Vector3(cx * legBotOff, 0, cz * legBotOff);
      const pTop = new THREE.Vector3(cx * legTopOff, platformY, cz * legTopOff);
      const dir = new THREE.Vector3().subVectors(pTop, pBot);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, dir.length(), 8), steelDark);
      leg.position.copy(pBot).addScaledVector(dir, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      towerGroup.add(leg);
    }

    // 3 Tiers of horizontal & diagonal X-bracing steel lattice struts
    const addStrut = (a: THREE.Vector3, b: THREE.Vector3, r = 0.022) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), steelMid);
      strut.position.copy(a).addScaledVector(dir, 0.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      towerGroup.add(strut);
    };

    const tierYs = [0.22, 1.18, 2.18, platformY - 0.06];
    for (let t = 0; t < tierYs.length; t++) {
      const y = tierYs[t];
      const off = THREE.MathUtils.lerp(legBotOff, legTopOff, y / platformY);
      const ring = corners.map(([cx, cz]) => new THREE.Vector3(cx * off, y, cz * off));
      for (let c = 0; c < 4; c++) {
        addStrut(ring[c], ring[(c + 1) % 4], 0.025);
      }
      if (t < tierYs.length - 1) {
        const yNext = tierYs[t + 1];
        const offNext = THREE.MathUtils.lerp(legBotOff, legTopOff, yNext / platformY);
        const nextRing = corners.map(([cx, cz]) => new THREE.Vector3(cx * offNext, yNext, cz * offNext));
        for (let c = 0; c < 4; c++) {
          const nextIdx = (c + 1) % 4;
          addStrut(ring[c], nextRing[nextIdx], 0.018);
          addStrut(ring[nextIdx], nextRing[c], 0.018);
        }
      }
    }

    // Elevated Lookout Deck + Guard Rail + Mini Armored Lookout Booth (total height ~4.30)
    const deck = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.12, 1.18, 2, 0.03), steelDark);
    deck.position.y = platformY;
    const deckHazard = new THREE.Mesh(new RoundedBoxGeometry(1.22, 0.055, 1.22, 2, 0.015), hazardMat);
    deckHazard.position.y = platformY - 0.04;
    towerGroup.add(deck, deckHazard);

    // Lookout booth body (y = 3.24 .. 4.18) + angled peaked cap (y = 4.30)
    const boothBody = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.94, 0.84, 2, 0.04), steelMid);
    boothBody.position.y = platformY + 0.52;
    const boothWindow = new THREE.Mesh(
      new RoundedBoxGeometry(0.88, 0.28, 0.88, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xdcf7ff,
        emissive: 0x52d6ff,
        emissiveIntensity: 1.55,
        roughness: 0.14,
      })
    );
    boothWindow.position.y = platformY + 0.68;

    const boothRoof = new THREE.Mesh(new RoundedBoxGeometry(1.04, 0.14, 1.04, 2, 0.03), steelDark);
    boothRoof.position.y = platformY + 1.04;

    // Blizzard snow cap on watchtower roof!
    const towerSnow = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.08, 1.0, 2, 0.03), this.createSnowMat());
    towerSnow.position.y = platformY + 1.13;
    towerSnow.visible = false;
    this.snowMeshes.push(towerSnow);

    // Compact rooftop radar antenna + warning tip
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.55, 6), steelMid);
    antenna.position.set(0.26, platformY + 1.36, -0.22);
    const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), this.gateBeaconMat);
    antennaTip.position.set(0.26, platformY + 1.64, -0.22);

    // Deck corner guardrail posts
    for (const [rx, rz] of corners) {
      const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6), steelDark);
      rp.position.set(rx * 0.54, platformY + 0.26, rz * 0.54);
      towerGroup.add(rp);
    }
    const railTop = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.032, 1.12, 1, 0.01), steelDark);
    railTop.position.y = platformY + 0.46;

    towerGroup.add(boothBody, boothWindow, boothRoof, towerSnow, antenna, antennaTip, railTop);

    // Sweeping Searchlight Turret mounted on SW deck rail (y = 3.55, sweeping west road & slope!)
    this.watchtowerHead = new THREE.Group();
    this.watchtowerHead.position.set(-0.46, platformY + 0.36, 0.44);

    const turretYoke = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.18, 0.18, 2, 0.03), steelDark);
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.34, 12), steelDark);
    lampHousing.rotation.x = Math.PI * 0.5;
    lampHousing.position.set(0, 0, 0.08);

    const lampLens = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.04, 14), this.searchlightLensMat);
    lampLens.rotation.x = Math.PI * 0.5;
    lampLens.position.set(0, 0, 0.25);

    // Translucent Additive Volumetric Searchlight Cone (ZERO PointLights, soft alpha-fade!)
    const coneLen = 5.4;
    const coneGeo = new THREE.ConeGeometry(1.32, coneLen, 24, 1, true);
    // Orient cone so apex starts at origin and expands along +Z
    coneGeo.translate(0, -coneLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI * 0.5);

    const outerCone = new THREE.Mesh(coneGeo, this.searchlightConeMat);
    outerCone.position.set(0, 0, 0.25);
    outerCone.castShadow = false;
    outerCone.receiveShadow = false;

    const innerConeGeo = new THREE.ConeGeometry(0.58, coneLen * 0.85, 16, 1, true);
    innerConeGeo.translate(0, -coneLen * 0.425, 0);
    innerConeGeo.rotateX(-Math.PI * 0.5);
    const innerCone = new THREE.Mesh(innerConeGeo, this.searchlightInnerMat);
    innerCone.position.set(0, 0, 0.25);
    innerCone.castShadow = false;
    innerCone.receiveShadow = false;

    const beamPitchGroup = new THREE.Group();
    beamPitchGroup.rotation.x = 0.62; // aims down onto mountain gate, west slope & switchback road!
    beamPitchGroup.add(lampHousing, lampLens, outerCone, innerCone);

    this.watchtowerHead.add(turretYoke, beamPitchGroup);
    towerGroup.add(this.watchtowerHead);

    setShadowFlags(towerGroup, true, true);
    towerGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.CylinderGeometry) {
        // Keep vertical corner legs casting shadow, prune ultra-thin diagonal X-bracing struts
        const params = obj.geometry.parameters as { radiusTop?: number };
        if ((params.radiusTop ?? 1) <= 0.026) {
          obj.castShadow = false;
        }
      }
    });
    outerCone.castShadow = false;
    outerCone.receiveShadow = false;
    innerCone.castShadow = false;
    innerCone.receiveShadow = false;
    this.group.add(towerGroup);
  }

  // ============================================================================
  // 4. WINDING S-CURVE SWITCHBACK ROAD & MINIATURE VALLEY TOWN BELOW (y = -4.2)
  // ============================================================================
  private buildSwitchbackRoadAndValleyTown(): void {
    const worldGroup = new THREE.Group();
    const snowMat = this.createSnowMat();

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x222a36,
      roughness: 0.34,
      metalness: 0.16,
    });
    const retainingWallMat = new THREE.MeshStandardMaterial({
      map: getGraniteRockTexture(),
      color: 0x6f7e91,
      roughness: 0.88,
      metalness: 0.08,
    });
    const guardrailMat = new THREE.MeshStandardMaterial({ color: 0xc2d0de, roughness: 0.28, metalness: 0.78 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x293340, roughness: 0.42, metalness: 0.68 });
    const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xebc044, roughness: 0.5 });

    // --- A. Winding S-Curve Mountain Switchback Road (y = -0.05 -> -4.16) ---
    // Top paved driveway apron connecting Fortified Gate (-11.0, 2.9) cleanly to switchback start (-12.6, 4.8)
    const apron = new THREE.Mesh(new RoundedBoxGeometry(2.2, 0.16, 2.6, 2, 0.04), asphaltMat);
    apron.position.set(-12.25, -0.12, 4.35);
    apron.rotation.y = 0.24;
    worldGroup.add(apron);

    const roadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12.6, -0.05, 4.8),
      new THREE.Vector3(-13.68, -0.68, 6.08),
      new THREE.Vector3(-12.18, -1.68, 7.05),
      new THREE.Vector3(-13.52, -2.78, 8.15),
      new THREE.Vector3(-13.22, -3.68, 9.62),
      new THREE.Vector3(-11.88, -4.16, 10.58),
    ]);

    const segCount = 30;
    const roadWidth = 1.56;
    const curvePts = roadCurve.getSpacedPoints(segCount);
    const outerRailPts: THREE.Vector3[] = [];
    const upVec = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < segCount; i++) {
      const p0 = curvePts[i];
      const p1 = curvePts[i + 1];
      const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const segVec = new THREE.Vector3().subVectors(p1, p0);
      const segLen = segVec.length();
      const horizLen = Math.hypot(segVec.x, segVec.z);
      const yaw = Math.atan2(segVec.x, segVec.z);
      const pitch = -Math.atan2(segVec.y, Math.max(0.001, horizLen));

      // Solid stone retaining embankment beneath each road segment down to valley floor y = -4.28!
      const wallH = Math.max(0.18, mid.y - -4.28);
      const support = new THREE.Mesh(
        new RoundedBoxGeometry(roadWidth * 0.96, wallH, segLen + 0.22, 1, 0.03),
        retainingWallMat
      );
      support.position.set(mid.x, -4.28 + wallH * 0.5, mid.z);
      support.rotation.y = yaw;
      worldGroup.add(support);

      // Sloped asphalt road slab
      const slabHolder = new THREE.Group();
      slabHolder.position.copy(mid);
      slabHolder.rotation.order = 'YXZ';
      slabHolder.rotation.y = yaw;
      slabHolder.rotation.x = pitch;

      const deck = new THREE.Mesh(
        new RoundedBoxGeometry(roadWidth, 0.14, segLen + 0.18, 2, 0.025),
        asphaltMat
      );
      deck.position.y = -0.05;
      slabHolder.add(deck);

      // Dashed yellow centerline markings on alternating road segments
      if (i % 2 === 0) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, segLen * 0.62), yellowLineMat);
        dash.position.y = 0.026;
        slabHolder.add(dash);
      }

      // Outer drop-off silver metal guardrail stanchions (tz > 0 monotonically, so sideRight consistently hugs outer SW/W cliff edge!)
      const tangentHoriz = new THREE.Vector3(segVec.x, 0, segVec.z).normalize();
      const sideRight = new THREE.Vector3().crossVectors(tangentHoriz, upVec).normalize();
      const railAnchor = mid.clone().addScaledVector(sideRight, roadWidth * 0.46);
      railAnchor.y += 0.24;
      outerRailPts.push(railAnchor);

      if (i % 3 === 0) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 6), guardrailMat);
        post.position.set(railAnchor.x, mid.y + 0.14, railAnchor.z);
        worldGroup.add(post);
      }

      worldGroup.add(slabHolder);
    }

    // Continuous sleek silver metal guardrail ribbon along outer cliff edge of switchback
    if (outerRailPts.length >= 2) {
      const railCurve = new THREE.CatmullRomCurve3(outerRailPts);
      const railTube = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 36, 0.032, 6, false), guardrailMat);
      worldGroup.add(railTube);
    }

    // 5 Tiny Glowing Warm Roadside Streetlamps along the switchback curve!
    const lampFracs = [0.13, 0.31, 0.5, 0.71, 0.89];
    const lampPoleGeo = new THREE.CylinderGeometry(0.028, 0.038, 1.05, 8);
    const lampGlobeGeo = new THREE.SphereGeometry(0.088, 10, 8);
    for (const frac of lampFracs) {
      const pt = roadCurve.getPointAt(frac);
      const tan = roadCurve.getTangentAt(frac);
      const tanH = new THREE.Vector3(tan.x, 0, tan.z).normalize();
      const sideOut = new THREE.Vector3().crossVectors(tanH, upVec).normalize();
      const lp = pt.clone().addScaledVector(sideOut, roadWidth * 0.52);

      const lamp = new THREE.Group();
      lamp.position.set(lp.x, pt.y, lp.z);
      const pole = new THREE.Mesh(lampPoleGeo, poleMat);
      pole.position.y = 0.52;
      const armYaw = Math.atan2(-sideOut.x, -sideOut.z);
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.05, 0.28, 1, 0.01), poleMat);
      arm.position.set(-sideOut.x * 0.12, 1.04, -sideOut.z * 0.12);
      arm.rotation.y = armYaw;
      const globe = new THREE.Mesh(lampGlobeGeo, this.roadLampMat);
      globe.position.set(-sideOut.x * 0.22, 0.98, -sideOut.z * 0.22);
      lamp.add(pole, arm, globe);
      worldGroup.add(lamp);
    }

    // --- B. Miniature Valley Town Terrace Plinth (y = -4.2, x ∈ [-14.2, +7.6], z ∈ [+7.2, +12.6]) ---
    const valleyY = -4.2;
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x202936, roughness: 0.84, metalness: 0.12 });
    const plinthTrimMat = new THREE.MeshStandardMaterial({ color: 0x364457, roughness: 0.44, metalness: 0.54 });
    const valleyGroundMat = new THREE.MeshStandardMaterial({
      map: getAlpineGrassTexture(),
      color: 0x7c9487,
      roughness: 0.86,
    });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.62, metalness: 0.1 });

    // Sculpted dark-slate valley plinth (22.0 × 0.64 × 5.6 centered at x = -3.3, z = +9.9)
    const valleyPlinth = new THREE.Mesh(new RoundedBoxGeometry(22.0, 0.64, 5.6, 3, 0.08), plinthMat);
    valleyPlinth.position.set(-3.3, valleyY - 0.32, 9.9);
    const valleyLip = new THREE.Mesh(new RoundedBoxGeometry(22.18, 0.12, 5.78, 2, 0.03), plinthTrimMat);
    valleyLip.position.set(-3.3, valleyY - 0.6, 9.9);
    const valleyGrassBed = new THREE.Mesh(new RoundedBoxGeometry(21.7, 0.06, 5.3, 2, 0.02), valleyGroundMat);
    valleyGrassBed.position.set(-3.3, valleyY + 0.01, 9.9);
    worldGroup.add(valleyPlinth, valleyLip, valleyGrassBed);

    // Valley grass snow blanket in blizzard
    const valleyGroundSnow = new THREE.Mesh(new RoundedBoxGeometry(21.5, 0.035, 2.2, 2, 0.015), snowMat);
    valleyGroundSnow.position.set(-3.3, valleyY + 0.045, 8.35);
    valleyGroundSnow.visible = false;
    this.snowMeshes.push(valleyGroundSnow);
    worldGroup.add(valleyGroundSnow);

    // Wet Dark Asphalt Valley Main Street (z = +10.6)
    const valleyRoadMat = new THREE.MeshStandardMaterial({
      map: getValleyAsphaltTexture(),
      roughness: 0.26,
      metalness: 0.2,
    });
    const mainStreet = new THREE.Mesh(new RoundedBoxGeometry(21.3, 0.07, 1.36, 2, 0.02), valleyRoadMat);
    mainStreet.position.set(-3.3, valleyY + 0.035, 10.6);

    // Raised North & South Town Sidewalks
    const northWalk = new THREE.Mesh(new RoundedBoxGeometry(21.3, 0.11, 0.56, 2, 0.02), sidewalkMat);
    northWalk.position.set(-3.3, valleyY + 0.055, 9.68);
    const southWalk = new THREE.Mesh(new RoundedBoxGeometry(21.3, 0.11, 0.42, 2, 0.02), sidewalkMat);
    southWalk.position.set(-3.3, valleyY + 0.055, 11.46);
    worldGroup.add(mainStreet, northWalk, southWalk);

    // Crisp Zebra Crosswalks along Main Street!
    const zebraMat = new THREE.MeshStandardMaterial({ color: 0xdce4ee, roughness: 0.6 });
    for (const cx of [-11.2, -3.6, 0.85]) {
      for (let s = 0; s < 4; s++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.014, 0.16), zebraMat);
        stripe.position.set(cx, valleyY + 0.074, 10.16 + s * 0.29);
        worldGroup.add(stripe);
      }
    }

    // --- C. 0.44-Scale Recognizable Valley Town Landmarks (facing +Z along z = +8.72!) ---
    const landmarkBaseY = valleyY + 0.05;
    const landmarkZ = 8.65;

    // 1. Miniature Supermarket (x = -9.6): orange-white striped awning, dual rooftop AC fans, warm amber storefront & marquee!
    {
      const g = new THREE.Group();
      g.position.set(-9.6, landmarkBaseY, landmarkZ);

      const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.72 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x354354, roughness: 0.58, metalness: 0.22 });
      const amberWinMat = this.registerValleyLight(
        new THREE.MeshStandardMaterial({
          color: 0xffecc2,
          emissive: 0xffb347,
          emissiveIntensity: 2.25,
          roughness: 0.16,
        })
      );
      const marqueeMat = this.registerValleyLight(
        new THREE.MeshStandardMaterial({
          color: 0xffefc9,
          emissive: 0xff9a33,
          emissiveIntensity: 2.5,
          roughness: 0.18,
        })
      );

      const body = new THREE.Mesh(new RoundedBoxGeometry(2.75, 1.48, 1.92, 2, 0.05), wallMat);
      body.position.y = 0.74;
      const parapet = new THREE.Mesh(new RoundedBoxGeometry(2.85, 0.2, 2.02, 2, 0.03), roofMat);
      parapet.position.y = 1.54;

      // Orange-white striped awning!
      const awning = new THREE.Mesh(
        new RoundedBoxGeometry(2.58, 0.09, 0.48, 2, 0.025),
        new THREE.MeshStandardMaterial({ map: getMiniAwningTexture(), roughness: 0.58 })
      );
      awning.position.set(0, 1.06, 1.12);
      awning.rotation.x = 0.24;

      // Glowing amber storefront display windows & central glass door
      const winL = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.56, 0.06, 2, 0.015), amberWinMat);
      winL.position.set(-0.78, 0.58, 0.96);
      const winR = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.56, 0.06, 2, 0.015), amberWinMat);
      winR.position.set(0.78, 0.58, 0.96);
      const door = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.78, 0.06, 2, 0.015), amberWinMat);
      door.position.set(0, 0.44, 0.96);

      // Glowing supermarket marquee signboard
      const marqueeFrame = new THREE.Mesh(new RoundedBoxGeometry(2.26, 0.34, 0.12, 2, 0.025), roofMat);
      marqueeFrame.position.set(0, 1.66, 0.98);
      const marqueeFace = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.24, 0.06, 2, 0.015), marqueeMat);
      marqueeFace.position.set(0, 1.66, 1.03);

      // Dual rooftop AC units with spinning fans!
      const hvacMat = new THREE.MeshStandardMaterial({ color: 0x9aa9ba, roughness: 0.44, metalness: 0.48 });
      const fanRingMat = new THREE.MeshStandardMaterial({ color: 0x26303b, roughness: 0.4, metalness: 0.6 });
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2ecf5, roughness: 0.3, metalness: 0.6 });
      for (const [hx, hz] of [
        [-0.72, -0.35],
        [0.64, -0.42],
      ]) {
        const hBox = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.28, 0.54, 2, 0.03), hvacMat);
        hBox.position.set(hx, 1.74, hz);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), fanRingMat);
        ring.position.set(hx, 1.89, hz);
        const rotor = new THREE.Group();
        rotor.position.set(hx, 1.93, hz);
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.055), bladeMat);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.26), bladeMat);
        rotor.add(b1, b2);
        this.miniAcFans.push(rotor);
        g.add(hBox, ring, rotor);
      }

      // Roof snow cap
      const snowCap = new THREE.Mesh(new RoundedBoxGeometry(2.72, 0.09, 1.88, 2, 0.03), snowMat);
      snowCap.position.y = 1.64;
      snowCap.visible = false;
      this.snowMeshes.push(snowCap);

      g.add(body, parapet, awning, winL, winR, door, marqueeFrame, marqueeFace, snowCap);
      worldGroup.add(g);
    }

    // 2. Miniature 24H Pharmacy (x = -5.6): mint-white clinic facade, glowing turquoise windows & blooming neon green cross `+`!
    {
      const g = new THREE.Group();
      g.position.set(-5.6, landmarkBaseY, landmarkZ);

      const clinicMat = new THREE.MeshStandardMaterial({ color: 0xedf9f4, roughness: 0.42, metalness: 0.08 });
      const mintTrimMat = new THREE.MeshStandardMaterial({ color: 0x2ec486, roughness: 0.36, metalness: 0.15 });
      const turqWinMat = this.registerValleyLight(
        new THREE.MeshStandardMaterial({
          color: 0xd6fff6,
          emissive: 0x45ebb8,
          emissiveIntensity: 2.3,
          roughness: 0.14,
        })
      );

      const body = new THREE.Mesh(new RoundedBoxGeometry(2.38, 1.44, 1.86, 2, 0.05), clinicMat);
      body.position.y = 0.72;
      const topTrim = new THREE.Mesh(new RoundedBoxGeometry(2.48, 0.18, 1.94, 2, 0.03), mintTrimMat);
      topTrim.position.y = 1.48;

      const canopy = new THREE.Mesh(new RoundedBoxGeometry(2.26, 0.08, 0.4, 2, 0.025), clinicMat);
      canopy.position.set(0, 1.04, 1.06);
      const canopyLed = new THREE.Mesh(new RoundedBoxGeometry(2.18, 0.04, 0.05, 1, 0.01), turqWinMat);
      canopyLed.position.set(0, 1.01, 1.24);

      const winL = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.56, 0.06, 2, 0.015), turqWinMat);
      winL.position.set(-0.66, 0.56, 0.93);
      const winR = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.56, 0.06, 2, 0.015), turqWinMat);
      winR.position.set(0.66, 0.56, 0.93);
      const door = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.76, 0.06, 2, 0.015), turqWinMat);
      door.position.set(0, 0.42, 0.93);

      // Iconic Blooming Miniature Neon Green Cross `+` on the roof!
      const crossGroup = new THREE.Group();
      crossGroup.position.set(0, 2.02, 0.55);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.36, 8), mintTrimMat);
      stand.position.y = -0.36;
      const vBar = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.64, 0.13, 2, 0.03), this.pharmacyCrossMat);
      const hBar = new THREE.Mesh(new RoundedBoxGeometry(0.64, 0.2, 0.13, 2, 0.03), this.pharmacyCrossMat);
      crossGroup.add(stand, vBar, hBar);

      const snowCap = new THREE.Mesh(new RoundedBoxGeometry(2.36, 0.09, 1.82, 2, 0.03), snowMat);
      snowCap.position.y = 1.59;
      snowCap.visible = false;
      this.snowMeshes.push(snowCap);

      g.add(body, topTrim, canopy, canopyLed, winL, winR, door, crossGroup, snowCap);
      worldGroup.add(g);
    }

    // 3. Miniature Hardware Store (x = -1.6): sloped corrugated bronze roof, warm-orange marquee & hazard-striped roller door!
    {
      const g = new THREE.Group();
      g.position.set(-1.6, landmarkBaseY, landmarkZ);

      const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b5f56, roughness: 0.78, metalness: 0.12 });
      const bronzeRoofMat = new THREE.MeshStandardMaterial({ color: 0x7c5a44, roughness: 0.44, metalness: 0.52 });
      const bronzeRibMat = new THREE.MeshStandardMaterial({ color: 0x9c765c, roughness: 0.38, metalness: 0.58 });
      const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.5 });
      const rollerMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.46, metalness: 0.58 });
      const orangeGlowMat = this.registerValleyLight(
        new THREE.MeshStandardMaterial({
          color: 0xffe4c4,
          emissive: 0xff8c38,
          emissiveIntensity: 2.4,
          roughness: 0.16,
        })
      );

      const body = new THREE.Mesh(new RoundedBoxGeometry(2.58, 1.42, 1.88, 2, 0.05), wallMat);
      body.position.y = 0.71;

      // Sloped corrugated bronze tin roof!
      const roofPivot = new THREE.Group();
      roofPivot.position.set(0, 1.56, 0);
      roofPivot.rotation.x = 0.12;
      const roofDeck = new THREE.Mesh(new RoundedBoxGeometry(2.74, 0.11, 2.04, 2, 0.025), bronzeRoofMat);
      roofPivot.add(roofDeck);
      for (let rx = -1.16; rx <= 1.16; rx += 0.29) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 1.98), bronzeRibMat);
        rib.position.set(rx, 0.065, 0);
        roofPivot.add(rib);
      }

      // Roof snow cap matched to slope
      const snowCap = new THREE.Mesh(new RoundedBoxGeometry(2.68, 0.08, 1.98, 2, 0.03), snowMat);
      snowCap.position.y = 0.11;
      snowCap.visible = false;
      this.snowMeshes.push(snowCap);
      roofPivot.add(snowCap);

      // Glowing warm-orange industrial marquee
      const marqueeBox = new THREE.Mesh(new RoundedBoxGeometry(2.14, 0.32, 0.12, 2, 0.02), rollerMat);
      marqueeBox.position.set(0, 1.56, 0.98);
      const marqueeFace = new THREE.Mesh(new RoundedBoxGeometry(1.98, 0.22, 0.06, 2, 0.015), orangeGlowMat);
      marqueeFace.position.set(0, 1.56, 1.03);

      // Hazard-striped roller shutter door + flanking workshop windows
      const rollerDoor = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.9, 0.08, 2, 0.015), rollerMat);
      rollerDoor.position.set(0, 0.46, 0.93);
      const rollerHazard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.16, 0.1), hazardMat);
      rollerHazard.position.set(0, 0.92, 0.95);
      const winL = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.48, 0.06, 2, 0.015), orangeGlowMat);
      winL.position.set(-0.88, 0.62, 0.94);
      const winR = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.48, 0.06, 2, 0.015), orangeGlowMat);
      winR.position.set(0.88, 0.62, 0.94);

      g.add(body, roofPivot, marqueeBox, marqueeFace, rollerDoor, rollerHazard, winL, winR);
      worldGroup.add(g);
    }

    // 4. Three Cozy Valley Town Houses / Corner Cafe
    const buildCozyHouse = (opts: {
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      wallHex: number;
      roofHex: number;
      winHex: number;
      rotY?: number;
      hasCafeCanopy?: boolean;
    }) => {
      const g = new THREE.Group();
      g.position.set(opts.x, landmarkBaseY, opts.z);
      g.rotation.y = opts.rotY ?? 0;

      const wMat = new THREE.MeshStandardMaterial({ color: opts.wallHex, roughness: 0.72 });
      const rMat = new THREE.MeshStandardMaterial({ color: opts.roofHex, roughness: 0.56, metalness: 0.15 });
      const winMat = this.registerValleyLight(
        new THREE.MeshStandardMaterial({
          color: 0xfff3d4,
          emissive: opts.winHex,
          emissiveIntensity: 2.15,
          roughness: 0.16,
        })
      );

      const body = new THREE.Mesh(new RoundedBoxGeometry(opts.w, opts.h, opts.d, 2, 0.05), wMat);
      body.position.y = opts.h * 0.5;
      g.add(body);

      // Pitched stylized blind-box gable roof (4-sided pyramid/hip roof for cute silhouette!)
      const roofRadius = Math.max(opts.w, opts.d) * 0.76;
      const roofH = 0.66;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(roofRadius, roofH, 4), rMat);
      roof.position.y = opts.h + roofH * 0.45;
      roof.rotation.y = Math.PI * 0.25;
      roof.scale.set(opts.w / Math.max(opts.w, opts.d), 1, opts.d / Math.max(opts.w, opts.d));
      g.add(roof);

      // Tiny chimney
      const chim = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.36, 0.2, 1, 0.02), rMat);
      chim.position.set(opts.w * 0.24, opts.h + 0.42, -opts.d * 0.16);
      g.add(chim);

      // Blizzard roof snow cap!
      const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(roofRadius * 1.02, roofH * 0.78, 4), snowMat);
      roofSnow.position.y = opts.h + roofH * 0.56;
      roofSnow.rotation.y = Math.PI * 0.25;
      roofSnow.scale.set(opts.w / Math.max(opts.w, opts.d), 1, opts.d / Math.max(opts.w, opts.d));
      roofSnow.visible = false;
      this.snowMeshes.push(roofSnow);
      g.add(roofSnow);

      // Warm lit miniature windows (front + side so readable from 3/4 hilltop view!)
      const frontZ = opts.d * 0.5 + 0.02;
      const winCols = opts.w > 1.8 ? [-0.52, 0, 0.52] : [-0.38, 0.38];
      const winRows = opts.h > 1.4 ? [0.55, 1.18] : [0.58];
      for (const wy of winRows) {
        for (const wx of winCols) {
          const win = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.34, 0.05, 1, 0.01), winMat);
          win.position.set(wx, wy, frontZ);
          g.add(win);
        }
      }
      // Side glowing window facing west (-X, toward camera!)
      const sideWin = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.36, 0.42, 1, 0.01), winMat);
      sideWin.position.set(-opts.w * 0.5 - 0.02, 0.75, 0);
      g.add(sideWin);

      if (opts.hasCafeCanopy) {
        const canopy = new THREE.Mesh(
          new RoundedBoxGeometry(opts.w * 0.86, 0.08, 0.42, 2, 0.02),
          new THREE.MeshStandardMaterial({ map: getMiniAwningTexture(), roughness: 0.6 })
        );
        canopy.position.set(0, 0.92, frontZ + 0.16);
        canopy.rotation.x = 0.26;
        g.add(canopy);
      }

      worldGroup.add(g);
    };

    // House 1 (Townhouse at x = +2.4)
    buildCozyHouse({
      x: 2.4,
      z: 8.75,
      w: 2.05,
      h: 1.56,
      d: 1.72,
      wallHex: 0xc99c74,
      roofHex: 0x3b4859,
      winHex: 0xffc05e,
    });
    // House 2 / Corner Cafe (x = +5.4)
    buildCozyHouse({
      x: 5.4,
      z: 8.75,
      w: 2.1,
      h: 1.38,
      d: 1.72,
      wallHex: 0x7da39e,
      roofHex: 0x994a3b,
      winHex: 0xffb34d,
      hasCafeCanopy: true,
    });
    // House 3 (Across-street cozy cottage at x = -12.2, z = +11.88, facing street!)
    buildCozyHouse({
      x: -12.2,
      z: 11.88,
      w: 1.72,
      h: 1.16,
      d: 1.24,
      wallHex: 0xc2b29c,
      roofHex: 0x455366,
      winHex: 0xffc66e,
      rotY: Math.PI,
    });

    // --- D. 6 Tiny Valley Streetlamps along Main Street ---
    const valleyLampMat = this.registerValleyLight(
      new THREE.MeshStandardMaterial({
        color: 0xfff5d8,
        emissive: 0xffca6b,
        emissiveIntensity: 2.6,
        roughness: 0.14,
      })
    );
    const vLampSpecs: [number, number, number][] = [
      [-10.95, 9.75, 1],
      [-7.55, 9.75, 1],
      [-3.55, 9.75, 1],
      [0.45, 9.75, 1],
      [3.95, 9.75, 1],
      [6.45, 11.38, -1],
    ];
    for (const [lx, lz, dirZ] of vLampSpecs) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, valleyY + 0.08, lz);
      const post = new THREE.Mesh(lampPoleGeo, poleMat);
      post.position.y = 0.52;
      const neck = new THREE.Mesh(new RoundedBoxGeometry(0.055, 0.05, 0.24, 1, 0.01), poleMat);
      neck.position.set(0, 1.03, dirZ * 0.1);
      const bulb = new THREE.Mesh(lampGlobeGeo, valleyLampMat);
      bulb.position.set(0, 0.97, dirZ * 0.18);
      lamp.add(post, neck, bulb);
      worldGroup.add(lamp);
    }

    // Two tiny stylized miniature parked cars along the Valley Town boulevard for tilt-shift charm!
    const headlightMat = this.registerValleyLight(
      new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0xffd584,
        emissiveIntensity: 2.0,
        roughness: 0.16,
      })
    );
    const buildMiniCar = (cx: number, cz: number, bodyHex: number, dirX: number) => {
      const car = new THREE.Group();
      car.position.set(cx, valleyY + 0.08, cz);
      const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.36, metalness: 0.24 });
      const cabinMat = new THREE.MeshStandardMaterial({ color: 0x263547, roughness: 0.22, metalness: 0.35 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(0.86, 0.24, 0.44, 2, 0.05), bodyMat);
      body.position.y = 0.16;
      const cabin = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.2, 0.38, 2, 0.05), cabinMat);
      cabin.position.set(-dirX * 0.05, 0.34, 0);
      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.09), headlightMat);
      hlL.position.set(dirX * 0.43, 0.17, -0.12);
      const hlR = hlL.clone();
      hlR.position.z = 0.12;
      car.add(body, cabin, hlL, hlR);
      worldGroup.add(car);
    };
    buildMiniCar(-7.2, 10.92, 0xd45b4e, 1);
    buildMiniCar(3.6, 10.26, 0x4b89b8, -1);

    // Distant Valley Town & switchback road sit far below summit (y = -4.2); keep receiveShadow without casting 200+ tiny shadows
    setShadowFlags(worldGroup, false, true);

    // --- E. Valley Basin Translucent Mist Sheets (y = -3.65, synced to weather modes!) ---
    this.valleyMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(24.0, 7.6), this.valleyMistMat);
    this.valleyMistMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistMesh.position.set(-3.3, -3.65, 9.85);
    this.valleyMistMesh.visible = false;
    this.valleyMistMesh.castShadow = false;
    this.valleyMistMesh.receiveShadow = false;

    this.valleyMistUpperMesh = new THREE.Mesh(new THREE.PlaneGeometry(20.5, 6.2), this.valleyMistUpperMat);
    this.valleyMistUpperMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistUpperMesh.position.set(-3.1, -3.28, 9.75);
    this.valleyMistUpperMesh.visible = false;
    this.valleyMistUpperMesh.castShadow = false;
    this.valleyMistUpperMesh.receiveShadow = false;

    worldGroup.add(this.valleyMistMesh, this.valleyMistUpperMesh);
    this.group.add(worldGroup);
  }

  // ============================================================================
  // 5. LIVE DISASTER & POWER SYNC
  // ============================================================================
  public setWeatherAndPower(mode: WeatherVisualMode, hasPower: boolean): void {
    this.weatherMode = mode;
    this.hasPower = hasPower;

    // 1. Snow-covered pines, frost-dusted cliff shelves & snowy miniature town roofs (ONLY in blizzard!)
    const isBlizzard = mode === 'blizzard';
    for (const snow of this.snowMeshes) {
      snow.visible = isBlizzard;
    }

    // 2. Valley town windows, marquees & streetlights + pharmacy emergency cross
    const isBlackout = mode === 'blackout';
    const valleyMult =
      mode === 'blackout'
        ? 0.0
        : mode === 'blood_moon'
          ? 0.38
          : mode === 'acid_rain'
            ? 0.56
            : mode === 'drought'
              ? 0.72
              : mode === 'blizzard'
                ? 0.8
                : mode === 'rain_calm'
                  ? 0.88
                  : 1.0;

    for (const entry of this.valleyLightMats) {
      if (isBlackout) {
        entry.mat.color.setHex(0x141b26);
        entry.mat.emissive.setHex(0x000000);
        entry.mat.emissiveIntensity = 0;
      } else {
        entry.mat.color.copy(entry.baseColor);
        entry.mat.emissive.copy(entry.baseEmissive);
        entry.mat.emissiveIntensity = entry.baseIntensity * valleyMult;
      }
    }

    // Keep only a faint 0.25 emergency dim glow on the pharmacy neon green cross during blackout!
    if (isBlackout) {
      this.pharmacyCrossMat.color.setHex(0x285442);
      this.pharmacyCrossMat.emissive.setHex(0x2dd686);
      this.pharmacyCrossMat.emissiveIntensity = 0.25;
    } else {
      this.pharmacyCrossMat.color.setHex(0xeafff5);
      this.pharmacyCrossMat.emissive.setHex(0x4df0a0);
      this.pharmacyCrossMat.emissiveIntensity = mode === 'blood_moon' ? 2.2 : 3.3;
    }

    // 3. Switchback road lamps & fortified gate beacons (crimson-tinted in blood_moon, dark road in blackout!)
    if (mode === 'blood_moon') {
      this.roadLampMat.color.setHex(0xffc2c8);
      this.roadLampMat.emissive.setHex(0xff2e44);
      this.roadLampMat.emissiveIntensity = 2.7;

      this.gateBeaconMat.color.setHex(0xffccd2);
      this.gateBeaconMat.emissive.setHex(0xff263b);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 3.8 : 0.35;
    } else if (isBlackout) {
      this.roadLampMat.color.setHex(0x222933);
      this.roadLampMat.emissive.setHex(0x000000);
      this.roadLampMat.emissiveIntensity = 0;

      this.gateBeaconMat.color.setHex(0xfff5d6);
      this.gateBeaconMat.emissive.setHex(0xffaa33);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 3.8 : 0.22;
    } else {
      this.roadLampMat.color.setHex(0xfff4d4);
      this.roadLampMat.emissive.setHex(0xffc66b);
      this.roadLampMat.emissiveIntensity = mode === 'acid_rain' ? 1.65 : mode === 'drought' ? 2.0 : 2.5;

      this.gateBeaconMat.color.setHex(0xfff5d6);
      this.gateBeaconMat.emissive.setHex(0xffa82e);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 3.2 : 0.25;
    }

    // 4. Hilltop 360° Electric Perimeter Fence & Watchtower Searchlight (dramatic 4.2 boost during blackout!)
    if (hasPower) {
      this.baseFenceIntensity = isBlackout ? 4.2 : 2.65;
      this.fenceCyanMat.color.setHex(0xe2fdff);
      this.fenceCyanMat.emissive.setHex(0x4ef2ff);
      this.fenceCyanMat.emissiveIntensity = this.baseFenceIntensity;

      this.fenceInsulatorMat.color.setHex(0xe8fdff);
      this.fenceInsulatorMat.emissive.setHex(0x4ef2ff);
      this.fenceInsulatorMat.emissiveIntensity = isBlackout ? 4.3 : 2.85;

      this.pulseBeadMat.emissiveIntensity = isBlackout ? 5.2 : 4.5;
      for (const bead of this.pulseBeads) {
        bead.visible = true;
      }

      const beamHex =
        mode === 'blood_moon'
          ? 0xff7b66
          : isBlizzard
            ? 0xd6f4ff
            : mode === 'drought'
              ? 0xffd584
              : 0xffe29c;
      this.searchlightLensMat.color.setHex(0xfff7dc);
      this.searchlightLensMat.emissive.setHex(mode === 'blood_moon' ? 0xff5a45 : 0xffca62);
      this.searchlightLensMat.emissiveIntensity = isBlackout ? 4.6 : 4.0;

      this.baseConeOpacity = isBlackout ? 0.26 : 0.2;
      this.searchlightConeMat.color.setHex(beamHex);
      this.searchlightConeMat.opacity = this.baseConeOpacity;
      this.searchlightConeMat.visible = true;
      this.searchlightInnerMat.color.setHex(beamHex);
      this.searchlightInnerMat.opacity = this.baseConeOpacity * 0.65;
      this.searchlightInnerMat.visible = true;
    } else {
      this.baseFenceIntensity = 0.08;
      this.fenceCyanMat.color.setHex(0x3a4858);
      this.fenceCyanMat.emissive.setHex(0x143342);
      this.fenceCyanMat.emissiveIntensity = 0.08;

      this.fenceInsulatorMat.color.setHex(0x465668);
      this.fenceInsulatorMat.emissive.setHex(0x122c38);
      this.fenceInsulatorMat.emissiveIntensity = 0.08;

      for (const bead of this.pulseBeads) {
        bead.visible = false;
      }

      this.searchlightLensMat.color.setHex(0x3a424d);
      this.searchlightLensMat.emissive.setHex(0x000000);
      this.searchlightLensMat.emissiveIntensity = 0;
      this.searchlightConeMat.visible = false;
      this.searchlightInnerMat.visible = false;
    }

    // 5. Valley Basin Translucent Mist Sheet
    let mistVisible = false;
    let mistHex = 0x5cff68;
    let mistOpacity = 0;

    switch (mode) {
      case 'acid_rain':
        mistVisible = true;
        mistHex = 0x5cff68;
        mistOpacity = 0.22;
        break;
      case 'blizzard':
        mistVisible = true;
        mistHex = 0xc8f0ff;
        mistOpacity = 0.2;
        break;
      case 'blood_moon':
        mistVisible = true;
        mistHex = 0xcf243b;
        mistOpacity = 0.22;
        break;
      case 'drought':
        mistVisible = true;
        mistHex = 0xd99b52;
        mistOpacity = 0.17;
        break;
      case 'blackout':
        mistVisible = true;
        mistHex = 0x182742;
        mistOpacity = 0.12;
        break;
      case 'rain_calm':
        mistVisible = true;
        mistHex = 0x4f7fb3;
        mistOpacity = 0.1;
        break;
      case 'clear_pre':
      default:
        mistVisible = false;
        mistOpacity = 0;
        break;
    }

    this.baseMistOpacity = mistOpacity;
    this.valleyMistMesh.visible = mistVisible;
    this.valleyMistUpperMesh.visible = mistVisible;
    this.valleyMistMat.color.setHex(mistHex);
    this.valleyMistMat.opacity = mistOpacity;
    this.valleyMistUpperMat.color.setHex(mistHex);
    this.valleyMistUpperMat.opacity = mistOpacity * 0.55;
  }

  // ============================================================================
  // 6. ELECTRIC FENCE ZAP SPARK BURST (6 bright cyan-white shards over 0.28s)
  // ============================================================================
  public triggerFenceZap(worldPos: THREE.Vector3): void {
    const origin = this.group.worldToLocal(worldPos.clone());
    this.zapFlashTimer = 0.22;

    // Tiny brief arc flash core
    const core = new THREE.Mesh(this.zapCoreGeo, this.zapSparkMat);
    core.position.copy(origin);
    core.castShadow = false;
    core.receiveShadow = false;
    this.zapGroup.add(core);
    this.activeSparks.push({
      mesh: core,
      vel: new THREE.Vector3(0, 0.35, 0),
      life: 0,
      maxLife: 0.16,
      baseScale: 1.15,
    });

    // 6 crisp bright cyan-white glowing spark shards radiating outward over 0.28s
    for (let i = 0; i < 6; i++) {
      const shard = new THREE.Mesh(this.zapShardGeo, this.zapSparkMat);
      shard.position.copy(origin);
      shard.castShadow = false;
      shard.receiveShadow = false;

      const angle = (i / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const speed = 2.4 + Math.random() * 1.9;
      const vx = Math.cos(angle) * speed * 0.85 - 0.65; // bias slightly outward west away from fence
      const vy = 1.1 + Math.random() * 2.1;
      const vz = Math.sin(angle) * speed;

      const vel = new THREE.Vector3(vx, vy, vz);
      shard.lookAt(origin.clone().add(vel));
      this.zapGroup.add(shard);

      this.activeSparks.push({
        mesh: shard,
        vel,
        life: 0,
        maxLife: 0.28,
        baseScale: 0.85 + Math.random() * 0.45,
      });
    }
  }

  // ============================================================================
  // PER-FRAME ANIMATION LOOP
  // ============================================================================
  public update(dt: number): void {
    const step = Math.min(0.05, Math.max(0, dt));
    this.elapsed += step;

    // 1. Animate 4 cyan-white electric pulse beads zipping smoothly around 360° perimeter wire!
    if (this.hasPower && this.pulseBeads.length > 0) {
      const speed = this.weatherMode === 'blackout' ? 16.5 : 13.0;
      const baseDist = this.elapsed * speed;
      for (let i = 0; i < this.pulseBeads.length; i++) {
        const offset = (i / this.pulseBeads.length) * this.fenceLoopTotalLen;
        this.sampleFenceLoop(baseDist + offset, this.pulseBeads[i].position);
        const s = 0.88 + 0.24 * Math.sin(this.elapsed * 14 + i * 1.7);
        this.pulseBeads[i].scale.setScalar(s);
      }

      // Electric hum pulse + brief surge flash when zombie gets zapped
      let surge = 0;
      if (this.zapFlashTimer > 0) {
        this.zapFlashTimer = Math.max(0, this.zapFlashTimer - step);
        surge = (this.zapFlashTimer / 0.22) * 2.2;
      }
      const hum = Math.sin(this.elapsed * 7.5) * 0.22;
      this.fenceCyanMat.emissiveIntensity = this.baseFenceIntensity + hum + surge;
      this.fenceInsulatorMat.emissiveIntensity = this.baseFenceIntensity + 0.2 + hum + surge * 0.8;
    }

    // 2. Gently pulse fortified gate warning beacons
    if (this.hasPower) {
      const beaconPulse = 0.78 + 0.34 * Math.sin(this.elapsed * (this.weatherMode === 'blood_moon' ? 6.5 : 3.2));
      const baseBeacon = this.weatherMode === 'blood_moon' || this.weatherMode === 'blackout' ? 3.8 : 3.2;
      this.gateBeaconMat.emissiveIntensity = baseBeacon * beaconPulse;
    }

    // 3. Sweep Guard Watchtower searchlight gently across west mountain road & slope
    if (this.watchtowerHead && this.hasPower) {
      // Base heading aims cleanly down the fortified mountain gate & west switchback road!
      this.watchtowerHead.rotation.y = -0.14 + Math.sin(this.elapsed * 0.62) * 0.34;
      const beamFlicker = 0.94 + 0.06 * Math.sin(this.elapsed * 5.2);
      this.searchlightConeMat.opacity = this.baseConeOpacity * beamFlicker;
      this.searchlightInnerMat.opacity = this.baseConeOpacity * 0.65 * beamFlicker;
    }

    // 4. Spin miniature Supermarket rooftop AC fans (halts when valley grid is in blackout!)
    if (this.weatherMode !== 'blackout') {
      for (let i = 0; i < this.miniAcFans.length; i++) {
        this.miniAcFans[i].rotation.y += step * (i % 2 === 0 ? 4.2 : -3.8);
      }
    }

    // 5. Gently breathe & drift valley basin translucent mist sheet
    if (this.valleyMistMesh.visible) {
      const breath = 0.88 + 0.16 * Math.sin(this.elapsed * 1.15);
      this.valleyMistMat.opacity = this.baseMistOpacity * breath;
      this.valleyMistUpperMat.opacity = this.baseMistOpacity * 0.55 * (0.88 + 0.16 * Math.cos(this.elapsed * 0.9));
      this.valleyMistUpperMesh.position.x = -3.1 + Math.sin(this.elapsed * 0.32) * 0.45;
      this.valleyMistUpperMesh.position.z = 9.75 + Math.cos(this.elapsed * 0.26) * 0.22;
    }

    // 6. Update & auto-clean electric fence zap spark shards
    for (let i = this.activeSparks.length - 1; i >= 0; i--) {
      const sp = this.activeSparks[i];
      sp.life += step;
      if (sp.life >= sp.maxLife) {
        this.zapGroup.remove(sp.mesh);
        this.activeSparks.splice(i, 1);
        continue;
      }

      const progress = sp.life / sp.maxLife;
      sp.vel.y -= 9.2 * step;
      sp.mesh.position.addScaledVector(sp.vel, step);
      const shrink = Math.max(0.01, (1 - progress) * sp.baseScale);
      sp.mesh.scale.setScalar(shrink);
    }
  }

  public dispose(): void {
    this.zapShardGeo.dispose();
    this.zapCoreGeo.dispose();
    this.zapSparkMat.dispose();
    disposeObject3D(this.group);
  }
}
