# 100LS 新版 UX/UI 原型（v6）深度学习与交接汇报

> **文档角色**：UI/UX 设计师 → 产品经理（`product-manager`）统筹交接报告  
> **研究对象**：`100ls-prototype-v6-source`（Muse 原型空间 v6，对应 16 条演进需求）  
> **对照基线**：当前仓库 `design/tokens/100ls-design-tokens.json`（v0.2）、`mobile/`（Expo SDK 58 / RN 0.88）、`server/`（Fastify 5）  
> **说明**：本次仅输出设计学习与跨端落地评估文档，暂未修改 `design/tokens/` 或业务代码，待 PM 确认决策项后统一推进。

---

## 一、设计语言与视觉系统解构

### 1.1 主题调性与色板全景

v6 原型确立了清晰的 **“深海暗夜观影 + 琥珀金主交互 + 翠绿通勤 + 天蓝字幕”** 视觉基调（`client/src/theme.css:25-45`），明确声明为暗色专属视觉体系（`100ls is a dark-only app; the prototype keeps the v1 palette in both system modes`）。

#### 核心 CSS 变量与局部扩展色值清单

| 视觉层级 | v6 原型定义 | 色值 | 典型使用场景（引用源码） | 对比度实测（WCAG AA 4.5:1） |
| :--- | :--- | :--- | :--- | :--- |
| 桌面外壳/顶部安全底 | 硬编码 | `#04060c` | 手机外框背板、顶部安全区垫层（`App.tsx:56-57`） | — |
| 页面基础画布 | `--bg` | `#070b16` | 全局主背景（`theme.css:29`, `App.tsx:58`） | — |
| 底部固定栏底色 | 硬编码 | `#0b1120` | 底部四栏导航、播放页底部打卡栏（`App.tsx:100`, `Player.tsx:545`） | — |
| 底部抽屉底色 | 硬编码 | `#101830` | `DialogueDrawer`、`SheetShell` 及吸底操作条（`Player.tsx:636`, `Sheets.tsx:46,404`） | — |
| 卡片基础表面 | `--surface` | `#131a2e` | 首页进度卡、影片卡、场景数字块、表单项（`theme.css:30`） | — |
| 次级抬升表面 | `--surface-2` | `#1a2340` | 统计子格、内置示例卡、禁用打卡按钮、Tab 选中底（`theme.css:31`） | — |
| 音频通勤专属底 | 硬编码 | `#0a1f18` | 通勤后台磨耳朵卡片（`Player.tsx:372`） | — |
| 全局边框 | `--border` | `#232c47` | 卡片描边、导航顶线、输入框描边（`theme.css:34`） | — |
| 主正文 | `--text` | `#f4f6fb` | 标题、正文、按钮字（`theme.css:32`） | vs `#131a2e`：**15.4:1（AAA）** |
| 次级/辅助文字 | `--dim` | `#8b94ad` | 说明文案、时间码、未选中导航与芯片（`theme.css:33`） | vs `#131a2e`：**5.67:1（AA PASS）** |
| 主品牌强调色 | `--accent` | `#f59e0b` | 首页“继续学习”大卡、主播放键、主 CTA、当前场景、激活 Tab（`theme.css:35`） | vs `#070b16`：**9.5:1（AAA）** |
| 主色反色文字 | `--on-accent` | `#1a1206` | 琥珀橙底上的深暖棕文字（`theme.css:36`） | vs `#f59e0b`：**8.35:1（AAA）** |
| 通勤/成功语义色 | `--green` | `#10b981` | 通勤音频视图、步骤完成圆点、场景进行中/已刷标识、校准按钮（`theme.css:37`） | vs `#06231a`（`Sheets.tsx:81,446`）：**6.45:1（AA PASS）** |
| 字幕选中语义色 | `--blue` | `#2f7bff` | 字幕模式选中芯片（`theme.css:38`, `Player.tsx:460`） | vs `#ffffff`：**3.95:1**（小字接近 AA 边缘，建议微调至 `#2563eb` 达到 5.17:1） |
| 危险/错误语义色 | Tailwind `red-*` | `#ef4444` / `#f87171` / `#fca5a5` | 删除/清空确认按钮、表单报错、JSON 解析失败卡（`Home.tsx:372,598`, `Sheets.tsx:400,812`） | `#ffffff` on `#ef4444`：**3.76:1**（14px 粗体略低，建议用 `#dc2626` 达 4.83:1） |

> **关键发现（正面改进）**：v6 原型将次级文字从现网 `mobile/` 的 `#6B7280`（对比度仅 3.70:1）提亮为 `#8b94ad`（对比度 5.67:1），系统性修复了辅助文本 WCAG AA 不达标问题；但 `placeholder:text-[var(--dim)]/60`（`Sheets.tsx:226,588`）60% 透明度仍偏暗，RN 落地时需提高占位符明度。

### 1.2 字体排版、圆角、间距与动效规则

- **字体栈与字号阶梯**（`theme.css:4-23,47-51`）：
  - 系统原生无衬线（`PingFang SC` / `Hiragino Sans GB` / `Microsoft YaHei`），数字统计与时间码全面强制等宽数字 **`tabular-nums`**（共 16+ 处，如 `Home.tsx:212,231,264,505`、`Player.tsx:330,410,548`），防止计时跳动引起排版抖动。
  - 字号下限原则上收口到 `12px`（`text-xs`），正文常用 `14px`（`text-sm`）与 `16px`（默认），页面大标题统一为 `22px font-extrabold`（`Home.tsx:70,146,206,306,419,497`），数据卡大数字 `24px font-extrabold`（`Home.tsx:505`）。仅角标与场景已刷遍数极小标注用了 `10px`（`App.tsx:120`, `Home.tsx:706`）。
