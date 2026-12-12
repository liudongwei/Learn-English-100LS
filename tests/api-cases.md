# 100LS v2 接口用例骨架（核心组）

> 状态：**已转可执行**。可执行版 = `tests/api/server-cases.test.ts`（打真实服务端 @ 8490ae7，零依赖，运行命令见文件头）；本文档 = 断言锚点与口径。
> **实测首跑结果（8490ae7）：37 通过 / 1 失败 / 2 项已知偏差挂起**——
> - ❌ **M2 失败 = 实现违反契约（缺陷）**：`GET /content` 的 `scenes[].index` 实测 **1 基（1–28）**（loadContent 直出 v1 原始文件），endpoints v2 声明 0 基；而同服务 progress 端点是 0 基（P0101 校验 0 ≤ index < 28）——**同服务两端点基址不一致**，消费端（content + progress 联用）会差一。裁定 @developer-ai/@pm：修实现（loadContent 归一 0 基）或改 spec（v3 + bump，@ui-designer 展示口径与 @frontend helper 随动）。裁定前 M2 保持红。
> - ⏸ DEV-1：未知 movieId POST /progress 实测 422+M0101，endpoints.md 写 404（挂起待裁定）。
> - ⏸ DEV-2：409 的 `fields` 挂 `{currentVersion}`（非字段级错误数组形态，envelope 偏差，挂起待裁定）。
> 可执行条件（v2 服务端实现后）已满足（`8490ae7`）；503 需删媒体文件触发，不自动跑（保资产），CI 隔离环境补。
> 单一来源：载荷断言 = endpoints.md；错误码/语义档/test-id 后缀 = errors.yaml @ 55f2f36 经 `mobile/src/api/errors.ts` @ 5527c62 导出（`resolveSemantic` / `errorTestSuffix` / `apiErrors` / `fieldErrors`）；不手抄。
> 覆盖度口径（qa/test-strategy.md §2）：本文件 = 核心组，进分母；optional 组另立 `api-cases-optional.md`，冻结不铺。

## 通用前置（每个用例都验）

- envelope：成功 = `{ data, meta? }`（meta 仅列表端点）；错误 = `{ code, message, fields? }`（errors.yaml 文件头约定）
- 所有时间字段 ISO 8601 格式断言（`/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}([+-]\d{2}:?\d{2}|Z)$/`）
- 错误响应 code 必在 `apiErrors` / `fieldErrors` 常量表中（表外 code = 缺陷）
- UI 侧同码断言：语义档 = `resolveSemantic(code, httpStatus)`；test-id 后缀 = `errorTestSuffix(code, field?)`
- G5：请求层/测试层引用的 `API_ERROR_SPEC_VERSION` == errors.yaml `version`
- **payload 字段集严紧**：响应字段严格以 endpoints.md 契约为准——契约外新增顶层/嵌套字段 = 未 bump version 的契约漂移（G5/G6 违规，缺陷）；@ui-designer 已确认首页 stage 色由客户端按 `lastPassNumber` 推导，契约不加字段，本条为它的机器兜底

## E1 `GET /movies`（列表 + 进度摘要）

| id | 条件 | 断言 |
| --- | --- | --- |
| E1-1 | 默认请求 | 200；`data` 为 array；每项含 movieId/title/titleEn/durationMs/totalScenes/totalCues/updatedAt + progressSummary{lastSceneIndex,lastPassNumber,completedSceneCount,weakCueCount}；updatedAt ISO |
| E1-2 | `?sort=title` / `?sort=updatedAt` | 两种排序各自有序（字段级断言） |
| E1-3 | 需求 4 展示口径 | 同一影片 `lastSceneIndex` 与 `lastPassNumber` 为**分列字段**（非合并值）——与断点行左右分区规格同源 |
| E1-4 | 角标同源（G6） | `data[].weakCueCount` == 该影片 progress 端点 `scenes[].weakCueIds.length` 之和（首页入口与底栏角标数据一致性） |

## E2 `GET /movies/{movieId}/content`（内容包）

| id | 条件 | 断言 |
| --- | --- | --- |
| E2-1 | movieId = notting-hill | 200；`data` 含 version/movieId/title/titleEn/durationMs/totalCues/totalScenes/generatedAt(ISO)/scenes/cues；scenes/cues 项字段与 v1 `types.ts` 形态一致（payload 对 fixture：totalScenes=28、totalCues=1803 与 `tests/fixtures/README.md` 基准件对账） |
| E2-2 | movieId 不存在 | 404（`apiErrors[404].trigger` 口径）；UI 断言 `resolveSemantic(404)` = error、test-id `alert--error--404` |
| E2-3 | 场景 cue 索引不变量 | 每 scene：`cueEndIndex == cueStartIndex + cueCount - 1`（与 fixture 同型不变量，v2 内容包不得破坏） |

