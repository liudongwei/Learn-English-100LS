export interface SubtitleCue {
  id: number;
  startMs: number;
  endMs: number;
  en: string;
  zh?: string;
  isLyric: boolean;
}

export interface KeyExpression {
  phrase: string;
  meaning: string;
  workplaceExample: string;
}

export interface MovieScene {
  id: string;
  index: number;
  title: string;
  titleEn: string;
  summary: string;
  startMs: number;
  endMs: number;
  durationSec: number;
  cueStartIndex: number;
  cueEndIndex: number;
  cueCount: number;
  keyExpressions: KeyExpression[];
}

export interface Movie100LSData {
  version: 1;
  movieId: string;
  title: string;
  titleEn: string;
  durationMs: number;
  totalCues: number;
  totalScenes: number;
  generatedAt: string;
  aiEnriched: boolean;
  scenes: MovieScene[];
  cues: SubtitleCue[];
}

/**
 * Standardized v2 scene entry for cross-end exchange (`MovieSlicePackageV2`).
 * Uses 1-indexed integer `scene_no` as canonical primary key while retaining
 * optional legacy identifiers (`id`, `letter`) for backward compatibility.
 */
export interface MovieSliceSceneV2 {
  scene_no: number;
  id?: string;
  letter?: string;
  title?: string;
  titleEn?: string;
  summary?: string;
  startMs?: number;
  endMs?: number;
  durationSec?: number;
  sentences?: number;
  cueCount?: number;
  cueStartIndex?: number;
  cueEndIndex?: number;
  keyExpressions?: KeyExpression[];
}

/**
 * Standardized v2 movie slice package exchanged between server and mobile.
 * Backward compatible with v1 `Movie100LSData` and prototype minimal scene JSON.
 */
export interface MovieSlicePackageV2 {
  schemaVersion: 2;
  movieId?: string;
  title: string;
  titleEn?: string;
  durationMs?: number;
  totalCues?: number;
  totalScenes?: number;
  generatedAt?: string;
  aiEnriched?: boolean;
  scenes: MovieSliceSceneV2[];
  cues?: SubtitleCue[];
}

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
  /** Route and filename slug matching `GET /api/movies/:slug` (e.g. "notting-hill"). */
  slug: string;
  /** Logical movie identifier from package metadata (e.g. "notting-hill-1999"). */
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

export interface ApiErrorResponse {
  ok: false;
  code: string;
  message: string;
  /** Retained for v1 clients reading `res.error`; mirrors `message`. */
  error: string;
}