- **圆角体系（明显比现网更圆润友好）**：
  - 全胶囊 `rounded-full`（9999）：设置芯片、模式切换、偷看按钮、Toast、步骤圆点、薄弱句角标。
  - 超大圆角 `rounded-3xl`（24px）：首页“继续学习”英雄卡、空态引导卡、统计容器、底部抽屉顶部圆角（`Sheets.tsx:46`, `Player.tsx:636`）。
  - 标准卡片/按钮圆角 `rounded-2xl`（16px）：场景数字块、列表项、主 CTA 按钮、视频续播/音频按钮。
  - 紧凑容器圆角 `rounded-xl`（12px）：输入框、单行断点条、场景预览行。
  - 小按钮圆角 `rounded-lg`（8px）：二次确认“确认删除/取消”按钮、视频内字幕浮层底板。
- **描边与层次**：几乎不用厚重阴影（仅手机容器、抽屉与 64pt 主播放键用 `shadow-2xl` / `shadow-lg`），而是以 **表面明度阶梯（`#070b16` → `#0b1120` → `#101830` → `#131a2e` → `#1a2340`）+ `1px` 细描边 `#232c47` + 选中态 `2px` 琥珀橙描边** 建立清晰的暗色空间层次。
- **间距与布局节奏**：水平外边距统一 `16px`（`px-4`），抽屉内边距 `20px`（`px-5`），列表纵向间距 `8px`（`gap-2`），板块间间距 `16–24px`（`mt-4` / `mt-5` / `mt-6`）。
- **动效与交互反馈**：
  - 导航选中态在顶部叠加 `2px` 琥珀橙短横条指示器（`App.tsx:126`）；
  - 按钮点击态使用 `active:bg-white/10` / `active:bg-[var(--surface-2)]`，禁用态使用 `disabled:opacity-35 / 50 / 60 / 70`；
  - 全局操作反馈统一走底部悬浮高对比白色胶囊 Toast（`bg-white text-[#131a2e]`，`App.tsx:147-156`，2.6s 自动消失）。

### 1.3 三方对照：v6 原型 vs Token v0.2 vs 现网 `mobile/` → Token v0.3 升级蓝图

| 维度 | 现网 `design/tokens` (v0.2) | 现网 `mobile/` 实现 | v6 原型 (`theme.css`) | **Token v0.3 升级建议** |
| :--- | :--- | :--- | :--- | :--- |
| **主品牌色 (`primary`)** | Blue (`#3b82f6` / `#2563eb`) | 硬编码 Amber `#F59E0B` | `--accent: #f59e0b` + `--on-accent: #1a1206` | **正式将 `primary` 切换为 Amber `#F59E0B`**（`fg: #1A1206`），Blue 归入 `info / subtitleActive` 语义色 |
| **成功/通勤色 (`success`)** | Green (`#22c55e` / `#16a34a`) | 硬编码 Emerald `#10B981` | `--green: #10b981` + `#06231a` | 色板补充 `emerald`（`#10b981`、`#06231a`、`#0a1f18`），统一 `success` 与通勤音频色 |
| **暗色表面阶梯 (`surface`)** | 3 档（`#0b0d14`/`#131722`/`#171c28`） | 18+ 种散落灰蓝硬编码 | 5 档深海军蓝（`#070b16`/`#0b1120`/`#101830`/`#131a2e`/`#1a2340`） | 扩充至 5 档：`canvas` / `chrome`（导航与底栏）/ `sheet`（抽屉）/ `raised`（卡片）/ `elevated`（子格） |
| **文字与边框语义 (`text` / `border`)** | **缺失** | 硬编码 `#F9FAFB`/`#9CA3AF`/`#6B7280` | `--text: #f4f6fb`、`--dim: #8b94ad`、`--border: #232c47` | 新增 `text.{primary,secondary,muted,onAccent,onSuccess}` 与 `border.{subtle,default,focus}` |
| **100LS 阶段色 (`stage`)** | 5 档（`blind`…`internalize`） | `ls100Rules.ts` 硬编码 5 色 | **原型缺失（全写成盲听跟读）** | **必须保留并对齐 5 档 `stage`**，且 `internalize` 改为 Emerald `#10B981`、`enFocus` 对齐 `#FBBF24` |
| **圆角 (`radius`)** | `0 / 4 / 8 / 12 / 9999` | 硬编码 `6/8/10/12/14/20/99` | `8 / 12 / 16 / 24 / 9999` | 扩充为 `none(0) / sm(8) / md(12) / lg(16) / xl(24) / full(9999)` |
| **交互与热区 (`interaction`)** | 含 Web 单位 `"2px"`，无热区定义 | 零落地，90% 控件 <44pt | `min-height: 32px`（偏小），`opacity` 不统一 | 修复 `"2px"` 为纯数字 `2`；新增 `touchTarget.min: 44`；收敛禁用透明度为统一 `0.5` |

---

## 二、信息架构与全量页面/抽屉图谱

### 2.1 导航架构与顶层路由状态机

v6 原型将初版“单页列表 + 弹窗”升级为 **“四栏底部导航壳 + 沉浸播放页 + 五类按需底部抽屉”** 的成熟 App 架构（`App.tsx:16-32,74-156`）：

