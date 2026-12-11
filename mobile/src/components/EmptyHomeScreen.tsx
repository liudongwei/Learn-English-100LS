import React from 'react';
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
import {
  BUILTIN_DEMO_SHORT_ID,
  BUILTIN_FILM_SPECS,
  BUILTIN_NOTTING_HILL_ID,
} from '../data/builtinFilms';
import { useTheme } from '../theme';
import { AppPressable, StatusBanner, type IoniconsName } from './ui';

export interface EmptyHomeScreenProps {
  loadingFilmId: string | null;
  errorMessage: string | null;
  onOpenImport: () => void;
  onLoadBuiltinFilm: (filmId: string) => void;
  onDismissError: () => void;
  onGoMineBackup: () => void;
}

const GUIDE_STEPS: { num: number; icon: IoniconsName; text: string }[] = [
  {
    num: 1,
    icon: 'videocam-outline',
    text: '导入本地 MP4/M4A，或局域网直连电脑影片',
  },
  {
    num: 2,
    icon: 'list-outline',
    text: '一键载入内置双语场景包，免去手动切分',
  },
  {
    num: 3,
    icon: 'play-circle-outline',
    text: '从第 1 遍盲听开始，断点与覆盖率离线保存',
  },
];

export function EmptyHomeScreen({
  loadingFilmId,
  errorMessage,
  onOpenImport,
  onLoadBuiltinFilm,
  onDismissError,
  onGoMineBackup,
}: EmptyHomeScreenProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const isTablet = width >= theme.breakpoint.md;

  const nottingHillSpec = BUILTIN_FILM_SPECS.find(
    (item) => item.id === BUILTIN_NOTTING_HILL_ID
  )!;
  const demoShortSpec = BUILTIN_FILM_SPECS.find(
    (item) => item.id === BUILTIN_DEMO_SHORT_ID
  )!;
  const isBusy = loadingFilmId !== null;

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
        >
          首页
        </Text>

        {/* Main Onboarding Card */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.xl,
              padding: theme.space[5],
              marginTop: theme.space[4],
            },
          ]}
        >
          <View
            style={[
              styles.heroIconCircle,
              {
                backgroundColor: theme.colors.primary.softBg,
                borderRadius: theme.radius.full,
              },
            ]}
          >
            <Ionicons
              name="film-outline"
              size={30}
              color={theme.colors.primary.bg}
            />
          </View>

          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.xl,
              fontWeight: theme.font.weight.extrabold,
              textAlign: 'center',
              marginTop: 14,
            }}
          >
            还没有导入影视作品
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.sm,
              lineHeight: 21,
              textAlign: 'center',
              marginTop: theme.space[2],
            }}
          >
            载入一部电影即可开启 100 遍精听跟读。多部影片会并存在影片库中，进度独立保存。
          </Text>

          <View style={[styles.stepList, { marginTop: theme.space[5] }]}>
            {GUIDE_STEPS.map((step) => (
              <View key={step.num} style={styles.stepRow}>
                <View
                  style={[
                    styles.stepNumCircle,
                    {
                      backgroundColor: theme.colors.primary.bg,
                      borderRadius: theme.radius.full,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.colors.text.onPrimary,
                      fontSize: theme.font.size.xs,
                      fontWeight: theme.font.weight.extrabold,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {step.num}
                  </Text>
                </View>
                <Ionicons
                  name={step.icon}
                  size={18}
                  color={theme.colors.primary.bg}
                />
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.sm,
                    lineHeight: 20,
                    flex: 1,
                  }}
                >
                  {step.text}
                </Text>
              </View>
            ))}
          </View>

          <AppPressable
            disabled={isBusy}
            onPress={onOpenImport}
            accessibilityLabel="导入第一部影片"
            style={[
              styles.primaryCta,
              {
                backgroundColor: theme.colors.primary.bg,
                borderRadius: theme.radius.lg,
                marginTop: 22,
              },
            ]}
          >
            <Ionicons
              name="add-circle-outline"
              size={20}
              color={theme.colors.text.onPrimary}
            />
            <Text
              style={{
                color: theme.colors.text.onPrimary,
                fontSize: theme.font.size.sm,
                fontWeight: theme.font.weight.extrabold,
              }}
            >
              导入第一部影片
            </Text>
          </AppPressable>

          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            支持内置双语包、局域网服务在线切片、字幕 JSON 与本地离线 SRT
          </Text>
        </View>

        {/* Quick Builtin Cards */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.xl,
              padding: theme.space[4],
              marginTop: 14,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.md,
              fontWeight: theme.font.weight.bold,
            }}
          >
            先看看内置示例（免切片，即开即学）
          </Text>

          <AppPressable
            disabled={isBusy}
            onPress={() => onLoadBuiltinFilm(nottingHillSpec.id)}
            accessibilityLabel={`一键载入${nottingHillSpec.title}内置包`}
            style={[
              styles.demoBtn,
              {
                backgroundColor: theme.colors.surface.elevated,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                marginTop: 10,
              },
            ]}
          >
            <View style={styles.demoTextWrap}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                《{nottingHillSpec.title}》（经典长片内置包）
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginTop: 2,
                }}
              >
                {nottingHillSpec.description}
              </Text>
            </View>
            {loadingFilmId === nottingHillSpec.id ? (
              <ActivityIndicator color={theme.colors.primary.bg} />
            ) : (
              <Ionicons
                name="sparkles"
                size={20}
                color={theme.colors.primary.bg}
              />
            )}
          </AppPressable>

          <AppPressable
            disabled={isBusy}
            onPress={() => onLoadBuiltinFilm(demoShortSpec.id)}
            accessibilityLabel={`载入${demoShortSpec.title}`}
            style={[
              styles.demoBtn,
              {
                backgroundColor: theme.colors.surface.elevated,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                marginTop: 10,
              },
            ]}
          >
            <View style={styles.demoTextWrap}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                {demoShortSpec.title}
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginTop: 2,
                }}
              >
                {demoShortSpec.description}
              </Text>
            </View>
            {loadingFilmId === demoShortSpec.id ? (
              <ActivityIndicator color={theme.colors.primary.bg} />
            ) : (
              <Ionicons
                name="add-circle-outline"
                size={22}
                color={theme.colors.primary.bg}
              />
            )}
          </AppPressable>

          {errorMessage ? (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={errorMessage}
              actionLabel="重试"
              onAction={() => onLoadBuiltinFilm(nottingHillSpec.id)}
              dismissible
              onDismiss={onDismissError}
              style={{ marginTop: theme.space[3] }}
            />
          ) : null}
        </View>

        {/* Footer Backup Hint */}
        <AppPressable
          onPress={onGoMineBackup}
          accessibilityLabel="前往我的页面导入历史进度备份"
          style={styles.footerHintBtn}
        >
          <Text
            style={{
              color: theme.colors.text.muted,
              fontSize: theme.font.size.xs,
              lineHeight: 18,
              textAlign: 'center',
            }}
          >
            已有历史进度备份？点此切至「我的 → 学习进度备份与恢复」一键恢复。
          </Text>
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
  card: {
    borderWidth: 1,
  },
  heroIconCircle: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  stepList: {
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepNumCircle: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCta: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  demoBtn: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
  },
  demoTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  footerHintBtn: {
    marginTop: 16,
    marginBottom: 24,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
});
