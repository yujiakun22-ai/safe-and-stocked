import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS } from '../data/containers';
import { ITEM_MAP, ITEMS, type ItemId } from '../data/items';

export type GamePhase = 'pre' | 'apocalypse';
export type SceneKey = 'SafeHouseScene' | 'SupermarketScene';

export interface DeliveryBox {
  id: string;
  label: string;
  items: Partial<Record<ItemId, number>>;
}

export interface LuxuryAsset {
  id: string;
  name: string;
  desc: string;
  value: number;
  sold: boolean;
}

export interface StockTransfer {
  itemId: ItemId;
  count: number;
  targetContainerId: string;
}

export interface GameState {
  day: number; // -3, -2, -1 (Pre-apocalypse) -> 1, 2, 3... (Apocalypse)
  phase: GamePhase;
  currentScene: SceneKey;
  cash: number;
  mood: number; // 0 ~ 100
  doorIntegrity: number; // 0 ~ 100
  cartCapacity: number;
  cart: Partial<Record<ItemId, number>>;
  containers: Record<string, Partial<Record<ItemId, number>>>;
  porchBoxes: DeliveryBox[];
  pendingTomorrowBoxes: DeliveryBox[];
  discovered: ItemId[];
  luxuryAssets: LuxuryAsset[];
  hotpotToday: boolean;
  pettedToday: boolean;
}

export interface DerivedMetrics {
  comfortableDays: number;
  foodDays: number;
  waterDays: number;
  powerDays: number;
  cartCount: number;
  discoveredCount: number;
  totalItemsCount: number;
  totalStoredUnits: number;
}

const STORAGE_KEY = 'safe-and-stocked-p0-save-v1';

function createInitialState(): GameState {
  const containers: Record<string, Partial<Record<ItemId, number>>> = {};
  for (const c of SAFE_HOUSE_CONTAINERS) {
    containers[c.id] = {};
  }

  // Starter hoard: partially filled so the safe house feels alive right away while leaving tons of room to stuff full!
  containers.freezer_1 = {
    iced_cola: 4,
    beef_rolls: 2,
    luncheon_meat: 2,
    self_hotpot: 2,
  };
  containers.dry_1 = {
    rice_sack: 2,
    instant_noodles: 2,
  };
  containers.snack_1 = {
    cat_food: 1,
    potato_chips: 2,
  };
  containers.water_1 = {
    water_case: 2,
  };
  containers.hardware_1 = {
    gas_can: 1,
    alarm_clock: 2,
  };

  const starterDiscovered: ItemId[] = [
    'iced_cola',
    'beef_rolls',
    'luncheon_meat',
    'self_hotpot',
    'rice_sack',
    'instant_noodles',
    'cat_food',
    'potato_chips',
    'water_case',
    'gas_can',
    'alarm_clock',
  ];

  return {
    day: -3,
    phase: 'pre',
    currentScene: 'SafeHouseScene',
    cash: 12000,
    mood: 84,
    doorIntegrity: 100,
    cartCapacity: 36,
    cart: {},
    containers,
    // Two starter express boxes right inside/near the porch so players experience unboxing + fly-in stocking in the first 10 seconds!
    porchBoxes: [
      {
        id: 'starter-box-1',
        label: '冷链生鲜大箱',
        items: { iced_cola: 4, beef_rolls: 3, luncheon_meat: 2, hotpot_base: 2 },
      },
      {
        id: 'starter-box-2',
        label: '整箱日用补给',
        items: { rice_sack: 2, water_case: 3, cat_can: 3, luosifen: 2 },
      },
    ],
    pendingTomorrowBoxes: [],
    discovered: starterDiscovered,
    luxuryAssets: [
      {
        id: 'asset-car',
        name: '二手豪华轿跑（含车位）',
        desc: '末日后开跑车纯属费油，不如立刻变现买爆 10 吨肥牛和大米！',
        value: 18000,
        sold: false,
      },
      {
        id: 'asset-watch',
        name: '收藏款机械名表',
        desc: '丧尸可不认劳力士，换成 50 箱矿泉水和双门冰柜它不香吗？',
        value: 8500,
        sold: false,
      },
      {
        id: 'asset-stock',
        name: '清仓全部股票与基金',
        desc: '趁末日前股市还没熔断，一键全部提现扫光批发大仓！',
        value: 11500,
        sold: false,
      },
    ],
    hotpotToday: false,
    pettedToday: false,
  };
}

