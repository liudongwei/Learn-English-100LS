# 100LS 项目 v6 原型融合与全团队演进推进方案（PRD & 实施路线图）

> **文档状态**：全阶段验收通过（Phase 1–3 PASS）· v2.1 正式发布签收（PM 统筹版 v1.4，2026-12-11）  
> **文档负责人**：产品经理（`product-manager`）  
> **输入基线**：
> - UI/UX 设计师交接报告：[prototype-v6-study-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/prototype-v6-study-report.md)
> - v6 交互原型源码（16 条演进需求）：`100ls-prototype-v6-source`（`README.md` / `DATA-PLAN.md` / `server/src/schema.ts` / `server/src/actions.ts` / `client/src/Player.tsx`）
> - 现网代码与五视角全面体检结论（`mobile/`、`server/`、`design/tokens/100ls-design-tokens.json`）
>
> **目标读者**：主协调者（Coordinator）、`ui-ux-designer`、`backend-engineer`、`frontend-engineer`、`qa-engineer` 及项目决策人（用户）。

---

## 一、项目升级总目标与「v6 原型 × 现网能力」融合原则

### 1.1 本轮升级总目标

将 Learn-English-100LS 从 **“单部电影（《诺丁山》）个人自用 MVP”** 演进为 **“具备成熟 App 信息架构、离线多影片库、无缝断点续播、严格 100LS 教学法与工程级稳定性的 v2.0 正式产品”**。

核心策略：**绝不“只画新皮不治旧病”，也绝不“用原型简化逻辑覆盖现网护城河”**。本方案采用「三轨有机融合」：

1. **全量吸收 v6 原型 UX 升级（对应 16 条需求）**
   - 底部固定四栏导航壳（首页 / 影片库 / 薄弱句 / 我的），播放页自动隐藏、返回还原原栏目；
   - 首页空间降噪：顶部总览 + 琥珀橙「继续学习」英雄卡 + 单行断点摘要 + 横向可拖 5 格 `ScenePager`；
   - 播放页一屏化：移除底部常驻对白长列表，改为按需 `DialogueDrawer`（打开自动居中滚至当前句 + 筛选本场薄弱句）；
   - 带句界刻度的可拖 `SeekBar` + 绝对/场景相对双时间码 + 音视频大胶囊切换且共用时间轴；
   - 控制区两层分级（Layer 1 高频拇指主控 / Layer 2 单行横滑设置 Chips：停顿 `0/2/4s`、语速 `0.75/1/1.25/1.5x`）；
   - 透明化打卡反馈（“还差 X%（约 Y 句）达标”）+ 打卡留页自动进下一遍与 Toast 庆祝；
   - 渐进式分步抽屉（2 步 `MediaSheet` / 3 步 `ImportSheet`）+ 行内二次确认防误删 + 空态引导页 + 多影片库。

2. **坚决保留并强化现网 100LS 教学法与原生工程护城河（修复原型 4 大退化点）**
   - **保留 100LS 5 阶段法则与前 3 遍字幕锁定**（`ls100Rules.ts`）：修复原型把全部遍数写死成“盲听跟读”且放开字幕锁定的退化；
   - **保留并升级“秒桶防刷覆盖率”**：拒绝原型 `max(position / duration)` 拖动即刷满的弱化算法，升级为可持久化压缩秒区间；
   - **保留真实双语台词与薄弱句一键跳播复读**：拒绝原型 PRNG 假时间与无台词薄弱句，内置《诺丁山》使用现网真实 28 场景 / 1803 句双语台词（且全新导入默认 0 遍，不用原型 6 遍假种子）；
   - **保留原生双引擎与后台锁屏能力**：延续 `expo-video` + `expo-audio` 常驻播放器、Android 焦点隔离、无声轨实时诊断、硬字幕模糊遮罩与 `Documents/media` 本地持久化；并补齐**通勤播完策略（单场循环 / 连播下一场 / 播完暂停）**与 **100 遍达成终态（Mastered）**。

3. **顺带闭环五视角体检高危技术债（5 大债务一次根治）**
   - **播放器回调抖动**：将 `handleTimeTick` 依赖的高频状态转为 `ref`，消除播放/停顿状态变化导致原生监听器反复解绑重绑；
   - **iOS 容器 UUID 轮换失效**：数据库不再保存完整 `file:///var/mobile/.../Documents/...` 绝对路径，改为存储相对路径 `media/{filmId}/video.mp4`，运行时动态拼接 `Paths.document`；
   - **局域网流媒体安全加固**：`server/` 增加媒体文件扩展名白名单与路径穿越防护，明确局域网绑定提示与可选访问控制，移动端严格校验 URL 协议；
   - **SRT 双语解析污染与脚本硬编码**：修复 `srtParser.ts` 将纯中文屏幕注释写入 `en` 字段的 Bug，参数化 `sceneSplitter.ts` AI Prompt 中的片名，清除 `cli.ts` / `convert-to-ios-mp4.ps1` 个人本机绝对路径；
   - **0 自动化测试与 CI 缺失**：同步引入单元测试（规则、覆盖率秒桶、SRT 解析、JSON 导入兼容、迁移脚本）与 GitHub Actions PR 质量门禁（`tsc` + `lint` + `test`）。

---

### 1.2 UI/UX 设计师 D1–D7 决策项正式拍板结论

