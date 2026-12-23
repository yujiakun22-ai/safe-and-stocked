import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type SceneKey } from '../state/gameStore';
import { renderAllItemThumbnails } from './itemThumbnails';
import { SafeHouseDiorama, type WorldLabelDef } from './SafeHouseDiorama';
import { SupermarketDiorama } from './SupermarketDiorama';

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

  // Glasses-free 3D parallax camera rig state
  private pointerNorm = new THREE.Vector2(0, 0);
  private smoothPointer = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private mouseNDC = new THREE.Vector2(0, 0);

  private keysDown = new Set<string>();
  private queuedPress = new Set<string>();
  private labelElements = new Map<string, HTMLElement>();
  private lastTime = performance.now();

  constructor(container: HTMLElement, labelsLayer: HTMLElement) {
    this.container = container;
    this.labelsLayer = labelsLayer;

    // 1. Pre-render 144x144 studio-lit transparent 3D thumbnails for all 24 items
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
    this.camera = new THREE.PerspectiveCamera(27, w / h, 0.5, 90);
    this.updateCameraRig(1);

    // 4. Build both glowing 3D dioramas
    this.safeHouse = new SafeHouseDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));
    this.supermarket = new SupermarketDiorama((pos, text, col) => this.spawnFloatingWorldMessage(pos, text, col));

    // 5. Setup UnrealBloomPass post-processing pipeline for dreamy fairy lights & cyan freezer glow!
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

    // Pointer tracking for subtle glasses-free 3D parallax & 3D raycast hover
    this.renderer.domElement.addEventListener('pointermove', (e) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      this.pointerNorm.set(nx, ny);
      this.mouseNDC.set(nx, ny);

      const hits = this.raycastActive();
      this.renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'default';
    });

    this.renderer.domElement.addEventListener('pointerleave', () => {
      this.pointerNorm.set(0, 0);
    });

    this.renderer.domElement.addEventListener('click', (e) => {
      const rect = this.renderer.domElement.getBoundingClientRect();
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
    });

    gameStore.subscribe(() => {
      this.safeHouse.syncWithStore();
      this.supermarket.syncCartVisual();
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

  private switchScene(target: SceneKey): void {
    this.activeScene = target;
    gameStore.setScene(target);
    this.clearWorldLabels();

    if (target === 'SafeHouseScene') {
      this.safeHouse.syncWithStore();
      this.renderPass.scene = this.safeHouse.scene;
      if (window.innerWidth >= 1060) {
        gameEvents.emit('open-inspector', 'freezer_1');
      }
    } else {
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
    this.smoothPointer.lerp(this.pointerNorm, lerpFactor);

    // Responsive distance so full floating diorama + exterior street stay majestically framed
    const aspect = this.camera.aspect || 1.35;
    const zoomScale = aspect < 1.32 ? 1.32 / aspect : 1.0;

    const isHome = this.activeScene === 'SafeHouseScene';
    const baseRadius = (isHome ? 23.6 : 24.4) * zoomScale;
    const baseAzimuth = isHome ? -Math.PI * 0.25 : -Math.PI * 0.22; // Front-left isometric view matching Style B!
    const baseElevation = isHome ? 0.61 : 0.68;

    // Gentle glasses-free 3D parallax offset from mouse position
    const az = baseAzimuth + this.smoothPointer.x * 0.11;
    const el = baseElevation - this.smoothPointer.y * 0.055;

    const lookTarget = isHome ? new THREE.Vector3(-1.25, 0.92, 0.2) : new THREE.Vector3(0.35, 0.55, 0.05);
    const horiz = Math.cos(el) * baseRadius;
    this.camera.position.set(
      lookTarget.x + Math.sin(az) * horiz,
      lookTarget.y + Math.sin(el) * baseRadius,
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

    this.updateCameraRig(Math.min(1, dt * 6));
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
