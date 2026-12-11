/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabaseSchema } from '../src/db/schema';
import { Ls100Repository } from '../src/db/repository';
import {
  BUILTIN_DEMO_SHORT_ID,
  BUILTIN_NOTTING_HILL_ID,
  DEMO_SHORT_DATA,
  NOTTING_HILL_DATA,
} from '../src/data/builtinFilms';
import { createNodeSqliteExecutor } from './nodeSqliteExecutor';

describe('SQLite schema & Ls100Repository (real SQL via node:sqlite)', () => {
  it('creates all 6 required tables, indexes, and singleton app_state row', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);

      const tables = await executor.getAllAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC"
      );
      assert.deepEqual(
        tables.map((t) => t.name),
        [
          'app_state',
          'film_cues',
          'film_scenes',
          'films',
          'scene_progress',
          'weak_sentences',
        ]
      );

      const indexes = await executor.getAllAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name ASC"
      );
      assert.deepEqual(
        indexes.map((idx) => idx.name),
        ['idx_film_cues_film_scene_start', 'idx_weak_sentences_film_updated']
      );

      const repo = new Ls100Repository(executor);
      const state = await repo.getAppState();
      assert.equal(state.activeFilmId, null);
      assert.equal(state.lastSceneNo, null);
      assert.equal(state.lastMode, 'video');
      assert.equal(state.defaultSpeed, 1.0);
      assert.equal(state.defaultPauseSec, 0);
      assert.equal(state.sceneEndAction, 'pause');
      assert.equal(state.schemaVersion, 2);
    } finally {
      close();
    }
  });

  it('isolates multiple films completely, switches active film, deletes film B safely, and supports clearAllFilms', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      await initDatabaseSchema(executor);
      const repo = new Ls100Repository(executor);

      await repo.importFilm({
        filmId: BUILTIN_NOTTING_HILL_ID,
        source: 'builtin',
        movieData: NOTTING_HILL_DATA,
        createdAt: 1000,
        setActive: true,
      });
      await repo.importFilm({
        filmId: BUILTIN_DEMO_SHORT_ID,
        source: 'builtin',
        movieData: DEMO_SHORT_DATA,
        createdAt: 2000,
        setActive: true,
      });

      const summaries = await repo.listFilmSummaries();
      assert.equal(summaries.length, 2);
      // Ordered by created_at DESC -> demo short first
      assert.equal(summaries[0].id, BUILTIN_DEMO_SHORT_ID);
      assert.equal(summaries[0].totalScenes, 5);
      assert.equal(summaries[0].completedPasses, 0);
      assert.equal(summaries[1].id, BUILTIN_NOTTING_HILL_ID);
      assert.equal(summaries[1].totalScenes, NOTTING_HILL_DATA.scenes.length);
      assert.equal(summaries[1].completedPasses, 0);

      // Write independent progress & weak cues to both films
      await repo.calibrateAllScenes(BUILTIN_NOTTING_HILL_ID, 4);
      await repo.recordPeekWeakSentence(
        BUILTIN_NOTTING_HILL_ID,
        1,
        NOTTING_HILL_DATA.cues[0],
        1
      );

      await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 2, 7);
      await repo.saveSceneProgress(BUILTIN_DEMO_SHORT_ID, 2, {
        positionMs: 12000,
        coveredRanges: [[0, 12]],
        coveragePct: 48,
      });
      await repo.recordPeekWeakSentence(
        BUILTIN_DEMO_SHORT_ID,
        2,
        DEMO_SHORT_DATA.cues[5],
        1
      );

      // Switch active film to Notting Hill and verify loaded data
      await repo.updateAppState({ activeFilmId: BUILTIN_NOTTING_HILL_ID });
      const nhLoaded = await repo.loadFilmData(BUILTIN_NOTTING_HILL_ID);
      assert.ok(nhLoaded);
      assert.equal(nhLoaded.movieData.scenes.length, NOTTING_HILL_DATA.scenes.length);
      assert.equal(nhLoaded.movieData.cues.length, NOTTING_HILL_DATA.cues.length);
      assert.equal(nhLoaded.progressBySceneNo[1]?.completed, 4);
      assert.equal(nhLoaded.weakSentences.length, 1);

      // Switch back to demo short, then delete demo short -> activeFilmId falls back to Notting Hill
      await repo.updateAppState({ activeFilmId: BUILTIN_DEMO_SHORT_ID });
      const delRes = await repo.deleteFilm(BUILTIN_DEMO_SHORT_ID);
      assert.equal(delRes.nextActiveFilmId, BUILTIN_NOTTING_HILL_ID);

      // Verify demo short rows are completely purged from all tables
      for (const table of [
        'films',
        'film_scenes',
        'film_cues',
        'scene_progress',
        'weak_sentences',
      ]) {
        const col = table === 'films' ? 'id' : 'film_id';
        const row = await executor.getFirstAsync<{ cnt: number }>(
          `SELECT COUNT(*) AS cnt FROM ${table} WHERE ${col} = ?`,
          [BUILTIN_DEMO_SHORT_ID]
        );
        assert.equal(row?.cnt, 0, `${table} still had rows for deleted film`);
      }

      // Verify Notting Hill data is 100% untouched
      const nhAfter = await repo.loadFilmData(BUILTIN_NOTTING_HILL_ID);
      assert.ok(nhAfter);
      assert.equal(nhAfter.progressBySceneNo[1]?.completed, 4);
      assert.equal(nhAfter.weakSentences.length, 1);

      // clearAllFilms empties library & resets activeFilmId
      await repo.clearAllFilms();
      assert.deepEqual(await repo.listFilmSummaries(), []);
      const stateAfterClear = await repo.getAppState();
      assert.equal(stateAfterClear.activeFilmId, null);
      assert.equal(stateAfterClear.lastSceneNo, null);
    } finally {
      close();
    }
  });

  it('persists compressed bucket progress without clobbering completed, caps watches at 100, and supports calibration & single-scene tuning', async () => {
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

      // Set initial completed = 3, then save mid-scene breakpoint & unsorted bucket ranges
      await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 1, 3);
      await repo.saveSceneProgress(BUILTIN_DEMO_SHORT_ID, 1, {
        positionMs: 14500,
        coveredRanges: [
          [10, 14],
          [0, 5],
          [6, 9],
        ],
        coveragePct: 60,
        updatedAt: 5000,
      });

      let loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      assert.equal(loaded.progressBySceneNo[1].completed, 3);
      assert.equal(loaded.progressBySceneNo[1].positionMs, 14500);
      assert.deepEqual(loaded.progressBySceneNo[1].coveredRanges, [[0, 14]]);
      assert.equal(loaded.progressBySceneNo[1].coveragePct, 60);

      // Complete watch -> completed increments to 4 and resets position + buckets
      const nextCount = await repo.completeSceneWatch(BUILTIN_DEMO_SHORT_ID, 1);
      assert.equal(nextCount, 4);
      loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      assert.equal(loaded.progressBySceneNo[1].completed, 4);
      assert.equal(loaded.progressBySceneNo[1].positionMs, 0);
      assert.deepEqual(loaded.progressBySceneNo[1].coveredRanges, []);
      assert.equal(loaded.progressBySceneNo[1].coveragePct, 0);

      // Verify 100-watch cap
      await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 1, 99);
      assert.equal(await repo.completeSceneWatch(BUILTIN_DEMO_SHORT_ID, 1), 100);
      assert.equal(await repo.completeSceneWatch(BUILTIN_DEMO_SHORT_ID, 1), 100);

      // Calibrate all scenes preserves existing breakpoint & buckets on scene 2
      await repo.saveSceneProgress(BUILTIN_DEMO_SHORT_ID, 2, {
        positionMs: 8000,
        coveredRanges: [[0, 8]],
        coveragePct: 32,
      });
      await repo.calibrateAllScenes(BUILTIN_DEMO_SHORT_ID, 6);
      loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      for (let s = 1; s <= 5; s += 1) {
        assert.equal(loaded.progressBySceneNo[s].completed, 6);
      }
      assert.equal(loaded.progressBySceneNo[2].positionMs, 8000);
      assert.deepEqual(loaded.progressBySceneNo[2].coveredRanges, [[0, 8]]);

      // Single-scene fine tuning clamps 0..100 and keeps breakpoint
      assert.equal(await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 2, 5), 5);
      assert.equal(await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 3, 150), 100);
      assert.equal(await repo.setSingleSceneWatches(BUILTIN_DEMO_SHORT_ID, 4, -3), 0);
      loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      assert.equal(loaded.progressBySceneNo[2].completed, 5);
      assert.equal(loaded.progressBySceneNo[2].positionMs, 8000);
      assert.equal(loaded.progressBySceneNo[3].completed, 100);
      assert.equal(loaded.progressBySceneNo[4].completed, 0);
    } finally {
      close();
    }
  });

  it('tracks peekCount increments vs manual bookmark peekCount=0 and persists app_state preferences', async () => {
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

      const cue1 = DEMO_SHORT_DATA.cues[0];
      const cue2 = DEMO_SHORT_DATA.cues[1];

      // Peek weak sentence increments peekCount: 1 -> 2
      const firstPeek = await repo.recordPeekWeakSentence(
        BUILTIN_DEMO_SHORT_ID,
        1,
        cue1,
        1
      );
      assert.equal(firstPeek.isNew, true);
      assert.equal(firstPeek.peekCount, 1);

      const secondPeek = await repo.recordPeekWeakSentence(
        BUILTIN_DEMO_SHORT_ID,
        1,
        cue1,
        1
      );
      assert.equal(secondPeek.isNew, false);
      assert.equal(secondPeek.peekCount, 2);

      // Manual bookmark creates row with peekCount = 0; toggling again removes it
      const added = await repo.toggleWeakSentence(
        BUILTIN_DEMO_SHORT_ID,
        1,
        cue2,
        2
      );
      assert.equal(added.added, true);

      let loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      const manualRow = loaded.weakSentences.find((w) => w.cueId === cue2.id);
      assert.ok(manualRow);
      assert.equal(manualRow.peekCount, 0);

      const removed = await repo.toggleWeakSentence(
        BUILTIN_DEMO_SHORT_ID,
        1,
        cue2,
        2
      );
      assert.equal(removed.added, false);

      loaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
      assert.ok(loaded);
      assert.equal(loaded.weakSentences.length, 1);
      assert.equal(loaded.weakSentences[0].cueId, cue1.id);

      // Persist player preferences in app_state (including Phase 3 skipLyrics)
      await repo.updateAppState({
        lastSceneNo: 3,
        lastMode: 'audio',
        defaultSpeed: 1.25,
        defaultPauseSec: 4,
        sceneEndAction: 'loop',
        skipLyrics: true,
      });
      const reloadedState = await repo.getAppState();
      assert.equal(reloadedState.lastSceneNo, 3);
      assert.equal(reloadedState.lastMode, 'audio');
      assert.equal(reloadedState.defaultSpeed, 1.25);
      assert.equal(reloadedState.defaultPauseSec, 4);
      assert.equal(reloadedState.sceneEndAction, 'loop');
      assert.equal(reloadedState.skipLyrics, true);

      // Persist 3-tier mask_height (52 / 68 / 96) per film
      for (const maskHeight of [52, 68, 96]) {
        await repo.updateFilmMedia(BUILTIN_DEMO_SHORT_ID, {
          maskEnabled: true,
          maskHeight,
        });
        const filmLoaded = await repo.loadFilmData(BUILTIN_DEMO_SHORT_ID);
        assert.ok(filmLoaded);
        assert.equal(filmLoaded.film.maskEnabled, true);
        assert.equal(filmLoaded.film.maskHeight, maskHeight);
      }
    } finally {
      close();
    }
  });

  it('auto-migrates legacy Phase 2 app_state table via ALTER TABLE to add skip_lyrics column', async () => {
    const { executor, close } = createNodeSqliteExecutor();
    try {
      // Simulate Phase 2 app_state table without skip_lyrics
      await executor.execAsync(`
        CREATE TABLE app_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          active_film_id TEXT,
          last_scene_no INTEGER,
          last_mode TEXT DEFAULT 'video',
          default_speed REAL DEFAULT 1.0,
          default_pause_sec INTEGER DEFAULT 0,
          scene_end_action TEXT DEFAULT 'pause',
          schema_version INTEGER DEFAULT 2
        );
        INSERT INTO app_state (id, last_mode) VALUES (1, 'audio');
      `);

      await initDatabaseSchema(executor);

      const cols = await executor.getAllAsync<{ name: string }>(
        'PRAGMA table_info(app_state)'
      );
      assert.ok(cols.some((c) => c.name === 'skip_lyrics'));

      const repo = new Ls100Repository(executor);
      const state = await repo.getAppState();
      assert.equal(state.lastMode, 'audio');
      assert.equal(state.skipLyrics, false);

      await repo.updateAppState({ skipLyrics: true });
      assert.equal((await repo.getAppState()).skipLyrics, true);
    } finally {
      close();
    }
  });
});
