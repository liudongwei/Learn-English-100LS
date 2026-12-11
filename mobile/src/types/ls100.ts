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
 * Mirrors `server/src/types.ts` to maintain strict cross-end type alignment.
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
 * Mirrors `server/src/types.ts`.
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

export type SubtitleMode = 'none' | 'zh' | 'en' | 'bilingual';

export type StageId =
  | 'blind'
  | 'zhProof'
  | 'enFocus'
  | 'shadowing'
  | 'internalize'
  | 'mastered';

export type PlayerMode = 'video' | 'audio';

export type SceneEndAction = 'pause' | 'loop' | 'next';

export type AppTab = 'home' | 'library' | 'weak' | 'mine';

export type FilmSource = 'builtin' | 'api' | 'srt';

export type FilmSliceStatus = 'ready' | 'slicing' | 'failed';

export type FilmMediaSource = 'local' | 'lan';

export interface WeakCueRecord {
  cueId: number;
  sceneId: string;
  sceneTitle: string;
  startMs: number;
  en: string;
  zh?: string;
  peekCount: number;
  updatedAt: number;
}

export interface MediaSourceConfig {
  videoUri?: string;
  videoName?: string;
  audioUri?: string;
  audioName?: string;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  maskEnabled: boolean;
  maskHeight: number;
}

export type BucketRange = [number, number];

export interface SceneProgressSnapshot {
  /** 场景内相对位置（毫秒，0 = scene.startMs） */
  positionMs: number;
  /** 压缩后的已听秒桶闭区间，例如 [[0, 18], [30, 65]] */
  coveredRanges: BucketRange[];
  /** 已计算好的覆盖率百分比（0..100） */
  coveragePct: number;
  updatedAt: number;
}

export interface LastSessionState {
  sceneId: string;
  mode: PlayerMode;
  updatedAt: number;
}

/** SQLite `films` 表实体（本地媒资仅存相对路径，运行时动态拼装 Documents 根路径） */
export interface FilmRecord {
  id: string;
  title: string;
  titleEn?: string;
  source: FilmSource;
  sliceStatus: FilmSliceStatus;
  sliceError?: string;
  mediaSource: FilmMediaSource;
  localVideoRelPath?: string;
  localAudioRelPath?: string;
  localVideoName?: string;
  localAudioName?: string;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  maskEnabled: boolean;
  maskHeight: number;
  durationMs: number;
  totalScenes: number;
  totalSentences: number;
  aiEnriched: boolean;
  createdAt: number;
}

export interface FilmSummary extends FilmRecord {
  completedPasses: number;
  avgWatch: string;
  overallPct: number;
  masteredScenes: number;
  weakCount: number;
}

export interface FilmSceneProgressRow {
  filmId: string;
  sceneNo: number;
  positionMs: number;
  coveredRanges: BucketRange[];
  coveragePct: number;
  completed: number;
  updatedAt: number;
}

export interface WeakSentenceRecord {
  id: number;
  filmId: string;
  sceneNo: number;
  cueId?: number;
  sentenceNo: number;
  absTimeMs: number;
  en: string;
  zh?: string;
  peekCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AppStateRecord {
  activeFilmId: string | null;
  lastSceneNo: number | null;
  lastMode: PlayerMode;
  defaultSpeed: number;
  defaultPauseSec: number;
  sceneEndAction: SceneEndAction;
  skipLyrics: boolean;
  schemaVersion: number;
}

export interface LoadedFilmData {
  film: FilmRecord;
  movieData: Movie100LSData;
  progressBySceneNo: Record<number, FilmSceneProgressRow>;
  weakSentences: WeakSentenceRecord[];
}

export interface BackupFilmEntry {
  id: string;
  title: string;
  titleEn?: string;
  source: FilmSource;
  mediaSource: FilmMediaSource;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  maskEnabled: boolean;
  maskHeight: number;
  durationMs: number;
  totalScenes: number;
  totalSentences: number;
  aiEnriched: boolean;
  createdAt: number;
  /** 非内置影片附带场景与台词以确保完整恢复；内置片按 id 从本地内置包水合 */
  scenes?: MovieScene[];
  cues?: SubtitleCue[];
}

export interface BackupSceneProgressEntry {
  filmId: string;
  sceneNo: number;
  positionMs: number;
  coveredRanges: BucketRange[];
  coveragePct: number;
  completed: number;
  updatedAt: number;
}

export interface BackupWeakSentenceEntry {
  filmId: string;
  sceneNo: number;
  cueId?: number;
  sentenceNo: number;
  absTimeMs: number;
  en: string;
  zh?: string;
  peekCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProgressBackupV2 {
  schemaVersion: 2;
  app: '100ls-mobile';
  exportedAt: string;
  appState: Omit<AppStateRecord, 'schemaVersion' | 'skipLyrics'> & {
    skipLyrics?: boolean;
  };
  films: BackupFilmEntry[];
  sceneProgress: BackupSceneProgressEntry[];
  weakSentences: BackupWeakSentenceEntry[];
}

export interface BackupValidationResult {
  ok: boolean;
  backup?: ProgressBackupV2;
  error?: string;
  summary?: {
    filmCount: number;
    progressCount: number;
    weakCount: number;
    exportedAt: string;
  };
}
