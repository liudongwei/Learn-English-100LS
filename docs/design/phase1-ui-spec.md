# 100LS Phase 1 UI/UX 详细实现规格书（RN / Expo SDK 58）

> **文档状态**：Phase 1 · Wave 1 正式设计交付（依据 PM 已批准方案 [prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md) v1.1）  
> **设计事实源**：[100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json)（**v0.3**）  
> **目标承接角色**：`@frontend-engineer`（`P1-FE-01` / `P1-FE-02`）、`@qa-engineer`（`P1-QA-01` 验收基准）  
> **锁定决策约束**：Dark-only 暗色基线（D1）、前 3 遍严格锁定字幕模式并带锁图标轻提示（D2）、图标沿用 `@expo/vector-icons` 的 `Ionicons`（确认项 3）、全站零硬编码色值、所有交互控件触控热区 **≥ 44×44pt**。

---

## 一、Design Tokens v0.3 消费与主题模块规范

### 1.1 `mobile/src/theme/` 模块结构约定

前端在 `mobile/src/theme/` 下建立唯一主题事实源，直接读取或强类型镜像 `design/tokens/100ls-design-tokens.json`（v0.3）：

- **`tokens.ts`**：解析 `{color.primitive.*}` 引用，导出扁平且强类型的 `DARK_THEME` 常量（过滤 JSON 中的 `_note` / `_rule` / `_theme` 元信息键）。
- **`ThemeContext.tsx`**：提供 `<ThemeProvider>` 与 `useTheme()` Hook（Phase 1 默认返回 `DARK_THEME`，保留 `mode` 扩展位供未来双主题接入）。
- **禁止项**：组件 `StyleSheet.create` 中**严禁出现**裸十六进制色值（如 `#F59E0B`、`#131722`）或拼串透明度（如 `` `${stage.color}20` ``）；必须全部通过 `theme.colors.*`、`theme.stage.*`、`theme.stageSurface.*`、`theme.space.*`、`theme.radius.*`、`theme.font.*` 引用。

### 1.2 核心色彩与 WCAG AA（≥ 4.5:1）对比度验证表

| 语义用途 | Token 路径（`semanticDark`） | 实际色值 | 背景色值 | 实测对比度 | 达标 |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 主正文 | `text.primary` | `#F4F6FB` | `#131A2E` (`surface.raised`) | **15.4:1** | AAA |
| 次级说明/时间码 | `text.secondary` | `#8B94AD` | `#131A2E` / `#1A2340` | **5.68:1 / 5.11:1** | AA |
| 输入框占位/最弱提示 | `text.muted` | `#828CA8` | `#131A2E` / `#1A2340` | **5.13:1 / 4.61:1** | AA |
| 主 CTA 按钮文字 | `primary.fg` on `primary.bg` | `#1A1206` | `#F59E0B` | **8.62:1** | AAA |
| 通勤/成功实心按钮文字 | `success.solidFg` on `success.solidBg` | `#06231A` | `#10B981` | **6.56:1** | AA |
| 字幕选中芯片文字 | `info.fg` on `info.bg` | `#FFFFFF` | `#2563EB` | **5.16:1** | AA |
| 危险实心按钮文字 | `error.solidFg` on `error.solidBg` | `#FFFFFF` | `#DC2626` | **4.83:1** | AA |
| 100 遍 Mastered 徽章 | `mastered.fg` on `mastered.bg` | `#FCD34D` | `#451A03` | **9.90:1** | AAA |
| 全局 Toast 文案 | `text.onToast` on `overlay.toastBg` | `#131A2E` | `#FFFFFF` | **15.8:1** | AAA |

### 1.3 `ls100Rules.ts` 阶段 ID 契约（决策 v4 + D2 + AC-03）

`ls100Rules.ts` 不再输出硬编码十六进制 `color`，统一输出 `stageId: StageId`：

```ts
export type StageId =
  | 'blind'       // completed === 0 (第 1 遍：盲听摸底，强锁 none)
  | 'zhProof'     // completed === 1 (第 2 遍：中字校对，强锁 zh)
  | 'enFocus'     // completed === 2 (第 3 遍：英字攻坚，强锁 en)
  | 'shadowing'   // completed 3..19 (第 4–20 遍：盲听跟读，解锁字幕 + 偷看)
  | 'internalize' // completed 20..99 (第 21–100 遍：脱敏内化，解锁字幕 + 偷看)
  | 'mastered';   // completed >= 100 (终态：已达成 100 遍，禁止出现“第 101 遍”)
```

- 主题查色路径：主色 `tokens.stage[stageId]`，徽章底色 `tokens.stageSurface[stageId].bg`，徽章描边 `tokens.stageSurface[stageId].border`。

---

## 二、5 个基础原子组件规格（`mobile/src/components/ui/`）

### 2.1 `AppPressable`（统一交互按钮底座）

解决现网全站无按压态、触控热区 < 44pt、无障碍属性缺失三大问题。

