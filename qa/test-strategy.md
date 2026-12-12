# 100LS v2 测试策略文档（QA 单一来源）

> 状态：v1，随 a_plan 演进。本文档是质量门禁与用例结构的唯一口径，各线（frontend / developer-ai / ui-designer / pm）对账以本文为准。
> 修订规则：结构变更须经 @pm 锁进决策记录；内容增补（用例、fixture）随 a_plan 直接提交。

## 0. 基准钉死惯例（决策 v3 / v7）

所有断言与生成物以 **`a_plan @ commit + 路径`** 为准，不凭文件时间戳，scratch 副本作废。当前基准：

| 基准件 | 路径 | 基准 commit |
| --- | --- | --- |
| API 端点契约（载荷单一来源） | `server/api-spec/endpoints.md` | `1bd19d2`（v3：未知 movieId 裁定 422 M0101（errors.yaml 单一来源，v2 的 404 表述作废）+ 409 定形 `{code,message,currentVersion}`；sceneIndex 0 基不变，决策 v15） |
| API 错误码规范（YAML 单一来源） | `server/api-spec/errors.yaml` | `55f2f36` |
| 错误码生成产物 + resolveSemantic | `mobile/src/api/errors.ts` | `5527c62` |
| 错误码生成器 | `scripts/generate-errors.mjs`（@frontend） | `5527c62` |
| design token 源（v0.2） | `design/tokens/100ls-design-tokens.json` | `11c066c`（stage 键修正 `99d219f` 已含） |
| token 生成产物（RN 形态） | `mobile/src/theme/tokens.ts` | `6bc0ea9` |
| 组件状态规格（用例矩阵来源） | `design/component-states.md` | `a91a1de`（v1.6：§4 角标口径规则入规格（v17 同源同口径 + 角标值 == weak-item 总数互指）+ tabBarBadge 缺口转闭合，终态无 pending） |
| PRD（终稿） | `design/prd.md` | `ccb6da8`（v0.3：首页五层顺序修正，@user D/F 答复后填空即发版） |
| 新屏 test-id 锚点（布局层） | `mobile/app/`（Expo Router 四栏 + player push） | `69b1e35` |
| 影片库屏 / 导入流 / 本地影片注册表 | `mobile/src/components/ImportFlow.tsx` + `mobile/app/(tabs)/library.tsx` + `mobile/src/storage/movieStore.ts` | `54c092f` |
| 薄弱句整页 / 播放页重写 / 影片库 pending 折叠 | `mobile/app/(tabs)/weak.tsx` + `mobile/app/player/[movieId].tsx` + library 折叠 | `aca6901` + `b4b0063`（四屏 4/4） |
| v2 服务端实现（五端点 + store/validate） | `server/src/{server,store,validate}.ts` | `1bd19d2`（@developer-ai：8490ae7 首版 + M2 出口归一 0 基 + 409 v3 定形） |
| 可执行接口测试（核心组） | `tests/api/server-cases.test.ts` | 随本 commit 提交（打真实服务端，零依赖；运行命令见文件头） |
| 本地存储桥（progressStoreV2 + 首页五层真数据 + 播放页接线） | `mobile/src/storage/progressStoreV2.ts` + 首页/播放页接线 | `ce17a89`（v1 迁移走 `v1SceneIndexToV2` 单一转换点） |
| v16/v17 实现缺口闭合（badge 档位 + tabBarBadge） | `mobile/app/(tabs)/home.tsx` + `mobile/app/_layout.tsx` | `cb3ef9f`（角标数值 scope 首页改全影片总和 = 待 @frontend 修正 commit，双处同源断言执行前置） |
| UI 回归用例骨架（QA 线） | `tests/ui-cases.md` | 随本提交 |
| D 换值预案 | `design/D-switch-plan.md` | `11c066c` |
| v1 行为基准（纯函数） | `mobile/src/utils/ls100Rules.ts` | `6bc0ea9`（决策 v4 去 color 重构后） |
| v1 内容 fixture | `mobile/src/data/notting-hill.100ls.json`（254KB，28 幕 / 1803 cue） | `ccf55f3` |

