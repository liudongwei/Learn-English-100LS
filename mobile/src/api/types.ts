// Payload types — single source: server/api-spec/endpoints.md @ 9ca7877 (decision v10).
// Content payload reuses v1 types/ls100.ts shapes (Scene/Cue/KeyExpression) so the
// v1 fixture baseline and the v2 contract stay one type apart, not two.

import type { Movie100LSData } from '../types/ls100';

/** GET /movies — item of data (list + progress summary, decision v4 split). */
export interface MovieSummary {
  movieId: string;
  title: string;
  titleEn: string;
  durationMs: number;
  totalScenes: number;
  totalCues: number;
  updatedAt: string; // ISO 8601
  progressSummary: {
    lastSceneIndex: number; // 断点：本遍位置
    lastPassNumber: number; // 断点：已刷遍数（与 lastSceneIndex 分开展示，需求 4）
    completedSceneCount: number; // 数字条四态数据源
    weakCueCount: number; // 首页入口 + 底栏角标同源
  };
}

/** GET /movies/{movieId}/progress — item of data. */
export interface ProgressEntry {
  /** 0-based per v2 contract (endpoints.md @ 5cc0982); display via sceneIndexToDisplay(). */
  sceneIndex: number;
  passNumber: number; // 1–100
  stageId: string; // blind|zhProof|enFocus|shadowing|internalize
  cueIndex: number;
  currentTimeMs: number;
  weakCueIds: number[]; // 薄弱句 cue id 列表
}

export interface ProgressData {
  movieId: string;
  scenes: ProgressEntry[];
  updatedAt: string; // ISO 8601
}

/** POST /movies/{movieId}/progress — request body. */
export interface ProgressWriteBody {
  /** 0-based per v2 contract (endpoints.md @ 5cc0982). */
  sceneIndex: number;
  passNumber: number;
  stageId: string;
  cueIndex: number;
  currentTimeMs: number;
  weakCueIds: number[]; // 幂等全量替换语义
}

/** GET /media/{movieId} — data. */
export interface MediaData {
  url: string;
  expiresAt: string; // ISO 8601
}

/** Success envelope meta (list endpoints only). */
export interface ApiMeta {
  page?: number;
  pageSize?: number;
  total?: number;
}

export type MovieContent = Movie100LSData; // shape-compatible with the v1 bundled JSON
