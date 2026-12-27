import { CONTAINER_MAP, SAFE_HOUSE_CONTAINERS } from '../data/containers';
import {
  DECORATIONS,
  DECORATION_MAP,
  DECOR_CATEGORY_LABELS,
  DECOR_SLOTS,
  DECOR_SLOT_MAP,
  type DecorationId,
} from '../data/decorations';
import {
  DISASTER_MAP,
  DISASTER_ORDER,
  type DisasterId,
  type DisasterSettlement,
  type ReadinessCheckItem,
  type WeatherVisualMode,
} from '../data/disasters';
import {
  ALARM_PACK_PRICE,
  ALARM_PACK_QTY,
  ARMOR_MAP,
  WEAPON_MAP,
  type ArmorId,
  type WeaponId,
} from '../data/gear';
import { ITEM_MAP, ITEMS, type ContainerKind, type ItemId } from '../data/items';
import {
  CLUE_STASH_MAP,
  CLUE_STASH_POOL,
  SHOP_MAP,
  type CablewayStatus,
  type ClueSource,
  type ClueStashDef,
  type ShopId,
  type TreasureClueState,
} from '../data/locations';
import type { SafeHouseFloor, SafeHouseZone } from '../data/rooms';
import {
  ROOFTOP_POT_DEFAULTS,
  SNIPER_AMMO_PACK_COST,
  SNIPER_AMMO_PACK_COUNT,
  SNIPER_RIFLE_MAP,
  createInitialRooftopConservatory,
  type RooftopPotSlot,
  type RooftopStatus,
  type SniperEnemyKind,
  type SniperRifleId,
} from '../data/rooftop';
import {
  DOWNHILL_CLUE_NOTES,
  FARM_CROP_MAP,
  FARM_PLOT_DEFS,
  FARM_PLOT_MAP,
  GARDEN_SLOT_DEFS,
  GARDEN_SLOT_MAP,
  GARDEN_SPECIES_MAP,
  GUARD_DOG_INFO,
  POND_CATCHES,
  POND_CATCH_MAP,
  POND_DAILY_LIMIT,
  createInitialFarmPlots,
  createInitialGardenSlots,
  type FarmCropId,
  type FarmPlotState,
  type GardenSlotState,
  type GardenSpeciesId,
  type PondCatchDef,
  type PondCatchId,
  type PondDriftKind,
  type SpringWaterStatus,
} from '../data/yard';
import { gameEvents, type DayAdvancePayload } from '../events/gameEvents';

export type GamePhase = 'pre' | 'apocalypse';
export type SceneKey = 'SafeHouseScene' | 'DistrictScene' | 'SupermarketScene';
export type CameraMode = 'follow' | 'overview';

export interface WeatherState {
  activeDisaster: DisasterId | null;
  daysRemaining: number;
  forecastDisaster: DisasterId | null;
  survivedDisasters: DisasterId[];
  disasterCycleIndex: number; // 0..4 rotating through DISASTER_ORDER
  lastSettlement: DisasterSettlement | null;
}

function isValidDisasterId(val: unknown): val is DisasterId {
  return typeof val === 'string' && val in DISASTER_MAP;
}

function isValidWeaponId(val: unknown): val is WeaponId {
  return typeof val === 'string' && val in WEAPON_MAP;
}

function isValidArmorId(val: unknown): val is ArmorId {
  return typeof val === 'string' && val in ARMOR_MAP;
}

function isValidSniperRifleId(val: unknown): val is SniperRifleId {
  return typeof val === 'string' && val in SNIPER_RIFLE_MAP;
}

function normalizeSceneKey(scene: SceneKey): 'SafeHouseScene' | 'DistrictScene' {
  return scene === 'SupermarketScene' ? 'DistrictScene' : scene;
}

export interface DeliveryBox {
  id: string;
  label: string;
  items: Partial<Record<ItemId, number>>;
}

export type PorchBox = DeliveryBox;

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

export interface EstatePantry {
  yardVeggies: number;
  greenhouseFresh: number;
  pondFish: number;
}

export interface ExpeditionBuff {
  active: boolean;
  tier: 1 | 2;
  label: string;
  expiresAfterDay: number;
  moveSpeedMult: number;
  extraSweep: number;
  comboWindowBonus: number;
  bonusLootChance: number;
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
  cablewayCargoBoxes: PorchBox[];
  treasureClues: TreasureClueState[];
  radioClueScannedToday: boolean;
  watchtowerClueScannedToday: boolean;
  discovered: ItemId[];
  luxuryAssets: LuxuryAsset[];
  hotpotToday: boolean;
  pettedToday: boolean;
  harvestedToday: boolean;
  bathedToday: boolean;
  radioUsedToday: boolean;
  peepholeUsedToday: boolean;
  cartUpgradeLevel: number; // 0 -> 36, 1 -> 54, 2 -> 72
  safeHouseFloor: SafeHouseFloor;
  safeHouseZone: SafeHouseZone;
  cameraMode: CameraMode;
  unlockedDecorations: DecorationId[];
  placedDecorations: Partial<Record<string, DecorationId>>;
  decorRotations: Partial<Record<string, number>>; // quarter-turn steps 0 | 1 | 2 | 3
  decorActiveToggles: Partial<Record<string, boolean>>; // fireplace lit / vinyl playing
  claimedBlueprintsToday: Partial<Record<ShopId, boolean>>;
  shopShelfStocksToday: Record<string, number>;
  claimedStashesToday: Record<string, boolean>;
  unlockedSideDoorsToday: Record<string, boolean>;
  flippedBreakersToday: Record<string, boolean>;
  exploredZonesToday: Record<string, boolean>;
  clinicUsedToday: boolean;
  farmPlots: FarmPlotState[];
  farmCanopyClosed: boolean;
  dogPettedToday: boolean;
  dogFedToday: boolean;
  gardenSlots: GardenSlotState[];
  pondFishesCaughtToday: number;
  pondTotalCatches: number;
  pondCaughtSpecies: PondCatchId[];
  springSluiceOpen: boolean;
  springSluiceMaintainedToday: boolean;
  b1FilterFlushedToday: boolean;
  pondDriftKind: PondDriftKind | null;
  pondDriftClaimedToday: boolean;
  pondFishStock: number;
  dogFishDigDoneToday: boolean;
  discoveredClueNotes: string[];
  ownedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  ownedArmors: ArmorId[];
  equippedArmor: ArmorId;
  armorShield: number;
  scraped: boolean;
  zombiesDefeatedTotal: number;
  estatePantry: EstatePantry;
  expeditionBuff: ExpeditionBuff | null;
  weather: WeatherState;
  rooftopSolarCleanedToday: boolean;
  rooftopRainCoverClosed: boolean;
  rooftopRainHarvestedToday: boolean;
  rooftopRainBufferJugs: number;
  rooftopConservatory: RooftopPotSlot[];
  sniperRifleId: SniperRifleId;
  ownedSniperRifles: SniperRifleId[];
  sniperMag: number;
  sniperReserveAmmo: number;
  rooftopAmmoCrateClaimedToday: boolean;
  sniperKillsTotal: number;
  sniperHeadshotsTotal: number;
  sniperRaidersRepelledTotal: number;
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
  cozyScore: number;
  placedDecorCount: number;
  unlockedDecorCount: number;
  totalDecorCount: number;
}

const STORAGE_KEY = 'safe-and-stocked-p0-save-v1';

const BARTER_POOL_ITEMS: ItemId[] = ['instant_noodles', 'iced_cola', 'toilet_paper'];
const MED_TREATMENT_ORDER: ItemId[] = ['disinfectant', 'vitamin_pack', 'medkit', 'antibiotics'];
const ZOMBIE_DROP_POOL: ItemId[] = ['alarm_clock', 'disinfectant', 'vitamin_pack', 'medkit'];

const CONSUMABLE_ITEM_FLAVOR: Partial<Record<ItemId, string>> = {
  // 冷饮与鲜果（含水培红颜草莓）
  iced_cola: '🥤 咔哒拉开一罐冰镇红罐可乐，绵密气泡瞬间解压',
  orange_juice: '🍊 倒了一大杯冰鲜纯橙汁，酸甜冰爽维C满满',
  fresh_strawberry: '🍓 现洗了一大碗温室红颜大草莓，一口爆汁甜到心坎里',
  // 冰柜熟食与简餐
  beef_rolls: '🥩 在小锅里涮了一盘雪花肥牛卷，暖呼呼超满足',
  shrimp_paste: '🦐 煮了一碗 Q 弹鲜嫩的毛肚虾滑，宅家奢侈感拉满',
  hydro_veggies: '🥗 拌了一盘现摘水培脆嫩生菜沙拉，清脆爽口超治愈',
  luncheon_meat: '🥓 平底锅煎了几片焦香火腿午餐肉，满屋飘香',
  frozen_dumplings: '🥟 煮了一碗热气腾腾的三鲜速冻水饺，一口一个太舒服',
  self_hotpot: '🍲 拆开一盒冒热气的麻辣自热小火锅，红油飘香暖胃解压',
  hotpot_base: '🫕 用牛油底料煮了一小锅热辣冒菜，浑身暖洋洋',
  // 干货轻食
  rice_sack: '🍚 焖了一锅油亮喷香的东北大米饭，踏实感拉满',
  instant_noodles: '🍜 泡了一碗灵魂红烧牛肉面，连汤带面炫得干干净净',
  canned_peach: '🍑 拧开一罐冰糖黄桃罐头，清甜果肉瞬间治愈心情',
  // 零食与萌宠加餐
  potato_chips: '🥔 窝在暖灯下咔哧咔哧炫完一包厚切薯片，快乐加倍',
  luosifen: '🌶️ 隔着三级防盗门放心大胆煮了一碗加辣螺蛳粉，过瘾',
  chocolate_bar: '🍫 咬下一块丝滑榛子黑巧克力，浓郁可可瞬间回血',
  cat_food: '🐱 给小橘猫添了一大碗高肉全价猫粮，主子埋头干饭直呼噜',
  cat_can: '🥫 给小橘猫开了盒金枪鱼主食猫罐，立刻翻肚皮蹭腿卖萌',
  pet_care_kit: '🐾 给小橘猫喂了支营养化毛膏，毛发蓬松油亮超健康',
  // 饮用水与维C
  water_case: '💧 开了一瓶清冽甘甜的矿泉水痛快畅饮，顺手给橘猫换鲜水',
  water_jug: '🫖 烧开一壶纯净大桶水沏了杯暖胃热茶，岁月静好',
  vitamin_pack: '💊 嚼了一粒复合维生素，阴雨末日照样元气满满',
};

function getStarterUnlockedDecorations(): DecorationId[] {
  return DECORATIONS.filter((d) => d.starterUnlocked).map((d) => d.id);
}

function getDefaultPlacedDecorations(): Partial<Record<string, DecorationId>> {
  const placed: Partial<Record<string, DecorationId>> = {};
  for (const slot of DECOR_SLOTS) {
    if (slot.defaultDecorId) {
      placed[slot.id] = slot.defaultDecorId;
    }
  }
  return placed;
}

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
    cablewayCargoBoxes: [],
    treasureClues: [],
    radioClueScannedToday: false,
    watchtowerClueScannedToday: false,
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
    safeHouseFloor: 'ground',
    safeHouseZone: 'yard',
    cameraMode: 'follow',
    unlockedDecorations: getStarterUnlockedDecorations(),
    placedDecorations: getDefaultPlacedDecorations(),
    decorRotations: {},
    decorActiveToggles: { slot_lounge_fireplace: true },
    claimedBlueprintsToday: {},
    shopShelfStocksToday: {},
    claimedStashesToday: {},
    unlockedSideDoorsToday: {},
    flippedBreakersToday: {},
    exploredZonesToday: {},
    clinicUsedToday: false,
    farmPlots: createInitialFarmPlots(),
    farmCanopyClosed: false,
    dogPettedToday: false,
    dogFedToday: false,
    gardenSlots: createInitialGardenSlots(),
    pondFishesCaughtToday: 0,
    pondTotalCatches: 0,
    pondCaughtSpecies: [],
    springSluiceOpen: true,
    springSluiceMaintainedToday: false,
    b1FilterFlushedToday: false,
    pondDriftKind: 'bottle',
    pondDriftClaimedToday: false,
    pondFishStock: 0,
    dogFishDigDoneToday: false,
    discoveredClueNotes: [],
    ownedWeapons: ['baseball_bat'],
    equippedWeapon: 'baseball_bat',
    ownedArmors: ['none'],
    equippedArmor: 'none',
    armorShield: 0,
    scraped: false,
    zombiesDefeatedTotal: 0,
    estatePantry: { yardVeggies: 0, greenhouseFresh: 0, pondFish: 0 },
    expeditionBuff: null,
    weather: {
      activeDisaster: null,
      daysRemaining: 0,
      forecastDisaster: null,
      survivedDisasters: [],
      disasterCycleIndex: 0,
      lastSettlement: null,
    },
    rooftopSolarCleanedToday: false,
    rooftopRainCoverClosed: false,
    rooftopRainHarvestedToday: false,
    rooftopRainBufferJugs: 1,
    rooftopConservatory: createInitialRooftopConservatory(),
    sniperRifleId: 'air_hunter',
    ownedSniperRifles: ['air_hunter'],
    sniperMag: SNIPER_RIFLE_MAP.air_hunter.magSize,
    sniperReserveAmmo: 12,
    rooftopAmmoCrateClaimedToday: false,
    sniperKillsTotal: 0,
    sniperHeadshotsTotal: 0,
    sniperRaidersRepelledTotal: 0,
  };
}

type Listener = (state: GameState, metrics: DerivedMetrics) => void;

class GameStore {
  private state: GameState;
  private listeners = new Set<Listener>();
  private toastHandler: ((msg: string) => void) | null = null;
  private decorInteractedToday = new Set<string>();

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

      // Safe migration for Phase 1 multi-floor + follow-cam + decoration fields
      if (parsed.safeHouseFloor !== 'ground' && parsed.safeHouseFloor !== 'basement') {
        parsed.safeHouseFloor = 'ground';
      }
      if (
        parsed.safeHouseZone !== 'yard' &&
        parsed.safeHouseZone !== 'interior' &&
        parsed.safeHouseZone !== 'rooftop'
      ) {
        parsed.safeHouseZone = 'yard';
      }
      if (parsed.cameraMode !== 'follow' && parsed.cameraMode !== 'overview') {
        parsed.cameraMode = 'follow';
      }

      const starterUnlocked = getStarterUnlockedDecorations();
      if (!Array.isArray(parsed.unlockedDecorations)) {
        parsed.unlockedDecorations = starterUnlocked;
      } else {
        const cleanedUnlocked = new Set<DecorationId>();
        for (const id of starterUnlocked) cleanedUnlocked.add(id);
        for (const rawId of parsed.unlockedDecorations) {
          if (DECORATION_MAP[rawId as DecorationId]) {
            cleanedUnlocked.add(rawId as DecorationId);
          }
        }
        parsed.unlockedDecorations = Array.from(cleanedUnlocked);
      }

      if (!parsed.placedDecorations || typeof parsed.placedDecorations !== 'object') {
        parsed.placedDecorations = getDefaultPlacedDecorations();
      } else {
        const cleanedPlaced: Partial<Record<string, DecorationId>> = {};
        for (const [slotId, rawDecorId] of Object.entries(parsed.placedDecorations)) {
          const slot = DECOR_SLOT_MAP[slotId];
          const decor = rawDecorId ? DECORATION_MAP[rawDecorId as DecorationId] : undefined;
          if (slot && decor && decor.category === slot.category) {
            cleanedPlaced[slotId] = decor.id;
            if (!parsed.unlockedDecorations.includes(decor.id)) {
              parsed.unlockedDecorations.push(decor.id);
            }
          }
        }
        parsed.placedDecorations = cleanedPlaced;
      }

      if (!parsed.decorRotations || typeof parsed.decorRotations !== 'object') {
        parsed.decorRotations = {};
      } else {
        const cleanedRots: Partial<Record<string, number>> = {};
        for (const [slotId, step] of Object.entries(parsed.decorRotations)) {
          if (DECOR_SLOT_MAP[slotId] && typeof step === 'number' && Number.isFinite(step)) {
            cleanedRots[slotId] = ((Math.trunc(step) % 4) + 4) % 4;
          }
        }
        parsed.decorRotations = cleanedRots;
      }

      if (!parsed.decorActiveToggles || typeof parsed.decorActiveToggles !== 'object') {
        parsed.decorActiveToggles = { slot_lounge_fireplace: true };
      }

      // Safe migration for Phase 2 commercial district fields & legacy scene key
      if (parsed.currentScene === 'SupermarketScene') {
        parsed.currentScene = 'DistrictScene';
      } else if (parsed.currentScene !== 'SafeHouseScene' && parsed.currentScene !== 'DistrictScene') {
        parsed.currentScene = 'SafeHouseScene';
      }

      if (!parsed.claimedBlueprintsToday || typeof parsed.claimedBlueprintsToday !== 'object') {
        parsed.claimedBlueprintsToday = {};
      }

      if (!parsed.claimedStashesToday || typeof parsed.claimedStashesToday !== 'object') {
        parsed.claimedStashesToday = {};
      }
      if (!parsed.unlockedSideDoorsToday || typeof parsed.unlockedSideDoorsToday !== 'object') {
        parsed.unlockedSideDoorsToday = {};
      }
      if (!parsed.flippedBreakersToday || typeof parsed.flippedBreakersToday !== 'object') {
        parsed.flippedBreakersToday = {};
      }
      if (!parsed.exploredZonesToday || typeof parsed.exploredZonesToday !== 'object') {
        parsed.exploredZonesToday = {};
      }
      if (typeof parsed.clinicUsedToday !== 'boolean') {
        parsed.clinicUsedToday = false;
      }

      if (!Array.isArray(parsed.farmPlots) || parsed.farmPlots.length !== FARM_PLOT_DEFS.length) {
        parsed.farmPlots = createInitialFarmPlots();
      } else {
        parsed.farmPlots = FARM_PLOT_DEFS.map((def, idx) => {
          const raw = parsed.farmPlots[idx];
          const cropId = raw?.cropId && raw.cropId in FARM_CROP_MAP ? (raw.cropId as FarmCropId) : null;
          const rawStage = typeof raw?.stage === 'number' ? Math.trunc(raw.stage) : 0;
          const stage = (cropId ? Math.max(1, Math.min(3, rawStage || 1)) : 0) as 0 | 1 | 2 | 3;
          const progressDays =
            cropId && typeof raw?.progressDays === 'number' && Number.isFinite(raw.progressDays)
              ? Math.max(0, Math.trunc(raw.progressDays))
              : stage >= 3
                ? FARM_CROP_MAP[cropId!]?.growDays ?? 1
                : Math.max(0, stage - 1);
          return {
            id: def.id,
            cropId,
            stage,
            wateredToday: Boolean(raw?.wateredToday),
            progressDays,
          };
        });
      }
      if (typeof parsed.farmCanopyClosed !== 'boolean') {
        parsed.farmCanopyClosed = false;
      }
      if (typeof parsed.dogPettedToday !== 'boolean') {
        parsed.dogPettedToday = false;
      }
      if (typeof parsed.dogFedToday !== 'boolean') {
        parsed.dogFedToday = false;
      }

      if (!Array.isArray(parsed.gardenSlots) || parsed.gardenSlots.length !== GARDEN_SLOT_DEFS.length) {
        parsed.gardenSlots = createInitialGardenSlots();
      } else {
        parsed.gardenSlots = GARDEN_SLOT_DEFS.map((def, idx) => {
          const raw = parsed.gardenSlots[idx];
          const speciesId =
            raw?.speciesId && raw.speciesId in GARDEN_SPECIES_MAP ? (raw.speciesId as GardenSpeciesId) : null;
          const rawStage = typeof raw?.stage === 'number' ? Math.trunc(raw.stage) : 0;
          const stage = (speciesId ? Math.max(1, Math.min(3, rawStage || 1)) : 0) as 0 | 1 | 2 | 3;
          const progressDays =
            speciesId && typeof raw?.progressDays === 'number' && Number.isFinite(raw.progressDays)
              ? Math.max(0, Math.trunc(raw.progressDays))
              : stage >= 3
                ? GARDEN_SPECIES_MAP[speciesId!]?.growDays ?? 1
                : Math.max(0, stage - 1);
          return {
            id: def.id,
            speciesId,
            stage,
            wateredToday: Boolean(raw?.wateredToday),
            progressDays,
          };
        });
      }
      if (typeof parsed.pondFishesCaughtToday !== 'number' || !Number.isFinite(parsed.pondFishesCaughtToday)) {
        parsed.pondFishesCaughtToday = 0;
      } else {
        parsed.pondFishesCaughtToday = Math.max(0, Math.min(POND_DAILY_LIMIT, Math.trunc(parsed.pondFishesCaughtToday)));
      }
      if (typeof parsed.pondTotalCatches !== 'number' || !Number.isFinite(parsed.pondTotalCatches)) {
        parsed.pondTotalCatches = 0;
      } else {
        parsed.pondTotalCatches = Math.max(0, Math.trunc(parsed.pondTotalCatches));
      }
      if (!Array.isArray(parsed.pondCaughtSpecies)) {
        parsed.pondCaughtSpecies = [];
      } else {
        parsed.pondCaughtSpecies = Array.from(
          new Set(parsed.pondCaughtSpecies.filter((id): id is PondCatchId => typeof id === 'string' && id in POND_CATCH_MAP))
        );
      }

      // Safe migration for M1 Mountain Spring Water-Cycle & Pond-Waterfall Synergy fields
      if (typeof parsed.springSluiceOpen !== 'boolean') {
        parsed.springSluiceOpen = true;
      }
      if (typeof parsed.springSluiceMaintainedToday !== 'boolean') {
        parsed.springSluiceMaintainedToday = false;
      }
      if (typeof parsed.b1FilterFlushedToday !== 'boolean') {
        parsed.b1FilterFlushedToday = false;
      }
      if (parsed.pondDriftKind !== 'bottle' && parsed.pondDriftKind !== 'crate' && parsed.pondDriftKind !== null) {
        parsed.pondDriftKind = parsed.springSluiceOpen ? 'bottle' : null;
      }
      if (typeof parsed.pondDriftClaimedToday !== 'boolean') {
        parsed.pondDriftClaimedToday = false;
      }
      if (
        typeof parsed.pondFishStock !== 'number' ||
        !Number.isFinite(parsed.pondFishStock) ||
        parsed.pondFishStock < 0
      ) {
        parsed.pondFishStock = 0;
      } else {
        parsed.pondFishStock = Math.trunc(parsed.pondFishStock);
      }
      if (typeof parsed.dogFishDigDoneToday !== 'boolean') {
        parsed.dogFishDigDoneToday = false;
      }
      if (!Array.isArray(parsed.discoveredClueNotes)) {
        parsed.discoveredClueNotes = [];
      } else {
        parsed.discoveredClueNotes = Array.from(
          new Set(
            parsed.discoveredClueNotes.filter(
              (note): note is string => typeof note === 'string' && note.trim().length > 0
            )
          )
        ).slice(0, DOWNHILL_CLUE_NOTES.length);
      }

      // Safe migration for M2 Interactive Supply Cableway Cargo & Treasure Clue Loop fields
      if (!Array.isArray(parsed.cablewayCargoBoxes)) {
        parsed.cablewayCargoBoxes = [];
      } else {
        const cleanedCargoBoxes: PorchBox[] = [];
        for (const rawBox of parsed.cablewayCargoBoxes) {
          if (!rawBox || typeof rawBox !== 'object' || !rawBox.items || typeof rawBox.items !== 'object') {
            continue;
          }
          const cleanItems: Partial<Record<ItemId, number>> = {};
          let boxTotal = 0;
          for (const [rawId, rawQty] of Object.entries(rawBox.items)) {
            const itemId = rawId as ItemId;
            const q = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
            if (q > 0 && ITEM_MAP[itemId]) {
              cleanItems[itemId] = q;
              boxTotal += q;
            }
          }
          if (boxTotal > 0) {
            cleanedCargoBoxes.push({
              id:
                typeof rawBox.id === 'string' && rawBox.id.trim().length > 0
                  ? rawBox.id
                  : `cableway-box-migrated-${cleanedCargoBoxes.length + 1}`,
              label:
                typeof rawBox.label === 'string' && rawBox.label.trim().length > 0
                  ? rawBox.label
                  : `🚡 索道货箱 #${cleanedCargoBoxes.length + 1}`,
              items: cleanItems,
            });
          }
        }
        parsed.cablewayCargoBoxes = cleanedCargoBoxes;
      }

