import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { FilmSummary } from '../types/ls100';
import type { BackgroundAudioState } from '../utils/audioSession';
import { isRelativeMediaAvailable } from '../storage/mediaAssets';
import { useTheme } from '../theme';
import { AppPressable, StatusBanner } from './ui';

export interface MineScreenProps {
  films: FilmSummary[];
  activeFilm: FilmSummary | null;
  backgroundAudio: BackgroundAudioState;
  backgroundAudioError: string | null;
  clearingLibrary: boolean;
  onRetryBackgroundAudio: () => void;
  onOpenSetup: () => void;
  onOpenBackup: () => void;
  onOpenImport: () => void;
  onClearAllFilms: () => void;
}

export function MineScreen({
  films,
  activeFilm,
  backgroundAudio,
  backgroundAudioError,
  clearingLibrary,
  onRetryBackgroundAudio,
  onOpenSetup,
  onOpenBackup,
  onOpenImport,
  onClearAllFilms,
}: MineScreenProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isTablet = width >= theme.breakpoint.md;
  const [confirmClear, setConfirmClear] = useState(false);

  const totalCompletedPasses = useMemo(
    () => films.reduce((sum, f) => sum + f.completedPasses, 0),
    [films]
  );

  const mediaStatusLabel = useMemo(() => {
    if (!activeFilm) return '先载入一部影片后可用';
    if (activeFilm.mediaSource === 'lan') {
      return activeFilm.lanVideoUrl
        ? `局域网直连 · ${activeFilm.lanVideoUrl}`
        : '局域网模式（尚未填入流地址）';
    }
    const vReady = isRelativeMediaAvailable(activeFilm.localVideoRelPath);
    const aReady = isRelativeMediaAvailable(activeFilm.localAudioRelPath);
    const parts: string[] = [];
    parts.push(
      vReady
        ? `视频: ${activeFilm.localVideoName ?? '本地已就绪'}`
        : '视频: 未关联'
    );
    parts.push(
      aReady
        ? `音频: ${activeFilm.localAudioName ?? '本地已就绪'}`
        : '音频: 跟随视频源'
    );
    return parts.join(' · ');
  }, [activeFilm]);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.surface.canvas }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: theme.space[4], paddingVertical: theme.space[3] },
          isTablet && styles.tabletContainer,
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text
          style={{
            color: theme.colors.text.primary,
            fontSize: theme.font.size.hero,
            fontWeight: theme.font.weight.extrabold,
          }}
        >
          我的
        </Text>
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontSize: theme.font.size.sm,
            marginTop: theme.space[1],
            marginBottom: theme.space[4],
          }}
          numberOfLines={1}
        >
          {activeFilm ? `当前学习：${activeFilm.title}` : '还没有导入影片'}
        </Text>

        {/* 2x2 Dynamic Stats Grid */}
        <View style={styles.statsGrid}>
          <View
            style={[
              styles.statCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: theme.space[4],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
              }}
            >
              影片库影片数
            </Text>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size['2xl'],
                fontWeight: theme.font.weight.extrabold,
                fontVariant: ['tabular-nums'],
                marginTop: theme.space[1],
              }}
            >
              {films.length}
            </Text>
            <Text
              style={{
                color: theme.colors.text.muted,
                fontSize: theme.font.size.xs,
                marginTop: 2,
              }}
              numberOfLines={1}
            >
              {activeFilm ? activeFilm.title : '暂无影片'}
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: theme.space[4],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
              }}
            >
              总完成遍数
            </Text>
            <Text
              style={{
                color: theme.colors.primary.bg,
                fontSize: theme.font.size['2xl'],
                fontWeight: theme.font.weight.extrabold,
                fontVariant: ['tabular-nums'],
                marginTop: theme.space[1],
              }}
            >
              {totalCompletedPasses}
            </Text>
            <Text
              style={{
                color: theme.colors.text.muted,
                fontSize: theme.font.size.xs,
                fontVariant: ['tabular-nums'],
                marginTop: 2,
              }}
              numberOfLines={1}
            >
              {activeFilm ? `当前片均 ${activeFilm.avgWatch}/100 遍` : '—'}
            </Text>
            <View
              style={[
                styles.miniTrack,
                {
                  backgroundColor: theme.colors.overlay.trackBg,
                  borderRadius: theme.radius.full,
                  marginTop: theme.space[2],
                },
              ]}
            >
              <View
                style={[
                  styles.miniFill,
                  {
                    width: `${activeFilm ? activeFilm.overallPct : 0}%`,
                    backgroundColor: theme.colors.primary.bg,
                    borderRadius: theme.radius.full,
                  },
                ]}
              />
            </View>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: theme.space[4],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
              }}
            >
              薄弱句数
            </Text>
            <Text
              style={{
                color: theme.colors.success.fg,
                fontSize: theme.font.size['2xl'],
                fontWeight: theme.font.weight.extrabold,
                fontVariant: ['tabular-nums'],
                marginTop: theme.space[1],
              }}
            >
              {activeFilm ? activeFilm.weakCount : 0}
            </Text>
            <Text
              style={{
                color: theme.colors.text.muted,
                fontSize: theme.font.size.xs,
                marginTop: 2,
              }}
            >
              可在「薄弱句」复读
            </Text>
          </View>

          <View
            style={[
              styles.statCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: theme.space[4],
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.xs,
              }}
            >
              已达成场景
            </Text>
            <Text
              style={{
                color: theme.colors.mastered.fg,
                fontSize: theme.font.size['2xl'],
                fontWeight: theme.font.weight.extrabold,
                fontVariant: ['tabular-nums'],
                marginTop: theme.space[1],
              }}
            >
              {activeFilm
                ? `${activeFilm.masteredScenes}/${activeFilm.totalScenes}`
                : '0/0'}
            </Text>
            <Text
              style={{
                color: theme.colors.text.muted,
                fontSize: theme.font.size.xs,
                marginTop: 2,
              }}
            >
              100 遍 Mastered
            </Text>
          </View>
        </View>

        {/* Action Entries */}
        <View style={[styles.entryGroup, { marginTop: theme.space[4] }]}>
          <AppPressable
            disabled={!activeFilm}
            onPress={onOpenSetup}
            accessibilityLabel="打开媒资与进度校准"
            style={[
              styles.entryCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <View
              style={[
                styles.entryIcon,
                {
                  backgroundColor: theme.colors.primary.softBg,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Ionicons
                name="folder-open-outline"
                size={20}
                color={theme.colors.primary.bg}
              />
            </View>
            <View style={styles.entryBody}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.md,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                媒资与进度校准
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  marginTop: 2,
                }}
                numberOfLines={1}
              >
                {mediaStatusLabel}
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.text.secondary}
            />
          </AppPressable>

          <AppPressable
            onPress={onOpenBackup}
            accessibilityLabel="打开学习进度备份与恢复"
            style={[
              styles.entryCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <View
              style={[
                styles.entryIcon,
                {
                  backgroundColor: theme.colors.success.softBg,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Ionicons
                name="save-outline"
                size={20}
                color={theme.colors.success.fg}
              />
            </View>
            <View style={styles.entryBody}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.md,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                学习进度备份与恢复
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  marginTop: 2,
                }}
                numberOfLines={2}
              >
                导出 JSON 备份防丢失，或粘贴备份文件恢复全部进度
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.text.secondary}
            />
          </AppPressable>

          <AppPressable
            onPress={onOpenImport}
            accessibilityLabel="导入新影片，支持内置包、局域网切片、JSON 与本地 SRT"
            style={[
              styles.entryCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <View
              style={[
                styles.entryIcon,
                {
                  backgroundColor: theme.colors.info.softBg,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Ionicons
                name="add-circle-outline"
                size={22}
                color={theme.colors.text.primary}
              />
            </View>
            <View style={styles.entryBody}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.md,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                导入新影片
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  marginTop: 2,
                }}
                numberOfLines={1}
              >
                支持内置包、局域网切片、JSON 与本地 SRT
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.text.secondary}
            />
          </AppPressable>
        </View>

        {/* System Status Section */}
        <View style={[styles.statusGroup, { marginTop: theme.space[4] }]}>
          <StatusBanner
            tone="success"
            icon="server-outline"
            message="离线数据库已就绪 · 影片、断点与薄弱句均安全存于本机"
          />

          {backgroundAudio === 'ready' ? (
            <StatusBanner
              tone="success"
              icon="headset-outline"
              message="通勤后台音频会话已就绪，锁屏或切后台可继续播放。"
            />
          ) : backgroundAudio === 'pending' ? (
            <StatusBanner
              tone="neutral"
              icon="headset-outline"
              message="正在初始化后台音频会话…"
            />
          ) : (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={`后台音频会话配置失败：${backgroundAudioError ?? '未知错误'}`}
              actionLabel="重试启用"
              onAction={onRetryBackgroundAudio}
            />
          )}
        </View>

        {/* Danger Zone: Inline Two-Row Confirmation for Clearing Library */}
        {films.length > 0 ? (
          <View style={styles.dangerZone}>
            {!confirmClear ? (
              <AppPressable
                disabled={clearingLibrary}
                onPress={() => setConfirmClear(true)}
                accessibilityLabel="清空影片库，回到首次打开空态"
                style={styles.dangerTrigger}
              >
                <Ionicons
                  name="refresh-outline"
                  size={16}
                  color={theme.colors.text.secondary}
                />
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.sm,
                    fontWeight: theme.font.weight.semibold,
                  }}
                >
                  清空影片库（回到首次打开空态）
                </Text>
              </AppPressable>
            ) : (
              <View
                style={[
                  styles.dangerConfirmCard,
                  {
                    backgroundColor: theme.colors.error.softBg,
                    borderColor: theme.colors.error.softBorder,
                    borderRadius: theme.radius.lg,
                    padding: 14,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.error.fg,
                    fontSize: theme.font.size.xs,
                    lineHeight: 18,
                  }}
                >
                  将清空全部 {films.length} 部影片、所有学习进度、薄弱句及本地导入的音视频文件，此操作不可恢复。建议先导出进度备份。
                </Text>
                <View style={styles.dangerBtnRow}>
                  <AppPressable
                    disabled={clearingLibrary}
                    onPress={() => setConfirmClear(false)}
                    accessibilityLabel="取消清空影片库"
                    style={[
                      styles.dangerBtn,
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
                    disabled={clearingLibrary}
                    onPress={() => {
                      setConfirmClear(false);
                      onClearAllFilms();
                    }}
                    accessibilityLabel="确认清空全部影片库"
                    style={[
                      styles.dangerBtn,
                      {
                        backgroundColor: theme.colors.error.solidBg,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    {clearingLibrary ? (
                      <ActivityIndicator color={theme.colors.error.solidFg} />
                    ) : (
                      <Text
                        style={{
                          color: theme.colors.error.solidFg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        确认清空
                      </Text>
                    )}
                  </AppPressable>
                </View>
              </View>
            )}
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
  content: {
    flexGrow: 1,
  },
  tabletContainer: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    borderWidth: 1,
  },
  miniTrack: {
    height: 4,
    overflow: 'hidden',
  },
  miniFill: {
    height: '100%',
  },
  entryGroup: {
    gap: 10,
  },
  entryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  entryIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryBody: {
    flex: 1,
    minWidth: 0,
  },
  statusGroup: {
    gap: 8,
  },
  dangerZone: {
    marginTop: 20,
    marginBottom: 24,
  },
  dangerTrigger: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dangerConfirmCard: {
    borderWidth: 1,
    gap: 12,
  },
  dangerBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  dangerBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
