import type { DecorationId } from './decorations';
import type { ContainerKind, ItemId } from './items';

export type ShopId =
  | 'supermarket'
  | 'pharmacy'
  | 'hardware'
  | 'outdoor_depot'
  | 'snack_mart'
  | 'pet_cafe'
  | 'bath_living';

export type DistrictLocationId = 'street' | 'home_gate' | 'plaza' | ShopId;

export type ShopFacing = 'south' | 'north';

export type ShopFloorStyle =
  | 'market'
  | 'pharmacy'
  | 'hardware'
  | 'outdoor'
  | 'diner'
  | 'pet'
  | 'bath';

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

export interface ShopSideDoorDef {
  id: string;
  wall: 'west' | 'east';
  /** Local Z offset along the west or east wall */
  localZ: number;
  width: number;
  label: string;
  /** When true, door starts latched in apocalypse until opened from inside */
  startsLocked?: boolean;
  /** When true, passable even before apocalypse */
  openPreApoc?: boolean;
}

/**
 * Axis-aligned internal partition wall inside a shop (local coordinates).
 * Cuts down cleanly into a low dwarf wall when the shop roof lifts so interiors stay 100% readable.
 */
export interface ShopInternalWallDef {
  id: string;
  /** Start/end local X (for horizontal walls) or center local X (for vertical walls) */
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness?: number;
  /** Optional doorway gap along the wall segment (local coordinate along primary axis) */
  doorCenter?: number;
  doorWidth?: number;
  /** When true, doorway security shutter is locked pre-apocalypse and opens in apocalypse */
  apocOnlyDoor?: boolean;
  /** When true, doorway shutter also requires flipping the shop's breaker switch in apocalypse */
  requiresBreaker?: boolean;
  /** Optional low half-wall (e.g. kitchen pass-through / clinic privacy screen) */
  halfHeight?: boolean;
}

export interface ShopZoneDef {
  id: string;
  name: string;
  minLocalX: number;
  maxLocalX: number;
  minLocalZ: number;
  maxLocalZ: number;
  discoveryOnly?: boolean;
}

export interface ShopStashDef {
  id: string;
  label: string;
  localX: number;
  localZ: number;
  rewardItems: ItemId[];
  rewardCash: number;
  /** Optional pre-apocalypse flavor/sample find; backroom stashes stay apocalypse-only */
  apocOnly?: boolean;
}

export interface ShopSpecialStationDef {
  kind: 'gear_counter' | 'clinic_bed' | 'breaker_switch';
  id: string;
  label: string;
  localX: number;
  localZ: number;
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
  floorStyle: ShopFloorStyle;
  facing: ShopFacing;
  wallHeight: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
  doorLocalX: number;
  doorWidth: number;
  /** Primary backroom divider local Z (sign matches interior depth direction) */
  backroomLocalZ: number;
  sideDoors?: ShopSideDoorDef[];
  internalWalls: ShopInternalWallDef[];
  zones: ShopZoneDef[];
  secretStash?: ShopStashDef;
  specialStation?: ShopSpecialStationDef;
  blueprintCratePos: { localX: number; localZ: number };
  description: string;
  blueprintPool: DecorationId[];
  aisles: ShopAisleDef[];
}

export interface PlazaStallDef {
  id: string;
  label: string;
  kind: ContainerKind;
  worldX: number;
  worldZ: number;
  accentColor: number;
  items: ItemId[];
  maxStock: number;
}

export interface DistrictStreetStashDef {
  id: string;
  label: string;
  worldX: number;
  worldZ: number;
  rewardItems: ItemId[];
  rewardCash: number;
}

/**
 * Safe house mountain-road checkpoint anchor on the west mouth of the Main Boulevard
 * (checkpoint gateposts at x = -13.15, z = 3.9; main boulevard spans z ∈ [+0.8, +7.0]).
 */
export const HOME_GATE_POS = { x: -12.1, z: 3.9 } as const;

export const CABLEWAY_DISTRICT_POS = { x: -12.45, z: 1.45 } as const;
export const CABLEWAY_HILLTOP_POS = { x: -15.15, z: -5.58 } as const;

export type ClueSource = 'pond_drift' | 'radio' | 'watchtower' | 'dog_dig';

export interface ClueStashDef {
  id: string;
  shopId: ShopId | null;
  locationId: DistrictLocationId;
  title: string;
  hint: string;
  x: number;
  z: number;
  rewardItems: ItemId[];
  rewardCash: number;
}

export interface TreasureClueState {
  stashId: string;
  source: ClueSource;
  discoveredDay: number;
  claimed: boolean;
}

export interface CablewayStatus {
  boxesCount: number;
  totalItems: number;
  maxBoxes: number;
  powerBoostActive: boolean;
  activeCluesCount: number;
  claimedCluesTotal: number;
}

/**
 * Crossroads Commercial District bounds (pedestal x ∈ [-13.6, +24.8], z ∈ [-8.2, +15.8]):
 * - Main East-West Boulevard: North sidewalk z ∈ [+0.8, +2.3], Asphalt road z ∈ [+2.3, +5.5], South sidewalk z ∈ [+5.5, +7.0]
 * - Central North-South Cross-Street (十字步行街): x ∈ [+4.6, +8.0], z ∈ [-7.6, +15.4]
 * - West Shortcut Alley (西侧小巷): x ∈ [-3.2, -2.0], z ∈ [-7.2, +14.6]
 * - East Side Street (东侧商业辅道): x ∈ [+15.6, +18.2], z ∈ [-7.6, +15.4]
 * - South Night-Market Promenade (南侧夜市步道): x ∈ [+4.6, +24.6], z ∈ [+14.6, +15.6]
 * - South-East Open-Air Night-Market Plaza (老街夜市小广场): x ∈ [+18.2, +24.6], z ∈ [+7.0, +14.6]
 */
