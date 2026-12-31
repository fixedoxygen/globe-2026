# globe-2026 · 2026 全球大事件多模板 3D 交互档案

一个基于 **Three.js + TypeScript + Vite** 构建的 2026 年度事件交互浏览网页。页面将 **66 件按月整理的 2026 全球大事件**（涵盖政治与外交、AI 与科技、财经与股市、航天、体育、军事与安全、ACG 共 7 大类）统一接入同一份数据源，提供 **5 套可即时切换的可视化模板**与 **4 套视觉主题**。

> 数据口径截至 2026 年 12 月下旬公开报道与机构信息；部分股指全年涨跌幅为收盘前参考估算，请以各交易所最终收盘公告为准。

## 宣传片（72 秒 · 原创合成配乐）

为保持 Git 仓库轻量，双版本宣传片挂载在 **[Releases · v0.1.0](https://github.com/fixedoxygen/globe-2026/releases/tag/v0.1.0)**：

- **高清主片（`1920×1080` · `30 fps` · `50.5 MiB`）**：[globe-2026-promo-1080p.mp4](https://github.com/fixedoxygen/globe-2026/releases/download/v0.1.0/globe-2026-promo-1080p.mp4)
- **轻量预览版（`1280×720` · `30 fps` · `7.5 MiB`）**：[globe-2026-promo-web.mp4](https://github.com/fixedoxygen/globe-2026/releases/download/v0.1.0/globe-2026-promo-web.mp4)

> 宣传片说明：全片 `72s` 立体声配乐与转场音效均为程序化原创合成，弹窗特写仅展示公有领域档案照、自制数据图表与纯净外链排版。演示录屏中「光年博物馆」远景展墙缩略图所含第三方素材版权归原权利人所有。

## 功能亮点

- **五套视图模板（共享同一份数据与筛选状态）**
  - **数字地球**：3D 地球坐标柱钉、轨道环与漫游视角；默认「暗夜科技蓝」使用本地托管的 NASA Blue Marble 卫星贴图、法线/海面高光与背阳面城市灯光，其余三套主题使用基于 `world-atlas` / `topojson-client` 的矢量 PBR 地球。
  - **时光星环**：围绕中央地球展开的 360° 月份与事件玻璃卡片环带。
  - **光年博物馆**：环形 3D 展厅，中央大理石展台与环墙展板联动展示图文。
  - **关联星座**：按 7 大分类聚类的 3D 节点星图与事件关联视角。
  - **杂志长卷**：适合快速阅读的年度长卷视图，含年度概览与全球主要股指参考对比图。
- **四套地球与界面主题**：`暗夜科技蓝`（默认）/ `黑曜烫金` / `极简白瓷` / `翡翠数据报`（偏好保存在 `localStorage`）。
- **交互与检索**：分类筛选、1–12 月时间轴、全年自动回放、关键词搜索目录抽屉、放大版事件详情弹窗（支持图片/图表/视频播放位与权威外链），并适配桌面端与 `375×812` 竖屏移动端。
- **按需加载 WebGL**：除默认「数字地球」外，其余 3D 模板仅在首次切换时创建场景实例，切换后自动暂停非活跃渲染。

## 事件分类统计（共 66 条）

| 分类 | 数量 |
| --- | ---: |
| AI 与科技 | 23 |
| 财经与股市 | 19 |
| 政治与外交 | 7 |
| 航天 | 4 |
| 体育 | 4 |
| 军事与安全 | 4 |
| ACG | 5 |

## 技术栈

- **3D 与地理数据**：Three.js (`^0.184.0`)、`topojson-client` (`^3.1.0`)、`world-atlas` (`^2.0.2`)
- **工程与语言**：TypeScript (`^6.0.3`)、Vite (`^8.0.13`)，原生 DOM + CSS 变量（零重型前端框架依赖）

## 目录结构

```text
globe-2026/
├── index.html
├── public/media/
│   ├── earth/              # NASA Blue Marble 公有领域卫星贴图（5 张，约 2.0 MB）
│   └── events/             # 19 张合规本地素材（公有领域 / CC0 / CC BY-SA 3.0 / 自制数据图表）
└── src/
    ├── main.ts             # 视图调度、筛选、回放、主题与详情弹窗
    ├── styles.css
    ├── data/
    │   ├── events2026.ts   # 66 件事件结构化数据与来源链接
    │   ├── officialMedia.ts# 配图/视频/署名与授权类型映射
    │   └── themes.ts       # 4 套 3D + CSS 主题配置
    ├── globe/
    │   ├── GlobeScene.ts
    │   └── GlobeTextures.ts
    └── views/
        ├── TimeRingScene.ts
        ├── MuseumGalleryScene.ts
        ├── ConstellationScene.ts
        ├── EditorialMagazineView.ts
        ├── ScenePolish.ts
        └── ViewTypes.ts
```

## 本地运行

需要 Node.js（推荐 20+）与 npm：

```bash
npm install
npm run dev
```

生产构建与本地预览：

```bash
npm run build
npm run preview
```

默认仅监听回环地址 `http://127.0.0.1`。

## 自定义数据与本地配图

1. 在 `src/data/events2026.ts` 中增删或修改事件条目。
2. 在 `src/data/officialMedia.ts` 中维护对应的 `officialPageUrl`、`credit`、`licenseNote`、`videoUrl` 以及可选的 `localPath`（对应 `public/media/events/` 下的本地文件）。
3. 出于版权合规原则，公开仓库仅保留 19 张合规本地素材；其余 47 条均设为 `status: 'pending_official'`，页面会渲染为纯净排版卡片并保留权威来源直链（零 `404` 破图）。如需自行添加已获授权的本地图片或静音短动图，将文件放入 `public/media/events/` 并将对应条目改为 `status: 'verified_local'` + 填入 `localPath` 即可。

## 媒体素材许可与署名（合规清单）

- **地球卫星贴图（`public/media/earth/`）**：5 张 NASA Blue Marble 公有领域影像资源。
- **自制核查数据图表（11 张，`verified_chart`）**：本项目原创生成，图中明确标注「核查数据图表 · 非新闻实拍」与统计口径来源（`fin-gold-record.jpg`、`fin-xai-spacex-merger.jpg`、`fin-spacex-ipo.jpg`、`fin-anthropic-ipo.jpg`、`fin-idx-kospi.jpg`、`fin-idx-nikkei.jpg`、`fin-idx-dax.jpg`、`fin-idx-sse.jpg`、`fin-idx-hsi.jpg`、`fin-us-stocks.jpg`、`fin-btc-crash.jpg`）。
- **公有领域 / 开放许可资料图（8 张）**：

| 文件 | 署名 | 许可 |
| --- | --- | --- |
| `space-artemis-ii.jpg` | NASA Armstrong Flight Research Center / NASA/Jim Ross | Public domain |
| `mil-hormuz-ceasefire.jpg` | MODIS Land Rapid Response Team, NASA GSFC | Public domain |
| `pol-trump-china.jpg` | The White House | Public domain |
| `fin-fed-chair.jpg` | The White House | Public domain |
| `pol-xi-usa.jpg` | Margo Martin | Public domain |
| `pol-g20-miami.jpg` | The White House Official Gallery | Public domain |
| `fin-boj-hike.jpg` | Syced | CC0 |
| `fin-fed-hike-dec.jpg` | AgnosticPreachersKid | CC BY-SA 3.0（不包含在 MIT 协议内，沿用原许可） |

- **已知待优化项**：`src/data/events2026.ts` 与 `src/data/officialMedia.ts` 中分别有 14 条与 3 条来源外链暂仍为 `vertexaisearch.cloud.google.com` 检索重定向链接，后续版本会逐步替换为直链。

## 开源协议

源代码与本项目原创自制数据图表采用 **[MIT License](./LICENSE)**；`public/media/` 下第三方素材沿用上表所列各自原许可。
