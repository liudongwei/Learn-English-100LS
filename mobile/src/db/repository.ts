import type {
  AppStateRecord,
  BucketRange,
  FilmMediaSource,
  FilmRecord,
  FilmSceneProgressRow,
  FilmSliceStatus,
  FilmSource,
  FilmSummary,
  KeyExpression,
  LoadedFilmData,
  Movie100LSData,
  MovieScene,
  PlayerMode,
  SceneEndAction,
  SubtitleCue,
  WeakSentenceRecord,
} from '../types/ls100';
import {
  MAX_WATCHES,
  computeOverallProgress,
  compressBucketsToRanges,
  expandRangesToBuckets,
} from '../utils/ls100Rules';
import type { SqlExecutor } from './executor';
import { DB_SCHEMA_VERSION } from './schema';

interface FilmDbRow {
  id: string;
  title: string;
  title_en: string | null;
  source: string;
  slice_status: string;
  slice_error: string | null;
  media_source: string;
  local_video_rel_path: string | null;
  local_audio_rel_path: string | null;
  local_video_name: string | null;
  local_audio_name: string | null;
  lan_video_url: string | null;
  lan_audio_url: string | null;
  mask_enabled: number;
  mask_height: number;
  duration_ms: number;
  total_scenes: number;
  total_sentences: number;
  ai_enriched: number;
  created_at: number;
}

interface FilmSceneDbRow {
  film_id: string;
  scene_no: number;
  title: string | null;
  title_en: string | null;
  summary: string | null;
  start_ms: number | null;
  end_ms: number | null;
  cue_count: number | null;
  key_expressions_json: string | null;
}

interface FilmCueDbRow {
  film_id: string;
  cue_id: number;
  scene_no: number;
  sentence_no: number;
  start_ms: number;
  end_ms: number;
  en: string;
  zh: string | null;
  is_lyric: number;
}

interface SceneProgressDbRow {
  film_id: string;
  scene_no: number;
  position_ms: number;
  covered_buckets_json: string;
  coverage: number;
  completed: number;
  updated_at: number;
}

