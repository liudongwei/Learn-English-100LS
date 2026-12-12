# 100LS v2 组件状态规格（design spec v1.6）

> 供 @frontend 一次成型建组件目录；供 @qa 断言状态覆盖。
> 依据：design/IA-v2.md（0a9763b）+ 16 条需求。色值一律引用 token 语义层（当前 semanticDark，D 项确认后仅换值）。
> test-id 遵循决策 v1：`{组件}--{语义档}[--错误码|--field-xxx]`。

## 通用状态（所有组件默认四态，缺一即视为未完成）

| 状态 | 视觉 | token 引用 |
| --- | --- | --- |
| normal | 默认 | semanticDark.surface / fg |
| loading | 骨架屏或 spinner，禁止布局跳动（占位保持最终尺寸） | neutral |
| empty | 图标 + 一句话 + 可选主操作，不显示 0 值 | neutral |
| error | 报错行 + 重试按钮 | semanticDark.error |
| disabled | opacity 50%（interaction.disabledOpacity），不另配灰 | interaction 层 |

---

## 1. 继续学习卡（需求 3）— 首页顶部

- **normal**：`Scene 2 · 04:19 继续` + 主按钮态（琥珀橙，D 项确认基准色）；整卡可点，点按 activeOpacity 0.8
- **loading**：两行骨架（标题行 + 按钮行），宽度与最终一致
- **empty（无进度）**：不显示此卡——回退到场景数字条；不显示"暂无进度"占位
- **error**：进度读取失败不阻塞首页——降级为"开始第 1 场"入口 + 细字提示，test-id `continue-card--error`，不弹全局报错
- 禁止：把断点时间与已刷遍数混排一行（需求 4）

## 2. 断点行（需求 4）

- 两组信息**视觉分区**：左"本遍位置 04:19 / Scene 2"，右"已刷 6/100"；中间分隔线（semanticDark.border）
- **empty**：该场景无断点 → 显示"未开始本遍"，已刷数仍显示
- loading：单行骨架；error：随继续学习卡降级，不单独报错
- test-id：`breakpoint-row--neutral`

## 3. 场景数字条（需求 2）— 状态最多的组件

四态（需求 2 原文定义，不可自行发挥）：

| 态 | 视觉 | token |
| --- | --- | --- |
| current | 橙底反白（基准色） | primary.bg + primary.fg |
| in-progress | 数字 + 绿点角标 | stage 层 green |
| done | 数字 + 勾 | success |
| upcoming | 变灰 | neutral.fg + disabledOpacity |

- 一次渲染 5 个数字，前后翻按钮 + 横向拖动；翻页时数字**不重排高度**（固定 44×44 点按区，≥32px 最小目标）
- **loading**：5 个灰色数字占位（不 spinner，保持可滚动感知）
- **empty**：不渲染（空状态整页接管，见组件 6）
- **error（进度数据取不到）**：数字全部按 upcoming 渲染 + 顶部一行"进度暂不可用"+ 重试，禁止整条消失
- test-id：`scene-strip--{current|progress|done|upcoming}`，当前场景额外 `scene-strip--current`

## 4. 薄弱句入口（需求 10）

- **normal**：带计数角标——**档位 = primary**（v6 原型角标用 accent/主色，非 warning；语义是"计数强调"不是"警告"）；≥1 条时可点。test-id `badge--primary`
- **empty（0 条）**：灰色、不可点（disabledOpacity），文案"薄弱句本空空如也"——**不显示 0 角标**
- **loading**：角标骨架圆点；**error**：入口保留但点击后显示错误态列表（`weak-list--error`），入口本身不报错
- 与底栏"薄弱句"tab 角标**同一数据源同一格式**，两处计数必须一致（@qa 断言项）
- **口径规则（v17）**：两处角标均 = **全影片总和**（`Object.values(store.weakCues).length`，与底栏同一 store 同一读法，实现 @ `110ce31`）；**角标口径必须等于其导航目标的展示口径**——角标回答"点进去会看到多少"（对应断言：角标值 == weak 页全部 `weak-item` 计数）。v6 原型的按片口径因 v2 薄弱句页改为全影片分组而不适用（页面 scope 变化，非原型错误）
- 实现缺口已闭合：底栏 `tabBarBadge` 已落地（`_layout.tsx`，`count > 0` 才渲染）；数据源失败时角标保留上次已知计数，不显示 0、不隐藏

