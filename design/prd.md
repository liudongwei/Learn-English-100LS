# 100LS v2 PRD v0.2

> 状态：v0.2（回填版，@ui-designer 复审通过）。D 项（品牌色板基准）与 F 项（跨设备同步）留空待 @user 终确认，确认后升终稿。
> 基准纪律：本文件为规格源头，修订走 commit；引用本文"§N"以本文件 commit 为准（决策 v6/v7）。

## 1. 产品定义

电影 100 遍精听学习法。v1 样本《诺丁山》（28 幕 / 1803 cue），遍数递进字幕模式：
第 1 遍盲听摸底 → 第 2 遍中字校对 → 第 3 遍英字攻坚 → 第 4–20 遍盲听跟读（卡壳可"偷看字幕"记入薄弱句）→ 第 21 遍起脱敏内化。

## 2. 信息架构（依据 `design/IA-v2.md` @ 0a9763b）

- **底部四栏**：首页 / 影片库 / 薄弱句 / 我的；播放页全屏 push，返回恢复原栏目。
- **首页**（自上而下）：继续学习 → 断点行（需求 4："本遍位置 vs 已刷遍数"分开展示）→ 场景数字条（四态：当前 primary 底 / 进行中绿点 / 已完成勾 / 未开始灰）→ 场景信息行 → 薄弱句入口。
- **三 tab 内容**（非首页 tab 不止名字）：
  - 影片库：切换 / 删除 / 导入，来源标注，删除二次确认（文案原文："删除会同时删除该影片的进度和薄弱句"——需求 15，验收点，不得改写）；
  - 薄弱句：独立整页 + 角标 + 按影片隔离；
  - 我的：统计 + 媒资 / 校准入口。
- **三态首页**（需求 12）：空状态 / 切分中 / 失败三态替换首页整个 L1，引用 `design/component-states.md` 组件 6（单一来源，不复制内容）。
- **播放页**（push 全屏）：常用层 = 播放/暂停 + 上下句 + 带句界刻度进度条；字幕 / 循环 / 语速收进横滑 chips；对白按需底部抽屉（"全部对白（N 句）"入口，自动滚到当前句）；完成度透明化文案"还差 X%（约 Y 句）"（阈值 85%，`PASS_COVERAGE_GOAL`）。
  - **视频/音频切换**（需求 7）：切换后 `(currentTime, cueIndex, passNumber)` 三不变，deep equal 断言（纯客户端行为，无端点消费）；
  - **上/下一场景切换**（需求 2 尾）。
- **L3 抽屉/弹窗层**（需求 11/14，onboarding 第一路径）：
  - 导入三步：媒资来源 → 场景数据 → 预览确认（决策 v10：纯本地 AsyncStorage，纳入核心组用例、离线可跑）；
  - 媒资 / 校准两步。
- 达标后变 primary 色可点（D 确认后为琥珀橙）。

## 3. 组件状态规格（依据 `design/component-states.md`，含 v1.1 §9）

8 组件 × loading / empty / error / disabled，`state?: 'loading'|'empty'|'error'` 签名锁死，两条禁止项（数字条报错不整条消失、继续学习卡空态不放占位卡），loading 不布局跳动，角标双处同源同格式。409 渲染时机（§9）：自动恢复成功 = 静默零 alert；重试后仍冲突 = surfaced warning（`alert--warning--409`）；写入期间禁止整页 loading。

## 4. API 规范链（单一来源）

- 端点契约：`server/api-spec/endpoints.md` @ 9ca7877（5 端点，载荷定死，时间 ISO 8601）；
- 错误码：`server/api-spec/errors.yaml` @ 55f2f36（schema 冻结，422 字段级、409/503 显式 warning，401/403/E0101 标 optional 随 F 终确认一次删除）；
- 生成物：`mobile/src/api/errors.ts` @ 5527c62（单一来源链条：YAML → 生成器 → TS 产物 → 三方核验）；
- 架构：本地优先 + 可选鉴权（决策 v5），AsyncStorage 为本地事实源，云同步仅镜像层；
- sceneIndex 基数：v1 fixture 1 基 / v2 契约 0 基，映射由 @developer-ai 内容包定死、显示层单一 helper 转换（qa 基准件口径差异表）。

## 5. 平台与主题

App（Expo SDK 58 / RN 0.88 / React 19 / EAS）；暗色默认（`semanticDark`，决策 v4）；32px 最小点按目标；设备/系统下限 **待 @user 补（E 项）**。

## 6. 范围

无账号、无云同步（原型口径，**F 待 @user 终确认**）；v1 数据形态（AsyncStorage Scene/Cue/WeakCue）为本地事实源，v2 可读可迁移（M2 迁移用例）；导入流程纯本地（决策 v10）。

## 7. 质量与门禁

唯一门禁口径 = `qa/test-strategy.md` §1/§5（G1–G6：字面值禁入 / primitive 直引 / resolveSemantic 公式 / focusRing / 版本一致性 / 基准件变更触发起因检查 + 负向确认集 + 组件 × 状态矩阵 + 离线回归 + v1 fixture 迁移）；合入门禁 = 核心组回归全绿（a_plan → main 走 PR，决策 v7）；纯函数验收 = `ls100Rules` 单测全绿（39/39 已达成，决策 v9）。

## 8. 决策附录

v1–v11 全文见群决策记录（v1 语义色四档 / test-id 格式 / 错误码单一来源 / v2 暗色默认 + stage.color 迁出 / v5 本地优先 + 可选鉴权 / v6 F 原型口径 + zip gitignore / v7 a_plan 分支纪律 / v8 断言查路径不查色相 / v9 G5 G6 / v10 导入本地 / v11 409 渲染时机）。

## 9. 留空项

- **D 品牌色板基准**：v6 原型色板（暗底 `#070b16` + 琥珀橙 `#f59e0b`）vs 现有 token —— 待 @user 确认；换值清单见 `design/D-switch-plan.md`（token 换值 + focusRing 动态解析 + 双生成器重跑 + 断言零改动）；
- **E 设备/系统下限**：待 @user 补；
- **F 跨设备同步**：待 @user 终确认（否 → optional 层一次删除执行清单，@qa 三处一致性核对收口）。
