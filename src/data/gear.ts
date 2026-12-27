export type WeaponId = 'baseball_bat' | 'fire_crowbar' | 'shock_baton';

export type ArmorId = 'none' | 'work_vest' | 'riot_plate' | 'tesla_suit';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  icon: string;
  price: number;
  barterCost: number;
  damage: number;
  range: number;
  arcRad: number;
  stunSec: number;
  knockback: number;
  cooldownSec: number;
  chainStunRadius?: number;
  accentHex: string;
  accentColor: number;
  description: string;
  tag: string;
}

export interface ArmorDef {
  id: ArmorId;
  name: string;
  shortName: string;
  icon: string;
  price: number;
  barterCost: number;
  repairPrice: number;
  maxShield: number;
  counterStunSec: number;
  aoeCounterRadius?: number;
  accentHex: string;
  accentColor: number;
  description: string;
  tag: string;
}

export const ALARM_PACK_PRICE = 120;
export const ALARM_PACK_QTY = 3;

/**
 * Curated non-firearm DIY melee weapons sold at the Commercial Street Hardware Gear Counter.
 */
export const WEAPONS: WeaponDef[] = [
  {
    id: 'baseball_bat',
    name: '木质棒球棍',
    shortName: '棒球棍',
    icon: '🏏',
    price: 0,
    barterCost: 0,
    damage: 1,
    range: 2.35,
    arcRad: 1.18,
    stunSec: 2.4,
    knockback: 1.35,
    cooldownSec: 1.05,
    accentHex: '#f5c77e',
    accentColor: 0xf5c77e,
    tag: '初始随身 · 轻便敲晕',
    description: '实心白蜡木棒球棍，握感趁手，挥击前向扇形即可把挡路慢速丧尸敲晕弹开。',
  },
  {
    id: 'fire_crowbar',
    name: '重型消防撬棍',
    shortName: '消防撬棍',
    icon: '⚒️',
    price: 680,
    barterCost: 4,
    damage: 2,
    range: 2.85,
    arcRad: 1.32,
    stunSec: 4.0,
    knockback: 1.9,
    cooldownSec: 1.2,
    accentHex: '#ff7a45',
    accentColor: 0xff7a45,
    tag: '高伤重击 · 强力击退',
    description: '五金店应急红钢消防撬棍，攻击距离更长、眩晕长达 4 秒，两下即可放倒游荡丧尸！',
  },
  {
    id: 'shock_baton',
    name: '高压电击防暴棍',
    shortName: '电击防暴棍',
    icon: '⚡',
    price: 1480,
    barterCost: 8,
    damage: 3,
    range: 3.25,
    arcRad: 1.48,
    stunSec: 5.2,
    knockback: 2.3,
    cooldownSec: 0.95,
    chainStunRadius: 2.2,
    accentHex: '#59ecff',
    accentColor: 0x59ecff,
    tag: '电弧连锁 · 瞬清丧尸',
    description: 'DIY 绝缘防暴电击棍，高频青蓝电弧一击放倒街头丧尸并连锁麻痹 2.2m 内周围目标！',
  },
];

export const WEAPON_MAP: Record<WeaponId, WeaponDef> = WEAPONS.reduce(
  (acc, weapon) => {
    acc[weapon.id] = weapon;
    return acc;
  },
  {} as Record<WeaponId, WeaponDef>
);

/**
 * Curated non-firearm protective DIY riot armors sold at the Commercial Street Hardware Gear Counter.
 */
export const ARMORS: ArmorDef[] = [
  {
    id: 'none',
    name: '日常休闲卫衣',
    shortName: '无护甲',
    icon: '🧥',
    price: 0,
    barterCost: 0,
    repairPrice: 0,
    maxShield: 0,
    counterStunSec: 0,
    accentHex: '#9aa8b8',
    accentColor: 0x9aa8b8,
    tag: '初始便装 · 需靠走位/弹反',
    description: '轻便舒适的居家卫衣，无额外防抓护盾，建议用 [Space] 举盾弹反或置办防身护具。',
  },
  {
    id: 'work_vest',
    name: '工装防抓护甲马甲',
    shortName: '工装护甲',
    icon: '🦺',
    price: 480,
    barterCost: 3,
    repairPrice: 120,
    maxShield: 3,
    counterStunSec: 0.6,
    accentHex: '#ffd24d',
    accentColor: 0xffd24d,
    tag: '3 点护盾 · 防抓零擦伤',
    description: '加厚帆布配反光缓冲衬垫的工装马甲，稳稳吸收 3 次抓挠并轻微震退来袭丧尸，告别擦伤掉货！',
  },
  {
    id: 'riot_plate',
    name: '防暴钢板护甲 + 头盔',
    shortName: '防暴钢甲',
    icon: '🛡️',
    price: 1180,
    barterCost: 6,
    repairPrice: 240,
    maxShield: 6,
    counterStunSec: 1.8,
    accentHex: '#63b8ff',
    accentColor: 0x63b8ff,
    tag: '6 点护盾 · 受击反震 1.8s',
    description: '重工合金钢板护胸搭配防暴工程头盔，吸收 6 次扑咬并将贴身丧尸反震晕眩 1.8 秒！',
  },
  {
    id: 'tesla_suit',
    name: '高压绝缘防暴套装',
    shortName: '高压防暴套',
    icon: '🔋',
    price: 2180,
    barterCost: 10,
    repairPrice: 380,
    maxShield: 9,
    counterStunSec: 3.0,
    aoeCounterRadius: 2.6,
    accentHex: '#4ef5ff',
    accentColor: 0x4ef5ff,
    tag: '9 点护盾 · 范围电击反震',
    description: '肩部集成脉冲放电线圈的终极 DIY 防暴套装！9 点护盾受击释放 2.6m 范围电击，震晕全场 3 秒！',
  },
];

export const ARMOR_MAP: Record<ArmorId, ArmorDef> = ARMORS.reduce(
  (acc, armor) => {
    acc[armor.id] = armor;
    return acc;
  },
  {} as Record<ArmorId, ArmorDef>
);

export {
  SNIPER_AMMO_PACK_COST,
  SNIPER_AMMO_PACK_COUNT,
  SNIPER_RIFLES,
  SNIPER_RIFLE_MAP,
  SNIPER_RIFLE_TIER,
  type SniperRifleDef,
  type SniperRifleId,
} from './rooftop';
