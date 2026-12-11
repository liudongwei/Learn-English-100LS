import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { VideoPlayer } from 'expo-video';
import type { AudioPlayer } from 'expo-audio';
import type {
  MediaSourceConfig,
  Movie100LSData,
  MovieScene,
  SubtitleCue,
  SubtitleMode,
} from '../types/ls100';
import {
  SUBTITLE_MODE_LABELS,
  findActiveCueIndex,
  formatMs,
  getRecommendedSubtitleMode,
  getStageDescription,
  isSubtitleModeLocked,
} from '../utils/ls100Rules';
import { stageColor } from '../theme/theme';
import type { BackgroundAudioState } from '../utils/audioSession';
import {
  AudioEngine,
  type MediaEngineHandle,
  VideoEngine,
} from './MediaEngines';

interface PlayerScreenProps {
  movie: Movie100LSData;
  scene: MovieScene;
  initialMode: 'video' | 'audio';
  initialCueStartMs?: number;
  completedWatches: number;
  mediaConfig: MediaSourceConfig;
  videoPlayer: VideoPlayer;
  audioPlayer: AudioPlayer;
  backgroundAudio: BackgroundAudioState;
  backgroundAudioError: string | null;
  onRetryBackgroundAudio: () => void;
  onBack: () => void;
  onCompleteWatch: (sceneId: string) => void;
  onPeekCue: (cue: SubtitleCue, scene: MovieScene) => void;
  onUpdateMediaConfig: (next: MediaSourceConfig) => void;
  onOpenSetup: () => void;
}

const RATES = [0.75, 1.0, 1.25] as const;

