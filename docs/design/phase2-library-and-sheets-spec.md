# 100LS Phase 2 多影片库、薄弱句闭环与抽屉交互规格书（RN / Expo SDK 58）

> **文档状态**：Phase 2 · Wave 1 正式设计交付（任务 `P2-UX-01`，依据 PM 统筹方案 [prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md) v1.2）  
> **设计事实源**：[100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json)（**v0.3 保持稳定向后兼容**）与 [phase1-ui-spec.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/phase1-ui-spec.md)  
> **目标承接角色**：`@frontend-engineer`（`P2-FE-01` / `P2-FE-02`）、`@qa-engineer`（`P2-QA-01` 验收基准）  
> **全局红线**：全站零硬编码色值（统一消费 `useTheme()`）、全部可交互控件触控热区 **≥ 44×44pt**、核心前景/背景对比度 **≥ WCAG AA 4.5:1**、最小正文字号 **≥ 12pt**、所有破坏性/覆盖性操作均配备**二次确认**、图标沿用 `@expo/vector-icons`（`Ionicons`）。

---

## 一、Phase 2 信息架构与新增/改造组件总览

Phase 2 引入端侧 `expo-sqlite` 6 表多影片持久化后，所有页面从“单部《诺丁山》静态对象”升级为 **“按 `activeFilmId` 严格隔离的多影片状态驱动”**，且彻底打通“全新安装空态 / 老用户无损迁移 / 多片切换删片 / 断点秒桶续播 / 薄弱句闭环 / 进度备份恢复”。

```mermaid
flowchart TD
    Boot["App 启动 + SQLite 初始化"] --> CheckMig{"检测到 v1 AsyncStorage 存量数据?"}
    CheckMig -->|是: 老用户升级| Migrate["单事务静默迁移 → builtin-notting-hill"]
    Migrate --> HasFilm["有片主态 (底部四栏导航)"]
    CheckMig -->|否: 全新安装/无片| EmptyState["无片空态 (底部四栏导航同样可见)"]

    EmptyState --> TabHomeE["首页: EmptyHomeScreen (1键载入诺丁山/示例短片)"]
    EmptyState --> TabLibE["影片库: LibraryScreen 空态"]
    EmptyState --> TabWeakE["薄弱句: WeakCuesScreen 无片空态"]
    EmptyState --> TabMineE["我的: MineScreen (支持打开 BackupSheet 恢复)"]

    HasFilm --> TabHome["首页: SceneListScreen (动态展示当前片断点续播)"]
    HasFilm --> TabLib["影片库: LibraryScreen (多片切换 / 行内确认删片 / 内置快载)"]
    HasFilm --> TabWeak["薄弱句: WeakCuesScreen (双语 + 跳播单句循环 + 行内确认移除)"]
    HasFilm --> TabMine["我的: MineScreen (2x2统计 / 媒资校准 / 备份恢复 / 清空确认)"]

    TabMine --> MediaSheet["MediaSheet (2步: 音视频来源 + 全局/单场进度校准)"]
    TabMine --> BackupSheet["BackupSheet (导出JSON分享复制 + 校验覆盖恢复)"]
    TabWeak -->|点击条目| PlayerReview["PlayerScreen (薄弱句复读态: 自动单句循环, 不加peekCount)"]
    PlayerReview --> WeakSheet["WeakCuesModal (播放页右上角书签抽屉)"]
```

### Phase 2 组件复用与新增清单

| 组件名称 | 对应文件路径建议 | 类型 | 说明 |
| :--- | :--- | :---: | :--- |
| `StepBar` | `mobile/src/components/ui/StepBar.tsx` | 新增原子 | 通用多步引导条（Phase 2 服务 `MediaSheet` 2 步，Phase 3 复用至 `ImportSheet` 3 步） |
| `EmptyHomeScreen` | `mobile/src/components/EmptyHomeScreen.tsx` | 新增页面 | 全新安装或清空影片库后的「首页」空态引导页（D3 / AC-09） |
| `LibraryScreen` | `mobile/src/components/LibraryScreen.tsx` | 升级改造 | 从 Phase 1 单片过渡态升级为完整多影片库（切换、来源标签、行内确认删片、空态） |
| `WeakCuesScreen` & `WeakCuesModal` | `mobile/src/components/WeakCuesScreen.tsx` / `WeakCuesModal.tsx` | 升级改造 | 接入按影片隔离数据、复读态标注、统一 `≥44pt` 行内确认按钮与无片/无句双空态 |
| `MediaSheet`（替换/升级 `MediaSetupModal`） | `mobile/src/components/MediaSetupModal.tsx` | 升级改造 | 重构为 2 步抽屉（Step 1 音视频来源 + Step 2 全局校准与单场景微调） |
| `MineScreen` | `mobile/src/components/MineScreen.tsx` | 升级改造 | 2×2 动态统计卡、接入 `BackupSheet`、SQLite 就绪态、行内确认「清空影片库」 |
| `BackupSheet` | `mobile/src/components/BackupSheet.tsx` | 新增抽屉 | 基于 `BottomSheetModal` 的学习进度 JSON 导出（分享/复制）与校验覆盖恢复抽屉 |

---

## 二、模块 1：全新安装 / 无片空态引导页（`EmptyHomeScreen`）

