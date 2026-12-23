export type RoomId =
  | 'airlock'
  | 'living_lounge'
  | 'dry_vault'
  | 'cold_storage'
  | 'utility_room'
  | 'greenhouse'
  | 'medbay_workshop'
  | 'spa_bathroom';

export interface RoomDef {
  id: RoomId;
  index: number;
  name: string;
  shortName: string;
  icon: string;
  glowHex: string;
  description: string;
  centerX: number;
  centerZ: number;
}

/**
 * 8-Room Single-Floor Mega-Fortress layout (4×2 grid):
 * Columns centered at x = -7.4, -2.4, 2.6, 7.5
 * Back row z = -3.1, front row z = 3.1
 */
export const SAFE_HOUSE_ROOMS: RoomDef[] = [
  {
    id: 'airlock',
    index: 1,
    name: '玄关装甲气闸间',
    shortName: '1.气闸',
    icon: '🚪',
    glowHex: '#ffba52',
    description: '三级防盗装甲气闸门、猫眼监控终端与快递拆箱过渡区，将屋外暴雨与丧尸牢牢隔绝。',
    centerX: -7.4,
    centerZ: 3.1,
  },
  {
    id: 'living_lounge',
    index: 2,
    name: '暖光火锅起居厅',
    shortName: '2.火锅厅',
    icon: '🍲',
    glowHex: '#ff9d42',
    description: '暖黄吊灯、咕嘟翻滚的牛油火锅桌、呼噜小橘猫与零食娱乐架，末日治愈核心区。',
    centerX: -2.4,
    centerZ: 3.1,
  },
  {
    id: 'dry_vault',
    index: 3,
    name: '大宗干货战备仓',
    shortName: '3.干货仓',
    icon: '🌾',
    glowHex: '#ffe099',
    description: '双排重型防潮货架阵列，堆满真空大米、压榨食用油、红烧泡面箱与冰糖黄桃罐头。',
    centerX: -7.4,
    centerZ: -3.1,
  },
  {
    id: 'cold_storage',
    index: 4,
    name: '恒温商用冷库房',
    shortName: '4.大冷库',
    icon: '❄️',
    glowHex: '#72e3ff',
    description: '-18°C 商用双门发光大冰柜矩阵，码齐雪花肥牛、冰镇红罐可乐与现摘鲜甜果蔬。',
    centerX: -2.4,
    centerZ: -3.1,
  },
  {
    id: 'utility_room',
    index: 5,
    name: '水电净水机房',
    shortName: '5.水电机房',
    icon: '⚡',
    glowHex: '#4ef0ff',
    description: '1000L 净水 IBC 罐、静音发电机、储能墙与蓝箱水墙，停水断电依旧灯火通明。',
    centerX: 2.6,
    centerZ: -3.1,
  },
  {
    id: 'greenhouse',
    index: 6,
    name: '阳光水培温室房',
    shortName: '6.水培温室',
    icon: '🌱',
    glowHex: '#e370ff',
    description: '全光谱紫红 LED 三层水培塔架，末日里每天现摘脆嫩生菜与温室红颜大草莓！',
    centerX: 7.5,
    centerZ: -3.1,
  },
  {
    id: 'medbay_workshop',
    index: 7,
    name: '医疗与电台工坊',
    shortName: '7.医疗工坊',
    icon: '📻',
    glowHex: '#63f59b',
    description: '红十字恒温医药柜、购物车扩容改装工坊与复古短波末日电台，集自救与易物于一身。',
    centerX: 2.6,
    centerZ: 3.1,
  },
  {
    id: 'spa_bathroom',
    index: 8,
    name: '恒温洗浴纸品间',
    shortName: '8.恒温卫浴',
    icon: '🛁',
    glowHex: '#ffd8b8',
    description: '暖光陶瓷泡泡浴缸与顶天立地加厚卷纸香氛洗护墙，末日实现热水澡与纸品自由！',
    centerX: 7.5,
    centerZ: 3.1,
  },
];

export const ROOM_MAP: Record<RoomId, RoomDef> = SAFE_HOUSE_ROOMS.reduce(
  (acc, room) => {
    acc[room.id] = room;
    return acc;
  },
  {} as Record<RoomId, RoomDef>
);
