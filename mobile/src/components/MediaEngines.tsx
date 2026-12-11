import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { VideoView, type VideoPlayer } from 'expo-video';
import type { AudioPlayer } from 'expo-audio';
import { BlurView } from 'expo-blur';
import { enableBackgroundAudio } from '../utils/audioSession';
import { useTheme } from '../theme';

const SEEK_SETTLE_TOLERANCE_MS = 1800;
const SEEK_SETTLE_TIMEOUT_MS = 2200;

export interface MediaEngineHandle {
  play: () => void;
  pause: () => void;
  seekToMs: (ms: number) => void;
  setRate: (rate: number) => void;
}

interface VideoEngineProps {
  player: VideoPlayer;
  initialMs: number;
  anchorKey: string;
  maxHeight?: number;
  maskEnabled: boolean;
  maskHeight: number;
  onTimeMs: (ms: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onError?: (message: string) => void;
  onReadyChange?: (ready: boolean) => void;
}

export const VideoEngine = React.forwardRef<MediaEngineHandle, VideoEngineProps>(
  function VideoEngine(
    {
      player,
      initialMs,
      anchorKey,
      maxHeight,
      maskEnabled,
      maskHeight,
      onTimeMs,
      onPlayingChange,
      onError,
      onReadyChange,
    },
    ref
  ) {
    const theme = useTheme();
    const pendingSeekRef = useRef<number | null>(null);
    const awaitingSeekTargetRef = useRef<number | null>(null);
    const seekRequestedAtRef = useRef<number>(0);
    const [isBuffering, setIsBuffering] = useState(
      () => player.status === 'loading'
    );

    const onTimeMsRef = useRef(onTimeMs);
    const onPlayingChangeRef = useRef(onPlayingChange);
    const onErrorRef = useRef(onError);
    const onReadyChangeRef = useRef(onReadyChange);

    useEffect(() => {
      onTimeMsRef.current = onTimeMs;
      onPlayingChangeRef.current = onPlayingChange;
      onErrorRef.current = onError;
      onReadyChangeRef.current = onReadyChange;
    });

    useEffect(() => {
      const targetMs = Math.max(0, initialMs);
      const seconds = targetMs / 1000;
      awaitingSeekTargetRef.current = targetMs;
      seekRequestedAtRef.current = Date.now();

      try {
        player.pause();
      } catch {
        // ignore
      }
      if (player.status === 'readyToPlay') {
        try {
          player.currentTime = seconds;
        } catch {
          // ignore
        }
        pendingSeekRef.current = null;
        onReadyChangeRef.current?.(true);
      } else {
        pendingSeekRef.current = seconds;
        onReadyChangeRef.current?.(false);
      }
    }, [player, anchorKey, initialMs]);

    useEffect(() => {
      const subTime = player.addListener('timeUpdate', ({ currentTime }) => {
        const ms = Math.round(currentTime * 1000);
        if (awaitingSeekTargetRef.current !== null) {
          const settled =
            Math.abs(ms - awaitingSeekTargetRef.current) <=
              SEEK_SETTLE_TOLERANCE_MS ||
            Date.now() - seekRequestedAtRef.current > SEEK_SETTLE_TIMEOUT_MS;
          if (!settled) {
            return;
          }
          awaitingSeekTargetRef.current = null;
        }
        onTimeMsRef.current(ms);
      });

      const subPlay = player.addListener('playingChange', ({ isPlaying }) => {
        onPlayingChangeRef.current(isPlaying);
      });

      const subStatus = player.addListener(
        'statusChange',
        ({ status, error }) => {
          setIsBuffering(status === 'loading');
          onReadyChangeRef.current?.(status === 'readyToPlay');

          if (error?.message || status === 'error') {
            onErrorRef.current?.(
              `视频加载失败：${error?.message ?? '未知解码错误'}。通常是导入文件已失效、局域网中断或格式不受支持，建议转成 H.264 + AAC 的 MP4 后重新导入。`
            );
            return;
          }
          if (status === 'readyToPlay' && pendingSeekRef.current !== null) {
            const sec = pendingSeekRef.current;
            awaitingSeekTargetRef.current = Math.round(sec * 1000);
            seekRequestedAtRef.current = Date.now();
            try {
              player.currentTime = sec;
            } catch {
              // ignore
            }
            pendingSeekRef.current = null;
          }
        }
      );

      return () => {
        subTime.remove();
        subPlay.remove();
        subStatus.remove();
      };
    }, [player]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          // 每次起播都把音量拉回满值，清掉可能残留的 duck / muted 状态
          try {
            player.muted = false;
            player.volume = 1;
          } catch {
            // 资源尚未加载完成时属性设置可能失败，忽略即可
          }
          player.play();
        },
        pause: () => player.pause(),
        seekToMs: (ms: number) => {
          const safeMs = Math.max(0, ms);
          awaitingSeekTargetRef.current = safeMs;
          seekRequestedAtRef.current = Date.now();
          try {
            player.currentTime = safeMs / 1000;
          } catch {
            // ignore
          }
        },
        setRate: (rate: number) => {
          try {
            player.playbackRate = rate;
          } catch {
            // ignore
          }
        },
      }),
      [player]
    );

    return (
      <View
        style={[
          styles.videoWrap,
          {
            backgroundColor: theme.colors.surface.media,
            maxHeight,
          },
        ]}
      >
        <VideoView
          player={player}
          style={styles.video}
          nativeControls={false}
          contentFit="contain"
        />
        {maskEnabled ? (
          <BlurView
            intensity={85}
            tint="dark"
            style={[
              styles.maskBar,
              {
                height: maskHeight,
                borderTopColor: theme.colors.primary.softBorder,
              },
            ]}
          >
            <View
              style={[
                styles.maskHandle,
                {
                  backgroundColor: theme.colors.primary.softBorder,
                  borderRadius: theme.radius.full,
                },
              ]}
            />
          </BlurView>
        ) : null}
        {isBuffering ? (
          <View
            pointerEvents="none"
            style={[
              styles.bufferingOverlay,
              { backgroundColor: theme.colors.overlay.videoCaption },
            ]}
          >
            <ActivityIndicator color={theme.colors.primary.bg} />
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.semibold,
                marginTop: theme.space[2],
              }}
            >
              加载视频中…
            </Text>
          </View>
        ) : null}
      </View>
    );
  }
);