export const DISTRICT_ROADS = {
  boulevardMinZ: 0.8,
  boulevardMaxZ: 7.0,
  roadMinZ: 2.3,
  roadMaxZ: 5.5,
  westAlleyMinX: -3.2,
  westAlleyMaxX: -2.0,
  crossStreetMinX: 4.6,
  crossStreetMaxX: 8.0,
  eastStreetMinX: 15.6,
  eastStreetMaxX: 18.2,
  southPromenadeMinZ: 14.6,
  southPromenadeMaxZ: 15.6,
  plazaMinX: 18.2,
  plazaMaxX: 24.6,
  plazaMinZ: 7.0,
  plazaMaxZ: 14.6,
} as const;

export const PLAZA_STALLS: PlazaStallDef[] = [
  {
    id: 'plaza_hotpot_cart',
    label: '夜市热锅小吃摊',
    kind: 'snack',
    worldX: 20.1,
    worldZ: 9.25,
    accentColor: 0xff7a4d,
    items: ['self_hotpot', 'hotpot_base', 'luosifen', 'iced_cola', 'potato_chips'],
    maxStock: 9,
  },
  {
    id: 'plaza_supply_stall',
    label: '夜市应急百货摊',
    kind: 'water',
    worldX: 22.9,
    worldZ: 12.15,
    accentColor: 0x57d6ff,
    items: ['water_case', 'toilet_paper', 'alarm_clock', 'n95_mask', 'decor_materials'],
    maxStock: 9,
  },
];

export const STREET_STASHES: DistrictStreetStashDef[] = [
  {
    id: 'stash_plaza_crate',
    label: '夜市角落应急补给箱',
    worldX: 23.35,
    worldZ: 8.45,
    rewardItems: ['decor_materials', 'alarm_clock', 'chocolate_bar'],
    rewardCash: 95,
  },
  {
    id: 'stash_cross_north_crate',
    label: '北步行街货运暂存箱',
    worldX: 6.3,
    worldZ: -6.55,
    rewardItems: ['water_case', 'instant_noodles', 'vitamin_pack'],
    rewardCash: 80,
  },
];

