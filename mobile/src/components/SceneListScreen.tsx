import React from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { MediaSourceConfig, Movie100LSData, MovieScene } from '../types/ls100';
import { formatMs, getStageDescription } from '../utils/ls100Rules';
import { stageColor } from '../theme/theme';

interface SceneListScreenProps {
  movie: Movie100LSData;
  sceneWatches: Record<string, number>;
  weakCueCount: number;
  mediaConfig: MediaSourceConfig;
  mediaWarning?: string | null;
  onSelectScene: (scene: MovieScene, mode: 'video' | 'audio') => void;
  onOpenSetup: () => void;
  onOpenWeakCues: () => void;
}

export function SceneListScreen({
  movie,
  sceneWatches,
  weakCueCount,
  mediaConfig,
  mediaWarning,
  onSelectScene,
  onOpenSetup,
  onOpenWeakCues,
}: SceneListScreenProps) {
  const totalCompleted = movie.scenes.reduce(
    (sum, s) => sum + (sceneWatches[s.id] ?? 0),
    0
  );
  const avgWatch = movie.scenes.length
    ? (totalCompleted / movie.scenes.length).toFixed(1)
    : '0.0';
  const overallPct = Math.min(
    100,
    Math.round((totalCompleted / (movie.scenes.length * 100)) * 100)
  );
  const hasMedia = Boolean(
    mediaConfig.videoUri ||
      mediaConfig.lanVideoUrl ||
      mediaConfig.audioUri ||
      mediaConfig.lanAudioUrl
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.kicker}>100LS 电影精听跟读</Text>
            <Text style={styles.movieTitle}>
              {movie.title} · {movie.titleEn}
            </Text>
          </View>
          <View style={styles.heroActions}>
            <Pressable style={styles.iconBtn} onPress={onOpenWeakCues}>
              <Ionicons name="bookmark-outline" size={18} color="#FBBF24" />
              <Text style={styles.iconBtnText}>{weakCueCount}</Text>
            </Pressable>
            <Pressable style={styles.iconBtn} onPress={onOpenSetup}>
              <Ionicons name="folder-open-outline" size={18} color="#F3F4F6" />
              <Text style={styles.iconBtnText}>媒资/校准</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.progressPanel}>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              {movie.totalScenes} 个场景 · {movie.totalCues} 句对白
            </Text>
            <Text style={styles.progressValue}>
              均 {avgWatch} / 100 遍 ({overallPct}%)
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.max(2, overallPct)}%` },
              ]}
            />
          </View>
          {!hasMedia ? (
            <Pressable style={styles.mediaBanner} onPress={onOpenSetup}>
              <Ionicons name="information-circle-outline" size={16} color="#F59E0B" />
              <Text style={styles.mediaBannerText}>
                尚未导入本地 MP4/M4A，点此导入或配置局域网流（当前可先体验字幕定时跟读）
              </Text>
            </Pressable>
          ) : null}
          {mediaWarning ? (
            <Pressable style={styles.warningBanner} onPress={onOpenSetup}>
              <Ionicons name="warning-outline" size={16} color="#FCA5A5" />
              <Text style={styles.warningBannerText}>{mediaWarning}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <FlatList
        data={movie.scenes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => {
          const completed = sceneWatches[item.id] ?? 0;
          const nextWatch = completed + 1;
          const stage = getStageDescription(nextWatch);
          const pct = Math.min(100, completed);

          return (
            <View style={styles.card}>
              <Pressable
                style={styles.cardMain}
                onPress={() => onSelectScene(item, 'video')}
              >
                <View style={styles.cardHeader}>
                  <Text style={styles.sceneTitle}>{item.title}</Text>
                  <View
                    style={[
                      styles.stagePill,
                      { borderColor: stageColor(stage.stageId), backgroundColor: `${stageColor(stage.stageId)}20` },
                    ]}
                  >
                    <Text style={[styles.stageText, { color: stageColor(stage.stageId) }]}>
                      即将第 {nextWatch} 遍
                    </Text>
                  </View>
                </View>

                <Text style={styles.summary} numberOfLines={1}>
                  {item.summary}
                </Text>

                <View style={styles.cardMetaRow}>
                  <Text style={styles.metaText}>
                    {formatMs(item.startMs)} - {formatMs(item.endMs)} · {item.durationSec}s ·{' '}
                    {item.cueCount}句
                  </Text>
                  <Text style={styles.watchText}>已刷 {completed}/100</Text>
                </View>

                <View style={styles.miniTrack}>
                  <View style={[styles.miniFill, { width: `${pct}%` }]} />
                </View>
              </Pressable>

              <View style={styles.cardFooter}>
                <Pressable
                  style={[styles.modeBtn, styles.videoBtn]}
                  onPress={() => onSelectScene(item, 'video')}
                >
                  <Ionicons name="videocam-outline" size={15} color="#111827" />
                  <Text style={styles.videoBtnText}>视频精学</Text>
                </Pressable>
                <Pressable
                  style={[styles.modeBtn, styles.audioBtn]}
                  onPress={() => onSelectScene(item, 'audio')}
                >
                  <Ionicons name="headset-outline" size={15} color="#10B981" />
                  <Text style={styles.audioBtnText}>通勤音频</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0D14' },
  hero: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1A2030',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: { color: '#F59E0B', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  movieTitle: { color: '#F9FAFB', fontSize: 18, fontWeight: '800', marginTop: 2 },
  heroActions: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#171C28',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#273044',
  },
  iconBtnText: { color: '#E5E7EB', fontSize: 12, fontWeight: '600' },
  progressPanel: {
    marginTop: 12,
    backgroundColor: '#131722',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: { color: '#9CA3AF', fontSize: 12 },
  progressValue: { color: '#FBBF24', fontSize: 12, fontWeight: '700' },
  progressTrack: {
    height: 6,
    backgroundColor: '#1F2937',
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#F59E0B', borderRadius: 99 },
  mediaBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: 'rgba(245,158,11,0.1)',
    borderRadius: 8,
    padding: 8,
  },
  mediaBannerText: { color: '#FCD34D', fontSize: 11, flex: 1 },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: 'rgba(239,68,68,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
    borderRadius: 8,
    padding: 8,
  },
  warningBannerText: { color: '#FCA5A5', fontSize: 11, flex: 1 },
  list: { padding: 14, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: '#131722',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#20283A',
    overflow: 'hidden',
  },
  cardMain: { padding: 14 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sceneTitle: { color: '#F9FAFB', fontSize: 15, fontWeight: '700', flex: 1 },
  stagePill: {
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
  },
  stageText: { fontSize: 11, fontWeight: '700' },
  summary: { color: '#9CA3AF', fontSize: 13, marginTop: 6 },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 6,
  },
  metaText: { color: '#6B7280', fontSize: 12 },
  watchText: { color: '#D1D5DB', fontSize: 12, fontWeight: '600' },
  miniTrack: {
    height: 4,
    backgroundColor: '#1F2937',
    borderRadius: 99,
    overflow: 'hidden',
  },
  miniFill: { height: '100%', backgroundColor: '#10B981' },
  cardFooter: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#1E2536',
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  videoBtn: { backgroundColor: '#F59E0B' },
  videoBtnText: { color: '#111827', fontSize: 13, fontWeight: '700' },
  audioBtn: { backgroundColor: '#161C2A' },
  audioBtnText: { color: '#10B981', fontSize: 13, fontWeight: '700' },
});