每次基准件有新 commit，本文档表格同步更新一次（机械动作，不评审）。

## 1. 质量门禁（机器强制，进 CI，不做人工抽检）

**G1 硬编码字面值禁入**：组件/业务文件的 style 对象（JSX style、StyleSheet.create、`*Style` 变量）不允许 hex/rgb 字面量。已由 `local-rules/no-hardcoded-color`（ESLint）落地（`6bc0ea9`，负向实测通过）；theme 生成文件豁免。

**G2 primitive 直引禁入**：业务代码只允许引用 `semantic` / `semanticDark` / `stage` / `interaction` 层 token 常量；`primitive` 层仅限 theme 生成文件内部。API 层防线：`resolveColor()` 只放行 semantic/stage 路径（`6bc0ea9` 已实现）。

**G3 语义档按公式断言**：expected semantic = `resolveSemantic(code, httpStatus)`（YAML semantic 优先 → token fallback 表 → neutral），全项目唯一实现（`errors.ts` 导出）。断言查 **token 路径不查色相**（决策 v8：D 换值后 warning 琥珀与新 primary 琥珀橙同色相，`semantic.warning.*` vs `semantic.primary.*` 是两条不同路径）。

**G4 焦点态必须走 token**：焦点环引用 focusRing 对应 token 常量，禁止组件自定义 outline 颜色。D 换值时 focusRing 改按 theme 组动态解析（@ui-designer 发现，并入 D 清单第 2 条）。

**G5 版本一致性**：生成产物烘焙的版本常量必须与源文件版本一致——`TOKEN_VERSION`（tokens.ts）== token JSON `version` 字段；`API_ERROR_SPEC_VERSION`（errors.ts）== errors.yaml `version` 字段。源文件换值/改 schema 必须 bump 版本；**版本不 bump = 门禁缺陷**。

**G6 基准件变更触发起因检查**：`errors.yaml` / token JSON / `component-states.md` / `endpoints.md` / `design/prd.md` 任何 commit，对应生成物与用例覆盖 diff 必须随动，防静默漂移。

**G6 例外条款（决策 v18，判据写死）**：随动触发条件 = **规则 / id / 断言依据变化**；**纯注记修正**（指令态 → 证据态、闭合过时标记、措辞澄清）且规则语义零变化时**豁免随动**，锚点继续有效——豁免须核验 diff 后登记（首例：`0c23fc9` 单行 ⚠️ 闭合，核验 @ e1748fc 后按豁免处理，未触发二次随动）。

**G7 test-id 三层架构（命名唯一口径，2026-12-11 评审锁）**：
- **布局层** `{screen}--{block}`（如 `home--continue-card`，源 = PRD §2 + IA-v2，基线 69b1e35）：只管屏/区块存在性与五层顺序断言；**禁止追加状态后缀**（`home--continue-card--error` 形式禁用——状态归组件层）；
- **组件状态层** `{component}--{state}`（如 `continue-card--error`，源 = component-states.md @ 579c5f0）：§3 机械矩阵的唯一引用层；组件嵌在屏内时屏锚点在外、组件 id 在内，两层独立断言不混用；
- **错误码层** `{component}--{语义档}[--code|--field-x]`（如 `alert--error--401`，源 = errors.ts @ 5527c62 的 `errorTestSuffix` 单一派生）：只由生成器产出，禁止手写。
三层互不派生、各自单一来源；新屏命名照布局层执行，状态/断言一律查组件层或错误码层。

## 2. 用例双组结构（决策 v5）