> **对应决策与验收**：D3、AC-09。**老版本升级路径**：若启动检测到 `ls100:scene_watches:v1` 等存量数据，则在 `LoadingRoot` 屏内静默完成 SQLite 事务迁移并直达有片 `SceneListScreen`，**不经过此空态页**。

### 2.1 页面布局草图与 Token 映射

```text
SafeAreaView (edges={['top']}, bg: surface.canvas #070B16)
ScrollView (px: 16, py: 12, maxWidth: 680 on tablet)
├── [Header]
│   ├── Kicker: "100LS 电影精听跟读" (14pt bold, primary.bg #F59E0B)
│   └── Title:  "首页" (22pt extrabold, text.primary #F4F6FB)
│
├── [OnboardingCard] mt: 16, p: 20, radius.xl(24), bg: surface.raised, border: 1px border.default
│   ├── [HeroIconCircle] 64x64pt, radius.full, bg: primary.softBg, center: Ionicons "film-outline" 30pt (primary.bg)
│   ├── Heading: "还没有导入影视作品" (20pt extrabold, text.primary, center, mt: 14)
│   ├── Subtitle: "载入一部电影即可开启 100 遍精听跟读。多部影片会并存在影片库中，进度独立保存。" (14pt, text.secondary, lineHeight: 21, center)
│   ├── [ThreeStepList] mt: 20, gap: 12
│   │   ├── [1] 28x28pt 琥珀圆点(text.onPrimary) + [videocam-outline 18pt] + "导入本地 MP4/M4A，或局域网直连电脑影片"
│   │   ├── [2] 28x28pt 琥珀圆点 + [list-outline 18pt] + "一键载入内置双语场景包，免去手动切分"
│   │   └── [3] 28x28pt 琥珀圆点 + [play-circle-outline 18pt] + "从第 1 遍盲听开始，断点与覆盖率离线保存"
│   └── [PrimaryCTA] mt: 22, minHeight: 48, radius.lg(16), bg: primary.bg (#F59E0B)
│       └── [sparkles 18pt] "一键载入《诺丁山》内置包" (15pt extrabold, text.onPrimary #1A1206)
│           (副注脚在按钮下方 6pt, 12pt text.secondary: "真实 {nottingHillSceneCount} 个场景 · {nottingHillCueCount} 句双语对白 · 初始 0 遍")
│
├── [SecondaryBuiltinCard] mt: 14, p: 16, radius.xl(24), bg: surface.raised, border: 1px border.default
│   ├── SectionTitle: "先试试轻量短片（多影片库体验）" (15pt bold, text.primary)
│   ├── [DemoShortBtn] mt: 10, minHeight: 56, px: 14, py: 12, radius.lg(16), bg: surface.elevated, border: 1px border.default
│   │   ├── Left:  "示例短片（内置轻量包）" (15pt bold, text.primary)
│   │   │          "5 个字幕场景 · 真实示例双语 · 初始 0 遍 · 可与《诺丁山》并存" (12pt, text.secondary)
│   │   └── Right: [add-circle-outline 22pt primary.bg] (载入中切换 ActivityIndicator)
│   └── [Optional ErrorBanner] StatusBanner(tone="error") 载入失败时内联显示 + "重试" 按钮
│
└── [FooterHint] mt: 16, mb: 24, center, 12pt text.muted
    └── "已有历史进度备份？可切至底部「我的 → 学习进度备份与恢复」导入。自定义 SRT/API 导入将于 v2.1 开放。"
```

### 2.2 交互与五态规则
- **数据零假种子**：载入《诺丁山》或示例短片后，所有场景初始 `completed = 0`、`position_ms = 0`、`coverage = 0`，载入完成自动设为 `activeFilmId`、切至有片 `SceneListScreen` 并弹 `FeedbackToast`（`已载入《{title}》，从第 1 遍盲听开始`）。
- **加载态**：点击任一载入按钮时记录 `loadingBuiltinId`，对应按钮显示 `ActivityIndicator`，两个载入按钮同时置 `disabled={true}`（`disabledOpacity: 0.5`）防止并发写库。
- **底部四栏可见性**：空态下 `BottomTabBar` 保持渲染，四个 Tab 均可正常切换，无闪屏或死链。

---

## 三、模块 2：`LibraryView` / `LibraryScreen`（多影片库整页）

> **对应验收**：AC-10（多影片并存、数据完全隔离、行内二次确认删片并同步清理磁盘文件）。

### 3.1 页面层级与卡片结构

