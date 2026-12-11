import type {
  BucketRange,
  StageId,
  SubtitleCue,
  SubtitleMode,
} from '../types/ls100';

export const MAX_WATCHES = 100;
export const CHECKIN_THRESHOLD_PCT = 85;
export const SHORT_SCENE_DURATION_SEC = 5;

export interface StageDescription {
  stageId: StageId;
  title: string;
  badge: string;
  rule: string;
  isMastered: boolean;
}

/**
 * 传入已完成遍数 completedWatches（0..100），返回 100LS 阶段 ID。
 */
export function getStageIdForCompleted(completedWatches: number): StageId {
  const completed = Math.max(0, Math.floor(completedWatches));
  if (completed >= MAX_WATCHES) return 'mastered';
  if (completed === 0) return 'blind';
  if (completed === 1) return 'zhProof';
  if (completed === 2) return 'enFocus';
  if (completed <= 19) return 'shadowing';
  return 'internalize';
}

/**
 * 传入即将学习的遍数 currentWatch（1-indexed；>100 视作已达成 100 遍 mastered 终态）。
 */
export function getRecommendedSubtitleMode(currentWatch: number): SubtitleMode {
  if (currentWatch > MAX_WATCHES) return 'none';
  if (currentWatch <= 1) return 'none';
  if (currentWatch === 2) return 'zh';
  if (currentWatch === 3) return 'en';
  return 'none';
}

export function isSubtitleModeLocked(currentWatch: number): boolean {
  return currentWatch >= 1 && currentWatch <= 3;
}

export function getStageDescription(currentWatch: number): StageDescription {
  if (currentWatch > MAX_WATCHES) {
    return {
      stageId: 'mastered',
      title: '已达成 100 遍',
      badge: '已达成 100 遍 · Mastered',
      rule: '已完成 100LS 全周期训练，可继续自由复听巩固',
      isMastered: true,
    };
  }
  if (currentWatch <= 1) {
    return {
      stageId: 'blind',
      title: '盲听摸底',
      badge: '第1遍 · 盲听摸底',
      rule: '前 3 遍严格锁定：关闭字幕，专注画面与语调猜剧情',
      isMastered: false,
    };
  }
  if (currentWatch === 2) {
    return {
      stageId: 'zhProof',
      title: '中字校对',
      badge: '第2遍 · 中字校对',
      rule: '前 3 遍严格锁定：仅显示中文字幕，核对第 1 遍没猜准的地方',
      isMastered: false,
    };
  }
  if (currentWatch === 3) {
    return {
      stageId: 'enFocus',
      title: '英字攻坚',
      badge: '第3遍 · 英字攻坚',
      rule: '前 3 遍严格锁定：仅显示英文字幕，听清连读吞音与生词',
      isMastered: false,
    };
  }
  if (currentWatch <= 20) {
    return {
      stageId: 'shadowing',
      title: '盲听跟读',
      badge: `第${currentWatch}遍 · 盲听跟读`,
      rule: '默认隐藏字幕，卡壳可点“偷看字幕”并记入薄弱句',
      isMastered: false,
    };
  }
  return {
    stageId: 'internalize',
    title: '脱敏内化',
    badge: `第${currentWatch}遍 · 脱敏内化`,
    rule: '默认无字幕快速内化，适合通勤音频磨耳朵',
    isMastered: false,
  };
}

export function getStageByCompleted(completedWatches: number): StageDescription {
  const safeCompleted = Math.max(0, Math.floor(completedWatches));
  return getStageDescription(
    safeCompleted >= MAX_WATCHES ? MAX_WATCHES + 1 : safeCompleted + 1
  );
}

/**
 * 在场景区间 [startIndex, endIndex] 内查找当前时间命中的字幕索引。
 * 防御负索引/越界，并兼容重叠/嵌套时间轴（优先匹配最晚开始的活跃台词）。
 */
