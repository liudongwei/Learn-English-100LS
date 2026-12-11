# 100LS Phase 3 完整导入切片闭环、核心表达与体验收口规格书（RN / Expo SDK 58）

> **文档状态**：Phase 3 · Wave 1 正式设计交付（任务 `P3-UX-01`，依据 PM 统筹方案 [prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md) v1.3 与 API 契约 [ls100-api-contract.md](file:///d:/Datas/AI_wwwroot/100LS/docs/api/ls100-api-contract.md)）  
> **设计事实源**：[100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json)（**v0.3 保持稳定**）、[phase1-ui-spec.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/phase1-ui-spec.md)、[phase2-library-and-sheets-spec.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/phase2-library-and-sheets-spec.md)  
> **目标承接角色**：`@frontend-engineer`（`P3-FE-01`）、`@qa-engineer`（`P3-QA-01` 终检基准）  
> **全局红线**：零硬编码色值（统一消费 `useTheme()`）、全部交互控件热区 **≥ 44×44pt**、核心对比度 **≥ WCAG AA 4.5:1**、最小正文字号 **≥ 12pt**、图标零新增原生依赖（沿用 `@expo/vector-icons` · `Ionicons`）。

---

## 一、Phase 3 收官交互架构总览

Phase 3 将「空态首页 → 多路导入（内置包 / 局域网拉取与在线异步切片 / 字幕分场景 JSON / 本地离线 SRT）→ 预览确认建片 → 精学核心表达与播放细节打磨」彻底闭环：

```mermaid
flowchart TD
    Entry1["EmptyHomeScreen: 导入第一部影片"] --> Import["ImportSheet (3 步抽屉)"]
    Entry2["LibraryScreen: 导入新影片"] --> Import
    Entry3["MineScreen: 导入新影片"] --> Import

    Import --> S1["Step 1: 媒资与片名 (本地大文件复制 / 局域网主机探测 /health & /api/movies)"]
    S1 --> S2["Step 2: 场景切片来源 (内置包 / 局域网拉取或异步切片 / JSON 粘贴文件 / 本地 SRT)"]
    S2 -->|同步路径| S3["Step 3: 场景预览 + 折叠 JSON + 确认建片"]
    S2 -->|POST /api/slice| Async["异步切片态: SlicingProgressCard (轮询进度 / 取消切分)"]
    Async -->|status = ready| S3
    Async -->|status = failed / 网络异常| Fail["SlicingErrorCard (中文原因 / 重新切分 / 返回修改, 零脏记录)"]
    Async -->|DELETE 取消| S2
    Fail -->|重试| Async
    Fail -->|返回修改| S2
    S3 -->|确认建片| DB["写入 SQLite + 切换 activeFilmId + 进入首页"]
```

---

## 二、模块 1：3 步 `ImportSheet`（导入新影片抽屉）

> **组件复用**：直接复用 `BottomSheetModal`（`maxHeightRatio={0.92}`, `scrollable={true}`）与 Phase 2 已落地的 `StepBar`（`mobile/src/components/ui/StepBar.tsx`）。  
> **375px 小屏防挤压约定**：`StepBar` 三步标题控制在 **4 字以内**，确保窄屏横向完整不换行：
> `[{ key: 'media', label: '媒资片名' }, { key: 'slice', label: '场景切片' }, { key: 'preview', label: '预览确认' }]`。

### 2.1 Step 1：媒资与片名（含局域网主机一键探测）

```text
[StepBar] (1) 媒资片名 ── (2) 场景切片 ── (3) 预览确认
├── [TitleField]
│   ├── Label: "影片名称" (14pt bold text.primary)
│   └── TextInput (minHeight: 46, bg: surface.canvas, border: border.default, radius.md)
│       placeholder: "例如：爱在黎明破晓前（选内置包或局域网影片可自动回填）"
│       (若提交 SRT 路径缺片名 → 红框 + 内联报错文案)
│
├── [MediaSourceTabs] mt: 14, role="tablist", bg: surface.raised, p: 4, radius.lg
│   ├── [手机本地文件] (flex: 1, minHeight: 44)
│   └── [局域网直连]   (flex: 1, minHeight: 44)
│
├── [Case A: 手机本地文件] (mt: 12)
│   ├── 说明 (12pt text.secondary): "可选先跳过媒资体验字幕，或现在导入 H.264+AAC 的 MP4/M4A 离线可用。"
│   ├── [选本地视频 (.mp4)] minHeight: 60 (含大文件体积复制提示，详见 5.4)
│   └── [选本地音频 (.m4a/.mp3)] minHeight: 60
│
└── [Case B: 局域网直连 + 一键主机探测] (mt: 12)
    ├── [LanProbeCard] p: 12, radius.lg, bg: surface.raised, border: 1px border.default
    │   ├── Label: "局域网服务地址（一键发现影片与流地址）" (13pt bold text.primary)
    │   ├── Row (mt: 8, gap: 8):
    │   │   ├── TextInput (flex: 1, minHeight: 46, keyboardType="url", placeholder="http://192.168.1.x:3001")
    │   │   └── [检测连接] (minHeight: 46, px: 14, radius.md, bg: primary.bg, text: text.onPrimary)
    │   │       (检测中展示 ActivityIndicator 并置 disabledOpacity: 0.5)
    │   ├── [ProbeSuccessBanner] (探测成功 200 OK):
    │   │   StatusBanner(tone="success", icon="checkmark-circle",
    │   │     message="已连接服务 v{version} · 支持流媒体" + (asyncSliceApi ? " / 在线切片" : "") + (ai ? " / AI 增强" : ""))
    │   ├── [LanMovieList] (若 GET /api/movies 返回 >= 1 部影片, mt: 10, gap: 8):
    │   │   ├── SubLabel: "服务端可用影片（点一下自动回填片名与流地址）" (12pt text.secondary)
    │   │   └── MovieItemCard (minHeight: 58, p: 12, radius.md, bg: surface.elevated,
    │   │       borderWidth: 2, borderColor: selected ? primary.bg : border.default)
    │   │       ├── Left: "{m.title}" (14pt bold) + "{m.totalScenes} 场 · {m.totalCues} 句" + 配套视频/音频就绪标签
    │   │       └── Right: selected ? [checkmark-circle 20pt primary.bg] : "选用" (12pt bold primary.bg)
    │   ├── [LanMovieEmpty] (探测成功但 movies 为空):
    │   │   12pt text.secondary "服务端 data/ 目录暂无现成影片 JSON，可继续填写流地址并在下一步在线切分。"
    │   └── [ProbeErrorBanner] (探测失败/超时/非 http(s)):
    │       StatusBanner(tone="error", icon="warning-outline",
    │         message="连接失败：{reason}（请确认手机与电脑在同一 Wi-Fi 且 server 已启动）",
    │         actionLabel="重试", onAction={probeLanHost})
    │
    └── [ManualStreamInputs] (mt: 12, gap: 10)
        ├── 视频流地址 TextInput (minHeight: 46, 选局域网直连必填, 校验 ^https?://)
        └── 音频流地址 TextInput (minHeight: 46, 选填, 若填校验 ^https?://)

[FixedFooter]
└── [下一步：场景切片] (minHeight: 48, radius.lg, bg: primary.bg, text: text.onPrimary)
    (选局域网直连但缺合法视频流地址时内联报错拦下)
```

### 2.2 Step 2：场景切片来源（四路径清晰切换）

顶部以 4 张单选路径卡呈现（`accessibilityRole="radio"`，**统一 `borderWidth: 2`**，选中态 `borderColor: primary.bg`，未选中 `borderColor: border.default`，卡片 `minHeight: 64`, `p: 12`, `radius.lg`, `bg: surface.raised`），选中路径下方就地展开对应配置面板：

| 路径 Key | 图标（`Ionicons`） | 标题与副标题 | 展开配置区规格 |
| :--- | :---: | :--- | :--- |
| **`builtin`** | `sparkles-outline` | **系统内置影片包（免切片）**<br>即开即学，自带真实双语对白与场景 | 列出 `BUILTIN_FILM_SPECS`（《诺丁山》/ 示例短片），单选高亮；若该内置片已在影片库，下方显示 `information-circle-outline` 提示「该片已在影片库中，确认后将直接切换过去，不重复建片」。 |
| **`lan_api`** | `cloud-download-outline` | **局域网拉取 / 在线异步切片**<br>直取服务端现成 JSON，或上传 SRT 远程切分 | **子模式 A（已选服务端影片）**：展示「直取 `{dataUrl}` 现成切片包」绿色就绪卡 + 切换至「自定义上传 SRT 切分」按钮；<br>**子模式 B（在线异步切分 `POST /api/slice`）**：<br>1. 若未连接主机或 `asyncSliceApi === false`，内联提示并给 44pt「去 Step 1 连接服务」按钮；<br>2. 主 SRT 文本框 +「选 `.srt` 文件」按钮（44pt）；<br>3. 可选独立中文 SRT 折叠区；<br>4. 目标场景数步进/输入（默认 `25`，范围 `5–60`）；<br>5. **AI 增强开关**（44pt 热区行）：仅当 `health?.capabilities?.ai === true` 可切换；否则置 `visualDisabled`（`opacity: 0.5`）+ 副文「服务端未配置 AI 密钥，将使用规则切片」。 |
| **`json`** | `code-slash-outline` | **导入字幕分场景 JSON**<br>粘贴或选取 `.json` 文件，支持标准 `scene_no` 与旧 `letter` | 顶部工具行：「选 `.json` 文件」（44pt）+「填入示例 JSON」（44pt）+「清空」；多行等宽 `TextInput`（`minHeight: 150`, `fontFamily: font.family.mono`, `12pt`）；下方格式说明明确标注：**支持标准整数 `scene_no`，同时向下兼容旧版 `letter`（如 `"A"`–`"Z"` 自动转 `1–26`）与 v1 `Movie100LSData`**。 |
| **`srt`** | `document-text-outline` | **本地离线 SRT 字幕切分**<br>无需联网，手机本地按停顿规则自动分场 | 顶部工具行：「选 `.srt` 文件」（44pt）+「填入示例 SRT」（44pt）+「清空」；多行等宽 `TextInput`（`minHeight: 150`, `12pt`）；下方规则提示：「离线按 >8 秒静音停顿或单场上限自动分场（如未填片名需先在 Step 1 补填片名）」。 |

- **Step 2 `FixedFooter`**：左「上一步」（`minHeight: 46`, `surface.raised`, `chevron-back`）+ 右主按钮（`flex: 1`, `minHeight: 46`, `primary.bg`）：
  - 路径 `builtin` / `json` / `srt` / `lan_api` 直取 → 文案 `下一步：预览场景`；
  - 路径 `lan_api` 在线异步切片 → 文案 `开始在线切分`（点击发起 `POST /api/slice` 进入异步切片进度态）。

### 2.3 Step 3：场景预览与确认建片

```text
├── [SummaryCard] p: 14, radius.lg, bg: surface.raised, border: 1px border.default
│   ├── TitleRow: "《{effectiveTitle}》" (16pt extrabold text.primary) + 来源胶囊 ("内置包"/"局域网切片"/"JSON"/"离线SRT")
│   ├── MediaLine (12pt text.secondary): "媒资：本地文件 ..." 或 "媒资：局域网直连 ..." 或 "媒资：暂未关联（可先体验字幕）"
│   └── CountLine (13pt bold primary.bg tabular-nums, mt: 6):
│       "共 {scenes.length} 个场景 · 合计 {totalCues} 句" (+ 若 aiEnriched 则追加翠绿胶囊 "AI 增强")
│
├── [ParseErrorBox] (若有解析错误):
│   StatusBanner(tone="error", message="解析失败：{error}，请返回上一步检查后重试。")
│
├── [ScenePreviewList] (解析成功时, mt: 12, gap: 8):
│   ├── 每行 (p: 10, radius.md, bg: surface.raised, border: 1px border.subtle):
│   │   ├── LeftBadge: 34x34pt, radius.sm, bg: primary.softBg, text: primary.bg extrabold "{scene.sceneNo}"
│   │   ├── Center: "Scene {no} · {title}" (14pt semibold, numberOfLines: 1)
│   │   │           "{MM:SS}–{MM:SS} · {durationSec}s" (12pt text.secondary tabular-nums)
│   │   └── Right: "{cueCount} 句" (12pt text.secondary tabular-nums)
│   └── 超过 8 个场景时默认显示前 8 场 + 44pt 展开按钮「展开全部 {N} 个场景」避免超长滚动卡顿
│
├── [CollapsibleRawJson] (mt: 12):
│   AppPressable (minHeight: 44): [code-slash-outline 16pt] "查看原始标准 JSON" + [chevron-down/up]
│   展开后: maxHeight: 160, bg: surface.canvas, p: 12, radius.md, 等宽 12pt (success.fg, 截断前 2000 字符)
│
└── [FreeOfflineNote] (mt: 12, p: 12, radius.md, bg: primary.softBg, border: 1px primary.softBorder):
    [information-circle-outline 18pt primary.bg] +
    "场景 JSON 建片后永久存于本机离线数据库，可在「我的 → 学习进度备份与恢复」随时导出备份；内置包与本地切片均免费离线可用。"

[FixedFooter]
├── [上一步] (minHeight: 46, surface.raised)
└── [确认建片并开始学习] (flex: 1, minHeight: 46, primary.bg; 解析失败或建片中禁用; 若内置片已存在文案改为 "切换到这部影片")
```

---

## 三、模块 2：入口收口与异步切片进度 / 失败态（AC-11）

### 3.1 全站导入入口收口

| 页面 | Phase 2 过渡态 | Phase 3 正式收口 |
| :--- | :--- | :--- |
| **`EmptyHomeScreen`** | 主按钮「一键载入《诺丁山》」+ 底部文字“v2.1 开放” | **主 CTA 升级为「导入第一部影片」（唤起 `ImportSheet`）**；下方保留“先看看内置示例（免切片）”双快捷卡片（《诺丁山》/ 示例短片），彻底删除“v2.1 开放”占位文案。 |
| **`LibraryScreen`** | 底部虚线卡“多影片库自定义导入将于 v2.1 开放” | 虚线卡升级为真实 **`AppPressable`「导入新影片」**（支持本地 / 局域网 / SRT / JSON），点击直接打开 `ImportSheet`。 |
| **`MineScreen`** | 入口 3 “管理影片库 / 载入内置片” | 入口 3 升级为 **「导入新影片」**（直接唤起 `ImportSheet`，副文“支持内置包、局域网切片、JSON 与本地 SRT”）。 |

### 3.2 异步切片进行中卡片（`SlicingProgressCard`）

当用户触发 `POST /api/slice` 后，`ImportSheet` 主区域切换为异步切片状态视图（**在最终确认建片前绝不向 SQLite 写入任何脏影片记录**）：

```text
[SlicingProgressCard] p: 20, radius.xl(24), bg: surface.raised, border: 1px border.default, alignItems: center
├── ActivityIndicator (size="large", color: primary.bg)
├── Title (mt: 14, 18pt extrabold text.primary): "正在切分场景…"
├── StageDesc (mt: 6, 14pt text.secondary, center):
│   ├── stage = 'parsing'      → "正在解析与清洗双语字幕…"
│   ├── stage = 'splitting'    → "正在按语境停顿智能切分场景…"
│   └── stage = 'ai_enriching' → "正在 AI 增强场景摘要与核心表达（{completedBatches}/{totalBatches} 批）…"
├── [ProgressTrack] (mt: 14, width: '100%', height: 6, radius.full, bg: overlay.trackBg)
│   └── Fill: 若 totalBatches > 0 按真实百分比推进 (primary.bg)；否则按 stage 估算 (parsing 25% / splitting 55% / ai 85%)
├── ElapsedText (mt: 8, 12pt text.muted tabular-nums): "已耗时 {MM:SS} · 请保持局域网连接"
└── [CancelSliceBtn] (mt: 18, minHeight: 44, px: 20, radius.lg, bg: surface.elevated, border: 1px border.default)
    └── "取消切分" (14pt semibold text.primary) → 调 DELETE /api/slice/:jobId，回 Step 2 保留输入并弹 Toast "已取消场景切分"
```

### 3.3 异步切片失败态卡片（`SlicingErrorCard`）

当 `GET /api/slice/:jobId` 返回 `status === 'failed'` 或轮询发生网络中断/超时时展示：

```text
[SlicingErrorCard] p: 20, radius.xl(24), bg: error.softBg, border: 1px error.softBorder, alignItems: center
├── Ionicons "warning-outline" (size: 32, color: error.fg)
├── Title (mt: 10, 17pt extrabold text.primary): "场景切分失败"
├── Reason (mt: 6, 13pt error.fg, center, lineHeight: 20):
│   映射服务端 code / 异常：
│   ├── PAYLOAD_TOO_LARGE → "字幕文本超过 5 MB 上限，请检查文件后重试。"
│   ├── UNPROCESSABLE_SRT → "未能解析出有效 SRT 字幕条目，请检查时间码格式。"
│   ├── 网络超时/中断      → "与局域网服务连接中断，请确认电脑端 server 仍在运行。"
│   └── 其他              → "{error.message}"
├── SafeNote (mt: 8, 12pt text.secondary, center): "本次失败未写入任何脏影片记录，现有影片库不受影响。"
└── [ActionRow] (mt: 16, flexDirection: row, gap: 10, width: '100%')
    ├── [返回修改] (flex: 1, minHeight: 44, radius.lg, bg: surface.elevated, text: text.primary) → 回 Step 2 保留原文本
    └── [重新切分] (flex: 1, minHeight: 44, radius.lg, bg: primary.bg, text: text.onPrimary) → 直接重新发起 POST /api/slice
```

---

## 四、模块 3：`DialogueDrawer` 双 Tab（承接 D7：`keyExpressions`）

### 4.1 抽屉顶部双段切换结构

在 `DialogueDrawer` 的 `subHeader` 内，将原单一筛选条升级为 **顶部双段 Tab + 条件筛选栏**：

```text
[DialogueDrawer] (BottomSheetModal, maxHeightRatio: 0.78)
├── Header: "Scene {sceneNo} · {scene.title}" | Subtitle: "点对白跳播；第 3 遍起解锁核心表达" | [✕ 44x44]
├── [SubHeader]
│   ├── [SegmentedTabs] role="tablist", bg: surface.raised, border: 1px border.default, radius.lg, p: 4
│   │   ├── Tab 1: "全部对白 ({cues.length})" (flex: 1, minHeight: 44, 选中 bg: surface.elevated, text: text.primary bold)
│   │   └── Tab 2: [lock-closed 13pt (仅 completed < 2)] "核心表达 ({keyExpressions.length})" (flex: 1, minHeight: 44)
│   └── [OnlyWeakFilter] (仅 Tab 1 时显示): "只看本场景薄弱句 ({sceneWeakCount})" (minHeight: 40 + hitSlop 至 44pt)
```

### 4.2 Tab 2「核心表达」三态规格

1. **第 1–2 遍锁定态防剧透（`completed < 2`，即当前处于第 1 遍盲听或第 2 遍中字校对）**：
   - 严禁泄露任何 `phrase` / `meaning` / `workplaceExample`；
   - 居中渲染锁态卡（`mx: 20, mt: 24, p: 24, radius.xl(24), bg: surface.raised, border: 1px border.default, alignItems: center`）：
     - 圆形图标底（`56×56pt`, `bg: primary.softBg`, `radius.full`）内置 `lock-closed` 26pt（`primary.bg`）；
     - 标题（16pt extrabold `text.primary`, `mt: 12`）：**「第 3 遍英字攻坚起解锁核心表达」**；
     - 说明（13pt `text.secondary`, `lineHeight: 20`, `center`, `mt: 8`）：「当前为第 {nextWatch} 遍，请先专注盲听与剧情校对，避免提前剧透台词短语。完成第 2 遍后自动解锁；若已看过可在「我的 → 媒资与校准」调整遍数。」
2. **解锁后空态（`completed >= 2 && keyExpressions.length === 0`）**：
   - 居中 `sparkles-outline` 32pt（`text.secondary`）+「本场景暂无 AI 提炼的核心表达。通过局域网服务开启 AI 增强切片可自动生成重点短语与职场例句。」
3. **解锁后表达卡片列表（`completed >= 2 && keyExpressions.length > 0`）**：
   - `FlatList`（`padding: 16`, `gap: 12`, `paddingBottom: 24`），每张表达卡（`bg: surface.raised`, `border: 1px border.default`, `radius.lg(16)`, `p: 14`）：
     - **顶行**：序号微徽章 `#{index + 1}`（`primary.softBg` / `primary.bg` 12pt bold）+ **`phrase`**（16pt extrabold `primary.bg`, `flex: 1`）；
     - **释义行（`mt: 8`）**：**`meaning`**（14pt semibold `text.primary`, `lineHeight: 21`）；
     - **职场/实用例句块（`mt: 10`, `p: 10`, `radius.md(12)`, `bg: surface.elevated`, 左侧 `3pt` `success.solidBg` 竖条）**：
       - 小标签：`[briefcase-outline 13pt success.fg] 实用改写例句`（12pt bold `success.fg`）；
       - 例句正文：**`workplaceExample`**（13pt `text.secondary`, `lineHeight: 20`, `mt: 4`）。

---

## 五、模块 4：播放与导入体验收口（5 项精磨规格）

### 5.1 硬字幕遮罩三档高度调节（按影片持久化 `films.mask_height`）

- **三档高度预设常量**：
  - `小`：`52pt`（单行窄字幕）
  - `中`：`68pt`（默认，常规单行/紧凑双语硬字幕）
  - `大`：`96pt`（双行大号硬字幕）
- **交互入口**：
  - 在播放页 Layer 2 横滑设置 Chips 中，仅当 `mode === 'video' && maskEnabled === true` 时，紧贴「遮罩硬字幕」芯片右侧渲染一个紧凑高度循环芯片（`minHeight: 36` + `hitSlop` 至 44pt，`radius.full`, `bg: primary.softBg`, `border: 1px primary.softBorder`）：
    - 文案：`遮罩:小` / `遮罩:中` / `遮罩:大`（`accessibilityLabel="硬字幕遮罩高度，当前为中，点击切换三档"`）；
    - 点击按 `52 → 68 → 96 → 52` 循环切换，即时更新 `BlurView` 高度并持久化至当前影片 `films.mask_height`，弹轻 Toast：`硬字幕遮罩已调为「大 (96pt)」`。
- **遮罩视觉微调**：`VideoEngine` 中 `BlurView` 顶部中央增加一条 `28×3pt` 居中指示条（`bg: primary.softBorder`, `radius.full`, `marginTop: 4`），明确区分遮罩边界与视频画面。

### 5.2 歌词行（`isLyric: true`）视觉弱化与「跟读跳过歌词」开关

1. **歌词行视觉弱化**：
   - 在 `PlayerScreen` 的 `subStage` 与 `DialogueDrawer` 列表行中，当 `cue.isLyric === true`：
     - 句首展示 `musical-notes-outline` 14pt（`text.muted`）+ 轻量 `歌词` 徽章（`bg: neutral.bg`, `text: neutral.fg`, 12pt）；
     - 英文与中文正文统一降阶为 `color: text.secondary (#8B94AD)`（实测对比度 ≥ 5.11:1，依然符合 WCAG AA）+ `fontStyle: 'italic'`，与常规对白形成一眼可辨的层级差。
2. **「跟读跳过歌词」开关**：
   - 位置：播放页 Layer 2 横滑 Chips（位于「句末停顿」之后），图标 `musical-notes-outline` 15pt + 文案 `跳过歌词`（激活态 `success.softBg` + `success.softBorder` + `success.fg`；持久化至 `app_state.skip_lyrics`，默认 `false`）；
   - 行为规则：
     - 开启后，当 `isLyric === true` 的句结束时**跳过句末跟读停顿**（不触发 `2s/4s` 暂停），保持背景配乐自然流过；
     - 点击「上一句 / 下一句」时，自动越过连续歌词行定位至最近一条非歌词对白（若前方/后方全部为歌词，则降级正常跳转并 Toast 轻提示，不卡死）。

### 5.3 视频 / 音频缓冲 Loading 叠加态规范

| 播放模式 | 触发条件 | 视觉表现 | 交互约束 |
| :--- | :--- | :--- | :--- |
| **视频模式** | `player.status === 'loading'` 或切场景/切模式 seek 等待首帧 | `VideoEngine` 居中叠加 `overlay.videoCaption`（84% 深海遮罩）+ `ActivityIndicator(primary.bg)` + 文案「加载视频中…」（12pt `text.primary`） | `pointerEvents="none"`，绝不阻断返回、切音频或打开设置 |
| **音频模式** | `audioBuffering === true`（`AudioEngine` `onBufferingChange(true)`） | 绿色 `commute` 通勤卡主图标由 `headset` 临时切换为 `ActivityIndicator(success.solidBg)`，副标题下方显示「正在缓冲音频流…」（12pt `success.fg`） | 保持下方「重新启用后台播放」按钮与播控区随时可操作 |

### 5.4 本地大文件导入体积与复制阶段提示态

适用于 `ImportSheet` Step 1 与 `MediaSheet` Step 1 的本地视频/音频选择：
- **大文件阈值**：`asset.size >= 500 * 1024 * 1024`（`500 MB`）；
- **复制中状态**：
  - 对应文件选择卡右侧显示 `ActivityIndicator`，副文动态切换为 `正在复制（{formatBytes(size)}）至离线目录…`；
  - 若达到大文件阈值，卡片下方内联渲染 `StatusBanner(tone="info", icon="information-circle-outline", message="文件较大（{formatBytes(size)}），正在安全复制至 App 离线目录（原子写入防损坏），请保持亮屏勿切出…")`；
  - 期间同表单其他选择键与底部提交按钮均置 `disabled={true}`（`opacity: 0.5`）；
- **完成/失败状态**：成功展示 `StatusBanner(tone="success")` 含最终体积与 H.264+AAC 兼容建议；失败（如空间不足）展示 `StatusBanner(tone="error")` 且绝不遗留 0 字节损坏文件。

### 5.5 平板宽屏（`width >= 768`）`VideoEngine` 比例与居中约束

- 检测 `isTablet = width >= theme.breakpoint.md (768)`；
- `PlayerScreen` 主体列在平板下外包居中容器（`maxWidth: 720`, `width: '100%'`, `alignSelf: 'center'`）；
- `VideoEngine` 计算动态限高：
  - 小屏手机（`height < 700`）：`maxHeight = 184`；
  - 标准手机（`700 <= height && width < 768`）：按 16:9 自然铺满宽度；
  - **平板宽屏（`width >= 768`）**：`maxHeight = Math.min(360, Math.round(height * 0.40))`，`VideoView` 内部 `contentFit="contain"` 居中呈现，背景 `surface.media (#000000)`，确保平板竖屏与横屏分屏下，视频下方字幕台、`SeekBar`、两层播控与底部打卡栏仍完整一屏展示无截断。

---

## 六、Phase 3 全局五态验收清单与新增图标映射

### 6.1 五态完整覆盖表

| 模块 | 加载 / 进行中 | 空态 | 成功态 | 失败态 | 取消 / 锁定态 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **LAN 主机探测** | 检测按钮 `ActivityIndicator` | 服务端 `movies` 为空提示 | 版本+能力徽章+可选影片列表 | 中文报错 + 重试按钮 | — |
| **3 步 `ImportSheet`** | 复制文件 / 建片中 loading | 未选文件/空文本框禁用下一步 | Step 3 预览 + 建片 Toast | JSON/SRT/URL 内联红条拦下 | `onRequestClose` / 遮罩安全退出 |
| **异步切片任务** | `SlicingProgressCard` + 阶段文案 + 计时 | — | 自动进 Step 3 预览 | `SlicingErrorCard`（零脏片）+ 重试 | `DELETE /api/slice/:jobId` + 保留输入回 Step 2 |
| **`DialogueDrawer` 核心表达** | 随场景即开即用 | 无表达诚实空态 | `phrase` + `meaning` + 职场例句卡 | — | 第 1–2 遍 `lock-closed` 严格锁态防剧透 |
| **遮罩/歌词/缓冲/大文件** | 视频/音频缓冲遮罩 + 大文件复制提示 | 无歌词不展示标签 | 遮罩三档 Toast + 跳过歌词激活 | 空间不足/解码失败 `StatusBanner` | 媒体加载中不锁死导航操作 |

### 6.2 Phase 3 新增 `Ionicons` 图标映射（零新增原生依赖）

| 语义用途 | `Ionicons` 图标名 | 建议尺寸 |
| :--- | :--- | :---: |
| 局域网拉取 / 在线切片路径 | `cloud-download-outline` | 20pt |
| 职场/实用例句小标签 | `briefcase-outline` | 13pt |
| 歌词行标识 / 跳过歌词芯片 | `musical-notes-outline` | 14pt / 15pt |
| 遮罩高度调节（可选） | `resize-outline` | 14pt |
| 取消切分 / 停止 | `close-circle-outline` | 18pt |