| 编号 | 决策主题 | PM 正式结论 | 决策依据与落地细则 | 是否需用户复核 |
| :---: | :--- | :--- | :--- | :---: |
| **D1** | **品牌主色与双主题策略** | **采用方案 A：确立 Dark-only 暗色专属 + 琥珀金主色 + 翠绿通勤** | 观影/暗光跟读场景与 v6 原型高度契合。Token 升级 v0.3：`primary` 切为 Amber `#F59E0B`（`fg: #1A1206`），Blue 调优至 `#2563EB`（修复 3.95:1 对比度至 5.17:1 AA 达标）专用于字幕芯片，Danger 实心按钮用 `#DC2626`（4.83:1 AA 达标）。浅色 Token 仅留结构槽位，本期不做亮色 QA。 | 否（PM 拍板） |
| **D2** | **100LS 1–3 遍字幕锁定与 5 阶段色** | **采用方案 A：完整融回前 3 遍字幕锁定与 5 阶段语义色** | 1–3 遍（盲听→中字→英字）+ 第 4 遍起偷看入薄弱句是 100LS 的核心产品护城河。在 v6 播放页 Layer 2 字幕芯片上，1–3 遍非推荐模式置灰+锁图标，点击弹出轻 Toast 提示（如“第 1 遍盲听摸底需关闭字幕；若已看过可在「我的→校准」调整遍数”）。`ls100Rules.ts` 重构为输出 `stageId`，颜色由 Theme Token 解析。 | **是（确认项 2）** |
| **D3** | **首次打开默认态：空态 vs 预置《诺丁山》** | **分层处理：全新安装进空态引导页；v1 老用户升级自动迁移直接进《诺丁山》** | 兼顾需求 12 的产品心智与老用户零打扰体验：全新安装进 `EmptyHome`，1 键点“载入内置《诺丁山》”即可秒进真实 28 场景 / 1803 句（默认 0 遍，无假种子）；检测到 v1 `AsyncStorage` 存量进度时自动静默迁移为 `builtin-notting-hill` 影片并直达首页。 | **是（确认项 1）** |
| **D4** | **薄弱句点击行为与数据字段** | **采用方案 A：展示真实双语台词 + `peekCount` + 全入口点击直达复读** | 「薄弱句」Tab 与播放页 `WeakSheet` 共用同一数据源，每条显示场景号/时间码、中英台词（无台词的纯切片 JSON 降级显示 `盲听句 #N`）、偷看次数 `peekCount`。点击即进入播放页定位该句并**自动开启单句循环**，且复习态查看字幕不重复累加 `peekCount`；额外支持第 3 遍英字攻坚手动点击书签收藏难句。 | 否（PM 拍板） |
| **D5** | **覆盖率防刷算法与断点续播平衡** | **采用方案 A：持久化压缩秒区间 `covered_buckets`** | 彻底移除现网 `\|\| currentMs >= scene.endMs - 1000` 旁路漏洞，也不采用原型易刷满的 `max(position/duration)`。播放期间每秒记录已播秒桶，持久化时压缩为有序闭区间 JSON（如 `[[0,18],[40,95]]`），既支持跨会话断点续播累计，又确保拖动跳转不计覆盖。无媒资纯字幕演示模式禁止写入真实遍数打卡。 | 否（PM 拍板） |
| **D6** | **“API 按场景切片”本期真实范围** | **采用方案 A：内置 JSON + 本地 SRT/JSON 导入 + 局域网 Fastify 切片 API** | 严格遵守需求 16（不做账号体系、商城与云端商业计费）。Phase 3 将现有 `server/` CLI 切分与 AI 增强封装为 Fastify HTTP 异步切片接口，并定型标准 `MovieSlicePackage` v2 JSON 契约（`scene_no` 整数主键 + 兼容旧 `letter`），为后续商业影片包留好接口。 | 否（PM 拍板） |
| **D7** | **现网 `keyExpressions` 与原型 `RequirementsSheet` 处置** | **正式版移除 `RequirementsSheet`；`keyExpressions` 在 Phase 3 接入 `DialogueDrawer` 第二标签页** | `RequirementsSheet` 仅服务于原型验收，不进入正式面向用户的「我的」页面。`keyExpressions` 作为 100LS 第 3 遍起的高价值精学资产，放进 `DialogueDrawer` 的「核心表达」Tab（第 1–2 遍置灰提示防剧透，第 3 遍起完整解锁），不增加播放页主屏复杂度。 | 否（PM 拍板） |

---

## 二、统一数据契约与架构演进蓝图

### 2.1 架构边界总览（离线优先 + 局域网增强）

- **移动端（`mobile/`）**：**完全离线可运行**。以官方 `expo-sqlite` 作为单一本地状态真相源，承载多影片库、场景元数据、双语台词、分场景断点与秒桶覆盖、薄弱句本、应用全局偏好；本地导入的音视频存放在 `Documents/media/{filmId}/`，数据库仅存相对路径。
- **服务端（`server/`）**：定位为**可选局域网伴侣服务**，提供三大能力：① 安全 HTTP Range 206 流媒体（省手机空间）；② 多影片目录与标准 JSON 分发（`GET /api/movies`）；③ 字幕切分与 AI 增强 HTTP 服务化（`POST /api/slice`）。
- **跨端共享原则**：`server/src/types.ts` 与 `mobile/src/types/ls100.ts` 共享同一套 `MovieSlicePackage` 交换契约，版本字段升级为 `schemaVersion: 2`（向下兼容 v1 `Movie100LSData` 与原型极简 `scenes` JSON）。

### 2.2 端侧 SQLite 数据模型（`expo-sqlite`，6 张核心表）

> 对齐 v6 原型 `schema.ts` 的 5 表设计，补充 `film_cues` 表承载真实双语字幕，并补齐 iOS 路径稳定性、覆盖率秒桶、AI 切片任务态与双语薄弱句字段。

