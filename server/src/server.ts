import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import {
  SliceJobManager,
  validateSliceJobPayload,
  type SliceJobManagerOptions,
} from './sliceJobs.js';
import type {
  ApiErrorResponse,
  HealthResponse,
  Movie100LSData,
  MovieListItem,
  MovieListResponse,
  MovieMediaLinks,
  MovieSlicePackageV2,
} from './types.js';

const SERVER_ROOT = path.resolve(import.meta.dirname, '..');
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  '.mp4',
  '.m4a',
  '.mp3',
  '.mov',
  '.aac',
  '.wav',
]);

const VIDEO_EXT_PRIORITY = ['.mp4', '.mov'] as const;
const AUDIO_EXT_PRIORITY = ['.m4a', '.mp3', '.aac', '.wav'] as const;
const MOVIE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const DATA_FILE_SUFFIX = '.100ls.json';
const FASTIFY_BODY_LIMIT_BYTES = 6 * 1024 * 1024; // 6 MiB envelope for 5 MiB SRT text

type StoredMoviePackage = Movie100LSData | MovieSlicePackageV2;

interface CachedMovieEntry {
  mtimeMs: number;
  data: StoredMoviePackage;
}

export interface BuildServerOptions {
  mediaDir?: string;
  dataDir?: string;
  corsAllowedOrigins?: string[];
  logger?: boolean;
  sliceManagerOptions?: SliceJobManagerOptions;
}

function readServerVersion(): string {
  try {
    const pkgPath = path.join(SERVER_ROOT, 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      version?: unknown;
    };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '0.1.0';
  } catch {
    return '0.1.0';
  }
}

export function parsePort(raw: string | undefined, fallback = 3001): number {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new RangeError(
      `Invalid PORT "${raw}". Expected an integer between 1 and 65535.`
    );
  }
  return parsed;
}

export function resolveSafeDir(
  raw: string | undefined,
  fallback: string
): string {
  const trimmed = raw?.trim();
  if (!trimmed) return path.resolve(fallback);
  return path.resolve(SERVER_ROOT, trimmed);
}

function isPrivateIpv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = octets;
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export function isAllowedCorsOrigin(
  origin: string | undefined,
  extraAllowedOrigins: ReadonlySet<string> = new Set()
): boolean {
  // Native mobile players (AVPlayer / ExoPlayer / fetch without Origin) omit Origin
  if (!origin) return true;
  if (extraAllowedOrigins.has(origin)) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.protocol === 'exp:') return true;
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  return (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    isPrivateIpv4(host)
  );
}

function isPathInsideRoot(candidate: string, root: string): boolean {
  const normalizedRoot = path.resolve(root);
  const normalizedCandidate = path.resolve(candidate);
  const rootWithSep = normalizedRoot.endsWith(path.sep)
    ? normalizedRoot
    : normalizedRoot + path.sep;

  if (process.platform === 'win32') {
    return normalizedCandidate
      .toLowerCase()
      .startsWith(rootWithSep.toLowerCase());
  }
  return normalizedCandidate.startsWith(rootWithSep);
}

/**
 * Validates that a `/media/*` request path:
 * 1. Contains no null bytes, backslashes, traversal segments (`..`), or dotfiles;
 * 2. Ends with an allowlisted audio/video extension;
 * 3. Resolves strictly inside `mediaRoot` (including symlink realpath verification).
 */
export function isAllowedMediaPath(
  rawRelativePath: string,
  mediaRoot: string
): boolean {
  if (!rawRelativePath || rawRelativePath.includes('\0')) return false;

  const withoutQuery = rawRelativePath.split('?')[0];
  if (withoutQuery.includes('\\') || /%5c/i.test(withoutQuery)) return false;

  // Reject literal traversal markers even before URI decoding
  if (/(?:^|\/)\.\.(?:\/|$)/.test(withoutQuery)) return false;

  let decoded: string;
  try {
    decoded = decodeURIComponent(withoutQuery);
  } catch {
    return false;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) return false;

  const relative = decoded.startsWith('/') ? decoded.slice(1) : decoded;
  if (!relative || relative.endsWith('/')) return false;

  const segments = relative.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      return false;
    }
  }

  const ext = path.extname(relative).toLowerCase();
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    return false;
  }

  const resolved = path.resolve(mediaRoot, relative);
  if (!isPathInsideRoot(resolved, mediaRoot)) {
    return false;
  }

  // Symlink escape protection when the target exists on disk
  try {
    if (fs.existsSync(resolved)) {
      const realRoot = fs.realpathSync(mediaRoot);
      const realTarget = fs.realpathSync(resolved);
      if (!isPathInsideRoot(realTarget, realRoot)) {
        return false;
      }
      if (!fs.statSync(realTarget).isFile()) {
        return false;
      }
    }
  } catch {
    return false;
  }

  return true;
}

