import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius, semanticColors } from '../../src/theme/theme';
import { listMovies, type MovieRecord } from '../../src/storage/movieStore';
import { loadPersistedState } from '../../src/storage/progressStore';
import { formatMs } from '../../src/utils/ls100Rules';
import type { WeakCueRecord } from '../../src/types/ls100';

/**
 * 薄弱句整页（PRD §2）：独立整页 + 按影片隔离（v2 结构按 movieId 过滤；v1 数据单一影片）。
 * G7 test-id: layout `weak--{block}`；组件层 `weak-list--{state}` / `weak-item--{cueId}`。
 */
export default function WeakScreen() {
  const [state, setState] = useState<'loading' | 'error' | 'empty' | 'normal'>('loading');
  const [groups, setGroups] = useState<{ movie: MovieRecord; cues: WeakCueRecord[] }[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const [movies, persisted] = await Promise.all([listMovies(), loadPersistedState()]);
        if (movies.length === 0) {
          setState('empty');
          return;
        }
        // Per-movie isolation: keep only cues whose scene belongs to that movie's content.
        const next = movies.map((movie) => {
          const sceneIds = new Set(movie.content.scenes.map((s) => s.id));
          const cues = Object.values(persisted.weakCues).filter(
            (c: WeakCueRecord) => sceneIds.has(c.sceneId),
          );
          return { movie, cues };
        });
        setGroups(next);
        setState(next.every((g) => g.cues.length === 0) ? 'empty' : 'normal');
      } catch {
        setState('error');
      }
    })();
  }, []);

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <ScrollView testID="weak--root" contentContainerStyle={{ padding: space(4) }}>
        <Text style={{ fontSize: textSize('xl') }}>薄弱句</Text>

        {state === 'loading' && (
          <View testID="weak-list--loading" style={cardStyle()}>
            <Text style={{ fontSize: textSize('sm') }}>加载中…</Text>
          </View>
        )}

        {state === 'error' && (
          <View testID="weak-list--error" style={cardStyle()}>
            <Text style={{ fontSize: textSize('sm'), color: semanticColors('error').fg }}>加载失败，重试</Text>
          </View>
        )}

        {state === 'empty' && (
          <View testID="weak-list--empty" style={cardStyle()}>
            <Text style={{ fontSize: textSize('sm') }}>还没有薄弱句，播放时点“偷看字幕”会记入这里</Text>
          </View>
        )}

        {state === 'normal' &&
          groups.map((g) =>
            g.cues.length === 0 ? null : (
              <View key={g.movie.movieId} testID={`weak-group--${g.movie.movieId}`} style={{ marginTop: space(3) }}>
                <Text style={{ fontSize: textSize('sm') }}>{g.movie.title}</Text>
                {g.cues
                  .slice()
                  .sort((a, b) => b.peekCount - a.peekCount)
                  .map((c) => (
                    <View key={c.cueId} testID={`weak-item--${c.cueId}`} style={{ marginTop: space(2) }}>
                      <View style={cardStyle()}>
                        <Text style={{ fontSize: textSize('sm') }}>{c.en}</Text>
                        {c.zh ? (
                          <Text style={{ fontSize: textSize('xs'), marginTop: space(1), color: semanticColors('neutral').fg }}>
                            {c.zh}
                          </Text>
                        ) : null}
                        <Text style={{ fontSize: textSize('xs'), marginTop: space(1), color: semanticColors('neutral').fg }}>
                          {c.sceneTitle} · {formatMs(c.startMs)} · 偷看 {c.peekCount} 次
                        </Text>
                      </View>
                    </View>
                  ))}
              </View>
            ),
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const cardStyle = (): import('react-native').ViewStyle => ({
  padding: space(3),
  borderRadius: radius('md'),
  backgroundColor: surfaceStyle('raised').backgroundColor,
});
