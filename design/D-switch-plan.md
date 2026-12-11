# D 项执行预案：色板基准切换映射表（v6 原型 → token 语义层）

> 状态：**预案，未执行**。等 @user 确认 D（以 v6 原型色板为品牌基准）后，本表即为一次性换值的机械清单——
> 执行 = 按本表改 `design/tokens/100ls-design-tokens.json` 的 semanticDark 组值 + primary 定义，一个 commit，@frontend 重跑生成器。
> **结构、四档命名、stage/interaction/apiStatusToSemantic 层全部不动** → @qa 断言（按名不按值）零改动、组件代码零改动（只换生成产物值）。

## 依据

- v6 原型 `client/src/theme.css`（Muse 原型 v6，2026-12-11 打包，dark-only，color-scheme: dark）
- v1 移动端 `mobile/src/components/*.tsx` 硬编码值（现行 token semanticDark 的来源）

## 换值映射（semanticDark 组）

| token 路径 | 现行值（v1 移动端来源） | 新值（v6 原型来源） | 说明 |
| --- | --- | --- | --- |
| `primitive.dark.950` | `#0b0d14` | `#070b16` | 页面底色 `--bg` |
| `primitive.dark.900` | `#131722` | `#131a2e` | 卡片面 `--surface` |
| `primitive.dark.850` | `#171c28` | `#1a2340` | 抬升面 `--surface-2` |
| `primitive.dark.800` | `#1f2937` | `#1a2340`（同上，原型无第三档） | 需确认：两档合并或保留 `#1f2937` 作中性描边面 |
| `primitive.blue.500`（作 primary.bg） | `#3b82f6` | — | **primary 整体改琥珀橙，见下** |
| `semanticDark.primary.bg` | 蓝 `#3b82f6` | **`#f59e0b`**（`--accent`） | 主按钮 / 选中态 / 当前场景数字 |
| `semanticDark.primary.fg` | `#ffffff` | **`#1a1206`**（`--on-accent`） | 橙底深字，原型已定 |
| `semanticDark.primary.border` | 蓝 `#2563eb` | `#d97706`（amber.600，压暗一档做描边） | 原型无对应值，按惯例派生 |
| `semanticDark.success.fg` | `#6ee7b7` | `#10b981`（`--green`，原型语义） | 原型绿只有一档 |
| `semanticDark.success.bg` | `#052e16` | `#0a1f18`（原型实测，见 grep） | |
| `semanticDark.error.*` | v1 红系 | **维持不变** | 原型未定义错误红，沿用现行值 |
| `semanticDark.neutral.fg` | `#9ca3af` | `#8b94ad`（`--dim`） | |
| `semanticDark.neutral.bg` | `#1f2937` | `#131a2e`（`--surface`） | |
| `semanticDark.neutral.border` | `#374151` | `#232c47`（`--border`） | |
| `semanticDark.surface.base/raised/overlay` | v1 dark 系 | `#070b16` / `#131a2e` / `#1a2340` | 三档一一对应 `--bg/--surface/--surface-2` |
| `font.family.sans` | System | 追加 `"PingFang SC"` 等 | 原型字体栈：system-ui + PingFang SC + Hiragino + Microsoft YaHei |
| `radius.md` | `8` | `14`（原型 `--radius: 14px`） | RN 数值型，全项目圆角基调变化 |

## 不动的部分（执行后仍有效）

- 四档命名 `success/warning/error/neutral` + `primary` 键名
- `stage.*` 五键（stage 色源自 v1 规则函数，与品牌主色正交；橙色系 stage.shadowing 与新 primary 同为琥珀，属有意同源——100LS 主色即"进行中"色）
- `interaction.*` 全部（focusRing 引用 primary.bg → 自动跟随变琥珀，无需改）
- `apiStatusToSemantic` 表、`semantic`（light）组
- @qa 断言、@frontend 组件代码、test-id 规则

## 执行步骤（D 确认当天，预计 30 分钟）

1. 按上表 patch `design/tokens/100ls-design-tokens.json`（`_note` 标注 v6 基准 + 日期）
2. commit + push，群里 @frontend @qa 报新 commit
3. @frontend 重跑生成器 → `mobile/src/theme/tokens.ts` 提交
4. @frontend 抽查三处：主按钮、选中 tab、当前场景数字条——确认为琥珀橙
5. @qa 断言回归跑一遍（应零改动全绿；若红 = 有组件硬编码了旧蓝，正是门禁要抓的）

## 遗留确认项（D 答复时请 @user 顺带定）

1. `primitive.dark.800` 与 `850` 是否合并（原型只有两档面）——我倾向合并，减少面层级。
2. 错误红原型未给，沿用 v1 红系是否接受（不接受则给一个红）。
3. 圆角 14px 为原型基调，比现行 8px 大一圈，全项目观感会变——确认按原型走。