export const SHOP_BUILDINGS: ShopBuildingDef[] = [
  // ==================== NORTH ROW (facing: 'south', front wall at z = +0.8) ====================
  {
    id: 'supermarket',
    name: '社区仓储超市',
    shortName: '仓储超市',
    icon: '🛒',
    signTitle: '社区仓储超市',
    signSub: 'FRESH & BULK MARKET',
    accentHex: '#ffb84d',
    accentColor: 0xffb84d,
    roofColor: 0x3b4d63,
    wallColor: 0xd9cbb8,
    floorStyle: 'market',
    facing: 'south',
    wallHeight: 3.22,
    centerX: -6.9,
    centerZ: -3.3,
    width: 7.4,
    depth: 8.2,
    doorLocalX: 0,
    doorWidth: 2.0,
    backroomLocalZ: -0.6,
    sideDoors: [
      {
        id: 'side_supermarket_east',
        wall: 'east',
        localZ: -2.25,
        width: 1.4,
        label: '装卸仓东侧通道门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Backroom divider split into NW Walk-In Cold Room entrance & NE Bulk Warehouse entrance
      {
        id: 'sm_part_west',
        x1: -3.5,
        z1: -0.6,
        x2: 0.0,
        z2: -0.6,
        doorCenter: -1.65,
        doorWidth: 1.55,
        apocOnlyDoor: true,
      },
      {
        id: 'sm_part_east',
        x1: 0.0,
        z1: -0.6,
        x2: 3.5,
        z2: -0.6,
        doorCenter: 1.65,
        doorWidth: 1.55,
        apocOnlyDoor: true,
      },
      // Center vertical divider separating Cold Room & Bulk Warehouse with an inner pass-through archway
      {
        id: 'sm_back_split',
        x1: 0.0,
        z1: -3.9,
        x2: 0.0,
        z2: -0.6,
        doorCenter: -2.15,
        doorWidth: 1.35,
      },
    ],
    zones: [
      { id: 'front', name: '前厅生鲜卖场', minLocalX: -3.6, maxLocalX: 3.6, minLocalZ: -0.5, maxLocalZ: 4.0 },
      {
        id: 'cold_room',
        name: '步入式冷链冰库',
        minLocalX: -3.6,
        maxLocalX: -0.1,
        minLocalZ: -4.0,
        maxLocalZ: -0.7,
        discoveryOnly: true,
      },
      {
        id: 'bulk_bay',
        name: '装卸托盘后仓',
        minLocalX: 0.1,
        maxLocalX: 3.6,
        minLocalZ: -4.0,
        maxLocalZ: -0.7,
        discoveryOnly: true,
      },
    ],
    secretStash: {
      id: 'stash_supermarket_safe',
      label: '店长暗格应急保险箱',
      localX: 2.9,
      localZ: -1.25,
      rewardItems: ['beef_rolls', 'iced_cola', 'fresh_strawberry'],
      rewardCash: 120,
      apocOnly: true,
    },
    blueprintCratePos: { localX: -1.15, localZ: -3.5 },
    description: '旗舰社区仓储超市，前厅囤生鲜干货日用，后方分设【步入式冷链冰库】与【装卸托盘后仓】，可打通东侧巷门！',
    blueprintPool: ['wall_cola_sign', 'furn_cozy_sofa', 'rug_cream_grid'],
    aisles: [
      {
        id: 'sm_freezer',
        label: '冰鲜肥牛冷饮柜',
        kind: 'freezer',
        localX: -1.95,
        localZ: 0.65,
        items: ['iced_cola', 'beef_rolls', 'orange_juice', 'shrimp_paste'],
        maxStock: 10,
      },
      {
        id: 'sm_hotpot',
        label: '火锅水饺熟食柜',
        kind: 'freezer',
        localX: 1.95,
        localZ: 0.65,
        items: ['luncheon_meat', 'frozen_dumplings', 'self_hotpot', 'hotpot_base'],
        maxStock: 10,
      },
      {
        id: 'sm_dry',
        label: '粮油泡面干货架',
        kind: 'dry',
        localX: -1.95,
        localZ: 2.4,
        items: ['rice_sack', 'cooking_oil', 'instant_noodles', 'canned_peach'],
        maxStock: 10,
      },
      {
        id: 'sm_daily',
        label: '零食日用综合架',
        kind: 'snack',
        localX: 1.95,
        localZ: 2.4,
        items: ['potato_chips', 'luosifen', 'chocolate_bar', 'cat_food', 'toilet_paper', 'fluffy_towel'],
        maxStock: 10,
      },
      {
        id: 'sm_back_cold',
        label: '冰库精品冷链架',
        kind: 'freezer',
        localX: -2.35,
        localZ: -1.95,
        items: ['beef_rolls', 'shrimp_paste', 'fresh_strawberry', 'hydro_veggies', 'iced_cola'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'sm_back_water',
        label: '后仓整箱水粮托盘',
        kind: 'water',
        localX: 1.85,
        localZ: -2.95,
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
    signSub: 'PHARMACY · CLINIC + RX',
    accentHex: '#4df0a0',
    accentColor: 0x4df0a0,
    roofColor: 0x2d5e54,
    wallColor: 0xe8f5f0,
    floorStyle: 'pharmacy',
    facing: 'south',
    wallHeight: 3.22,
    centerX: 1.3,
    centerZ: -3.1,
    width: 6.6,
    depth: 7.8,
    doorLocalX: 0,
    doorWidth: 1.8,
    backroomLocalZ: -0.75,
    sideDoors: [
      {
        id: 'side_pharmacy_east',
        wall: 'east',
        localZ: -2.2,
        width: 1.4,
        label: '药库步行街侧门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Privacy half-wall framing the West First-Aid Clinic Alcove
      {
        id: 'ph_clinic_screen',
        x1: -0.95,
        z1: -0.1,
        x2: -0.95,
        z2: 1.25,
        halfHeight: true,
      },
      // Horizontal Rx Vault partition with east-offset doorway
      {
        id: 'ph_back_part',
        x1: -3.1,
        z1: -0.75,
        x2: 3.1,
        z2: -0.75,
        doorCenter: 1.45,
        doorWidth: 1.6,
        apocOnlyDoor: true,
      },
    ],
    zones: [
      { id: 'front', name: '前厅非处方药区', minLocalX: -0.9, maxLocalX: 3.2, minLocalZ: -0.65, maxLocalZ: 3.8 },
      {
        id: 'clinic',
        name: '社区急救诊室',
        minLocalX: -3.2,
        maxLocalX: -1.0,
        minLocalZ: -0.65,
        maxLocalZ: 1.65,
        discoveryOnly: true,
      },
      {
        id: 'rx_vault',
        name: '处方恒温药库',
        minLocalX: -3.2,
        maxLocalX: 3.2,
        minLocalZ: -3.8,
        maxLocalZ: -0.85,
        discoveryOnly: true,
      },
    ],
    specialStation: {
      kind: 'clinic_bed',
      id: 'clinic_pharmacy',
      label: '社区诊室急救台',
      localX: -2.25,
      localZ: 0.65,
    },
    secretStash: {
      id: 'stash_pharmacy_cabinet',
      label: '院长秘藏急诊医药柜',
      localX: -2.55,
      localZ: -3.1,
      rewardItems: ['antibiotics', 'medkit', 'n95_mask'],
      rewardCash: 90,
      apocOnly: true,
    },
    blueprintCratePos: { localX: 0.75, localZ: -3.0 },
    description: '霓虹绿十字全天常亮，西侧内设【社区急救诊室】可现场处理擦伤，北侧处方恒温药库直通十字步行街侧门！',
    blueprintPool: ['acc_aroma_lamp', 'acc_mushroom_lamp', 'rug_matcha', 'acc_lucky_cat'],
    aisles: [
      {
        id: 'ph_otc',
        label: '常备急救维C架',
        kind: 'med',
        localX: -1.85,
        localZ: 2.6,
        items: ['medkit', 'vitamin_pack', 'disinfectant'],
        maxStock: 10,
      },
      {
        id: 'ph_mask',
        label: '防毒防护专柜',
        kind: 'med',
        localX: 1.75,
        localZ: 2.6,
        items: ['n95_mask', 'vitamin_pack', 'disinfectant'],
        maxStock: 10,
      },
      {
        id: 'ph_care',
        label: '个护与消毒架',
        kind: 'med',
        localX: 1.75,
        localZ: 0.8,
        items: ['pet_care_kit', 'disinfectant', 'shampoo_set', 'fluffy_towel'],
        maxStock: 10,
      },
      {
        id: 'ph_rx_vault',
        label: '处方后仓恒温药库',
        kind: 'med',
        localX: -1.25,
        localZ: -2.25,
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
    signSub: 'HARDWARE · DIY GEAR',
    accentHex: '#ff8a3d',
    accentColor: 0xff8a3d,
    roofColor: 0x4d3c32,
    wallColor: 0xc9bcae,
    floorStyle: 'hardware',
    facing: 'south',
    wallHeight: 3.22,
    centerX: 11.8,
    centerZ: -3.3,
    width: 7.6,
    depth: 8.2,
    doorLocalX: 0,
    doorWidth: 2.2,
    backroomLocalZ: -0.65,
    sideDoors: [
      {
        id: 'side_hardware_west',
        wall: 'west',
        localZ: -2.15,
        width: 1.4,
        label: '焊接间步行街侧门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Backroom security partition with east-offset doorway
      {
        id: 'hw_back_part',
        x1: -3.6,
        z1: -0.65,
        x2: 3.6,
        z2: -0.65,
        doorCenter: 1.25,
        doorWidth: 1.7,
        apocOnlyDoor: true,
      },
      // Partial industrial bay wall separating Welding Bay (West) & Heavy Solar Vault (East)
      {
        id: 'hw_weld_split',
        x1: -0.8,
        z1: -3.9,
        x2: -0.8,
        z2: -2.35,
      },
    ],
    zones: [
      { id: 'front', name: '五金建材与装备铺', minLocalX: -3.7, maxLocalX: 3.7, minLocalZ: -0.55, maxLocalZ: 4.0 },
      {
        id: 'welding_bay',
        name: '重工焊接隔间',
        minLocalX: -3.7,
        maxLocalX: -0.85,
        minLocalZ: -4.0,
        maxLocalZ: -0.75,
        discoveryOnly: true,
      },
      {
        id: 'solar_vault',
        name: '光伏重工储备库',
        minLocalX: -0.75,
        maxLocalX: 3.7,
        minLocalZ: -4.0,
        maxLocalZ: -0.75,
        discoveryOnly: true,
      },
    ],
    specialStation: {
      kind: 'gear_counter',
      id: 'gear_counter',
      label: 'DIY 防身装备铺',
      localX: 2.0,
      localZ: 0.65,
    },
    secretStash: {
      id: 'stash_hardware_toolbox',
      label: '老师傅重工暗格工具箱',
      localX: -2.85,
      localZ: -1.3,
      rewardItems: ['armor_plate', 'repair_toolbox', 'alarm_clock'],
      rewardCash: 130,
      apocOnly: true,
    },
    blueprintCratePos: { localX: -2.2, localZ: -3.15 },
    description: '硬核五金建材与【DIY 防身装备铺】，后仓连通【重工焊接隔间】与【光伏储备库】，可解锁西侧步行街捷径门！',
    blueprintPool: ['wall_pegboard', 'furn_fireplace', 'wall_neon_stocked', 'rug_industrial', 'furn_arcade'],
    aisles: [
      {
        id: 'hw_power',
        label: '能源燃油与工具架',
        kind: 'hardware',
        localX: -2.05,
        localZ: 2.45,
        items: ['gas_can', 'battery_pack', 'repair_toolbox'],
        maxStock: 10,
      },
      {
        id: 'hw_decor',
        label: '装潢建材与闹钟架',
        kind: 'hardware',
        localX: 2.05,
        localZ: 2.45,
        items: ['decor_materials', 'alarm_clock', 'repair_toolbox'],
        maxStock: 10,
      },
      {
        id: 'hw_armor',
        label: '装甲防爆钢板区',
        kind: 'hardware',
        localX: -2.05,
        localZ: 0.65,
        items: ['armor_plate', 'gas_can', 'alarm_clock'],
        maxStock: 9,
      },
      {
        id: 'hw_solar_vault',
        label: '后仓光伏重工储备区',
        kind: 'hardware',
        localX: 1.55,
        localZ: -2.55,
        items: ['solar_module', 'battery_pack', 'armor_plate', 'decor_materials', 'gas_can'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },

  {
    id: 'outdoor_depot',
    name: '极光户外能源站',
    shortName: '户外能源',
    icon: '⛺',
    signTitle: '极光户外能源站',
    signSub: 'OUTDOOR · SOLAR & CAMP',
    accentHex: '#4de4ff',
    accentColor: 0x4de4ff,
    roofColor: 0x264152,
    wallColor: 0xcbdbe6,
    floorStyle: 'outdoor',
    facing: 'south',
    wallHeight: 3.22,
    centerX: 21.4,
    centerZ: -3.1,
    width: 6.4,
    depth: 7.8,
    doorLocalX: 0,
    doorWidth: 2.0,
    backroomLocalZ: -0.7,
    sideDoors: [
      {
        id: 'side_outdoor_west',
        wall: 'west',
        localZ: 1.3,
        width: 1.4,
        label: '东街展厅侧门',
        openPreApoc: true,
      },
    ],
    internalWalls: [
      // Power-test alcove half-wall framing the Emergency Breaker Switch
      {
        id: 'od_test_wall',
        x1: -0.95,
        z1: -0.7,
        x2: -0.95,
        z2: 0.45,
        halfHeight: true,
      },
      // Electronic shutter dividing front hall & Expedition Sealed Vault (opened by flipping breaker switch in apoc!)
      {
        id: 'od_vault_part',
        x1: -3.0,
        z1: -0.7,
        x2: 3.0,
        z2: -0.7,
        doorCenter: 0.1,
        doorWidth: 1.65,
        apocOnlyDoor: true,
        requiresBreaker: true,
      },
    ],
    zones: [
      { id: 'front', name: '极光露营前厅', minLocalX: -0.9, maxLocalX: 3.1, minLocalZ: -0.6, maxLocalZ: 3.8 },
      {
        id: 'power_test',
        name: '便携能源测试间',
        minLocalX: -3.1,
        maxLocalX: -1.0,
        minLocalZ: -0.6,
        maxLocalZ: 0.65,
        discoveryOnly: true,
      },
      {
        id: 'expedition_vault',
        name: '极地重装储备密库',
        minLocalX: -3.1,
        maxLocalX: 3.1,
        minLocalZ: -3.8,
        maxLocalZ: -0.8,
        discoveryOnly: true,
      },
    ],
    specialStation: {
      kind: 'breaker_switch',
      id: 'breaker_outdoor_depot',
      label: '应急配电总闸',
      localX: -2.15,
      localZ: -0.1,
    },
    secretStash: {
      id: 'stash_outdoor_pack',
      label: '探险队长私藏补给箱',
      localX: 2.3,
      localZ: -1.45,
      rewardItems: ['solar_module', 'battery_pack', 'self_hotpot'],
      rewardCash: 135,
      apocOnly: true,
    },
    blueprintCratePos: { localX: 1.55, localZ: -2.95 },
    description: '东街拐角极光户外补给站，专营光伏板、储能电池与露营应急品；拉下【能源测试间配电闸】可开启极地密库！',
    blueprintPool: ['furn_telescope', 'rug_starry', 'wall_fairy_canopy', 'wall_pegboard'],
    aisles: [
      {
        id: 'od_camp',
        label: '极地露营应急架',
        kind: 'dry',
        localX: -1.7,
        localZ: 2.65,
        items: ['self_hotpot', 'water_jug', 'alarm_clock', 'chocolate_bar'],
        maxStock: 10,
      },
      {
        id: 'od_solar',
        label: '光伏储能展示柜',
        kind: 'hardware',
        localX: 1.7,
        localZ: 2.55,
        items: ['solar_module', 'battery_pack', 'gas_can', 'repair_toolbox'],
        maxStock: 10,
      },
      {
        id: 'od_gear',
        label: '户外防护净水架',
        kind: 'water',
        localX: 1.7,
        localZ: 0.7,
        items: ['water_case', 'n95_mask', 'armor_plate', 'medkit'],
        maxStock: 10,
      },
      {
        id: 'od_vault',
        label: '极地重装补给密库',
        kind: 'hardware',
        localX: -1.35,
        localZ: -2.4,
        items: ['solar_module', 'battery_pack', 'armor_plate', 'self_hotpot', 'water_case'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },

  // ==================== SOUTH ROW (facing: 'north', front wall at z = +7.0) ====================
  {
    id: 'snack_mart',
    name: '深夜食堂便利店',
    shortName: '零食便利',
    icon: '🍜',
    signTitle: '深夜食堂便利店',
    signSub: '24H SNACKS & HOTPOT',
    accentHex: '#ff6b6b',
    accentColor: 0xff6b6b,
    roofColor: 0x4f2e34,
    wallColor: 0xf0dfcc,
    floorStyle: 'diner',
    facing: 'north',
    wallHeight: 2.72,
    centerX: -6.9,
    centerZ: 10.8,
    width: 7.4,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 2.0,
    backroomLocalZ: 0.55,
    sideDoors: [
      {
        id: 'side_snack_east',
        wall: 'east',
        localZ: 2.1,
        width: 1.4,
        label: '后厨东侧小巷门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Kitchen counter half-wall separating West Late-Night Kitchen
      {
        id: 'sn_kitchen_screen',
        x1: -0.95,
        z1: -0.8,
        x2: -0.95,
        z2: 0.55,
        halfHeight: true,
      },
      // Back pantry partition (south side of shop)
      {
        id: 'sn_back_part',
        x1: -3.5,
        z1: 0.55,
        x2: 3.5,
        z2: 0.55,
        doorCenter: 0.0,
        doorWidth: 1.65,
        apocOnlyDoor: true,
      },
    ],
    zones: [
      { id: 'front', name: '24H 便利卖场', minLocalX: -0.9, maxLocalX: 3.6, minLocalZ: -3.7, maxLocalZ: 0.45 },
      {
        id: 'kitchen',
        name: '深夜关东煮厨房',
        minLocalX: -3.6,
        maxLocalX: -1.0,
        minLocalZ: -0.9,
        maxLocalZ: 0.45,
        discoveryOnly: true,
      },
      {
        id: 'pantry',
        name: '店员储藏暗间',
        minLocalX: -3.6,
        maxLocalX: 3.6,
        minLocalZ: 0.65,
        maxLocalZ: 3.7,
        discoveryOnly: true,
      },
    ],
    secretStash: {
      id: 'stash_snack_box',
      label: '老板私藏深夜零食箱',
      localX: -2.8,
      localZ: 1.2,
      rewardItems: ['self_hotpot', 'luosifen', 'chocolate_bar'],
      rewardCash: 95,
      apocOnly: true,
    },
    blueprintCratePos: { localX: 0.0, localZ: 2.95 },
    description: '暖红灯笼常亮的道路南侧便利屋，满架快乐水、螺蛳粉、自热火锅与深夜关东煮厨房，后间暗藏冷链美食！',
    blueprintPool: ['wall_cola_sign', 'wall_poster_retro', 'acc_lucky_cat', 'furn_vinyl_player'],
    aisles: [
      {
        id: 'sn_drinks',
        label: '24H 冰饮鲜果冷柜',
        kind: 'freezer',
        localX: -1.95,
        localZ: -2.35,
        items: ['iced_cola', 'orange_juice', 'fresh_strawberry', 'water_case'],
        maxStock: 10,
      },
      {
        id: 'sn_noodles',
        label: '深夜自热锅螺蛳粉架',
        kind: 'dry',
        localX: 1.95,
        localZ: -2.35,
        items: ['self_hotpot', 'hotpot_base', 'instant_noodles', 'luosifen'],
        maxStock: 10,
      },
      {
        id: 'sn_snacks',
        label: '薯片巧克力罐头架',
        kind: 'snack',
        localX: 1.95,
        localZ: -0.55,
        items: ['potato_chips', 'chocolate_bar', 'canned_peach', 'luncheon_meat'],
        maxStock: 10,
      },
      {
        id: 'sn_kitchen_cold',
        label: '后厨肥牛水饺冷柜',
        kind: 'freezer',
        localX: -1.95,
        localZ: 2.4,
        items: ['beef_rolls', 'shrimp_paste', 'frozen_dumplings', 'luncheon_meat', 'hotpot_base'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'sn_pantry_bulk',
        label: '店员暗库囤货架',
        kind: 'snack',
        localX: 1.95,
        localZ: 2.45,
        items: ['self_hotpot', 'iced_cola', 'fresh_strawberry', 'luosifen', 'chocolate_bar'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },

  {
    id: 'pet_cafe',
    name: '橘猫萌宠生活馆',
    shortName: '萌宠生活',
    icon: '🐾',
    signTitle: '橘猫萌宠生活馆',
    signSub: 'PET CAFE & TREATS',
    accentHex: '#ffca57',
    accentColor: 0xffca57,
    roofColor: 0x5c4632,
    wallColor: 0xf7ecd8,
    floorStyle: 'pet',
    facing: 'north',
    wallHeight: 2.72,
    centerX: 1.3,
    centerZ: 10.8,
    width: 6.6,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 1.9,
    backroomLocalZ: 0.6,
    sideDoors: [
      {
        id: 'side_pet_east',
        wall: 'east',
        localZ: 2.15,
        width: 1.4,
        label: '猫舍步行街侧门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Cozy grooming alcove screen on East Front
      {
        id: 'pet_groom_screen',
        x1: 0.8,
        z1: -0.8,
        x2: 0.8,
        z2: 0.6,
        halfHeight: true,
      },
      // South Owner's Cat Loft storeroom partition with west-offset doorway
      {
        id: 'pet_back_part',
        x1: -3.1,
        z1: 0.6,
        x2: 3.1,
        z2: 0.6,
        doorCenter: -1.35,
        doorWidth: 1.6,
        apocOnlyDoor: true,
      },
    ],
    zones: [
      { id: 'front', name: '萌宠咖啡前厅', minLocalX: -3.2, maxLocalX: 0.75, minLocalZ: -3.7, maxLocalZ: 0.5 },
      {
        id: 'grooming',
        name: '猫咪洗护美容角',
        minLocalX: 0.85,
        maxLocalX: 3.2,
        minLocalZ: -0.9,
        maxLocalZ: 0.5,
        discoveryOnly: true,
      },
      {
        id: 'cat_loft',
        name: '店主私藏猫窝后室',
        minLocalX: -3.2,
        maxLocalX: 3.2,
        minLocalZ: 0.7,
        maxLocalZ: 3.7,
        discoveryOnly: true,
      },
    ],
    secretStash: {
      id: 'stash_pet_tin',
      label: '橘猫罐头藏宝箱',
      localX: -0.05,
      localZ: 2.95,
      rewardItems: ['cat_can', 'pet_care_kit', 'game_cart'],
      rewardCash: 90,
      apocOnly: true,
    },
    blueprintCratePos: { localX: -1.75, localZ: 2.65 },
    description: '屋顶竖着大橘猫耳霓虹牌的温馨宠物馆！满仓高肉猫粮、驱虫膏与复古掌机卡带，后室直通十字步行街夜市！',
    blueprintPool: ['furn_cat_tree', 'acc_lucky_cat', 'acc_monstera', 'rug_cream_grid'],
    aisles: [
      {
        id: 'pet_food_rack',
        label: '高肉猫粮主食罐架',
        kind: 'snack',
        localX: -1.75,
        localZ: -2.3,
        items: ['cat_food', 'cat_can', 'pet_care_kit'],
        maxStock: 10,
      },
      {
        id: 'pet_treats',
        label: '甜食复古掌机角',
        kind: 'snack',
        localX: 1.75,
        localZ: -2.3,
        items: ['game_cart', 'chocolate_bar', 'potato_chips', 'fresh_strawberry'],
        maxStock: 10,
      },
      {
        id: 'pet_groom',
        label: '萌宠洗护毛巾架',
        kind: 'bath',
        localX: -1.75,
        localZ: -0.55,
        items: ['fluffy_towel', 'shampoo_set', 'pet_care_kit', 'disinfectant'],
        maxStock: 10,
      },
      {
        id: 'pet_loft_vault',
        label: '后室私藏猫粮卡带仓',
        kind: 'snack',
        localX: 1.5,
        localZ: 2.35,
        items: ['cat_food', 'cat_can', 'game_cart', 'fresh_strawberry', 'pet_care_kit'],
        maxStock: 12,
        backroomOnly: true,
      },
    ],
  },

  {
    id: 'bath_living',
    name: '暖居洗护百货坊',
    shortName: '洗护百货',
    icon: '🛁',
    signTitle: '暖居洗护百货坊',
    signSub: 'HOME · BATH & LIVING',
    accentHex: '#d58cff',
    accentColor: 0xd58cff,
    roofColor: 0x45385c,
    wallColor: 0xf2ebf7,
    floorStyle: 'bath',
    facing: 'north',
    wallHeight: 2.72,
    centerX: 11.8,
    centerZ: 10.8,
    width: 7.6,
    depth: 7.6,
    doorLocalX: 0,
    doorWidth: 2.0,
    backroomLocalZ: 0.55,
    sideDoors: [
      {
        id: 'side_bath_west',
        wall: 'west',
        localZ: -1.3,
        width: 1.4,
        label: '十字步行街展厅门',
        openPreApoc: true,
      },
      {
        id: 'side_bath_east',
        wall: 'east',
        localZ: 2.15,
        width: 1.4,
        label: '东街夜市后仓门',
        startsLocked: true,
      },
    ],
    internalWalls: [
      // Scandinavian showroom vignette divider on West Front
      {
        id: 'bl_studio_screen',
        x1: -0.95,
        z1: -0.55,
        x2: -0.95,
        z2: 0.55,
        halfHeight: true,
      },
      // South Bulk Stockroom partition
      {
        id: 'bl_back_part',
        x1: -3.6,
        z1: 0.55,
        x2: 3.6,
        z2: 0.55,
        doorCenter: 0.0,
        doorWidth: 1.7,
        apocOnlyDoor: true,
      },
    ],
    zones: [
      { id: 'front', name: '洗护纸品展厅', minLocalX: -0.9, maxLocalX: 3.7, minLocalZ: -3.7, maxLocalZ: 0.45 },
      {
        id: 'decor_studio',
        name: '北欧家居样板角',
        minLocalX: -3.7,
        maxLocalX: -1.0,
        minLocalZ: -0.65,
        maxLocalZ: 0.45,
        discoveryOnly: true,
      },
      {
        id: 'living_stock',
        name: '百货软装打包仓',
        minLocalX: -3.7,
        maxLocalX: 3.7,
        minLocalZ: 0.65,
        maxLocalZ: 3.7,
        discoveryOnly: true,
      },
    ],
    secretStash: {
      id: 'stash_living_chest',
      label: '设计师绝版样品箱',
      localX: -2.95,
      localZ: 1.2,
      rewardItems: ['decor_materials', 'shampoo_set', 'toilet_paper'],
      rewardCash: 110,
      apocOnly: true,
    },
    blueprintCratePos: { localX: -0.05, localZ: 2.95 },
    description: '横跨十字步行街与东侧辅道的穿堂生活馆！整墙加厚卷纸、香氛洗护与装潢建材，解锁东门可无缝穿行两条街道！',
    blueprintPool: ['rug_persian', 'acc_mushroom_lamp', 'furn_vinyl_player', 'wall_fairy_canopy', 'furn_cozy_sofa'],
    aisles: [
      {
        id: 'bl_paper',
        label: '顶天立地卷纸墙',
        kind: 'bath',
        localX: -1.95,
        localZ: -2.6,
        items: ['toilet_paper', 'fluffy_towel', 'water_case'],
        maxStock: 10,
      },
      {
        id: 'bl_spa',
        label: '香氛沐浴洗护柜',
        kind: 'bath',
        localX: 2.05,
        localZ: -2.35,
        items: ['shampoo_set', 'fluffy_towel', 'disinfectant', 'vitamin_pack'],
        maxStock: 10,
      },
      {
        id: 'bl_decor',
        label: '暖居装潢建材架',
        kind: 'hardware',
        localX: 2.05,
        localZ: -0.45,
        items: ['decor_materials', 'canned_peach', 'orange_juice', 'game_cart'],
        maxStock: 10,
      },
      {
        id: 'bl_stock_west',
        label: '后仓整提纸品墙',
        kind: 'bath',
        localX: -1.95,
        localZ: 2.35,
        items: ['toilet_paper', 'shampoo_set', 'fluffy_towel', 'water_case'],
        maxStock: 12,
        backroomOnly: true,
      },
      {
        id: 'bl_stock_east',
        label: '软装精品打包库',
        kind: 'hardware',
        localX: 1.85,
        localZ: 2.4,
        items: ['decor_materials', 'game_cart', 'fresh_strawberry', 'hydro_veggies'],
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
 * 8 reachable, non-overlapping golden treasure caches across all 7 shops (front-zone walkable even on
 * Pre-Apocalypse Days -3..-1, never behind an apocOnlyDoor shutter) + the SE Open-Air Night-Market Plaza.
 */
export const CLUE_STASH_POOL: ClueStashDef[] = [
  {
    id: 'clue_supermarket_cold',
    shopId: 'supermarket',
    locationId: 'supermarket',
    title: '仓储超市·冰鲜角密封军粮箱',
    hint: '社区仓储超市前厅冰鲜冷饮柜与熟食柜之间的内侧过道旁，藏着一只密封军粮补给箱！',
    x: -7.05,
    z: -3.25,
    rewardItems: ['beef_rolls', 'hotpot_base', 'water_jug', 'decor_materials'],
    rewardCash: 320,
  },
  {
    id: 'clue_pharmacy_rx',
    shopId: 'pharmacy',
    locationId: 'pharmacy',
    title: '24H药房·柜台前急救暗箱',
    hint: '24H 仁心大药房前厅玻璃处方台正前方，有人悄悄塞进了一只红十字封条急救暗箱！',
    x: 1.05,
    z: -2.65,
    rewardItems: ['medkit', 'antibiotics', 'n95_mask', 'decor_materials'],
    rewardCash: 340,
  },
  {
    id: 'clue_hardware_rack',
    shopId: 'hardware',
    locationId: 'hardware',
    title: '五金建材·货架旁防暴建材箱',
    hint: '铁匠铺五金建材前厅装甲钢板区与 DIY 装备铺之间靠北隔断墙旁，停着一只防暴建材箱！',
    x: 11.45,
    z: -3.3,
    rewardItems: ['armor_plate', 'battery_pack', 'decor_materials', 'repair_toolbox'],
    rewardCash: 380,
  },
  {
    id: 'clue_outdoor_solar',
    shopId: 'outdoor_depot',
    locationId: 'outdoor_depot',
    title: '极光能源站·太阳能储能秘匣',
    hint: '极光户外能源站东侧光伏储能展示柜与净水架之间的墙边，藏着一只极地储能秘匣！',
    x: 23.75,
    z: -1.48,
    rewardItems: ['solar_module', 'battery_pack', 'water_jug', 'self_hotpot'],
    rewardCash: 420,
  },
  {
    id: 'clue_snack_kitchen',
    shopId: 'snack_mart',
    locationId: 'snack_mart',
    title: '深夜食堂·后厨保温珍味箱',
    hint: '深夜食堂便利店西侧关东煮厨台与冰饮冷柜之间的过道里，留着一只暖烘烘的保温珍味箱！',
    x: -9.65,
    z: 9.62,
    rewardItems: ['beef_rolls', 'hotpot_base', 'self_hotpot', 'fresh_strawberry'],
    rewardCash: 280,
  },
  {
    id: 'clue_pet_lounge',
    shopId: 'pet_cafe',
    locationId: 'pet_cafe',
    title: '橘猫生活馆·猫窝旁暖心礼箱',
    hint: '橘猫萌宠生活馆东侧掌机零食架与猫咪洗护角之间，摆着一只贴满猫爪封条的暖心礼箱！',
    x: 3.55,
    z: 9.65,
    rewardItems: ['cat_can', 'game_cart', 'decor_materials', 'fresh_strawberry'],
    rewardCash: 260,
  },
  {
    id: 'clue_bath_studio',
    shopId: 'bath_living',
    locationId: 'bath_living',
    title: '暖居洗护坊·试香台限定建材匣',
    hint: '暖居洗护百货坊西侧北欧样板角与卷纸墙之间的展厅空地，藏着一只限定装潢建材礼匣！',
    x: 10.05,
    z: 9.65,
    rewardItems: ['decor_materials', 'shampoo_set', 'fluffy_towel', 'toilet_paper'],
    rewardCash: 300,
  },
  {
    id: 'clue_plaza_nightmarket',
    shopId: null,
    locationId: 'plaza',
    title: '老街夜市广场·角落应急秘宝箱',
    hint: '商业街东南角露天老街夜市广场西南侧灯光下，小吃摊与长椅之间藏着一只应急秘宝箱！',
    x: 19.65,
    z: 12.45,
    rewardItems: ['water_jug', 'medkit', 'hotpot_base', 'decor_materials'],
    rewardCash: 240,
  },
];

export const CLUE_STASH_MAP: Record<string, ClueStashDef> = CLUE_STASH_POOL.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<string, ClueStashDef>
);

/**
 * Resolves which physical commercial building contains world coordinate (x, z),
 * or null when walking along the open boulevard, cross-streets, or night-market plaza.
 */
export function getShopAtPosition(x: number, z: number): ShopId | null {
  for (const shop of SHOP_BUILDINGS) {
    const minX = shop.centerX - shop.width / 2 + 0.14;
    const maxX = shop.centerX + shop.width / 2 - 0.14;
    const minZ = shop.centerZ - shop.depth / 2 + (shop.facing === 'north' ? 0.1 : 0.14);
    const maxZ = shop.centerZ + shop.depth / 2 - (shop.facing === 'south' ? 0.1 : 0.14);
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return shop.id;
    }
  }
  return null;
}

/**
 * Returns the named sub-zone inside a shop for world coordinate (x, z), if any.
 */
export function getShopZoneAtPosition(shop: ShopBuildingDef, worldX: number, worldZ: number): ShopZoneDef | null {
  const lx = worldX - shop.centerX;
  const lz = worldZ - shop.centerZ;
  for (const zone of shop.zones) {
    if (lx >= zone.minLocalX && lx <= zone.maxLocalX && lz >= zone.minLocalZ && lz <= zone.maxLocalZ) {
      return zone;
    }
  }
  return null;
}
