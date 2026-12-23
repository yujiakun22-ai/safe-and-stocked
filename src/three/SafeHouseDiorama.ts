import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../audio/sfx';
import { SAFE_HOUSE_CONTAINERS, type ContainerDef } from '../data/containers';
import { ITEM_MAP, type ItemId } from '../data/items';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type StockTransfer } from '../state/gameStore';
import {
  createDeliveryParcel,
  createHotpotTableSet,
  createHydroponicRack,
  createSecurityMonitor,
  createSpaBathtubSet,
  createToyOrangeCat,
  createToyShoppingCart,
  createToySurvivor,
  createToyZombie,
  createUtilityMachinery,
  createWorkshopStation,
} from './actors';
import { createItemModel } from './itemModels';
import {
  getCobbleStreetTexture,
  getConcreteWallTexture,
  getHazardStripeTexture,
  getWoodFloorTexture,
} from './materials';

export interface WorldLabelDef {
  id: string;
  position: THREE.Vector3;
  text: string;
  className?: string;
}

export interface InteractiveTarget {
  type: 'container' | 'porch' | 'hotpot' | 'cat' | 'door' | 'peephole' | 'greenhouse' | 'workbench' | 'radio' | 'bath';
  id: string;
  object: THREE.Object3D;
}

interface Container3D {
  def: ContainerDef;
  group: THREE.Group;
  itemsGroup: THREE.Group;
  basePos: THREE.Vector3;
  bouncePhase: number;
  light?: THREE.PointLight;
}

interface FlyingItem3D {
  mesh: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  delay: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  targetContainerId: string;
  started: boolean;
  popIndex: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  vy: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

interface RainStreak {
  mesh: THREE.Mesh;
  speed: number;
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

export class SafeHouseDiorama {
  public readonly scene = new THREE.Scene();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, InteractiveTarget>();

  private playerGroup!: THREE.Group;
  private cartCtrl!: { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void };
  private catGroup!: THREE.Group;
  private hotpotGroup!: THREE.Group;
  private doorGroup!: THREE.Group;
  private securityMonitorGroup!: THREE.Group;
  private greenhouseRacks: THREE.Group[] = [];
  private workshopGroup!: THREE.Group;
  private spaGroup!: THREE.Group;

  private containers3D = new Map<string, Container3D>();
  private porchGroup = new THREE.Group();
  private porchBoxIds: string[] = [];

  private streetZombies: { group: THREE.Group; baseZ: number; dir: number; speed: number; range: number }[] = [];
  private overturnedCart!: THREE.Group;
  private rainGroup = new THREE.Group();
  private rainStreaks: RainStreak[] = [];
  private mistMesh!: THREE.Mesh;
  private streetLight!: THREE.PointLight;
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;

  private flyingItems: FlyingItem3D[] = [];
  private steamPuffs: SteamPuff[] = [];
  private hotpotSteamTimer = 0;
  private bathSteamTimer = 0;
  private greenhouseBounce = 0;
  private workshopBounce = 0;
  private spaBounce = 0;
  private walkClock = 0;
  private doorThumpClock = 0;

  private readonly porchBayPos = new THREE.Vector3(-7.4, 0, 2.35);
  private readonly doorAnchorPos = new THREE.Vector3(-10.0, 0, 2.6);
  private readonly securityAnchorPos = new THREE.Vector3(-9.35, 0, 1.35);
  private readonly greenhouseAnchorPos = new THREE.Vector3(7.52, 0, -3.55);
  private readonly workbenchAnchorPos = new THREE.Vector3(2.85, 0, 3.2);
  private readonly radioAnchorPos = new THREE.Vector3(4.1, 0, 3.05);
  private readonly spaAnchorPos = new THREE.Vector3(8.05, 0, 3.45);

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.scene.background = new THREE.Color(0x151d2a);
    this.scene.fog = new THREE.FogExp2(0x151d2a, 0.009);
    this.buildLighting();
    this.buildFloatingFortressArchitecture();
    this.buildStorageFurniture();
    this.buildInteractiveRooms();
    this.buildStreetOutside();
    this.buildPlayerAndCart();
    this.scene.add(this.porchGroup);
    this.syncWithStore();
  }

