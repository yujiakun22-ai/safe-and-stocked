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
  harvestedToday: boolean;
  bathedToday: boolean;
  radioUsedToday: boolean;
  peepholeUsedToday: boolean;
  cartUpgradeLevel: number; // 0 -> 36, 1 -> 54, 2 -> 72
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
  containers.med_1 = {
    medkit: 2,
    antibiotics: 2,
  };
  containers.bath_1 = {
    toilet_paper: 4,
    shampoo_set: 2,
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
    'medkit',
    'antibiotics',
    'toilet_paper',
    'shampoo_set',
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
    harvestedToday: false,
    bathedToday: false,
    radioUsedToday: false,
    peepholeUsedToday: false,
    cartUpgradeLevel: 0,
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
      // Safe migration for older saves upgrading to the 8-room / 9-container fortress
      const hadMed = Boolean(parsed.containers.med_1);
      const hadBath = Boolean(parsed.containers.bath_1);
      for (const c of SAFE_HOUSE_CONTAINERS) {
        if (!parsed.containers[c.id]) parsed.containers[c.id] = {};
      }

      // Migrate legacy medkit from hardware_1 -> med_1
      const legacyMedkit = parsed.containers.hardware_1?.medkit ?? 0;
      if (legacyMedkit > 0) {
        parsed.containers.med_1.medkit = (parsed.containers.med_1.medkit ?? 0) + legacyMedkit;
        delete parsed.containers.hardware_1.medkit;
      }

      if (!hadMed) {
        parsed.containers.med_1.medkit = Math.max(parsed.containers.med_1.medkit ?? 0, 2);
        parsed.containers.med_1.antibiotics = Math.max(parsed.containers.med_1.antibiotics ?? 0, 2);
      }
      if (!hadBath) {
        parsed.containers.bath_1.toilet_paper = Math.max(parsed.containers.bath_1.toilet_paper ?? 0, 4);
        parsed.containers.bath_1.shampoo_set = Math.max(parsed.containers.bath_1.shampoo_set ?? 0, 2);
      }

      if (typeof parsed.hotpotToday !== 'boolean') parsed.hotpotToday = false;
      if (typeof parsed.pettedToday !== 'boolean') parsed.pettedToday = false;
      if (typeof parsed.harvestedToday !== 'boolean') parsed.harvestedToday = false;
      if (typeof parsed.bathedToday !== 'boolean') parsed.bathedToday = false;
      if (typeof parsed.radioUsedToday !== 'boolean') parsed.radioUsedToday = false;
      if (typeof parsed.peepholeUsedToday !== 'boolean') parsed.peepholeUsedToday = false;
      if (typeof parsed.cartUpgradeLevel !== 'number' || Number.isNaN(parsed.cartUpgradeLevel)) {
        parsed.cartUpgradeLevel = parsed.cartCapacity >= 72 ? 2 : parsed.cartCapacity >= 54 ? 1 : 0;
      }
      if (!Array.isArray(parsed.discovered)) {
        parsed.discovered = [];
      }
      for (const c of Object.values(parsed.containers)) {
        for (const [id, qty] of Object.entries(c)) {
          if ((qty ?? 0) > 0 && ITEM_MAP[id as ItemId] && !parsed.discovered.includes(id as ItemId)) {
            parsed.discovered.push(id as ItemId);
          }
        }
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
    const hotpotIds: ItemId[] = [
      'beef_rolls',
      'shrimp_paste',
      'hydro_veggies',
      'luncheon_meat',
      'self_hotpot',
      'hotpot_base',
    ];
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

  /**
   * Routes newly produced/rewarded items directly into matching safe-house containers first,
   * overflowing into the shopping cart if shelves are full.
   * When forceDeliver is true, any remaining units are placed in the first matching container so rewards are never lost.
   */
  private depositItem(
    itemId: ItemId,
    qty: number,
    forceDeliver = false
  ): { transfers: StockTransfer[]; toCart: number } {
    const transfers: StockTransfer[] = [];
    let toCart = 0;
    let remaining = qty;
    const itemDef = ITEM_MAP[itemId];
    if (!itemDef || remaining <= 0) return { transfers, toCart };

    const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category).sort(
      (a, b) => this.getContainerCount(a.id) - this.getContainerCount(b.id)
    );

    for (const container of matching) {
      if (remaining <= 0) break;
      const free = container.capacity - this.getContainerCount(container.id);
      if (free <= 0) continue;
      const move = Math.min(remaining, free);
      this.state.containers[container.id][itemId] = (this.state.containers[container.id][itemId] ?? 0) + move;
      remaining -= move;
      this.markDiscovered(itemId);
      transfers.push({ itemId, count: move, targetContainerId: container.id });
    }

    if (remaining > 0) {
      const cartFree = this.state.cartCapacity - this.getCartCount();
      const add = Math.min(remaining, cartFree);
      if (add > 0) {
        this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + add;
        remaining -= add;
        toCart += add;
        this.markDiscovered(itemId);
      }
    }

    if (remaining > 0 && forceDeliver && matching.length > 0) {
      const fallback = matching[0];
      this.state.containers[fallback.id][itemId] = (this.state.containers[fallback.id][itemId] ?? 0) + remaining;
      this.markDiscovered(itemId);
      transfers.push({ itemId, count: remaining, targetContainerId: fallback.id });
      remaining = 0;
    }

    return { transfers, toCart };
  }

  private consumeItemAnywhere(itemId: ItemId, qty: number): number {
    let left = qty;
    // Prefer consuming from containers first, then cart
    for (const c of SAFE_HOUSE_CONTAINERS) {
      if (left <= 0) break;
      const map = this.state.containers[c.id];
      const have = map?.[itemId] ?? 0;
      if (have <= 0) continue;
      const take = Math.min(have, left);
      map[itemId] = have - take;
      if (map[itemId]! <= 0) delete map[itemId];
      left -= take;
    }
    if (left > 0) {
      const haveCart = this.state.cart[itemId] ?? 0;
      if (haveCart > 0) {
        const take = Math.min(haveCart, left);
        this.state.cart[itemId] = haveCart - take;
        if (this.state.cart[itemId]! <= 0) delete this.state.cart[itemId];
        left -= take;
      }
    }
    return qty - left;
  }

  /**
   * Once per day: harvests 2× hydro_veggies + 2× fresh_strawberry from the 3-tier LED hydroponic greenhouse
   * directly into the cold-storage freezers (overflowing to the cart if freezers are full).
   */
  public harvestGreenhouse(): { ok: boolean; msg: string; transfers: StockTransfer[] } {
    if (this.state.harvestedToday) {
      return {
        ok: false,
        msg: '🌱 今天的水培生菜和红颜草莓已经采摘过啦，等补光灯照一晚明天再来现摘吧！',
        transfers: [],
      };
    }

    // Check whether there is room in freezers or cart
    const freezerFree = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === 'freezer').reduce(
      (sum, c) => sum + Math.max(0, c.capacity - this.getContainerCount(c.id)),
      0
    );
    const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
    if (freezerFree + cartFree <= 0) {
      return {
        ok: false,
        msg: '❄️ 大冰柜和推车都塞爆啦！先去吃顿火锅腾点格子再来水培温室采摘吧',
        transfers: [],
      };
    }

    const r1 = this.depositItem('hydro_veggies', 2);
    const r2 = this.depositItem('fresh_strawberry', 2);
    const transfers = [...r1.transfers, ...r2.transfers];
    const toCart = r1.toCart + r2.toCart;

    this.state.harvestedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();

    const destHint =
      toCart > 0 && transfers.length > 0
        ? '已自动飞入大冷库（多余部分装入推车）！'
        : toCart > 0
          ? '冰柜已爆仓，新鲜果蔬已装入购物车！'
          : '已直飞大冷库恒温保鲜！';

    return {
      ok: true,
      msg: `🌱 水培温室大丰收！现摘【水培脆嫩生菜 ×2 + 温室红颜草莓 ×2】，${destHint}`,
      transfers,
    };
  }

  /**
   * Once per day: enjoy a luxury warm bubble bath in the Spa Bathroom.
   * Grants +14% mood, boosted to +20% when shampoo_set or fluffy_towel is stocked in bath_1!
   */
  public takeHotBath(): { ok: boolean; msg: string; moodGain: number } {
    if (this.state.bathedToday) {
      return {
        ok: false,
        msg: '🛁 今天刚泡完香喷喷的恒温泡泡浴，浑身暖烘烘的，明天再来享受吧！',
        moodGain: 0,
      };
    }

    const bathStock = this.state.containers.bath_1 ?? {};
    const hasLuxuryBath = (bathStock.shampoo_set ?? 0) > 0 || (bathStock.fluffy_towel ?? 0) > 0;
    const moodGain = hasLuxuryBath ? 20 : 14;

    this.state.bathedToday = true;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();

    const msg = hasLuxuryBath
      ? `🛁 在暖光恒温浴缸泡了个香氛泡泡浴，再裹上纯棉厚浴巾！窗外暴雨彻底与我无关（幸福度 +${moodGain}%）`
      : `🛁 舒舒服服泡了个恒温热水澡，洗去一整天囤货疲惫！（幸福度 +${moodGain}%，囤齐香氛洗护或厚浴巾更享受）`;

    return { ok: true, msg, moodGain };
  }

  /**
   * Upgrades the shopping cart capacity at the Medbay & Workshop workbench:
   * Level 0 (36) -> Level 1 (54) -> Level 2 (72).
   * Once maxed at 72, crafts +2 alarm_clock decoys directly into hardware_1 / cart!
   */
  public upgradeCartAtWorkbench(): { ok: boolean; msg: string; newCapacity: number } {
    const capacities = [36, 54, 72];
    if (this.state.cartUpgradeLevel < 2) {
      this.state.cartUpgradeLevel += 1;
      this.state.cartCapacity = capacities[this.state.cartUpgradeLevel];
      this.emit();
      return {
        ok: true,
        msg: `🔧 工坊焊架扩容完成！3D 购物车升级至 Lv.${this.state.cartUpgradeLevel}（容量 ${this.state.cartCapacity} 格），去超市一车扫穿！`,
        newCapacity: this.state.cartCapacity,
      };
    }

    const res = this.depositItem('alarm_clock', 2);
    const crafted = res.transfers.reduce((s, t) => s + t.count, 0) + res.toCart;
    if (crafted <= 0) {
      return {
        ok: false,
        msg: '🔧 购物车已满级（72 格），且五金架与推车都塞满啦，腾出空间即可再敲发条闹钟！',
        newCapacity: this.state.cartCapacity,
      };
    }

    this.emit();
    return {
      ok: true,
      msg: `🔧 购物车已达满级（72 格），顺手在工坊改装出 ${crafted} 个【引怪发条闹钟】存入五金架/推车！`,
      newCapacity: this.state.cartCapacity,
    };
  }

  /**
   * Resolves the daily Peephole (armored airlock door) or Shortwave Radio (workshop) event.
   * - 'refuse': politely turn away freeloading neighbor / enjoy soothing radio oldies (+6% mood).
   * - 'barter': trade 2× instant_noodles / iced_cola / toilet_paper for 1× battery_pack + 1× game_cart + 1× antibiotics!
   */
  public resolveRoomEvent(source: 'peephole' | 'radio', action: 'refuse' | 'barter'): { ok: boolean; msg: string } {
    if (source === 'peephole' && this.state.peepholeUsedToday) {
      return { ok: false, msg: '👁️ 今天装甲门外已经恢复安静，明天再来猫眼看看走廊动静吧！' };
    }
    if (source === 'radio' && this.state.radioUsedToday) {
      return { ok: false, msg: '📻 今天的短波电台广播时段已结束，明天再调频收听末日频道吧！' };
    }

    if (action === 'refuse') {
      if (source === 'peephole') {
        this.state.peepholeUsedToday = true;
      } else {
        this.state.radioUsedToday = true;
      }
      this.state.mood = Math.min(100, this.state.mood + 6);
      this.emit();
      return {
        ok: true,
        msg:
          source === 'peephole'
            ? '🧊 隔着三级防盗门高冷回绝了蹭吃邻居，听着脚步声悻悻离开，安全感爆棚！（心情 +6%）'
            : '🎵 调到末日深夜电台静静听完一首复古暖心老歌，屋里灯火格外温柔（心情 +6%）',
      };
    }

    // Barter requires 2 units of instant_noodles / iced_cola / toilet_paper (prefer 2 of a single item, or 2 combined)
    const barterPool: ItemId[] = ['instant_noodles', 'iced_cola', 'toilet_paper'];
    const singlePick = barterPool.find((id) => this.getTotalItemCount(id) >= 2);
    let paidLabel = '';

    if (singlePick) {
      this.consumeItemAnywhere(singlePick, 2);
      paidLabel = `2 份【${ITEM_MAP[singlePick].name}】`;
    } else {
      const totalAvailable = barterPool.reduce((sum, id) => sum + this.getTotalItemCount(id), 0);
      if (totalAvailable < 2) {
        return {
          ok: false,
          msg: '库存不足！需要仓库或推车里有至少 2 份【红烧泡面 / 冰镇可乐 / 加厚卷纸】才能完成以物易物',
        };
      }
      let need = 2;
      const parts: string[] = [];
      for (const id of barterPool) {
        if (need <= 0) break;
        const taken = this.consumeItemAnywhere(id, need);
        if (taken > 0) {
          need -= taken;
          parts.push(`${ITEM_MAP[id].name}×${taken}`);
        }
      }
      paidLabel = parts.join(' + ');
    }

    // Deliver rare barter rewards cleanly into containers/cart (forceDeliver ensures reward is never lost)
    this.depositItem('battery_pack', 1, true);
    this.depositItem('game_cart', 1, true);
    this.depositItem('antibiotics', 1, true);

    if (source === 'peephole') {
      this.state.peepholeUsedToday = true;
    } else {
      this.state.radioUsedToday = true;
    }
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();

    return {
      ok: true,
      msg:
        source === 'peephole'
          ? `🤝 隔门递出 ${paidLabel}，跟靠谱邻居换回【储能电池 + 复古卡带 + 广谱消炎药】各 1 件！`
          : `📡 通过短波商队用 ${paidLabel} 顺利换回【储能电池 + 复古卡带 + 广谱消炎药】各 1 件！`,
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
    this.state.harvestedToday = false;
    this.state.bathedToday = false;
    this.state.radioUsedToday = false;
    this.state.peepholeUsedToday = false;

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
