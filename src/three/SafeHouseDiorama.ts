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
  createToyOrangeCat,
  createToyShoppingCart,
  createToySurvivor,
  createToyZombie,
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
  type: 'container' | 'porch' | 'hotpot' | 'cat' | 'door';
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
  targetContainerId: string;
  started: boolean;
  popIndex: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  vy: number;
  life: number;
  maxLife: number;
}

interface RainStreak {
  mesh: THREE.Mesh;
  speed: number;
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

  private containers3D = new Map<string, Container3D>();
  private porchGroup = new THREE.Group();
  private porchBoxIds: string[] = [];

  private streetZombies: { group: THREE.Group; baseZ: number; dir: number; speed: number }[] = [];
  private overturnedCart!: THREE.Group;
  private rainGroup = new THREE.Group();
  private rainStreaks: RainStreak[] = [];
  private mistMesh!: THREE.Mesh;
  private streetLight!: THREE.PointLight;
  private ambientHemi!: THREE.HemisphereLight;
  private sunDir!: THREE.DirectionalLight;

  private flyingItems: FlyingItem3D[] = [];
  private steamPuffs: SteamPuff[] = [];
  private steamTimer = 0;
  private walkClock = 0;
  private doorThumpClock = 0;

  private onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void;

  constructor(onFloatMsg: (worldPos: THREE.Vector3, text: string, color?: string) => void) {
    this.onFloatMsg = onFloatMsg;
    this.scene.background = new THREE.Color(0x161e2b);
    this.scene.fog = new THREE.FogExp2(0x161e2b, 0.014);
    this.buildLighting();
    this.buildFloatingDioramaArchitecture();
    this.buildStorageFurniture();
    this.buildLivingCenter();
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
    // Rich dark studio atmosphere with cozy warm indoor bounce & cool blue exterior contrast
    this.ambientHemi = new THREE.HemisphereLight(0xaad4ff, 0x38281c, 0.58);
    this.scene.add(this.ambientHemi);

    this.sunDir = new THREE.DirectionalLight(0xfff0d4, 1.35);
    this.sunDir.position.set(7, 14, 9);
    this.sunDir.castShadow = true;
    this.sunDir.shadow.mapSize.set(2048, 2048);
    this.sunDir.shadow.camera.near = 2;
    this.sunDir.shadow.camera.far = 34;
    const d = 10;
    this.sunDir.shadow.camera.left = -d;
    this.sunDir.shadow.camera.right = d;
    this.sunDir.shadow.camera.top = d;
    this.sunDir.shadow.camera.bottom = -d;
    this.sunDir.shadow.bias = -0.0008;
    this.scene.add(this.sunDir);

    // Subtle cool studio rim light from back-left to separate the floating diorama slab cleanly
    const rim = new THREE.DirectionalLight(0x6ec2ff, 0.65);
    rim.position.set(-10, 8, -8);
    this.scene.add(rim);
  }

