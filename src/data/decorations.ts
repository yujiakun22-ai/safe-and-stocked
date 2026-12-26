import type { RoomId, SafeHouseFloor } from './rooms';

export type DecorCategory = 'rug' | 'wall' | 'furniture' | 'accent';

export type DecorationId =
  // Rugs (5)
  | 'rug_persian'
  | 'rug_cream_grid'
  | 'rug_matcha'
  | 'rug_industrial'
  | 'rug_starry'
  // Wall (5)
  | 'wall_neon_stocked'
  | 'wall_poster_retro'
  | 'wall_pegboard'
  | 'wall_cola_sign'
  | 'wall_fairy_canopy'
  // Furniture (8)
  | 'furn_fireplace'
  | 'furn_cat_tree'
  | 'furn_vinyl_player'
  | 'furn_arcade'
  | 'furn_cozy_sofa'
  | 'furn_telescope'
  | 'furn_yard_swing'
  | 'furn_tea_pavilion'
  // Accent (6)
  | 'acc_monstera'
  | 'acc_lucky_cat'
  | 'acc_aroma_lamp'
  | 'acc_mushroom_lamp'
  | 'acc_stone_lantern'
  | 'acc_wind_chime';

export type DecorInteractionKind =
  | 'fireplace'
  | 'vinyl'
  | 'arcade'
  | 'cat_tree'
  | 'telescope'
  | 'swing'
  | 'tea_table';

export interface DecorationDef {
  id: DecorationId;
  name: string;
  category: DecorCategory;
  price: number;
  barterCost: number;
  cozyBonus: number;
  starterUnlocked?: boolean;
  interactive?: DecorInteractionKind;
  sourceHint: string;
  description: string;
}

export const DECOR_CATEGORY_LABELS: Record<DecorCategory, string> = {
  rug: '织物地毯',
  wall: '墙面灯牌',
  furniture: '氛围大件',
  accent: '治愈摆件',
};

