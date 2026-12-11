# 100LS v2.1（Phase 1–3）最终发布质量验收报告（`P3-QA-01`）

> **验收日期**：2026-12-11  
> **验收分支**：`b_plan`  
> **执行角色**：测试与质量保证工程师（`qa-engineer`）  
> **验收依据**：
> - 产品方案：[prototype-v6-project-plan.md](../../docs/prd/prototype-v6-project-plan.md)（v1.3，全量 `AC-01`–`AC-16`）
> - 设计规格：[phase3-import-and-polish-spec.md](../../docs/design/phase3-import-and-polish-spec.md) & [100ls-design-tokens.json](../../design/tokens/100ls-design-tokens.json)（v0.3）
> - 接口契约：[ls100-api-contract.md](../../docs/api/ls100-api-contract.md)（v2.0）
> - 运行环境：Windows PowerShell 5.1 · Node.js `v22.21.1`

---

## 1. 总体结论

### **最终判定：`PASS WITH RISKS`（复测全部门禁 100% 通过，`QA-P3-B01` 与 `QA-P3-M01` 均已关闭，具备 v2.1 发布放行条件）**

**一句话理由**：复测中服务端 `tsc` + 25/25 项测试、移动端 `tsc` + `expo lint` + 39/39 项测试（合计 **64/64** 自动化测试全绿）、跨端 18 个共享接口 + 2 个联合类型强一致契约以及全部 16 条验收标准（`AC-01`–`AC-16`）均已 **100% PASS**；首轮捕获的 Blocker 缺陷 `QA-P3-B01` 与文档缺陷 `QA-P3-M01` 已完成修复并复测关闭。唯一剩余风险为当前环境无法自动化的 iOS/Android 真机音视频、锁屏播控、Sideloadly 7 天重签与 `expo-sqlite` 原生重编验证，以及根目录未跟踪的 `100ls-prototype-v6-source.zip`（`QA-P3-N01`）。

---

## 2. 全量自动化门禁与测试统计总表（复测终版）

所有命令均为修复后复测的真实执行结果（零新增重依赖，沿用 Node 22 原生 `node:test` + `node:sqlite` + `tsx --test`）：

| 端 | 实际执行命令 | 退出码 | 结果 | 关键统计与输出摘要 |
| :---: | :--- | :---: | :---: | :--- |
| **Server** | `npx tsc --noEmit` | `0` | **PASS** | 0 errors |
| **Server** | `npm test` | `0` | **PASS** | **25/25 passed**（7 suites，771ms；含新增 `sliceApi.test.ts` 6 项） |
| **Mobile** | `npx tsc --noEmit` | `0` | **PASS** | 0 errors（TypeScript 6.0.3） |
| **Mobile** | `$env:EXPO_NO_TELEMETRY='1'; npx expo lint` | `0` | **PASS** | 0 errors, 0 warnings |
| **Mobile** | `npm test` | `0` | **PASS** | **39/39 passed, 0 failed**（15 suites，345ms；`QA-P3-B01` 回归用例已转绿） |

### 本轮新增与升级的自动化测试套件

