import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { DECOR_SLOTS, DECOR_SLOT_MAP } from '../data/decorations';
import { ROOM_MAP, type RoomId, type SafeHouseFloor } from '../data/rooms';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type CameraMode, type SceneKey } from '../state/gameStore';
import { renderAllItemThumbnails } from './itemThumbnails';
import { SafeHouseDiorama, type WorldLabelDef } from './SafeHouseDiorama';
import { SupermarketDiorama } from './SupermarketDiorama';

const GROUND_OVERVIEW_LOOK = new THREE.Vector3(-0.8, 0.9, 0.1);
const BASEMENT_OVERVIEW_LOOK = new THREE.Vector3(0.0, 0.7, 0.1);
const MARKET_OVERVIEW_LOOK = new THREE.Vector3(1.1, 0.55, 0.05);
const ZERO_VEC = new THREE.Vector3(0, 0, 0);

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
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;

  private safeHouse: SafeHouseDiorama;
  private supermarket: SupermarketDiorama;
  private activeScene: SceneKey = 'SafeHouseScene';

  // Glasses-free 3D parallax + room-aware follow camera + overview + wheel zoom + drag pan rig
  private cameraMode: CameraMode = 'follow';
  private followZoom = 0.56;
  private temporaryFocusTarget: THREE.Vector3 | null = null;
  private temporaryFocusZoom: number | null = null;
  private suppressCameraModeEvent = false;

  private pointerNorm = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private mouseNDC = new THREE.Vector2(0, 0);

  private targetLook = GROUND_OVERVIEW_LOOK.clone();
  private currentLook = GROUND_OVERVIEW_LOOK.clone();
  private targetZoom = 0.56;
  private currentZoom = 0.56;
  private targetPanOffset = new THREE.Vector3(0, 0, 0);
  private currentPanOffset = new THREE.Vector3(0, 0, 0);
  private lastCameraRadius = 22.0;

  private isPanning = false;
  private panPointerId: number | null = null;
  private lastPanX = 0;
  private lastPanY = 0;

  private keysDown = new Set<string>();
  private queuedPress = new Set<string>();
  private labelElements = new Map<string, HTMLElement>();
  private lastTime = performance.now();

  constructor(container: HTMLElement, labelsLayer: HTMLElement) {
    this.container = container;
    this.labelsLayer = labelsLayer;

    // 1. Pre-render 144x144 studio-lit transparent 3D thumbnails for all items & decorations
    renderAllItemThumbnails();

    // 2. Setup crisp WebGL renderer with cinematic tone mapping & soft shadows
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(this.renderer.domElement);

    // 3. Low-FOV isometric perspective camera for genuine glasses-free 3D depth!
    this.camera = new THREE.PerspectiveCamera(28, w / h, 0.5, 140);

    // 4. Build both glowing 3D dioramas
    this.safeHouse = new SafeHouseDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));
    this.supermarket = new SupermarketDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));

    // Initialize camera state from persisted gameStore cameraMode (defaults to 'follow' for crisp room close-up!)
    this.cameraMode = gameStore.getState().cameraMode;
    this.snapCameraForSafeHouse();
    this.updateCameraRig(1);

    // 5. Setup UnrealBloomPass post-processing pipeline
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.safeHouse.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.62, 0.85);
    const outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    this.bindEvents();
    gameStore.setScene('SafeHouseScene');
    gameEvents.emit('textures-ready');
    this.animate();
  }

  private computeFollowLookTarget(): THREE.Vector3 {
    const focus = this.safeHouse.getPlayerFocusState();
    const room = focus.roomId ? ROOM_MAP[focus.roomId] : undefined;
    if (room) {
      return new THREE.Vector3(
        focus.position.x * 0.7 + room.centerX * 0.3,
        focus.position.y + 0.85,
        focus.position.z * 0.7 + room.centerZ * 0.3
      );
    }
    return new THREE.Vector3(focus.position.x, focus.position.y + 0.85, focus.position.z);
  }

  private getOverviewLookForActiveFloor(): THREE.Vector3 {
    return this.safeHouse.getActiveFloor() === 'ground' ? GROUND_OVERVIEW_LOOK : BASEMENT_OVERVIEW_LOOK;
  }

  private snapCameraForSafeHouse(): void {
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);

    if (this.cameraMode === 'follow') {
      const look = this.computeFollowLookTarget();
      this.targetLook.copy(look);
      this.currentLook.copy(look);
      this.targetZoom = this.followZoom;
      this.currentZoom = this.followZoom;
    } else {
      const overview = this.getOverviewLookForActiveFloor();
      this.targetLook.copy(overview);
      this.currentLook.copy(overview);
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
      if (resetFollowZoom) this.followZoom = 0.56;
      this.targetZoom = this.followZoom;
      if (this.activeScene === 'SafeHouseScene') {
        this.targetLook.copy(this.computeFollowLookTarget());
      }
    } else {
      this.targetZoom = 1.0;
      if (this.activeScene === 'SafeHouseScene') {
        this.targetLook.copy(this.getOverviewLookForActiveFloor());
      }
    }

    if (emitEvent) {
      this.suppressCameraModeEvent = true;
      gameEvents.emit('camera-mode', mode);
      this.suppressCameraModeEvent = false;
    }
  }

  private bindEvents(): void {
    const ro = new ResizeObserver(() => this.handleResize());
    ro.observe(this.container);
    window.addEventListener('resize', () => this.handleResize());

    const canvas = this.renderer.domElement;

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Mouse Wheel Zoom with seamless Follow <-> Overview auto-switching in SafeHouseScene
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rawDelta = Math.sign(e.deltaY) * Math.min(0.14, Math.max(0.055, Math.abs(e.deltaY) * 0.001));

        if (this.activeScene !== 'SafeHouseScene') {
          this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + rawDelta, 0.45, 1.3);
          return;
        }

        const nextZoom = THREE.MathUtils.clamp(this.targetZoom + rawDelta, 0.42, 1.3);

        if (this.cameraMode === 'follow') {
          // Scrolling out past 0.90 seamlessly auto-switches into full-floor Overview!
          if (rawDelta > 0 && nextZoom > 0.9) {
            this.applyCameraMode('overview', false, true);
            this.targetZoom = THREE.MathUtils.clamp(nextZoom, 0.92, 1.3);
          } else {
            const clamped = THREE.MathUtils.clamp(nextZoom, 0.42, 0.85);
            this.followZoom = clamped;
            if (this.temporaryFocusZoom !== null) {
              this.temporaryFocusZoom = clamped;
            }
            this.targetZoom = clamped;
          }
        } else {
          // Scrolling back in past 0.82 re-engages crisp Follow-Cam!
          if (rawDelta < 0 && nextZoom < 0.82 && !this.temporaryFocusTarget) {
            this.followZoom = THREE.MathUtils.clamp(nextZoom, 0.42, 0.8);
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

    // Right-Click (button 2) or Middle-Click (button 1) Drag Pan
    canvas.addEventListener('pointerdown', (e) => {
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

      const hits = this.raycastActive();
      canvas.style.cursor = hits.length > 0 ? 'pointer' : 'default';
    });

    canvas.addEventListener('pointerleave', () => {
      if (!this.isPanning) {
        this.pointerNorm.set(0, 0);
      }
    });

    canvas.addEventListener('click', (e) => {
      if (e.button !== 0 || this.isPanning) return;
      const rect = canvas.getBoundingClientRect();
      this.mouseNDC.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -(((e.clientY - rect.top) / rect.height) * 2 - 1)
      );
      const hits = this.raycastActive();
      if (hits.length === 0) return;

      if (this.activeScene === 'SafeHouseScene') {
        // In Decor Mode, prioritize glowing slot targets so rugs beneath furniture remain effortlessly clickable!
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
        const target = this.supermarket.targetMap.get(hitObj);
        if (target) this.supermarket.handleObjectClick(target);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (isTextInputElement(e.target)) return;

      const k = e.key.toLowerCase();
      if (!this.keysDown.has(k)) {
        this.queuedPress.add(k);
      }
      this.keysDown.add(k);

      // Phase 1 Safe House Hotkeys (V = Follow/Overview, B = Decor Mode, 1 = Ground, 2 = Basement)
      if (!e.repeat && this.activeScene === 'SafeHouseScene') {
        if (k === 'v') {
          const next: CameraMode = this.cameraMode === 'follow' ? 'overview' : 'follow';
          gameEvents.emit('camera-mode', next);
        } else if (k === 'b') {
          const nextDecor = !this.safeHouse.decorRenderer.isDecorMode();
          gameEvents.emit('toggle-decor-mode', nextDecor);
        } else if (k === '1') {
          if (this.safeHouse.getActiveFloor() !== 'ground') {
            gameEvents.emit('switch-floor', 'ground');
          }
        } else if (k === '2') {
          if (this.safeHouse.getActiveFloor() !== 'basement') {
            gameEvents.emit('switch-floor', 'basement');
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.isPanning = false;
      this.panPointerId = null;
    });

    gameStore.subscribe(() => {
      this.safeHouse.syncWithStore();
      this.supermarket.syncCartVisual();
    });

    gameEvents.on('switch-floor', (floor: SafeHouseFloor) => {
      gameStore.setSafeHouseFloor(floor);
      if (this.safeHouse.getActiveFloor() !== floor) {
        this.safeHouse.setFloor(floor, false);
      }
      this.targetPanOffset.set(0, 0, 0);
      this.temporaryFocusTarget = null;
      this.temporaryFocusZoom = null;

      if (this.safeHouse.decorRenderer.isDecorMode()) {
        const floorSlots = DECOR_SLOTS.filter((s) => s.floor === floor);
        const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
        const defaultSlot = floorSlots.find((s) => s.roomId === focusRoom) ?? floorSlots[0] ?? null;
        this.safeHouse.setSelectedDecorSlot(defaultSlot ? defaultSlot.id : null);
      }

      if (this.activeScene === 'SafeHouseScene') {
        if (this.cameraMode === 'overview') {
          this.targetLook.copy(this.getOverviewLookForActiveFloor());
          this.targetZoom = 1.0;
        } else {
          this.targetLook.copy(this.computeFollowLookTarget());
          this.targetZoom = this.followZoom;
        }
      }
    });

    gameEvents.on('camera-mode', (mode: CameraMode) => {
      if (this.suppressCameraModeEvent) return;
      this.applyCameraMode(mode, true, false);
    });

    gameEvents.on('focus-room', (target: RoomId | 'overview') => {
      this.applyRoomFocus(target);
    });

    gameEvents.on('toggle-decor-mode', (explicit?: boolean) => {
      const next = typeof explicit === 'boolean' ? explicit : !this.safeHouse.decorRenderer.isDecorMode();
      this.safeHouse.setDecorMode(next);
      if (next) {
        const activeFloor = this.safeHouse.getActiveFloor();
        const focusRoom = this.safeHouse.getPlayerFocusState().roomId;
        const floorSlots = DECOR_SLOTS.filter((s) => s.floor === activeFloor);
        const defaultSlot = floorSlots.find((s) => s.roomId === focusRoom) ?? floorSlots[0] ?? null;
        if (defaultSlot) {
          this.safeHouse.setSelectedDecorSlot(defaultSlot.id);
        }
      } else {
        this.temporaryFocusTarget = null;
        this.temporaryFocusZoom = null;
        if (this.activeScene === 'SafeHouseScene') {
          this.targetZoom = this.cameraMode === 'follow' ? this.followZoom : 1.0;
        }
      }
    });

    gameEvents.on('select-decor-slot', (slotId: string | null) => {
      this.safeHouse.setSelectedDecorSlot(slotId);
      if (this.activeScene !== 'SafeHouseScene') return;

      if (!slotId) {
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

      // Smooth close-up focus right on the selected decoration slot so decorating looks crisp & magical!
      const focusY = slot.category === 'wall' ? slot.y : slot.y + 0.72;
      this.temporaryFocusTarget = new THREE.Vector3(slot.x, focusY, slot.z);
      this.temporaryFocusZoom = 0.48;
      this.targetLook.copy(this.temporaryFocusTarget);
      this.targetZoom = 0.48;
      this.targetPanOffset.set(0, 0, 0);
    });

    gameEvents.on('decor-changed', ({ slotId }) => {
      this.safeHouse.onDecorChanged(slotId);
    });

    gameEvents.on('trigger-stock-all', () => {
      if (this.activeScene === 'SafeHouseScene') {
        this.safeHouse.performOneClickStockAll();
      }
    });

    gameEvents.on('travel-scene', (target) => {
      this.switchScene(target);
    });

    gameEvents.on('day-advanced', () => {
      this.safeHouse.syncWithStore();
      this.supermarket.rebuild();
    });

    gameEvents.on('game-reset', () => {
      this.cameraMode = gameStore.getState().cameraMode;
      this.followZoom = 0.56;
      this.safeHouse.resetToDefaultFloor();
      this.supermarket.rebuild();
      this.switchScene('SafeHouseScene');
    });
  }

  private applyRoomFocus(target: RoomId | 'overview'): void {
    if (this.activeScene !== 'SafeHouseScene') return;

    if (target === 'overview') {
      this.applyCameraMode('overview', false, true);
      return;
    }

    const room = ROOM_MAP[target];
    if (!room) return;

    if (room.floor !== this.safeHouse.getActiveFloor()) {
      gameStore.setSafeHouseFloor(room.floor);
      this.safeHouse.setFloor(room.floor, false);
      gameEvents.emit('switch-floor', room.floor);
    }

    this.temporaryFocusTarget = new THREE.Vector3(room.centerX, room.elevation + 0.9, room.centerZ);
    this.temporaryFocusZoom = 0.54;
    this.targetLook.copy(this.temporaryFocusTarget);
    this.targetZoom = 0.54;
    this.targetPanOffset.set(0, 0, 0);
  }

  private applyFloorPan(dx: number, dy: number): void {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) {
      forward.set(0, 0, -1);
    } else {
      forward.normalize();
    }
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    const h = Math.max(300, this.container.clientHeight);
    const panScale = (this.lastCameraRadius * 0.56) / h;

    this.targetPanOffset.addScaledVector(right, -dx * panScale);
    this.targetPanOffset.addScaledVector(forward, dy * panScale);

    const isHome = this.activeScene === 'SafeHouseScene';
    const minX = isHome ? -13.5 : -6.5;
    const maxX = isHome ? 11.5 : 8.5;
    const minZ = isHome ? -6.8 : -5.5;
    const maxZ = isHome ? 6.8 : 5.5;

    const clampedX = THREE.MathUtils.clamp(this.targetLook.x + this.targetPanOffset.x, minX, maxX);
    const clampedZ = THREE.MathUtils.clamp(this.targetLook.z + this.targetPanOffset.z, minZ, maxZ);
    this.targetPanOffset.x = clampedX - this.targetLook.x;
    this.targetPanOffset.z = clampedZ - this.targetLook.z;
    this.targetPanOffset.y = 0;
  }

  private switchScene(target: SceneKey): void {
    this.activeScene = target;
    gameStore.setScene(target);
    this.clearWorldLabels();
    this.targetPanOffset.set(0, 0, 0);
    this.currentPanOffset.set(0, 0, 0);
    this.temporaryFocusTarget = null;
    this.temporaryFocusZoom = null;

    if (target === 'SafeHouseScene') {
      this.cameraMode = gameStore.getState().cameraMode;
      this.safeHouse.syncWithStore();
      this.snapCameraForSafeHouse();
      this.renderPass.scene = this.safeHouse.scene;
      this.suppressCameraModeEvent = true;
      gameEvents.emit('camera-mode', this.cameraMode);
      this.suppressCameraModeEvent = false;
      if (window.innerWidth >= 1060 && !this.safeHouse.decorRenderer.isDecorMode()) {
        gameEvents.emit('open-inspector', 'freezer_1');
      }
    } else {
      if (this.safeHouse.decorRenderer.isDecorMode()) {
        gameEvents.emit('toggle-decor-mode', false);
      }
      this.targetLook.copy(MARKET_OVERVIEW_LOOK);
      this.currentLook.copy(MARKET_OVERVIEW_LOOK);
      this.targetZoom = 1.0;
      this.currentZoom = 1.0;
      gameEvents.emit('close-inspector');
      this.supermarket.rebuild();
      this.renderPass.scene = this.supermarket.scene;
    }
    this.handleResize();
  }

  private raycastActive(): THREE.Intersection[] {
    this.raycaster.setFromCamera(this.mouseNDC, this.camera);
    const list =
      this.activeScene === 'SafeHouseScene'
        ? this.safeHouse.getInteractiveMeshes()
        : this.supermarket.interactiveMeshes;
    return this.raycaster.intersectObjects(list, false);
  }

  private handleResize(): void {
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private updateCameraRig(lerpFactor: number): void {
    const t = Math.min(1, lerpFactor);
    this.smoothPointer.lerp(this.pointerNorm, t);
    this.currentLook.lerp(this.targetLook, t);
    this.currentPanOffset.lerp(this.targetPanOffset, Math.min(1, t * 1.45));
    this.currentZoom = THREE.MathUtils.lerp(this.currentZoom, this.targetZoom, t);

    const aspect = Math.max(0.75, this.camera.aspect || 1.38);
    const isHome = this.activeScene === 'SafeHouseScene';
    const refAspect = isHome ? 1.46 : 1.38;
    const aspectScale = aspect < refAspect ? refAspect / aspect : 1.0;

    const activeFloor = this.safeHouse.getActiveFloor();
    const baseOverviewRadius = isHome ? (activeFloor === 'ground' ? 39.0 : 36.0) : 28.4;
    const overviewRadius = baseOverviewRadius * aspectScale;
    const radius = overviewRadius * this.currentZoom;
    this.lastCameraRadius = radius;

    // Front-left isometric view: clearly reveals exterior street + vault door + 1F/2F split-level & B1 bunker!
    const baseAzimuth = isHome ? -Math.PI * 0.14 : -Math.PI * 0.18;
    const baseElevation = isHome ? 0.63 : 0.68;

    const parallaxDamp = 0.62 + 0.38 * Math.min(1, this.currentZoom);
    const az = baseAzimuth + this.smoothPointer.x * 0.095 * parallaxDamp;
    const el = baseElevation - this.smoothPointer.y * 0.048 * parallaxDamp;

    const lookTarget = this.currentLook.clone().add(this.currentPanOffset);
    const horiz = Math.cos(el) * radius;
    this.camera.position.set(
      lookTarget.x + Math.sin(az) * horiz,
      lookTarget.y + Math.sin(el) * radius,
      lookTarget.z + Math.cos(az) * horiz
    );
    this.camera.lookAt(lookTarget);
  }

  private computeScreenAlignedMovement(): { moveX: number; moveZ: number } {
    let sx = 0;
    let sy = 0;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) sx -= 1;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) sx += 1;
    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) sy += 1;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) sy -= 1;

    if (sx === 0 && sy === 0) return { moveX: 0, moveZ: 0 };

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3().addScaledVector(right, sx).addScaledVector(forward, sy);
    if (move.lengthSq() > 0) move.normalize();
    return { moveX: move.x, moveZ: move.z };
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const v = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z < 1,
    };
  }

  private clearWorldLabels(): void {
    for (const el of this.labelElements.values()) el.remove();
    this.labelElements.clear();
  }

  private syncWorldLabels(defs: WorldLabelDef[]): void {
    const activeIds = new Set<string>();
    for (const def of defs) {
      activeIds.add(def.id);
      let el = this.labelElements.get(def.id);
      if (!el) {
        el = document.createElement('div');
        this.labelsLayer.appendChild(el);
        this.labelElements.set(def.id, el);
      }
      el.className = `world-chip ${def.className ?? ''}`;
      if (el.textContent !== def.text) el.textContent = def.text;

      const pt = this.projectToScreen(def.position);
      el.style.display = pt.visible ? 'block' : 'none';
      el.style.left = `${pt.x.toFixed(1)}px`;
      el.style.top = `${pt.y.toFixed(1)}px`;
    }

    for (const [id, el] of this.labelElements.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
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
    requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const { moveX, moveZ } = this.computeScreenAlignedMovement();
    const interactPressed = this.queuedPress.has('e');
    const stockAllPressed = this.queuedPress.has('r');
    const alarmPressed = this.queuedPress.has('q');
    const batPressed = this.queuedPress.has('f');
    this.queuedPress.clear();

    if (this.activeScene === 'SafeHouseScene') {
      this.safeHouse.update(dt, { moveX, moveZ, interactPressed, stockAllPressed });

      // Room-aware Follow Camera & smooth WASD pan recovery!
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
          this.targetLook.copy(this.computeFollowLookTarget());
          this.targetZoom = this.followZoom;
        }
      } else if (!this.temporaryFocusTarget) {
        this.targetLook.copy(this.getOverviewLookForActiveFloor());
      }

      this.updateCameraRig(Math.min(1, dt * 6.5));
      this.syncWorldLabels(this.safeHouse.getWorldLabels());
    } else {
      this.updateCameraRig(Math.min(1, dt * 6.5));
      this.supermarket.update(dt, { moveX, moveZ, interactPressed, alarmPressed, batPressed });
      this.syncWorldLabels(this.supermarket.getWorldLabels());
    }

    this.composer.render();
  };
}
