import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useAudioPlayer } from 'expo-audio';
import { useVideoPlayer } from 'expo-video';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type {
  AppStateRecord,
  AppTab,
  FilmSummary,
  LastSessionState,
  LoadedFilmData,
  MediaSourceConfig,
  MovieScene,
  PlayerMode,
  ProgressBackupV2,
  SceneEndAction,
  SceneProgressSnapshot,
  SubtitleCue,
  WeakSentenceRecord,
} from './src/types/ls100';
import {
  NOTTING_HILL_DATA,
  getBuiltinFilmData,
} from './src/data/builtinFilms';
import {
  Ls100Repository,
  exportProgressBackup,
  initDatabaseSchema,
  migrateAsyncStorageToSqlite,
  restoreProgressBackup,
  type KeyValueStore,
  type SqlExecutor,
  type UpdateFilmMediaPatch,
} from './src/db';
import { openExpoSqlExecutor } from './src/db/sqliteAdapter';
import {
  isRelativeMediaAvailable,
  migrateLegacyMediaFile,
  removeAllPersistedMedia,
  removeFilmMediaDirectory,
  resolveAvailableMediaUri,
} from './src/storage/mediaAssets';
import {
  enableBackgroundAudio,
  type BackgroundAudioState,
} from './src/utils/audioSession';
import { ThemeProvider, useTheme } from './src/theme';
import { FeedbackToast } from './src/components/ui';
import { BottomTabBar } from './src/components/BottomTabBar';
import { EmptyHomeScreen } from './src/components/EmptyHomeScreen';
import { SceneListScreen } from './src/components/SceneListScreen';
import { LibraryScreen } from './src/components/LibraryScreen';
import { WeakCuesScreen } from './src/components/WeakCuesScreen';
import { MineScreen } from './src/components/MineScreen';
import { PlayerScreen } from './src/components/PlayerScreen';
import { MediaSetupModal } from './src/components/MediaSetupModal';
import { WeakCuesModal } from './src/components/WeakCuesModal';
import { BackupSheet } from './src/components/BackupSheet';
import {
  ImportSheet,
  type ImportFilmPayload,
} from './src/components/ImportSheet';

const ASYNC_STORAGE_KV: KeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
};

interface ActiveSessionState {
  scene: MovieScene;
  mode: PlayerMode;
  initialCueStartMs?: number;
  initialLoopCue?: boolean;
  reviewCueId?: number;
  autoPlayOnMount?: boolean;
  sessionNonce: number;
}

