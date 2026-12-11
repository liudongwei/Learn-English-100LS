/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRelativeMediaPath,
  extractLegacyRelativeMediaPath,
  isTranscodingRecommended,
  isValidRelativeMediaPath,
  resolveMediaUriFromDocRoot,
  sanitizeFilmIdForPath,
} from '../src/storage/mediaPathUtils';
import type { Movie100LSData, MovieScene } from '../src/types/ls100';
import {
  BUILTIN_DEMO_SHORT_ID,
  BUILTIN_FILM_SPECS,
  BUILTIN_NOTTING_HILL_ID,
  getBuiltinFilmData,
} from '../src/data/builtinFilms';

describe('mediaPathUtils relative path safety & iOS container UUID rotation (AC-13)', () => {
  it('builds sanitized versioned relative paths and validates path boundaries', () => {
    const rel = buildRelativeMediaPath(
      'builtin-notting-hill',
      'video',
      'Notting.Hill.MP4',
      1733880000000
    );
    assert.equal(rel, 'media/builtin-notting-hill/video-1733880000000.mp4');
    assert.equal(isValidRelativeMediaPath(rel), true);

    assert.equal(sanitizeFilmIdForPath('../evil/path'), '___evil_path');
    assert.equal(sanitizeFilmIdForPath('   '), 'default-film');
    assert.ok(!sanitizeFilmIdForPath('..').includes('.'));
    assert.equal(
      buildRelativeMediaPath('film-1', 'audio', 'no-ext', 100),
      'media/film-1/audio-100.m4a'
    );

    // Reject absolute paths, schemes, backslashes, traversal, or non-media roots
    for (const badPath of [
      '',
      null,
      undefined,
      '/media/film/video.mp4',
      'file:///var/mobile/Documents/media/film/video.mp4',
      'http://192.168.1.5:3001/media/video.mp4',
      'media/../secret.mp4',
      'media/film/../other/video.mp4',
      'media\\film\\video.mp4',
      'other/film/video.mp4',
      'media/',
    ]) {
      assert.equal(
        isValidRelativeMediaPath(badPath),
        false,
        `expected invalid path for ${String(badPath)}`
      );
    }
  });

  it('resolves the same relative path seamlessly after simulated iOS container UUID rotation', () => {
    const relPath = buildRelativeMediaPath(
      BUILTIN_NOTTING_HILL_ID,
      'video',
      'notting-hill.mp4',
      1733881111111
    );
    const oldDocRoot =
      'file:///var/mobile/Containers/Data/Application/11111111-AAAA-BBBB-CCCC-000000000001/Documents/';
    const newDocRootAfterResign =
      'file:///var/mobile/Containers/Data/Application/99999999-DDDD-EEEE-FFFF-000000000009/Documents';

    const oldUri = resolveMediaUriFromDocRoot(oldDocRoot, relPath);
    const newUri = resolveMediaUriFromDocRoot(newDocRootAfterResign, relPath);

    assert.equal(
      oldUri,
      'file:///var/mobile/Containers/Data/Application/11111111-AAAA-BBBB-CCCC-000000000001/Documents/media/builtin-notting-hill/video-1733881111111.mp4'
    );
    assert.equal(
      newUri,
      'file:///var/mobile/Containers/Data/Application/99999999-DDDD-EEEE-FFFF-000000000009/Documents/media/builtin-notting-hill/video-1733881111111.mp4'
    );
    assert.equal(
      resolveMediaUriFromDocRoot(newDocRootAfterResign, '../escape.mp4'),
      undefined
    );
  });

  it('extracts legacy relative paths from iOS Documents and Android files URIs while rejecting temp Inbox URIs', () => {
    assert.equal(
      extractLegacyRelativeMediaPath(
        'file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/media/video.mp4'
      ),
      'media/video.mp4'
    );
    assert.equal(
      extractLegacyRelativeMediaPath(
        'file:///data/user/0/com.jiahanai.eng100ls/files/media/builtin-notting-hill/audio-1.m4a'
      ),
      'media/builtin-notting-hill/audio-1.m4a'
    );
    assert.equal(
      extractLegacyRelativeMediaPath('media/builtin-notting-hill/video-1.mp4'),
      'media/builtin-notting-hill/video-1.mp4'
    );
    assert.equal(
      extractLegacyRelativeMediaPath(
        'file:///var/mobile/Containers/Data/Application/OLD-UUID/tmp/host.exp.Exponent-Inbox/movie.mp4'
      ),
      undefined
    );
    assert.equal(
      extractLegacyRelativeMediaPath(
        'file:///var/mobile/Documents/media/../secret.mp4'
      ),
      undefined
    );

    assert.equal(isTranscodingRecommended('movie.mkv'), true);
    assert.equal(isTranscodingRecommended('clip.MOV'), true);
    assert.equal(isTranscodingRecommended('notting-hill.mp4'), false);
  });
});

describe('builtinFilms dynamic structure & zero fake seed contract', () => {
  it('provides valid Notting Hill and Demo Short specs with contiguous cues and bilingual text', () => {
    assert.equal(BUILTIN_FILM_SPECS.length, 2);

    const nhSpec = BUILTIN_FILM_SPECS.find(
      (s) => s.id === BUILTIN_NOTTING_HILL_ID
    );
    const demoSpec = BUILTIN_FILM_SPECS.find(
      (s) => s.id === BUILTIN_DEMO_SHORT_ID
    );
    assert.ok(nhSpec);
    assert.ok(demoSpec);
    assert.equal(demoSpec.sceneCount, 5);
    assert.equal(demoSpec.cueCount, 25);

    for (const spec of BUILTIN_FILM_SPECS) {
      const data: Movie100LSData | null = getBuiltinFilmData(spec.id);
      if (!data) {
        assert.fail(`missing builtin film data for ${spec.id}`);
      }
      assert.equal(spec.sceneCount, data.scenes.length);
      assert.equal(spec.cueCount, data.cues.length);
      assert.equal(data.totalScenes, data.scenes.length);
      assert.equal(data.totalCues, data.cues.length);

      let expectedStart = 0;
      for (let i = 0; i < data.scenes.length; i += 1) {
        const scene: MovieScene = data.scenes[i];
        assert.equal(scene.index, i + 1);
        assert.equal(scene.cueStartIndex, expectedStart);
        assert.equal(scene.cueCount, scene.cueEndIndex - scene.cueStartIndex + 1);
        expectedStart = scene.cueEndIndex + 1;
      }
      assert.equal(expectedStart, data.cues.length);

      for (const cue of data.cues) {
        assert.ok(cue.en.trim().length > 0);
        assert.ok(cue.zh && cue.zh.trim().length > 0);
        assert.ok(cue.endMs > cue.startMs);
      }
    }

    assert.equal(getBuiltinFilmData('non-existent-id'), null);
  });

  it('ensures builtin-demo-short has non-empty keyExpressions on all 5 scenes (Phase 3 DialogueDrawer)', () => {
    const demo: Movie100LSData | null = getBuiltinFilmData(BUILTIN_DEMO_SHORT_ID);
    if (!demo) {
      assert.fail('missing builtin-demo-short data');
    }
    assert.equal(demo.scenes.length, 5);
    for (const scene of demo.scenes) {
      assert.ok(
        Array.isArray(scene.keyExpressions) && scene.keyExpressions.length > 0,
        `scene ${scene.index} missing keyExpressions`
      );
      for (const expr of scene.keyExpressions) {
        assert.ok(expr.phrase.trim().length > 0);
        assert.ok(expr.meaning.trim().length > 0);
        assert.ok(expr.workplaceExample.trim().length > 0);
      }
    }
  });
});
