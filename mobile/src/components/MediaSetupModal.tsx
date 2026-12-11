import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import type {
  FilmMediaSource,
  FilmRecord,
  MovieScene,
} from '../types/ls100';
import type { UpdateFilmMediaPatch } from '../db';
import {
  isRelativeMediaAvailable,
  isTranscodingRecommended,
  persistPickedMediaForFilm,
  removeRelativeMedia,
} from '../storage/mediaAssets';
import { MAX_WATCHES, getStageByCompleted } from '../utils/ls100Rules';
import {
  LARGE_FILE_THRESHOLD_BYTES,
  formatBytes,
} from '../utils/importParsers';
import { useTheme } from '../theme';
import {
  AppPressable,
  BottomSheetModal,
  StageBadge,
  StatusBanner,
  StepBar,
} from './ui';

export interface MediaSetupModalProps {
  visible: boolean;
  film: FilmRecord | null;
  scenes: MovieScene[];
  watchesBySceneNo: Record<number, number>;
  onClose: () => void;
  onSaveFilmMedia: (
    filmId: string,
    patch: UpdateFilmMediaPatch
  ) => Promise<void>;
  onCalibrateAllScenes: (
    filmId: string,
    completedWatches: number
  ) => Promise<void>;
  onSetSingleSceneWatches: (
    filmId: string,
    sceneNo: number,
    completedWatches: number
  ) => Promise<void>;
  onShowToast: (message: string) => void;
}

const STEPS = [
  { key: 'media', label: '音视频来源' },
  { key: 'calibrate', label: '进度校准' },
] as const;

function isValidHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(url);
}

export function MediaSetupModal(props: MediaSetupModalProps) {
  if (!props.visible || !props.film) {
    return null;
  }
  return <MediaSetupModalSession {...props} film={props.film} />;
}

interface MediaSetupModalSessionProps
  extends Omit<MediaSetupModalProps, 'film'> {
  film: FilmRecord;
}

