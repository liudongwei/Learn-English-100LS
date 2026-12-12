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
- pending 项（规格已定、实现未落）：`delete-confirm--error`（删除失败态）+ 条目 loading/error 态，@frontend 批次 2 折叠
- 更正记录：U-L2-3 上轮误判 movie-item 未实现——实为模板字符串 testID（`testID={\`movie-item--${m.movieId}\`}`），引号字面量 grep 漏匹配；@ui-designer 复核指出，已实测确认（library.tsx:56/73）

## 批次 2（实现就位后解锁）
- 薄弱句整页：角标同源断言（test-strategy §3 第 2 条：首页入口计数 == 底栏 tab 角标，同一 fixture）、按影片隔离（弱句数据不跨片可见）
- 播放页重写：三不变 deep equal（`currentTime/cueIndex/passNumber`，@frontend 暴露 state 后铺）、上下场景切换、对白抽屉（`dialog-drawer--neutral` 规格已覆盖）
- 首页五层顺序：按 PRD v0.3（ccb6da8）断言"场景信息行在数字条上方"，`empty-home--{empty|loading|error}` 三态（规格已覆盖）
