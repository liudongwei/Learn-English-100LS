import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Movie100LSData } from '../types/ls100';
import { v1SceneIndexToV2 } from '../utils/sceneIndex';

/**
 * Progress store v2 (local-first source of truth, decision v5).
 * Contract: sceneIndex 0-based (endpoints.md v3); v1 data is 1-based — migration
 * converts via v1SceneIndexToV2 (M2 mapping, single conversion point).
 * Weak cues keyed by movieId so multi-movie isolation holds (spec §13).
 */

const V2_KEY = 'ls100:progress:v2';
const V1_KEYS = {
  WATCHES: 'ls100:scene_watches:v1',
  WEAK: 'ls100:weak_cues:v1',
};

export interface ProgressEntry {
  sceneIndex: number; // 0-based per v2 contract
  passNumber: number; // 1–100
  stageId: string;
  cueIndex: number;
  currentTimeMs: number;
  weakCueIds: number[];
}

export interface MovieProgress {
  scenes: ProgressEntry[];
  updatedAt: string; // ISO 8601
}

export interface WeakCueRecordV2 {
  cueId: number;
  movieId: string;
  sceneId: string;
  sceneTitle: string;
  startMs: number;
  en: string;
  zh?: string;
  peekCount: number;
  updatedAt: number;
}

export interface ProgressStoreState {
  progress: Record<string, MovieProgress>; // keyed by movieId
  weakCues: Record<string, WeakCueRecordV2>; // keyed by `${movieId}:${cueId}`
  migrated: boolean;
}

const EMPTY: ProgressStoreState = { progress: {}, weakCues: {}, migrated: false };

function weakKey(movieId: string, cueId: number): string {
  return `${movieId}:${cueId}`;
}

export async function loadProgressStore(): Promise<ProgressStoreState> {
  const [v2Raw, migratedRaw] = await Promise.all([
    AsyncStorage.getItem(V2_KEY),
    AsyncStorage.getItem('ls100:progress:migrated'),
  ]);
  if (v2Raw) {
    try {
      const parsed = JSON.parse(v2Raw) as { progress?: Record<string, MovieProgress>; weakCues?: Record<string, WeakCueRecordV2> };
      return { progress: parsed.progress ?? {}, weakCues: parsed.weakCues ?? {}, migrated: migratedRaw === '1' };
    } catch {
      return { ...EMPTY };
    }
  }
  // v1 migration (M2): 1-based scene.index -> 0-based sceneIndex.
  const [watchesRaw, weakRaw] = await Promise.all([
    AsyncStorage.getItem(V1_KEYS.WATCHES),
    AsyncStorage.getItem(V1_KEYS.WEAK),
  ]);
  const progress: Record<string, MovieProgress> = {};
  const weakCues: Record<string, WeakCueRecordV2> = {};
  if (watchesRaw) {
    const sceneWatches = JSON.parse(watchesRaw) as Record<string, number>;
    // v1 single-movie shape: scene id -> watch count; derive per-scene entries.
    // (Multi-movie v1 data did not exist; migration covers the bundled sample.)
    progress['notting-hill'] = {
      scenes: Object.entries(sceneWatches).map(([sceneId, count]) => ({
        sceneIndex: v1SceneIndexToV2(Number(sceneId.replace('scene-', ''))),
        passNumber: count,
        stageId: '',
        cueIndex: 0,
        currentTimeMs: 0,
        weakCueIds: [],
      })),
      updatedAt: new Date().toISOString(),
    };
  }
  if (weakRaw) {
    const v1Weak = JSON.parse(weakRaw) as Record<number, import('../types/ls100').WeakCueRecord>;
    for (const [, rec] of Object.entries(v1Weak)) {
      weakCues[weakKey('notting-hill', rec.cueId)] = {
        cueId: rec.cueId,
        movieId: 'notting-hill',
        sceneId: rec.sceneId,
        sceneTitle: rec.sceneTitle,
        startMs: rec.startMs,
        en: rec.en,
        zh: rec.zh,
        peekCount: rec.peekCount,
        updatedAt: rec.updatedAt,
      };
    }
  }
  const state = { progress, weakCues, migrated: true };
  await AsyncStorage.setItem(V2_KEY, JSON.stringify({ progress, weakCues }));
  await AsyncStorage.setItem('ls100:progress:migrated', '1');
  return state;
}

/** Read one movie's progress (0-based sceneIndex per contract). */
export async function loadProgress(movieId: string, content: Movie100LSData): Promise<MovieProgress> {
  const store = await loadProgressStore();
  return store.progress[movieId] ?? { scenes: [], updatedAt: '' };
}

/** Idempotent full-replace write of one scene's progress (contract semantics). */
export async function saveSceneProgress(
  movieId: string,
  entry: ProgressEntry,
): Promise<string> {
  const store = await loadProgressStore();
  const scenes = store.progress[movieId]?.scenes ?? [];
  const idx = scenes.findIndex((s) => s.sceneIndex === entry.sceneIndex);
  const next = idx >= 0 ? scenes.map((s, i) => (i === idx ? entry : s)) : [...scenes, entry];
  const updated: MovieProgress = { scenes: next, updatedAt: new Date().toISOString() };
  const progress = { ...store.progress, [movieId]: updated };
  await AsyncStorage.setItem(V2_KEY, JSON.stringify({ progress, weakCues: store.weakCues }));
  return updated.updatedAt;
}

/** Record a weak-cue peek (偷看字幕 → 薄弱句). */
export async function recordWeakPeek(
  movieId: string,
  content: Movie100LSData,
  cue: { cueId: number; sceneId: string; sceneTitle: string; startMs: number; en: string; zh?: string },
): Promise<void> {
  const store = await loadProgressStore();
  const key = weakKey(movieId, cue.cueId);
  const existing = store.weakCues[key];
  const rec: WeakCueRecordV2 = {
    cueId: cue.cueId,
    movieId,
    sceneId: cue.sceneId,
    sceneTitle: cue.sceneTitle,
    startMs: cue.startMs,
    en: cue.en,
    zh: cue.zh,
    peekCount: existing ? existing.peekCount + 1 : 1,
    updatedAt: Date.now(),
  };
  const weakCues = { ...store.weakCues, [key]: rec };
  await AsyncStorage.setItem(V2_KEY, JSON.stringify({ progress: store.progress, weakCues }));
}

/** Weak cues for one movie (spec §13 per-movie isolation). */
export async function loadWeakCues(movieId: string): Promise<WeakCueRecordV2[]> {
  const store = await loadProgressStore();
  return Object.values(store.weakCues)
    .filter((w) => w.movieId === movieId)
    .sort((a, b) => b.peekCount - a.peekCount);
}