export const DECORATIONS: DecorationDef[] = [
  // ==================== RUGS (5) ====================
  {
    id: 'rug_persian',
    name: '酒红复古波斯绒毯',
    category: 'rug',
    price: 360,
    barterCost: 1,
    cozyBonus: 8,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 经典暖宅标配',
    description: '厚实流苏酒红暗纹绒毯，一铺上立刻让火锅客厅拥有电影级暖意。',
  },
  {
    id: 'rug_cream_grid',
    name: '奶油棋盘格软绒毯',
    category: 'rug',
    price: 320,
    barterCost: 1,
    cozyBonus: 6,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 日系治愈风',
    description: '奶白与燕麦色交织的蓬松长毛地毯，光脚踩上去像陷进刚烤好的吐司。',
  },
  {
    id: 'rug_matcha',
    name: '抹茶苔藓圆绒毯',
    category: 'rug',
    price: 460,
    barterCost: 1,
    cozyBonus: 9,
    sourceHint: '末日前网购 ¥460 / 末日易物 1 份',
    description: '柔软青苔绿手工簇绒地毯，搭恒温卫浴或温室露台都超清爽治愈。',
  },
  {
    id: 'rug_industrial',
    name: '警戒黄黑重工防滑垫',
    category: 'rug',
    price: 420,
    barterCost: 1,
    cozyBonus: 8,
    sourceHint: '末日前网购 ¥420 / 末日易物 1 份',
    description: '耐磨橡胶警示条纹地垫，铺在装甲气闸间或地下藏室硬核感瞬间拉满。',
  },
  {
    id: 'rug_starry',
    name: '夜空星月天鹅绒毯',
    category: 'rug',
    price: 680,
    barterCost: 1,
    cozyBonus: 12,
    sourceHint: '末日前网购 ¥680 / 末日易物 1 份',
    description: '深靛蓝底色织入金丝星辰与弯月，让地下藏室像私人深夜天文馆。',
  },

  // ==================== WALL (5) ====================
  {
    id: 'wall_poster_retro',
    name: '复古末日居家海报组',
    category: 'wall',
    price: 340,
    barterCost: 1,
    cozyBonus: 6,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 怀旧胶片画框',
    description: '三联实木框复古印刷画，描绘夕阳海滩与满仓美食，宅家看了心情舒畅。',
  },
  {
    id: 'wall_pegboard',
    name: '战术洞洞板收纳墙',
    category: 'wall',
    price: 520,
    barterCost: 1,
    cozyBonus: 8,
    sourceHint: '末日前网购 ¥520 / 末日易物 1 份',
    description: '挂满扳手、手电、备忘便签与战术钥匙扣，工坊强迫症玩家极致狂喜。',
  },
  {
    id: 'wall_cola_sign',
    name: '冰镇红罐复古铁皮牌',
    category: 'wall',
    price: 760,
    barterCost: 1,
    cozyBonus: 11,
    sourceHint: '末日前网购 ¥760 / 末日易物 1 份',
    description: '带一圈暖白灯泡的经典美式红白可乐灯牌，和满仓肥宅快乐水绝配。',
  },
  {
    id: 'wall_fairy_canopy',
    name: '流星暖白氛围灯帘',
    category: 'wall',
    price: 860,
    barterCost: 2,
    cozyBonus: 13,
    sourceHint: '末日前网购 ¥860 / 末日易物 2 份',
    description: '垂坠式微光铜线瀑布灯串，轻轻摇曳出最柔软的末日安全感。',
  },
  {
    id: 'wall_neon_stocked',
    name: '“FULL STOCK”霓虹灯牌',
    category: 'wall',
    price: 980,
    barterCost: 2,
    cozyBonus: 14,
    sourceHint: '末日前网购 ¥980 / 末日易物 2 份',
    description: '粉青双色手工玻璃霓虹管，在暴雨夜里闪耀“满仓无忧”的终极浪漫！',
  },

  // ==================== FURNITURE (6) ====================
  {
    id: 'furn_cozy_sofa',
    name: '云朵灯芯绒懒人沙发',
    category: 'furniture',
    price: 680,
    barterCost: 1,
    cozyBonus: 10,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 软糯靠枕组合',
    description: '宽大焦糖橘灯芯绒双人沙发配格纹毛毯，吃完火锅一头栽进去就不想起来。',
  },
  {
    id: 'furn_cat_tree',
    name: '实木多层通天猫爬架',
    category: 'furniture',
    price: 880,
    barterCost: 2,
    cozyBonus: 13,
    interactive: 'cat_tree',
    sourceHint: '末日前网购 ¥880 / 末日易物 2 份 · 可互动',
    description: '剑麻抓柱、毛绒太空舱与顶层猫窝一应俱全，点击还能看小橘猫撒欢！',
  },
  {
    id: 'furn_vinyl_player',
    name: '胡桃木黑胶唱片机柜',
    category: 'furniture',
    price: 960,
    barterCost: 2,
    cozyBonus: 14,
    interactive: 'vinyl',
    sourceHint: '末日前网购 ¥960 / 末日易物 2 份 · 可开关播歌',
    description: '复古黑胶转盘配整柜绝版唱片，点击播放温暖爵士 Lo-Fi 治愈一整晚。',
  },
  {
    id: 'furn_telescope',
    name: '黄铜折射观景望远镜',
    category: 'furniture',
    price: 1080,
    barterCost: 2,
    cozyBonus: 14,
    interactive: 'telescope',
    sourceHint: '末日前网购 ¥1,080 / 末日易物 2 份 · 可观景互动',
    description: '胡桃木三脚架配抛光黄铜镜筒，摆在 2F 温室露台俯瞰雨夜星空超有氛围！',
  },
  {
    id: 'furn_fireplace',
    name: '复古铁艺模拟壁炉',
    category: 'furniture',
    price: 1280,
    barterCost: 2,
    cozyBonus: 16,
    interactive: 'fireplace',
    sourceHint: '末日前网购 ¥1,280 / 末日易物 2 份 · 可开关炉火',
    description: '拟真跳动橘红柴火搭配恒温暖风与松木噼啪声，点击即可开关炉火！',
  },
  {
    id: 'furn_arcade',
    name: '经典像素双打街机框体',
    category: 'furniture',
    price: 1400,
    barterCost: 2,
    cozyBonus: 18,
    interactive: 'arcade',
    sourceHint: '末日前网购 ¥1,400 / 末日易物 2 份 · 可玩街机互动',
    description: '自带发光顶灯箱与清脆微动摇杆的复古街机，放入 B1 地下藏室秒变私人电玩厅！',
  },
  {
    id: 'furn_yard_swing',
    name: '原木庭院秋千',
    category: 'furniture',
    price: 820,
    barterCost: 2,
    cozyBonus: 14,
    starterUnlocked: true,
    interactive: 'swing',
    sourceHint: '初始赠送 · 山顶庭院可摇晃互动',
    description: '温暖雪松 A 字木架配焦糖条纹坐垫与麻绳吊索，摆在前院或后院吹着山风摇晃超治愈！',
  },
  {
    id: 'furn_tea_pavilion',
    name: '露天遮阳茶座',
    category: 'furniture',
    price: 940,
    barterCost: 2,
    cozyBonus: 15,
    interactive: 'tea_table',
    sourceHint: '末日前网购 ¥940 / 末日易物 2 份 · 可品茗互动',
    description: '奶油帆布遮阳伞配原木圆桌与青瓷茶具，坐在后院池畔或前院菜地旁泡壶热茶惬意十足！',
  },

  // ==================== ACCENT (6) ====================
  {
    id: 'acc_monstera',
    name: '陶盆大叶龟背竹',
    category: 'accent',
    price: 320,
    barterCost: 1,
    cozyBonus: 6,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 生机室内绿植',
    description: '油亮翠绿的裂叶龟背竹种在暖陶素盆里，给末日堡垒添一抹鲜活绿意。',
  },
  {
    id: 'acc_lucky_cat',
    name: '太阳能招财大橘摆件',
    category: 'accent',
    price: 480,
    barterCost: 1,
    cozyBonus: 9,
    sourceHint: '末日前网购 ¥480 / 末日易物 1 份',
    description: '不停摇着圆润小爪子的陶瓷大橘猫，保佑每次扫货满载而归、货架永不空仓。',
  },
  {
    id: 'acc_aroma_lamp',
    name: '琥珀玻璃融蜡香薰灯',
    category: 'accent',
    price: 560,
    barterCost: 1,
    cozyBonus: 10,
    sourceHint: '末日前网购 ¥560 / 末日易物 1 份',
    description: '暖金卤素微光缓缓融化白桃乌龙香薰蜡烛，泡澡或追剧时氛围直接拉满。',
  },
  {
    id: 'acc_mushroom_lamp',
    name: '奶油玻璃蘑菇落地灯',
    category: 'accent',
    price: 640,
    barterCost: 1,
    cozyBonus: 11,
    sourceHint: '末日前网购 ¥640 / 末日易物 1 份',
    description: '中古风乳白玻璃圆顶蘑菇小夜灯，散发柔焦奶油光晕，角落瞬间变得超高级。',
  },
  {
    id: 'acc_stone_lantern',
    name: '暖光庭院石灯笼',
    category: 'accent',
    price: 460,
    barterCost: 1,
    cozyBonus: 10,
    starterUnlocked: true,
    sourceHint: '初始赠送 · 停电夜自发光庭院氛围',
    description: '青石手工雕琢的日式雪见石灯笼，内嵌暖金节能灯芯，停电夜里为山顶前后院点亮温柔微光。',
  },
  {
    id: 'acc_wind_chime',
    name: '晴天风铃花架',
    category: 'accent',
    price: 540,
    barterCost: 1,
    cozyBonus: 11,
    sourceHint: '末日前网购 ¥540 / 末日易物 1 份',
    description: '原木拱门小花架垂挂彩绘玻璃风铃与藤蔓繁花，山风拂过轻轻晃动出治愈清音。',
  },
];

