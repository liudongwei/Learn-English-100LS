# Learn-English-100LS

一款严格遵循 **100LS 电影英语学习法** 的跨平台移动 App（iOS / Android）与局域网伴侣服务 Monorepo。  
核心理念：**离线优先、多影片隔离、真实双语台词、严格前 3 遍字幕锁定、秒桶防刷覆盖率、无缝断点续播与薄弱句循环复读**。

---

## 1. 什么是 100LS 五阶段学习法？

将一部约 2 小时的电影切分为约 **25–30 个 3–5 分钟场景**，按场景逐一完成 **100 遍听力 + 跟读（100 Listening & Speaking）**：

| 阶段 | 遍数范围 | 推荐字幕模式 | 学习目标与 App 机制 |
| :---: | :---: | :---: | :--- |
| **1. 盲听摸底** | 第 1 遍 | 无字幕（强制锁定） | 脱离文字依赖，专注语音语调与画面语境 |
| **2. 中字核对** | 第 2 遍 | 仅中文字幕（强制锁定） | 确认剧情与未听懂段落含义 |
| **3. 英字攻坚** | 第 3 遍 | 仅英文字幕（强制锁定） | 对照原音攻克生词与连读，支持手动书签收藏薄弱句 |
| **4. 盲听跟读** | 第 4–20 遍 | 无字幕（支持 4s 偷看） | 逐句停顿跟读；仅当前句可偷看 4 秒并自动记入薄弱句本 |
| **5. 深度内化** | 第 21–100 遍 | 无字幕 / 通勤音频 | 加速或纯音频泛听跟读，满 100 遍进入 **Mastered 终态** |

- **防刷覆盖率打卡**：基于持久化压缩秒区间统计真实已听覆盖率（需达 ≥85% 方可打卡），拖动进度条或点末句无法绕过；跨会话断点续播可累计覆盖。

---

## 2. 仓库结构与技术栈

```text
Learn-English-100LS/
├── mobile/                 # Expo SDK 58 / React Native 0.88 / React 19 / TypeScript 6
│                           # expo-sqlite 离线多影片库 + expo-video & expo-audio 双引擎
├── server/                 # Node.js 22+ ESM / Fastify 5 / TypeScript 5.7
│                           # 局域网 Range 206 流媒体 + 多影片目录 + 异步字幕切片 API + CLI
├── design/tokens/          # 设计系统单一事实源 (100ls-design-tokens.json)
├── docs/                   # PRD、UI 规格、API 契约与 QA 验收报告
└── .github/workflows/      # PR 质量门禁 + GitHub Actions 无签名 iOS IPA 构建
```

---

## 3. 合规与版权声明

- 本仓库**不包含任何受版权保护的电影音视频文件或原始字幕文件**（根目录 `.gitignore` 已整体忽略 `/server/media/` 及常见音视频/字幕后缀）。
- 请仅使用您**合法拥有授权**的本地电影与字幕素材进行个人语言学习；严禁将 `.env` 密钥或受版权保护素材提交到公共仓库。

---

## 4. 端到端使用指南（10 分钟跑通）

### 步骤 A：准备兼容音视频素材（可选，推荐）

移动端对 MKV 容器或 AC-3/DTS/10-bit 视频兼容性差，建议先用内置 PowerShell 脚本（需本机安装 `ffmpeg` / `ffprobe`）转码为 iOS/Android 通用格式并提取通勤 M4A 音频：

```powershell
cd server
.\scripts\convert-to-ios-mp4.ps1 `
  -InputFile "C:\Videos\YourMovie.mkv" `
  -Slug "your-movie" `
  -OutputDir ".\media"
```

生成的 `server/media/your-movie.mp4` 与 `server/media/your-movie.m4a` 可直接用于局域网流播或拷贝到手机本地导入。

### 步骤 B：字幕切分与启动局域网伴侣服务（可选）

> 若仅体验内置《诺丁山》结构化场景与本地文件导入，可跳过本步直接启动移动端。

```bash
cd server
npm install
cp .env.example .env   # 可选配置 PORT / MEDIA_DIR / OPENAI_API_KEY

