import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import type {
  FilmMediaSource,
  FilmSource,
  Movie100LSData,
  MovieListItem,
  MovieSlicePackageV2,
  SliceJobProgress,
} from '../types/ls100';
import {
  BUILTIN_FILM_SPECS,
  BUILTIN_NOTTING_HILL_ID,
} from '../data/builtinFilms';
import {
  isTranscodingRecommended,
  persistPickedMediaForFilm,
  removeFilmMediaDirectory,
} from '../storage/mediaAssets';
import {
  LARGE_FILE_THRESHOLD_BYTES,
  SAMPLE_IMPORT_JSON,
  SAMPLE_IMPORT_SRT,
  formatBytes,
  mergeClientChineseCues,
  parseClientSrt,
  parseImportJsonPackage,
  slugifyMovieId,
  splitClientScenes,
} from '../utils/importParsers';
import {
  LanApiError,
  cancelSliceJob,
  createSliceJob,
  fetchLanMoviePackage,
  getSliceJob,
  mapApiErrorToChinese,
  probeLanServer,
  type LanProbeResult,
} from '../utils/lanClient';
import { formatMs } from '../utils/ls100Rules';
import { useTheme } from '../theme';
import {
  AppPressable,
  BottomSheetModal,
  StatusBanner,
  StepBar,
  type IoniconsName,
} from './ui';

export interface ImportFilmPayload {
  filmId: string;
  source: FilmSource;
  movieData: Movie100LSData;
  mediaSource: FilmMediaSource;
  localVideoRelPath?: string;
  localAudioRelPath?: string;
  localVideoName?: string;
  localAudioName?: string;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  /** 若用户选择了已存在于影片库的内置片，仅切换过去不重复建片 */
  switchExistingBuiltinId?: string;
}

export interface ImportSheetProps {
  visible: boolean;
  existingFilmIds: readonly string[];
  onClose: () => void;
  onConfirmImport: (payload: ImportFilmPayload) => Promise<void>;
  onShowToast: (message: string) => void;
}

type SlicePathKey = 'builtin' | 'lan_api' | 'json' | 'srt';

interface PathOption {
  key: SlicePathKey;
  icon: IoniconsName;
  title: string;
  subtitle: string;
}

const IMPORT_STEPS = [
  { key: 'media', label: '媒资片名' },
  { key: 'slice', label: '场景切片' },
  { key: 'preview', label: '预览确认' },
] as const;

const PATH_OPTIONS: PathOption[] = [
  {
    key: 'builtin',
    icon: 'sparkles-outline',
    title: '系统内置影片包（免切片）',
    subtitle: '即开即学，自带真实双语对白与场景',
  },
  {
    key: 'lan_api',
    icon: 'cloud-download-outline',
    title: '局域网拉取 / 在线异步切片',
    subtitle: '直取服务端现成 JSON，或上传 SRT 远程切分',
  },
  {
    key: 'json',
    icon: 'code-slash-outline',
    title: '导入字幕分场景 JSON',
    subtitle: '粘贴或选取 .json 文件，支持 scene_no 与旧 letter',
  },
  {
    key: 'srt',
    icon: 'document-text-outline',
    title: '本地离线 SRT 字幕切分',
    subtitle: '无需联网，手机本地按停顿规则自动分场',
  },
];

function isValidHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(url);
}

export function ImportSheet(props: ImportSheetProps) {
  if (!props.visible) return null;
  return <ImportSheetSession {...props} />;
}

