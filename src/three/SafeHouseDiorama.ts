import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../audio/sfx';
import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS, type ContainerDef } from '../data/containers';
import { DECORATION_MAP, DECOR_SLOT_MAP } from '../data/decorations';
import type { WeatherVisualMode } from '../data/disasters';
import { ITEM_MAP, type ItemId } from '../data/items';
import { CABLEWAY_HILLTOP_POS } from '../data/locations';
import {
  ESTATE_BOUNDS,
  ROOM_MAP,
  getRoomAtPosition,
  type RoomId,
  type SafeHouseFloor,
  type SafeHouseZone,
} from '../data/rooms';
import {
  FARM_CROP_MAP,
  FARM_PLOT_DEFS,
  FARM_PLOT_MAP,
  GARDEN_SLOT_DEFS,
  GARDEN_SLOT_MAP,
  GARDEN_SPECIES_MAP,
  GUARD_DOG_INFO,
  POND_DAILY_LIMIT,
  type SpringWaterStatus,
} from '../data/yard';
import { gameEvents, type GraphicsQuality } from '../events/gameEvents';
import { gameStore, type StockTransfer } from '../state/gameStore';
import {
  attachSurvivorGear,
  createDeliveryParcel,
  createHotpotTableSet,
  createHydroponicRack,
  createSecurityMonitor,
  createSpaBathtubSet,
  createToyOrangeCat,
  createToyShibaDog,
  createToyShoppingCart,
  createToySurvivor,
  createToyZombie,
  createUtilityMachinery,
  createWorkshopStation,
  type SurvivorGearRig,
} from './actors';
import { mergeStaticSubtree, optimizeRoundedBox } from './batching';
import { DecorationRenderer, type DecorHitTarget } from './DecorationRenderer';
import { disposeObject3D, disposeSceneChildren, markShared } from './dispose';
import { HilltopEnvironment } from './HilltopEnvironment';
import { createItemModel } from './itemModels';
import {
  getCobbleStreetTexture,
  getConcreteWallTexture,
  getHazardStripeTexture,
  getWoodFloorTexture,
} from './materials';
import { createSafeHouseExterior, type SafeHouseExteriorController } from './safeHouseExterior';
import { createSafeHouseYards, type SafeHouseYardsController } from './safeHouseYards';
import { WeatherController } from './WeatherController';

export interface WorldLabelDef {
  id: string;
  position: THREE.Vector3;
  text: string;
  className?: string;
  clickable?: boolean;
  priority?: number; // 0..100 (90-100 urgent bite/ripe/cableway/feast/clue; 65-85 nearby interact; 20-55 static landmark)
  compactText?: string; // shorter crisp label used automatically in Overview mode for lower-priority chips
}

export interface InteractiveTarget {
  type:
    | 'container'
    | 'porch'
    | 'hotpot'
    | 'cat'
    | 'door'
    | 'back_door'
    | 'hilltop_gate'
    | 'exterior_house'
    | 'farm_plot'
    | 'farm_tools'
    | 'dog'
    | 'garden_slot'
    | 'back_pond_preview'
    | 'back_garden_preview'
    | 'spring_sluice'
    | 'pond_drift'
    | 'b1_spring_intake'
    | 'cableway_landing'
    | 'watchtower'
    | 'peephole'
    | 'greenhouse'
    | 'workbench'
    | 'radio'
    | 'bath'
    | 'elevator';
  id: string;
  object: THREE.Object3D;
}

export interface PlayerFocusState {
  position: THREE.Vector3;
  roomId: RoomId | null;
  floor: SafeHouseFloor;
  zone: SafeHouseZone;
  isOn2F: boolean;
}

interface Container3D {
  def: ContainerDef;
  floor: SafeHouseFloor;
  group: THREE.Group;
  itemsGroup: THREE.Group;
  basePos: THREE.Vector3;
  bouncePhase: number;
  light?: THREE.PointLight;
}

interface CutawayWall {
  floor: SafeHouseFloor;
  pivot: THREE.Group;
  orientation: 'z' | 'x'; // 'z' = east-west wall at fixed z; 'x' = north-south wall at fixed x
  coord: number; // wall z (if 'z') or wall x (if 'x')
  spanMin: number; // x range (if 'z') or z range (if 'x')
  spanMax: number;
  mountedSlotId?: string;
  mountedAnchor?: THREE.Object3D | null;
  guardSlotIds?: string[];
  minScaleY: number;
}