| 表名 | 主键 / 唯一约束 | 核心字段定义 | 设计说明与现网/原型融合点 |
| :--- | :--- | :--- | :--- |
| **`films`** | `id TEXT PK` | `title TEXT NOT NULL`, `title_en TEXT`, `source TEXT NOT NULL` (`'builtin' \| 'api' \| 'srt'`), `slice_status TEXT NOT NULL DEFAULT 'ready'` (`'ready' \| 'slicing' \| 'failed'`), `slice_error TEXT`, `media_source TEXT NOT NULL DEFAULT 'local'` (`'local' \| 'lan'`), `local_video_rel_path TEXT`, `local_audio_rel_path TEXT`, `local_video_name TEXT`, `local_audio_name TEXT`, `lan_video_url TEXT`, `lan_audio_url TEXT`, `mask_enabled INTEGER DEFAULT 0`, `mask_height INTEGER DEFAULT 68`, `duration_ms INTEGER`, `total_sentences INTEGER`, `ai_enriched INTEGER DEFAULT 0`, `created_at INTEGER NOT NULL` | **根治 iOS 容器 UUID 轮换**：本地媒体仅存相对路径（如 `media/builtin-notting-hill/video.mp4`），播放时用 `new File(Paths.document, relPath).uri` 动态解析。支持多片独立遮罩高度与异步切片状态。 |
| **`film_scenes`** | `PK (film_id, scene_no)` | `film_id TEXT NOT NULL`, `scene_no INTEGER NOT NULL` (1-indexed), `title TEXT`, `title_en TEXT`, `summary TEXT`, `start_ms INTEGER`, `end_ms INTEGER`, `cue_count INTEGER`, `key_expressions_json TEXT` | 统一整数 `scene_no`；毫秒精度对齐双引擎；`start_ms/end_ms/cue_count` 允许为 `NULL` 以表达“未切片占位态”；`key_expressions_json` 承载 AI 表达数组。 |
| **`film_cues`** | `PK (film_id, cue_id)` + `INDEX (film_id, scene_no, start_ms)` | `film_id TEXT NOT NULL`, `cue_id INTEGER NOT NULL`, `scene_no INTEGER NOT NULL`, `sentence_no INTEGER NOT NULL` (场景内 1-indexed), `start_ms INTEGER NOT NULL`, `end_ms INTEGER NOT NULL`, `en TEXT NOT NULL`, `zh TEXT`, `is_lyric INTEGER DEFAULT 0` | 保留现网真实双语台词与歌词标记；若用户导入的是无台词文本的极简场景 JSON，此表无行，播放页按场景时长+句数优雅降级为掩码句列表。 |
| **`scene_progress`** | `PK (film_id, scene_no)` | `film_id TEXT NOT NULL`, `scene_no INTEGER NOT NULL`, `position_ms INTEGER NOT NULL DEFAULT 0` (场景内相对毫秒), `covered_buckets_json TEXT NOT NULL DEFAULT '[]'` (压缩闭区间如 `[[0,25],[30,80]]`), `coverage REAL NOT NULL DEFAULT 0` (`0..1`), `completed INTEGER NOT NULL DEFAULT 0` (`0..100`), `updated_at INTEGER NOT NULL` | **视频/音频共用同一行**；防刷覆盖率由 `covered_buckets_json` 精确计算并随断点持久化；`completed === 100` 进入 `mastered` 终态。 |
| **`weak_sentences`** | `id INTEGER PK AUTOINCREMENT` + `UNIQUE (film_id, scene_no, sentence_no)` | `film_id TEXT NOT NULL`, `scene_no INTEGER NOT NULL`, `cue_id INTEGER`, `sentence_no INTEGER NOT NULL`, `abs_time_ms INTEGER NOT NULL`, `en TEXT`, `zh TEXT`, `peek_count INTEGER NOT NULL DEFAULT 1`, `created_at INTEGER NOT NULL`, `updated_at INTEGER NOT NULL` | 按影片隔离；重复偷看同一句走 `ON CONFLICT DO UPDATE SET peek_count = peek_count + 1`；携带双语台词与绝对时间毫秒，全入口支持一键跳播复读。 |
| **`app_state`** | `id INTEGER PK CHECK (id = 1)` | `active_film_id TEXT`, `last_scene_no INTEGER`, `last_mode TEXT DEFAULT 'video'`, `default_speed REAL DEFAULT 1.0`, `default_pause_sec INTEGER DEFAULT 2`, `scene_end_action TEXT DEFAULT 'pause'` (`'pause' \| 'loop' \| 'next'`), `schema_version INTEGER NOT NULL DEFAULT 2` | 记录全局当前影片、上次学习场景与模式、用户持久化的播放偏好，解决现网切场景偏好重置问题。 |

### 2.3 v1 `AsyncStorage` → v2 `expo-sqlite` 无损迁移契约

应用启动初始化 SQLite 后，检查 `app_state.schema_version` 及旧键（`ls100:scene_watches:v1`、`ls100:weak_cues:v1`、`ls100:media_config:v1`）：
1. 若存在任意非空旧数据（有效遍数 > 0、薄弱句非空或已配媒资），在一个 SQLite 事务内自动创建 `builtin-notting-hill` 影片（导入内置完整 28 场景 / 1803 句）；
2. 将 `sceneWatches['scene-01']` 映射为 `scene_progress(scene_no=1, completed=N)`，`weakCues` 映射入 `weak_sentences`（保留 `peekCount/en/zh`）；
3. 若旧 `mediaConfig.videoUri / audioUri` 指向原 `Documents/media/video.mp4` 且文件存在，移动/规范化至 `Documents/media/builtin-notting-hill/video.mp4` 并写入相对路径；
4. 迁移成功后写入标记键 `ls100:migrated_to_sqlite_v2 = '1'`，保留旧键只读备份 1 个版本周期以防极端回滚；
5. 若无任何旧数据（全新安装），保持数据库为空，首页进入 `EmptyHome`。

### 2.4 标准「字幕分场景 JSON」交换契约与兼容规则

```ts
// 统一标准交换格式（server 输出 & mobile 导入均遵守）
export interface MovieSlicePackageV2 {
  schemaVersion: 2;
  movieId?: string;
  title: string;
  titleEn?: string;
  durationMs?: number;
  aiEnriched?: boolean;
  scenes: Array<{
    scene_no: number;           // 标准主键（1-indexed 整数）；导入兼容 sceneNo / letter / scene / id
    title?: string;
    titleEn?: string;
    summary?: string;
    startMs?: number;           // 毫秒或 start/startSec ("04:13" / 253)
    endMs?: number;
    sentences?: number;         // 句数（兼容 cueCount / lines）
    cueStartIndex?: number;
    cueEndIndex?: number;
    keyExpressions?: KeyExpression[];
  }>;
  cues?: SubtitleCue[];         // 可选；完整影片包附带真实双语台词
}
```
- **兼容解析规则**：`resolveSceneNo` 优先读 `scene_no` / `sceneNo`，兼容旧 `letter`（数字串直接转整数，字母 `A–Z` 按序转 `1–26`）；时间字段同时兼容 `startMs/endMs`（毫秒）、`startSec/endSec`（秒）与 `"MM:SS"` / `"HH:MM:SS"` 字符串；支持顶层对象或裸 `scenes` 数组。

### 2.5 后端 Fastify 多电影与安全 API 契约（`server/`）