```text
SafeAreaView (edges={['top']}, bg: surface.canvas)
ScrollView (px: 16, py: 12, maxWidth: 680 on tablet)
├── [Header]
│   ├── Row: "影片库" (22pt extrabold) | "共 {films.length} 部" (12pt text.secondary tabular-nums)
│   └── Subtitle: "每部影片的进度、断点、媒资与薄弱句互相独立，点卡片切换当前片" (14pt text.secondary)
│
├── [FilmCard List] (gap: 12, mt: 16)
│   └── [FilmCard] radius.xl(24), p: 16, bg: surface.raised
│       borderWidth: 2 (固定 2px 防止切换抖动!)
│       borderColor: isActive ? primary.bg (#F59E0B) : border.default (#232C47)
│       ├── [TopRow] flexDirection: row, alignItems: flex-start, gap: 10
│       │   ├── [MainSelectableArea] (AppPressable, flex: 1, minHeight: 44, onPress: 切换并进入首页或保持当前页)
│       │   │   ├── Title: "{film.title}" (17pt extrabold, text.primary, numberOfLines: 1)
│       │   │   ├── SubTitle (若 titleEn 存在): "{film.titleEn}" (12pt, text.secondary, numberOfLines: 1)
│       │   │   └── Stats: "{film.sceneCount} 个场景 · {film.totalSentences} 句 · 均 {avgWatch}/100 遍 ({overallPct}%)"
│       │   │              (13pt, text.secondary, tabular-nums, 动态读取绝不写死 28/1803)
│       │   ├── [StatePill]
│       │   │   ├── isActive: 实心琥珀胶囊 (bg: primary.bg, text: text.onPrimary, [checkmark 14pt] + "学习中")
│       │   │   └── !isActive: 次级胶囊 (bg: surface.elevated, border: border.default, text: text.secondary, "点击切换")
│       │   └── [DeleteIconBtn] 44x44pt, radius.md(12), bg: surface.elevated, Ionicons "trash-outline" 18pt
│       │       (accessibilityLabel: "删除影片 {film.title}", accessibilityState: { expanded: confirming })
│       │
│       ├── [TagRow] mt: 10, flexDirection: row, flexWrap: wrap, gap: 6
│       │   ├── 来源标签:
│       │   │   ├── source='builtin' → "内置" (primary.softBg / primary.softBorder / primary.bg)
│       │   │   ├── source='srt'     → "SRT 切片" (info.softBg / info.softBorder / text.primary)
│       │   │   └── source='api'     → "API 切片" (info.softBg / info.softBorder / text.primary)
│       │   └── 媒资标签:
│       │       ├── mediaSource='local' 且已绑定有效文件 → "本地文件" (success.softBg / success.fg)
│       │       ├── mediaSource='lan' 且已配流地址       → "局域网直连" (info.softBg / text.primary)
│       │       └── 未关联/本地文件失效                  → "未关联媒资" (warning.softBg / warning.fg)
│       │
│       ├── [MediaSummaryStrip] mt: 10, p: 10, radius.md(12), bg: surface.elevated, border: 1px border.subtle
│       │   ├── Left: [folder-open-outline 16pt] + 媒资就绪摘要 (12pt text.secondary, numberOfLines: 1)
│       │   │         (若本地文件校验失效 → 显示 warning-outline + error.fg "本地文件已失效，点此重新导入")
│       │   └── Right: AppPressable "配置" (minHeight: 32 + hitSlop 至 44pt, 12pt bold primary.bg, 打开该片 MediaSheet)
│       │
│       └── [InlineDeleteConfirm] (仅 confirmingId === film.id 时展开)
│           mt: 12, p: 12, radius.md(12), bg: error.softBg, border: 1px error.softBorder
│           ├── WarnText (12pt, lineHeight: 18, error.fg):
│           │   "确认删除《{film.title}》？将同时清空该片的场景进度、断点、薄弱句及本地导入的音视频文件，此操作不可恢复。"
│           └── BtnRow (mt: 10, flexDirection: row, justifyContent: flex-end, gap: 10)
│               ├── [取消] minHeight: 44, px: 16, radius.md(12), bg: surface.elevated, text: text.primary (13pt semibold)
│               └── [确认删除] minHeight: 44, px: 16, radius.md(12), bg: error.solidBg (#DC2626), text: error.solidFg (#FFF, 13pt bold)
│
├── [QuickLoadSection] mt: 16 (展示尚未入库的内置影片，允许 1 键补齐入库体验多片并存)
│   ├── 若有未入库内置片: 标题 "快速载入内置影片" + 卡片列表 (含《诺丁山》/「示例短片」未入库项, minHeight: 56)
│   └── 底部虚线预告卡: "自定义本地 SRT / API 切片导入（v2.1 即将开放）" (点按 Toast 说明，不误导用户)
```

### 3.2 空态与边界交互
- **无片空态**（全部影片被删光后）：渲染居中引导卡（图标 `film-outline` 36pt +「影片库还是空的」+ 副文「载入内置影片后，每部影片可独立保存进度与媒资」+ 两个 `minHeight: 48` 载入按钮：《诺丁山》与示例短片）。
- **删除当前学习中影片**：删完后若库内还有其他影片，自动将最近创建的剩余影片设为 `activeFilmId` 并 Toast 提示 `已删除《{title}》，已自动切换至《{nextTitle}》`；若已无剩余影片则 `activeFilmId = null` 并进入空态。
- **切换影片反馈**：点击非当前片卡片立即切换 `activeFilmId`，弹 Toast `已切换当前影片为《{title}》`（不强跳页面或可选在卡片内提供「去学习」快捷动作，切换后底部「薄弱句」角标同步更新为新片薄弱句数）。

---

## 四、模块 3：`WeakView`（整页）、`WeakSheet`（抽屉）与播放页第 3 遍主动收藏/复读态

> **对应决策与验收**：D4、AC-14。

### 4.1 共享卡片组件 `WeakCueCard`（整页与播放页抽屉共用）

