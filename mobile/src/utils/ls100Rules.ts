import type { SubtitleCue, SubtitleMode } from '../types/ls100';
import type { StageId } from '../theme/theme';

/**
 * Watch count passed in is the NEXT watch number (1-indexed).
 * e.g. completedCount = 0 -> currentWatch = 1 -> forced blind listening.
 */
export function getRecommendedSubtitleMode(currentWatch: number): SubtitleMode {
  if (currentWatch <= 1) return 'none';
  if (currentWatch === 2) return 'zh';
  if (currentWatch === 3) return 'en';
  return 'none';
}

export function isSubtitleModeLocked(currentWatch: number): boolean {
  return currentWatch <= 3;
}

export function getStageDescription(currentWatch: number): {
  stageId: StageId;
  badge: string;
  rule: string;
} {
  if (currentWatch <= 1) {
    return {
      stageId: 'blind',
      badge: '第1遍 · 盲听摸底',
      rule: '原则上关闭字幕，专注画面与语调猜剧情',
    };
  }
  if (currentWatch === 2) {
    return {
      stageId: 'zhProof',
      badge: '第2遍 · 中字校对',
      rule: '仅显示中文字幕，核对第1遍没猜准的地方',
    };
  }
  if (currentWatch === 3) {
    return {
      stageId: 'enFocus',
      badge: '第3遍 · 英字攻坚',
      rule: '仅显示英文字幕，听清连读吞音与生词',
    };
  }
  if (currentWatch <= 20) {
    return {
      stageId: 'shadowing',
      badge: `第${currentWatch}遍 · 盲听跟读`,
      rule: '默认隐藏字幕，卡壳可点“偷看字幕”并记入薄弱句',
    };
  }
  return {
    stageId: 'internalize',
    badge: `第${currentWatch}遍 · 脱敏内化`,
    rule: '默认无字幕快速内化，适合通勤音频磨耳朵',
  };
}

export function findActiveCueIndex(
  cues: SubtitleCue[],
  startIndex: number,
  endIndex: number,
  currentMs: number
): number {
  let low = startIndex;
  let high = Math.min(endIndex, cues.length - 1);

  while (low <= high) {
    const mid = (low + high) >> 1;
    const cue = cues[mid];
    if (currentMs < cue.startMs) {
      high = mid - 1;
    } else if (currentMs > cue.endMs) {
      low = mid + 1;
    } else {
      return mid;
    }
  }
  return -1;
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