| 端点 | 方法 | 用途与返回 | 安全与健壮性约束 |
| :--- | :---: | :--- | :--- |
| `/health` | `GET` | `{ ok: true, version, capabilities: { ai: boolean, slicing: boolean } }` | 供移动端局域网一键探测连通性，不再暴露服务器本机绝对路径 `mediaDir`（修复信息泄露）。 |
| `/media/:filename` | `GET` | 支持 HTTP Range 206 的音视频流 | **白名单扩展名**：仅允许 `.mp4/.m4a/.mp3/.mov/.aac/.wav`；禁止路径穿越（`..`）与目录索引；禁止暴露 `.srt/.env/.json` 等非媒体文件。 |
| `/api/movies` | `GET` | 扫描 `server/data/*.100ls.json` 与 `server/media/`，返回可用电影包与匹配音视频流路径列表 | 消除 `/api/movies/notting-hill` 硬编码；支持移动端选择局域网主机后一键勾选并自动回填流地址。 |
| `/api/movies/:movieId` | `GET` | 返回对应 `MovieSlicePackageV2` JSON | 严格校验 `movieId` 仅含 `^[a-zA-Z0-9_-]{1,64}$`，防路径穿越。 |
| `/api/slice` | `POST` | 接收 `{ title, srtText, zhSrtText?, targetScenes?, useAi? }`，创建切片任务并返回 `{ jobId, status }` | 支持大文本限流（上限 5 MB）、参数校验（Zod）与异步任务状态机；提供 `GET /api/slice/:jobId` 查询进度（`slicing / ready / failed`）与 `DELETE /api/slice/:jobId` 取消。 |

---

## 三、分阶段里程碑路线图（Phase 1 → Phase 2 → Phase 3）

本升级拆分为 **3 个可独立编译、可验收、可演示的递进阶段**，每个阶段严格按目录所有权并行开发，杜绝写冲突：

```mermaid
flowchart LR
    subgraph P1["Phase 1: 设计底座 + 一屏播放重构 + 高危止血 (v1.5)"]
        P1UX["UI/UX: Token v0.3 + Phase 1 交互规范"]
        P1BE["Backend: SRT污染修复 + LAN安全白名单 + 脚本去硬编码"]
        P1FE["Frontend: Theme + 原子组件 + 四栏导航 + 首页/播放页重构 + 止血修复"]
        P1QA["QA: 测试框架搭建 + 规则/SRT单测 + PR CI门禁 + 回归验收"]
        P1UX --> P1FE
        P1FE --> P1QA
        P1BE --> P1QA
    end

    subgraph P2["Phase 2: 离线 SQLite + 多影片库 + 断点续播防刷 (v2.0)"]
        P2UX["UI/UX: 多片库/薄弱句/我的/2步MediaSheet细化规格"]
        P2FE["Frontend: expo-sqlite 6表 + v1迁移 + 相对路径媒资 + 断点秒桶 + 多片库 + 备份导出"]
        P2QA["QA: 迁移/防刷/续播/多片隔离自动化测试 + 真机回归"]
        P2UX --> P2FE
        P2FE --> P2QA
    end

    subgraph P3["Phase 3: 导入切片闭环 + 后端服务化 + 核心表达 (v2.1)"]
        P3UX["UI/UX: 3步ImportSheet + 异步切分态 + 核心表达Tab + 遮罩调节"]
        P3BE["Backend: 多电影API + 异步/api/slice + README文档"]
        P3FE["Frontend: ImportSheet + 空态首页 + LAN探测 + 核心表达Tab + 遮罩高度"]
        P3QA["QA: 端到端全链路验收 + 跨端性能与无障碍终检"]
        P3UX --> P3FE
        P3BE --> P3FE
        P3FE --> P3QA
    end

    P1QA --> P2UX
    P1QA --> P2FE
    P2QA --> P3UX
    P2QA --> P3BE
```

### 各阶段业务目标与可演示产出

| 阶段 | 核心业务目标 | 阶段可演示产出（Demo Gate） | 同步清理的体检债务 |
| :--- | :--- | :--- | :--- |
| **Phase 1（v1.5 基石版）** | 确立视觉设计系统 v0.3，落地四栏导航与 v6 一屏播放体验，并把 100LS 规则与高频卡点修复到位 | 1. 深海暗色 + 琥珀金全站零硬编码主题；<br>2. 四栏底栏（首页/影片库/薄弱句/我的），首页升级为继续学习卡 + `ScenePager`；<br>3. 一屏化播放页（`SeekBar` + 两层控制 + `DialogueDrawer` + 透明打卡 + 1–3 遍锁定 + 播完循环/连播 + 100 遍 `mastered` 终态）；<br>4. 干净重切的新版《诺丁山》内置数据 + 自动化测试与 CI 跑绿。 | 播放器回调抖动、末句绕过打卡漏洞、101 遍文案 Bug、Android 返回键直退 App、SRT 双语污染、LAN 流媒体安全漏洞、0 测试/0 CI。 |
| **Phase 2（v2.0 多片版）** | 打通端侧 SQLite 多影片隔离架构与“断点续播 + 秒桶防刷 + 薄弱句闭环 + 进度备份”核心学习价值 | 1. v1 老用户启动自动无损迁移至 SQLite；<br>2. 音视频无缝切换共用同一断点与持久化已听秒桶，退出/杀进程续播覆盖率继续累计；<br>3. 多影片并存切换、行内确认删片（同步清理磁盘文件）；<br>4. 2 步 `MediaSheet`（修复 URL 回显 Bug + 全局校准确认 + 单场微调）；<br>5. 薄弱句整页/抽屉均支持展示双语与点击直达单句循环复读，第 3 遍支持手动收藏；<br>6. 「我的」真实统计 + 学习进度 JSON 一键导出/恢复。 | iOS 容器 UUID 轮换导致本地媒资失效、`MediaSetupModal` 静默清空 LAN URL、全局校准无确认覆盖、切场景播放偏好重置、多片存储命名冲突、侧载丢进度风险。 |
| **Phase 3（v2.1 完整版）** | 打通「空态引导 → 本地/局域网/SRT/JSON 三路导入 → 异步切分 → 精学表达」的完整产品化链路 | 1. 新装 `EmptyHome` 三步引导 + 一键载入内置《诺丁山》/示例短片；<br>2. 3 步 `ImportSheet`（内置包 / API 切片 JSON 兼容 `letter` / 本地 SRT 切分 / 局域网 API 异步切片与取消重试）；<br>3. 局域网主机一键探测 `/health` 与 `/api/movies` 自动回填流地址；<br>4. `DialogueDrawer`「核心表达（`keyExpressions`）」Tab + 硬字幕遮罩高度调节 + 歌词区分；<br>5. 完整根目录 `README.md` 端到端使用手册。 | 文档空白、前后端数据脱节、`keyExpressions` 未渲染、遮罩高度固定 68px、歌词未标识。 |