```text
[WeakCueCard] bg: surface.raised, border: 1px border.default, radius.lg(16), p: 14
├── [MainRow] flexDirection: row, alignItems: flex-start, gap: 10
│   ├── [BodyPressable] (AppPressable, flex: 1, onPress: 跳播复读)
│   │   ├── TopMeta: "Scene {sceneNo} · {formatMs(absTimeMs)}" (12pt text.secondary tabular-nums, flex: 1)
│   │   │            + [CountPill] (primary.softBg / primary.softBorder / primary.bg, 12pt bold tabular-nums)
│   │   │              文案: peekCount > 0 ? "偷看 {peekCount} 次" : "手动收藏"
│   │   ├── EnText: "{item.en}" (16pt semibold, text.primary, lineHeight: 22, mt: 6)
│   │   │           (无台词文本的纯切片包降级显示: "[Scene {sceneNo} · 盲听句 #{sentenceNo}]")
│   │   ├── ZhText: "{item.zh}" (14pt, text.secondary, lineHeight: 20, mt: 4; 若无中文省略)
│   │   └── HintRow (mt: 8, gap: 4): [repeat 14pt primary.bg] + "点击直达单句循环复读（复习不加偷看次数）" (12pt semibold primary.bg)
│   └── [RemoveBtn] 44x44pt, radius.md(12), bg: surface.elevated, Ionicons "trash-outline" 18pt (text.secondary)
│
└── [InlineRemoveConfirm] (confirmingId === item.id 时展开)
    mt: 12, pt: 12, borderTop: 1px border.subtle
    ├── Row: "确认已攻克并从薄弱句本移除？" (12pt text.secondary, flex: 1)
    └── BtnRow (mt: 8, justifyContent: flex-end, gap: 10)
        ├── [取消] minHeight: 44, px: 16, radius.md(12), bg: surface.elevated, text: text.primary
        └── [已攻克移除] minHeight: 44, px: 16, radius.md(12), bg: error.solidBg (#DC2626), text: error.solidFg (#FFF)
```

### 4.2 `WeakCuesScreen`（整页）与 `WeakCuesModal`（抽屉）状态矩阵

| 场景 | 顶部标题与副标题 | 主体渲染 |
| :--- | :--- | :--- |
| **无影片空态**（仅整页） | `盲听薄弱句本` / `还没有导入影片` | 居中 `bookmark-outline` 36pt +「请先在首页或影片库载入一部影片，听不清收藏的句子会按影片收录在这里。」+ 主按钮「去首页载入」（`minHeight: 44`） |
| **有影片无薄弱句** | `盲听薄弱句本 (0)` / `{film.title} · 第 3 遍可手动收藏，第 4 遍起偷看自动收录` | 居中 `sparkles-outline` 36pt +「暂无薄弱句。第 3 遍英字攻坚可点书签收藏难句，第 4 遍起盲听偷看将自动收录。」 |
| **有薄弱句列表** | `盲听薄弱句本 ({count})` / `{film.title} · 点击句子直达单句循环复读` | `FlatList` 渲染 `WeakCueCard`（按最近更新或偷看频次排序，支持底部安全区留白） |

### 4.3 播放页的「第 3 遍手动收藏」与「薄弱句复读态」视觉规格

1. **第 3 遍起手动收藏/取消薄弱句按钮（`PlayerScreen` & `DialogueDrawer`）**：
   - **触发条件**：`nextWatch >= 3`（即第 3 遍英字攻坚及之后全部遍数，含 `mastered`）且存在当前句 `activeCue`；第 1–2 遍不显示，防止打断盲听与中字校对。
   - **在 `PlayerScreen` 的 `subStage` 区域**：
     - 非盲听态（第 3 遍仅英文、或第 4 遍起开启了任意字幕）时，`subStage` 右侧固定放置一个 `44×44pt` 书签切换键（`AppPressable`，`accessibilityLabel={isBookmarked ? '取消收藏该薄弱句' : '收藏当前句到薄弱句本'}`）：
       - 未收藏：`bookmark-outline` 20pt（`text.secondary`），`bg: surface.elevated`；
       - 已收藏：`bookmark` 20pt（`primary.bg`），`bg: primary.softBg`，`border: 1px primary.softBorder`。
     - 点击切换写入/删除 `weak_sentences`（手动收藏初始 `peek_count = 0` 或按现有约定的 `1`，建议与 DB 约束统一并提示清晰），弹 Toast：`已收藏到薄弱句本` / `已从薄弱句本移除`。
   - **在 `DialogueDrawer` 列表行右侧**：
     - 将 Phase 1 的 `40×40pt` 书签按钮统一升级为 **`44×44pt`**，图标与颜色规则同上。

2. **薄弱句跳播复读态指示条（`PlayerScreen` 顶部 `subStage` 增强，AC-14）**：
   - **进入条件**：用户从 `WeakCuesScreen` 或 `WeakCuesModal` 点击某条薄弱句跳入 `PlayerScreen`（携带 `reviewCueId` 与 `initialLoopCue: true`）。
   - **视觉表现**：在 `subStage` 顶部渲染紧凑提示条（`height: 36`, `px: 12`, `bg: info.softBg`, `borderBottom: 1px info.softBorder`）：
     - 左侧：`[repeat 14pt info.fg]` + **`薄弱句复读 · 单句循环 · 查看不计偷看`**（12pt semibold `text.primary`, `flex: 1`, `numberOfLines: 1`）；
     - 右侧：`AppPressable`「已攻克」（`minHeight: 32` + `hitSlop` 至 44pt，`px: 10`, `radius.full`, `bg: success.solidBg`, `text: success.solidFg` 12pt bold），点击后移除该薄弱句、关闭复读态并 Toast 提示 `已标记攻克并移除`。
   - **退出条件**：用户点击「已攻克」、手动切至其他句或关闭「单句循环」时，自动清除复读态横条并恢复当前遍数常规字幕规则。