```mermaid
flowchart TD
    Root["App 根容器 (加载态 / 失败重试态 / 全局 Toast)"] --> NavShell["底部四栏导航壳 (进播放页自动隐藏，返回停留在原 Tab)"]
    Root --> PlayerView["Player 沉浸播放页 (全屏，隐藏底栏)"]

    NavShell --> TabHome["Tab 1: 首页"]
    NavShell --> TabLib["Tab 2: 影片库"]
    NavShell --> TabWeak["Tab 3: 薄弱句 (带数量角标)"]
    NavShell --> TabMine["Tab 4: 我的"]

    TabHome -->|无影片| EmptyHome["EmptyHome 空态引导页"]
    TabHome -->|有影片| HomeView["HomeView (继续学习卡 + 场景数字条)"]

    TabLib -->|无影片| EmptyLib["EmptyLibraryView 影片库空态"]
    TabLib -->|有影片| LibView["LibraryView (多片切换 / 二次确认删除 / 导入)"]

    TabWeak --> WeakView["WeakView (无片空态 / 无句空态 / 当前片薄弱句列表)"]
    TabMine --> MineView["MineView (2x2 学习统计 / 功能入口 / 危险清空)"]

    EmptyHome -->|主按钮| SheetImport["ImportSheet (3步导入)"]
    EmptyLib -->|主按钮| SheetImport
    LibView -->|导入新影片| SheetImport
    MineView -->|导入新影片| SheetImport
    MineView -->|媒资/校准| SheetMedia["MediaSheet (2步媒资与校准)"]
    MineView -->|需求对照| SheetReq["RequirementsSheet (原型校验清单)"]

    HomeView -->|点继续学习或场景数字| PlayerView
    PlayerView -->|无切片数据| NoMedia["NoMedia 未切片占位态"]
    PlayerView -->|全部对白按钮| DrawerDlg["DialogueDrawer (按需对白抽屉)"]
    PlayerView -->|右上角书签角标| SheetWeak["WeakSheet (播放页薄弱句抽屉)"]
```

### 2.2 全量视图与抽屉明细表

| 模块 / 组件 | 源码位置 | 触发入口 | 核心内容与状态 | 关键操作 |
| :--- | :--- | :--- | :--- | :--- |
| **EmptyHome（首页空态）** | `Home.tsx:57-139` | 首次打开或清空影片库后，位于「首页」Tab | 顶部品牌头；“还没有导入影视作品”引导卡 + ①②③ 三步流程；内置 JSON 示例区（《诺丁山》/ 示例短片） | 点“导入第一部影片”开 `ImportSheet`；点内置示例直接免切片载入 |
| **HomeView（首页主视图）** | `Home.tsx:171-281` | 有影片时位于「首页」Tab | 影片标题 + 全片进度总览卡；琥珀橙“继续学习”英雄卡；“选择场景”单行断点摘要 + 横向分页数字条 `ScenePager` | “视频续播” / “通勤音频”一键直达断点；点数字直接进视频播放页；左右箭头翻 5 个场景或直接拖滑数字条 |
| **EmptyLibraryView（影片库空态）** | `Home.tsx:141-167` | 无影片时切至「影片库」Tab | “影片库还是空的”提示卡 | “导入影片”开 `ImportSheet` |
| **LibraryView（影片库整页）** | `Home.tsx:285-400` | 有影片时切至「影片库」Tab | 多部影片卡片列表（场景数/均遍数/JSON来源/本地或局域网标注）；当前片橙色 2px 边框 + “学习中”胶囊 | 点击非当前片即刻切换；点击垃圾桶展开行内确认删除条（明示同步删除进度与薄弱句）；底部虚线按钮导入新片 |
| **WeakView（薄弱句整页）** | `Home.tsx:404-472` | 点击底部「薄弱句」Tab（带计数角标） | 区分无片空态 / 无句空态 / 当前片薄弱句列表（按收录倒序，与 `WeakSheet` 共用数据） | 单条点击垃圾桶直接移除并 Toast 提示 |
| **MineView（我的整页）** | `Home.tsx:476-614` | 点击底部「我的」Tab | 2×2 统计卡（影片数/当前场景数/当前均遍数/当前薄弱句）+ 进度条；3 个功能入口；危险操作区 | 进入 `MediaSheet`（无片禁用）、`ImportSheet`、`RequirementsSheet`；展开行内确认“清空影片库” |
| **Player（沉浸播放页）** | `Player.tsx:45-589` | 首页点击“继续学习”或场景数字 | 顶部栏（返回 + 薄弱句角标 + 视频/音频大切换）；场景元信息 + 媒资来源；16:9 媒体区（视频/绿色音频卡）；紧凑偷看行；带刻度 `SeekBar`；Layer 1 播控；Layer 2 横滑 Chips；场景切换 + 全部对白入口；底部透明打卡栏 | 播放/暂停、上下句、拖动/点击进度条、单句循环、停顿 `0/2/4s`、语速 `0.75/1/1.25/1.5x`、硬字幕遮罩、偷看 4s、切换上下场景、打卡 +1 |
| **NoMedia（未切片占位）** | `Player.tsx:785-833` | 播放页打开 `startSec/endSec/sentences` 为空的场景 | 图标 + “第 N 遍还没开始” + 未切片原因诚实说明 | 上一场景 / 回场景列表 / 下一场景 |
| **DialogueDrawer（对白抽屉）** | `Player.tsx:594-705` | 播放页点击“全部对白（N 句）” | `max-h-[78%]` 底部抽屉；打开自动平滑居中滚动到当前句；薄弱句/已偷看图标标注 | “只看本场景薄弱句（M）”筛选；点任意句跳至该句并关闭抽屉 |
| **WeakSheet（播放页薄弱句抽屉）** | `Sheets.tsx:247-309` | 播放页右上角带数字书签按钮 | `max-h-[92%]` 底部抽屉，展示当前影片薄弱句 | 移除薄弱句、点击遮罩或右上角 X 关闭 |
| **MediaSheet（媒资与校准 2 步）** | `Sheets.tsx:314-463` | 「我的」→ 媒资/校准 | `StepBar` 2 步：Step 1 本地/局域网切换 + 地址回显与必填校验；Step 2 校准当前影片已完成遍数（保留断点与覆盖率） | 仅作用于当前影片，支持上一步回退 |
| **ImportSheet（导入影片 3 步）** | `Sheets.tsx:471-863` | 空态首页、影片库或「我的」 | `StepBar` 3 步：Step 1 影片名 + 本地/局域网媒资；Step 2 场景切片来源（内置 JSON / API 切片 JSON / SRT 粘贴）；Step 3 场景预览 + 折叠看原始 JSON + 商业价值提示 | 支持内置一键导入、API JSON 编辑校验（兼容旧 `letter`）、SRT 试填与本地切分 |
| **RequirementsSheet（需求对照）** | `Sheets.tsx:866-903` | 「我的」→ 对照需求逐条检查 | 15 条验收清单及每条验证位置说明 | 原型评审专用，正式版需移除或移入开发者菜单 |

