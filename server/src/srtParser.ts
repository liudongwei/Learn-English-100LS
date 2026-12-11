import type { SubtitleCue } from './types.js';

export interface ParseSrtOptions {
  /**
   * When `false` (default), pure-Chinese screen annotations / translator notes
   * (cues without English dialogue) are filtered out so `en` is never polluted
   * with Chinese text.
   * Set `true` when parsing a standalone Chinese SRT track for `mergeChineseCues`.
   */
  allowChineseOnly?: boolean;
  /**
   * Filter ASS positioned/drawing overlay lines (e.g. `{\pos(x,y)}`, `{\move(...)}`,
   * `{\p1}`) that typically represent on-screen signs, credits, or translator footnotes.
   * Defaults to `true`.
   */
  filterPositionedOverlays?: boolean;
}

const TIME_RE =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

const ASS_POSITION_OR_DRAW_RE =
  /\{\\[^}]*(?:(?:pos|move|org)\s*\(|\\?p[1-9]\d*(?:\\|\}))/i;

const FANSUB_CREDIT_PATTERNS = [
  /www\.yyets\.com/i,
  /仅供交流学习/,
  /禁止商用盈利/,
  /原创翻译\s*双语字幕/,
  /最新连载海外影视剧下载/,
  /经典放映室/,
  /友情支持\s*@/,
  /^(?:双字幕制作|字幕制作|字幕校对|压制)\s*[:：]/,
  /^(?:翻译|校对|时间轴|后期|总监)\s*(?:[:：]|\s{2,})/,
  /^(?:主演|导演|编剧|制片)\s*[:：]/,
];

function parseTimeToMs(
  h: string,
  m: string,
  s: string,
  ms: string
): number | null {
  const hours = Number(h);
  const minutes = Number(m);
  const seconds = Number(s);
  const millis = Number(ms.padEnd(3, '0'));
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3_600_000 + minutes * 60_000 + seconds * 1_000 + millis;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/(?:&apos;|&#39;)/gi, "'");
}

function stripTagsAndSplitLines(
  rawLines: string[],
  filterPositionedOverlays: boolean
): string[] {
  const result: string[] = [];

  for (const raw of rawLines) {
    if (filterPositionedOverlays && ASS_POSITION_OR_DRAW_RE.test(raw)) {
      continue;
    }

    // Convert HTML <br> and ASS \N / \n line breaks BEFORE stripping tags
    const withBreaks = raw
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/\\[Nn]/g, '\n');

    const cleaned = decodeHtmlEntities(
      withBreaks
        .replace(/\{\\[^}]*\}/g, '') // ASS tags like {\an9}, {\fn...}
        .replace(/<\/?[a-zA-Z][^>]*>/g, '') // HTML tags like <i>, <font>, </b>
        .replace(/[\u200B\uFEFF]/g, '')
    );

    for (const part of cleaned.split('\n')) {
      const trimmed = part.trim();
      if (trimmed) {
        result.push(trimmed);
      }
    }
  }

  return result;
}

function isFansubCredit(cleanedText: string): boolean {
  return FANSUB_CREDIT_PATTERNS.some((re) => re.test(cleanedText));
}

function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function hasLatin(text: string): boolean {
  return /[a-zA-Z]/.test(text);
}

