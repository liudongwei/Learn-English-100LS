import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import {
  listMovies,
  loadContent,
  readProgress,
  writeProgress,
  mediaPath,
  type ProgressEntry,
} from './store.js';
import { validateProgressBody } from './validate.js';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3001);
const MEDIA_DIR = process.env.MEDIA_DIR ?? path.resolve(process.cwd(), 'media');
const DATA_DIR = path.resolve(process.cwd(), 'data');

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

/**
 * v2 服务端（endpoints.md v2 契约，本地优先 + 可选鉴权——当前无鉴权层，决策 v5/v6）。
 * envelope：成功 { data, meta? } / 错误 { code, message, fields? }，时间 ISO 8601。
 * 错误码语义与 server/api-spec/errors.yaml 单一来源一致；422 字段级码由 validate.ts 机械产出。
 */

const app: FastifyInstance = Fastify({ logger: true });

await app.register(cors, { origin: true });

// 媒体静态分发（HTTP Range 206，v1 资产复用）
await app.register(fastifyStatic, {
  root: MEDIA_DIR,
  prefix: '/media/',
  acceptRanges: true,
});

function isoPlus24h(): string {
  return new Date(Date.now() + 24 * 3600 * 1000).toISOString();
}

function errorReply(code: number, message: string, fields?: unknown) {
  return { code, message, ...(fields ? { fields } : {}) };
}

// E1 GET /movies —— 影片库列表 + 进度摘要
app.get('/movies', async () => ({
  data: listMovies(),
}));

// E2 GET /movies/{movieId}/content —— 单影片内容包（v1 数据形态）
app.get('/movies/:movieId/content', async (req, reply) => {
  const { movieId } = req.params as { movieId: string };
  const content = loadContent(movieId);
  if (!content) {
    return reply.code(404).send(errorReply(404, '影片不存在'));
  }
  return { data: content };
});

// E3 GET /movies/{movieId}/progress —— 读取进度
app.get('/movies/:movieId/progress', async (req, reply) => {
  const { movieId } = req.params as { movieId: string };
  if (!loadContent(movieId)) {
    return reply.code(404).send(errorReply(404, '影片不存在'));
  }
  const progress = readProgress(movieId);
  return {
    data: progress ?? { movieId, scenes: [], updatedAt: null, version: 0 },
  };
});

// E4 POST /movies/{movieId}/progress —— 写入进度（幂等全量替换 + 409 乐观并发）
app.post('/movies/:movieId/progress', async (req, reply) => {
  const { movieId } = req.params as { movieId: string };
  const content = loadContent(movieId);
  if (!content) {
    // M0101：movieId 无法解析为影片库内条目（errors.yaml 字段级）
    return reply.code(422).send(
      errorReply(422, '字段级校验失败', [
        { field: 'movieId', code: 'M0101', message: 'movieId 缺失或不在影片库内' },
      ]),
    );
  }
  const body = (req.body ?? {}) as Record<string, unknown> & { version?: number };
  const expectedVersion = typeof body.version === 'number' ? body.version : 0;

  const result = validateProgressBody(body, content);
  if (!result.ok) {
    return reply.code(422).send(errorReply(422, '字段级校验失败', result.fields));
  }

  const conflict = writeProgress(
    movieId,
    {
      sceneIndex: body.sceneIndex as number,
      passNumber: body.passNumber as number,
      stageId: body.stageId as string,
      cueIndex: body.cueIndex as number,
      currentTimeMs: body.currentTimeMs as number,
      weakCueIds: body.weakCueIds as number[],
    },
    expectedVersion,
  );
  if (conflict) {
    // 409：并发写冲突 / 镜像版本落后 → 拉取最新后重试（semantic: warning，显式声明）
    // 错误体 { code, message, currentVersion }——409 非字段级错误，fields 不适用
    // （endpoints.md v3 与 errors.yaml 一致；DEV-2 偏差修正）
    return reply.code(409).send({
      code: 409,
      message: '进度写入冲突',
      currentVersion: conflict.version,
    });
  }
  const saved = readProgress(movieId)!;
  return { data: { updatedAt: saved.updatedAt } };
});

// E5 GET /media/{movieId} —— 媒体元数据（直链 + 24h 过期，Range 206 由静态插件承担）
// 路由正则([^.]+)：带扩展名的静态文件路径（/media/x.mp4）必须落到静态插件，不被本路由捕获
app.get('/media/:movieId([^.]+)', async (req, reply) => {
  const { movieId } = req.params as { movieId: string };
  const kind = ((req.query as { kind?: string }).kind ?? 'video') as 'video' | 'audio';
  if (!loadContent(movieId)) {
    return reply.code(404).send(errorReply(404, '影片不存在'));
  }
  const file = mediaPath(movieId, kind);
  if (!file) {
    // 503：媒体暂不可用（瞬时，semantic: warning）——如音频尚未生成，恢复后重试即成功
    return reply.code(503).send(errorReply(503, '媒体源暂不可用'));
  }
  return {
    data: {
      url: `/media/${movieId}.${kind === 'video' ? 'mp4' : 'm4a'}`,
      expiresAt: isoPlus24h(),
    },
  };
});

app.get('/health', async () => ({ ok: true, mediaDir: MEDIA_DIR }));

await app.listen({ port: PORT, host: '0.0.0.0' });
