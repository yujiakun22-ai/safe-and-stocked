import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { ESTATE_BOUNDS } from '../data/rooms';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeSceneChildren, markShared } from './dispose';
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
  mat: THREE.MeshLambertMaterial;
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
      grad.addColorStop(0, '#a3998b');
      grad.addColorStop(0.5, '#8f8578');
      grad.addColorStop(1, '#786f63');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal stratified clay-sandstone ledges & soft mineral lines
      for (let y = 12; y < h; y += 22) {
        ctx.fillStyle = y % 44 === 12 ? 'rgba(244, 236, 222, 0.18)' : 'rgba(72, 62, 52, 0.18)';
        ctx.fillRect(0, y, w, 4 + ((y * 7) % 5));
      }

      // Stylized warm matte sandstone facets & soft speckles
      for (let i = 0; i < 320; i++) {
        const x = (i * 89 + 17) % w;
        const y = (i * 53 + 29) % h;
        const rw = 4 + (i % 14);
        const rh = 2 + (i % 6);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(250, 242, 228, 0.12)' : 'rgba(66, 56, 46, 0.12)';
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
      ctx.fillStyle = '#66ab54';
      ctx.fillRect(0, 0, w, h);

      // Soft sunlit Nintendo meadow clover patches
      for (let i = 0; i < 160; i++) {
        const x = (i * 73 + 11) % w;
        const y = (i * 107 + 23) % h;
        const r = 6 + (i % 16);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(126, 196, 104, 0.36)' : 'rgba(82, 148, 68, 0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp bright meadow grass blades & tiny cream clover dots
      for (let i = 0; i < 220; i++) {
        const x = (i * 41 + 9) % w;
        const y = (i * 67 + 19) % h;
        ctx.fillStyle = i % 9 === 0 ? 'rgba(250, 245, 218, 0.35)' : 'rgba(142, 212, 118, 0.3)';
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
      ctx.fillStyle = '#5b6470';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 700; i++) {
        const x = (i * 83) % w;
        const y = (i * 47) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,244,0.06)' : 'rgba(42,48,58,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Soft daytime edge gutters
      ctx.fillStyle = 'rgba(224, 232, 240, 0.28)';
      ctx.fillRect(0, 5, w, 3);
      ctx.fillRect(0, h - 8, w, 3);

      // Dashed warm butter-yellow center lane lines
      ctx.fillStyle = '#f2c64b';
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

/**
 * Stamps a uniform linear RGB vertex-color attribute onto a BufferGeometry so
 * multi-colored static scenery meshes can share a single batched draw call.
 */
function paintGeometry(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    colors[o] = c.r;
    colors[o + 1] = c.g;
    colors[o + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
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

  // Batched snow overlay group (all 57 snow caps merged into 1 draw call!)
  private readonly snowGroup = new THREE.Group();
  private readonly valleyLightMats: ValleyLightEntry[] = [];
  private readonly miniAcFans: THREE.Object3D[] = [];

  // Shared static batched materials (Lambert for matte scenery, metallic Standard for steel)
  private graniteVertexMat!: THREE.MeshLambertMaterial;
  private mossVertexMat!: THREE.MeshLambertMaterial;
  private matteVertexMat!: THREE.MeshLambertMaterial;
  private metalVertexMat!: THREE.MeshStandardMaterial;
  private hazardMat!: THREE.MeshLambertMaterial;
  private snowMat!: THREE.MeshLambertMaterial;

  // Key dynamic materials synced on weather & power state (all marked noDedupe = true!)
  private fenceCyanMat!: THREE.MeshLambertMaterial;
  private fenceInsulatorMat!: THREE.MeshLambertMaterial;
  private pulseBeadMat!: THREE.MeshLambertMaterial;
  private gateBeaconMat!: THREE.MeshLambertMaterial;
  private roadLampMat!: THREE.MeshLambertMaterial;
  private pharmacyCrossMat!: THREE.MeshLambertMaterial;
  private searchlightLensMat!: THREE.MeshLambertMaterial;
  private searchlightConeMat!: THREE.MeshBasicMaterial;
  private searchlightInnerMat!: THREE.MeshBasicMaterial;
  private valleyMistMat!: THREE.MeshBasicMaterial;
  private valleyMistUpperMat!: THREE.MeshBasicMaterial;
  private valleyMistMesh!: THREE.Mesh;
  private valleyMistUpperMesh!: THREE.Mesh;
  private readonly valleyMistUpperBaseX = -4.0;
  private readonly valleyMistUpperBaseZ = 11.55;

  // Animated nodes & electric pulse loop
  private watchtowerHead!: THREE.Group;
  private readonly pulseBeads: THREE.Mesh[] = [];
  private readonly fenceLoopPoints: THREE.Vector3[] = [];
  private readonly fenceLoopCumLen: number[] = [];
  private fenceLoopTotalLen = 1;

  // Fence zap burst FX
  private readonly zapGroup = new THREE.Group();
  private readonly activeSparks: ZapSpark[] = [];
  private readonly zapShardGeo = markShared(new THREE.BoxGeometry(0.055, 0.055, 0.24));
  private readonly zapCoreGeo = markShared(new THREE.SphereGeometry(0.14, 8, 6));
  private readonly zapSparkMat = markShared(
    new THREE.MeshLambertMaterial({
      color: 0xfff8dc,
      emissive: 0xffd266,
      emissiveIntensity: 1.2,
    })
  );

  // Runtime animation state
  private weatherMode: WeatherVisualMode = 'clear_pre';
  private hasPower = true;
  private elapsed = 0;
  private zapFlashTimer = 0;
  private baseFenceIntensity = 0.16;
  private baseMistOpacity = 0;
  private baseConeOpacity = 0.06;

  constructor(options?: HilltopEnvironmentOptions) {
    this.onGateClick = options?.onGateClick;
    this.group.name = 'HilltopEnvironment';
    this.snowGroup.name = 'HilltopSnowBatch';
    if (this.onGateClick) {
      this.group.userData.onGateClick = this.onGateClick;
    }

    this.initMaterials();

    const terrainAndValleyGroup = new THREE.Group();
    terrainAndValleyGroup.name = 'HilltopTerrainAndValley';
    const pendingSnowMeshes: THREE.Mesh[] = [];

    this.buildGraniteCliffAndAlpineSummit(terrainAndValleyGroup, pendingSnowMeshes);
    this.buildElectricPerimeterFence();
    const towerGroup = this.buildFortifiedGateAndWatchtower(pendingSnowMeshes);
    this.buildSwitchbackRoadAndValleyTown(terrainAndValleyGroup, pendingSnowMeshes);

    this.group.add(terrainAndValleyGroup, this.snowGroup, this.zapGroup);

    // Move all blizzard snow-cap overlays into one dedicated batch preserving world transforms,
    // merge into 1 single draw call, then hide until mode === 'blizzard'!
    this.group.updateMatrixWorld(true);
    for (const snow of pendingSnowMeshes) {
      snow.userData.noMerge = false;
      snow.visible = true;
      snow.castShadow = false;
      snow.receiveShadow = true;
      this.snowGroup.attach(snow);
    }
    mergeStaticSubtree(this.snowGroup);
    this.snowGroup.visible = false;
    this.snowGroup.userData.noMerge = true;

    // Batch static scenery & watchtower subtrees after snow detachment (massive draw-call win!)
    mergeStaticSubtree(towerGroup);
    mergeStaticSubtree(terrainAndValleyGroup);

    // Apply clean default weather & power state
    this.setWeatherAndPower('clear_pre', true);
  }

  private markDynamic<T extends THREE.Material>(mat: T): T {
    mat.userData.noDedupe = true;
    return mat;
  }

  private initMaterials(): void {
    // Shared batched static scenery materials
    this.graniteVertexMat = new THREE.MeshLambertMaterial({
      map: getGraniteRockTexture(),
      color: 0xffffff,
      vertexColors: true,
    });
    this.mossVertexMat = new THREE.MeshLambertMaterial({
      map: getAlpineGrassTexture(),
      color: 0xffffff,
      vertexColors: true,
    });
    this.matteVertexMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      vertexColors: true,
    });
    this.metalVertexMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.18,
    });
    this.hazardMat = new THREE.MeshLambertMaterial({
      map: getHazardStripeTexture(),
    });
    this.snowMat = new THREE.MeshLambertMaterial({
      color: 0xf4f9fc,
      emissive: 0xd6ebf5,
      emissiveIntensity: 0.08,
    });

    // Dynamic weather/power-mutated materials (all marked noDedupe = true so live mutations stay exact!)
    this.fenceCyanMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xb6d6cc,
        emissive: 0x67c9a6,
        emissiveIntensity: 0.16,
      })
    );

    this.fenceInsulatorMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xeef7f3,
        emissive: 0x7fd6b8,
        emissiveIntensity: 0.2,
      })
    );

    this.pulseBeadMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0x9ef0d2,
        emissiveIntensity: 0.55,
      })
    );

    this.gateBeaconMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xfff5d6,
        emissive: 0xffb84d,
        emissiveIntensity: 0.55,
      })
    );

    this.roadLampMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xfff4d4,
        emissive: 0xffcb78,
        emissiveIntensity: 0.45,
      })
    );

    this.pharmacyCrossMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xeafaf2,
        emissive: 0x68cca4,
        emissiveIntensity: 0.55,
      })
    );

    this.searchlightLensMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0xfff7dc,
        emissive: 0xffd27a,
        emissiveIntensity: 0.65,
      })
    );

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

    this.searchlightConeMat = this.markDynamic(
      new THREE.MeshBasicMaterial({
        color: 0xffe8b0,
        alphaMap: beamAlphaTex,
        transparent: true,
        opacity: 0.06,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );

    this.searchlightInnerMat = this.markDynamic(
      new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        alphaMap: beamAlphaTex,
        transparent: true,
        opacity: 0.04,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );

    const mistTex = getValleyMistTexture();
    this.valleyMistMat = this.markDynamic(
      new THREE.MeshBasicMaterial({
        map: mistTex,
        color: 0x9ec796,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    this.valleyMistUpperMat = this.markDynamic(
      new THREE.MeshBasicMaterial({
        map: mistTex,
        color: 0x9ec796,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  private registerValleyLight(mat: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
    this.markDynamic(mat);
    this.valleyLightMats.push({
      mat,
      baseColor: mat.color.clone(),
      baseEmissive: mat.emissive.clone(),
      baseIntensity: mat.emissiveIntensity,
    });
    return mat;
  }

  // ============================================================================
  // 1. MULTI-TIERED GRANITE CLIFF SUMMIT, ALPINE MOSS & 16 STYLIZED PINE TREES
  // ============================================================================
  private buildGraniteCliffAndAlpineSummit(parent: THREE.Group, pendingSnowMeshes: THREE.Mesh[]): void {
    const cliffGroup = new THREE.Group();
    const rockColors = [0xd8cfc2, 0xc4baab, 0xb0a698];

    // Helper for beveled granite strata blocks (low-poly segment=1 bevels, vertex-colored Lambert!)
    const addRockBlock = (
      x: number,
      yTop: number,
      yBot: number,
      z: number,
      w: number,
      d: number,
      colorHex: number,
      rotY = 0,
      rotZ = 0,
      rotX = 0,
      withSnowCap = false
    ) => {
      const h = Math.max(0.2, yTop - yBot);
      const mesh = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(w, h, d, 1, Math.min(0.18, h * 0.2)), colorHex),
        this.graniteVertexMat
      );
      mesh.position.set(x, yBot + h * 0.5, z);
      mesh.rotation.set(rotX, rotY, rotZ);
      cliffGroup.add(mesh);

      if (withSnowCap) {
        const snow = new THREE.Mesh(optimizeRoundedBox(w * 0.92, 0.1, d * 0.92, 1, 0.04), this.snowMat);
        snow.position.set(x, yTop + 0.02, z);
        snow.rotation.set(rotX, rotY, rotZ);
        snow.userData.noMerge = true;
        cliffGroup.add(snow);
        pendingSnowMeshes.push(snow);
      }
    };

    // --- A. Solid Mountain Summit Bedrock Core (36m×13.05m estate + west approach road; strictly below y = -0.77!) ---
    // Top core spans x ∈ [-21.2, +19.2], z ∈ [-7.2, +7.2], safely under Safe House plinth (-0.76) & Yard slabs (-0.72)
    addRockBlock(-1.0, -0.77, -4.24, 0.0, 40.4, 14.4, 0xb0a698);
    addRockBlock(-1.0, -1.78, -4.26, 0.15, 42.2, 15.0, 0xc4baab);
    addRockBlock(-1.0, -2.98, -4.28, 0.25, 43.8, 15.3, 0xb0a698);

    // --- B. Upper Summit Rim Shelves (framing expanded perimeter edges with ZERO yard/road Z-fighting!) ---
    // North rim shelf along z ≈ -7.15 (z ∈ [-7.95, -6.35], x ∈ [-20.6, +19.6])
    addRockBlock(-0.5, -0.1, -2.15, -7.15, 40.2, 1.6, 0xd8cfc2, 0, 0, 0, true);
    // East rim shelf along x ≈ +18.88 (x ∈ [+17.97, +19.79], z ∈ [-7.1, +7.2])
    addRockBlock(18.88, -0.1, -2.25, 0.05, 1.82, 14.3, 0xd8cfc2, 0, 0, 0, true);
    // South rim ledge along z ≈ +7.06 (z ∈ [+6.53, +7.59], x ∈ [-18.5, +19.0], strictly below y = -0.14!)
    addRockBlock(0.25, -0.14, -1.85, 7.06, 37.5, 1.06, 0xd8cfc2, 0, 0, 0, true);
    // West cliff shoulder along x ≈ -21.72 (x ∈ [-22.47, -20.97], framing exterior approach road x ∈ [-21.0, -18.2]!)
    addRockBlock(-21.72, -0.14, -2.45, -0.6, 1.5, 13.6, 0xc4baab, 0, 0, 0, true);
    // Dedicated granite footing plinth beneath relocated Guard Watchtower (-18.75, -2.2)
    addRockBlock(ESTATE_BOUNDS.watchtowerX, -0.055, -0.77, ESTATE_BOUNDS.watchtowerZ, 1.42, 1.42, 0xd8cfc2);

    // --- C. Sculpted Jagged Mid-Cliff Strata Buttresses & Angled Shelves ---
    const buttresses: [number, number, number, number, number, number, number, number, boolean][] = [
      // South cliff face overlooking the shifted miniature Valley Town (z ≈ +7.25..+7.55, stopping east of switchback!)
      [-15.8, -0.62, -4.24, 7.28, 3.6, 1.15, 0.08, 0.04, true],
      [-11.8, -0.46, -4.24, 7.36, 4.1, 1.22, -0.06, -0.03, true],
      [-7.4, -0.58, -4.24, 7.4, 4.3, 1.24, 0.07, 0.04, true],
      [-2.8, -0.42, -4.24, 7.42, 4.5, 1.25, -0.07, -0.03, true],
      [1.8, -0.52, -4.24, 7.4, 4.3, 1.22, 0.06, 0.03, true],
      [6.4, -0.4, -4.24, 7.36, 4.4, 1.24, -0.08, -0.04, true],
      [11.0, -0.56, -4.24, 7.32, 4.2, 1.2, 0.09, 0.05, true],
      [15.6, -0.6, -4.24, 7.22, 4.0, 1.26, -0.12, 0.05, true],
      // Secondary lower projecting granite crags along the south cliff foot (southmost edge <= 8.12, clear of valley shops!)
      [-13.8, -1.85, -4.26, 7.56, 3.4, 1.05, -0.12, 0.06, false],
      [-9.2, -1.64, -4.26, 7.62, 3.8, 1.08, 0.1, -0.05, true],
      [-4.6, -1.78, -4.26, 7.65, 4.0, 1.08, -0.09, 0.04, false],
      [0.2, -1.58, -4.26, 7.66, 4.1, 1.1, 0.11, -0.05, true],
      [5.0, -1.76, -4.26, 7.62, 3.9, 1.08, -0.1, 0.05, false],
      [9.8, -1.62, -4.26, 7.58, 3.8, 1.06, 0.12, -0.06, true],
      [14.4, -1.9, -4.26, 7.5, 3.6, 1.12, -0.15, 0.06, false],
      // East cliff face cascading shelves (x ≈ +19.5..+19.9)
      [19.55, -1.15, -4.24, -4.8, 1.65, 4.3, 0.12, -0.08, true],
      [19.78, -1.0, -4.24, -0.1, 1.7, 4.7, -0.08, -0.06, true],
      [19.58, -1.25, -4.24, 4.4, 1.75, 4.4, 0.11, -0.09, true],
      // North back cliff shelves (z ≈ -7.8..-8.0)
      [-17.2, -1.18, -4.24, -7.82, 6.2, 1.45, -0.06, 0, false],
      [-10.2, -1.02, -4.24, -7.94, 6.6, 1.5, 0.05, 0, false],
      [-3.2, -0.96, -4.24, -7.96, 6.8, 1.5, -0.05, 0, false],
      [3.8, -1.06, -4.24, -7.94, 6.6, 1.5, 0.06, 0, false],
      [10.8, -1.12, -4.24, -7.88, 6.4, 1.45, -0.07, 0, false],
      [17.2, -1.26, -4.24, -7.66, 4.2, 1.55, 0.14, 0, false],
      // West cliff shoulders framing the exterior approach road & switchback drop-off (x ≈ -22.2..-22.5)
      [-22.25, -1.1, -4.24, -5.2, 1.65, 4.0, -0.14, 0.09, true],
      [-22.45, -1.35, -4.24, -1.0, 1.6, 4.2, 0.1, 0.1, true],
      [-22.28, -1.65, -4.24, 3.0, 1.55, 3.8, -0.12, 0.08, false],
    ];

    buttresses.forEach(([x, yTop, yBot, z, w, d, rotY, rotZ, snow], idx) => {
      addRockBlock(x, yTop, yBot, z, w, d, rockColors[idx % 3], rotY, rotZ, 0, snow);
    });

    // Faceted stylized talus rock boulders tucked around expanded cliff corners & foothills
    const boulderGeoMid = paintGeometry(new THREE.DodecahedronGeometry(0.65, 0), 0xd8cfc2);
    const boulderGeoDark = paintGeometry(new THREE.DodecahedronGeometry(0.65, 0), 0xc4baab);
    const boulders: [number, number, number, number, number, number][] = [
      [-21.8, -3.95, 5.4, 1.45, 0.92, 1.2],
      [-15.6, -3.96, 7.95, 1.25, 0.82, 1.05],
      [-10.8, -3.98, 7.95, 1.3, 0.78, 0.95],
      [-5.8, -3.96, 7.95, 1.2, 0.82, 1.0],
      [-0.8, -3.98, 7.95, 1.35, 0.76, 1.02],
      [6.5, -3.96, 7.95, 1.4, 0.85, 1.1],
      [12.2, -3.94, 7.9, 1.5, 0.96, 1.18],
      [18.6, -3.9, 7.35, 1.7, 1.18, 1.38],
      [19.4, -2.55, 6.25, 1.15, 0.82, 1.05],
      [-21.8, -0.35, -6.9, 1.05, 0.74, 0.98],
      [19.0, -0.25, -7.0, 1.1, 0.78, 0.95],
    ];
    boulders.forEach(([bx, by, bz, sx, sy, sz], i) => {
      const b = new THREE.Mesh(i % 2 === 0 ? boulderGeoMid : boulderGeoDark, this.graniteVertexMat);
      b.position.set(bx, by, bz);
      b.scale.set(sx, sy, sz);
      b.rotation.set(i * 0.4, i * 0.9, i * 0.25);
      cliffGroup.add(b);
    });

    // --- D. Dark Mossy Alpine Grass Summit Strips (cleanly outside the 360° concrete security wall!) ---
    const addMossStrip = (x: number, yTop: number, z: number, w: number, d: number, rotY = 0) => {
      const strip = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(w, 0.14, d, 1, 0.05), 0xffffff),
        this.mossVertexMat
      );
      strip.position.set(x, yTop - 0.07, z);
      strip.rotation.y = rotY;
      cliffGroup.add(strip);

      // Matching thin frost-snow blanket when blizzard hits!
      const snowStrip = new THREE.Mesh(optimizeRoundedBox(w * 0.96, 0.075, d * 0.94, 1, 0.03), this.snowMat);
      snowStrip.position.set(x, yTop + 0.025, z);
      snowStrip.rotation.y = rotY;
      snowStrip.userData.noMerge = true;
      cliffGroup.add(snowStrip);
      pendingSnowMeshes.push(snowStrip);
    };

    // North moss rim (z ∈ [-7.87, -6.49], flush outside north security wall at z = -6.4!)
    addMossStrip(-0.5, -0.05, -7.18, 39.6, 1.38);
    // East moss rim (x ∈ [+18.14, +19.70], flush outside east security wall at x = +18.0!)
    addMossStrip(18.92, -0.05, 0.05, 1.56, 13.7);
    // South moss ledge (z ∈ [+6.75, +7.57], strictly below y = -0.11 so it never blocks low cutaway wall!)
    addMossStrip(0.25, -0.11, 7.16, 36.8, 0.82);
    // West cliff shoulder moss (x ∈ [-22.30, -21.06], cleanly west of approach road!)
    addMossStrip(-21.68, -0.09, -1.65, 1.24, 10.6);

    // --- E. 16 Stylized Blind-Box Pine Trees (ALL cleanly outside the expanded perimeter!) ---
    const trunkGeo = paintGeometry(new THREE.CylinderGeometry(0.09, 0.15, 0.62, 6), 0x8c6142);
    const coneBotGeo = paintGeometry(new THREE.ConeGeometry(0.68, 0.95, 7), 0x4c9655);
    const coneMidGeo = paintGeometry(new THREE.ConeGeometry(0.54, 0.84, 7), 0x5eaa62);
    const coneTopGeo = paintGeometry(new THREE.ConeGeometry(0.39, 0.72, 7), 0x72bd72);
    const snowTopGeo = new THREE.ConeGeometry(0.415, 0.44, 7);
    const snowMidGeo = new THREE.ConeGeometry(0.555, 0.24, 7);

    const pineSpecs: [number, number, number, number][] = [
      // North Summit Rim (6 trees, z <= -7.32 so cones stay strictly north of z = -6.54!)
      [-19.8, -0.06, -7.35, 1.08],
      [-13.4, -0.06, -7.42, 1.15],
      [-6.8, -0.06, -7.45, 1.18],
      [0.8, -0.06, -7.42, 1.12],
      [8.6, -0.06, -7.38, 1.06],
      [16.8, -0.06, -7.32, 1.04],
      // East Summit Slope (3 trees, x >= +19.18 so cones stay strictly east of x = +18.14!)
      [19.25, -0.06, -4.2, 1.08],
      [19.32, -0.06, 0.8, 0.98],
      [19.18, -0.06, 5.1, 0.88],
      // West Cliff Shoulders (3 trees, x <= -21.62, clear of approach road, watchtower & zombie patrol zone!)
      [-21.65, -0.1, -5.6, 1.1],
      [-21.78, -0.1, -2.4, 0.96],
      [-21.62, -0.1, 1.2, 0.88],
      // Lower Slope Corners & Shifted Valley Foothills (4 trees, zero storefront or road obstruction!)
      [18.65, -0.62, 7.15, 0.82],
      [8.48, -4.2, 9.35, 0.88],
      [8.42, -4.2, 14.35, 0.78],
      [-16.35, -4.2, 13.85, 0.86],
    ];

    pineSpecs.forEach(([px, py, pz, scale], idx) => {
      const tree = new THREE.Group();
      tree.position.set(px, py, pz);
      tree.scale.setScalar(scale);
      tree.rotation.y = idx * 1.17;

      const trunk = new THREE.Mesh(trunkGeo, this.matteVertexMat);
      trunk.position.y = 0.31;
      const c1 = new THREE.Mesh(coneBotGeo, this.matteVertexMat);
      c1.position.y = 0.86;
      const c2 = new THREE.Mesh(coneMidGeo, this.matteVertexMat);
      c2.position.y = 1.38;
      const c3 = new THREE.Mesh(coneTopGeo, this.matteVertexMat);
      c3.position.y = 1.86;

      // Top & mid thin snow-cap cone overlays (collected into single snowGroup batch!)
      const snowTop = new THREE.Mesh(snowTopGeo, this.snowMat);
      snowTop.position.y = 2.02;
      snowTop.userData.noMerge = true;

      const snowMid = new THREE.Mesh(snowMidGeo, this.snowMat);
      snowMid.position.y = 1.68;
      snowMid.userData.noMerge = true;

      pendingSnowMeshes.push(snowTop, snowMid);
      tree.add(trunk, c1, c2, c3, snowTop, snowMid);
      cliffGroup.add(tree);
    });

    // Scenery cliffs & distant rocks receive shadows nicely without bloating the Shadow Pass!
    setShadowFlags(cliffGroup, false, true);
    parent.add(cliffGroup);
  }

  // ============================================================================
  // 2. 360° REINFORCED CONCRETE SECURITY BLAST WALL + HIGH-VOLTAGE ELECTRIC FENCE
  // ============================================================================
  private buildElectricPerimeterFence(): void {
    const fenceGroup = new THREE.Group();
    fenceGroup.name = 'HilltopElectricFence';

    const curbMat = new THREE.MeshLambertMaterial({
      map: getConcreteWallTexture(),
      color: 0xf0e9dc,
    });

    const tallPostGeo = paintGeometry(new THREE.CylinderGeometry(0.044, 0.054, 2.15, 6), 0x657282);
    const postCollarGeo = paintGeometry(new THREE.BoxGeometry(0.16, 0.08, 0.16), 0x768392);
    const armGeo = paintGeometry(new THREE.CylinderGeometry(0.026, 0.032, 0.44, 5), 0x657282);
    const shortPostGeo = paintGeometry(new THREE.CylinderGeometry(0.038, 0.046, 0.72, 6), 0x657282);
    const tallInsulatorGeo = new THREE.SphereGeometry(0.052, 6, 5);
    const shortInsulatorGeo = new THREE.SphereGeometry(0.042, 6, 5);

    const minX = ESTATE_BOUNDS.fenceMinX; // -18.0
    const maxX = ESTATE_BOUNDS.fenceMaxX; // +18.0
    const minZ = ESTATE_BOUNDS.fenceMinZ; // -6.4
    const maxZ = ESTATE_BOUNDS.fenceMaxZ; // +6.65
    const gateZStart = ESTATE_BOUNDS.gateZ - 1.25; // +1.65
    const gateZEnd = ESTATE_BOUNDS.gateZ + 1.25; // +4.15
    const eastDropZ = 5.45; // East tall wall steps down cleanly to south cutaway corner

    const wallTallH = 1.25;
    const wallTallEmbed = 0.08;
    const wallTallThickness = 0.28;
    const wallLowH = 0.42;
    const wallLowEmbed = 0.06;
    const wallLowThickness = 0.24;

    const addWireSpan = (
      p1: THREE.Vector3,
      p2: THREE.Vector3,
      radius: number,
      mat: THREE.Material,
      vertexColorHex?: number
    ) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.001) return;
      const rawGeo = new THREE.CylinderGeometry(radius, radius, len, 5);
      const geo = vertexColorHex !== undefined ? paintGeometry(rawGeo, vertexColorHex) : rawGeo;
      const wire = new THREE.Mesh(geo, mat);
      wire.position.copy(p1).addScaledVector(dir, 0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      fenceGroup.add(wire);
    };

    const addTallPilasterAndPost = (x: number, z: number, outX: number, outZ: number, isAlongX: boolean) => {
      const pGroup = new THREE.Group();
      pGroup.position.set(x, 0, z);

      // Vertical soft-slate buttress pilaster straddling the creamy clay blast wall
      const pilW = isAlongX ? 0.22 : 0.38;
      const pilD = isAlongX ? 0.38 : 0.22;
      const pilaster = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(pilW, wallTallH + wallTallEmbed + 0.04, pilD, 1, 0.025), 0x768392),
        this.metalVertexMat
      );
      pilaster.position.y = (wallTallH - wallTallEmbed) * 0.5 + 0.02;
      pGroup.add(pilaster);

      // Sloped outer buttress gusset reinforcing the blast wall base
      const len = Math.hypot(outX, outZ) || 1;
      const nx = outX / len;
      const nz = outZ / len;
      const gusW = isAlongX ? 0.16 : 0.2;
      const gusD = isAlongX ? 0.2 : 0.16;
      const gusset = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(gusW, 0.52, gusD, 1, 0.02), 0x8592a1),
        this.metalVertexMat
      );
      gusset.position.set(nx * 0.2, 0.22, nz * 0.2);
      pGroup.add(gusset);

      // Tall steel security post (y = 0..2.15) rising proudly atop the blast wall
      const post = new THREE.Mesh(tallPostGeo, this.metalVertexMat);
      post.position.y = 1.075;
      const collar = new THREE.Mesh(postCollarGeo, this.metalVertexMat);
      collar.position.y = wallTallH + 0.05;
      pGroup.add(post, collar);

      // Outward-angled security arm tilting outward by ~38°
      const arm = new THREE.Mesh(armGeo, this.metalVertexMat);
      const tilt = 0.65;
      arm.position.set(nx * 0.14, 2.28, nz * 0.14);
      arm.rotation.z = -nx * tilt;
      arm.rotation.x = nz * tilt;
      pGroup.add(arm);

      // Ceramic glowing cyan insulators on mid rail, main crest (y = 2.05), and outer angled arm tip (y = 2.42)
      const insMid = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      insMid.position.set(0, 1.74, 0);
      const insMain = new THREE.Mesh(tallInsulatorGeo, this.fenceInsulatorMat);
      insMain.position.set(0, 2.05, 0);
      const insTip = new THREE.Mesh(tallInsulatorGeo, this.fenceInsulatorMat);
      insTip.position.set(nx * 0.25, 2.42, nz * 0.25);
      pGroup.add(insMid, insMain, insTip);

      fenceGroup.add(pGroup);
    };

    const addTallBlastSegment = (opts: {
      x1: number;
      z1: number;
      x2: number;
      z2: number;
      outX: number;
      outZ: number;
      spacing?: number;
      skipStartPost?: boolean;
      skipEndPost?: boolean;
      wallStartTrim?: number;
      wallEndTrim?: number;
    }) => {
      const {
        x1,
        z1,
        x2,
        z2,
        outX,
        outZ,
        spacing = 3.0,
        skipStartPost = false,
        skipEndPost = false,
        wallStartTrim = 0,
        wallEndTrim = 0,
      } = opts;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const dist = Math.hypot(dx, dz);
      const isAlongX = Math.abs(dx) >= Math.abs(dz);
      const steps = Math.max(2, Math.round(dist / spacing));

      // Modular reinforced concrete blast wall bays + top steel coping + bottom hazard toe trim (~3.0m per bay!)
      const totalWallH = wallTallH + wallTallEmbed;
      const wallCenterY = wallTallH - totalWallH * 0.5;
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        let bx1 = THREE.MathUtils.lerp(x1, x2, t0);
        let bz1 = THREE.MathUtils.lerp(z1, z2, t0);
        let bx2 = THREE.MathUtils.lerp(x1, x2, t1);
        let bz2 = THREE.MathUtils.lerp(z1, z2, t1);

        if (i === 0 && wallStartTrim !== 0) {
          const trimFrac = wallStartTrim / dist;
          bx1 += dx * trimFrac;
          bz1 += dz * trimFrac;
        }
        if (i === steps - 1 && wallEndTrim !== 0) {
          const trimFrac = wallEndTrim / dist;
          bx2 -= dx * trimFrac;
          bz2 -= dz * trimFrac;
        }

        const bayLen = Math.hypot(bx2 - bx1, bz2 - bz1);
        if (bayLen < 0.15) continue;
        const cx = (bx1 + bx2) * 0.5;
        const cz = (bz1 + bz2) * 0.5;

        const panelW = isAlongX ? bayLen : wallTallThickness;
        const panelD = isAlongX ? wallTallThickness : bayLen;
        const wallPanel = new THREE.Mesh(
          optimizeRoundedBox(panelW, totalWallH, panelD, 1, 0.025),
          curbMat
        );
        wallPanel.position.set(cx, wallCenterY, cz);

        const capW = isAlongX ? bayLen : wallTallThickness + 0.04;
        const capD = isAlongX ? wallTallThickness + 0.04 : bayLen;
        const wallCap = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(capW, 0.055, capD, 1, 0.015), 0x768392),
          this.metalVertexMat
        );
        wallCap.position.set(cx, wallTallH + 0.02, cz);

        // Crisp unstretched diagonal yellow-black hazard stripe toe trim along base of each bay
        const hazLen = Math.max(0.2, bayLen - 0.14);
        const hazW = isAlongX ? hazLen : wallTallThickness + 0.035;
        const hazD = isAlongX ? wallTallThickness + 0.035 : hazLen;
        const hazardTrim = new THREE.Mesh(new THREE.BoxGeometry(hazW, 0.16, hazD), this.hazardMat);
        hazardTrim.position.set(cx, 0.08, cz);

        fenceGroup.add(wallPanel, wallCap, hazardTrim);
      }

      // Buttress pilasters & tall steel security posts every ~3.0m
      for (let i = 0; i <= steps; i++) {
        if (i === 0 && skipStartPost) continue;
        if (i === steps && skipEndPost) continue;
        const t = i / steps;
        addTallPilasterAndPost(
          THREE.MathUtils.lerp(x1, x2, t),
          THREE.MathUtils.lerp(z1, z2, t),
          outX,
          outZ,
          isAlongX
        );
      }

      // 2 horizontal steel security mesh wires above the blast wall (y = 1.48 & 1.74)
      for (const wy of [1.48, 1.74]) {
        addWireSpan(new THREE.Vector3(x1, wy, z1), new THREE.Vector3(x2, wy, z2), 0.014, this.metalVertexMat, 0x94a2b0);
      }

      // Vertical wire mesh ribs every ~0.85m above the concrete wall (y = 1.26..1.98)
      const ribCount = Math.max(2, Math.floor(dist / 0.85));
      for (let i = 1; i < ribCount; i++) {
        const t = i / ribCount;
        const rx = THREE.MathUtils.lerp(x1, x2, t);
        const rz = THREE.MathUtils.lerp(z1, z2, t);
        addWireSpan(new THREE.Vector3(rx, 1.26, rz), new THREE.Vector3(rx, 1.98, rz), 0.008, this.metalVertexMat, 0x94a2b0);
      }

      // 2 glowing cyan high-voltage electric wires (main crest y = 2.05 & outer angled arm y = 2.42!)
      const len = Math.hypot(outX, outZ) || 1;
      const nx = outX / len;
      const nz = outZ / len;
      addWireSpan(new THREE.Vector3(x1, 2.05, z1), new THREE.Vector3(x2, 2.05, z2), 0.024, this.fenceCyanMat);
      if (skipEndPost && wallEndTrim > 0) {
        const trimFrac = wallEndTrim / dist;
        const bendX = x2 - dx * trimFrac + nx * 0.25;
        const bendZ = z2 - dz * trimFrac + nz * 0.25;
        addWireSpan(
          new THREE.Vector3(x1 + nx * 0.25, 2.42, z1 + nz * 0.25),
          new THREE.Vector3(bendX, 2.42, bendZ),
          0.022,
          this.fenceCyanMat
        );
        addWireSpan(new THREE.Vector3(bendX, 2.42, bendZ), new THREE.Vector3(x2, 2.42, z2), 0.022, this.fenceCyanMat);
      } else {
        addWireSpan(
          new THREE.Vector3(x1 + nx * 0.25, 2.42, z1 + nz * 0.25),
          new THREE.Vector3(x2 + nx * 0.25, 2.42, z2 + nz * 0.25),
          0.022,
          this.fenceCyanMat
        );
      }
    };

    // 1) North reinforced blast wall + electric fence (z = -6.4, x ∈ [-18.0, +18.0], facing -Z)
    addTallBlastSegment({
      x1: minX,
      z1: minZ,
      x2: maxX,
      z2: minZ,
      outX: 0,
      outZ: -1,
      spacing: 3.0,
      wallStartTrim: -0.14,
      wallEndTrim: -0.14,
    });

    // 2) East reinforced blast wall + electric fence (x = +18.0, z ∈ [-6.4, +5.45], facing +X)
    addTallBlastSegment({
      x1: maxX,
      z1: minZ,
      x2: maxX,
      z2: eastDropZ,
      outX: 1,
      outZ: 0,
      spacing: 2.96,
      skipStartPost: true,
      wallStartTrim: 0.14,
    });

    // 3) West-North reinforced blast wall + electric fence (x = -18.0, z ∈ [-6.4, +1.65], facing -X)
    addTallBlastSegment({
      x1: minX,
      z1: minZ,
      x2: minX,
      z2: gateZStart,
      outX: -1,
      outZ: 0,
      spacing: 2.68,
      skipStartPost: true,
      skipEndPost: true, // Anchors cleanly into North Fortified Gate Pillar at z = +1.65
      wallStartTrim: 0.14,
      wallEndTrim: 0.24,
    });

    // Seamless outer high-voltage corner bridges at NW (-18, -6.4) & NE (+18, -6.4)
    addWireSpan(
      new THREE.Vector3(minX, 2.42, minZ - 0.25),
      new THREE.Vector3(minX - 0.25, 2.42, minZ - 0.25),
      0.022,
      this.fenceCyanMat
    );
    addWireSpan(
      new THREE.Vector3(minX - 0.25, 2.42, minZ - 0.25),
      new THREE.Vector3(minX - 0.25, 2.42, minZ),
      0.022,
      this.fenceCyanMat
    );
    addWireSpan(
      new THREE.Vector3(maxX, 2.42, minZ - 0.25),
      new THREE.Vector3(maxX + 0.25, 2.42, minZ - 0.25),
      0.022,
      this.fenceCyanMat
    );
    addWireSpan(
      new THREE.Vector3(maxX + 0.25, 2.42, minZ - 0.25),
      new THREE.Vector3(maxX + 0.25, 2.42, minZ),
      0.022,
      this.fenceCyanMat
    );

    // Helper for cutaway low concrete security wall bays (height = 0.42m, thickness = 0.24m)
    const addLowCutawayWallBay = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const bayLen = Math.hypot(dx, dz);
      if (bayLen < 0.12) return;
      const isAlongX = Math.abs(dx) >= Math.abs(dz);
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;
      const totalH = wallLowH + wallLowEmbed;
      const cy = wallLowH - totalH * 0.5;

      const panel = new THREE.Mesh(
        optimizeRoundedBox(isAlongX ? bayLen : wallLowThickness, totalH, isAlongX ? wallLowThickness : bayLen, 1, 0.025),
        curbMat
      );
      panel.position.set(cx, cy, cz);

      const cap = new THREE.Mesh(
        paintGeometry(
          optimizeRoundedBox(
            isAlongX ? bayLen : wallLowThickness + 0.035,
            0.045,
            isAlongX ? wallLowThickness + 0.035 : bayLen,
            1,
            0.015
          ),
          0x768392
        ),
        this.metalVertexMat
      );
      cap.position.set(cx, wallLowH + 0.015, cz);

      const hazLen = Math.max(0.2, bayLen - 0.14);
      const hazard = new THREE.Mesh(
        new THREE.BoxGeometry(
          isAlongX ? hazLen : wallLowThickness + 0.03,
          0.11,
          isAlongX ? wallLowThickness + 0.03 : hazLen
        ),
        this.hazardMat
      );
      hazard.position.set(cx, 0.055, cz);

      fenceGroup.add(panel, cap, hazard);
    };

    const addShortSecurityPost = (x: number, z: number, isAlongX: boolean) => {
      const pil = new THREE.Mesh(
        paintGeometry(
          optimizeRoundedBox(isAlongX ? 0.18 : 0.31, wallLowH + wallLowEmbed + 0.03, isAlongX ? 0.31 : 0.18, 1, 0.02),
          0x768392
        ),
        this.metalVertexMat
      );
      pil.position.set(x, (wallLowH - wallLowEmbed) * 0.5 + 0.015, z);

      const sp = new THREE.Mesh(shortPostGeo, this.metalVertexMat);
      sp.position.set(x, 0.36, z);
      const topNub = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      topNub.position.set(x, 0.68, z);
      const lowNub = new THREE.Mesh(shortInsulatorGeo, this.fenceInsulatorMat);
      lowNub.scale.setScalar(0.75);
      lowNub.position.set(x, 0.54, z);
      fenceGroup.add(pil, sp, topNub, lowNub);
    };

    // 4) Camera-facing South Cutaway Low Security Wall & Electric Wire (z = +6.65, x ∈ [-18.0, +18.0], ZERO yard/house occlusion!)
    const frontSteps = 12;
    for (let i = 0; i < frontSteps; i++) {
      const fx1 = i === 0 ? minX - 0.12 : THREE.MathUtils.lerp(minX, maxX, i / frontSteps);
      const fx2 = i === frontSteps - 1 ? maxX + 0.12 : THREE.MathUtils.lerp(minX, maxX, (i + 1) / frontSteps);
      addLowCutawayWallBay(fx1, maxZ, fx2, maxZ);
    }
    for (let i = 0; i <= frontSteps; i++) {
      const fx = THREE.MathUtils.lerp(minX, maxX, i / frontSteps);
      addShortSecurityPost(fx, maxZ, true);
    }
    addWireSpan(new THREE.Vector3(minX, 0.54, maxZ), new THREE.Vector3(maxX, 0.54, maxZ), 0.013, this.metalVertexMat, 0x6f7f90);
    addWireSpan(new THREE.Vector3(minX, 0.68, maxZ), new THREE.Vector3(maxX, 0.68, maxZ), 0.022, this.fenceCyanMat);

    // 5) East-South cutaway transition (x = +18.0, z = +5.45 -> +6.65)
    addLowCutawayWallBay(maxX, eastDropZ + 0.1, maxX, maxZ - 0.12);
    addWireSpan(new THREE.Vector3(maxX, 2.05, eastDropZ), new THREE.Vector3(maxX, 0.68, maxZ), 0.022, this.fenceCyanMat);
    addWireSpan(new THREE.Vector3(maxX, 1.48, eastDropZ), new THREE.Vector3(maxX, 0.54, maxZ), 0.013, this.metalVertexMat, 0x6f7f90);

    // 6) West-South cutaway segment connecting south gate pillar (z = +4.15) to front-left corner (z = +6.65)
    addLowCutawayWallBay(minX, gateZEnd + 0.26, minX, maxZ - 0.12);
    addShortSecurityPost(minX, 5.4, false);
    addWireSpan(new THREE.Vector3(minX, 0.54, gateZEnd), new THREE.Vector3(minX, 0.54, maxZ), 0.013, this.metalVertexMat, 0x6f7f90);
    addWireSpan(new THREE.Vector3(minX, 0.68, gateZEnd), new THREE.Vector3(minX, 0.68, maxZ), 0.022, this.fenceCyanMat);
    // High-voltage conduit arching cleanly over the relocated Fortified Mountain Gate lintel
    addWireSpan(new THREE.Vector3(minX, 0.68, gateZEnd), new THREE.Vector3(minX, 2.98, gateZEnd), 0.02, this.fenceCyanMat);
    addWireSpan(
      new THREE.Vector3(minX, 2.98, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZStart),
      0.022,
      this.fenceCyanMat
    );
    addWireSpan(
      new THREE.Vector3(minX, 2.98, gateZStart),
      new THREE.Vector3(minX, 2.05, gateZStart),
      0.02,
      this.fenceCyanMat
    );

    // --- 7. Animated Electric Pulse Beads (6 glowing cyan-white orbs zipping around full 36m×13.05m 360° wire!) ---
    this.fenceLoopPoints.push(
      new THREE.Vector3(minX, 2.05, minZ),
      new THREE.Vector3(maxX, 2.05, minZ),
      new THREE.Vector3(maxX, 2.05, eastDropZ),
      new THREE.Vector3(maxX, 0.68, maxZ),
      new THREE.Vector3(minX, 0.68, maxZ),
      new THREE.Vector3(minX, 0.68, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZEnd),
      new THREE.Vector3(minX, 2.98, gateZStart),
      new THREE.Vector3(minX, 2.05, gateZStart),
      new THREE.Vector3(minX, 2.05, minZ)
    );

    let acc = 0;
    this.fenceLoopCumLen.push(0);
    for (let i = 1; i < this.fenceLoopPoints.length; i++) {
      acc += this.fenceLoopPoints[i - 1].distanceTo(this.fenceLoopPoints[i]);
      this.fenceLoopCumLen.push(acc);
    }
    this.fenceLoopTotalLen = Math.max(1, acc);

    const beadGeo = new THREE.SphereGeometry(0.06, 8, 6);
    for (let i = 0; i < 6; i++) {
      const bead = new THREE.Mesh(beadGeo, this.pulseBeadMat);
      bead.castShadow = false;
      bead.receiveShadow = false;
      bead.userData.noMerge = true;
      this.pulseBeads.push(bead);
      fenceGroup.add(bead);
    }

    // Perimeter blast wall, electric wires, mesh ribs & insulators receive shadows cleanly without bloating the shadow pass!
    setShadowFlags(fenceGroup, false, true);
    for (const bead of this.pulseBeads) {
      bead.castShadow = false;
      bead.receiveShadow = false;
    }

    // Merge all static concrete blast panels, pilasters, hazard trims, posts, wires & insulators into 5 draw calls (+ 6 animated beads)!
    mergeStaticSubtree(fenceGroup);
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
  private buildFortifiedGateAndWatchtower(pendingSnowMeshes: THREE.Mesh[]): THREE.Group {
    const concreteMat = new THREE.MeshLambertMaterial({
      map: getConcreteWallTexture(),
      color: 0xf0e9dc,
    });
    const barrierMat = new THREE.MeshLambertMaterial({ map: getBarrierStripeTexture() });
    const hvSignMat = new THREE.MeshLambertMaterial({
      map: getHighVoltageSignTexture(),
      emissive: 0xffd266,
      emissiveIntensity: 0.08,
    });

    // --- A. Fortified Mountain Gate Assembly at (ESTATE_BOUNDS.gateX, -0.04, ESTATE_BOUNDS.gateZ) = (-18.0, -0.04, +2.90) ---
    const gateGroup = new THREE.Group();
    gateGroup.name = 'FortifiedMountainGate';
    gateGroup.position.set(ESTATE_BOUNDS.gateX, -0.04, ESTATE_BOUNDS.gateZ);

    // Twin tall concrete-steel fortified gate pillars (h = 3.1) at local z = -1.25 (+1.65) and +1.25 (+4.15)
    for (const pz of [-1.25, 1.25]) {
      const pillar = new THREE.Mesh(optimizeRoundedBox(0.46, 3.1, 0.46, 1, 0.04), concreteMat);
      pillar.position.set(0, 1.55, pz);

      const baseCollar = new THREE.Mesh(optimizeRoundedBox(0.56, 0.42, 0.56, 1, 0.03), this.hazardMat);
      baseCollar.position.set(0, 0.21, pz);

      const midBand = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.5, 0.14, 0.5, 1, 0.02), 0x2b3440), this.metalVertexMat);
      midBand.position.set(0, 1.65, pz);
      const topCap = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.56, 0.14, 0.56, 1, 0.03), 0x2b3440), this.metalVertexMat);
      topCap.position.set(0, 3.12, pz);

      const beaconBase = new THREE.Mesh(paintGeometry(new THREE.CylinderGeometry(0.11, 0.14, 0.1, 8), 0x4b5969), this.metalVertexMat);
      beaconBase.position.set(0, 3.22, pz);
      const beaconDome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), this.gateBeaconMat);
      beaconDome.scale.set(1, 1.15, 1);
      beaconDome.position.set(0, 3.34, pz);

      gateGroup.add(pillar, baseCollar, midBand, topCap, beaconBase, beaconDome);
    }

    // Overhead reinforced gantry lintel spanning twin pillars at y = 2.96
    const gantryBeam = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.32, 0.22, 2.66, 1, 0.03), 0x2b3440), this.metalVertexMat);
    gantryBeam.position.set(0, 2.96, 0);
    const gantryHazard = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 2.08), this.hazardMat);
    gantryHazard.position.set(0, 2.94, 0);
    gateGroup.add(gantryBeam, gantryHazard);

    // Hazard yellow-black fortified steel gate leaves (slightly ajar for welcoming passage!)
    const buildGateLeaf = (hingeZ: number, swingDir: number) => {
      const leafPivot = new THREE.Group();
      leafPivot.position.set(0, 0.06, hingeZ);
      leafPivot.rotation.y = swingDir * 0.55;

      const leafW = 0.88;
      const frame = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.09, 1.82, leafW, 1, 0.02), 0x2b3440), this.metalVertexMat);
      frame.position.set(0, 0.91, -swingDir * (leafW * 0.5));
      const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, leafW - 0.06), this.hazardMat);
      kickPlate.position.set(0, 0.34, -swingDir * (leafW * 0.5));

      for (const barY of [0.82, 1.16, 1.5]) {
        const bar = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.11, 0.065, leafW - 0.1), 0x4b5969), this.metalVertexMat);
        bar.position.set(0, barY, -swingDir * (leafW * 0.5));
        leafPivot.add(bar);
      }

      leafPivot.add(frame, kickPlate);
      gateGroup.add(leafPivot);
    };
    buildGateLeaf(-1.0, -1);
    buildGateLeaf(1.0, 1);

    // Mechanical Red-White Striped Barrier Arm & Yellow Motor Box mounted on west side of north pillar
    const boomBox = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.36, 0.98, 0.38, 1, 0.04), 0xe6a629), this.matteVertexMat);
    boomBox.position.set(-0.36, 0.49, -1.38);
    const boomCap = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.4, 0.1, 0.42), 0x2b3440), this.metalVertexMat);
    boomCap.position.set(-0.36, 1.0, -1.38);

    const armPivot = new THREE.Group();
    armPivot.position.set(-0.42, 0.86, -1.26);
    armPivot.rotation.x = -0.58;

    const barrierArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 2.55), barrierMat);
    barrierArm.position.set(0, 0, 1.24);
    const armCounterweight = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.12, 0.16, 0.32), 0x2b3440), this.metalVertexMat);
    armCounterweight.position.set(0, 0, -0.18);
    const armTipLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 8, 6),
      new THREE.MeshLambertMaterial({ color: 0xffd6d6, emissive: 0xe85a5a, emissiveIntensity: 0.65 })
    );
    armTipLed.position.set(0, 0, 2.52);
    armPivot.add(barrierArm, armCounterweight, armTipLed);
    gateGroup.add(boomBox, boomCap, armPivot);

    // High-Voltage Yellow Lightning Warning Signs on gate pillars
    const hvSignPlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.54), hvSignMat);
    hvSignPlate.position.set(-0.26, 1.98, -1.25);
    const hvSignSouth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.42), hvSignMat);
    hvSignSouth.position.set(-0.26, 1.92, 1.25);
    gateGroup.add(hvSignPlate, hvSignSouth);

    // Keep crisp shadow casting on main gate pillars/steel/hazard while keeping tiny signs/LEDs/emissive beacons shadow-free
    setShadowFlags(gateGroup, true, true);
    hvSignPlate.castShadow = false;
    hvSignSouth.castShadow = false;
    armTipLed.castShadow = false;
    gateGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material === this.gateBeaconMat) {
        child.castShadow = false;
      }
    });

    // Batch static gate sub-parts cleanly BEFORE collecting gateInteractiveMeshes so raycasting
    // hits every live merged gate mesh (dropping gate from 32 -> 9 draw calls with 100% click fidelity!)
    mergeStaticSubtree(gateGroup);

    // Invisible generous click hitbox covering the fortified gate & barrier arm for crisp clicking!
    const gateClickBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 3.4, 3.2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    gateClickBox.position.set(-0.15, 1.65, 0);
    gateClickBox.castShadow = false;
    gateClickBox.receiveShadow = false;
    gateClickBox.userData.noMerge = true;
    gateGroup.add(gateClickBox);

    // Protect all resulting gate meshes & push ALL Mesh leaves into gateInteractiveMeshes (non-recursive raycast!)
    gateGroup.userData.noMerge = true;
    gateGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.noMerge = true;
        this.gateInteractiveMeshes.push(child);
      }
    });
    this.group.add(gateGroup);

    // --- B. Guard Watchtower (`x = -18.75, z = -2.2`, h = 4.3) with Sweeping Volumetric Searchlight ---
    const towerGroup = new THREE.Group();
    towerGroup.name = 'GuardWatchtower';
    towerGroup.position.set(ESTATE_BOUNDS.watchtowerX, -0.04, ESTATE_BOUNDS.watchtowerZ);

    const legBotOff = 0.48;
    const legTopOff = 0.36;
    const platformY = 3.18;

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
      const leg = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.042, 0.052, dir.length(), 6), 0x2b3440),
        this.metalVertexMat
      );
      leg.position.copy(pBot).addScaledVector(dir, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      towerGroup.add(leg);
    }

    // 3 Tiers of horizontal & diagonal X-bracing steel lattice struts
    const addStrut = (a: THREE.Vector3, b: THREE.Vector3, r = 0.022) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const strut = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(r, r, len, 5), 0x4b5969),
        this.metalVertexMat
      );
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
    const deck = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.18, 0.12, 1.18, 1, 0.03), 0x2b3440), this.metalVertexMat);
    deck.position.y = platformY;
    const deckHazard = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.055, 1.22), this.hazardMat);
    deckHazard.position.y = platformY - 0.04;
    towerGroup.add(deck, deckHazard);

    const boothBody = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.84, 0.94, 0.84, 1, 0.04), 0x768392), this.metalVertexMat);
    boothBody.position.y = platformY + 0.52;
    const boothWindow = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.28, 0.88),
      new THREE.MeshLambertMaterial({
        color: 0xfff4d8,
        emissive: 0xffd28a,
        emissiveIntensity: 0.35,
      })
    );
    boothWindow.position.y = platformY + 0.68;

    const boothRoof = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.04, 0.14, 1.04, 1, 0.03), 0x2b3440), this.metalVertexMat);
    boothRoof.position.y = platformY + 1.04;

    // Blizzard snow cap on watchtower roof (collected into single snowGroup batch!)
    const towerSnow = new THREE.Mesh(optimizeRoundedBox(1.0, 0.08, 1.0, 1, 0.03), this.snowMat);
    towerSnow.position.y = platformY + 1.13;
    towerSnow.userData.noMerge = true;
    pendingSnowMeshes.push(towerSnow);

    const antenna = new THREE.Mesh(paintGeometry(new THREE.CylinderGeometry(0.016, 0.022, 0.55, 5), 0x4b5969), this.metalVertexMat);
    antenna.position.set(0.26, platformY + 1.36, -0.22);
    const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), this.gateBeaconMat);
    antennaTip.position.set(0.26, platformY + 1.64, -0.22);

    const railPostGeo = paintGeometry(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 5), 0x2b3440);
    for (const [rx, rz] of corners) {
      const rp = new THREE.Mesh(railPostGeo, this.metalVertexMat);
      rp.position.set(rx * 0.54, platformY + 0.26, rz * 0.54);
      towerGroup.add(rp);
    }
    const railTop = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(1.12, 0.032, 1.12), 0x2b3440), this.metalVertexMat);
    railTop.position.y = platformY + 0.46;

    towerGroup.add(boothBody, boothWindow, boothRoof, towerSnow, antenna, antennaTip, railTop);

    // Sweeping Searchlight Turret mounted on SW deck rail (y = 3.55, sweeping west road & slope!)
    this.watchtowerHead = new THREE.Group();
    this.watchtowerHead.position.set(-0.46, platformY + 0.36, 0.44);

    const turretYoke = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.18, 0.18, 0.18), 0x2b3440), this.metalVertexMat);
    const lampHousing = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.15, 0.11, 0.34, 10), 0x2b3440),
      this.metalVertexMat
    );
    lampHousing.rotation.x = Math.PI * 0.5;
    lampHousing.position.set(0, 0, 0.08);

    const lampLens = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.04, 10), this.searchlightLensMat);
    lampLens.rotation.x = Math.PI * 0.5;
    lampLens.position.set(0, 0, 0.25);

    // Translucent Additive Volumetric Searchlight Cone (ZERO PointLights, soft alpha-fade!)
    const coneLen = 5.4;
    const coneGeo = new THREE.ConeGeometry(1.32, coneLen, 18, 1, true);
    coneGeo.translate(0, -coneLen * 0.5, 0);
    coneGeo.rotateX(-Math.PI * 0.5);

    const outerCone = new THREE.Mesh(coneGeo, this.searchlightConeMat);
    outerCone.position.set(0, 0, 0.25);
    outerCone.castShadow = false;
    outerCone.receiveShadow = false;
    outerCone.userData.noMerge = true;

    const innerConeGeo = new THREE.ConeGeometry(0.58, coneLen * 0.85, 14, 1, true);
    innerConeGeo.translate(0, -coneLen * 0.425, 0);
    innerConeGeo.rotateX(-Math.PI * 0.5);
    const innerCone = new THREE.Mesh(innerConeGeo, this.searchlightInnerMat);
    innerCone.position.set(0, 0, 0.25);
    innerCone.castShadow = false;
    innerCone.receiveShadow = false;
    innerCone.userData.noMerge = true;

    const beamPitchGroup = new THREE.Group();
    beamPitchGroup.rotation.x = 0.62;
    beamPitchGroup.add(lampHousing, lampLens, outerCone, innerCone);

    this.watchtowerHead.add(turretYoke, beamPitchGroup);
    // Watchtower sits on cliff edge: keep castShadow = false on lattice/struts/cones to save shadow pass!
    setShadowFlags(towerGroup, false, true);
    outerCone.receiveShadow = false;
    innerCone.receiveShadow = false;

    // Merge turretYoke + lampHousing inside watchtowerHead (saving 1 DC) before locking watchtowerHead
    mergeStaticSubtree(this.watchtowerHead);
    this.watchtowerHead.userData.noMerge = true;

    towerGroup.add(this.watchtowerHead);
    this.group.add(towerGroup);
    return towerGroup;
  }

  // ============================================================================
  // 4. WINDING S-CURVE SWITCHBACK ROAD & MINIATURE VALLEY TOWN BELOW (y = -4.2)
  // ============================================================================
  private buildSwitchbackRoadAndValleyTown(parent: THREE.Group, pendingSnowMeshes: THREE.Mesh[]): void {
    const worldGroup = new THREE.Group();

    const valleyRoadMat = new THREE.MeshLambertMaterial({
      map: getValleyAsphaltTexture(),
    });
    const miniAwningMat = new THREE.MeshLambertMaterial({
      map: getMiniAwningTexture(),
    });

    // Shared dynamic emissive valley light materials (soft matte clay daylight glow, all blackout-synced!)
    const valleyWarmAmberMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xfff5dc,
        emissive: 0xffc86b,
        emissiveIntensity: 0.48,
      })
    );
    const valleyOrangeMarqueeMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xffefd6,
        emissive: 0xf5a456,
        emissiveIntensity: 0.5,
      })
    );
    const valleyTurquoiseMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xe2faf3,
        emissive: 0x6cd6b4,
        emissiveIntensity: 0.44,
      })
    );
    const valleyCyanMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xe6f7fc,
        emissive: 0x7ecae6,
        emissiveIntensity: 0.42,
      })
    );
    const valleyCrimsonMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xffe6e4,
        emissive: 0xe8726b,
        emissiveIntensity: 0.48,
      })
    );
    const valleyLavenderMat = this.registerValleyLight(
      new THREE.MeshLambertMaterial({
        color: 0xf4ebfc,
        emissive: 0xc29ae6,
        emissiveIntensity: 0.42,
      })
    );

    // --- A. Winding S-Curve Mountain Switchback Road (relocated West Gate x ≈ -19.5 -> Valley Town y = -4.16) ---
    const valleyShiftZ = 0.8; // Shifts miniature Valley Town plinth north edge to z = +7.90, safely clear of expanded south cliff!
    const vz = (z: number) => z + valleyShiftZ;

    const apron = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.4, 0.16, 2.8, 1, 0.04), 0x646e7a), this.matteVertexMat);
    apron.position.set(-19.55, -0.125, 4.45);
    apron.rotation.y = 0.2;
    worldGroup.add(apron);

    const roadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19.55, -0.05, 4.65),
      new THREE.Vector3(-20.75, -0.78, 6.45),
      new THREE.Vector3(-19.35, -1.82, 7.95),
      new THREE.Vector3(-20.25, -2.88, 9.45),
      new THREE.Vector3(-18.65, -3.72, 10.75),
      new THREE.Vector3(-15.6, -4.16, vz(10.6)),
    ]);

    const segCount = 26;
    const roadWidth = 1.56;
    const curvePts = roadCurve.getSpacedPoints(segCount);
    const outerRailPts: THREE.Vector3[] = [];
    const upVec = new THREE.Vector3(0, 1, 0);
    const guardrailPostGeo = paintGeometry(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 5), 0xc2d0de);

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
        paintGeometry(new THREE.BoxGeometry(roadWidth * 0.96, wallH, segLen + 0.24), 0xc4baab),
        this.graniteVertexMat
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
        paintGeometry(optimizeRoundedBox(roadWidth, 0.14, segLen + 0.2, 1, 0.025), 0x646e7a),
        this.matteVertexMat
      );
      deck.position.y = -0.05;
      slabHolder.add(deck);

      // Dashed yellow centerline markings on alternating road segments
      if (i % 2 === 0) {
        const dash = new THREE.Mesh(
          paintGeometry(new THREE.BoxGeometry(0.09, 0.016, segLen * 0.62), 0xf2c64b),
          this.matteVertexMat
        );
        dash.position.y = 0.026;
        slabHolder.add(dash);
      }

      // Outer drop-off silver metal guardrail stanchions (tz > 0 monotonically, so sideRight hugs outer cliff edge!)
      const tangentHoriz = new THREE.Vector3(segVec.x, 0, segVec.z).normalize();
      const sideRight = new THREE.Vector3().crossVectors(tangentHoriz, upVec).normalize();
      const railAnchor = mid.clone().addScaledVector(sideRight, roadWidth * 0.46);
      railAnchor.y += 0.24;
      outerRailPts.push(railAnchor);

      if (i % 3 === 0) {
        const post = new THREE.Mesh(guardrailPostGeo, this.metalVertexMat);
        post.position.set(railAnchor.x, mid.y + 0.14, railAnchor.z);
        worldGroup.add(post);
      }

      worldGroup.add(slabHolder);
    }

    // Continuous sleek silver metal guardrail ribbon along outer cliff edge of switchback
    if (outerRailPts.length >= 2) {
      const railCurve = new THREE.CatmullRomCurve3(outerRailPts);
      const railTube = new THREE.Mesh(
        paintGeometry(new THREE.TubeGeometry(railCurve, 26, 0.032, 5, false), 0xc2d0de),
        this.metalVertexMat
      );
      worldGroup.add(railTube);
    }

    // 5 Tiny Glowing Warm Roadside Streetlamps along the switchback curve!
    const lampFracs = [0.13, 0.31, 0.5, 0.71, 0.89];
    const lampPoleGeo = paintGeometry(new THREE.CylinderGeometry(0.028, 0.038, 1.05, 6), 0x293340);
    const lampArmGeo = paintGeometry(new THREE.BoxGeometry(0.055, 0.05, 0.28), 0x293340);
    const lampGlobeGeo = new THREE.SphereGeometry(0.088, 7, 6);
    for (const frac of lampFracs) {
      const pt = roadCurve.getPointAt(frac);
      const tan = roadCurve.getTangentAt(frac);
      const tanH = new THREE.Vector3(tan.x, 0, tan.z).normalize();
      const sideOut = new THREE.Vector3().crossVectors(tanH, upVec).normalize();
      const lp = pt.clone().addScaledVector(sideOut, roadWidth * 0.52);

      const lamp = new THREE.Group();
      lamp.position.set(lp.x, pt.y, lp.z);
      const pole = new THREE.Mesh(lampPoleGeo, this.matteVertexMat);
      pole.position.y = 0.52;
      const armYaw = Math.atan2(-sideOut.x, -sideOut.z);
      const arm = new THREE.Mesh(lampArmGeo, this.matteVertexMat);
      arm.position.set(-sideOut.x * 0.12, 1.04, -sideOut.z * 0.12);
      arm.rotation.y = armYaw;
      const globe = new THREE.Mesh(lampGlobeGeo, this.roadLampMat);
      globe.position.set(-sideOut.x * 0.22, 0.98, -sideOut.z * 0.22);
      lamp.add(pole, arm, globe);
      worldGroup.add(lamp);
    }

    // --- B. Expanded Miniature Crossroads Valley Terrace Plinth (y = -4.2, x ∈ [-17.6, +9.1], z ∈ [+7.9, +15.5]) ---
    const valleyY = -4.2;

    const valleyPlinth = new THREE.Mesh(paintGeometry(optimizeRoundedBox(26.7, 0.64, 7.6, 1, 0.08), 0x6e7884), this.matteVertexMat);
    valleyPlinth.position.set(-4.25, valleyY - 0.32, vz(10.9));
    const valleyLip = new THREE.Mesh(paintGeometry(optimizeRoundedBox(26.88, 0.12, 7.78, 1, 0.03), 0x86909c), this.matteVertexMat);
    valleyLip.position.set(-4.25, valleyY - 0.6, vz(10.9));
    const valleyGrassBed = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(26.4, 0.06, 7.3), 0xd4ebd0), this.mossVertexMat);
    valleyGrassBed.position.set(-4.25, valleyY + 0.01, vz(10.9));
    worldGroup.add(valleyPlinth, valleyLip, valleyGrassBed);

    // Valley grass snow blankets in blizzard (sit cleanly below asphalt/sidewalks/plaza tops!)
    const valleyNorthSnow = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.035, 2.2), this.snowMat);
    valleyNorthSnow.position.set(-4.25, valleyY + 0.045, vz(8.35));
    valleyNorthSnow.userData.noMerge = true;
    const valleySouthSnow = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.035, 2.55), this.snowMat);
    valleySouthSnow.position.set(-4.25, valleyY + 0.045, vz(13.22));
    valleySouthSnow.userData.noMerge = true;
    pendingSnowMeshes.push(valleyNorthSnow, valleySouthSnow);
    worldGroup.add(valleyNorthSnow, valleySouthSnow);

    // Wet Dark Asphalt Valley Main Boulevard (z = +11.40, aligned seamlessly with relocated switchback mouth!)
    const mainStreet = new THREE.Mesh(new THREE.BoxGeometry(26.0, 0.07, 1.26), valleyRoadMat);
    mainStreet.position.set(-4.25, valleyY + 0.035, vz(10.6));
    worldGroup.add(mainStreet);

    // Raised North & South Town Sidewalks (segmented cleanly around Central Cross-Street, East Side Street & West Switchback!)
    const sidewalkSpans: [number, number][] = [
      [-9.825, 10.75], // West block: x ∈ [-15.2, -4.45]
      [-1.05, 3.0], // Mid-East block: x ∈ [-2.55, +0.45]
      [5.15, 7.2], // East block: x ∈ [+1.55, +8.75]
    ];
    for (const [sx, sw] of sidewalkSpans) {
      const nWalk = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(sw, 0.11, 0.5), 0xbbb6ad), this.matteVertexMat);
      nWalk.position.set(sx, valleyY + 0.055, vz(9.72));
      const sWalk = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(sw, 0.11, 0.5), 0xbbb6ad), this.matteVertexMat);
      sWalk.position.set(sx, valleyY + 0.055, vz(11.48));
      worldGroup.add(nWalk, sWalk);
    }

    // Central North-South Cross-Street (十字步行街, x = -3.50, cutting cleanly across Main Street!)
    const addCrossRoadArm = (cx: number, width: number, zMin: number, zMax: number, paverHex: number) => {
      const len = zMax - zMin;
      const cz = (zMin + zMax) * 0.5;
      const base = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(width, 0.076, len), 0x67707c), this.matteVertexMat);
      base.position.set(cx, valleyY + 0.038, cz);
      const centerPaver = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(width * 0.56, 0.014, len - 0.12), paverHex),
        this.matteVertexMat
      );
      centerPaver.position.set(cx, valleyY + 0.078, cz);
      worldGroup.add(base, centerPaver);
    };
    // Central Cross-Street (x = -3.50, width = 1.90; south arm butts cleanly into southPromenade)
    addCrossRoadArm(-3.5, 1.9, vz(7.45), vz(9.97), 0xb8b2a6);
    addCrossRoadArm(-3.5, 1.9, vz(11.23), vz(14.02), 0xb8b2a6);
    // Crossroads Intersection Pad (sits crisp on Main Street with zero Z-fighting)
    const crossHub = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(1.94, 0.014, 1.24), 0x626b78), this.matteVertexMat);
    crossHub.position.set(-3.5, valleyY + 0.073, vz(10.6));
    worldGroup.add(crossHub);

    // East Side Street (东侧商业辅道, x = +1.00, width = 1.10; south arm butts cleanly into southPromenade)
    addCrossRoadArm(1.0, 1.1, vz(7.55), vz(9.97), 0xa8a49c);
    addCrossRoadArm(1.0, 1.1, vz(11.23), vz(14.02), 0xa8a49c);

    // West Shortcut Alley (西侧小巷, x = -7.50, width = 0.66)
    addCrossRoadArm(-7.5, 0.66, vz(7.65), vz(9.52), 0xa29e96);
    addCrossRoadArm(-7.5, 0.66, vz(11.68), vz(14.22), 0xa29e96);

    // South Night-Market Promenade (南侧夜市步道, z = +15.04, linking Cross-Street to SE Night-Market Plaza!)
    const southPromenade = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(12.5, 0.088, 0.44), 0xb2aba0), this.matteVertexMat);
    southPromenade.position.set(1.85, valleyY + 0.044, vz(14.24));
    worldGroup.add(southPromenade);

    // Crisp 4-Way Crossroads & Street Zebra Crosswalks!
    const zebraEWGeo = paintGeometry(new THREE.BoxGeometry(0.48, 0.014, 0.14), 0xdce4ee);
    for (const cx of [-11.15, -4.72, -2.28]) {
      for (let s = 0; s < 4; s++) {
        const stripe = new THREE.Mesh(zebraEWGeo, this.matteVertexMat);
        stripe.position.set(cx, valleyY + 0.076, vz(10.18 + s * 0.28));
        worldGroup.add(stripe);
      }
    }
    const zebraNSGeo = paintGeometry(new THREE.BoxGeometry(0.14, 0.014, 0.42), 0xdce4ee);
    for (const cz of [vz(9.74), vz(11.46)]) {
      for (let s = 0; s < 4; s++) {
        const stripe = new THREE.Mesh(zebraNSGeo, this.matteVertexMat);
        stripe.position.set(-3.98 + s * 0.32, valleyY + 0.088, cz);
        worldGroup.add(stripe);
      }
      // East Side Street mini crosswalks
      for (let s = 0; s < 3; s++) {
        const stripe = new THREE.Mesh(zebraNSGeo, this.matteVertexMat);
        stripe.position.set(0.74 + s * 0.26, valleyY + 0.088, cz);
        worldGroup.add(stripe);
      }
    }

    // Helper for overhead festive lantern wire spans (reused by Cross-Street portals & Night-Market Plaza!)
    const lanternBeadGeo = new THREE.SphereGeometry(0.068, 6, 5);
    const lanternPalette = [valleyWarmAmberMat, valleyOrangeMarqueeMat, valleyCrimsonMat];
    const addCordSeg = (a: THREE.Vector3, b: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.01) return;
      const wire = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.01, 0.01, len, 4), 0x1e2630),
        this.matteVertexMat
      );
      wire.position.copy(a).addScaledVector(dir, 0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      worldGroup.add(wire);
    };
    const addLanternString = (
      p1: THREE.Vector3,
      p2: THREE.Vector3,
      beadCount: number,
      sag: number,
      colorOffset = 0
    ) => {
      const midSag = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      midSag.y -= sag;
      addCordSeg(p1, midSag);
      addCordSeg(midSag, p2);
      for (let i = 1; i <= beadCount; i++) {
        const t = i / (beadCount + 1);
        const drop = Math.sin(t * Math.PI) * sag;
        const bx = THREE.MathUtils.lerp(p1.x, p2.x, t);
        const by = THREE.MathUtils.lerp(p1.y, p2.y, t) - drop - 0.045;
        const bz = THREE.MathUtils.lerp(p1.z, p2.z, t);
        const bead = new THREE.Mesh(lanternBeadGeo, lanternPalette[(i + colorOffset) % lanternPalette.length]);
        bead.position.set(bx, by, bz);
        worldGroup.add(bead);
      }
    };

    // Festive Overhead Cross-Street Lantern Portals (North & South mouths of Central Cross-Street!)
    const portalPostGeo = paintGeometry(new THREE.CylinderGeometry(0.03, 0.04, 1.38, 6), 0x322826);
    for (const [pz, offset] of [
      [vz(9.42), 0],
      [vz(11.86), 1],
    ] as [number, number][]) {
      const postL = new THREE.Mesh(portalPostGeo, this.matteVertexMat);
      postL.position.set(-4.36, valleyY + 0.72, pz);
      const postR = new THREE.Mesh(portalPostGeo, this.matteVertexMat);
      postR.position.set(-2.64, valleyY + 0.72, pz);
      worldGroup.add(postL, postR);
      addLanternString(
        new THREE.Vector3(-4.36, valleyY + 1.36, pz),
        new THREE.Vector3(-2.64, valleyY + 1.36, pz),
        4,
        0.12,
        offset
      );
    }

    // --- C. 0.44-Scale Recognizable Crossroads Valley Town Landmarks ---
    const landmarkBaseY = valleyY + 0.05;
    const northRowZ = vz(8.65);
    const southRowZ = vz(12.66);

    // ==================== NORTH ROW (facing +Z along z = +8.65) ====================

    // 1. Miniature Supermarket (x = -9.3): orange-white striped awning, dual rooftop AC fans, warm amber storefront & marquee!
    {
      const g = new THREE.Group();
      g.position.set(-9.3, landmarkBaseY, northRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.75, 1.48, 1.88, 1, 0.05), 0xf5efe2), this.matteVertexMat);
      body.position.y = 0.74;
      const parapet = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.85, 0.2, 1.98, 1, 0.03), 0x6d7c8c), this.matteVertexMat);
      parapet.position.y = 1.54;

      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.09, 0.48), miniAwningMat);
      awning.position.set(0, 1.06, 1.1);
      awning.rotation.x = 0.24;

      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyWarmAmberMat);
      winL.position.set(-0.78, 0.58, 0.94);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyWarmAmberMat);
      winR.position.set(0.78, 0.58, 0.94);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.78, 0.06), valleyWarmAmberMat);
      door.position.set(0, 0.44, 0.94);

      const marqueeFrame = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.26, 0.34, 0.12), 0x354354), this.matteVertexMat);
      marqueeFrame.position.set(0, 1.66, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.06), valleyOrangeMarqueeMat);
      marqueeFace.position.set(0, 1.66, 1.01);

      // Dual rooftop AC units with spinning fans (2 blades merged per rotor -> 2 DCs total!)
      const bladeMat = new THREE.MeshLambertMaterial({ color: 0xe2ecf5 });
      for (const [hx, hz] of [
        [-0.72, -0.34],
        [0.64, -0.4],
      ]) {
        const hBox = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.66, 0.28, 0.54), 0x9aa9ba), this.metalVertexMat);
        hBox.position.set(hx, 1.74, hz);
        const ring = new THREE.Mesh(paintGeometry(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 8), 0x26303b), this.metalVertexMat);
        ring.position.set(hx, 1.89, hz);
        const rotor = new THREE.Group();
        rotor.position.set(hx, 1.93, hz);
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.055), bladeMat);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.02, 0.26), bladeMat);
        rotor.add(b1, b2);
        mergeStaticSubtree(rotor);
        rotor.userData.noMerge = true;
        this.miniAcFans.push(rotor);
        g.add(hBox, ring, rotor);
      }

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.09, 1.84), this.snowMat);
      snowCap.position.y = 1.64;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, parapet, awning, winL, winR, door, marqueeFrame, marqueeFace, snowCap);
      worldGroup.add(g);
    }

    // 2. Miniature 24H Pharmacy (x = -5.8): mint-white clinic facade, glowing turquoise windows & blooming neon green cross `+`!
    {
      const g = new THREE.Group();
      g.position.set(-5.8, landmarkBaseY, northRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.38, 1.44, 1.84, 1, 0.05), 0xedf9f4), this.matteVertexMat);
      body.position.y = 0.72;
      const topTrim = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.48, 0.18, 1.92, 1, 0.03), 0x2ec486), this.matteVertexMat);
      topTrim.position.y = 1.48;

      const canopy = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.26, 0.08, 0.4), 0xedf9f4), this.matteVertexMat);
      canopy.position.set(0, 1.04, 1.04);
      const canopyLed = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.04, 0.05), valleyTurquoiseMat);
      canopyLed.position.set(0, 1.01, 1.22);

      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.06), valleyTurquoiseMat);
      winL.position.set(-0.66, 0.56, 0.92);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.06), valleyTurquoiseMat);
      winR.position.set(0.66, 0.56, 0.92);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.76, 0.06), valleyTurquoiseMat);
      door.position.set(0, 0.42, 0.92);

      const crossGroup = new THREE.Group();
      crossGroup.position.set(0, 2.02, 0.54);
      const stand = new THREE.Mesh(paintGeometry(new THREE.CylinderGeometry(0.045, 0.06, 0.36, 6), 0x2ec486), this.matteVertexMat);
      stand.position.y = -0.36;
      const vBar = new THREE.Mesh(optimizeRoundedBox(0.2, 0.64, 0.13, 1, 0.03), this.pharmacyCrossMat);
      const hBar = new THREE.Mesh(optimizeRoundedBox(0.64, 0.2, 0.13, 1, 0.03), this.pharmacyCrossMat);
      crossGroup.add(stand, vBar, hBar);

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.09, 1.8), this.snowMat);
      snowCap.position.y = 1.59;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, topTrim, canopy, canopyLed, winL, winR, door, crossGroup, snowCap);
      worldGroup.add(g);
    }

    // 3. Miniature Hardware Store (x = -1.05): sloped corrugated bronze roof, warm-orange marquee & hazard-striped roller door!
    {
      const g = new THREE.Group();
      g.position.set(-1.05, landmarkBaseY, northRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.58, 1.42, 1.86, 1, 0.05), 0xd6c4ae), this.matteVertexMat);
      body.position.y = 0.71;

      // Sloped corrugated terracotta-bronze tin roof!
      const roofPivot = new THREE.Group();
      roofPivot.position.set(0, 1.56, 0);
      roofPivot.rotation.x = 0.12;
      const roofDeck = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.74, 0.11, 2.02), 0xc27a57), this.metalVertexMat);
      roofPivot.add(roofDeck);
      const ribGeo = paintGeometry(new THREE.BoxGeometry(0.06, 0.055, 1.96), 0xd69370);
      for (let rx = -1.16; rx <= 1.16; rx += 0.29) {
        const rib = new THREE.Mesh(ribGeo, this.metalVertexMat);
        rib.position.set(rx, 0.065, 0);
        roofPivot.add(rib);
      }

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.08, 1.96), this.snowMat);
      snowCap.position.y = 0.11;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);
      roofPivot.add(snowCap);

      const marqueeBox = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.14, 0.32, 0.12), 0x3b4450), this.metalVertexMat);
      marqueeBox.position.set(0, 1.56, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 0.06), valleyOrangeMarqueeMat);
      marqueeFace.position.set(0, 1.56, 1.01);

      const rollerDoor = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.96, 0.9, 0.08), 0x3b4450), this.metalVertexMat);
      rollerDoor.position.set(0, 0.46, 0.92);
      const rollerHazard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.16, 0.1), this.hazardMat);
      rollerHazard.position.set(0, 0.92, 0.94);
      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.06), valleyOrangeMarqueeMat);
      winL.position.set(-0.88, 0.62, 0.93);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.06), valleyOrangeMarqueeMat);
      winR.position.set(0.88, 0.62, 0.93);

      g.add(body, roofPivot, marqueeBox, marqueeFace, rollerDoor, rollerHazard, winL, winR);
      worldGroup.add(g);
    }

    // 4. Miniature Aurora Outdoor Solar Depot (x = +3.15): arctic-blue showroom, slanted cyan solar roof array & glowing cyan marquee!
    {
      const g = new THREE.Group();
      g.position.set(3.15, landmarkBaseY, northRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.72, 1.44, 1.84, 1, 0.05), 0xe6eff5), this.matteVertexMat);
      body.position.y = 0.72;
      const parapet = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.82, 0.18, 1.94, 1, 0.03), 0x5c7c94), this.metalVertexMat);
      parapet.position.y = 1.5;

      // Slanted dual photovoltaic solar panel array with metallic silver grid + cyan energy trim!
      const solarPivot = new THREE.Group();
      solarPivot.position.set(0, 1.72, -0.06);
      solarPivot.rotation.x = 0.22;

      const rackBase = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.44, 0.05, 1.3), 0x2d4354), this.metalVertexMat);
      solarPivot.add(rackBase);

      const cellMatGeo = paintGeometry(new THREE.BoxGeometry(1.06, 0.045, 1.16), 0x164278);
      for (const sx of [-0.6, 0.6]) {
        const panel = new THREE.Mesh(cellMatGeo, this.metalVertexMat);
        panel.position.set(sx, 0.038, 0);
        solarPivot.add(panel);
      }
      // Silver aluminum panel frame & divider ribs
      const frameBarH = paintGeometry(new THREE.BoxGeometry(2.38, 0.025, 0.045), 0xb8d2e6);
      for (const fz of [-0.58, 0, 0.58]) {
        const bar = new THREE.Mesh(frameBarH, this.metalVertexMat);
        bar.position.set(0, 0.064, fz);
        solarPivot.add(bar);
      }
      const frameBarV = paintGeometry(new THREE.BoxGeometry(0.045, 0.025, 1.2), 0xb8d2e6);
      for (const fx of [-1.14, 0, 1.14]) {
        const bar = new THREE.Mesh(frameBarV, this.metalVertexMat);
        bar.position.set(fx, 0.064, 0);
        solarPivot.add(bar);
      }
      // Glowing cyan solar energy rim strip along south edge of solar array
      const solarLed = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.05, 0.065), valleyCyanMat);
      solarLed.position.set(0, 0.045, 0.65);
      solarPivot.add(solarLed);

      // Blizzard snow cap tilted cleanly over the solar roof array
      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.075, 1.32), this.snowMat);
      snowCap.position.y = 0.095;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);
      solarPivot.add(snowCap);

      // Rear steel support legs under raised back edge of solar array
      const legGeo = paintGeometry(new THREE.BoxGeometry(0.08, 0.28, 0.08), 0x263948);
      for (const lx of [-0.88, 0.88]) {
        const leg = new THREE.Mesh(legGeo, this.metalVertexMat);
        leg.position.set(lx, 1.66, -0.58);
        g.add(leg);
      }

      // Sleek awning canopy + glowing cyan marquee & wide expedition showroom windows
      const canopy = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.46, 0.08, 0.4), 0x264152), this.metalVertexMat);
      canopy.position.set(0, 1.04, 1.04);
      const canopyLed = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.042, 0.05), valleyCyanMat);
      canopyLed.position.set(0, 1.01, 1.22);

      const marqueeBox = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.2, 0.3, 0.12), 0x264152), this.metalVertexMat);
      marqueeBox.position.set(0, 1.56, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.2, 0.06), valleyCyanMat);
      marqueeFace.position.set(0, 1.56, 1.01);

      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyCyanMat);
      winL.position.set(-0.78, 0.56, 0.92);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyCyanMat);
      winR.position.set(0.78, 0.56, 0.92);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.76, 0.06), valleyWarmAmberMat);
      door.position.set(0, 0.42, 0.92);
      // West side showroom glass facing East Side Street!
      const westWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.72), valleyCyanMat);
      westWin.position.set(-1.36, 0.56, 0.24);

      g.add(body, parapet, solarPivot, canopy, canopyLed, marqueeBox, marqueeFace, winL, winR, door, westWin);
      worldGroup.add(g);
    }

    // ==================== SOUTH ROW (facing -Z toward Main Street, with hillside-visible roofs, signs & back windows!) ====================

    // 5. Miniature Late-Night Snack Diner (x = -9.3, z = 12.66): crimson eaved roof, glowing red hanging lanterns & warm diner glow!
    {
      const g = new THREE.Group();
      g.position.set(-9.3, landmarkBaseY, southRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.66, 1.22, 1.56, 1, 0.05), 0xf8efe2), this.matteVertexMat);
      body.position.y = 0.61;
      const eaveTrim = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.84, 0.16, 1.78, 1, 0.03), 0xc45e58), this.matteVertexMat);
      eaveTrim.position.y = 1.25;
      const roofCrown = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.56, 0.26, 1.42, 1, 0.06), 0xd9736b), this.matteVertexMat);
      roofCrown.position.y = 1.44;
      const roofRidge = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.44, 0.08, 0.14), 0xa84844), this.matteVertexMat);
      roofRidge.position.y = 1.6;

      // Double-sided glowing crimson rooftop marquee sign (crisp from hilltop & main street!)
      const signFrame = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(1.96, 0.28, 0.12), 0x3b1e25), this.matteVertexMat);
      signFrame.position.set(0, 1.74, -0.18);
      const signFront = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.2, 0.05), valleyCrimsonMat);
      signFront.position.set(0, 1.74, -0.23);
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.2, 0.05), valleyCrimsonMat);
      signBack.position.set(0, 1.74, -0.13);

      // Glowing crimson hanging lantern eaves on BOTH North (street) & South (hilltop-facing!) eaves!
      const miniLanternGeo = new THREE.SphereGeometry(0.08, 6, 5);
      for (let i = 0; i < 5; i++) {
        const lx = -0.96 + i * 0.48;
        const nLantern = new THREE.Mesh(miniLanternGeo, valleyCrimsonMat);
        nLantern.position.set(lx, 1.1, -0.84);
        g.add(nLantern);
      }
      for (let i = 0; i < 4; i++) {
        const lx = -0.78 + i * 0.52;
        const sLantern = new THREE.Mesh(miniLanternGeo, valleyCrimsonMat);
        sLantern.position.set(lx, 1.1, 0.84);
        g.add(sLantern);
      }

      // Warm amber diner storefront (North -Z) + cozy visible kitchen/corner windows (South +Z & West -X)
      const nWinL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.48, 0.06), valleyWarmAmberMat);
      nWinL.position.set(-0.74, 0.54, -0.78);
      const nWinR = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.48, 0.06), valleyWarmAmberMat);
      nWinR.position.set(0.74, 0.54, -0.78);
      const nDoor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.72, 0.06), valleyWarmAmberMat);
      nDoor.position.set(0, 0.4, -0.78);

      const sWinL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), valleyWarmAmberMat);
      sWinL.position.set(-0.62, 0.58, 0.78);
      const sWinR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.06), valleyWarmAmberMat);
      sWinR.position.set(0.62, 0.58, 0.78);
      const wWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.58), valleyWarmAmberMat);
      wWin.position.set(-1.33, 0.58, 0);

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.085, 1.46), this.snowMat);
      snowCap.position.y = 1.59;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, eaveTrim, roofCrown, roofRidge, signFrame, signFront, signBack, nWinL, nWinR, nDoor, sWinL, sWinR, wWin, snowCap);
      worldGroup.add(g);
    }

    // 6. Miniature Orange Cat Pet Café (x = -5.8, z = 12.66): warm amber glow, striped café awning & iconic glowing rooftop cat ears!
    {
      const g = new THREE.Group();
      g.position.set(-5.8, landmarkBaseY, southRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.4, 1.22, 1.56, 1, 0.05), 0xfbf3e4), this.matteVertexMat);
      body.position.y = 0.61;
      const roofParapet = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.52, 0.18, 1.66, 1, 0.04), 0xa37c58), this.matteVertexMat);
      roofParapet.position.y = 1.28;

      // Iconic Rooftop Orange-Cat Ear Neon Sign (visible from both Hilltop & Boulevard!)
      const catSignGroup = new THREE.Group();
      catSignGroup.position.set(0, 1.54, 0.04);
      const headBoard = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.24, 0.34, 0.16, 1, 0.04), 0x4d3826), this.matteVertexMat);
      const headGlowFront = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 0.05), valleyOrangeMarqueeMat);
      headGlowFront.position.z = -0.075;
      const headGlowBack = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 0.05), valleyOrangeMarqueeMat);
      headGlowBack.position.z = 0.075;
      catSignGroup.add(headBoard, headGlowFront, headGlowBack);

      const outerEarGeo = paintGeometry(new THREE.ConeGeometry(0.18, 0.34, 4), 0x5c4632);
      const innerEarGeo = new THREE.ConeGeometry(0.11, 0.22, 4);
      for (const side of [-1, 1]) {
        const earWrap = new THREE.Group();
        earWrap.position.set(side * 0.38, 0.3, 0);
        earWrap.rotation.z = -side * 0.14;
        const outerEar = new THREE.Mesh(outerEarGeo, this.matteVertexMat);
        outerEar.rotation.y = Math.PI * 0.25;
        outerEar.scale.set(1.0, 1.0, 0.36);
        const innerEarS = new THREE.Mesh(innerEarGeo, valleyWarmAmberMat);
        innerEarS.rotation.y = Math.PI * 0.25;
        innerEarS.scale.set(1.0, 1.0, 0.24);
        innerEarS.position.set(0, -0.02, 0.042);
        const innerEarN = new THREE.Mesh(innerEarGeo, valleyWarmAmberMat);
        innerEarN.rotation.y = Math.PI * 0.25;
        innerEarN.scale.set(1.0, 1.0, 0.24);
        innerEarN.position.set(0, -0.02, -0.042);
        earWrap.add(outerEar, innerEarS, innerEarN);
        catSignGroup.add(earWrap);
      }

      // Cozy café awning on North (-Z) street face + glowing warm-amber windows wrapping North, South & Cross-Street East sides!
      const nAwning = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.08, 0.4), miniAwningMat);
      nAwning.position.set(0, 0.94, -0.94);
      nAwning.rotation.x = -0.24;

      const nWinL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.06), valleyWarmAmberMat);
      nWinL.position.set(-0.68, 0.54, -0.78);
      const nWinR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.06), valleyWarmAmberMat);
      nWinR.position.set(0.68, 0.54, -0.78);
      const nDoor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.06), valleyWarmAmberMat);
      nDoor.position.set(0, 0.4, -0.78);

      const sWinL = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.06), valleyWarmAmberMat);
      sWinL.position.set(-0.56, 0.58, 0.78);
      const sWinR = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.06), valleyWarmAmberMat);
      sWinR.position.set(0.56, 0.58, 0.78);
      const eWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.64), valleyWarmAmberMat);
      eWin.position.set(1.2, 0.58, 0);

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.085, 1.52), this.snowMat);
      snowCap.position.y = 1.4;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, roofParapet, catSignGroup, nAwning, nWinL, nWinR, nDoor, sWinL, sWinR, eWin, snowCap);
      worldGroup.add(g);
    }

    // 7. Miniature Home & Bath Living Boutique (x = -1.05, z = 12.66): lilac-ivory walls, glowing lavender skylight & boutique windows!
    {
      const g = new THREE.Group();
      g.position.set(-1.05, landmarkBaseY, southRowZ);

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.6, 1.24, 1.56, 1, 0.05), 0xf6f0fb), this.matteVertexMat);
      body.position.y = 0.62;
      const parapet = new THREE.Mesh(paintGeometry(optimizeRoundedBox(2.72, 0.18, 1.66, 1, 0.03), 0x8a79a8), this.matteVertexMat);
      parapet.position.y = 1.3;

      // Glowing lavender rooftop skylight pavilion (super crisp from hilltop isometric angle!)
      const skyFrame = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.48, 0.16, 0.72, 1, 0.03), 0x372c4d), this.matteVertexMat);
      skyFrame.position.set(0, 1.45, 0.14);
      const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.58), valleyLavenderMat);
      skyGlass.position.set(0, 1.54, 0.14);

      // Double-sided glowing lavender boutique marquee along North parapet
      const signFrame = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(2.06, 0.26, 0.12), 0x372c4d), this.matteVertexMat);
      signFrame.position.set(0, 1.52, -0.66);
      const signFront = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.05), valleyLavenderMat);
      signFront.position.set(0, 1.52, -0.71);
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.05), valleyLavenderMat);
      signBack.position.set(0, 1.52, -0.61);

      // North Main-Street storefront + West Cross-Street showroom bay + South boutique windows!
      const nWinL = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.5, 0.06), valleyLavenderMat);
      nWinL.position.set(-0.74, 0.55, -0.78);
      const nWinR = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.5, 0.06), valleyLavenderMat);
      nWinR.position.set(0.74, 0.55, -0.78);
      const nDoor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.74, 0.06), valleyWarmAmberMat);
      nDoor.position.set(0, 0.41, -0.78);

      const wShowroom = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.54, 0.84), valleyLavenderMat);
      wShowroom.position.set(-1.3, 0.56, 0);
      const sWinL = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.44, 0.06), valleyLavenderMat);
      sWinL.position.set(-0.62, 0.58, 0.78);
      const sWinR = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.44, 0.06), valleyWarmAmberMat);
      sWinR.position.set(0.62, 0.58, 0.78);

      // Snow caps flanking the glowing skylight
      const snowL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 1.48), this.snowMat);
      snowL.position.set(-1.02, 1.41, 0);
      snowL.userData.noMerge = true;
      const snowR = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 1.48), this.snowMat);
      snowR.position.set(1.02, 1.41, 0);
      snowR.userData.noMerge = true;
      pendingSnowMeshes.push(snowL, snowR);

      g.add(body, parapet, skyFrame, skyGlass, signFrame, signFront, signBack, nWinL, nWinR, nDoor, wShowroom, sWinL, sWinR, snowL, snowR);
      worldGroup.add(g);
    }

    // 8. Glowing Miniature South-East Open-Air Night-Market Plaza (x ∈ [+1.95, +7.65], z ∈ [+12.64, +14.76])!
    {
      const plazaX = 4.8;
      const plazaZ = vz(12.9);
      const pg = new THREE.Group();
      pg.position.set(plazaX, valleyY, plazaZ);

      // Warm sandstone & cobble plaza deck
      const deck = new THREE.Mesh(paintGeometry(optimizeRoundedBox(5.7, 0.12, 2.12, 1, 0.03), 0xa89b91), this.matteVertexMat);
      deck.position.y = 0.06;
      const court = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(5.36, 0.022, 1.78), 0xc7bab0), this.matteVertexMat);
      court.position.y = 0.124;
      pg.add(deck, court);

      // Corner decorative planters with tiny stylized sunny meadow bushes
      const planterGeo = paintGeometry(new THREE.BoxGeometry(0.28, 0.14, 0.28), 0x86909c);
      const bushGeo = paintGeometry(new THREE.DodecahedronGeometry(0.14, 0), 0x58a662);
      for (const [bx, bz] of [
        [-2.58, -0.82],
        [2.58, -0.82],
        [-2.58, 0.82],
        [2.58, 0.82],
      ]) {
        const planter = new THREE.Mesh(planterGeo, this.matteVertexMat);
        planter.position.set(bx, 0.18, bz);
        const bush = new THREE.Mesh(bushGeo, this.matteVertexMat);
        bush.position.set(bx, 0.3, bz);
        pg.add(planter, bush);
      }

      // Reusable tiny market stall builder (zero PointLights, snow-capped awnings!)
      const stallPoleGeo = paintGeometry(new THREE.CylinderGeometry(0.022, 0.026, 0.94, 5), 0x3c2922);
      const buildMarketStall = (
        lx: number,
        lz: number,
        baseHex: number,
        awningHex: number,
        signMat: THREE.Material
      ) => {
        const sg = new THREE.Group();
        sg.position.set(lx, 0.13, lz);

        const counter = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.16, 0.42, 0.68, 1, 0.03), baseHex), this.matteVertexMat);
        counter.position.y = 0.21;
        const glowGoods = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.22, 0.46), valleyWarmAmberMat);
        glowGoods.position.set(0, 0.44, 0.04);

        for (const [px, pz] of [
          [-0.52, -0.28],
          [0.52, -0.28],
          [-0.52, 0.28],
          [0.52, 0.28],
        ]) {
          const pole = new THREE.Mesh(stallPoleGeo, this.matteVertexMat);
          pole.position.set(px, 0.47, pz);
          sg.add(pole);
        }

        const roofPivot = new THREE.Group();
        roofPivot.position.set(0, 0.96, 0);
        roofPivot.rotation.x = 0.14;
        const awning = new THREE.Mesh(paintGeometry(optimizeRoundedBox(1.32, 0.08, 0.88, 1, 0.02), awningHex), this.matteVertexMat);
        const awningSnow = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.06, 0.82), this.snowMat);
        awningSnow.position.y = 0.065;
        awningSnow.userData.noMerge = true;
        pendingSnowMeshes.push(awningSnow);
        roofPivot.add(awning, awningSnow);

        // Glowing stall marquee header visible from both sides
        const header = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.13, 0.06), signMat);
        header.position.set(0, 0.84, 0.38);
        const headerN = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.13, 0.06), signMat);
        headerN.position.set(0, 0.84, -0.38);

        sg.add(counter, glowGoods, roofPivot, header, headerN);
        pg.add(sg);
      };

      // West Stall: Hotpot & Snack Cart (crimson-coral awning & crimson neon fascia)
      buildMarketStall(-1.72, -0.18, 0x5c382c, 0xd6483a, valleyCrimsonMat);
      // East Stall: Emergency Supply & Goods Stall (sky-cyan awning & cyan neon fascia)
      buildMarketStall(1.72, -0.18, 0x2f4659, 0x3ba4c7, valleyCyanMat);

      // Center Cozy Night-Market Bistro Tables + Tiny Glowing Food Cart
      const tableTopGeo = paintGeometry(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 7), 0x8f6645);
      const tableLegGeo = paintGeometry(new THREE.CylinderGeometry(0.035, 0.05, 0.24, 5), 0x3b2c25);
      const tableLampGeo = new THREE.SphereGeometry(0.056, 6, 5);
      for (const [tx, tz] of [
        [-0.38, 0.28],
        [0.44, -0.24],
        [0.36, 0.42],
      ]) {
        const leg = new THREE.Mesh(tableLegGeo, this.matteVertexMat);
        leg.position.set(tx, 0.24, tz);
        const top = new THREE.Mesh(tableTopGeo, this.matteVertexMat);
        top.position.set(tx, 0.37, tz);
        const lamp = new THREE.Mesh(tableLampGeo, valleyWarmAmberMat);
        lamp.position.set(tx, 0.44, tz);
        pg.add(leg, top, lamp);
      }

      // Tiny glowing orange street-snack kiosk cart on center-north edge
      const cartBody = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.62, 0.34, 0.38, 1, 0.03), 0x6e3a2e), this.matteVertexMat);
      cartBody.position.set(-0.34, 0.3, -0.44);
      const cartGlow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.4), valleyOrangeMarqueeMat);
      cartGlow.position.set(-0.34, 0.46, -0.44);
      pg.add(cartBody, cartGlow);

      // 4 Tall Wooden Lantern Posts at the 4 corners of the Night-Market Plaza
      const plazaPostGeo = paintGeometry(new THREE.CylinderGeometry(0.032, 0.044, 1.44, 6), 0x362822);
      const cNW = new THREE.Vector3(plazaX - 2.62, valleyY + 1.48, plazaZ - 0.86);
      const cNE = new THREE.Vector3(plazaX + 2.62, valleyY + 1.48, plazaZ - 0.86);
      const cSW = new THREE.Vector3(plazaX - 2.62, valleyY + 1.48, plazaZ + 0.86);
      const cSE = new THREE.Vector3(plazaX + 2.62, valleyY + 1.48, plazaZ + 0.86);

      for (const [px, pz] of [
        [-2.62, -0.86],
        [2.62, -0.86],
        [-2.62, 0.86],
        [2.62, 0.86],
      ]) {
        const post = new THREE.Mesh(plazaPostGeo, this.matteVertexMat);
        post.position.set(px, 0.78, pz);
        pg.add(post);
      }

      worldGroup.add(pg);

      // Festive Warm Lantern Bead Strings criss-crossing overhead & framing the Night-Market Plaza!
      addLanternString(cNW, cNE, 6, 0.16, 0);
      addLanternString(cSW, cSE, 6, 0.16, 2);
      addLanternString(cNW, cSE, 6, 0.22, 1);
      addLanternString(cNE, cSW, 6, 0.22, 0);
    }

    // 9. Cozy Valley Town Edge Houses (East Corner Café & West Switchback Gatehouse Cottage)
    const buildCozyHouse = (opts: {
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      wallHex: number;
      roofHex: number;
      rotY?: number;
      hasCafeCanopy?: boolean;
    }) => {
      const g = new THREE.Group();
      g.position.set(opts.x, landmarkBaseY, opts.z);
      g.rotation.y = opts.rotY ?? 0;

      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(opts.w, opts.h, opts.d, 1, 0.05), opts.wallHex), this.matteVertexMat);
      body.position.y = opts.h * 0.5;
      g.add(body);

      const roofRadius = Math.max(opts.w, opts.d) * 0.76;
      const roofH = 0.66;
      const roof = new THREE.Mesh(paintGeometry(new THREE.ConeGeometry(roofRadius, roofH, 4), opts.roofHex), this.matteVertexMat);
      roof.position.y = opts.h + roofH * 0.45;
      roof.rotation.y = Math.PI * 0.25;
      roof.scale.set(opts.w / Math.max(opts.w, opts.d), 1, opts.d / Math.max(opts.w, opts.d));
      g.add(roof);

      const chim = new THREE.Mesh(paintGeometry(new THREE.BoxGeometry(0.2, 0.36, 0.2), opts.roofHex), this.matteVertexMat);
      chim.position.set(opts.w * 0.24, opts.h + 0.42, -opts.d * 0.16);
      g.add(chim);

      const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(roofRadius * 1.02, roofH * 0.78, 4), this.snowMat);
      roofSnow.position.y = opts.h + roofH * 0.56;
      roofSnow.rotation.y = Math.PI * 0.25;
      roofSnow.scale.set(opts.w / Math.max(opts.w, opts.d), 1, opts.d / Math.max(opts.w, opts.d));
      roofSnow.userData.noMerge = true;
      pendingSnowMeshes.push(roofSnow);
      g.add(roofSnow);

      const frontZ = opts.d * 0.5 + 0.02;
      const winCols = opts.w > 1.8 ? [-0.52, 0, 0.52] : [-0.38, 0.38];
      const winRows = opts.h > 1.4 ? [0.55, 1.18] : [0.58];
      const winGeo = new THREE.BoxGeometry(0.32, 0.34, 0.05);
      for (const wy of winRows) {
        for (const wx of winCols) {
          const win = new THREE.Mesh(winGeo, valleyWarmAmberMat);
          win.position.set(wx, wy, frontZ);
          g.add(win);
        }
      }
      const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.42), valleyWarmAmberMat);
      sideWin.position.set(-opts.w * 0.5 - 0.02, 0.75, 0);
      g.add(sideWin);

      if (opts.hasCafeCanopy) {
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(opts.w * 0.86, 0.08, 0.42), miniAwningMat);
        canopy.position.set(0, 0.92, frontZ + 0.16);
        canopy.rotation.x = 0.26;
        g.add(canopy);
      }

      worldGroup.add(g);
    };

    buildCozyHouse({ x: 6.5, z: vz(8.7), w: 2.24, h: 1.42, d: 1.72, wallHex: 0xa8d4c8, roofHex: 0xd9735b, hasCafeCanopy: true });
    buildCozyHouse({ x: -12.45, z: vz(12.6), w: 1.66, h: 1.16, d: 1.28, wallHex: 0xf4e8d2, roofHex: 0x738ca6, rotY: Math.PI });

    // --- D. 11 Tiny Valley Streetlamps flanking Main Boulevard, Switchback Mouth & Central Crossroads ---
    const vNeckGeo = paintGeometry(new THREE.BoxGeometry(0.055, 0.05, 0.24), 0x293340);
    const vLampSpecs: [number, number, number][] = [
      // North sidewalk
      [-14.4, vz(9.75), 1],
      [-10.95, vz(9.75), 1],
      [-7.86, vz(9.75), 1],
      [-4.62, vz(9.75), 1],
      [-2.38, vz(9.75), 1],
      [1.72, vz(9.75), 1],
      [5.02, vz(9.75), 1],
      // South sidewalk
      [-7.86, vz(11.45), -1],
      [-4.62, vz(11.45), -1],
      [-2.38, vz(11.45), -1],
      [7.88, vz(11.45), -1],
    ];
    for (const [lx, lz, dirZ] of vLampSpecs) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, valleyY + 0.08, lz);
      const post = new THREE.Mesh(lampPoleGeo, this.matteVertexMat);
      post.position.y = 0.52;
      const neck = new THREE.Mesh(vNeckGeo, this.matteVertexMat);
      neck.position.set(0, 1.03, dirZ * 0.1);
      const bulb = new THREE.Mesh(lampGlobeGeo, valleyWarmAmberMat);
      bulb.position.set(0, 0.97, dirZ * 0.18);
      lamp.add(post, neck, bulb);
      worldGroup.add(lamp);
    }

    // Three tiny stylized miniature parked cars along the Valley Town boulevard for tilt-shift charm!
    const buildMiniCar = (cx: number, cz: number, bodyHex: number, dirX: number) => {
      const car = new THREE.Group();
      car.position.set(cx, valleyY + 0.08, cz);
      const body = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.86, 0.24, 0.44, 1, 0.05), bodyHex), this.matteVertexMat);
      body.position.y = 0.16;
      const cabin = new THREE.Mesh(paintGeometry(optimizeRoundedBox(0.48, 0.2, 0.38, 1, 0.05), 0x263547), this.matteVertexMat);
      cabin.position.set(-dirX * 0.05, 0.34, 0);
      const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.09), valleyWarmAmberMat);
      hlL.position.set(dirX * 0.43, 0.17, -0.12);
      const hlR = hlL.clone();
      hlR.position.z = 0.12;
      const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.08), valleyCrimsonMat);
      tlL.position.set(-dirX * 0.43, 0.17, -0.12);
      const tlR = tlL.clone();
      tlR.position.z = 0.12;
      car.add(body, cabin, hlL, hlR, tlL, tlR);
      worldGroup.add(car);
    };
    buildMiniCar(-7.2, vz(10.9), 0xd45b4e, 1);
    buildMiniCar(-0.9, vz(10.9), 0xe8c77b, 1);
    buildMiniCar(3.6, vz(10.28), 0x4b89b8, -1);

    // Distant Valley Town & switchback road sit far below summit (y = -4.2); keep receiveShadow without casting 200+ tiny shadows
    setShadowFlags(worldGroup, false, true);

    // --- E. Valley Basin Translucent Mist Sheets (y = -3.65, synced to weather modes!) ---
    this.valleyMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(29.0, 9.6), this.valleyMistMat);
    this.valleyMistMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistMesh.position.set(-4.2, -3.65, vz(10.85));
    this.valleyMistMesh.visible = false;
    this.valleyMistMesh.castShadow = false;
    this.valleyMistMesh.receiveShadow = false;
    this.valleyMistMesh.userData.noMerge = true;

    this.valleyMistUpperMesh = new THREE.Mesh(new THREE.PlaneGeometry(25.0, 8.0), this.valleyMistUpperMat);
    this.valleyMistUpperMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistUpperMesh.position.set(this.valleyMistUpperBaseX, -3.28, this.valleyMistUpperBaseZ);
    this.valleyMistUpperMesh.visible = false;
    this.valleyMistUpperMesh.castShadow = false;
    this.valleyMistUpperMesh.receiveShadow = false;
    this.valleyMistUpperMesh.userData.noMerge = true;

    worldGroup.add(this.valleyMistMesh, this.valleyMistUpperMesh);
    parent.add(worldGroup);
  }

  // ============================================================================
  // 5. LIVE DISASTER & POWER SYNC
  // ============================================================================
  public setWeatherAndPower(mode: WeatherVisualMode, hasPower: boolean): void {
    this.weatherMode = mode;
    this.hasPower = hasPower;

    // 1. Snow-covered pines, frost-dusted cliff shelves & snowy miniature town roofs (1 single merged draw call!)
    const isBlizzard = mode === 'blizzard';
    this.snowGroup.visible = isBlizzard;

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

    // Keep only a faint 0.18 emergency dim glow on the pharmacy green cross during blackout!
    if (isBlackout) {
      this.pharmacyCrossMat.color.setHex(0x4a7866);
      this.pharmacyCrossMat.emissive.setHex(0x52b88a);
      this.pharmacyCrossMat.emissiveIntensity = 0.18;
    } else {
      this.pharmacyCrossMat.color.setHex(0xeafaf2);
      this.pharmacyCrossMat.emissive.setHex(0x68cca4);
      this.pharmacyCrossMat.emissiveIntensity = mode === 'blood_moon' ? 0.45 : 0.55;
    }

    // 3. Switchback road lamps & fortified gate beacons (dusty coral in blood_moon, dark road in blackout!)
    if (mode === 'blood_moon') {
      this.roadLampMat.color.setHex(0xffd6d9);
      this.roadLampMat.emissive.setHex(0xe86c74);
      this.roadLampMat.emissiveIntensity = 0.65;

      this.gateBeaconMat.color.setHex(0xffd6d9);
      this.gateBeaconMat.emissive.setHex(0xe8646d);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 0.85 : 0.15;
    } else if (isBlackout) {
      this.roadLampMat.color.setHex(0x3a4452);
      this.roadLampMat.emissive.setHex(0x000000);
      this.roadLampMat.emissiveIntensity = 0;

      this.gateBeaconMat.color.setHex(0xfff5d6);
      this.gateBeaconMat.emissive.setHex(0xffb84d);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 0.85 : 0.12;
    } else {
      this.roadLampMat.color.setHex(0xfff4d4);
      this.roadLampMat.emissive.setHex(0xffcb78);
      this.roadLampMat.emissiveIntensity = mode === 'acid_rain' ? 0.4 : mode === 'drought' ? 0.35 : 0.45;

      this.gateBeaconMat.color.setHex(0xfff5d6);
      this.gateBeaconMat.emissive.setHex(0xffb84d);
      this.gateBeaconMat.emissiveIntensity = hasPower ? 0.55 : 0.15;
    }

    // 4. Hilltop 360° Pastel-Mint Ceramic Security Perimeter & Watchtower Searchlight (clean matte trim, NO neon cyan!)
    if (hasPower) {
      this.baseFenceIntensity = isBlackout ? 0.55 : 0.16;
      this.fenceCyanMat.color.setHex(0xb6d6cc);
      this.fenceCyanMat.emissive.setHex(0x67c9a6);
      this.fenceCyanMat.emissiveIntensity = this.baseFenceIntensity;

      this.fenceInsulatorMat.color.setHex(0xeef7f3);
      this.fenceInsulatorMat.emissive.setHex(0x7fd6b8);
      this.fenceInsulatorMat.emissiveIntensity = isBlackout ? 0.55 : 0.2;

      this.pulseBeadMat.emissiveIntensity = isBlackout ? 0.85 : 0.55;
      for (const bead of this.pulseBeads) {
        bead.visible = true;
      }

      const beamHex =
        mode === 'blood_moon'
          ? 0xffa69e
          : isBlizzard
            ? 0xe8f7ff
            : mode === 'drought'
              ? 0xffe2a8
              : 0xffe8b0;
      this.searchlightLensMat.color.setHex(0xfff7dc);
      this.searchlightLensMat.emissive.setHex(mode === 'blood_moon' ? 0xe87b72 : 0xffd27a);
      this.searchlightLensMat.emissiveIntensity = isBlackout ? 0.95 : 0.65;

      this.baseConeOpacity = isBlackout ? 0.16 : 0.06;
      this.searchlightConeMat.color.setHex(beamHex);
      this.searchlightConeMat.opacity = this.baseConeOpacity;
      this.searchlightConeMat.visible = true;
      this.searchlightInnerMat.color.setHex(beamHex);
      this.searchlightInnerMat.opacity = this.baseConeOpacity * 0.65;
      this.searchlightInnerMat.visible = true;
    } else {
      this.baseFenceIntensity = 0.04;
      this.fenceCyanMat.color.setHex(0x7b888c);
      this.fenceCyanMat.emissive.setHex(0x3a4d47);
      this.fenceCyanMat.emissiveIntensity = 0.04;

      this.fenceInsulatorMat.color.setHex(0x94a2a6);
      this.fenceInsulatorMat.emissive.setHex(0x3a4d47);
      this.fenceInsulatorMat.emissiveIntensity = 0.04;

      for (const bead of this.pulseBeads) {
        bead.visible = false;
      }

      this.searchlightLensMat.color.setHex(0x5b6470);
      this.searchlightLensMat.emissive.setHex(0x000000);
      this.searchlightLensMat.emissiveIntensity = 0;
      this.searchlightConeMat.visible = false;
      this.searchlightInnerMat.visible = false;
    }

    // 5. Valley Basin Translucent Mist Sheet
    let mistVisible = false;
    let mistHex = 0x9ec796;
    let mistOpacity = 0;

    switch (mode) {
      case 'acid_rain':
        mistVisible = true;
        mistHex = 0x9ec796;
        mistOpacity = 0.16;
        break;
      case 'blizzard':
        mistVisible = true;
        mistHex = 0xe4f5ff;
        mistOpacity = 0.18;
        break;
      case 'blood_moon':
        mistVisible = true;
        mistHex = 0xc96875;
        mistOpacity = 0.16;
        break;
      case 'drought':
        mistVisible = true;
        mistHex = 0xe8c796;
        mistOpacity = 0.13;
        break;
      case 'blackout':
        mistVisible = true;
        mistHex = 0x32435e;
        mistOpacity = 0.12;
        break;
      case 'rain_calm':
        mistVisible = true;
        mistHex = 0xa8c2d6;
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
      const vx = Math.cos(angle) * speed * 0.85 - 0.65;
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

    // 1. Animate 6 cyan-white electric pulse beads zipping smoothly around 360° perimeter wire!
    if (this.hasPower && this.pulseBeads.length > 0) {
      const speed = this.weatherMode === 'blackout' ? 19.5 : 15.5;
      const baseDist = this.elapsed * speed;
      for (let i = 0; i < this.pulseBeads.length; i++) {
        const offset = (i / this.pulseBeads.length) * this.fenceLoopTotalLen;
        this.sampleFenceLoop(baseDist + offset, this.pulseBeads[i].position);
        const s = 0.88 + 0.24 * Math.sin(this.elapsed * 14 + i * 1.7);
        this.pulseBeads[i].scale.setScalar(s);
      }

      // Gentle security wire hum pulse + brief warm surge flash when zombie gets zapped
      let surge = 0;
      if (this.zapFlashTimer > 0) {
        this.zapFlashTimer = Math.max(0, this.zapFlashTimer - step);
        surge = (this.zapFlashTimer / 0.22) * 0.75;
      }
      const hum = Math.sin(this.elapsed * 7.5) * 0.04;
      this.fenceCyanMat.emissiveIntensity = Math.max(0.05, this.baseFenceIntensity + hum + surge);
      this.fenceInsulatorMat.emissiveIntensity = Math.max(0.08, this.baseFenceIntensity + 0.04 + hum + surge * 0.6);
    }

    // 2. Gently pulse fortified gate warning beacons
    if (this.hasPower) {
      const beaconPulse = 0.85 + 0.2 * Math.sin(this.elapsed * (this.weatherMode === 'blood_moon' ? 6.5 : 3.2));
      const baseBeacon = this.weatherMode === 'blood_moon' || this.weatherMode === 'blackout' ? 0.85 : 0.55;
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
      this.valleyMistUpperMesh.position.x = this.valleyMistUpperBaseX + Math.sin(this.elapsed * 0.32) * 0.45;
      this.valleyMistUpperMesh.position.z = this.valleyMistUpperBaseZ + Math.cos(this.elapsed * 0.26) * 0.22;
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
    this.zapGroup.clear();
    this.activeSparks.length = 0;
    this.zapShardGeo.dispose();
    this.zapCoreGeo.dispose();
    this.zapSparkMat.dispose();
    disposeSceneChildren(this.group);
    this.gateInteractiveMeshes.length = 0;
    this.valleyLightMats.length = 0;
    this.miniAcFans.length = 0;
    this.pulseBeads.length = 0;
    this.fenceLoopPoints.length = 0;
    this.fenceLoopCumLen.length = 0;
  }
}
