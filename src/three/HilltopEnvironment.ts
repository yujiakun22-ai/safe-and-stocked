import * as THREE from 'three';
import type { WeatherVisualMode } from '../data/disasters';
import { CABLEWAY_HILLTOP_POS } from '../data/locations';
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

interface RoadClearanceSample {
  x: number;
  y: number;
  z: number;
  halfW: number;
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
      // Warm sunlit Nintendo polymer-clay sandstone strata
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#c8a67e');
      grad.addColorStop(0.5, '#b69068');
      grad.addColorStop(1, '#9c7852');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Horizontal stratified clay-sandstone ledges & soft warm mineral bands
      for (let y = 12; y < h; y += 22) {
        ctx.fillStyle = y % 44 === 12 ? 'rgba(255, 244, 224, 0.22)' : 'rgba(92, 66, 44, 0.18)';
        ctx.fillRect(0, y, w, 4 + ((y * 7) % 5));
      }

      // Stylized warm matte sandstone facets & soft clay speckles
      for (let i = 0; i < 320; i++) {
        const x = (i * 89 + 17) % w;
        const y = (i * 53 + 29) % h;
        const rw = 4 + (i % 14);
        const rh = 2 + (i % 6);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 246, 228, 0.14)' : 'rgba(84, 58, 38, 0.12)';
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
      ctx.fillStyle = '#6fb857';
      ctx.fillRect(0, 0, w, h);

      // Soft sunlit Nintendo meadow clover patches
      for (let i = 0; i < 160; i++) {
        const x = (i * 73 + 11) % w;
        const y = (i * 107 + 23) % h;
        const r = 6 + (i % 16);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(142, 210, 112, 0.38)' : 'rgba(86, 156, 70, 0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp bright meadow grass blades & tiny cream clover dots
      for (let i = 0; i < 220; i++) {
        const x = (i * 41 + 9) % w;
        const y = (i * 67 + 19) % h;
        ctx.fillStyle = i % 9 === 0 ? 'rgba(252, 246, 218, 0.36)' : 'rgba(154, 220, 122, 0.32)';
        ctx.fillRect(x, y, 3, 5);
      }
    },
    3,
    2
  );
}

