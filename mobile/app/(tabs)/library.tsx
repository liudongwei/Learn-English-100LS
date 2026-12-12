import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius, interaction, semanticColors } from '../../src/theme/theme';
import { listMovies, removeMovie, type MovieRecord } from '../../src/storage/movieStore';
import { ImportFlow } from '../../src/components/ImportFlow';

/**
 * 影片库（PRD §2）：切换 / 删除 / 导入，来源标注，删除二次确认（需求 15 文案原文，验收点，不得改写）。
 * G7 test-id: layout `library--{block}`；组件层 `movie-item--{id}` / `delete-confirm--dialog`。
 */
export default function LibraryScreen() {
  const [movies, setMovies] = useState<MovieRecord[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MovieRecord | null>(null);
  const [deleteError, setDeleteError] = useState(false);

  const refresh = async () => {
    setLoadState('loading');
    try {
      const list = await listMovies();
      setMovies(list);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  };

  useEffect(() => {
    // async gap before setState: set-state-in-effect rule requires it (no synchronous setState in effect body)
    void (async () => {
      try {
        const list = await listMovies();
        setMovies(list);
        setLoadState('ready');
      } catch {
        setLoadState('error');
      }
    })();
  }, []);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await removeMovie(deleteTarget.movieId); // cascade: progress + weak cues (requirement 15)
      setMovies((prev) => prev.filter((m) => m.movieId !== deleteTarget.movieId));
      setDeleteTarget(null);
    } catch {
      // Spec section 11: delete failure surfaces inside the dialog with retry (delete-confirm--error).
      setDeleteError(true);
    }
  };

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <ScrollView testID="library--root" contentContainerStyle={{ padding: space(4) }}>
        <Text style={{ fontSize: textSize('xl') }}>影片库</Text>

        {/* 导入入口（决策 v10：导入三步流，L3 onboarding 第一路径） */}
        <Pressable
          testID="library--import-entry"
          style={({ pressed }) => [
            {
              marginTop: space(3),
              padding: space(3),
              borderRadius: radius('md'),
              backgroundColor: surfaceStyle('raised').backgroundColor,
              opacity: pressed ? interaction.activeOpacity : 1,
            },
          ]}>
          <Text style={{ fontSize: textSize('md') }}>导入影片（媒资来源 → 场景数据 → 预览确认，本地）</Text>
        </Pressable>

        {/* 影片列表（来源标注；loading/error 态按规格 §12） */}
        {loadState === 'loading' && (
          <View testID="movie-list--loading" style={{ marginTop: space(3) }}>
            <Text style={{ fontSize: textSize('sm') }}>加载中…</Text>
          </View>
        )}
        {loadState === 'error' && (
          <View testID="movie-list--error" style={{ marginTop: space(3) }}>
            <Text style={{ fontSize: textSize('sm'), color: semanticColors('error').fg }}>加载失败</Text>
            <Pressable testID="movie-list--error-retry" onPress={refresh} style={{ marginTop: space(2) }}>
              <Text style={{ color: semanticColors('neutral').fg }}>重试</Text>
            </Pressable>
          </View>
        )}
        {loadState === 'ready' && movies.length === 0 ? (
          <Text style={{ marginTop: space(3), fontSize: textSize('sm'), color: semanticColors('neutral').fg }}>
            影片库为空，导入第一部开始学习
          </Text>
        ) : null}
        {loadState === 'ready' &&
          movies.map((m) => (
            <View key={m.movieId} testID={`movie-item--${m.movieId}`} style={{ marginTop: space(2) }}>
              <View
                style={{
                  padding: space(3),
                  borderRadius: radius('md'),
                  backgroundColor: surfaceStyle('raised').backgroundColor,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}>
                <View>
                  <Text style={{ fontSize: textSize('md') }}>{m.title}</Text>
                  <Text style={{ fontSize: textSize('xs'), color: semanticColors('neutral').fg }}>
                    {m.titleEn} · {m.content.totalScenes} 幕 · 来源：{m.source === 'bundled' ? '内置' : '本地导入'}
                  </Text>
                </View>
                <Pressable
                  testID={`movie-item--${m.movieId}--delete`}
                  onPress={() => setDeleteTarget(m)}
                  style={{ padding: space(2) }}>
                  <Text style={{ color: semanticColors('error').fg, fontSize: textSize('sm') }}>删除</Text>
                </Pressable>
              </View>
            </View>
          ))
        }
      </ScrollView>

        {/* 导入三步流 */}
        <ImportFlow open={importOpen} onClose={() => setImportOpen(false)} onImported={() => refresh()} />

        {/* 删除二次确认 — 需求 15 原文，验收点，不得改写 */}
        <Modal visible={deleteTarget !== null} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: space(6) }}>
            <View
              testID="delete-confirm--dialog"
              style={{
                width: '100%',
                padding: space(4),
                borderRadius: radius('lg'),
                backgroundColor: surfaceStyle('raised').backgroundColor,
              }}>
              <Text style={{ fontSize: textSize('md') }}>
                删除会同时删除该影片的进度和薄弱句
              </Text>
              {/* 规格 §11：删除失败态 — 弹窗内错误行 + 可重试 */}
              {deleteError && (
                <View testID="delete-confirm--error" style={{ marginTop: space(2) }}>
                  <Text style={{ fontSize: textSize('sm'), color: semanticColors('error').fg }}>删除失败，请重试</Text>
                </View>
              )}
              <View style={{ flexDirection: 'row', marginTop: space(4), justifyContent: 'flex-end' }}>
                <Pressable onPress={() => setDeleteTarget(null)} style={{ marginRight: space(3) }}>
                  <Text style={{ color: semanticColors('neutral').fg }}>取消</Text>
                </Pressable>
                <Pressable onPress={confirmDelete}>
                  <Text style={{ color: semanticColors('error').fg }}>删除</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
  );
}