---

## 三、100LS 交互机制与 UX 创新亮点

### 3.1 核心 UX 创新亮点（值得 100% 吸收）

1. **一屏装下播放页：彻底根治现网 P0 纵向拥挤问题**
   - 现网 `PlayerScreen.tsx` 将常驻对白长列表塞在主屏底部，导致 375×667 小屏下列表高度归零。v6 原型将对白列表改为 **按需弹出底部抽屉 `DialogueDrawer`**（`Player.tsx:522-530,594-705`），播放页主屏只保留视频、偷看行、进度条、两层控件、场景切换与打卡栏，视觉呼吸感大幅提升，同时保留“打开抽屉自动居中滚到当前句 + 只看本场景薄弱句”的高效复习体验。
2. **断点续播 + 视频/音频共用同一时间轴（需求 1 & 7）**
   - `Player.tsx:125-137,250-279` 建立了完整的断点保存触发点：**暂停时、每 5 秒播放自动保存、上下句跳转时、进度条松手 commit 时、切换场景时、组件卸载返回时** 均调用 `saveProgress(positionSec, coverage)`。
   - 右上角视频/音频大胶囊切换（`Player.tsx:307-324`）仅切换媒体视图状态，完全保持 `position`、`idx`、`coverage`、`pass` 不变，真正做到“在家视频精学 → 出门一键切音频无缝续听”。
3. **首页空间降噪：继续学习英雄卡 + 5 格可拖场景数字条（需求 2, 3, 4）**
   - 取代初版 25–28 张冗长卡片瀑布流，首页聚焦两件事：**顶部琥珀橙“继续学习”卡一键续播**（含视频续播/通勤音频双入口）+ **底部横向 `ScenePager` 数字条**（`Home.tsx:616-728`）。
   - **断点与总进度彻底解耦**：数字条上方仅留一行精准元信息（时间段、句数、已刷遍数、上次断点位置，`Home.tsx:263-270`）；数字块本身以 **4 种视觉态**传达状态：
     - 上次学习（`isResume`）：琥珀橙底 + 橙点；
     - 本遍进行中（`inProgress`）：默认卡片底 + 下方绿点；
     - 已刷 ≥1 遍（`done`）：默认卡片底 + 下方绿色小字 `{N}遍`；
     - 未开始：默认卡片底 + 无底标。
4. **带句界刻度的可拖 `SeekBar`（需求 5）**
   - `Player.tsx:707-783` 在轨道上按每句起点绘制细竖刻度（`ticks`），支持拖动实时预览、松手提交持久化，同时显示 **绝对电影时间 + 本场景相对时间**（`04:19（本场景 00:06）`，`Player.tsx:410-415`），定位感极强。
5. **控制区两层分级（需求 6）**
   - **Layer 1（高频拇指主控）**：大尺寸居中 `64×64px` 圆形播放键 + 左右“上一句 / 下一句”大按钮（`Player.tsx:419-448`）。
   - **Layer 2（低频设置单行横滑 Chips）**：字幕 4 档 + 遮罩硬字幕 | 分隔线 | 单句循环 + 句末停顿（升级为 `0s / 2s / 4s` 三档循环）+ 语速（扩展为 `0.75 / 1 / 1.25 / 1.5x` 四档）（`Player.tsx:451-509`）。
6. **透明化打卡反馈与防挫败文案（需求 8）**
   - 底部打卡栏将生硬的“需 ≥85%”改为 **“还差 X%（约 Y 句）达标”**（`Player.tsx:92-93,548-556`），用户清晰感知距离目标还剩几句；达标后按钮由灰变琥珀橙可点；打卡成功后**留在播放页自动重置到下一遍起点并弹出 Toast 庆祝**（`Player.tsx:239-247`），而非初版直接静默踢回首页！
7. **渐进式分步表单与行内二次确认（需求 11 & 15）**
   - 将初版冗长配置弹窗拆为 `MediaSheet`（2 步）和 `ImportSheet`（3 步），配合 `StepBar` 降低首用认知负担；删除影片（`Home.tsx:362-384`）与清空影片库（`Home.tsx:590-609`）均采用**行内展开确认条**，说明影响范围，防误触且不打断上下文。

### 3.2 关键交互状态机（播放与 100LS 学习闭环）

```mermaid
stateDiagram-v2
    [*] --> Empty: 无影片 (EmptyHome / EmptyLibrary)
    Empty --> Ready: 导入影片 (内置JSON / API JSON / SRT)
    Ready --> Playing: 点击继续学习或场景数字
    Ready --> Unsliced: 场景无时间切片 (NoMedia)

    state Playing {
        [*] --> Paused: 加载断点 positionSec 与 coverage
        Paused --> ActivePlay: 点击播放 (若在结尾先归零)
        ActivePlay --> Paused: 点击暂停 / 到达结尾 / 句末停顿
        ActivePlay --> LoopRepeat: 句界切换且 loop=true → seek 回本句起点
        ActivePlay --> ShadowWait: 句界切换且 pauseSec>0 → 暂停 2s/4s 后自动续播
        ShadowWait --> ActivePlay: 倒计时结束
        Paused --> Peeking: 点击偷看字幕 (4s 倒计时)
        ActivePlay --> Peeking: 点击偷看字幕 (4s 倒计时，pass≥4 自动入薄弱句本)
        Peeking --> ActivePlay: 倒计时归零自动隐藏
    }

    Playing --> PassCompleted: coverage ≥ 85% 且点击「完成第 N 遍」
    PassCompleted --> Playing: completed+1, position=0, coverage=0, Toast 提示
    Playing --> Ready: 点击返回 (自动 persist 断点)
```

