import React from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { WeakCueRecord } from '../types/ls100';
import { formatMs } from '../utils/ls100Rules';

interface WeakCuesModalProps {
  visible: boolean;
  weakCues: WeakCueRecord[];
  onClose: () => void;
  onJumpToCue: (record: WeakCueRecord) => void;
  onRemoveCue: (cueId: number) => void;
}

export function WeakCuesModal({
  visible,
  weakCues,
  onClose,
  onJumpToCue,
  onRemoveCue,
}: WeakCuesModalProps) {
  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>盲听薄弱句本 ({weakCues.length})</Text>
              <Text style={styles.subtitle}>
                第4遍以后点击“偷看字幕”的句子会自动收录到这里
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color="#9CA3AF" />
            </Pressable>
          </View>

          {weakCues.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="sparkles-outline" size={34} color="#4B5563" />
              <Text style={styles.emptyText}>
                暂无薄弱句。第4遍起盲听遇到听不清的台词，点“偷看”即可收集。
              </Text>
            </View>
          ) : (
            <FlatList
              data={weakCues}
              keyExtractor={(item) => String(item.cueId)}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.card}
                  onPress={() => {
                    onClose();
                    onJumpToCue(item);
                  }}
                >
                  <View style={styles.cardTop}>
                    <Text style={styles.meta}>
                      {item.sceneTitle} · {formatMs(item.startMs)}
                    </Text>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>偷看 {item.peekCount} 次</Text>
                    </View>
                  </View>
                  <Text style={styles.en}>{item.en}</Text>
                  {item.zh ? <Text style={styles.zh}>{item.zh}</Text> : null}
                  <View style={styles.cardActions}>
                    <Text style={styles.jumpHint}>点击跳转复读</Text>
                    <Pressable onPress={() => onRemoveCue(item.cueId)} hitSlop={8}>
                      <Text style={styles.removeText}>已攻克移除</Text>
                    </Pressable>
                  </View>
                </Pressable>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#131722',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '82%',
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: { color: '#F9FAFB', fontSize: 17, fontWeight: '700' },
  subtitle: { color: '#9CA3AF', fontSize: 12, marginTop: 2 },
  list: { padding: 16, gap: 10 },
  card: {
    backgroundColor: '#1B2130',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#2A3244',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  meta: { color: '#9CA3AF', fontSize: 12 },
  badge: {
    backgroundColor: 'rgba(245,158,11,0.18)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { color: '#FBBF24', fontSize: 11, fontWeight: '600' },
  en: { color: '#F9FAFB', fontSize: 15, fontWeight: '600', lineHeight: 21 },
  zh: { color: '#D1D5DB', fontSize: 13, marginTop: 4 },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  jumpHint: { color: '#60A5FA', fontSize: 12 },
  removeText: { color: '#10B981', fontSize: 12, fontWeight: '600' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { color: '#6B7280', textAlign: 'center', marginTop: 12, lineHeight: 20 },
});
