import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MediaSourceConfig, WeakCueRecord } from '../types/ls100';

const KEYS = {
  WATCHES: 'ls100:scene_watches:v1',
  WEAK_CUES: 'ls100:weak_cues:v1',
  MEDIA_CONFIG: 'ls100:media_config:v1',
};

export interface PersistedState {
  sceneWatches: Record<string, number>;
  weakCues: Record<number, WeakCueRecord>;
  mediaConfig: MediaSourceConfig;
}

const DEFAULT_MEDIA_CONFIG: MediaSourceConfig = {
  maskEnabled: false,
  maskHeight: 68,
};

export async function loadPersistedState(): Promise<PersistedState> {
  const [watchesRaw, weakRaw, mediaRaw] = await Promise.all([
    AsyncStorage.getItem(KEYS.WATCHES),
    AsyncStorage.getItem(KEYS.WEAK_CUES),
    AsyncStorage.getItem(KEYS.MEDIA_CONFIG),
  ]);

  return {
    sceneWatches: watchesRaw ? JSON.parse(watchesRaw) : {},
    weakCues: weakRaw ? JSON.parse(weakRaw) : {},
    mediaConfig: mediaRaw
      ? { ...DEFAULT_MEDIA_CONFIG, ...JSON.parse(mediaRaw) }
      : DEFAULT_MEDIA_CONFIG,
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