  private registerInteractive(obj: THREE.Object3D, target: InteractiveTarget): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.interactiveMeshes.push(child);
        this.targetMap.set(child, target);
      }
    });
  }

  private buildLighting(): void {
    // Rich studio slate atmosphere with cozy warm indoor bounce & cool blue exterior contrast
    this.ambientHemi = new THREE.HemisphereLight(0xb2d8ff, 0x3b2c20, 0.64);
    this.scene.add(this.ambientHemi);

    this.sunDir = new THREE.DirectionalLight(0xfff1d8, 1.32);
    this.sunDir.position.set(10, 18, 13);
    this.sunDir.castShadow = true;
    this.sunDir.shadow.mapSize.set(2048, 2048);
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 52;
    this.sunDir.shadow.camera.left = -16;
    this.sunDir.shadow.camera.right = 14;
    this.sunDir.shadow.camera.top = 12;
    this.sunDir.shadow.camera.bottom = -12;
    this.sunDir.shadow.bias = -0.0007;
    this.scene.add(this.sunDir);

    // Cool studio rim light from back-left to outline the floating mega-fortress silhouette
    const rim = new THREE.DirectionalLight(0x6ec2ff, 0.62);
    rim.position.set(-14, 10, -10);
    this.scene.add(rim);
  }

  private buildFloatingFortressArchitecture(): void {
    const concreteTex = getConcreteWallTexture();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.8,
      metalness: 0.06,
    });
    const partitionMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      color: 0xd9e0e8,
      roughness: 0.76,
      metalness: 0.05,
    });
    const capTrimMat = new THREE.MeshStandardMaterial({
      color: 0x323d4c,
      roughness: 0.45,
      metalness: 0.42,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x222b38, roughness: 0.84, metalness: 0.1 });

    // ==================== 1. Floating Cutaway Pedestal (20.8 × 0.72 × 11.4) ====================
    const mainBase = new THREE.Mesh(new RoundedBoxGeometry(20.8, 0.72, 11.4, 3, 0.09), darkBaseMat);
    mainBase.position.set(0, -0.4, 0);
    mainBase.receiveShadow = true;
    this.scene.add(mainBase);

    // Subtle dark brushed metallic plinth trim lip around bottom of floating slab
    const plinthLip = new THREE.Mesh(
      new RoundedBoxGeometry(20.92, 0.12, 11.52, 2, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x374457, roughness: 0.42, metalness: 0.55 })
    );
    plinthLip.position.set(0, -0.7, 0);
    this.scene.add(plinthLip);

    // ==================== 2. Distinct Thematic Floor Tiles (x ∈ [-10, +10], z ∈ [-5.4, +5.4]) ====================
    const industrialFloorTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#333d4a';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#36414f' : '#2f3946';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(14, 19, 27, 0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(170, 200, 228, 0.09)';
          ctx.fillRect(x + 4, y + 4, step - 8, 2);
        }
      }
    });
    const industrialFloorMat = new THREE.MeshStandardMaterial({
      map: industrialFloorTex,
      roughness: 0.44,
      metalness: 0.16,
    });

    const coldTileTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#b4dced';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#c7eaf7' : '#b7e1f2';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(72, 134, 168, 0.34)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.fillRect(x + 5, y + 5, step - 10, 3);
        }
      }
    });
    const coldFloorMat = new THREE.MeshStandardMaterial({
      map: coldTileTex,
      roughness: 0.22,
      metalness: 0.08,
    });

    const greenhouseFloorTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#475955';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#566d66' : '#4d635d';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(26, 38, 35, 0.45)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(182, 232, 206, 0.08)';
          ctx.fillRect(x + 5, y + 5, step - 10, 2);
        }
      }
    });
    const greenhouseFloorMat = new THREE.MeshStandardMaterial({
      map: greenhouseFloorTex,
      roughness: 0.46,
      metalness: 0.06,
    });

    const ceramicTileTex = makeRoomFloorTexture(256, 256, 2, 2, (ctx, w, h) => {
      ctx.fillStyle = '#dfd5c7';
      ctx.fillRect(0, 0, w, h);
      const step = 64;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? '#f5efe6' : '#ece4d8';
          ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
          ctx.strokeStyle = 'rgba(154, 138, 120, 0.28)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.fillRect(x + 4, y + 4, step - 8, 2);
        }
      }
    });
    const ceramicFloorMat = new THREE.MeshStandardMaterial({
      map: ceramicTileTex,
      roughness: 0.24,
      metalness: 0.04,
    });

    const woodCorridorMat = new THREE.MeshStandardMaterial({
      map: cloneWoodTexture(4.8, 0.72),
      roughness: 0.32,
      metalness: 0.05,
    });
    const woodRoomMat = new THREE.MeshStandardMaterial({
      map: cloneWoodTexture(1.4, 1.4),
      roughness: 0.32,
      metalness: 0.05,
    });

    const addFloorZone = (cx: number, cz: number, w: number, d: number, mat: THREE.Material) => {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), mat);
      tile.position.set(cx, -0.04, cz);
      tile.receiveShadow = true;
      this.scene.add(tile);
    };

    // Central Main Corridor (z ∈ [-0.95, +0.95], x ∈ [-10.0, +10.0]) -> glossy warm oak wood
    addFloorZone(0, 0, 20.0, 1.9, woodCorridorMat);
    // Room 3: dry_vault (x ∈ [-10.0, -4.95], z ∈ [-5.4, -0.95]) -> glossy warm oak wood
    addFloorZone(-7.475, -3.175, 5.05, 4.45, woodRoomMat);
    // Room 2: living_lounge (x ∈ [-4.95, +0.1], z ∈ [+0.95, +5.4]) -> glossy warm oak wood
    addFloorZone(-2.425, 3.175, 5.05, 4.45, woodRoomMat);
    // Room 1: airlock (x ∈ [-10.0, -4.95], z ∈ [+0.95, +5.4]) -> sleek dark-slate industrial concrete
    addFloorZone(-7.475, 3.175, 5.05, 4.45, industrialFloorMat);
    // Room 5: utility_room (x ∈ [+0.1, +5.1], z ∈ [-5.4, -0.95]) -> sleek dark-slate industrial concrete
    addFloorZone(2.6, -3.175, 5.0, 4.45, industrialFloorMat);
    // Room 4: cold_storage (x ∈ [-4.95, +0.1], z ∈ [-5.4, -0.95]) -> frosted light-blue cold-chain tiles
    addFloorZone(-2.425, -3.175, 5.05, 4.45, coldFloorMat);
    // Room 6: greenhouse (x ∈ [+5.1, +10.0], z ∈ [-5.4, -0.95]) -> soft sage-slate greenhouse floor
    addFloorZone(7.55, -3.175, 4.9, 4.45, greenhouseFloorMat);
    // Room 7: medbay_workshop (x ∈ [+0.1, +5.1], z ∈ [+0.95, +5.4]) -> clean pearl-cream ceramic tiles
    addFloorZone(2.6, 3.175, 5.0, 4.45, ceramicFloorMat);
    // Room 8: spa_bathroom (x ∈ [+5.1, +10.0], z ∈ [+0.95, +5.4]) -> clean pearl-cream ceramic tiles
    addFloorZone(7.55, 3.175, 4.9, 4.45, ceramicFloorMat);

    // Slim brushed brass-slate corridor threshold guide rails along z = ±0.95
    const thresholdMat = new THREE.MeshStandardMaterial({ color: 0x5c6878, roughness: 0.36, metalness: 0.62 });
    for (const tz of [-0.95, 0.95]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(19.9, 0.016, 0.07), thresholdMat);
      strip.position.set(0, 0.008, tz);
      strip.receiveShadow = true;
      this.scene.add(strip);
    }

    // ==================== 3. Architectural Cutaway Walls ====================
    // Tall Back Wall (z = -5.45, height 3.9)
    const backWall = new THREE.Mesh(new RoundedBoxGeometry(20.52, 3.9, 0.42, 3, 0.05), concreteMat);
    backWall.position.set(0, 1.95, -5.45);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    // Tall Right Wall (x = +10.05, height 3.9)
    const rightWall = new THREE.Mesh(new RoundedBoxGeometry(0.42, 3.9, 11.3, 3, 0.05), concreteMat);
    rightWall.position.set(10.05, 1.95, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);

    // Architectural top coping trim along Tall Back & Right walls
    const backCap = new THREE.Mesh(new RoundedBoxGeometry(20.6, 0.1, 0.48, 2, 0.02), capTrimMat);
    backCap.position.set(0, 3.93, -5.45);
    const rightCap = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.1, 11.38, 2, 0.02), capTrimMat);
    rightCap.position.set(10.05, 3.93, 0);
    this.scene.add(backCap, rightCap);

    // Left Exterior Bunker Wall (x = -10.05) separating fortress from exterior rainy street
    // Back segment (z ∈ [-5.45, +1.74]): tall fortified concrete bunker wall (height 3.7)
    const leftWallBack = new THREE.Mesh(new RoundedBoxGeometry(0.46, 3.7, 7.2, 3, 0.05), concreteMat);
    leftWallBack.position.set(-10.05, 1.85, -1.86);
    leftWallBack.castShadow = true;
    leftWallBack.receiveShadow = true;
    this.scene.add(leftWallBack);

    const leftWallBackCap = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.1, 7.24, 2, 0.02), capTrimMat);
    leftWallBackCap.position.set(-10.05, 3.73, -1.86);
    this.scene.add(leftWallBackCap);

    // Front-left cutaway segment south of vault door (z ∈ [+3.46, +5.45]): low height 1.05 for zero occlusion!
    const leftWallFront = new THREE.Mesh(new RoundedBoxGeometry(0.46, 1.05, 2.02, 3, 0.05), concreteMat);
    leftWallFront.position.set(-10.05, 0.525, 4.47);
    leftWallFront.castShadow = true;
    leftWallFront.receiveShadow = true;
    this.scene.add(leftWallFront);

    const leftWallFrontCap = new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.08, 2.06, 2, 0.02), capTrimMat);
    leftWallFrontCap.position.set(-10.05, 1.08, 4.47);
    this.scene.add(leftWallFrontCap);

    // Interior Partition Walls at x = -4.95, +0.1, +5.1
    for (const px of [-4.95, 0.1, 5.1]) {
      // Back Row (z = -5.4 .. -0.95): height 2.5 so each back room's signature color glow stays dramatic!
      const backPart = new THREE.Mesh(new RoundedBoxGeometry(0.24, 2.5, 4.45, 2, 0.03), partitionMat);
      backPart.position.set(px, 1.25, -3.175);
      backPart.castShadow = true;
      backPart.receiveShadow = true;
      const backPartCap = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.08, 4.5, 2, 0.02), capTrimMat);
      backPartCap.position.set(px, 2.52, -3.175);
      this.scene.add(backPart, backPartCap);

      // Front Row (z = +0.95 .. +5.4): low cutaway half-walls (height 1.05) -> 100% unobstructed front rooms!
      const frontPart = new THREE.Mesh(new RoundedBoxGeometry(0.22, 1.05, 4.45, 2, 0.03), partitionMat);
      frontPart.position.set(px, 0.525, 3.175);
      frontPart.castShadow = true;
      frontPart.receiveShadow = true;
      const frontPartCap = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.07, 4.5, 2, 0.02), capTrimMat);
      frontPartCap.position.set(px, 1.07, 3.175);
      this.scene.add(frontPart, frontPartCap);
    }

    // Slim Perimeter Front Cutaway Lip (z = +5.45, height 0.42)
    const frontLip = new THREE.Mesh(new RoundedBoxGeometry(20.52, 0.42, 0.24, 2, 0.03), partitionMat);
    frontLip.position.set(0, 0.21, 5.45);
    frontLip.castShadow = true;
    frontLip.receiveShadow = true;
    const frontLipCap = new THREE.Mesh(new RoundedBoxGeometry(20.58, 0.06, 0.28, 2, 0.015), capTrimMat);
    frontLipCap.position.set(0, 0.44, 5.45);
    this.scene.add(frontLip, frontLipCap);

    // ==================== 4. Exposed Industrial Pipes along Tall Back & Right Walls ====================
    const pipeSteel = new THREE.MeshStandardMaterial({ color: 0x4b5666, roughness: 0.36, metalness: 0.72 });
    const pipeCopper = new THREE.MeshStandardMaterial({ color: 0xa66942, roughness: 0.34, metalness: 0.65 });

    const pipeBackUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 19.8, 10), pipeSteel);
    pipeBackUpper.rotation.z = Math.PI / 2;
    pipeBackUpper.position.set(0, 3.52, -5.16);
    const pipeBackLower = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 19.6, 10), pipeCopper);
    pipeBackLower.rotation.z = Math.PI / 2;
    pipeBackLower.position.set(0, 3.28, -5.18);

    const pipeRightUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 10.6, 10), pipeSteel);
    pipeRightUpper.rotation.x = Math.PI / 2;
    pipeRightUpper.position.set(9.76, 3.52, 0);
    const pipeRightLower = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 10.4, 10), pipeCopper);
    pipeRightLower.rotation.x = Math.PI / 2;
    pipeRightLower.position.set(9.78, 3.28, 0);
    this.scene.add(pipeBackUpper, pipeBackLower, pipeRightUpper, pipeRightLower);

    // Subtle glowing room signature LED accent tubes along back/right walls (bloom accents!)
    const addAccentTube = (x: number, y: number, z: number, lenX: number, lenZ: number, hex: number, intensity = 2.6) => {
      const m = new THREE.Mesh(
        new RoundedBoxGeometry(lenX, 0.055, lenZ, 2, 0.015),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: hex,
          emissiveIntensity: intensity,
          roughness: 0.15,
        })
      );
      m.position.set(x, y, z);
      this.scene.add(m);
    };
    // Room 4 Cold-Storage icy strip + wall evaporator unit
    addAccentTube(-2.4, 3.02, -5.18, 3.8, 0.08, 0x72e3ff, 2.8);
    // Room 5 Utility electric teal strip
    addAccentTube(2.6, 3.02, -5.18, 3.8, 0.08, 0x4ef0ff, 2.7);
    // Room 6 Greenhouse magenta-violet grow crown strip
    addAccentTube(7.55, 3.02, -5.18, 3.8, 0.08, 0xe066ff, 3.1);
    // Room 8 Spa warm peach wall halo strip on right wall
    addAccentTube(9.78, 2.78, 3.15, 0.08, 3.4, 0xffcfb0, 2.5);

    // ==================== 5. Heavy Riveted Armored Vault Door (x = -10.0, z = +2.6) ====================
    this.doorGroup = new THREE.Group();
    this.doorGroup.position.copy(this.doorAnchorPos);

    const doorFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.58, 2.72, 1.78, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x3b4552, roughness: 0.44, metalness: 0.68 })
    );
    doorFrame.position.y = 1.36;
    const doorSlab = new THREE.Mesh(
      new RoundedBoxGeometry(0.64, 2.46, 1.46, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x586573, roughness: 0.36, metalness: 0.74 })
    );
    doorSlab.position.y = 1.25;

    // Armored steel rivets + locking wheel accents on both sides
    const rivetMat = new THREE.MeshStandardMaterial({ color: 0x8d9aa8, roughness: 0.3, metalness: 0.85 });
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

    // Warm interior peephole slit
    const peephole = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.38, 0.34, 2, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0xffe4a8,
        emissive: 0xffb242,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      })
    );
    peephole.position.set(0, 1.78, 0);

    // Hazard yellow-black threshold stripe at bottom
    const hazard = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.24, 1.46, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.55 })
    );
    hazard.position.y = 0.14;

    // Glowing amber bulkhead cage lamps (both exterior street face & interior airlock face!)
    const amberLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d4,
      emissive: 0xffba52,
      emissiveIntensity: 3.5,
    });
    const doorLampOut = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), amberLampMat);
    doorLampOut.scale.set(1.2, 0.75, 1.4);
    doorLampOut.position.set(-0.34, 2.86, 0);
    const doorLampIn = doorLampOut.clone();
    doorLampIn.position.set(0.34, 2.86, 0);

    // Warm amber airlock room PointLight (#ffba52)
    const airlockLight = new THREE.PointLight(0xffba52, 2.6, 8.2, 1.45);
    airlockLight.position.set(1.4, 2.8, 0.2);

    this.doorGroup.add(doorFrame, doorSlab, peephole, hazard, doorLampOut, doorLampIn, airlockLight);
    this.doorGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(this.doorGroup);
    this.registerInteractive(this.doorGroup, { type: 'door', id: 'door', object: this.doorGroup });

    // ==================== 6. Warm Glowing Fairy String Lights (Rooms 3, 4 & 2) + Signature Room Lamps ====================
    const bulbGeo = new THREE.SphereGeometry(0.082, 10, 10);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7da,
      emissive: 0xffbc52,
      emissiveIntensity: 3.8, // Triggers lush UnrealBloomPass halos!
      roughness: 0.14,
    });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.7 });

    const addFairyStrand = (x1: number, x2: number, z: number, baseY: number, count: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = THREE.MathUtils.lerp(x1, x2, t);
        const sag = Math.sin(t * Math.PI * 2) * 0.22;
        const y = baseY - Math.abs(sag);
        pts.push(new THREE.Vector3(x, y + 0.06, z));
        const b = new THREE.Mesh(bulbGeo, bulbMat);
        b.position.set(x, y, z);
        this.scene.add(b);
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.014, 5, false), wireMat);
      this.scene.add(wire);
    };

    // Draped along Back Wall in Room 3 (dry_vault) & Room 4 (cold_storage)
    addFairyStrand(-9.55, -5.25, -5.14, 3.18, 8);
    addFairyStrand(-4.65, -0.2, -5.14, 3.18, 8);
    // Draped warm festoon strand across Room 2 (living_lounge) corridor entrance arch
    addFairyStrand(-4.65, -0.2, 1.12, 3.08, 7);

    // Room 3 (dry_vault) hanging industrial warehouse warm lamp (#ffe099)
    const dryShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.38, 0.24, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x525d6b, roughness: 0.4, metalness: 0.55, side: THREE.DoubleSide })
    );
    dryShade.position.set(-7.4, 3.32, -3.1);
    const dryBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bulbMat);
    dryBulb.position.set(-7.4, 3.21, -3.1);
    const dryLight = new THREE.PointLight(0xffe099, 3.3, 8.8, 1.45);
    dryLight.position.set(-7.4, 2.98, -2.85);
    this.scene.add(dryShade, dryBulb, dryLight);

    // Room 2 (living_lounge) twin warm brass pendant lamps (#ffbc61)
    for (const [lx, lz] of [
      [-3.15, 2.85],
      [-1.55, 3.25],
    ]) {
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 1.65, 6),
        new THREE.MeshStandardMaterial({ color: 0x252a32 })
      );
      cord.position.set(lx, 4.18, lz);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.34, 0.25, 18, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.3, metalness: 0.45, side: THREE.DoubleSide })
      );
      shade.position.set(lx, 3.36, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), bulbMat);
      bulb.position.set(lx, 3.25, lz);
      this.scene.add(cord, shade, bulb);
    }
    const loungeLight = new THREE.PointLight(0xffbc61, 3.8, 9.6, 1.4);
    loungeLight.position.set(-2.35, 3.05, 3.05);
    this.scene.add(loungeLight);
  }

  private buildStorageFurniture(): void {
    // All 9 SAFE_HOUSE_CONTAINERS across the 8 rooms!
    const layout: Record<string, { x: number; z: number; rotY: number }> = {
      // Room 3: dry_vault
      dry_1: { x: -8.55, z: -4.45, rotY: 0 },
      dry_2: { x: -6.25, z: -4.45, rotY: 0 },
      // Room 4: cold_storage
      freezer_1: { x: -3.55, z: -4.45, rotY: 0 },
      freezer_2: { x: -1.25, z: -4.45, rotY: 0 },
      // Room 2: living_lounge
      snack_1: { x: -0.75, z: 1.85, rotY: 0 },
      // Room 5: utility_room
      water_1: { x: 1.15, z: -2.35, rotY: 0.08 },
      hardware_1: { x: 4.05, z: -2.35, rotY: -0.14 },
      // Room 7: medbay_workshop
      med_1: { x: 1.25, z: 1.8, rotY: 0 },
      // Room 8: spa_bathroom
      bath_1: { x: 6.2, z: 1.85, rotY: 0 },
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
        // Commercial Double-Door Hollow-Front Crystal-Clear Glowing Glass Freezer!
        const metal = new THREE.MeshStandardMaterial({ color: 0xb9cad9, roughness: 0.26, metalness: 0.56 });
        const darkBack = new THREE.MeshStandardMaterial({
          color: 0x3a7aa3,
          emissive: 0x3ec2f5,
          emissiveIntensity: 0.78,
          roughness: 0.26,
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

        // Glowing icy-cyan top LED bar (blooms!)
        const ledBar = new THREE.Mesh(
          new RoundedBoxGeometry(1.64, 0.11, 0.12, 2, 0.03),
          new THREE.MeshStandardMaterial({
            color: 0xe8fcff,
            emissive: 0x72e3ff,
            emissiveIntensity: 3.1,
          })
        );
        ledBar.position.set(0, 2.18, 0.36);

        // Crystal-clear translucent double glass doors + chrome handles
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: 0xc2ecff,
          transparent: true,
          opacity: 0.15,
          roughness: 0.05,
          metalness: 0.08,
          depthWrite: false,
        });
        for (const dx of [-0.42, 0.42]) {
          const door = new THREE.Mesh(new RoundedBoxGeometry(0.78, 1.88, 0.04, 2, 0.02), glassMat);
          door.position.set(dx, 1.28, 0.44);
          const handle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8),
            new THREE.MeshStandardMaterial({ color: 0xeaf4fc, roughness: 0.2, metalness: 0.88 })
          );
          handle.position.set(dx < 0 ? dx + 0.31 : dx - 0.31, 1.3, 0.48);
          group.add(door, handle);
        }

        for (const sy of [0.82, 1.28, 1.74]) {
          const pl = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.035, 0.56), glassMat);
          pl.position.set(0, sy, 0.08);
          group.add(pl);
        }

        light = new THREE.PointLight(0x72e3ff, 2.5, 6.8, 1.45);
        light.position.set(0, 1.5, 1.15);
        group.add(backPlate, sideL, sideR, topCap, botBase, cavity, ledBar, light);
      } else if (def.kind === 'med') {
        // Clean Pearl-White Red-Cross Medical Cabinet with Glowing Emerald Top LED Bar!
        const pearl = new THREE.MeshStandardMaterial({ color: 0xf2f8f5, roughness: 0.26, metalness: 0.12 });
        const innerMint = new THREE.MeshStandardMaterial({
          color: 0xdff7ec,
          emissive: 0x3fd688,
          emissiveIntensity: 0.35,
          roughness: 0.32,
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

        // Bold Red-Cross emblem centered on the clinical crown
        const redMat = new THREE.MeshStandardMaterial({
          color: 0xe82e2e,
          emissive: 0xb81a1a,
          emissiveIntensity: 0.45,
          roughness: 0.25,
        });
        const crossV = new THREE.Mesh(new RoundedBoxGeometry(0.085, 0.24, 0.04, 1, 0.01), redMat);
        crossV.position.set(0, 2.1, 0.41);
        const crossH = new THREE.Mesh(new RoundedBoxGeometry(0.24, 0.085, 0.04, 1, 0.01), redMat);
        crossH.position.set(0, 2.1, 0.41);

        // Glowing emerald top LED bar (blooms!)
        const ledBar = new THREE.Mesh(
          new RoundedBoxGeometry(1.42, 0.085, 0.1, 2, 0.025),
          new THREE.MeshStandardMaterial({
            color: 0xd8ffeb,
            emissive: 0x63f59b,
            emissiveIntensity: 3.0,
          })
        );
        ledBar.position.set(0, 1.94, 0.31);

        // Frosted medical glass shelves & translucent open-view front pane
        const medGlass = new THREE.MeshPhysicalMaterial({
          color: 0xd8fff0,
          transparent: true,
          opacity: 0.18,
          roughness: 0.06,
          depthWrite: false,
        });
        for (const sy of [0.76, 1.38]) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.04, 0.56), medGlass);
          sh.position.set(0, sy, 0.06);
          group.add(sh);
        }
        const frontPane = new THREE.Mesh(new RoundedBoxGeometry(1.44, 1.66, 0.03, 2, 0.015), medGlass);
        frontPane.position.set(0, 1.12, 0.36);

        // Crisp white-emerald clinical light for Room 7 (medbay_workshop)
        light = new THREE.PointLight(0x98ffc4, 2.2, 7.2, 1.45);
        light.position.set(0.35, 1.85, 1.15);

        group.add(backPlate, sideL, sideR, topCap, botBase, cavity, crossV, crossH, ledBar, frontPane, light);
      } else if (def.kind === 'bath') {
        // Warm Ceramic Toiletries & Paper Wall Rack for Room 8 (spa_bathroom)!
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

        // Warm peach spa LED strip under top crown
        const spaLed = new THREE.Mesh(
          new RoundedBoxGeometry(1.46, 0.075, 0.09, 2, 0.02),
          new THREE.MeshStandardMaterial({
            color: 0xfff5e8,
            emissive: 0xffd0a8,
            emissiveIntensity: 2.8,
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
        // Multi-tier industrial/oak 3D storage rack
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
        // Wooden pallet base for stacked sparkling blue mineral water wall!
        const palletMat = new THREE.MeshStandardMaterial({ color: 0x8f6640, roughness: 0.75 });
        const base = new THREE.Mesh(new RoundedBoxGeometry(1.62, 0.14, 1.28, 2, 0.02), palletMat);
        base.position.y = 0.07;
        group.add(base);
      }

      group.add(itemsGroup);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      this.scene.add(group);
      this.registerInteractive(group, { type: 'container', id: def.id, object: group });
      this.containers3D.set(def.id, {
        def,
        group,
        itemsGroup,
        basePos: new THREE.Vector3(pos.x, 0, pos.z),
        bouncePhase: 0,
        light,
      });
    }
  }

  private buildInteractiveRooms(): void {
    // ==================== Room 1 (airlock): Security Monitor + Porch Unloading Bay ====================
    this.securityMonitorGroup = createSecurityMonitor();
    this.securityMonitorGroup.position.copy(this.securityAnchorPos);
    this.securityMonitorGroup.rotation.y = Math.PI * 0.42; // Angled toward camera & corridor
    this.scene.add(this.securityMonitorGroup);
    this.registerInteractive(this.securityMonitorGroup, {
      type: 'peephole',
      id: 'peephole',
      object: this.securityMonitorGroup,
    });

    // Porch Express Delivery Unloading Bay pad at (-7.4, 0, +2.35)
    const bayGroup = new THREE.Group();
    bayGroup.position.copy(this.porchBayPos);
    const bayPad = new THREE.Mesh(
      new RoundedBoxGeometry(1.92, 0.03, 1.62, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x2a3340, roughness: 0.65, metalness: 0.15 })
    );
    bayPad.position.y = 0.015;
    bayPad.receiveShadow = true;
    const bayBorderMat = new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.55 });
    const bayFront = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.034, 0.1), bayBorderMat);
    bayFront.position.set(0, 0.017, 0.8);
    const bayBack = bayFront.clone();
    bayBack.position.z = -0.8;
    bayGroup.add(bayPad, bayFront, bayBack);
    this.scene.add(bayGroup);
    this.registerInteractive(bayGroup, { type: 'porch', id: 'porch_bay', object: bayGroup });

    // ==================== Room 2 (living_lounge): Hotpot Table + Orange Cat ====================
    const { group: hotpot } = createHotpotTableSet();
    hotpot.position.set(-2.35, 0, 3.15);
    this.hotpotGroup = hotpot;
    this.scene.add(hotpot);
    this.registerInteractive(hotpot, { type: 'hotpot', id: 'hotpot', object: hotpot });

    this.catGroup = createToyOrangeCat();
    this.catGroup.position.set(-3.55, 0.05, 3.65);
    this.catGroup.rotation.y = 0.72;
    this.scene.add(this.catGroup);
    this.registerInteractive(this.catGroup, { type: 'cat', id: 'cat', object: this.catGroup });

    // ==================== Room 5 (utility_room): IBC Water Tank + Silent Generator + LED Battery Wall ====================
    const utility = createUtilityMachinery();
    utility.position.set(2.6, 0, -4.25);
    // Boost Room 5 electric teal glow so water_1 & hardware_1 sparkle!
    utility.traverse((o) => {
      if (o instanceof THREE.PointLight) {
        o.intensity = 2.55;
        o.distance = 8.2;
      }
    });
    this.scene.add(utility);

    // ==================== Room 6 (greenhouse): Twin Hydroponic Grow-Light Towers ====================
    for (const [rx, rz] of [
      [6.55, -4.35],
      [8.5, -4.35],
    ]) {
      const rack = createHydroponicRack();
      rack.scale.set(0.86, 0.96, 0.92);
      rack.position.set(rx, 0, rz);
      // Enrich dreamy magenta-violet plant grow-light bloom (#e066ff) across Room 6!
      rack.traverse((o) => {
        if (o instanceof THREE.PointLight) {
          o.color.setHex(0xe066ff);
          o.intensity = 2.25;
          o.distance = 7.2;
        }
      });
      this.scene.add(rack);
      this.greenhouseRacks.push(rack);
      this.registerInteractive(rack, { type: 'greenhouse', id: 'greenhouse', object: rack });
    }

    // ==================== Room 7 (medbay_workshop): Workshop Bench + Shortwave Radio ====================
    this.workshopGroup = createWorkshopStation();
    this.workshopGroup.position.set(3.45, 0, 2.85);

    // Locate the nested radioGroup inside createWorkshopStation so workbench & radio are independently clickable!
    let radioGroup: THREE.Object3D | null = null;
    for (const child of this.workshopGroup.children) {
      if (child instanceof THREE.Group) {
        radioGroup = child;
        break;
      }
    }

    if (radioGroup) {
      // Generous invisible click hitbox around the vintage shortwave radio for effortless clicking
      const radioHitbox = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.88, 0.56),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      radioHitbox.position.set(0.02, 0.36, 0.04);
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
        this.interactiveMeshes.push(child);
        if (isDescendantOf(child, radioGroup)) {
          this.targetMap.set(child, { type: 'radio', id: 'radio', object: radioGroup! });
        } else {
          this.targetMap.set(child, { type: 'workbench', id: 'workbench', object: this.workshopGroup });
        }
      }
    });
    this.scene.add(this.workshopGroup);

    // ==================== Room 8 (spa_bathroom): Luxury Ceramic Soaking Bathtub + Vanity Mirror ====================
    this.spaGroup = createSpaBathtubSet();
    this.spaGroup.position.set(8.15, 0, 3.35);
    // Boost warm peach spa vanity light so Room 8 bathes in soft #ffd8b8 glow!
    this.spaGroup.traverse((o) => {
      if (o instanceof THREE.PointLight && o.color.getHex() > 0xaa0000) {
        o.color.setHex(0xffd8b8);
        o.intensity = 2.6;
        o.distance = 8.0;
      }
    });
    this.scene.add(this.spaGroup);
    this.registerInteractive(this.spaGroup, { type: 'bath', id: 'bath', object: this.spaGroup });
  }

  private buildStreetOutside(): void {
    // Exterior Rainy Street Strip strictly within x ∈ [-13.2, -10.2], z ∈ [-5.4, +5.4]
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
      roughness: 0.26, // Wet glossy sheen!
      metalness: 0.16,
    });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.64, 10.8, 3, 0.08), streetMat);
    slab.position.set(-11.7, -0.36, 0);
    slab.receiveShadow = true;
    this.scene.add(slab);

    // Glossy reflective rain puddles along wet cobblestones
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x325a82,
      roughness: 0.05,
      metalness: 0.34,
      transparent: true,
      opacity: 0.8,
    });
    const puddles: [number, number, number, number][] = [
      [-11.55, 3.55, 0.68, 1.4],
      [-11.95, 0.4, 0.58, 1.3],
      [-11.45, -2.95, 0.54, 1.25],
    ];
    for (const [px, pz, rad, stretchZ] of puddles) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.02, 20), puddleMat);
      p.scale.set(1.05, 1, stretchZ);
      p.position.set(px, -0.03, pz);
      this.scene.add(p);
    }

    // Overturned wire shopping cart on the wet exterior street
    const { group: oCart } = createToyShoppingCart();
    oCart.position.set(-11.25, 0.22, 4.15);
    oCart.rotation.set(0.35, 0.52, 1.38);
    this.overturnedCart = oCart;
    this.scene.add(oCart);

    // Cold moonlight/storm illumination over exterior street
    this.streetLight = new THREE.PointLight(0x63b5ff, 2.5, 12.5, 1.35);
    this.streetLight.position.set(-11.9, 4.2, 0.8);
    this.scene.add(this.streetLight);

    // Soft cold blue mist layer over street strip
    this.mistMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 10.4),
      new THREE.MeshBasicMaterial({ color: 0x62b2ff, transparent: true, opacity: 0.09, depthWrite: false })
    );
    this.mistMesh.rotation.x = -Math.PI / 2;
    this.mistMesh.position.set(-11.7, 0.24, 0);
    this.scene.add(this.mistMesh);

    // 3 slow stylized 3D zombies shambling outside the armored vault door in Apocalypse mode!
    const zConfigs = [
      { x: -11.45, z: 2.55, dir: 1, speed: 0.46, range: 1.45 },
      { x: -12.05, z: -0.55, dir: -1, speed: 0.52, range: 1.65 },
      { x: -11.38, z: -3.25, dir: 1, speed: 0.42, range: 1.35 },
    ];
    for (const cfg of zConfigs) {
      const zGroup = createToyZombie();
      zGroup.position.set(cfg.x, -0.04, cfg.z);
      zGroup.rotation.y = Math.PI * 0.45;
      this.scene.add(zGroup);
      this.streetZombies.push({ group: zGroup, baseZ: cfg.z, dir: cfg.dir, speed: cfg.speed, range: cfg.range });
    }

    // Animated falling rain strictly bounded within x ∈ [-13.1, -10.4], z ∈ [-5.1, +5.1]
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.48 });
    const rainGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.58, 4);
    for (let i = 0; i < 54; i++) {
      const mesh = new THREE.Mesh(rainGeo, rainMat);
      mesh.position.set(-13.05 + Math.random() * 2.6, Math.random() * 4.6, -5.05 + Math.random() * 10.1);
      mesh.rotation.z = -0.14;
      this.rainGroup.add(mesh);
      this.rainStreaks.push({ mesh, speed: 6.6 + Math.random() * 3.4 });
    }
    this.scene.add(this.rainGroup);
  }

  private buildPlayerAndCart(): void {
    // Start in central corridor right between Room 1 (airlock), Room 2 (living_lounge), Room 3 & Room 4!
    this.playerGroup = createToySurvivor();
    this.playerGroup.position.set(-4.6, 0.04, 0.12);
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-5.45, 0.04, 0.25);
    this.scene.add(this.cartCtrl.group);
  }

  /**
   * Interleaves stocked item copies round-robin per shelf row so EVERY stocked item type
   * (including freshly harvested greenhouse lettuce & strawberries, medkits, antibiotics, toilet paper & towels)
   * is guaranteed to shine visually on the 3D shelves!
   */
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

  /**
   * Rebuilds actual 3D physical stocked items inside all 9 containers across the 8 rooms
   * and express delivery parcels in Room 1's Unloading Bay!
   */
  public syncWithStore(): void {
    const state = gameStore.getState();

    // 1. Rebuild visible 3D stocked goods inside each of the 9 containers
    for (const [id, c3d] of this.containers3D.entries()) {
      c3d.itemsGroup.clear();
      const stockMap = state.containers[id] ?? {};
      const entries = Object.entries(stockMap).filter(([, qty]) => (qty ?? 0) > 0) as [ItemId, number][];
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
        if (c3d.light) {
          c3d.light.intensity = entries.length > 0 ? 2.7 : 1.45;
        }
      } else if (c3d.def.kind === 'water') {
        // Stack glowing blue water cases & 5L jugs in pyramids right on Room 5's pallet!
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
        // Pearl-white medical cabinet: 3 clean tiers (top glass, mid glass, base deck)
        // Both medkit & antibiotics have shelfRow 0, so overflow cleanly across all 3 shelves!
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
        // Warm ceramic spa rack: stack crisp white toilet paper packs high on upper tier(s) + shampoo & towels below!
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
        // Dry, Snack, Hardware racks
        const shelfYs = c3d.def.kind === 'hardware' ? [1.48, 0.84] : [1.56, 0.89, 0.22];
        const maxPerRow = c3d.def.kind === 'snack' || c3d.def.kind === 'hardware' ? 3 : 4;
        const rowCounters = [0, 0, 0];
        for (const v of visualList) {
          const r = Math.min(shelfYs.length - 1, v.row);
          const idx = rowCounters[r]++;
          if (idx >= maxPerRow) continue;
          const m = createItemModel(v.itemId);
          const scale = c3d.def.kind === 'hardware' ? 0.74 : c3d.def.kind === 'snack' ? 0.62 : 0.68;
          m.scale.setScalar(scale);
          const spacing = maxPerRow === 3 ? 0.44 : 0.42;
          const startX = -((maxPerRow - 1) * spacing) / 2;
          m.position.set(startX + idx * spacing, shelfYs[r], 0.05);
          c3d.itemsGroup.add(m);
        }
      }
    }

    // 2. Cart cargo visual tier
    const cartCount = gameStore.getCartCount();
    this.cartCtrl.setFillTier(cartCount === 0 ? 0 : cartCount < 10 ? 1 : 2);

    // 3. Porch express delivery cardboard parcels stacked cleanly on Room 1's Unloading Bay (-7.4, 0, +2.35)
    for (const child of [...this.porchGroup.children]) {
      child.traverse((o) => {
        const idx = this.interactiveMeshes.indexOf(o);
        if (idx >= 0) this.interactiveMeshes.splice(idx, 1);
        this.targetMap.delete(o);
      });
    }
    this.porchGroup.clear();
    this.porchBoxIds = [];

    state.porchBoxes.forEach((box, idx) => {
      const parcel = createDeliveryParcel();
      const slot = idx % 4;
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      const layer = Math.floor(idx / 4);
      parcel.position.set(
        this.porchBayPos.x - 0.42 + col * 0.82,
        0.03 + Math.min(layer, 3) * 0.55,
        this.porchBayPos.z - 0.34 + row * 0.7
      );
      parcel.rotation.y = ((idx % 3) - 1) * 0.13;
      this.porchGroup.add(parcel);
      this.porchBoxIds.push(box.id);
      this.registerInteractive(parcel, { type: 'porch', id: box.id, object: parcel });
    });

    // 4. Pre-Apocalypse vs Apocalypse street atmosphere, rain & 3 zombies!
    const isApoc = state.phase === 'apocalypse';
    this.rainGroup.visible = isApoc;
    this.overturnedCart.visible = isApoc;
    this.mistMesh.visible = isApoc;
    for (const z of this.streetZombies) {
      z.group.visible = isApoc;
    }
    this.streetLight.color.setHex(isApoc ? 0x5dbbff : 0xffe4b8);
    this.streetLight.intensity = isApoc ? 3.1 : 1.65;
    this.sunDir.intensity = isApoc ? 0.96 : 1.38;
  }

  public handleObjectClick(target: InteractiveTarget): void {
    switch (target.type) {
      case 'container':
        sfx.playOpenFridge();
        gameEvents.emit('open-inspector', target.id);
        break;
      case 'door':
        sfx.playOpenFridge();
        gameEvents.emit('travel-scene', 'SupermarketScene');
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
    }
  }

  public performOneClickStockAll(targetContainerId?: string): void {
    if (gameStore.getCartCount() <= 0) {
      if (gameStore.getState().porchBoxes.length > 0 && !targetContainerId) {
        this.unboxPorchCrate();
        return;
      }
      gameStore.notifyToast('推车是空的！点击左侧气闸装甲门去超市扫货，或按 P 手机网购吧');
      return;
    }

    const prevTiers = new Map<string, number>();
    for (const c of SAFE_HOUSE_CONTAINERS) {
      prevTiers.set(c.id, gameStore.getContainerFillTier(c.id));
    }

    const transfers = gameStore.stockFromCart(targetContainerId);
    if (transfers.length === 0) {
      gameStore.notifyToast('对应专类货架已完全塞满爆仓！点击货架欣赏 3D 发光特写橱窗吧');
      return;
    }

    const origin = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.72, 0));
    this.launchFlying3DItems(origin, transfers, prevTiers);
    const totalMoved = transfers.reduce((s, t) => s + t.count, 0);
    gameStore.notifyToast(`✨ 一键归位 ${totalMoved} 件 3D 物资！全屋 8 室货架与冰柜肉眼可见变满啦`);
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
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，3D 物资正以抛物线横穿全屋自动飞入对应房间货架！`);
    } else if (res.toCart > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，货架太满啦，剩余 ${res.toCart} 件已装入推车！`);
    }
  }

  private launchFlying3DItems(
    origin: THREE.Vector3,
    transfers: StockTransfer[],
    prevTiers?: Map<string, number>
  ): void {
    let chimePlayed = false;
    let popCounter = 0;

    transfers.forEach((tr, idx) => {
      const target = this.containers3D.get(tr.targetContainerId);
      if (!target) return;

      const end = target.basePos.clone().add(new THREE.Vector3(0, 1.35, 0));
      const dist = origin.distanceTo(end);
      const duration = THREE.MathUtils.clamp(0.42 + dist * 0.024, 0.44, 0.82);
      const arcHeight = THREE.MathUtils.clamp(2.0 + dist * 0.14, 2.1, 4.1);

      const countVisual = Math.min(tr.count, 3);
      for (let k = 0; k < countVisual; k++) {
        const mesh = createItemModel(tr.itemId);
        mesh.scale.setScalar(0.75);
        mesh.position.copy(origin);
        mesh.visible = false;
        this.scene.add(mesh);

        this.flyingItems.push({
          mesh,
          start: origin.clone(),
          end: end.clone(),
          delay: idx * 0.08 + k * 0.055,
          elapsed: 0,
          duration,
          arcHeight,
          targetContainerId: tr.targetContainerId,
          started: false,
          popIndex: popCounter++,
        });
      }

      window.setTimeout(() => {
        const item = ITEM_MAP[tr.itemId];
        this.onFloatMsg(target.basePos.clone().add(new THREE.Vector3(0, 2.55, 0)), `+${tr.count} ${item.name}`, '#ffea94');

        const newTier = gameStore.getContainerFillTier(tr.targetContainerId);
        if (prevTiers && (prevTiers.get(tr.targetContainerId) ?? 0) < 3 && newTier >= 3 && !chimePlayed) {
          chimePlayed = true;
          sfx.playFullChime();
          this.onFloatMsg(target.basePos.clone().add(new THREE.Vector3(0, 3.05, 0)), '★ 满溢爆仓！', '#8effb2');
        }
      }, Math.round(idx * 80 + duration * 820));
    });
  }

  private triggerHotpot(): void {
    const res = gameStore.enjoyHotpot();
    if (res.ok) {
      sfx.playHotpot();
      this.onFloatMsg(
        this.hotpotGroup.position.clone().add(new THREE.Vector3(0, 1.65, 0)),
        `🍲 火锅真香 +${res.moodGain}%`,
        '#ffd670'
      );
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
      const origin = new THREE.Vector3(7.52, 1.5, -4.15);
      this.onFloatMsg(new THREE.Vector3(7.52, 2.65, -4.15), '🌱 现摘脆生菜 & 草莓！', '#f2a8ff');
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
      this.onFloatMsg(new THREE.Vector3(2.95, 2.1, 2.85), label, '#9effc8');
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerHotBath(): void {
    const res = gameStore.takeHotBath();
    if (res.ok) {
      sfx.playHotpot();
      this.spaBounce = 1.0;
      this.onFloatMsg(new THREE.Vector3(8.05, 1.85, 3.45), `🛁 恒温泡泡浴 +${res.moodGain}%`, '#ffe0c4');
      // Extra celebratory warm spa steam burst!
      for (let i = 0; i < 6; i++) {
        this.spawnSteamPuff(
          7.89 + (Math.random() - 0.5) * 1.0,
          0.66 + Math.random() * 0.2,
          3.49 + (Math.random() - 0.5) * 0.52,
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
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.08 + Math.random() * 0.055, 8, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: baseOpacity, depthWrite: false })
    );
    puff.position.set(x, y, z);
    this.scene.add(puff);
    this.steamPuffs.push({ mesh: puff, vy, life: 0, maxLife, baseOpacity });
  }

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [];
    const state = gameStore.getState();

    // 1. Concise chips for all 9 containers across the 8 rooms
    for (const [id, c3d] of this.containers3D.entries()) {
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
      labels.push({
        id: `lbl_${id}`,
        position: c3d.basePos.clone().add(new THREE.Vector3(0, topY, 0)),
        text: `${c3d.def.shortName} ${used}/${c3d.def.capacity}`,
        className: tier >= 3 ? 'chip-full' : c3d.def.kind === 'freezer' ? 'chip-ice' : undefined,
      });
    }

    // 2. Room 1: Vault Door, Peephole Monitor & Express Delivery Bay
    const isApoc = state.phase === 'apocalypse';
    labels.push({
      id: 'lbl_door',
      position: new THREE.Vector3(-10.1, 3.62, 3.45),
      text: isApoc ? '⚠️ 外出零元购' : '🛒 外出超市',
      className: isApoc ? 'chip-apoc' : 'chip-door',
    });

    labels.push({
      id: 'lbl_peephole',
      position: new THREE.Vector3(-8.55, 1.85, 0.95),
      text: state.peepholeUsedToday ? '👁️ 猫眼已巡' : '👁️ 防盗猫眼',
      className: state.peepholeUsedToday ? undefined : 'chip-ice',
    });

    if (state.porchBoxes.length > 0) {
      labels.push({
        id: 'lbl_porch',
        position: new THREE.Vector3(this.porchBayPos.x, 1.55, this.porchBayPos.z),
        text: `📦 待拆快递 ×${state.porchBoxes.length}`,
      });
    }

    // 3. Room 6: Hydroponic Greenhouse Harvest
    labels.push({
      id: 'lbl_greenhouse',
      position: new THREE.Vector3(7.52, 2.75, -4.35),
      text: state.harvestedToday ? '🌱 今日已采摘' : '🌱 采摘鲜蔬',
      className: state.harvestedToday ? undefined : 'chip-full',
    });

    // 4. Room 7: Cart Upgrade Workbench & Shortwave Radio
    labels.push({
      id: 'lbl_workbench',
      position: new THREE.Vector3(2.75, 1.35, 4.35),
      text: state.cartUpgradeLevel < 2 ? '🔧 扩容工作台' : '🔧 改装闹钟',
      className: state.cartUpgradeLevel < 2 ? 'chip-full' : undefined,
    });
    labels.push({
      id: 'lbl_radio',
      position: new THREE.Vector3(4.35, 2.35, 2.85),
      text: state.radioUsedToday ? '📻 电台已听' : '📻 末日电台',
      className: state.radioUsedToday ? undefined : 'chip-full',
    });

    // 5. Room 8: Spa Hot Bath
    labels.push({
      id: 'lbl_bath',
      position: new THREE.Vector3(8.2, 1.98, 3.55),
      text: state.bathedToday ? '🛁 今日已泡澡' : '🛁 泡热水澡',
      className: state.bathedToday ? undefined : 'chip-door',
    });

    return labels;
  }

  public update(dt: number, input: { moveX: number; moveZ: number; interactPressed: boolean; stockAllPressed: boolean }): void {
    // 1. Move 3D toy survivor & cart seamlessly anywhere inside x ∈ [-9.3, +9.3], z ∈ [-4.6, +4.6]
    if (input.moveX !== 0 || input.moveZ !== 0) {
      const speed = 5.4;
      const curX = this.playerGroup.position.x;
      const curZ = this.playerGroup.position.z;
      let nextX = THREE.MathUtils.clamp(curX + input.moveX * speed * dt, -9.3, 9.3);
      const nextZ = THREE.MathUtils.clamp(curZ + input.moveZ * speed * dt, -4.6, 4.6);

      // Gently prevent clipping straight through solid room partition planes when outside the open central corridor!
      if (Math.abs(nextZ) > 0.92) {
        const partitions = [-4.95, 0.1, 5.1];
        for (const px of partitions) {
          if (curX < px && nextX > px - 0.36) nextX = Math.min(curX, px - 0.36);
          if (curX > px && nextX < px + 0.36) nextX = Math.max(curX, px + 0.36);
        }
      }

      this.playerGroup.position.x = nextX;
      this.playerGroup.position.z = nextZ;

      const targetYaw = Math.atan2(input.moveX, input.moveZ);
      this.playerGroup.rotation.y = targetYaw;

      this.walkClock += dt * 12;
      this.playerGroup.position.y = 0.04 + Math.abs(Math.sin(this.walkClock)) * 0.1;

      // Rolling shopping cart smoothly follows behind survivor
      const desiredCartX = THREE.MathUtils.clamp(this.playerGroup.position.x - input.moveX * 0.95, -9.2, 9.2);
      const desiredCartZ = THREE.MathUtils.clamp(this.playerGroup.position.z - input.moveZ * 0.95, -4.5, 4.5);
      this.cartCtrl.group.position.x = THREE.MathUtils.lerp(this.cartCtrl.group.position.x, desiredCartX, Math.min(1, dt * 6.5));
      this.cartCtrl.group.position.z = THREE.MathUtils.lerp(this.cartCtrl.group.position.z, desiredCartZ, Math.min(1, dt * 6.5));
      this.cartCtrl.group.rotation.y = targetYaw - Math.PI / 2;
    } else {
      this.playerGroup.position.y = THREE.MathUtils.lerp(this.playerGroup.position.y, 0.04, Math.min(1, dt * 10));
    }

    // 2. Breathing orange cat + rising hotpot & spa bathtub steam puffs!
    const t = performance.now() * 0.0025;
    this.catGroup.scale.set(1 + Math.sin(t) * 0.025, 1 - Math.sin(t) * 0.025, 1 + Math.sin(t) * 0.025);
    const tail = this.catGroup.getObjectByName('cat_tail');
    if (tail) tail.rotation.z = Math.sin(t * 1.8) * 0.25;

    this.hotpotSteamTimer += dt;
    if (this.hotpotSteamTimer > 0.24) {
      this.hotpotSteamTimer = 0;
      this.spawnSteamPuff(
        -2.35 + (Math.random() - 0.5) * 0.34,
        0.84,
        3.15 + (Math.random() - 0.5) * 0.34,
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
        7.89 + (Math.random() - 0.5) * 0.92,
        0.64,
        3.49 + (Math.random() - 0.5) * 0.44,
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
      p.mesh.scale.setScalar(1 + p.life * 1.05);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.baseOpacity * (1 - p.life / p.maxLife));
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.steamPuffs.splice(i, 1);
      }
    }

    // 3. Parabolic 3D flying stocking items across all 8 rooms + elastic bounces!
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
      const pos = new THREE.Vector3().lerpVectors(f.start, f.end, u);
      pos.y += Math.sin(u * Math.PI) * f.arcHeight;
      f.mesh.position.copy(pos);
      f.mesh.rotation.y += dt * 9;
      f.mesh.scale.setScalar(0.76 * (1 - u * 0.26));

      if (u >= 1) {
        this.scene.remove(f.mesh);
        const c3d = this.containers3D.get(f.targetContainerId);
        if (c3d) c3d.bouncePhase = 1.0;
        this.flyingItems.splice(i, 1);
      }
    }

    for (const c3d of this.containers3D.values()) {
      if (c3d.bouncePhase > 0) {
        c3d.bouncePhase = Math.max(0, c3d.bouncePhase - dt * 4.5);
        const s = 1 + Math.sin(c3d.bouncePhase * Math.PI) * 0.08;
        c3d.group.scale.set(s, 1 / Math.sqrt(s), s);
      } else {
        c3d.group.scale.set(1, 1, 1);
      }
    }

    // Subtle squash-stretch feedback on greenhouse, workshop & spa interactions
    if (this.greenhouseBounce > 0) {
      this.greenhouseBounce = Math.max(0, this.greenhouseBounce - dt * 4.2);
      const s = 1 + Math.sin(this.greenhouseBounce * Math.PI) * 0.06;
      for (const r of this.greenhouseRacks) {
        r.scale.set(0.86 * s, 0.96 / Math.sqrt(s), 0.92 * s);
      }
    }
    if (this.workshopBounce > 0) {
      this.workshopBounce = Math.max(0, this.workshopBounce - dt * 4.2);
      const s = 1 + Math.sin(this.workshopBounce * Math.PI) * 0.06;
      this.workshopGroup.scale.set(s, 1 / Math.sqrt(s), s);
    } else {
      this.workshopGroup.scale.set(1, 1, 1);
    }
    if (this.spaBounce > 0) {
      this.spaBounce = Math.max(0, this.spaBounce - dt * 4.0);
      const s = 1 + Math.sin(this.spaBounce * Math.PI) * 0.05;
      this.spaGroup.scale.set(s, 1 / Math.sqrt(s), s);
    } else {
      this.spaGroup.scale.set(1, 1, 1);
    }

    // 4. Exterior Apocalypse rain (strictly x ∈ [-13.1, -10.4]) & 3 shambling 3D zombies
    if (gameStore.getState().phase === 'apocalypse') {
      for (const r of this.rainStreaks) {
        r.mesh.position.y -= r.speed * dt;
        r.mesh.position.x -= r.speed * 0.14 * dt;
        if (r.mesh.position.y < 0.05 || r.mesh.position.x < -13.1) {
          r.mesh.position.y = 4.6;
          r.mesh.position.x = -13.0 + Math.random() * 2.55;
        }
      }
      for (const z of this.streetZombies) {
        z.group.position.z += z.dir * z.speed * dt;
        if (z.group.position.z > z.baseZ + z.range) z.dir = -1;
        if (z.group.position.z < z.baseZ - z.range) z.dir = 1;
        z.group.position.y = -0.04 + Math.abs(Math.sin(t * 3 + z.baseZ)) * 0.06;
        z.group.rotation.y = z.dir > 0 ? 0.25 : Math.PI - 0.25;
      }

      this.doorThumpClock += dt;
      if (this.doorThumpClock > 11) {
        this.doorThumpClock = 0;
        this.onFloatMsg(new THREE.Vector3(-10.0, 2.6, 2.6), '砰！三级装甲门稳如泰山', '#9ce0ff');
      }
    }

    // 5. Contextual proximity prompt + E / R actions
    const nearest = this.findNearestAction();
    gameEvents.emit('context-hint', nearest.hint);

    if (input.stockAllPressed) {
      this.performOneClickStockAll();
    }
    if (input.interactPressed) {
      nearest.action?.();
    }
  }

  private findNearestAction(): { hint: string; action?: () => void } {
    const p = this.playerGroup.position;
    const state = gameStore.getState();

    // Room 1: Armored Vault Door
    if (p.distanceTo(new THREE.Vector3(-9.1, 0, 2.6)) < 1.5) {
      return {
        hint:
          state.phase === 'apocalypse'
            ? '[E / 点击装甲门] 出门前往破败超市“零元购”补货'
            : '[E / 点击装甲门] 出门推 3D 购物车逛社区大超市扫货',
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SupermarketScene');
        },
      };
    }

    // Room 1: Security Monitor (Peephole)
    if (p.distanceTo(this.securityAnchorPos) < 1.55) {
      return {
        hint: '[E / 点击猫眼终端] 透过防盗猫眼查看门外动静（拒绝白嫖或靠谱邻居易物）',
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('open-room-event', { source: 'peephole' });
        },
      };
    }

    // Room 1: Porch Express Unloading Bay
    if (state.porchBoxes.length > 0 && p.distanceTo(this.porchBayPos) < 1.85) {
      return {
        hint: `[E / R / 点击快递箱] 拆开气闸区快递（剩余 ${state.porchBoxes.length} 箱），看 3D 物资横穿全屋自动飞入货架！`,
        action: () => this.unboxPorchCrate(),
      };
    }

    // Room 2: Hotpot Table
    if (p.distanceTo(this.hotpotGroup.position) < 1.65) {
      return {
        hint: '[E / 点击火锅] 开吃热气腾腾的末日牛油火锅配冰可乐（大幅提升幸福度！）',
        action: () => this.triggerHotpot(),
      };
    }

    // Room 2: Orange Cat
    if (p.distanceTo(this.catGroup.position) < 1.35) {
      return {
        hint: '[E / 点击橘猫] 撸一撸暖灯下的胖橘猫（呼噜噜提升幸福度）',
        action: () => this.triggerPetCat(),
      };
    }

    // Room 6: Hydroponic Greenhouse
    if (p.distanceTo(this.greenhouseAnchorPos) < 2.2) {
      return {
        hint: state.harvestedToday
          ? '🌱 今日水培脆生菜与红颜草莓已采摘，明天再来现摘吧！'
          : '[E / 点击水培架] 现摘水培脆生菜 ×2 + 温室红颜草莓 ×2，直飞 4 号大冷库！',
        action: () => this.triggerHarvestGreenhouse(),
      };
    }

    // Room 7: Shortwave Radio vs Cart Upgrade Workbench (pick whichever is closer!)
    const distRadio = p.distanceTo(this.radioAnchorPos);
    const distBench = p.distanceTo(this.workbenchAnchorPos);
    if (Math.min(distRadio, distBench) < 1.65) {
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

    // Room 8: Luxury Spa Bathtub
    if (p.distanceTo(this.spaAnchorPos) < 1.9) {
      return {
        hint: state.bathedToday
          ? '🛁 今天刚泡完恒温泡泡浴，浑身暖烘烘的！'
          : '[E / 点击泡泡浴缸] 泡个暖光恒温泡泡浴，把末日焦虑全冲走（幸福度飙升！）',
        action: () => this.triggerHotBath(),
      };
    }

    // Nearest of the 9 3D storage containers
    let closest: Container3D | null = null;
    let bestD = 2.05;
    for (const c3d of this.containers3D.values()) {
      const d = p.distanceTo(c3d.basePos);
      if (d < bestD) {
        bestD = d;
        closest = c3d;
      }
    }

    if (closest) {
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

    if (gameStore.getCartCount() > 0) {
      return { hint: '推车满载 3D 物资！按 [R] 全屋 8 室一键抛物线自动上架 · 滚轮缩放 · 右键拖拽平移视角' };
    }
    if (state.porchBoxes.length > 0) {
      return { hint: `1 号气闸间堆着 ${state.porchBoxes.length} 个快递箱！点击或按 [R] 拆箱直飞全屋货架 · 顶部可切换 8 室特写镜头` };
    }
    return {
      hint: 'WASD 逛 8 室大堡垒 · 滚轮缩放 · 右键拖拽平移 · 点顶部房间胶囊一键特写 · 点任意设施/货架互动',
    };
  }
}