---

## 四、各角色详细任务分配表（可直接用于多 Agent 派工）

> **并行派工铁律**：严格遵循仓库目录所有权——`ui-ux-designer` 仅写 `design/tokens/` & `docs/design/`；`backend-engineer` 仅写 `server/` & `docs/api/`（以及根目录 `README.md` 经协调者授权的后端章节）；`frontend-engineer` 仅写 `mobile/`；`qa-engineer` 仅写 `**/__tests__/`、`*.test.ts`、`docs/qa/` 与 CI 测试配置。

### Phase 1 任务分配（设计底座 + 一屏播放重构 + 高危止血）

| 任务编号 | 承接角色 | 负责目录 | 前置依赖 | 具体交付物与实现要求 | 完成定义（DoD） |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **P1-UX-01** | `ui-ux-designer` | `design/tokens/` | 无 | 升级 `100ls-design-tokens.json` 至 **v0.3**：Amber 主色、Emerald 通勤色、5 档深海表面色、`text/border/radius` 完整语义、5 档 `stage` 色、纯数字 `focusRingWidth: 2`、`touchTarget.min: 44`、AA 达标修正色（Blue `#2563EB` / Danger `#DC2626`）。 | JSON 合法无语法错误；核心文本/按钮对比度全部 ≥4.5:1。 |
| **P1-UX-02** | `ui-ux-designer` | `docs/design/` | `P1-UX-01` | 输出 `docs/design/phase1-ui-spec.md`：定义 5 个基础原子组件（`AppPressable`/`BottomSheetModal`/`StatusBanner`/`StageBadge`/`FeedbackToast`）、四栏底栏、首页（继续学习卡 + `ScenePager`）、一屏播放页（`SeekBar` + 两层控制 + `DialogueDrawer` + 1–3 遍锁态提示 + 100 遍 `mastered` 徽章）与 375px/768px 响应式规范。 | 覆盖全部交互五态（默认/按压/禁用/加载/报错）及无障碍标注清单。 |
| **P1-BE-01** | `backend-engineer` | `server/` | 无（与 UX 并行） | 修复 `srtParser.ts` 双语污染（纯中文屏幕注释不落入 `en` 字段、拆分同行中英混排、过滤无意义特效行）；参数化 `sceneSplitter.ts` AI Prompt 片名（消除 `《诺丁山》` 硬编码）；清理 `cli.ts` 和 `convert-to-ios-mp4.ps1` 个人本机绝对路径改为命令行参数/约定目录；用清理后的逻辑重新产出干净的 `notting-hill.100ls.json` 供前端校验更新。 | `server/` 通过 `npx tsc --noEmit`；实测《诺丁山》解析结果 `en` 字段零纯中文注释污染。 |
| **P1-BE-02** | `backend-engineer` | `server/`、`docs/api/` | 无（与 UX 并行） | 加固 `server/src/server.ts` 局域网安全：`/media/` 实施媒体扩展名白名单与路径穿越防护；`/health` 移除本机 `mediaDir` 路径泄露；输出 `docs/api/ls100-api-contract.md` 固化 `MovieSlicePackageV2` 与 Phase 3 接口契约。 | 非媒体文件/穿越请求返回 403/404；`npx tsc --noEmit` 通过；API 契约与 PM 蓝图一致。 |
| **P1-FE-01** | `frontend-engineer` | `mobile/` | `P1-UX-01`, `P1-UX-02` | 搭建 `mobile/src/theme/`（由 Token v0.3 导出强类型常量与 `ThemeContext`）与 5 个原子组件；将 `ls100Rules.ts` 改为输出 `stageId`（含 `mastered` 终态：`completed >= 100`）；实现四栏底部导航壳（支持 Android `BackHandler` 返回拦截，播放页隐藏底栏、返回还原原 Tab）。 | 全新组件零硬编码色值；所有可点控件热区 ≥44pt；Android 物理返回正常回退不直退 App。 |
| **P1-FE-02** | `frontend-engineer` | `mobile/` | `P1-FE-01` | 重构首页（总览 + 继续学习大卡 + 单行摘要 + 横向 `FlatList` `ScenePager`）与播放页一屏化（带句界刻度可拖 `SeekBar` + 两层控制 + `0/2/4s` 停顿 + `0.75/1/1.25/1.5x` 语速 + `DialogueDrawer` 自动滚动与薄弱句筛选 + 融合 1–3 遍字幕锁与 4s 偷看仅解锁当前句 + 透明打卡“还差 X% 约 Y 句” + 打卡留页进下一遍 + 播完策略暂停/循环/连播）；修复 `handleTimeTick` 回调抖动、移除 `currentMs >= scene.endMs - 1000` 绕过漏洞、演示模式禁刷真实遍数。 | `mobile/` 通过 `npx tsc --noEmit` 与 `npx expo lint`；375×667 小屏下播放页一屏完整无截断。 |
| **P1-QA-01** | `qa-engineer` | `mobile/__tests__/`、`server/__tests__/`、`.github/workflows/`、`docs/qa/` | `P1-BE-01`, `P1-FE-02` | 引入 Vitest/Jest 单元测试框架，编写 `ls100Rules`（含 5 阶段/100 遍终态）、`srtParser`（防双语污染）、`sceneSplitter`、覆盖率桶计算单测；新增 PR 质量门禁工作流（运行前后端 `tsc` + `lint` + `test`）；输出 Phase 1 验收报告（含 375px/无障碍/回归核对）。 | 单测全绿；PR CI 配置有效；验收报告无 P0 遗留问题。 |

### Phase 2 任务分配（离线 SQLite + 多影片库 + 断点续播防刷）

