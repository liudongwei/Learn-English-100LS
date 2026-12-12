# 100LS v2 UI 回归用例（骨架，按屏分批）

> 纪律同 api-cases：test-id 锚点全部注明**规格来源**；规格外的 id 标"待规格随动"，@ui-designer 补进 component-states.md 后本文件锚点升级，不手抄第二套。
> 分层依据 = 决策 v12 G7 三层 + test-strategy §3 两轨生成规则（state prop 轨 / 数据驱动子态轨 / 视觉态轨）。
> 可执行条件：RN 渲染测试基建（jest-expo 或真机 E2E）落地前，本文件为**断言锚点骨架**；纯数据层断言（movieStore 级联等）在实现侧可先行。

## 批次 1：影片库屏 + 导入流（实现 @ 54c092f，进度 2/4 屏）

### U-L1 导入三步流（ImportFlow）
- 数据轨（step = 数据驱动子态，同 scene-strip 先例，**非 `state` prop**）：
  | 用例 | fixture | 断言 |
  | --- | --- | --- |
  | U-L1-1 | 未选媒资 | `import-flow--step1` + `import-flow--step1-pick` 可点；step2/3 不可达 |
  | U-L1-2 | 已选媒资、场景数据未导入 | `import-flow--step2` + `import-flow--step2-pick` |
  | U-L1-3 | 媒资 + 场景数据齐 | `import-flow--step3` + `import-flow--step3-confirm` 可点；确认后写 movieStore 并回列表 |
  | U-L1-4 | 任一步点取消 | `import-flow--cancel` → 流程中止，movieStore 无写入 |
- 来源标注：`import-flow--*` 六 id 已由 component-states v1.2（1245734）§10 正式覆盖；步骤 = 数据轨子态（fixture 决定，非 `state` prop，规格同口径）；**写库后新片自动成为当前片（需求 14）= U-L1-3 的追加断言**（切到首页/播放页应落在新片）。

### U-L2 影片列表（library.tsx）
- | 用例 | fixture | 断言 |
  | --- | --- | --- |
  | U-L2-1 | 内置片（notting-hill） | 列表项来源标注 = 内置 |
  | U-L2-2 | 本地导入片（U-L1-3 产物） | 来源标注 = 本地导入；与内置片并列 |
  | U-L2-3 | 影片条目 test-id | `movie-item--{movieId}`（`library.tsx:56`）与 `movie-item--{movieId}--delete`（`:73`）——**实测已实现（模板字符串 testID，规格 §12 已覆盖）**，正式断言；条目 loading/error 态实现未落，挂 pending（规格 §12，@frontend 批次 2 折叠） |

### U-L3 删除二次确认（需求 15 验收点，规格 §11 @ 1245734）
- | 用例 | 断言 |
  | --- | --- |
  | U-L3-1 | `delete-confirm--dialog` 渲染；**确认文案逐字 = "删除会同时删除该影片的进度和薄弱句"（规格 §11 标"改写 = 缺陷"，一字断言）** |
  | U-L3-2 | 确认后级联：`removeMovie` 后该影片进度 + 薄弱句数据不可读（movieStore 数据层断言，纯逻辑先行可跑） |
  | U-L3-3 | 取消：影片保留，数据无损 |
  | U-L3-4 | **pending**：删除中（防重复点击）/ 删除失败（弹窗内 `delete-confirm--error` 错误行 + 可重试）——规格 §11 已定、实现未落，@frontend 批次 2 折叠后转正式 |

### G7 分层核对（本批实测结果，@ 1245734 复核）
- 布局层合规：`library--root` / `library--import-entry` / `library--import-flow` ✓（69b1e35 起）
- 组件层：`import-flow--*`（6 个）/ `delete-confirm--dialog` / `movie-item--{movieId}` / `--delete` ——**规格 v1.2 三节全覆盖（10/11/12），单一来源闭合（决策 v13）**
- pending 项已全部转正式（aca6901 实现就位，规格 v1.3 §11/§12 @ 79ca3c8 覆盖）：`delete-confirm--error`（弹窗内错误行 + 可重试、弹窗不关）+ `movie-list--{loading|error|error-retry}` 容器三态（error 限数据源级失败，单行异常不升级）
- 更正记录：U-L2-3 上轮误判 movie-item 未实现——实为模板字符串 testID（`testID={\`movie-item--${m.movieId}\`}`），引号字面量 grep 漏匹配；@ui-designer 复核指出，已实测确认（library.tsx:56/73）

## 批次 3：播放页（b4b0063，实现已就位；锚点 = 规格 v1.4 §14 @ 131e3d4）