| 属性 | 类型 | 默认值 | 说明 |
| :--- | :--- | :---: | :--- |
| `onPress` | `() => void` | — | 点击回调 |
| `disabled` | `boolean` | `false` | 禁用时自动应用 `opacity: interaction.disabledOpacity` (`0.5`) |
| `enforceMinTouchTarget` | `boolean` | `true` | 若视觉宽高 `< 44`，自动补充对称 `hitSlop` 至热区 `≥ 44×44pt` |
| `pressedStyle` | `StyleProp<ViewStyle>` | `{ opacity: 0.8 }` | 按压态默认走 `interaction.activeOpacity` (`0.8`)，幽灵按钮可传 `overlay.pressLight` |
| `accessibilityLabel` | `string` | **必填**（图标按钮） | 屏幕阅读器朗读标签 |
| `accessibilityRole` | `'button' \| 'tab' \| 'radio' \| 'link'` | `'button'` | 语义角色 |
| `accessibilityState` | `{ disabled?, selected?, checked?, busy? }` | 自动同步 `disabled` | 供 VoiceOver / TalkBack 播报状态 |

- **规则**：禁止任何新建或重构页面直接使用裸 `<Pressable>` 省略按压反馈或热区保障；若存在“逻辑禁用但需弹说明 Toast”的场景（如 1–3 遍锁定字幕芯片），传 `visualDisabled={true}`（呈现禁用视觉 + `accessibilityState={{ disabled: true }}`），但保留 `onPress` 触发说明反馈。

### 2.2 `BottomSheetModal`（统一底部抽屉壳）

替代 Web 原型 `absolute inset-0` 与 `sticky bottom-0`，统一承载 `DialogueDrawer`、`WeakSheet` 及现有 `MediaSetupModal` 改造。

```text
┌─────────────────────────────────────────┐
│  Dim Backdrop (overlay.backdrop 65%)    │ ← 点击遮罩关闭
│                                         │
├─────────────────────────────────────────┤ ← radius.xl (24) 顶部双圆角
│  [Header]  标题 (font.size.xl, 800)   ✕ │ ← 关闭键 44x44pt 热区
│            副标题 (font.size.sm, dim)   │   borderBottom: border.subtle
├─────────────────────────────────────────┤
│  [Scrollable Body] (flex: 1)            │ ← ScrollView / FlatList
│  paddingHorizontal: space.5 (20)        │   keyboardShouldPersistTaps="handled"
│  ...内容区...                           │
├─────────────────────────────────────────┤
│  [Fixed Footer] (可选, 非 sticky)        │ ← bg: surface.sheet
│  paddingBottom: max(space.4, insets.btm)│   borderTop: border.subtle
└─────────────────────────────────────────┘
```

- **必备能力**：
  1. `<Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>`（确保 Android 物理返回键关闭）；
  2. 外层包裹 `<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>`（根治输入框被软键盘遮挡）；
  3. 高度模式：`maxHeightRatio?: number`（`DialogueDrawer` 为 `0.78`，`WeakSheet` / `MediaSetupModal` 为 `0.88`）；
  4. 背景色固定 `surface.sheet`（`#101830`），底部自动叠加 `useSafeAreaInsets().bottom`；
  5. 弹窗内容容器设 `accessibilityViewIsModal={true}`，关闭按钮 `accessibilityLabel="关闭弹窗"`。

### 2.3 `StatusBanner`（统一状态提示条）

对接 `color.apiStatusToSemantic` 四档语义色，承载未导入媒资提示、临时文件失效警告、播放器错误、Android 无音轨诊断、后台音频异常等。

| 属性 | 类型 | 说明 |
| :--- | :--- | :--- |
| `tone` | `'success' \| 'warning' \| 'error' \| 'info' \| 'neutral'` | 自动取 `semanticDark[tone].{softBg, softBorder, fg}` |
| `icon` | `IoniconsName` | 18pt 左侧图标，色值同 `fg` |
| `message` | `string` | `font.size.xs` (12pt), `lineHeight: 18`（**严禁使用 11pt**） |
| `actionLabel` / `onAction` | `string` / `() => void` | 右侧动作按钮，最小高度 `36pt` + `hitSlop` 至 `44pt`；`error` 态用 `error.solidBg (#DC2626)` + 白色字（AA 4.83:1） |
| `dismissible` / `onDismiss` | `boolean` / `() => void` | 可选右侧关闭图标按钮（44×44pt 热区），防止旧错误残留 |

### 2.4 `StageBadge`（100LS 阶段语义徽章）

| 属性 | 类型 | 说明 |
| :--- | :--- | :--- |
| `stageId` | `StageId` | 决定色彩与图标（`mastered` 自动带 `trophy` 金色图标） |
| `label` | `string` | 如 `第 1 遍 · 盲听摸底` / `已达成 100 遍 · Mastered` |
| `size` | `'sm' \| 'md'` | `sm` 用于列表/紧凑条（`font.size.xs` 12pt，`paddingVertical: 3, paddingHorizontal: 8`）；`md` 用于播放页顶部（`font.size.xs` 12pt，`paddingVertical: 4, paddingHorizontal: 10`） |

