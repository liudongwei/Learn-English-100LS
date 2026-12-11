import React, { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import type { SubtitleCue } from '../types/ls100';
import { formatMs } from '../utils/ls100Rules';
import { useTheme } from '../theme';

const MAX_VISIBLE_TICKS = 80;

export interface SeekBarProps {
  sceneStartMs: number;
  sceneEndMs: number;
  currentMs: number;
  cues: SubtitleCue[];
  onSeek: (targetMs: number) => void;
}

export const SeekBar = React.memo(function SeekBar({
  sceneStartMs,
  sceneEndMs,
  currentMs,
  cues,
  onSeek,
}: SeekBarProps) {
  const theme = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragMs, setDragMs] = useState<number | null>(null);

  const trackWidthRef = useRef(0);
  const sceneStartRef = useRef(sceneStartMs);
  const sceneEndRef = useRef(sceneEndMs);
  const onSeekRef = useRef(onSeek);
  const dragMsRef = useRef<number | null>(null);

  sceneStartRef.current = sceneStartMs;
  sceneEndRef.current = sceneEndMs;
  onSeekRef.current = onSeek;

  const durationMs = Math.max(1, sceneEndMs - sceneStartMs);
  const displayMs = dragging && dragMs !== null ? dragMs : currentMs;
  const clampedMs = Math.max(sceneStartMs, Math.min(sceneEndMs, displayMs));
  const progressRatio = (clampedMs - sceneStartMs) / durationMs;

  const xToMs = (x: number): number => {
    const width = Math.max(1, trackWidthRef.current);
    const ratio = Math.max(0, Math.min(1, x / width));
    return Math.round(
      sceneStartRef.current +
        ratio * Math.max(1, sceneEndRef.current - sceneStartRef.current)
    );
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const target = xToMs(evt.nativeEvent.locationX);
        dragMsRef.current = target;
        setDragging(true);
        setDragMs(target);
      },
      onPanResponderMove: (evt) => {
        const target = xToMs(evt.nativeEvent.locationX);
        dragMsRef.current = target;
        setDragMs(target);
      },
      onPanResponderRelease: (evt) => {
        const target = xToMs(evt.nativeEvent.locationX);
        dragMsRef.current = null;
        setDragging(false);
        setDragMs(null);
        onSeekRef.current(target);
      },
      onPanResponderTerminate: () => {
        if (dragMsRef.current !== null) {
          onSeekRef.current(dragMsRef.current);
        }
        dragMsRef.current = null;
        setDragging(false);
        setDragMs(null);
      },
    })
  ).current;

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    trackWidthRef.current = width;
    setTrackWidth(width);
  };

  // 单场景超过 80 句时按最小像素间距抽稀，保证 60fps 拖动流畅
  const tickRatios = useMemo(() => {
    if (cues.length === 0) return [];
    const ratios: number[] = [];
    const minStep =
      cues.length > MAX_VISIBLE_TICKS
        ? Math.ceil(cues.length / MAX_VISIBLE_TICKS)
        : 1;
    const minRatioGap = trackWidth > 0 ? 3 / trackWidth : 0.008;
    let lastRatio = -1;

    for (let i = 0; i < cues.length; i += minStep) {
      const ratio = (cues[i].startMs - sceneStartMs) / durationMs;
      if (ratio <= 0.005 || ratio >= 0.995) continue;
      if (lastRatio < 0 || ratio - lastRatio >= minRatioGap) {
        ratios.push(ratio);
        lastRatio = ratio;
      }
    }
    return ratios;
  }, [cues, durationMs, sceneStartMs, trackWidth]);

  const thumbSize = dragging ? 20 : 16;
  const thumbLeft = Math.max(
    0,
    Math.min(
      Math.max(0, trackWidth - thumbSize),
      progressRatio * trackWidth - thumbSize / 2
    )
  );

  return (
    <View style={styles.container}>
      <View
        style={styles.touchArea}
        onLayout={handleTrackLayout}
        hitSlop={{ top: 6, bottom: 6, left: 0, right: 0 }}
        accessibilityRole="adjustable"
        accessibilityLabel={`播放进度，当前 ${formatMs(clampedMs)}，共 ${formatMs(sceneEndMs)}`}
        {...panResponder.panHandlers}
      >
        <View
          pointerEvents="none"
          style={[
            styles.track,
            {
              backgroundColor: theme.colors.overlay.trackBg,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          {tickRatios.map((ratio, idx) => (
            <View
              key={idx}
              style={[
                styles.tick,
                {
                  left: `${ratio * 100}%`,
                  backgroundColor: theme.colors.overlay.tickMark,
                },
              ]}
            />
          ))}

          <View
            style={[
              styles.fill,
              {
                width: `${progressRatio * 100}%`,
                backgroundColor: theme.colors.primary.bg,
                borderRadius: theme.radius.full,
              },
            ]}
          />
        </View>

        {trackWidth > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              theme.shadow.sm,
              {
                width: thumbSize,
                height: thumbSize,
                borderRadius: thumbSize / 2,
                left: thumbLeft,
                backgroundColor: theme.colors.text.primary,
                borderColor: theme.colors.surface.canvas,
              },
            ]}
          />
        ) : null}
      </View>

      <View style={styles.timeRow}>
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontSize: theme.font.size.xs,
            fontVariant: ['tabular-nums'],
          }}
        >
          {formatMs(clampedMs)}（本场景{' '}
          {formatMs(Math.max(0, clampedMs - sceneStartMs))}）
        </Text>
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontSize: theme.font.size.xs,
            fontVariant: ['tabular-nums'],
          }}
        >
          {formatMs(sceneEndMs)}
        </Text>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
  },
  touchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    height: 6,
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  tick: {
    position: 'absolute',
    top: 0,
    width: 1.5,
    height: 6,
  },
  fill: {
    height: '100%',
  },
  thumb: {
    position: 'absolute',
    borderWidth: 2,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 16,
  },
});