### 3.3 需特别警惕的原型退化点 / 设计遗漏（落地前必须修正！）

深度读码发现，v6 原型为了聚焦新交互验证，**遗漏或简化了初版已有的 4 项重要体验能力**，正式版落地时**切勿丢失**：

1. **100LS 核心教学法规则丢失（严重）**：`Player.tsx:72,332,452-466` 将所有遍数都写死成“盲听跟读”，且 4 个字幕芯片永远可自由点击，**丢失了 1–3 遍推荐/锁定字幕模式及 5 档阶段色**（初版 `mobile/src/utils/ls100Rules.ts:7-56` 已有完整实现）。
2. **覆盖率防刷逻辑弱化**：原型 `Player.tsx:161-166` 采用 `coverage = max(coverage, position / duration)`，用户只需拖动到 84% 再点播放 1 秒就能瞬间达标 85%。初版 `PlayerScreen.tsx:208-220` 的 **1 秒桶集合覆盖率** 明显更科学；正式版应升级为 **可持久化的已听秒桶/区间集合**，兼顾防刷与断点续播累计。
3. **薄弱句缺少真实双语台词与点击跳转复读**：原型 `WeakView` / `WeakSheet`（`Home.tsx:442-466`, `Sheets.tsx:280-304`）仅展示 `Scene X · 盲听句 #Y` 与删除键；而初版 `WeakCuesModal.tsx:58-82` 支持展示真实中英台词、偷看次数 `peekCount`、并**点击一键跳回对应场景与时间点复读**。
4. **场景切片异步进度态未画出来**：`README.md:50`（需求 12）明确提到“已导入但未切分完时显示‘正在切分场景…’进度，可取消/重试；失败显示原因和‘重新切分’”，但原型 `Home.tsx` 和 `ImportSheet` 实际为同步解析，尚未实现异步切分中/失败重试卡片，正式版接入真实 API 切片时需由 UI/UX 补全视觉规范。

---

## 四、Web 原型 → React Native（Expo SDK 58）跨端适配评估

本仓库客户端为 **React Native 0.88 + Expo SDK 58**（无 DOM、无 CSS 变量、无 Tailwind 浏览器引擎）。下表逐项评估原型 Web/CSS 能力在 iOS/Android 上的实现约束与原生替代方案：

| 原型 Web/CSS 特性 | 源码位置 | RN 平台约束与风险 | 推荐 RN 原生替代方案 | 复杂度 |
| :--- | :--- | :--- | :--- | :--- |
| **CSS 变量 (`--bg`, `--accent`)** | `theme.css:27-45` | RN 无 CSS 变量与全局层叠继承 | 基于 `100ls-design-tokens.json` v0.3 生成强类型 TS 常量 + `ThemeContext` + `useTheme()` Hook | 低 |
| **Tailwind `ring-1 / ring-2`** | 全局卡片与选中态 | RN 无不占空间的 `outline/ring`；直接改 `borderWidth` 从 1→2 会引发布局 1px 抖动 | 统一保持 `borderWidth: 2`（未选中用透明或 subtle 边框），或对高亮态使用外层包裹容器 | 低 |
| **`sticky bottom-0` 吸底按钮** | `Sheets.tsx:404,619,776,841` | RN `ScrollView` 不支持 CSS `position: sticky` 吸底 | 底部抽屉采用 Flex 三段式：`FixedHeader` + `ScrollView(flex:1)` + `FixedFooter(含 SafeArea bottom)` | 低 |
| **Web `onPointerDown` 拖拽数字条** | `Home.tsx:654-716` | RN 无 Pointer Events 和 `scrollLeft` DOM 操作 | 使用原生 `<FlatList horizontal showsHorizontalScrollIndicator={false} />`，天然区分滑动与点击；前后翻 5 格和自动居中通过 `scrollToIndex / scrollToOffset` 实现 | 低 |
| **Web `SeekBar` 进度条 + 77+ 句界刻度** | `Player.tsx:707-783` | 无 `getBoundingClientRect` / `setPointerCapture`；若渲染 100+ 独立 `View` 刻度会轻微影响低端 Android 帧率 | 使用 `PanResponder`（或 `react-native-gesture-handler`）+ `onLayout` 计算比例；句界刻度用轻量条形或单画布绘制（若刻度密集 >80 可做最小像素间隔抽稀） | 中 |
| **底部抽屉 `absolute inset-0`** | `Player.tsx:634`, `Sheets.tsx:44` | 绝对定位遮罩在 Android 返回键和软键盘弹出时行为异常 | 封装统一 `BottomSheetModal`：基于 RN `<Modal transparent animationType="slide" onRequestClose={onClose}>` + `KeyboardAvoidingView` + 遮罩 `Pressable` + `useSafeAreaInsets`；如需下滑关闭手势后续可接 `PanResponder` | 中 |
| **HTML `<details>/<summary>`** | `Sheets.tsx:825-832` | RN 无原生折叠标签 | 自定义 `Pressable` 折叠行 + `LayoutAnimation.configureNext` 展开 `ScrollView` 等宽代码块 | 低 |
| **最小触控热区 `min-height: 2rem` (32px)** | `theme.css:55-57`、`Home.tsx:357,649`、`Sheets.tsx:56` | 32–36px 低于 iOS HIG / Material 44–48pt 规范，通勤单手误触率高 | 封装 `AppPressable`，强制 `minHeight: 44, minWidth: 44` 或自动补足 `hitSlop`；移除类图标键（`Trash2`/`X`）升级至 44×44pt 热区 | 低 |
| **`pb-safe` / `SafeAreaTopScrim`** | `App.tsx:57,101`, `Player.tsx:545` | Web CSS `env(safe-area-inset-*)` 不可用 | 使用已安装的 `react-native-safe-area-context`（`SafeAreaView` + `useSafeAreaInsets`）分别处理刘海屏与底部 Home Indicator | 低 |
| **`lucide-react` 图标库** | 全部页面 | `lucide-react` 为 Web SVG 组件，不可直接用于 RN | 方案 A：继续复用已安装的 `@expo/vector-icons`（Ionicons / Feather）建语义映射表（零新增依赖）；方案 B：装 `lucide-react-native` + `react-native-svg` 保持 1:1 视觉一致 | 低 |
| **模拟播放 vs 真实双引擎音视频** | `Player.tsx:139-166,354-380` | 原型用 `setInterval` 模拟进度；RN 端实际使用 `expo-video` + `expo-audio` 常驻双播放器，切换模式时有音频焦点和 seek 异步延迟 | 复用现网 `MediaEngines.tsx` 双引擎 + 后台音频会话；音视频切换时显式传递当前 `currentMs` 并等待 `readyToPlay/isLoaded` 后 `seekToMs` 同步位置，补全缓冲 Loading 态与硬字幕 `BlurView` 遮罩 | 高 |
| **单列 430px 壳 vs 真实设备/平板** | `App.tsx:58` | 原型写死 `max-w-[430px]`；现网 `app.json:10` 开启了 `supportsTablet: true` | 移动端撑满屏幕；结合 Token `breakpoint.md (768)` 为 iPad 限定 `VideoEngine` 最大高度或切换左右分栏，避免 16:9 视频在平板上占满整屏 | 中 |
| **服务端托管 SQLite vs 移动离线存储** | `server/src/schema.ts`, `actions.ts` | 原型依托 Muse 空间运行时注入 libSQL；现网 App 需支持**完全离线**（手机本地文件通勤听读） | 移动客户端引入 `expo-sqlite`（Expo 官方推荐）承载多影片、场景元数据、断点/覆盖、薄弱句本；LAN 模式仅作为媒体流与可选切片服务源 | 高 |