---

## 五、模块 4：2 步 `MediaSheet`（媒资与进度校准抽屉）

> **对应需求与验收**：需求 11、AC-12（LAN 地址回显不丢失 + `http(s)://` 协议校验 + 全局校准确认 + 单场景遍数微调）。

### 5.1 通用原子组件 `StepBar` 规格

```text
  ( 1 ) 音视频来源 ──────── ( 2 ) 进度校准
```

- 容器：`flexDirection: 'row'`, `alignItems: 'center'`, `marginBottom: space.4 (16)`；
- 圆点 `28×28pt`, `radius.full`：
  - `active`：`bg: primary.bg`, `text: text.onPrimary`（13pt extrabold）；
  - `done`：`bg: success.solidBg`, 内置 `checkmark` 15pt（`text.onSuccess`）；
  - `upcoming`：`bg: surface.elevated`, `text: text.secondary`（13pt bold）；
- 步骤标题：14pt，`active` 用 `text.primary` bold，其余 `text.secondary` semibold；
- 连接线：`flex: 1`, `maxWidth: 32`, `height: 1.5`, `bg: done ? success.solidBg : border.default`；
- 支持点击任意步骤切换（外层 `AppPressable`, `minHeight: 44`, `accessibilityRole="tab"`）。

### 5.2 抽屉外壳与 Step 1：音视频来源

- 外壳：`BottomSheetModal`（`maxHeightRatio={0.90}`, `scrollable={true}`），标题 `媒资与进度校准`，副标题 `当前影片：{film.title}（仅影响这一部）`。
- **回显铁律（根治 LAN 清空 Bug）**：抽屉每次打开或 `film.id` 变化时，表单状态严格从当前 `film` 完整初始化（`mediaSource`、`lanVideoUrl`、`lanAudioUrl`）。
- **来源分段切换（`role="tablist"`）**：`bg: surface.raised`, `border: 1px border.default`, `radius.lg(16)`, `padding: 4`：
  - `手机本地文件` / `局域网直连` 两个 Tab，各 `flex: 1`, `minHeight: 44`, `radius.md(12)`；选中态 `bg: surface.elevated`, `border: 1px border.strong`, `text: text.primary` bold。

#### Step 1A：手机本地文件态
- 顶部说明（12pt `text.secondary`, `lineHeight: 18`）：「推荐 H.264 + AAC 的 MP4 / M4A。导入后会复制到 `Documents/media/{filmId}/`（仅存相对路径，系统更新不失效）。」
- 若检测到此前本地相对路径文件丢失：顶部展示 `StatusBanner(tone="error", message="之前导入的本地媒体文件已失效，请重新选择。")`。
- 两个选文件卡（`minHeight: 62`, `radius.lg`, `bg: surface.raised`, `border: 1px border.default`）：
  1. `选择本地电影视频 (.mp4)`：左 `film-outline` 22pt（`primary.bg`），副文显示 `{localVideoName}` 或 `未选择（点击从系统文件导入）`，已就绪右侧显示 `checkmark-circle` 20pt（`success.solidBg`），复制中显示 `ActivityIndicator`；
  2. `选择本地纯音频 (.m4a / .mp3)`：左 `headset-outline` 22pt（`success.solidBg`），副文显示 `{localAudioName}` 或 `未选择（用于锁屏通勤磨耳朵）`。
- **安全移除本地文件**：仅当存在本地视频或音频时，展示对应「移除本地视频」/「移除本地音频」按钮（`minHeight: 44`），点击后**展开行内二次确认条**（`取消` 44pt + `确认移除` 44pt `error.solidBg`），确认后同步删磁盘文件与清空相对路径。

#### Step 1B：局域网直连态
- 说明（12pt `text.secondary`）：「不占手机空间：启动电脑端 `server` 后填入局域网流地址，按影片独立保存并自动回显。」
- `视频流地址（必填）`：`TextInput`（`minHeight: 46`, `bg: surface.canvas`, `border: 1px border.default`, `radius.md`, `placeholderTextColor: text.muted`, `keyboardType="url"`），占位符 `http://192.168.1.x:3001/media/film.mp4`。
- `音频流地址（选填，留空则共用视频音轨）`：同上样式，占位符 `http://192.168.1.x:3001/media/film.m4a`。
- **强校验规则（AC-12）**：
  - 选 `局域网直连` 时，`lanVideoUrl` 不能为空，且必须匹配 `^https?://[^\s]+$`；
  - `lanAudioUrl` 若非空也必须匹配 `^https?://[^\s]+$`；
  - 校验失败在表单下方内联展示 `StatusBanner(tone="error")`，阻断提交。

- **Step 1 `FixedFooter`**（固定贴底，不随表单滚动）：
  - 主按钮（`minHeight: 48`, `bg: primary.bg`, `radius.lg`）：`保存媒资来源，下一步：进度校准`（保存中显示 `ActivityIndicator` 并禁用）。

### 5.3 Step 2：进度校准（全局校准 + 单场景微调）

