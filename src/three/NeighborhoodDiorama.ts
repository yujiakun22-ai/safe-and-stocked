import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../audio/sfx';
import type { WeatherVisualMode } from '../data/disasters';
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
import { gameEvents } from '../events/gameEvents';
import { gameStore } from '../state/gameStore';
import { createToyShoppingCart, createToySurvivor, createToyZombie } from './actors';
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
  type: 'aisle' | 'home_gate' | 'shop_door' | 'blueprint_crate';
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
  cutawayMats: CutawayMatEntry[];
  interiorLights: [THREE.PointLight, THREE.PointLight];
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
  home: THREE.Vector3;
  shopId: ShopId | null;
  axis: 'x' | 'z';
  range: number;
  dir: number;
  speed: number;
  stunTimer: number;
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

function mat(
  color: number,
  roughness = 0.52,
  metalness = 0.08,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

export class NeighborhoodDiorama {
  public readonly scene = new THREE.Scene();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, DistrictInteractiveTarget>();

  private playerGroup!: THREE.Group;
  private cartCtrl!: { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void };

  private shops: ShopRuntime3D[] = [];
  private shopMap = new Map<ShopId, ShopRuntime3D>();
  private aisles: Aisle3D[] = [];
  private blueprintCrates: BlueprintCrate3D[] = [];
  private zombies: PatrolZombie3D[] = [];
  private flyingItems: FlyingCartItem[] = [];
  private streetInteractiveMeshes: THREE.Object3D[] = [];
  private homeGateMeshes: THREE.Object3D[] = [];
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;
  private streetLights: THREE.PointLight[] = [];
  private streetBulbMats: THREE.MeshStandardMaterial[] = [];
  private puddleMeshes: THREE.Mesh[] = [];
  private weatherCtrl!: WeatherController;

  private activeShop: ShopId | null = null;
  private currentLocationId: DistrictLocationId = 'home_gate';

  private activeAlarm: {
    pos: THREE.Vector3;
    shopId: ShopId | null;
    timer: number;
    mesh: THREE.Group;
    ring: THREE.Mesh;
  } | null = null;
  private batCooldown = 0;
  private playerInvuln = 0;
  private walkClock = 0;
  private popStep = 0;
  private isApoc = false;

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.rebuild();
  }

  public rebuild(): void {
    this.scene.clear();
    this.interactiveMeshes.length = 0;
    this.targetMap.clear();
    this.shops = [];
    this.shopMap.clear();
    this.aisles = [];
    this.blueprintCrates = [];
    this.zombies = [];
    this.flyingItems = [];
    this.streetInteractiveMeshes = [];
    this.homeGateMeshes = [];
    this.streetLights = [];
    this.streetBulbMats = [];
    this.puddleMeshes = [];
    this.activeAlarm = null;
    this.batCooldown = 0;
    this.playerInvuln = 0;
    this.activeShop = null;
    this.currentLocationId = 'home_gate';

    this.isApoc = gameStore.getState().phase === 'apocalypse';
    this.scene.background = new THREE.Color(this.isApoc ? 0x0d1622 : 0x1a2538);
    this.scene.fog = new THREE.FogExp2(this.isApoc ? 0x0d1622 : 0x1a2538, 0.0085);

    this.buildLighting();
    this.buildStreetPedestal();
    this.buildHomeGateFacade();
    this.buildStreetLampsAndProps();
    this.buildAllShops();
    if (this.isApoc) {
      this.buildZombies();
    }
    this.buildPlayer();

    this.weatherCtrl = new WeatherController({
      scene: this.scene,
      parent: this.scene,
      minX: -13.8,
      maxX: 13.8,
      minZ: -6.2,
      maxZ: 6.2,
      maxY: 6.2,
      particleCount: 120,
      ambientHemi: this.ambientHemi,
      sunDir: this.sunDir,
      streetLights: this.streetLights,
      puddleMeshes: this.puddleMeshes,
      isOccluded: (x: number, z: number) => {
        const s = this.getActiveShopDef();
        return s
          ? x > s.centerX - s.width / 2 &&
              x < s.centerX + s.width / 2 &&
              z > s.centerZ - s.depth / 2 &&
              z < s.centerZ + s.depth / 2
          : false;
      },
      onLightningFlash: () => sfx.playThunder(),
    });
    this.weatherCtrl.setMode(gameStore.getWeatherVisualMode());
    this.syncStreetLampBulbs(0);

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
      return this.streetInteractiveMeshes;
    }
    const result: THREE.Object3D[] = [...this.homeGateMeshes];
    for (const shop of this.shops) {
      if (shop.def.id === this.activeShop) {
        result.push(...shop.interiorInteractiveMeshes);
      } else {
        result.push(...shop.doorInteractiveMeshes);
      }
    }
    return result;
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
    this.sunDir.shadow.mapSize.set(2048, 2048);
    this.sunDir.shadow.camera.left = -18;
    this.sunDir.shadow.camera.right = 18;
    this.sunDir.shadow.camera.top = 12;
    this.sunDir.shadow.camera.bottom = -12;
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 52;
    this.sunDir.shadow.bias = -0.0007;
    this.scene.add(this.sunDir);
  }

  private buildStreetPedestal(): void {
    // 1. Thick dark architectural diorama base slab (x ∈ [-14.0, +14.0], z ∈ [-6.6, +6.4])
    const baseSlab = new THREE.Mesh(
      new RoundedBoxGeometry(28.4, 0.72, 13.4, 3, 0.09),
      mat(0x1b232e, 0.86, 0.1)
    );
    baseSlab.position.set(0, -0.38, -0.1);
    baseSlab.receiveShadow = true;
    this.scene.add(baseSlab);

    // Subtle warm/cool architectural trim lip around pedestal base
    const trimLip = new THREE.Mesh(
      new RoundedBoxGeometry(28.56, 0.1, 13.56, 2, 0.03),
      mat(this.isApoc ? 0x263b52 : 0x3a4659, 0.55, 0.35)
    );
    trimLip.position.set(0, -0.07, -0.1);
    this.scene.add(trimLip);

    // 2. North Commercial Lot Concrete Apron (under buildings & alleys: z ∈ [-6.4, +1.4])
    const northLot = new THREE.Mesh(
      new RoundedBoxGeometry(28.0, 0.12, 7.8, 2, 0.02),
      new THREE.MeshStandardMaterial({
        map: getCobbleStreetTexture(),
        color: this.isApoc ? 0x6f87a3 : 0xa5a098,
        roughness: this.isApoc ? 0.34 : 0.72,
      })
    );
    northLot.position.set(0, -0.04, -2.5);
    northLot.receiveShadow = true;
    this.scene.add(northLot);

    // 3. Elevated Cobblestone Sidewalk (z ∈ [+1.4, +3.4])
    const sidewalk = new THREE.Mesh(
      new RoundedBoxGeometry(28.0, 0.12, 2.04, 2, 0.025),
      new THREE.MeshStandardMaterial({
        map: getSidewalkTexture(this.isApoc),
        roughness: this.isApoc ? 0.32 : 0.62,
        metalness: this.isApoc ? 0.12 : 0.02,
      })
    );
    sidewalk.position.set(0, 0.0, 2.42);
    sidewalk.receiveShadow = true;
    this.scene.add(sidewalk);

    // Light concrete curb along z = +3.42
    const curb = new THREE.Mesh(
      new RoundedBoxGeometry(28.0, 0.11, 0.14, 2, 0.02),
      mat(this.isApoc ? 0x516275 : 0x9fa6b0, 0.68, 0.08)
    );
    curb.position.set(0, 0.015, 3.42);
    curb.receiveShadow = true;
    this.scene.add(curb);

    // 4. Dark Asphalt Boulevard (z ∈ [+3.4, +6.2])
    const road = new THREE.Mesh(
      new RoundedBoxGeometry(28.0, 0.08, 2.86, 2, 0.02),
      new THREE.MeshStandardMaterial({
        map: getAsphaltRoadTexture(this.isApoc),
        roughness: this.isApoc ? 0.28 : 0.72,
        metalness: this.isApoc ? 0.16 : 0.04,
      })
    );
    road.position.set(0, -0.02, 4.82);
    road.receiveShadow = true;
    this.scene.add(road);

    // Crosswalk zebra stripes near Safe House entrance (x = -11.0)
    const stripeMat = mat(this.isApoc ? 0x8ea1b5 : 0xe8e4d8, 0.65);
    for (let i = 0; i < 4; i++) {
      const z = 3.85 + i * 0.62;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.012, 0.28), stripeMat);
      stripe.position.set(-10.9, 0.026, z);
      stripe.receiveShadow = true;
      this.scene.add(stripe);
    }

    // Subtle alley glowing ground lanterns & low curbs between buildings (x = -1.5 and x = +5.9)
    for (const alleyX of [-1.5, 5.9]) {
      const alleyCurb = new THREE.Mesh(
        new RoundedBoxGeometry(0.96, 0.24, 0.16, 2, 0.03),
        mat(0x3a4656, 0.65, 0.2)
      );
      alleyCurb.position.set(alleyX, 0.14, 1.38);
      alleyCurb.castShadow = true;
      alleyCurb.receiveShadow = true;
      this.scene.add(alleyCurb);

      // Trash bin / recycling drum inside alley for rich miniature depth
      const bin = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.68, 0.54, 3, 0.05), mat(0x35594b, 0.52, 0.18));
      bin.position.set(alleyX, 0.36, -0.25);
      bin.castShadow = true;
      bin.receiveShadow = true;
      const lid = new THREE.Mesh(new RoundedBoxGeometry(0.58, 0.08, 0.58, 2, 0.02), mat(0x273e36, 0.45, 0.25));
      lid.position.set(alleyX, 0.72, -0.25);
      this.scene.add(bin, lid);

      // Overhead alley wall lamp glowing warmly/coolly
      const alleyBulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 10),
        new THREE.MeshStandardMaterial({
          color: this.isApoc ? 0xc2f0ff : 0xfff0cc,
          emissive: this.isApoc ? 0x4bc3ff : 0xffb84d,
          emissiveIntensity: 2.5,
        })
      );
      alleyBulb.position.set(alleyX, 2.55, 0.85);
      this.scene.add(alleyBulb);
    }

    // North-west utility courtyard fence separating Safe House bunker alley from sidewalk (x ∈ [-13.2, -9.65])
    const fenceMat = mat(0x384554, 0.46, 0.55);
    const fenceRailTop = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.06, 0.06), fenceMat);
    fenceRailTop.position.set(-11.45, 1.15, 1.38);
    const fenceRailBot = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.06, 0.06), fenceMat);
    fenceRailBot.position.set(-11.45, 0.32, 1.38);
    this.scene.add(fenceRailTop, fenceRailBot);
    for (let px = -13.0; px <= -9.85; px += 0.45) {
      const picket = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.24, 8), fenceMat);
      picket.position.set(px, 0.64, 1.38);
      picket.castShadow = true;
      this.scene.add(picket);
    }
    // Cozy rooftop-matched rainwater barrels & backup outdoor AC unit in the Safe House courtyard
    const barrelMat = mat(0x2e648a, 0.42, 0.22);
    for (const [bx, bz] of [
      [-12.2, -0.4],
      [-11.35, -0.55],
    ]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.86, 14), barrelMat);
      barrel.position.set(bx, 0.44, bz);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      this.scene.add(barrel);
    }
    const acUnit = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.76, 0.56, 3, 0.04), mat(0xd3dce3, 0.48, 0.32));
    acUnit.position.set(-10.55, 0.4, -2.2);
    acUnit.castShadow = true;
    const acFan = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16), mat(0x28323d, 0.4, 0.6));
    acFan.rotation.x = Math.PI / 2;
    acFan.position.set(-10.68, 0.42, -1.9);
    this.scene.add(acUnit, acFan);
  }

  /**
   * West End (x = -13.6, z = 2.9) — Safe House Armored Door Exterior Facade & Return Pad!
   */
  private buildHomeGateFacade(): void {
    const facadeGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      color: 0xbac4cf,
      roughness: 0.78,
    });
    const steelDark = mat(0x2a333f, 0.42, 0.72);
    const steelVault = mat(0x435163, 0.34, 0.78);
    const brassMat = mat(0xe0aa3e, 0.28, 0.76);

    // Fortified concrete bunker facade wall facing +X along west end
    const wall = new THREE.Mesh(new RoundedBoxGeometry(0.75, 3.65, 5.2, 3, 0.06), concreteMat);
    wall.position.set(-13.62, 1.82, 2.35);
    wall.castShadow = true;
    wall.receiveShadow = true;
    facadeGroup.add(wall);

    // Heavy armored overhang concrete canopy above the vault door
    const canopy = new THREE.Mesh(new RoundedBoxGeometry(1.35, 0.28, 2.8, 3, 0.05), steelDark);
    canopy.position.set(-13.12, 3.18, HOME_GATE_POS.z);
    canopy.castShadow = true;
    facadeGroup.add(canopy);

    // Steel reinforced doorframe
    const frame = new THREE.Mesh(new RoundedBoxGeometry(0.28, 2.38, 1.82, 3, 0.04), steelDark);
    frame.position.set(-13.24, 1.22, HOME_GATE_POS.z);
    frame.castShadow = true;
    facadeGroup.add(frame);

    // Riveted heavy steel vault door slab
    const doorSlab = new THREE.Mesh(new RoundedBoxGeometry(0.18, 2.16, 1.5, 3, 0.04), steelVault);
    doorSlab.position.set(-13.15, 1.16, HOME_GATE_POS.z);
    doorSlab.castShadow = true;
    facadeGroup.add(doorSlab);

    // Corner metallic bolts/rivets on the vault door
    const rivetGeo = new THREE.SphereGeometry(0.036, 8, 8);
    for (const ry of [0.35, 0.9, 1.45, 1.98]) {
      for (const rz of [-0.62, 0.62]) {
        const rivet = new THREE.Mesh(rivetGeo, brassMat);
        rivet.position.set(-13.04, ry, HOME_GATE_POS.z + rz);
        facadeGroup.add(rivet);
      }
    }

    // Circular vault locking wheel + glowing peephole lens!
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 18), brassMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(-13.02, 1.15, HOME_GATE_POS.z + 0.16);
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.045), brassMat);
    spoke1.position.copy(wheel.position);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.44), brassMat);
    spoke2.position.copy(wheel.position);
    const peephole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.08, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffefc2,
        emissive: 0xffba42,
        emissiveIntensity: 2.2,
      })
    );
    peephole.rotation.z = Math.PI / 2;
    peephole.position.set(-13.05, 1.66, HOME_GATE_POS.z);
    facadeGroup.add(wheel, spoke1, spoke2, peephole);

    // Glowing amber bulkhead cage lamp above the armored door (warm beacon home!)
    const cageBase = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 0.46, 2, 0.04), steelDark);
    cageBase.position.set(-13.18, 2.72, HOME_GATE_POS.z);
    const bulkheadGlobe = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 14, 12),
      new THREE.MeshStandardMaterial({
        color: 0xfff5d4,
        emissive: 0xffb338,
        emissiveIntensity: 3.1,
        roughness: 0.15,
      })
    );
    bulkheadGlobe.scale.set(0.85, 0.9, 1.4);
    bulkheadGlobe.position.set(-13.08, 2.72, HOME_GATE_POS.z);
    const gateLight = new THREE.PointLight(0xffbe55, 2.4, 7.2, 1.45);
    gateLight.position.set(-12.5, 2.55, HOME_GATE_POS.z);
    facadeGroup.add(cageBase, bulkheadGlobe, gateLight);

    // Yellow-black hazard threshold step
    const hazardStep = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, 0.12, 1.88, 2, 0.025),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.5 })
    );
    hazardStep.position.set(-12.95, 0.08, HOME_GATE_POS.z);
    hazardStep.receiveShadow = true;
    facadeGroup.add(hazardStep);

    // Glowing green/amber return doormat pad centered at HOME_GATE_POS (-12.2, 0, 2.9)
    const padBase = new THREE.Mesh(
      new RoundedBoxGeometry(1.18, 0.08, 1.72, 3, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0x2da662,
        emissive: 0x35e07d,
        emissiveIntensity: 0.72,
        roughness: 0.34,
      })
    );
    padBase.position.set(HOME_GATE_POS.x, 0.075, HOME_GATE_POS.z);
    padBase.receiveShadow = true;

    const padTrim = new THREE.Mesh(
      new RoundedBoxGeometry(1.24, 0.04, 1.78, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xffd275,
        emissive: 0xffae33,
        emissiveIntensity: 1.25,
        roughness: 0.25,
      })
    );
    padTrim.position.set(HOME_GATE_POS.x, 0.055, HOME_GATE_POS.z);
    facadeGroup.add(padBase, padTrim);

    this.scene.add(facadeGroup);
    const target: DistrictInteractiveTarget = { type: 'home_gate', id: 'home_gate' };
    this.registerInteractive(facadeGroup, target, this.homeGateMeshes);
    this.streetInteractiveMeshes.push(...this.homeGateMeshes);
  }

  private buildStreetLampsAndProps(): void {
    // 4 Glowing Retro Streetlamps along the sidewalk curb (z = 3.28)
    const lampXs = [-10.2, -1.5, 5.9, 13.35];
    const poleMat = mat(0x28323e, 0.42, 0.68);
    const lampHex = this.isApoc ? 0x62d0ff : 0xffca75;
    const globeColor = this.isApoc ? 0xd9f6ff : 0xfff5db;

    lampXs.forEach((lx) => {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0.05, 3.28);

      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.38, 10), poleMat);
      pedestal.position.y = 0.19;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 3.15, 10), poleMat);
      post.position.y = 1.85;
      const arm = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.1, 0.62, 2, 0.02), poleMat);
      arm.position.set(0, 3.4, 0.24);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 12), poleMat);
      hood.position.set(0, 3.36, 0.46);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: globeColor,
        emissive: lampHex,
        emissiveIntensity: this.isApoc ? 2.5 : 2.9,
        roughness: 0.14,
      });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), bulbMat);
      globe.position.set(0, 3.22, 0.46);

      const pt = new THREE.PointLight(lampHex, this.isApoc ? 1.85 : 2.35, 9.8, 1.5);
      pt.position.set(0, 3.05, 0.52);

      this.streetLights.push(pt);
      this.streetBulbMats.push(bulbMat);

      lamp.add(pedestal, post, arm, hood, globe, pt);
      lamp.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(lamp);
    });

    // Cozy Street Props tucked neatly against storefront edges (zero doorway blockage!)
    // 1. Curb planters with rounded stylized bushes
    const planterMat = mat(0x7c5439, 0.72);
    const bushMat = mat(this.isApoc ? 0x2d694c : 0x45a856, 0.62);
    const flowerMat = mat(0xffc94d, 0.4);
    for (const [px, pz] of [
      [-9.35, 1.66],
      [-2.32, 1.66],
      [-0.65, 1.66],
      [5.05, 1.66],
    ]) {
      const p = new THREE.Group();
      p.position.set(px, 0.06, pz);
      const box = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.34, 0.42, 3, 0.04), planterMat);
      box.position.y = 0.17;
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), bushMat);
      bush.scale.set(1.15, 0.9, 0.95);
      bush.position.y = 0.42;
      p.add(box, bush);
      if (!this.isApoc) {
        const fl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), flowerMat);
        fl.position.set(0.08, 0.56, 0.12);
        p.add(fl);
      }
      p.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.scene.add(p);
    }

    // 2. Retro Glowing Drink Vending Machine outside Supermarket west storefront (x = -8.35, z = 1.68)
    const vend = new THREE.Group();
    vend.position.set(-8.35, 0.06, 1.68);
    const vendBody = new THREE.Mesh(new RoundedBoxGeometry(0.84, 1.48, 0.52, 3, 0.05), mat(0xd43838, 0.34, 0.24));
    vendBody.position.y = 0.74;
    const vendGlass = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, 0.78, 0.06, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xe6f8ff,
        emissive: this.isApoc ? 0x52c8ff : 0xffdf99,
        emissiveIntensity: this.isApoc ? 1.5 : 1.9,
        roughness: 0.16,
      })
    );
    vendGlass.position.set(0, 0.95, 0.25);
    const vendSlot = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.22, 0.06, 2, 0.02), mat(0x222933, 0.4, 0.5));
    vendSlot.position.set(0, 0.28, 0.25);
    vend.add(vendBody, vendGlass, vendSlot);
    vend.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(vend);

    // 3. Cozy Street Bench outside Pharmacy east wall (x = 4.18, z = 1.72)
    const bench = new THREE.Group();
    bench.position.set(4.18, 0.06, 1.72);
    const wood = mat(0x9b6b42, 0.58);
    const iron = mat(0x2d3640, 0.45, 0.65);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.09, 0.38, 2, 0.02), wood);
    seat.position.y = 0.34;
    const back = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.34, 0.07, 2, 0.02), wood);
    back.position.set(0, 0.56, -0.16);
    for (const bx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.34, 0.34, 2, 0.02), iron);
      leg.position.set(bx, 0.17, 0);
      bench.add(leg);
    }
    bench.add(seat, back);
    bench.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(bench);

    // 4. Stacked Paint Drums & Timber Pallet outside Hardware Store (x = 12.6, z = 1.74)
    const drumGroup = new THREE.Group();
    drumGroup.position.set(12.6, 0.06, 1.74);
    const drum1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 14), mat(0xe87b2c, 0.36, 0.32));
    drum1.position.set(-0.22, 0.26, 0);
    const drum2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 14), mat(0x3a7bc8, 0.36, 0.32));
    drum2.position.set(0.22, 0.26, 0.06);
    const drumTop = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 14), mat(0xf2c23a, 0.34, 0.28));
    drumTop.position.set(0, 0.68, 0.02);
    drumGroup.add(drum1, drum2, drumTop);
    drumGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(drumGroup);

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
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 20), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.scale.set(rx, rz, 1);
      puddle.position.set(px, 0.028, pz);
      puddle.visible = this.isApoc;
      this.scene.add(puddle);
      this.puddleMeshes.push(puddle);
    }

    // 6. Apocalypse Street Storytelling: overturned cart & glowing hazard cones
    if (this.isApoc) {
      // Overturned miniature shopping cart on the boulevard
      const { group: overturnedCart } = createToyShoppingCart();
      overturnedCart.position.set(-0.85, 0.24, 5.35);
      overturnedCart.rotation.set(0.25, 0.8, 1.45);
      this.scene.add(overturnedCart);

      // Orange traffic cones along far boulevard curb
      const coneMat = mat(0xff6b26, 0.42);
      const bandMat = mat(0xfff6e0, 0.3, 0, { emissive: 0xffd27d, emissiveIntensity: 0.6 });
      for (const [cx, cz] of [
        [-12.2, 5.7],
        [2.6, 5.8],
        [12.8, 5.6],
      ]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.44, 10), coneMat);
        cone.position.set(cx, 0.24, cz);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.1, 10), bandMat);
        band.position.set(cx, 0.26, cz);
        cone.castShadow = true;
        this.scene.add(cone, band);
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
    root.position.set(def.centerX, 0, def.centerZ);
    this.scene.add(root);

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
      new RoundedBoxGeometry(def.width - 0.1, 0.1, def.depth - 0.1, 2, 0.02),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: this.isApoc ? 0.35 : 0.45,
      })
    );
    floorMesh.position.y = 0.0;
    floorMesh.receiveShadow = true;
    root.add(floorMesh);

    // Glowing threshold welcome strip at the open front doorway (stays visible even when roof lifts!)
    const doorStep = new THREE.Mesh(
      new RoundedBoxGeometry(def.doorWidth - 0.08, 0.04, 0.44, 2, 0.015),
      new THREE.MeshStandardMaterial({
        color: def.accentColor,
        emissive: def.accentColor,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      })
    );
    doorStep.position.set(def.doorLocalX, 0.055, halfD - 0.05);
    root.add(doorStep);

    // 2. Permanent Back Wall (North) + Side Walls (West & East)
    const backWall = new THREE.Mesh(new RoundedBoxGeometry(def.width, wallH, 0.24, 2, 0.03), wallMat);
    backWall.position.set(0, wallH / 2, -halfD + 0.12);
    backWall.castShadow = true;
    backWall.receiveShadow = true;

    const leftWall = new THREE.Mesh(new RoundedBoxGeometry(0.22, wallH, def.depth, 2, 0.03), wallMat);
    leftWall.position.set(-halfW + 0.11, wallH / 2, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;

    const rightWall = new THREE.Mesh(new RoundedBoxGeometry(0.22, wallH, def.depth, 2, 0.03), wallMat);
    rightWall.position.set(halfW - 0.11, wallH / 2, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;

    // Interior wall accent stripe near top of back wall
    const accentBand = new THREE.Mesh(new THREE.BoxGeometry(def.width - 0.48, 0.14, 0.05), innerTrimMat);
    accentBand.position.set(0, 2.75, -halfD + 0.26);

    root.add(backWall, leftWall, rightWall, accentBand);

    // 3. Internal Backroom Partition (at localZ = def.backroomZ - def.centerZ = -0.5)
    const partLocalZ = def.backroomZ - def.centerZ;
    const backDoorW = 1.8;
    const partSegW = (def.width - 0.44 - backDoorW) / 2;
    const partMat = mat(def.wallColor, 0.68, 0.08);

    const partLeft = new THREE.Mesh(new RoundedBoxGeometry(partSegW, 2.68, 0.18, 2, 0.02), partMat);
    partLeft.position.set(-backDoorW / 2 - partSegW / 2, 1.34, partLocalZ);
    partLeft.castShadow = true;
    partLeft.receiveShadow = true;

    const partRight = new THREE.Mesh(new RoundedBoxGeometry(partSegW, 2.68, 0.18, 2, 0.02), partMat);
    partRight.position.set(backDoorW / 2 + partSegW / 2, 1.34, partLocalZ);
    partRight.castShadow = true;
    partRight.receiveShadow = true;

    const partHeader = new THREE.Mesh(new RoundedBoxGeometry(backDoorW + 0.16, 0.56, 0.2, 2, 0.02), partMat);
    partHeader.position.set(0, 2.4, partLocalZ);
    partHeader.castShadow = true;

    // Glowing backroom neon header tube
    const backNeonColor =
      def.id === 'supermarket' ? 0x52ccff : def.id === 'pharmacy' ? 0x4df0a0 : 0xff9442;
    const backNeon = new THREE.Mesh(
      new RoundedBoxGeometry(backDoorW - 0.16, 0.075, 0.09, 2, 0.015),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: backNeonColor,
        emissiveIntensity: this.isApoc ? 2.6 : 0.9,
      })
    );
    backNeon.position.set(0, 2.18, partLocalZ + 0.12);
    root.add(partLeft, partRight, partHeader, backNeon);

    // Backroom Security Gate / Shutter (closed pre-apoc, swung open into backroom in apoc!)
    const gatePivot = new THREE.Group();
    gatePivot.position.set(-backDoorW / 2 + 0.05, 0.05, partLocalZ);
    const gateFrameMat = mat(0x3a4654, 0.4, 0.68);
    const gateBar = new THREE.Mesh(new RoundedBoxGeometry(backDoorW - 0.1, 2.02, 0.07, 2, 0.015), gateFrameMat);
    gateBar.position.set((backDoorW - 0.1) / 2, 1.01, 0);

    const gateGlass = new THREE.Mesh(
      new RoundedBoxGeometry(backDoorW - 0.24, 1.82, 0.085, 2, 0.01),
      new THREE.MeshPhysicalMaterial({
        color: this.isApoc ? 0x7effbf : 0xffb36b,
        transparent: true,
        opacity: this.isApoc ? 0.26 : 0.48,
        roughness: 0.2,
      })
    );
    gateGlass.position.set((backDoorW - 0.1) / 2, 1.01, 0);

    const gateHazard = new THREE.Mesh(
      new THREE.BoxGeometry(backDoorW - 0.2, 0.16, 0.095),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.45 })
    );
    gateHazard.position.set((backDoorW - 0.1) / 2, 1.02, 0);

    gatePivot.add(gateBar, gateGlass, gateHazard);
    if (this.isApoc) {
      // Swung wide open cleanly inside the backroom!
      gatePivot.rotation.y = Math.PI * 0.62;
    }
    root.add(gatePivot);

    // Backroom Floor Accent Glow Plate
    const backroomZone = new THREE.Mesh(
      new RoundedBoxGeometry(def.width - 0.68, 0.03, def.depth / 2 - 0.72, 2, 0.015),
      new THREE.MeshStandardMaterial({
        color: this.isApoc ? backNeonColor : 0x3b424d,
        emissive: this.isApoc ? backNeonColor : 0x000000,
        emissiveIntensity: this.isApoc ? 0.24 : 0,
        roughness: 0.42,
      })
    );
    backroomZone.position.set(0, 0.052, (partLocalZ - halfD) / 2);
    root.add(backroomZone);

    // 4. Themed Interior Centerpiece Props per Shop
    this.buildShopInteriorCenterpiece(def, root);

    // 5. Two Interior PointLights (front hall + backroom), dynamically enabled ONLY when shop opens!
    const frontLightHex =
      def.id === 'pharmacy'
        ? 0xd6fff0
        : def.id === 'hardware'
          ? 0xffe0ad
          : this.isApoc
            ? 0x8ad4ff
            : 0xffefc9;
    const backLightHex = backNeonColor;

    const frontLight = new THREE.PointLight(frontLightHex, 0, 8.2, 1.45);
    frontLight.position.set(0, 2.75, 1.35);
    frontLight.visible = false;

    const backLight = new THREE.PointLight(backLightHex, 0, 7.2, 1.5);
    backLight.position.set(0, 2.65, -2.15);
    backLight.visible = false;
    root.add(frontLight, backLight);

    // 6. Signature Cutaway Roof + Front Facade Group (lifts + fades out when player walks inside!)
    const cutawayRoofGroup = new THREE.Group();
    const hvacFans: THREE.Object3D[] = [];
    let neonCross: THREE.Group | undefined;

    this.buildShopCutawayFacadeAndRoof(def, cutawayRoofGroup, hvacFans, (cross) => {
      neonCross = cross;
    });
    root.add(cutawayRoofGroup);

    // Collect every material inside cutawayRoofGroup so reveal animation smoothly fades all parts!
    const seenMats = new Set<THREE.Material>();
    const cutawayMats: CutawayMatEntry[] = [];
    cutawayRoofGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!seenMats.has(m)) {
            seenMats.add(m);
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

    const doorInteractiveMeshes: THREE.Object3D[] = [];
    const interiorInteractiveMeshes: THREE.Object3D[] = [];

    // Register clickable shop_door on the cutaway facade & signboard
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
      cutawayMats,
      interiorLights: [frontLight, backLight],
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

  private buildShopInteriorCenterpiece(def: ShopBuildingDef, root: THREE.Group): void {
    if (def.id === 'supermarket') {
      // Compact Supermarket Checkout Counter tucked against east front wall (localX = +3.1, localZ = +2.85)
      const g = new THREE.Group();
      g.position.set(3.05, 0.05, 2.9);

      const counter = new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.84, 1.18, 3, 0.04), mat(0x3a4a5e, 0.45, 0.25));
      counter.position.y = 0.42;
      const belt = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.05, 0.94, 2, 0.015), mat(0x20262e, 0.65));
      belt.position.set(-0.08, 0.86, 0);
      const register = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.28, 0.34, 2, 0.03), mat(0xdde6ee, 0.3, 0.4));
      register.position.set(0.14, 0.98, 0.26);
      const screen = new THREE.Mesh(
        new RoundedBoxGeometry(0.04, 0.16, 0.24, 2, 0.01),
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
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      root.add(g);
    } else if (def.id === 'pharmacy') {
      // Glass Rx Pharmacist Counter with Glowing Desk Lamp at Front Hall North-Right (localX = +1.65, localZ = +0.45)
      const g = new THREE.Group();
      g.position.set(1.65, 0.05, 0.45);

      const base = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.94, 0.78, 3, 0.05), mat(0xf0faf6, 0.35, 0.08));
      base.position.y = 0.47;
      const mintTrim = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.16, 0.82, 2, 0.02), mat(0x34c78a, 0.32));
      mintTrim.position.y = 0.96;
      const glassShield = new THREE.Mesh(
        new RoundedBoxGeometry(1.62, 0.56, 0.06, 2, 0.015),
        new THREE.MeshPhysicalMaterial({
          color: 0xd9fff0,
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
        })
      );
      glassShield.position.set(0, 1.32, 0.32);

      // Glowing emerald Rx backlit badge on front of counter
      const rxBadge = new THREE.Mesh(
        new RoundedBoxGeometry(0.68, 0.34, 0.05, 2, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0xe6fff5,
          emissive: 0x4df0a0,
          emissiveIntensity: 2.2,
        })
      );
      rxBadge.position.set(0, 0.52, 0.4);

      // Warm glowing banker's pharmacy desk lamp on top of counter
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 12), mat(0xd4a442, 0.3, 0.75));
      lampBase.position.set(0.52, 1.07, -0.08);
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), mat(0xd4a442, 0.3, 0.75));
      lampStem.position.set(0.52, 1.24, -0.08);
      const lampShade = new THREE.Mesh(
        new RoundedBoxGeometry(0.28, 0.14, 0.18, 2, 0.04),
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
          new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10),
          mat(i === 1 ? 0xff9442 : 0xffffff, 0.25)
        );
        bottle.position.set(-0.55 + i * 0.18, 1.13, -0.05);
        g.add(bottle);
      }

      g.add(base, mintTrim, glassShield, rxBadge, lampBase, lampStem, lampShade);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      root.add(g);
    } else {
      // Hardware Store Wall Tool Pegboard & Heavy Workbench Counter at Front Hall North-Right (localX = +1.8, localZ = +0.45)
      const g = new THREE.Group();
      g.position.set(1.8, 0.05, 0.45);

      const steel = mat(0x323b46, 0.46, 0.65);
      const oak = mat(0x9a693d, 0.46, 0.06);
      const chrome = mat(0xdce6f0, 0.2, 0.86);

      const benchBody = new THREE.Mesh(new RoundedBoxGeometry(1.76, 0.84, 0.78, 3, 0.04), steel);
      benchBody.position.y = 0.42;
      const top = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.12, 0.84, 3, 0.03), oak);
      top.position.y = 0.88;

      // Industrial perforated tool pegboard standing at rear of bench
      const pegboard = new THREE.Mesh(new RoundedBoxGeometry(1.72, 0.92, 0.07, 2, 0.02), mat(0x4a5562, 0.55, 0.45));
      pegboard.position.set(0, 1.38, -0.34);

      // Hanging wrench, saw & hammer silhouettes
      const wrench = new THREE.Mesh(new RoundedBoxGeometry(0.09, 0.42, 0.03, 2, 0.01), chrome);
      wrench.position.set(-0.48, 1.4, -0.28);
      wrench.rotation.z = 0.15;
      const hammerHead = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.09, 0.06, 2, 0.02), steel);
      hammerHead.position.set(0.02, 1.56, -0.28);
      const hammerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.38, 8), mat(0xe87b2c, 0.45));
      hammerHandle.position.set(0.02, 1.36, -0.28);
      const sawBlade = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.14, 0.02, 2, 0.01), chrome);
      sawBlade.position.set(0.46, 1.42, -0.28);
      sawBlade.rotation.z = -0.1;

      // Tabletop glowing amber industrial cage lamp + red toolbox
      const tb = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.24, 0.28, 3, 0.03), mat(0xd1382d, 0.34, 0.28));
      tb.position.set(-0.35, 1.06, 0.06);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0xfff2cc,
          emissive: 0xff9b38,
          emissiveIntensity: 2.8,
        })
      );
      lamp.position.set(0.58, 1.06, 0.04);

      g.add(benchBody, top, pegboard, wrench, hammerHead, hammerHandle, sawBlade, tb, lamp);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      root.add(g);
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

    const facadeMat = mat(def.wallColor, 0.68, 0.06);
    const roofMat = mat(def.roofColor, 0.62, 0.18);
    const trimMat = mat(def.accentColor, 0.36, 0.25);

    // 1. Front Facade Flanking Walls + Translucent Glowing Display Windows
    const doorLeftEdge = def.doorLocalX - def.doorWidth / 2;
    const doorRightEdge = def.doorLocalX + def.doorWidth / 2;
    const leftSpan = doorLeftEdge - -halfW;
    const rightSpan = halfW - doorRightEdge;

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: def.id === 'pharmacy' ? 0xb5ffde : def.id === 'hardware' ? 0xffd7a8 : 0xffe9b5,
      emissive: def.id === 'pharmacy' ? 0x26b874 : def.id === 'hardware' ? 0xd97a28 : 0xe8a43c,
      emissiveIntensity: this.isApoc ? 0.35 : 0.62,
      transparent: true,
      opacity: 0.56,
      roughness: 0.12,
    });
    const frameMat = mat(0x2b3440, 0.42, 0.55);

    const buildWindowBay = (centerX: number, spanW: number) => {
      if (spanW < 0.4) return;
      // Lower wainscot wall below window
      const lower = new THREE.Mesh(new RoundedBoxGeometry(spanW, 0.84, 0.22, 2, 0.025), facadeMat);
      lower.position.set(centerX, 0.42, facadeZ);
      lower.castShadow = true;
      lower.receiveShadow = true;

      // Upper header above window
      const upper = new THREE.Mesh(new RoundedBoxGeometry(spanW, wallH - doorH, 0.22, 2, 0.025), facadeMat);
      upper.position.set(centerX, doorH + (wallH - doorH) / 2, facadeZ);
      upper.castShadow = true;

      // Side pilasters framing the storefront glass
      const pillarW = 0.24;
      const pilLeft = new THREE.Mesh(new RoundedBoxGeometry(pillarW, doorH - 0.84, 0.22, 2, 0.02), facadeMat);
      pilLeft.position.set(centerX - spanW / 2 + pillarW / 2, 0.84 + (doorH - 0.84) / 2, facadeZ);
      const pilRight = new THREE.Mesh(new RoundedBoxGeometry(pillarW, doorH - 0.84, 0.22, 2, 0.02), facadeMat);
      pilRight.position.set(centerX + spanW / 2 - pillarW / 2, 0.84 + (doorH - 0.84) / 2, facadeZ);

      // Glowing storefront glass pane + windowsill
      const winW = Math.max(0.4, spanW - pillarW * 2 - 0.04);
      const glass = new THREE.Mesh(new RoundedBoxGeometry(winW, doorH - 0.92, 0.06, 2, 0.01), glassMat.clone());
      glass.position.set(centerX, 0.86 + (doorH - 0.92) / 2, facadeZ);
      const sill = new THREE.Mesh(new RoundedBoxGeometry(winW + 0.16, 0.09, 0.3, 2, 0.02), frameMat);
      sill.position.set(centerX, 0.84, facadeZ + 0.04);

      cutawayGroup.add(lower, upper, pilLeft, pilRight, glass, sill);
    };

    buildWindowBay(-halfW + leftSpan / 2, leftSpan);
    buildWindowBay(doorRightEdge + rightSpan / 2, rightSpan);

    // Transom wall above open front doorway + crisp doorframe trim
    const transom = new THREE.Mesh(
      new RoundedBoxGeometry(def.doorWidth + 0.08, wallH - doorH, 0.22, 2, 0.02),
      facadeMat
    );
    transom.position.set(def.doorLocalX, doorH + (wallH - doorH) / 2, facadeZ);
    transom.castShadow = true;

    const doorHeaderTrim = new THREE.Mesh(new RoundedBoxGeometry(def.doorWidth + 0.22, 0.12, 0.28, 2, 0.02), frameMat);
    doorHeaderTrim.position.set(def.doorLocalX, doorH, facadeZ + 0.02);
    cutawayGroup.add(transom, doorHeaderTrim);

    // 2. Storefront Marquee Signboard (Crisp High-Res CanvasTexture!)
    const signW = def.width - 1.05;
    const signTex = getSignboardTexture(def, this.isApoc);
    const signBack = new THREE.Mesh(new RoundedBoxGeometry(signW + 0.16, 0.96, 0.22, 3, 0.04), mat(0x1f2733, 0.45, 0.4));
    signBack.position.set(0, wallH + 0.36, halfD + 0.06);
    signBack.castShadow = true;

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
        new RoundedBoxGeometry(def.width - 0.55, 0.12, 0.88, 3, 0.03),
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
        new RoundedBoxGeometry(def.width - 0.48, 0.14, 0.78, 3, 0.04),
        mat(0xf2fff9, 0.28, 0.2)
      );
      canopy.position.set(0, 2.38, halfD + 0.34);
      canopy.castShadow = true;
      const ledStrip = new THREE.Mesh(
        new RoundedBoxGeometry(def.width - 0.66, 0.055, 0.08, 2, 0.015),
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
        new RoundedBoxGeometry(def.doorWidth + 0.6, 0.46, 0.48, 3, 0.04),
        mat(0x3a434f, 0.45, 0.6)
      );
      rollerBox.position.set(0, 2.32, halfD + 0.18);
      rollerBox.castShadow = true;
      const hazardBand = new THREE.Mesh(
        new THREE.BoxGeometry(def.doorWidth + 0.54, 0.14, 0.04),
        new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.45 })
      );
      hazardBand.position.set(0, 2.18, halfD + 0.43);

      for (const sx of [-def.doorWidth / 2 - 0.42, def.doorWidth / 2 + 0.42]) {
        const sconce = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 10, 8),
          new THREE.MeshStandardMaterial({
            color: 0xfff0cc,
            emissive: 0xff8a3d,
            emissiveIntensity: 2.8,
          })
        );
        sconce.position.set(sx, 2.1, halfD + 0.12);
        cutawayGroup.add(sconce);
      }
      cutawayGroup.add(rollerBox, hazardBand);
    }

    // 4. Physical Roof Deck + Parapet Walls
    const roofDeck = new THREE.Mesh(
      new RoundedBoxGeometry(def.width + 0.16, 0.24, def.depth + 0.16, 3, 0.04),
      roofMat
    );
    roofDeck.position.set(0, wallH + 0.04, 0);
    roofDeck.castShadow = true;
    roofDeck.receiveShadow = true;
    cutawayGroup.add(roofDeck);

    // Raised parapet walls along west, east, north, and accent cap trim
    const parH = 0.34;
    const parBack = new THREE.Mesh(new RoundedBoxGeometry(def.width + 0.16, parH, 0.22, 2, 0.03), roofMat);
    parBack.position.set(0, wallH + 0.24, -halfD);
    const parLeft = new THREE.Mesh(new RoundedBoxGeometry(0.22, parH, def.depth + 0.16, 2, 0.03), roofMat);
    parLeft.position.set(-halfW, wallH + 0.24, 0);
    const parRight = new THREE.Mesh(new RoundedBoxGeometry(0.22, parH, def.depth + 0.16, 2, 0.03), roofMat);
    parRight.position.set(halfW, wallH + 0.24, 0);
    const parAccent = new THREE.Mesh(new RoundedBoxGeometry(def.width + 0.22, 0.09, 0.24, 2, 0.02), trimMat);
    parAccent.position.set(0, wallH + 0.18, halfD + 0.04);
    cutawayGroup.add(parBack, parLeft, parRight, parAccent);

    // 5. Iconic Shop-Specific Rooftop Architectural Details
    if (def.id === 'supermarket') {
      // Twin industrial HVAC units with spinning fan rotors + rooftop ducting!
      const hvacMat = mat(0x95a4b5, 0.44, 0.48);
      const darkFanMat = mat(0x28323d, 0.38, 0.65);
      for (const [hx, hz] of [
        [-1.85, -1.35],
        [1.55, -1.65],
      ]) {
        const box = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.62, 1.15, 3, 0.05), hvacMat);
        box.position.set(hx, wallH + 0.45, hz);
        box.castShadow = true;
        const fanRing = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 14), darkFanMat);
        fanRing.position.set(hx, wallH + 0.78, hz);

        const rotor = new THREE.Group();
        rotor.position.set(hx, wallH + 0.84, hz);
        const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.03, 0.12), mat(0xdce6f0, 0.3, 0.7));
        const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.58), mat(0xdce6f0, 0.3, 0.7));
        rotor.add(blade1, blade2);
        hvacFans.push(rotor);

        cutawayGroup.add(box, fanRing, rotor);
      }

      // Metallic vent duct connecting the units
      const duct = new THREE.Mesh(new RoundedBoxGeometry(2.5, 0.26, 0.28, 2, 0.03), mat(0xb2c0cf, 0.34, 0.62));
      duct.position.set(-0.15, wallH + 0.34, -1.5);
      // Mini yellow rooftop water tower / signage block
      const roofCrate = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.44, 0.85, 2, 0.04), mat(0xd99b38, 0.46, 0.15));
      roofCrate.position.set(0.2, wallH + 0.36, 1.2);
      cutawayGroup.add(duct, roofCrate);
    } else if (def.id === 'pharmacy') {
      // Glowing Emerald Skylight + Iconic 3D Blooming Neon Green Cross `+`!
      const skylightFrame = new THREE.Mesh(
        new RoundedBoxGeometry(2.8, 0.28, 2.2, 3, 0.04),
        mat(0xdff5ec, 0.36, 0.25)
      );
      skylightFrame.position.set(0, wallH + 0.26, -0.75);
      const skylightGlass = new THREE.Mesh(
        new RoundedBoxGeometry(2.48, 0.18, 1.88, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xbaffde,
          emissive: 0x38e094,
          emissiveIntensity: 1.8,
          roughness: 0.14,
        })
      );
      skylightGlass.position.set(0, wallH + 0.38, -0.75);
      cutawayGroup.add(skylightFrame, skylightGlass);

      // Iconic 3D Blooming Neon Green Cross `+` standing proudly above the roof front!
      const crossGroup = new THREE.Group();
      crossGroup.position.set(0, wallH + 1.48, halfD - 0.65);

      const crossStand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.72, 10), mat(0x28473f, 0.4, 0.6));
      crossStand.position.y = -0.82;
      const neonCrossMat = new THREE.MeshStandardMaterial({
        color: 0xe6fff5,
        emissive: 0x4df0a0,
        emissiveIntensity: 3.2,
        roughness: 0.12,
      });
      const vBar = new THREE.Mesh(new RoundedBoxGeometry(0.36, 1.18, 0.24, 3, 0.05), neonCrossMat);
      const hBar = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.36, 0.24, 3, 0.05), neonCrossMat);
      const rimV = new THREE.Mesh(new RoundedBoxGeometry(0.44, 1.26, 0.16, 2, 0.04), mat(0x1b4d3f, 0.4, 0.3));
      const rimH = new THREE.Mesh(new RoundedBoxGeometry(1.26, 0.44, 0.16, 2, 0.04), mat(0x1b4d3f, 0.4, 0.3));
      crossGroup.add(crossStand, rimV, rimH, vBar, hBar);

      cutawayGroup.add(crossGroup);
      onNeonCross(crossGroup);
    } else {
      // Hardware & DIY Store: Corrugated Sloped Tin Roof + Galvanized Exhaust Turbine Vents!
      const tinMat = mat(0x6d584b, 0.46, 0.48);
      const ridgeMat = mat(0x8c705e, 0.4, 0.56);
      const slopedDeck = new THREE.Mesh(
        new RoundedBoxGeometry(def.width - 0.18, 0.16, def.depth - 0.4, 2, 0.03),
        tinMat
      );
      slopedDeck.position.set(0, wallH + 0.46, -0.1);
      slopedDeck.rotation.x = 0.075;
      slopedDeck.castShadow = true;
      cutawayGroup.add(slopedDeck);

      // Corrugated metal ribs running front-to-back along the sloped roof
      for (let rx = -def.width / 2 + 0.45; rx <= def.width / 2 - 0.45; rx += 0.52) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, def.depth - 0.52), ridgeMat);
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
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.42, 12), galvMat);
        base.position.set(vx, wallH + 0.72, vz);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), galvMat);
        cap.scale.set(1, 0.78, 1);
        cap.position.set(vx, wallH + 1.02, vz);
        hvacFans.push(cap);
        cutawayGroup.add(base, cap);
      }

      // Iconic glowing orange Hardware Rooftop Emblem Beam
      const emblemBar = new THREE.Mesh(
        new RoundedBoxGeometry(2.6, 0.14, 0.14, 2, 0.03),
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

    // Base shelf cabinet frame with distinct shop-tinted finish
    const frameColor = locked
      ? 0x39424d
      : shop.id === 'pharmacy'
        ? 0xe8f5f0
        : shop.id === 'hardware'
          ? 0x454c56
          : 0x5c6a7a;
    const frame = new THREE.Mesh(
      new RoundedBoxGeometry(shelfW, 1.38, shelfD, 3, 0.05),
      mat(frameColor, 0.42, shop.id === 'hardware' ? 0.48 : 0.25)
    );
    frame.position.y = 0.72;

    // Shelf divider ledge for crisp blind-box detail
    const midLedge = new THREE.Mesh(
      new RoundedBoxGeometry(shelfW + 0.04, 0.08, shelfD + 0.06, 2, 0.02),
      mat(locked ? 0x2c333d : 0x2e3744, 0.5, 0.4)
    );
    midLedge.position.y = 0.76;

    // Glowing colored category top banner
    const banner = new THREE.Mesh(
      new RoundedBoxGeometry(shelfW + 0.04, 0.18, shelfD + 0.04, 2, 0.03),
      new THREE.MeshStandardMaterial({
        color: locked ? 0x525b66 : headerColors[aDef.kind],
        emissive: locked ? 0x000000 : headerColors[aDef.kind],
        emissiveIntensity: locked ? 0 : 0.72,
        roughness: 0.28,
      })
    );
    banner.position.y = 1.44;

    const goodsGroup = new THREE.Group();
    group.add(frame, midLedge, banner, goodsGroup);

    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    const aisle: Aisle3D = {
      id: aDef.id,
      shopId: shop.id,
      label: aDef.label,
      kind: aDef.kind,
      pos: worldPos,
      halfW: shelfW * 0.42,
      halfD: shelfD * 0.36,
      items: aDef.items,
      stockLeft: locked ? 0 : aDef.maxStock,
      maxStock: aDef.maxStock,
      backroomOnly: aDef.backroomOnly,
      group,
      goodsGroup,
      bouncePhase: 0,
    };

    this.refreshAisle3DGoods(aisle);
    this.scene.add(group);
    this.registerInteractive(
      group,
      { type: 'aisle', id: aDef.id, shopId: shop.id },
      interiorBucket
    );
    return aisle;
  }

  private refreshAisle3DGoods(aisle: Aisle3D): void {
    aisle.goodsGroup.clear();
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

    const base = new THREE.Mesh(new RoundedBoxGeometry(0.96, 0.54, 0.72, 3, 0.05), oakMat);
    base.position.y = 0.29;
    const strap1 = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.58, 0.76, 2, 0.02), goldMat);
    strap1.position.set(-0.28, 0.29, 0);
    const strap2 = strap1.clone();
    strap2.position.x = 0.28;
    const clasp = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.16, 0.08, 2, 0.02), goldMat);
    clasp.position.set(0, 0.44, 0.37);

    const lid = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.14, 0.76, 3, 0.04), oakMat);
    lid.position.set(0, 0.6, 0);
    if (claimed) {
      lid.position.set(0, 0.74, -0.24);
      lid.rotation.x = -0.82;
    }

    // Floating glowing blueprint scroll + golden diamond beacon when ready to claim!
    const beacon = new THREE.Group();
    beacon.position.set(0, 1.15, 0);
    const scroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.54, 14),
      new THREE.MeshStandardMaterial({
        color: 0xb5f3ff,
        emissive: 0x3ec8ff,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    );
    scroll.rotation.z = Math.PI / 2;
    const ribbon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.08, 14),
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
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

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

      // Fair, crystal-clear translucent crimson 3D floor vision cone!
      const coneGeo = new THREE.CircleGeometry(2.15, 20, -0.45, 0.9);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xff4c4c,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.rotation.x = -Math.PI / 2;
      cone.rotation.z = -Math.PI / 2;
      cone.position.y = 0.08;
      group.add(cone);

      // Hide interior zombies while their shop roof is closed so cones never poke through closed roofs
      if (s.shopId !== null) {
        group.visible = false;
      }

      this.scene.add(group);
      this.zombies.push({
        group,
        cone,
        home: new THREE.Vector3(s.x, 0.04, s.z),
        shopId: s.shopId,
        axis: s.axis,
        range: s.range,
        dir: 1,
        speed: s.speed,
        stunTimer: 0,
      });
    }
  }

  private buildPlayer(): void {
    this.playerGroup = createToySurvivor();
    this.playerGroup.position.set(-11.4, 0.04, HOME_GATE_POS.z);
    this.playerGroup.rotation.y = Math.PI / 2; // Facing east down the glowing commercial street!
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-12.2, 0.04, HOME_GATE_POS.z);
    this.cartCtrl.group.rotation.y = 0;
    this.scene.add(this.cartCtrl.group);
    this.syncCartVisual();
  }

  public syncCartVisual(): void {
    const count = gameStore.getCartCount();
    this.cartCtrl.setFillTier(count === 0 ? 0 : count < 10 ? 1 : 2);
  }

  public handleObjectClick(target: DistrictInteractiveTarget): void {
    if (target.type === 'home_gate') {
      sfx.playOpenFridge();
      gameEvents.emit('travel-scene', 'SafeHouseScene');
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

  public throwAlarmDecoy(): void {
    if (!this.isApoc) {
      gameStore.notifyToast('灾前和平期无需引怪，发条闹钟留着末日零元购时引开丧尸！');
      return;
    }

    const used = gameStore.consumeAlarmClock();
    const forward = new THREE.Vector3(Math.sin(this.playerGroup.rotation.y), 0, Math.cos(this.playerGroup.rotation.y));
    const target = this.playerGroup.position.clone().add(forward.multiplyScalar(2.6));

    const currentShop = this.activeShop;
    if (currentShop) {
      const s = SHOP_MAP[currentShop];
      target.x = THREE.MathUtils.clamp(target.x, s.centerX - s.width / 2 + 0.55, s.centerX + s.width / 2 - 0.55);
      target.z = THREE.MathUtils.clamp(target.z, s.centerZ - s.depth / 2 + 0.55, s.centerZ + s.depth / 2 - 0.45);
    } else {
      target.x = THREE.MathUtils.clamp(target.x, -12.4, 13.0);
      target.z = THREE.MathUtils.clamp(target.z, 1.8, 5.7);
    }
    target.y = 0.08;

    if (this.activeAlarm) {
      this.scene.remove(this.activeAlarm.mesh, this.activeAlarm.ring);
    }

    sfx.playAlarm();
    const mesh = createItemModel('alarm_clock');
    mesh.position.copy(target);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(target.x, 0.12, target.z);
    this.scene.add(mesh, ring);

    this.activeAlarm = { pos: target, shopId: currentShop, timer: 5.5, mesh, ring };
    this.onFloatMsg(target.clone().add(new THREE.Vector3(0, 1.2, 0)), '⏰ 叮铃铃！引开丧尸', '#ffe878');
    gameStore.notifyToast(
      used
        ? '⏰ 丢出发条闹钟！附近丧尸已被声音吸引过去，快趁机搬空后仓！'
        : '⏰ 丢出应急小石子制造声响引开丧尸！'
    );
  }

  public swingBat(): void {
    if (this.batCooldown > 0) return;
    this.batCooldown = 0.45;
    sfx.playBonk();

    const slash = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.48, 22),
      new THREE.MeshBasicMaterial({ color: 0xfff0b5, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    slash.rotation.x = -Math.PI / 2;
    slash.position.set(this.playerGroup.position.x, 0.55, this.playerGroup.position.z);
    this.scene.add(slash);
    window.setTimeout(() => this.scene.remove(slash), 160);

    for (const z of this.zombies) {
      if (!z.group.visible) continue;
      if (z.shopId !== this.activeShop) continue;
      const dist = z.group.position.distanceTo(this.playerGroup.position);
      if (dist < 2.3) {
        const push = z.group.position.clone().sub(this.playerGroup.position).setY(0);
        if (push.lengthSq() < 0.001) push.set(1, 0, 0);
        push.normalize();
        const pushed = z.group.position.clone().add(push.multiplyScalar(1.55));
        this.clampZombiePos(z, pushed);
        z.group.position.x = pushed.x;
        z.group.position.z = pushed.z;
        z.stunTimer = 3.2;
        this.onFloatMsg(z.group.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 'BONK! 敲晕 3 秒', '#ffe278');
      }
    }
  }

  private clampZombiePos(z: PatrolZombie3D, pos: THREE.Vector3): void {
    if (z.shopId === null) {
      pos.x = THREE.MathUtils.clamp(pos.x, -9.6, 13.0);
      pos.z = THREE.MathUtils.clamp(pos.z, 1.9, 5.7);
    } else {
      const s = SHOP_MAP[z.shopId];
      pos.x = THREE.MathUtils.clamp(pos.x, s.centerX - s.width / 2 + 0.55, s.centerX + s.width / 2 - 0.55);
      pos.z = THREE.MathUtils.clamp(pos.z, s.centerZ - s.depth / 2 + 0.6, s.centerZ + s.depth / 2 - 0.65);

      // Keep interior zombies from clipping through solid backroom partition wall sections
      const curZ = z.group.position.z;
      const crossingPartition =
        (curZ <= s.backroomZ - 0.2 && pos.z > s.backroomZ - 0.35) ||
        (curZ >= s.backroomZ + 0.2 && pos.z < s.backroomZ + 0.35);
      if (crossingPartition && Math.abs(pos.x - s.centerX) > 0.72) {
        pos.z = curZ <= s.backroomZ ? s.backroomZ - 0.38 : s.backroomZ + 0.38;
      }
    }
  }

  public getWorldLabels(): WorldLabelDef[] {
    // 1. Outside on the Commercial Street: crisp clutter-free storefront headers + Home Gate ONLY!
    if (this.activeShop === null) {
      const labels: WorldLabelDef[] = [
        {
          id: 'lbl_home_gate',
          position: new THREE.Vector3(HOME_GATE_POS.x, 2.55, HOME_GATE_POS.z),
          text: '🏠 返回安全屋 [E]',
          className: 'chip-full',
        },
      ];

      for (const shop of SHOP_BUILDINGS) {
        labels.push({
          id: `lbl_shop_${shop.id}`,
          position: new THREE.Vector3(shop.centerX, 4.35, shop.centerZ + 1.95),
          text: `${shop.icon} ${shop.name}`,
          className:
            shop.id === 'pharmacy' ? 'chip-full' : shop.id === 'hardware' ? 'chip-door' : undefined,
        });
      }
      return labels;
    }

    // 2. Inside an active physical shop: ONLY that shop's aisles + blueprint crate + exit hint!
    const shop = SHOP_MAP[this.activeShop];
    const labels: WorldLabelDef[] = [
      {
        id: 'lbl_shop_exit',
        position: new THREE.Vector3(shop.centerX + shop.doorLocalX, 1.25, shop.centerZ + shop.depth / 2 + 0.15),
        text: '🚪 走出门店回到商业街',
        className: 'chip-full',
      },
    ];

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
    if (this.activeShop !== null) return 5.1;
    if (weatherMode === 'acid_rain') {
      return gameStore.getTotalItemCount('n95_mask') > 0 ? 5.1 : 4.35;
    }
    if (weatherMode === 'blizzard') {
      return 4.55;
    }
    return 5.1;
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

        for (const entry of shop.cutawayMats) {
          const alpha = entry.baseOpacity * (1 - ease);
          entry.mat.opacity = alpha;
          entry.mat.transparent = entry.baseTransparent || ease > 0.01;
          entry.mat.depthWrite = !entry.baseTransparent && ease < 0.08;
        }

        // Turn ON active shop's 2 interior PointLights, OFF the other 2 shops for blazing 60fps!
        const lightsOn = r > 0.02;
        shop.interiorLights[0].visible = lightsOn;
        shop.interiorLights[1].visible = lightsOn;
        shop.interiorLights[0].intensity = shop.interiorBaseIntensities[0] * ease;
        shop.interiorLights[1].intensity = shop.interiorBaseIntensities[1] * ease;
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

    // Gentle hover animation on unclaimed blueprint beacons
    for (const c of this.blueprintCrates) {
      if (c.beacon.visible) {
        c.beacon.position.y = 1.15 + Math.sin(nowSec * 3.1) * 0.1;
        c.beacon.rotation.y += dt * 1.8;
      }
    }

    // Keep boulevard streetlamp globes visually in sync with WeatherController (e.g. Blackout!)
    this.syncStreetLampBulbs(nowSec);
  }

  public update(
    dt: number,
    input: { moveX: number; moveZ: number; interactPressed: boolean; alarmPressed: boolean; batPressed: boolean }
  ): void {
    const safeDt = Math.min(dt, 0.08);
    const nowSec = performance.now() * 0.001;

    if (this.batCooldown > 0) this.batCooldown = Math.max(0, this.batCooldown - safeDt);
    if (this.playerInvuln > 0) this.playerInvuln = Math.max(0, this.playerInvuln - safeDt);

    // 0. Live weather mode sync (transforms 3D street weather immediately on day advance!)
    const weatherMode = gameStore.getWeatherVisualMode();
    if (this.weatherCtrl.getMode() !== weatherMode) {
      this.weatherCtrl.setMode(weatherMode);
    }

    // 1. Move survivor cleanly across the commercial street & through physical shop doorways
    if (input.moveX !== 0 || input.moveZ !== 0) {
      this.movePlayerSmoothly(input.moveX, input.moveZ, safeDt, weatherMode);
    } else {
      this.playerGroup.position.y = THREE.MathUtils.lerp(this.playerGroup.position.y, 0.04, Math.min(1, safeDt * 10));
    }

    // 2. Live location tracking, 3D weather simulation & roof-cutaway reveals
    this.syncPlayerLocation();
    this.weatherCtrl.update(safeDt, true);
    this.updateShopCutawaysAndAmbient(safeDt, nowSec);

    // 3. Flying items into shopping cart + aisle squash-bounce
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
        this.flyingItems.splice(i, 1);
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

    // 4. Active alarm decoy pulse
    if (this.activeAlarm) {
      this.activeAlarm.timer -= safeDt;
      const pulse = 1 + ((nowSec * 4) % 1) * 2.4;
      this.activeAlarm.ring.scale.setScalar(pulse);
      (this.activeAlarm.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - (pulse - 1) * 0.32);
      if (this.activeAlarm.timer <= 0) {
        this.scene.remove(this.activeAlarm.mesh, this.activeAlarm.ring);
        this.activeAlarm = null;
      }
    }

    // 5. Slow patrolling 3D toy zombies (2 street + 3 shop backroom/mid)
    for (const z of this.zombies) {
      if (z.shopId !== null) {
        const shopRt = this.shopMap.get(z.shopId);
        z.group.visible = Boolean(shopRt && shopRt.revealProgress > 0.18);
      }

      if (z.stunTimer > 0) {
        z.stunTimer -= safeDt;
        z.cone.visible = false;
        z.group.rotation.y += safeDt * 5;
        continue;
      }
      z.cone.visible = z.group.visible;

      const target = z.home.clone();
      const bloodMoonMult = weatherMode === 'blood_moon' && z.shopId === null ? 1.18 : 1.0;
      let speed = z.speed * bloodMoonMult;

      const alarmMatchesZone = this.activeAlarm && this.activeAlarm.shopId === z.shopId;
      const playerInSameZone = this.activeShop === z.shopId;
      const playerSafeAtHomeGate =
        z.shopId === null && this.playerGroup.position.x < -10.1;

      if (alarmMatchesZone && this.activeAlarm) {
        target.copy(this.activeAlarm.pos);
        speed = 1.55 * bloodMoonMult;
      } else if (
        playerInSameZone &&
        !playerSafeAtHomeGate &&
        z.group.position.distanceTo(this.playerGroup.position) < 2.85
      ) {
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

      if (
        z.group.visible &&
        this.playerInvuln <= 0 &&
        playerInSameZone &&
        !playerSafeAtHomeGate &&
        z.group.position.distanceTo(this.playerGroup.position) < 0.82
      ) {
        this.playerInvuln = 1.6;
        sfx.playBonk();
        const escapeDir = this.playerGroup.position.clone().sub(z.group.position).setY(0);
        if (escapeDir.lengthSq() < 0.001) escapeDir.set(-1, 0, 0);
        escapeDir.normalize();
        const knockX = this.playerGroup.position.x + escapeDir.x * 1.1;
        const knockZ = this.playerGroup.position.z + escapeDir.z * 1.1;
        if (this.isWalkable(knockX, knockZ)) {
          this.playerGroup.position.x = knockX;
          this.playerGroup.position.z = knockZ;
        }
        this.onFloatMsg(
          this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
          '险些被抓！按 [F] 球棒敲晕',
          '#ff9b8e'
        );
      }
    }

    // 6. Contextual interaction & shortcuts
    const nearest = this.findNearestAction(weatherMode);
    gameEvents.emit('context-hint', nearest.hint);

    if (input.interactPressed) nearest.action?.();
    if (input.alarmPressed) this.throwAlarmDecoy();
    if (input.batPressed) this.swingBat();
  }

  private findNearestAction(weatherMode: WeatherVisualMode): { hint: string; action?: () => void } {
    const p = this.playerGroup.position;
    const hasN95Mask = gameStore.getTotalItemCount('n95_mask') > 0;
    const outdoorMaskPrefix =
      this.activeShop === null && weatherMode === 'acid_rain' && hasN95Mask
        ? '😷 防毒口罩生效中（免疫酸雨毒雾）· '
        : '';

    // 1. Safe House Armored Return Gate
    const distHome = Math.hypot(p.x - HOME_GATE_POS.x, p.z - HOME_GATE_POS.z);
    if (distHome < 1.85) {
      return {
        hint: `${outdoorMaskPrefix}[E / 点击装甲门] 推着满车物资返回暖光安全屋（当前推车 ${gameStore.getCartCount()} / ${gameStore.getState().cartCapacity} 件）`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SafeHouseScene');
        },
      };
    }

    // 2. Inside an active shop: check blueprint crate, aisles, and closed backroom gate
    if (this.activeShop !== null) {
      const shop = SHOP_MAP[this.activeShop];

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
}