# 方式 1：离线 CLI 切分双语或双轨 SRT -> server/data/<slug>.100ls.json
npm run split -- \
  --input ./media/subtitles/your-movie.en.srt \
  --zh ./media/subtitles/your-movie.zh.srt \
  --id your-movie \
  --title "影片名称" \
  --title-en "Your Movie"

# 启动局域网流媒体 + 多影片发现 + 在线异步切片服务（默认端口 3001）
npm run dev
```

更多服务端配置、CLI 参数与 API 契约详见：
- [server/README.md](./server/README.md)
- [docs/api/ls100-api-contract.md](./docs/api/ls100-api-contract.md)

### 步骤 C：运行移动端 App（开发调试）

```bash
cd mobile
npm install
npm start          # 启动 Expo Dev Server（可扫码在 Expo Go / Development Build 打开）
```

在 App 内有三种方式添加影片：
1. **一键载入内置《诺丁山》**：首次空态引导页直接导入完整双语台词与分场景数据；
2. **本地导入 SRT / 场景 JSON**：在「影片库 → 导入影片」粘贴或选择本地文件（兼容标准 `MovieSlicePackageV2` 与旧 `letter` 格式）；
3. **连接局域网服务**：输入电脑局域网地址（如 `http://192.168.1.x:3001`），一键探测 `/health` 与 `/api/movies` 自动回填视频/音频流地址，或直接上传 SRT 发起 `/api/slice` 异步切分。

---

## 5. 无签名 iOS IPA 构建与 Sideload 安装

由于 Windows 无法直接运行 Xcode，仓库内置了 GitHub Actions macOS 构建流水线：[.github/workflows/build-ios-unsigned.yml](./.github/workflows/build-ios-unsigned.yml)。

1. 在 GitHub 仓库的 **Actions → Build Unsigned iOS IPA** 点击 **Run workflow**；
2. 等待构建完成，在 Artifacts 下载 `100LS-unsigned-ipa`；
3. 使用 **Sideloadly** + 免费 Apple ID 本地重签安装到 iPhone：
   - **重要**：每次 7 天续签请保持**相同的 Apple ID 与 Bundle ID**，否则系统会分配新沙盒导致本地 SQLite 进度与 `Documents/media/` 视频丢失；
   - 建议定期在 App 内「我的 → 导出学习进度 JSON」做好备份；
   - Windows 用户需安装独立版（非 Microsoft Store 版）iTunes 与 iCloud，iPhone 需开启「设置 → 隐私与安全性 → 开发者模式」。

---

## 6. 质量检查与本地测试

```bash
# 后端检查与测试
cd server
npm run typecheck
npm test

# 移动端检查与测试
cd ../mobile
npx tsc --noEmit
npm run lint
npm test
```

---

## 7. 常见问题排障

- **Q：手机播放视频有画面没声音？**  
  原片音频多为 AC-3 / DTS / 5.1 声道，Android 与 iOS 原生播放器无法解码。请使用 `server/scripts/convert-to-ios-mp4.ps1` 将音轨转为 2 声道 AAC。
- **Q：手机连不上 `http://192.168.x.x:3001`？**  
  确认手机与电脑在同一 Wi-Fi 局域网内；在 Windows 防火墙放行 TCP `3001` 入站端口；先在手机浏览器访问 `http://<电脑IP>:3001/health` 确认返回 `{"ok":true,...}`。
- **Q：本地导入的 SRT 中文显示乱码？**  
  部分老旧字幕为 GBK/GB18030 编码，请先用记事本或 VS Code 另存为 **UTF-8** 后再切分或导入。
- **Q：请求 `/media/xxx.srt` 返回 `403 MEDIA_FORBIDDEN`？**  
  属于预期安全策略：`/media/*` 仅允许白名单音视频扩展名（`.mp4/.m4a/.mp3/.mov/.aac/.wav`），禁止通过静态路由下载字幕、配置文件或隐藏文件。
