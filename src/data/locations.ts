import type { DecorationId } from './decorations';
import type { ContainerKind, ItemId } from './items';

export type ShopId = 'supermarket' | 'pharmacy' | 'hardware';

export type DistrictLocationId = 'street' | 'home_gate' | ShopId;

export interface ShopAisleDef {
  id: string;
  label: string;
  kind: ContainerKind;
  /** Local X offset relative to the shop building's centerX */
  localX: number;
  /** Local Z offset relative to the shop building's centerZ */
  localZ: number;
  items: ItemId[];
  maxStock: number;
  backroomOnly?: boolean;
}

export interface ShopBuildingDef {
  id: ShopId;
  name: string;
  shortName: string;
  icon: string;
  signTitle: string;
  signSub: string;
  accentHex: string;
  accentColor: number;
  roofColor: number;
  wallColor: number;
  floorStyle: 'market' | 'pharmacy' | 'hardware';
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  doorLocalX: number;
  doorWidth: number;
  backroomZ: number;
  description: string;
  blueprintPool?: DecorationId[];
  aisles: ShopAisleDef[];
}

/**
 * Safe house armored door return anchor on the west edge of the commercial street
 * (armored door facade stands at x = -13.6, z = 2.9; district spans x ∈ [-14.0, +14.0], z ∈ [-6.6, +6.4]).
 */
export const HOME_GATE_POS = { x: -12.2, z: 2.9 } as const;

/**
 * Scheme 2A Seamless Commercial Street — North Row of 3 Physical Roof-Cutaway Buildings:
 * All front walls sit flush at z = +1.4 (localZ = +3.8), back walls at z = -6.2 (localZ = -3.8),
 * depth = 7.6, centerZ = -2.4.
 * Internal backroom partition sits at world backroomZ = -2.9 (localZ = -0.5):
 * - Front Hall: world z ∈ [-2.9, +1.4] (localZ ∈ [-0.5, +3.8]) -> aisles at localZ = +2.1 & +0.4
 * - Backroom Vault: world z ∈ [-6.2, -2.9] (localZ ∈ [-3.8, -0.5]) -> aisles at localZ = -2.35
 */
