import type {
  BackupFilmEntry,
  BackupSceneProgressEntry,
  BackupValidationResult,
  BackupWeakSentenceEntry,
  BucketRange,
  Movie100LSData,
  ProgressBackupV2,
} from '../types/ls100';
import {
  MAX_WATCHES,
  compressBucketsToRanges,
  expandRangesToBuckets,
} from '../utils/ls100Rules';
import type { SqlExecutor } from './executor';
import { Ls100Repository, importFilmInTx } from './repository';

interface RawProgressDbRow {
  film_id: string;
  scene_no: number;
  position_ms: number;
  covered_buckets_json: string;
  coverage: number;
  completed: number;
  updated_at: number;
}

interface RawWeakDbRow {
  film_id: string;
  scene_no: number;
  cue_id: number | null;
  sentence_no: number;
  abs_time_ms: number;
  en: string;
  zh: string | null;
  peek_count: number;
  created_at: number;
  updated_at: number;
}

function parseBucketRanges(raw: string): BucketRange[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: BucketRange[] = [];
    for (const item of parsed) {
      if (
        Array.isArray(item) &&
        item.length >= 2 &&
        typeof item[0] === 'number' &&
        typeof item[1] === 'number' &&
        Number.isFinite(item[0]) &&
        Number.isFinite(item[1])
      ) {
        valid.push([Math.max(0, Math.floor(item[0])), Math.max(0, Math.floor(item[1]))]);
      }
    }
    return compressBucketsToRanges(expandRangesToBuckets(valid));
  } catch {
    return [];
  }
}

/**
 * 从 SQLite 导出标准 v2 学习进度备份 JSON（不含大体积音视频文件）。
 */
