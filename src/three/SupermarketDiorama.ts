import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { sfx } from '../audio/sfx';
import { ITEM_MAP, type ContainerKind, type ItemId } from '../data/items';
import { gameEvents } from '../events/gameEvents';
import { gameStore } from '../state/gameStore';
import { createToyShoppingCart, createToySurvivor, createToyZombie } from './actors';
import { createItemModel } from './itemModels';
import { getConcreteWallTexture, getMarketTileTexture } from './materials';
import type { WorldLabelDef } from './SafeHouseDiorama';

export interface MarketInteractiveTarget {
  type: 'aisle' | 'exit';
  id: string;
}

interface Aisle3D {
  id: string;
  label: string;
  kind: ContainerKind;
  pos: THREE.Vector3;
  items: ItemId[];
  stockLeft: number;
  maxStock: number;
  backroomOnly?: boolean;
  group: THREE.Group;
  goodsGroup: THREE.Group;
  bouncePhase: number;
}

interface PatrolZombie3D {
  group: THREE.Group;
  cone: THREE.Mesh;
  home: THREE.Vector3;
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

export class SupermarketDiorama {
  public readonly scene = new THREE.Scene();
  public readonly interactiveMeshes: THREE.Object3D[] = [];
  public readonly targetMap = new Map<THREE.Object3D, MarketInteractiveTarget>();

  private playerGroup!: THREE.Group;
  private cartCtrl!: { group: THREE.Group; setFillTier: (tier: 0 | 1 | 2) => void };
  private aisles: Aisle3D[] = [];
  private zombies: PatrolZombie3D[] = [];
  private flyingItems: FlyingCartItem[] = [];

  private activeAlarm: { pos: THREE.Vector3; timer: number; mesh: THREE.Group; ring: THREE.Mesh } | null = null;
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
    this.aisles = [];
    this.zombies = [];
    this.flyingItems = [];
    this.activeAlarm = null;
    this.batCooldown = 0;
    this.playerInvuln = 0;

    this.isApoc = gameStore.getState().phase === 'apocalypse';
    this.scene.background = new THREE.Color(this.isApoc ? 0x111924 : 0x1b2533);
    this.scene.fog = new THREE.FogExp2(this.isApoc ? 0x111924 : 0x1b2533, 0.013);
    this.buildLighting();
    this.buildArchitecture();
    this.buildAisles();
    if (this.isApoc) {
      this.buildZombies();
    }
    this.buildPlayer();
  }

