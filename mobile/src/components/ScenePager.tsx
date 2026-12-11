import React, { useCallback, useEffect, useRef } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MovieScene, SceneProgressSnapshot } from '../types/ls100';
import { MAX_WATCHES } from '../utils/ls100Rules';
import { useTheme } from '../theme';
import { AppPressable } from './ui';

const ITEM_WIDTH = 56;
const STEP_ITEMS = 5;

export interface ScenePagerProps {
  scenes: MovieScene[];
  resumeSceneId: string | null;
  sceneWatches: Record<string, number>;
  sceneProgress: Record<string, SceneProgressSnapshot>;
  onSelectScene: (scene: MovieScene) => void;
}

export function ScenePager({
  scenes,
  resumeSceneId,
  sceneWatches,
  sceneProgress,
  onSelectScene,
}: ScenePagerProps) {
  const theme = useTheme();
  const listRef = useRef<FlatList<MovieScene>>(null);
  const offsetRef = useRef(0);

  const resumeIndex = Math.max(
    0,
    scenes.findIndex((s) => s.id === resumeSceneId)
  );

  useEffect(() => {
    if (scenes.length === 0) return;
    const timer = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index: resumeIndex,
          viewPosition: 0.5,
          animated: true,
        });
      } catch {
        // ignore layout race
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [resumeIndex, scenes.length]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offsetRef.current = e.nativeEvent.contentOffset.x;
    },
    []
  );

  const scrollByStep = useCallback(
    (direction: -1 | 1) => {
      if (scenes.length === 0) return;
      const maxOffset = Math.max(0, scenes.length * ITEM_WIDTH - ITEM_WIDTH);
      const nextOffset = Math.max(
        0,
        Math.min(maxOffset, offsetRef.current + direction * STEP_ITEMS * ITEM_WIDTH)
      );
      offsetRef.current = nextOffset;
      listRef.current?.scrollToOffset({ offset: nextOffset, animated: true });
    },
    [scenes.length]
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<MovieScene> | null | undefined, index: number) => ({
      length: ITEM_WIDTH,
      offset: ITEM_WIDTH * index,
      index,
    }),
    []
  );

  const renderItem = useCallback(
    ({ item }: { item: MovieScene }) => {
      const completed = sceneWatches[item.id] ?? 0;
      const progress = sceneProgress[item.id];
      const isResume = item.id === resumeSceneId;
      const isMastered = completed >= MAX_WATCHES;
      const isInProgress =
        !isResume &&
        Boolean(progress && (progress.positionMs > 0 || progress.coveragePct > 0));

      let tileBg = theme.colors.surface.raised;
      let tileBorder = theme.colors.border.subtle;
      let tileBorderWidth = 1;
      let numberColor = theme.colors.text.secondary;
      let a11yLabel = `Scene ${item.index}，未开始，点击进入`;

      if (isResume) {
        tileBg = theme.colors.primary.bg;
        tileBorder = theme.colors.primary.border;
        numberColor = theme.colors.text.onPrimary;
        a11yLabel = `Scene ${item.index}，上次学到这里，点击进入`;
      } else if (isMastered) {
        tileBg = theme.colors.mastered.bg;
        tileBorder = theme.colors.mastered.border;
        tileBorderWidth = 1.5;
        numberColor = theme.colors.mastered.fg;
        a11yLabel = `Scene ${item.index}，已达成 100 遍，点击进入`;
      } else if (isInProgress) {
        tileBg = theme.colors.surface.raised;
        tileBorder = theme.colors.border.default;
        numberColor = theme.colors.text.primary;
        a11yLabel = `Scene ${item.index}，进行中，已刷 ${completed} 遍，点击进入`;
      } else if (completed > 0) {
        tileBg = theme.colors.surface.raised;
        tileBorder = theme.colors.border.default;
        numberColor = theme.colors.text.primary;
        a11yLabel = `Scene ${item.index}，已刷 ${completed} 遍，点击进入`;
      }

      return (
        <View style={styles.itemWrap}>
          <AppPressable
            onPress={() => onSelectScene(item)}
            accessibilityLabel={a11yLabel}
            style={[
              styles.tile,
              {
                backgroundColor: tileBg,
                borderColor: tileBorder,
                borderWidth: tileBorderWidth,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <Text
              style={{
                color: numberColor,
                fontSize: theme.font.size.lg,
                fontWeight: theme.font.weight.bold,
                fontVariant: ['tabular-nums'],
              }}
            >
              {item.index}
            </Text>
          </AppPressable>

          <View style={styles.statusSlot}>
            {isResume ? (
              <View
                style={[
                  styles.dot,
                  { backgroundColor: theme.colors.primary.bg },
                ]}
              />
            ) : isMastered ? (
              <View style={styles.masteredRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={12}
                  color={theme.colors.mastered.fg}
                />
                <Text
                  style={{
                    color: theme.colors.mastered.fg,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  100
                </Text>
              </View>
            ) : isInProgress ? (
              <View
                style={[
                  styles.dot,
                  { backgroundColor: theme.colors.success.solidBg },
                ]}
              />
            ) : completed > 0 ? (
              <Text
                style={{
                  color: theme.colors.success.fg,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.semibold,
                  fontVariant: ['tabular-nums'],
                }}
                numberOfLines={1}
              >
                {completed}遍
              </Text>
            ) : null}
          </View>
        </View>
      );
    },
    [onSelectScene, resumeSceneId, sceneProgress, sceneWatches, theme]
  );

  return (
    <View style={styles.pagerRow}>
      <AppPressable
        onPress={() => scrollByStep(-1)}
        accessibilityLabel="向前翻 5 个场景"
        style={styles.arrowBtn}
      >
        <Ionicons
          name="chevron-back"
          size={22}
          color={theme.colors.text.secondary}
        />
      </AppPressable>

      <FlatList
        ref={listRef}
        horizontal
        data={scenes}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={100}
        onScrollToIndexFailed={({ index }) => {
          listRef.current?.scrollToOffset({
            offset: Math.max(0, index * ITEM_WIDTH),
            animated: false,
          });
        }}
        style={styles.list}
      />

      <AppPressable
        onPress={() => scrollByStep(1)}
        accessibilityLabel="向后翻 5 个场景"
        style={styles.arrowBtn}
      >
        <Ionicons
          name="chevron-forward"
          size={22}
          color={theme.colors.text.secondary}
        />
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  arrowBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    flex: 1,
  },
  itemWrap: {
    width: ITEM_WIDTH,
    alignItems: 'center',
    gap: 4,
  },
  tile: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusSlot: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  masteredRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