| 任务编号 | 承接角色 | 负责目录 | 前置依赖 | 具体交付物与实现要求 | 完成定义（DoD） |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **P2-UX-01** | `ui-ux-designer` | `docs/design/` | Phase 1 验收通过 | 输出 `docs/design/phase2-library-and-sheets-spec.md`：细化 `LibraryView`（当前片态、来源徽章、行内确认删片）、`WeakView` & `WeakSheet`（双语展示、偷看次数、跳播复读态、第 3 遍主动收藏图标）、`MineView`（2×2 统计 + 进度导出/恢复 + 行内确认清空）、2 步 `MediaSheet`（本地/LAN 回显 + 校验 + 全局校准确认弹窗 + 单场景微调交互）。 | 覆盖所有破坏性操作的行内/弹窗确认文案及空态视图。 |
| **P2-FE-01** | `frontend-engineer` | `mobile/` | `P2-UX-01` | 使用 `npx expo install expo-sqlite` 引入官方 SQLite，落地 6 表 Schema 与 Repository 层；编写 v1 `AsyncStorage` → v2 SQLite 事务迁移器；改造 `mediaAssets.ts` 按 `Documents/media/{filmId}/` 存放并**仅持久化相对路径**（根治 iOS 容器 UUID 轮换），删片时同步清理磁盘媒体文件。 | 老版本模拟数据迁移 100% 无损；更换模拟容器根路径后本地媒资仍可正常解析。 |
| **P2-FE-02** | `frontend-engineer` | `mobile/` | `P2-FE-01` | 落地**断点续播 + 持久化压缩秒桶覆盖率**（暂停/5s 自动/跳句/松手/切场景/退页持久化，音视频共用同一行且切换模式时显式同步 `currentMs` 待 `readyToPlay/isLoaded` 后 seek）；落地 `LibraryView` 多片切换/删除、`WeakView` 整页与点击直达单句循环复读（复习态不加 `peekCount`，第 3 遍支持手动收藏）、2 步 `MediaSheet`（彻底修复 LAN URL 不同步清空 Bug + 校准确认 + 单场景微调）、`MineView` 真实统计与学习进度 JSON 导出/导入恢复、播放偏好持久化。 | `npx tsc --noEmit` & `npx expo lint` 零错误；杀进程重启后断点与覆盖率准确恢复。 |
| **P2-QA-01** | `qa-engineer` | `mobile/__tests__/`、`docs/qa/` | `P2-FE-02` | 编写自动化测试覆盖：压缩秒桶合并与防刷拖动逻辑、v1→v2 迁移幂等性、iOS 相对路径解析、多片删除隔离与进度 JSON 导出/恢复一致性；执行 Phase 2 跨端走查并输出 `docs/qa/phase2-qa-report.md`。 | 所有核心边界用例通过，无数据串片/丢进度缺陷。 |

### Phase 3 任务分配（完整导入切片闭环 + 后端服务化 + 增值体验）

| 任务编号 | 承接角色 | 负责目录 | 前置依赖 | 具体交付物与实现要求 | 完成定义（DoD） |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **P3-UX-01** | `ui-ux-designer` | `docs/design/` | Phase 2 验收通过 | 输出 `docs/design/phase3-import-and-polish-spec.md`：细化 `EmptyHome` 空态三步引导、3 步 `ImportSheet`（含旧 `letter` 兼容提示与商业包提示）、**“正在切分场景… / 取消 / 失败重试”异步进度卡片**、`DialogueDrawer` 双 Tab（全部对白 / 核心表达 `keyExpressions`）、硬字幕遮罩高度三档/拖拽调节与歌词音符标识。 | 所有异步切片态、错误态与平板大屏布局均有明确规范。 |
| **P3-BE-01** | `backend-engineer` | `server/`、`docs/api/` | Phase 2 验收通过（与 UX 并行） | 升级 `server/src/server.ts`：实现 `GET /api/movies`、`GET /api/movies/:movieId` 与异步切片任务接口 `POST /api/slice` / `GET /api/slice/:jobId` / `DELETE /api/slice/:jobId`（复用清理后的 `srtParser` & `sceneSplitter`）；输出标准化 `MovieSlicePackageV2`；编写 `server/README.md` 并协作补全根目录 `README.md` 端到端指南。 | 接口通过 Zod 校验与单测；`npx tsc --noEmit` 通过；非作者用户按文档 10 分钟内可跑通。 |
| **P3-FE-01** | `frontend-engineer` | `mobile/` | `P3-UX-01`, `P3-BE-01` | 落地 `EmptyHome` 与 3 步 `ImportSheet`（内置《诺丁山》/示例短片、JSON 粘贴解析兼容 `scene_no`/`letter`、本地 SRT 切分、连接局域网服务一键探测 `/health` & `/api/movies` 拉取切片或发起 `/api/slice` 异步切片与取消/重试）；落地 `DialogueDrawer`「核心表达」Tab（第 3 遍起解锁）、硬字幕遮罩高度调节、歌词标识与可选跳过、本地大文件导入体积/进度提示与视频缓冲 Loading 态。 | `npx tsc --noEmit` & `npx expo lint` 零错误；空态到完整听读打卡全链路无断点。 |
| **P3-QA-01** | `qa-engineer` | `**/__tests__/`、`docs/qa/` | `P3-FE-01` | 补充前后端契约一致测试（`MovieSlicePackageV2` & 旧 `letter` 兼容）、API 切片异常/取消/安全穿越测试；对照第五节全部 Given-When-Then 执行全量回归与跨端实机清单验收，输出最终发布验收报告 `docs/qa/v2-release-qa-report.md`。 | 全部 P0/P1 验收标准 100% PASS，无阻塞缺陷。 |

---

## 五、关键模块 Given-When-Then 验收标准（Acceptance Criteria）

供 `qa-engineer` 直接转化为自动化测试用例与实机验收清单：

### 5.1 100LS 教学法规则与终态
- **AC-01（1–3 遍字幕锁定）**：
  - **Given** 某场景已完成遍数 `completed` 为 `0`（即将第 1 遍）、`1`（第 2 遍）或 `2`（第 3 遍）；
  - **When** 用户进入播放页并点击非当前阶段推荐的字幕芯片（如第 1 遍点击「中英双语」）；
  - **Then** 该芯片保持禁用+锁图标状态，不切换字幕，并弹出清晰 Toast 提示当前阶段教学规则及校准入口；同时第 1–3 遍不展示「偷看字幕」按钮。
- **AC-02（第 4 遍起偷看防全局剧透）**：
  - **Given** 场景处于第 4 遍及以上（`completed >= 3`）且字幕模式为 `none`；
  - **When** 用户点击「偷看字幕 (4s)」；
  - **Then** 仅当前播放句显示中英双语并开始 4s 倒计时（不解锁整张对白列表），倒计时结束自动隐藏；该句自动写入当前影片 `weak_sentences`（首次提示“已记入盲听薄弱句本”，重复偷看则 `peekCount + 1` 并提示“已在薄弱句本中”）。