| 测试文件 | 覆盖范围 | 用例数 | 状态 |
| :--- | :--- | :---: | :---: |
| [server/__tests__/server.test.ts](../../server/__tests__/server.test.ts) | 升级 `/health` 能力断言（`asyncSliceApi: true` + `ai: boolean`），保留 CORS / Range 206 / `/media/*` 403 白名单 / `/api/movies/:id` | 8 | PASS |
| [server/__tests__/sliceApi.test.ts](../../server/__tests__/sliceApi.test.ts) | **新增**：`GET /api/movies` v1/v2 扫描与扩展名优先级（`.mp4>.mov`、`.m4a>.mp3>.aac>.wav`）、零路径泄露；`POST/GET/DELETE /api/slice` 全状态机（`202→ready`、`zhSrtText` 合并、`400/413/422/404/409`、真实 `AbortSignal` 取消、AI 异常脱敏零 Key 泄露、`ttlMs` 过期清理） | 6 | PASS |
| [mobile/__tests__/importParsers.test.ts](../../mobile/__tests__/importParsers.test.ts) | **新增**：`parseImportJsonPackage`（v2 / v1 / 裸数组 / 旧 `letter: "A".."Z"` & 数字串转 `scene_no` / 多格式时间码 / 倒置时间码拒绝）、`parseClientSrt`（BOM/CRLF/`{\pos}`/`<br>`/`\N`/广告过滤/纯中文不入 `en`/同行中英拆分/`♪` 歌词）、`splitClientScenes` | 5 | PASS |
| [mobile/__tests__/lanClient.test.ts](../../mobile/__tests__/lanClient.test.ts) | **新增**：mock `fetchImpl` 验证 `normalizeLanBaseUrl`、`resolveLanUrl`、`probeLanServer`（相对流地址拼装）、`fetchLanMoviePackage`、`createSliceJob`/`getSliceJob`/`cancelSliceJob`、`mapApiErrorToChinese`（413/422/409/超时） | 5 | PASS |
| [mobile/__tests__/sqliteRepository.test.ts](../../mobile/__tests__/sqliteRepository.test.ts) | **扩展**：`films.mask_height`（52/68/96）与 `app_state.skip_lyrics` 持久化 + 老库 `ALTER TABLE` 补列迁移测试 | 5 | **PASS（5/5）** |
| [mobile/__tests__/migrationAndBackup.test.ts](../../mobile/__tests__/migrationAndBackup.test.ts) | **扩展**：`skipLyrics: true` & `maskHeight: 96` 导出恢复闭环 + 兼容恢复无 `skipLyrics` 字段的旧版 v2 备份 | 5 | PASS |
| [mobile/__tests__/mediaPathUtils.test.ts](../../mobile/__tests__/mediaPathUtils.test.ts) | **扩展**：验证 `builtin-demo-short` 全部 5 个场景均含非空 `keyExpressions`（`phrase`/`meaning`/`workplaceExample`） | 5 | PASS |
| [mobile/__tests__/contract.test.ts](../../mobile/__tests__/contract.test.ts) | **扩展**：守护 `server/src/types.ts` 与 `mobile/src/types/ls100.ts` 全部 **18 个共享接口 + 2 个联合类型** 100% 一致，及双端 `notting-hill.100ls.json` 字节一致 | 5 | PASS |

---

## 3. 全量 16 条验收标准（`AC-01`–`AC-16`）终检矩阵