  private buildFloatingDioramaArchitecture(): void {
    const concreteMat = new THREE.MeshStandardMaterial({
      map: getConcreteWallTexture(),
      roughness: 0.82,
      metalness: 0.05,
    });
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.85, metalness: 0.08 });
    const woodMat = new THREE.MeshStandardMaterial({
      map: getWoodFloorTexture(),
      roughness: 0.34,
      metalness: 0.05,
    });

    // Floating thick diorama pedestal base (gives crisp glasses-free 3D slab silhouette!)
    const mainBase = new THREE.Mesh(new RoundedBoxGeometry(8.8, 0.68, 8.4, 3, 0.08), darkBaseMat);
    mainBase.position.set(0.2, -0.35, 0.1);
    mainBase.receiveShadow = true;
    this.scene.add(mainBase);

    // Glossy warm oak wooden room floor
    const floor = new THREE.Mesh(new RoundedBoxGeometry(8.1, 0.16, 7.7, 2, 0.03), woodMat);
    floor.position.set(0.2, -0.04, 0.1);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Back-Left Wall (z = -3.85) & Back-Right Wall (x = 4.35) — iconic cutaway bunker corner!
    const backWall = new THREE.Mesh(new RoundedBoxGeometry(8.8, 4.1, 0.42, 3, 0.05), concreteMat);
    backWall.position.set(0.2, 2.0, -3.85);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const rightWall = new THREE.Mesh(new RoundedBoxGeometry(0.42, 4.1, 8.3, 3, 0.05), concreteMat);
    rightWall.position.set(4.35, 2.0, 0.1);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);

    // Left Fortified Wall separating Safe House from Rainy Street (with stylish cutaway front end!)
    const leftWallBack = new THREE.Mesh(new RoundedBoxGeometry(0.46, 3.6, 4.9, 3, 0.05), concreteMat);
    leftWallBack.position.set(-4.0, 1.75, -1.55);
    leftWallBack.castShadow = true;
    leftWallBack.receiveShadow = true;
    this.scene.add(leftWallBack);

    const leftWallLow = new THREE.Mesh(new RoundedBoxGeometry(0.46, 1.5, 2.7, 3, 0.05), concreteMat);
    leftWallLow.position.set(-4.0, 0.72, 2.25);
    leftWallLow.castShadow = true;
    leftWallLow.receiveShadow = true;
    this.scene.add(leftWallLow);

    // Exposed industrial conduit pipes along upper back walls (matches Style B!)
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.65 });
    const pipeBack = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8.2, 10), pipeMat);
    pipeBack.rotation.z = Math.PI / 2;
    pipeBack.position.set(0.2, 3.55, -3.56);
    const pipeRight = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.6, 10), pipeMat);
    pipeRight.rotation.x = Math.PI / 2;
    pipeRight.position.set(4.06, 3.55, 0.1);
    this.scene.add(pipeBack, pipeRight);

    // Heavy Riveted Armored Vault Security Door on the left wall (clickable -> Supermarket!)
    this.doorGroup = new THREE.Group();
    this.doorGroup.position.set(-4.0, 0, -0.35);

    const doorFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.56, 2.65, 1.72, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x414b57, roughness: 0.45, metalness: 0.65 })
    );
    doorFrame.position.y = 1.32;
    const doorSlab = new THREE.Mesh(
      new RoundedBoxGeometry(0.62, 2.42, 1.42, 3, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x5c6875, roughness: 0.38, metalness: 0.72 })
    );
    doorSlab.position.y = 1.24;
    // Peephole window with warm interior glow
    const peephole = new THREE.Mesh(
      new RoundedBoxGeometry(0.66, 0.42, 0.34, 2, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0xffdf9c,
        emissive: 0xffa838,
        emissiveIntensity: 1.2,
        roughness: 0.2,
      })
    );
    peephole.position.set(0, 1.75, 0);
    // Hazard yellow-black threshold stripe at bottom!
    const hazard = new THREE.Mesh(
      new RoundedBoxGeometry(0.66, 0.24, 1.42, 2, 0.02),
      new THREE.MeshStandardMaterial({ map: getHazardStripeTexture(), roughness: 0.55 })
    );
    hazard.position.y = 0.14;

    // Warm bulkhead glowing cage lamp right over the vault door!
    const doorLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfff5d1, emissive: 0xffb84d, emissiveIntensity: 3.4 })
    );
    doorLamp.scale.set(1.2, 0.75, 1.4);
    doorLamp.position.set(-0.32, 2.82, 0);
    const doorPoint = new THREE.PointLight(0xffb44c, 1.8, 5.2, 1.6);
    doorPoint.position.set(-0.65, 2.75, 0);

    this.doorGroup.add(doorFrame, doorSlab, peephole, hazard, doorLamp, doorPoint);
    this.scene.add(this.doorGroup);
    this.registerInteractive(this.doorGroup, { type: 'door', id: 'door', object: this.doorGroup });

    // ==================== Dreamy Glowing Fairy String Lights & Twin Golden Pendant Lamps ====================
    const bulbGeo = new THREE.SphereGeometry(0.085, 12, 10);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7d6,
      emissive: 0xffb94a,
      emissiveIntensity: 3.8, // Triggers lush dreamy UnrealBloomPass halos!
      roughness: 0.15,
    });

    // Draped string light bulbs along back wall & right wall
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = -3.4 + t * 7.2;
      const sag = Math.sin(t * Math.PI * 2) * 0.24;
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(x, 3.32 - Math.abs(sag), -3.55);
      this.scene.add(b);
    }
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const z = -3.4 + t * 7.0;
      const sag = Math.sin(t * Math.PI * 2) * 0.24;
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(4.06, 3.32 - Math.abs(sag), z);
      this.scene.add(b);
    }

    // Two iconic golden suspended pendant lamps (exact Style B look!)
    for (const [lx, lz] of [
      [-1.15, -1.05],
      [1.35, -0.55],
    ]) {
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.018, 1.9, 6),
        new THREE.MeshStandardMaterial({ color: 0x262a30 })
      );
      cord.position.set(lx, 4.3, lz);
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.36, 0.26, 18, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xd99b38, roughness: 0.32, metalness: 0.4, side: THREE.DoubleSide })
      );
      shade.position.set(lx, 3.35, lz);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bulbMat);
      bulb.position.set(lx, 3.24, lz);
      const light = new THREE.PointLight(0xffbc61, 4.2, 10.5, 1.4);
      light.position.set(lx, 3.05, lz);
      this.scene.add(cord, shade, bulb, light);
    }
  }

  private buildStorageFurniture(): void {
    // Layout faithfully echoing Style B:
    // - Back-left wall: Dry-goods shelves #1 & #2
    // - Back-right wall: Commercial Double-Door Glass Freezers #1 & #2 (glowing cyan!)
    // - Front-left interior corner: Stacked translucent water bottles (`water_1`) + Snack/Cat shelf (`snack_1`)
    // - Front-right corner: Hardware & Energy rack (`hardware_1`)
    const layout: Record<string, { x: number; z: number; rotY: number }> = {
      dry_1: { x: -2.1, z: -3.15, rotY: 0 },
      dry_2: { x: 0.2, z: -3.15, rotY: 0 },
      snack_1: { x: 2.45, z: -3.15, rotY: 0 },
      freezer_1: { x: 3.45, z: -1.1, rotY: -Math.PI / 2 },
      freezer_2: { x: 3.45, z: 1.15, rotY: -Math.PI / 2 },
      water_1: { x: -2.95, z: 2.4, rotY: 0.15 },
      hardware_1: { x: 3.25, z: 2.95, rotY: -Math.PI / 2 },
    };

    for (const def of SAFE_HOUSE_CONTAINERS) {
      const pos = layout[def.id];
      const group = new THREE.Group();
      group.position.set(pos.x, 0, pos.z);
      group.rotation.y = pos.rotY;

      const itemsGroup = new THREE.Group();
      let light: THREE.PointLight | undefined;

      if (def.kind === 'freezer') {
        // Commercial Double-Door Glowing Glass Freezer (hollow interior so 3D stocked items shine through!)
        const metal = new THREE.MeshStandardMaterial({ color: 0xb5c6d6, roughness: 0.28, metalness: 0.55 });
        const darkBack = new THREE.MeshStandardMaterial({
          color: 0x3b7299,
          emissive: 0x36ace6,
          emissiveIntensity: 0.72,
          roughness: 0.28,
        });
        // Outer cabinet shell built from back + sides + top + bottom so front is open glass!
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

        // Glowing icy-blue interior back wall placed BEHIND the stocked 3D goods!
        const cavity = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.9, 0.06), darkBack);
        cavity.position.set(0, 1.28, -0.22);

        // Glowing frosty top LED bar (blooms!)
        const ledBar = new THREE.Mesh(
          new RoundedBoxGeometry(1.64, 0.11, 0.12, 2, 0.03),
          new THREE.MeshStandardMaterial({
            color: 0xe6fbff,
            emissive: 0x8ae8ff,
            emissiveIntensity: 3.0,
          })
        );
        ledBar.position.set(0, 2.18, 0.36);

        // Crystal-clear translucent double glass doors + chrome handles
        const glassMat = new THREE.MeshPhysicalMaterial({
          color: 0xc2ecff,
          transparent: true,
          opacity: 0.16,
          roughness: 0.06,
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

        // 3 internal translucent glass shelves
        for (const sy of [0.82, 1.28, 1.74]) {
          const pl = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.035, 0.56), glassMat);
          pl.position.set(0, sy, 0.08);
          group.add(pl);
        }

        // Real icy cyan point light spilling across the glossy wooden floor!
        light = new THREE.PointLight(0x74dbff, 2.3, 5.4, 1.5);
        light.position.set(0, 1.45, 1.1);
        group.add(backPlate, sideL, sideR, topCap, botBase, cavity, ledBar, light);
      } else if (def.kind === 'dry' || def.kind === 'snack' || def.kind === 'hardware') {
        // Multi-tier industrial/oak 3D storage rack
        const frameCol = def.kind === 'snack' ? 0x7d4e2b : def.kind === 'hardware' ? 0x4b5159 : 0x5d6773;
        const plankCol = def.kind === 'snack' ? 0xb57c48 : 0x87929e;
        const frameMat = new THREE.MeshStandardMaterial({ color: frameCol, roughness: 0.48, metalness: def.kind === 'snack' ? 0.08 : 0.55 });
        const plankMat = new THREE.MeshStandardMaterial({ color: plankCol, roughness: 0.44, metalness: def.kind === 'snack' ? 0.05 : 0.35 });

        const w = 1.9;
        const h = def.kind === 'hardware' ? 1.5 : 2.25;
        const d = 0.78;
        for (const px of [-w / 2 + 0.06, w / 2 - 0.06]) {
          for (const pz of [-d / 2 + 0.06, d / 2 - 0.06]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, h, 8), frameMat);
            post.position.set(px, h / 2, pz);
            group.add(post);
          }
        }
        const shelfYs = def.kind === 'hardware' ? [0.16, 0.8, 1.42] : [0.18, 0.85, 1.52, 2.18];
        for (const sy of shelfYs) {
          const plank = new THREE.Mesh(new RoundedBoxGeometry(w, 0.08, d, 2, 0.02), plankMat);
          plank.position.set(0, sy, 0);
          group.add(plank);
        }
      } else if (def.kind === 'water') {
        // Wooden floor pallet base for stacked sparkling blue mineral water bottles!
        const palletMat = new THREE.MeshStandardMaterial({ color: 0x8f6640, roughness: 0.75 });
        const base = new THREE.Mesh(new RoundedBoxGeometry(1.75, 0.14, 1.35, 2, 0.02), palletMat);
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

  private buildLivingCenter(): void {
    const { group } = createHotpotTableSet();
    group.position.set(0.05, 0, 0.55);
    this.hotpotGroup = group;
    this.scene.add(group);
    this.registerInteractive(group, { type: 'hotpot', id: 'hotpot', object: group });

    this.catGroup = createToyOrangeCat();
    this.catGroup.position.set(-1.12, 0.05, 1.05);
    this.catGroup.rotation.y = 0.75;
    this.scene.add(this.catGroup);
    this.registerInteractive(this.catGroup, { type: 'cat', id: 'cat', object: this.catGroup });
  }

  private buildStreetOutside(): void {
    // Wet cobblestone exterior sidewalk slab right outside the bunker wall (matches Style B!)
    const streetMat = new THREE.MeshStandardMaterial({
      map: getCobbleStreetTexture(),
      roughness: 0.28, // Wet glossy sheen!
      metalness: 0.14,
    });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(2.8, 0.58, 8.2, 3, 0.07), streetMat);
    slab.position.set(-5.6, -0.34, 0.1);
    slab.receiveShadow = true;
    this.scene.add(slab);

    // Glossy rain puddle disks
    const puddleMat = new THREE.MeshPhysicalMaterial({
      color: 0x325a82,
      roughness: 0.06,
      metalness: 0.3,
      transparent: true,
      opacity: 0.78,
    });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.02, 20), puddleMat);
    p1.scale.set(1.1, 1, 1.45);
    p1.position.set(-5.5, -0.04, 1.5);
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 18), puddleMat);
    p2.position.set(-5.7, -0.04, -1.8);
    this.scene.add(p1, p2);

    // Overturned wire shopping cart on the front edge of the exterior street!
    const { group: oCart } = createToyShoppingCart();
    oCart.position.set(-5.15, 0.22, 3.15);
    oCart.rotation.set(0.35, 0.5, 1.38);
    this.overturnedCart = oCart;
    this.scene.add(oCart);

    // Cold moonlight/storm light on exterior street
    this.streetLight = new THREE.PointLight(0x63b5ff, 2.2, 8.5, 1.4);
    this.streetLight.position.set(-6.0, 3.6, 0.8);
    this.scene.add(this.streetLight);

    // Soft atmospheric cold mist glow plane on exterior street
    this.mistMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 7.6),
      new THREE.MeshBasicMaterial({ color: 0x62b2ff, transparent: true, opacity: 0.09, depthWrite: false })
    );
    this.mistMesh.rotation.x = -Math.PI / 2;
    this.mistMesh.position.set(-5.6, 0.25, 0.2);
    this.scene.add(this.mistMesh);

    // Two adorable-creepy stylized 3D toy zombies shambling outside the armored vault door!
    const zConfigs = [
      { x: -5.65, z: -1.1, dir: 1, speed: 0.52 },
      { x: -5.15, z: 1.65, dir: -1, speed: 0.44 },
    ];
    for (const cfg of zConfigs) {
      const zGroup = createToyZombie();
      zGroup.position.set(cfg.x, -0.04, cfg.z);
      zGroup.rotation.y = Math.PI * 0.45;
      this.scene.add(zGroup);
      this.streetZombies.push({ group: zGroup, baseZ: cfg.z, dir: cfg.dir, speed: cfg.speed });
    }

    // Animated falling rain streaks strictly on the exterior street
    const rainMat = new THREE.MeshBasicMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.48 });
    const rainGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.55, 4);
    for (let i = 0; i < 34; i++) {
      const mesh = new THREE.Mesh(rainGeo, rainMat);
      mesh.position.set(-6.8 + Math.random() * 2.1, Math.random() * 4.2, -3.4 + Math.random() * 6.8);
      mesh.rotation.z = -0.14;
      this.rainGroup.add(mesh);
      this.rainStreaks.push({ mesh, speed: 6.5 + Math.random() * 3.5 });
    }
    this.scene.add(this.rainGroup);
  }

  private buildPlayerAndCart(): void {
    this.playerGroup = createToySurvivor();
    this.playerGroup.position.set(-0.95, 0.04, -0.95);
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-1.65, 0.04, -0.65);
    this.scene.add(this.cartCtrl.group);
  }

  /**
   * Rebuilds actual 3D physical stocked items on every 3D shelf, inside glass freezers,
   * stacked water pallets, and express delivery boxes right inside the doorway!
   */
  public syncWithStore(): void {
    const state = gameStore.getState();

    // 1. Rebuild visible 3D stocked goods inside each container
    for (const [id, c3d] of this.containers3D.entries()) {
      c3d.itemsGroup.clear();
      const stockMap = state.containers[id] ?? {};
      const entries = Object.entries(stockMap).filter(([, qty]) => (qty ?? 0) > 0) as [ItemId, number][];

      // Expand into neat visual 3D items across shelves (capped cleanly per container for 60 FPS)
      const visualList: { itemId: ItemId; row: number }[] = [];
      for (const [itemId, qty] of entries) {
        const def = ITEM_MAP[itemId];
        const copies = Math.min(qty, c3d.def.kind === 'water' ? 4 : 3);
        for (let k = 0; k < copies; k++) {
          visualList.push({ itemId, row: def.shelfRow });
        }
      }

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
          c3d.light.intensity = entries.length > 0 ? 2.6 : 1.3;
        }
      } else if (c3d.def.kind === 'water') {
        // Stack glowing blue water cases & 5L jugs in pyramids right on the floor pallet!
        visualList.slice(0, 8).forEach((v, idx) => {
          const layer = Math.floor(idx / 4);
          const posInLayer = idx % 4;
          const col = posInLayer % 2;
          const row = Math.floor(posInLayer / 2);
          const m = createItemModel(v.itemId);
          m.scale.setScalar(0.88);
          m.position.set(-0.38 + col * 0.74, 0.14 + layer * 0.44, -0.26 + row * 0.54);
          c3d.itemsGroup.add(m);
        });
      } else {
        // Dry, Snack, Hardware racks (hardware uses upper visible tiers y=1.46 & y=0.84!)
        const shelfYs = c3d.def.kind === 'hardware' ? [1.46, 0.84] : [1.56, 0.89, 0.22];
        const rowCounters = [0, 0, 0];
        for (const v of visualList) {
          const r = Math.min(shelfYs.length - 1, v.row);
          const idx = rowCounters[r]++;
          if (idx >= 4) continue;
          const m = createItemModel(v.itemId);
          m.scale.setScalar(c3d.def.kind === 'hardware' ? 0.76 : 0.68);
          m.position.set(-0.6 + idx * 0.42, shelfYs[r], 0.04);
          c3d.itemsGroup.add(m);
        }
      }
    }

    // 2. Cart cargo visual tier
    const cartCount = gameStore.getCartCount();
    this.cartCtrl.setFillTier(cartCount === 0 ? 0 : cartCount < 10 ? 1 : 2);

    // 3. Porch express delivery cardboard boxes right inside the bunker door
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
      const col = idx % 2;
      const layer = Math.floor(idx / 2);
      parcel.position.set(-2.45 + col * 0.74, 0.04 + Math.min(layer, 2) * 0.54, -1.15 + (layer % 2) * 0.14);
      parcel.rotation.y = (idx % 3 - 1) * 0.14;
      this.porchGroup.add(parcel);
      this.porchBoxIds.push(box.id);
      this.registerInteractive(parcel, { type: 'porch', id: box.id, object: parcel });
    });

    // 4. Pre-Apocalypse vs Apocalypse street lighting, rain, and zombies!
    const isApoc = state.phase === 'apocalypse';
    this.rainGroup.visible = isApoc;
    this.overturnedCart.visible = isApoc;
    this.mistMesh.visible = isApoc;
    for (const z of this.streetZombies) {
      z.group.visible = isApoc;
    }
    this.streetLight.color.setHex(isApoc ? 0x5dbbff : 0xffe4b8);
    this.streetLight.intensity = isApoc ? 2.9 : 1.5;
    this.sunDir.intensity = isApoc ? 0.95 : 1.45;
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
      case 'porch':
        this.unboxPorchCrate(target.id);
        break;
      case 'hotpot':
        this.triggerHotpot();
        break;
      case 'cat':
        this.triggerPetCat();
        break;
    }
  }

  public performOneClickStockAll(targetContainerId?: string): void {
    if (gameStore.getCartCount() <= 0) {
      if (gameStore.getState().porchBoxes.length > 0 && !targetContainerId) {
        this.unboxPorchCrate();
        return;
      }
      gameStore.notifyToast('推车是空的！点击左侧防盗门去超市扫货，或按 P 手机网购吧');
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

    const origin = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.7, 0));
    this.launchFlying3DItems(origin, transfers, prevTiers);
    const totalMoved = transfers.reduce((s, t) => s + t.count, 0);
    gameStore.notifyToast(`✨ 一键归位 ${totalMoved} 件 3D 物资！货架与冰柜肉眼可见变满啦`);
  }

  private unboxPorchCrate(boxId?: string): void {
    const res = gameStore.unboxPorchCrate(boxId);
    if (!res) {
      gameStore.notifyToast('门口暂无待拆快递箱，按 P 手机网购立刻闪电送达！');
      return;
    }
    sfx.playUnbox();
    const origin = new THREE.Vector3(-2.9, 0.75, -1.2);
    this.onFloatMsg(origin.clone().add(new THREE.Vector3(0, 0.8, 0)), `📦 拆箱！${res.boxLabel}`, '#ffe594');
    this.launchFlying3DItems(origin, res.transfers);

    if (res.transfers.length > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，物资正以 3D 抛物线自动飞入货架与双门大冰柜！`);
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
          end: target.basePos.clone().add(new THREE.Vector3(0, 1.35, 0)),
          delay: idx * 0.08 + k * 0.055,
          elapsed: 0,
          duration: 0.44,
          targetContainerId: tr.targetContainerId,
          started: false,
          popIndex: popCounter++,
        });
      }

      window.setTimeout(() => {
        const item = ITEM_MAP[tr.itemId];
        this.onFloatMsg(target.basePos.clone().add(new THREE.Vector3(0, 2.5, 0)), `+${tr.count} ${item.name}`, '#ffea94');

        const newTier = gameStore.getContainerFillTier(tr.targetContainerId);
        if (prevTiers && (prevTiers.get(tr.targetContainerId) ?? 0) < 3 && newTier >= 3 && !chimePlayed) {
          chimePlayed = true;
          sfx.playFullChime();
          this.onFloatMsg(target.basePos.clone().add(new THREE.Vector3(0, 3.0, 0)), '★ 满溢爆仓！', '#8effb2');
        }
      }, (idx * 80 + 360));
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

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [];
    const state = gameStore.getState();

    for (const [id, c3d] of this.containers3D.entries()) {
      const used = gameStore.getContainerCount(id);
      const tier = gameStore.getContainerFillTier(id);
      const topY = c3d.def.kind === 'water' ? 1.35 : c3d.def.kind === 'hardware' ? 1.85 : 2.65;
      labels.push({
        id: `lbl_${id}`,
        position: c3d.basePos.clone().add(new THREE.Vector3(0, topY, 0)),
        text: `${c3d.def.shortName} ${used}/${c3d.def.capacity}`,
        className: tier >= 3 ? 'chip-full' : c3d.def.kind === 'freezer' ? 'chip-ice' : undefined,
      });
    }

    if (state.porchBoxes.length > 0) {
      labels.push({
        id: 'lbl_porch',
        position: new THREE.Vector3(-2.1, 1.45, -1.15),
        text: `📦 待拆快递 ×${state.porchBoxes.length}`,
      });
    }

    const isApoc = state.phase === 'apocalypse';
    labels.push({
      id: 'lbl_door',
      position: new THREE.Vector3(-4.0, 3.15, -0.35),
      text: isApoc ? '⚠️ 外出零元购' : '🛒 逛社区超市',
      className: isApoc ? 'chip-apoc' : 'chip-door',
    });

    return labels;
  }

  public update(dt: number, input: { moveX: number; moveZ: number; interactPressed: boolean; stockAllPressed: boolean }): void {
    // 1. Move survivor cleanly inside cozy wooden room bounds
    if (input.moveX !== 0 || input.moveZ !== 0) {
      const speed = 4.2;
      this.playerGroup.position.x = THREE.MathUtils.clamp(this.playerGroup.position.x + input.moveX * speed * dt, -3.25, 2.35);
      this.playerGroup.position.z = THREE.MathUtils.clamp(this.playerGroup.position.z + input.moveZ * speed * dt, -2.15, 2.95);

      const targetYaw = Math.atan2(input.moveX, input.moveZ);
      this.playerGroup.rotation.y = targetYaw;

      this.walkClock += dt * 12;
      this.playerGroup.position.y = 0.04 + Math.abs(Math.sin(this.walkClock)) * 0.1;

      // Rolling shopping cart smoothly follows behind survivor
      const desiredCartX = this.playerGroup.position.x - input.moveX * 0.95;
      const desiredCartZ = this.playerGroup.position.z - input.moveZ * 0.95;
      this.cartCtrl.group.position.x = THREE.MathUtils.lerp(this.cartCtrl.group.position.x, desiredCartX, Math.min(1, dt * 6.5));
      this.cartCtrl.group.position.z = THREE.MathUtils.lerp(this.cartCtrl.group.position.z, desiredCartZ, Math.min(1, dt * 6.5));
      this.cartCtrl.group.rotation.y = targetYaw - Math.PI / 2;
    } else {
      this.playerGroup.position.y = THREE.MathUtils.lerp(this.playerGroup.position.y, 0.04, Math.min(1, dt * 10));
    }

    // 2. Cute breathing cat & rising glowing hotpot steam spheres
    const t = performance.now() * 0.0025;
    this.catGroup.scale.set(1 + Math.sin(t) * 0.025, 1 - Math.sin(t) * 0.025, 1 + Math.sin(t) * 0.025);
    const tail = this.catGroup.getObjectByName('cat_tail');
    if (tail) tail.rotation.z = Math.sin(t * 1.8) * 0.25;

    this.steamTimer += dt;
    if (this.steamTimer > 0.22) {
      this.steamTimer = 0;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.08 + Math.random() * 0.05, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfff5dc, transparent: true, opacity: 0.42 })
      );
      puff.position.set(0.05 + (Math.random() - 0.5) * 0.34, 0.84, 0.55 + (Math.random() - 0.5) * 0.34);
      this.scene.add(puff);
      this.steamPuffs.push({ mesh: puff, vy: 0.65 + Math.random() * 0.25, life: 0, maxLife: 1.35 });
    }
    for (let i = this.steamPuffs.length - 1; i >= 0; i--) {
      const p = this.steamPuffs[i];
      p.life += dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.scale.setScalar(1 + p.life * 1.1);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.42 * (1 - p.life / p.maxLife));
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.steamPuffs.splice(i, 1);
      }
    }

    // 3. Parabolic 3D flying stocking items + elastic shelf bounce!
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
      pos.y += Math.sin(u * Math.PI) * 2.15;
      f.mesh.position.copy(pos);
      f.mesh.rotation.y += dt * 9;
      f.mesh.scale.setScalar(0.75 * (1 - u * 0.28));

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

    // 4. Exterior Apocalypse rain & shambling 3D toy zombies
    if (gameStore.getState().phase === 'apocalypse') {
      for (const r of this.rainStreaks) {
        r.mesh.position.y -= r.speed * dt;
        r.mesh.position.x -= r.speed * 0.16 * dt;
        if (r.mesh.position.y < 0.05) {
          r.mesh.position.y = 4.2;
          r.mesh.position.x = -6.8 + Math.random() * 2.1;
        }
      }
      for (const z of this.streetZombies) {
        z.group.position.z += z.dir * z.speed * dt;
        if (z.group.position.z > z.baseZ + 1.4) z.dir = -1;
        if (z.group.position.z < z.baseZ - 1.4) z.dir = 1;
        z.group.position.y = -0.04 + Math.abs(Math.sin(t * 3 + z.baseZ)) * 0.06;
        z.group.rotation.y = z.dir > 0 ? 0.25 : Math.PI - 0.25;
      }

      this.doorThumpClock += dt;
      if (this.doorThumpClock > 11) {
        this.doorThumpClock = 0;
        this.onFloatMsg(new THREE.Vector3(-4.0, 2.5, -0.35), '砰！三级装甲门稳如泰山', '#9ce0ff');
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

    // Armored Vault Door
    if (p.distanceTo(new THREE.Vector3(-3.3, 0, -0.35)) < 1.55) {
      return {
        hint:
          state.phase === 'apocalypse'
            ? '[E / 点击大门] 出门前往破败超市“零元购”补货'
            : '[E / 点击大门] 出门推 3D 购物车逛社区大超市扫货',
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SupermarketScene');
        },
      };
    }

    // Porch express boxes
    if (state.porchBoxes.length > 0 && p.distanceTo(new THREE.Vector3(-2.75, 0, -1.25)) < 1.8) {
      return {
        hint: `[E / 点击快递箱] 拆开门口快递（剩余 ${state.porchBoxes.length} 箱），看 3D 物资自动飞入冰柜货架！`,
        action: () => this.unboxPorchCrate(),
      };
    }

    // Hotpot Table
    if (p.distanceTo(this.hotpotGroup.position) < 1.55) {
      return {
        hint: '[E / 点击火锅] 开吃热气腾腾的末日火锅配冰可乐（大幅提升幸福度！）',
        action: () => this.triggerHotpot(),
      };
    }

    // Orange Cat
    if (p.distanceTo(this.catGroup.position) < 1.35) {
      return {
        hint: '[E / 点击橘猫] 撸一撸暖灯下的胖橘猫（呼噜噜提升幸福度）',
        action: () => this.triggerPetCat(),
      };
    }

    // Nearest 3D storage container
    let closest: Container3D | null = null;
    let bestD = 2.15;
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
      return { hint: '推车满载 3D 物资！按 [R] 全屋一键抛物线飞入自动上架，移动鼠标可体验裸眼 3D 视差！' };
    }
    if (state.porchBoxes.length > 0) {
      return { hint: `家门口堆着 ${state.porchBoxes.length} 个大宗快递箱！直接点击或按 [R] 立刻拆箱飞入货架！` };
    }
    return { hint: 'WASD 移动 · 轻移鼠标感受裸眼 3D 视差 · 点击任意货架/双门冰柜看发光 3D 陈列橱窗 · 点击左侧防盗门逛超市' };
  }
}
