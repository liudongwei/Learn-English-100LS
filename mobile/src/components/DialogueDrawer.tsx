import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type {
  KeyExpression,
  MovieScene,
  SubtitleCue,
  SubtitleMode,
} from '../types/ls100';
import { formatMs } from '../utils/ls100Rules';
import { useTheme } from '../theme';
import { AppPressable, BottomSheetModal } from './ui';

export interface DialogueDrawerProps {
  visible: boolean;
  scene: MovieScene;
  cues: SubtitleCue[];
  activeLocalIdx: number;
  /** 严禁传入包含 peeking 临时状态的 effectiveSubMode，确保盲听抽屉不剧透 */
  subtitleMode: SubtitleMode;
  completedWatches: number;
  displayWatchLabel: string;
  /** 第 3 遍起支持在抽屉中手动收藏/取消薄弱句 */
  canManualBookmark: boolean;
  weakCueIds: ReadonlySet<number>;
  sessionPeekedIds: ReadonlySet<number>;
  onClose: () => void;
  onSelectCue: (cue: SubtitleCue, localIdx: number) => void;
  onToggleWeakCue: (cue: SubtitleCue) => void;
}

interface IndexedCue {
  cue: SubtitleCue;
  localIdx: number;
}

type DrawerTab = 'cues' | 'expressions';

