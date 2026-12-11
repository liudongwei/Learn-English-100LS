/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SubtitleCue } from '../src/types/ls100';
import {
  calculateCoveragePercent,
  canCompleteWatch,
  compressBucketsToRanges,
  computeOverallProgress,
  expandRangesToBuckets,
  findActiveCueIndex,
  formatMs,
  getCheckInGap,
  getCoverageBucketIndex,
  getRecommendedSubtitleMode,
  getStageByCompleted,
  getStageDescription,
  getStageIdForCompleted,
  isSubtitleModeLocked,
} from '../src/utils/ls100Rules';

describe('ls100Rules stage progression & 100-watch mastered terminal state', () => {
  it('maps completed watch counts (0..101) to exact 6-stage StageId and descriptions', () => {
    const cases: Array<{
      completed: number;
      expectedStage: string;
      mastered: boolean;
    }> = [
      { completed: 0, expectedStage: 'blind', mastered: false },
      { completed: 1, expectedStage: 'zhProof', mastered: false },
      { completed: 2, expectedStage: 'enFocus', mastered: false },
      { completed: 3, expectedStage: 'shadowing', mastered: false },
      { completed: 19, expectedStage: 'shadowing', mastered: false },
      { completed: 20, expectedStage: 'internalize', mastered: false },
      { completed: 99, expectedStage: 'internalize', mastered: false },
      { completed: 100, expectedStage: 'mastered', mastered: true },
      { completed: 101, expectedStage: 'mastered', mastered: true },
    ];

    for (const c of cases) {
      assert.equal(getStageIdForCompleted(c.completed), c.expectedStage);
      const desc = getStageByCompleted(c.completed);
      assert.equal(desc.stageId, c.expectedStage);
      assert.equal(desc.isMastered, c.mastered);
      assert.ok(!desc.badge.includes('101'), `unexpected 101 in badge: ${desc.badge}`);
      assert.ok(!desc.title.includes('101'), `unexpected 101 in title: ${desc.title}`);
    }

    // Negative and fractional values clamp safely
    assert.equal(getStageByCompleted(-5).stageId, 'blind');
    assert.equal(getStageByCompleted(2.9).stageId, 'enFocus');
    assert.equal(getStageDescription(101).stageId, 'mastered');
    assert.equal(getStageDescription(101).isMastered, true);
  });

  it('enforces subtitle mode recommendation and strict lock for watches 1-3 only', () => {
    assert.equal(getRecommendedSubtitleMode(1), 'none');
    assert.equal(getRecommendedSubtitleMode(2), 'zh');
    assert.equal(getRecommendedSubtitleMode(3), 'en');
    assert.equal(getRecommendedSubtitleMode(4), 'none');
    assert.equal(getRecommendedSubtitleMode(100), 'none');
    assert.equal(getRecommendedSubtitleMode(101), 'none');

    assert.equal(isSubtitleModeLocked(1), true);
    assert.equal(isSubtitleModeLocked(2), true);
    assert.equal(isSubtitleModeLocked(3), true);
    assert.equal(isSubtitleModeLocked(0), false);
    assert.equal(isSubtitleModeLocked(4), false);
    assert.equal(isSubtitleModeLocked(100), false);
    assert.equal(isSubtitleModeLocked(101), false);
  });
});

describe('ls100Rules.findActiveCueIndex boundary & overlap safety', () => {
  const sampleCues: SubtitleCue[] = [
    { id: 1, startMs: 1_000, endMs: 3_000, en: 'First', zh: '第一句', isLyric: false },
    { id: 2, startMs: 5_000, endMs: 7_000, en: 'Second', zh: '第二句', isLyric: false },
    // Nested/overlapping cues: outer [10000..20000] wraps inner [12000..15000]
    { id: 3, startMs: 10_000, endMs: 20_000, en: 'Outer lyric', zh: '外层歌词', isLyric: true },
    { id: 4, startMs: 12_000, endMs: 15_000, en: 'Inner dialogue', zh: '内层对白', isLyric: false },
    { id: 5, startMs: 25_000, endMs: 27_000, en: 'Last', zh: '末句', isLyric: false },
  ];

  it('handles empty array, negative startIndex, out-of-bounds endIndex, and inverted ranges', () => {
    assert.equal(findActiveCueIndex([], 0, 10, 1_500), -1);
    assert.equal(findActiveCueIndex(sampleCues, -10, 999, 1_500), 0);
    assert.equal(findActiveCueIndex(sampleCues, 3, 1, 13_000), -1);
    assert.equal(findActiveCueIndex(sampleCues, 10, 20, 25_500), -1);
  });

  it('returns -1 before first cue, in silence gaps, and after last cue', () => {
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 500), -1);
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 4_000), -1);
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 30_000), -1);
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 1_000), 0);
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 3_000), 0);
  });

  it('handles overlapping and nested cue intervals without dropping outer cue', () => {
    // At 13s, both cue[2] and cue[3] are active; latest-starting cue[3] wins
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 13_000), 3);
    // At 17s, inner cue[3] ended at 15s, lookback must still recover outer cue[2]
    assert.equal(findActiveCueIndex(sampleCues, 0, 4, 17_000), 2);
  });
});

