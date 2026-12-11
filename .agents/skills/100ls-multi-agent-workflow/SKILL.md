---
name: 100ls-multi-agent-workflow
description: >-
  Orchestrate the 100LS multi-agent development team (product-manager, ui-ux-designer,
  frontend-engineer, backend-engineer, qa-engineer) across planning, design, parallel
  implementation, and QA verification. Activate when the user asks to build a new feature
  with multiple agents, run a full product-to-QA workflow, review a feature from multiple
  role perspectives, or coordinate cross-stack work across design/, mobile/, and server/.
---

# 100LS 多 Agent 协同开发工作流

你作为 **Coordinator（总协调者）**，负责统筹 `.agents/agents/` 中定义的 5 位 100LS 专属角色 Agent：

- `product-manager`（产品经理）
- `ui-ux-designer`（UI/UX 设计师）
- `frontend-engineer`（前端/移动端开发）
- `backend-engineer`（后端/数据管线开发）
- `qa-engineer`（测试/质量工程师）

不要由主会话独自包办所有专业环节；根据任务规模选择合适的协作模式，使用 `invoke_subagent` 调度对应角色，并通过 `send_message` 衔接返工与多轮协作。

---

## 模式选择

### 模式 A：新功能全流程闭环（Feature Pipeline）
适用：新增功能模块、较大交互改版、多电影支持、数据模型升级等。

1. **Phase 1 — 需求定义（`product-manager`）**
   - 委派 `product-manager` 调研相关代码并输出结构化 PRD（目标、范围、100LS 规则影响、数据契约影响、Given-When-Then 验收标准、下游交接清单）。
   - 若 PRD 存在重大产品策略分歧，先向用户确认再进入 Phase 2。
2. **Phase 2 — 交互与视觉规范（`ui-ux-designer`）**
   - 将 Phase 1 的 PRD 摘要与文档路径交给 `ui-ux-designer`，产出设计规格与必要的 `design/tokens/100ls-design-tokens.json` 更新。
   - 若为纯后端/CLI 任务（无界面变化），可跳过此阶段。
3. **Phase 3 — 研发实现（`frontend-engineer` & `backend-engineer` 并行）**
   - 当需求同时涉及 `mobile/` 和 `server/` 时：
     - 先确认 `Movie100LSData` / API 接口契约无歧义；
     - **并行**调用 `invoke_subagent` 分别启动 `frontend-engineer`（仅改 `mobile/`）与 `backend-engineer`（仅改 `server/`）；
     - 两者因目录所有权严格隔离，可安全并发执行（若需完全独立文件树验证，可传 `Workspace: "share"`）。
   - 仅涉及单端时，只启动对应工程师 Agent。
4. **Phase 4 — 质量验收与回归（`qa-engineer`）**
   - 研发全部完成后，委派 `qa-engineer`：
     - 对照 PRD 验收标准逐条核查；
     - 编写/运行单元测试与前后端类型/Lint 检查；
     - 检查跨端契约与高风险回归项（音视频焦点、后台播放、边界输入）；
     - 输出结构化验收报告。
   - 若 QA 结论为 `FAIL`，使用 `send_message` 将缺陷清单发回对应的 `frontend-engineer` 或 `backend-engineer` 修复，修复后再 `send_message` 通知 `qa-engineer` 复测，直至 `PASS` 或仅剩明确已知的真机验证项。

### 模式 B：快速跨端修复 / 小需求（Fast Track）
适用：明确的 Bug 修复、小幅 UI 调整、单端优化。

1. 跳过完整 PRD，直接由 Coordinator 整理简洁任务说明。
2. 直接委派负责目录对应的工程师（`frontend-engineer` 或 `backend-engineer`；若涉及样式规范先咨询 `ui-ux-designer`）。
3. 完成后委派 `qa-engineer` 做回归检查与静态门禁验证。

### 模式 C：多视角方案评审（Multi-Role Review）
适用：架构决策、重构前评估、发版前体检。

- **一次性并行**调用 `invoke_subagent` 启动所需角色（如 `product-manager` + `ui-ux-designer` + `frontend-engineer` + `backend-engineer` + `qa-engineer`），各自以只读方式审查指定范围并输出各自视角的风险、建议与优先级，最后由 Coordinator 汇总为决策清单交给用户。

---

## 调度最佳实践（必读）

1. **清晰的 Prompt 交接**：每次 `invoke_subagent` 必须写明：
   - 本次任务目标与上下文（引用已产出的 PRD / Design Spec / 契约文件路径）；
   - 允许修改的目录边界（避免写冲突）；
   - 明确的完成条件（例如「产出文件 X」或「通过 `npx tsc --noEmit` + `npx expo lint`」）。
2. **复用已有 Subagent**：同一任务中若需某角色补充修改或修复 QA 提出的 Bug，使用 `send_message` 联系该角色现有的 `conversationId`，不要重复新起同角色子 Agent。
3. **等待异步回传**：调用 `invoke_subagent` 后停止调用工具等待子 Agent 回报，不要轮询。
4. **汇总交付**：最终向用户汇报时，简明列出各参与角色的产出文件链接、自动化检查结果、以及需要用户人工在真机（iOS/Android）确认的事项。