| AC 编号 | 验收主题 | 判定 | 验证证据（文件 / 行号 / 自动化用例） |
| :---: | :--- | :---: | :--- |
| **AC-01** | 顶部阶段卡、全片进度、`SeekBar` 与三态字幕联动 | **PASS** | `ls100Rules.test.ts`（`getStageByCompleted` / `computeOverallProgress(0,0)` 防 `NaN`）；`PlayerScreen.tsx:938` 阶段徽章与 `SeekBar.tsx` 联动 |
| **AC-02** | 前 3 遍字幕严格锁定 + 第 4 遍起偷看记入薄弱句 | **PASS** | `ls100Rules.test.ts` 验证 1–3 遍锁定；`PlayerScreen.tsx:877-880` 偷看仅解锁当前 `subStage` 且调用 `recordPeekWeakSentence` |
| **AC-03** | 100 遍封顶 `mastered`（无第 101 遍）与校准逻辑 | **PASS** | `ls100Rules.test.ts` 覆盖 `99/100/101`；`sqliteRepository.test.ts` 验证 `completeSceneWatch` 上限 100 与 `calibrateAllScenes` / `setSingleSceneWatches` |
| **AC-04** | 双引擎音视频无缝切换、缓冲态与硬字幕 3 档遮罩 | **PASS** | `PlayerScreen.tsx:633-643` 切模式锚定 `modeAnchorMs`；`PlayerScreen.tsx:804-825` 三档遮罩 `52/68/96` 持久化（已测）；`MediaEngines.tsx:58-235,375` 音视频缓冲态与遮罩顶条（真机仍需实测无缝 seek） |
| **AC-05** | 句末停顿跟读、单句循环与歌词弱化/跳过歌词开关 | **PASS** | `PlayerScreen.tsx:522-555,659,796-802` 句末停顿遇 `skipLyrics && isLyric` 自动跳过、上下句越过歌词；`DialogueDrawer.tsx` 歌词图标 + 徽章 + 斜体弱化 |
| **AC-06** | 对白抽屉跳播 + 核心表达第 1–2 遍锁定防剧透 | **PASS** | `DialogueDrawer.tsx:59-60,255-305`：`completedWatches < 2` 严格展示锁态卡不泄露短语，第 3 遍起解锁展示 `keyExpressions`；`mediaPathUtils.test.ts` 验证 `builtin-demo-short` 5 场全含有效表达 |
| **AC-07** | 秒桶覆盖率防刷机制（拖至 98% / 跳末句不可打卡） | **PASS** | `ls100Rules.test.ts` 覆盖快进/跳末句达标拒绝与 `getCheckInGap` 提示 |
| **AC-08** | 断点续播跨会话合并秒桶累计 ≥85% + 演示模式禁打卡 | **PASS** | `sqliteRepository.test.ts` 覆盖跨会话压缩秒桶合并；`ls100Rules.test.ts` 验证 `isSimMode: true` 恒返回 `false`；`PlayerScreen.tsx:840-875` |
| **AC-09** | 首装空态引导 & 老用户 v1/Phase 2 无损升级迁移 | **PASS** | v1 `AsyncStorage → SQLite` 迁移与首装空态在 `migrationAndBackup.test.ts` 通过；Phase 2 → Phase 3 老库自动 `ALTER TABLE` 补齐 `skip_lyrics` 已由 `mobile/src/db/schema.ts:102-122` 修复并通过 `sqliteRepository.test.ts:331` 实测验证 |
| **AC-10** | 多影片数据严格隔离、切换与删片磁盘清理 | **PASS** | `sqliteRepository.test.ts` 验证多片隔离、切活跃片、删片 B 不影响片 A；`mediaAssets.ts:99-108` `removeFilmMediaDirectory` 联动清理磁盘目录 |
| **AC-11** | JSON 旧 `letter` 兼容 & 异步切片进度/取消/失败零脏片 | **PASS** | `importParsers.test.ts` 验证旧 `letter` 转 `scene_no`；`sliceApi.test.ts` 验证 `202→ready`、`AbortSignal` 取消、错误脱敏；`ImportSheet.tsx:190-241,427-542` 失败/取消不写 SQLite 并清理草稿媒资目录 |
| **AC-12** | LAN 地址回显不丢失 + `http(s)://` 协议校验 | **PASS** | `lanClient.test.ts` 验证协议与 URL 校验；`MediaSetupModal.tsx` 与 `ImportSheet.tsx` 均实施 `^https?://` 校验并回显已保存地址 |
| **AC-13** | iOS 容器 UUID 轮换相对路径稳定 & 服务端 `/media/*` 安全白名单 | **PASS** | `mediaPathUtils.test.ts` 模拟容器 UUID 变更无损解析；`server.test.ts` 验证非白名单扩展名、dotfiles、路径穿越一律 `403 MEDIA_FORBIDDEN`（或 `404` 零泄露） |
| **AC-14** | 薄弱句全链路闭环（手动收藏/偷看收录 → 跳播单句循环 → 已攻克） | **PASS** | `sqliteRepository.test.ts` 验证 `peekCount` 累加 vs 手动收藏 `peekCount=0`；`PlayerScreen.tsx:877-891` 复读态直接看词不增 `peekCount` 并支持一键攻克 |
| **AC-15** | 学习进度 JSON 导出、严格校验与原子恢复（兼容旧备份） | **PASS** | `migrationAndBackup.test.ts` 验证多片完整导出→清空→原子恢复（含 `skipLyrics` / `maskHeight`）、旧版无 `skipLyrics` 兼容及畸形 JSON 拒绝且零损伤 |
| **AC-16** | 工程门禁（TSC/Lint/单测）+ 零硬编码色值 + 无障碍与热区底线 | **PASS** | `server` TSC/Test（25/25）、`mobile` TSC/Lint/Test（39/39）全 0 error/warning；静态扫描 0 硬编码色值、0 占位文案残留、`App.tsx:246` Android `BackHandler` 已就位 |

