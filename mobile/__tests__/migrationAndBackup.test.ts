/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabaseSchema } from '../src/db/schema';
import { Ls100Repository } from '../src/db/repository';
import {
  DEFAULT_LEGACY_FILM_ID,
  LEGACY_KEYS,
  MIGRATION_FLAG_KEY,
  migrateAsyncStorageToSqlite,
} from '../src/db/migration';
import {
  exportProgressBackup,
  restoreProgressBackup,
  validateProgressBackup,
} from '../src/db/backup';
import {
  BUILTIN_DEMO_SHORT_ID,
  BUILTIN_NOTTING_HILL_ID,
  DEMO_SHORT_DATA,
  NOTTING_HILL_DATA,
  getBuiltinFilmData,
} from '../src/data/builtinFilms';
import type { Movie100LSData } from '../src/types/ls100';
import {
  createMemoryKeyValueStore,
  createNodeSqliteExecutor,
} from './nodeSqliteExecutor';

describe('migrateAsyncStorageToSqlite (fresh install, v1/Phase 1 migration & idempotency)', () => {
  it('keeps database empty on fresh install (triggers EmptyHome) and sets migration flag', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const kv = createMemoryKeyValueStore();

      const res = await migrateAsyncStorageToSqlite({
        db: executor,
        kv,
        nottingHillData: NOTTING_HILL_DATA,
      });

      assert.equal(res.alreadyMigrated, false);
      assert.equal(res.migrated, false);
      assert.equal(res.activeFilmId, null);
      assert.equal(await kv.getItem(MIGRATION_FLAG_KEY), '1');

      const repo = new Ls100Repository(executor);
      assert.deepEqual(await repo.listFilmSummaries(), []);
      assert.equal((await repo.getAppState()).activeFilmId, null);
    } finally {
      close();
    }
  });

  it('losslessly migrates v1/Phase 1 AsyncStorage data in one transaction, preserves legacy keys, and is idempotent on re-run', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const targetCue = NOTTING_HILL_DATA.cues[10];
      const kv = createMemoryKeyValueStore({
        [LEGACY_KEYS.WATCHES]: JSON.stringify({
          'scene-01': 5,
          'scene-02': 12,
        }),
        [LEGACY_KEYS.WEAK_CUES]: JSON.stringify({
          [targetCue.id]: {
            cueId: targetCue.id,
            sceneId: 'scene-01',
            sceneTitle: NOTTING_HILL_DATA.scenes[0].title,
            startMs: targetCue.startMs,
            en: targetCue.en,
            zh: targetCue.zh,
            peekCount: 3,
            updatedAt: 1700000100000,
          },
        }),
        [LEGACY_KEYS.MEDIA_CONFIG]: JSON.stringify({
          videoUri:
            'file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/media/video.mp4',
          videoName: 'notting-hill.mp4',
          lanVideoUrl: 'http://192.168.1.10:3001/media/notting-hill.mp4',
          maskEnabled: true,
          maskHeight: 76,
        }),
        [LEGACY_KEYS.SCENE_PROGRESS]: JSON.stringify({
          'scene-02': {
            positionMs: 42000,
            coveredRanges: [
              [0, 20],
              [30, 42],
            ],
            coveragePct: 45,
            updatedAt: 1700000200000,
          },
        }),
        [LEGACY_KEYS.LAST_SESSION]: JSON.stringify({
          sceneId: 'scene-02',
          mode: 'audio',
          updatedAt: 1700000300000,
        }),
      });

      const res = await migrateAsyncStorageToSqlite({
        db: executor,
        kv,
        nottingHillData: NOTTING_HILL_DATA,
        migrateMediaFile: async (legacyUri, filmId, kind) =>
          legacyUri && kind === 'video'
            ? `media/${filmId}/video-1700000000000.mp4`
            : undefined,
      });

      assert.equal(res.alreadyMigrated, false);
      assert.equal(res.migrated, true);
      assert.equal(res.activeFilmId, DEFAULT_LEGACY_FILM_ID);
      assert.equal(res.migratedWatches, 2);
      assert.equal(res.migratedWeakCues, 1);

      // Legacy keys remain untouched as read-only backup + migration flag set
      assert.equal(await kv.getItem(MIGRATION_FLAG_KEY), '1');
      assert.ok(await kv.getItem(LEGACY_KEYS.WATCHES));
      assert.ok(await kv.getItem(LEGACY_KEYS.WEAK_CUES));
      assert.ok(await kv.getItem(LEGACY_KEYS.MEDIA_CONFIG));

      const repo = new Ls100Repository(executor);
      const loaded = await repo.loadFilmData(DEFAULT_LEGACY_FILM_ID);
      assert.ok(loaded);
      assert.equal(
        loaded.film.localVideoRelPath,
        `media/${DEFAULT_LEGACY_FILM_ID}/video-1700000000000.mp4`
      );
      assert.equal(loaded.film.localVideoName, 'notting-hill.mp4');
      assert.equal(
        loaded.film.lanVideoUrl,
        'http://192.168.1.10:3001/media/notting-hill.mp4'
      );
      assert.equal(loaded.film.maskEnabled, true);
      assert.equal(loaded.film.maskHeight, 76);

      assert.equal(loaded.progressBySceneNo[1]?.completed, 5);
      assert.equal(loaded.progressBySceneNo[2]?.completed, 12);
      assert.equal(loaded.progressBySceneNo[2]?.positionMs, 42000);
      assert.deepEqual(loaded.progressBySceneNo[2]?.coveredRanges, [
        [0, 20],
        [30, 42],
      ]);
      assert.equal(loaded.progressBySceneNo[2]?.coveragePct, 45);

      assert.equal(loaded.weakSentences.length, 1);
      assert.equal(loaded.weakSentences[0].cueId, targetCue.id);
      assert.equal(loaded.weakSentences[0].peekCount, 3);

      const appState = await repo.getAppState();
      assert.equal(appState.activeFilmId, DEFAULT_LEGACY_FILM_ID);
      assert.equal(appState.lastSceneNo, 2);
      assert.equal(appState.lastMode, 'audio');

      // User progresses further in SQLite -> re-running migration must skip idempotently without overwriting
      await repo.setSingleSceneWatches(DEFAULT_LEGACY_FILM_ID, 1, 18);
      const secondRun = await migrateAsyncStorageToSqlite({
        db: executor,
        kv,
        nottingHillData: NOTTING_HILL_DATA,
      });
      assert.equal(secondRun.alreadyMigrated, true);
      assert.equal(secondRun.migrated, false);
      const afterSecondRun = await repo.loadFilmData(DEFAULT_LEGACY_FILM_ID);
      assert.equal(afterSecondRun?.progressBySceneNo[1]?.completed, 18);
    } finally {
      close();
    }
  });
});

