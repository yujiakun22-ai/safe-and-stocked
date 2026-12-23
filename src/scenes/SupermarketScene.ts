import Phaser from 'phaser';
import { sfx } from '../audio/sfx';
import { ITEM_MAP, type ContainerKind, type ItemId } from '../data/items';
import { gameEvents } from '../events/gameEvents';
import { gameStore } from '../state/gameStore';

interface MarketAisle {
  id: string;
  label: string;
  kind: ContainerKind;
  x: number;
  y: number;
  items: ItemId[];
  stockLeft: number;
  maxStock: number;
  backroomOnly?: boolean;
  sprite: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Text;
}

interface PatrolZombie {
  sprite: Phaser.GameObjects.Image;
  cone: Phaser.GameObjects.Graphics;
  homeX: number;
  homeY: number;
  patrolAxis: 'x' | 'y';
  patrolRange: number;
  dir: number;
  angle: number;
  speed: number;
  stunTimer: number;
  stepTimer: number;
  stepFrame: 0 | 1;
}

const WORLD_W = 668;
const WORLD_H = 440;

export class SupermarketScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Image;
  private cartSprite!: Phaser.GameObjects.Image;
  private aisles: MarketAisle[] = [];
  private zombies: PatrolZombie[] = [];

  private activeAlarm: { x: number; y: number; timer: number; sprite: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Arc } | null =
    null;
  private batCooldown = 0;
  private playerInvuln = 0;
  private walkAnimTimer = 0;
  private walkFrame: 0 | 1 = 0;
  private popStep = 0;

  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
    Q: Phaser.Input.Keyboard.Key;
    F: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
  };

  private unsubs: (() => void)[] = [];

  constructor() {
    super({ key: 'SupermarketScene' });
  }

  public create(): void {
    gameStore.setScene('SupermarketScene');
    gameEvents.emit('close-inspector');
    this.aisles = [];
    this.zombies = [];
    this.activeAlarm = null;
    this.batCooldown = 0;
    this.playerInvuln = 0;

    const isApoc = gameStore.getState().phase === 'apocalypse';
    this.cameras.main.setBackgroundColor(isApoc ? '#101820' : '#1f2833');

    this.buildSupermarketFloor(isApoc);
    this.buildAisles(isApoc);
    if (isApoc) {
      this.buildApocalypseZombies();
    }
    this.buildPlayer();
    this.setupInputs();
    this.fitCamera();
    this.time.delayedCall(80, () => this.fitCamera());

    this.scale.on('resize', this.fitCamera, this);

    this.unsubs.push(
      gameStore.subscribe(() => {
        if (!this.scene.isActive()) return;
        this.updateCartSprite();
      }),
      gameEvents.on('travel-scene', (target) => {
        if (!this.scene.isActive()) return;
        if (target === 'SafeHouseScene') {
          this.scene.start('SafeHouseScene');
        }
      }),
      gameEvents.on('day-advanced', () => {
        if (!this.scene.isActive()) return;
        this.scene.restart();
      }),
      gameEvents.on('game-reset', () => {
        if (!this.scene.isActive()) return;
        this.scene.start('SafeHouseScene');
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

  private buildSupermarketFloor(isApoc: boolean): void {
    const floorColor = isApoc ? 0x26323d : 0xd6d2c7;
    const tileAlt = isApoc ? 0x202b36 : 0xc7c2b6;
    this.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W - 24, WORLD_H - 24, floorColor).setDepth(0);

    // Checkerboard supermarket tiles
    for (let x = 24; x < WORLD_W - 24; x += 32) {
      for (let y = 24; y < WORLD_H - 24; y += 32) {
        if (((x + y) / 32) % 2 === 0) {
          this.add.rectangle(x + 16, y + 16, 32, 32, tileAlt).setDepth(1);
        }
      }
    }

    // Perimeter supermarket walls
    this.add.rectangle(WORLD_W / 2, 18, WORLD_W - 16, 20, isApoc ? 0x29323d : 0x566475).setDepth(3);
    this.add.rectangle(WORLD_W / 2, WORLD_H - 18, WORLD_W - 16, 20, isApoc ? 0x29323d : 0x566475).setDepth(3);
    this.add.rectangle(18, WORLD_H / 2, 20, WORLD_H - 16, isApoc ? 0x29323d : 0x566475).setDepth(3);
    this.add.rectangle(WORLD_W - 18, WORLD_H / 2, 20, WORLD_H - 16, isApoc ? 0x29323d : 0x566475).setDepth(3);

    // Top Supermarket Signboard
    this.add
      .text(
        WORLD_W / 2,
        18,
        isApoc
          ? '⚠️ 废弃森源大超市 · 免费零元购模式（[Q]闹钟引怪 / [F]球棒敲退）'
          : '🛒 森源仓储大超市 · 灾前疯狂扫货中（走到货架旁按 [E] 或点击连扫装车）',
        {
          fontSize: '11px',
          fontStyle: 'bold',
          color: isApoc ? '#9be0ff' : '#fff5d1',
          backgroundColor: isApoc ? '#182430ee' : '#3a291dee',
          padding: { x: 8, y: 2 },
        }
      )
      .setOrigin(0.5)
      .setDepth(25);

    // Exit Mat to return to Safe House
    const exitMat = this.add
      .rectangle(58, 224, 52, 82, 0x3b6e47, 0.85)
      .setStrokeStyle(3, 0x9ce89e)
      .setDepth(4)
      .setInteractive({ useHandCursor: true });

    exitMat.on('pointerdown', () => {
      sfx.playOpenFridge();
      gameEvents.emit('travel-scene', 'SafeHouseScene');
    });

    this.add
      .text(58, 224, '返回\n安全屋\n[E]', {
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#e8ffe8',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(5);

    // Backroom VIP Cold Storage area on the right (locked pre-apocalypse, open free loot post-apocalypse!)
    this.add
      .rectangle(578, 222, 128, 356, isApoc ? 0x1a3042 : 0x38322c, isApoc ? 0.5 : 0.45)
      .setStrokeStyle(2, isApoc ? 0x67c5ff : 0xd4963f)
      .setDepth(2);
    this.add
      .text(578, 56, isApoc ? '🔓 后仓冷库(全免费!)' : '🔒 后仓冷库(灾后开放)', {
        fontSize: '10px',
        fontStyle: 'bold',
        color: isApoc ? '#9be8ff' : '#f2c879',
        backgroundColor: '#161f29cc',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(18);

    if (isApoc) {
      // Ambient post-apocalypse overturned cart & dim blue emergency lighting
      this.add.image(250, 226, 'overturned_cart').setDepth(5);
      this.add.rectangle(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 0x0b1d2e, 0.24).setDepth(22);
    } else {
      // Warm cheerful supermarket lighting pools
      this.add.circle(260, 140, 150, 0xfff5d4, 0.14).setDepth(20);
      this.add.circle(420, 310, 150, 0xfff5d4, 0.14).setDepth(20);
    }
  }

  private buildAisles(isApoc: boolean): void {
    const aisleSpecs: Omit<MarketAisle, 'sprite' | 'badge' | 'stockLeft'>[] = [
      {
        id: 'aisle_freezer_1',
        label: '肥牛可乐冷柜',
        kind: 'freezer',
        x: 192,
        y: 112,
        items: ['iced_cola', 'beef_rolls', 'orange_juice', 'shrimp_paste'],
        maxStock: 10,
      },
      {
        id: 'aisle_freezer_2',
        label: '火锅午餐肉冷柜',
        kind: 'freezer',
        x: 374,
        y: 112,
        items: ['luncheon_meat', 'frozen_dumplings', 'self_hotpot', 'hotpot_base'],
        maxStock: 10,
      },
      {
        id: 'aisle_dry',
        label: '粮油大米泡面区',
        kind: 'dry',
        x: 192,
        y: 232,
        items: ['rice_sack', 'cooking_oil', 'instant_noodles', 'canned_peach'],
        maxStock: 10,
      },
      {
        id: 'aisle_snack',
        label: '零食橘猫娱乐区',
        kind: 'snack',
        x: 374,
        y: 232,
        items: ['potato_chips', 'luosifen', 'chocolate_bar', 'cat_food', 'cat_can', 'game_cart'],
        maxStock: 10,
      },
      {
        id: 'aisle_water',
        label: '整箱矿泉水批发',
        kind: 'water',
        x: 192,
        y: 348,
        items: ['water_case', 'water_jug'],
        maxStock: 10,
      },
      {
        id: 'aisle_hardware',
        label: '能源五金应急区',
        kind: 'hardware',
        x: 374,
        y: 348,
        items: ['gas_can', 'battery_pack', 'medkit', 'alarm_clock'],
        maxStock: 8,
      },
      {
        id: 'aisle_backroom_1',
        label: '后仓精品和牛柜',
        kind: 'freezer',
        x: 578,
        y: 152,
        items: ['beef_rolls', 'shrimp_paste', 'iced_cola', 'self_hotpot'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'aisle_backroom_2',
        label: '后仓应急储能仓',
        kind: 'hardware',
        x: 578,
        y: 306,
        items: ['battery_pack', 'gas_can', 'game_cart', 'cat_can', 'medkit'],
        maxStock: 10,
        backroomOnly: true,
      },
    ];

    for (const spec of aisleSpecs) {
      const locked = spec.backroomOnly && !isApoc;
      const sprite = this.add
        .image(spec.x, spec.y, locked ? `market_${spec.kind}_empty` : `market_${spec.kind}_full`)
        .setDepth(8)
        .setInteractive({ useHandCursor: true });

      const badge = this.add
        .text(
          spec.x,
          spec.y - 30,
          locked ? `🔒 ${spec.label}` : `${spec.label} (${spec.maxStock})`,
          {
            fontSize: '10px',
            fontStyle: 'bold',
            color: locked ? '#9ea7b0' : isApoc ? '#8cff9e' : '#ffe8a8',
            backgroundColor: '#161c24ee',
            padding: { x: 4, y: 1 },
            resolution: 2,
          }
        )
        .setOrigin(0.5)
        .setDepth(19);

      const aisle: MarketAisle = {
        ...spec,
        stockLeft: locked ? 0 : spec.maxStock,
        sprite,
        badge,
      };

      sprite.on('pointerdown', () => {
        if (Phaser.Math.Distance.Between(this.player.x, this.player.y, aisle.x, aisle.y) < 120) {
          this.sweepAisle(aisle);
        } else {
          gameStore.notifyToast('走近这个货架再按 [E] 或点击，就能整排扫进推车！');
        }
      });

      this.aisles.push(aisle);
    }
  }

  private buildApocalypseZombies(): void {
    const specs: { x: number; y: number; axis: 'x' | 'y'; range: number; speed: number }[] = [
      { x: 286, y: 174, axis: 'x', range: 115, speed: 34 },
      { x: 478, y: 230, axis: 'y', range: 110, speed: 32 },
    ];

    for (const s of specs) {
      const cone = this.add.graphics().setDepth(6);
      const sprite = this.add.image(s.x, s.y, 'zombie_0').setDepth(11);
      this.zombies.push({
        sprite,
        cone,
        homeX: s.x,
        homeY: s.y,
        patrolAxis: s.axis,
        patrolRange: s.range,
        dir: 1,
        angle: 0,
        speed: s.speed,
        stunTimer: 0,
        stepTimer: 0,
        stepFrame: 0,
      });
    }
  }

  private buildPlayer(): void {
    this.player = this.add.image(98, 224, 'player_0').setDepth(12);
    this.cartSprite = this.add.image(76, 232, 'cart_0').setDepth(11);
    this.updateCartSprite();
  }

  private updateCartSprite(): void {
    const count = gameStore.getCartCount();
    const tier = count === 0 ? 0 : count < 10 ? 1 : 2;
    this.cartSprite.setTexture(`cart_${tier}`);
  }

  private setupInputs(): void {
    const kb = this.input.keyboard!;
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      Q: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      F: kb.addKey(Phaser.Input.Keyboard.KeyCodes.F),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
    };
  }

  private sweepAisle(aisle: MarketAisle): void {
    const isApoc = gameStore.getState().phase === 'apocalypse';
    if (aisle.backroomOnly && !isApoc) {
      gameStore.notifyToast('后仓冷库灾前禁止入内！末日爆发后就能免费“零元购”搬空这里！');
      return;
    }
    if (aisle.stockLeft <= 0) {
      gameStore.notifyToast(`【${aisle.label}】已被你扫空！换一排货架继续满载吧`);
      return;
    }

    // Grab 2 items per press for crisp rapid sweeping feel!
    const sweepCount = Math.min(2, aisle.stockLeft);
    let grabbed = 0;

    for (let i = 0; i < sweepCount; i++) {
      const itemId = aisle.items[(aisle.maxStock - aisle.stockLeft) % aisle.items.length];
      const def = ITEM_MAP[itemId];
      const unitCost = isApoc ? 0 : def.price;
      const res = gameStore.addToCart(itemId, 1, unitCost);
      if (!res.ok) {
        if (grabbed === 0 && res.reason) {
          gameStore.notifyToast(res.reason);
        }
        break;
      }

      grabbed += 1;
      aisle.stockLeft -= 1;
      sfx.playPop(this.popStep++);
      this.flyItemToCart(aisle.x + Phaser.Math.Between(-16, 16), aisle.y, itemId);

      const priceLabel = isApoc ? '零元购!' : `-¥${unitCost}`;
      this.spawnFloatingText(
        aisle.x + Phaser.Math.Between(-14, 14),
        aisle.y - 18 - i * 12,
        `+1 ${def.name} (${priceLabel})`,
        isApoc ? '#8cff9e' : '#ffe58f'
      );

      if (res.newlyDiscovered) {
        sfx.playFullChime();
        gameStore.notifyToast(`📖 解锁新物资图鉴：【${def.name}】！`);
      }
    }

    if (grabbed > 0) {
      this.tweens.add({
        targets: aisle.sprite,
        scaleX: 1.06,
        scaleY: 0.94,
        duration: 70,
        yoyo: true,
      });
      aisle.badge.setText(
        aisle.stockLeft > 0 ? `${aisle.label} (${aisle.stockLeft})` : `${aisle.label} [已扫空!]`
      );
      if (aisle.stockLeft <= 0) {
        aisle.sprite.setTexture(`market_${aisle.kind}_empty`);
        aisle.badge.setColor('#9aa6b2');
        sfx.playFullChime();
        this.spawnFloatingText(aisle.x, aisle.y - 36, '✓ 整排货架扫空！', '#8cff9e');
      }
    }
  }

  private flyItemToCart(startX: number, startY: number, itemId: ItemId): void {
    const icon = this.add.image(startX, startY, `item_${itemId}`).setScale(0.95).setDepth(30);
    this.tweens.add({
      targets: icon,
      x: this.cartSprite.x,
      y: this.cartSprite.y - 6,
      scale: 0.65,
      duration: 240,
      ease: 'Back.easeIn',
      onComplete: () => {
        icon.destroy();
        this.tweens.add({
          targets: this.cartSprite,
          scaleX: 1.15,
          scaleY: 0.9,
          duration: 70,
          yoyo: true,
        });
      },
    });
  }

  private throwAlarmDecoy(): void {
    if (gameStore.getState().phase !== 'apocalypse') {
      gameStore.notifyToast('现在还是和平灾前期，发条闹钟留着末日零元购引丧尸用！');
      return;
    }

    const usedStock = gameStore.consumeAlarmClock();
    const targetX = Phaser.Math.Clamp(this.player.x + (this.player.flipX ? -96 : 96), 80, WORLD_W - 60);
    const targetY = Phaser.Math.Clamp(this.player.y + Phaser.Math.Between(-30, 30), 60, WORLD_H - 60);

    if (this.activeAlarm) {
      this.activeAlarm.sprite.destroy();
      this.activeAlarm.ring.destroy();
    }

    sfx.playAlarm();
    const sprite = this.add.image(targetX, targetY, 'item_alarm_clock').setDepth(13);
    const ring = this.add.circle(targetX, targetY, 18, 0xffe066, 0.16).setStrokeStyle(2, 0xffe066).setDepth(7);

    this.tweens.add({
      targets: ring,
      scale: 3.4,
      alpha: 0,
      duration: 650,
      repeat: 7,
    });

    this.activeAlarm = { x: targetX, y: targetY, timer: 5500, sprite, ring };
    this.spawnFloatingText(targetX, targetY - 16, '⏰ 叮铃铃！引开丧尸', '#ffe066');
    gameStore.notifyToast(
      usedStock
        ? '⏰ 丢出囤好的发条闹钟！附近丧尸已被声音吸引过去，快趁机搬空货架！'
        : '⏰ 丢出备用小石子制造声响吸引丧尸！（多囤点发条闹钟效果更持久）'
    );
  }

  private swingBaseballBat(): void {
    if (this.batCooldown > 0) return;
    this.batCooldown = 480;
    sfx.playBonk();

    const dirX = this.player.flipX ? -1 : 1;
    const arc = this.add
      .arc(this.player.x + dirX * 18, this.player.y, 26, -70, 70, false, 0xfff0b8, 0.5)
      .setDepth(26);
    if (dirX < 0) arc.setAngle(180);

    this.tweens.add({
      targets: arc,
      alpha: 0,
      scale: 1.3,
      duration: 180,
      onComplete: () => arc.destroy(),
    });

    for (const z of this.zombies) {
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, z.sprite.x, z.sprite.y);
      if (dist < 64) {
        const angle = Phaser.Math.Angle.Between(this.player.x, this.player.y, z.sprite.x, z.sprite.y);
        z.sprite.x = Phaser.Math.Clamp(z.sprite.x + Math.cos(angle) * 48, 96, WORLD_W - 44);
        z.sprite.y = Phaser.Math.Clamp(z.sprite.y + Math.sin(angle) * 48, 52, WORLD_H - 52);
        z.stunTimer = 3200;
        this.spawnFloatingText(z.sprite.x, z.sprite.y - 24, 'BONK! 敲晕 3 秒', '#ffe27a');
      }
    }
  }

  private spawnFloatingText(x: number, y: number, text: string, color = '#fff2c2'): void {
    const t = this.add
      .text(x, y, text, {
        fontSize: '11px',
        fontStyle: 'bold',
        color,
        stroke: '#14191f',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(40);

    this.tweens.add({
      targets: t,
      y: y - 26,
      alpha: 0,
      duration: 950,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  public update(_time: number, delta: number): void {
    const dt = delta / 1000;
    if (this.batCooldown > 0) this.batCooldown -= delta;
    if (this.playerInvuln > 0) this.playerInvuln -= delta;

    // 1. Player WASD Movement
    let vx = 0;
    let vy = 0;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1;

    const isApoc = gameStore.getState().phase === 'apocalypse';
    const maxX = isApoc ? WORLD_W - 40 : 495; // Backroom unlocks in Apocalypse!

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      const speed = 166;
      this.player.x = Phaser.Math.Clamp(this.player.x + vx * speed * dt, 40, maxX);
      this.player.y = Phaser.Math.Clamp(this.player.y + vy * speed * dt, 48, WORLD_H - 42);
      this.player.setFlipX(vx < 0);

      this.walkAnimTimer += delta;
      if (this.walkAnimTimer > 150) {
        this.walkAnimTimer = 0;
        this.walkFrame = this.walkFrame === 0 ? 1 : 0;
        this.player.setTexture(`player_${this.walkFrame}`);
      }

      this.cartSprite.x = Phaser.Math.Linear(this.cartSprite.x, this.player.x - vx * 26, Math.min(1, dt * 8));
      this.cartSprite.y = Phaser.Math.Linear(this.cartSprite.y, this.player.y - vy * 18 + 6, Math.min(1, dt * 8));
    }

    // 2. Active alarm decoy timer
    if (this.activeAlarm) {
      this.activeAlarm.timer -= delta;
      if (this.activeAlarm.timer <= 0) {
        this.activeAlarm.sprite.destroy();
        this.activeAlarm.ring.destroy();
        this.activeAlarm = null;
      }
    }

    // 3. Slow patrolling zombies with visible red vision cones (post-apocalypse only)
    for (const z of this.zombies) {
      z.cone.clear();
      if (z.stunTimer > 0) {
        z.stunTimer -= delta;
        z.sprite.setTint(0x9be2ff);
        continue;
      }
      z.sprite.clearTint();

      let targetX = z.sprite.x;
      let targetY = z.sprite.y;
      let moveSpeed = z.speed;

      if (this.activeAlarm) {
        // Lured cleanly toward ringing alarm clock!
        targetX = this.activeAlarm.x;
        targetY = this.activeAlarm.y;
        moveSpeed = 48;
      } else {
        const distToPlayer = Phaser.Math.Distance.Between(z.sprite.x, z.sprite.y, this.player.x, this.player.y);
        if (distToPlayer < 102 && this.player.x > 105) {
          // Gentle slow pursuit (easy to outwalk or bonk!)
          targetX = this.player.x;
          targetY = this.player.y;
          moveSpeed = 54;
        } else if (z.patrolAxis === 'x') {
          targetX = z.homeX + z.dir * z.patrolRange;
          targetY = z.homeY;
          if (Math.abs(z.sprite.x - targetX) < 6) z.dir *= -1;
        } else {
          targetX = z.homeX;
          targetY = z.homeY + z.dir * z.patrolRange;
          if (Math.abs(z.sprite.y - targetY) < 6) z.dir *= -1;
        }
      }

      const distTarget = Phaser.Math.Distance.Between(z.sprite.x, z.sprite.y, targetX, targetY);
      if (distTarget > 4) {
        z.angle = Phaser.Math.Angle.Between(z.sprite.x, z.sprite.y, targetX, targetY);
        z.sprite.x += Math.cos(z.angle) * moveSpeed * dt;
        z.sprite.y += Math.sin(z.angle) * moveSpeed * dt;
        z.stepTimer += delta;
        if (z.stepTimer > 300) {
          z.stepTimer = 0;
          z.stepFrame = z.stepFrame === 0 ? 1 : 0;
          z.sprite.setTexture(`zombie_${z.stepFrame}`);
        }
      }

      // Draw crisp translucent red vision cone so dodging is fair and relaxed
      z.cone.fillStyle(0xef5350, 0.18);
      z.cone.slice(z.sprite.x, z.sprite.y, 82, z.angle - 0.45, z.angle + 0.45, false);
      z.cone.fillPath();

      // Gentle low-stress bump if zombie touches player (never deletes hoarded loot!)
      if (
        this.playerInvuln <= 0 &&
        Phaser.Math.Distance.Between(z.sprite.x, z.sprite.y, this.player.x, this.player.y) < 26
      ) {
        this.playerInvuln = 1600;
        sfx.playBonk();
        this.player.x = Phaser.Math.Clamp(this.player.x - 42, 48, maxX);
        this.spawnFloatingText(this.player.x, this.player.y - 26, '险些被抓！按 [F] 球棒敲开', '#ff998a');
      }
    }

    // 4. Contextual interaction + Q / F shortcuts
    const nearest = this.findNearestAction();
    gameEvents.emit('context-hint', nearest.hint);

    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) {
      nearest.action?.();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.Q)) {
      this.throwAlarmDecoy();
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.F)) {
      this.swingBaseballBat();
    }
  }

  private findNearestAction(): { hint: string; action?: () => void } {
    const px = this.player.x;
    const py = this.player.y;
    const isApoc = gameStore.getState().phase === 'apocalypse';

    // Exit door back to Safe House
    if (Phaser.Math.Distance.Between(px, py, 58, 224) < 58) {
      return {
        hint: `[E] 推着满车物资返回温馨安全屋（当前推车 ${gameStore.getCartCount()} / ${gameStore.getState().cartCapacity} 件）`,
        action: () => {
          sfx.playOpenFridge();
          gameEvents.emit('travel-scene', 'SafeHouseScene');
        },
      };
    }

    // Closest supermarket aisle
    let best: MarketAisle | null = null;
    let minDist = 78;
    for (const a of this.aisles) {
      const d = Phaser.Math.Distance.Between(px, py, a.x, a.y);
      if (d < minDist) {
        minDist = d;
        best = a;
      }
    }

    if (best) {
      if (best.stockLeft <= 0) {
        return { hint: `【${best.label}】已被搬空！去其他货架或推车返回安全屋一键上架` };
      }
      return {
        hint: isApoc
          ? `[E] 免费“零元购”狂扫【${best.label}】！([Q] 丢闹钟引开丧尸 · [F] 球棒敲退)`
          : `[E] 疯狂扫货【${best.label}】装进购物车（剩余 ${best.stockLeft} 组）`,
        action: () => this.sweepAisle(best!),
      };
    }

    return {
      hint: isApoc
        ? '末日零元购中：绕开慢速丧尸红视野，靠近货架按 [E] 免费扫货，[Q] 丢闹钟引怪，[F] 球棒敲晕！'
        : '走到任意货架旁按 [E] 或鼠标点击连扫装车，推车满载后返回左侧绿色出口回安全屋一键上架！',
    };
  }
}
