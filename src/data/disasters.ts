import type { DecorationId } from './decorations';
import type { ItemId } from './items';
import type { ShopId } from './locations';

export type DisasterId = 'blizzard' | 'blackout' | 'drought' | 'acid_rain' | 'blood_moon';

export type WeatherVisualMode = 'clear_pre' | 'rain_calm' | DisasterId;

export interface ReadinessCheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

export interface DisasterSettlement {
  disasterId: DisasterId;
  passed: boolean;
  headline: string;
  summary: string;
  rewardText: string;
  newlyEarnedBadge: boolean;
}

export interface DisasterDef {
  id: DisasterId;
  name: string;
  shortName: string;
  icon: string;
  badgeTitle: string;
  durationDays: number;
  accentHex: string;
  forecastHeadline: string;
  forecastTip: string;
  recommendedShop: ShopId;
  activeHeadline: string;
  activeDesc: string;
  passedHeadline: string;
  passedStory: string;
  fallbackStory: string;
  rewardDecorId: DecorationId;
  fallbackRewardItems: Partial<Record<ItemId, number>>;
}

export const DISASTER_ORDER: DisasterId[] = [
  'blizzard',
  'blackout',
  'drought',
  'acid_rain',
  'blood_moon',
];

export const DISASTERS: DisasterDef[] = [
  {
    id: 'blizzard',
    name: '极寒暴雪',
    shortName: '极寒暴雪',
    icon: '❄️',
    badgeTitle: '❄️ 极寒火锅大师',
    durationDays: 2,
    accentHex: '#8ce8ff',
    forecastHeadline: '❄️ 明日气象预警：-30°C 极寒暴雪即将过境！',
    forecastTip: '提前备足 ≥3 天电力与火锅食材（或摆上暖光壁炉），暴雪天在家涮火锅幸福度飙升 1.6 倍！',
    recommendedShop: 'supermarket',
    activeHeadline: '❄️ 极寒暴雪来袭！窗外大雪纷飞，屋里暖炉飘香',
    activeDesc:
      '室外骤降至 -30°C、鹅毛大雪覆盖整条商业街，但你家双门冰柜恒温运转、客厅热气腾腾——快煮顿牛油火锅或泡个热水澡吧！',
    passedHeadline: '🏆 极寒暴雪圆满度过！解锁【❄️ 极寒火锅大师】',
    passedStory: '整整两天暴雪呼啸，你窝在暖黄灯火里涮肥牛、撸橘猫、泡泡泡浴，丝毫未被寒潮打扰！',
    fallbackStory:
      '暴雪终于放晴！虽然电力或热食略显紧张，但好在厚实货架与三级装甲门稳稳护住了全家安宁，快去商业街补齐储备吧！',
    rewardDecorId: 'furn_fireplace',
    fallbackRewardItems: { decor_materials: 2, beef_rolls: 2 },
  },
  {
    id: 'blackout',
    name: '全城大停电',
    shortName: '全城停电',
    icon: '⚡',
    badgeTitle: '⚡ 孤岛不夜堡',
    durationDays: 2,
    accentHex: '#ffd95e',
    forecastHeadline: '⚡ 明日电网预警：全城高压变电站过载，即将全面断电！',
    forecastTip:
      '快去【铁匠铺五金建材】多囤太阳能组件、储能电池或备用汽油桶（电力储备 ≥4 天），让安全屋成为漆黑夜里唯一的暖光灯塔！',
    recommendedShop: 'hardware',
    activeHeadline: '⚡ 全城大停电！整座城市陷入漆黑，唯独你家灯火通明',
    activeDesc:
      '远方闪电轰鸣、商业街路灯接连熄灭，唯有你的地下静音发电机与光伏阵列稳定供电，满仓冰柜依旧冷气十足！',
    passedHeadline: '🏆 全城停电完美通关！解锁【⚡ 孤岛不夜堡】',
    passedStory: '两天全城断电中，你的安全屋像孤岛上最温柔的暖黄灯塔，冷库雪花肥牛与冰镇可乐寸丝未化！',
    fallbackStory:
      '备用应急灯稳稳撑过了停电夜，安全屋所有库存完好无损！快趁放晴去五金店多囤几块太阳能板和电池吧！',
    rewardDecorId: 'wall_fairy_canopy',
    fallbackRewardItems: { solar_module: 1, decor_materials: 1 },
  },
  {
    id: 'drought',
    name: '市政断水荒',
    shortName: '市政断水',
    icon: '💧',
    badgeTitle: '💧 净水自由领主',
    durationDays: 2,
    accentHex: '#ffae5c',
    forecastHeadline: '💧 明日供水预警：市政净水厂停摆，全城即将断水！',
    forecastTip:
      '快去【社区仓储超市】后仓搬空整箱矿泉水与大桶水（净水储备 ≥5 天），断水期 1 箱水还能通过猫眼/电台溢价换取太阳能组件！',
    recommendedShop: 'supermarket',
    activeHeadline: '💧 市政断水荒！全城一水难求，你家蓝箱水墙顶天立地',
    activeDesc:
      '街区水龙头已彻底干涸，但你家机房 1000L 净水罐与整箱矿泉水堆满墙角——照常泡香氛泡泡浴，还能溢价用 1 箱水换稀有神装！',
    passedHeadline: '🏆 断水危机优雅通关！解锁【💧 净水自由领主】',
    passedStory: '在全城焦渴难耐的日子里，你家不仅实现饮水与热水澡自由，连小橘猫都喝上了冰凉甘甜的纯净水！',
    fallbackStory:
      '市政应急供水车缓缓驶过，虽然这两天略显省水，但屋里物资丝毫无损，快去超市后仓把矿泉水墙码满吧！',
    rewardDecorId: 'rug_matcha',
    fallbackRewardItems: { decor_materials: 2, fresh_strawberry: 2 },
  },
  {
    id: 'acid_rain',
    name: '酸雨毒雾',
    shortName: '酸雨毒雾',
    icon: '☣️',
    badgeTitle: '🌱 毒雾净土温室',
    durationDays: 2,
    accentHex: '#7dff59',
    forecastHeadline: '☣️ 明日环保预警：翠绿酸雨与腐蚀毒雾正在逼近街区！',
    forecastTip:
      '建议去【24H 仁心大药房】备齐防毒过滤口罩或医用消毒喷雾；酸雨期间 2F 阳光水培温室还将迎来 3+3 超额大丰收！',
    recommendedShop: 'pharmacy',
    activeHeadline: '☣️ 酸雨毒雾笼罩！全密封堡垒内花果飘香',
    activeDesc:
      '窗外飘起荧光绿酸雨与薄雾，幸好你家新风过滤与 2F 密封阳光温室完全隔绝污染——今天去 2F 现摘生菜与红颜草莓产量暴涨！',
    passedHeadline: '🏆 酸雨毒雾安心度过！解锁【🌱 毒雾净土温室】',
    passedStory: '酸雨渐渐散去，你家气闸消杀井井有条，二楼水培温室在毒雾天里照常结出满篮鲜甜草莓！',
    fallbackStory:
      '毒雾终于被夜风吹散，多亏密闭安全屋稳稳守护，货架物资毫发无损，记得去 24H 药房顺几盒防毒口罩与消毒喷雾！',
    rewardDecorId: 'acc_aroma_lamp',
    fallbackRewardItems: { n95_mask: 2, decor_materials: 2 },
  },
  {
    id: 'blood_moon',
    name: '红月尸潮',
    shortName: '红月尸潮',
    icon: '🧟',
    badgeTitle: '🛡️ 钢铁堡垒战神',
    durationDays: 2,
    accentHex: '#ff5e6c',
    forecastHeadline: '🧟 明日高危预警：猩红满月将现，游荡尸潮即将聚集街区！',
    forecastTip:
      '快去【铁匠铺五金建材】囤些装甲门加固钢板，并在气闸门按 F 保持耐久 ≥70%；守住红月还有门外遗落补给大箱！',
    recommendedShop: 'hardware',
    activeHeadline: '🧟 红月尸潮拍门！三级防盗装甲门纹丝不动',
    activeDesc:
      '猩红月光照亮雨夜，几波游荡丧尸咚咚拍打玄关装甲门却连漆皮都蹭不掉——屋里吃着火锅看猫眼监控，安全感爆棚！',
    passedHeadline: '🏆 红月尸潮完胜守城！解锁【🛡️ 钢铁堡垒战神】',
    passedStory: '黎明破晓、尸潮退散，三级防盗门巍然耸立！门外竟然还留下了逃散商队遗落的惊喜补给大箱！',
    fallbackStory:
      '红月终于褪去，虽然装甲门挨了几记闷响（耐久保底完好），但屋里一粒米都没少！快去五金店备好钢板把门修满吧！',
    rewardDecorId: 'wall_neon_stocked',
    fallbackRewardItems: { armor_plate: 2, decor_materials: 2 },
  },
];

export const DISASTER_MAP: Record<DisasterId, DisasterDef> = DISASTERS.reduce(
  (acc, disaster) => {
    acc[disaster.id] = disaster;
    return acc;
  },
  {} as Record<DisasterId, DisasterDef>
);
