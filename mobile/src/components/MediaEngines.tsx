import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { VideoView, type VideoPlayer } from 'expo-video';
import { useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { BlurView } from 'expo-blur';
import { enableBackgroundAudio } from '../utils/audioSession';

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
  maskEnabled: boolean;
  maskHeight: number;
  onTimeMs: (ms: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onError?: (message: string) => void;
}

export const VideoEngine = React.forwardRef<MediaEngineHandle, VideoEngineProps>(
  function VideoEngine(
    {
      player,
      initialMs,
      anchorKey,
      maskEnabled,
      maskHeight,
      onTimeMs,
      onPlayingChange,
      onError,
    },
    ref
  ) {
    // 播放器由 App 层常驻持有；切场景只 seek，不重建 AVPlayerItem。
    // 未加载完成时要等 readyToPlay 再 seek，否则 iOS 会忽略这次定位。
    const pendingSeekRef = useRef<number | null>(null);

    useEffect(() => {
      const seconds = Math.max(0, initialMs / 1000);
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
      } else {
        pendingSeekRef.current = seconds;
      }
    }, [player, anchorKey, initialMs]);

    useEffect(() => {
      const subTime = player.addListener('timeUpdate', ({ currentTime }) => {
        onTimeMs(Math.round(currentTime * 1000));
      });
      const subPlay = player.addListener('playingChange', ({ isPlaying }) => {
        onPlayingChange(isPlaying);
      });
      const subStatus = player.addListener('statusChange', ({ status, error }) => {
        if (error?.message || status === 'error') {
          onError?.(
            `视频加载失败：${error?.message ?? '未知 AVFoundation 错误'}。\n` +
              '通常是导入的临时文件已失效，或格式不受支持（iPhone .MOV / HEVC）。请重新导入，或转成 H.264 + AAC 的 MP4。'
          );
          return;
        }
        if (status === 'readyToPlay' && pendingSeekRef.current !== null) {
          try {
            player.currentTime = pendingSeekRef.current;
          } catch {
            // ignore
          }
          pendingSeekRef.current = null;
        }
      });
      return () => {
        subTime.remove();
        subPlay.remove();
        subStatus.remove();
      };
    }, [player, onTimeMs, onPlayingChange, onError]);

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
          player.currentTime = Math.max(0, ms / 1000);
        },
        setRate: (rate: number) => {
          player.playbackRate = rate;
        },
      }),
      [player]
    );

    return (
      <View style={styles.videoWrap}>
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
            style={[styles.maskBar, { height: maskHeight }]}
          />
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
    },
    ref
  ) {
    const pendingSeekRef = useRef<number | null>(null);
    const wasPlayingRef = useRef(false);
    const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const status = useAudioPlayerStatus(player);

    useEffect(() => {
      // App 启动已设置过，这里复核一次，防止被 expo-video 的会话策略覆盖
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

    // 兜底：即使原生层进后台时仍执行了 pauseAllPlayers()，也把播放拉回来
    useEffect(() => {
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') {
          enableBackgroundAudio().catch(() => {});
          return;
        }
        if (next !== 'background' || !wasPlayingRef.current) return;

        enableBackgroundAudio().catch(() => {});
        try {
          player.play();
        } catch {
          // ignore
        }
        // 原生生命周期钩子与 JS 的 AppState 回调顺序不保证，稍后再补一次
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
      const seconds = Math.max(0, initialMs / 1000);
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
      if (status.isLoaded && pendingSeekRef.current !== null) {
        player.seekTo(pendingSeekRef.current).catch(() => {});
        pendingSeekRef.current = null;
      }
      onTimeMs(Math.round((status.currentTime ?? 0) * 1000));
      onPlayingChange(Boolean(status.playing));
    }, [status, player, onTimeMs, onPlayingChange]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => {
          wasPlayingRef.current = true;
          // 每次起播都确认后台标志与锁屏控制，避免被其他模块重设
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
          // 同样清掉可能残留的 duck / muted 状态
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
          player.seekTo(Math.max(0, ms / 1000)).catch(() => {});
        },
        setRate: (rate: number) => {
          player.setPlaybackRate(rate);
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
    backgroundColor: '#000',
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
    borderTopColor: 'rgba(245,158,11,0.45)',
  },
});
