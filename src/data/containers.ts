import type { ContainerKind } from './items';
import type { RoomId } from './rooms';

export interface ContainerDef {
  id: string;
  name: string;
  shortName: string;
  kind: ContainerKind;
  capacity: number;
  rows: string[];
  subtitle: string;
  roomId: RoomId;
  /** World tile coordinate (in 32px tiles inside SafeHouseScene) */
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
}

export const SAFE_HOUSE_CONTAINERS: ContainerDef[] = [
  {
    id: 'dry_1',
    name: '重型干货架 #1',
    shortName: '干货架1',
    kind: 'dry',
    capacity: 24,
    rows: ['大宗粮油层', '高能干粮层', '果味罐头层'],
    subtitle: '🌡️ 常温防潮 · 永久保质',
    roomId: 'dry_vault',
    tileX: 2.5,
    tileY: 2.6,
    widthTiles: 2.2,
    heightTiles: 2.4,
  },
  {
    id: 'dry_2',
    name: '重型干货架 #2',
    shortName: '干货架2',
    kind: 'dry',
    capacity: 24,
    rows: ['大宗粮油层', '高能干粮层', '果味罐头层'],
    subtitle: '🌡️ 常温防潮 · 永久保质',
    roomId: 'dry_vault',
    tileX: 5.0,
    tileY: 2.6,
    widthTiles: 2.2,
    heightTiles: 2.4,
  },
  {
    id: 'freezer_1',
    name: '商用双门大冰柜 #1',
    shortName: '冰柜1',
    kind: 'freezer',
    capacity: 32,
    rows: ['冷饮鲜果冰爽层', '生鲜肥牛鲜蔬层', '午餐肉水饺层', '自热火锅底料层'],
    subtitle: '❄️ -18°C 恒温通电保鲜中',
    roomId: 'cold_storage',
    tileX: 7.7,
    tileY: 2.6,
    widthTiles: 2.3,
    heightTiles: 2.6,
  },
  {
    id: 'freezer_2',
    name: '商用双门大冰柜 #2',
    shortName: '冰柜2',
    kind: 'freezer',
    capacity: 32,
    rows: ['冷饮鲜果冰爽层', '生鲜肥牛鲜蔬层', '午餐肉水饺层', '自热火锅底料层'],
    subtitle: '❄️ -18°C 恒温通电保鲜中',
    roomId: 'cold_storage',
    tileX: 10.3,
    tileY: 2.6,
    widthTiles: 2.3,
    heightTiles: 2.6,
  },
  {
    id: 'snack_1',
    name: '零食与橘猫展架',
    shortName: '零食猫粮',
    kind: 'snack',
    capacity: 34,
    rows: ['追剧零食层', '橘猫专属粮层', '精神娱乐藏品层'],
    subtitle: '🐾 宅家解压 + 橘猫幸福补给',
    roomId: 'living_lounge',
    tileX: 1.5,
    tileY: 6.4,
    widthTiles: 1.7,
    heightTiles: 2.5,
  },
  {
    id: 'water_1',
    name: '整箱矿泉水堆叠区',
    shortName: '整箱水区',
    kind: 'water',
    capacity: 24,
    rows: ['24瓶整箱矿泉水', '5L大桶纯净水'],
    subtitle: '💧 停水零焦虑 · 角落蓝箱水墙',
    roomId: 'utility_room',
    tileX: 2.6,
    tileY: 11.4,
    widthTiles: 2.2,
    heightTiles: 1.8,
  },
  {
    id: 'hardware_1',
    name: '能源与应急五金架',
    shortName: '能源五金',
    kind: 'hardware',
    capacity: 34,
    rows: ['发电油桶与光伏储能', '加固建材与工坊装备'],
    subtitle: '⚡ 发电机燃油 + 外出零元购装备',
    roomId: 'utility_room',
    tileX: 10.7,
    tileY: 11.4,
    widthTiles: 2.2,
    heightTiles: 1.8,
  },
  {
    id: 'med_1',
    name: '红十字医药柜',
    shortName: '医药柜',
    kind: 'med',
    capacity: 32,
    rows: ['急救与消炎药层', '防护口罩与保健层'],
    subtitle: '🩺 恒温避光 · 末日健康护盾',
    roomId: 'medbay_workshop',
    tileX: 12.6,
    tileY: 11.4,
    widthTiles: 2.0,
    heightTiles: 2.2,
  },
  {
    id: 'bath_1',
    name: '洗护纸品满仓墙',
    shortName: '洗浴纸库',
    kind: 'bath',
    capacity: 28,
    rows: ['加厚卷纸整提墙', '香氛洗护与浴巾层'],
    subtitle: '🛁 热水澡与纸品自由 · 极致反差治愈',
    roomId: 'spa_bathroom',
    tileX: 15.2,
    tileY: 11.4,
    widthTiles: 2.2,
    heightTiles: 2.2,
  },
];

export const CONTAINER_MAP: Record<string, ContainerDef> = SAFE_HOUSE_CONTAINERS.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<string, ContainerDef>
);
