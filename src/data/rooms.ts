export type SafeHouseFloor = 'ground' | 'basement';

/**
 * Spatial isolation mode on the hilltop ground estate:
 * - 'yard': player is outside in the Front Yard / South Path / Back Yard; Safe House roof & exterior walls stay closed, indoor rooms culled.
 * - 'interior': player is inside the 1F+2F Safe House; exterior roof lifts/hides and full indoor 1F+2F rooms are revealed.
 * - 'rooftop': player is up on the walkable flat tactical rooftop deck; exterior shell stays closed & outdoor estate remains live below while indoor rooms are culled.
 */
export type SafeHouseZone = 'yard' | 'interior' | 'rooftop';

export type RoomId =
  | 'front_yard'
  | 'back_yard'
  | 'rooftop'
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
  levelLabel: '庭院' | '1F' | '2F' | 'B1' | '天台';
  elevation: number;
  outdoor?: boolean;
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
 * Single source of truth for the expanded Hilltop Estate (Front Yard — Central Safe House — Back Yard)
 * surrounded by a 360° reinforced concrete security wall & high-voltage electric perimeter fence.
 */
export const ESTATE_BOUNDS = {
  fenceMinX: -18.0,
  fenceMaxX: 18.0,
  fenceMinZ: -6.4,
  fenceMaxZ: 6.65,
  gateX: -18.0,
  gateZ: 2.9,
  watchtowerX: -18.75,
  watchtowerZ: -2.2,
  houseMinX: -10.0,
  houseMaxX: 9.8,
  houseMinZ: -5.4,
  houseMaxZ: 5.4,
  frontDoorX: -10.0,
  frontDoorZ: 2.9,
  backDoorX: 10.0,
  backDoorZ: 0.55,
  frontYardMinX: -17.45,
  frontYardMaxX: -10.45,
  backYardMinX: 10.45,
  backYardMaxX: 17.45,
  yardMinZ: -5.75,
  yardMaxZ: 6.25,
  southPathMinZ: 5.65,
  southPathMaxZ: 6.3,
  frontYardSpawn: { x: -15.2, z: 2.9 },
  frontYardDoorOut: { x: -11.4, z: 2.9 },
  backYardSpawn: { x: 12.55, z: 1.55 },
  indoorFrontSpawn: { x: -8.75, z: 2.9 },
  indoorBackSpawn: { x: 8.85, z: 0.55 },
} as const;

/**
 * Expanded Hilltop Estate & Multi-Floor Safe House Layout:
 * - Outdoor Estate ('ground', zone='yard'): Front Yard (West) + Back Yard (East) + South Garden Path
 * - Indoor Ground ('ground', zone='interior'): 4 rooms on 1F (elevation = 0) + 2F Greenhouse Loft (elevation = 2.05)
 * - Basement ('basement'): 4 subterranean bunker rooms on B1 (elevation = 0)
 */
export const SAFE_HOUSE_ROOMS: RoomDef[] = [
  // ==================== OUTDOOR HILLTOP ESTATE (GROUND, YARD) ====================
  {
    id: 'front_yard',
    index: 0,
    floor: 'ground',
    levelLabel: '庭院',
    elevation: 0,
    outdoor: true,
    name: '山顶安全屋 · 前院',
    shortName: '前院',
    icon: '🌻',
    glowHex: '#5bbd7a',
    description: '防爆安全墙与高压电网环抱的山顶前院，回家先经由盘山闸门入园，可览堡垒全貌与未来菜地萌宠区。',
    centerX: -14.0,
    centerZ: 0.4,
    bounds: { minX: -17.9, maxX: -10.1, minZ: -6.0, maxZ: 6.5 },
  },
  {
    id: 'back_yard',
    index: 10,
    floor: 'ground',
    levelLabel: '庭院',
    elevation: 0,
    outdoor: true,
    name: '山顶安全屋 · 后院园林',
    shortName: '后院',
    icon: '🎋',
    glowHex: '#56b8a8',
    description: '东侧静谧隐世后花园，青石山泉池塘与原木盆栽露台被高压电网安稳守护，可经后门或南侧园路直达。',
    centerX: 14.0,
    centerZ: 0.4,
    bounds: { minX: 10.1, maxX: 17.9, minZ: -6.0, maxZ: 6.5 },
  },
  {
    id: 'rooftop',
    index: 11,
    floor: 'ground',
    levelLabel: '天台',
    elevation: 4.08,
    outdoor: true,
    name: '山顶安全屋 · 天台',
    shortName: '天台',
    icon: '🏔️',
    glowHex: '#5fa8d3',
    description: '高空露天战术天台：集合太阳能阵列、高空雨水收集塔、天台玻璃盆栽室与西侧高空狙击阵地！',
    centerX: -2.0,
    centerZ: 0.6,
    bounds: { minX: -9.8, maxX: 9.8, minZ: -5.2, maxZ: 5.2 },
  },

  // ==================== GROUND FLOOR INTERIOR (1F + 2F LOFT) ====================
  {
    id: 'airlock',
    index: 1,
    floor: 'ground',
    levelLabel: '1F',
    elevation: 0,
    name: '玄关装甲气闸间',
    shortName: '1F.气闸',
    icon: '🚪',
    glowHex: '#e69d45',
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
    glowHex: '#e8825a',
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
    glowHex: '#53b888',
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
    glowHex: '#e8a87c',
    description: '暖光陶瓷泡泡浴缸与顶天立地加厚卷纸香氛洗护墙，东侧玻璃后门直通静谧后院园林！',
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
    glowHex: '#8bc462',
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
    glowHex: '#d9a441',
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
    glowHex: '#5aaed6',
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
    glowHex: '#4fa8bd',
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
    glowHex: '#b68cd6',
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

export function isOutdoorRoom(roomId: RoomId | null | undefined): boolean {
  return roomId === 'front_yard' || roomId === 'back_yard';
}

export function isRooftopRoom(roomId: RoomId | null | undefined): boolean {
  return roomId === 'rooftop';
}

export function getRoomsByFloor(floor: SafeHouseFloor, includeOutdoor = false): RoomDef[] {
  return SAFE_HOUSE_ROOMS.filter(
    (room) => room.floor === floor && (includeOutdoor || !room.outdoor)
  );
}

export function getOutdoorYardRooms(): RoomDef[] {
  return SAFE_HOUSE_ROOMS.filter((room) => isOutdoorRoom(room.id));
}

/**
 * Resolves which room or outdoor yard/rooftop zone on the active SafeHouseFloor contains world coordinate (x, z).
 */
export function getRoomAtPosition(
  floor: SafeHouseFloor,
  x: number,
  z: number,
  zone: SafeHouseZone = 'interior'
): RoomId | null {
  if (floor === 'ground' && zone === 'rooftop') {
    return 'rooftop';
  }
  if (floor === 'ground' && zone === 'yard') {
    if (x <= ESTATE_BOUNDS.houseMinX) return 'front_yard';
    if (x >= ESTATE_BOUNDS.houseMaxX) return 'back_yard';
    return x < 0 ? 'front_yard' : 'back_yard';
  }
  for (const room of SAFE_HOUSE_ROOMS) {
    if (room.floor !== floor || room.outdoor) continue;
    const { minX, maxX, minZ, maxZ } = room.bounds;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      return room.id;
    }
  }
  return null;
}