function isEnglishUtterance(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || hasCjk(trimmed)) return false;
  const words = trimmed.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) ?? [];
  if (words.length >= 2) return true;
  if (words.length === 1 && words[0].length >= 2 && /[.!?…"”'’]$/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Splits a single line containing concatenated bilingual text
 * (e.g. "但我有次遇到了林戈·斯塔尔[披头士乐队]but I once saw Ringo Starr."
 * or "Well, this is tart. 这可是酸的") without breaking Chinese lines that merely
 * quote a single English name/brand (e.g. "我喜欢 iPhone 手机").
 */
function splitInlineBilingual(line: string): { en: string; zh: string } | null {
  if (!hasCjk(line) || !hasLatin(line)) return null;

  // Case 1: Chinese prefix followed by an English utterance suffix
  let lastCjkIdx = -1;
  for (let i = line.length - 1; i >= 0; i--) {
    if (/[\u4e00-\u9fff]/.test(line[i])) {
      lastCjkIdx = i;
      break;
    }
  }

  if (lastCjkIdx !== -1) {
    let splitPos = lastCjkIdx + 1;
    // Include trailing Chinese punctuation / closing brackets attached to the zh part
    while (
      splitPos < line.length &&
      /[\u3000-\u303f\uff00-\uffef\]）)】》」”’！？。…，、；：]/.test(
        line[splitPos]
      )
    ) {
      splitPos++;
    }

    const zhPart = line.slice(0, splitPos).trim();
    const enPart = line.slice(splitPos).trim();
    if (zhPart && enPart && isEnglishUtterance(enPart)) {
      return { en: enPart, zh: zhPart };
    }
  }

  // Case 2: English utterance prefix followed by a Chinese suffix
  let firstCjkIdx = -1;
  for (let i = 0; i < line.length; i++) {
    if (/[\u4e00-\u9fff]/.test(line[i])) {
      firstCjkIdx = i;
      break;
    }
  }

  if (firstCjkIdx > 0) {
    let splitPos = firstCjkIdx;
    while (
      splitPos > 0 &&
      /[《「“【（\[]/.test(line[splitPos - 1])
    ) {
      splitPos--;
    }

    const enPart = line.slice(0, splitPos).trim();
    const zhPart = line.slice(splitPos).trim();
    if (enPart && zhPart && isEnglishUtterance(enPart)) {
      return { en: enPart, zh: zhPart };
    }
  }

  return null;
}

function splitBilingualLines(lines: string[]): { en: string; zh?: string } {
  const enLines: string[] = [];
  const zhLines: string[] = [];

  for (const line of lines) {
    if (hasCjk(line) && hasLatin(line)) {
      const inlineSplit = splitInlineBilingual(line);
      if (inlineSplit) {
        enLines.push(inlineSplit.en);
        zhLines.push(inlineSplit.zh);
        continue;
      }
    }

    if (hasCjk(line)) {
      zhLines.push(line);
    } else {
      enLines.push(line);
    }
  }

  return {
    en: enLines.join(' ').trim(),
    zh: zhLines.length > 0 ? zhLines.join(' ').trim() : undefined,
  };
}

function normalizeAndDedupeCues(sortedCues: SubtitleCue[]): SubtitleCue[] {
  const normalized: SubtitleCue[] = [];

  for (const cue of sortedCues) {
    const prev = normalized[normalized.length - 1];
    if (
      prev &&
      prev.startMs === cue.startMs &&
      prev.endMs === cue.endMs &&
      prev.isLyric === cue.isLyric
    ) {
      // Deduplicate identical cues or merge same-timestamp split lines cleanly
      if (prev.en === cue.en) {
        if (!prev.zh && cue.zh) {
          prev.zh = cue.zh;
        }
        continue;
      }
      prev.en = [prev.en, cue.en].filter(Boolean).join(' ').trim();
      if (cue.zh && cue.zh !== prev.zh) {
        prev.zh = [prev.zh, cue.zh].filter(Boolean).join(' ').trim();
      }
      continue;
    }

    normalized.push({ ...cue });
  }

  return normalized.map((cue, idx) => ({
    ...cue,
    id: idx + 1,
  }));
}

/**
 * Parses an SRT file (single-language or bilingual) into chronologically sorted,
 * cleaned SubtitleCue entries with fansub credits and pure-Chinese screen notes removed.
 */
export function parseSrt(
  content: string,
  options: ParseSrtOptions = {}
): SubtitleCue[] {
  const allowChineseOnly = options.allowChineseOnly ?? false;
  const filterPositionedOverlays = options.filterPositionedOverlays ?? true;

  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // Split blocks even when blank lines contain stray spaces/tabs
  const blocks = normalized.split(/\n[ \t]*\n+/);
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
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    const textRawLines = rawLines.slice(timeLineIndex + 1);
    const cleanedLines = stripTagsAndSplitLines(
      textRawLines,
      filterPositionedOverlays
    );
    if (cleanedLines.length === 0) continue;

    const combined = cleanedLines.join('\n');
    if (isFansubCredit(combined)) continue;

    const isLyric = /♪/.test(combined);
    const strippedLines = cleanedLines
      .map((l) => l.replace(/♪/g, '').trim())
      .filter(Boolean);
    if (strippedLines.length === 0) continue;

    const { en, zh } = splitBilingualLines(strippedLines);

    if (!en) {
      if (!allowChineseOnly || !zh) continue;
      cues.push({
        id: 0,
        startMs,
        endMs,
        en: '',
        zh,
        isLyric,
      });
      continue;
    }

    // Drop punctuation-only noise lines in English mode
    if (!/[a-zA-Z0-9]/.test(en)) continue;

    cues.push({
      id: 0,
      startMs,
      endMs,
      en,
      zh,
      isLyric,
    });
  }

  cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  return normalizeAndDedupeCues(cues);
}

