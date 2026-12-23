# Safe & Stocked（《末日满仓计划》）

> 一款 **裸眼 3D / 2.5D 发光手办微缩盒景风** 的末日囤物资生活模拟游戏（TypeScript + Vite + Three.js WebGL + `UnrealBloomPass` 实时光晕）。
> 灾前倒计时疯狂逛 3D 超市扫货、网购拆快递、塞满立体货架与发光玻璃双门大冰柜；末日降临后一人一橘猫在串灯暖光屋里吃火锅喝冰可乐，隔着三级装甲门看雨夜石砖街上的微缩丧尸游荡，并在白天推 3D 购物车外出“零元购”搬空废弃超市。

- **在线试玩（GitHub Pages）**：https://yujiakun22-ai.github.io/safe-and-stocked/

![视觉标杆：裸眼 3D 发光手办微缩屋](./docs/concept-art/v2_style_b_diorama3d.jpg)

## 文档索引

- 游戏设计策划文档：[docs/GDD.md](./docs/GDD.md)
- 技术架构与原型拆解：[docs/TECH_SPEC.md](./docs/TECH_SPEC.md)

## 本地运行与构建

```bash
npm install
npm run dev       # 启动本地开发服务器 (http://127.0.0.1:5173)
npm run typecheck # TypeScript 严格类型检查
npm run build     # 生产构建输出至 dist/
npm run rebuild   # 全量清理重建并生成静态发布产物
```

## 在线演示自动构建

推送至 `main` 分支后，[.github/workflows/deploy-pages.yml](./.github/workflows/deploy-pages.yml) 会自动执行 `npm ci` + `npm run build` 并更新 GitHub Pages 在线体验版。

## 基础操作

- `WASD` / 方向键：移动角色与 3D 购物车（移动鼠标体验裸眼 3D 视差景深）
- `E`：逛超市扫货 / 拆家门口快递 / 靠近安全屋货架一键飞入上架 / 餐桌开吃末日火锅撸猫
- `R`：在安全屋内一键全屋自动分拣入库（3D 物资呈抛物线飞向对应货架与大冰柜）
- **鼠标左键点击货架 / 双门大冰柜**：打开右侧**裸眼 3D 磨砂玻璃内部层板陈列橱窗**
- `P`：打开手机网购 App（灾前变卖闲置套现、网购整箱水/肥牛/大件闪电送达家门口）
- `Q`：外出零元购时投掷发条闹钟吸引丧尸注意力
- `F`：外出零元购时使用棒球棍轻敲击退靠近的丧尸
- `Tab`：打开囤货总览与全物资 3D 图鉴