export function DialogueDrawer({
  visible,
  scene,
  cues,
  activeLocalIdx,
  subtitleMode,
  completedWatches,
  displayWatchLabel,
  canManualBookmark,
  weakCueIds,
  sessionPeekedIds,
  onClose,
  onSelectCue,
  onToggleWeakCue,
}: DialogueDrawerProps) {
  const theme = useTheme();
  const listRef = useRef<FlatList<IndexedCue>>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('cues');
  const [weakOnly, setWeakOnly] = useState(false);

  const keyExpressions: KeyExpression[] = scene.keyExpressions ?? [];
  const expressionsLocked = completedWatches < 2;
  const nextWatch = completedWatches >= 100 ? 100 : completedWatches + 1;

  const indexedCues = useMemo<IndexedCue[]>(
    () => cues.map((cue, localIdx) => ({ cue, localIdx })),
    [cues]
  );

  const sceneWeakCount = useMemo(
    () => cues.reduce((sum, c) => sum + (weakCueIds.has(c.id) ? 1 : 0), 0),
    [cues, weakCueIds]
  );

  const filteredData = useMemo(
    () =>
      weakOnly
        ? indexedCues.filter((item) => weakCueIds.has(item.cue.id))
        : indexedCues,
    [indexedCues, weakCueIds, weakOnly]
  );

  useEffect(() => {
    if (!visible || drawerTab !== 'cues') return;
    const targetListIdx = filteredData.findIndex(
      (item) => item.localIdx === activeLocalIdx
    );
    if (targetListIdx < 0) return;

    const timer = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index: targetListIdx,
          viewPosition: 0.5,
          animated: true,
        });
      } catch {
        // handled by onScrollToIndexFailed
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [visible, drawerTab, activeLocalIdx, filteredData]);

  return (
    <BottomSheetModal
      visible={visible}
      title={`Scene ${scene.index} · ${scene.title}`}
      subtitle="点对白跳播；第 3 遍起解锁核心表达"
      onClose={onClose}
      maxHeightRatio={0.78}
      scrollable={false}
      subHeader={
        <View style={{ gap: 8 }}>
          {/* Dual Tab Switch */}
          <View
            accessibilityRole="tablist"
            style={[
              styles.segmented,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <AppPressable
              onPress={() => setDrawerTab('cues')}
              accessibilityRole="tab"
              accessibilityLabel={`全部对白，共 ${cues.length} 句`}
              accessibilityState={{ selected: drawerTab === 'cues' }}
              style={[
                styles.segBtn,
                {
                  backgroundColor:
                    drawerTab === 'cues'
                      ? theme.colors.surface.elevated
                      : 'transparent',
                  borderColor:
                    drawerTab === 'cues'
                      ? theme.colors.border.strong
                      : 'transparent',
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    drawerTab === 'cues'
                      ? theme.colors.text.primary
                      : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight:
                    drawerTab === 'cues'
                      ? theme.font.weight.bold
                      : theme.font.weight.semibold,
                  fontVariant: ['tabular-nums'],
                }}
              >
                全部对白 ({cues.length})
              </Text>
            </AppPressable>

            <AppPressable
              onPress={() => setDrawerTab('expressions')}
              accessibilityRole="tab"
              accessibilityLabel={`核心表达，共 ${keyExpressions.length} 条${expressionsLocked ? '，第 3 遍解锁' : ''}`}
              accessibilityState={{ selected: drawerTab === 'expressions' }}
              style={[
                styles.segBtn,
                {
                  backgroundColor:
                    drawerTab === 'expressions'
                      ? theme.colors.surface.elevated
                      : 'transparent',
                  borderColor:
                    drawerTab === 'expressions'
                      ? theme.colors.border.strong
                      : 'transparent',
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              {expressionsLocked ? (
                <Ionicons
                  name="lock-closed"
                  size={13}
                  color={theme.colors.text.secondary}
                />
              ) : null}
              <Text
                style={{
                  color:
                    drawerTab === 'expressions'
                      ? theme.colors.text.primary
                      : theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  fontWeight:
                    drawerTab === 'expressions'
                      ? theme.font.weight.bold
                      : theme.font.weight.semibold,
                  fontVariant: ['tabular-nums'],
                }}
              >
                核心表达 ({keyExpressions.length})
              </Text>
            </AppPressable>
          </View>

          {/* Weak-Only Filter (Only shown on Cues Tab) */}
          {drawerTab === 'cues' ? (
            <View style={styles.filterBar}>
              <AppPressable
                onPress={() => setWeakOnly((prev) => !prev)}
                accessibilityLabel={`只看本场景薄弱句，共 ${sceneWeakCount} 句`}
                accessibilityState={{ selected: weakOnly }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: weakOnly
                      ? theme.colors.primary.bg
                      : theme.colors.surface.raised,
                    borderColor: weakOnly
                      ? theme.colors.primary.border
                      : theme.colors.border.default,
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                <Ionicons
                  name={weakOnly ? 'bookmark' : 'bookmark-outline'}
                  size={15}
                  color={
                    weakOnly
                      ? theme.colors.text.onPrimary
                      : theme.colors.primary.bg
                  }
                />
                <Text
                  style={{
                    color: weakOnly
                      ? theme.colors.text.onPrimary
                      : theme.colors.text.primary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  只看本场景薄弱句（{sceneWeakCount}）
                </Text>
              </AppPressable>
            </View>
          ) : null}
        </View>
      }
    >
      {drawerTab === 'expressions' ? (
        expressionsLocked ? (
          /* 第 1-2 遍严格锁定防剧透：绝不泄露 phrase / meaning / workplaceExample */
          <View
            style={[
              styles.lockCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.xl,
              },
            ]}
          >
            <View
              style={[
                styles.lockCircle,
                {
                  backgroundColor: theme.colors.primary.softBg,
                  borderRadius: theme.radius.full,
                },
              ]}
            >
              <Ionicons
                name="lock-closed"
                size={26}
                color={theme.colors.primary.bg}
              />
            </View>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.md,
                fontWeight: theme.font.weight.extrabold,
                textAlign: 'center',
                marginTop: 12,
              }}
            >
              第 3 遍英字攻坚起解锁核心表达
            </Text>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
                lineHeight: 20,
                textAlign: 'center',
                marginTop: 8,
              }}
            >
              当前为第 {nextWatch} 遍，请先专注盲听与剧情校对，避免提前剧透台词短语。完成第 2 遍后自动解锁；若已看过可在「我的 → 媒资与校准」调整遍数。
            </Text>
          </View>
        ) : keyExpressions.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons
              name="sparkles-outline"
              size={32}
              color={theme.colors.text.secondary}
            />
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                textAlign: 'center',
                marginTop: theme.space[3],
                lineHeight: 20,
              }}
            >
              本场景暂无 AI 提炼的核心表达。通过局域网服务开启 AI 增强切片可自动生成重点短语与职场例句。
            </Text>
          </View>
        ) : (
          <FlatList
            data={keyExpressions}
            keyExtractor={(item, idx) => `${item.phrase}-${idx}`}
            contentContainerStyle={{
              padding: theme.space[4],
              gap: theme.space[3],
              paddingBottom: theme.space[6],
            }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => (
              <View
                style={[
                  styles.exprCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                    padding: 14,
                  },
                ]}
              >
                <View style={styles.exprTopRow}>
                  <View
                    style={[
                      styles.exprIndexBadge,
                      {
                        backgroundColor: theme.colors.primary.softBg,
                        borderRadius: theme.radius.sm,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.colors.primary.bg,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.bold,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      #{index + 1}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: theme.colors.primary.bg,
                      fontSize: theme.font.size.md,
                      fontWeight: theme.font.weight.extrabold,
                      flex: 1,
                    }}
                  >
                    {item.phrase}
                  </Text>
                </View>

                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.sm,
                    fontWeight: theme.font.weight.semibold,
                    lineHeight: 21,
                    marginTop: 8,
                  }}
                >
                  {item.meaning}
                </Text>

                {item.workplaceExample ? (
                  <View
                    style={[
                      styles.exampleBlock,
                      {
                        backgroundColor: theme.colors.surface.elevated,
                        borderLeftColor: theme.colors.success.solidBg,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <View style={styles.exampleLabelRow}>
                      <Ionicons
                        name="briefcase-outline"
                        size={13}
                        color={theme.colors.success.fg}
                      />
                      <Text
                        style={{
                          color: theme.colors.success.fg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        实用改写例句
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        lineHeight: 20,
                        marginTop: 4,
                      }}
                    >
                      {item.workplaceExample}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          />
        )
      ) : filteredData.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons
            name="sparkles-outline"
            size={32}
            color={theme.colors.text.secondary}
          />
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.sm,
              textAlign: 'center',
              marginTop: theme.space[3],
              lineHeight: 20,
            }}
          >
            {weakOnly
              ? '本场景暂无已收录薄弱句。第 3 遍起可点右侧书签收藏，第 4 遍起偷看将自动收录。'
              : '本场景暂无对白字幕。'}
          </Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={filteredData}
          keyExtractor={(item) => String(item.cue.id)}
          showsVerticalScrollIndicator={false}
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            listRef.current?.scrollToOffset({
              offset: Math.max(0, index * Math.max(56, averageItemLength)),
              animated: false,
            });
          }}
          renderItem={({ item }) => {
            const { cue, localIdx } = item;
            const isCurrent = localIdx === activeLocalIdx;
            const isWeak = weakCueIds.has(cue.id);
            const isPeeked = sessionPeekedIds.has(cue.id);
            const isLyric = Boolean(cue.isLyric);

            return (
              <View
                style={[
                  styles.row,
                  {
                    borderBottomColor: theme.colors.border.subtle,
                    backgroundColor: isCurrent
                      ? theme.colors.primary.softBg
                      : 'transparent',
                  },
                ]}
              >
                {isCurrent ? (
                  <View
                    style={[
                      styles.activeBar,
                      { backgroundColor: theme.colors.primary.bg },
                    ]}
                  />
                ) : null}

                <AppPressable
                  onPress={() => {
                    onSelectCue(cue, localIdx);
                    onClose();
                  }}
                  accessibilityLabel={`跳到第 ${localIdx + 1} 句 ${formatMs(cue.startMs)}${isLyric ? '，歌词' : ''}`}
                  style={styles.rowMain}
                >
                  <Text
                    style={{
                      color: isCurrent
                        ? theme.colors.primary.bg
                        : theme.colors.text.secondary,
                      fontSize: theme.font.size.xs,
                      fontWeight: theme.font.weight.semibold,
                      fontVariant: ['tabular-nums'],
                      width: 44,
                      marginTop: 2,
                    }}
                  >
                    {formatMs(cue.startMs)}
                  </Text>

                  <View style={styles.textCol}>
                    {isLyric ? (
                      <View style={styles.lyricHeaderRow}>
                        <Ionicons
                          name="musical-notes-outline"
                          size={14}
                          color={theme.colors.text.muted}
                        />
                        <View
                          style={[
                            styles.lyricPill,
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

                    {subtitleMode === 'none' ? (
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.sm,
                          lineHeight: 20,
                          fontStyle: isLyric ? 'italic' : 'normal',
                        }}
                      >
                        [{displayWatchLabel}
                        {isLyric ? '歌词' : '盲听句'} #{localIdx + 1}]
                        点此跳至该句音频
                      </Text>
                    ) : (
                      <>
                        {(subtitleMode === 'en' ||
                          subtitleMode === 'bilingual') && (
                          <Text
                            style={{
                              color: isLyric
                                ? theme.colors.text.secondary
                                : theme.colors.text.primary,
                              fontSize: theme.font.size.sm,
                              fontWeight: isLyric
                                ? theme.font.weight.medium
                                : theme.font.weight.semibold,
                              fontStyle: isLyric ? 'italic' : 'normal',
                              lineHeight: 20,
                            }}
                          >
                            {cue.en}
                          </Text>
                        )}
                        {(subtitleMode === 'zh' ||
                          subtitleMode === 'bilingual') &&
                          cue.zh && (
                            <Text
                              style={{
                                color: theme.colors.text.secondary,
                                fontSize: theme.font.size.xs,
                                fontStyle: isLyric ? 'italic' : 'normal',
                                lineHeight: 18,
                                marginTop: 2,
                              }}
                            >
                              {cue.zh}
                            </Text>
                          )}
                      </>
                    )}
                  </View>
                </AppPressable>

                <View style={styles.trailingIcons}>
                  {isPeeked ? (
                    <Ionicons
                      name="eye"
                      size={16}
                      color={theme.colors.primary.bg}
                    />
                  ) : null}
                  {canManualBookmark ? (
                    <AppPressable
                      onPress={() => onToggleWeakCue(cue)}
                      accessibilityLabel={
                        isWeak ? '取消收藏该薄弱句' : '手动收藏该句到薄弱句本'
                      }
                      style={styles.bookmarkBtn}
                    >
                      <Ionicons
                        name={isWeak ? 'bookmark' : 'bookmark-outline'}
                        size={18}
                        color={
                          isWeak
                            ? theme.colors.primary.bg
                            : theme.colors.text.secondary
                        }
                      />
                    </AppPressable>
                  ) : isWeak ? (
                    <Ionicons
                      name="bookmark"
                      size={16}
                      color={theme.colors.primary.bg}
                    />
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  lockCard: {
    marginHorizontal: 20,
    marginTop: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  lockCircle: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exprCard: {
    borderWidth: 1,
  },
  exprTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  exprIndexBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  exampleBlock: {
    marginTop: 10,
    padding: 10,
    borderLeftWidth: 3,
  },
  exampleLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingLeft: 20,
    paddingRight: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    position: 'relative',
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 4,
    bottom: 4,
    width: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  lyricHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  lyricPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  trailingIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 6,
  },
  bookmarkBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