---

## 4. 缺陷关闭复核与残留项清单

### 已修复并复测关闭（CLOSED）

1. **`QA-P3-B01` [Blocker → CLOSED] · Phase 2 老库升级到 Phase 3 时 `initDatabaseSchema()` SQLite 崩溃**
   - **修复验证**：`mobile/src/db/schema.ts:102-122` 已将 `INSERT OR IGNORE INTO app_state` 拆分为 `ENSURE_APP_STATE_ROW_SQL` 并移至 `PRAGMA table_info(app_state)` + `ALTER TABLE app_state ADD COLUMN skip_lyrics` 之后执行；复测 `sqliteRepository.test.ts:331`（`auto-migrates legacy Phase 2 app_state table via ALTER TABLE to add skip_lyrics column`）稳定 **PASS**（0.76ms）。
2. **`QA-P3-M01` [Major → CLOSED] · `README.md` 与 `server/README.md` 本机 Windows 绝对路径**
   - **修复验证**：正则扫描 `README.md` 与 `server/README.md` 匹配 `file:///|d:/|D:\\|C:\\Users` 命中 **`0` 条**；`server/README.md:148` 已补充 `sliceApi` 单元测试说明。

### 残留非阻塞项（Minor）

3. **`QA-P3-N01`（延续 `QA-M04`）· 根目录存在未跟踪压缩包 `100ls-prototype-v6-source.zip`**
   - **归属角色**：主协调者 / 仓库维护者
   - **现象**：`git status --short` 显示 `?? 100ls-prototype-v6-source.zip`，若使用 `git add .` 会被误提交进仓库。
   - **修复建议**：合入/打 Tag 前移出工作区或加入 `.gitignore`。
   - **合规核查补充**：`server/media/` 下的本地测试音视频/SRT 与 `mobile/dist/100LS-unsigned-ipa.zip` 均已被 `.gitignore` 正确忽略，未出现在 `git status` 中；全站未发现 `.env` 密钥泄露，版权合规声明已在 `README.md` 与 `server/README.md` 完整就位。

---

## 5. 跨端契约、UI 一致性与文档核查汇总

1. **跨端 TypeScript 契约（`server/src/types.ts` ↔ `mobile/src/types/ls100.ts`）**：**PASS**。全部 18 个共享接口与 2 个联合类型（`SliceJobStatus` / `SliceJobStage`）经 `contract.test.ts` 自动比对 100% 强一致；`mobile/src/data/notting-hill.100ls.json` 与 `server/data/notting-hill.100ls.json` 字节一致、0 中文污染 `en`、0 `zh` 缺失。
2. **Design Tokens v0.3 & 零硬编码色值**：**PASS**。扫描 `mobile/App.tsx` 与 `mobile/src/{components,utils,db,storage}` 确认 0 硬编码十六进制/`rgba()` 色值，0 过期占位文案（`"即将开放"` / `"v2.1 开放"` / `RequirementsSheet`），0 硬编码旧场景/句数（`28`/`1803`）残留。
3. **入口收口与防脏片底线**：**PASS**。`EmptyHomeScreen` / `LibraryScreen` / `MineScreen` 全部接入 3 步 `ImportSheet`；异步切片失败/取消/卸载未建片时自动取消任务并清理临时本地媒资目录，绝不向 SQLite 写入脏影片。
4. **文档准确性**：**PASS**。`README.md` 与 `server/README.md` 命令、环境变量、相对路径链接与合规声明均已准确无误（0 绝对路径残留）。

---

## 6. v2.1 发布前 iOS / Android 真机人工必测清单

