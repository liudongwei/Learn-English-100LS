import fs from 'node:fs';
import path from 'node:path';
import type { Movie100LSData } from './types.js';

/**
 * 本地优先存储层（决策 v5）：无 DB、无账号。
 * - 影片注册表：data/*.100ls.json 扫描（v1 产物形态，导入流程未来写同目录）
 * - 进度存储：data/progress/{movieId}.json，version 字段做乐观并发（409 语义）
 */

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PROGRESS_DIR = path.join(DATA_DIR, 'progress');

export interface MovieSummary {
  movieId: string;
  title: string;
  titleEn: string;
  durationMs: number;
  totalScenes: number;
  totalCues: number;
  updatedAt: string; // ISO 8601
  progressSummary: {
    lastSceneIndex: number;
    lastPassNumber: number;
    completedSceneCount: number;
    weakCueCount: number;
  };
}

export interface ProgressEntry {
  movieId: string;
  scenes: {
    sceneIndex: number; // v2 契约：0 基（endpoints.md v2）
    passNumber: number;
    stageId: string;
    cueIndex: number;
    currentTimeMs: number;
    weakCueIds: number[];
  }[];
  updatedAt: string;
  version: number;
}

function ensureDirs() {
  fs.mkdirSync(PROGRESS_DIR, { recursive: true });
}

function isoNow(): string {
  return new Date().toISOString();
}

/** 扫描 data/*.100ls.json → 影片注册表 + 进度摘要（GET /movies） */
export function listMovies(): MovieSummary[] {
  ensureDirs();
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith('.100ls.json'))
    .sort();
  return files.map((file) => {
    const movieId = path.basename(file, '.100ls.json');
    const content = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, file), 'utf-8'),
    ) as Movie100LSData;
    const progress = readProgress(movieId);
    return {
      movieId,
      title: content.title,
      titleEn: content.titleEn,
      durationMs: content.durationMs,
      totalScenes: content.totalScenes,
      totalCues: content.totalCues,
      updatedAt: progress?.updatedAt ?? content.generatedAt,
      progressSummary: summarizeProgress(content, progress),
    };
  });
}

/** 纯函数：进度摘要（断点两字段分开展示，需求 4；weakCueCount 同源） */
function summarizeProgress(
  content: Movie100LSData,
  progress: ProgressEntry | null,
) {
  if (!progress || progress.scenes.length === 0) {
    return {
      lastSceneIndex: 0,
      lastPassNumber: 0,
      completedSceneCount: 0,
      weakCueCount: 0,
    };
  }
  // 断点 = 最近写入的场景；completed = 已刷遍数覆盖的场景
  const latest = progress.scenes[progress.scenes.length - 1];
  const completed = new Set(
    progress.scenes
      .filter((s) => s.passNumber > 0)
      .map((s) => s.sceneIndex),
  );
  const weakSet = new Set<number>();
  progress.scenes.forEach((s) => s.weakCueIds.forEach((id) => weakSet.add(id)));
  return {
    lastSceneIndex: latest.sceneIndex,
    lastPassNumber: latest.passNumber,
    completedSceneCount: completed.size,
    weakCueCount: weakSet.size,
  };
}

export function loadContent(movieId: string): Movie100LSData | null {
  const file = path.join(DATA_DIR, `${movieId}.100ls.json`);
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Movie100LSData;
  // v1 内容包 scene.index 为 1 基；契约（endpoints.md）要求 0 基——输出前归一，
  // 否则 content 与 progress 两端点基址不一致（QA 实测缺陷 @ 39124c4）
  raw.scenes = raw.scenes.map((s) => ({ ...s, index: s.index - 1 }));
  return raw;
}

export function readProgress(movieId: string): ProgressEntry | null {
  const file = path.join(PROGRESS_DIR, `${movieId}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as ProgressEntry;
}

/**
 * 写入进度（单场景条目，幂等全量替换：同 sceneIndex 旧条目整体替换）。
 * @returns null = 成功；{version} = 版本冲突（409，拉取最新后重试）
 */
export function writeProgress(
  movieId: string,
  entry: ProgressEntry['scenes'][number],
  expectedVersion: number,
): { version: number } | null {
  const current = readProgress(movieId);
  if (current && current.version !== expectedVersion) {
    return { version: current.version };
  }
  ensureDirs();
  const scenes = (current?.scenes ?? []).filter((s) => s.sceneIndex !== entry.sceneIndex);
  scenes.push(entry);
  scenes.sort((a, b) => a.sceneIndex - b.sceneIndex);
  const record: ProgressEntry = {
    movieId,
    scenes,
    updatedAt: isoNow(),
    version: (current?.version ?? 0) + 1,
  };
  fs.writeFileSync(
    path.join(PROGRESS_DIR, `${movieId}.json`),
    JSON.stringify(record, null, 2),
  );
  return null;
}

export function mediaPath(movieId: string, kind: 'video' | 'audio'): string | null {
  const ext = kind === 'video' ? 'mp4' : 'm4a';
  const file = path.join(process.cwd(), 'media', `${movieId}.${ext}`);
  return fs.existsSync(file) ? file : null;
}
