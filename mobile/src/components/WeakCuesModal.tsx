import React, { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { WeakSentenceRecord } from '../types/ls100';
import { useTheme } from '../theme';
import { BottomSheetModal } from './ui';
import { WeakCueCard } from './WeakCueCard';

export interface WeakCuesModalProps {
  visible: boolean;
  filmTitle: string;
  weakSentences: WeakSentenceRecord[];
  onClose: () => void;
  onJumpToWeak: (record: WeakSentenceRecord) => void;
  onRemoveWeak: (weakId: number) => void;
}

export function WeakCuesModal({
  visible,
  filmTitle,
  weakSentences,
  onClose,
  onJumpToWeak,
  onRemoveWeak,
}: WeakCuesModalProps) {
  const theme = useTheme();
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  return (
    <BottomSheetModal
      visible={visible}
      title={`盲听薄弱句本 (${weakSentences.length})`}
      subtitle={`${filmTitle} · 点击句子直达单句循环复读`}
      onClose={() => {
        setConfirmingId(null);
        onClose();
      }}
      maxHeightRatio={0.86}
      scrollable={false}
    >
      {weakSentences.length === 0 ? (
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
              textAlign: 'center',
              marginTop: theme.space[3],
              lineHeight: 20,
            }}
          >
            暂无薄弱句。第 3 遍起可点书签手动收藏，第 4 遍起盲听偷看将自动收录。
          </Text>
        </View>
      ) : (
        <FlatList
          data={weakSentences}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{
            padding: theme.space[4],
            gap: theme.space[3],
          }}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <WeakCueCard
              item={item}
              confirming={confirmingId === item.id}
              onJump={(record) => {
                setConfirmingId(null);
                onClose();
                onJumpToWeak(record);
              }}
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
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
});