- 样式：`borderRadius: radius.full`、`borderWidth: 1`、`backgroundColor: stageSurface[stageId].bg`、`borderColor: stageSurface[stageId].border`、`color: stage[stageId]`。
- `mastered` 终态特殊表现：显示 `trophy` 图标 + 文案 **`已达成 100 遍 · Mastered`**，禁止显示 `即将第 101 遍`。

### 2.5 `FeedbackToast`（全局悬浮轻提示）

- **挂载位置**：`App.tsx` 最顶层（`pointerEvents="none"`），`position: 'absolute'`, `bottom: insets.bottom + 84`（自动避开底部导航栏或播放页打卡栏）。
- **视觉规范**：`backgroundColor: overlay.toastBg (#FFFFFF)`、`borderRadius: radius.full`、`paddingHorizontal: space.4 (16)`、`paddingVertical: 10`、`shadow.md`；文字 `text.onToast (#131A2E)`、`font.size.sm (14)`、`font.weight.semibold`。
- **交互规范**：默认停留 `2600ms` 自动淡出；连续触发新消息时清除旧定时器立即替换；设 `accessibilityLiveRegion="polite"` 供读屏即时播报。

---

## 三、四栏底部导航壳与 Phase 1 / Phase 2 页面边界

### 3.1 底部四栏导航规格（`BottomTabBar`）

```text
┌─────────────────────────────────────────────────────────┐ ← borderTop: 1px border.default
│  ══════                                                 │ ← 选中项顶部 2pt 琥珀指示条 (width: 32)
│  [home]        [film]        [bookmark 3]    [person]   │ ← icon 22pt, 角标 bg: primary.bg
│   首页          影片库           薄弱句          我的     │ ← label 12pt (font.size.xs)
│                (paddingBottom: insets.bottom)           │ ← bg: surface.chrome (#0B1120)
└─────────────────────────────────────────────────────────┘
```

| Tab Key | 展示文案 | 图标（未选 / 选中） | 角标规则 | Phase 1 落地视图与 Phase 2 边界说明 |
| :--- | :--- | :--- | :--- | :--- |
| `home` | `首页` | `home-outline` / `home` | 无 | **Phase 1 完整落地**：新版 `HomeView`（总览卡 + 继续学习英雄卡 + 单行摘要 + 横向 `ScenePager`）。 |
| `library` | `影片库` | `film-outline` / `film` | 无 | **Phase 1 过渡完整态**：展示当前内置《诺丁山》卡片（2px 琥珀高亮框 + “学习中”胶囊 + 场景/均遍/媒资来源摘要）+ 底部虚线卡片「导入新影片（多影片库将于下一版本开放）」，点击弹出 Toast 预告，杜绝空白 Tab。Phase 2 接入 SQLite 多片切换与删除。 |
| `weak` | `薄弱句` | `bookmark-outline` / `bookmark` | `weakCount > 0` 显示琥珀胶囊数字（`>99` 显示 `99+`） | **Phase 1 完整落地整页**：原 `WeakCuesModal` 升级为 `WeakView` 独立整页，保留真实中英台词、`peekCount`、点击直达播放页并自动开启单句循环、右侧独立 44×44pt 垃圾桶移除 + Toast 提示。 |
| `mine` | `我的` | `person-outline` / `person` | 无 | **Phase 1 完整落地基础版**：2×2 真实统计网格（影片数 `1` / 当前场景数 / 平均遍数+进度条 / 薄弱句数）+ 功能入口「媒资 / 校准」（唤起已完成 `BottomSheetModal` 键盘避让改造的 `MediaSetupModal`）。**正式移除 `RequirementsSheet`**（D7）。Phase 2 补齐进度导出/恢复与清空影片库。 |

### 3.2 导航显示隐藏与 Android 返回键规范

1. **沉浸式隐藏**：进入 `PlayerScreen` 时，底部四栏导航完全隐藏；退出 `PlayerScreen` 后恢复底栏并**停留在进入播放页前的原 Tab**（例如从「薄弱句」点进复读，返回仍回到「薄弱句」）。
2. **Android 物理返回键（`BackHandler`）**：
   - 若任意 `BottomSheetModal` 打开 → 优先关闭弹窗；
   - 若处于 `PlayerScreen` → 暂停双引擎并返回原 Tab（**禁止直接退出 App**）；
   - 若处于非 `home` 的其他 Tab → 返回 `home` Tab；
   - 仅在 `home` Tab 且无弹窗时允许系统默认退出行为。
3. **热区与无障碍**：每个 Tab 按钮 `flex: 1`、`minHeight: 52`（含上下内边距 ≥ 44pt），`accessibilityRole="tab"`、`accessibilityState={{ selected }}`；`weak` Tab 动态播报 `薄弱句，已收录 ${weakCount} 句`。

---

## 四、首页重构规格（`HomeView` + `ScenePager`）

### 4.1 页面层级与布局草图

