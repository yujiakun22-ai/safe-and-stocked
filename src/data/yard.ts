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
