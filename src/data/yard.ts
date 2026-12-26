import type { ItemId } from './items';

export type FarmCropId = 'lettuce' | 'strawberry' | 'golden_wheat' | 'chili_pepper';

export interface FarmCropDef {
  id: FarmCropId;
  name: string;
  shortName: string;
  icon: string;
  seedPrice: number;
  growDays: number;
  yieldItemId: ItemId;
  yieldQty: number;
  moodBonus: number;
  accentHex: string;
  accentColor: number;
  description: string;
}

export interface FarmPlotDef {
  id: string;
  index: number;
  label: string;
  worldX: number;
  worldZ: number;
}

export interface FarmPlotState {
  id: string;
  cropId: FarmCropId | null;
  /** 0 = empty, 1 = sprout, 2 = growing, 3 = ripe & harvestable */
  stage: 0 | 1 | 2 | 3;
  wateredToday: boolean;
  progressDays: number;
}

/**
 * Exact 6 raised timber farm beds in the Front Yard (2 rows × 3 cols),
 * matching `safeHouseYards.ts` bedXs = [-15.65, -14.0, -12.35], bedZs = [-3.85, -1.75].
 */
export const FARM_PLOT_DEFS: FarmPlotDef[] = [
  { id: 'plot_0', index: 0, label: '1号菜畦', worldX: -15.65, worldZ: -3.85 },
  { id: 'plot_1', index: 1, label: '2号菜畦', worldX: -14.0, worldZ: -3.85 },
  { id: 'plot_2', index: 2, label: '3号菜畦', worldX: -12.35, worldZ: -3.85 },
  { id: 'plot_3', index: 3, label: '4号菜畦', worldX: -15.65, worldZ: -1.75 },
  { id: 'plot_4', index: 4, label: '5号菜畦', worldX: -14.0, worldZ: -1.75 },
  { id: 'plot_5', index: 5, label: '6号菜畦', worldX: -12.35, worldZ: -1.75 },
];

export const FARM_PLOT_MAP: Record<string, FarmPlotDef> = FARM_PLOT_DEFS.reduce(
  (acc, plot) => {
    acc[plot.id] = plot;
    return acc;
  },
  {} as Record<string, FarmPlotDef>
);

export const FARM_CROPS: FarmCropDef[] = [
  {
    id: 'lettuce',
    name: '脆嫩油麦生菜',
    shortName: '鲜生菜',
    icon: '🥬',
    seedPrice: 25,
    growDays: 1,
    yieldItemId: 'hydro_veggies',
    yieldQty: 2,
    moodBonus: 2,
    accentHex: '#6be86b',
    accentColor: 0x6be86b,
    description: '速生绿叶菜，浇水 1 天即可收获 2 份【水培脆嫩生菜】，涮末日火锅绝配！',
  },
  {
    id: 'strawberry',
    name: '露天红颜草莓',
    shortName: '红草莓',
    icon: '🍓',
    seedPrice: 45,
    growDays: 2,
    yieldItemId: 'fresh_strawberry',
    yieldQty: 2,
    moodBonus: 4,
    accentHex: '#ff5e7e',
    accentColor: 0xff5e7e,
    description: '甜度拉满的露天草莓丛，2 天成熟收获 2 份【温室红颜草莓】，治愈幸福度飙升！',
  },
  {
    id: 'golden_wheat',
    name: '耐寒高产旱稻',
    shortName: '金旱稻',
    icon: '🌾',
    seedPrice: 55,
    growDays: 2,
    yieldItemId: 'rice_sack',
    yieldQty: 1,
    moodBonus: 3,
    accentHex: '#ffd159',
    accentColor: 0xffd159,
    description: '沉甸甸的金穗旱稻，2 天成熟直接产出 1 袋【东北真空大米】（+4.2 躺平天数）！',
  },
  {
    id: 'chili_pepper',
    name: '朝天红椒底料',
    shortName: '红辣椒',
    icon: '🌶️',
    seedPrice: 40,
    growDays: 2,
    yieldItemId: 'hotpot_base',
    yieldQty: 2,
    moodBonus: 4,
    accentHex: '#ff5238',
    accentColor: 0xff5238,
    description: '香辣提神的山顶红椒，2 天成熟收获 2 份【醇厚牛油底料】，暴雪夜涮锅管够！',
  },
];

export const FARM_CROP_MAP: Record<FarmCropId, FarmCropDef> = FARM_CROPS.reduce(
  (acc, crop) => {
    acc[crop.id] = crop;
    return acc;
  },
  {} as Record<FarmCropId, FarmCropDef>
);

export function createInitialFarmPlots(): FarmPlotState[] {
  return [
    { id: 'plot_0', cropId: 'lettuce', stage: 3, wateredToday: true, progressDays: 1 },
    { id: 'plot_1', cropId: 'strawberry', stage: 2, wateredToday: false, progressDays: 1 },
    { id: 'plot_2', cropId: 'chili_pepper', stage: 1, wateredToday: false, progressDays: 0 },
    { id: 'plot_3', cropId: null, stage: 0, wateredToday: false, progressDays: 0 },
    { id: 'plot_4', cropId: null, stage: 0, wateredToday: false, progressDays: 0 },
    { id: 'plot_5', cropId: null, stage: 0, wateredToday: false, progressDays: 0 },
  ];
}