type Listener = (state: GameState, metrics: DerivedMetrics) => void;

class GameStore {
  private state: GameState;
  private listeners = new Set<Listener>();
  private toastHandler: ((msg: string) => void) | null = null;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): GameState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw) as GameState;
      if (!parsed || typeof parsed.day !== 'number' || !parsed.containers) {
        return createInitialState();
      }
      // Ensure every defined container exists
      for (const c of SAFE_HOUSE_CONTAINERS) {
        if (!parsed.containers[c.id]) parsed.containers[c.id] = {};
      }
      return parsed;
    } catch {
      return createInitialState();
    }
  }

  private saveState(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage quota errors
    }
  }

  public setToastHandler(handler: (msg: string) => void): void {
    this.toastHandler = handler;
  }

  public notifyToast(msg: string): void {
    if (this.toastHandler) this.toastHandler(msg);
  }

  public getState(): GameState {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state, this.getMetrics());
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.saveState();
    const metrics = this.getMetrics();
    for (const listener of this.listeners) {
      listener(this.state, metrics);
    }
  }

  public resetGame(): void {
    this.state = createInitialState();
    this.emit();
  }

  public setScene(scene: SceneKey): void {
    this.state.currentScene = scene;
    this.emit();
  }

  public getCartCount(): number {
    return Object.values(this.state.cart).reduce((sum, n) => sum + (n ?? 0), 0);
  }

  public getContainerCount(containerId: string): number {
    const map = this.state.containers[containerId] ?? {};
    return Object.values(map).reduce((sum, n) => sum + (n ?? 0), 0);
  }

  public getContainerFillTier(containerId: string): 0 | 1 | 2 | 3 {
    const def = CONTAINER_MAP[containerId];
    if (!def) return 0;
    const count = this.getContainerCount(containerId);
    if (count <= 0) return 0;
    const ratio = count / def.capacity;
    if (ratio < 0.36) return 1;
    if (ratio < 0.8) return 2;
    return 3;
  }

  public getTotalItemCount(itemId: ItemId): number {
    let total = this.state.cart[itemId] ?? 0;
    for (const c of Object.values(this.state.containers)) {
      total += c[itemId] ?? 0;
    }
    return total;
  }

  public getMetrics(): DerivedMetrics {
    let foodDays = 0;
    let waterDays = 0;
    let powerDays = 0;
    let totalStoredUnits = 0;

    for (const c of Object.values(this.state.containers)) {
      for (const [id, qty] of Object.entries(c)) {
        const count = qty ?? 0;
        if (count <= 0) continue;
        totalStoredUnits += count;
        const def = ITEM_MAP[id as ItemId];
        if (!def) continue;
        foodDays += def.foodDays * count;
        waterDays += def.waterDays * count;
        powerDays += def.powerDays * count;
      }
    }

    // Balanced comfortable-days metric that rewards both food and water without harsh drop to 0
    const effectiveWater = waterDays + 3.0; // built-in starter household water reserve
    const comfortableDays =
      foodDays <= 0 ? 0 : Math.round(Math.min(foodDays, Math.max(effectiveWater, foodDays * 0.7)) * 10) / 10;

    return {
      comfortableDays,
      foodDays: Math.round(foodDays * 10) / 10,
      waterDays: Math.round(waterDays * 10) / 10,
      powerDays: Math.round(powerDays * 10) / 10,
      cartCount: this.getCartCount(),
      discoveredCount: this.state.discovered.length,
      totalItemsCount: ITEMS.length,
      totalStoredUnits,
    };
  }

  private markDiscovered(itemId: ItemId): boolean {
    if (!this.state.discovered.includes(itemId)) {
      this.state.discovered.push(itemId);
      return true;
    }
    return false;
  }

  public addToCart(itemId: ItemId, qty = 1, unitCost = 0): { ok: boolean; reason?: string; newlyDiscovered?: boolean } {
    const current = this.getCartCount();
    const space = this.state.cartCapacity - current;
    if (space <= 0) {
      return { ok: false, reason: '推车已堆满！快拉回安全屋一键上架吧' };
    }
    const actualQty = Math.min(qty, space);
    const totalCost = unitCost * actualQty;
    if (totalCost > this.state.cash) {
      return { ok: false, reason: '资金不足！按 P 打开手机变卖闲置套现' };
    }
    this.state.cash -= totalCost;
    this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + actualQty;
    const newlyDiscovered = this.markDiscovered(itemId);
    this.emit();
    return { ok: true, newlyDiscovered };
  }

  /**
   * Automatically routes items in cart to matching safe-house containers.
   * If targetContainerId is provided, prioritizes stocking only matching items for that container.
   */
  public stockFromCart(targetContainerId?: string): StockTransfer[] {
    const transfers: StockTransfer[] = [];
    const candidateContainers = targetContainerId
      ? SAFE_HOUSE_CONTAINERS.filter((c) => c.id === targetContainerId)
      : SAFE_HOUSE_CONTAINERS;

    for (const [rawId, rawQty] of Object.entries(this.state.cart)) {
      const itemId = rawId as ItemId;
      let remaining = rawQty ?? 0;
      if (remaining <= 0) continue;
      const itemDef = ITEM_MAP[itemId];
      if (!itemDef) continue;

      // Sort matching containers so ones already holding this item or having space come first
      const matching = candidateContainers
        .filter((c) => c.kind === itemDef.category)
        .sort((a, b) => {
          const aHas = (this.state.containers[a.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
          const bHas = (this.state.containers[b.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
          if (aHas !== bHas) return aHas - bHas;
          return this.getContainerCount(a.id) - this.getContainerCount(b.id);
        });

      for (const container of matching) {
        if (remaining <= 0) break;
        const used = this.getContainerCount(container.id);
        const free = container.capacity - used;
        if (free <= 0) continue;

        const move = Math.min(remaining, free);
        this.state.containers[container.id][itemId] =
          (this.state.containers[container.id][itemId] ?? 0) + move;
        remaining -= move;
        this.markDiscovered(itemId);
        transfers.push({ itemId, count: move, targetContainerId: container.id });
      }

      if (remaining <= 0) {
        delete this.state.cart[itemId];
      } else {
        this.state.cart[itemId] = remaining;
      }
    }

    if (transfers.length > 0) {
      this.emit();
    }
    return transfers;
  }

  /**
   * Unboxes one porch delivery crate: automatically tries to fly directly into safe-house shelves,
   * overflowing into the player's cart if containers are full!
   */
  public unboxPorchCrate(boxId?: string): { boxLabel: string; transfers: StockTransfer[]; toCart: number } | null {
    if (this.state.porchBoxes.length === 0) return null;
    const idx = boxId ? this.state.porchBoxes.findIndex((b) => b.id === boxId) : 0;
    if (idx < 0) return null;
    const [box] = this.state.porchBoxes.splice(idx, 1);

    const transfers: StockTransfer[] = [];
    let toCart = 0;

    for (const [rawId, rawQty] of Object.entries(box.items)) {
      const itemId = rawId as ItemId;
      let remaining = rawQty ?? 0;
      const itemDef = ITEM_MAP[itemId];
      if (!itemDef || remaining <= 0) continue;

      const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category);
      for (const container of matching) {
        if (remaining <= 0) break;
        const free = container.capacity - this.getContainerCount(container.id);
        if (free <= 0) continue;
        const move = Math.min(remaining, free);
        this.state.containers[container.id][itemId] =
          (this.state.containers[container.id][itemId] ?? 0) + move;
        remaining -= move;
        this.markDiscovered(itemId);
        transfers.push({ itemId, count: move, targetContainerId: container.id });
      }

      if (remaining > 0) {
        const cartFree = this.state.cartCapacity - this.getCartCount();
        const add = Math.min(remaining, cartFree);
        if (add > 0) {
          this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + add;
          toCart += add;
          this.markDiscovered(itemId);
        }
      }
    }

    this.emit();
    return { boxLabel: box.label, transfers, toCart };
  }

  public orderBulkOnline(itemId: ItemId, instantDeliver = false): { ok: boolean; reason?: string } {
    if (this.state.phase === 'apocalypse') {
      return { ok: false, reason: '末日已断网停运！快去破败超市“零元购”补货吧' };
    }
    const item = ITEM_MAP[itemId];
    if (!item) return { ok: false, reason: '未知商品' };
    if (this.state.cash < item.bulkPrice) {
      return { ok: false, reason: '资金不足！可切换“变卖闲置套现”补充预算' };
    }

    this.state.cash -= item.bulkPrice;
    const box: DeliveryBox = {
      id: `box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `${item.name} ×${item.bulkQty}`,
      items: { [item.id]: item.bulkQty },
    };

    if (instantDeliver) {
      this.state.porchBoxes.push(box);
    } else {
      this.state.pendingTomorrowBoxes.push(box);
    }
    this.emit();
    return { ok: true };
  }

  public sellLuxuryAsset(assetId: string): { ok: boolean; amount?: number; name?: string } {
    if (this.state.phase === 'apocalypse') {
      return { ok: false };
    }
    const asset = this.state.luxuryAssets.find((a) => a.id === assetId);
    if (!asset || asset.sold) return { ok: false };
    asset.sold = true;
    this.state.cash += asset.value;
    this.emit();
    return { ok: true, amount: asset.value, name: asset.name };
  }

  public enjoyHotpot(): { ok: boolean; msg: string; moodGain: number } {
    if (this.state.hotpotToday) {
      return { ok: false, msg: '今天刚炫完一顿大火锅，肚子圆滚滚的，明天再煮吧！', moodGain: 0 };
    }
    // Check if freezer has any hotpot ingredient
    const hotpotIds: ItemId[] = ['beef_rolls', 'shrimp_paste', 'luncheon_meat', 'self_hotpot', 'hotpot_base'];
    let usedName = '家常火锅';
    let consumed = false;

    for (const cId of ['freezer_1', 'freezer_2']) {
      const map = this.state.containers[cId];
      for (const id of hotpotIds) {
        if ((map[id] ?? 0) > 0) {
          map[id] = (map[id] ?? 1) - 1;
          if (map[id]! <= 0) delete map[id];
          usedName = ITEM_MAP[id].name;
          consumed = true;
          break;
        }
      }
      if (consumed) break;
    }

    let hasCola = false;
    for (const cId of ['freezer_1', 'freezer_2']) {
      if ((this.state.containers[cId].iced_cola ?? 0) > 0) {
        this.state.containers[cId].iced_cola! -= 1;
        if (this.state.containers[cId].iced_cola! <= 0) delete this.state.containers[cId].iced_cola;
        hasCola = true;
        break;
      }
    }

    this.state.hotpotToday = true;
    const moodGain = consumed ? (hasCola ? 18 : 12) : 6;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();

    const msg = consumed
      ? hasCola
        ? `🍲 在暖光屋里涮【${usedName}】配冰镇红罐可乐！窗外再乱也岁月静好（幸福度 +${moodGain}%）`
        : `🍲 在安全屋美滋滋涮了一锅【${usedName}】！热气腾腾太治愈了（幸福度 +${moodGain}%）`
      : `🍲 煮了一锅清汤热面暖暖身子（幸福度 +${moodGain}%，冰柜囤满肥牛卷更爽！）`;

    return { ok: true, msg, moodGain };
  }

  public petCat(): { msg: string; moodGain: number } {
    const hasCatSnack =
      (this.state.containers.snack_1.cat_can ?? 0) > 0 || (this.state.containers.snack_1.cat_food ?? 0) > 0;
    const gain = this.state.pettedToday ? 2 : hasCatSnack ? 10 : 6;
    this.state.pettedToday = true;
    this.state.mood = Math.min(100, this.state.mood + gain);
    this.emit();
    return {
      moodGain: gain,
      msg: hasCatSnack
        ? `🐱 小橘猫吃饱金枪鱼罐头翻肚皮呼噜噜～ 幸福度 +${gain}%`
        : `🐱 撸了撸软乎乎的小橘猫，心情瞬间明朗！幸福度 +${gain}%`,
    };
  }

  public consumeAlarmClock(): boolean {
    if ((this.state.cart.alarm_clock ?? 0) > 0) {
      this.state.cart.alarm_clock! -= 1;
      if (this.state.cart.alarm_clock! <= 0) delete this.state.cart.alarm_clock;
      this.emit();
      return true;
    }
    if ((this.state.containers.hardware_1.alarm_clock ?? 0) > 0) {
      this.state.containers.hardware_1.alarm_clock! -= 1;
      if (this.state.containers.hardware_1.alarm_clock! <= 0) delete this.state.containers.hardware_1.alarm_clock;
      this.emit();
      return true;
    }
    return false;
  }

  public advanceDay(): { day: number; phase: GamePhase; headline: string; description: string; deliveredCount: number } {
    if (this.state.day < -1) {
      this.state.day += 1;
    } else if (this.state.day === -1) {
      this.state.day = 1;
      this.state.phase = 'apocalypse';
    } else {
      this.state.day += 1;
    }

    this.state.hotpotToday = false;
    this.state.pettedToday = false;

    // Move pending online orders to porch boxes (only pre-apocalypse or final morning of Day 1!)
    const deliveredCount = this.state.pendingTomorrowBoxes.length;
    if (deliveredCount > 0) {
      this.state.porchBoxes.push(...this.state.pendingTomorrowBoxes);
      this.state.pendingTomorrowBoxes = [];
    }

    // Light post-apocalypse daily flavor (low anxiety, reinforces hoarding satisfaction)
    if (this.state.phase === 'apocalypse') {
      this.state.doorIntegrity = Math.max(72, this.state.doorIntegrity - 4);
      const metrics = this.getMetrics();
      if (metrics.powerDays <= 0) {
        this.state.mood = Math.max(55, this.state.mood - 4);
      } else {
        this.state.mood = Math.min(100, this.state.mood + 2);
      }
    }

    this.emit();

    if (this.state.day === -2) {
      return {
        day: -2,
        phase: 'pre',
        headline: 'Day -2 · 城市传言四起，快递大箱已堆满门口',
        description:
          deliveredCount > 0
            ? `昨日网购的 ${deliveredCount} 个大宗快递箱已送到门口！快拆箱一键飞入冰柜和货架，再去超市扫一轮吧！`
            : '超市里开始出现抢购风潮，趁现在货源充足，推购物车多囤点肥牛、可乐和矿泉水！',
        deliveredCount,
      };
    }
    if (this.state.day === -1) {
      return {
        day: -1,
        phase: 'pre',
        headline: 'Day -1 · 末日前最后 24 小时！终极扫货冲刺',
        description:
          '天空逐渐阴沉，明天全城就将断网封控。把剩下资金全部花光，用手机变卖闲置把大冰柜和货架塞到爆仓！',
        deliveredCount,
      };
    }
    if (this.state.day === 1) {
      return {
        day: 1,
        phase: 'apocalypse',
        headline: 'Day 1 · 末日降临！暴风雨与游荡丧尸',
        description:
          '防盗门外冷雨倾盆、丧尸在街道游荡，超市已切换为破败“零元购”态！还好你屋里灯火通明、货架爆满，快煮顿火锅撸猫压压惊吧！',
        deliveredCount,
      };
    }

    return {
      day: this.state.day,
      phase: 'apocalypse',
      headline: `Day ${this.state.day} · 末日安稳躺平日`,
      description:
        '昨晚几只丧尸拍了会儿三级防盗门就悻悻走开了，屋里货架纹丝不动。今天可以宅家吃火锅，或趁白天去超市免费“零元购”补货！',
      deliveredCount,
    };
  }
}

export const gameStore = new GameStore();
