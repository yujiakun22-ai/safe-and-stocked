export type ContainerKind = 'freezer' | 'dry' | 'snack' | 'water' | 'hardware' | 'med' | 'bath';

export type ItemId =
  | 'iced_cola'
  | 'orange_juice'
  | 'fresh_strawberry'
  | 'beef_rolls'
  | 'shrimp_paste'
  | 'hydro_veggies'
  | 'luncheon_meat'
  | 'frozen_dumplings'
  | 'self_hotpot'
  | 'hotpot_base'
  | 'rice_sack'
  | 'cooking_oil'
  | 'instant_noodles'
  | 'canned_peach'
  | 'potato_chips'
  | 'luosifen'
  | 'chocolate_bar'
  | 'cat_food'
  | 'cat_can'
  | 'game_cart'
  | 'water_case'
  | 'water_jug'
  | 'gas_can'
  | 'battery_pack'
  | 'alarm_clock'
  | 'medkit'
  | 'antibiotics'
  | 'toilet_paper'
  | 'shampoo_set'
  | 'fluffy_towel';

export interface ItemDef {
  id: ItemId;
  name: string;
  category: ContainerKind;
  shelfRow: number; // 0 = top tier, increasing downwards
  price: number;
  bulkQty: number;
  bulkPrice: number;
  foodDays: number;
  waterDays: number;
  powerDays: number;
  moodBonus: number;
  hotpotIngredient?: boolean;
  petTreat?: boolean;
  description: string;
}

