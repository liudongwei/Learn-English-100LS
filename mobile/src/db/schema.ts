import type { SqlExecutor } from './executor';

export const DB_SCHEMA_VERSION = 2;

export const CREATE_TABLES_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS films (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  title_en TEXT,
  source TEXT NOT NULL DEFAULT 'builtin',
  slice_status TEXT NOT NULL DEFAULT 'ready',
  slice_error TEXT,
  media_source TEXT NOT NULL DEFAULT 'local',
  local_video_rel_path TEXT,
  local_audio_rel_path TEXT,
  local_video_name TEXT,
  local_audio_name TEXT,
  lan_video_url TEXT,
  lan_audio_url TEXT,
  mask_enabled INTEGER NOT NULL DEFAULT 0,
  mask_height INTEGER NOT NULL DEFAULT 68,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  total_scenes INTEGER NOT NULL DEFAULT 0,
  total_sentences INTEGER NOT NULL DEFAULT 0,
  ai_enriched INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS film_scenes (
  film_id TEXT NOT NULL,
  scene_no INTEGER NOT NULL,
  title TEXT,
  title_en TEXT,
  summary TEXT,
  start_ms INTEGER,
  end_ms INTEGER,
  cue_count INTEGER,
  key_expressions_json TEXT,
  PRIMARY KEY (film_id, scene_no)
);

CREATE TABLE IF NOT EXISTS film_cues (
  film_id TEXT NOT NULL,
  cue_id INTEGER NOT NULL,
  scene_no INTEGER NOT NULL,
  sentence_no INTEGER NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL,
  en TEXT NOT NULL,
  zh TEXT,
  is_lyric INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (film_id, cue_id)
);

CREATE INDEX IF NOT EXISTS idx_film_cues_film_scene_start
  ON film_cues (film_id, scene_no, start_ms);

CREATE TABLE IF NOT EXISTS scene_progress (
  film_id TEXT NOT NULL,
  scene_no INTEGER NOT NULL,
  position_ms INTEGER NOT NULL DEFAULT 0,
  covered_buckets_json TEXT NOT NULL DEFAULT '[]',
  coverage REAL NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (film_id, scene_no)
);

CREATE TABLE IF NOT EXISTS weak_sentences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  film_id TEXT NOT NULL,
  scene_no INTEGER NOT NULL,
  cue_id INTEGER,
  sentence_no INTEGER NOT NULL,
  abs_time_ms INTEGER NOT NULL,
  en TEXT NOT NULL,
  zh TEXT,
  peek_count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (film_id, scene_no, sentence_no)
);

CREATE INDEX IF NOT EXISTS idx_weak_sentences_film_updated
  ON weak_sentences (film_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS app_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active_film_id TEXT,
  last_scene_no INTEGER,
  last_mode TEXT NOT NULL DEFAULT 'video',
  default_speed REAL NOT NULL DEFAULT 1.0,
  default_pause_sec INTEGER NOT NULL DEFAULT 0,
  scene_end_action TEXT NOT NULL DEFAULT 'pause',
  skip_lyrics INTEGER NOT NULL DEFAULT 0,
  schema_version INTEGER NOT NULL DEFAULT 2
);
`;

const ENSURE_APP_STATE_ROW_SQL = `
INSERT OR IGNORE INTO app_state (
  id, active_film_id, last_scene_no, last_mode, default_speed, default_pause_sec, scene_end_action, skip_lyrics, schema_version
) VALUES (1, NULL, NULL, 'video', 1.0, 0, 'pause', 0, 2);
`;

export async function initDatabaseSchema(db: SqlExecutor): Promise<void> {
  await db.execAsync(CREATE_TABLES_SQL);

  // 向下兼容 Phase 2 已建库设备：先补齐 app_state.skip_lyrics 列，再确保单例行存在
  const appStateCols = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(app_state)'
  );
  if (!appStateCols.some((c) => c.name === 'skip_lyrics')) {
    await db.execAsync(
      'ALTER TABLE app_state ADD COLUMN skip_lyrics INTEGER NOT NULL DEFAULT 0;'
    );
  }

  await db.execAsync(ENSURE_APP_STATE_ROW_SQL);
}