interface FlyingItem3D {
  mesh: THREE.Group;
  hostGroup: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  delay: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  targetContainerId: string;
  crossFloor: boolean;
  started: boolean;
  popIndex: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  baseRadius: number;
  vy: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

interface StreetZombie3D {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  dir: number;
  speed: number;
  range: number;
  hordeOnly: boolean;
}

function makeRoomFloorTexture(
  w: number,
  h: number,
  repeatX: number,
  repeatY: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function cloneWoodTexture(repeatX: number, repeatY: number): THREE.CanvasTexture {
  const base = getWoodFloorTexture();
  const tex = new THREE.CanvasTexture(base.image as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeSolarCellTexture(): THREE.CanvasTexture {
  return makeRoomFloorTexture(256, 256, 1, 1, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#132f63');
    grad.addColorStop(0.5, '#19458c');
    grad.addColorStop(1, '#0e244d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Photovoltaic silver grid lines
    ctx.strokeStyle = 'rgba(182, 224, 255, 0.58)';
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

    // Subtle glossy diagonal sheen
    ctx.fillStyle = 'rgba(200, 236, 255, 0.12)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.55, 0);
    ctx.lineTo(0, h * 0.55);
    ctx.closePath();
    ctx.fill();
  });
}

function makeElevatorSignTexture(direction: 'down' | 'up'): THREE.CanvasTexture {
  return makeRoomFloorTexture(256, 96, 1, 1, (ctx, w, h) => {
    ctx.fillStyle = '#faf5eb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = direction === 'down' ? '#7fd6b8' : '#f2c66d';
    ctx.fillRect(6, 6, w - 12, 12);
    ctx.strokeStyle = '#4e5b6a';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = '#333d47';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(direction === 'down' ? '▼  B1 BUNKER' : '▲  1F LIVING', w / 2, h / 2 + 6);
  });
}

export class SafeHouseDiorama {
  public readonly scene = new THREE.Scene();
  public readonly decorRenderer = new DecorationRenderer();
  public readonly targetMap = new Map<THREE.Object3D, InteractiveTarget>();

  private readonly groundFloorGroup = new THREE.Group();
  private readonly estateAlwaysGroup = new THREE.Group();
  private readonly exteriorShellGroup = new THREE.Group();
  private readonly indoorGroundGroup = new THREE.Group();
  private readonly basementFloorGroup = new THREE.Group();
  private yardInteractiveMeshes: THREE.Object3D[] = [];
  private groundInteractiveMeshes: THREE.Object3D[] = [];
  private basementInteractiveMeshes: THREE.Object3D[] = [];
  private readonly interactiveMeshesCache: THREE.Object3D[] = [];
  private interactiveMeshesDirty = true;
  private lastInteractiveFloor: SafeHouseFloor | null = null;
  private lastInteractiveZone: SafeHouseZone | null = null;
  private lastInteractiveCatOutdoors = false;
  private lastInteractiveDriftActive = false;
  private lastInteractiveDecorVersion = -1;
  private pondDriftActive = false;
  private suppressNextDogFishDigEvent = false;
  private cutawayWalls: CutawayWall[] = [];

  private activeFloor: SafeHouseFloor = 'ground';
  private activeZone: SafeHouseZone = 'yard';
  private shellAnimState: 'idle' | 'opening' | 'closing' = 'idle';
  private shellAnimProgress = 1;
  private lastEmittedRoomId: RoomId | null | undefined = undefined;
  private selectedDecorSlotId: string | null = null;
  private lastContainerSignatures = new Map<string, string>();
  private lastPorchSignature = '__init__';
  private lastSyncedWeatherMode: WeatherVisualMode | null = null;
  private lastSyncedIsApoc: boolean | null = null;
  private cachedPowerDays = 0;
  private lastBlackoutSelfPowered: boolean | null = null;
  private lastContextHint = '';

  private playerGroup!: THREE.Group;
  private gearRig!: SurvivorGearRig;
  private cartCtrl!: { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void };
  private catGroup!: THREE.Group;
  private catTail: THREE.Object3D | null = null;
  private catMeshes: THREE.Mesh[] = [];
  private catOutdoors = false;
  private catJoyTimer = 0;
  private catJoyDuration = 2.2;
  private dogGroup!: THREE.Group;
  private dogHead: THREE.Object3D | null = null;
  private dogTail: THREE.Object3D | null = null;
  private dogPaws: THREE.Object3D[] = [];
  private dogJoyTimer = 0;
  private dogJoyDuration = 0.9;
  private dogPatrolClock = 0;
  private dogGuardHopClock = 0;
  private dogGuardHopPhase = 0;
  private fishingPhase: 'idle' | 'waiting' | 'bite' = 'idle';
  private fishingTimer = 0;
  private readonly fishingDeckStandPos = new THREE.Vector3(12.35, 0.12, -2.0);
  private eventUnsubscribers: (() => void)[] = [];
  private hotpotGroup!: THREE.Group;
  private doorGroup!: THREE.Group;
  private backDoorGroup!: THREE.Group;
  private securityMonitorGroup!: THREE.Group;
  private greenhouseRacks: THREE.Group[] = [];
  private workshopGroup!: THREE.Group;
  private spaGroup!: THREE.Group;
  private groundElevatorGroup!: THREE.Group;
  private basementElevatorGroup!: THREE.Group;
  private groundElevatorPad!: THREE.Mesh;
  private basementElevatorPad!: THREE.Mesh;
  private b1SightGlassMat: THREE.MeshLambertMaterial | null = null;
  private b1GaugeNeedle: THREE.Object3D | null = null;
  private b1FlushWheel: THREE.Object3D | null = null;
  private b1GaugeTargetAngle = 0.32;
  private b1FlushAnimTimer = 0;
  private b1SpringSluiceOpen = true;
  private b1SpringMaintained = false;

  private containers3D = new Map<string, Container3D>();
  private porchGroup = new THREE.Group();
  private porchBoxIds: string[] = [];

  private streetZombies: StreetZombie3D[] = [];
  private streetPuddles: THREE.Mesh[] = [];
  private overturnedCart!: THREE.Group;
  private weatherCtrl!: WeatherController;
  private hilltopEnv!: HilltopEnvironment;
  private exteriorCtrl!: SafeHouseExteriorController;
  private yardsCtrl!: SafeHouseYardsController;
  private lastHilltopPower = true;
  private streetLight!: THREE.PointLight;
  private frontYardLight!: THREE.PointLight;
  private backYardLight!: THREE.PointLight;
  private loungeLight!: THREE.PointLight;
  private airlockLight!: THREE.PointLight;
  private medbayLight!: THREE.PointLight;
  private spaLight!: THREE.PointLight;
  private greenhouseLight!: THREE.PointLight;
  private vaultLight!: THREE.PointLight;
  private coldStorageLight!: THREE.PointLight;
  private b1UtilityLights: THREE.PointLight[] = [];
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;

  private flyingItems: FlyingItem3D[] = [];
  private steamPuffs: SteamPuff[] = [];
  private readonly steamPuffGeo = markShared(new THREE.SphereGeometry(1, 7, 6));
  private readonly pendingTimers = new Set<number>();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpCatTreePos = new THREE.Vector3();
  private readonly tmpCatDesiredPos = new THREE.Vector3();
  private hotpotSteamTimer = 0;
  private bathSteamTimer = 0;
  private hotpotBounce = 0;
  private greenhouseBounce = 0;
  private workshopBounce = 0;
  private spaBounce = 0;
  private elevatorBounce = 0;
  private walkClock = 0;
  private doorThumpClock = 0;
  private doorShakeTimer = 0;
  private fenceZapClock = 0;
  private catCycleClock = 0;

  // Per-floor & per-zone remembered player/cart poses so toggling floor/zone keeps spatial continuity
  private savedIndoorGroundPose = {
    player: new THREE.Vector3(-1.55, 0.04, 1.15),
    cart: new THREE.Vector3(-0.7, 0.04, 1.25),
    yaw: -0.35,
  };
  private savedYardPose = {
    player: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
    cart: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x - 0.9, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
    yaw: Math.PI / 2,
  };
  private savedFloorPos: Record<SafeHouseFloor, { player: THREE.Vector3; cart: THREE.Vector3; yaw: number }> = {
    ground: {
      player: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
      cart: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x - 0.9, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
      yaw: Math.PI / 2,
    },
    basement: {
      player: new THREE.Vector3(-1.1, 0.04, 1.35),
      cart: new THREE.Vector3(-2.0, 0.04, 1.55),
      yaw: 0.2,
    },
  };

  // Scheme 3A Key Anchor Coordinates
  private readonly porchBayPos = new THREE.Vector3(-7.4, 0, 2.3);
  private readonly doorAnchorPos = new THREE.Vector3(ESTATE_BOUNDS.frontDoorX, 0, ESTATE_BOUNDS.frontDoorZ);
  private readonly backDoorAnchorPos = new THREE.Vector3(ESTATE_BOUNDS.backDoorX, 0, ESTATE_BOUNDS.backDoorZ);
  private readonly hilltopGateAnchorPos = new THREE.Vector3(ESTATE_BOUNDS.gateX, 0, ESTATE_BOUNDS.gateZ);
  private readonly cablewayLandingAnchorPos = new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 0, CABLEWAY_HILLTOP_POS.z);
  private readonly watchtowerAnchorPos = new THREE.Vector3(ESTATE_BOUNDS.watchtowerX, 0, ESTATE_BOUNDS.watchtowerZ);
  private readonly securityAnchorPos = new THREE.Vector3(-9.25, 0, 1.2);
  private readonly hotpotAnchorPos = new THREE.Vector3(-1.8, 0.025, 2.85);
  private readonly catHomePos = new THREE.Vector3(-3.35, 0.04, 3.6);
  private readonly catSunMatPos = new THREE.Vector3(GUARD_DOG_INFO.sunMatPos.x, 0.08, GUARD_DOG_INFO.sunMatPos.z);
  private readonly dogKennelRestPos = new THREE.Vector3(-14.65, 0.01, 4.95);
  private readonly dogWelcomePos = new THREE.Vector3(-12.95, 0.01, 2.75);
  private readonly dogSunnyWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(-12.95, 0.01, 2.75),
    new THREE.Vector3(-12.05, 0.01, 3.95),
    new THREE.Vector3(-13.15, 0.01, 1.15),
  ];
  private readonly workshopAnchorPos = new THREE.Vector3(-4.9, 0, -3.55);
  private readonly workbenchAnchorPos = new THREE.Vector3(-5.3, 0, -3.55);
  private readonly radioAnchorPos = new THREE.Vector3(-4.32, 0, -3.51);
  private readonly spaAnchorPos = new THREE.Vector3(7.55, 0, 3.2);
  private readonly greenhouseAnchorPos = new THREE.Vector3(5.35, 2.05, -4.35);
  private readonly groundElevatorPos = new THREE.Vector3(-1.55, 0, -3.45);
  private readonly basementElevatorPos = new THREE.Vector3(-6.8, 0, 2.8);

  // Staircase bounds (1F y=0 at x=0.85 -> 2F y=2.05 at x=2.45, z ∈ [-2.45, -0.95])
  private readonly stairMinX = 0.85;
  private readonly stairMaxX = 2.45;
  private readonly stairMinZ = -2.45;
  private readonly stairMaxZ = -0.95;
  private readonly loftElevation = 2.05;

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.scene.background = new THREE.Color(0xb7dff6);
    this.scene.fog = new THREE.FogExp2(0xcbe8f8, 0.0052);

    this.estateAlwaysGroup.name = 'estate_always_group';
    this.exteriorShellGroup.name = 'exterior_shell_group';
    this.indoorGroundGroup.name = 'indoor_ground_group';
    this.groundFloorGroup.add(this.estateAlwaysGroup, this.exteriorShellGroup, this.indoorGroundGroup);
    this.scene.add(this.groundFloorGroup);
    this.scene.add(this.basementFloorGroup);

    this.buildLighting();
    this.buildGroundFloorArchitecture();
    this.buildBasementFloorArchitecture();
    this.buildStorageFurniture();
    this.buildGroundInteractiveRooms();
    this.buildBasementInteractiveRooms();
    this.buildStreetOutside();
    this.indoorGroundGroup.add(this.porchGroup);

    // Attach DecorationRenderer groups into their respective root groups
    // Yard maintains 3 active PointLights; Ground Interior maintains 6 PointLights; Basement maintains 4 PointLights!
    this.estateAlwaysGroup.add(this.decorRenderer.yardGroup);
    this.indoorGroundGroup.add(this.decorRenderer.groundGroup);
    this.basementFloorGroup.add(this.decorRenderer.basementGroup);

    this.buildPlayerAndCart();

    // Initialize active floor & spatial zone cleanly from store without elevator/door SFX
    const initState = gameStore.getState();
    this.cachedPowerDays = gameStore.getMetrics().powerDays;
    this.activeFloor = initState.safeHouseFloor;
    this.activeZone = initState.safeHouseZone;
    this.applyFloorVisibility();
    this.applyZoneVisibility(true);
    this.applyZoneLighting(0, gameStore.getWeatherVisualMode(), this.cachedPowerDays);

    const initialPose =
      this.activeFloor === 'basement'
        ? this.savedFloorPos.basement
        : this.activeZone === 'yard'
          ? this.savedYardPose
          : this.savedIndoorGroundPose;
    this.playerGroup.position.copy(initialPose.player);
    this.playerGroup.rotation.y = initialPose.yaw;
    this.cartCtrl.group.position.copy(initialPose.cart);
    this.cartCtrl.group.rotation.y = initialPose.yaw - Math.PI / 2;

    this.eventUnsubscribers.push(
      gameEvents.on('farm-changed', (payload) => this.handleFarmChangedEvent(payload)),
      gameEvents.on('dog-interacted', (payload) => this.handleDogInteractedEvent(payload)),
      gameEvents.on('dog-fish-dig', (payload) => this.handleDogFishDigEvent(payload)),
      gameEvents.on('garden-changed', (payload) => this.handleGardenChangedEvent(payload)),
      gameEvents.on('spring-water-changed', (payload) => this.handleSpringWaterChangedEvent(payload)),
      gameEvents.on('cableway-dispatched', () => this.syncCablewayVisuals()),
      gameEvents.on('cableway-unboxed', () => this.syncWithStore()),
      gameEvents.on('trigger-pond-cast', () => this.handlePondFishingAction(true)),
      gameEvents.on('travel-scene', () => this.cancelFishing(true)),
      gameEvents.on('day-advanced', () => this.cancelFishing(true))
    );

    this.syncWithStore();
    this.emitCurrentRoomIfChanged(true);
  }

  public getActiveFloor(): SafeHouseFloor {
    return this.activeFloor;
  }

  public getActiveZone(): SafeHouseZone {
    return this.activeZone;
  }

  public isFishingActive(): boolean {
    return this.fishingPhase !== 'idle';
  }

  public applyQuality(quality: GraphicsQuality): void {
    const sz = quality === 'low' ? 512 : quality === 'balanced' ? 1024 : 2048;
    this.sunDir.castShadow = true;
    if (this.sunDir.shadow.mapSize.x !== sz || this.sunDir.shadow.mapSize.y !== sz) {
      this.sunDir.shadow.mapSize.set(sz, sz);
      this.sunDir.shadow.map?.dispose();
      this.sunDir.shadow.map = null;
    }
  }

  public resetContextHint(): void {
    this.lastContextHint = '';
  }

  public getInteractiveMeshes(): THREE.Object3D[] {
    const decorVersion = this.decorRenderer.interactiveVersion;
    if (
      !this.interactiveMeshesDirty &&
      this.lastInteractiveFloor === this.activeFloor &&
      this.lastInteractiveZone === this.activeZone &&
      this.lastInteractiveCatOutdoors === this.catOutdoors &&
      this.lastInteractiveDriftActive === this.pondDriftActive &&
      this.lastInteractiveDecorVersion === decorVersion
    ) {
      return this.interactiveMeshesCache;
    }

    const out = this.interactiveMeshesCache;
    out.length = 0;

    if (this.activeFloor === 'basement') {
      for (let i = 0; i < this.basementInteractiveMeshes.length; i++) {
        out.push(this.basementInteractiveMeshes[i]);
      }
    } else if (this.activeZone === 'yard') {
      if (this.pondDriftActive && this.yardsCtrl?.pondDriftHitbox) {
        out.push(this.yardsCtrl.pondDriftHitbox);
      }
      for (let i = 0; i < this.yardInteractiveMeshes.length; i++) {
        out.push(this.yardInteractiveMeshes[i]);
      }
      if (this.catOutdoors) {
        for (let i = 0; i < this.catMeshes.length; i++) {
          out.push(this.catMeshes[i]);
        }
      }
    } else {
      for (let i = 0; i < this.groundInteractiveMeshes.length; i++) {
        out.push(this.groundInteractiveMeshes[i]);
      }
      if (!this.catOutdoors) {
        for (let i = 0; i < this.catMeshes.length; i++) {
          out.push(this.catMeshes[i]);
        }
      }
    }

    const decorMeshes = this.decorRenderer.interactiveMeshes;
    for (let i = 0; i < decorMeshes.length; i++) {
      out.push(decorMeshes[i]);
    }

    this.interactiveMeshesDirty = false;
    this.lastInteractiveFloor = this.activeFloor;
    this.lastInteractiveZone = this.activeZone;
    this.lastInteractiveCatOutdoors = this.catOutdoors;
    this.lastInteractiveDriftActive = this.pondDriftActive;
    this.lastInteractiveDecorVersion = decorVersion;
    return out;
  }

  public getPlayerFocusState(): PlayerFocusState {
    const pos = this.playerGroup.position.clone();
    const isOn2F = this.activeFloor === 'ground' && this.activeZone === 'interior' && pos.y >= 1.15;
    const roomId = getRoomAtPosition(this.activeFloor, pos.x, pos.z, this.activeZone);
    return {
      position: pos,
      roomId,
      floor: this.activeFloor,
      zone: this.activeZone,
      isOn2F,
    };
  }

  public setZone(zone: SafeHouseZone, entry?: 'front' | 'back', silent = false): void {
    if (zone !== 'yard' || entry === 'front') {
      this.cancelFishing(true);
    }
    const floorChanged = this.activeFloor !== 'ground';
    if (floorChanged) {
      this.savedFloorPos[this.activeFloor] = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
      this.activeFloor = 'ground';
      gameStore.setSafeHouseFloor('ground');
      this.applyFloorVisibility();
      this.applyFloorAtmosphere();
    }

    const prevZone = this.activeZone;
    const zoneChanged = prevZone !== zone;

    // Remember current pose before leaving old zone on ground floor
    if (!floorChanged && zoneChanged) {
      const snap = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
      if (prevZone === 'interior') {
        this.savedIndoorGroundPose = snap;
      } else {
        this.savedYardPose = snap;
      }
    }

    this.activeZone = zone;

    // Place player & trailing cart cleanly at the doorway or remembered zone pose
    if (zone === 'interior') {
      if (entry === 'front') {
        this.playerGroup.position.set(ESTATE_BOUNDS.indoorFrontSpawn.x, 0.04, ESTATE_BOUNDS.indoorFrontSpawn.z);
        this.playerGroup.rotation.y = Math.PI / 2;
        this.cartCtrl.group.position.set(ESTATE_BOUNDS.indoorFrontSpawn.x, 0.04, ESTATE_BOUNDS.indoorFrontSpawn.z + 0.72);
        this.cartCtrl.group.rotation.y = 0;
      } else if (entry === 'back') {
        this.playerGroup.position.set(ESTATE_BOUNDS.indoorBackSpawn.x, 0.04, ESTATE_BOUNDS.indoorBackSpawn.z);
        this.playerGroup.rotation.y = -Math.PI / 2;
        this.cartCtrl.group.position.set(ESTATE_BOUNDS.indoorBackSpawn.x, 0.04, ESTATE_BOUNDS.indoorBackSpawn.z + 0.72);
        this.cartCtrl.group.rotation.y = -Math.PI;
      } else if (zoneChanged || floorChanged) {
        this.playerGroup.position.copy(this.savedIndoorGroundPose.player);
        this.playerGroup.rotation.y = this.savedIndoorGroundPose.yaw;
        this.cartCtrl.group.position.copy(this.savedIndoorGroundPose.cart);
        this.cartCtrl.group.rotation.y = this.savedIndoorGroundPose.yaw - Math.PI / 2;
      }
      this.savedIndoorGroundPose = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
    } else {
      if (entry === 'front') {
        const fromInterior = prevZone === 'interior' && !floorChanged;
        const spawn = fromInterior ? ESTATE_BOUNDS.frontYardDoorOut : ESTATE_BOUNDS.frontYardDoorOut;
        const yaw = fromInterior ? -Math.PI / 2 : Math.PI / 2;
        const cartX = fromInterior ? spawn.x + 0.65 : spawn.x - 0.85;
        const cartZ = fromInterior ? spawn.z - 0.68 : spawn.z;
        this.playerGroup.position.set(spawn.x, 0.04, spawn.z);
        this.playerGroup.rotation.y = yaw;
        this.cartCtrl.group.position.set(cartX, 0.04, cartZ);
        this.cartCtrl.group.rotation.y = yaw - Math.PI / 2;
      } else if (entry === 'back') {
        this.playerGroup.position.set(ESTATE_BOUNDS.backYardSpawn.x, 0.04, ESTATE_BOUNDS.backYardSpawn.z);
        this.playerGroup.rotation.y = Math.PI / 2;
        this.cartCtrl.group.position.set(ESTATE_BOUNDS.backYardSpawn.x - 0.68, 0.04, ESTATE_BOUNDS.backYardSpawn.z + 0.68);
        this.cartCtrl.group.rotation.y = 0;
      } else if (zoneChanged || floorChanged) {
        this.playerGroup.position.copy(this.savedYardPose.player);
        this.playerGroup.rotation.y = this.savedYardPose.yaw;
        this.cartCtrl.group.position.copy(this.savedYardPose.cart);
        this.cartCtrl.group.rotation.y = this.savedYardPose.yaw - Math.PI / 2;
      }
      this.savedYardPose = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
    }

    this.savedFloorPos.ground = {
      player: this.playerGroup.position.clone(),
      cart: this.cartCtrl.group.position.clone(),
      yaw: this.playerGroup.rotation.y,
    };

    const snapNow = silent || !zoneChanged;
    this.applyZoneVisibility(snapNow);
    this.syncOrangeCatZone(gameStore.getWeatherVisualMode());
    this.applyZoneLighting(performance.now() * 0.0025);

    if (!silent && zoneChanged) {
      sfx.playOpenFridge();
      if (zone === 'interior') {
        const msgPos = entry === 'back' ? this.backDoorAnchorPos.clone() : this.doorAnchorPos.clone();
        this.onFloatMsg(msgPos.add(new THREE.Vector3(0, 2.4, 0)), '🏠 进入山顶安全屋！', '#ffe699');
      } else {
        const msgPos = entry === 'back' ? this.backDoorAnchorPos.clone() : this.doorAnchorPos.clone();
        this.onFloatMsg(
          msgPos.add(new THREE.Vector3(0, 2.4, 0)),
          entry === 'back' ? '🎋 步入后院园林' : '🌻 走出前院',
          entry === 'back' ? '#8ef5e8' : '#a8f58e'
        );
      }
    }

    gameStore.setSafeHouseZone(this.activeZone);
    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
    if (!silent || zoneChanged || floorChanged) {
      gameEvents.emit('safehouse-zone-changed', this.activeZone);
    }
    this.emitCurrentRoomIfChanged(true);
  }

  public enterFrontYardOnReturn(): void {
    this.cancelFishing(true);
    this.activeFloor = 'ground';
    this.activeZone = 'yard';
    this.doorShakeTimer = 0;
    this.lastContextHint = '';

    if (this.decorRenderer.isDecorMode()) {
      this.decorRenderer.setDecorMode(false);
      this.selectedDecorSlotId = null;
      this.decorRenderer.setSelectedSlot(null);
    }

    const spawnX = ESTATE_BOUNDS.frontYardSpawn.x;
    const spawnZ = ESTATE_BOUNDS.frontYardSpawn.z;
    this.playerGroup.position.set(spawnX, 0.04, spawnZ);
    this.playerGroup.rotation.y = Math.PI / 2;
    this.cartCtrl.group.position.set(spawnX - 0.9, 0.04, spawnZ);
    this.cartCtrl.group.rotation.y = 0;

    this.savedYardPose = {
      player: this.playerGroup.position.clone(),
      cart: this.cartCtrl.group.position.clone(),
      yaw: Math.PI / 2,
    };
    this.savedFloorPos.ground = {
      player: this.playerGroup.position.clone(),
      cart: this.cartCtrl.group.position.clone(),
      yaw: Math.PI / 2,
    };

    this.applyFloorVisibility();
    this.applyFloorAtmosphere();
    this.applyZoneVisibility(true);
    this.syncOrangeCatZone(gameStore.getWeatherVisualMode());
    this.applyZoneLighting(performance.now() * 0.0025);

    gameStore.setSafeHouseFloor('ground');
    gameStore.setSafeHouseZone('yard');
    gameEvents.emit('safehouse-zone-changed', 'yard');
    this.emitCurrentRoomIfChanged(true);
  }

  public setFloor(floor: SafeHouseFloor, fromElevator = false): void {
    const changed = this.activeFloor !== floor;
    if (changed || floor !== 'ground') {
      this.cancelFishing(true);
    }

    if (changed) {
      // Save current pose before leaving old floor
      const snap = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
      this.savedFloorPos[this.activeFloor] = snap;
      if (this.activeFloor === 'ground') {
        if (this.activeZone === 'interior') this.savedIndoorGroundPose = snap;
        else this.savedYardPose = snap;
      }
      this.activeFloor = floor;
      sfx.playElevatorHum();
    }

    if (fromElevator && floor === 'ground' && this.activeZone !== 'interior') {
      this.activeZone = 'interior';
      gameStore.setSafeHouseZone('interior');
      gameEvents.emit('safehouse-zone-changed', 'interior');
    }

    this.applyFloorVisibility();
    this.applyFloorAtmosphere();
    this.applyZoneVisibility(true);
    this.syncOrangeCatZone(gameStore.getWeatherVisualMode());
    this.applyZoneLighting(performance.now() * 0.0025);

    if (fromElevator) {
      if (floor === 'ground') {
        this.playerGroup.position.set(-1.55, 0.04, -1.95);
        this.playerGroup.rotation.y = 0;
        this.cartCtrl.group.position.set(-2.35, 0.04, -1.85);
        this.cartCtrl.group.rotation.y = -Math.PI / 2;
        this.elevatorBounce = 1.0;
        this.onFloatMsg(new THREE.Vector3(-1.55, 2.3, -3.45), '⬆ 抵达 1F 生活层！', '#ffe699');
        this.savedIndoorGroundPose = {
          player: this.playerGroup.position.clone(),
          cart: this.cartCtrl.group.position.clone(),
          yaw: this.playerGroup.rotation.y,
        };
      } else {
        this.playerGroup.position.set(-4.85, 0.04, 2.75);
        this.playerGroup.rotation.y = Math.PI * 0.5;
        this.cartCtrl.group.position.set(-5.65, 0.04, 3.15);
        this.cartCtrl.group.rotation.y = 0;
        this.elevatorBounce = 1.0;
        this.onFloatMsg(new THREE.Vector3(-6.8, 2.3, 2.8), '⬇ 抵达 B1 地下战备库！', '#7cecff');
      }
      this.savedFloorPos[floor] = {
        player: this.playerGroup.position.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: this.playerGroup.rotation.y,
      };
    } else if (changed) {
      const pose =
        floor === 'basement'
          ? this.savedFloorPos.basement
          : this.activeZone === 'yard'
            ? this.savedYardPose
            : this.savedIndoorGroundPose;
      this.playerGroup.position.copy(pose.player);
      this.playerGroup.rotation.y = pose.yaw;
      this.cartCtrl.group.position.copy(pose.cart);
      this.cartCtrl.group.rotation.y = pose.yaw - Math.PI / 2;
    }

    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
    this.emitCurrentRoomIfChanged(true);
  }

  public setDecorMode(active: boolean): void {
    if (active) {
      this.cancelFishing(true);
    }
    this.decorRenderer.setDecorMode(active);
    if (!active) {
      this.selectedDecorSlotId = null;
      this.decorRenderer.setSelectedSlot(null);
    }
    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
  }

  public setSelectedDecorSlot(slotId: string | null): void {
    this.selectedDecorSlotId = slotId;
    this.decorRenderer.setSelectedSlot(slotId);
    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
  }

  public onDecorChanged(slotId: string): void {
    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
    this.decorRenderer.triggerBounce(slotId);
  }

  public resetToDefaultFloor(): void {
    this.cancelFishing(true);
    this.savedIndoorGroundPose = {
      player: new THREE.Vector3(-1.55, 0.04, 1.15),
      cart: new THREE.Vector3(-0.7, 0.04, 1.25),
      yaw: -0.35,
    };
    this.savedYardPose = {
      player: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
      cart: new THREE.Vector3(ESTATE_BOUNDS.frontYardSpawn.x - 0.9, 0.04, ESTATE_BOUNDS.frontYardSpawn.z),
      yaw: Math.PI / 2,
    };
    this.savedFloorPos.ground = {
      player: this.savedYardPose.player.clone(),
      cart: this.savedYardPose.cart.clone(),
      yaw: this.savedYardPose.yaw,
    };
    this.savedFloorPos.basement = {
      player: new THREE.Vector3(-1.1, 0.04, 1.35),
      cart: new THREE.Vector3(-2.0, 0.04, 1.55),
      yaw: 0.2,
    };
    this.activeFloor = 'ground';
    this.activeZone = gameStore.getState().safeHouseZone;
    this.doorShakeTimer = 0;
    this.doorThumpClock = 0;
    this.fenceZapClock = 0;
    this.dogJoyTimer = 0;
    this.dogJoyDuration = 0.9;
    this.catJoyTimer = 0;
    this.catJoyDuration = 2.2;
    this.hotpotBounce = 0;
    if (this.hotpotGroup) {
      this.hotpotGroup.scale.set(1, 1, 1);
    }
    this.b1FlushAnimTimer = 0;
    this.dogPatrolClock = 0;
    this.dogGuardHopClock = 0;
    this.dogGuardHopPhase = 0;
    this.dogGroup.position.copy(this.dogWelcomePos);
    this.dogGroup.rotation.y = -Math.PI * 0.5;
    this.lastContextHint = '';
    this.lastSyncedWeatherMode = null;
    this.lastSyncedIsApoc = null;
    this.lastBlackoutSelfPowered = null;
    this.cachedPowerDays = gameStore.getMetrics().powerDays;
    this.doorGroup.position.x = this.doorAnchorPos.x;
    this.applyFloorVisibility();
    this.applyFloorAtmosphere();
    this.applyZoneVisibility(true);
    this.applyZoneLighting(0);

    const startPose = this.activeZone === 'yard' ? this.savedYardPose : this.savedIndoorGroundPose;
    this.playerGroup.position.copy(startPose.player);
    this.playerGroup.rotation.y = startPose.yaw;
    this.cartCtrl.group.position.copy(startPose.cart);
    this.cartCtrl.group.rotation.y = startPose.yaw - Math.PI / 2;
    this.setDecorMode(false);
    this.syncWithStore();
    gameEvents.emit('safehouse-zone-changed', this.activeZone);
    this.emitCurrentRoomIfChanged(true);
  }

  private applyFloorAtmosphere(): void {
    if (this.activeFloor === 'basement') {
      // Keep underground B1 concrete bunker cozy and completely isolated from outdoor sky/storms
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.setHex(0x465260);
      } else {
        this.scene.background = new THREE.Color(0x465260);
      }
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.setHex(0x465260);
        this.scene.fog.density = 0.0065;
      }
      this.ambientHemi.color.setHex(0xe6f2fc);
      this.ambientHemi.groundColor.setHex(0x7a6c5a);
      this.ambientHemi.intensity = 0.96;
      this.sunDir.color.setHex(0xfff5e4);
      this.sunDir.intensity = 1.28;
    } else if (this.weatherCtrl) {
      this.weatherCtrl.setMode(gameStore.getWeatherVisualMode());
    }
  }

  private clearSteamPuffs(): void {
    for (let i = 0; i < this.steamPuffs.length; i++) {
      const p = this.steamPuffs[i];
      p.mesh.parent?.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.steamPuffs.length = 0;
  }

  private resetHiddenIndoorAnimations(): void {
    this.clearSteamPuffs();
    this.catJoyTimer = 0;
    if (this.hotpotBounce > 0) {
      this.hotpotBounce = 0;
      this.hotpotGroup?.scale.set(1, 1, 1);
    }
    for (const c3d of this.containers3D.values()) {
      if (c3d.floor === 'ground' && c3d.bouncePhase > 0) {
        c3d.bouncePhase = 0;
        c3d.group.scale.set(1, 1, 1);
      }
    }
    if (this.greenhouseBounce > 0) {
      this.greenhouseBounce = 0;
      for (const r of this.greenhouseRacks) {
        r.scale.set(0.86, 0.96, 0.92);
      }
    }
    if (this.workshopBounce > 0) {
      this.workshopBounce = 0;
      this.workshopGroup?.scale.set(1, 1, 1);
    }
    if (this.spaBounce > 0) {
      this.spaBounce = 0;
      this.spaGroup?.scale.set(1, 1, 1);
    }
    if (this.elevatorBounce > 0 && (this.activeFloor !== 'ground' || this.activeZone === 'yard')) {
      this.groundElevatorGroup?.scale.set(1, 1, 1);
    }
  }

  private resetHiddenBasementAnimations(): void {
    for (const c3d of this.containers3D.values()) {
      if (c3d.floor === 'basement' && c3d.bouncePhase > 0) {
        c3d.bouncePhase = 0;
        c3d.group.scale.set(1, 1, 1);
      }
    }
    if (this.elevatorBounce > 0 && this.activeFloor !== 'basement') {
      this.basementElevatorGroup?.scale.set(1, 1, 1);
    }
  }

  private applyFloorVisibility(): void {
    const isGround = this.activeFloor === 'ground';
    this.groundFloorGroup.visible = isGround;
    this.basementFloorGroup.visible = !isGround;
    if (!isGround) {
      this.resetHiddenIndoorAnimations();
    } else {
      this.resetHiddenBasementAnimations();
    }
  }

  private applyZoneVisibility(immediate: boolean): void {
    const isYard = this.activeZone === 'yard';
    this.indoorGroundGroup.visible = !isYard;
    if (isYard) {
      this.resetHiddenIndoorAnimations();
    }

    if (immediate) {
      this.shellAnimState = 'idle';
      this.shellAnimProgress = 1;
      this.exteriorShellGroup.position.y = 0;
      this.exteriorShellGroup.scale.set(1, 1, 1);
      this.exteriorShellGroup.visible = isYard;
    } else if (isYard) {
      this.shellAnimState = 'closing';
      this.shellAnimProgress = 0;
      this.exteriorShellGroup.visible = true;
      this.exteriorShellGroup.position.y = 1.65;
      this.exteriorShellGroup.scale.set(1, 1, 1);
    } else {
      this.shellAnimState = 'opening';
      this.shellAnimProgress = 0;
      this.exteriorShellGroup.visible = true;
      this.exteriorShellGroup.position.y = 0.08;
      this.exteriorShellGroup.scale.set(1, 1, 1);
    }
  }

  private applyZoneLighting(t: number, weatherMode?: WeatherVisualMode, powerDays?: number): void {
    const isGround = this.activeFloor === 'ground';
    const isYard = this.activeZone === 'yard';
    const resolvedWeather = weatherMode ?? gameStore.getWeatherVisualMode();
    const resolvedPowerDays = powerDays ?? this.cachedPowerDays;
    const hasPower = resolvedPowerDays > 0;
    const blackoutSelfPowered = resolvedWeather === 'blackout' && resolvedPowerDays >= 4;

    if (!isGround || isYard) {
      // Strictly cull all 5 indoor ground PointLights when outside in the yards or in basement!
      if (this.loungeLight) this.loungeLight.intensity = 0;
      if (this.airlockLight) this.airlockLight.intensity = 0;
      if (this.medbayLight) this.medbayLight.intensity = 0;
      if (this.spaLight) this.spaLight.intensity = 0;
      if (this.greenhouseLight) this.greenhouseLight.intensity = 0;

      if (this.frontYardLight) {
        this.frontYardLight.visible = isGround;
        this.frontYardLight.intensity = !isGround
          ? 0
          : !hasPower
            ? 0.35
            : resolvedWeather === 'blackout'
              ? 2.1
              : 0.9;
      }
      if (this.backYardLight) {
        this.backYardLight.visible = isGround;
        this.backYardLight.intensity = !isGround
          ? 0
          : !hasPower
            ? 0.35
            : resolvedWeather === 'blackout'
              ? 2.1
              : 0.9;
      }
    } else {
      // Indoor 1F+2F mode: disable yard lights (keep total active PointLights <= 6!)
      if (this.frontYardLight) {
        this.frontYardLight.visible = false;
        this.frontYardLight.intensity = 0;
      }
      if (this.backYardLight) {
        this.backYardLight.visible = false;
        this.backYardLight.intensity = 0;
      }

      const groundFireplaceLit = this.decorRenderer.hasLitFireplaceOnFloor('ground');
      const hearthFlicker = groundFireplaceLit ? 0.24 + Math.sin(t * 11.2) * 0.1 + Math.sin(t * 17.5) * 0.06 : 0;
      if (this.loungeLight) {
        this.loungeLight.intensity = (blackoutSelfPowered ? 2.9 + Math.sin(t * 2.2) * 0.1 : 2.6) + hearthFlicker;
      }
      if (this.airlockLight) {
        this.airlockLight.intensity = blackoutSelfPowered ? 2.3 : 2.0;
      }
      if (this.medbayLight) {
        this.medbayLight.intensity = blackoutSelfPowered ? 2.4 : 2.2;
      }
      if (this.spaLight) {
        this.spaLight.intensity = blackoutSelfPowered ? 2.4 : 2.2;
      }
      if (this.greenhouseLight) {
        this.greenhouseLight.intensity = blackoutSelfPowered ? 2.4 : 2.2;
      }
    }
  }

  private registerInteractive(
    floor: SafeHouseFloor | 'yard' | 'both_ground',
    obj: THREE.Object3D,
    target: InteractiveTarget
  ): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (floor === 'yard') {
          this.yardInteractiveMeshes.push(child);
        } else if (floor === 'both_ground') {
          this.yardInteractiveMeshes.push(child);
          this.groundInteractiveMeshes.push(child);
        } else if (floor === 'ground') {
          this.groundInteractiveMeshes.push(child);
        } else {
          this.basementInteractiveMeshes.push(child);
        }
        this.targetMap.set(child, target);
      }
    });
    this.interactiveMeshesDirty = true;
  }

  private buildLighting(): void {
    this.ambientHemi = new THREE.HemisphereLight(0xf0f8ff, 0x9c8b72, 1.08);
    this.scene.add(this.ambientHemi);

    this.sunDir = new THREE.DirectionalLight(0xfff6e6, 1.42);
    this.sunDir.position.set(10, 19, 13);
    this.sunDir.castShadow = true;
    this.sunDir.shadow.mapSize.set(2048, 2048);
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 74;
    this.sunDir.shadow.camera.left = -24;
    this.sunDir.shadow.camera.right = 24;
    this.sunDir.shadow.camera.top = 18;
    this.sunDir.shadow.camera.bottom = -16;
    this.sunDir.shadow.bias = -0.0007;
    this.scene.add(this.sunDir);

    const rim = new THREE.DirectionalLight(0xd9eeff, 0.38);
    rim.position.set(-14, 11, -10);
    this.scene.add(rim);
  }

  private makeIndustrialFloorMaterial(): THREE.MeshStandardMaterial {
    const industrialFloorTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#b5bdc4';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#b5bdc4' : '#a9b2ba';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(92, 102, 114, 0.32)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.fillRect(x + 4, y + 4, step - 8, 2);
        }
      }
    });
    return new THREE.MeshStandardMaterial({ map: industrialFloorTex, roughness: 0.62, metalness: 0.06 });
  }

  private createGroundFloorMaterials() {
    const greenhouseFloorTex = makeRoomFloorTexture(256, 256, 2.5, 2, (ctx, w, h) => {
      ctx.fillStyle = '#a8c7b8';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#a8c7b8' : '#99bba9';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(68, 96, 82, 0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.fillRect(x + 5, y + 5, step - 10, 2);
        }
      }
    });

    const ceramicTileTex = makeRoomFloorTexture(256, 256, 2.4, 2, (ctx, w, h) => {
      ctx.fillStyle = '#e8dfd2';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#f7f2e9' : '#efe7db';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(154, 138, 120, 0.26)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillRect(x + 4, y + 4, step - 8, 2);
        }
      }
    });

    return {
      industrial: this.makeIndustrialFloorMaterial(),
      greenhouse: new THREE.MeshStandardMaterial({ map: greenhouseFloorTex, roughness: 0.56, metalness: 0.04 }),
      ceramic: new THREE.MeshStandardMaterial({ map: ceramicTileTex, roughness: 0.44, metalness: 0.03 }),
      oakLounge: new THREE.MeshStandardMaterial({ map: cloneWoodTexture(2.2, 1.8), roughness: 0.52, metalness: 0.03 }),
    };
  }

  private createBasementFloorMaterials() {
    const coldTileTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#c4e3f0';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#d5eef7' : '#c6e5f2';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(96, 148, 174, 0.3)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.fillRect(x + 5, y + 5, step - 10, 3);
        }
      }
    });

    return {
      industrial: this.makeIndustrialFloorMaterial(),
      cold: new THREE.MeshStandardMaterial({ map: coldTileTex, roughness: 0.44, metalness: 0.04 }),
      oakVault: new THREE.MeshStandardMaterial({ map: cloneWoodTexture(3.4, 1.3), roughness: 0.52, metalness: 0.03 }),
      oakDry: new THREE.MeshStandardMaterial({ map: cloneWoodTexture(2.0, 1.5), roughness: 0.54, metalness: 0.03 }),
    };
  }

  private addCutawayWall(opts: {
    floor: SafeHouseFloor;
    parent: THREE.Group;
    orientation: 'z' | 'x';
    x: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    mat: THREE.Material;
    capMat: THREE.Material;
    spanMin: number;
    spanMax: number;
    mountedSlotId?: string;
    guardSlotIds?: string[];
    minScaleY?: number;
    accentFace?: { mat: THREE.Material; side: 'south' | 'east' };
  }): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(opts.x, 0, opts.z);

    const wallMesh = new THREE.Mesh(new RoundedBoxGeometry(opts.width, opts.height, opts.depth, 2, 0.03), opts.mat);
    wallMesh.position.y = opts.height / 2;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    pivot.add(wallMesh);

    const capMesh = new THREE.Mesh(
      new RoundedBoxGeometry(opts.width + 0.04, 0.075, opts.depth + 0.04, 2, 0.02),
      opts.capMat
    );
    capMesh.position.y = opts.height + 0.02;
    pivot.add(capMesh);

    if (opts.accentFace?.side === 'south') {
      const panel = new THREE.Mesh(
        new RoundedBoxGeometry(opts.width - 0.24, opts.height * 0.42, 0.035, 2, 0.01),
        opts.accentFace.mat
      );
      panel.position.set(0, opts.height * 0.24, opts.depth / 2 + 0.01);
      panel.receiveShadow = true;
      pivot.add(panel);
    }

    opts.parent.add(pivot);
    this.cutawayWalls.push({
      floor: opts.floor,
      pivot,
      orientation: opts.orientation,
      coord: opts.orientation === 'z' ? opts.z : opts.x,
      spanMin: opts.spanMin,
      spanMax: opts.spanMax,
      mountedSlotId: opts.mountedSlotId,
      guardSlotIds: opts.guardSlotIds,
      minScaleY: opts.minScaleY ?? 0.22,
    });

    return pivot;
  }

  private addAccentTube(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    lenX: number,
    lenZ: number,
    hex: number,
    intensity = 0.45
  ): void {
    const m = new THREE.Mesh(
      new RoundedBoxGeometry(lenX, 0.055, lenZ, 2, 0.015),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: hex,
        emissiveIntensity: intensity,
        roughness: 0.45,
      })
    );
    m.position.set(x, y, z);
    parent.add(m);
  }

  private addFairyStrand(
    parent: THREE.Group,
    x1: number,
    x2: number,
    z: number,
    baseY: number,
    count: number,
    bulbGeo: THREE.BufferGeometry,
    bulbMat: THREE.Material,
    wireMat: THREE.Material
  ): void {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = THREE.MathUtils.lerp(x1, x2, t);
      const sag = Math.sin(t * Math.PI * 2) * 0.18;
      const y = baseY - Math.abs(sag);
      pts.push(new THREE.Vector3(x, y + 0.05, z));
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(x, y, z);
      parent.add(b);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.013, 5, false), wireMat);
    parent.add(wire);
  }

  private createCargoElevator(direction: 'down' | 'up', _withLight = false): { group: THREE.Group; pad: THREE.Mesh } {
    const g = new THREE.Group();
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x4e5b6a, roughness: 0.58, metalness: 0.26 });
    const steelMid = new THREE.MeshStandardMaterial({ color: 0x6e7d8e, roughness: 0.55, metalness: 0.28 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 });

    // Recessed steel hydraulic shaft frame + hazard warning border
    const outerFrame = new THREE.Mesh(new RoundedBoxGeometry(2.14, 0.1, 2.14, 2, 0.025), steelDark);
    outerFrame.position.y = 0.05;
    const hazardFront = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.04, 0.13), hazardMat);
    hazardFront.position.set(0, 0.085, 1.02);
    const hazardBack = hazardFront.clone();
    hazardBack.position.z = -1.02;
    const hazardLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 1.96), hazardMat);
    hazardLeft.position.set(-1.02, 0.085, 0);
    const hazardRight = hazardLeft.clone();
    hazardRight.position.x = 1.02;
    g.add(outerFrame, hazardFront, hazardBack, hazardLeft, hazardRight);

    // Soft matte pastel cargo platform pad
    const pad = new THREE.Mesh(
      new RoundedBoxGeometry(1.76, 0.11, 1.76, 3, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0x5c6b7c,
        roughness: 0.54,
        metalness: 0.24,
      })
    );
    pad.position.y = 0.09;

    const glowRing = new THREE.Mesh(
      new RoundedBoxGeometry(1.56, 0.03, 1.56, 2, 0.015),
      new THREE.MeshStandardMaterial({
        color: direction === 'down' ? 0xe6faf3 : 0xfff4d9,
        emissive: direction === 'down' ? 0x7fd6b8 : 0xf2c66d,
        emissiveIntensity: 0.45,
        roughness: 0.36,
      })
    );
    glowRing.position.y = 0.14;
    const centerPlate = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.038, 1.36, 2, 0.015), steelMid);
    centerPlate.position.y = 0.145;
    g.add(pad, glowRing, centerPlate);

    // Rear tall hydraulic columns + overhead gantry sign + beacon (front posts kept low for zero occlusion!)
    const pistonMat = new THREE.MeshStandardMaterial({ color: 0xd8e2ec, roughness: 0.38, metalness: 0.45 });
    const bollardCapMat = new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: direction === 'down' ? 0x7fd6b8 : 0xf2c66d,
      emissiveIntensity: 0.48,
    });
    for (const px of [-0.96, 0.96]) {
      const rearCol = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.55, 12), steelMid);
      rearCol.position.set(px, 1.28, -0.92);
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 2.2, 10), pistonMat);
      piston.position.set(px, 1.15, -0.78);
      const frontBollard = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.56, 10), steelDark);
      frontBollard.position.set(px, 0.28, 0.92);
      const bollardCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), bollardCapMat);
      bollardCap.position.set(px, 0.58, 0.92);
      g.add(rearCol, piston, frontBollard, bollardCap);
    }

    // Overhead illuminated elevator gantry header
    const gantry = new THREE.Mesh(new RoundedBoxGeometry(2.12, 0.24, 0.28, 2, 0.03), steelDark);
    gantry.position.set(0, 2.55, -0.92);
    const signFace = new THREE.Mesh(
      new RoundedBoxGeometry(1.48, 0.44, 0.06, 2, 0.02),
      new THREE.MeshStandardMaterial({
        map: makeElevatorSignTexture(direction),
        emissive: 0xfff5e4,
        emissiveIntensity: 0.16,
        roughness: 0.48,
      })
    );
    signFace.position.set(0, 2.45, -0.75);

    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 10),
      new THREE.MeshStandardMaterial({
        color: 0xfff5d4,
        emissive: 0xf2b857,
        emissiveIntensity: 0.6,
      })
    );
    beacon.position.set(0, 2.75, -0.92);

    // Invisible generous click volume so clicking anywhere in the elevator shaft triggers cleanly
    const clickBox = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 2.4, 2.05),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    clickBox.position.set(0, 1.2, 0);
    clickBox.castShadow = false;
    clickBox.receiveShadow = false;

    pad.userData.noMerge = true;
    clickBox.userData.noMerge = true;
    g.add(gantry, signFace, beacon, clickBox);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== clickBox) {
        const isMainSteel = o.material === steelDark || o.material === steelMid;
        o.castShadow = isMainSteel;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(g);

    return { group: g, pad };
  }

  private buildGroundFloorArchitecture(): void {
    const root = this.indoorGroundGroup;
    const staticArchGroup = new THREE.Group();
    staticArchGroup.name = 'ground_static_arch';
    root.add(staticArchGroup);

    const concreteTex = getConcreteWallTexture();
    const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xf7f2e8, roughness: 0.82, metalness: 0.02 });
    const partitionMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xfaf5ec,
      roughness: 0.8,
      metalness: 0.02,
    });
    const warmWainscotMat = new THREE.MeshStandardMaterial({ color: 0xc9935c, roughness: 0.58, metalness: 0.03 });
    const capTrimMat = new THREE.MeshStandardMaterial({ color: 0x5c6978, roughness: 0.58, metalness: 0.2 });
    const darkBaseMat = new THREE.MeshLambertMaterial({ color: 0x58626e });
    const floors = this.createGroundFloorMaterials();

    // ==================== 1. Permanent House Foundation Pedestal (always visible in Yard & Interior!) ====================
    const plinthGroup = new THREE.Group();
    plinthGroup.name = 'house_foundation_plinth';
    const mainBase = new THREE.Mesh(optimizeRoundedBox(20.56, 0.72, 11.22, 2, 0.06), darkBaseMat);
    mainBase.position.set(0, -0.4, -0.05);
    mainBase.receiveShadow = true;
    plinthGroup.add(mainBase);

    const plinthLip = new THREE.Mesh(
      optimizeRoundedBox(20.66, 0.12, 11.32, 1, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x74808e, roughness: 0.6, metalness: 0.18 })
    );
    plinthLip.position.set(0, -0.7, -0.05);
    plinthGroup.add(plinthLip);
    mergeStaticSubtree(plinthGroup, { convertToLambert: true });
    this.estateAlwaysGroup.add(plinthGroup);

    const addFloorZone = (cx: number, cz: number, w: number, d: number, mat: THREE.Material, yTop = 0) => {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mat);
      tile.position.set(cx, yTop - 0.04, cz);
      tile.receiveShadow = true;
      staticArchGroup.add(tile);
    };

    // ==================== 2. 1F Thematic Room Floors (y = 0) ====================
    // airlock: x[-10, -5.2], z[0.2, 5.4]
    addFloorZone(-7.6, 2.8, 4.8, 5.2, floors.industrial);
    // airlock/medbay transition threshold strip: x[-10, -5.2], z[-0.4, 0.2]
    addFloorZone(-7.6, -0.1, 4.8, 0.6, floors.industrial);
    // living_lounge: x[-5.2, 2.2], z[-0.4, 5.4]
    addFloorZone(-1.5, 2.5, 7.4, 5.8, floors.oakLounge);
    // medbay_workshop: x[-10, -3.2], z[-5.4, -0.4]
    addFloorZone(-6.6, -2.9, 6.8, 5.0, floors.ceramic);
    // Central Vertical Circulation Hub: x[-3.2, 2.4], z[-5.4, -0.4]
    addFloorZone(-0.4, -2.9, 5.6, 5.0, floors.industrial);
    // spa_bathroom: x[2.2, 9.8], z[0.4, 5.4] + south-of-plinth walkway strip z[-0.4, 0.4]
    addFloorZone(6.0, 2.5, 7.6, 5.8, floors.ceramic);

    // Subtle brass-slate room transition trim strips
    const thresholdMat = new THREE.MeshStandardMaterial({ color: 0x627082, roughness: 0.34, metalness: 0.64 });
    const addTrim = (x: number, z: number, w: number, d: number) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.016, d), thresholdMat);
      strip.position.set(x, 0.008, z);
      strip.receiveShadow = true;
      staticArchGroup.add(strip);
    };
    addTrim(-7.6, -0.4, 4.8, 0.07);
    addTrim(0.0, -0.4, 4.5, 0.07);
    addTrim(2.2, 0.7, 0.07, 2.2);

    // ==================== 3. 2F Split-Level Raised Loft Plinth & Floor (y = 2.05) ====================
    // Solid architectural bunker-concrete plinth underneath 2F greenhouse (x ∈ [2.4, 9.85], z ∈ [-5.4, -0.4])
    // Zero occlusion between 1F and 2F because player cannot walk under 2F!
    const loftPlinth = new THREE.Mesh(optimizeRoundedBox(7.46, this.loftElevation, 5.04, 2, 0.05), concreteMat);
    loftPlinth.position.set(6.13, this.loftElevation / 2, -2.92);
    loftPlinth.castShadow = true;
    loftPlinth.receiveShadow = true;
    staticArchGroup.add(loftPlinth);

    // Warm architectural recessed cove light along south fascia of 2F plinth (facing 1F lounge & spa!)
    const coveRecess = new THREE.Mesh(
      optimizeRoundedBox(6.8, 0.14, 0.1, 1, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x4e5b6a, roughness: 0.6, metalness: 0.2 })
    );
    coveRecess.position.set(6.1, 1.88, -0.39);
    const coveGlow = new THREE.Mesh(
      optimizeRoundedBox(6.5, 0.06, 0.06, 1, 0.015),
      new THREE.MeshStandardMaterial({
        color: 0xfff6e0,
        emissive: 0xffcc78,
        emissiveIntensity: 0.5,
        roughness: 0.35,
      })
    );
    coveGlow.position.set(6.1, 1.88, -0.36);
    staticArchGroup.add(coveRecess, coveGlow);

    // Sleek Glass Solar-Inverter Telemetry Observation Fascia inlaid on south face of 2F plinth
    const fasciaFrame = new THREE.Mesh(
      optimizeRoundedBox(3.4, 1.02, 0.12, 1, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x526070, roughness: 0.56, metalness: 0.25 })
    );
    fasciaFrame.position.set(6.15, 1.02, -0.39);
    const fasciaBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.12, 0.78, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x2c3b4a, roughness: 0.52, metalness: 0.14 })
    );
    fasciaBack.position.set(6.15, 1.02, -0.35);
    const fasciaGlass = new THREE.Mesh(
      optimizeRoundedBox(3.18, 0.84, 0.03, 1, 0.01),
      new THREE.MeshStandardMaterial({
        color: 0xdff5f0,
        transparent: true,
        opacity: 0.24,
        roughness: 0.12,
        metalness: 0.06,
      })
    );
    fasciaGlass.position.set(6.15, 1.02, -0.31);
    staticArchGroup.add(fasciaFrame, fasciaBack, fasciaGlass);

    // Soft matte mint solar battery bars inside telemetry observation fascia
    const inverterBarMat = new THREE.MeshStandardMaterial({
      color: 0xdffaf0,
      emissive: 0x68cca4,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    for (let i = 0; i < 6; i++) {
      const h = 0.24 + (i % 3) * 0.14;
      const bar = new THREE.Mesh(optimizeRoundedBox(0.18, h, 0.04, 1, 0.01), inverterBarMat);
      bar.position.set(4.95 + i * 0.32, 0.76 + h / 2, -0.34);
      staticArchGroup.add(bar);
    }
    const solarStatusStrip = new THREE.Mesh(
      optimizeRoundedBox(0.75, 0.1, 0.04, 1, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xffecc2, emissive: 0xf2c25c, emissiveIntensity: 0.48 })
    );
    solarStatusStrip.position.set(7.15, 1.15, -0.34);
    staticArchGroup.add(solarStatusStrip);

    // 2F Sage Greenhouse Tile Floor (y = 2.05)
    addFloorZone(6.1, -2.9, 7.4, 5.0, floors.greenhouse, this.loftElevation);

    // 2F Sunlit Mint-Glass Perimeter Balustrade (south edge z = -0.45, west edge x = 2.45 with stair doorway gap)
    const glassRailMat = new THREE.MeshStandardMaterial({
      color: 0xd8f5ed,
      transparent: true,
      opacity: 0.3,
      roughness: 0.12,
      metalness: 0.04,
      depthWrite: false,
    });
    const steelPostMat = new THREE.MeshStandardMaterial({ color: 0x6c7c8c, roughness: 0.54, metalness: 0.26 });
    const railGlowMat = new THREE.MeshStandardMaterial({
      color: 0xedf8f4,
      emissive: 0x8fd6ba,
      emissiveIntensity: 0.35,
      roughness: 0.38,
    });

    const addGlassBalustrade = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      const isAlongX = Math.abs(dx) >= Math.abs(dz);
      const railH = 0.82;

      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? len : 0.045, railH - 0.08, isAlongX ? 0.045 : len),
        glassRailMat
      );
      pane.position.set(cx, this.loftElevation + railH / 2, cz);

      const topBar = new THREE.Mesh(
        optimizeRoundedBox(isAlongX ? len + 0.06 : 0.08, 0.055, isAlongX ? 0.08 : len + 0.06, 1, 0.015),
        steelPostMat
      );
      topBar.position.set(cx, this.loftElevation + railH, cz);

      const glowTrim = new THREE.Mesh(
        new THREE.BoxGeometry(isAlongX ? len : 0.025, 0.024, isAlongX ? 0.025 : len),
        railGlowMat
      );
      glowTrim.position.set(cx, this.loftElevation + 0.04, cz);

      staticArchGroup.add(pane, topBar, glowTrim);

      const posts = Math.max(2, Math.round(len / 1.8) + 1);
      for (let i = 0; i < posts; i++) {
        const t = i / (posts - 1);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, railH, 8), steelPostMat);
        post.position.set(THREE.MathUtils.lerp(x1, x2, t), this.loftElevation + railH / 2, THREE.MathUtils.lerp(z1, z2, t));
        staticArchGroup.add(post);
      }
    };

    // South glass balustrade along z = -0.45
    addGlassBalustrade(2.45, -0.45, 9.75, -0.45);
    // West glass balustrade along x = 2.45 (leaving stair entrance gap z ∈ [-2.45, -0.95]!)
    addGlassBalustrade(2.45, -5.25, 2.45, -2.45);
    addGlassBalustrade(2.45, -0.95, 2.45, -0.45);

    // ==================== 4. Walkable 1F ↔ 2F Split-Level Wood-and-Steel Staircase ====================
    // 8 solid oak treads climbing x = 0.85 (y = 0) -> x = 2.45 (y = 2.05) across z ∈ [-2.45, -0.95]
    const stairGroup = new THREE.Group();
    const treadOakMat = new THREE.MeshStandardMaterial({ color: 0xd29c64, roughness: 0.54, metalness: 0.03 });
    const stringerSteelMat = new THREE.MeshStandardMaterial({ color: 0x526070, roughness: 0.56, metalness: 0.28 });
    const stepLedMat = new THREE.MeshStandardMaterial({
      color: 0xfff6dc,
      emissive: 0xffcb78,
      emissiveIntensity: 0.45,
    });

    const stepCount = 8;
    const stairRun = this.stairMaxX - this.stairMinX; // 1.60
    const stairWidth = this.stairMaxZ - this.stairMinZ; // 1.50
    const stairCenterZ = (this.stairMinZ + this.stairMaxZ) / 2; // -1.70
    const treadRun = stairRun / stepCount;
    const riserH = this.loftElevation / stepCount;

    for (let i = 0; i < stepCount; i++) {
      const sx = this.stairMinX + (i + 0.5) * treadRun;
      const sy = (i + 1) * riserH;
      const tread = new THREE.Mesh(
        optimizeRoundedBox(treadRun + 0.05, 0.085, stairWidth - 0.08, 1, 0.015),
        treadOakMat
      );
      tread.position.set(sx, sy - 0.042, stairCenterZ);
      tread.castShadow = true;
      tread.receiveShadow = true;
      stairGroup.add(tread);

      // Solid steel riser backing so stairs feel architectural & sturdy
      const riser = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, riserH, stairWidth - 0.14),
        stringerSteelMat
      );
      riser.position.set(sx - treadRun / 2 + 0.02, sy - riserH / 2, stairCenterZ);
      stairGroup.add(riser);

      // Warm under-tread LED accent on alternating steps
      if (i % 2 === 1) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, stairWidth - 0.28), stepLedMat);
        led.position.set(sx - treadRun / 2 - 0.005, sy - 0.095, stairCenterZ);
        stairGroup.add(led);
      }
    }

    // Sloped side stringer beams + sleek glass & steel handrails along both sides of staircase
    const slopeLen = Math.hypot(stairRun, this.loftElevation);
    const slopeAngle = Math.atan2(this.loftElevation, stairRun);
    for (const railZ of [this.stairMinZ, this.stairMaxZ]) {
      const stringer = new THREE.Mesh(optimizeRoundedBox(slopeLen + 0.12, 0.18, 0.075, 1, 0.015), stringerSteelMat);
      stringer.position.set((this.stairMinX + this.stairMaxX) / 2, this.loftElevation / 2 - 0.06, railZ);
      stringer.rotation.z = slopeAngle;
      stairGroup.add(stringer);

      const handrail = new THREE.Mesh(optimizeRoundedBox(slopeLen + 0.16, 0.055, 0.065, 1, 0.015), steelPostMat);
      handrail.position.set((this.stairMinX + this.stairMaxX) / 2, this.loftElevation / 2 + 0.78, railZ);
      handrail.rotation.z = slopeAngle;
      stairGroup.add(handrail);

      const glassSide = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, 0.66, 0.035), glassRailMat);
      glassSide.position.set((this.stairMinX + this.stairMaxX) / 2, this.loftElevation / 2 + 0.39, railZ);
      glassSide.rotation.z = slopeAngle;
      stairGroup.add(glassSide);

      // Start & mid vertical balusters
      for (const frac of [0.02, 0.5, 0.98]) {
        const bx = THREE.MathUtils.lerp(this.stairMinX, this.stairMaxX, frac);
        const by = frac * this.loftElevation;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.82, 8), steelPostMat);
        post.position.set(bx, by + 0.41, railZ);
        stairGroup.add(post);
      }
    }
    staticArchGroup.add(stairGroup);

    // ==================== 5. Perimeter Cutaway Walls ====================
    // Tall North Back Wall at z = -5.45 (thickness 0.42 -> south face at -5.24, flush with slot_workshop_wall at -5.18!)
    // West section behind medbay & central hub (x ∈ [-10.05, 2.45], h = 3.9)
    const backWallWest = new THREE.Mesh(optimizeRoundedBox(12.5, 3.9, 0.42, 2, 0.05), concreteMat);
    backWallWest.position.set(-3.8, 1.95, -5.45);
    backWallWest.castShadow = true;
    backWallWest.receiveShadow = true;
    const backCapWest = new THREE.Mesh(optimizeRoundedBox(12.56, 0.1, 0.48, 1, 0.02), capTrimMat);
    backCapWest.position.set(-3.8, 3.93, -5.45);
    staticArchGroup.add(backWallWest, backCapWest);

    // East tall loft North Wall behind 2F greenhouse (x ∈ [2.45, 10.05], rises to y = 5.45!)
    const backWallLoft = new THREE.Mesh(optimizeRoundedBox(7.82, 5.45, 0.42, 2, 0.05), concreteMat);
    backWallLoft.position.set(6.35, 2.725, -5.45);
    backWallLoft.castShadow = true;
    backWallLoft.receiveShadow = true;
    const backCapLoft = new THREE.Mesh(optimizeRoundedBox(7.9, 0.1, 0.48, 1, 0.02), capTrimMat);
    backCapLoft.position.set(6.35, 5.48, -5.45);
    staticArchGroup.add(backWallLoft, backCapLoft);

    // Tall East Right Wall at x = +10.05, cleanly opened at z ∈ [-0.25, +1.35] (y ∈ [0, 2.42]) for Back Garden Glass Sliding Door!
    // North jamb (z ∈ [-0.42, -0.25])
    const rightWallJambN = new THREE.Mesh(optimizeRoundedBox(0.42, 3.9, 0.18, 1, 0.03), concreteMat);
    rightWallJambN.position.set(10.05, 1.95, -0.33);
    rightWallJambN.castShadow = true;
    rightWallJambN.receiveShadow = true;
    // Transom header above Back Garden Glass Door (z ∈ [-0.25, +1.35], y ∈ [2.42, 3.9])
    const rightWallDoorHeader = new THREE.Mesh(optimizeRoundedBox(0.42, 1.48, 1.62, 1, 0.03), concreteMat);
    rightWallDoorHeader.position.set(10.05, 3.16, 0.55);
    rightWallDoorHeader.castShadow = true;
    rightWallDoorHeader.receiveShadow = true;
    // South wall segment backing 1F Spa Bathtub (z ∈ [+1.35, +5.46])
    const rightWallSouth = new THREE.Mesh(optimizeRoundedBox(0.42, 3.9, 4.12, 2, 0.05), concreteMat);
    rightWallSouth.position.set(10.05, 1.95, 3.4);
    rightWallSouth.castShadow = true;
    rightWallSouth.receiveShadow = true;
    const rightCapSouth = new THREE.Mesh(optimizeRoundedBox(0.48, 0.1, 5.92, 1, 0.02), capTrimMat);
    rightCapSouth.position.set(10.05, 3.93, 2.52);
    staticArchGroup.add(rightWallJambN, rightWallDoorHeader, rightWallSouth, rightCapSouth);

    // North tall loft East Wall behind 2F greenhouse (z ∈ [-5.45, -0.4], h = 5.45) with sunlit skylight mullion window!
    const rightWallLoft = new THREE.Mesh(optimizeRoundedBox(0.42, 5.45, 5.1, 2, 0.05), concreteMat);
    rightWallLoft.position.set(10.05, 2.725, -2.92);
    rightWallLoft.castShadow = true;
    rightWallLoft.receiveShadow = true;
    const rightCapLoft = new THREE.Mesh(optimizeRoundedBox(0.48, 0.1, 5.16, 1, 0.02), capTrimMat);
    rightCapLoft.position.set(10.05, 5.48, -2.92);
    // Decorative sunlit loft greenhouse window panel on east wall
    const loftWindow = new THREE.Mesh(
      optimizeRoundedBox(0.08, 1.65, 2.6, 1, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xeaf8f2,
        emissive: 0xbae6d6,
        emissiveIntensity: 0.28,
        roughness: 0.32,
      })
    );
    loftWindow.position.set(9.84, 3.72, -2.9);
    staticArchGroup.add(rightWallLoft, rightCapLoft, loftWindow);

    // Left Exterior Bunker Wall (x = -10.05) flanking Armored Vault Door at z = 2.9 (opening z ∈ [2.01, 3.79])
    const leftWallBack = new THREE.Mesh(optimizeRoundedBox(0.46, 3.7, 7.5, 2, 0.05), concreteMat);
    leftWallBack.position.set(-10.05, 1.85, -1.72);
    leftWallBack.castShadow = true;
    leftWallBack.receiveShadow = true;
    const leftWallBackCap = new THREE.Mesh(optimizeRoundedBox(0.52, 0.1, 7.54, 1, 0.02), capTrimMat);
    leftWallBackCap.position.set(-10.05, 3.73, -1.72);
    staticArchGroup.add(leftWallBack, leftWallBackCap);

    const leftWallFront = new THREE.Mesh(optimizeRoundedBox(0.46, 1.05, 1.7, 2, 0.05), concreteMat);
    leftWallFront.position.set(-10.05, 0.525, 4.62);
    leftWallFront.castShadow = true;
    leftWallFront.receiveShadow = true;
    const leftWallFrontCap = new THREE.Mesh(optimizeRoundedBox(0.52, 0.08, 1.74, 1, 0.02), capTrimMat);
    leftWallFrontCap.position.set(-10.05, 1.08, 4.62);
    staticArchGroup.add(leftWallFront, leftWallFrontCap);

    // Slim Perimeter Front Cutaway Lip (z = +5.45, h = 0.42)
    const frontLip = new THREE.Mesh(optimizeRoundedBox(20.52, 0.42, 0.24, 1, 0.03), partitionMat);
    frontLip.position.set(0, 0.21, 5.45);
    frontLip.castShadow = true;
    frontLip.receiveShadow = true;
    const frontLipCap = new THREE.Mesh(optimizeRoundedBox(20.58, 0.06, 0.28, 1, 0.015), capTrimMat);
    frontLipCap.position.set(0, 0.44, 5.45);
    staticArchGroup.add(frontLip, frontLipCap);

    // ==================== 6. 1F Interior Dynamic Cutaway Partition & Feature Walls ====================
    // A. Living Lounge North Feature Accent Wall (x ∈ [-5.2, -2.2], z = -0.4, height = 2.65)
    // Backs slot_lounge_wall at (-3.2, 1.72, -0.22) & slot_lounge_fireplace at (-3.2, 0, 0.3)!
    this.addCutawayWall({
      floor: 'ground',
      parent: root,
      orientation: 'z',
      x: -3.7,
      z: -0.4,
      width: 3.0,
      height: 2.65,
      depth: 0.26,
      mat: partitionMat,
      capMat: capTrimMat,
      spanMin: -5.2,
      spanMax: -2.2,
      mountedSlotId: 'slot_lounge_wall',
      guardSlotIds: ['slot_lounge_wall', 'slot_lounge_fireplace'],
      accentFace: { mat: warmWainscotMat, side: 'south' },
    });

    // B. Airlock / Living Lounge Divider (x = -5.2, z ∈ [1.15, 5.4], doorway at z ∈ [-0.4, 1.15])
    this.addCutawayWall({
      floor: 'ground',
      parent: root,
      orientation: 'x',
      x: -5.2,
      z: 3.275,
      width: 0.22,
      height: 1.55,
      depth: 4.25,
      mat: partitionMat,
      capMat: capTrimMat,
      spanMin: 1.15,
      spanMax: 5.4,
    });

    // C. Living Lounge / Spa Bathroom Divider (x = 2.2, z ∈ [1.85, 5.4], doorway at z ∈ [-0.4, 1.85])
    this.addCutawayWall({
      floor: 'ground',
      parent: root,
      orientation: 'x',
      x: 2.2,
      z: 3.625,
      width: 0.22,
      height: 1.65,
      depth: 3.55,
      mat: partitionMat,
      capMat: capTrimMat,
      spanMin: 1.85,
      spanMax: 5.4,
    });

    // D. Airlock / Medbay Divider (z = -0.4, x ∈ [-10.0, -7.2], doorway at x ∈ [-7.2, -5.2])
    this.addCutawayWall({
      floor: 'ground',
      parent: root,
      orientation: 'z',
      x: -8.6,
      z: -0.4,
      width: 2.8,
      height: 1.85,
      depth: 0.22,
      mat: partitionMat,
      capMat: capTrimMat,
      spanMin: -10.0,
      spanMax: -7.2,
    });

    // E. Medbay / Central Hub Divider (x = -3.2, z ∈ [-5.4, -2.35], passage at z ∈ [-2.35, -0.4])
    this.addCutawayWall({
      floor: 'ground',
      parent: root,
      orientation: 'x',
      x: -3.2,
      z: -3.875,
      width: 0.22,
      height: 2.35,
      depth: 3.05,
      mat: partitionMat,
      capMat: capTrimMat,
      spanMin: -5.4,
      spanMax: -2.35,
    });

    // ==================== 7. Industrial Wall Pipes, Accent LEDs & Warm Pendant / Fairy Lights ====================
    const pipeSteel = new THREE.MeshStandardMaterial({ color: 0x4b5666, roughness: 0.36, metalness: 0.72 });
    const pipeCopper = new THREE.MeshStandardMaterial({ color: 0xa66942, roughness: 0.34, metalness: 0.65 });

    const pipeBack1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12.1, 8), pipeSteel);
    pipeBack1.rotation.z = Math.PI / 2;
    pipeBack1.position.set(-3.8, 3.52, -5.16);
    const pipeBack2 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 11.9, 8), pipeCopper);
    pipeBack2.rotation.z = Math.PI / 2;
    pipeBack2.position.set(-3.8, 3.3, -5.18);
    const pipeRightSpa = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 5.4, 8), pipeCopper);
    pipeRightSpa.rotation.x = Math.PI / 2;
    pipeRightSpa.position.set(9.78, 3.45, 2.5);
    staticArchGroup.add(pipeBack1, pipeBack2, pipeRightSpa);

    // Signature room soft pastel accent tubes (calm matte daylight lighting!)
    // Medbay soft mint LED accent
    this.addAccentTube(staticArchGroup, -6.6, 3.06, -5.18, 5.4, 0.08, 0x78d9a8, 0.45);
    // 2F Greenhouse warm sunlit white/mint crown strip (ZERO magenta neon!)
    this.addAccentTube(staticArchGroup, 5.55, 4.92, -5.18, 5.6, 0.08, 0xfff6dc, 0.5);
    // 1F Spa warm peach wall halo strip (south of Back Garden Glass Sliding Door)
    this.addAccentTube(staticArchGroup, 9.78, 2.82, 3.45, 0.08, 3.35, 0xffd9bd, 0.45);

    // Warm fairy lights + twin brass pendant lamps in Living Lounge (batched in staticArchGroup!)
    const bulbGeo = new THREE.SphereGeometry(0.078, 8, 8);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7da,
      emissive: 0xffc86e,
      emissiveIntensity: 0.65,
      roughness: 0.32,
    });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.75 });

    // Draped warm festoon strand across Living Lounge ceiling arch & Medbay back wall
    this.addFairyStrand(staticArchGroup, -4.9, 1.85, 0.25, 3.06, 9, bulbGeo, bulbMat, wireMat);
    this.addFairyStrand(staticArchGroup, -9.5, -3.6, -5.14, 3.24, 7, bulbGeo, bulbMat, wireMat);

    // Twin warm brass pendant lamps over Living Lounge hotpot!
    const pendantCordMat = new THREE.MeshStandardMaterial({ color: 0x3b444f });
    const pendantShadeMat = new THREE.MeshStandardMaterial({
      color: 0xdfa64d,
      roughness: 0.48,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    for (const [lx, lz] of [
      [-2.45, 2.65],
      [-0.95, 3.05],
    ]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.55, 6), pendantCordMat);
      cord.position.set(lx, 4.14, lz);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.25, 14, 1, true), pendantShadeMat);
      shade.position.set(lx, 3.36, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), bulbMat);
      bulb.position.set(lx, 3.25, lz);
      staticArchGroup.add(cord, shade, bulb);
    }

    // Batch all static 1F+2F architecture meshes to dramatically cut draw calls!
    mergeStaticSubtree(staticArchGroup);

    const loungeLight = new THREE.PointLight(0xffdfab, 2.6, 12.2, 1.35);
    loungeLight.position.set(-1.8, 3.05, 2.65);
    this.loungeLight = loungeLight;
    root.add(loungeLight);

    // ==================== 8. Heavy Riveted Armored Vault Door at (-10.0, 0, 2.9) ====================
    this.doorGroup = new THREE.Group();
    this.doorGroup.position.copy(this.doorAnchorPos);

    const doorFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.58, 2.72, 1.78, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x526070, roughness: 0.58, metalness: 0.28 })
    );
    doorFrame.position.y = 1.36;
    const doorSlab = new THREE.Mesh(
      new RoundedBoxGeometry(0.64, 2.46, 1.46, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x6f7e8e, roughness: 0.54, metalness: 0.3 })
    );
    doorSlab.position.y = 1.25;

    const rivetMat = new THREE.MeshStandardMaterial({ color: 0x9aa7b4, roughness: 0.45, metalness: 0.4 });
    for (const rz of [-0.56, 0.56]) {
      for (const ry of [0.55, 1.25, 1.95]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), rivetMat);
        rivet.position.set(-0.33, ry, rz);
        this.doorGroup.add(rivet);
      }
    }
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.032, 8, 16), rivetMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0.34, 1.18, 0.32);
    this.doorGroup.add(wheel);

    const peephole = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.38, 0.34, 2, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0xffecc2,
        emissive: 0xffc66e,
        emissiveIntensity: 0.42,
        roughness: 0.35,
      })
    );
    peephole.position.set(0, 1.78, 0);

    const hazard = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.24, 1.46, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.62 })
    );
    hazard.position.y = 0.14;

    const amberLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d4,
      emissive: 0xffc86e,
      emissiveIntensity: 0.65,
    });
    const doorLampOut = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), amberLampMat);
    doorLampOut.scale.set(1.2, 0.75, 1.4);
    doorLampOut.position.set(-0.34, 2.86, 0);
    const doorLampIn = doorLampOut.clone();
    doorLampIn.position.set(0.34, 2.86, 0);

    const airlockLight = new THREE.PointLight(0xffe8c2, 2.0, 9.2, 1.4);
    airlockLight.position.set(-8.5, 2.8, 3.0);
    this.airlockLight = airlockLight;
    root.add(airlockLight);

    this.doorGroup.add(doorFrame, doorSlab, peephole, hazard, doorLampOut, doorLampIn);
    this.doorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o === doorFrame || o === doorSlab;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(this.doorGroup);
    this.estateAlwaysGroup.add(this.doorGroup);
    this.registerInteractive('both_ground', this.doorGroup, { type: 'door', id: 'door', object: this.doorGroup });

    // ==================== 9. Sleek Glowing-Frame Back Garden Glass Sliding Door at (10.0, 0, 0.55) ====================
    this.backDoorGroup = new THREE.Group();
    this.backDoorGroup.name = 'back_garden_sliding_door';
    this.backDoorGroup.position.copy(this.backDoorAnchorPos);

    const frameSteelMat = new THREE.MeshStandardMaterial({ color: 0x4e5b6a, roughness: 0.56, metalness: 0.28 });
    const handleAluMat = new THREE.MeshStandardMaterial({ color: 0xd8e6f2, roughness: 0.36, metalness: 0.45 });
    const slidingGlassMat = new THREE.MeshStandardMaterial({
      color: 0xddf6f2,
      emissive: 0x8fd6c8,
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.42,
      roughness: 0.14,
      metalness: 0.06,
      depthWrite: false,
    });
    const lintelLedMat = new THREE.MeshStandardMaterial({
      color: 0xedf9f5,
      emissive: 0x84d9be,
      emissiveIntensity: 0.45,
      roughness: 0.36,
    });

    // Outer architectural perimeter frame (jambs, top header, threshold sill)
    const bdSill = new THREE.Mesh(optimizeRoundedBox(0.54, 0.08, 1.66, 1, 0.02), frameSteelMat);
    bdSill.position.y = 0.04;
    const bdHeader = new THREE.Mesh(optimizeRoundedBox(0.54, 0.14, 1.68, 1, 0.02), frameSteelMat);
    bdHeader.position.y = 2.4;
    const bdJambN = new THREE.Mesh(optimizeRoundedBox(0.52, 2.44, 0.12, 1, 0.02), frameSteelMat);
    bdJambN.position.set(0, 1.22, -0.78);
    const bdJambS = bdJambN.clone();
    bdJambS.position.z = 0.78;

    // Dual staggered sliding glass door leaves + slim dark-steel stiles
    for (const [offsetX, offsetZ] of [
      [-0.06, -0.36],
      [0.06, 0.36],
    ]) {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.18, 0.74), slidingGlassMat);
      pane.position.set(offsetX, 1.21, offsetZ);
      const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 2.24, 0.055), frameSteelMat);
      stileL.position.set(offsetX, 1.21, offsetZ - 0.36);
      const stileR = stileL.clone();
      stileR.position.z = offsetZ + 0.36;
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.76), frameSteelMat);
      railTop.position.set(offsetX, 2.29, offsetZ);
      const railBot = railTop.clone();
      railBot.position.y = 0.13;
      this.backDoorGroup.add(pane, stileL, stileR, railTop, railBot);
    }

    // Brushed aluminum vertical pull handles on BOTH indoor (-X) and outdoor (+X) faces
    for (const hx of [-0.14, 0.14]) {
      const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 8), handleAluMat);
      pull.position.set(hx, 1.15, 0.08);
      this.backDoorGroup.add(pull);
    }

    // Subtle glowing turquoise garden lintel accent strips on both sides
    const lintelIn = new THREE.Mesh(optimizeRoundedBox(0.06, 0.055, 1.44, 1, 0.015), lintelLedMat);
    lintelIn.position.set(-0.27, 2.42, 0);
    const lintelOut = lintelIn.clone();
    lintelOut.position.x = 0.27;

    // Generous invisible click box so clicking anywhere on the glass door triggers smoothly
    const backDoorHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 2.48, 1.66),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    backDoorHitbox.position.y = 1.24;
    backDoorHitbox.castShadow = false;
    backDoorHitbox.receiveShadow = false;
    backDoorHitbox.userData.noMerge = true;

    this.backDoorGroup.add(bdSill, bdHeader, bdJambN, bdJambS, lintelIn, lintelOut, backDoorHitbox);
    this.backDoorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== backDoorHitbox) {
        const m = o.material as THREE.MeshStandardMaterial | undefined;
        o.castShadow = o.material !== handleAluMat && !m?.transparent && (m?.emissiveIntensity ?? 0) < 0.3;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(this.backDoorGroup);
    this.estateAlwaysGroup.add(this.backDoorGroup);
    this.registerInteractive('both_ground', this.backDoorGroup, {
      type: 'back_door',
      id: 'back_door',
      object: this.backDoorGroup,
    });
  }

  private buildBasementFloorArchitecture(): void {
    const root = this.basementFloorGroup;
    const b1StaticArchGroup = new THREE.Group();
    b1StaticArchGroup.name = 'b1_static_arch';
    root.add(b1StaticArchGroup);

    const b1RocksGroup = new THREE.Group();
    b1RocksGroup.name = 'b1_bedrock_rocks';
    root.add(b1RocksGroup);

    const concreteTex = getConcreteWallTexture();
    const bunkerConcreteMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xd8d2c6,
      roughness: 0.84,
      metalness: 0.03,
    });
    const bunkerPartitionMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xe6e0d5,
      roughness: 0.8,
      metalness: 0.03,
    });
    const capTrimMat = new THREE.MeshStandardMaterial({ color: 0x5c6978, roughness: 0.58, metalness: 0.2 });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x505a66, roughness: 0.82, metalness: 0.06 });
    const floors = this.createBasementFloorMaterials();

    // ==================== 1. Heavy Ribbed Reinforced-Concrete Bunker Slab (20.0 × 0.72 × 10.6) ====================
    const mainBase = new THREE.Mesh(optimizeRoundedBox(20.0, 0.72, 10.6, 2, 0.08), darkBaseMat);
    mainBase.position.set(0, -0.4, 0);
    mainBase.receiveShadow = true;
    b1StaticArchGroup.add(mainBase);

    const foundationLip = new THREE.Mesh(
      optimizeRoundedBox(20.16, 0.14, 10.76, 1, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x6c7785, roughness: 0.6, metalness: 0.18 })
    );
    foundationLip.position.set(0, -0.71, 0);
    b1StaticArchGroup.add(foundationLip);

    // Structural concrete buttress ribs along south slab edge for unmistakable B1 mega-bunker identity
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x667280, roughness: 0.68, metalness: 0.14 });
    for (let rx = -8.4; rx <= 8.4; rx += 2.8) {
      const rib = new THREE.Mesh(optimizeRoundedBox(0.42, 0.7, 0.24, 1, 0.03), ribMat);
      rib.position.set(rx, -0.36, 5.26);
      b1StaticArchGroup.add(rib);
    }

    // ==================== 1B. Mountain Bedrock Cavern Framing (batched Lambert, castShadow = false!) ====================
    const bedrockDarkMat = new THREE.MeshLambertMaterial({
      color: 0x7c7468,
      flatShading: true,
    });
    const bedrockMidMat = new THREE.MeshLambertMaterial({
      color: 0x948b7e,
      flatShading: true,
    });
    const bedrockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const addRockOutcrop = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rotY: number,
      alt = false
    ) => {
      const rock = new THREE.Mesh(bedrockGeo, alt ? bedrockMidMat : bedrockDarkMat);
      rock.position.set(x, y, z);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(0.18 * (alt ? 1 : -1), rotY, 0.12 * (alt ? -1 : 1));
      rock.castShadow = false;
      rock.receiveShadow = true;
      b1RocksGroup.add(rock);
    };

    // North exterior granite strata behind z = -5.45
    const northRocks: [number, number, number, number, number, number][] = [
      [-9.2, 1.35, -5.75, 1.65, 2.3, 0.95],
      [-6.5, 1.7, -5.85, 2.1, 2.65, 1.05],
      [-3.4, 1.45, -5.72, 1.9, 2.25, 0.92],
      [-0.3, 1.85, -5.9, 2.25, 2.85, 1.1],
      [2.8, 1.5, -5.78, 1.95, 2.4, 0.98],
      [5.9, 1.75, -5.85, 2.15, 2.7, 1.05],
      [9.0, 1.4, -5.72, 1.75, 2.35, 0.95],
    ];
    northRocks.forEach(([x, y, z, sx, sy, sz], i) => addRockOutcrop(x, y, z, sx, sy, sz, i * 0.72, i % 2 === 0));

    // West & East exterior mountain cavern walls flanking x = ±10.2
    const sideZs = [-4.4, -2.0, 0.4, 2.8, 4.6];
    sideZs.forEach((rz, i) => {
      const isFront = i >= 3;
      const hWest = isFront ? 1.05 : 2.15 + (i % 2) * 0.45;
      const hEast = isFront ? 1.25 : 2.3 + ((i + 1) % 2) * 0.5;
      addRockOutcrop(-10.45, hWest * 0.45 - 0.15, rz, 0.88, hWest, 1.65, 0.4 + i * 0.65, i % 2 === 0);
      addRockOutcrop(10.42, hEast * 0.45 - 0.15, rz, 0.9, hEast, 1.68, -0.5 + i * 0.58, i % 2 === 1);
    });

    // Subterranean bedrock base boulders clinging beneath the concrete slab
    for (let bx = -8.8; bx <= 8.8; bx += 2.95) {
      addRockOutcrop(bx, -1.02, 5.15, 1.65, 0.58, 0.72, bx * 0.35, Math.abs(Math.round(bx)) % 2 === 0);
    }

    // Batch all 23 exterior granite bedrock rocks into 2 lightweight Lambert draw calls!
    mergeStaticSubtree(b1RocksGroup, { convertToLambert: true });

    const addFloorZone = (cx: number, cz: number, w: number, d: number, mat: THREE.Material) => {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mat);
      tile.position.set(cx, -0.04, cz);
      tile.receiveShadow = true;
      b1StaticArchGroup.add(tile);
    };

    // ==================== 2. B1 Room Floor Zones (y = 0) ====================
    // dry_vault: x[-9.6, -2.8], z[-4.8, 0.2]
    addFloorZone(-6.2, -2.3, 6.8, 5.0, floors.oakDry);
    // cold_storage: x[-2.8, 3.6], z[-4.8, 0.2]
    addFloorZone(0.4, -2.3, 6.4, 5.0, floors.cold);
    // utility_room: x[3.6, 9.6], z[-4.8, 0.2]
    addFloorZone(6.6, -2.3, 6.0, 5.0, floors.industrial);
    // Central east-west bunker service aisle: x[-9.6, 9.6], z[0.2, 0.8]
    addFloorZone(0, 0.5, 19.2, 0.6, floors.industrial);
    // B1 Elevator & Landing Zone: x[-9.6, -3.2], z[0.8, 4.8]
    addFloorZone(-6.4, 2.8, 6.4, 4.0, floors.industrial);
    // vault_lounge: x[-3.2, 9.6], z[0.8, 4.8] -> warm oak-inlay bunker sanctuary!
    addFloorZone(3.2, 2.8, 12.8, 4.0, floors.oakVault);

    // Brushed steel aisle strips + subtle yellow-black caution border near elevator
    const thresholdMat = new THREE.MeshStandardMaterial({ color: 0x5c6a7a, roughness: 0.36, metalness: 0.62 });
    const aisleNorth = new THREE.Mesh(new THREE.BoxGeometry(19.0, 0.016, 0.06), thresholdMat);
    aisleNorth.position.set(0, 0.008, 0.2);
    const aisleSouth = aisleNorth.clone();
    aisleSouth.position.z = 0.8;
    b1StaticArchGroup.add(aisleNorth, aisleSouth);

    // ==================== 3. B1 Reinforced Concrete Bunker Walls ====================
    // Tall North Back Wall at z = -4.95, h = 3.9, depth = 0.46 (south face = -4.72, flush with slot_b1_dry_wall at -4.62!)
    const backWall = new THREE.Mesh(optimizeRoundedBox(19.72, 3.9, 0.46, 2, 0.05), bunkerConcreteMat);
    backWall.position.set(0, 1.95, -4.95);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    const backCap = new THREE.Mesh(optimizeRoundedBox(19.8, 0.1, 0.52, 1, 0.02), capTrimMat);
    backCap.position.set(0, 3.93, -4.95);
    b1StaticArchGroup.add(backWall, backCap);

    // Tall East Right Wall at x = +9.60, h = 3.9, thickness = 0.46 (west face = +9.37, flush with slot_b1_bunker_wall at +9.28!)
    const rightWall = new THREE.Mesh(optimizeRoundedBox(0.46, 3.9, 10.22, 2, 0.05), bunkerConcreteMat);
    rightWall.position.set(9.6, 1.95, 0.04);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    const rightCap = new THREE.Mesh(optimizeRoundedBox(0.52, 0.1, 10.3, 1, 0.02), capTrimMat);
    rightCap.position.set(9.6, 3.93, 0.04);
    b1StaticArchGroup.add(rightWall, rightCap);

    // Tall West Left Bunker Wall at x = -9.65, h = 3.6
    const leftWall = new THREE.Mesh(optimizeRoundedBox(0.46, 3.6, 10.22, 2, 0.05), bunkerConcreteMat);
    leftWall.position.set(-9.65, 1.8, 0.04);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    const leftCap = new THREE.Mesh(optimizeRoundedBox(0.52, 0.1, 10.3, 1, 0.02), capTrimMat);
    leftCap.position.set(-9.65, 3.63, 0.04);
    b1StaticArchGroup.add(leftWall, leftCap);

    // Low Cutaway Front Curb at z = +5.0, h = 0.42
    const frontCurb = new THREE.Mesh(optimizeRoundedBox(19.72, 0.42, 0.26, 1, 0.03), bunkerPartitionMat);
    frontCurb.position.set(0, 0.21, 5.0);
    frontCurb.castShadow = true;
    frontCurb.receiveShadow = true;
    const frontCurbCap = new THREE.Mesh(optimizeRoundedBox(19.8, 0.06, 0.3, 1, 0.015), capTrimMat);
    frontCurbCap.position.set(0, 0.44, 5.0);
    b1StaticArchGroup.add(frontCurb, frontCurbCap);

    // Reinforced structural concrete beam pilasters along north back wall (clear of slot_b1_dry_wall at x = -6.4)
    for (const px of [-9.2, -2.8, 3.6, 9.2]) {
      const pilaster = new THREE.Mesh(optimizeRoundedBox(0.32, 3.88, 0.26, 1, 0.03), ribMat);
      pilaster.position.set(px, 1.94, -4.66);
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      b1StaticArchGroup.add(pilaster);
    }

    // ==================== 4. B1 Dynamic Cutaway Interior Dividers ====================
    // dry_vault / cold_storage divider at x = -2.8 (z ∈ [-4.8, -0.9])
    this.addCutawayWall({
      floor: 'basement',
      parent: root,
      orientation: 'x',
      x: -2.8,
      z: -2.85,
      width: 0.24,
      height: 2.45,
      depth: 3.9,
      mat: bunkerPartitionMat,
      capMat: capTrimMat,
      spanMin: -4.8,
      spanMax: -0.9,
    });

    // cold_storage / utility_room divider at x = 3.6 (z ∈ [-4.8, -0.9])
    this.addCutawayWall({
      floor: 'basement',
      parent: root,
      orientation: 'x',
      x: 3.6,
      z: -2.85,
      width: 0.24,
      height: 2.45,
      depth: 3.9,
      mat: bunkerPartitionMat,
      capMat: capTrimMat,
      spanMin: -4.8,
      spanMax: -0.9,
    });

    // B1 Elevator Landing / vault_lounge divider at x = -3.2 (z ∈ [2.2, 4.8], wide opening z ∈ [0.2, 2.2])
    this.addCutawayWall({
      floor: 'basement',
      parent: root,
      orientation: 'x',
      x: -3.2,
      z: 3.5,
      width: 0.22,
      height: 1.45,
      depth: 2.6,
      mat: bunkerPartitionMat,
      capMat: capTrimMat,
      spanMin: 2.2,
      spanMax: 4.8,
    });

    // ==================== 5. B1 Industrial Ceiling Pipes, Bulkhead Lamps & Room LED Strips ====================
    const pipeSteel = new THREE.MeshStandardMaterial({ color: 0x4b5868, roughness: 0.34, metalness: 0.74 });
    const pipeCopper = new THREE.MeshStandardMaterial({ color: 0xa66942, roughness: 0.34, metalness: 0.65 });

    const pipeN1 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 18.9, 8), pipeSteel);
    pipeN1.rotation.z = Math.PI / 2;
    pipeN1.position.set(0, 3.54, -4.65);
    const pipeN2 = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 18.7, 8), pipeCopper);
    pipeN2.rotation.z = Math.PI / 2;
    pipeN2.position.set(0, 3.28, -4.67);
    const pipeE1 = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 9.6, 8), pipeSteel);
    pipeE1.rotation.x = Math.PI / 2;
    pipeE1.position.set(9.3, 3.52, 0);
    const pipeW1 = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 9.5, 8), pipeCopper);
    pipeW1.rotation.x = Math.PI / 2;
    pipeW1.position.set(-9.34, 3.24, 0);
    b1StaticArchGroup.add(pipeN1, pipeN2, pipeE1, pipeW1);

    // Soft warm bunker bulkhead wall lights along north & west concrete walls
    const bulkheadMat = new THREE.MeshStandardMaterial({
      color: 0xfff6dd,
      emissive: 0xffd58a,
      emissiveIntensity: 0.62,
      roughness: 0.36,
    });
    for (const bx of [-6.4, 0.4, 6.6]) {
      const cage = new THREE.Mesh(optimizeRoundedBox(0.46, 0.16, 0.18, 1, 0.03), capTrimMat);
      cage.position.set(bx, 3.12, -4.68);
      const lens = new THREE.Mesh(optimizeRoundedBox(0.36, 0.09, 0.12, 1, 0.02), bulkheadMat);
      lens.position.set(bx, 3.11, -4.62);
      b1StaticArchGroup.add(cage, lens);
    }

    // Room-specific soft matte pastel accent tubes in B1
    // dry_vault warm butter warehouse strip
    this.addAccentTube(b1StaticArchGroup, -6.4, 2.94, -4.66, 4.8, 0.08, 0xffe3a8, 0.45);
    // cold_storage pastel ice-blue strip
    this.addAccentTube(b1StaticArchGroup, 0.4, 2.94, -4.66, 5.2, 0.08, 0x9eddf2, 0.45);
    // utility_room soft mint strip
    this.addAccentTube(b1StaticArchGroup, 6.6, 2.94, -4.66, 4.8, 0.08, 0x7fd6ba, 0.45);
    // vault_lounge warm honey-apricot sanctuary crown accent along east wall
    this.addAccentTube(b1StaticArchGroup, 9.3, 3.16, 2.8, 0.08, 3.6, 0xffcf99, 0.45);

    // Dry vault warm hanging warehouse lamp (#fff0d4)
    const dryShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.24, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x6c7a88, roughness: 0.56, metalness: 0.25, side: THREE.DoubleSide })
    );
    dryShade.position.set(-6.4, 3.25, -2.5);
    const dryBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bulkheadMat);
    dryBulb.position.set(-6.4, 3.14, -2.5);
    b1StaticArchGroup.add(dryShade, dryBulb);

    const dryLight = new THREE.PointLight(0xfff0d4, 2.4, 10.6, 1.38);
    dryLight.position.set(-6.4, 2.92, -2.4);
    root.add(dryLight);

    // Single shared soft ice-blue PointLight illuminating both B1 commercial double-door freezers (keeps B1 total <= 4 PointLights!)
    const coldStorageLight = new THREE.PointLight(0xdbf5ff, 2.0, 9.8, 1.4);
    coldStorageLight.position.set(0.35, 1.85, -2.55);
    this.coldStorageLight = coldStorageLight;
    root.add(coldStorageLight);

    // Vault Lounge cozy warm sanctuary light + warm fairy light strand!
    const bulbGeo = new THREE.SphereGeometry(0.075, 8, 8);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff6e2,
      emissive: 0xffc878,
      emissiveIntensity: 0.65,
      roughness: 0.34,
    });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.75 });
    this.addFairyStrand(b1StaticArchGroup, -2.4, 8.8, 1.05, 3.18, 10, bulbGeo, bulbMat, wireMat);

    // Batch all static B1 bunker architecture meshes to slash draw calls!
    mergeStaticSubtree(b1StaticArchGroup);

    const vaultLight = new THREE.PointLight(0xfff2dc, 2.4, 12.2, 1.38);
    vaultLight.position.set(3.4, 3.05, 2.8);
    this.vaultLight = vaultLight;
    root.add(vaultLight);
  }

  private buildStorageFurniture(): void {
    // Exact Scheme 3A placement for ALL 9 SAFE_HOUSE_CONTAINERS across Ground (3) & Basement (6)!
    const layout: Record<string, { x: number; z: number; rotY: number; floor: SafeHouseFloor }> = {
      // Ground 1F
      snack_1: { x: -4.55, z: 2.25, rotY: Math.PI / 2, floor: 'ground' },
      med_1: { x: -8.55, z: -4.45, rotY: 0, floor: 'ground' },
      bath_1: { x: 3.65, z: 1.25, rotY: 0, floor: 'ground' },
      // Basement B1
      dry_1: { x: -7.75, z: -3.9, rotY: 0, floor: 'basement' },
      dry_2: { x: -5.15, z: -3.9, rotY: 0, floor: 'basement' },
      freezer_1: { x: -0.95, z: -3.9, rotY: 0, floor: 'basement' },
      freezer_2: { x: 1.65, z: -3.9, rotY: 0, floor: 'basement' },
      water_1: { x: 4.95, z: -1.45, rotY: 0.06, floor: 'basement' },
      hardware_1: { x: 8.15, z: -1.45, rotY: -0.1, floor: 'basement' },
    };

    for (const def of SAFE_HOUSE_CONTAINERS) {
      const pos = layout[def.id];
      if (!pos) continue;

      const group = new THREE.Group();
      group.position.set(pos.x, 0, pos.z);
      group.rotation.y = pos.rotY;

      const itemsGroup = new THREE.Group();
      let light: THREE.PointLight | undefined;

      if (def.kind === 'freezer') {
        const metal = new THREE.MeshStandardMaterial({ color: 0xd5e0e8, roughness: 0.44, metalness: 0.28 });
        const darkBack = new THREE.MeshStandardMaterial({
          color: 0x8cc2db,
          emissive: 0x7ac4e6,
          emissiveIntensity: 0.25,
          roughness: 0.44,
        });
        const backPlate = new THREE.Mesh(new RoundedBoxGeometry(1.92, 2.42, 0.22, 2, 0.04), metal);
        backPlate.position.set(0, 1.21, -0.36);
        const sideL = new THREE.Mesh(new RoundedBoxGeometry(0.14, 2.42, 0.9, 2, 0.04), metal);
        sideL.position.set(-0.9, 1.21, 0);
        const sideR = sideL.clone();
        sideR.position.x = 0.9;
        const topCap = new THREE.Mesh(new RoundedBoxGeometry(1.92, 0.22, 0.92, 2, 0.04), metal);
        topCap.position.set(0, 2.32, 0);
        const botBase = new THREE.Mesh(new RoundedBoxGeometry(1.92, 0.36, 0.92, 2, 0.04), metal);
        botBase.position.set(0, 0.18, 0);

        const cavity = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.9, 0.06), darkBack);
        cavity.position.set(0, 1.28, -0.22);

        const ledBar = new THREE.Mesh(
          new RoundedBoxGeometry(1.64, 0.11, 0.12, 2, 0.03),
          new THREE.MeshStandardMaterial({
            color: 0xf2fbff,
            emissive: 0xa6e4f7,
            emissiveIntensity: 0.55,
          })
        );
        ledBar.position.set(0, 2.18, 0.36);

        const glassMat = new THREE.MeshStandardMaterial({
          color: 0xc2ecff,
          transparent: true,
          opacity: 0.15,
          roughness: 0.05,
          metalness: 0.08,
          depthWrite: false,
        });
        const freezerHandleMat = new THREE.MeshStandardMaterial({ color: 0xeaf4fc, roughness: 0.2, metalness: 0.88 });
        for (const dx of [-0.42, 0.42]) {
          const door = new THREE.Mesh(new RoundedBoxGeometry(0.78, 1.88, 0.04, 2, 0.02), glassMat);
          door.position.set(dx, 1.28, 0.44);
          const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8), freezerHandleMat);
          handle.position.set(dx < 0 ? dx + 0.31 : dx - 0.31, 1.3, 0.48);
          handle.userData.noCastShadow = true;
          group.add(door, handle);
        }

        for (const sy of [0.82, 1.28, 1.74]) {
          const pl = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.035, 0.56), glassMat);
          pl.position.set(0, sy, 0.08);
          group.add(pl);
        }

        // Illuminated by shared B1 coldStorageLight + glowing icy-cyan LED bar!
        group.add(backPlate, sideL, sideR, topCap, botBase, cavity, ledBar);
      } else if (def.kind === 'med') {
        const pearl = new THREE.MeshStandardMaterial({ color: 0xf6faf7, roughness: 0.44, metalness: 0.06 });
        const innerMint = new THREE.MeshStandardMaterial({
          color: 0xe4f7ee,
          emissive: 0x78d9a8,
          emissiveIntensity: 0.16,
          roughness: 0.48,
        });
        const backPlate = new THREE.Mesh(new RoundedBoxGeometry(1.66, 2.16, 0.18, 2, 0.04), pearl);
        backPlate.position.set(0, 1.08, -0.3);
        const sideL = new THREE.Mesh(new RoundedBoxGeometry(0.12, 2.16, 0.76, 2, 0.04), pearl);
        sideL.position.set(-0.78, 1.08, 0);
        const sideR = sideL.clone();
        sideR.position.x = 0.78;
        const topCap = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.24, 0.8, 2, 0.04), pearl);
        topCap.position.set(0, 2.08, 0);
        const botBase = new THREE.Mesh(new RoundedBoxGeometry(1.68, 0.26, 0.78, 2, 0.04), pearl);
        botBase.position.set(0, 0.13, 0);
        const cavity = new THREE.Mesh(new THREE.BoxGeometry(1.44, 1.72, 0.05), innerMint);
        cavity.position.set(0, 1.12, -0.19);

        const redMat = new THREE.MeshStandardMaterial({
          color: 0xe84848,
          emissive: 0xb82e2e,
          emissiveIntensity: 0.18,
          roughness: 0.42,
        });
        const crossV = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.24, 0.04, 1, 0.01), redMat);
        crossV.position.set(0, 2.1, 0.41);
        crossV.userData.noCastShadow = true;
        const crossH = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.085, 0.04, 1, 0.01), redMat);
        crossH.position.set(0, 2.1, 0.41);
        crossH.userData.noCastShadow = true;

        const ledBar = new THREE.Mesh(
          new RoundedBoxGeometry(1.42, 0.085, 0.1, 2, 0.025),
          new THREE.MeshStandardMaterial({
            color: 0xe6faf0,
            emissive: 0x78d9a8,
            emissiveIntensity: 0.5,
          })
        );
        ledBar.position.set(0, 1.94, 0.31);

        const medGlass = new THREE.MeshStandardMaterial({
          color: 0xd8fff0,
          transparent: true,
          opacity: 0.18,
          roughness: 0.06,
          metalness: 0.05,
          depthWrite: false,
        });
        for (const sy of [0.76, 1.38]) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.04, 0.56), medGlass);
          sh.position.set(0, sy, 0.06);
          group.add(sh);
        }
        const frontPane = new THREE.Mesh(new RoundedBoxGeometry(1.44, 1.66, 0.03, 2, 0.015), medGlass);
        frontPane.position.set(0, 1.12, 0.36);

        // Illuminated by shared 1F medbayLight + glowing emerald LED bar (keeps 1F PointLight count <= 6!)
        group.add(backPlate, sideL, sideR, topCap, botBase, cavity, crossV, crossH, ledBar, frontPane);
      } else if (def.kind === 'bath') {
        const ceramicFrame = new THREE.MeshStandardMaterial({ color: 0xf7efe4, roughness: 0.28, metalness: 0.06 });
        const warmOak = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: 0.42, metalness: 0.04 });

        const backPanel = new THREE.Mesh(new RoundedBoxGeometry(1.66, 2.08, 0.12, 2, 0.03), ceramicFrame);
        backPanel.position.set(0, 1.04, -0.32);
        const sideL = new THREE.Mesh(new RoundedBoxGeometry(0.1, 2.08, 0.72, 2, 0.03), ceramicFrame);
        sideL.position.set(-0.79, 1.04, 0);
        const sideR = sideL.clone();
        sideR.position.x = 0.79;
        const topCrown = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.12, 0.76, 2, 0.03), ceramicFrame);
        topCrown.position.set(0, 2.04, 0);

        const spaLed = new THREE.Mesh(
          new RoundedBoxGeometry(1.46, 0.075, 0.09, 2, 0.02),
          new THREE.MeshStandardMaterial({
            color: 0xfff5e8,
            emissive: 0xffd6b0,
            emissiveIntensity: 0.5,
          })
        );
        spaLed.position.set(0, 1.94, 0.28);

        for (const sy of [0.2, 0.84, 1.46]) {
          const plank = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.07, 0.66, 2, 0.02), warmOak);
          plank.position.set(0, sy, 0.02);
          group.add(plank);
        }
        group.add(backPanel, sideL, sideR, topCrown, spaLed);
      } else if (def.kind === 'dry' || def.kind === 'snack' || def.kind === 'hardware') {
        const frameCol = def.kind === 'snack' ? 0x7d4e2b : def.kind === 'hardware' ? 0x434d59 : 0x5d6773;
        const plankCol = def.kind === 'snack' ? 0xb57c48 : 0x87929e;
        const frameMat = new THREE.MeshStandardMaterial({
          color: frameCol,
          roughness: 0.46,
          metalness: def.kind === 'snack' ? 0.08 : 0.56,
        });
        const plankMat = new THREE.MeshStandardMaterial({
          color: plankCol,
          roughness: 0.44,
          metalness: def.kind === 'snack' ? 0.05 : 0.35,
        });

        const w = def.kind === 'snack' ? 1.52 : def.kind === 'hardware' ? 1.62 : 1.92;
        const h = def.kind === 'hardware' ? 1.52 : 2.22;
        const d = def.kind === 'snack' ? 0.68 : 0.76;

        for (const px of [-w / 2 + 0.06, w / 2 - 0.06]) {
          for (const pz of [-d / 2 + 0.06, d / 2 - 0.06]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, h, 8), frameMat);
            post.position.set(px, h / 2, pz);
            group.add(post);
          }
        }
        const shelfYs = def.kind === 'hardware' ? [0.16, 0.8, 1.44] : [0.18, 0.85, 1.52, 2.16];
        for (const sy of shelfYs) {
          const plank = new THREE.Mesh(new RoundedBoxGeometry(w, 0.08, d, 2, 0.02), plankMat);
          plank.position.set(0, sy, 0);
          group.add(plank);
        }
      } else if (def.kind === 'water') {
        const palletMat = new THREE.MeshStandardMaterial({ color: 0x8f6640, roughness: 0.75 });
        const base = new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.14, 1.28, 2, 0.02), palletMat);
        base.position.y = 0.07;
        group.add(base);
      }

      itemsGroup.userData.noMerge = true;
      group.add(itemsGroup);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const m = o.material as THREE.MeshStandardMaterial | undefined;
          const skipShadow = Boolean(o.userData.noCastShadow || m?.transparent || (m?.emissiveIntensity ?? 0) > 0.35);
          o.castShadow = !skipShadow;
          o.receiveShadow = true;
        }
      });
      mergeStaticSubtree(group);
      itemsGroup.userData.noMerge = false;

      const hostGroup = pos.floor === 'ground' ? this.indoorGroundGroup : this.basementFloorGroup;
      hostGroup.add(group);
      this.registerInteractive(pos.floor, group, { type: 'container', id: def.id, object: group });
      this.containers3D.set(def.id, {
        def,
        floor: pos.floor,
        group,
        itemsGroup,
        basePos: new THREE.Vector3(pos.x, 0, pos.z),
        bouncePhase: 0,
        light,
      });
    }
  }

  private buildGroundInteractiveRooms(): void {
    const root = this.indoorGroundGroup;

    // ==================== 1F Airlock: Security Monitor + Porch Unloading Bay ====================
    this.securityMonitorGroup = createSecurityMonitor(false);
    this.securityMonitorGroup.position.copy(this.securityAnchorPos);
    this.securityMonitorGroup.rotation.y = Math.PI * 0.42;
    root.add(this.securityMonitorGroup);
    this.registerInteractive('ground', this.securityMonitorGroup, {
      type: 'peephole',
      id: 'peephole',
      object: this.securityMonitorGroup,
    });

    // Porch Express Delivery Unloading Bay pad at (-7.4, 0, 2.3) (clear of slot_airlock_rug at (-7.6, 0.01, 4.15))
    const bayGroup = new THREE.Group();
    bayGroup.position.copy(this.porchBayPos);
    const bayPad = new THREE.Mesh(
      new RoundedBoxGeometry(1.86, 0.03, 1.48, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x2a3340, roughness: 0.65, metalness: 0.15 })
    );
    bayPad.position.y = 0.015;
    bayPad.receiveShadow = true;
    const bayBorderMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.55 });
    const bayFront = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.034, 0.09), bayBorderMat);
    bayFront.position.set(0, 0.017, 0.72);
    const bayBack = bayFront.clone();
    bayBack.position.z = -0.72;
    bayGroup.add(bayPad, bayFront, bayBack);
    root.add(bayGroup);
    this.registerInteractive('ground', bayGroup, { type: 'porch', id: 'porch_bay', object: bayGroup });

    // ==================== 1F Living Lounge: Hotpot Table + Orange Cat ====================
    const { group: hotpot } = createHotpotTableSet(false);
    // Hide the hardcoded woven rug inside createHotpotTableSet so slot_lounge_rug shines underneath with zero Z-fighting!
    if (hotpot.children[0] instanceof THREE.Mesh && hotpot.children[0].position.y < 0.04) {
      hotpot.children[0].visible = false;
    }
    hotpot.position.copy(this.hotpotAnchorPos);
    this.hotpotGroup = hotpot;
    root.add(hotpot);
    this.registerInteractive('ground', hotpot, { type: 'hotpot', id: 'hotpot', object: hotpot });

    this.catGroup = createToyOrangeCat();
    this.catGroup.position.copy(this.catHomePos);
    this.catGroup.rotation.y = 0.78;
    this.catTail = this.catGroup.getObjectByName('cat_tail') ?? null;
    const catHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.8, 0.78),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    catHitbox.position.set(0, 0.4, 0);
    catHitbox.name = 'cat_click_hitbox';
    catHitbox.castShadow = false;
    catHitbox.receiveShadow = false;
    this.catGroup.add(catHitbox);
    root.add(this.catGroup);
    this.catMeshes = [];
    const catTarget: InteractiveTarget = { type: 'cat', id: 'cat', object: this.catGroup };
    this.catGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.catMeshes.push(child);
        this.targetMap.set(child, catTarget);
      }
    });

    // ==================== 1F Medbay & Workshop: Workbench + Clickable Radio ====================
    this.workshopGroup = createWorkshopStation(false);
    this.workshopGroup.position.copy(this.workshopAnchorPos);

    let radioGroup: THREE.Object3D | null = null;
    for (const child of this.workshopGroup.children) {
      if (child instanceof THREE.Group) {
        radioGroup = child;
        break;
      }
    }

    if (radioGroup) {
      const radioHitbox = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.88, 0.56),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      radioHitbox.position.set(0.02, 0.36, 0.04);
      radioHitbox.castShadow = false;
      radioHitbox.receiveShadow = false;
      radioGroup.add(radioHitbox);
    }

    const isDescendantOf = (node: THREE.Object3D, ancestor: THREE.Object3D | null): boolean => {
      if (!ancestor) return false;
      let cur: THREE.Object3D | null = node;
      while (cur) {
        if (cur === ancestor) return true;
        cur = cur.parent;
      }
      return false;
    };

    this.workshopGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.groundInteractiveMeshes.push(child);
        if (isDescendantOf(child, radioGroup)) {
          this.targetMap.set(child, { type: 'radio', id: 'radio', object: radioGroup! });
        } else {
          this.targetMap.set(child, { type: 'workbench', id: 'workbench', object: this.workshopGroup });
        }
      }
    });
    this.interactiveMeshesDirty = true;
    root.add(this.workshopGroup);

    // Consolidated soft mint-daylight PointLight serving 1F Medbay, Workshop & Central Elevator Hub
    const medbayLight = new THREE.PointLight(0xe8fff5, 2.2, 11.4, 1.38);
    medbayLight.position.set(-5.2, 2.85, -3.25);
    this.medbayLight = medbayLight;
    root.add(medbayLight);

    // ==================== 1F Spa Bathroom: Ceramic Soaking Bathtub + Vanity Mirror ====================
    this.spaGroup = createSpaBathtubSet(false);
    this.spaGroup.position.copy(this.spaAnchorPos);
    root.add(this.spaGroup);
    this.registerInteractive('ground', this.spaGroup, { type: 'bath', id: 'bath', object: this.spaGroup });

    // Consolidated cozy warm spa cream PointLight serving Bathtub, Vanity & Bath Shelf
    const spaLight = new THREE.PointLight(0xffebd6, 2.2, 9.6, 1.38);
    spaLight.position.set(6.85, 2.6, 2.85);
    this.spaLight = spaLight;
    root.add(spaLight);

    // ==================== 1F Central Hub: Heavy Hydraulic Cargo Elevator to B1 ====================
    const { group: elevGroup, pad: elevPad } = this.createCargoElevator('down', false);
    elevGroup.position.copy(this.groundElevatorPos);
    this.groundElevatorGroup = elevGroup;
    this.groundElevatorPad = elevPad;
    root.add(elevGroup);
    this.registerInteractive('ground', elevGroup, {
      type: 'elevator',
      id: 'elevator_ground',
      object: elevGroup,
    });

    // ==================== 2F Split-Level Loft (y = 2.05): Twin Hydroponic Racks + Solar Array ====================
    for (const [rx, rz] of [
      [4.35, -4.35],
      [6.35, -4.35],
    ]) {
      const rack = createHydroponicRack(false);
      rack.scale.set(0.86, 0.96, 0.92);
      rack.position.set(rx, this.loftElevation, rz);
      root.add(rack);
      this.greenhouseRacks.push(rack);
      this.registerInteractive('ground', rack, { type: 'greenhouse', id: 'greenhouse', object: rack });
    }

    // Single clean natural daylight PointLight centered across both 2F hydroponic racks (ZERO magenta tint!)
    const greenhouseLight = new THREE.PointLight(0xf0fff2, 2.2, 10.0, 1.38);
    greenhouseLight.position.set(5.4, this.loftElevation + 1.65, -3.55);
    this.greenhouseLight = greenhouseLight;
    root.add(greenhouseLight);

    // Rooftop Solar Panel Array mounted cleanly at NE corner (8.5, 2.05, -4.65), clear of slot_loft_furniture (8.55, 2.05, -2.85)!
    const solarGroup = new THREE.Group();
    solarGroup.position.set(8.5, this.loftElevation, -4.65);
    solarGroup.rotation.y = -0.18;

    const aluMat = new THREE.MeshStandardMaterial({ color: 0xd6e0e8, roughness: 0.45, metalness: 0.35 });
    const darkStandMat = new THREE.MeshStandardMaterial({ color: 0x4e5b6a, roughness: 0.58, metalness: 0.28 });
    const solarCellMat = new THREE.MeshStandardMaterial({
      map: makeSolarCellTexture(),
      roughness: 0.32,
      metalness: 0.22,
      emissive: 0x1e4378,
      emissiveIntensity: 0.12,
    });

    // Twin angled mounting legs
    for (const sx of [-0.52, 0.52]) {
      const rearLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.05, 8), darkStandMat);
      rearLeg.position.set(sx, 0.52, -0.25);
      const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.52, 8), darkStandMat);
      frontLeg.position.set(sx, 0.26, 0.25);
      solarGroup.add(rearLeg, frontLeg);
    }

    const panelTilt = new THREE.Group();
    panelTilt.position.set(0, 0.78, 0);
    panelTilt.rotation.x = 0.46;

    const panelFrame = new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.07, 1.06, 2, 0.015), aluMat);
    const panelGlass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.035, 0.96), solarCellMat);
    panelGlass.position.y = 0.032;
    const chargeLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xdffaf0, emissive: 0x63cfa0, emissiveIntensity: 0.45 })
    );
    chargeLed.position.set(0.68, 0.055, 0.42);
    panelTilt.add(panelFrame, panelGlass, chargeLed);
    solarGroup.add(panelTilt);

    solarGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o === panelFrame;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(solarGroup);
    root.add(solarGroup);
  }

  private buildBasementInteractiveRooms(): void {
    const root = this.basementFloorGroup;

    // ==================== B1 Utility Room: IBC Water Tank + Silent Generator + LED Battery Wall ====================
    const utility = createUtilityMachinery(true);
    utility.position.set(6.6, 0, -3.85);
    utility.traverse((o) => {
      if (o instanceof THREE.PointLight) {
        o.intensity = 1.1;
        o.distance = 9.0;
        this.b1UtilityLights.push(o);
      }
    });
    root.add(utility);

    // ==================== B1 Mountain Spring Live-Water Intake Pipe & Brass Pressure Gauge (0 PointLights!) ====================
    // Mounted right on B1 north concrete wall behind Utility Machinery at (6.6, 0.9..3.85, -4.62) -> (6.6, 1.35, -4.25),
    // vertically aligned with Branch 2 on the North-Cliff Aqueduct above!
    const intakeGroup = new THREE.Group();
    intakeGroup.name = 'b1_spring_intake_assembly';

    const intakeStatic = new THREE.Group();
    intakeStatic.name = 'b1_spring_intake_static';

    const pipeSteelMat = new THREE.MeshLambertMaterial({ color: 0x8ea2b5 });
    const pipeSteelDarkMat = new THREE.MeshLambertMaterial({ color: 0x4f5d6b });
    const pipeBrassMat = new THREE.MeshLambertMaterial({ color: 0xdba542 });
    const pipeCopperMat = new THREE.MeshLambertMaterial({ color: 0xb87344 });
    const gaugeFaceMat = new THREE.MeshLambertMaterial({ color: 0xfaf6ea });
    const filterHousingMat = new THREE.MeshLambertMaterial({ color: 0x3b8ea8 });

    // Ceiling penetration collar + upper brushed-steel riser (y = 2.60..3.86)
    const ceilCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.12, 10), pipeSteelDarkMat);
    ceilCollar.position.set(6.6, 3.84, -4.54);
    const upperRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 1.24, 10), pipeSteelMat);
    upperRiser.position.set(6.6, 3.22, -4.54);
    // Wall clamp straps anchoring pipe cleanly to B1 north concrete wall (z = -4.72)
    for (const cy of [3.48, 2.66, 1.56, 1.0]) {
      const clamp = new THREE.Mesh(optimizeRoundedBox(0.24, 0.08, 0.24, 1, 0.015), pipeSteelDarkMat);
      clamp.position.set(6.6, cy, -4.62);
      intakeStatic.add(clamp);
    }

    // Top & bottom brass sight-glass flanges + 2 slim guard rods
    const sightFlangeTop = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.075, 10), pipeBrassMat);
    sightFlangeTop.position.set(6.6, 2.59, -4.54);
    const sightFlangeBot = sightFlangeTop.clone();
    sightFlangeBot.position.y = 1.66;
    for (const gx of [-0.115, 0.115]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.94, 6), pipeBrassMat);
      rod.position.set(6.6 + gx, 2.125, -4.54);
      intakeStatic.add(rod);
    }

    // Lower manifold riser (y = 0.88..1.66) + brass bottom cap + cartridge filter canister on east cheek
    const lowerRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.098, 0.78, 10), pipeSteelMat);
    lowerRiser.position.set(6.6, 1.27, -4.54);
    const lowerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 10), pipeBrassMat);
    lowerCap.position.set(6.6, 0.9, -4.54);
    const filterStub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 8), pipeCopperMat);
    filterStub.rotation.z = Math.PI * 0.5;
    filterStub.position.set(6.76, 1.28, -4.5);
    const filterCartridge = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.44, 10), filterHousingMat);
    filterCartridge.position.set(6.9, 1.18, -4.5);
    const filterCap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10), pipeBrassMat);
    filterCap.position.set(6.9, 1.41, -4.5);

    // Horizontal feed elbow from north wall (6.6, 1.35, -4.54) -> (6.6, 1.35, -4.22) and across into 1000L IBC Water Tank cap (5.92, 1.22, -3.79)!
    const feedFwd = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8), pipeCopperMat);
    feedFwd.rotation.x = Math.PI * 0.5;
    feedFwd.position.set(6.6, 1.35, -4.36);
    const feedTee = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 6), pipeBrassMat);
    feedTee.position.set(6.6, 1.35, -4.22);
    const feedToTankPts = new THREE.CatmullRomCurve3([
      new THREE.Vector3(6.6, 1.35, -4.22),
      new THREE.Vector3(6.32, 1.35, -4.08),
      new THREE.Vector3(5.92, 1.32, -3.86),
      new THREE.Vector3(5.92, 1.18, -3.79),
    ]);
    const feedToTankTube = new THREE.Mesh(new THREE.TubeGeometry(feedToTankPts, 10, 0.045, 7, false), pipeCopperMat);

    // Round Brass Pressure Gauge housing & cream dial face at (6.6, 1.54, -4.34)
    const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 6), pipeBrassMat);
    gaugeStem.rotation.x = Math.PI * 0.5;
    gaugeStem.position.set(6.6, 1.54, -4.44);
    const gaugeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.08, 14), pipeBrassMat);
    gaugeBody.rotation.x = Math.PI * 0.5;
    gaugeBody.position.set(6.6, 1.54, -4.36);
    const gaugeFace = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.02, 14), gaugeFaceMat);
    gaugeFace.rotation.x = Math.PI * 0.5;
    gaugeFace.position.set(6.6, 1.54, -4.315);

    intakeStatic.add(
      ceilCollar,
      upperRiser,
      sightFlangeTop,
      sightFlangeBot,
      lowerRiser,
      lowerCap,
      filterStub,
      filterCartridge,
      filterCap,
      feedFwd,
      feedTee,
      feedToTankTube,
      gaugeStem,
      gaugeBody,
      gaugeFace
    );
    intakeStatic.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    mergeStaticSubtree(intakeStatic, { convertToLambert: true });
    intakeGroup.add(intakeStatic);

    // Dynamic Glowing Cyan Live-Water Sight-Glass Column (noDedupe = true, userData.noMerge = true, 0 PointLights!)
    const b1SightMat = new THREE.MeshLambertMaterial({
      color: 0x9cf8ff,
      emissive: 0x3ed4eb,
      emissiveIntensity: 0.48,
      transparent: true,
      opacity: 0.9,
    });
    b1SightMat.userData.noDedupe = true;
    this.b1SightGlassMat = b1SightMat;
    const sightGlassMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.88, 12), b1SightMat);
    sightGlassMesh.position.set(6.6, 2.125, -4.54);
    sightGlassMesh.castShadow = false;
    sightGlassMesh.receiveShadow = false;
    sightGlassMesh.userData.noMerge = true;

    // Dynamic Pressure Gauge Needle pivoted cleanly at dial center (6.6, 1.54, -4.30)
    const needlePivot = new THREE.Group();
    needlePivot.position.set(6.6, 1.54, -4.3);
    needlePivot.userData.noMerge = true;
    const needleBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.1, 0.015),
      new THREE.MeshLambertMaterial({ color: 0xd93a32 })
    );
    needleBar.position.y = 0.036;
    needleBar.castShadow = false;
    const needlePin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 8), pipeSteelDarkMat);
    needlePin.rotation.x = Math.PI * 0.5;
    needlePin.castShadow = false;
    needlePivot.add(needleBar, needlePin);
    this.b1GaugeNeedle = needlePivot;

    // Dynamic Interactive Brass Filter-Flush Handwheel at (6.6, 1.08, -4.34)
    const flushWheelGroup = new THREE.Group();
    flushWheelGroup.position.set(6.6, 1.08, -4.34);
    flushWheelGroup.userData.noMerge = true;
    const flushWheelMat = new THREE.MeshLambertMaterial({ color: 0xe69f3a });
    const fwRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.026, 7, 14), flushWheelMat);
    const fwSpoke1 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 6), pipeBrassMat);
    const fwSpoke2 = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 6), pipeBrassMat);
    fwSpoke2.rotation.z = Math.PI * 0.5;
    for (const p of [fwRim, fwSpoke1, fwSpoke2]) {
      p.castShadow = false;
    }
    flushWheelGroup.add(fwRim, fwSpoke1, fwSpoke2);
    this.b1FlushWheel = flushWheelGroup;

    // Generous invisible clickable hitbox covering B1 Mountain Spring Intake Pipe & Gauge
    const b1SpringHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 2.9, 0.94),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    b1SpringHitbox.position.set(6.6, 1.78, -4.32);
    b1SpringHitbox.name = 'b1_spring_intake_hitbox';
    b1SpringHitbox.castShadow = false;
    b1SpringHitbox.receiveShadow = false;
    b1SpringHitbox.userData.noMerge = true;

    intakeGroup.add(sightGlassMesh, needlePivot, flushWheelGroup, b1SpringHitbox);
    root.add(intakeGroup);
    this.registerInteractive('basement', b1SpringHitbox, {
      type: 'b1_spring_intake',
      id: 'b1_spring_intake',
      object: intakeGroup,
    });

    // ==================== B1 Upward Hydraulic Cargo Elevator at (-6.8, 0, 2.8) ====================
    const { group: bElevGroup, pad: bElevPad } = this.createCargoElevator('up', false);
    bElevGroup.position.copy(this.basementElevatorPos);
    this.basementElevatorGroup = bElevGroup;
    this.basementElevatorPad = bElevPad;
    root.add(bElevGroup);
    this.registerInteractive('basement', bElevGroup, {
      type: 'elevator',
      id: 'elevator_basement',
      object: bElevGroup,
    });
  }

  private buildStreetOutside(): void {
    const root = this.estateAlwaysGroup;

    // 1. Fortified Safe House Exterior Shell & Cutaway Roof (visible when activeZone === 'yard')
    this.exteriorCtrl = createSafeHouseExterior();
    this.exteriorShellGroup.add(this.exteriorCtrl.root);
    const houseTarget: InteractiveTarget = {
      type: 'exterior_house',
      id: 'exterior_house',
      object: this.exteriorCtrl.root,
    };
    for (const obj of this.exteriorCtrl.interactiveMeshes) {
      this.registerInteractive('yard', obj, houseTarget);
    }

    // 2. Scenic Walkable Front Yard, South Garden Path & Back Yard (always visible on ground floor!)
    this.yardsCtrl = createSafeHouseYards();
    root.add(this.yardsCtrl.root);
    for (const [plotId, hitbox] of this.yardsCtrl.farmPlotHitboxes.entries()) {
      this.registerInteractive('yard', hitbox, {
        type: 'farm_plot',
        id: plotId,
        object: hitbox,
      });
    }
    this.registerInteractive('yard', this.yardsCtrl.farmToolsHitbox, {
      type: 'farm_tools',
      id: 'farm_tools',
      object: this.yardsCtrl.farmToolsHitbox,
    });
    this.registerInteractive('yard', this.yardsCtrl.pondHitbox, {
      type: 'back_pond_preview',
      id: 'back_pond_preview',
      object: this.yardsCtrl.pondHitbox,
    });
    this.registerInteractive('yard', this.yardsCtrl.springSluiceHitbox, {
      type: 'spring_sluice',
      id: 'spring_sluice',
      object: this.yardsCtrl.springSluiceHitbox,
    });
    // Pond drift hitbox is registered in targetMap and conditionally added in getInteractiveMeshes() only while drift is active!
    this.targetMap.set(this.yardsCtrl.pondDriftHitbox, {
      type: 'pond_drift',
      id: 'pond_drift',
      object: this.yardsCtrl.pondDriftHitbox,
    });
    for (const [slotId, hitbox] of this.yardsCtrl.gardenSlotHitboxes.entries()) {
      this.registerInteractive('yard', hitbox, {
        type: 'garden_slot',
        id: slotId,
        object: hitbox,
      });
    }
    this.registerInteractive('yard', this.yardsCtrl.gardenHitbox, {
      type: 'back_garden_preview',
      id: 'back_garden_preview',
      object: this.yardsCtrl.gardenHitbox,
    });
    this.registerInteractive('yard', this.yardsCtrl.cablewayLandingHitbox, {
      type: 'cableway_landing',
      id: 'cableway_landing',
      object: this.yardsCtrl.cablewayLandingHitbox,
    });

    // 2B. Guard Dog 「阿柴」 (always visible in Front Yard on ground floor, including overview!)
    this.dogGroup = createToyShibaDog();
    this.dogGroup.name = 'guard_dog_achai';
    this.dogGroup.position.copy(this.dogWelcomePos);
    this.dogGroup.rotation.y = -Math.PI * 0.5;
    this.dogHead = this.dogGroup.getObjectByName('head') ?? null;
    this.dogTail = this.dogGroup.getObjectByName('tail') ?? null;
    this.dogPaws = ['paw_fl', 'paw_fr', 'paw_bl', 'paw_br']
      .map((name) => this.dogGroup.getObjectByName(name))
      .filter((o): o is THREE.Object3D => Boolean(o));
    const dogHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.94, 1.02),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    dogHitbox.position.set(0, 0.46, 0);
    dogHitbox.name = 'dog_click_hitbox';
    dogHitbox.castShadow = false;
    dogHitbox.receiveShadow = false;
    this.dogGroup.add(dogHitbox);
    root.add(this.dogGroup);
    this.registerInteractive('yard', this.dogGroup, {
      type: 'dog',
      id: 'guard_dog',
      object: this.dogGroup,
    });

    // 2 Gentle Outdoor Estate PointLights (active ONLY in yard mode -> total 3 PointLights outside, 6 inside!)
    this.frontYardLight = new THREE.PointLight(0xfff2d6, 0.9, 13.5, 1.35);
    this.frontYardLight.position.set(-12.6, 3.45, 2.3);
    this.backYardLight = new THREE.PointLight(0xfff2d6, 0.9, 13.0, 1.35);
    this.backYardLight.position.set(12.6, 3.25, 0.8);
    root.add(this.frontYardLight, this.backYardLight);

    // 3. Relocated West Exterior Approach Road, Puddles, Overturned Cart & Street Zombies strictly outside x = -18.0 fence!
    const baseCobble = getCobbleStreetTexture();
    const cobbleTex = new THREE.CanvasTexture(baseCobble.image as HTMLCanvasElement);
    cobbleTex.colorSpace = THREE.SRGBColorSpace;
    cobbleTex.wrapS = THREE.RepeatWrapping;
    cobbleTex.wrapT = THREE.RepeatWrapping;
    cobbleTex.repeat.set(1.1, 3.2);
    cobbleTex.anisotropy = 4;
    cobbleTex.needsUpdate = true;

    const streetMat = new THREE.MeshStandardMaterial({
      map: cobbleTex,
      roughness: 0.68,
      metalness: 0.04,
    });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(2.85, 0.64, 11.8, 3, 0.08), streetMat);
    slab.position.set(-19.62, -0.36, 0.1);
    slab.receiveShadow = true;
    root.add(slab);

    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x628eb0,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.74,
    });
    const puddles: [number, number, number, number][] = [
      [-19.45, 3.55, 0.66, 1.38],
      [-19.88, 0.4, 0.56, 1.28],
      [-20.05, -3.65, 0.52, 1.22],
    ];
    for (const [px, pz, rad, stretchZ] of puddles) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.02, 20), puddleMat);
      p.scale.set(1.05, 1, stretchZ);
      p.position.set(px, -0.03, pz);
      p.castShadow = false;
      p.receiveShadow = true;
      root.add(p);
      this.streetPuddles.push(p);
    }

    const { group: oCart } = createToyShoppingCart();
    oCart.position.set(-19.2, 0.22, 4.15);
    oCart.rotation.set(0.35, 0.52, 1.38);
    this.overturnedCart = oCart;
    root.add(oCart);

    this.streetLight = new THREE.PointLight(0xfff0cc, 1.2, 12.5, 1.35);
    this.streetLight.position.set(-19.5, 4.2, 0.8);
    root.add(this.streetLight);

    // 3 regular apocalypse zombies + 3 extra Blood Moon horde zombies strictly OUTSIDE the west electric fence (x ∈ [-20.8, -18.5], clear of watchtower!)
    const zConfigs = [
      { x: -18.85, z: 2.85, dir: 1, speed: 0.46, range: 1.35, hordeOnly: false },
      { x: -19.85, z: -0.35, dir: -1, speed: 0.52, range: 1.25, hordeOnly: false },
      { x: -20.15, z: -3.75, dir: 1, speed: 0.42, range: 1.1, hordeOnly: false },
      { x: -18.65, z: 2.25, dir: -1, speed: 0.56, range: 1.05, hordeOnly: true },
      { x: -18.75, z: 3.65, dir: 1, speed: 0.5, range: 1.05, hordeOnly: true },
      { x: -20.35, z: 1.35, dir: -1, speed: 0.54, range: 1.45, hordeOnly: true },
    ];
    for (const cfg of zConfigs) {
      const zGroup = createToyZombie();
      zGroup.position.set(cfg.x, -0.04, cfg.z);
      zGroup.rotation.y = Math.PI * 0.45;
      root.add(zGroup);
      this.streetZombies.push({
        group: zGroup,
        baseX: cfg.x,
        baseZ: cfg.z,
        dir: cfg.dir,
        speed: cfg.speed,
        range: cfg.range,
        hordeOnly: cfg.hordeOnly,
      });
    }

    // 4. Hilltop Granite Summit + Expanded 360° Electric Fence + Fortified Mountain Gate + Searchlight Watchtower + Miniature Valley Town Below!
    this.hilltopEnv = new HilltopEnvironment();
    root.add(this.hilltopEnv.group);

    const gateTarget: InteractiveTarget = {
      type: 'hilltop_gate',
      id: 'hilltop_gate',
      object: this.hilltopEnv.group,
    };
    const seenGateMeshes = new Set<THREE.Object3D>();
    for (const obj of this.hilltopEnv.gateInteractiveMeshes) {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && !seenGateMeshes.has(child)) {
          seenGateMeshes.add(child);
          this.yardInteractiveMeshes.push(child);
          this.targetMap.set(child, gateTarget);
        }
      });
    }

    const watchtowerTarget: InteractiveTarget = {
      type: 'watchtower',
      id: 'watchtower',
      object: this.hilltopEnv.group,
    };
    const seenWatchtowerMeshes = new Set<THREE.Object3D>();
    for (const obj of this.hilltopEnv.watchtowerInteractiveMeshes) {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && !seenWatchtowerMeshes.has(child)) {
          seenWatchtowerMeshes.add(child);
          this.yardInteractiveMeshes.push(child);
          this.targetMap.set(child, watchtowerTarget);
        }
      });
    }
    this.interactiveMeshesDirty = true;

    // 5. Expanded 3D Disaster Weather VFX across the full hilltop estate (clipped out of indoor house when roof is open!)
    this.weatherCtrl = new WeatherController({
      scene: this.scene,
      parent: root,
      minX: -21.2,
      maxX: 18.4,
      minZ: -6.5,
      maxZ: 6.8,
      maxY: 5.4,
      particleCount: 140,
      ambientHemi: this.ambientHemi,
      sunDir: this.sunDir,
      isOccluded: (x, z) =>
        this.activeZone === 'interior' && x >= -10.2 && x <= 10.0 && z >= -5.5 && z <= 5.5,
      streetLights: [this.streetLight],
      puddleMeshes: this.streetPuddles,
      onLightningFlash: () => sfx.playThunder(),
    });
  }

  private buildPlayerAndCart(): void {
    this.playerGroup = createToySurvivor();
    this.gearRig = attachSurvivorGear(this.playerGroup);
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.scene.add(this.cartCtrl.group);
  }

  private buildInterleavedVisualList(
    entries: [ItemId, number][],
    maxCopiesPerItem: number
  ): { itemId: ItemId; row: number }[] {
    const result: { itemId: ItemId; row: number }[] = [];
    for (let pass = 0; pass < maxCopiesPerItem; pass++) {
      for (const [itemId, qty] of entries) {
        if (qty > pass) {
          const def = ITEM_MAP[itemId];
          if (def) result.push({ itemId, row: def.shelfRow });
        }
      }
    }
    return result;
  }

  public syncWithStore(): void {
    const state = gameStore.getState();

    // 1. Dirty-checked rebuild of visible 3D stocked goods inside the 9 containers (skips unchanged containers!)
    for (const [id, c3d] of this.containers3D.entries()) {
      const stockMap = state.containers[id] ?? {};
      const entries = (Object.entries(stockMap).filter(([, qty]) => (qty ?? 0) > 0) as [ItemId, number][]).sort(
        (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
      );
      const sig = entries.map(([itemId, qty]) => `${itemId}:${qty}`).join('|');
      if (this.lastContainerSignatures.get(id) === sig) {
        continue;
      }
      this.lastContainerSignatures.set(id, sig);
      disposeSceneChildren(c3d.itemsGroup);

      const maxCopies = c3d.def.kind === 'water' ? 4 : c3d.def.kind === 'bath' ? 4 : 3;
      const visualList = this.buildInterleavedVisualList(entries, maxCopies);

      if (c3d.def.kind === 'freezer') {
        const rowYs = [1.76, 1.3, 0.84, 0.38];
        const rowCounters = [0, 0, 0, 0];
        for (const v of visualList) {
          const r = Math.min(3, v.row);
          const idx = rowCounters[r]++;
          if (idx >= 4) continue;
          const m = createItemModel(v.itemId);
          m.scale.setScalar(0.58);
          m.position.set(-0.56 + idx * 0.38, rowYs[r], 0.14);
          c3d.itemsGroup.add(m);
        }
        if (this.coldStorageLight) {
          const freezerHasStock =
            gameStore.getContainerCount('freezer_1') > 0 || gameStore.getContainerCount('freezer_2') > 0;
          this.coldStorageLight.intensity = freezerHasStock ? 2.0 : 1.4;
        }
      } else if (c3d.def.kind === 'water') {
        visualList.slice(0, 8).forEach((v, idx) => {
          const layer = Math.floor(idx / 4);
          const posInLayer = idx % 4;
          const col = posInLayer % 2;
          const row = Math.floor(posInLayer / 2);
          const m = createItemModel(v.itemId);
          m.scale.setScalar(0.84);
          m.position.set(-0.36 + col * 0.72, 0.14 + layer * 0.44, -0.25 + row * 0.52);
          c3d.itemsGroup.add(m);
        });
      } else if (c3d.def.kind === 'med') {
        const shelfYs = [1.4, 0.78, 0.26];
        const rowCounters = [0, 0, 0];
        for (const v of visualList) {
          let r = Math.min(2, v.row);
          while (r < 3 && rowCounters[r] >= 3) r++;
          if (r >= 3) continue;
          const idx = rowCounters[r]++;
          const m = createItemModel(v.itemId);
          m.scale.setScalar(0.68);
          m.position.set(-0.44 + idx * 0.44, shelfYs[r], 0.08);
          c3d.itemsGroup.add(m);
        }
      } else if (c3d.def.kind === 'bath') {
        const shelfYs = [1.5, 0.88, 0.24];
        const rowCounters = [0, 0, 0];
        for (const v of visualList) {
          let r = Math.min(2, v.row);
          while (r < 3 && rowCounters[r] >= 3) r++;
          if (r >= 3) continue;
          const idx = rowCounters[r]++;
          const m = createItemModel(v.itemId);
          m.scale.setScalar(0.68);
          m.position.set(-0.46 + idx * 0.46, shelfYs[r], 0.05);
          c3d.itemsGroup.add(m);
        }
      } else {
        const shelfYs = c3d.def.kind === 'hardware' ? [1.48, 0.84, 0.22] : [1.56, 0.89, 0.22];
        const maxPerRow = c3d.def.kind === 'snack' || c3d.def.kind === 'hardware' ? 3 : 4;
        const rowCounters = [0, 0, 0];
        for (const v of visualList) {
          let r = Math.min(shelfYs.length - 1, v.row);
          if (c3d.def.kind === 'hardware') {
            while (r < shelfYs.length && rowCounters[r] >= maxPerRow) r++;
            if (r >= shelfYs.length) {
              r = rowCounters.findIndex((cnt) => cnt < maxPerRow);
            }
            if (r < 0) continue;
          } else if (rowCounters[r] >= maxPerRow) {
            continue;
          }
          const idx = rowCounters[r]++;
          const m = createItemModel(v.itemId);
          const scale = c3d.def.kind === 'hardware' ? 0.72 : c3d.def.kind === 'snack' ? 0.62 : 0.68;
          m.scale.setScalar(scale);
          const spacing = maxPerRow === 3 ? 0.44 : 0.42;
          const startX = -((maxPerRow - 1) * spacing) / 2;
          m.position.set(startX + idx * spacing, shelfYs[r], 0.05);
          c3d.itemsGroup.add(m);
        }
      }

      // Batch all stocked 3D items on this shelf into merged draw calls per material (rebuilt only on stock signature change!)
      mergeStaticSubtree(c3d.itemsGroup);
    }

    // 2. Cart cargo visual tier + survivor 3D weapon / armor / scrape band-aid sync
    const cartCount = gameStore.getCartCount();
    this.cartCtrl.setFillTier(cartCount === 0 ? 0 : cartCount < 10 ? 1 : 2);
    this.gearRig.setWeapon(state.equippedWeapon);
    this.gearRig.setArmor(state.equippedArmor);
    this.gearRig.setScraped(state.scraped);

    // 3. Dirty-checked porch express delivery cardboard parcels on 1F Airlock Unloading Bay
    const porchSig = state.porchBoxes.map((b) => `${b.id}:${b.label}`).join('|');
    if (porchSig !== this.lastPorchSignature) {
      this.lastPorchSignature = porchSig;
      for (const child of [...this.porchGroup.children]) {
        child.traverse((o) => {
          const idx = this.groundInteractiveMeshes.indexOf(o);
          if (idx >= 0) this.groundInteractiveMeshes.splice(idx, 1);
          this.targetMap.delete(o);
        });
      }
      this.interactiveMeshesDirty = true;
      disposeSceneChildren(this.porchGroup);
      this.porchBoxIds = [];

      state.porchBoxes.forEach((box, idx) => {
        const parcel = createDeliveryParcel();
        const slot = idx % 4;
        const col = slot % 2;
        const row = Math.floor(slot / 2);
        const layer = Math.floor(idx / 4);
        parcel.position.set(
          this.porchBayPos.x - 0.4 + col * 0.8,
          0.03 + Math.min(layer, 3) * 0.55,
          this.porchBayPos.z - 0.32 + row * 0.64
        );
        parcel.rotation.y = ((idx % 3) - 1) * 0.13;
        this.porchGroup.add(parcel);
        this.porchBoxIds.push(box.id);
        this.registerInteractive('ground', parcel, { type: 'porch', id: box.id, object: parcel });
      });
    }

    // 4. Disaster Weather VFX, Hilltop Electric Fence/Valley Sync, Blood Moon Horde & Blackout Drama
    const isApoc = state.phase === 'apocalypse';
    const weatherMode = gameStore.getWeatherVisualMode();
    const isBloodMoon = weatherMode === 'blood_moon';
    const powerDays = gameStore.getMetrics().powerDays;
    this.cachedPowerDays = powerDays;
    const hasPower = powerDays > 0;
    const blackoutSelfPowered = weatherMode === 'blackout' && powerDays >= 4;

    if (
      weatherMode !== this.lastSyncedWeatherMode ||
      hasPower !== this.lastHilltopPower ||
      isApoc !== this.lastSyncedIsApoc ||
      blackoutSelfPowered !== this.lastBlackoutSelfPowered
    ) {
      this.lastSyncedWeatherMode = weatherMode;
      this.lastHilltopPower = hasPower;
      this.lastSyncedIsApoc = isApoc;
      this.lastBlackoutSelfPowered = blackoutSelfPowered;

      this.overturnedCart.visible = isApoc;
      for (const z of this.streetZombies) {
        z.group.visible = z.hordeOnly ? isBloodMoon : isApoc;
      }

      this.weatherCtrl.setMode(weatherMode);
      this.hilltopEnv.setWeatherAndPower(weatherMode, hasPower);
      this.exteriorCtrl.setWeatherAndPower(weatherMode, hasPower);
      this.yardsCtrl.setWeatherAndPower(weatherMode, hasPower);
      if (this.activeFloor === 'basement') {
        this.applyFloorAtmosphere();
      }
      this.applyZoneLighting(performance.now() * 0.0025, weatherMode, powerDays);
    }

    // 5. Sync Live Front Yard 3D Crops, Back Yard 6-Slot Bonsai Garden, Mountain Spring Water-Cycle, Supply Cableway & Outdoor Orange Cat Sync
    this.yardsCtrl.syncFarmPlots(state.farmPlots, state.farmCanopyClosed);
    this.yardsCtrl.syncGardenSlots(state.gardenSlots, weatherMode);
    this.syncSpringVisuals(gameStore.getSpringWaterStatus());
    this.syncCablewayVisuals();
    this.syncOrangeCatZone(weatherMode);

    // 6. Sync 3D decorations for active floor & zone
    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
  }

  private interactWithFarmPlot(plotId: string): void {
    const state = gameStore.getState();
    const plot = state.farmPlots.find((p) => p.id === plotId);
    const plotDef = FARM_PLOT_MAP[plotId];
    if (!plot || !plotDef) {
      sfx.playOpenFridge();
      gameEvents.emit('open-farm-modal', undefined);
      return;
    }

    const floatPos = new THREE.Vector3(plotDef.worldX, 1.28, plotDef.worldZ);

    // Stage 3 (ripe): instant 1-click Harvest!
    if (plot.cropId && plot.stage >= 3) {
      const res = gameStore.harvestFarmPlot(plotId);
      if (res.ok) {
        sfx.playFullChime();
        this.yardsCtrl.triggerPlotBounce(plotId);
        const itemName = res.itemId ? ITEM_MAP[res.itemId]?.name ?? res.itemId : '新鲜作物';
        this.onFloatMsg(floatPos, `🧺 +${res.qty} ${itemName}!`, '#9eff9c');
        const nextState = gameStore.getState();
        this.yardsCtrl.syncFarmPlots(nextState.farmPlots, nextState.farmCanopyClosed);
      }
      gameStore.notifyToast(res.msg);
      return;
    }

    // Planted & NOT watered today (stage 1 | 2): instant 1-click Water!
    if (plot.cropId && (plot.stage === 1 || plot.stage === 2) && !plot.wateredToday) {
      const res = gameStore.waterFarmPlot(plotId);
      if (res.ok) {
        sfx.playWaterSplash();
        this.yardsCtrl.triggerPlotBounce(plotId);
        this.onFloatMsg(floatPos, '💧 浇水成功！', '#7eeeff');
        const nextState = gameStore.getState();
        this.yardsCtrl.syncFarmPlots(nextState.farmPlots, nextState.farmCanopyClosed);
      }
      gameStore.notifyToast(res.msg);
      return;
    }

    // Empty (stage 0) or already watered & growing -> open Front Yard Farm Modal focused on this bed
    sfx.playOpenFridge();
    gameEvents.emit('open-farm-modal', plotId);
  }

  private handleFarmChangedEvent(payload: {
    plotId?: string;
    action: 'plant' | 'water' | 'harvest' | 'canopy';
  }): void {
    const state = gameStore.getState();
    this.yardsCtrl.syncFarmPlots(state.farmPlots, state.farmCanopyClosed);
    this.yardsCtrl.triggerPlotBounce(payload.plotId);

    const plotDef = payload.plotId ? FARM_PLOT_MAP[payload.plotId] : undefined;
    const floatPos = plotDef
      ? new THREE.Vector3(plotDef.worldX, 1.32, plotDef.worldZ)
      : new THREE.Vector3(-14.0, 1.55, -2.75);

    // Note: UIController plays the click SFX before emitting 'farm-changed', so we avoid duplicate audio here.
    switch (payload.action) {
      case 'plant':
        this.onFloatMsg(floatPos, '🌱 播种成功！', '#a8ff8c');
        break;
      case 'water':
        this.onFloatMsg(floatPos, payload.plotId ? '💧 浇水成功！' : '💧 菜地全员浇透！', '#7eeeff');
        break;
      case 'harvest':
        this.onFloatMsg(floatPos, payload.plotId ? '🧺 丰收采摘！' : '🧺 前院大丰收！', '#ffe680');
        break;
      case 'canopy':
        this.onFloatMsg(
          floatPos,
          state.farmCanopyClosed ? '🛡️ 保温防雨棚已开启！' : '🌤️ 保温防雨棚已收起',
          '#b8f0ff'
        );
        break;
    }
  }

  private syncSpringVisuals(st: SpringWaterStatus): void {
    this.hilltopEnv?.setSpringSluiceFlow(st.sluiceOpen, st.maintainedToday);
    this.yardsCtrl?.syncSpringSystem(st);

    const driftActive = st.driftKind !== null && !st.driftClaimedToday;
    if (driftActive !== this.pondDriftActive) {
      this.pondDriftActive = driftActive;
      this.interactiveMeshesDirty = true;
    }

    this.b1SpringSluiceOpen = st.sluiceOpen;
    this.b1SpringMaintained = st.maintainedToday;
    this.b1GaugeTargetAngle = !st.sluiceOpen ? -0.92 : st.maintainedToday ? 0.92 : 0.34;
    if (this.b1SightGlassMat) {
      if (st.sluiceOpen) {
        this.b1SightGlassMat.color.setHex(st.maintainedToday ? 0xb8fdff : 0x92f0fa);
        this.b1SightGlassMat.emissive.setHex(st.maintainedToday ? 0x4ae6f8 : 0x34bdd4);
        this.b1SightGlassMat.emissiveIntensity = st.maintainedToday ? 0.66 : 0.44;
        this.b1SightGlassMat.opacity = 0.92;
      } else {
        this.b1SightGlassMat.color.setHex(0x5a6e7a);
        this.b1SightGlassMat.emissive.setHex(0x182730);
        this.b1SightGlassMat.emissiveIntensity = 0.06;
        this.b1SightGlassMat.opacity = 0.48;
      }
    }
  }

  private handleSpringWaterChangedEvent(payload: { action: 'toggle' | 'maintain' | 'drift' | 'b1_flush' }): void {
    this.syncSpringVisuals(gameStore.getSpringWaterStatus());
    if (payload.action === 'b1_flush') {
      this.b1FlushAnimTimer = 1.15;
    }
  }

  private interactWithSpringSluice(): void {
    this.cancelFishing(true);
    const st = gameStore.getSpringWaterStatus();
    const floatPos = new THREE.Vector3(15.72, 1.72, -5.45);

    if (!st.sluiceOpen) {
      const res = gameStore.toggleSpringSluice();
      sfx.playWaterSluice(res.open);
      gameEvents.emit('spring-water-changed', { action: 'toggle' });
      this.onFloatMsg(floatPos, '💧 山泉活水已开闸通流！', '#7ef2ff');
      gameStore.notifyToast(res.message);
      return;
    }

    if (!st.maintainedToday) {
      const res = gameStore.maintainSpringSluice();
      if (res.ok) {
        sfx.playWaterSluice(true);
        gameEvents.emit('spring-water-changed', { action: 'maintain' });
        this.onFloatMsg(floatPos, `✨ 疏通石堰满压！+${res.moodGain || 4}%心情 · +3.5天净水`, '#9effd8');
      } else {
        sfx.playPop(2);
      }
      gameStore.notifyToast(res.message);
      return;
    }

    sfx.playWaterSluice(true);
    this.onFloatMsg(floatPos, '💧 山泉满压运行中 (+3.5天净水 · 6块晨露)', '#8ef5ff');
    gameStore.notifyToast('💧 北崖山泉石堰今日已疏通完毕，满压活水正滋养池塘、前院菜地与 B1 净水机房！');
  }

  private interactWithPondDrift(): void {
    this.cancelFishing(true);
    const st = gameStore.getSpringWaterStatus();
    if (st.driftKind === null || st.driftClaimedToday) {
      this.handlePondFishingAction();
      return;
    }

    const res = gameStore.claimPondDrift();
    if (res.ok) {
      sfx.playTreasureDiscover();
      gameEvents.emit('spring-water-changed', { action: 'drift' });
      this.onFloatMsg(
        new THREE.Vector3(15.15, 1.24, -1.65),
        `🍾 ${res.title ?? '打捞瀑布漂流宝物'}!`,
        '#ffe26a'
      );
      if (res.rewards && res.rewards.length > 0) {
        this.onFloatMsg(
          new THREE.Vector3(15.15, 1.72, -1.65),
          `✨ ${res.rewards.slice(0, 2).join(' · ')}`,
          '#fff3b0'
        );
      }
      if (res.clueNote) {
        this.onFloatMsg(new THREE.Vector3(15.15, 2.18, -1.65), '🗺️ 发现山下秘宝线索！', '#8ef5e8');
      }
    } else {
      sfx.playPop(2);
    }
    gameStore.notifyToast(res.message);
  }

  private interactWithB1SpringIntake(): void {
    const res = gameStore.flushB1SpringFilter();
    if (res.ok) {
      this.b1FlushAnimTimer = 1.15;
      sfx.playWaterSluice(true);
      gameEvents.emit('spring-water-changed', { action: 'b1_flush' });
      this.onFloatMsg(
        new THREE.Vector3(6.6, 2.26, -4.18),
        `💧 冲洗山泉滤芯 · +${res.addedJugs || 1} 桶净水入库!`,
        '#7ef2ff'
      );
    } else {
      const st = gameStore.getSpringWaterStatus();
      sfx.playPop(2);
      this.onFloatMsg(
        new THREE.Vector3(6.6, 2.16, -4.18),
        !st.sluiceOpen ? '🚰 请先去后院开启山泉闸轮' : '💧 山泉滤芯今日已冲洗完成',
        '#a8e6ff'
      );
    }
    gameStore.notifyToast(res.message);
  }

  private syncCablewayVisuals(): void {
    const cwStatus = gameStore.getCablewayStatus();
    this.yardsCtrl?.syncCablewayCrates(cwStatus);
    this.hilltopEnv?.setCablewayHasCargo(cwStatus.boxesCount > 0);
  }

  private interactWithCablewayLanding(): void {
    const cwStatus = gameStore.getCablewayStatus();
    const floatPos = new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 1.62, CABLEWAY_HILLTOP_POS.z);

    if (cwStatus.boxesCount === 0) {
      sfx.playPop(1);
      this.onFloatMsg(
        floatPos,
        `🚡 索道卸货台：在山下检查站旁装货可直运山顶 (上限${cwStatus.maxBoxes}箱)`,
        '#cfefff'
      );
      gameStore.notifyToast(
        `🚡 索道卸货台暂无货箱！在山下商业街西口检查站旁即可装货直运山顶（上限 ${cwStatus.maxBoxes} 箱${cwStatus.powerBoostActive ? ' · ⚡B1电力扩容生效中' : ''}）。`
      );
      return;
    }

    const prevTiers = new Map<string, number>();
    for (const c of SAFE_HOUSE_CONTAINERS) {
      prevTiers.set(c.id, gameStore.getContainerFillTier(c.id));
    }

    const res = gameStore.unboxCablewayCargo();
    if (res.moved > 0) {
      sfx.playUnbox();
      sfx.playPop(4);
      this.onFloatMsg(floatPos, `🚡 索道卸货！+${res.moved} 件物资自动归仓！`, '#ffe26a');
      if (res.overflow > 0) {
        this.onFloatMsg(
          floatPos.clone().add(new THREE.Vector3(0, 0.48, 0)),
          `🛒 另有 ${res.overflow} 件已转入推车/暂存`,
          '#ffdf9e'
        );
      }

      if (res.transfers.length > 0) {
        const origin = new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 0.72, CABLEWAY_HILLTOP_POS.z);
        this.launchFlying3DItems(origin, res.transfers, prevTiers);
      }

      this.syncWithStore();
      gameEvents.emit('cableway-unboxed', { moved: res.moved, overflow: res.overflow });
      return;
    }

    if (res.overflow > 0) {
      sfx.playUnbox();
      this.onFloatMsg(floatPos, `🚡 货架已满！+${res.overflow} 件转入推车`, '#ffe594');
      this.syncWithStore();
      gameEvents.emit('cableway-unboxed', { moved: res.moved, overflow: res.overflow });
      return;
    }

    sfx.playPop(1);
    this.onFloatMsg(floatPos, '📦 货架与推车均已爆仓，请先整理空间！', '#ffb899');
    gameStore.notifyToast(res.message);
  }

  private interactWithWatchtower(): void {
    const floatPos = new THREE.Vector3(ESTATE_BOUNDS.watchtowerX + 0.65, 2.35, ESTATE_BOUNDS.watchtowerZ);
    if (gameStore.getState().watchtowerClueScannedToday) {
      sfx.playPop(2);
      this.onFloatMsg(floatPos, '🔭 今日已完成山谷侦察，明日可再次扫描！', '#b8e8ff');
      gameStore.notifyToast('🔭 今日已完成山谷侦察，明日可再次扫描！下山进镇按金色提示寻找秘宝吧！');
      return;
    }

    const res = gameStore.scanWatchtowerForClue();
    if (res.ok && res.def) {
      sfx.playTreasureDiscover();
      this.onFloatMsg(floatPos, `🔭 望远镜锁定山下秘宝：${res.def.title}！`, '#ffe26a');
      gameEvents.emit('clue-discovered', {
        stashId: res.def.id,
        source: 'watchtower',
        title: res.def.title,
        hint: res.def.hint,
      });
      return;
    }

    sfx.playPop(2);
    this.onFloatMsg(floatPos, `🔭 ${res.message}`, '#ffd98e');
    gameStore.notifyToast(res.message);
  }

  private triggerDogFishDigCelebration(rewardText: string): void {
    this.dogJoyDuration = 2.0;
    this.dogJoyTimer = 2.0;
    const floatPos = this.dogGroup.position.clone().add(new THREE.Vector3(0, 1.32, 0));
    this.onFloatMsg(floatPos, `🐟 ${rewardText}`, '#ffe066');
  }

  private handleDogFishDigEvent(payload: { rewardText: string }): void {
    if (this.suppressNextDogFishDigEvent) return;
    sfx.playDogBark();
    this.triggerDogFishDigCelebration(payload.rewardText);
  }

  private interactWithGuardDog(): void {
    const state = gameStore.getState();
    const floatPos = this.dogGroup.position.clone().add(new THREE.Vector3(0, 1.15, 0));

    if (!state.dogPettedToday) {
      const res = gameStore.petGuardDog();
      sfx.playDogBark();
      this.dogJoyDuration = 0.9;
      this.dogJoyTimer = 0.9;
      this.onFloatMsg(floatPos, `🐕 汪汪！幸福度 +${res.moodGain || 4}%`, '#ffd97d');
      gameStore.notifyToast(res.msg);
      return;
    }

    const springSt = gameStore.getSpringWaterStatus();
    if (springSt.pondFishStock > 0 && !springSt.dogFishDigDoneToday) {
      const res = gameStore.feedDogFreshFish();
      if (res.ok) {
        sfx.playDogBark();
        sfx.playTreasureDiscover();
        const labelText = res.rewardText ?? '阿柴吃鲜鱼开心刨出宝藏！';
        this.triggerDogFishDigCelebration(labelText);
        if (res.clueNote) {
          this.onFloatMsg(floatPos.clone().add(new THREE.Vector3(0, 0.56, 0)), '🗺️ 刨出山下秘宝线索！', '#8ef5e8');
        }
        this.suppressNextDogFishDigEvent = true;
        gameEvents.emit('dog-fish-dig', { rewardText: labelText });
        this.suppressNextDogFishDigEvent = false;
      }
      gameStore.notifyToast(res.message);
      return;
    }

    if (!state.dogFedToday) {
      const res = gameStore.feedGuardDog();
      sfx.playDogBark();
      sfx.playPop(4);
      this.dogJoyDuration = 0.9;
      this.dogJoyTimer = 0.9;
      this.onFloatMsg(floatPos, '🦴 阿柴吃饱！今夜护门减伤 50%', '#9effb2');
      gameStore.notifyToast(res.msg);
      return;
    }

    sfx.playDogBark();
    this.dogJoyDuration = 0.65;
    this.dogJoyTimer = 0.65;
    this.onFloatMsg(floatPos, '🐕 汪呜～阿柴精神满满！', '#ffe699');
    gameStore.notifyToast(`🐕 ${GUARD_DOG_INFO.name}开心地摇着大卷尾蹭了蹭你，今夜护门减伤 50% 已生效！`);
  }

  private handleDogInteractedEvent(payload: { action: 'pet' | 'feed' }): void {
    const floatPos = this.dogGroup.position.clone().add(new THREE.Vector3(0, 1.15, 0));
    this.dogJoyDuration = 0.9;
    this.dogJoyTimer = 0.9;
    // Note: UIController already triggers sfx.playDogBark() before emitting 'dog-interacted'.
    if (payload.action === 'pet') {
      this.onFloatMsg(floatPos, '🐕 汪汪！幸福度 +4%', '#ffd97d');
    } else {
      sfx.playPop(4);
      this.onFloatMsg(floatPos, '🦴 阿柴吃饱！今夜护门减伤 50%', '#9effb2');
    }
  }

  private shouldCatBeOutdoors(weatherMode: WeatherVisualMode): boolean {
    return (
      this.activeFloor === 'ground' &&
      this.activeZone === 'yard' &&
      (weatherMode === 'clear_pre' || weatherMode === 'drought')
    );
  }

  private syncOrangeCatZone(weatherMode: WeatherVisualMode): void {
    if (!this.catGroup) return;
    const wantOutdoors = this.shouldCatBeOutdoors(weatherMode);
    if (wantOutdoors === this.catOutdoors) return;
    this.catOutdoors = wantOutdoors;

    if (wantOutdoors) {
      this.estateAlwaysGroup.add(this.catGroup);
      this.catGroup.position.copy(this.catSunMatPos);
      this.catGroup.rotation.y = 0.42;
    } else {
      this.indoorGroundGroup.add(this.catGroup);
      this.catGroup.position.copy(this.catHomePos);
      this.catGroup.rotation.y = 0.78;
      this.catCycleClock = 0;
    }
  }

  private shortestAngleDelta(from: number, to: number): number {
    let diff = (to - from + Math.PI) % (Math.PI * 2);
    if (diff < 0) diff += Math.PI * 2;
    return diff - Math.PI;
  }

  private lerpAngle(from: number, to: number, alpha: number): number {
    return from + this.shortestAngleDelta(from, to) * alpha;
  }

  private emitFishingState(): void {
    const caughtToday = gameStore.getState().pondFishesCaughtToday;
    gameEvents.emit('fishing-state-changed', {
      phase: this.fishingPhase,
      caughtToday,
      limit: POND_DAILY_LIMIT,
    });
  }

  private cancelFishing(silent = false): void {
    if (this.fishingPhase === 'idle') return;
    this.fishingPhase = 'idle';
    this.fishingTimer = 0;
    this.yardsCtrl?.setFishingVisual('idle');
    this.emitFishingState();
    if (!silent) {
      this.onFloatMsg(this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.35, 0)), '🎣 已收起鱼竿', '#a8d8f0');
    }
  }

  private handlePondFishingAction(fromRemoteEvent = false): void {
    if (fromRemoteEvent && (this.activeFloor !== 'ground' || this.activeZone !== 'yard')) {
      this.setZone('yard', 'back', true);
    }
    if (this.activeFloor !== 'ground' || this.activeZone !== 'yard') return;

    const weatherMode = gameStore.getWeatherVisualMode();

    // 1. BITE! Reel in the catch!
    if (this.fishingPhase === 'bite') {
      const res = gameStore.catchPondFish(weatherMode);
      this.fishingPhase = 'idle';
      this.fishingTimer = 0;
      this.yardsCtrl.setFishingVisual('idle');
      this.emitFishingState();

      if (res.ok && res.catchDef) {
        sfx.playFishCatch();
        this.onFloatMsg(
          new THREE.Vector3(14.35, 1.45, -2.05),
          `🎣 钓起 ${res.catchDef.icon} ${res.catchDef.name}!`,
          res.catchDef.accentHex
        );
      }
      gameStore.notifyToast(res.msg);
      return;
    }

    // 2. WAITING: reassure player instead of prematurely cancelling cast
    if (this.fishingPhase === 'waiting') {
      sfx.playPop(2);
      this.onFloatMsg(new THREE.Vector3(14.35, 1.15, -2.05), '🎣 浮漂轻晃中，等金光咬钩再收杆！', '#9ceeff');
      gameStore.notifyToast('🎣 浮漂已入水，静待水面亮起金色水花与提示时按 [E] 或点击收杆！');
      return;
    }

    // 3. IDLE: check daily limit before casting
    const state = gameStore.getState();
    if (state.pondFishesCaughtToday >= POND_DAILY_LIMIT) {
      sfx.playPop(1);
      this.onFloatMsg(new THREE.Vector3(14.35, 1.35, -2.05), '🐟 今日已钓满 5 次，明日再来！', '#a8e6ff');
      gameStore.notifyToast(
        `🎣 今日山泉池塘已钓满 ${POND_DAILY_LIMIT} 次啦，让池塘鱼儿休养生息，明天再来悠闲垂钓吧！`
      );
      return;
    }

    // Step player cleanly onto timber fishing deck (12.35, 0.08 + 0.04, -2.0) facing east (yaw = Math.PI / 2)
    const p = this.playerGroup.position;
    const distToDeck = Math.hypot(p.x - this.fishingDeckStandPos.x, p.z - this.fishingDeckStandPos.z);
    if (distToDeck > 2.2) {
      p.copy(this.fishingDeckStandPos);
      this.playerGroup.rotation.y = Math.PI / 2;
      this.cartCtrl.group.position.set(11.45, 0.04, -2.0);
      this.cartCtrl.group.rotation.y = 0;
      this.savedYardPose = {
        player: p.clone(),
        cart: this.cartCtrl.group.position.clone(),
        yaw: Math.PI / 2,
      };
      this.emitCurrentRoomIfChanged();
    }

    const isRainy = weatherMode === 'rain_calm' || weatherMode === 'acid_rain';
    const springStatus = gameStore.getSpringWaterStatus();
    const biteSpeedMult = THREE.MathUtils.clamp(springStatus.fishBiteSpeedMult || 1, 0.5, 1.25);
    const baseWait = (isRainy ? 1.15 : 1.6) + Math.random() * (isRainy ? 0.75 : 1.1);
    this.fishingPhase = 'waiting';
    this.fishingTimer = Math.max(0.65, baseWait * biteSpeedMult);
    sfx.playCastLine();
    this.yardsCtrl.setFishingVisual('waiting');
    this.emitFishingState();
    this.onFloatMsg(
      new THREE.Vector3(14.35, 1.08, -2.05),
      isRainy
        ? '🌧️ 雨天抛竿！鱼群更活跃...'
        : springStatus.sluiceOpen
          ? '💧 山泉活水抛竿！鱼群迅速聚拢...'
          : '🎣 抛竿入水，静候鱼儿咬钩...',
      '#8ef2ff'
    );
  }

  private updatePondFishing(dt: number): void {
    if (this.fishingPhase === 'idle') return;
    if (this.activeFloor !== 'ground' || this.activeZone !== 'yard') {
      this.cancelFishing(true);
      return;
    }

    // Smoothly step player into cozy fishing posture on the timber deck facing east
    const p = this.playerGroup.position;
    const stepAlpha = Math.min(1, dt * 10);
    p.x = THREE.MathUtils.lerp(p.x, this.fishingDeckStandPos.x, stepAlpha);
    p.z = THREE.MathUtils.lerp(p.z, this.fishingDeckStandPos.z, stepAlpha);
    p.y = THREE.MathUtils.lerp(p.y, this.fishingDeckStandPos.y, stepAlpha);
    this.playerGroup.rotation.y = this.lerpAngle(this.playerGroup.rotation.y, Math.PI / 2, stepAlpha);

    this.fishingTimer -= dt;
    if (this.fishingPhase === 'waiting' && this.fishingTimer <= 0) {
      this.fishingPhase = 'bite';
      this.fishingTimer = 2.6;
      sfx.playFishBite();
      this.yardsCtrl.setFishingVisual('bite');
      this.emitFishingState();
    } else if (this.fishingPhase === 'bite' && this.fishingTimer <= 0) {
      this.fishingPhase = 'idle';
      this.fishingTimer = 0;
      this.yardsCtrl.setFishingVisual('idle');
      this.emitFishingState();
      this.onFloatMsg(new THREE.Vector3(14.35, 1.25, -2.05), '🫧 鱼儿吐了个泡泡溜走啦', '#9cd8f5');
      gameStore.notifyToast('🐟 鱼儿吐了个泡泡溜走啦（不扣次数），再抛一杆吧！');
    }
  }

  private openGardenModal(slotId?: string): void {
    this.cancelFishing(true);
    sfx.playOpenFridge();
    gameEvents.emit('open-garden-modal', slotId);
  }

  private interactWithGardenSlot(slotId: string): void {
    this.cancelFishing(true);
    const state = gameStore.getState();
    const slot = state.gardenSlots.find((s) => s.id === slotId);
    const slotDef = GARDEN_SLOT_MAP[slotId];
    if (!slot || !slotDef) {
      this.openGardenModal(undefined);
      return;
    }

    const sp = slot.speciesId ? GARDEN_SPECIES_MAP[slot.speciesId] : undefined;

    // Planted & dry (stage 1 | 2 && !wateredToday && !droughtResilient): instant 1-click Water!
    if (slot.speciesId && (slot.stage === 1 || slot.stage === 2) && !slot.wateredToday && !sp?.droughtResilient) {
      const res = gameStore.waterGardenSlot(slotId);
      if (res.ok) {
        sfx.playWaterSplash();
        this.yardsCtrl.triggerGardenBounce(slotId);
        const nextState = gameStore.getState();
        this.yardsCtrl.syncGardenSlots(nextState.gardenSlots, gameStore.getWeatherVisualMode());
        this.onFloatMsg(new THREE.Vector3(slotDef.worldX, slotDef.worldY + 0.95, slotDef.worldZ), '💧 浇水成功！', '#7eeeff');
      }
      gameStore.notifyToast(res.msg);
      return;
    }

    // Empty, already watered, drought-resilient growing, or blooming -> open Garden Modal focused on this slot!
    this.openGardenModal(slotId);
  }

  private handleGardenChangedEvent(payload: { slotId?: string; action: 'plant' | 'water' | 'bouquet' }): void {
    const state = gameStore.getState();
    this.yardsCtrl.syncGardenSlots(state.gardenSlots, gameStore.getWeatherVisualMode());
    this.yardsCtrl.triggerGardenBounce(payload.slotId);

    const slotDef = payload.slotId ? GARDEN_SLOT_MAP[payload.slotId] : undefined;
    const floatPos = slotDef
      ? new THREE.Vector3(slotDef.worldX, slotDef.worldY + 0.98, slotDef.worldZ)
      : new THREE.Vector3(15.0, 1.55, 3.35);

    // Note: UIController already plays click SFX before emitting 'garden-changed', so avoid duplicate audio here.
    switch (payload.action) {
      case 'plant':
        this.onFloatMsg(floatPos, '🪴 盆栽移栽成功！', '#a8ff9e');
        break;
      case 'water':
        this.onFloatMsg(floatPos, payload.slotId ? '💧 浇水成功！' : '💧 后院盆栽全员润泽！', '#7eeeff');
        break;
      case 'bouquet':
        this.onFloatMsg(floatPos, '💐 剪枝花束易物成功！', '#ffbbe0');
        break;
    }
  }

  public handleObjectClick(target: InteractiveTarget): void {
    switch (target.type) {
      case 'container':
        sfx.playOpenFridge();
        gameEvents.emit('open-inspector', target.id);
        break;
      case 'door':
        if (this.activeZone === 'yard') {
          this.setZone('interior', 'front');
        } else {
          this.setZone('yard', 'front');
        }
        break;
      case 'back_door':
        if (this.activeZone === 'yard') {
          this.setZone('interior', 'back');
        } else {
          this.setZone('yard', 'back');
        }
        break;
      case 'hilltop_gate':
        sfx.playOpenFridge();
        gameEvents.emit('travel-scene', 'DistrictScene');
        break;
      case 'exterior_house':
        if (this.activeZone === 'yard') {
          this.setZone('interior', 'front');
        }
        break;
      case 'farm_plot':
        this.interactWithFarmPlot(target.id);
        break;
      case 'farm_tools':
        sfx.playOpenFridge();
        gameEvents.emit('open-farm-modal', undefined);
        break;
      case 'dog':
        this.interactWithGuardDog();
        break;
      case 'garden_slot':
        this.interactWithGardenSlot(target.id);
        break;
      case 'back_pond_preview':
        this.handlePondFishingAction();
        break;
      case 'spring_sluice':
        this.interactWithSpringSluice();
        break;
      case 'pond_drift':
        this.interactWithPondDrift();
        break;
      case 'b1_spring_intake':
        this.interactWithB1SpringIntake();
        break;
      case 'cableway_landing':
        this.interactWithCablewayLanding();
        break;
      case 'watchtower':
        this.interactWithWatchtower();
        break;
      case 'back_garden_preview':
        this.openGardenModal();
        break;
      case 'peephole':
        sfx.playOpenFridge();
        gameEvents.emit('open-room-event', { source: 'peephole' });
        break;
      case 'porch':
        this.unboxPorchCrate(target.id === 'porch_bay' ? undefined : target.id);
        break;
      case 'hotpot':
        this.triggerHotpot();
        break;
      case 'cat':
        this.triggerPetCat();
        break;
      case 'greenhouse':
        this.triggerHarvestGreenhouse();
        break;
      case 'workbench':
        this.triggerWorkbenchUpgrade();
        break;
      case 'radio':
        sfx.playOpenFridge();
        gameEvents.emit('open-room-event', { source: 'radio' });
        break;
      case 'bath':
        this.triggerHotBath();
        break;
      case 'elevator':
        this.triggerElevator();
        break;
    }
  }

  public handleDecorClick(target: DecorHitTarget): void {
    if (this.decorRenderer.isDecorMode()) {
      sfx.playPop(2);
      gameEvents.emit('select-decor-slot', target.slotId);
      return;
    }

    const slot = DECOR_SLOT_MAP[target.slotId];
    const decorId = target.decorId ?? gameStore.getState().placedDecorations[target.slotId];
    const decorDef = decorId ? DECORATION_MAP[decorId] : undefined;
    if (!slot || !decorDef) return;

    const res = gameStore.toggleDecorationInteract(target.slotId);
    switch (decorDef.interactive) {
      case 'fireplace':
        sfx.playFireplaceToggle(res.active);
        break;
      case 'vinyl':
        sfx.playVinylChime();
        break;
      case 'arcade':
        sfx.playArcadeBleep();
        break;
      case 'cat_tree':
        sfx.playMeow();
        break;
      case 'telescope':
        // Play treasure chime on fresh valley clue scan, otherwise play cozy telescope chime below
        break;
      case 'swing':
        sfx.playPop(4);
        break;
      case 'tea_table':
        sfx.playFullChime();
        break;
      default:
        sfx.playPop(3);
        break;
    }

    this.decorRenderer.syncWithStore(this.activeFloor, this.activeZone);
    this.decorRenderer.triggerBounce(target.slotId);

    const floatPos = new THREE.Vector3(slot.x, slot.y + 1.55, slot.z);
    if (decorDef.interactive === 'fireplace') {
      this.onFloatMsg(floatPos, res.active ? '🔥 炉火点亮！' : '🕯️ 炉火调暗', '#ffbe6b');
    } else if (decorDef.interactive === 'vinyl') {
      this.onFloatMsg(floatPos, res.active ? '🎵 黑胶 Lo-Fi 播放中' : '⏸️ 暂停黑胶', '#d6b4ff');
    } else if (decorDef.interactive === 'arcade') {
      this.onFloatMsg(floatPos, `🕹️ 街机高分 +${res.moodGain}%`, '#82f5ff');
    } else if (decorDef.interactive === 'cat_tree') {
      this.onFloatMsg(floatPos, `🐾 橘猫撒欢 +${res.moodGain}%`, '#ffadcb');
    } else if (decorDef.interactive === 'telescope') {
      if (gameStore.getState().watchtowerClueScannedToday) {
        sfx.playFullChime();
        this.onFloatMsg(floatPos, '🔭 今日已完成山谷侦察，明日可再次扫描！', '#b8e8ff');
        gameStore.notifyToast(
          res.moodGain > 0
            ? `${res.msg}（🔭 今日已完成山谷侦察，明日可再次扫描！）`
            : '🔭 今日已完成山谷侦察，明日可再次扫描！'
        );
        return;
      }
      const scan = gameStore.scanWatchtowerForClue();
      if (scan.ok && scan.def) {
        sfx.playTreasureDiscover();
        this.onFloatMsg(floatPos, `🔭 望远镜锁定山下秘宝：${scan.def.title}！`, '#ffe26a');
        gameEvents.emit('clue-discovered', {
          stashId: scan.def.id,
          source: 'watchtower',
          title: scan.def.title,
          hint: scan.def.hint,
        });
        return;
      }
      sfx.playFullChime();
      this.onFloatMsg(floatPos, `🔭 露台观景 +${res.moodGain}%`, '#b0e8ff');
      gameStore.notifyToast(scan.message || res.msg);
      return;
    } else if (decorDef.interactive === 'swing') {
      this.onFloatMsg(floatPos, `🪑 惬意摇秋千 +${res.moodGain}%`, '#ffdca8');
    } else if (decorDef.interactive === 'tea_table') {
      this.onFloatMsg(floatPos, `🍵 山泉品茗 +${res.moodGain}%`, '#b4ffd4');
    } else {
      this.onFloatMsg(floatPos, `✨ ${decorDef.name}`, '#ffeb99');
    }

    gameStore.notifyToast(res.msg);
  }

  private triggerElevator(): void {
    const nextFloor: SafeHouseFloor = this.activeFloor === 'ground' ? 'basement' : 'ground';
    this.setFloor(nextFloor, true);
    gameStore.setSafeHouseFloor(nextFloor);
    gameEvents.emit('switch-floor', nextFloor);
  }

  public performOneClickStockAll(targetContainerId?: string): void {
    const prevTiers = new Map<string, number>();
    const prevWasFull = new Map<string, boolean>();
    for (const c of SAFE_HOUSE_CONTAINERS) {
      prevTiers.set(c.id, gameStore.getContainerFillTier(c.id));
      prevWasFull.set(c.id, gameStore.getContainerCount(c.id) >= c.capacity);
    }

    // Targeted E-key stocking right in front of a specific shelf/freezer stays scoped to that container
    if (targetContainerId) {
      if (gameStore.getCartCount() <= 0) {
        gameStore.notifyToast('推车是空的！去商业街扫货或按 [P] 手机网购吧');
        return;
      }
      const transfers = gameStore.stockFromCart(targetContainerId);
      if (transfers.length === 0) {
        gameStore.notifyToast('对应专类货架已完全塞满爆仓！点击货架欣赏 3D 发光特写橱窗吧');
        return;
      }
      const origin = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.72, 0));
      this.launchFlying3DItems(origin, transfers, prevTiers, { staggerSec: 0.045, prevWasFull });
      const totalMoved = transfers.reduce((s, t) => s + t.count, 0);
      gameStore.notifyToast(`✨ 一键归位 ${totalMoved} 件 3D 物资！`);
      return;
    }

    // Unified R-key cascading sweep: Cart + Hilltop Cableway Crates + 1F Porch Delivery Boxes in ONE burst!
    const cartBefore = gameStore.getCartCount();
    const cwBefore = gameStore.getCablewayStatus().boxesCount;
    const porchBefore = gameStore.getState().porchBoxes.length;
    if (cartBefore <= 0 && cwBefore <= 0 && porchBefore <= 0) {
      gameStore.notifyToast('推车、索道卸货台与玄关快递区都是空的！点击装甲门下山进镇扫货，或按 [P] 手机网购吧');
      return;
    }

    const res = gameStore.stockAllUnified();
    if (res.moved <= 0) {
      gameStore.notifyToast(res.message || '对应专类货架已完全塞满爆仓！点击货架整理或享用物资吧');
      return;
    }

    if (res.cablewayMoved > 0 || res.porchMoved > 0) {
      sfx.playUnbox();
    }

    // Immediately sync cleared porch parcels, cableway crates & filled shelves in 3D!
    this.syncWithStore();
    if (res.cablewayMoved > 0) {
      gameEvents.emit('cableway-unboxed', { moved: res.cablewayMoved, overflow: res.overflow });
    }

    if (res.transfers.length > 0) {
      const cartOrigin = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.72, 0));
      const cablewayOrigin =
        this.activeFloor === 'ground' && this.activeZone === 'yard'
          ? new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 0.78, CABLEWAY_HILLTOP_POS.z)
          : this.activeFloor === 'basement'
            ? this.basementElevatorPos.clone().add(new THREE.Vector3(0, 1.15, 0))
            : this.doorAnchorPos.clone().add(new THREE.Vector3(0.65, 1.05, 0));
      const porchOrigin =
        this.activeFloor === 'ground' && this.activeZone === 'interior'
          ? this.porchBayPos.clone().add(new THREE.Vector3(0, 0.78, 0))
          : this.activeFloor === 'basement'
            ? this.basementElevatorPos.clone().add(new THREE.Vector3(0, 1.15, 0))
            : new THREE.Vector3(ESTATE_BOUNDS.frontDoorX, 1.1, ESTATE_BOUNDS.frontDoorZ);

      const originsPerTransfer: THREE.Vector3[] = [];
      let running = 0;
      const cwBoundary = res.cartMoved + res.cablewayMoved;
      for (const tr of res.transfers) {
        if (running < res.cartMoved) {
          originsPerTransfer.push(cartOrigin);
        } else if (running < cwBoundary) {
          originsPerTransfer.push(cablewayOrigin);
        } else {
          originsPerTransfer.push(porchOrigin);
        }
        running += tr.count;
      }

      this.launchFlying3DItems(cartOrigin, res.transfers, prevTiers, {
        staggerSec: 0.045,
        prevWasFull,
        originsPerTransfer,
      });
    }

    const srcParts: string[] = [];
    if (res.cartMoved > 0) srcParts.push(`推车 ${res.cartMoved}`);
    if (res.cablewayMoved > 0) srcParts.push(`索道 ${res.cablewayMoved}`);
    if (res.porchMoved > 0) srcParts.push(`快递 ${res.porchMoved}`);
    const summaryLabel =
      srcParts.length > 0
        ? `✨ 一键归仓 +${res.moved}（${srcParts.join(' + ')}）`
        : `✨ 一键归仓 +${res.moved} 件物资！`;
    this.onFloatMsg(this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.9, 0)), summaryLabel, '#ffe882');
    gameStore.notifyToast(
      res.message || `✨ 一键归位 ${res.moved} 件 3D 物资！地上与 B1 地下战备库货架肉眼可见变满啦`
    );
  }

  private unboxPorchCrate(boxId?: string): void {
    const res = gameStore.unboxPorchCrate(boxId);
    if (!res) {
      gameStore.notifyToast('气闸拆箱区暂无待拆快递，按 P 手机网购立刻闪电送达！');
      return;
    }
    sfx.playUnbox();
    const origin = this.porchBayPos.clone().add(new THREE.Vector3(0, 0.78, 0));
    this.onFloatMsg(origin.clone().add(new THREE.Vector3(0, 0.85, 0)), `📦 拆箱！${res.boxLabel}`, '#ffe594');
    this.launchFlying3DItems(origin, res.transfers);

    if (res.transfers.length > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，3D 物资正自动飞入本层货架或经由货梯直运 B1 战备库！`);
    } else if (res.toCart > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，货架太满啦，剩余 ${res.toCart} 件已装入推车！`);
    }
  }

  private launchFlying3DItems(
    origin: THREE.Vector3,
    transfers: StockTransfer[],
    prevTiers?: Map<string, number>,
    options?: {
      staggerSec?: number;
      prevWasFull?: Map<string, boolean>;
      originsPerTransfer?: THREE.Vector3[];
    }
  ): void {
    let chimePlayed = false;
    let crossFloorBannerShown = false;
    let popCounter = 0;
    let visualSlot = 0;

    const staggerSec = options?.staggerSec ?? 0.045;
    const maxPerTransfer = transfers.length > 12 ? 1 : transfers.length > 6 ? 2 : 3;

    const launchFloor = this.activeFloor;
    const launchInYard = launchFloor === 'ground' && this.activeZone === 'yard';
    const hostGroup =
      launchFloor === 'basement'
        ? this.basementFloorGroup
        : launchInYard
          ? this.estateAlwaysGroup
          : this.indoorGroundGroup;
    const elevatorShaftPos =
      launchFloor === 'ground' ? new THREE.Vector3(-1.55, 1.15, -3.45) : new THREE.Vector3(-6.8, 1.15, 2.8);
    const yardDoorTargetPos =
      this.playerGroup.position.x > 0
        ? new THREE.Vector3(ESTATE_BOUNDS.backDoorX, 1.45, ESTATE_BOUNDS.backDoorZ)
        : new THREE.Vector3(ESTATE_BOUNDS.frontDoorX, 1.55, ESTATE_BOUNDS.frontDoorZ);

    transfers.forEach((tr, idx) => {
      const target = this.containers3D.get(tr.targetContainerId);
      const containerDef = CONTAINER_MAP[tr.targetContainerId];
      if (!target || !containerDef) return;

      const transferOrigin = options?.originsPerTransfer?.[idx] ?? origin;
      const targetFloor = ROOM_MAP[containerDef.roomId]?.floor ?? target.floor;
      const isSameFloor = targetFloor === launchFloor;
      const end = launchInYard
        ? yardDoorTargetPos.clone()
        : isSameFloor
          ? target.basePos.clone().add(new THREE.Vector3(0, 1.35, 0))
          : elevatorShaftPos.clone();

      const dist = transferOrigin.distanceTo(end);
      const duration = THREE.MathUtils.clamp(0.42 + dist * 0.024, 0.44, 0.82);
      const arcHeight = THREE.MathUtils.clamp(2.0 + dist * 0.14, 2.1, 4.0);

      const transferStartSlot = visualSlot;
      const countVisual = Math.min(tr.count, maxPerTransfer);
      for (let k = 0; k < countVisual; k++) {
        const mesh = createItemModel(tr.itemId);
        mesh.scale.setScalar(0.75);
        mesh.position.copy(transferOrigin);
        mesh.visible = false;
        hostGroup.add(mesh);

        this.flyingItems.push({
          mesh,
          hostGroup,
          start: transferOrigin.clone(),
          end: end.clone(),
          delay: visualSlot * staggerSec,
          elapsed: 0,
          duration,
          arcHeight,
          targetContainerId: tr.targetContainerId,
          crossFloor: !isSameFloor,
          started: false,
          popIndex: popCounter++,
        });
        visualSlot++;
      }

      const newlyFull =
        (Boolean(options?.prevWasFull) &&
          !options!.prevWasFull!.get(tr.targetContainerId) &&
          gameStore.getContainerCount(tr.targetContainerId) >= containerDef.capacity) ||
        (Boolean(prevTiers) &&
          (prevTiers!.get(tr.targetContainerId) ?? 0) < 3 &&
          gameStore.getContainerFillTier(tr.targetContainerId) >= 3);

      const timerId = window.setTimeout(() => {
        this.pendingTimers.delete(timerId);
        if (this.activeFloor !== launchFloor) return;
        const item = ITEM_MAP[tr.itemId];
        if (launchInYard) {
          if (!crossFloorBannerShown) {
            crossFloorBannerShown = true;
            this.onFloatMsg(
              yardDoorTargetPos.clone().add(new THREE.Vector3(0, 1.5, 0)),
              '🏠 物资自动飞入安全屋归位！',
              '#ffe699'
            );
          }
          if (idx < 6) {
            this.onFloatMsg(
              yardDoorTargetPos.clone().add(new THREE.Vector3(0, 0.95 + (idx % 3) * 0.28, 0)),
              `+${tr.count} ${item.name}`,
              '#ffea94'
            );
          }
          if (newlyFull && !chimePlayed) {
            chimePlayed = true;
            sfx.playFullChime();
            this.onFloatMsg(
              yardDoorTargetPos.clone().add(new THREE.Vector3(0, 2.05, 0)),
              `★ ${containerDef.shortName}满溢爆仓！`,
              '#8effb2'
            );
          }
        } else if (isSameFloor) {
          this.onFloatMsg(
            target.basePos.clone().add(new THREE.Vector3(0, 2.55, 0)),
            `+${tr.count} ${item.name}`,
            '#ffea94'
          );

          if (newlyFull && !chimePlayed) {
            chimePlayed = true;
            sfx.playFullChime();
            this.onFloatMsg(target.basePos.clone().add(new THREE.Vector3(0, 3.05, 0)), '★ 满溢爆仓！', '#8effb2');
          }
        } else {
          if (!crossFloorBannerShown) {
            crossFloorBannerShown = true;
            this.onFloatMsg(
              elevatorShaftPos.clone().add(new THREE.Vector3(0, 1.55, 0)),
              launchFloor === 'ground' ? '📦 货梯直运 B1 战备库' : '📦 货梯直运 1F',
              '#7eeeff'
            );
          }
          if (idx < 6) {
            this.onFloatMsg(
              elevatorShaftPos.clone().add(new THREE.Vector3(0, 1.05 + (idx % 3) * 0.25, 0)),
              `+${tr.count} ${item.name}`,
              '#ffea94'
            );
          }
          if (newlyFull && !chimePlayed) {
            chimePlayed = true;
            sfx.playFullChime();
            this.onFloatMsg(
              elevatorShaftPos.clone().add(new THREE.Vector3(0, 2.1, 0)),
              `★ ${containerDef.shortName}满溢爆仓！`,
              '#8effb2'
            );
          }
        }
      }, Math.round((transferStartSlot * staggerSec + duration * 0.85) * 1000));
      this.pendingTimers.add(timerId);
    });
  }

  private triggerHotpot(): void {
    const res = gameStore.enjoyHotpot();
    if (res.ok) {
      const feastTier = res.feastTier ?? 0;
      const moodGain = res.moodGain ?? 0;
      this.hotpotBounce = 1.0;

      if (feastTier >= 1) {
        const tier: 1 | 2 = feastTier === 2 ? 2 : 1;
        sfx.playFeastFanfare(tier);
        const feastLabel =
          res.buffLabel ?? (tier === 2 ? '🌟 山珍盛宴远征 Buff' : '🍲 农家火锅远征 Buff');
        gameEvents.emit('estate-feast', {
          tier,
          label: feastLabel,
          moodGain,
        });

        // Synchronized Orange Cat excited hop/spin + Guard Dog 「阿柴」 celebration!
        this.catJoyDuration = tier === 2 ? 2.6 : 2.1;
        this.catJoyTimer = this.catJoyDuration;
        this.dogJoyDuration = 2.4;
        this.dogJoyTimer = 2.4;

        // Extra celebratory golden rising steam puffs over the hotpot table (0 new PointLights!)
        const puffCount = tier === 2 ? 14 : 9;
        for (let i = 0; i < puffCount; i++) {
          this.spawnSteamPuff(
            this.hotpotAnchorPos.x + (Math.random() - 0.5) * 0.78,
            0.88 + Math.random() * 0.34,
            this.hotpotAnchorPos.z + (Math.random() - 0.5) * 0.78,
            i % 3 === 0 ? 0xffd24d : i % 3 === 1 ? 0xffe88a : 0xffb357,
            0.72,
            0.85 + Math.random() * 0.55,
            1.55 + Math.random() * 0.55
          );
        }

        const headline =
          tier === 2
            ? '🌟 庄园山珍全席盛宴！次日远征大增益！'
            : '🍲 丰盛农家火锅盛宴！次日远征增益生效！';
        this.onFloatMsg(
          this.hotpotGroup.position.clone().add(new THREE.Vector3(0, 1.75, 0)),
          headline,
          '#ffe666'
        );
        this.onFloatMsg(
          this.catGroup.position.clone().add(new THREE.Vector3(0, 1.28, 0)),
          `🐾 橘猫&阿柴欢呼！幸福度 +${moodGain}%`,
          '#ffcf82'
        );
      } else {
        sfx.playHotpot();
        const activeDisaster = gameStore.getState().weather.activeDisaster;
        const label =
          activeDisaster === 'blizzard'
            ? `❄️ 暴雪火锅翻倍！+${moodGain}%`
            : `🍲 火锅真香 +${moodGain}%`;
        this.onFloatMsg(
          this.hotpotGroup.position.clone().add(new THREE.Vector3(0, 1.65, 0)),
          label,
          activeDisaster === 'blizzard' ? '#9ceeff' : '#ffd670'
        );
      }
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerPetCat(): void {
    sfx.playMeow();
    const res = gameStore.petCat();
    this.onFloatMsg(this.catGroup.position.clone().add(new THREE.Vector3(0, 1.2, 0)), '♥ 呼噜噜～', '#ff9ec2');
    gameStore.notifyToast(res.msg);
  }

  private triggerHarvestGreenhouse(): void {
    const res = gameStore.harvestGreenhouse();
    if (res.ok) {
      sfx.playFullChime();
      this.greenhouseBounce = 1.0;
      const activeDisaster = gameStore.getState().weather.activeDisaster;
      const origin = new THREE.Vector3(5.35, this.loftElevation + 1.5, -4.15);
      const label =
        activeDisaster === 'acid_rain'
          ? '☣️ 酸雨温室 3+3 丰收！'
          : '🌱 现摘脆生菜 & 草莓！';
      this.onFloatMsg(
        new THREE.Vector3(5.35, this.loftElevation + 2.65, -4.15),
        label,
        activeDisaster === 'acid_rain' ? '#9eff8c' : '#f2a8ff'
      );
      if (res.transfers.length > 0) {
        this.launchFlying3DItems(origin, res.transfers);
      }
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerWorkbenchUpgrade(): void {
    const res = gameStore.upgradeCartAtWorkbench();
    if (res.ok) {
      sfx.playFullChime();
      this.workshopBounce = 1.0;
      const label =
        gameStore.getState().cartUpgradeLevel >= 2 && res.msg.includes('闹钟')
          ? '🔧 改装闹钟 +2！'
          : `🔧 推车扩容至 ${res.newCapacity} 格！`;
      this.onFloatMsg(new THREE.Vector3(-5.25, 2.1, -3.55), label, '#9effc8');
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerRepairDoor(): void {
    const res = gameStore.repairDoorWithPlate();
    if (res.ok) {
      sfx.playFullChime();
      this.onFloatMsg(new THREE.Vector3(-10.0, 2.65, 2.9), '🛡️ 装甲门加固至 100%！', '#8effb2');
    } else {
      sfx.playBonk();
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerHotBath(): void {
    const res = gameStore.takeHotBath();
    if (res.ok) {
      sfx.playHotpot();
      this.spaBounce = 1.0;
      const activeDisaster = gameStore.getState().weather.activeDisaster;
      const label =
        activeDisaster === 'drought'
          ? `💧 断水照常泡澡！+${res.moodGain}%`
          : activeDisaster === 'blizzard'
            ? `❄️ 暴雪恒温泡澡！+${res.moodGain}%`
            : `🛁 恒温泡泡浴 +${res.moodGain}%`;
      this.onFloatMsg(
        new THREE.Vector3(7.55, 1.85, 3.2),
        label,
        activeDisaster === 'drought' ? '#8ceeff' : '#ffe0c4'
      );
      for (let i = 0; i < 6; i++) {
        this.spawnSteamPuff(
          7.29 + (Math.random() - 0.5) * 1.0,
          0.66 + Math.random() * 0.2,
          3.34 + (Math.random() - 0.5) * 0.52,
          0xeefcff,
          0.46,
          0.55 + Math.random() * 0.28,
          1.45
        );
      }
    }
    gameStore.notifyToast(res.msg);
  }

  private spawnSteamPuff(
    x: number,
    y: number,
    z: number,
    color: number,
    baseOpacity: number,
    vy: number,
    maxLife: number
  ): void {
    const baseRadius = 0.08 + Math.random() * 0.055;
    const puff = new THREE.Mesh(
      this.steamPuffGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: baseOpacity, depthWrite: false })
    );
    puff.position.set(x, y, z);
    puff.scale.setScalar(baseRadius);
    puff.castShadow = false;
    puff.receiveShadow = false;
    this.indoorGroundGroup.add(puff);
    this.steamPuffs.push({ mesh: puff, baseRadius, vy, life: 0, maxLife, baseOpacity });
  }

  private isInBackPondWater(x: number, z: number): boolean {
    // Pond basin x ∈ [12.5, 17.0], z ∈ [-4.8, +0.5], EXCEPT walkable wooden Fishing Deck (x ∈ [11.65, 13.05], z ∈ [-2.75, -1.25])
    if (x > 12.5 && x < 17.0 && z > -4.8 && z < 0.5) {
      const onFishingDeck = x <= 13.05 && z >= -2.75 && z <= -1.25;
      return !onFishingDeck;
    }
    return false;
  }

  private getGroundElevation(x: number, z: number): number {
    if (this.activeZone === 'yard') {
      if (x >= 11.68 && x <= 13.05 && z >= -2.75 && z <= -1.25) {
        return 0.08;
      }
      return 0;
    }
    if (x >= this.stairMaxX && z <= -0.35) {
      return this.loftElevation;
    }
    if (x >= this.stairMinX && x < this.stairMaxX && z >= this.stairMinZ - 0.08 && z <= this.stairMaxZ + 0.08) {
      const t = THREE.MathUtils.clamp((x - this.stairMinX) / (this.stairMaxX - this.stairMinX), 0, 1);
      return t * this.loftElevation;
    }
    return 0;
  }

  private emitCurrentRoomIfChanged(force = false): void {
    const p = this.playerGroup.position;
    const roomId = getRoomAtPosition(this.activeFloor, p.x, p.z, this.activeZone);
    if (force || roomId !== this.lastEmittedRoomId) {
      this.lastEmittedRoomId = roomId;
      gameEvents.emit('current-room-changed', roomId);
    }
  }

  public handleWorldChipClick(chipId: string): boolean {
    if (chipId.startsWith('decor-slot-')) {
      const slotId = chipId.slice('decor-slot-'.length);
      this.handleDecorClick({ kind: 'slot', slotId });
      return true;
    }

    if (chipId.startsWith('lbl_')) {
      const key = chipId.slice('lbl_'.length);
      const container = this.containers3D.get(key);
      if (container) {
        this.handleObjectClick({ type: 'container', id: key, object: container.group });
        return true;
      }

      switch (key) {
        case 'hilltop_gate':
          this.handleObjectClick({ type: 'hilltop_gate', id: 'hilltop_gate', object: this.hilltopEnv.group });
          return true;
        case 'door':
        case 'front_door':
          this.handleObjectClick({ type: 'door', id: 'door', object: this.doorGroup });
          return true;
        case 'back_door':
          this.handleObjectClick({ type: 'back_door', id: 'back_door', object: this.backDoorGroup });
          return true;
        case 'front_farm':
        case 'front_farm_preview':
          sfx.playOpenFridge();
          gameEvents.emit('open-farm-modal', undefined);
          return true;
        case 'guard_dog':
          this.interactWithGuardDog();
          return true;
        case 'cat':
          this.triggerPetCat();
          return true;
        case 'back_pond':
        case 'back_pond_preview':
          this.handlePondFishingAction();
          return true;
        case 'spring_sluice':
          this.interactWithSpringSluice();
          return true;
        case 'pond_drift':
          this.interactWithPondDrift();
          return true;
        case 'b1_spring_intake':
          this.interactWithB1SpringIntake();
          return true;
        case 'cableway_landing':
          this.interactWithCablewayLanding();
          return true;
        case 'watchtower':
          this.interactWithWatchtower();
          return true;
        case 'back_garden':
        case 'back_garden_preview':
          this.openGardenModal();
          return true;
        case 'peephole':
          this.handleObjectClick({ type: 'peephole', id: 'peephole', object: this.securityMonitorGroup });
          return true;
        case 'porch':
          this.unboxPorchCrate();
          return true;
        case 'hotpot':
          this.triggerHotpot();
          return true;
        case 'greenhouse':
          this.triggerHarvestGreenhouse();
          return true;
        case 'workbench':
          this.triggerWorkbenchUpgrade();
          return true;
        case 'radio':
          this.handleObjectClick({ type: 'radio', id: 'radio', object: this.workshopGroup });
          return true;
        case 'bath':
          this.triggerHotBath();
          return true;
        case 'elevator_ground':
        case 'elevator_basement':
          this.triggerElevator();
          return true;
      }
    }

    return false;
  }

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [];
    const state = gameStore.getState();
    const p = this.playerGroup.position;

    // Outdoor Yard Mode: expose ONLY clean outdoor hilltop estate chips with smart priorities & compact Overview texts!
    if (this.activeFloor === 'ground' && this.activeZone === 'yard') {
      if (this.decorRenderer.isDecorMode()) {
        return this.decorRenderer.getWorldLabels('ground', 'yard');
      }
      const isApoc = state.phase === 'apocalypse';
      labels.push({
        id: 'lbl_hilltop_gate',
        position: new THREE.Vector3(-18.05, 3.45, 2.9),
        text: isApoc ? '⚠️ 下山零元购 [E]' : '⛰️ 下山进镇 [E]',
        compactText: isApoc ? '⚠️ 零元购' : '⛰️ 下山进镇',
        className: isApoc ? 'chip-apoc' : 'chip-door',
        clickable: true,
        priority: 82,
      });

      labels.push({
        id: 'lbl_front_door',
        position: new THREE.Vector3(-10.2, 3.35, 2.9),
        text: '🚪 进入安全屋 [E]',
        compactText: '🚪 进屋',
        className: 'chip-door',
        clickable: true,
        priority: 80,
      });

      labels.push({
        id: 'lbl_back_door',
        position: new THREE.Vector3(10.2, 3.1, 0.55),
        text: '🚪 后门进屋 [E]',
        compactText: '🚪 后门',
        className: 'chip-ice',
        clickable: true,
        priority: 76,
      });

      const farmSummary = gameStore.getFarmSummary();
      const farmLabelText =
        farmSummary.ripeCount > 0
          ? `🧺 前院菜地 · ${farmSummary.ripeCount}块可采摘!`
          : farmSummary.dryCount > 0
            ? `💧 前院菜地 · ${farmSummary.dryCount}块待浇水`
            : `🌻 前院菜地 (${farmSummary.plantedCount}/6)`;
      const farmCompactText =
        farmSummary.ripeCount > 0
          ? `🧺 菜地·${farmSummary.ripeCount}熟`
          : farmSummary.dryCount > 0
            ? `💧 菜地·待浇${farmSummary.dryCount}`
            : `🌻 菜地 ${farmSummary.plantedCount}/6`;
      const farmLabelClass =
        farmSummary.ripeCount > 0 ? 'chip-full' : farmSummary.dryCount > 0 ? 'chip-ice' : undefined;
      labels.push({
        id: 'lbl_front_farm',
        position: new THREE.Vector3(-14.0, state.farmCanopyClosed ? 1.88 : 1.5, -2.75),
        text: farmLabelText,
        compactText: farmCompactText,
        className: farmLabelClass,
        clickable: true,
        priority: farmSummary.ripeCount > 0 ? 91 : farmSummary.dryCount > 0 ? 72 : 50,
      });

      const cwStatus = gameStore.getCablewayStatus();
      if (cwStatus.boxesCount > 0) {
        labels.push({
          id: 'lbl_cableway_landing',
          position: new THREE.Vector3(CABLEWAY_HILLTOP_POS.x, 1.55, CABLEWAY_HILLTOP_POS.z),
          text: `🚡 索道到货 ×${cwStatus.boxesCount}箱 [E/点]`,
          compactText: `🚡 索道×${cwStatus.boxesCount}箱`,
          className: 'chip-door',
          clickable: true,
          priority: 96,
        });
      }

      if (!state.watchtowerClueScannedToday && state.cameraMode === 'follow' && p.x < 2) {
        labels.push({
          id: 'lbl_watchtower',
          position: new THREE.Vector3(-17.85, 2.15, -2.2),
          text: '🔭 哨塔瞭望寻宝 [E]',
          compactText: '🔭 哨塔寻宝',
          className: 'chip-door',
          clickable: true,
          priority: 86,
        });
      }

      const springStatus = gameStore.getSpringWaterStatus();
      const canFeedDogFreshFish = springStatus.pondFishStock > 0 && !springStatus.dogFishDigDoneToday;
      const dogPos = this.dogGroup.position;
      const dogLabelText = !state.dogPettedToday
        ? '🐕 阿柴 [摸头+心情]'
        : canFeedDogFreshFish
          ? '🐟 阿柴 [喂鲜鱼寻宝]'
          : !state.dogFedToday
            ? '🦴 阿柴 [喂食护门]'
            : '🛡️ 阿柴守护中';
      const dogCompactText = !state.dogPettedToday
        ? '🐕 阿柴·摸头'
        : canFeedDogFreshFish
          ? '🐟 阿柴寻宝'
          : !state.dogFedToday
            ? '🦴 阿柴·喂食'
            : '🛡️ 阿柴';
      const dogLabelClass = !state.dogPettedToday
        ? 'chip-door'
        : canFeedDogFreshFish || !state.dogFedToday
          ? 'chip-full'
          : undefined;
      labels.push({
        id: 'lbl_guard_dog',
        position: new THREE.Vector3(dogPos.x, dogPos.y + 1.18, dogPos.z),
        text: dogLabelText,
        compactText: dogCompactText,
        className: dogLabelClass,
        clickable: true,
        priority: canFeedDogFreshFish ? 84 : !state.dogPettedToday || !state.dogFedToday ? 68 : 40,
      });

      if (this.catOutdoors) {
        const catPos = this.catGroup.position;
        labels.push({
          id: 'lbl_cat',
          position: new THREE.Vector3(catPos.x, catPos.y + 1.05, catPos.z),
          text: '🐱 晒太阳的小橘猫 [E]',
          compactText: '🐱 橘猫',
          className: state.pettedToday ? undefined : 'chip-door',
          clickable: true,
          priority: state.pettedToday ? 36 : 64,
        });
      }

      const pondRemaining = Math.max(0, POND_DAILY_LIMIT - state.pondFishesCaughtToday);
      const pondChipText =
        this.fishingPhase === 'bite'
          ? '🎣 咬钩！按[E]/点池塘提竿！'
          : this.fishingPhase === 'waiting'
            ? '🎣 等待咬钩中...'
            : `🎣 山泉池塘钓鱼 (${pondRemaining}/${POND_DAILY_LIMIT})`;
      const pondCompactText =
        this.fishingPhase === 'bite'
          ? '🎣 咬钩提竿!'
          : this.fishingPhase === 'waiting'
            ? '🎣 候鱼...'
            : `🎣 钓鱼 ${pondRemaining}/${POND_DAILY_LIMIT}`;
      const pondChipClass = this.fishingPhase === 'bite' ? 'chip-door' : 'chip-ice';
      const pondPriority =
        this.fishingPhase === 'bite'
          ? 100
          : this.fishingPhase === 'waiting'
            ? 92
            : pondRemaining > 0
              ? 60
              : 34;
      labels.push({
        id: 'lbl_back_pond',
        position:
          this.fishingPhase === 'bite'
            ? new THREE.Vector3(14.35, 1.56, -2.05)
            : new THREE.Vector3(14.6, 1.38, -2.2),
        text: pondChipText,
        compactText: pondCompactText,
        className: pondChipClass,
        clickable: true,
        priority: pondPriority,
      });

      // Deduplicate during active fishing bite: suppress drift chip while biting so ONLY ONE urgent pond chip shows!
      if (this.fishingPhase !== 'bite' && springStatus.driftKind !== null && !springStatus.driftClaimedToday) {
        labels.push({
          id: 'lbl_pond_drift',
          position: new THREE.Vector3(15.15, 1.02, -1.65),
          text: '🍾 打捞瀑布漂流物 [E]',
          compactText: '🍾 漂流物',
          className: 'chip-door',
          clickable: true,
          priority: 94,
        });
      }

      if (!springStatus.sluiceOpen || !springStatus.maintainedToday || p.x >= 9.2) {
        const sluiceText = !springStatus.sluiceOpen
          ? '🚰 山泉闸轮 [开闸]'
          : !springStatus.maintainedToday
            ? '💧 山泉闸轮 [疏通]'
            : '💧 山泉活水 · 满压';
        const sluiceCompact = !springStatus.sluiceOpen
          ? '🚰 开闸'
          : !springStatus.maintainedToday
            ? '💧 疏通闸轮'
            : '💧 活水满压';
        const sluiceClass = !springStatus.sluiceOpen
          ? 'chip-door'
          : !springStatus.maintainedToday
            ? 'chip-ice'
            : undefined;
        labels.push({
          id: 'lbl_spring_sluice',
          position: new THREE.Vector3(15.3, 1.12, -4.82),
          text: sluiceText,
          compactText: sluiceCompact,
          className: sluiceClass,
          clickable: true,
          priority: !springStatus.sluiceOpen ? 88 : !springStatus.maintainedToday ? 74 : 42,
        });
      }

      const gardenSum = gameStore.getGardenSummary();
      const gardenChipText =
        gardenSum.bloomingCount > 0 && gardenSum.dryCount > 0
          ? `🌸 园林盆栽 (+${gardenSum.cozyBonus}温馨 · 💧待浇${gardenSum.dryCount})`
          : gardenSum.bloomingCount > 0
            ? `🌸 园林盆栽 (+${gardenSum.cozyBonus}温馨 · ${gardenSum.bloomingCount}盛放)`
            : gardenSum.dryCount > 0
              ? `💧 园林盆栽 · 待浇水 ${gardenSum.dryCount}`
              : `🌸 园林盆栽 (${gardenSum.plantedCount}/6)`;
      const gardenCompactText =
        gardenSum.dryCount > 0
          ? `💧 园林·待浇${gardenSum.dryCount}`
          : gardenSum.bloomingCount > 0
            ? `🌸 园林 +${gardenSum.cozyBonus}温`
            : `🌸 园林 ${gardenSum.plantedCount}/6`;
      const gardenChipClass =
        gardenSum.bloomingCount > 0 ? 'chip-full' : gardenSum.dryCount > 0 ? 'chip-ice' : 'chip-full';
      labels.push({
        id: 'lbl_back_garden',
        position: new THREE.Vector3(15.0, 1.55, 3.35),
        text: gardenChipText,
        compactText: gardenCompactText,
        className: gardenChipClass,
        clickable: true,
        priority: gardenSum.dryCount > 0 ? 66 : gardenSum.bloomingCount > 0 ? 54 : 44,
      });

      return labels;
    }

    // In Decor Mode, display ONLY clean glowing decoration pin chips so the room stays clutter-free!
    if (this.decorRenderer.isDecorMode()) {
      return this.decorRenderer.getWorldLabels(this.activeFloor, this.activeZone);
    }

    // 1. Storage container chips for the active indoor floor ONLY (all clickable!)
    for (const [id, c3d] of this.containers3D.entries()) {
      if (c3d.floor !== this.activeFloor) continue;
      const used = gameStore.getContainerCount(id);
      const tier = gameStore.getContainerFillTier(id);
      const topY =
        c3d.def.kind === 'water'
          ? 1.45
          : c3d.def.kind === 'hardware'
            ? 1.88
            : c3d.def.kind === 'freezer'
              ? 2.7
              : c3d.def.kind === 'med'
                ? 2.48
                : c3d.def.kind === 'bath'
                  ? 2.38
                  : 2.55;
      const medScrapeTag = id === 'med_1' && state.scraped ? ' 🩹可疗伤' : '';
      const nearContainer = p.distanceTo(c3d.basePos) < 3.4;
      const baseContainerPriority = this.activeFloor === 'basement' ? 66 : 54;
      const containerPriority =
        id === 'med_1' && state.scraped ? 95 : nearContainer ? Math.max(baseContainerPriority, 78) : baseContainerPriority;
      labels.push({
        id: `lbl_${id}`,
        position: c3d.basePos.clone().add(new THREE.Vector3(0, topY, 0)),
        text: `${c3d.def.shortName} ${used}/${c3d.def.capacity}${medScrapeTag}`,
        compactText: `${c3d.def.shortName} ${used}/${c3d.def.capacity}`,
        className:
          id === 'med_1' && state.scraped
            ? 'chip-door'
            : tier >= 3
              ? 'chip-full'
              : c3d.def.kind === 'freezer'
                ? 'chip-ice'
                : undefined,
        clickable: true,
        priority: containerPriority,
      });
    }

    if (this.activeFloor === 'ground') {
      const pantryStatus = gameStore.getEstatePantryStatus();
      const feastReady = pantryStatus.uniqueTypes >= 2 && !state.hotpotToday;
      const hotpotText =
        pantryStatus.uniqueTypes >= 3 && !state.hotpotToday
          ? '🌟 庄园盛宴火锅 [E]'
          : pantryStatus.uniqueTypes >= 2 && !state.hotpotToday
            ? '🍲 农家火锅 [E]'
            : state.hotpotToday
              ? '🍲 今日已享火锅'
              : '🍲 暖光火锅 [E]';
      const hotpotCompact =
        pantryStatus.uniqueTypes >= 3 && !state.hotpotToday
          ? '🌟 庄园盛宴'
          : pantryStatus.uniqueTypes >= 2 && !state.hotpotToday
            ? '🍲 农家火锅'
            : '🍲 火锅';
      const nearHotpot = p.distanceTo(this.hotpotAnchorPos) < 2.8;
      labels.push({
        id: 'lbl_hotpot',
        position: new THREE.Vector3(this.hotpotAnchorPos.x, 1.55, this.hotpotAnchorPos.z),
        text: hotpotText,
        compactText: hotpotCompact,
        className: feastReady ? 'chip-full' : state.hotpotToday ? undefined : 'chip-door',
        clickable: true,
        priority: feastReady ? 88 : state.hotpotToday ? 42 : nearHotpot ? 78 : 58,
      });

      labels.push({
        id: 'lbl_door',
        position: new THREE.Vector3(-10.1, 3.2, 2.9),
        text: '🚪 走出前院 [E]',
        compactText: '🚪 前院',
        className: 'chip-door',
        clickable: true,
        priority: 82,
      });

      labels.push({
        id: 'lbl_back_door',
        position: new THREE.Vector3(10.1, 2.95, 0.55),
        text: '🎋 走出后院 [E]',
        compactText: '🎋 后院',
        className: 'chip-ice',
        clickable: true,
        priority: 74,
      });

      labels.push({
        id: 'lbl_peephole',
        position: new THREE.Vector3(-8.35, 2.1, 0.65),
        text: state.peepholeUsedToday ? '👁️ 猫眼已巡' : '👁️ 防盗猫眼',
        compactText: '👁️ 猫眼',
        className: state.peepholeUsedToday ? undefined : 'chip-ice',
        clickable: true,
        priority: state.peepholeUsedToday ? 30 : 70,
      });

      if (state.porchBoxes.length > 0) {
        labels.push({
          id: 'lbl_porch',
          position: new THREE.Vector3(this.porchBayPos.x, 1.55, this.porchBayPos.z),
          text: `📦 待拆快递 ×${state.porchBoxes.length}`,
          compactText: `📦 快递×${state.porchBoxes.length}`,
          className: 'chip-door',
          clickable: true,
          priority: 94,
        });
      }

      labels.push({
        id: 'lbl_greenhouse',
        position: new THREE.Vector3(5.35, this.loftElevation + 2.75, -4.35),
        text: state.harvestedToday ? '🌱 今日已采摘' : '🌱 2F 采摘鲜蔬',
        compactText: state.harvestedToday ? '🌱 温室' : '🌱 2F采摘',
        className: state.harvestedToday ? undefined : 'chip-full',
        clickable: true,
        priority: state.harvestedToday ? 35 : 86,
      });

      labels.push({
        id: 'lbl_workbench',
        position: new THREE.Vector3(-5.45, 1.8, -2.95),
        text: state.cartUpgradeLevel < 2 ? '🔧 扩容工作台' : '🔧 改装闹钟',
        compactText: state.cartUpgradeLevel < 2 ? '🔧 工作台' : '🔧 工坊',
        className: state.cartUpgradeLevel < 2 ? 'chip-full' : undefined,
        clickable: true,
        priority: state.cartUpgradeLevel < 2 ? 66 : 44,
      });

      labels.push({
        id: 'lbl_radio',
        position: new THREE.Vector3(-4.15, 2.38, -3.55),
        text: state.radioUsedToday ? '📻 电台已听' : '📻 末日电台',
        compactText: '📻 电台',
        className: state.radioUsedToday ? undefined : 'chip-full',
        clickable: true,
        priority: state.radioUsedToday ? 32 : 72,
      });

      labels.push({
        id: 'lbl_bath',
        position: new THREE.Vector3(7.65, 1.98, 3.35),
        text: state.bathedToday ? '🛁 今日已泡澡' : '🛁 泡热水澡',
        compactText: state.bathedToday ? '🛁 浴缸' : '🛁 泡澡',
        className: state.bathedToday ? undefined : 'chip-door',
        clickable: true,
        priority: state.bathedToday ? 30 : 68,
      });

      labels.push({
        id: 'lbl_elevator_ground',
        position: new THREE.Vector3(-1.55, 2.95, -3.45),
        text: '⬇ B1 地下战备库 [E]',
        compactText: '⬇ B1货梯',
        className: 'chip-ice',
        clickable: true,
        priority: 80,
      });
    } else {
      labels.push({
        id: 'lbl_elevator_basement',
        position: new THREE.Vector3(-6.8, 2.95, 2.8),
        text: '⬆ 返回 1F 生活层 [E]',
        compactText: '⬆ 1F货梯',
        className: 'chip-ice',
        clickable: true,
        priority: 82,
      });

      const springStatus = gameStore.getSpringWaterStatus();
      const b1PipeText = !springStatus.sluiceOpen
        ? '💧 山泉进水管 [已关闸]'
        : !springStatus.b1FilterFlushedToday
          ? '💧 山泉进水管 [冲洗滤芯]'
          : '💧 山泉进水管 [已冲洗]';
      const b1PipeCompact = !springStatus.sluiceOpen
        ? '💧 进水管(关)'
        : !springStatus.b1FilterFlushedToday
          ? '💧 冲洗滤芯'
          : '💧 进水管';
      labels.push({
        id: 'lbl_b1_spring_intake',
        position: new THREE.Vector3(6.6, 2.76, -4.32),
        text: b1PipeText,
        compactText: b1PipeCompact,
        className: springStatus.sluiceOpen && !springStatus.b1FilterFlushedToday ? 'chip-ice' : undefined,
        clickable: true,
        priority: !springStatus.sluiceOpen ? 84 : !springStatus.b1FilterFlushedToday ? 86 : 48,
      });
    }

    // 2. Append active-floor DecorationRenderer world labels (slot chips in Decor Mode)
    const decorLabels = this.decorRenderer.getWorldLabels(this.activeFloor, this.activeZone);
    for (const dl of decorLabels) {
      labels.push(dl);
    }

    return labels;
  }

  private updateCutawayWalls(dt: number): void {
    const p = this.playerGroup.position;
    const isDecor = this.decorRenderer.isDecorMode();
    const placed = gameStore.getState().placedDecorations;
    const lerpSpeed = Math.min(1, dt * 8.5);

    for (const w of this.cutawayWalls) {
      if (w.floor !== this.activeFloor) {
        w.pivot.scale.y = 1.0;
        continue;
      }

      let shouldCut = false;

      // Never lower a wall while player is inspecting/decorating a slot on or in front of it!
      const inspectingGuardedSlot =
        isDecor &&
        this.selectedDecorSlotId !== null &&
        ((w.mountedSlotId && this.selectedDecorSlotId === w.mountedSlotId) ||
          (w.guardSlotIds?.includes(this.selectedDecorSlotId) ?? false));

      if (!inspectingGuardedSlot) {
        if (w.orientation === 'z') {
          // East-west wall sits BETWEEN SW camera (+Z, -X) and player when player is NORTH of wall (p.z < wall.z - 0.15)
          // and horizontally in the wall's sightline shadow!
          const behindWall = p.z < w.coord - 0.15;
          const horizShadow = p.x >= w.spanMin - 0.6 && p.x <= w.spanMax + 1.4;
          const standingInFrontWithWallDecor = Boolean(w.mountedSlotId && placed[w.mountedSlotId] && p.z >= w.coord - 0.15);
          if (behindWall && horizShadow && !standingInFrontWithWallDecor && !isDecor) {
            shouldCut = true;
          }
        } else {
          // North-south wall sits BETWEEN SW camera (-X, +Z) and player when player is EAST of wall (p.x > wall.x + 0.1)
          // and within its Z band (shifted slightly north by camera SW azimuth)!
          const behindWall = p.x > w.coord + 0.1 && p.x < w.coord + 4.8;
          const vertShadow = p.z >= w.spanMin - 1.2 && p.z <= w.spanMax + 0.55;
          if (behindWall && vertShadow) {
            shouldCut = true;
          }
        }
      }

      const targetScaleY = shouldCut ? w.minScaleY : 1.0;
      w.pivot.scale.y = THREE.MathUtils.lerp(w.pivot.scale.y, targetScaleY, lerpSpeed);

      // Keep any wall-mounted decoration cleanly tucked away while its backing feature wall is cut down
      if (w.mountedSlotId) {
        if (w.mountedAnchor === undefined) {
          const hostDecorGroup =
            w.floor === 'ground' ? this.decorRenderer.groundGroup : this.decorRenderer.basementGroup;
          w.mountedAnchor = hostDecorGroup.getObjectByName(`decor_slot_${w.mountedSlotId}`) ?? null;
        }
        if (w.mountedAnchor) {
          w.mountedAnchor.visible = isDecor || w.pivot.scale.y > 0.68;
        }
      }
    }
  }

  private updateOrangeCat(dt: number, t: number): void {
    // Celebratory hop & spin when an Estate Feast is cooked!
    if (this.catJoyTimer > 0) {
      this.catJoyTimer = Math.max(0, this.catJoyTimer - dt);
      const totalDur = Math.max(0.2, this.catJoyDuration);
      const u = 1 - this.catJoyTimer / totalDur;
      const hop = Math.abs(Math.sin(u * Math.PI * 5)) * 0.34;
      this.catGroup.position.y = this.catHomePos.y + hop;
      this.catGroup.rotation.y += dt * Math.PI * 4.2;
      this.catGroup.scale.set(1 + hop * 0.22, 1 - hop * 0.1, 1 + hop * 0.22);
      if (this.catTail) this.catTail.rotation.z = Math.sin(t * 24) * 0.58;
      return;
    }

    const catTreePos = this.decorRenderer.getCatTreeWorldPos('ground', this.tmpCatTreePos);
    const desiredPos = this.tmpCatDesiredPos.copy(this.catHomePos);
    let desiredYaw = 0.78;

    if (catTreePos) {
      this.catCycleClock += dt;
      // Smoothly alternate every 12 seconds between curled beside hotpot and playing beside the cat tree!
      const goToTree = Math.floor(this.catCycleClock / 12) % 2 === 1;
      if (goToTree) {
        // Stand slightly south-west of the cat tree looking warmly up at it
        const tx = THREE.MathUtils.clamp(catTreePos.x - 0.45, -4.6, 1.75);
        const tz = THREE.MathUtils.clamp(catTreePos.z + 0.65, 0.5, 4.75);
        desiredPos.set(tx, catTreePos.y + 0.04, tz);
        desiredYaw = Math.atan2(catTreePos.x - tx, catTreePos.z - tz);
      }
    } else {
      this.catCycleClock = 0;
    }

    const dx = desiredPos.x - this.catGroup.position.x;
    const dz = desiredPos.z - this.catGroup.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist > 0.08) {
      const catSpeed = 1.65;
      const step = Math.min(dist, catSpeed * dt);
      this.catGroup.position.x += (dx / dist) * step;
      this.catGroup.position.z += (dz / dist) * step;
      this.catGroup.position.y = desiredPos.y + Math.abs(Math.sin(t * 5.2)) * 0.09;
      const moveYaw = Math.atan2(dx, dz);
      this.catGroup.rotation.y = THREE.MathUtils.lerp(this.catGroup.rotation.y, moveYaw, Math.min(1, dt * 8));
    } else {
      this.catGroup.position.x = THREE.MathUtils.lerp(this.catGroup.position.x, desiredPos.x, Math.min(1, dt * 8));
      this.catGroup.position.z = THREE.MathUtils.lerp(this.catGroup.position.z, desiredPos.z, Math.min(1, dt * 8));
      this.catGroup.position.y = THREE.MathUtils.lerp(this.catGroup.position.y, desiredPos.y, Math.min(1, dt * 8));
      this.catGroup.rotation.y = THREE.MathUtils.lerp(this.catGroup.rotation.y, desiredYaw, Math.min(1, dt * 5));
    }

    this.catGroup.scale.set(1 + Math.sin(t) * 0.025, 1 - Math.sin(t) * 0.025, 1 + Math.sin(t) * 0.025);
    if (this.catTail) this.catTail.rotation.z = Math.sin(t * (dist > 0.08 ? 3.2 : 1.8)) * 0.28;
  }

  private updateOutdoorOrangeCat(dt: number, t: number): void {
    const p = this.playerGroup.position;
    const catPos = this.catGroup.position;
    if (this.catJoyTimer > 0) {
      this.catJoyTimer = Math.max(0, this.catJoyTimer - dt);
      const totalDur = Math.max(0.2, this.catJoyDuration);
      const u = 1 - this.catJoyTimer / totalDur;
      const hop = Math.abs(Math.sin(u * Math.PI * 5)) * 0.34;
      catPos.x = THREE.MathUtils.lerp(catPos.x, this.catSunMatPos.x, Math.min(1, dt * 8));
      catPos.z = THREE.MathUtils.lerp(catPos.z, this.catSunMatPos.z, Math.min(1, dt * 8));
      catPos.y = this.catSunMatPos.y + hop;
      this.catGroup.rotation.y += dt * Math.PI * 4.2;
      this.catGroup.scale.set(1 + hop * 0.22, 1 - hop * 0.1, 1 + hop * 0.22);
      if (this.catTail) this.catTail.rotation.z = Math.sin(t * 24) * 0.58;
      return;
    }
    catPos.x = THREE.MathUtils.lerp(catPos.x, this.catSunMatPos.x, Math.min(1, dt * 8));
    catPos.y = THREE.MathUtils.lerp(catPos.y, this.catSunMatPos.y, Math.min(1, dt * 8));
    catPos.z = THREE.MathUtils.lerp(catPos.z, this.catSunMatPos.z, Math.min(1, dt * 8));

    const distToPlayer = Math.hypot(p.x - catPos.x, p.z - catPos.z);
    const desiredYaw = distToPlayer < 2.6 ? Math.atan2(p.x - catPos.x, p.z - catPos.z) : 0.42;
    this.catGroup.rotation.y = this.lerpAngle(this.catGroup.rotation.y, desiredYaw, Math.min(1, dt * 4.5));
    this.catGroup.scale.set(1 + Math.sin(t * 1.1) * 0.028, 1 - Math.sin(t * 1.1) * 0.028, 1 + Math.sin(t * 1.1) * 0.028);
    if (this.catTail) this.catTail.rotation.z = Math.sin(t * (distToPlayer < 2.6 ? 2.8 : 1.6)) * 0.26;
  }

  private updateYardElectricDefense(dt: number, t: number, weatherMode: WeatherVisualMode, hasPower: boolean): void {
    // Exterior Apocalypse shambling zombies, High-Voltage Electric Fence Zaps & Blood Moon Horde drama!
    if (gameStore.getState().phase === 'apocalypse') {
      const isBloodMoon = weatherMode === 'blood_moon';
      const speedMult = isBloodMoon ? 1.4 : 1.0;

      for (const z of this.streetZombies) {
        if (!z.group.visible) continue;
        z.group.position.z += z.dir * z.speed * speedMult * dt;
        if (z.group.position.z > z.baseZ + z.range) z.dir = -1;
        if (z.group.position.z < z.baseZ - z.range) z.dir = 1;
        z.group.position.x = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(z.group.position.x, z.baseX, Math.min(1, dt * 0.65)),
          -20.8,
          -18.5
        );
        z.group.position.y =
          -0.04 + Math.abs(Math.sin(t * (isBloodMoon ? 4.4 : 3.0) + z.baseZ)) * (isBloodMoon ? 0.08 : 0.06);
        z.group.rotation.y = z.dir > 0 ? 0.25 : Math.PI - 0.25;
      }

      // High-Voltage Electric Fence Zap when a zombie brushes too close to the relocated west perimeter fence (x = -18.08)!
      if (hasPower) {
        this.fenceZapClock += dt;
        const zapInterval = isBloodMoon ? 3.2 : 6.8;
        if (this.fenceZapClock >= zapInterval) {
          this.fenceZapClock = 0;
          const visibleZombies = this.streetZombies.filter((z) => z.group.visible);
          if (visibleZombies.length > 0) {
            visibleZombies.sort((a, b) => b.group.position.x - a.group.position.x);
            const candidateCount = Math.min(3, visibleZombies.length);
            const victim = visibleZombies[Math.floor(Math.random() * candidateCount)];
            const zapPos = new THREE.Vector3(
              -18.08,
              1.15,
              THREE.MathUtils.clamp(victim.group.position.z, -5.6, 5.6)
            );
            this.hilltopEnv.triggerFenceZap(zapPos);
            sfx.playElectricZap();
            victim.group.position.x = Math.max(-20.8, victim.group.position.x - 0.45);
            this.onFloatMsg(
              zapPos.clone().add(new THREE.Vector3(0, 0.9, 0)),
              '⚡ 高压电网击退丧尸！',
              '#78f6ff'
            );
          }
        }
      }

      this.doorThumpClock += dt;
      const thumpInterval = isBloodMoon ? 5.5 : 11.0;
      if (this.doorThumpClock > thumpInterval) {
        this.doorThumpClock = 0;
        if (isBloodMoon) {
          sfx.playDoorThud();
          this.doorShakeTimer = 0.25;
          this.onFloatMsg(
            new THREE.Vector3(-18.0, 2.75, 2.9),
            '🛡️ 尸潮冲击山顶铁门！防爆墙与电网稳如泰山',
            '#ff9aa8'
          );
        } else {
          this.onFloatMsg(new THREE.Vector3(-18.0, 2.6, 2.9), '砰！山顶高压防线稳如泰山', '#9ce0ff');
        }
      }
    }

    if (this.doorShakeTimer > 0) {
      this.doorShakeTimer = Math.max(0, this.doorShakeTimer - dt);
      const shakeAmp = (this.doorShakeTimer / 0.25) * 0.05;
      this.doorGroup.position.x = this.doorAnchorPos.x + Math.sin(this.doorShakeTimer * 75) * shakeAmp;
    } else if (this.doorGroup.position.x !== this.doorAnchorPos.x) {
      this.doorGroup.position.x = this.doorAnchorPos.x;
    }
  }

  private updateGuardDog(dt: number, t: number, weatherMode: WeatherVisualMode): void {
    if (!this.dogGroup) return;
    const state = gameStore.getState();
    const dogPos = this.dogGroup.position;
    const p = this.playerGroup.position;
    const inYard = this.activeZone === 'yard';
    const distToPlayer = inYard ? Math.hypot(p.x - dogPos.x, p.z - dogPos.z) : 99;
    const playerNear = distToPlayer < 2.75;
    const yawToPlayer = Math.atan2(p.x - dogPos.x, p.z - dogPos.z);

    // 1. Joyful pet/feed/fresh-fish celebration hop & spin animation takes priority
    if (this.dogJoyTimer > 0) {
      this.dogJoyTimer = Math.max(0, this.dogJoyTimer - dt);
      const totalDur = Math.max(0.2, this.dogJoyDuration);
      const u = 1 - this.dogJoyTimer / totalDur;
      const isBigCelebration = totalDur > 1.2;
      const hop = Math.abs(Math.sin(u * Math.PI * (isBigCelebration ? 5 : 2))) * (isBigCelebration ? 0.36 : 0.32);
      dogPos.y = 0.01 + hop;
      if (u < (isBigCelebration ? 0.8 : 0.65)) {
        this.dogGroup.rotation.y += dt * Math.PI * (isBigCelebration ? 3.8 : 3.1);
      } else {
        this.dogGroup.rotation.y = this.lerpAngle(this.dogGroup.rotation.y, yawToPlayer, Math.min(1, dt * 10));
      }
      this.dogGroup.scale.set(1 + hop * 0.16, 1 - hop * 0.08, 1 + hop * 0.16);
      if (this.dogTail) this.dogTail.rotation.z = Math.sin(t * (isBigCelebration ? 24 : 18)) * 0.58;
      if (this.dogHead) {
        this.dogHead.rotation.y = THREE.MathUtils.lerp(this.dogHead.rotation.y, 0, Math.min(1, dt * 10));
        this.dogHead.rotation.z = Math.sin(u * Math.PI * (isBigCelebration ? 8 : 4)) * 0.16;
      }
      for (const paw of this.dogPaws) {
        paw.rotation.x = THREE.MathUtils.lerp(paw.rotation.x, isBigCelebration ? Math.sin(t * 20) * 0.35 : 0, Math.min(1, dt * 12));
      }
      return;
    }

    // 2. Determine expressive AI mode: Blood Moon / Apoc Gate Guard vs Blizzard/Acid Kennel Rest vs Sunny Yard Patrol
    const isBloodMoon = weatherMode === 'blood_moon';
    const isSevereStorm = weatherMode === 'blizzard' || weatherMode === 'acid_rain';
    const isApocGuard = isBloodMoon || (!isSevereStorm && state.phase === 'apocalypse');

    this.dogPatrolClock += dt;
    let targetX = this.dogKennelRestPos.x;
    let targetZ = this.dogKennelRestPos.z;
    let idleYaw = Math.PI * 0.35;
    let moveSpeed = 1.65;
    let tailSpeed = 3.2;
    let tailAmp = 0.28;

    if (isApocGuard) {
      // Alert West Mountain Gate patrol facing west toward zombies outside the electric fence
      const cyclePeriod = isBloodMoon ? 5.0 : 7.0;
      const phase = (this.dogPatrolClock % cyclePeriod) / cyclePeriod;
      targetX = -16.6;
      targetZ = phase < 0.5 ? 1.85 : 3.75;
      idleYaw = -Math.PI * 0.5;
      moveSpeed = isBloodMoon ? 2.15 : 1.75;
      tailSpeed = isBloodMoon ? 6.5 : 4.2;
      tailAmp = 0.24;

      // Periodic energetic guard hop at the gate
      this.dogGuardHopClock += dt;
      const hopInterval = isBloodMoon ? 2.5 : 4.2;
      if (this.dogGuardHopClock >= hopInterval) {
        this.dogGuardHopClock = 0;
        this.dogGuardHopPhase = 1.0;
      }
    } else if (isSevereStorm) {
      // Cozy rest right outside the warm timber kennel during Blizzard / Acid Rain
      targetX = this.dogKennelRestPos.x;
      targetZ = this.dogKennelRestPos.z;
      idleYaw = playerNear ? yawToPlayer : Math.PI * 0.35;
      moveSpeed = 1.5;
      tailSpeed = playerNear ? 6.5 : 2.0;
      tailAmp = playerNear ? 0.36 : 0.16;
      this.dogGuardHopPhase = 0;
    } else {
      // Sunny / Calm / Pre-Apoc: trots happily between kennel, sun-mat & front driveway
      const wpIdx = Math.floor(this.dogPatrolClock / 6.5) % this.dogSunnyWaypoints.length;
      const wp = this.dogSunnyWaypoints[wpIdx];
      if (playerNear) {
        // Pause trotting to greet the player happily!
        targetX = dogPos.x;
        targetZ = dogPos.z;
        idleYaw = yawToPlayer;
        tailSpeed = 9.5;
        tailAmp = 0.45;
      } else {
        targetX = wp.x;
        targetZ = wp.z;
        idleYaw = wpIdx === 2 ? Math.PI * 0.15 : Math.PI * 0.4;
        moveSpeed = 1.75;
        tailSpeed = 4.6;
        tailAmp = 0.32;
      }
      this.dogGuardHopPhase = 0;
    }

    const dx = targetX - dogPos.x;
    const dz = targetZ - dogPos.z;
    const dist = Math.hypot(dx, dz);

    let extraHopY = 0;
    if (this.dogGuardHopPhase > 0) {
      this.dogGuardHopPhase = Math.max(0, this.dogGuardHopPhase - dt * 3.4);
      extraHopY = Math.sin(this.dogGuardHopPhase * Math.PI) * 0.2;
    }

    if (dist > 0.08) {
      const step = Math.min(dist, moveSpeed * dt);
      dogPos.x += (dx / dist) * step;
      dogPos.z += (dz / dist) * step;
      dogPos.y = 0.01 + Math.abs(Math.sin(t * 7.8)) * 0.075 + extraHopY;
      const moveYaw = Math.atan2(dx, dz);
      this.dogGroup.rotation.y = this.lerpAngle(this.dogGroup.rotation.y, moveYaw, Math.min(1, dt * 8.5));
      this.dogGroup.scale.set(1, 1, 1);
      tailSpeed = Math.max(tailSpeed, 6.8);
      const stride = Math.sin(t * 11.5) * 0.42;
      if (this.dogPaws.length === 4) {
        this.dogPaws[0].rotation.x = stride;
        this.dogPaws[1].rotation.x = -stride;
        this.dogPaws[2].rotation.x = -stride;
        this.dogPaws[3].rotation.x = stride;
      }
    } else {
      dogPos.x = THREE.MathUtils.lerp(dogPos.x, targetX, Math.min(1, dt * 8));
      dogPos.z = THREE.MathUtils.lerp(dogPos.z, targetZ, Math.min(1, dt * 8));
      dogPos.y = THREE.MathUtils.lerp(dogPos.y, 0.01 + extraHopY, Math.min(1, dt * 12));
      this.dogGroup.rotation.y = this.lerpAngle(this.dogGroup.rotation.y, idleYaw, Math.min(1, dt * 5.5));
      const breath = Math.sin(t * (isSevereStorm ? 1.3 : 2.0)) * 0.024;
      this.dogGroup.scale.set(1 + breath, 1 - breath, 1 + breath);
      for (const paw of this.dogPaws) {
        paw.rotation.x = THREE.MathUtils.lerp(paw.rotation.x, 0, Math.min(1, dt * 10));
      }
    }

    // Expressive curled tail wag & head turn/tilt toward nearby player
    if (this.dogTail) {
      this.dogTail.rotation.z = Math.sin(t * tailSpeed) * tailAmp;
    }
    if (this.dogHead) {
      let targetHeadYaw = 0;
      let targetHeadTilt = 0;
      if (playerNear) {
        targetHeadYaw = THREE.MathUtils.clamp(
          this.shortestAngleDelta(this.dogGroup.rotation.y, yawToPlayer),
          -0.6,
          0.6
        );
        targetHeadTilt = Math.sin(t * 1.9) * 0.1;
      } else if (isApocGuard && dist <= 0.08) {
        targetHeadYaw = Math.sin(t * 1.4) * 0.22;
      }
      this.dogHead.rotation.y = THREE.MathUtils.lerp(this.dogHead.rotation.y, targetHeadYaw, Math.min(1, dt * 7));
      this.dogHead.rotation.z = THREE.MathUtils.lerp(this.dogHead.rotation.z, targetHeadTilt, Math.min(1, dt * 6));
    }
  }

  public update(
    dt: number,
    input: {
      moveX: number;
      moveZ: number;
      interactPressed: boolean;
      stockAllPressed: boolean;
      repairDoorPressed?: boolean;
    }
  ): void {
    // 1. Move 3D toy survivor & cart smoothly with multi-floor & staircase collision handling
    if (input.moveX !== 0 || input.moveZ !== 0) {
      if (this.fishingPhase !== 'idle') {
        this.cancelFishing(false);
      }
      const speed = 5.4;
      const curX = this.playerGroup.position.x;
      const curZ = this.playerGroup.position.z;

      let nextX = curX + input.moveX * speed * dt;
      let nextZ = curZ + input.moveZ * speed * dt;

      if (this.activeFloor === 'ground' && this.activeZone === 'yard') {
        // Outdoor Hilltop Estate movement: Front Yard + South Connecting Garden Path + Back Yard
        nextX = THREE.MathUtils.clamp(nextX, ESTATE_BOUNDS.frontYardMinX, ESTATE_BOUNDS.backYardMaxX);
        nextZ = THREE.MathUtils.clamp(nextZ, ESTATE_BOUNDS.yardMinZ, ESTATE_BOUNDS.yardMaxZ);

        // Slide-along collision around the enclosed central Safe House box (x ∈ [-10.45, +10.45], z < +5.65)
        if (nextX > ESTATE_BOUNDS.frontYardMaxX && nextX < ESTATE_BOUNDS.backYardMinX && nextZ < ESTATE_BOUNDS.southPathMinZ) {
          if (curX <= ESTATE_BOUNDS.frontYardMaxX) {
            nextX = ESTATE_BOUNDS.frontYardMaxX;
          } else if (curX >= ESTATE_BOUNDS.backYardMinX) {
            nextX = ESTATE_BOUNDS.backYardMinX;
          } else {
            nextZ = ESTATE_BOUNDS.southPathMinZ;
          }
        }

        // Slide-along collision around Back Yard Mountain Spring Pond basin (fishing deck stays walkable!)
        if (this.isInBackPondWater(nextX, nextZ)) {
          const xOk = !this.isInBackPondWater(nextX, curZ);
          const zOk = !this.isInBackPondWater(curX, nextZ);
          if (xOk && !zOk) {
            nextZ = curZ;
          } else if (zOk && !xOk) {
            nextX = curX;
          } else {
            nextX = curX;
            nextZ = curZ;
          }
        }
      } else if (this.activeFloor === 'ground') {
        nextX = THREE.MathUtils.clamp(nextX, -9.4, 9.3);
        nextZ = THREE.MathUtils.clamp(nextZ, -4.8, 4.85);

        const on2F = curX >= this.stairMaxX - 0.05 && curZ <= -0.45 && this.playerGroup.position.y > 1.45;
        const onStairs =
          !on2F &&
          curX >= this.stairMinX - 0.05 &&
          curX <= this.stairMaxX + 0.05 &&
          curZ >= this.stairMinZ &&
          curZ <= this.stairMaxZ;

        if (on2F) {
          // Stay cleanly inside 2F glass balustrade unless descending back through stair doorway gap
          nextZ = THREE.MathUtils.clamp(nextZ, -4.75, -0.75);
          nextX = THREE.MathUtils.clamp(nextX, this.stairMinX, 9.35);
          if (nextX < this.stairMaxX + 0.02) {
            const inStairGap = nextZ >= this.stairMinZ + 0.12 && nextZ <= this.stairMaxZ - 0.12;
            if (!inStairGap) {
              nextX = Math.max(this.stairMaxX + 0.02, curX);
            }
          }
        } else if (onStairs) {
          // Walk cleanly along stair treads between north/south glass stair handrails
          nextZ = THREE.MathUtils.clamp(nextZ, this.stairMinZ + 0.14, this.stairMaxZ - 0.14);
        } else {
          // 1F ground movement: prevent walking under solid 2F plinth (x > 2.12, z < -0.15)
          // except through the stair entry mouth!
          const inStairMouthZ = nextZ >= this.stairMinZ + 0.12 && nextZ <= this.stairMaxZ - 0.12;
          if (nextX > 2.12 && nextZ < -0.12) {
            if (curZ >= -0.12) {
              nextZ = Math.max(-0.12, curZ);
            } else if (!inStairMouthZ) {
              nextX = Math.min(2.12, curX);
            }
          }

          // Prevent clipping sideways through stair stringers when walking beside the stairs on 1F
          if (nextX > this.stairMinX + 0.08 && nextX < this.stairMaxX + 0.15) {
            if (curZ < this.stairMinZ && nextZ > this.stairMinZ - 0.18) {
              nextZ = Math.min(curZ, this.stairMinZ - 0.18);
            } else if (curZ > this.stairMaxZ && nextZ < this.stairMaxZ + 0.18) {
              nextZ = Math.max(curZ, this.stairMaxZ + 0.18);
            }
          }

          // 1F Interior Partition Collisions (wide doorways kept 100% open!)
          // Airlock / Lounge divider at x = -5.2 (z > 1.2)
          if (nextZ > 1.22) {
            if (curX < -5.2 && nextX > -5.54) nextX = Math.min(curX, -5.54);
            if (curX > -5.2 && nextX < -4.86) nextX = Math.max(curX, -4.86);
          }
          // Lounge / Spa divider at x = 2.2 (z > 1.88)
          if (nextZ > 1.88) {
            if (curX < 2.2 && nextX > 1.86) nextX = Math.min(curX, 1.86);
            if (curX > 2.2 && nextX < 2.54) nextX = Math.max(curX, 2.54);
          }
          // Living North Feature Wall at z = -0.4 (x ∈ [-5.2, -2.2])
          if (nextX > -5.12 && nextX < -2.28) {
            if (curZ < -0.4 && nextZ > -0.74) nextZ = Math.min(curZ, -0.74);
            if (curZ > -0.4 && nextZ < -0.06) nextZ = Math.max(curZ, -0.06);
          }
          // Airlock / Medbay divider at z = -0.4 (x < -7.2)
          if (nextX < -7.22) {
            if (curZ < -0.4 && nextZ > -0.74) nextZ = Math.min(curZ, -0.74);
            if (curZ > -0.4 && nextZ < -0.06) nextZ = Math.max(curZ, -0.06);
          }
          // Medbay / Central Hub divider at x = -3.2 (z < -2.38)
          if (nextZ < -2.38) {
            if (curX < -3.2 && nextX > -3.54) nextX = Math.min(curX, -3.54);
            if (curX > -3.2 && nextX < -2.86) nextX = Math.max(curX, -2.86);
          }
        }
      } else {
        // Basement B1 movement
        nextX = THREE.MathUtils.clamp(nextX, -9.05, 8.95);
        nextZ = THREE.MathUtils.clamp(nextZ, -4.25, 4.4);

        // dry_vault / cold_storage divider at x = -2.8 (z < -0.92)
        if (nextZ < -0.92) {
          if (curX < -2.8 && nextX > -3.14) nextX = Math.min(curX, -3.14);
          if (curX > -2.8 && nextX < -2.46) nextX = Math.max(curX, -2.46);
        }
        // cold_storage / utility_room divider at x = 3.6 (z < -0.92)
        if (nextZ < -0.92) {
          if (curX < 3.6 && nextX > 3.26) nextX = Math.min(curX, 3.26);
          if (curX > 3.6 && nextX < 3.94) nextX = Math.max(curX, 3.94);
        }
        // Elevator Landing / vault_lounge divider at x = -3.2 (z > 2.22)
        if (nextZ > 2.22) {
          if (curX < -3.2 && nextX > -3.54) nextX = Math.min(curX, -3.54);
          if (curX > -3.2 && nextX < -2.86) nextX = Math.max(curX, -2.86);
        }
      }

      this.playerGroup.position.x = nextX;
      this.playerGroup.position.z = nextZ;

      const baseY = this.activeFloor === 'ground' ? this.getGroundElevation(nextX, nextZ) : 0;
      const targetYaw = Math.atan2(input.moveX, input.moveZ);
      this.playerGroup.rotation.y = targetYaw;

      this.walkClock += dt * 12;
      this.playerGroup.position.y = baseY + 0.04 + Math.abs(Math.sin(this.walkClock)) * 0.1;

      // Rolling shopping cart follows behind survivor smoothly across Yards, 1F, stairs, 2F & B1!
      const isYard = this.activeFloor === 'ground' && this.activeZone === 'yard';
      const minBoundX = isYard ? ESTATE_BOUNDS.frontYardMinX + 0.1 : this.activeFloor === 'ground' ? -9.2 : -8.95;
      const maxBoundX = isYard ? ESTATE_BOUNDS.backYardMaxX - 0.1 : this.activeFloor === 'ground' ? 9.2 : 8.85;
      const minBoundZ = isYard ? ESTATE_BOUNDS.yardMinZ + 0.1 : this.activeFloor === 'ground' ? -4.7 : -4.15;
      const maxBoundZ = isYard ? ESTATE_BOUNDS.yardMaxZ - 0.05 : this.activeFloor === 'ground' ? 4.75 : 4.3;

      let desiredCartX = THREE.MathUtils.clamp(nextX - input.moveX * 0.92, minBoundX, maxBoundX);
      let desiredCartZ = THREE.MathUtils.clamp(nextZ - input.moveZ * 0.92, minBoundZ, maxBoundZ);
      if (isYard) {
        if (
          desiredCartX > ESTATE_BOUNDS.frontYardMaxX &&
          desiredCartX < ESTATE_BOUNDS.backYardMinX &&
          desiredCartZ < ESTATE_BOUNDS.southPathMinZ
        ) {
          if (nextX <= ESTATE_BOUNDS.frontYardMaxX) desiredCartX = ESTATE_BOUNDS.frontYardMaxX;
          else if (nextX >= ESTATE_BOUNDS.backYardMinX) desiredCartX = ESTATE_BOUNDS.backYardMinX;
          else desiredCartZ = ESTATE_BOUNDS.southPathMinZ;
        }
        if (this.isInBackPondWater(desiredCartX, desiredCartZ)) {
          desiredCartX = nextX;
          desiredCartZ = nextZ;
        }
      } else if (this.activeFloor === 'ground' && baseY > 0.15 && baseY < this.loftElevation - 0.15) {
        desiredCartZ = THREE.MathUtils.clamp(desiredCartZ, this.stairMinZ + 0.16, this.stairMaxZ - 0.16);
      }

      this.cartCtrl.group.position.x = THREE.MathUtils.lerp(
        this.cartCtrl.group.position.x,
        desiredCartX,
        Math.min(1, dt * 6.5)
      );
      this.cartCtrl.group.position.z = THREE.MathUtils.lerp(
        this.cartCtrl.group.position.z,
        desiredCartZ,
        Math.min(1, dt * 6.5)
      );
      const cartBaseY =
        this.activeFloor === 'ground'
          ? this.getGroundElevation(this.cartCtrl.group.position.x, this.cartCtrl.group.position.z)
          : 0;
      this.cartCtrl.group.position.y = THREE.MathUtils.lerp(
        this.cartCtrl.group.position.y,
        cartBaseY + 0.04,
        Math.min(1, dt * 10)
      );
      this.cartCtrl.group.rotation.y = targetYaw - Math.PI / 2;

      this.emitCurrentRoomIfChanged();
    } else {
      const restBaseY =
        this.activeFloor === 'ground'
          ? this.getGroundElevation(this.playerGroup.position.x, this.playerGroup.position.z)
          : 0;
      this.playerGroup.position.y = THREE.MathUtils.lerp(
        this.playerGroup.position.y,
        restBaseY + 0.04,
        Math.min(1, dt * 10)
      );
    }

    this.updatePondFishing(dt);

    // 2. Smooth Blind-Box Exterior Shell Lift/Drop Animation + Dynamic Wall Cutaway + Gear Idle
    if (this.shellAnimState !== 'idle') {
      this.shellAnimProgress = Math.min(1, this.shellAnimProgress + dt / 0.28);
      const ease = 1 - Math.pow(1 - this.shellAnimProgress, 3);
      if (this.shellAnimState === 'opening') {
        this.exteriorShellGroup.position.y = THREE.MathUtils.lerp(0.08, 2.55, ease);
        const s = THREE.MathUtils.lerp(1.0, 0.94, ease);
        this.exteriorShellGroup.scale.set(s, s, s);
        if (this.shellAnimProgress >= 1) {
          this.exteriorShellGroup.visible = false;
          this.exteriorShellGroup.position.y = 0;
          this.exteriorShellGroup.scale.set(1, 1, 1);
          this.shellAnimState = 'idle';
        }
      } else {
        this.exteriorShellGroup.position.y = THREE.MathUtils.lerp(1.65, 0, ease);
        if (this.shellAnimProgress >= 1) {
          this.exteriorShellGroup.position.y = 0;
          this.shellAnimState = 'idle';
        }
      }
    }

    const t = performance.now() * 0.0025;
    const weatherMode = gameStore.getWeatherVisualMode();
    const isGround = this.activeFloor === 'ground';
    const isIndoorGround = isGround && this.activeZone === 'interior' && this.indoorGroundGroup.visible;
    const powerDays = this.cachedPowerDays;
    const hasPower = powerDays > 0;
    const blackoutSelfPowered = weatherMode === 'blackout' && powerDays >= 4;

    if (this.activeFloor === 'basement' || isIndoorGround) {
      this.updateCutawayWalls(dt);
    }
    this.gearRig.update(dt);

    // 3. DecorationRenderer per-frame animations (strictly skips off-floor & hidden indoor slots!)
    this.decorRenderer.update(dt, this.activeFloor, this.activeZone, weatherMode);

    // 4. Floor-specific & zone-culled ambient animations, Hilltop Electric Perimeter, Yards & 3D Disaster Weather VFX
    if (isGround) {
      const modeChanged = this.weatherCtrl.getMode() !== weatherMode;
      if (modeChanged) {
        this.weatherCtrl.setMode(weatherMode);
        this.lastSyncedWeatherMode = weatherMode;
      }
      if (modeChanged || hasPower !== this.lastHilltopPower) {
        this.lastHilltopPower = hasPower;
        this.hilltopEnv.setWeatherAndPower(weatherMode, hasPower);
        this.exteriorCtrl.setWeatherAndPower(weatherMode, hasPower);
        this.yardsCtrl.setWeatherAndPower(weatherMode, hasPower);
        if (modeChanged) {
          this.yardsCtrl.syncGardenSlots(gameStore.getState().gardenSlots, weatherMode);
        }
        this.applyZoneLighting(t, weatherMode, powerDays);
      }
      this.hilltopEnv.update(dt);
      this.yardsCtrl.update(dt, t);
      if (this.exteriorShellGroup.visible) {
        this.exteriorCtrl.update(dt, t);
      }

      this.syncOrangeCatZone(weatherMode);
      this.updateGuardDog(dt, t, weatherMode);
      this.updateYardElectricDefense(dt, t, weatherMode, hasPower);

      if (this.catOutdoors) {
        this.updateOutdoorOrangeCat(dt, t);
      }

      if (isIndoorGround) {
        // Keep hearth flicker & blackout indoor glow alive (active PointLights <= 6!)
        this.applyZoneLighting(t, weatherMode, powerDays);
        this.groundElevatorPad.position.y = 0.09 + Math.sin(t * 1.6) * 0.014;

        // Orange cat (breathing + cat tree playfulness!) — indoors when not sunbathing outside
        if (!this.catOutdoors) {
          this.updateOrangeCat(dt, t);
        }

        // Rising hotpot & spa bathtub steam puffs — skipped completely when indoorGroundGroup is hidden!
        this.hotpotSteamTimer += dt;
        if (this.hotpotSteamTimer > 0.24) {
          this.hotpotSteamTimer = 0;
          this.spawnSteamPuff(
            this.hotpotAnchorPos.x + (Math.random() - 0.5) * 0.34,
            0.86,
            this.hotpotAnchorPos.z + (Math.random() - 0.5) * 0.34,
            0xfff5dc,
            0.42,
            0.65 + Math.random() * 0.25,
            1.35
          );
        }

        this.bathSteamTimer += dt;
        if (this.bathSteamTimer > 0.34) {
          this.bathSteamTimer = 0;
          this.spawnSteamPuff(
            7.29 + (Math.random() - 0.5) * 0.92,
            0.64,
            3.34 + (Math.random() - 0.5) * 0.44,
            0xeaf9ff,
            0.34,
            0.46 + Math.random() * 0.2,
            1.6
          );
        }

        for (let i = this.steamPuffs.length - 1; i >= 0; i--) {
          const p = this.steamPuffs[i];
          p.life += dt;
          p.mesh.position.y += p.vy * dt;
          p.mesh.scale.setScalar(p.baseRadius * (1 + p.life * 1.05));
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.baseOpacity * (1 - p.life / p.maxLife));
          if (p.life >= p.maxLife) {
            p.mesh.parent?.remove(p.mesh);
            (p.mesh.material as THREE.Material).dispose();
            this.steamPuffs.splice(i, 1);
          }
        }
      }
    } else {
      // Basement B1 only (ground/yard/hilltop/dog/electric defense completely skipped!)
      if (this.vaultLight) {
        const b1FireplaceLit = this.decorRenderer.hasLitFireplaceOnFloor('basement');
        this.vaultLight.intensity = b1FireplaceLit ? 2.65 + Math.sin(t * 11.2) * 0.1 : 2.4;
      }
      for (let i = 0; i < this.b1UtilityLights.length; i++) {
        this.b1UtilityLights[i].intensity = blackoutSelfPowered ? 1.3 + Math.sin(t * 3.8) * 0.12 : 1.0;
      }
      this.basementElevatorPad.position.y = 0.09 + Math.sin(t * 1.6) * 0.014;

      // Animate B1 Mountain Spring Live-Water Sight-Glass glow, Brass Pressure Gauge & Flush Handwheel
      if (this.b1SightGlassMat && this.b1SpringSluiceOpen) {
        const baseGlow = this.b1SpringMaintained ? 0.66 : 0.44;
        this.b1SightGlassMat.emissiveIntensity = baseGlow + Math.sin(t * 3.6) * 0.08;
      }
      if (this.b1GaugeNeedle) {
        const targetZ = -this.b1GaugeTargetAngle + (this.b1SpringSluiceOpen ? Math.sin(t * 4.2) * 0.04 : 0);
        this.b1GaugeNeedle.rotation.z = THREE.MathUtils.lerp(this.b1GaugeNeedle.rotation.z, targetZ, Math.min(1, dt * 6));
      }
      if (this.b1FlushWheel) {
        if (this.b1FlushAnimTimer > 0) {
          this.b1FlushAnimTimer = Math.max(0, this.b1FlushAnimTimer - dt);
          this.b1FlushWheel.rotation.z -= dt * 7.5;
        } else if (this.b1SpringSluiceOpen) {
          this.b1FlushWheel.rotation.z -= dt * 0.25;
        }
      }
    }
    this.weatherCtrl.update(dt, isGround);

    // 5. Parabolic 3D flying stocking items (same-floor containers + cross-floor elevator shaft!)
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      if (!f.started) {
        f.started = true;
        f.mesh.visible = true;
        sfx.playPop(f.popIndex);
      }
      f.elapsed += dt;
      const u = Math.min(1, f.elapsed / f.duration);
      this.tmpVec.lerpVectors(f.start, f.end, u);
      this.tmpVec.y += Math.sin(u * Math.PI) * f.arcHeight;
      f.mesh.position.copy(this.tmpVec);
      f.mesh.rotation.y += dt * 9;
      f.mesh.scale.setScalar(0.76 * (1 - u * 0.26));

      if (u >= 1) {
        f.hostGroup.remove(f.mesh);
        disposeObject3D(f.mesh);
        if (f.crossFloor) {
          if (isIndoorGround || !isGround) {
            this.elevatorBounce = 1.0;
          }
        } else {
          const c3d = this.containers3D.get(f.targetContainerId);
          if (c3d && c3d.floor === this.activeFloor && (c3d.floor === 'basement' || isIndoorGround)) {
            c3d.bouncePhase = 1.0;
          }
        }
        this.flyingItems.splice(i, 1);
      }
    }

    // Active-zone container & room station bounce animations (strictly skipped when hidden or idle!)
    if (isIndoorGround || !isGround) {
      for (const c3d of this.containers3D.values()) {
        if (c3d.floor !== this.activeFloor || c3d.bouncePhase <= 0) continue;
        c3d.bouncePhase = Math.max(0, c3d.bouncePhase - dt * 4.5);
        if (c3d.bouncePhase === 0) {
          c3d.group.scale.set(1, 1, 1);
        } else {
          const s = 1 + Math.sin(c3d.bouncePhase * Math.PI) * 0.11;
          c3d.group.scale.set(s, 1 / Math.sqrt(s), s);
        }
      }

      if (isIndoorGround) {
        if (this.hotpotBounce > 0) {
          this.hotpotBounce = Math.max(0, this.hotpotBounce - dt * 3.8);
          if (this.hotpotBounce === 0) {
            this.hotpotGroup.scale.set(1, 1, 1);
          } else {
            const s = 1 + Math.sin(this.hotpotBounce * Math.PI) * 0.08;
            this.hotpotGroup.scale.set(s, 1 / Math.sqrt(s), s);
          }
        }
        if (this.greenhouseBounce > 0) {
          this.greenhouseBounce = Math.max(0, this.greenhouseBounce - dt * 4.2);
          const s = this.greenhouseBounce === 0 ? 1 : 1 + Math.sin(this.greenhouseBounce * Math.PI) * 0.06;
          for (const r of this.greenhouseRacks) {
            r.scale.set(0.86 * s, 0.96 / Math.sqrt(s), 0.92 * s);
          }
        }
        if (this.workshopBounce > 0) {
          this.workshopBounce = Math.max(0, this.workshopBounce - dt * 4.2);
          if (this.workshopBounce === 0) {
            this.workshopGroup.scale.set(1, 1, 1);
          } else {
            const s = 1 + Math.sin(this.workshopBounce * Math.PI) * 0.06;
            this.workshopGroup.scale.set(s, 1 / Math.sqrt(s), s);
          }
        }
        if (this.spaBounce > 0) {
          this.spaBounce = Math.max(0, this.spaBounce - dt * 4.0);
          if (this.spaBounce === 0) {
            this.spaGroup.scale.set(1, 1, 1);
          } else {
            const s = 1 + Math.sin(this.spaBounce * Math.PI) * 0.05;
            this.spaGroup.scale.set(s, 1 / Math.sqrt(s), s);
          }
        }
      }

      if (this.elevatorBounce > 0) {
        this.elevatorBounce = Math.max(0, this.elevatorBounce - dt * 4.0);
        const activeElev = isGround ? this.groundElevatorGroup : this.basementElevatorGroup;
        if (this.elevatorBounce === 0) {
          activeElev.scale.set(1, 1, 1);
        } else {
          const s = 1 + Math.sin(this.elevatorBounce * Math.PI) * 0.06;
          activeElev.scale.set(s, 1 / Math.sqrt(s), s);
        }
      }
    }

    // 6. Contextual proximity prompt (deduplicated to avoid 60fps DOM writes) + E / R actions
    const nearest = this.findNearestAction();
    if (nearest.hint !== this.lastContextHint) {
      this.lastContextHint = nearest.hint;
      gameEvents.emit('context-hint', nearest.hint);
    }

    if (input.stockAllPressed) {
      this.performOneClickStockAll();
    }
    if (input.repairDoorPressed && this.activeFloor === 'ground' && this.playerGroup.position.y < 1.15) {
      if (this.playerGroup.position.distanceTo(this.doorAnchorPos) < 2.25) {
        this.triggerRepairDoor();
      }
    }
    if (input.interactPressed) {
      nearest.action?.();
    }
  }

  private findNearestAction(): { hint: string; action?: () => void } {
    const p = this.playerGroup.position;
    const state = gameStore.getState();

    // Outdoor Yard Mode proximity prompts ONLY
    if (this.activeFloor === 'ground' && this.activeZone === 'yard') {
      if (this.decorRenderer.isDecorMode()) {
        return {
          hint: '🛋️ 庭院装扮模式中：点击前院/后院发光点位圆环即可摆放秋千、茶座与石灯笼 · 按 [B] 或 [Esc] 退出装扮',
        };
      }

      // 0. Active Pond Fishing Priority (bite reel-in or waiting state!)
      if (this.fishingPhase === 'bite') {
        return {
          hint: '🎣 咬钩啦！立即按 [E] 或点击池塘 / 底部收杆按钮提竿！',
          action: () => this.handlePondFishingAction(),
        };
      }
      if (this.fishingPhase === 'waiting') {
        return {
          hint: '🎣 浮漂已入水，静候水面金色咬钩水花亮起再按 [E] 收杆（WASD 移动可随时收竿）',
          action: () => this.handlePondFishingAction(),
        };
      }

      // 1. West Fortified Mountain Gate (-18.0, 2.9) -> Travel down to Commercial District
      if (Math.hypot(p.x - this.hilltopGateAnchorPos.x, p.z - this.hilltopGateAnchorPos.z) < 2.25) {
        return {
          hint:
            state.phase === 'apocalypse'
              ? '[E / 点击山顶铁门] 沿盘山道下山进镇零元购（超市 / 24H药房 / 五金建材）'
              : '[E / 点击山顶铁门] 沿盘山道下山进镇逛店扫货（超市 / 24H药房 / 五金建材）',
          action: () => {
            sfx.playOpenFridge();
            gameEvents.emit('travel-scene', 'DistrictScene');
          },
        };
      }

      // 2. Armored Front Door outside (-10.0, 2.9) -> Enter 1F Airlock
      if (Math.hypot(p.x - this.doorAnchorPos.x, p.z - this.doorAnchorPos.z) < 2.15) {
        const canRepair = state.doorIntegrity < 100 && gameStore.getTotalItemCount('armor_plate') > 0;
        const repairSuffix = canRepair
          ? ' · [F] 用钢板加固装甲门'
          : state.doorIntegrity < 100
            ? `（耐久 ${state.doorIntegrity}% · 五金店可搜加固钢板）`
            : '';
        return {
          hint: '[E / 点击装甲门] 推开三级防盗装甲门进入 1F+2F 安全屋室内' + repairSuffix,
          action: () => this.setZone('interior', 'front'),
        };
      }

      // 3. Back Garden Glass Sliding Door outside (10.0, 0.55) -> Enter 1F Spa/East Hall
      if (Math.hypot(p.x - this.backDoorAnchorPos.x, p.z - this.backDoorAnchorPos.z) < 2.15) {
        return {
          hint: '[E / 点击玻璃后门] 拉开后院玻璃移门进入 1F 安全屋室内',
          action: () => this.setZone('interior', 'back'),
        };
      }

      // 4. Guard Dog 「阿柴」
      const dogPos = this.dogGroup.position;
      if (Math.hypot(p.x - dogPos.x, p.z - dogPos.z) < 1.65) {
        const springSt = gameStore.getSpringWaterStatus();
        const canFeedFreshFish = springSt.pondFishStock > 0 && !springSt.dogFishDigDoneToday;
        const dogHint = !state.dogPettedToday
          ? `[E / 点击${GUARD_DOG_INFO.name}] 揉揉毛茸茸的守护柴犬（幸福度 +4%！）`
          : canFeedFreshFish
            ? `[E / 点击${GUARD_DOG_INFO.name}] 喂${GUARD_DOG_INFO.name}一条后院山泉鲜鱼（触发寻宝刨土 +10%心情！）`
            : !state.dogFedToday
              ? `[E / 点击${GUARD_DOG_INFO.name}] 给${GUARD_DOG_INFO.name}喂食加餐（今夜护门减伤 50% + 额外零花钱！）`
              : `[E / 点击${GUARD_DOG_INFO.name}] 夸夸精神抖擞守护山顶庄园的${GUARD_DOG_INFO.name}！`;
        return {
          hint: dogHint,
          action: () => this.interactWithGuardDog(),
        };
      }

      // 5. Outdoor Sunbathing Orange Cat (dry/sunny weather in Front Yard!)
      if (this.catOutdoors) {
        const catPos = this.catGroup.position;
        if (Math.hypot(p.x - catPos.x, p.z - catPos.z) < 1.55) {
          return {
            hint: '[E / 点击小橘猫] 撸一撸在前院暖阳垫上晒太阳的小橘猫（呼噜噜提升幸福度！）',
            action: () => this.triggerPetCat(),
          };
        }
      }

      // 6. Nearest Individual Front Yard Raised Farm Bed (plot_0..plot_5) vs NW Cableway Unload Platform & West Watchtower
      const distCableway = Math.hypot(p.x - this.cablewayLandingAnchorPos.x, p.z - this.cablewayLandingAnchorPos.z);
      const distWatchtower = Math.hypot(p.x - this.watchtowerAnchorPos.x, p.z - this.watchtowerAnchorPos.z);

      let closestPlotDef = null as (typeof FARM_PLOT_DEFS)[number] | null;
      let closestPlotDist = 1.48;
      for (const def of FARM_PLOT_DEFS) {
        const d = Math.hypot(p.x - def.worldX, p.z - def.worldZ);
        if (d < closestPlotDist) {
          closestPlotDist = d;
          closestPlotDef = def;
        }
      }

      // 6A. Front Yard Supply Cableway Unload Platform (-16.9, -5.1, interact radius <= 2.4m)
      if (distCableway <= 2.4 && (!closestPlotDef || distCableway <= closestPlotDist)) {
        const cwSt = gameStore.getCablewayStatus();
        return {
          hint:
            cwSt.boxesCount > 0
              ? `[E / 点击索道卸货台] 拆箱收货（待领 ${cwSt.boxesCount} 箱 · ${cwSt.totalItems} 件物资自动归仓！）`
              : `[E / 点击索道卸货台] 索道卸货台（在山下检查站旁装货直运山顶 · 上限 ${cwSt.maxBoxes} 箱）`,
          action: () => this.interactWithCablewayLanding(),
        };
      }

      // 6B. West Guard Watchtower (-18.75, -2.2, interact radius <= 2.8m from inside front yard NW path)
      if (distWatchtower <= 2.8) {
        return {
          hint: state.watchtowerClueScannedToday
            ? '[E / 点击哨塔] 今日已完成山谷侦察，明日可再次通过岗哨望远镜扫描山下秘宝！'
            : '[E / 点击哨塔] 登上西侧岗哨塔望远镜侦察山谷，锁定 1 处山下商业街秘宝线索！',
          action: () => this.interactWithWatchtower(),
        };
      }

      if (closestPlotDef) {
        const plot = state.farmPlots.find((fp) => fp.id === closestPlotDef!.id);
        const crop = plot?.cropId ? FARM_CROP_MAP[plot.cropId] : undefined;
        let plotHint = `[E / 点击${closestPlotDef.label}] 打开前院菜地选种播种（脆生菜 / 红草莓 / 金旱稻 / 红辣椒！）`;
        if (plot && crop) {
          if (plot.stage >= 3) {
            plotHint = `[E / 点击${closestPlotDef.label}] 一键采摘成熟【${crop.icon} ${crop.name}】（直存安全屋库房！）`;
          } else if (!plot.wateredToday) {
            plotHint = `[E / 点击${closestPlotDef.label}] 给【${crop.icon} ${crop.name}】浇山泉水（次日茁壮成长！）`;
          } else {
            plotHint = `[E / 点击${closestPlotDef.label}] 【${crop.icon} ${crop.name}】今日已浇水，打开菜地与保温棚管理面板`;
          }
        }
        const targetPlotId = closestPlotDef.id;
        return {
          hint: plotHint,
          action: () => this.interactWithFarmPlot(targetPlotId),
        };
      }

      // 7. Rainwater Barrel & Garden Tool Rack (or general Farm Meadow edge)
      if (
        Math.hypot(p.x - -10.88, p.z - -3.4) < 1.85 ||
        (p.x >= -17.1 && p.x <= -10.6 && p.z >= -5.25 && p.z <= -0.35)
      ) {
        return {
          hint: '[E / 点击工具架] 打开前院菜地与保温棚管理面板（一键浇水 / 一键采摘 / 开关防雨棚）',
          action: () => {
            sfx.playOpenFridge();
            gameEvents.emit('open-farm-modal', undefined);
          },
        };
      }

      // 8A. Back Yard North Wall Mountain Spring Sluice Wheel & 3-Step Weir (15.72, -5.45)
      if (Math.hypot(p.x - 15.65, p.z - -5.35) < 2.45) {
        const springSt = gameStore.getSpringWaterStatus();
        const sluiceHint = !springSt.sluiceOpen
          ? '[E / 点击山泉闸轮] 重新开启北崖山泉活水闸门（恢复池塘活水、前院晨露与 B1 净水！）'
          : !springSt.maintainedToday
            ? '[E / 点击山泉闸轮] 清理石堰青苔并疏通活水（+4%心情 · 净水升级至 +3.5天 · 前院6块晨露自灌！）'
            : '[E / 点击山泉闸轮] 北崖山泉石堰正满压活水运行中（+3.5天净水 · 垂钓提速！）';
        return {
          hint: sluiceHint,
          action: () => this.interactWithSpringSluice(),
        };
      }

      // 8B. Back Yard Pond Waterfall Drift Treasure Node (when active!)
      const springStPond = gameStore.getSpringWaterStatus();
      if (
        springStPond.driftKind !== null &&
        !springStPond.driftClaimedToday &&
        Math.hypot(p.x - 15.15, p.z - -1.65) < 3.15
      ) {
        return {
          hint: '[E / 点击瀑布漂流物] 打捞随山泉漂来的漂流瓶/补给箱（稀有物资 + 现金 + 山下秘宝线索！）',
          action: () => this.interactWithPondDrift(),
        };
      }

      // 8C. Back Yard Mountain Spring Pond & Timber Fishing Deck (x ∈ [11.2, 13.6], z ∈ [-3.2, -0.8])
      if (p.x >= 11.2 && p.x <= 13.6 && p.z >= -3.2 && p.z <= -0.8) {
        const pondRem = Math.max(0, POND_DAILY_LIMIT - state.pondFishesCaughtToday);
        return {
          hint:
            pondRem > 0
              ? `[E / 点击山泉池塘] 在原木栈桥抛竿垂钓（今日剩余 ${pondRem}/${POND_DAILY_LIMIT} 次 · 鲜鱼 / 祥瑞锦鲤 / 漂流补给瓶！）`
              : `[E / 点击山泉池塘] 今日已钓满 ${POND_DAILY_LIMIT} 次，可在池畔欣赏锦鲤游弋（明日刷新！）`,
          action: () => this.handlePondFishingAction(),
        };
      }

      // 9. Nearest Individual Back Yard Bonsai / Flower Garden Slot (garden_0..garden_5)
      let closestGardenDef = null as (typeof GARDEN_SLOT_DEFS)[number] | null;
      let closestGardenDist = 1.55;
      for (const def of GARDEN_SLOT_DEFS) {
        const d = Math.hypot(p.x - def.worldX, p.z - def.worldZ);
        if (d < closestGardenDist) {
          closestGardenDist = d;
          closestGardenDef = def;
        }
      }
      if (closestGardenDef) {
        const slot = state.gardenSlots.find((gs) => gs.id === closestGardenDef!.id);
        const sp = slot?.speciesId ? GARDEN_SPECIES_MAP[slot.speciesId] : undefined;
        let gardenHint = `[E / 点击${closestGardenDef.label}] 打开后院园林面板移栽晚樱 / 向日葵 / 红枫 / 多肉 / 荧光夜兰！`;
        if (slot && sp) {
          if (slot.stage >= 3) {
            gardenHint = `[E / 点击${closestGardenDef.label}] 【${sp.icon} ${sp.name}】盛放中（+${sp.cozyBonus}温馨）· 打开园林面板剪枝花束易物！`;
          } else if (!slot.wateredToday && !sp.droughtResilient) {
            gardenHint = `[E / 点击${closestGardenDef.label}] 给【${sp.icon} ${sp.name}】浇水修叶（次日绚丽绽放！）`;
          } else {
            gardenHint = `[E / 点击${closestGardenDef.label}] 【${sp.icon} ${sp.name}】水润培育中，打开后院园林盆栽管理面板`;
          }
        }
        const targetSlotId = closestGardenDef.id;
        return {
          hint: gardenHint,
          action: () => this.interactWithGardenSlot(targetSlotId),
        };
      }

      // 10. General Back Yard Bonsai & Flower Terrace fallback
      if (Math.hypot(p.x - 14.4, p.z - 3.35) < 2.65) {
        const gSum = gameStore.getGardenSummary();
        return {
          hint: `[E / 点击园林盆栽] 打开后院园林盆栽与山泉垂钓管理面板（当前常驻 +${gSum.cozyBonus} 温馨度）`,
          action: () => this.openGardenModal(),
        };
      }

      // 11. Nearest interactive outdoor placed decoration (swing, tea pavilion)
      let nearestYardDecorSlotId: string | null = null;
      let nearestYardDecorName = '';
      let bestYardDecorD = 1.95;
      for (const [slotId, decorId] of Object.entries(state.placedDecorations)) {
        if (!decorId) continue;
        const slot = DECOR_SLOT_MAP[slotId];
        const def = DECORATION_MAP[decorId];
        if (!slot || !slot.outdoor || !def?.interactive || slot.floor !== 'ground') continue;
        const d = Math.hypot(p.x - slot.x, p.z - slot.z);
        if (d < bestYardDecorD) {
          bestYardDecorD = d;
          nearestYardDecorSlotId = slotId;
          nearestYardDecorName = def.name;
        }
      }
      if (nearestYardDecorSlotId) {
        const slotId = nearestYardDecorSlotId;
        return {
          hint: `[E / 点击] 与庭院【${nearestYardDecorName}】互动（吹着山风提升幸福度！）`,
          action: () =>
            this.handleDecorClick({
              kind: 'decor',
              slotId,
              decorId: state.placedDecorations[slotId],
            }),
        };
      }

      if (
        gameStore.getCartCount() > 0 ||
        gameStore.getCablewayStatus().boxesCount > 0 ||
        state.porchBoxes.length > 0
      ) {
        return {
          hint: '推车/索道/玄关有待收物资！按 [R] 一键联动抛物线归仓，或推开装甲正门进屋整理 · 沿南侧园路直通后院',
        };
      }
      return {
        hint: 'WASD 漫步山顶庄园（前院种菜 & 撸阿柴 / 后院山泉垂钓 & 园林盆栽 / 装甲正门或玻璃后门进屋） · [1] 进屋 · [2] 下 B1 · [V] 全景',
      };
    }

    if (this.decorRenderer.isDecorMode()) {
      return {
        hint: '🛋️ 装扮模式中：点击房间内的发光点位圆环即可摆放/旋转家具与灯牌 · 按 [B] 或 [Esc] 退出装扮',
      };
    }

    if (this.activeFloor === 'ground') {
      const isOn2F = p.y >= 1.15;

      if (!isOn2F) {
        // B1 Cargo Elevator on 1F
        if (p.distanceTo(this.groundElevatorPos) < 1.95) {
          return {
            hint: '[E / 点击货梯] 搭乘重型液压货梯前往 B1 地下战备库（干货仓 / 大冷库 / 水电机房 / 地下藏室）',
            action: () => this.triggerElevator(),
          };
        }

        // 1F Airlock: Armored Vault Door -> Step out to Front Yard
        if (Math.hypot(p.x + 9.1, p.y, p.z - 2.9) < 1.65) {
          const canRepair = state.doorIntegrity < 100 && gameStore.getTotalItemCount('armor_plate') > 0;
          const repairSuffix = canRepair
            ? ' · [F] 用钢板加固装甲门'
            : state.doorIntegrity < 100
              ? `（耐久 ${state.doorIntegrity}% · 五金店可搜加固钢板）`
              : '';
          return {
            hint: '[E / 点击装甲门] 走出前院（查看堡垒外景与菜地，经西侧山顶铁门下山进镇）' + repairSuffix,
            action: () => this.setZone('yard', 'front'),
          };
        }

        // 1F Spa / East Hall: Back Garden Glass Sliding Door -> Step out to Back Yard
        if (Math.hypot(p.x - 9.1, p.y, p.z - 0.55) < 1.65) {
          return {
            hint: '[E / 点击玻璃后门] 推开玻璃移门步入东侧后院园林（山泉池塘与盆栽露台）',
            action: () => this.setZone('yard', 'back'),
          };
        }

        // 1F Airlock: Security Monitor (Peephole)
        if (p.distanceTo(this.securityAnchorPos) < 1.55) {
          return {
            hint: '[E / 点击猫眼终端] 透过防盗猫眼查看门外动静（拒绝白嫖或靠谱邻居易物）',
            action: () => {
              sfx.playOpenFridge();
              gameEvents.emit('open-room-event', { source: 'peephole' });
            },
          };
        }

        // 1F Airlock: Porch Express Unloading Bay
        if (state.porchBoxes.length > 0 && p.distanceTo(this.porchBayPos) < 1.85) {
          return {
            hint: `[E / R / 点击快递箱] 拆开气闸区快递（剩余 ${state.porchBoxes.length} 箱），自动飞入本层货架或货梯直运 B1！`,
            action: () => this.unboxPorchCrate(),
          };
        }

        // 1F Living Lounge: Hotpot Table
        if (p.distanceTo(this.hotpotGroup.position) < 1.65) {
          const pantrySt = gameStore.getEstatePantryStatus();
          const hotpotHint =
            pantrySt.uniqueTypes >= 3 && !state.hotpotToday
              ? '[E / 点击火锅] 🌟 开煮【庄园山珍全席盛宴】（菜地+温室+山泉鱼齐聚 · 幸福度 +35% + 次日远征大增益！）'
              : pantrySt.uniqueTypes >= 2 && !state.hotpotToday
                ? '[E / 点击火锅] 🍲 开煮【丰盛农家火锅】（2种庄园自产鲜材 · 幸福度 +22% + 次日远征增益！）'
                : '[E / 点击火锅] 开吃热气腾腾的末日牛油火锅配冰可乐（大幅提升幸福度！）';
          return {
            hint: hotpotHint,
            action: () => this.triggerHotpot(),
          };
        }

        // 1F Living Lounge: Orange Cat
        if (p.distanceTo(this.catGroup.position) < 1.35) {
          return {
            hint: '[E / 点击橘猫] 撸一撸暖灯下的胖橘猫（呼噜噜提升幸福度）',
            action: () => this.triggerPetCat(),
          };
        }

        // 1F Medbay & Workshop: Shortwave Radio vs Workbench
        const distRadio = p.distanceTo(this.radioAnchorPos);
        const distBench = p.distanceTo(this.workbenchAnchorPos);
        if (Math.min(distRadio, distBench) < 1.75) {
          if (distRadio < distBench) {
            return {
              hint: '[E / 点击末日电台] 调频收听短波暖心老歌或与商队以物易物！',
              action: () => {
                sfx.playOpenFridge();
                gameEvents.emit('open-room-event', { source: 'radio' });
              },
            };
          }
          return {
            hint:
              state.cartUpgradeLevel < 2
                ? '[E / 点击工作台] 焊接扩容 3D 购物车（提升单趟扫货容量！）'
                : '[E / 点击工作台] 购物车已满级，改装制作 +2 个【引怪发条闹钟】！',
            action: () => this.triggerWorkbenchUpgrade(),
          };
        }

        // 1F Spa Bathroom: Luxury Soaking Bathtub
        if (p.distanceTo(this.spaAnchorPos) < 1.95) {
          return {
            hint: state.bathedToday
              ? '🛁 今天刚泡完恒温泡泡浴，浑身暖烘烘的！'
              : '[E / 点击泡泡浴缸] 泡个暖光恒温泡泡浴，把末日焦虑全冲走（幸福度飙升！）',
            action: () => this.triggerHotBath(),
          };
        }
      } else {
        // 2F Greenhouse Loft: Hydroponic Racks
        if (p.distanceTo(this.greenhouseAnchorPos) < 2.5) {
          return {
            hint: state.harvestedToday
              ? '🌱 今日水培脆生菜与红颜草莓已采摘，明天再来现摘吧！'
              : '[E / 点击水培架] 现摘水培脆生菜 ×2 + 温室红颜草莓 ×2，经货梯直运 B1 大冷库！',
            action: () => this.triggerHarvestGreenhouse(),
          };
        }
      }
    } else {
      // Basement B1 Upward Cargo Elevator
      if (p.distanceTo(this.basementElevatorPos) < 2.0) {
        return {
          hint: '[E / 点击货梯] 搭乘重型液压货梯返回 1F 生活层与 2F 阳光温室',
          action: () => this.triggerElevator(),
        };
      }

      // Basement B1 Utility Room: Mountain Spring Live-Water Intake Pipe & Filter Flush
      if (p.x >= 5.1 && p.x <= 8.1 && p.z <= -2.05 && Math.hypot(p.x - 6.6, p.z - -3.85) < 2.65) {
        const springSt = gameStore.getSpringWaterStatus();
        const pipeHint = !springSt.sluiceOpen
          ? '[E / 点击山泉进水管] 山泉总闸目前关闭，请先去后院开启北崖山泉闸轮！'
          : !springSt.b1FilterFlushedToday
            ? '[E / 点击山泉进水管] 冲洗 B1 山泉净水滤芯（+1 桶净水入库 + 3% 心情！）'
            : `[E / 点击山泉进水管] 山泉活水正稳定供水（+${springSt.bonusWaterDays.toFixed(1)} 天净水冗余 · 滤芯今日已冲洗）`;
        return {
          hint: pipeHint,
          action: () => this.interactWithB1SpringIntake(),
        };
      }
    }

    // Nearest storage container on active floor
    let closest: Container3D | null = null;
    let bestD = 2.1;
    for (const c3d of this.containers3D.values()) {
      if (c3d.floor !== this.activeFloor) continue;
      if (this.activeFloor === 'ground' && p.y >= 1.15) continue;
      const d = p.distanceTo(c3d.basePos);
      if (d < bestD) {
        bestD = d;
        closest = c3d;
      }
    }

    if (closest) {
      if (closest.def.id === 'med_1' && state.scraped) {
        return {
          hint: `[E / 点击] 打开【${closest.def.name}】一键处理 🩹 轻度擦伤（消耗 1 份医用物资并+心情！）`,
          action: () => {
            sfx.playOpenFridge();
            gameEvents.emit('open-inspector', closest!.def.id);
          },
        };
      }
      const hasMatch = Object.keys(state.cart).some(
        (id) => ITEM_MAP[id as keyof typeof ITEM_MAP]?.category === closest!.def.kind
      );
      if (hasMatch) {
        return {
          hint: `[E] 3D 抛物线一键飞入【${closest.def.name}】 · [点击家具] 查看裸眼 3D 发光层板橱窗`,
          action: () => this.performOneClickStockAll(closest!.def.id),
        };
      }
      return {
        hint: `[E / 点击] 打开【${closest.def.name}】裸眼 3D 玻璃发光陈列橱窗`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('open-inspector', closest!.def.id);
        },
      };
    }

    // Nearest interactive placed decoration on active floor (fireplace, vinyl, arcade, cat tree, telescope)
    let nearestDecorSlotId: string | null = null;
    let nearestDecorName = '';
    let bestDecorD = 1.85;
    for (const [slotId, decorId] of Object.entries(state.placedDecorations)) {
      if (!decorId) continue;
      const slot = DECOR_SLOT_MAP[slotId];
      const def = DECORATION_MAP[decorId];
      if (!slot || slot.outdoor || !def?.interactive || slot.floor !== this.activeFloor) continue;
      if (Math.abs(p.y - slot.y) > 0.95) continue;
      const d = Math.hypot(p.x - slot.x, p.z - slot.z);
      if (d < bestDecorD) {
        bestDecorD = d;
        nearestDecorSlotId = slotId;
        nearestDecorName = def.name;
      }
    }
    if (nearestDecorSlotId) {
      const slotId = nearestDecorSlotId;
      const decorId = state.placedDecorations[slotId];
      const isTelescopeReady = decorId === 'furn_telescope' && !state.watchtowerClueScannedToday;
      return {
        hint: isTelescopeReady
          ? `[E / 点击] 透过【${nearestDecorName}】俯瞰山谷侦察山下秘宝线索！`
          : `[E / 点击] 与【${nearestDecorName}】互动（提升安全屋治愈氛围！）`,
        action: () =>
          this.handleDecorClick({
            kind: 'decor',
            slotId,
            decorId,
          }),
      };
    }

    if (
      gameStore.getCartCount() > 0 ||
      gameStore.getCablewayStatus().boxesCount > 0 ||
      state.porchBoxes.length > 0
    ) {
      return {
        hint: '有待入库物资（推车/索道/快递）！按 [R] 全屋一键联动抛物线归仓（跨层货梯直运） · [1/2] 切楼层 · [V] 跟随/全景',
      };
    }
    return {
      hint: 'WASD 探索多层安全屋（走楼梯直上 2F 温室 / 搭货梯下 B1 战备库） · [1/2] 切楼层 · [V] 跟随/全景 · [B] 装扮房间',
    };
  }

  public dispose(): void {
    for (const timerId of this.pendingTimers) {
      window.clearTimeout(timerId);
    }
    this.pendingTimers.clear();
    for (const unsub of this.eventUnsubscribers) {
      unsub();
    }
    this.eventUnsubscribers.length = 0;

    this.decorRenderer.dispose();
    this.clearSteamPuffs();
    this.catJoyTimer = 0;
    if (this.hotpotBounce > 0) {
      this.hotpotBounce = 0;
      this.hotpotGroup?.scale.set(1, 1, 1);
    }
    this.steamPuffGeo.dispose();

    for (const f of this.flyingItems) {
      f.hostGroup.remove(f.mesh);
      disposeObject3D(f.mesh);
    }
    this.flyingItems.length = 0;

    this.weatherCtrl?.dispose();
    this.hilltopEnv?.dispose();
    this.exteriorCtrl?.dispose();
    this.yardsCtrl?.dispose();

    if (this.sunDir?.shadow.map) {
      this.sunDir.shadow.map.dispose();
      this.sunDir.shadow.map = null;
    }

    disposeSceneChildren(this.scene);

    this.targetMap.clear();
    this.yardInteractiveMeshes.length = 0;
    this.groundInteractiveMeshes.length = 0;
    this.basementInteractiveMeshes.length = 0;
    this.interactiveMeshesCache.length = 0;
    this.interactiveMeshesDirty = true;
    this.containers3D.clear();
    this.cutawayWalls.length = 0;
    this.streetZombies.length = 0;
    this.streetPuddles.length = 0;
    this.catMeshes.length = 0;
    this.dogPaws.length = 0;
    this.greenhouseRacks.length = 0;
    this.b1SightGlassMat?.dispose();
    this.b1SightGlassMat = null;
    this.b1GaugeNeedle = null;
    this.b1FlushWheel = null;
    this.b1UtilityLights.length = 0;
    this.lastContainerSignatures.clear();
  }
}
