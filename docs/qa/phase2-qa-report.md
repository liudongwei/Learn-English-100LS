# Learn-English-100LS Phase 2 QA 验收报告（`P2-QA-01`）

> **验收日期**：2026-12-11  
> **测试分支**：`b_plan`  
> **负责角色**：测试 / 质量保证工程师（`qa-engineer`）  
> **验收依据**：
> - PRD 与验收标准：[prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md)（v1.2，第五节 `AC-04 / 05 / 08 / 09 / 10 / 12 / 13 / 14 / 15 / 16`）
> - Phase 2 UI/UX 规格书：[phase2-library-and-sheets-spec.md](file:///d:/Datas/AI_wwwroot/100LS/docs/design/phase2-library-and-sheets-spec.md)
> - Phase 1 QA 遗留跟踪项：[phase1-qa-report.md](file:///d:/Datas/AI_wwwroot/100LS/docs/qa/phase1-qa-report.md)（`QA-M01`–`QA-M03`）

---

## 1. 总体结论

**总体判定：`PASS`（无 P0 / P1 阻塞缺陷，批准 Phase 2 交付并进入 Phase 3）**

- 前后端全部 5 项自动化质量门禁（TypeScript 严格模式、Expo ESLint、服务端与移动端单元测试/接口测试/真实 SQLite 集成测试/跨端契约测试）均 **EXIT 0 全绿通过**；总测试用例数从 Phase 1 的 32 条扩充至 **45 条（服务端 19 条 + 移动端 26 条，0 失败）**。
- 利用 Node 22 内置 `node:sqlite`（`DatabaseSync`）实现零原生依赖的真实内存 SQLite 执行器适配器，在 Windows 与 Linux CI 环境下直接对 6 表 Schema、多影片隔离、断点压缩秒桶合并、v1→v2 单事务无损迁移幂等性、以及进度 JSON 导出/校验/原子恢复完成了真实 SQL 级自动化验证。
- Phase 1 遗留的 3 项前端/契约观察项（`QA-M01`、`QA-M02`、`QA-M03`）已全部复核关闭；全站源码扫描确认 **0 硬编码色值**、**0 处硬编码 `28`/`1803` 残留**；`expo-sqlite` 插件与 iOS 无签名构建流水线触发配置完全兼容。

---

## 2. 本次 QA 新增与升级测试资产清单

| 文件路径 | 职责与核心覆盖范围 |
| :--- | :--- |
| [mobile/\_\_tests\_\_/nodeSqliteExecutor.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/nodeSqliteExecutor.ts) | 基于 Node 22 内置 `node:sqlite` (`DatabaseSync(':memory:')`) 的 `SqlExecutor` 真实 SQL 测试适配器（支持嵌套 `SAVEPOINT` 事务回滚）与内存 `KeyValueStore` |
| [mobile/\_\_tests\_\_/sqliteRepository.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/sqliteRepository.test.ts) | 真实 SQLite 集成测试：6 表 Schema 与 2 个索引完整性；多影片并存（《诺丁山》29 场 + 示例短片 5 场）、切换活跃片、删片 B 严格隔离不影响片 A、`clearAllFilms`；`saveSceneProgress` 合并压缩秒桶且保留 `completed`、`completeSceneWatch` 上限 100 清零断点秒桶、`calibrateAllScenes` 与 `setSingleSceneWatches`；`recordPeekWeakSentence` 累加 vs `toggleWeakSentence` 手动收藏（`peekCount = 0`）；`app_state` 偏好持久化 |
| [mobile/\_\_tests\_\_/migrationAndBackup.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/migrationAndBackup.test.ts) | `migrateAsyncStorageToSqlite`（空存量走空态引导、v1/Phase 1 全量存量单事务无损迁入 `builtin-notting-hill`、保留旧键只读备份、写入 `MIGRATION_FLAG_KEY='1'`、二次执行幂等不覆盖用户新进度）；`exportProgressBackup` / `validateProgressBackup` / `restoreProgressBackup`（导出→清空→恢复全量一致；9 类畸形/非法 JSON 被安全拦截且不损伤现有 SQLite 数据） |
| [mobile/\_\_tests\_\_/mediaPathUtils.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/mediaPathUtils.test.ts) | `buildRelativeMediaPath`、`isValidRelativeMediaPath`（拦截绝对路径/协议/反斜杠/`..` 穿越）、`resolveMediaUriFromDocRoot`（模拟 iOS 7 天 Sideloadly 重签容器 UUID 轮换解析）、`extractLegacyRelativeMediaPath`（iOS `/Documents/media/` & Android `/files/media/` 提取、拒收临时 Inbox）；`BUILTIN_FILM_SPECS` 动态结构与双语完整性验证 |
| [mobile/\_\_tests\_\_/contract.test.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/contract.test.ts) | 新增跨端 TypeScript 接口强对齐套件，自动比对 `server/src/types.ts` 与 `mobile/src/types/ls100.ts` 全部 9 个共享接口（含 `Movie100LSData.version: 1`、`MovieSlicePackageV2`、`HealthResponse`、`ApiErrorResponse`） |
| [mobile/\_\_tests\_\_/ts-resolve-hook.mjs](file:///d:/Datas/AI_wwwroot/100LS/mobile/__tests__/ts-resolve-hook.mjs) | 补充 `.json` ESM 加载钩子，使 Node 22 在不改动生产业务源码的前提下直接导入 `builtinFilms.ts` |

---

## 3. 自动化门禁与测试实测汇总表

> 实测环境：Windows PowerShell 5.1，Node.js `v22.21.1`，分支 `b_plan`。`.github/workflows/ci.yml` 直接调用 `npm test`，与本地命令完全一致。

| 检查项 | 目录 | 实际执行命令 | 退出码 | 状态 | 关键结果摘要 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| Server 类型检查 | `server/` | `npx tsc --noEmit` | `0` | **PASS** | 0 errors / 0 warnings |
| Server 单测与接口测试 | `server/` | `npm test` | `0` | **PASS** | 5 suites / **19 tests pass, 0 fail**（657ms） |
| Mobile 类型检查 | `mobile/` | `npx tsc --noEmit` | `0` | **PASS** | 严格模式覆盖全部生产源码 + `__tests__/*.ts`，0 errors |
| Mobile Expo Lint | `mobile/` | `$env:EXPO_NO_TELEMETRY='1'; npx expo lint` | `0` | **PASS** | 0 errors / 0 warnings |
| Mobile 单测/SQLite/迁移/备份/契约测试 | `mobile/` | `npm test` | `0` | **PASS** | 11 suites / **26 tests pass, 0 fail**（376ms） |
| 硬编码色值 & 静态数量扫描 | `mobile/` | Node 扫描 `App.tsx` + `src/{components,utils,db,storage}` | `0` | **PASS** | `colorHits: 0`（零硬编码色值）、`countHits: 0`（零 `28`/`1803` 硬编码残留） |

---

## 4. Phase 2 需求验收矩阵（Given-When-Then）

| 编号 | 验收主题 | 状态 | 核验依据与代码/测试证据 |
| :---: | :--- | :---: | :--- |
| **AC-04** | **断点跨会话续播** | **PASS** | [repository.ts:699-734](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/repository.ts#L699-L734) 与 [App.tsx:341-385,585-624](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L585-L624) 将场景内相对 `position_ms`、`last_scene_no`、`last_mode` 持久化至 SQLite；首页 `SceneListScreen` 动态展示断点时间码与覆盖率，点击「视频续播」/「通勤音频」自动恢复至上次位置；`sqliteRepository.test.ts` 已验 `saveSceneProgress` 与 `app_state` 读写。 |
| **AC-05** | **视频/音频无缝切换共享进度** | **PASS** | `scene_progress` 以 `(film_id, scene_no)` 为联合主键，音视频共用同一行断点与覆盖秒桶；[App.tsx:825-828](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L825-L828) 切模式同步落盘 `lastMode`，且播放页保留 `modeAnchorMs` 与 Android `mixWithOthers` 焦点隔离。 |
| **AC-08** | **断点续播覆盖率累计 & 演示模式禁刷** | **PASS** | [repository.ts:709-711](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/repository.ts#L709-L711) 通过 `compressBucketsToRanges(expandRangesToBuckets(...))` 规范化存储已听秒桶，跨会话还原累计至 `≥85%` 解锁打卡；`ls100Rules.test.ts` 与 `sqliteRepository.test.ts` 双重覆盖。 |
| **AC-09** | **首次安装空态与老用户无损迁移** | **PASS** | [App.tsx:180-209,850-879](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L180-L209) + [EmptyHomeScreen.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/EmptyHomeScreen.tsx) + [migration.ts:74-309](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/migration.ts#L74-L309)：全新安装无存量数据时保持空库进入 `EmptyHomeScreen`（四栏底栏齐全且可一键载入 0 遍真实《诺丁山》或 5 场景示例短片）；老用户存量单事务无损迁入 `builtin-notting-hill`、保留旧键只读备份并幂等防重跑（`migrationAndBackup.test.ts` 实测通过）。 |
| **AC-10** | **多影片数据完全隔离与删片清理** | **PASS** | [repository.ts:648-694](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/repository.ts#L648-L694) + [App.tsx:467-526](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L467-L526) + [LibraryScreen.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/LibraryScreen.tsx)：切换影片同步切换首页/进度/薄弱句/统计；删片经行内二次确认后在事务内清除全部 5 张表记录并调用 `removeFilmMediaDirectory(filmId)` 联动清理 `Documents/media/{filmId}/`，自动切换至剩余最新影片或空态（`sqliteRepository.test.ts` 实测隔离 0 串片）。 |
| **AC-12** | **LAN 地址回显不丢失 + 协议校验** | **PASS** | [MediaSetupModal.tsx:65-70,91-96,204-247](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaSetupModal.tsx#L204-L247) 条件挂载 `MediaSetupModalSession`，每次打开由当前 `film` 完整初始化 `mediaSource`/`lanVideoUrl`/`lanAudioUrl`；选择 `lan` 模式时强校验视频流必填且以 `http(s)://` 开头，音频流非空同样校格式，校验失败内联 `StatusBanner(tone="error")` 拦截提交；2 步抽屉补齐全局校准确认与单场景微调。 |
| **AC-13** | **iOS 容器路径稳定 & 后端安全白名单** | **PASS** | **iOS 侧（Phase 2 闭环）**：[mediaPathUtils.ts](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/storage/mediaPathUtils.ts) + [mediaAssets.ts:46-186](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/storage/mediaAssets.ts#L46-L186) 数据库仅存相对路径 `media/{filmId}/{kind}-{ts}.{ext}`，运行时动态拼接 `Paths.document.uri`（`mediaPathUtils.test.ts` 模拟容器 UUID 轮换解析通过），拷贝后自动清理 Cache 临时副本并替换旧版本文件。<br>**后端侧**：`server.test.ts` 19/19 持续通过。 |
| **AC-14** | **薄弱句全链路闭环** | **PASS** | [repository.ts:825-930](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/repository.ts#L825-L930) + [PlayerScreen.tsx:1080-1220](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/PlayerScreen.tsx#L1080-L1220) + [WeakCuesScreen.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/WeakCuesScreen.tsx) + [WeakCuesModal.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/WeakCuesModal.tsx)：支持第 3 遍起手动书签收藏（`peekCount = 0` 显示「手动收藏」）与第 4 遍起偷看自动收录累加；点击薄弱句跳播自动开单句循环、展示「薄弱句复读 · 单句循环 · 查看不计偷看」横条与「已攻克」快捷移除，复读不重复累加 `peekCount`。 |
| **AC-15** | **学习进度 JSON 导出与恢复** | **PASS** | [backup.ts:67-574](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/db/backup.ts#L67-L574) + [BackupSheet.tsx](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/BackupSheet.tsx)：支持导出 v2 JSON（分享 + 折叠预览复制）、选 `.json` 文件或粘贴导入、强校验拒绝异常/越界 JSON 且不损现有数据、校验通过展示摘要并经行内二次确认在单事务内原子覆盖恢复（`migrationAndBackup.test.ts` 实测导出→清空→恢复 100% 还原）。 |
| **AC-16** | **工程门禁、无硬编码、热区、返回键与无障碍** | **PASS** | 5 项自动化门禁全绿（45/45 单测）；全站 0 硬编码色值；所有新增/改造交互按钮统一采用 `AppPressable` 保障 `≥44×44pt` 热区与无障碍标注；[App.tsx:238-270](file:///d:/Datas/AI_wwwroot/100LS/mobile/App.tsx#L238-L270) Android `BackHandler` 完整覆盖 `backupVisible` → `setupVisible` → `weakModalVisible` → `activeSession` → 非首页 Tab 分级回退。 |

---

## 5. Phase 1 遗留观察项复核 & 原生构建兼容性核查

### 5.1 `QA-M01`–`QA-M03` 关闭复核

| 编号 | 问题描述 | 复核位置与证据 | 结论 |
| :---: | :--- | :--- | :---: |
| **`QA-M01`** | `AudioEngine` 锁屏主动暂停同步 | [MediaEngines.tsx:311-342,382-390](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/MediaEngines.tsx#L382-L390)：新增 `backgroundEnteredAtRef`，在 `playbackStatusUpdate` 中实时同步 `wasPlayingRef.current = isPlayingNow`，仅忽略刚进后台 `800ms` 内的原生竞态暂停，不再把锁屏/耳机主动暂停的音频强行拉起。 | **CLOSED** |
| **`QA-M02`** | 跨端 TypeScript 类型对齐 | [ls100.ts:31-103](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/types/ls100.ts#L31-L103) 与 [server/src/types.ts:31-104](file:///d:/Datas/AI_wwwroot/100LS/server/src/types.ts#L31-L104)：`Movie100LSData.version` 统一收敛为字面量 `1`，完整镜像 `MovieSliceSceneV2` / `MovieSlicePackageV2` / `HealthCapabilities` / `HealthResponse` / `ApiErrorResponse`，并由 `contract.test.ts` 持续守护防漂移。 | **CLOSED** |
| **`QA-M03`** | `BottomTabBar` 10pt 角标大字体缩放 | [BottomTabBar.tsx:118](file:///d:/Datas/AI_wwwroot/100LS/mobile/src/components/BottomTabBar.tsx#L118)：角标 `<Text>` 已补齐 `maxFontSizeMultiplier={1.2}`，防止系统开启超大辅助字体时角标溢出裁切。 | **CLOSED** |

### 5.2 `expo-sqlite` 原生构建兼容性核查
- [mobile/package.json:14](file:///d:/Datas/AI_wwwroot/100LS/mobile/package.json#L14)：锁定 `"expo-sqlite": "~58.0.18"`，与当前 `"expo": "~58.1.0"` 完全匹配。
- [mobile/app.json:66](file:///d:/Datas/AI_wwwroot/100LS/mobile/app.json#L66)：`expo.plugins` 已注册 `"expo-sqlite"`。
- [.github/workflows/build-ios-unsigned.yml:27-32](file:///d:/Datas/AI_wwwroot/100LS/.github/workflows/build-ios-unsigned.yml#L27-L32)：监听 `mobile/app.json`、`mobile/package.json`、`mobile/package-lock.json` 变更，合并推送后将自动触发 macOS runner 执行 `expo prebuild --platform ios --no-install` + `pod install` + `xcodebuild archive`，将 `expo-sqlite` 原生依赖编入无签名 IPA。
- **提醒**：由于新增了 `expo-sqlite` 原生依赖，旧版已安装的 Sideloadly iOS IPA / Android preview APK 不可仅靠 OTA 热更新，**必须使用新编 IPA / APK 覆盖安装**（保持 Bundle ID `com.jiahanai.eng100ls` 不变以保留本地数据与触发自动迁移）。

---

## 6. Phase 2 真机（iOS / Android）人工必测清单

> 以下真机项涉及原生 SQLite 文件系统、`UIDocumentPicker` 大文件复制与清理、Sideloadly 7 天重签沙盒以及系统分享面板，请在合并发包后逐项实机勾验：

### A. 首次安装空态 & 老版本升级无损迁移（AC-09）
- [ ] **全新安装空态路径**：卸载旧 App 全新安装新版 -> 启动后确认直接进入 `EmptyHomeScreen`（非白屏、无崩溃），底部 4 个 Tab 均可见且各有诚实空态 -> 点击「一键载入《诺丁山》内置包」后自动进入有片首页，29 场景全部初始为 `0/100` 遍（无假进度）。
- [ ] **v1 / Phase 1 覆盖升级迁移路径**：保留已刷过若干遍且有薄弱句与本地视频的旧版 App -> 使用相同 Bundle ID（`com.jiahanai.eng100ls`）覆盖安装新版 -> 启动后确认自动跳过空态直达《诺丁山》有片首页，历史遍数、薄弱句本、断点与本地视频 100% 保留；强杀再次启动确认不重复迁移、新刷的遍数不被覆盖。

### B. iOS Sideloadly 7 天重签与容器 UUID 轮换（AC-13）
- [ ] **本地媒资相对路径持久性**：在 2 步 `MediaSheet` 导入本地 MP4/M4A -> 确认复制至 `Documents/media/{filmId}/` 且导入后手机可用存储空间无双倍 Cache 残留。
- [ ] **重签/重装容器 UUID 轮换验证**：使用 Sideloadly 同 Apple ID + 同 Bundle ID 覆盖重签（或 Xcode 重新部署触发容器 UUID 变更） -> 启动 App 进入播放页，确认本地视频/音频无需重新导入即可直接播放。

### C. 多影片库、断点续播与薄弱句复读（AC-04 / 05 / 10 / 14）
- [ ] **多片隔离与删片清盘**：同时载入《诺丁山》与「示例短片 · 伦敦书店」，分别记录进度与薄弱句、切换当前片 -> 验证首页/薄弱句角标/「我的」2×2 统计完全独立；行内二次确认删除示例短片后验证磁盘对应目录清理且《诺丁山》数据毫发无损。
- [ ] **跨会话断点续播 & 音视频无缝切换**：在 Scene 2 播放 45 秒后暂停退出并强杀 App -> 重启后点击首页「继续学习」卡确认从 45 秒继续且覆盖率继续累计；播到一半切「通勤音频」模式确认时间轴与覆盖率无缝衔接、Android 无双播或音量 duck。
- [ ] **第 3 遍主动收藏 & 薄弱句复读闭环**：在 `MediaSheet` Step 2 用「单场景微调」把 Scene 1 设为 `2` 遍（即将第 3 遍）-> 进入播放页点字幕区书签收藏一句 -> 到「薄弱句」Tab 确认显示「手动收藏」-> 点击该句跳播确认自动开单句循环、顶部展示复读横条、查看不增 `peekCount`、点「已攻克」移除。
- [ ] **锁屏主动暂停回归（复验 `QA-M01`）**：通勤音频播着锁屏 -> 在锁屏控制中心点「暂停」 -> 亮屏再锁屏/切后台，确认音频不会被自动拉起续播。

### D. 进度备份导出与恢复（AC-15）
- [ ] **导出 → 清空 → 恢复全链路**：在「我的 → 学习进度备份与恢复」点「分享 / 保存备份」保存 `.json` 文件（并测试展开预览与复制）-> 回到「我的」通过行内二次确认「清空影片库」回到空态 -> 再进「导入恢复」选刚保存的 `.json` 文件校验并确认覆盖恢复 -> 确认多部影片遍数、断点、覆盖桶、薄弱句与播放偏好完整恢复。
- [ ] **异常 JSON 拦截**：故意粘贴截断 JSON 或篡改 `schemaVersion: 1` / `completed: 105` -> 确认弹出中文报错条，且当前数据库内已有学习进度未被破坏。