## E3 `GET/POST /movies/{movieId}/progress`（进度读写）

| id | 条件 | 断言 |
| --- | --- | --- |
| E3-1 | GET 已有进度 | 200；`data.scenes[]` 每项 sceneIndex/passNumber/stageId/cueIndex/currentTimeMs/weakCueIds；`stageId` ∈ `stageIds` 常量表（五档同源断言）；updatedAt ISO |
| E3-2 | GET 无进度影片 | 200 空列表或按契约口径（实现定稿时补，骨架占位） |
| E3-3 | POST 合法 body | 200；`data.updatedAt` ISO；再 GET 回读 == 写入值（读写往返幂等） |
| E3-4 | POST 越界 sceneIndex | 422；`fields` 含 field=sceneIndex/code=P0101；UI test-id = `errorTestSuffix(422,'sceneIndex')` |
| E3-5 | POST passNumber=0 / 101 | 422 字段级 P0102（同上断言形态） |
| E3-6 | POST stageId 非法 | 422 字段级 P0103 |
| E3-7 | POST weakCueIds 含片外 cue | 422 字段级 W0101 |
| E3-8 | 并发写冲突 | 409；`resolveSemantic(409)` = warning（**显式 YAML 声明，不走 fallback**——G3 断言）；UI test-id `alert--warning--409`。**渲染时机按组件规格 §9（0a2487e）**：自动恢复成功 = 静默（零 alert）、重试仍冲突 = surfaced 一次——机器兜底 = `tests/client` S5/S5b |
| E3-9 | POST weakCueIds 全量替换语义 | 写 [1,2,3] 再写 [2]，回读 == [2]（幂等全量替换，契约 notes 口径） |

## E4 `GET /media/{movieId}`（媒体分发）

| id | 条件 | 断言 |
| --- | --- | --- |
| E4-1 | `?kind=audio` 与缺省 | 200；`data.url` 非空、`data.expiresAt` ISO 且 > 当前时间 |
| E4-2 | Range 请求 | 206 分片语义（v1 server 实测具备，v2 继承断言） |
| E4-3 | 媒体不可用 | 503；`resolveSemantic(503)` = warning（显式声明）；trigger 口径 = 媒体缺失或签名 URL 过期，恢复后重试成功 |
| E4-4 | movieId 不存在 | 404 |

## 离线回归（架构必测，决策 v5/v6）

| id | 条件 | 断言 |
| --- | --- | --- |
| O1 | 断网（模拟） | 播放、字幕递进、薄弱句记录走本地事实源（AsyncStorage 形态 fixture），全功能可用，无任何网络依赖报错 |
| O2 | 断网 + 本地有 v1 数据 | v1 数据形态可读（progressStore 形态 + fixture 基准件），迁移映射按 `tests/fixtures/README.md` 口径差异表执行 |

## 迁移组 M（v1 → v2 数据可读可迁移，负向确认集组成项）

| id | 条件 | 断言 |
| --- | --- | --- |
| M1 | v1 AsyncStorage 进度数据载入 v2 | 场景进度/薄弱句完整读出，字段无损 |
| M2 | 场景序号基址映射 | v1 `index`（1 基）→ v2 `sceneIndex`（0 基）按 `index - 1` 映射（endpoints.md v2 notes 钉死），全 28 幕逐一断言。**两层分写不混层**：契约层（本组）验 0 基；UI 文案层验 1 基展示数字（"Scene 1–28"、数字条显示）——UI 文案断言归组件矩阵 / UI 回归，不在本节 |
| M3 | 迁移后继续学习 | 迁移数据可被 v2 写入路径正常更新（M1 读 + E3 写闭环） |

## 负向确认集（决策 v6 正式必测项）

| id | 断言 |
| --- | --- |
| N1 | optional 端点不存在：`POST /auth/login` 等账号端点返回 404/未部署（F=否 口径；F 终确认前标 pending） |
| N2 | 核心端点全部无鉴权（auth: none 逐一核对 endpoints.md） |
| N3 | 断网核心流程全可用（= O1 收口） |
| N4 | v1 数据可读可迁移（= M 组收口） |

## optional 组（冻结，不进分母）

401/403/E0101 及账号实体相关用例 → `tests/api-cases-optional.md`（F=是 启用时铺；F=否 按 qa/test-strategy.md §5 三处对账清单整节删除）。

## 三不变验收点（需求 7，纯客户端，随 @frontend state 暴露落地）

切视频/音频、上/下一场景切换后：`(currentTime, cueIndex, passNumber)` 深等于切换前——无端点消费（endpoints.md notes 确认），UI 回归清单执行，锚点 = 播放器组件暴露的 state。
