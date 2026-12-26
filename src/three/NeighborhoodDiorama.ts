import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import type { WeatherVisualMode } from '../data/disasters';
import { ARMOR_MAP, WEAPON_MAP } from '../data/gear';
import { ITEM_MAP, type ContainerKind, type ItemId } from '../data/items';
import {
  HOME_GATE_POS,
  SHOP_BUILDINGS,
  SHOP_MAP,
  getShopAtPosition,
  type DistrictLocationId,
  type ShopBuildingDef,
  type ShopId,
} from '../data/locations';
import { gameEvents, type CombatHudState, type GraphicsQuality } from '../events/gameEvents';
import { gameStore } from '../state/gameStore';
import {
  attachSurvivorGear,
  createToyShoppingCart,
  createToySurvivor,
  createToyZombie,
  createZombieCombatOverlay,
  type SurvivorGearRig,
  type ZombieCombatOverlay,
} from './actors';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { disposeObject3D, disposeSceneChildren, markShared } from './dispose';
import { createItemModel } from './itemModels';
import {
  getCobbleStreetTexture,
  getConcreteWallTexture,
  getHazardStripeTexture,
  getMarketTileTexture,
} from './materials';
import type { WorldLabelDef } from './SafeHouseDiorama';
import { WeatherController } from './WeatherController';

export interface DistrictInteractiveTarget {
  type: 'aisle' | 'home_gate' | 'shop_door' | 'blueprint_crate' | 'gear_counter' | 'dropped_pack';
  id: string;
  shopId?: ShopId;
}

interface Aisle3D {
  id: string;
  shopId: ShopId;
  label: string;
  kind: ContainerKind;
  pos: THREE.Vector3;
  halfW: number;
  halfD: number;
  items: ItemId[];
  stockLeft: number;
  maxStock: number;
  backroomOnly?: boolean;
  group: THREE.Group;
  goodsGroup: THREE.Group;
  bouncePhase: number;
}

interface BlueprintCrate3D {
  id: string;
  shopId: ShopId;
  pos: THREE.Vector3;
  group: THREE.Group;
  beacon: THREE.Group;
  lid: THREE.Mesh;
}

interface CutawayMatEntry {
  mat: THREE.Material & { opacity: number; transparent: boolean; depthWrite: boolean };
  baseOpacity: number;
  baseTransparent: boolean;
}

interface ShopRuntime3D {
  def: ShopBuildingDef;
  root: THREE.Group;
  cutawayRoofGroup: THREE.Group;
  interiorGroup: THREE.Group;
  backroomPartitionGroup: THREE.Group;
  cutawayMats: CutawayMatEntry[];
  interiorLightColors: [number, number];
  interiorBaseIntensities: [number, number];
  doorInteractiveMeshes: THREE.Object3D[];
  interiorInteractiveMeshes: THREE.Object3D[];
  revealProgress: number;
  lastAppliedReveal: number;
  hvacFans: THREE.Object3D[];
  neonCross?: THREE.Group;
}

interface PatrolZombie3D {
  group: THREE.Group;
  cone: THREE.Mesh;
  overlay: ZombieCombatOverlay;
  home: THREE.Vector3;
  shopId: ShopId | null;
  axis: 'x' | 'z';
  range: number;
  dir: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  koAnimTimer: number;
  respawnTimer: number;
  stunTimer: number;
  hitFlashTimer: number;
  knockbackVel: THREE.Vector3;
}

interface DroppedPack3D {
  id: string;
  itemId: ItemId;
  pos: THREE.Vector3;
  group: THREE.Group;
  ring: THREE.Mesh;
  age: number;
}

interface CombatTempVfx {
  mesh: THREE.Object3D;
  mat: THREE.MeshBasicMaterial;
  elapsed: number;
  duration: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

interface FlyingCartItem {
  mesh: THREE.Group;
  start: THREE.Vector3;
  elapsed: number;
  duration: number;
}

const districtTexCache = new Map<string, THREE.CanvasTexture>();

function makeDistrictTex(
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const existing = districtTexCache.get(key);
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
  districtTexCache.set(key, tex);
  return tex;
}

function getAsphaltRoadTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(
    isApoc ? 'district_asphalt_apoc' : 'district_asphalt_pre',
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#1a232e' : '#2b333e';
      ctx.fillRect(0, 0, w, h);

      // Subtle mineral asphalt grain
      for (let i = 0; i < 900; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(8,12,18,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Subtle gutter edge line near north sidewalk curb
      ctx.fillStyle = isApoc ? 'rgba(130, 175, 215, 0.16)' : 'rgba(220, 214, 198, 0.22)';
      ctx.fillRect(0, 6, w, 4);
      ctx.fillRect(0, h - 10, w, 4);

      // Dashed yellow center road lane markings
      ctx.fillStyle = isApoc ? '#b89437' : '#f2c144';
      const dashW = 54;
      const gap = 38;
      for (let x = 18; x < w; x += dashW + gap) {
        ctx.beginPath();
        ctx.roundRect(x, h * 0.5 - 5, dashW, 10, 3);
        ctx.fill();
      }
    },
    3,
    1
  );
}

function getSidewalkTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(
    isApoc ? 'district_sidewalk_apoc' : 'district_sidewalk_pre',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#263342' : '#4a5564';
      ctx.fillRect(0, 0, w, h);

      const cols = 4;
      const rows = 4;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        const shift = r % 2 === 0 ? 0 : cw * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * cw + shift;
          const y = r * ch;
          const v = isApoc ? 46 + ((r * 17 + c * 23) & 15) : 96 + ((r * 19 + c * 13) & 15);
          ctx.fillStyle = isApoc
            ? `rgb(${v}, ${v + 12}, ${v + 24})`
            : `rgb(${v + 12}, ${v + 8}, ${v})`;
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, cw - 6, ch - 6, 4);
          ctx.fill();

          ctx.strokeStyle = isApoc ? 'rgba(130, 200, 255, 0.16)' : 'rgba(255, 240, 214, 0.12)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    10,
    1
  );
}

function getPharmacyFloorTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(
    isApoc ? 'district_pharmacy_floor_apoc' : 'district_pharmacy_floor_pre',
    256,
    256,
    (ctx, w, h) => {
      const c1 = isApoc ? '#1f3b3a' : '#e6f7f1';
      const c2 = isApoc ? '#193132' : '#d5efe6';
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          ctx.fillStyle = ((x + y) / step) % 2 === 0 ? c1 : c2;
          ctx.fillRect(x, y, step, step);
          ctx.strokeStyle = isApoc ? 'rgba(77, 240, 160, 0.16)' : 'rgba(42, 148, 114, 0.18)';
          ctx.strokeRect(x + 0.5, y + 0.5, step - 1, step - 1);
        }
      }
      // Subtle mint center diamond dots
      ctx.fillStyle = isApoc ? 'rgba(77, 240, 160, 0.22)' : 'rgba(54, 186, 132, 0.24)';
      for (let y = 64; y < h; y += 64) {
        for (let x = 64; x < w; x += 64) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    3,
    3
  );
}

function getHardwareFloorTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(
    isApoc ? 'district_hardware_floor_apoc' : 'district_hardware_floor_pre',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = isApoc ? '#262b33' : '#585c63';
      ctx.fillRect(0, 0, w, h);

      // Brushed concrete speckle
      for (let i = 0; i < 480; i++) {
        const x = (i * 83) % w;
        const y = (i * 47) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,245,230,0.04)' : 'rgba(15,18,22,0.08)';
        ctx.fillRect(x, y, 4, 2);
      }

      // Expansion joint grid
      ctx.strokeStyle = 'rgba(20, 24, 30, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Safety yellow workshop floor aisle stripes along edges
      ctx.fillStyle = isApoc ? 'rgba(224, 152, 52, 0.42)' : 'rgba(245, 184, 58, 0.52)';
      ctx.fillRect(8, 12, w - 16, 5);
      ctx.fillRect(8, h - 17, w - 16, 5);
    },
    2,
    2
  );
}

function getSignboardTexture(shop: ShopBuildingDef, isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(`shop_sign_${shop.id}_${isApoc ? 'apoc' : 'pre'}`, 512, 144, (ctx, w, h) => {
    const bgDark =
      shop.id === 'supermarket'
        ? isApoc
          ? '#1e2736'
          : '#2d3b52'
        : shop.id === 'pharmacy'
          ? isApoc
            ? '#0d2e28'
            : '#13473d'
          : isApoc
            ? '#2a201b'
            : '#3d2c22';

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, bgDark);
    grad.addColorStop(1, '#121822');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 16);
    ctx.fill();

    // Glowing accent neon border
    ctx.strokeStyle = shop.accentHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(10, 10, w - 20, h - 20, 12);
    ctx.stroke();

    // Subtle inner hairline
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(18, 18, w - 36, h - 36, 8);
    ctx.stroke();

    // Main title
    ctx.fillStyle = '#fffaf0';
    ctx.font = '900 48px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = shop.accentHex;
    ctx.shadowBlur = 14;
    ctx.fillText(shop.signTitle, w * 0.5, h * 0.44);

    // Subtitle pill
    ctx.shadowBlur = 6;
    ctx.fillStyle = shop.accentHex;
    ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    ctx.fillText(shop.signSub, w * 0.5, h * 0.78);
  });
}

function getAwningStripeTexture(colorA: string, colorB: string, key: string): THREE.CanvasTexture {
  return makeDistrictTex(`awning_${key}`, 256, 128, (ctx, w, h) => {
    const stripes = 8;
    const sw = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(i * sw, 0, sw + 1, h);
    }
    // Bottom scalloped shadow line
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(0, h - 12, w, 12);
  });
}

function getCheckpointSignTexture(isApoc: boolean): THREE.CanvasTexture {
  return makeDistrictTex(`checkpoint_sign_${isApoc ? 'apoc' : 'pre'}`, 384, 96, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, isApoc ? '#1a2634' : '#243447');
    grad.addColorStop(1, '#101720');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 12);
    ctx.fill();

    ctx.strokeStyle = isApoc ? '#4ef2ff' : '#ffbe55';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 10);
    ctx.stroke();

    ctx.fillStyle = '#fff9eb';
    ctx.font = '900 30px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⛰️ 山顶安全屋盘山道', w * 0.5, h * 0.42);

    ctx.fillStyle = isApoc ? '#78f6ff' : '#ffd275';
    ctx.font = '800 16px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    ctx.fillText('HILLTOP SAFE HOUSE · CHECKPOINT', w * 0.5, h * 0.76);
  });
}