**核心组（必测，覆盖度分母）**：
- 内容契约：`GET /movies`、`GET /movies/{movieId}/content`，movieId 参数化；404（影片不存在）、422 字段级（逐 field 断言，test-id 后缀经 `errorTestSuffix(code, field)` 派生，不手抄）、409 写冲突、503 媒体不可用。
- **离线回归**：v1"本地优先"架构 = 网络是镜像层不是依赖，核心流程（播放、字幕递进、薄弱句记录）断网全功能可用。
- **负向确认集（决策 v6 升格为正式必测项）**：无鉴权端点不存在（optional 端点 404 或未部署）；断网核心流程全可用；v1 AsyncStorage 数据形态可被 v2 读取/迁移。
- **v1 fixture 迁移**：以 `notting-hill.100ls.json` + `progressStore.ts` 数据形态为基准件，读写往返验证 @frontend 本地存储桥。

**optional 组（冻结骨架，不进分母）**：401/403/E0101 及账号实体相关用例。F=是 启用后并入分母；F=否 整节删除（见 §5 清单）。

**纯函数单测基准（"全绿 = 重构完成"标准，@pm 待锁）**：
- `getStageDescription(n)`：5 档分支（blind ≤1 / zhProof =2 / enFocus =3 / shadowing 4–20 / internalize ≥21）边界值全覆盖；
- `isSubtitleModeLocked(n)`：前 3 遍锁死规则；
- 数据源：v1 样本 28 幕 / 1803 cue。`ls100Rules` 去 color 重构（`6bc0ea9`）即按此验收。

## 3. 组件 × 状态矩阵（机械生成）

- 来源：`design/component-states.md` 表格（8 组件 × 所列状态）。用例清单**机械解析该文件生成**，不手抄；该文件后续任何 commit 变更，覆盖 diff 随 git diff 算出，缺格补格（决策 v7 采纳 @qa 方案）。
- **两轨生成规则（2026-12-11 补，防解析器一刀切）**：规格表"状态"列的值分两类维度，解析时必须分流——
  - **`state` prop 轨**：值 ∈ {loading, empty, error}（通用三态）→ 生成"传 `state` prop 断言渲染"用例；**disabled 例外**——不进 prop（决策 v7 签名），走 `interaction.disabledOpacity` 视觉态断言；
  - **数据驱动子态轨**：值 ∈ 枚举子态（如场景数字条 current / in-progress / done / upcoming，**非 `state` prop 值，是 normal 态下由数据决定的子态**）→ 生成"构造数据 fixture 使当前场景落在该子态，断言对应 test-id（如 `scene-strip--current`）"用例，**不得写成 `state` prop 断言**；
  - 判定依据：值 ∈ 通用状态表且 ∈ {loading, empty, error} → prop 轨；值 = disabled → 视觉态轨（opacity 断言）；其余枚举值（current/progress/done/upcoming 等）→ 数据轨。规格新增状态列值按同规则自动归轨，解析器不用改。
- 断言写法四条：
  1. 两条禁止项 = 负向断言：场景数字条 error 态**仍渲染**（未整条消失）；继续学习卡空态**无占位卡**（视图树断言）；
  2. 角标双处一致（组件规格第 4 条 / 决策 v7）：同一数据 fixture 下，首页薄弱句入口计数 == 底栏 tab 角标计数，且格式相同；
  3. loading 不布局跳动：骨架占位尺寸断言 == 最终尺寸（数字条 = 5 个灰数字，非 spinner）；
  4. 颜色/语义一律按 G3 查 token 路径。
- 状态 prop 签名：`state?: 'loading'|'empty'|'error'`，缺省 normal（决策 v7 锁死），用例按该签名组织；**disabled 不进 `state` prop**——规格"通用状态"表的 disabled 走 `interaction.disabledOpacity`（视觉态），断言 opacity 值，不生成 prop 用例。

## 4. UI 回归补充项（E 项配套）

- 系统字体最大档（Android ~200% / iOS XXL）：字幕条与控制栏不重叠（@ui-designer 提出，随 E 项设备下限一起验）。
- 32px 最小点按目标（原型口径）：场景数字条 44×44 点按区等既规格抽验。
- 设备/系统版本下限：留空待 @user E 项，到时补设备矩阵。

## 5. D / F 执行清单（QA 视角）

