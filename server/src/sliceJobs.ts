import crypto from 'node:crypto';
import { mergeChineseCues, parseSrt } from './srtParser.js';
import {
  enrichScenesWithAi,
  splitIntoScenes,
  type AiConfig,
} from './sceneSplitter.js';
import type {
  MovieScene,
  MovieSlicePackageV2,
  MovieSliceSceneV2,
  SliceJobCancelResponse,
  SliceJobCreateResponse,
  SliceJobError,
  SliceJobProgress,
  SliceJobRequest,
  SliceJobResponse,
  SliceJobStatus,
  SubtitleCue,
} from './types.js';

export const MAX_SLICE_TEXT_BYTES = 5 * 1024 * 1024; // 5 MiB
export const DEFAULT_SLICE_JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const DEFAULT_MAX_SLICE_JOBS = 100;

const MOVIE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const JOB_ID_RE = /^slice_[a-f0-9]{16}$/;

export interface NormalizedSliceJobRequest {
  movieId?: string;
  title: string;
  titleEn?: string;
  srtText: string;
  zhSrtText?: string;
  targetScenes: number;
  useAi: boolean;
}

export type PayloadValidationResult =
  | { ok: true; data: NormalizedSliceJobRequest }
  | {
      ok: false;
      statusCode: 400 | 413;
      code: 'INVALID_PAYLOAD' | 'PAYLOAD_TOO_LARGE';
      message: string;
    };

export type CreateJobResult =
  | { ok: true; response: SliceJobCreateResponse }
  | {
      ok: false;
      statusCode: 422;
      code: 'UNPROCESSABLE_SRT';
      message: string;
    };

export type CancelJobResult =
  | { kind: 'cancelled'; response: SliceJobCancelResponse }
  | { kind: 'not_found' }
  | { kind: 'conflict'; currentStatus: SliceJobStatus };

export type AiEnricherFn = (
  scenes: MovieScene[],
  cues: SubtitleCue[],
  config: AiConfig
) => Promise<MovieScene[]>;

export type AiRuntimeConfig = Omit<
  AiConfig,
  'movieTitle' | 'movieTitleEn' | 'signal' | 'onBatchProgress'
>;

export interface SliceJobManagerOptions {
  /** Retention period for terminal jobs in ms (default: 30 min). */
  ttlMs?: number;
  /** Maximum number of jobs retained in memory (default: 100). */
  maxJobs?: number;
  /** Maximum combined UTF-8 byte length of `srtText` + `zhSrtText` (default: 5 MiB). */
  maxTextBytes?: number;
  /** Provider for OpenAI-compatible credentials (returns null when AI is not configured). */
  aiConfigProvider?: () => AiRuntimeConfig | null;
  /** Optional custom AI enricher (for dependency injection / unit testing). */
  enrichScenes?: AiEnricherFn;
  /** Optional async hook executed before scene splitting (for testing latency/cancellation). */
  beforeSplitHook?: (signal: AbortSignal) => Promise<void>;
}

interface InternalSliceJob {
  jobId: string;
  status: SliceJobStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt: number | null;
  progress: SliceJobProgress;
  result: MovieSlicePackageV2 | null;
  error: SliceJobError | null;
  abortController: AbortController;
}

export function isValidJobId(jobId: string): boolean {
  return JOB_ID_RE.test(jobId);
}

export function validateSliceJobPayload(
  body: unknown,
  maxTextBytes = MAX_SLICE_TEXT_BYTES
): PayloadValidationResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Request body must be a JSON object.',
    };
  }

  const raw = body as Partial<Record<keyof SliceJobRequest, unknown>>;

  if (typeof raw.title !== 'string' || !raw.title.trim()) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Field "title" is required and must be a non-empty string.',
    };
  }
  const title = raw.title.trim();
  if (title.length > 200) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Field "title" must not exceed 200 characters.',
    };
  }

  let titleEn: string | undefined;
  if (raw.titleEn !== undefined) {
    if (typeof raw.titleEn !== 'string') {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Field "titleEn" must be a string.',
      };
    }
    const trimmed = raw.titleEn.trim();
    if (trimmed.length > 200) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Field "titleEn" must not exceed 200 characters.',
      };
    }
    titleEn = trimmed || undefined;
  }

  let movieId: string | undefined;
  if (raw.movieId !== undefined) {
    if (typeof raw.movieId !== 'string' || !MOVIE_ID_RE.test(raw.movieId.trim())) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message:
          'Field "movieId" must contain only alphanumeric characters, hyphens, and underscores (1-64 chars).',
      };
    }
    movieId = raw.movieId.trim();
  }

  if (typeof raw.srtText !== 'string' || !raw.srtText.trim()) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_PAYLOAD',
      message: 'Field "srtText" is required and must be a non-empty string.',
    };
  }

  let zhSrtText: string | undefined;
  if (raw.zhSrtText !== undefined) {
    if (typeof raw.zhSrtText !== 'string') {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Field "zhSrtText" must be a string.',
      };
    }
    zhSrtText = raw.zhSrtText.trim() ? raw.zhSrtText : undefined;
  }

  const totalBytes =
    Buffer.byteLength(raw.srtText, 'utf-8') +
    (zhSrtText ? Buffer.byteLength(zhSrtText, 'utf-8') : 0);
  if (totalBytes > maxTextBytes) {
    return {
      ok: false,
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: `Subtitle text exceeds the maximum allowed size of ${Math.round(maxTextBytes / (1024 * 1024))} MB.`,
    };
  }

  let targetScenes = 25;
  if (raw.targetScenes !== undefined) {
    if (
      typeof raw.targetScenes !== 'number' ||
      !Number.isInteger(raw.targetScenes) ||
      raw.targetScenes < 1 ||
      raw.targetScenes > 200
    ) {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Field "targetScenes" must be an integer between 1 and 200.',
      };
    }
    targetScenes = raw.targetScenes;
  }

  let useAi = false;
  if (raw.useAi !== undefined) {
    if (typeof raw.useAi !== 'boolean') {
      return {
        ok: false,
        statusCode: 400,
        code: 'INVALID_PAYLOAD',
        message: 'Field "useAi" must be a boolean.',
      };
    }
    useAi = raw.useAi;
  }

  return {
    ok: true,
    data: {
      movieId,
      title,
      titleEn,
      srtText: raw.srtText,
      zhSrtText,
      targetScenes,
      useAi,
    },
  };
}

