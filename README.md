# Safe & Stocked（《末日满仓计划》）

> 一款 **裸眼 3D / 2.5D 发光手办微缩盒景风** 的末日囤物资生活模拟游戏（TypeScript + Vite + Three.js WebGL + `UnrealBloomPass` 实时光晕）。
> 现已升级为 **单层 4×2 八大功能房间末世堡垒（开局全开放）**：涵盖装甲气闸猫眼、暖光火锅客厅、大宗干货仓、冰蓝商用冷库、水电净水机房、粉紫阳光水培温室、医疗短波电台工坊与恒温洗浴纸品墙，支持 30 种手办级 3D 物资、9 组专类容器与鼠标滚轮缩放/右键拖拽/8 房一键镜头特写。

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

- `WASD` / 方向键：在 8 间房与中央主走廊自由漫步推车（轻移鼠标感受裸眼 3D 视差）
- **滚轮缩放 / 右键拖拽 / 顶部 8 房导航胶囊**：拉远俯瞰 8 间发光微缩全景，或一键拉近特写任意房间
- `E`：超市扫货 / 拆门口快递 / 一键上架 / 吃末日火锅撸橘猫 / 水培现摘生菜草莓 / 工坊扩容推车 / 泡恒温热水澡 / 猫眼与短波电台事件
- `R`：在安全屋内一键全屋跨房间 3D 抛物线自动分拣入库
- **鼠标左键点击任意货架 / 冰柜 / 医药柜 / 洗浴纸品墙**：打开右侧**裸眼 3D 磨砂玻璃内部层板陈列橱窗**
- `P`：打开手机网购 App（灾前变卖闲置套现、整箱大宗采购闪电送达门口）
- `Q`：外出零元购时投掷发条闹钟吸引丧尸注意力
- `F`：外出零元购时使用棒球棍轻敲击退靠近的丧尸
- `Tab`：打开囤货总览与全 30 种物资 3D 图鉴