interface AudioEngineProps {
  player: AudioPlayer;
  initialMs: number;
  anchorKey: string;
  title: string;
  movieTitle: string;
  onTimeMs: (ms: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onError?: (message: string) => void;
  onBufferingChange?: (buffering: boolean) => void;
}

export const AudioEngine = React.forwardRef<MediaEngineHandle, AudioEngineProps>(
  function AudioEngine(
    {
      player,
      initialMs,
      anchorKey,
      title,
      movieTitle,
      onTimeMs,
      onPlayingChange,
      onError,
      onBufferingChange,
    },
    ref
  ) {
    const pendingSeekRef = useRef<number | null>(null);
    const awaitingSeekTargetRef = useRef<number | null>(null);
    const seekRequestedAtRef = useRef<number>(0);
    const wasPlayingRef = useRef(false);
    const backgroundEnteredAtRef = useRef<number>(0);
    const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const onTimeMsRef = useRef(onTimeMs);
    const onPlayingChangeRef = useRef(onPlayingChange);
    const onErrorRef = useRef(onError);
    const onBufferingChangeRef = useRef(onBufferingChange);

    useEffect(() => {
      onTimeMsRef.current = onTimeMs;
      onPlayingChangeRef.current = onPlayingChange;
      onErrorRef.current = onError;
      onBufferingChangeRef.current = onBufferingChange;
    });

    useEffect(() => {
      enableBackgroundAudio().catch(() => {});

      try {
        player.setActiveForLockScreen(true, {
          title,
          artist: movieTitle,
          albumTitle: '100LS Commute Mode',
        });
      } catch {
        // Lock screen setup can be a no-op on unsupported environments
      }

      return () => {
        if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
        try {
          player.clearLockScreenControls();
        } catch {
          // ignore
        }
      };
    }, [player, title, movieTitle]);

    // 兜底：即使原生层进后台瞬间仍执行了 pauseAllPlayers()，也把播放拉回来；
    // 若用户在锁屏/耳机主动暂停，playbackStatusUpdate 会同步清空 wasPlayingRef，不再强行拉起。
    useEffect(() => {
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') {
          backgroundEnteredAtRef.current = 0;
          enableBackgroundAudio().catch(() => {});
          return;
        }
        if (next !== 'background') return;
        backgroundEnteredAtRef.current = Date.now();
        if (!wasPlayingRef.current) return;

        enableBackgroundAudio().catch(() => {});
        try {
          player.play();
        } catch {
          // ignore
        }
        if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = setTimeout(() => {
          if (wasPlayingRef.current) {
            try {
              player.play();
            } catch {
              // ignore
            }
          }
        }, 400);
      });
      return () => sub.remove();
    }, [player]);

    useEffect(() => {
      const targetMs = Math.max(0, initialMs);
      const seconds = targetMs / 1000;
      awaitingSeekTargetRef.current = targetMs;
      seekRequestedAtRef.current = Date.now();

      try {
        player.pause();
      } catch {
        // ignore
      }
      if (player.currentStatus?.isLoaded) {
        player.seekTo(seconds).catch(() => {});
        pendingSeekRef.current = null;
      } else {
        pendingSeekRef.current = seconds;
      }
    }, [player, anchorKey, initialMs]);

    useEffect(() => {
      const sub = player.addListener('playbackStatusUpdate', (status) => {
        onBufferingChangeRef.current?.(Boolean(status.isBuffering));

        if (status.error) {
          onErrorRef.current?.(
            `音频加载失败：${status.error}。请检查本地文件是否存在或局域网服务是否在线。`
          );
        }

        if (status.isLoaded && pendingSeekRef.current !== null) {
          const sec = pendingSeekRef.current;
          awaitingSeekTargetRef.current = Math.round(sec * 1000);
          seekRequestedAtRef.current = Date.now();
          player.seekTo(sec).catch(() => {});
          pendingSeekRef.current = null;
          return;
        }

        const isPlayingNow = Boolean(status.playing);
        // 实时同步锁屏/耳机系统暂停（仅忽略刚切后台 800ms 内原生竞态暂停）
        const inBgTransitionRace =
          backgroundEnteredAtRef.current > 0 &&
          Date.now() - backgroundEnteredAtRef.current < 800;
        if (isPlayingNow || !inBgTransitionRace) {
          wasPlayingRef.current = isPlayingNow;
        }
        onPlayingChangeRef.current(isPlayingNow);

        const ms = Math.round((status.currentTime ?? 0) * 1000);
        if (awaitingSeekTargetRef.current !== null) {
          const settled =
            Math.abs(ms - awaitingSeekTargetRef.current) <=
              SEEK_SETTLE_TOLERANCE_MS ||
            Date.now() - seekRequestedAtRef.current > SEEK_SETTLE_TIMEOUT_MS;
          if (!settled) {
            return;
          }
          awaitingSeekTargetRef.current = null;
        }
        onTimeMsRef.current(ms);
      });

      return () => {
        sub.remove();
      };
    }, [player]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          wasPlayingRef.current = true;
          enableBackgroundAudio().catch(() => {});
          try {
            player.setActiveForLockScreen(true, {
              title,
              artist: movieTitle,
              albumTitle: '100LS Commute Mode',
            });
          } catch {
            // ignore
          }
          try {
            player.muted = false;
            player.volume = 1;
          } catch {
            // ignore
          }
          player.play();
        },
        pause: () => {
          wasPlayingRef.current = false;
          player.pause();
        },
        seekToMs: (ms: number) => {
          const safeMs = Math.max(0, ms);
          awaitingSeekTargetRef.current = safeMs;
          seekRequestedAtRef.current = Date.now();
          player.seekTo(safeMs / 1000).catch(() => {});
        },
        setRate: (rate: number) => {
          try {
            player.setPlaybackRate(rate);
          } catch {
            // ignore
          }
        },
      }),
      [player, title, movieTitle]
    );

    return null;
  }
);

const styles = StyleSheet.create({
  videoWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
    overflow: 'hidden',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  maskBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    alignItems: 'center',
  },
  maskHandle: {
    width: 28,
    height: 3,
    marginTop: 4,
  },
  bufferingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