export const GUARD_DOG_INFO = {
  name: '阿柴',
  breed: '山顶守护柴犬',
  kennelPos: { x: -15.4, z: 5.15 },
  sunMatPos: { x: -13.85, z: 5.15 },
  guardGatePos: { x: -16.8, z: 2.9 },
} as const;

// ==================== PHASE 3: BACK YARD POND FISHING & BONSAI GARDEN ====================

export type PondCatchId = 'silver_carp' | 'river_shrimp' | 'golden_koi' | 'rainbow_trout' | 'drift_bottle';

export interface PondCatchDef {
  id: PondCatchId;
  name: string;
  icon: string;
  rarity: 'common' | 'uncommon' | 'rare';
  weight: number;
  rewardItems: Partial<Record<ItemId, number>>;
  rewardCash: number;
  moodBonus: number;
  accentHex: string;
  description: string;
}

export const POND_DAILY_LIMIT = 5;

export const POND_CATCHES: PondCatchDef[] = [
  {
    id: 'silver_carp',
    name: '山泉鲜活鲫鱼',
    icon: '🐟',
    rarity: 'common',
    weight: 34,
    rewardItems: { shrimp_paste: 1 },
    rewardCash: 35,
    moodBonus: 3,
    accentHex: '#7be8ff',
    description: '清冽山泉滋养的肥美活鲫鱼，直入冷库化作火锅极品鲜味！',
  },
  {
    id: 'river_shrimp',
    name: '肥美青壳河虾',
    icon: '🦐',
    rarity: 'common',
    weight: 28,
    rewardItems: { shrimp_paste: 2 },
    rewardCash: 25,
    moodBonus: 4,
    accentHex: '#ff9d6c',
    description: '蹦蹦跳跳的活河虾，手打两份鲜嫩虾滑，今晚牛油锅直接升级！',
  },
  {
    id: 'rainbow_trout',
    name: '冰泉彩虹鳟鱼',
    icon: '🐠',
    rarity: 'uncommon',
    weight: 18,
    rewardItems: { beef_rolls: 1, iced_cola: 1 },
    rewardCash: 65,
    moodBonus: 6,
    accentHex: '#66f0c2',
    description: '鳞光斑斓的山顶冷水彩虹鳟，鲜嫩堪比雪花肥牛，冰镇下锅满屋生香！',
  },
  {
    id: 'golden_koi',
    name: '祥瑞山顶锦鲤',
    icon: '🎏',
    rarity: 'uncommon',
    weight: 12,
    rewardItems: {},
    rewardCash: 180,
    moodBonus: 8,
    accentHex: '#ffd24d',
    description: '金红相间的幸运大锦鲤！合影祈福后放归山泉，整晚心情爆棚（赏金 +¥180）！',
  },
  {
    id: 'drift_bottle',
    name: '山泉漂流补给瓶',
    icon: '🍾',
    rarity: 'rare',
    weight: 8,
    rewardItems: { decor_materials: 1, alarm_clock: 1 },
    rewardCash: 95,
    moodBonus: 6,
    accentHex: '#c88cff',
    description: '顺着山涧暗泉漂来的防水补给密封筒，内藏装潢建材、发条闹钟与私房零钱！',
  },
];

export const POND_CATCH_MAP: Record<PondCatchId, PondCatchDef> = POND_CATCHES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PondCatchId, PondCatchDef>
);

export type GardenSpeciesId = 'sakura_bonsai' | 'sunflower' | 'red_maple' | 'succulent_jade' | 'moon_orchid';

export interface GardenSpeciesDef {
  id: GardenSpeciesId;
  name: string;
  shortName: string;
  icon: string;
  seedPrice: number;
  growDays: number;
  cozyBonus: number;
  bouquetCash: number;
  bouquetMaterials?: number;
  droughtResilient?: boolean;
  nightGlow?: boolean;
  accentHex: string;
  accentColor: number;
  description: string;
}

