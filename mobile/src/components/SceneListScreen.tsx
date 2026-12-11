import React, { useMemo } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type {
  LastSessionState,
  MediaSourceConfig,
  Movie100LSData,
  MovieScene,
  PlayerMode,
  SceneProgressSnapshot,
} from '../types/ls100';
import {
  computeOverallProgress,
  formatMs,
  getStageByCompleted,
} from '../utils/ls100Rules';
import { useTheme } from '../theme';
import { AppPressable, StatusBanner } from './ui';
import { ScenePager } from './ScenePager';

export interface SceneListScreenProps {
  movie: Movie100LSData;
  sceneWatches: Record<string, number>;
  sceneProgress: Record<string, SceneProgressSnapshot>;
  lastSession: LastSessionState | null;
  mediaConfig: MediaSourceConfig;
  mediaWarning?: string | null;
  onDismissMediaWarning?: () => void;
  onSelectScene: (scene: MovieScene, mode: PlayerMode) => void;
  onOpenSetup: () => void;
}

export function SceneListScreen({
  movie,
  sceneWatches,
  sceneProgress,
  lastSession,
  mediaConfig,
  mediaWarning,
  onDismissMediaWarning,
  onSelectScene,
  onOpenSetup,
}: SceneListScreenProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isTablet = width >= theme.breakpoint.md;

  const { avgWatch, overallPct } = useMemo(() => {
    const totalCompleted = movie.scenes.reduce(
      (sum, s) => sum + (sceneWatches[s.id] ?? 0),
      0
    );
    return computeOverallProgress(movie.scenes.length, totalCompleted);
  }, [movie.scenes, sceneWatches]);

  const hasMedia = Boolean(
    mediaConfig.videoUri ||
      mediaConfig.lanVideoUrl ||
      mediaConfig.audioUri ||
      mediaConfig.lanAudioUrl
  );

  const resumeScene = useMemo<MovieScene | null>(() => {
    if (movie.scenes.length === 0) return null;
    if (lastSession) {
      const matched = movie.scenes.find((s) => s.id === lastSession.sceneId);
      if (matched) return matched;
    }
    const firstActive = movie.scenes.find((s) => {
      const p = sceneProgress[s.id];
      return Boolean(p && (p.positionMs > 0 || p.coveragePct > 0));
    });
    if (firstActive) return firstActive;
    const firstIncomplete = movie.scenes.find(
      (s) => (sceneWatches[s.id] ?? 0) < 100
    );
    return firstIncomplete ?? movie.scenes[0];
  }, [lastSession, movie.scenes, sceneProgress, sceneWatches]);

  const resumeCompleted = resumeScene ? (sceneWatches[resumeScene.id] ?? 0) : 0;
  const resumeStage = getStageByCompleted(resumeCompleted);
  const resumeProgress = resumeScene ? sceneProgress[resumeScene.id] : undefined;
  const hasResumePoint = Boolean(
    resumeProgress &&
      (resumeProgress.positionMs > 0 || resumeProgress.coveragePct > 0)
  );
  const resumeAbsMs =
    resumeScene && resumeProgress
      ? Math.min(
          resumeScene.endMs,
          resumeScene.startMs + Math.max(0, resumeProgress.positionMs)
        )
      : resumeScene?.startMs ?? 0;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.surface.canvas }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: theme.space[6] },
          isTablet && styles.tabletContainer,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header & Progress Summary */}
        <View style={styles.headerSection}>
          <Text
            style={{
              color: theme.colors.primary.bg,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.bold,
              letterSpacing: 0.4,
            }}
          >
            100LS 电影精听跟读
          </Text>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.hero,
              fontWeight: theme.font.weight.extrabold,
              marginTop: theme.space[1],
            }}
            numberOfLines={2}
          >
            {movie.title} · {movie.titleEn}
          </Text>

          <View
            style={[
              styles.progressPanel,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: theme.space[3],
                marginTop: theme.space[3],
              },
            ]}
          >
            <View style={styles.progressRow}>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                }}
              >
                {movie.totalScenes} 个场景 · {movie.totalCues} 句对白
              </Text>
              <Text
                style={{
                  color: theme.colors.primary.bg,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                  fontVariant: ['tabular-nums'],
                }}
              >
                均 {avgWatch} / 100 遍 ({overallPct}%)
              </Text>
            </View>

            <View
              style={[
                styles.progressTrack,
                {
                  backgroundColor: theme.colors.overlay.trackBg,
                  borderRadius: theme.radius.full,
                },
              ]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${overallPct > 0 ? Math.max(2, overallPct) : 0}%`,
                    backgroundColor: theme.colors.primary.bg,
                    borderRadius: theme.radius.full,
                  },
                ]}
              />
            </View>

            {!hasMedia ? (
              <StatusBanner
                tone="warning"
                icon="information-circle-outline"
                message="尚未导入本地 MP4/M4A 或局域网流，演示模式不计入真实遍数。"
                actionLabel="去配置"
                onAction={onOpenSetup}
                style={{ marginTop: theme.space[3] }}
              />
            ) : null}

            {mediaWarning ? (
              <StatusBanner
                tone="error"
                icon="warning-outline"
                message={mediaWarning}
                actionLabel="重新导入"
                onAction={onOpenSetup}
                dismissible={Boolean(onDismissMediaWarning)}
                onDismiss={onDismissMediaWarning}
                style={{ marginTop: theme.space[2] }}
              />
            ) : null}
          </View>
        </View>

        {/* Resume Hero Card */}
        {resumeScene ? (
          <View
            style={[
              styles.heroCard,
              theme.shadow.md,
              {
                backgroundColor: theme.colors.primary.bg,
                borderRadius: theme.radius.xl,
                marginHorizontal: theme.space[4],
                marginTop: theme.space[4],
                padding: theme.space[4],
              },
            ]}
          >
            <View style={styles.heroTopRow}>
              <Ionicons
                name="play"
                size={14}
                color={theme.colors.text.onPrimary}
              />
              <Text
                style={{
                  color: theme.colors.text.onPrimary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.extrabold,
                }}
              >
                继续学习
              </Text>
            </View>

            <Text
              style={{
                color: theme.colors.text.onPrimary,
                fontSize: theme.font.size.hero,
                fontWeight: theme.font.weight.extrabold,
                marginTop: theme.space[1],
              }}
              numberOfLines={1}
            >
              Scene {resumeScene.index} ·{' '}
              {resumeStage.isMastered ? '已达成 100 遍' : resumeStage.title}
            </Text>

            <Text
              style={{
                color: theme.colors.text.onPrimary,
                opacity: 0.85,
                fontSize: theme.font.size.sm,
                fontWeight: theme.font.weight.semibold,
                fontVariant: ['tabular-nums'],
                marginTop: theme.space[1],
              }}
              numberOfLines={2}
            >
              {hasResumePoint && resumeProgress
                ? `上次看到 ${formatMs(resumeAbsMs)} / ${formatMs(resumeScene.endMs)} · 本遍覆盖 ${resumeProgress.coveragePct}%`
                : `已刷 ${resumeCompleted}/100 遍 · ${resumeScene.summary || '点击开始本遍听读'}`}
            </Text>

            <View style={[styles.heroActions, { marginTop: theme.space[3] }]}>
              <AppPressable
                onPress={() => onSelectScene(resumeScene, 'video')}
                accessibilityLabel={`视频续播 Scene ${resumeScene.index}`}
                style={[
                  styles.heroPrimaryBtn,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Ionicons
                  name="videocam"
                  size={18}
                  color={theme.colors.primary.bg}
                />
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.sm,
                    fontWeight: theme.font.weight.bold,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  视频续播
                </Text>
              </AppPressable>

              <AppPressable
                onPress={() => onSelectScene(resumeScene, 'audio')}
                accessibilityLabel={`通勤音频续播 Scene ${resumeScene.index}`}
                style={[
                  styles.heroSecondaryBtn,
                  {
                    backgroundColor: theme.colors.overlay.pressDark,
                    borderColor: theme.colors.border.onPrimary,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Ionicons
                  name="headset"
                  size={18}
                  color={theme.colors.text.onPrimary}
                />
                <Text
                  style={{
                    color: theme.colors.text.onPrimary,
                    fontSize: theme.font.size.sm,
                    fontWeight: theme.font.weight.bold,
                  }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  通勤音频
                </Text>
              </AppPressable>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.emptySceneBox,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                marginHorizontal: theme.space[4],
                marginTop: theme.space[4],
                padding: theme.space[5],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                textAlign: 'center',
              }}
            >
              当前影片暂无可学习场景。
            </Text>
          </View>
        )}

        {/* Scene Picker Section */}
        {movie.scenes.length > 0 && resumeScene ? (
          <View style={{ marginTop: theme.space[5] }}>
            <View style={styles.pickerHeader}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.lg,
                  fontWeight: theme.font.weight.extrabold,
                }}
              >
                选择场景
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                }}
              >
                点数字进入 · 左右滑动
              </Text>
            </View>

            <View
              style={[
                styles.focusedLine,
                {
                  backgroundColor: theme.colors.surface.raised,
                  borderColor: theme.colors.border.default,
                  borderRadius: theme.radius.md,
                  marginHorizontal: theme.space[4],
                  marginTop: theme.space[2],
                  paddingHorizontal: theme.space[3],
                  paddingVertical: 10,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.semibold,
                  fontVariant: ['tabular-nums'],
                }}
                numberOfLines={2}
              >
                Scene {resumeScene.index} · {formatMs(resumeScene.startMs)}-
                {formatMs(resumeScene.endMs)} · {resumeScene.cueCount}句 · 已刷{' '}
                {resumeCompleted}/100
                {hasResumePoint ? ` · 上次 ${formatMs(resumeAbsMs)}` : ''}
              </Text>
            </View>

            <View style={{ marginTop: theme.space[3] }}>
              <ScenePager
                scenes={movie.scenes}
                resumeSceneId={resumeScene.id}
                sceneWatches={sceneWatches}
                sceneProgress={sceneProgress}
                onSelectScene={(scene) => onSelectScene(scene, 'video')}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  tabletContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  headerSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  progressPanel: {
    borderWidth: 1,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  progressTrack: {
    height: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  heroCard: {},
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroActions: {
    flexDirection: 'row',
    gap: 8,
  },
  heroPrimaryBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  heroSecondaryBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1.5,
  },
  emptySceneBox: {
    borderWidth: 1,
  },
  pickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  focusedLine: {
    borderWidth: 1,
  },
});