- **AC-03（第 100 遍达成终态）**：
  - **Given** 某场景已完成遍数为 `99`，用户达标并点击「完成第 100 遍」；
  - **When** 打卡成功；
  - **Then** `completed` 变为 `100`，场景在首页 `ScenePager` 和播放页展示「已达成 100 遍 / Mastered」专属完成态，**不再出现“即将第 101 遍”或“完成第 101 遍 (+1)”**。

### 5.2 播放、断点续播与音视频切换
- **AC-04（断点跨会话续播）**：
  - **Given** 用户在 Scene 2（`04:13–08:36`）播放至 `04:45`（相对 `32s`）后暂停并返回首页（或杀掉 App 重启）；
  - **When** 重新打开 App；
  - **Then** 首页顶部「继续学习」卡展示 `Scene 2 · 04:45`，点击「视频续播」或「通勤音频」后播放器自动定位至 `04:45` 继续播放，而非从 `04:13` 重头开始。
- **AC-05（视频/音频无缝切换共享进度）**：
  - **Given** 用户在播放页「视频」模式已听至 `05:10` 且累计覆盖率 `38%`；
  - **When** 点击顶部「音频」切换按钮；
  - **Then** 保持当前位置 `05:10`、当前句索引、已听覆盖率 `38%` 与当前遍数不变，视频播放器暂停且音频引擎在 `isLoaded` 后自动定位到 `05:10`（无双播/抢焦点静音）。
- **AC-06（播完策略与打卡留页）**：
  - **Given** 用户开启「单场景循环」或「顺序连播下一场」；
  - **When** 播放到达场景末尾 `endMs`；
  - **Then** 按所选策略自动回到本场景起点续播或无缝进入下一场景（锁屏通勤音频下同样有效）；手动点击「完成第 N 遍」后留在播放页、重置本遍断点与覆盖并自动切入第 `N+1` 遍阶段（含字幕模式按规则切换）+ Toast 庆祝。

### 5.3 覆盖率防刷与透明打卡
- **AC-07（严禁拖动/点末句绕过防刷）**：
  - **Given** 某场景初始覆盖率为 `0%`；
  - **When** 用户将 `SeekBar` 拖至 `98%`（或在 `DialogueDrawer` 点击最后一句）并播放 2 秒至场景结尾；
  - **Then** 覆盖率仅计入实际播放的 2 秒桶（约 `1%–2%`），底部栏明确显示“还差约 83%（约 X 句）达标”，「完成第 N 遍」按钮保持禁用。
- **AC-08（断点续播覆盖率累计）**：
  - **Given** 用户前半段听完 `0%–50%` 后退出，下次从 `50%` 续播听完 `50%–90%`；
  - **When** 已听秒桶并集占场景时长达到 `≥85%`；
  - **Then** 底部打卡按钮实时变为琥珀橙高亮可点；无媒资的纯字幕演示模式下，即便达到 85% 也禁止写入真实遍数打卡，并提示用户先关联视频/音频。

### 5.4 多影片库、空态引导与导入切片
- **AC-09（首次安装空态与老用户无损迁移）**：
  - **Given** 分两种环境：① 全新安装无 v1 数据；② 存量设备有 v1 `AsyncStorage` 进度；
  - **When** 首次启动新版 App；
  - **Then** 环境①进入 `EmptyHome` 空态引导页，底部四栏导航仍可见且各有诚实空态；点击内置《诺丁山》1 步载入完整 28 场景 / 1803 句且初始为 0 遍。环境②静默完成 SQLite 迁移，保留全部历史遍数、薄弱句与有效媒资并直接进入有片首页。
- **AC-10（多影片数据完全隔离与删片清理）**：
  - **Given** 影片库已导入影片 A（《诺丁山》）与影片 B（用户导入电影），分别有独立进度、薄弱句和本地视频文件；
  - **When** 切换当前片为 B，或删除影片 B 并点击行内「确认删除」；
  - **Then** 切换时首页/继续学习/薄弱句本/统计全部切至 B；删除 B 时同步清除 B 的进度、薄弱句及 `Documents/media/{B}/` 磁盘文件，影片 A 的所有数据与文件毫发无损。
- **AC-11（导入 JSON 兼容与异步切片容错）**：
  - **Given** 用户在 `ImportSheet` 粘贴含旧 `letter: "A"` 的场景 JSON，或在连接局域网服务发起 `/api/slice` 时触发网络中断；
  - **When** 执行预览/确认导入；
  - **Then** 旧 `letter` 自动转为数字 `scene_no: 1` 且预览准确；异步切分中展示“正在切分场景…”进度与取消按钮，失败时展示中文错误原因与「重新切分」按钮，不产生脏影片记录。

### 5.5 媒资绑定、iOS 稳定性与安全校验
- **AC-12（LAN 地址回显不丢失 + 协议校验）**：
  - **Given** 用户已为当前影片保存局域网视频地址 `http://192.168.1.10:3001/media/nh.mp4`；
  - **When** 杀进程重启后打开 `MediaSheet` 第 1 步；
  - **Then** 输入框准确回显该地址，直接点击保存不会清空原值；若选择了局域网直连却留空视频地址或填写非 `http(s)://` 协议，提交被拦下并给出中文报错。
- **AC-13（iOS 容器路径稳定 & 后端安全白名单）**：
  - **Given** 本地导入的 MP4 存于 `Documents/media/{filmId}/video.mp4`；
  - **When** 模拟 iOS 容器根 UUID 变更后启动 App，或向后端 `/media/` 请求 `../.env` / `subtitle.srt`；
  - **Then** 客户端基于相对路径仍能正确解析并播放本地视频；后端对非白名单扩展名及路径穿越请求一律返回 `403/404`。

### 5.6 薄弱句闭环与进度备份
- **AC-14（薄弱句全链路闭环）**：
  - **Given** 用户在第 3 遍点击某句书签手动收藏，或在第 4 遍偷看自动收录；
  - **When** 在底部「薄弱句」Tab 或播放页 `WeakSheet` 点击该条薄弱句；
  - **Then** 跳转至对应场景与时间点，自动开启单句循环，支持查看台词与一键标记「已攻克」，且不重复增加 `peekCount`。