interface WeakSentenceDbRow {
  id: number;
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

interface AppStateDbRow {
  id: number;
  active_film_id: string | null;
  last_scene_no: number | null;
  last_mode: string;
  default_speed: number;
  default_pause_sec: number;
  scene_end_action: string;
  skip_lyrics?: number;
  schema_version: number;
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapFilmRow(row: FilmDbRow): FilmRecord {
  const source: FilmSource =
    row.source === 'api' || row.source === 'srt' ? row.source : 'builtin';
  const sliceStatus: FilmSliceStatus =
    row.slice_status === 'slicing' || row.slice_status === 'failed'
      ? row.slice_status
      : 'ready';
  const mediaSource: FilmMediaSource =
    row.media_source === 'lan' ? 'lan' : 'local';

  return {
    id: row.id,
    title: row.title,
    titleEn: row.title_en ?? undefined,
    source,
    sliceStatus,
    sliceError: row.slice_error ?? undefined,
    mediaSource,
    localVideoRelPath: row.local_video_rel_path ?? undefined,
    localAudioRelPath: row.local_audio_rel_path ?? undefined,
    localVideoName: row.local_video_name ?? undefined,
    localAudioName: row.local_audio_name ?? undefined,
    lanVideoUrl: row.lan_video_url ?? undefined,
    lanAudioUrl: row.lan_audio_url ?? undefined,
    maskEnabled: row.mask_enabled === 1,
    maskHeight: row.mask_height || 68,
    durationMs: row.duration_ms || 0,
    totalScenes: row.total_scenes || 0,
    totalSentences: row.total_sentences || 0,
    aiEnriched: row.ai_enriched === 1,
    createdAt: row.created_at,
  };
}

function mapProgressRow(row: SceneProgressDbRow): FilmSceneProgressRow {
  const rawRanges = parseJsonSafe<unknown[]>(row.covered_buckets_json, []);
  const coveredRanges: BucketRange[] = [];
  for (const r of rawRanges) {
    if (
      Array.isArray(r) &&
      r.length >= 2 &&
      typeof r[0] === 'number' &&
      typeof r[1] === 'number'
    ) {
      coveredRanges.push([Math.max(0, Math.floor(r[0])), Math.max(0, Math.floor(r[1]))]);
    }
  }
  const normalizedCoverage = Number.isFinite(row.coverage)
    ? Math.max(0, Math.min(1, row.coverage))
    : 0;
  return {
    filmId: row.film_id,
    sceneNo: row.scene_no,
    positionMs: Math.max(0, Math.floor(row.position_ms || 0)),
    coveredRanges,
    coveragePct: Math.min(100, Math.round(normalizedCoverage * 100)),
    completed: Math.max(0, Math.min(MAX_WATCHES, Math.floor(row.completed || 0))),
    updatedAt: row.updated_at,
  };
}

function mapWeakRow(row: WeakSentenceDbRow): WeakSentenceRecord {
  return {
    id: row.id,
    filmId: row.film_id,
    sceneNo: row.scene_no,
    cueId: row.cue_id ?? undefined,
    sentenceNo: row.sentence_no,
    absTimeMs: row.abs_time_ms,
    en: row.en,
    zh: row.zh ?? undefined,
    peekCount: Math.max(0, Math.floor(row.peek_count || 0)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAppStateRow(row: AppStateDbRow | null): AppStateRecord {
  if (!row) {
    return {
      activeFilmId: null,
      lastSceneNo: null,
      lastMode: 'video',
      defaultSpeed: 1.0,
      defaultPauseSec: 0,
      sceneEndAction: 'pause',
      skipLyrics: false,
      schemaVersion: DB_SCHEMA_VERSION,
    };
  }
  const lastMode: PlayerMode = row.last_mode === 'audio' ? 'audio' : 'video';
  const sceneEndAction: SceneEndAction =
    row.scene_end_action === 'loop' || row.scene_end_action === 'next'
      ? row.scene_end_action
      : 'pause';
  return {
    activeFilmId: row.active_film_id ?? null,
    lastSceneNo:
      typeof row.last_scene_no === 'number' ? row.last_scene_no : null,
    lastMode,
    defaultSpeed:
      typeof row.default_speed === 'number' && row.default_speed > 0
        ? row.default_speed
        : 1.0,
    defaultPauseSec:
      row.default_pause_sec === 2 || row.default_pause_sec === 4
        ? row.default_pause_sec
        : 0,
    sceneEndAction,
    skipLyrics: row.skip_lyrics === 1,
    schemaVersion: row.schema_version || DB_SCHEMA_VERSION,
  };
}

export interface ImportFilmParams {
  filmId: string;
  source: FilmSource;
  movieData: Movie100LSData;
  mediaSource?: FilmMediaSource;
  localVideoRelPath?: string;
  localAudioRelPath?: string;
  localVideoName?: string;
  localAudioName?: string;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  maskEnabled?: boolean;
  maskHeight?: number;
  createdAt?: number;
  setActive?: boolean;
}

/**
 * 在已有事务内写入一部完整影片（films + film_scenes + film_cues）。
 * 默认所有场景为 0 遍（绝不写假种子进度）。
 */
export async function importFilmInTx(
  db: SqlExecutor,
  params: ImportFilmParams
): Promise<FilmRecord> {
  const { filmId, source, movieData } = params;
  const now = params.createdAt ?? Date.now();
  const totalScenes = movieData.scenes.length;
  const totalSentences = movieData.cues.length;
  const durationMs =
    movieData.durationMs ||
    (movieData.cues.length > 0
      ? movieData.cues[movieData.cues.length - 1].endMs
      : 0);

  await db.runAsync(
    `INSERT OR REPLACE INTO films (
      id, title, title_en, source, slice_status, slice_error,
      media_source, local_video_rel_path, local_audio_rel_path,
      local_video_name, local_audio_name, lan_video_url, lan_audio_url,
      mask_enabled, mask_height, duration_ms, total_scenes, total_sentences,
      ai_enriched, created_at
    ) VALUES (?, ?, ?, ?, 'ready', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      filmId,
      movieData.title,
      movieData.titleEn ?? null,
      source,
      params.mediaSource ?? 'local',
      params.localVideoRelPath ?? null,
      params.localAudioRelPath ?? null,
      params.localVideoName ?? null,
      params.localAudioName ?? null,
      params.lanVideoUrl ?? null,
      params.lanAudioUrl ?? null,
      params.maskEnabled ? 1 : 0,
      params.maskHeight ?? 68,
      durationMs,
      totalScenes,
      totalSentences,
      movieData.aiEnriched ? 1 : 0,
      now,
    ]
  );

  await db.runAsync('DELETE FROM film_scenes WHERE film_id = ?', [filmId]);
  await db.runAsync('DELETE FROM film_cues WHERE film_id = ?', [filmId]);

  for (let sIdx = 0; sIdx < movieData.scenes.length; sIdx += 1) {
    const scene = movieData.scenes[sIdx];
    const sceneNo = scene.index || sIdx + 1;
    await db.runAsync(
      `INSERT INTO film_scenes (
        film_id, scene_no, title, title_en, summary,
        start_ms, end_ms, cue_count, key_expressions_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        filmId,
        sceneNo,
        scene.title,
        scene.titleEn ?? null,
        scene.summary ?? null,
        scene.startMs,
        scene.endMs,
        scene.cueCount,
        JSON.stringify(scene.keyExpressions ?? []),
      ]
    );

    const safeStart = Math.max(0, scene.cueStartIndex);
    const safeEnd = Math.min(movieData.cues.length - 1, scene.cueEndIndex);
    for (let cIdx = safeStart; cIdx <= safeEnd; cIdx += 1) {
      const cue = movieData.cues[cIdx];
      const sentenceNo = cIdx - safeStart + 1;
      await db.runAsync(
        `INSERT OR REPLACE INTO film_cues (
          film_id, cue_id, scene_no, sentence_no,
          start_ms, end_ms, en, zh, is_lyric
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          filmId,
          cue.id,
          sceneNo,
          sentenceNo,
          cue.startMs,
          cue.endMs,
          cue.en,
          cue.zh ?? null,
          cue.isLyric ? 1 : 0,
        ]
      );
    }
  }

  if (params.setActive) {
    await db.runAsync(
      `UPDATE app_state SET active_film_id = ?, last_scene_no = NULL WHERE id = 1`,
      [filmId]
    );
  }

  const row = await db.getFirstAsync<FilmDbRow>(
    'SELECT * FROM films WHERE id = ?',
    [filmId]
  );
  if (!row) {
    throw new Error(`影片 ${filmId} 写入失败`);
  }
  return mapFilmRow(row);
}

export interface UpdateFilmMediaPatch {
  mediaSource?: FilmMediaSource;
  localVideoRelPath?: string | null;
  localAudioRelPath?: string | null;
  localVideoName?: string | null;
  localAudioName?: string | null;
  lanVideoUrl?: string | null;
  lanAudioUrl?: string | null;
  maskEnabled?: boolean;
  maskHeight?: number;
}

export class Ls100Repository {
  private readonly db: SqlExecutor;

  constructor(db: SqlExecutor) {
    this.db = db;
  }

  async getAppState(): Promise<AppStateRecord> {
    const row = await this.db.getFirstAsync<AppStateDbRow>(
      'SELECT * FROM app_state WHERE id = 1'
    );
    return mapAppStateRow(row);
  }

  async updateAppState(
    patch: Partial<Omit<AppStateRecord, 'schemaVersion'>>
  ): Promise<AppStateRecord> {
    const current = await this.getAppState();
    const next: AppStateRecord = {
      ...current,
      ...patch,
    };
    await this.db.runAsync(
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
        next.activeFilmId,
        next.lastSceneNo,
        next.lastMode,
        next.defaultSpeed,
        next.defaultPauseSec,
        next.sceneEndAction,
        next.skipLyrics ? 1 : 0,
      ]
    );
    return next;
  }

  async listFilmSummaries(): Promise<FilmSummary[]> {
    const films = await this.db.getAllAsync<FilmDbRow>(
      'SELECT * FROM films ORDER BY created_at DESC'
    );
    if (films.length === 0) return [];

    const progressStats = await this.db.getAllAsync<{
      film_id: string;
      total_completed: number;
      mastered_count: number;
    }>(
      `SELECT film_id,
              COALESCE(SUM(completed), 0) AS total_completed,
              COALESCE(SUM(CASE WHEN completed >= 100 THEN 1 ELSE 0 END), 0) AS mastered_count
       FROM scene_progress
       GROUP BY film_id`
    );

    const weakStats = await this.db.getAllAsync<{
      film_id: string;
      weak_count: number;
    }>(
      `SELECT film_id, COUNT(*) AS weak_count
       FROM weak_sentences
       GROUP BY film_id`
    );

    const progMap = new Map(progressStats.map((r) => [r.film_id, r]));
    const weakMap = new Map(weakStats.map((r) => [r.film_id, r.weak_count]));

    return films.map((row) => {
      const film = mapFilmRow(row);
      const pStat = progMap.get(film.id);
      const completedPasses = pStat?.total_completed ?? 0;
      const masteredScenes = pStat?.mastered_count ?? 0;
      const { avgWatch, overallPct } = computeOverallProgress(
        film.totalScenes,
        completedPasses
      );
      return {
        ...film,
        completedPasses,
        avgWatch,
        overallPct,
        masteredScenes,
        weakCount: weakMap.get(film.id) ?? 0,
      };
    });
  }

  async getFilmById(filmId: string): Promise<FilmRecord | null> {
    const row = await this.db.getFirstAsync<FilmDbRow>(
      'SELECT * FROM films WHERE id = ?',
      [filmId]
    );
    return row ? mapFilmRow(row) : null;
  }

  async loadFilmData(filmId: string): Promise<LoadedFilmData | null> {
    const film = await this.getFilmById(filmId);
    if (!film) return null;

    const sceneRows = await this.db.getAllAsync<FilmSceneDbRow>(
      'SELECT * FROM film_scenes WHERE film_id = ? ORDER BY scene_no ASC',
      [filmId]
    );
    const cueRows = await this.db.getAllAsync<FilmCueDbRow>(
      'SELECT * FROM film_cues WHERE film_id = ? ORDER BY scene_no ASC, sentence_no ASC, cue_id ASC',
      [filmId]
    );
    const progressRows = await this.db.getAllAsync<SceneProgressDbRow>(
      'SELECT * FROM scene_progress WHERE film_id = ?',
      [filmId]
    );
    const weakRows = await this.db.getAllAsync<WeakSentenceDbRow>(
      'SELECT * FROM weak_sentences WHERE film_id = ? ORDER BY updated_at DESC, peek_count DESC',
      [filmId]
    );

    const cues: SubtitleCue[] = cueRows.map((c) => ({
      id: c.cue_id,
      startMs: c.start_ms,
      endMs: c.end_ms,
      en: c.en,
      zh: c.zh ?? undefined,
      isLyric: c.is_lyric === 1,
    }));

    const cueIndexRangeByScene = new Map<number, { start: number; end: number }>();
    for (let i = 0; i < cueRows.length; i += 1) {
      const sNo = cueRows[i].scene_no;
      const existing = cueIndexRangeByScene.get(sNo);
      if (!existing) {
        cueIndexRangeByScene.set(sNo, { start: i, end: i });
      } else {
        existing.end = i;
      }
    }

    const scenes: MovieScene[] = sceneRows.map((s) => {
      const range = cueIndexRangeByScene.get(s.scene_no);
      const cueStartIndex = range ? range.start : 0;
      const cueEndIndex = range ? range.end : -1;
      const cueCount = range ? range.end - range.start + 1 : s.cue_count ?? 0;
      const startMs =
        s.start_ms ?? (range ? cues[range.start].startMs : 0);
      const endMs =
        s.end_ms ?? (range ? cues[range.end].endMs : startMs);
      const durationSec = Math.max(1, Math.round((endMs - startMs) / 1000));
      const keyExpressions = parseJsonSafe<KeyExpression[]>(
        s.key_expressions_json,
        []
      );
      return {
        id: `scene-${String(s.scene_no).padStart(2, '0')}`,
        index: s.scene_no,
        title: s.title ?? `Scene ${s.scene_no}`,
        titleEn: s.title_en ?? `Scene ${s.scene_no}`,
        summary: s.summary ?? '',
        startMs,
        endMs,
        durationSec,
        cueStartIndex,
        cueEndIndex,
        cueCount,
        keyExpressions,
      };
    });

    const movieData: Movie100LSData = {
      version: 1,
      movieId: film.id,
      title: film.title,
      titleEn: film.titleEn ?? film.title,
      durationMs: film.durationMs,
      totalCues: cues.length,
      totalScenes: scenes.length,
      generatedAt: new Date(film.createdAt).toISOString(),
      aiEnriched: film.aiEnriched,
      scenes,
      cues,
    };

    const progressBySceneNo: Record<number, FilmSceneProgressRow> = {};
    for (const row of progressRows) {
      const mapped = mapProgressRow(row);
      progressBySceneNo[mapped.sceneNo] = mapped;
    }

    return {
      film,
      movieData,
      progressBySceneNo,
      weakSentences: weakRows.map(mapWeakRow),
    };
  }

  async importFilm(params: ImportFilmParams): Promise<FilmRecord> {
    return this.db.withTransactionAsync(() => importFilmInTx(this.db, params));
  }

  async updateFilmMedia(
    filmId: string,
    patch: UpdateFilmMediaPatch
  ): Promise<FilmRecord | null> {
    const existing = await this.getFilmById(filmId);
    if (!existing) return null;

    const nextMediaSource = patch.mediaSource ?? existing.mediaSource;
    const nextLocalVideoRelPath =
      patch.localVideoRelPath === undefined
        ? existing.localVideoRelPath ?? null
        : patch.localVideoRelPath;
    const nextLocalAudioRelPath =
      patch.localAudioRelPath === undefined
        ? existing.localAudioRelPath ?? null
        : patch.localAudioRelPath;
    const nextLocalVideoName =
      patch.localVideoName === undefined
        ? existing.localVideoName ?? null
        : patch.localVideoName;
    const nextLocalAudioName =
      patch.localAudioName === undefined
        ? existing.localAudioName ?? null
        : patch.localAudioName;
    const nextLanVideoUrl =
      patch.lanVideoUrl === undefined
        ? existing.lanVideoUrl ?? null
        : patch.lanVideoUrl;
    const nextLanAudioUrl =
      patch.lanAudioUrl === undefined
        ? existing.lanAudioUrl ?? null
        : patch.lanAudioUrl;
    const nextMaskEnabled =
      patch.maskEnabled === undefined ? existing.maskEnabled : patch.maskEnabled;
    const nextMaskHeight =
      patch.maskHeight === undefined ? existing.maskHeight : patch.maskHeight;

    await this.db.runAsync(
      `UPDATE films
       SET media_source = ?,
           local_video_rel_path = ?,
           local_audio_rel_path = ?,
           local_video_name = ?,
           local_audio_name = ?,
           lan_video_url = ?,
           lan_audio_url = ?,
           mask_enabled = ?,
           mask_height = ?
       WHERE id = ?`,
      [
        nextMediaSource,
        nextLocalVideoRelPath,
        nextLocalAudioRelPath,
        nextLocalVideoName,
        nextLocalAudioName,
        nextLanVideoUrl,
        nextLanAudioUrl,
        nextMaskEnabled ? 1 : 0,
        nextMaskHeight,
        filmId,
      ]
    );

    return this.getFilmById(filmId);
  }

  /**
   * 原子删除单部影片的所有 SQLite 记录，并自动将 active_film_id 切到剩余最新片或 null。
   * 调用方负责联动删除 `Documents/media/{filmId}/` 磁盘文件。
   */
  async deleteFilm(
    filmId: string
  ): Promise<{ nextActiveFilmId: string | null }> {
    return this.db.withTransactionAsync(async () => {
      await this.db.runAsync('DELETE FROM weak_sentences WHERE film_id = ?', [
        filmId,
      ]);
      await this.db.runAsync('DELETE FROM scene_progress WHERE film_id = ?', [
        filmId,
      ]);
      await this.db.runAsync('DELETE FROM film_cues WHERE film_id = ?', [
        filmId,
      ]);
      await this.db.runAsync('DELETE FROM film_scenes WHERE film_id = ?', [
        filmId,
      ]);
      await this.db.runAsync('DELETE FROM films WHERE id = ?', [filmId]);

      const state = await this.getAppState();
      if (state.activeFilmId !== filmId) {
        return { nextActiveFilmId: state.activeFilmId };
      }

      const fallback = await this.db.getFirstAsync<{ id: string }>(
        'SELECT id FROM films ORDER BY created_at DESC LIMIT 1'
      );
      const nextActiveFilmId = fallback?.id ?? null;
      await this.db.runAsync(
        'UPDATE app_state SET active_film_id = ?, last_scene_no = NULL WHERE id = 1',
        [nextActiveFilmId]
      );
      return { nextActiveFilmId };
    });
  }

  async clearAllFilms(): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('DELETE FROM weak_sentences');
      await this.db.runAsync('DELETE FROM scene_progress');
      await this.db.runAsync('DELETE FROM film_cues');
      await this.db.runAsync('DELETE FROM film_scenes');
      await this.db.runAsync('DELETE FROM films');
      await this.db.runAsync(
        'UPDATE app_state SET active_film_id = NULL, last_scene_no = NULL WHERE id = 1'
      );
    });
  }

  /**
   * 持久化断点位置与压缩秒桶（保留当前 completed 遍数，音视频模式共用同一行）。
   */
  async saveSceneProgress(
    filmId: string,
    sceneNo: number,
    input: {
      positionMs: number;
      coveredRanges: readonly BucketRange[];
      coveragePct: number;
      updatedAt?: number;
    }
  ): Promise<void> {
    const normalizedRanges = compressBucketsToRanges(
      expandRangesToBuckets(input.coveredRanges)
    );
    const coverage = Math.max(0, Math.min(1, input.coveragePct / 100));
    const positionMs = Math.max(0, Math.floor(input.positionMs));
    const now = input.updatedAt ?? Date.now();

    await this.db.runAsync(
      `INSERT INTO scene_progress (
        film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT (film_id, scene_no) DO UPDATE SET
        position_ms = excluded.position_ms,
        covered_buckets_json = excluded.covered_buckets_json,
        coverage = excluded.coverage,
        updated_at = excluded.updated_at`,
      [
        filmId,
        sceneNo,
        positionMs,
        JSON.stringify(normalizedRanges),
        coverage,
        now,
      ]
    );
  }

  /**
   * 完成本遍打卡：completed + 1（上限 100），清空本遍断点与覆盖秒桶。
   */
  async completeSceneWatch(filmId: string, sceneNo: number): Promise<number> {
    const now = Date.now();
    const existing = await this.db.getFirstAsync<{ completed: number }>(
      'SELECT completed FROM scene_progress WHERE film_id = ? AND scene_no = ?',
      [filmId, sceneNo]
    );
    const nextCompleted = Math.min(
      MAX_WATCHES,
      (existing?.completed ?? 0) + 1
    );

    await this.db.runAsync(
      `INSERT INTO scene_progress (
        film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
      ) VALUES (?, ?, 0, '[]', 0, ?, ?)
      ON CONFLICT (film_id, scene_no) DO UPDATE SET
        position_ms = 0,
        covered_buckets_json = '[]',
        coverage = 0,
        completed = excluded.completed,
        updated_at = excluded.updated_at`,
      [filmId, sceneNo, nextCompleted, now]
    );
    return nextCompleted;
  }

  /**
   * 全局校准单部影片全部场景遍数（保留各场景当前断点与覆盖秒桶，不影响其他影片）。
   */
  async calibrateAllScenes(
    filmId: string,
    completedWatches: number
  ): Promise<void> {
    const safeCompleted = Math.max(
      0,
      Math.min(MAX_WATCHES, Math.floor(completedWatches))
    );
    const now = Date.now();

    await this.db.withTransactionAsync(async () => {
      const scenes = await this.db.getAllAsync<{ scene_no: number }>(
        'SELECT scene_no FROM film_scenes WHERE film_id = ?',
        [filmId]
      );
      for (const s of scenes) {
        await this.db.runAsync(
          `INSERT INTO scene_progress (
            film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
          ) VALUES (?, ?, 0, '[]', 0, ?, ?)
          ON CONFLICT (film_id, scene_no) DO UPDATE SET
            completed = excluded.completed,
            updated_at = excluded.updated_at`,
          [filmId, s.scene_no, safeCompleted, now]
        );
      }
    });
  }

  /**
   * 单场景遍数精准微调（防误打卡撤回，保留当前断点与覆盖秒桶）。
   */
  async setSingleSceneWatches(
    filmId: string,
    sceneNo: number,
    completedWatches: number
  ): Promise<number> {
    const safeCompleted = Math.max(
      0,
      Math.min(MAX_WATCHES, Math.floor(completedWatches))
    );
    const now = Date.now();
    await this.db.runAsync(
      `INSERT INTO scene_progress (
        film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
      ) VALUES (?, ?, 0, '[]', 0, ?, ?)
      ON CONFLICT (film_id, scene_no) DO UPDATE SET
        completed = excluded.completed,
        updated_at = excluded.updated_at`,
      [filmId, sceneNo, safeCompleted, now]
    );
    return safeCompleted;
  }

  /**
   * 第 4 遍起盲听偷看自动收录薄弱句：首次写入 peek_count = 1，重复偷看累加。
   */
  async recordPeekWeakSentence(
    filmId: string,
    sceneNo: number,
    cue: SubtitleCue,
    sentenceNo: number
  ): Promise<{ isNew: boolean; peekCount: number; record: WeakSentenceRecord }> {
    const now = Date.now();
    const existing = await this.db.getFirstAsync<WeakSentenceDbRow>(
      'SELECT * FROM weak_sentences WHERE film_id = ? AND scene_no = ? AND sentence_no = ?',
      [filmId, sceneNo, sentenceNo]
    );

    await this.db.runAsync(
      `INSERT INTO weak_sentences (
        film_id, scene_no, cue_id, sentence_no, abs_time_ms,
        en, zh, peek_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT (film_id, scene_no, sentence_no) DO UPDATE SET
        cue_id = excluded.cue_id,
        abs_time_ms = excluded.abs_time_ms,
        en = excluded.en,
        zh = excluded.zh,
        peek_count = weak_sentences.peek_count + 1,
        updated_at = excluded.updated_at`,
      [
        filmId,
        sceneNo,
        cue.id,
        sentenceNo,
        cue.startMs,
        cue.en,
        cue.zh ?? null,
        now,
        now,
      ]
    );

    const updated = await this.db.getFirstAsync<WeakSentenceDbRow>(
      'SELECT * FROM weak_sentences WHERE film_id = ? AND scene_no = ? AND sentence_no = ?',
      [filmId, sceneNo, sentenceNo]
    );
    if (!updated) {
      throw new Error('写入薄弱句失败');
    }
    const record = mapWeakRow(updated);
    return {
      isNew: !existing,
      peekCount: record.peekCount,
      record,
    };
  }

  /**
   * 第 3 遍起手动书签收藏/取消薄弱句：手动收藏初始 peek_count = 0（UI 显示「手动收藏」）。
   */
  async toggleWeakSentence(
    filmId: string,
    sceneNo: number,
    cue: SubtitleCue,
    sentenceNo: number
  ): Promise<{ added: boolean }> {
    const existing = await this.db.getFirstAsync<{ id: number }>(
      'SELECT id FROM weak_sentences WHERE film_id = ? AND scene_no = ? AND sentence_no = ?',
      [filmId, sceneNo, sentenceNo]
    );
    if (existing) {
      await this.db.runAsync('DELETE FROM weak_sentences WHERE id = ?', [
        existing.id,
      ]);
      return { added: false };
    }

    const now = Date.now();
    await this.db.runAsync(
      `INSERT INTO weak_sentences (
        film_id, scene_no, cue_id, sentence_no, abs_time_ms,
        en, zh, peek_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        filmId,
        sceneNo,
        cue.id,
        sentenceNo,
        cue.startMs,
        cue.en,
        cue.zh ?? null,
        now,
        now,
      ]
    );
    return { added: true };
  }

  async removeWeakSentenceById(filmId: string, weakId: number): Promise<void> {
    await this.db.runAsync(
      'DELETE FROM weak_sentences WHERE film_id = ? AND id = ?',
      [filmId, weakId]
    );
  }

  async removeWeakSentenceByCueId(filmId: string, cueId: number): Promise<void> {
    await this.db.runAsync(
      'DELETE FROM weak_sentences WHERE film_id = ? AND cue_id = ?',
      [filmId, cueId]
    );
  }
}