function makeError(code: string, message: string): ApiErrorResponse {
  return {
    ok: false,
    code,
    message,
    error: message,
  };
}

async function indexMediaFiles(
  mediaDir: string
): Promise<Map<string, Map<string, string>>> {
  const byBaseLower = new Map<string, Map<string, string>>();
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(mediaDir, { withFileTypes: true });
  } catch {
    return byBaseLower;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (!isAllowedMediaPath(entry.name, mediaDir)) continue;
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;

    const ext = path.extname(entry.name).toLowerCase();
    const baseLower = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
    if (!baseLower) continue;

    let extMap = byBaseLower.get(baseLower);
    if (!extMap) {
      extMap = new Map<string, string>();
      byBaseLower.set(baseLower, extMap);
    }
    if (!extMap.has(ext)) {
      extMap.set(ext, entry.name);
    }
  }

  return byBaseLower;
}

function resolveMediaLinks(
  mediaIndex: Map<string, Map<string, string>>,
  candidates: string[]
): MovieMediaLinks {
  let videoUrl: string | undefined;
  let audioUrl: string | undefined;

  for (const key of candidates) {
    const extMap = mediaIndex.get(key.toLowerCase());
    if (!extMap) continue;

    if (!videoUrl) {
      for (const ext of VIDEO_EXT_PRIORITY) {
        const fileName = extMap.get(ext);
        if (fileName) {
          videoUrl = `/media/${encodeURIComponent(fileName)}`;
          break;
        }
      }
    }

    if (!audioUrl) {
      for (const ext of AUDIO_EXT_PRIORITY) {
        const fileName = extMap.get(ext);
        if (fileName) {
          audioUrl = `/media/${encodeURIComponent(fileName)}`;
          break;
        }
      }
    }
  }

  const links: MovieMediaLinks = {};
  if (videoUrl) links.videoUrl = videoUrl;
  if (audioUrl) links.audioUrl = audioUrl;
  return links;
}

function toMovieListItem(
  slug: string,
  pkg: StoredMoviePackage,
  mediaIndex: Map<string, Map<string, string>>
): MovieListItem {
  const isV2 = 'schemaVersion' in pkg && pkg.schemaVersion === 2;
  const movieId =
    typeof pkg.movieId === 'string' && pkg.movieId.trim()
      ? pkg.movieId.trim()
      : slug;
  const scenes = Array.isArray(pkg.scenes) ? pkg.scenes : [];
  const cues = Array.isArray(pkg.cues) ? pkg.cues : [];

  const totalScenes =
    typeof pkg.totalScenes === 'number' ? pkg.totalScenes : scenes.length;
  const totalCues =
    typeof pkg.totalCues === 'number' ? pkg.totalCues : cues.length;
  const durationMs =
    typeof pkg.durationMs === 'number'
      ? pkg.durationMs
      : cues.length > 0
        ? cues[cues.length - 1].endMs
        : 0;

  const title =
    typeof pkg.title === 'string' && pkg.title.trim() ? pkg.title.trim() : slug;
  const titleEn =
    typeof pkg.titleEn === 'string' && pkg.titleEn.trim()
      ? pkg.titleEn.trim()
      : undefined;

  const matchKeys = movieId.toLowerCase() === slug.toLowerCase()
    ? [slug]
    : [slug, movieId];

  return {
    slug,
    movieId,
    title,
    ...(titleEn ? { titleEn } : {}),
    schemaVersion: isV2 ? 2 : 1,
    totalScenes,
    totalCues,
    durationMs,
    aiEnriched: Boolean(pkg.aiEnriched),
    dataUrl: `/api/movies/${encodeURIComponent(slug)}`,
    media: resolveMediaLinks(mediaIndex, matchKeys),
  };
}