当前自动化环境无法覆盖系统级多媒体、原生文件系统与重签容器生命周期，发布前请在 **iOS（建议 iPhone SE 375×667 + 全面屏机型）与 Android 真机**逐项实测：

### A. 安装、升级与数据持久化
1. **全新安装首开**：确认进入 `EmptyHomeScreen` 引导页，底部四栏可见且各有诚实空态；点击「导入第一部影片」或快捷载入《诺丁山》/ 示例短片，初始均为 0 遍。
2. **v1 (`AsyncStorage`) 覆盖升级**：在已有旧版学习进度/薄弱句的设备上覆盖安装 v2.1，确认静默迁移至 SQLite 且遍数/薄弱句/媒资 100% 保留。
3. **Phase 2 (`SQLite` 无 `skip_lyrics`) 覆盖升级**（修复 `QA-P3-B01` 后必测）：确认平滑补列启动无崩溃，旧进度完好无损。
4. **iOS Sideloadly 7 天重签 UUID 轮换**：导入本地 MP4 后通过重新签名/重装模拟容器 UUID 变化，确认相对路径仍能正常播放原本地视频。
5. **进度备份导出与恢复**：导出 JSON → 清空影片库 → 粘贴/导入备份 JSON，验证所有影片遍数、断点、秒桶、薄弱句与 `skipLyrics`/`maskHeight` 偏好完整恢复。

### B. 三步 `ImportSheet` 与局域网伴侣服务联动
6. **本地大文件（>500 MB MP4）导入**：确认显示体积提示、复制期间不卡死、中途强杀不残留损坏文件；删除该片后确认手机存储空间真实释放。
7. **局域网一键探测与现成影片拉取**：电脑启动 `server`（同 Wi-Fi），手机 Step 1 输入 `http://<LAN_IP>:3001` 点「检测连接」，验证自动发现影片、回填流地址并拉取切片包播放（Range 206 拖动流畅无卡顿）。
8. **局域网在线异步切片与取消/断网容错**：
   - 上传真实 `.srt` 触发 `POST /api/slice` → 观察进度推进至 `Step 3` 预览并建片；
   - 在切片进行中点击「取消切分」→ 确认立刻返回 Step 2 且保留原文本；
   - 切片途中关闭电脑端 `server` → 确认展示中文错误卡 + 「重新切分」按钮，影片库零脏记录。
9. **离线 JSON（含旧 `letter: "A"`）与本地 SRT 切分**：分别点击「填入示例 JSON」与「填入示例 SRT」完成预览建片并进入播放页。

### C. 100LS 核心播放、音频焦点与锁屏后台
10. **前 3 遍字幕锁定 & 第 3 遍核心表达解锁**：验证第 1–2 遍 `DialogueDrawer`「核心表达」严格锁定不剧透；校准或刷至第 3 遍后自动解锁展示示例短片短语与职场例句。
11. **音视频无缝切换 & 缓冲 Loading**：视频播放至 `00:45` 切至音频通勤模式再切回视频，验证时间戳不回跳 `00:00` 且加载期间有缓冲指示、返回按钮不被遮挡。
12. **硬字幕 3 档遮罩 & 跳过歌词**：开启遮罩后循环切换 `小(52pt)/中(68pt)/大(96pt)`，重启 App 确认当前片遮罩高度持久化；开启「跳过歌词」后在含 `♪` 歌词场景验证句末停顿不触发且上下句自动跳过歌词行。
13. **iOS / Android 锁屏播控、后台切回与蓝牙耳机**：
    - 通勤音频模式锁屏继续播放，在锁屏控制中心暂停/继续，确认 App 内播放按钮状态实时同步；
    - 蓝牙耳机断开/重连及来电中断后恢复播放；
    - Android 双播放器无互相抢占音频焦点导致无声；
    - Android 播放页按系统物理返回键回到原 Tab 而非退出 App。
14. **小屏与大字号适配**：在 375×667 屏幕及系统字体放大下检查底部 Tab 栏、StepBar 三步标题与播放页横向 Chips 无裁切、无文字重叠。