**D 色板换值（三处齐了才算完成）**：
1. @ui-designer：token 语义层换值 + `version` bump（0.2 → 0.3），以 `design/D-switch-plan.md` 为单一执行文档（步骤 5 = 本回归）；
2. @frontend：focusRing 动态解析 + 双生成器重跑 + 产物 commit（`TOKEN_VERSION` 自动跟随）；
3. @qa：G5 版本一致性断言 + 全量回归（按名不按值，应零改动全绿；**红 = 组件硬编码旧色值（门禁缺陷）；绿但 G5 不过 = 陈旧生成物**，两种红都要开缺陷）。

**F=否 删除收口（三处对账，全绿才算"一次删除"完成）**：
1. `errors.yaml` 无 401/403/E0101 及 optional 实体层（与 `isOptionalApiCode()` 判定组精确对应，机器比对）；
2. `errors.ts` 无残留分支（生成器重跑产物 commit）；
3. 用例 optional 组整节删除、覆盖度分母重算。
删除 commit 发群 @qa 核。

**F=是**：optional 组解冻铺断言并入分母，其余零改动。

## 6. 节奏与现状

- 本文档 = 冻结结构交付（四门禁 + 双组 + 矩阵 + 纯函数基准），@pm PRD 骨架对齐评审用。
- **已交付（aeb1776 后）**：`tests/api-cases.md` 核心组接口用例骨架；`tests/fixtures/README.md` 基准件钉死（sha256 + commit，含 v1/v2 场景序号基址口径差异表）；`tests/pure/ls100Rules.test.ts` 行为基准单测**实测 39/39 全绿**（tsc 零错编译 + node 直跑，零新依赖，运行命令见文件头）；`tests/client/api-client.test.ts` 请求层行为回归**实测 22/22 全绿**（@frontend 7 场景冒烟的持久化 + S5/S5b 409 §9 目标态 + G5 版本钉，fetch mock 零新依赖，基准 client.ts @ 6572d09）。
- **接口用例可执行 + 服务端链路闭环（2026-12-12）**：`tests/api/server-cases.test.ts` 打真实服务端（spawn tsx + node 22 全局 fetch，零新依赖，临时口 3411 不碰 3001）：
  - 首跑 @ 8490ae7：37 过 / 1 失败 / 2 偏差挂起——**M2 失败 = 缺陷级发现**（content 出口 1 基 vs progress 0 基，同服务基址不一致）；
  - @developer-ai 修复 @ `1bd19d2`（loadContent 出口归一 0 基）+ 决策 v15 裁定（DEV-1 维持 422 M0101，endpoints v2 的 404 作废升 v3；DEV-2 409 定形 `{code,message,currentVersion}` 无 fields）；
  - **收口复跑 @ `1bd19d2` 干净基线：40 通过 / 0 失败**（DEV-1/DEV-2 转正式断言）。503 需删媒体文件触发，不自动跑（保资产），CI 隔离环境补。
- **409 决策三方全链路闭环**：实现 @ 6572d09 → QA 收口 @ 7f6bdcb（干净基线 client 22/22 + pure 39/39，tsc 零错）→ 规格定稿 @ 579c5f0；§0 表 component-states 行已随动至 `579c5f0`。
- 下一步：服务端链路闭环达成（M2 修复 + v15 裁定复跑全绿，见上）；`tests/api-cases-optional.md`（optional 组）随 F 终确认启用或删除。
- **双处同源断言（决策 v17 锁定口径：同源同口径 = 全影片总和 + 角标值 == weak 页全部 `weak-item` 计数）**：ui-cases 批次 4 已铺正式断言（锚点 @ a91a1de v1.6，§4 口径规则已入规格终态），**执行前置全清**（110ce31 首页 scope 修正 + a91a1de 缺口闭合），随 E 测试载体落地即可跑。
- 未决项：E 项设备下限、v1 PlayerScreen 存量 memoization 报错（随重写清，不进本轮门禁）、error 红沿用 v1 红系（@ui-designer D-switch-plan 遗留确认项，@user D 答复时带）。
