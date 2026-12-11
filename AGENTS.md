# Learn-English-100LS — 项目规则与多 Agent 协作规范

本仓库是 **Learn-English-100LS**（100LS 电影英语学习 App），采用 Monorepo 结构并配置了专业分工的多 Agent 协作体系。

## 1. 仓库结构与技术栈

- `design/tokens/100ls-design-tokens.json`：设计系统单一事实源（v0.2，RN 形态，无 CSS 变量，含 `semantic`/`semanticDark`/`stage`/`interaction` 等）。
- `mobile/`：跨平台移动 App（Expo SDK 58 / React Native 0.88 / React 19 / TypeScript 6，具体规范另见 `mobile/AGENTS.md`）。
- `server/`：本地/局域网媒体流 HTTP 服务与字幕切分/AI 增强 CLI（Node.js ESM / Fastify 5 / TypeScript 5.7）。
- `.github/workflows/build-ios-unsigned.yml`：GitHub Actions macOS 无签名 iOS IPA 构建流水线。
- `.agents/agents/`：本项目专属的 5 个角色 Agent 定义。
- `.agents/skills/100ls-multi-agent-workflow/`：多 Agent 协同编排工作流 Skill。

## 2. 专属多 Agent 角色与目录所有权

在多 Agent 模式下，主会话（Coordinator）负责拆解任务、调度子 Agent、协调接口契约与汇总交付。为避免并行修改冲突，严格遵守各角色的目录所有权：

| Agent 名称 (`TypeName`) | 角色 | 负责目录 / 产出 | 关键职责 |
| :--- | :--- | :--- | :--- |
| `product-manager` | 产品经理 | `docs/prd/`、`docs/specs/` | 需求拆解、100LS 教学法把关、PRD 与验收标准（Given-When-Then） |
| `ui-ux-designer` | UI/UX 设计师 | `design/tokens/`、`docs/design/` | RN 交互规范、暗色/双主题视觉、Design Tokens 演进与走查 |
| `frontend-engineer` | 前端/移动端开发 | `mobile/` | Expo/RN 页面与组件、双引擎播放、本地存储、落地主题与 Lint/TSC |
| `backend-engineer` | 后端/数据管线开发 | `server/`、`docs/api/` | Fastify 流媒体与 API、SRT 解析、场景切分、AI 增强与数据契约 |
| `qa-engineer` | 测试/质量工程师 | `**/__tests__/`、`*.test.ts`、`docs/qa/` | 自动化测试、跨端契约核对、静态检查、边界回归与验收报告 |

## 3. 跨角色协作铁律

1. **共享契约优先对齐**：`server/src/types.ts` 与 `mobile/src/types/ls100.ts` 中的 `Movie100LSData` / `MovieScene` / `SubtitleCue` / `KeyExpression` 必须保持强一致；涉及契约变更时，先由 PM/后端明确 Schema，再由前端消费，最后由 QA 校验。
2. **并行防冲突**：并行委派多个写代码 Agent 时，按目录所有权严格隔离写入范围（例如 `frontend-engineer` 仅改 `mobile/`，`backend-engineer` 仅改 `server/`）；若多个 Agent 需要改同一区域，使用串行交接或隔离工作区（`Workspace: "share"`）。
3. **完成门禁（Definition of Done）**：
   - `mobile/` 变更必须通过 `npx tsc --noEmit` 与 `npx expo lint`。
   - `server/` 变更必须通过 `npx tsc --noEmit`。
   - 任何新功能交付前，需由 `qa-engineer` 对照验收标准输出测试与验收结论。
4. **合规与安全**：严禁提交受版权保护的音视频/原始 SRT 文件、`.env` 密钥或 `mobile/ios/`、`mobile/android/` 自动生成目录。

## 4. 触发多 Agent 协作

当用户提出新功能开发、跨端改动、方案评审、重构或明确要求「用多 Agent 开发 / 走完整研发流程」时，优先激活 `100ls-multi-agent-workflow` Skill，通过 `invoke_subagent` 按阶段调度上述角色 Agent 协同完成。