```text
SafeAreaView (edges={['top']}, bg: surface.canvas #070B16)
ScrollView (paddingBottom: space.6)
├── [Header] paddingHorizontal: 16, paddingTop: 12
│   ├── Kicker: "100LS 电影精听跟读" (14pt bold, primary.bg #F59E0B)
│   ├── MovieTitle: "{movie.title} · {movie.titleEn}" (22pt extrabold, text.primary, numberOfLines=2)
│   └── [ProgressPanel] mt: 12, radius.lg(16), bg: surface.raised, border: border.default
│       ├── Row: "{totalScenes} 个场景 · {totalCues} 句对白" (12pt, text.secondary)
│       │        "均 {avg} / 100 遍 ({pct}%)" (12pt bold, primary.bg, tabular-nums)
│       ├── ProgressTrack (h: 6, radius.full, overlay.trackBg) -> Fill (primary.bg)
│       └── [Optional StatusBanner] 未导入媒资(warning) / 临时文件失效(error) → 点开媒资配置
│
├── [ResumeHeroCard] mx: 16, mt: 16, p: 16, radius.xl(24), bg: primary.bg (#F59E0B)
│   ├── TopRow: [play 14pt] "继续学习" (14pt extrabold, text.onPrimary #1A1206)
│   ├── Title:  "Scene {no} · {stageLabel}" (22pt extrabold, text.onPrimary)
│   │           (若 completed >= 100 → "Scene {no} · 已达成 100 遍")
│   ├── Meta:   "上次看到 {absTime} / {endTime} · 本遍覆盖 {cov}%" (14pt semibold, text.onPrimary, opacity: 0.85, tabular-nums)
│   │           (若本遍尚未开始 → "{scene.summary}" 或 "已刷 {completed}/100 遍 · 点击开始")
│   └── ActionRow (flexDirection: row, gap: 8, mt: 14)
│       ├── [视频续播] flex: 1, minHeight: 48, radius.lg(16), bg: surface.raised(#131A2E), text: #FFFFFF + Amber icon
│       └── [通勤音频] flex: 1, minHeight: 48, radius.lg(16), bg: overlay.pressDark, border: 1.5px rgba(26,18,6,0.28), text: text.onPrimary
│
└── [ScenePickerSection] mt: 20
    ├── HeaderRow (px: 16): "选择场景" (18pt extrabold) | "点数字进入 · 左右滑动" (12pt text.secondary)
    ├── [FocusedSceneLine] mx: 16, mt: 10, px: 12, py: 10, radius.md(12), bg: surface.raised, border: border.default
    │   └── 单行/两行精简信息 (13–14pt, tabular-nums):
    │       "Scene {no} · {start}-{end} · {cueCount}句 · 已刷 {completed}/100" (若有断点追加 "· 上次 {pos}")
    └── [ScenePager] mt: 12, px: 8, flexDirection: row, alignItems: center
        ├── [LeftArrowBtn] 44x44pt 热区 (chevron-back 22pt, 往前翻 5 格)
        ├── [Horizontal FlatList] flex: 1, showsHorizontalScrollIndicator={false}
        │   └── Item (width: 56pt, alignItems: center, gap: 4)
        │       ├── [NumberTile] 46x46pt, radius.lg(16), font.size.lg(18) bold tabular-nums
        │       └── [StatusIndicator] height: 16pt
        └── [RightArrowBtn] 44x44pt 热区 (chevron-forward 22pt, 往后翻 5 格)
```

### 4.2 `ScenePager` 5 态数字块视觉规格

| 场景状态 | 判定条件 | 数字块样式（46×46pt） | 下方状态指示（16pt 高） | 无障碍播报 |
| :--- | :--- | :--- | :--- | :--- |
| **上次学习（当前聚焦）** | `sceneNo === resumeSceneNo` | `bg: primary.bg (#F59E0B)`, `text: text.onPrimary` | 6×6pt 琥珀圆点 | `Scene N，上次学到这里，点击进入` |
| **100 遍已达成（Mastered）** | `completed >= 100` | `bg: mastered.bg (#451A03)`, `border: 1.5px mastered.border (#FBBF24)`, `text: mastered.fg (#FCD34D)` | `checkmark-circle` 12pt 金色图标 + `100` | `Scene N，已达成 100 遍，点击进入` |
| **本遍进行中（有断点）** | `!isResume && (positionMs > 0 \|\| coverage > 0)` | `bg: surface.raised`, `border: 1px border.default`, `text: text.primary` | 6×6pt 翠绿圆点（`success.solidBg`） | `Scene N，进行中，已刷 X 遍，点击进入` |
| **已刷 ≥1 遍** | `!isResume && completed > 0` | `bg: surface.raised`, `border: 1px border.default`, `text: text.primary` | `{completed}遍`（12pt 紧凑数字，色值 `success.fg #6EE7B7`，`tabular-nums`） | `Scene N，已刷 X 遍，点击进入` |
| **未开始** | `completed === 0 && positionMs === 0` | `bg: surface.raised`, `border: 1px border.subtle`, `text: text.secondary` | 空白占位 | `Scene N，未开始，点击进入` |

- **自动滚动与翻页**：挂载或 `resumeSceneNo` 变化时，调用 `flatListRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true })`（配合 `getItemLayout` 定宽 `56pt` 零测量开销）；左右箭头按当前偏移 `± 5 * 56pt` 平滑滚动。

---

