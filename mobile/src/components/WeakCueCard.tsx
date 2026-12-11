import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { WeakSentenceRecord } from '../types/ls100';
import { formatMs } from '../utils/ls100Rules';
import { useTheme } from '../theme';
import { AppPressable } from './ui';

export interface WeakCueCardProps {
  item: WeakSentenceRecord;
  confirming: boolean;
  onJump: (record: WeakSentenceRecord) => void;
  onRequestRemove: (id: number) => void;
  onCancelRemove: () => void;
  onConfirmRemove: (id: number) => void;
}

export const WeakCueCard = React.memo(function WeakCueCard({
  item,
  confirming,
  onJump,
  onRequestRemove,
  onCancelRemove,
  onConfirmRemove,
}: WeakCueCardProps) {
  const theme = useTheme();
  const displayEn =
    item.en.trim() || `[Scene ${item.sceneNo} · 盲听句 #${item.sentenceNo}]`;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface.raised,
          borderColor: theme.colors.border.default,
          borderRadius: theme.radius.lg,
          padding: 14,
        },
      ]}
    >
      <View style={styles.mainRow}>
        <AppPressable
          onPress={() => onJump(item)}
          accessibilityLabel={`跳播复读 Scene ${item.sceneNo} ${formatMs(item.absTimeMs)}`}
          style={styles.bodyPressable}
        >
          <View style={styles.topMeta}>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
                fontVariant: ['tabular-nums'],
                flex: 1,
              }}
              numberOfLines={1}
            >
              Scene {item.sceneNo} · {formatMs(item.absTimeMs)}
            </Text>

            <View
              style={[
                styles.countPill,
                {
                  backgroundColor: theme.colors.primary.softBg,
                  borderColor: theme.colors.primary.softBorder,
                  borderRadius: theme.radius.full,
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
                {item.peekCount > 0 ? `偷看 ${item.peekCount} 次` : '手动收藏'}
              </Text>
            </View>
          </View>

          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.md,
              fontWeight: theme.font.weight.semibold,
              lineHeight: 22,
              marginTop: 6,
            }}
          >
            {displayEn}
          </Text>

          {item.zh ? (
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                lineHeight: 20,
                marginTop: 4,
              }}
            >
              {item.zh}
            </Text>
          ) : null}

          <View style={styles.hintRow}>
            <Ionicons
              name="repeat"
              size={14}
              color={theme.colors.primary.bg}
            />
            <Text
              style={{
                color: theme.colors.primary.bg,
                fontSize: theme.font.size.xs,
                fontWeight: theme.font.weight.semibold,
                flex: 1,
              }}
              numberOfLines={1}
            >
              点击直达单句循环复读（复习不加偷看次数）
            </Text>
          </View>
        </AppPressable>

        {!confirming ? (
          <AppPressable
            onPress={() => onRequestRemove(item.id)}
            accessibilityLabel={`移除 Scene ${item.sceneNo} 第 ${item.sentenceNo} 句`}
            style={[
              styles.removeBtn,
              {
                backgroundColor: theme.colors.surface.elevated,
                borderRadius: theme.radius.md,
              },
            ]}
          >
            <Ionicons
              name="trash-outline"
              size={18}
              color={theme.colors.text.secondary}
            />
          </AppPressable>
        ) : null}
      </View>

      {/* 两行式行内二次确认（375px 小屏防挤压，双按钮均 >= 44pt） */}
      {confirming ? (
        <View
          style={[
            styles.confirmBox,
            {
              borderTopColor: theme.colors.border.subtle,
              marginTop: theme.space[3],
              paddingTop: theme.space[3],
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              lineHeight: 18,
            }}
          >
            确认已攻克并从薄弱句本移除？
          </Text>
          <View style={styles.confirmBtnRow}>
            <AppPressable
              onPress={onCancelRemove}
              accessibilityLabel="取消移除"
              style={[
                styles.confirmBtn,
                {
                  backgroundColor: theme.colors.surface.elevated,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.semibold,
                }}
              >
                取消
              </Text>
            </AppPressable>
            <AppPressable
              onPress={() => onConfirmRemove(item.id)}
              accessibilityLabel="确认已攻克并移除"
              style={[
                styles.confirmBtn,
                {
                  backgroundColor: theme.colors.error.solidBg,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.error.solidFg,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                已攻克移除
              </Text>
            </AppPressable>
          </View>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bodyPressable: {
    flex: 1,
    minWidth: 0,
  },
  topMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  countPill: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  removeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBox: {
    borderTopWidth: 1,
    gap: 10,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  confirmBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