#### 区块 A：全局已完成遍数校准
- 标题：`1. 全局校准已完成遍数`（15pt bold `text.primary`）；
- 说明（12pt `text.secondary`）：「仅作用于《{film.title}》全部 {sceneCount} 个场景，保留当前断点与覆盖率，其他影片不受影响。设为 ≥3 将解锁第 4 遍起自由切换字幕与偷看。」
- 输入行：`TextInput`（`flex: 1`, `minHeight: 46`, `keyboardType="number-pad"`, `tabular-nums`, 占位 `0–100`）+ 翠绿按钮 `全部设为已完成`（`minHeight: 46`, `px: 14`, `bg: success.solidBg`, `text: success.solidFg`）。
- **行内二次确认卡**（点击「全部设为已完成」且校验为 `0–100` 整数后强制展开，`warning.softBg` + `warning.softBorder`）：
  - 提示：「确认将《{film.title}》全部 {sceneCount} 个场景的已完成遍数覆盖为 {N} 遍？各场景当前已完成计数将被统一替换。」
  - 双按钮均为 **`minHeight: 44`**：`取消`（`surface.raised`）+ `确认覆盖为 {N} 遍`（`primary.bg`）。

#### 区块 B：单场景遍数微调（防误打卡撤回）
- 标题：`2. 单场景遍数微调`（15pt bold `text.primary`, `mt: 20`）；
- 说明（12pt `text.secondary`）：「误点完成或只需修正单个场景进度时，可在此精准加减。」
- **横向场景选择胶囊条**（`FlatList horizontal`, `showsHorizontalScrollIndicator={false}`, `gap: 8`）：每项 `minWidth: 52`, `minHeight: 44`, `radius.md`, 显示 `{sceneNo}`（选中态 `primary.bg` / 未选 `surface.raised`）。
- **选中场景微调卡**（`mt: 10`, `p: 14`, `radius.lg`, `bg: surface.raised`, `border: 1px border.default`）：
  - 顶部行：`Scene {selected.sceneNo} · {selected.title}`（14pt bold `text.primary`, `flex: 1`, `numberOfLines: 1`）+ 右侧 `StageBadge`（实时随试调遍数联动预览阶段！）；
  - 操控行（`mt: 12`, `flexDirection: row`, `alignItems: center`, `justifyContent: space-between`, `gap: 10`）：
    - `[-1]` 按钮（`44×44pt`, `radius.md`, `bg: surface.elevated`, `Ionicons "remove" 20pt`，`draft <= 0` 禁用）；
    - 中间读数：`{draft} / 100 遍`（18pt extrabold `text.primary`, `tabular-nums`）；
    - `[+1]` 按钮（`44×44pt`, `radius.md`, `bg: surface.elevated`, `Ionicons "add" 20pt`，`draft >= 100` 禁用）；
    - 右侧「保存该场」按钮（`minHeight: 44`, `px: 14`, `radius.md`, 未改动时 `disabled` 置 `surface.elevated`，有改动时亮 `primary.bg`）。保存成功弹 Toast `Scene {no} 已调整为 {draft} 遍`。

- **Step 2 `FixedFooter`**：左 `上一步：媒资来源`（`minHeight: 46`, `surface.raised`, `chevron-back` 18pt）+ 右 `完成`（`flex: 1`, `minHeight: 46`, `primary.bg`）。

---

## 六、模块 5：`MineView` / `MineScreen`（我的整页）

> **对应验收**：需求 16、D7（**彻底移除原型 `RequirementsSheet`**）、AC-10、AC-15。

### 6.1 页面结构与 2×2 动态统计卡

```text
SafeAreaView (edges={['top']}, bg: surface.canvas)
ScrollView (px: 16, py: 12, maxWidth: 680 on tablet)
├── [Header]
│   ├── Title: "我的" (22pt extrabold, text.primary)
│   └── Subtitle: activeFilm ? "当前学习：{activeFilm.title}" : "还没有导入影片" (14pt text.secondary)
│
├── [2x2 Stats Grid] (flexDirection: row, flexWrap: wrap, gap: 12, mt: 14)
│   ├── Card 1 (当前活跃片/影片库):
│   │   Label: "影片库影片数" (12pt text.secondary)
│   │   Value: "{films.length}" (24pt extrabold text.primary tabular-nums)
│   │   Sub:   activeFilm ? "{activeFilm.title}" : "暂无影片" (12pt text.muted, numberOfLines: 1)
│   ├── Card 2 (总完成遍数):
│   │   Label: "总完成遍数" (12pt text.secondary)
│   │   Value: "{totalCompletedPasses}" (24pt extrabold primary.bg tabular-nums)
│   │   Sub:   activeFilm ? "当前片均 {avgWatch}/100 遍" : "—" + 微型进度条 (height: 4, overallPct%)
│   ├── Card 3 (当前片薄弱句):
│   │   Label: "薄弱句数" (12pt text.secondary)
│   │   Value: "{activeWeakCount}" (24pt extrabold success.fg tabular-nums)
│   │   Sub:   "可在「薄弱句」复读" (12pt text.muted)
│   └── Card 4 (已达成 100 遍场景):
│       Label: "已达成场景" (12pt text.secondary)
│       Value: activeFilm ? "{masteredCount}/{activeSceneCount}" : "0/0" (24pt extrabold mastered.fg tabular-nums)
│       Sub:   "100 遍 Mastered" (12pt text.muted)
│
├── [ActionEntries] (mt: 16, gap: 10) — 每项 minHeight: 64, radius.lg(16), bg: surface.raised, border: 1px border.default
│   ├── Entry 1: [folder-open-outline] "媒资与进度校准"
│   │            副文: activeFilm ? mediaStatusLabel : "先载入一部影片后可用" (无片时 disabled, opacity: 0.5)
│   ├── Entry 2: [cloud-download-outline / save-outline] "学习进度备份与恢复"
│   │            副文: "导出 JSON 备份防丢失，或粘贴备份文件恢复全部进度" (无片时也可用!)
│   └── Entry 3: [library-outline / film-outline] "快速载入示例片 / 管理影片库"
│                副文: hasUnloadedBuiltin ? "还有内置示例片可 1 键载入体验多片并存" : "前往「影片库」切换或管理已载入影片"
│
├── [SystemStatusSection] (mt: 14, gap: 8)
│   ├── SQLite 状态条: StatusBanner(tone="success", icon="server-outline",
│   │                  message="离线数据库已就绪 · 影片、断点与薄弱句均安全存于本机")
│   └── 后台音频状态条: 沿用 Phase 1 三态 (ready: success / pending: neutral / error: error + "重试启用")
│
└── [DangerZone] (仅 films.length > 0 时显示, mt: 20, mb: 24)
    ├── 未展开态: AppPressable (minHeight: 44, center, gap: 6)
    │            [refresh-outline 16pt text.secondary] + "清空影片库（回到首次打开空态）" (14pt text.secondary)
    └── 展开态 (InlineDangerConfirm): p: 14, radius.lg(16), bg: error.softBg, border: 1px error.softBorder
        ├── Warn: "将清空全部 {films.length} 部影片、所有学习进度、薄弱句及本地导入的音视频文件，此操作不可恢复。建议先导出进度备份。"
        └── BtnRow (mt: 12, justifyContent: flex-end, gap: 10):
            ├── [取消] minHeight: 44, px: 16, radius.md, bg: surface.elevated, text: text.primary
            └── [确认清空] minHeight: 44, px: 16, radius.md, bg: error.solidBg (#DC2626), text: error.solidFg (#FFF)
```