  private registerInteractive(obj: THREE.Object3D, target: MarketInteractiveTarget): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        this.interactiveMeshes.push(child);
        this.targetMap.set(child, target);
      }
    });
  }

  private buildLighting(): void {
    const hemi = new THREE.HemisphereLight(
      this.isApoc ? 0x5ca4e6 : 0xfff5e0,
      this.isApoc ? 0x162230 : 0x594d42,
      this.isApoc ? 0.65 : 1.05
    );
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(this.isApoc ? 0x8ad0ff : 0xfff3db, this.isApoc ? 0.95 : 1.55);
    dir.position.set(8, 15, 9);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const d = 10;
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    dir.shadow.bias = -0.0008;
    this.scene.add(dir);

    // Overhead glowing store light tubes
    const tubeMat = new THREE.MeshStandardMaterial({
      color: this.isApoc ? 0x99e6ff : 0xfff8e6,
      emissive: this.isApoc ? 0x3ebfff : 0xffdf99,
      emissiveIntensity: this.isApoc ? 2.4 : 2.8,
    });
    for (const [lx, lz] of [
      [-1.5, -1.6],
      [1.8, -1.6],
      [-1.5, 1.5],
      [1.8, 1.5],
    ]) {
      const tube = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.08, 0.14, 2, 0.02), tubeMat);
      tube.position.set(lx, 3.6, lz);
      const pt = new THREE.PointLight(this.isApoc ? 0x5cc5ff : 0xffebc2, this.isApoc ? 1.8 : 2.4, 9, 1.5);
      pt.position.set(lx, 3.3, lz);
      this.scene.add(tube, pt);
    }
  }

  private buildArchitecture(): void {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x202a36, roughness: 0.85 });
    const wallMat = new THREE.MeshStandardMaterial({ map: getConcreteWallTexture(), roughness: 0.78 });
    const floorMat = new THREE.MeshStandardMaterial({
      map: getMarketTileTexture(this.isApoc),
      roughness: this.isApoc ? 0.36 : 0.44,
    });

    // Floating supermarket diorama pedestal slab
    const base = new THREE.Mesh(new RoundedBoxGeometry(11.4, 0.65, 8.2, 3, 0.08), baseMat);
    base.position.set(0.3, -0.34, 0);
    base.receiveShadow = true;
    this.scene.add(base);

    const floor = new THREE.Mesh(new RoundedBoxGeometry(10.8, 0.14, 7.6, 2, 0.03), floorMat);
    floor.position.set(0.3, -0.02, 0);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Cutaway back walls
    const backWall = new THREE.Mesh(new RoundedBoxGeometry(11.2, 3.6, 0.4, 3, 0.05), wallMat);
    backWall.position.set(0.3, 1.8, -3.85);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const rightWall = new THREE.Mesh(new RoundedBoxGeometry(0.4, 3.6, 8.0, 3, 0.05), wallMat);
    rightWall.position.set(5.8, 1.8, 0);
    rightWall.castShadow = true;
    rightWall.receiveShadow = true;
    this.scene.add(rightWall);

    // Glowing Green Exit Pad (Return to Safe House!)
    const exitGroup = new THREE.Group();
    exitGroup.position.set(-4.35, 0.06, 0.2);
    const pad = new THREE.Mesh(
      new RoundedBoxGeometry(1.3, 0.1, 2.2, 2, 0.03),
      new THREE.MeshStandardMaterial({
        color: 0x3eb866,
        emissive: 0x2bd668,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      })
    );
    exitGroup.add(pad);
    this.scene.add(exitGroup);
    this.registerInteractive(exitGroup, { type: 'exit', id: 'exit' });

    // Backroom Cold Storage highlight zone on the right side
    const backZone = new THREE.Mesh(
      new RoundedBoxGeometry(2.3, 0.05, 6.8, 2, 0.02),
      new THREE.MeshStandardMaterial({
        color: this.isApoc ? 0x265c85 : 0x453d35,
        emissive: this.isApoc ? 0x1b6aa3 : 0x000000,
        emissiveIntensity: this.isApoc ? 0.5 : 0,
        roughness: 0.4,
      })
    );
    backZone.position.set(4.15, 0.06, 0);
    this.scene.add(backZone);

    if (this.isApoc) {
      const { group: cart } = createToyShoppingCart();
      cart.position.set(-0.2, 0.22, 0.1);
      cart.rotation.set(0.3, 0.7, 1.42);
      this.scene.add(cart);
    }
  }

  private buildAisles(): void {
    const headerColors: Record<ContainerKind, number> = {
      freezer: 0x4bc3f7,
      dry: 0xf09738,
      snack: 0xb662d9,
      water: 0x3b8ce0,
      hardware: 0xe35244,
    };

    const specs: Omit<Aisle3D, 'group' | 'goodsGroup' | 'stockLeft' | 'bouncePhase'>[] = [
      {
        id: 'aisle_freezer_1',
        label: '肥牛可乐冷柜',
        kind: 'freezer',
        pos: new THREE.Vector3(-1.85, 0, -2.35),
        items: ['iced_cola', 'beef_rolls', 'orange_juice', 'shrimp_paste'],
        maxStock: 10,
      },
      {
        id: 'aisle_freezer_2',
        label: '火锅午餐肉冷柜',
        kind: 'freezer',
        pos: new THREE.Vector3(1.15, 0, -2.35),
        items: ['luncheon_meat', 'frozen_dumplings', 'self_hotpot', 'hotpot_base'],
        maxStock: 10,
      },
      {
        id: 'aisle_dry',
        label: '粮油大米泡面区',
        kind: 'dry',
        pos: new THREE.Vector3(-1.85, 0, 0.25),
        items: ['rice_sack', 'cooking_oil', 'instant_noodles', 'canned_peach'],
        maxStock: 10,
      },
      {
        id: 'aisle_snack',
        label: '零食橘猫娱乐区',
        kind: 'snack',
        pos: new THREE.Vector3(1.15, 0, 0.25),
        items: ['potato_chips', 'luosifen', 'chocolate_bar', 'cat_food', 'cat_can', 'game_cart'],
        maxStock: 10,
      },
      {
        id: 'aisle_water',
        label: '整箱矿泉水批发',
        kind: 'water',
        pos: new THREE.Vector3(-1.85, 0, 2.55),
        items: ['water_case', 'water_jug'],
        maxStock: 10,
      },
      {
        id: 'aisle_hardware',
        label: '能源五金应急区',
        kind: 'hardware',
        pos: new THREE.Vector3(1.15, 0, 2.55),
        items: ['gas_can', 'battery_pack', 'medkit', 'alarm_clock'],
        maxStock: 8,
      },
      {
        id: 'aisle_backroom_1',
        label: '后仓精品和牛柜',
        kind: 'freezer',
        pos: new THREE.Vector3(4.15, 0, -1.5),
        items: ['beef_rolls', 'shrimp_paste', 'iced_cola', 'self_hotpot'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'aisle_backroom_2',
        label: '后仓应急储能仓',
        kind: 'hardware',
        pos: new THREE.Vector3(4.15, 0, 1.65),
        items: ['battery_pack', 'gas_can', 'game_cart', 'cat_can', 'medkit'],
        maxStock: 10,
        backroomOnly: true,
      },
    ];

    for (const s of specs) {
      const locked = Boolean(s.backroomOnly && !this.isApoc);
      const group = new THREE.Group();
      group.position.copy(s.pos);

      const frame = new THREE.Mesh(
        new RoundedBoxGeometry(2.1, 1.45, 0.92, 3, 0.05),
        new THREE.MeshStandardMaterial({
          color: locked ? 0x3b424c : 0x5c6a7a,
          roughness: 0.42,
          metalness: 0.35,
        })
      );
      frame.position.y = 0.72;

      // Glowing colored category top banner
      const banner = new THREE.Mesh(
        new RoundedBoxGeometry(2.12, 0.2, 0.96, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color: locked ? 0x555e69 : headerColors[s.kind],
          emissive: locked ? 0x000000 : headerColors[s.kind],
          emissiveIntensity: locked ? 0 : 0.65,
          roughness: 0.3,
        })
      );
      banner.position.y = 1.48;

      const goodsGroup = new THREE.Group();
      group.add(frame, banner, goodsGroup);

      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      const aisle: Aisle3D = {
        ...s,
        stockLeft: locked ? 0 : s.maxStock,
        group,
        goodsGroup,
        bouncePhase: 0,
      };
      this.refreshAisle3DGoods(aisle);
      this.scene.add(group);
      this.registerInteractive(group, { type: 'aisle', id: s.id });
      this.aisles.push(aisle);
    }
  }

  private refreshAisle3DGoods(aisle: Aisle3D): void {
    aisle.goodsGroup.clear();
    if (aisle.stockLeft <= 0) return;

    const visibleCount = Math.min(4, Math.ceil((aisle.stockLeft / aisle.maxStock) * 4));
    for (let i = 0; i < visibleCount; i++) {
      const id = aisle.items[i % aisle.items.length];
      const m = createItemModel(id);
      m.scale.setScalar(0.68);
      m.position.set(-0.68 + i * 0.45, 1.58, 0);
      aisle.goodsGroup.add(m);
    }
  }

  private buildZombies(): void {
    const specs: { x: number; z: number; axis: 'x' | 'z'; range: number; speed: number }[] = [
      { x: -0.35, z: -1.05, axis: 'x', range: 2.3, speed: 1.05 },
      { x: 2.75, z: 0.2, axis: 'z', range: 2.2, speed: 0.95 },
    ];

    for (const s of specs) {
      const group = createToyZombie();
      group.position.set(s.x, 0.04, s.z);

      // Glowing translucent crimson 3D floor vision cone so dodging is fair & crystal clear!
      const coneGeo = new THREE.CircleGeometry(2.2, 20, -0.46, 0.92);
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

      this.scene.add(group);
      this.zombies.push({
        group,
        cone,
        home: new THREE.Vector3(s.x, 0.04, s.z),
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
    this.playerGroup.position.set(-3.55, 0.04, 0.2);
    this.scene.add(this.playerGroup);

    this.cartCtrl = createToyShoppingCart();
    this.cartCtrl.group.position.set(-4.15, 0.04, 0.55);
    this.scene.add(this.cartCtrl.group);
    this.syncCartVisual();
  }

  public syncCartVisual(): void {
    const count = gameStore.getCartCount();
    this.cartCtrl.setFillTier(count === 0 ? 0 : count < 10 ? 1 : 2);
  }

  public handleObjectClick(target: MarketInteractiveTarget): void {
    if (target.type === 'exit') {
      sfx.playOpenFridge();
      gameEvents.emit('travel-scene', 'SafeHouseScene');
      return;
    }
    const aisle = this.aisles.find((a) => a.id === target.id);
    if (!aisle) return;
    if (this.playerGroup.position.distanceTo(aisle.pos) < 3.4) {
      this.sweepAisle(aisle);
    } else {
      gameStore.notifyToast('走近这排 3D 货架按 [E] 或点击，就能连扫装车！');
    }
  }

  private sweepAisle(aisle: Aisle3D): void {
    if (aisle.backroomOnly && !this.isApoc) {
      gameStore.notifyToast('后仓冷库灾前禁止入内！推进到 Day 1 末日后即可免费“零元购”！');
      return;
    }
    if (aisle.stockLeft <= 0) {
      gameStore.notifyToast(`【${aisle.label}】已被你搬空啦！去下一排货架或推车回安全屋吧`);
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
      fly.scale.setScalar(0.65);
      const startPos = aisle.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.7, 0));
      fly.position.copy(startPos);
      this.scene.add(fly);
      this.flyingItems.push({ mesh: fly, start: startPos, elapsed: 0, duration: 0.34 });

      this.onFloatMsg(
        aisle.pos.clone().add(new THREE.Vector3(0, 2.25 + i * 0.38, 0)),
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
        this.onFloatMsg(aisle.pos.clone().add(new THREE.Vector3(0, 2.75, 0)), '✓ 整排货架扫空！', '#8effb2');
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
    target.x = THREE.MathUtils.clamp(target.x, -3.4, 4.8);
    target.z = THREE.MathUtils.clamp(target.z, -3.0, 3.0);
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

    this.activeAlarm = { pos: target, timer: 5.5, mesh, ring };
    this.onFloatMsg(target.clone().add(new THREE.Vector3(0, 1.2, 0)), '⏰ 叮铃铃！引开丧尸', '#ffe878');
    gameStore.notifyToast(used ? '⏰ 丢出发条闹钟！丧尸已被声音吸引过去，快趁机搬空冷库！' : '⏰ 丢出应急小石子制造声响引开丧尸！');
  }

  public swingBat(): void {
    if (this.batCooldown > 0) return;
    this.batCooldown = 0.45;
    sfx.playBonk();

    // Glowing shockwave slash ring
    const slash = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.45, 22),
      new THREE.MeshBasicMaterial({ color: 0xfff0b5, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    slash.rotation.x = -Math.PI / 2;
    slash.position.set(this.playerGroup.position.x, 0.55, this.playerGroup.position.z);
    this.scene.add(slash);
    window.setTimeout(() => this.scene.remove(slash), 160);

    for (const z of this.zombies) {
      const dist = z.group.position.distanceTo(this.playerGroup.position);
      if (dist < 2.2) {
        const push = z.group.position.clone().sub(this.playerGroup.position).setY(0).normalize();
        z.group.position.add(push.multiplyScalar(1.55));
        z.group.position.x = THREE.MathUtils.clamp(z.group.position.x, -3.0, 4.9);
        z.group.position.z = THREE.MathUtils.clamp(z.group.position.z, -3.0, 3.0);
        z.stunTimer = 3.2;
        this.onFloatMsg(z.group.position.clone().add(new THREE.Vector3(0, 1.6, 0)), 'BONK! 敲晕 3 秒', '#ffe278');
      }
    }
  }

  public getWorldLabels(): WorldLabelDef[] {
    const labels: WorldLabelDef[] = [
      {
        id: 'lbl_exit',
        position: new THREE.Vector3(-4.35, 1.2, 0.2),
        text: '🏠 返回安全屋 [E]',
        className: 'chip-full',
      },
    ];

    for (const a of this.aisles) {
      const locked = Boolean(a.backroomOnly && !this.isApoc);
      labels.push({
        id: `lbl_${a.id}`,
        position: a.pos.clone().add(new THREE.Vector3(0, 2.2, 0)),
        text: locked
          ? `🔒 ${a.label} (灾后开放)`
          : a.stockLeft > 0
            ? `${a.label} (${a.stockLeft})`
            : `${a.label} [已扫空!]`,
        className: a.stockLeft > 0 && this.isApoc ? 'chip-full' : a.kind === 'freezer' ? 'chip-ice' : undefined,
      });
    }
    return labels;
  }

  public update(
    dt: number,
    input: { moveX: number; moveZ: number; interactPressed: boolean; alarmPressed: boolean; batPressed: boolean }
  ): void {
    if (this.batCooldown > 0) this.batCooldown = Math.max(0, this.batCooldown - dt);
    if (this.playerInvuln > 0) this.playerInvuln = Math.max(0, this.playerInvuln - dt);

    // 1. Move survivor cleanly inside supermarket diorama
    const maxX = this.isApoc ? 4.95 : 2.6;
    if (input.moveX !== 0 || input.moveZ !== 0) {
      const speed = 4.6;
      this.playerGroup.position.x = THREE.MathUtils.clamp(this.playerGroup.position.x + input.moveX * speed * dt, -4.45, maxX);
      this.playerGroup.position.z = THREE.MathUtils.clamp(this.playerGroup.position.z + input.moveZ * speed * dt, -3.2, 3.2);

      const yaw = Math.atan2(input.moveX, input.moveZ);
      this.playerGroup.rotation.y = yaw;
      this.walkClock += dt * 12;
      this.playerGroup.position.y = 0.04 + Math.abs(Math.sin(this.walkClock)) * 0.1;

      const cx = this.playerGroup.position.x - input.moveX * 0.95;
      const cz = this.playerGroup.position.z - input.moveZ * 0.95;
      this.cartCtrl.group.position.x = THREE.MathUtils.lerp(this.cartCtrl.group.position.x, cx, Math.min(1, dt * 6.5));
      this.cartCtrl.group.position.z = THREE.MathUtils.lerp(this.cartCtrl.group.position.z, cz, Math.min(1, dt * 6.5));
      this.cartCtrl.group.rotation.y = yaw - Math.PI / 2;
    }

    // 2. Flying items into shopping cart + aisle bounce
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      f.elapsed += dt;
      const u = Math.min(1, f.elapsed / f.duration);
      const end = this.cartCtrl.group.position.clone().add(new THREE.Vector3(0, 0.6, 0));
      const pos = new THREE.Vector3().lerpVectors(f.start, end, u);
      pos.y += Math.sin(u * Math.PI) * 1.4;
      f.mesh.position.copy(pos);
      f.mesh.rotation.y += dt * 10;
      if (u >= 1) {
        this.scene.remove(f.mesh);
        this.flyingItems.splice(i, 1);
      }
    }

    for (const a of this.aisles) {
      if (a.bouncePhase > 0) {
        a.bouncePhase = Math.max(0, a.bouncePhase - dt * 5);
        const s = 1 + Math.sin(a.bouncePhase * Math.PI) * 0.07;
        a.group.scale.set(s, 1 / Math.sqrt(s), s);
      } else {
        a.group.scale.set(1, 1, 1);
      }
    }

    // 3. Active alarm decoy animation
    if (this.activeAlarm) {
      this.activeAlarm.timer -= dt;
      const pulse = 1 + ((performance.now() * 0.004) % 1) * 2.4;
      this.activeAlarm.ring.scale.setScalar(pulse);
      (this.activeAlarm.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 - (pulse - 1) * 0.32);
      if (this.activeAlarm.timer <= 0) {
        this.scene.remove(this.activeAlarm.mesh, this.activeAlarm.ring);
        this.activeAlarm = null;
      }
    }

    // 4. Slow patrolling 3D toy zombies
    const now = performance.now() * 0.004;
    for (const z of this.zombies) {
      if (z.stunTimer > 0) {
        z.stunTimer -= dt;
        z.cone.visible = false;
        z.group.rotation.y += dt * 5;
        continue;
      }
      z.cone.visible = true;

      let target = z.home.clone();
      let speed = z.speed;
      if (this.activeAlarm) {
        target.copy(this.activeAlarm.pos);
        speed = 1.6;
      } else if (
        this.playerGroup.position.x > -3.1 &&
        z.group.position.distanceTo(this.playerGroup.position) < 2.85
      ) {
        target.copy(this.playerGroup.position);
        speed = 1.65;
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
        z.group.position.add(deltaVec.multiplyScalar(speed * dt));
        z.group.rotation.y = Math.atan2(deltaVec.x, deltaVec.z);
        z.group.position.y = 0.04 + Math.abs(Math.sin(now * 1.8)) * 0.06;
      }

      if (this.playerInvuln <= 0 && z.group.position.distanceTo(this.playerGroup.position) < 0.82) {
        this.playerInvuln = 1.6;
        sfx.playBonk();
        this.playerGroup.position.x = THREE.MathUtils.clamp(this.playerGroup.position.x - 1.35, -4.2, maxX);
        this.onFloatMsg(this.playerGroup.position.clone().add(new THREE.Vector3(0, 1.6, 0)), '险些被抓！按 [F] 球棒敲晕', '#ff9b8e');
      }
    }

    // 5. Contextual interaction & shortcuts
    const nearest = this.findNearestAction();
    gameEvents.emit('context-hint', nearest.hint);

    if (input.interactPressed) nearest.action?.();
    if (input.alarmPressed) this.throwAlarmDecoy();
    if (input.batPressed) this.swingBat();
  }

  private findNearestAction(): { hint: string; action?: () => void } {
    const p = this.playerGroup.position;
    if (p.distanceTo(new THREE.Vector3(-4.35, 0, 0.2)) < 1.6) {
      return {
        hint: `[E / 点击绿垫] 推着满车 3D 物资返回温馨安全屋（当前推车 ${gameStore.getCartCount()} / ${gameStore.getState().cartCapacity} 件）`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SafeHouseScene');
        },
      };
    }

    let best: Aisle3D | null = null;
    let bestD = 2.4;
    for (const a of this.aisles) {
      const d = p.distanceTo(a.pos);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (best) {
      if (best.stockLeft <= 0) {
        return { hint: `【${best.label}】已被搬空！换一排货架或返回安全屋按 [R] 一键上架` };
      }
      return {
        hint: this.isApoc
          ? `[E / 点击] 免费“零元购”狂扫【${best.label}】！([Q] 丢闹钟引怪 · [F] 球棒敲晕)`
          : `[E / 点击] 疯狂扫货【${best.label}】装进 3D 购物车（剩余 ${best.stockLeft} 组）`,
        action: () => this.sweepAisle(best!),
      };
    }

    return {
      hint: this.isApoc
        ? '末日零元购中：绕开 3D 丧尸红视野，靠近货架按 [E] 免费扫货，[Q] 闹钟引怪，[F] 球棒敲晕！'
        : '走到任意 3D 货架旁按 [E] 或点击连扫装车，满载后回左侧绿色出口返回安全屋！',
    };
  }
}
