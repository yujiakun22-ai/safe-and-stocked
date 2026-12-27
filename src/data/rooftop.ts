export const ROOFTOP_BOUNDS = {
  deckY: 4.08,
  playerY: 4.12,
  ladderYardPos: { x: -10.55, z: 0.55 },
  ladderRoofSpawn: { x: -8.9, z: 0.55 },
  hatchRoofPos: { x: 3.15, z: 4.05 },
  solarPos: { x: -1.65, z: 1.55 },
  rainPos: { x: -7.7, z: -2.65 },
  conservatoryPos: { x: 5.2, z: 2.1 },
  sniperPerchPos: { x: -8.75, z: 1.35 },
  ammoCratePos: { x: -8.65, z: 2.75 },
  southWing: { minX: -9.55, maxX: 9.55, minZ: -0.05, maxZ: 5.0 },
  westNorthWing: { minX: -9.55, maxX: 2.1, minZ: -5.05, maxZ: 5.0 },
} as const;

export type SniperRifleId = 'air_hunter' | 'bolt_precision' | 'rail_sniper';

export interface SniperRifleDef {
  id: SniperRifleId;
  name: string;
  icon: string;
  desc: string;
  bodyDamage: number;
  headDamage: number;
  magSize: number;
  fireCooldown: number;
  reloadTime: number;
  zoomMaxFov: number;
  cashCost: number;
  barterCost: number;
  tracerHex: number;
}

export const SNIPER_RIFLES: SniperRifleDef[] = [
  {
    id: 'air_hunter',
    name: '🎯 气动猎手狙击枪',
    icon: '🎯',
    desc: '天台初始标配高压气动精准步枪，静音稳定、零成本上手，轻松压制山坡游荡丧尸！',
    bodyDamage: 55,
    headDamage: 120,
    magSize: 5,
    fireCooldown: 0.68,
    reloadTime: 1.15,
    zoomMaxFov: 13,
    cashCost: 0,
    barterCost: 0,
    tracerHex: 0xffe48a,
  },
  {
    id: 'bolt_precision',
    name: '🔭 精密栓动狙击枪',
    icon: '🔭',
    desc: '高倍光学镜精密栓动狙击枪，弹道凌厉、爆头伤害飙升，精准击退来犯武装掠夺者！',
    bodyDamage: 85,
    headDamage: 185,
    magSize: 6,
    fireCooldown: 0.54,
    reloadTime: 1.0,
    zoomMaxFov: 10.5,
    cashCost: 880,
    barterCost: 5,
    tracerHex: 0xfff0a8,
  },
  {
    id: 'rail_sniper',
    name: '⚡ 电磁导轨狙击步枪',
    icon: '⚡',
    desc: '太阳能蓄电驱动的电磁导轨狙击步枪，8 发大容量弹匣、极速循环与青蓝高能弹道，血月尸潮一枪定音！',
    bodyDamage: 130,
    headDamage: 260,
    magSize: 8,
    fireCooldown: 0.42,
    reloadTime: 0.85,
    zoomMaxFov: 9.0,
    cashCost: 1880,
    barterCost: 9,
    tracerHex: 0x8cf5dc,
  },
];

export const SNIPER_RIFLE_MAP: Record<SniperRifleId, SniperRifleDef> = SNIPER_RIFLES.reduce(
  (acc, rifle) => {
    acc[rifle.id] = rifle;
    return acc;
  },
  {} as Record<SniperRifleId, SniperRifleDef>
);

export const SNIPER_RIFLE_TIER: Record<SniperRifleId, 1 | 2 | 3> = {
  air_hunter: 1,
  bolt_precision: 2,
  rail_sniper: 3,
};

export const SNIPER_AMMO_PACK_COST = 160;
export const SNIPER_AMMO_PACK_COUNT = 10;

export type SniperEnemyKind = 'zombie' | 'raider' | 'raider_elite';

export interface RooftopPotSlot {
  id: string;
  species: 'rosemary' | 'mint' | 'aloe' | 'alpine_berry';
  label: string;
  icon: string;
  stage: 'growing' | 'ready';
  wateredToday: boolean;
}

export const ROOFTOP_POT_DEFAULTS: ReadonlyArray<RooftopPotSlot> = [
  {
    id: 'roof_pot_1',
    species: 'alpine_berry',
    label: '高山红浆果',
    icon: '🫐',
    stage: 'ready',
    wateredToday: false,
  },
  {
    id: 'roof_pot_2',
    species: 'rosemary',
    label: '高山迷迭香',
    icon: '🌿',
    stage: 'growing',
    wateredToday: false,
  },
  {
    id: 'roof_pot_3',
    species: 'mint',
    label: '山风薄荷盆',
    icon: '🍃',
    stage: 'growing',
    wateredToday: false,
  },
  {
    id: 'roof_pot_4',
    species: 'aloe',
    label: '高山库拉索芦荟',
    icon: '🪴',
    stage: 'growing',
    wateredToday: false,
  },
];

export function createInitialRooftopConservatory(): RooftopPotSlot[] {
  return ROOFTOP_POT_DEFAULTS.map((slot) => ({ ...slot }));
}

export interface RooftopStatus {
  solarCleanedToday: boolean;
  solarBonusPowerDays: number; // 1.5 default, 3.0 cleaned (0.5 in blizzard until cleared -> 2.5!)
  solarSnowBlocked: boolean;
  rainCoverClosed: boolean;
  rainHarvestedToday: boolean;
  rainBufferJugs: number; // 0..3 ready to drain into B1 water_1
  rainBonusWaterDays: number; // 1.0..2.5
  acidRainProtected: boolean;
  conservatorySlots: RooftopPotSlot[];
  conservatoryReadyCount: number;
  conservatoryCozyBonus: number; // +4..+12
  sniperRifleId: SniperRifleId;
  ownedSniperRifles: SniperRifleId[];
  sniperMag: number;
  sniperMagMax: number;
  sniperReserveAmmo: number;
  ammoCrateClaimedToday: boolean;
  totalSnipeKills: number;
  totalHeadshots: number;
  totalRaidersRepelled: number;
}