export function buildSlicePackageV2(params: {
  movieId?: string;
  title: string;
  titleEn?: string;
  scenes: MovieScene[];
  cues: SubtitleCue[];
  aiEnriched: boolean;
}): MovieSlicePackageV2 {
  const scenesV2: MovieSliceSceneV2[] = params.scenes.map((scene) => ({
    scene_no: scene.index,
    id: scene.id,
    title: scene.title,
    titleEn: scene.titleEn,
    summary: scene.summary,
    startMs: scene.startMs,
    endMs: scene.endMs,
    durationSec: scene.durationSec,
    sentences: scene.cueCount,
    cueCount: scene.cueCount,
    cueStartIndex: scene.cueStartIndex,
    cueEndIndex: scene.cueEndIndex,
    keyExpressions: scene.keyExpressions,
  }));

  const durationMs =
    params.cues.length > 0 ? params.cues[params.cues.length - 1].endMs : 0;

  return {
    schemaVersion: 2,
    movieId: params.movieId,
    title: params.title,
    titleEn: params.titleEn,
    durationMs,
    totalCues: params.cues.length,
    totalScenes: scenesV2.length,
    generatedAt: new Date().toISOString(),
    aiEnriched: params.aiEnriched,
    scenes: scenesV2,
    cues: params.cues,
  };
}

export function resolveEnvAiConfig(): AiRuntimeConfig | null {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1',
    model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
  };
}