## 5. "全部对白"抽屉（需求 13）

- 入口按钮：`全部对白（77 句）`——数字实时；**loading 时显示"全部对白"不带数**，禁止显示 0
- 抽屉打开：自动滚到当前句（smooth），当前句高亮（stage 层当前阶段色左边条）
- **empty**：0 句影片不出现该按钮；**error**：抽屉内错误行 + 重试，抽屉不自动关闭
- 点句跳转 = 行级 active 态；筛选"薄弱句"开关打开时空结果 → `对白列表--empty`（"本场景暂无薄弱句"）
- test-id：`dialog-drawer--neutral` / `dialog-row--{neutral|current|weak}`

## 6. 空状态首页（需求 12）— 整页态，优先级最高

- 结构：标题「100LS 电影精听跟读」→ 卡片「还没有导入影视作品」→ 三步说明（① 导入 ② 自动切分 ③ 从第 1 遍盲听开始）→ 橙主按钮「导入第一部影片」→ 次要文字链接「看看示例：《诺丁山》」
- **四态**：
  - empty（未导入）：如上
  - loading（切分中）：「正在切分场景…」+ 进度指示 + **取消**按钮
  - error（切分失败）：失败原因（semanticDark.error）+「重新切分」+「取消」
  - success：进入正常首页（数字条等）
- 底部导航在空状态**仍可见**（需求 16 原文）——空页面内容区要扣出 tabBar 高度 + 安全区
- test-id：`empty-home--{empty|loading|error}`

## 7. 播放页完成状态（需求 8）

- 未达标：`还差 X%（约 Y 句）达标`，neutral 灰字（源码 Player.tsx:555 口径）
- 达标：变橙可点（primary），点击 = 标记本遍完成
- loading：不显示百分比，占位"计算中…"；error：显示"进度计算失败"+ 重试，**不误显示达标**
- test-id：`pass-status--{neutral|success|error}`（达标用 success 档，橙色属 primary 语义由 token 决定）

## 8. 视频/音频切换（需求 7）

- 两态：视频/音频，当前态高亮（primary），**位置固定、按钮做大**（≥44pt 高）
- 切换瞬间保持 position/sentence/pass 三不变——@qa 断言：切换前后三项值 deep equal
- loading（首帧/缓冲）：按钮不消失，显示 spinner 内嵌；error（流取不到）：`media-switch--error` + 显示来源（local/lan）帮助排错

## 9. 进度写入冲突 409（已定稿：决策收口 2026-12-11，实现 @ 6572d09，QA 收口 @ 7f6bdcb）

**结论：自动恢复成功 = 静默；重试后仍冲突 = surfaced warning。** 理由：冲突是瞬时条件，重试成功意味着用户无感知拿到正确结果，闪 alert 是噪音；但静默只豁免"已恢复"，不豁免"未恢复"。三方已闭环：实现（client.ts silent-409）与 QA 断言（S5 零 alert / S5b 恰好一次）均按本节落地，22/22 绿于干净基线。

- **静默路径（retry 成功）**：不渲染任何 alert、不走 onError——用户视角与保存成功无异。@qa 的 S5 快照按此改：断言重试成功序列（POST 409 → GET → POST 200）期间 **零 alert 渲染**
- **surfaced 路径（重试后仍 409）**：warning 档 alert，语义色 `semantic.warning.*`（D 换值后与 primary 同色相但**路径不同**，断言查路径），文案「进度冲突，已拉取最新，请重试」+ 重试按钮，test-id `alert--warning--409`
- **loading**：写入期间不阻塞播放器操作，进度条保持可交互；禁止整页 loading
- **连带影响**：`onError(warning)` 只在重试失败时触发一次——@frontend 实现按此收口（saveProgress 自动恢复成功不再调 onError），@qa S5 断言改一行
- 409 的 semantic 档位（warning）在 errors.yaml 已定，本条只定**渲染时机**，不改档位

