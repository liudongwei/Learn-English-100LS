import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useAudioPlayer } from 'expo-audio';
import { useVideoPlayer } from 'expo-video';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import nottingHillRaw from './src/data/notting-hill.100ls.json';
import type {
  MediaSourceConfig,
  Movie100LSData,
  MovieScene,
  SubtitleCue,
  WeakCueRecord,
} from './src/types/ls100';
import {
  loadPersistedState,
  saveMediaConfig,
  saveSceneWatches,
  saveWeakCues,
} from './src/storage/progressStore';
import { isLocalMediaAvailable } from './src/storage/mediaAssets';
import {
  enableBackgroundAudio,
  type BackgroundAudioState,
} from './src/utils/audioSession';
import { SceneListScreen } from './src/components/SceneListScreen';
import { PlayerScreen } from './src/components/PlayerScreen';
import { MediaSetupModal } from './src/components/MediaSetupModal';
import { WeakCuesModal } from './src/components/WeakCuesModal';

const movieData = nottingHillRaw as Movie100LSData;

export default function App() {
  const [sceneWatches, setSceneWatches] = useState<Record<string, number>>({});
  const [weakCues, setWeakCues] = useState<Record<number, WeakCueRecord>>({});
  const [mediaConfig, setMediaConfig] = useState<MediaSourceConfig>({
    maskEnabled: false,
    maskHeight: 68,
  });
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);
  const [backgroundAudio, setBackgroundAudio] =
    useState<BackgroundAudioState>('pending');
  const [backgroundAudioError, setBackgroundAudioError] = useState<string | null>(
    null
  );

  const [activeSession, setActiveSession] = useState<{
    scene: MovieScene;
    mode: 'video' | 'audio';
    initialCueStartMs?: number;
  } | null>(null);
  const [setupVisible, setSetupVisible] = useState(false);
  const [weakModalVisible, setWeakModalVisible] = useState(false);

  useEffect(() => {
    loadPersistedState().then((state) => {
      setSceneWatches(state.sceneWatches);
      setWeakCues(state.weakCues);

      // 旧版本把 iOS 的临时收件箱 uri 存了下来，重启后文件已被系统清理。
      // 这里校验并移除，避免继续拿一个读不到的 file:// 去建 AVURLAsset。
      let config = state.mediaConfig;
      const stale: string[] = [];
      if (config.videoUri && !isLocalMediaAvailable(config.videoUri)) {
        config = { ...config, videoUri: undefined, videoName: undefined };
        stale.push('视频');
      }
      if (config.audioUri && !isLocalMediaAvailable(config.audioUri)) {
        config = { ...config, audioUri: undefined, audioName: undefined };
        stale.push('音频');
      }
      if (stale.length > 0) {
        saveMediaConfig(config).catch(() => {});
        setMediaWarning(
          `之前导入的${stale.join('、')}临时文件已失效（iOS 会清理 Expo Go 收件箱），已自动移除，请重新导入。`
        );
      }
      setMediaConfig(config);
    });
  }, []);

  const applyBackgroundAudio = useCallback(() => {
    enableBackgroundAudio()
      .then(() => {
        setBackgroundAudio('ready');
        setBackgroundAudioError(null);
      })
      .catch((e) => {
        setBackgroundAudio('error');
        setBackgroundAudioError(e instanceof Error ? e.message : String(e));
        console.warn('[100LS] 后台音频会话配置失败:', e);
      });
  }, []);

  // 最早时机开启后台音频；expo-video 会在播放器状态变化时重设
  // AVAudioSession，所以每次回到前台再确认一次。
  useEffect(() => {
    applyBackgroundAudio();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') applyBackgroundAudio();
    });
    return () => sub.remove();
  }, [applyBackgroundAudio]);

  // 25 个场景其实是同一部电影的不同时间段。播放器只创建一次，
  // 切换场景时 seek 即可，不再反复销毁/新建 AVPlayerItem。
  const videoSource = mediaConfig.videoUri ?? mediaConfig.lanVideoUrl ?? null;
  const audioSource =
    mediaConfig.audioUri ?? mediaConfig.lanAudioUrl ?? videoSource;

  const videoPlayer = useVideoPlayer(videoSource, (p) => {
    p.timeUpdateEventInterval = 0.2;
    p.preservesPitch = true;
    // 显式去掉静音并拉满音量。expo-video 在 Android 上被音频焦点 duck 时
    // 会执行 volume /= 2，焦点恢复不一定跟着回来，残留值可能接近 0。
    p.muted = false;
    p.volume = 1;
    if (Platform.OS === 'android') {
      // mixWithOthers 让 AudioFocusManager 完全不请求音频焦点，
      // 避免与常驻的 expo-audio 播放器互相 pause / duck。
      p.audioMixingMode = 'mixWithOthers';
    }
  });

  // 不要再传 keepAudioSessionActive: true —— 它会让 expo-audio 在没播放时
  // 也长期占着音频会话，是 Android 上另一个抢焦点来源。
  const audioPlayer = useAudioPlayer(audioSource ?? null, {
    updateInterval: 200,
  });

  const weakCueList = useMemo(
    () => Object.values(weakCues).sort((a, b) => b.peekCount - a.peekCount),
    [weakCues]
  );

  const handleCompleteWatch = (sceneId: string) => {
    const next = {
      ...sceneWatches,
      [sceneId]: Math.min(100, (sceneWatches[sceneId] ?? 0) + 1),
    };
    setSceneWatches(next);
    saveSceneWatches(next).catch(() => {});
    setActiveSession(null);
  };

  const handleCalibrateAllScenes = (completedWatches: number) => {
    const next: Record<string, number> = {};
    for (const s of movieData.scenes) {
      next[s.id] = completedWatches;
    }
    setSceneWatches(next);
    saveSceneWatches(next).catch(() => {});
  };

  const handlePeekCue = (cue: SubtitleCue, scene: MovieScene) => {
    const prev = weakCues[cue.id];
    const next: Record<number, WeakCueRecord> = {
      ...weakCues,
      [cue.id]: {
        cueId: cue.id,
        sceneId: scene.id,
        sceneTitle: scene.title,
        startMs: cue.startMs,
        en: cue.en,
        zh: cue.zh,
        peekCount: (prev?.peekCount ?? 0) + 1,
        updatedAt: Date.now(),
      },
    };
    setWeakCues(next);
    saveWeakCues(next).catch(() => {});
  };

  const handleRemoveWeakCue = (cueId: number) => {
    const next = { ...weakCues };
    delete next[cueId];
    setWeakCues(next);
    saveWeakCues(next).catch(() => {});
  };

  const handleUpdateMediaConfig = (next: MediaSourceConfig) => {
    setMediaConfig(next);
    setMediaWarning(null);
    saveMediaConfig(next).catch(() => {});
  };

  const handleJumpWeakCue = (record: WeakCueRecord) => {
    const targetScene = movieData.scenes.find((s) => s.id === record.sceneId);
    if (!targetScene) return;
    setActiveSession({
      scene: targetScene,
      mode: 'video',
      initialCueStartMs: record.startMs,
    });
  };

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {activeSession ? (
        <PlayerScreen
          key={`${activeSession.scene.id}:${activeSession.initialCueStartMs ?? ''}`}
          movie={movieData}
          scene={activeSession.scene}
          initialMode={activeSession.mode}
          initialCueStartMs={activeSession.initialCueStartMs}
          completedWatches={sceneWatches[activeSession.scene.id] ?? 0}
          mediaConfig={mediaConfig}
          videoPlayer={videoPlayer}
          audioPlayer={audioPlayer}
          backgroundAudio={backgroundAudio}
          backgroundAudioError={backgroundAudioError}
          onRetryBackgroundAudio={applyBackgroundAudio}
          onBack={() => setActiveSession(null)}
          onCompleteWatch={handleCompleteWatch}
          onPeekCue={handlePeekCue}
          onUpdateMediaConfig={handleUpdateMediaConfig}
          onOpenSetup={() => setSetupVisible(true)}
        />
      ) : (
        <SceneListScreen
          movie={movieData}
          sceneWatches={sceneWatches}
          weakCueCount={weakCueList.length}
          mediaConfig={mediaConfig}
          mediaWarning={mediaWarning}
          onSelectScene={(scene, mode) => setActiveSession({ scene, mode })}
          onOpenSetup={() => setSetupVisible(true)}
          onOpenWeakCues={() => setWeakModalVisible(true)}
        />
      )}

      <MediaSetupModal
        visible={setupVisible}
        config={mediaConfig}
        onClose={() => setSetupVisible(false)}
        onSaveConfig={handleUpdateMediaConfig}
        onCalibrateAllScenes={handleCalibrateAllScenes}
      />

      <WeakCuesModal
        visible={weakModalVisible}
        weakCues={weakCueList}
        onClose={() => setWeakModalVisible(false)}
        onJumpToCue={handleJumpWeakCue}
        onRemoveCue={handleRemoveWeakCue}
      />
    </SafeAreaProvider>
  );
}