export function findActiveCueIndex(
  cues: SubtitleCue[],
  startIndex: number,
  endIndex: number,
  currentMs: number
): number {
  if (cues.length === 0) return -1;
  const safeStart = Math.max(0, startIndex);
  const safeEnd = Math.min(endIndex, cues.length - 1);
  if (safeStart > safeEnd) return -1;

  // 二分找最右侧 startMs <= currentMs 的下标
  let low = safeStart;
  let high = safeEnd;
  let upper = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (cues[mid].startMs <= currentMs) {
      upper = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (upper < safeStart) return -1;

  // 向左小步回扫，兼容重叠/嵌套区间（如屏幕注释包裹口语对白）
  const MAX_OVERLAP_LOOKBACK_MS = 30000;
  for (let i = upper; i >= safeStart; i -= 1) {
    const cue = cues[i];
    if (currentMs >= cue.startMs && currentMs <= cue.endMs) {
      return i;
    }
    if (currentMs - cue.startMs > MAX_OVERLAP_LOOKBACK_MS) {
      break;
    }
  }

  return -1;
}

/**
 * 计算毫秒时间戳对应的场景内 1 秒桶索引；超出场景区间返回 null。
 */
export function getCoverageBucketIndex(
  ms: number,
  sceneStartMs: number,
  sceneEndMs: number
): number | null {
  if (!Number.isFinite(ms) || ms < sceneStartMs || ms > sceneEndMs) {
    return null;
  }
  return Math.floor((ms - sceneStartMs) / 1000);
}

/**
 * 将一组无序秒桶压缩为有序闭区间数组，如 [0,1,2,5,6] -> [[0,2],[5,6]]。
 */
export function compressBucketsToRanges(
  buckets: Iterable<number>
): BucketRange[] {
  const sorted = Array.from(
    new Set(
      Array.from(buckets).filter((n) => Number.isInteger(n) && n >= 0)
    )
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return [];

  const ranges: BucketRange[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur <= end + 1) {
      end = cur;
    } else {
      ranges.push([start, end]);
      start = cur;
      end = cur;
    }
  }
  ranges.push([start, end]);
  return ranges;
}

/**
 * 将压缩秒区间还原为秒桶集合。
 */
export function expandRangesToBuckets(
  ranges: readonly BucketRange[]
): Set<number> {
  const result = new Set<number>();
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length < 2) continue;
    const start = Math.max(0, Math.floor(range[0]));
    const end = Math.max(start, Math.floor(range[1]));
    for (let s = start; s <= end; s += 1) {
      result.add(s);
    }
  }
  return result;
}

/**
 * 计算 1 秒桶覆盖率百分比（0..100）。严禁以播放头位置直接估算覆盖率。
 */
export function calculateCoveragePercent(
  coveredBucketCount: number,
  durationSec: number
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  const safeCount = Math.max(0, coveredBucketCount);
  return Math.min(100, Math.round((safeCount / durationSec) * 100));
}

export interface CheckInEligibilityInput {
  coveragePct: number;
  durationSec: number;
  isSimMode: boolean;
  completedWatches: number;
  coveredBucketCount?: number;
}

/**
 * 100LS 严格打卡准入判定：
 * - 演示模式（isSimMode）禁止写入真实遍数；
 * - 已达 100 遍（mastered）不再递增；
 * - 常规场景必须满足 coveragePct >= 85；
 * - 极短场景（<5s）兜底要求至少覆盖满全部整秒桶（或 >= 85%）。
 */
export function canCompleteWatch({
  coveragePct,
  durationSec,
  isSimMode,
  completedWatches,
  coveredBucketCount,
}: CheckInEligibilityInput): boolean {
  if (isSimMode) return false;
  if (completedWatches >= MAX_WATCHES) return false;
  if (coveragePct >= CHECKIN_THRESHOLD_PCT) return true;
  if (
    durationSec > 0 &&
    durationSec < SHORT_SCENE_DURATION_SEC &&
    coveredBucketCount !== undefined
  ) {
    return coveredBucketCount >= Math.max(1, Math.floor(durationSec));
  }
  return false;
}

/**
 * 计算距离 85% 达标还差的百分比与估算句数，用于透明打卡提示。
 */
export function getCheckInGap(
  coveragePct: number,
  sceneCueCount: number
): { remainingPct: number; remainingCues: number } {
  const remainingPct = Math.max(
    0,
    CHECKIN_THRESHOLD_PCT - Math.max(0, Math.round(coveragePct))
  );
  if (remainingPct === 0) {
    return { remainingPct: 0, remainingCues: 0 };
  }
  const remainingCues =
    sceneCueCount <= 0
      ? 0
      : Math.max(1, Math.ceil((remainingPct / 100) * sceneCueCount));
  return { remainingPct, remainingCues };
}

/**
 * 计算整部影片的平均遍数与总进度百分比（严格防御 scenesCount === 0 除零产生 NaN）。
 */
export function computeOverallProgress(
  scenesCount: number,
  totalCompleted: number
): { avgWatch: string; overallPct: number } {
  if (!Number.isFinite(scenesCount) || scenesCount <= 0) {
    return { avgWatch: '0.0', overallPct: 0 };
  }
  const safeCompleted = Math.max(0, totalCompleted);
  const avgWatch = (safeCompleted / scenesCount).toFixed(1);
  const overallPct = Math.min(
    100,
    Math.round((safeCompleted / (scenesCount * MAX_WATCHES)) * 100)
  );
  return { avgWatch, overallPct };
}

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const SUBTITLE_MODE_LABELS: Record<SubtitleMode, string> = {
  none: '隐字幕',
  zh: '仅中文',
  en: '仅英文',
  bilingual: '中英双语',
};
