import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { VideoPlayer } from 'expo-video';
import type { AudioPlayer } from 'expo-audio';
import type {
  MediaSourceConfig,
  Movie100LSData,
  MovieScene,
  PlayerMode,
  SceneEndAction,
  SceneProgressSnapshot,
  SubtitleCue,
  SubtitleMode,
} from '../types/ls100';
import {
  MAX_WATCHES,
  SUBTITLE_MODE_LABELS,
  calculateCoveragePercent,
  canCompleteWatch,
  compressBucketsToRanges,
  expandRangesToBuckets,
  findActiveCueIndex,
  formatMs,
  getCheckInGap,
  getCoverageBucketIndex,
  getRecommendedSubtitleMode,
  getStageByCompleted,
  isSubtitleModeLocked,
} from '../utils/ls100Rules';
import type { BackgroundAudioState } from '../utils/audioSession';
import { useTheme } from '../theme';
import { AppPressable, StageBadge, StatusBanner } from './ui';
import {
  AudioEngine,
  type MediaEngineHandle,
  VideoEngine,
} from './MediaEngines';
import { SeekBar } from './SeekBar';
import { DialogueDrawer } from './DialogueDrawer';

const RATES = [0.75, 1.0, 1.25, 1.5] as const;
const PAUSE_STEPS = [0, 2, 4] as const;
const SCENE_END_ACTIONS: SceneEndAction[] = ['pause', 'loop', 'next'];
const MASK_HEIGHT_TIERS = [
  { height: 52, label: '小' },
  { height: 68, label: '中' },
  { height: 96, label: '大' },
] as const;

const SCENE_END_LABELS: Record<SceneEndAction, string> = {
  pause: '播完暂停',
  loop: '单场循环',
  next: '连播下场',
};

export interface PlayerScreenProps {
  movie: Movie100LSData;
  scene: MovieScene;
  initialMode: PlayerMode;
  initialCueStartMs?: number;
  initialLoopCue?: boolean;
  reviewCueId?: number;
  autoPlayOnMount?: boolean;
  initialSpeed?: number;
  initialPauseSec?: number;
  initialSceneEndAction?: SceneEndAction;
  initialSkipLyrics?: boolean;
  completedWatches: number;
  initialProgress?: SceneProgressSnapshot;
  weakCueCount: number;
  weakCueIds: ReadonlySet<number>;
  mediaConfig: MediaSourceConfig;
  videoPlayer: VideoPlayer;
  audioPlayer: AudioPlayer;
  backgroundAudio: BackgroundAudioState;
  backgroundAudioError: string | null;
  onRetryBackgroundAudio: () => void;
  onBack: () => void;
  onSwitchScene: (
    nextScene: MovieScene,
    mode: PlayerMode,
    autoPlay?: boolean
  ) => void;
  onModeChange: (mode: PlayerMode) => void;
  onPreferencesChange?: (patch: {
    defaultSpeed?: number;
    defaultPauseSec?: number;
    sceneEndAction?: SceneEndAction;
    skipLyrics?: boolean;
  }) => void;
  onCompleteWatch: (sceneId: string) => void;
  onSaveProgress: (sceneId: string, snapshot: SceneProgressSnapshot) => void;
  onPeekCue: (
    cue: SubtitleCue,
    scene: MovieScene,
    sentenceNo: number
  ) => Promise<{ isNew: boolean; peekCount: number }>;
  onToggleWeakCue: (
    cue: SubtitleCue,
    scene: MovieScene,
    sentenceNo: number
  ) => Promise<boolean>;
  onResolveReviewCue?: (cueId: number) => Promise<void>;
  onUpdateMediaConfig: (next: MediaSourceConfig) => void;
  onOpenSetup: () => void;
  onOpenWeakCues: () => void;
  onShowToast: (message: string) => void;
}

