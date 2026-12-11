import type {
  LastSessionState,
  MediaSourceConfig,
  Movie100LSData,
  SceneProgressSnapshot,
  WeakCueRecord,
} from '../types/ls100';
import {
  MAX_WATCHES,
  compressBucketsToRanges,
  expandRangesToBuckets,
} from '../utils/ls100Rules';
import type { KeyValueStore, SqlExecutor } from './executor';
import { importFilmInTx } from './repository';

export const MIGRATION_FLAG_KEY = 'ls100:migrated_to_sqlite_v2';
export const DEFAULT_LEGACY_FILM_ID = 'builtin-notting-hill';

export const LEGACY_KEYS = {
  WATCHES: 'ls100:scene_watches:v1',
  WEAK_CUES: 'ls100:weak_cues:v1',
  MEDIA_CONFIG: 'ls100:media_config:v1',
  SCENE_PROGRESS: 'ls100:scene_progress:v1',
  LAST_SESSION: 'ls100:last_session:v1',
} as const;

export interface MigrationResult {
  alreadyMigrated: boolean;
  migrated: boolean;
  activeFilmId: string | null;
  migratedWatches: number;
  migratedWeakCues: number;
}

function safeParseObject<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

export function parseLegacySceneNo(sceneId: string): number | null {
  const match = /(\d+)$/.exec(sceneId.trim());
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 1 ? num : null;
}

export interface MigrateAsyncStorageParams {
  db: SqlExecutor;
  kv: KeyValueStore;
  nottingHillData: Movie100LSData;
  legacyFilmId?: string;
  migrateMediaFile?: (
    legacyUri: string | undefined,
    filmId: string,
    kind: 'video' | 'audio'
  ) => Promise<string | undefined>;
}

/**
 * 幂等单事务 v1/Phase 1 AsyncStorage → SQLite v2 无损迁移器。
 * - 若已写入 `ls100:migrated_to_sqlite_v2 = '1'`，直接幂等跳过；
 * - 若检测到任意有效存量数据，在单 SQLite 事务内创建 `builtin-notting-hill` 并迁入全部进度/薄弱句/媒资；
 * - 旧 AsyncStorage 键保留只读不删，防止极端回滚丢数据；
 * - 若为全新安装（无任何存量），写入迁移标记并保持数据库为空（首页进 EmptyHome）。
 */