## 五、一屏化播放页重构规格（`PlayerScreen` + `SeekBar` + `DialogueDrawer`）

### 5.1 375×667 小屏（iPhone SE）垂直高度预算（核心红线：一屏装下零截断！）

| 区块 | 375px 屏实占高度 | 关键布局约束 |
| :--- | :---: | :--- |
| SafeArea Top（SE 为 20pt；刘海屏 47pt） | `20–47pt` | `SafeAreaView edges={['top', 'bottom']}` |
| 1. Top Bar（返回 + 薄弱句角标 + 视频/音频胶囊） | `48pt` | `height: 48`, `px: 12` |
| 2. 场景元信息与 `StageBadge` 紧凑行 | `38pt` | 单行：`StageBadge` + `Scene N · 04:13` + 右侧简洁来源标记（本地/局域网/演示） |
| 3. 媒体视口（Video 16:9 / Audio 通勤卡 / Sim 卡） | **紧凑屏 `184pt`** / 标准屏 `211pt` | 375×667（`height < 700`）限定 `maxHeight: 184`；常规屏（`>=700`）按 `aspectRatio: 16/9`（211–220pt） |
| 4. 当前句字幕台 + 偷看操作行（`subStage`） | `68pt` | 固定 `minHeight: 64`, `maxHeight: 78`（双语 2 行截断，超出看抽屉）；盲听态左提示+右「偷看字幕 (4s)」 |
| 5. 带句界刻度的 `SeekBar` + 双时间码 | `52pt` | 触控区 `36pt`（含 `hitSlop` 至 44pt）+ 时间码行 `16pt` |
| 6. Layer 1 主播控（上一句 / 64pt 播放键 / 下一句） | `72pt` | `py: 4`, 居中 64×64pt 圆形主播放键 |
| 7. Layer 2 横滑设置 Chips | `46pt` | 单行 `ScrollView horizontal`，芯片视觉 `36pt` + `hitSlop` 至 `44pt` |
| 8. 场景切换 + 「全部对白 (N 句)」抽屉入口行 | `44pt` | 左「上一场景」、中「全部对白 (N 句)」、右「下一场景」 |
| 9. 底部固定透明打卡栏（`surface.chrome`） | `64pt` | `paddingVertical: 10`, 左覆盖进度条+文案 / 右打卡主按钮 |
| SafeArea Bottom（SE 为 0pt；刘海屏 34pt） | `0–34pt` | 由 `SafeAreaView` 处理 |
| **总计（iPhone SE 667pt / iPhone 14 844pt）** | **`636pt / 724pt`** | **SE 剩余 31pt 呼吸空间，iPhone 14 剩余 120pt，彻底根治截断！** |

> **报错条出现时的弹性规则**：当 `playerError` 或 `audioDiagnosis` 警告条出现时，媒体视口下方允许主容器极小幅度纵向弹性滚动（或自动折叠警告条为单行可点展开），确保底部打卡栏永远固定贴底不移出屏幕。

### 5.2 各区块逐项交互规格

#### A. Top Bar（48pt）
- **左**：`AppPressable` 返回按钮（`chevron-back` 22pt + `场景列表` 15pt semibold，minHeight 44pt）。
- **右**：
  1. **薄弱句角标胶囊**：`bookmark` 16pt + `{weakCount}`（`tabular-nums`），`bg: primary.softBg`, `border: primary.softBorder`, `text: primary.bg`，热区 `≥ 44×44pt`，点击打开 `WeakSheet`；
  2. **视频/音频大胶囊切换**：`bg: surface.raised`, `border: border.default`, `radius.full`, `padding: 3`；两段 `视频` / `音频` 各 `minHeight: 38`（+ `hitSlop` 达 44pt），选中态 `bg: primary.bg`, `text: text.onPrimary`。切换时保持当前位置与覆盖率不变。

#### B. 媒体视口（3 态）
1. **视频模式（有视频源）**：`VideoView` (`contentFit="contain"`) + 硬字幕 `BlurView`（`intensity: 85, tint: 'dark'`，顶边 1px `primary.softBorder`）；**加载缓冲时**叠加半透明居中 `ActivityIndicator`（`primary.bg`）+ `加载视频中…`（12pt）。
2. **音频模式（有音频源）**：`bg: surface.commute (#0A1F18)`，居中 `headset` 32pt（`success.solidBg`）、主标题「通勤后台磨耳朵模式」（16pt extrabold `success.solidBg`）、副标题 `{formatMs(currentMs)} / {formatMs(scene.endMs)}` + 后台音频状态行（`ready` 翠绿 / `pending` 次级 / `error` 红字 + 44pt 热区「重新启用后台播放」按钮）。
3. **无媒资演示态（`isSimMode`）**：`bg: surface.raised` + 居中 `film-outline` 28pt（`primary.bg`）+「纯字幕定时跟读演示模式」+「演示模式不计入真实遍数，点此导入本地或局域网媒资」（点击打开媒资配置）。