export async function buildServer(
  options: BuildServerOptions = {}
): Promise<FastifyInstance> {
  const mediaDir = resolveSafeDir(
    options.mediaDir ?? process.env.MEDIA_DIR,
    path.join(SERVER_ROOT, 'media')
  );
  const dataDir = resolveSafeDir(
    options.dataDir,
    path.join(SERVER_ROOT, 'data')
  );

  const envOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const extraCorsOrigins = new Set([
    ...envOrigins,
    ...(options.corsAllowedOrigins ?? []),
  ]);

  fs.mkdirSync(mediaDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });

  const serverVersion = readServerVersion();
  const movieCache = new Map<string, CachedMovieEntry>();
  const sliceManager = new SliceJobManager(options.sliceManagerOptions);

  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: FASTIFY_BODY_LIMIT_BYTES,
  });

  app.addHook('onClose', async () => {
    sliceManager.dispose();
  });

  await app.register(cors, {
    origin: (origin, cb) => {
      cb(null, isAllowedCorsOrigin(origin, extraCorsOrigins));
    },
  });

  // Enforce strict media whitelist & traversal block BEFORE static serving
  app.addHook('onRequest', async (request, reply) => {
    const rawUrl = request.raw.url ?? '';
    const pathname = rawUrl.split('?')[0];
    if (pathname === '/media' || pathname === '/media/') {
      return reply
        .code(403)
        .send(
          makeError(
            'MEDIA_FORBIDDEN',
            'Directory listing on /media/ is forbidden.'
          )
        );
    }
    if (pathname.startsWith('/media/')) {
      const rel = pathname.slice('/media/'.length);
      if (!isAllowedMediaPath(rel, mediaDir)) {
        return reply
          .code(403)
          .send(
            makeError(
              'MEDIA_FORBIDDEN',
              'Access to non-media or restricted path is forbidden.'
            )
          );
      }
    }
  });

  // Serves local MP4/M4A/MP3 media with full HTTP Range (206 Partial Content) support
  await app.register(fastifyStatic, {
    root: mediaDir,
    prefix: '/media/',
    acceptRanges: true,
    dotfiles: 'deny',
    index: false,
    list: false,
    allowedPath: (pathName, root) => isAllowedMediaPath(pathName, root),
  });

  async function readMoviePackage(
    slug: string
  ): Promise<
    | { kind: 'ok'; data: StoredMoviePackage }
    | { kind: 'not_found' }
    | { kind: 'corrupted'; err: unknown }
  > {
    const filePath = path.resolve(dataDir, `${slug}${DATA_FILE_SUFFIX}`);
    if (!isPathInsideRoot(filePath, dataDir)) {
      return { kind: 'not_found' };
    }

    let stat: fs.Stats;
    try {
      stat = await fsp.stat(filePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        return { kind: 'not_found' };
      }
      throw err;
    }

    const cached = movieCache.get(slug);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return { kind: 'ok', data: cached.data };
    }

    try {
      const raw = await fsp.readFile(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as StoredMoviePackage;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.scenes)) {
        throw new SyntaxError('Movie JSON is missing required scenes array');
      }
      movieCache.set(slug, { mtimeMs: stat.mtimeMs, data: parsed });
      return { kind: 'ok', data: parsed };
    } catch (err) {
      return { kind: 'corrupted', err };
    }
  }

  app.get('/health', async (): Promise<HealthResponse> => ({
    ok: true,
    version: serverVersion,
    capabilities: {
      mediaStreaming: true,
      rangeRequests: true,
      moviesApi: true,
      asyncSliceApi: true,
      ai: sliceManager.isAiAvailable(),
    },
  }));

  app.get('/api/movies', async (request): Promise<MovieListResponse> => {
    const [dataEntries, mediaIndex] = await Promise.all([
      fsp.readdir(dataDir, { withFileTypes: true }).catch(() => []),
      indexMediaFiles(mediaDir),
    ]);

    const slugs = dataEntries
      .filter(
        (entry) =>
          (entry.isFile() || entry.isSymbolicLink()) &&
          entry.name.endsWith(DATA_FILE_SUFFIX)
      )
      .map((entry) => entry.name.slice(0, -DATA_FILE_SUFFIX.length))
      .filter((slug) => MOVIE_ID_RE.test(slug))
      .sort((a, b) => a.localeCompare(b));

    const movies: MovieListItem[] = [];
    for (const slug of slugs) {
      const loaded = await readMoviePackage(slug);
      if (loaded.kind === 'ok') {
        movies.push(toMovieListItem(slug, loaded.data, mediaIndex));
      } else if (loaded.kind === 'corrupted') {
        request.log.warn(
          { slug },
          'Skipping unreadable movie JSON during /api/movies scan'
        );
      }
    }

    return {
      ok: true,
      movies,
    };
  });

  app.get<{ Params: { movieId: string } }>(
    '/api/movies/:movieId',
    async (request, reply) => {
      const { movieId } = request.params;
      if (!MOVIE_ID_RE.test(movieId)) {
        return reply
          .code(400)
          .send(
            makeError(
              'INVALID_MOVIE_ID',
              'Invalid movieId. Only alphanumeric characters, hyphens, and underscores (1-64 chars) are allowed.'
            )
          );
      }

      const filePath = path.resolve(dataDir, `${movieId}${DATA_FILE_SUFFIX}`);
      if (!isPathInsideRoot(filePath, dataDir)) {
        return reply
          .code(403)
          .send(makeError('INVALID_MOVIE_ID', 'Invalid movie path.'));
      }

      const loaded = await readMoviePackage(movieId);
      if (loaded.kind === 'not_found') {
        return reply
          .code(404)
          .send(
            makeError(
              'MOVIE_NOT_FOUND',
              `Movie data "${movieId}" has not been generated yet. Run: npm run split`
            )
          );
      }
      if (loaded.kind === 'corrupted') {
        request.log.error(
          { err: loaded.err, movieId },
          'Failed to parse movie JSON file'
        );
        return reply
          .code(500)
          .send(
            makeError(
              'DATA_CORRUPTED',
              `Movie data "${movieId}" could not be parsed.`
            )
          );
      }

      return loaded.data;
    }
  );

  app.post('/api/slice', async (request, reply) => {
    const validated = validateSliceJobPayload(
      request.body,
      sliceManager.getMaxTextBytes()
    );
    if (!validated.ok) {
      return reply
        .code(validated.statusCode)
        .send(makeError(validated.code, validated.message));
    }

    const created = sliceManager.createJob(validated.data);
    if (!created.ok) {
      return reply
        .code(created.statusCode)
        .send(makeError(created.code, created.message));
    }

    return reply.code(202).send(created.response);
  });

  app.get<{ Params: { jobId: string } }>(
    '/api/slice/:jobId',
    async (request, reply) => {
      const job = sliceManager.getJob(request.params.jobId);
      if (!job) {
        return reply
          .code(404)
          .send(makeError('JOB_NOT_FOUND', 'Slice job not found or expired.'));
      }
      return job;
    }
  );

  app.delete<{ Params: { jobId: string } }>(
    '/api/slice/:jobId',
    async (request, reply) => {
      const cancelled = sliceManager.cancelJob(request.params.jobId);
      if (cancelled.kind === 'not_found') {
        return reply
          .code(404)
          .send(makeError('JOB_NOT_FOUND', 'Slice job not found or expired.'));
      }
      if (cancelled.kind === 'conflict') {
        return reply
          .code(409)
          .send(
            makeError(
              'JOB_CONFLICT',
              `Slice job is already in terminal state "${cancelled.currentStatus}" and cannot be cancelled.`
            )
          );
      }
      return cancelled.response;
    }
  );

  app.setNotFoundHandler((_request, reply) => {
    return reply
      .code(404)
      .send(makeError('NOT_FOUND', 'Requested resource was not found.'));
  });

  app.setErrorHandler((err, request, reply) => {
    request.log.error(err);
    const fastifyErr = err as { statusCode?: number; code?: string };

    if (fastifyErr.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply
        .code(413)
        .send(
          makeError(
            'PAYLOAD_TOO_LARGE',
            'Request payload exceeds the maximum allowed size of 5 MB.'
          )
        );
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' &&
      fastifyErr.statusCode >= 400 &&
      fastifyErr.statusCode < 600
        ? fastifyErr.statusCode
        : 500;

    if (statusCode >= 500) {
      return reply
        .code(statusCode)
        .send(makeError('INTERNAL_ERROR', 'Internal server error.'));
    }

    return reply
      .code(statusCode)
      .send(
        makeError(
          fastifyErr.code ?? 'REQUEST_ERROR',
          err instanceof Error ? err.message : 'Request failed.'
        )
      );
  });

  return app;
}

function isDirectEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const current = path.resolve(fileURLToPath(import.meta.url));
  const invoked = path.resolve(entry);
  if (process.platform === 'win32') {
    return current.toLowerCase() === invoked.toLowerCase();
  }
  return current === invoked;
}

if (isDirectEntry()) {
  const port = parsePort(process.env.PORT, 3001);
  const app = await buildServer();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error(err, 'Error while shutting down server');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ port, host: '0.0.0.0' });
}