---

## 五、对比当前 100LS 项目的全量 Gap 清单

### 5.1 UI/UX 与设计系统维度

| 能力项 | 状态 | 当前仓库现状 | v6 原型目标 / 正式版要求 |
| :--- | :---: | :--- | :--- |
| 暗色深海军蓝 + 琥珀金主题色板 | **需改造** | `100ls-design-tokens.json` v0.2 主色为蓝，且代码 0% 落地 | 升级 Token v0.3（Amber 主色 + 5 档深海表面 + 完整 `text/border/radius`），实现全站零硬编码 |
| 100LS 5 阶段色与 1–3 遍字幕锁定 | **已具备（需保留融合）** | `mobile/src/utils/ls100Rules.ts` 已实现 | v6 原型遗漏，正式版须将 `ls100Rules` 改为输出 `stageId` 并融入新版播放页 |
| 四栏底部导航（首页/影片库/薄弱句/我的） | **需新增** | 无底部导航，仅 `SceneListScreen` ↔ `PlayerScreen` | 新增四栏底栏 + 薄弱句计数角标 + 播放页自动隐藏 & 返回还原 Tab |
| 空状态引导首页（未导入 / 切分中 / 切分失败） | **需新增** | 写死捆绑《诺丁山》JSON，无空态页 | 新增 `EmptyHome`、三步说明、内置示例入口；补全“切分中/失败重试”异步态设计 |
| 首页“继续学习”英雄卡 + 场景分页数字条 | **需改造** | 25 张大卡片纵向铺开，无继续学习入口 | 重构为顶部总览 + 继续学习大卡 + 单行断点摘要 + 横向可滑 `ScenePager` |
| 播放页一屏化 + 按需对白底部抽屉 | **需改造** | 常驻 `cueList` 在小屏被压成 0pt，控制栏在中部 | 移出对白列表至 `DialogueDrawer`（含薄弱句筛选与自动滚至当前句），优化单手操控层次 |
| 播放进度条 `SeekBar`（带句界刻度） | **需新增** | 仅静态时间文字，无法拖动 | 新增可拖可点、带句界刻度的统一进度条 |
| 透明化打卡提示 + 打卡留页庆祝反馈 | **需改造** | 静态文案 `需 ≥85%`，打卡后静默跳回首页 | 改为“还差 X%（约 Y 句）达标”，达标亮橙，打卡后留页自动进下一遍并给正向反馈 |
| 分步式 `MediaSheet`(2步) & `ImportSheet`(3步) | **需改造** | 单页长弹窗 `MediaSetupModal`，无键盘避让 | 拆步设计 + `StepBar` + 键盘避让 + 安全区 + Android 返回键 + 行内确认防误删 |
| 无障碍与 44pt 触控热区规范 | **需新增** | 0 处 `accessibility*`，90% 控件 <44pt | 全量组件达标 ≥44pt 热区、补齐读屏属性与统一按压态 |

### 5.2 前端（`mobile/`）维度