/**
 * Merges a separate Chinese SRT cue list into a primary English cue list
 * by timestamp overlap (aggregating split Chinese lines) with ±500ms nearest-cue fallback.
 */
export function mergeChineseCues(
  primary: SubtitleCue[],
  chinese: SubtitleCue[]
): SubtitleCue[] {
  if (chinese.length === 0) return primary;

  const TOLERANCE_MS = 500;
  let j = 0;

  return primary.map((cue) => {
    if (cue.zh) return cue;

    while (j < chinese.length && chinese[j].endMs < cue.startMs - TOLERANCE_MS) {
      j++;
    }

    const overlapping: Array<{ cue: SubtitleCue; overlap: number; ratio: number }> = [];
    let bestNear: SubtitleCue | undefined;
    let bestNearDist = Number.POSITIVE_INFINITY;
    const cueMid = (cue.startMs + cue.endMs) / 2;

    for (let k = j; k < chinese.length; k++) {
      const candidate = chinese[k];
      if (candidate.startMs > cue.endMs + TOLERANCE_MS) break;

      const text = (candidate.zh || candidate.en).trim();
      if (!text) continue;

      const overlap =
        Math.min(cue.endMs, candidate.endMs) -
        Math.max(cue.startMs, candidate.startMs);

      if (overlap > 0) {
        const candDuration = Math.max(1, candidate.endMs - candidate.startMs);
        overlapping.push({
          cue: candidate,
          overlap,
          ratio: overlap / candDuration,
        });
      } else {
        const gap = Math.max(
          cue.startMs - candidate.endMs,
          candidate.startMs - cue.endMs
        );
        if (gap <= TOLERANCE_MS) {
          const candMid = (candidate.startMs + candidate.endMs) / 2;
          const dist = Math.abs(cueMid - candMid);
          if (dist < bestNearDist) {
            bestNearDist = dist;
            bestNear = candidate;
          }
        }
      }
    }

    if (overlapping.length > 0) {
      // Keep all Chinese cues substantially covered by this English cue,
      // or fall back to the single highest-overlap match.
      const significant = overlapping.filter((item) => item.ratio >= 0.35);
      const selected =
        significant.length > 0
          ? significant
          : [overlapping.reduce((a, b) => (b.overlap > a.overlap ? b : a))];

      const parts: string[] = [];
      for (const item of selected) {
        const t = (item.cue.zh || item.cue.en).trim();
        if (t && !parts.includes(t)) {
          parts.push(t);
        }
      }

      if (parts.length > 0) {
        return {
          ...cue,
          zh: parts.join(' '),
        };
      }
    }

    if (!bestNear) return cue;
    return {
      ...cue,
      zh: (bestNear.zh || bestNear.en).trim(),
    };
  });
}
