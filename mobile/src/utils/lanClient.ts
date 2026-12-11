import type {
  ApiErrorResponse,
  HealthResponse,
  MovieListItem,
  MovieListResponse,
  SliceJobCancelResponse,
  SliceJobCreateResponse,
  SliceJobRequest,
  SliceJobResponse,
} from '../types/ls100';

export type FetchLike = typeof fetch;

const DEFAULT_TIMEOUT_MS = 10_000;

export class LanApiError extends Error {
  readonly code: string;
  readonly httpStatus?: number;

  constructor(message: string, code: string, httpStatus?: number) {
    super(message);
    this.name = 'LanApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function normalizeLanBaseUrl(
  raw: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: '请输入局域网服务地址（例如 http://192.168.1.10:3001）' };
  }
  if (!/^https?:\/\/[^\s/]+(?::\d+)?(?:\/[^\s]*)?$/i.test(trimmed)) {
    return {
      ok: false,
      error: '服务地址格式无效，必须以 http:// 或 https:// 开头',
    };
  }
  return { ok: true, url: trimmed };
}

export function resolveLanUrl(
  baseUrl: string,
  pathOrUrl?: string
): string | undefined {
  if (!pathOrUrl) return undefined;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${cleanBase}${cleanPath}`;
}

export function mapApiErrorToChinese(
  code?: string,
  fallbackMessage?: string,
  httpStatus?: number
): string {
  switch (code) {
    case 'PAYLOAD_TOO_LARGE':
      return '字幕文本超过 5 MB 上限，请检查文件后重试。';
    case 'UNPROCESSABLE_SRT':
      return '未能解析出有效 SRT 字幕条目，请检查时间码格式。';
    case 'INVALID_PAYLOAD':
      return fallbackMessage || '请求参数有误，请检查片名与字幕内容。';
    case 'MOVIE_NOT_FOUND':
      return '服务端未找到对应影片 JSON 文件。';
    case 'JOB_NOT_FOUND':
      return '切片任务不存在或已过期，请重新提交切分。';
    case 'JOB_CONFLICT':
      return '该切片任务已结束，无需重复取消。';
    case 'MEDIA_FORBIDDEN':
      return '服务端拒绝访问该文件（仅允许白名单音视频格式）。';
    case 'NETWORK_TIMEOUT':
      return '请求局域网服务超时，请确认手机与电脑在同一 Wi-Fi 且 server 仍在运行。';
    case 'NETWORK_ERROR':
      return '与局域网服务连接中断，请确认电脑端 server 仍在运行。';
    default:
      if (httpStatus === 413) {
        return '字幕文本超过 5 MB 上限，请检查文件后重试。';
      }
      if (httpStatus === 422) {
        return '未能解析出有效 SRT 字幕条目，请检查时间码格式。';
      }
      if (fallbackMessage && fallbackMessage.trim()) {
        return fallbackMessage.trim();
      }
      return httpStatus
        ? `局域网服务返回异常状态（HTTP ${httpStatus}）`
        : '局域网请求失败，请检查网络后重试';
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }

    if (!res.ok) {
      const errBody =
        body && typeof body === 'object'
          ? (body as Partial<ApiErrorResponse>)
          : null;
      const code = errBody?.code ?? `HTTP_${res.status}`;
      const msg = mapApiErrorToChinese(
        errBody?.code,
        errBody?.message ?? errBody?.error,
        res.status
      );
      throw new LanApiError(msg, code, res.status);
    }

    if (body === null) {
      throw new LanApiError(
        '服务端返回了空响应或非 JSON 数据',
        'INVALID_RESPONSE',
        res.status
      );
    }
    return body as T;
  } catch (e) {
    if (e instanceof LanApiError) throw e;
    if (e instanceof Error && e.name === 'AbortError') {
      throw new LanApiError(
        mapApiErrorToChinese('NETWORK_TIMEOUT'),
        'NETWORK_TIMEOUT'
      );
    }
    throw new LanApiError(
      mapApiErrorToChinese('NETWORK_ERROR'),
      'NETWORK_ERROR'
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface LanProbeResult {
  baseUrl: string;
  health: HealthResponse;
  movies: MovieListItem[];
}

/**
 * 一键探测局域网服务：先 GET /health，再按 capabilities.moviesApi 拉取 GET /api/movies，
 * 并为每部影片拼接好完整的 videoUrl / audioUrl。
 */
export async function probeLanServer(
  rawBaseUrl: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<LanProbeResult> {
  const norm = normalizeLanBaseUrl(rawBaseUrl);
  if (!norm.ok) {
    throw new LanApiError(norm.error, 'INVALID_URL');
  }
  const baseUrl = norm.url;

  const health = await fetchJsonWithTimeout<HealthResponse>(
    `${baseUrl}/health`,
    { method: 'GET' },
    fetchImpl,
    timeoutMs
  );

  if (!health || health.ok !== true || !health.capabilities) {
    throw new LanApiError(
      '目标地址不是有效的 100LS 局域网伴侣服务',
      'INVALID_HEALTH'
    );
  }

  let movies: MovieListItem[] = [];
  if (health.capabilities.moviesApi) {
    try {
      const listRes = await fetchJsonWithTimeout<MovieListResponse>(
        `${baseUrl}/api/movies`,
        { method: 'GET' },
        fetchImpl,
        timeoutMs
      );
      if (listRes?.ok && Array.isArray(listRes.movies)) {
        movies = listRes.movies.map((m) => ({
          ...m,
          media: {
            videoUrl: resolveLanUrl(baseUrl, m.media?.videoUrl),
            audioUrl: resolveLanUrl(baseUrl, m.media?.audioUrl),
          },
        }));
      }
    } catch {
      movies = [];
    }
  }

  return { baseUrl, health, movies };
}

export async function fetchLanMoviePackage(
  rawBaseUrl: string,
  dataUrl: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = 15_000
): Promise<unknown> {
  const norm = normalizeLanBaseUrl(rawBaseUrl);
  if (!norm.ok) {
    throw new LanApiError(norm.error, 'INVALID_URL');
  }
  const fullUrl = resolveLanUrl(norm.url, dataUrl);
  if (!fullUrl) {
    throw new LanApiError('影片数据地址无效', 'INVALID_URL');
  }
  return fetchJsonWithTimeout<unknown>(
    fullUrl,
    { method: 'GET' },
    fetchImpl,
    timeoutMs
  );
}

export async function createSliceJob(
  rawBaseUrl: string,
  payload: SliceJobRequest,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = 15_000
): Promise<SliceJobCreateResponse> {
  const norm = normalizeLanBaseUrl(rawBaseUrl);
  if (!norm.ok) {
    throw new LanApiError(norm.error, 'INVALID_URL');
  }
  return fetchJsonWithTimeout<SliceJobCreateResponse>(
    `${norm.url}/api/slice`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    fetchImpl,
    timeoutMs
  );
}

export async function getSliceJob(
  rawBaseUrl: string,
  jobId: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<SliceJobResponse> {
  const norm = normalizeLanBaseUrl(rawBaseUrl);
  if (!norm.ok) {
    throw new LanApiError(norm.error, 'INVALID_URL');
  }
  return fetchJsonWithTimeout<SliceJobResponse>(
    `${norm.url}/api/slice/${encodeURIComponent(jobId)}`,
    { method: 'GET' },
    fetchImpl,
    timeoutMs
  );
}

export async function cancelSliceJob(
  rawBaseUrl: string,
  jobId: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<SliceJobCancelResponse> {
  const norm = normalizeLanBaseUrl(rawBaseUrl);
  if (!norm.ok) {
    throw new LanApiError(norm.error, 'INVALID_URL');
  }
  return fetchJsonWithTimeout<SliceJobCancelResponse>(
    `${norm.url}/api/slice/${encodeURIComponent(jobId)}`,
    { method: 'DELETE' },
    fetchImpl,
    timeoutMs
  );
}