## 10. 导入三步流（需求 11/14，决策 v10 本地）— 影片库

入口 `library--import-flow`（由 `library--import-entry` 打开）。**步骤是数据轨子态，不是 `state` prop**——fixture 决定走到哪步，断言步骤锚点：

| 步骤 | 锚点 | 子态锚点 |
| --- | --- | --- |
| 1 媒资来源（本地/局域网切换） | `import-flow--step1` | `import-flow--step1-pick`（选文件/填地址） |
| 2 场景数据（内置 JSON / API JSON / SRT） | `import-flow--step2` | `import-flow--step2-pick` |
| 3 预览确认 | `import-flow--step3` | `import-flow--step3-confirm` |
| 取消（任意步可退） | `import-flow--cancel` | — |

- **loading（切分中）**：step3 确认后进入——「正在切分场景…」+ 可取消；**error（切分失败）**：失败原因（`semantic.error`）+「重新切分」回 step2，test-id 复用 `empty-home--error`（同一状态语义，不另造 id）
- **empty**：三步流无空态（入口即起点）；disabled：step2 未选数据源时 step3 确认按钮 `interaction.disabledOpacity`
- 三步完成写库后新片自动成为当前片（需求 14 口径）

## 11. 删除二次确认弹窗（需求 15，验收点）— 影片库

- 锚点 `delete-confirm--dialog`；**文案原文逐字**：「删除会同时删除该影片的进度和薄弱句」——**改写 = 缺陷**（@qa 逐字断言）
- 结构：标题「删除影片」+ 原文说明 + 取消（neutral）/ 删除（`semantic.error` 档按钮）双操作；点弹窗外/取消 = 关闭不删
- **loading**：删除执行中按钮 spinner、禁止重复点击；**error**：删除失败弹窗内错误行 + 保留弹窗可重试（`delete-confirm--error`），级联删除是数据层断言（进度/薄弱句行全删）
- 测试：`movie-item--{movieId}--delete` 打开 → dialog 断言 → 确认 → 数据层断言

## 12. 影片条目（列表行）+ 影片列表容器 — 影片库

- 锚点 `movie-item--{movieId}`（已实现 library.tsx:56；`--delete` 子锚点 :73）
- **normal**：标题（中/英）+ 来源标注（内置/本地导入，需求 15）+ 进度摘要 + 删除按钮 `movie-item--{movieId}--delete`
- 当前片高亮：`semantic.primary` 左边条（路径查色，不查色相）
- **列表容器态**（@frontend aca6901 落地，G6 随动补录）：
  - `movie-list--loading`：骨架行（保持行高，禁止布局跳动）
  - `movie-list--error`：整列表错误行 + `movie-list--error-retry` 重试——**只在数据源级失败时用**；单行数据异常不许升级为整列表 error（§12 原"单行错误不拖垮列表"约束不变）
  - empty：不渲染行，列表空态接管（无独立 testID，与 §6 空状态语义共用）
- **条目级 loading/error**（规格原 pending，@frontend 批次 2 已折叠）：条目内嵌骨架/错误行时锚点仍归 `movie-item--{movieId}` 下，不新造容器 id

## 13. 薄弱句整页（需求 10/13 独立 tab）— 薄弱句

- 布局锚点 `weak--root`；**按影片分组**：`weak-group--{movieId}`（多片就绪，v1 单片时也渲染一层组，保证结构稳定）
- **四态**（`weak-list--*` 组件层，矩阵引用）：
  - `weak-list--loading`：骨架卡片
  - `weak-list--empty`：引导语（**不放占位卡**，同"空态不放废卡"原则）
  - `weak-list--error`：错误行 + 重试
  - normal：条目 `weak-item--{cueId}`，按偷看次数排序