export const ITEMS: ItemDef[] = [
  // ==================== 商用双门大冰柜 (10种，4层) ====================
  {
    id: 'iced_cola',
    name: '冰镇红罐可乐',
    category: 'freezer',
    shelfRow: 0,
    price: 38,
    bulkQty: 6,
    bulkPrice: 198,
    foodDays: 0.1,
    waterDays: 0.9,
    powerDays: 0,
    moodBonus: 8,
    hotpotIngredient: true,
    description: '冰柜顶层整排码齐的快乐水，末日吃火锅配一口直接封神。',
  },
  {
    id: 'orange_juice',
    name: '冰鲜纯橙汁',
    category: 'freezer',
    shelfRow: 0,
    price: 45,
    bulkQty: 6,
    bulkPrice: 235,
    foodDays: 0.2,
    waterDays: 1.0,
    powerDays: 0,
    moodBonus: 6,
    description: '补充维生素 C 的冰凉果汁，断电前冰柜常备饮品。',
  },
  {
    id: 'fresh_strawberry',
    name: '温室红颜草莓',
    category: 'freezer',
    shelfRow: 0,
    price: 95,
    bulkQty: 4,
    bulkPrice: 340,
    foodDays: 0.8,
    waterDays: 0.4,
    powerDays: 0,
    moodBonus: 15,
    description: '全光谱补光灯下熟透的红颜大草莓，末日也能稳稳实现鲜果自由！',
  },
  {
    id: 'beef_rolls',
    name: '雪花肥牛卷',
    category: 'freezer',
    shelfRow: 1,
    price: 128,
    bulkQty: 4,
    bulkPrice: 460,
    foodDays: 1.4,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 14,
    hotpotIngredient: true,
    description: '红白相间的大理石纹肥牛托盘，双门大冰柜里的灵魂主角！',
  },
  {
    id: 'shrimp_paste',
    name: '鲜嫩毛肚虾滑',
    category: 'freezer',
    shelfRow: 1,
    price: 110,
    bulkQty: 4,
    bulkPrice: 398,
    foodDays: 1.2,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 12,
    hotpotIngredient: true,
    description: '冰鲜冷链锁住 Q 弹口感，雨夜在家涮火锅奢侈感拉满。',
  },
  {
    id: 'hydro_veggies',
    name: '水培脆嫩生菜',
    category: 'freezer',
    shelfRow: 1,
    price: 60,
    bulkQty: 4,
    bulkPrice: 210,
    foodDays: 1.2,
    waterDays: 0.3,
    powerDays: 0,
    moodBonus: 10,
    hotpotIngredient: true,
    description: '自家水培温室现摘的翠绿脆生菜，冰鲜保脆，涮火锅解腻绝配！',
  },
  {
    id: 'luncheon_meat',
    name: '火腿午餐肉罐头',
    category: 'freezer',
    shelfRow: 2,
    price: 68,
    bulkQty: 6,
    bulkPrice: 360,
    foodDays: 1.8,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 7,
    hotpotIngredient: true,
    description: '末日硬通货！煎着吃、泡面配、涮火锅样样全能。',
  },
  {
    id: 'frozen_dumplings',
    name: '三鲜速冻水饺',
    category: 'freezer',
    shelfRow: 2,
    price: 58,
    bulkQty: 5,
    bulkPrice: 260,
    foodDays: 1.5,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 6,
    description: '一袋顶两顿，懒得开大锅时煮一碗热气腾腾。',
  },
  {
    id: 'self_hotpot',
    name: '麻辣自热小火锅',
    category: 'freezer',
    shelfRow: 3,
    price: 75,
    bulkQty: 6,
    bulkPrice: 399,
    foodDays: 1.3,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 11,
    hotpotIngredient: true,
    description: '哪怕临时停电也能靠冷水发热包吃上冒热气的牛油火锅。',
  },
  {
    id: 'hotpot_base',
    name: '醇厚牛油底料',
    category: 'freezer',
    shelfRow: 3,
    price: 42,
    bulkQty: 6,
    bulkPrice: 220,
    foodDays: 0.6,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 9,
    hotpotIngredient: true,
    description: '窗外下冷雨、屋里飘红油香，邻居闻见能馋哭。',
  },

  // ==================== 重型干货架 (4种，3层) ====================
  {
    id: 'rice_sack',
    name: '东北真空大米',
    category: 'dry',
    shelfRow: 0,
    price: 135,
    bulkQty: 4,
    bulkPrice: 490,
    foodDays: 4.2,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 3,
    description: '10kg 抽真空防虫大米，稳稳拉高“安心躺平天数”的基石。',
  },
  {
    id: 'cooking_oil',
    name: '压榨花生食用油',
    category: 'dry',
    shelfRow: 0,
    price: 115,
    bulkQty: 3,
    bulkPrice: 315,
    foodDays: 2.2,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 3,
    description: '高热量必备油脂，炒菜炸午餐肉全靠它。',
  },
  {
    id: 'instant_noodles',
    name: '红烧牛肉泡面箱',
    category: 'dry',
    shelfRow: 1,
    price: 85,
    bulkQty: 4,
    bulkPrice: 310,
    foodDays: 2.8,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 5,
    description: '整箱囤积的末日经典快餐，灾后拿去以物易物也极其抢手。',
  },
  {
    id: 'canned_peach',
    name: '冰糖黄桃罐头',
    category: 'dry',
    shelfRow: 2,
    price: 48,
    bulkQty: 6,
    bulkPrice: 255,
    foodDays: 1.1,
    waterDays: 0.5,
    powerDays: 0,
    moodBonus: 8,
    description: '东北神秘力量加持！生病或阴天开一罐瞬间治愈。',
  },

  // ==================== 零食与萌宠娱乐架 (6种，3层) ====================
  {
    id: 'potato_chips',
    name: '香脆厚切薯片',
    category: 'snack',
    shelfRow: 0,
    price: 32,
    bulkQty: 6,
    bulkPrice: 170,
    foodDays: 0.4,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 7,
    description: '窝在榻榻米上听雨声咔哧咔哧炫薯片，快乐加倍。',
  },
  {
    id: 'luosifen',
    name: '加辣柳州螺蛳粉',
    category: 'snack',
    shelfRow: 0,
    price: 44,
    bulkQty: 6,
    bulkPrice: 230,
    foodDays: 1.1,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 9,
    description: '隔着三级防盗门没人能管你半夜煮螺蛳粉！',
  },
  {
    id: 'chocolate_bar',
    name: '榛子黑巧克力',
    category: 'snack',
    shelfRow: 0,
    price: 55,
    bulkQty: 6,
    bulkPrice: 295,
    foodDays: 0.9,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 10,
    description: '高热量便携甜食，外出零元购时揣兜里心情稳稳的。',
  },
  {
    id: 'cat_food',
    name: '高肉全价猫粮',
    category: 'snack',
    shelfRow: 1,
    price: 120,
    bulkQty: 4,
    bulkPrice: 430,
    foodDays: 0.5,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 11,
    petTreat: true,
    description: '绝不能亏待家里的小橘猫，主子粮仓必须同步爆满！',
  },
  {
    id: 'cat_can',
    name: '金枪鱼主食猫罐',
    category: 'snack',
    shelfRow: 1,
    price: 52,
    bulkQty: 6,
    bulkPrice: 278,
    foodDays: 0.2,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 12,
    petTreat: true,
    description: '开罐瞬间小橘猫立刻小跑蹭腿，室内治愈值飙升。',
  },
  {
    id: 'game_cart',
    name: '复古掌机卡带',
    category: 'snack',
    shelfRow: 2,
    price: 180,
    bulkQty: 2,
    bulkPrice: 330,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 16,
    description: '断网也不怕无聊！集齐全套卡带在末日通关 RPG。',
  },

  // ==================== 整箱矿泉水堆叠区 (2种，2层) ====================
  {
    id: 'water_case',
    name: '24瓶整箱矿泉水',
    category: 'water',
    shelfRow: 0,
    price: 56,
    bulkQty: 6,
    bulkPrice: 298,
    foodDays: 0,
    waterDays: 3.5,
    powerDays: 0,
    moodBonus: 2,
    description: '在客厅角落一摞摞码成蓝色水墙，停水危机完全不慌。',
  },
  {
    id: 'water_jug',
    name: '5L大桶纯净水',
    category: 'water',
    shelfRow: 1,
    price: 42,
    bulkQty: 6,
    bulkPrice: 225,
    foodDays: 0,
    waterDays: 2.8,
    powerDays: 0,
    moodBonus: 2,
    description: '专门用来煮火锅、焖大米饭和给橘猫换鲜水。',
  },

  // ==================== 能源与应急五金架 (3种，2层) ====================
  {
    id: 'gas_can',
    name: '95#备用汽油桶',
    category: 'hardware',
    shelfRow: 0,
    price: 160,
    bulkQty: 3,
    bulkPrice: 440,
    foodDays: 0,
    waterDays: 0,
    powerDays: 5.5,
    moodBonus: 2,
    description: '为静音发电机源源不断供电，确保双门冰柜 24 小时冷气十足。',
  },
  {
    id: 'battery_pack',
    name: '大容量储能电池',
    category: 'hardware',
    shelfRow: 0,
    price: 240,
    bulkQty: 2,
    bulkPrice: 440,
    foodDays: 0,
    waterDays: 0,
    powerDays: 7.0,
    moodBonus: 4,
    description: '零噪音备用电力，停电夜里照样亮起暖黄氛围灯。',
  },
  {
    id: 'alarm_clock',
    name: '引怪发条闹钟',
    category: 'hardware',
    shelfRow: 1,
    price: 65,
    bulkQty: 4,
    bulkPrice: 230,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 2,
    description: '外出零元购神器！按 Q 扔向远处，叮铃铃把慢速丧尸引开。',
  },

  // ==================== 红十字医药柜 (2种，2层) ====================
  {
    id: 'medkit',
    name: '家庭应急急救箱',
    category: 'med',
    shelfRow: 0,
    price: 150,
    bulkQty: 2,
    bulkPrice: 275,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 6,
    description: '含绷带、消毒液与退烧药，有备无患的安全感保障。',
  },
  {
    id: 'antibiotics',
    name: '广谱消炎药盒',
    category: 'med',
    shelfRow: 0,
    price: 180,
    bulkQty: 3,
    bulkPrice: 490,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 8,
    description: '恒温避光保存的广谱消炎胶囊，末日硬通货级别的健康护盾。',
  },

  // ==================== 洗护纸品满仓墙 (3种，2层) ====================
  {
    id: 'toilet_paper',
    name: '加厚卷纸整提',
    category: 'bath',
    shelfRow: 0,
    price: 48,
    bulkQty: 6,
    bulkPrice: 250,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 7,
    description: '四层加厚原生木浆大卷纸整提，末日卫生间顶天立地纸品墙的核心主力！',
  },
  {
    id: 'shampoo_set',
    name: '香氛洗护套装',
    category: 'bath',
    shelfRow: 1,
    price: 88,
    bulkQty: 4,
    bulkPrice: 310,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 10,
    description: '白桃乌龙香氛沐浴露与洗发水大瓶装，泡热水澡时把末日焦虑全冲走！',
  },
  {
    id: 'fluffy_towel',
    name: '纯棉厚实浴巾',
    category: 'bath',
    shelfRow: 1,
    price: 72,
    bulkQty: 4,
    bulkPrice: 260,
    foodDays: 0,
    waterDays: 0,
    powerDays: 0,
    moodBonus: 8,
    description: '蓬松柔软的长绒纯棉大浴巾，洗完恒温泡泡浴裹上瞬间满血复活。',
  },
];

export const ITEM_MAP: Record<ItemId, ItemDef> = ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ItemId, ItemDef>
);

export const CATEGORY_LABELS: Record<ContainerKind, string> = {
  freezer: '生鲜冰柜',
  dry: '主食干货',
  snack: '零食萌宠',
  water: '整箱净水',
  hardware: '能源五金',
  med: '医疗急救',
  bath: '洗护纸品',
};