#### C. 当前句字幕台 + 偷看控制（`subStage`）
- **1–3 遍（字幕锁定）**：
  - 第 1 遍（`blind`）：居中显示「第 1 遍盲听摸底 — 专注语音与语调」（`text.secondary` 14pt），**不显示「偷看字幕」按钮**（AC-01）。
  - 第 2 遍（`zhProof`）：仅展示当前句中文（16pt bold `text.primary`，最多 2 行）。
  - 第 3 遍（`enFocus`）：仅展示当前句英文（16pt bold `text.primary`，最多 2 行）。
- **第 4 遍起（`shadowing` / `internalize` / `mastered`）**：
  - 若 `subtitleMode === 'none'` 且未偷看：左右结构——左「盲听中 — 专注听语音与语调」（14pt `text.secondary`），右琥珀胶囊按钮 **`[eye] 偷看字幕 (4s)`**（minHeight 44pt）。
  - **点击偷看后（AC-02）**：
    1. **仅当前 `subStage`** 临时展示当前句英文+中文，**绝对不改变 `DialogueDrawer` 的全局 `subtitleMode`**（防全局剧透）；
    2. 按钮进入倒计时禁用态：`偷看中 (3s)` → `(2s)` → `(1s)`，并在 `subStage` 底边渲染一条 `2pt` 琥珀色 4 秒缩减进度条；
    3. 自动调用 `onPeekCue` 收录薄弱句，并触发 `FeedbackToast`（首次「已记入盲听薄弱句本」，重复「已在薄弱句本中 · 偷看 N 次」）。
  - 若 `shadowCountdown`（句末停顿等待中）：`subStage` 顶部显示翠绿状态胶囊「停顿跟读中… ({pauseSec}s)」。

#### D. 带句界刻度的可拖 `SeekBar`
- **布局**：外层触控容器 `height: 36`（上下 `hitSlop: 6` 保证 44pt 垂直热区），轨道居中 `height: 6`, `radius.full`, `bg: overlay.trackBg`。
- **句界刻度（Ticks）**：按本场景每个 `cue.startMs` 的相对比例绘制 `1.5pt × 6pt` 竖线（`overlay.tickMark`）；**性能保护**：若单场景超过 80 句，按最小间距（如轨道宽度 / 80）均匀抽稀绘制，保证拖动 60fps 流畅。
- **已播填充与滑块**：填充条 `primary.bg`，当前位置滑块 `16×16pt` 白色圆形带 `2pt` 深色外描边与 `shadow.sm`；拖动时滑块放大至 `20×20pt`。
- **防刷规则（AC-07）**：拖动和点按 `SeekBar` 仅更新 `position`，**严禁**将跳过的区间写入已听秒桶 `coveredBuckets`。
- **双时间码行**（`font.size.xs` 12pt，`text.secondary`，`fontVariant: ['tabular-nums']`）：
  - 左：`{formatMs(currentMs)}（本场景 {formatMs(currentMs - scene.startMs)}）`
  - 右：`{formatMs(scene.endMs)}`

#### E. Layer 1 主播控 + Layer 2 横滑设置 Chips
- **Layer 1（拇指主控区）**：`flexDirection: 'row'`, `justifyContent: 'space-between'`, `alignItems: 'center'`, `paddingHorizontal: space.5 (20)`：
  - 左「上一句」：`bg: surface.raised`, `border: border.default`, `radius.lg(16)`, `minHeight: 48`, `px: 16`, `play-skip-back` 18pt + `上一句` 14pt bold；
  - 中「播放/暂停」：`64×64pt`（`touchTarget.playButton`），`radius.full`, `bg: primary.bg`, `shadow.md`，`play` / `pause` 30pt（`text.onPrimary`），`accessibilityLabel={isPlaying ? '暂停' : '播放'}`；
  - 右「下一句」：同左侧规格，`下一句` + `play-skip-forward` 18pt。
- **Layer 2（单行横滑 `ScrollView horizontal`，`gap: 8`, `px: 16`）**：所有芯片 `minHeight: 36` + `hitSlop: { top: 4, bottom: 4 }` 达 44pt，圆角 `radius.full`：
  1. **4 档字幕模式**（`隐字幕` / `仅中文` / `仅英文` / `中英双语`）：
     - 选中态：`bg: info.bg (#2563EB)`, `text: info.fg (#FFFFFF)`（AA 5.16:1）；
     - 未选中可用态：`bg: surface.raised`, `border: border.default`, `text: text.secondary`；
     - **1–3 遍严格锁定态（D2 / AC-01）**：显示 `lock-closed` 12pt 图标 + 文字，`opacity: interaction.disabledOpacity (0.5)`，点击**不切换模式**并弹 `FeedbackToast`：「第 {nextWatch} 遍「{stageTitle}」锁定为{推荐模式}；若已看过可在「我的 → 媒资/校准」调整遍数」。
  2. **遮罩硬字幕**（仅视频模式显示）：激活态 `bg: primary.softBg`, `border: primary.softBorder`, `text: primary.bg`。
  3. **分隔竖线**：`width: 1`, `height: 20`, `bg: border.default`。
  4. **单句循环**：`repeat` 15pt + `单句循环`，激活态 `bg: primary.softBg`, `border: primary.softBorder`, `text: primary.bg`。
  5. **句末停顿**（3 档循环 `0 → 2 → 4 → 0`）：文案 `停顿 关` / `停顿 2s` / `停顿 4s`，非 0 时呈现 `success.softBg` + `success.fg`。
  6. **语速**（4 档循环 `0.75 → 1 → 1.25 → 1.5 → 0.75`）：文案 `{rate}x 语速`，非 `1x` 时呈现 `primary.softBg` + `primary.bg`。
  7. **播完策略**（3 档循环 `pause → loop → next → pause`，AC-06）：文案 `播完暂停` / `单场循环` / `连播下场`，非暂停时呈现 `success.softBg` + `success.fg`。