export const DECORATION_MAP: Record<DecorationId, DecorationDef> = DECORATIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<DecorationId, DecorationDef>
);

export interface DecorSlotDef {
  id: string;
  name: string;
  roomId: RoomId;
  floor: SafeHouseFloor;
  outdoor?: boolean;
  category: DecorCategory;
  x: number;
  y: number;
  z: number;
  defaultRotY: number;
  defaultDecorId?: DecorationId;
}

/**
 * 21 carefully positioned decoration slots across Ground Interior (12), Outdoor Estate Yards (4), and Basement (5).
 * Every wall slot is flush against a tall solid backing wall for 3D alignment in SafeHouseDiorama:
 * - slot_lounge_wall: mounted on 1F living_lounge north feature wall spanning x ∈ [-5.2, -2.2], z = -0.4, height 2.65
 * - slot_lounge_fireplace: sits right in front of that 1F living_lounge north feature wall, facing south into hotpot lounge
 * - slot_workshop_wall: flush on 1F tall north back wall at z = -5.45
 * - slot_b1_bunker_wall: flush on B1 tall east right wall at x = +9.6 (facing -X into vault_lounge)
 * - slot_b1_dry_wall: flush on B1 tall north back wall at z = -4.85
 */
export const DECOR_SLOTS: DecorSlotDef[] = [
  // ==================== GROUND (1F y=0 & 2F y=2.05) ====================
  {
    id: 'slot_lounge_rug',
    name: '火锅厅中央地毯位',
    roomId: 'living_lounge',
    floor: 'ground',
    category: 'rug',
    x: -1.8,
    y: 0.01,
    z: 2.85,
    defaultRotY: 0,
    defaultDecorId: 'rug_persian',
  },
  {
    id: 'slot_lounge_fireplace',
    name: '火锅厅背景墙主位',
    roomId: 'living_lounge',
    floor: 'ground',
    category: 'furniture',
    x: -3.2,
    y: 0,
    z: 0.3,
    defaultRotY: 0,
  },
  {
    id: 'slot_lounge_corner',
    name: '火锅厅东侧休闲位',
    roomId: 'living_lounge',
    floor: 'ground',
    category: 'furniture',
    x: 0.95,
    y: 0,
    z: 3.65,
    defaultRotY: -0.65,
    defaultDecorId: 'furn_cozy_sofa',
  },
  {
    id: 'slot_lounge_wall',
    name: '火锅厅北墙装饰位',
    roomId: 'living_lounge',
    floor: 'ground',
    category: 'wall',
    // Flush on 1F living_lounge north feature wall (x ∈ [-5.2, -2.2], z = -0.4, height = 2.65)
    x: -3.2,
    y: 1.72,
    z: -0.22,
    defaultRotY: 0,
    defaultDecorId: 'wall_poster_retro',
  },
  {
    id: 'slot_lounge_accent',
    name: '火锅厅边角绿植位',
    roomId: 'living_lounge',
    floor: 'ground',
    category: 'accent',
    x: 1.35,
    y: 0,
    z: 1.35,
    defaultRotY: -0.4,
    defaultDecorId: 'acc_monstera',
  },
  {
    id: 'slot_airlock_rug',
    name: '气闸玄关地垫位',
    roomId: 'airlock',
    floor: 'ground',
    category: 'rug',
    x: -7.6,
    y: 0.01,
    z: 4.15,
    defaultRotY: 0,
  },
  {
    id: 'slot_workshop_wall',
    name: '医疗工坊北墙位',
    roomId: 'medbay_workshop',
    floor: 'ground',
    category: 'wall',
    // Flush on 1F tall north back wall (z = -5.45)
    x: -6.5,
    y: 2.2,
    z: -5.18,
    defaultRotY: 0,
  },
  {
    id: 'slot_workshop_accent',
    name: '医疗工坊窗边摆件位',
    roomId: 'medbay_workshop',
    floor: 'ground',
    category: 'accent',
    x: -9.15,
    y: 0,
    z: -2.0,
    defaultRotY: 0.4,
  },
  {
    id: 'slot_spa_rug',
    name: '恒温卫浴脚垫位',
    roomId: 'spa_bathroom',
    floor: 'ground',
    category: 'rug',
    x: 5.95,
    y: 0.01,
    z: 3.3,
    defaultRotY: 0,
  },
  {
    id: 'slot_spa_accent',
    name: '恒温卫浴香氛角',
    roomId: 'spa_bathroom',
    floor: 'ground',
    category: 'accent',
    x: 8.95,
    y: 0,
    z: 1.55,
    defaultRotY: -0.45,
  },
  {
    id: 'slot_loft_furniture',
    name: '2F 温室观景角主位',
    roomId: 'greenhouse',
    floor: 'ground',
    category: 'furniture',
    x: 8.55,
    y: 2.05,
    z: -2.85,
    defaultRotY: -0.6,
  },
  {
    id: 'slot_loft_accent',
    name: '2F 温室栏杆摆件位',
    roomId: 'greenhouse',
    floor: 'ground',
    category: 'accent',
    x: 3.2,
    y: 2.05,
    z: -2.1,
    defaultRotY: 0.35,
  },

  // ==================== OUTDOOR ESTATE YARDS (Front & Back Yard, y=0) ====================
  {
    id: 'slot_front_yard_furn',
    name: '前院暖阳休闲位',
    roomId: 'front_yard',
    floor: 'ground',
    outdoor: true,
    category: 'furniture',
    x: -13.85,
    y: 0,
    z: 0.45,
    defaultRotY: 0,
  },
  {
    id: 'slot_front_yard_accent',
    name: '前院花径迎宾位',
    roomId: 'front_yard',
    floor: 'ground',
    outdoor: true,
    category: 'accent',
    x: -16.85,
    y: 0,
    z: 0.72,
    defaultRotY: 0.45,
  },
  {
    id: 'slot_back_yard_furn',
    name: '后院水畔茶憩位',
    roomId: 'back_yard',
    floor: 'ground',
    outdoor: true,
    category: 'furniture',
    x: 14.2,
    y: 0,
    z: 5.82,
    defaultRotY: -0.25,
  },
  {
    id: 'slot_back_yard_accent',
    name: '后院石径幽境位',
    roomId: 'back_yard',
    floor: 'ground',
    outdoor: true,
    category: 'accent',
    x: 15.15,
    y: 0,
    z: 0.85,
    defaultRotY: -0.45,
  },

  // ==================== BASEMENT (B1 y=0) ====================
  {
    id: 'slot_b1_vault_rug',
    name: 'B1 地下藏室地毯位',
    roomId: 'vault_lounge',
    floor: 'basement',
    category: 'rug',
    x: 2.6,
    y: 0.01,
    z: 2.9,
    defaultRotY: 0,
  },
  {
    id: 'slot_b1_vault_furn',
    name: 'B1 地下藏室娱乐主位',
    roomId: 'vault_lounge',
    floor: 'basement',
    category: 'furniture',
    x: 6.8,
    y: 0,
    z: 2.75,
    defaultRotY: -0.55,
  },
  {
    id: 'slot_b1_bunker_wall',
    name: 'B1 地下藏室东墙灯牌位',
    roomId: 'vault_lounge',
    floor: 'basement',
    category: 'wall',
    // Flush on B1 tall east wall (x = +9.6), rotated -PI/2 to face left into vault_lounge
    x: 9.28,
    y: 2.15,
    z: 2.8,
    defaultRotY: -Math.PI / 2,
  },
  {
    id: 'slot_b1_vault_accent',
    name: 'B1 地下藏室氛围摆件位',
    roomId: 'vault_lounge',
    floor: 'basement',
    category: 'accent',
    x: 0.2,
    y: 0,
    z: 3.8,
    defaultRotY: 0.3,
  },
  {
    id: 'slot_b1_dry_wall',
    name: 'B1 干货仓后墙牌位',
    roomId: 'dry_vault',
    floor: 'basement',
    category: 'wall',
    // Flush on B1 tall north back wall (z = -4.85)
    x: -6.4,
    y: 2.35,
    z: -4.62,
    defaultRotY: 0,
  },
];

export const DECOR_SLOT_MAP: Record<string, DecorSlotDef> = DECOR_SLOTS.reduce(
  (acc, slot) => {
    acc[slot.id] = slot;
    return acc;
  },
  {} as Record<string, DecorSlotDef>
);
