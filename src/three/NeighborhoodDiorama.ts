import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import type { WeatherVisualMode } from '../data/disasters';
import { ARMOR_MAP, WEAPON_MAP } from '../data/gear';
import { ITEM_MAP, type ContainerKind, type ItemId } from '../data/items';
import {
  CABLEWAY_DISTRICT_POS,
  CLUE_STASH_POOL,
  DISTRICT_ROADS,
  HOME_GATE_POS,
  PLAZA_STALLS,
  SHOP_BUILDINGS,
  SHOP_MAP,
  STREET_STASHES,
  getShopAtPosition,
  getShopZoneAtPosition,
  type ClueStashDef,
  type DistrictLocationId,
  type PlazaStallDef,
  type ShopBuildingDef,
  type ShopId,
  type ShopInternalWallDef,
  type ShopSideDoorDef,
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
import { buildShopCenterpieceDecor, buildShopCutawayFacadeAndRoof, type ShopPropBox } from './districtShopDecor';
import {
  getArchwaySignTexture,
  getAsphaltPlainTexture,
  getAsphaltRoadTexture,
  getAwningStripeTexture,
  getCheckpointSignTexture,
  getCrossStreetCobbleTexture,
  getPlazaTileTexture,
  getShopFloorTexture,
  getSidewalkTexture,
} from './districtTextures';
import { buildWestCliffAndHilltopVista } from './districtVista';
import { disposeObject3D, disposeSceneChildren } from './dispose';
import { createItemModel } from './itemModels';
import { getCobbleStreetTexture, getConcreteWallTexture, getHazardStripeTexture } from './materials';
import type { WorldLabelDef } from './SafeHouseDiorama';
import { WeatherController } from './WeatherController';

export interface DistrictInteractiveTarget {
  type:
    | 'aisle'
    | 'home_gate'
    | 'shop_door'
    | 'blueprint_crate'
    | 'gear_counter'
    | 'clinic_bed'
    | 'breaker_switch'
    | 'side_door'
    | 'secret_stash'
    | 'dropped_pack'
    | 'cableway_dispatch'
    | 'clue_stash';
  id: string;
  shopId?: ShopId;
}

interface Aisle3D {
  id: string;
  shopId: ShopId | null; // null => open-air SE Night-Market Plaza stall (always visible!)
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

interface SecretStash3D {
  id: string;
  shopId: ShopId | null; // null => STREET_STASHES (always visible!)
  label: string;
  pos: THREE.Vector3;
  rewardItems: ItemId[];
  rewardCash: number;
  apocOnly: boolean;
  group: THREE.Group;
  lid: THREE.Mesh;
  beacon: THREE.Mesh;
}

interface ClueStash3D {
  def: ClueStashDef;
  pos: THREE.Vector3;
  group: THREE.Group;
  beaconCone: THREE.Mesh;
  gem: THREE.Mesh;
  haloRing: THREE.Mesh;
  hitBox: THREE.Mesh;
  roofMarker: THREE.Group | null;
  roofCone: THREE.Mesh | null;
  roofRing: THREE.Mesh | null;
  roofSparkle: THREE.Group | null;
  phase: number;
}

interface SideDoor3D {
  def: ShopSideDoorDef;
  shopId: ShopId;
  pos: THREE.Vector3;
  doorPivot: THREE.Group;
  latchMat: THREE.MeshStandardMaterial;
  insideRing: THREE.Mesh;
  openProgress: number;
}

interface ShutterRuntime3D {
  wallDef: ShopInternalWallDef;
  gatePivot: THREE.Group;
  neonMat: THREE.MeshStandardMaterial;
  openProgress: number;
  closedAngle: number;
  openAngle: number;
}

interface BreakerRuntime3D {
  shopId: ShopId;
  id: string;
  label: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  leverPivot: THREE.Group;
  bulbMat: THREE.MeshStandardMaterial;
  ring: THREE.Mesh;
}

interface ClinicRuntime3D {
  shopId: ShopId;
  id: string;
  label: string;
  pos: THREE.Vector3;
  group: THREE.Group;
  ring: THREE.Mesh;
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
  propBoxes: ShopPropBox[];
  shutters: ShutterRuntime3D[];
  revealProgress: number;
  proximityFade: number;
  lastAppliedReveal: number;
  lastAppliedProximity: number;
  hvacFans: THREE.Object3D[];
  neonLandmark?: THREE.Group;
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

interface StreetBulbEntry {
  mat: THREE.MeshStandardMaterial;
  lightIdx: number;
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
  private secretStashes: SecretStash3D[] = [];
  private clueStashes: ClueStash3D[] = [];
  private readonly activeClueIdSet = new Set<string>();
  private sideDoors: SideDoor3D[] = [];
  private breakerStation: BreakerRuntime3D | null = null;
  private clinicStation: ClinicRuntime3D | null = null;
  private zombies: PatrolZombie3D[] = [];
  private flyingItems: FlyingCartItem[] = [];
  private droppedPacks: DroppedPack3D[] = [];
  private combatVfx: CombatTempVfx[] = [];
  private droppedInteractiveMeshes: THREE.Object3D[] = [];
  private readonly interactiveQueryCache: THREE.Object3D[] = [];
  private readonly focusPosScratch = new THREE.Vector3();
  private readonly scratchVecA = new THREE.Vector3();
  private readonly scratchVecB = new THREE.Vector3();
  private gearCounterPos = new THREE.Vector3(SHOP_MAP.hardware.centerX + 2.0, 0, SHOP_MAP.hardware.centerZ + 0.65);
  private gearCounterRing: THREE.Mesh | null = null;
  private droppedPackCounter = 0;
  private streetInteractiveMeshes: THREE.Object3D[] = [];
  private homeGateMeshes: THREE.Object3D[] = [];
  private cablewayDispatchMeshes: THREE.Object3D[] = [];
  private cablewayBeaconMat: THREE.MeshStandardMaterial | null = null;
  private cablewayPadRing: THREE.Mesh | null = null;
  private cablewayPadRingMat: THREE.MeshBasicMaterial | null = null;
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;
  private shopFrontLight!: THREE.PointLight;
  private shopBackLight!: THREE.PointLight;
  private currentQuality: GraphicsQuality = 'balanced';
  private streetLights: THREE.PointLight[] = [];
  private streetBulbEntries: StreetBulbEntry[] = [];
  private puddleMeshes: THREE.Mesh[] = [];
  private cliffSnowGroup: THREE.Group | null = null;
  private hilltopWarmMats: THREE.MeshStandardMaterial[] = [];
  private hilltopFenceMats: THREE.MeshStandardMaterial[] = [];
  private hilltopSearchlightPivot: THREE.Group | null = null;
  private hilltopSearchlightConeMat: THREE.MeshBasicMaterial | null = null;
  private hilltopFencePulses: { mesh: THREE.Mesh; t: number }[] = [];
  private cableCarGroup: THREE.Group | null = null;
  private cableCarCargoMesh: THREE.Group | null = null;
  private cableCarCurve: THREE.CatmullRomCurve3 | null = null;
  private cableDispatchTimer = 0;
  private readonly cableDispatchDuration = 3.2;
  private cableAmbientPhaseOffset = 0;
  private ridgeMistMeshes: THREE.Mesh[] = [];
  private ridgeMistMats: THREE.MeshBasicMaterial[] = [];
  private hilltopFenceHalfX = 2.25;
  private hilltopFenceHalfZ = 2.08;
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
  private sweepCombo = 0;
  private sweepComboTimer = 0;
  private cartBounceTimer = 0;
  private emptyAisleFloatCooldown = 0;
  private isApoc = false;

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.rebuild();
  }

  public resetContextHint(): void {
    this.lastContextHint = '';
  }

  private resetSweepCombo(): void {
    const hadCombo = this.sweepCombo > 0 || this.sweepComboTimer > 0;
    this.sweepCombo = 0;
    this.sweepComboTimer = 0;
    if (hadCombo) {
      gameEvents.emit('sweep-combo', { count: 0, fever: false });
    }
  }

  private getComboWindowSec(): number {
    const buff = gameStore.getEstatePantryStatus().buff;
    return 3.4 + (buff?.active ? buff.comboWindowBonus : 0);
  }

  private spawnFlyingCartItem(itemId: ItemId, origin: THREE.Vector3): void {
    const fly = createItemModel(itemId);
    fly.scale.setScalar(0.62);
    const startPos = origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 1.5, 0));
    fly.position.copy(startPos);
    this.scene.add(fly);
    this.flyingItems.push({ mesh: fly, start: startPos, elapsed: 0, duration: 0.34 });
  }

  public applyQuality(quality: GraphicsQuality): void {
    this.currentQuality = quality;
    if (!this.sunDir) return;
    const sz = quality === 'low' ? 512 : quality === 'balanced' ? 1024 : 2048;
    if (this.sunDir.shadow.mapSize.x !== sz || this.sunDir.shadow.mapSize.y !== sz) {
      this.sunDir.shadow.mapSize.set(sz, sz);
      this.sunDir.shadow.map?.dispose();
      this.sunDir.shadow.map = null;
      this.sunDir.shadow.mapPass?.dispose();
      this.sunDir.shadow.mapPass = null;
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
    this.secretStashes = [];
    this.clueStashes = [];
    this.activeClueIdSet.clear();
    this.sideDoors = [];
    this.breakerStation = null;
    this.clinicStation = null;
    this.zombies = [];
    this.flyingItems = [];
    this.droppedPacks = [];
    this.combatVfx = [];
    this.droppedInteractiveMeshes = [];
    this.gearCounterRing = null;
    this.streetInteractiveMeshes = [];
    this.homeGateMeshes = [];
    this.cablewayDispatchMeshes = [];
    this.cablewayBeaconMat = null;
    this.cablewayPadRing = null;
    this.cablewayPadRingMat = null;
    this.streetLights = [];
    this.streetBulbEntries = [];
    this.puddleMeshes = [];
    this.cliffSnowGroup = null;
    this.hilltopWarmMats = [];
    this.hilltopFenceMats = [];
    this.hilltopSearchlightPivot = null;
    this.hilltopSearchlightConeMat = null;
    this.hilltopFencePulses = [];
    this.cableCarGroup = null;
    this.cableCarCargoMesh = null;
    this.cableCarCurve = null;
    this.cableDispatchTimer = 0;
    this.cableAmbientPhaseOffset = 0;
    this.ridgeMistMeshes = [];
    this.ridgeMistMats = [];
    this.hilltopFenceHalfX = 2.25;
    this.hilltopFenceHalfZ = 2.08;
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
    this.resetSweepCombo();
    this.cartBounceTimer = 0;
    this.emptyAisleFloatCooldown = 0;
    this.activeShop = null;
    this.currentLocationId = 'home_gate';
    this.lastContextHint = '';

    this.isApoc = gameStore.getState().phase === 'apocalypse';
    this.scene.background = new THREE.Color(this.isApoc ? 0x7e99b0 : 0xb7dff6);
    this.scene.fog = new THREE.FogExp2(this.isApoc ? 0x7e99b0 : 0xb7dff6, 0.0052);

    this.buildLighting();
    const staticStreetGroup = new THREE.Group();
    staticStreetGroup.name = 'district_static_street';
    this.scene.add(staticStreetGroup);

    this.buildStreetPedestalAndRoads(staticStreetGroup);
    this.buildHomeGateFacade();
    const vista = buildWestCliffAndHilltopVista(this.scene, this.isApoc);
    // Keep distant west cliff & hilltop vista props completely out of the shadow-caster pass
    const vistaGroup = this.scene.getObjectByName('district_west_cliff_vista');
    if (vistaGroup) {
      vistaGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
        }
      });
    }
    this.cliffSnowGroup = vista.cliffSnowGroup;
    this.hilltopWarmMats = vista.hilltopWarmMats;
    this.hilltopFenceMats = vista.hilltopFenceMats;
    this.hilltopSearchlightPivot = vista.hilltopSearchlightPivot;
    this.hilltopSearchlightConeMat = vista.hilltopSearchlightConeMat;
    this.hilltopFencePulses = vista.hilltopFencePulses;
    this.cableCarGroup = vista.cableCarGroup;
    this.cableCarCargoMesh = vista.cableCarCargoMesh;
    this.cableCarCurve = vista.cableCarCurve;
    this.ridgeMistMeshes = vista.ridgeMistMeshes;
    this.ridgeMistMats = vista.ridgeMistMats;
    this.hilltopFenceHalfX = vista.hilltopFenceHalfX;
    this.hilltopFenceHalfZ = vista.hilltopFenceHalfZ;

    this.buildCablewayDispatchStation(staticStreetGroup);
    this.buildStreetLampsArchwaysAndPlazaProps(staticStreetGroup);
    mergeStaticSubtree(staticStreetGroup, { convertToLambert: true });

    // Interactive Open-Air Night-Market Plaza Stalls & Street Stashes
    this.buildPlazaStallsAndStreetStashes();

    // All 7 Distinct Multi-Room Roof-Cutaway Shops
    this.buildAllShops();

    // Cross-Location Golden Holographic Treasure Clue Stashes (outdoor + indoor + rooftop beacons)
    this.buildClueStashes();
    this.syncActiveClueStashes(0, 0);

    if (this.isApoc) {
      this.buildZombies();
    }
    this.buildPlayer();

    this.weatherCtrl = new WeatherController({
      scene: this.scene,
      parent: this.scene,
      minX: -19.8,
      maxX: 25.4,
      minZ: -8.0,
      maxZ: 15.6,
      maxY: 8.2,
      particleCount: 160,
      ambientHemi: this.ambientHemi,
      sunDir: this.sunDir,
      streetLights: this.streetLights,
      puddleMeshes: this.puddleMeshes,
      isOccluded: (x: number, z: number) => {
        const s = this.getActiveShopDef();
        if (!s) return false;
        // Clip weather particles over BOTH North-Row & South-Row open shop interiors + camera foreground!
        return (
          x > s.centerX - s.width / 2 - 0.85 &&
          x < s.centerX + s.width / 2 + 3.4 &&
          z > s.centerZ - s.depth / 2 - 0.35 &&
          z < s.centerZ + s.depth / 2 + 4.8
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
    const result = this.interactiveQueryCache;
    result.length = 0;
    if (this.activeShop === null) {
      result.push(...this.streetInteractiveMeshes, ...this.droppedInteractiveMeshes);
      for (const cs of this.clueStashes) {
        if (cs.def.shopId === null && cs.group.visible) {
          result.push(cs.hitBox);
        }
      }
      return result;
    }
    result.push(...this.homeGateMeshes, ...this.droppedInteractiveMeshes);
    for (const shop of this.shops) {
      if (shop.def.id === this.activeShop) {
        result.push(...shop.interiorInteractiveMeshes);
      } else {
        result.push(...shop.doorInteractiveMeshes);
      }
    }
    for (const cs of this.clueStashes) {
      if (cs.def.shopId === this.activeShop && cs.group.visible) {
        result.push(cs.hitBox);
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
      position: this.focusPosScratch.copy(this.playerGroup.position),
      locationId: this.currentLocationId,
      activeShop: this.activeShop,
    };
  }

  /**
   * Lighting Budget:
   * - 1 HemisphereLight + 1 DirectionalLight
   * - HARD CAP <= 8 PointLights TOTAL:
   *   1 gateLight + 5 streetLights + 2 pooled interior lights (shopFrontLight, shopBackLight).
   */
  private buildLighting(): void {
    this.ambientHemi = new THREE.HemisphereLight(
      this.isApoc ? 0xcde2f2 : 0xf0f8ff,
      this.isApoc ? 0x647068 : 0x9c8b72,
      this.isApoc ? 0.94 : 1.12
    );
    this.scene.add(this.ambientHemi);

    this.sunDir = new THREE.DirectionalLight(this.isApoc ? 0xe8f0f8 : 0xfff6e6, this.isApoc ? 1.05 : 1.45);
    this.sunDir.position.set(14, 24, 18);
    this.sunDir.castShadow = true;
    const shadowSz = this.currentQuality === 'low' ? 512 : this.currentQuality === 'balanced' ? 1024 : 2048;
    this.sunDir.shadow.mapSize.set(shadowSz, shadowSz);
    this.sunDir.shadow.camera.left = -24;
    this.sunDir.shadow.camera.right = 28;
    this.sunDir.shadow.camera.top = 20;
    this.sunDir.shadow.camera.bottom = -16;
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 68;
    this.sunDir.shadow.bias = -0.0007;
    this.scene.add(this.sunDir);

    // Pooled 2 interior PointLights shared across whichever shop is currently open (visible always true => ZERO shader recompiles!)
    this.shopFrontLight = new THREE.PointLight(0xfff2dc, 0, 8.8, 1.4);
    this.shopBackLight = new THREE.PointLight(0xdff5ec, 0, 8.0, 1.45);
    this.scene.add(this.shopFrontLight, this.shopBackLight);
  }

  /**
   * Multi-Road Two-Sided Commercial Street + SE Night-Market Plaza
   * Pedestal slab: x ∈ [-13.6, +24.8] (w = 38.4, cx = 5.6), z ∈ [-8.2, +15.8] (d = 24.0, cz = 3.8).
   */
  private buildStreetPedestalAndRoads(staticStreetGroup: THREE.Group): void {
    const streetVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });

    // 1. Clean warm matte clay architectural diorama base slab
    const baseSlab = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(38.8, 0.72, 24.4, 1, 0.09), 0x697685),
      streetVCMatte
    );
    baseSlab.position.set(5.6, -0.38, 3.8);
    baseSlab.receiveShadow = true;
    staticStreetGroup.add(baseSlab);

    const trimLip = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(38.96, 0.1, 24.56), this.isApoc ? 0x7c8a98 : 0x8c98a6),
      streetVCMatte
    );
    trimLip.position.set(5.6, -0.07, 3.8);
    trimLip.receiveShadow = true;
    staticStreetGroup.add(trimLip);

    // 2. Full commercial lot warm matte sandstone apron beneath all building lots & alleys
    const lotApron = new THREE.Mesh(
      new THREE.BoxGeometry(38.4, 0.12, 24.0),
      new THREE.MeshStandardMaterial({
        map: getCobbleStreetTexture(),
        color: this.isApoc ? 0x9aa6b2 : 0xd6cfc2,
        roughness: this.isApoc ? 0.68 : 0.82,
      })
    );
    lotApron.position.set(5.6, -0.04, 3.8);
    lotApron.receiveShadow = true;
    staticStreetGroup.add(lotApron);

    // 3. Road 1: Main East-West Boulevard (z ∈ [+0.8, +7.0])
    // 3a. North Sidewalk (z ∈ [+0.8, +2.3], centerZ = 1.55) & South Sidewalk (z ∈ [+5.5, +7.0], centerZ = 6.25)
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: getSidewalkTexture(this.isApoc, 16, 1),
      roughness: this.isApoc ? 0.66 : 0.78,
      metalness: 0.02,
    });
    const northSidewalk = new THREE.Mesh(optimizeRoundedBox(38.2, 0.12, 1.54, 1, 0.02), sidewalkMat);
    northSidewalk.position.set(5.6, 0.0, 1.55);
    northSidewalk.receiveShadow = true;

    const southSidewalk = new THREE.Mesh(optimizeRoundedBox(38.2, 0.12, 1.54, 1, 0.02), sidewalkMat);
    southSidewalk.position.set(5.6, 0.0, 6.25);
    southSidewalk.receiveShadow = true;
    staticStreetGroup.add(northSidewalk, southSidewalk);

    // Concrete curbs flanking the 2-lane asphalt road (clean gaps at Central Cross-Street & East Side Road!)
    const curbHex = this.isApoc ? 0x8c98a6 : 0xcfc7ba;
    const curbSpans: [number, number][] = [
      [-13.5, 4.6],
      [8.0, 15.6],
      [18.2, 24.7],
    ];
    for (const [x1, x2] of curbSpans) {
      const w = x2 - x1;
      const cx = (x1 + x2) * 0.5;
      for (const cz of [DISTRICT_ROADS.roadMinZ, DISTRICT_ROADS.roadMaxZ]) {
        const curb = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(w, 0.11, 0.14), curbHex), streetVCMatte);
        curb.position.set(cx, 0.015, cz);
        curb.receiveShadow = true;
        staticStreetGroup.add(curb);
      }
    }

    // 3b. 2-Lane Asphalt Boulevard (z ∈ [+2.3, +5.5], centerZ = 3.9, depth = 3.2)
    // Split road segments around the two N-S intersections so yellow lane dashes don't cut through crosswalks!
    const roadMatLong = new THREE.MeshStandardMaterial({
      map: getAsphaltRoadTexture(this.isApoc, 3),
      roughness: this.isApoc ? 0.66 : 0.78,
      metalness: 0.03,
    });
    const roadMatShort = new THREE.MeshStandardMaterial({
      map: getAsphaltRoadTexture(this.isApoc, 1),
      roughness: this.isApoc ? 0.66 : 0.78,
      metalness: 0.03,
    });
    const roadPlainMat = new THREE.MeshStandardMaterial({
      map: getAsphaltPlainTexture(this.isApoc, 1, 1),
      roughness: this.isApoc ? 0.66 : 0.78,
      metalness: 0.03,
    });

    const roadSegs: [number, number, THREE.Material][] = [
      [-13.5, 4.6, roadMatLong],
      [4.6, 8.0, roadPlainMat],
      [8.0, 15.6, roadMatShort],
      [15.6, 18.2, roadPlainMat],
      [18.2, 24.7, roadMatShort],
    ];
    for (const [x1, x2, rMat] of roadSegs) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(x2 - x1 + 0.02, 0.08, 3.24), rMat);
      seg.position.set((x1 + x2) * 0.5, -0.02, 3.9);
      seg.receiveShadow = true;
      staticStreetGroup.add(seg);
    }

    // 4. Road 2: Central North-South Cross-Street (x ∈ [+4.6, +8.0], z ∈ [-7.6, +15.4])
    const crossCobbleMat = new THREE.MeshStandardMaterial({
      map: getCrossStreetCobbleTexture(this.isApoc, 2, 4),
      roughness: this.isApoc ? 0.68 : 0.78,
      metalness: 0.02,
    });
    // North pedestrian leg (z ∈ [-7.6, +2.3])
    const crossNorth = new THREE.Mesh(optimizeRoundedBox(3.4, 0.12, 9.9, 1, 0.02), crossCobbleMat);
    crossNorth.position.set(6.3, 0.004, -2.65);
    crossNorth.receiveShadow = true;
    // South pedestrian leg (z ∈ [+5.5, +15.5])
    const crossSouth = new THREE.Mesh(optimizeRoundedBox(3.4, 0.12, 10.0, 1, 0.02), crossCobbleMat);
    crossSouth.position.set(6.3, 0.004, 10.5);
    crossSouth.receiveShadow = true;
    staticStreetGroup.add(crossNorth, crossSouth);

    // 5. Road 3: East Side Road (x ∈ [+15.6, +18.2], z ∈ [-7.6, +15.4])
    const eastRoadMat = new THREE.MeshStandardMaterial({
      map: getAsphaltPlainTexture(this.isApoc, 1, 5),
      roughness: this.isApoc ? 0.66 : 0.78,
    });
    const eastNorth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 9.9), eastRoadMat);
    eastNorth.position.set(16.9, -0.005, -2.65);
    eastNorth.receiveShadow = true;
    const eastSouth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 10.0), eastRoadMat);
    eastSouth.position.set(16.9, -0.005, 10.5);
    eastSouth.receiveShadow = true;
    staticStreetGroup.add(eastNorth, eastSouth);

    // 6. West Shortcut Alley (x ∈ [-3.2, -2.0], z ∈ [-7.2, +14.6]) — clean walkable cobblestone lane!
    const alleyMat = new THREE.MeshStandardMaterial({
      map: getCrossStreetCobbleTexture(this.isApoc, 1, 5),
      roughness: this.isApoc ? 0.68 : 0.78,
    });
    const westAlleyNorth = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 8.2), alleyMat);
    westAlleyNorth.position.set(-2.6, -0.002, -3.2);
    westAlleyNorth.receiveShadow = true;
    const westAlleySouth = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 7.8), alleyMat);
    westAlleySouth.position.set(-2.6, -0.002, 10.8);
    westAlleySouth.receiveShadow = true;
    staticStreetGroup.add(westAlleyNorth, westAlleySouth);

    // 7. South Night-Market Promenade (x ∈ [+4.6, +24.6], z ∈ [+14.6, +15.6])
    const southProm = new THREE.Mesh(
      optimizeRoundedBox(20.1, 0.12, 1.06, 1, 0.02),
      new THREE.MeshStandardMaterial({
        map: getSidewalkTexture(this.isApoc, 9, 1),
        roughness: this.isApoc ? 0.66 : 0.78,
      })
    );
    southProm.position.set(14.65, 0.005, 15.1);
    southProm.receiveShadow = true;
    staticStreetGroup.add(southProm);

    // 8. SE Open-Air Night-Market Plaza (x ∈ [+18.2, +24.6], z ∈ [+7.0, +14.6])
    const plazaFloor = new THREE.Mesh(
      optimizeRoundedBox(6.46, 0.12, 7.66, 1, 0.025),
      new THREE.MeshStandardMaterial({
        map: getPlazaTileTexture(this.isApoc),
        roughness: this.isApoc ? 0.68 : 0.78,
        metalness: 0.02,
      })
    );
    plazaFloor.position.set(21.4, 0.006, 10.8);
    plazaFloor.receiveShadow = true;
    staticStreetGroup.add(plazaFloor);

    // 9. Zebra Crosswalks: Home Gate, 4-Way Central Crossroads & East Side Street!
    const stripeHex = this.isApoc ? 0xd2dbe3 : 0xf7f4ec;
    const addVerticalCrosswalk = (cx: number) => {
      for (let i = 0; i < 5; i++) {
        const z = 2.66 + i * 0.62;
        const stripe = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.02, 0.012, 0.28), stripeHex), streetVCMatte);
        stripe.position.set(cx, 0.026, z);
        stripe.receiveShadow = true;
        staticStreetGroup.add(stripe);
      }
    };
    const addHorizontalCrosswalk = (cx: number, cz: number, count: number) => {
      const startX = cx - ((count - 1) * 0.6) * 0.5;
      for (let i = 0; i < count; i++) {
        const x = startX + i * 0.6;
        const stripe = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.28, 0.012, 0.96), stripeHex), streetVCMatte);
        stripe.position.set(x, 0.068, cz);
        stripe.receiveShadow = true;
        staticStreetGroup.add(stripe);
      }
    };

    addVerticalCrosswalk(-10.85);
    // 4-way Central Cross-Street intersection
    addVerticalCrosswalk(4.02);
    addVerticalCrosswalk(8.58);
    addHorizontalCrosswalk(6.3, 1.72, 5);
    addHorizontalCrosswalk(6.3, 6.08, 5);
    // East Side Road intersection
    addVerticalCrosswalk(15.05);
    addVerticalCrosswalk(18.75);
    addHorizontalCrosswalk(16.9, 1.72, 4);
    addHorizontalCrosswalk(16.9, 6.08, 4);

    // High wall-mounted soft alley sconces along West Shortcut Alley (no floor obstruction!)
    const alleyBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff5de,
      emissive: this.isApoc ? 0xa3d4e8 : 0xf6c445,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    for (const az of [-5.2, -1.2, 8.6, 12.6]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), alleyBulbMat);
      bulb.position.set(-2.6, 2.45, az);
      staticStreetGroup.add(bulb);
    }
  }

  /**
   * West End (HOME_GATE_POS at x = -12.1, z = 3.9) — Mountain-Road Checkpoint Entrance & Return Pad!
   * Contains 1 of the 8 total PointLights (`gateLight`).
   */
  private buildHomeGateFacade(): void {
    const facadeGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      color: 0xe6dfd3,
      roughness: 0.78,
    });
    const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: 0xf6c445,
      emissiveIntensity: 0.55,
      roughness: 0.32,
    });

    const gateVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const postZList = [HOME_GATE_POS.z - 1.24, HOME_GATE_POS.z + 1.24];
    for (const pz of postZList) {
      const plinth = new THREE.Mesh(optimizeRoundedBox(0.62, 0.56, 0.62, 1, 0.04), hazardMat);
      plinth.position.set(-13.15, 0.3, pz);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const pillar = new THREE.Mesh(optimizeRoundedBox(0.48, 2.05, 0.48, 1, 0.04), concreteMat);
      pillar.position.set(-13.15, 1.56, pz);
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const cap = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.56, 0.14, 0.56, 1, 0.03), 0x6c7886), gateVCMatte);
      cap.position.set(-13.15, 2.62, pz);
      cap.receiveShadow = true;

      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), beaconMat);
      beacon.position.set(-13.15, 2.8, pz);
      facadeGroup.add(plinth, pillar, cap, beacon);
    }

    const gantry = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.36, 0.24, 3.08, 1, 0.03), 0x6c7886), gateVCMatte);
    gantry.position.set(-13.15, 2.48, HOME_GATE_POS.z);
    gantry.castShadow = true;
    gantry.receiveShadow = true;

    const signTex = getCheckpointSignTexture(this.isApoc);
    const signBack = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.14, 0.68, 2.48, 1, 0.03), 0xf4f0e8), gateVCMatte);
    signBack.position.set(-12.96, 2.52, HOME_GATE_POS.z);
    signBack.receiveShadow = true;
    const signFace = new THREE.Mesh(
      new THREE.PlaneGeometry(2.34, 0.56),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: 0xffffff,
        emissiveMap: signTex,
        emissiveIntensity: this.isApoc ? 0.36 : 0.22,
        roughness: 0.42,
      })
    );
    signFace.rotation.y = Math.PI / 2;
    signFace.position.set(-12.88, 2.52, HOME_GATE_POS.z);
    facadeGroup.add(gantry, signBack, signFace);

    const barrierHousing = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.34, 0.68, 0.3, 1, 0.03), 0xe6a13c), gateVCMatte);
    barrierHousing.position.set(-13.02, 0.64, HOME_GATE_POS.z - 0.94);
    barrierHousing.receiveShadow = true;
    const barrierPivot = new THREE.Group();
    barrierPivot.position.set(-12.98, 0.92, HOME_GATE_POS.z - 0.94);
    barrierPivot.rotation.x = -0.42;
    const barrierArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.2), hazardMat);
    barrierArm.position.set(0, 0, 1.05);
    const armTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), beaconMat);
    armTip.position.set(0, 0, 2.12);
    barrierPivot.add(barrierArm, armTip);
    facadeGroup.add(barrierHousing, barrierPivot);

    // PointLight #1 of 8: warm checkpoint gateLight
    const gateLight = new THREE.PointLight(0xffe4ad, 1.35, 7.6, 1.45);
    gateLight.position.set(-12.45, 2.35, HOME_GATE_POS.z);
    facadeGroup.add(gateLight);

    const hazardStep = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 2.2), hazardMat);
    hazardStep.position.set(-12.92, 0.065, HOME_GATE_POS.z);
    hazardStep.receiveShadow = true;
    facadeGroup.add(hazardStep);

    const padBase = new THREE.Mesh(
      optimizeRoundedBox(1.18, 0.08, 1.82, 1, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0x63cfa0,
        emissive: 0x63cfa0,
        emissiveIntensity: 0.32,
        roughness: 0.52,
      })
    );
    padBase.position.set(HOME_GATE_POS.x, 0.075, HOME_GATE_POS.z);
    padBase.receiveShadow = true;

    const padTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, 0.04, 1.9),
      new THREE.MeshStandardMaterial({
        color: 0xf6c445,
        emissive: 0xf6c445,
        emissiveIntensity: 0.42,
        roughness: 0.45,
      })
    );
    padTrim.position.set(HOME_GATE_POS.x, 0.055, HOME_GATE_POS.z);
    facadeGroup.add(padBase, padTrim);

    this.scene.add(facadeGroup);
    mergeStaticSubtree(facadeGroup, { convertToLambert: true });
    facadeGroup.userData.noMerge = true;
    const target: DistrictInteractiveTarget = { type: 'home_gate', id: 'home_gate' };
    this.registerInteractive(facadeGroup, target, this.homeGateMeshes);
    this.streetInteractiveMeshes.push(...this.homeGateMeshes);
  }

  /**
   * Lower Cableway Cargo Loading Dock on the NW sidewalk corner at CABLEWAY_DISTRICT_POS (-12.45, 0, 1.45).
   * Static architecture merges cleanly into staticStreetGroup (castShadow = false, 0 PointLights).
   * Animated pulsing mint/gold beacon, loading apron ring & generous click hitbox stay dynamic (userData.noMerge = true).
   */
  private buildCablewayDispatchStation(staticStreetGroup: THREE.Group): void {
    const dx = CABLEWAY_DISTRICT_POS.x;
    const dz = CABLEWAY_DISTRICT_POS.z;

    const dockStatic = new THREE.Group();
    dockStatic.name = 'district_cableway_dock_static';

    const dockVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const dockVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.28 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 });

    // 1. Matte warm concrete loading plinth tucked cleanly on NW sidewalk corner
    const plinthCx = dx - 0.12;
    const plinthCz = dz - 0.05;
    const plinth = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(1.36, 0.24, 0.94, 1, 0.04), 0xe6dfd3),
      dockVCMatte
    );
    plinth.position.set(plinthCx, 0.16, plinthCz);
    dockStatic.add(plinth);

    // 2. Hazard yellow-black bumper trim along south & east loading edges
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.12, 0.06), hazardMat);
    frontBumper.position.set(plinthCx, 0.16, plinthCz + 0.47);
    const eastBumper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.94), hazardMat);
    eastBumper.position.set(plinthCx + 0.68, 0.16, plinthCz);
    dockStatic.add(frontBumper, eastBumper);

    // 3. Dark-steel conveyor roller bed leading cargo cleanly west into the ascending cliff chute
    const bedFrame = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(1.16, 0.09, 0.68, 1, 0.02), 0x46515d),
      dockVCMetal
    );
    bedFrame.position.set(plinthCx - 0.05, 0.31, plinthCz);
    dockStatic.add(bedFrame);

    for (const side of [-1, 1]) {
      const guideRail = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(1.18, 0.11, 0.06, 1, 0.015), 0x39434e),
        dockVCMetal
      );
      guideRail.position.set(plinthCx - 0.05, 0.38, plinthCz + side * 0.33);
      dockStatic.add(guideRail);
    }

    for (let i = 0; i < 5; i++) {
      const rx = plinthCx - 0.52 + i * 0.23;
      const roller = new THREE.Mesh(
        colorizeGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.58, 8), 0xd4dde5),
        dockVCMetal
      );
      roller.rotation.x = Math.PI * 0.5;
      roller.position.set(rx, 0.37, plinthCz);
      dockStatic.add(roller);
    }

    // 4. Steel overhead gantry frame aligned with districtVista overhead rail (y = 2.22)
    const gantryPostXs = [plinthCx - 0.46, plinthCx + 0.42];
    const gantryPostZs = [plinthCz - 0.4, plinthCz + 0.4];
    for (const px of gantryPostXs) {
      for (const pz of gantryPostZs) {
        const col = new THREE.Mesh(
          colorizeGeo(new THREE.CylinderGeometry(0.044, 0.052, 2.04, 8), 0x4c5866),
          dockVCMetal
        );
        col.position.set(px, 1.24, pz);
        dockStatic.add(col);
      }
      const sideBeam = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.11, 0.12, 0.92, 1, 0.02), 0x46515d),
        dockVCMetal
      );
      sideBeam.position.set(px, 2.22, plinthCz);
      dockStatic.add(sideBeam);
    }

    for (const pz of gantryPostZs) {
      const topBar = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.98, 0.11, 0.1, 1, 0.02), 0x46515d),
        dockVCMetal
      );
      topBar.position.set(plinthCx - 0.02, 2.22, pz);
      const goldTrim = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.86, 0.045, 0.04), 0xf2be49),
        dockVCMatte
      );
      goldTrim.position.set(plinthCx - 0.02, 2.13, pz + (pz > plinthCz ? 0.05 : -0.05));
      dockStatic.add(topBar, goldTrim);
    }

    // Center overhead trolley transfer beam & cute matte pastel-mint station header bar
    const centerRail = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(1.06, 0.11, 0.16, 1, 0.02), 0x3b444e),
      dockVCMetal
    );
    centerRail.position.set(plinthCx - 0.06, 2.22, plinthCz + 0.02);
    const fasciaBack = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(1.06, 0.24, 0.08, 1, 0.03), 0xf5f0e4),
      dockVCMatte
    );
    fasciaBack.position.set(plinthCx - 0.02, 2.34, plinthCz + 0.43);
    const fasciaMint = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(0.92, 0.12, 0.04), 0x63cfa0),
      dockVCMatte
    );
    fasciaMint.position.set(plinthCx - 0.02, 2.34, plinthCz + 0.47);
    dockStatic.add(centerRail, fasciaBack, fasciaMint);

    // 5. Tactile matte-clay control box pedestal at SE corner of dock
    const ctrlX = dx + 0.44;
    const ctrlZ = dz + 0.22;
    const ctrlBody = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(0.34, 0.94, 0.34, 1, 0.04), 0xebe6dc),
      dockVCMatte
    );
    ctrlBody.position.set(ctrlX, 0.53, ctrlZ);
    const ctrlPanel = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(0.32, 0.14, 0.32, 1, 0.02), 0x4b5663),
      dockVCMetal
    );
    ctrlPanel.position.set(ctrlX, 1.02, ctrlZ);
    ctrlPanel.rotation.x = 0.22;
    const btnGo = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), 0x63cfa0),
      dockVCMatte
    );
    btnGo.position.set(ctrlX - 0.06, 1.09, ctrlZ + 0.05);
    const btnGold = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 8), 0xf6c445),
      dockVCMatte
    );
    btnGold.position.set(ctrlX + 0.07, 1.09, ctrlZ + 0.05);
    const beaconMast = new THREE.Mesh(
      colorizeGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.22, 6), 0x505c6a),
      dockVCMetal
    );
    beaconMast.position.set(ctrlX, 1.15, ctrlZ - 0.05);
    dockStatic.add(ctrlBody, ctrlPanel, btnGo, btnGold, beaconMast);

    dockStatic.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(dockStatic);

    // 6. Dynamic pulsing mint/gold beacon orb atop control box (noDedupe, noMerge, 0 PointLights)
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xd9f7eb,
      emissive: 0x63cfa0,
      emissiveIntensity: 0.62,
      roughness: 0.3,
    });
    beaconMat.userData.noDedupe = true;
    this.cablewayBeaconMat = beaconMat;

    const beaconOrb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), beaconMat);
    beaconOrb.position.set(ctrlX, 1.32, ctrlZ - 0.05);
    beaconOrb.castShadow = false;
    beaconOrb.userData.noMerge = true;
    this.scene.add(beaconOrb);

    // 7. Subtle animated loading apron ring on sidewalk directly in front of dock
    const padRingMat = new THREE.MeshBasicMaterial({
      color: 0x63cfa0,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    padRingMat.userData.noDedupe = true;
    this.cablewayPadRingMat = padRingMat;

    const padRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.62, 24), padRingMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(dx, 0.078, dz + 0.56);
    padRing.castShadow = false;
    padRing.userData.noMerge = true;
    this.cablewayPadRing = padRing;
    this.scene.add(padRing);

    // 8. Invisible generous click hitbox registered as cableway_dispatch
    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 2.45, 1.85),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.set(dx - 0.08, 1.22, dz + 0.05);
    hitBox.castShadow = false;
    hitBox.userData.noMerge = true;
    this.scene.add(hitBox);

    this.registerInteractive(
      hitBox,
      { type: 'cableway_dispatch', id: 'cableway_dispatch' },
      this.cablewayDispatchMeshes
    );
    this.streetInteractiveMeshes.push(...this.cablewayDispatchMeshes);
  }

  /**
   * Streetlamps (EXACTLY 5 PointLights across Crossroads + Plaza, distance ~13.5),
   * Overhead Matte Enamel Cross-Street Archways (north z=+0.55 & south z=+7.35),
   * Soft Warm Paper Lantern Garlands (ZERO PointLights!), Street Props & Weather Puddles.
   */
  private buildStreetLampsArchwaysAndPlazaProps(staticStreetGroup: THREE.Group): void {
    const poleMat = mat(0x5a6875, 0.52, 0.28);
    const propVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const lampHex = this.isApoc ? 0xb5dcf0 : 0xffe4ad;
    const globeColor = this.isApoc ? 0xeef7fc : 0xfff6e0;

    // 1. EXACTLY 5 Street/Crossroads/Plaza PointLights (PointLights #2..#6 of 8 total!)
    const pointLightSpecs: { x: number; y: number; z: number; hex: number; intensity: number; dist: number }[] = [
      { x: -7.5, y: 3.15, z: 3.9, hex: lampHex, intensity: this.isApoc ? 1.45 : 1.55, dist: 13.5 },
      { x: 4.85, y: 3.15, z: 2.1, hex: lampHex, intensity: this.isApoc ? 1.45 : 1.55, dist: 13.5 },
      { x: 7.75, y: 3.15, z: 5.7, hex: lampHex, intensity: this.isApoc ? 1.45 : 1.55, dist: 13.5 },
      { x: 16.9, y: 3.15, z: 3.9, hex: lampHex, intensity: this.isApoc ? 1.45 : 1.55, dist: 13.5 },
      // Warm night-market plaza glow (distance 13.5)
      { x: 21.4, y: 3.25, z: 10.6, hex: this.isApoc ? 0xc2e2f2 : 0xffdf9e, intensity: this.isApoc ? 1.5 : 1.65, dist: 13.5 },
    ];

    for (const ls of pointLightSpecs) {
      const pt = new THREE.PointLight(ls.hex, ls.intensity, ls.dist, 1.38);
      pt.position.set(ls.x, ls.y, ls.z);
      this.streetLights.push(pt);
      this.scene.add(pt);
    }

    // Physical retro streetlamp poles tucked cleanly along sidewalk curbs (each synced to nearest PointLight!)
    const lampPostSpecs: [number, number, number, number][] = [
      // [x, z, armDirZ, pairedLightIdx]
      [-10.45, 2.22, 1, 0],
      [-3.45, 2.22, 1, 0],
      [4.55, 2.22, 1, 1],
      [8.05, 5.58, -1, 2],
      [15.5, 2.22, 1, 3],
      [18.3, 5.58, -1, 3],
      [24.2, 2.22, 1, 3],
      [-3.45, 5.58, -1, 0],
    ];

    for (const [lx, lz, dirZ, lightIdx] of lampPostSpecs) {
      const lampStatic = new THREE.Group();
      lampStatic.position.set(lx, 0.05, lz);

      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.36, 8), poleMat);
      pedestal.position.y = 0.18;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.1, 8), poleMat);
      post.position.y = 1.82;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.56), poleMat);
      arm.position.set(0, 3.34, dirZ * 0.22);
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.15, 10), poleMat);
      hood.position.set(0, 3.3, dirZ * 0.42);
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
        emissiveIntensity: this.isApoc ? 0.58 : 0.48,
        roughness: 0.32,
      });
      bulbMat.userData.noDedupe = true;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bulbMat);
      globe.position.set(lx, 3.21, lz + dirZ * 0.42);
      globe.userData.noMerge = true;
      this.streetBulbEntries.push({ mat: bulbMat, lightIdx });
      this.scene.add(globe);
    }

    // 2. Overhead Matte Enamel Street Archways on Central Cross-Street (z = +0.55 & z = +7.35)!
    const buildNeonArchway = (
      zPos: number,
      title: string,
      subtitle: string,
      accentHex: string,
      accentColor: number,
      key: string
    ) => {
      const arch = new THREE.Group();
      arch.position.set(6.3, 0, zPos);

      // Twin slender painted pillars flanking the 3.4m pedestrian avenue (clearance > 2.9m!)
      for (const sx of [-1.55, 1.55]) {
        const plinth = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.32, 0.44, 0.32, 1, 0.03), 0x8c98a6), propVCMatte);
        plinth.position.set(sx, 0.22, 0);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 3.45, 8), poleMat);
        col.position.set(sx, 1.95, 0);
        arch.add(plinth, col);
      }

      // Crossbeam + Matte Enamel Banner Box facing SOUTH (+Z) for crystal-clear reading!
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.16, 0.22), poleMat);
      beam.position.set(0, 3.62, 0);
      const signTex = getArchwaySignTexture(title, subtitle, accentHex, this.isApoc, key);
      const signFrame = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(2.92, 0.72, 0.22, 1, 0.04), 0xf4f0e8), propVCMatte);
      signFrame.position.set(0, 3.92, 0);
      const signFront = new THREE.Mesh(
        new THREE.PlaneGeometry(2.78, 0.6),
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissive: 0xffffff,
          emissiveMap: signTex,
          emissiveIntensity: this.isApoc ? 0.38 : 0.22,
          roughness: 0.42,
        })
      );
      signFront.position.set(0, 3.92, 0.12);

      // Twin hanging soft paper lanterns beneath the archway
      const lanMat = new THREE.MeshStandardMaterial({
        color: 0xfff4df,
        emissive: accentColor,
        emissiveIntensity: 0.48,
        roughness: 0.38,
      });
      for (const lx of [-1.15, 1.15]) {
        const lan = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanMat);
        lan.scale.set(0.86, 1.2, 0.86);
        lan.position.set(lx, 3.3, 0);
        arch.add(lan);
      }

      arch.add(beam, signFrame, signFront);
      arch.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(arch);
    };

    buildNeonArchway(0.55, '十字商业步行街', 'CENTRAL CROSSWALK', '#4a98ba', 0x72c5e0, 'cross_north');
    buildNeonArchway(7.35, '老街夜市步行街', 'NIGHT MARKET · PLAZA', '#de7249', 0xf29a6b, 'cross_south');

    // 3. Overhead Soft Warm Paper Lantern Garlands across Cross-Street & SE Night-Market Plaza (ZERO PointLights!)
    const warmLanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff4d8,
      emissive: 0xf6c445,
      emissiveIntensity: 0.48,
      roughness: 0.42,
    });
    const redLanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd9cc,
      emissive: 0xeb6e63,
      emissiveIntensity: 0.48,
      roughness: 0.42,
    });
    const wireMat = mat(0x5a6572, 0.58, 0.22);

    const addLanternString = (from: THREE.Vector3, to: THREE.Vector3, count: number, alternatingRed: boolean) => {
      const delta = to.clone().sub(from);
      const len = delta.length();
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 5), wireMat);
      wire.position.copy(mid);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
      wire.castShadow = false;
      staticStreetGroup.add(wire);

      for (let i = 1; i <= count; i++) {
        const t = i / (count + 1);
        const sag = Math.sin(t * Math.PI) * 0.26;
        const p = new THREE.Vector3().lerpVectors(from, to, t);
        p.y -= sag;
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.115, 8, 6),
          alternatingRed && i % 2 === 0 ? redLanternMat : warmLanternMat
        );
        bulb.scale.set(0.88, 1.15, 0.88);
        bulb.position.copy(p);
        bulb.castShadow = false;
        staticStreetGroup.add(bulb);
      }
    };

    // Cross-Street overhead festive lantern garlands (north & south legs!)
    for (const gz of [-4.6, -2.0, 9.5, 12.2]) {
      addLanternString(new THREE.Vector3(4.75, 3.1, gz), new THREE.Vector3(7.85, 3.1, gz), 4, gz > 7);
    }

    // SE Night-Market Plaza corner festival poles + criss-crossing overhead lantern canopy!
    const plazaCorners: [number, number][] = [
      [18.55, 7.35],
      [24.3, 7.35],
      [18.55, 14.3],
      [24.3, 14.3],
    ];
    for (const [cx, cz] of plazaCorners) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8), poleMat);
      p.position.set(cx, 1.7, cz);
      p.castShadow = false;
      p.receiveShadow = true;
      const topOrb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), warmLanternMat);
      topOrb.position.set(cx, 3.46, cz);
      staticStreetGroup.add(p, topOrb);
    }
    addLanternString(new THREE.Vector3(18.55, 3.3, 7.35), new THREE.Vector3(24.3, 3.3, 14.3), 7, true);
    addLanternString(new THREE.Vector3(24.3, 3.3, 7.35), new THREE.Vector3(18.55, 3.3, 14.3), 7, true);
    addLanternString(new THREE.Vector3(18.55, 3.25, 7.35), new THREE.Vector3(24.3, 3.25, 7.35), 5, false);
    addLanternString(new THREE.Vector3(18.55, 3.25, 14.3), new THREE.Vector3(24.3, 3.25, 14.3), 5, false);

    // 4. Street Props tucked neatly against storefront corners / plaza perimeter (NEVER blocking walkways!)
    const bushHex = this.isApoc ? 0x57994b : 0x68b056;
    const addPlanter = (px: number, pz: number) => {
      const p = new THREE.Group();
      p.position.set(px, 0.06, pz);
      const box = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.52, 0.34, 0.38, 1, 0.04), 0xb38254), propVCMatte);
      box.position.y = 0.17;
      const bush = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.22, 8, 7), bushHex), propVCMatte);
      bush.scale.set(1.15, 0.9, 0.95);
      bush.position.y = 0.42;
      p.add(box, bush);
      if (!this.isApoc) {
        const fl = new THREE.Mesh(colorizeGeo(new THREE.SphereGeometry(0.05, 6, 5), 0xffc94d), propVCMatte);
        fl.position.set(0.08, 0.55, 0.1);
        p.add(fl);
      }
      p.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(p);
    };

    for (const [px, pz] of [
      [-10.1, 1.05],
      [4.2, 1.05],
      [8.4, 1.05],
      [15.2, 1.05],
      [18.6, 1.05],
      [-10.1, 6.75],
      [4.2, 6.75],
      [8.4, 6.75],
      [4.92, -3.5],
      [7.68, -3.5],
      [4.92, 10.6],
      [7.68, 10.6],
    ]) {
      addPlanter(px, pz);
    }

    const addBench = (bx: number, bz: number, rotY: number) => {
      const bench = new THREE.Group();
      bench.position.set(bx, 0.06, bz);
      bench.rotation.y = rotY;
      const seat = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.06, 0.08, 0.34), 0xc4915e), propVCMatte);
      seat.position.y = 0.32;
      const back = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.06, 0.3, 0.06), 0xc4915e), propVCMatte);
      back.position.set(0, 0.52, -0.14);
      for (const lx of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.3), poleMat);
        leg.position.set(lx, 0.16, 0);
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
    };

    // Tucked neatly against Cross-Street edges & SE Night-Market Plaza perimeter
    addBench(4.94, -1.25, Math.PI / 2);
    addBench(7.66, 8.65, -Math.PI / 2);
    addBench(20.1, 14.15, Math.PI);
    addBench(24.15, 10.45, -Math.PI / 2);

    // Retro Toy Drink Vending Machine tucked cleanly against Supermarket NW front edge (-9.55, 1.08)
    const vend = new THREE.Group();
    vend.position.set(-9.55, 0.06, 1.08);
    const vendBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.78, 1.44, 0.44, 1, 0.05), 0xe0584d), propVCMatte);
    vendBody.position.y = 0.72;
    const vendGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.74, 0.05),
      new THREE.MeshStandardMaterial({
        color: 0xf2f9fc,
        emissive: this.isApoc ? 0xa3d8eb : 0xffe4ad,
        emissiveIntensity: 0.38,
        roughness: 0.25,
      })
    );
    vendGlass.position.set(0, 0.94, 0.21);
    const vendSlot = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.52, 0.2, 0.05), 0x5a6675), propVCMatte);
    vendSlot.position.set(0, 0.26, 0.21);
    vend.add(vendBody, vendGlass, vendSlot);
    vend.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(vend);

    // Stacked Paint Drums tucked cleanly outside Hardware east corner (14.75, 1.08)
    const drumGroup = new THREE.Group();
    drumGroup.position.set(14.75, 0.06, 1.08);
    const drum1 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.48, 8), 0xe87b2c), propVCMatte);
    drum1.position.set(-0.2, 0.24, 0);
    const drum2 = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.48, 8), 0x3a7bc8), propVCMatte);
    drum2.position.set(0.2, 0.24, 0.05);
    const drumTop = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 8), 0xf2c23a), propVCMatte);
    drumTop.position.set(0, 0.64, 0.02);
    drumGroup.add(drum1, drum2, drumTop);
    drumGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    staticStreetGroup.add(drumGroup);

    // 5. Boulevard & Crossroads Weather Puddles (managed live by WeatherController across all 7 modes!)
    for (const [px, pz, rx, rz] of [
      [-6.8, 3.6, 1.4, 0.72],
      [0.4, 4.4, 1.6, 0.8],
      [6.3, 3.9, 1.5, 0.82],
      [12.2, 4.2, 1.55, 0.75],
      [20.6, 3.7, 1.45, 0.72],
      [6.3, 10.9, 1.15, 0.8],
      [21.4, 10.6, 1.35, 0.78],
    ]) {
      const puddleMat = new THREE.MeshStandardMaterial({
        color: 0x6d99ba,
        roughness: 0.14,
        metalness: 0.22,
        transparent: true,
        opacity: 0.56,
      });
      puddleMat.userData.noDedupe = true;
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 14), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.scale.set(rx, rz, 1);
      puddle.position.set(px, 0.028, pz);
      puddle.visible = this.isApoc;
      puddle.userData.noMerge = true;
      this.scene.add(puddle);
      this.puddleMeshes.push(puddle);
    }

    // 6. Apocalypse Street Storytelling: overturned cart & hazard cones (batched into staticStreetGroup!)
    if (this.isApoc) {
      const { group: overturnedCart } = createToyShoppingCart();
      overturnedCart.position.set(-0.6, 0.24, 4.95);
      overturnedCart.rotation.set(0.25, 0.8, 1.45);
      overturnedCart.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      staticStreetGroup.add(overturnedCart);

      const bandMat = mat(0xfff6e0, 0.45, 0, { emissive: 0xf6c445, emissiveIntensity: 0.25 });
      for (const [cx, cz] of [
        [-11.8, 5.2],
        [3.3, 5.2],
        [14.4, 2.65],
        [19.2, 5.2],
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

  private buildPlazaStallsAndStreetStashes(): void {
    // 1. Open-Air SE Night-Market Plaza Stalls (sweepable just like aisles, shopId: null!)
    for (const stall of PLAZA_STALLS) {
      const aisle = this.buildPlazaStallAisle3D(stall);
      this.aisles.push(aisle);
    }

    // 2. Street Stashes (SE Plaza & North Cross-Street!)
    for (const st of STREET_STASHES) {
      const stash = this.buildSecretStash3D(
        st.id,
        null,
        st.label,
        new THREE.Vector3(st.worldX, 0, st.worldZ),
        st.rewardItems,
        st.rewardCash,
        false,
        this.streetInteractiveMeshes
      );
      this.secretStashes.push(stash);
    }
  }

  private buildPlazaStallAisle3D(stall: PlazaStallDef): Aisle3D {
    const pos = new THREE.Vector3(stall.worldX, 0, stall.worldZ);
    const group = new THREE.Group();
    group.position.copy(pos);

    const stallW = 1.85;
    const stallD = 0.96;
    const stallVCMat = new THREE.MeshLambertMaterial({ vertexColors: true });

    // Wooden night-market stall counter body + timber frame posts
    const body = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(stallW, 0.96, stallD, 1, 0.05), 0xb07c50),
      stallVCMat
    );
    body.position.y = 0.5;

    const topBoard = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(stallW + 0.12, 0.1, stallD + 0.12, 1, 0.03), 0xd4a26e),
      stallVCMat
    );
    topBoard.position.y = 1.02;

    for (const [px, pz] of [
      [-stallW / 2 + 0.08, -stallD / 2 + 0.08],
      [stallW / 2 - 0.08, -stallD / 2 + 0.08],
      [-stallW / 2 + 0.08, stallD / 2 - 0.08],
      [stallW / 2 - 0.08, stallD / 2 - 0.08],
    ]) {
      const post = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.08, 1.38, 0.08), 0x8c5f3b), stallVCMat);
      post.position.set(px, 1.66, pz);
      group.add(post);
    }

    // Striped open-air market canopy roof
    const canopyTex = getAwningStripeTexture(
      stall.kind === 'snack' ? '#e66c50' : '#4fa3cc',
      '#fff7e8',
      `plaza_${stall.id}`
    );
    const canopy = new THREE.Mesh(
      optimizeRoundedBox(stallW + 0.36, 0.12, stallD + 0.34, 1, 0.03),
      new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.72 })
    );
    canopy.position.y = 2.38;
    canopy.rotation.x = 0.12;

    // Painted matte enamel stall fascia bar + twin warm paper stall lanterns (ZERO PointLights!)
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(stallW + 0.18, 0.14, 0.08),
      new THREE.MeshStandardMaterial({
        color: stall.accentColor,
        emissive: stall.accentColor,
        emissiveIntensity: 0.28,
        roughness: 0.48,
      })
    );
    fascia.position.set(0, 2.22, stallD / 2 + 0.12);

    const lanMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d8,
      emissive: stall.accentColor,
      emissiveIntensity: 0.48,
      roughness: 0.42,
    });
    for (const lx of [-0.62, 0.62]) {
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), lanMat);
      lan.scale.set(0.86, 1.15, 0.86);
      lan.position.set(lx, 2.02, stallD / 2 + 0.1);
      group.add(lan);
    }

    const goodsGroup = new THREE.Group();
    goodsGroup.position.y = -0.44; // Sit goods cleanly on counter top (y = 1.10)
    goodsGroup.userData.noMerge = true;

    group.add(body, topBoard, canopy, fascia, goodsGroup);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(group);

    const aisle: Aisle3D = {
      id: stall.id,
      shopId: null,
      label: stall.label,
      kind: stall.kind,
      pos,
      halfW: stallW * 0.48,
      halfD: stallD * 0.48,
      items: stall.items,
      stockLeft: gameStore.getShopShelfStock(stall.id, stall.maxStock),
      maxStock: stall.maxStock,
      group,
      goodsGroup,
      bouncePhase: 0,
    };

    this.scene.add(group);
    this.registerInteractive(group, { type: 'aisle', id: stall.id }, this.streetInteractiveMeshes);
    this.refreshAisle3DGoods(aisle);
    return aisle;
  }

  private buildAllShops(): void {
    for (const def of SHOP_BUILDINGS) {
      this.buildShopBuilding(def);
    }
  }

  private isInternalWallDoorOpen(shopId: ShopId, wall: ShopInternalWallDef): boolean {
    if (!wall.apocOnlyDoor && !wall.requiresBreaker) return true;
    if (wall.apocOnlyDoor && !this.isApoc) return false;
    if (wall.requiresBreaker) {
      return this.isApoc && Boolean(gameStore.getState().flippedBreakersToday[shopId]);
    }
    return true;
  }

  private isSideDoorPassable(door: ShopSideDoorDef): boolean {
    if (door.openPreApoc) return true;
    if (Boolean(gameStore.getState().unlockedSideDoorsToday[door.id])) return true;
    return !door.startsLocked;
  }

  /**
   * Builds a west or east exterior shop wall WITH real physical doorway gaps wherever sideDoors sit!
   */
  private buildSideWallWithDoorCutouts(
    shopShellGroup: THREE.Group,
    wallX: number,
    side: 'west' | 'east',
    halfD: number,
    wallH: number,
    wallMat: THREE.Material,
    accentColor: number,
    sideDoors: ShopSideDoorDef[]
  ): void {
    const matching = sideDoors
      .filter((d) => d.wall === side)
      .slice()
      .sort((a, b) => a.localZ - b.localZ);

    if (matching.length === 0) {
      const solid = new THREE.Mesh(optimizeRoundedBox(0.22, wallH, halfD * 2, 1, 0.03), wallMat);
      solid.position.set(wallX, wallH / 2, 0);
      solid.castShadow = true;
      solid.receiveShadow = true;
      shopShellGroup.add(solid);
      return;
    }

    const doorH = Math.min(2.04, wallH - 0.45);
    let cursorZ = -halfD;
    const thresholdMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.26,
      roughness: 0.48,
    });

    for (const sd of matching) {
      const gapStart = Math.max(-halfD + 0.15, sd.localZ - sd.width / 2);
      const gapEnd = Math.min(halfD - 0.15, sd.localZ + sd.width / 2);

      if (gapStart - cursorZ > 0.08) {
        const segLen = gapStart - cursorZ;
        const seg = new THREE.Mesh(optimizeRoundedBox(0.22, wallH, segLen, 1, 0.025), wallMat);
        seg.position.set(wallX, wallH / 2, cursorZ + segLen / 2);
        seg.castShadow = true;
        seg.receiveShadow = true;
        shopShellGroup.add(seg);
      }

      // Transom header above the side doorway
      const transomH = Math.max(0.24, wallH - doorH);
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.22, transomH, gapEnd - gapStart + 0.04), wallMat);
      transom.position.set(wallX, doorH + transomH / 2, (gapStart + gapEnd) / 2);
      transom.castShadow = true;
      transom.receiveShadow = true;

      // Glowing side-door threshold plate
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, sd.width - 0.06), thresholdMat);
      step.position.set(wallX, 0.055, sd.localZ);
      shopShellGroup.add(transom, step);

      cursorZ = gapEnd;
    }

    if (halfD - cursorZ > 0.08) {
      const segLen = halfD - cursorZ;
      const seg = new THREE.Mesh(optimizeRoundedBox(0.22, wallH, segLen, 1, 0.025), wallMat);
      seg.position.set(wallX, wallH / 2, cursorZ + segLen / 2);
      seg.castShadow = true;
      seg.receiveShadow = true;
      shopShellGroup.add(seg);
    }
  }

  private buildShopBuilding(def: ShopBuildingDef): void {
    const root = new THREE.Group();
    root.name = `shop_${def.id}`;
    root.position.set(def.centerX, 0, def.centerZ);
    this.scene.add(root);

    const shopShellGroup = new THREE.Group();
    shopShellGroup.name = `shop_shell_${def.id}`;
    root.add(shopShellGroup);

    const interiorGroup = new THREE.Group();
    interiorGroup.name = `shop_interior_${def.id}`;
    root.add(interiorGroup);

    const interiorStaticGroup = new THREE.Group();
    interiorGroup.add(interiorStaticGroup);

    const halfW = def.width / 2;
    const halfD = def.depth / 2;
    const wallH = def.wallHeight;
    const isSouthRow = def.facing === 'north';
    const wallMat = mat(def.wallColor, 0.74, 0.02);
    const innerTrimMat = mat(def.accentColor, 0.5, 0.12);

    // 1. Interior Floor Slab (distinct procedural texture for all 7 floorStyles!)
    const floorTex = getShopFloorTexture(def.floorStyle, this.isApoc);
    const floorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.1, 0.1, def.depth - 0.1),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: this.isApoc ? 0.62 : 0.68,
      })
    );
    floorMesh.position.y = 0.0;
    floorMesh.receiveShadow = true;
    shopShellGroup.add(floorMesh);

    // Matte enamel threshold welcome strip at the main street doorway (stays visible when roof lifts!)
    const doorStep = new THREE.Mesh(
      new THREE.BoxGeometry(def.doorWidth - 0.08, 0.04, 0.44),
      new THREE.MeshStandardMaterial({
        color: def.accentColor,
        emissive: def.accentColor,
        emissiveIntensity: 0.28,
        roughness: 0.48,
      })
    );
    doorStep.position.set(def.doorLocalX, 0.055, isSouthRow ? -halfD + 0.05 : halfD - 0.05);
    shopShellGroup.add(doorStep);

    // 2. Permanent Exterior Walls:
    // - North Row: North back wall (-halfD) + West & East side walls (with real side-door cutouts!)
    // - South Row: West & East side walls (with real side-door cutouts!) + low 0.18m south baseboard rim
    //   (full camera-facing SOUTH back wall sits inside cutawayRoofGroup for 100% unobstructed dollhouse cutaway!)
    if (!isSouthRow) {
      const backWall = new THREE.Mesh(optimizeRoundedBox(def.width, wallH, 0.24, 1, 0.03), wallMat);
      backWall.position.set(0, wallH / 2, -halfD + 0.12);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      shopShellGroup.add(backWall);

      const accentBand = new THREE.Mesh(new THREE.BoxGeometry(def.width - 0.48, 0.14, 0.05), innerTrimMat);
      accentBand.position.set(0, wallH - 0.44, -halfD + 0.26);
      interiorStaticGroup.add(accentBand);
    } else {
      const southCurbRim = new THREE.Mesh(new THREE.BoxGeometry(def.width, 0.18, 0.22), wallMat);
      southCurbRim.position.set(0, 0.09, halfD - 0.11);
      southCurbRim.receiveShadow = true;
      shopShellGroup.add(southCurbRim);
    }

    const sideDoors = def.sideDoors ?? [];
    this.buildSideWallWithDoorCutouts(shopShellGroup, -halfW + 0.11, 'west', halfD, wallH, wallMat, def.accentColor, sideDoors);
    this.buildSideWallWithDoorCutouts(shopShellGroup, halfW - 0.11, 'east', halfD, wallH, wallMat, def.accentColor, sideDoors);

    mergeStaticSubtree(shopShellGroup, { convertToLambert: true });

    const doorInteractiveMeshes: THREE.Object3D[] = [];
    const interiorInteractiveMeshes: THREE.Object3D[] = [];

    // 3. Data-Driven Internal Walls (`def.internalWalls`) + Apoc/Breaker Security Shutters!
    const backroomPartitionGroup = new THREE.Group();
    const shutters: ShutterRuntime3D[] = [];
    const partMat = mat(def.wallColor, 0.74, 0.02);
    const halfScreenMat = mat(def.wallColor, 0.72, 0.03);
    const fullPartH = Math.min(2.58, wallH - 0.2);

    for (const w of def.internalWalls) {
      const isHoriz = Math.abs(w.x2 - w.x1) >= Math.abs(w.z2 - w.z1);
      const thickness = w.thickness ?? 0.18;
      const wallHeight = w.halfHeight ? 1.12 : fullPartH;
      const targetParent = w.halfHeight ? interiorStaticGroup : backroomPartitionGroup;

      if (isHoriz) {
        const minX = Math.min(w.x1, w.x2);
        const maxX = Math.max(w.x1, w.x2);
        const wz = (w.z1 + w.z2) * 0.5;

        if (w.doorCenter !== undefined && w.doorWidth !== undefined) {
          const dLeft = Math.max(minX, w.doorCenter - w.doorWidth / 2);
          const dRight = Math.min(maxX, w.doorCenter + w.doorWidth / 2);
          const doorH = Math.min(2.02, wallHeight - 0.34);

          if (dLeft - minX > 0.06) {
            const segW = dLeft - minX;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(segW, wallHeight, thickness), partMat);
            seg.position.set(minX + segW / 2, wallHeight / 2, wz);
            seg.receiveShadow = true;
            targetParent.add(seg);
          }
          if (maxX - dRight > 0.06) {
            const segW = maxX - dRight;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(segW, wallHeight, thickness), partMat);
            seg.position.set(dRight + segW / 2, wallHeight / 2, wz);
            seg.receiveShadow = true;
            targetParent.add(seg);
          }
          const hdrH = Math.max(0.24, wallHeight - doorH);
          const header = new THREE.Mesh(new THREE.BoxGeometry(w.doorWidth + 0.14, hdrH, thickness + 0.02), partMat);
          header.position.set(w.doorCenter, doorH + hdrH / 2, wz);
          header.receiveShadow = true;
          targetParent.add(header);

          // Clean matte enamel doorway status indicator bar
          const isOpen = this.isInternalWallDoorOpen(def.id, w);
          const statusHex = w.requiresBreaker ? (isOpen ? 0x63cfa0 : 0xeb6e63) : def.accentColor;
          const neonMat = new THREE.MeshStandardMaterial({
            color: statusHex,
            emissive: statusHex,
            emissiveIntensity: isOpen ? 0.55 : 0.35,
            roughness: 0.42,
          });
          neonMat.userData.noDedupe = true;
          const neon = new THREE.Mesh(new THREE.BoxGeometry(w.doorWidth - 0.14, 0.075, 0.09), neonMat);
          neon.position.set(w.doorCenter, doorH + 0.08, wz + (isSouthRow ? -0.11 : 0.11));
          neon.userData.noMerge = true;
          targetParent.add(neon);

          if (w.apocOnlyDoor || w.requiresBreaker) {
            const gatePivot = new THREE.Group();
            gatePivot.position.set(dLeft + 0.04, 0.05, wz);
            gatePivot.userData.noMerge = true;

            const gateW = Math.max(0.5, dRight - dLeft - 0.08);
            const gateFrameMat = mat(w.requiresBreaker ? 0x5c7285 : 0x6c7886, 0.48, 0.28);
            gateFrameMat.userData.noDedupe = true;
            const gateBar = new THREE.Mesh(new THREE.BoxGeometry(gateW, doorH - 0.06, 0.07), gateFrameMat);
            gateBar.position.set(gateW / 2, (doorH - 0.06) / 2, 0);

            const gateGlassMat = new THREE.MeshStandardMaterial({
              color: w.requiresBreaker ? 0x99d9eb : isOpen ? 0xa3e6c7 : 0xf7cfa0,
              transparent: true,
              opacity: isOpen ? 0.26 : 0.52,
              roughness: 0.28,
            });
            gateGlassMat.userData.noDedupe = true;
            const gateGlass = new THREE.Mesh(new THREE.BoxGeometry(gateW - 0.14, doorH - 0.22, 0.085), gateGlassMat);
            gateGlass.position.set(gateW / 2, (doorH - 0.06) / 2, 0);

            const gateHazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.45 });
            gateHazardMat.userData.noDedupe = true;
            const gateHazard = new THREE.Mesh(new THREE.BoxGeometry(gateW - 0.1, 0.16, 0.095), gateHazardMat);
            gateHazard.position.set(gateW / 2, (doorH - 0.06) / 2, 0);

            gatePivot.add(gateBar, gateGlass, gateHazard);
            const openAngle = isSouthRow ? -Math.PI * 0.6 : Math.PI * 0.6;
            gatePivot.rotation.y = isOpen ? openAngle : 0;
            targetParent.add(gatePivot);
            shutters.push({
              wallDef: w,
              gatePivot,
              neonMat,
              openProgress: isOpen ? 1 : 0,
              closedAngle: 0,
              openAngle,
            });
          }
        } else {
          const seg = new THREE.Mesh(new THREE.BoxGeometry(maxX - minX, wallHeight, thickness), w.halfHeight ? halfScreenMat : partMat);
          seg.position.set((minX + maxX) / 2, wallHeight / 2, wz);
          seg.receiveShadow = true;
          targetParent.add(seg);
        }
      } else {
        // Vertical internal wall (along Z)
        const minZ = Math.min(w.z1, w.z2);
        const maxZ = Math.max(w.z1, w.z2);
        const wx = (w.x1 + w.x2) * 0.5;

        if (w.doorCenter !== undefined && w.doorWidth !== undefined) {
          const dStart = Math.max(minZ, w.doorCenter - w.doorWidth / 2);
          const dEnd = Math.min(maxZ, w.doorCenter + w.doorWidth / 2);
          const doorH = Math.min(2.02, wallHeight - 0.34);

          if (dStart - minZ > 0.06) {
            const segD = dStart - minZ;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(thickness, wallHeight, segD), partMat);
            seg.position.set(wx, wallHeight / 2, minZ + segD / 2);
            seg.receiveShadow = true;
            targetParent.add(seg);
          }
          if (maxZ - dEnd > 0.06) {
            const segD = maxZ - dEnd;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(thickness, wallHeight, segD), partMat);
            seg.position.set(wx, wallHeight / 2, dEnd + segD / 2);
            seg.receiveShadow = true;
            targetParent.add(seg);
          }
          const hdrH = Math.max(0.24, wallHeight - doorH);
          const header = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.02, hdrH, w.doorWidth + 0.14), partMat);
          header.position.set(wx, doorH + hdrH / 2, w.doorCenter);
          header.receiveShadow = true;
          targetParent.add(header);
        } else {
          const seg = new THREE.Mesh(
            new THREE.BoxGeometry(thickness, wallHeight, maxZ - minZ),
            w.halfHeight ? halfScreenMat : partMat
          );
          seg.position.set(wx, wallHeight / 2, (minZ + maxZ) / 2);
          seg.receiveShadow = true;
          targetParent.add(seg);

          if (w.halfHeight) {
            // Sleek accent cap bar on half-height privacy screens
            const cap = new THREE.Mesh(new THREE.BoxGeometry(thickness + 0.05, 0.08, maxZ - minZ + 0.04), innerTrimMat);
            cap.position.set(wx, wallHeight + 0.03, (minZ + maxZ) / 2);
            targetParent.add(cap);
          }
        }
      }
    }

    backroomPartitionGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    interiorGroup.add(backroomPartitionGroup);
    mergeStaticSubtree(backroomPartitionGroup, { convertToLambert: true });

    // Backroom Floor Accent Glow Plate
    const backSpanD = isSouthRow ? halfD - def.backroomLocalZ - 0.3 : def.backroomLocalZ + halfD - 0.3;
    const backCenterZ = isSouthRow ? (def.backroomLocalZ + halfD) * 0.5 : (def.backroomLocalZ - halfD) * 0.5;
    const backroomZone = new THREE.Mesh(
      new THREE.BoxGeometry(def.width - 0.68, 0.03, Math.max(1.2, backSpanD)),
      new THREE.MeshStandardMaterial({
        color: this.isApoc ? def.accentColor : 0x8c96a2,
        emissive: this.isApoc ? def.accentColor : 0x000000,
        emissiveIntensity: this.isApoc ? 0.14 : 0,
        roughness: 0.65,
      })
    );
    backroomZone.position.set(0, 0.052, backCenterZ);
    interiorStaticGroup.add(backroomZone);

    // 4. Bespoke Interior Centerpiece Props (batched into interiorStaticGroup, castShadow = false!)
    const propBoxes = buildShopCenterpieceDecor(def, interiorStaticGroup);

    // Interactive Special Station (gear_counter / clinic_bed / breaker_switch)
    if (def.specialStation) {
      const st = def.specialStation;
      if (st.kind === 'gear_counter') {
        this.buildHardwareGearCounter(def, st.localX, st.localZ, interiorGroup, interiorInteractiveMeshes);
        propBoxes.push({ localX: st.localX, localZ: st.localZ, halfW: 0.96, halfD: 0.5 });
      } else if (st.kind === 'clinic_bed') {
        this.clinicStation = this.buildPharmacyClinicStation(
          def,
          st.id,
          st.label,
          st.localX,
          st.localZ,
          interiorGroup,
          interiorInteractiveMeshes
        );
        propBoxes.push({ localX: st.localX, localZ: st.localZ, halfW: 0.52, halfD: 0.34 });
      } else if (st.kind === 'breaker_switch') {
        this.breakerStation = this.buildOutdoorBreakerStation(
          def,
          st.id,
          st.label,
          st.localX,
          st.localZ,
          interiorGroup,
          interiorInteractiveMeshes
        );
        propBoxes.push({ localX: st.localX, localZ: st.localZ, halfW: 0.46, halfD: 0.36 });
      }
    }

    mergeStaticSubtree(interiorStaticGroup, { convertToLambert: true });
    interiorGroup.visible = false;

    // 5. Physical Swinging Side Doors (`def.sideDoors`) mounted cleanly in exterior wall cutouts!
    for (const sd of sideDoors) {
      const runtimeDoor = this.buildSideDoor3D(def, sd, root, interiorGroup, interiorInteractiveMeshes);
      this.sideDoors.push(runtimeDoor);
    }

    // 6. Signature Cutaway Roof + Facades + Signboard + Rooftop Landmarks
    const cutawayRoofGroup = new THREE.Group();
    const hvacFans: THREE.Object3D[] = [];
    let neonLandmark: THREE.Group | undefined;

    buildShopCutawayFacadeAndRoof(def, this.isApoc, cutawayRoofGroup, hvacFans, (landmark) => {
      neonLandmark = landmark;
    });
    root.add(cutawayRoofGroup);

    // Batch cutawayRoofGroup (Lambert for lightweight matte roofs/walls) BEFORE collecting cutawayMats so opacity animation drives merged meshes cleanly!
    mergeStaticSubtree(cutawayRoofGroup, { convertToLambert: true });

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

    this.registerInteractive(
      cutawayRoofGroup,
      { type: 'shop_door', id: `door_${def.id}`, shopId: def.id },
      doorInteractiveMeshes
    );
    this.streetInteractiveMeshes.push(...doorInteractiveMeshes);

    // 7. Build Aisles with Distinct Cabinet Styles per kind
    for (const aDef of def.aisles) {
      const aisle = this.buildAisle3D(def, aDef, interiorInteractiveMeshes);
      this.aisles.push(aisle);
    }

    // 8. Build Blueprint Crate in ALL 7 shops at def.blueprintCratePos!
    const crateWorldPos = new THREE.Vector3(
      def.centerX + def.blueprintCratePos.localX,
      0,
      def.centerZ + def.blueprintCratePos.localZ
    );
    const crate = this.buildBlueprintCrate(def.id, crateWorldPos, interiorInteractiveMeshes);
    this.blueprintCrates.push(crate);

    // 9. Build Hidden Secret Stash in ALL 7 shops at def.secretStash!
    if (def.secretStash) {
      const st = def.secretStash;
      const stashPos = new THREE.Vector3(def.centerX + st.localX, 0, def.centerZ + st.localZ);
      const stash = this.buildSecretStash3D(
        st.id,
        def.id,
        st.label,
        stashPos,
        st.rewardItems,
        st.rewardCash,
        Boolean(st.apocOnly),
        interiorInteractiveMeshes
      );
      this.secretStashes.push(stash);
    }

    const frontLightHexMap: Record<ShopId, number> = {
      supermarket: this.isApoc ? 0xdff0fa : 0xfff2dc,
      pharmacy: 0xe2f7ef,
      hardware: 0xffebd1,
      outdoor_depot: 0xdff5ec,
      snack_mart: 0xffe4d1,
      pet_cafe: 0xfff0d4,
      bath_living: 0xf4e6fc,
    };

    const runtime: ShopRuntime3D = {
      def,
      root,
      cutawayRoofGroup,
      interiorGroup,
      backroomPartitionGroup,
      cutawayMats,
      interiorLightColors: [frontLightHexMap[def.id], 0xdff5ec],
      interiorBaseIntensities: [this.isApoc ? 1.55 : 1.65, this.isApoc ? 1.05 : 0.75],
      doorInteractiveMeshes,
      interiorInteractiveMeshes,
      propBoxes,
      shutters,
      revealProgress: 0,
      proximityFade: 0,
      lastAppliedReveal: -1,
      lastAppliedProximity: -1,
      hvacFans,
      neonLandmark,
    };
    this.shops.push(runtime);
    this.shopMap.set(def.id, runtime);
  }

  private buildSideDoor3D(
    shop: ShopBuildingDef,
    sd: ShopSideDoorDef,
    root: THREE.Group,
    interiorGroup: THREE.Group,
    interiorBucket: THREE.Object3D[]
  ): SideDoor3D {
    const halfW = shop.width / 2;
    const isWest = sd.wall === 'west';
    const wallX = isWest ? -halfW + 0.11 : halfW - 0.11;
    const passable = this.isSideDoorPassable(sd);
    const doorH = Math.min(1.96, shop.wallHeight - 0.5);

    const doorPivot = new THREE.Group();
    doorPivot.position.set(wallX, 0.06, sd.localZ - sd.width / 2 + 0.05);
    doorPivot.userData.noMerge = true;

    const leafW = sd.width - 0.1;
    const frameMat = mat(0x6c7886, 0.48, 0.28);
    const panel = new THREE.Mesh(optimizeRoundedBox(0.08, doorH, leafW, 1, 0.02), frameMat);
    panel.position.set(0, doorH / 2, leafW / 2);
    panel.castShadow = false;
    panel.receiveShadow = true;

    const latchMat = new THREE.MeshStandardMaterial({
      color: passable ? 0x8fe0b8 : 0xf6c445,
      emissive: passable ? 0x63cfa0 : 0xf2a74b,
      emissiveIntensity: passable ? 0.48 : 0.58,
      roughness: 0.4,
    });
    latchMat.userData.noDedupe = true;
    const latchBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, leafW * 0.56), latchMat);
    latchBar.position.set(0, 1.0, leafW / 2);

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 2.0, sd.width + 0.2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.set(0, 1.0, leafW / 2);

    doorPivot.add(panel, latchBar, hitBox);
    // Swing inward into shop when open so alleys stay crisp!
    const openAngle = isWest ? -Math.PI * 0.58 : Math.PI * 0.58;
    doorPivot.rotation.y = passable ? openAngle : 0;
    root.add(doorPivot);

    // Glowing floor ring inside the shop highlighting the side door latch (hidden when roof closed!)
    const insideRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.6, 20),
      new THREE.MeshBasicMaterial({
        color: passable ? 0x63cfa0 : 0xf6c445,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    insideRing.rotation.x = -Math.PI / 2;
    insideRing.position.set(wallX + (isWest ? 0.55 : -0.55), 0.08, sd.localZ);
    insideRing.userData.noMerge = true;
    interiorGroup.add(insideRing);

    const target: DistrictInteractiveTarget = { type: 'side_door', id: sd.id, shopId: shop.id };
    this.registerInteractive(doorPivot, target, interiorBucket);
    // Also clickable from outside on the street/alley!
    doorPivot.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.streetInteractiveMeshes.push(child);
      }
    });

    return {
      def: sd,
      shopId: shop.id,
      pos: new THREE.Vector3(shop.centerX + wallX, 0, shop.centerZ + sd.localZ),
      doorPivot,
      latchMat,
      insideRing,
      openProgress: passable ? 1 : 0,
    };
  }

  private buildHardwareGearCounter(
    def: ShopBuildingDef,
    localX: number,
    localZ: number,
    interiorGroup: THREE.Group,
    interiorBucket: THREE.Object3D[]
  ): void {
    const g = new THREE.Group();
    g.position.set(localX, 0.05, localZ);
    const counterVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const gearVCMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

    const benchBody = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.72, 0.84, 0.76, 1, 0.04), 0x627080), gearVCMetal);
    benchBody.position.y = 0.42;
    const top = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.82, 0.12, 0.82, 1, 0.03), 0xc4915e), counterVCMatte);
    top.position.y = 0.88;
    const pegboard = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(1.68, 0.9, 0.07), 0x7a8694), gearVCMetal);
    pegboard.position.set(0, 1.36, -0.32);

    const wrench = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.09, 0.4, 0.03), 0xe6edf2), gearVCMetal);
    wrench.position.set(-0.46, 1.38, -0.26);
    wrench.rotation.z = 0.15;
    const hammerHead = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.24, 0.09, 0.06), 0x586573), gearVCMetal);
    hammerHead.position.set(0.02, 1.54, -0.26);
    const hammerHandle = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.026, 0.03, 0.38, 6), 0xe88a42), counterVCMatte);
    hammerHandle.position.set(0.02, 1.34, -0.26);
    const sawBlade = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.52, 0.14, 0.02), 0xe6edf2), gearVCMetal);
    sawBlade.position.set(0.45, 1.4, -0.26);
    sawBlade.rotation.z = -0.1;

    const tb = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.44, 0.24, 0.26, 1, 0.03), 0xde5c50), counterVCMatte);
    tb.position.set(-0.46, 1.06, 0.06);
    const displayBat = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.052, 0.028, 0.6, 8), 0xe3b87d), counterVCMatte);
    displayBat.rotation.z = Math.PI / 2 - 0.14;
    displayBat.position.set(0.05, 1.0, 0.14);
    const displayBaton = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.034, 0.44, 8),
      new THREE.MeshStandardMaterial({ color: 0x5e768c, emissive: 0x6cc9e0, emissiveIntensity: 0.35, roughness: 0.38 })
    );
    displayBaton.rotation.z = Math.PI / 2 + 0.1;
    displayBaton.position.set(0.08, 1.01, -0.08);
    const displayHelmet = new THREE.Mesh(
      colorizeGeo(new THREE.SphereGeometry(0.16, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), 0x5d7288),
      gearVCMetal
    );
    displayHelmet.position.set(0.54, 0.96, 0.14);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xf6c445, emissiveIntensity: 0.55, roughness: 0.35 })
    );
    lamp.position.set(0.6, 1.06, -0.14);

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

    const gearHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 1.9, 1.35),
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
    interiorGroup.add(g);
    mergeStaticSubtree(g);
    g.userData.noMerge = true;
    this.gearCounterPos.set(def.centerX + localX, 0, def.centerZ + localZ);
    this.registerInteractive(g, { type: 'gear_counter', id: 'gear_counter', shopId: 'hardware' }, interiorBucket);
  }

  private buildPharmacyClinicStation(
    def: ShopBuildingDef,
    id: string,
    label: string,
    localX: number,
    localZ: number,
    interiorGroup: THREE.Group,
    interiorBucket: THREE.Object3D[]
  ): ClinicRuntime3D {
    const g = new THREE.Group();
    g.position.set(localX, 0.05, localZ);
    const vcMatte = new THREE.MeshLambertMaterial({ vertexColors: true });
    const vcMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

    // Clean clinical exam cot + mint blanket + white pillow + first-aid tray stand
    const bedFrame = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.18, 0.34, 0.68, 1, 0.04), 0xe4efeb), vcMetal);
    bedFrame.position.y = 0.32;
    const mattress = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(1.12, 0.14, 0.62, 1, 0.04), 0xf8fffc), vcMatte);
    mattress.position.y = 0.54;
    const blanket = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.68, 0.15, 0.64, 1, 0.04), 0x63cfa0), vcMatte);
    blanket.position.set(0.2, 0.55, 0);
    const pillow = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.28, 0.12, 0.44, 1, 0.04), 0xffffff), vcMatte);
    pillow.position.set(-0.38, 0.64, 0);

    // Tall IV / medical tray stand with crisp matte mint enamel first-aid cross badge
    const pole = new THREE.Mesh(colorizeGeo(new THREE.CylinderGeometry(0.025, 0.03, 1.32, 6), 0xdde6ed), vcMetal);
    pole.position.set(-0.46, 0.68, -0.36);
    const crossGlowMat = new THREE.MeshStandardMaterial({
      color: 0x63cfa0,
      emissive: 0x63cfa0,
      emissiveIntensity: 0.48,
      roughness: 0.4,
    });
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.06), crossGlowMat);
    crossV.position.set(-0.46, 1.36, -0.36);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.06), crossGlowMat);
    crossH.position.set(-0.46, 1.36, -0.36);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.92, 22),
      new THREE.MeshBasicMaterial({
        color: 0x63cfa0,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0.22);
    ring.userData.noMerge = true;

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 1.5, 1.15),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.set(0, 0.75, 0);
    hitBox.userData.noMerge = true;

    g.add(bedFrame, mattress, blanket, pillow, pole, crossV, crossH, ring, hitBox);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    interiorGroup.add(g);
    mergeStaticSubtree(g);
    g.userData.noMerge = true;

    const target: DistrictInteractiveTarget = { type: 'clinic_bed', id, shopId: def.id };
    this.registerInteractive(g, target, interiorBucket);

    return {
      shopId: def.id,
      id,
      label,
      pos: new THREE.Vector3(def.centerX + localX, 0, def.centerZ + localZ),
      group: g,
      ring,
    };
  }

  private buildOutdoorBreakerStation(
    def: ShopBuildingDef,
    id: string,
    label: string,
    localX: number,
    localZ: number,
    interiorGroup: THREE.Group,
    interiorBucket: THREE.Object3D[]
  ): BreakerRuntime3D {
    const flipped = Boolean(gameStore.getState().flippedBreakersToday[def.id]);
    const g = new THREE.Group();
    g.position.set(localX, 0.05, localZ);
    const vcMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.25 });

    const cabinet = new THREE.Mesh(colorizeGeo(optimizeRoundedBox(0.76, 1.38, 0.42, 1, 0.04), 0x5d7285), vcMetal);
    cabinet.position.set(0, 0.69, -0.14);
    const hazard = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.14, 0.04),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 })
    );
    hazard.position.set(0, 0.24, 0.08);

    // Animated chunky breaker lever handle!
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0, 0.88, 0.08);
    leverPivot.userData.noMerge = true;
    const arm = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(0.08, 0.34, 0.06), 0xe2eaf0), vcMetal);
    arm.position.set(0, 0.14, 0.08);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.28, 8),
      mat(0xeb6e63, 0.48, 0.08)
    );
    grip.rotation.z = Math.PI / 2;
    grip.position.set(0, 0.3, 0.12);
    leverPivot.add(arm, grip);
    leverPivot.rotation.x = flipped ? -0.55 : 0.72;

    // Coral -> Soft-Mint matte enamel status indicator atop cabinet
    const bulbMat = new THREE.MeshStandardMaterial({
      color: flipped ? 0x99e8c3 : 0xf7a49c,
      emissive: flipped ? 0x63cfa0 : 0xeb6e63,
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    bulbMat.userData.noDedupe = true;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), bulbMat);
    bulb.position.set(0, 1.48, -0.06);
    bulb.userData.noMerge = true;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.78, 22),
      new THREE.MeshBasicMaterial({
        color: flipped ? 0x63cfa0 : 0x6cc9e0,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0.24);
    ring.userData.noMerge = true;

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.7, 0.95),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.set(0, 0.85, 0.08);
    hitBox.userData.noMerge = true;

    g.add(cabinet, hazard, leverPivot, bulb, ring, hitBox);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    interiorGroup.add(g);
    mergeStaticSubtree(g);
    g.userData.noMerge = true;

    const target: DistrictInteractiveTarget = { type: 'breaker_switch', id, shopId: def.id };
    this.registerInteractive(g, target, interiorBucket);

    return {
      shopId: def.id,
      id,
      label,
      pos: new THREE.Vector3(def.centerX + localX, 0, def.centerZ + localZ),
      group: g,
      leverPivot,
      bulbMat,
      ring,
    };
  }

  /**
   * Builds distinct aisle cabinet styles per ContainerKind:
   * - freezer: translucent cyan glass display front + ice-white cabinet
   * - med: clinical white cabinet + emerald/red medical cross plate
   * - hardware: dark gunmetal steel rack + hazard stripe kickplate
   * - water: heavy pallet base + cool blue racking
   * - dry / snack / bath: warm wooden/boutique slatted cabinet
   */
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
      bath: 0xd58cff,
    };

    const locked = Boolean(aDef.backroomOnly && !this.isApoc);
    const shelfW = shop.width <= 6.6 ? 1.56 : 1.78;
    const shelfD = 0.78;

    const worldPos = new THREE.Vector3(shop.centerX + aDef.localX, 0, shop.centerZ + aDef.localZ);
    const group = new THREE.Group();
    group.position.copy(worldPos);

    const aisleVCMat = new THREE.MeshLambertMaterial({ vertexColors: true });

    const frameColorMap: Record<ContainerKind, number> = {
      freezer: 0xe6f1f7,
      med: 0xf0faf6,
      hardware: 0x6e7885,
      water: 0x6888a8,
      dry: 0xb58d68,
      snack: 0xa68396,
      bath: 0xf2eaf7,
    };
    const frameColor = locked ? 0x7c8691 : frameColorMap[aDef.kind];

    const frame = new THREE.Mesh(
      colorizeGeo(optimizeRoundedBox(shelfW, 1.36, shelfD, 1, 0.05), frameColor),
      aisleVCMat
    );
    frame.position.y = 0.7;

    const midLedge = new THREE.Mesh(
      colorizeGeo(new THREE.BoxGeometry(shelfW + 0.04, 0.08, shelfD + 0.06), locked ? 0x6c7682 : 0x85909c),
      aisleVCMat
    );
    midLedge.position.y = 0.75;

    // Kind-specific architectural cabinet detail!
    const frontFaceZ = shop.facing === 'north' ? -shelfD / 2 - 0.01 : shelfD / 2 + 0.01;
    if (aDef.kind === 'freezer' && !locked) {
      const glassPanel = new THREE.Mesh(
        new THREE.BoxGeometry(shelfW - 0.16, 0.96, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0xd4f2fa,
          emissive: 0x80cfe8,
          emissiveIntensity: 0.18,
          transparent: true,
          opacity: 0.56,
          roughness: 0.18,
        })
      );
      glassPanel.position.set(0, 0.72, frontFaceZ);
      group.add(glassPanel);
    } else if (aDef.kind === 'med' && !locked) {
      const medCrossMat = new THREE.MeshStandardMaterial({
        color: 0x63cfa0,
        emissive: 0x63cfa0,
        emissiveIntensity: 0.38,
        roughness: 0.42,
      });
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.04), medCrossMat);
      cv.position.set(0, 0.44, frontFaceZ);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.04), medCrossMat);
      ch.position.set(0, 0.44, frontFaceZ);
      group.add(cv, ch);
    } else if (aDef.kind === 'hardware' && !locked) {
      const kick = new THREE.Mesh(
        new THREE.BoxGeometry(shelfW - 0.04, 0.14, 0.04),
        new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 })
      );
      kick.position.set(0, 0.16, frontFaceZ);
      group.add(kick);
    } else if (aDef.kind === 'water' && !locked) {
      const pallet = new THREE.Mesh(colorizeGeo(new THREE.BoxGeometry(shelfW + 0.06, 0.14, shelfD + 0.08), 0xc49562), aisleVCMat);
      pallet.position.y = 0.09;
      group.add(pallet);
    }

    const banner = new THREE.Mesh(
      optimizeRoundedBox(shelfW + 0.04, 0.17, shelfD + 0.04, 1, 0.03),
      new THREE.MeshStandardMaterial({
        color: locked ? 0x828c96 : headerColors[aDef.kind],
        emissive: locked ? 0x000000 : headerColors[aDef.kind],
        emissiveIntensity: locked ? 0 : 0.24,
        roughness: 0.48,
      })
    );
    banner.position.y = 1.42;

    const goodsGroup = new THREE.Group();
    goodsGroup.userData.noMerge = true;
    group.add(frame, midLedge, banner, goodsGroup);

    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(group);

    // Occluded behind closed opaque shop roof until player enters!
    group.visible = false;

    const aisle: Aisle3D = {
      id: aDef.id,
      shopId: shop.id,
      label: aDef.label,
      kind: aDef.kind,
      pos: worldPos,
      halfW: shelfW * 0.42,
      halfD: shelfD * 0.38,
      items: aDef.items,
      stockLeft: locked ? 0 : gameStore.getShopShelfStock(aDef.id, aDef.maxStock),
      maxStock: aDef.maxStock,
      backroomOnly: aDef.backroomOnly,
      group,
      goodsGroup,
      bouncePhase: 0,
    };

    this.scene.add(group);
    this.registerInteractive(group, { type: 'aisle', id: aDef.id, shopId: shop.id }, interiorBucket);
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
      m.scale.setScalar(0.6);
      const t = visibleCount === 1 ? 0 : (i / (visibleCount - 1)) * 2 - 1;
      m.position.set(t * spread * 0.65, 1.52, 0);
      aisle.goodsGroup.add(m);
    }

    let goodsVCMatte: THREE.MeshLambertMaterial | null = null;
    let goodsVCMetal: THREE.MeshStandardMaterial | null = null;
    const tempMeshes: THREE.Mesh[] = [];
    aisle.goodsGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.BufferGeometry) {
        o.castShadow = false;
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
        if (srcMat.metalness > 0.35) {
          goodsVCMetal ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.65 });
          m.material = goodsVCMetal;
        } else {
          goodsVCMatte ??= new THREE.MeshLambertMaterial({ vertexColors: true });
          m.material = goodsVCMatte;
        }
      }
    }

    const wasVisible = aisle.group.visible;
    const wasNoMerge = aisle.goodsGroup.userData.noMerge;
    aisle.group.visible = true;
    aisle.goodsGroup.userData.noMerge = false;
    mergeStaticSubtree(aisle.goodsGroup);
    aisle.goodsGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
      }
    });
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

    const oakMat = mat(0x8f6440, 0.64, 0.06);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf6c445,
      emissive: claimed ? 0x000000 : 0xf6c445,
      emissiveIntensity: claimed ? 0 : 0.35,
      roughness: 0.35,
      metalness: 0.38,
    });

    const base = new THREE.Mesh(optimizeRoundedBox(0.92, 0.52, 0.7, 1, 0.05), oakMat);
    base.position.y = 0.28;
    const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.56, 0.74), goldMat);
    strap1.position.set(-0.26, 0.28, 0);
    const strap2 = strap1.clone();
    strap2.position.x = 0.26;
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.08), goldMat);
    clasp.position.set(0, 0.42, 0.36);

    const lid = new THREE.Mesh(optimizeRoundedBox(0.96, 0.13, 0.74, 1, 0.04), oakMat);
    lid.position.set(0, 0.58, 0);
    lid.userData.noMerge = true;
    if (claimed) {
      lid.position.set(0, 0.72, -0.22);
      lid.rotation.x = -0.82;
    }

    const beacon = new THREE.Group();
    beacon.position.set(0, 1.12, 0);
    beacon.userData.noMerge = true;
    const scroll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, 0.5, 10),
      new THREE.MeshStandardMaterial({ color: 0xc2ecfa, emissive: 0x6dc7e6, emissiveIntensity: 0.55, roughness: 0.35 })
    );
    scroll.rotation.z = Math.PI / 2;
    const ribbon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xffe699, emissive: 0xf6c445, emissiveIntensity: 0.62, roughness: 0.35 })
    );
    ribbon.rotation.z = Math.PI / 2;
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({ color: 0xfff4c2, emissive: 0xf6c445, emissiveIntensity: 0.72, roughness: 0.3 })
    );
    star.position.y = 0.32;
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
    group.visible = false;

    this.scene.add(group);
    const id = `blueprint_${shopId}`;
    this.registerInteractive(group, { type: 'blueprint_crate', id, shopId }, interiorBucket);

    return { id, shopId, pos, group, beacon, lid };
  }

  private buildSecretStash3D(
    id: string,
    shopId: ShopId | null,
    label: string,
    pos: THREE.Vector3,
    rewardItems: ItemId[],
    rewardCash: number,
    apocOnly: boolean,
    bucket: THREE.Object3D[]
  ): SecretStash3D {
    const claimed = Boolean(gameStore.getState().claimedStashesToday[id]);
    const group = new THREE.Group();
    group.position.copy(pos);

    const caseMat = mat(shopId === null ? 0x5c8596 : 0x6a7988, 0.55, 0.22);
    const accentColor = shopId === null ? 0x63cfa0 : 0xf6c445;
    const trimMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: claimed ? 0x000000 : accentColor,
      emissiveIntensity: claimed ? 0 : 0.38,
      roughness: 0.4,
      metalness: 0.3,
    });

    const box = new THREE.Mesh(optimizeRoundedBox(0.76, 0.46, 0.56, 1, 0.04), caseMat);
    box.position.y = 0.25;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 0.58), trimMat);
    band.position.y = 0.25;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.08), trimMat);
    lock.position.set(0, 0.34, 0.29);

    const lid = new THREE.Mesh(optimizeRoundedBox(0.8, 0.11, 0.6, 1, 0.03), caseMat);
    lid.position.set(0, 0.51, 0);
    lid.userData.noMerge = true;
    if (claimed) {
      lid.position.set(0, 0.64, -0.18);
      lid.rotation.x = -0.82;
    }

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      new THREE.MeshStandardMaterial({
        color: shopId === null ? 0xd9f7eb : 0xfff2c7,
        emissive: shopId === null ? 0x63cfa0 : 0xf6c445,
        emissiveIntensity: 0.68,
        roughness: 0.32,
      })
    );
    beacon.position.set(0, 1.0, 0);
    beacon.userData.noMerge = true;
    beacon.visible = !claimed && (!apocOnly || this.isApoc);

    group.add(box, band, lock, lid, beacon);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(group);
    // Shop secret stashes hide while roof is closed; street stashes stay always visible!
    if (shopId !== null) {
      group.visible = false;
    }

    this.scene.add(group);
    this.registerInteractive(
      group,
      shopId ? { type: 'secret_stash', id, shopId } : { type: 'secret_stash', id },
      bucket
    );

    return { id, shopId, label, pos, rewardItems, rewardCash, apocOnly, group, lid, beacon };
  }

  /**
   * Builds 1 lightweight Golden Holographic Treasure Clue Stash per entry in CLUE_STASH_POOL.
   * - Matte butter-gold & mahogany supply treasure chest (static parts merged, castShadow = false, 0 PointLights)
   * - Rotating translucent golden beacon cone + floating diamond gem + pulsing ground halo ring
   * - For indoor shop clues (shopId !== null), attaches a lightweight rooftop golden beacon ring/sparkle marker
   *   above that shop's roof while the shop is CLOSED so players spot active clue shops right from the street!
   */
  private buildClueStashes(): void {
    const chestVCMatte = new THREE.MeshLambertMaterial({ vertexColors: true });

    for (let i = 0; i < CLUE_STASH_POOL.length; i++) {
      const def = CLUE_STASH_POOL[i];
      const pos = new THREE.Vector3(def.x, 0, def.z);
      const group = new THREE.Group();
      group.name = `clue_stash_${def.id}`;
      group.position.copy(pos);

      // Static matte mahogany & butter-gold treasure chest (batched to 1 draw call!)
      const chestStatic = new THREE.Group();
      const body = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.76, 0.42, 0.54, 1, 0.05), 0x7d4c2c),
        chestVCMatte
      );
      body.position.y = 0.25;
      const lid = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.8, 0.14, 0.58, 1, 0.04), 0xf5c84c),
        chestVCMatte
      );
      lid.position.y = 0.51;
      const lidCrest = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.68, 0.06, 0.42, 1, 0.025), 0x8f5934),
        chestVCMatte
      );
      lidCrest.position.y = 0.58;
      const strapL = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.09, 0.48, 0.58), 0xf7d265),
        chestVCMatte
      );
      strapL.position.set(-0.23, 0.3, 0);
      const strapR = new THREE.Mesh(
        colorizeGeo(new THREE.BoxGeometry(0.09, 0.48, 0.58), 0xf7d265),
        chestVCMatte
      );
      strapR.position.set(0.23, 0.3, 0);
      const clasp = new THREE.Mesh(
        colorizeGeo(optimizeRoundedBox(0.16, 0.14, 0.08, 1, 0.02), 0xffdf78),
        chestVCMatte
      );
      clasp.position.set(0, 0.42, 0.29);
      chestStatic.add(body, lid, lidCrest, strapL, strapR, clasp);
      chestStatic.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = false;
          o.receiveShadow = true;
        }
      });
      mergeStaticSubtree(chestStatic, { convertToLambert: true });
      group.add(chestStatic);

      // Rotating translucent golden beacon cone/pillar (AdditiveBlending, depthWrite = false, 0 PointLights!)
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xffdc6b,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      coneMat.userData.noDedupe = true;
      const beaconCone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.44, 2.35, 12, 1, true), coneMat);
      beaconCone.position.y = 1.24;
      beaconCone.castShadow = false;
      beaconCone.userData.noMerge = true;

      // Floating rotating golden gem accent inside beacon
      const gemMat = new THREE.MeshStandardMaterial({
        color: 0xfff5c7,
        emissive: 0xf6c445,
        emissiveIntensity: 0.65,
        roughness: 0.28,
      });
      gemMat.userData.noDedupe = true;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), gemMat);
      gem.position.y = 1.12;
      gem.castShadow = false;
      gem.userData.noMerge = true;

      // Pulsing golden ground halo ring
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffd559,
        transparent: true,
        opacity: 0.74,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      haloMat.userData.noDedupe = true;
      const haloRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.72, 24), haloMat);
      haloRing.rotation.x = -Math.PI / 2;
      haloRing.position.y = 0.085;
      haloRing.castShadow = false;
      haloRing.userData.noMerge = true;

      // Generous invisible click hitbox
      const hitBox = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 1.9, 1.15),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      hitBox.position.y = 0.95;
      hitBox.castShadow = false;
      hitBox.userData.noMerge = true;

      group.add(beaconCone, gem, haloRing, hitBox);
      group.visible = false;
      hitBox.visible = false;
      this.scene.add(group);

      const target: DistrictInteractiveTarget = def.shopId
        ? { type: 'clue_stash', id: def.id, shopId: def.shopId }
        : { type: 'clue_stash', id: def.id };
      this.registerInteractive(hitBox, target);

      // Lightweight rooftop golden beacon ring/sparkle marker for shop clues (visible while shop CLOSED!)
      let roofMarker: THREE.Group | null = null;
      let roofCone: THREE.Mesh | null = null;
      let roofRing: THREE.Mesh | null = null;
      let roofSparkle: THREE.Group | null = null;

      if (def.shopId !== null) {
        const shopDef = SHOP_MAP[def.shopId];
        if (shopDef) {
          roofMarker = new THREE.Group();
          roofMarker.name = `clue_roof_marker_${def.id}`;
          roofMarker.position.set(shopDef.centerX, shopDef.wallHeight + 0.78, shopDef.centerZ);
          roofMarker.userData.noMerge = true;

          const rRingMat = new THREE.MeshBasicMaterial({
            color: 0xffd559,
            transparent: true,
            opacity: 0.84,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          rRingMat.userData.noDedupe = true;
          roofRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.24, 24), rRingMat);
          roofRing.rotation.x = -Math.PI / 2;
          roofRing.position.y = 0.12;
          roofRing.castShadow = false;

          const rConeMat = new THREE.MeshBasicMaterial({
            color: 0xffdc6b,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          rConeMat.userData.noDedupe = true;
          roofCone = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.72, 2.35, 12, 1, true), rConeMat);
          roofCone.position.y = 1.28;
          roofCone.castShadow = false;

          roofSparkle = new THREE.Group();
          roofSparkle.position.y = 1.78;
          const rStarMat = new THREE.MeshStandardMaterial({
            color: 0xfff6cf,
            emissive: 0xf6c445,
            emissiveIntensity: 0.72,
            roughness: 0.26,
          });
          rStarMat.userData.noDedupe = true;
          const rMainGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.25, 0), rStarMat);
          rMainGem.castShadow = false;
          const rSubL = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), rStarMat);
          rSubL.position.set(-0.56, 0.08, 0);
          rSubL.castShadow = false;
          const rSubR = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), rStarMat);
          rSubR.position.set(0.56, -0.06, 0);
          rSubR.castShadow = false;
          roofSparkle.add(rMainGem, rSubL, rSubR);

          roofMarker.add(roofRing, roofCone, roofSparkle);
          roofMarker.visible = false;
          this.scene.add(roofMarker);
        }
      }

      this.clueStashes.push({
        def,
        pos,
        group,
        beaconCone,
        gem,
        haloRing,
        hitBox,
        roofMarker,
        roofCone,
        roofRing,
        roofSparkle,
        phase: i * 1.17,
      });
    }
  }

  private syncActiveClueStashes(dt: number, nowSec: number): void {
    this.activeClueIdSet.clear();
    const activeClues = gameStore.getActiveTreasureClues();
    for (let i = 0; i < activeClues.length; i++) {
      this.activeClueIdSet.add(activeClues[i].def.id);
    }

    for (const cs of this.clueStashes) {
      const isActive = this.activeClueIdSet.has(cs.def.id);
      if (cs.def.shopId === null) {
        cs.group.visible = isActive;
        cs.hitBox.visible = isActive;
      } else {
        const shopRt = this.shopMap.get(cs.def.shopId);
        const shopOpen = Boolean(shopRt && shopRt.interiorGroup.visible);
        cs.group.visible = isActive && shopOpen;
        cs.hitBox.visible = isActive && shopOpen;
        if (cs.roofMarker) {
          cs.roofMarker.visible = isActive && !shopOpen;
        }
      }

      if (cs.group.visible && dt > 0) {
        cs.beaconCone.rotation.y += dt * 1.15;
        cs.gem.rotation.y += dt * 2.2;
        cs.gem.position.y = 1.12 + Math.sin(nowSec * 3.4 + cs.phase) * 0.1;
        cs.haloRing.scale.setScalar(0.94 + Math.sin(nowSec * 4.0 + cs.phase) * 0.1);
      }
      if (cs.roofMarker && cs.roofMarker.visible && dt > 0) {
        if (cs.roofCone) cs.roofCone.rotation.y -= dt * 0.95;
        if (cs.roofRing) cs.roofRing.scale.setScalar(0.95 + Math.sin(nowSec * 3.8 + cs.phase) * 0.09);
        if (cs.roofSparkle) {
          cs.roofSparkle.rotation.y += dt * 1.9;
          cs.roofSparkle.position.y = 1.78 + Math.sin(nowSec * 3.2 + cs.phase) * 0.15;
        }
      }
    }
  }

  /**
   * 4 Street Patrol Zombies (2 Main Boulevard well east of Home Gate, 1 Central Cross-Street, 1 East Side Street)
   * + 7 Shop Interior Backroom Zombies (1 per shop, hidden when shop roof is closed!).
   */
  private buildZombies(): void {
    const specs: {
      x: number;
      z: number;
      shopId: ShopId | null;
      axis: 'x' | 'z';
      range: number;
      speed: number;
    }[] = [
      // 4 Street patrol zombies across multi-road Crossroads District
      { x: -4.5, z: 3.9, shopId: null, axis: 'x', range: 3.3, speed: 0.9 },
      { x: 11.8, z: 3.9, shopId: null, axis: 'x', range: 3.4, speed: 0.94 },
      { x: 6.3, z: 1.8, shopId: null, axis: 'z', range: 5.5, speed: 0.92 },
      { x: 16.9, z: 6.2, shopId: null, axis: 'z', range: 5.2, speed: 0.92 },
      // 7 Shop interior backroom zombies (1 in each shop, cleanly aligned to backroom corridors!)
      { x: SHOP_MAP.supermarket.centerX, z: SHOP_MAP.supermarket.centerZ - 1.75, shopId: 'supermarket', axis: 'x', range: 1.25, speed: 0.85 },
      { x: SHOP_MAP.pharmacy.centerX + 1.45, z: SHOP_MAP.pharmacy.centerZ - 1.95, shopId: 'pharmacy', axis: 'x', range: 0.95, speed: 0.84 },
      { x: SHOP_MAP.hardware.centerX + 0.15, z: SHOP_MAP.hardware.centerZ - 1.55, shopId: 'hardware', axis: 'x', range: 1.65, speed: 0.88 },
      { x: SHOP_MAP.outdoor_depot.centerX + 0.4, z: SHOP_MAP.outdoor_depot.centerZ - 1.65, shopId: 'outdoor_depot', axis: 'x', range: 0.95, speed: 0.85 },
      { x: SHOP_MAP.snack_mart.centerX, z: SHOP_MAP.snack_mart.centerZ + 1.55, shopId: 'snack_mart', axis: 'x', range: 1.5, speed: 0.86 },
      { x: SHOP_MAP.pet_cafe.centerX - 0.15, z: SHOP_MAP.pet_cafe.centerZ + 1.55, shopId: 'pet_cafe', axis: 'x', range: 1.35, speed: 0.84 },
      { x: SHOP_MAP.bath_living.centerX, z: SHOP_MAP.bath_living.centerZ + 1.55, shopId: 'bath_living', axis: 'x', range: 1.55, speed: 0.86 },
    ];

    for (const s of specs) {
      const group = createToyZombie();
      group.position.set(s.x, 0.04, s.z);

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
    this.playerGroup.position.set(-11.35, 0.04, HOME_GATE_POS.z);
    this.playerGroup.rotation.y = Math.PI / 2;
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-12.15, 0.04, HOME_GATE_POS.z);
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

  private getShopMainDoorWorld(shop: ShopBuildingDef): { x: number; z: number; inwardZ: number; outwardZ: number; enterYaw: number; exitYaw: number } {
    const x = shop.centerX + shop.doorLocalX;
    if (shop.facing === 'north') {
      const z = shop.centerZ - shop.depth / 2;
      return { x, z, inwardZ: z + 0.68, outwardZ: z - 0.65, enterYaw: 0, exitYaw: Math.PI };
    }
    const z = shop.centerZ + shop.depth / 2;
    return { x, z, inwardZ: z - 0.68, outwardZ: z + 0.65, enterYaw: Math.PI, exitYaw: 0 };
  }

  public handleObjectClick(target: DistrictInteractiveTarget): void {
    if (target.type === 'home_gate') {
      sfx.playOpenFridge();
      this.resetSweepCombo();
      gameEvents.emit('travel-scene', 'SafeHouseScene');
      return;
    }

    if (target.type === 'cableway_dispatch') {
      const dist = Math.hypot(
        this.playerGroup.position.x - CABLEWAY_DISTRICT_POS.x,
        this.playerGroup.position.z - CABLEWAY_DISTRICT_POS.z
      );
      if (this.activeShop !== null) {
        gameStore.notifyToast('走出门店前往西北人行道【🚡 山顶索道装货台】即可装车发往山顶！');
        return;
      }
      if (dist <= 3.0) {
        this.dispatchCablewayCargo();
      } else {
        gameStore.notifyToast('走近西北人行道【🚡 山顶索道装货台】按 [E] 或点击即可装车发往山顶！');
      }
      return;
    }

    if (target.type === 'clue_stash') {
      const cs = this.clueStashes.find((c) => c.def.id === target.id);
      if (!cs) return;
      const isActive = gameStore.getActiveTreasureClues().some((entry) => entry.def.id === cs.def.id);
      if (!isActive) return;
      if (cs.def.shopId !== null && this.activeShop !== cs.def.shopId) {
        gameStore.notifyToast(`走进【${SHOP_MAP[cs.def.shopId].name}】即可开启金色秘宝箱！`);
        return;
      }
      if (cs.def.shopId === null && this.activeShop !== null) {
        gameStore.notifyToast('走出门店前往东南【老街夜市小广场】即可开启金色秘宝箱！');
        return;
      }
      if (this.playerGroup.position.distanceTo(cs.pos) < 3.1) {
        this.claimClueStash(cs);
      } else {
        gameStore.notifyToast(`走近金色秘宝点【${cs.def.title}】按 [E] 或点击即可开启寻宝！`);
      }
      return;
    }

    if (target.type === 'gear_counter') {
      sfx.playOpenFridge();
      gameEvents.emit('open-gear-shop');
      return;
    }

    if (target.type === 'clinic_bed') {
      if (this.activeShop !== 'pharmacy' || !this.clinicStation) {
        gameStore.notifyToast('走进【💊 24H 仁心大药房】西侧急救诊室即可现场包扎处理擦伤！');
        return;
      }
      if (this.playerGroup.position.distanceTo(this.clinicStation.pos) < 3.0) {
        this.useClinicStation();
      } else {
        gameStore.notifyToast('走近西侧【社区诊室急救台】按 [E] 或点击即可现场包扎治疗！');
      }
      return;
    }

    if (target.type === 'breaker_switch') {
      if (this.activeShop !== 'outdoor_depot' || !this.breakerStation) {
        gameStore.notifyToast('走进【⛺ 极光户外能源站】西侧能源测试间即可操作应急配电总闸！');
        return;
      }
      if (this.playerGroup.position.distanceTo(this.breakerStation.pos) < 3.0) {
        this.triggerBreakerSwitch();
      } else {
        gameStore.notifyToast('走近西侧【应急配电总闸】按 [E] 或点击即可合闸开启极地密库！');
      }
      return;
    }

    if (target.type === 'side_door') {
      const sd = this.sideDoors.find((d) => d.def.id === target.id);
      if (sd) {
        this.interactSideDoor(sd);
      }
      return;
    }

    if (target.type === 'secret_stash') {
      const stash = this.secretStashes.find((s) => s.id === target.id);
      if (!stash) return;
      if (stash.shopId !== null && this.activeShop !== stash.shopId) {
        gameStore.notifyToast(`走进【${SHOP_MAP[stash.shopId].name}】即可搜寻店内隐藏暗格！`);
        return;
      }
      if (this.playerGroup.position.distanceTo(stash.pos) < 3.0) {
        this.claimSecretStash(stash);
      } else {
        gameStore.notifyToast(`走近【${stash.label}】按 [E] 或点击即可开启寻宝！`);
      }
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
      const door = this.getShopMainDoorWorld(shop);
      const dist = Math.hypot(this.playerGroup.position.x - door.x, this.playerGroup.position.z - door.z);

      if (dist < 2.65) {
        this.playerGroup.position.set(door.x, 0.04, door.inwardZ);
        this.playerGroup.rotation.y = door.enterYaw;
        this.cartCtrl.group.position.set(door.x, 0.04, door.z + (shop.facing === 'north' ? -0.22 : 0.22));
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
      if (this.activeShop !== crate.shopId) {
        gameStore.notifyToast(`走进【${SHOP_MAP[crate.shopId].name}】后仓即可领取隐藏蓝图！`);
        return;
      }
      if (this.playerGroup.position.distanceTo(crate.pos) < 3.1) {
        this.claimBlueprintCrate(crate);
      } else {
        gameStore.notifyToast('走近后仓金色蓝图箱按 [E] 或点击即可免费领取隐藏装修蓝图！');
      }
      return;
    }

    const aisle = this.aisles.find((a) => a.id === target.id);
    if (!aisle) return;
    if (aisle.stockLeft <= 0) {
      if (
        this.emptyAisleFloatCooldown <= 0 &&
        ((aisle.shopId === null && this.activeShop === null) || aisle.shopId === this.activeShop)
      ) {
        this.emptyAisleFloatCooldown = 1.8;
        this.onFloatMsg(aisle.pos.clone().add(new THREE.Vector3(0, 2.05, 0)), '已空', '#d6e2ec');
      }
      return;
    }
    if (aisle.shopId !== null && this.activeShop !== aisle.shopId) {
      const shop = SHOP_MAP[aisle.shopId];
      gameStore.notifyToast(`推车走进【${shop.name}】大门即可自动掀开屋顶入内搜刮！`);
      return;
    }
    if (aisle.shopId === null && this.activeShop !== null) {
      gameStore.notifyToast('走出门店前往东南【夜市小广场】即可扫荡露天摊位！');
      return;
    }
    if (this.playerGroup.position.distanceTo(aisle.pos) < 3.45) {
      this.sweepAisle(aisle);
    } else {
      gameStore.notifyToast(`走近【${aisle.label}】按 [E] 或点击，就能连扫装车！`);
    }
  }

  private useClinicStation(): void {
    const res = gameStore.usePharmacyClinic();
    if (res.ok) {
      sfx.playHeal();
      this.syncGearVisual();
      if (this.clinicStation) {
        this.onFloatMsg(
          this.clinicStation.pos.clone().add(new THREE.Vector3(0, 1.55, 0)),
          res.healedScrape ? '🩹 轻度擦伤痊愈！' : '💊 维C补给 幸福+4%',
          '#7df5bd'
        );
      }
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerBreakerSwitch(): void {
    if (!this.isApoc) {
      gameStore.notifyToast('⚡ 灾前商铺供电正常，末日 Day 1 后拉下此应急配电闸即可解锁极地储备密库！');
      return;
    }
    const res = gameStore.flipShopBreaker('outdoor_depot');
    if (res.ok && this.breakerStation) {
      sfx.playElectricZap();
      this.spawnShockwaveRing(this.breakerStation.pos, 2.2, 0x4de4ff, 0.42);
      this.breakerStation.leverPivot.rotation.x = -0.55;
      this.breakerStation.bulbMat.color.setHex(0x99e8c3);
      this.breakerStation.bulbMat.emissive.setHex(0x63cfa0);
      (this.breakerStation.ring.material as THREE.MeshBasicMaterial).color.setHex(0x63cfa0);
      this.onFloatMsg(
        this.breakerStation.pos.clone().add(new THREE.Vector3(0, 1.75, 0)),
        '⚡ 供电恢复！密库电子门已开',
        '#7ef2ff'
      );
    }
    gameStore.notifyToast(res.msg);
  }

  private interactSideDoor(sd: SideDoor3D): void {
    const passable = this.isSideDoorPassable(sd.def);
    const dist = this.playerGroup.position.distanceTo(sd.pos);

    if (passable) {
      if (dist < 2.45) {
        const isWest = sd.def.wall === 'west';
        const insideShop = this.activeShop === sd.shopId;
        const targetX = insideShop
          ? sd.pos.x + (isWest ? -0.68 : 0.68)
          : sd.pos.x + (isWest ? 0.68 : -0.68);
        this.playerGroup.position.set(targetX, 0.04, sd.pos.z);
        this.playerGroup.rotation.y = targetX > sd.pos.x ? Math.PI / 2 : -Math.PI / 2;
        this.cartCtrl.group.position.set(sd.pos.x, 0.04, sd.pos.z);
        sfx.playOpenFridge();
        this.syncPlayerLocation();
      } else {
        gameStore.notifyToast(`【${sd.def.label}】已开启，直接推车穿行即可抄近道！`);
      }
      return;
    }

    if (this.activeShop !== sd.shopId) {
      gameStore.notifyToast(`🔒 【${sd.def.label}】从室内插上了门栓！请从正门进店绕到后仓内侧拔开插销！`);
      return;
    }

    if (dist > 2.65) {
      gameStore.notifyToast(`走近【${sd.def.label}】按 [E] 或点击即可拔开插销打通巷道捷径！`);
      return;
    }

    const res = gameStore.unlockShopSideDoor(sd.def.id, sd.def.label);
    if (res.ok) {
      sfx.playOpenFridge();
      sfx.playFullChime();
      sd.latchMat.color.setHex(0x8fe0b8);
      sd.latchMat.emissive.setHex(0x63cfa0);
      (sd.insideRing.material as THREE.MeshBasicMaterial).color.setHex(0x63cfa0);
      this.onFloatMsg(sd.pos.clone().add(new THREE.Vector3(0, 1.65, 0)), '🔓 侧门捷径打通！', '#7df5bd');
    }
    gameStore.notifyToast(res.msg);
  }

  private claimSecretStash(stash: SecretStash3D): void {
    if (stash.apocOnly && !this.isApoc) {
      gameStore.notifyToast('🔒 后仓隐藏暗格需在末日 Day 1 后推开后仓门开启！');
      return;
    }
    const res = gameStore.claimDistrictStash(stash.id, stash.label, stash.rewardItems, stash.rewardCash);
    if (res.ok) {
      sfx.playPickup();
      sfx.playFullChime();
      stash.beacon.visible = false;
      stash.lid.position.set(0, 0.64, -0.18);
      stash.lid.rotation.x = -0.82;
      this.syncCartVisual();
      const itemText = res.awardedItem ? ` + ${ITEM_MAP[res.awardedItem]?.name ?? ''}` : '';
      this.onFloatMsg(
        stash.pos.clone().add(new THREE.Vector3(0, 1.6, 0)),
        `🔍 +¥${res.cash}${itemText}`,
        '#ffe57a'
      );
    }
    gameStore.notifyToast(res.msg);
  }

  private dispatchCablewayCargo(): void {
    const cartBefore = gameStore.getCartCount();
    const statusBefore = gameStore.getCablewayStatus();
    const res = gameStore.dispatchCartViaCableway();
    const dockPos = new THREE.Vector3(CABLEWAY_DISTRICT_POS.x, 0, CABLEWAY_DISTRICT_POS.z);

    if (!res.ok) {
      const floatText =
        cartBefore <= 0
          ? '先搜刮物资再发索道！'
          : statusBefore.boxesCount >= statusBefore.maxBoxes
            ? '山顶索道仓已满，请先回山顶卸货！'
            : res.message;
      this.onFloatMsg(
        dockPos.clone().add(new THREE.Vector3(0, 2.05, 0)),
        floatText,
        cartBefore <= 0 ? '#ffe57a' : '#ffb067'
      );
      gameStore.notifyToast(res.message || floatText);
      return;
    }

    sfx.playElevatorHum();
    sfx.playTreasureDiscover();
    this.syncCartVisual();
    this.spawnShockwaveRing(dockPos, 1.85, 0xf6c445, 0.46);
    this.onFloatMsg(
      dockPos.clone().add(new THREE.Vector3(0, 2.15, 0)),
      `🚡 装车发往山顶！(+${res.dispatchedItems}件 → 第${res.boxCount}箱)`,
      '#ffe57a'
    );
    gameEvents.emit('cableway-dispatched', { boxCount: res.boxCount, itemCount: res.dispatchedItems });

    // Trigger 3.2-second Loaded Uphill Cableway Launch Animation!
    this.cableDispatchTimer = this.cableDispatchDuration;
    if (this.cableCarCargoMesh) {
      this.cableCarCargoMesh.visible = true;
    }
  }

  private claimClueStash(cs: ClueStash3D): void {
    const res = gameStore.claimClueStash(cs.def.id);
    if (!res.ok) {
      if (res.message) gameStore.notifyToast(res.message);
      return;
    }

    sfx.playTreasureDiscover();
    this.activeClueIdSet.delete(cs.def.id);
    cs.group.visible = false;
    cs.hitBox.visible = false;
    if (cs.roofMarker) {
      cs.roofMarker.visible = false;
    }

    this.sweepCombo += 1;
    this.sweepComboTimer = this.getComboWindowSec();
    this.cartBounceTimer = 0.26;
    sfx.playFeverCombo(this.sweepCombo);

    let bonusText: string | undefined;
    if (this.sweepCombo >= 3 && this.sweepCombo % 3 === 0) {
      const bonusCandidate = cs.def.rewardItems[0];
      if (bonusCandidate && gameStore.grantBonusLootItem(bonusCandidate)) {
        this.spawnFlyingCartItem(bonusCandidate, cs.pos);
        bonusText = `🔥 FEVER ×${this.sweepCombo} 白嫖加赠 +1！`;
        this.onFloatMsg(cs.pos.clone().add(new THREE.Vector3(0, 2.25, 0)), bonusText, '#ffb067');
      }
    }

    this.syncCartVisual();
    this.spawnShockwaveRing(cs.pos, 2.05, 0xffd559, 0.46);

    const rewardSummary =
      res.rewardSummary ??
      `+¥${res.rewardCash}${res.addedItems.length > 0 ? ` +${res.addedItems.length}件稀有物资` : ''}`;
    this.onFloatMsg(
      cs.pos.clone().add(new THREE.Vector3(0, 1.75, 0)),
      `🗺️ 秘宝到手！+¥${res.rewardCash}${res.addedItems.length > 0 ? ` +${res.addedItems.length}件` : ''}`,
      '#ffe57a'
    );
    gameEvents.emit('sweep-combo', {
      count: this.sweepCombo,
      fever: this.sweepCombo >= 3,
      bonusText,
    });
    gameEvents.emit('clue-claimed', {
      stashId: cs.def.id,
      title: cs.def.title,
      rewardSummary,
    });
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
      crate.lid.position.set(0, 0.72, -0.22);
      crate.lid.rotation.x = -0.82;
      this.onFloatMsg(
        crate.pos.clone().add(new THREE.Vector3(0, 1.85, 0)),
        res.decorId ? '🎁 解锁稀有家装蓝图！' : '🎁 获赠装潢建材包！',
        '#ffe57a'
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
      if (this.emptyAisleFloatCooldown <= 0) {
        this.emptyAisleFloatCooldown = 1.8;
        this.onFloatMsg(aisle.pos.clone().add(new THREE.Vector3(0, 2.05, 0)), '已空', '#d6e2ec');
      }
      return;
    }

    const buff = gameStore.getEstatePantryStatus().buff;
    const buffExtraSweep = buff?.active ? buff.extraSweep : 0;
    const projectedCombo = this.sweepCombo + 1;
    const feverExtraSweep = projectedCombo >= 3 ? 1 : 0;
    const sweepCount = Math.min(2 + buffExtraSweep + feverExtraSweep, aisle.stockLeft);

    let grabbed = 0;
    let lastGrabbedItemId: ItemId | null = null;
    const grabbedCounts = new Map<ItemId, { qty: number; cost: number }>();
    const discoveredNames: string[] = [];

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
      lastGrabbedItemId = itemId;
      aisle.stockLeft -= 1;
      gameStore.setShopShelfStock(aisle.id, aisle.stockLeft);

      const entry = grabbedCounts.get(itemId);
      if (entry) {
        entry.qty += 1;
        entry.cost += cost;
      } else {
        grabbedCounts.set(itemId, { qty: 1, cost });
      }

      this.spawnFlyingCartItem(itemId, aisle.pos);

      if (res.newlyDiscovered) {
        discoveredNames.push(def.name);
      }
    }

    if (grabbed > 0) {
      this.sweepCombo += 1;
      this.sweepComboTimer = this.getComboWindowSec();
      this.cartBounceTimer = 0.26;
      aisle.bouncePhase = 1.0;

      sfx.playFeverCombo(this.sweepCombo);

      let floatRow = 0;
      const lootColor = this.isApoc ? '#7df5bd' : '#ffe57a';
      for (const [itemId, info] of grabbedCounts.entries()) {
        const def = ITEM_MAP[itemId];
        const costTag = this.isApoc ? '零元购!' : `-¥${info.cost}`;
        this.onFloatMsg(
          aisle.pos.clone().add(new THREE.Vector3(0, 2.1 + floatRow * 0.4, 0)),
          `+${info.qty} ${def.name} (${costTag})`,
          lootColor
        );
        floatRow += 1;
      }

      let bonusText: string | undefined;
      const bonusCandidate = lastGrabbedItemId ?? aisle.items[0];

      // FEVER every 3rd hit: award 1 FREE bonus supply item from this aisle!
      if (this.sweepCombo >= 3 && this.sweepCombo % 3 === 0 && bonusCandidate) {
        if (gameStore.grantBonusLootItem(bonusCandidate)) {
          this.spawnFlyingCartItem(bonusCandidate, aisle.pos);
          bonusText = `🔥 FEVER ×${this.sweepCombo} 白嫖加赠 +1！`;
          this.onFloatMsg(
            aisle.pos.clone().add(new THREE.Vector3(0, 2.1 + floatRow * 0.4, 0)),
            bonusText,
            '#ffb067'
          );
          floatRow += 1;
        }
      } else if (this.sweepCombo >= 3) {
        this.onFloatMsg(
          aisle.pos.clone().add(new THREE.Vector3(0, 2.1 + floatRow * 0.4, 0)),
          `🔥 FEVER ×${this.sweepCombo} 连扫加成！`,
          '#ffb067'
        );
        floatRow += 1;
      }

      // Estate Feast Expedition Buff: bonusLootChance for 1 FREE bonus matching item without extra cash!
      if (buff?.active && buff.bonusLootChance > 0 && bonusCandidate && Math.random() < buff.bonusLootChance) {
        if (gameStore.grantBonusLootItem(bonusCandidate)) {
          this.spawnFlyingCartItem(bonusCandidate, aisle.pos);
          const feastPopup = '🍲 盛宴顺手加赠 +1！';
          bonusText = bonusText ? `${bonusText} · 🍲+1` : feastPopup;
          this.onFloatMsg(
            aisle.pos.clone().add(new THREE.Vector3(0, 2.1 + floatRow * 0.4, 0)),
            feastPopup,
            '#ffe57a'
          );
          floatRow += 1;
        }
      }

      if (discoveredNames.length > 0) {
        sfx.playFullChime();
        const uniqueNames = Array.from(new Set(discoveredNames));
        gameStore.notifyToast(`📖 解锁新 3D 物资图鉴：【${uniqueNames.join(' / ')}】！`);
      }

      this.refreshAisle3DGoods(aisle);
      this.syncCartVisual();
      if (aisle.stockLeft <= 0) {
        sfx.playFullChime();
        this.onFloatMsg(
          aisle.pos.clone().add(new THREE.Vector3(0, 2.1 + floatRow * 0.4, 0)),
          '✓ 整排货架扫空！',
          '#7df5bd'
        );
      }

      gameEvents.emit('sweep-combo', {
        count: this.sweepCombo,
        fever: this.sweepCombo >= 3,
        bonusText,
      });
    }
  }

  private spawnCombatVfx(
    mesh: THREE.Object3D,
    vfxMat: THREE.MeshBasicMaterial,
    duration: number,
    startScale: number,
    endScale: number
  ): void {
    this.scene.add(mesh);
    this.combatVfx.push({
      mesh,
      mat: vfxMat,
      elapsed: 0,
      duration,
      startScale,
      endScale,
      baseOpacity: vfxMat.opacity,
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
      this.onFloatMsg(pack.pos.clone().add(new THREE.Vector3(0, 1.15, 0)), `✓ 捡回 ${def?.name ?? '物资'}`, '#7df5bd');
    }
  }

  private findSafeLandingSpot(origin: THREE.Vector3, desired: THREE.Vector3): THREE.Vector3 {
    const clamped = desired.clone();
    const currentShop = this.activeShop;
    if (currentShop) {
      const s = SHOP_MAP[currentShop];
      clamped.x = THREE.MathUtils.clamp(clamped.x, s.centerX - s.width / 2 + 0.55, s.centerX + s.width / 2 - 0.55);
      clamped.z = THREE.MathUtils.clamp(clamped.z, s.centerZ - s.depth / 2 + 0.55, s.centerZ + s.depth / 2 - 0.55);
    } else {
      clamped.x = THREE.MathUtils.clamp(clamped.x, -12.4, 24.2);
      clamped.z = THREE.MathUtils.clamp(clamped.z, -7.1, 15.2);
    }
    clamped.y = 0.08;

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

      const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      if (dist > 0.95 && dot < minCos) continue;

      hitZombies.push(z);
      this.applyZombieDamage(z, weapon.damage, weapon.stunSec, weapon.knockback, playerPos, weapon.id === 'shock_baton');
    }

    if (hitZombies.length > 0) {
      sfx.playZombieHit(weapon.id === 'shock_baton');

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
        '#7df5bd'
      );
      gameStore.notifyToast(reward.message);
    } else {
      const label = isElectric ? `⚡ 电击 -${damage} (晕${stunSec.toFixed(1)}s)` : `BONK! -${damage} (晕${stunSec.toFixed(1)}s)`;
      this.onFloatMsg(
        z.group.position.clone().add(new THREE.Vector3(0, 1.65, 0)),
        label,
        isElectric ? '#78f6ff' : '#ffe57a'
      );
    }
  }

  private clampZombiePos(z: PatrolZombie3D, pos: THREE.Vector3): void {
    const curX = z.group.position.x;
    const curZ = z.group.position.z;

    if (z.shopId === null) {
      // Keep street zombies east of Home Gate checkpoint safety zone and strictly on multi-road walkable corridors!
      pos.x = THREE.MathUtils.clamp(pos.x, -9.6, 24.2);
      pos.z = THREE.MathUtils.clamp(pos.z, -7.1, 15.2);
      if (!this.isWalkableOutside(pos.x, pos.z)) {
        if (this.isWalkableOutside(pos.x, curZ)) {
          pos.z = curZ;
        } else if (this.isWalkableOutside(curX, pos.z)) {
          pos.x = curX;
        } else {
          pos.x = curX;
          pos.z = curZ;
        }
      }
      return;
    }

    const s = SHOP_MAP[z.shopId];
    pos.x = THREE.MathUtils.clamp(pos.x, s.centerX - s.width / 2 + 0.52, s.centerX + s.width / 2 - 0.52);
    pos.z = THREE.MathUtils.clamp(pos.z, s.centerZ - s.depth / 2 + 0.52, s.centerZ + s.depth / 2 - 0.52);

    const blocked = (tx: number, tz: number) =>
      this.hitsInternalWall(s, tx, tz) || this.hitsShopProp(z.shopId!, tx, tz);

    if (blocked(pos.x, pos.z)) {
      if (!blocked(pos.x, curZ)) {
        pos.z = curZ;
      } else if (!blocked(curX, pos.z)) {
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
    if (chipId === 'lbl_cableway_dispatch') {
      this.handleObjectClick({ type: 'cableway_dispatch', id: 'cableway_dispatch' });
      return true;
    }
    if (chipId.startsWith('lbl_clue_roof_')) {
      const stashId = chipId.slice('lbl_clue_roof_'.length);
      const cs = this.clueStashes.find((c) => c.def.id === stashId);
      if (cs && cs.def.shopId) {
        const shop = SHOP_MAP[cs.def.shopId];
        if (shop) {
          const door = this.getShopMainDoorWorld(shop);
          const dist = Math.hypot(this.playerGroup.position.x - door.x, this.playerGroup.position.z - door.z);
          if (dist < 2.65) {
            this.handleObjectClick({ type: 'shop_door', id: `door_${shop.id}`, shopId: shop.id });
          } else {
            gameStore.notifyToast(`🗺️ 【${shop.name}】内藏秘宝【${cs.def.title}】：${cs.def.hint}`);
          }
          return true;
        }
      }
      return false;
    }
    if (chipId.startsWith('lbl_clue_')) {
      const stashId = chipId.slice('lbl_clue_'.length);
      const cs = this.clueStashes.find((c) => c.def.id === stashId);
      if (cs) {
        this.handleObjectClick(
          cs.def.shopId
            ? { type: 'clue_stash', id: cs.def.id, shopId: cs.def.shopId }
            : { type: 'clue_stash', id: cs.def.id }
        );
        return true;
      }
      return false;
    }
    if (chipId === 'lbl_plaza_landmark') {
      gameStore.notifyToast('🏮 沿主干道或东侧辅道向东南即可逛【老街夜市小广场】露天摊位与应急补给箱！');
      return true;
    }
    if (chipId === 'lbl_gear_counter') {
      this.handleObjectClick({ type: 'gear_counter', id: 'gear_counter', shopId: 'hardware' });
      return true;
    }
    if (chipId === 'lbl_clinic_bed' && this.clinicStation) {
      this.handleObjectClick({ type: 'clinic_bed', id: this.clinicStation.id, shopId: 'pharmacy' });
      return true;
    }
    if (chipId === 'lbl_breaker_switch' && this.breakerStation) {
      this.handleObjectClick({ type: 'breaker_switch', id: this.breakerStation.id, shopId: 'outdoor_depot' });
      return true;
    }
    if (chipId === 'lbl_shop_exit' && this.activeShop) {
      const shop = SHOP_MAP[this.activeShop];
      const door = this.getShopMainDoorWorld(shop);
      this.playerGroup.position.set(door.x, 0.04, door.outwardZ);
      this.playerGroup.rotation.y = door.exitYaw;
      this.cartCtrl.group.position.set(door.x, 0.04, door.z + (shop.facing === 'north' ? 0.16 : -0.16));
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
      const sd = this.sideDoors.find((d) => d.def.id === targetId);
      if (sd) {
        this.handleObjectClick({ type: 'side_door', id: sd.def.id, shopId: sd.shopId });
        return true;
      }
      const stash = this.secretStashes.find((s) => s.id === targetId);
      if (stash) {
        this.handleObjectClick(
          stash.shopId ? { type: 'secret_stash', id: stash.id, shopId: stash.shopId } : { type: 'secret_stash', id: stash.id }
        );
        return true;
      }
      const crate = this.blueprintCrates.find((c) => c.id === targetId);
      if (crate) {
        this.handleObjectClick({ type: 'blueprint_crate', id: crate.id, shopId: crate.shopId });
        return true;
      }
      const aisle = this.aisles.find((a) => a.id === targetId);
      if (aisle) {
        this.handleObjectClick(
          aisle.shopId ? { type: 'aisle', id: aisle.id, shopId: aisle.shopId } : { type: 'aisle', id: aisle.id }
        );
        return true;
      }
    }
    return false;
  }

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [];
    const p = this.playerGroup.position;

    for (const pack of this.droppedPacks) {
      const def = ITEM_MAP[pack.itemId];
      labels.push({
        id: `lbl_${pack.id}`,
        position: pack.pos.clone().add(new THREE.Vector3(0, 1.05, 0)),
        text: `🎁 捡回 ${def?.name ?? '物资'}`,
        compactText: `🎁 ${def?.name ?? '掉落'}`,
        priority: 92,
        className: 'chip-door',
        clickable: true,
      });
    }

    // 1. Outside on the Crossroads Commercial Street / Night-Market Plaza
    if (this.activeShop === null) {
      labels.push({
        id: 'lbl_home_gate',
        position: new THREE.Vector3(HOME_GATE_POS.x - 0.35, 3.08, HOME_GATE_POS.z),
        text: '⛰️ 返回山顶安全屋 [E]',
        compactText: '⛰️ 回安全屋',
        priority: 74,
        className: 'chip-full',
        clickable: true,
      });

      const cartCount = gameStore.getCartCount();
      const cw = gameStore.getCablewayStatus();
      labels.push({
        id: 'lbl_cableway_dispatch',
        position: new THREE.Vector3(CABLEWAY_DISTRICT_POS.x, 2.35, CABLEWAY_DISTRICT_POS.z),
        text:
          cartCount > 0
            ? `🚡 索道发往山顶 [E] (${cartCount}件)`
            : `🚡 山顶索道装货台 (${cw.boxesCount}/${cw.maxBoxes}箱)`,
        compactText: cartCount > 0 ? `🚡 发索道(${cartCount})` : `🚡 索道(${cw.boxesCount}/${cw.maxBoxes})`,
        priority: cartCount > 0 ? 88 : 56,
        className: cartCount > 0 ? 'chip-door' : cw.boxesCount > 0 ? 'chip-full' : 'chip-ice',
        clickable: true,
      });

      for (const cs of this.clueStashes) {
        if (!this.activeClueIdSet.has(cs.def.id)) continue;
        if (cs.def.shopId === null) {
          labels.push({
            id: `lbl_clue_${cs.def.id}`,
            position: cs.pos.clone().add(new THREE.Vector3(0, 1.85, 0)),
            text: '🗺️ 秘宝点 [E]',
            compactText: '🗺️ 秘宝 [E]',
            priority: 94,
            className: 'chip-door',
            clickable: true,
          });
        } else {
          const shopDef = SHOP_MAP[cs.def.shopId];
          if (shopDef) {
            labels.push({
              id: `lbl_clue_roof_${cs.def.id}`,
              position: new THREE.Vector3(shopDef.centerX, shopDef.wallHeight + 2.45, shopDef.centerZ),
              text: '🗺️ 线索秘宝在店内',
              compactText: '🗺️ 秘宝',
              priority: 94,
              className: 'chip-door',
              clickable: true,
            });
          }
        }
      }

      for (const shop of SHOP_BUILDINGS) {
        const isSouth = shop.facing === 'north';
        const suffix =
          shop.id === 'hardware'
            ? ' · 装备铺'
            : shop.id === 'pharmacy'
              ? ' · 诊室'
              : shop.id === 'outdoor_depot'
                ? ' · 配电密库'
                : '';
        labels.push({
          id: `lbl_shop_${shop.id}`,
          position: new THREE.Vector3(
            shop.centerX,
            shop.wallHeight + 1.18,
            shop.centerZ + (isSouth ? shop.depth * 0.42 : shop.depth * 0.34)
          ),
          text: `${shop.icon} ${shop.shortName}${suffix}`,
          compactText: `${shop.icon} ${shop.shortName}`,
          priority: 44,
          className:
            shop.id === 'pharmacy'
              ? 'chip-full'
              : shop.id === 'hardware' || shop.id === 'outdoor_depot'
                ? 'chip-door'
                : undefined,
          clickable: true,
        });
      }

      // Open-Air Plaza Stalls (show individual stall chips when near plaza, otherwise single Plaza landmark!)
      const nearPlaza = p.x > 14.5 && p.z > 4.2;
      if (!nearPlaza) {
        labels.push({
          id: 'lbl_plaza_landmark',
          position: new THREE.Vector3(21.4, 3.35, 10.8),
          text: '🏮 夜市小广场 · 露天摊',
          compactText: '🏮 夜市广场',
          priority: 44,
          className: 'chip-door',
          clickable: true,
        });
      } else {
        for (const a of this.aisles) {
          if (a.shopId !== null) continue;
          const empty = a.stockLeft <= 0;
          labels.push({
            id: `lbl_${a.id}`,
            position: a.pos.clone().add(new THREE.Vector3(0, 2.7, 0)),
            text: empty ? `${a.label} [已空]` : `🏮 ${a.label} (${a.stockLeft})`,
            compactText: empty ? '已空' : `🏮 ${a.label}(${a.stockLeft})`,
            priority: empty ? 14 : 74,
            className: empty ? undefined : 'chip-door',
            clickable: true,
          });
        }
      }

      // Street Stashes when nearby
      for (const st of this.secretStashes) {
        if (st.shopId !== null) continue;
        if (p.distanceTo(st.pos) < 8.8) {
          const claimed = Boolean(gameStore.getState().claimedStashesToday[st.id]);
          labels.push({
            id: `lbl_${st.id}`,
            position: st.pos.clone().add(new THREE.Vector3(0, 1.45, 0)),
            text: claimed ? `✓ ${st.label} (已搜)` : `🔍 ${st.label} [E]`,
            compactText: claimed ? '✓ 已搜' : '🔍 暗格 [E]',
            priority: claimed ? 16 : 76,
            className: claimed ? undefined : 'chip-ice',
            clickable: true,
          });
        }
      }

      return labels;
    }

    // 2. Inside an active physical shop
    const shop = SHOP_MAP[this.activeShop];
    const door = this.getShopMainDoorWorld(shop);
    labels.push({
      id: 'lbl_shop_exit',
      position: new THREE.Vector3(door.x, 1.25, door.z + (shop.facing === 'north' ? -0.18 : 0.18)),
      text: '🚪 走出门店回到商业街',
      compactText: '🚪 走出门店',
      priority: 72,
      className: 'chip-full',
      clickable: true,
    });

    if (this.activeShop === 'hardware') {
      labels.push({
        id: 'lbl_gear_counter',
        position: this.gearCounterPos.clone().add(new THREE.Vector3(0, 2.05, 0)),
        text: '🛠️ 防身装备铺 [E/G]',
        compactText: '🛠️ 装备铺',
        priority: 82,
        className: 'chip-door',
        clickable: true,
      });
    } else if (this.activeShop === 'pharmacy' && this.clinicStation) {
      const scraped = gameStore.getState().scraped;
      const used = gameStore.getState().clinicUsedToday;
      labels.push({
        id: 'lbl_clinic_bed',
        position: this.clinicStation.pos.clone().add(new THREE.Vector3(0, 1.75, 0)),
        text: scraped ? '🩹 急救诊室清创包扎 [E]' : used ? '✓ 社区诊室 (今日已检)' : '💊 社区急救诊室 [E]',
        compactText: scraped ? '🩹 清创包扎' : used ? '✓ 已检' : '💊 急救诊室',
        priority: scraped ? 82 : !used ? 76 : 26,
        className: scraped || !used ? 'chip-full' : undefined,
        clickable: true,
      });
    } else if (this.activeShop === 'outdoor_depot' && this.breakerStation) {
      const flipped = Boolean(gameStore.getState().flippedBreakersToday.outdoor_depot);
      labels.push({
        id: 'lbl_breaker_switch',
        position: this.breakerStation.pos.clone().add(new THREE.Vector3(0, 1.9, 0)),
        text: !this.isApoc
          ? '🔒 应急配电闸 (灾后启用)'
          : flipped
            ? '✅ 密库配电闸已合闸'
            : '⚡ 拉下配电总闸开密库 [E]',
        compactText: !this.isApoc ? '🔒 配电闸' : flipped ? '✅ 已合闸' : '⚡ 配电闸 [E]',
        priority: !this.isApoc ? 24 : flipped ? 28 : 82,
        className: this.isApoc && !flipped ? 'chip-door' : flipped ? 'chip-full' : undefined,
        clickable: true,
      });
    }

    for (const a of this.aisles) {
      if (a.shopId !== this.activeShop) continue;
      const locked = Boolean(a.backroomOnly && !this.isApoc);
      const empty = a.stockLeft <= 0;
      const near = p.distanceTo(a.pos) < 3.0;
      labels.push({
        id: `lbl_${a.id}`,
        position: a.pos.clone().add(new THREE.Vector3(0, 2.15, 0)),
        text: locked
          ? `🔒 ${a.label} (灾后开放)`
          : empty
            ? `${a.label} [已空]`
            : `${a.label} (${a.stockLeft})`,
        compactText: locked ? '🔒 后仓' : empty ? '已空' : `${a.label}(${a.stockLeft})`,
        priority: locked ? 24 : empty ? 14 : near ? 78 : 72,
        className: locked
          ? undefined
          : !empty && (this.isApoc || a.kind === 'med')
            ? 'chip-full'
            : !empty && a.kind === 'freezer'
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
        position: c.pos.clone().add(new THREE.Vector3(0, 1.88, 0)),
        text: !this.isApoc
          ? '🔒 稀有蓝图箱 (灾后后仓开放)'
          : claimed
            ? '✓ 今日装修蓝图已领'
            : '🎁 稀有家装蓝图箱 [E]',
        compactText: !this.isApoc ? '🔒 蓝图箱' : claimed ? '✓ 蓝图' : '🎁 蓝图箱 [E]',
        priority: !this.isApoc ? 24 : claimed ? 18 : 82,
        className: this.isApoc && !claimed ? 'chip-door' : undefined,
        clickable: true,
      });
    }

    for (const st of this.secretStashes) {
      if (st.shopId !== this.activeShop) continue;
      const claimed = Boolean(gameStore.getState().claimedStashesToday[st.id]);
      const locked = Boolean(st.apocOnly && !this.isApoc);
      labels.push({
        id: `lbl_${st.id}`,
        position: st.pos.clone().add(new THREE.Vector3(0, 1.5, 0)),
        text: locked
          ? `🔒 ${st.label} (灾后开放)`
          : claimed
            ? `✓ ${st.label} (已搜)`
            : `🔍 ${st.label} [E]`,
        compactText: locked ? '🔒 暗格' : claimed ? '✓ 已搜' : '🔍 暗格 [E]',
        priority: locked ? 24 : claimed ? 18 : 78,
        className: !claimed && !locked ? 'chip-ice' : undefined,
        clickable: true,
      });
    }

    for (const cs of this.clueStashes) {
      if (cs.def.shopId !== this.activeShop || !this.activeClueIdSet.has(cs.def.id)) continue;
      labels.push({
        id: `lbl_clue_${cs.def.id}`,
        position: cs.pos.clone().add(new THREE.Vector3(0, 1.85, 0)),
        text: '🗺️ 秘宝点 [E]',
        compactText: '🗺️ 秘宝 [E]',
        priority: 94,
        className: 'chip-door',
        clickable: true,
      });
    }

    for (const sd of this.sideDoors) {
      if (sd.shopId !== this.activeShop) continue;
      const passable = this.isSideDoorPassable(sd.def);
      const lockedPreApoc = !this.isApoc && !passable;
      labels.push({
        id: `lbl_${sd.def.id}`,
        position: sd.pos.clone().add(new THREE.Vector3(0, 1.75, 0)),
        text: passable ? `🚪 ${sd.def.label} (可穿行)` : `🔓 解锁${sd.def.label} [E]`,
        compactText: passable ? '🚪 侧门' : lockedPreApoc ? '🔒 侧门' : '🔓 侧门',
        priority: lockedPreApoc ? 24 : passable ? 64 : 74,
        className: passable ? 'chip-full' : 'chip-door',
        clickable: true,
      });
    }

    return labels;
  }

  private hitsStreetProp(x: number, z: number): boolean {
    const pad = 0.24;
    // Lower Cableway Loading Dock plinth footprint (keeps south sidewalk & east approach 100% open!)
    if (
      x >= CABLEWAY_DISTRICT_POS.x - 0.85 &&
      x <= CABLEWAY_DISTRICT_POS.x + 0.58 &&
      z >= CABLEWAY_DISTRICT_POS.z - 0.56 &&
      z <= CABLEWAY_DISTRICT_POS.z + 0.44
    ) {
      return true;
    }
    for (const a of this.aisles) {
      if (a.shopId !== null) continue;
      if (Math.abs(x - a.pos.x) < a.halfW + pad && Math.abs(z - a.pos.z) < a.halfD + pad) {
        return true;
      }
    }
    for (const st of this.secretStashes) {
      if (st.shopId !== null) continue;
      if (Math.abs(x - st.pos.x) < 0.5 && Math.abs(z - st.pos.z) < 0.44) {
        return true;
      }
    }
    return false;
  }

  private isWalkableOutside(x: number, z: number): boolean {
    const inBoulevard = z >= DISTRICT_ROADS.boulevardMinZ + 0.14 && z <= DISTRICT_ROADS.boulevardMaxZ - 0.14 && x >= -12.85 && x <= 24.35;
    const inCrossStreet = x >= DISTRICT_ROADS.crossStreetMinX + 0.24 && x <= DISTRICT_ROADS.crossStreetMaxX - 0.24 && z >= -7.35 && z <= 15.35;
    const inEastStreet = x >= DISTRICT_ROADS.eastStreetMinX + 0.24 && x <= DISTRICT_ROADS.eastStreetMaxX - 0.24 && z >= -7.35 && z <= 15.35;
    const inWestAlley = x >= DISTRICT_ROADS.westAlleyMinX + 0.18 && x <= DISTRICT_ROADS.westAlleyMaxX - 0.18 && z >= -7.0 && z <= 14.4;
    const inSouthPromenade = x >= DISTRICT_ROADS.crossStreetMinX + 0.24 && x <= 24.35 && z >= DISTRICT_ROADS.southPromenadeMinZ + 0.16 && z <= DISTRICT_ROADS.southPromenadeMaxZ - 0.14;
    const inPlaza = x >= DISTRICT_ROADS.plazaMinX - 0.25 && x <= DISTRICT_ROADS.plazaMaxX - 0.25 && z >= DISTRICT_ROADS.plazaMinZ - 0.18 && z <= DISTRICT_ROADS.plazaMaxZ + 0.25;

    if (!inBoulevard && !inCrossStreet && !inEastStreet && !inWestAlley && !inSouthPromenade && !inPlaza) {
      return false;
    }
    return !this.hitsStreetProp(x, z);
  }

  private hitsInternalWall(shop: ShopBuildingDef, x: number, z: number): boolean {
    const lx = x - shop.centerX;
    const lz = z - shop.centerZ;
    for (const w of shop.internalWalls) {
      const halfTh = (w.thickness ?? 0.18) * 0.5 + 0.21;
      const isHoriz = Math.abs(w.x2 - w.x1) >= Math.abs(w.z2 - w.z1);
      if (isHoriz) {
        const minX = Math.min(w.x1, w.x2) - 0.14;
        const maxX = Math.max(w.x1, w.x2) + 0.14;
        const wz = (w.z1 + w.z2) * 0.5;
        if (Math.abs(lz - wz) < halfTh && lx >= minX && lx <= maxX) {
          if (
            w.doorCenter !== undefined &&
            w.doorWidth !== undefined &&
            this.isInternalWallDoorOpen(shop.id, w) &&
            Math.abs(lx - w.doorCenter) <= w.doorWidth * 0.5 - 0.15
          ) {
            continue;
          }
          return true;
        }
      } else {
        const minZ = Math.min(w.z1, w.z2) - 0.14;
        const maxZ = Math.max(w.z1, w.z2) + 0.14;
        const wx = (w.x1 + w.x2) * 0.5;
        if (Math.abs(lx - wx) < halfTh && lz >= minZ && lz <= maxZ) {
          if (
            w.doorCenter !== undefined &&
            w.doorWidth !== undefined &&
            this.isInternalWallDoorOpen(shop.id, w) &&
            Math.abs(lz - w.doorCenter) <= w.doorWidth * 0.5 - 0.15
          ) {
            continue;
          }
          return true;
        }
      }
    }
    return false;
  }

  private hitsShopProp(shopId: ShopId, x: number, z: number): boolean {
    const pad = 0.23;
    for (const a of this.aisles) {
      if (a.shopId !== shopId) continue;
      if (Math.abs(x - a.pos.x) < a.halfW + pad && Math.abs(z - a.pos.z) < a.halfD + pad) {
        return true;
      }
    }
    for (const c of this.blueprintCrates) {
      if (c.shopId !== shopId) continue;
      if (Math.abs(x - c.pos.x) < 0.54 && Math.abs(z - c.pos.z) < 0.46) {
        return true;
      }
    }
    for (const st of this.secretStashes) {
      if (st.shopId !== shopId) continue;
      if (Math.abs(x - st.pos.x) < 0.48 && Math.abs(z - st.pos.z) < 0.42) {
        return true;
      }
    }
    const rt = this.shopMap.get(shopId);
    if (rt) {
      const lx = x - rt.def.centerX;
      const lz = z - rt.def.centerZ;
      for (const b of rt.propBoxes) {
        if (Math.abs(lx - b.localX) < b.halfW + 0.18 && Math.abs(lz - b.localZ) < b.halfD + 0.18) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Full Crossroads Commercial District walkability check:
   * - Multi-road network (Boulevard + Cross-Street + East Side Street + West Alley + South Promenade + SE Plaza)
   * - All 7 physical shop main doorways (North Row & South Row)
   * - All open/unlocked exterior side shortcut doors
   * - All internal room walls, privacy screens & apoc/breaker shutters
   * - All aisles, plaza stalls, stashes, blueprint crates & special stations!
   */
  private isWalkable(x: number, z: number): boolean {
    if (this.isWalkableOutside(x, z)) {
      return true;
    }

    for (const shop of SHOP_BUILDINGS) {
      const minX = shop.centerX - shop.width / 2;
      const maxX = shop.centerX + shop.width / 2;
      const minZ = shop.centerZ - shop.depth / 2;
      const maxZ = shop.centerZ + shop.depth / 2;

      // 1. Main Doorway Threshold Passage (both South-facing North-Row & North-facing South-Row!)
      const doorCenterX = shop.centerX + shop.doorLocalX;
      const doorHalfW = shop.doorWidth / 2 - 0.14;
      if (shop.facing === 'south') {
        if (z >= maxZ - 0.42 && z <= maxZ + 0.25 && Math.abs(x - doorCenterX) <= doorHalfW) {
          return true;
        }
      } else {
        if (z >= minZ - 0.25 && z <= minZ + 0.42 && Math.abs(x - doorCenterX) <= doorHalfW) {
          return true;
        }
      }

      // 2. Passable Exterior Side Door Passages!
      for (const sd of shop.sideDoors ?? []) {
        if (!this.isSideDoorPassable(sd)) continue;
        const sdWorldZ = shop.centerZ + sd.localZ;
        const sdHalfW = sd.width / 2 - 0.14;
        if (Math.abs(z - sdWorldZ) <= sdHalfW) {
          if (sd.wall === 'west' && x >= minX - 0.34 && x <= minX + 0.44) return true;
          if (sd.wall === 'east' && x >= maxX - 0.44 && x <= maxX + 0.34) return true;
        }
      }

      // 3. Shop Interior Footprint
      if (x >= minX + 0.36 && x <= maxX - 0.36 && z >= minZ + 0.36 && z <= maxZ - 0.36) {
        if (this.hitsInternalWall(shop, x, z)) return false;
        return !this.hitsShopProp(shop.id, x, z);
      }
    }

    return false;
  }

  private computeMoveSpeed(weatherMode: WeatherVisualMode, speedMult = 1.0): number {
    let base = 5.25;
    if (this.activeShop === null) {
      if (weatherMode === 'acid_rain' && gameStore.getTotalItemCount('n95_mask') <= 0) {
        base = 4.45;
      } else if (weatherMode === 'blizzard') {
        base = 4.65;
      }
    }
    if (gameStore.getState().scraped) {
      base *= 0.82;
    }
    if (this.blockTimer > 0) {
      base *= 0.72;
    }
    return base * speedMult;
  }

  private movePlayerSmoothly(moveX: number, moveZ: number, dt: number, weatherMode: WeatherVisualMode): void {
    const buff = gameStore.getEstatePantryStatus().buff;
    const speedMult = buff?.active ? buff.moveSpeedMult : 1.0;
    const speed = this.computeMoveSpeed(weatherMode, speedMult);
    let px = this.playerGroup.position.x;
    let pz = this.playerGroup.position.z;

    const tryX = px + moveX * speed * dt;
    if (this.isWalkable(tryX, pz)) {
      px = tryX;
    } else if (Math.abs(moveX) > 0.1) {
      // Gentle side-door & vertical internal doorway funnel assist along X movement!
      for (const sd of this.sideDoors) {
        if (!this.isSideDoorPassable(sd.def)) continue;
        if (Math.abs(px - sd.pos.x) < 0.9 && Math.abs(pz - sd.pos.z) < sd.def.width / 2 + 0.55) {
          const nudge = Math.sign(sd.pos.z - pz) * Math.min(Math.abs(sd.pos.z - pz), 3.0 * dt);
          if (this.isWalkable(px, pz + nudge)) pz += nudge;
          break;
        }
      }
    }

    const tryZ = pz + moveZ * speed * dt;
    if (this.isWalkable(px, tryZ)) {
      pz = tryZ;
    } else if (Math.abs(moveZ) > 0.1) {
      // Gentle main-doorway & horizontal internal-doorway funnel assist along Z movement (North & South rows!)
      let assisted = false;
      for (const shop of SHOP_BUILDINGS) {
        const door = this.getShopMainDoorWorld(shop);
        if (Math.abs(pz - door.z) < 0.95 && Math.abs(px - door.x) < shop.doorWidth / 2 + 0.65) {
          const nudge = Math.sign(door.x - px) * Math.min(Math.abs(door.x - px), 3.0 * dt);
          if (this.isWalkable(px + nudge, pz)) px += nudge;
          assisted = true;
          break;
        }
      }
      if (!assisted && this.activeShop) {
        const shop = SHOP_MAP[this.activeShop];
        for (const w of shop.internalWalls) {
          if (w.doorCenter === undefined || w.doorWidth === undefined) continue;
          if (!this.isInternalWallDoorOpen(shop.id, w)) continue;
          const isHoriz = Math.abs(w.x2 - w.x1) >= Math.abs(w.z2 - w.z1);
          if (!isHoriz) continue;
          const wz = shop.centerZ + (w.z1 + w.z2) * 0.5;
          const doorX = shop.centerX + w.doorCenter;
          if (Math.abs(pz - wz) < 0.72 && Math.abs(px - doorX) < w.doorWidth / 2 + 0.65) {
            const nudge = Math.sign(doorX - px) * Math.min(Math.abs(doorX - px), 3.0 * dt);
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

    const len = Math.hypot(moveX, moveZ) || 1;
    const nx = moveX / len;
    const nz = moveZ / len;
    const desiredCartX = px - nx * 0.9;
    const desiredCartZ = pz - nz * 0.9;
    const lerpT = Math.min(1, dt * 6.8 * speedMult);
    this.cartCtrl.group.position.x = THREE.MathUtils.lerp(this.cartCtrl.group.position.x, desiredCartX, lerpT);
    this.cartCtrl.group.position.z = THREE.MathUtils.lerp(this.cartCtrl.group.position.z, desiredCartZ, lerpT);
    this.cartCtrl.group.rotation.y = yaw - Math.PI / 2;
  }

  private syncPlayerLocation(): void {
    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;
    const insideShop = getShopAtPosition(px, pz);
    this.activeShop = insideShop;

    // Trigger first-time daily discovery for exploratory shop sub-zones!
    if (insideShop !== null) {
      const shopDef = SHOP_MAP[insideShop];
      const zone = getShopZoneAtPosition(shopDef, px, pz);
      if (zone && zone.discoveryOnly) {
        const zoneKey = `${insideShop}:${zone.id}`;
        if (gameStore.discoverShopZone(zoneKey, shopDef.name, zone.name)) {
          if (insideShop === 'pet_cafe') {
            sfx.playMeow();
          } else {
            sfx.playPickup();
          }
          this.onFloatMsg(
            this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.95, 0)),
            `🗺️ 发现【${zone.name}】 +¥25`,
            '#7ef2ff'
          );
        }
      }
    }

    const distToHome = Math.hypot(px - HOME_GATE_POS.x, pz - HOME_GATE_POS.z);
    const inPlaza =
      px >= DISTRICT_ROADS.plazaMinX - 0.25 &&
      px <= DISTRICT_ROADS.plazaMaxX + 0.2 &&
      pz >= DISTRICT_ROADS.plazaMinZ - 0.2 &&
      pz <= DISTRICT_ROADS.plazaMaxZ + 0.25;

    const nextLoc: DistrictLocationId =
      insideShop ?? (distToHome < 2.35 ? 'home_gate' : inPlaza ? 'plaza' : 'street');

    if (nextLoc !== this.currentLocationId) {
      this.currentLocationId = nextLoc;
      gameEvents.emit('district-location-changed', nextLoc);
    }
  }

  private syncStreetLampBulbs(nowSec: number): void {
    if (!this.weatherCtrl) return;
    const mode = this.weatherCtrl.getMode();
    for (let i = 0; i < this.streetBulbEntries.length; i++) {
      const { mat: bulbMat, lightIdx } = this.streetBulbEntries[i];
      const pt = this.streetLights[lightIdx];
      if (!bulbMat || !pt) continue;

      if (mode === 'blackout' || pt.intensity <= 0.05) {
        bulbMat.color.setHex(0x6c7886);
        bulbMat.emissive.setHex(0x28323e);
        bulbMat.emissiveIntensity = 0.04;
      } else {
        bulbMat.color.setHex(mode === 'clear_pre' ? 0xfff6e0 : 0xeef7fc);
        bulbMat.emissive.copy(pt.color);
        let intensity = mode === 'clear_pre' ? 0.52 : 0.68;
        if (i === 1 && (mode === 'rain_calm' || mode === 'acid_rain')) {
          const wave = Math.sin(nowSec * 19.0) * Math.sin(nowSec * 7.3);
          if (wave > 0.72) intensity *= 0.4;
        }
        bulbMat.emissiveIntensity = intensity;
      }
    }
  }

  private syncHilltopVistaWeather(mode: WeatherVisualMode): void {
    this.lastHilltopWeatherMode = mode;

    if (this.cliffSnowGroup) {
      this.cliffSnowGroup.visible = mode === 'blizzard';
    }

    const isBlackout = mode === 'blackout';
    const isBloodMoon = mode === 'blood_moon';
    const warmMult = isBlackout ? 1.35 : 1.0;
    for (const m of this.hilltopWarmMats) {
      const base = typeof m.userData.baseEmissive === 'number' ? m.userData.baseEmissive : 0.45;
      m.emissiveIntensity = Math.min(0.75, base * warmMult);
    }
    const fenceMult = isBlackout ? 1.45 : isBloodMoon ? 1.25 : 1.0;
    for (const m of this.hilltopFenceMats) {
      const base = typeof m.userData.baseEmissive === 'number' ? m.userData.baseEmissive : 0.18;
      m.emissiveIntensity = Math.min(0.68, base * fenceMult);
    }
    if (this.hilltopSearchlightConeMat) {
      this.hilltopSearchlightConeMat.color.setHex(isBloodMoon ? 0xeb7f73 : 0xffe7a8);
      this.hilltopSearchlightConeMat.opacity = isBlackout ? 0.14 : isBloodMoon ? 0.11 : 0.08;
    }

    if (this.ridgeMistMats.length > 0) {
      let mistHex = 0xdceefa;
      let mistOpacity = 0.14;
      switch (mode) {
        case 'clear_pre':
          mistHex = 0xdceefa;
          mistOpacity = 0.14;
          break;
        case 'blizzard':
          mistHex = 0xe4f5ff;
          mistOpacity = 0.24;
          break;
        case 'blackout':
          mistHex = 0x2e405c;
          mistOpacity = 0.18;
          break;
        case 'blood_moon':
          mistHex = 0xc96875;
          mistOpacity = 0.2;
          break;
        case 'acid_rain':
          mistHex = 0x9ec796;
          mistOpacity = 0.22;
          break;
        case 'drought':
          mistHex = 0xe8c796;
          mistOpacity = 0.16;
          break;
        case 'rain_calm':
          mistHex = 0xa8c2d6;
          mistOpacity = 0.16;
          break;
      }
      for (const m of this.ridgeMistMats) {
        m.color.setHex(mistHex);
        m.opacity = mistOpacity;
      }
    }
  }

  private updateShopCutawaysAndAmbient(dt: number, nowSec: number): void {
    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;
    let brightestShop: ShopRuntime3D | null = null;

    for (const shop of this.shops) {
      const targetReveal = this.activeShop === shop.def.id ? 1 : 0;
      shop.revealProgress = THREE.MathUtils.lerp(shop.revealProgress, targetReveal, Math.min(1, dt * 7.8));
      if (Math.abs(shop.revealProgress - targetReveal) < 0.002) {
        shop.revealProgress = targetReveal;
      }

      // South-Row Proximity Auto-Fade: when walking outside directly north of a South-Row shop,
      // smoothly fade its cutawayRoofGroup to ~0.28 opacity WITHOUT lifting the roof or exposing the interior!
      let targetProx = 0;
      if (this.activeShop === null && shop.def.facing === 'north') {
        const minX = shop.def.centerX - shop.def.width / 2;
        const maxX = shop.def.centerX + shop.def.width / 2;
        if (px >= minX - 0.7 && px <= maxX + 0.7 && pz >= 4.2 && pz <= 7.1) {
          targetProx = 1;
        }
      }
      shop.proximityFade = THREE.MathUtils.lerp(shop.proximityFade, targetProx, Math.min(1, dt * 8.5));
      if (Math.abs(shop.proximityFade - targetProx) < 0.002) {
        shop.proximityFade = targetProx;
      }

      const revealDirty = Math.abs(shop.revealProgress - shop.lastAppliedReveal) > 0.0005;
      const proxDirty = Math.abs(shop.proximityFade - shop.lastAppliedProximity) > 0.0005;

      if (revealDirty || proxDirty) {
        shop.lastAppliedReveal = shop.revealProgress;
        shop.lastAppliedProximity = shop.proximityFade;
        const r = shop.revealProgress;
        const ease = r * r * (3 - 2 * r);
        const proxEase = shop.proximityFade * shop.proximityFade * (3 - 2 * shop.proximityFade);

        // Lift roof & walls ONLY on interior reveal (never during proximity fade!)
        shop.cutawayRoofGroup.position.y = ease * 1.85;
        shop.cutawayRoofGroup.visible = ease < 0.96;

        // Smoothly cut down tall internal walls to a low 0.24 dwarf wall when roof opens
        shop.backroomPartitionGroup.scale.y = THREE.MathUtils.lerp(1.0, 0.24, ease);

        // Keep closed shop interiors strictly culled (visible = false when revealProgress <= 0.01)!
        if (revealDirty) {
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
          for (const st of this.secretStashes) {
            if (st.shopId !== shop.def.id) continue;
            st.group.visible = interiorOpen;
          }
        }

        // Combined opacity: proximity fades to 0.28 while closed; reveal fades smoothly to 0.0!
        const proxMult = THREE.MathUtils.lerp(1.0, 0.28, proxEase);
        const finalMult = proxMult * (1 - ease);
        const isFading = ease > 0.01 || proxEase > 0.01;

        for (const entry of shop.cutawayMats) {
          entry.mat.opacity = entry.baseOpacity * finalMult;
          entry.mat.transparent = entry.baseTransparent || isFading;
          entry.mat.depthWrite = !entry.baseTransparent && !isFading;
        }
      }

      // Live animate internal security / breaker-controlled shutters
      if (shop.interiorGroup.visible) {
        for (const sh of shop.shutters) {
          const wantOpen = this.isInternalWallDoorOpen(shop.def.id, sh.wallDef) ? 1 : 0;
          if (Math.abs(sh.openProgress - wantOpen) > 0.002) {
            sh.openProgress = THREE.MathUtils.lerp(sh.openProgress, wantOpen, Math.min(1, dt * 6.5));
            if (Math.abs(sh.openProgress - wantOpen) < 0.003) sh.openProgress = wantOpen;
            sh.gatePivot.rotation.y = THREE.MathUtils.lerp(sh.closedAngle, sh.openAngle, sh.openProgress);
            if (sh.wallDef.requiresBreaker) {
              const statusHex = wantOpen > 0.5 ? 0x63cfa0 : 0xeb6e63;
              sh.neonMat.color.setHex(statusHex);
              sh.neonMat.emissive.setHex(statusHex);
              sh.neonMat.emissiveIntensity = wantOpen > 0.5 ? 0.55 : 0.35;
            }
          }
        }
      }

      if (!brightestShop || shop.revealProgress > brightestShop.revealProgress) {
        brightestShop = shop;
      }

      if (shop.cutawayRoofGroup.visible) {
        for (const fan of shop.hvacFans) {
          fan.rotation.y += dt * (this.isApoc ? 1.4 : 4.0);
        }
        if (shop.neonLandmark) {
          shop.neonLandmark.rotation.y = Math.sin(nowSec * 1.25) * 0.2;
        }
      }
    }

    // Animate swinging exterior side doors live when unlocked!
    for (const sd of this.sideDoors) {
      const wantOpen = this.isSideDoorPassable(sd.def) ? 1 : 0;
      if (Math.abs(sd.openProgress - wantOpen) > 0.002) {
        sd.openProgress = THREE.MathUtils.lerp(sd.openProgress, wantOpen, Math.min(1, dt * 7.2));
        if (Math.abs(sd.openProgress - wantOpen) < 0.003) sd.openProgress = wantOpen;
        const targetAngle = sd.def.wall === 'west' ? -Math.PI * 0.58 : Math.PI * 0.58;
        sd.doorPivot.rotation.y = targetAngle * sd.openProgress;
      }
    }

    // Drive the 2 pooled interior PointLights smoothly via intensity (never toggling .visible!)
    if (brightestShop && brightestShop.revealProgress > 0.005) {
      const r = brightestShop.revealProgress;
      const ease = r * r * (3 - 2 * r);
      const isSouth = brightestShop.def.facing === 'north';
      const frontOffsetZ = isSouth ? -1.45 : 1.45;
      const backOffsetZ = isSouth ? 2.1 : -2.1;

      this.shopFrontLight.position.set(brightestShop.def.centerX, 2.65, brightestShop.def.centerZ + frontOffsetZ);
      this.shopFrontLight.color.setHex(brightestShop.interiorLightColors[0]);
      this.shopFrontLight.intensity = brightestShop.interiorBaseIntensities[0] * ease;

      this.shopBackLight.position.set(brightestShop.def.centerX, 2.55, brightestShop.def.centerZ + backOffsetZ);
      this.shopBackLight.color.setHex(brightestShop.interiorLightColors[1]);
      this.shopBackLight.intensity = brightestShop.interiorBaseIntensities[1] * ease;
    } else {
      this.shopFrontLight.intensity = 0;
      this.shopBackLight.intensity = 0;
    }

    // Gentle pulses on visible special station floor beacons only
    const pulseScale = 0.98 + Math.sin(nowSec * 3.6) * 0.06;
    if (this.gearCounterRing && this.shopMap.get('hardware')?.interiorGroup.visible) {
      this.gearCounterRing.scale.setScalar(pulseScale);
    }
    if (this.clinicStation && this.shopMap.get('pharmacy')?.interiorGroup.visible) {
      this.clinicStation.ring.scale.setScalar(pulseScale);
    }
    if (this.breakerStation && this.shopMap.get('outdoor_depot')?.interiorGroup.visible) {
      this.breakerStation.ring.scale.setScalar(pulseScale);
    }

    for (const c of this.blueprintCrates) {
      if (c.group.visible && c.beacon.visible) {
        c.beacon.position.y = 1.12 + Math.sin(nowSec * 3.1) * 0.1;
        c.beacon.rotation.y += dt * 1.8;
      }
    }
    for (const st of this.secretStashes) {
      if (st.group.visible && st.beacon.visible) {
        st.beacon.position.y = 0.98 + Math.sin(nowSec * 3.5) * 0.09;
        st.beacon.rotation.y += dt * 2.1;
      }
    }

    // Sync active/unclaimed golden treasure clues & animate beacons/rooftop rings
    this.syncActiveClueStashes(dt, nowSec);

    // Pulse Lower Cableway Dispatch Station beacon & loading apron ring
    if (this.cablewayBeaconMat || this.cablewayPadRing) {
      const cartCount = gameStore.getCartCount();
      const cw = gameStore.getCablewayStatus();
      const isFull = cw.boxesCount >= cw.maxBoxes;
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * (cartCount > 0 ? 5.2 : 2.6));
      if (this.cablewayBeaconMat) {
        const hex = isFull ? 0xeb6e63 : cartCount > 0 ? 0xf6c445 : 0x63cfa0;
        this.cablewayBeaconMat.color.setHex(isFull ? 0xf7a49c : cartCount > 0 ? 0xfff0ba : 0xd9f7eb);
        this.cablewayBeaconMat.emissive.setHex(hex);
        this.cablewayBeaconMat.emissiveIntensity = 0.42 + pulse * (cartCount > 0 ? 0.5 : 0.26);
      }
      if (this.cablewayPadRing && this.cablewayPadRingMat) {
        const ringHex = isFull ? 0xeb6e63 : cartCount > 0 ? 0xf6c445 : 0x63cfa0;
        this.cablewayPadRingMat.color.setHex(ringHex);
        this.cablewayPadRingMat.opacity = cartCount > 0 ? 0.55 + pulse * 0.3 : 0.38 + pulse * 0.18;
        this.cablewayPadRing.scale.setScalar(0.95 + pulse * (cartCount > 0 ? 0.14 : 0.06));
      }
    }

    this.syncStreetLampBulbs(nowSec);

    if (this.hilltopSearchlightPivot) {
      this.hilltopSearchlightPivot.rotation.y = Math.sin(nowSec * 0.62) * 0.52;
    }
    if (this.hilltopFencePulses.length > 0) {
      const fx = this.hilltopFenceHalfX;
      const fz = this.hilltopFenceHalfZ;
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
    if (this.cableCarGroup && this.cableCarCurve) {
      if (this.cableDispatchTimer > 0) {
        this.cableDispatchTimer = Math.max(0, this.cableDispatchTimer - dt);
        const u = 1 - this.cableDispatchTimer / this.cableDispatchDuration;
        // Smooth ease-in-out climb from lower pylon (t = 0) to hilltop safehouse (t = 1)
        const t = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        this.cableCarCurve.getPointAt(t, this.scratchVecA);
        this.cableCarCurve.getTangentAt(t, this.scratchVecB);
        this.cableCarGroup.position.copy(this.scratchVecA);
        this.cableCarGroup.rotation.order = 'YXZ';
        this.cableCarGroup.rotation.y = Math.atan2(this.scratchVecB.x, this.scratchVecB.z);
        this.cableCarGroup.rotation.z = Math.sin(u * Math.PI * 10) * 0.11 * (1 - u * 0.35);
        this.cableCarGroup.rotation.x = Math.cos(u * Math.PI * 7) * 0.055;
        this.cableCarGroup.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.45, t));
        if (this.cableCarCargoMesh) {
          this.cableCarCargoMesh.visible = true;
        }
        if (this.cableDispatchTimer <= 0) {
          if (this.cableCarCargoMesh) {
            this.cableCarCargoMesh.visible = false;
          }
          // Resume gentle ambient loop seamlessly from summit (t = 1) descending back downhill
          this.cableAmbientPhaseOffset = Math.PI - nowSec * 0.16;
        }
      } else {
        const t = 0.5 - 0.5 * Math.cos(nowSec * 0.16 + this.cableAmbientPhaseOffset);
        this.cableCarCurve.getPointAt(t, this.scratchVecA);
        this.cableCarCurve.getTangentAt(t, this.scratchVecB);
        this.cableCarGroup.position.copy(this.scratchVecA);
        this.cableCarGroup.rotation.order = 'YXZ';
        this.cableCarGroup.rotation.y = Math.atan2(this.scratchVecB.x, this.scratchVecB.z);
        this.cableCarGroup.rotation.z = Math.sin(nowSec * 1.65) * 0.065;
        this.cableCarGroup.rotation.x = Math.cos(nowSec * 1.15) * 0.03;
        this.cableCarGroup.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.45, t));
        if (this.cableCarCargoMesh && this.cableCarCargoMesh.visible) {
          this.cableCarCargoMesh.visible = false;
        }
      }
    }
    for (let i = 0; i < this.ridgeMistMeshes.length; i++) {
      const mesh = this.ridgeMistMeshes[i];
      const baseX = typeof mesh.userData.baseX === 'number' ? mesh.userData.baseX : mesh.position.x;
      const baseZ = typeof mesh.userData.baseZ === 'number' ? mesh.userData.baseZ : mesh.position.z;
      const phase = i * 2.1;
      mesh.position.x = baseX + Math.sin(nowSec * 0.18 + phase) * 1.15;
      mesh.position.z = baseZ + Math.cos(nowSec * 0.14 + phase) * 0.75;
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
    if (this.emptyAisleFloatCooldown > 0) {
      this.emptyAisleFloatCooldown = Math.max(0, this.emptyAisleFloatCooldown - safeDt);
    }
    if (this.sweepComboTimer > 0) {
      this.sweepComboTimer = Math.max(0, this.sweepComboTimer - safeDt);
      if (this.sweepComboTimer <= 0 && this.sweepCombo > 0) {
        this.sweepCombo = 0;
        gameEvents.emit('sweep-combo', { count: 0, fever: false });
      }
    }
    if (this.cartBounceTimer > 0) {
      this.cartBounceTimer = Math.max(0, this.cartBounceTimer - safeDt);
      if (this.cartBounceTimer <= 0) {
        this.cartCtrl.group.scale.set(1, 1, 1);
      } else {
        const u = 1 - this.cartBounceTimer / 0.26;
        const damp = 1 - u;
        const sxz = 1 + Math.sin(u * Math.PI * 2) * 0.16 * damp;
        const sy = 1 + Math.sin(u * Math.PI * 1.5) * 0.2 * damp;
        this.cartCtrl.group.scale.set(sxz, sy, sxz);
      }
    }

    this.gearRig.update(safeDt);

    const weatherMode = gameStore.getWeatherVisualMode();
    if (this.weatherCtrl && this.weatherCtrl.getMode() !== weatherMode) {
      this.weatherCtrl.setMode(weatherMode);
    }
    if (this.lastHilltopWeatherMode !== weatherMode) {
      this.syncHilltopVistaWeather(weatherMode);
    }

    if (input.moveX !== 0 || input.moveZ !== 0) {
      this.movePlayerSmoothly(input.moveX, input.moveZ, safeDt, weatherMode);
    } else {
      this.playerGroup.position.y = THREE.MathUtils.lerp(this.playerGroup.position.y, 0.04, Math.min(1, safeDt * 10));
    }

    this.syncPlayerLocation();
    this.weatherCtrl?.update(safeDt, true);
    this.updateShopCutawaysAndAmbient(safeDt, nowSec);

    // Flying items into shopping cart
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      f.elapsed += safeDt;
      const u = Math.min(1, f.elapsed / f.duration);
      const end = this.scratchVecA.copy(this.cartCtrl.group.position);
      end.y += 0.6;
      const pos = this.scratchVecB.lerpVectors(f.start, end, u);
      pos.y += Math.sin(u * Math.PI) * 1.35;
      f.mesh.position.copy(pos);
      f.mesh.rotation.y += safeDt * 10;
      if (u >= 1) {
        this.scene.remove(f.mesh);
        disposeObject3D(f.mesh);
        this.flyingItems.splice(i, 1);
      }
    }

    // Combat VFX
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

    // Dropped item recovery bags
    for (let i = this.droppedPacks.length - 1; i >= 0; i--) {
      const pack = this.droppedPacks[i];
      pack.age += safeDt;
      pack.group.children[0].rotation.y += safeDt * 2.6;
      pack.group.children[0].position.y = 0.28 + Math.sin(nowSec * 4.5 + i) * 0.08;
      pack.ring.scale.setScalar(0.95 + Math.sin(nowSec * 5.2 + i) * 0.12);
      if (pack.age > 0.45 && this.playerGroup.position.distanceTo(pack.pos) < 1.25) {
        this.collectDroppedPack(pack, false);
      }
    }

    for (const a of this.aisles) {
      if (a.bouncePhase > 0) {
        a.bouncePhase = Math.max(0, a.bouncePhase - safeDt * 5);
        if (a.bouncePhase <= 0) {
          a.group.scale.set(1, 1, 1);
        } else {
          const s = 1 + Math.sin(a.bouncePhase * Math.PI) * 0.07;
          a.group.scale.set(s, 1 / Math.sqrt(s), s);
        }
      }
    }

    // Alarm / pebble decoy
    if (this.activeAlarm) {
      if (!this.activeAlarm.landed) {
        this.activeAlarm.throwElapsed += safeDt;
        const u = Math.min(1, this.activeAlarm.throwElapsed / this.activeAlarm.throwDuration);
        const pos = this.scratchVecA.lerpVectors(this.activeAlarm.startPos, this.activeAlarm.pos, u);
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

    // Combat Zombies (4 street + 7 shop backrooms)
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
        const visible = Boolean(shopRt && shopRt.revealProgress > 0.18);
        z.group.visible = visible;
        if (!visible) {
          z.cone.visible = false;
          continue;
        }
      } else {
        z.group.visible = true;
      }

      if (z.knockbackVel.lengthSq() > 0.01) {
        const stepPos = this.scratchVecA.copy(z.group.position).addScaledVector(z.knockbackVel, safeDt);
        this.clampZombiePos(z, stepPos);
        z.group.position.x = stepPos.x;
        z.group.position.z = stepPos.z;
        z.knockbackVel.multiplyScalar(Math.max(0, 1 - safeDt * 9.5));
      }

      if (z.hitFlashTimer > 0) {
        z.hitFlashTimer = Math.max(0, z.hitFlashTimer - safeDt);
        if (z.hitFlashTimer <= 0) {
          z.group.scale.set(1, 1, 1);
        } else {
          const s = 1 + Math.sin((z.hitFlashTimer / 0.2) * Math.PI) * 0.14;
          z.group.scale.set(s, 1 / Math.sqrt(s), s);
        }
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

      const target = this.scratchVecA.copy(z.home);
      const bloodMoonMult = weatherMode === 'blood_moon' && z.shopId === null ? 1.18 : 1.0;
      let speed = z.speed * bloodMoonMult;

      const alarmMatchesZone =
        Boolean(this.activeAlarm && this.activeAlarm.landed && this.activeAlarm.shopId === z.shopId);
      const playerInSameZone = this.activeShop === z.shopId;
      const playerSafeAtHomeGate = z.shopId === null && this.playerGroup.position.x < -10.1;

      const alarmDist =
        alarmMatchesZone && this.activeAlarm ? z.group.position.distanceTo(this.activeAlarm.pos) : Infinity;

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
        if (Math.abs(z.group.position.x - target.x) < 0.22) z.dir *= -1;
      } else {
        target.z = z.home.z + z.dir * z.range;
        if (Math.abs(z.group.position.z - target.z) < 0.22) z.dir *= -1;
      }

      const deltaVec = target.sub(z.group.position).setY(0);
      if (deltaVec.length() > 0.15) {
        deltaVec.normalize();
        const nextPos = this.scratchVecB.copy(z.group.position).addScaledVector(deltaVec, speed * safeDt);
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
            res.droppedItems.length > 0 ? '🩹 轻度擦伤！尾货掉在脚边可捡回' : '🩹 轻度擦伤！去药房诊室或回家治疗',
            '#ff9b8e'
          );
          gameStore.notifyToast(res.message);
        }
      }
    }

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

    // 0. Nearby dropped item bag takes top priority
    for (const pack of this.droppedPacks) {
      if (p.distanceTo(pack.pos) < 2.2) {
        const def = ITEM_MAP[pack.itemId];
        return {
          hint: `[E / 走近 / 点击] 捡回掉落物资【${def?.name ?? '物资'}】（100% 完整找回！）`,
          action: () => this.collectDroppedPack(pack, false),
        };
      }
    }

    // 1. Lower Cableway Dispatch Station & Mountain-Road Checkpoint Return Gate
    const distHome = Math.hypot(p.x - HOME_GATE_POS.x, p.z - HOME_GATE_POS.z);
    const distCableway = Math.hypot(p.x - CABLEWAY_DISTRICT_POS.x, p.z - CABLEWAY_DISTRICT_POS.z);
    if (this.activeShop === null && distCableway <= 2.2 && (distHome >= 1.95 || distCableway < distHome)) {
      const cartCount = gameStore.getCartCount();
      const cw = gameStore.getCablewayStatus();
      const hint =
        cartCount > 0 && cw.boxesCount < cw.maxBoxes
          ? `${outdoorMaskPrefix}[E / 点击装货台] 🚡 将购物车 ${cartCount} 件物资装车经索道发往山顶！（山顶仓 ${cw.boxesCount}/${cw.maxBoxes} 箱）`
          : cw.boxesCount >= cw.maxBoxes
            ? `${outdoorMaskPrefix}🚡 山顶索道仓已满（${cw.boxesCount}/${cw.maxBoxes} 箱），请先回山顶卸货！`
            : `${outdoorMaskPrefix}[E / 点击装货台] 🚡 山顶索道装货台（${cw.boxesCount}/${cw.maxBoxes} 箱）· 先搜刮物资再发索道！`;
      return {
        hint,
        action: () => this.dispatchCablewayCargo(),
      };
    }

    if (distHome < 1.95) {
      return {
        hint: `${outdoorMaskPrefix}[E / 点击盘山道检查站] 沿盘山道推车返回山顶暖光安全屋（当前推车 ${gameStore.getCartCount()} / ${gameStore.getState().cartCapacity} 件）`,
        action: () => {
          sfx.playOpenFridge();
          this.resetSweepCombo();
          gameEvents.emit('travel-scene', 'SafeHouseScene');
        },
      };
    }

    // 2. Inside an active physical shop
    if (this.activeShop !== null) {
      const shop = SHOP_MAP[this.activeShop];

      // Golden Holographic Treasure Clue Stash inside shop (highest indoor priority!)
      for (const cs of this.clueStashes) {
        if (cs.def.shopId !== this.activeShop || !this.activeClueIdSet.has(cs.def.id)) continue;
        if (p.distanceTo(cs.pos) < 2.35) {
          return {
            hint: `[E / 点击] 🗺️ 开启金色秘宝箱【${cs.def.title}】（线索寻宝奖励！）`,
            action: () => this.claimClueStash(cs),
          };
        }
      }

      // Special stations (Gear Counter / Pharmacy Clinic / Outdoor Breaker Switch)
      if (this.activeShop === 'hardware' && p.distanceTo(this.gearCounterPos) < 2.35) {
        return {
          hint: '[E / G / 点击装备柜台] 打开【DIY 防身装备铺】购置/换装冷兵器与防暴护甲、维修护盾与补货闹钟！',
          action: () => {
            sfx.playOpenFridge();
            gameEvents.emit('open-gear-shop');
          },
        };
      }
      if (this.activeShop === 'pharmacy' && this.clinicStation && p.distanceTo(this.clinicStation.pos) < 2.3) {
        const scraped = gameStore.getState().scraped;
        return {
          hint: scraped
            ? '[E / 点击急救台] 在【社区急救诊室】现场清创包扎，立即治愈轻度擦伤！'
            : '[E / 点击急救台] 在【社区急救诊室】免费补充维C体检（每日一次幸福度 +4%）',
          action: () => this.useClinicStation(),
        };
      }
      if (this.activeShop === 'outdoor_depot' && this.breakerStation && p.distanceTo(this.breakerStation.pos) < 2.25) {
        const flipped = Boolean(gameStore.getState().flippedBreakersToday.outdoor_depot);
        return {
          hint: !this.isApoc
            ? '⚡ 【应急配电总闸】灾前供电正常，末日 Day 1 后拉闸即可解锁北侧极地密库！'
            : flipped
              ? '✅ 【应急配电总闸】已合闸供电，北侧【极地重装储备密库】电子门已敞开！'
              : '[E / 点击配电箱] 拉下【应急配电总闸】恢复备用供电，立刻开启极地密库电子门！',
          action: () => this.triggerBreakerSwitch(),
        };
      }

      // Locked side door latch inside shop
      for (const sd of this.sideDoors) {
        if (sd.shopId !== this.activeShop) continue;
        if (p.distanceTo(sd.pos) < 2.15) {
          const passable = this.isSideDoorPassable(sd.def);
          if (!passable) {
            return {
              hint: `[E / 点击侧门] 拔开插销打通【${sd.def.label}】，从此可自由穿行巷道抄近路！`,
              action: () => this.interactSideDoor(sd),
            };
          }
          return {
            hint: `[E / 直接穿行] 通过【${sd.def.label}】进入巷道/步行街捷径！`,
            action: () => this.interactSideDoor(sd),
          };
        }
      }

      // Blueprint crate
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

      // Hidden secret stash inside shop
      for (const st of this.secretStashes) {
        if (st.shopId !== this.activeShop) continue;
        if (p.distanceTo(st.pos) < 2.2) {
          const claimed = Boolean(gameStore.getState().claimedStashesToday[st.id]);
          if (claimed) {
            return { hint: `【${st.label}】今日已搜刮一空，继续探索其他房间吧！` };
          }
          return {
            hint: `[E / 点击] 撬开隐藏暗格【${st.label}】，搜出稀有物资与现金 ¥${st.rewardCash}！`,
            action: () => this.claimSecretStash(st),
          };
        }
      }

      // Nearest aisle in this shop (prefer stocked unlocked aisles over emptied/locked ones for smooth FEVER chaining!)
      let bestStocked: Aisle3D | null = null;
      let bestStockedD = 2.45;
      let bestFallback: Aisle3D | null = null;
      let bestFallbackD = 2.45;
      for (const a of this.aisles) {
        if (a.shopId !== this.activeShop) continue;
        const d = p.distanceTo(a.pos);
        if (d >= 2.45) continue;
        const canSweep = a.stockLeft > 0 && !(a.backroomOnly && !this.isApoc);
        if (canSweep) {
          if (d < bestStockedD) {
            bestStockedD = d;
            bestStocked = a;
          }
        } else if (d < bestFallbackD) {
          bestFallbackD = d;
          bestFallback = a;
        }
      }
      const best = bestStocked ?? bestFallback;
      if (best) {
        if (best.backroomOnly && !this.isApoc) {
          return { hint: `🔒 【${best.label}】位于员工后仓，推进到 Day 1 末日后即可开门免费“零元购”！` };
        }
        if (best.stockLeft <= 0) {
          return { hint: `【${best.label}】已被搬空！逛逛店内其他隔间或从侧门/大门去隔壁商铺吧` };
        }
        return {
          hint: this.isApoc
            ? `[E / 点击] 免费“零元购”狂扫【${best.label}】！([Q] 闹钟引怪 · [F] 挥击 · [Space] 格挡)`
            : `[E / 点击] 疯狂扫货【${best.label}】装进 3D 购物车（剩余 ${best.stockLeft} 组）`,
          action: () => this.sweepAisle(best!),
        };
      }

      // Standing in front of outdoor_depot electronic vault shutter before flipping breaker in apocalypse
      if (
        this.activeShop === 'outdoor_depot' &&
        this.isApoc &&
        !gameStore.getState().flippedBreakersToday.outdoor_depot &&
        Math.abs(p.x - (shop.centerX + 0.1)) < 1.35 &&
        Math.abs(p.z - (shop.centerZ - 0.7)) < 1.05
      ) {
        return {
          hint: '🔒 【极地重装储备密库】电子门断电锁定中！先去西侧隔间拉下【⚡ 应急配电总闸】即可开启！',
        };
      }

      const zone = getShopZoneAtPosition(shop, p.x, p.z);
      const zoneSuffix = zone ? ` · ${zone.name}` : '';
      return {
        hint: this.isApoc
          ? `正在【${shop.name}${zoneSuffix}】探索搜刮：靠近货架、暗格、蓝图箱或侧门按 [E] 互动！`
          : `正在【${shop.name}${zoneSuffix}】扫货：靠近货架按 [E] 或点击连扫装车，还可探索各个隔间与侧门！`,
      };
    }

    // 3. Outside: check Golden Treasure Clues, Open-Air Plaza Stalls, Street Stashes, Side Doors & Shop Entrances!
    for (const cs of this.clueStashes) {
      if (cs.def.shopId !== null || !this.activeClueIdSet.has(cs.def.id)) continue;
      if (p.distanceTo(cs.pos) < 2.35) {
        return {
          hint: `${outdoorMaskPrefix}[E / 点击] 🗺️ 开启金色秘宝箱【${cs.def.title}】（线索寻宝奖励！）`,
          action: () => this.claimClueStash(cs),
        };
      }
    }

    for (const st of this.secretStashes) {
      if (st.shopId !== null) continue;
      if (p.distanceTo(st.pos) < 2.25) {
        const claimed = Boolean(gameStore.getState().claimedStashesToday[st.id]);
        if (claimed) {
          return { hint: `${outdoorMaskPrefix}【${st.label}】今天已搜刮完毕！` };
        }
        return {
          hint: `${outdoorMaskPrefix}[E / 点击] 开启街头隐藏箱【${st.label}】（物资 + 现金 ¥${st.rewardCash}）`,
          action: () => this.claimSecretStash(st),
        };
      }
    }

    // Plaza Stalls (sweepable just like aisles; prefer stocked stalls for smooth FEVER chaining!)
    let bestStockedPlaza: Aisle3D | null = null;
    let bestStockedPlazaDist = 2.65;
    let bestFallbackPlaza: Aisle3D | null = null;
    let bestFallbackPlazaDist = 2.65;
    for (const a of this.aisles) {
      if (a.shopId !== null) continue;
      const d = p.distanceTo(a.pos);
      if (d >= 2.65) continue;
      if (a.stockLeft > 0) {
        if (d < bestStockedPlazaDist) {
          bestStockedPlazaDist = d;
          bestStockedPlaza = a;
        }
      } else if (d < bestFallbackPlazaDist) {
        bestFallbackPlazaDist = d;
        bestFallbackPlaza = a;
      }
    }
    const bestPlazaStall = bestStockedPlaza ?? bestFallbackPlaza;
    if (bestPlazaStall) {
      if (bestPlazaStall.stockLeft <= 0) {
        return { hint: `${outdoorMaskPrefix}🏮 【${bestPlazaStall.label}】已被搬空！去隔壁夜市摊位或进店逛逛吧` };
      }
      return {
        hint: this.isApoc
          ? `${outdoorMaskPrefix}[E / 点击] 露天零元购狂扫【${bestPlazaStall.label}】（剩余 ${bestPlazaStall.stockLeft} 组）！`
          : `${outdoorMaskPrefix}[E / 点击] 在【${bestPlazaStall.label}】扫货装进购物车（剩余 ${bestPlazaStall.stockLeft} 组）！`,
        action: () => this.sweepAisle(bestPlazaStall!),
      };
    }

    // Outside an exterior side door
    for (const sd of this.sideDoors) {
      if (p.distanceTo(sd.pos) < 1.85) {
        const passable = this.isSideDoorPassable(sd.def);
        if (passable) {
          return {
            hint: `${outdoorMaskPrefix}[E / 直接推车进入] 通过【${sd.def.label}】抄近道进入【${SHOP_MAP[sd.shopId].name}】！`,
            action: () => this.interactSideDoor(sd),
          };
        }
        return {
          hint: `${outdoorMaskPrefix}🔒 【${sd.def.label}】从店内插栓反锁，从【${SHOP_MAP[sd.shopId].name}】正门进入后仓即可从内解锁！`,
        };
      }
    }

    // Standing right outside any of the 7 shop main doorways
    for (const shop of SHOP_BUILDINGS) {
      const door = this.getShopMainDoorWorld(shop);
      if (Math.hypot(p.x - door.x, p.z - door.z) < 1.95) {
        const dirWord = shop.facing === 'north' ? '向下' : '向上';
        return {
          hint: `${outdoorMaskPrefix}${dirWord}推车走进【${shop.name}】大门（或按 [E] / 点击门店），屋顶将自动掀开入内搜刮！`,
          action: () => {
            this.playerGroup.position.set(door.x, 0.04, door.inwardZ);
            this.playerGroup.rotation.y = door.enterYaw;
            this.cartCtrl.group.position.set(door.x, 0.04, door.z + (shop.facing === 'north' ? -0.22 : 0.22));
            sfx.playOpenFridge();
            this.syncPlayerLocation();
          },
        };
      }
    }

    if (this.currentLocationId === 'plaza') {
      return {
        hint: `${outdoorMaskPrefix}🏮 正在【老街夜市小广场】：靠近两大露天摊位或角落补给箱按 [E] 扫货，向西可穿行东侧辅道与洗护百货坊！`,
      };
    }

    if (weatherMode === 'acid_rain') {
      return {
        hint: hasN95Mask
          ? '😷 防毒口罩生效中（免疫酸雨毒雾）· 探索十字商业街 7 大门店与东南夜市广场！（[Q] 闹钟 · [F] 挥击 · [Space] 格挡）'
          : '☣️ 室外酸雨飘落，快进 24H 药房顺一盒防毒口罩或在社区诊室处理擦伤！',
      };
    }
    if (weatherMode === 'blizzard') {
      return { hint: '❄️ 室外暴雪纷飞，穿过十字步行街扫齐物资，推车回暖光安全屋吃火锅！' };
    }
    if (weatherMode === 'blackout') {
      return {
        hint: '⚡ 全城大停电：街区路灯熄灭，趁闪电照亮商业街冲进【极光户外能源站】拉闸开启光伏密库！',
      };
    }
    if (weatherMode === 'drought') {
      return {
        hint: '💧 市政断水荒：快去【仓储超市】后仓和【夜市应急百货摊】搬空整箱矿泉水！',
      };
    }
    if (weatherMode === 'blood_moon') {
      return {
        hint: '🧟 红月尸潮来袭：利用十字步行街、西侧小巷与商铺侧门捷径灵活绕开游荡丧尸！',
      };
    }

    return {
      hint: this.isApoc
        ? '雨夜十字商业街：北排 4 店 + 南排 3 店 + 东南夜市广场全开放！解锁商铺侧门与户外配电密库，[Q] 闹钟 · [F] 挥击'
        : '微缩十字商业街自由探索：路北 4 间 + 路南 3 间主题门店 & 东南露天夜市广场，走进任意大门自动掀顶扫货！',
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
    this.interactiveMeshes.length = 0;
    this.interactiveQueryCache.length = 0;
    this.targetMap.clear();
    this.shops.length = 0;
    this.shopMap.clear();
    this.aisles.length = 0;
    this.blueprintCrates.length = 0;
    this.secretStashes.length = 0;
    this.clueStashes.length = 0;
    this.activeClueIdSet.clear();
    this.sideDoors.length = 0;
    this.breakerStation = null;
    this.clinicStation = null;
    this.zombies.length = 0;
    this.droppedInteractiveMeshes.length = 0;
    this.gearCounterRing = null;
    this.streetInteractiveMeshes.length = 0;
    this.homeGateMeshes.length = 0;
    this.cablewayDispatchMeshes.length = 0;
    this.cablewayBeaconMat = null;
    this.cablewayPadRing = null;
    this.cablewayPadRingMat = null;
    this.streetLights.length = 0;
    this.streetBulbEntries.length = 0;
    this.puddleMeshes.length = 0;
    this.cliffSnowGroup = null;
    this.hilltopWarmMats.length = 0;
    this.hilltopFenceMats.length = 0;
    this.hilltopSearchlightPivot = null;
    this.hilltopSearchlightConeMat = null;
    this.hilltopFencePulses.length = 0;
    this.cableCarGroup = null;
    this.cableCarCargoMesh = null;
    this.cableCarCurve = null;
    this.cableDispatchTimer = 0;
    this.cableAmbientPhaseOffset = 0;
    this.resetSweepCombo();
    this.cartBounceTimer = 0;
    this.emptyAisleFloatCooldown = 0;
    this.ridgeMistMeshes.length = 0;
    this.ridgeMistMats.length = 0;
    this.hilltopFenceHalfX = 2.25;
    this.hilltopFenceHalfZ = 2.08;
  }
}