#### F. 场景切换与「全部对白」抽屉入口行
- 居中：`AppPressable` 胶囊「`[list] 全部对白 ({sceneCues.length} 句)`」，`bg: surface.raised`, `border: border.default`, `minHeight: 40`（+ `hitSlop` 至 44pt），点击打开 `DialogueDrawer`。
- 左右：「上一场景」/「下一场景」（边界禁用 `opacity: 0.5`，最小热区 44pt）。

#### G. 底部固定透明打卡栏（`surface.chrome`）
- **左半区（`flex: 1`）**：
  - 微型覆盖进度条（`height: 4`, `radius.full`, `overlay.trackBg`，填充色未达标 `primary.bg` / 达标 `success.solidBg`）；
  - 第一行（13pt semibold `text.primary`, `tabular-nums`）：`本遍有效听读覆盖：{coveragePct}%（需 ≥85%）`；
  - 第二行（12pt `text.secondary`, `tabular-nums`）：
    - 演示模式：`纯字幕演示模式不支持打卡，请先关联媒资`；
    - 已达 100 遍：`已达成 100 遍 Mastered，可继续自由复听`；
    - 未达标：`还差 {remainingPct}%（约 {remainingCues} 句）达标`；
    - 已达标：`已达标，点击右侧完成本遍`。
- **右半区按钮**（`minHeight: 44`, `px: 14`, `radius.lg(16)`）：
  - `completed >= 100`：显示只读金色徽章 `StageBadge(stageId="mastered", label="已达成 100 遍")`（**不再出现第 101 遍**）；
  - 演示模式或未达 85%：`bg: surface.elevated (#1A2340)`, `text: text.secondary (#8B94AD)`（对比度 5.11:1 AA 达标！），点击弹说明 Toast；
  - 真实媒资且 `coveragePct >= 85`：`bg: primary.bg (#F59E0B)`, `text: text.onPrimary (#1A1206)`, 文案 `完成第 {nextWatch} 遍 (+1)`；
  - **打卡成功交互（AC-06）**：留在播放页，递增 `completed`、清零本遍秒桶与断点、自动切换至第 `nextWatch + 1` 遍对应推荐字幕模式，并弹 `FeedbackToast`：`第 {nextWatch} 遍完成！已刷 {newCompleted}/100`（若达到 100 遍则提示 `恭喜！Scene {no} 已达成 100 遍 Mastered！`）。

#### H. 按需底部对白抽屉（`DialogueDrawer`）
- 基于 `BottomSheetModal`（`maxHeightRatio={0.78}`）。
- 头部：标题 `全部对白 · Scene {no}（{sceneCues.length} 句）` + 副标题「点任意一句跳过去播放；列表自动定位到当前句」。
- 筛选栏：胶囊按钮「只看本场景薄弱句（{sceneWeakCount}）」（minHeight 44pt，选中琥珀橙）。
- 列表项（`FlatList`，打开时自动 `scrollToIndex` 居中滚至 `activeLocalIdx`）：
  - `minHeight: 52`, `paddingHorizontal: 20`, `paddingVertical: 10`, `borderBottom: border.subtle`；
  - 当前句高亮：`bg: primary.softBg` + 左侧 `3pt` `primary.bg` 竖条 + 时间码 `primary.bg` + 正文 `text.primary`；
  - **盲听保护**：当 `subtitleMode === 'none'`（不看临时 `peeking` 状态！）时，行文本显示 `[第 {nextWatch} 遍盲听句 #{index + 1}] 点此跳至该句音频`（`text.secondary`）；否则按 `subtitleMode` 显示真实英文/中文；
  - 右侧微标：若在薄弱句本显示琥珀 `bookmark` 16pt；若本会话偷看过显示琥珀 `eye` 16pt；
  - 点击任意行：`seekToMs(cue.startMs)` 并关闭抽屉。

---

## 六、五态矩阵与多端响应式适配规范

### 6.1 全局五态矩阵

