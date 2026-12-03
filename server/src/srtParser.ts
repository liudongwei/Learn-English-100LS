import type { SubtitleCue } from './types.js';

const TIME_RE =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;

const FANSUB_CREDIT_PATTERNS = [
  /www\.yyets\.com/i,
  /仅供交流学习/,
  /禁止商用盈利/,
  /原创翻译\s*双语字幕/,
  /最新连载海外影视剧下载/,
  /经典放映室/,
  /友情支持\s*@/,
  /^(翻译|校对|时间轴|后期|总监)\s{2,}/,
];

function parseTimeToMs(h: string, m: string, s: string, ms: string): number {
  return (
    Number(h) * 3_600_000 +
    Number(m) * 60_000 +
    Number(s) * 1_000 +
    Number(ms)
  );
}

function stripTags(raw: string): string {
  return raw
    .replace(/\{\\[^}]*\}/g, '') // ASS tags like {\an9}, {\pos(35,235)}
    .replace(/<[^>]+>/g, '') // HTML tags like <i>, <font>
    .replace(/\u200B/g, '')
    .trim();
}

function isFansubCredit(rawLines: string[], cleanedText: string): boolean {
  const hasPosTag = rawLines.some((line) => /\{\\pos\(/i.test(line));
  if (hasPosTag && FANSUB_CREDIT_PATTERNS.some((re) => re.test(cleanedText))) {
    return true;
  }
  return FANSUB_CREDIT_PATTERNS.some((re) => re.test(cleanedText));
}

function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function hasLatin(text: string): boolean {
  return /[a-zA-Z]/.test(text);
}

function splitBilingualLines(lines: string[]): { en: string; zh?: string } {
  if (lines.length === 1) {
    const line = lines[0];
    if (hasCjk(line) && !hasLatin(line)) {
      return { en: '', zh: line };
    }
    return { en: line };
  }

  const zhLines: string[] = [];
  const enLines: string[] = [];

  for (const line of lines) {
    if (hasCjk(line) && !/^[A-Za-z0-9\s.,!?'"’\-:;♪()]+$/.test(line)) {
      zhLines.push(line);
    } else {
      enLines.push(line);
    }
  }

  if (enLines.length > 0 && zhLines.length > 0) {
    return {
      en: enLines.join(' ').trim(),
      zh: zhLines.join(' ').trim(),
    };
  }

  // Fallback: single-language multi-line cue
  const joined = lines.join(' ').trim();
  if (hasCjk(joined) && !hasLatin(joined)) {
    return { en: '', zh: joined };
  }
  return { en: joined };
}

/**
 * Parses an SRT file (single-language or bilingual) into chronologically sorted,
 * cleaned SubtitleCue entries with fansub credits removed.
 */
export function parseSrt(content: string): SubtitleCue[] {
  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const rawLines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length < 2) continue;

    const timeLineIndex = rawLines.findIndex((l) => TIME_RE.test(l));
    if (timeLineIndex === -1) continue;

    const match = TIME_RE.exec(rawLines[timeLineIndex]);
    if (!match) continue;

    const startMs = parseTimeToMs(match[1], match[2], match[3], match[4]);
    const endMs = parseTimeToMs(match[5], match[6], match[7], match[8]);
    if (endMs <= startMs) continue;

    const textRawLines = rawLines.slice(timeLineIndex + 1);
    const cleanedLines = textRawLines.map(stripTags).filter(Boolean);
    if (cleanedLines.length === 0) continue;

    const combined = cleanedLines.join('\n');
    if (isFansubCredit(textRawLines, combined)) continue;

    const isLyric = /♪/.test(combined);
    const strippedLines = cleanedLines
      .map((l) => l.replace(/♪/g, '').trim())
      .filter(Boolean);
    if (strippedLines.length === 0) continue;

    const { en, zh } = splitBilingualLines(strippedLines);
    if (!en && !zh) continue;

    cues.push({
      id: 0,
      startMs,
      endMs,
      en: en || zh || '',
      zh,
      isLyric,
    });
  }

  cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  return cues.map((cue, idx) => ({
    ...cue,
    id: idx + 1,
  }));
}

/**
 * Merges a separate Chinese SRT into a primary English cue list by nearest timestamp overlap.
 */
export function mergeChineseCues(
  primary: SubtitleCue[],
  chinese: SubtitleCue[]
): SubtitleCue[] {
  if (chinese.length === 0) return primary;

  let j = 0;
  return primary.map((cue) => {
    if (cue.zh) return cue;

    while (j < chinese.length && chinese[j].endMs < cue.startMs - 500) {
      j++;
    }

    let bestMatch: SubtitleCue | undefined;
    let bestOverlap = 0;

    for (let k = j; k < chinese.length; k++) {
      const candidate = chinese[k];
      if (candidate.startMs > cue.endMs + 500) break;

      const overlap =
        Math.min(cue.endMs, candidate.endMs) -
        Math.max(cue.startMs, candidate.startMs);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestMatch = candidate;
      }
    }

    if (!bestMatch) return cue;
    return {
      ...cue,
      zh: bestMatch.zh || bestMatch.en,
    };
  });
}
