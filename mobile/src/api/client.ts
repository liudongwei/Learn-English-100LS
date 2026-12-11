// Request layer — envelope unwrap + centralized error handling (decision: envelope
// success {data, meta?} / error {code, message, fields?}, 401 re-login / 403
// no-permission intercepted here, everything else routed to onError).
// Payload types come from ./types (endpoints.md @ 9ca7877). Semantic tiers and
// test-id suffixes come from generated ./errors — never hand-typed.

import {
  errorTestSuffix,
  resolveSemantic,
  type SemanticTier,
} from './errors';
import type {
  ApiMeta,
  MediaData,
  MovieContent,
  MovieSummary,
  ProgressData,
  ProgressWriteBody,
} from './types';

export interface ApiFieldError {
  field: string;
  code: string;
  message: string;
}

export class ApiClientError extends Error {
  readonly code: number;
  readonly httpStatus: number;
  readonly semantic: SemanticTier;
  readonly fields?: ApiFieldError[];
  /** test-id suffix for the error UI, e.g. '--401' or '--field-email'. */
  readonly testSuffix: string;

  constructor(payload: { code: number; message: string; fields?: ApiFieldError[] }, httpStatus: number) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.code = payload.code;
    this.httpStatus = httpStatus;
    this.semantic = resolveSemantic(payload.code, httpStatus);
    this.fields = payload.fields;
    this.testSuffix = errorTestSuffix(payload.code, payload.fields?.[0]?.field);
  }
}

export interface ApiSuccessEnvelope<T> {
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorEnvelope {
  code: number;
  message: string;
  fields?: ApiFieldError[];
}

/** Interceptor hooks — registered once at app bootstrap (screens never handle codes). */
export interface ApiInterceptors {
  /** 401: unified re-login flow (decision: centralized in the request layer). */
  onUnauthorized?: () => void;
  /** 403: unified no-permission prompt. */
  onForbidden?: () => void;
  /** every other error — renders Alert/Toast by semantic tier. */
  onError?: (error: ApiClientError) => void;
}

let interceptors: ApiInterceptors = {};

export function registerApiInterceptors(next: ApiInterceptors): void {
  interceptors = next;
}

const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? '';

async function parseEnvelope<T>(res: Response): Promise<ApiSuccessEnvelope<T>> {
  let body: ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  try {
    body = (await res.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
  } catch {
    throw new ApiClientError({ code: res.status, message: `响应非合法 JSON（HTTP ${res.status}）` }, res.status);
  }
  if (body && typeof body === 'object' && 'code' in body && body.code !== undefined) {
    throw new ApiClientError(body as ApiErrorEnvelope, res.status);
  }
  if (!body || typeof body !== 'object' || !('data' in body)) {
    throw new ApiClientError({ code: res.status, message: '成功响应缺少 data 字段' }, res.status);
  }
  return body;
}

/** Route one error through the centralized interceptors (401/403 here, rest to onError). */
function routeApiError(error: ApiClientError): void {
  if (error.code === 401 && interceptors.onUnauthorized) interceptors.onUnauthorized();
  else if (error.code === 403 && interceptors.onForbidden) interceptors.onForbidden();
  else if (interceptors.onError) interceptors.onError(error);
}

async function rawRequest<T>(
  path: string,
  init?: RequestInit,
  opts?: { /** silent = do not route this error to interceptors (used by saveProgress's silent 409 recovery). */
    silent?: boolean },
): Promise<ApiSuccessEnvelope<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    // Network failure: neutral tier — local-first architecture means core flows must not die offline.
    const netError = new ApiClientError({ code: 0, message: '网络不可用（本地优先：核心流程不依赖网络）' }, 0);
    routeApiError(netError);
    throw netError;
  }
  try {
    return await parseEnvelope<T>(res);
  } catch (error) {
    // silent suppresses routing ONLY for 409 (saveProgress auto-recovery); every other error surfaces normally.
    if (error instanceof ApiClientError && !(opts?.silent && error.code === 409)) routeApiError(error);
    throw error;
  }
}

/** GET /movies — list + progress summary. */
export async function listMovies(sort: 'updatedAt' | 'title' = 'updatedAt'): Promise<MovieSummary[]> {
  const { data } = await rawRequest<MovieSummary[]>(`/movies?sort=${encodeURIComponent(sort)}`);
  return data;
}

/** GET /movies/{movieId}/content — full content package (shape = v1 bundled JSON). */
export async function getContent(movieId: string): Promise<MovieContent> {
  const { data } = await rawRequest<MovieContent>(`/movies/${encodeURIComponent(movieId)}/content`);
  if (!Array.isArray(data.scenes) || !Array.isArray(data.cues)) {
    const shapeError = new ApiClientError({ code: 500, message: '内容包形态不合法（scenes/cues 缺失）' }, 200);
    routeApiError(shapeError);
    throw shapeError;
  }
  return data;
}

/** GET /movies/{movieId}/progress — per-scene progress entries. */
export async function getProgress(movieId: string): Promise<ProgressData> {
  const { data } = await rawRequest<ProgressData>(`/movies/${encodeURIComponent(movieId)}/progress`);
  return data;
}

/**
 * POST /movies/{movieId}/progress — idempotent full-replace write.
 * 409 (conflict / mirror behind) → per contract: pull latest once, retry once.
 */
export async function saveProgress(movieId: string, body: ProgressWriteBody): Promise<string> {
  const path = `/movies/${encodeURIComponent(movieId)}/progress`;
  // component-states.md section 9 (v1.1 @ 0a2487e): auto-recovery success is SILENT (zero alerts);
  // retry-still-conflict surfaces warning ONCE. The first 409 is never routed; only a failed retry is.
  const post = (silent: boolean) =>
    rawRequest<{ updatedAt: string }>(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, { silent });

  try {
    const first = await post(true);
    return first.data.updatedAt;
  } catch (error) {
    if (!(error instanceof ApiClientError) || error.code !== 409) throw error;
    // Contract 409 path: pull latest once, then retry once (retry failure surfaces warning once).
    await getProgress(movieId);
    return (await post(false)).data.updatedAt;
  }
}

/** GET /media/{movieId} — signed media URL handed straight to the player. */
export async function getMediaUrl(movieId: string, kind: 'video' | 'audio' = 'video'): Promise<MediaData> {
  const { data } = await rawRequest<MediaData>(`/media/${encodeURIComponent(movieId)}?kind=${kind}`);
  return data;
}

export { resolveSemantic };