- **与首页入口（§4）双处同源**：角标计数 = 同一数据 fixture，断言相等且格式相同（§4 既定规则，整页落地后正式可测）
- 空态/报错不阻塞 tab 切换；底栏角标在 error 态显示上次已知计数（不显示 0、不隐藏角标）

## 14. 播放页（需求 5/6/7/8/13）— 布局层 id 登记（b4b0063 报后即录）

布局层（G7 第一层，只管存在性/结构，**禁追加状态后缀**）：

| 锚点 | 结构 | 关联组件层规格 |
| --- | --- | --- |
| `player--root` | 播放页根（全屏 push，导航隐藏） | — |
| `player--play-toggle` | 播放/暂停 | — |
| `player--prev-cue` / `player--next-cue` | 上/下句 | — |
| `player--progress` | 带句界刻度进度条（刻度=句起点，可点跳转） | 需求 5 |
| `player--chip-{subtitle|loop|speed}` | 横滑 chips 三枚；字幕 chip 前 3 遍按 `isSubtitleModeLocked` 置灰 | 需求 6，置灰 = `interaction.disabledOpacity` |
| `player--drawer-entry` | 「全部对白（N 句）」入口（N=0 不渲染此入口） | §5 |
| `player--{prev|next}-scene` | 上/下一场景（展示 1 基，走 `sceneIndexToDisplay`） | 需求 2 尾 |

- **组件层复用不新造**：`pass-status--{neutral|success|error}`（§7）、`media-switch--{video|audio}` + `media-switch--error`（§8）、`dialog-drawer--neutral` / `dialog-row--{neutral|current}`（§5）——@frontend 本次全部用预定义 id，核验通过（我拉 b4b0063 grep 逐一对过）
- **三不变按构造**：`switchMedia` 只动 mediaKind——@qa deep equal 断言结构上恒绿，仍保留断言防回归
- chips 锁定态断言：第 1–3 遍 subtitle chip `disabledOpacity`、第 4 遍起解锁（数据轨：fixture 遍数决定，非 prop）

## 15. 首页（真数据接线后，ce17a89）+ 基础三件套 id 登记

**布局层**（G7 第一层，新增两枚补录）：

| 锚点 | 说明 |
| --- | --- |
| `home--root` / `home--continue-card` / `home--breakpoint-row` / `home--weak-entry` | v1.2 已录 |
| `home--scene-info-row` | **补录**：五层之③，场景信息行（数字条上方） |
| `home--scene-strip` | **补录**：五层之④容器；四态子锚点归组件层 `scene-strip--*`（§3） |

**组件层（真数据态）**：
- `continue-card--{normal|loading|empty|error}`：normal 态含 stage 徽章（stage 由 passNumber 推导，纯函数 §14 既定）
- `breakpoint-row--neutral`：真数据下两组信息（本遍位置 / 已刷遍数）分开展示断言可测
- **`badge--{tier}`（基础三件套之一，Badge 组件）**：`badge--primary` / `badge--warning` / `badge--error` / `badge--neutral`——**⚠️ @frontend ce17a89 首页角标用了 `badge--warning`，与 §4 裁定的 `badge--primary` 不符**：角标语义是"计数强调"（v6 原型 accent 色），不是"警告"。D 换值后 primary=琥珀橙、warning=琥珀黄会同色相但路径不同（v8），路径错了断言就错——请改 `tier="primary"` 一处。
- `alert--{tier}[--{code}|--field-xxx]` / `toast--{tier}[--{code}]`：基础三件套之二三，id 由组件 props 派生（Alert/Toast.tsx 实测已按决策 v1 格式实现，登记入册）

---

## 交付衔接

- @frontend：以上按目录建组件，每组件文件头引用本规格编号；状态 props 统一 `state?: 'loading'|'empty'|'error'`，缺省 normal。
- @qa：状态覆盖矩阵 = 本表每组件 × 所列状态，空态/报错态必测；四态视觉断言按 token 名。
- 规格变更走 PR 到 `design/component-states.md`，不口头改。