| 能力项 | 状态 | 当前仓库现状 | v6 原型目标 / 正式版要求 |
| :--- | :---: | :--- | :--- |
| 双引擎真实音视频播放与后台锁屏音频 | **已具备（需增强）** | `MediaEngines.tsx` + `audioSession.ts`（含 Android 焦点/音轨诊断） | 保留全部原生稳定性修复；补全音视频切换位置同步、缓冲加载态、可选全屏与遮罩高度调节 |
| 本地媒体文件持久化复制（防 iOS Inbox 失效） | **已具备（需改造）** | `mediaAssets.ts` 按单影片存 `Documents/media/video.mp4`（覆盖写入） | 改造为按 `filmId` 分目录存储 `Documents/media/{filmId}/video.mp4`，支持多影片并存与删片时连带清理磁盘文件 |
| 场景断点续播 + 覆盖率跨会话累计 | **需新增** | `PlayerScreen.tsx` 的 `currentMs` 和 `coveredBucketsRef` 仅存内存，退出即清零 | 实时/定时/退出持久化每个场景的 `positionSec` 与已听时间桶，续播累计不重置 |
| 偷看字幕 4s 倒计时与防全局剧透 | **需改造** | `PlayerScreen.tsx:354` 偷看时全局解锁整张台词列表，无倒计时条与 Toast | 仅解锁当前句显示 + 4s 倒计时显示 + Toast 提示已收录 |
| 句末停顿多档（0/2/4s）与语速 4 档（含 1.5x） | **需改造** | 停顿仅开/关 2s，语速 3 档（0.75/1.0/1.25） | 扩展为 `0/2/4s` 停顿与 `0.75/1/1.25/1.5x` 语速 |
| 客户端 SRT 字幕与场景 JSON 解析预览 | **需新增** | 无导入解析功能（仅静态 import JSON） | 新增本地 JSON 校验（兼容 `scene_no`/`letter`）、SRT 本地切分与导入预览 |
| 多影片状态管理与统计聚合 | **需新增** | 单片状态 `sceneWatches`/`weakCues`/`mediaConfig` 写在 `App.tsx` | 抽离多影片 Store（按 `filmId` 隔离）与「我的」页实时统计计算 |

### 5.3 后端与本地存储（`server/` + 端侧 DB）维度

| 能力项 | 状态 | 当前仓库现状 | v6 原型目标 / 正式版要求 |
| :--- | :---: | :--- | :--- |
| 局域网 HTTP Range 206 流媒体服务 | **已具备（需扩展）** | `server/src/server.ts` 仅 `/media/` 静态流与单个硬编码 `/api/movies/notting-hill` | 支持多影片目录扫描或动态媒资列表 API，便于局域网选片与地址自动填充 |
| 字幕切分与 AI 增强能力 | **已具备（需服务化）** | `server/src/cli.ts` 仅支持命令行离线跑 `npm run split` | 若要实现需求 14“App 导入影片 → 调 API 按场景切片返回 JSON”，需将 CLI 切分能力封装为 Fastify HTTP 接口（含异步任务状态/重试） |
| 客户端持久化引擎 | **需改造** | `progressStore.ts` 使用 3 个扁平 `AsyncStorage` Key | 升级为 `expo-sqlite`（结构对齐 v6 `schema.ts` 5 张表，增加台词表与覆盖位图），并编写从 v1 `AsyncStorage` 自动迁移脚本 |

### 5.4 数据模型与契约维度

| 契约实体 | 现网 `server/src/types.ts` & `mobile/src/types/ls100.ts` | v6 原型 `server/src/schema.ts` | 融合缺口与统一方案 |
| :--- | :--- | :--- | :--- |
| **影片（Film）** | 单片静态对象 `Movie100LSData`（无 `mediaSource` / 多片管理） | `films` 表含 `id, title, source('builtin'\|'api'\|'srt'), mediaSource('local'\|'lan'), videoUrl, audioUrl, totalSentences, createdAt` | 融合：保留 `titleEn, durationMs, aiEnriched`，新增 `source, mediaSource, localVideoUri, localAudioUri, lanVideoUrl, lanAudioUrl, maskEnabled, maskHeight`（均按影片隔离） |
| **场景（Scene）** | `MovieScene`（含 `id, index, title, titleEn, summary, startMs, endMs, cueStartIndex, cueEndIndex, keyExpressions`） | `film_scenes` 表（`filmId, sceneNo, startSec, endSec, sentences`，支持 null 表示未切片） | 融合：统一采用整数 **`sceneNo`（1-indexed）** 作为主键维度，保留现网丰富的 `title/summary/keyExpressions`（可选字段以兼容纯切片 JSON），导入兼容旧 `letter` 字段 |
| **对白（Cue）** | 完整 `SubtitleCue[]`（含 `id, startMs, endMs, en, zh, isLyric`） | **缺失**（原型靠 PRNG 生成假时间偏移，无真实台词文本） | **必须保留现网 `SubtitleCue[]` 结构**，按 `filmId` 独立存储；未含台词文本的纯场景 JSON 降级为掩码时间行 |
| **学习进度（Progress）** | 仅 `Record<sceneId, number>`（只存遍数，无断点、无覆盖） | `scene_progress`（`filmId, sceneNo, positionSec, coverage, completed, updatedAt`） | 融合：扩展 `coveredBuckets`（持久化已听秒桶/压缩区间）+ `positionMs`（毫秒精度对齐双引擎），音视频共用同一行 |
| **薄弱句（WeakCue）** | 含 `cueId, sceneId, sceneTitle, startMs, en, zh, peekCount, updatedAt` | `weak_sentences`（`id, filmId, sceneNo, sentenceNo, absTimeSec, createdAt`，缺台词文本与 `peekCount`） | 融合：以 `filmId` 隔离，保留 `cueId, en, zh, peekCount` 与 `sceneNo, sentenceNo, absTimeSec`，兼顾列表展示与一键跳播复读 |
| **全局应用态** | 无 | `app_state`（`activeFilmId`） | 新增 `app_state` 记录 `activeFilmId` 及用户偏好 |

---

## 六、给产品经理的重点决策项与分阶段落地建议

### 6.1 需要产品经理（PM）拍板的 7 项关键决策

