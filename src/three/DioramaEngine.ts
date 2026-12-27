import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { sfx } from '../audio/sfx';
import { DECOR_SLOTS, DECOR_SLOT_MAP } from '../data/decorations';
import { HOME_GATE_POS, SHOP_MAP, type DistrictLocationId, type ShopId } from '../data/locations';
import { isOutdoorRoom, isRooftopRoom, ROOM_MAP, type RoomId, type SafeHouseFloor, type SafeHouseZone } from '../data/rooms';
import { ROOFTOP_BOUNDS, SNIPER_RIFLE_MAP, SNIPER_RIFLE_TIER, type SniperRifleDef } from '../data/rooftop';
import { gameEvents, type GraphicsQuality } from '../events/gameEvents';
import { gameStore, type CameraMode, type SceneKey } from '../state/gameStore';
import { renderAllItemThumbnails } from './itemThumbnails';
import { NeighborhoodDiorama } from './NeighborhoodDiorama';
import { SafeHouseDiorama, type WorldLabelDef } from './SafeHouseDiorama';

type ActiveScene = 'SafeHouseScene' | 'DistrictScene';

export interface PerfSnapshot {
  readonly fps: number;
  readonly frameMs: number;
  readonly calls: number;
  readonly triangles: number;
  readonly activeLights: number;
  readonly geometries: number;
  readonly textures: number;
  readonly quality: GraphicsQuality;
  readonly scene: ActiveScene;
  readonly floor: SafeHouseFloor;
  readonly zone: SafeHouseZone;
}

type PerfSnapshotWindow = Window & { __PERF_SNAPSHOT__?: PerfSnapshot };

interface QualityPreset {
  maxDpr: number;
  useBloom: boolean;
  msaaSamples: number;
  shadowType: THREE.ShadowMapType;
  shadowInterval: number;
}

const QUALITY_STORAGE_KEY = 'safe-and-stocked-quality-v1';

const QUALITY_PRESETS: Record<GraphicsQuality, QualityPreset> = {
  low: {
    maxDpr: 1.0,
    useBloom: false,
    msaaSamples: 0,
    shadowType: THREE.PCFShadowMap,
    shadowInterval: 3,
  },
  balanced: {
    maxDpr: 1.25,
    useBloom: false,
    msaaSamples: 0,
    shadowType: THREE.PCFShadowMap,
    shadowInterval: 2,
  },
  ultra: {
    maxDpr: 1.5,
    useBloom: false,
    msaaSamples: 2,
    shadowType: THREE.PCFSoftShadowMap,
    shadowInterval: 1,
  },
};

function loadInitialQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'low' || raw === 'balanced' || raw === 'ultra') {
      return raw;
    }
  } catch {
    // ignore storage access errors
  }
  return 'balanced';
}

interface CachedWorldLabel {
  el: HTMLElement;
  className: string;
  text: string;
  visible: boolean;
  x: number;
  y: number;
}

interface ProjectedLabelCandidate {
  def: WorldLabelDef;
  rec: CachedWorldLabel;
  priority: number;
  displayText: string;
  estW: number;
  estH: number;
  baseX: number;
  baseY: number;
  distCenter: number;
  order: number;
}

interface PlacedLabelRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function estimateChipWidth(text: string): number {
  let cjkCount = 0;
  let asciiCount = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (emoji / supplementary ideograph)
      cjkCount += 1.25;
      if (i + 1 < text.length) {
        const next = text.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) i++;
      }
    } else if (code === 0xfe0f || code === 0x200d) {
      continue;
    } else if (code >= 0x2600) {
      cjkCount += 1;
    } else {
      asciiCount += 1;
    }
  }
  return Math.min(230, Math.max(58, cjkCount * 11.5 + asciiCount * 6.5 + 22));
}

interface TransitionFlightState {
  target: ActiveScene;
  direction: 'downhill' | 'uphill';
  startedAt: number;
  elapsed: number;
  phase1Dur: number;
  phase2Dur: number;
  committed: boolean;
  startPos: THREE.Vector3;
  startLook: THREE.Vector3;
  outPos: THREE.Vector3;
  outLook: THREE.Vector3;
  inStartPos: THREE.Vector3;
  inStartLook: THREE.Vector3;
  endPos: THREE.Vector3;
  endLook: THREE.Vector3;
}

const BASE_CAMERA_FOV = 28;
const FLIGHT_PEAK_FOV = 34;
const HOME_OVERVIEW_LOOK = new THREE.Vector3(-15.5, -4.8, -4.2);
const BASEMENT_OVERVIEW_LOOK = new THREE.Vector3(0.0, 0.7, 0.1);
const DISTRICT_OVERVIEW_LOOK = new THREE.Vector3(-2.2, 5.6, 0.4);
const ZERO_VEC = new THREE.Vector3(0, 0, 0);
const UP_VEC = new THREE.Vector3(0, 1, 0);

function normalizeSceneKey(target: SceneKey): ActiveScene {
  return target === 'SupermarketScene' ? 'DistrictScene' : target;
}

function isTextInputElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export class DioramaEngine {
  private container: HTMLElement;
  private labelsLayer: HTMLElement;

  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private composerWidth = 0;
  private composerHeight = 0;
  private composerDpr = 0;

  // 3-tier graphics quality, throttled shadows & F3 performance telemetry state
  private quality: GraphicsQuality = loadInitialQuality();
  private useBloom = false;
  private activeMsaaSamples = -1;
  private shadowInterval = 2;
  private frameCounter = 0;
  private perfHudEnabled = false;
  private perfAccumMs = 0;
  private perfFrameCount = 0;
  private lastPerfEmitTime = 0;

  private safeHouse: SafeHouseDiorama;
  private district: NeighborhoodDiorama;
  private activeScene: ActiveScene = 'SafeHouseScene';
  private isTransitioning = false;
  private transitionFlight: TransitionFlightState | null = null;

  // Glasses-free 3D parallax + room/shop-aware follow camera + overview + wheel zoom + drag pan rig
  private cameraMode: CameraMode = 'follow';
  private followZoom = 0.56;
  private districtFollowZoomOverride: number | null = null;
  private lastDistrictActiveShop: ShopId | null = null;
  private temporaryFocusTarget: THREE.Vector3 | null = null;
  private temporaryFocusZoom: number | null = null;
  private suppressCameraModeEvent = false;

  private pointerNorm = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private mouseNDC = new THREE.Vector2(0, 0);

  private targetLook = HOME_OVERVIEW_LOOK.clone();
  private currentLook = HOME_OVERVIEW_LOOK.clone();
  private targetZoom = 0.56;
  private currentZoom = 0.56;
  private targetPanOffset = new THREE.Vector3(0, 0, 0);
  private currentPanOffset = new THREE.Vector3(0, 0, 0);
  private lastCameraRadius = 22.0;

  private isPanning = false;
  private panPointerId: number | null = null;
  private lastPanX = 0;
  private lastPanY = 0;

  private isModalLocked = false;
  private viewportWidth = 1280;
  private viewportHeight = 720;
  private lastHoverRaycastTime = 0;
  private lastCombatHudEmitTime = 0;
  private lastCombatHudSig = '';

  // Real-Time 3D Rooftop Sniper Mode camera, ballistics & reticle aim rig (0 new PointLights!)
  private sniperMode = false;
  private sniperZoomLevel: 1 | 2 = 1;
  private sniperFireCooldown = 0;
  private sniperReloadTimer = 0;
  private sniperRecoilPitch = 0;
  private sniperBreathHeld = false;
  private sniperAimSmooth = new THREE.Vector2(0, 0);
  private sniperCurrentFov = BASE_CAMERA_FOV;
  private sniperClock = 0;
  private lastSniperHudEmitTime = 0;
  private lastSniperHudSig = '';
  private readonly sniperPerchCamPos = new THREE.Vector3(-8.4, 6.25, 1.35);
  private readonly sniperLookScratch = new THREE.Vector3();
  private readonly sniperAimWorldScratch = new THREE.Vector3();
  private readonly sniperGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
  private readonly projVec = new THREE.Vector3();
  private readonly scratchLookTarget = new THREE.Vector3();
  private readonly scratchForward = new THREE.Vector3();
  private readonly scratchRight = new THREE.Vector3();
  private readonly scratchMove = new THREE.Vector3();
  private readonly scratchFollowLook = new THREE.Vector3();
  private readonly scratchRestPos = new THREE.Vector3();
  private readonly scratchFlightLook = new THREE.Vector3();
  private readonly activeLabelIds = new Set<string>();
  private readonly labelCandidatesScratch: ProjectedLabelCandidate[] = [];
  private readonly placedRectsScratch: PlacedLabelRect[] = [];

  private keysDown = new Set<string>();
  private queuedPress = new Set<string>();
  private labelElements = new Map<string, CachedWorldLabel>();
  private lastTime = performance.now();
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private unsubscribers: (() => void)[] = [];
  private disposed = false;

  constructor(container: HTMLElement, labelsLayer: HTMLElement) {
    this.container = container;
    this.labelsLayer = labelsLayer;

    // 1. Setup crisp WebGL renderer with cinematic tone mapping & throttled shadows (instant first paint!)
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.viewportWidth = w;
    this.viewportHeight = h;

    const initPreset = QUALITY_PRESETS[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, initPreset.maxDpr);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = initPreset.shadowType;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    // Manage info.reset() per frame manually so F3 telemetry reports TRUE total calls/triangles across all passes!
    this.renderer.info.autoReset = false;
    container.prepend(this.renderer.domElement);

    // 2. Low-FOV isometric perspective camera for genuine glasses-free 3D depth!
    this.camera = new THREE.PerspectiveCamera(BASE_CAMERA_FOV, w / h, 0.5, 380);

    // 3. Build both glowing 3D dioramas (Multi-Floor Safe House + Seamless Commercial Street)
    this.safeHouse = new SafeHouseDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));
    this.district = new NeighborhoodDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));

    // Initialize camera state from persisted gameStore cameraMode (defaults to 'follow' for crisp close-up!)
    this.cameraMode = gameStore.getState().cameraMode;
    this.snapCameraForSafeHouse();
    this.updateCameraRig(1);

    // 4. Bind events & apply persisted quality preset (lazily initializes EffectComposer only when bloom is enabled)
    this.bindEvents();
    this.applyQuality(this.quality, false);
    gameStore.setScene('SafeHouseScene');
    gameEvents.emit('safehouse-zone-changed', this.safeHouse.getActiveZone());
    gameEvents.emit('current-room-changed', this.safeHouse.getPlayerFocusState().roomId);
    this.animate();

    // 5. Asynchronously render 144x144 studio-lit transparent 3D thumbnails in idle slices without blocking startup!
    renderAllItemThumbnails(() => {
      if (!this.disposed) {
        gameEvents.emit('textures-ready');
      }
    });
  }

  private getActiveSceneObject(): THREE.Scene {
    return this.activeScene === 'SafeHouseScene' ? this.safeHouse.scene : this.district.scene;
  }

  private setBloomHalfSize(w: number, h: number): void {
    if (!this.bloomPass) return;
    const halfW = Math.max(128, Math.floor(w * 0.5));
    const halfH = Math.max(128, Math.floor(h * 0.5));
    this.bloomPass.setSize(halfW, halfH);
  }

  private getEffectiveMsaaSamples(requestedSamples: number): number {
    if (requestedSamples < 2 || !this.renderer.capabilities.isWebGL2) return 0;
    const gl = this.renderer.getContext();
    const maxSamples = Math.min(requestedSamples, this.renderer.capabilities.maxSamples || 0);
    if (Boolean(gl.getExtension('EXT_color_buffer_float')) && maxSamples >= 2) {
      return maxSamples;
    }
    return 0;
  }

  private disposeComposer(): void {
    if (this.composer) {
      for (const pass of this.composer.passes) {
        if (pass === this.bloomPass) {
          (pass as UnrealBloomPass & { materialHighPassFilter?: THREE.Material }).materialHighPassFilter?.dispose();
        }
        (pass as { dispose?: () => void }).dispose?.();
      }
      this.composer.passes.length = 0;
      this.composer.renderTarget1?.dispose();
      this.composer.renderTarget2?.dispose();
      this.composer.dispose();
    } else {
      if (this.bloomPass) {
        (this.bloomPass as UnrealBloomPass & { materialHighPassFilter?: THREE.Material }).materialHighPassFilter?.dispose();
        this.bloomPass.dispose();
      }
      this.outputPass?.dispose();
    }
    this.composer = null;
    this.renderPass = null;
    this.bloomPass = null;
    this.outputPass = null;
    this.activeMsaaSamples = -1;
    this.composerWidth = 0;
    this.composerHeight = 0;
    this.composerDpr = 0;
  }

  private rebuildComposer(w: number, h: number, dpr: number, requestedSamples: number): void {
    this.disposeComposer();

    const effectiveSamples = this.getEffectiveMsaaSamples(requestedSamples);
    if (effectiveSamples >= 2) {
      const composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: effectiveSamples,
      });
      this.composer = new EffectComposer(this.renderer, composerTarget);
      this.activeMsaaSamples = effectiveSamples;
    } else {
      this.composer = new EffectComposer(this.renderer);
      this.activeMsaaSamples = 0;
    }

    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);

    this.renderPass = new RenderPass(this.getActiveSceneObject(), this.camera);
    const halfW = Math.max(128, Math.floor(w * 0.5));
    const halfH = Math.max(128, Math.floor(h * 0.5));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(halfW, halfH), 0.42, 0.62, 0.85);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    // Explicitly enforce half-res bloom after composer sizing
    this.setBloomHalfSize(w, h);
    this.composerWidth = w;
    this.composerHeight = h;
    this.composerDpr = dpr;
  }

  private forceShadowUpdate(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  private refreshMaterialsForShadowChange(): void {
    const refreshScene = (scene: THREE.Scene) => {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m) m.needsUpdate = true;
          }
        }
      });
    };
    refreshScene(this.safeHouse.scene);
    refreshScene(this.district.scene);
  }

  private applyQuality(quality: GraphicsQuality, persist = true): void {
    const preset = QUALITY_PRESETS[quality];
    this.quality = quality;
    this.useBloom = preset.useBloom;
    this.shadowInterval = preset.shadowInterval;

    if (persist) {
      try {
        localStorage.setItem(QUALITY_STORAGE_KEY, quality);
      } catch {
        // ignore storage quota errors
      }
    }

    const w = Math.max(320, this.container.clientWidth || this.viewportWidth);
    const h = Math.max(240, this.container.clientHeight || this.viewportHeight);
    this.viewportWidth = w;
    this.viewportHeight = h;

    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);

    if (this.renderer.shadowMap.type !== preset.shadowType) {
      this.renderer.shadowMap.type = preset.shadowType;
      this.refreshMaterialsForShadowChange();
    }

    if (!preset.useBloom) {
      // Free all EffectComposer & UnrealBloomPass WebGLRenderTargets immediately on Low quality
      this.disposeComposer();
    } else {
      const effectiveRequestedSamples = this.getEffectiveMsaaSamples(preset.msaaSamples);
      if (!this.composer || this.activeMsaaSamples !== effectiveRequestedSamples) {
        this.rebuildComposer(w, h, dpr, preset.msaaSamples);
      } else if (w !== this.composerWidth || h !== this.composerHeight || dpr !== this.composerDpr) {
        if (dpr !== this.composerDpr) {
          this.composer.setPixelRatio(dpr);
        }
        this.composer.setSize(w, h);
        this.setBloomHalfSize(w, h);
        this.composerWidth = w;
        this.composerHeight = h;
        this.composerDpr = dpr;
      }
    }

    this.safeHouse.applyQuality(quality);
    this.district.applyQuality(quality);
    this.forceShadowUpdate();
    gameEvents.emit('quality-changed', quality);
  }

  private countActivePointLights(scene: THREE.Scene): number {
    let count = 0;
    const walk = (node: THREE.Object3D): void => {
      if (!node.visible) return;
      if (node instanceof THREE.PointLight && node.intensity > 0) {
        count++;
      }
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i]);
      }
    };
    walk(scene);
    return count;
  }

  private getDecorSlotsForContext(floor: SafeHouseFloor, zone: SafeHouseZone) {
    if (floor === 'basement') {
      return DECOR_SLOTS.filter((s) => s.floor === 'basement');
    }
    if (zone === 'rooftop') {
      return [];
    }
    if (zone === 'yard') {
      return DECOR_SLOTS.filter((s) => s.floor === 'ground' && Boolean(s.outdoor));
    }
    return DECOR_SLOTS.filter((s) => s.floor === 'ground' && !s.outdoor);
  }

  private computeSafeHouseFollowLook(): THREE.Vector3 {
    const focus = this.safeHouse.getPlayerFocusState();
    if (focus.floor === 'ground' && focus.zone === 'rooftop') {
      // Crisp elevated rooftop follow framing showcasing the flat deck & west cliff vista!
      return this.scratchFollowLook.set(
        focus.position.x * 0.85 - 0.55,
        focus.position.y + 0.9,
        focus.position.z * 0.82 + 0.15
      );
    }
    if (focus.floor === 'ground' && focus.zone === 'yard') {
      if (this.safeHouse.isFishingActive()) {
        return this.scratchFollowLook.set(14.0, 0.85, -2.05);
      }
      if (focus.roomId === 'back_yard') {
        return this.scratchFollowLook.set(
          Math.min(15.6, focus.position.x + 0.65),
          focus.position.y + 0.92,
          focus.position.z * 0.85 + 0.1
        );
      }
      // Continuous estate-wide follow framing across Front Yard & South Path with gentle inward framing toward the Safe House
      return this.scratchFollowLook.set(focus.position.x * 0.88, focus.position.y + 0.95, focus.position.z * 0.82 + 0.25);
    }
    const room = focus.roomId ? ROOM_MAP[focus.roomId] : undefined;
    if (room) {
      return this.scratchFollowLook.set(
        focus.position.x * 0.7 + room.centerX * 0.3,
        focus.position.y + 0.85,
        focus.position.z * 0.7 + room.centerZ * 0.3
      );
    }
    return this.scratchFollowLook.set(focus.position.x, focus.position.y + 0.85, focus.position.z);
  }

  private computeDistrictFollowTarget(): { look: THREE.Vector3; defaultZoom: number; activeShop: ShopId | null } {
    const focus = this.district.getPlayerFocusState();
    if (focus.activeShop !== null) {
      const shop = SHOP_MAP[focus.activeShop];
      const targetCenterZ = shop.facing === 'north' ? shop.centerZ - 0.15 : shop.centerZ;
      return {
        look: this.scratchFollowLook.set(
          focus.position.x * 0.65 + shop.centerX * 0.35,
          0.85,
          focus.position.z * 0.65 + targetCenterZ * 0.35
        ),
        defaultZoom: 0.5,
        activeShop: focus.activeShop,
      };
    }

    return {
      look: this.scratchFollowLook.set(focus.position.x, 0.85, focus.position.z - 0.5),
      defaultZoom: 0.64,
      activeShop: null,
    };
  }

  private getOverviewLookForSafeHouse(): THREE.Vector3 {
    return this.safeHouse.getActiveFloor() === 'ground' ? HOME_OVERVIEW_LOOK : BASEMENT_OVERVIEW_LOOK;
  }

  private snapCameraForSafeHouse(): void {
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);

    if (this.cameraMode === 'follow') {
      const look = this.computeSafeHouseFollowLook();
      this.targetLook.copy(look);
      this.currentLook.copy(look);
      this.targetZoom = this.followZoom;
      this.currentZoom = this.followZoom;
    } else {
      const overview = this.getOverviewLookForSafeHouse();
      this.targetLook.copy(overview);
      this.currentLook.copy(overview);
      this.targetZoom = 1.0;
      this.currentZoom = 1.0;
    }
  }

  private snapCameraForDistrict(): void {
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.districtFollowZoomOverride = null;
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);

    const { look, defaultZoom, activeShop } = this.computeDistrictFollowTarget();
    this.lastDistrictActiveShop = activeShop;

    if (this.cameraMode === 'follow') {
      this.targetLook.copy(look);
      this.currentLook.copy(look);
      this.targetZoom = defaultZoom;
      this.currentZoom = defaultZoom;
    } else {
      this.targetLook.copy(DISTRICT_OVERVIEW_LOOK);
      this.currentLook.copy(DISTRICT_OVERVIEW_LOOK);
      this.targetZoom = 1.0;
      this.currentZoom = 1.0;
    }
  }

  private applyCameraMode(mode: CameraMode, resetFollowZoom: boolean, emitEvent: boolean): void {
    this.cameraMode = mode;
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.targetPanOffset.set(0, 0, 0);
    gameStore.setCameraMode(mode);

    if (mode === 'follow') {
      if (this.activeScene === 'SafeHouseScene') {
        if (resetFollowZoom) this.followZoom = 0.56;
        this.targetZoom = this.followZoom;
        this.targetLook.copy(this.computeSafeHouseFollowLook());
      } else {
        if (resetFollowZoom) this.districtFollowZoomOverride = null;
        const { look, defaultZoom } = this.computeDistrictFollowTarget();
        this.targetLook.copy(look);
        this.targetZoom = this.districtFollowZoomOverride ?? defaultZoom;
      }
    } else {
      this.targetZoom = 1.0;
      if (this.activeScene === 'SafeHouseScene') {
        this.targetLook.copy(this.getOverviewLookForSafeHouse());
      } else {
        this.targetLook.copy(DISTRICT_OVERVIEW_LOOK);
      }
    }

    if (emitEvent) {
      this.suppressCameraModeEvent = true;
      gameEvents.emit('camera-mode', mode);
      this.suppressCameraModeEvent = false;
    }
  }

  private onWindowResize = (): void => {
    this.handleResize();
  };

  private onWindowPointerMove = (e: PointerEvent): void => {
    if (!this.sniperMode || this.isModalLocked || this.isTransitioning) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = THREE.MathUtils.clamp(-(((e.clientY - rect.top) / rect.height) * 2 - 1), -1, 1);
    this.pointerNorm.set(nx, ny);
    this.mouseNDC.set(nx, ny);
  };

  private onWindowKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'F3' && !isTextInputElement(e.target)) {
      e.preventDefault();
      if (!e.repeat) {
        gameEvents.emit('toggle-perf-hud', !this.perfHudEnabled);
      }
      return;
    }

    if (this.isModalLocked || isTextInputElement(e.target)) return;

    // Dedicated Real-Time 3D Sniper Scope controls (suppresses WASD, floor hotkeys, decor & normal actions!)
    if (this.sniperMode) {
      const sk = e.key.toLowerCase();
      if (e.key === 'Escape' || sk === 'q') {
        e.preventDefault();
        if (!e.repeat) {
          gameEvents.emit('sniper-mode-change', false);
        }
        return;
      }
      if (sk === 'r') {
        e.preventDefault();
        if (!e.repeat) {
          this.tryStartSniperReload();
        }
        return;
      }
      if (e.key === 'Shift') {
        if (!e.repeat) {
          this.sniperBreathHeld = !this.sniperBreathHeld;
          this.emitSniperState(null);
        }
        return;
      }
      return;
    }

    if (e.code === 'Space') {
      if (this.activeScene === 'DistrictScene' && !this.isTransitioning) {
        e.preventDefault();
        if (!e.repeat) {
          this.queuedPress.add('space');
        }
      }
      return;
    }

    const k = e.key.toLowerCase();
    if (!this.keysDown.has(k)) {
      this.queuedPress.add(k);
    }
    this.keysDown.add(k);

    if (!e.repeat && !this.isTransitioning) {
      // Hotkey G opens DIY Self-Defense Gear Shop (view/equip/repair anywhere, buy in Commercial Street!)
      if (k === 'g') {
        gameEvents.emit('open-gear-shop');
        return;
      }

      // Hotkey V works in BOTH SafeHouseScene and DistrictScene!
      if (k === 'v') {
        const next: CameraMode = this.cameraMode === 'follow' ? 'overview' : 'follow';
        gameEvents.emit('camera-mode', next);
        return;
      }

      if (this.activeScene === 'SafeHouseScene') {
        if (k === 'b') {
          const nextDecor = !this.safeHouse.decorRenderer.isDecorMode();
          gameEvents.emit('toggle-decor-mode', nextDecor);
        } else if (k === '1') {
          if (this.safeHouse.getActiveFloor() !== 'ground' || this.safeHouse.getActiveZone() !== 'interior') {
            const entry = this.safeHouse.getPlayerFocusState().roomId === 'back_yard' ? 'back' : 'front';
            gameEvents.emit('enter-safehouse-zone', { zone: 'interior', entry });
          }
        } else if (k === '2') {
          if (this.safeHouse.getActiveFloor() !== 'basement') {
            gameEvents.emit('switch-floor', 'basement');
          }
        } else if (k === '3') {
          if (this.safeHouse.getActiveFloor() !== 'ground' || this.safeHouse.getActiveZone() !== 'rooftop') {
            gameEvents.emit('enter-safehouse-zone', { zone: 'rooftop', entry: 'front' });
          }
        } else if (k === '0' || k === '`') {
          if (this.safeHouse.getActiveFloor() !== 'ground' || this.safeHouse.getActiveZone() !== 'yard') {
            gameEvents.emit('enter-safehouse-zone', { zone: 'yard', entry: 'front' });
          }
        }
      }
    }
  };

  private onWindowKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private onWindowBlur = (): void => {
    this.keysDown.clear();
    this.queuedPress.clear();
    this.isPanning = false;
    this.panPointerId = null;
  };

  private onLabelLayerClick = (e: MouseEvent): void => {
    if (this.isModalLocked || this.isTransitioning) return;
    const target = e.target as HTMLElement | null;
    const chip = target?.closest('.world-chip.is-clickable') as HTMLElement | null;
    if (!chip) return;
    const chipId = chip.dataset.chipId;
    if (!chipId) return;
    e.stopPropagation();
    gameEvents.emit('world-chip-click', chipId);
  };

  private bindEvents(): void {
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.onWindowResize);
    this.labelsLayer.addEventListener('click', this.onLabelLayerClick);

    const canvas = this.renderer.domElement;

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Mouse Wheel Zoom (toggles 1.8x <-> 3.2x in Sniper Mode; Follow <-> Overview zoom normally!)
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.isModalLocked || this.isTransitioning) return;
        if (this.sniperMode) {
          e.preventDefault();
          this.toggleSniperZoom();
          return;
        }
        e.preventDefault();
        const rawDelta = Math.sign(e.deltaY) * Math.min(0.14, Math.max(0.055, Math.abs(e.deltaY) * 0.001));
        const nextZoom = THREE.MathUtils.clamp(this.targetZoom + rawDelta, 0.42, 1.3);

        if (this.cameraMode === 'follow') {
          // Scrolling out past 0.90 seamlessly auto-switches into full-floor / full-street Overview!
          if (rawDelta > 0 && nextZoom > 0.9) {
            this.applyCameraMode('overview', false, true);
            this.targetZoom = THREE.MathUtils.clamp(nextZoom, 0.92, 1.3);
          } else {
            const clamped = THREE.MathUtils.clamp(nextZoom, 0.42, 0.85);
            if (this.activeScene === 'SafeHouseScene') {
              this.followZoom = clamped;
            } else {
              this.districtFollowZoomOverride = clamped;
            }
            if (this.temporaryFocusZoom !== null) {
              this.temporaryFocusZoom = clamped;
            }
            this.targetZoom = clamped;
          }
        } else {
          // Scrolling back in past 0.82 re-engages crisp Follow-Cam!
          if (rawDelta < 0 && nextZoom < 0.82 && !this.temporaryFocusTarget) {
            const clamped = THREE.MathUtils.clamp(nextZoom, 0.42, 0.8);
            if (this.activeScene === 'SafeHouseScene') {
              this.followZoom = clamped;
            } else {
              this.districtFollowZoomOverride = clamped;
            }
            this.applyCameraMode('follow', false, true);
          } else {
            this.targetZoom = nextZoom;
            if (this.temporaryFocusZoom !== null) {
              this.temporaryFocusZoom = nextZoom;
            }
          }
        }
      },
      { passive: false }
    );

    // Sniper Mode fire/zoom OR Right-Click (button 2) / Middle-Click (button 1) Drag Pan
    canvas.addEventListener('pointerdown', (e) => {
      if (this.isModalLocked || this.isTransitioning) return;
      if (this.sniperMode) {
        const targetEl = e.target as Element | null;
        if (targetEl?.closest('.sniper-controls-bar')) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
          const ny = THREE.MathUtils.clamp(-(((e.clientY - rect.top) / rect.height) * 2 - 1), -1, 1);
          this.pointerNorm.set(nx, ny);
          this.mouseNDC.set(nx, ny);
        }
        if (e.button === 0) {
          e.preventDefault();
          this.fireSniperShot();
        } else if (e.button === 2) {
          e.preventDefault();
          this.toggleSniperZoom();
        }
        return;
      }
      if (e.button === 2 || e.button === 1) {
        e.preventDefault();
        this.isPanning = true;
        this.panPointerId = e.pointerId;
        this.lastPanX = e.clientX;
        this.lastPanY = e.clientY;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
        canvas.style.cursor = 'grabbing';
      }
    });

    const endPan = (e: PointerEvent) => {
      if (!this.isPanning) return;
      if (this.panPointerId !== null && e.pointerId !== this.panPointerId) return;
      this.isPanning = false;
      this.panPointerId = null;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      canvas.style.cursor = 'default';
    };

    canvas.addEventListener('pointerup', endPan);
    canvas.addEventListener('pointercancel', endPan);

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      this.pointerNorm.set(nx, ny);
      this.mouseNDC.set(nx, ny);

      if (this.isPanning) {
        const dx = e.clientX - this.lastPanX;
        const dy = e.clientY - this.lastPanY;
        this.lastPanX = e.clientX;
        this.lastPanY = e.clientY;
        this.applyFloorPan(dx, dy);
        canvas.style.cursor = 'grabbing';
        return;
      }

      if (this.isModalLocked || this.isTransitioning) {
        canvas.style.cursor = 'default';
        return;
      }

      if (this.sniperMode) {
        canvas.style.cursor = 'crosshair';
        return;
      }

      // Throttle hover cursor raycast (~15Hz) so pointermove does not hammer CPU traversing hundreds of sub-meshes
      const now = performance.now();
      if (now - this.lastHoverRaycastTime < 66) return;
      this.lastHoverRaycastTime = now;

      const hits = this.raycastActive();
      canvas.style.cursor = hits.length > 0 ? 'pointer' : 'default';
    });

    canvas.addEventListener('pointerleave', () => {
      if (!this.isPanning) {
        this.pointerNorm.set(0, 0);
      }
    });

    canvas.addEventListener('click', (e) => {
      if (this.sniperMode) return;
      if (e.button !== 0 || this.isPanning || this.isTransitioning || this.isModalLocked) return;
      const rect = canvas.getBoundingClientRect();
      this.mouseNDC.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -(((e.clientY - rect.top) / rect.height) * 2 - 1)
      );
      const hits = this.raycastActive();
      if (hits.length === 0) return;

      if (this.activeScene === 'SafeHouseScene') {
        if (this.safeHouse.decorRenderer.isDecorMode()) {
          const decorHit = hits.find((h) => this.safeHouse.decorRenderer.targetMap.has(h.object));
          if (decorHit) {
            const decorTarget = this.safeHouse.decorRenderer.targetMap.get(decorHit.object);
            if (decorTarget) {
              this.safeHouse.handleDecorClick(decorTarget);
              return;
            }
          }
        }

        const hitObj = hits[0].object;
        const decorTarget = this.safeHouse.decorRenderer.targetMap.get(hitObj);
        if (decorTarget) {
          this.safeHouse.handleDecorClick(decorTarget);
          return;
        }
        const target = this.safeHouse.targetMap.get(hitObj);
        if (target) {
          this.safeHouse.handleObjectClick(target);
        }
      } else {
        const hitObj = hits[0].object;
        const target = this.district.targetMap.get(hitObj);
        if (target) {
          this.district.handleObjectClick(target);
        }
      }
    });

    window.addEventListener('keydown', this.onWindowKeyDown);
    window.addEventListener('keyup', this.onWindowKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('pointermove', this.onWindowPointerMove);

    this.unsubscribers.push(
      gameEvents.on('modal-lock-change', (locked: boolean) => {
        this.isModalLocked = locked;
        if (locked) {
          this.keysDown.clear();
          this.queuedPress.clear();
          this.isPanning = false;
          this.panPointerId = null;
          canvas.style.cursor = 'default';
        }
      })
    );

    this.unsubscribers.push(
      gameStore.subscribe(() => {
        this.safeHouse.syncWithStore();
        this.district.syncCartVisual();
        this.district.syncGearVisual();
      }),
      gameEvents.on('world-chip-click', (chipId: string) => {
        if (this.isModalLocked || this.isTransitioning) return;
        if (this.activeScene === 'SafeHouseScene') {
          this.safeHouse.handleWorldChipClick(chipId);
        } else {
          this.district.handleWorldChipClick(chipId);
        }
      }),
      gameEvents.on('trigger-combat-action', (action) => {
        if (this.activeScene !== 'DistrictScene' || this.isModalLocked || this.isTransitioning) return;
        if (action === 'attack') {
          this.district.performMeleeAttack();
        } else if (action === 'block') {
          this.district.startBlock();
        } else if (action === 'alarm') {
          this.district.throwAlarmDecoy();
        }
      })
    );

    this.unsubscribers.push(
      gameEvents.on('set-quality', (quality: GraphicsQuality) => {
        this.applyQuality(quality, true);
      }),
      gameEvents.on('toggle-perf-hud', (explicit?: boolean) => {
        this.perfHudEnabled = typeof explicit === 'boolean' ? explicit : !this.perfHudEnabled;
        if (this.perfHudEnabled) {
          this.perfAccumMs = 0;
          this.perfFrameCount = 0;
          this.lastPerfEmitTime = performance.now() - 350;
        }
      }),
      gameEvents.on('switch-floor', (floor: SafeHouseFloor) => {
        if (this.sniperMode) {
          this.exitSniperMode(true, true);
        }
        gameStore.setSafeHouseFloor(floor);
        if (this.safeHouse.getActiveFloor() !== floor) {
          this.safeHouse.setFloor(floor, false);
        }
        this.forceShadowUpdate();
        this.targetPanOffset.set(0, 0, 0);
        this.temporaryFocusTarget = null;
        this.temporaryFocusZoom = null;

        if (this.safeHouse.decorRenderer.isDecorMode()) {
          const floorSlots = this.getDecorSlotsForContext(floor, this.safeHouse.getActiveZone());
          const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
          const defaultSlot = floorSlots.find((s) => s.roomId === focusRoom) ?? floorSlots[0] ?? null;
          this.safeHouse.setSelectedDecorSlot(defaultSlot ? defaultSlot.id : null);
        }

        if (this.activeScene === 'SafeHouseScene') {
          if (this.cameraMode === 'overview') {
            this.targetLook.copy(this.getOverviewLookForSafeHouse());
            this.targetZoom = 1.0;
          } else {
            this.targetLook.copy(this.computeSafeHouseFollowLook());
            this.targetZoom = this.followZoom;
          }
        }
      }),
      gameEvents.on('enter-safehouse-zone', ({ zone, entry, focusOnly }) => {
        if (this.sniperMode && zone !== 'rooftop') {
          this.exitSniperMode(true, true);
        }
        if (this.safeHouse.getActiveFloor() !== 'ground') {
          gameStore.setSafeHouseFloor('ground');
          this.safeHouse.setFloor('ground', false);
        }
        if (!focusOnly || this.safeHouse.getActiveZone() !== zone) {
          this.safeHouse.setZone(zone, entry);
        }
        this.temporaryFocusTarget = null;
        this.temporaryFocusZoom = null;
        this.targetPanOffset.set(0, 0, 0);
        this.forceShadowUpdate();

        if (this.safeHouse.decorRenderer.isDecorMode()) {
          const zoneSlots = this.getDecorSlotsForContext('ground', zone);
          const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
          const defaultSlot = zoneSlots.find((s) => s.roomId === focusRoom) ?? zoneSlots[0] ?? null;
          this.safeHouse.setSelectedDecorSlot(defaultSlot ? defaultSlot.id : null);
        }

        if (this.activeScene === 'SafeHouseScene') {
          if (this.cameraMode === 'overview') {
            this.targetLook.copy(this.getOverviewLookForSafeHouse());
            this.targetZoom = 1.0;
          } else {
            this.targetLook.copy(this.computeSafeHouseFollowLook());
            this.targetZoom = this.followZoom;
          }
        }
      }),
      gameEvents.on('safehouse-zone-changed', (zone: SafeHouseZone) => {
        this.temporaryFocusTarget = null;
        this.temporaryFocusZoom = null;
        this.targetPanOffset.set(0, 0, 0);
        if (this.safeHouse.decorRenderer.isDecorMode() && this.safeHouse.getActiveFloor() === 'ground') {
          const zoneSlots = this.getDecorSlotsForContext('ground', zone);
          const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
          const defaultSlot = zoneSlots.find((s) => s.roomId === focusRoom) ?? zoneSlots[0] ?? null;
          this.safeHouse.setSelectedDecorSlot(defaultSlot ? defaultSlot.id : null);
        }
        this.forceShadowUpdate();
        if (this.activeScene === 'SafeHouseScene') {
          if (this.cameraMode === 'overview') {
            this.targetLook.copy(this.getOverviewLookForSafeHouse());
            this.targetZoom = 1.0;
          } else {
            this.targetLook.copy(this.computeSafeHouseFollowLook());
            this.targetZoom = this.followZoom;
          }
        }
      }),
      gameEvents.on('fishing-state-changed', ({ phase }) => {
        if (phase !== 'idle' && this.activeScene === 'SafeHouseScene') {
          this.temporaryFocusTarget = null;
          this.temporaryFocusZoom = null;
          this.targetPanOffset.set(0, 0, 0);
        }
      }),
      gameEvents.on('camera-mode', (mode: CameraMode) => {
        if (this.suppressCameraModeEvent) return;
        this.applyCameraMode(mode, true, false);
      }),
      gameEvents.on('focus-room', (target: RoomId | 'overview') => {
        this.applyRoomFocus(target);
      }),
      gameEvents.on('focus-hilltop-target', (target) => {
        this.applyHilltopTargetFocus(target);
      }),
      gameEvents.on('sniper-mode-change', (active: boolean) => {
        if (active) {
          this.enterSniperMode();
        } else {
          this.exitSniperMode(true, false);
        }
      }),
      gameEvents.on('sniper-reload-request', () => {
        if (this.sniperMode) {
          this.tryStartSniperReload();
        }
      }),
      gameEvents.on('sniper-trigger-wave', () => {
        this.safeHouse.spawnSniperPatrolWave();
        if (this.sniperMode) {
          this.emitSniperState(null);
        }
      }),
      gameEvents.on('rooftop-changed', () => {
        if (this.sniperMode) {
          this.emitSniperState(null);
        }
      }),
      gameEvents.on('focus-district-shop', (target: DistrictLocationId | 'overview') => {
        this.applyDistrictShopFocus(target);
      }),
      gameEvents.on('toggle-decor-mode', (explicit?: boolean) => {
        const next = typeof explicit === 'boolean' ? explicit : !this.safeHouse.decorRenderer.isDecorMode();
        if (next && this.safeHouse.getActiveFloor() === 'ground' && this.safeHouse.getActiveZone() === 'rooftop') {
          this.safeHouse.setDecorMode(false);
          return;
        }
        this.safeHouse.setDecorMode(next);
        if (next) {
          const activeFloor = this.safeHouse.getActiveFloor();
          const activeZone = this.safeHouse.getActiveZone();
          const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
          const floorSlots = this.getDecorSlotsForContext(activeFloor, activeZone);
          const defaultSlot = floorSlots.find((s) => s.roomId === focusRoom) ?? floorSlots[0] ?? null;
          if (defaultSlot) {
            this.safeHouse.setSelectedDecorSlot(defaultSlot.id);
          }
          this.forceShadowUpdate();
        } else {
          this.temporaryFocusTarget = null;
          this.temporaryFocusZoom = null;
          if (this.activeScene === 'SafeHouseScene') {
            this.targetZoom = this.cameraMode === 'follow' ? this.followZoom : 1.0;
          }
        }
      }),
      gameEvents.on('select-decor-slot', (slotId: string | null) => {
        if (this.activeScene !== 'SafeHouseScene') {
          this.safeHouse.setSelectedDecorSlot(slotId);
          return;
        }

        if (!slotId) {
          this.safeHouse.setSelectedDecorSlot(null);
          this.temporaryFocusTarget = null;
          this.temporaryFocusZoom = null;
          this.targetZoom = this.cameraMode === 'follow' ? this.followZoom : 1.0;
          return;
        }

        const slot = DECOR_SLOT_MAP[slotId];
        if (!slot) return;

        if (slot.floor !== this.safeHouse.getActiveFloor()) {
          gameStore.setSafeHouseFloor(slot.floor);
          this.safeHouse.setFloor(slot.floor, false);
          gameEvents.emit('switch-floor', slot.floor);
        }
        if (slot.floor === 'ground') {
          if (slot.outdoor) {
            if (this.safeHouse.getActiveZone() !== 'yard') {
              this.safeHouse.setZone('yard', slot.roomId === 'back_yard' ? 'back' : 'front', true);
            }
          } else if (this.safeHouse.getActiveZone() !== 'interior') {
            this.safeHouse.setZone('interior', 'front', true);
          }
        }

        this.safeHouse.setSelectedDecorSlot(slotId);

        const focusY = slot.category === 'wall' ? slot.y : slot.y + 0.72;
        this.temporaryFocusTarget = new THREE.Vector3(slot.x, focusY, slot.z);
        this.temporaryFocusZoom = 0.48;
        this.targetLook.copy(this.temporaryFocusTarget);
        this.targetZoom = 0.48;
        this.targetPanOffset.set(0, 0, 0);
      }),
      gameEvents.on('decor-changed', ({ slotId }) => {
        this.safeHouse.onDecorChanged(slotId);
        this.forceShadowUpdate();
      }),
      gameEvents.on('trigger-stock-all', () => {
        if (this.activeScene === 'SafeHouseScene') {
          this.safeHouse.performOneClickStockAll();
          this.forceShadowUpdate();
        }
      }),
      gameEvents.on('travel-scene', (target) => {
        this.switchScene(target, false);
      }),
      gameEvents.on('day-advanced', () => {
        this.safeHouse.syncWithStore();
        if (this.activeScene === 'DistrictScene') {
          this.district.rebuild();
        }
        this.forceShadowUpdate();
      }),
      gameEvents.on('game-reset', () => {
        if (this.sniperMode) {
          this.exitSniperMode(true, true);
        }
        this.transitionFlight = null;
        this.isTransitioning = false;
        this.resetCameraFov();
        this.cameraMode = gameStore.getState().cameraMode;
        this.followZoom = 0.56;
        this.districtFollowZoomOverride = null;
        this.safeHouse.resetToDefaultFloor();
        this.district.rebuild();
        this.switchScene('SafeHouseScene', true);
        this.forceShadowUpdate();
      })
    );
  }

  private emitSniperState(hitMarker: 'body' | 'head' | 'kill' | null = null): void {
    const rt = gameStore.getRooftopStatus();
    const rifle = SNIPER_RIFLE_MAP[rt.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    const counts = this.safeHouse.getSniperThreatCounts();
    this.lastSniperHudSig = `${this.sniperMode ? 1 : 0}:${this.sniperZoomLevel}:${rt.sniperRifleId}:${rt.sniperMag}:${rt.sniperReserveAmmo}:${this.sniperReloadTimer > 0 ? 1 : 0}:${this.sniperBreathHeld ? 1 : 0}:${counts.zombies}:${counts.raiders}:${rt.totalSnipeKills}:${rt.totalHeadshots}`;
    this.lastSniperHudEmitTime = performance.now();
    gameEvents.emit('sniper-state-update', {
      active: this.sniperMode,
      zoomLevel: this.sniperZoomLevel,
      rifleName: rifle.name,
      mag: rt.sniperMag,
      magMax: rifle.magSize,
      reserve: rt.sniperReserveAmmo,
      reloading: this.sniperReloadTimer > 0,
      breathHeld: this.sniperBreathHeld,
      aliveZombies: counts.zombies,
      aliveRaiders: counts.raiders,
      totalKills: rt.totalSnipeKills,
      totalHeadshots: rt.totalHeadshots,
      hitMarker,
    });
  }

  private enterSniperMode(): void {
    if (this.isTransitioning) return;
    if (this.activeScene !== 'SafeHouseScene') {
      this.commitSceneSwitch('SafeHouseScene', true);
    }
    if (this.safeHouse.decorRenderer.isDecorMode()) {
      gameEvents.emit('toggle-decor-mode', false);
    }
    if (this.safeHouse.getActiveFloor() !== 'ground') {
      gameStore.setSafeHouseFloor('ground');
      this.safeHouse.setFloor('ground', false);
    }
    if (this.safeHouse.getActiveZone() !== 'rooftop') {
      this.safeHouse.setZone('rooftop', 'front', true);
    }

    this.sniperMode = true;
    this.sniperZoomLevel = 1;
    this.sniperFireCooldown = 0;
    this.sniperReloadTimer = 0;
    this.sniperRecoilPitch = 0;
    this.sniperBreathHeld = false;
    this.sniperClock = 0;
    this.sniperCurrentFov = this.camera.fov;
    this.sniperAimSmooth.copy(this.pointerNorm);
    this.isPanning = false;
    this.panPointerId = null;
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);
    this.keysDown.clear();
    this.queuedPress.clear();
    this.clearWorldLabels();
    this.renderer.domElement.style.cursor = 'crosshair';
    this.emitSniperState(null);
  }

  private exitSniperMode(emitStateUpdate = true, emitModeChange = false): void {
    if (!this.sniperMode) return;
    this.sniperMode = false;
    this.sniperZoomLevel = 1;
    this.sniperFireCooldown = 0;
    this.sniperReloadTimer = 0;
    this.sniperRecoilPitch = 0;
    this.sniperBreathHeld = false;
    this.sniperCurrentFov = BASE_CAMERA_FOV;
    this.resetCameraFov();
    this.safeHouse.setSniperAimPoint(null);
    this.renderer.domElement.style.cursor = 'default';
    if (this.activeScene === 'SafeHouseScene') {
      this.snapCameraForSafeHouse();
      this.updateCameraRig(1);
    }
    if (emitModeChange) {
      gameEvents.emit('sniper-mode-change', false);
    }
    if (emitStateUpdate) {
      this.emitSniperState(null);
    }
  }

  private toggleSniperZoom(): void {
    if (!this.sniperMode) return;
    this.sniperZoomLevel = this.sniperZoomLevel === 1 ? 2 : 1;
    this.emitSniperState(null);
  }

  private tryStartSniperReload(): void {
    if (!this.sniperMode || this.sniperReloadTimer > 0) return;
    const rt = gameStore.getRooftopStatus();
    const rifle = SNIPER_RIFLE_MAP[rt.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    if (rt.sniperMag >= rifle.magSize) {
      gameStore.notifyToast('🎯 弹匣已满，随时可以击发！');
      return;
    }
    if (rt.sniperReserveAmmo <= 0) {
      gameStore.notifyToast('弹药耗尽！可领天台弹药箱或在装备铺补充');
      return;
    }
    this.sniperReloadTimer = rifle.reloadTime;
    sfx.playSniperReload();
    this.emitSniperState(null);
  }

  private fireSniperShot(): void {
    if (!this.sniperMode || this.isModalLocked || this.isTransitioning) return;
    if (this.sniperFireCooldown > 0 || this.sniperReloadTimer > 0) return;

    const rt = gameStore.getRooftopStatus();
    const rifle: SniperRifleDef = SNIPER_RIFLE_MAP[rt.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    if (rt.sniperMag <= 0) {
      if (rt.sniperReserveAmmo > 0) {
        this.tryStartSniperReload();
      } else {
        gameStore.notifyToast('弹药耗尽！可领天台弹药箱或在装备铺补充');
      }
      return;
    }

    const consumed = gameStore.consumeSniperRound();
    if (!consumed.ok) return;

    const tier = SNIPER_RIFLE_TIER[rifle.id] ?? 1;
    sfx.playSniperShot(tier);
    this.sniperFireCooldown = rifle.fireCooldown;
    this.sniperRecoilPitch = 0.036;

    // Raycast crosshair NDC directly against live sniper target hitboxes (<=16 meshes -> <0.05ms!)
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.safeHouse.getSniperTargetMeshes(), false);
    let hitObj: THREE.Object3D | null = null;
    if (hits.length > 0) {
      const bestHit =
        hits.find((h) => h.object.userData?.zone === 'head' && h.distance <= hits[0].distance + 0.25) ?? hits[0];
      hitObj = bestHit.object;
      this.sniperAimWorldScratch.copy(bestHit.point);
    } else {
      const hitPlane = this.raycaster.ray.intersectPlane(this.sniperGroundPlane, this.sniperAimWorldScratch);
      if (!hitPlane) {
        this.raycaster.ray.at(24, this.sniperAimWorldScratch);
      }
    }

    this.safeHouse.setSniperAimPoint(this.sniperAimWorldScratch);
    const res = this.safeHouse.handleSniperShot(hitObj, this.sniperAimWorldScratch, rifle);
    const hitMarker: 'body' | 'head' | 'kill' | null =
      res.killed ? 'kill' : res.hitZone === 'head' ? 'head' : res.hitZone === 'body' ? 'body' : null;
    this.emitSniperState(hitMarker);
  }

  private updateSniperRig(dt: number, now: number): void {
    this.sniperClock += dt;
    if (this.sniperFireCooldown > 0) {
      this.sniperFireCooldown = Math.max(0, this.sniperFireCooldown - dt);
    }
    if (this.sniperReloadTimer > 0) {
      this.sniperReloadTimer = Math.max(0, this.sniperReloadTimer - dt);
      if (this.sniperReloadTimer === 0) {
        gameStore.reloadSniperMag();
        this.emitSniperState(null);
      }
    }

    // Damped pitch recoil kick recovery
    this.sniperRecoilPitch = THREE.MathUtils.lerp(this.sniperRecoilPitch, 0, Math.min(1, dt * 11));
    this.sniperAimSmooth.lerp(this.pointerNorm, Math.min(1, dt * 9.5));

    // Smoothly perch camera above the rooftop sniper sandbag nest
    this.camera.position.lerp(this.sniperPerchCamPos, Math.min(1, dt * 10));

    // Base look (-20.4, 0.85, 1.45), tracking pointer (Note: facing -X means screen right = -Z!)
    const swayMult = this.sniperBreathHeld ? 0.15 : 1.0;
    const swayZ = Math.sin(this.sniperClock * 1.45) * 0.14 * swayMult;
    const swayY = Math.cos(this.sniperClock * 2.15) * 0.09 * swayMult;
    const recoilLookY = this.sniperRecoilPitch * 12.0;

    const lookX = THREE.MathUtils.clamp(-20.4 - this.sniperAimSmooth.y * 2.1, -24.5, -18.0);
    const lookY = THREE.MathUtils.clamp(0.85 + this.sniperAimSmooth.y * 1.45 + swayY + recoilLookY, -1.0, 2.6);
    const lookZ = THREE.MathUtils.clamp(1.45 - this.sniperAimSmooth.x * 5.6 + swayZ, -5.6, 8.4);

    this.sniperLookScratch.set(lookX, lookY, lookZ);
    this.camera.lookAt(this.sniperLookScratch);

    // Smooth dual-magnification FOV zoom (1.8x -> 20deg, 3.2x -> rifle.zoomMaxFov)
    const rt = gameStore.getRooftopStatus();
    const rifle = SNIPER_RIFLE_MAP[rt.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    const targetFov = this.sniperZoomLevel === 1 ? 20 : rifle.zoomMaxFov;
    this.sniperCurrentFov = THREE.MathUtils.lerp(this.sniperCurrentFov, targetFov, Math.min(1, dt * 11));
    if (Math.abs(this.camera.fov - this.sniperCurrentFov) > 0.01) {
      this.camera.fov = this.sniperCurrentFov;
      this.camera.updateProjectionMatrix();
    }

    // Pivot visible 3D rooftop rifle smoothly toward current crosshair aim ray
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.sniperGroundPlane, this.sniperAimWorldScratch)) {
      this.raycaster.ray.at(22, this.sniperAimWorldScratch);
    }
    this.safeHouse.setSniperAimPoint(this.sniperAimWorldScratch);

    // Keep live threat counters synced when targets respawn or waves spawn (~4Hz dirty-checked)
    if (now - this.lastSniperHudEmitTime >= 240) {
      const counts = this.safeHouse.getSniperThreatCounts();
      const sig = `${this.sniperMode ? 1 : 0}:${this.sniperZoomLevel}:${rt.sniperRifleId}:${rt.sniperMag}:${rt.sniperReserveAmmo}:${this.sniperReloadTimer > 0 ? 1 : 0}:${this.sniperBreathHeld ? 1 : 0}:${counts.zombies}:${counts.raiders}:${rt.totalSnipeKills}:${rt.totalHeadshots}`;
      if (sig !== this.lastSniperHudSig) {
        this.emitSniperState(null);
      }
    }
  }

  private applyRoomFocus(target: RoomId | 'overview'): void {
    if (this.activeScene !== 'SafeHouseScene') return;
    if (this.sniperMode) {
      this.exitSniperMode(true, true);
    }

    if (target === 'overview') {
      this.applyCameraMode('overview', false, true);
      return;
    }

    const room = ROOM_MAP[target];
    if (!room) return;

    if (isRooftopRoom(target)) {
      if (this.safeHouse.getActiveFloor() !== 'ground') {
        gameStore.setSafeHouseFloor('ground');
        this.safeHouse.setFloor('ground', false);
        gameEvents.emit('switch-floor', 'ground');
      }
      if (this.safeHouse.getActiveZone() !== 'rooftop') {
        this.safeHouse.setZone('rooftop', 'front');
      }
      this.temporaryFocusTarget = new THREE.Vector3(room.centerX, ROOFTOP_BOUNDS.deckY + 0.9, room.centerZ);
      this.temporaryFocusZoom = 0.56;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.56;
      this.targetPanOffset.set(0, 0, 0);
      this.forceShadowUpdate();
      return;
    }

    if (isOutdoorRoom(target)) {
      if (this.safeHouse.getActiveFloor() !== 'ground') {
        gameStore.setSafeHouseFloor('ground');
        this.safeHouse.setFloor('ground', false);
        gameEvents.emit('switch-floor', 'ground');
      }
      if (this.safeHouse.getActiveZone() !== 'yard') {
        this.safeHouse.setZone('yard', target === 'front_yard' ? 'front' : 'back');
      }
      this.temporaryFocusTarget = new THREE.Vector3(room.centerX, 0.9, room.centerZ);
      this.temporaryFocusZoom = 0.58;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.58;
      this.targetPanOffset.set(0, 0, 0);
      this.forceShadowUpdate();
      return;
    }

    if (room.floor !== this.safeHouse.getActiveFloor()) {
      gameStore.setSafeHouseFloor(room.floor);
      this.safeHouse.setFloor(room.floor, false);
      gameEvents.emit('switch-floor', room.floor);
    }

    if (room.floor === 'ground' && this.safeHouse.getActiveZone() !== 'interior') {
      this.safeHouse.setZone('interior', target === 'spa_bathroom' ? 'back' : 'front');
    }

    this.temporaryFocusTarget = new THREE.Vector3(room.centerX, room.elevation + 0.9, room.centerZ);
    this.temporaryFocusZoom = 0.54;
    this.targetLook.copy(this.temporaryFocusTarget);
    this.targetZoom = 0.54;
    this.targetPanOffset.set(0, 0, 0);
    this.forceShadowUpdate();
  }

  private applyHilltopTargetFocus(
    target:
      | 'spring_sluice'
      | 'cableway_landing'
      | 'b1_utility'
      | 'hotpot'
      | 'rooftop_solar'
      | 'rooftop_rain'
      | 'rooftop_conservatory'
      | 'rooftop_sniper'
  ): void {
    if (this.activeScene !== 'SafeHouseScene') return;
    if (this.sniperMode) {
      this.exitSniperMode(true, true);
    }

    if (target === 'b1_utility') {
      if (this.safeHouse.getActiveFloor() !== 'basement') {
        gameStore.setSafeHouseFloor('basement');
        this.safeHouse.setFloor('basement', false);
        gameEvents.emit('switch-floor', 'basement');
      }
      this.temporaryFocusTarget = new THREE.Vector3(6.6, 0.9, -2.6);
      this.temporaryFocusZoom = 0.54;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.54;
      this.targetPanOffset.set(0, 0, 0);
      this.forceShadowUpdate();
      return;
    }

    if (this.safeHouse.getActiveFloor() !== 'ground') {
      gameStore.setSafeHouseFloor('ground');
      this.safeHouse.setFloor('ground', false);
      gameEvents.emit('switch-floor', 'ground');
    }

    if (
      target === 'rooftop_solar' ||
      target === 'rooftop_rain' ||
      target === 'rooftop_conservatory' ||
      target === 'rooftop_sniper'
    ) {
      if (this.safeHouse.getActiveZone() !== 'rooftop') {
        this.safeHouse.setZone('rooftop', 'front');
      }
      if (target === 'rooftop_solar') {
        this.temporaryFocusTarget = new THREE.Vector3(ROOFTOP_BOUNDS.solarPos.x, ROOFTOP_BOUNDS.deckY + 0.85, -0.55);
        this.temporaryFocusZoom = 0.5;
      } else if (target === 'rooftop_rain') {
        this.temporaryFocusTarget = new THREE.Vector3(
          ROOFTOP_BOUNDS.rainPos.x,
          ROOFTOP_BOUNDS.deckY + 1.15,
          ROOFTOP_BOUNDS.rainPos.z
        );
        this.temporaryFocusZoom = 0.48;
      } else if (target === 'rooftop_conservatory') {
        this.temporaryFocusTarget = new THREE.Vector3(7.1, ROOFTOP_BOUNDS.deckY + 1.0, 2.1);
        this.temporaryFocusZoom = 0.5;
      } else {
        this.temporaryFocusTarget = new THREE.Vector3(
          ROOFTOP_BOUNDS.sniperPerchPos.x,
          ROOFTOP_BOUNDS.deckY + 0.95,
          ROOFTOP_BOUNDS.sniperPerchPos.z
        );
        this.temporaryFocusZoom = 0.48;
      }
    } else if (target === 'hotpot') {
      if (this.safeHouse.getActiveZone() !== 'interior') {
        this.safeHouse.setZone('interior', 'front');
      }
      this.temporaryFocusTarget = new THREE.Vector3(-1.5, 0.9, 2.4);
      this.temporaryFocusZoom = 0.52;
    } else if (target === 'spring_sluice') {
      if (this.safeHouse.getActiveZone() !== 'yard') {
        this.safeHouse.setZone('yard', 'back');
      }
      this.temporaryFocusTarget = new THREE.Vector3(15.5, 0.8, -4.6);
      this.temporaryFocusZoom = 0.54;
    } else {
      if (this.safeHouse.getActiveZone() !== 'yard') {
        this.safeHouse.setZone('yard', 'front');
      }
      this.temporaryFocusTarget = new THREE.Vector3(-15.15, 0.9, -5.58);
      this.temporaryFocusZoom = 0.54;
    }

    this.targetLook.copy(this.temporaryFocusTarget);
    this.targetZoom = this.temporaryFocusZoom;
    this.targetPanOffset.set(0, 0, 0);
    this.forceShadowUpdate();
  }

  private applyDistrictShopFocus(target: DistrictLocationId | 'overview'): void {
    if (this.activeScene !== 'DistrictScene') return;

    if (target === 'overview') {
      this.applyCameraMode('overview', false, true);
      return;
    }

    if (target === 'street') {
      this.applyCameraMode('follow', true, true);
      return;
    }

    if (target === 'home_gate') {
      this.temporaryFocusTarget = new THREE.Vector3(HOME_GATE_POS.x, 0.9, HOME_GATE_POS.z);
      this.temporaryFocusZoom = 0.58;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.58;
      this.targetPanOffset.set(0, 0, 0);
      return;
    }

    if (target === 'plaza') {
      this.temporaryFocusTarget = new THREE.Vector3(21.4, 0.95, 10.8);
      this.temporaryFocusZoom = 0.56;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.56;
      this.targetPanOffset.set(0, 0, 0);
      return;
    }

    const shop = SHOP_MAP[target];
    if (!shop) return;

    const focusZ = shop.facing === 'south' ? shop.centerZ + 0.5 : shop.centerZ - 0.5;
    this.temporaryFocusTarget = new THREE.Vector3(shop.centerX, 1.0, focusZ);
    this.temporaryFocusZoom = 0.54;
    this.targetLook.copy(this.temporaryFocusTarget);
    this.targetZoom = 0.54;
    this.targetPanOffset.set(0, 0, 0);
  }

  private applyFloorPan(dx: number, dy: number): void {
    const forward = this.scratchForward;
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) {
      forward.set(0, 0, -1);
    } else {
      forward.normalize();
    }
    const right = this.scratchRight.crossVectors(forward, UP_VEC).normalize();

    const h = Math.max(300, this.viewportHeight);
    const panScale = (this.lastCameraRadius * 0.56) / h;

    this.targetPanOffset.addScaledVector(right, -dx * panScale);
    this.targetPanOffset.addScaledVector(forward, dy * panScale);

    const isHome = this.activeScene === 'SafeHouseScene';
    const isGroundHome = isHome && this.safeHouse.getActiveFloor() === 'ground';
    const minX = isHome ? (isGroundHome ? -46.0 : -14.8) : -32.0;
    const maxX = isHome ? (isGroundHome ? 22.0 : 12.2) : 26.5;
    const minZ = isHome ? (isGroundHome ? -22.0 : -7.2) : -18.0;
    const maxZ = isHome ? (isGroundHome ? 14.5 : 6.8) : 16.8;

    const clampedX = THREE.MathUtils.clamp(this.targetLook.x + this.targetPanOffset.x, minX, maxX);
    const clampedZ = THREE.MathUtils.clamp(this.targetLook.z + this.targetPanOffset.z, minZ, maxZ);
    this.targetPanOffset.x = clampedX - this.targetLook.x;
    this.targetPanOffset.z = clampedZ - this.targetLook.z;
    this.targetPanOffset.y = 0;
  }

  private resetCameraFov(): void {
    if (this.camera.fov !== BASE_CAMERA_FOV) {
      this.camera.fov = BASE_CAMERA_FOV;
      this.camera.updateProjectionMatrix();
    }
  }

  private switchScene(target: SceneKey, immediate = false): void {
    const normalized = normalizeSceneKey(target);
    if (this.sniperMode) {
      this.exitSniperMode(true, true);
    }

    if (immediate) {
      this.transitionFlight = null;
      this.isTransitioning = false;
      this.resetCameraFov();
      this.commitSceneSwitch(normalized, true);
      return;
    }

    if (normalized === this.activeScene || this.isTransitioning) return;

    this.isTransitioning = true;
    this.isPanning = false;
    this.panPointerId = null;
    this.renderer.domElement.style.cursor = 'default';

    const direction: 'downhill' | 'uphill' = normalized === 'DistrictScene' ? 'downhill' : 'uphill';
    const label =
      direction === 'downhill' ? '沿盘山峡谷下山进镇...' : '沿盘山道攀登 · 返回山顶安全屋...';
    const weather = gameStore.getWeatherVisualMode();

    gameEvents.emit('scene-transition', {
      to: normalized,
      label,
      direction,
      durationMs: 1180,
      weather,
    });
    sfx.playMountainTravel(direction);
    this.clearWorldLabels();

    const startPos = this.camera.position.clone();
    const startLook = this.currentLook.clone().add(this.currentPanOffset);
    const outPos =
      direction === 'downhill'
        ? new THREE.Vector3(-45.5, 4.5, 13.5)
        : new THREE.Vector3(-15.0, 16.2, 9.0);
    const outLook =
      direction === 'downhill'
        ? new THREE.Vector3(-38.5, -12.8, -11.5)
        : new THREE.Vector3(-24.8, 11.2, -8.5);

    this.transitionFlight = {
      target: normalized,
      direction,
      startedAt: performance.now(),
      elapsed: 0,
      phase1Dur: 0.56,
      phase2Dur: 0.62,
      committed: false,
      startPos,
      startLook,
      outPos,
      outLook,
      inStartPos: new THREE.Vector3(),
      inStartLook: new THREE.Vector3(),
      endPos: new THREE.Vector3(),
      endLook: new THREE.Vector3(),
    };
  }

  private commitSceneSwitch(normalized: ActiveScene, snapCameraPose = true): void {
    const returningFromDistrict = this.activeScene === 'DistrictScene' && normalized === 'SafeHouseScene';
    if (returningFromDistrict) {
      // Auto-recover any uncollected dropped packs so leaving town NEVER permanently loses items!
      this.district.recoverRemainingDroppedPacks();
    }

    this.activeScene = normalized;
    gameStore.setScene(normalized);
    this.clearWorldLabels();
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.lastCombatHudSig = '';

    if (normalized === 'SafeHouseScene') {
      this.cameraMode = gameStore.getState().cameraMode;
      if (returningFromDistrict) {
        // Returning home from commercial street ALWAYS lands in the Front Yard facing the enclosed Safe House!
        this.safeHouse.enterFrontYardOnReturn();
      }
      this.safeHouse.resetContextHint();
      this.safeHouse.syncWithStore();
      this.snapCameraForSafeHouse();
      if (this.renderPass) {
        this.renderPass.scene = this.safeHouse.scene;
      }

      this.suppressCameraModeEvent = true;
      gameEvents.emit('camera-mode', this.cameraMode);
      this.suppressCameraModeEvent = false;
      gameEvents.emit('safehouse-zone-changed', returningFromDistrict ? 'yard' : this.safeHouse.getActiveZone());
      gameEvents.emit(
        'current-room-changed',
        returningFromDistrict ? 'front_yard' : this.safeHouse.getPlayerFocusState().roomId
      );
      // Do NOT force-open freezer_1 inspector on return home; keep full 3D diorama clean until player clicks a shelf/chip!
    } else {
      if (this.safeHouse.decorRenderer.isDecorMode()) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      gameEvents.emit('close-inspector');
      this.cameraMode = gameStore.getState().cameraMode;
      this.district.rebuild();
      this.district.resetContextHint();
      this.snapCameraForDistrict();
      if (this.renderPass) {
        this.renderPass.scene = this.district.scene;
      }

      this.suppressCameraModeEvent = true;
      gameEvents.emit('camera-mode', this.cameraMode);
      this.suppressCameraModeEvent = false;
      gameEvents.emit('district-location-changed', this.district.getPlayerFocusState().locationId);
    }

    this.handleResize();
    if (snapCameraPose) {
      this.updateCameraRig(1);
    }
    this.forceShadowUpdate();
  }

  private stepTransitionFlight(now: number, dt: number): boolean {
    const flight = this.transitionFlight;
    if (!flight) return false;

    flight.elapsed = Math.max(flight.elapsed + dt, (now - flight.startedAt) / 1000);

    // Midpoint scene swap under full frosted pastel mist cover
    if (!flight.committed && flight.elapsed >= flight.phase1Dur) {
      flight.committed = true;
      this.commitSceneSwitch(flight.target, false);

      if (flight.direction === 'downhill') {
        flight.inStartPos.set(-24.0, 14.8, -2.5);
        flight.inStartLook.set(-11.5, 0.9, 3.9);
      } else {
        flight.inStartPos.set(-37.5, 5.8, 16.0);
        flight.inStartLook.set(-16.2, 0.6, 2.0);
      }

      this.smoothPointer.copy(this.pointerNorm);
      this.lastCameraRadius = this.computeRigPose(
        this.currentLook,
        this.currentPanOffset,
        this.currentZoom,
        this.smoothPointer,
        flight.endPos,
        flight.endLook
      );
    }

    // Keep ambient animations (waterfalls, cable car, weather, chimney smoke) alive during the swoop
    if (this.activeScene === 'SafeHouseScene') {
      this.safeHouse.update(dt, {
        moveX: 0,
        moveZ: 0,
        interactPressed: false,
        stockAllPressed: false,
        repairDoorPressed: false,
      });
    } else {
      this.district.update(dt, {
        moveX: 0,
        moveZ: 0,
        interactPressed: false,
        alarmPressed: false,
        batPressed: false,
        blockPressed: false,
      });
    }

    if (!flight.committed) {
      // Phase 1: Accelerating dive down canyon or climb toward hilltop peak
      const p = Math.min(1, flight.elapsed / flight.phase1Dur);
      const ease = p * p;
      this.camera.position.lerpVectors(flight.startPos, flight.outPos, ease);
      this.scratchFlightLook.lerpVectors(flight.startLook, flight.outLook, ease);
      this.camera.lookAt(this.scratchFlightLook);

      const nextFov = THREE.MathUtils.lerp(BASE_CAMERA_FOV, FLIGHT_PEAK_FOV, ease);
      if (Math.abs(this.camera.fov - nextFov) > 0.001) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      return false;
    }

    // Phase 2: Smooth easeOutCubic arrival swoop into the destination rest pose
    const p = Math.min(1, (flight.elapsed - flight.phase1Dur) / flight.phase2Dur);
    this.smoothPointer.lerp(this.pointerNorm, Math.min(1, dt * 5.0));
    this.lastCameraRadius = this.computeRigPose(
      this.currentLook,
      this.currentPanOffset,
      this.currentZoom,
      this.smoothPointer,
      flight.endPos,
      flight.endLook
    );

    if (p >= 1) {
      this.transitionFlight = null;
      this.isTransitioning = false;
      this.resetCameraFov();
      this.updateCameraRig(1);
      this.forceShadowUpdate();
      return true;
    }

    const ease = 1 - Math.pow(1 - p, 3);
    this.camera.position.lerpVectors(flight.inStartPos, flight.endPos, ease);
    this.scratchFlightLook.lerpVectors(flight.inStartLook, flight.endLook, ease);
    this.camera.lookAt(this.scratchFlightLook);

    const nextFov = THREE.MathUtils.lerp(FLIGHT_PEAK_FOV, BASE_CAMERA_FOV, ease);
    if (Math.abs(this.camera.fov - nextFov) > 0.001) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    return false;
  }

  private raycastActive(): THREE.Intersection[] {
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);
    const list =
      this.activeScene === 'SafeHouseScene'
        ? this.safeHouse.getInteractiveMeshes()
        : this.district.getInteractiveMeshes();
    return this.raycaster.intersectObjects(list, false);
  }

  private handleResize(): void {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.viewportWidth = w;
    this.viewportHeight = h;
    const preset = QUALITY_PRESETS[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxDpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer && (w !== this.composerWidth || h !== this.composerHeight || dpr !== this.composerDpr)) {
      if (dpr !== this.composerDpr) {
        this.composer.setPixelRatio(dpr);
      }
      this.composer.setSize(w, h);
      // CRITICAL: composer.setSize() resets every pass to full resolution; restore half-res bloom right after!
      this.setBloomHalfSize(w, h);
      this.composerWidth = w;
      this.composerHeight = h;
      this.composerDpr = dpr;
    }
  }

  private computeRigPose(
    lookBase: THREE.Vector3,
    panOffset: THREE.Vector3,
    zoom: number,
    pointer: THREE.Vector2,
    outPos: THREE.Vector3,
    outLook: THREE.Vector3
  ): number {
    const aspect = Math.max(0.75, this.camera.aspect || 1.38);
    const isHome = this.activeScene === 'SafeHouseScene';
    const refAspect = isHome ? 1.46 : 1.52;
    const aspectScale = aspect < refAspect ? refAspect / aspect : 1.0;

    const activeFloor = this.safeHouse.getActiveFloor();
    // Keep Follow-Cam close-up 100% crisp & tight while giving Overview full diagonal mountain-to-town vista framing!
    const followBaseRadius = isHome ? (activeFloor === 'ground' ? 39.0 : 36.5) : 45.0;
    const overviewBaseRadius = isHome ? (activeFloor === 'ground' ? 88.0 : 36.5) : 90.0;
    const overviewBlend = THREE.MathUtils.smoothstep(zoom, 0.82, 0.98);
    const effectiveBaseRadius = THREE.MathUtils.lerp(followBaseRadius, overviewBaseRadius, overviewBlend);
    const overviewRadius = effectiveBaseRadius * aspectScale;
    const radius = overviewRadius * zoom;

    // Safe House: front-left isometric view revealing exterior street + armored door + 1F/2F/B1 rooms + canyon vista
    // Commercial Street: subtle front-right 3/4 view revealing east-facing Home Gate facade + 7 storefronts + towering hilltop vista!
    const baseAzimuth = isHome ? -Math.PI * 0.14 : Math.PI * 0.09;
    const baseElevation = isHome
      ? THREE.MathUtils.lerp(0.63, 0.52, overviewBlend)
      : THREE.MathUtils.lerp(0.66, 0.46, overviewBlend);

    const parallaxDamp = 0.62 + 0.38 * Math.min(1, zoom);
    const az = baseAzimuth + pointer.x * 0.095 * parallaxDamp;
    const el = baseElevation - pointer.y * 0.048 * parallaxDamp;

    outLook.copy(lookBase).add(panOffset);
    const horiz = Math.cos(el) * radius;
    outPos.set(
      outLook.x + Math.sin(az) * horiz,
      outLook.y + Math.sin(el) * radius,
      outLook.z + Math.cos(az) * horiz
    );
    return radius;
  }

  private updateCameraRig(lerpFactor: number): void {
    const t = Math.min(1, lerpFactor);
    this.smoothPointer.lerp(this.pointerNorm, t);
    this.currentLook.lerp(this.targetLook, t);
    this.currentPanOffset.lerp(this.targetPanOffset, Math.min(1, t * 1.45));
    this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, this.targetZoom, t);

    this.lastCameraRadius = this.computeRigPose(
      this.currentLook,
      this.currentPanOffset,
      this.currentZoom,
      this.smoothPointer,
      this.scratchRestPos,
      this.scratchLookTarget
    );
    this.camera.position.copy(this.scratchRestPos);
    this.camera.lookAt(this.scratchLookTarget);
  }

  private computeScreenAlignedMovement(): { moveX: number; moveZ: number } {
    if (this.isTransitioning || this.isModalLocked || this.sniperMode) return { moveX: 0, moveZ: 0 };

    let sx = 0;
    let sy = 0;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) sx -= 1;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) sx += 1;
    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) sy += 1;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) sy -= 1;

    if (sx === 0 && sy === 0) return { moveX: 0, moveZ: 0 };

    const forward = this.scratchForward;
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    const right = this.scratchRight.crossVectors(forward, UP_VEC).normalize();
    const move = this.scratchMove.set(0, 0, 0).addScaledVector(right, sx).addScaledVector(forward, sy);
    if (move.lengthSq() > 0) move.normalize();
    return { moveX: move.x, moveZ: move.z };
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.projVec.copy(worldPos).project(this.camera);
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.viewportWidth,
      y: (-this.projVec.y * 0.5 + 0.5) * this.viewportHeight,
      visible: this.projVec.z < 1,
    };
  }

  private clearWorldLabels(): void {
    for (const rec of this.labelElements.values()) rec.el.remove();
    this.labelElements.clear();
  }

  private syncWorldLabels(defs: WorldLabelDef[]): void {
    const activeIds = this.activeLabelIds;
    activeIds.clear();

    const candidates = this.labelCandidatesScratch;
    candidates.length = 0;

    const isOverview = this.cameraMode === 'overview';
    const vw = this.viewportWidth;
    const vh = this.viewportHeight;
    const halfW = vw * 0.5;
    const halfH = vh * 0.5;

    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      activeIds.add(def.id);

      const priority = def.priority ?? 50;
      const displayText = isOverview && priority < 75 && def.compactText ? def.compactText : def.text;
      const clickClass = def.clickable && !def.className?.includes('is-clickable') ? ' is-clickable' : '';
      const nextClass = `${def.className ? `world-chip ${def.className}` : 'world-chip'}${clickClass}`;

      let rec = this.labelElements.get(def.id);
      if (!rec) {
        const el = document.createElement('div');
        el.className = nextClass;
        el.textContent = displayText;
        el.dataset.chipId = def.id;
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.willChange = 'transform';
        this.labelsLayer.appendChild(el);
        rec = { el, className: nextClass, text: displayText, visible: true, x: NaN, y: NaN };
        this.labelElements.set(def.id, rec);
      } else {
        if (rec.className !== nextClass) {
          rec.className = nextClass;
          rec.el.className = nextClass;
        }
        if (rec.text !== displayText) {
          rec.text = displayText;
          rec.el.textContent = displayText;
        }
      }

      const pt = this.projectToScreen(def.position);
      const inViewBand = pt.visible && pt.x >= -80 && pt.x <= vw + 80 && pt.y >= -40 && pt.y <= vh + 60;
      if (!inViewBand) {
        if (rec.visible) {
          rec.visible = false;
          rec.el.style.display = 'none';
        }
        continue;
      }

      const isCompactDecorPin =
        Boolean(def.className?.includes('is-decor-pin')) && !Boolean(def.className?.includes('is-selected'));
      const estW = isCompactDecorPin ? 24 : estimateChipWidth(displayText);
      const estH = isCompactDecorPin ? 24 : 26;

      // Safe screen clamp bounds (protecting #top-hud + #room-nav-bar + #synergy-strip at top, #bottom-bar at bottom, & left/right edges!)
      // Note: .world-chip uses translate(-50%, -100%), so anchor (x, y) is bottom-center -> top edge = y - estH, bottom edge = y.
      const minAnchorY = 114 + estH;
      const maxAnchorY = Math.max(minAnchorY, vh - 66);
      const minX = estW * 0.5 + 10;
      const maxX = Math.max(minX, vw - estW * 0.5 - 10);

      const clampedX = Math.min(maxX, Math.max(minX, pt.x));
      const clampedY = Math.min(maxAnchorY, Math.max(minAnchorY, pt.y));
      const distCenter = Math.hypot(clampedX - halfW, clampedY - halfH);

      candidates.push({
        def,
        rec,
        priority,
        displayText,
        estW,
        estH,
        baseX: clampedX,
        baseY: clampedY,
        distCenter,
        order: i,
      });
    }

    // Sort visible chips descending by priority, with jitter-resistant proximity-to-center & Y tie-breakers
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const dDiff = Math.round(a.distCenter / 12) - Math.round(b.distCenter / 12);
      if (dDiff !== 0) return dDiff;
      const yDiff = Math.round(a.baseY / 8) - Math.round(b.baseY / 8);
      if (yDiff !== 0) return yDiff;
      return a.order - b.order;
    });

    const placed = this.placedRectsScratch;
    placed.length = 0;

    const GAP = 4;
    const verticalOffsets = [0, -30, 30, -60, 60];

    const hasCollision = (left: number, right: number, top: number, bottom: number): boolean => {
      for (let j = 0; j < placed.length; j++) {
        const r = placed[j];
        if (!(right + GAP <= r.left || r.right + GAP <= left || bottom + GAP <= r.top || r.bottom + GAP <= top)) {
          return true;
        }
      }
      return false;
    };

    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const halfChipW = cand.estW * 0.5;
      const minAnchorY = 114 + cand.estH;
      const maxAnchorY = Math.max(minAnchorY, vh - 66);
      const minX = halfChipW + 10;
      const maxX = Math.max(minX, vw - halfChipW - 10);

      let chosenX = cand.baseX;
      let chosenY = cand.baseY;
      let foundFreeSlot = false;

      // Primary vertical nudge sweep (0, -30, +30, -60, +60 px) clamped inside safe viewport band
      for (let k = 0; k < verticalOffsets.length; k++) {
        const tryY = Math.min(maxAnchorY, Math.max(minAnchorY, cand.baseY + verticalOffsets[k]));
        const left = cand.baseX - halfChipW;
        const right = cand.baseX + halfChipW;
        const top = tryY - cand.estH;
        const bottom = tryY;
        if (!hasCollision(left, right, top, bottom)) {
          chosenX = cand.baseX;
          chosenY = tryY;
          foundFreeSlot = true;
          break;
        }
      }

      // If still overlapping: hide low-priority background chips (< 62) cleanly; keep urgent chips (>= 62) with extra nudges!
      if (!foundFreeSlot) {
        if (cand.priority < 62) {
          if (cand.rec.visible) {
            cand.rec.visible = false;
            cand.rec.el.style.display = 'none';
          }
          continue;
        }

        const shiftX = Math.min(96, halfChipW + 24);
        const fallbackSlots: Array<[number, number]> = [
          [0, 90],
          [0, -90],
          [shiftX, 0],
          [-shiftX, 0],
          [shiftX, -30],
          [-shiftX, -30],
          [shiftX, 30],
          [-shiftX, 30],
        ];
        for (let k = 0; k < fallbackSlots.length; k++) {
          const [dx, dy] = fallbackSlots[k];
          const tryX = Math.min(maxX, Math.max(minX, cand.baseX + dx));
          const tryY = Math.min(maxAnchorY, Math.max(minAnchorY, cand.baseY + dy));
          const left = tryX - halfChipW;
          const right = tryX + halfChipW;
          const top = tryY - cand.estH;
          const bottom = tryY;
          if (!hasCollision(left, right, top, bottom)) {
            chosenX = tryX;
            chosenY = tryY;
            foundFreeSlot = true;
            break;
          }
        }
      }

      placed.push({
        left: chosenX - halfChipW,
        right: chosenX + halfChipW,
        top: chosenY - cand.estH,
        bottom: chosenY,
      });

      if (!cand.rec.visible) {
        cand.rec.visible = true;
        cand.rec.el.style.display = '';
      }
      const rx = Math.round(chosenX * 2) * 0.5;
      const ry = Math.round(chosenY * 2) * 0.5;
      if (cand.rec.x !== rx || cand.rec.y !== ry) {
        cand.rec.x = rx;
        cand.rec.y = ry;
        cand.rec.el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
      }
    }

    for (const [id, rec] of this.labelElements.entries()) {
      if (!activeIds.has(id)) {
        rec.el.remove();
        this.labelElements.delete(id);
      }
    }
  }

  private spawnFloatingWorldMessage(worldPos: THREE.Vector3, text: string, color = '#ffeb99'): void {
    const pt = this.projectToScreen(worldPos);
    if (!pt.visible) return;
    const el = document.createElement('div');
    el.className = 'world-float-msg';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${pt.x.toFixed(1)}px`;
    el.style.top = `${pt.y.toFixed(1)}px`;
    this.labelsLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1180);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const rawFrameMs = Math.min(250, Math.max(0.1, now - this.lastTime));
    const dt = Math.min(0.05, rawFrameMs / 1000);
    this.lastTime = now;

    const inputAllowed = !this.isTransitioning && !this.isModalLocked;
    const { moveX, moveZ } = this.computeScreenAlignedMovement();
    const interactPressed = inputAllowed && this.queuedPress.has('e');
    const stockAllPressed = inputAllowed && this.queuedPress.has('r');
    const alarmPressed = inputAllowed && this.queuedPress.has('q');
    const batPressed = inputAllowed && this.queuedPress.has('f');
    const blockPressed = inputAllowed && this.queuedPress.has('space');
    this.queuedPress.clear();

    if (this.transitionFlight) {
      const flightCompleted = this.stepTransitionFlight(now, dt);
      if (flightCompleted) {
        if (this.activeScene === 'SafeHouseScene') {
          this.syncWorldLabels(this.safeHouse.getWorldLabels());
        } else {
          this.syncWorldLabels(this.district.getWorldLabels());
        }
      }
    } else if (this.activeScene === 'SafeHouseScene') {
      if (this.sniperMode) {
        // Keep outdoor enemies, animations & ballistics 100% live while suppressing walking & world chips!
        this.safeHouse.update(dt, {
          moveX: 0,
          moveZ: 0,
          interactPressed: false,
          stockAllPressed: false,
          repairDoorPressed: false,
        });
        this.updateSniperRig(dt, now);
      } else {
        this.safeHouse.update(dt, {
          moveX,
          moveZ,
          interactPressed,
          stockAllPressed,
          repairDoorPressed: batPressed,
        });

        // Room-aware Follow Camera & smooth WASD pan recovery
        if (this.cameraMode === 'follow') {
          if (moveX !== 0 || moveZ !== 0) {
            this.temporaryFocusTarget = null;
            this.temporaryFocusZoom = null;
            this.targetPanOffset.lerp(ZERO_VEC, Math.min(1, dt * 4.5));
          }

          if (this.temporaryFocusTarget) {
            this.targetLook.copy(this.temporaryFocusTarget);
            this.targetZoom = this.temporaryFocusZoom ?? this.followZoom;
          } else {
            this.targetLook.copy(this.computeSafeHouseFollowLook());
            this.targetZoom = this.followZoom;
          }
        } else if (!this.temporaryFocusTarget) {
          this.targetLook.copy(this.getOverviewLookForSafeHouse());
        }

        this.updateCameraRig(Math.min(1, dt * 6.5));
        this.syncWorldLabels(this.safeHouse.getWorldLabels());
      }
    } else {
      this.district.update(dt, { moveX, moveZ, interactPressed, alarmPressed, batPressed, blockPressed });

      // Throttled combat HUD skill cooldown & shield/drop state broadcast (~15Hz or instant on state flip)
      const combatState = this.district.getCombatHudState();
      const combatSig = `${Math.round(combatState.attackCdRatio * 20)}:${Math.round(combatState.blockCdRatio * 20)}:${combatState.blocking ? 1 : 0}:${Math.round(combatState.alarmCdRatio * 20)}:${combatState.nearbyDroppedCount}`;
      if (combatSig !== this.lastCombatHudSig && (now - this.lastCombatHudEmitTime >= 60 || combatState.blocking)) {
        this.lastCombatHudSig = combatSig;
        this.lastCombatHudEmitTime = now;
        gameEvents.emit('combat-hud-state', combatState);
      }

      // Shop-aware Follow Camera & Street Overview in DistrictScene!
      if (this.cameraMode === 'follow') {
        if (moveX !== 0 || moveZ !== 0) {
          this.temporaryFocusTarget = null;
          this.temporaryFocusZoom = null;
          this.targetPanOffset.lerp(ZERO_VEC, Math.min(1, dt * 4.5));
        }

        const { look, defaultZoom, activeShop } = this.computeDistrictFollowTarget();
        if (activeShop !== this.lastDistrictActiveShop) {
          this.lastDistrictActiveShop = activeShop;
          this.districtFollowZoomOverride = null;
        }

        if (this.temporaryFocusTarget) {
          this.targetLook.copy(this.temporaryFocusTarget);
          this.targetZoom = this.temporaryFocusZoom ?? defaultZoom;
        } else {
          this.targetLook.copy(look);
          this.targetZoom = this.districtFollowZoomOverride ?? defaultZoom;
        }
      } else if (!this.temporaryFocusTarget) {
        this.targetLook.copy(DISTRICT_OVERVIEW_LOOK);
      }

      this.updateCameraRig(Math.min(1, dt * 6.5));
      this.syncWorldLabels(this.district.getWorldLabels());
    }

    // Throttled shadow map updates for dramatic GPU savings across Low/Balanced/Ultra presets!
    this.frameCounter++;
    if (this.frameCounter % this.shadowInterval === 0) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    const activeSceneObj = this.getActiveSceneObject();
    this.renderer.info.reset();
    if (this.useBloom && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(activeSceneObj, this.camera);
    }

    this.perfAccumMs += rawFrameMs;
    this.perfFrameCount++;
    const sampleIntervalMs = this.perfHudEnabled ? 350 : 480;
    if (now - this.lastPerfEmitTime >= sampleIntervalMs && this.perfFrameCount > 0) {
      const avgFrameMs = this.perfAccumMs / this.perfFrameCount;
      const fps = Math.max(1, Math.round(1000 / Math.max(1, avgFrameMs)));
      const calls = this.renderer.info.render.calls;
      const triangles = this.renderer.info.render.triangles;
      const geometries = this.renderer.info.memory.geometries;
      const textures = this.renderer.info.memory.textures;
      const activeLights = this.countActivePointLights(activeSceneObj);

      (window as PerfSnapshotWindow).__PERF_SNAPSHOT__ = Object.freeze({
        fps,
        frameMs: Number(avgFrameMs.toFixed(2)),
        calls,
        triangles,
        activeLights,
        geometries,
        textures,
        quality: this.quality,
        scene: this.activeScene,
        floor: this.safeHouse.getActiveFloor(),
        zone: this.safeHouse.getActiveZone(),
      });

      if (this.perfHudEnabled) {
        gameEvents.emit('perf-stats', {
          fps,
          frameMs: avgFrameMs,
          calls,
          triangles,
          geometries,
          textures,
          activePointLights: activeLights,
          quality: this.quality,
        });
      }
      this.perfAccumMs = 0;
      this.perfFrameCount = 0;
      this.lastPerfEmitTime = now;
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.transitionFlight = null;
    this.isTransitioning = false;
    this.exitSniperMode(false);
    this.resetCameraFov();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.labelsLayer.removeEventListener('click', this.onLabelLayerClick);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('keydown', this.onWindowKeyDown);
    window.removeEventListener('keyup', this.onWindowKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;

    this.clearWorldLabels();
    this.labelCandidatesScratch.length = 0;
    this.placedRectsScratch.length = 0;
    this.safeHouse.dispose();
    this.district.dispose();
    this.disposeComposer();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    delete (window as PerfSnapshotWindow).__PERF_SNAPSHOT__;
  }
}
