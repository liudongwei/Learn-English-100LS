# 100LS 服务端 API 与跨端数据交换契约（v2.0 / Phase 3 已生效）

> **文档状态**：Phase 3 正式生效（对应 `P3-BE-01`）  
> **维护角色**：后端 / 数据管线工程师（`backend-engineer`）  
> **适用端**：`server/`（Fastify 5 + Node.js ESM）与 `mobile/`（Expo / React Native）  
> **关联基线**：[prototype-v6-project-plan.md](file:///d:/Datas/AI_wwwroot/100LS/docs/prd/prototype-v6-project-plan.md)、[types.ts](file:///d:/Datas/AI_wwwroot/100LS/server/src/types.ts)、[server.ts](file:///d:/Datas/AI_wwwroot/100LS/server/src/server.ts)、[sliceJobs.ts](file:///d:/Datas/AI_wwwroot/100LS/server/src/sliceJobs.ts)、[100ls-design-tokens.json](file:///d:/Datas/AI_wwwroot/100LS/design/tokens/100ls-design-tokens.json)

---

## 1. 架构定位与能力边界

- **移动端（`mobile/`）完全离线优先**：内置影片与用户导入的本地音视频、SQLite 进度数据在无服务端时可完整独立运行。
- **服务端（`server/`）定位为可选局域网伴侣服务**，现已全量生效以下三大能力：
  1. **安全 HTTP Range 206 流媒体（`/media/*`）**：局域网直连播放本地 MP4/M4A/MP3，省手机存储；
  2. **多影片自动发现与结构化分发（`GET /api/movies`、`GET /api/movies/:movieId`）**：自动扫描 `server/data/*.100ls.json` 并匹配 `MEDIA_DIR` 白名单音视频相对流地址；
  3. **在线异步字幕切片与 AI 增强（`POST /api/slice`、`GET /api/slice/:jobId`、`DELETE /api/slice/:jobId`）**：复用清洗后的 `srtParser` 与 `sceneSplitter`，支持 `AbortSignal` 实时取消与 `MovieSlicePackageV2` 标准输出。

---

## 2. 统一错误体与 HTTP 状态码语义

所有非 2xx 响应均返回结构化脱敏 JSON（**严禁泄露宿主机绝对路径、API Key 或内部堆栈**），状态码语义严格对齐 `design/tokens/100ls-design-tokens.json` 中 `color.apiStatusToSemantic`：

```ts
export interface ApiErrorResponse {
  ok: false;
  code: string;
  message: string;
  /** 兼容 v1 客户端读取 res.error，与 message 保持一致 */
  error: string;
}
```

| HTTP 状态码 | 前端语义色 (`apiStatusToSemantic`) | 标准 `code` 枚举 | 说明 |
| :---: | :---: | :--- | :--- |
| `200` / `202` / `206` | `success` | — | 正常返回、异步任务已受理或 Range 206 分片流式响应 |
| `400` | `neutral` / `error` | `INVALID_MOVIE_ID`、`INVALID_PAYLOAD` | 参数格式不合法或必填字段缺失 |
| `401` / `403` | `error` | `MEDIA_FORBIDDEN`、`UNAUTHORIZED` | 拒绝非媒体后缀、隐藏文件（dotfiles）、目录遍历或越界访问 |
| `404` | `neutral` | `MOVIE_NOT_FOUND`、`NOT_FOUND`、`JOB_NOT_FOUND` | 影片 JSON、媒体文件或异步任务不存在/已过期 |
| `409` | `warning` | `JOB_CONFLICT` | 对终态任务（`ready` / `failed` / `cancelled`）重复取消 |
| `413` | `error` | `PAYLOAD_TOO_LARGE` | 字幕文本或请求体超过 5 MB 限制 |
| `416` | `neutral` | `RANGE_NOT_SATISFIABLE` | HTTP Range 越界（由 `@fastify/static` 自动返回） |
| `422` | `error` | `UNPROCESSABLE_SRT` | `srtText` 无法解析出任何有效英文/双语字幕条目 |
| `500` | `error` | `DATA_CORRUPTED`、`SLICE_FAILED`、`INTERNAL_ERROR` | 服务端数据损坏或内部异常（统一脱敏文案） |

---

## 3. 跨端共享 TypeScript 类型契约（`server/src/types.ts`）

### 3.1 `MovieSlicePackageV2`（兼容 v1 与旧 `letter`）

```ts
export interface SubtitleCue {
  id: number;        // 1-indexed 递增编号
  startMs: number;   // 起始时间（毫秒）
  endMs: number;     // 结束时间（毫秒，严格 > startMs）
  en: string;        // 纯英文对白（禁止回填纯中文屏幕注释）
  zh?: string;       // 可选中文翻译
  isLyric: boolean;  // 歌词标识（♪）
}

export interface KeyExpression {
  phrase: string;            // 原片地道表达
  meaning: string;           // 中文含义与语音/语境提示
  workplaceExample: string;  // 职场改写例句（英文+中文）
}

export interface MovieSliceSceneV2 {
  scene_no: number;          // 标准主键（1-indexed 整数）
  id?: string;               // 兼容 v1 字段（如 "scene-01"）
  letter?: string;           // 兼容旧原型字段（如 "A".."Z"）
  title?: string;
  titleEn?: string;
  summary?: string;
  startMs?: number;
  endMs?: number;
  durationSec?: number;
  sentences?: number;        // 句数（兼容 cueCount / lines）
  cueCount?: number;
  cueStartIndex?: number;
  cueEndIndex?: number;
  keyExpressions?: KeyExpression[];
}

export interface MovieSlicePackageV2 {
  schemaVersion: 2;
  movieId?: string;
  title: string;
  titleEn?: string;
  durationMs?: number;
  totalCues?: number;
  totalScenes?: number;
  generatedAt?: string;      // ISO-8601 UTC 时间戳
  aiEnriched?: boolean;
  scenes: MovieSliceSceneV2[];
  cues?: SubtitleCue[];      // 可选；完整影片包附带双语台词
}
```

### 3.2 服务发现与异步切片共享类型

```ts
export interface HealthCapabilities {
  mediaStreaming: boolean;
  rangeRequests: boolean;
  moviesApi: boolean;
  asyncSliceApi: boolean;
  ai: boolean;
}

export interface HealthResponse {
  ok: true;
  version: string;
  capabilities: HealthCapabilities;
}

export interface MovieMediaLinks {
  videoUrl?: string;
  audioUrl?: string;
}

export interface MovieListItem {
  slug: string;
  movieId: string;
  title: string;
  titleEn?: string;
  schemaVersion: 1 | 2;
  totalScenes: number;
  totalCues: number;
  durationMs: number;
  aiEnriched: boolean;
  dataUrl: string;
  media: MovieMediaLinks;
}

export interface MovieListResponse {
  ok: true;
  movies: MovieListItem[];
}

export type SliceJobStatus = 'slicing' | 'ready' | 'failed' | 'cancelled';
export type SliceJobStage = 'parsing' | 'splitting' | 'ai_enriching' | 'done';

export interface SliceJobProgress {
  stage: SliceJobStage;
  completedBatches: number;
  totalBatches: number;
}

export interface SliceJobRequest {
  movieId?: string;
  title: string;
  titleEn?: string;
  srtText: string;
  zhSrtText?: string;
  targetScenes?: number;
  useAi?: boolean;
}

export interface SliceJobError {
  code: string;
  message: string;
}

export interface SliceJobCreateResponse {
  ok: true;
  jobId: string;
  status: SliceJobStatus;
  createdAt: string;
}

export interface SliceJobResponse {
  ok: true;
  jobId: string;
  status: SliceJobStatus;
  createdAt: string;
  updatedAt: string;
  progress: SliceJobProgress;
  result: MovieSlicePackageV2 | null;
  error: SliceJobError | null;
}

export interface SliceJobCancelResponse {
  ok: true;
  jobId: string;
  status: 'cancelled';
}
```

### 3.3 向下兼容与导入解析规则

| 兼容维度 | 标准字段 | 允许的兼容别名 / 输入形态 | 归一化规则 |
| :--- | :--- | :--- | :--- |
| 顶层包裹 | `MovieSlicePackageV2` (`schemaVersion: 2`) | v1 `Movie100LSData` (`version: 1`) 或裸 `scenes` 数组 | 若存在 `version: 1` 且无 `schemaVersion`，将 `scene.index` 映射为 `scene_no`；裸数组包装为 `title = "导入影片"` |
| 场景编号 | `scene_no` | `sceneNo` / `index` / `scene` / `letter` / `id` | 优先取正整数 `scene_no`/`sceneNo`/`index`；`letter` 为数字串直接转整数，为 `A–Z` 按序转 `1–26`；`id` 如 `scene-01` 提取尾部数字 |
| 起止时间 | `startMs` / `endMs` | `startSec` / `endSec`、`"MM:SS"`、`"HH:MM:SS"` | 秒数 `× 1000`；时间字符串按毫秒解析 |
| 句数统计 | `sentences` | `cueCount` / `lines` | 优先取 `sentences ?? cueCount ?? lines`，若有 `cues` 则以实际归属条数为准 |
| 字幕纯度 | `cue.en` | — | `srtParser` 保证 `en` 不含纯中文屏幕注释，同行中英混排自动拆分至 `en` 与 `zh` |

---

## 4. 全量生效 HTTP 接口清单

### 4.1 `GET /health`

供移动端局域网一键连通性探测与能力协商。**严禁返回宿主机本地路径或 API Key**。

- **响应 `200 OK`**（`HealthResponse`）：
  ```json
  {
    "ok": true,
    "version": "0.1.0",
    "capabilities": {
      "mediaStreaming": true,
      "rangeRequests": true,
      "moviesApi": true,
      "asyncSliceApi": true,
      "ai": false
    }
  }
  ```

### 4.2 `GET /media/:filepath`（支持 `HEAD` 与 HTTP Range `206`）

提供局域网本地音视频流式传输，保障 iOS `AVPlayer` / Android `ExoPlayer` 无卡顿 `seek`。

- **支持请求头**：`Range: bytes=<start>-<end>`
- **MIME 白名单映射**：`.mp4` (`video/mp4`)、`.m4a` (`audio/mp4`)、`.mp3` (`audio/mpeg`)、`.mov` (`video/quicktime`)、`.aac` (`audio/aac`)、`.wav` (`audio/wav`)。
- **强制安全边界**：
  1. 非白名单扩展名（`.srt` / `.ass` / `.json` / `.env` / `.txt` 等）返回 `403 MEDIA_FORBIDDEN`；
  2. 显式禁止隐藏文件（`dotfiles: 'deny'`）、目录列表（`list: false`、`index: false`）与路径穿越（`..`、`%2e%2e`、`\`、`\0`、符号链接逃逸），一律返回 `403 MEDIA_FORBIDDEN`；
  3. 合法白名单路径文件不存在返回 `404 NOT_FOUND`；
  4. CORS 仅放行无 `Origin` 原生客户端、`localhost`、`127.0.0.1`、`[::1]`、`*.local`、RFC1918 私有局域网 IP、`exp://` 与 `CORS_ALLOWED_ORIGINS` 白名单，拒绝公网任意恶意站点。

### 4.3 `GET /api/movies`

异步扫描 `DATA_DIR` 下 `*.100ls.json` 与 `MEDIA_DIR` 下白名单音视频文件，按 `slug` 或 `movieId` 自动匹配相对流地址（**绝不暴露宿主机绝对路径**）。单个损坏 JSON 会记录告警并跳过，不阻塞其余影片返回。

- **响应 `200 OK`**（`MovieListResponse`）：
  ```json
  {
    "ok": true,
    "movies": [
      {
        "slug": "notting-hill",
        "movieId": "notting-hill-1999",
        "title": "诺丁山",
        "titleEn": "Notting Hill (1999)",
        "schemaVersion": 1,
        "totalScenes": 29,
        "totalCues": 1784,
        "durationMs": 7192330,
        "aiEnriched": false,
        "dataUrl": "/api/movies/notting-hill",
        "media": {
          "videoUrl": "/media/notting-hill.mp4",
          "audioUrl": "/media/notting-hill.m4a"
        }
      }
    ]
  }
  ```
- **匹配优先级**：视频 `.mp4` > `.mov`；音频 `.m4a` > `.mp3` > `.aac` > `.wav`。

### 4.4 `GET /api/movies/:movieId`

异步读取并返回对应 `<movieId>.100ls.json`（按文件 `mtimeMs` 内存缓存）。

- **路径参数**：`movieId` 必须匹配 `^[a-zA-Z0-9_-]{1,64}$`。
- **成功响应 `200 OK`**：`Movie100LSData`（v1）或 `MovieSlicePackageV2`（v2）。
- **异常响应**：`400 INVALID_MOVIE_ID`、`404 MOVIE_NOT_FOUND`、`500 DATA_CORRUPTED`。

### 4.5 `POST /api/slice`

提交字幕文本发起异步场景切分（可选 AI 增强），立即返回 `202 Accepted` 与 `jobId`。

- **请求体**（`SliceJobRequest`，`srtText + zhSrtText` 上限 5 MB）：
  ```json
  {
    "movieId": "before-sunrise",
    "title": "爱在黎明破晓前",
    "titleEn": "Before Sunrise (1995)",
    "srtText": "1\n00:00:12,000 --> 00:00:15,500\nDo you have any idea what they were arguing about?\n你知道他们在吵什么吗？\n",
    "zhSrtText": "",
    "targetScenes": 25,
    "useAi": false
  }
  ```
- **字段校验规则**：
  - `title`：必填非空字符串（1–200 字符）
  - `titleEn`：可选字符串（≤ 200 字符）
  - `movieId`：可选，须匹配 `^[a-zA-Z0-9_-]{1,64}$`
  - `srtText`：必填非空字符串
  - `zhSrtText`：可选字符串（独立中文字幕轨，通过 `mergeChineseCues` 合并）
  - `targetScenes`：可选整数 `1–200`（默认 `25`）
  - `useAi`：可选布尔值（默认 `false`；若为 `true` 但服务端未配置 `OPENAI_API_KEY`，则自动降级为确定性切分且 `aiEnriched: false`）
- **成功响应 `202 Accepted`**（`SliceJobCreateResponse`）：
  ```json
  {
    "ok": true,
    "jobId": "slice_9f4c2a7e1b083d54",
    "status": "slicing",
    "createdAt": "2026-12-11T02:20:00.000Z"
  }
  ```
- **错误响应**：
  - `400 INVALID_PAYLOAD`：字段缺失或类型/范围非法
  - `413 PAYLOAD_TOO_LARGE`：字幕文本或请求体超过 5 MB 上限
  - `422 UNPROCESSABLE_SRT`：`srtText` 解析后 0 条有效英文/双语字幕

### 4.6 `GET /api/slice/:jobId`

轮询切片任务状态、进度及最终 `MovieSlicePackageV2` 结果。终态任务默认在内存中保留 30 分钟后自动清理（TTL）。

- **响应 `200 OK`**（`SliceJobResponse`）：
  ```json
  {
    "ok": true,
    "jobId": "slice_9f4c2a7e1b083d54",
    "status": "ready",
    "createdAt": "2026-12-11T02:20:00.000Z",
    "updatedAt": "2026-12-11T02:20:00.120Z",
    "progress": {
      "stage": "done",
      "completedBatches": 0,
      "totalBatches": 0
    },
    "result": {
      "schemaVersion": 2,
      "movieId": "before-sunrise",
      "title": "爱在黎明破晓前",
      "titleEn": "Before Sunrise (1995)",
      "durationMs": 15500,
      "totalCues": 1,
      "totalScenes": 1,
      "generatedAt": "2026-12-11T02:20:00.120Z",
      "aiEnriched": false,
      "scenes": [
        {
          "scene_no": 1,
          "id": "scene-01",
          "title": "Scene 1 · 00:12",
          "titleEn": "Scene 1 (00:12 - 00:15)",
          "summary": "你知道他们在吵什么吗？...",
          "startMs": 12000,
          "endMs": 15500,
          "durationSec": 4,
          "sentences": 1,
          "cueCount": 1,
          "cueStartIndex": 0,
          "cueEndIndex": 0,
          "keyExpressions": []
        }
      ],
      "cues": [
        {
          "id": 1,
          "startMs": 12000,
          "endMs": 15500,
          "en": "Do you have any idea what they were arguing about?",
          "zh": "你知道他们在吵什么吗？",
          "isLyric": false
        }
      ]
    },
    "error": null
  }
  ```
- **异常响应**：`404 JOB_NOT_FOUND`（任务不存在、ID 格式非法或已过 TTL 清理）。

### 4.7 `DELETE /api/slice/:jobId`

取消进行中的切片任务，通过 `AbortController` 立即中止未完成的 AI HTTP 请求。

- **响应 `200 OK`**（`SliceJobCancelResponse`）：
  ```json
  {
    "ok": true,
    "jobId": "slice_9f4c2a7e1b083d54",
    "status": "cancelled"
  }
  ```
- **异常响应**：
  - `404 JOB_NOT_FOUND`：任务不存在或已过期
  - `409 JOB_CONFLICT`：任务已处于终态（`ready` / `failed` / `cancelled`），无法再次取消

---

## 5. 环境变量与部署安全约束

| 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `3001` | 监听端口（须为 `1–65535` 整数，留空自动回退 `3001`） |
| `MEDIA_DIR` | `<server>/media` | 音视频根目录（支持相对或绝对路径，留空自动回退 `<server>/media`） |
| `CORS_ALLOWED_ORIGINS` | 空 | 逗号分隔的额外允许跨域来源 |
| `OPENAI_API_KEY` | 空 | 仅 `--ai` 或 `POST /api/slice` 中 `useAi: true` 时使用，严禁提交 Git |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible 接口基址 |
| `OPENAI_MODEL` | `gpt-4o-mini` | AI 场景增强模型名称 |