      const validClueSources = new Set<ClueSource>(['pond_drift', 'radio', 'watchtower', 'dog_dig']);
      if (!Array.isArray(parsed.treasureClues)) {
        parsed.treasureClues = [];
      } else {
        const activeSeen = new Set<string>();
        const cleanedClues: TreasureClueState[] = [];
        for (const rawClue of parsed.treasureClues) {
          if (!rawClue || typeof rawClue !== 'object') continue;
          const stashId = typeof rawClue.stashId === 'string' ? rawClue.stashId : '';
          if (!stashId || !(stashId in CLUE_STASH_MAP)) continue;
          const claimed = Boolean(rawClue.claimed);
          if (!claimed) {
            if (activeSeen.has(stashId)) continue;
            activeSeen.add(stashId);
          }
          const source: ClueSource = validClueSources.has(rawClue.source) ? rawClue.source : 'pond_drift';
          const discoveredDay =
            typeof rawClue.discoveredDay === 'number' && Number.isFinite(rawClue.discoveredDay)
              ? Math.trunc(rawClue.discoveredDay)
              : parsed.day;
          cleanedClues.push({ stashId, source, discoveredDay, claimed });
        }
        parsed.treasureClues = cleanedClues;
      }

      if (typeof parsed.radioClueScannedToday !== 'boolean') {
        parsed.radioClueScannedToday = false;
      }
      if (typeof parsed.watchtowerClueScannedToday !== 'boolean') {
        parsed.watchtowerClueScannedToday = false;
      }

      if (!parsed.shopShelfStocksToday || typeof parsed.shopShelfStocksToday !== 'object') {
        parsed.shopShelfStocksToday = {};
      } else {
        const cleanedStocks: Record<string, number> = {};
        for (const [shelfId, rawStock] of Object.entries(parsed.shopShelfStocksToday)) {
          if (typeof rawStock === 'number' && Number.isFinite(rawStock) && rawStock >= 0) {
            cleanedStocks[shelfId] = Math.trunc(rawStock);
          }
        }
        parsed.shopShelfStocksToday = cleanedStocks;
      }

      if (typeof parsed.doorIntegrity !== 'number' || !Number.isFinite(parsed.doorIntegrity)) {
        parsed.doorIntegrity = 100;
      } else {
        parsed.doorIntegrity = Math.max(0, Math.min(100, Math.trunc(parsed.doorIntegrity)));
      }

      // Sanitize any legacy container capacity overflow into a porch buffer crate (keeps count <= capacity invariant)
      const legacyOverflow: Partial<Record<ItemId, number>> = {};
      let legacyOverflowTotal = 0;
      for (const cDef of SAFE_HOUSE_CONTAINERS) {
        const map = parsed.containers[cDef.id];
        if (!map) continue;
        let used = 0;
        for (const [rawId, rawQty] of Object.entries(map)) {
          const itemId = rawId as ItemId;
          const q = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
          if (q <= 0 || !ITEM_MAP[itemId]) {
            delete map[itemId];
            continue;
          }
          map[itemId] = q;
          used += q;
        }
        let excess = used - cDef.capacity;
        if (excess > 0) {
          for (const [rawId, rawQty] of Object.entries(map)) {
            if (excess <= 0) break;
            const itemId = rawId as ItemId;
            const q = rawQty ?? 0;
            const move = Math.min(q, excess);
            const remain = q - move;
            if (remain <= 0) delete map[itemId];
            else map[itemId] = remain;
            legacyOverflow[itemId] = (legacyOverflow[itemId] ?? 0) + move;
            legacyOverflowTotal += move;
            excess -= move;
          }
        }
      }
      if (legacyOverflowTotal > 0) {
        if (!Array.isArray(parsed.porchBoxes)) parsed.porchBoxes = [];
        parsed.porchBoxes.push({
          id: `overflow-buffer-migrated-${Date.now()}`,
          label: '📦 满仓暂存箱',
          items: legacyOverflow,
        });
      }

      // Safe migration for Phase 2 melee weapons, protective armor, scrape status & defeat counter
      const cleanedWeapons = new Set<WeaponId>(['baseball_bat']);
      if (Array.isArray(parsed.ownedWeapons)) {
        for (const rawW of parsed.ownedWeapons) {
          if (isValidWeaponId(rawW)) cleanedWeapons.add(rawW);
        }
      }
      parsed.ownedWeapons = Array.from(cleanedWeapons);
      parsed.equippedWeapon =
        isValidWeaponId(parsed.equippedWeapon) && cleanedWeapons.has(parsed.equippedWeapon)
          ? parsed.equippedWeapon
          : 'baseball_bat';

      const cleanedArmors = new Set<ArmorId>(['none']);
      if (Array.isArray(parsed.ownedArmors)) {
        for (const rawA of parsed.ownedArmors) {
          if (isValidArmorId(rawA)) cleanedArmors.add(rawA);
        }
      }
      parsed.ownedArmors = Array.from(cleanedArmors);
      parsed.equippedArmor =
        isValidArmorId(parsed.equippedArmor) && cleanedArmors.has(parsed.equippedArmor)
          ? parsed.equippedArmor
          : 'none';

      const equippedMaxShield = ARMOR_MAP[parsed.equippedArmor].maxShield;
      if (typeof parsed.armorShield !== 'number' || !Number.isFinite(parsed.armorShield)) {
        parsed.armorShield = equippedMaxShield;
      } else {
        parsed.armorShield = Math.max(0, Math.min(equippedMaxShield, Math.trunc(parsed.armorShield)));
      }

      if (typeof parsed.scraped !== 'boolean') {
        parsed.scraped = false;
      }

      if (
        typeof parsed.zombiesDefeatedTotal !== 'number' ||
        !Number.isFinite(parsed.zombiesDefeatedTotal) ||
        parsed.zombiesDefeatedTotal < 0
      ) {
        parsed.zombiesDefeatedTotal = 0;
      } else {
        parsed.zombiesDefeatedTotal = Math.trunc(parsed.zombiesDefeatedTotal);
      }

      // Safe migration for Phase 3 disaster weather state
      if (!parsed.weather || typeof parsed.weather !== 'object') {
        parsed.weather = {
          activeDisaster: null,
          daysRemaining: 0,
          forecastDisaster: parsed.phase === 'apocalypse' ? DISASTER_ORDER[0] : null,
          survivedDisasters: [],
          disasterCycleIndex: 0,
          lastSettlement: null,
        };
      } else {
        const w = parsed.weather;
        const activeDisaster = isValidDisasterId(w.activeDisaster) ? w.activeDisaster : null;
        const daysRemaining =
          activeDisaster && typeof w.daysRemaining === 'number' && w.daysRemaining > 0
            ? Math.trunc(w.daysRemaining)
            : activeDisaster
              ? DISASTER_MAP[activeDisaster].durationDays
              : 0;
        const cycleLen = DISASTER_ORDER.length;
        const disasterCycleIndex =
          typeof w.disasterCycleIndex === 'number' && Number.isFinite(w.disasterCycleIndex)
            ? ((Math.trunc(w.disasterCycleIndex) % cycleLen) + cycleLen) % cycleLen
            : 0;
        const forecastDisaster = isValidDisasterId(w.forecastDisaster)
          ? w.forecastDisaster
          : parsed.phase === 'apocalypse' && !activeDisaster
            ? DISASTER_ORDER[disasterCycleIndex]
            : null;
        const survivedDisasters = Array.isArray(w.survivedDisasters)
          ? Array.from(new Set(w.survivedDisasters.filter(isValidDisasterId)))
          : [];
        const lastSettlement =
          w.lastSettlement && isValidDisasterId(w.lastSettlement.disasterId) ? w.lastSettlement : null;
        parsed.weather = {
          activeDisaster,
          daysRemaining,
          forecastDisaster,
          survivedDisasters,
          disasterCycleIndex,
          lastSettlement,
        };
      }

      // Safe migration for M3 Estate Pantry & Expedition Buff fields
      if (!parsed.estatePantry || typeof parsed.estatePantry !== 'object') {
        parsed.estatePantry = { yardVeggies: 0, greenhouseFresh: 0, pondFish: 0 };
      } else {
        const rawPantry = parsed.estatePantry as Partial<EstatePantry>;
        const cleanNonNegInt = (v: unknown): number =>
          typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.trunc(v) : 0;
        parsed.estatePantry = {
          yardVeggies: cleanNonNegInt(rawPantry.yardVeggies),
          greenhouseFresh: cleanNonNegInt(rawPantry.greenhouseFresh),
          pondFish: cleanNonNegInt(rawPantry.pondFish),
        };
      }

      if (!parsed.expeditionBuff || typeof parsed.expeditionBuff !== 'object') {
        parsed.expeditionBuff = null;
      } else {
        const rawBuff = parsed.expeditionBuff as Partial<ExpeditionBuff>;
        const tier: 1 | 2 | null = rawBuff.tier === 2 ? 2 : rawBuff.tier === 1 ? 1 : null;
        const expiresAfterDay =
          typeof rawBuff.expiresAfterDay === 'number' && Number.isFinite(rawBuff.expiresAfterDay)
            ? Math.trunc(rawBuff.expiresAfterDay)
            : null;
        if (tier && expiresAfterDay !== null && rawBuff.active !== false && parsed.day <= expiresAfterDay) {
          parsed.expeditionBuff = {
            active: true,
            tier,
            label:
              typeof rawBuff.label === 'string' && rawBuff.label.trim().length > 0
                ? rawBuff.label
                : tier === 2
                  ? '🌟 山珍盛宴远征 Buff'
                  : '🍲 农家火锅远征 Buff',
            expiresAfterDay,
            moveSpeedMult:
              typeof rawBuff.moveSpeedMult === 'number' && Number.isFinite(rawBuff.moveSpeedMult)
                ? rawBuff.moveSpeedMult
                : tier === 2
                  ? 1.15
                  : 1.08,
            extraSweep:
              typeof rawBuff.extraSweep === 'number' && Number.isFinite(rawBuff.extraSweep)
                ? Math.max(0, Math.trunc(rawBuff.extraSweep))
                : tier === 2
                  ? 1
                  : 0,
            comboWindowBonus:
              typeof rawBuff.comboWindowBonus === 'number' && Number.isFinite(rawBuff.comboWindowBonus)
                ? Math.max(0, rawBuff.comboWindowBonus)
                : tier === 2
                  ? 1.2
                  : 0.6,
            bonusLootChance:
              typeof rawBuff.bonusLootChance === 'number' && Number.isFinite(rawBuff.bonusLootChance)
                ? Math.max(0, Math.min(1, rawBuff.bonusLootChance))
                : tier === 2
                  ? 0.28
                  : 0.14,
          };
        } else {
          parsed.expeditionBuff = null;
        }
      }

      // Safe migration for Walkable Rooftop + 4 Rooftop Stations + Sniper Perch fields
      if (typeof parsed.rooftopSolarCleanedToday !== 'boolean') {
        parsed.rooftopSolarCleanedToday = false;
      }
      if (typeof parsed.rooftopRainCoverClosed !== 'boolean') {
        parsed.rooftopRainCoverClosed = false;
      }
      if (typeof parsed.rooftopRainHarvestedToday !== 'boolean') {
        parsed.rooftopRainHarvestedToday = false;
      }
      if (typeof parsed.rooftopRainBufferJugs !== 'number' || !Number.isFinite(parsed.rooftopRainBufferJugs)) {
        parsed.rooftopRainBufferJugs = 1;
      } else {
        parsed.rooftopRainBufferJugs = Math.max(0, Math.min(3, Math.trunc(parsed.rooftopRainBufferJugs)));
      }
      if (
        !Array.isArray(parsed.rooftopConservatory) ||
        parsed.rooftopConservatory.length !== ROOFTOP_POT_DEFAULTS.length
      ) {
        parsed.rooftopConservatory = createInitialRooftopConservatory();
      } else {
        parsed.rooftopConservatory = ROOFTOP_POT_DEFAULTS.map((def, idx) => {
          const raw = parsed.rooftopConservatory[idx];
          return {
            id: def.id,
            species: def.species,
            label: def.label,
            icon: def.icon,
            stage: raw?.stage === 'ready' ? 'ready' : 'growing',
            wateredToday: Boolean(raw?.wateredToday),
          };
        });
      }

      const cleanedRifles = new Set<SniperRifleId>(['air_hunter']);
      if (Array.isArray(parsed.ownedSniperRifles)) {
        for (const rawR of parsed.ownedSniperRifles) {
          if (isValidSniperRifleId(rawR)) cleanedRifles.add(rawR);
        }
      }
      parsed.ownedSniperRifles = Array.from(cleanedRifles);
      parsed.sniperRifleId =
        isValidSniperRifleId(parsed.sniperRifleId) && cleanedRifles.has(parsed.sniperRifleId)
          ? parsed.sniperRifleId
          : 'air_hunter';

      const equippedMagMax = SNIPER_RIFLE_MAP[parsed.sniperRifleId].magSize;
      if (typeof parsed.sniperMag !== 'number' || !Number.isFinite(parsed.sniperMag)) {
        parsed.sniperMag = equippedMagMax;
      } else {
        parsed.sniperMag = Math.max(0, Math.min(equippedMagMax, Math.trunc(parsed.sniperMag)));
      }
      if (
        typeof parsed.sniperReserveAmmo !== 'number' ||
        !Number.isFinite(parsed.sniperReserveAmmo) ||
        parsed.sniperReserveAmmo < 0
      ) {
        parsed.sniperReserveAmmo = 12;
      } else {
        parsed.sniperReserveAmmo = Math.trunc(parsed.sniperReserveAmmo);
      }
      if (typeof parsed.rooftopAmmoCrateClaimedToday !== 'boolean') {
        parsed.rooftopAmmoCrateClaimedToday = false;
      }
      if (
        typeof parsed.sniperKillsTotal !== 'number' ||
        !Number.isFinite(parsed.sniperKillsTotal) ||
        parsed.sniperKillsTotal < 0
      ) {
        parsed.sniperKillsTotal = 0;
      } else {
        parsed.sniperKillsTotal = Math.trunc(parsed.sniperKillsTotal);
      }
      if (
        typeof parsed.sniperHeadshotsTotal !== 'number' ||
        !Number.isFinite(parsed.sniperHeadshotsTotal) ||
        parsed.sniperHeadshotsTotal < 0
      ) {
        parsed.sniperHeadshotsTotal = 0;
      } else {
        parsed.sniperHeadshotsTotal = Math.trunc(parsed.sniperHeadshotsTotal);
      }
      if (
        typeof parsed.sniperRaidersRepelledTotal !== 'number' ||
        !Number.isFinite(parsed.sniperRaidersRepelledTotal) ||
        parsed.sniperRaidersRepelledTotal < 0
      ) {
        parsed.sniperRaidersRepelledTotal = 0;
      } else {
        parsed.sniperRaidersRepelledTotal = Math.trunc(parsed.sniperRaidersRepelledTotal);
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
    this.decorInteractedToday.clear();
    this.state = createInitialState();
    this.emit();
  }

  public setScene(scene: SceneKey): void {
    this.state.currentScene = normalizeSceneKey(scene);
    this.emit();
  }

  public setSafeHouseFloor(floor: SafeHouseFloor): void {
    if (this.state.safeHouseFloor === floor) return;
    this.state.safeHouseFloor = floor;
    this.emit();
  }

  public setSafeHouseZone(zone: SafeHouseZone): void {
    if (this.state.safeHouseZone === zone) return;
    this.state.safeHouseZone = zone;
    this.emit();
  }

