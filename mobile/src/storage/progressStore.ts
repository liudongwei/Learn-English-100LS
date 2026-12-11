import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  LastSessionState,
  MediaSourceConfig,
  SceneProgressSnapshot,
  WeakCueRecord,
} from '../types/ls100';

const KEYS = {
  WATCHES: 'ls100:scene_watches:v1',
  WEAK_CUES: 'ls100:weak_cues:v1',
  MEDIA_CONFIG: 'ls100:media_config:v1',
  SCENE_PROGRESS: 'ls100:scene_progress:v1',
  LAST_SESSION: 'ls100:last_session:v1',
};

export interface PersistedState {
  sceneWatches: Record<string, number>;
  weakCues: Record<number, WeakCueRecord>;
  mediaConfig: MediaSourceConfig;
  sceneProgress: Record<string, SceneProgressSnapshot>;
  lastSession: LastSessionState | null;
}

const DEFAULT_MEDIA_CONFIG: MediaSourceConfig = {
  maskEnabled: false,
  maskHeight: 68,
};

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export async function loadPersistedState(): Promise<PersistedState> {
  const [watchesRaw, weakRaw, mediaRaw, progressRaw, lastSessionRaw] =
    await Promise.all([
      AsyncStorage.getItem(KEYS.WATCHES).catch(() => null),
      AsyncStorage.getItem(KEYS.WEAK_CUES).catch(() => null),
      AsyncStorage.getItem(KEYS.MEDIA_CONFIG).catch(() => null),
      AsyncStorage.getItem(KEYS.SCENE_PROGRESS).catch(() => null),
      AsyncStorage.getItem(KEYS.LAST_SESSION).catch(() => null),
    ]);

  const parsedWatches = safeJsonParse<Record<string, number>>(watchesRaw, {});
  const sceneWatches: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsedWatches)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      sceneWatches[k] = Math.max(0, Math.min(100, Math.floor(v)));
    }
  }

  const weakCues = safeJsonParse<Record<number, WeakCueRecord>>(weakRaw, {});
  const mediaPartial = safeJsonParse<Partial<MediaSourceConfig>>(mediaRaw, {});
  const mediaConfig: MediaSourceConfig = {
    ...DEFAULT_MEDIA_CONFIG,
    ...mediaPartial,
    maskEnabled: Boolean(mediaPartial.maskEnabled),
    maskHeight:
      typeof mediaPartial.maskHeight === 'number' &&
      Number.isFinite(mediaPartial.maskHeight)
        ? mediaPartial.maskHeight
        : DEFAULT_MEDIA_CONFIG.maskHeight,
  };

  const sceneProgress = safeJsonParse<Record<string, SceneProgressSnapshot>>(
    progressRaw,
    {}
  );

  const parsedSession = safeJsonParse<Partial<LastSessionState> | null>(
    lastSessionRaw,
    null
  );
  const lastSession: LastSessionState | null =
    parsedSession &&
    typeof parsedSession.sceneId === 'string' &&
    (parsedSession.mode === 'video' || parsedSession.mode === 'audio')
      ? {
          sceneId: parsedSession.sceneId,
          mode: parsedSession.mode,
          updatedAt:
            typeof parsedSession.updatedAt === 'number'
              ? parsedSession.updatedAt
              : Date.now(),
        }
      : null;

  return {
    sceneWatches,
    weakCues,
    mediaConfig,
    sceneProgress,
    lastSession,
  };
}

export async function saveSceneWatches(
  sceneWatches: Record<string, number>
): Promise<void> {
  await AsyncStorage.setItem(KEYS.WATCHES, JSON.stringify(sceneWatches));
}

export async function saveWeakCues(
  weakCues: Record<number, WeakCueRecord>
): Promise<void> {
  await AsyncStorage.setItem(KEYS.WEAK_CUES, JSON.stringify(weakCues));
}

export async function saveMediaConfig(
  mediaConfig: MediaSourceConfig
): Promise<void> {
  await AsyncStorage.setItem(KEYS.MEDIA_CONFIG, JSON.stringify(mediaConfig));
}

export async function saveSceneProgress(
  sceneProgress: Record<string, SceneProgressSnapshot>
): Promise<void> {
  await AsyncStorage.setItem(
    KEYS.SCENE_PROGRESS,
    JSON.stringify(sceneProgress)
  );
}

export async function saveLastSession(
  lastSession: LastSessionState | null
): Promise<void> {
  if (!lastSession) {
    await AsyncStorage.removeItem(KEYS.LAST_SESSION);
    return;
  }
  await AsyncStorage.setItem(KEYS.LAST_SESSION, JSON.stringify(lastSession));
}
