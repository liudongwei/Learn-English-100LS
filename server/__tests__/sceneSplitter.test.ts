import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitIntoScenes } from '../src/sceneSplitter.js';
import type { SubtitleCue } from '../src/types.js';

function buildSyntheticCues(count: number): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  let cursorMs = 5_000;
  for (let i = 0; i < count; i++) {
    const startMs = cursorMs;
    const endMs = startMs + 2_500;
    cues.push({
      id: i + 1,
      startMs,
      endMs,
      en: `Line number ${i + 1}.`,
      zh: `第 ${i + 1} 句对白。`,
      isLyric: false,
    });
    // Insert a strong 6-second pause every 25 cues to provide clean scene boundaries
    const gap = (i + 1) % 25 === 0 ? 6_000 : 1_000;
    cursorMs = endMs + gap;
  }
  return cues;
}

describe('sceneSplitter.splitIntoScenes', () => {
  it('returns empty array for empty cue list', () => {
    assert.deepEqual(splitIntoScenes([]), []);
  });

  it('splits cues into contiguous, non-overlapping scenes covering every cue', () => {
    const cues = buildSyntheticCues(250);
    const scenes = splitIntoScenes(cues, { targetScenes: 10 });

    assert.ok(scenes.length >= 6 && scenes.length <= 14, `unexpected scenes count: ${scenes.length}`);

    let expectedStartIdx = 0;
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      assert.equal(scene.index, i + 1);
      assert.equal(scene.id, `scene-${String(i + 1).padStart(2, '0')}`);
      assert.equal(scene.cueStartIndex, expectedStartIdx);
      assert.ok(scene.cueEndIndex >= scene.cueStartIndex);
      assert.equal(scene.cueCount, scene.cueEndIndex - scene.cueStartIndex + 1);
      assert.equal(scene.startMs, cues[scene.cueStartIndex].startMs);
      assert.equal(scene.endMs, cues[scene.cueEndIndex].endMs);
      assert.ok(scene.durationSec >= 1);
      assert.deepEqual(scene.keyExpressions, []);
      expectedStartIdx = scene.cueEndIndex + 1;
    }

    assert.equal(expectedStartIdx, cues.length);
  });

  it('rejects invalid targetScenes values (0, negative, NaN, float)', () => {
    const cues = buildSyntheticCues(30);
    for (const badTarget of [0, -1, -25, Number.NaN, 2.5, Number.POSITIVE_INFINITY]) {
      assert.throws(
        () => splitIntoScenes(cues, { targetScenes: badTarget }),
        RangeError,
        `expected RangeError for targetScenes=${badTarget}`
      );
    }
  });

  it('rejects invalid minSceneSec/maxSceneSec and minSceneSec > maxSceneSec', () => {
    const cues = buildSyntheticCues(30);
    assert.throws(
      () => splitIntoScenes(cues, { minSceneSec: 0 }),
      RangeError
    );
    assert.throws(
      () => splitIntoScenes(cues, { maxSceneSec: -10 }),
      RangeError
    );
    assert.throws(
      () => splitIntoScenes(cues, { minSceneSec: Number.NaN }),
      RangeError
    );
    assert.throws(
      () => splitIntoScenes(cues, { minSceneSec: 120, maxSceneSec: 60 }),
      RangeError
    );

    const ok = splitIntoScenes(cues, {
      targetScenes: 3,
      minSceneSec: 20,
      maxSceneSec: 60,
    });
    assert.ok(ok.length >= 1);
  });
});
