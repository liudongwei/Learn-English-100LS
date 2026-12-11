# Learn-English-100LS Phase 1 QA 验收报告（`P1-QA-01`）

> **验收日期**：2026-12-11  
> **测试分支**：`b_plan`  
> **负责角色**：测试 / 质量保证工程师（`qa-engineer`）  
> **验收依据**：
> - PRD 与验收标准：[prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md)（v1.1，第五节 `AC-01/02/03/05/06/07/08/13/16`）
> - UI/UX 规格与 Token：[phase1-ui-spec.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/phase1-ui-spec.md)、[100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json)（v0.3）
> - 服务端 API 契约：[ls100-api-contract.md](file:///d:/Datas/AI_wwwroot/100LS/docs/api/ls100-api-contract.md)（v1.1）

---

## 1. 总体结论

**总体判定：`PASS`（无 P0 / P1 阻塞缺陷，批准 Phase 1 交付并进入 Phase 2）**

- 前后端全部 5 项静态类型、ESLint 与自动化测试门禁 **100% 通过（退出码均为 `0`）**，共落地 **32 条自动化测试（服务端 19 条 + 移动端与跨端契约 13 条）**，零新增重型测试框架依赖。
- 已新建 GitHub Actions PR / Push 质量门禁工作流 [.github/workflows/ci.yml](file:///d:/Datas/AI_wwwroot/100LS/.github/workflows/ci.yml)，自动覆盖 `main`、`b_plan` 及所有 Pull Request。
- Phase 1 全部目标验收标准（`AC-01 / 02 / 03 / 05 / 06 / 07 / 08 / 13 / 16`）均通过自动化验证或源码链路审计；新版双端 `notting-hill.100ls.json` 字节完全一致（`358,863 B`，1784 句 / 29 场景），**`en` 字段 0 中文污染、`zh` 字段 0 缺失**；全站 UI 组件 **0 硬编码色值**。
- 涉及 iOS/Android 硬件解码器、锁屏后台连播与物理返回键的运行时体验项已整理为第 7 节真机必测清单，建议发包前完成实机勾验。

---

## 2. 本次 QA 新增测试与 CI 资产清单

| 资产路径 | 职责与技术选型 |
| :--- | :--- |
| [server/\_\_tests\_\_/srtParser.test.ts](file:///d:/Datas/AI_wwwroot/100LS/server/__tests__/srtParser.test.ts) | `node:test` + `tsx --test`：覆盖 UTF-8 BOM、CRLF、含空格空行、`{\pos}`/`{\move}`/`{\p1}` 特效与字幕组广告过滤、纯中文注释防污染与 `allowChineseOnly: true`、`<br>`/`\N` 换行与实体解码、同行中英双向粘连拆分、歌词 `♪`、非法时间戳清洗、`mergeChineseCues` 多句聚合与 `±500ms` 偏移回退 |
| [server/\_\_tests\_\_/sceneSplitter.test.ts](file:///d:/Datas/AI_wwwroot/100LS/server/__tests__/sceneSplitter.test.ts) | `node:test` + `tsx --test`：覆盖空数组、确定性连续切分覆盖全量字幕、非法 `targetScenes`（`0`/负数/`NaN`/小数/无穷）与 `minSceneSec > maxSceneSec` 范围异常校验 |
| [server/\_\_tests\_\_/server.test.ts](file:///d:/Datas/AI_wwwroot/100LS/server/__tests__/server.test.ts) | `buildServer({ logger: false })` + `app.inject()`：实测 `/health` 无 `mediaDir` 泄露且返回 `capabilities`、CORS（无 Origin / 局域网放行 / 公网恶意 Origin 拦截）、`/media/*` HTTP Range `206`、非媒体扩展名/dotfiles/目录列表/路径穿越返回 `403 MEDIA_FORBIDDEN`（或 404 不泄漏）、`/api/movies/:movieId`（`200/400/404/500`）、`parsePort('')` 与 `resolveSafeDir('', 'media')` |
| [mobile/\_\_tests\_\_/ls100Rules.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/ls100Rules.test.ts) | Node 22 原生 `--experimental-strip-types --test`：覆盖 6 阶段映射（`0/1/2/3/19/20/99/100/101`，确认 `mastered` 无「第 101 遍」）、1–3 遍字幕锁、`findActiveCueIndex`（空数组/负索引/越界/静音间隙/嵌套重叠回扫）、秒桶压缩还原与 `canCompleteWatch` 防刷（快进末句 `false`、`isSimMode` 恒 `false`、`<5s` 短场景兜底、`>=100` 恒 `false`）、`getCheckInGap` 与 `computeOverallProgress(0, 0)` 防 `NaN` |
| [mobile/\_\_tests\_\_/contract.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/contract.test.ts) | 跨端契约守护：递归校验 [100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json) v0.3 零断链引用并与 [tokens.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/theme/tokens.ts) 强一致；校验双端 `notting-hill.100ls.json` 字节完全一致、`en` 0 中文、`zh` 0 缺失、无未剥离标签/广告、场景索引严格连续 |
| [mobile/\_\_tests\_\_/ts-resolve-hook.mjs](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/ts-resolve-hook.mjs) | 零依赖 Node 22 `module.registerHooks` 解析器，使移动端测试在保持无后缀 TS 导入（兼容 `tsc` 与 `expo lint`）的同时，在 Windows 与 Linux Node 22 下零跨目录依赖直跑 |
| [ci.yml](file:///d:/Datas/AI_wwwroot/100LS/.github/workflows/ci.yml) | PR 与 `push`（`main`、`b_plan`）质量门禁：`server` & `mobile` 并行执行 `npm ci`、`tsc --noEmit`、`EXPO_NO_TELEMETRY=1 npx expo lint` 与 `npm test`，权限收敛为 `contents: read` 并配置 `concurrency` |

---

## 3. 自动化检查实测结果表

> 实测环境：Windows PowerShell 5.1，Node.js `v22.21.1`，分支 `b_plan`。所有命令均实际运行并核验退出码。

| 检查项 | 目录 | 实际执行命令 | 退出码 | 状态 | 关键输出摘要 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| Server 类型检查 | `server/` | `npx tsc --noEmit` | `0` | **PASS** | 0 errors / 0 warnings |
| Server 单测与接口测试 | `server/` | `npm test` | `0` | **PASS** | 5 suites / **19 tests pass, 0 fail**（耗时 676ms） |
| Mobile 类型检查 | `mobile/` | `npx tsc --noEmit` | `0` | **PASS** | 含 `mobile/__tests__/*.test.ts` 全量 `strict: true` 校验，0 errors |
| Mobile Expo Lint | `mobile/` | `$env:EXPO_NO_TELEMETRY='1'; npx expo lint` | `0` | **PASS** | 含新增组件与 `__tests__/`，0 errors / 0 warnings |
| Mobile 单测与契约测试 | `mobile/` | `npm test` | `0` | **PASS** | 5 suites / **13 tests pass, 0 fail**（耗时 148ms） |
| 全站硬编码色值扫描 | `mobile/` | Node 正则扫描 `App.tsx`、`src/components/**`、`src/utils/**` | `0` | **PASS** | 命中 **0 处** 裸十六进制或 `rgba()` 色值 |

---

## 4. Phase 1 需求验收矩阵（Given-When-Then）

| 编号 | 验收主题 | 状态 | 核验依据与源码/测试证据 |
| :---: | :--- | :---: | :--- |
| **AC-01** | **1–3 遍字幕锁定** | **PASS** | [ls100Rules.ts:36-46](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/utils/ls100Rules.ts#L36-L46) 仅锁定第 1–3 遍（推荐 `none`/`zh`/`en`），由 `ls100Rules.test.ts` 断言验证；[PlayerScreen.tsx:696-704,1082,1294-1337](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L1294-L1337) 锁定芯片采用 `visualDisabled` + `lock-closed` 图标，点击不切换并弹 Toast 指引至「我的 → 媒资/校准」；第 1–3 遍隐藏「偷看字幕」按钮。 |
| **AC-02** | **第 4 遍起偷看防全局剧透** | **PASS** | [PlayerScreen.tsx:644-694,773-776,1082-1193,1854-1860](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L644-L694) 偷看仅切换 `stageEffectiveSubMode` 解锁当前 `subStage` 4 秒并带底部 2pt 倒计时条，`DialogueDrawer` 接收原始 `subtitleMode` 绝不剧透整张列表；同步记入薄弱句并按首次/重复弹出对应 Toast，复读当前薄弱句时不重复累加 `peekCount`。 |
| **AC-03** | **第 100 遍达成终态** | **PASS** | [ls100Rules.ts:23-57,103-108](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/utils/ls100Rules.ts#L23-L57) 在 `completed >= 100` 返回 `stageId: 'mastered'`、`isMastered: true`（单测覆盖 `99/100/101` 无「101 遍」文案）；[ScenePager.tsx:110-115,163-180](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/ScenePager.tsx#L110-L115)、[SceneListScreen.tsx:260-261](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/SceneListScreen.tsx#L260-L261) 与 [PlayerScreen.tsx:1815-1816](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L1815-L1816) 统一呈现金色 `Mastered` 终态，不再出现 `+1` 或「第 101 遍」。 |
| **AC-05** | **视频/音频无缝切换共享进度** | **PASS** | [PlayerScreen.tsx:308-315,590-600](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L590-L600) 切换模式时暂停当前引擎、保存 `currentMsRef.current` 并传入新引擎 `modeAnchorMs`，保留覆盖率与当前句；[MediaEngines.tsx:74-112,339-395](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaEngines.tsx#L74-L112) 使用 `pendingSeekRef` + `awaitingSeekTargetRef` 防止异步 seek 漂移，且双端播放器焦点已隔离（见第 5 节）。 |
| **AC-06** | **播完策略与打卡留页** | **PASS** | [PlayerScreen.tsx:515-542](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L515-L542) 实现 `pause`/`loop`/`next` 3 档播完策略；[PlayerScreen.tsx:736-771](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L736-L771) 与 [App.tsx:285-301](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L285-L301) 打卡后留页递增遍数、重置本遍秒桶与断点、按新遍数切换推荐字幕模式并弹 Toast 庆祝（真机锁屏后台播完连播纳入第 7 节验证）。 |
| **AC-07** | **严禁拖动/点末句绕过防刷** | **PASS** | 已彻底移除旧版 `\|\| currentMs >= scene.endMs - 1000` 旁路；[PlayerScreen.tsx:443-451](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L443-L451) 仅在 `isPlayingRef.current === true` 期间写秒桶，[SeekBar.tsx:59-90](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/SeekBar.tsx#L59-L90) 与 [DialogueDrawer.tsx:200-205](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/DialogueDrawer.tsx#L200-L205) 跳播均不计覆盖；底部栏透明展示「还差 X%（约 Y 句）达标」；`ls100Rules.test.ts` 已断言快进至末句 2 秒覆盖率 `1%` 时打卡拒绝。 |
| **AC-08** | **断点续播覆盖率累计 & 演示模式禁刷** | **PASS** | [PlayerScreen.tsx:173-197,359-380](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L359-L380) 与 [progressStore.ts:74-77,124-131](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/storage/progressStore.ts#L124-L131) 持久化压缩秒区间并在重进场景还原累计；[ls100Rules.ts:255](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/utils/ls100Rules.ts#L255) 与 [PlayerScreen.tsx:738-741](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L738-L741) 强制 `isSimMode` 禁刷真实遍数并提示导入媒资（已由单测断言）。 |
| **AC-13** | **后端安全白名单 & iOS 路径稳定性** | **PASS** | **Phase 1 后端范围 100% PASS**：[server.ts:18-25,141-199,246-283](file:///d:/Datas/AI_wwwroot/100LS/server/src/server.ts#L141-L199) 实施白名单后缀、dotfiles 拒绝、目录禁止、路径穿越与 symlink `realpath` 校验，并经 `server.test.ts` 实测通过；`/health` 移除 `mediaDir` 泄露；[cli.ts](file:///d:/Datas/AI_wwwroot/100LS/server/src/cli.ts) 与 [convert-to-ios-mp4.ps1](file:///d:/Datas/AI_wwwroot/100LS/server/scripts/convert-to-ios-mp4.ps1) 已清除个人本机绝对路径。<br>*注：iOS 相对路径存储按 PRD 路线图归属 Phase 2（`P2-FE-01`），Phase 1 保留现有失效清理降级保护。* |
| **AC-16** | **工程门禁、无硬编码、热区 ≥44pt、Android 返回键与无障碍** | **PASS** | 5 项自动化门禁全绿 + CI 已配置；0 硬编码色值；全站统一采用 [AppPressable.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/ui/AppPressable.tsx) 自动补齐 `≥44×44pt` 热区（`SeekBar` `36+12=48pt`，主播放键 `64pt`，底栏 Tab `52pt`）；[App.tsx:184-206](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L184-L206) 注册 `BackHandler` 分级拦截，播放页按返回退回原 Tab 不直退 App；375×667 小屏紧凑适配到位；无障碍属性完整（`accessibilityLabel`/`accessibilityRole`/`accessibilityState`/`accessibilityViewIsModal`/`accessibilityLiveRegion`）。 |

---

## 5. 高风险专项审计结果

1. **播放器回调抖动与持久化容错（体检 P0 债闭环）**：
   - [PlayerScreen.tsx:203-216,437-555](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L437-L555) 已将 `currentMs / isPlaying / loopCue / pauseSec / shadowCountdown / sceneEndAction` 等高频态收敛至 `ref`，`handleTimeTick` 引用稳定，且 [MediaEngines.tsx:62-72,275-285](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaEngines.tsx#L62-L72) 内部回调也已 `ref` 化，彻底消除原生监听反复解绑。
   - [progressStore.ts:30-104](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/storage/progressStore.ts#L30-L104) 与 [App.tsx:122-155](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L122-L155) 已补齐 `safeJsonParse`、`getItem().catch()`、字段范围清洗及 `loadPersistedState().catch()` 降级与 `hydrated` 加载态，杜绝损坏存储启动崩溃与 0% 闪烁。
   - [MediaSetupModal.tsx:51-59](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaSetupModal.tsx#L51-L59) 采用条件挂载 `<MediaSetupForm />`，每次打开从最新 `config` 初始化 `lanVideoUrl`/`lanAudioUrl`，彻底修复旧版陈旧状态清空局域网 URL 的 Bug，并补齐 `http(s)://` 协议校验与全局校准二次确认。
2. **Android 音频焦点与 iOS 后台恢复**：
   - [audioSession.ts:27-44](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/utils/audioSession.ts#L27-L44)：Android 保持 `interruptionMode: 'mixWithOthers'`，iOS 保持 `doNotMix`；[App.tsx:218-226](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L218-L226) Android `videoPlayer.audioMixingMode = 'mixWithOthers'` 且未开启 `keepAudioSessionActive: true`；[App.tsx:175-181](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L175-L181) 在 `AppState` 回到 `active` 时重新启用后台音频。
   - [MediaEngines.tsx:377-380](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaEngines.tsx#L377-L380) 已在 `AppState.currentState === 'active'` 时同步 `wasPlayingRef.current = isPlayingNow`（注：锁屏态用户主动暂停的边缘行为需在真机专项确认）。
3. **内置课程 JSON 质量实测**：
   - 双端 [notting-hill.100ls.json](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/data/notting-hill.100ls.json) 与 [server/data/notting-hill.100ls.json](file:///d:/Datas/AI_wwwroot/100LS/server/data/notting-hill.100ls.json) 字节完全一致（`358,863 B`）。
   - 共 `1,784` 条字幕、`29` 个场景，场景起止索引覆盖 `0..1783` 连续无遗漏；`en` 字段 **0 处中文字符**，`zh` 字段 **0 条缺失**，0 条字幕组广告残留，0 条未清洗标签；仅剩 3 处自然对白微小重叠（已由 `findActiveCueIndex` 30s 回扫机制安全覆盖）。

---

## 6. 缺陷与观察项清单（无 P0 / P1 阻塞）

> Blocker: `0` | Critical: `0` | Major: `0` | Minor / 后续阶段跟踪: `4`

| 编号 | 级别 | 模块与位置 | 现象与影响 | 建议指派与处置时机 |
| :---: | :---: | :--- | :--- | :--- |
| **QA-M01** | `Minor` | [MediaEngines.tsx:310-337,377-380](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaEngines.tsx#L310-L337) | `wasPlayingRef` 仅在 `AppState.currentState === 'active'` 时同步原生 `status.playing`；若用户在 iOS 锁屏控制中心主动按暂停后不解锁直接触发系统事件或再切后台，可能被兜底逻辑重新拉起。 | `@frontend-engineer`：结合真机实测结果在 Phase 2 优化锁屏暂停状态区分。 |
| **QA-M02** | `Minor` | [ls100.ts:31-43](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/types/ls100.ts#L31-L43) vs [types.ts:31-83](file:///d:/Datas/AI_wwwroot/100LS/server/src/types.ts#L31-L83) | `mobile` 端 `Movie100LSData.version` 仍为 `number`（`server` 端为字面量 `1`），且 `MovieSlicePackageV2` / `HealthResponse` / `ApiErrorResponse` 尚未镜像至前端类型文件。 | `@frontend-engineer`：Phase 2/3 接入 SQLite 导入与局域网 `/health` 探测时同步收口为完全一致的类型契约。 |
| **QA-M03** | `Minor` | [BottomTabBar.tsx:120](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/BottomTabBar.tsx#L120) | 薄弱句角标数字字号为 `10pt`（符合紧凑徽章视觉，但小于全局 `font.size.xs = 12`），在系统开启超大辅助字体时需观察是否裁切。 | `@frontend-engineer`：真机开启系统大字体抽检，必要时为角标添加 `maxFontSizeMultiplier={1.2}`。 |
| **QA-M04** | `Minor` | 仓库根目录 `100ls-prototype-v6-source.zip` | 当前工作区根目录存在未追踪参考压缩包 `100ls-prototype-v6-source.zip`，有误 `git add .` 提交至仓库的风险。 | 主协调者 / 用户：确认归档移出工作区或加入 `.gitignore`，切勿提交至版本库。 |

---

## 7. Phase 1 真机（iOS / Android）人工必测清单

> 以下项目依赖真机原生解码器、系统音频焦点、锁屏生命周期与物理按键，当前 Windows 自动化环境无法覆盖，发包或合并前需逐项勾选确认：

### A. iOS 真机必测（含 375×667 小屏与刘海屏）
- [ ] **375×667（iPhone SE）一屏完整度**：进入播放页（视频模式 / 音频模式 / 演示模式），确认从顶部栏、媒体视口、字幕台、`SeekBar`、两层控制到最底部固定打卡栏**一屏完整无截断**；模拟触发报错条时主内容可轻度滚动且底栏始终贴底。
- [ ] **1–3 遍严格字幕锁与 4s 偷看防剧透**：第 1/2/3 遍点击加锁字幕芯片弹出规则 Toast 且不切字幕；校准至第 4 遍点击「偷看字幕 (4s)」后立即打开「全部对白」抽屉，确认抽屉列表仍保持盲听遮罩不剧透。
- [ ] **视频 ↔ 通勤音频无缝切换**：视频播至场景中间位置后切「音频」，确认进度不跳回开头、覆盖率保持不变且无卡顿/无声。
- [ ] **锁屏后台播放 & 锁屏暂停回归（重点验 QA-M01）**：音频模式下播放并锁屏 3 分钟确认持续发声、锁屏播控显示场景名与片名；在锁屏界面按「暂停」后亮屏再切后台，确认不会被自动拉起续播；开启「单场循环 / 连播下场」验证锁屏到达场景末尾时的续播表现。
- [ ] **Sideloadly 7 天重签与重启数据保留**：导入本地 MP4/M4A 并播放半个场景后杀进程重启，确认首页「继续学习」英雄卡准确展示断点时间与本遍覆盖率，续播后覆盖率继续累加。

### B. Android 真机必测
- [ ] **物理返回键分级拦截（AC-16）**：依次验证弹窗打开时按返回关弹窗 -> 播放页（含从「薄弱句」Tab 进入）按返回退回原 Tab 且双引擎停止发声 -> 非首页 Tab 按返回切回「首页」 -> 首页再按返回退出 App。
- [ ] **双引擎音频焦点不互抢/不逐次 duck**：视频 ↔ 音频模式连续切换 5 次，确认无互相暂停、无音量逐次减半接近静音。
- [ ] **无音轨 / 不支持编码（AC-3/DTS）实时诊断**：导入一条非 AAC 音轨视频，起播 2 秒后确认界面弹出黄色警告条且可点关闭与「去导入」。
- [ ] **后台前台服务保活**：通勤音频锁屏切后台 5 分钟，确认通知栏展示媒体播放前台服务通知且不被系统杀后台。
- [ ] **键盘避让（`BottomSheetModal`）**：打开「我的 → 媒资导入 / 遍数校准」，点击局域网 URL 与遍数输入框，确认软键盘弹起时不遮挡输入区与保存按钮。

### C. 局域网 Fastify 伴侣服务联调必测
- [ ] 启动 `server/`（`npm run dev`），手机同 Wi-Fi 配置 `http://<LAN_IP>:3001/media/notting-hill.mp4`，验证 SeekBar 跨场景大跨度拖动（HTTP Range 206）流畅不卡死；重进「媒资/校准」弹窗确认局域网地址准确回显且保存不清空。
- [ ] 分别测试输入非法非 `http(s)://` 地址、小数/超 100 遍校准值，确认被表单拦下并给出中文报错，合法校准弹出二次确认卡片。
