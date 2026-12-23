import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ROOM_MAP, type RoomId } from '../data/rooms';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type SceneKey } from '../state/gameStore';
import { renderAllItemThumbnails } from './itemThumbnails';
import { SafeHouseDiorama, type WorldLabelDef } from './SafeHouseDiorama';
import { SupermarketDiorama } from './SupermarketDiorama';

const HOME_OVERVIEW_LOOK = new THREE.Vector3(-1.35, 0.85, 0.25);
const MARKET_OVERVIEW_LOOK = new THREE.Vector3(1.1, 0.55, 0.05);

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

  // Glasses-free 3D parallax + smooth room focus + wheel zoom + drag pan rig state
  private pointerNorm = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private mouseNDC = new THREE.Vector2(0, 0);

  private targetLook = HOME_OVERVIEW_LOOK.clone();
  private currentLook = HOME_OVERVIEW_LOOK.clone();
  private targetZoom = 1.0;
  private currentZoom = 1.0;
  private targetPanOffset = new THREE.Vector3(0, 0, 0);
  private currentPanOffset = new THREE.Vector3(0, 0, 0);
  private lastCameraRadius = 40.5;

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

    // 1. Pre-render 144x144 studio-lit transparent 3D thumbnails for all 30 items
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

    // 3. Low-FOV isometric perspective camera for genuine glasses-free 3D depth across the 8-room mega-fortress!
    this.camera = new THREE.PerspectiveCamera(28, w / h, 0.5, 140);
    this.updateCameraRig(1);

    // 4. Build both glowing 3D dioramas
    this.safeHouse = new SafeHouseDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));
    this.supermarket = new SupermarketDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));

    // 5. Setup UnrealBloomPass post-processing pipeline for dreamy fairy lights, magenta grow lights & cyan freezers!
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

  private bindEvents(): void {
    // ResizeObserver guarantees crisp framing whenever inspector panel opens/closes
    const ro = new ResizeObserver(() => this.handleResize());
    ro.observe(this.container);
    window.addEventListener('resize', () => this.handleResize());

    const canvas = this.renderer.domElement;

    // Prevent browser context menu on canvas so right-click drag panning feels seamless
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Mouse Wheel Zoom (clamp zoom multiplier between 0.45 close-up and 1.3 wide)
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rawDelta = Math.sign(e.deltaY) * Math.min(0.14, Math.max(0.055, Math.abs(e.deltaY) * 0.001));
        this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + rawDelta, 0.45, 1.3);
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

    // Pointer tracking for subtle glasses-free 3D parallax, floor-aligned drag pan & 3D raycast hover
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

      const hitObj = hits[0].object;
      if (this.activeScene === 'SafeHouseScene') {
        const target = this.safeHouse.targetMap.get(hitObj);
        if (target) this.safeHouse.handleObjectClick(target);
      } else {
        const target = this.supermarket.targetMap.get(hitObj);
        if (target) this.supermarket.handleObjectClick(target);
      }
    });

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.keysDown.has(k)) {
        this.queuedPress.add(k);
      }
      this.keysDown.add(k);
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

    gameEvents.on('focus-room', (target: RoomId | 'overview') => {
      this.applyRoomFocus(target);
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
      this.safeHouse.syncWithStore();
      this.supermarket.rebuild();
      this.switchScene('SafeHouseScene');
    });
  }

  private applyRoomFocus(target: RoomId | 'overview'): void {
    if (this.activeScene !== 'SafeHouseScene') return;

    if (target === 'overview') {
      this.targetLook.copy(HOME_OVERVIEW_LOOK);
      this.targetZoom = 1.0;
      this.targetPanOffset.set(0, 0, 0);
      return;
    }

    const room = ROOM_MAP[target];
    if (!room) return;
    this.targetLook.set(room.centerX, 0.9, room.centerZ);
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

    // Pan smoothly proportional to camera distance and viewport height
    const h = Math.max(300, this.container.clientHeight);
    const panScale = (this.lastCameraRadius * 0.56) / h;

    this.targetPanOffset.addScaledVector(right, -dx * panScale);
    this.targetPanOffset.addScaledVector(forward, dy * panScale);

    // Clamp combined focus + pan offset within comfortable bounds around the diorama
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
    this.targetZoom = 1.0;

    if (target === 'SafeHouseScene') {
      this.targetLook.copy(HOME_OVERVIEW_LOOK);
      this.currentLook.copy(HOME_OVERVIEW_LOOK);
      this.currentZoom = 1.0;
      this.safeHouse.syncWithStore();
      this.renderPass.scene = this.safeHouse.scene;
      gameEvents.emit('focus-room', 'overview');
      if (window.innerWidth >= 1060) {
        gameEvents.emit('open-inspector', 'freezer_1');
      }
    } else {
      this.targetLook.copy(MARKET_OVERVIEW_LOOK);
      this.currentLook.copy(MARKET_OVERVIEW_LOOK);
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
        ? this.safeHouse.interactiveMeshes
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

    // Responsive distance so the entire 20.8×11.4 8-room fortress + left street stays cleanly framed
    // even when the right-hand 3D glass showcase is open!
    const aspect = Math.max(0.75, this.camera.aspect || 1.38);
    const isHome = this.activeScene === 'SafeHouseScene';
    const refAspect = isHome ? 1.46 : 1.38;
    const aspectScale = aspect < refAspect ? refAspect / aspect : 1.0;

    const overviewRadius = (isHome ? 40.5 : 28.4) * aspectScale;
    const radius = overviewRadius * this.currentZoom;
    this.lastCameraRadius = radius;

    // Front-left isometric view: clearly reveals left exterior street + vault door + all 8 cutaway rooms!
    const baseAzimuth = isHome ? -Math.PI * 0.14 : -Math.PI * 0.18;
    const baseElevation = isHome ? 0.63 : 0.68;

    // Subtle glasses-free 3D parallax (gently damped at close-up room zoom so focus stays comfortable)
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

    this.updateCameraRig(Math.min(1, dt * 6.5));
    const { moveX, moveZ } = this.computeScreenAlignedMovement();
    const interactPressed = this.queuedPress.has('e');
    const stockAllPressed = this.queuedPress.has('r');
    const alarmPressed = this.queuedPress.has('q');
    const batPressed = this.queuedPress.has('f');
    this.queuedPress.clear();

    if (this.activeScene === 'SafeHouseScene') {
      this.safeHouse.update(dt, { moveX, moveZ, interactPressed, stockAllPressed });
      this.syncWorldLabels(this.safeHouse.getWorldLabels());
    } else {
      this.supermarket.update(dt, { moveX, moveZ, interactPressed, alarmPressed, batPressed });
      this.syncWorldLabels(this.supermarket.getWorldLabels());
    }

    this.composer.render();
  };
}
