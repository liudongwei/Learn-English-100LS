# 100LS API 端点契约 v1（单一来源）

# 消费方：@qa 接口用例骨架（payload 断言锚点）、@frontend 请求层类型定义
# 纪律：与 errors.yaml 同级——任何端点变更必须 bump version 并同步生成物
# 架构：本地优先 + 可选鉴权（决策 v5）
#   - 核心端点无鉴权；AsyncStorage 为本地事实源，云端仅镜像
#   - 导入流程归属按 QA 默认口径 = 本地（v1 口径），待 @pm 随 PRD v0.2 回填终确认

version: 3  # v3: E4 未知 movieId 裁定为 422 M0101（对齐 errors.yaml 单一来源）、409 错误体定形 { code, message, currentVersion }

timeFormat: "ISO 8601（如 2026-12-05T14:30:00+08:00），所有时间字段一律此格式"

endpoints:

  - id: GET /movies
    method: GET
    auth: none
    summary: 影片库列表（含进度摘要）
    request:
      query:
        sort: "updatedAt | title"   # 缺省 updatedAt
    success:
      data:
        type: array
        item:
          movieId: string          # 影片唯一 id（如 notting-hill）
          title: string            # 中文名
          titleEn: string         # 英文名
          durationMs: number
          totalScenes: number
          totalCues: number
          updatedAt: string       # ISO 8601，最后进度写入时间
          progressSummary:
            lastSceneIndex: number    # 断点：本遍位置
            lastPassNumber: number   # 断点：已刷遍数（与 lastSceneIndex 分开展示，需求 4）
            completedSceneCount: number  # 已完成场景数（数字条四态数据源）
            weakCueCount: number     # 薄弱句计数（首页入口 + 底栏角标同源）
    errors: [400, 404]

  - id: GET /movies/{movieId}/content
    method: GET
    auth: none
    summary: 单影片完整内容（Scene/Cue/KeyExpression）
    success:
      data:
        version: 1                # 内容包版本（与 API 规范 version 无关）
        movieId: string
        title: string
        titleEn: string
        durationMs: number
        totalCues: number
        totalScenes: number
        generatedAt: string       # ISO 8601
        scenes:
          type: array
          item:
            id: string
            index: number            # 0 基，与 progress.sceneIndex 同基数
            title: string
            titleEn: string
            summary: string
            startMs: number
            endMs: number
            durationSec: number
            cueStartIndex: number
            cueEndIndex: number
            cueCount: number
            keyExpressions:
              type: array
              item:
                phrase: string
                meaning: string
                workplaceExample: string
        cues:
          type: array
          item:
            id: number
            startMs: number
            endMs: number
            en: string
            zh: string            # 可选
            isLyric: boolean
    errors: [404]

  - id: GET /movies/{movieId}/progress
    method: GET
    auth: none
    summary: 读取单影片学习进度
    success:
      data:
        movieId: string
        scenes:
          type: array
          item:
            sceneIndex: number       # 0 基
            passNumber: number
            stageId: string       # blind|zhProof|enFocus|shadowing|internalize
            cueIndex: number
            currentTimeMs: number
            weakCueIds: number[]  # 薄弱句 cue id 列表
        updatedAt: string
    errors: [404]

  - id: POST /movies/{movieId}/progress
    method: POST
    auth: none
    summary: 写入学习进度（断点 + 薄弱句）
    request:
      body:
        sceneIndex: number
        passNumber: number        # 1–100
        stageId: string           # 5 档 stage id 之一
        cueIndex: number
        currentTimeMs: number
        weakCueIds: number[]      # 幂等全量替换语义
    success:
      data:
        updatedAt: string
    errors:
      - 422: movieId 无法解析为影片库内条目（字段级 M0101，errors.yaml 单一来源——裁定维持 422，endpoints v2 的 404 表述作废）
      - 422: sceneIndex 越界（P0101）/ passNumber 越界（P0102）/ stageId 非法（P0103）/ weakCueIds 含非法 cue（W0101）
      - 409: 并发写冲突或镜像版本落后，需拉取最新后重试——错误体 { code, message, currentVersion }（非字段级，fields 不适用）

  - id: GET /media/{movieId}
    method: GET
    auth: none
    summary: 媒体分发（视频/音频，HTTP Range 206 支持）
    request:
      query:
        kind: "video | audio"    # 缺省 video
    success:
      data:
        url: string              # 签名/直链，客户端直接交给播放器
        expiresAt: string        # ISO 8601，签名 URL 过期时间
    errors:
      - 404: 影片或媒体不存在
      - 503: 媒体暂不可用（瞬时，semantic: warning，恢复后重试即成功）

notes:
  - sceneIndex 基数（v2 钉死）：契约内 sceneIndex 一律 0 基；v1 fixture（ccf55f3）的 scene.index 为 1 基，v1→v2 迁移映射 = v2.sceneIndex = v1.scene.index − 1；@frontend 显示层 helper 按同一映射反转换（展示层 1 基），@qa M2 用例按此验收
  - 视频/音频切换与上下场景切换是纯客户端行为（"三不变"：currentTime/cueIndex/passNumber 深等于切换前），无端点消费
  - 导入流程当前按本地口径（媒资来源 → 场景数据 → 预览确认走 AsyncStorage）；若 PRD v0.2 定为云端，届时新增导入端点族，本文件 bump version 并补 errors.yaml 导入校验/冲突码