| 编号 | 决策主题 | 备选方案与利弊 | UI/UX 建议倾向 |
| :---: | :--- | :--- | :--- |
| **D1** | **品牌主色与双主题策略** | A：确立“暗色专属（Dark-only）+ 琥珀金主色 + 翠绿通勤”正式基线，Token 仅保留浅色结构预留；<br>B：本期同步上线亮/暗双主题。 | **推荐 A**。v6 原型与观影听读场景高度契合暗色沉浸体验，先做透暗色 Token v0.3 与组件库，避免浅色测试翻倍拉长交付周期。 |
| **D2** | **100LS 1–3 遍字幕锁定与 5 阶段色** | A：将现网 `ls100Rules.ts` 的前三遍强制/推荐锁定与 5 阶段色完整融回 v6 新版播放页；<br>B：按 v6 原型放开所有字幕模式自由切换。 | **强烈推荐 A**。前 3 遍（盲听→中字→英字）+ 第 4 遍起偷看入薄弱句是 100LS 核心教学护城河；锁定芯片加锁图标 + 点击轻提示解释即可兼顾教学与易用。 |
| **D3** | **首次打开默认态：空态还是预置《诺丁山》？** | A：严格按需求 12，首次安装为空态引导页，用户可点“导入第一部影片”或一键载入内置《诺丁山》；<br>B：首次安装直接预装《诺丁山》进有片首页。 | **推荐 A**。空态首页三步引导能清晰传达“多影片库 + 内置包免切片”的产品心智，且点 1 下内置《诺丁山》即可即开即学，转化阻力极低。 |
| **D4** | **薄弱句点击行为与数据字段** | A：保留现网能力——展示中英台词、偷看次数，并在「薄弱句」Tab 与播放页抽屉均支持点击直达该句复读；<br>B：仅按原型展示场景句号与删除。 | **强烈推荐 A**。薄弱句本的核心价值是高频定向复读，现网 `App.tsx:187-195` 已有跳转链路，成本低收益极高。 |
| **D5** | **覆盖率防刷算法与断点续播的平衡** | A：持久化“已听秒桶/区间”（支持退出续播累计，但快进拖动不计覆盖）；<br>B：按原型用 `max(position / duration)`（实现极简，但拖动后点播 1 秒即可刷满）。 | **推荐 A**。100LS 打卡防刷是核心正向激励，将 `coveredBuckets` 编码为紧凑区间数组随 `saveProgress` 存入 SQLite 即可兼得。 |
| **D6** | **“API 按场景切片”本期真实范围** | A：先落地“内置 JSON 包 + 本地导入 SRT/JSON 切分 + 局域网 Fastify 切分接口”；<br>B：同步搭建云端切片 API 与账号/付费影片库。 | **推荐 A**。与需求 16“暂不做账号体系、商城”保持一致，先在本地/局域网跑通完整导入闭环，同时把场景 JSON 标准格式（`scene_no`）定型，为后续商业影片包留口子。 |
| **D7** | **现网 `keyExpressions` 与原型 `RequirementsSheet` 处置** | `RequirementsSheet` 仅用于原型验收，正式版是否移除？现网已有的数据资产 `keyExpressions`（重点表达/职场例句）是否在本期或下期以播放页抽屉 Tab 露出？ | 建议正式版**移除 `RequirementsSheet`**；`keyExpressions` 放入 Phase 3 作为 `DialogueDrawer` 的第二标签页（“全部对白 / 核心表达”），不干扰主屏简洁度。 |

### 6.2 建议的分阶段团队推进路线图

```mermaid
flowchart LR
    P1["Phase 1: 设计系统底座 + 导航壳与核心体验升级"] --> P2["Phase 2: 断点续播 + 多影片库 + 离线 SQLite"]
    P2 --> P3["Phase 3: 导入切片闭环 + 细节打磨与增值能力"]
```

- **Phase 1：设计系统底座 + 四栏导航 + 播放页一屏重构（优先解决现网 P0 体验债）**
  - **UI/UX**：升级 `design/tokens/100ls-design-tokens.json` 至 v0.3；输出《Phase 1 播放页重构与组件交互规格》（含 44pt 热区、无障碍标注、五态矩阵、375px/平板适配）。
  - **Frontend**：落地 `mobile/src/theme/` 与 5 个基础原子组件（`AppPressable`、`BottomSheetModal`、`StatusBanner`、`StageBadge`、`FeedbackToast`）；搭建底部四栏导航壳；按 v6 重构首页（继续学习卡 + `ScenePager`）与播放页（`SeekBar` + 两层控制 + `DialogueDrawer` + 透明打卡栏 + 融合 100LS 1–3 遍锁定）；补全键盘避让与安全区。
  - **QA**：建立核心 UI 回归基线、无障碍/小屏走查清单及 `ls100Rules` 单元测试。

- **Phase 2：断点续播同步 + 多影片库 + 端侧 SQLite 持久化**
  - **Backend / Frontend 契约对齐**：定型 `Film` / `Scene(sceneNo)` / `Cue` / `SceneProgress(含持久化覆盖区间)` / `WeakCue` 统一 Schema 与 v1 `AsyncStorage` 迁移方案。
  - **Frontend**：引入 `expo-sqlite`（或端侧持久化层），实现多影片切换/删除（联动清理 `Documents/media/{filmId}` 文件）、按影片隔离媒资与校准、断点续播与音视频切换位置同步、薄弱句整页 & 点击跳播复读、「我的」真实统计聚合。
  - **QA**：重点验证音视频无缝切换续播、断点+覆盖率跨重启累计、多影片删除数据隔离与磁盘释放。

- **Phase 3：完整导入—切片工作流 + 进阶学习体验**
  - **UI/UX**：补全“切分中进度 / 取消 / 失败重试”异步态设计、视频全屏与硬字幕遮罩拖拽调高交互、`DialogueDrawer` 内置“核心表达（`keyExpressions`）”Tab 设计。
  - **Backend**：扩展 `server/` 支持多影片媒体流列表与 HTTP 字幕切分接口（兼容 `scene_no` 与旧 `letter`），提供场景 JSON 导出备份能力。
  - **Frontend**：落地三步 `ImportSheet`（内置包 / API 切片 JSON / 本地 SRT 导入）、空态首页引导、LAN 地址校验与回显、视频缓冲态与全屏优化。
  - **QA**：端到端验证空态→导入→切片→播放→打卡→删片完整闭环及跨端（iOS/Android）实机回归。