function AppShell() {
  const theme = useTheme();
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('home');

  const dbRef = useRef<SqlExecutor | null>(null);
  const repoRef = useRef<Ls100Repository | null>(null);

  const [appState, setAppState] = useState<AppStateRecord>({
    activeFilmId: null,
    lastSceneNo: null,
    lastMode: 'video',
    defaultSpeed: 1.0,
    defaultPauseSec: 0,
    sceneEndAction: 'pause',
    skipLyrics: false,
    schemaVersion: 2,
  });
  const [films, setFilms] = useState<FilmSummary[]>([]);
  const [loadedFilm, setLoadedFilm] = useState<LoadedFilmData | null>(null);

  // 支持从影片库点任意影片的「配置」按钮编辑该片（不限于当前活跃片）
  const [setupFilmData, setSetupFilmData] = useState<LoadedFilmData | null>(
    null
  );
  const [setupVisible, setSetupVisible] = useState(false);
  const [weakModalVisible, setWeakModalVisible] = useState(false);
  const [backupVisible, setBackupVisible] = useState(false);
  const [importVisible, setImportVisible] = useState(false);

  const [loadingBuiltinId, setLoadingBuiltinId] = useState<string | null>(null);
  const [deletingFilmId, setDeletingFilmId] = useState<string | null>(null);
  const [clearingLibrary, setClearingLibrary] = useState(false);
  const [emptyLoadError, setEmptyLoadError] = useState<string | null>(null);
  const [dismissedMediaWarningFilmId, setDismissedMediaWarningFilmId] =
    useState<string | null>(null);

  const [backgroundAudio, setBackgroundAudio] =
    useState<BackgroundAudioState>('pending');
  const [backgroundAudioError, setBackgroundAudioError] = useState<
    string | null
  >(null);

  const [activeSession, setActiveSession] = useState<ActiveSessionState | null>(
    null
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionNonceRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshFromDb = useCallback(async (preferredFilmId?: string | null) => {
    const repo = repoRef.current;
    if (!repo) return;

    const [nextAppState, nextFilms] = await Promise.all([
      repo.getAppState(),
      repo.listFilmSummaries(),
    ]);

    let targetFilmId =
      preferredFilmId !== undefined
        ? preferredFilmId
        : nextAppState.activeFilmId;
    if (targetFilmId && !nextFilms.some((f) => f.id === targetFilmId)) {
      targetFilmId = nextFilms[0]?.id ?? null;
      await repo.updateAppState({ activeFilmId: targetFilmId });
    }

    const nextLoaded = targetFilmId
      ? await repo.loadFilmData(targetFilmId)
      : null;

    setAppState({ ...nextAppState, activeFilmId: targetFilmId });
    setFilms(nextFilms);
    setLoadedFilm(nextLoaded);
  }, []);

  // 启动初始化 SQLite + v1 AsyncStorage 幂等无损迁移
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const db = await openExpoSqlExecutor();
        await initDatabaseSchema(db);
        const repo = new Ls100Repository(db);
        dbRef.current = db;
        repoRef.current = repo;

        const migration = await migrateAsyncStorageToSqlite({
          db,
          kv: ASYNC_STORAGE_KV,
          nottingHillData: NOTTING_HILL_DATA,
          migrateMediaFile: migrateLegacyMediaFile,
        });

        if (!active) return;
        await refreshFromDb(
          migration.migrated ? migration.activeFilmId : undefined
        );
      } catch (e) {
        if (!active) return;
        console.warn('[100LS] 数据库初始化失败:', e);
        showToast('初始化本地数据库异常，请重启重试');
      } finally {
        if (active) setHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshFromDb, showToast]);

  const applyBackgroundAudio = useCallback(() => {
    enableBackgroundAudio()
      .then(() => {
        setBackgroundAudio('ready');
        setBackgroundAudioError(null);
      })
      .catch((e) => {
        setBackgroundAudio('error');
        setBackgroundAudioError(e instanceof Error ? e.message : String(e));
        console.warn('[100LS] 后台音频会话配置失败:', e);
      });
  }, []);

  useEffect(() => {
    applyBackgroundAudio();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') applyBackgroundAudio();
    });
    return () => sub.remove();
  }, [applyBackgroundAudio]);

  // Android 物理返回键分级拦截：弹窗 -> 播放页 -> 非首页 Tab -> 首页默认退出
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (importVisible) {
        setImportVisible(false);
        return true;
      }
      if (backupVisible) {
        setBackupVisible(false);
        return true;
      }
      if (setupVisible) {
        setSetupVisible(false);
        return true;
      }
      if (weakModalVisible) {
        setWeakModalVisible(false);
        return true;
      }
      if (activeSession) {
        setActiveSession(null);
        return true;
      }
      if (activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    activeSession,
    activeTab,
    backupVisible,
    importVisible,
    setupVisible,
    weakModalVisible,
  ]);

  // 根据当前活跃影片动态拼装有效媒资 URI（本地相对路径运行时拼接，免疫 iOS 容器 UUID 轮换）
  const activeMediaConfig = useMemo<MediaSourceConfig>(() => {
    const film = loadedFilm?.film;
    if (!film) {
      return { maskEnabled: false, maskHeight: 68 };
    }
    if (film.mediaSource === 'lan') {
      return {
        lanVideoUrl: film.lanVideoUrl,
        lanAudioUrl: film.lanAudioUrl,
        maskEnabled: film.maskEnabled,
        maskHeight: film.maskHeight,
      };
    }
    const videoUri = resolveAvailableMediaUri(film.localVideoRelPath);
    const audioUri = resolveAvailableMediaUri(film.localAudioRelPath);
    return {
      videoUri,
      videoName: videoUri ? film.localVideoName : undefined,
      audioUri,
      audioName: audioUri ? film.localAudioName : undefined,
      maskEnabled: film.maskEnabled,
      maskHeight: film.maskHeight,
    };
  }, [loadedFilm]);

  const mediaWarning = useMemo(() => {
    const film = loadedFilm?.film;
    if (!film || film.mediaSource !== 'local') return null;
    if (dismissedMediaWarningFilmId === film.id) return null;
    const missing: string[] = [];
    if (
      film.localVideoRelPath &&
      !isRelativeMediaAvailable(film.localVideoRelPath)
    ) {
      missing.push('视频');
    }
    if (
      film.localAudioRelPath &&
      !isRelativeMediaAvailable(film.localAudioRelPath)
    ) {
      missing.push('音频');
    }
    if (missing.length === 0) return null;
    return `《${film.title}》的本地${missing.join('、')}文件已不可读，请点右侧重新导入。`;
  }, [dismissedMediaWarningFilmId, loadedFilm]);

  const videoSource =
    activeMediaConfig.videoUri ?? activeMediaConfig.lanVideoUrl ?? null;
  const audioSource =
    activeMediaConfig.audioUri ??
    activeMediaConfig.lanAudioUrl ??
    videoSource;

  const videoPlayer = useVideoPlayer(videoSource, (p) => {
    p.timeUpdateEventInterval = 0.2;
    p.preservesPitch = true;
    p.muted = false;
    p.volume = 1;
    if (Platform.OS === 'android') {
      p.audioMixingMode = 'mixWithOthers';
    }
  });

  // 严禁开启 keepAudioSessionActive: true，避免 Android 与 expo-video 互抢音频焦点
  const audioPlayer = useAudioPlayer(audioSource ?? null, {
    updateInterval: 200,
  });

  // 将当前活跃影片的 SQLite 进度行映射为组件 Props
  const { sceneWatches, sceneProgress, watchesBySceneNo } = useMemo(() => {
    const watches: Record<string, number> = {};
    const progress: Record<string, SceneProgressSnapshot> = {};
    const byNo: Record<number, number> = {};
    if (!loadedFilm) {
      return {
        sceneWatches: watches,
        sceneProgress: progress,
        watchesBySceneNo: byNo,
      };
    }
    for (const scene of loadedFilm.movieData.scenes) {
      const row = loadedFilm.progressBySceneNo[scene.index];
      const completed = row?.completed ?? 0;
      watches[scene.id] = completed;
      byNo[scene.index] = completed;
      if (row && (row.positionMs > 0 || row.coveragePct > 0)) {
        progress[scene.id] = {
          positionMs: row.positionMs,
          coveredRanges: row.coveredRanges,
          coveragePct: row.coveragePct,
          updatedAt: row.updatedAt,
        };
      }
    }
    return {
      sceneWatches: watches,
      sceneProgress: progress,
      watchesBySceneNo: byNo,
    };
  }, [loadedFilm]);

  const lastSessionForHome = useMemo<LastSessionState | null>(() => {
    if (!loadedFilm || appState.lastSceneNo === null) return null;
    const matched = loadedFilm.movieData.scenes.find(
      (s) => s.index === appState.lastSceneNo
    );
    if (!matched) return null;
    return {
      sceneId: matched.id,
      mode: appState.lastMode,
      updatedAt: Date.now(),
    };
  }, [appState.lastMode, appState.lastSceneNo, loadedFilm]);

  const activeFilmSummary = useMemo(
    () => films.find((f) => f.id === appState.activeFilmId) ?? null,
    [appState.activeFilmId, films]
  );

  const weakSentences = useMemo(
    () => loadedFilm?.weakSentences ?? [],
    [loadedFilm]
  );

  const weakCueIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of weakSentences) {
      if (item.cueId !== undefined) ids.add(item.cueId);
    }
    return ids;
  }, [weakSentences]);

  const openSceneSession = useCallback(
    (
      scene: MovieScene,
      mode: PlayerMode,
      options?: {
        initialCueStartMs?: number;
        initialLoopCue?: boolean;
        reviewCueId?: number;
        autoPlayOnMount?: boolean;
      }
    ) => {
      sessionNonceRef.current += 1;
      setAppState((prev) => ({
        ...prev,
        lastSceneNo: scene.index,
        lastMode: mode,
      }));
      repoRef.current
        ?.updateAppState({ lastSceneNo: scene.index, lastMode: mode })
        .catch(() => {});

      setActiveSession({
        scene,
        mode,
        initialCueStartMs: options?.initialCueStartMs,
        initialLoopCue: options?.initialLoopCue,
        reviewCueId: options?.reviewCueId,
        autoPlayOnMount: options?.autoPlayOnMount,
        sessionNonce: sessionNonceRef.current,
      });
    },
    []
  );

  const handleLoadBuiltinFilm = useCallback(
    async (filmId: string) => {
      const repo = repoRef.current;
      const data = getBuiltinFilmData(filmId);
      if (!repo || !data) return;

      setLoadingBuiltinId(filmId);
      setEmptyLoadError(null);
      try {
        await repo.importFilm({
          filmId,
          source: 'builtin',
          movieData: data,
          setActive: true,
        });
        await refreshFromDb(filmId);
        showToast(`已载入《${data.title}》，从第 1 遍盲听开始`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setEmptyLoadError(`载入影片失败：${msg}`);
        showToast('载入影片失败，请重试');
      } finally {
        setLoadingBuiltinId(null);
      }
    },
    [refreshFromDb, showToast]
  );

  const handleSelectFilm = useCallback(
    async (filmId: string) => {
      const repo = repoRef.current;
      if (!repo || filmId === appState.activeFilmId) return;
      await repo.updateAppState({ activeFilmId: filmId, lastSceneNo: null });
      await refreshFromDb(filmId);
      const target = films.find((f) => f.id === filmId);
      if (target) {
        showToast(`已切换当前影片为《${target.title}》`);
      }
    },
    [appState.activeFilmId, films, refreshFromDb, showToast]
  );

  const handleDeleteFilm = useCallback(
    async (filmId: string) => {
      const repo = repoRef.current;
      if (!repo) return;
      const target = films.find((f) => f.id === filmId);
      setDeletingFilmId(filmId);
      try {
        const { nextActiveFilmId } = await repo.deleteFilm(filmId);
        // 同步清理该片本地 Documents/media/{filmId}/ 目录
        removeFilmMediaDirectory(filmId);
        await refreshFromDb(nextActiveFilmId);

        if (nextActiveFilmId) {
          const nextFilm = films.find((f) => f.id === nextActiveFilmId);
          showToast(
            `已删除《${target?.title ?? filmId}》，已切换至《${nextFilm?.title ?? '下一部影片'}》`
          );
        } else {
          showToast(`已删除《${target?.title ?? filmId}》`);
        }
      } catch {
        showToast('删除影片失败，请重试');
      } finally {
        setDeletingFilmId(null);
      }
    },
    [films, refreshFromDb, showToast]
  );

  const handleClearAllFilms = useCallback(async () => {
    const repo = repoRef.current;
    if (!repo) return;
    setClearingLibrary(true);
    try {
      await repo.clearAllFilms();
      removeAllPersistedMedia();
      setActiveSession(null);
      await refreshFromDb(null);
      setActiveTab('home');
      showToast('已清空影片库并清理本地媒体文件');
    } catch {
      showToast('清空影片库失败，请重试');
    } finally {
      setClearingLibrary(false);
    }
  }, [refreshFromDb, showToast]);

  const handleOpenSetupForFilm = useCallback(
    async (filmId?: string) => {
      const repo = repoRef.current;
      if (!repo) return;
      const targetId = filmId ?? loadedFilm?.film.id;
      if (!targetId) return;
      const data =
        targetId === loadedFilm?.film.id
          ? loadedFilm
          : await repo.loadFilmData(targetId);
      if (!data) return;
      setSetupFilmData(data);
      setSetupVisible(true);
    },
    [loadedFilm]
  );

  const handleSaveFilmMedia = useCallback(
    async (filmId: string, patch: UpdateFilmMediaPatch) => {
      const repo = repoRef.current;
      if (!repo) return;
      await repo.updateFilmMedia(filmId, patch);
      setDismissedMediaWarningFilmId(null);
      await refreshFromDb();
      const updatedSetup = await repo.loadFilmData(filmId);
      if (updatedSetup) setSetupFilmData(updatedSetup);
    },
    [refreshFromDb]
  );

  const handleCalibrateAllScenes = useCallback(
    async (filmId: string, completedWatches: number) => {
      const repo = repoRef.current;
      if (!repo) return;
      await repo.calibrateAllScenes(filmId, completedWatches);
      await refreshFromDb();
      const updatedSetup = await repo.loadFilmData(filmId);
      if (updatedSetup) setSetupFilmData(updatedSetup);
      showToast(
        `已将该片全部场景校准为已完成 ${completedWatches} 遍`
      );
    },
    [refreshFromDb, showToast]
  );

  const handleSetSingleSceneWatches = useCallback(
    async (filmId: string, sceneNo: number, completedWatches: number) => {
      const repo = repoRef.current;
      if (!repo) return;
      await repo.setSingleSceneWatches(filmId, sceneNo, completedWatches);
      await refreshFromDb();
      const updatedSetup = await repo.loadFilmData(filmId);
      if (updatedSetup) setSetupFilmData(updatedSetup);
    },
    [refreshFromDb]
  );

  const handleSaveProgress = useCallback(
    (sceneId: string, snapshot: SceneProgressSnapshot) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId || !loadedFilm) return;
      const scene = loadedFilm.movieData.scenes.find((s) => s.id === sceneId);
      if (!scene) return;

      // 乐观更新内存，同步写入 SQLite
      setLoadedFilm((prev) => {
        if (!prev || prev.film.id !== filmId) return prev;
        const oldRow = prev.progressBySceneNo[scene.index];
        return {
          ...prev,
          progressBySceneNo: {
            ...prev.progressBySceneNo,
            [scene.index]: {
              filmId,
              sceneNo: scene.index,
              positionMs: snapshot.positionMs,
              coveredRanges: snapshot.coveredRanges,
              coveragePct: snapshot.coveragePct,
              completed: oldRow?.completed ?? 0,
              updatedAt: snapshot.updatedAt,
            },
          },
        };
      });

      repo
        .saveSceneProgress(filmId, scene.index, {
          positionMs: snapshot.positionMs,
          coveredRanges: snapshot.coveredRanges,
          coveragePct: snapshot.coveragePct,
          updatedAt: snapshot.updatedAt,
        })
        .catch(() => {});
    },
    [loadedFilm]
  );

  const handleCompleteWatch = useCallback(
    (sceneId: string) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId || !loadedFilm) return;
      const scene = loadedFilm.movieData.scenes.find((s) => s.id === sceneId);
      if (!scene) return;

      repo
        .completeSceneWatch(filmId, scene.index)
        .then(() => refreshFromDb())
        .catch(() => {});
    },
    [loadedFilm, refreshFromDb]
  );

  const handlePeekCue = useCallback(
    async (cue: SubtitleCue, scene: MovieScene, sentenceNo: number) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId) return { isNew: false, peekCount: 1 };
      const res = await repo.recordPeekWeakSentence(
        filmId,
        scene.index,
        cue,
        sentenceNo
      );
      await refreshFromDb();
      return { isNew: res.isNew, peekCount: res.peekCount };
    },
    [loadedFilm, refreshFromDb]
  );

  const handleToggleWeakCue = useCallback(
    async (cue: SubtitleCue, scene: MovieScene, sentenceNo: number) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId) return false;
      const { added } = await repo.toggleWeakSentence(
        filmId,
        scene.index,
        cue,
        sentenceNo
      );
      await refreshFromDb();
      return added;
    },
    [loadedFilm, refreshFromDb]
  );

  const handleRemoveWeakById = useCallback(
    async (weakId: number) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId) return;
      await repo.removeWeakSentenceById(filmId, weakId);
      await refreshFromDb();
      showToast('已从薄弱句本移除');
    },
    [loadedFilm, refreshFromDb, showToast]
  );

  const handleResolveReviewCue = useCallback(
    async (cueId: number) => {
      const repo = repoRef.current;
      const filmId = loadedFilm?.film.id;
      if (!repo || !filmId) return;
      await repo.removeWeakSentenceByCueId(filmId, cueId);
      await refreshFromDb();
    },
    [loadedFilm, refreshFromDb]
  );

  const handleJumpWeak = useCallback(
    (record: WeakSentenceRecord) => {
      if (!loadedFilm) return;
      const targetScene = loadedFilm.movieData.scenes.find(
        (s) => s.index === record.sceneNo
      );
      if (!targetScene) {
        showToast('未找到对应场景');
        return;
      }
      openSceneSession(targetScene, 'video', {
        initialCueStartMs: record.absTimeMs,
        initialLoopCue: true,
        reviewCueId: record.cueId,
      });
    },
    [loadedFilm, openSceneSession, showToast]
  );

  const handlePreferencesChange = useCallback(
    (patch: {
      defaultSpeed?: number;
      defaultPauseSec?: number;
      sceneEndAction?: SceneEndAction;
      skipLyrics?: boolean;
    }) => {
      setAppState((prev) => ({ ...prev, ...patch }));
      repoRef.current?.updateAppState(patch).catch(() => {});
    },
    []
  );

  const handleConfirmImportFilm = useCallback(
    async (payload: ImportFilmPayload) => {
      const repo = repoRef.current;
      if (!repo) throw new Error('数据库尚未就绪');

      if (payload.switchExistingBuiltinId) {
        await repo.updateAppState({
          activeFilmId: payload.switchExistingBuiltinId,
          lastSceneNo: null,
        });
        await refreshFromDb(payload.switchExistingBuiltinId);
        setActiveTab('home');
        showToast(`已切换至《${payload.movieData.title}》`);
        return;
      }

      await repo.importFilm({
        filmId: payload.filmId,
        source: payload.source,
        movieData: payload.movieData,
        mediaSource: payload.mediaSource,
        localVideoRelPath: payload.localVideoRelPath,
        localAudioRelPath: payload.localAudioRelPath,
        localVideoName: payload.localVideoName,
        localAudioName: payload.localAudioName,
        lanVideoUrl: payload.lanVideoUrl,
        lanAudioUrl: payload.lanAudioUrl,
        setActive: true,
      });
      await refreshFromDb(payload.filmId);
      setActiveTab('home');
      showToast(
        `已导入《${payload.movieData.title}》（${payload.movieData.scenes.length} 场），从第 1 遍盲听开始`
      );
    },
    [refreshFromDb, showToast]
  );

  const existingFilmIds = useMemo(() => films.map((f) => f.id), [films]);

  const handleBuildExportJson = useCallback(async () => {
    const db = dbRef.current;
    if (!db) throw new Error('数据库尚未就绪');
    return exportProgressBackup(db);
  }, []);

  const handleRestoreBackup = useCallback(
    async (backup: ProgressBackupV2) => {
      const db = dbRef.current;
      if (!db) throw new Error('数据库尚未就绪');
      const res = await restoreProgressBackup({
        db,
        backup,
        resolveBuiltinData: getBuiltinFilmData,
      });
      setActiveSession(null);
      await refreshFromDb();
      showToast(
        `已恢复 ${res.restoredFilms} 部影片、${res.restoredProgress} 条进度、${res.restoredWeak} 条薄弱句`
      );
    },
    [refreshFromDb, showToast]
  );

  const setupWatchesBySceneNo = useMemo(() => {
    const map: Record<number, number> = {};
    const target = setupFilmData ?? loadedFilm;
    if (!target) return map;
    for (const s of target.movieData.scenes) {
      map[s.index] = target.progressBySceneNo[s.index]?.completed ?? 0;
    }
    return map;
  }, [loadedFilm, setupFilmData]);

  if (!hydrated) {
    return (
      <View
        style={[
          styles.loadingRoot,
          { backgroundColor: theme.colors.surface.canvas },
        ]}
      >
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={theme.colors.primary.bg} />
        <Text
          style={{
            color: theme.colors.text.secondary,
            fontSize: theme.font.size.sm,
            marginTop: theme.space[3],
          }}
        >
          加载学习进度…
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[styles.root, { backgroundColor: theme.colors.surface.canvas }]}
    >
      <StatusBar style="light" />

      {activeSession && loadedFilm ? (
        <PlayerScreen
          key={`${loadedFilm.film.id}:${activeSession.scene.id}:${activeSession.sessionNonce}`}
          movie={loadedFilm.movieData}
          scene={activeSession.scene}
          initialMode={activeSession.mode}
          initialCueStartMs={activeSession.initialCueStartMs}
          initialLoopCue={activeSession.initialLoopCue}
          reviewCueId={activeSession.reviewCueId}
          autoPlayOnMount={activeSession.autoPlayOnMount}
          initialSpeed={appState.defaultSpeed}
          initialPauseSec={appState.defaultPauseSec}
          initialSceneEndAction={appState.sceneEndAction}
          initialSkipLyrics={appState.skipLyrics}
          completedWatches={watchesBySceneNo[activeSession.scene.index] ?? 0}
          initialProgress={sceneProgress[activeSession.scene.id]}
          weakCueCount={weakSentences.length}
          weakCueIds={weakCueIds}
          mediaConfig={activeMediaConfig}
          videoPlayer={videoPlayer}
          audioPlayer={audioPlayer}
          backgroundAudio={backgroundAudio}
          backgroundAudioError={backgroundAudioError}
          onRetryBackgroundAudio={applyBackgroundAudio}
          onBack={() => {
            setActiveSession(null);
            refreshFromDb().catch(() => {});
          }}
          onSwitchScene={(nextScene, nextMode, autoPlay) =>
            openSceneSession(nextScene, nextMode, {
              autoPlayOnMount: autoPlay,
            })
          }
          onModeChange={(nextMode) => {
            setAppState((prev) => ({ ...prev, lastMode: nextMode }));
            repoRef.current?.updateAppState({ lastMode: nextMode }).catch(() => {});
          }}
          onPreferencesChange={handlePreferencesChange}
          onCompleteWatch={handleCompleteWatch}
          onSaveProgress={handleSaveProgress}
          onPeekCue={handlePeekCue}
          onToggleWeakCue={handleToggleWeakCue}
          onResolveReviewCue={handleResolveReviewCue}
          onUpdateMediaConfig={(nextCfg) => {
            handleSaveFilmMedia(loadedFilm.film.id, {
              maskEnabled: nextCfg.maskEnabled,
              maskHeight: nextCfg.maskHeight,
            }).catch(() => {});
          }}
          onOpenSetup={() => {
            handleOpenSetupForFilm(loadedFilm.film.id).catch(() => {});
          }}
          onOpenWeakCues={() => setWeakModalVisible(true)}
          onShowToast={showToast}
        />
      ) : (
        <View style={styles.tabShell}>
          <View style={styles.tabContent}>
            {activeTab === 'home' ? (
              loadedFilm ? (
                <SceneListScreen
                  movie={loadedFilm.movieData}
                  sceneWatches={sceneWatches}
                  sceneProgress={sceneProgress}
                  lastSession={lastSessionForHome}
                  mediaConfig={activeMediaConfig}
                  mediaWarning={mediaWarning}
                  onDismissMediaWarning={() =>
                    setDismissedMediaWarningFilmId(loadedFilm.film.id)
                  }
                  onSelectScene={(scene, mode) => openSceneSession(scene, mode)}
                  onOpenSetup={() => {
                    handleOpenSetupForFilm(loadedFilm.film.id).catch(() => {});
                  }}
                />
              ) : (
                <EmptyHomeScreen
                  loadingFilmId={loadingBuiltinId}
                  errorMessage={emptyLoadError}
                  onOpenImport={() => setImportVisible(true)}
                  onLoadBuiltinFilm={handleLoadBuiltinFilm}
                  onDismissError={() => setEmptyLoadError(null)}
                  onGoMineBackup={() => {
                    setActiveTab('mine');
                    setBackupVisible(true);
                  }}
                />
              )
            ) : activeTab === 'library' ? (
              <LibraryScreen
                films={films}
                activeFilmId={appState.activeFilmId}
                loadingFilmId={loadingBuiltinId}
                deletingFilmId={deletingFilmId}
                onSelectFilm={handleSelectFilm}
                onDeleteFilm={handleDeleteFilm}
                onConfigureFilmMedia={(filmId) => {
                  handleOpenSetupForFilm(filmId).catch(() => {});
                }}
                onLoadBuiltinFilm={handleLoadBuiltinFilm}
                onOpenImport={() => setImportVisible(true)}
              />
            ) : activeTab === 'weak' ? (
              <WeakCuesScreen
                activeFilmTitle={loadedFilm?.film.title ?? null}
                weakSentences={weakSentences}
                onJumpToWeak={handleJumpWeak}
                onRemoveWeak={handleRemoveWeakById}
                onGoHome={() => setActiveTab('home')}
              />
            ) : (
              <MineScreen
                films={films}
                activeFilm={activeFilmSummary}
                backgroundAudio={backgroundAudio}
                backgroundAudioError={backgroundAudioError}
                clearingLibrary={clearingLibrary}
                onRetryBackgroundAudio={applyBackgroundAudio}
                onOpenSetup={() => {
                  handleOpenSetupForFilm().catch(() => {});
                }}
                onOpenBackup={() => setBackupVisible(true)}
                onOpenImport={() => setImportVisible(true)}
                onClearAllFilms={handleClearAllFilms}
              />
            )}
          </View>

          <BottomTabBar
            activeTab={activeTab}
            weakCount={weakSentences.length}
            onSelectTab={setActiveTab}
          />
        </View>
      )}

      <MediaSetupModal
        visible={setupVisible}
        film={(setupFilmData ?? loadedFilm)?.film ?? null}
        scenes={(setupFilmData ?? loadedFilm)?.movieData.scenes ?? []}
        watchesBySceneNo={setupWatchesBySceneNo}
        onClose={() => setSetupVisible(false)}
        onSaveFilmMedia={handleSaveFilmMedia}
        onCalibrateAllScenes={handleCalibrateAllScenes}
        onSetSingleSceneWatches={handleSetSingleSceneWatches}
        onShowToast={showToast}
      />

      <WeakCuesModal
        visible={weakModalVisible}
        filmTitle={loadedFilm?.film.title ?? ''}
        weakSentences={weakSentences}
        onClose={() => setWeakModalVisible(false)}
        onJumpToWeak={handleJumpWeak}
        onRemoveWeak={handleRemoveWeakById}
      />

      <BackupSheet
        visible={backupVisible}
        onClose={() => setBackupVisible(false)}
        onBuildExportJson={handleBuildExportJson}
        onRestoreBackup={handleRestoreBackup}
        onShowToast={showToast}
      />

      <ImportSheet
        visible={importVisible}
        existingFilmIds={existingFilmIds}
        onClose={() => setImportVisible(false)}
        onConfirmImport={handleConfirmImportFilm}
        onShowToast={showToast}
      />

      <FeedbackToast message={toastMessage} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppShell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabShell: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
});