describe('Progress backup export, validation & atomic restore (AC-15)', () => {
  it('exports full multi-film progress, clears library, and restores 100% faithfully', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const repo = new Ls100Repository(executor);

      const customMovie: Movie100LSData = {
        version: 1,
        movieId: 'custom-before-sunrise',
        title: '爱在黎明破晓前',
        titleEn: 'Before Sunrise (1995)',
        durationMs: 25000,
        totalCues: 2,
        totalScenes: 1,
        generatedAt: '2026-12-11T00:00:00.000Z',
        aiEnriched: false,
        scenes: [
          {
            id: 'scene-01',
            index: 1,
            title: '列车偶遇',
            titleEn: 'Train Encounter',
            summary: '维也纳列车上的初遇对话',
            startMs: 1000,
            endMs: 25000,
            durationSec: 24,
            cueStartIndex: 0,
            cueEndIndex: 1,
            cueCount: 2,
            keyExpressions: [],
          },
        ],
        cues: [
          {
            id: 1,
            startMs: 1000,
            endMs: 12000,
            en: 'Do you have any idea what they were arguing about?',
            zh: '你知道他们刚才在吵什么吗？',
            isLyric: false,
          },
          {
            id: 2,
            startMs: 13000,
            endMs: 25000,
            en: 'Couples always fight on long train rides.',
            zh: '长途火车上夫妻总爱吵架。',
            isLyric: false,
          },
        ],
      };

      await repo.importFilm({
        filmId: BUILTIN_NOTTING_HILL_ID,
        source: 'builtin',
        movieData: NOTTING_HILL_DATA,
        mediaSource: 'lan',
        lanVideoUrl: 'http://192.168.1.99:3001/media/notting-hill.mp4',
        maskEnabled: true,
        maskHeight: 96,
        createdAt: 1000,
        setActive: true,
      });
      await repo.importFilm({
        filmId: 'custom-before-sunrise',
        source: 'srt',
        movieData: customMovie,
        createdAt: 2000,
        setActive: false,
      });

      await repo.setSingleSceneWatches(BUILTIN_NOTTING_HILL_ID, 2, 9);
      await repo.saveSceneProgress(BUILTIN_NOTTING_HILL_ID, 2, {
        positionMs: 31000,
        coveredRanges: [
          [0, 15],
          [20, 31],
        ],
        coveragePct: 52,
        updatedAt: 9000,
      });
      await repo.recordPeekWeakSentence(
        BUILTIN_NOTTING_HILL_ID,
        2,
        NOTTING_HILL_DATA.cues[NOTTING_HILL_DATA.scenes[1].cueStartIndex],
        1
      );
      await repo.toggleWeakSentence(
        'custom-before-sunrise',
        1,
        customMovie.cues[1],
        2
      );
      await repo.updateAppState({
        activeFilmId: BUILTIN_NOTTING_HILL_ID,
        lastSceneNo: 2,
        lastMode: 'audio',
        defaultSpeed: 1.5,
        defaultPauseSec: 2,
        sceneEndAction: 'next',
        skipLyrics: true,
      });

      // Export & validate
      const exported = await exportProgressBackup(executor);
      const rawJson = JSON.stringify(exported, null, 2);
      const validation = validateProgressBackup(rawJson);
      assert.equal(validation.ok, true);
      assert.ok(validation.backup);
      assert.equal(validation.summary?.filmCount, 2);
      assert.equal(validation.summary?.progressCount, 1);
      assert.equal(validation.summary?.weakCount, 2);

      // Wipe database completely
      await repo.clearAllFilms();
      assert.equal((await repo.listFilmSummaries()).length, 0);

      // Restore from validated backup
      const restoreRes = await restoreProgressBackup({
        db: executor,
        backup: validation.backup,
        resolveBuiltinData: getBuiltinFilmData,
      });
      assert.deepEqual(restoreRes, {
        restoredFilms: 2,
        restoredProgress: 1,
        restoredWeak: 2,
      });

      // Verify full fidelity
      const nh = await repo.loadFilmData(BUILTIN_NOTTING_HILL_ID);
      assert.ok(nh);
      assert.equal(nh.film.mediaSource, 'lan');
      assert.equal(nh.film.maskEnabled, true);
      assert.equal(nh.film.maskHeight, 96);
      assert.equal(
        nh.film.lanVideoUrl,
        'http://192.168.1.99:3001/media/notting-hill.mp4'
      );
      assert.equal(nh.progressBySceneNo[2]?.completed, 9);
      assert.equal(nh.progressBySceneNo[2]?.positionMs, 31000);
      assert.deepEqual(nh.progressBySceneNo[2]?.coveredRanges, [
        [0, 15],
        [20, 31],
      ]);
      assert.equal(nh.weakSentences.length, 1);
      assert.equal(nh.weakSentences[0].peekCount, 1);

      const custom = await repo.loadFilmData('custom-before-sunrise');
      assert.ok(custom);
      assert.equal(custom.movieData.cues.length, 2);
      assert.equal(custom.weakSentences.length, 1);
      assert.equal(custom.weakSentences[0].peekCount, 0);

      const state = await repo.getAppState();
      assert.equal(state.activeFilmId, BUILTIN_NOTTING_HILL_ID);
      assert.equal(state.lastSceneNo, 2);
      assert.equal(state.lastMode, 'audio');
      assert.equal(state.defaultSpeed, 1.5);
      assert.equal(state.defaultPauseSec, 2);
      assert.equal(state.sceneEndAction, 'next');
      assert.equal(state.skipLyrics, true);
    } finally {
      close();
    }
  });

  it('restores legacy v2 backup JSON without skipLyrics field cleanly (defaults to false)', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const repo = new Ls100Repository(executor);

      const legacyBackupJson = JSON.stringify({
        schemaVersion: 2,
        app: '100ls-mobile',
        exportedAt: '2026-12-11T00:00:00.000Z',
        appState: {
          activeFilmId: BUILTIN_DEMO_SHORT_ID,
          lastSceneNo: 1,
          lastMode: 'video',
          defaultSpeed: 1.0,
          defaultPauseSec: 0,
          sceneEndAction: 'pause',
        },
        films: [
          {
            id: BUILTIN_DEMO_SHORT_ID,
            title: '示例短片',
            source: 'builtin',
            mediaSource: 'local',
            maskEnabled: false,
            maskHeight: 68,
            durationMs: 120000,
            totalScenes: 5,
            totalSentences: 25,
            aiEnriched: false,
            createdAt: 1000,
          },
        ],
        sceneProgress: [
          {
            filmId: BUILTIN_DEMO_SHORT_ID,
            sceneNo: 1,
            positionMs: 4000,
            coveredRanges: [[0, 4]],
            coveragePct: 20,
            completed: 3,
            updatedAt: 2000,
          },
        ],
        weakSentences: [],
      });

      const validation = validateProgressBackup(legacyBackupJson);
      assert.equal(validation.ok, true);
      if (!validation.ok || !validation.backup) {
        assert.fail(validation.error ?? 'expected legacy backup to validate');
      }
      assert.equal(validation.backup.appState.skipLyrics, false);

      await restoreProgressBackup({
        db: executor,
        backup: validation.backup,
        resolveBuiltinData: getBuiltinFilmData,
      });

      const state = await repo.getAppState();
      assert.equal(state.skipLyrics, false);
      const loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.equal(loaded?.progressBySceneNo[1]?.completed, 3);
    } finally {
      close();
    }
  });

  it('rejects malformed backup JSON without damaging existing SQLite data', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const repo = new Ls100Repository(executor);

      await repo.importFilm({
        filmId: BUILTIN_DEMO_SHORT_ID,
        source: 'builtin',
        movieData: DEMO_SHORT_DATA,
        setActive: true,
      });
      await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 1, 8);

      const invalidPayloads = [
        '',
        '{broken-json',
        '[]',
        JSON.stringify({ schemaVersion: 1, app: '100ls-mobile' }),
        JSON.stringify({ schemaVersion: 2, app: 'other-app', films: [], sceneProgress: [], weakSentences: [] }),
        JSON.stringify({
          schemaVersion: 2,
          app: '100ls-mobile',
          films: [{ id: 'f1', title: 'Test' }],
          sceneProgress: [{ filmId: 'f1', sceneNo: 1, completed: 101 }],
          weakSentences: [],
        }),
        JSON.stringify({
          schemaVersion: 2,
          app: '100ls-mobile',
          films: [{ id: 'f1', title: 'Test' }],
          sceneProgress: [{ filmId: 'f1', sceneNo: 1, completed: -1 }],
          weakSentences: [],
        }),
        JSON.stringify({
          schemaVersion: 2,
          app: '100ls-mobile',
          films: [{ id: 'f1', title: 'Test' }],
          sceneProgress: [
            { filmId: 'f1', sceneNo: 1, completed: 1, coveredRanges: [[20, 10]] },
          ],
          weakSentences: [],
        }),
        JSON.stringify({
          schemaVersion: 2,
          app: '100ls-mobile',
          films: [{ id: 'f1', title: 'Test' }],
          sceneProgress: [{ filmId: 'unknown-film', sceneNo: 1, completed: 1 }],
          weakSentences: [],
        }),
      ];

      for (const payload of invalidPayloads) {
        const result = validateProgressBackup(payload);
        assert.equal(result.ok, false, `expected validation failure for ${payload}`);
        assert.ok(result.error && result.error.length > 0);
      }

      // Existing DB data remains completely untouched
      const loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.equal(loaded?.progressBySceneNo[1]?.completed, 8);
    } finally {
      close();
    }
  });
});
