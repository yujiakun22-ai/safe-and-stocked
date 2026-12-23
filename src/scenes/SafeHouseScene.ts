import Phaser from 'phaser';
import { sfx } from '../audio/sfx';
import { SAFE_HOUSE_CONTAINERS, type ContainerDef } from '../data/containers';
import { ITEM_MAP } from '../data/items';
import { gameEvents } from '../events/gameEvents';
import { gameStore, type StockTransfer } from '../state/gameStore';

interface ContainerVisual {
  def: ContainerDef;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Text;
  glow: Phaser.GameObjects.Rectangle;
}

interface StreetZombie {
  sprite: Phaser.GameObjects.Image;
  dir: number;
  baseY: number;
  speed: number;
  stepTimer: number;
  stepFrame: 0 | 1;
}

interface RainDrop {
  line: Phaser.GameObjects.Rectangle;
  speedY: number;
  speedX: number;
}

const WORLD_W = 668;
const WORLD_H = 440;
const ROOM_LEFT = 24;
const ROOM_TOP = 30;
const ROOM_RIGHT = 434;
const ROOM_BOTTOM = 414;

export class SafeHouseScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private cartSprite!: Phaser.GameObjects.Image;
  private catSprite!: Phaser.GameObjects.Image;
  private hotpotSprite!: Phaser.GameObjects.Image;
  private doorSprite!: Phaser.GameObjects.Image;
  private doorSignText!: Phaser.GameObjects.Text;

  private containerVisuals = new Map<string, ContainerVisual>();
  private porchBoxSprites: { id: string; sprite: Phaser.GameObjects.Image }[] = [];
  private porchBadge!: Phaser.GameObjects.Text;

  private streetOverlay!: Phaser.GameObjects.Rectangle;
  private streetZombies: StreetZombie[] = [];
  private rainDrops: RainDrop[] = [];
  private overturnedCart!: Phaser.GameObjects.Image;

  private steamTimer = 0;
  private walkAnimTimer = 0;
  private walkFrame: 0 | 1 = 0;
  private catAnimTimer = 0;
  private catFrame: 0 | 1 = 0;
  private doorThumpTimer = 0;

  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    R: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };

  private unsubs: (() => void)[] = [];

  constructor() {
    super({ key: 'SafeHouseScene' });
  }

  public create(): void {
    gameStore.setScene('SafeHouseScene');
    this.containerVisuals.clear();
    this.porchBoxSprites = [];
    this.streetZombies = [];
    this.rainDrops = [];

    this.cameras.main.setBackgroundColor('#141c26');
    this.buildWorldBackdrop();
    this.buildStorageFurniture();
    this.buildCozyLivingArea();
    this.buildStreetOutside();
    this.buildPlayer();
    this.setupInputs();
    this.syncVisualsWithStore();
    this.fitCamera();
    this.time.delayedCall(80, () => this.fitCamera());

    this.scale.on('resize', this.fitCamera, this);

    this.unsubs.push(
      gameStore.subscribe(() => {
        if (!this.scene.isActive()) return;
        this.syncVisualsWithStore();
      }),
      gameEvents.on('trigger-stock-all', () => {
        if (!this.scene.isActive()) return;
        this.performOneClickStockAll();
      }),
      gameEvents.on('travel-scene', (target) => {
        if (!this.scene.isActive()) return;
        if (target === 'SupermarketScene') {
          this.scene.start('SupermarketScene');
        }
      }),
      gameEvents.on('game-reset', () => {
        if (!this.scene.isActive()) return;
        this.scene.restart();
      })
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.fitCamera, this);
      for (const fn of this.unsubs) fn();
      this.unsubs = [];
    });
  }

  private fitCamera(): void {
    const cam = this.cameras.main;
    const zoomX = cam.width / (WORLD_W + 24);
    const zoomY = cam.height / (WORLD_H + 20);
    const zoom = Math.max(0.75, Math.min(zoomX, zoomY));
    cam.setZoom(zoom);
    cam.centerOn(WORLD_W / 2, WORLD_H / 2);
  }

  private buildWorldBackdrop(): void {
    // Dark outer framing
    this.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 0x161f29).setDepth(0);

    // Safe house warm wooden floorboards
    const floorW = ROOM_RIGHT - ROOM_LEFT;
    const floorH = ROOM_BOTTOM - ROOM_TOP - 32;
    this.add
      .tileSprite(ROOM_LEFT + floorW / 2, ROOM_TOP + 32 + floorH / 2, floorW, floorH, 'wood_floor')
      .setDepth(1);

    // Warm upper interior wall + industrial exposed pipe (matches concept art!)
    this.add.rectangle(ROOM_LEFT + floorW / 2, ROOM_TOP + 16, floorW, 34, 0x5c4b3c).setDepth(2);
    this.add.rectangle(ROOM_LEFT + floorW / 2, ROOM_TOP + 6, floorW - 12, 4, 0x3b332e).setDepth(3);
    this.add.rectangle(ROOM_LEFT + floorW / 2, ROOM_TOP + 33, floorW, 4, 0x3b2c20).setDepth(3);

    // Outer thick bunker border walls (left, top, bottom)
    this.add.rectangle(ROOM_LEFT - 8, WORLD_H / 2, 16, ROOM_BOTTOM - ROOM_TOP + 16, 0x3d444d).setDepth(4);
    this.add.rectangle(ROOM_LEFT + floorW / 2, ROOM_TOP - 6, floorW + 32, 14, 0x3d444d).setDepth(4);
    this.add.rectangle(ROOM_LEFT + floorW / 2, ROOM_BOTTOM + 6, floorW + 32, 14, 0x3d444d).setDepth(4);

    // Thick reinforced dividing wall between Cozy Safe House and Apocalypse Street
    const wallX = ROOM_RIGHT + 14;
    this.add.rectangle(wallX, WORLD_H / 2, 28, ROOM_BOTTOM - ROOM_TOP + 16, 0x525d69).setDepth(5);
    this.add.rectangle(wallX - 12, WORLD_H / 2, 4, ROOM_BOTTOM - ROOM_TOP + 16, 0x262c33).setDepth(6);
    this.add.rectangle(wallX + 12, WORLD_H / 2, 4, ROOM_BOTTOM - ROOM_TOP + 16, 0x262c33).setDepth(6);

    // Heavy armored vault door (interactable to go to Supermarket!)
    this.doorSprite = this.add
      .image(wallX, 226, 'steel_door')
      .setDepth(8)
      .setInteractive({ useHandCursor: true });
    this.doorSprite.on('pointerdown', () => {
      sfx.playOpenFridge();
      gameEvents.emit('travel-scene', 'SupermarketScene');
    });

    this.doorSignText = this.add
      .text(wallX - 4, 178, '外出超市', {
        fontSize: '10px',
        color: '#ffe6a8',
        backgroundColor: '#1f1712dd',
        padding: { x: 4, y: 2 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(25);

    // 3 Warm vintage cage lamps + soft amber light pools
    for (const lx of [100, 232, 366]) {
      this.add.image(lx, ROOM_TOP + 18, 'wall_lamp').setDepth(7);
      this.add.circle(lx, ROOM_TOP + 68, 72, 0xffbe59, 0.085).setDepth(18);
    }

    // Warm central ambient lamp glow over the hotpot tatami area
    this.add.circle(214, 258, 120, 0xffb347, 0.11).setDepth(18);

    // Corner decorative potted plants
    this.add.image(44, 134, 'potted_plant').setDepth(7);
    this.add.image(44, 344, 'potted_plant').setDepth(7);
    this.add.image(416, 314, 'potted_plant').setDepth(7);
  }

  private buildStorageFurniture(): void {
    const positions: Record<string, { x: number; y: number }> = {
      dry_1: { x: 84, y: 84 },
      dry_2: { x: 156, y: 84 },
      freezer_1: { x: 244, y: 84 },
      freezer_2: { x: 318, y: 84 },
      snack_1: { x: 68, y: 228 },
      water_1: { x: 102, y: 374 },
      hardware_1: { x: 344, y: 374 },
    };

    for (const def of SAFE_HOUSE_CONTAINERS) {
      const pos = positions[def.id];
      const glowColor = def.kind === 'freezer' ? 0x8be0ff : 0xf5b942;
      const glow = this.add
        .rectangle(pos.x, pos.y + 4, 70, 76, glowColor, 0.08)
        .setDepth(5)
        .setVisible(false);

      const sprite = this.add
        .image(pos.x, pos.y, `container_${def.kind}_0`)
        .setDepth(8)
        .setInteractive({ useHandCursor: true });

      const badge = this.add
        .text(pos.x, pos.y - 42, '', {
          fontSize: '10px',
          color: '#fff1d1',
          backgroundColor: '#1b1410e6',
          padding: { x: 4, y: 1 },
          resolution: 2,
        })
        .setOrigin(0.5)
        .setDepth(22);

      sprite.on('pointerover', () => {
        glow.setVisible(true);
        glow.setAlpha(0.22);
      });
      sprite.on('pointerout', () => {
        const tier = gameStore.getContainerFillTier(def.id);
        glow.setVisible(tier >= 3);
        glow.setAlpha(0.11);
      });
      sprite.on('pointerdown', () => {
        sfx.playOpenFridge();
        gameEvents.emit('open-inspector', def.id);
      });

      this.containerVisuals.set(def.id, { def, x: pos.x, y: pos.y, sprite, badge, glow });
    }

    // Porch Express Delivery Zone Label
    this.add
      .rectangle(386, 260, 72, 64, 0x3b2c20, 0.35)
      .setStrokeStyle(2, 0xd49a4a, 0.7)
      .setDepth(3);
    this.porchBadge = this.add
      .text(386, 224, '快递拆箱区', {
        fontSize: '10px',
        color: '#ffe094',
        backgroundColor: '#211812dd',
        padding: { x: 4, y: 1 },
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(22);
  }

  private buildCozyLivingArea(): void {
    // Tatami woven rug in the heart of the room (matches concept art!)
    const rugX = 212;
    const rugY = 266;
    this.add.rectangle(rugX, rugY, 152, 102, 0x4b633c).setDepth(3);
    this.add.rectangle(rugX, rugY, 142, 92, 0x91a86d).setDepth(3);
    this.add.rectangle(rugX, rugY, 142, 2, 0x6b804c).setDepth(3);
    // Floor cushions
    this.add.rectangle(rugX - 46, rugY - 6, 24, 22, 0xc7a77b).setStrokeStyle(2, 0x5c4228).setDepth(4);
    this.add.rectangle(rugX + 46, rugY - 6, 24, 22, 0xc7a77b).setStrokeStyle(2, 0x5c4228).setDepth(4);

    // Steaming Hotpot Table (Click or press E nearby to eat hotpot!)
    this.hotpotSprite = this.add
      .image(rugX, rugY - 8, 'hotpot_table')
      .setDepth(9)
      .setInteractive({ useHandCursor: true });

    this.hotpotSprite.on('pointerdown', () => this.triggerHotpot());

    // Curled Orange Tabby Cat right beside the hotpot table!
    this.catSprite = this.add
      .image(rugX + 6, rugY + 28, 'orange_cat_0')
      .setDepth(10)
      .setInteractive({ useHandCursor: true });

    this.catSprite.on('pointerdown', () => this.triggerPetCat());
  }

  private buildStreetOutside(): void {
    const streetLeft = ROOM_RIGHT + 28;
    const streetW = WORLD_W - streetLeft - 14;
    const streetCenterX = streetLeft + streetW / 2;

    // Sidewalk & asphalt road
    this.add.rectangle(streetCenterX, WORLD_H / 2, streetW, ROOM_BOTTOM - ROOM_TOP + 16, 0x3b4856).setDepth(2);
    // Sidewalk curb strip along the bunker wall
    this.add.rectangle(streetLeft + 18, WORLD_H / 2, 36, ROOM_BOTTOM - ROOM_TOP + 16, 0x556473).setDepth(3);
    this.add.rectangle(streetLeft + 36, WORLD_H / 2, 3, ROOM_BOTTOM - ROOM_TOP + 16, 0x26313d).setDepth(3);

    // Road dashed divider & crosswalk stripes
    for (let y = 58; y < 380; y += 44) {
      this.add.rectangle(streetCenterX + 26, y, 4, 22, 0x7a8b9c, 0.65).setDepth(3);
    }
    for (let x = streetLeft + 46; x < WORLD_W - 24; x += 18) {
      this.add.rectangle(x, 368, 10, 26, 0x8ea1b5, 0.5).setDepth(3);
    }

    // Rain puddles
    this.add.ellipse(streetCenterX + 10, 152, 46, 22, 0x243647, 0.65).setDepth(3);
    this.add.ellipse(streetCenterX - 6, 304, 52, 24, 0x243647, 0.65).setDepth(3);

    // Overturned wire shopping cart outside (visible in apocalypse!)
    this.overturnedCart = this.add.image(streetLeft + 74, 128, 'overturned_cart').setDepth(6);

    // Two slow zombies outside in the cold rain during apocalypse!
    const zConfigs = [
      { x: streetCenterX + 38, y: 120, speed: 14, dir: 1 },
      { x: streetCenterX + 28, y: 295, speed: 12, dir: -1 },
    ];
    for (const cfg of zConfigs) {
      const sprite = this.add.image(cfg.x, cfg.y, 'zombie_0').setDepth(9);
      this.streetZombies.push({
        sprite,
        dir: cfg.dir,
        baseY: cfg.y,
        speed: cfg.speed,
        stepTimer: 0,
        stepFrame: 0,
      });
    }

    // Cold blue storm tint overlay on exterior street only
    this.streetOverlay = this.add
      .rectangle(streetCenterX, WORLD_H / 2, streetW, ROOM_BOTTOM - ROOM_TOP + 16, 0x102338, 0.38)
      .setDepth(19);

    // Diagonal animated pixel rain streaks (only active in apocalypse phase)
    for (let i = 0; i < 36; i++) {
      const rx = Phaser.Math.Between(streetLeft + 4, WORLD_W - 18);
      const ry = Phaser.Math.Between(ROOM_TOP, ROOM_BOTTOM);
      const line = this.add
        .rectangle(rx, ry, 1.5, Phaser.Math.Between(10, 16), 0x8bc9f5, 0.52)
        .setAngle(14)
        .setDepth(21);
      this.rainDrops.push({
        line,
        speedY: Phaser.Math.Between(210, 310),
        speedX: -52,
      });
    }
  }

  private buildPlayer(): void {
    this.player = this.add.image(258, 198, 'player_0').setDepth(12);
    this.cartSprite = this.add.image(284, 204, 'cart_0').setDepth(11);
  }

  private setupInputs(): void {
    const kb = this.input.keyboard!;
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      R: kb.addKey(Phaser.Input.Keyboard.KeyCodes.R),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
  }

  private syncVisualsWithStore(): void {
    const state = gameStore.getState();

    // Update each storage container sprite tier (0..3) and badge
    for (const [id, vis] of this.containerVisuals.entries()) {
      const count = gameStore.getContainerCount(id);
      const tier = gameStore.getContainerFillTier(id);
      vis.sprite.setTexture(`container_${vis.def.kind}_${tier}`);
      vis.badge.setText(`${vis.def.shortName} ${count}/${vis.def.capacity}`);
      vis.badge.setColor(tier >= 3 ? '#8cff9e' : '#fff1d1');
      if (tier >= 3) {
        vis.glow.setVisible(true);
        vis.glow.setAlpha(0.11);
      } else {
        vis.glow.setVisible(false);
      }
    }

    // Update rolling cart visual cargo pile
    const cartCount = gameStore.getCartCount();
    const cartTier = cartCount === 0 ? 0 : cartCount < 10 ? 1 : 2;
    this.cartSprite.setTexture(`cart_${cartTier}`);

    // Rebuild porch delivery express boxes
    for (const b of this.porchBoxSprites) {
      b.sprite.destroy();
    }
    this.porchBoxSprites = [];

    state.porchBoxes.forEach((box, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 370 + col * 30;
      const by = 248 + Math.min(row, 2) * 24 - Math.floor(idx / 6) * 6;
      const sp = this.add
        .image(bx, by, 'porch_box')
        .setDepth(9 + idx * 0.1)
        .setInteractive({ useHandCursor: true });
      sp.on('pointerdown', () => this.unboxOneCrate(box.id, bx, by));
      this.porchBoxSprites.push({ id: box.id, sprite: sp });
    });

    this.porchBadge.setText(
      state.porchBoxes.length > 0 ? `📦 待拆快递 ×${state.porchBoxes.length}` : '快递拆箱区 (空)'
    );

    // Sync street pre-apocalypse vs apocalypse mood
    const isApoc = state.phase === 'apocalypse';
    this.streetOverlay.setFillStyle(isApoc ? 0x0e2136 : 0xb8d4eb, isApoc ? 0.44 : 0.14);
    this.overturnedCart.setVisible(isApoc);
    for (const z of this.streetZombies) {
      z.sprite.setVisible(isApoc);
    }
    for (const r of this.rainDrops) {
      r.line.setVisible(isApoc);
    }
    this.doorSignText.setText(isApoc ? '零元购超市' : '逛社区超市');
  }

  private unboxOneCrate(boxId?: string, originX = 384, originY = 258): void {
    const res = gameStore.unboxPorchCrate(boxId);
    if (!res) {
      gameStore.notifyToast('门口暂时没有快递箱啦，按 P 打开手机网购补货！');
      return;
    }
    sfx.playUnbox();
    this.spawnFloatingText(originX, originY - 14, `拆箱！${res.boxLabel}`, '#ffe48f');
    this.animateStockTransfers(originX, originY, res.transfers);

    if (res.transfers.length > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，物资已自动飞入对应货架与大冰柜！`);
    } else if (res.toCart > 0) {
      gameStore.notifyToast(`📦 拆开【${res.boxLabel}】，货架太满啦，剩余 ${res.toCart} 件已装进推车！`);
    }
  }

  private performOneClickStockAll(targetContainerId?: string): void {
    if (gameStore.getCartCount() <= 0) {
      // If standing near porch boxes, unbox automatically for ultra-smooth UX!
      if (gameStore.getState().porchBoxes.length > 0 && !targetContainerId) {
        this.unboxOneCrate(undefined, 384, 258);
        return;
      }
      gameStore.notifyToast('推车是空的！出门去超市扫货或按 P 手机网购吧');
      return;
    }

    const prevTiers = new Map<string, number>();
    for (const c of SAFE_HOUSE_CONTAINERS) {
      prevTiers.set(c.id, gameStore.getContainerFillTier(c.id));
    }

    const transfers = gameStore.stockFromCart(targetContainerId);
    if (transfers.length === 0) {
      gameStore.notifyToast('对应专类货架已完全塞满爆仓啦！点击货架欣赏特写吧');
      return;
    }

    this.animateStockTransfers(this.cartSprite.x, this.cartSprite.y, transfers, prevTiers);
    const totalMoved = transfers.reduce((s, t) => s + t.count, 0);
    gameStore.notifyToast(`✨ 一键归位 ${totalMoved} 件物资！货架与冰柜肉眼可见变满啦`);
  }

  private animateStockTransfers(
    startX: number,
    startY: number,
    transfers: StockTransfer[],
    prevTiers?: Map<string, number>
  ): void {
    let chimeHitFull = false;

    transfers.forEach((tr, idx) => {
      const target = this.containerVisuals.get(tr.targetContainerId);
      if (!target) return;

      const visualCount = Math.min(tr.count, 4);
      for (let k = 0; k < visualCount; k++) {
        const delay = idx * 80 + k * 42;
        const fly = this.add.image(startX, startY, `item_${tr.itemId}`).setScale(0.95).setDepth(30);
        const midX = (startX + target.x) / 2;
        const midY = Math.min(startY, target.y) - 42 - k * 6;
        const endX = target.x + Phaser.Math.Between(-10, 10);

        this.tweens.add({
          targets: fly,
          x: { value: midX, duration: 185, ease: 'Sine.easeOut' },
          y: { value: midY, duration: 185, ease: 'Quad.easeOut' },
          scale: { value: 1.18, duration: 185 },
          delay,
          onStart: () => {
            sfx.playPop(idx + k);
          },
          onComplete: () => {
            this.tweens.add({
              targets: fly,
              x: endX,
              y: target.y - 6,
              scale: 0.72,
              duration: 165,
              ease: 'Quad.easeIn',
              onComplete: () => {
                fly.destroy();
                // Bounce the stocked shelf!
                this.tweens.add({
                  targets: target.sprite,
                  scaleX: 1.09,
                  scaleY: 0.93,
                  duration: 75,
                  yoyo: true,
                });
              },
            });
          },
        });
      }

      this.time.delayedCall(idx * 80 + 260, () => {
        const item = ITEM_MAP[tr.itemId];
        this.spawnFloatingText(target.x, target.y - 24, `+${tr.count} ${item.name}`, '#ffe78a');

        const newTier = gameStore.getContainerFillTier(tr.targetContainerId);
        if (prevTiers && (prevTiers.get(tr.targetContainerId) ?? 0) < 3 && newTier >= 3 && !chimeHitFull) {
          chimeHitFull = true;
          sfx.playFullChime();
          this.spawnFloatingText(target.x, target.y - 44, '★ 满溢爆仓！', '#8cff9e');
        }
      });
    });
  }

  private triggerHotpot(): void {
    const res = gameStore.enjoyHotpot();
    if (res.ok) {
      sfx.playHotpot();
      this.spawnFloatingText(this.hotpotSprite.x, this.hotpotSprite.y - 26, `🍲 火锅真香 +${res.moodGain}%`, '#ffcf6b');
      this.tweens.add({
        targets: this.hotpotSprite,
        scaleX: 1.12,
        scaleY: 0.92,
        duration: 120,
        yoyo: true,
      });
    }
    gameStore.notifyToast(res.msg);
  }

  private triggerPetCat(): void {
    sfx.playMeow();
    const res = gameStore.petCat();
    this.spawnFloatingText(this.catSprite.x, this.catSprite.y - 16, '♥ 呼噜噜～', '#ff9db8');
    this.tweens.add({
      targets: this.catSprite,
      y: this.catSprite.y - 5,
      duration: 110,
      yoyo: true,
    });
    gameStore.notifyToast(res.msg);
  }

  private spawnFloatingText(x: number, y: number, text: string, color = '#fff2c2'): void {
    const t = this.add
      .text(x, y, text, {
        fontSize: '11px',
        fontStyle: 'bold',
        color,
        stroke: '#16110e',
        strokeThickness: 3,
        resolution: 2,
      })
      .setOrigin(0.5)
      .setDepth(40);

    this.tweens.add({
      targets: t,
      y: y - 28,
      alpha: 0,
      duration: 1050,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  public update(_time: number, delta: number): void {
    const dt = delta / 1000;

    // 1. Player WASD movement inside safe house bounds
    let vx = 0;
    let vy = 0;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      const speed = 158;
      this.player.x = Phaser.Math.Clamp(this.player.x + vx * speed * dt, ROOM_LEFT + 22, ROOM_RIGHT - 18);
      this.player.y = Phaser.Math.Clamp(this.player.y + vy * speed * dt, ROOM_TOP + 92, ROOM_BOTTOM - 22);
      this.player.setFlipX(vx < 0);

      this.walkAnimTimer += delta;
      if (this.walkAnimTimer > 150) {
        this.walkAnimTimer = 0;
        this.walkFrame = this.walkFrame === 0 ? 1 : 0;
        this.player.setTexture(`player_${this.walkFrame}`);
      }

      // Smoothly pull rolling shopping cart right behind player
      const targetCartX = this.player.x - vx * 26;
      const targetCartY = this.player.y - vy * 18 + 6;
      this.cartSprite.x = Phaser.Math.Linear(this.cartSprite.x, targetCartX, Math.min(1, dt * 8));
      this.cartSprite.y = Phaser.Math.Linear(this.cartSprite.y, targetCartY, Math.min(1, dt * 8));
    }

    // 2. Cute orange cat breathing animation & rising hotpot steam
    this.catAnimTimer += delta;
    if (this.catAnimTimer > 700) {
      this.catAnimTimer = 0;
      this.catFrame = this.catFrame === 0 ? 1 : 0;
      this.catSprite.setTexture(`orange_cat_${this.catFrame}`);
    }

    this.steamTimer += delta;
    if (this.steamTimer > 420) {
      this.steamTimer = 0;
      const wisp = this.add
        .rectangle(
          this.hotpotSprite.x + Phaser.Math.Between(-8, 8),
          this.hotpotSprite.y - 10,
          4,
          4,
          0xfff6e0,
          0.7
        )
        .setDepth(20);
      this.tweens.add({
        targets: wisp,
        y: wisp.y - 22,
        x: wisp.x + Phaser.Math.Between(-5, 5),
        alpha: 0,
        scale: 1.5,
        duration: 900,
        onComplete: () => wisp.destroy(),
      });
    }

    // 3. Apocalypse street rain & slow wandering zombies outside the thick concrete wall!
    if (gameStore.getState().phase === 'apocalypse') {
      const streetLeft = ROOM_RIGHT + 28;
      for (const r of this.rainDrops) {
        r.line.y += r.speedY * dt;
        r.line.x += r.speedX * dt;
        if (r.line.y > ROOM_BOTTOM + 8 || r.line.x < streetLeft) {
          r.line.y = ROOM_TOP - 8;
          r.line.x = Phaser.Math.Between(streetLeft + 10, WORLD_W - 14);
        }
      }

      for (const z of this.streetZombies) {
        z.sprite.y += z.dir * z.speed * dt;
        if (z.sprite.y > z.baseY + 56) z.dir = -1;
        if (z.sprite.y < z.baseY - 56) z.dir = 1;
        z.stepTimer += delta;
        if (z.stepTimer > 380) {
          z.stepTimer = 0;
          z.stepFrame = z.stepFrame === 0 ? 1 : 0;
          z.sprite.setTexture(`zombie_${z.stepFrame}`);
        }
      }

      // Occasional cozy security-door reminder when zombies knock harmlessly outside
      this.doorThumpTimer += delta;
      if (this.doorThumpTimer > 12000) {
        this.doorThumpTimer = 0;
        this.spawnFloatingText(this.doorSprite.x - 14, this.doorSprite.y - 26, '砰！防盗门稳如泰山', '#9ed8ff');
      }
    }

    // 4. Contextual interaction proximity & E / R shortcuts
    const nearest = this.findNearestInteractable();
    gameEvents.emit('context-hint', nearest.hint);

    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) {
      this.performOneClickStockAll();
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      nearest.action?.();
    }
  }

  private findNearestInteractable(): { hint: string; action?: () => void } {
    const px = this.player.x;
    const py = this.player.y;
    const state = gameStore.getState();

    // Door to Supermarket
    if (Phaser.Math.Distance.Between(px, py, this.doorSprite.x - 24, this.doorSprite.y) < 48) {
      return {
        hint:
          state.phase === 'apocalypse'
            ? '[E] 打开防盗门外出前往破败超市“零元购”补货'
            : '[E] 出门推购物车逛灯火通明的社区超市扫货',
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SupermarketScene');
        },
      };
    }

    // Porch express delivery boxes
    if (state.porchBoxes.length > 0 && Phaser.Math.Distance.Between(px, py, 384, 258) < 58) {
      return {
        hint: `[E] 拆开门口快递箱（剩余 ${state.porchBoxes.length} 箱），物资自动飞入对应货架与大冰柜！`,
        action: () => this.unboxOneCrate(undefined, 384, 258),
      };
    }

    // Hotpot Table
    if (Phaser.Math.Distance.Between(px, py, this.hotpotSprite.x, this.hotpotSprite.y) < 46) {
      return {
        hint: '[E] 开吃热气腾腾的末日火锅配冰可乐（提升宅家幸福度！）',
        action: () => this.triggerHotpot(),
      };
    }

    // Orange Cat
    if (Phaser.Math.Distance.Between(px, py, this.catSprite.x, this.catSprite.y) < 38) {
      return {
        hint: '[E] 撸一撸正在打盹的小橘猫（呼噜噜提升幸福度）',
        action: () => this.triggerPetCat(),
      };
    }

    // Nearest storage container
    let closestVis: ContainerVisual | null = null;
    let minDist = 66;
    for (const vis of this.containerVisuals.values()) {
      const d = Phaser.Math.Distance.Between(px, py, vis.x, vis.y + 18);
      if (d < minDist) {
        minDist = d;
        closestVis = vis;
      }
    }

    if (closestVis) {
      const hasMatchingInCart = Object.keys(state.cart).some(
        (id) => ITEM_MAP[id as keyof typeof ITEM_MAP]?.category === closestVis!.def.kind
      );
      if (hasMatchingInCart) {
        return {
          hint: `[E] 一键飞入上架到【${closestVis.def.name}】 · [点击家具] 查看大像素层板特写`,
          action: () => this.performOneClickStockAll(closestVis!.def.id),
        };
      }
      return {
        hint: `[E / 点击] 打开【${closestVis.def.name}】大像素内部层板陈列特写面板`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('open-inspector', closestVis!.def.id);
        },
      };
    }

    if (gameStore.getCartCount() > 0) {
      return {
        hint: '推车满载物资！按 [R] 全屋一键飞入自动分拣上架，或走到对应货架旁按 [E]',
      };
    }
    if (state.porchBoxes.length > 0) {
      return {
        hint: `家门口还有 ${state.porchBoxes.length} 个大宗快递箱！走过去按 [E] 或直接点击拆箱飞入货架`,
      };
    }

    return {
      hint: 'WASD 移动 · 点击任意货架/冰柜看大像素层板特写 · 按 [P] 手机网购 · 走右侧大门逛社区超市',
    };
  }
}