  public setCameraMode(mode: CameraMode): void {
    if (this.state.cameraMode === mode) return;
    this.state.cameraMode = mode;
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

  /**
   * Returns persisted remaining stock for a commercial district shelf today,
   * defaulting to maxStock when untouched so scene round-trips never reset shelves on the same day.
   */
  public getShopShelfStock(shelfId: string, maxStock: number): number {
    const safeMax = Math.max(0, Math.trunc(Number.isFinite(maxStock) ? maxStock : 0));
    if (Object.prototype.hasOwnProperty.call(this.state.shopShelfStocksToday, shelfId)) {
      const saved = this.state.shopShelfStocksToday[shelfId];
      if (typeof saved === 'number' && Number.isFinite(saved)) {
        return Math.max(0, Math.min(safeMax, Math.trunc(saved)));
      }
    }
    return safeMax;
  }

  /**
   * Persists remaining stock for a commercial district shelf today (cleared on advanceDay / resetGame).
   */
  public setShopShelfStock(shelfId: string, stock: number): void {
    const next = Math.max(0, Math.trunc(Number.isFinite(stock) ? stock : 0));
    if (this.state.shopShelfStocksToday[shelfId] === next) return;
    this.state.shopShelfStocksToday[shelfId] = next;
    this.emit();
  }

  /**
   * Moves qty units of itemId from a safe-house container back into the player's shopping cart.
   */
  public takeItemToCart(
    containerId: string,
    itemId: ItemId,
    qty = 1
  ): { ok: boolean; moved: number; reason?: string } {
    const map = this.state.containers[containerId];
    if (!map || !CONTAINER_MAP[containerId] || !ITEM_MAP[itemId]) {
      return { ok: false, moved: 0, reason: '未找到对应货架或物资' };
    }
    const have = map[itemId] ?? 0;
    if (have <= 0) {
      return { ok: false, moved: 0, reason: '该货架中暂无此物资' };
    }
    const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
    if (cartFree <= 0) {
      return { ok: false, moved: 0, reason: '推车已堆满，先整理或清空推车再取出吧！' };
    }
    const requested = Math.max(1, Math.trunc(Number.isFinite(qty) ? qty : 1));
    const moved = Math.min(have, requested, cartFree);
    const remain = have - moved;
    if (remain <= 0) {
      delete map[itemId];
    } else {
      map[itemId] = remain;
    }
    this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + moved;
    this.markDiscovered(itemId);
    this.emit();
    return { ok: true, moved };
  }

  /**
   * Removes qty units of itemId from a safe-house container to tidy up / clear overflow.
   */
  public discardContainerItem(containerId: string, itemId: ItemId, qty = 1): { ok: boolean; removed: number } {
    const map = this.state.containers[containerId];
    if (!map || !CONTAINER_MAP[containerId]) {
      return { ok: false, removed: 0 };
    }
    const have = map[itemId] ?? 0;
    if (have <= 0) {
      return { ok: false, removed: 0 };
    }
    const requested = Math.max(1, Math.trunc(Number.isFinite(qty) ? qty : 1));
    const removed = Math.min(have, requested);
    const remain = have - removed;
    if (remain <= 0) {
      delete map[itemId];
    } else {
      map[itemId] = remain;
    }
    this.emit();
    return { ok: true, removed };
  }

  /**
   * Removes qty units of itemId from the shopping cart.
   */
  public discardCartItem(itemId: ItemId, qty = 1): { ok: boolean; removed: number } {
    const have = this.state.cart[itemId] ?? 0;
    if (have <= 0) {
      return { ok: false, removed: 0 };
    }
    const requested = Math.max(1, Math.trunc(Number.isFinite(qty) ? qty : 1));
    const removed = Math.min(have, requested);
    const remain = have - removed;
    if (remain <= 0) {
      delete this.state.cart[itemId];
    } else {
      this.state.cart[itemId] = remain;
    }
    this.emit();
    return { ok: true, removed };
  }

  /**
   * Clears cart overflow so a full cart can never soft-lock scavenging:
   * - First removes only items whose matching safe-house containers have no remaining room.
   * - If everything in the cart still fits in containers yet the player explicitly triggers cleanup,
   *   empties the cart cleanly so the action always recovers cart space.
   */
  public clearCartOverflow(): { removed: number } {
    const totalBefore = this.getCartCount();
    if (totalBefore <= 0) {
      return { removed: 0 };
    }

    const freeByKind: Record<ContainerKind, number> = {
      freezer: 0,
      dry: 0,
      snack: 0,
      water: 0,
      hardware: 0,
      med: 0,
      bath: 0,
    };
    for (const c of SAFE_HOUSE_CONTAINERS) {
      freeByKind[c.kind] += Math.max(0, c.capacity - this.getContainerCount(c.id));
    }

    let overflowRemoved = 0;
    for (const [rawId, rawQty] of Object.entries(this.state.cart)) {
      const itemId = rawId as ItemId;
      const qty = rawQty ?? 0;
      if (qty <= 0) {
        delete this.state.cart[itemId];
        continue;
      }
      const def = ITEM_MAP[itemId];
      if (!def) {
        delete this.state.cart[itemId];
        overflowRemoved += qty;
        continue;
      }
      const keep = Math.min(qty, freeByKind[def.category]);
      freeByKind[def.category] -= keep;
      const overflow = qty - keep;
      if (overflow > 0) {
        overflowRemoved += overflow;
        if (keep <= 0) {
          delete this.state.cart[itemId];
        } else {
          this.state.cart[itemId] = keep;
        }
      }
    }

    if (overflowRemoved > 0) {
      this.emit();
      return { removed: overflowRemoved };
    }

    // No overflow against containers — clear entire cart on explicit cleanup request
    this.state.cart = {};
    this.emit();
    return { removed: totalBefore };
  }

  /**
   * Directly enjoys an edible snack / fruit (including fresh_strawberry) / drink / quick meal
   * from a safe-house container for a relaxing mood boost while freeing shelf slots.
   */
  public consumeContainerItem(containerId: string, itemId: ItemId): { ok: boolean; message: string } {
    const map = this.state.containers[containerId];
    const itemDef = ITEM_MAP[itemId];
    if (!map || !CONTAINER_MAP[containerId] || !itemDef) {
      return { ok: false, message: '未找到对应货架或物资' };
    }
    const have = map[itemId] ?? 0;
    if (have <= 0) {
      return { ok: false, message: `该货架中暂无【${itemDef.name}】可享用` };
    }
    const flavor = CONSUMABLE_ITEM_FLAVOR[itemId];
    if (!flavor) {
      return {
        ok: false,
        message: `【${itemDef.name}】不属于直接享用的轻食，可用「取出」或「整理清空」腾出格子`,
      };
    }

    const remain = have - 1;
    if (remain <= 0) {
      delete map[itemId];
    } else {
      map[itemId] = remain;
    }

    const moodGain = Math.max(2, Math.min(12, Math.round(itemDef.moodBonus * 0.6)));
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();
    return {
      ok: true,
      message: `${flavor}！（幸福度 +${moodGain}%）`,
    };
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

    // Mountain Spring live-water cycle & Rooftop Solar/Rain/Conservatory directly augment survival metrics!
    const springWaterBonus = this.getSpringWaterStatus().bonusWaterDays;
    const rooftopStatus = this.getRooftopStatus();
    waterDays += springWaterBonus + rooftopStatus.rainBonusWaterDays;
    powerDays += rooftopStatus.solarBonusPowerDays;

    // Balanced comfortable-days metric that rewards both food and water without harsh drop to 0
    const effectiveWater = waterDays + 3.0; // built-in starter household water reserve
    const comfortableDays =
      foodDays <= 0 ? 0 : Math.round(Math.min(foodDays, Math.max(effectiveWater, foodDays * 0.7)) * 10) / 10;

    let cozyScore = rooftopStatus.conservatoryCozyBonus;
    let placedDecorCount = 0;
    for (const decorId of Object.values(this.state.placedDecorations)) {
      if (!decorId) continue;
      const def = DECORATION_MAP[decorId];
      if (!def) continue;
      cozyScore += def.cozyBonus;
      placedDecorCount += 1;
    }

    // Blooming Back Yard bonsai & flowers passively boost estate Cozy Score!
    for (const slot of this.state.gardenSlots) {
      if (!slot.speciesId || slot.stage < 3) continue;
      const sp = GARDEN_SPECIES_MAP[slot.speciesId];
      if (sp) cozyScore += sp.cozyBonus;
    }

    return {
      comfortableDays,
      foodDays: Math.round(foodDays * 10) / 10,
      waterDays: Math.round(waterDays * 10) / 10,
      powerDays: Math.round(powerDays * 10) / 10,
      cartCount: this.getCartCount(),
      discoveredCount: this.state.discovered.length,
      totalItemsCount: ITEMS.length,
      totalStoredUnits,
      cozyScore,
      placedDecorCount,
      unlockedDecorCount: this.state.unlockedDecorations.length,
      totalDecorCount: DECORATIONS.length,
    };
  }

  private getCozyMoodBonus(): number {
    return Math.min(8, Math.floor(this.getMetrics().cozyScore / 15));
  }

  public getWeatherVisualMode(): WeatherVisualMode {
    if (this.state.phase === 'pre') return 'clear_pre';
    if (this.state.weather.activeDisaster) return this.state.weather.activeDisaster;
    return 'rain_calm';
  }

  public evaluateDisasterReadiness(id: DisasterId): { ready: boolean; checks: ReadinessCheckItem[] } {
    const metrics = this.getMetrics();
    const rooftop = this.getRooftopStatus();
    switch (id) {
      case 'blizzard': {
        const powerOk = metrics.powerDays >= 3;
        const hotpotFoodIds: ItemId[] = [
          'beef_rolls',
          'shrimp_paste',
          'hydro_veggies',
          'luncheon_meat',
          'self_hotpot',
          'hotpot_base',
        ];
        const hotpotCount = hotpotFoodIds.reduce((sum, itemId) => sum + this.getTotalItemCount(itemId), 0);
        const fireplacePlaced = Object.values(this.state.placedDecorations).includes('furn_fireplace');
        const warmthOk = hotpotCount >= 1 || fireplacePlaced;
        const canopyTip = this.state.farmCanopyClosed
          ? ' · 🛡️前院菜棚已保温'
          : ' · 💡前院可拉防寒菜棚';
        const solarTip = rooftop.solarSnowBlocked
          ? ' · ⚠️天台光伏板积雪（扫雪可 +2.0 天电）'
          : ` · ☀️天台光伏 +${rooftop.solarBonusPowerDays} 天`;
        return {
          ready: powerOk && warmthOk,
          checks: [
            { label: '电力储备 ≥ 3 天（含天台光伏）', ok: powerOk, detail: `当前 ${metrics.powerDays} 天${solarTip}` },
            {
              label: '火锅食材或壁炉',
              ok: warmthOk,
              detail:
                (fireplacePlaced
                  ? '暖光模拟壁炉已点亮'
                  : hotpotCount > 0
                    ? `已囤火锅食材 ${hotpotCount} 份`
                    : '建议囤肥牛卷或摆放壁炉') + canopyTip,
            },
          ],
        };
      }
      case 'blackout': {
        const powerOk = metrics.powerDays >= 4;
        const storedFreezerItems = this.getContainerCount('freezer_1') + this.getContainerCount('freezer_2');
        const freezerOk = storedFreezerItems >= 1;
        const hasGlowingOrchid = this.state.gardenSlots.some(
          (s) => s.speciesId === 'moon_orchid' && s.stage >= 3
        );
        const hasLantern = Object.values(this.state.placedDecorations).includes('acc_stone_lantern');
        const yardGlowNote =
          hasGlowingOrchid || hasLantern ? ' · ✨庭院微光自亮中' : '';
        return {
          ready: powerOk && freezerOk,
          checks: [
            {
              label: '备用电力 ≥ 4 天（含天台光伏）',
              ok: powerOk,
              detail: `当前 ${metrics.powerDays} 天（天台光伏 +${rooftop.solarBonusPowerDays} 天）`,
            },
            {
              label: '冷库恒温保鲜',
              ok: freezerOk,
              detail: `双门冰柜已存 ${storedFreezerItems} 件${yardGlowNote}`,
            },
          ],
        };
      }
      case 'drought': {
        const springStatus = this.getSpringWaterStatus();
        const waterOk = metrics.waterDays >= 5;
        const waterUnits = this.getTotalItemCount('water_case') + this.getTotalItemCount('water_jug');
        const rooftopWaterReady = rooftop.rainHarvestedToday || rooftop.rainBufferJugs >= 2;
        const waterWallOk =
          waterUnits >= 2 || (springStatus.sluiceOpen && springStatus.maintainedToday) || rooftopWaterReady;
        const springNote = springStatus.sluiceOpen
          ? springStatus.maintainedToday
            ? ` · 💧满压山泉 +${springStatus.bonusWaterDays} 天`
            : ` · 💧山泉活水 +${springStatus.bonusWaterDays} 天`
          : ' · 💡后院开启山泉闸门可获活水储备';
        const rainNote = ` · 🌧️天台雨水塔 +${rooftop.rainBonusWaterDays} 天`;
        return {
          ready: waterOk && waterWallOk,
          checks: [
            {
              label: '净水储备 ≥ 5 天（含山泉 & 天台雨水）',
              ok: waterOk,
              detail: `当前 ${metrics.waterDays} 天${springNote}${rainNote}`,
            },
            {
              label: '整箱矿泉水墙（≥2 件）/ 满压山泉 / 天台雨水塔',
              ok: waterWallOk,
              detail:
                waterUnits >= 2
                  ? `整箱水/大桶水 ${waterUnits} 件`
                  : springStatus.sluiceOpen && springStatus.maintainedToday
                    ? `山泉满压活水保供中（库存水 ${waterUnits} 件）`
                    : rooftopWaterReady
                      ? `天台雨水塔蓄水保供中（余水 ${rooftop.rainBufferJugs} 桶）`
                      : `整箱水/大桶水 ${waterUnits} 件（或疏通山泉/导流天台雨水）`,
            },
          ],
        };
      }
      case 'acid_rain': {
        const maskCount = this.getTotalItemCount('n95_mask');
        const disinfectCount = this.getTotalItemCount('disinfectant');
        const maskOk = maskCount >= 1;
        const shelterOk = metrics.comfortableDays >= 18;
        const protectionOk = maskOk || disinfectCount >= 1 || shelterOk || rooftop.acidRainProtected;
        const rainCoverNote = rooftop.rainCoverClosed
          ? ' · 🛡️天台防酸雨盖已闭'
          : ' · 💡天台雨水塔可关闭防酸雨盖';
        return {
          ready: protectionOk,
          checks: [
            {
              label: '防毒口罩 / 消毒喷雾 / 防酸雨盖 / 满仓 ≥18 天',
              ok: protectionOk,
              detail:
                maskCount >= 1
                  ? `已备防毒口罩 ${maskCount} 份${rainCoverNote}`
                  : disinfectCount >= 1
                    ? `已备消毒喷雾 ${disinfectCount} 份${rainCoverNote}`
                    : rooftop.acidRainProtected
                      ? '🛡️ 天台雨水塔防酸雨过滤盖已闭，蓄水净土稳固'
                      : shelterOk
                        ? `全屋满仓足不出户（${metrics.comfortableDays} 天）${rainCoverNote}`
                        : '可备口罩/消毒喷雾，或上天台关闭防酸雨顶盖',
            },
            {
              label: '2F 温室 & 菜棚 & 天台雨水防酸雨盖',
              ok: true,
              detail:
                (this.state.farmCanopyClosed
                  ? '🛡️ 2F 温室 + 前院防雨棚双重防护中'
                  : '2F 温室运转中（前院菜地可拉防雨棚）') + rainCoverNote,
            },
          ],
        };
      }
      case 'blood_moon': {
        const doorOk = this.state.doorIntegrity >= 70;
        const plates = this.getTotalItemCount('armor_plate');
        const armorOk = plates >= 1 || doorOk;
        const dogPatrolNote = this.state.dogFedToday
          ? ' · 🐕阿柴已加餐护门（门损减半）'
          : ' · 💡喂阿柴可使今夜门损减半';
        return {
          ready: doorOk,
          checks: [
            {
              label: '三级装甲门耐久 ≥ 70%',
              ok: doorOk,
              detail: `当前耐久 ${this.state.doorIntegrity}%${dogPatrolNote}`,
            },
            {
              label: '装甲门防护就绪（≥70% 或备钢板）',
              ok: armorOk,
              detail:
                plates >= 1
                  ? `库存加固钢板 ${plates} 块`
                  : doorOk
                    ? `三级装甲门稳固（${this.state.doorIntegrity}%）`
                    : '建议去五金店备加固钢板修复',
            },
          ],
        };
      }
    }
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
   * Grants 1 free bonus loot item into the player's shopping cart (used by FEVER streaks & Estate Feast buffs).
   */
  public grantBonusLootItem(itemId: ItemId): boolean {
    if (!ITEM_MAP[itemId]) return false;
    const res = this.addToCart(itemId, 1, 0);
    return res.ok;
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
        const free = Math.max(0, container.capacity - used);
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
   * Unboxes one porch delivery crate: automatically flies items into matching safe-house shelves,
   * overflowing into the player's cart if containers are full, and preserving any remaining items
   * safely inside the porch crate instead of silently dropping them!
   */
  public unboxPorchCrate(boxId?: string): { boxLabel: string; transfers: StockTransfer[]; toCart: number } | null {
    if (this.state.porchBoxes.length === 0) return null;
    const idx = boxId ? this.state.porchBoxes.findIndex((b) => b.id === boxId) : 0;
    if (idx < 0) return null;
    const box = this.state.porchBoxes[idx];
    const origLabel = box.label;

    const transfers: StockTransfer[] = [];
    let toCart = 0;
    const remainingItems: Partial<Record<ItemId, number>> = {};
    let remainingTotal = 0;

    for (const [rawId, rawQty] of Object.entries(box.items)) {
      const itemId = rawId as ItemId;
      let remaining = rawQty ?? 0;
      const itemDef = ITEM_MAP[itemId];
      if (!itemDef || remaining <= 0) continue;

      const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category).sort(
        (a, b) => this.getContainerCount(a.id) - this.getContainerCount(b.id)
      );
      for (const container of matching) {
        if (remaining <= 0) break;
        const free = Math.max(0, container.capacity - this.getContainerCount(container.id));
        if (free <= 0) continue;
        const move = Math.min(remaining, free);
        this.state.containers[container.id][itemId] =
          (this.state.containers[container.id][itemId] ?? 0) + move;
        remaining -= move;
        this.markDiscovered(itemId);
        transfers.push({ itemId, count: move, targetContainerId: container.id });
      }

      if (remaining > 0) {
        const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
        const add = Math.min(remaining, cartFree);
        if (add > 0) {
          this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + add;
          remaining -= add;
          toCart += add;
          this.markDiscovered(itemId);
        }
      }

      if (remaining > 0) {
        remainingItems[itemId] = (remainingItems[itemId] ?? 0) + remaining;
        remainingTotal += remaining;
      }
    }

    const movedAnything = transfers.length > 0 || toCart > 0;
    if (remainingTotal <= 0) {
      this.state.porchBoxes.splice(idx, 1);
    } else if (movedAnything) {
      box.items = remainingItems;
      const baseLabel = origLabel.replace(/（余\d+件）$/, '');
      box.label = `${baseLabel}（余${remainingTotal}件）`;
      this.notifyToast(
        `📦 部分物资已入库，货架与推车已满，剩余 ${remainingTotal} 件已完好保留在玄关快递箱内！`
      );
    } else {
      this.notifyToast(
        `📦 对应货架和推车都已塞满啦！请先在橱窗享用/整理或清理推车，【${origLabel}】已完好保留在玄关`
      );
      return { boxLabel: '货架与推车已满 · 暂留玄关', transfers: [], toCart: 0 };
    }

    this.emit();
    return { boxLabel: origLabel, transfers, toCart };
  }

  private routeItemIntoContainers(
    itemId: ItemId,
    qty: number,
    transferMap: Map<string, StockTransfer>
  ): { moved: number; remaining: number } {
    const itemDef = ITEM_MAP[itemId];
    let remaining = Math.max(0, Math.trunc(Number.isFinite(qty) ? qty : 0));
    if (!itemDef || remaining <= 0) {
      return { moved: 0, remaining: 0 };
    }

    let moved = 0;
    const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category).sort((a, b) => {
      const aHas = (this.state.containers[a.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
      const bHas = (this.state.containers[b.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return this.getContainerCount(a.id) - this.getContainerCount(b.id);
    });

    for (const container of matching) {
      if (remaining <= 0) break;
      const used = this.getContainerCount(container.id);
      const free = Math.max(0, container.capacity - used);
      if (free <= 0) continue;

      const move = Math.min(remaining, free);
      this.state.containers[container.id][itemId] =
        (this.state.containers[container.id][itemId] ?? 0) + move;
      remaining -= move;
      moved += move;
      this.markDiscovered(itemId);

      const tKey = `${itemId}::${container.id}`;
      const existing = transferMap.get(tKey);
      if (existing) {
        existing.count += move;
      } else {
        transferMap.set(tKey, { itemId, count: move, targetContainerId: container.id });
      }
    }

    return { moved, remaining };
  }

  /**
   * Unifies stocking in ONE action: sweeps (1) shopping cart, (2) Hilltop cableway cargo crates,
   * and (3) 1F porch delivery boxes into matching 1F/B1 storage containers.
   * Overflow remains safely inside its original cart/box so ZERO items are ever lost.
   */
  public stockAllUnified(): {
    moved: number;
    overflow: number;
    cartMoved: number;
    cablewayMoved: number;
    porchMoved: number;
    transfers: StockTransfer[];
    message: string;
  } {
    const transferMap = new Map<string, StockTransfer>();
    let cartMoved = 0;
    let cablewayMoved = 0;
    let porchMoved = 0;
    let cartOverflow = 0;
    let cablewayOverflow = 0;
    let porchOverflow = 0;

    // 1. Shopping Cart
    for (const [rawId, rawQty] of Object.entries(this.state.cart)) {
      const itemId = rawId as ItemId;
      const qty = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
      if (qty <= 0) {
        delete this.state.cart[itemId];
        continue;
      }
      if (!ITEM_MAP[itemId]) {
        cartOverflow += qty;
        continue;
      }
      const res = this.routeItemIntoContainers(itemId, qty, transferMap);
      cartMoved += res.moved;
      if (res.remaining <= 0) {
        delete this.state.cart[itemId];
      } else {
        this.state.cart[itemId] = res.remaining;
        cartOverflow += res.remaining;
      }
    }

    // 2. Hilltop Cableway Cargo Crates
    const nextCablewayBoxes: PorchBox[] = [];
    for (const box of this.state.cablewayCargoBoxes) {
      let boxMoved = 0;
      const leftoverItems: Partial<Record<ItemId, number>> = {};
      let leftoverTotal = 0;

      for (const [rawId, rawQty] of Object.entries(box.items)) {
        const itemId = rawId as ItemId;
        const qty = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
        if (qty <= 0) continue;
        if (!ITEM_MAP[itemId]) {
          leftoverItems[itemId] = (leftoverItems[itemId] ?? 0) + qty;
          leftoverTotal += qty;
          continue;
        }
        const res = this.routeItemIntoContainers(itemId, qty, transferMap);
        boxMoved += res.moved;
        cablewayMoved += res.moved;
        if (res.remaining > 0) {
          leftoverItems[itemId] = (leftoverItems[itemId] ?? 0) + res.remaining;
          leftoverTotal += res.remaining;
        }
      }

      if (leftoverTotal > 0) {
        const baseLabel = box.label.replace(/（余\d+件）$/, '');
        nextCablewayBoxes.push({
          id: box.id,
          label: boxMoved > 0 ? `${baseLabel}（余${leftoverTotal}件）` : box.label,
          items: leftoverItems,
        });
        cablewayOverflow += leftoverTotal;
      }
    }

    // 3. 1F Porch Delivery Boxes
    const nextPorchBoxes: DeliveryBox[] = [];
    for (const box of this.state.porchBoxes) {
      let boxMoved = 0;
      const leftoverItems: Partial<Record<ItemId, number>> = {};
      let leftoverTotal = 0;

      for (const [rawId, rawQty] of Object.entries(box.items)) {
        const itemId = rawId as ItemId;
        const qty = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
        if (qty <= 0) continue;
        if (!ITEM_MAP[itemId]) {
          leftoverItems[itemId] = (leftoverItems[itemId] ?? 0) + qty;
          leftoverTotal += qty;
          continue;
        }
        const res = this.routeItemIntoContainers(itemId, qty, transferMap);
        boxMoved += res.moved;
        porchMoved += res.moved;
        if (res.remaining > 0) {
          leftoverItems[itemId] = (leftoverItems[itemId] ?? 0) + res.remaining;
          leftoverTotal += res.remaining;
        }
      }

      if (leftoverTotal > 0) {
        const baseLabel = box.label.replace(/（余\d+件）$/, '');
        nextPorchBoxes.push({
          id: box.id,
          label: boxMoved > 0 ? `${baseLabel}（余${leftoverTotal}件）` : box.label,
          items: leftoverItems,
        });
        porchOverflow += leftoverTotal;
      }
    }

    const moved = cartMoved + cablewayMoved + porchMoved;
    const overflow = cartOverflow + cablewayOverflow + porchOverflow;
    const transfers = Array.from(transferMap.values());

    if (moved === 0 && overflow === 0) {
      return {
        moved: 0,
        overflow: 0,
        cartMoved: 0,
        cablewayMoved: 0,
        porchMoved: 0,
        transfers: [],
        message: '推车、索道卸货台与玄关快递区都是空的！快去商业街扫货或按 P 手机网购吧',
      };
    }

    this.state.cablewayCargoBoxes = nextCablewayBoxes;
    this.state.porchBoxes = nextPorchBoxes;

    if (moved === 0) {
      return {
        moved: 0,
        overflow,
        cartMoved: 0,
        cablewayMoved: 0,
        porchMoved: 0,
        transfers: [],
        message: `对应专类货架已完全塞满爆仓！剩余 ${overflow} 件物资已完好保留在原位，点击货架享用/整理后再入库吧`,
      };
    }

    this.emit();

    const sourceParts: string[] = [];
    if (cartMoved > 0) sourceParts.push(`推车 ${cartMoved} 件`);
    if (cablewayMoved > 0) sourceParts.push(`索道货箱 ${cablewayMoved} 件`);
    if (porchMoved > 0) sourceParts.push(`玄关快递 ${porchMoved} 件`);
    const sourceText = sourceParts.join(' + ');

    const message =
      overflow > 0
        ? `✨ 一键全域归位 ${moved} 件物资（${sourceText}）！另有 ${overflow} 件因对应货架满仓，已完好保留在原位`
        : `✨ 一键全域归位 ${moved} 件物资（${sourceText}）！地上与 B1 地下战备库货架肉眼可见变满啦`;

    return {
      moved,
      overflow,
      cartMoved,
      cablewayMoved,
      porchMoved,
      transfers,
      message,
    };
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

  public getEstatePantryStatus(): {
    pantry: EstatePantry;
    uniqueTypes: number;
    buff: ExpeditionBuff | null;
  } {
    const pantry: EstatePantry = {
      yardVeggies: this.state.estatePantry.yardVeggies,
      greenhouseFresh: this.state.estatePantry.greenhouseFresh,
      pondFish: this.state.estatePantry.pondFish,
    };
    const uniqueTypes =
      (pantry.yardVeggies > 0 ? 1 : 0) +
      (pantry.greenhouseFresh > 0 ? 1 : 0) +
      (pantry.pondFish > 0 ? 1 : 0);
    const rawBuff = this.state.expeditionBuff;
    const buff =
      rawBuff && rawBuff.active && this.state.day <= rawBuff.expiresAfterDay
        ? { ...rawBuff }
        : null;
    return { pantry, uniqueTypes, buff };
  }

  public enjoyHotpot(): {
    ok: boolean;
    msg: string;
    moodGain: number;
    feastTier?: 0 | 1 | 2;
    buffLabel?: string;
  } {
    if (this.state.hotpotToday) {
      return {
        ok: false,
        msg: '今天刚炫完一顿大火锅，肚子圆滚滚的，明天再煮吧！',
        moodGain: 0,
        feastTier: 0,
      };
    }

    const { pantry, uniqueTypes } = this.getEstatePantryStatus();
    const expiresAfterDay = this.state.day === -1 ? 1 : this.state.day + 1;

    // Tier 2 Estate Feast: all 3 homegrown pantry categories stocked!
    if (uniqueTypes >= 3) {
      this.state.estatePantry.yardVeggies = Math.max(0, this.state.estatePantry.yardVeggies - 1);
      this.state.estatePantry.greenhouseFresh = Math.max(0, this.state.estatePantry.greenhouseFresh - 1);
      this.state.estatePantry.pondFish = Math.max(0, this.state.estatePantry.pondFish - 1);
      this.state.hotpotToday = true;

      const moodGain = 35;
      const buffLabel = '🌟 山珍盛宴远征 Buff';
      this.state.mood = Math.min(100, this.state.mood + moodGain);
      this.state.expeditionBuff = {
        active: true,
        tier: 2,
        label: buffLabel,
        expiresAfterDay,
        moveSpeedMult: 1.15,
        extraSweep: 1,
        comboWindowBonus: 1.2,
        bonusLootChance: 0.28,
      };
      this.emit();

      return {
        ok: true,
        msg: `🌟 庄园山珍全席盛宴开席！集齐前院鲜蔬 + 2F 温室鲜果 + 后院山泉鲜鱼（幸福度 +${moodGain}%）！激活【${buffLabel}】：持续至明日，移速 +15% · 每次扫货 +1 · 连击窗口 +1.2s · 28% 额外加赠！`,
        moodGain,
        feastTier: 2,
        buffLabel,
      };
    }

    // Tier 1 Homegrown Feast: any 2 homegrown pantry categories stocked!
    if (uniqueTypes === 2) {
      const usedLabels: string[] = [];
      if (pantry.yardVeggies > 0) {
        this.state.estatePantry.yardVeggies = Math.max(0, this.state.estatePantry.yardVeggies - 1);
        usedLabels.push('前院鲜蔬');
      }
      if (pantry.greenhouseFresh > 0) {
        this.state.estatePantry.greenhouseFresh = Math.max(0, this.state.estatePantry.greenhouseFresh - 1);
        usedLabels.push('温室鲜果');
      }
      if (pantry.pondFish > 0) {
        this.state.estatePantry.pondFish = Math.max(0, this.state.estatePantry.pondFish - 1);
        usedLabels.push('山泉鲜鱼');
      }
      this.state.hotpotToday = true;

      const moodGain = 22;
      const buffLabel = '🍲 农家火锅远征 Buff';
      this.state.mood = Math.min(100, this.state.mood + moodGain);
      this.state.expeditionBuff = {
        active: true,
        tier: 1,
        label: buffLabel,
        expiresAfterDay,
        moveSpeedMult: 1.08,
        extraSweep: 0,
        comboWindowBonus: 0.6,
        bonusLootChance: 0.14,
      };
      this.emit();

      return {
        ok: true,
        msg: `🍲 丰盛农家火锅开锅！用自家【${usedLabels.join(' + ')}】鲜炖一锅（幸福度 +${moodGain}%）！激活【${buffLabel}】：持续至明日，移速 +8% · 连击窗口 +0.6s · 14% 额外加赠！`,
        moodGain,
        feastTier: 1,
        buffLabel,
      };
    }

    // 0–1 homegrown categories: classic freezer hotpot logic (feastTier: 0)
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
    const cozyBonus = this.getCozyMoodBonus();
    const estateFreshBonus =
      this.state.pondFishesCaughtToday > 0 ||
      this.getFarmSummary().ripeCount > 0 ||
      this.getGardenSummary().bloomingCount > 0
        ? 3
        : 0;
    const isBlizzard = this.state.weather.activeDisaster === 'blizzard';
    const baseMoodGain = (consumed ? (hasCola ? 18 : 12) : 6) + cozyBonus + estateFreshBonus;
    const moodGain = isBlizzard ? Math.round(baseMoodGain * 1.6) : baseMoodGain;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();

    const bonusParts: string[] = [];
    if (cozyBonus > 0) bonusParts.push(`含温馨加成 +${cozyBonus}%`);
    if (estateFreshBonus > 0) bonusParts.push(`庄园鲜味加料 +${estateFreshBonus}%`);
    const cozyNote = bonusParts.length > 0 ? `，${bonusParts.join(' · ')}` : '';
    const blizzardPrefix = isBlizzard ? '❄️ 屋外暴雪肆虐，屋里热气腾腾涮火锅幸福感翻倍！' : '';
    const msg = consumed
      ? hasCola
        ? `${blizzardPrefix}🍲 在暖光屋里涮【${usedName}】配冰镇红罐可乐！窗外再乱也岁月静好（幸福度 +${moodGain}%${cozyNote}）`
        : `${blizzardPrefix}🍲 在安全屋美滋滋涮了一锅【${usedName}】！热气腾腾太治愈了（幸福度 +${moodGain}%${cozyNote}）`
      : `${blizzardPrefix}🍲 煮了一锅清汤热面暖暖身子（幸福度 +${moodGain}%${cozyNote}，冰柜囤满肥牛卷更爽！）`;

    return { ok: true, msg, moodGain, feastTier: 0 };
  }

  public petCat(): { msg: string; moodGain: number } {
    const hasCatSnack =
      (this.state.containers.snack_1.cat_can ?? 0) > 0 ||
      (this.state.containers.snack_1.cat_food ?? 0) > 0 ||
      (this.state.containers.snack_1.pet_care_kit ?? 0) > 0;
    const cozyBonus = this.state.pettedToday ? 0 : this.getCozyMoodBonus();
    const gain = (this.state.pettedToday ? 2 : hasCatSnack ? 10 : 6) + cozyBonus;
    this.state.pettedToday = true;
    this.state.mood = Math.min(100, this.state.mood + gain);
    this.emit();
    const cozyNote = cozyBonus > 0 ? `（含温馨加成 +${cozyBonus}%）` : '';
    return {
      moodGain: gain,
      msg: hasCatSnack
        ? `🐱 小橘猫吃饱金枪鱼罐头翻肚皮呼噜噜～ 幸福度 +${gain}%${cozyNote}`
        : `🐱 撸了撸软乎乎的小橘猫，心情瞬间明朗！幸福度 +${gain}%${cozyNote}`,
    };
  }

  private enqueueOverflowPorchItem(itemId: ItemId, qty: number): void {
    if (qty <= 0 || !ITEM_MAP[itemId]) return;
    const existing = this.state.porchBoxes.find((b) => b.id.startsWith('overflow-buffer-'));
    if (existing) {
      existing.items[itemId] = (existing.items[itemId] ?? 0) + qty;
      existing.label = '📦 满仓暂存箱';
    } else {
      this.state.porchBoxes.push({
        id: `overflow-buffer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: '📦 满仓暂存箱',
        items: { [itemId]: qty },
      });
    }
    this.markDiscovered(itemId);
  }

  /**
   * Routes newly produced/rewarded items directly into matching safe-house containers first
   * (strictly enforcing count <= capacity), overflowing into the shopping cart next.
   * When forceDeliver is true and both containers and cart are full, safely buffers remaining
   * items into a 1F porch overflow crate instead of exceeding container capacity!
   */
  private depositItem(
    itemId: ItemId,
    qty: number,
    forceDeliver = false,
    silentPorchToast = false
  ): { transfers: StockTransfer[]; toCart: number; toPorch: number } {
    const transfers: StockTransfer[] = [];
    let toCart = 0;
    let toPorch = 0;
    let remaining = qty;
    const itemDef = ITEM_MAP[itemId];
    if (!itemDef || remaining <= 0) return { transfers, toCart, toPorch };

    const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category).sort(
      (a, b) => this.getContainerCount(a.id) - this.getContainerCount(b.id)
    );

    for (const container of matching) {
      if (remaining <= 0) break;
      const free = Math.max(0, container.capacity - this.getContainerCount(container.id));
      if (free <= 0) continue;
      const move = Math.min(remaining, free);
      this.state.containers[container.id][itemId] = (this.state.containers[container.id][itemId] ?? 0) + move;
      remaining -= move;
      this.markDiscovered(itemId);
      transfers.push({ itemId, count: move, targetContainerId: container.id });
    }

    if (remaining > 0) {
      const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
      const add = Math.min(remaining, cartFree);
      if (add > 0) {
        this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + add;
        remaining -= add;
        toCart += add;
        this.markDiscovered(itemId);
      }
    }

    if (remaining > 0 && forceDeliver) {
      this.enqueueOverflowPorchItem(itemId, remaining);
      toPorch = remaining;
      remaining = 0;
      if (!silentPorchToast) {
        this.notifyToast(
          `📦 货架与推车已满，【${itemDef.name} ×${toPorch}】已安全暂存至 1F 玄关快递箱，腾出空位后再拆箱！`
        );
      }
    }

    return { transfers, toCart, toPorch };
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
        msg: '❄️ 大冰柜和推车都塞爆啦！可在冰柜橱窗享用草莓/冷饮或整理腾出格子，再来水培温室采摘吧',
        transfers: [],
      };
    }

    const isAcidRain = this.state.weather.activeDisaster === 'acid_rain';
    const pollinatedBonus = this.getSpringWaterStatus().pollinatedGreenhouseBonus;
    const harvestQty = (isAcidRain ? 3 : 2) + pollinatedBonus;
    const r1 = this.depositItem('hydro_veggies', harvestQty, true, true);
    const r2 = this.depositItem('fresh_strawberry', harvestQty, true, true);
    const transfers = [...r1.transfers, ...r2.transfers];
    const toCart = r1.toCart + r2.toCart;
    const toPorch = r1.toPorch + r2.toPorch;

    this.state.harvestedToday = true;
    this.state.estatePantry.greenhouseFresh += 1;
    this.state.mood = Math.min(100, this.state.mood + (isAcidRain ? 7 : 4));
    this.emit();

    const destHint =
      toPorch > 0
        ? `冰柜与推车余量不足，多余 ${toPorch} 件已完好暂存至 1F 玄关快递箱！`
        : toCart > 0 && transfers.length > 0
          ? '已自动飞入大冷库（多余部分装入推车）！'
          : toCart > 0
            ? '冰柜已爆仓，新鲜果蔬已装入购物车！'
            : '已直飞大冷库恒温保鲜！';
    const pollinationNote = pollinatedBonus > 0 ? ' 🌸 后院盛放盆栽山风授粉额外 +1！' : '';

    return {
      ok: true,
      msg: isAcidRain
        ? `☣️ 屋外酸雨毒雾，2F 净土温室照常大丰收！现摘【水培脆嫩生菜 ×${harvestQty} + 温室红颜草莓 ×${harvestQty}】，${destHint}${pollinationNote}`
        : `🌱 水培温室大丰收！现摘【水培脆嫩生菜 ×${harvestQty} + 温室红颜草莓 ×${harvestQty}】，${destHint}${pollinationNote}`,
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
    const cozyBonus = this.getCozyMoodBonus();
    const activeDisaster = this.state.weather.activeDisaster;
    const isBathContrast = activeDisaster === 'blizzard' || activeDisaster === 'drought';
    const baseMoodGain = (hasLuxuryBath ? 20 : 14) + cozyBonus;
    const moodGain = isBathContrast ? Math.round(baseMoodGain * 1.5) : baseMoodGain;

    this.state.bathedToday = true;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();

    const cozyNote = cozyBonus > 0 ? `，含装修温馨加成 +${cozyBonus}%` : '';
    const contrastPrefix =
      activeDisaster === 'drought'
        ? '💧 全城断水一滴难求，自家照常泡白桃香氛泡泡浴！'
        : activeDisaster === 'blizzard'
          ? '❄️ 屋外暴雪冰封，自家恒温浴缸照常泡白桃香氛泡泡浴！'
          : '';
    const msg = hasLuxuryBath
      ? `${contrastPrefix}🛁 在暖光恒温浴缸泡了个香氛泡泡浴，再裹上纯棉厚浴巾！窗外风雨彻底与我无关（幸福度 +${moodGain}%${cozyNote}）`
      : `${contrastPrefix}🛁 舒舒服服泡了个恒温热水澡，洗去一整天囤货疲惫！（幸福度 +${moodGain}%${cozyNote}，囤齐香氛洗护或厚浴巾更享受）`;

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

    // High-Premium Drought Water Barter: during 'drought', 1× water_case or water_jug trades for ultra-rare loot!
    if (this.state.weather.activeDisaster === 'drought') {
      const waterPick: ItemId | undefined =
        this.getTotalItemCount('water_case') >= 1
          ? 'water_case'
          : this.getTotalItemCount('water_jug') >= 1
            ? 'water_jug'
            : undefined;
      if (waterPick) {
        this.consumeItemAnywhere(waterPick, 1);
        const d1 = this.depositItem('solar_module', 1, true, true);
        const d2 = this.depositItem('decor_materials', 1, true, true);
        const d3 = this.depositItem('antibiotics', 1, true, true);
        const overflowPorch = d1.toPorch + d2.toPorch + d3.toPorch;

        if (source === 'peephole') {
          this.state.peepholeUsedToday = true;
        } else {
          this.state.radioUsedToday = true;
        }
        this.state.mood = Math.min(100, this.state.mood + 8);
        this.emit();

        const porchSuffix = overflowPorch > 0 ? `（货架与推车已满，${overflowPorch} 件已暂存玄关快递箱）` : '';
        return {
          ok: true,
          msg:
            source === 'peephole'
              ? `💧 断水荒高溢价易物！隔门递出 1 份【${ITEM_MAP[waterPick].name}】，邻居激动换回【折叠太阳能组件 + 全屋装潢建材包 + 广谱消炎药】各 1 件！（幸福度 +8%）${porchSuffix}`
              : `💧 断水荒短波高溢价交易！仅用 1 份【${ITEM_MAP[waterPick].name}】就从商队换回【折叠太阳能组件 + 全屋装潢建材包 + 广谱消炎药】各 1 件！（幸福度 +8%）${porchSuffix}`,
        };
      }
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

    // Deliver rare barter rewards cleanly into containers/cart (overflowing safely to 1F porch box if full)
    const r1 = this.depositItem('battery_pack', 1, true, true);
    const r2 = this.depositItem('game_cart', 1, true, true);
    const r3 = this.depositItem('antibiotics', 1, true, true);
    const overflowPorch = r1.toPorch + r2.toPorch + r3.toPorch;

    if (source === 'peephole') {
      this.state.peepholeUsedToday = true;
    } else {
      this.state.radioUsedToday = true;
    }
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();

    const porchSuffix = overflowPorch > 0 ? `（货架与推车已满，${overflowPorch} 件已暂存玄关快递箱）` : '';
    return {
      ok: true,
      msg:
        source === 'peephole'
          ? `🤝 隔门递出 ${paidLabel}，跟靠谱邻居换回【储能电池 + 复古卡带 + 广谱消炎药】各 1 件！${porchSuffix}`
          : `📡 通过短波商队用 ${paidLabel} 顺利换回【储能电池 + 复古卡带 + 广谱消炎药】各 1 件！${porchSuffix}`,
    };
  }

  /**
   * Unlocks a safe-house decoration via:
   * - 'cash': pre-apocalypse cash purchase
   * - 'barter': instant_noodles / iced_cola / toilet_paper trade
   * - 'materials': consumes 1× decor_materials (works in both pre-apocalypse & apocalypse)
   */
  public unlockDecoration(
    decorId: DecorationId,
    method: 'cash' | 'barter' | 'materials'
  ): { ok: boolean; msg: string } {
    const def = DECORATION_MAP[decorId];
    if (!def) {
      return { ok: false, msg: '未找到该装饰品数据' };
    }
    if (this.state.unlockedDecorations.includes(decorId)) {
      return { ok: false, msg: `【${def.name}】已在你的装饰目录中，随时可免费摆放！` };
    }

    if (method === 'materials') {
      if (this.getTotalItemCount('decor_materials') < 1) {
        return {
          ok: false,
          msg: '库存不足！需要至少 1 份【全屋装潢建材包】（可在铁匠铺五金建材搜集）才能直接抵扣解锁',
        };
      }
      this.consumeItemAnywhere('decor_materials', 1);
      this.state.unlockedDecorations.push(decorId);
      this.emit();
      return {
        ok: true,
        msg: `🪵 消耗 1 份【全屋装潢建材包】解锁【${def.name}】（温馨度 +${def.cozyBonus}），已收入装修目录！`,
      };
    }

    if (method === 'cash') {
      if (this.state.phase === 'apocalypse') {
        return { ok: false, msg: '末日已断网停运！请切换到【以物易物】方式换取装饰品' };
      }
      if (this.state.cash < def.price) {
        return {
          ok: false,
          msg: `资金不足！需要 ¥${def.price.toLocaleString()}（可按 P 打开手机变卖闲置套现）`,
        };
      }
      this.state.cash -= def.price;
      this.state.unlockedDecorations.push(decorId);
      this.emit();
      return {
        ok: true,
        msg: `✨ 花费 ¥${def.price.toLocaleString()} 解锁【${def.name}】（温馨度 +${def.cozyBonus}），已收入装修目录！`,
      };
    }

    const barterPool: ItemId[] = ['instant_noodles', 'iced_cola', 'toilet_paper'];
    const cost = Math.max(1, def.barterCost);
    const singlePick = barterPool.find((id) => this.getTotalItemCount(id) >= cost);
    let paidLabel = '';

    if (singlePick) {
      this.consumeItemAnywhere(singlePick, cost);
      paidLabel = `${cost} 份【${ITEM_MAP[singlePick].name}】`;
    } else {
      const totalAvailable = barterPool.reduce((sum, id) => sum + this.getTotalItemCount(id), 0);
      if (totalAvailable < cost) {
        return {
          ok: false,
          msg: `库存不足！需要仓库或推车里有至少 ${cost} 份【红烧泡面 / 冰镇可乐 / 加厚卷纸】才能换取【${def.name}】`,
        };
      }
      let need = cost;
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

    this.state.unlockedDecorations.push(decorId);
    this.emit();
    return {
      ok: true,
      msg: `🤝 用 ${paidLabel} 换回珍藏摆件【${def.name}】（温馨度 +${def.cozyBonus}），随时可装点安全屋！`,
    };
  }

  /**
   * Places an unlocked decoration into a matching slot, or clears the slot when decorId is null.
   * Unlocked decorations can be reused freely across any matching slots.
   */
  public placeDecoration(slotId: string, decorId: DecorationId | null): { ok: boolean; msg: string } {
    const slot = DECOR_SLOT_MAP[slotId];
    if (!slot) {
      return { ok: false, msg: '未找到对应的装修点位' };
    }

    if (decorId === null) {
      const prevId = this.state.placedDecorations[slotId];
      if (!prevId) {
        return { ok: false, msg: `【${slot.name}】当前已是空位啦` };
      }
      const prevName = DECORATION_MAP[prevId]?.name ?? '装饰';
      delete this.state.placedDecorations[slotId];
      delete this.state.decorRotations[slotId];
      delete this.state.decorActiveToggles[slotId];
      this.emit();
      return { ok: true, msg: `📦 已收起【${prevName}】，点位已腾空` };
    }

    const def = DECORATION_MAP[decorId];
    if (!def) {
      return { ok: false, msg: '未知装饰品' };
    }
    if (def.category !== slot.category) {
      return {
        ok: false,
        msg: `【${slot.name}】仅支持摆放【${DECOR_CATEGORY_LABELS[slot.category]}】类装饰`,
      };
    }
    if (!this.state.unlockedDecorations.includes(decorId)) {
      return { ok: false, msg: `尚未解锁【${def.name}】，先购买或易物解锁再摆放吧！` };
    }

    const prevId = this.state.placedDecorations[slotId];
    this.state.placedDecorations[slotId] = decorId;
    if (prevId !== decorId) {
      if (def.interactive === 'fireplace') {
        this.state.decorActiveToggles[slotId] = true;
      } else if (def.interactive === 'vinyl') {
        this.state.decorActiveToggles[slotId] = false;
      } else {
        delete this.state.decorActiveToggles[slotId];
      }
    }

    this.emit();
    return {
      ok: true,
      msg: `🛋️ 已在【${slot.name}】摆好【${def.name}】（温馨度 +${def.cozyBonus}）！`,
    };
  }

  /**
   * Cycles quarter-turn rotation (0 -> 1 -> 2 -> 3 -> 0) for non-wall slots.
   */
  public rotateDecoration(slotId: string): number {
    const slot = DECOR_SLOT_MAP[slotId];
    if (!slot || slot.category === 'wall' || !this.state.placedDecorations[slotId]) {
      return this.state.decorRotations[slotId] ?? 0;
    }
    const current = this.state.decorRotations[slotId] ?? 0;
    const next = (current + 1) % 4;
    this.state.decorRotations[slotId] = next;
    this.emit();
    return next;
  }

  /**
   * Triggers interactive behavior on placed furniture decorations:
   * fireplace toggle, vinyl music toggle, arcade play, cat tree play, and telescope stargaze.
   */
  public toggleDecorationInteract(slotId: string): { active: boolean; msg: string; moodGain: number } {
    const decorId = this.state.placedDecorations[slotId];
    if (!decorId) {
      return { active: false, msg: '该位置暂未摆放可互动装饰', moodGain: 0 };
    }
    const def = DECORATION_MAP[decorId];
    if (!def?.interactive) {
      return { active: false, msg: `【${def?.name ?? '该摆件'}】静静散发着温馨氛围`, moodGain: 0 };
    }

    const firstToday = !this.decorInteractedToday.has(slotId);

    switch (def.interactive) {
      case 'fireplace': {
        const next = !(this.state.decorActiveToggles[slotId] ?? true);
        this.state.decorActiveToggles[slotId] = next;
        const moodGain = next ? (firstToday ? 3 : 0) : 0;
        if (next && firstToday) this.decorInteractedToday.add(slotId);
        if (moodGain > 0) this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        return {
          active: next,
          moodGain,
          msg: next
            ? moodGain > 0
              ? `🔥 点燃复古壁炉，橘红炉火噼啪跳动，满屋暖意融融！（幸福度 +${moodGain}%）`
              : '🔥 重新点燃复古壁炉，橘红炉火映亮了整个客厅！'
            : '🕯️ 轻轻调暗壁炉炉火，进入静谧节能模式。',
        };
      }
      case 'vinyl': {
        const next = !(this.state.decorActiveToggles[slotId] ?? false);
        this.state.decorActiveToggles[slotId] = next;
        const moodGain = next ? (firstToday ? 4 : 0) : 0;
        if (next && firstToday) this.decorInteractedToday.add(slotId);
        if (moodGain > 0) this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        return {
          active: next,
          moodGain,
          msg: next
            ? moodGain > 0
              ? `🎵 放下黑胶唱针，温暖舒缓的末日 Lo-Fi 爵士乐缓缓流淌～（幸福度 +${moodGain}%）`
              : '🎵 黑胶唱片重新转动，熟悉的温暖旋律充盈房间～'
            : '⏸️ 轻抬黑胶唱针，房间重归窗外雨滴的温柔白噪音。',
        };
      }
      case 'arcade': {
        this.state.decorActiveToggles[slotId] = true;
        const moodGain = firstToday ? 5 : 1;
        this.decorInteractedToday.add(slotId);
        this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        return {
          active: true,
          moodGain,
          msg: `🕹️ 在复古像素街机上酣畅连刷三关刷新高分记录！解压拉满（幸福度 +${moodGain}%）`,
        };
      }
      case 'cat_tree': {
        this.state.decorActiveToggles[slotId] = true;
        const moodGain = firstToday ? 4 : 1;
        this.decorInteractedToday.add(slotId);
        this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        return {
          active: true,
          moodGain,
          msg: `🐾 逗着小橘猫一路蹿上多层猫爬架顶层展望台，毛绒绒超治愈！（幸福度 +${moodGain}%）`,
        };
      }
      case 'telescope': {
        this.state.decorActiveToggles[slotId] = true;
        const moodGain = firstToday ? 5 : 1;
        this.decorInteractedToday.add(slotId);
        this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        return {
          active: true,
          moodGain,
          msg:
            this.state.phase === 'pre'
              ? `🔭 透过黄铜望远镜眺望暮色中的繁华街景，心里盘算明天再多囤几箱好货！（幸福度 +${moodGain}%）`
              : `🔭 透过黄铜望远镜俯瞰雨幕街区与微光星云，庆幸安全屋满仓灯火通明！（幸福度 +${moodGain}%）`,
        };
      }
      case 'swing': {
        this.state.decorActiveToggles[slotId] = true;
        const moodGain = firstToday ? 4 : 1;
        this.decorInteractedToday.add(slotId);
        this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        const weatherMode = this.getWeatherVisualMode();
        const weatherLine =
          weatherMode === 'blizzard'
            ? '裹紧毯子在雪景里轻轻荡秋千，山顶氛围感直接拉满'
            : weatherMode === 'blackout'
              ? '借着庄园暖灯与荧光夜兰在秋千上慢悠悠吹山风'
              : '坐上原木秋千伴着山谷清风轻轻晃荡，听着阿柴与山泉声超放松';
        return {
          active: true,
          moodGain,
          msg: `🪑 ${weatherLine}！（幸福度 +${moodGain}%）`,
        };
      }
      case 'tea_table': {
        this.state.decorActiveToggles[slotId] = true;
        const moodGain = firstToday ? 5 : 1;
        this.decorInteractedToday.add(slotId);
        this.state.mood = Math.min(100, this.state.mood + moodGain);
        this.emit();
        const gardenSum = this.getGardenSummary();
        const gardenNote =
          gardenSum.bloomingCount > 0 ? `赏着 ${gardenSum.bloomingCount} 盆盛放园林花卉` : '望着满仓山顶堡垒与山谷云海';
        return {
          active: true,
          moodGain,
          msg: `🍵 在露天遮阳茶座泡一壶山泉热茶，${gardenNote}，末日慢生活太治愈啦！（幸福度 +${moodGain}%）`,
        };
      }
    }
  }

  /**
   * Once per shop per day: claims a hidden free decoration blueprint from Pharmacy or Hardware backroom.
   * If every decoration in that shop's blueprintPool is already unlocked, awards 1× decor_materials instead!
   */
  public claimShopBlueprint(shopId: ShopId): { ok: boolean; msg: string; decorId?: DecorationId } {
    const shop = SHOP_MAP[shopId];
    if (!shop || !shop.blueprintPool || shop.blueprintPool.length === 0) {
      return { ok: false, msg: '这家店铺暂无可搜寻的隐藏装修蓝图' };
    }
    if (this.state.claimedBlueprintsToday[shopId]) {
      return {
        ok: false,
        msg: `📐 今天已经在【${shop.name}】领取过隐藏设计蓝图啦，明天再来寻宝吧！`,
      };
    }

    this.state.claimedBlueprintsToday[shopId] = true;
    const nextDecorId = shop.blueprintPool.find((id) => !this.state.unlockedDecorations.includes(id));

    if (nextDecorId) {
      this.state.unlockedDecorations.push(nextDecorId);
      const def = DECORATION_MAP[nextDecorId];
      this.state.mood = Math.min(100, this.state.mood + 3);
      this.emit();
      return {
        ok: true,
        decorId: nextDecorId,
        msg: `📐 在【${shop.name}】后仓找到绝版装修蓝图！免费解锁【${def?.name ?? nextDecorId}】（温馨度 +${def?.cozyBonus ?? 0}）！`,
      };
    }

    // All blueprints from this shop already owned — award 1× decor_materials directly into containers/cart/porch
    const reward = this.depositItem('decor_materials', 1, true, true);
    const destNote =
      reward.toPorch > 0
        ? '货架与推车已满，已暂存玄关快递箱'
        : reward.toCart > 0
          ? '已装入随身推车'
          : '已直存安全屋五金架';
    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();
    return {
      ok: true,
      msg: `📐 【${shop.name}】全部装修蓝图均已集齐！改获 1 份【全屋装潢建材包】（${destNote}）！`,
    };
  }

  /**
   * Claims a hidden stash/locker inside a shop backroom/alcove or street plaza once per day.
   */
  public claimDistrictStash(
    stashId: string,
    label: string,
    rewardItems: ItemId[],
    rewardCash: number
  ): { ok: boolean; msg: string; awardedItem?: ItemId; cash: number } {
    if (this.state.claimedStashesToday[stashId]) {
      return { ok: false, msg: `【${label}】今天已经搜刮一空啦，明天再来探索吧！`, cash: 0 };
    }

    this.state.claimedStashesToday[stashId] = true;
    const cashGain = Math.max(0, Math.trunc(rewardCash));
    this.state.cash += cashGain;

    let awardedItem: ItemId | undefined;
    if (rewardItems.length > 0) {
      const idx = Math.floor(Math.random() * rewardItems.length);
      awardedItem = rewardItems[idx];
      this.depositItem(awardedItem, 1, true, true);
    }

    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();
    const itemName = awardedItem ? ITEM_MAP[awardedItem]?.name ?? awardedItem : '';
    const msg = awardedItem
      ? `🔍 撬开【${label}】！搜出【${itemName}】×1 与私房现金 ¥${cashGain}（幸福度 +2%）`
      : `🔍 搜索【${label}】！找到应急现金 ¥${cashGain}（幸福度 +2%）`;
    return { ok: true, msg, awardedItem, cash: cashGain };
  }

  /**
   * Unlocks a shop's latched side shortcut door from the inside for the rest of the day.
   */
  public unlockShopSideDoor(doorId: string, label: string): { ok: boolean; msg: string } {
    if (this.state.unlockedSideDoorsToday[doorId]) {
      return { ok: false, msg: `【${label}】已经打开，可以直接穿行！` };
    }
    this.state.unlockedSideDoorsToday[doorId] = true;
    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();
    return {
      ok: true,
      msg: `🔓 拔开插销！已打通【${label}】，现在可以从这条捷径穿行巷道、灵活绕开丧尸！`,
    };
  }

  /**
   * Flips a shop's emergency breaker switch (e.g. Outdoor Depot power test room) to unseal its electronic vault shutter.
   */
  public flipShopBreaker(shopId: ShopId): { ok: boolean; msg: string } {
    if (this.state.flippedBreakersToday[shopId]) {
      return { ok: false, msg: '应急配电总闸已合闸供电，极地储备密库已敞开！' };
    }
    this.state.flippedBreakersToday[shopId] = true;
    this.state.mood = Math.min(100, this.state.mood + 3);
    this.emit();
    return {
      ok: true,
      msg: '⚡ 咔哒！应急配电总闸合闸成功，备用供电恢复，北侧【极地储备密库】电子卷帘门已自动开启！',
    };
  }

  /**
   * First-time daily discovery of a shop's interior sub-room / hidden zone.
   */
  public discoverShopZone(zoneKey: string, shopName: string, zoneName: string): boolean {
    if (this.state.exploredZonesToday[zoneKey]) return false;
    this.state.exploredZonesToday[zoneKey] = true;
    this.state.cash += 25;
    this.state.mood = Math.min(100, this.state.mood + 1);
    this.emit();
    this.notifyToast(`🗺️ 探索发现【${shopName} · ${zoneName}】！（探索奖励 +¥25）`);
    return true;
  }

  /**
   * Interactive Pharmacy First-Aid Clinic station: heals light scrape on-site or grants a daily vitamin boost.
   */
  public usePharmacyClinic(): { ok: boolean; healedScrape: boolean; msg: string } {
    if (this.state.scraped) {
      this.state.scraped = false;
      this.state.clinicUsedToday = true;
      this.state.mood = Math.min(100, this.state.mood + 5);
      this.emit();
      return {
        ok: true,
        healedScrape: true,
        msg: '🩹 在【仁心大药房 · 社区急救诊室】完成清创包扎！轻度擦伤立刻痊愈，移速恢复满值（幸福度 +5%）！',
      };
    }

    if (this.state.clinicUsedToday) {
      return {
        ok: false,
        healedScrape: false,
        msg: '今天已经在社区诊室做过补给检查啦，身体状态满格！',
      };
    }

    this.state.clinicUsedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();
    return {
      ok: true,
      healedScrape: false,
      msg: '💊 在社区急救诊室喝了杯维C泡腾饮并做了个快速体检，精神焕发（幸福度 +4%）！',
    };
  }

  // ==================== PHASE 2: FRONT YARD FARMING & GUARD DOG ====================

  public getFarmSummary(): { ripeCount: number; dryCount: number; plantedCount: number; emptyCount: number } {
    let ripeCount = 0;
    let dryCount = 0;
    let plantedCount = 0;
    let emptyCount = 0;
    for (const plot of this.state.farmPlots) {
      if (!plot.cropId || plot.stage === 0) {
        emptyCount++;
      } else {
        plantedCount++;
        if (plot.stage >= 3) {
          ripeCount++;
        } else if (!plot.wateredToday) {
          dryCount++;
        }
      }
    }
    return { ripeCount, dryCount, plantedCount, emptyCount };
  }

  public plantFarmPlot(plotId: string, cropId: FarmCropId): { ok: boolean; msg: string } {
    const plot = this.state.farmPlots.find((p) => p.id === plotId);
    const crop = FARM_CROP_MAP[cropId];
    const plotDef = FARM_PLOT_MAP[plotId];
    if (!plot || !crop || !plotDef) {
      return { ok: false, msg: '未找到对应的前院菜畦或种子' };
    }
    if (plot.cropId && plot.stage > 0) {
      return { ok: false, msg: `${plotDef.label}已经有作物在生长中，先等待成熟采摘吧！` };
    }

    const cost = this.state.phase === 'apocalypse' ? 0 : crop.seedPrice;
    if (cost > 0 && this.state.cash < cost) {
      return { ok: false, msg: `现金不足！购买【${crop.name}】种子需要 ¥${cost}` };
    }

    if (cost > 0) {
      this.state.cash -= cost;
    }

    const weather = this.getWeatherVisualMode();
    plot.cropId = cropId;
    plot.stage = 1;
    plot.progressDays = 0;
    plot.wateredToday = weather === 'rain_calm';
    this.state.mood = Math.min(100, this.state.mood + 1);
    this.emit();

    const rainNote = plot.wateredToday ? '（雨天已自动湿润！）' : '，记得浇水哦！';
    const costNote = cost > 0 ? `（-¥${cost}）` : '（末日自留种子免费）';
    return {
      ok: true,
      msg: `🌱 在${plotDef.label}播下【${crop.icon} ${crop.name}】${costNote}${rainNote}`,
    };
  }

  public waterFarmPlot(plotId: string): { ok: boolean; msg: string } {
    const plot = this.state.farmPlots.find((p) => p.id === plotId);
    const plotDef = FARM_PLOT_MAP[plotId];
    if (!plot || !plotDef) {
      return { ok: false, msg: '未找到对应菜畦' };
    }
    if (!plot.cropId || plot.stage === 0) {
      return { ok: false, msg: `${plotDef.label}还是空地，先播下种子再浇水吧！` };
    }
    if (plot.stage >= 3) {
      return { ok: false, msg: `${plotDef.label}已经成熟啦，直接点击或按 [E] 采摘吧！` };
    }
    if (plot.wateredToday) {
      return { ok: false, msg: `${plotDef.label}今天已经浇过水，土壤湿润饱满！` };
    }

    plot.wateredToday = true;
    this.state.mood = Math.min(100, this.state.mood + 1);
    this.emit();
    const crop = FARM_CROP_MAP[plot.cropId];
    return {
      ok: true,
      msg: `💧 给${plotDef.label}的【${crop.icon} ${crop.name}】浇足山泉水，明天就能茁壮成长！`,
    };
  }

  public waterAllFarmPlots(): { ok: boolean; count: number; msg: string } {
    let count = 0;
    for (const plot of this.state.farmPlots) {
      if (plot.cropId && plot.stage > 0 && plot.stage < 3 && !plot.wateredToday) {
        plot.wateredToday = true;
        count++;
      }
    }
    if (count === 0) {
      return { ok: false, count: 0, msg: '目前没有待浇水的幼苗，所有已种菜畦都水润充足！' };
    }
    this.state.mood = Math.min(100, this.state.mood + Math.min(3, count));
    this.emit();
    return {
      ok: true,
      count,
      msg: `💧 一键为 ${count} 块前院菜畦浇透山泉水，绿意盎然！`,
    };
  }

  public harvestFarmPlot(plotId: string): { ok: boolean; itemId?: ItemId; qty: number; msg: string } {
    const plot = this.state.farmPlots.find((p) => p.id === plotId);
    const plotDef = FARM_PLOT_MAP[plotId];
    if (!plot || !plotDef || !plot.cropId || plot.stage < 3) {
      return { ok: false, qty: 0, msg: '这块菜畦还没成熟，浇水后睡一觉明天再来看看吧！' };
    }

    const crop = FARM_CROP_MAP[plot.cropId];
    const droughtBonus = this.getWeatherVisualMode() === 'drought' ? 1 : 0;
    const totalQty = crop.yieldQty + droughtBonus;
    const dep = this.depositItem(crop.yieldItemId, totalQty, true, true);
    const itemDef = ITEM_MAP[crop.yieldItemId];

    plot.cropId = null;
    plot.stage = 0;
    plot.wateredToday = false;
    plot.progressDays = 0;
    this.state.estatePantry.yardVeggies += 1;
    this.state.mood = Math.min(100, this.state.mood + crop.moodBonus);
    this.emit();

    const dest =
      dep.toPorch > 0
        ? '货架已满，已暂存玄关快递箱'
        : dep.toCart > 0
          ? '已装入手推车'
          : '已直存安全屋库房';
    return {
      ok: true,
      itemId: crop.yieldItemId,
      qty: totalQty,
      msg: `🧺 采摘${plotDef.label}【${crop.icon} ${crop.name}】！收获 ${itemDef?.name ?? crop.yieldItemId} ×${totalQty}（${dest}，幸福度 +${crop.moodBonus}%）`,
    };
  }

  public harvestAllFarmPlots(): { ok: boolean; count: number; msg: string } {
    let harvestedPlots = 0;
    const totals: Partial<Record<ItemId, number>> = {};
    let moodTotal = 0;
    const droughtBonus = this.getWeatherVisualMode() === 'drought' ? 1 : 0;

    for (const plot of this.state.farmPlots) {
      if (!plot.cropId || plot.stage < 3) continue;
      const crop = FARM_CROP_MAP[plot.cropId];
      const qty = crop.yieldQty + droughtBonus;
      this.depositItem(crop.yieldItemId, qty, true, true);
      totals[crop.yieldItemId] = (totals[crop.yieldItemId] ?? 0) + qty;
      moodTotal += crop.moodBonus;
      plot.cropId = null;
      plot.stage = 0;
      plot.wateredToday = false;
      plot.progressDays = 0;
      this.state.estatePantry.yardVeggies += 1;
      harvestedPlots++;
    }

    if (harvestedPlots === 0) {
      return { ok: false, count: 0, msg: '当前还没有成熟的菜畦可以采摘，先浇水等明天成熟吧！' };
    }

    this.state.mood = Math.min(100, this.state.mood + Math.min(12, moodTotal));
    this.emit();
    const parts = Object.entries(totals).map(([id, q]) => `${ITEM_MAP[id as ItemId]?.name ?? id} ×${q}`);
    return {
      ok: true,
      count: harvestedPlots,
      msg: `🧺 前院大丰收（共 ${harvestedPlots} 块）！入库 ${parts.join('、')}（幸福度 +${Math.min(12, moodTotal)}%）`,
    };
  }

  public toggleFarmCanopy(): { ok: boolean; closed: boolean; msg: string } {
    this.state.farmCanopyClosed = !this.state.farmCanopyClosed;
    this.emit();
    return {
      ok: true,
      closed: this.state.farmCanopyClosed,
      msg: this.state.farmCanopyClosed
        ? '🛡️ 已拉起前院【透明保温防雨棚】！暴雪与酸雨天菜地照样安稳生长！'
        : '🌤️ 已收起前院保温防雨棚，让菜地沐浴山顶自然阳光与微风！',
    };
  }

  public petGuardDog(): { ok: boolean; moodGain: number; msg: string } {
    if (this.state.dogPettedToday) {
      return {
        ok: false,
        moodGain: 0,
        msg: `🐕 ${GUARD_DOG_INFO.name}开心地摇着卷尾巴蹭了蹭你的裤脚！（今天已经摸头夸奖过啦）`,
      };
    }
    this.state.dogPettedToday = true;
    const moodGain = 4;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();
    return {
      ok: true,
      moodGain,
      msg: `🐕 揉了揉${GUARD_DOG_INFO.name}毛茸茸的耳朵！它元气满满地原地转圈摇尾巴（幸福度 +${moodGain}%）`,
    };
  }

  public feedGuardDog(): { ok: boolean; msg: string; bonusCash: number } {
    if (this.state.dogFedToday) {
      return {
        ok: false,
        bonusCash: 0,
        msg: `🦴 ${GUARD_DOG_INFO.name}今天已经吃饱喝足，正精神抖擞地巡逻看门呢（今夜装甲门损耗减半）！`,
      };
    }

    // Consume 1 preferred meat treat if stocked, else serve a cozy free bowl of home dog kibble!
    const treatCandidates: ItemId[] = ['beef_rolls', 'luncheon_meat', 'cat_can'];
    let usedTreat: ItemId | null = null;
    for (const id of treatCandidates) {
      if (this.getTotalItemCount(id) > 0) {
        this.consumeItemAnywhere(id, 1);
        usedTreat = id;
        break;
      }
    }

    this.state.dogFedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 5);
    const bonusCash = usedTreat ? 75 : 40;
    this.state.cash += bonusCash;
    this.emit();

    const treatText = usedTreat
      ? `给${GUARD_DOG_INFO.name}加餐了 1 份【${ITEM_MAP[usedTreat].name}】`
      : `给${GUARD_DOG_INFO.name}倒了满满一碗热乎狗粮`;
    return {
      ok: true,
      bonusCash,
      msg: `🦴 ${treatText}！${GUARD_DOG_INFO.name}兴奋叼回巡逻捡到的小零食罐（+¥${bonusCash}，幸福度 +5%，今夜看家护门减伤 50%）！`,
    };
  }

  private advanceFarmPlotsOnNewDay(prevWeather: WeatherVisualMode, prevSpring: SpringWaterStatus): void {
    const severeUnprotected =
      (prevWeather === 'blizzard' || prevWeather === 'acid_rain') && !this.state.farmCanopyClosed;
    let springAutoUsed = 0;
    for (const plot of this.state.farmPlots) {
      if (!plot.cropId || plot.stage === 0) {
        plot.wateredToday = false;
        continue;
      }
      const crop = FARM_CROP_MAP[plot.cropId];
      if (!crop) continue;
      let wateredOvernight = plot.wateredToday || prevWeather === 'rain_calm';
      if (!wateredOvernight && plot.stage < 3 && prevSpring.sluiceOpen && springAutoUsed < prevSpring.autoWaterPlots) {
        wateredOvernight = true;
        springAutoUsed++;
      }
      if (plot.stage < 3 && !severeUnprotected && wateredOvernight) {
        // Maintained live mountain spring grants +1 extra overnight growth, countering drought stall!
        const growthGain = prevSpring.maintainedToday ? 2 : 1;
        plot.progressDays += growthGain;
        if (plot.progressDays >= crop.growDays) {
          plot.stage = 3;
        } else {
          plot.stage = 2;
        }
      }
      plot.wateredToday = false;
    }
  }

  // ==================== M1: MOUNTAIN SPRING WATER-CYCLE & POND-WATERFALL SYNERGY ====================

  public getSpringWaterStatus(): SpringWaterStatus {
    const sluiceOpen = this.state.springSluiceOpen;
    const maintainedToday = sluiceOpen && this.state.springSluiceMaintainedToday;
    const bloomingCount = this.state.gardenSlots.reduce(
      (sum, slot) => sum + (slot.speciesId && slot.stage >= 3 ? 1 : 0),
      0
    );
    return {
      sluiceOpen,
      maintainedToday,
      b1FilterFlushedToday: this.state.b1FilterFlushedToday,
      bonusWaterDays: !sluiceOpen ? 0 : maintainedToday ? 3.5 : 2.0,
      autoWaterPlots: !sluiceOpen ? 0 : maintainedToday ? 6 : 3,
      autoWaterGardens: !sluiceOpen ? 0 : maintainedToday ? 4 : 2,
      dailyWaterJugFill: !sluiceOpen ? 0 : maintainedToday ? 2 : 1,
      fishBiteSpeedMult: !sluiceOpen ? 1.0 : maintainedToday ? 0.68 : 0.78,
      rareFishWeightMult: !sluiceOpen ? 1.0 : maintainedToday ? 1.65 : 1.35,
      driftKind: this.state.pondDriftKind,
      driftClaimedToday: this.state.pondDriftClaimedToday,
      pollinatedGreenhouseBonus: bloomingCount >= 3 ? 1 : 0,
      pondFishStock: this.state.pondFishStock,
      dogFishDigDoneToday: this.state.dogFishDigDoneToday,
      discoveredClueNotes: [...this.state.discoveredClueNotes],
    };
  }

  public toggleSpringSluice(): { ok: boolean; open: boolean; message: string } {
    this.state.springSluiceOpen = !this.state.springSluiceOpen;
    const open = this.state.springSluiceOpen;
    this.emit();
    const st = this.getSpringWaterStatus();
    const message = open
      ? st.maintainedToday
        ? `💧 已开启北崖山泉总闸（满压运行）！B1 净水 +${st.bonusWaterDays} 天 · 晨露自灌 ${st.autoWaterPlots} 块菜地！`
        : `💧 已开启北崖山泉引泉渡槽！B1 净水 +${st.bonusWaterDays} 天 · 每日自动灌水并滋润菜地、盆栽与锦鲤池！`
      : '🚰 已暂时关闭北崖山泉闸轮，渡槽水流暂停（随时可重新开闸恢复山泉活水加成）。';
    return { ok: true, open, message };
  }

  public maintainSpringSluice(): { ok: boolean; message: string; moodGain: number } {
    if (!this.state.springSluiceOpen) {
      return {
        ok: false,
        moodGain: 0,
        message: '🚰 山泉总闸当前处于关闭状态，请先开启闸轮再疏通石堰青苔！',
      };
    }
    if (this.state.springSluiceMaintainedToday) {
      return {
        ok: false,
        moodGain: 0,
        message: '🔧 今日已完成北崖叠水石堰疏通，山泉正以满压状态奔涌运行（+3.5 天净水）！',
      };
    }
    this.state.springSluiceMaintainedToday = true;
    const moodGain = 4;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();
    return {
      ok: true,
      moodGain,
      message:
        '🔧 清理北崖叠水石堰青苔完毕！山泉升级【满压活水】：B1 净水 +3.5 天 · 晨露全灌 6 块菜地 · 次日自动灌满 2 桶净水！（幸福度 +4%）',
    };
  }

  public flushB1SpringFilter(): { ok: boolean; message: string; addedJugs: number } {
    if (!this.state.springSluiceOpen) {
      return {
        ok: false,
        addedJugs: 0,
        message: '🚰 后院山泉总闸已关闭，B1 活水总管暂无进水压力！请先去后院开启山泉闸轮。',
      };
    }
    if (this.state.b1FilterFlushedToday) {
      return {
        ok: false,
        addedJugs: 0,
        message: '💧 今日已冲洗过 B1 山泉净水滤芯，水压澄澈稳定，明天再来保养吧！',
      };
    }

    this.state.b1FilterFlushedToday = true;
    let addedJugs = 0;
    let destText = '';

    const waterDef = CONTAINER_MAP.water_1;
    const waterFree = waterDef ? Math.max(0, waterDef.capacity - this.getContainerCount('water_1')) : 0;
    if (waterFree > 0) {
      this.state.containers.water_1.water_jug = (this.state.containers.water_1.water_jug ?? 0) + 1;
      this.markDiscovered('water_jug');
      addedJugs = 1;
      destText = '已直灌 1 桶【5L大桶纯净水】入 B1 整箱水区';
    } else {
      const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
      if (cartFree > 0) {
        this.state.cart.water_jug = (this.state.cart.water_jug ?? 0) + 1;
        this.markDiscovered('water_jug');
        addedJugs = 1;
        destText = 'B1 整箱水区已满，已顺手灌装 1 桶【5L大桶纯净水】放入随身推车';
      } else {
        destText = 'B1 水区与推车均已爆满，滤芯冲洗焕新完毕';
      }
    }

    this.state.mood = Math.min(100, this.state.mood + 3);
    this.emit();
    return {
      ok: true,
      addedJugs,
      message: `💧 B1 山泉活水滤芯反冲洗完成！${destText}（幸福度 +3%）！`,
    };
  }

  private unlockNextClueNote(): string | undefined {
    if (this.state.discoveredClueNotes.length >= DOWNHILL_CLUE_NOTES.length) {
      return undefined;
    }
    const next = DOWNHILL_CLUE_NOTES.find((note) => !this.state.discoveredClueNotes.includes(note));
    if (!next) return undefined;
    this.state.discoveredClueNotes.push(next);
    return next;
  }

  public claimPondDrift(): {
    ok: boolean;
    kind?: PondDriftKind;
    title?: string;
    message: string;
    rewards?: string[];
    clueNote?: string;
  } {
    if (!this.state.pondDriftKind || this.state.pondDriftClaimedToday) {
      return {
        ok: false,
        message: '🌊 今日锦鲤池中暂时没有新的瀑布漂流宝物，保持山泉开闸，明天换日还会顺流漂来惊喜哦！',
      };
    }

    const kind = this.state.pondDriftKind;
    this.state.pondDriftClaimedToday = true;
    this.state.pondDriftKind = null;

    const title = kind === 'crate' ? '📦 瀑布防水漂流补给箱' : '🍾 山泉瀑布漂流瓶';
    const rewards: string[] = [];

    const cashGain = kind === 'crate' ? 165 : 115;
    this.state.cash += cashGain;
    rewards.push(`+¥${cashGain}`);

    const lootItems: ItemId[] =
      kind === 'crate'
        ? ['water_jug', 'decor_materials', 'medkit']
        : [
            'decor_materials',
            (['water_jug', 'vitamin_pack', 'iced_cola', 'chocolate_bar'] as ItemId[])[
              Math.floor(Math.random() * 4)
            ],
          ];

    for (const itemId of lootItems) {
      this.depositItem(itemId, 1, true, true);
      rewards.push(`${ITEM_MAP[itemId]?.name ?? itemId} ×1`);
    }

    const moodGain = kind === 'crate' ? 7 : 5;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    rewards.push(`幸福度 +${moodGain}%`);

    const clueNote = this.unlockNextClueNote();
    const liveClue =
      this.getActiveTreasureClues().length < 3 ? this.discoverTreasureClueInternal('pond_drift') : null;
    if (liveClue?.ok && liveClue.def) {
      rewards.push(`🗺️ 秘宝线索：${liveClue.def.title}`);
    } else if (clueNote) {
      rewards.push('🗺️ 发现山下线索');
    }

    this.emit();

    if (liveClue?.ok && liveClue.def) {
      gameEvents.emit('clue-discovered', {
        stashId: liveClue.def.id,
        source: 'pond_drift',
        title: liveClue.def.title,
        hint: liveClue.def.hint,
      });
    }

    const effectiveClueNote =
      clueNote ??
      (liveClue?.ok && liveClue.def ? `🗺️ 山下秘宝坐标【${liveClue.def.title}】：${liveClue.def.hint}` : undefined);
    const liveClueSuffix =
      liveClue?.ok && liveClue.def
        ? ` ｜ 🗺️ 解锁山下秘宝【${liveClue.def.title}】：${liveClue.def.hint}`
        : clueNote
          ? ` ｜ ${clueNote}`
          : '';
    return {
      ok: true,
      kind,
      title,
      rewards,
      clueNote: effectiveClueNote,
      message: `✨ 打捞起【${title}】！收获 ${rewards.join(' · ')}${liveClueSuffix}`,
    };
  }

  public feedDogFreshFish(): { ok: boolean; message: string; rewardText?: string; clueNote?: string } {
    if (this.state.dogFishDigDoneToday) {
      return {
        ok: false,
        message: `🐕 ${GUARD_DOG_INFO.name}今天刚吃过山泉鲜鱼并刨过宝啦，正满足地晒太阳打盹，明天再喂吧！`,
      };
    }
    if (this.state.pondFishStock <= 0) {
      return {
        ok: false,
        message: `🐟 当前暂无现钓的山泉鲜鱼！先去东侧【后院锦鲤池】垂钓一条食用鲜鱼再来投喂${GUARD_DOG_INFO.name}吧！`,
      };
    }

    this.state.pondFishStock -= 1;
    this.state.dogFishDigDoneToday = true;
    this.state.mood = Math.min(100, this.state.mood + 10);

    const bonusCash = 90 + Math.floor(Math.random() * 61);
    this.state.cash += bonusCash;

    const digLootPool: ItemId[] = [
      'decor_materials',
      'decor_materials',
      'alarm_clock',
      'vitamin_pack',
      'canned_peach',
      'repair_toolbox',
    ];
    const dugItem = digLootPool[Math.floor(Math.random() * digLootPool.length)];
    this.depositItem(dugItem, 1, true, true);
    const dugItemName = ITEM_MAP[dugItem]?.name ?? dugItem;

    // Guaranteed clue on first fresh-fish dig if none discovered yet, otherwise 65% chance when clues remain
    const shouldRevealClue = this.state.discoveredClueNotes.length === 0 || Math.random() < 0.65;
    const clueNote = shouldRevealClue ? this.unlockNextClueNote() : undefined;
    const liveClue =
      this.getActiveTreasureClues().length < 3 ? this.discoverTreasureClueInternal('dog_dig') : null;

    this.emit();

    if (liveClue?.ok && liveClue.def) {
      gameEvents.emit('clue-discovered', {
        stashId: liveClue.def.id,
        source: 'dog_dig',
        title: liveClue.def.title,
        hint: liveClue.def.hint,
      });
    }

    const effectiveClueNote =
      clueNote ??
      (liveClue?.ok && liveClue.def ? `🗺️ 山下秘宝坐标【${liveClue.def.title}】：${liveClue.def.hint}` : undefined);
    const rewardText = `+¥${bonusCash} · ${dugItemName} ×1${liveClue?.ok && liveClue.def ? ` · 🗺️${liveClue.def.title}` : clueNote ? ' · 🗺️新线索' : ''}`;
    const clueSuffix =
      liveClue?.ok && liveClue.def
        ? ` 还叼出一张秘宝藏宝图：【${liveClue.def.title}】— ${liveClue.def.hint}`
        : clueNote
          ? ` 还叼出一张防水纸条：${clueNote}`
          : '';
    return {
      ok: true,
      rewardText,
      clueNote: effectiveClueNote,
      message: `🐕 ${GUARD_DOG_INFO.name}狼吞虎咽炫完山泉鲜鱼，开心得在前院疯狂刨土寻宝！挖出【${dugItemName} ×1 + ¥${bonusCash}】（幸福度 +10%）！${clueSuffix}`,
    };
  }

  // ==================== M2: INTERACTIVE SUPPLY CABLEWAY CARGO & TREASURE CLUE LOOP ====================

  public getCablewayStatus(): CablewayStatus {
    const powerDays = this.getMetrics().powerDays;
    const powerBoostActive = powerDays >= 8;
    const maxBoxes = powerBoostActive ? 9 : 6;
    const boxesCount = this.state.cablewayCargoBoxes.length;
    let totalItems = 0;
    for (const box of this.state.cablewayCargoBoxes) {
      for (const qty of Object.values(box.items)) {
        totalItems += qty ?? 0;
      }
    }
    let activeCluesCount = 0;
    let claimedCluesTotal = 0;
    for (const clue of this.state.treasureClues) {
      if (!CLUE_STASH_MAP[clue.stashId]) continue;
      if (clue.claimed) {
        claimedCluesTotal += 1;
      } else {
        activeCluesCount += 1;
      }
    }
    return {
      boxesCount,
      totalItems,
      maxBoxes,
      powerBoostActive,
      activeCluesCount,
      claimedCluesTotal,
    };
  }

  public dispatchCartViaCableway(): { ok: boolean; message: string; dispatchedItems: number; boxCount: number } {
    const packedItems: Partial<Record<ItemId, number>> = {};
    let dispatchedItems = 0;
    for (const [rawId, rawQty] of Object.entries(this.state.cart)) {
      const itemId = rawId as ItemId;
      const qty = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
      if (qty > 0 && ITEM_MAP[itemId]) {
        packedItems[itemId] = qty;
        dispatchedItems += qty;
      }
    }

    const status = this.getCablewayStatus();
    if (dispatchedItems <= 0) {
      return {
        ok: false,
        message: '🛒 随身购物车还是空的！先去商业街搜刮物资，再来索道装货台发往山顶吧！',
        dispatchedItems: 0,
        boxCount: status.boxesCount,
      };
    }

    if (status.boxesCount >= status.maxBoxes) {
      const boostHint = status.powerBoostActive ? '' : '（B1 电力储备 ≥8 天可自动扩容至 9 箱！）';
      return {
        ok: false,
        message: `🚡 山顶索道卸货台已满（${status.boxesCount}/${status.maxBoxes} 箱），请先回山顶前院卸货入库！${boostHint}`,
        dispatchedItems: 0,
        boxCount: status.boxesCount,
      };
    }

    const nextBoxNum = status.boxesCount + 1;
    const cargoBox: PorchBox = {
      id: `cableway-box-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: `🚡 索道货箱 #${nextBoxNum}`,
      items: packedItems,
    };
    this.state.cablewayCargoBoxes.push(cargoBox);
    this.state.cart = {};
    this.emit();

    const boxCount = this.state.cablewayCargoBoxes.length;
    return {
      ok: true,
      message: `🚡 已装车发往山顶！共运送 ${dispatchedItems} 件物资（山顶待卸 ${boxCount}/${status.maxBoxes} 箱），推车已清空可继续扫货！`,
      dispatchedItems,
      boxCount,
    };
  }

  public unboxCablewayCargo(): {
    ok: boolean;
    message: string;
    moved: number;
    overflow: number;
    transfers: StockTransfer[];
  } {
    if (this.state.cablewayCargoBoxes.length === 0) {
      const status = this.getCablewayStatus();
      return {
        ok: false,
        message: `🚡 索道卸货台暂无待拆货箱（0/${status.maxBoxes} 箱），下山在检查站旁装货即可直运山顶！`,
        moved: 0,
        overflow: 0,
        transfers: [],
      };
    }

    const transferMap = new Map<string, StockTransfer>();
    let movedToContainers = 0;
    let overflowToCart = 0;
    const leftoverItems: Partial<Record<ItemId, number>> = {};
    let leftoverTotal = 0;

    for (const box of this.state.cablewayCargoBoxes) {
      for (const [rawId, rawQty] of Object.entries(box.items)) {
        const itemId = rawId as ItemId;
        let remaining = typeof rawQty === 'number' && Number.isFinite(rawQty) ? Math.trunc(rawQty) : 0;
        const itemDef = ITEM_MAP[itemId];
        if (!itemDef || remaining <= 0) continue;

        // Same container-priority placement order as stockFromCart()
        const matching = SAFE_HOUSE_CONTAINERS.filter((c) => c.kind === itemDef.category).sort((a, b) => {
          const aHas = (this.state.containers[a.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
          const bHas = (this.state.containers[b.id]?.[itemId] ?? 0) > 0 ? 0 : 1;
          if (aHas !== bHas) return aHas - bHas;
          return this.getContainerCount(a.id) - this.getContainerCount(b.id);
        });

        for (const container of matching) {
          if (remaining <= 0) break;
          const used = this.getContainerCount(container.id);
          const free = Math.max(0, container.capacity - used);
          if (free <= 0) continue;

          const move = Math.min(remaining, free);
          this.state.containers[container.id][itemId] =
            (this.state.containers[container.id][itemId] ?? 0) + move;
          remaining -= move;
          movedToContainers += move;
          this.markDiscovered(itemId);

          const tKey = `${itemId}::${container.id}`;
          const existing = transferMap.get(tKey);
          if (existing) {
            existing.count += move;
          } else {
            transferMap.set(tKey, { itemId, count: move, targetContainerId: container.id });
          }
        }

        if (remaining > 0) {
          const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
          const toCart = Math.min(remaining, cartFree);
          if (toCart > 0) {
            this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + toCart;
            remaining -= toCart;
            overflowToCart += toCart;
            this.markDiscovered(itemId);
          }
        }

        if (remaining > 0) {
          leftoverItems[itemId] = (leftoverItems[itemId] ?? 0) + remaining;
          leftoverTotal += remaining;
        }
      }
    }

    const transfers = Array.from(transferMap.values());
    const overflow = overflowToCart + leftoverTotal;

    if (movedToContainers === 0 && overflowToCart === 0) {
      return {
        ok: false,
        message:
          '📦 对应货架和随身推车都已塞满啦！请先在橱窗享用/整理或清理推车，索道货箱已完好保留在卸货台！',
        moved: 0,
        overflow: leftoverTotal,
        transfers: [],
      };
    }

    if (leftoverTotal > 0) {
      this.state.cablewayCargoBoxes = [
        {
          id: `cableway-leftover-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: `🚡 索道暂存箱（余${leftoverTotal}件）`,
          items: leftoverItems,
        },
      ];
    } else {
      this.state.cablewayCargoBoxes = [];
    }

    this.emit();

    let message: string;
    if (leftoverTotal > 0) {
      const movedPart = movedToContainers > 0 ? `自动归仓 ${movedToContainers} 件` : '';
      const cartPart = overflowToCart > 0 ? `转入推车 ${overflowToCart} 件` : '';
      const doneParts = [movedPart, cartPart].filter(Boolean).join('、');
      message = `🚡 索道卸货部分完成：已${doneParts}，剩余 ${leftoverTotal} 件因货架与推车均满已完好保留在卸货台！`;
    } else if (overflowToCart > 0 && movedToContainers > 0) {
      message = `🚡 索道卸货完毕！${movedToContainers} 件物资已自动归入 1F/B1 货架，货架满载的 ${overflowToCart} 件已安全转入随身推车！`;
    } else if (overflowToCart > 0) {
      message = `🚡 对应货架已满，已将全部 ${overflowToCart} 件索道物资安全转入随身推车！`;
    } else {
      message = `🚡 索道卸货完毕！共 ${movedToContainers} 件物资已自动归入 1F/B1 对应货架！`;
    }

    return {
      ok: true,
      message,
      moved: movedToContainers,
      overflow,
      transfers,
    };
  }

  public getActiveTreasureClues(): Array<{ state: TreasureClueState; def: ClueStashDef }> {
    const active: Array<{ state: TreasureClueState; def: ClueStashDef }> = [];
    for (const clue of this.state.treasureClues) {
      if (clue.claimed) continue;
      const def = CLUE_STASH_MAP[clue.stashId];
      if (!def) continue;
      active.push({ state: clue, def });
    }
    return active;
  }

  private discoverTreasureClueInternal(source: ClueSource): {
    ok: boolean;
    clue?: TreasureClueState;
    def?: ClueStashDef;
    message: string;
  } {
    const active = this.getActiveTreasureClues();
    if (active.length >= 3) {
      return {
        ok: false,
        message: '🗺️ 当前已有 3 处活跃山下秘宝线索待探索！先下山前往商业街开启秘宝箱再搜寻新线索吧！',
      };
    }

    const activeIds = new Set(active.map((entry) => entry.def.id));
    const seenIds = new Set(this.state.treasureClues.map((c) => c.stashId));

    const unseenPool = CLUE_STASH_POOL.filter((def) => !seenIds.has(def.id) && !activeIds.has(def.id));
    const recyclablePool = CLUE_STASH_POOL.filter((def) => !activeIds.has(def.id));
    const candidatePool = unseenPool.length > 0 ? unseenPool : recyclablePool;

    if (candidatePool.length === 0) {
      return { ok: false, message: '🗺️ 暂无新的山下秘宝线索可解锁！' };
    }

    const def = candidatePool[Math.floor(Math.random() * candidatePool.length)];
    const clue: TreasureClueState = {
      stashId: def.id,
      source,
      discoveredDay: this.state.day,
      claimed: false,
    };
    this.state.treasureClues.push(clue);

    const sourceLabelMap: Record<ClueSource, string> = {
      pond_drift: '山泉漂流瓶',
      radio: '短波加密频段',
      watchtower: '山顶哨塔望远镜',
      dog_dig: '阿柴寻宝刨土',
    };
    return {
      ok: true,
      clue,
      def,
      message: `🗺️ 通过【${sourceLabelMap[source]}】锁定山下秘宝：【${def.title}】！${def.hint}`,
    };
  }

  public discoverTreasureClue(source: ClueSource): {
    ok: boolean;
    clue?: TreasureClueState;
    def?: ClueStashDef;
    message: string;
  } {
    const res = this.discoverTreasureClueInternal(source);
    if (res.ok) {
      this.emit();
    }
    return res;
  }

  public scanRadioForClue(): { ok: boolean; def?: ClueStashDef; message: string } {
    if (this.state.radioClueScannedToday) {
      return {
        ok: false,
        message: '📡 今日已完成短波加密空投频段破译，明天换日后再来监听新坐标吧！',
      };
    }
    const res = this.discoverTreasureClueInternal('radio');
    if (!res.ok || !res.def) {
      return { ok: false, message: res.message };
    }

    this.state.radioClueScannedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 3);
    this.emit();
    return {
      ok: true,
      def: res.def,
      message: `📡 成功破译加密空投频段！锁定山下秘宝【${res.def.title}】（幸福度 +3%）！${res.def.hint}`,
    };
  }

  public scanWatchtowerForClue(): { ok: boolean; def?: ClueStashDef; message: string } {
    if (this.state.watchtowerClueScannedToday) {
      return {
        ok: false,
        message: '🔭 今日已完成山谷哨塔侦察，明天再来用望远镜扫描商业街吧！',
      };
    }
    const res = this.discoverTreasureClueInternal('watchtower');
    if (!res.ok || !res.def) {
      return { ok: false, message: res.message };
    }

    this.state.watchtowerClueScannedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 3);
    this.emit();
    return {
      ok: true,
      def: res.def,
      message: `🔭 高倍望远镜锁定商业街金光坐标：【${res.def.title}】（幸福度 +3%）！${res.def.hint}`,
    };
  }

  public claimClueStash(stashId: string): {
    ok: boolean;
    message: string;
    rewardSummary?: string;
    addedItems: ItemId[];
    rewardCash: number;
  } {
    const clue = this.state.treasureClues.find((c) => c.stashId === stashId && !c.claimed);
    const def = CLUE_STASH_MAP[stashId];
    if (!clue || !def) {
      return {
        ok: false,
        message: '🗺️ 该秘宝箱尚未解锁线索或已被开启啦！',
        addedItems: [],
        rewardCash: 0,
      };
    }

    clue.claimed = true;
    const rewardCash = Math.max(0, Math.trunc(def.rewardCash));
    this.state.cash += rewardCash;

    const addedItems: ItemId[] = [];
    const overflowItems: Partial<Record<ItemId, number>> = {};
    let overflowCount = 0;

    for (const itemId of def.rewardItems) {
      if (!ITEM_MAP[itemId]) continue;
      this.markDiscovered(itemId);
      addedItems.push(itemId);

      const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
      if (cartFree > 0) {
        this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + 1;
      } else {
        overflowItems[itemId] = (overflowItems[itemId] ?? 0) + 1;
        overflowCount += 1;
      }
    }

    if (overflowCount > 0) {
      this.state.cablewayCargoBoxes.push({
        id: `clue-overflow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: `🗺️ 秘宝索道转运箱（${overflowCount}件）`,
        items: overflowItems,
      });
    }

    this.state.mood = Math.min(100, this.state.mood + 6);
    this.emit();

    const itemNames = addedItems.map((id) => ITEM_MAP[id]?.name ?? id).join(' + ');
    const overflowSuffix = overflowCount > 0 ? `（推车已满，${overflowCount} 件已自动装车直发山顶索道仓）` : '';
    const rewardSummary = `+¥${rewardCash} · ${itemNames}${overflowSuffix}`;

    return {
      ok: true,
      message: `🗺️ 开启秘宝箱【${def.title}】！收获 ${rewardSummary}（幸福度 +6%）！`,
      rewardSummary,
      addedItems,
      rewardCash,
    };
  }

  // ==================== PHASE 3: BACK YARD POND FISHING & BONSAI GARDEN ====================

  public getGardenSummary(): {
    bloomingCount: number;
    dryCount: number;
    plantedCount: number;
    emptyCount: number;
    cozyBonus: number;
  } {
    let bloomingCount = 0;
    let dryCount = 0;
    let plantedCount = 0;
    let emptyCount = 0;
    let cozyBonus = 0;
    for (const slot of this.state.gardenSlots) {
      if (!slot.speciesId || slot.stage === 0) {
        emptyCount++;
      } else {
        plantedCount++;
        const sp = GARDEN_SPECIES_MAP[slot.speciesId];
        if (slot.stage >= 3) {
          bloomingCount++;
          if (sp) cozyBonus += sp.cozyBonus;
        } else if (!slot.wateredToday && !sp?.droughtResilient) {
          dryCount++;
        }
      }
    }
    return { bloomingCount, dryCount, plantedCount, emptyCount, cozyBonus };
  }

  public catchPondFish(weatherMode: WeatherVisualMode = this.getWeatherVisualMode()): {
    ok: boolean;
    catchDef?: PondCatchDef;
    newlyDiscovered?: boolean;
    msg: string;
  } {
    if (this.state.pondFishesCaughtToday >= POND_DAILY_LIMIT) {
      return {
        ok: false,
        msg: `🎣 今日山泉池塘已钓满 ${POND_DAILY_LIMIT} 次啦，让池塘鱼儿休养生息，明天再来悠闲垂钓吧！`,
      };
    }

    // Weight weather-synced mountain-spring rare catches using active weatherMode + live spring rareFishWeightMult!
    const springStatus = this.getSpringWaterStatus();
    const rainBoost = weatherMode === 'rain_calm' || weatherMode === 'blackout' ? 1.25 : 1.0;
    const springRareMult = springStatus.rareFishWeightMult;
    const weights = POND_CATCHES.map((c) => {
      let w = c.weight;
      if (c.preferredWeathers && c.preferredWeathers.length > 0) {
        if (c.preferredWeathers.includes(weatherMode)) {
          w *= 2.8 * springRareMult;
        } else {
          w *= springStatus.sluiceOpen ? 0.18 * springRareMult : 0.05;
        }
      } else if (c.rarity !== 'common') {
        w *= rainBoost * springRareMult;
      }
      return w;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    let roll = Math.random() * totalW;
    let picked = POND_CATCHES[0];
    for (let i = 0; i < POND_CATCHES.length; i++) {
      roll -= weights[i];
      if (roll <= 0) {
        picked = POND_CATCHES[i];
        break;
      }
    }

    this.state.pondFishesCaughtToday += 1;
    this.state.pondTotalCatches += 1;
    const newlyDiscovered = !this.state.pondCaughtSpecies.includes(picked.id);
    if (newlyDiscovered) {
      this.state.pondCaughtSpecies.push(picked.id);
    }

    if (picked.edible) {
      this.state.pondFishStock += 1;
      this.state.estatePantry.pondFish += 1;
    }

    let clueUnlocked = false;
    let liveBottleClue: ClueStashDef | undefined;
    if (picked.id === 'drift_bottle') {
      clueUnlocked = Boolean(this.unlockNextClueNote());
      if (this.getActiveTreasureClues().length < 3) {
        const res = this.discoverTreasureClueInternal('pond_drift');
        if (res.ok && res.def) {
          liveBottleClue = res.def;
          clueUnlocked = true;
        }
      }
    }

    const itemTexts: string[] = [];
    for (const [id, qty] of Object.entries(picked.rewardItems)) {
      if (!qty || qty <= 0) continue;
      this.depositItem(id as ItemId, qty, true, true);
      itemTexts.push(`${ITEM_MAP[id as ItemId]?.name ?? id} ×${qty}`);
    }
    if (picked.rewardCash > 0) {
      this.state.cash += picked.rewardCash;
    }
    this.state.mood = Math.min(100, this.state.mood + picked.moodBonus);
    this.emit();

    if (liveBottleClue) {
      gameEvents.emit('clue-discovered', {
        stashId: liveBottleClue.id,
        source: 'pond_drift',
        title: liveBottleClue.title,
        hint: liveBottleClue.hint,
      });
    }

    const rewardSummary = [
      ...itemTexts,
      picked.rewardCash > 0 ? `+¥${picked.rewardCash}` : '',
      `幸福度 +${picked.moodBonus}%`,
      picked.edible ? `🐟 鲜鱼库存 ${this.state.pondFishStock}` : '',
      liveBottleClue ? `🗺️ 秘宝线索：${liveBottleClue.title}` : clueUnlocked ? '🗺️ 发现山下线索!' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const newBadge = newlyDiscovered ? '【新图鉴!】' : '';
    return {
      ok: true,
      catchDef: picked,
      newlyDiscovered,
      msg: `🎣 提杆成功！钓起 ${picked.icon} ${picked.name}${newBadge}（${rewardSummary} · 今日 ${this.state.pondFishesCaughtToday}/${POND_DAILY_LIMIT}）`,
    };
  }

  public plantGardenSlot(slotId: string, speciesId: GardenSpeciesId): { ok: boolean; msg: string } {
    const slot = this.state.gardenSlots.find((s) => s.id === slotId);
    const slotDef = GARDEN_SLOT_MAP[slotId];
    const sp = GARDEN_SPECIES_MAP[speciesId];
    if (!slot || !slotDef || !sp) {
      return { ok: false, msg: '未找到对应的后院盆栽槽位或花种' };
    }
    if (slot.speciesId && slot.stage > 0) {
      return { ok: false, msg: `${slotDef.label}已栽有【${GARDEN_SPECIES_MAP[slot.speciesId]?.name}】，无需重复移栽！` };
    }

    const cost = this.state.phase === 'apocalypse' ? 0 : sp.seedPrice;
    if (cost > 0 && this.state.cash < cost) {
      return { ok: false, msg: `现金不足！选购【${sp.name}】苗木需要 ¥${cost}` };
    }
    if (cost > 0) {
      this.state.cash -= cost;
    }

    const weather = this.getWeatherVisualMode();
    slot.speciesId = speciesId;
    slot.stage = 1;
    slot.progressDays = 0;
    slot.wateredToday = weather === 'rain_calm' || Boolean(sp.droughtResilient);
    this.state.mood = Math.min(100, this.state.mood + 1);
    this.emit();

    const costNote = cost > 0 ? `（-¥${cost}）` : '（末日自育苗木免费）';
    return {
      ok: true,
      msg: `🪴 在${slotDef.label}栽下【${sp.icon} ${sp.name}】${costNote}，盛放后常驻 +${sp.cozyBonus} 温馨度！`,
    };
  }

  public waterGardenSlot(slotId: string): { ok: boolean; msg: string } {
    const slot = this.state.gardenSlots.find((s) => s.id === slotId);
    const slotDef = GARDEN_SLOT_MAP[slotId];
    if (!slot || !slotDef) {
      return { ok: false, msg: '未找到对应盆栽槽位' };
    }
    if (!slot.speciesId || slot.stage === 0) {
      return { ok: false, msg: `${slotDef.label}还是空盆，先挑选喜欢的花木移栽吧！` };
    }
    const sp = GARDEN_SPECIES_MAP[slot.speciesId];
    if (slot.stage >= 3) {
      return { ok: false, msg: `【${sp.icon} ${sp.name}】正在绚丽盛放（常驻 +${sp.cozyBonus} 温馨度），可随时剪枝花束！` };
    }
    if (slot.wateredToday) {
      return { ok: false, msg: `${slotDef.label}今天已经浇灌修剪过啦，静待明日绽放！` };
    }

    slot.wateredToday = true;
    this.state.mood = Math.min(100, this.state.mood + 1);
    this.emit();
    return {
      ok: true,
      msg: `💧 为${slotDef.label}的【${sp.icon} ${sp.name}】细心浇水修叶，枝头已泛起生机！`,
    };
  }

  public waterAllGardenSlots(): { ok: boolean; count: number; msg: string } {
    let count = 0;
    for (const slot of this.state.gardenSlots) {
      if (slot.speciesId && slot.stage > 0 && slot.stage < 3 && !slot.wateredToday) {
        slot.wateredToday = true;
        count++;
      }
    }
    if (count === 0) {
      return { ok: false, count: 0, msg: '后院所有待培育盆栽今日均已水润照料完毕！' };
    }
    this.state.mood = Math.min(100, this.state.mood + Math.min(3, count));
    this.emit();
    return {
      ok: true,
      count,
      msg: `💧 一键为后院 ${count} 处盆栽花木喷淋山泉水，满园清香！`,
    };
  }

  public harvestGardenBouquet(slotId: string): { ok: boolean; msg: string } {
    const slot = this.state.gardenSlots.find((s) => s.id === slotId);
    const slotDef = GARDEN_SLOT_MAP[slotId];
    if (!slot || !slotDef || !slot.speciesId || slot.stage < 3) {
      return { ok: false, msg: '这盆花木尚未完全盛放，浇水等待开花后再剪枝花束吧！' };
    }

    const sp = GARDEN_SPECIES_MAP[slot.speciesId];
    this.state.cash += sp.bouquetCash;
    if (sp.bouquetMaterials && sp.bouquetMaterials > 0) {
      this.depositItem('decor_materials', sp.bouquetMaterials, true, true);
    }
    this.state.mood = Math.min(100, this.state.mood + 5);

    // Perennial joy: bouquet trim keeps plant at stage 2 (re-blooms after 1 watered day!)
    slot.stage = 2;
    slot.progressDays = Math.max(0, sp.growDays - 1);
    slot.wateredToday = false;
    this.emit();

    const matNote = sp.bouquetMaterials ? ` + 装潢建材包 ×${sp.bouquetMaterials}` : '';
    return {
      ok: true,
      msg: `💐 剪下${slotDef.label}的【${sp.icon} ${sp.name}】鲜花束！电台易物变现 +¥${sp.bouquetCash}${matNote}（幸福度 +5%，浇水 1 天复花）`,
    };
  }

  private advanceGardenSlotsOnNewDay(prevWeather: WeatherVisualMode, prevSpring: SpringWaterStatus): void {
    let springAutoUsed = 0;
    for (const slot of this.state.gardenSlots) {
      if (!slot.speciesId || slot.stage === 0) {
        slot.wateredToday = false;
        continue;
      }
      const sp = GARDEN_SPECIES_MAP[slot.speciesId];
      if (!sp) continue;
      let wateredOvernight = slot.wateredToday || prevWeather === 'rain_calm' || Boolean(sp.droughtResilient);
      if (
        !wateredOvernight &&
        slot.stage < 3 &&
        prevSpring.sluiceOpen &&
        springAutoUsed < prevSpring.autoWaterGardens
      ) {
        wateredOvernight = true;
        springAutoUsed++;
      }
      if (slot.stage < 3 && wateredOvernight) {
        slot.progressDays += 1;
        if (slot.progressDays >= sp.growDays) {
          slot.stage = 3;
        } else {
          slot.stage = 2;
        }
      }
      slot.wateredToday = Boolean(sp.droughtResilient);
    }
  }

  /**
   * Consumes 1× armor_plate from containers or cart to restore airlock armored door integrity to 100%.
   */
  public repairDoorWithPlate(): { ok: boolean; msg: string } {
    if (this.state.doorIntegrity >= 100) {
      return { ok: false, msg: '三级装甲门当前完好无损（100%），无需加固！' };
    }
    if (this.getTotalItemCount('armor_plate') < 1) {
      return {
        ok: false,
        msg: '库存不足！需要至少 1 份【装甲门加固钢板】（可在铁匠铺五金建材搜集）才能满修装甲门',
      };
    }

    this.consumeItemAnywhere('armor_plate', 1);
    const prevIntegrity = this.state.doorIntegrity;
    this.state.doorIntegrity = 100;
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();
    return {
      ok: true,
      msg: `🛡️ 焊上【装甲门加固钢板】！三级防盗门耐久从 ${prevIntegrity}% 一键满修至 100%（幸福度 +4%）`,
    };
  }

  public consumeAlarmClock(): boolean {
    if ((this.state.cart.alarm_clock ?? 0) > 0) {
      this.state.cart.alarm_clock! -= 1;
      if (this.state.cart.alarm_clock! <= 0) delete this.state.cart.alarm_clock;
      this.emit();
      return true;
    }
    for (const c of SAFE_HOUSE_CONTAINERS) {
      const map = this.state.containers[c.id];
      if ((map?.alarm_clock ?? 0) > 0) {
        map.alarm_clock! -= 1;
        if (map.alarm_clock! <= 0) delete map.alarm_clock;
        this.emit();
        return true;
      }
    }
    return false;
  }

  public getBarterPoolCount(): number {
    return BARTER_POOL_ITEMS.reduce((sum, id) => sum + this.getTotalItemCount(id), 0);
  }

  public getAlarmClockCount(): number {
    return this.getTotalItemCount('alarm_clock');
  }

  public getMedSupplyCount(): number {
    return MED_TREATMENT_ORDER.reduce((sum, id) => sum + this.getTotalItemCount(id), 0);
  }

  private consumeBarterUnits(cost: number): { ok: boolean; paidLabel: string } {
    if (cost <= 0) return { ok: true, paidLabel: '' };
    const singlePick = BARTER_POOL_ITEMS.find((id) => this.getTotalItemCount(id) >= cost);
    if (singlePick) {
      this.consumeItemAnywhere(singlePick, cost);
      return { ok: true, paidLabel: `${cost} 份【${ITEM_MAP[singlePick].name}】` };
    }
    const available = this.getBarterPoolCount();
    if (available < cost) {
      return { ok: false, paidLabel: '' };
    }
    let need = cost;
    const parts: string[] = [];
    for (const id of BARTER_POOL_ITEMS) {
      if (need <= 0) break;
      const taken = this.consumeItemAnywhere(id, need);
      if (taken > 0) {
        need -= taken;
        parts.push(`${ITEM_MAP[id].name}×${taken}`);
      }
    }
    return { ok: true, paidLabel: parts.join(' + ') };
  }

  public buyOrEquipWeapon(id: WeaponId, payMode: 'cash' | 'barter' = 'cash'): { ok: boolean; message: string } {
    const def = WEAPON_MAP[id];
    if (!def) {
      return { ok: false, message: '未找到该防身武器数据' };
    }

    if (this.state.ownedWeapons.includes(id)) {
      if (this.state.equippedWeapon === id) {
        return { ok: true, message: `当前已装备【${def.icon} ${def.name}】` };
      }
      this.state.equippedWeapon = id;
      this.emit();
      return { ok: true, message: `⚔️ 已换装【${def.icon} ${def.name}】（伤害 ${def.damage} · 眩晕 ${def.stunSec}s）！` };
    }

    if (this.state.currentScene !== 'DistrictScene') {
      return {
        ok: false,
        message: '购买新防身武器需前往商业街【铁匠铺五金建材】装备铺哦！（已拥有武器可随时换装）',
      };
    }

    let payNote = '';
    if (def.price > 0 || def.barterCost > 0) {
      if (payMode === 'barter') {
        const res = this.consumeBarterUnits(def.barterCost);
        if (!res.ok) {
          return {
            ok: false,
            message: `以物易物库存不足！需要 ${def.barterCost} 份【泡面 / 可乐 / 卷纸】（当前 ${this.getBarterPoolCount()} 份）`,
          };
        }
        payNote = `以 ${res.paidLabel} 换得`;
      } else {
        if (this.state.cash < def.price) {
          return {
            ok: false,
            message: `资金不足！需要 ¥${def.price.toLocaleString('zh-CN')}（可改用以物易物或击倒丧尸赚零钱）`,
          };
        }
        this.state.cash -= def.price;
        payNote = `花费 ¥${def.price.toLocaleString('zh-CN')} 购得`;
      }
    }

    this.state.ownedWeapons.push(id);
    this.state.equippedWeapon = id;
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();
    return {
      ok: true,
      message: `⚔️ ${payNote || '获得'}并装备【${def.icon} ${def.name}】！按 [F] 挥击击退游荡丧尸（幸福度 +4%）`,
    };
  }

  public buyOrEquipArmor(id: ArmorId, payMode: 'cash' | 'barter' = 'cash'): { ok: boolean; message: string } {
    const def = ARMOR_MAP[id];
    if (!def) {
      return { ok: false, message: '未找到该防身护具数据' };
    }

    if (this.state.ownedArmors.includes(id)) {
      if (this.state.equippedArmor === id) {
        return {
          ok: true,
          message:
            def.maxShield > 0
              ? `当前已穿戴【${def.icon} ${def.name}】（护盾 ${this.state.armorShield}/${def.maxShield}）`
              : `当前穿着【${def.icon} ${def.name}】`,
        };
      }
      this.state.equippedArmor = id;
      this.state.armorShield = def.maxShield;
      this.emit();
      return {
        ok: true,
        message:
          def.maxShield > 0
            ? `🛡️ 已穿戴【${def.icon} ${def.name}】（护盾充满至 ${def.maxShield}/${def.maxShield}）！`
            : `🧥 已换回【${def.icon} ${def.name}】`,
      };
    }

    if (this.state.currentScene !== 'DistrictScene') {
      return {
        ok: false,
        message: '购买新防暴护具需前往商业街【铁匠铺五金建材】装备铺哦！（已拥有护具可随时换穿）',
      };
    }

    let payNote = '';
    if (def.price > 0 || def.barterCost > 0) {
      if (payMode === 'barter') {
        const res = this.consumeBarterUnits(def.barterCost);
        if (!res.ok) {
          return {
            ok: false,
            message: `以物易物库存不足！需要 ${def.barterCost} 份【泡面 / 可乐 / 卷纸】（当前 ${this.getBarterPoolCount()} 份）`,
          };
        }
        payNote = `以 ${res.paidLabel} 换得`;
      } else {
        if (this.state.cash < def.price) {
          return {
            ok: false,
            message: `资金不足！需要 ¥${def.price.toLocaleString('zh-CN')}（可改用以物易物或击倒丧尸赚零钱）`,
          };
        }
        this.state.cash -= def.price;
        payNote = `花费 ¥${def.price.toLocaleString('zh-CN')} 购得`;
      }
    }

    this.state.ownedArmors.push(id);
    this.state.equippedArmor = id;
    this.state.armorShield = def.maxShield;
    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();
    return {
      ok: true,
      message: `🛡️ ${payNote || '获得'}并穿戴【${def.icon} ${def.name}】（护盾 ${def.maxShield}/${def.maxShield}，幸福度 +4%）！`,
    };
  }

  public repairEquippedArmor(payMode: 'cash' | 'plate' = 'cash'): { ok: boolean; message: string } {
    const def = ARMOR_MAP[this.state.equippedArmor];
    if (!def || def.maxShield <= 0) {
      return { ok: false, message: '当前未穿戴防暴护甲，无需维修护盾！' };
    }
    if (this.state.armorShield >= def.maxShield) {
      return { ok: false, message: `【${def.name}】护盾已满（${this.state.armorShield}/${def.maxShield}），无需维修！` };
    }

    if (payMode === 'plate') {
      if (this.getTotalItemCount('armor_plate') < 1) {
        return {
          ok: false,
          message: '库存不足！需要至少 1 块【装甲门加固钢板】才能免费满修护甲护盾',
        };
      }
      this.consumeItemAnywhere('armor_plate', 1);
      this.state.armorShield = def.maxShield;
      this.emit();
      return {
        ok: true,
        message: `🛡️ 消耗 1 块加固钢板完成补强，【${def.name}】护盾已充满至 ${def.maxShield}/${def.maxShield}！`,
      };
    }

    if (this.state.cash < def.repairPrice) {
      return {
        ok: false,
        message: `资金不足！现金维修需要 ¥${def.repairPrice}（也可用 1 块加固钢板免费满修）`,
      };
    }
    this.state.cash -= def.repairPrice;
    this.state.armorShield = def.maxShield;
    this.emit();
    return {
      ok: true,
      message: `🔧 花费 ¥${def.repairPrice} 检修完成，【${def.name}】护盾已充满至 ${def.maxShield}/${def.maxShield}！`,
    };
  }

  public buyAlarmPack(): { ok: boolean; message: string } {
    if (this.state.cash < ALARM_PACK_PRICE) {
      return {
        ok: false,
        message: `资金不足！购买发条闹钟 ${ALARM_PACK_QTY} 连包需要 ¥${ALARM_PACK_PRICE}`,
      };
    }

    this.state.cash -= ALARM_PACK_PRICE;
    const dep = this.depositItem('alarm_clock', ALARM_PACK_QTY, true, true);
    this.emit();

    const destNote =
      dep.toPorch > 0
        ? `（余 ${dep.toPorch} 个暂存 1F 玄关快递箱）`
        : dep.toCart > 0
          ? '（已装入推车/五金架）'
          : '（已存入五金架）';
    return {
      ok: true,
      message: `⏰ 花费 ¥${ALARM_PACK_PRICE} 购入【引怪发条闹钟 ×${ALARM_PACK_QTY}】${destNote}，当前可用 ×${this.getAlarmClockCount()}！`,
    };
  }

  public resolveZombieAttack(perfectBlock: boolean): {
    outcome: 'parry' | 'armor_blocked' | 'scraped';
    droppedItems: ItemId[];
    remainingShield: number;
    counterStunSec: number;
    aoeCounterRadius: number;
    message: string;
  } {
    if (perfectBlock) {
      this.state.mood = Math.min(100, this.state.mood + 2);
      this.emit();
      return {
        outcome: 'parry',
        droppedItems: [],
        remainingShield: this.state.armorShield,
        counterStunSec: 3.0,
        aoeCounterRadius: 2.4,
        message: '✨ 完美弹反！金色能量盾浪震晕周围丧尸 3 秒（0 护盾消耗 · 0 擦伤）！',
      };
    }

    if (this.state.armorShield > 0) {
      const armor = ARMOR_MAP[this.state.equippedArmor];
      this.state.armorShield = Math.max(0, this.state.armorShield - 1);
      this.emit();
      const counterStunSec = armor?.counterStunSec ?? 0.6;
      const aoeCounterRadius = armor?.aoeCounterRadius ?? 0;

      let message: string;
      if (this.state.armorShield === 0) {
        message = `🛡️ 【${armor.name}】挡下抓击并反震丧尸！护盾已耗尽（0/${armor.maxShield}），记得按 [G] 维修护盾！`;
      } else if (aoeCounterRadius > 0) {
        message = `⚡ 【${armor.name}】护盾吸伤并释放 ${aoeCounterRadius}m 电击反震！（剩余护盾 ${this.state.armorShield}/${armor.maxShield}）`;
      } else {
        message = `🛡️ 【${armor.name}】稳稳挡住丧尸扑抓！（剩余护盾 ${this.state.armorShield}/${armor.maxShield}）`;
      }

      return {
        outcome: 'armor_blocked',
        droppedItems: [],
        remainingShield: this.state.armorShield,
        counterStunSec,
        aoeCounterRadius,
        message,
      };
    }

    // No shield left: mild scrape (-18% speed) + pop 1-2 tail cart items as glowing recoverable drops!
    this.state.scraped = true;
    const droppedItems: ItemId[] = [];
    const totalInCart = this.getCartCount();
    const targetDropCount = totalInCart <= 0 ? 0 : totalInCart >= 4 ? 2 : 1;
    const cartEntries = Object.entries(this.state.cart).filter(([, qty]) => (qty ?? 0) > 0);

    for (let i = cartEntries.length - 1; i >= 0 && droppedItems.length < targetDropCount; i--) {
      const itemId = cartEntries[i][0] as ItemId;
      while ((this.state.cart[itemId] ?? 0) > 0 && droppedItems.length < targetDropCount) {
        this.state.cart[itemId]! -= 1;
        if (this.state.cart[itemId]! <= 0) delete this.state.cart[itemId];
        droppedItems.push(itemId);
      }
    }

    this.emit();

    const dropText =
      droppedItems.length > 0
        ? `推车尾部颠落【${droppedItems.map((id) => ITEM_MAP[id]?.name ?? id).join('、')}】在脚边（靠近可 100% 捡回），`
        : '';
    return {
      outcome: 'scraped',
      droppedItems,
      remainingShield: 0,
      counterStunSec: 0,
      aoeCounterRadius: 0,
      message: `🩹 轻微擦伤（移速略降 -18%），${dropText}回安全屋 1F 医药柜处理即可痊愈！`,
    };
  }

  public recoverDroppedItem(itemId: ItemId): boolean {
    const itemDef = ITEM_MAP[itemId];
    if (!itemDef) return false;

    const cartFree = Math.max(0, this.state.cartCapacity - this.getCartCount());
    if (cartFree > 0) {
      this.state.cart[itemId] = (this.state.cart[itemId] ?? 0) + 1;
      this.markDiscovered(itemId);
      this.emit();
      return true;
    }

    // Cart is full: safely route into matching container or 1F porch overflow crate so nothing is ever lost!
    this.depositItem(itemId, 1, true, true);
    this.emit();
    return true;
  }

  public recordZombieDefeated(): { bonusCash: number; bonusItem?: ItemId; message: string } {
    this.state.zombiesDefeatedTotal += 1;
    const bonusCash = 40 + Math.floor(Math.random() * 41); // ¥40 ~ ¥80
    this.state.cash += bonusCash;

    let bonusItem: ItemId | undefined;
    if (this.state.zombiesDefeatedTotal % 3 === 0 || Math.random() < 0.25) {
      bonusItem = ZOMBIE_DROP_POOL[Math.floor(Math.random() * ZOMBIE_DROP_POOL.length)];
      this.depositItem(bonusItem, 1, true, true);
    }

    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();

    const message = bonusItem
      ? `💥 放倒游荡丧尸（累计 ${this.state.zombiesDefeatedTotal} 只）！拾获零钱 +¥${bonusCash} & 【${ITEM_MAP[bonusItem].name} ×1】！`
      : `💥 放倒游荡丧尸（累计 ${this.state.zombiesDefeatedTotal} 只）！拾获零钱 +¥${bonusCash}（可在装备铺置办武器防装）！`;
    return { bonusCash, bonusItem, message };
  }

  public treatScrapeAtMedCabinet(): { ok: boolean; usedItem?: ItemId; message: string } {
    if (!this.state.scraped) {
      return { ok: false, message: '当前状态神清气爽，没有任何擦伤需要处理！' };
    }

    const picked = MED_TREATMENT_ORDER.find((id) => this.getTotalItemCount(id) >= 1);
    if (!picked) {
      return {
        ok: false,
        message: '医药柜与推车暂无疗伤医用物资！快去商业街【💊 24H 仁心大药房】搜集消毒喷雾、维C、急救箱或后仓消炎药吧！',
      };
    }

    this.consumeItemAnywhere(picked, 1);
    this.state.scraped = false;
    const moodGain = picked === 'antibiotics' || picked === 'medkit' ? 10 : 6;
    this.state.mood = Math.min(100, this.state.mood + moodGain);
    this.emit();

    const itemName = ITEM_MAP[picked].name;
    const message =
      moodGain >= 10
        ? `🩺 使用【${itemName}】专业消毒包扎！轻度擦伤瞬间痊愈，安心满满（幸福度 +${moodGain}%）！`
        : `🩹 使用【${itemName}】处理好轻度擦伤！移速恢复如初（幸福度 +${moodGain}%）！`;
    return { ok: true, usedItem: picked, message };
  }

  // ==================== WALKABLE ROOFTOP: SOLAR, RAIN, CONSERVATORY & SNIPER PERCH ====================

  public getRooftopStatus(): RooftopStatus {
    const weather = this.getWeatherVisualMode();
    const isBlizzard = weather === 'blizzard';
    const isAcidRain = weather === 'acid_rain';
    const solarSnowBlocked = isBlizzard && !this.state.rooftopSolarCleanedToday;
    const solarBonusPowerDays = isBlizzard
      ? this.state.rooftopSolarCleanedToday
        ? 2.5
        : 0.5
      : this.state.rooftopSolarCleanedToday
        ? 3.0
        : 1.5;

    const acidRainProtected = this.state.rooftopRainCoverClosed;
    let rainBonusWaterDays: number;
    if (isAcidRain && !this.state.rooftopRainCoverClosed) {
      rainBonusWaterDays = 1.0;
    } else if (this.state.rooftopRainHarvestedToday) {
      rainBonusWaterDays = 2.5;
    } else if (this.state.rooftopRainBufferJugs >= 2) {
      rainBonusWaterDays = 2.0;
    } else if (this.state.rooftopRainBufferJugs >= 1) {
      rainBonusWaterDays = 1.5;
    } else {
      rainBonusWaterDays = 1.0;
    }

    const conservatorySlots = this.state.rooftopConservatory.map((slot) => ({ ...slot }));
    let conservatoryReadyCount = 0;
    let tendedCount = 0;
    for (const slot of conservatorySlots) {
      if (slot.stage === 'ready') {
        conservatoryReadyCount += 1;
        tendedCount += 1;
      } else if (slot.wateredToday) {
        tendedCount += 1;
      }
    }
    const conservatoryCozyBonus = 4 + Math.min(8, tendedCount * 2);

    const rifleDef = SNIPER_RIFLE_MAP[this.state.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    return {
      solarCleanedToday: this.state.rooftopSolarCleanedToday,
      solarBonusPowerDays,
      solarSnowBlocked,
      rainCoverClosed: this.state.rooftopRainCoverClosed,
      rainHarvestedToday: this.state.rooftopRainHarvestedToday,
      rainBufferJugs: this.state.rooftopRainBufferJugs,
      rainBonusWaterDays,
      acidRainProtected,
      conservatorySlots,
      conservatoryReadyCount,
      conservatoryCozyBonus,
      sniperRifleId: rifleDef.id,
      ownedSniperRifles: [...this.state.ownedSniperRifles],
      sniperMag: this.state.sniperMag,
      sniperMagMax: rifleDef.magSize,
      sniperReserveAmmo: this.state.sniperReserveAmmo,
      ammoCrateClaimedToday: this.state.rooftopAmmoCrateClaimedToday,
      totalSnipeKills: this.state.sniperKillsTotal,
      totalHeadshots: this.state.sniperHeadshotsTotal,
      totalRaidersRepelled: this.state.sniperRaidersRepelledTotal,
    };
  }

  public maintainRooftopSolar(): { ok: boolean; message: string; powerBonus: number } {
    if (this.state.rooftopSolarCleanedToday) {
      const currentBonus = this.getRooftopStatus().solarBonusPowerDays;
      return {
        ok: false,
        powerBonus: currentBonus,
        message: `☀️ 今日已完成天台太阳能板清理与追光校准，当前正满载输出 +${currentBonus} 天电力！`,
      };
    }

    const wasSnowBlocked = this.getWeatherVisualMode() === 'blizzard';
    this.state.rooftopSolarCleanedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 3);
    const status = this.getRooftopStatus();
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'solar' });

    const message = wasSnowBlocked
      ? `❄️ 铲净天台太阳能阵列积雪并重新校准倾角！光伏出力从 0.5 天飙升至 +${status.solarBonusPowerDays} 天电力（幸福度 +3%）！`
      : `☀️ 完成天台太阳能阵列除尘与向阳追光校准！全屋电力加成提升至 +${status.solarBonusPowerDays} 天（幸福度 +3%）！`;
    return {
      ok: true,
      powerBonus: status.solarBonusPowerDays,
      message,
    };
  }

  public toggleRooftopRainCover(): { ok: boolean; closed: boolean; message: string } {
    this.state.rooftopRainCoverClosed = !this.state.rooftopRainCoverClosed;
    const closed = this.state.rooftopRainCoverClosed;
    const isAcidRain = this.getWeatherVisualMode() === 'acid_rain';
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'rain_valve' });

    const message = closed
      ? isAcidRain
        ? '🛡️ 已关闭天台雨水收集塔【防酸雨过滤顶盖】！酸雨隔绝完毕，夜间可安全滤集 1 桶纯净水！'
        : '🛡️ 已合上天台雨水收集塔【防酸雨过滤顶盖】！酸雨季来临时可保护蓄水塔免受污染！'
      : isAcidRain
        ? '⚠️ 已打开天台雨水塔顶盖！当前正值酸雨天气，请关闭防酸雨顶盖以保护蓄水洁净！'
        : '🌧️ 已开启天台雨水收集塔宽口漏斗！换日将全速承接山顶清冽雨水！';
    return { ok: true, closed, message };
  }

  public harvestRooftopRain(): { ok: boolean; message: string; addedJugs: number } {
    if (this.state.rooftopRainHarvestedToday) {
      return {
        ok: false,
        addedJugs: 0,
        message: '💧 今日已将天台高空蓄水塔净水导流至 B1 水电机房，等换日重新蓄水吧！',
      };
    }
    if (this.state.rooftopRainBufferJugs <= 0) {
      return {
        ok: false,
        addedJugs: 0,
        message: '🌧️ 天台雨水收集塔目前暂无蓄水余量，换日后再来放水入库吧！',
      };
    }
    if (this.getWeatherVisualMode() === 'acid_rain' && !this.state.rooftopRainCoverClosed) {
      return {
        ok: false,
        addedJugs: 0,
        message: '☣️ 当前正值酸雨且防酸雨顶盖未关闭！请先切换关闭【防酸雨过滤顶盖】净化后再导流取水！',
      };
    }

    const jugsToDrain = this.state.rooftopRainBufferJugs;
    const dep = this.depositItem('water_jug', jugsToDrain, true, true);
    const toWater = dep.transfers.reduce((sum, t) => sum + t.count, 0);
    const addedJugs = toWater + dep.toCart + dep.toPorch;

    this.state.rooftopRainBufferJugs = 0;
    this.state.rooftopRainHarvestedToday = true;
    this.state.mood = Math.min(100, this.state.mood + 3);
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'rain_collect' });

    const destText =
      dep.toPorch > 0
        ? `B1 净水库与推车已满，余 ${dep.toPorch} 桶暂存 1F 玄关箱`
        : dep.toCart > 0 && toWater > 0
          ? `已导流 ${toWater} 桶入 B1 净水库、${dep.toCart} 桶装入推车`
          : dep.toCart > 0
            ? 'B1 净水库已满，已顺手装入随身推车'
            : '已沿铜管直灌入 B1 水电机房净水区';

    return {
      ok: true,
      addedJugs,
      message: `💧 天台高空雨水塔放水成功！收获【5L大桶纯净水 ×${addedJugs}】（${destText}，净水加成升至 +2.5 天 · 幸福度 +3%）！`,
    };
  }

  public tendRooftopConservatory(): {
    ok: boolean;
    message: string;
    harvested: number;
    watered: number;
    rewards: string[];
  } {
    const speciesRewardMap: Record<RooftopPotSlot['species'], ItemId> = {
      alpine_berry: 'fresh_strawberry',
      rosemary: 'hydro_veggies',
      mint: 'hydro_veggies',
      aloe: 'vitamin_pack',
    };

    let harvested = 0;
    let watered = 0;
    const rewards: string[] = [];

    for (const slot of this.state.rooftopConservatory) {
      if (slot.stage === 'ready') {
        const rewardItemId = speciesRewardMap[slot.species];
        this.depositItem(rewardItemId, 1, true, true);
        this.state.estatePantry.greenhouseFresh += 1;
        rewards.push(`${slot.icon}${ITEM_MAP[rewardItemId]?.name ?? rewardItemId}×1`);
        slot.stage = 'growing';
        slot.wateredToday = true;
        harvested += 1;
      } else if (!slot.wateredToday) {
        slot.wateredToday = true;
        watered += 1;
      }
    }

    if (harvested === 0 && watered === 0) {
      return {
        ok: false,
        harvested: 0,
        watered: 0,
        rewards: [],
        message: '🪴 天台玻璃盆栽室的 4 盆高山植物今天都已照料浇透啦，明天换日就能迎来新一轮丰收！',
      };
    }

    this.state.mood = Math.min(100, this.state.mood + 4);
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'conservatory' });

    const parts: string[] = [];
    if (harvested > 0) {
      parts.push(`采摘 ${harvested} 盆成熟花果（${rewards.join('、')} · 庄园温室食材 +${harvested}）`);
    }
    if (watered > 0) {
      parts.push(`浇灌 ${watered} 盆成长中高山植物`);
    }
    return {
      ok: true,
      harvested,
      watered,
      rewards,
      message: `🪴 天台玻璃盆栽室打理完毕！${parts.join('，并')}（天台温馨度提升 · 幸福度 +4%）！`,
    };
  }

  public claimRooftopAmmoCrate(): { ok: boolean; message: string; added: number } {
    if (this.state.rooftopAmmoCrateClaimedToday) {
      return {
        ok: false,
        added: 0,
        message: '📦 今日已在天台弹药箱领取过免费狙击补给啦，明天换日将自动补满！',
      };
    }

    const added = 10;
    this.state.rooftopAmmoCrateClaimedToday = true;
    this.state.sniperReserveAmmo += added;
    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'ammo' });

    return {
      ok: true,
      added,
      message: `📦 打开天台战术弹药箱！免费补给狙击备弹 +${added} 发（当前备弹 ${this.state.sniperReserveAmmo} 发 · 幸福度 +2%）！`,
    };
  }

  public buyOrEquipSniperRifle(
    rifleId: SniperRifleId,
    mode: 'cash' | 'barter' = 'cash'
  ): { ok: boolean; message: string } {
    const def = SNIPER_RIFLE_MAP[rifleId];
    if (!def) {
      return { ok: false, message: '未找到该狙击步枪配置' };
    }

    if (this.state.ownedSniperRifles.includes(rifleId)) {
      if (this.state.sniperRifleId === rifleId) {
        return {
          ok: true,
          message: `当前已装备【${def.name}】（弹匣 ${this.state.sniperMag}/${def.magSize} · 备弹 ${this.state.sniperReserveAmmo}）`,
        };
      }
      if (this.state.sniperMag > def.magSize) {
        this.state.sniperReserveAmmo += this.state.sniperMag - def.magSize;
        this.state.sniperMag = def.magSize;
      }
      this.state.sniperRifleId = rifleId;
      this.emit();
      gameEvents.emit('rooftop-changed', { action: 'rifle' });
      return {
        ok: true,
        message: `🎯 已切换天台狙击步枪为【${def.name}】（弹匣 ${this.state.sniperMag}/${def.magSize} · 爆头伤害 ${def.headDamage}）！`,
      };
    }

    let payNote = '';
    if (def.cashCost > 0 || def.barterCost > 0) {
      if (mode === 'barter') {
        const res = this.consumeBarterUnits(def.barterCost);
        if (!res.ok) {
          return {
            ok: false,
            message: `以物易物库存不足！需要 ${def.barterCost} 份【泡面 / 可乐 / 卷纸】（当前 ${this.getBarterPoolCount()} 份）`,
          };
        }
        payNote = `以 ${res.paidLabel} 换得`;
      } else {
        if (this.state.cash < def.cashCost) {
          return {
            ok: false,
            message: `资金不足！购置【${def.name}】需要 ¥${def.cashCost.toLocaleString('zh-CN')}（可改用以物易物或天台狙击赚赏金）`,
          };
        }
        this.state.cash -= def.cashCost;
        payNote = `花费 ¥${def.cashCost.toLocaleString('zh-CN')} 购得`;
      }
    }

    this.state.ownedSniperRifles.push(rifleId);
    this.state.sniperRifleId = rifleId;
    this.state.sniperMag = def.magSize;
    this.state.mood = Math.min(100, this.state.mood + 5);
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'rifle' });

    return {
      ok: true,
      message: `🎯 ${payNote || '解锁'}并装备【${def.name}】！已装满 ${def.magSize} 发新弹匣（爆头伤害 ${def.headDamage} · 幸福度 +5%）！`,
    };
  }

  public buySniperAmmoPack(): { ok: boolean; message: string } {
    if (this.state.cash < SNIPER_AMMO_PACK_COST) {
      return {
        ok: false,
        message: `资金不足！购买【狙击弹匣 ×${SNIPER_AMMO_PACK_COUNT}】需要 ¥${SNIPER_AMMO_PACK_COST}（天台弹药箱每日可免费领 10 发）`,
      };
    }

    this.state.cash -= SNIPER_AMMO_PACK_COST;
    this.state.sniperReserveAmmo += SNIPER_AMMO_PACK_COUNT;
    this.emit();
    gameEvents.emit('rooftop-changed', { action: 'ammo' });

    return {
      ok: true,
      message: `🎯 花费 ¥${SNIPER_AMMO_PACK_COST} 购入【狙击弹匣 ×${SNIPER_AMMO_PACK_COUNT}】，当前狙击备弹 ${this.state.sniperReserveAmmo} 发！`,
    };
  }

  public consumeSniperRound(): { ok: boolean; mag: number; reserve: number; needsReload: boolean } {
    if (this.state.sniperMag <= 0) {
      return {
        ok: false,
        mag: 0,
        reserve: this.state.sniperReserveAmmo,
        needsReload: true,
      };
    }

    this.state.sniperMag -= 1;
    this.emit();
    return {
      ok: true,
      mag: this.state.sniperMag,
      reserve: this.state.sniperReserveAmmo,
      needsReload: this.state.sniperMag <= 0,
    };
  }

  public reloadSniperMag(): { loaded: number; mag: number; reserve: number } {
    const rifleDef = SNIPER_RIFLE_MAP[this.state.sniperRifleId] ?? SNIPER_RIFLE_MAP.air_hunter;
    const need = Math.max(0, rifleDef.magSize - this.state.sniperMag);
    const loaded = Math.min(need, this.state.sniperReserveAmmo);

    if (loaded > 0) {
      this.state.sniperMag += loaded;
      this.state.sniperReserveAmmo -= loaded;
      this.emit();
    }

    return {
      loaded,
      mag: this.state.sniperMag,
      reserve: this.state.sniperReserveAmmo,
    };
  }

  public recordSniperKill(
    kind: SniperEnemyKind,
    headshot: boolean
  ): { cash: number; lootId?: ItemId; lootName?: string; message: string } {
    const cash =
      kind === 'raider_elite'
        ? 180 + (headshot ? 70 : 0)
        : kind === 'raider'
          ? 95 + (headshot ? 45 : 0)
          : 45 + (headshot ? 25 : 0);

    this.state.cash += cash;
    this.state.sniperKillsTotal += 1;
    if (headshot) {
      this.state.sniperHeadshotsTotal += 1;
    }
    if (kind === 'raider' || kind === 'raider_elite') {
      this.state.sniperRaidersRepelledTotal += 1;
    }

    const rareLootPool: ItemId[] = ['decor_materials', 'medkit', 'battery_pack', 'hotpot_base'];
    let lootId: ItemId | undefined;
    let lootName: string | undefined;
    let bonusAmmo = 0;

    if (kind === 'raider_elite') {
      lootId = rareLootPool[Math.floor(Math.random() * rareLootPool.length)];
      this.depositItem(lootId, 1, true, true);
      lootName = ITEM_MAP[lootId]?.name ?? lootId;
      bonusAmmo = 2;
      this.state.sniperReserveAmmo += bonusAmmo;
    } else if (kind === 'raider') {
      if (Math.random() < 0.75) {
        lootId = rareLootPool[Math.floor(Math.random() * rareLootPool.length)];
        this.depositItem(lootId, 1, true, true);
        lootName = ITEM_MAP[lootId]?.name ?? lootId;
      } else {
        bonusAmmo = 2;
        this.state.sniperReserveAmmo += bonusAmmo;
        lootName = '狙击备弹 ×2';
      }
    } else if (headshot) {
      const roll = Math.random();
      if (roll < 0.35) {
        lootId = rareLootPool[Math.floor(Math.random() * rareLootPool.length)];
        this.depositItem(lootId, 1, true, true);
        lootName = ITEM_MAP[lootId]?.name ?? lootId;
      } else if (roll < 0.75) {
        bonusAmmo = 2;
        this.state.sniperReserveAmmo += bonusAmmo;
        lootName = '狙击备弹 ×2';
      }
    }

    this.state.mood = Math.min(100, this.state.mood + 2);
    this.emit();
    gameEvents.emit('sniper-kill', { kind, headshot, cash, lootName });

    const targetLabel =
      kind === 'raider_elite' ? '重装掠夺者精英' : kind === 'raider' ? '武装掠夺者' : '山坡游荡丧尸';
    const shotPrefix = headshot ? '🎯 精准爆头击倒' : '💥 远距狙倒';
    const lootBits: string[] = [];
    if (lootId) lootBits.push(`缴获【${ITEM_MAP[lootId].name} ×1】`);
    if (bonusAmmo > 0) lootBits.push(`备弹 +${bonusAmmo}`);
    const lootSuffix = lootBits.length > 0 ? ` · ${lootBits.join(' + ')}` : '';
    const message = `${shotPrefix}${targetLabel}！+¥${cash}${lootSuffix}（幸福度 +2%）`;

    return { cash, lootId, lootName, message };
  }

  public damageDoorByRaider(amount: number): { doorIntegrity: number } {
    const dmg = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
    if (dmg > 0 && this.state.phase === 'apocalypse' && this.state.doorIntegrity > 15) {
      this.state.doorIntegrity = Math.max(15, this.state.doorIntegrity - dmg);
      this.emit();
    }
    return { doorIntegrity: this.state.doorIntegrity };
  }

  private finalizeSpringCycleForDawn(prevSpring: SpringWaterStatus, springFilledJugs: number): string {
    this.state.springSluiceMaintainedToday = false;
    this.state.b1FilterFlushedToday = false;
    this.state.dogFishDigDoneToday = false;
    this.state.pondDriftClaimedToday = false;

    const newWeather = this.getWeatherVisualMode();

    // Apply dawn watering (rain waters all; open mountain spring applies morning dew up to autoWaterPlots / autoWaterGardens)
    let dewPlots = 0;
    for (const plot of this.state.farmPlots) {
      if (!plot.cropId || plot.stage === 0) continue;
      if (newWeather === 'rain_calm') {
        plot.wateredToday = true;
      } else if (plot.stage < 3 && prevSpring.sluiceOpen && dewPlots < prevSpring.autoWaterPlots) {
        plot.wateredToday = true;
        dewPlots++;
      }
    }

    let dewGardens = 0;
    for (const slot of this.state.gardenSlots) {
      if (!slot.speciesId || slot.stage === 0) continue;
      const sp = GARDEN_SPECIES_MAP[slot.speciesId];
      if (newWeather === 'rain_calm' || sp?.droughtResilient) {
        slot.wateredToday = true;
      } else if (slot.stage < 3 && prevSpring.sluiceOpen && dewGardens < prevSpring.autoWaterGardens) {
        slot.wateredToday = true;
        dewGardens++;
      }
    }

    // Respawn waterfall drift bottle/crate when mountain spring sluice is open
    // 100% in rain_calm / acid_rain / blizzard / blood_moon, 70% in clear_pre / drought / blackout
    if (this.state.springSluiceOpen) {
      const guaranteedDrift =
        newWeather === 'rain_calm' ||
        newWeather === 'acid_rain' ||
        newWeather === 'blizzard' ||
        newWeather === 'blood_moon';
      const chance = guaranteedDrift ? 1.0 : 0.7;
      if (Math.random() < chance) {
        const crateChance = guaranteedDrift || prevSpring.maintainedToday ? 0.45 : 0.32;
        this.state.pondDriftKind = Math.random() < crateChance ? 'crate' : 'bottle';
      } else {
        this.state.pondDriftKind = null;
      }
    } else {
      this.state.pondDriftKind = null;
    }

    return this.buildEstateDawnNote(newWeather, springFilledJugs, dewPlots, dewGardens);
  }

  private buildEstateDawnNote(
    nextWeather: WeatherVisualMode,
    springFilledJugs = 0,
    dewPlots = 0,
    dewGardens = 0
  ): string {
    const farm = this.getFarmSummary();
    const garden = this.getGardenSummary();
    const parts: string[] = [];
    if (farm.ripeCount > 0) parts.push(`前院 ${farm.ripeCount} 块菜地已成熟可摘`);
    if (garden.bloomingCount > 0) parts.push(`后院 ${garden.bloomingCount} 盆花卉盛放(+${garden.cozyBonus}温馨)`);
    if (springFilledJugs > 0) parts.push(`山泉自动灌满 B1 净水 ×${springFilledJugs} 桶`);
    if (nextWeather === 'rain_calm' && (farm.plantedCount > 0 || garden.plantedCount > 0)) {
      parts.push('晨雨已为庄园自动浇水');
    } else if (dewPlots > 0 || dewGardens > 0) {
      const dewBits: string[] = [];
      if (dewPlots > 0) dewBits.push(`${dewPlots} 块菜地`);
      if (dewGardens > 0) dewBits.push(`${dewGardens} 盆花木`);
      parts.push(`山泉晨露已自灌${dewBits.join('与')}`);
    }
    if (this.state.pondDriftKind) {
      parts.push(
        this.state.pondDriftKind === 'crate'
          ? '后院池面漂来防水补给箱可打捞'
          : '后院池面漂来山泉漂流瓶可打捞'
      );
    }
    const rooftop = this.getRooftopStatus();
    if (rooftop.rainBufferJugs > 0) {
      parts.push(`天台雨水塔已蓄 ${rooftop.rainBufferJugs} 桶净水`);
    }
    if (rooftop.conservatoryReadyCount > 0) {
      parts.push(`天台盆栽室 ${rooftop.conservatoryReadyCount} 盆已成熟可摘`);
    }
    return parts.length > 0 ? ` 🌿 庄园晨报：${parts.join('，')}！` : '';
  }

  public advanceDay(): DayAdvancePayload {
    const prevWeather = this.getWeatherVisualMode();
    const dogGuardActive = this.state.dogFedToday;
    const prevSpring = this.getSpringWaterStatus();
    const prevRainCoverClosed = this.state.rooftopRainCoverClosed;

    if (this.state.day < -1) {
      this.state.day += 1;
    } else if (this.state.day === -1) {
      this.state.day = 1;
      this.state.phase = 'apocalypse';
    } else {
      this.state.day += 1;
    }

    if (this.state.expeditionBuff && this.state.day > this.state.expeditionBuff.expiresAfterDay) {
      this.state.expeditionBuff = null;
    }

    this.state.hotpotToday = false;
    this.state.pettedToday = false;
    this.state.harvestedToday = false;
    this.state.bathedToday = false;
    this.state.radioUsedToday = false;
    this.state.peepholeUsedToday = false;
    this.state.claimedBlueprintsToday = {};
    this.state.shopShelfStocksToday = {};
    this.state.claimedStashesToday = {};
    this.state.unlockedSideDoorsToday = {};
    this.state.flippedBreakersToday = {};
    this.state.exploredZonesToday = {};
    this.state.clinicUsedToday = false;
    this.state.dogPettedToday = false;
    this.state.dogFedToday = false;
    this.state.pondFishesCaughtToday = 0;
    this.state.radioClueScannedToday = false;
    this.state.watchtowerClueScannedToday = false;
    this.state.rooftopSolarCleanedToday = false;
    this.state.rooftopRainHarvestedToday = false;
    this.state.rooftopAmmoCrateClaimedToday = false;
    this.decorInteractedToday.clear();

    // Rooftop Rainwater Cistern overnight accumulation (0..3 jugs)
    const rooftopRainGain =
      prevWeather === 'rain_calm' || prevWeather === 'blizzard'
        ? 2
        : prevWeather === 'acid_rain'
          ? prevRainCoverClosed
            ? 1
            : 0
          : 1;
    this.state.rooftopRainBufferJugs = Math.min(3, this.state.rooftopRainBufferJugs + rooftopRainGain);

    // Rooftop Conservatory overnight pot progression
    for (const slot of this.state.rooftopConservatory) {
      if (slot.stage === 'growing' && (slot.wateredToday || prevWeather === 'rain_calm')) {
        slot.stage = 'ready';
      }
      slot.wateredToday = false;
    }

    // Mountain Spring overnight auto-fill into B1 water_1 (+1 jug if open, +2 if maintained) when space permits
    let springFilledJugs = 0;
    if (prevSpring.dailyWaterJugFill > 0) {
      const waterDef = CONTAINER_MAP.water_1;
      if (waterDef) {
        const free = Math.max(0, waterDef.capacity - this.getContainerCount('water_1'));
        const add = Math.min(prevSpring.dailyWaterJugFill, free);
        if (add > 0) {
          this.state.containers.water_1.water_jug = (this.state.containers.water_1.water_jug ?? 0) + add;
          this.markDiscovered('water_jug');
          springFilledJugs = add;
        }
      }
    }

    this.advanceFarmPlotsOnNewDay(prevWeather, prevSpring);
    this.advanceGardenSlotsOnNewDay(prevWeather, prevSpring);

    // Move pending online orders to porch boxes (only pre-apocalypse or final morning of Day 1!)
    const deliveredCount = this.state.pendingTomorrowBoxes.length;
    if (deliveredCount > 0) {
      this.state.porchBoxes.push(...this.state.pendingTomorrowBoxes);
      this.state.pendingTomorrowBoxes = [];
    }

    // Pre-apocalypse days (-2, -1)
    if (this.state.day === -2) {
      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: -2,
        phase: 'pre',
        headline: 'Day -2 · 城市传言四起，快递大箱已堆满门口',
        description:
          (deliveredCount > 0
            ? `昨日网购的 ${deliveredCount} 个大宗快递箱已送到门口！快拆箱一键飞入冰柜和货架，再去商业街扫一轮吧！`
            : '商业街开始出现抢购风潮，趁现在货源充足，推购物车去超市、药房、五金店多囤点肥牛、口罩和太阳能板！') +
          estateDawnNote,
        deliveredCount,
        activeDisaster: null,
        forecastDisaster: null,
        settlement: null,
      };
    }

    if (this.state.day === -1) {
      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: -1,
        phase: 'pre',
        headline: 'Day -1 · 末日前最后 24 小时！终极扫货冲刺',
        description:
          '天空逐渐阴沉，明天全城就将断网封控。把剩下资金全部花光，用手机变卖闲置把大冰柜、医药柜和五金架塞到爆仓！' +
          estateDawnNote,
        deliveredCount,
        activeDisaster: null,
        forecastDisaster: null,
        settlement: null,
      };
    }