function mat(
  color: number,
  roughness = 0.52,
  metalness = 0.08,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function colorizeGeo<T extends THREE.BufferGeometry>(geom: T, hex: number): T {
  const pos = geom.getAttribute('position');
  const c = new THREE.Color(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geom;
}

export class NeighborhoodDiorama {
  public readonly scene = new THREE.Scene();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, DistrictInteractiveTarget>();

  private playerGroup!: THREE.Group;
  private gearRig!: SurvivorGearRig;
  private cartCtrl!: { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void };

  private shops: ShopRuntime3D[] = [];
  private shopMap = new Map<ShopId, ShopRuntime3D>();
  private aisles: Aisle3D[] = [];
  private blueprintCrates: BlueprintCrate3D[] = [];
  private zombies: PatrolZombie3D[] = [];
  private flyingItems: FlyingCartItem[] = [];
  private droppedPacks: DroppedPack3D[] = [];
  private combatVfx: CombatTempVfx[] = [];
  private droppedInteractiveMeshes: THREE.Object3D[] = [];
  private gearCounterPos = new THREE.Vector3(SHOP_MAP.hardware.centerX + 1.8, 0, SHOP_MAP.hardware.centerZ + 0.45);
  private gearCounterRing: THREE.Mesh | null = null;
  private droppedPackCounter = 0;
  private streetInteractiveMeshes: THREE.Object3D[] = [];
  private homeGateMeshes: THREE.Object3D[] = [];
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;
  private shopFrontLight!: THREE.PointLight;
  private shopBackLight!: THREE.PointLight;
  private currentQuality: GraphicsQuality = 'balanced';
  private streetLights: THREE.PointLight[] = [];
  private streetBulbMats: THREE.MeshStandardMaterial[] = [];
  private puddleMeshes: THREE.Mesh[] = [];
  private cliffSnowGroup: THREE.Group | null = null;
  private hilltopWarmMats: THREE.MeshStandardMaterial[] = [];
  private hilltopFenceMats: THREE.MeshStandardMaterial[] = [];
  private hilltopSearchlightPivot: THREE.Group | null = null;
  private hilltopSearchlightConeMat: THREE.MeshBasicMaterial | null = null;
  private hilltopFencePulses: { mesh: THREE.Mesh; t: number }[] = [];
  private lastHilltopWeatherMode: WeatherVisualMode | null = null;
  private weatherCtrl: WeatherController | null = null;

  private activeShop: ShopId | null = null;
  private currentLocationId: DistrictLocationId = 'home_gate';
  private lastContextHint = '';

  private activeAlarm: {
    startPos: THREE.Vector3;
    pos: THREE.Vector3;
    shopId: ShopId | null;
    isRealAlarm: boolean;
    attractRadius: number;
    throwElapsed: number;
    throwDuration: number;
    landed: boolean;
    timer: number;
    mesh: THREE.Object3D;
    ring: THREE.Mesh;
  } | null = null;
  private attackCooldown = 0;
  private attackCooldownMax = 1.05;
  private blockTimer = 0;
  private blockCooldown = 0;
  private blockCooldownMax = 2.2;
  private alarmCooldown = 0;
  private alarmCooldownMax = 1.5;
  private playerInvuln = 0;
  private walkClock = 0;
  private popStep = 0;
  private isApoc = false;

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.rebuild();
  }

  public resetContextHint(): void {
    this.lastContextHint = '';
  }

  public applyQuality(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    if (!this.sunDir) return;
    const sz = quality === 'low' ? 512 : quality === 'balanced' ? 1024 : 2048;
    if (this.sunDir.shadow.mapSize.x !== sz || this.sunDir.shadow.mapSize.y !== sz) {
      this.sunDir.shadow.mapSize.set(sz, sz);
      this.sunDir.shadow.map?.dispose();
      this.sunDir.shadow.map = null;
    }
    this.sunDir.castShadow = true;
  }

  public rebuild(): void {
    this.weatherCtrl?.dispose();
    this.weatherCtrl = null;
    disposeSceneChildren(this.scene);
    this.interactiveMeshes.length = 0;
    this.targetMap.clear();
    this.shops = [];
    this.shopMap.clear();
    this.aisles = [];
    this.blueprintCrates = [];
    this.zombies = [];
    this.flyingItems = [];
    this.droppedPacks = [];
    this.combatVfx = [];
    this.droppedInteractiveMeshes = [];
    this.gearCounterRing = null;
    this.streetInteractiveMeshes = [];
    this.homeGateMeshes = [];
    this.streetLights = [];
    this.streetBulbMats = [];
    this.puddleMeshes = [];
    this.cliffSnowGroup = null;
    this.hilltopWarmMats = [];
    this.hilltopFenceMats = [];
    this.hilltopSearchlightPivot = null;
    this.hilltopSearchlightConeMat = null;
    this.hilltopFencePulses = [];
    this.lastHilltopWeatherMode = null;
    this.activeAlarm = null;
    this.attackCooldown = 0;
    this.attackCooldownMax = 1.05;
    this.blockTimer = 0;
    this.blockCooldown = 0;
    this.blockCooldownMax = 2.2;
    this.alarmCooldown = 0;
    this.alarmCooldownMax = 1.5;
    this.playerInvuln = 0;
    this.activeShop = null;
    this.currentLocationId = 'home_gate';
    this.lastContextHint = '';

    this.isApoc = gameStore.getState().phase === 'apocalypse';
    this.scene.background = new THREE.Color(this.isApoc ? 0x0d1622 : 0x1a2538);
    this.scene.fog = new THREE.FogExp2(this.isApoc ? 0x0d1622 : 0x1a2538, 0.0085);

    this.buildLighting();
    const staticStreetGroup = new THREE.Group();
    staticStreetGroup.name = 'district_static_street';
    this.scene.add(staticStreetGroup);

    this.buildStreetPedestal(staticStreetGroup);
    this.buildHomeGateFacade();
    this.buildWestCliffAndHilltopVista();
    this.buildStreetLampsAndProps(staticStreetGroup);
    mergeStaticSubtree(staticStreetGroup, { convertToLambert: true });

    this.buildAllShops();
    if (this.isApoc) {
      this.buildZombies();
    }
    this.buildPlayer();

    this.weatherCtrl = new WeatherController({
      scene: this.scene,
      parent: this.scene,
      minX: -18.8,
      maxX: 13.8,
      minZ: -6.2,
      maxZ: 6.2,
      maxY: 7.8,
      particleCount: 132,
      ambientHemi: this.ambientHemi,
      sunDir: this.sunDir,
      streetLights: this.streetLights,
      puddleMeshes: this.puddleMeshes,
      isOccluded: (x: number, z: number) => {
        const s = this.getActiveShopDef();
        if (!s) return false;
        // Clip BOTH shop interior AND south-east camera foreground corridor so rain streaks never cross over open shelves!
        return (
          x > s.centerX - s.width / 2 - 0.85 &&
          x < s.centerX + s.width / 2 + 3.4 &&
          z > s.centerZ - s.depth / 2 &&
          z < 6.4
        );
      },
      onLightningFlash: () => sfx.playThunder(),
    });
    const initialWeather = gameStore.getWeatherVisualMode();
    this.weatherCtrl.setMode(initialWeather);
    this.syncStreetLampBulbs(0);
    this.syncHilltopVistaWeather(initialWeather);

    gameEvents.emit('district-location-changed', this.currentLocationId);
  }

  private getActiveShopDef(): ShopBuildingDef | null {
    return this.activeShop ? SHOP_MAP[this.activeShop] : null;
  }

  private registerInteractive(
    obj: THREE.Object3D,
    target: DistrictInteractiveTarget,
    bucket?: THREE.Object3D[]
  ): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.interactiveMeshes.push(child);
        this.targetMap.set(child, target);
        if (bucket) bucket.push(child);
      }
    });
  }

  public getInteractiveMeshes(): THREE.Object3D[] {
    if (this.activeShop === null) {
      return [...this.streetInteractiveMeshes, ...this.droppedInteractiveMeshes];
    }
    const result: THREE.Object3D[] = [...this.homeGateMeshes, ...this.droppedInteractiveMeshes];
    for (const shop of this.shops) {
      if (shop.def.id === this.activeShop) {
        result.push(...shop.interiorInteractiveMeshes);
      } else {
        result.push(...shop.doorInteractiveMeshes);
      }
    }
    return result;
  }

  public getCombatHudState(): CombatHudState {
    return {
      attackCdRatio: this.attackCooldownMax > 0 ? Math.min(1, this.attackCooldown / this.attackCooldownMax) : 0,
      blockCdRatio: this.blockCooldownMax > 0 ? Math.min(1, this.blockCooldown / this.blockCooldownMax) : 0,
      blocking: this.blockTimer > 0,
      alarmCdRatio: this.alarmCooldownMax > 0 ? Math.min(1, this.alarmCooldown / this.alarmCooldownMax) : 0,
      nearbyDroppedCount: this.droppedPacks.length,
    };
  }

  /**
   * Ensures any remaining dropped item bags are safely recovered back to cart/storage before leaving DistrictScene
   * (zero permanent item loss guarantee!).
   */
  public recoverRemainingDroppedPacks(): void {
    for (let i = this.droppedPacks.length - 1; i >= 0; i--) {
      this.collectDroppedPack(this.droppedPacks[i], true);
    }
  }

  public getPlayerFocusState(): {
    position: THREE.Vector3;
    locationId: DistrictLocationId;
    activeShop: ShopId | null;
  } {
    return {
      position: this.playerGroup.position.clone(),
      locationId: this.currentLocationId,
      activeShop: this.activeShop,
    };
  }

  private buildLighting(): void {
    this.ambientHemi = new THREE.HemisphereLight(
      this.isApoc ? 0x5ca6eb : 0xfff2da,
      this.isApoc ? 0x132030 : 0x52453b,
      this.isApoc ? 0.62 : 1.02
    );
    this.scene.add(this.ambientHemi);

    this.sunDir = new THREE.DirectionalLight(this.isApoc ? 0x82caff : 0xfff0d4, this.isApoc ? 0.92 : 1.48);
    this.sunDir.position.set(12, 22, 16);
    this.sunDir.castShadow = true;
    const shadowSz = this.currentQuality === 'low' ? 512 : this.currentQuality === 'balanced' ? 1024 : 2048;
    this.sunDir.shadow.mapSize.set(shadowSz, shadowSz);
    this.sunDir.shadow.camera.left = -22;
    this.sunDir.shadow.camera.right = 18;
    this.sunDir.shadow.camera.top = 13;
    this.sunDir.shadow.camera.bottom = -12;
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 52;
    this.sunDir.shadow.bias = -0.0007;
    this.scene.add(this.sunDir);

    // Pooled 2 interior PointLights shared across whichever shop is currently open (visible always true => ZERO shader recompiles!)
    this.shopFrontLight = new THREE.PointLight(0xffefc9, 0, 8.2, 1.45);
    this.shopBackLight = new THREE.PointLight(0x52ccff, 0, 7.2, 1.5);
    this.scene.add(this.shopFrontLight, this.shopBackLight);
  }

  private buildStreetPedestal(staticStreetGroup: THREE.Group): void {
    const streetVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });

    // 1. Thick dark architectural diorama base slab (x ∈ [-14.0, +14.0], z ∈ [-6.6, +6.4])
    const baseSlab = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(28.4, 0.72, 13.4, 1, 0.09), 0x1b232e),
      streetVCMatte
    );
    baseSlab.position.set(0, -0.38, -0.1);
    baseSlab.receiveShadow = true;
    staticStreetGroup.add(baseSlab);

    // Subtle warm/cool architectural trim lip around pedestal base
    const trimLip = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(28.56, 0.1, 13.56), this.isApoc ? 0x263b52 : 0x3a4659),
      streetVCMatte
    );
    trimLip.position.set(0, -0.07, -0.1);
    trimLip.receiveShadow = true;
    staticStreetGroup.add(trimLip);

    // 2. North Commercial Lot Concrete Apron (under buildings & alleys: z ∈ [-6.4, +1.4])
    const northLot = new THREE.Mesh(
      new THREE.BoxGeometry(28.0, 0.12, 7.8),
      new THREE.MeshStandardMaterial({
        map: getCobbleStreetTexture(),
        color: this.isApoc ? 0x6f87a3 : 0xa5a098,
        roughness: this.isApoc ? 0.34 : 0.72,
      })
    );
    northLot.position.set(0, -0.04, -2.5);
    northLot.receiveShadow = true;
    staticStreetGroup.add(northLot);

    // 3. Elevated Cobblestone Sidewalk (z ∈ [+1.4, +3.4])
    const sidewalk = new THREE.Mesh(
      optimizeRoundedBox(28.0, 0.12, 2.04, 1, 0.025),
      new THREE.MeshStandardMaterial({
        map: getSidewalkTexture(this.isApoc),
        roughness: this.isApoc ? 0.32 : 0.62,
        metalness: this.isApoc ? 0.12 : 0.02,
      })
    );
    sidewalk.position.set(0, 0.0, 2.42);
    sidewalk.receiveShadow = true;
    staticStreetGroup.add(sidewalk);

    // Light concrete curb along z = +3.42
    const curb = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(28.0, 0.11, 0.14), this.isApoc ? 0x516275 : 0x9fa6b0),
      streetVCMatte
    );
    curb.position.set(0, 0.015, 3.42);
    curb.receiveShadow = true;
    staticStreetGroup.add(curb);

    // 4. Dark Asphalt Boulevard (z ∈ [+3.4, +6.2])
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(28.0, 0.08, 2.86),
      new THREE.MeshStandardMaterial({
        map: getAsphaltRoadTexture(this.isApoc),
        roughness: this.isApoc ? 0.28 : 0.72,
        metalness: this.isApoc ? 0.16 : 0.04,
      })
    );
    road.position.set(0, -0.02, 4.82);
    road.receiveShadow = true;
    staticStreetGroup.add(road);

    // Crosswalk zebra stripes near Safe House entrance (x = -11.0)
    const stripeHex = this.isApoc ? 0x8ea1b5 : 0xe8e4d8;
    for (let i = 0; i < 4; i++) {
      const z = 3.85 + i * 0.62;
      const stripe = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.15, 0.012, 0.28), stripeHex), streetVCMatte);
      stripe.position.set(-10.9, 0.026, z);
      stripe.receiveShadow = true;
      staticStreetGroup.add(stripe);
    }

    // Subtle alley glowing ground lanterns & low curbs between buildings (x = -1.5 and x = +5.9)
    const alleyBulbMat = new THREE.MeshStandardMaterial({
      color: this.isApoc ? 0xc2f0ff : 0xfff0cc,
      emissive: this.isApoc ? 0x4bc3ff : 0xffb84d,
      emissiveIntensity: 2.5,
    });
    for (const alleyX of [-1.5, 5.9]) {
      const alleyCurb = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.96, 0.24, 0.16, 1, 0.03), 0x3a4656), streetVCMatte);
      alleyCurb.position.set(alleyX, 0.14, 1.38);
      alleyCurb.receiveShadow = true;
      staticStreetGroup.add(alleyCurb);

      // Trash bin / recycling drum inside alley for rich miniature depth (castShadow pruned)
      const bin = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.54, 0.68, 0.54, 1, 0.05), 0x35594b), streetVCMatte);
      bin.position.set(alleyX, 0.36, -0.25);
      bin.receiveShadow = true;
      const lid = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.58, 0.08, 0.58), 0x273e36), streetVCMatte);
      lid.position.set(alleyX, 0.72, -0.25);
      lid.receiveShadow = true;
      staticStreetGroup.add(bin, lid);

      // Overhead alley wall lamp glowing warmly/coolly
      const alleyBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), alleyBulbMat);
      alleyBulb.position.set(alleyX, 2.55, 0.85);
      staticStreetGroup.add(alleyBulb);
    }

    // Stone retaining border along north-west foothills (x ∈ [-13.3, -9.65], transitions smoothly into west granite cliff!)
    const curbWall = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(3.55, 0.34, 0.24, 1, 0.04), 0x3a4452),
      streetVCMatte
    );
    curbWall.position.set(-11.45, 0.18, 1.38);
    curbWall.receiveShadow = true;
    staticStreetGroup.add(curbWall);
  }

  /**
   * West End (HOME_GATE_POS at x = -12.2, z = 2.9) — Mountain-Road Checkpoint Entrance & Return Pad!
   */
  private buildHomeGateFacade(): void {
    const facadeGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      color: 0xaab5c2,
      roughness: 0.78,
    });
    const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.48 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d4,
      emissive: 0xffb338,
      emissiveIntensity: 3.1,
      roughness: 0.14,
    });

    // Twin fortified concrete-steel checkpoint gateposts flanking the ascending mountain road mouth
    const gateVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const postZList = [HOME_GATE_POS.z - 1.18, HOME_GATE_POS.z + 1.18];
    for (const pz of postZList) {
      const plinth = new THREE.Mesh(optimizeRoundedBox(0.62, 0.56, 0.62, 1, 0.04), hazardMat);
      plinth.position.set(-13.15, 0.3, pz);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const pillar = new THREE.Mesh(optimizeRoundedBox(0.48, 2.05, 0.48, 1, 0.04), concreteMat);
      pillar.position.set(-13.15, 1.56, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const cap = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.56, 0.14, 0.56, 1, 0.03), 0x28313d), gateVCMatte);
      cap.position.set(-13.15, 2.62, pz);
      cap.receiveShadow = true;

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), beaconMat);
      beacon.position.set(-13.15, 2.8, pz);
      facadeGroup.add(plinth, pillar, cap, beacon);
    }

    // Overhead checkpoint gantry beam + illuminated mountain-road sign facing east toward town!
    const gantry = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.36, 0.24, 2.95, 1, 0.03), 0x28313d), gateVCMatte);
    gantry.position.set(-13.15, 2.48, HOME_GATE_POS.z);
    gantry.castShadow = true;
    gantry.receiveShadow = true;

    const signTex = getCheckpointSignTexture(this.isApoc);
    const signBack = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.14, 0.68, 2.42, 1, 0.03), 0x28313d), gateVCMatte);
    signBack.position.set(-12.96, 2.52, HOME_GATE_POS.z);
    signBack.receiveShadow = true;
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 0.56),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    signFace.rotation.y = Math.PI / 2;
    signFace.position.set(-12.88, 2.52, HOME_GATE_POS.z);
    facadeGroup.add(gantry, signBack, signFace);

    // Yellow-black striped raising barrier arm pivoted cleanly at north gatepost
    const barrierHousing = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.34, 0.68, 0.3, 1, 0.03), 0xd99026), gateVCMatte);
    barrierHousing.position.set(-13.02, 0.64, HOME_GATE_POS.z - 0.88);
    barrierHousing.receiveShadow = true;
    const barrierPivot = new THREE.Group();
    barrierPivot.position.set(-12.98, 0.92, HOME_GATE_POS.z - 0.88);
    barrierPivot.rotation.x = -0.42; // Raised at a welcoming angle above the mountain road!
    const barrierArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.15), hazardMat);
    barrierArm.position.set(0, 0, 1.02);
    const armTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), beaconMat);
    armTip.position.set(0, 0, 2.08);
    barrierPivot.add(barrierArm, armTip);
    facadeGroup.add(barrierHousing, barrierPivot);

    // Single warm checkpoint PointLight (reusing existing home-gate slot — ZERO extra PointLights!)
    const gateLight = new THREE.PointLight(0xffbe55, 2.25, 7.2, 1.45);
    gateLight.position.set(-12.45, 2.35, HOME_GATE_POS.z);
    facadeGroup.add(gateLight);

    // Yellow-black hazard threshold strip
    const hazardStep = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 2.1), hazardMat);
    hazardStep.position.set(-12.92, 0.065, HOME_GATE_POS.z);
    hazardStep.receiveShadow = true;
    facadeGroup.add(hazardStep);

    // Glowing emerald/amber return pad centered at HOME_GATE_POS (-12.2, 0, 2.9)
    const padBase = new THREE.Mesh(
      optimizeRoundedBox(1.18, 0.08, 1.72, 1, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0x2da662,
        emissive: 0x35e07d,
        emissiveIntensity: 0.78,
        roughness: 0.34,
      })
    );
    padBase.position.set(HOME_GATE_POS.x, 0.075, HOME_GATE_POS.z);
    padBase.receiveShadow = true;

    const padTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.04, 1.8),
      new THREE.MeshStandardMaterial({
        color: 0xffd275,
        emissive: 0xffae33,
        emissiveIntensity: 1.35,
        roughness: 0.25,
      })
    );
    padTrim.position.set(HOME_GATE_POS.x, 0.055, HOME_GATE_POS.z);
    facadeGroup.add(padBase, padTrim);

    this.scene.add(facadeGroup);
    // Batch checkpoint parts sharing materials BEFORE registering home_gate raycast targets!
    mergeStaticSubtree(facadeGroup, { convertToLambert: true });
    facadeGroup.userData.noMerge = true;
    const target: DistrictInteractiveTarget = { type: 'home_gate', id: 'home_gate' };
    this.registerInteractive(facadeGroup, target, this.homeGateMeshes);
    this.streetInteractiveMeshes.push(...this.homeGateMeshes);
  }

  /**
   * Towering West Granite Cliffside (x ∈ [-19.4, -13.4], y = 0..+4.7), Ascending Switchback Mountain Road,
   * 7 Stylized Pine Trees with Blizzard Snow Caps, and Glowing Miniature Hilltop Safe House Vista!
   * ZERO extra PointLights (pure high-emissive Bloom + volumetric searchlight cone for blazing 60fps).
   */
  private buildWestCliffAndHilltopVista(): void {
    const cliffGroup = new THREE.Group();
    cliffGroup.name = 'district_west_cliff_vista';
    this.scene.add(cliffGroup);

    const staticCliffGroup = new THREE.Group();
    staticCliffGroup.name = 'district_static_cliff';
    cliffGroup.add(staticCliffGroup);

    const cliffSnowGroup = new THREE.Group();
    cliffSnowGroup.name = 'district_cliff_snow';
    cliffGroup.add(cliffSnowGroup);
    this.cliffSnowGroup = cliffSnowGroup;

    const cliffVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const cliffVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.65 });

    // Extend dark diorama base pedestal cleanly beneath the west cliff massif
    const westBase = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(6.3, 0.72, 13.4, 1, 0.09), 0x1b232e),
      cliffVCMatte
    );
    westBase.position.set(-16.85, -0.38, -0.1);
    westBase.receiveShadow = true;
    const westTrim = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(6.46, 0.1, 13.56), this.isApoc ? 0x263b52 : 0x3a4659),
      cliffVCMatte
    );
    westTrim.position.set(-16.85, -0.07, -0.1);
    westTrim.receiveShadow = true;
    staticCliffGroup.add(westBase, westTrim);

    const mossHex = this.isApoc ? 0x264b3b : 0x386e4c;
    const snowMat = mat(0xeaf7ff, 0.34, 0.04, { emissive: 0x8cc9f0, emissiveIntensity: 0.25 });

    // 1. Multi-tiered Sculpted Granite Cliff Massif (vertex-colored single Lambert batch, castShadow pruned!)
    const rockBlocks: [number, number, number, number, number, number, number, number, boolean?][] = [
      // Summit core plateau supporting the miniature Hilltop Safe House (top at y = 4.65)
      [-16.55, 2.32, -1.75, 5.5, 4.65, 6.2, 0, 0x3c4756, false],
      [-17.15, 2.34, -4.65, 4.4, 4.68, 3.1, 0.04, 0x2d3642, false],
      [-14.65, 2.3, -4.35, 2.5, 4.6, 3.4, -0.03, 0x4b5666, false],
      // Jagged cliff strata buttresses facing east toward Supermarket & south toward town street
      [-13.9, 1.85, -2.55, 1.85, 3.7, 3.8, 0.06, 0x2d3642, true],
      [-13.55, 1.35, -4.65, 1.75, 2.7, 2.8, -0.08, 0x3c4756, true],
      [-12.45, 0.72, -3.55, 2.35, 1.44, 4.3, 0.04, 0x4b5666, true],
      [-11.35, 0.32, -4.15, 2.15, 0.64, 3.4, -0.05, 0x3c4756, false],
      [-11.65, 0.38, -0.75, 2.25, 0.76, 3.1, 0.06, 0x2d3642, false],
      [-13.95, 1.4, 0.55, 1.75, 2.8, 2.1, -0.07, 0x3c4756, true],
      // South-west stepped cliff crags cradling the ascending switchback road
      [-17.7, 1.12, 2.05, 3.3, 2.24, 3.4, 0.03, 0x2d3642, false],
      [-16.2, 1.42, 3.85, 3.8, 2.84, 2.7, -0.06, 0x3c4756, true],
      [-18.25, 0.78, 4.45, 2.35, 1.56, 2.3, 0.08, 0x4b5666, true],
      [-14.9, 0.56, 4.55, 2.1, 1.12, 1.85, -0.05, 0x2d3642, false],
    ];

    for (const [bx, by, bz, bw, bh, bd, ry, bHex, addSnowCap] of rockBlocks) {
      const block = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(bw, bh, bd, 1, 0.14), bHex), cliffVCMatte);
      block.position.set(bx, by, bz);
      block.rotation.y = ry;
      block.receiveShadow = true;
      staticCliffGroup.add(block);

      // Subtle mossy alpine cap on exposed ledges
      if (addSnowCap) {
        const moss = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(bw * 0.88, 0.12, bd * 0.88, 1, 0.04), mossHex), cliffVCMatte);
        moss.position.set(bx, by + bh / 2 + 0.03, bz);
        moss.rotation.y = ry;
        moss.receiveShadow = true;
        staticCliffGroup.add(moss);

        const snowCap = new THREE.Mesh(optimizeRoundedBox(bw * 0.9, 0.14, bd * 0.9, 1, 0.05), snowMat);
        snowCap.position.set(bx, by + bh / 2 + 0.07, bz);
        snowCap.rotation.y = ry;
        cliffSnowGroup.add(snowCap);
      }
    }

    // 2. Paved Ascending Switchback Mountain Road Ramp (x = -13.0 -> -17.5, y = 0 -> +4.4)
    const roadAsphaltHex = this.isApoc ? 0x1c2530 : 0x2d3642;
    const dashHex = this.isApoc ? 0xb59138 : 0xf2c144;
    const markerGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff0cc,
      emissive: 0xffb338,
      emissiveIntensity: 2.6,
    });

    const addRoadSegment = (from: THREE.Vector3, to: THREE.Vector3, width: number, markers: number) => {
      const delta = to.clone().sub(from);
      const length = delta.length();
      const horizLen = Math.hypot(delta.x, delta.z);
      const mid = from.clone().add(to).multiplyScalar(0.5);

      const segGroup = new THREE.Group();
      segGroup.position.copy(mid);
      segGroup.rotation.order = 'YXZ';
      segGroup.rotation.y = Math.atan2(delta.x, delta.z);
      segGroup.rotation.x = -Math.atan2(delta.y, Math.max(0.01, horizLen));

      const deck = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(width, 0.16, length + 0.25, 1, 0.03), roadAsphaltHex), cliffVCMatte);
      deck.receiveShadow = true;
      segGroup.add(deck);

      // Dashed yellow center road markings
      const dashCount = Math.max(2, Math.floor(length / 0.78));
      for (let i = 0; i < dashCount; i++) {
        const t = (i + 0.5) / dashCount - 0.5;
        const dash = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.09, 0.02, 0.34), dashHex), cliffVCMatte);
        dash.position.set(0, 0.086, t * length);
        dash.receiveShadow = true;
        segGroup.add(dash);
      }

      // Silver steel guardrails + glowing amber road marker posts along edges (castShadow pruned)
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.06, 0.07, length + 0.1), 0xc2d0dc), cliffVCMetal);
        rail.position.set(side * (width / 2 - 0.08), 0.26, 0);
        rail.receiveShadow = true;
        segGroup.add(rail);
        for (let m = 0; m < markers; m++) {
          const mt = markers === 1 ? 0 : m / (markers - 1) - 0.5;
          const post = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.03, 0.035, 0.34, 6), 0xc2d0dc), cliffVCMetal);
          post.position.set(side * (width / 2 - 0.08), 0.18, mt * (length - 0.4));
          post.receiveShadow = true;
          segGroup.add(post);
          if (side === -1) {
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), markerGlowMat);
            bulb.position.set(side * (width / 2 - 0.08), 0.38, mt * (length - 0.4));
            segGroup.add(bulb);
          }
        }
      }

      staticCliffGroup.add(segGroup);
    };

    // Lower entry apron directly behind checkpoint gate
    addRoadSegment(new THREE.Vector3(-12.9, 0.04, 2.9), new THREE.Vector3(-14.25, 0.22, 2.88), 1.72, 2);
    // Lower switchback ramp climbing westward up the cliffside
    addRoadSegment(new THREE.Vector3(-14.1, 0.2, 2.86), new THREE.Vector3(-17.35, 2.26, 2.42), 1.48, 3);

    // Mid-cliff hairpin turnout landing terrace
    const hairpinPad = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(1.12, 1.24, 0.22, 14), roadAsphaltHex), cliffVCMatte);
    hairpinPad.position.set(-17.72, 2.22, 1.75);
    hairpinPad.receiveShadow = true;
    const hairpinBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), markerGlowMat);
    hairpinBeacon.position.set(-18.52, 2.68, 1.75);
    const hairpinPost = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.42, 6), 0xc2d0dc), cliffVCMetal);
    hairpinPost.position.set(-18.52, 2.46, 1.75);
    hairpinPost.receiveShadow = true;
    staticCliffGroup.add(hairpinPad, hairpinPost, hairpinBeacon);

    // Upper switchback ramp climbing smoothly from hairpin terrace up to the Hilltop Safe House gate!
    addRoadSegment(new THREE.Vector3(-17.48, 2.28, 1.22), new THREE.Vector3(-15.3, 4.52, 0.42), 1.38, 3);

    // 3. 7 Stylized Blind-Box Miniature Pine Trees + Blizzard Snow Caps (vertex-colored into single cliff batch!)
    const pineSpecs: [number, number, number, number][] = [
      [-18.85, 4.66, -4.55, 1.08],
      [-14.15, 4.66, -4.35, 0.96],
      [-18.75, 4.66, 0.28, 1.02],
      [-15.85, 2.84, 3.85, 1.12],
      [-18.35, 1.56, 4.45, 0.95],
      [-12.25, 1.44, -3.55, 1.05],
      [-11.05, 0.74, -0.75, 0.92],
    ];

    for (const [px, py, pz, scale] of pineSpecs) {
      const tree = new THREE.Group();
      tree.position.set(px, py, pz);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.12, 0.46, 7), 0x5c3e29), cliffVCMatte);
      trunk.position.y = 0.23;
      const tier1 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.46, 0.66, 7), 0x1f4f38), cliffVCMatte);
      tier1.position.y = 0.68;
      const tier2 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.36, 0.58, 7), 0x286646), cliffVCMatte);
      tier2.position.y = 1.06;
      const tier3 = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.24, 0.48, 7), 0x327a52), cliffVCMatte);
      tier3.position.y = 1.4;
      tree.add(trunk, tier1, tier2, tier3);
      tree.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticCliffGroup.add(tree);

      // Blizzard snow cap cone overlay placed in merged snow batch group
      const snowCone = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.36, 7), snowMat);
      snowCone.position.set(px, py + 1.5 * scale, pz);
      snowCone.scale.setScalar(scale);
      snowCone.receiveShadow = true;
      cliffSnowGroup.add(snowCone);
    }

    // 4. Glowing Miniature Hilltop Safe House Vista perched atop the cliff (x = -16.5, y = +4.65, z = -1.6)
    this.buildHilltopFortressVista(cliffGroup, staticCliffGroup, cliffSnowGroup, cliffVCMatte, cliffVCMetal, mossHex, snowMat);

    // Batch ALL static cliff granite, switchback road, pines & hilltop static structure (~115 meshes -> ~4 calls!)
    mergeStaticSubtree(staticCliffGroup, { convertToLambert: true });

    // Batch ALL 16 blizzard snow-cap meshes into 1 SINGLE Draw Call, hidden until blizzard!
    mergeStaticSubtree(cliffSnowGroup, { convertToLambert: true });
    cliffSnowGroup.userData.noMerge = true;
    cliffSnowGroup.visible = false;
  }

  private buildHilltopFortressVista(
    parent: THREE.Group,
    staticCliffGroup: THREE.Group,
    cliffSnowGroup: THREE.Group,
    cliffVCMatte: THREE.MeshLambertMaterial,
    cliffVCMetal: THREE.MeshStandardMaterial,
    mossHex: number,
    snowMat: THREE.MeshStandardMaterial
  ): void {
    const summitOrigin = new THREE.Vector3(-16.5, 4.65, -1.6);

    const summitStatic = new THREE.Group();
    summitStatic.position.copy(summitOrigin);
    staticCliffGroup.add(summitStatic);

    const summitSnowSub = new THREE.Group();
    summitSnowSub.position.copy(summitOrigin);
    cliffSnowGroup.add(summitSnowSub);

    const summitDynamic = new THREE.Group();
    summitDynamic.position.copy(summitOrigin);
    summitDynamic.userData.noMerge = true;
    parent.add(summitDynamic);

    // Separate batch group for dynamically mutated emissive materials (convertToLambert: false preserves references!)
    const hilltopEmissiveGroup = new THREE.Group();
    hilltopEmissiveGroup.position.copy(summitOrigin);
    parent.add(hilltopEmissiveGroup);

    // Alpine grassy compound plateau + blizzard snow blanket
    const grassPad = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(4.85, 0.14, 4.55, 1, 0.04), mossHex), cliffVCMatte);
    grassPad.position.y = 0.05;
    grassPad.receiveShadow = true;
    const summitSnow = new THREE.Mesh(optimizeRoundedBox(4.78, 0.09, 4.48, 1, 0.03), snowMat);
    summitSnow.position.y = 0.11;
    summitStatic.add(grassPad);
    summitSnowSub.add(summitSnow);

    // Compact ~0.42-scale iconic silhouette of YOUR OWN 3A Safe House!
    const houseStatic = new THREE.Group();
    houseStatic.position.set(-0.22, 0.12, -0.22);
    summitStatic.add(houseStatic);

    const houseEmissive = new THREE.Group();
    houseEmissive.position.set(-0.22, 0.12, -0.22);
    hilltopEmissiveGroup.add(houseEmissive);

    const houseSnowSub = new THREE.Group();
    houseSnowSub.position.set(-0.22, 0.12, -0.22);
    summitSnowSub.add(houseSnowSub);

    const roofTrim = mat(0x2d3744, 0.48, 0.45);

    // 1F Living Lounge & Armored Bunker Body
    const mainBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(2.85, 1.05, 1.95, 1, 0.06), 0x9ca5b0), cliffVCMatte);
    mainBody.position.y = 0.52;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    const roofCap = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.96, 0.14, 2.06), 0x2d3744), cliffVCMetal);
    roofCap.position.y = 1.08;
    roofCap.receiveShadow = true;
    const woodBase = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.92, 0.18, 2.02), 0x8c5f38), cliffVCMatte);
    woodBase.position.y = 0.12;
    woodBase.receiveShadow = true;
    houseStatic.add(mainBody, roofCap, woodBase);

    // Mini armored entrance door on south-east wing
    const miniDoor = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.46, 0.74, 0.08), 0x3a4757), cliffVCMetal);
    miniDoor.position.set(0.95, 0.44, 0.98);
    miniDoor.receiveShadow = true;
    houseStatic.add(miniDoor);

    // Warm Amber Glowing 1F Living Lounge Panoramic Windows (emissive: 0xffba52, blazing in blackout!)
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d4,
      emissive: 0xffba52,
      emissiveIntensity: 2.65,
      roughness: 0.16,
    });
    warmWindowMat.userData.noDedupe = true;
    this.hilltopWarmMats.push(warmWindowMat);

    const southWin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.5, 0.06), warmWindowMat);
    southWin.position.set(-0.32, 0.58, 0.98);
    const eastWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 1.24), warmWindowMat);
    eastWin.position.set(1.43, 0.58, -0.05);
    houseEmissive.add(southWin, eastWin);

    // Fairy-Light Eaves Rim glowing warmly along the 1F roofline!
    const fairyMat = new THREE.MeshStandardMaterial({
      color: 0xfff7dc,
      emissive: 0xffcf66,
      emissiveIntensity: 3.1,
    });
    fairyMat.userData.noDedupe = true;
    this.hilltopWarmMats.push(fairyMat);
    const bulbGeo = new THREE.SphereGeometry(0.048, 6, 5);
    for (let i = 0; i < 6; i++) {
      const fx = -1.25 + i * 0.5;
      const b = new THREE.Mesh(bulbGeo, fairyMat);
      b.position.set(fx, 1.0, 1.06);
      houseEmissive.add(b);
    }
    for (let i = 0; i < 4; i++) {
      const fz = -0.75 + i * 0.5;
      const b = new THREE.Mesh(bulbGeo, fairyMat);
      b.position.set(1.5, 1.0, fz);
      houseEmissive.add(b);
    }

    // Raised 2F Glowing Magenta-Violet Glass Hydroponic Greenhouse!
    const greenFrame = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.58, 0.68, 1.18, 1, 0.04), 0xebf3fa), cliffVCMatte);
    greenFrame.position.set(-0.46, 1.48, -0.22);
    greenFrame.receiveShadow = true;
    const greenGlassMat = new THREE.MeshStandardMaterial({
      color: 0xf7d4ff,
      emissive: 0xe066ff,
      emissiveIntensity: 2.35,
      transparent: true,
      opacity: 0.78,
      roughness: 0.14,
    });
    greenGlassMat.userData.noDedupe = true;
    this.hilltopWarmMats.push(greenGlassMat);
    const greenGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 1.08), greenGlassMat);
    greenGlass.position.set(-0.46, 1.48, -0.22);
    const greenRidge = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.62, 0.1, 0.18), 0xdde8f2), cliffVCMatte);
    greenRidge.position.set(-0.46, 1.84, -0.22);
    greenRidge.receiveShadow = true;
    // Tiny vivid green hydroponic crops visible inside the glowing greenhouse!
    const cropMat = mat(0x5ce86e, 0.45, 0, { emissive: 0x2ab847, emissiveIntensity: 0.8 });
    const cropBed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.72), cropMat);
    cropBed.position.set(-0.46, 1.32, -0.22);
    houseStatic.add(greenFrame, greenRidge, cropBed);
    houseEmissive.add(greenGlass);

    // Rooftop Tilted Sapphire Solar Panel Array catching the moonlight
    const pvCellMat = new THREE.MeshStandardMaterial({
      color: 0x1a4d8f,
      emissive: 0x2a8cff,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.55,
    });
    for (let p = 0; p < 2; p++) {
      const panel = new THREE.Group();
      panel.position.set(0.72, 1.24, -0.45 + p * 0.68);
      panel.rotation.x = 0.28;
      const frame = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.78, 0.05, 0.52), 0xcfdce8), cliffVCMetal);
      frame.receiveShadow = true;
      const cell = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.058, 0.44), pvCellMat);
      panel.add(frame, cell);
      houseStatic.add(panel);
    }

    // Snow caps on the miniature hilltop safe house roof & greenhouse ridge (blizzard only!)
    const houseSnow1 = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.1, 2.02), snowMat);
    houseSnow1.position.set(0, 1.18, 0);
    const houseSnow2 = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 1.22), snowMat);
    houseSnow2.position.set(-0.46, 1.88, -0.22);
    houseSnowSub.add(houseSnow1, houseSnow2);

    // 5. Surrounding 360° Glowing Cyan-Blue Electric Perimeter Fence Ring (emissive: 0x4ef2ff)
    const fenceGlowMat = new THREE.MeshStandardMaterial({
      color: 0xd9fcff,
      emissive: 0x4ef2ff,
      emissiveIntensity: 2.9,
      roughness: 0.14,
    });
    fenceGlowMat.userData.noDedupe = true;
    this.hilltopFenceMats.push(fenceGlowMat);

    const fx = 2.25;
    const fz = 2.08;
    const fencePosts: [number, number][] = [
      [-fx, -fz],
      [-0.75, -fz],
      [0.75, -fz],
      [fx, -fz],
      [fx, -0.7],
      [fx, 0.7],
      [fx, fz],
      [-fx, -0.7],
      [-fx, 0.7],
      [-fx, fz],
      [-0.75, fz],
      [0.55, fz],
    ];
    for (const [px, pz] of fencePosts) {
      const post = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.035, 0.04, 0.7, 6), 0x323d4a), cliffVCMetal);
      post.position.set(px, 0.45, pz);
      post.receiveShadow = true;
      const ins = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), fenceGlowMat);
      ins.position.set(px, 0.82, pz);
      summitStatic.add(post);
      hilltopEmissiveGroup.add(ins);
    }

    // Twin continuous glowing cyan energized electric wires around all 4 compound sides (gap at summit gate)
    for (const wy of [0.56, 0.78]) {
      const northWire = new THREE.Mesh(new THREE.BoxGeometry(fx * 2, 0.035, 0.035), fenceGlowMat);
      northWire.position.set(0, wy, -fz);
      const westWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
      westWire.position.set(-fx, wy, 0);
      const eastWire = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, fz * 2), fenceGlowMat);
      eastWire.position.set(fx, wy, 0);
      const southLeftWire = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.035, 0.035), fenceGlowMat);
      southLeftWire.position.set(-0.85, wy, fz);
      hilltopEmissiveGroup.add(northWire, westWire, eastWire, southLeftWire);
    }

    // 2 Tiny animated cyan electric pulse orbs zipping smoothly around the hilltop perimeter wire!
    const pulseMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x70f8ff,
      emissiveIntensity: 4.4,
    });
    pulseMat.userData.noDedupe = true;
    this.hilltopFenceMats.push(pulseMat);
    for (let i = 0; i < 2; i++) {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), pulseMat);
      orb.position.set(-fx, 0.78, -fz);
      orb.userData.noMerge = true;
      summitDynamic.add(orb);
      this.hilltopFencePulses.push({ mesh: orb, t: i * 0.5 });
    }

    // 6. Mini Hilltop Guard Watchtower + Gently Sweeping Translucent Amber Searchlight Cone!
    const towerStatic = new THREE.Group();
    towerStatic.position.set(1.92, 0.1, 1.62);
    summitStatic.add(towerStatic);

    const towerEmissive = new THREE.Group();
    towerEmissive.position.set(1.92, 0.1, 1.62);
    hilltopEmissiveGroup.add(towerEmissive);

    for (const lx of [-0.22, 0.22]) {
      for (const lz of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.025, 0.035, 1.38, 6), 0x323d4a), cliffVCMetal);
        leg.position.set(lx, 0.69, lz);
        leg.receiveShadow = true;
        towerStatic.add(leg);
      }
    }
    const booth = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.68, 0.52, 0.68, 1, 0.04), 0x3a4654), cliffVCMatte);
    booth.position.y = 1.56;
    booth.receiveShadow = true;
    const boothRoof = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.8, 0.1, 0.8), 0x2d3744), cliffVCMetal);
    boothRoof.position.y = 1.86;
    boothRoof.receiveShadow = true;
    const boothGlow = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.18, 0.71), warmWindowMat);
    boothGlow.position.y = 1.58;
    towerStatic.add(booth, boothRoof);
    towerEmissive.add(boothGlow);

    // Batch all static hilltop glowing windows, fairy lights & cyan fence wires preserving exact mutated material refs!
    mergeStaticSubtree(hilltopEmissiveGroup, { convertToLambert: false });
    hilltopEmissiveGroup.userData.noMerge = true;

    // Sweeping Searchlight Pivot mounted under the watchtower eaves, angled down-east over the cliff & road!
    const pivot = new THREE.Group();
    pivot.position.set(1.92 + 0.18, 0.1 + 1.46, 1.62 + 0.22);
    pivot.userData.noMerge = true;
    summitDynamic.add(pivot);
    this.hilltopSearchlightPivot = pivot;

    const headGroup = new THREE.Group();
    headGroup.rotation.order = 'YXZ';
    headGroup.rotation.y = 0.55; // Facing SE toward the mountain road & town entrance!
    headGroup.rotation.x = 0.58; // Angled downward toward the switchback road & cliff slope!
    pivot.add(headGroup);

    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 8), roofTrim);
    lampHousing.rotation.x = Math.PI / 2;
    const lampLens = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0xffcc66,
        emissiveIntensity: 4.0,
      })
    );
    lampLens.position.set(0, 0, 0.11);
    headGroup.add(lampHousing, lampLens);

    // Translucent volumetric additive searchlight beam cone scanning the mountain slope (cached shared alpha gradient!)
    const beamAlphaTex = makeDistrictTex('district_hilltop_beam_alpha', 32, 128, (bctx) => {
      const bgrad = bctx.createLinearGradient(0, 0, 0, 128);
      bgrad.addColorStop(0.0, '#ffffff');
      bgrad.addColorStop(0.2, '#c0c0c0');
      bgrad.addColorStop(0.58, '#424242');
      bgrad.addColorStop(0.88, '#0f0f0f');
      bgrad.addColorStop(1.0, '#000000');
      bctx.fillStyle = bgrad;
      bctx.fillRect(0, 0, 32, 128);
    });

    const coneLen = 4.8;
    const coneGeo = new THREE.ConeGeometry(1.12, coneLen, 16, 1, true);
    coneGeo.translate(0, -coneLen / 2, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffd57a,
      alphaMap: beamAlphaTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    coneMat.userData.noDedupe = true;
    this.hilltopSearchlightConeMat = coneMat;
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.set(0, 0, 0.11);
    headGroup.add(coneMesh);
  }

  private syncHilltopVistaWeather(mode: WeatherVisualMode): void {
    this.lastHilltopWeatherMode = mode;

    // 1. Single merged blizzard snow-cap batch across west cliff ledges, 7 pine trees & hilltop roof!
    if (this.cliffSnowGroup) {
      this.cliffSnowGroup.visible = mode === 'blizzard';
    }

    // 2. Blackout dramatic contrast: valley streetlamps go dark while Hilltop Safe House & Cyan Fence blaze!
    const isBlackout = mode === 'blackout';
    const isBloodMoon = mode === 'blood_moon';
    for (const m of this.hilltopWarmMats) {
      m.emissiveIntensity = isBlackout ? 3.7 : 2.65;
    }
    for (const m of this.hilltopFenceMats) {
      m.emissiveIntensity = isBlackout ? 4.4 : isBloodMoon ? 3.5 : 2.9;
    }
    if (this.hilltopSearchlightConeMat) {
      this.hilltopSearchlightConeMat.color.setHex(isBloodMoon ? 0xff7a66 : 0xffd57a);
      this.hilltopSearchlightConeMat.opacity = isBlackout ? 0.28 : isBloodMoon ? 0.24 : 0.2;
    }
  }

  private buildStreetLampsAndProps(staticStreetGroup: THREE.Group): void {
    // 4 Glowing Retro Streetlamps along the sidewalk curb (z = 3.28)
    // Static poles/hoods batch into staticStreetGroup; dynamic glowing globes + PointLights stay unmerged!
    const lampXs = [-10.2, -1.5, 5.9, 13.35];
    const poleMat = mat(0x28323e, 0.42, 0.68);
    const lampHex = this.isApoc ? 0x62d0ff : 0xffca75;
    const globeColor = this.isApoc ? 0xd9f6ff : 0xfff5db;

    lampXs.forEach((lx) => {
      const lampStatic = new THREE.Group();
      lampStatic.position.set(lx, 0.05, 3.28);

      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.38, 8), poleMat);
      pedestal.position.y = 0.19;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 3.15, 8), poleMat);
      post.position.y = 1.85;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.62), poleMat);
      arm.position.set(0, 3.4, 0.24);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 10), poleMat);
      hood.position.set(0, 3.36, 0.46);
      lampStatic.add(pedestal, post, arm, hood);
      lampStatic.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(lampStatic);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: globeColor,
        emissive: lampHex,
        emissiveIntensity: this.isApoc ? 2.5 : 2.9,
        roughness: 0.14,
      });
      bulbMat.userData.noDedupe = true;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), bulbMat);
      globe.position.set(lx, 3.27, 3.74);
      globe.userData.noMerge = true;

      const pt = new THREE.PointLight(lampHex, this.isApoc ? 1.85 : 2.35, 9.8, 1.5);
      pt.position.set(lx, 3.1, 3.8);

      this.streetLights.push(pt);
      this.streetBulbMats.push(bulbMat);
      this.scene.add(globe, pt);
    });

    // Cozy Street Props tucked neatly against storefront edges (vertex-colored into single matte street batch!)
    const propVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });

    // 1. Curb planters with rounded stylized bushes
    const bushHex = this.isApoc ? 0x2d694c : 0x45a856;
    for (const [px, pz] of [
      [-9.35, 1.66],
      [-2.32, 1.66],
      [-0.65, 1.66],
      [5.05, 1.66],
    ]) {
      const p = new THREE.Group();
      p.position.set(px, 0.06, pz);
      const box = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.56, 0.34, 0.42, 1, 0.04), 0x7c5439), propVCMatte);
      box.position.y = 0.17;
      const bush = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.24, 10, 8), bushHex), propVCMatte);
      bush.scale.set(1.15, 0.9, 0.95);
      bush.position.y = 0.42;
      p.add(box, bush);
      if (!this.isApoc) {
        const fl = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.055, 6, 5), 0xffc94d), propVCMatte);
        fl.position.set(0.08, 0.56, 0.12);
        p.add(fl);
      }
      p.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(p);
    }

    // 2. Retro Glowing Drink Vending Machine outside Supermarket west storefront (x = -8.35, z = 1.68)
    const vend = new THREE.Group();
    vend.position.set(-8.35, 0.06, 1.68);
    const vendBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.84, 1.48, 0.52, 1, 0.05), 0xd43838), propVCMatte);
    vendBody.position.y = 0.74;
    const vendGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.78, 0.06),
      new THREE.MeshStandardMaterial({
        color: 0xe6f8ff,
        emissive: this.isApoc ? 0x52c8ff : 0xffdf99,
        emissiveIntensity: this.isApoc ? 1.5 : 1.9,
        roughness: 0.16,
      })
    );
    vendGlass.position.set(0, 0.95, 0.25);
    const vendSlot = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.56, 0.22, 0.06), 0x222933), propVCMatte);
    vendSlot.position.set(0, 0.28, 0.25);
    vend.add(vendBody, vendGlass, vendSlot);
    vend.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(vend);

    // 3. Cozy Street Bench outside Pharmacy east wall (x = 4.18, z = 1.72)
    const bench = new THREE.Group();
    bench.position.set(4.18, 0.06, 1.72);
    const seat = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.12, 0.09, 0.38), 0x9b6b42), propVCMatte);
    seat.position.y = 0.34;
    const back = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.12, 0.34, 0.07), 0x9b6b42), propVCMatte);
    back.position.set(0, 0.56, -0.16);
    for (const bx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.34), poleMat);
      leg.position.set(bx, 0.17, 0);
      bench.add(leg);
    }
    bench.add(seat, back);
    bench.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(bench);

    // 4. Stacked Paint Drums outside Hardware Store (x = 12.6, z = 1.74)
    const drumGroup = new THREE.Group();
    drumGroup.position.set(12.6, 0.06, 1.74);
    const drum1 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 10), 0xe87b2c), propVCMatte);
    drum1.position.set(-0.22, 0.26, 0);
    const drum2 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 10), 0x3a7bc8), propVCMatte);
    drum2.position.set(0.22, 0.26, 0.06);
    const drumTop = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 10), 0xf2c23a), propVCMatte);
    drumTop.position.set(0, 0.68, 0.02);
    drumGroup.add(drum1, drum2, drumTop);
    drumGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(drumGroup);

    // 5. Boulevard Weather Puddles (managed live by WeatherController across all 7 modes!)
    for (const [px, pz, rx, rz] of [
      [-7.2, 4.4, 1.4, 0.7],
      [-0.4, 5.2, 1.65, 0.85],
      [4.8, 4.1, 1.25, 0.65],
      [10.2, 5.1, 1.55, 0.78],
    ]) {
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x325a82,
        roughness: 0.08,
        metalness: 0.42,
        transparent: true,
        opacity: 0.62,
      });
      puddleMat.userData.noDedupe = true;
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 16), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.scale.set(rx, rz, 1);
      puddle.position.set(px, 0.028, pz);
      puddle.visible = this.isApoc;
      puddle.userData.noMerge = true;
      this.scene.add(puddle);
      this.puddleMeshes.push(puddle);
    }

    // 6. Apocalypse Street Storytelling: overturned cart & glowing hazard cones (batched into staticStreetGroup!)
    if (this.isApoc) {
      const { group: overturnedCart } = createToyShoppingCart();
      overturnedCart.position.set(-0.85, 0.24, 5.35);
      overturnedCart.rotation.set(0.25, 0.8, 1.45);
      overturnedCart.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(overturnedCart);

      // Orange traffic cones along far boulevard curb
      const bandMat = mat(0xfff6e0, 0.3, 0, { emissive: 0xffd27d, emissiveIntensity: 0.6 });
      for (const [cx, cz] of [
        [-12.2, 5.7],
        [2.6, 5.8],
        [12.8, 5.6],
      ]) {
        const cone = new THREE.Mesh(colorizeGeo(new THREE.ConeGeometry(0.16, 0.44, 8), 0xff6b26), propVCMatte);
        cone.position.set(cx, 0.24, cz);
        cone.receiveShadow = true;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.1, 8), bandMat);
        band.position.set(cx, 0.26, cz);
        staticStreetGroup.add(cone, band);
      }
    }
  }

  private buildAllShops(): void {
    for (const def of SHOP_BUILDINGS) {
      this.buildShopBuilding(def);
    }
  }

  private buildShopBuilding(def: ShopBuildingDef): void {
    const root = new THREE.Group();
    root.name = `shop_${def.id}`;
    root.position.set(def.centerX, 0, def.centerZ);
    this.scene.add(root);

    // Always-visible exterior shell (outer walls, floor visible through doorway, glowing welcome step)
    const shopShellGroup = new THREE.Group();
    shopShellGroup.name = `shop_shell_${def.id}`;
    root.add(shopShellGroup);

    // Interior-only details (hidden while roof is opaque & closed to eliminate ~90 occluded Draw Calls!)
    const interiorGroup = new THREE.Group();
    interiorGroup.name = `shop_interior_${def.id}`;
    root.add(interiorGroup);

    const interiorStaticGroup = new THREE.Group();
    interiorGroup.add(interiorStaticGroup);

    const halfW = def.width / 2;
    const halfD = def.depth / 2;
    const wallH = 3.22;
    const wallMat = mat(def.wallColor, 0.72, 0.04);
    const innerTrimMat = mat(def.accentColor, 0.42, 0.22);

    // 1. Interior Floor Slab (distinct procedural texture per shop!)
    const floorTex =
      def.floorStyle === 'market'
        ? getMarketTileTexture(this.isApoc)
        : def.floorStyle === 'pharmacy'
          ? getPharmacyFloorTexture(this.isApoc)
          : getHardwareFloorTexture(this.isApoc);
    const floorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.1, 0.1, def.depth - 0.1),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: this.isApoc ? 0.35 : 0.45,
      })
    );
    floorMesh.position.y = 0.0;
    floorMesh.receiveShadow = true;
    shopShellGroup.add(floorMesh);

    // Glowing threshold welcome strip at the open front doorway (stays visible even when roof lifts!)
    const doorStep = new THREE.Mesh(
      new THREE.BoxGeometry(def.doorWidth - 0.08, 0.04, 0.44),
      new THREE.MeshStandardMaterial({
        color: def.accentColor,
        emissive: def.accentColor,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      })
    );
    doorStep.position.set(def.doorLocalX, 0.055, halfD - 0.05);
    shopShellGroup.add(doorStep);

    // 2. Permanent Back Wall (North) + Side Walls (West & East)
    const backWall = new THREE.Mesh(optimizeRoundedBox(def.width, wallH, 0.24, 1, 0.03), wallMat);
    backWall.position.set(0, wallH / 2, -halfD + 0.12);
    backWall.castShadow = true;
    backWall.receiveShadow = true;

    const leftWall = new THREE.Mesh(optimizeRoundedBox(0.22, wallH, def.depth, 1, 0.03), wallMat);
    leftWall.position.set(-halfW + 0.11, wallH / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;

    const rightWall = new THREE.Mesh(optimizeRoundedBox(0.22, wallH, def.depth, 1, 0.03), wallMat);
    rightWall.position.set(halfW - 0.11, wallH / 2, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;

    // Interior wall accent stripe near top of back wall
    const accentBand = new THREE.Mesh(new THREE.BoxGeometry(def.width - 0.48, 0.14, 0.05), innerTrimMat);
    accentBand.position.set(0, 2.75, -halfD + 0.26);

    shopShellGroup.add(backWall, leftWall, rightWall);
    interiorStaticGroup.add(accentBand);
    mergeStaticSubtree(shopShellGroup, { convertToLambert: true });

    // 3. Internal Backroom Partition (grouped so it smoothly cuts down to a low 0.65m dwarf wall when shop roof opens!)
    const backroomPartitionGroup = new THREE.Group();
    const partLocalZ = def.backroomZ - def.centerZ;
    const backDoorW = 1.8;
    const partSegW = (def.width - 0.44 - backDoorW) / 2;
    const partMat = mat(def.wallColor, 0.68, 0.08);

    const partLeft = new THREE.Mesh(new THREE.BoxGeometry(partSegW, 2.68, 0.18), partMat);
    partLeft.position.set(-backDoorW / 2 - partSegW / 2, 1.34, partLocalZ);
    partLeft.castShadow = false;
    partLeft.receiveShadow = true;

    const partRight = new THREE.Mesh(new THREE.BoxGeometry(partSegW, 2.68, 0.18), partMat);
    partRight.position.set(backDoorW / 2 + partSegW / 2, 1.34, partLocalZ);
    partRight.castShadow = false;
    partRight.receiveShadow = true;

    const partHeader = new THREE.Mesh(new THREE.BoxGeometry(backDoorW + 0.16, 0.56, 0.2), partMat);
    partHeader.position.set(0, 2.4, partLocalZ);
    partHeader.castShadow = false;
    partHeader.receiveShadow = true;

    // Glowing backroom neon header tube
    const backNeonColor =
      def.id === 'supermarket' ? 0x52ccff : def.id === 'pharmacy' ? 0x4df0a0 : 0xff9442;
    const backNeon = new THREE.Mesh(
      new THREE.BoxGeometry(backDoorW - 0.16, 0.075, 0.09),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: backNeonColor,
        emissiveIntensity: this.isApoc ? 2.4 : 0.9,
      })
    );
    backNeon.position.set(0, 2.18, partLocalZ + 0.12);
    backroomPartitionGroup.add(partLeft, partRight, partHeader, backNeon);

    // Backroom Security Gate / Shutter (closed pre-apoc, swung open into backroom in apoc; preserved unmerged!)
    const gatePivot = new THREE.Group();
    gatePivot.position.set(-backDoorW / 2 + 0.05, 0.05, partLocalZ);
    gatePivot.userData.noMerge = true;
    const gateFrameMat = mat(0x3a4654, 0.4, 0.68);
    gateFrameMat.userData.noDedupe = true;
    const gateBar = new THREE.Mesh(new THREE.BoxGeometry(backDoorW - 0.1, 2.02, 0.07), gateFrameMat);
    gateBar.position.set((backDoorW - 0.1) / 2, 1.01, 0);

    const gateGlassMat = new THREE.MeshStandardMaterial({
      color: this.isApoc ? 0x7effbf : 0xffb36b,
      transparent: true,
      opacity: this.isApoc ? 0.26 : 0.48,
      roughness: 0.2,
      metalness: 0.08,
    });
    gateGlassMat.userData.noDedupe = true;
    const gateGlass = new THREE.Mesh(new THREE.BoxGeometry(backDoorW - 0.24, 1.82, 0.085), gateGlassMat);
    gateGlass.position.set((backDoorW - 0.1) / 2, 1.01, 0);

    const gateHazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.45 });
    gateHazardMat.userData.noDedupe = true;
    const gateHazard = new THREE.Mesh(new THREE.BoxGeometry(backDoorW - 0.2, 0.16, 0.095), gateHazardMat);
    gateHazard.position.set((backDoorW - 0.1) / 2, 1.02, 0);

    gatePivot.add(gateBar, gateGlass, gateHazard);
    if (this.isApoc) {
      // Swung wide open cleanly inside the backroom!
      gatePivot.rotation.y = Math.PI * 0.62;
    }
    backroomPartitionGroup.add(gatePivot);
    interiorGroup.add(backroomPartitionGroup);
    mergeStaticSubtree(backroomPartitionGroup, { convertToLambert: true });

    const doorInteractiveMeshes: THREE.Object3D[] = [];
    const interiorInteractiveMeshes: THREE.Object3D[] = [];

    // Backroom Floor Accent Glow Plate
    const backroomZone = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.68, 0.03, def.depth / 2 - 0.72),
      new THREE.MeshStandardMaterial({
        color: this.isApoc ? backNeonColor : 0x3b424d,
        emissive: this.isApoc ? backNeonColor : 0x000000,
        emissiveIntensity: this.isApoc ? 0.24 : 0,
        roughness: 0.42,
      })
    );
    backroomZone.position.set(0, 0.052, (partLocalZ - halfD) / 2);
    interiorStaticGroup.add(backroomZone);

    // 4. Themed Interior Centerpiece Props per Shop (static counters batched into interiorStaticGroup!)
    this.buildShopInteriorCenterpiece(def, interiorGroup, interiorStaticGroup, interiorInteractiveMeshes);
    mergeStaticSubtree(interiorStaticGroup, { convertToLambert: true });
    interiorGroup.visible = false;

    // 5. Shop Interior Light Palette (driven by 2 shared scene-level PointLights — ZERO shader recompilations!)
    const frontLightHex =
      def.id === 'pharmacy'
        ? 0xd6fff0
        : def.id === 'hardware'
          ? 0xffe0ad
          : this.isApoc
            ? 0x8ad4ff
            : 0xffefc9;
    const backLightHex = backNeonColor;

    // 6. Signature Cutaway Roof + Front Facade Group (lifts + fades out when player walks inside!)
    const cutawayRoofGroup = new THREE.Group();
    const hvacFans: THREE.Object3D[] = [];
    let neonCross: THREE.Group | undefined;

    this.buildShopCutawayFacadeAndRoof(def, cutawayRoofGroup, hvacFans, (cross) => {
      neonCross = cross;
    });
    root.add(cutawayRoofGroup);

    // Merge static roof deck, parapet, ribs, facade walls & windows BEFORE collecting cutawayMats & door targets!
    mergeStaticSubtree(cutawayRoofGroup, { convertToLambert: false });

    // Collect every material inside cutawayRoofGroup AFTER batching so opacity fade animates every merged roof mesh!
    const seenMats = new Set<THREE.Material>();
    const cutawayMats: CutawayMatEntry[] = [];
    cutawayRoofGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!seenMats.has(m)) {
            seenMats.add(m);
            m.userData.noDedupe = true;
            const castMat = m as THREE.Material & {
              opacity: number;
              transparent: boolean;
              depthWrite: boolean;
            };
            cutawayMats.push({
              mat: castMat,
              baseOpacity: typeof castMat.opacity === 'number' ? castMat.opacity : 1,
              baseTransparent: Boolean(castMat.transparent),
            });
          }
        }
      }
    });

    // Register clickable shop_door on the batched cutaway facade & signboard
    this.registerInteractive(
      cutawayRoofGroup,
      { type: 'shop_door', id: `door_${def.id}`, shopId: def.id },
      doorInteractiveMeshes
    );
    this.streetInteractiveMeshes.push(...doorInteractiveMeshes);

    // 7. Build Aisles from SHOP_BUILDINGS
    for (const aDef of def.aisles) {
      const aisle = this.buildAisle3D(def, aDef, interiorInteractiveMeshes);
      this.aisles.push(aisle);
    }

    // 8. Build Backroom Blueprint Crate for Pharmacy & Hardware!
    if (def.id === 'pharmacy' || def.id === 'hardware') {
      const crateLocalX = def.id === 'pharmacy' ? 1.65 : 1.85;
      const crateWorldPos = new THREE.Vector3(def.centerX + crateLocalX, 0, def.centerZ - 2.25);
      const crate = this.buildBlueprintCrate(def.id, crateWorldPos, interiorInteractiveMeshes);
      this.blueprintCrates.push(crate);
    }

    const runtime: ShopRuntime3D = {
      def,
      root,
      cutawayRoofGroup,
      interiorGroup,
      backroomPartitionGroup,
      cutawayMats,
      interiorLightColors: [frontLightHex, backLightHex],
      interiorBaseIntensities: [this.isApoc ? 2.1 : 2.65, this.isApoc ? 2.0 : 1.05],
      doorInteractiveMeshes,
      interiorInteractiveMeshes,
      revealProgress: 0,
      lastAppliedReveal: -1,
      hvacFans,
      neonCross,
    };
    this.shops.push(runtime);
    this.shopMap.set(def.id, runtime);
  }

  private buildShopInteriorCenterpiece(
    def: ShopBuildingDef,
    root: THREE.Group,
    shopStaticGroup: THREE.Group,
    interiorBucket: THREE.Object3D[]
  ): void {
    const counterVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });

    if (def.id === 'supermarket') {
      // Compact Supermarket Checkout Counter tucked against east front wall (batched into shopStaticGroup!)
      const g = new THREE.Group();
      g.position.set(3.05, 0.05, 2.9);

      const counter = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.76, 0.84, 1.18, 1, 0.04), 0x3a4a5e), counterVCMatte);
      counter.position.y = 0.42;
      const belt = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.46, 0.05, 0.94), 0x20262e), counterVCMatte);
      belt.position.set(-0.08, 0.86, 0);
      const register = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.32, 0.28, 0.34, 1, 0.03), 0xdde6ee), counterVCMatte);
      register.position.set(0.14, 0.98, 0.26);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.16, 0.24),
        new THREE.MeshStandardMaterial({
          color: 0xd8fff0,
          emissive: 0x4df0a0,
          emissiveIntensity: 2.0,
        })
      );
      screen.position.set(-0.02, 1.05, 0.26);
      g.add(counter, belt, register, screen);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      shopStaticGroup.add(g);
    } else if (def.id === 'pharmacy') {
      // Glass Rx Pharmacist Counter with Glowing Desk Lamp (batched into shopStaticGroup!)
      const g = new THREE.Group();
      g.position.set(1.65, 0.05, 0.45);

      const base = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.74, 0.94, 0.78, 1, 0.05), 0xf0faf6), counterVCMatte);
      base.position.y = 0.47;
      const mintTrim = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.78, 0.16, 0.82), 0x34c78a), counterVCMatte);
      mintTrim.position.y = 0.96;
      const glassShield = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.56, 0.06),
        new THREE.MeshStandardMaterial({
          color: 0xd9fff0,
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
          metalness: 0.06,
        })
      );
      glassShield.position.set(0, 1.32, 0.32);

      // Glowing emerald Rx backlit badge on front of counter
      const rxBadge = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.34, 0.05),
        new THREE.MeshStandardMaterial({
          color: 0xe6fff5,
          emissive: 0x4df0a0,
          emissiveIntensity: 2.2,
        })
      );
      rxBadge.position.set(0, 0.52, 0.4);

      // Warm glowing banker's pharmacy desk lamp on top of counter
      const lampBase = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), 0xd4a442), counterVCMatte);
      lampBase.position.set(0.52, 1.07, -0.08);
      const lampStem = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 6), 0xd4a442), counterVCMatte);
      lampStem.position.set(0.52, 1.24, -0.08);
      const lampShade = new THREE.Mesh(
        optimizeRoundedBox(0.28, 0.14, 0.18, 1, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0x35d68a,
          emissive: 0x26b874,
          emissiveIntensity: 1.6,
        })
      );
      lampShade.position.set(0.52, 1.4, -0.02);

      // Tiny pill bottles lined up on counter
      for (let i = 0; i < 3; i++) {
        const bottle = new THREE.Mesh(
          colorizeGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 8), i === 1 ? 0xff9442 : 0xffffff),
          counterVCMatte
        );
        bottle.position.set(-0.55 + i * 0.18, 1.13, -0.05);
        g.add(bottle);
      }

      g.add(base, mintTrim, glassShield, rxBadge, lampBase, lampStem, lampShade);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      shopStaticGroup.add(g);
    } else {
      // Hardware Store Wall Tool Pegboard & Heavy Workbench Counter at Front Hall North-Right (interactive gear_counter!)
      const g = new THREE.Group();
      g.position.set(1.8, 0.05, 0.45);
      const gearVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.65 });

      const benchBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.76, 0.84, 0.78, 1, 0.04), 0x323b46), gearVCMetal);
      benchBody.position.y = 0.42;
      const top = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.86, 0.12, 0.84, 1, 0.03), 0x9a693d), counterVCMatte);
      top.position.y = 0.88;

      // Industrial perforated tool pegboard standing at rear of bench
      const pegboard = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.72, 0.92, 0.07), 0x4a5562), gearVCMetal);
      pegboard.position.set(0, 1.38, -0.34);

      // Hanging wrench, saw & hammer silhouettes
      const wrench = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.09, 0.42, 0.03), 0xdce6f0), gearVCMetal);
      wrench.position.set(-0.48, 1.4, -0.28);
      wrench.rotation.z = 0.15;
      const hammerHead = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.24, 0.09, 0.06), 0x323b46), gearVCMetal);
      hammerHead.position.set(0.02, 1.56, -0.28);
      const hammerHandle = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.026, 0.03, 0.38, 6), 0xe87b2c), counterVCMatte);
      hammerHandle.position.set(0.02, 1.36, -0.28);
      const sawBlade = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.54, 0.14, 0.02), 0xdce6f0), gearVCMetal);
      sawBlade.position.set(0.46, 1.42, -0.28);
      sawBlade.rotation.z = -0.1;

      // Tabletop glowing amber industrial cage lamp + DIY melee & armor display props!
      const tb = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.46, 0.24, 0.28, 1, 0.03), 0xd1382d), counterVCMatte);
      tb.position.set(-0.48, 1.06, 0.06);
      const displayBat = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.052, 0.028, 0.62, 8), 0xe3b272), counterVCMatte);
      displayBat.rotation.z = Math.PI / 2 - 0.14;
      displayBat.position.set(0.05, 1.0, 0.14);
      const displayBaton = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 0.44, 8),
        new THREE.MeshStandardMaterial({ color: 0x304154, emissive: 0x4ef2ff, emissiveIntensity: 1.4, roughness: 0.25 })
      );
      displayBaton.rotation.z = Math.PI / 2 + 0.1;
      displayBaton.position.set(0.08, 1.01, -0.08);
      const displayHelmet = new THREE.Mesh(
        colorizeGeo(new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), 0x3a4c62),
        gearVCMetal
      );
      displayHelmet.position.set(0.56, 0.96, 0.14);

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        new THREE.MeshStandardMaterial({
          color: 0xfff2cc,
          emissive: 0xff9b38,
          emissiveIntensity: 2.3,
        })
      );
      lamp.position.set(0.62, 1.06, -0.14);

      // Glowing golden-amber interactive floor ring flagging the DIY Self-Defense Gear Counter!
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.16, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffc857,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.04, 0.35);
      ring.userData.noMerge = true;
      this.gearCounterRing = ring;

      // Invisible generous click hitbox around the gear counter
      const gearHitbox = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 1.9, 1.4),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      gearHitbox.position.set(0, 0.95, 0.1);
      gearHitbox.userData.noMerge = true;

      g.add(
        benchBody,
        top,
        pegboard,
        wrench,
        hammerHead,
        hammerHandle,
        sawBlade,
        tb,
        displayBat,
        displayBaton,
        displayHelmet,
        lamp,
        ring,
        gearHitbox
      );
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      root.add(g);
      mergeStaticSubtree(g);
      g.userData.noMerge = true;
      this.gearCounterPos.set(def.centerX + 1.8, 0, def.centerZ + 0.45);
      this.registerInteractive(
        g,
        { type: 'gear_counter', id: 'gear_counter', shopId: 'hardware' },
        interiorBucket
      );
    }
  }

  private buildShopCutawayFacadeAndRoof(
    def: ShopBuildingDef,
    cutawayGroup: THREE.Group,
    hvacFans: THREE.Object3D[],
    onNeonCross: (cross: THREE.Group) => void
  ): void {
    const halfW = def.width / 2;
    const halfD = def.depth / 2;
    const wallH = 3.22;
    const doorH = 2.12;
    const facadeZ = halfD - 0.11;

    // Per-shop vertex-colored matte & metallic materials (each shop fades opacity independently!)
    const shopVCMatte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.12 });
    const shopVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.56 });

    // 1. Front Facade Flanking Walls + Translucent Glowing Display Windows (shared glassMat per shop!)
    const doorLeftEdge = def.doorLocalX - def.doorWidth / 2;
    const doorRightEdge = def.doorLocalX + def.doorWidth / 2;
    const leftSpan = doorLeftEdge - -halfW;
    const rightSpan = halfW - doorRightEdge;

    const glassMat = new THREE.MeshStandardMaterial({
      color: def.id === 'pharmacy' ? 0xb5ffde : def.id === 'hardware' ? 0xffd7a8 : 0xffe9b5,
      emissive: def.id === 'pharmacy' ? 0x26b874 : def.id === 'hardware' ? 0xd97a28 : 0xe8a43c,
      emissiveIntensity: this.isApoc ? 0.35 : 0.62,
      transparent: true,
      opacity: 0.56,
      roughness: 0.12,
      metalness: 0.1,
    });

    const buildWindowBay = (centerX: number, spanW: number) => {
      if (spanW < 0.4) return;
      // Lower wainscot wall below window
      const lower = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(spanW, 0.84, 0.22, 1, 0.025), def.wallColor), shopVCMatte);
      lower.position.set(centerX, 0.42, facadeZ);
      lower.castShadow = true;
      lower.receiveShadow = true;

      // Upper header above window
      const upper = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(spanW, wallH - doorH, 0.22, 1, 0.025), def.wallColor), shopVCMatte);
      upper.position.set(centerX, doorH + (wallH - doorH) / 2, facadeZ);
      upper.castShadow = true;
      upper.receiveShadow = true;

      // Side pilasters framing the storefront glass
      const pillarW = 0.24;
      const pilLeft = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(pillarW, doorH - 0.84, 0.22), def.wallColor), shopVCMatte);
      pilLeft.position.set(centerX - spanW / 2 + pillarW / 2, 0.84 + (doorH - 0.84) / 2, facadeZ);
      pilLeft.castShadow = true;
      pilLeft.receiveShadow = true;
      const pilRight = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(pillarW, doorH - 0.84, 0.22), def.wallColor), shopVCMatte);
      pilRight.position.set(centerX + spanW / 2 - pillarW / 2, 0.84 + (doorH - 0.84) / 2, facadeZ);
      pilRight.castShadow = true;
      pilRight.receiveShadow = true;

      // Glowing storefront glass pane + windowsill
      const winW = Math.max(0.4, spanW - pillarW * 2 - 0.04);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(winW, doorH - 0.92, 0.06), glassMat);
      glass.position.set(centerX, 0.86 + (doorH - 0.92) / 2, facadeZ);
      const sill = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(winW + 0.16, 0.09, 0.3), 0x2b3440), shopVCMetal);
      sill.position.set(centerX, 0.84, facadeZ + 0.04);

      cutawayGroup.add(lower, upper, pilLeft, pilRight, glass, sill);
    };

    buildWindowBay(-halfW + leftSpan / 2, leftSpan);
    buildWindowBay(doorRightEdge + rightSpan / 2, rightSpan);

    // Transom wall above open front doorway + crisp doorframe trim
    const transom = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(def.doorWidth + 0.08, wallH - doorH, 0.22), def.wallColor),
      shopVCMatte
    );
    transom.position.set(def.doorLocalX, doorH + (wallH - doorH) / 2, facadeZ);
    transom.castShadow = true;
    transom.receiveShadow = true;

    const doorHeaderTrim = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.doorWidth + 0.22, 0.12, 0.28), 0x2b3440), shopVCMetal);
    doorHeaderTrim.position.set(def.doorLocalX, doorH, facadeZ + 0.02);
    cutawayGroup.add(transom, doorHeaderTrim);

    // 2. Storefront Marquee Signboard (Crisp High-Res CanvasTexture!)
    const signW = def.width - 1.05;
    const signTex = getSignboardTexture(def, this.isApoc);
    const signBack = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(signW + 0.16, 0.96, 0.22, 1, 0.04), 0x1f2733), shopVCMatte);
    signBack.position.set(0, wallH + 0.36, halfD + 0.06);
    signBack.castShadow = true;
    signBack.receiveShadow = true;

    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(signW, 0.82),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: this.isApoc ? 0.92 : 0.72,
        roughness: 0.22,
      })
    );
    signFace.position.set(0, wallH + 0.36, halfD + 0.18);
    cutawayGroup.add(signBack, signFace);

    // 3. Shop-Specific Storefront Awning / Roller Header
    if (def.id === 'supermarket') {
      const awning = new THREE.Mesh(
        optimizeRoundedBox(def.width - 0.55, 0.12, 0.88, 1, 0.03),
        new THREE.MeshStandardMaterial({
          map: getAwningStripeTexture('#e88a2e', '#fff4e0', 'supermarket'),
          roughness: 0.62,
        })
      );
      awning.position.set(0, 2.34, halfD + 0.36);
      awning.rotation.x = 0.24;
      awning.castShadow = true;
      cutawayGroup.add(awning);
    } else if (def.id === 'pharmacy') {
      const canopy = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(def.width - 0.48, 0.14, 0.78, 1, 0.04), 0xf2fff9),
        shopVCMatte
      );
      canopy.position.set(0, 2.38, halfD + 0.34);
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(def.width - 0.66, 0.055, 0.08),
        new THREE.MeshStandardMaterial({
          color: 0xd9ffef,
          emissive: 0x4df0a0,
          emissiveIntensity: 2.9,
        })
      );
      ledStrip.position.set(0, 2.33, halfD + 0.7);
      cutawayGroup.add(canopy, ledStrip);
    } else {
      // Hardware Store heavy industrial roller shutter header + hazard stripe + twin amber sconces!
      const rollerBox = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(def.doorWidth + 0.6, 0.46, 0.48, 1, 0.04), 0x3a434f),
        shopVCMetal
      );
      rollerBox.position.set(0, 2.32, halfD + 0.18);
      rollerBox.castShadow = true;
      const hazardBand = new THREE.Mesh(
        new THREE.BoxGeometry(def.doorWidth + 0.54, 0.14, 0.04),
        new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.45 })
      );
      hazardBand.position.set(0, 2.18, halfD + 0.43);

      const sconceMat = new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: 0xff8a3d,
        emissiveIntensity: 2.8,
      });
      for (const sx of [-def.doorWidth / 2 - 0.42, def.doorWidth / 2 + 0.42]) {
        const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), sconceMat);
        sconce.position.set(sx, 2.1, halfD + 0.12);
        cutawayGroup.add(sconce);
      }
      cutawayGroup.add(rollerBox, hazardBand);
    }

    // 4. Physical Roof Deck + Parapet Walls (batched into shopVCMatte!)
    const roofDeck = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(def.width + 0.16, 0.24, def.depth + 0.16, 1, 0.04), def.roofColor),
      shopVCMatte
    );
    roofDeck.position.set(0, wallH + 0.04, 0);
    roofDeck.castShadow = true;
    roofDeck.receiveShadow = true;
    cutawayGroup.add(roofDeck);

    // Raised parapet walls along west, east, north, and accent cap trim
    const parH = 0.34;
    const parBack = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.width + 0.16, parH, 0.22), def.roofColor), shopVCMatte);
    parBack.position.set(0, wallH + 0.24, -halfD);
    parBack.receiveShadow = true;
    const parLeft = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.22, parH, def.depth + 0.16), def.roofColor), shopVCMatte);
    parLeft.position.set(-halfW, wallH + 0.24, 0);
    parLeft.receiveShadow = true;
    const parRight = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.22, parH, def.depth + 0.16), def.roofColor), shopVCMatte);
    parRight.position.set(halfW, wallH + 0.24, 0);
    parRight.receiveShadow = true;
    const parAccent = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(def.width + 0.22, 0.09, 0.24), def.accentColor), shopVCMatte);
    parAccent.position.set(0, wallH + 0.18, halfD + 0.04);
    parAccent.receiveShadow = true;
    cutawayGroup.add(parBack, parLeft, parRight, parAccent);

    // 5. Iconic Shop-Specific Rooftop Architectural Details
    if (def.id === 'supermarket') {
      // Twin industrial HVAC units with spinning fan rotors + rooftop ducting!
      const bladeMat = mat(0xdce6f0, 0.3, 0.7);
      for (const [hx, hz] of [
        [-1.85, -1.35],
        [1.55, -1.65],
      ]) {
        const box = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.45, 0.62, 1.15, 1, 0.05), 0x95a4b5), shopVCMetal);
        box.position.set(hx, wallH + 0.45, hz);
        const fanRing = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 10), 0x28323d), shopVCMetal);
        fanRing.position.set(hx, wallH + 0.78, hz);

        const rotor = new THREE.Group();
        rotor.position.set(hx, wallH + 0.84, hz);
        const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 0.12), bladeMat);
        const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.58), bladeMat);
        rotor.add(blade1, blade2);
        mergeStaticSubtree(rotor);
        rotor.userData.noMerge = true;
        hvacFans.push(rotor);

        cutawayGroup.add(box, fanRing, rotor);
      }

      // Metallic vent duct connecting the units
      const duct = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(2.5, 0.26, 0.28), 0xb2c0cf), shopVCMetal);
      duct.position.set(-0.15, wallH + 0.34, -1.5);
      // Mini yellow rooftop water tower / signage block
      const roofCrate = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.25, 0.44, 0.85, 1, 0.04), 0xd99b38), shopVCMatte);
      roofCrate.position.set(0.2, wallH + 0.36, 1.2);
      roofCrate.receiveShadow = true;
      cutawayGroup.add(duct, roofCrate);
    } else if (def.id === 'pharmacy') {
      // Glowing Emerald Skylight + Iconic 3D Blooming Neon Green Cross `+`!
      const skylightFrame = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(2.8, 0.28, 2.2, 1, 0.04), 0xdff5ec),
        shopVCMatte
      );
      skylightFrame.position.set(0, wallH + 0.26, -0.75);
      skylightFrame.receiveShadow = true;
      const skylightGlass = new THREE.Mesh(
        new THREE.BoxGeometry(2.48, 0.18, 1.88),
        new THREE.MeshStandardMaterial({
          color: 0xbaffde,
          emissive: 0x38e094,
          emissiveIntensity: 1.25,
          roughness: 0.14,
        })
      );
      skylightGlass.position.set(0, wallH + 0.38, -0.75);
      cutawayGroup.add(skylightFrame, skylightGlass);

      // Iconic 3D Blooming Neon Green Cross `+` standing proudly above the roof front (swaying intact!)
      const crossGroup = new THREE.Group();
      crossGroup.position.set(0, wallH + 1.48, halfD - 0.65);

      const crossStand = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.08, 0.11, 0.72, 8), 0x28473f), shopVCMetal);
      crossStand.position.y = -0.82;
      const neonCrossMat = new THREE.MeshStandardMaterial({
        color: 0xe6fff5,
        emissive: 0x4df0a0,
        emissiveIntensity: 2.05,
        roughness: 0.12,
      });
      const vBar = new THREE.Mesh(optimizeRoundedBox(0.36, 1.18, 0.24, 1, 0.05), neonCrossMat);
      const hBar = new THREE.Mesh(optimizeRoundedBox(1.18, 0.36, 0.24, 1, 0.05), neonCrossMat);
      const rimV = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.44, 1.26, 0.16), 0x1b4d3f), shopVCMetal);
      const rimH = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.26, 0.44, 0.16), 0x1b4d3f), shopVCMetal);
      crossGroup.add(crossStand, rimV, rimH, vBar, hBar);
      mergeStaticSubtree(crossGroup);
      crossGroup.userData.noMerge = true;

      cutawayGroup.add(crossGroup);
      onNeonCross(crossGroup);
    } else {
      // Hardware & DIY Store: Corrugated Sloped Tin Roof + Galvanized Exhaust Turbine Vents!
      const slopedDeck = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(def.width - 0.18, 0.16, def.depth - 0.4), 0x6d584b),
        shopVCMetal
      );
      slopedDeck.position.set(0, wallH + 0.46, -0.1);
      slopedDeck.rotation.x = 0.075;
      slopedDeck.castShadow = true;
      cutawayGroup.add(slopedDeck);

      // Corrugated metal ribs running front-to-back along the sloped roof (all 13 batch into shopVCMetal!)
      for (let rx = -def.width / 2 + 0.45; rx <= def.width / 2 - 0.45; rx += 0.52) {
        const rib = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.11, 0.08, def.depth - 0.52), 0x8c705e), shopVCMetal);
        rib.position.set(rx, wallH + 0.56, -0.1);
        rib.rotation.x = 0.075;
        cutawayGroup.add(rib);
      }

      // Twin spinning galvanized industrial exhaust turbines
      const galvMat = mat(0xc2cfd9, 0.28, 0.78);
      for (const [vx, vz] of [
        [-1.65, -1.4],
        [1.65, -1.4],
      ]) {
        const base = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.42, 10), 0xc2cfd9), shopVCMetal);
        base.position.set(vx, wallH + 0.72, vz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), galvMat);
        cap.scale.set(1, 0.78, 1);
        cap.position.set(vx, wallH + 1.02, vz);
        cap.userData.noMerge = true;
        hvacFans.push(cap);
        cutawayGroup.add(base, cap);
      }

      // Iconic glowing orange Hardware Rooftop Emblem Beam
      const emblemBar = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.14, 0.14),
        new THREE.MeshStandardMaterial({
          color: 0xffe8cc,
          emissive: 0xff8a3d,
          emissiveIntensity: 2.6,
        })
      );
      emblemBar.position.set(0, wallH + 0.94, halfD - 0.35);
      cutawayGroup.add(emblemBar);
    }
  }

  private buildAisle3D(
    shop: ShopBuildingDef,
    aDef: ShopBuildingDef['aisles'][number],
    interiorBucket: THREE.Object3D[]
  ): Aisle3D {
    const headerColors: Record<ContainerKind, number> = {
      freezer: 0x4bc3f7,
      dry: 0xf09738,
      snack: 0xb662d9,
      water: 0x3b8ce0,
      hardware: 0xff8a3d,
      med: 0x4df0a0,
      bath: 0xf7c59f,
    };

    const locked = Boolean(aDef.backroomOnly && !this.isApoc);
    const shelfW = shop.id === 'pharmacy' ? 1.62 : shop.id === 'hardware' ? 1.76 : 1.88;
    const shelfD = shop.id === 'pharmacy' ? 0.8 : 0.84;

    const worldPos = new THREE.Vector3(shop.centerX + aDef.localX, 0, shop.centerZ + aDef.localZ);
    const group = new THREE.Group();
    group.position.copy(worldPos);

    // Base shelf cabinet frame + midLedge batched via vertex colors into 1 Draw Call per aisle!
    const frameColor = locked
      ? 0x39424d
      : shop.id === 'pharmacy'
        ? 0xe8f5f0
        : shop.id === 'hardware'
          ? 0x454c56
          : 0x5c6a7a;
    const aisleVCMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const frame = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(shelfW, 1.38, shelfD, 1, 0.05), frameColor),
      aisleVCMat
    );
    frame.position.y = 0.72;

    // Shelf divider ledge for crisp blind-box detail
    const midLedge = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(shelfW + 0.04, 0.08, shelfD + 0.06), locked ? 0x2c333d : 0x2e3744),
      aisleVCMat
    );
    midLedge.position.y = 0.76;

    // Glowing colored category top banner
    const banner = new THREE.Mesh(
      optimizeRoundedBox(shelfW + 0.04, 0.18, shelfD + 0.04, 1, 0.03),
      new THREE.MeshStandardMaterial({
        color: locked ? 0x525b66 : headerColors[aDef.kind],
        emissive: locked ? 0x000000 : headerColors[aDef.kind],
        emissiveIntensity: locked ? 0 : 0.72,
        roughness: 0.28,
      })
    );
    banner.position.y = 1.44;

    const goodsGroup = new THREE.Group();
    goodsGroup.userData.noMerge = true;
    group.add(frame, midLedge, banner, goodsGroup);

    // Interior shop shelves sit under roofs; skip shadow-casting to save ~100 shadow-pass meshes while keeping receiveShadow
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(group);

    // Occluded behind closed opaque shop roof until player steps inside (~90 saved Draw Calls!)
    group.visible = false;

    const aisle: Aisle3D = {
      id: aDef.id,
      shopId: shop.id,
      label: aDef.label,
      kind: aDef.kind,
      pos: worldPos,
      halfW: shelfW * 0.42,
      halfD: shelfD * 0.36,
      items: aDef.items,
      stockLeft: locked ? 0 : gameStore.getShopShelfStock(aDef.id, aDef.maxStock),
      maxStock: aDef.maxStock,
      backroomOnly: aDef.backroomOnly,
      group,
      goodsGroup,
      bouncePhase: 0,
    };

    this.scene.add(group);
    // Register permanent shelf frame/ledge/banner BEFORE populating goodsGroup so sweeps never leave stale mesh refs!
    this.registerInteractive(
      group,
      { type: 'aisle', id: aDef.id, shopId: shop.id },
      interiorBucket
    );
    this.refreshAisle3DGoods(aisle);
    return aisle;
  }

  private refreshAisle3DGoods(aisle: Aisle3D): void {
    disposeSceneChildren(aisle.goodsGroup);
    if (aisle.stockLeft <= 0) return;

    const visibleCount = Math.min(4, Math.ceil((aisle.stockLeft / aisle.maxStock) * 4));
    const spread = aisle.halfW * 1.45;
    for (let i = 0; i < visibleCount; i++) {
      const id = aisle.items[i % aisle.items.length];
      const m = createItemModel(id);
      m.scale.setScalar(0.62);
      const t = visibleCount === 1 ? 0 : (i / (visibleCount - 1)) * 2 - 1;
      m.position.set(t * spread * 0.65, 1.54, 0);
      aisle.goodsGroup.add(m);
    }
    // Bake solid-color sub-meshes across all 4 display items into 1-2 vertex-colored batches!
    // (Clones geometry safely without ever mutating shared itemModels prototypes; keeps textured/emissive parts intact.)
    const goodsVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const goodsVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.65 });
    const tempMeshes: THREE.Mesh[] = [];
    aisle.goodsGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BufferGeometry) {
        tempMeshes.push(o);
      }
    });
    for (const m of tempMeshes) {
      const srcMat = m.material;
      if (
        srcMat instanceof THREE.MeshStandardMaterial &&
        !srcMat.map &&
        !srcMat.emissiveMap &&
        !srcMat.transparent &&
        (srcMat.emissive.getHex() === 0 || srcMat.emissiveIntensity === 0)
      ) {
        const clonedGeo = m.geometry.clone();
        delete clonedGeo.userData.shared;
        colorizeGeo(clonedGeo, srcMat.color.getHex());
        m.geometry = clonedGeo;
        m.material = srcMat.metalness > 0.35 ? goodsVCMetal : goodsVCMatte;
      }
    }

    const wasVisible = aisle.group.visible;
    const wasNoMerge = aisle.goodsGroup.userData.noMerge;
    aisle.group.visible = true;
    aisle.goodsGroup.userData.noMerge = false;
    mergeStaticSubtree(aisle.goodsGroup);
    aisle.goodsGroup.userData.noMerge = wasNoMerge;
    aisle.group.visible = wasVisible;
  }

  private buildBlueprintCrate(
    shopId: ShopId,
    pos: THREE.Vector3,
    interiorBucket: THREE.Object3D[]
  ): BlueprintCrate3D {
    const claimed = Boolean(gameStore.getState().claimedBlueprintsToday[shopId]);
    const group = new THREE.Group();
    group.position.copy(pos);

    const oakMat = mat(0x4e3522, 0.56, 0.14);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd766,
      emissive: claimed ? 0x000000 : 0xffb326,
      emissiveIntensity: claimed ? 0 : 0.72,
      roughness: 0.25,
      metalness: 0.76,
    });

    const base = new THREE.Mesh(optimizeRoundedBox(0.96, 0.54, 0.72, 1, 0.05), oakMat);
    base.position.y = 0.29;
    const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.76), goldMat);
    strap1.position.set(-0.28, 0.29, 0);
    const strap2 = strap1.clone();
    strap2.position.x = 0.28;
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.08), goldMat);
    clasp.position.set(0, 0.44, 0.37);

    const lid = new THREE.Mesh(optimizeRoundedBox(1.0, 0.14, 0.76, 1, 0.04), oakMat);
    lid.position.set(0, 0.6, 0);
    lid.userData.noMerge = true;
    if (claimed) {
      lid.position.set(0, 0.74, -0.24);
      lid.rotation.x = -0.82;
    }

    // Floating glowing blueprint scroll + golden diamond beacon when ready to claim!
    const beacon = new THREE.Group();
    beacon.position.set(0, 1.15, 0);
    beacon.userData.noMerge = true;
    const scroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.54, 10),
      new THREE.MeshStandardMaterial({
        color: 0xb5f3ff,
        emissive: 0x3ec8ff,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    );
    scroll.rotation.z = Math.PI / 2;
    const ribbon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.08, 10),
      new THREE.MeshStandardMaterial({
        color: 0xffe680,
        emissive: 0xffb326,
        emissiveIntensity: 2.6,
      })
    );
    ribbon.rotation.z = Math.PI / 2;
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfff5c2,
        emissive: 0xffbe3b,
        emissiveIntensity: 3.0,
      })
    );
    star.position.y = 0.34;
    beacon.add(scroll, ribbon, star);
    beacon.visible = this.isApoc && !claimed;

    group.add(base, strap1, strap2, clasp, lid, beacon);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(group);
    // Occluded behind closed shop roof & backroom partition until player enters the shop!
    group.visible = false;

    this.scene.add(group);
    const id = `blueprint_${shopId}`;
    this.registerInteractive(
      group,
      { type: 'blueprint_crate', id, shopId },
      interiorBucket
    );

    return { id, shopId, pos, group, beacon, lid };
  }

  private buildZombies(): void {
    const specs: {
      x: number;
      z: number;
      shopId: ShopId | null;
      axis: 'x' | 'z';
      range: number;
      speed: number;
    }[] = [
      // 2 slow patrolling street zombies on the asphalt boulevard (stay well east of Home Gate!)
      { x: -4.8, z: 4.75, shopId: null, axis: 'x', range: 3.4, speed: 0.92 },
      { x: 6.4, z: 4.75, shopId: null, axis: 'x', range: 4.2, speed: 0.96 },
      // 1 slow zombie patrolling each shop's backroom/mid interior
      { x: SHOP_MAP.supermarket.centerX, z: -3.55, shopId: 'supermarket', axis: 'x', range: 2.05, speed: 0.86 },
      { x: SHOP_MAP.pharmacy.centerX, z: -3.55, shopId: 'pharmacy', axis: 'x', range: 1.65, speed: 0.84 },
      { x: SHOP_MAP.hardware.centerX, z: -3.55, shopId: 'hardware', axis: 'x', range: 1.85, speed: 0.88 },
    ];

    for (const s of specs) {
      const group = createToyZombie();
      group.position.set(s.x, 0.04, s.z);

      // True 1:1 Forward Crimson 3D Floor Vision Cone (radius = 2.35m, half-angle = 0.55 rad)!
      const coneGeo = new THREE.CircleGeometry(2.35, 22, -0.55, 1.1);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xff4c4c,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.rotation.x = -Math.PI / 2;
      cone.rotation.z = -Math.PI / 2;
      cone.position.y = 0.08;
      group.add(cone);

      const overlay = createZombieCombatOverlay();
      group.add(overlay.group);

      // Hide interior zombies while their shop roof is closed so cones never poke through closed roofs
      if (s.shopId !== null) {
        group.visible = false;
      }

      const maxHp = s.shopId === null ? 3 : 4;
      overlay.setHp(maxHp, maxHp);

      this.scene.add(group);
      this.zombies.push({
        group,
        cone,
        overlay,
        home: new THREE.Vector3(s.x, 0.04, s.z),
        shopId: s.shopId,
        axis: s.axis,
        range: s.range,
        dir: 1,
        speed: s.speed,
        hp: maxHp,
        maxHp,
        alive: true,
        koAnimTimer: 0,
        respawnTimer: 0,
        stunTimer: 0,
        hitFlashTimer: 0,
        knockbackVel: new THREE.Vector3(),
      });
    }
  }

  private buildPlayer(): void {
    this.playerGroup = createToySurvivor();
    this.gearRig = attachSurvivorGear(this.playerGroup);
    this.playerGroup.position.set(-11.4, 0.04, HOME_GATE_POS.z);
    this.playerGroup.rotation.y = Math.PI / 2; // Facing east down the glowing commercial street!
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-12.2, 0.04, HOME_GATE_POS.z);
    this.cartCtrl.group.rotation.y = 0;
    this.scene.add(this.cartCtrl.group);
    this.syncCartVisual();
    this.syncGearVisual();
  }

  public syncCartVisual(): void {
    const count = gameStore.getCartCount();
    this.cartCtrl.setFillTier(count === 0 ? 0 : count < 10 ? 1 : 2);
  }

  public syncGearVisual(): void {
    if (!this.gearRig) return;
    const state = gameStore.getState();
    this.gearRig.setWeapon(state.equippedWeapon);
    this.gearRig.setArmor(state.equippedArmor);
    this.gearRig.setScraped(state.scraped);
  }

  public handleObjectClick(target: DistrictInteractiveTarget): void {
    if (target.type === 'home_gate') {
      sfx.playOpenFridge();
      gameEvents.emit('travel-scene', 'SafeHouseScene');
      return;
    }

    if (target.type === 'gear_counter') {
      sfx.playOpenFridge();
      gameEvents.emit('open-gear-shop');
      return;
    }

    if (target.type === 'dropped_pack') {
      const pack = this.droppedPacks.find((p) => p.id === target.id);
      if (pack) {
        this.collectDroppedPack(pack, false);
      }
      return;
    }

    if (target.type === 'shop_door' && target.shopId) {
      const shop = SHOP_MAP[target.shopId];
      if (!shop) return;
      const doorWorldX = shop.centerX + shop.doorLocalX;
      const doorWorldZ = shop.centerZ + shop.depth / 2;
      const dist = Math.hypot(this.playerGroup.position.x - doorWorldX, this.playerGroup.position.z - doorWorldZ);

      if (dist < 2.55) {
        // Gently step inside the open doorway so the roof lifts right before the player's eyes!
        this.playerGroup.position.set(doorWorldX, 0.04, doorWorldZ - 0.65);
        this.playerGroup.rotation.y = Math.PI;
        this.cartCtrl.group.position.set(doorWorldX, 0.04, doorWorldZ + 0.25);
        sfx.playOpenFridge();
        this.syncPlayerLocation();
      } else {
        gameStore.notifyToast(`推车走进【${shop.name}】大门即可自动掀开屋顶入内搜刮！`);
      }
      return;
    }

    if (target.type === 'blueprint_crate') {
      const crate = this.blueprintCrates.find((c) => c.id === target.id);
      if (!crate) return;
      if (this.playerGroup.position.distanceTo(crate.pos) < 3.1) {
        this.claimBlueprintCrate(crate);
      } else {
        gameStore.notifyToast('走近后仓金色蓝图箱按 [E] 或点击即可免费领取隐藏装修蓝图！');
      }
      return;
    }

    const aisle = this.aisles.find((a) => a.id === target.id);
    if (!aisle) return;
    if (this.activeShop !== aisle.shopId) {
      const shop = SHOP_MAP[aisle.shopId];
      gameStore.notifyToast(`推车走进【${shop.name}】大门即可自动掀开屋顶入内搜刮！`);
      return;
    }
    if (this.playerGroup.position.distanceTo(aisle.pos) < 3.45) {
      this.sweepAisle(aisle);
    } else {
      gameStore.notifyToast(`走近【${aisle.label}】按 [E] 或点击，就能连扫装车！`);
    }
  }

  private claimBlueprintCrate(crate: BlueprintCrate3D): void {
    if (!this.isApoc) {
      gameStore.notifyToast('后仓装修蓝图箱需在末日 Day 1 后推开后仓门领取！');
      return;
    }
    const res = gameStore.claimShopBlueprint(crate.shopId);
    if (res.ok) {
      sfx.playFullChime();
      crate.beacon.visible = false;
      crate.lid.position.set(0, 0.74, -0.24);
      crate.lid.rotation.x = -0.82;
      this.onFloatMsg(
        crate.pos.clone().add(new THREE.Vector3(0, 1.85, 0)),
        res.decorId ? '🎁 解锁稀有家装蓝图！' : '🎁 获赠装潢建材包！',
        '#ffe578'
      );
    }
    gameStore.notifyToast(res.msg);
  }

  private sweepAisle(aisle: Aisle3D): void {
    if (aisle.backroomOnly && !this.isApoc) {
      gameStore.notifyToast('员工后仓灾前禁止入内！推进到 Day 1 末日后即可推开铁门免费“零元购”！');
      return;
    }
    if (aisle.stockLeft <= 0) {
      gameStore.notifyToast(`【${aisle.label}】已被你搬空啦！去下一排货架或逛逛隔壁商铺吧`);
      return;
    }

    const sweepCount = Math.min(2, aisle.stockLeft);
    let grabbed = 0;

    for (let i = 0; i < sweepCount; i++) {
      const itemId = aisle.items[(aisle.maxStock - aisle.stockLeft) % aisle.items.length];
      const def = ITEM_MAP[itemId];
      const cost = this.isApoc ? 0 : def.price;
      const res = gameStore.addToCart(itemId, 1, cost);
      if (!res.ok) {
        if (grabbed === 0 && res.reason) gameStore.notifyToast(res.reason);
        break;
      }

      grabbed += 1;
      aisle.stockLeft -= 1;
      gameStore.setShopShelfStock(aisle.id, aisle.stockLeft);
      sfx.playPop(this.popStep++);

      // Launch 3D miniature product directly into the rolling shopping cart!
      const fly = createItemModel(itemId);
      fly.scale.setScalar(0.62);
      const startPos = aisle.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 1.65, 0));
      fly.position.copy(startPos);
      this.scene.add(fly);
      this.flyingItems.push({ mesh: fly, start: startPos, elapsed: 0, duration: 0.34 });

      this.onFloatMsg(
        aisle.pos.clone().add(new THREE.Vector3(0, 2.2 + i * 0.36, 0)),
        `+1 ${def.name} (${this.isApoc ? '零元购!' : `-¥${cost}`})`,
        this.isApoc ? '#8effb2' : '#ffe896'
      );

      if (res.newlyDiscovered) {
        sfx.playFullChime();
        gameStore.notifyToast(`📖 解锁新 3D 物资图鉴：【${def.name}】！`);
      }
    }

    if (grabbed > 0) {
      aisle.bouncePhase = 1.0;
      this.refreshAisle3DGoods(aisle);
      this.syncCartVisual();
      if (aisle.stockLeft <= 0) {
        sfx.playFullChime();
        this.onFloatMsg(aisle.pos.clone().add(new THREE.Vector3(0, 2.7, 0)), '✓ 整排货架扫空！', '#8effb2');
      }
    }
  }

  private spawnCombatVfx(
    mesh: THREE.Object3D,
    mat: THREE.MeshBasicMaterial,
    duration: number,
    startScale: number,
    endScale: number
  ): void {
    this.scene.add(mesh);
    this.combatVfx.push({
      mesh,
      mat,
      elapsed: 0,
      duration,
      startScale,
      endScale,
      baseOpacity: mat.opacity,
    });
  }

  private spawnSlashArcVfx(range: number, arcRad: number, colorHex: number): void {
    const innerR = Math.max(0.45, range * 0.42);
    const arcGeo = new THREE.RingGeometry(innerR, range, 20, 1, -arcRad * 0.5, arcRad);
    const arcMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    arcMesh.rotation.order = 'YXZ';
    // Circle/Ring spans around +X; rotate -PI/2 around X then align with player forward (+Z)
    arcMesh.rotation.x = -Math.PI / 2;
    arcMesh.rotation.z = -Math.PI / 2 + this.playerGroup.rotation.y;
    arcMesh.position.set(this.playerGroup.position.x, 0.58, this.playerGroup.position.z);
    this.spawnCombatVfx(arcMesh, arcMat, 0.22, 0.85, 1.12);
  }

  private spawnElectricArcBolt(from: THREE.Vector3, to: THREE.Vector3, colorHex = 0x59ecff): void {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if (len < 0.05) return;
    const boltMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 6), boltMat);
    bolt.position.copy(from).addScaledVector(dir, 0.5);
    bolt.position.y = 0.78;
    bolt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().setY(0).normalize());
    this.spawnCombatVfx(bolt, boltMat, 0.24, 1.0, 0.45);
  }

  private spawnShockwaveRing(center: THREE.Vector3, radius: number, colorHex: number, duration = 0.36): void {
    const ringMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.32, radius * 0.44, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(center.x, 0.26, center.z);
    this.spawnCombatVfx(ring, ringMat, duration, 0.45, 2.35);
  }

  private spawnDroppedPack(itemId: ItemId, origin: THREE.Vector3, indexOffset: number): void {
    const angle = (indexOffset * 2.1 + 0.7) % (Math.PI * 2);
    let tx = origin.x + Math.cos(angle) * 0.85;
    let tz = origin.z + Math.sin(angle) * 0.85;
    if (!this.isWalkable(tx, tz)) {
      tx = origin.x;
      tz = origin.z;
    }

    const pos = new THREE.Vector3(tx, 0.06, tz);
    const group = new THREE.Group();
    group.position.copy(pos);

    const itemMesh = createItemModel(itemId);
    itemMesh.scale.setScalar(0.75);
    itemMesh.position.y = 0.26;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.46, 22),
      new THREE.MeshBasicMaterial({
        color: 0xffe26b,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 8, 6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitSphere.position.y = 0.35;

    group.add(itemMesh, ring, hitSphere);
    this.scene.add(group);

    const id = `drop_${++this.droppedPackCounter}`;
    this.registerInteractive(group, { type: 'dropped_pack', id }, this.droppedInteractiveMeshes);
    this.droppedPacks.push({ id, itemId, pos, group, ring, age: 0 });
  }

  private collectDroppedPack(pack: DroppedPack3D, silent = false): void {
    const idx = this.droppedPacks.indexOf(pack);
    if (idx < 0) return;
    this.droppedPacks.splice(idx, 1);

    pack.group.traverse((child) => {
      const mIdx = this.droppedInteractiveMeshes.indexOf(child);
      if (mIdx >= 0) this.droppedInteractiveMeshes.splice(mIdx, 1);
      const allIdx = this.interactiveMeshes.indexOf(child);
      if (allIdx >= 0) this.interactiveMeshes.splice(allIdx, 1);
      this.targetMap.delete(child);
    });

    this.scene.remove(pack.group);
    disposeObject3D(pack.group);

    gameStore.recoverDroppedItem(pack.itemId);
    this.syncCartVisual();

    if (!silent) {
      const def = ITEM_MAP[pack.itemId];
      sfx.playPickup();
      this.onFloatMsg(pack.pos.clone().add(new THREE.Vector3(0, 1.15, 0)), `✓ 捡回 ${def?.name ?? '物资'}`, '#8effb2');
    }
  }

  private findSafeLandingSpot(origin: THREE.Vector3, desired: THREE.Vector3): THREE.Vector3 {
    const clamped = desired.clone();
    const currentShop = this.activeShop;
    if (currentShop) {
      const s = SHOP_MAP[currentShop];
      clamped.x = THREE.MathUtils.clamp(clamped.x, s.centerX - s.width / 2 + 0.55, s.centerX + s.width / 2 - 0.55);
      clamped.z = THREE.MathUtils.clamp(clamped.z, s.centerZ - s.depth / 2 + 0.55, s.centerZ + s.depth / 2 - 0.45);
    } else {
      clamped.x = THREE.MathUtils.clamp(clamped.x, -12.4, 13.0);
      clamped.z = THREE.MathUtils.clamp(clamped.z, 1.8, 5.7);
    }
    clamped.y = 0.08;

    // Walk back along throw ray until landing spot is guaranteed walkable (never stuck inside a shelf!)
    for (let step = 0; step <= 8; step++) {
      const t = 1 - step / 8;
      const candX = THREE.MathUtils.lerp(origin.x, clamped.x, t);
      const candZ = THREE.MathUtils.lerp(origin.z, clamped.z, t);
      if (this.isWalkable(candX, candZ)) {
        return new THREE.Vector3(candX, 0.08, candZ);
      }
    }
    return new THREE.Vector3(origin.x, 0.08, origin.z);
  }

  public throwAlarmDecoy(): void {
    if (!this.isApoc) {
      gameStore.notifyToast('灾前和平期无需引怪，发条闹钟留着末日零元购时引开丧尸！');
      return;
    }
    if (this.alarmCooldown > 0) return;

    const usedRealAlarm = gameStore.consumeAlarmClock();
    this.alarmCooldown = usedRealAlarm ? 1.5 : 4.0;
    this.alarmCooldownMax = this.alarmCooldown;

    const forward = new THREE.Vector3(Math.sin(this.playerGroup.rotation.y), 0, Math.cos(this.playerGroup.rotation.y));
    const throwDist = usedRealAlarm ? 2.85 : 2.35;
    const rawTarget = this.playerGroup.position.clone().add(forward.multiplyScalar(throwDist));
    const target = this.findSafeLandingSpot(this.playerGroup.position, rawTarget);
    const startPos = this.playerGroup.position.clone().add(new THREE.Vector3(0, 0.85, 0));

    if (this.activeAlarm) {
      this.scene.remove(this.activeAlarm.mesh, this.activeAlarm.ring);
      disposeObject3D(this.activeAlarm.mesh);
      disposeObject3D(this.activeAlarm.ring);
    }

    const mesh: THREE.Object3D = usedRealAlarm
      ? createItemModel('alarm_clock')
      : new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.13, 0),
          new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.85 })
        );
    mesh.position.copy(startPos);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.6, 24),
      new THREE.MeshBasicMaterial({
        color: usedRealAlarm ? 0xffe46b : 0xb8d4e8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(target.x, 0.12, target.z);
    ring.visible = false;
    this.scene.add(mesh, ring);

    this.activeAlarm = {
      startPos,
      pos: target,
      shopId: this.activeShop,
      isRealAlarm: usedRealAlarm,
      attractRadius: usedRealAlarm ? 5.8 : 2.8,
      throwElapsed: 0,
      throwDuration: 0.3,
      landed: false,
      timer: usedRealAlarm ? 6.0 : 2.2,
      mesh,
      ring,
    };

    if (usedRealAlarm) {
      gameStore.notifyToast('⏰ 抛出发条闹钟（6秒 / 5.8m 大范围引怪）！快趁机搬空后仓！');
    } else {
      gameStore.notifyToast('🪨 闹钟已用完，丢出应急小石子（2.2秒 / 2.8m 短距引怪，去五金装备铺可补货闹钟）');
    }
  }

  public startBlock(): void {
    if (this.blockTimer > 0 || this.blockCooldown > 0) return;
    this.blockTimer = 1.0;
    this.blockCooldown = 2.2;
    this.blockCooldownMax = 2.2;
    this.gearRig.setBlocking(true);
    sfx.playShieldRaise();
    this.onFloatMsg(this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.75, 0)), '🛡️ 举盾格挡！', '#7ef2ff');
  }

  public performMeleeAttack(): void {
    if (this.attackCooldown > 0) return;
    const weapon = WEAPON_MAP[gameStore.getState().equippedWeapon];
    this.attackCooldown = weapon.cooldownSec;
    this.attackCooldownMax = weapon.cooldownSec;

    this.gearRig.triggerSwing(weapon.id);
    sfx.playMeleeSwing(weapon.id);
    this.spawnSlashArcVfx(weapon.range, weapon.arcRad, weapon.accentColor);

    const playerPos = this.playerGroup.position;
    const fwdX = Math.sin(this.playerGroup.rotation.y);
    const fwdZ = Math.cos(this.playerGroup.rotation.y);
    const minCos = Math.cos(weapon.arcRad * 0.54);

    const hitZombies: PatrolZombie3D[] = [];

    for (const z of this.zombies) {
      if (!z.alive || !z.group.visible) continue;
      if (z.shopId !== this.activeShop) continue;

      const dx = z.group.position.x - playerPos.x;
      const dz = z.group.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > weapon.range) continue;

      // Forward cone hit detection (plus tiny 0.95m point-blank grace when nose-to-nose)
      const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      if (dist > 0.95 && dot < minCos) continue;

      hitZombies.push(z);
      this.applyZombieDamage(z, weapon.damage, weapon.stunSec, weapon.knockback, playerPos, weapon.id === 'shock_baton');
    }

    if (hitZombies.length > 0) {
      sfx.playZombieHit(weapon.id === 'shock_baton');

      // High-Voltage Shock Baton: chain-lightning stun nearby zombies within chainStunRadius (2.2m)!
      if (weapon.chainStunRadius && weapon.chainStunRadius > 0) {
        const alreadyChained = new Set<PatrolZombie3D>(hitZombies);
        for (const src of hitZombies) {
          for (const other of this.zombies) {
            if (!other.alive || !other.group.visible || alreadyChained.has(other)) continue;
            if (other.shopId !== this.activeShop) continue;
            const dChain = src.group.position.distanceTo(other.group.position);
            if (dChain <= weapon.chainStunRadius) {
              alreadyChained.add(other);
              this.spawnElectricArcBolt(src.group.position, other.group.position, 0x59ecff);
              this.applyZombieDamage(other, 1, 2.8, 0.9, src.group.position, true);
            }
          }
        }
      }
    }
  }

  public swingBat(): void {
    this.performMeleeAttack();
  }

  private applyZombieDamage(
    z: PatrolZombie3D,
    damage: number,
    stunSec: number,
    knockbackDist: number,
    fromPos: THREE.Vector3,
    isElectric: boolean
  ): void {
    z.hp = Math.max(0, z.hp - damage);
    z.stunTimer = Math.max(z.stunTimer, stunSec);
    z.hitFlashTimer = 0.2;
    z.overlay.setHp(z.hp, z.maxHp);
    z.overlay.setStunned(true);

    const push = z.group.position.clone().sub(fromPos).setY(0);
    if (push.lengthSq() < 0.001) push.set(Math.sin(this.playerGroup.rotation.y), 0, Math.cos(this.playerGroup.rotation.y));
    push.normalize();
    z.knockbackVel.copy(push.multiplyScalar(knockbackDist * 5.2));

    if (z.hp <= 0) {
      z.alive = false;
      z.koAnimTimer = 0.45;
      z.respawnTimer = 28.0;
      z.cone.visible = false;
      z.overlay.setStunned(false);
      z.overlay.setHp(0, z.maxHp);
      sfx.playZombieKO();

      const reward = gameStore.recordZombieDefeated();
      this.onFloatMsg(
        z.group.position.clone().add(new THREE.Vector3(0, 1.85, 0)),
        reward.bonusItem ? `🎉 击倒！+¥${reward.bonusCash} +掉物` : `🎉 击倒！+¥${reward.bonusCash}`,
        '#8effb2'
      );
      gameStore.notifyToast(reward.message);
    } else {
      const label = isElectric ? `⚡ 电击 -${damage} (晕${stunSec.toFixed(1)}s)` : `BONK! -${damage} (晕${stunSec.toFixed(1)}s)`;
      this.onFloatMsg(
        z.group.position.clone().add(new THREE.Vector3(0, 1.65, 0)),
        label,
        isElectric ? '#78f6ff' : '#ffe278'
      );
    }
  }

  private clampZombiePos(z: PatrolZombie3D, pos: THREE.Vector3): void {
    const curX = z.group.position.x;
    const curZ = z.group.position.z;

    if (z.shopId === null) {
      pos.x = THREE.MathUtils.clamp(pos.x, -9.6, 13.0);
      pos.z = THREE.MathUtils.clamp(pos.z, 1.9, 5.7);
      return;
    }

    const s = SHOP_MAP[z.shopId];
    pos.x = THREE.MathUtils.clamp(pos.x, s.centerX - s.width / 2 + 0.55, s.centerX + s.width / 2 - 0.55);
    pos.z = THREE.MathUtils.clamp(pos.z, s.centerZ - s.depth / 2 + 0.6, s.centerZ + s.depth / 2 - 0.65);

    // Keep interior zombies from clipping through solid backroom partition wall sections
    const crossingPartition =
      (curZ <= s.backroomZ - 0.2 && pos.z > s.backroomZ - 0.35) ||
      (curZ >= s.backroomZ + 0.2 && pos.z < s.backroomZ + 0.35);
    if (crossingPartition && Math.abs(pos.x - s.centerX) > 0.72) {
      pos.z = curZ <= s.backroomZ ? s.backroomZ - 0.38 : s.backroomZ + 0.38;
    }

    // Prevent zombies from walking straight through shop shelves, blueprint crates, or counters!
    if (this.hitsShopProp(z.shopId, pos.x, pos.z)) {
      if (!this.hitsShopProp(z.shopId, pos.x, curZ)) {
        pos.z = curZ;
      } else if (!this.hitsShopProp(z.shopId, curX, pos.z)) {
        pos.x = curX;
      } else {
        pos.x = curX;
        pos.z = curZ;
      }
    }
  }

  public handleWorldChipClick(chipId: string): boolean {
    if (chipId === 'lbl_home_gate') {
      this.handleObjectClick({ type: 'home_gate', id: 'home_gate' });
      return true;
    }
    if (chipId === 'lbl_gear_counter') {
      this.handleObjectClick({ type: 'gear_counter', id: 'gear_counter', shopId: 'hardware' });
      return true;
    }
    if (chipId === 'lbl_shop_exit' && this.activeShop) {
      const shop = SHOP_MAP[this.activeShop];
      const doorX = shop.centerX + shop.doorLocalX;
      const doorZ = shop.centerZ + shop.depth / 2;
      this.playerGroup.position.set(doorX, 0.04, doorZ + 0.62);
      this.playerGroup.rotation.y = 0;
      this.cartCtrl.group.position.set(doorX, 0.04, doorZ - 0.15);
      sfx.playOpenFridge();
      this.syncPlayerLocation();
      return true;
    }
    if (chipId.startsWith('lbl_shop_')) {
      const shopId = chipId.slice('lbl_shop_'.length) as ShopId;
      if (SHOP_MAP[shopId]) {
        this.handleObjectClick({ type: 'shop_door', id: `door_${shopId}`, shopId });
        return true;
      }
    }
    if (chipId.startsWith('lbl_drop_')) {
      const packId = chipId.slice('lbl_'.length);
      const pack = this.droppedPacks.find((p) => p.id === packId);
      if (pack) {
        this.collectDroppedPack(pack, false);
        return true;
      }
    }
    if (chipId.startsWith('lbl_')) {
      const targetId = chipId.slice('lbl_'.length);
      const crate = this.blueprintCrates.find((c) => c.id === targetId);
      if (crate) {
        this.handleObjectClick({ type: 'blueprint_crate', id: crate.id, shopId: crate.shopId });
        return true;
      }
      const aisle = this.aisles.find((a) => a.id === targetId);
      if (aisle) {
        this.handleObjectClick({ type: 'aisle', id: aisle.id, shopId: aisle.shopId });
        return true;
      }
    }
    return false;
  }

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [];

    // Dropped item recovery chips (always visible & clickable!)
    for (const pack of this.droppedPacks) {
      const def = ITEM_MAP[pack.itemId];
      labels.push({
        id: `lbl_${pack.id}`,
        position: pack.pos.clone().add(new THREE.Vector3(0, 1.05, 0)),
        text: `🎁 捡回 ${def?.name ?? '物资'}`,
        className: 'chip-door',
        clickable: true,
      });
    }

    // 1. Outside on the Commercial Street: crisp clutter-free storefront headers + Home Gate ONLY!
    if (this.activeShop === null) {
      labels.push({
        id: 'lbl_home_gate',
        position: new THREE.Vector3(HOME_GATE_POS.x - 0.35, 3.08, HOME_GATE_POS.z),
        text: '⛰️ 返回山顶安全屋 [E]',
        className: 'chip-full',
        clickable: true,
      });

      for (const shop of SHOP_BUILDINGS) {
        labels.push({
          id: `lbl_shop_${shop.id}`,
          position: new THREE.Vector3(shop.centerX, 4.35, shop.centerZ + 1.95),
          text: shop.id === 'hardware' ? `${shop.icon} ${shop.name} · 装备铺` : `${shop.icon} ${shop.name}`,
          className:
            shop.id === 'pharmacy' ? 'chip-full' : shop.id === 'hardware' ? 'chip-door' : undefined,
          clickable: true,
        });
      }
      return labels;
    }

    // 2. Inside an active physical shop: ONLY that shop's aisles + blueprint crate + gear counter + exit hint!
    const shop = SHOP_MAP[this.activeShop];
    labels.push({
      id: 'lbl_shop_exit',
      position: new THREE.Vector3(shop.centerX + shop.doorLocalX, 1.25, shop.centerZ + shop.depth / 2 + 0.15),
      text: '🚪 走出门店回到商业街',
      className: 'chip-full',
      clickable: true,
    });

    if (this.activeShop === 'hardware') {
      labels.push({
        id: 'lbl_gear_counter',
        position: this.gearCounterPos.clone().add(new THREE.Vector3(0, 2.05, 0)),
        text: '🛠️ 防身装备铺 [E/G]',
        className: 'chip-door',
        clickable: true,
      });
    }

    for (const a of this.aisles) {
      if (a.shopId !== this.activeShop) continue;
      const locked = Boolean(a.backroomOnly && !this.isApoc);
      labels.push({
        id: `lbl_${a.id}`,
        position: a.pos.clone().add(new THREE.Vector3(0, 2.18, 0)),
        text: locked
          ? `🔒 ${a.label} (灾后开放)`
          : a.stockLeft > 0
            ? `${a.label} (${a.stockLeft})`
            : `${a.label} [已扫空!]`,
        className:
          locked
            ? undefined
            : a.stockLeft > 0 && (this.isApoc || a.kind === 'med')
              ? 'chip-full'
              : a.kind === 'freezer'
                ? 'chip-ice'
                : undefined,
        clickable: true,
      });
    }

    for (const c of this.blueprintCrates) {
      if (c.shopId !== this.activeShop) continue;
      const claimed = Boolean(gameStore.getState().claimedBlueprintsToday[c.shopId]);
      labels.push({
        id: `lbl_${c.id}`,
        position: c.pos.clone().add(new THREE.Vector3(0, 1.9, 0)),
        text: !this.isApoc
          ? '🔒 稀有蓝图箱 (灾后后仓开放)'
          : claimed
            ? '✓ 今日装修蓝图已领'
            : '🎁 稀有家装蓝图箱 [E]',
        className: this.isApoc && !claimed ? 'chip-door' : undefined,
        clickable: true,
      });
    }

    return labels;
  }

  /**
   * Architectural wall & doorway walkability check (smooth real walls + open shop doorways!).
   */
  private isWalkable(x: number, z: number): boolean {
    // 1. Open Sidewalk & Asphalt Boulevard
    if (z >= 1.65 && z <= 5.85) {
      return x >= -12.85 && x <= 13.45;
    }

    // 2. Check each of the 3 physical shop buildings (z < 1.65)
    for (const shop of SHOP_BUILDINGS) {
      const minX = shop.centerX - shop.width / 2 + 0.42;
      const maxX = shop.centerX + shop.width / 2 - 0.42;
      if (x < minX || x > maxX) continue;

      const doorCenterX = shop.centerX + shop.doorLocalX;
      const doorHalfW = shop.doorWidth / 2 - 0.15;

      // Front doorway passage (z ∈ [1.12, 1.65])
      if (z >= 1.12 && z < 1.65) {
        return Math.abs(x - doorCenterX) <= doorHalfW;
      }

      // Interior Front Hall (z ∈ [-2.55, 1.12])
      if (z >= -2.55 && z < 1.12) {
        return !this.hitsShopProp(shop.id, x, z);
      }

      // Internal Backroom Doorway Passage (z ∈ [-3.15, -2.55], apocalypse only!)
      if (z >= -3.15 && z < -2.55) {
        if (!this.isApoc) return false;
        return Math.abs(x - shop.centerX) <= 0.85;
      }

      // Backroom Vault (z ∈ [-5.75, -3.15], apocalypse only!)
      if (z >= -5.75 && z < -3.15) {
        if (!this.isApoc) return false;
        return !this.hitsShopProp(shop.id, x, z);
      }
    }

    return false;
  }

  private hitsShopProp(shopId: ShopId, x: number, z: number): boolean {
    const pad = 0.24;
    for (const a of this.aisles) {
      if (a.shopId !== shopId) continue;
      if (Math.abs(x - a.pos.x) < a.halfW + pad && Math.abs(z - a.pos.z) < a.halfD + pad) {
        return true;
      }
    }
    for (const c of this.blueprintCrates) {
      if (c.shopId !== shopId) continue;
      if (Math.abs(x - c.pos.x) < 0.56 && Math.abs(z - c.pos.z) < 0.48) {
        return true;
      }
    }
    // Interior centerpiece counters (Supermarket checkout, Pharmacy Rx counter & Hardware workbench)
    if (shopId === 'supermarket') {
      const cx = SHOP_MAP.supermarket.centerX + 3.05;
      const cz = SHOP_MAP.supermarket.centerZ + 2.9;
      if (Math.abs(x - cx) < 0.54 && Math.abs(z - cz) < 0.72) return true;
    } else if (shopId === 'pharmacy') {
      const cx = SHOP_MAP.pharmacy.centerX + 1.65;
      const cz = SHOP_MAP.pharmacy.centerZ + 0.45;
      if (Math.abs(x - cx) < 0.96 && Math.abs(z - cz) < 0.52) return true;
    } else if (shopId === 'hardware') {
      const cx = SHOP_MAP.hardware.centerX + 1.8;
      const cz = SHOP_MAP.hardware.centerZ + 0.45;
      if (Math.abs(x - cx) < 0.98 && Math.abs(z - cz) < 0.52) return true;
    }
    return false;
  }

  private computeMoveSpeed(weatherMode: WeatherVisualMode): number {
    let base = 5.1;
    if (this.activeShop === null) {
      if (weatherMode === 'acid_rain' && gameStore.getTotalItemCount('n95_mask') <= 0) {
        base = 4.35;
      } else if (weatherMode === 'blizzard') {
        base = 4.55;
      }
    }
    if (gameStore.getState().scraped) {
      base *= 0.82; // Light scrape gentle -18% speed dip (zero death, treat at 1F med cabinet!)
    }
    if (this.blockTimer > 0) {
      base *= 0.72; // Braced shield stance
    }
    return base;
  }

  private movePlayerSmoothly(moveX: number, moveZ: number, dt: number, weatherMode: WeatherVisualMode): void {
    const speed = this.computeMoveSpeed(weatherMode);
    let px = this.playerGroup.position.x;
    let pz = this.playerGroup.position.z;

    const tryX = px + moveX * speed * dt;
    if (this.isWalkable(tryX, pz)) {
      px = tryX;
    }

    const tryZ = pz + moveZ * speed * dt;
    if (this.isWalkable(px, tryZ)) {
      pz = tryZ;
    } else if (Math.abs(moveZ) > 0.1) {
      // Gentle doorway funnel assist so players never snag on doorframes!
      for (const shop of SHOP_BUILDINGS) {
        const frontDoorX = shop.centerX + shop.doorLocalX;
        const nearFrontZ = (pz >= 1.45 && pz <= 2.15 && moveZ < 0) || (pz >= 0.7 && pz <= 1.25 && moveZ > 0);
        if (nearFrontZ && Math.abs(px - frontDoorX) < shop.doorWidth / 2 + 0.65) {
          const nudge = Math.sign(frontDoorX - px) * Math.min(Math.abs(frontDoorX - px), 2.9 * dt);
          if (this.isWalkable(px + nudge, pz)) px += nudge;
          break;
        }
        if (this.isApoc) {
          const nearBackZ =
            (pz >= -2.7 && pz <= -2.1 && moveZ < 0) || (pz >= -3.55 && pz <= -3.0 && moveZ > 0);
          if (nearBackZ && Math.abs(px - shop.centerX) < 1.35) {
            const nudge = Math.sign(shop.centerX - px) * Math.min(Math.abs(shop.centerX - px), 2.8 * dt);
            if (this.isWalkable(px + nudge, pz)) px += nudge;
            break;
          }
        }
      }
    }

    this.playerGroup.position.x = px;
    this.playerGroup.position.z = pz;

    const yaw = Math.atan2(moveX, moveZ);
    this.playerGroup.rotation.y = yaw;
    this.walkClock += dt * 12;
    this.playerGroup.position.y = 0.04 + Math.abs(Math.sin(this.walkClock)) * 0.095;

    // Smoothly trail shopping cart behind the player
    const len = Math.hypot(moveX, moveZ) || 1;
    const nx = moveX / len;
    const nz = moveZ / len;
    const desiredCartX = px - nx * 0.92;
    const desiredCartZ = pz - nz * 0.92;
    const lerpT = Math.min(1, dt * 6.8);
    const nextCartX = THREE.MathUtils.lerp(this.cartCtrl.group.position.x, desiredCartX, lerpT);
    const nextCartZ = THREE.MathUtils.lerp(this.cartCtrl.group.position.z, desiredCartZ, lerpT);
    this.cartCtrl.group.position.x = nextCartX;
    this.cartCtrl.group.position.z = nextCartZ;
    this.cartCtrl.group.rotation.y = yaw - Math.PI / 2;
  }

  private syncPlayerLocation(): void {
    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;
    const insideShop = getShopAtPosition(px, pz);
    this.activeShop = insideShop;

    const distToHome = Math.hypot(px - HOME_GATE_POS.x, pz - HOME_GATE_POS.z);
    const nextLoc: DistrictLocationId = insideShop ?? (distToHome < 2.3 ? 'home_gate' : 'street');

    if (nextLoc !== this.currentLocationId) {
      this.currentLocationId = nextLoc;
      gameEvents.emit('district-location-changed', nextLoc);
    }
  }

  private syncStreetLampBulbs(nowSec: number): void {
    if (!this.weatherCtrl) return;
    const mode = this.weatherCtrl.getMode();
    for (let i = 0; i < this.streetLights.length; i++) {
      const pt = this.streetLights[i];
      const bulbMat = this.streetBulbMats[i];
      if (!bulbMat) continue;

      if (mode === 'blackout' || pt.intensity <= 0.05) {
        bulbMat.color.setHex(0x28323e);
        bulbMat.emissive.setHex(0x0b1018);
        bulbMat.emissiveIntensity = 0.05;
      } else {
        bulbMat.color.setHex(mode === 'clear_pre' ? 0xfff5db : 0xe4f5ff);
        bulbMat.emissive.copy(pt.color);
        let intensity = mode === 'clear_pre' ? 2.9 : 2.55;
        if (i === 1 && (mode === 'rain_calm' || mode === 'acid_rain')) {
          const wave = Math.sin(nowSec * 19.0) * Math.sin(nowSec * 7.3);
          if (wave > 0.72) intensity *= 0.4;
        }
        bulbMat.emissiveIntensity = intensity;
      }
    }
  }

  private updateShopCutawaysAndAmbient(dt: number, nowSec: number): void {
    let brightestShop: ShopRuntime3D | null = null;
    for (const shop of this.shops) {
      const targetReveal = this.activeShop === shop.def.id ? 1 : 0;
      shop.revealProgress = THREE.MathUtils.lerp(shop.revealProgress, targetReveal, Math.min(1, dt * 7.8));
      if (Math.abs(shop.revealProgress - targetReveal) < 0.002) {
        shop.revealProgress = targetReveal;
      }

      if (Math.abs(shop.revealProgress - shop.lastAppliedReveal) > 0.0005) {
        shop.lastAppliedReveal = shop.revealProgress;
        const r = shop.revealProgress;
        const ease = r * r * (3 - 2 * r);

        // Lift roof & front facade upward +1.85 units and smoothly fade transparent!
        shop.cutawayRoofGroup.position.y = ease * 1.85;
        shop.cutawayRoofGroup.visible = ease < 0.96;

        // Smoothly cut down internal 2.68m backroom partition to a low 0.64m dwarf wall so backroom shelves & crates are 100% visible!
        shop.backroomPartitionGroup.scale.y = THREE.MathUtils.lerp(1.0, 0.24, ease);

        // Toggle occluded interior details, aisles & blueprint crates (0 visual change, ~120+ saved Draw Calls!)
        const interiorOpen = r > 0.01;
        shop.interiorGroup.visible = interiorOpen;
        for (const a of this.aisles) {
          if (a.shopId !== shop.def.id) continue;
          a.group.visible = interiorOpen;
        }
        for (const c of this.blueprintCrates) {
          if (c.shopId !== shop.def.id) continue;
          c.group.visible = interiorOpen;
        }

        for (const entry of shop.cutawayMats) {
          const alpha = entry.baseOpacity * (1 - ease);
          entry.mat.opacity = alpha;
          entry.mat.transparent = entry.baseTransparent || ease > 0.01;
          entry.mat.depthWrite = !entry.baseTransparent && ease < 0.08;
        }
      }

      if (!brightestShop || shop.revealProgress > brightestShop.revealProgress) {
        brightestShop = shop;
      }

      // Spin rooftop HVAC fans & exhaust vents when roof is visible
      if (shop.cutawayRoofGroup.visible) {
        for (const fan of shop.hvacFans) {
          fan.rotation.y += dt * (this.isApoc ? 1.4 : 4.2);
        }
        if (shop.neonCross) {
          shop.neonCross.rotation.y = Math.sin(nowSec * 1.2) * 0.22;
        }
      }
    }

    // Drive the 2 pooled interior PointLights smoothly via intensity (never toggling .visible!)
    if (brightestShop && brightestShop.revealProgress > 0.005) {
      const r = brightestShop.revealProgress;
      const ease = r * r * (3 - 2 * r);
      this.shopFrontLight.position.set(brightestShop.def.centerX, 2.75, brightestShop.def.centerZ + 1.35);
      this.shopFrontLight.color.setHex(brightestShop.interiorLightColors[0]);
      this.shopFrontLight.intensity = brightestShop.interiorBaseIntensities[0] * ease;

      this.shopBackLight.position.set(brightestShop.def.centerX, 2.65, brightestShop.def.centerZ - 2.15);
      this.shopBackLight.color.setHex(brightestShop.interiorLightColors[1]);
      this.shopBackLight.intensity = brightestShop.interiorBaseIntensities[1] * ease;
    } else {
      this.shopFrontLight.intensity = 0;
      this.shopBackLight.intensity = 0;
    }

    // Gentle pulse on Hardware Gear Counter floor beacon
    if (this.gearCounterRing) {
      const s = 0.98 + Math.sin(nowSec * 3.6) * 0.06;
      this.gearCounterRing.scale.setScalar(s);
    }

    // Gentle hover animation on unclaimed blueprint beacons
    for (const c of this.blueprintCrates) {
      if (c.beacon.visible) {
        c.beacon.position.y = 1.15 + Math.sin(nowSec * 3.1) * 0.1;
        c.beacon.rotation.y += dt * 1.8;
      }
    }

    // Keep boulevard streetlamp globes visually in sync with WeatherController (e.g. Blackout!)
    this.syncStreetLampBulbs(nowSec);

    // Animate Hilltop Fortress Vista sweeping searchlight cone & cyan electric fence pulse orbs
    if (this.hilltopSearchlightPivot) {
      this.hilltopSearchlightPivot.rotation.y = Math.sin(nowSec * 0.62) * 0.52;
    }
    if (this.hilltopFencePulses.length > 0) {
      const fx = 2.25;
      const fz = 2.08;
      for (const p of this.hilltopFencePulses) {
        p.t = (p.t + dt * 0.24) % 1;
        const u = p.t * 4;
        if (u < 1) {
          p.mesh.position.set(THREE.MathUtils.lerp(-fx, fx, u), 0.78, -fz);
        } else if (u < 2) {
          p.mesh.position.set(fx, 0.78, THREE.MathUtils.lerp(-fz, fz, u - 1));
        } else if (u < 3) {
          p.mesh.position.set(THREE.MathUtils.lerp(fx, -fx, u - 2), 0.78, fz);
        } else {
          p.mesh.position.set(-fx, 0.78, THREE.MathUtils.lerp(fz, -fz, u - 3));
        }
      }
    }
  }

  public update(
    dt: number,
    input: {
      moveX: number;
      moveZ: number;
      interactPressed: boolean;
      alarmPressed: boolean;
      batPressed: boolean;
      blockPressed?: boolean;
    }
  ): void {
    const safeDt = Math.min(dt, 0.08);
    const nowSec = performance.now() * 0.001;

    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - safeDt);
    if (this.blockCooldown > 0) this.blockCooldown = Math.max(0, this.blockCooldown - safeDt);
    if (this.alarmCooldown > 0) this.alarmCooldown = Math.max(0, this.alarmCooldown - safeDt);
    if (this.blockTimer > 0) {
      this.blockTimer = Math.max(0, this.blockTimer - safeDt);
      if (this.blockTimer <= 0) {
        this.gearRig.setBlocking(false);
      }
    }
    if (this.playerInvuln > 0) this.playerInvuln = Math.max(0, this.playerInvuln - safeDt);

    this.gearRig.update(safeDt);

    // 0. Live weather mode sync (transforms 3D street weather & Hilltop Fortress Vista live on day advance!)
    const weatherMode = gameStore.getWeatherVisualMode();
    if (this.weatherCtrl && this.weatherCtrl.getMode() !== weatherMode) {
      this.weatherCtrl.setMode(weatherMode);
    }
    if (this.lastHilltopWeatherMode !== weatherMode) {
      this.syncHilltopVistaWeather(weatherMode);
    }

    // 1. Move survivor cleanly across the commercial street & through physical shop doorways
    if (input.moveX !== 0 || input.moveZ !== 0) {
      this.movePlayerSmoothly(input.moveX, input.moveZ, safeDt, weatherMode);
    } else {
      this.playerGroup.position.y = THREE.MathUtils.lerp(this.playerGroup.position.y, 0.04, Math.min(1, safeDt * 10));
    }

    // 2. Live location tracking, 3D weather simulation & roof-cutaway reveals
    this.syncPlayerLocation();
    this.weatherCtrl?.update(safeDt, true);
    this.updateShopCutawaysAndAmbient(safeDt, nowSec);

    // 3. Flying items into shopping cart + aisle squash-bounce + combat VFX + dropped item bags
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      f.elapsed += safeDt;
      const u = Math.min(1, f.elapsed / f.duration);
      const end = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.6, 0));
      const pos = new THREE.Vector3().lerpVectors(f.start, end, u);
      pos.y += Math.sin(u * Math.PI) * 1.35;
      f.mesh.position.copy(pos);
      f.mesh.rotation.y += safeDt * 10;
      if (u >= 1) {
        this.scene.remove(f.mesh);
        disposeObject3D(f.mesh);
        this.flyingItems.splice(i, 1);
      }
    }

    for (let i = this.combatVfx.length - 1; i >= 0; i--) {
      const v = this.combatVfx[i];
      v.elapsed += safeDt;
      const u = Math.min(1, v.elapsed / v.duration);
      const s = THREE.MathUtils.lerp(v.startScale, v.endScale, u);
      v.mesh.scale.setScalar(s);
      v.mat.opacity = Math.max(0, v.baseOpacity * (1 - u));
      if (u >= 1) {
        this.scene.remove(v.mesh);
        disposeObject3D(v.mesh);
        this.combatVfx.splice(i, 1);
      }
    }

    for (let i = this.droppedPacks.length - 1; i >= 0; i--) {
      const pack = this.droppedPacks[i];
      pack.age += safeDt;
      pack.group.children[0].rotation.y += safeDt * 2.6;
      pack.group.children[0].position.y = 0.28 + Math.sin(nowSec * 4.5 + i) * 0.08;
      pack.ring.scale.setScalar(0.95 + Math.sin(nowSec * 5.2 + i) * 0.12);
      // Auto-recover when player walks over bag after brief 0.45s drop grace
      if (pack.age > 0.45 && this.playerGroup.position.distanceTo(pack.pos) < 1.25) {
        this.collectDroppedPack(pack, false);
      }
    }

    for (const a of this.aisles) {
      if (a.bouncePhase > 0) {
        a.bouncePhase = Math.max(0, a.bouncePhase - safeDt * 5);
        const s = 1 + Math.sin(a.bouncePhase * Math.PI) * 0.07;
        a.group.scale.set(s, 1 / Math.sqrt(s), s);
      } else {
        a.group.scale.set(1, 1, 1);
      }
    }

    // 4. Active alarm / pebble decoy flight & pulse
    if (this.activeAlarm) {
      if (!this.activeAlarm.landed) {
        this.activeAlarm.throwElapsed += safeDt;
        const u = Math.min(1, this.activeAlarm.throwElapsed / this.activeAlarm.throwDuration);
        const pos = new THREE.Vector3().lerpVectors(this.activeAlarm.startPos, this.activeAlarm.pos, u);
        pos.y += Math.sin(u * Math.PI) * 1.45;
        this.activeAlarm.mesh.position.copy(pos);
        this.activeAlarm.mesh.rotation.y += safeDt * 12;
        if (u >= 1) {
          this.activeAlarm.landed = true;
          this.activeAlarm.mesh.position.copy(this.activeAlarm.pos);
          this.activeAlarm.ring.visible = true;
          if (this.activeAlarm.isRealAlarm) {
            sfx.playAlarm();
            this.onFloatMsg(this.activeAlarm.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), '⏰ 叮铃铃！引开丧尸', '#ffe878');
          } else {
            sfx.playPebbleToss();
            this.onFloatMsg(this.activeAlarm.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), '🪨 啪嗒！小石子引怪', '#cfe6f7');
          }
        }
      } else {
        this.activeAlarm.timer -= safeDt;
        const pulse = 1 + ((nowSec * 4) % 1) * (this.activeAlarm.isRealAlarm ? 2.6 : 1.5);
        this.activeAlarm.ring.scale.setScalar(pulse);
        (this.activeAlarm.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          0.8 - (pulse - 1) * (this.activeAlarm.isRealAlarm ? 0.3 : 0.48)
        );
        if (this.activeAlarm.timer <= 0) {
          this.scene.remove(this.activeAlarm.mesh, this.activeAlarm.ring);
          disposeObject3D(this.activeAlarm.mesh);
          disposeObject3D(this.activeAlarm.ring);
          this.activeAlarm = null;
        }
      }
    }

    // 5. True-Cone Vision + HP + Knockback + KO/Respawn Combat Zombies (2 street + 3 shop backroom/mid)
    for (const z of this.zombies) {
      if (!z.alive) {
        if (z.koAnimTimer > 0) {
          z.koAnimTimer = Math.max(0, z.koAnimTimer - safeDt);
          const u = 1 - z.koAnimTimer / 0.45;
          z.group.rotation.z = u * (Math.PI * 0.48);
          z.group.rotation.y += safeDt * 9;
          const shrink = Math.max(0.01, 1 - u * 0.92);
          z.group.scale.setScalar(shrink);
          if (z.koAnimTimer <= 0) {
            z.group.visible = false;
          }
        } else {
          z.respawnTimer -= safeDt;
          if (z.respawnTimer <= 0) {
            const safeDist = z.home.distanceTo(this.playerGroup.position) > 3.2;
            if (safeDist) {
              z.alive = true;
              z.hp = z.maxHp;
              z.stunTimer = 0;
              z.hitFlashTimer = 0;
              z.knockbackVel.set(0, 0, 0);
              z.group.position.copy(z.home);
              z.group.rotation.set(0, 0, 0);
              z.group.scale.setScalar(1);
              z.overlay.setHp(z.hp, z.maxHp);
              z.overlay.setStunned(false);
              if (z.shopId === null) {
                z.group.visible = true;
              }
            } else {
              z.respawnTimer = 4.0;
            }
          }
        }
        continue;
      }

      if (z.shopId !== null) {
        const shopRt = this.shopMap.get(z.shopId);
        z.group.visible = Boolean(shopRt && shopRt.revealProgress > 0.18);
      } else {
        z.group.visible = true;
      }

      // Smooth physics-style knockback decay
      if (z.knockbackVel.lengthSq() > 0.01) {
        const stepPos = z.group.position.clone().addScaledVector(z.knockbackVel, safeDt);
        this.clampZombiePos(z, stepPos);
        z.group.position.x = stepPos.x;
        z.group.position.z = stepPos.z;
        z.knockbackVel.multiplyScalar(Math.max(0, 1 - safeDt * 9.5));
      }

      if (z.hitFlashTimer > 0) {
        z.hitFlashTimer = Math.max(0, z.hitFlashTimer - safeDt);
        const s = 1 + Math.sin((z.hitFlashTimer / 0.2) * Math.PI) * 0.14;
        z.group.scale.set(s, 1 / Math.sqrt(s), s);
      } else {
        z.group.scale.set(1, 1, 1);
      }

      z.overlay.update(safeDt);

      if (z.stunTimer > 0) {
        z.stunTimer = Math.max(0, z.stunTimer - safeDt);
        z.cone.visible = false;
        z.overlay.setStunned(z.stunTimer > 0);
        z.group.rotation.y += safeDt * 4.6;
        continue;
      }
      z.overlay.setStunned(false);
      z.cone.visible = z.group.visible;

      const target = z.home.clone();
      const bloodMoonMult = weatherMode === 'blood_moon' && z.shopId === null ? 1.18 : 1.0;
      let speed = z.speed * bloodMoonMult;

      const alarmMatchesZone =
        Boolean(this.activeAlarm && this.activeAlarm.landed && this.activeAlarm.shopId === z.shopId);
      const playerInSameZone = this.activeShop === z.shopId;
      const playerSafeAtHomeGate = z.shopId === null && this.playerGroup.position.x < -10.1;

      const alarmDist =
        alarmMatchesZone && this.activeAlarm ? z.group.position.distanceTo(this.activeAlarm.pos) : Infinity;

      // True Forward Vision Cone Detection (2.35m within 63° forward cone OR 1.05m rear bump)!
      let spottedPlayer = false;
      if (playerInSameZone && !playerSafeAtHomeGate) {
        const toPx = this.playerGroup.position.x - z.group.position.x;
        const toPz = this.playerGroup.position.z - z.group.position.z;
        const pDist = Math.hypot(toPx, toPz);
        if (pDist < 1.05) {
          spottedPlayer = true;
        } else if (pDist < 2.35) {
          const zFwdX = Math.sin(z.group.rotation.y);
          const zFwdZ = Math.cos(z.group.rotation.y);
          const dot = (toPx * zFwdX + toPz * zFwdZ) / pDist;
          if (dot >= Math.cos(0.58)) {
            spottedPlayer = true;
          }
        }
      }

      if (alarmMatchesZone && this.activeAlarm && alarmDist <= this.activeAlarm.attractRadius) {
        target.copy(this.activeAlarm.pos);
        speed = 1.55 * bloodMoonMult;
      } else if (spottedPlayer) {
        target.copy(this.playerGroup.position);
        speed = 1.58 * bloodMoonMult;
      } else if (z.axis === 'x') {
        target.x = z.home.x + z.dir * z.range;
        if (Math.abs(z.group.position.x - target.x) < 0.2) z.dir *= -1;
      } else {
        target.z = z.home.z + z.dir * z.range;
        if (Math.abs(z.group.position.z - target.z) < 0.2) z.dir *= -1;
      }

      const deltaVec = target.sub(z.group.position).setY(0);
      if (deltaVec.length() > 0.15) {
        deltaVec.normalize();
        const nextPos = z.group.position.clone().add(deltaVec.multiplyScalar(speed * safeDt));
        this.clampZombiePos(z, nextPos);
        z.group.position.x = nextPos.x;
        z.group.position.z = nextPos.z;
        z.group.rotation.y = Math.atan2(deltaVec.x, deltaVec.z);
        z.group.position.y = 0.04 + Math.abs(Math.sin(nowSec * 7.2)) * 0.06;
      }

      // Zombie Contact -> Perfect Parry / Armor Shield Block / Cozy Scrape & Recoverable Drop!
      if (
        z.group.visible &&
        this.playerInvuln <= 0 &&
        playerInSameZone &&
        !playerSafeAtHomeGate &&
        z.group.position.distanceTo(this.playerGroup.position) < 0.86
      ) {
        const perfectBlock = this.blockTimer > 0;
        const res = gameStore.resolveZombieAttack(perfectBlock);
        this.syncCartVisual();
        this.syncGearVisual();

        if (res.outcome === 'parry') {
          this.playerInvuln = 1.4;
          this.blockTimer = 0;
          this.gearRig.setBlocking(false);
          this.gearRig.triggerParryFlash();
          sfx.playParry();
          this.spawnShockwaveRing(this.playerGroup.position, res.aoeCounterRadius || 2.4, 0xffe46b, 0.4);

          const radius = res.aoeCounterRadius || 2.4;
          for (const other of this.zombies) {
            if (!other.alive || !other.group.visible || other.shopId !== this.activeShop) continue;
            if (other.group.position.distanceTo(this.playerGroup.position) <= radius) {
              other.stunTimer = Math.max(other.stunTimer, res.counterStunSec);
              other.overlay.setStunned(true);
              const away = other.group.position.clone().sub(this.playerGroup.position).setY(0);
              if (away.lengthSq() < 0.001) away.set(1, 0, 0);
              away.normalize();
              other.knockbackVel.copy(away.multiplyScalar(8.2));
            }
          }
          this.onFloatMsg(
            this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.85, 0)),
            `✨ 完美弹反！震晕 ${res.counterStunSec.toFixed(1)}s`,
            '#ffe878'
          );
          gameStore.notifyToast(res.message);
        } else if (res.outcome === 'armor_blocked') {
          this.playerInvuln = 1.5;
          const armor = ARMOR_MAP[gameStore.getState().equippedArmor];
          const isTesla = armor.id === 'tesla_suit';
          this.gearRig.triggerArmorHitFlash(armor.accentColor);
          sfx.playArmorBlock(isTesla);

          if (res.counterStunSec > 0) {
            z.stunTimer = Math.max(z.stunTimer, res.counterStunSec);
            z.overlay.setStunned(true);
            const away = z.group.position.clone().sub(this.playerGroup.position).setY(0);
            if (away.lengthSq() < 0.001) away.set(1, 0, 0);
            away.normalize();
            z.knockbackVel.copy(away.multiplyScalar(6.5));
          }

          if (res.aoeCounterRadius > 0) {
            this.spawnShockwaveRing(this.playerGroup.position, res.aoeCounterRadius, armor.accentColor, 0.38);
            for (const other of this.zombies) {
              if (!other.alive || !other.group.visible || other.shopId !== this.activeShop || other === z) continue;
              if (other.group.position.distanceTo(this.playerGroup.position) <= res.aoeCounterRadius) {
                other.stunTimer = Math.max(other.stunTimer, res.counterStunSec);
                other.overlay.setStunned(true);
                this.spawnElectricArcBolt(this.playerGroup.position, other.group.position, armor.accentColor);
              }
            }
          }

          this.onFloatMsg(
            this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.8, 0)),
            `🛡️ 护甲挡下！（剩 ${res.remainingShield} 盾）`,
            armor.accentHex
          );
          gameStore.notifyToast(res.message);
        } else {
          // Light scrape (zero death, drop 1-2 cart items right at feet for 100% recovery!)
          this.playerInvuln = 1.8;
          sfx.playScrape();
          const escapeDir = this.playerGroup.position.clone().sub(z.group.position).setY(0);
          if (escapeDir.lengthSq() < 0.001) escapeDir.set(-1, 0, 0);
          escapeDir.normalize();
          const dropOrigin = this.playerGroup.position.clone();
          const knockX = this.playerGroup.position.x + escapeDir.x * 1.1;
          const knockZ = this.playerGroup.position.z + escapeDir.z * 1.1;
          if (this.isWalkable(knockX, knockZ)) {
            this.playerGroup.position.x = knockX;
            this.playerGroup.position.z = knockZ;
          }
          res.droppedItems.forEach((itemId, idx) => this.spawnDroppedPack(itemId, dropOrigin, idx));
          this.onFloatMsg(
            this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.75, 0)),
            res.droppedItems.length > 0 ? '🩹 轻度擦伤！尾货掉在脚边可捡回' : '🩹 轻度擦伤！回屋医药柜可治疗',
            '#ff9b8e'
          );
          gameStore.notifyToast(res.message);
        }
      }
    }

    // 6. Contextual interaction (deduplicated to avoid 60fps DOM writes) & shortcuts
    const nearest = this.findNearestAction(weatherMode);
    if (nearest.hint !== this.lastContextHint) {
      this.lastContextHint = nearest.hint;
      gameEvents.emit('context-hint', nearest.hint);
    }

    if (input.interactPressed) nearest.action?.();
    if (input.alarmPressed) this.throwAlarmDecoy();
    if (input.batPressed) this.performMeleeAttack();
    if (input.blockPressed) this.startBlock();
  }

  private findNearestAction(weatherMode: WeatherVisualMode): { hint: string; action?: () => void } {
    const p = this.playerGroup.position;
    const hasN95Mask = gameStore.getTotalItemCount('n95_mask') > 0;
    const outdoorMaskPrefix =
      this.activeShop === null && weatherMode === 'acid_rain' && hasN95Mask
        ? '😷 防毒口罩生效中（免疫酸雨毒雾）· '
        : '';

    // 0. Nearby dropped item bag takes highest priority for instant 100% pickup!
    for (const pack of this.droppedPacks) {
      if (p.distanceTo(pack.pos) < 2.2) {
        const def = ITEM_MAP[pack.itemId];
        return {
          hint: `[E / 走近 / 点击] 捡回掉落物资【${def?.name ?? '物资'}】（100% 完整找回！）`,
          action: () => this.collectDroppedPack(pack, false),
        };
      }
    }

    // 1. Mountain-Road Checkpoint Return Gate
    const distHome = Math.hypot(p.x - HOME_GATE_POS.x, p.z - HOME_GATE_POS.z);
    if (distHome < 1.85) {
      return {
        hint: `${outdoorMaskPrefix}[E / 点击盘山道检查站] 沿盘山道推车返回山顶暖光安全屋（当前推车 ${gameStore.getCartCount()} / ${gameStore.getState().cartCapacity} 件）`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SafeHouseScene');
        },
      };
    }

    // 2. Inside an active shop: check hardware gear counter, blueprint crate, aisles, and closed backroom gate
    if (this.activeShop !== null) {
      const shop = SHOP_MAP[this.activeShop];

      if (this.activeShop === 'hardware' && p.distanceTo(this.gearCounterPos) < 2.35) {
        return {
          hint: '[E / G / 点击装备柜台] 打开【DIY 防身装备铺】购置/换装非枪支冷兵器与防暴护甲、维修护盾与补货闹钟！',
          action: () => {
            sfx.playOpenFridge();
            gameEvents.emit('open-gear-shop');
          },
        };
      }

      // Blueprint crate priority when right next to it
      for (const c of this.blueprintCrates) {
        if (c.shopId !== this.activeShop) continue;
        if (p.distanceTo(c.pos) < 2.2) {
          const claimed = Boolean(gameStore.getState().claimedBlueprintsToday[c.shopId]);
          if (claimed) {
            return { hint: `【${shop.name}】今日后仓装修蓝图已领完！明天再来寻宝或继续扫货吧` };
          }
          return {
            hint: `[E / 点击] 开启后仓金色【稀有家装蓝图箱】，免费解锁【${shop.name}】专属家居装饰！`,
            action: () => this.claimBlueprintCrate(c),
          };
        }
      }

      // Nearest aisle in this shop
      let best: Aisle3D | null = null;
      let bestD = 2.45;
      for (const a of this.aisles) {
        if (a.shopId !== this.activeShop) continue;
        const d = p.distanceTo(a.pos);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
      if (best) {
        if (best.backroomOnly && !this.isApoc) {
          return { hint: `🔒 【${best.label}】位于员工后仓，推进到 Day 1 末日后即可开门免费“零元购”！` };
        }
        if (best.stockLeft <= 0) {
          return { hint: `【${best.label}】已被搬空！逛逛店内其他货架或走出门店去隔壁商铺吧` };
        }
        return {
          hint: this.isApoc
            ? `[E / 点击] 免费“零元购”狂扫【${best.label}】！([Q] 闹钟引怪 · [F] 球棒敲晕)`
            : `[E / 点击] 疯狂扫货【${best.label}】装进 3D 购物车（剩余 ${best.stockLeft} 组）`,
          action: () => this.sweepAisle(best!),
        };
      }

      // Standing right in front of the locked backroom security shutter pre-apocalypse
      if (!this.isApoc && Math.abs(p.x - shop.centerX) < 1.3 && p.z < -2.0) {
        return {
          hint: `🔒 【${shop.name}】员工后仓灾前暂不开放，Day 1 末日后自动解锁稀有冷链/处方药库与隐藏装修蓝图！`,
        };
      }

      return {
        hint: this.isApoc
          ? `正在【${shop.name}】室内零元购：后仓铁门已开启！靠近货架或金色蓝图箱按 [E] 搜刮，[Q] 闹钟 · [F] 球棒`
          : `正在【${shop.name}】室内扫货：走到任意货架旁按 [E] 或点击连扫装车，向南走出大门即可回到商业街！`,
      };
    }

    // 3. Standing right outside a shop doorway on the sidewalk
    for (const shop of SHOP_BUILDINGS) {
      const doorX = shop.centerX + shop.doorLocalX;
      const doorZ = shop.centerZ + shop.depth / 2;
      if (Math.hypot(p.x - doorX, p.z - doorZ) < 1.9) {
        return {
          hint: `${outdoorMaskPrefix}向上推车走进【${shop.name}】大门（或按 [E] / 点击门店），屋顶将自动掀开入内搜刮！`,
          action: () => {
            this.playerGroup.position.set(doorX, 0.04, doorZ - 0.65);
            this.playerGroup.rotation.y = Math.PI;
            this.cartCtrl.group.position.set(doorX, 0.04, doorZ + 0.25);
            sfx.playOpenFridge();
            this.syncPlayerLocation();
          },
        };
      }
    }

    if (weatherMode === 'acid_rain') {
      return {
        hint: hasN95Mask
          ? '😷 防毒口罩生效中（免疫酸雨毒雾）· 避开街头慢速丧尸，走进【超市 / 24H药房 / 五金建材】大门掀开屋顶搜刮！（[Q] 闹钟 · [F] 球棒）'
          : '☣️ 室外酸雨飘落，快进 24H 药房顺一盒防毒口罩更稳妥！',
      };
    }
    if (weatherMode === 'blizzard') {
      return {
        hint: '❄️ 室外暴雪纷飞，快扫完货推车回暖光安全屋吃火锅！',
      };
    }
    if (weatherMode === 'blackout') {
      return {
        hint: '⚡ 全城大停电：街区路灯熄灭，趁闪电照亮商业街进店零元购光伏组件与电池！（[Q] 闹钟 · [F] 球棒）',
      };
    }
    if (weatherMode === 'drought') {
      return {
        hint: '💧 市政断水荒：快去【社区仓储超市】后仓搬空整箱矿泉水，回家还能高溢价换神装！',
      };
    }
    if (weatherMode === 'blood_moon') {
      return {
        hint: '🧟 红月尸潮来袭：街头丧尸脚步略快，按 [Q] 闹钟引怪 / [F] 球棒敲晕，扫完快回家守门！',
      };
    }

    return {
      hint: this.isApoc
        ? '雨夜商业街零元购：避开街头慢速丧尸，直接走进【超市 / 24H药房 / 五金建材】大门掀开屋顶搜刮！（[Q] 闹钟 · [F] 球棒）'
        : '微缩商业街自由探索：推车向右逛【仓储超市 / 24H药房 / 五金建材】，走进任意大门即自动掀开屋顶入内扫货！',
    };
  }

  public dispose(): void {
    this.weatherCtrl?.dispose();
    this.weatherCtrl = null;
    if (this.activeAlarm) {
      disposeObject3D(this.activeAlarm.mesh);
      disposeObject3D(this.activeAlarm.ring);
      this.activeAlarm = null;
    }
    for (const f of this.flyingItems) {
      disposeObject3D(f.mesh);
    }
    this.flyingItems.length = 0;
    for (const v of this.combatVfx) {
      disposeObject3D(v.mesh);
    }
    this.combatVfx.length = 0;
    for (const pack of this.droppedPacks) {
      disposeObject3D(pack.group);
    }
    this.droppedPacks.length = 0;
    disposeSceneChildren(this.scene);
  }
}