function MediaSetupModalSession({
  visible,
  film,
  scenes,
  watchesBySceneNo,
  onClose,
  onSaveFilmMedia,
  onCalibrateAllScenes,
  onSetSingleSceneWatches,
  onShowToast,
}: MediaSetupModalSessionProps) {
  const theme = useTheme();
  const [step, setStep] = useState<0 | 1>(0);

  // Step 1: 媒资来源草稿（每次打开由当前 film 严格初始化，杜绝 LAN URL 被清空）
  const [mediaSource, setMediaSource] = useState<FilmMediaSource>(
    film.mediaSource
  );
  const [lanVideoUrl, setLanVideoUrl] = useState(film.lanVideoUrl ?? '');
  const [lanAudioUrl, setLanAudioUrl] = useState(film.lanAudioUrl ?? '');
  const [busyPick, setBusyPick] = useState<'video' | 'audio' | null>(null);
  const [copyingBytes, setCopyingBytes] = useState<number>(0);
  const [savingMedia, setSavingMedia] = useState(false);
  const [confirmRemoveKind, setConfirmRemoveKind] = useState<
    'video' | 'audio' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Step 2: 全局校准 & 单场景微调
  const [calibrateCount, setCalibrateCount] = useState('5');
  const [pendingCalibration, setPendingCalibration] = useState<number | null>(
    null
  );
  const [calibrating, setCalibrating] = useState(false);

  const defaultSceneNo = scenes[0]?.index ?? 1;
  const [selectedSceneNo, setSelectedSceneNo] = useState<number>(defaultSceneNo);
  const [sceneDraftWatches, setSceneDraftWatches] = useState<number>(
    watchesBySceneNo[defaultSceneNo] ?? 0
  );
  const [savingScene, setSavingScene] = useState(false);

  const localVideoValid = isRelativeMediaAvailable(film.localVideoRelPath);
  const localAudioValid = isRelativeMediaAvailable(film.localAudioRelPath);
  const hasExpiredLocal =
    (Boolean(film.localVideoRelPath) && !localVideoValid) ||
    (Boolean(film.localAudioRelPath) && !localAudioValid);

  const selectedScene = useMemo(
    () => scenes.find((s) => s.index === selectedSceneNo) ?? scenes[0] ?? null,
    [scenes, selectedSceneNo]
  );
  const persistedSelectedWatches = selectedScene
    ? (watchesBySceneNo[selectedScene.index] ?? 0)
    : 0;
  const draftStage = getStageByCompleted(sceneDraftWatches);
  const isSingleSceneDirty = sceneDraftWatches !== persistedSelectedWatches;

  const handleSelectSceneForTuning = (sceneNo: number) => {
    setSelectedSceneNo(sceneNo);
    setSceneDraftWatches(watchesBySceneNo[sceneNo] ?? 0);
  };

  const handlePickLocalMedia = async (kind: 'video' | 'audio') => {
    setBusyPick(kind);
    setCopyingBytes(0);
    setError(null);
    setNotice(null);
    setConfirmRemoveKind(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type:
          kind === 'video'
            ? ['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/*']
            : ['audio/*', 'audio/mp4', 'audio/mpeg'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      setCopyingBytes(res.assets[0].size ?? 0);

      const prevRel =
        kind === 'video' ? film.localVideoRelPath : film.localAudioRelPath;
      const stored = await persistPickedMediaForFilm(
        res.assets[0],
        film.id,
        kind,
        prevRel
      );

      await onSaveFilmMedia(film.id, {
        mediaSource: 'local',
        ...(kind === 'video'
          ? { localVideoRelPath: stored.relPath, localVideoName: stored.name }
          : { localAudioRelPath: stored.relPath, localAudioName: stored.name }),
      });

      setNotice(
        `${stored.name} 已保存到本影片专属目录 (${formatBytes(stored.size)})。` +
          (kind === 'video' && isTranscodingRecommended(stored.name)
            ? ' 提示：.MOV/.MKV 在部分手机可能无声或不支持，建议转码为 H.264 + AAC 的 MP4。'
            : '')
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyPick(null);
      setCopyingBytes(0);
    }
  };

  const handleConfirmRemoveLocal = async (kind: 'video' | 'audio') => {
    setConfirmRemoveKind(null);
    setError(null);
    try {
      const targetRel =
        kind === 'video' ? film.localVideoRelPath : film.localAudioRelPath;
      removeRelativeMedia(targetRel);
      await onSaveFilmMedia(film.id, {
        ...(kind === 'video'
          ? { localVideoRelPath: null, localVideoName: null }
          : { localAudioRelPath: null, localAudioName: null }),
      });
      setNotice(
        kind === 'video' ? '已移除本地视频文件。' : '已移除本地音频文件。'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleSaveStep1AndNext = async () => {
    setError(null);
    const trimmedVideo = lanVideoUrl.trim();
    const trimmedAudio = lanAudioUrl.trim();

    if (mediaSource === 'lan') {
      if (!trimmedVideo) {
        setError('局域网直连模式下，视频流地址不能为空。');
        return;
      }
      if (!isValidHttpUrl(trimmedVideo)) {
        setError('局域网视频地址必须以 http:// 或 https:// 开头。');
        return;
      }
      if (trimmedAudio && !isValidHttpUrl(trimmedAudio)) {
        setError('局域网音频地址必须以 http:// 或 https:// 开头。');
        return;
      }
    } else {
      // 保留用户在 LAN 框中编辑过的合法地址（不静默丢弃），仅在非空时做格式防错
      if (trimmedVideo && !isValidHttpUrl(trimmedVideo)) {
        setError('局域网视频地址格式无效，请以 http:// 或 https:// 开头。');
        return;
      }
      if (trimmedAudio && !isValidHttpUrl(trimmedAudio)) {
        setError('局域网音频地址格式无效，请以 http:// 或 https:// 开头。');
        return;
      }
    }

    setSavingMedia(true);
    try {
      await onSaveFilmMedia(film.id, {
        mediaSource,
        lanVideoUrl: trimmedVideo || null,
        lanAudioUrl: trimmedAudio || null,
      });
      setStep(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingMedia(false);
    }
  };

  const handleRequestGlobalCalibration = () => {
    const raw = calibrateCount.trim();
    if (!/^\d+$/.test(raw)) {
      setError(`请输入 0 到 ${MAX_WATCHES} 之间的整数遍数。`);
      setPendingCalibration(null);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_WATCHES) {
      setError(`遍数需在 0 到 ${MAX_WATCHES} 之间。`);
      setPendingCalibration(null);
      return;
    }
    setError(null);
    setPendingCalibration(parsed);
  };

  const handleConfirmGlobalCalibration = async () => {
    if (pendingCalibration === null) return;
    setCalibrating(true);
    try {
      const target = pendingCalibration;
      await onCalibrateAllScenes(film.id, target);
      setSceneDraftWatches(target);
      setPendingCalibration(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCalibrating(false);
    }
  };

  const handleSaveSingleScene = async () => {
    if (!selectedScene || !isSingleSceneDirty) return;
    setSavingScene(true);
    try {
      await onSetSingleSceneWatches(
        film.id,
        selectedScene.index,
        sceneDraftWatches
      );
      onShowToast(
        `Scene ${selectedScene.index} 已调整为 ${sceneDraftWatches} 遍`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingScene(false);
    }
  };

  const footer =
    step === 0 ? (
      <AppPressable
        disabled={savingMedia || busyPick !== null}
        onPress={handleSaveStep1AndNext}
        accessibilityLabel="保存媒资来源，进入下一步进度校准"
        style={[
          styles.footerPrimaryBtn,
          {
            backgroundColor: theme.colors.primary.bg,
            borderRadius: theme.radius.lg,
          },
        ]}
      >
        {savingMedia ? (
          <ActivityIndicator color={theme.colors.text.onPrimary} />
        ) : null}
        <Text
          style={{
            color: theme.colors.text.onPrimary,
            fontSize: theme.font.size.sm,
            fontWeight: theme.font.weight.extrabold,
          }}
        >
          保存媒资来源，下一步：进度校准
        </Text>
      </AppPressable>
    ) : (
      <View style={styles.footerRow}>
        <AppPressable
          onPress={() => {
            setError(null);
            setStep(0);
          }}
          accessibilityLabel="返回上一步媒资来源"
          style={[
            styles.footerBackBtn,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Ionicons
            name="chevron-back"
            size={18}
            color={theme.colors.text.primary}
          />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.semibold,
            }}
          >
            上一步：媒资来源
          </Text>
        </AppPressable>

        <AppPressable
          onPress={onClose}
          accessibilityLabel="完成并关闭媒资与进度校准"
          style={[
            styles.footerDoneBtn,
            {
              backgroundColor: theme.colors.primary.bg,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Text
            style={{
              color: theme.colors.text.onPrimary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.extrabold,
            }}
          >
            完成
          </Text>
        </AppPressable>
      </View>
    );

  return (
    <BottomSheetModal
      visible={visible}
      title="媒资与进度校准"
      subtitle={`当前影片：${film.title}（仅影响这一部）`}
      onClose={onClose}
      maxHeightRatio={0.9}
      scrollable
      footer={footer}
    >
      <StepBar
        steps={STEPS}
        currentIndex={step}
        onSelectStep={(idx) => {
          setError(null);
          setStep(idx === 1 ? 1 : 0);
        }}
      />

      {error ? (
        <StatusBanner
          tone="error"
          icon="warning-outline"
          message={error}
          dismissible
          onDismiss={() => setError(null)}
          style={{ marginBottom: theme.space[3] }}
        />
      ) : null}

      {notice ? (
        <StatusBanner
          tone="success"
          icon="checkmark"
          message={notice}
          dismissible
          onDismiss={() => setNotice(null)}
          style={{ marginBottom: theme.space[3] }}
        />
      ) : null}

      {step === 0 ? (
        <View>
          {/* Media Source Segmented Switch */}
          <View
            accessibilityRole="tablist"
            style={[
              styles.segmented,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                marginBottom: theme.space[3],
              },
            ]}
          >
            {(
              [
                { key: 'local', label: '手机本地文件' },
                { key: 'lan', label: '局域网直连' },
              ] as const
            ).map((item) => {
              const active = mediaSource === item.key;
              return (
                <AppPressable
                  key={item.key}
                  onPress={() => {
                    setMediaSource(item.key);
                    setError(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.segBtn,
                    {
                      backgroundColor: active
                        ? theme.colors.surface.elevated
                        : 'transparent',
                      borderColor: active
                        ? theme.colors.border.strong
                        : 'transparent',
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active
                        ? theme.colors.text.primary
                        : theme.colors.text.secondary,
                      fontSize: theme.font.size.sm,
                      fontWeight: active
                        ? theme.font.weight.bold
                        : theme.font.weight.semibold,
                    }}
                  >
                    {item.label}
                  </Text>
                </AppPressable>
              );
            })}
          </View>

          {mediaSource === 'local' ? (
            <View>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginBottom: theme.space[3],
                }}
              >
                推荐 H.264 + AAC 的 MP4 / M4A。导入后会复制到本影片专属文档目录（仅保存相对路径，App 重签或更新后仍可用）。
              </Text>

              {hasExpiredLocal ? (
                <StatusBanner
                  tone="error"
                  icon="warning-outline"
                  message="之前导入的本地媒体文件已失效，请重新选择。"
                  style={{ marginBottom: theme.space[3] }}
                />
              ) : null}

              <AppPressable
                disabled={busyPick !== null}
                onPress={() => handlePickLocalMedia('video')}
                accessibilityLabel="选择本地电影视频 MP4"
                style={[
                  styles.pickCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Ionicons
                  name="film-outline"
                  size={22}
                  color={theme.colors.primary.bg}
                />
                <View style={styles.pickTextWrap}>
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.sm,
                      fontWeight: theme.font.weight.bold,
                    }}
                  >
                    选择本地电影视频 (.mp4)
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontSize: theme.font.size.xs,
                      marginTop: 2,
                    }}
                    numberOfLines={1}
                  >
                    {busyPick === 'video'
                      ? `正在复制${copyingBytes > 0 ? `（${formatBytes(copyingBytes)}）` : ''}至离线目录…`
                      : localVideoValid
                        ? film.localVideoName ?? '本地视频已就绪'
                        : '未选择（点击从系统文件导入）'}
                  </Text>
                </View>
                {busyPick === 'video' ? (
                  <ActivityIndicator color={theme.colors.primary.bg} />
                ) : localVideoValid ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={theme.colors.success.solidBg}
                  />
                ) : null}
              </AppPressable>

              <AppPressable
                disabled={busyPick !== null}
                onPress={() => handlePickLocalMedia('audio')}
                accessibilityLabel="选择本地纯音频 M4A 或 MP3"
                style={[
                  styles.pickCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Ionicons
                  name="headset-outline"
                  size={22}
                  color={theme.colors.success.solidBg}
                />
                <View style={styles.pickTextWrap}>
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.sm,
                      fontWeight: theme.font.weight.bold,
                    }}
                  >
                    选择本地纯音频 (.m4a / .mp3)
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontSize: theme.font.size.xs,
                      marginTop: 2,
                    }}
                    numberOfLines={1}
                  >
                    {busyPick === 'audio'
                      ? `正在复制${copyingBytes > 0 ? `（${formatBytes(copyingBytes)}）` : ''}至离线目录…`
                      : localAudioValid
                        ? film.localAudioName ?? '本地音频已就绪'
                        : '未选择（用于锁屏通勤磨耳朵）'}
                  </Text>
                </View>
                {busyPick === 'audio' ? (
                  <ActivityIndicator color={theme.colors.success.solidBg} />
                ) : localAudioValid ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={theme.colors.success.solidBg}
                  />
                ) : null}
              </AppPressable>

              {busyPick !== null && copyingBytes >= LARGE_FILE_THRESHOLD_BYTES ? (
                <StatusBanner
                  tone="info"
                  icon="information-circle-outline"
                  message={`文件较大（${formatBytes(copyingBytes)}），正在安全复制至 App 离线目录（原子写入防损坏），请保持亮屏勿切出…`}
                  style={{ marginBottom: theme.space[3] }}
                />
              ) : null}

              {/* Safe Remove Buttons with Inline Confirmation */}
              {film.localVideoRelPath || film.localAudioRelPath ? (
                <View style={styles.removeRow}>
                  {film.localVideoRelPath ? (
                    <AppPressable
                      onPress={() => setConfirmRemoveKind('video')}
                      accessibilityLabel="移除本地视频"
                      style={styles.removeLinkBtn}
                    >
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          textDecorationLine: 'underline',
                        }}
                      >
                        移除本地视频
                      </Text>
                    </AppPressable>
                  ) : null}
                  {film.localAudioRelPath ? (
                    <AppPressable
                      onPress={() => setConfirmRemoveKind('audio')}
                      accessibilityLabel="移除本地音频"
                      style={styles.removeLinkBtn}
                    >
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          textDecorationLine: 'underline',
                        }}
                      >
                        移除本地音频
                      </Text>
                    </AppPressable>
                  ) : null}
                </View>
              ) : null}

              {confirmRemoveKind ? (
                <View
                  style={[
                    styles.inlineConfirmCard,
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
                    确认移除本影片已导入的本地
                    {confirmRemoveKind === 'video' ? '视频' : '音频'}
                    文件并释放磁盘空间？
                  </Text>
                  <View style={styles.confirmBtnRow}>
                    <AppPressable
                      onPress={() => setConfirmRemoveKind(null)}
                      accessibilityLabel="取消移除本地文件"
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
                      onPress={() =>
                        handleConfirmRemoveLocal(confirmRemoveKind)
                      }
                      accessibilityLabel="确认移除本地文件"
                      style={[
                        styles.confirmBtn,
                        {
                          backgroundColor: theme.colors.error.solidBg,
                          borderRadius: theme.radius.md,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.colors.error.solidFg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        确认移除
                      </Text>
                    </AppPressable>
                  </View>
                </View>
              ) : null}
            </View>
          ) : (
            <View>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginBottom: theme.space[3],
                }}
              >
                不占手机空间：启动电脑端 server 后填入局域网流地址，按影片独立保存并自动回显。
              </Text>

              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                  marginBottom: 6,
                }}
              >
                视频流地址（必填）
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.surface.canvas,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.md,
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.sm,
                  },
                ]}
                placeholder="http://192.168.1.x:3001/media/notting-hill.mp4"
                placeholderTextColor={theme.colors.text.muted}
                value={lanVideoUrl}
                onChangeText={setLanVideoUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="局域网视频流地址输入框"
              />

              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                  marginBottom: 6,
                }}
              >
                音频流地址（选填，留空则共用视频音轨）
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.colors.surface.canvas,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.md,
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.sm,
                  },
                ]}
                placeholder="http://192.168.1.x:3001/media/notting-hill.m4a"
                placeholderTextColor={theme.colors.text.muted}
                value={lanAudioUrl}
                onChangeText={setLanAudioUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                accessibilityLabel="局域网音频流地址输入框"
              />
            </View>
          )}
        </View>
      ) : (
        <View>
          {/* Step 2 Block A: Global Calibration */}
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.md,
              fontWeight: theme.font.weight.bold,
            }}
          >
            1. 全局校准已完成遍数
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              lineHeight: 18,
              marginTop: 4,
              marginBottom: theme.space[3],
            }}
          >
            仅作用于《{film.title}》全部 {scenes.length} 个场景，保留当前断点与覆盖率，其他影片不受影响。设为 ≥3 将解锁第 4 遍起自由切换字幕与偷看。
          </Text>

          <View style={styles.calibrateRow}>
            <TextInput
              style={[
                styles.input,
                styles.calibrateInput,
                {
                  backgroundColor: theme.colors.surface.canvas,
                  borderColor: theme.colors.border.default,
                  borderRadius: theme.radius.md,
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontVariant: ['tabular-nums'],
                },
              ]}
              keyboardType="number-pad"
              placeholder="0–100"
              placeholderTextColor={theme.colors.text.muted}
              value={calibrateCount}
              onChangeText={(txt) => {
                setCalibrateCount(txt);
                setPendingCalibration(null);
              }}
              accessibilityLabel="全局已完成遍数输入框"
            />
            <AppPressable
              disabled={calibrating}
              onPress={handleRequestGlobalCalibration}
              accessibilityLabel="全部设为已完成遍数"
              style={[
                styles.calibrateBtn,
                {
                  backgroundColor: theme.colors.success.solidBg,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.success.solidFg,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                全部设为已完成
              </Text>
            </AppPressable>
          </View>

          {pendingCalibration !== null ? (
            <View
              style={[
                styles.inlineConfirmCard,
                {
                  backgroundColor: theme.colors.warning.softBg,
                  borderColor: theme.colors.warning.softBorder,
                  borderRadius: theme.radius.md,
                  marginTop: theme.space[3],
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.warning.fg,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                }}
              >
                确认将《{film.title}》全部 {scenes.length} 个场景的已完成遍数覆盖为{' '}
                {pendingCalibration} 遍？各场景当前已完成计数将被统一替换。
              </Text>
              <View style={styles.confirmBtnRow}>
                <AppPressable
                  disabled={calibrating}
                  onPress={() => setPendingCalibration(null)}
                  accessibilityLabel="取消全局校准"
                  style={[
                    styles.confirmBtn,
                    {
                      backgroundColor: theme.colors.surface.raised,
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
                  disabled={calibrating}
                  onPress={handleConfirmGlobalCalibration}
                  accessibilityLabel="确认执行全局校准"
                  style={[
                    styles.confirmBtn,
                    {
                      backgroundColor: theme.colors.primary.bg,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  {calibrating ? (
                    <ActivityIndicator color={theme.colors.text.onPrimary} />
                  ) : (
                    <Text
                      style={{
                        color: theme.colors.text.onPrimary,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.extrabold,
                      }}
                    >
                      确认覆盖为 {pendingCalibration} 遍
                    </Text>
                  )}
                </AppPressable>
              </View>
            </View>
          ) : null}

          {/* Step 2 Block B: Single-Scene Fine Tuning */}
          {scenes.length > 0 && selectedScene ? (
            <View style={{ marginTop: theme.space[5] }}>
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.md,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                2. 单场景遍数微调
              </Text>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginTop: 4,
                  marginBottom: theme.space[3],
                }}
              >
                误点完成或只需修正单个场景进度时，可在此精准加减。
              </Text>

              <FlatList
                horizontal
                data={scenes}
                keyExtractor={(item) => item.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: theme.space[2] }}
                renderItem={({ item }) => {
                  const selected = item.index === selectedScene.index;
                  return (
                    <AppPressable
                      onPress={() => handleSelectSceneForTuning(item.index)}
                      accessibilityLabel={`选择 Scene ${item.index}`}
                      accessibilityState={{ selected }}
                      style={[
                        styles.sceneChip,
                        {
                          backgroundColor: selected
                            ? theme.colors.primary.bg
                            : theme.colors.surface.raised,
                          borderColor: selected
                            ? theme.colors.primary.border
                            : theme.colors.border.default,
                          borderRadius: theme.radius.md,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected
                            ? theme.colors.text.onPrimary
                            : theme.colors.text.primary,
                          fontSize: theme.font.size.sm,
                          fontWeight: theme.font.weight.bold,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {item.index}
                      </Text>
                    </AppPressable>
                  );
                }}
              />

              <View
                style={[
                  styles.tuneCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                    marginTop: 10,
                    padding: 14,
                  },
                ]}
              >
                <View style={styles.tuneHeader}>
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.sm,
                      fontWeight: theme.font.weight.bold,
                      flex: 1,
                    }}
                    numberOfLines={1}
                  >
                    Scene {selectedScene.index} · {selectedScene.title}
                  </Text>
                  <StageBadge
                    stageId={draftStage.stageId}
                    label={draftStage.badge}
                    size="sm"
                  />
                </View>

                <View style={styles.tuneControls}>
                  <AppPressable
                    disabled={sceneDraftWatches <= 0 || savingScene}
                    onPress={() =>
                      setSceneDraftWatches((v) => Math.max(0, v - 1))
                    }
                    accessibilityLabel="减少 1 遍"
                    style={[
                      styles.stepIconBtn,
                      {
                        backgroundColor: theme.colors.surface.elevated,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Ionicons
                      name="remove"
                      size={20}
                      color={theme.colors.text.primary}
                    />
                  </AppPressable>

                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.lg,
                      fontWeight: theme.font.weight.extrabold,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {sceneDraftWatches} / {MAX_WATCHES} 遍
                  </Text>

                  <AppPressable
                    disabled={sceneDraftWatches >= MAX_WATCHES || savingScene}
                    onPress={() =>
                      setSceneDraftWatches((v) => Math.min(MAX_WATCHES, v + 1))
                    }
                    accessibilityLabel="增加 1 遍"
                    style={[
                      styles.stepIconBtn,
                      {
                        backgroundColor: theme.colors.surface.elevated,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Ionicons
                      name="add"
                      size={20}
                      color={theme.colors.text.primary}
                    />
                  </AppPressable>

                  <AppPressable
                    disabled={!isSingleSceneDirty || savingScene}
                    onPress={handleSaveSingleScene}
                    accessibilityLabel={`保存 Scene ${selectedScene.index} 遍数为 ${sceneDraftWatches}`}
                    style={[
                      styles.saveSingleBtn,
                      {
                        backgroundColor: isSingleSceneDirty
                          ? theme.colors.primary.bg
                          : theme.colors.surface.elevated,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    {savingScene ? (
                      <ActivityIndicator color={theme.colors.text.onPrimary} />
                    ) : (
                      <Text
                        style={{
                          color: isSingleSceneDirty
                            ? theme.colors.text.onPrimary
                            : theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        保存该场
                      </Text>
                    )}
                  </AppPressable>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  pickCard: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    borderWidth: 1,
  },
  pickTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  removeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  removeLinkBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  inlineConfirmCard: {
    padding: 12,
    borderWidth: 1,
    gap: 10,
    marginBottom: 10,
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
  input: {
    minHeight: 46,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  calibrateRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  calibrateInput: {
    flex: 1,
    marginBottom: 0,
  },
  calibrateBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneChip: {
    minWidth: 52,
    minHeight: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  tuneCard: {
    borderWidth: 1,
  },
  tuneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tuneControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  stepIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveSingleBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPrimaryBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  footerBackBtn: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  footerDoneBtn: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