function getCanyonWaterTexture(): THREE.CanvasTexture {
  const tex = makeEnvTex(
    'hilltop_canyon_water',
    256,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#44b4ba');
      grad.addColorStop(0.25, '#62ccd0');
      grad.addColorStop(0.5, '#76d9dc');
      grad.addColorStop(0.75, '#5cc6cc');
      grad.addColorStop(1, '#44b4ba');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Vertical flowing turquoise-aqua streaks (tile seamlessly along V!)
      for (let i = 0; i < 42; i++) {
        const x = (i * 37 + 13) % w;
        const y = (i * 59 + 7) % h;
        const rw = 4 + (i % 9);
        const rh = 24 + (i % 38);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(232, 252, 255, 0.34)' : 'rgba(158, 236, 240, 0.28)';
        ctx.fillRect(x, y, rw, rh);
        if (y + rh > h) {
          ctx.fillRect(x, y - h, rw, rh);
        }
      }

      // Soft foam ripples along bank edges
      for (let i = 0; i < 28; i++) {
        const edgeX = i % 2 === 0 ? 4 + (i % 16) : w - 12 - (i % 16);
        const y = (i * 29 + 11) % h;
        ctx.fillStyle = 'rgba(244, 253, 255, 0.42)';
        ctx.beginPath();
        ctx.ellipse(edgeX, y, 5 + (i % 4), 10 + (i % 6), 0, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    1,
    1
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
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

const AERIAL_MIST_COLOR = new THREE.Color(0xc4e2f5);
const _aerialScratch = new THREE.Color();

/**
 * Blends an sRGB hex color toward soft sky-mist blue (0xc4e2f5) so lower canyon
 * terraces, the distant Valley Town, and far pastel hills recede convincingly in atmosphere.
 */
function applyAerialTint(hex: number, amount: number): number {
  const clamped = THREE.MathUtils.clamp(amount, 0, 1);
  if (clamped <= 0.001) return hex;
  _aerialScratch.setHex(hex).lerp(AERIAL_MIST_COLOR, clamped);
  return _aerialScratch.getHex();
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
  public readonly watchtowerInteractiveMeshes: THREE.Object3D[] = [];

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
  private waterVertexMat!: THREE.MeshLambertMaterial;
  private waterTex!: THREE.CanvasTexture;
  private aqueductWaterTex!: THREE.CanvasTexture;
  private aqueductWaterMat!: THREE.MeshLambertMaterial;
  private aqueductSightMat!: THREE.MeshLambertMaterial;
  private aqueductBranchFlowMesh: THREE.Mesh | null = null;
  private springSluiceOpen = true;
  private springSluiceMaintained = false;
  private readonly aqueductWeatherColor = new THREE.Color(0xffffff);
  private readonly aqueductWeatherEmissive = new THREE.Color(0x287886);
  private aqueductWeatherEmissiveBase = 0.18;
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
  private waterfallMistMesh!: THREE.Mesh;
  private readonly valleyMistUpperBaseX = -35.2;
  private readonly valleyMistUpperBaseZ = -10.2;
  private readonly waterfallMistBaseX = -29.2;
  private readonly waterfallMistBaseZ = -2.8;

  // Animated nodes, supply cableway & electric pulse loop
  private watchtowerHead!: THREE.Group;
  private cableCarGroup: THREE.Group | null = null;
  private cableCarCargoGroup: THREE.Group | null = null;
  private cablewayHasCargo = false;
  private cableCarCurve: THREE.CatmullRomCurve3 | null = null;
  private readonly cableCarPosTmp = new THREE.Vector3();
  private readonly cableCarTanTmp = new THREE.Vector3();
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

    // Build switchback road curve & dense clearance samples FIRST so every cliff/moss block respects the road corridor!
    const roadCurve = this.createSwitchbackRoadCurve();
    const roadSamples = this.sampleRoadClearance(roadCurve);

    this.buildGraniteCliffAndAlpineSummit(terrainAndValleyGroup, pendingSnowMeshes, roadSamples);
    this.buildElectricPerimeterFence();
    const towerGroup = this.buildFortifiedGateAndWatchtower(pendingSnowMeshes);
    this.buildCanyonWaterfallAndRiver(terrainAndValleyGroup);
    this.buildNorthCliffSpringAqueduct(terrainAndValleyGroup, pendingSnowMeshes);
    this.buildSwitchbackRoadAndValleyTown(terrainAndValleyGroup, pendingSnowMeshes, roadCurve);
    this.buildSupplyCableway(terrainAndValleyGroup, pendingSnowMeshes);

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
    this.waterTex = getCanyonWaterTexture();
    this.waterVertexMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        map: this.waterTex,
        color: 0xffffff,
        emissive: 0x226872,
        emissiveIntensity: 0.16,
        vertexColors: true,
        side: THREE.DoubleSide,
      })
    );
    this.aqueductWaterTex = this.waterTex.clone();
    this.aqueductWaterTex.wrapS = THREE.RepeatWrapping;
    this.aqueductWaterTex.wrapT = THREE.RepeatWrapping;
    this.aqueductWaterTex.needsUpdate = true;
    this.aqueductWaterMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        map: this.aqueductWaterTex,
        color: 0xffffff,
        emissive: 0x287886,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.9,
        vertexColors: true,
        side: THREE.DoubleSide,
      })
    );
    this.aqueductSightMat = this.markDynamic(
      new THREE.MeshLambertMaterial({
        color: 0x9cf5ff,
        emissive: 0x3ecae0,
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.88,
      })
    );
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

  private createSwitchbackRoadCurve(): THREE.CatmullRomCurve3 {
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(-19.55, -0.05, 4.45), // West gate apron (cleanly clear of zombie patrol!)
      new THREE.Vector3(-20.95, -0.48, 6.75), // Sweep SW around cliff shoulder
      new THREE.Vector3(-20.25, -1.15, 8.55), // Hairpin 1 lead-in
      new THREE.Vector3(-18.2, -1.9, 9.4), // Hairpin 1 apex
      new THREE.Vector3(-21.2, -3.05, 9.55), // Hairpin 1 exit west
      new THREE.Vector3(-25.2, -4.0, 7.6), // West cliff traverse
      new THREE.Vector3(-28.4, -6.0, 3.6), // Descend sandstone ridge
      new THREE.Vector3(-27.2, -6.78, 0.65), // Curve cleanly onto east bridge approach
      new THREE.Vector3(-27.55, -7.05, -0.95), // Straight Stone Arch Bridge east abutment
      new THREE.Vector3(-28.8, -7.4, -1.2), // Stone Arch Bridge center! (straight E-W span!)
      new THREE.Vector3(-30.1, -7.78, -1.45), // Straight Stone Arch Bridge west abutment
      new THREE.Vector3(-32.1, -8.55, 0.05), // Sweep SW toward Hairpin 2
      new THREE.Vector3(-33.8, -9.4, 1.8), // Hairpin 2 apex
      new THREE.Vector3(-33.5, -10.35, -1.5), // North leg toward Hairpin 3
      new THREE.Vector3(-32.1, -11.2, -4.8), // Hairpin 3 apex (cleanly west of basin river!)
      new THREE.Vector3(-34.4, -12.05, -4.9), // West traverse to Hairpin 4
      new THREE.Vector3(-36.4, -12.7, -4.2), // Hairpin 4 apex
      new THREE.Vector3(-37.4, -13.15, -7.4), // Lower descent (2.0m+ cleanly west of Pylon 3!)
      new THREE.Vector3(-37.1, -13.36, -9.2), // Checkpoint Archway approach (clear of Pylon 3!)
      new THREE.Vector3(-35.8, -13.45, -10.4), // Stone Foothill Checkpoint Archway!
      new THREE.Vector3(-37.4, -13.47, -11.8), // Sweep into Valley Town Cross-Street
      new THREE.Vector3(-38.65, -13.47, -12.1), // Join Valley Town Main Boulevard!
    ]);
  }

  private sampleRoadClearance(roadCurve: THREE.CatmullRomCurve3): RoadClearanceSample[] {
    const samples: RoadClearanceSample[] = [];
    const count = 240;
    const pts = roadCurve.getSpacedPoints(count);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = pts[i];
      samples.push({
        x: p.x,
        y: p.y,
        z: p.z,
        halfW: THREE.MathUtils.lerp(1.56, 0.92, t) * 0.5,
      });
    }
    // Also protect the west gate departure apron footprint
    samples.push(
      { x: -19.55, y: -0.05, z: 4.45, halfW: 1.35 },
      { x: -20.1, y: -0.22, z: 5.5, halfW: 1.05 }
    );
    return samples;
  }

  // ============================================================================
  // 1. MULTI-TIERED SANDSTONE CANYON, CLEAN SOUTH CLIFF & DIMINISHING PINES
  // ============================================================================
  private buildGraniteCliffAndAlpineSummit(
    parent: THREE.Group,
    pendingSnowMeshes: THREE.Mesh[],
    roadSamples: RoadClearanceSample[]
  ): void {
    const cliffGroup = new THREE.Group();
    const rockColors = [0xf2dcc0, 0xe4c7a0, 0xd4b186];

    // Clamps any terrain rock/moss block overlapping the switchback corridor strictly below minRoadY - 0.28!
    const clampYBelowRoad = (
      x: number,
      z: number,
      w: number,
      d: number,
      rotY: number,
      requestedYTop: number,
      margin = 0.48
    ): { yTop: number; clipped: boolean } => {
      const cos = Math.cos(rotY);
      const sin = Math.sin(rotY);
      const halfW = w * 0.5;
      const halfD = d * 0.5;
      let minRoadY = Infinity;

      for (let i = 0; i < roadSamples.length; i++) {
        const s = roadSamples[i];
        const dx = s.x - x;
        const dz = s.z - z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        const pad = s.halfW + margin;
        if (Math.abs(lx) <= halfW + pad && Math.abs(lz) <= halfD + pad) {
          if (s.y < minRoadY) minRoadY = s.y;
        }
      }

      if (minRoadY < Infinity && requestedYTop > minRoadY - 0.28) {
        return { yTop: minRoadY - 0.28, clipped: true };
      }
      return { yTop: requestedYTop, clipped: false };
    };

    const isPointNearRoad = (px: number, pz: number, extraMargin: number): boolean => {
      for (let i = 0; i < roadSamples.length; i++) {
        const s = roadSamples[i];
        const r = s.halfW + extraMargin;
        const dx = px - s.x;
        const dz = pz - s.z;
        if (dx * dx + dz * dz < r * r) return true;
      }
      return false;
    };

    // Helper for beveled warm-sandstone strata blocks (low-poly segment=1 bevels, vertex-colored Lambert!)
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
      withSnowCap = false,
      aerialTint = 0,
      clampToRoad = false
    ) => {
      let effectiveTop = yTop;
      let allowSnow = withSnowCap;
      if (clampToRoad) {
        const clamped = clampYBelowRoad(x, z, w, d, rotY, yTop, 0.5);
        effectiveTop = clamped.yTop;
        if (clamped.clipped) allowSnow = false;
      }
      if (effectiveTop <= yBot + 0.18) return;

      const h = Math.max(0.2, effectiveTop - yBot);
      const tinted = applyAerialTint(colorHex, aerialTint);
      const mesh = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(w, h, d, 1, Math.min(0.22, h * 0.18)), tinted),
        this.graniteVertexMat
      );
      mesh.position.set(x, yBot + h * 0.5, z);
      mesh.rotation.set(rotX, rotY, rotZ);
      cliffGroup.add(mesh);

      if (allowSnow) {
        const snow = new THREE.Mesh(optimizeRoundedBox(w * 0.92, 0.1, d * 0.92, 1, 0.04), this.snowMat);
        snow.position.set(x, effectiveTop + 0.02, z);
        snow.rotation.set(rotX, rotY, rotZ);
        snow.userData.noMerge = true;
        cliffGroup.add(snow);
        pendingSnowMeshes.push(snow);
      }
    };

    // Helper for sunlit alpine meadow grass shelves with optional blizzard snow blanket
    const addMossStrip = (
      x: number,
      yTop: number,
      z: number,
      w: number,
      d: number,
      rotY = 0,
      aerialTint = 0,
      withSnow = true,
      thickness = 0.16,
      clampToRoad = false
    ) => {
      let effectiveTop = yTop;
      if (clampToRoad) {
        const clamped = clampYBelowRoad(x, z, w, d, rotY, yTop, 0.52);
        effectiveTop = clamped.yTop;
        if (effectiveTop <= -13.52) return;
      }

      const strip = new THREE.Mesh(
        paintGeometry(
          optimizeRoundedBox(w, thickness, d, 1, Math.min(0.06, thickness * 0.4)),
          applyAerialTint(0xffffff, aerialTint)
        ),
        this.mossVertexMat
      );
      strip.position.set(x, effectiveTop - thickness * 0.5, z);
      strip.rotation.y = rotY;
      cliffGroup.add(strip);

      if (withSnow) {
        const snowStrip = new THREE.Mesh(optimizeRoundedBox(w * 0.95, 0.075, d * 0.94, 1, 0.03), this.snowMat);
        snowStrip.position.set(x, effectiveTop + 0.025, z);
        snowStrip.rotation.y = rotY;
        snowStrip.userData.noMerge = true;
        cliffGroup.add(snowStrip);
        pendingSnowMeshes.push(snowStrip);
      }
    };

    // --- A. Solid Mountain Summit Bedrock Core (strictly clear of SW switchback departure & Hairpin 1!) ---
    // Main Estate Bedrock Core (x ∈ [-18.2, +19.2], z ∈ [-7.2, +7.0], strictly below Safe House -0.76 & Yard -0.72!)
    addRockBlock(0.5, -0.77, -14.2, -0.1, 37.4, 14.2, 0xd4b186);
    // Stepped lower bedrock cores staying strictly east of Hairpin 1 (x >= -17.0 on south side!)
    addRockBlock(1.4, -2.4, -14.2, 0.15, 37.6, 15.2, 0xe4c7a0);
    addRockBlock(2.2, -5.6, -14.2, 0.45, 38.4, 16.4, 0xc8a378, 0, 0, 0, false, 0.08);
    addRockBlock(3.2, -9.8, -14.2, 0.8, 39.2, 18.0, 0xb89268, 0, 0, 0, false, 0.16);
    // West Approach Road Bedrock Core (supports cobble approach road & watchtower, stopping cleanly north of z = +5.45!)
    addRockBlock(-19.65, -0.77, -14.2, -0.85, 3.1, 12.6, 0xd4b186);

    // Deep continuous base plinth neatly tucked beneath the full meadow floor (ZERO exposed brown slab behind SafeHouse!)
    const basinBase = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(96.0, 2.2, 62.0), applyAerialTint(0x9a8872, 0.28)),
      this.graniteVertexMat
    );
    basinBase.position.set(-25.0, -15.2, -14.0);
    cliffGroup.add(basinBase);

    // Continuous Lush Meadow Floor covering 100% of basinBase (yTop = -13.70, cleanly below river -13.63 & town plinth -13.50!)
    const basinMeadow = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(96.2, 0.42, 62.2), applyAerialTint(0xd4ebd0, 0.24)),
      this.mossVertexMat
    );
    basinMeadow.position.set(-25.0, -13.91, -14.0);
    cliffGroup.add(basinMeadow);

    // --- B. Upper Summit Rim Shelves (framing expanded perimeter edges with ZERO yard/road Z-fighting!) ---
    // North rim shelf along z ≈ -7.15 (z ∈ [-7.95, -6.35], x ∈ [-20.6, +19.6])
    addRockBlock(-0.5, -0.1, -3.4, -7.15, 40.2, 1.6, 0xf2dcc0, 0, 0, 0, true);
    // East rim shelf along x ≈ +18.88 (x ∈ [+17.97, +19.79], z ∈ [-7.1, +7.2])
    addRockBlock(18.88, -0.1, -3.8, 0.05, 1.82, 14.3, 0xf2dcc0, 0, 0, 0, true);
    // South rim ledge along z ≈ +7.06 (z ∈ [+6.53, +7.59], x ∈ [-18.5, +19.0], strictly below y = -0.14!)
    addRockBlock(0.25, -0.14, -3.2, 7.06, 37.5, 1.06, 0xf2dcc0, 0, 0, 0, true);
    // West cliff shoulder along x ≈ -21.72 (z ∈ [-7.2, +4.2], cleanly north of west switchback departure at z = +4.45!)
    addRockBlock(-21.72, -0.14, -4.4, -1.5, 1.5, 11.4, 0xe4c7a0, 0, 0, 0, true);
    // Dedicated sandstone footing plinth beneath relocated Guard Watchtower (-18.75, -2.2)
    addRockBlock(ESTATE_BOUNDS.watchtowerX, -0.055, -0.77, ESTATE_BOUNDS.watchtowerZ, 1.42, 1.42, 0xf2dcc0);

    // --- C. Clean Sculpted South Cliff Face (+Z, NO foreground town!), East/North Clifftops & Back Mountain Peak ---
    const buttresses: [number, number, number, number, number, number, number, number, boolean, number][] = [
      // Clean multi-tiered warm-sandstone South Cliff Face (x >= -15.2, cleanly east of Hairpin 1!)
      [-13.8, -0.56, -14.1, 7.45, 4.4, 1.45, 0.08, 0.03, true, 0.0],
      [-9.2, -0.44, -14.1, 7.55, 4.8, 1.55, -0.06, -0.03, true, 0.0],
      [-4.2, -0.52, -14.1, 7.62, 5.0, 1.6, 0.07, 0.03, true, 0.0],
      [1.0, -0.42, -14.1, 7.62, 5.0, 1.6, -0.07, -0.03, true, 0.0],
      [6.2, -0.48, -14.1, 7.56, 4.8, 1.55, 0.06, 0.03, true, 0.0],
      [11.4, -0.54, -14.1, 7.48, 4.6, 1.5, -0.08, -0.03, true, 0.0],
      [16.2, -0.62, -14.1, 7.36, 4.4, 1.52, -0.12, 0.04, true, 0.0],
      // Secondary stepped warm-sandstone ledges down the South drop (sculpted diagonal crags!)
      [-11.8, -3.2, -14.1, 8.45, 5.2, 1.85, -0.1, 0.04, true, 0.06],
      [-5.6, -3.5, -14.1, 8.65, 5.8, 1.95, 0.08, -0.03, false, 0.06],
      [0.8, -3.1, -14.1, 8.7, 5.8, 1.95, -0.09, 0.04, true, 0.06],
      [7.2, -3.4, -14.1, 8.6, 5.6, 1.9, 0.1, -0.04, false, 0.06],
      [13.8, -3.6, -14.1, 8.4, 5.4, 1.95, -0.12, 0.05, true, 0.06],
      [-8.5, -7.2, -14.1, 9.85, 7.4, 2.35, 0.06, 0.02, false, 0.14],
      [-0.5, -7.0, -14.1, 10.1, 8.2, 2.45, -0.07, -0.02, false, 0.14],
      [8.2, -7.4, -14.1, 9.9, 8.0, 2.4, 0.08, 0.03, false, 0.14],
      [16.2, -6.8, -14.1, 9.2, 6.2, 2.4, -0.14, 0.04, false, 0.14],

      // East cliff face cascading shelves (x ≈ +19.6..+21.6)
      [19.75, -1.15, -14.1, -4.8, 2.1, 4.6, 0.1, -0.06, true, 0.0],
      [19.95, -1.0, -14.1, 0.1, 2.2, 5.0, -0.08, -0.05, true, 0.0],
      [19.75, -1.25, -14.1, 4.8, 2.1, 4.8, 0.1, -0.07, true, 0.0],
      [21.45, -4.6, -14.1, -1.5, 2.6, 12.6, -0.05, -0.04, false, 0.08],

      // North back cliff shelves behind summit perimeter (z ≈ -8.0..-9.8)
      [-14.5, -1.12, -14.1, -8.1, 6.8, 1.8, -0.05, 0, false, 0.04],
      [-7.2, -1.02, -14.1, -8.25, 7.2, 1.9, 0.05, 0, false, 0.04],
      [0.4, -0.96, -14.1, -8.3, 7.6, 1.95, -0.04, 0, false, 0.04],
      [8.2, -1.06, -14.1, -8.22, 7.2, 1.9, 0.05, 0, false, 0.04],
      [15.8, -1.22, -14.1, -8.0, 5.6, 1.9, 0.12, 0, false, 0.04],

      // Upper NW Dramatic Back Mountain Peak flanking the Upper Waterfall Spring cleft at (-23.5, -0.8, -12.0)!
      // East peak massif (behind NW yard & Pylon 0, rising boldly like the concept art backdrop!)
      [-17.2, 3.8, -14.1, -14.2, 8.6, 7.2, -0.14, 0.04, true, 0.08],
      [-12.6, 2.6, -14.1, -13.6, 7.2, 6.4, 0.1, -0.03, true, 0.08],
      [-19.6, 1.8, -14.1, -11.4, 5.4, 4.6, -0.1, 0.05, true, 0.06],
      [-15.8, 5.4, -14.1, -18.8, 9.8, 7.6, 0.12, -0.04, true, 0.14],
      [-21.2, 4.2, -14.1, -19.2, 6.6, 6.8, -0.18, 0.05, true, 0.14],
      // West peak shoulder framing the opposite side of the upper waterfall notch (x ≈ -27..-32, z ≈ -14..-20)
      [-28.2, 2.4, -14.1, -15.4, 6.4, 6.2, 0.16, -0.05, true, 0.12],
      [-26.5, 0.2, -14.1, -12.8, 4.4, 4.2, -0.12, 0.04, true, 0.1],
      [-31.6, -1.8, -14.1, -14.6, 5.8, 5.6, 0.14, -0.04, true, 0.16],
      [-26.2, -3.2, -14.1, -17.6, 7.8, 5.4, -0.08, 0.03, false, 0.18],
    ];

    buttresses.forEach(([x, yTop, yBot, z, w, d, rotY, rotZ, snow, aerial], idx) => {
      addRockBlock(x, yTop, yBot, z, w, d, rockColors[idx % 3], rotY, rotZ, 0, snow, aerial);
    });

    // --- D. Extended Multi-Tiered West & North-West Canyon Terrain (x ∈ [-46, -20], y = 0 -> -13.5m!) ---
    const canyonBlocks: [number, number, number, number, number, number, number, number, boolean, number][] = [
      // TIER 1: Upper West Cliff Lip & Pylon 1 Shelf (-22.8, -0.55, -2.6) + East Gorge Wall
      [-22.8, -0.58, -14.1, -2.6, 3.1, 3.6, -0.06, 0.03, true, 0.02],
      [-22.9, -0.92, -14.1, -6.2, 2.6, 3.8, 0.08, 0.04, true, 0.04],
      [-23.2, -1.25, -14.1, 1.2, 2.8, 4.2, -0.1, 0.05, true, 0.04],
      [-24.8, -2.65, -14.1, -4.4, 2.8, 4.6, 0.12, 0.05, false, 0.06],
      [-25.1, -3.2, -14.1, 0.2, 3.0, 4.4, -0.09, 0.04, false, 0.06],
      [-25.6, -4.85, -14.1, -8.2, 3.8, 4.6, 0.14, 0.05, false, 0.08],
      // Upper spring & Waterfall 1 stepped sandstone lip (cleanly north of Waterfall 1 face at z = -5.1!)
      [-24.6, -0.92, -14.1, -10.2, 4.2, 4.6, 0.24, 0, false, 0.06],
      [-26.3, -0.96, -14.1, -6.8, 2.7, 3.0, 0.14, 0, false, 0.08],

      // TIER 1B: SW Hairpin 1 Headland & Ridge Shoulder (road-clamped strictly below Hairpin 1!)
      [-20.6, -1.8, -14.1, 6.9, 4.4, 3.2, 0.14, 0.03, false, 0.02],
      [-18.8, -2.55, -14.1, 9.2, 4.8, 3.4, -0.12, 0.02, false, 0.04],
      [-23.2, -4.15, -14.1, 8.7, 5.2, 3.8, 0.1, 0.04, false, 0.06],
      [-26.2, -5.05, -14.1, 6.8, 4.2, 4.0, -0.14, 0.04, false, 0.08],

      // TIER 2: Mid-Canyon Rock Spur for Pylon 2 (-29.2, -6.2, -6.2) & Bridge Gorge Shoulders
      [-29.2, -6.24, -14.1, -6.2, 2.25, 2.25, 0.12, 0, true, 0.12],
      [-29.1, -7.8, -14.1, -6.2, 2.75, 2.85, -0.08, 0.03, false, 0.14],
      // Bridge South Ridge & Gorge East Bank (road-clamped strictly below Bridge approach!)
      [-28.2, -6.95, -14.1, 3.4, 3.4, 3.8, 0.08, 0.03, false, 0.1],
      [-25.6, -5.6, -14.1, 2.6, 2.8, 3.4, -0.1, 0.04, false, 0.1],
      // Mid-Upper Pool 1 sandstone shelf cleanly behind Waterfall 2 lip (zMax = -2.45!)
      [-27.5, -4.74, -14.1, -3.75, 2.5, 2.5, 0.08, 0, false, 0.1],
      // Gorge Pool 2 bed shelf cleanly east/south of Waterfall 3 lip (xMin = -29.45, zMin = -2.65!)
      [-28.3, -9.35, -14.1, -1.45, 2.3, 2.4, 0.04, 0, false, 0.14],
      // North Canyon Wall framing the north side of the waterfall gorge
      [-31.2, -6.2, -14.1, -10.8, 5.2, 4.4, -0.18, 0.04, true, 0.16],
      [-28.4, -4.4, -14.1, -11.4, 4.6, 4.0, 0.14, 0.04, true, 0.14],

      // Foreground SW Lush Canyon Shoulder framing the bottom-center canyon rim (just like the concept art!)
      [-24.4, -6.2, -14.1, 12.6, 7.6, 4.6, 0.16, 0.03, true, 0.1],
      [-30.6, -8.2, -14.1, 10.8, 7.4, 5.2, -0.12, 0.03, true, 0.14],
      [-36.4, -10.8, -14.1, 8.8, 7.6, 5.6, 0.14, 0.02, true, 0.18],
      [-41.5, -12.4, -14.1, 6.2, 7.4, 6.0, -0.1, 0.02, false, 0.22],

      // TIER 3: Lower Canyon Foothill Shoulders (cleanly clear of Hairpins 2, 3, 4; road sits on crisp retaining walls!)
      [-36.6, -10.8, -14.1, 3.6, 3.8, 3.4, 0.12, 0.02, true, 0.18],
      [-39.4, -12.4, -14.1, -1.6, 4.2, 4.6, -0.1, 0.02, true, 0.22],
      [-38.8, -13.1, -14.1, -5.8, 3.2, 3.6, 0.08, 0, false, 0.22],
    ];

    canyonBlocks.forEach(([x, yTop, yBot, z, w, d, rotY, rotZ, snow, aerial], idx) => {
      addRockBlock(x, yTop, yBot, z, w, d, rockColors[idx % 3], rotY, rotZ, 0, snow, aerial, true);
    });

    // Dedicated crisp sandstone spire for Pylon 3 (-35.2, -11.2, -9.2), perched cleanly between road (x=-37.1) & valley river (x=-32.5)!
    addRockBlock(-35.2, -11.24, -14.1, -9.2, 1.48, 1.48, rockColors[0], -0.12, 0, 0, true, 0.22, false);
    addRockBlock(-35.15, -12.25, -14.1, -9.2, 1.92, 1.92, rockColors[1], 0.08, 0, 0, false, 0.24, false);

    // Faceted stylized warm-sandstone talus boulders tucked around cliff feet & canyon gorge
    const boulderGeoWarm = paintGeometry(new THREE.DodecahedronGeometry(0.65, 0), 0xf0d8ba);
    const boulderGeoMid = paintGeometry(new THREE.DodecahedronGeometry(0.65, 0), 0xdcb890);
    const boulderGeoHaze = paintGeometry(new THREE.DodecahedronGeometry(0.65, 0), applyAerialTint(0xdcb890, 0.24));
    const boulders: [number, number, number, number, number, number, number][] = [
      // Summit corners & clean south cliff foot
      [-21.8, -0.35, -6.9, 1.05, 0.74, 0.98, 0],
      [19.0, -0.25, -7.0, 1.1, 0.78, 0.95, 0],
      [19.4, -2.55, 6.25, 1.25, 0.88, 1.1, 1],
      [-11.2, -13.4, 11.4, 1.65, 1.0, 1.35, 1],
      [-2.4, -13.4, 11.8, 1.85, 1.12, 1.45, 0],
      [7.8, -13.4, 11.5, 1.75, 1.05, 1.4, 1],
      [16.8, -13.3, 10.6, 1.9, 1.2, 1.5, 0],
      // Canyon waterfall & gorge boulders
      [-25.4, -0.8, -9.6, 0.92, 0.68, 0.85, 0],
      [-26.6, -4.5, -4.6, 0.88, 0.62, 0.82, 1],
      [-27.4, -9.1, -2.4, 0.95, 0.7, 0.9, 1],
      [-29.6, -13.5, -5.8, 1.15, 0.78, 1.02, 2],
      [-31.6, -13.55, -8.4, 0.96, 0.66, 0.88, 2],
      [-32.8, -13.6, -12.4, 0.84, 0.56, 0.78, 2],
      [-34.6, -13.6, -18.2, 0.88, 0.58, 0.82, 2],
    ];
    boulders.forEach(([bx, by, bz, sx, sy, sz, tier], i) => {
      if (isPointNearRoad(bx, bz, Math.max(sx, sz) * 0.7 + 0.35)) return;
      const geo = tier === 2 ? boulderGeoHaze : tier === 1 ? boulderGeoMid : boulderGeoWarm;
      const b = new THREE.Mesh(geo, this.graniteVertexMat);
      b.position.set(bx, by, bz);
      b.scale.set(sx, sy, sz);
      b.rotation.set(i * 0.4, i * 0.9, i * 0.25);
      cliffGroup.add(b);
    });

    // --- E. Alpine Meadow Grass Summit Strips & Terraced Canyon Grassy Ledges ---
    // North moss rim (z ∈ [-7.87, -6.49], flush outside north security wall at z = -6.4!)
    addMossStrip(-0.5, -0.05, -7.18, 39.6, 1.38);
    // East moss rim (x ∈ [+18.14, +19.70], flush outside east security wall at x = +18.0!)
    addMossStrip(18.92, -0.05, 0.05, 1.56, 13.7);
    // South moss ledge (z ∈ [+6.75, +7.57], strictly below y = -0.11 so it never blocks low cutaway wall!)
    addMossStrip(0.25, -0.11, 7.16, 36.8, 0.82);
    // West cliff shoulder moss (x ∈ [-22.30, -21.06], cleanly west of approach road!)
    addMossStrip(-21.68, -0.09, -1.65, 1.24, 10.6);

    // Canyon terraced meadow shelves (giving lush green polymer-clay tops to the sandstone cliffs!)
    const canyonMossLedges: [number, number, number, number, number, number, number][] = [
      // Upper NW peak & cliff lip shelves
      [-17.2, 3.84, -14.2, 7.8, 6.4, -0.14, 0.08],
      [-12.6, 2.64, -13.6, 6.5, 5.6, 0.1, 0.08],
      [-28.2, 2.44, -15.4, 5.8, 5.4, 0.16, 0.12],
      [-22.8, -0.54, -2.6, 2.8, 3.2, -0.06, 0.02],
      [-22.9, -0.88, -6.2, 2.3, 3.4, 0.08, 0.04],
      [-23.2, -1.21, 1.2, 2.5, 3.7, -0.1, 0.04],
      // Mid-canyon Pylon 2 spur, north gorge rim & foreground SW canyon ledges
      [-29.2, -6.19, -6.2, 2.05, 2.05, 0.12, 0.12],
      [-31.2, -6.16, -10.8, 4.6, 3.8, -0.18, 0.16],
      [-24.4, -6.15, 12.6, 7.2, 4.2, 0.16, 0.1],
      [-30.6, -8.15, 10.8, 7.0, 4.8, -0.12, 0.14],
      [-36.4, -10.75, 8.8, 7.2, 5.2, 0.14, 0.18],
      [-41.5, -12.35, 6.2, 7.0, 5.6, -0.1, 0.22],
      // Lower canyon flanking green terraces (cleanly OUTSIDE Hairpins 2–4, zero overlap with asphalt!)
      [-36.6, -10.76, 3.6, 3.4, 3.0, 0.12, 0.18],
      [-39.4, -12.36, -1.6, 3.8, 4.2, -0.1, 0.22],
      // South cliff stepped grass pocket ledges
      [-11.8, -3.16, 8.45, 4.6, 1.45, -0.1, 0.06],
      [0.8, -3.06, 8.7, 5.1, 1.5, -0.09, 0.06],
      [13.8, -3.56, 8.4, 4.8, 1.5, -0.12, 0.06],
    ];
    for (const [mx, my, mz, mw, md, rotY, aerial] of canyonMossLedges) {
      addMossStrip(mx, my, mz, mw, md, rotY, aerial, true, 0.14, true);
    }
    // Crisp grassy cap atop Pylon 3 spire (-35.2, -11.2, -9.2)
    addMossStrip(-35.2, -11.2, -9.2, 1.32, 1.32, -0.12, 0.22, true, 0.12, false);

    // --- F. Strictly Diminishing Stylized Blind-Box Pine Trees (1.05x -> 0.78x -> 0.55x -> 0.36x -> 0.22x!) ---
    // Reuse 4 aerial-tint pine geometry tiers so all ~60 pines batch cleanly into 1 single draw call!
    const pineTiers = [0.0, 0.12, 0.22, 0.36].map((aerial) => ({
      trunkGeo: paintGeometry(new THREE.CylinderGeometry(0.09, 0.15, 0.62, 6), applyAerialTint(0x8c6142, aerial)),
      coneBotGeo: paintGeometry(new THREE.ConeGeometry(0.68, 0.95, 7), applyAerialTint(0x4c9655, aerial)),
      coneMidGeo: paintGeometry(new THREE.ConeGeometry(0.54, 0.84, 7), applyAerialTint(0x5eaa62, aerial)),
      coneTopGeo: paintGeometry(new THREE.ConeGeometry(0.39, 0.72, 7), applyAerialTint(0x72bd72, aerial)),
    }));
    const snowTopGeo = new THREE.ConeGeometry(0.415, 0.44, 7);
    const snowMidGeo = new THREE.ConeGeometry(0.555, 0.24, 7);

    // [x, y, z, scale, aerialTierIndex (0..3)]
    const pineSpecs: [number, number, number, number, number][] = [
      // TIER 0 — Summit Rim (~1.05x, ALL strictly outside perimeter fence & clear of cableway/road!)
      [-16.4, -0.06, -7.38, 1.06, 0],
      [-11.6, -0.06, -7.42, 1.12, 0],
      [-5.8, -0.06, -7.45, 1.14, 0],
      [1.2, -0.06, -7.42, 1.08, 0],
      [8.8, -0.06, -7.38, 1.05, 0],
      [16.6, -0.06, -7.34, 1.02, 0],
      [19.25, -0.06, -4.2, 1.06, 0],
      [19.32, -0.06, 0.8, 0.98, 0],
      [19.18, -0.06, 5.1, 0.9, 0],
      // Sparse clean SE South Cliff perimeter pines (bottom edge stays crisp and uncluttered!)
      [18.65, -0.62, 7.15, 0.84, 0],
      [15.4, -3.55, 8.5, 0.78, 0],
      // West summit rim (cleanly clear of Watchtower, Pylon 0 (-19.2,-5.8) & Pylon 1 (-22.8,-2.6))
      [-21.72, -0.1, -4.5, 0.96, 0],
      [-21.75, -0.1, 0.9, 0.9, 0],

      // TIER 1 — Upper Cliff Shoulders & Back Mountain Crag (~0.78x)
      [-15.6, 3.84, -12.6, 0.82, 1],
      [-18.4, 3.84, -14.8, 0.78, 1],
      [-12.2, 2.64, -12.8, 0.84, 1],
      [-27.8, 2.44, -14.6, 0.74, 1],
      [-29.6, 2.44, -16.2, 0.7, 1],
      [-23.6, -0.88, -7.2, 0.78, 1],
      [-23.9, -1.21, 2.4, 0.76, 1],
      [-16.4, -2.15, 9.8, 0.78, 1],
      [-24.2, -3.55, 10.1, 0.74, 1],

      // TIER 2 — Mid-Canyon Ledges & Foreground Canyon Rim (~0.55x)
      [-30.4, -6.16, -9.8, 0.54, 1],
      [-32.4, -6.16, -11.4, 0.5, 1],
      [-28.2, -6.18, -5.6, 0.52, 1],
      [-26.2, -6.15, 11.4, 0.62, 1],
      [-22.8, -6.15, 12.8, 0.6, 1],
      [-28.8, -8.15, 11.2, 0.56, 2],
      [-32.4, -8.15, 10.2, 0.52, 2],
      [-27.0, -6.25, 4.8, 0.54, 1],
      [-30.2, -7.2, 2.4, 0.5, 1],

      // TIER 3 — Lower Canyon Slopes & Flanking Green Terraces (~0.36x, cleanly outside switchback corridor!)
      [-36.4, -10.76, 3.6, 0.38, 2],
      [-37.2, -10.76, 2.8, 0.36, 2],
      [-35.4, -10.75, 8.2, 0.42, 2],
      [-38.2, -10.75, 9.2, 0.38, 2],
      [-40.4, -12.35, 5.4, 0.36, 2],
      [-42.8, -12.35, 7.2, 0.34, 2],
      [-39.6, -12.36, -1.8, 0.36, 2],
      [-38.8, -12.36, -0.4, 0.35, 2],
      [-39.2, -13.1, -6.0, 0.33, 2],
      [-34.7, -11.2, -8.8, 0.32, 2],

      // TIER 4 — Deep Valley Basin Perimeter & Far Pastel Foothills (~0.22x, aerial-tinted!)
      [-32.6, -13.7, -14.8, 0.24, 3],
      [-32.2, -13.7, -11.2, 0.24, 3],
      [-33.2, -13.7, -18.4, 0.22, 3],
      [-35.2, -13.7, -21.2, 0.22, 3],
      [-38.6, -13.7, -23.4, 0.21, 3],
      [-42.8, -13.7, -21.6, 0.22, 3],
      [-45.8, -13.7, -17.8, 0.22, 3],
      [-46.2, -13.7, -13.2, 0.23, 3],
      [-44.5, -13.7, -9.4, 0.24, 3],
      [-41.8, -13.7, -8.2, 0.24, 3],
      [-37.6, -13.7, -26.8, 0.2, 3],
      [-43.5, -13.7, -27.4, 0.19, 3],
      [-49.5, -13.7, -24.0, 0.2, 3],
      [-51.8, -13.7, -18.5, 0.21, 3],
      [-33.0, -13.7, -25.2, 0.2, 3],
      [-28.5, -13.7, -22.5, 0.22, 3],
    ];

    pineSpecs.forEach(([px, py, pz, scale, tierIdx], idx) => {
      if (isPointNearRoad(px, pz, 0.55 * scale + 0.35)) return;
      const tier = pineTiers[tierIdx];
      const tree = new THREE.Group();
      tree.position.set(px, py, pz);
      tree.scale.setScalar(scale);
      tree.rotation.y = idx * 1.17;

      const trunk = new THREE.Mesh(tier.trunkGeo, this.matteVertexMat);
      trunk.position.y = 0.31;
      const c1 = new THREE.Mesh(tier.coneBotGeo, this.matteVertexMat);
      c1.position.y = 0.86;
      const c2 = new THREE.Mesh(tier.coneMidGeo, this.matteVertexMat);
      c2.position.y = 1.38;
      const c3 = new THREE.Mesh(tier.coneTopGeo, this.matteVertexMat);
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

    // Invisible generous click hitbox covering the West Guard Watchtower for mountain-valley clue scanning
    const watchtowerClickBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 4.95, 1.85),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    watchtowerClickBox.name = 'watchtower_click_hitbox';
    watchtowerClickBox.position.set(0, 2.48, 0);
    watchtowerClickBox.castShadow = false;
    watchtowerClickBox.receiveShadow = false;
    watchtowerClickBox.userData.noMerge = true;
    towerGroup.add(watchtowerClickBox);
    this.watchtowerInteractiveMeshes.push(watchtowerClickBox);

    this.group.add(towerGroup);
    return towerGroup;
  }

  // ============================================================================
  // 4. TURQUOISE CASCADING CANYON WATERFALL STREAM & WINDING VALLEY RIVER
  // ============================================================================
  private buildCanyonWaterfallAndRiver(parent: THREE.Group): void {
    const waterGroup = new THREE.Group();
    waterGroup.name = 'CanyonWaterfallAndRiver';

    const upVec = new THREE.Vector3(0, 1, 0);

    // Helper: builds a smooth horizontal ribbon mesh along a curve with downstream UV scrolling
    const addWaterRibbon = (
      points: THREE.Vector3[],
      segments: number,
      widthStart: number,
      widthEnd: number,
      uvScale: number,
      colorHex: number,
      mat: THREE.Material,
      yOffset = 0
    ) => {
      const curve = new THREE.CatmullRomCurve3(points);
      const pts = curve.getSpacedPoints(segments);
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      let accDist = 0;

      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const p = pts[i];
        if (i > 0) accDist += p.distanceTo(pts[i - 1]);
        const tan = curve.getTangentAt(t);
        const tanH = new THREE.Vector3(tan.x, 0, tan.z);
        if (tanH.lengthSq() < 1e-5) tanH.set(0, 0, -1);
        tanH.normalize();
        const side = new THREE.Vector3().crossVectors(tanH, upVec).normalize();
        const halfW = THREE.MathUtils.lerp(widthStart, widthEnd, t) * 0.5;

        const left = p.clone().addScaledVector(side, -halfW);
        const right = p.clone().addScaledVector(side, halfW);
        positions.push(left.x, left.y + yOffset, left.z, right.x, right.y + yOffset, right.z);
        normals.push(0, 1, 0, 0, 1, 0);
        // Decreasing V downstream ensures increasing waterTex.offset.y scrolls water strictly downhill!
        const vCoord = -accDist / uvScale;
        uvs.push(0, vCoord, 1, vCoord);

        if (i < segments) {
          const base = i * 2;
          // Upward (+Y) counter-clockwise winding: (left, right, nextLeft) & (right, nextRight, nextLeft)
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      paintGeometry(geo, colorHex);
      waterGroup.add(new THREE.Mesh(geo, mat));
    };

    // Helper: sculpted matte-clay foam puffs for waterfall crests & splash pools
    const addFoamCluster = (
      cx: number,
      cy: number,
      cz: number,
      spreadX: number,
      spreadZ: number,
      count: number,
      scaleBase: number,
      aerialAmt: number
    ) => {
      const foamColor = applyAerialTint(0xf4fcff, aerialAmt);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + cx * 0.7;
        const rad = i === 0 ? 0 : 0.45 + ((i * 37) % 10) * 0.06;
        const r = scaleBase * (0.72 + ((i * 53) % 10) * 0.06);
        const puff = new THREE.Mesh(
          paintGeometry(new THREE.DodecahedronGeometry(r, 0), foamColor),
          this.matteVertexMat
        );
        puff.position.set(
          cx + Math.cos(ang) * spreadX * rad,
          cy + (i % 2 === 0 ? 0.04 : -0.02),
          cz + Math.sin(ang) * spreadZ * rad
        );
        puff.scale.set(1.25, 0.56, 1.15);
        puff.rotation.set(i * 0.3, i * 1.1, i * 0.2);
        waterGroup.add(puff);
      }
    };

    // Helper: thick curved clay waterfall cascade from pTop -> pBot with foam crest & plunge splashes
    const addWaterfallCascade = (
      pTop: THREE.Vector3,
      pBot: THREE.Vector3,
      widthTop: number,
      widthBot: number,
      aerialAmt: number
    ) => {
      const steps = 6;
      const dx = pBot.x - pTop.x;
      const dy = pBot.y - pTop.y;
      const dz = pBot.z - pTop.z;
      const horizDir = new THREE.Vector3(dx, 0, dz);
      if (horizDir.lengthSq() < 1e-4) horizDir.set(-0.6, 0, 0.8);
      horizDir.normalize();
      const side = new THREE.Vector3().crossVectors(horizDir, upVec).normalize();

      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const arcPts: THREE.Vector3[] = [];

      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        // Parabolic water fall arc bulging gently outward like a lush clay waterfall
        const horizEase = Math.pow(u, 0.72);
        const vertEase = Math.pow(u, 1.38);
        const pt = new THREE.Vector3(
          pTop.x + dx * horizEase + horizDir.x * Math.sin(u * Math.PI) * 0.24,
          pTop.y + dy * vertEase,
          pTop.z + dz * horizEase + horizDir.z * Math.sin(u * Math.PI) * 0.24
        );
        arcPts.push(pt);
      }

      const dropLen = Math.hypot(Math.hypot(dx, dz), dy);
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const p = arcPts[s];
        const prev = arcPts[Math.max(0, s - 1)];
        const next = arcPts[Math.min(steps, s + 1)];
        const tang = new THREE.Vector3().subVectors(next, prev).normalize();
        const norm = new THREE.Vector3().crossVectors(side, tang).normalize();
        const halfW = THREE.MathUtils.lerp(widthTop, widthBot, u) * 0.5;

        const left = p.clone().addScaledVector(side, -halfW);
        const right = p.clone().addScaledVector(side, halfW);
        positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
        normals.push(norm.x, norm.y, norm.z, norm.x, norm.y, norm.z);
        // V decreases from top (dropLen/2.6) to bottom (0) so increasing offset.y scrolls water DOWNWARD!
        const vCoord = ((1 - u) * dropLen) / 2.6;
        uvs.push(0, vCoord, 1, vCoord);

        if (s < steps) {
          const base = s * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      paintGeometry(geo, applyAerialTint(0xffffff, aerialAmt));
      waterGroup.add(new THREE.Mesh(geo, this.waterVertexMat));

      // Secondary glowing white-aqua foam ribbon inset cleanly across waterfall face for clay texture pop
      const foamStrip = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(widthTop * 0.22, dropLen * 0.88, 0.14), applyAerialTint(0xe8fbff, aerialAmt)),
        this.matteVertexMat
      );
      const mid = new THREE.Vector3().addVectors(pTop, pBot).multiplyScalar(0.5);
      foamStrip.position.copy(mid).addScaledVector(horizDir, 0.14);
      const fallDir = new THREE.Vector3().subVectors(pBot, pTop).normalize();
      foamStrip.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), fallDir);
      waterGroup.add(foamStrip);

      // White clay crest lip foam + billowing plunge splash rings
      addFoamCluster(pTop.x, pTop.y + 0.04, pTop.z, widthTop * 0.45, widthTop * 0.35, 5, 0.24, aerialAmt);
      addFoamCluster(pBot.x, pBot.y + 0.06, pBot.z, widthBot * 0.62, widthBot * 0.56, 8, 0.32, aerialAmt);
    };

    // 1. High Back-Mountain Feeder Waterfall tumbling into the Upper Spring (-23.5, -0.8, -12.0)!
    addWaterfallCascade(
      new THREE.Vector3(-22.5, 2.2, -14.8),
      new THREE.Vector3(-23.5, -0.78, -12.0),
      1.35,
      1.68,
      0.06
    );

    // 2. Upper Mountain Spring Pool & Canyon Channel (y = -0.80, flowing SW from (-23.5, -12.0) -> (-26.8, -5.5))
    const upperPool = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(1.45, 1.55, 0.16, 12), applyAerialTint(0xffffff, 0.04)),
      this.waterVertexMat
    );
    upperPool.position.set(-23.6, -0.86, -11.9);
    waterGroup.add(upperPool);

    addWaterRibbon(
      [
        new THREE.Vector3(-23.5, -0.78, -12.0),
        new THREE.Vector3(-24.8, -0.8, -9.4),
        new THREE.Vector3(-26.1, -0.83, -7.2),
        new THREE.Vector3(-26.8, -0.85, -5.5),
      ],
      14,
      1.75,
      1.48,
      2.6,
      applyAerialTint(0xffffff, 0.05),
      this.waterVertexMat
    );

    // 3. Waterfall 1 (y = -0.85 -> -4.60) cascading cleanly off the upper cliff lip (z = -5.15) into Pool 1!
    addWaterfallCascade(
      new THREE.Vector3(-26.8, -0.85, -5.15),
      new THREE.Vector3(-27.3, -4.6, -4.05),
      1.5,
      1.85,
      0.08
    );

    const pool1 = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(1.32, 1.42, 0.16, 12), applyAerialTint(0xffffff, 0.1)),
      this.waterVertexMat
    );
    pool1.position.set(-27.5, -4.66, -3.55);
    waterGroup.add(pool1);

    addWaterRibbon(
      [
        new THREE.Vector3(-27.3, -4.58, -4.0),
        new THREE.Vector3(-27.6, -4.59, -3.2),
        new THREE.Vector3(-28.05, -4.6, -2.45),
      ],
      8,
      1.82,
      1.56,
      2.4,
      applyAerialTint(0xffffff, 0.1),
      this.waterVertexMat
    );

    // 4. Waterfall 2 (y = -4.60 -> -9.20) cascading off Pool 1 lip (z = -2.45) into Gorge Pool 2 above Stone Arch Bridge!
    addWaterfallCascade(
      new THREE.Vector3(-28.1, -4.6, -2.42),
      new THREE.Vector3(-28.55, -9.2, -1.52),
      1.58,
      1.92,
      0.12
    );

    // Gorge Pool 2 & Under-Bridge Turquoise Channel (y = -9.20, flowing cleanly beneath straight Bridge at (-28.8, -7.4, -1.2)!)
    const pool2 = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(1.38, 1.48, 0.16, 12), applyAerialTint(0xffffff, 0.14)),
      this.waterVertexMat
    );
    pool2.position.set(-28.65, -9.26, -1.38);
    waterGroup.add(pool2);

    addWaterRibbon(
      [
        new THREE.Vector3(-28.5, -9.18, -1.5),
        new THREE.Vector3(-28.8, -9.19, -1.2), // Directly under Stone Arch Bridge (1.8m clearance!)
        new THREE.Vector3(-29.2, -9.2, -1.95),
        new THREE.Vector3(-29.55, -9.22, -2.7),
      ],
      12,
      1.88,
      1.56,
      2.4,
      applyAerialTint(0xffffff, 0.14),
      this.waterVertexMat
    );

    // 5. Waterfall 3 (y = -9.22 -> -13.63) tumbling cleanly off Gorge Pool 2 west lip into Deep Basin Plunge Pool!
    addWaterfallCascade(
      new THREE.Vector3(-29.55, -9.22, -2.7),
      new THREE.Vector3(-30.55, -13.63, -4.2),
      1.56,
      2.1,
      0.18
    );

    // Deep Basin Plunge Pool (y = -13.63, nestled cleanly above the basin meadow at -13.70!)
    const plungeBank = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(2.02, 2.18, 0.1, 14), applyAerialTint(0xd8c39e, 0.22)),
      this.matteVertexMat
    );
    plungeBank.position.set(-30.55, -13.72, -4.65);
    const plungePool = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(1.58, 1.68, 0.12, 14), applyAerialTint(0xffffff, 0.2)),
      this.waterVertexMat
    );
    plungePool.position.set(-30.55, -13.68, -4.65);
    waterGroup.add(plungeBank, plungePool);

    // 6. Winding Valley Basin River (z = -4.5 -> -34, curving along east & north edge of Valley Town into far hills!)
    const basinRiverPts = [
      new THREE.Vector3(-30.55, -13.63, -4.45),
      new THREE.Vector3(-30.65, -13.63, -7.4),
      new THREE.Vector3(-32.5, -13.63, -9.8),
      new THREE.Vector3(-33.3, -13.63, -13.0),
      new THREE.Vector3(-34.2, -13.63, -16.8),
      new THREE.Vector3(-36.6, -13.63, -20.2),
      new THREE.Vector3(-40.2, -13.63, -23.0),
      new THREE.Vector3(-38.6, -13.63, -27.8),
      new THREE.Vector3(-35.4, -13.63, -34.0),
    ];

    // Warm sandy clay riverbank bed sitting cleanly at y = -13.68 (0.02m above meadow, 0.05m below water!)
    addWaterRibbon(
      basinRiverPts,
      46,
      2.55,
      1.9,
      3.0,
      applyAerialTint(0xd8c39e, 0.24),
      this.matteVertexMat,
      -0.05
    );
    // Flowing turquoise river water ribbon cleanly on top at y = -13.63!
    addWaterRibbon(
      basinRiverPts,
      46,
      1.85,
      1.22,
      2.8,
      applyAerialTint(0xffffff, 0.22),
      this.waterVertexMat,
      0.0
    );

    // Gentle foam sparkles along the gorge rapids & riverbank bends
    addFoamCluster(-30.55, -13.6, -6.2, 0.65, 0.55, 4, 0.16, 0.2);
    addFoamCluster(-32.6, -13.6, -10.2, 0.55, 0.45, 3, 0.13, 0.24);
    addFoamCluster(-34.5, -13.6, -17.2, 0.5, 0.4, 3, 0.12, 0.28);

    setShadowFlags(waterGroup, false, true);
    parent.add(waterGroup);
  }

  // ============================================================================
  // 4B. NORTH-CLIFF MOUNTAIN SPRING AQUEDUCT (NW Waterfall -> Front Barrel -> B1 Riser -> Back Koi Pond)
  // ============================================================================
  private buildNorthCliffSpringAqueduct(parent: THREE.Group, pendingSnowMeshes: THREE.Mesh[]): void {
    const aqStaticGroup = new THREE.Group();
    aqStaticGroup.name = 'NorthCliffSpringAqueductStatic';

    const upVec = new THREE.Vector3(0, 1, 0);
    const bluestoneMain = 0x8d9ca6;
    const bluestoneDark = 0x71808c;
    const bluestoneMoss = 0x6f9c6d;
    const cedarWarm = 0xb9824f;
    const cedarDark = 0x8f5f37;
    const brassHex = 0xdba542;
    const steelHex = 0x98aab8;

    // Gentle gravity slope along North Cliff shelf (z = -6.84, cleanly visible above the 1.25m blast wall
    // and safely below the 2.05m electric fence wire, with stone/cedar piers grounded into the cliff moss!)
    const aqZ = -6.84;
    const aqStartX = -20.2;
    const aqEndX = 15.85;
    const aqStartY = 1.42;
    const aqEndY = 1.24;
    const getMainY = (x: number): number => {
      const u = THREE.MathUtils.clamp((x - aqStartX) / (aqEndX - aqStartX), 0, 1);
      return THREE.MathUtils.lerp(aqStartY, aqEndY, u);
    };

    // --- 1. NW Canyon Upper Spring Mossy Bluestone Intake Rock Weir at (-22.4, 1.54, -11.6) ---
    // Solid stepped stone masonry abutment anchored deep into NW cliffside (ZERO floating!)
    const intakePier = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(1.52, 2.75, 1.52, 1, 0.08), bluestoneDark),
      this.graniteVertexMat
    );
    intakePier.position.set(-22.4, 0.14, -11.6);
    aqStaticGroup.add(intakePier);

    // Carved semicircular mossy catch basin walls framing the spring weir
    const basinFloor = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(1.36, 0.16, 1.36, 1, 0.04), bluestoneMain),
      this.graniteVertexMat
    );
    basinFloor.position.set(-22.4, 1.46, -11.6);
    aqStaticGroup.add(basinFloor);

    const basinWalls: Array<[number, number, number, number, number, number]> = [
      [-22.4, 1.64, -12.22, 1.36, 0.28, 0.16], // North lip catching feeder stream
      [-23.02, 1.66, -11.6, 0.16, 0.32, 1.28], // West retaining lip
      [-21.78, 1.66, -11.6, 0.16, 0.32, 1.28], // East cliff-hugging cheek
    ];
    for (const [wx, wy, wz, ww, wh, wd] of basinWalls) {
      const wMesh = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(ww, wh, wd, 1, 0.03), bluestoneMain),
        this.graniteVertexMat
      );
      wMesh.position.set(wx, wy, wz);
      aqStaticGroup.add(wMesh);
    }

    // Lush mossy rock weir boulders flanking the intake basin
    const weirBoulders: Array<[number, number, number, number, number, number, number]> = [
      [-23.08, 1.72, -12.18, 0.36, 0.24, 0.34, bluestoneMoss],
      [-21.74, 1.74, -12.14, 0.38, 0.28, 0.34, bluestoneMoss],
      [-23.1, 1.62, -11.02, 0.32, 0.22, 0.3, bluestoneMain],
      [-21.82, 1.58, -10.98, 0.3, 0.22, 0.28, bluestoneMoss],
    ];
    for (const [bx, by, bz, sx, sy, sz, col] of weirBoulders) {
      const rock = new THREE.Mesh(
        paintGeometry(new THREE.DodecahedronGeometry(1, 0), col),
        this.matteVertexMat
      );
      rock.position.set(bx, by, bz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(bx * 0.4, bz * 0.6, 0.15);
      aqStaticGroup.add(rock);
    }

    // Small intake splash foam puffs where feeder cascade drops into catch basin
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.5;
      const foam = new THREE.Mesh(
        paintGeometry(new THREE.DodecahedronGeometry(0.16, 0), 0xf0fcff),
        this.matteVertexMat
      );
      foam.position.set(-22.4 + Math.cos(ang) * 0.24, 1.6, -11.75 + Math.sin(ang) * 0.22);
      foam.scale.set(1.2, 0.52, 1.15);
      aqStaticGroup.add(foam);
    }

    // --- 2. Curved NW Cliffside Aqueduct Trestle (-22.4, 1.54, -11.6) -> (-20.2, 1.42, -6.84) ---
    // Hugs cleanly outside the NW crag corner with stone+cedar piers grounded down into cliff rock!
    const nwCurvePts = [
      new THREE.Vector3(-22.4, 1.54, -11.2),
      new THREE.Vector3(-22.65, 1.51, -9.95),
      new THREE.Vector3(-22.15, 1.48, -8.35),
      new THREE.Vector3(-21.25, 1.45, -7.25),
      new THREE.Vector3(aqStartX, aqStartY, aqZ),
    ];
    const nwCurve = new THREE.CatmullRomCurve3(nwCurvePts);
    const nwSteps = 16;
    const nwSamples = nwCurve.getSpacedPoints(nwSteps);

    for (let i = 0; i < nwSteps; i++) {
      const a = nwSamples[i];
      const b = nwSamples[i + 1];
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const dir = new THREE.Vector3().subVectors(b, a);
      const segLen = dir.length();
      const yaw = Math.atan2(dir.x, dir.z);
      const horizLen = Math.hypot(dir.x, dir.z) || 0.001;
      const pitch = -Math.atan2(dir.y, horizLen);

      const segGroup = new THREE.Group();
      segGroup.position.copy(mid);
      segGroup.rotation.order = 'YXZ';
      segGroup.rotation.y = yaw;
      segGroup.rotation.x = pitch;

      // Carved stone trough floor & side walls (slight overlap +0.05m seals corners seamlessly!)
      const floor = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.5, 0.14, segLen + 0.06, 1, 0.02), bluestoneDark),
        this.graniteVertexMat
      );
      floor.position.y = -0.07;
      const wallL = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.09, 0.21, segLen + 0.06, 1, 0.02), bluestoneMain),
        this.graniteVertexMat
      );
      wallL.position.set(-0.21, 0.08, 0);
      const wallR = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.09, 0.21, segLen + 0.06, 1, 0.02), bluestoneMain),
        this.graniteVertexMat
      );
      wallR.position.set(0.21, 0.08, 0);

      segGroup.add(floor, wallL, wallR);
      aqStaticGroup.add(segGroup);

      // Grounded stone masonry + cedar saddle piers along the NW curve
      if (i === 3 || i === 7 || i === 11 || i === 14) {
        const pierBot = -1.25;
        const pierTop = mid.y - 0.12;
        const pierH = Math.max(0.4, pierTop - pierBot);
        const pier = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.42, pierH, 0.42, 1, 0.04), bluestoneDark),
          this.graniteVertexMat
        );
        pier.position.set(mid.x, pierBot + pierH * 0.5, mid.z);
        pier.rotation.y = yaw;
        const cap = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.62, 0.1, 0.22, 1, 0.02), cedarWarm),
          this.matteVertexMat
        );
        cap.position.set(mid.x, pierTop + 0.02, mid.z);
        cap.rotation.y = yaw;
        aqStaticGroup.add(pier, cap);
      }
    }

    // --- 3. Main Camera-Facing North Cliff Aqueduct Run (x = -20.2 -> +15.85, z = -6.84) ---
    const mainLen = aqEndX - aqStartX; // 36.05m
    const mainMidX = (aqStartX + aqEndX) * 0.5;
    const mainMidY = (aqStartY + aqEndY) * 0.5;
    const mainSlopeZ = Math.atan2(aqEndY - aqStartY, mainLen);

    const mainTroughGroup = new THREE.Group();
    mainTroughGroup.position.set(mainMidX, mainMidY, aqZ);
    mainTroughGroup.rotation.z = mainSlopeZ;

    // Continuous carved bluestone channel bed + north/south channel parapet walls
    const mainFloor = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(mainLen + 0.24, 0.14, 0.5, 1, 0.025), bluestoneDark),
      this.graniteVertexMat
    );
    mainFloor.position.set(0, -0.07, 0);
    const northWall = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(mainLen + 0.24, 0.21, 0.09, 1, 0.02), bluestoneMain),
      this.graniteVertexMat
    );
    northWall.position.set(0, 0.08, -0.21);
    const southWall = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(mainLen + 0.24, 0.21, 0.09, 1, 0.02), bluestoneMain),
      this.graniteVertexMat
    );
    southWall.position.set(0, 0.08, 0.21);
    mainTroughGroup.add(mainFloor, northWall, southWall);
    aqStaticGroup.add(mainTroughGroup);

    // 13 Sturdy Bluestone Piers + Warm Cedar Cross-Brackets + Mossy Accents along North Cliff Shelf
    const pierXs = [-20.0, -17.0, -14.0, -11.0, -8.0, -5.0, -2.0, 1.0, 4.0, 7.0, 10.0, 13.0, 15.85];
    for (let i = 0; i < pierXs.length; i++) {
      const px = pierXs[i];
      const py = getMainY(px);
      const pierBot = -0.18;
      const pierTop = py - 0.13;
      const pierH = Math.max(0.4, pierTop - pierBot);

      const pier = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.36, pierH, 0.42, 1, 0.03), i % 2 === 0 ? bluestoneDark : bluestoneMain),
        this.graniteVertexMat
      );
      pier.position.set(px, pierBot + pierH * 0.5, aqZ);

      // Warm cedar timber saddle crossbeam + twin side tie-brackets clamping the stone channel
      const saddle = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.22, 0.1, 0.64, 1, 0.02), cedarWarm),
        this.matteVertexMat
      );
      saddle.position.set(px, pierTop + 0.02, aqZ);

      const braceN = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.14, 0.26, 0.08, 1, 0.015), cedarDark),
        this.matteVertexMat
      );
      braceN.position.set(px, py + 0.04, aqZ - 0.27);
      const braceS = braceN.clone();
      braceS.position.z = aqZ + 0.27;

      // Overhead wooden cross-tie slat spanning the channel every other pier for unmistakable aqueduct silhouette!
      if (i % 2 === 0 && i < pierXs.length - 1) {
        const tie = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.14, 0.06, 0.58, 1, 0.015), cedarWarm),
          this.matteVertexMat
        );
        tie.position.set(px, py + 0.21, aqZ);
        aqStaticGroup.add(tie);

        // Blizzard snow cap on timber tie
        const tieSnow = new THREE.Mesh(optimizeRoundedBox(0.16, 0.045, 0.56, 1, 0.015), this.snowMat);
        tieSnow.position.set(px, py + 0.255, aqZ);
        tieSnow.userData.noMerge = true;
        aqStaticGroup.add(tieSnow);
        pendingSnowMeshes.push(tieSnow);
      }

      // Subtle mossy accent tuft on alternating stone piers
      if (i % 3 === 1) {
        const moss = new THREE.Mesh(
          paintGeometry(new THREE.DodecahedronGeometry(0.13, 0), bluestoneMoss),
          this.matteVertexMat
        );
        moss.position.set(px + 0.16, py + 0.18, aqZ - 0.24);
        moss.scale.set(1.3, 0.58, 0.9);
        aqStaticGroup.add(moss);
      }

      aqStaticGroup.add(pier, saddle, braceN, braceS);
    }

    // NE Corner 90-degree Stone Elbow feeding south across the North Blast Wall into Back Yard Culvert (x = 15.85)
    const elbowY = getMainY(aqEndX); // 1.24
    const elbowBox = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.62, 0.36, 0.62, 1, 0.03), bluestoneMain),
      this.graniteVertexMat
    );
    elbowBox.position.set(aqEndX, elbowY - 0.01, aqZ);
    const spurFloor = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.46, 0.12, 0.62, 1, 0.02), bluestoneDark),
      this.graniteVertexMat
    );
    spurFloor.position.set(aqEndX, elbowY - 0.07, -6.54);
    const spurWallW = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.08, 0.2, 0.62, 1, 0.02), bluestoneMain),
      this.graniteVertexMat
    );
    spurWallW.position.set(aqEndX - 0.19, elbowY + 0.07, -6.54);
    const spurWallE = spurWallW.clone();
    spurWallE.position.x = aqEndX + 0.19;
    aqStaticGroup.add(elbowBox, spurFloor, spurWallW, spurWallE);

    // --- 4. BRANCH 1: Front Yard Irrigation Tap at x = -10.82 (z = -6.84 -> -4.45 Rain Barrel!) ---
    const b1X = -10.82;
    const b1Y = getMainY(b1X); // ~1.373
    // Brass diverter box + side handwheel mounted cleanly on the aqueduct south wall
    const b1ValveBox = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.32, 0.26, 0.24, 1, 0.03), brassHex),
      this.metalVertexMat
    );
    b1ValveBox.position.set(b1X, b1Y + 0.04, aqZ + 0.24);
    const b1ValveWheel = new THREE.Mesh(
      paintGeometry(new THREE.TorusGeometry(0.11, 0.024, 6, 12), brassHex),
      this.metalVertexMat
    );
    b1ValveWheel.position.set(b1X, b1Y + 0.22, aqZ + 0.3);
    aqStaticGroup.add(b1ValveBox, b1ValveWheel);

    // Carved cedar & brass irrigation chute spanning over the north blast wall directly to Front Yard Rain Barrel (-10.82, 0.79, -4.45)
    const b1Start = new THREE.Vector3(b1X, b1Y + 0.01, aqZ + 0.16);
    const b1End = new THREE.Vector3(b1X, 1.08, -4.45);
    const b1Dir = new THREE.Vector3().subVectors(b1End, b1Start);
    const b1Len = b1Dir.length();
    const b1Mid = new THREE.Vector3().addVectors(b1Start, b1End).multiplyScalar(0.5);
    const b1Pitch = -Math.atan2(b1Dir.y, Math.hypot(b1Dir.x, b1Dir.z));

    const b1Chute = new THREE.Group();
    b1Chute.position.copy(b1Mid);
    b1Chute.rotation.x = b1Pitch;
    const b1Bottom = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.22, 0.06, b1Len, 1, 0.015), cedarWarm),
      this.matteVertexMat
    );
    b1Bottom.position.y = -0.03;
    const b1SideW = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.045, 0.1, b1Len, 1, 0.01), cedarDark),
      this.matteVertexMat
    );
    b1SideW.position.set(-0.09, 0.03, 0);
    const b1SideE = b1SideW.clone();
    b1SideE.position.x = 0.09;
    b1Chute.add(b1Bottom, b1SideW, b1SideE);
    aqStaticGroup.add(b1Chute);

    // Slim cedar support post tucked cleanly at north lawn curb (z = -6.02, outside player yardMinZ = -5.75!)
    const b1SupportH = 1.24;
    const b1Post = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.11, b1SupportH, 0.11, 1, 0.015), cedarDark),
      this.matteVertexMat
    );
    b1Post.position.set(b1X, b1SupportH * 0.5 - 0.04, -6.02);
    // Brass spout nozzle overhanging the Rain Barrel center (-10.82, 0.79, -4.45)
    const b1Nozzle = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.055, 0.045, 0.14, 8), brassHex),
      this.metalVertexMat
    );
    b1Nozzle.position.set(b1X, 1.03, -4.45);
    aqStaticGroup.add(b1Post, b1Nozzle);

    // --- 5. BRANCH 2: B1 Utility Intake Riser at x = 6.6 (z = -6.84 -> -5.72, aligned with B1 Water Filtration Room!) ---
    const b2X = 6.6;
    const b2Y = getMainY(b2X); // ~1.286
    const b2DropZ = -5.72; // sits cleanly in the north alpine rim strip (north of house wall -5.4 & plinth -5.66!)

    const b2Header = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.38, 0.3, 0.28, 1, 0.03), steelHex),
      this.metalVertexMat
    );
    b2Header.position.set(b2X, b2Y + 0.02, aqZ + 0.22);

    // Horizontal brushed-steel intake feed pipe spanning over the north blast wall to riser elbow
    const b2HorizLen = Math.abs(b2DropZ - (aqZ + 0.2));
    const b2HorizPipe = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.085, 0.085, b2HorizLen, 10), steelHex),
      this.metalVertexMat
    );
    b2HorizPipe.rotation.x = Math.PI * 0.5;
    b2HorizPipe.position.set(b2X, b2Y + 0.02, (aqZ + 0.2 + b2DropZ) * 0.5);

    const b2Elbow = new THREE.Mesh(
      paintGeometry(new THREE.SphereGeometry(0.11, 8, 6), brassHex),
      this.metalVertexMat
    );
    b2Elbow.position.set(b2X, b2Y + 0.02, b2DropZ);

    // Upper & lower brushed-steel riser sections framing the central glowing cyan sight-glass window
    const b2UpperPipe = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.082, 0.082, 0.36, 10), steelHex),
      this.metalVertexMat
    );
    b2UpperPipe.position.set(b2X, b2Y - 0.16, b2DropZ);
    const b2LowerPipe = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.088, 0.095, 0.56, 10), steelHex),
      this.metalVertexMat
    );
    b2LowerPipe.position.set(b2X, 0.14, b2DropZ);
    const b2FlangeTop = new THREE.Mesh(
      paintGeometry(new THREE.CylinderGeometry(0.125, 0.125, 0.06, 10), brassHex),
      this.metalVertexMat
    );
    b2FlangeTop.position.set(b2X, 0.94, b2DropZ);
    const b2FlangeBot = b2FlangeTop.clone();
    b2FlangeBot.position.y = 0.42;
    const b2BaseCollar = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.42, 0.16, 0.42, 1, 0.03), bluestoneDark),
      this.graniteVertexMat
    );
    b2BaseCollar.position.set(b2X, -0.04, b2DropZ);
    aqStaticGroup.add(b2Header, b2HorizPipe, b2Elbow, b2UpperPipe, b2LowerPipe, b2FlangeTop, b2FlangeBot, b2BaseCollar);

    setShadowFlags(aqStaticGroup, false, true);
    parent.add(aqStaticGroup);

    // --- 6. DYNAMIC ANIMATED FLOWING TURQUOISE WATER RIBBONS (userData.noMerge = true, 2-3 draw calls total!) ---
    const waterDynamicGroup = new THREE.Group();
    waterDynamicGroup.name = 'NorthCliffAqueductDynamicWater';
    waterDynamicGroup.userData.noMerge = true;

    const rPos: number[] = [];
    const rNorm: number[] = [];
    const rUv: number[] = [];
    const rCol: number[] = [];
    const rIdx: number[] = [];
    const waterTint = new THREE.Color(0xffffff);

    const appendRibbonStrip = (pts: THREE.Vector3[], width: number, uvScale = 2.2) => {
      const baseVertex = rPos.length / 3;
      let accDist = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i > 0) accDist += p.distanceTo(pts[i - 1]);
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const tang = new THREE.Vector3().subVectors(next, prev);
        const horiz = new THREE.Vector3(tang.x, 0, tang.z);
        if (horiz.lengthSq() < 1e-5) horiz.set(1, 0, 0);
        horiz.normalize();
        const side = new THREE.Vector3().crossVectors(horiz, upVec).normalize();
        const halfW = width * 0.5;
        const left = p.clone().addScaledVector(side, -halfW);
        const right = p.clone().addScaledVector(side, halfW);
        rPos.push(left.x, left.y, left.z, right.x, right.y, right.z);

        const segTang = tang.lengthSq() > 1e-6 ? tang.clone().normalize() : new THREE.Vector3(1, 0, 0);
        const norm = new THREE.Vector3().crossVectors(side, segTang).normalize();
        if (norm.y < 0) norm.negate();
        rNorm.push(norm.x, norm.y, norm.z, norm.x, norm.y, norm.z);

        // Decreasing V downstream so positive offset.y scrolls water strictly from NW waterfall -> Back Yard pond!
        const vCoord = -accDist / uvScale;
        rUv.push(0, vCoord, 1, vCoord);
        rCol.push(waterTint.r, waterTint.g, waterTint.b, waterTint.r, waterTint.g, waterTint.b);

        if (i < pts.length - 1) {
          const b = baseVertex + i * 2;
          rIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
    };

    // Strip A: Feeder side-cascade arcing off the high NW waterfall right into the catch basin
    const feederPts: THREE.Vector3[] = [];
    const fTop = new THREE.Vector3(-22.75, 2.02, -13.65);
    const fBot = new THREE.Vector3(-22.4, 1.59, -11.78);
    for (let s = 0; s <= 6; s++) {
      const u = s / 6;
      feederPts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(fTop.x, fBot.x, u),
          THREE.MathUtils.lerp(fTop.y, fBot.y, Math.pow(u, 1.25)),
          THREE.MathUtils.lerp(fTop.z, fBot.z, u)
        )
      );
    }
    appendRibbonStrip(feederPts, 0.54, 1.8);

    // Strip B: Intake catch basin + NW curved trestle + full North-Cliff straight run + NE culvert turn
    const fullMainPts: THREE.Vector3[] = [new THREE.Vector3(-22.4, 1.59, -11.95)];
    for (const p of nwSamples) {
      fullMainPts.push(new THREE.Vector3(p.x, p.y + 0.11, p.z));
    }
    const straightSteps = 12;
    for (let i = 1; i <= straightSteps; i++) {
      const u = i / straightSteps;
      const sx = THREE.MathUtils.lerp(aqStartX, aqEndX, u);
      fullMainPts.push(new THREE.Vector3(sx, getMainY(sx) + 0.11, aqZ));
    }
    appendRibbonStrip(fullMainPts, 0.34, 2.2);

    // Strip C: NE Elbow turn south across north blast wall into Back Yard Stone Arch Culvert
    appendRibbonStrip(
      [
        new THREE.Vector3(aqEndX, elbowY + 0.11, aqZ),
        new THREE.Vector3(aqEndX, elbowY + 0.08, -6.54),
        new THREE.Vector3(aqEndX, elbowY + 0.05, -6.24),
      ],
      0.3,
      1.6
    );

    // Strip D: Branch 1 irrigation trough ribbon flowing south into Front Yard Rain Barrel
    appendRibbonStrip(
      [
        new THREE.Vector3(b1X, b1Y + 0.04, aqZ + 0.16),
        new THREE.Vector3(b1X, (b1Y + 1.09) * 0.5 + 0.02, (aqZ + 0.16 - 4.45) * 0.5),
        new THREE.Vector3(b1X, 1.11, -4.45),
      ],
      0.14,
      1.4
    );

    const aqRibbonGeo = new THREE.BufferGeometry();
    aqRibbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
    aqRibbonGeo.setAttribute('normal', new THREE.Float32BufferAttribute(rNorm, 3));
    aqRibbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
    aqRibbonGeo.setAttribute('color', new THREE.Float32BufferAttribute(rCol, 3));
    aqRibbonGeo.setIndex(rIdx);

    const aqRibbonMesh = new THREE.Mesh(aqRibbonGeo, this.aqueductWaterMat);
    aqRibbonMesh.castShadow = false;
    aqRibbonMesh.receiveShadow = false;
    aqRibbonMesh.userData.noMerge = true;
    waterDynamicGroup.add(aqRibbonMesh);

    // Branch 1 vertical pouring trickle into Front Yard Rain Barrel (-10.82, 0.80..1.02, -4.45)
    const barrelPourGeo = paintGeometry(new THREE.CylinderGeometry(0.026, 0.036, 0.28, 7), 0xdffbff);
    const barrelPourMesh = new THREE.Mesh(barrelPourGeo, this.aqueductWaterMat);
    barrelPourMesh.position.set(b1X, 0.9, -4.45);
    barrelPourMesh.castShadow = false;
    barrelPourMesh.receiveShadow = false;
    barrelPourMesh.userData.noMerge = true;
    this.aqueductBranchFlowMesh = barrelPourMesh;
    waterDynamicGroup.add(barrelPourMesh);

    // Branch 2 glowing cyan water sight-glass window on the vertical B1 intake riser (ZERO PointLights!)
    const b2SightMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.48, 10), this.aqueductSightMat);
    b2SightMesh.position.set(b2X, 0.68, b2DropZ);
    b2SightMesh.castShadow = false;
    b2SightMesh.receiveShadow = false;
    b2SightMesh.userData.noMerge = true;
    waterDynamicGroup.add(b2SightMesh);

    parent.add(waterDynamicGroup);
    this.applyAqueductVisualState();
  }

  private applyAqueductVisualState(): void {
    if (!this.aqueductWaterMat || !this.aqueductSightMat) return;
    if (this.springSluiceOpen) {
      this.aqueductWaterMat.color.copy(this.aqueductWeatherColor);
      this.aqueductWaterMat.emissive.copy(this.aqueductWeatherEmissive);
      this.aqueductWaterMat.emissiveIntensity =
        this.aqueductWeatherEmissiveBase + (this.springSluiceMaintained ? 0.14 : 0.04);
      this.aqueductWaterMat.opacity = this.springSluiceMaintained ? 0.96 : 0.88;

      this.aqueductSightMat.color.setHex(this.springSluiceMaintained ? 0xb8fcff : 0x92eef8);
      this.aqueductSightMat.emissive.setHex(this.springSluiceMaintained ? 0x4ae0f5 : 0x35b8cf);
      this.aqueductSightMat.emissiveIntensity = this.springSluiceMaintained ? 0.6 : 0.4;
      this.aqueductSightMat.opacity = 0.9;
    } else {
      this.aqueductWaterMat.color.setHex(0x6d8794);
      this.aqueductWaterMat.emissive.setHex(0x162b34);
      this.aqueductWaterMat.emissiveIntensity = 0.04;
      this.aqueductWaterMat.opacity = 0.26;

      this.aqueductSightMat.color.setHex(0x526570);
      this.aqueductSightMat.emissive.setHex(0x1a2830);
      this.aqueductSightMat.emissiveIntensity = 0.06;
      this.aqueductSightMat.opacity = 0.45;
    }
    if (this.aqueductBranchFlowMesh) {
      this.aqueductBranchFlowMesh.visible = this.springSluiceOpen;
    }
  }

  public setSpringSluiceFlow(open: boolean, maintained: boolean): void {
    this.springSluiceOpen = open;
    this.springSluiceMaintained = maintained;
    this.applyAqueductVisualState();
  }

  // ============================================================================
  // 5. MULTI-HAIRPIN SWITCHBACK ROAD, ARCH BRIDGE, DISTANT VALLEY TOWN & FAR HILLS
  // ============================================================================
  private buildSwitchbackRoadAndValleyTown(
    parent: THREE.Group,
    pendingSnowMeshes: THREE.Mesh[],
    roadCurve: THREE.CatmullRomCurve3
  ): void {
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

    const upVec = new THREE.Vector3(0, 1, 0);

    // --- A. Multi-Hairpin S-Curve Switchback Road (West Gate Apron -> 4 Hairpins -> Arch Bridge -> Checkpoint -> Valley Town!) ---
    const apron = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(2.4, 0.16, 2.8, 1, 0.04), 0x646e7a),
      this.matteVertexMat
    );
    apron.position.set(-19.55, -0.125, 4.45);
    apron.rotation.y = 0.2;
    worldGroup.add(apron);

    const bridgeCenter = new THREE.Vector3(-28.8, -7.4, -1.2);
    const archwayCenter = new THREE.Vector3(-35.8, -13.45, -10.4);
    const segCount = 72;
    const curvePts = roadCurve.getSpacedPoints(segCount);

    // Find exact closest curve indices for Stone Arch Bridge & Checkpoint Archway alignment
    let bridgeIdx = 0;
    let bestBridgeDist = Infinity;
    let archIdx = 0;
    let bestArchDist = Infinity;
    for (let i = 0; i <= segCount; i++) {
      const bd = Math.hypot(curvePts[i].x - bridgeCenter.x, curvePts[i].z - bridgeCenter.z);
      if (bd < bestBridgeDist) {
        bestBridgeDist = bd;
        bridgeIdx = i;
      }
      const ad = Math.hypot(curvePts[i].x - archwayCenter.x, curvePts[i].z - archwayCenter.z);
      if (ad < bestArchDist) {
        bestArchDist = ad;
        archIdx = i;
      }
    }

    // Build ONE continuous sloped battered warm-sandstone retaining-wall curtain (strictly <= p.y - 0.12, ZERO zebra pokethrough!)
    {
      const wallBot = -14.15;
      const wallPositions: number[] = [];
      const wallNormals: number[] = [];
      const wallUvs: number[] = [];
      const wallColors: number[] = [];
      const tmpColor = new THREE.Color();

      const sideRightAt: THREE.Vector3[] = [];
      const cumDistAt: number[] = [0];
      for (let i = 0; i <= segCount; i++) {
        if (i > 0) cumDistAt.push(cumDistAt[i - 1] + curvePts[i].distanceTo(curvePts[i - 1]));
        const pPrev = curvePts[Math.max(0, i - 1)];
        const pNext = curvePts[Math.min(segCount, i + 1)];
        const tanH = new THREE.Vector3(pNext.x - pPrev.x, 0, pNext.z - pPrev.z);
        if (tanH.lengthSq() < 1e-5) tanH.set(0, 0, 1);
        tanH.normalize();
        sideRightAt.push(new THREE.Vector3().crossVectors(tanH, upVec).normalize());
      }

      const pushTri = (
        a: THREE.Vector3,
        b: THREE.Vector3,
        c: THREE.Vector3,
        ua: number,
        va: number,
        ub: number,
        vb: number,
        uc: number,
        vc: number,
        col: THREE.Color
      ) => {
        const e1 = new THREE.Vector3().subVectors(b, a);
        const e2 = new THREE.Vector3().subVectors(c, a);
        const n = new THREE.Vector3().crossVectors(e1, e2);
        if (n.lengthSq() < 1e-8) return;
        n.normalize();
        wallPositions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        wallNormals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);
        wallUvs.push(ua, va, ub, vb, uc, vc);
        wallColors.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
      };

      const pushQuad = (
        a: THREE.Vector3,
        b: THREE.Vector3,
        c: THREE.Vector3,
        d: THREE.Vector3,
        u0: number,
        vTop0: number,
        u1: number,
        vTop1: number,
        vBot: number,
        col: THREE.Color
      ) => {
        pushTri(a, b, c, u0, vTop0, u1, vTop1, u0, vBot, col);
        pushTri(b, d, c, u1, vTop1, u1, vBot, u0, vBot, col);
      };

      const hasWallSeg = new Array<boolean>(segCount).fill(false);
      for (let i = 0; i < segCount; i++) {
        const mid = new THREE.Vector3().addVectors(curvePts[i], curvePts[i + 1]).multiplyScalar(0.5);
        const onBridgeSpan = Math.hypot(mid.x - bridgeCenter.x, mid.z - bridgeCenter.z) < 1.55;
        hasWallSeg[i] = !onBridgeSpan && mid.y > -13.36;
      }

      const cornerPair = (idx: number) => {
        const t = idx / segCount;
        const p = curvePts[idx];
        const s = sideRightAt[idx];
        const halfTop = THREE.MathUtils.lerp(1.56, 0.92, t) * 0.455;
        const halfBot = halfTop + 0.14;
        const yTop = p.y - 0.125;
        return {
          tl: new THREE.Vector3(p.x - s.x * halfTop, yTop, p.z - s.z * halfTop),
          tr: new THREE.Vector3(p.x + s.x * halfTop, yTop, p.z + s.z * halfTop),
          bl: new THREE.Vector3(p.x - s.x * halfBot, wallBot, p.z - s.z * halfBot),
          br: new THREE.Vector3(p.x + s.x * halfBot, wallBot, p.z + s.z * halfBot),
          yTop,
        };
      };

      const vBot = wallBot / 3.2;
      for (let i = 0; i < segCount; i++) {
        if (!hasWallSeg[i]) continue;
        const t = (i + 0.5) / segCount;
        const aerial = THREE.MathUtils.smoothstep(t, 0.3, 1.0) * 0.26;
        tmpColor.setHex(applyAerialTint(0xdab68e, aerial));

        const c0 = cornerPair(i);
        const c1 = cornerPair(i + 1);
        const u0 = cumDistAt[i] / 3.2;
        const u1 = cumDistAt[i + 1] / 3.2;
        const vt0 = c0.yTop / 3.2;
        const vt1 = c1.yTop / 3.2;

        // Outward Left battered wall face (-side)
        pushQuad(c0.tl, c1.tl, c0.bl, c1.bl, u0, vt0, u1, vt1, vBot, tmpColor);
        // Outward Right battered wall face (+side)
        pushQuad(c1.tr, c0.tr, c1.br, c0.br, u1, vt1, u0, vt0, vBot, tmpColor);
        // End caps wherever a wall run starts or ends (e.g. beside Stone Arch Bridge abutments!)
        if (i === 0 || !hasWallSeg[i - 1]) {
          pushQuad(c0.tr, c0.tl, c0.br, c0.bl, 0, vt0, 0.5, vt0, vBot, tmpColor);
        }
        if (i === segCount - 1 || !hasWallSeg[i + 1]) {
          pushQuad(c1.tl, c1.tr, c1.bl, c1.br, 0, vt1, 0.5, vt1, vBot, tmpColor);
        }
      }

      if (wallPositions.length > 0) {
        const wallGeo = new THREE.BufferGeometry();
        wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
        wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNormals, 3));
        wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUvs, 2));
        wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallColors, 3));
        worldGroup.add(new THREE.Mesh(wallGeo, this.graniteVertexMat));
      }
    }

    // Separate guardrail spans on outer cliff edges so rails stay crisp around every hairpin without crossing!
    const railSpans: THREE.Vector3[][] = [[], [], [], []];
    const guardrailPostGeo = paintGeometry(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 5), 0xc2d0de);

    for (let i = 0; i < segCount; i++) {
      const t = (i + 0.5) / segCount;
      const p0 = curvePts[i];
      const p1 = curvePts[i + 1];
      const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const segVec = new THREE.Vector3().subVectors(p1, p0);
      const segLen = segVec.length();
      const horizLen = Math.hypot(segVec.x, segVec.z);
      const yaw = Math.atan2(segVec.x, segVec.z);
      const pitch = -Math.atan2(segVec.y, Math.max(0.001, horizLen));

      // Forced-perspective road width narrowing smoothly from 1.56m at summit -> 0.92m at valley!
      const roadW = THREE.MathUtils.lerp(1.56, 0.92, t);
      const aerial = THREE.MathUtils.smoothstep(t, 0.3, 1.0) * 0.26;

      // Sloped asphalt road slab + crisp light curbs + dashed butter-yellow centerline
      const slabHolder = new THREE.Group();
      slabHolder.position.copy(mid);
      slabHolder.rotation.order = 'YXZ';
      slabHolder.rotation.y = yaw;
      slabHolder.rotation.x = pitch;

      const asphaltColor = applyAerialTint(0x646e7a, aerial);
      const deck = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(roadW, 0.13, segLen + 0.2, 1, 0.022), asphaltColor),
        this.matteVertexMat
      );
      deck.position.y = -0.05;
      slabHolder.add(deck);

      // Subtle concrete edge curbs
      const curbColor = applyAerialTint(0xd8d2c6, aerial);
      for (const sideSign of [-1, 1]) {
        const curb = new THREE.Mesh(
          paintGeometry(new THREE.BoxGeometry(0.08 * (roadW / 1.56), 0.045, segLen + 0.16), curbColor),
          this.matteVertexMat
        );
        curb.position.set(sideSign * (roadW * 0.47), 0.022, 0);
        slabHolder.add(curb);
      }

      // Dashed butter-yellow centerline markings scaling proportionally with road width
      if (i % 2 === 0) {
        const dash = new THREE.Mesh(
          paintGeometry(
            new THREE.BoxGeometry(0.088 * (roadW / 1.56), 0.016, segLen * 0.6),
            applyAerialTint(0xf2c64b, aerial * 0.7)
          ),
          this.matteVertexMat
        );
        dash.position.y = 0.024;
        slabHolder.add(dash);
      }

      worldGroup.add(slabHolder);

      // Outer cliff-edge silver guardrails (broken cleanly at bridge & hairpin inflection points)
      const tanH = new THREE.Vector3(segVec.x, 0, segVec.z).normalize();
      const sideRight = new THREE.Vector3().crossVectors(tanH, upVec).normalize();
      let spanIdx = -1;
      let sideSign = -1;
      if (t >= 0.02 && i < bridgeIdx - 2) {
        spanIdx = 0; // Apron -> Hairpin 1 -> West Traverse -> Ridge -> Bridge approach (outer south/west edge!)
        sideSign = -1;
      } else if (i > bridgeIdx + 2 && t <= 0.63) {
        spanIdx = 1; // Bridge exit -> Hairpin 2 outer bend -> Hairpin 3 climb
        sideSign = -1;
      } else if (t >= 0.66 && t <= 0.77) {
        spanIdx = 2; // Hairpin 3 outer bend overlooking canyon gorge
        sideSign = 1;
      } else if (t >= 0.79 && t <= 0.91) {
        spanIdx = 3; // Hairpin 4 outer bend descending toward valley archway
        sideSign = -1;
      }

      if (spanIdx >= 0) {
        const railScale = THREE.MathUtils.lerp(1.0, 0.56, t);
        const railAnchor = mid.clone().addScaledVector(sideRight, sideSign * roadW * 0.46);
        railAnchor.y += 0.22 * railScale;
        railSpans[spanIdx].push(railAnchor);

        if (i % 3 === 0) {
          const post = new THREE.Mesh(guardrailPostGeo, this.metalVertexMat);
          post.position.set(railAnchor.x, mid.y + 0.13 * railScale, railAnchor.z);
          post.scale.setScalar(railScale);
          worldGroup.add(post);
        }
      }
    }

    // Continuous sleek silver metal guardrail ribbons along each outer cliff span
    railSpans.forEach((pts, idx) => {
      if (pts.length < 2) return;
      const railCurve = new THREE.CatmullRomCurve3(pts);
      const rScale = idx === 0 ? 0.032 : idx === 1 ? 0.026 : 0.022;
      const aerial = idx * 0.06;
      const railTube = new THREE.Mesh(
        paintGeometry(
          new THREE.TubeGeometry(railCurve, Math.max(10, pts.length * 2), rScale, 5, false),
          applyAerialTint(0xc8d6e4, aerial)
        ),
        this.metalVertexMat
      );
      worldGroup.add(railTube);
    });

    // --- A2. Sculpted Stone Arch Bridge at (-28.8, -7.4, -1.2) spanning the cascading gorge stream! ---
    {
      const bPt = curvePts[bridgeIdx];
      const bPrev = curvePts[Math.max(0, bridgeIdx - 1)];
      const bNext = curvePts[Math.min(segCount, bridgeIdx + 1)];
      const bTan = new THREE.Vector3().subVectors(bNext, bPrev);
      const bYaw = Math.atan2(bTan.x, bTan.z);
      const bGroup = new THREE.Group();
      bGroup.position.set(bPt.x, bPt.y, bPt.z);
      bGroup.rotation.y = bYaw;

      const bridgeAerial = 0.12;
      const stoneLight = applyAerialTint(0xebd4b4, bridgeAerial);
      const stoneMid = applyAerialTint(0xd4b28a, bridgeAerial);
      const stoneTrim = applyAerialTint(0xb5916a, bridgeAerial);
      const bW = 1.38;

      // Twin battered sandstone abutments rooted firmly down to gorge bedrock (y = -10.6 -> local -3.2)
      for (const az of [-1.58, 1.58]) {
        const abutment = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(bW + 0.24, 3.15, 0.88, 1, 0.06), stoneMid),
          this.graniteVertexMat
        );
        abutment.position.set(0, -1.68, az);
        bGroup.add(abutment);
      }

      // 9-segment curved semicircular stone masonry arch barrel & raised keystone voussoirs (open 1.8m clearance!)
      const archRad = 1.24;
      const archSteps = 9;
      for (let s = 0; s < archSteps; s++) {
        const a = Math.PI * (0.08 + (s / (archSteps - 1)) * 0.84);
        const vz = Math.cos(a) * archRad;
        const vy = -1.72 + Math.sin(a) * archRad;
        const isKeystone = s === Math.floor(archSteps * 0.5);
        const voussoir = new THREE.Mesh(
          paintGeometry(
            optimizeRoundedBox(bW + (isKeystone ? 0.14 : 0.04), isKeystone ? 0.34 : 0.26, 0.44, 1, 0.03),
            isKeystone ? stoneLight : stoneMid
          ),
          this.graniteVertexMat
        );
        voussoir.position.set(0, vy, vz);
        voussoir.rotation.x = a - Math.PI * 0.5;
        bGroup.add(voussoir);

        // Spandrel wall fill connecting arch ring smoothly up to bridge road deck
        const fillH = Math.max(0.12, -0.1 - vy);
        const spandrel = new THREE.Mesh(
          paintGeometry(new THREE.BoxGeometry(bW - 0.06, fillH, 0.36), stoneTrim),
          this.graniteVertexMat
        );
        spandrel.position.set(0, vy + fillH * 0.5, vz);
        bGroup.add(spandrel);
      }

      // Sculpted stone side parapets, coping caps & 4 cozy warm bridge lanterns
      for (const sx of [-1, 1]) {
        const parapet = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.16, 0.34, 3.25, 1, 0.03), stoneLight),
          this.graniteVertexMat
        );
        parapet.position.set(sx * (bW * 0.52), 0.16, 0);
        const coping = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.22, 0.07, 3.35, 1, 0.02), stoneTrim),
          this.graniteVertexMat
        );
        coping.position.set(sx * (bW * 0.52), 0.35, 0);
        bGroup.add(parapet, coping);

        for (const pz of [-1.52, 1.52]) {
          const post = new THREE.Mesh(
            paintGeometry(optimizeRoundedBox(0.24, 0.46, 0.24, 1, 0.03), stoneLight),
            this.graniteVertexMat
          );
          post.position.set(sx * (bW * 0.52), 0.22, pz);
          const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 5), this.roadLampMat);
          lantern.position.set(sx * (bW * 0.52), 0.51, pz);
          bGroup.add(post, lantern);
        }
      }

      worldGroup.add(bGroup);
    }

    // --- A3. Stone Foothill Checkpoint Archway at (-35.8, -13.45, -10.4) welcoming travelers into Valley Town! ---
    {
      const aPt = curvePts[archIdx];
      const aPrev = curvePts[Math.max(0, archIdx - 1)];
      const aNext = curvePts[Math.min(segCount, archIdx + 1)];
      const aTan = new THREE.Vector3().subVectors(aNext, aPrev);
      const aYaw = Math.atan2(aTan.x, aTan.z);

      const archGroup = new THREE.Group();
      archGroup.position.set(aPt.x, aPt.y, aPt.z);
      archGroup.rotation.y = aYaw;

      const archAerial = 0.24;
      const pierStone = applyAerialTint(0xe8d0ae, archAerial);
      const trimStone = applyAerialTint(0xc8a47c, archAerial);
      const roofTile = applyAerialTint(0xc47358, archAerial);

      for (const sx of [-1, 1]) {
        const base = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.42, 0.24, 0.44, 1, 0.03), trimStone),
          this.graniteVertexMat
        );
        base.position.set(sx * 0.68, 0.12, 0);
        const pier = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.32, 0.98, 0.34, 1, 0.03), pierStone),
          this.graniteVertexMat
        );
        pier.position.set(sx * 0.68, 0.66, 0);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.052, 6, 5), this.roadLampMat);
        lamp.position.set(sx * 0.68, 1.24, 0.16);
        archGroup.add(base, pier, lamp);
      }

      // Curved stone arch spanning overhead across the valley entrance road
      const spanSteps = 7;
      for (let s = 0; s < spanSteps; s++) {
        const ang = Math.PI * (0.08 + (s / (spanSteps - 1)) * 0.84);
        const vx = Math.cos(ang) * 0.66;
        const vy = 0.96 + Math.sin(ang) * 0.48;
        const seg = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.28, 0.22, 0.34, 1, 0.025), s === 3 ? pierStone : trimStone),
          this.graniteVertexMat
        );
        seg.position.set(vx, vy, 0);
        seg.rotation.z = ang - Math.PI * 0.5;
        archGroup.add(seg);
      }

      // Cozy terracotta clay pediment cap & town plaque beam
      const pediment = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.82, 0.14, 0.44, 1, 0.03), roofTile),
        this.matteVertexMat
      );
      pediment.position.set(0, 1.54, 0);
      const archSnow = new THREE.Mesh(optimizeRoundedBox(1.76, 0.06, 0.38, 1, 0.02), this.snowMat);
      archSnow.position.set(0, 1.63, 0);
      archSnow.userData.noMerge = true;
      pendingSnowMeshes.push(archSnow);
      archGroup.add(pediment, archSnow);

      worldGroup.add(archGroup);
    }

    // --- A4. Tiny Convex Safety Curve Mirrors & Chevron Warning Signs at Hairpins 1, 2, 3 & 4! ---
    const hairpinMirrors: [number, number, number, number, number, number][] = [
      // [x, y, z, yawToRoad, scale, aerial]
      [-17.25, -1.92, 9.65, -2.4, 0.96, 0.04], // Hairpin 1
      [-34.65, -9.42, 2.35, 0.65, 0.58, 0.16], // Hairpin 2
      [-31.1, -11.22, -5.35, -2.6, 0.46, 0.18], // Hairpin 3
      [-37.1, -12.72, -3.75, 0.72, 0.38, 0.22], // Hairpin 4
    ];
    for (const [mx, my, mz, myaw, mScale, aerial] of hairpinMirrors) {
      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.rotation.y = myaw;
      mg.scale.setScalar(mScale);

      const post = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.024, 0.028, 0.92, 6), applyAerialTint(0xd8e0e8, aerial)),
        this.metalVertexMat
      );
      post.position.y = 0.46;
      const rim = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 10), applyAerialTint(0xe87434, aerial)),
        this.matteVertexMat
      );
      rim.rotation.x = Math.PI * 0.5;
      rim.position.set(0, 0.88, 0.02);
      const lens = new THREE.Mesh(
        paintGeometry(new THREE.SphereGeometry(0.15, 8, 6), applyAerialTint(0xd8f0fa, aerial)),
        this.metalVertexMat
      );
      lens.scale.set(1, 1, 0.35);
      lens.position.set(0, 0.88, 0.045);

      // Tiny yellow chevron sign plate perched cleanly beside the curve mirror
      const chevron = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(0.24, 0.24, 0.035), applyAerialTint(0xf4c842, aerial)),
        this.matteVertexMat
      );
      chevron.position.set(0.22, 0.56, 0);
      mg.add(post, rim, lens, chevron);
      worldGroup.add(mg);
    }

    // --- A5. Forced-Perspective Diminishing Roadside Streetlamps (1.0x -> 0.72x -> 0.50x -> 0.34x -> 0.26x!) ---
    const lampSpecs: [number, number, number][] = [
      // [curveFrac, scale, sideSign (-1 = outer left, +1 = outer right)]
      [0.11, 1.0, -1],
      [0.31, 0.72, -1],
      [0.54, 0.5, -1],
      [0.72, 0.34, 1],
      [0.88, 0.26, -1],
    ];
    const lampPoleGeo = paintGeometry(new THREE.CylinderGeometry(0.028, 0.038, 1.05, 6), 0x293340);
    const lampArmGeo = paintGeometry(new THREE.BoxGeometry(0.055, 0.05, 0.28), 0x293340);
    const lampGlobeGeo = new THREE.SphereGeometry(0.088, 7, 6);
    for (const [frac, lScale, sideSign] of lampSpecs) {
      const pt = roadCurve.getPointAt(frac);
      const tan = roadCurve.getTangentAt(frac);
      const tanH = new THREE.Vector3(tan.x, 0, tan.z).normalize();
      const sideOut = new THREE.Vector3().crossVectors(tanH, upVec).normalize().multiplyScalar(sideSign);
      const roadW = THREE.MathUtils.lerp(1.56, 0.92, frac);
      const lp = pt.clone().addScaledVector(sideOut, roadW * 0.54);

      const lamp = new THREE.Group();
      lamp.position.set(lp.x, pt.y, lp.z);
      lamp.scale.setScalar(lScale);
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

    // --- B. Distant Miniature Crossroads Valley Town (y = -13.5, centered near (-41.0, -13.5, -14.0), rotated ~18°!) ---
    const valleyY = -13.5;
    const townAerial = 0.27;
    const tintTown = (hex: number, extra = 0) => applyAerialTint(hex, townAerial + extra);

    const townGroup = new THREE.Group();
    townGroup.name = 'DistantValleyTown';
    townGroup.position.set(-39.8, valleyY, -14.0);
    townGroup.rotation.y = 0.314; // +18° aligning seamlessly with the diagonal valley corridor & river!

    // Compact rounded valley town plinth & sunlit meadow terrace (cleanly west of river & enclosing Pylon 4 depot!)
    const townPlinth = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(10.6, 0.44, 7.8, 1, 0.08), tintTown(0x8a867e)),
      this.matteVertexMat
    );
    townPlinth.position.set(0.45, -0.22, -0.35);
    const townGrassBed = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(10.3, 0.05, 7.5), tintTown(0xd6ecd0)),
      this.mossVertexMat
    );
    townGrassBed.position.set(0.45, 0.005, -0.35);
    townGroup.add(townPlinth, townGrassBed);

    // Blizzard snow blankets on valley town grass margins (cleanly below roads/sidewalks!)
    const townNorthSnow = new THREE.Mesh(new THREE.BoxGeometry(10.1, 0.03, 2.9), this.snowMat);
    townNorthSnow.position.set(0.45, 0.032, -2.55);
    townNorthSnow.userData.noMerge = true;
    const townSouthSnow = new THREE.Mesh(new THREE.BoxGeometry(10.1, 0.03, 2.3), this.snowMat);
    townSouthSnow.position.set(0.45, 0.032, 2.15);
    townSouthSnow.userData.noMerge = true;
    pendingSnowMeshes.push(townNorthSnow, townSouthSnow);
    townGroup.add(townNorthSnow, townSouthSnow);

    // Main Boulevard (running E-W through the crossroads at local z = 0)
    const mainStreet = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.06, 0.86), valleyRoadMat);
    mainStreet.position.set(0.45, 0.025, 0.0);
    townGroup.add(mainStreet);

    // Central North-South Cross-Street (local x = +0.55, meeting incoming switchback road at south mouth!)
    const crossRoadS = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(0.9, 0.062, 3.3), tintTown(0x66707c)),
      this.matteVertexMat
    );
    crossRoadS.position.set(0.55, 0.026, 2.05);
    const crossRoadN = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(0.9, 0.062, 3.8), tintTown(0x66707c)),
      this.matteVertexMat
    );
    crossRoadN.position.set(0.55, 0.026, -2.3);
    const crossHub = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(0.94, 0.014, 0.88), tintTown(0x606976)),
      this.matteVertexMat
    );
    crossHub.position.set(0.55, 0.056, 0.0);
    townGroup.add(crossRoadS, crossRoadN, crossHub);

    // Raised Town Sidewalks flanking Main Boulevard
    const sidewalkSpans: [number, number][] = [
      [-2.05, 4.25], // West block: lx ∈ [-4.175, +0.075]
      [3.12, 4.2], // East block: lx ∈ [+1.02, +5.22]
    ];
    for (const [sx, sw] of sidewalkSpans) {
      const nWalk = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(sw, 0.08, 0.28), tintTown(0xc0bab0)),
        this.matteVertexMat
      );
      nWalk.position.set(sx, 0.04, -0.57);
      const sWalk = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(sw, 0.08, 0.28), tintTown(0xc0bab0)),
        this.matteVertexMat
      );
      sWalk.position.set(sx, 0.04, 0.57);
      townGroup.add(nWalk, sWalk);
    }

    // Crisp miniature 4-way crossroads zebra crosswalks
    const zebraEWGeo = paintGeometry(new THREE.BoxGeometry(0.32, 0.012, 0.095), tintTown(0xe4ecf4, -0.06));
    for (const cx of [-0.15, 1.25]) {
      for (let s = 0; s < 4; s++) {
        const stripe = new THREE.Mesh(zebraEWGeo, this.matteVertexMat);
        stripe.position.set(cx, 0.06, -0.28 + s * 0.185);
        townGroup.add(stripe);
      }
    }
    const zebraNSGeo = paintGeometry(new THREE.BoxGeometry(0.095, 0.012, 0.28), tintTown(0xe4ecf4, -0.06));
    for (const cz of [-0.62, 0.62]) {
      for (let s = 0; s < 4; s++) {
        const stripe = new THREE.Mesh(zebraNSGeo, this.matteVertexMat);
        stripe.position.set(0.28 + s * 0.18, 0.064, cz);
        townGroup.add(stripe);
      }
    }

    // Helper for overhead festive lantern wire strings inside townGroup
    const lanternBeadGeo = new THREE.SphereGeometry(0.044, 6, 5);
    const lanternPalette = [valleyWarmAmberMat, valleyOrangeMarqueeMat, valleyCrimsonMat];
    const addTownCordSeg = (a: THREE.Vector3, b: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.01) return;
      const wire = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.008, 0.008, len, 4), tintTown(0x222a34)),
        this.matteVertexMat
      );
      wire.position.copy(a).addScaledVector(dir, 0.5);
      wire.quaternion.setFromUnitVectors(upVec, dir.normalize());
      townGroup.add(wire);
    };
    const addTownLanternString = (
      p1: THREE.Vector3,
      p2: THREE.Vector3,
      beadCount: number,
      sag: number,
      colorOffset = 0
    ) => {
      const midSag = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      midSag.y -= sag;
      addTownCordSeg(p1, midSag);
      addTownCordSeg(midSag, p2);
      for (let i = 1; i <= beadCount; i++) {
        const t = i / (beadCount + 1);
        const drop = Math.sin(t * Math.PI) * sag;
        const bead = new THREE.Mesh(lanternBeadGeo, lanternPalette[(i + colorOffset) % lanternPalette.length]);
        bead.position.set(
          THREE.MathUtils.lerp(p1.x, p2.x, t),
          THREE.MathUtils.lerp(p1.y, p2.y, t) - drop - 0.028,
          THREE.MathUtils.lerp(p1.z, p2.z, t)
        );
        townGroup.add(bead);
      }
    };

    // Festive Overhead Cross-Street Lantern Portals
    const portalPostGeo = paintGeometry(new THREE.CylinderGeometry(0.022, 0.028, 0.9, 6), tintTown(0x3a2e2a));
    for (const [pz, offset] of [
      [-0.78, 0],
      [0.82, 1],
    ] as [number, number][]) {
      const postL = new THREE.Mesh(portalPostGeo, this.matteVertexMat);
      postL.position.set(0.08, 0.48, pz);
      const postR = new THREE.Mesh(portalPostGeo, this.matteVertexMat);
      postR.position.set(1.02, 0.48, pz);
      townGroup.add(postL, postR);
      addTownLanternString(
        new THREE.Vector3(0.08, 0.9, pz),
        new THREE.Vector3(1.02, 0.9, pz),
        4,
        0.08,
        offset
      );
    }

    // --- C. ALL 7 Recognizable Miniature Landmarks at 0.62x of previous miniature scale (~0.27x real scale!) ---
    const bScale = 0.62;
    const landmarkBaseY = 0.04;
    const northRowZ = -1.32;
    const southRowZ = 1.36;

    // 1. Miniature Supermarket (lx = -2.95, northRowZ): orange-white awning, dual rooftop spinning AC fans & warm amber marquee!
    {
      const g = new THREE.Group();
      g.position.set(-2.95, landmarkBaseY, northRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.75, 1.48, 1.88, 1, 0.05), tintTown(0xf5efe2)),
        this.matteVertexMat
      );
      body.position.y = 0.74;
      const parapet = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.85, 0.2, 1.98, 1, 0.03), tintTown(0x6d7c8c)),
        this.matteVertexMat
      );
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

      const marqueeFrame = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.26, 0.34, 0.12), tintTown(0x354354)),
        this.matteVertexMat
      );
      marqueeFrame.position.set(0, 1.66, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.06), valleyOrangeMarqueeMat);
      marqueeFace.position.set(0, 1.66, 1.01);

      // Dual rooftop AC units with spinning fans (2 blades merged per rotor, preserved unmerged inside g!)
      const bladeMat = new THREE.MeshLambertMaterial({ color: tintTown(0xe2ecf5) });
      for (const [hx, hz] of [
        [-0.72, -0.34],
        [0.64, -0.4],
      ]) {
        const hBox = new THREE.Mesh(
          paintGeometry(new THREE.BoxGeometry(0.66, 0.28, 0.54), tintTown(0x9aa9ba)),
          this.metalVertexMat
        );
        hBox.position.set(hx, 1.74, hz);
        const ring = new THREE.Mesh(
          paintGeometry(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 8), tintTown(0x26303b)),
          this.metalVertexMat
        );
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
      townGroup.add(g);
    }

    // 2. Miniature 24H Pharmacy (lx = -1.05, northRowZ): mint-white clinic facade, turquoise windows & glowing green cross `+`!
    {
      const g = new THREE.Group();
      g.position.set(-1.05, landmarkBaseY, northRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.38, 1.44, 1.84, 1, 0.05), tintTown(0xedf9f4)),
        this.matteVertexMat
      );
      body.position.y = 0.72;
      const topTrim = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.48, 0.18, 1.92, 1, 0.03), tintTown(0x2ec486)),
        this.matteVertexMat
      );
      topTrim.position.y = 1.48;

      const canopy = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.26, 0.08, 0.4), tintTown(0xedf9f4)),
        this.matteVertexMat
      );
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
      const stand = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.045, 0.06, 0.36, 6), tintTown(0x2ec486)),
        this.matteVertexMat
      );
      stand.position.y = -0.36;
      const vBar = new THREE.Mesh(optimizeRoundedBox(0.2, 0.64, 0.13, 1, 0.03), this.pharmacyCrossMat);
      const hBar = new THREE.Mesh(optimizeRoundedBox(0.64, 0.2, 0.13, 1, 0.03), this.pharmacyCrossMat);
      crossGroup.add(stand, vBar, hBar);

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.09, 1.8), this.snowMat);
      snowCap.position.y = 1.59;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, topTrim, canopy, canopyLed, winL, winR, door, crossGroup, snowCap);
      townGroup.add(g);
    }

    // 3. Miniature Hardware Store (lx = +1.95, northRowZ): sloped corrugated bronze roof, orange marquee & hazard roller door!
    {
      const g = new THREE.Group();
      g.position.set(1.95, landmarkBaseY, northRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.58, 1.42, 1.86, 1, 0.05), tintTown(0xd6c4ae)),
        this.matteVertexMat
      );
      body.position.y = 0.71;

      const roofPivot = new THREE.Group();
      roofPivot.position.set(0, 1.56, 0);
      roofPivot.rotation.x = 0.12;
      const roofDeck = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.74, 0.11, 2.02), tintTown(0xc27a57)),
        this.metalVertexMat
      );
      roofPivot.add(roofDeck);
      const ribGeo = paintGeometry(new THREE.BoxGeometry(0.06, 0.055, 1.96), tintTown(0xd69370));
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

      const marqueeBox = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.14, 0.32, 0.12), tintTown(0x3b4450)),
        this.metalVertexMat
      );
      marqueeBox.position.set(0, 1.56, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.22, 0.06), valleyOrangeMarqueeMat);
      marqueeFace.position.set(0, 1.56, 1.01);

      const rollerDoor = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(0.96, 0.9, 0.08), tintTown(0x3b4450)),
        this.metalVertexMat
      );
      rollerDoor.position.set(0, 0.46, 0.92);
      const rollerHazard = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.16, 0.1), this.hazardMat);
      rollerHazard.position.set(0, 0.92, 0.94);
      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.06), valleyOrangeMarqueeMat);
      winL.position.set(-0.88, 0.62, 0.93);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.48, 0.06), valleyOrangeMarqueeMat);
      winR.position.set(0.88, 0.62, 0.93);

      g.add(body, roofPivot, marqueeBox, marqueeFace, rollerDoor, rollerHazard, winL, winR);
      townGroup.add(g);
    }

    // 4. Miniature Aurora Outdoor Solar Depot (lx = +3.85, northRowZ): arctic-blue showroom & slanted photovoltaic solar roof!
    {
      const g = new THREE.Group();
      g.position.set(3.85, landmarkBaseY, northRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.72, 1.44, 1.84, 1, 0.05), tintTown(0xe6eff5)),
        this.matteVertexMat
      );
      body.position.y = 0.72;
      const parapet = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.82, 0.18, 1.94, 1, 0.03), tintTown(0x5c7c94)),
        this.metalVertexMat
      );
      parapet.position.y = 1.5;

      const solarPivot = new THREE.Group();
      solarPivot.position.set(0, 1.72, -0.06);
      solarPivot.rotation.x = 0.22;

      const rackBase = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.44, 0.05, 1.3), tintTown(0x2d4354)),
        this.metalVertexMat
      );
      solarPivot.add(rackBase);

      const cellMatGeo = paintGeometry(new THREE.BoxGeometry(1.06, 0.045, 1.16), tintTown(0x164278));
      for (const sx of [-0.6, 0.6]) {
        const panel = new THREE.Mesh(cellMatGeo, this.metalVertexMat);
        panel.position.set(sx, 0.038, 0);
        solarPivot.add(panel);
      }
      const frameBarH = paintGeometry(new THREE.BoxGeometry(2.38, 0.025, 0.045), tintTown(0xb8d2e6));
      for (const fz of [-0.58, 0, 0.58]) {
        const bar = new THREE.Mesh(frameBarH, this.metalVertexMat);
        bar.position.set(0, 0.064, fz);
        solarPivot.add(bar);
      }
      const frameBarV = paintGeometry(new THREE.BoxGeometry(0.045, 0.025, 1.2), tintTown(0xb8d2e6));
      for (const fx of [-1.14, 0, 1.14]) {
        const bar = new THREE.Mesh(frameBarV, this.metalVertexMat);
        bar.position.set(fx, 0.064, 0);
        solarPivot.add(bar);
      }
      const solarLed = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.05, 0.065), valleyCyanMat);
      solarLed.position.set(0, 0.045, 0.65);
      solarPivot.add(solarLed);

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.075, 1.32), this.snowMat);
      snowCap.position.y = 0.095;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);
      solarPivot.add(snowCap);

      const legGeo = paintGeometry(new THREE.BoxGeometry(0.08, 0.28, 0.08), tintTown(0x263948));
      for (const lx of [-0.88, 0.88]) {
        const leg = new THREE.Mesh(legGeo, this.metalVertexMat);
        leg.position.set(lx, 1.66, -0.58);
        g.add(leg);
      }

      const canopy = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.46, 0.08, 0.4), tintTown(0x264152)),
        this.metalVertexMat
      );
      canopy.position.set(0, 1.04, 1.04);
      const canopyLed = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.042, 0.05), valleyCyanMat);
      canopyLed.position.set(0, 1.01, 1.22);

      const marqueeBox = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.2, 0.3, 0.12), tintTown(0x264152)),
        this.metalVertexMat
      );
      marqueeBox.position.set(0, 1.56, 0.96);
      const marqueeFace = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.2, 0.06), valleyCyanMat);
      marqueeFace.position.set(0, 1.56, 1.01);

      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyCyanMat);
      winL.position.set(-0.78, 0.56, 0.92);
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.06), valleyCyanMat);
      winR.position.set(0.78, 0.56, 0.92);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.76, 0.06), valleyWarmAmberMat);
      door.position.set(0, 0.42, 0.92);
      const westWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.72), valleyCyanMat);
      westWin.position.set(-1.36, 0.56, 0.24);

      g.add(body, parapet, solarPivot, canopy, canopyLed, marqueeBox, marqueeFace, winL, winR, door, westWin);
      townGroup.add(g);
    }

    // 5. Miniature Late-Night Snack Diner (lx = -2.95, southRowZ): crimson eaved roof & glowing red hanging lanterns!
    {
      const g = new THREE.Group();
      g.position.set(-2.95, landmarkBaseY, southRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.66, 1.22, 1.56, 1, 0.05), tintTown(0xf8efe2)),
        this.matteVertexMat
      );
      body.position.y = 0.61;
      const eaveTrim = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.84, 0.16, 1.78, 1, 0.03), tintTown(0xc45e58)),
        this.matteVertexMat
      );
      eaveTrim.position.y = 1.25;
      const roofCrown = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.56, 0.26, 1.42, 1, 0.06), tintTown(0xd9736b)),
        this.matteVertexMat
      );
      roofCrown.position.y = 1.44;
      const roofRidge = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.44, 0.08, 0.14), tintTown(0xa84844)),
        this.matteVertexMat
      );
      roofRidge.position.y = 1.6;

      const signFrame = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(1.96, 0.28, 0.12), tintTown(0x3b1e25)),
        this.matteVertexMat
      );
      signFrame.position.set(0, 1.74, -0.18);
      const signFront = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.2, 0.05), valleyCrimsonMat);
      signFront.position.set(0, 1.74, -0.23);
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.2, 0.05), valleyCrimsonMat);
      signBack.position.set(0, 1.74, -0.13);

      const miniLanternGeo = new THREE.SphereGeometry(0.08, 6, 5);
      for (let i = 0; i < 5; i++) {
        const nLantern = new THREE.Mesh(miniLanternGeo, valleyCrimsonMat);
        nLantern.position.set(-0.96 + i * 0.48, 1.1, -0.84);
        g.add(nLantern);
      }
      for (let i = 0; i < 4; i++) {
        const sLantern = new THREE.Mesh(miniLanternGeo, valleyCrimsonMat);
        sLantern.position.set(-0.78 + i * 0.52, 1.1, 0.84);
        g.add(sLantern);
      }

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

      const snowCap = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.085, 1.46), this.snowMat);
      snowCap.position.y = 1.59;
      snowCap.userData.noMerge = true;
      pendingSnowMeshes.push(snowCap);

      g.add(body, eaveTrim, roofCrown, roofRidge, signFrame, signFront, signBack, nWinL, nWinR, nDoor, sWinL, sWinR, snowCap);
      townGroup.add(g);
    }

    // 6. Miniature Orange Cat Pet Café (lx = -1.05, southRowZ): striped awning & iconic glowing rooftop cat ears!
    {
      const g = new THREE.Group();
      g.position.set(-1.05, landmarkBaseY, southRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.4, 1.22, 1.56, 1, 0.05), tintTown(0xfbf3e4)),
        this.matteVertexMat
      );
      body.position.y = 0.61;
      const roofParapet = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.52, 0.18, 1.66, 1, 0.04), tintTown(0xa37c58)),
        this.matteVertexMat
      );
      roofParapet.position.y = 1.28;

      const catSignGroup = new THREE.Group();
      catSignGroup.position.set(0, 1.54, 0.04);
      const headBoard = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.24, 0.34, 0.16, 1, 0.04), tintTown(0x4d3826)),
        this.matteVertexMat
      );
      const headGlowFront = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 0.05), valleyOrangeMarqueeMat);
      headGlowFront.position.z = -0.075;
      const headGlowBack = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 0.05), valleyOrangeMarqueeMat);
      headGlowBack.position.z = 0.075;
      catSignGroup.add(headBoard, headGlowFront, headGlowBack);

      const outerEarGeo = paintGeometry(new THREE.ConeGeometry(0.18, 0.34, 4), tintTown(0x5c4632));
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
      townGroup.add(g);
    }

    // 7. Miniature Home & Bath Living Boutique (lx = +1.95, southRowZ): lilac-ivory walls & glowing lavender skylight!
    {
      const g = new THREE.Group();
      g.position.set(1.95, landmarkBaseY, southRowZ);
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.6, 1.24, 1.56, 1, 0.05), tintTown(0xf6f0fb)),
        this.matteVertexMat
      );
      body.position.y = 0.62;
      const parapet = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(2.72, 0.18, 1.66, 1, 0.03), tintTown(0x8a79a8)),
        this.matteVertexMat
      );
      parapet.position.y = 1.3;

      const skyFrame = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.48, 0.16, 0.72, 1, 0.03), tintTown(0x372c4d)),
        this.matteVertexMat
      );
      skyFrame.position.set(0, 1.45, 0.14);
      const skyGlass = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.05, 0.58), valleyLavenderMat);
      skyGlass.position.set(0, 1.54, 0.14);

      const signFrame = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.06, 0.26, 0.12), tintTown(0x372c4d)),
        this.matteVertexMat
      );
      signFrame.position.set(0, 1.52, -0.66);
      const signFront = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.05), valleyLavenderMat);
      signFront.position.set(0, 1.52, -0.71);
      const signBack = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.05), valleyLavenderMat);
      signBack.position.set(0, 1.52, -0.61);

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

      const snowL = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 1.48), this.snowMat);
      snowL.position.set(-1.02, 1.41, 0);
      snowL.userData.noMerge = true;
      const snowR = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 1.48), this.snowMat);
      snowR.position.set(1.02, 1.41, 0);
      snowR.userData.noMerge = true;
      pendingSnowMeshes.push(snowL, snowR);

      g.add(body, parapet, skyFrame, skyGlass, signFrame, signFront, signBack, nWinL, nWinR, nDoor, wShowroom, sWinL, sWinR, snowL, snowR);
      townGroup.add(g);
    }

    // 8. Miniature South-East Open-Air Night-Market Plaza (lx = +3.95, lz = +1.38)
    {
      const plazaX = 3.95;
      const plazaZ = 1.38;
      const pg = new THREE.Group();
      pg.position.set(plazaX, 0.01, plazaZ);
      pg.scale.setScalar(bScale);

      const deck = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(3.18, 0.12, 1.88, 1, 0.03), tintTown(0xa89b91)),
        this.matteVertexMat
      );
      deck.position.y = 0.06;
      const court = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(2.92, 0.022, 1.62), tintTown(0xc7bab0)),
        this.matteVertexMat
      );
      court.position.y = 0.124;
      pg.add(deck, court);

      const stallPoleGeo = paintGeometry(new THREE.CylinderGeometry(0.022, 0.026, 0.94, 5), tintTown(0x3c2922));
      const buildMarketStall = (lx: number, lz: number, baseHex: number, awningHex: number, signMat: THREE.Material) => {
        const sg = new THREE.Group();
        sg.position.set(lx, 0.13, lz);

        const counter = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(0.96, 0.42, 0.62, 1, 0.03), tintTown(baseHex)),
          this.matteVertexMat
        );
        counter.position.y = 0.21;
        const glowGoods = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 0.42), valleyWarmAmberMat);
        glowGoods.position.set(0, 0.44, 0.03);

        for (const [px, pz] of [
          [-0.42, -0.24],
          [0.42, -0.24],
          [-0.42, 0.24],
          [0.42, 0.24],
        ]) {
          const pole = new THREE.Mesh(stallPoleGeo, this.matteVertexMat);
          pole.position.set(px, 0.47, pz);
          sg.add(pole);
        }

        const roofPivot = new THREE.Group();
        roofPivot.position.set(0, 0.96, 0);
        roofPivot.rotation.x = 0.14;
        const awning = new THREE.Mesh(
          paintGeometry(optimizeRoundedBox(1.12, 0.08, 0.8, 1, 0.02), tintTown(awningHex)),
          this.matteVertexMat
        );
        const awningSnow = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.74), this.snowMat);
        awningSnow.position.y = 0.065;
        awningSnow.userData.noMerge = true;
        pendingSnowMeshes.push(awningSnow);
        roofPivot.add(awning, awningSnow);

        const header = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.06), signMat);
        header.position.set(0, 0.84, 0.34);
        sg.add(counter, glowGoods, roofPivot, header);
        pg.add(sg);
      };

      buildMarketStall(-0.88, -0.2, 0x5c382c, 0xd6483a, valleyCrimsonMat);
      buildMarketStall(0.88, -0.2, 0x2f4659, 0x3ba4c7, valleyCyanMat);

      const tableTopGeo = paintGeometry(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 7), tintTown(0x8f6645));
      const tableLegGeo = paintGeometry(new THREE.CylinderGeometry(0.032, 0.045, 0.24, 5), tintTown(0x3b2c25));
      const tableLampGeo = new THREE.SphereGeometry(0.055, 6, 5);
      for (const [tx, tz] of [
        [-0.36, 0.42],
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

      const plazaPostGeo = paintGeometry(new THREE.CylinderGeometry(0.032, 0.044, 1.4, 6), tintTown(0x362822));
      for (const [px, pz] of [
        [-1.44, -0.78],
        [1.44, -0.78],
        [-1.44, 0.78],
        [1.44, 0.78],
      ]) {
        const post = new THREE.Mesh(plazaPostGeo, this.matteVertexMat);
        post.position.set(px, 0.74, pz);
        pg.add(post);
      }
      townGroup.add(pg);

      // Criss-crossing festive overhead lantern bead strings framing the plaza
      const cNW = new THREE.Vector3(plazaX - 1.44 * bScale, 1.42 * bScale, plazaZ - 0.78 * bScale);
      const cNE = new THREE.Vector3(plazaX + 1.44 * bScale, 1.42 * bScale, plazaZ - 0.78 * bScale);
      const cSW = new THREE.Vector3(plazaX - 1.44 * bScale, 1.42 * bScale, plazaZ + 0.78 * bScale);
      const cSE = new THREE.Vector3(plazaX + 1.44 * bScale, 1.42 * bScale, plazaZ + 0.78 * bScale);
      addTownLanternString(cNW, cSE, 5, 0.12, 0);
      addTownLanternString(cNE, cSW, 5, 0.12, 1);
    }

    // 9. Two Cozy Valley Cottages (North edge overlooking the winding river & distant hills!) + Pylon 4 Loading Shed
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
      g.scale.setScalar(bScale);

      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(opts.w, opts.h, opts.d, 1, 0.05), tintTown(opts.wallHex)),
        this.matteVertexMat
      );
      body.position.y = opts.h * 0.5;
      g.add(body);

      const roofRadius = Math.max(opts.w, opts.d) * 0.76;
      const roofH = 0.66;
      const roof = new THREE.Mesh(
        paintGeometry(new THREE.ConeGeometry(roofRadius, roofH, 4), tintTown(opts.roofHex)),
        this.matteVertexMat
      );
      roof.position.y = opts.h + roofH * 0.45;
      roof.rotation.y = Math.PI * 0.25;
      roof.scale.set(opts.w / Math.max(opts.w, opts.d), 1, opts.d / Math.max(opts.w, opts.d));
      g.add(roof);

      const chim = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(0.2, 0.36, 0.2), tintTown(opts.roofHex)),
        this.matteVertexMat
      );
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
      const winGeo = new THREE.BoxGeometry(0.32, 0.34, 0.05);
      for (const wx of [-0.42, 0.42]) {
        const win = new THREE.Mesh(winGeo, valleyWarmAmberMat);
        win.position.set(wx, 0.58, frontZ);
        g.add(win);
      }
      if (opts.hasCafeCanopy) {
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(opts.w * 0.86, 0.08, 0.42), miniAwningMat);
        canopy.position.set(0, 0.92, frontZ + 0.16);
        canopy.rotation.x = 0.26;
        g.add(canopy);
      }
      townGroup.add(g);
    };

    buildCozyHouse({ x: -2.05, z: -2.92, w: 2.15, h: 1.38, d: 1.66, wallHex: 0xa8d4c8, roofHex: 0xd9735b, hasCafeCanopy: true });
    buildCozyHouse({ x: 2.35, z: -2.92, w: 1.72, h: 1.18, d: 1.34, wallHex: 0xf4e8d2, roofHex: 0x738ca6, rotY: 0.12 });

    // Tiny wooden Valley Cableway Loading Shed tucked cleanly west of Pylon 4 (-0.52, +2.57)
    {
      const shed = new THREE.Group();
      shed.position.set(-1.55, landmarkBaseY, 2.58);
      shed.scale.setScalar(bScale);
      const deck = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.35, 0.14, 0.92, 1, 0.03), tintTown(0x9b724c)),
        this.matteVertexMat
      );
      deck.position.y = 0.07;
      const roof = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.42, 0.09, 0.96, 1, 0.02), tintTown(0xc46d54)),
        this.matteVertexMat
      );
      roof.position.set(0, 0.84, 0);
      roof.rotation.x = 0.12;
      const crate1 = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(0.32, 0.26, 0.28), tintTown(0xe8b954)),
        this.matteVertexMat
      );
      crate1.position.set(-0.24, 0.27, 0.05);
      const crate2 = new THREE.Mesh(
        paintGeometry(new THREE.BoxGeometry(0.28, 0.22, 0.26), tintTown(0x6bb87a)),
        this.matteVertexMat
      );
      crate2.position.set(0.22, 0.25, -0.04);
      shed.add(deck, roof, crate1, crate2);
      townGroup.add(shed);
    }

    // 10. Tiny Valley Streetlamps & 3 Miniature Parked Cars (0.62x scale!)
    const vNeckGeo = paintGeometry(new THREE.BoxGeometry(0.055, 0.05, 0.24), tintTown(0x293340));
    const vLampSpecs: [number, number, number][] = [
      [-3.85, -0.56, 1],
      [-2.0, -0.56, 1],
      [-0.2, -0.56, 1],
      [1.35, -0.56, 1],
      [3.15, -0.56, 1],
      [-2.0, 0.56, -1],
      [-0.2, 0.56, -1],
      [3.15, 0.56, -1],
    ];
    for (const [lx, lz, dirZ] of vLampSpecs) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0.06, lz);
      lamp.scale.setScalar(bScale);
      const post = new THREE.Mesh(lampPoleGeo, this.matteVertexMat);
      post.position.y = 0.52;
      const neck = new THREE.Mesh(vNeckGeo, this.matteVertexMat);
      neck.position.set(0, 1.03, dirZ * 0.1);
      const bulb = new THREE.Mesh(lampGlobeGeo, valleyWarmAmberMat);
      bulb.position.set(0, 0.97, dirZ * 0.18);
      lamp.add(post, neck, bulb);
      townGroup.add(lamp);
    }

    const buildMiniCar = (cx: number, cz: number, bodyHex: number, dirX: number) => {
      const car = new THREE.Group();
      car.position.set(cx, 0.055, cz);
      car.scale.setScalar(bScale);
      const body = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.86, 0.24, 0.44, 1, 0.05), tintTown(bodyHex)),
        this.matteVertexMat
      );
      body.position.y = 0.16;
      const cabin = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.48, 0.2, 0.38, 1, 0.05), tintTown(0x263547)),
        this.matteVertexMat
      );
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
      townGroup.add(car);
    };
    buildMiniCar(-2.15, 0.18, 0xd45b4e, 1);
    buildMiniCar(1.65, 0.18, 0xe8c77b, 1);
    buildMiniCar(3.4, -0.18, 0x4b89b8, -1);

    worldGroup.add(townGroup);

    // Winding Distant Valley Continuation Road curling north out of Valley Town into the pastel hills!
    {
      const farRoadCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-40.5, -13.66, -17.6),
        new THREE.Vector3(-42.0, -13.66, -21.2),
        new THREE.Vector3(-41.2, -13.66, -25.2),
        new THREE.Vector3(-37.8, -13.66, -28.8),
        new THREE.Vector3(-35.2, -13.66, -33.6),
      ]);
      const farSegs = 22;
      const fPts = farRoadCurve.getSpacedPoints(farSegs);
      for (let i = 0; i < farSegs; i++) {
        const t = i / farSegs;
        const p0 = fPts[i];
        const p1 = fPts[i + 1];
        const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
        const segVec = new THREE.Vector3().subVectors(p1, p0);
        const yaw = Math.atan2(segVec.x, segVec.z);
        const w = THREE.MathUtils.lerp(0.84, 0.46, t);
        const aerial = 0.28 + t * 0.18;
        const slab = new THREE.Mesh(
          paintGeometry(new THREE.BoxGeometry(w, 0.05, segVec.length() + 0.14), applyAerialTint(0x646e7a, aerial)),
          this.matteVertexMat
        );
        slab.position.set(mid.x, -13.66, mid.z);
        slab.rotation.y = yaw;
        worldGroup.add(slab);

        if (i % 2 === 0) {
          const dash = new THREE.Mesh(
            paintGeometry(new THREE.BoxGeometry(0.055, 0.012, segVec.length() * 0.52), applyAerialTint(0xf2c64b, aerial)),
            this.matteVertexMat
          );
          dash.position.set(mid.x, -13.628, mid.z);
          dash.rotation.y = yaw;
          worldGroup.add(dash);
        }
      }
    }

    // --- D. Far Pastel Rolling Mountain Ridges (x ∈ [-68, -16], z ∈ [-44, -18] + soft horizon silhouettes!) ---
    const hillSpecs: [number, number, number, number, number, number, number, number][] = [
      // [x, baseY, z, rx, ry, rz, baseHex, aerialAmt]
      // Mid-distance warm sage-green valley foothills
      [-51.5, -13.8, -19.5, 11.5, 6.2, 8.8, 0x82be76, 0.32],
      [-56.0, -13.8, -11.5, 10.5, 5.4, 9.2, 0x86c27a, 0.3],
      [-45.5, -13.8, -26.5, 12.2, 7.6, 9.5, 0x7cb87e, 0.36],
      [-32.0, -13.8, -27.5, 11.4, 7.8, 8.6, 0x84bc82, 0.36],
      [-21.5, -13.8, -26.5, 10.8, 9.2, 8.4, 0x94ba82, 0.32],
      // Far horizon soft pastel-green & teal mountain silhouettes receding into sky mist (full panoramic wrap behind SafeHouse too!)
      [-62.5, -13.8, -29.5, 15.5, 12.4, 12.0, 0x78b498, 0.44],
      [-52.0, -13.8, -36.5, 16.8, 15.6, 12.8, 0x72b09c, 0.48],
      [-37.5, -13.8, -39.5, 17.5, 14.2, 13.0, 0x6ea8a4, 0.52],
      [-23.5, -13.8, -37.5, 16.0, 14.8, 12.5, 0x74aca0, 0.5],
      [-8.0, -13.8, -35.5, 15.5, 13.4, 12.0, 0x7ab09a, 0.48],
      [6.5, -13.8, -33.5, 16.5, 13.8, 12.2, 0x7cb498, 0.48],
      [19.5, -13.8, -30.5, 15.5, 12.6, 11.8, 0x7eb69c, 0.5],
      [30.0, -13.8, -26.5, 14.5, 11.4, 11.2, 0x82b8a0, 0.52],
      // Soft sage foothills bridging gently behind the north & east summit cliff rims
      [11.5, -13.8, -22.5, 13.0, 9.0, 9.2, 0x88bc88, 0.36],
      [-2.5, -13.8, -23.5, 12.8, 8.6, 9.0, 0x86ba86, 0.36],
    ];
    for (const [hx, hy, hz, rx, ry, rz, hex, aerial] of hillSpecs) {
      const hill = new THREE.Mesh(
        paintGeometry(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), applyAerialTint(hex, aerial)),
        this.matteVertexMat
      );
      hill.position.set(hx, hy, hz);
      hill.scale.set(rx, ry, rz);
      worldGroup.add(hill);
    }

    // Tiny aerial-tinted hill pines perched cleanly on mid-distance foothills (~0.20x scale!)
    const hillTrunkGeo = paintGeometry(new THREE.CylinderGeometry(0.09, 0.14, 0.58, 5), applyAerialTint(0x8c6142, 0.38));
    const hillCone1Geo = paintGeometry(new THREE.ConeGeometry(0.64, 0.9, 6), applyAerialTint(0x529b5c, 0.38));
    const hillCone2Geo = paintGeometry(new THREE.ConeGeometry(0.46, 0.78, 6), applyAerialTint(0x68b46e, 0.38));
    const hillPines: [number, number, number, number][] = [
      [-48.5, -9.8, -19.2, 0.22],
      [-51.8, -8.4, -18.5, 0.21],
      [-53.6, -10.2, -13.2, 0.22],
      [-45.2, -8.2, -24.8, 0.2],
      [-41.5, -9.8, -26.2, 0.2],
      [-33.8, -8.4, -25.6, 0.2],
      [-29.5, -7.8, -26.8, 0.21],
      [-48.0, -9.4, -29.0, 0.19],
    ];
    for (const [px, py, pz, sc] of hillPines) {
      const t = new THREE.Group();
      t.position.set(px, py, pz);
      t.scale.setScalar(sc);
      const tr = new THREE.Mesh(hillTrunkGeo, this.matteVertexMat);
      tr.position.y = 0.29;
      const c1 = new THREE.Mesh(hillCone1Geo, this.matteVertexMat);
      c1.position.y = 0.82;
      const c2 = new THREE.Mesh(hillCone2Geo, this.matteVertexMat);
      c2.position.y = 1.32;
      t.add(tr, c1, c2);
      worldGroup.add(t);
    }

    // Distant Valley Town, switchback road & far hills receive shadows softly with ZERO shadow-pass bloat!
    setShadowFlags(worldGroup, false, true);

    // --- E. Permanent Subtle Canyon Waterfall & Valley Basin Mist Sheets (synced to all 7 weather modes!) ---
    this.valleyMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(34.0, 22.0), this.valleyMistMat);
    this.valleyMistMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistMesh.position.set(-39.6, -12.35, -13.8);
    this.valleyMistMesh.visible = true;
    this.valleyMistMesh.castShadow = false;
    this.valleyMistMesh.receiveShadow = false;
    this.valleyMistMesh.userData.noMerge = true;

    this.valleyMistUpperMesh = new THREE.Mesh(new THREE.PlaneGeometry(24.0, 15.0), this.valleyMistUpperMat);
    this.valleyMistUpperMesh.rotation.x = -Math.PI * 0.5;
    this.valleyMistUpperMesh.position.set(this.valleyMistUpperBaseX, -11.35, this.valleyMistUpperBaseZ);
    this.valleyMistUpperMesh.visible = true;
    this.valleyMistUpperMesh.castShadow = false;
    this.valleyMistUpperMesh.receiveShadow = false;
    this.valleyMistUpperMesh.userData.noMerge = true;

    this.waterfallMistMesh = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 9.5), this.valleyMistUpperMat);
    this.waterfallMistMesh.rotation.x = -Math.PI * 0.5;
    this.waterfallMistMesh.position.set(this.waterfallMistBaseX, -8.35, this.waterfallMistBaseZ);
    this.waterfallMistMesh.visible = true;
    this.waterfallMistMesh.castShadow = false;
    this.waterfallMistMesh.receiveShadow = false;
    this.waterfallMistMesh.userData.noMerge = true;

    worldGroup.add(this.valleyMistMesh, this.valleyMistUpperMesh, this.waterfallMistMesh);
    parent.add(worldGroup);
  }

  // ============================================================================
  // 6. 4-PYLON (5-TOWER) FORCED-PERSPECTIVE SUPPLY CABLEWAY + ANIMATED BASKET
  // ============================================================================
  private buildSupplyCableway(parent: THREE.Group, pendingSnowMeshes: THREE.Mesh[]): void {
    const cableGroup = new THREE.Group();
    cableGroup.name = 'SupplyCableway';

    const upVec = new THREE.Vector3(0, 1, 0);

    // 5 diminishing matte-clay lattice pylons along the diagonal canyon corridor
    const pylonDefs = [
      { pos: new THREE.Vector3(-19.2, -0.05, -5.8), scale: 1.0, aerial: 0.0 }, // Top hilltop anchor
      { pos: new THREE.Vector3(-22.8, -0.55, -2.6), scale: 0.84, aerial: 0.04 }, // West cliff lip
      { pos: new THREE.Vector3(-29.2, -6.2, -6.2), scale: 0.56, aerial: 0.14 }, // Mid-canyon rock spur
      { pos: new THREE.Vector3(-35.2, -11.2, -9.2), scale: 0.36, aerial: 0.22 }, // Lower stream bank
      { pos: new THREE.Vector3(-39.5, -13.5, -11.4), scale: 0.26, aerial: 0.28 }, // Valley town terminal
    ];

    // Primary diagonal cableway axis from West Cliff Lip (P1) down to Valley Town Terminal (P4)
    const canyonDir = new THREE.Vector3()
      .subVectors(pylonDefs[4].pos, pylonDefs[1].pos)
      .setY(0)
      .normalize();
    const canyonLat = new THREE.Vector3().crossVectors(canyonDir, upVec).normalize(); // +lat = NE (back), -lat = SW (front)

    const backWireAnchors: THREE.Vector3[] = [];
    const frontWireAnchors: THREE.Vector3[] = [];

    const addStrut = (
      target: THREE.Group,
      a: THREE.Vector3,
      b: THREE.Vector3,
      r: number,
      colorHex: number
    ) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.005) return;
      const mesh = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(r, r, len, 5), colorHex),
        this.metalVertexMat
      );
      mesh.position.copy(a).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(upVec, dir.normalize());
      target.add(mesh);
    };

    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];

    pylonDefs.forEach((def, idx) => {
      const pGroup = new THREE.Group();
      pGroup.position.copy(def.pos);
      pGroup.scale.setScalar(def.scale);

      // Compute clean pylon lateral axis so crossarms stay perpendicular to cableway without wire crossing!
      let latDir = canyonLat.clone();
      if (idx === 0) {
        const d0 = new THREE.Vector3().subVectors(pylonDefs[1].pos, pylonDefs[0].pos).setY(0).normalize();
        latDir = new THREE.Vector3().crossVectors(d0, upVec).normalize();
        if (latDir.dot(canyonLat) < 0) latDir.negate();
      }
      const pYaw = Math.atan2(latDir.x, latDir.z); // Local +Z maps to latDir (crossarm axis!)
      pGroup.rotation.y = pYaw;

      const steelDark = applyAerialTint(0x3a4654, def.aerial);
      const steelMid = applyAerialTint(0x526070, def.aerial);
      const padConcrete = applyAerialTint(0xd4cbbd, def.aerial);

      // Concrete anchor pad + blizzard snow cap
      const pad = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(1.12, 0.22, 1.12, 1, 0.04), padConcrete),
        this.matteVertexMat
      );
      pad.position.y = 0.08;
      pGroup.add(pad);

      const padSnow = new THREE.Mesh(optimizeRoundedBox(1.06, 0.07, 1.06, 1, 0.025), this.snowMat);
      padSnow.position.y = 0.21;
      padSnow.userData.noMerge = true;
      pendingSnowMeshes.push(padSnow);
      pGroup.add(padSnow);

      // 4 tapered truss legs & 3 tiers of X-bracing struts
      const totalH = 4.65;
      const crossarmY = 3.92;
      const baseHalf = 0.42;
      const topHalf = 0.14;

      for (const [cx, cz] of corners) {
        addStrut(
          pGroup,
          new THREE.Vector3(cx * baseHalf, 0.14, cz * baseHalf),
          new THREE.Vector3(cx * topHalf, totalH, cz * topHalf),
          0.036,
          steelDark
        );
      }

      const tierYs = [0.24, 1.48, 2.72, crossarmY];
      for (let t = 0; t < tierYs.length; t++) {
        const y = tierYs[t];
        const half = THREE.MathUtils.lerp(baseHalf, topHalf, y / totalH);
        const ring = corners.map(([cx, cz]) => new THREE.Vector3(cx * half, y, cz * half));
        for (let c = 0; c < 4; c++) {
          addStrut(pGroup, ring[c], ring[(c + 1) % 4], 0.022, steelMid);
        }
        if (t < tierYs.length - 1) {
          const yN = tierYs[t + 1];
          const halfN = THREE.MathUtils.lerp(baseHalf, topHalf, yN / totalH);
          const nextRing = corners.map(([cx, cz]) => new THREE.Vector3(cx * halfN, yN, cz * halfN));
          for (let c = 0; c < 4; c++) {
            const ni = (c + 1) % 4;
            addStrut(pGroup, ring[c], nextRing[ni], 0.016, steelMid);
            addStrut(pGroup, ring[ni], nextRing[c], 0.016, steelMid);
          }
        }
      }

      // Peaked lattice pinnacle crown + crossarm girder spanning local Z (±0.68m)
      const apex = new THREE.Vector3(0, totalH + 0.56, 0);
      for (const [cx, cz] of corners) {
        addStrut(pGroup, new THREE.Vector3(cx * topHalf, totalH, cz * topHalf), apex, 0.024, steelDark);
      }

      const armHalfSpan = 0.68;
      const crossarm = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.16, 0.14, armHalfSpan * 2 + 0.18, 1, 0.02), steelDark),
        this.metalVertexMat
      );
      crossarm.position.set(0, crossarmY, 0);
      pGroup.add(crossarm);

      // Twin angled support braces under crossarm + ceramic pulley sheaves at ±armHalfSpan
      for (const sz of [-1, 1]) {
        addStrut(
          pGroup,
          new THREE.Vector3(0, crossarmY - 0.56, sz * 0.18),
          new THREE.Vector3(0, crossarmY - 0.04, sz * (armHalfSpan - 0.06)),
          0.02,
          steelMid
        );
        const sheave = new THREE.Mesh(
          paintGeometry(new THREE.CylinderGeometry(0.085, 0.085, 0.09, 8), applyAerialTint(0xd8cbb6, def.aerial)),
          this.matteVertexMat
        );
        sheave.rotation.x = Math.PI * 0.5;
        sheave.position.set(0, crossarmY - 0.11, sz * armHalfSpan);
        pGroup.add(sheave);
      }

      cableGroup.add(pGroup);

      // Compute exact world-space wire attachment points at +latDir (back) & -latDir (front/basket carrier!)
      const armWorldY = def.pos.y + (crossarmY - 0.12) * def.scale;
      const armOffset = armHalfSpan * def.scale;
      backWireAnchors.push(
        new THREE.Vector3(
          def.pos.x + latDir.x * armOffset,
          armWorldY,
          def.pos.z + latDir.z * armOffset
        )
      );
      frontWireAnchors.push(
        new THREE.Vector3(
          def.pos.x - latDir.x * armOffset,
          armWorldY,
          def.pos.z - latDir.z * armOffset
        )
      );
    });

    // Helper: builds a smoothly sagged catenary point sequence across consecutive pylon anchors
    const sampleCatenarySpans = (anchors: THREE.Vector3[], startSpan = 0): THREE.Vector3[] => {
      const pts: THREE.Vector3[] = [];
      for (let s = startSpan; s < anchors.length - 1; s++) {
        const a = anchors[s];
        const b = anchors[s + 1];
        const dist = a.distanceTo(b);
        const sag = dist * 0.046;
        const sub = 6;
        for (let k = s === startSpan ? 0 : 1; k <= sub; k++) {
          const u = k / sub;
          const p = new THREE.Vector3().lerpVectors(a, b, u);
          p.y -= sag * 4 * u * (1 - u);
          pts.push(p);
        }
      }
      return pts;
    };

    // Twin dark-steel catenary cables connecting all 5 pylons (P0 -> P1 -> P2 -> P3 -> P4)
    for (const anchors of [backWireAnchors, frontWireAnchors]) {
      for (let s = 0; s < anchors.length - 1; s++) {
        const spanPts = sampleCatenarySpans([anchors[s], anchors[s + 1]], 0);
        const spanCurve = new THREE.CatmullRomCurve3(spanPts);
        const radius = THREE.MathUtils.lerp(0.03, 0.016, s / 3);
        const aerial = s * 0.06;
        const tube = new THREE.Mesh(
          paintGeometry(new THREE.TubeGeometry(spanCurve, 14, radius, 5, false), applyAerialTint(0x28323e, aerial)),
          this.metalVertexMat
        );
        cableGroup.add(tube);
      }
    }

    // --- Overhead Dark-Steel Cable Feed Bracket linking Pylon 0 across NW Perimeter Corner -> Front Yard Unload Platform ---
    {
      const p0Pos = pylonDefs[0].pos;
      const landingPulley = new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 2.52, CABLEWAY_HILLTOP_POS.z);
      const feedDir = new THREE.Vector3(landingPulley.x - p0Pos.x, 0, landingPulley.z - p0Pos.z).normalize();
      const feedLat = new THREE.Vector3(-feedDir.z, 0, feedDir.x).normalize();

      // Outrigger guide head straddling the west electric fence corner (x ≈ -18.0, y = 3.16m > 2.42m fence wire)
      const bracketRootTop = new THREE.Vector3(p0Pos.x, 3.64, p0Pos.z);
      const bracketRootLow = new THREE.Vector3(p0Pos.x, 2.68, p0Pos.z);
      const guideHead = new THREE.Vector3(
        THREE.MathUtils.lerp(p0Pos.x, landingPulley.x, 0.3),
        3.16,
        THREE.MathUtils.lerp(p0Pos.z, landingPulley.z, 0.3)
      );

      // Cantilevered dark-steel upper feed boom + lower diagonal knee brace + collar on Pylon 0
      addStrut(cableGroup, bracketRootTop, guideHead, 0.044, 0x34404e);
      addStrut(cableGroup, bracketRootLow, guideHead, 0.032, 0x4c5a6a);
      addStrut(cableGroup, guideHead, landingPulley, 0.028, 0x3a4654);

      const collar = new THREE.Mesh(
        paintGeometry(optimizeRoundedBox(0.46, 0.16, 0.46, 1, 0.025), 0x34404e),
        this.metalVertexMat
      );
      collar.position.set(p0Pos.x, 3.62, p0Pos.z);
      cableGroup.add(collar);

      // Transverse guide crossbar + twin matte ceramic guide pulleys above the perimeter corner
      const guideSpan = 0.28;
      const guideLeft = guideHead.clone().addScaledVector(feedLat, guideSpan);
      const guideRight = guideHead.clone().addScaledVector(feedLat, -guideSpan);
      addStrut(cableGroup, guideLeft, guideRight, 0.036, 0x34404e);

      const feedYaw = Math.atan2(feedDir.x, feedDir.z);
      for (const sidePos of [guideLeft, guideRight]) {
        const pulley = new THREE.Mesh(
          paintGeometry(new THREE.CylinderGeometry(0.08, 0.08, 0.07, 8), 0xdccbb4),
          this.matteVertexMat
        );
        pulley.rotation.set(0, feedYaw, Math.PI * 0.5);
        pulley.position.set(sidePos.x, sidePos.y - 0.055, sidePos.z);
        cableGroup.add(pulley);
      }

      // Twin taut dark-steel feeder cables routing from Pylon 0 sheaves -> corner guide pulleys -> Unload Platform pulley arch
      const feedPairs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
        [
          backWireAnchors[0],
          new THREE.Vector3(guideLeft.x, guideLeft.y - 0.06, guideLeft.z),
          landingPulley.clone().addScaledVector(feedLat, 0.14),
        ],
        [
          frontWireAnchors[0],
          new THREE.Vector3(guideRight.x, guideRight.y - 0.06, guideRight.z),
          landingPulley.clone().addScaledVector(feedLat, -0.14),
        ],
      ];
      for (const [startPt, midPt, endPt] of feedPairs) {
        const spanA = sampleCatenarySpans([startPt, midPt], 0);
        const spanB = sampleCatenarySpans([midPt, endPt], 0);
        const fullCurve = new THREE.CatmullRomCurve3([...spanA, ...spanB.slice(1)]);
        const feedTube = new THREE.Mesh(
          paintGeometry(new THREE.TubeGeometry(fullCurve, 14, 0.022, 5, false), 0x2a3542),
          this.metalVertexMat
        );
        cableGroup.add(feedTube);
      }
    }

    // Build exact carrier path along the dramatic open canyon plunge (P1 -> P2 -> P3 -> P4) for the animated Supply Basket!
    const carrierPts = sampleCatenarySpans(frontWireAnchors, 1);
    this.cableCarCurve = new THREE.CatmullRomCurve3(carrierPts);

    // --- Animated Matte-Clay Supply Cable Car Basket (userData.noMerge = true, internally batched!) ---
    const basket = new THREE.Group();
    basket.name = 'SupplyCableCarBasket';

    // Pulley trolley carriage hugging the cable at local y = 0
    const carriageBar = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.09, 0.09, 0.44, 1, 0.02), 0x35414f),
      this.metalVertexMat
    );
    carriageBar.position.set(0, 0.02, 0);
    basket.add(carriageBar);

    for (const wz of [-0.14, 0.14]) {
      const wheel = new THREE.Mesh(
        paintGeometry(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), 0xc49c68),
        this.metalVertexMat
      );
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(0, 0.04, wz);
      basket.add(wheel);
    }

    // Angled A-frame steel hanger rods descending cleanly to the wooden gondola rim
    for (const [sx, sz] of [
      [-0.24, -0.2],
      [0.24, -0.2],
      [-0.24, 0.2],
      [0.24, 0.2],
    ]) {
      addStrut(basket, new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(sx, -0.62, sz), 0.018, 0x3d4a59);
    }

    // Slatted matte-clay wooden supply gondola basket + darker corner frame trims
    const hull = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.58, 0.36, 0.72, 1, 0.04), 0xb57f4e),
      this.matteVertexMat
    );
    hull.position.set(0, -0.78, 0);
    const rim = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.64, 0.075, 0.78, 1, 0.025), 0x7a5130),
      this.matteVertexMat
    );
    rim.position.set(0, -0.6, 0);
    const baseTrim = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.62, 0.065, 0.76, 1, 0.02), 0x7a5130),
      this.matteVertexMat
    );
    baseTrim.position.set(0, -0.95, 0);
    const basketLamp = new THREE.Mesh(new THREE.SphereGeometry(0.052, 6, 5), this.roadLampMat);
    basketLamp.position.set(0, -0.34, 0);
    basket.add(hull, rim, baseTrim, basketLamp);

    // Toggleable colorful miniature supply crates inside the cable car basket (batched into 1 DC & toggled by setCablewayHasCargo!)
    const cargoGroup = new THREE.Group();
    cargoGroup.name = 'SupplyCableCarCargo';

    const crateYellow = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.24, 0.24, 0.26, 1, 0.03), 0xf0c24b),
      this.matteVertexMat
    );
    crateYellow.position.set(-0.11, -0.54, -0.14);
    crateYellow.rotation.y = 0.14;
    const crateYellowTape = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(0.25, 0.016, 0.055), 0xfff5dc),
      this.matteVertexMat
    );
    crateYellowTape.position.set(-0.11, -0.415, -0.14);
    crateYellowTape.rotation.y = 0.14;

    const crateCoral = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.24, 0.22, 0.24, 1, 0.03), 0xdc6b54),
      this.matteVertexMat
    );
    crateCoral.position.set(0.11, -0.55, 0.14);
    crateCoral.rotation.y = -0.18;
    const crateCoralTape = new THREE.Mesh(
      paintGeometry(new THREE.BoxGeometry(0.25, 0.016, 0.052), 0xfff5dc),
      this.matteVertexMat
    );
    crateCoralTape.position.set(0.11, -0.435, 0.14);
    crateCoralTape.rotation.y = -0.18;

    const crateMint = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.22, 0.19, 0.22, 1, 0.03), 0x6ab872),
      this.matteVertexMat
    );
    crateMint.position.set(-0.08, -0.56, 0.16);
    const parcelCream = new THREE.Mesh(
      paintGeometry(optimizeRoundedBox(0.2, 0.17, 0.22, 1, 0.03), 0xf4ebd6),
      this.matteVertexMat
    );
    parcelCream.position.set(0.1, -0.57, -0.13);

    cargoGroup.add(crateYellow, crateYellowTape, crateCoral, crateCoralTape, crateMint, parcelCream);
    setShadowFlags(cargoGroup, false, true);
    mergeStaticSubtree(cargoGroup);
    cargoGroup.userData.noMerge = true;
    cargoGroup.visible = this.cablewayHasCargo;
    this.cableCarCargoGroup = cargoGroup;

    // Batch all static parts inside the cable car basket into ~2 draw calls, then attach toggleable cargo & protect from terrain merge!
    setShadowFlags(basket, false, true);
    mergeStaticSubtree(basket);
    basket.add(cargoGroup);
    basket.userData.noMerge = true;
    this.cableCarGroup = basket;

    // Initialize position/scale prominently in mid-upper canyon so even frame 1 looks dramatic!
    this.updateCableCarPose(0);

    setShadowFlags(cableGroup, false, true);
    cableGroup.add(basket);
    parent.add(cableGroup);
  }

  private updateCableCarPose(timeSec: number): void {
    if (!this.cableCarGroup || !this.cableCarCurve) return;
    // Smooth back-and-forth glide starting in the scenic mid-upper chasm (t ≈ 0.26 at timeSec = 0)
    const t = THREE.MathUtils.clamp(0.5 - 0.5 * Math.cos(timeSec * 0.16 + 1.07), 0.03, 0.97);
    this.cableCarCurve.getPointAt(t, this.cableCarPosTmp);
    this.cableCarCurve.getTangentAt(t, this.cableCarTanTmp);
    this.cableCarGroup.position.copy(this.cableCarPosTmp);
    this.cableCarGroup.rotation.set(
      Math.sin(timeSec * 1.45) * 0.024,
      Math.atan2(this.cableCarTanTmp.x, this.cableCarTanTmp.z),
      Math.sin(timeSec * 1.9) * 0.048
    );
    // Forced-perspective dynamic scaling: 0.92 at summit -> 0.30 at valley floor!
    this.cableCarGroup.scale.setScalar(THREE.MathUtils.lerp(0.92, 0.3, t));
  }

  public setCablewayHasCargo(hasCargo: boolean): void {
    this.cablewayHasCargo = hasCargo;
    if (this.cableCarCargoGroup) {
      this.cableCarCargoGroup.visible = hasCargo;
    }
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

    // 5. Permanent Subtle Canyon Waterfall & Valley Basin Mist Sheets + Water Weather Tint!
    let mistVisible = true;
    let mistHex = 0xe4f3fc;
    let mistOpacity = 0.16;

    switch (mode) {
      case 'acid_rain':
        mistHex = 0x9ec796;
        mistOpacity = 0.24;
        this.waterVertexMat.color.setHex(0xb8dfc8);
        this.waterVertexMat.emissive.setHex(0x2d6852);
        this.waterVertexMat.emissiveIntensity = 0.18;
        break;
      case 'blizzard':
        mistHex = 0xe4f5ff;
        mistOpacity = 0.26;
        this.waterVertexMat.color.setHex(0xd6f0fa);
        this.waterVertexMat.emissive.setHex(0x3a7c94);
        this.waterVertexMat.emissiveIntensity = 0.18;
        break;
      case 'blood_moon':
        mistHex = 0xc96875;
        mistOpacity = 0.22;
        this.waterVertexMat.color.setHex(0xd4b2c4);
        this.waterVertexMat.emissive.setHex(0x5a2844);
        this.waterVertexMat.emissiveIntensity = 0.16;
        break;
      case 'drought':
        mistHex = 0xe8c796;
        mistOpacity = 0.19;
        this.waterVertexMat.color.setHex(0xdfebd8);
        this.waterVertexMat.emissive.setHex(0x286268);
        this.waterVertexMat.emissiveIntensity = 0.14;
        break;
      case 'blackout':
        mistHex = 0x32435e;
        mistOpacity = 0.2;
        this.waterVertexMat.color.setHex(0x7c9cb0);
        this.waterVertexMat.emissive.setHex(0x102838);
        this.waterVertexMat.emissiveIntensity = 0.12;
        break;
      case 'rain_calm':
        mistHex = 0xa8c2d6;
        mistOpacity = 0.2;
        this.waterVertexMat.color.setHex(0xc8e4ec);
        this.waterVertexMat.emissive.setHex(0x1f5866);
        this.waterVertexMat.emissiveIntensity = 0.16;
        break;
      case 'clear_pre':
      default:
        // Gentle morning canyon & valley haze visible even in clear_pre to amplify elevation separation!
        mistVisible = true;
        mistHex = 0xe4f3fc;
        mistOpacity = 0.16;
        this.waterVertexMat.color.setHex(0xffffff);
        this.waterVertexMat.emissive.setHex(0x226872);
        this.waterVertexMat.emissiveIntensity = 0.16;
        break;
    }

    this.aqueductWeatherColor.copy(this.waterVertexMat.color);
    this.aqueductWeatherEmissive.copy(this.waterVertexMat.emissive);
    this.aqueductWeatherEmissiveBase = this.waterVertexMat.emissiveIntensity;
    this.applyAqueductVisualState();

    this.baseMistOpacity = mistOpacity;
    this.valleyMistMesh.visible = mistVisible;
    this.valleyMistUpperMesh.visible = mistVisible;
    this.waterfallMistMesh.visible = mistVisible;
    this.valleyMistMat.color.setHex(mistHex);
    this.valleyMistMat.opacity = mistOpacity;
    this.valleyMistUpperMat.color.setHex(mistHex);
    this.valleyMistUpperMat.opacity = mistOpacity * 0.62;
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

    // 4b. Glide Supply Cable Car Basket back & forth along diagonal canyon cableway with forced-perspective scaling!
    this.updateCableCarPose(this.elapsed);

    // 4c. Gently flow canyon waterfalls, North-Cliff aqueduct & winding turquoise valley river downstream!
    if (this.waterTex) {
      this.waterTex.offset.y = (this.waterTex.offset.y + step * 0.42) % 1;
    }
    if (this.aqueductWaterTex) {
      const aqSpeed = !this.springSluiceOpen ? 0.04 : this.springSluiceMaintained ? 0.96 : 0.62;
      this.aqueductWaterTex.offset.y = (this.aqueductWaterTex.offset.y + step * aqSpeed) % 1;
      if (this.springSluiceOpen && this.aqueductSightMat) {
        const baseGlow = this.springSluiceMaintained ? 0.6 : 0.4;
        this.aqueductSightMat.emissiveIntensity = baseGlow + Math.sin(this.elapsed * 3.8) * 0.08;
      }
    }

    // 5. Gently breathe & drift permanent valley basin & canyon waterfall translucent mist sheets
    if (this.valleyMistMesh.visible) {
      const breath = 0.88 + 0.14 * Math.sin(this.elapsed * 1.15);
      this.valleyMistMat.opacity = this.baseMistOpacity * breath;
      this.valleyMistUpperMat.opacity = this.baseMistOpacity * 0.62 * (0.88 + 0.14 * Math.cos(this.elapsed * 0.9));
      this.valleyMistUpperMesh.position.x = this.valleyMistUpperBaseX + Math.sin(this.elapsed * 0.32) * 0.55;
      this.valleyMistUpperMesh.position.z = this.valleyMistUpperBaseZ + Math.cos(this.elapsed * 0.26) * 0.28;
      this.waterfallMistMesh.position.x = this.waterfallMistBaseX + Math.cos(this.elapsed * 0.38) * 0.32;
      this.waterfallMistMesh.position.z = this.waterfallMistBaseZ + Math.sin(this.elapsed * 0.3) * 0.22;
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
    this.aqueductWaterTex?.dispose();
    this.aqueductWaterMat?.dispose();
    this.aqueductSightMat?.dispose();
    this.aqueductBranchFlowMesh = null;
    disposeSceneChildren(this.group);
    this.cableCarGroup = null;
    this.cableCarCargoGroup = null;
    this.cableCarCurve = null;
    this.gateInteractiveMeshes.length = 0;
    this.watchtowerInteractiveMeshes.length = 0;
    this.valleyLightMats.length = 0;
    this.miniAcFans.length = 0;
    this.pulseBeads.length = 0;
    this.fenceLoopPoints.length = 0;
    this.fenceLoopCumLen.length = 0;
  }
}