    const weather = this.state.weather;

    // Day 1: Apocalypse arrival + immediate Day-2 Blizzard forecast!
    if (this.state.day === 1) {
      if (this.state.doorIntegrity > 72) {
        const wear = dogGuardActive ? 2 : 4;
        this.state.doorIntegrity = Math.max(72, this.state.doorIntegrity - wear);
      }
      const metrics = this.getMetrics();
      if (metrics.powerDays <= 0) {
        this.state.mood = Math.max(55, this.state.mood - 4);
      } else {
        this.state.mood = Math.min(100, this.state.mood + 2);
      }

      const firstForecast = DISASTER_ORDER[0];
      weather.activeDisaster = null;
      weather.daysRemaining = 0;
      weather.disasterCycleIndex = 0;
      weather.forecastDisaster = firstForecast;
      weather.lastSettlement = null;

      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: 1,
        phase: 'apocalypse',
        headline: 'Day 1 · 末日降临！明日极寒暴雪气象预警',
        description: `防盗门外冷雨倾盆、商业街已切换为破败“零元购”态！气象电台同步发出预警：明日【${DISASTER_MAP[firstForecast].icon} ${DISASTER_MAP[firstForecast].name}】将至，今天抓紧补齐电力与火锅食材，宅家涮锅撸猫压压惊吧！${estateDawnNote}`,
        deliveredCount,
        activeDisaster: null,
        forecastDisaster: firstForecast,
        settlement: null,
      };
    }

    // ==================== APOCALYPSE DAY 2+ DISASTER CADENCE ====================
    // Case A: Active disaster continues (daysRemaining > 1)
    if (weather.activeDisaster && weather.daysRemaining > 1) {
      const activeId = weather.activeDisaster;
      const def = DISASTER_MAP[activeId];
      weather.daysRemaining -= 1;
      weather.lastSettlement = null;

      if (activeId === 'blood_moon') {
        if (this.state.doorIntegrity > 50) {
          const wear = dogGuardActive ? 4 : 8;
          this.state.doorIntegrity = Math.max(50, this.state.doorIntegrity - wear);
        }
      } else if (this.state.doorIntegrity > 72) {
        const wear = dogGuardActive ? 1 : 2;
        this.state.doorIntegrity = Math.max(72, this.state.doorIntegrity - wear);
      }
      const metrics = this.getMetrics();
      if (metrics.powerDays <= 0) {
        this.state.mood = Math.max(55, this.state.mood - 3);
      } else {
        this.state.mood = Math.min(100, this.state.mood + 2);
      }

      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: this.state.day,
        phase: 'apocalypse',
        headline: `Day ${this.state.day} · ${def.icon} ${def.name}持续中（剩余 ${weather.daysRemaining} 天）`,
        description: `${def.activeDesc}${estateDawnNote}`,
        deliveredCount,
        activeDisaster: activeId,
        forecastDisaster: null,
        settlement: null,
      };
    }

    // Case B: Active disaster finishes -> SETTLE DISASTER & schedule next forecast after 1 peaceful day!
    if (weather.activeDisaster && weather.daysRemaining <= 1) {
      const activeId = weather.activeDisaster;
      const def = DISASTER_MAP[activeId];
      const { ready } = this.evaluateDisasterReadiness(activeId);

      weather.activeDisaster = null;
      weather.daysRemaining = 0;

      let settlement: DisasterSettlement;
      if (ready) {
        const newlyEarnedBadge = !weather.survivedDisasters.includes(activeId);
        if (newlyEarnedBadge) {
          weather.survivedDisasters.push(activeId);
        }

        const rewardParts: string[] = [];
        if (!this.state.unlockedDecorations.includes(def.rewardDecorId)) {
          this.state.unlockedDecorations.push(def.rewardDecorId);
          const decorName = DECORATION_MAP[def.rewardDecorId]?.name ?? def.rewardDecorId;
          rewardParts.push(`免费解锁限定装饰【${decorName}】`);
        } else {
          const itemLabels: string[] = [];
          let fallbackToPorch = 0;
          for (const [rawId, rawQty] of Object.entries(def.fallbackRewardItems)) {
            const qty = rawQty ?? 0;
            if (qty <= 0) continue;
            const itemId = rawId as ItemId;
            const dep = this.depositItem(itemId, qty, true, true);
            fallbackToPorch += dep.toPorch;
            itemLabels.push(`${ITEM_MAP[itemId]?.name ?? itemId}×${qty}`);
          }
          if (itemLabels.length > 0) {
            rewardParts.push(
              fallbackToPorch > 0
                ? `满仓奖励【${itemLabels.join(' + ')}】（货架已满，${fallbackToPorch} 件暂存玄关快递箱）`
                : `满仓奖励【${itemLabels.join(' + ')}】`
            );
          }
        }

        if (activeId === 'blood_moon') {
          this.state.porchBoxes.push({
            id: `blood-moon-loot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: '🎁 尸潮退去遗落补给箱',
            items: { beef_rolls: 2, iced_cola: 2, armor_plate: 1, decor_materials: 1 },
          });
          rewardParts.push('玄关新增【🎁 尸潮退去遗落补给箱】');
        }

        this.state.mood = Math.min(100, this.state.mood + 10);
        rewardParts.push('幸福度 +10%');

        settlement = {
          disasterId: activeId,
          passed: true,
          headline: def.passedHeadline,
          summary: def.passedStory,
          rewardText: rewardParts.join(' · '),
          newlyEarnedBadge,
        };
      } else {
        this.state.mood = Math.max(55, this.state.mood - 3);
        settlement = {
          disasterId: activeId,
          passed: false,
          headline: `${def.icon} ${def.name}已过境 · 满仓物资完好无损`,
          summary: def.fallbackStory,
          rewardText: '安全屋货架零损失，补齐对应物资下次即可赢取满仓勋章与限定家具！',
          newlyEarnedBadge: false,
        };
      }

      weather.disasterCycleIndex = (weather.disasterCycleIndex + 1) % DISASTER_ORDER.length;
      const nextForecast = DISASTER_ORDER[weather.disasterCycleIndex];
      const nextDef = DISASTER_MAP[nextForecast];
      weather.forecastDisaster = nextForecast;
      weather.lastSettlement = settlement;

      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: this.state.day,
        phase: 'apocalypse',
        headline: `Day ${this.state.day} · ${settlement.headline}`,
        description: `${settlement.summary} 明日预警：${nextDef.icon} ${nextDef.name}，今天趁平稳去商业街补齐储备吧！${estateDawnNote}`,
        deliveredCount,
        activeDisaster: null,
        forecastDisaster: nextForecast,
        settlement,
      };
    }

    // Case C: Forecasted disaster erupts today!
    if (weather.forecastDisaster) {
      const id = weather.forecastDisaster;
      const def = DISASTER_MAP[id];
      weather.activeDisaster = id;
      weather.daysRemaining = def.durationDays;
      weather.forecastDisaster = null;
      weather.lastSettlement = null;

      const metrics = this.getMetrics();
      if (id === 'blackout' && metrics.powerDays >= 4) {
        this.state.mood = Math.min(100, this.state.mood + 6);
      } else if (id === 'blood_moon') {
        if (this.state.doorIntegrity > 50) {
          const wear = dogGuardActive ? 4 : 8;
          this.state.doorIntegrity = Math.max(50, this.state.doorIntegrity - wear);
        }
      } else if (metrics.powerDays <= 0) {
        this.state.mood = Math.max(55, this.state.mood - 3);
      } else {
        this.state.mood = Math.min(100, this.state.mood + 2);
      }

      const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
      this.emit();
      return {
        day: this.state.day,
        phase: 'apocalypse',
        headline: `Day ${this.state.day} · ${def.activeHeadline}`,
        description: `${def.activeDesc}${estateDawnNote}`,
        deliveredCount,
        activeDisaster: id,
        forecastDisaster: null,
        settlement: null,
      };
    }

    // Case D: Safety fallback (ensures apocalypse always carries a forecast)
    const fallbackForecast = DISASTER_ORDER[weather.disasterCycleIndex % DISASTER_ORDER.length];
    const fallbackDef = DISASTER_MAP[fallbackForecast];
    weather.forecastDisaster = fallbackForecast;
    weather.lastSettlement = null;
    if (this.state.doorIntegrity > 72) {
      const wear = dogGuardActive ? 1 : 2;
      this.state.doorIntegrity = Math.max(72, this.state.doorIntegrity - wear);
    }
    const estateDawnNote = this.finalizeSpringCycleForDawn(prevSpring, springFilledJugs);
    this.emit();

    return {
      day: this.state.day,
      phase: 'apocalypse',
      headline: `Day ${this.state.day} · 末日安稳躺平日（明日预警：${fallbackDef.icon} ${fallbackDef.name}）`,
      description: `昨晚街区相对平静，货架纹丝不动。气象电台播报明日将迎来【${fallbackDef.icon} ${fallbackDef.name}】，${fallbackDef.forecastTip}${estateDawnNote}`,
      deliveredCount,
      activeDisaster: null,
      forecastDisaster: fallbackForecast,
      settlement: null,
    };
  }
}

export const gameStore = new GameStore();