export interface GardenSlotDef {
  id: string;
  index: number;
  label: string;
  kind: 'rack' | 'bed';
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface GardenSlotState {
  id: string;
  speciesId: GardenSpeciesId | null;
  /** 0 = empty, 1 = seedling, 2 = budding, 3 = blooming (grants passive Cozy Score!) */
  stage: 0 | 1 | 2 | 3;
  wateredToday: boolean;
  progressDays: number;
}

/**
 * 6 interactive bonsai/flower slots on the East Back Yard Zen Gravel Terrace:
 * - 3 display pots on the stepped cedar Bonsai Display Rack (rackX = 16.05, rackZ = 3.35)
 * - 3 planter positions across the Twin Stone Flowerbeds (x = 14.1, z = 2.08 & 4.62)
 */
export const GARDEN_SLOT_DEFS: GardenSlotDef[] = [
  { id: 'garden_0', index: 0, label: '盆栽架·下层位', kind: 'rack', worldX: 15.69, worldY: 0.4, worldZ: 2.75 },
  { id: 'garden_1', index: 1, label: '盆栽架·中层主位', kind: 'rack', worldX: 16.05, worldY: 0.76, worldZ: 3.35 },
  { id: 'garden_2', index: 2, label: '盆栽架·上层观景位', kind: 'rack', worldX: 16.41, worldY: 1.12, worldZ: 3.92 },
  { id: 'garden_3', index: 3, label: '北花坛·东侧位', kind: 'bed', worldX: 14.65, worldY: 0.2, worldZ: 2.08 },
  { id: 'garden_4', index: 4, label: '北花坛·西侧位', kind: 'bed', worldX: 13.55, worldY: 0.2, worldZ: 2.08 },
  { id: 'garden_5', index: 5, label: '南花坛·庭院主位', kind: 'bed', worldX: 14.1, worldY: 0.2, worldZ: 4.62 },
];

export const GARDEN_SLOT_MAP: Record<string, GardenSlotDef> = GARDEN_SLOT_DEFS.reduce(
  (acc, slot) => {
    acc[slot.id] = slot;
    return acc;
  },
  {} as Record<string, GardenSlotDef>
);

export const GARDEN_SPECIES: GardenSpeciesDef[] = [
  {
    id: 'sakura_bonsai',
    name: '山顶晚樱盆景',
    shortName: '晚樱盆景',
    icon: '🌸',
    seedPrice: 45,
    growDays: 2,
    cozyBonus: 5,
    bouquetCash: 150,
    accentHex: '#f79bc1',
    accentColor: 0xf79bc1,
    description: '粉云般盛放的微型晚樱古桩，盛放期间为安全屋常驻 +5 温馨度，剪枝花束可易物 ¥150！',
  },
  {
    id: 'sunflower',
    name: '暖阳向日葵',
    shortName: '向日葵',
    icon: '🌻',
    seedPrice: 35,
    growDays: 1,
    cozyBonus: 4,
    bouquetCash: 120,
    accentHex: '#ffd147',
    accentColor: 0xffd147,
    description: '1 天速开的小太阳向日葵，阴雨末日里也能点亮后院心情（盛放常驻 +4 温馨度）！',
  },
  {
    id: 'red_maple',
    name: '红枫古桩盆景',
    shortName: '红枫盆景',
    icon: '🍁',
    seedPrice: 60,
    growDays: 2,
    cozyBonus: 6,
    bouquetCash: 185,
    bouquetMaterials: 1,
    accentHex: '#e85d43',
    accentColor: 0xe85d43,
    description: '霜叶红于二月花的禅意红枫，盛放 +6 温馨度，修剪枫枝额外收获 1 份装潢建材包！',
  },
  {
    id: 'succulent_jade',
    name: '玉露多肉组合',
    shortName: '玉露多肉',
    icon: '🪴',
    seedPrice: 30,
    growDays: 1,
    cozyBonus: 3,
    bouquetCash: 105,
    droughtResilient: true,
    accentHex: '#6ee09c',
    accentColor: 0x6ee09c,
    description: '圆润饱满的耐旱多肉拼盆，即便断水荒不浇水也能自动成长盛放（常驻 +3 温馨度）！',
  },
  {
    id: 'moon_orchid',
    name: '荧光山顶夜兰',
    shortName: '荧光夜兰',
    icon: '✨',
    seedPrice: 80,
    growDays: 2,
    cozyBonus: 8,
    bouquetCash: 220,
    bouquetMaterials: 1,
    nightGlow: true,
    accentHex: '#7ef2ff',
    accentColor: 0x7ef2ff,
    description: '全城停电夜里宛如星尘般微光绽放的珍稀夜兰！盛放常驻 +8 温馨度，剪枝赠建材包！',
  },
];

export const GARDEN_SPECIES_MAP: Record<GardenSpeciesId, GardenSpeciesDef> = GARDEN_SPECIES.reduce(
  (acc, sp) => {
    acc[sp.id] = sp;
    return acc;
  },
  {} as Record<GardenSpeciesId, GardenSpeciesDef>
);

export function createInitialGardenSlots(): GardenSlotState[] {
  return [
    { id: 'garden_0', speciesId: 'sakura_bonsai', stage: 3, wateredToday: true, progressDays: 2 },
    { id: 'garden_1', speciesId: 'red_maple', stage: 2, wateredToday: false, progressDays: 1 },
    { id: 'garden_2', speciesId: null, stage: 0, wateredToday: false, progressDays: 0 },
    { id: 'garden_3', speciesId: 'sunflower', stage: 3, wateredToday: true, progressDays: 1 },
    { id: 'garden_4', speciesId: null, stage: 0, wateredToday: false, progressDays: 0 },
    { id: 'garden_5', speciesId: 'moon_orchid', stage: 2, wateredToday: false, progressDays: 1 },
  ];
}