- **AC-15（学习进度 JSON 导出与恢复）**：
  - **Given** 用户有多部影片进度与薄弱句；
  - **When** 在「我的」页导出进度备份 JSON，随后清空影片库再导入该备份 JSON；
  - **Then** 所有影片的场景遍数、断点、覆盖桶与薄弱句完整恢复，校验异常的 JSON 被安全拒绝且不破坏现有数据。

### 5.7 质量门禁与交互底线
- **AC-16（工程与无障碍门禁）**：
  - **Given** 任一阶段代码合入前；
  - **When** 运行 `mobile` 的 `npx tsc --noEmit` & `npx expo lint`、`server` 的 `npx tsc --noEmit`、全量自动化单测，并在 375×667 及 Android 真机验证；
  - **Then** 全部命令 0 error 通过；全站所有交互元素触控热区 ≥44×44pt；Android 播放页按物理返回键回到原 Tab 而非退出 App；核心文字对比度达 WCAG AA（≥4.5:1）。

---

## 六、风险控制与待用户拍板的极简确认项

### 6.1 核心风险与缓解预案

| 风险项 | 风险等级 | 具体影响 | 缓解预案 |
| :--- | :---: | :--- | :--- |
| **引入 `expo-sqlite` 触发原生重编** | 高 | Expo Go 默认含 `expo-sqlite`，但无签名 iOS IPA 与 Android 预览包需重新走 CI/EAS 构建。 | 严格使用 `npx expo install expo-sqlite` 锁定 SDK 58 兼容版本；在 Phase 2 启动首日先验证 GitHub Actions iOS 无签名构建跑通，再合入业务层。 |
| **v1 → v2 数据迁移异常丢进度** | 高 | 老用户存量遍数与薄弱句损坏将引发严重信任危机。 | 迁移全程包裹在 SQLite 单事务内；保留旧 `AsyncStorage` 键只读不删作为回退保险；Phase 2 同步上线 JSON 导出备份功能。 |
| **音视频切换时原生 seek 异步漂移** | 中 | `expo-video` 与 `expo-audio` 未就绪时立即 seek 会被 iOS/Android 丢弃，导致切回 00:00。 | 复用并增强 `pendingSeekRef` 状态机，切模式时显式传入 `currentMs` 并在 `readyToPlay / isLoaded` 后执行精准定位，期间显示轻量缓冲态。 |
| **本地导入大文件（1–3GB）拷贝卡顿/空间不足** | 中 | 复制耗时几十秒若无提示，用户会强杀 App 导致半成品文件残留。 | 导入前预检文件大小与提示文案，拷贝至临时文件名完成后再原子重命名，避免产生损坏的 0 字节文件。 |

---

### 6.2 已锁定决策项（2026-12-11 用户确认按计划推进，采用 PM 推荐方案）

> 以下 3 项已按 PM 推荐方案正式锁定，各角色直接按锁定结论执行，无需再次阻塞确认：

1. **【确认项 1 · D3 已锁定】全新安装首次打开的默认首页形态**
   - **执行结论**：全新安装进入 v6 **空态引导页**（三步说明 + 1 键载入内置完整 28 场景《诺丁山》，初始 0 遍，无假进度种子）；若检测到老版本 `AsyncStorage` 存量数据，则自动无损迁移并直接进《诺丁山》有片首页。

2. **【确认项 2 · D2 已锁定】第 1–3 遍（盲听 / 中字 / 英字）字幕锁定严格度**
   - **执行结论**：**严格锁定前 3 遍字幕模式**（芯片加锁图标 + 点击弹轻提示说明 100LS 规则；已看过的老用户可在 2 步「校准」中直接把遍数设为 ≥3 解锁），守住 100LS 核心教学护城河。

3. **【确认项 3 · 技术栈与原生依赖已锁定】图标库选型 & `expo-sqlite`**
   - **执行结论**：
     - 图标继续复用现网已安装的 `@expo/vector-icons`（Ionicons / Feather 语义映射表，零新增原生依赖、减包体）；
     - 端侧多影片离线持久化正式引入 Expo 官方 **`expo-sqlite`**（Phase 2 需触发一次新的 iOS 无签名 IPA / Android 构建）。

---

## 七、全阶段里程碑签收记录（v2.1 正式放行）

| 里程碑 | 状态 | QA 结论与核心指标 | 正式验收报告 |
| :--- | :---: | :--- | :--- |
| **Phase 1（v1.5 基石版）** | **SIGNED OFF** | `PASS`（32/32 单测 PASS、Token v0.3 零硬编码、PR CI 上线、SRT 清洗与 `/media/*` 安全白名单） | [phase1-qa-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/qa/phase1-qa-report.md) |
| **Phase 2（v2.0 多片版）** | **SIGNED OFF** | `PASS`（45/45 单测 PASS 含真实 `node:sqlite`、6 表离线库、v1→v2 无损迁移、相对路径防 UUID 轮换、`BackupSheet`、`QA-M01`–`QA-M03` 关闭） | [phase2-qa-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/qa/phase2-qa-report.md) |
| **Phase 3（v2.1 完整版）** | **SIGNED OFF** | `PASS WITH RISKS`（**64/64 单测 100% PASS**、**`AC-01`–`AC-16` 全部 16/16 PASS**、跨端 18 接口 + 2 联合类型强一致、`QA-P3-B01`/`QA-P3-M01` 复测 `CLOSED`） | [v2-release-qa-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/qa/v2-release-qa-report.md) |

### 发布前提醒（Release Checklist）
1. **清理未跟踪文件（`QA-P3-N01`）**：合并或打 Tag 前移出工作区根目录 `100ls-prototype-v6-source.zip`，切勿提交进版本库。
2. **原生重编覆盖安装**：因引入 `expo-sqlite` 原生模块，须通过 `.github/workflows/build-ios-unsigned.yml`（或 EAS）重新出包；重签覆盖安装请保持 Bundle ID `com.jiahanai.eng100ls` 不变，以自动触发老进度无损迁移。
3. **真机发版抽验**：出包后按 [v2-release-qa-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/qa/v2-release-qa-report.md) 第 6 节 14 项实机必测清单完成 iOS / Android 真机勾验。