export async function migrateAsyncStorageToSqlite(
  params: MigrateAsyncStorageParams
): Promise<MigrationResult> {
  const { db, kv, nottingHillData, migrateMediaFile } = params;
  const filmId = params.legacyFilmId ?? DEFAULT_LEGACY_FILM_ID;

  const alreadyFlag = await kv.getItem(MIGRATION_FLAG_KEY);
  if (alreadyFlag === '1') {
    const state = await db.getFirstAsync<{ active_film_id: string | null }>(
      'SELECT active_film_id FROM app_state WHERE id = 1'
    );
    return {
      alreadyMigrated: true,
      migrated: false,
      activeFilmId: state?.active_film_id ?? null,
      migratedWatches: 0,
      migratedWeakCues: 0,
    };
  }

  const [watchesRaw, weakRaw, mediaRaw, progressRaw, lastSessionRaw] =
    await Promise.all([
      kv.getItem(LEGACY_KEYS.WATCHES).catch(() => null),
      kv.getItem(LEGACY_KEYS.WEAK_CUES).catch(() => null),
      kv.getItem(LEGACY_KEYS.MEDIA_CONFIG).catch(() => null),
      kv.getItem(LEGACY_KEYS.SCENE_PROGRESS).catch(() => null),
      kv.getItem(LEGACY_KEYS.LAST_SESSION).catch(() => null),
    ]);

  const watchesObj = safeParseObject<Record<string, unknown>>(watchesRaw) ?? {};
  const weakObj = safeParseObject<Record<string, WeakCueRecord>>(weakRaw) ?? {};
  const mediaObj = safeParseObject<Partial<MediaSourceConfig>>(mediaRaw) ?? {};
  const progressObj =
    safeParseObject<Record<string, SceneProgressSnapshot>>(progressRaw) ?? {};
  const lastSessionObj =
    safeParseObject<Partial<LastSessionState>>(lastSessionRaw);

  const validWatches = new Map<number, number>();
  for (const [sceneId, count] of Object.entries(watchesObj)) {
    const sceneNo = parseLegacySceneNo(sceneId);
    if (
      sceneNo !== null &&
      typeof count === 'number' &&
      Number.isFinite(count) &&
      count > 0
    ) {
      validWatches.set(sceneNo, Math.min(MAX_WATCHES, Math.floor(count)));
    }
  }

  const validProgress = new Map<number, SceneProgressSnapshot>();
  for (const [sceneId, snap] of Object.entries(progressObj)) {
    const sceneNo = parseLegacySceneNo(sceneId);
    if (
      sceneNo !== null &&
      snap &&
      typeof snap === 'object' &&
      (snap.positionMs > 0 || snap.coveragePct > 0)
    ) {
      validProgress.set(sceneNo, snap);
    }
  }

  const validWeakList = Object.values(weakObj).filter(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof item.cueId === 'number' &&
      typeof item.sceneId === 'string' &&
      typeof item.en === 'string'
  );

  const hasMediaData = Boolean(
    mediaObj.videoUri ||
      mediaObj.audioUri ||
      mediaObj.lanVideoUrl ||
      mediaObj.lanAudioUrl ||
      mediaObj.maskEnabled
  );

  const hasAnyLegacyData =
    validWatches.size > 0 ||
    validProgress.size > 0 ||
    validWeakList.length > 0 ||
    hasMediaData;

  if (!hasAnyLegacyData) {
    await kv.setItem(MIGRATION_FLAG_KEY, '1');
    return {
      alreadyMigrated: false,
      migrated: false,
      activeFilmId: null,
      migratedWatches: 0,
      migratedWeakCues: 0,
    };
  }

  // 先在事务外做可选的本地文件目录规范化（将 Documents/media/video.mp4 -> Documents/media/builtin-notting-hill/video-*.mp4）
  let localVideoRelPath: string | undefined;
  let localAudioRelPath: string | undefined;
  if (migrateMediaFile) {
    localVideoRelPath = await migrateMediaFile(
      mediaObj.videoUri,
      filmId,
      'video'
    );
    localAudioRelPath = await migrateMediaFile(
      mediaObj.audioUri,
      filmId,
      'audio'
    );
  }

  const hasLocal = Boolean(localVideoRelPath || localAudioRelPath);
  const hasLan = Boolean(mediaObj.lanVideoUrl || mediaObj.lanAudioUrl);
  const mediaSource = !hasLocal && hasLan ? 'lan' : 'local';

  // 建立 cueId -> { sceneNo, sentenceNo } 快速映射表
  const cueLocationMap = new Map<number, { sceneNo: number; sentenceNo: number }>();
  for (const scene of nottingHillData.scenes) {
    const safeStart = Math.max(0, scene.cueStartIndex);
    const safeEnd = Math.min(nottingHillData.cues.length - 1, scene.cueEndIndex);
    for (let i = safeStart; i <= safeEnd; i += 1) {
      cueLocationMap.set(nottingHillData.cues[i].id, {
        sceneNo: scene.index,
        sentenceNo: i - safeStart + 1,
      });
    }
  }

  const now = Date.now();
  let migratedWeakCues = 0;

  await db.withTransactionAsync(async () => {
    await importFilmInTx(db, {
      filmId,
      source: 'builtin',
      movieData: nottingHillData,
      mediaSource,
      localVideoRelPath,
      localAudioRelPath,
      localVideoName: localVideoRelPath ? mediaObj.videoName : undefined,
      localAudioName: localAudioRelPath ? mediaObj.audioName : undefined,
      lanVideoUrl: mediaObj.lanVideoUrl,
      lanAudioUrl: mediaObj.lanAudioUrl,
      maskEnabled: Boolean(mediaObj.maskEnabled),
      maskHeight:
        typeof mediaObj.maskHeight === 'number' && mediaObj.maskHeight > 0
          ? mediaObj.maskHeight
          : 68,
      createdAt: now,
      setActive: true,
    });

    const allSceneNos = new Set<number>([
      ...validWatches.keys(),
      ...validProgress.keys(),
    ]);
    for (const sceneNo of allSceneNos) {
      const completed = validWatches.get(sceneNo) ?? 0;
      const snap = validProgress.get(sceneNo);
      const ranges = snap
        ? compressBucketsToRanges(expandRangesToBuckets(snap.coveredRanges ?? []))
        : [];
      const coverage = snap
        ? Math.max(0, Math.min(1, (snap.coveragePct || 0) / 100))
        : 0;
      const positionMs = snap ? Math.max(0, Math.floor(snap.positionMs || 0)) : 0;
      const updatedAt = snap?.updatedAt ?? now;

      await db.runAsync(
        `INSERT OR REPLACE INTO scene_progress (
          film_id, scene_no, position_ms, covered_buckets_json, coverage, completed, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          filmId,
          sceneNo,
          positionMs,
          JSON.stringify(ranges),
          coverage,
          completed,
          updatedAt,
        ]
      );
    }

    for (const weak of validWeakList) {
      const located = cueLocationMap.get(weak.cueId);
      const sceneNo = located?.sceneNo ?? parseLegacySceneNo(weak.sceneId) ?? 1;
      const sentenceNo = located?.sentenceNo ?? Math.max(1, weak.cueId);
      const peekCount = Math.max(1, Math.floor(weak.peekCount || 1));
      const updatedAt = weak.updatedAt || now;

      await db.runAsync(
        `INSERT INTO weak_sentences (
          film_id, scene_no, cue_id, sentence_no, abs_time_ms,
          en, zh, peek_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (film_id, scene_no, sentence_no) DO UPDATE SET
          peek_count = MAX(weak_sentences.peek_count, excluded.peek_count),
          updated_at = MAX(weak_sentences.updated_at, excluded.updated_at)`,
        [
          filmId,
          sceneNo,
          weak.cueId,
          sentenceNo,
          Math.max(0, Math.floor(weak.startMs || 0)),
          weak.en,
          weak.zh ?? null,
          peekCount,
          updatedAt,
          updatedAt,
        ]
      );
      migratedWeakCues += 1;
    }

    const lastSceneNo =
      lastSessionObj?.sceneId ? parseLegacySceneNo(lastSessionObj.sceneId) : null;
    const lastMode = lastSessionObj?.mode === 'audio' ? 'audio' : 'video';
    await db.runAsync(
      `UPDATE app_state SET active_film_id = ?, last_scene_no = ?, last_mode = ? WHERE id = 1`,
      [filmId, lastSceneNo, lastMode]
    );
  });

  await kv.setItem(MIGRATION_FLAG_KEY, '1');

  return {
    alreadyMigrated: false,
    migrated: true,
    activeFilmId: filmId,
    migratedWatches: validWatches.size,
    migratedWeakCues,
  };
}
