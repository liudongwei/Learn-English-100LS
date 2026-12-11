# 100LS Server — 局域网流媒体与字幕切分服务

`server/` 是 **Learn-English-100LS** 的可选本地/局域网伴侣服务（Node.js 22+ ESM / TypeScript 5.7 / Fastify 5），提供：

1. **HTTP Range 206 流式音视频服务（`/media/*`）**：局域网直连播放本地 MP4/M4A/MP3，节省手机空间且支持快速拖拽 `seek`；
2. **多影片自动发现与结构化分发（`/api/movies`、`/api/movies/:movieId`）**：自动扫描已切分 JSON 并匹配对应音视频流地址；
3. **在线异步字幕切片 API（`/api/slice`）与离线 CLI 工具**：清洗双语/单语 SRT 字幕、智能切分 100LS 场景，并支持可选 OpenAI-compatible AI 增强（场景标题、剧情摘要、职场核心表达）。

---

## 1. 快速启动

```bash
cd server
npm install
cp .env.example .env   # 可选；即使保留空值也可安全启动
npm run dev            # 默认监听 http://0.0.0.0:3001
```

生产模式运行：

```bash
npm run build
npm start
```

验证服务连通性：

```bash
curl http://127.0.0.1:3001/health
```

---

## 2. 环境变量配置（`.env`）

所有变量均可在 `server/.env` 中配置（严禁将 `.env` 提交至 Git）：

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `3001` | HTTP 监听端口（`1–65535`，留空自动回退 `3001`） |
| `MEDIA_DIR` | `./media` | 本地音视频根目录（相对路径基于 `server/` 解析，留空自动回退 `./media`） |
| `CORS_ALLOWED_ORIGINS` | 空 | 逗号分隔的额外跨域白名单来源（默认已放行无 Origin 移动端请求及 `localhost` / 私有局域网网段） |
| `OPENAI_API_KEY` | 空 | 可选，用于 CLI `--ai` 与 `POST /api/slice`（`useAi: true`） |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible API 基址（兼容 OpenAI / DeepSeek / Gemini 等） |
| `OPENAI_MODEL` | `gpt-4o-mini` | 场景增强模型名 |

---

## 3. 离线字幕切分 CLI

### 基础用法（双语 SRT）

```bash
npm run split -- \
  --input ./media/subtitles/my-movie.srt \
  --id my-movie \
  --title "电影中文名" \
  --title-en "My Movie (2020)" \
  --scenes 25
```

### 合并独立中英双轨 SRT

```bash
npm run split -- \
  --input ./media/subtitles/my-movie.en.srt \
  --zh ./media/subtitles/my-movie.zh.srt \
  --id my-movie \
  --title "电影中文名"
```

### 开启 AI 场景与职场表达增强

确保 `.env` 中已填入 `OPENAI_API_KEY` 后运行：

```bash
npm run split:ai -- --input ./media/subtitles/my-movie.srt --id my-movie --title "电影中文名"
```

> 单批 AI 请求自带超时（45s）、429/5xx 指数退避重试与确定性降级，局部失败不会破坏已生成场景。

### 完整 CLI 参数

| 参数 | 说明 |
| :--- | :--- |
| `--input <path>` | 英文或双语 SRT 路径（支持 UTF-8 / UTF-16 BOM；若为 GBK/GB18030 请先转 UTF-8） |
| `--zh <path>` | 可选独立中文字幕 SRT，按时间戳重叠与 ±500ms 容差自动合并 |
| `--output <path>` | 输出路径（默认 `server/data/<id>.100ls.json`） |
| `--id <slug>` | 影片标识 slug（默认由输入文件名生成） |
| `--title <text>` | 影片中文标题 |
| `--title-en <text>` | 影片英文标题 |
| `--scenes <1-200>` | 目标切分场景数（默认 `25`） |
| `--ai` | 启用 AI 增强生成标题、摘要与 `keyExpressions` |
| `--mirror` | 同步写入压缩版 JSON 到 `mobile/src/data/<output-basename>`（默认关闭，防误覆盖） |
| `-h, --help` | 打印帮助信息 |

---

## 4. FFmpeg 移动兼容转码脚本（Windows PowerShell）

手机端（尤其是 iOS `AVPlayer` 与 Android `ExoPlayer`）仅稳定支持 **8-bit `yuv420p` H.264 + 立体声 AAC** 的 MP4 容器，MKV 常见的 AC-3/DTS 音轨或 10-bit 视频会导致黑屏或无声。使用内置脚本一键转换并提取通勤 M4A 音频与内嵌字幕：

```powershell
# 前置：已安装 ffmpeg 与 ffprobe 并加入 PATH
.\scripts\convert-to-ios-mp4.ps1 `
  -InputFile "C:\Videos\MyMovie.mkv" `
  -Slug "my-movie" `
  -OutputDir ".\media"
```

产物将写入 `server/media/`：
- `my-movie.mp4`（H.264 8-bit `yuv420p` + Stereo AAC + `+faststart`）
- `my-movie.m4a`（128k 立体声通勤纯音频）
- `subtitles/my-movie.sub*.{srt,ass}`（如源片含内嵌字幕轨）

---

## 5. HTTP API 速查

完整字段与错误码规范见 [docs/api/ls100-api-contract.md](../docs/api/ls100-api-contract.md)。

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /health` | 健康检查与能力探测（含 `capabilities.asyncSliceApi` 与 `capabilities.ai` 布尔值，不泄露本机路径） |
| `GET /media/:filename` | 支持 `Range: bytes=...`（`206 Partial Content`）的流式音视频端点 |
| `GET /api/movies` | 扫描 `server/data/*.100ls.json` 并自动匹配 `MEDIA_DIR` 下白名单音视频相对 URL |
| `GET /api/movies/:movieId` | 读取指定影片结构化 JSON（异步读取 + `mtimeMs` 缓存） |
| `POST /api/slice` | 提交 SRT 文本创建异步切片任务（`202 Accepted`，文本上限 5 MB） |
| `GET /api/slice/:jobId` | 轮询任务状态（`slicing` / `ready` / `failed` / `cancelled`）与 `MovieSlicePackageV2` 结果 |
| `DELETE /api/slice/:jobId` | 取消进行中的切片任务（即时中止 AI HTTP 请求；终态返回 `409 JOB_CONFLICT`） |

---

## 6. 局域网安全边界

- **严格扩展名白名单**：`/media/*` 仅放行 `.mp4`、`.m4a`、`.mp3`、`.mov`、`.aac`、`.wav`；请求 `.srt` / `.ass` / `.json` / `.env` 或目录列表一律返回 `403 MEDIA_FORBIDDEN`。
- **防路径穿越与隐藏文件**：显式启用 `dotfiles: 'deny'`、`index: false`、`list: false`，拒绝 `..`、URL 编码穿越（`%2e%2e`）、反斜杠、空字节及符号链接越界。
- **收敛 CORS**：仅允许无 `Origin` 原生 App、`localhost`、`*.local` 与 RFC1918 私有局域网网段，拒绝公网恶意站点探测本机端口。
- **脱敏错误响应**：`/health` 与 5xx 错误均不返回宿主机路径、密钥或堆栈信息。

---

## 7. 开发与测试命令

```bash
npm run typecheck   # TypeScript 严格类型检查 (tsc --noEmit)
npm test            # 运行单元测试（srtParser / sceneSplitter / server / sliceApi）
npm run build       # 编译输出至 dist/
```
