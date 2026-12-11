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
import { BUILTIN_FILM_SPECS } from '../data/builtinFilms';
import { isRelativeMediaAvailable } from '../storage/mediaAssets';
import { useTheme } from '../theme';
import { AppPressable } from './ui';

export interface LibraryScreenProps {
  films: FilmSummary[];
  activeFilmId: string | null;
  loadingFilmId: string | null;
  deletingFilmId: string | null;
  onSelectFilm: (filmId: string) => void;
  onDeleteFilm: (filmId: string) => void;
  onConfigureFilmMedia: (filmId: string) => void;
  onLoadBuiltinFilm: (filmId: string) => void;
  onOpenImport: () => void;
}

export function LibraryScreen({
  films,
  activeFilmId,
  loadingFilmId,
  deletingFilmId,
  onSelectFilm,
  onDeleteFilm,
  onConfigureFilmMedia,
  onLoadBuiltinFilm,
  onOpenImport,
}: LibraryScreenProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isTablet = width >= theme.breakpoint.md;
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const loadedIds = useMemo(() => new Set(films.map((f) => f.id)), [films]);
  const unloadedBuiltins = useMemo(
    () => BUILTIN_FILM_SPECS.filter((spec) => !loadedIds.has(spec.id)),
    [loadedIds]
  );

  const isBusy = loadingFilmId !== null || deletingFilmId !== null;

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
        {/* Header */}
        <View style={styles.headerRow}>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.hero,
              fontWeight: theme.font.weight.extrabold,
            }}
          >
            影片库
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              fontVariant: ['tabular-nums'],
            }}
          >
            共 {films.length} 部
          </Text>
        </View>
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontSize: theme.font.size.sm,
            marginTop: theme.space[1],
            marginBottom: theme.space[4],
          }}
        >
          每部影片的进度、断点、媒资与薄弱句互相独立，点卡片切换当前片
        </Text>

        {/* Empty State */}
        {films.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.xl,
                padding: theme.space[5],
              },
            ]}
          >
            <Ionicons
              name="film-outline"
              size={36}
              color={theme.colors.text.secondary}
            />
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.lg,
                fontWeight: theme.font.weight.extrabold,
                marginTop: theme.space[3],
              }}
            >
              影片库还是空的
            </Text>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontSize: theme.font.size.sm,
                lineHeight: 20,
                textAlign: 'center',
                marginTop: theme.space[1],
              }}
            >
              载入内置影片后，每部影片可独立保存进度、断点、薄弱句与媒资。
            </Text>

            <View style={[styles.emptyBtnStack, { marginTop: theme.space[4] }]}>
              {BUILTIN_FILM_SPECS.map((spec, idx) => (
                <AppPressable
                  key={spec.id}
                  disabled={isBusy}
                  onPress={() => onLoadBuiltinFilm(spec.id)}
                  accessibilityLabel={`载入${spec.title}`}
                  style={[
                    styles.emptyLoadBtn,
                    {
                      backgroundColor:
                        idx === 0
                          ? theme.colors.primary.bg
                          : theme.colors.surface.elevated,
                      borderColor:
                        idx === 0
                          ? theme.colors.primary.border
                          : theme.colors.border.default,
                      borderRadius: theme.radius.lg,
                    },
                  ]}
                >
                  {loadingFilmId === spec.id ? (
                    <ActivityIndicator
                      color={
                        idx === 0
                          ? theme.colors.text.onPrimary
                          : theme.colors.primary.bg
                      }
                    />
                  ) : (
                    <Ionicons
                      name={idx === 0 ? 'sparkles' : 'add-circle-outline'}
                      size={18}
                      color={
                        idx === 0
                          ? theme.colors.text.onPrimary
                          : theme.colors.primary.bg
                      }
                    />
                  )}
                  <Text
                    style={{
                      color:
                        idx === 0
                          ? theme.colors.text.onPrimary
                          : theme.colors.text.primary,
                      fontSize: theme.font.size.sm,
                      fontWeight: theme.font.weight.bold,
                    }}
                  >
                    载入《{spec.title}》（{spec.sceneCount} 场）
                  </Text>
                </AppPressable>
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.filmList}>
            {films.map((film) => {
              const isActive = film.id === activeFilmId;
              const isConfirming = confirmingId === film.id;
              const isDeleting = deletingFilmId === film.id;

              const hasLocalVideo = Boolean(film.localVideoRelPath);
              const hasLocalAudio = Boolean(film.localAudioRelPath);
              const localVideoValid = hasLocalVideo
                ? isRelativeMediaAvailable(film.localVideoRelPath)
                : false;
              const localAudioValid = hasLocalAudio
                ? isRelativeMediaAvailable(film.localAudioRelPath)
                : false;
              const localExpired =
                film.mediaSource === 'local' &&
                ((hasLocalVideo && !localVideoValid) ||
                  (hasLocalAudio && !localAudioValid));
              const hasLan = Boolean(film.lanVideoUrl || film.lanAudioUrl);

              const sourceLabel =
                film.source === 'builtin'
                  ? '内置'
                  : film.source === 'srt'
                    ? 'SRT 切片'
                    : 'API 切片';

              let mediaTagLabel = '未关联媒资';
              let mediaTagBg = theme.colors.warning.softBg;
              let mediaTagBorder = theme.colors.warning.softBorder;
              let mediaTagFg = theme.colors.warning.fg;

              if (film.mediaSource === 'lan' && hasLan) {
                mediaTagLabel = '局域网直连';
                mediaTagBg = theme.colors.info.softBg;
                mediaTagBorder = theme.colors.info.softBorder;
                mediaTagFg = theme.colors.text.primary;
              } else if (
                film.mediaSource === 'local' &&
                (localVideoValid || localAudioValid)
              ) {
                mediaTagLabel = '本地文件';
                mediaTagBg = theme.colors.success.softBg;
                mediaTagBorder = theme.colors.success.softBorder;
                mediaTagFg = theme.colors.success.fg;
              }

              let mediaSummaryText = '未关联音视频（纯字幕演示态）';
              if (localExpired) {
                mediaSummaryText = '本地文件已失效，点右侧重新导入';
              } else if (film.mediaSource === 'lan' && hasLan) {
                mediaSummaryText = film.lanVideoUrl
                  ? `局域网流：${film.lanVideoUrl}`
                  : `局域网音频：${film.lanAudioUrl}`;
              } else if (localVideoValid || localAudioValid) {
                const parts: string[] = [];
                if (localVideoValid) {
                  parts.push(`视频：${film.localVideoName ?? '本地已就绪'}`);
                }
                if (localAudioValid) {
                  parts.push(`音频：${film.localAudioName ?? '本地已就绪'}`);
                }
                mediaSummaryText = parts.join(' · ');
              }

              return (
                <View
                  key={film.id}
                  style={[
                    styles.filmCard,
                    {
                      backgroundColor: theme.colors.surface.raised,
                      borderColor: isActive
                        ? theme.colors.primary.bg
                        : theme.colors.border.default,
                      borderRadius: theme.radius.xl,
                      padding: theme.space[4],
                    },
                  ]}
                >
                  <View style={styles.topRow}>
                    <AppPressable
                      onPress={() => onSelectFilm(film.id)}
                      accessibilityLabel={
                        isActive
                          ? `${film.title}，当前学习中`
                          : `切换当前影片为 ${film.title}`
                      }
                      style={styles.selectableArea}
                    >
                      <Text
                        style={{
                          color: theme.colors.text.primary,
                          fontSize: theme.font.size.lg,
                          fontWeight: theme.font.weight.extrabold,
                        }}
                        numberOfLines={1}
                      >
                        {film.title}
                      </Text>
                      {film.titleEn ? (
                        <Text
                          style={{
                            color: theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                            marginTop: 2,
                          }}
                          numberOfLines={1}
                        >
                          {film.titleEn}
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          fontVariant: ['tabular-nums'],
                          marginTop: 6,
                        }}
                        numberOfLines={2}
                      >
                        {film.totalScenes} 个场景 · {film.totalSentences} 句 · 均{' '}
                        {film.avgWatch}/100 遍 ({film.overallPct}%)
                      </Text>
                    </AppPressable>

                    <View style={styles.topRightActions}>
                      <AppPressable
                        onPress={() => onSelectFilm(film.id)}
                        accessibilityLabel={
                          isActive ? '当前学习中' : `切换到 ${film.title}`
                        }
                        style={[
                          styles.statePill,
                          {
                            backgroundColor: isActive
                              ? theme.colors.primary.bg
                              : theme.colors.surface.elevated,
                            borderColor: isActive
                              ? theme.colors.primary.border
                              : theme.colors.border.default,
                            borderRadius: theme.radius.full,
                          },
                        ]}
                      >
                        {isActive ? (
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color={theme.colors.text.onPrimary}
                          />
                        ) : null}
                        <Text
                          style={{
                            color: isActive
                              ? theme.colors.text.onPrimary
                              : theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                            fontWeight: theme.font.weight.bold,
                          }}
                        >
                          {isActive ? '学习中' : '点击切换'}
                        </Text>
                      </AppPressable>

                      <AppPressable
                        disabled={isBusy}
                        onPress={() =>
                          setConfirmingId((prev) =>
                            prev === film.id ? null : film.id
                          )
                        }
                        accessibilityLabel={`删除影片 ${film.title}`}
                        accessibilityState={{ expanded: isConfirming }}
                        style={[
                          styles.deleteIconBtn,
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
                    </View>
                  </View>

                  {/* Tags */}
                  <View style={styles.tagRow}>
                    <View
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor:
                            film.source === 'builtin'
                              ? theme.colors.primary.softBg
                              : theme.colors.info.softBg,
                          borderColor:
                            film.source === 'builtin'
                              ? theme.colors.primary.softBorder
                              : theme.colors.info.softBorder,
                          borderRadius: theme.radius.full,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            film.source === 'builtin'
                              ? theme.colors.primary.bg
                              : theme.colors.text.primary,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.semibold,
                        }}
                      >
                        {sourceLabel}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.tagPill,
                        {
                          backgroundColor: mediaTagBg,
                          borderColor: mediaTagBorder,
                          borderRadius: theme.radius.full,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: mediaTagFg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.semibold,
                        }}
                      >
                        {mediaTagLabel}
                      </Text>
                    </View>

                    {film.weakCount > 0 ? (
                      <View
                        style={[
                          styles.tagPill,
                          {
                            backgroundColor: theme.colors.surface.elevated,
                            borderColor: theme.colors.border.default,
                            borderRadius: theme.radius.full,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          薄弱句 {film.weakCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Media Summary Strip */}
                  <View
                    style={[
                      styles.mediaStrip,
                      {
                        backgroundColor: theme.colors.surface.elevated,
                        borderColor: localExpired
                          ? theme.colors.error.softBorder
                          : theme.colors.border.subtle,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        localExpired
                          ? 'warning-outline'
                          : 'folder-open-outline'
                      }
                      size={16}
                      color={
                        localExpired
                          ? theme.colors.error.fg
                          : theme.colors.primary.bg
                      }
                    />
                    <Text
                      style={{
                        color: localExpired
                          ? theme.colors.error.fg
                          : theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        flex: 1,
                      }}
                      numberOfLines={1}
                    >
                      {mediaSummaryText}
                    </Text>
                    <AppPressable
                      onPress={() => onConfigureFilmMedia(film.id)}
                      accessibilityLabel={`配置 ${film.title} 的媒资与进度校准`}
                      style={styles.configLinkBtn}
                    >
                      <Text
                        style={{
                          color: theme.colors.primary.bg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        配置
                      </Text>
                    </AppPressable>
                  </View>

                  {/* Two-Row Inline Delete Confirmation */}
                  {isConfirming ? (
                    <View
                      style={[
                        styles.deleteConfirmBox,
                        {
                          backgroundColor: theme.colors.error.softBg,
                          borderColor: theme.colors.error.softBorder,
                          borderRadius: theme.radius.md,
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
                        确认删除《{film.title}》？将同时清空该片的场景进度、断点、薄弱句及本地导入的音视频文件，此操作不可恢复。
                      </Text>
                      <View style={styles.confirmBtnRow}>
                        <AppPressable
                          disabled={isDeleting}
                          onPress={() => setConfirmingId(null)}
                          accessibilityLabel="取消删除影片"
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
                          disabled={isDeleting}
                          onPress={() => {
                            setConfirmingId(null);
                            onDeleteFilm(film.id);
                          }}
                          accessibilityLabel={`确认删除 ${film.title}`}
                          style={[
                            styles.confirmBtn,
                            {
                              backgroundColor: theme.colors.error.solidBg,
                              borderRadius: theme.radius.md,
                            },
                          ]}
                        >
                          {isDeleting ? (
                            <ActivityIndicator
                              color={theme.colors.error.solidFg}
                            />
                          ) : (
                            <Text
                              style={{
                                color: theme.colors.error.solidFg,
                                fontSize: theme.font.size.xs,
                                fontWeight: theme.font.weight.bold,
                              }}
                            >
                              确认删除
                            </Text>
                          )}
                        </AppPressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}

        {/* Quick-load Unloaded Builtin Films */}
        {unloadedBuiltins.length > 0 && films.length > 0 ? (
          <View style={{ marginTop: theme.space[5] }}>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.md,
                fontWeight: theme.font.weight.bold,
                marginBottom: theme.space[2],
              }}
            >
              快速载入内置影片
            </Text>
            <View style={{ gap: theme.space[2] }}>
              {unloadedBuiltins.map((spec) => (
                <AppPressable
                  key={spec.id}
                  disabled={isBusy}
                  onPress={() => onLoadBuiltinFilm(spec.id)}
                  accessibilityLabel={`快速载入 ${spec.title}`}
                  style={[
                    styles.quickLoadCard,
                    {
                      backgroundColor: theme.colors.surface.raised,
                      borderColor: theme.colors.border.default,
                      borderRadius: theme.radius.lg,
                    },
                  ]}
                >
                  <View style={styles.quickLoadText}>
                    <Text
                      style={{
                        color: theme.colors.text.primary,
                        fontSize: theme.font.size.sm,
                        fontWeight: theme.font.weight.bold,
                      }}
                    >
                      {spec.title}
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        marginTop: 2,
                      }}
                    >
                      {spec.description}
                    </Text>
                  </View>
                  {loadingFilmId === spec.id ? (
                    <ActivityIndicator color={theme.colors.primary.bg} />
                  ) : (
                    <Ionicons
                      name="add-circle-outline"
                      size={22}
                      color={theme.colors.primary.bg}
                    />
                  )}
                </AppPressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Import New Movie CTA Card */}
        <AppPressable
          disabled={isBusy}
          onPress={onOpenImport}
          accessibilityLabel="导入新影片，支持内置包、局域网、JSON 与本地 SRT"
          style={[
            styles.upcomingCard,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.primary.softBorder,
              borderRadius: theme.radius.xl,
              marginTop: theme.space[4],
              marginBottom: theme.space[6],
            },
          ]}
        >
          <Ionicons name="add" size={20} color={theme.colors.primary.bg} />
          <View style={styles.importCtaText}>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.sm,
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
            >
              支持内置包 / 局域网在线切片 / 字幕 JSON / 本地离线 SRT
            </Text>
          </View>
        </AppPressable>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  emptyCard: {
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyBtnStack: {
    width: '100%',
    gap: 10,
  },
  emptyLoadBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  filmList: {
    gap: 12,
  },
  filmCard: {
    borderWidth: 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  selectableArea: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 10,
    borderWidth: 1,
  },
  deleteIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  tagPill: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  mediaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderWidth: 1,
    marginTop: 10,
  },
  configLinkBtn: {
    minHeight: 32,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  deleteConfirmBox: {
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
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
  quickLoadCard: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  quickLoadText: {
    flex: 1,
    minWidth: 0,
  },
  upcomingCard: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  importCtaText: {
    flex: 1,
    minWidth: 0,
  },
});