export function PlayerScreen({
  movie,
  scene,
  initialMode,
  initialCueStartMs,
  completedWatches,
  mediaConfig,
  videoPlayer,
  audioPlayer,
  backgroundAudio,
  backgroundAudioError,
  onRetryBackgroundAudio,
  onBack,
  onCompleteWatch,
  onPeekCue,
  onUpdateMediaConfig,
  onOpenSetup,
}: PlayerScreenProps) {
  const nextWatch = completedWatches + 1;
  const stage = getStageDescription(nextWatch);
  const lockedByStage = isSubtitleModeLocked(nextWatch);

  const [mode, setMode] = useState<'video' | 'audio'>(initialMode);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>(() =>
    getRecommendedSubtitleMode(nextWatch)
  );
  const [peeking, setPeeking] = useState(false);
  const [loopCue, setLoopCue] = useState(false);
  const [shadowPause, setShadowPause] = useState(false);
  const [shadowCountdown, setShadowCountdown] = useState(false);
  const [rateIndex, setRateIndex] = useState(1);

  const startAnchorMs = initialCueStartMs ?? scene.startMs;
  // 场景或跳转锚点变化时让播放器重新定位；播放器实例本身保持不变
  const anchorKey = `${scene.id}:${startAnchorMs}`;
  const [currentMs, setCurrentMs] = useState(startAnchorMs);
  const [isPlaying, setIsPlaying] = useState(false);
  const [coveragePct, setCoveragePct] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [audioDiagnosis, setAudioDiagnosis] = useState<{
    count: number;
    volume: number;
    muted: boolean;
  } | null>(null);

  const engineRef = useRef<MediaEngineHandle>(null);
  const listRef = useRef<FlatList<SubtitleCue>>(null);
  const coveredBucketsRef = useRef<Set<number>>(new Set());
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shadowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevCueIdxRef = useRef<number>(-1);
  const sceneCompletedPromptedRef = useRef(false);

  const sceneCues = useMemo(
    () => movie.cues.slice(scene.cueStartIndex, scene.cueEndIndex + 1),
    [movie.cues, scene.cueStartIndex, scene.cueEndIndex]
  );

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

  const rate = RATES[rateIndex];

  // 场景/锚点切换由 App 层的 key 触发重新挂载，本地状态自然重置，
  // 无需在 effect 里同步 setState（那会触发级联渲染）。

  // 两个播放器常驻：切换模式时暂停另一个，避免双播/抢占音频会话
  useEffect(() => {
    try {
      if (mode === 'video') audioPlayer.pause();
      else videoPlayer.pause();
    } catch {
      // ignore
    }
  }, [mode, videoPlayer, audioPlayer]);

  // 切换模式后新的 engine 要重新应用当前语速
  useEffect(() => {
    engineRef.current?.setRate(rate);
  }, [rate, mode]);

  // Android 的 Media3 遇到不支持的音轨编码（AC-3 / E-AC-3 / DTS / ALAC 等）会
  // 静默丢弃音轨：画面和时间都正常，却完全没有声音。起播稍等片刻后读一次
  // 音轨数 / 静音状态 / 音量，把「为什么没声音」直接显示在界面上。
  useEffect(() => {
    if (mode !== 'video' || !hasVideoSource || !isPlaying) return;
    const timer = setTimeout(() => {
      try {
        setAudioDiagnosis({
          count: videoPlayer.availableAudioTracks?.length ?? 0,
          volume: videoPlayer.volume,
          muted: videoPlayer.muted,
        });
      } catch {
        // 拿不到轨道信息时不要误报
        setAudioDiagnosis(null);
      }
    }, 1800);
    return () => clearTimeout(timer);
  }, [mode, hasVideoSource, isPlaying, videoPlayer]);

  useEffect(() => {
    return () => {
      if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
      if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
      // 播放器由 App 层常驻，离开播放页时不会自动释放，必须显式暂停
      try {
        videoPlayer.pause();
        audioPlayer.pause();
      } catch {
        // ignore
      }
    };
  }, [videoPlayer, audioPlayer]);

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
      setCurrentMs(clamped);
      engineRef.current?.seekToMs(clamped);
    },
    [scene.startMs, scene.endMs]
  );

  const handleTimeTick = useCallback(
    (ms: number) => {
      setCurrentMs(ms);

      // Track coverage in 1-second buckets inside the scene
      if (ms >= scene.startMs && ms <= scene.endMs) {
        const bucket = Math.floor((ms - scene.startMs) / 1000);
        if (!coveredBucketsRef.current.has(bucket)) {
          coveredBucketsRef.current.add(bucket);
          const totalBuckets = Math.max(1, scene.durationSec);
          setCoveragePct(
            Math.min(
              100,
              Math.round((coveredBucketsRef.current.size / totalBuckets) * 100)
            )
          );
        }
      }

      // Single-cue loop
      const curGlobal = findActiveCueIndex(
        movie.cues,
        scene.cueStartIndex,
        scene.cueEndIndex,
        ms
      );
      if (
        loopCue &&
        prevCueIdxRef.current >= 0 &&
        curGlobal !== prevCueIdxRef.current
      ) {
        const loopingCue = movie.cues[prevCueIdxRef.current];
        if (loopingCue && ms >= loopingCue.endMs) {
          seekToMs(loopingCue.startMs);
          return;
        }
      }

      // Shadowing 2s pause when a cue finishes
      if (
        shadowPause &&
        !loopCue &&
        prevCueIdxRef.current >= 0 &&
        curGlobal !== prevCueIdxRef.current
      ) {
        const finishedCue = movie.cues[prevCueIdxRef.current];
        if (finishedCue && ms >= finishedCue.endMs && !shadowCountdown) {
          prevCueIdxRef.current = curGlobal;
          engineRef.current?.pause();
          setIsPlaying(false);
          setShadowCountdown(true);
          if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
          shadowTimerRef.current = setTimeout(() => {
            setShadowCountdown(false);
            engineRef.current?.play();
            setIsPlaying(true);
          }, 2000);
          return;
        }
      }

      prevCueIdxRef.current = curGlobal;

      // Clamp at end of scene
      if (ms >= scene.endMs && isPlaying) {
        engineRef.current?.pause();
        setIsPlaying(false);
        sceneCompletedPromptedRef.current = true;
      }
    },
    [
      scene.startMs,
      scene.endMs,
      scene.durationSec,
      scene.cueStartIndex,
      scene.cueEndIndex,
      movie.cues,
      loopCue,
      shadowPause,
      shadowCountdown,
      isPlaying,
      seekToMs,
    ]
  );

  // Simulation clock fallback when no MP4/M4A is loaded yet
  useEffect(() => {
    if (!isSimMode || !isPlaying) return;
    const timer = setInterval(() => {
      handleTimeTick(currentMs + Math.round(200 * rate));
    }, 200);
    return () => clearInterval(timer);
  }, [isSimMode, isPlaying, currentMs, rate, handleTimeTick]);

  const togglePlay = () => {
    if (shadowCountdown) {
      if (shadowTimerRef.current) clearTimeout(shadowTimerRef.current);
      setShadowCountdown(false);
    }
    if (isPlaying) {
      engineRef.current?.pause();
      setIsPlaying(false);
    } else {
      if (currentMs >= scene.endMs - 300) {
        seekToMs(scene.startMs);
      }
      engineRef.current?.play();
      setIsPlaying(true);
    }
  };

  const jumpCueByOffset = (offset: number) => {
    if (sceneCues.length === 0) return;
    const baseIdx =
      activeLocalIdx >= 0
        ? activeLocalIdx
        : sceneCues.findIndex((c) => c.startMs >= currentMs);
    const resolvedBase = baseIdx >= 0 ? baseIdx : 0;
    const nextIdx = Math.max(
      0,
      Math.min(sceneCues.length - 1, resolvedBase + offset)
    );
    const target = sceneCues[nextIdx];
    prevCueIdxRef.current = scene.cueStartIndex + nextIdx;
    seekToMs(target.startMs);
    listRef.current?.scrollToIndex({
      index: nextIdx,
      animated: true,
      viewPosition: 0.4,
    });
  };

  const handlePeek = () => {
    const targetCue =
      activeCue ?? sceneCues.find((c) => c.startMs >= currentMs) ?? sceneCues[0];
    if (!targetCue) return;

    onPeekCue(targetCue, scene);
    setPeeking(true);
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    peekTimerRef.current = setTimeout(() => {
      setPeeking(false);
    }, 4000);
  };

  const cycleRate = () => {
    const next = (rateIndex + 1) % RATES.length;
    setRateIndex(next);
    engineRef.current?.setRate(RATES[next]);
  };

  const effectiveSubMode: SubtitleMode = peeking ? 'bilingual' : subtitleMode;
  const canCheckIn = coveragePct >= 85 || currentMs >= scene.endMs - 1000;

  const showAudioWarning =
    mode === 'video' &&
    audioDiagnosis !== null &&
    (audioDiagnosis.count === 0 ||
      audioDiagnosis.muted ||
      audioDiagnosis.volume < 0.99);
  const audioWarningText = audioDiagnosis
    ? audioDiagnosis.count === 0
      ? '未检测到任何可用音轨：视频能播但不会出声。可能文件不含音频轨，或音频编码（AC-3 / E-AC-3 / DTS / ALAC）不被 Android 识别。请转成 H.264 + AAC 的 MP4 后重新导入。'
      : `检测到 ${audioDiagnosis.count} 条音轨，但播放器${
          audioDiagnosis.muted ? '处于静音' : '音量被压低'
        }（${Math.round(audioDiagnosis.volume * 100)}%）。请点播放重试；若仍无声，多为音轨编码不受支持，建议转码后重新导入。`
    : '';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color="#F9FAFB" />
          <Text style={styles.backText}>场景列表</Text>
        </Pressable>

        <View style={styles.modeSwitch}>
          <Pressable
            style={[styles.switchTab, mode === 'video' && styles.switchTabActive]}
            onPress={() => {
              engineRef.current?.pause();
              setIsPlaying(false);
              setMode('video');
            }}
          >
            <Text
              style={[
                styles.switchText,
                mode === 'video' && styles.switchTextActive,
              ]}
            >
              视频
            </Text>
          </Pressable>
          <Pressable
            style={[styles.switchTab, mode === 'audio' && styles.switchTabActive]}
            onPress={() => {
              engineRef.current?.pause();
              setIsPlaying(false);
              setMode('audio');
            }}
          >
            <Text
              style={[
                styles.switchText,
                mode === 'audio' && styles.switchTextActive,
              ]}
            >
              音频
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Stage Banner */}
      <View style={styles.stageBanner}>
        <Text style={[styles.stageTitle, { color: stageColor(stage.stageId) }]}>
          {scene.title} · {stage.badge}
        </Text>
        <Text style={styles.stageRule}>{stage.rule}</Text>
      </View>

      {/* Media Viewport */}
      {mode === 'video' && hasVideoSource ? (
        <VideoEngine
          ref={engineRef}
          player={videoPlayer}
          initialMs={startAnchorMs}
          anchorKey={anchorKey}
          maskEnabled={mediaConfig.maskEnabled}
          maskHeight={mediaConfig.maskHeight}
          onTimeMs={handleTimeTick}
          onPlayingChange={setIsPlaying}
          onError={setPlayerError}
        />
      ) : mode === 'audio' && hasAudioSource ? (
        <>
          <AudioEngine
            ref={engineRef}
            player={audioPlayer}
            initialMs={startAnchorMs}
            anchorKey={anchorKey}
            title={scene.title}
            movieTitle={movie.title}
            onTimeMs={handleTimeTick}
            onPlayingChange={setIsPlaying}
          />
          <View style={styles.audioCard}>
            <Ionicons name="headset" size={30} color="#10B981" />
            <Text style={styles.audioTitle}>通勤后台磨耳朵模式</Text>
            <Text style={styles.audioSub}>
              锁屏可继续播放 · {formatMs(currentMs)} / {formatMs(scene.endMs)}
            </Text>
            <Text
              style={[
                styles.audioStatus,
                backgroundAudio === 'ready'
                  ? styles.audioStatusOk
                  : styles.audioStatusBad,
              ]}
            >
              {backgroundAudio === 'ready'
                ? '后台播放已启用 · 锁屏/切后台继续播放'
                : backgroundAudio === 'pending'
                  ? '正在配置后台音频…'
                  : `后台播放未启用：${backgroundAudioError ?? '音频会话配置失败'}`}
            </Text>
            {backgroundAudio !== 'ready' ? (
              <Pressable
                style={styles.retryBtn}
                onPress={onRetryBackgroundAudio}
              >
                <Text style={styles.retryText}>重新启用后台播放</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      ) : (
        <Pressable style={styles.simCard} onPress={onOpenSetup}>
          <Ionicons name="film-outline" size={28} color="#F59E0B" />
          <Text style={styles.simTitle}>纯字幕定时跟读演示模式</Text>
          <Text style={styles.simSub}>
            未关联本地视频/音频，点击此处导入 MP4/M4A 或配局域网流
          </Text>
        </Pressable>
      )}

      {playerError ? (
        <View style={styles.errorBar}>
          <Text style={styles.errorText}>{playerError}</Text>
          <Pressable style={styles.errorAction} onPress={onOpenSetup}>
            <Text style={styles.errorActionText}>去重新导入</Text>
          </Pressable>
        </View>
      ) : null}

      {showAudioWarning ? (
        <View style={styles.trackWarnBar}>
          <View style={styles.trackWarnBody}>
            <Ionicons name="volume-mute-outline" size={16} color="#FCD34D" />
            <Text style={styles.trackWarnText}>{audioWarningText}</Text>
          </View>
          <Pressable style={styles.trackWarnAction} onPress={onOpenSetup}>
            <Text style={styles.trackWarnActionText}>去重新导入</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Active Subtitle Stage Box */}
      <View style={styles.subStage}>
        {shadowCountdown ? (
          <Text style={styles.shadowTip}>停顿 2 秒跟读中...</Text>
        ) : null}

        {effectiveSubMode === 'none' ? (
          <View style={styles.blindBox}>
            <Text style={styles.blindText}>
              {activeCue ? '盲听中 — 专注听语音与语调' : '（当前无对白）'}
            </Text>
            {nextWatch >= 4 && activeCue ? (
              <Pressable style={styles.peekBtn} onPress={handlePeek}>
                <Ionicons name="eye-outline" size={16} color="#111827" />
                <Text style={styles.peekBtnText}>偷看字幕 (4s)</Text>
              </Pressable>
            ) : null}
          </View>
        ) : activeCue ? (
          <View style={styles.subContent}>
            {(effectiveSubMode === 'en' || effectiveSubMode === 'bilingual') && (
              <Text style={styles.subEn}>{activeCue.en}</Text>
            )}
            {(effectiveSubMode === 'zh' || effectiveSubMode === 'bilingual') &&
              activeCue.zh && <Text style={styles.subZh}>{activeCue.zh}</Text>}
          </View>
        ) : (
          <Text style={styles.blindText}>...</Text>
        )}
      </View>

      {/* Subtitle Toolbar & Mask Controls */}
      <View style={styles.toolbar}>
        <View style={styles.subModes}>
          {(['none', 'zh', 'en', 'bilingual'] as SubtitleMode[]).map((m) => {
            const active = subtitleMode === m;
            const disabled = lockedByStage && m !== getRecommendedSubtitleMode(nextWatch);
            return (
              <Pressable
                key={m}
                disabled={disabled}
                onPress={() => setSubtitleMode(m)}
                style={[
                  styles.subChip,
                  active && styles.subChipActive,
                  disabled && styles.subChipDisabled,
                ]}
              >
                <Text
                  style={[
                    styles.subChipText,
                    active && styles.subChipTextActive,
                    disabled && styles.subChipTextDisabled,
                  ]}
                >
                  {SUBTITLE_MODE_LABELS[m]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'video' ? (
          <Pressable
            style={[
              styles.maskToggle,
              mediaConfig.maskEnabled && styles.maskToggleActive,
            ]}
            onPress={() =>
              onUpdateMediaConfig({
                ...mediaConfig,
                maskEnabled: !mediaConfig.maskEnabled,
              })
            }
          >
            <Text style={styles.maskToggleText}>
              {mediaConfig.maskEnabled ? '硬字幕遮罩:开' : '遮罩硬字幕'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* Ergonomic One-Handed Controls */}
      <View style={styles.controls}>
        <View style={styles.controlRow}>
          <Pressable style={styles.stepBtn} onPress={() => jumpCueByOffset(-1)}>
            <Ionicons name="play-skip-back" size={20} color="#F3F4F6" />
            <Text style={styles.stepLabel}>上一句</Text>
          </Pressable>

          <Pressable style={styles.playBtn} onPress={togglePlay}>
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={26}
              color="#111827"
            />
          </Pressable>

          <Pressable style={styles.stepBtn} onPress={() => jumpCueByOffset(1)}>
            <Ionicons name="play-skip-forward" size={20} color="#F3F4F6" />
            <Text style={styles.stepLabel}>下一句</Text>
          </Pressable>
        </View>

        <View style={styles.utilRow}>
          <Pressable
            style={[styles.utilBtn, loopCue && styles.utilBtnActive]}
            onPress={() => setLoopCue((v) => !v)}
          >
            <Text style={[styles.utilText, loopCue && styles.utilTextActive]}>
              单句循环
            </Text>
          </Pressable>
          <Pressable
            style={[styles.utilBtn, shadowPause && styles.utilBtnActive]}
            onPress={() => setShadowPause((v) => !v)}
          >
            <Text style={[styles.utilText, shadowPause && styles.utilTextActive]}>
              句末停顿2s
            </Text>
          </Pressable>
          <Pressable style={styles.utilBtn} onPress={cycleRate}>
            <Text style={styles.utilText}>{rate}x 语速</Text>
          </Pressable>
        </View>
      </View>

      {/* Scene Cue List (only clickable when subtitles aren't locked blind) */}
      <FlatList
        ref={listRef}
        data={sceneCues}
        keyExtractor={(item) => String(item.id)}
        style={styles.cueList}
        onScrollToIndexFailed={() => {}}
        renderItem={({ item, index }) => {
          const isCurrent = index === activeLocalIdx;
          return (
            <Pressable
              style={[styles.cueRow, isCurrent && styles.cueRowActive]}
              onPress={() => seekToMs(item.startMs)}
            >
              <Text style={styles.cueTime}>{formatMs(item.startMs)}</Text>
              <View style={styles.cueTextWrap}>
                {effectiveSubMode === 'none' ? (
                  <Text style={styles.cueMasked}>
                    [第{nextWatch}遍盲听句 #{index + 1}] 点此跳至该句音频
                  </Text>
                ) : (
                  <>
                    {(effectiveSubMode === 'en' ||
                      effectiveSubMode === 'bilingual') && (
                      <Text style={styles.cueEn}>{item.en}</Text>
                    )}
                    {(effectiveSubMode === 'zh' ||
                      effectiveSubMode === 'bilingual') &&
                      item.zh && <Text style={styles.cueZh}>{item.zh}</Text>}
                  </>
                )}
              </View>
            </Pressable>
          );
        }}
      />

      {/* Bottom 100LS Check-in Guardrail Bar */}
      <View style={styles.bottomBar}>
        <View>
          <Text style={styles.covText}>
            本遍有效听读覆盖: {coveragePct}% (需 ≥85%)
          </Text>
          <Text style={styles.timeRange}>
            {formatMs(currentMs)} / {formatMs(scene.endMs)}
          </Text>
        </View>
        <Pressable
          disabled={!canCheckIn}
          style={[styles.doneBtn, !canCheckIn && styles.doneBtnDisabled]}
          onPress={() => onCompleteWatch(scene.id)}
        >
          <Text
            style={[
              styles.doneBtnText,
              !canCheckIn && styles.doneBtnTextDisabled,
            ]}
          >
            完成第 {nextWatch} 遍 (+1)
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0D14' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  backText: { color: '#F9FAFB', fontSize: 15, fontWeight: '600' },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: '#161B26',
    borderRadius: 10,
    padding: 3,
  },
  switchTab: { paddingHorizontal: 14, paddingVertical: 5, borderRadius: 8 },
  switchTabActive: { backgroundColor: '#F59E0B' },
  switchText: { color: '#9CA3AF', fontSize: 12, fontWeight: '700' },
  switchTextActive: { color: '#111827' },
  stageBanner: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: '#121621',
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  stageTitle: { fontSize: 13, fontWeight: '700' },
  stageRule: { color: '#9CA3AF', fontSize: 11, marginTop: 2 },
  audioCard: {
    minHeight: 150,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#101A1F',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  audioTitle: { color: '#10B981', fontSize: 15, fontWeight: '700' },
  audioSub: { color: '#9CA3AF', fontSize: 12 },
  audioStatus: { fontSize: 11, textAlign: 'center', marginTop: 2 },
  audioStatusOk: { color: '#6EE7B7' },
  audioStatusBad: { color: '#FCA5A5' },
  retryBtn: {
    marginTop: 4,
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  retryText: { color: '#FCA5A5', fontSize: 11, fontWeight: '700' },
  simCard: {
    height: 120,
    backgroundColor: '#151926',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  simTitle: { color: '#FBBF24', fontSize: 14, fontWeight: '700' },
  simSub: { color: '#9CA3AF', fontSize: 11, textAlign: 'center' },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(239,68,68,0.35)',
  },
  errorText: { color: '#FCA5A5', fontSize: 11, lineHeight: 16, flex: 1 },
  errorAction: {
    backgroundColor: '#EF4444',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorActionText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  trackWarnBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245,158,11,0.35)',
  },
  trackWarnBody: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  trackWarnText: { color: '#FCD34D', fontSize: 11, lineHeight: 16, flex: 1 },
  trackWarnAction: {
    backgroundColor: '#F59E0B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  trackWarnActionText: { color: '#0B1F1C', fontSize: 11, fontWeight: '700' },
  subStage: {
    minHeight: 82,
    backgroundColor: '#111520',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E2536',
  },
  shadowTip: { color: '#10B981', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  blindBox: { alignItems: 'center', gap: 8 },
  blindText: { color: '#6B7280', fontSize: 13 },
  peekBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F59E0B',
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  peekBtnText: { color: '#111827', fontSize: 12, fontWeight: '800' },
  subContent: { alignItems: 'center', gap: 4 },
  subEn: {
    color: '#F9FAFB',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  subZh: { color: '#D1D5DB', fontSize: 13, textAlign: 'center' },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#0E121B',
  },
  subModes: { flexDirection: 'row', gap: 6 },
  subChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#181E2C',
  },
  subChipActive: { backgroundColor: '#2563EB' },
  subChipDisabled: { opacity: 0.35 },
  subChipText: { color: '#D1D5DB', fontSize: 11, fontWeight: '600' },
  subChipTextActive: { color: '#FFFFFF' },
  subChipTextDisabled: { color: '#6B7280' },
  maskToggle: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#181E2C',
    borderWidth: 1,
    borderColor: '#374151',
  },
  maskToggleActive: {
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderColor: '#F59E0B',
  },
  maskToggleText: { color: '#F3F4F6', fontSize: 11, fontWeight: '600' },
  controls: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#121621',
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
    gap: 10,
  },
  controlRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#1D2435',
  },
  stepLabel: { color: '#F3F4F6', fontSize: 13, fontWeight: '600' },
  playBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  utilRow: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  utilBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#192030',
  },
  utilBtnActive: { backgroundColor: '#10B981' },
  utilText: { color: '#D1D5DB', fontSize: 12, fontWeight: '600' },
  utilTextActive: { color: '#052E16', fontWeight: '700' },
  cueList: { flex: 1, paddingHorizontal: 14 },
  cueRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#161B26',
  },
  cueRowActive: {
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderRadius: 8,
    paddingHorizontal: 8,
  },
  cueTime: { color: '#6B7280', fontSize: 11, width: 40, marginTop: 2 },
  cueTextWrap: { flex: 1 },
  cueMasked: { color: '#6B7280', fontSize: 12, fontStyle: 'italic' },
  cueEn: { color: '#E5E7EB', fontSize: 13, fontWeight: '600' },
  cueZh: { color: '#9CA3AF', fontSize: 12, marginTop: 2 },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#131722',
    borderTopWidth: 1,
    borderTopColor: '#20283A',
  },
  covText: { color: '#D1D5DB', fontSize: 12, fontWeight: '600' },
  timeRange: { color: '#9CA3AF', fontSize: 11, marginTop: 2 },
  doneBtn: {
    backgroundColor: '#10B981',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  doneBtnDisabled: { backgroundColor: '#1F2937' },
  doneBtnText: { color: '#052E16', fontSize: 13, fontWeight: '800' },
  doneBtnTextDisabled: { color: '#6B7280' },
});