export async function exportProgressBackup(
  db: SqlExecutor
): Promise<ProgressBackupV2> {
  const repo = new Ls100Repository(db);
  const appState = await repo.getAppState();
  const summaries = await repo.listFilmSummaries();

  const films: BackupFilmEntry[] = [];
  for (const summary of summaries) {
    const loaded = summary.source === 'builtin' ? null : await repo.loadFilmData(summary.id);
    films.push({
      id: summary.id,
      title: summary.title,
      titleEn: summary.titleEn,
      source: summary.source,
      mediaSource: summary.mediaSource,
      lanVideoUrl: summary.lanVideoUrl,
      lanAudioUrl: summary.lanAudioUrl,
      maskEnabled: summary.maskEnabled,
      maskHeight: summary.maskHeight,
      durationMs: summary.durationMs,
      totalScenes: summary.totalScenes,
      totalSentences: summary.totalSentences,
      aiEnriched: summary.aiEnriched,
      createdAt: summary.createdAt,
      ...(loaded
        ? {
            scenes: loaded.movieData.scenes,
            cues: loaded.movieData.cues,
          }
        : {}),
    });
  }

  const rawProgress = await db.getAllAsync<RawProgressDbRow>(
    'SELECT * FROM scene_progress ORDER BY film_id ASC, scene_no ASC'
  );
  const sceneProgress: BackupSceneProgressEntry[] = rawProgress.map((r) => ({
    filmId: r.film_id,
    sceneNo: r.scene_no,
    positionMs: Math.max(0, Math.floor(r.position_ms || 0)),
    coveredRanges: parseBucketRanges(r.covered_buckets_json),
    coveragePct: Math.min(100, Math.round(Math.max(0, r.coverage || 0) * 100)),
    completed: Math.max(0, Math.min(MAX_WATCHES, Math.floor(r.completed || 0))),
    updatedAt: r.updated_at,
  }));

  const rawWeak = await db.getAllAsync<RawWeakDbRow>(
    'SELECT * FROM weak_sentences ORDER BY film_id ASC, scene_no ASC, sentence_no ASC'
  );
  const weakSentences: BackupWeakSentenceEntry[] = rawWeak.map((r) => ({
    filmId: r.film_id,
    sceneNo: r.scene_no,
    cueId: r.cue_id ?? undefined,
    sentenceNo: r.sentence_no,
    absTimeMs: Math.max(0, Math.floor(r.abs_time_ms || 0)),
    en: r.en,
    zh: r.zh ?? undefined,
    peekCount: Math.max(0, Math.floor(r.peek_count || 0)),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return {
    schemaVersion: 2,
    app: '100ls-mobile',
    exportedAt: new Date().toISOString(),
    appState: {
      activeFilmId: appState.activeFilmId,
      lastSceneNo: appState.lastSceneNo,
      lastMode: appState.lastMode,
      defaultSpeed: appState.defaultSpeed,
      defaultPauseSec: appState.defaultPauseSec,
      sceneEndAction: appState.sceneEndAction,
      skipLyrics: appState.skipLyrics,
    },
    films,
    sceneProgress,
    weakSentences,
  };
}

/**
 * 严格校验导入的进度备份 JSON。校验失败绝不修改数据库，返回明确中文原因。
 */
export function validateProgressBackup(rawText: string): BackupValidationResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '备份内容为空，请粘贴 JSON 或选择备份文件' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'JSON 格式无效，请检查是否粘贴完整' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '备份顶层必须是 JSON 对象' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 2) {
    return {
      ok: false,
      error: `不支持的备份版本（期望 schemaVersion: 2，实际为 ${String(obj.schemaVersion ?? '缺失')}）`,
    };
  }
  if (obj.app !== '100ls-mobile') {
    return { ok: false, error: '不是有效的 100LS 学习进度备份文件' };
  }
  if (!Array.isArray(obj.films)) {
    return { ok: false, error: '缺少 films 影片数组字段' };
  }
  if (!Array.isArray(obj.sceneProgress)) {
    return { ok: false, error: '缺少 sceneProgress 场景进度数组字段' };
  }
  if (!Array.isArray(obj.weakSentences)) {
    return { ok: false, error: '缺少 weakSentences 薄弱句数组字段' };
  }

  const filmIds = new Set<string>();
  const validFilms: BackupFilmEntry[] = [];
  for (let i = 0; i < obj.films.length; i += 1) {
    const f = obj.films[i] as Record<string, unknown>;
    if (
      !f ||
      typeof f !== 'object' ||
      typeof f.id !== 'string' ||
      !f.id.trim() ||
      typeof f.title !== 'string' ||
      !f.title.trim()
    ) {
      return { ok: false, error: `films[${i}] 缺少有效的 id 或 title` };
    }
    filmIds.add(f.id);
    validFilms.push({
      id: f.id,
      title: f.title,
      titleEn: typeof f.titleEn === 'string' ? f.titleEn : undefined,
      source:
        f.source === 'api' || f.source === 'srt' ? f.source : 'builtin',
      mediaSource: f.mediaSource === 'lan' ? 'lan' : 'local',
      lanVideoUrl: typeof f.lanVideoUrl === 'string' ? f.lanVideoUrl : undefined,
      lanAudioUrl: typeof f.lanAudioUrl === 'string' ? f.lanAudioUrl : undefined,
      maskEnabled: Boolean(f.maskEnabled),
      maskHeight:
        typeof f.maskHeight === 'number' && Number.isFinite(f.maskHeight)
          ? f.maskHeight
          : 68,
      durationMs:
        typeof f.durationMs === 'number' && Number.isFinite(f.durationMs)
          ? Math.max(0, Math.floor(f.durationMs))
          : 0,
      totalScenes:
        typeof f.totalScenes === 'number' && Number.isFinite(f.totalScenes)
          ? Math.max(0, Math.floor(f.totalScenes))
          : 0,
      totalSentences:
        typeof f.totalSentences === 'number' && Number.isFinite(f.totalSentences)
          ? Math.max(0, Math.floor(f.totalSentences))
          : 0,
      aiEnriched: Boolean(f.aiEnriched),
      createdAt:
        typeof f.createdAt === 'number' && Number.isFinite(f.createdAt)
          ? f.createdAt
          : Date.now(),
      scenes: Array.isArray(f.scenes) ? (f.scenes as BackupFilmEntry['scenes']) : undefined,
      cues: Array.isArray(f.cues) ? (f.cues as BackupFilmEntry['cues']) : undefined,
    });
  }

  const validProgress: BackupSceneProgressEntry[] = [];
  for (let i = 0; i < obj.sceneProgress.length; i += 1) {
    const p = obj.sceneProgress[i] as Record<string, unknown>;
    if (
      !p ||
      typeof p !== 'object' ||
      typeof p.filmId !== 'string' ||
      !filmIds.has(p.filmId) ||
      typeof p.sceneNo !== 'number' ||
      !Number.isInteger(p.sceneNo) ||
      p.sceneNo < 1
    ) {
      return {
        ok: false,
        error: `sceneProgress[${i}] 的 filmId 或 sceneNo 非法`,
      };
    }
    const completed =
      typeof p.completed === 'number' && Number.isFinite(p.completed)
        ? Math.floor(p.completed)
        : -1;
    if (completed < 0 || completed > MAX_WATCHES) {
      return {
        ok: false,
        error: `sceneProgress[${i}] 的 completed 必须在 0..${MAX_WATCHES} 之间`,
      };
    }
    const rawRanges = Array.isArray(p.coveredRanges) ? p.coveredRanges : [];
    const safeRanges: BucketRange[] = [];
    for (const r of rawRanges) {
      if (
        !Array.isArray(r) ||
        r.length < 2 ||
        typeof r[0] !== 'number' ||
        typeof r[1] !== 'number' ||
        r[0] < 0 ||
        r[1] < r[0]
      ) {
        return {
          ok: false,
          error: `sceneProgress[${i}] 的 coveredRanges 区间格式非法`,
        };
      }
      safeRanges.push([Math.floor(r[0]), Math.floor(r[1])]);
    }
    validProgress.push({
      filmId: p.filmId,
      sceneNo: p.sceneNo,
      positionMs:
        typeof p.positionMs === 'number' && Number.isFinite(p.positionMs)
          ? Math.max(0, Math.floor(p.positionMs))
          : 0,
      coveredRanges: compressBucketsToRanges(expandRangesToBuckets(safeRanges)),
      coveragePct:
        typeof p.coveragePct === 'number' && Number.isFinite(p.coveragePct)
          ? Math.max(0, Math.min(100, Math.round(p.coveragePct)))
          : 0,
      completed,
      updatedAt:
        typeof p.updatedAt === 'number' && Number.isFinite(p.updatedAt)
          ? p.updatedAt
          : Date.now(),
    });
  }

  const validWeak: BackupWeakSentenceEntry[] = [];
  for (let i = 0; i < obj.weakSentences.length; i += 1) {
    const w = obj.weakSentences[i] as Record<string, unknown>;
    if (
      !w ||
      typeof w !== 'object' ||
      typeof w.filmId !== 'string' ||
      !filmIds.has(w.filmId) ||
      typeof w.sceneNo !== 'number' ||
      !Number.isInteger(w.sceneNo) ||
      w.sceneNo < 1 ||
      typeof w.sentenceNo !== 'number' ||
      !Number.isInteger(w.sentenceNo) ||
      w.sentenceNo < 1 ||
      typeof w.en !== 'string'
    ) {
      return {
        ok: false,
        error: `weakSentences[${i}] 缺少有效的 filmId / sceneNo / sentenceNo / en`,
      };
    }
    validWeak.push({
      filmId: w.filmId,
      sceneNo: w.sceneNo,
      cueId: typeof w.cueId === 'number' ? w.cueId : undefined,
      sentenceNo: w.sentenceNo,
      absTimeMs:
        typeof w.absTimeMs === 'number' && Number.isFinite(w.absTimeMs)
          ? Math.max(0, Math.floor(w.absTimeMs))
          : 0,
      en: w.en,
      zh: typeof w.zh === 'string' ? w.zh : undefined,
      peekCount:
        typeof w.peekCount === 'number' && Number.isFinite(w.peekCount)
          ? Math.max(0, Math.floor(w.peekCount))
          : 0,
      createdAt:
        typeof w.createdAt === 'number' && Number.isFinite(w.createdAt)
          ? w.createdAt
          : Date.now(),
      updatedAt:
        typeof w.updatedAt === 'number' && Number.isFinite(w.updatedAt)
          ? w.updatedAt
          : Date.now(),
    });
  }

  const rawAppState =
    obj.appState && typeof obj.appState === 'object'
      ? (obj.appState as Record<string, unknown>)
      : {};
  const exportedAt =
    typeof obj.exportedAt === 'string' && obj.exportedAt
      ? obj.exportedAt
      : new Date().toISOString();

  const activeFilmId =
    typeof rawAppState.activeFilmId === 'string' &&
    filmIds.has(rawAppState.activeFilmId)
      ? rawAppState.activeFilmId
      : validFilms[0]?.id ?? null;

  const backup: ProgressBackupV2 = {
    schemaVersion: 2,
    app: '100ls-mobile',
    exportedAt,
    appState: {
      activeFilmId,
      lastSceneNo:
        typeof rawAppState.lastSceneNo === 'number' &&
        Number.isInteger(rawAppState.lastSceneNo) &&
        rawAppState.lastSceneNo >= 1
          ? rawAppState.lastSceneNo
          : null,
      lastMode: rawAppState.lastMode === 'audio' ? 'audio' : 'video',
      defaultSpeed:
        typeof rawAppState.defaultSpeed === 'number' &&
        rawAppState.defaultSpeed > 0
          ? rawAppState.defaultSpeed
          : 1.0,
      defaultPauseSec:
        rawAppState.defaultPauseSec === 2 || rawAppState.defaultPauseSec === 4
          ? rawAppState.defaultPauseSec
          : 0,
      sceneEndAction:
        rawAppState.sceneEndAction === 'loop' ||
        rawAppState.sceneEndAction === 'next'
          ? rawAppState.sceneEndAction
          : 'pause',
      skipLyrics: Boolean(rawAppState.skipLyrics),
    },
    films: validFilms,
    sceneProgress: validProgress,
    weakSentences: validWeak,
  };

  return {
    ok: true,
    backup,
    summary: {
      filmCount: validFilms.length,
      progressCount: validProgress.length,
      weakCount: validWeak.length,
      exportedAt,
    },
  };
}

export interface RestoreProgressBackupParams {
  db: SqlExecutor;
  backup: ProgressBackupV2;
  resolveBuiltinData: (filmId: string) => Movie100LSData | null;
}

/**
 * 在单一 SQLite 事务内原子覆盖恢复进度备份（若中途异常自动回滚，绝不损坏现有数据）。
 */
export async function restoreProgressBackup({
  db,
  backup,
  resolveBuiltinData,
}: RestoreProgressBackupParams): Promise<{
  restoredFilms: number;
  restoredProgress: number;
  restoredWeak: number;
}> {
  return db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM weak_sentences');
    await db.runAsync('DELETE FROM scene_progress');
    await db.runAsync('DELETE FROM film_cues');
    await db.runAsync('DELETE FROM film_scenes');
    await db.runAsync('DELETE FROM films');

    const restoredIds = new Set<string>();

    for (const film of backup.films) {
      const builtinData = resolveBuiltinData(film.id);
      const movieData: Movie100LSData | null = builtinData
        ? builtinData
        : film.scenes && film.scenes.length > 0
          ? {
              version: 1,
              movieId: film.id,
              title: film.title,
              titleEn: film.titleEn ?? film.title,
              durationMs: film.durationMs,
              totalCues: film.cues?.length ?? 0,
              totalScenes: film.scenes.length,
              generatedAt: new Date(film.createdAt).toISOString(),
              aiEnriched: film.aiEnriched,
              scenes: film.scenes,
              cues: film.cues ?? [],
            }
          : null;

      if (movieData) {
        await importFilmInTx(db, {
          filmId: film.id,
          source: film.source,
          movieData,
          mediaSource: film.mediaSource,
          lanVideoUrl: film.lanVideoUrl,
          lanAudioUrl: film.lanAudioUrl,
          maskEnabled: film.maskEnabled,
          maskHeight: film.maskHeight,
          createdAt: film.createdAt,
          setActive: false,
        });
      } else {
        await db.runAsync(
          `INSERT INTO films (
            id, title, title_en, source, slice_status, slice_error,
            media_source, lan_video_url, lan_audio_url,
            mask_enabled, mask_height, duration_ms, total_scenes, total_sentences,
            ai_enriched, created_at
          ) VALUES (?, ?, ?, ?, 'ready', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            film.id,
            film.title,
            film.titleEn ?? null,
            film.source,
            film.mediaSource,
            film.lanVideoUrl ?? null,
            film.lanAudioUrl ?? null,
            film.maskEnabled ? 1 : 0,
            film.maskHeight,
            film.durationMs,
            film.totalScenes,
            film.totalSentences,
            film.aiEnriched ? 1 : 0,
            film.createdAt,
          ]
        );
      }
      restoredIds.add(film.id);
    }

    let restoredProgress = 0;
    for (const prog of backup.sceneProgress) {
      if (!restoredIds.has(prog.filmId)) continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO scene_progress (
          film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          prog.filmId,
          prog.sceneNo,
          prog.positionMs,
          JSON.stringify(prog.coveredRanges),
          Math.max(0, Math.min(1, prog.coveragePct / 100)),
          prog.completed,
          prog.updatedAt,
        ]
      );
      restoredProgress += 1;
    }

    let restoredWeak = 0;
    for (const weak of backup.weakSentences) {
      if (!restoredIds.has(weak.filmId)) continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO weak_sentences (
          film_id, scene_no, cue_id, sentence_no, abs_time_ms,
          en, zh, peek_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          weak.filmId,
          weak.sceneNo,
          weak.cueId ?? null,
          weak.sentenceNo,
          weak.absTimeMs,
          weak.en,
          weak.zh ?? null,
          weak.peekCount,
          weak.createdAt,
          weak.updatedAt,
        ]
      );
      restoredWeak += 1;
    }

    const activeFilmId =
      backup.appState.activeFilmId && restoredIds.has(backup.appState.activeFilmId)
        ? backup.appState.activeFilmId
        : backup.films[0]?.id ?? null;

    await db.runAsync(
      `UPDATE app_state
       SET active_film_id = ?,
           last_scene_no = ?,
           last_mode = ?,
           default_speed = ?,
           default_pause_sec = ?,
           scene_end_action = ?,
           skip_lyrics = ?
       WHERE id = 1`,
      [
        activeFilmId,
        backup.appState.lastSceneNo,
        backup.appState.lastMode,
        backup.appState.defaultSpeed,
        backup.appState.defaultPauseSec,
        backup.appState.sceneEndAction,
        backup.appState.skipLyrics ? 1 : 0,
      ]
    );

    return {
      restoredFilms: restoredIds.size,
      restoredProgress,
      restoredWeak,
    };
  });
}
