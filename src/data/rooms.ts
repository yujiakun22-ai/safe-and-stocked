export type SafeHouseFloor = 'ground' | 'basement';

export type RoomId =
  | 'airlock'
  | 'living_lounge'
  | 'medbay_workshop'
  | 'spa_bathroom'
  | 'greenhouse'
  | 'dry_vault'
  | 'cold_storage'
  | 'utility_room'
  | 'vault_lounge';

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoomDef {
  id: RoomId;
  index: number;
  floor: SafeHouseFloor;
  levelLabel: '1F' | '2F' | 'B1';
  elevation: number;
  name: string;
  shortName: string;
  icon: string;
  glowHex: string;
  description: string;
  centerX: number;
  centerZ: number;
  bounds: RoomBounds;
}

/**
 * Scheme 3A Multi-Floor Safe House Layout:
 * - Ground view ('ground'): 4 rooms on 1F (elevation = 0) + 2F Greenhouse Mezzanine Loft (elevation = 2.05)
 * - Basement view ('basement'): 4 subterranean bunker rooms on B1 (elevation = 0)
 */
export const SAFE_HOUSE_ROOMS: RoomDef[] = [
  // ==================== GROUND FLOOR VIEW (1F + 2F LOFT) ====================
  {
    id: 'airlock',
    index: 1,
    floor: 'ground',
    levelLabel: '1F',
    elevation: 0,
    name: '玄关装甲气闸间',
    shortName: '1F.气闸',
    icon: '🚪',
    glowHex: '#ffba52',
    description: '三级防盗装甲气闸门、猫眼监控终端与快递拆箱过渡区，将屋外暴雨与丧尸牢牢隔绝。',
    centerX: -7.6,
    centerZ: 2.8,
    bounds: { minX: -10.0, maxX: -5.2, minZ: 0.2, maxZ: 5.4 },
  },
  {
    id: 'living_lounge',
    index: 2,
    floor: 'ground',
    levelLabel: '1F',
    elevation: 0,
    name: '暖光火锅起居厅',
    shortName: '1F.火锅厅',
    icon: '🍲',
    glowHex: '#ff9d42',
    description: '暖黄吊灯、咕嘟翻滚的牛油火锅桌、呼噜小橘猫与零食娱乐架，末日治愈核心区。',
    centerX: -1.5,
    centerZ: 2.6,
    bounds: { minX: -5.2, maxX: 2.2, minZ: -0.4, maxZ: 5.4 },
  },
  {
    id: 'medbay_workshop',
    index: 3,
    floor: 'ground',
    levelLabel: '1F',
    elevation: 0,
    name: '医疗与电台工坊',
    shortName: '1F.医疗工坊',
    icon: '📻',
    glowHex: '#63f59b',
    description: '红十字恒温医药柜、购物车扩容改装工坊与复古短波末日电台，集自救与易物于一身。',
    centerX: -6.6,
    centerZ: -2.9,
    bounds: { minX: -10.0, maxX: -3.2, minZ: -5.4, maxZ: -0.4 },
  },
  {
    id: 'spa_bathroom',
    index: 4,
    floor: 'ground',
    levelLabel: '1F',
    elevation: 0,
    name: '恒温洗浴纸品间',
    shortName: '1F.恒温卫浴',
    icon: '🛁',
    glowHex: '#ffd8b8',
    description: '暖光陶瓷泡泡浴缸与顶天立地加厚卷纸香氛洗护墙，末日实现热水澡与纸品自由！',
    centerX: 6.0,
    centerZ: 2.9,
    bounds: { minX: 2.2, maxX: 9.8, minZ: 0.4, maxZ: 5.4 },
  },
  {
    id: 'greenhouse',
    index: 5,
    floor: 'ground',
    levelLabel: '2F',
    elevation: 2.05,
    name: '阳光水培温室房',
    shortName: '2F.阳光温室',
    icon: '🌱',
    glowHex: '#e370ff',
    description: '二层阁楼全光谱紫红 LED 三层水培塔架与观景露台，末日里每天现摘脆嫩生菜与温室红颜大草莓！',
    centerX: 6.1,
    centerZ: -2.9,
    bounds: { minX: 2.4, maxX: 9.8, minZ: -5.4, maxZ: -0.4 },
  },

  // ==================== BASEMENT FLOOR VIEW (B1 BUNKER) ====================
  {
    id: 'dry_vault',
    index: 6,
    floor: 'basement',
    levelLabel: 'B1',
    elevation: 0,
    name: '大宗干货战备仓',
    shortName: 'B1.干货仓',
    icon: '🌾',
    glowHex: '#ffe099',
    description: '双排重型防潮货架阵列，堆满真空大米、压榨食用油、红烧泡面箱与冰糖黄桃罐头。',
    centerX: -6.2,
    centerZ: -2.3,
    bounds: { minX: -9.6, maxX: -2.8, minZ: -4.8, maxZ: 0.2 },
  },
  {
    id: 'cold_storage',
    index: 7,
    floor: 'basement',
    levelLabel: 'B1',
    elevation: 0,
    name: '恒温商用冷库房',
    shortName: 'B1.大冷库',
    icon: '❄️',
    glowHex: '#72e3ff',
    description: '-18°C 商用双门发光大冰柜矩阵，码齐雪花肥牛、冰镇红罐可乐与现摘鲜甜果蔬。',
    centerX: 0.4,
    centerZ: -2.3,
    bounds: { minX: -2.8, maxX: 3.6, minZ: -4.8, maxZ: 0.2 },
  },
  {
    id: 'utility_room',
    index: 8,
    floor: 'basement',
    levelLabel: 'B1',
    elevation: 0,
    name: '水电净水机房',
    shortName: 'B1.水电机房',
    icon: '⚡',
    glowHex: '#4ef0ff',
    description: '1000L 净水 IBC 罐、静音发电机、储能墙与蓝箱水墙，停水断电依旧灯火通明。',
    centerX: 6.6,
    centerZ: -2.3,
    bounds: { minX: 3.6, maxX: 9.6, minZ: -4.8, maxZ: 0.2 },
  },
  {
    id: 'vault_lounge',
    index: 9,
    floor: 'basement',
    levelLabel: 'B1',
    elevation: 0,
    name: '地下影音收藏室',
    shortName: 'B1.地下藏室',
    icon: '🎮',
    glowHex: '#c78cff',
    description: '钢筋混凝土下的秘密影音与收藏角落，摆上街机、地毯与霓虹灯牌打造末日私密桃源。',
    centerX: 3.2,
    centerZ: 2.8,
    bounds: { minX: -3.2, maxX: 9.6, minZ: 0.8, maxZ: 4.8 },
  },
];

export const ROOM_MAP: Record<RoomId, RoomDef> = SAFE_HOUSE_ROOMS.reduce(
  (acc, room) => {
    acc[room.id] = room;
    return acc;
  },
  {} as Record<RoomId, RoomDef>
);

export function getRoomsByFloor(floor: SafeHouseFloor): RoomDef[] {
  return SAFE_HOUSE_ROOMS.filter((room) => room.floor === floor);
}

/**
 * Resolves which room on the active SafeHouseFloor contains world coordinate (x, z).
 * Returns null when standing in transition corridors, stairs, or elevator landings.
 */
export function getRoomAtPosition(floor: SafeHouseFloor, x: number, z: number): RoomId | null {
  for (const room of SAFE_HOUSE_ROOMS) {
    if (room.floor !== floor) continue;
    const { minX, maxX, minZ, maxZ } = room.bounds;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return room.id;
    }
  }
  return null;
}