---

## 七、模块 6：学习进度备份与恢复抽屉（`BackupSheet`）

> **对应验收**：AC-15（学习进度 JSON 导出与恢复，校验异常 JSON 安全拒绝且不破坏现有数据）。

### 7.1 抽屉结构与两段切换

- 基于 `BottomSheetModal`（`maxHeightRatio={0.90}`, `scrollable={true}`），标题 `学习进度备份与恢复`，副标题 `仅备份影片目录、场景遍数/断点/覆盖率与薄弱句（不含大体积音视频文件）`。
- 顶部两段式切换（`role="tablist"`, `minHeight: 44`）：**`导出备份`** / **`导入恢复`**。

### 7.2 Tab 1：导出备份

```text
├── [ExportSummaryCard] p: 14, radius.lg(16), bg: surface.raised, border: 1px border.default
│   ├── Header: [checkmark-circle 18pt success.solidBg] + "当前可备份内容" (14pt bold text.primary)
│   ├── Grid/Rows (13pt text.secondary tabular-nums, mt: 8, gap: 4):
│   │   ├── "影片数量：{films.length} 部"
│   │   ├── "场景进度与断点：{progressCount} 条"
│   │   ├── "薄弱句本：{weakCount} 条"
│   │   └── "备份体积：约 {sizeKb} KB（JSON v2 标准格式）"
│   └── Note (12pt text.muted, mt: 6): "恢复后，本地大体积 MP4/M4A 需在「媒资与校准」中重新关联。"
│
├── [CollapsibleJsonPreview] mt: 12
│   ├── ToggleBtn (minHeight: 44): [code-slash-outline 16pt] + "展开 / 收起备份 JSON 预览" + [chevron-down / chevron-up]
│   └── CodeBox (展开后): maxHeight: 160, p: 12, radius.md, bg: surface.canvas, border: border.subtle
│       └── 等宽文本 (font.family.mono, 12pt, success.fg, 仅展示前 2000 字符 + 省略提示防超长卡顿)
│
└── [ExportActions] (FixedFooter, gap: 10)
    ├── [分享 / 保存备份] minHeight: 48, radius.lg, bg: primary.bg, text: text.onPrimary (15pt extrabold)
    │   (调用 RN 原生 Share.share({ message: jsonString, title: '100LS 学习进度备份' }), 无数据时 disabled)
    └── [复制备份 JSON] minHeight: 44, radius.lg, bg: surface.elevated, border: 1px border.default, text: text.primary
        (若未装 Clipboard 原生模块，可在预览框开启 selectable={true} 辅助全选或用 expo-clipboard；推荐由前端确认零新依赖方案，保证点击后必有清晰 Toast 反馈)
```

### 7.3 Tab 2：导入恢复（含强校验与覆盖前二次确认）