- 布局层（§14 表）：`player--root / play-toggle / prev-cue / next-cue / progress / chip-{subtitle|loop|speed} / drawer-entry / {prev|next}-scene` 9 个存在性断言
- 组件层（§5/§7/§8 预定义 id，实现已按规格复用，未造同义 id）：
  - 对白抽屉：`dialog-drawer--neutral` + `dialog-row--{neutral|current}`（行点击跳句 = cueIndex 变化断言）；**"全部对白"入口 N=0 不渲染**（§14 钉死，同"不显示 0"原则）
  - 完成度透明化：`pass-status--{neutral|success|error}` + "还差 X%（约 Y 句）"文案（85% 阈值，v1 Player.tsx:555 口径）
  - 媒体切换：`media-switch--*` + **三不变 deep equal**（`currentTime/cueIndex/passNumber` 切换前后深等——@ui-designer 裁定保留：构造保证防现在、断言防将来改 `switchMedia`）
- chips 锁定态 = **数据轨**（§14 钉死，同 scene-strip 模式）：fixture 遍数 1–3 → subtitle chip 置灰（断言 `interaction.disabledOpacity` 路径，非 prop 断言）；4 遍起解锁
- 场景切换：上/下一场景后场景显示数走 `sceneIndexToDisplay()`（契约 0 基 → 展示 1 基，两层不混）

## 批次 4：存储桥接真数据（ce17a89 + v16/v17 缺口闭合 cb3ef9f/110ce31；锚点 = 规格 v1.6 @ a91a1de）

- **§15 新布局 id**：`home--scene-info-row` / `home--scene-strip`（五层之③④，v1.5 补录）——进布局层存在性断言 + 五层顺序（场景信息行在数字条上方，PRD v0.3 口径）
- **基础三件套登记**（v1.5 入册，进矩阵）：`badge--{tier}` / `alert--{tier}[--code|--field]` / `toast--{tier}[--code]`——id 派生与决策 v1 格式逐字一致（@ui-designer 已核）
- **双处同源正式断言（决策 v17：同源同口径，全影片总和）**——比"两角标相等"多抓一类缺陷（角标与导航目标页不一致）：
  1. 首页 `badge--primary` 数值 == 底栏 tabBarBadge 数值（同一 store、同一 scope）
  2. **角标值 == weak 页全部 `weak-item` 计数**（新规则直接断言：角标口径必须等于其导航目标的展示口径——v6 原型按片口径因 v2 页面 scope 改全量而失效，@ui-designer 已核查证据并维持 v17）
  3. 底栏 `count>0` 才渲染（不显示 0 原则）；数据源失败时角标显示上次已知计数（§4/§13 口径）
  4. **执行前置：全清**——首页 scope 修正 @ `110ce31`（`index.tsx:41` 与底栏 `_layout.tsx:19` 逐字同读法 `Object.values(store.weakCues).length`，已实测）+ §4 规格终态 @ `a91a1de`；载体 = @user 的 E 答案（jest-expo 或真机 E2E，定了当天铺 RN 基建即可执行）
- **角标档位**：`badge--primary`（cb3ef9f 已修 v16 的 `tier="warning"` 误用——计数强调非警告；token 零改动，仅 theme.ts 类型放宽一行）
- **M2 存储层用例（@frontend 建议，待 E 测试载体）**：v1 遗留 `scene_watches`/`weak_cues` 首读自动经 `v1SceneIndexToV2` 归一落 v2 键（1 基 → 0 基）+ 迁移幂等打标（重复读不二次迁移）——挂 RN 基建批次
- **首页五层真数据 fixture 构造**（ce17a89 后断言可构造）：empty → 引导语；normal → 继续学习卡 passNumber+1 推导 stage 徽章、断点行/场景信息行 1 基展示、数字条四态由条目推导（done/current/in-progress/upcoming 数据轨）；播放页 mount seed passNumber 三不变不受影响、存储失败不阻断播放（决策 v5 本地优先）

## 批次 2 解锁项状态（已全部落地，正式断言随批次 3 载体一起跑）
- 薄弱句整页（aca6901 实现 + 规格 §13 @ 79ca3c8）：角标同源断言（test-strategy §3 第 2 条：首页入口计数 == 底栏 tab 角标，同一 fixture）、按影片隔离（弱句数据不跨片可见）、empty 引导语不放占位卡、**error 态角标显示上次已知计数（不显示 0、不隐藏）**
- 播放页重写 → 已升格为上方「批次 3」节（b4b0063 + 规格 §14 @ 131e3d4）
- 首页五层顺序：按 PRD v0.3（ccb6da8）断言"场景信息行在数字条上方"，`empty-home--{empty|loading|error}` 三态（规格已覆盖）