export function PlayerScreen({
  movie,
  scene,
  initialMode,
  initialCueStartMs,
  initialLoopCue = false,
  reviewCueId,
  autoPlayOnMount = false,
  initialSpeed = 1.0,
  initialPauseSec = 0,
  initialSceneEndAction = 'pause',
  initialSkipLyrics = false,
  completedWatches,
  initialProgress,
  weakCueCount,
  weakCueIds,
  mediaConfig,
  videoPlayer,
  audioPlayer,
  backgroundAudio,
  backgroundAudioError,
  onRetryBackgroundAudio,
  onBack,
  onSwitchScene,
  onModeChange,
  onPreferencesChange,
  onCompleteWatch,
  onSaveProgress,
  onPeekCue,
  onToggleWeakCue,
  onResolveReviewCue,
  onUpdateMediaConfig,
  onOpenSetup,
  onOpenWeakCues,
  onShowToast,
}: PlayerScreenProps) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const isCompactScreen = height < 700;
  const isTablet = width >= theme.breakpoint.md;

  const isMastered = completedWatches >= MAX_WATCHES;
  const nextWatch = isMastered ? MAX_WATCHES + 1 : completedWatches + 1;
  const stage = getStageByCompleted(completedWatches);
  const lockedByStage = isSubtitleModeLocked(nextWatch);
  const recommendedSubMode = getRecommendedSubtitleMode(nextWatch);

  const initialAnchorMs = useMemo(() => {
    if (initialCueStartMs !== undefined) {
      return Math.max(scene.startMs, Math.min(scene.endMs, initialCueStartMs));
    }
    if (initialProgress && initialProgress.positionMs > 0) {
      const resumed = scene.startMs + initialProgress.positionMs;
      if (resumed < scene.endMs - 1000) {
        return Math.max(scene.startMs, Math.min(scene.endMs, resumed));
      }
    }
    return scene.startMs;
  }, [initialCueStartMs, initialProgress, scene.endMs, scene.startMs]);

  const [mode, setMode] = useState<PlayerMode>(initialMode);
  const [modeAnchorMs, setModeAnchorMs] = useState<number>(initialAnchorMs);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>(() =>
    getRecommendedSubtitleMode(nextWatch)
  );
  const [peeking, setPeeking] = useState(false);
  const [peekRemainingSec, setPeekRemainingSec] = useState(0);
  const [loopCue, setLoopCue] = useState(initialLoopCue);
  const [reviewActive, setReviewActive] = useState(Boolean(reviewCueId));
  const [pauseStepIndex, setPauseStepIndex] = useState(() => {
    const idx = PAUSE_STEPS.findIndex((p) => p === initialPauseSec);
    return idx >= 0 ? idx : 0;
  });
  const [shadowCountdown, setShadowCountdown] = useState(false);
  const [rateIndex, setRateIndex] = useState(() => {
    const idx = RATES.findIndex((r) => Math.abs(r - initialSpeed) < 0.01);
    return idx >= 0 ? idx : 1;
  });
  const [sceneEndAction, setSceneEndAction] = useState<SceneEndAction>(
    initialSceneEndAction
  );
  const [skipLyrics, setSkipLyrics] = useState(initialSkipLyrics);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [sessionPeekedIds, setSessionPeekedIds] = useState<Set<number>>(
    () => new Set()
  );

  const [currentMs, setCurrentMs] = useState<number>(initialAnchorMs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [audioBuffering, setAudioBuffering] = useState(false);
  const [coveragePct, setCoveragePct] = useState<number>(
    () => initialProgress?.coveragePct ?? 0
  );
  const [coveredBucketCount, setCoveredBucketCount] = useState<number>(() =>
    initialProgress
      ? expandRangesToBuckets(initialProgress.coveredRanges).size
      : 0
  );
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [diagnosisState, setDiagnosisState] = useState<{
    key: string;
    count: number;
    volume: number;
    muted: boolean;
  } | null>(null);

  const engineRef = useRef<MediaEngineHandle>(null);
  const coveredBucketsRef = useRef<Set<number>>(
    initialProgress
      ? expandRangesToBuckets(initialProgress.coveredRanges)
      : new Set()
  );
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shadowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [peekProgressAnim] = useState(() => new Animated.Value(0));

  // 高频控制态 ref 化，保证 handleTimeTick 引用稳定，杜绝原生监听反复解绑与旧 status 回灌
  const currentMsRef = useRef(initialAnchorMs);
  const isPlayingRef = useRef(false);
  const loopCueRef = useRef(initialLoopCue);
  const loopingCueIdxRef = useRef<number>(-1);
  const pauseSecRef = useRef<number>(PAUSE_STEPS[0]);
  const shadowCountdownRef = useRef(false);
  const sceneEndActionRef = useRef<SceneEndAction>(initialSceneEndAction);
  const skipLyricsRef = useRef(initialSkipLyrics);
  const prevCueIdxRef = useRef<number>(-1);
  const lastPersistAtRef = useRef<number>(0);
  const modeRef = useRef<PlayerMode>(initialMode);
  const rateRef = useRef<number>(RATES[1]);
  const sceneEndHandledRef = useRef(false);

  const sceneIndexInMovie = useMemo(
    () => movie.scenes.findIndex((s) => s.id === scene.id),
    [movie.scenes, scene.id]
  );
  const prevScene =
    sceneIndexInMovie > 0 ? movie.scenes[sceneIndexInMovie - 1] : null;
  const nextScene =
    sceneIndexInMovie >= 0 && sceneIndexInMovie < movie.scenes.length - 1
      ? movie.scenes[sceneIndexInMovie + 1]
      : null;

  const sceneCues = useMemo(() => {
    const start = Math.max(0, scene.cueStartIndex);
    const end = Math.min(movie.cues.length - 1, scene.cueEndIndex);
    if (start > end) return [];
    return movie.cues.slice(start, end + 1);
  }, [movie.cues, scene.cueStartIndex, scene.cueEndIndex]);

  const videoSource = mediaConfig.videoUri ?? mediaConfig.lanVideoUrl;
  const audioSource =
    mediaConfig.audioUri ??
    mediaConfig.lanAudioUrl ??
    mediaConfig.videoUri ??
    mediaConfig.lanVideoUrl;
  const hasVideoSource = Boolean(videoSource);
  const hasAudioSource = Boolean(audioSource);
  const activeSource = mode === 'video' ? videoSource : audioSource;
  const isSimMode = !activeSource;
  const sourceKey = `${mode}:${activeSource ?? ''}`;

  const playerError =
    errorState && errorState.key === sourceKey ? errorState.message : null;
  const audioDiagnosis =
    diagnosisState && diagnosisState.key === sourceKey ? diagnosisState : null;

  const setPlayerError = useCallback(
    (message: string | null) => {
      setErrorState(message ? { key: sourceKey, message } : null);
    },
    [sourceKey]
  );

  const rate = RATES[rateIndex];
  const pauseSec = PAUSE_STEPS[pauseStepIndex];
  const anchorKey = `${scene.id}:${mode}:${modeAnchorMs}`;

  // 同步控制态到 refs
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    loopCueRef.current = loopCue;
  }, [loopCue]);
  useEffect(() => {
    pauseSecRef.current = pauseSec;
  }, [pauseSec]);
  useEffect(() => {
    shadowCountdownRef.current = shadowCountdown;
  }, [shadowCountdown]);
  useEffect(() => {
    sceneEndActionRef.current = sceneEndAction;
  }, [sceneEndAction]);
  useEffect(() => {
    skipLyricsRef.current = skipLyrics;
  }, [skipLyrics]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    rateRef.current = rate;
  }, [rate]);

  // 当通过薄弱句跳播并默认开启单句循环时，预先锁定目标句索引
  useEffect(() => {
    if (!initialLoopCue) return;
    const idx = findActiveCueIndex(
      movie.cues,
      scene.cueStartIndex,
      scene.cueEndIndex,
      initialAnchorMs
    );
    if (idx >= 0) {
      loopingCueIdxRef.current = idx;
      prevCueIdxRef.current = idx;
    }
  }, [
    initialAnchorMs,
    initialLoopCue,
    movie.cues,
    scene.cueEndIndex,
    scene.cueStartIndex,
  ]);

  // 两个播放器常驻：切换模式时暂停另一个，避免双播/抢占音频会话
  useEffect(() => {
    try {
      if (mode === 'video') audioPlayer.pause();
      else videoPlayer.pause();
    } catch {
      // ignore
    }
  }, [mode, videoPlayer, audioPlayer]);

  // 应用当前语速
  useEffect(() => {
    engineRef.current?.setRate(rate);
  }, [rate, mode]);

  // 连播下一场时自动起播
  useEffect(() => {
    if (!autoPlayOnMount) return;
    const timer = setTimeout(() => {
      engineRef.current?.play();
      setIsPlaying(true);
    }, 250);
    return () => clearTimeout(timer);
  }, [autoPlayOnMount]);

  // Android 音轨诊断：仅在 videoPlayer 就绪 (readyToPlay) 且正在播放后再检测，避免弱网缓冲误报
  useEffect(() => {
    if (mode !== 'video' || !hasVideoSource || !isPlaying || !videoReady) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        setDiagnosisState({
          key: sourceKey,
          count: videoPlayer.availableAudioTracks?.length ?? 0,
          volume: videoPlayer.volume,
          muted: videoPlayer.muted,
        });
      } catch {
        setDiagnosisState(null);
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [mode, hasVideoSource, isPlaying, videoReady, videoPlayer, sourceKey]);

  const onSaveProgressRef = useRef(onSaveProgress);
  const onSwitchSceneRef = useRef(onSwitchScene);
  useEffect(() => {
    onSaveProgressRef.current = onSaveProgress;
    onSwitchSceneRef.current = onSwitchScene;
  });

  const persistSnapshotNow = useCallback(
    (overrideMs?: number) => {
      const absMs = overrideMs ?? currentMsRef.current;
      const relMs = Math.max(
        0,
        Math.min(scene.endMs - scene.startMs, absMs - scene.startMs)
      );
      const ranges = compressBucketsToRanges(coveredBucketsRef.current);
      const pct = calculateCoveragePercent(
        coveredBucketsRef.current.size,
        scene.durationSec
      );
      onSaveProgressRef.current(scene.id, {
        positionMs: relMs,
        coveredRanges: ranges,
        coveragePct: pct,
        updatedAt: Date.now(),
      });
      lastPersistAtRef.current = Date.now();
    },
    [scene.durationSec, scene.endMs, scene.id, scene.startMs]
  );

  // 离页清理定时器、暂停常驻播放器并落盘断点与覆盖率
  useEffect(() => {
    return () => {
      if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
      if (peekIntervalRef.current) clearInterval(peekIntervalRef.current);
      if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
      persistSnapshotNow();
      try {
        videoPlayer.pause();
        audioPlayer.pause();
      } catch {
        // ignore
      }
    };
  }, [videoPlayer, audioPlayer, persistSnapshotNow]);

  const activeGlobalIdx = useMemo(
    () =>
      findActiveCueIndex(
        movie.cues,
        scene.cueStartIndex,
        scene.cueEndIndex,
        currentMs
      ),
    [movie.cues, scene.cueStartIndex, scene.cueEndIndex, currentMs]
  );

  const activeLocalIdx =
    activeGlobalIdx >= 0 ? activeGlobalIdx - scene.cueStartIndex : -1;
  const activeCue = activeLocalIdx >= 0 ? sceneCues[activeLocalIdx] : undefined;

  const seekToMs = useCallback(
    (ms: number) => {
      const clamped = Math.max(scene.startMs, Math.min(scene.endMs, ms));
      sceneEndHandledRef.current = false;
      currentMsRef.current = clamped;
      setCurrentMs(clamped);
      engineRef.current?.seekToMs(clamped);
      persistSnapshotNow(clamped);
    },
    [persistSnapshotNow, scene.endMs, scene.startMs]
  );

  const handlePlayingChange = useCallback(
    (playing: boolean) => {
      isPlayingRef.current = playing;
      setIsPlaying(playing);
      if (!playing) {
        persistSnapshotNow();
      }
    },
    [persistSnapshotNow]
  );

  // 稳定回调：仅随场景本身变化，不随播放/循环/停顿开关抖动
  const handleTimeTick = useCallback(
    (ms: number) => {
      currentMsRef.current = ms;
      setCurrentMs(ms);

      // 1. 仅在真实播放中记录 1 秒覆盖桶，拖动 SeekBar 或点句绝不计入覆盖
      if (isPlayingRef.current) {
        const bucket = getCoverageBucketIndex(ms, scene.startMs, scene.endMs);
        if (bucket !== null && !coveredBucketsRef.current.has(bucket)) {
          coveredBucketsRef.current.add(bucket);
          const count = coveredBucketsRef.current.size;
          const pct = calculateCoveragePercent(count, scene.durationSec);
          setCoveredBucketCount(count);
          setCoveragePct(pct);
        }
        if (Date.now() - lastPersistAtRef.current >= 5000) {
          persistSnapshotNow(ms);
        }
      }

      const curGlobal = findActiveCueIndex(
        movie.cues,
        scene.cueStartIndex,
        scene.cueEndIndex,
        ms
      );

      // 2. 单句循环：显式锁定 loopingCueIdxRef，不受关键帧前偏影响
      if (loopCueRef.current) {
        if (loopingCueIdxRef.current < 0 && curGlobal >= 0) {
          loopingCueIdxRef.current = curGlobal;
        }
        const targetIdx = loopingCueIdxRef.current;
        if (targetIdx >= 0) {
          const loopingCue = movie.cues[targetIdx];
          if (loopingCue && ms >= loopingCue.endMs) {
            seekToMs(loopingCue.startMs);
            return;
          }
        }
      }

      // 3. 句末停顿跟读（2s / 4s）
      const activePauseSec = pauseSecRef.current;
      if (
        activePauseSec > 0 &&
        !loopCueRef.current &&
        isPlayingRef.current &&
        prevCueIdxRef.current >= 0 &&
        curGlobal !== prevCueIdxRef.current
      ) {
        const finishedCue = movie.cues[prevCueIdxRef.current];
        if (
          finishedCue &&
          !(skipLyricsRef.current && finishedCue.isLyric) &&
          ms >= finishedCue.endMs &&
          !shadowCountdownRef.current
        ) {
          prevCueIdxRef.current = curGlobal;
          engineRef.current?.pause();
          isPlayingRef.current = false;
          setIsPlaying(false);
          shadowCountdownRef.current = true;
          setShadowCountdown(true);

          if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
          shadowTimerRef.current = setTimeout(() => {
            shadowCountdownRef.current = false;
            setShadowCountdown(false);
            engineRef.current?.play();
            isPlayingRef.current = true;
            setIsPlaying(true);
          }, activePauseSec * 1000);
          return;
        }
      }

      prevCueIdxRef.current = curGlobal;

      // 4. 场景播完策略（播完暂停 / 单场循环 / 连播下场）
      if (
        ms >= scene.endMs - 150 &&
        isPlayingRef.current &&
        !sceneEndHandledRef.current
      ) {
        sceneEndHandledRef.current = true;
        const endAction = sceneEndActionRef.current;

        if (endAction === 'loop') {
          seekToMs(scene.startMs);
          engineRef.current?.play();
          return;
        }

        if (endAction === 'next' && nextScene) {
          persistSnapshotNow(scene.endMs);
          onSwitchSceneRef.current(nextScene, modeRef.current, true);
          return;
        }

        engineRef.current?.pause();
        isPlayingRef.current = false;
        setIsPlaying(false);
        persistSnapshotNow(scene.endMs);
      } else if (ms < scene.endMs - 1000) {
        sceneEndHandledRef.current = false;
      }
    },
    [
      movie.cues,
      nextScene,
      persistSnapshotNow,
      scene.cueEndIndex,
      scene.cueStartIndex,
      scene.durationSec,
      scene.endMs,
      scene.startMs,
      seekToMs,
    ]
  );

  // 纯字幕演示模式时钟（使用 currentMsRef，避免每 200ms 重建 interval）
  useEffect(() => {
    if (!isSimMode || !isPlaying) return;
    const timer = setInterval(() => {
      handleTimeTick(
        currentMsRef.current + Math.round(200 * rateRef.current)
      );
    }, 200);
    return () => clearInterval(timer);
  }, [isSimMode, isPlaying, handleTimeTick]);

  const togglePlay = () => {
    if (shadowCountdown) {
      if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
      shadowCountdownRef.current = false;
      setShadowCountdown(false);
    }
    if (isPlaying) {
      engineRef.current?.pause();
      isPlayingRef.current = false;
      setIsPlaying(false);
      persistSnapshotNow();
    } else {
      if (currentMsRef.current >= scene.endMs - 300) {
        seekToMs(scene.startMs);
      }
      sceneEndHandledRef.current = false;
      engineRef.current?.play();
      isPlayingRef.current = true;
      setIsPlaying(true);
    }
  };

  const switchMode = (nextMode: PlayerMode) => {
    if (nextMode === mode) return;
    engineRef.current?.pause();
    isPlayingRef.current = false;
    setIsPlaying(false);
    const snapMs = currentMsRef.current;
    persistSnapshotNow(snapMs);
    setModeAnchorMs(snapMs);
    setMode(nextMode);
    onModeChange(nextMode);
  };

  const jumpCueByOffset = (offset: number) => {
    if (sceneCues.length === 0) return;
    if (reviewActive) setReviewActive(false);
    const baseIdx =
      activeLocalIdx >= 0
        ? activeLocalIdx
        : sceneCues.findIndex((c) => c.startMs >= currentMsRef.current);
    const resolvedBase = baseIdx >= 0 ? baseIdx : 0;
    let nextIdx = Math.max(
      0,
      Math.min(sceneCues.length - 1, resolvedBase + offset)
    );

    // 开启「跳过歌词」时，自动越过连续歌词行定位至最近非歌词对白；若剩余全为歌词则降级正常跳转并提示
    if (skipLyricsRef.current && offset !== 0) {
      const stepDir = offset > 0 ? 1 : -1;
      let candidate = resolvedBase + stepDir;
      let foundNonLyric = -1;
      while (candidate >= 0 && candidate < sceneCues.length) {
        if (!sceneCues[candidate].isLyric) {
          foundNonLyric = candidate;
          break;
        }
        candidate += stepDir;
      }
      if (foundNonLyric >= 0) {
        nextIdx = foundNonLyric;
      } else {
        onShowToast('该方向剩余全为歌词行，已按顺序跳转');
      }
    }

    const target = sceneCues[nextIdx];
    const targetGlobal = scene.cueStartIndex + nextIdx;
    prevCueIdxRef.current = targetGlobal;
    if (loopCueRef.current) {
      loopingCueIdxRef.current = targetGlobal;
    }
    seekToMs(target.startMs);
  };

  const handleToggleLoopCue = () => {
    setLoopCue((prev) => {
      const next = !prev;
      if (next) {
        const curIdx =
          activeGlobalIdx >= 0
            ? activeGlobalIdx
            : findActiveCueIndex(
                movie.cues,
                scene.cueStartIndex,
                scene.cueEndIndex,
                currentMsRef.current
              );
        loopingCueIdxRef.current =
          curIdx >= 0 ? curIdx : scene.cueStartIndex;
      } else {
        loopingCueIdxRef.current = -1;
        setReviewActive(false);
      }
      return next;
    });
  };

  const handlePeek = () => {
    if (peeking) return;
    const targetIdx =
      activeLocalIdx >= 0
        ? activeLocalIdx
        : sceneCues.findIndex((c) => c.startMs >= currentMsRef.current);
    const resolvedIdx = targetIdx >= 0 ? targetIdx : 0;
    const targetCue = sceneCues[resolvedIdx];
    if (!targetCue) return;

    setSessionPeekedIds((prev) => {
      const next = new Set(prev);
      next.add(targetCue.id);
      return next;
    });

    // 从薄弱句点击进入复读当前句时，不重复递增 peekCount
    if (reviewActive && reviewCueId === targetCue.id && weakCueIds.has(targetCue.id)) {
      onShowToast('薄弱句复读中（不重复计入偷看次数）');
    } else {
      onPeekCue(targetCue, scene, resolvedIdx + 1)
        .then((res) => {
          onShowToast(
            res.isNew
              ? '已记入盲听薄弱句本'
              : `已在薄弱句本中 · 偷看 ${res.peekCount} 次`
          );
        })
        .catch(() => {});
    }

    setPeeking(true);
    setPeekRemainingSec(4);
    peekProgressAnim.setValue(1);
    Animated.timing(peekProgressAnim, {
      toValue: 0,
      duration: 4000,
      useNativeDriver: false,
    }).start();

    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    if (peekIntervalRef.current) clearInterval(peekIntervalRef.current);

    peekIntervalRef.current = setInterval(() => {
      setPeekRemainingSec((sec) => Math.max(0, sec - 1));
    }, 1000);

    peekTimerRef.current = setTimeout(() => {
      setPeeking(false);
      setPeekRemainingSec(0);
      if (peekIntervalRef.current) {
        clearInterval(peekIntervalRef.current);
        peekIntervalRef.current = null;
      }
    }, 4000);
  };

  const handleSelectSubtitleMode = (m: SubtitleMode) => {
    if (lockedByStage && m !== recommendedSubMode) {
      onShowToast(
        `第 ${nextWatch} 遍「${stage.title}」锁定为${SUBTITLE_MODE_LABELS[recommendedSubMode]}；若已看过可在「我的 → 媒资/校准」调整遍数`
      );
      return;
    }
    setSubtitleMode(m);
  };

  const cyclePause = () => {
    const next = (pauseStepIndex + 1) % PAUSE_STEPS.length;
    setPauseStepIndex(next);
    onPreferencesChange?.({ defaultPauseSec: PAUSE_STEPS[next] });
  };

  const cycleRate = () => {
    const next = (rateIndex + 1) % RATES.length;
    setRateIndex(next);
    engineRef.current?.setRate(RATES[next]);
    onPreferencesChange?.({ defaultSpeed: RATES[next] });
  };

  const cycleSceneEndAction = () => {
    const idx = SCENE_END_ACTIONS.indexOf(sceneEndAction);
    const next = SCENE_END_ACTIONS[(idx + 1) % SCENE_END_ACTIONS.length];
    setSceneEndAction(next);
    onPreferencesChange?.({ sceneEndAction: next });
  };

  const toggleSkipLyrics = () => {
    setSkipLyrics((prev) => {
      const next = !prev;
      onPreferencesChange?.({ skipLyrics: next });
      return next;
    });
  };

  const currentMaskTier = useMemo(() => {
    const exact = MASK_HEIGHT_TIERS.find(
      (t) => t.height === mediaConfig.maskHeight
    );
    if (exact) return exact;
    if (mediaConfig.maskHeight <= 58) return MASK_HEIGHT_TIERS[0];
    if (mediaConfig.maskHeight >= 84) return MASK_HEIGHT_TIERS[2];
    return MASK_HEIGHT_TIERS[1];
  }, [mediaConfig.maskHeight]);

  const cycleMaskHeight = () => {
    const curIdx = MASK_HEIGHT_TIERS.findIndex(
      (t) => t.height === currentMaskTier.height
    );
    const nextTier =
      MASK_HEIGHT_TIERS[(curIdx + 1) % MASK_HEIGHT_TIERS.length];
    onUpdateMediaConfig({
      ...mediaConfig,
      maskHeight: nextTier.height,
    });
    onShowToast(`硬字幕遮罩已调为「${nextTier.label} (${nextTier.height}pt)」`);
  };

  const canCheckIn = canCompleteWatch({
    coveragePct,
    durationSec: scene.durationSec,
    isSimMode,
    completedWatches,
    coveredBucketCount,
  });

  const { remainingPct, remainingCues } = getCheckInGap(
    coveragePct,
    sceneCues.length
  );

  const handleCheckInPress = () => {
    if (isMastered) return;
    if (isSimMode) {
      onShowToast('演示模式不计入真实遍数，请先导入本地视频/音频或配局域网流');
      return;
    }
    if (!canCheckIn) {
      onShowToast(
        `本遍有效覆盖 ${coveragePct}%，还差 ${remainingPct}%（约 ${remainingCues} 句）达标`
      );
      return;
    }

    const newCompleted = Math.min(MAX_WATCHES, completedWatches + 1);
    onCompleteWatch(scene.id);

    // 打卡留在当前播放页：清空本遍秒桶，自动推进到下一遍阶段并定位到起点
    coveredBucketsRef.current = new Set();
    setCoveredBucketCount(0);
    setCoveragePct(0);
    setPeeking(false);
    setPeekRemainingSec(0);
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    if (peekIntervalRef.current) clearInterval(peekIntervalRef.current);

    const upcomingWatch =
      newCompleted >= MAX_WATCHES ? MAX_WATCHES + 1 : newCompleted + 1;
    setSubtitleMode(getRecommendedSubtitleMode(upcomingWatch));
    seekToMs(scene.startMs);

    onShowToast(
      newCompleted >= MAX_WATCHES
        ? `恭喜！Scene ${scene.index} 已达成 100 遍 Mastered！`
        : `第 ${nextWatch} 遍完成！已刷 ${newCompleted}/100`
    );
  };

  // subStage 局部有效模式：薄弱句复读态可直接查看台词（不加偷看次数），偷看仅解锁当前 subStage 绝不传给 DialogueDrawer
  const stageEffectiveSubMode: SubtitleMode =
    peeking || reviewActive ? 'bilingual' : subtitleMode;
  const canManualBookmark = completedWatches >= 2;
  const isActiveCueBookmarked = Boolean(activeCue && weakCueIds.has(activeCue.id));

  const handleResolveReview = async () => {
    if (reviewCueId !== undefined && onResolveReviewCue) {
      await onResolveReviewCue(reviewCueId);
    }
    setReviewActive(false);
    setLoopCue(false);
    loopingCueIdxRef.current = -1;
    onShowToast('已标记攻克并移除');
  };

  const showAudioWarning =
    mode === 'video' &&
    audioDiagnosis !== null &&
    (audioDiagnosis.count === 0 ||
      audioDiagnosis.muted ||
      audioDiagnosis.volume < 0.99);

  const audioWarningText = audioDiagnosis
    ? audioDiagnosis.count === 0
      ? '未检测到可用音轨：可能音频编码（AC-3 / DTS）不被手机识别，建议转成 H.264 + AAC 的 MP4 后重新导入。'
      : `检测到 ${audioDiagnosis.count} 条音轨，但播放器${
          audioDiagnosis.muted ? '处于静音' : '音量被压低'
        }（${Math.round(audioDiagnosis.volume * 100)}%），请点播放重试或转码。`
    : '';

  const sourceTag = isSimMode
    ? '演示'
    : mode === 'video'
      ? mediaConfig.videoUri
        ? '本地'
        : '局域网'
      : mediaConfig.audioUri || (!mediaConfig.lanAudioUrl && mediaConfig.videoUri)
        ? '本地'
        : '局域网';

  const videoMaxHeight = isTablet
    ? Math.min(360, Math.round(height * 0.4))
    : isCompactScreen
      ? 184
      : 220;

  const hasBanners = Boolean(playerError || showAudioWarning);

  const mainBody = (
    <View style={[styles.bodyInner, isTablet && styles.tabletContainer]}>
      {/* 2. Compact Scene Meta & StageBadge Row */}
      <View
        style={[
          styles.metaRow,
          {
            backgroundColor: theme.colors.surface.chrome,
            borderBottomColor: theme.colors.border.subtle,
          },
        ]}
      >
        <StageBadge stageId={stage.stageId} label={stage.badge} size="sm" />
        <Text
          style={{
            color: theme.colors.text.primary,
            fontSize: theme.font.size.xs,
            fontWeight: theme.font.weight.semibold,
            flex: 1,
            fontVariant: ['tabular-nums'],
          }}
          numberOfLines={1}
        >
          Scene {scene.index} · {formatMs(scene.startMs)}
        </Text>
        <View
          style={[
            styles.sourcePill,
            {
              backgroundColor: theme.colors.surface.elevated,
              borderRadius: theme.radius.sm,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
            }}
          >
            {sourceTag}
          </Text>
        </View>
      </View>

      {/* 3. Media Viewport */}
      {mode === 'video' && hasVideoSource ? (
        <VideoEngine
          ref={engineRef}
          player={videoPlayer}
          initialMs={modeAnchorMs}
          anchorKey={anchorKey}
          maxHeight={videoMaxHeight}
          maskEnabled={mediaConfig.maskEnabled}
          maskHeight={mediaConfig.maskHeight}
          onTimeMs={handleTimeTick}
          onPlayingChange={handlePlayingChange}
          onError={setPlayerError}
          onReadyChange={setVideoReady}
        />
      ) : mode === 'audio' && hasAudioSource ? (
        <>
          <AudioEngine
            ref={engineRef}
            player={audioPlayer}
            initialMs={modeAnchorMs}
            anchorKey={anchorKey}
            title={`Scene ${scene.index} · ${scene.title}`}
            movieTitle={movie.title}
            onTimeMs={handleTimeTick}
            onPlayingChange={handlePlayingChange}
            onError={setPlayerError}
            onBufferingChange={setAudioBuffering}
          />
          <View
            style={[
              styles.audioCard,
              {
                backgroundColor: theme.colors.surface.commute,
                borderBottomColor: theme.colors.border.subtle,
                height: isCompactScreen ? 156 : 180,
              },
            ]}
          >
            {audioBuffering ? (
              <ActivityIndicator
                size="large"
                color={theme.colors.success.solidBg}
              />
            ) : (
              <Ionicons
                name="headset"
                size={32}
                color={theme.colors.success.solidBg}
              />
            )}
            <Text
              style={{
                color: theme.colors.success.solidBg,
                fontSize: theme.font.size.md,
                fontWeight: theme.font.weight.extrabold,
              }}
            >
              通勤后台磨耳朵模式
            </Text>
            <Text
              style={{
                color: audioBuffering
                  ? theme.colors.success.fg
                  : theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
                fontVariant: ['tabular-nums'],
              }}
            >
              {audioBuffering
                ? `正在缓冲音频流… · ${formatMs(currentMs)} / ${formatMs(scene.endMs)}`
                : `锁屏继续播放 · ${formatMs(currentMs)} / ${formatMs(scene.endMs)}`}
            </Text>
            <Text
              style={{
                color:
                  backgroundAudio === 'ready'
                    ? theme.colors.success.fg
                    : backgroundAudio === 'pending'
                      ? theme.colors.text.secondary
                      : theme.colors.error.fg,
                fontSize: theme.font.size.xs,
                textAlign: 'center',
              }}
              numberOfLines={1}
            >
              {backgroundAudio === 'ready'
                ? '后台播放已启用 · 锁屏/切后台继续播放'
                : backgroundAudio === 'pending'
                  ? '正在配置后台音频…'
                  : `后台播放未启用：${backgroundAudioError ?? '配置失败'}`}
            </Text>
            {backgroundAudio === 'error' ? (
              <AppPressable
                onPress={onRetryBackgroundAudio}
                accessibilityLabel="重新启用后台播放"
                style={[
                  styles.retryBgBtn,
                  {
                    backgroundColor: theme.colors.error.softBg,
                    borderColor: theme.colors.error.softBorder,
                    borderRadius: theme.radius.sm,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.error.fg,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                  }}
                >
                  重新启用后台播放
                </Text>
              </AppPressable>
            ) : null}
          </View>
        </>
      ) : (
        <AppPressable
          onPress={onOpenSetup}
          accessibilityLabel="纯字幕演示模式，点击导入本地或局域网媒资"
          style={[
            styles.simCard,
            {
              backgroundColor: theme.colors.surface.raised,
              borderBottomColor: theme.colors.border.subtle,
              height: isCompactScreen ? 124 : 148,
            },
          ]}
        >
          <Ionicons
            name="film-outline"
            size={28}
            color={theme.colors.primary.bg}
          />
          <Text
            style={{
              color: theme.colors.primary.bg,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.bold,
            }}
          >
            纯字幕定时跟读演示模式
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              textAlign: 'center',
              lineHeight: 18,
            }}
          >
            演示模式不计入真实遍数，点此导入本地 MP4/M4A 或配局域网流
          </Text>
        </AppPressable>
      )}

      {/* Optional Error / Audio Diagnosis Banners */}
      {playerError ? (
        <StatusBanner
          tone="error"
          icon="warning-outline"
          message={playerError}
          actionLabel="去导入"
          onAction={onOpenSetup}
          dismissible
          onDismiss={() => setPlayerError(null)}
          style={{ marginHorizontal: theme.space[3], marginTop: theme.space[2] }}
        />
      ) : null}

      {showAudioWarning ? (
        <StatusBanner
          tone="warning"
          icon="volume-mute-outline"
          message={audioWarningText}
          actionLabel="去导入"
          onAction={onOpenSetup}
          dismissible
          onDismiss={() => setDiagnosisState(null)}
          style={{ marginHorizontal: theme.space[3], marginTop: theme.space[2] }}
        />
      ) : null}

      {/* 4. Current Subtitle Stage + Review Banner + Anti-Spoiler Peek + Watch 3+ Bookmark */}
      {reviewActive ? (
        <View
          style={[
            styles.reviewBanner,
            {
              backgroundColor: theme.colors.info.softBg,
              borderBottomColor: theme.colors.info.softBorder,
            },
          ]}
        >
          <Ionicons name="repeat" size={14} color={theme.colors.info.fg} />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
              flex: 1,
            }}
            numberOfLines={1}
          >
            薄弱句复读 · 单句循环 · 查看不计偷看
          </Text>
          <AppPressable
            onPress={handleResolveReview}
            accessibilityLabel="标记该薄弱句已攻克并移除"
            style={[
              styles.resolveBtn,
              {
                backgroundColor: theme.colors.success.solidBg,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.success.solidFg,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.bold,
              }}
            >
              已攻克
            </Text>
          </AppPressable>
        </View>
      ) : null}

      <View
        style={[
          styles.subStage,
          {
            backgroundColor: theme.colors.surface.raised,
            borderBottomColor: theme.colors.border.subtle,
            minHeight: isCompactScreen ? 64 : 72,
          },
        ]}
      >
        {shadowCountdown ? (
          <View
            style={[
              styles.shadowPill,
              {
                backgroundColor: theme.colors.success.softBg,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.success.fg,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.bold,
              }}
            >
              停顿跟读中… ({pauseSec}s)
            </Text>
          </View>
        ) : null}

        {stageEffectiveSubMode === 'none' ? (
          <View style={styles.blindRow}>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                flex: 1,
                textAlign: !lockedByStage && activeCue ? 'left' : 'center',
              }}
              numberOfLines={2}
            >
              {lockedByStage
                ? '第 1 遍盲听摸底 — 专注语音与语调'
                : activeCue
                  ? '盲听中 — 专注听语音与语调'
                  : '（当前无对白）'}
            </Text>

            {!lockedByStage && activeCue ? (
              <AppPressable
                onPress={handlePeek}
                disabled={peeking}
                accessibilityLabel="偷看当前句字幕 4 秒"
                style={[
                  styles.peekBtn,
                  {
                    backgroundColor: theme.colors.primary.bg,
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                <Ionicons
                  name="eye-outline"
                  size={16}
                  color={theme.colors.text.onPrimary}
                />
                <Text
                  style={{
                    color: theme.colors.text.onPrimary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.extrabold,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {peeking ? `偷看中 (${peekRemainingSec}s)` : '偷看字幕 (4s)'}
                </Text>
              </AppPressable>
            ) : null}
          </View>
        ) : activeCue ? (
          <View style={styles.subWithBookmarkRow}>
            <View style={styles.subContent}>
              {activeCue.isLyric ? (
                <View style={styles.subLyricRow}>
                  <Ionicons
                    name="musical-notes-outline"
                    size={14}
                    color={theme.colors.text.muted}
                  />
                  <View
                    style={[
                      styles.subLyricPill,
                      {
                        backgroundColor: theme.colors.neutral.bg,
                        borderRadius: theme.radius.xs,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.colors.neutral.fg,
                        fontSize: theme.font.size.xs,
                      }}
                    >
                      歌词
                    </Text>
                  </View>
                </View>
              ) : null}
              {(stageEffectiveSubMode === 'en' ||
                stageEffectiveSubMode === 'bilingual') && (
                <Text
                  style={{
                    color: activeCue.isLyric
                      ? theme.colors.text.secondary
                      : theme.colors.text.primary,
                    fontSize: theme.font.size.md,
                    fontWeight: activeCue.isLyric
                      ? theme.font.weight.medium
                      : theme.font.weight.bold,
                    fontStyle: activeCue.isLyric ? 'italic' : 'normal',
                    textAlign: canManualBookmark ? 'left' : 'center',
                  }}
                  numberOfLines={2}
                >
                  {activeCue.en}
                </Text>
              )}
              {(stageEffectiveSubMode === 'zh' ||
                stageEffectiveSubMode === 'bilingual') &&
                activeCue.zh && (
                  <Text
                    style={{
                      color:
                        stageEffectiveSubMode === 'zh' && !activeCue.isLyric
                          ? theme.colors.text.primary
                          : theme.colors.text.secondary,
                      fontSize:
                        stageEffectiveSubMode === 'zh'
                          ? theme.font.size.md
                          : theme.font.size.xs,
                      fontWeight:
                        stageEffectiveSubMode === 'zh' && !activeCue.isLyric
                          ? theme.font.weight.bold
                          : theme.font.weight.regular,
                      fontStyle: activeCue.isLyric ? 'italic' : 'normal',
                      textAlign: canManualBookmark ? 'left' : 'center',
                      marginTop: stageEffectiveSubMode === 'bilingual' ? 2 : 0,
                    }}
                    numberOfLines={2}
                  >
                    {activeCue.zh}
                  </Text>
                )}
              {peeking ? (
                <Text
                  style={{
                    color: theme.colors.primary.bg,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.semibold,
                    fontVariant: ['tabular-nums'],
                    marginTop: 2,
                  }}
                >
                  偷看中 ({peekRemainingSec}s) · 仅解锁当前句
                </Text>
              ) : null}
            </View>

            {canManualBookmark ? (
              <AppPressable
                onPress={() => {
                  onToggleWeakCue(activeCue, scene, activeLocalIdx + 1)
                    .then((added) => {
                      onShowToast(
                        added ? '已收藏到薄弱句本' : '已从薄弱句本移除'
                      );
                    })
                    .catch(() => {});
                }}
                accessibilityLabel={
                  isActiveCueBookmarked
                    ? '取消收藏该薄弱句'
                    : '收藏当前句到薄弱句本'
                }
                style={[
                  styles.subBookmarkBtn,
                  {
                    backgroundColor: isActiveCueBookmarked
                      ? theme.colors.primary.softBg
                      : theme.colors.surface.elevated,
                    borderColor: isActiveCueBookmarked
                      ? theme.colors.primary.softBorder
                      : theme.colors.border.subtle,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Ionicons
                  name={isActiveCueBookmarked ? 'bookmark' : 'bookmark-outline'}
                  size={20}
                  color={
                    isActiveCueBookmarked
                      ? theme.colors.primary.bg
                      : theme.colors.text.secondary
                  }
                />
              </AppPressable>
            ) : null}
          </View>
        ) : (
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.sm,
              textAlign: 'center',
            }}
          >
            （当前无对白）
          </Text>
        )}

        {/* 4s Peek Countdown Bar */}
        {peeking ? (
          <Animated.View
            style={[
              styles.peekProgressBar,
              {
                backgroundColor: theme.colors.primary.bg,
                width: peekProgressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
              },
            ]}
          />
        ) : null}
      </View>

      {/* 5. SeekBar with Cue Ticks & Dual Timecodes */}
      <View style={{ marginTop: theme.space[1] }}>
        <SeekBar
          sceneStartMs={scene.startMs}
          sceneEndMs={scene.endMs}
          currentMs={currentMs}
          cues={sceneCues}
          onSeek={seekToMs}
        />
      </View>

      {/* 6. Layer 1: Primary Ergonomic Controls */}
      <View style={styles.layer1Row}>
        <AppPressable
          onPress={() => jumpCueByOffset(-1)}
          accessibilityLabel="上一句"
          style={[
            styles.stepBtn,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Ionicons
            name="play-skip-back"
            size={18}
            color={theme.colors.text.primary}
          />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.bold,
            }}
          >
            上一句
          </Text>
        </AppPressable>

        <AppPressable
          onPress={togglePlay}
          accessibilityLabel={isPlaying ? '暂停' : '播放'}
          style={[
            styles.playBtn,
            theme.shadow.md,
            {
              width: theme.touchTarget.playButton,
              height: theme.touchTarget.playButton,
              borderRadius: theme.radius.full,
              backgroundColor: theme.colors.primary.bg,
            },
          ]}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={30}
            color={theme.colors.text.onPrimary}
          />
        </AppPressable>

        <AppPressable
          onPress={() => jumpCueByOffset(1)}
          accessibilityLabel="下一句"
          style={[
            styles.stepBtn,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.bold,
            }}
          >
            下一句
          </Text>
          <Ionicons
            name="play-skip-forward"
            size={18}
            color={theme.colors.text.primary}
          />
        </AppPressable>
      </View>

      {/* 7. Layer 2: Horizontal Setting Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
        style={styles.chipsScroll}
      >
        {(['none', 'zh', 'en', 'bilingual'] as SubtitleMode[]).map((m) => {
          const active = subtitleMode === m;
          const isLocked = lockedByStage && m !== recommendedSubMode;
          return (
            <AppPressable
              key={m}
              visualDisabled={isLocked}
              onPress={() => handleSelectSubtitleMode(m)}
              accessibilityLabel={`字幕模式 ${SUBTITLE_MODE_LABELS[m]}${isLocked ? '，当前遍数已锁定' : ''}`}
              accessibilityState={{ selected: active }}
              style={[
                styles.chip,
                {
                  backgroundColor: active
                    ? theme.colors.info.bg
                    : theme.colors.surface.raised,
                  borderColor: active
                    ? theme.colors.info.border
                    : theme.colors.border.default,
                  borderRadius: theme.radius.full,
                },
              ]}
            >
              {isLocked ? (
                <Ionicons
                  name="lock-closed"
                  size={12}
                  color={theme.colors.text.secondary}
                />
              ) : null}
              <Text
                style={{
                  color: active
                    ? theme.colors.info.fg
                    : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.semibold,
                }}
              >
                {SUBTITLE_MODE_LABELS[m]}
              </Text>
            </AppPressable>
          );
        })}

        {mode === 'video' ? (
          <>
            <AppPressable
              onPress={() =>
                onUpdateMediaConfig({
                  ...mediaConfig,
                  maskEnabled: !mediaConfig.maskEnabled,
                })
              }
              accessibilityLabel="切换硬字幕遮罩"
              accessibilityState={{ selected: mediaConfig.maskEnabled }}
              style={[
                styles.chip,
                {
                  backgroundColor: mediaConfig.maskEnabled
                    ? theme.colors.primary.softBg
                    : theme.colors.surface.raised,
                  borderColor: mediaConfig.maskEnabled
                    ? theme.colors.primary.softBorder
                    : theme.colors.border.default,
                  borderRadius: theme.radius.full,
                },
              ]}
            >
              <Text
                style={{
                  color: mediaConfig.maskEnabled
                    ? theme.colors.primary.bg
                    : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.semibold,
                }}
              >
                {mediaConfig.maskEnabled ? '遮罩:开' : '遮罩硬字幕'}
              </Text>
            </AppPressable>

            {mediaConfig.maskEnabled ? (
              <AppPressable
                onPress={cycleMaskHeight}
                accessibilityLabel={`硬字幕遮罩高度，当前为${currentMaskTier.label}，点击切换三档`}
                style={[
                  styles.chip,
                  {
                    backgroundColor: theme.colors.primary.softBg,
                    borderColor: theme.colors.primary.softBorder,
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                <Ionicons
                  name="resize-outline"
                  size={14}
                  color={theme.colors.primary.bg}
                />
                <Text
                  style={{
                    color: theme.colors.primary.bg,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                  }}
                >
                  遮罩:{currentMaskTier.label}
                </Text>
              </AppPressable>
            ) : null}
          </>
        ) : null}

        <View
          style={[
            styles.chipDivider,
            { backgroundColor: theme.colors.border.default },
          ]}
        />

        <AppPressable
          onPress={handleToggleLoopCue}
          accessibilityLabel="切换单句循环"
          accessibilityState={{ selected: loopCue }}
          style={[
            styles.chip,
            {
              backgroundColor: loopCue
                ? theme.colors.primary.softBg
                : theme.colors.surface.raised,
              borderColor: loopCue
                ? theme.colors.primary.softBorder
                : theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Ionicons
            name="repeat"
            size={15}
            color={
              loopCue ? theme.colors.primary.bg : theme.colors.text.secondary
            }
          />
          <Text
            style={{
              color: loopCue
                ? theme.colors.primary.bg
                : theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            单句循环
          </Text>
        </AppPressable>

        <AppPressable
          onPress={cyclePause}
          accessibilityLabel={`句末停顿设置，当前 ${pauseSec === 0 ? '关' : `${pauseSec}秒`}`}
          accessibilityState={{ selected: pauseSec > 0 }}
          style={[
            styles.chip,
            {
              backgroundColor:
                pauseSec > 0
                  ? theme.colors.success.softBg
                  : theme.colors.surface.raised,
              borderColor:
                pauseSec > 0
                  ? theme.colors.success.softBorder
                  : theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Text
            style={{
              color:
                pauseSec > 0
                  ? theme.colors.success.fg
                  : theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
              fontVariant: ['tabular-nums'],
            }}
          >
            {pauseSec === 0 ? '停顿 关' : `停顿 ${pauseSec}s`}
          </Text>
        </AppPressable>

        <AppPressable
          onPress={toggleSkipLyrics}
          accessibilityLabel={`跟读跳过歌词，当前${skipLyrics ? '已开启' : '已关闭'}`}
          accessibilityState={{ selected: skipLyrics }}
          style={[
            styles.chip,
            {
              backgroundColor: skipLyrics
                ? theme.colors.success.softBg
                : theme.colors.surface.raised,
              borderColor: skipLyrics
                ? theme.colors.success.softBorder
                : theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Ionicons
            name="musical-notes-outline"
            size={15}
            color={
              skipLyrics
                ? theme.colors.success.fg
                : theme.colors.text.secondary
            }
          />
          <Text
            style={{
              color: skipLyrics
                ? theme.colors.success.fg
                : theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            跳过歌词
          </Text>
        </AppPressable>

        <AppPressable
          onPress={cycleRate}
          accessibilityLabel={`语速设置，当前 ${rate} 倍速`}
          accessibilityState={{ selected: rate !== 1 }}
          style={[
            styles.chip,
            {
              backgroundColor:
                rate !== 1
                  ? theme.colors.primary.softBg
                  : theme.colors.surface.raised,
              borderColor:
                rate !== 1
                  ? theme.colors.primary.softBorder
                  : theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Text
            style={{
              color:
                rate !== 1
                  ? theme.colors.primary.bg
                  : theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
              fontVariant: ['tabular-nums'],
            }}
          >
            {rate}x 语速
          </Text>
        </AppPressable>

        <AppPressable
          onPress={cycleSceneEndAction}
          accessibilityLabel={`播完策略，当前 ${SCENE_END_LABELS[sceneEndAction]}`}
          accessibilityState={{ selected: sceneEndAction !== 'pause' }}
          style={[
            styles.chip,
            {
              backgroundColor:
                sceneEndAction !== 'pause'
                  ? theme.colors.success.softBg
                  : theme.colors.surface.raised,
              borderColor:
                sceneEndAction !== 'pause'
                  ? theme.colors.success.softBorder
                  : theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Text
            style={{
              color:
                sceneEndAction !== 'pause'
                  ? theme.colors.success.fg
                  : theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            {SCENE_END_LABELS[sceneEndAction]}
          </Text>
        </AppPressable>
      </ScrollView>

      {/* 8. Scene Switch + Dialogue Drawer Row */}
      <View style={styles.sceneNavRow}>
        <AppPressable
          disabled={!prevScene}
          onPress={() => {
            if (!prevScene) return;
            persistSnapshotNow();
            onSwitchScene(prevScene, mode, false);
          }}
          accessibilityLabel="上一场景"
          style={styles.sceneNavBtn}
        >
          <Ionicons
            name="chevron-back"
            size={18}
            color={theme.colors.text.secondary}
          />
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            上一场
          </Text>
        </AppPressable>

        <AppPressable
          onPress={() => setDrawerVisible(true)}
          accessibilityLabel={`打开全部对白抽屉，共 ${sceneCues.length} 句`}
          style={[
            styles.drawerBtn,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Ionicons
            name="list-outline"
            size={17}
            color={theme.colors.primary.bg}
          />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.bold,
              fontVariant: ['tabular-nums'],
            }}
          >
            全部对白 ({sceneCues.length} 句)
          </Text>
        </AppPressable>

        <AppPressable
          disabled={!nextScene}
          onPress={() => {
            if (!nextScene) return;
            persistSnapshotNow();
            onSwitchScene(nextScene, mode, false);
          }}
          accessibilityLabel="下一场景"
          style={styles.sceneNavBtn}
        >
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            下一场
          </Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={theme.colors.text.secondary}
          />
        </AppPressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.surface.canvas }]}
      edges={['top', 'bottom']}
    >
      {/* 1. Pinned Top Bar (48pt) */}
      <View
        style={[
          styles.topBar,
          {
            backgroundColor: theme.colors.surface.chrome,
            borderBottomColor: theme.colors.border.subtle,
          },
        ]}
      >
        <AppPressable
          onPress={() => {
            persistSnapshotNow();
            onBack();
          }}
          accessibilityLabel="返回上一页"
          style={styles.backBtn}
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={theme.colors.text.primary}
          />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            返回
          </Text>
        </AppPressable>

        <View style={styles.topRightGroup}>
          <AppPressable
            onPress={onOpenWeakCues}
            accessibilityLabel={`薄弱句本，共 ${weakCueCount} 句`}
            style={[
              styles.weakPill,
              {
                backgroundColor: theme.colors.primary.softBg,
                borderColor: theme.colors.primary.softBorder,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <Ionicons
              name="bookmark"
              size={15}
              color={theme.colors.primary.bg}
            />
            <Text
              style={{
                color: theme.colors.primary.bg,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.bold,
                fontVariant: ['tabular-nums'],
              }}
            >
              {weakCueCount}
            </Text>
          </AppPressable>

          <View
            style={[
              styles.modeSwitch,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <AppPressable
              onPress={() => switchMode('video')}
              accessibilityLabel="切换到视频模式"
              accessibilityState={{ selected: mode === 'video' }}
              style={[
                styles.switchTab,
                { borderRadius: theme.radius.full },
                mode === 'video' && { backgroundColor: theme.colors.primary.bg },
              ]}
            >
              <Text
                style={{
                  color:
                    mode === 'video'
                      ? theme.colors.text.onPrimary
                      : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                视频
              </Text>
            </AppPressable>
            <AppPressable
              onPress={() => switchMode('audio')}
              accessibilityLabel="切换到通勤音频模式"
              accessibilityState={{ selected: mode === 'audio' }}
              style={[
                styles.switchTab,
                { borderRadius: theme.radius.full },
                mode === 'audio' && { backgroundColor: theme.colors.primary.bg },
              ]}
            >
              <Text
                style={{
                  color:
                    mode === 'audio'
                      ? theme.colors.text.onPrimary
                      : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                音频
              </Text>
            </AppPressable>
          </View>
        </View>
      </View>

      {/* Main Content: Single-Screen Fit, Elastic Scroll Only When Error Banners Appear */}
      {hasBanners ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollFill}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {mainBody}
        </ScrollView>
      ) : (
        <View style={styles.flex}>{mainBody}</View>
      )}

      {/* 9. Pinned Transparent Check-In Bar */}
      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: theme.colors.surface.chrome,
            borderTopColor: theme.colors.border.default,
          },
        ]}
      >
        <View style={styles.covLeft}>
          <View
            style={[
              styles.covTrack,
              {
                backgroundColor: theme.colors.overlay.trackBg,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <View
              style={[
                styles.covFill,
                {
                  width: `${Math.min(100, coveragePct)}%`,
                  backgroundColor: canCheckIn
                    ? theme.colors.success.solidBg
                    : theme.colors.primary.bg,
                  borderRadius: theme.radius.full,
                },
              ]}
            />
          </View>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
              fontVariant: ['tabular-nums'],
              marginTop: 4,
            }}
            numberOfLines={1}
          >
            本遍有效听读覆盖：{coveragePct}%（需 ≥85%）
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontVariant: ['tabular-nums'],
              marginTop: 1,
            }}
            numberOfLines={1}
          >
            {isSimMode
              ? '纯字幕演示模式不支持打卡，请先关联媒资'
              : isMastered
                ? '已达成 100 遍 Mastered，可继续自由复听'
                : canCheckIn
                  ? '已达标，点击右侧完成本遍'
                  : `还差 ${remainingPct}%（约 ${remainingCues} 句）达标`}
          </Text>
        </View>

        {isMastered ? (
          <StageBadge stageId="mastered" label="已达成 100 遍" size="md" />
        ) : (
          <AppPressable
            visualDisabled={!canCheckIn}
            onPress={handleCheckInPress}
            accessibilityLabel={
              canCheckIn
                ? `完成第 ${nextWatch} 遍打卡`
                : `未达标，还差 ${remainingPct}%`
            }
            style={[
              styles.doneBtn,
              {
                backgroundColor: canCheckIn
                  ? theme.colors.primary.bg
                  : theme.colors.surface.elevated,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <Text
              style={{
                color: canCheckIn
                  ? theme.colors.text.onPrimary
                  : theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.extrabold,
                fontVariant: ['tabular-nums'],
              }}
              numberOfLines={1}
            >
              完成第 {nextWatch} 遍 (+1)
            </Text>
          </AppPressable>
        )}
      </View>

      {/* On-Demand Dialogue Drawer (Anti-Spoiler: passes raw subtitleMode, NEVER effectiveSubMode) */}
      <DialogueDrawer
        visible={drawerVisible}
        scene={scene}
        cues={sceneCues}
        activeLocalIdx={activeLocalIdx}
        subtitleMode={subtitleMode}
        completedWatches={completedWatches}
        displayWatchLabel={isMastered ? '100遍' : `第${nextWatch}遍`}
        canManualBookmark={completedWatches >= 2}
        weakCueIds={weakCueIds}
        sessionPeekedIds={sessionPeekedIds}
        onClose={() => setDrawerVisible(false)}
        onSelectCue={(cue, localIdx) => {
          if (reviewActive) setReviewActive(false);
          const globalIdx = scene.cueStartIndex + localIdx;
          prevCueIdxRef.current = globalIdx;
          if (loopCueRef.current) {
            loopingCueIdxRef.current = globalIdx;
          }
          seekToMs(cue.startMs);
        }}
        onToggleWeakCue={(cue) => {
          const localIdx = sceneCues.findIndex((c) => c.id === cue.id);
          onToggleWeakCue(cue, scene, localIdx >= 0 ? localIdx + 1 : 1)
            .then((added) => {
              onShowToast(added ? '已收藏到薄弱句本' : '已从薄弱句本移除');
            })
            .catch(() => {});
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollFill: {
    flexGrow: 1,
  },
  bodyInner: {
    flex: 1,
  },
  tabletContainer: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    paddingRight: 8,
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  weakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 10,
    borderWidth: 1,
  },
  modeSwitch: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 3,
  },
  switchTab: {
    minHeight: 32,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
  },
  sourcePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  audioCard: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderBottomWidth: 1,
  },
  retryBgBtn: {
    marginTop: 4,
    borderWidth: 1,
    minHeight: 36,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  simCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 4,
    borderBottomWidth: 1,
  },
  reviewBanner: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
  },
  resolveBtn: {
    minHeight: 28,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subStage: {
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  shadowPill: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 2,
    marginBottom: 4,
  },
  blindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  peekBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
  },
  subWithBookmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subContent: {
    flex: 1,
    minWidth: 0,
  },
  subLyricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  subLyricPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  subBookmarkBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peekProgressBar: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 2,
  },
  layer1Row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 4,
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 16,
    borderWidth: 1,
  },
  playBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    flexGrow: 0,
    marginTop: 2,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  chipDivider: {
    width: 1,
    height: 20,
  },
  sceneNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    height: 44,
    marginTop: 2,
  },
  sceneNavBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  drawerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  covLeft: {
    flex: 1,
    minWidth: 0,
  },
  covTrack: {
    height: 4,
    overflow: 'hidden',
  },
  covFill: {
    height: '100%',
  },
  doneBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