```text
├── [ImportToolbar] flexDirection: row, justifyContent: space-between, alignItems: center
│   ├── Label: "粘贴或选取备份 JSON" (14pt bold text.primary)
│   └── RightBtns (gap: 8):
│       ├── [选 .json 文件] (minHeight: 44, px: 10, radius.md, bg: surface.elevated, 复用 expo-document-picker)
│       └── [清空] (仅 input 非空显示, minHeight: 44, px: 10, 12pt text.secondary)
│
├── [JsonInput] mt: 8, minHeight: 150, maxHeight: 220, p: 12, radius.md(12),
│   bg: surface.canvas, border: 1px (hasError ? error.border : border.default)
│   multiline, textAlignVertical: 'top', fontFamily: font.family.mono, fontSize: 12, color: text.primary
│   placeholder: "将此前导出的 100LS 备份 JSON 粘贴到此处…" (placeholderTextColor: text.muted)
│
├── [ValidationError] (校验失败时展示)
│   mt: 10 → StatusBanner(tone="error", icon="warning-outline", message="校验失败：{errorReason}（当前学习数据未被修改）")
│
├── [ValidateBtn] (未通过预校验时显示)
│   mt: 12, minHeight: 48, radius.lg, bg: primary.bg, text: text.onPrimary
│   "校验备份内容" (input 为空时 disabled, opacity: 0.5)
│
└── [InlineRestoreConfirm] (校验通过后展开, mt: 12, p: 14, radius.lg, bg: warning.softBg, border: 1px warning.softBorder)
    ├── Summary (13pt bold text.primary, tabular-nums):
    │   "校验通过：含 {parsed.filmCount} 部影片、{parsed.progressCount} 条场景进度、{parsed.weakCount} 条薄弱句（导出于 {exportedDate}）。"
    ├── Warn (12pt warning.fg, mt: 6, lineHeight: 18):
    │   "确认恢复将覆盖本机当前的全部学习进度与薄弱句，且无法撤销。是否继续？"
    └── BtnRow (mt: 12, flexDirection: row, justifyContent: flex-end, gap: 10)
        ├── [取消] minHeight: 44, px: 16, radius.md, bg: surface.raised, text: text.primary
        └── [确认覆盖恢复] minHeight: 44, px: 16, radius.md, bg: primary.bg, text: text.onPrimary (恢复中显示 ActivityIndicator)
```

---

## 八、Phase 2 全局五态核对表与新增图标映射

### 8.1 全模块五态覆盖验收表

| 模块 | 默认态 | 加载态 | 空态 | 错误态 | 禁用 / 确认态 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`EmptyHomeScreen`** | 三步引导 + 双内置快载 | 按钮内联 `ActivityIndicator` + 双键锁定 | 即为空态本身 | `StatusBanner(error)` + 重试 | 载入中双键 `opacity: 0.5` |
| **`LibraryScreen`** | 多片卡 + 来源/媒资徽章 | 删片/载入中按钮 `ActivityIndicator` | 无片空态引导卡 | 本地媒资失效红标提示 | 行内二次确认删片（44pt 双键） |
| **`WeakCuesScreen` / `Modal`** | 双语卡 + 复读引导 + 偷看次数 | 列表即刻响应 | 无片空态 + 无句空态 | — | 行内二次确认移除（44pt 双键）；复读态横条不加 `peekCount` |
| **`MediaSheet`（2 步）** | StepBar + 分段切换 + 单场微调 | 选本地文件拷贝 `ActivityIndicator` + 保存中 | 未选文件占位提示 | LAN 缺地址/非 `http(s)` 拦截 + 文件失效警告 | 移除文件/全局校准均行内二次确认；微调 0/100 边界禁用 |
| **`MineScreen`** | 2×2 动态统计 + 3 入口 + 双状态条 | 清空中按钮 loading | 无片时统计降级 `0` / `—` | 后台音频失败带「重试启用」 | 无片时「媒资校准」`opacity: 0.5`；清空影片库行内确认 |
| **`BackupSheet`** | 导出摘要 + 折叠预览 / 粘贴恢复 | 恢复事务执行中 `ActivityIndicator` | 无片时禁导出并说明 | 非法 JSON 内联报错不损现数据 | 覆盖恢复前行内二次确认（44pt 双键） |

### 8.2 Phase 2 新增 `Ionicons` 图标映射（零新增原生依赖）

| 语义用途 | `Ionicons` 图标名 | 建议尺寸 |
| :--- | :--- | :---: |
| 一键载入内置包 / 亮点 | `sparkles` / `sparkles-outline` | 18pt / 36pt |
| 载入示例短片 | `add-circle-outline` | 22pt |
| 本地/媒资就绪勾标 | `checkmark-circle` | 18–20pt |
| 单场景微调减 / 加 | `remove` / `add` | 20pt |
| 进度备份与恢复入口 | `save-outline` / `share-outline` | 20pt |
| JSON 预览代码图标 | `code-slash-outline` | 16pt |
| 离线 SQLite 数据库状态 | `server-outline` | 18pt |
| 清空影片库危险操作 | `refresh-outline` | 16pt |
| 选取 `.json` 文件 | `document-text-outline` | 16pt |
| 折叠展开箭头 | `chevron-down` / `chevron-up` | 18pt |

### 8.3 响应式与安全区提醒（给 `@frontend-engineer`）
1. **平板适配（`width >= 768`）**：`EmptyHomeScreen`、`LibraryScreen`、`WeakCuesScreen`、`MineScreen` 内容容器统一 `maxWidth: 680` 居中；`BottomSheetModal` 在平板上同样居中 `maxWidth: 600` 防止抽屉过宽拉伸输入框。
2. **小屏防挤压（`375px`）**：所有行内确认条的警告文案与按钮分两行排布（文案独占顶行，双 44pt 按钮右对齐占底行），禁止把长确认文案与两个按钮硬塞在一行。
3. **键盘避让**：`MediaSheet`（Step 1 URL 输入 & Step 2 遍数输入）与 `BackupSheet`（多行 JSON 输入框）均托管在 `BottomSheetModal` 内，其 `FixedFooter` 随 `KeyboardAvoidingView` 同步上移，确保主提交按钮永远不被软键盘遮挡。