export const SHOP_BUILDINGS: ShopBuildingDef[] = [
  {
    id: 'supermarket',
    name: '社区仓储超市',
    shortName: '仓储超市',
    icon: '🛒',
    signTitle: '社区仓储超市',
    signSub: 'FRESH & BULK',
    accentHex: '#ffb84d',
    accentColor: 0xffb84d,
    roofColor: 0x3b4d63,
    wallColor: 0xd9cbb8,
    floorStyle: 'market',
    centerX: -5.8,
    centerZ: -2.4,
    width: 7.6,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 2.0,
    backroomZ: -2.9,
    description: '货架琳琅满目的社区仓储超市，前厅囤生鲜干货日用，后仓暗藏精品冷链与整箱净水！',
    aisles: [
      {
        id: 'sm_freezer',
        label: '冰鲜肥牛冷饮柜',
        kind: 'freezer',
        localX: -2.05,
        localZ: 0.45,
        items: ['iced_cola', 'beef_rolls', 'orange_juice', 'shrimp_paste'],
        maxStock: 10,
      },
      {
        id: 'sm_hotpot',
        label: '火锅水饺熟食柜',
        kind: 'freezer',
        localX: 2.05,
        localZ: 0.45,
        items: ['luncheon_meat', 'frozen_dumplings', 'self_hotpot', 'hotpot_base'],
        maxStock: 10,
      },
      {
        id: 'sm_dry',
        label: '粮油泡面干货架',
        kind: 'dry',
        localX: -2.05,
        localZ: 2.2,
        items: ['rice_sack', 'cooking_oil', 'instant_noodles', 'canned_peach'],
        maxStock: 10,
      },
      {
        id: 'sm_daily',
        label: '零食萌宠日用架',
        kind: 'snack',
        localX: 2.05,
        localZ: 2.2,
        items: [
          'potato_chips',
          'luosifen',
          'chocolate_bar',
          'cat_food',
          'cat_can',
          'toilet_paper',
          'shampoo_set',
          'fluffy_towel',
          'game_cart',
        ],
        maxStock: 12,
      },
      {
        id: 'sm_back_cold',
        label: '后仓精品冷链库',
        kind: 'freezer',
        localX: -1.9,
        localZ: -2.35,
        items: ['beef_rolls', 'shrimp_paste', 'fresh_strawberry', 'hydro_veggies', 'iced_cola'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'sm_back_water',
        label: '后仓整箱水粮托盘',
        kind: 'water',
        localX: 1.9,
        localZ: -2.35,
        items: ['water_case', 'water_jug', 'rice_sack', 'instant_noodles'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },
  {
    id: 'pharmacy',
    name: '24H 仁心大药房',
    shortName: '24H药房',
    icon: '💊',
    signTitle: '24H 仁心大药房',
    signSub: 'PHARMACY + RX',
    accentHex: '#4df0a0',
    accentColor: 0x4df0a0,
    roofColor: 0x2d5e54,
    wallColor: 0xe8f5f0,
    floorStyle: 'pharmacy',
    centerX: 2.2,
    centerZ: -2.4,
    width: 6.4,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 1.8,
    backroomZ: -2.9,
    description: '霓虹绿十字全天常亮，前厅常备急救箱、防毒口罩、复合维C与消毒喷雾，后仓处方恒温药库独占特效广谱消炎药与每日家居蓝图！',
    blueprintPool: ['acc_aroma_lamp', 'acc_mushroom_lamp', 'rug_matcha', 'acc_lucky_cat'],
    aisles: [
      {
        id: 'ph_otc',
        label: '常备急救维C架',
        kind: 'med',
        localX: -1.65,
        localZ: 2.15,
        items: ['medkit', 'vitamin_pack', 'disinfectant'],
        maxStock: 10,
      },
      {
        id: 'ph_mask',
        label: '防毒防护专柜',
        kind: 'med',
        localX: 1.65,
        localZ: 2.15,
        items: ['n95_mask', 'vitamin_pack', 'disinfectant'],
        maxStock: 10,
      },
      {
        id: 'ph_care',
        label: '宠物护理与洗护架',
        kind: 'snack',
        localX: -1.65,
        localZ: 0.45,
        items: ['pet_care_kit', 'cat_can', 'shampoo_set', 'fluffy_towel', 'toilet_paper'],
        maxStock: 10,
      },
      {
        id: 'ph_rx_vault',
        label: '处方后仓恒温药库',
        kind: 'med',
        localX: -0.95,
        localZ: -2.35,
        items: ['antibiotics', 'medkit', 'n95_mask', 'vitamin_pack', 'pet_care_kit'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },
  {
    id: 'hardware',
    name: '铁匠铺五金建材',
    shortName: '五金建材',
    icon: '🔧',
    signTitle: '铁匠铺五金建材',
    signSub: 'HARDWARE & DIY',
    accentHex: '#ff8a3d',
    accentColor: 0xff8a3d,
    roofColor: 0x4d3c32,
    wallColor: 0xc9bcae,
    floorStyle: 'hardware',
    centerX: 9.9,
    centerZ: -2.4,
    width: 7.0,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 2.2,
    backroomZ: -2.9,
    description: '堆满太阳能光伏板、装甲门钢板、装潢建材与 DIY 防身装备铺的硬核五金店，可购置冷兵器与防暴护甲，后仓还有免费装修蓝图！',
    blueprintPool: ['wall_pegboard', 'furn_fireplace', 'wall_neon_stocked', 'rug_industrial', 'furn_arcade'],
    aisles: [
      {
        id: 'hw_power',
        label: '能源燃油与工具架',
        kind: 'hardware',
        localX: -1.8,
        localZ: 2.15,
        items: ['gas_can', 'battery_pack', 'repair_toolbox'],
        maxStock: 10,
      },
      {
        id: 'hw_decor',
        label: '装潢建材与闹钟架',
        kind: 'hardware',
        localX: 1.8,
        localZ: 2.15,
        items: ['decor_materials', 'alarm_clock', 'repair_toolbox'],
        maxStock: 10,
      },
      {
        id: 'hw_armor',
        label: '装甲防爆钢板区',
        kind: 'hardware',
        localX: -1.8,
        localZ: 0.45,
        items: ['armor_plate', 'gas_can', 'alarm_clock'],
        maxStock: 9,
      },
      {
        id: 'hw_solar_vault',
        label: '后仓光伏重工储备区',
        kind: 'hardware',
        localX: -1.05,
        localZ: -2.35,
        items: ['solar_module', 'battery_pack', 'armor_plate', 'decor_materials', 'gas_can'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },
];

export const SHOP_MAP: Record<ShopId, ShopBuildingDef> = SHOP_BUILDINGS.reduce(
  (acc, shop) => {
    acc[shop.id] = shop;
    return acc;
  },
  {} as Record<ShopId, ShopBuildingDef>
);

/**
 * Resolves which physical commercial building contains world coordinate (x, z),
 * or null when walking along the open street or home gate apron.
 */
export function getShopAtPosition(x: number, z: number): ShopId | null {
  for (const shop of SHOP_BUILDINGS) {
    const minX = shop.centerX - shop.width / 2 + 0.15;
    const maxX = shop.centerX + shop.width / 2 - 0.15;
    const minZ = shop.centerZ - shop.depth / 2 + 0.15;
    const maxZ = shop.centerZ + shop.depth / 2 - 0.1;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return shop.id;
    }
  }
  return null;
}