function isAbortLikeError(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

export class SliceJobManager {
  private readonly jobs = new Map<string, InternalSliceJob>();
  private readonly ttlMs: number;
  private readonly maxJobs: number;
  private readonly maxTextBytes: number;
  private readonly aiConfigProvider: () => AiRuntimeConfig | null;
  private readonly enrichScenes: AiEnricherFn;
  private readonly beforeSplitHook?: (signal: AbortSignal) => Promise<void>;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;

  constructor(options: SliceJobManagerOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_SLICE_JOB_TTL_MS;
    this.maxJobs = options.maxJobs ?? DEFAULT_MAX_SLICE_JOBS;
    this.maxTextBytes = options.maxTextBytes ?? MAX_SLICE_TEXT_BYTES;
    this.aiConfigProvider = options.aiConfigProvider ?? resolveEnvAiConfig;
    this.enrichScenes = options.enrichScenes ?? enrichScenesWithAi;
    this.beforeSplitHook = options.beforeSplitHook;

    const intervalMs = Math.max(1_000, Math.min(this.ttlMs, 60_000));
    this.cleanupTimer = setInterval(() => this.pruneExpired(), intervalMs);
    this.cleanupTimer.unref();
  }

  getMaxTextBytes(): number {
    return this.maxTextBytes;
  }

  isAiAvailable(): boolean {
    return this.aiConfigProvider() !== null;
  }

  createJob(input: NormalizedSliceJobRequest): CreateJobResult {
    this.pruneExpired();

    const parsedCues = parseSrt(input.srtText);
    if (parsedCues.length === 0) {
      return {
        ok: false,
        statusCode: 422,
        code: 'UNPROCESSABLE_SRT',
        message:
          'No valid English or bilingual subtitle cues could be parsed from srtText.',
      };
    }

    const nowIso = new Date().toISOString();
    const jobId = `slice_${crypto.randomBytes(8).toString('hex')}`;
    const job: InternalSliceJob = {
      jobId,
      status: 'slicing',
      createdAt: nowIso,
      updatedAt: nowIso,
      finishedAt: null,
      progress: {
        stage: 'splitting',
        completedBatches: 0,
        totalBatches: 0,
      },
      result: null,
      error: null,
      abortController: new AbortController(),
    };

    this.jobs.set(jobId, job);
    this.enforceMaxJobs();

    // Schedule asynchronously so POST /api/slice returns 202 immediately
    setImmediate(() => {
      void this.executeJob(job, parsedCues, input);
    });

    return {
      ok: true,
      response: {
        ok: true,
        jobId,
        status: job.status,
        createdAt: job.createdAt,
      },
    };
  }

  getJob(jobId: string): SliceJobResponse | null {
    this.pruneExpired();
    if (!isValidJobId(jobId)) return null;
    const job = this.jobs.get(jobId);
    if (!job) return null;

    return {
      ok: true,
      jobId: job.jobId,
      status: job.status,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      progress: { ...job.progress },
      result: job.result,
      error: job.error ? { ...job.error } : null,
    };
  }

  cancelJob(jobId: string): CancelJobResult {
    this.pruneExpired();
    if (!isValidJobId(jobId)) return { kind: 'not_found' };
    const job = this.jobs.get(jobId);
    if (!job) return { kind: 'not_found' };

    if (job.status !== 'slicing') {
      return { kind: 'conflict', currentStatus: job.status };
    }

    job.status = 'cancelled';
    job.updatedAt = new Date().toISOString();
    job.finishedAt = Date.now();
    job.result = null;
    job.error = null;
    job.abortController.abort(new Error('Slice job cancelled by client'));

    return {
      kind: 'cancelled',
      response: {
        ok: true,
        jobId: job.jobId,
        status: 'cancelled',
      },
    };
  }

  pruneExpired(now = Date.now()): void {
    for (const [id, job] of this.jobs.entries()) {
      if (job.finishedAt !== null && now - job.finishedAt >= this.ttlMs) {
        this.jobs.delete(id);
      }
    }
  }

  dispose(): void {
    clearInterval(this.cleanupTimer);
    for (const job of this.jobs.values()) {
      if (job.status === 'slicing') {
        job.abortController.abort(new Error('Server shutting down'));
      }
    }
    this.jobs.clear();
  }

  private enforceMaxJobs(): void {
    if (this.jobs.size <= this.maxJobs) return;
    // Evict oldest finished jobs first
    for (const [id, job] of this.jobs.entries()) {
      if (this.jobs.size <= this.maxJobs) break;
      if (job.finishedAt !== null) {
        this.jobs.delete(id);
      }
    }
  }

  private async executeJob(
    job: InternalSliceJob,
    initialCues: SubtitleCue[],
    input: NormalizedSliceJobRequest
  ): Promise<void> {
    const { signal } = job.abortController;
    try {
      if (this.beforeSplitHook) {
        await this.beforeSplitHook(signal);
      }
      if (signal.aborted || job.status !== 'slicing') return;

      let cues = initialCues;
      if (input.zhSrtText) {
        const zhCues = parseSrt(input.zhSrtText, { allowChineseOnly: true });
        cues = mergeChineseCues(cues, zhCues);
      }

      if (signal.aborted || job.status !== 'slicing') return;

      let scenes = splitIntoScenes(cues, { targetScenes: input.targetScenes });
      let aiEnriched = false;

      if (input.useAi) {
        const aiConfig = this.aiConfigProvider();
        if (aiConfig) {
          const totalBatches = Math.ceil(scenes.length / 6);
          job.progress = {
            stage: 'ai_enriching',
            completedBatches: 0,
            totalBatches,
          };
          job.updatedAt = new Date().toISOString();

          const before = scenes;
          scenes = await this.enrichScenes(scenes, cues, {
            ...aiConfig,
            movieTitle: input.title,
            movieTitleEn: input.titleEn,
            signal,
            onBatchProgress: (completedBatches, total) => {
              if (job.status !== 'slicing') return;
              job.progress = {
                stage: 'ai_enriching',
                completedBatches,
                totalBatches: total,
              };
              job.updatedAt = new Date().toISOString();
            },
          });

          aiEnriched = scenes.some(
            (scene, idx) =>
              scene.keyExpressions.length > 0 || scene.title !== before[idx]?.title
          );
        }
      }

      if (signal.aborted || job.status !== 'slicing') return;

      const pkg = buildSlicePackageV2({
        movieId: input.movieId,
        title: input.title,
        titleEn: input.titleEn,
        scenes,
        cues,
        aiEnriched,
      });

      job.status = 'ready';
      job.progress = {
        stage: 'done',
        completedBatches: job.progress.totalBatches,
        totalBatches: job.progress.totalBatches,
      };
      job.result = pkg;
      job.error = null;
      job.updatedAt = new Date().toISOString();
      job.finishedAt = Date.now();
    } catch (err) {
      if (isAbortLikeError(err, signal) || job.status === 'cancelled') {
        job.status = 'cancelled';
        job.result = null;
        job.error = null;
        job.updatedAt = new Date().toISOString();
        job.finishedAt = job.finishedAt ?? Date.now();
        return;
      }

      job.status = 'failed';
      job.result = null;
      job.error = {
        code: 'SLICE_FAILED',
        message: 'Failed to slice subtitle package.',
      };
      job.updatedAt = new Date().toISOString();
      job.finishedAt = Date.now();
    }
  }
}