describe('ls100Rules coverage bucket anti-cheat & progress utilities', () => {
  it('computes bucket indices and compresses/expands bucket ranges accurately', () => {
    assert.equal(getCoverageBucketIndex(9_999, 10_000, 20_000), null);
    assert.equal(getCoverageBucketIndex(20_001, 10_000, 20_000), null);
    assert.equal(getCoverageBucketIndex(Number.NaN, 10_000, 20_000), null);
    assert.equal(getCoverageBucketIndex(10_000, 10_000, 20_000), 0);
    assert.equal(getCoverageBucketIndex(13_900, 10_000, 20_000), 3);

    const ranges = compressBucketsToRanges([6, 5, 0, 2, 1, 2, -1, 1.5, 10]);
    assert.deepEqual(ranges, [
      [0, 2],
      [5, 6],
      [10, 10],
    ]);

    const expanded = expandRangesToBuckets(ranges);
    assert.deepEqual(
      Array.from(expanded).sort((a, b) => a - b),
      [0, 1, 2, 5, 6, 10]
    );
    assert.deepEqual(compressBucketsToRanges([]), []);
  });

  it('calculates coverage percent safely and caps at 100', () => {
    assert.equal(calculateCoveragePercent(0, 100), 0);
    assert.equal(calculateCoveragePercent(85, 100), 85);
    assert.equal(calculateCoveragePercent(120, 100), 100);
    assert.equal(calculateCoveragePercent(10, 0), 0);
    assert.equal(calculateCoveragePercent(10, Number.NaN), 0);
  });

  it('enforces anti-cheat rules in canCompleteWatch (no fast-forward bypass, no sim check-in, short scene fallback, mastered cap)', () => {
    // Fast-forward / jump to last cue with only 2s played out of 240s (~1%) MUST fail
    assert.equal(
      canCompleteWatch({
        coveragePct: calculateCoveragePercent(2, 240),
        durationSec: 240,
        isSimMode: false,
        completedWatches: 0,
        coveredBucketCount: 2,
      }),
      false
    );

    // 84% fails, 85% succeeds
    assert.equal(
      canCompleteWatch({
        coveragePct: 84,
        durationSec: 200,
        isSimMode: false,
        completedWatches: 0,
      }),
      false
    );
    assert.equal(
      canCompleteWatch({
        coveragePct: 85,
        durationSec: 200,
        isSimMode: false,
        completedWatches: 0,
      }),
      true
    );

    // Sim mode ALWAYS returns false even at 100%
    assert.equal(
      canCompleteWatch({
        coveragePct: 100,
        durationSec: 200,
        isSimMode: true,
        completedWatches: 0,
        coveredBucketCount: 200,
      }),
      false
    );

    // Mastered (completed >= 100) ALWAYS returns false
    assert.equal(
      canCompleteWatch({
        coveragePct: 100,
        durationSec: 200,
        isSimMode: false,
        completedWatches: 100,
        coveredBucketCount: 200,
      }),
      false
    );
    assert.equal(
      canCompleteWatch({
        coveragePct: 100,
        durationSec: 200,
        isSimMode: false,
        completedWatches: 101,
      }),
      false
    );

    // Short scene (<5s) fallback requires full integer-second buckets
    assert.equal(
      canCompleteWatch({
        coveragePct: 75,
        durationSec: 4,
        isSimMode: false,
        completedWatches: 0,
        coveredBucketCount: 3,
      }),
      false
    );
    assert.equal(
      canCompleteWatch({
        coveragePct: 75,
        durationSec: 4,
        isSimMode: false,
        completedWatches: 0,
        coveredBucketCount: 4,
      }),
      true
    );
  });

  it('computes transparent check-in gap, overall progress without NaN, and formatted timestamps', () => {
    assert.deepEqual(getCheckInGap(50, 60), { remainingPct: 35, remainingCues: 21 });
    assert.deepEqual(getCheckInGap(85, 60), { remainingPct: 0, remainingCues: 0 });
    assert.deepEqual(getCheckInGap(92, 60), { remainingPct: 0, remainingCues: 0 });
    assert.deepEqual(getCheckInGap(40, 0), { remainingPct: 45, remainingCues: 0 });

    // Prevent NaN when scenesCount === 0
    assert.deepEqual(computeOverallProgress(0, 0), { avgWatch: '0.0', overallPct: 0 });
    assert.deepEqual(computeOverallProgress(25, 125), { avgWatch: '5.0', overallPct: 5 });
    assert.deepEqual(computeOverallProgress(10, 1000), { avgWatch: '100.0', overallPct: 100 });

    assert.equal(formatMs(-1000), '00:00');
    assert.equal(formatMs(65_000), '01:05');
    assert.equal(formatMs(3_661_000), '61:01');
  });
});