| 界面状态 | 视觉与交互表现 |
| :--- | :--- |
| **默认态** | Dark-only 深海暗底 + 5 档表面阶梯 + 1px `border.default` + 等宽数字 `tabular-nums`。 |
| **加载 / 缓冲态** | 1. App 首屏读持久化完成前：展示深海背景居中 `ActivityIndicator(primary.bg)` +「加载学习进度…」（消除 0% 闪烁）；<br>2. 视频/音频切换缓冲期间：媒体视口叠加居中 `ActivityIndicator` +「缓冲中…」；<br>3. 媒资复制期间：按钮内联 `ActivityIndicator` 且其余选择项置 `disabledOpacity: 0.5`。 |
| **空态** | 1. 「薄弱句」无句：居中 `sparkles-outline` 36pt（`text.secondary`）+「暂无薄弱句。第 4 遍起盲听遇到听不清的台词，点“偷看”即可收集。」；<br>2. `DialogueDrawer` 筛选薄弱句为空：居中引导文案；<br>3. 场景对白为空：列表空态兜底，不崩溃。 |
| **错误态** | 统一使用 `StatusBanner(tone="error")`：视频加载失败/无音轨警告/后台音频失败均提供清晰中文原因 + 44pt 动作按钮（如「去重新导入」「重新启用」）+ **支持关闭并在切模式/重导后自动清空**，杜绝错误残留。 |
| **禁用 / 锁定态** | 统一 `opacity: interaction.disabledOpacity (0.5)`（**禁止使用 0.35**），确保文字对比度可辨识；1–3 遍字幕锁增加 `lock-closed` 图标并响应点击弹 Toast 解释规则；100 遍终态展示金色 `StageBadge(mastered)` 替代 `+1` 按钮。 |

### 6.2 屏幕尺寸与安全区适配（`useWindowDimensions`）

- **小屏手机（`width <= 375` 或 `height < 700`，如 iPhone SE 375×667）**：
  - 播放页视频区限高 `maxHeight: 184`，`subStage` 限高 `64–74pt`，确保一屏完整显示底部打卡栏；
  - 所有水平排布的标题区强制 `flex: 1` + `minWidth: 0`，禁止把右侧按钮挤出屏幕；
  - 首页「继续学习」双按钮文字允许 `numberOfLines={1}` + `adjustsFontSizeToFit`。
- **平板大屏（`width >= breakpoint.md (768)`，支持 `supportsTablet: true`）**：
  - 内容主容器居中限宽 `maxWidth: 680`（首页 / 影片库 / 薄弱句 / 我的），防止单行拉得过宽难阅读；
  - 播放页视频区限高 `maxHeight: Math.min(360, height * 0.42)`，避免 16:9 撑满 768×432 挤掉控制区。
- **Safe Area**：
  - 顶部统一由 `SafeAreaView edges={['top']}` 保护；
  - 底部四栏导航、播放页底部打卡栏、`BottomSheetModal` 底栏、`FeedbackToast` 均读取 `useSafeAreaInsets().bottom`，杜绝与 iOS Home Indicator 或 Android 导航栏重叠。

---

## 七、图标名称映射表（`@expo/vector-icons` · `Ionicons`）

遵循 PM 确认项 3，**零新增原生图标库**，统一使用已安装的 `Ionicons` 映射 v6 原型全部图标：

| 语义用途 | 原型 `lucide-react` | 正式版 `Ionicons`（未选中 / 选中或默认） | 建议尺寸 |
| :--- | :--- | :--- | :---: |
| 底部导航：首页 | `Home` | `home-outline` / `home` | 22pt |
| 底部导航：影片库 | `Film` | `film-outline` / `film` | 22pt |
| 底部导航：薄弱句 / 书签 | `Bookmark` | `bookmark-outline` / `bookmark` | 22pt / 16pt |
| 底部导航：我的 | `User` | `person-outline` / `person` | 22pt |
| 播放 / 暂停 | `Play` / `Pause` | `play` / `pause` | 30pt（主按钮）/ 16pt |
| 上一句 / 下一句 | `SkipBack` / `SkipForward` | `play-skip-back` / `play-skip-forward` | 18pt |
| 返回 / 上下翻页 / 箭头 | `ChevronLeft` / `ChevronRight` | `chevron-back` / `chevron-forward` | 22pt / 18pt |
| 视频模式 | `Video` | `videocam-outline` / `videocam` | 18pt |
| 音频通勤模式 | `Headphones` | `headset-outline` / `headset` | 18pt / 32pt |
| 偷看字幕 | `Eye` | `eye-outline` / `eye` | 16pt |
| 全部对白抽屉 | `ListVideo` | `list-outline` | 18pt |
| 单句循环 / 单场循环 | `Repeat` | `repeat` | 16pt |
| 字幕锁定（1–3 遍） | —（正式版强化） | `lock-closed` | 12pt |
| 100 遍 Mastered 终态 | —（正式版强化） | `trophy` / `checkmark-circle` | 14pt / 12pt |
| 关闭弹窗 | `X` | `close` | 22pt |
| 移除 / 删除 | `Trash2` | `trash-outline` | 18pt |
| 媒资 / 文件夹 | `FolderOpen` | `folder-open-outline` | 20pt |
| 空态装饰 | `Sparkles` | `sparkles-outline` | 36pt |
| 警告 / 信息提示 | — | `warning-outline` / `information-circle-outline` / `volume-mute-outline` | 18pt |
| 导入 / 新增 | `Plus` | `add` | 20pt |
| 完成勾选 | `Check` | `checkmark` | 16pt |