function ImportSheetSession({
  visible,
  existingFilmIds,
  onClose,
  onConfirmImport,
  onShowToast,
}: ImportSheetProps) {
  const theme = useTheme();
  const [draftFilmId] = useState(
    () => `film-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
  );
  const existingSet = useMemo(() => new Set(existingFilmIds), [existingFilmIds]);
  const committedRef = useRef(false);

  const [step, setStep] = useState<0 | 1 | 2>(0);

  // Step 1: 媒资与片名
  const [titleInput, setTitleInput] = useState('');
  const [mediaSource, setMediaSource] = useState<FilmMediaSource>('local');
  const [localVideoRelPath, setLocalVideoRelPath] = useState<string | undefined>();
  const [localVideoName, setLocalVideoName] = useState<string | undefined>();
  const [localAudioRelPath, setLocalAudioRelPath] = useState<string | undefined>();
  const [localAudioName, setLocalAudioName] = useState<string | undefined>();
  const [busyPick, setBusyPick] = useState<'video' | 'audio' | null>(null);
  const [copyingBytes, setCopyingBytes] = useState<number>(0);
  const [step1Notice, setStep1Notice] = useState<string | null>(null);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // LAN 探测与流地址
  const [lanHostInput, setLanHostInput] = useState('http://192.168.1.10:3001');
  const [probingLan, setProbingLan] = useState(false);
  const [probeResult, setProbeResult] = useState<LanProbeResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [selectedLanMovie, setSelectedLanMovie] = useState<MovieListItem | null>(
    null
  );
  const [lanVideoUrl, setLanVideoUrl] = useState('');
  const [lanAudioUrl, setLanAudioUrl] = useState('');

  // Step 2: 场景切片来源
  const [slicePath, setSlicePath] = useState<SlicePathKey>('builtin');
  const [selectedBuiltinId, setSelectedBuiltinId] = useState(
    BUILTIN_NOTTING_HILL_ID
  );
  const [lanSubMode, setLanSubMode] = useState<'direct' | 'slice'>('direct');
  const [lanSrtText, setLanSrtText] = useState('');
  const [lanZhSrtText, setLanZhSrtText] = useState('');
  const [showLanZhSrt, setShowLanZhSrt] = useState(false);
  const [lanTargetScenes, setLanTargetScenes] = useState('25');
  const [lanUseAi, setLanUseAi] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [offlineSrtText, setOfflineSrtText] = useState('');
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [busyStep2, setBusyStep2] = useState(false);

  // 异步切片状态机（零脏片：切片中/失败/取消绝不写 SQLite）
  const [asyncPhase, setAsyncPhase] = useState<'idle' | 'slicing' | 'failed'>(
    'idle'
  );
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<SliceJobProgress>({
    stage: 'parsing',
    completedBatches: 0,
    totalBatches: 0,
  });
  const [sliceElapsedSec, setSliceElapsedSec] = useState(0);
  const [sliceErrorMessage, setSliceErrorMessage] = useState<string | null>(
    null
  );
  const [cancellingJob, setCancellingJob] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unmountedRef = useRef(false);

  // Step 3: 预览确认
  const [previewMovieData, setPreviewMovieData] =
    useState<Movie100LSData | null>(null);
  const [previewV2, setPreviewV2] = useState<MovieSlicePackageV2 | null>(null);
  const [previewSource, setPreviewSource] = useState<FilmSource>('builtin');
  const [previewFilmId, setPreviewFilmId] = useState<string>(draftFilmId);
  const [previewUsedLetter, setPreviewUsedLetter] = useState(false);
  const [expandAllScenes, setExpandAllScenes] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [confirmingImport, setConfirmingImport] = useState(false);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current) {
      clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopPolling();
      // 若用户未确认建片就关闭弹窗，清理临时导入的本地大文件目录防止孤儿占用空间
      if (!committedRef.current) {
        removeFilmMediaDirectory(draftFilmId);
      }
    };
  }, [draftFilmId]);

  const handleSafeClose = () => {
    stopPolling();
    if (activeJobId && asyncPhase === 'slicing' && probeResult) {
      cancelSliceJob(probeResult.baseUrl, activeJobId).catch(() => {});
    }
    onClose();
  };

  const handlePickLocalMedia = async (kind: 'video' | 'audio') => {
    setBusyPick(kind);
    setCopyingBytes(0);
    setStep1Error(null);
    setStep1Notice(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type:
          kind === 'video'
            ? ['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/*']
            : ['audio/*', 'audio/mp4', 'audio/mpeg'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setCopyingBytes(asset.size ?? 0);

      const prevRel =
        kind === 'video' ? localVideoRelPath : localAudioRelPath;
      const stored = await persistPickedMediaForFilm(
        asset,
        draftFilmId,
        kind,
        prevRel
      );
      if (unmountedRef.current) return;

      if (kind === 'video') {
        setLocalVideoRelPath(stored.relPath);
        setLocalVideoName(stored.name);
        if (!titleInput.trim()) {
          const inferred = stored.name.replace(/\.[^.]+$/, '');
          if (inferred) setTitleInput(inferred);
        }
      } else {
        setLocalAudioRelPath(stored.relPath);
        setLocalAudioName(stored.name);
      }

      setStep1Notice(
        `${stored.name} 已安全复制到离线目录（${formatBytes(stored.size)}）。` +
          (kind === 'video' && isTranscodingRecommended(stored.name)
            ? ' 提示：.MOV/.MKV 在手机端可能无声或不支持，建议转码为 H.264 + AAC 的 MP4。'
            : '')
      );
    } catch (e) {
      setStep1Error(e instanceof Error ? e.message : String(e));
    } finally {
      if (!unmountedRef.current) {
        setBusyPick(null);
        setCopyingBytes(0);
      }
    }
  };

  const handleProbeLanHost = async () => {
    setProbingLan(true);
    setProbeError(null);
    setStep1Error(null);
    try {
      const result = await probeLanServer(lanHostInput);
      if (unmountedRef.current) return;
      setProbeResult(result);
      setLanHostInput(result.baseUrl);
      if (result.movies.length > 0 && !selectedLanMovie) {
        const first = result.movies[0];
        handleSelectLanMovie(first);
      }
      onShowToast(`已连接局域网服务 v${result.health.version}`);
    } catch (e) {
      if (unmountedRef.current) return;
      setProbeResult(null);
      setSelectedLanMovie(null);
      setProbeError(
        e instanceof Error ? e.message : '无法连接到局域网服务'
      );
    } finally {
      if (!unmountedRef.current) setProbingLan(false);
    }
  };

  const handleSelectLanMovie = (movie: MovieListItem) => {
    setSelectedLanMovie(movie);
    setTitleInput(movie.title);
    setLanVideoUrl(movie.media.videoUrl ?? '');
    setLanAudioUrl(movie.media.audioUrl ?? '');
    setSlicePath('lan_api');
    setLanSubMode('direct');
  };

  const handleNextFromStep1 = () => {
    setStep1Error(null);
    const trimmedV = lanVideoUrl.trim();
    const trimmedA = lanAudioUrl.trim();
    if (mediaSource === 'lan') {
      if (!trimmedV) {
        setStep1Error('局域网直连模式下，视频流地址不能为空。');
        return;
      }
      if (!isValidHttpUrl(trimmedV)) {
        setStep1Error('局域网视频地址必须以 http:// 或 https:// 开头。');
        return;
      }
      if (trimmedA && !isValidHttpUrl(trimmedA)) {
        setStep1Error('局域网音频地址必须以 http:// 或 https:// 开头。');
        return;
      }
    }
    if (mediaSource === 'lan' && selectedLanMovie) {
      setSlicePath('lan_api');
      setLanSubMode('direct');
    }
    setStep2Error(null);
    setStep(1);
  };

  const pickTextFile = async (
    onLoaded: (text: string, filename: string) => void
  ) => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', 'application/x-subrip', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const file = new File(asset.uri);
      const text = await file.text();
      onLoaded(text, asset.name);
      onShowToast(`已读取文件：${asset.name}`);
    } catch (e) {
      setStep2Error(
        `读取文件失败：${e instanceof Error ? e.message : String(e)}`
      );
    }
  };

  const startOnlineSliceJob = async () => {
    if (!probeResult) {
      setStep2Error('请先在 Step 1 检测并连接局域网服务。');
      return;
    }
    if (!probeResult.health.capabilities.asyncSliceApi) {
      setStep2Error('当前局域网服务未开启在线切片能力。');
      return;
    }
    const effectiveTitle = titleInput.trim();
    if (!effectiveTitle) {
      setStep2Error('在线切片前请先在 Step 1 填写影片名称。');
      return;
    }
    if (!lanSrtText.trim()) {
      setStep2Error('请粘贴或选择主英文字幕 SRT 文件。');
      return;
    }
    const targetNum = Math.max(
      5,
      Math.min(60, Math.floor(Number(lanTargetScenes) || 25))
    );
    const canUseAi = Boolean(probeResult.health.capabilities.ai);

    setStep2Error(null);
    setSliceErrorMessage(null);
    setAsyncPhase('slicing');
    setSliceElapsedSec(0);
    setJobProgress({
      stage: 'parsing',
      completedBatches: 0,
      totalBatches: 0,
    });

    stopPolling();
    elapsedTimerRef.current = setInterval(() => {
      setSliceElapsedSec((s) => s + 1);
    }, 1000);

    try {
      const created = await createSliceJob(probeResult.baseUrl, {
        title: effectiveTitle,
        srtText: lanSrtText,
        zhSrtText: lanZhSrtText.trim() || undefined,
        targetScenes: targetNum,
        useAi: canUseAi ? lanUseAi : false,
      });
      if (unmountedRef.current) return;

      setActiveJobId(created.jobId);

      const pollOnce = async () => {
        if (unmountedRef.current) return;
        try {
          const statusRes = await getSliceJob(
            probeResult.baseUrl,
            created.jobId
          );
          if (unmountedRef.current) return;
          setJobProgress(statusRes.progress);

          if (statusRes.status === 'ready' && statusRes.result) {
            stopPolling();
            setAsyncPhase('idle');
            setActiveJobId(null);
            const parsed = parseImportJsonPackage(
              statusRes.result,
              effectiveTitle
            );
            if (!parsed.ok) {
              setAsyncPhase('failed');
              setSliceErrorMessage(parsed.error);
              return;
            }
            setPreviewMovieData(parsed.data.movieData);
            setPreviewV2(parsed.data.normalizedV2);
            setPreviewSource('api');
            setPreviewFilmId(
              localVideoRelPath || localAudioRelPath
                ? draftFilmId
                : parsed.data.movieData.movieId
            );
            setPreviewUsedLetter(parsed.data.usedLegacyLetter);
            setExpandAllScenes(false);
            setShowRawJson(false);
            setStep(2);
            return;
          }

          if (statusRes.status === 'failed') {
            stopPolling();
            setAsyncPhase('failed');
            setActiveJobId(null);
            setSliceErrorMessage(
              mapApiErrorToChinese(
                statusRes.error?.code,
                statusRes.error?.message
              )
            );
            return;
          }

          if (statusRes.status === 'cancelled') {
            stopPolling();
            setAsyncPhase('idle');
            setActiveJobId(null);
            return;
          }

          pollTimerRef.current = setTimeout(pollOnce, 900);
        } catch (err) {
          if (unmountedRef.current) return;
          stopPolling();
          setAsyncPhase('failed');
          setActiveJobId(null);
          setSliceErrorMessage(
            err instanceof LanApiError
              ? err.message
              : mapApiErrorToChinese('NETWORK_ERROR')
          );
        }
      };

      pollTimerRef.current = setTimeout(pollOnce, 600);
    } catch (err) {
      if (unmountedRef.current) return;
      stopPolling();
      setAsyncPhase('failed');
      setActiveJobId(null);
      setSliceErrorMessage(
        err instanceof LanApiError
          ? err.message
          : mapApiErrorToChinese('NETWORK_ERROR')
      );
    }
  };

  const handleCancelSliceJob = async () => {
    stopPolling();
    setCancellingJob(true);
    try {
      if (activeJobId && probeResult) {
        await cancelSliceJob(probeResult.baseUrl, activeJobId);
      }
    } catch {
      // 任务可能刚好终态，忽略取消错误直接回到 Step 2 保留原输入
    } finally {
      if (!unmountedRef.current) {
        setCancellingJob(false);
        setActiveJobId(null);
        setAsyncPhase('idle');
        onShowToast('已取消场景切分');
      }
    }
  };

  const handleNextFromStep2 = async () => {
    setStep2Error(null);

    if (slicePath === 'builtin') {
      const spec = BUILTIN_FILM_SPECS.find((b) => b.id === selectedBuiltinId);
      if (!spec) {
        setStep2Error('请选择一个内置影片包。');
        return;
      }
      const normalized = parseImportJsonPackage(spec.data, spec.title);
      setPreviewMovieData(spec.data);
      setPreviewV2(normalized.ok ? normalized.data.normalizedV2 : null);
      setPreviewSource('builtin');
      setPreviewFilmId(spec.id);
      setPreviewUsedLetter(false);
      setExpandAllScenes(false);
      setShowRawJson(false);
      setStep(2);
      return;
    }

    if (slicePath === 'lan_api') {
      if (lanSubMode === 'direct' && selectedLanMovie && probeResult) {
        setBusyStep2(true);
        try {
          const rawPkg = await fetchLanMoviePackage(
            probeResult.baseUrl,
            selectedLanMovie.dataUrl
          );
          if (unmountedRef.current) return;
          const parsed = parseImportJsonPackage(
            rawPkg,
            titleInput.trim() || selectedLanMovie.title
          );
          if (!parsed.ok) {
            setStep2Error(parsed.error);
            return;
          }
          setPreviewMovieData(parsed.data.movieData);
          setPreviewV2(parsed.data.normalizedV2);
          setPreviewSource('api');
          setPreviewFilmId(
            localVideoRelPath || localAudioRelPath
              ? draftFilmId
              : slugifyMovieId(parsed.data.movieData.title)
          );
          setPreviewUsedLetter(parsed.data.usedLegacyLetter);
          setExpandAllScenes(false);
          setShowRawJson(false);
          setStep(2);
        } catch (e) {
          setStep2Error(
            e instanceof Error ? e.message : '拉取局域网影片 JSON 失败'
          );
        } finally {
          if (!unmountedRef.current) setBusyStep2(false);
        }
        return;
      }

      await startOnlineSliceJob();
      return;
    }

    if (slicePath === 'json') {
      const parsed = parseImportJsonPackage(jsonText, titleInput.trim() || undefined);
      if (!parsed.ok) {
        setStep2Error(parsed.error);
        return;
      }
      setPreviewMovieData(parsed.data.movieData);
      setPreviewV2(parsed.data.normalizedV2);
      setPreviewSource('api');
      setPreviewFilmId(
        localVideoRelPath || localAudioRelPath
          ? draftFilmId
          : slugifyMovieId(parsed.data.movieData.title)
      );
      setPreviewUsedLetter(parsed.data.usedLegacyLetter);
      setExpandAllScenes(false);
      setShowRawJson(false);
      setStep(2);
      return;
    }

    // slicePath === 'srt'
    if (!titleInput.trim()) {
      setStep2Error('请先返回 Step 1 填写影片名称后再切分本地 SRT。');
      return;
    }
    if (!offlineSrtText.trim()) {
      setStep2Error('请粘贴或选择本地 .srt 字幕文件。');
      return;
    }
    const enCues = parseClientSrt(offlineSrtText);
    const mergedCues = lanZhSrtText.trim()
      ? mergeClientChineseCues(
          enCues,
          parseClientSrt(lanZhSrtText, { allowChineseOnly: true })
        )
      : enCues;
    const splitRes = splitClientScenes(mergedCues, {
      title: titleInput.trim(),
      movieId: draftFilmId,
    });
    if (!splitRes.ok) {
      setStep2Error(splitRes.error);
      return;
    }
    setPreviewMovieData(splitRes.data.movieData);
    setPreviewV2(splitRes.data.normalizedV2);
    setPreviewSource('srt');
    setPreviewFilmId(draftFilmId);
    setPreviewUsedLetter(false);
    setExpandAllScenes(false);
    setShowRawJson(false);
    setStep(2);
  };

  const isExistingBuiltin =
    previewSource === 'builtin' && existingSet.has(previewFilmId);

  const handleConfirmBuild = async () => {
    if (!previewMovieData) return;
    setConfirmingImport(true);
    try {
      const finalFilmId =
        previewSource === 'builtin'
          ? previewFilmId
          : localVideoRelPath || localAudioRelPath
            ? draftFilmId
            : previewFilmId;

      committedRef.current = true;
      await onConfirmImport({
        filmId: finalFilmId,
        source: previewSource,
        movieData: previewMovieData,
        mediaSource,
        localVideoRelPath: mediaSource === 'local' ? localVideoRelPath : undefined,
        localAudioRelPath: mediaSource === 'local' ? localAudioRelPath : undefined,
        localVideoName: mediaSource === 'local' ? localVideoName : undefined,
        localAudioName: mediaSource === 'local' ? localAudioName : undefined,
        lanVideoUrl: lanVideoUrl.trim() || undefined,
        lanAudioUrl: lanAudioUrl.trim() || undefined,
        switchExistingBuiltinId: isExistingBuiltin ? previewFilmId : undefined,
      });
      onClose();
    } catch (e) {
      committedRef.current = false;
      onShowToast(
        `建片失败：${e instanceof Error ? e.message : String(e)}`
      );
    } finally {
      if (!unmountedRef.current) setConfirmingImport(false);
    }
  };

  const rawJsonSnippet = useMemo(() => {
    if (!previewV2) return '';
    const full = JSON.stringify(previewV2, null, 2);
    if (full.length <= 2000) return full;
    return `${full.slice(0, 2000)}\n...（已省略剩余 ${full.length - 2000} 字符）`;
  }, [previewV2]);

  const stageProgressPct = useMemo(() => {
    if (jobProgress.totalBatches > 0) {
      return Math.min(
        98,
        Math.max(
          15,
          Math.round(
            (jobProgress.completedBatches / jobProgress.totalBatches) * 100
          )
        )
      );
    }
    if (jobProgress.stage === 'parsing') return 25;
    if (jobProgress.stage === 'splitting') return 55;
    if (jobProgress.stage === 'ai_enriching') return 85;
    return 100;
  }, [jobProgress]);

  const stageDescText = useMemo(() => {
    if (jobProgress.stage === 'parsing') return '正在解析与清洗双语字幕…';
    if (jobProgress.stage === 'splitting') return '正在按语境停顿智能切分场景…';
    if (jobProgress.stage === 'ai_enriching') {
      return jobProgress.totalBatches > 0
        ? `正在 AI 增强场景摘要与核心表达（${jobProgress.completedBatches}/${jobProgress.totalBatches} 批）…`
        : '正在 AI 增强场景摘要与核心表达…';
    }
    return '切片完成，正在载入预览…';
  }, [jobProgress]);

  const canAiEnrich = Boolean(probeResult?.health.capabilities.ai);
  const isLargeFileCopying =
    busyPick !== null && copyingBytes >= LARGE_FILE_THRESHOLD_BYTES;

  const footer =
    asyncPhase !== 'idle' ? null : step === 0 ? (
      <AppPressable
        disabled={busyPick !== null || probingLan}
        onPress={handleNextFromStep1}
        accessibilityLabel="进入下一步场景切片"
        style={[
          styles.footerPrimaryBtn,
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
          下一步：场景切片
        </Text>
      </AppPressable>
    ) : step === 1 ? (
      <View style={styles.footerRow}>
        <AppPressable
          disabled={busyStep2}
          onPress={() => {
            setStep2Error(null);
            setStep(0);
          }}
          accessibilityLabel="返回上一步媒资片名"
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
            上一步
          </Text>
        </AppPressable>

        <AppPressable
          disabled={busyStep2}
          onPress={handleNextFromStep2}
          accessibilityLabel={
            slicePath === 'lan_api' && lanSubMode === 'slice'
              ? '开始在线切分'
              : '下一步预览场景'
          }
          style={[
            styles.footerDoneBtn,
            {
              backgroundColor: theme.colors.primary.bg,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          {busyStep2 ? (
            <ActivityIndicator color={theme.colors.text.onPrimary} />
          ) : null}
          <Text
            style={{
              color: theme.colors.text.onPrimary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.extrabold,
            }}
          >
            {slicePath === 'lan_api' && lanSubMode === 'slice'
              ? '开始在线切分'
              : '下一步：预览场景'}
          </Text>
        </AppPressable>
      </View>
    ) : (
      <View style={styles.footerRow}>
        <AppPressable
          disabled={confirmingImport}
          onPress={() => setStep(1)}
          accessibilityLabel="返回上一步修改切片"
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
            上一步
          </Text>
        </AppPressable>

        <AppPressable
          disabled={!previewMovieData || confirmingImport}
          onPress={handleConfirmBuild}
          accessibilityLabel={
            isExistingBuiltin ? '切换到这部内置影片' : '确认建片并开始学习'
          }
          style={[
            styles.footerDoneBtn,
            {
              backgroundColor: theme.colors.primary.bg,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          {confirmingImport ? (
            <ActivityIndicator color={theme.colors.text.onPrimary} />
          ) : null}
          <Text
            style={{
              color: theme.colors.text.onPrimary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.extrabold,
            }}
          >
            {isExistingBuiltin ? '切换到这部影片' : '确认建片并开始学习'}
          </Text>
        </AppPressable>
      </View>
    );

  const visibleScenes = useMemo(() => {
    if (!previewMovieData) return [];
    if (expandAllScenes || previewMovieData.scenes.length <= 8) {
      return previewMovieData.scenes;
    }
    return previewMovieData.scenes.slice(0, 8);
  }, [expandAllScenes, previewMovieData]);

  return (
    <BottomSheetModal
      visible={visible}
      title="导入新影片"
      subtitle="支持内置包、局域网服务切片、字幕 JSON 与本地离线 SRT"
      onClose={handleSafeClose}
      maxHeightRatio={0.92}
      scrollable
      footer={footer}
    >
      <StepBar
        steps={IMPORT_STEPS}
        currentIndex={step}
        onSelectStep={
          asyncPhase === 'idle'
            ? (idx) => {
                if (idx <= step) setStep(idx as 0 | 1 | 2);
              }
            : undefined
        }
      />

      {/* Async Slicing Progress / Error Overlay inside Sheet */}
      {asyncPhase === 'slicing' ? (
        <View
          style={[
            styles.asyncCard,
            {
              backgroundColor: theme.colors.surface.raised,
              borderColor: theme.colors.border.default,
              borderRadius: theme.radius.xl,
            },
          ]}
        >
          <ActivityIndicator size="large" color={theme.colors.primary.bg} />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.lg,
              fontWeight: theme.font.weight.extrabold,
              marginTop: 14,
            }}
          >
            正在切分场景…
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.sm,
              textAlign: 'center',
              marginTop: 6,
            }}
          >
            {stageDescText}
          </Text>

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
                  width: `${stageProgressPct}%`,
                  backgroundColor: theme.colors.primary.bg,
                  borderRadius: theme.radius.full,
                },
              ]}
            />
          </View>

          <Text
            style={{
              color: theme.colors.text.muted,
              fontSize: theme.font.size.xs,
              fontVariant: ['tabular-nums'],
              marginTop: 8,
            }}
          >
            已耗时 {formatMs(sliceElapsedSec * 1000)} · 请保持局域网连接
          </Text>

          <AppPressable
            disabled={cancellingJob}
            onPress={handleCancelSliceJob}
            accessibilityLabel="取消场景切分"
            style={[
              styles.cancelSliceBtn,
              {
                backgroundColor: theme.colors.surface.elevated,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            {cancellingJob ? (
              <ActivityIndicator size="small" color={theme.colors.text.primary} />
            ) : (
              <Ionicons
                name="close-circle-outline"
                size={18}
                color={theme.colors.text.primary}
              />
            )}
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.sm,
                fontWeight: theme.font.weight.semibold,
              }}
            >
              取消切分
            </Text>
          </AppPressable>
        </View>
      ) : asyncPhase === 'failed' ? (
        <View
          style={[
            styles.asyncCard,
            {
              backgroundColor: theme.colors.error.softBg,
              borderColor: theme.colors.error.softBorder,
              borderRadius: theme.radius.xl,
            },
          ]}
        >
          <Ionicons
            name="warning-outline"
            size={32}
            color={theme.colors.error.fg}
          />
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.lg,
              fontWeight: theme.font.weight.extrabold,
              marginTop: 10,
            }}
          >
            场景切分失败
          </Text>
          <Text
            style={{
              color: theme.colors.error.fg,
              fontSize: theme.font.size.sm,
              lineHeight: 20,
              textAlign: 'center',
              marginTop: 6,
            }}
          >
            {sliceErrorMessage ?? '切片任务执行失败，请重试。'}
          </Text>
          <Text
            style={{
              color: theme.colors.text.secondary,
              fontSize: theme.font.size.xs,
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            本次失败未写入任何脏影片记录，现有影片库不受影响。
          </Text>

          <View style={styles.errorActionRow}>
            <AppPressable
              onPress={() => {
                setAsyncPhase('idle');
                setSliceErrorMessage(null);
              }}
              accessibilityLabel="返回修改字幕与参数"
              style={[
                styles.errorActionBtn,
                {
                  backgroundColor: theme.colors.surface.elevated,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.semibold,
                }}
              >
                返回修改
              </Text>
            </AppPressable>
            <AppPressable
              onPress={startOnlineSliceJob}
              accessibilityLabel="重新发起在线切分"
              style={[
                styles.errorActionBtn,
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
                重新切分
              </Text>
            </AppPressable>
          </View>
        </View>
      ) : step === 0 ? (
        /* ---------- STEP 1: 媒资与片名 ---------- */
        <View>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontSize: theme.font.size.sm,
              fontWeight: theme.font.weight.bold,
              marginBottom: 6,
            }}
          >
            影片名称
          </Text>
          <TextInput
            value={titleInput}
            onChangeText={setTitleInput}
            placeholder="例如：爱在黎明破晓前（选内置包或局域网影片可自动回填）"
            placeholderTextColor={theme.colors.text.muted}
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
            accessibilityLabel="影片名称输入框"
          />

          <View
            accessibilityRole="tablist"
            style={[
              styles.segmented,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                marginTop: 6,
              },
            ]}
          >
            {(
              [
                { key: 'local', label: '手机本地文件' },
                { key: 'lan', label: '局域网直连' },
              ] as const
            ).map((tab) => {
              const active = mediaSource === tab.key;
              return (
                <AppPressable
                  key={tab.key}
                  disabled={busyPick !== null}
                  onPress={() => {
                    setMediaSource(tab.key);
                    setStep1Error(null);
                  }}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.label}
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
                    {tab.label}
                  </Text>
                </AppPressable>
              );
            })}
          </View>

          {step1Error ? (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={step1Error}
              dismissible
              onDismiss={() => setStep1Error(null)}
              style={{ marginTop: theme.space[3] }}
            />
          ) : null}

          {step1Notice ? (
            <StatusBanner
              tone="success"
              icon="checkmark"
              message={step1Notice}
              dismissible
              onDismiss={() => setStep1Notice(null)}
              style={{ marginTop: theme.space[3] }}
            />
          ) : null}

          {mediaSource === 'local' ? (
            <View style={{ marginTop: theme.space[3] }}>
              <Text
                style={{
                  color: theme.colors.text.secondary,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginBottom: theme.space[3],
                }}
              >
                可选先跳过媒资体验字幕，或现在导入 H.264+AAC 的 MP4/M4A 离线可用。
              </Text>

              <AppPressable
                disabled={busyPick !== null}
                onPress={() => handlePickLocalMedia('video')}
                accessibilityLabel="选择本地视频 MP4"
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
                    选择本地视频 (.mp4)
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
                      : localVideoName ?? '可选，点击从系统文件导入'}
                  </Text>
                </View>
                {busyPick === 'video' ? (
                  <ActivityIndicator color={theme.colors.primary.bg} />
                ) : localVideoRelPath ? (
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
                accessibilityLabel="选择本地音频 M4A 或 MP3"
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
                      : localAudioName ?? '可选，用于通勤后台磨耳朵'}
                  </Text>
                </View>
                {busyPick === 'audio' ? (
                  <ActivityIndicator color={theme.colors.success.solidBg} />
                ) : localAudioRelPath ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={theme.colors.success.solidBg}
                  />
                ) : null}
              </AppPressable>

              {isLargeFileCopying ? (
                <StatusBanner
                  tone="info"
                  icon="information-circle-outline"
                  message={`文件较大（${formatBytes(copyingBytes)}），正在安全复制至 App 离线目录（原子写入防损坏），请保持亮屏勿切出…`}
                  style={{ marginTop: theme.space[2] }}
                />
              ) : null}
            </View>
          ) : (
            <View style={{ marginTop: theme.space[3] }}>
              {/* LAN Host Probe Card */}
              <View
                style={[
                  styles.probeCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                  }}
                >
                  局域网服务地址（一键发现影片与流地址）
                </Text>

                <View style={styles.probeRow}>
                  <TextInput
                    value={lanHostInput}
                    onChangeText={setLanHostInput}
                    placeholder="http://192.168.1.x:3001"
                    placeholderTextColor={theme.colors.text.muted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={[
                      styles.input,
                      styles.probeInput,
                      {
                        backgroundColor: theme.colors.surface.canvas,
                        borderColor: theme.colors.border.default,
                        borderRadius: theme.radius.md,
                        color: theme.colors.text.primary,
                        fontSize: theme.font.size.sm,
                      },
                    ]}
                    accessibilityLabel="局域网服务主机地址输入框"
                  />
                  <AppPressable
                    disabled={probingLan}
                    onPress={handleProbeLanHost}
                    accessibilityLabel="检测连接局域网服务"
                    style={[
                      styles.probeBtn,
                      {
                        backgroundColor: theme.colors.primary.bg,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    {probingLan ? (
                      <ActivityIndicator color={theme.colors.text.onPrimary} />
                    ) : (
                      <Text
                        style={{
                          color: theme.colors.text.onPrimary,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.extrabold,
                        }}
                      >
                        检测连接
                      </Text>
                    )}
                  </AppPressable>
                </View>

                {probeResult ? (
                  <View style={{ marginTop: theme.space[2], gap: 8 }}>
                    <StatusBanner
                      tone="success"
                      icon="checkmark-circle"
                      message={
                        `已连接服务 v${probeResult.health.version} · 支持流媒体` +
                        (probeResult.health.capabilities.asyncSliceApi
                          ? ' / 在线切片'
                          : '') +
                        (probeResult.health.capabilities.ai ? ' / AI 增强' : '')
                      }
                    />

                    {probeResult.movies.length > 0 ? (
                      <View style={{ gap: 8, marginTop: 4 }}>
                        <Text
                          style={{
                            color: theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                          }}
                        >
                          服务端可用影片（点一下自动回填片名与流地址）
                        </Text>
                        {probeResult.movies.map((m) => {
                          const selected = selectedLanMovie?.slug === m.slug;
                          return (
                            <AppPressable
                              key={m.slug}
                              onPress={() => handleSelectLanMovie(m)}
                              accessibilityLabel={`选用服务端影片 ${m.title}`}
                              accessibilityState={{ selected }}
                              style={[
                                styles.lanMovieCard,
                                {
                                  backgroundColor: theme.colors.surface.elevated,
                                  borderColor: selected
                                    ? theme.colors.primary.bg
                                    : theme.colors.border.default,
                                  borderRadius: theme.radius.md,
                                },
                              ]}
                            >
                              <View style={styles.pickTextWrap}>
                                <Text
                                  style={{
                                    color: theme.colors.text.primary,
                                    fontSize: theme.font.size.sm,
                                    fontWeight: theme.font.weight.bold,
                                  }}
                                  numberOfLines={1}
                                >
                                  {m.title}
                                </Text>
                                <Text
                                  style={{
                                    color: theme.colors.text.secondary,
                                    fontSize: theme.font.size.xs,
                                    fontVariant: ['tabular-nums'],
                                    marginTop: 2,
                                  }}
                                  numberOfLines={1}
                                >
                                  {m.totalScenes} 场 · {m.totalCues} 句
                                  {m.media.videoUrl ? ' · 视频就绪' : ''}
                                  {m.media.audioUrl ? ' · 音频就绪' : ''}
                                </Text>
                              </View>
                              {selected ? (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={20}
                                  color={theme.colors.primary.bg}
                                />
                              ) : (
                                <Text
                                  style={{
                                    color: theme.colors.primary.bg,
                                    fontSize: theme.font.size.xs,
                                    fontWeight: theme.font.weight.bold,
                                  }}
                                >
                                  选用
                                </Text>
                              )}
                            </AppPressable>
                          );
                        })}
                      </View>
                    ) : (
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          lineHeight: 18,
                        }}
                      >
                        服务端 data/ 目录暂无现成影片 JSON，可继续填写流地址并在下一步在线切分。
                      </Text>
                    )}
                  </View>
                ) : null}

                {probeError ? (
                  <StatusBanner
                    tone="error"
                    icon="warning-outline"
                    message={`连接失败：${probeError}（请确认手机与电脑在同一 Wi-Fi 且 server 已启动）`}
                    actionLabel="重试"
                    onAction={handleProbeLanHost}
                    style={{ marginTop: theme.space[2] }}
                  />
                ) : null}
              </View>

              {/* Manual Stream Inputs */}
              <View style={{ marginTop: theme.space[3] }}>
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.bold,
                    marginBottom: 6,
                  }}
                >
                  视频流地址（局域网直连必填）
                </Text>
                <TextInput
                  value={lanVideoUrl}
                  onChangeText={setLanVideoUrl}
                  placeholder="http://192.168.1.x:3001/media/movie.mp4"
                  placeholderTextColor={theme.colors.text.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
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
                  value={lanAudioUrl}
                  onChangeText={setLanAudioUrl}
                  placeholder="http://192.168.1.x:3001/media/movie.m4a"
                  placeholderTextColor={theme.colors.text.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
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
                />
              </View>
            </View>
          )}
        </View>
      ) : step === 1 ? (
        /* ---------- STEP 2: 场景切片来源 ---------- */
        <View style={{ gap: 10 }}>
          {step2Error ? (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={step2Error}
              dismissible
              onDismiss={() => setStep2Error(null)}
            />
          ) : null}

          {PATH_OPTIONS.map((opt) => {
            const selected = slicePath === opt.key;
            return (
              <View key={opt.key}>
                <AppPressable
                  onPress={() => {
                    setSlicePath(opt.key);
                    setStep2Error(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={opt.title}
                  accessibilityState={{ checked: selected, selected }}
                  style={[
                    styles.pathCard,
                    {
                      backgroundColor: theme.colors.surface.raised,
                      borderColor: selected
                        ? theme.colors.primary.bg
                        : theme.colors.border.default,
                      borderRadius: theme.radius.lg,
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={22}
                    color={
                      selected
                        ? theme.colors.primary.bg
                        : theme.colors.text.secondary
                    }
                  />
                  <View style={styles.pickTextWrap}>
                    <Text
                      style={{
                        color: theme.colors.text.primary,
                        fontSize: theme.font.size.sm,
                        fontWeight: theme.font.weight.bold,
                      }}
                    >
                      {opt.title}
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        marginTop: 2,
                      }}
                    >
                      {opt.subtitle}
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                    size={20}
                    color={
                      selected
                        ? theme.colors.primary.bg
                        : theme.colors.text.muted
                    }
                  />
                </AppPressable>

                {/* Inline Expanded Panel for Selected Path */}
                {selected ? (
                  <View
                    style={[
                      styles.pathExpandPanel,
                      {
                        backgroundColor: theme.colors.surface.elevated,
                        borderColor: theme.colors.border.subtle,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    {opt.key === 'builtin' ? (
                      <View style={{ gap: 8 }}>
                        {BUILTIN_FILM_SPECS.map((spec) => {
                          const isSpecSelected = selectedBuiltinId === spec.id;
                          const alreadyLoaded = existingSet.has(spec.id);
                          return (
                            <AppPressable
                              key={spec.id}
                              onPress={() => setSelectedBuiltinId(spec.id)}
                              accessibilityLabel={`选择内置影片 ${spec.title}`}
                              accessibilityState={{ selected: isSpecSelected }}
                              style={[
                                styles.lanMovieCard,
                                {
                                  backgroundColor: theme.colors.surface.raised,
                                  borderColor: isSpecSelected
                                    ? theme.colors.primary.bg
                                    : theme.colors.border.default,
                                  borderRadius: theme.radius.md,
                                },
                              ]}
                            >
                              <View style={styles.pickTextWrap}>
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
                              {alreadyLoaded ? (
                                <Text
                                  style={{
                                    color: theme.colors.success.fg,
                                    fontSize: theme.font.size.xs,
                                    fontWeight: theme.font.weight.bold,
                                  }}
                                >
                                  已在库中
                                </Text>
                              ) : null}
                            </AppPressable>
                          );
                        })}

                        {existingSet.has(selectedBuiltinId) ? (
                          <StatusBanner
                            tone="info"
                            icon="information-circle-outline"
                            message="该片已在影片库中，确认后将直接切换过去，不重复建片。"
                          />
                        ) : null}
                      </View>
                    ) : opt.key === 'lan_api' ? (
                      <View style={{ gap: 10 }}>
                        {!probeResult ? (
                          <StatusBanner
                            tone="warning"
                            icon="information-circle-outline"
                            message="尚未连接局域网服务。请先返回 Step 1 检测连接电脑端 server。"
                            actionLabel="去连接"
                            onAction={() => {
                              setMediaSource('lan');
                              setStep(0);
                            }}
                          />
                        ) : (
                          <>
                            {selectedLanMovie ? (
                              <View style={styles.subModeRow}>
                                <AppPressable
                                  onPress={() => setLanSubMode('direct')}
                                  accessibilityLabel="直取服务端现成切片包"
                                  accessibilityState={{
                                    selected: lanSubMode === 'direct',
                                  }}
                                  style={[
                                    styles.subModeChip,
                                    {
                                      backgroundColor:
                                        lanSubMode === 'direct'
                                          ? theme.colors.primary.softBg
                                          : theme.colors.surface.raised,
                                      borderColor:
                                        lanSubMode === 'direct'
                                          ? theme.colors.primary.softBorder
                                          : theme.colors.border.default,
                                      borderRadius: theme.radius.full,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color:
                                        lanSubMode === 'direct'
                                          ? theme.colors.primary.bg
                                          : theme.colors.text.secondary,
                                      fontSize: theme.font.size.xs,
                                      fontWeight: theme.font.weight.bold,
                                    }}
                                  >
                                    直取现成 JSON
                                  </Text>
                                </AppPressable>

                                <AppPressable
                                  onPress={() => setLanSubMode('slice')}
                                  accessibilityLabel="自定义上传 SRT 在线切分"
                                  accessibilityState={{
                                    selected: lanSubMode === 'slice',
                                  }}
                                  style={[
                                    styles.subModeChip,
                                    {
                                      backgroundColor:
                                        lanSubMode === 'slice'
                                          ? theme.colors.primary.softBg
                                          : theme.colors.surface.raised,
                                      borderColor:
                                        lanSubMode === 'slice'
                                          ? theme.colors.primary.softBorder
                                          : theme.colors.border.default,
                                      borderRadius: theme.radius.full,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color:
                                        lanSubMode === 'slice'
                                          ? theme.colors.primary.bg
                                          : theme.colors.text.secondary,
                                      fontSize: theme.font.size.xs,
                                      fontWeight: theme.font.weight.bold,
                                    }}
                                  >
                                    上传 SRT 远程切分
                                  </Text>
                                </AppPressable>
                              </View>
                            ) : null}

                            {lanSubMode === 'direct' && selectedLanMovie ? (
                              <StatusBanner
                                tone="success"
                                icon="checkmark-circle"
                                message={`已就绪：将直接从 ${selectedLanMovie.dataUrl} 拉取《${selectedLanMovie.title}》（${selectedLanMovie.totalScenes} 场 · ${selectedLanMovie.totalCues} 句）`}
                              />
                            ) : (
                              <View style={{ gap: 8 }}>
                                <View style={styles.toolbarRow}>
                                  <Text
                                    style={{
                                      color: theme.colors.text.primary,
                                      fontSize: theme.font.size.xs,
                                      fontWeight: theme.font.weight.bold,
                                      flex: 1,
                                    }}
                                  >
                                    主字幕 SRT（双语或纯英文）
                                  </Text>
                                  <AppPressable
                                    onPress={() =>
                                      pickTextFile((txt) => setLanSrtText(txt))
                                    }
                                    accessibilityLabel="选择主 SRT 文件"
                                    style={[
                                      styles.miniToolBtn,
                                      {
                                        backgroundColor:
                                          theme.colors.surface.raised,
                                        borderRadius: theme.radius.sm,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={{
                                        color: theme.colors.primary.bg,
                                        fontSize: theme.font.size.xs,
                                        fontWeight: theme.font.weight.bold,
                                      }}
                                    >
                                      选 .srt 文件
                                    </Text>
                                  </AppPressable>
                                </View>

                                <TextInput
                                  multiline
                                  textAlignVertical="top"
                                  value={lanSrtText}
                                  onChangeText={setLanSrtText}
                                  placeholder="粘贴 SRT 原文或点击上方选择 .srt 文件…"
                                  placeholderTextColor={theme.colors.text.muted}
                                  autoCapitalize="none"
                                  autoCorrect={false}
                                  style={[
                                    styles.multilineInput,
                                    {
                                      backgroundColor:
                                        theme.colors.surface.canvas,
                                      borderColor: theme.colors.border.default,
                                      borderRadius: theme.radius.md,
                                      color: theme.colors.text.primary,
                                      fontFamily: theme.font.family.mono,
                                      fontSize: theme.font.size.xs,
                                    },
                                  ]}
                                />

                                <AppPressable
                                  onPress={() =>
                                    setShowLanZhSrt((prev) => !prev)
                                  }
                                  accessibilityLabel="展开或收起可选独立中文 SRT"
                                  style={styles.collapseRow}
                                >
                                  <Text
                                    style={{
                                      color: theme.colors.text.secondary,
                                      fontSize: theme.font.size.xs,
                                      flex: 1,
                                    }}
                                  >
                                    可选：补充独立中文字幕 SRT（双轨合并）
                                  </Text>
                                  <Ionicons
                                    name={
                                      showLanZhSrt
                                        ? 'chevron-up'
                                        : 'chevron-down'
                                    }
                                    size={16}
                                    color={theme.colors.text.secondary}
                                  />
                                </AppPressable>

                                {showLanZhSrt ? (
                                  <TextInput
                                    multiline
                                    textAlignVertical="top"
                                    value={lanZhSrtText}
                                    onChangeText={setLanZhSrtText}
                                    placeholder="可选粘贴独立中文 SRT 文本…"
                                    placeholderTextColor={theme.colors.text.muted}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    style={[
                                      styles.multilineInput,
                                      {
                                        minHeight: 90,
                                        backgroundColor:
                                          theme.colors.surface.canvas,
                                        borderColor:
                                          theme.colors.border.default,
                                        borderRadius: theme.radius.md,
                                        color: theme.colors.text.primary,
                                        fontFamily: theme.font.family.mono,
                                        fontSize: theme.font.size.xs,
                                      },
                                    ]}
                                  />
                                ) : null}

                                <View style={styles.paramRow}>
                                  <Text
                                    style={{
                                      color: theme.colors.text.secondary,
                                      fontSize: theme.font.size.xs,
                                      flex: 1,
                                    }}
                                  >
                                    目标场景数（5–60，默认 25）
                                  </Text>
                                  <TextInput
                                    value={lanTargetScenes}
                                    onChangeText={setLanTargetScenes}
                                    keyboardType="number-pad"
                                    style={[
                                      styles.targetInput,
                                      {
                                        backgroundColor:
                                          theme.colors.surface.canvas,
                                        borderColor:
                                          theme.colors.border.default,
                                        borderRadius: theme.radius.sm,
                                        color: theme.colors.text.primary,
                                        fontSize: theme.font.size.sm,
                                        fontVariant: ['tabular-nums'],
                                      },
                                    ]}
                                  />
                                </View>

                                {/* AI Enrich Toggle: strictly gated by health.capabilities.ai */}
                                <AppPressable
                                  visualDisabled={!canAiEnrich}
                                  onPress={() => {
                                    if (!canAiEnrich) {
                                      onShowToast(
                                        '服务端未配置 OPENAI_API_KEY，将使用规则切片'
                                      );
                                      return;
                                    }
                                    setLanUseAi((v) => !v);
                                  }}
                                  accessibilityLabel="开启 AI 增强场景摘要与核心表达"
                                  accessibilityState={{
                                    checked: canAiEnrich && lanUseAi,
                                  }}
                                  style={[
                                    styles.aiRow,
                                    {
                                      backgroundColor: theme.colors.surface.raised,
                                      borderColor:
                                        canAiEnrich && lanUseAi
                                          ? theme.colors.success.softBorder
                                          : theme.colors.border.default,
                                      borderRadius: theme.radius.md,
                                    },
                                  ]}
                                >
                                  <View style={styles.pickTextWrap}>
                                    <Text
                                      style={{
                                        color: theme.colors.text.primary,
                                        fontSize: theme.font.size.xs,
                                        fontWeight: theme.font.weight.bold,
                                      }}
                                    >
                                      AI 增强（生成场景摘要与核心表达）
                                    </Text>
                                    <Text
                                      style={{
                                        color: theme.colors.text.secondary,
                                        fontSize: theme.font.size.xs,
                                        marginTop: 2,
                                      }}
                                    >
                                      {canAiEnrich
                                        ? lanUseAi
                                          ? '已开启：将调用服务端 AI 生成每场核心表达'
                                          : '已就绪：点击开启 AI 增强切片'
                                        : '服务端未配置 AI 密钥，将使用规则切片'}
                                    </Text>
                                  </View>
                                  <Ionicons
                                    name={
                                      !canAiEnrich
                                        ? 'lock-closed'
                                        : lanUseAi
                                          ? 'checkmark-circle'
                                          : 'ellipse-outline'
                                    }
                                    size={20}
                                    color={
                                      canAiEnrich && lanUseAi
                                        ? theme.colors.success.solidBg
                                        : theme.colors.text.muted
                                    }
                                  />
                                </AppPressable>
                              </View>
                            )}
                          </>
                        )}
                      </View>
                    ) : opt.key === 'json' ? (
                      <View style={{ gap: 8 }}>
                        <View style={styles.toolbarRow}>
                          <AppPressable
                            onPress={() =>
                              pickTextFile((txt) => setJsonText(txt))
                            }
                            accessibilityLabel="选择本地 JSON 文件"
                            style={[
                              styles.miniToolBtn,
                              {
                                backgroundColor: theme.colors.surface.raised,
                                borderRadius: theme.radius.sm,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: theme.colors.primary.bg,
                                fontSize: theme.font.size.xs,
                                fontWeight: theme.font.weight.bold,
                              }}
                            >
                              选 .json 文件
                            </Text>
                          </AppPressable>
                          <AppPressable
                            onPress={() => setJsonText(SAMPLE_IMPORT_JSON)}
                            accessibilityLabel="填入示例 JSON"
                            style={[
                              styles.miniToolBtn,
                              {
                                backgroundColor: theme.colors.surface.raised,
                                borderRadius: theme.radius.sm,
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
                              填入示例 JSON
                            </Text>
                          </AppPressable>
                          {jsonText.length > 0 ? (
                            <AppPressable
                              onPress={() => setJsonText('')}
                              accessibilityLabel="清空 JSON 输入"
                              style={styles.miniToolBtn}
                            >
                              <Text
                                style={{
                                  color: theme.colors.text.secondary,
                                  fontSize: theme.font.size.xs,
                                }}
                              >
                                清空
                              </Text>
                            </AppPressable>
                          ) : null}
                        </View>

                        <TextInput
                          multiline
                          textAlignVertical="top"
                          value={jsonText}
                          onChangeText={setJsonText}
                          placeholder='粘贴标准 MovieSlicePackageV2 / v1 JSON 或含 letter: "A" 的场景数组…'
                          placeholderTextColor={theme.colors.text.muted}
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={[
                            styles.multilineInput,
                            {
                              backgroundColor: theme.colors.surface.canvas,
                              borderColor: theme.colors.border.default,
                              borderRadius: theme.radius.md,
                              color: theme.colors.text.primary,
                              fontFamily: theme.font.family.mono,
                              fontSize: theme.font.size.xs,
                            },
                          ]}
                        />
                        <Text
                          style={{
                            color: theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                            lineHeight: 18,
                          }}
                        >
                          支持标准整数 scene_no，同时向下兼容旧版 letter（&quot;A&quot;–&quot;Z&quot; 自动转 1–26）与 v1 Movie100LSData。
                        </Text>
                      </View>
                    ) : (
                      <View style={{ gap: 8 }}>
                        <View style={styles.toolbarRow}>
                          <AppPressable
                            onPress={() =>
                              pickTextFile((txt) => setOfflineSrtText(txt))
                            }
                            accessibilityLabel="选择本地 SRT 文件"
                            style={[
                              styles.miniToolBtn,
                              {
                                backgroundColor: theme.colors.surface.raised,
                                borderRadius: theme.radius.sm,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: theme.colors.primary.bg,
                                fontSize: theme.font.size.xs,
                                fontWeight: theme.font.weight.bold,
                              }}
                            >
                              选 .srt 文件
                            </Text>
                          </AppPressable>
                          <AppPressable
                            onPress={() => {
                              setOfflineSrtText(SAMPLE_IMPORT_SRT);
                              if (!titleInput.trim()) {
                                setTitleInput('清晨火车（离线示例）');
                              }
                            }}
                            accessibilityLabel="填入示例 SRT"
                            style={[
                              styles.miniToolBtn,
                              {
                                backgroundColor: theme.colors.surface.raised,
                                borderRadius: theme.radius.sm,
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
                              填入示例 SRT
                            </Text>
                          </AppPressable>
                          {offlineSrtText.length > 0 ? (
                            <AppPressable
                              onPress={() => setOfflineSrtText('')}
                              accessibilityLabel="清空 SRT 输入"
                              style={styles.miniToolBtn}
                            >
                              <Text
                                style={{
                                  color: theme.colors.text.secondary,
                                  fontSize: theme.font.size.xs,
                                }}
                              >
                                清空
                              </Text>
                            </AppPressable>
                          ) : null}
                        </View>

                        <TextInput
                          multiline
                          textAlignVertical="top"
                          value={offlineSrtText}
                          onChangeText={setOfflineSrtText}
                          placeholder="粘贴双语或英文 SRT 字幕文本…"
                          placeholderTextColor={theme.colors.text.muted}
                          autoCapitalize="none"
                          autoCorrect={false}
                          style={[
                            styles.multilineInput,
                            {
                              backgroundColor: theme.colors.surface.canvas,
                              borderColor: theme.colors.border.default,
                              borderRadius: theme.radius.md,
                              color: theme.colors.text.primary,
                              fontFamily: theme.font.family.mono,
                              fontSize: theme.font.size.xs,
                            },
                          ]}
                        />
                        <Text
                          style={{
                            color: theme.colors.text.secondary,
                            fontSize: theme.font.size.xs,
                            lineHeight: 18,
                          }}
                        >
                          离线按 &gt;8 秒静音停顿或单场上限自动分场，并自动清洗字幕组水印与纯中文注释。
                        </Text>
                      </View>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        /* ---------- STEP 3: 场景预览与确认建片 ---------- */
        <View>
          {previewMovieData ? (
            <>
              <View
                style={[
                  styles.summaryCard,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderColor: theme.colors.border.default,
                    borderRadius: theme.radius.lg,
                  },
                ]}
              >
                <View style={styles.summaryTitleRow}>
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.md,
                      fontWeight: theme.font.weight.extrabold,
                      flex: 1,
                    }}
                    numberOfLines={1}
                  >
                    《{previewMovieData.title}》
                  </Text>
                  <View
                    style={[
                      styles.pill,
                      {
                        backgroundColor: theme.colors.primary.softBg,
                        borderColor: theme.colors.primary.softBorder,
                        borderRadius: theme.radius.full,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.colors.primary.bg,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.bold,
                      }}
                    >
                      {previewSource === 'builtin'
                        ? '内置包'
                        : previewSource === 'srt'
                          ? '离线 SRT'
                          : 'JSON / 局域网'}
                    </Text>
                  </View>
                </View>

                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    marginTop: 6,
                  }}
                  numberOfLines={2}
                >
                  媒资：
                  {mediaSource === 'lan' && lanVideoUrl.trim()
                    ? `局域网直连 · ${lanVideoUrl.trim()}`
                    : localVideoName || localAudioName
                      ? `本地文件 · ${[localVideoName, localAudioName].filter(Boolean).join(' / ')}`
                      : '暂未关联（建片后可随时在「媒资与校准」绑定）'}
                </Text>

                <View style={styles.countLineRow}>
                  <Text
                    style={{
                      color: theme.colors.primary.bg,
                      fontSize: theme.font.size.sm,
                      fontWeight: theme.font.weight.bold,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    共 {previewMovieData.scenes.length} 个场景 · 合计{' '}
                    {previewMovieData.totalCues} 句
                  </Text>
                  {previewMovieData.aiEnriched ? (
                    <View
                      style={[
                        styles.pill,
                        {
                          backgroundColor: theme.colors.success.softBg,
                          borderColor: theme.colors.success.softBorder,
                          borderRadius: theme.radius.full,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.colors.success.fg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.bold,
                        }}
                      >
                        AI 增强
                      </Text>
                    </View>
                  ) : null}
                </View>

                {previewUsedLetter ? (
                  <Text
                    style={{
                      color: theme.colors.success.fg,
                      fontSize: theme.font.size.xs,
                      marginTop: 6,
                    }}
                  >
                    已自动兼容旧版 letter 字母编号并归一化为数字 scene_no。
                  </Text>
                ) : null}
              </View>

              {/* Scene Preview List (collapsed to first 8 when > 8) */}
              <View style={{ marginTop: theme.space[3], gap: 8 }}>
                {visibleScenes.map((scene) => (
                  <View
                    key={scene.id}
                    style={[
                      styles.previewRow,
                      {
                        backgroundColor: theme.colors.surface.raised,
                        borderColor: theme.colors.border.subtle,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.previewNoBadge,
                        {
                          backgroundColor: theme.colors.primary.softBg,
                          borderRadius: theme.radius.sm,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.colors.primary.bg,
                          fontSize: theme.font.size.xs,
                          fontWeight: theme.font.weight.extrabold,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {scene.index}
                      </Text>
                    </View>
                    <View style={styles.pickTextWrap}>
                      <Text
                        style={{
                          color: theme.colors.text.primary,
                          fontSize: theme.font.size.sm,
                          fontWeight: theme.font.weight.semibold,
                        }}
                        numberOfLines={1}
                      >
                        Scene {scene.index} · {scene.title}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.text.secondary,
                          fontSize: theme.font.size.xs,
                          fontVariant: ['tabular-nums'],
                          marginTop: 2,
                        }}
                      >
                        {formatMs(scene.startMs)}–{formatMs(scene.endMs)} ·{' '}
                        {scene.durationSec}s
                      </Text>
                    </View>
                    <Text
                      style={{
                        color: theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {scene.cueCount} 句
                    </Text>
                  </View>
                ))}

                {previewMovieData.scenes.length > 8 ? (
                  <AppPressable
                    onPress={() => setExpandAllScenes((v) => !v)}
                    accessibilityLabel={
                      expandAllScenes ? '收起场景列表' : '展开全部场景列表'
                    }
                    style={[
                      styles.expandBtn,
                      {
                        backgroundColor: theme.colors.surface.raised,
                        borderColor: theme.colors.border.default,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: theme.colors.primary.bg,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.bold,
                      }}
                    >
                      {expandAllScenes
                        ? '收起场景预览'
                        : `展开全部 ${previewMovieData.scenes.length} 个场景`}
                    </Text>
                  </AppPressable>
                ) : null}
              </View>

              {/* Collapsible Raw Standard JSON */}
              {previewV2 ? (
                <View style={{ marginTop: theme.space[3] }}>
                  <AppPressable
                    onPress={() => setShowRawJson((v) => !v)}
                    accessibilityLabel="展开或收起原始标准 JSON"
                    style={styles.collapseRow}
                  >
                    <Ionicons
                      name="code-slash-outline"
                      size={16}
                      color={theme.colors.text.secondary}
                    />
                    <Text
                      style={{
                        color: theme.colors.text.secondary,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.semibold,
                        flex: 1,
                      }}
                    >
                      {showRawJson ? '收起原始标准 JSON' : '查看原始标准 JSON'}
                    </Text>
                    <Ionicons
                      name={showRawJson ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={theme.colors.text.secondary}
                    />
                  </AppPressable>

                  {showRawJson ? (
                    <ScrollView
                      nestedScrollEnabled
                      style={[
                        styles.codeBox,
                        {
                          backgroundColor: theme.colors.surface.canvas,
                          borderColor: theme.colors.border.subtle,
                          borderRadius: theme.radius.md,
                        },
                      ]}
                    >
                      <Text
                        selectable
                        style={{
                          fontFamily: theme.font.family.mono,
                          fontSize: theme.font.size.xs,
                          color: theme.colors.success.fg,
                          lineHeight: 18,
                        }}
                      >
                        {rawJsonSnippet}
                      </Text>
                    </ScrollView>
                  ) : null}
                </View>
              ) : null}

              {/* Free Offline Note */}
              <View
                style={[
                  styles.offlineNote,
                  {
                    backgroundColor: theme.colors.primary.softBg,
                    borderColor: theme.colors.primary.softBorder,
                    borderRadius: theme.radius.md,
                    marginTop: theme.space[3],
                  },
                ]}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={theme.colors.primary.bg}
                />
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.xs,
                    lineHeight: 18,
                    flex: 1,
                  }}
                >
                  场景 JSON 建片后永久存于本机离线数据库，可在「我的 → 学习进度备份与恢复」随时导出备份；内置包与本地切片均免费离线可用。
                </Text>
              </View>
            </>
          ) : (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message="尚未生成有效场景预览，请返回上一步重新选择切片来源。"
            />
          )}
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 46,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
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
    minHeight: 60,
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
  probeCard: {
    padding: 12,
    borderWidth: 1,
  },
  probeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  probeInput: {
    flex: 1,
    marginBottom: 0,
  },
  probeBtn: {
    minHeight: 46,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lanMovieCard: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 2,
  },
  pathCard: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 2,
  },
  pathExpandPanel: {
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
  },
  subModeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  subModeChip: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  miniToolBtn: {
    minHeight: 40,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multilineInput: {
    minHeight: 140,
    maxHeight: 200,
    borderWidth: 1,
    padding: 10,
  },
  collapseRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  targetInput: {
    width: 72,
    minHeight: 40,
    borderWidth: 1,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  aiRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderWidth: 1,
  },
  asyncCard: {
    padding: 20,
    borderWidth: 1,
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    marginTop: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  cancelSliceBtn: {
    marginTop: 18,
    minHeight: 44,
    paddingHorizontal: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorActionRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 16,
  },
  errorActionBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: {
    padding: 14,
    borderWidth: 1,
  },
  summaryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pill: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    flexWrap: 'wrap',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderWidth: 1,
  },
  previewNoBadge: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandBtn: {
    minHeight: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBox: {
    maxHeight: 160,
    padding: 12,
    borderWidth: 1,
  },
  offlineNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderWidth: 1,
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
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  footerDoneBtn: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
});
