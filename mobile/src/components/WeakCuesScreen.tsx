import React, { useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { WeakSentenceRecord } from '../types/ls100';
import { useTheme } from '../theme';
import { AppPressable } from './ui';
import { WeakCueCard } from './WeakCueCard';

export interface WeakCuesScreenProps {
  activeFilmTitle: string | null;
  weakSentences: WeakSentenceRecord[];
  onJumpToWeak: (record: WeakSentenceRecord) => void;
  onRemoveWeak: (weakId: number) => void;
  onGoHome: () => void;
}

export function WeakCuesScreen({
  activeFilmTitle,
  weakSentences,
  onJumpToWeak,
  onRemoveWeak,
  onGoHome,
}: WeakCuesScreenProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isTablet = width >= theme.breakpoint.md;
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.surface.canvas }]}
      edges={['top']}
    >
      <View style={[styles.inner, isTablet && styles.tabletContainer]}>
        <View
          style={[
            styles.header,
            {
              paddingHorizontal: theme.space[4],
              paddingTop: theme.space[3],
              paddingBottom: theme.space[3],
              borderBottomColor: theme.colors.border.subtle,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.hero,
              fontWeight: theme.font.weight.extrabold,
              fontVariant: ['tabular-nums'],
            }}
          >
            {activeFilmTitle
              ? `盲听薄弱句本 (${weakSentences.length})`
              : '盲听薄弱句本'}
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.sm,
              marginTop: theme.space[1],
            }}
            numberOfLines={2}
          >
            {!activeFilmTitle
              ? '还没有导入影片'
              : weakSentences.length > 0
                ? `${activeFilmTitle} · 点击句子直达单句循环复读`
                : `${activeFilmTitle} · 第 3 遍可手动收藏，第 4 遍起偷看自动收录`}
          </Text>
        </View>

        {!activeFilmTitle ? (
          <View style={styles.empty}>
            <Ionicons
              name="bookmark-outline"
              size={36}
              color={theme.colors.text.secondary}
            />
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                lineHeight: 21,
                textAlign: 'center',
                marginTop: theme.space[3],
              }}
            >
              请先在首页或影片库载入一部影片，听不清收藏的句子会按影片收录在这里。
            </Text>
            <AppPressable
              onPress={onGoHome}
              accessibilityLabel="去首页载入影片"
              style={[
                styles.emptyActionBtn,
                {
                  backgroundColor: theme.colors.primary.bg,
                  borderRadius: theme.radius.lg,
                  marginTop: theme.space[4],
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.onPrimary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                去首页载入
              </Text>
            </AppPressable>
          </View>
        ) : weakSentences.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons
              name="sparkles-outline"
              size={36}
              color={theme.colors.text.secondary}
            />
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                lineHeight: 21,
                textAlign: 'center',
                marginTop: theme.space[3],
              }}
            >
              暂无薄弱句。第 3 遍英字攻坚可点书签收藏难句，第 4 遍起盲听偷看将自动收录。
            </Text>
          </View>
        ) : (
          <FlatList
            data={weakSentences}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={{
              padding: theme.space[4],
              gap: theme.space[3],
              paddingBottom: theme.space[6],
            }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <WeakCueCard
                item={item}
                confirming={confirmingId === item.id}
                onJump={onJumpToWeak}
                onRequestRemove={setConfirmingId}
                onCancelRemove={() => setConfirmingId(null)}
                onConfirmRemove={(id) => {
                  setConfirmingId(null);
                  onRemoveWeak(id);
                }}
              />
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
  tabletContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  header: {
    borderBottomWidth: 1,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  emptyActionBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
