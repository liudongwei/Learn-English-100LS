import type {
  KeyExpression,
  Movie100LSData,
  MovieScene,
  MovieSlicePackageV2,
  MovieSliceSceneV2,
  SubtitleCue,
} from '../types/ls100';
import { formatMs } from './ls100Rules';

export const LARGE_FILE_THRESHOLD_BYTES = 500 * 1024 * 1024; // 500 MB

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export interface ParsedImportPackage {
  movieData: Movie100LSData;
  normalizedV2: MovieSlicePackageV2;
  sourceKind: 'json' | 'srt';
  usedLegacyLetter: boolean;
}

export type ImportParseResult =
  | { ok: true; data: ParsedImportPackage }
  | { ok: false; error: string };

/**
 * 归一化场景编号：
 * 优先正整数 `scene_no` / `sceneNo` / `index` / `scene`；
 * 兼容旧版 `letter`（数字串直接转整数，单字母 `A-Z` 按序转 `1-26`）；
 * 再兼容 `id` 尾部数字（如 `scene-01` → `1`）。
 */
export function resolveSceneNo(
  raw: Record<string, unknown>,
  fallbackIndex: number
): { sceneNo: number; fromLetter: boolean } {
  const directCandidates = [raw.scene_no, raw.sceneNo, raw.index, raw.scene];
  for (const val of directCandidates) {
    if (typeof val === 'number' && Number.isInteger(val) && val >= 1) {
      return { sceneNo: val, fromLetter: false };
    }
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      const n = Number(val.trim());
      if (n >= 1) return { sceneNo: n, fromLetter: false };
    }
  }

  if (typeof raw.letter === 'string' && raw.letter.trim()) {
    const trimmed = raw.letter.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (n >= 1) return { sceneNo: n, fromLetter: true };
    }
    if (/^[a-zA-Z]$/.test(trimmed)) {
      const code = trimmed.toUpperCase().charCodeAt(0) - 64; // A -> 1 .. Z -> 26
      return { sceneNo: code, fromLetter: true };
    }
  }

  if (typeof raw.id === 'string') {
    const match = /(\d+)$/.exec(raw.id.trim());
    if (match) {
      const n = Number(match[1]);
      if (n >= 1) return { sceneNo: n, fromLetter: false };
    }
  }

  return { sceneNo: Math.max(1, fallbackIndex), fromLetter: false };
}

/**
 * 解析毫秒/秒数值或时间字符串（"MM:SS" / "HH:MM:SS" / "HH:MM:SS,mmm" / "MM:SS.mmm"）。
 */
export function parseTimeValueToMs(
  value: unknown,
  isSecondsField = false
): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value < 0) return null;
    return Math.round(isSecondsField ? value * 1000 : value);
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(isSecondsField ? num * 1000 : num);
  }

  // HH:MM:SS(.mmm|,mmm) or MM:SS(.mmm|,mmm)
  const hms = /^(\d{1,2}):(\d{2}):(\d{2})(?:[,.](\d{1,3}))?$/.exec(trimmed);
  if (hms) {
    const h = Number(hms[1]);
    const m = Number(hms[2]);
    const s = Number(hms[3]);
    const ms = hms[4] ? Number(hms[4].padEnd(3, '0')) : 0;
    if (m >= 60 || s >= 60) return null;
    return h * 3_600_000 + m * 60_000 + s * 1_000 + ms;
  }

  const msMatch = /^(\d{1,3}):(\d{2})(?:[,.](\d{1,3}))?$/.exec(trimmed);
  if (msMatch) {
    const m = Number(msMatch[1]);
    const s = Number(msMatch[2]);
    const ms = msMatch[3] ? Number(msMatch[3].padEnd(3, '0')) : 0;
    if (s >= 60) return null;
    return m * 60_000 + s * 1_000 + ms;
  }

  return null;
}

function parseKeyExpressions(raw: unknown): KeyExpression[] {
  if (!Array.isArray(raw)) return [];
  const list: KeyExpression[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.phrase === 'string' &&
      obj.phrase.trim() &&
      typeof obj.meaning === 'string' &&
      obj.meaning.trim()
    ) {
      list.push({
        phrase: obj.phrase.trim(),
        meaning: obj.meaning.trim(),
        workplaceExample:
          typeof obj.workplaceExample === 'string'
            ? obj.workplaceExample.trim()
            : '',
      });
    }
  }
  return list;
}

function normalizeCueList(rawCues: unknown): SubtitleCue[] {
  if (!Array.isArray(rawCues)) return [];
  const cues: SubtitleCue[] = [];
  for (let i = 0; i < rawCues.length; i += 1) {
    const item = rawCues[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const startMs = parseTimeValueToMs(obj.startMs ?? obj.start);
    const endMs = parseTimeValueToMs(obj.endMs ?? obj.end);
    const en = typeof obj.en === 'string' ? obj.en.trim() : '';
    const zh =
      typeof obj.zh === 'string' && obj.zh.trim() ? obj.zh.trim() : undefined;
    if (startMs === null || endMs === null || endMs <= startMs || !en) {
      continue;
    }
    cues.push({
      id:
        typeof obj.id === 'number' && Number.isInteger(obj.id) && obj.id >= 1
          ? obj.id
          : i + 1,
      startMs,
      endMs,
      en,
      zh,
      isLyric: Boolean(obj.isLyric),
    });
  }
  cues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return cues.map((c, idx) => ({ ...c, id: idx + 1 }));
}

export function slugifyMovieId(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return ascii ? `film-${ascii}-${Date.now().toString(36)}` : `film-${Date.now().toString(36)}`;
}

/**
 * 解析用户粘贴或从局域网拉取的字幕分场景 JSON：
 * 兼容 `MovieSlicePackageV2` (`schemaVersion: 2`)、v1 `Movie100LSData` (`version: 1`)、
 * 裸 `scenes` 数组以及旧版 `letter: "A".."Z"`。
 */
export function parseImportJsonPackage(
  rawInput: string | unknown,
  fallbackTitle?: string
): ImportParseResult {
  let parsed: unknown = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { ok: false, error: 'JSON 内容为空，请粘贴内容或选择 .json 文件' };
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { ok: false, error: 'JSON 语法格式有误，请检查括号与引号是否完整' };
    }
  }

  let rootObj: Record<string, unknown>;
  let rawScenes: unknown[];

  if (Array.isArray(parsed)) {
    rootObj = {};
    rawScenes = parsed;
  } else if (parsed && typeof parsed === 'object') {
    rootObj = parsed as Record<string, unknown>;
    if (!Array.isArray(rootObj.scenes)) {
      return {
        ok: false,
        error: '缺少 scenes 场景数组字段（支持顶层对象或直接粘贴 scenes 数组）',
      };
    }
    rawScenes = rootObj.scenes;
  } else {
    return { ok: false, error: 'JSON 顶层必须是对象或场景数组' };
  }

  if (rawScenes.length === 0) {
    return { ok: false, error: 'scenes 场景列表为空，至少需要 1 个有效场景' };
  }

  const normalizedCues = normalizeCueList(rootObj.cues);
  const titleFromJson =
    typeof rootObj.title === 'string' && rootObj.title.trim()
      ? rootObj.title.trim()
      : '';
  const effectiveTitle =
    (fallbackTitle && fallbackTitle.trim()) || titleFromJson || '导入影片';
  const titleEn =
    typeof rootObj.titleEn === 'string' && rootObj.titleEn.trim()
      ? rootObj.titleEn.trim()
      : effectiveTitle;
  const movieId =
    typeof rootObj.movieId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(rootObj.movieId)
      ? rootObj.movieId
      : slugifyMovieId(effectiveTitle);
  const aiEnriched = Boolean(rootObj.aiEnriched);

  let usedLegacyLetter = false;
  const seenSceneNos = new Set<number>();

  interface DraftScene {
    sceneNo: number;
    title: string;
    titleEn: string;
    summary: string;
    startMs: number;
    endMs: number;
    cueStartIndex: number;
    cueEndIndex: number;
    cueCount: number;
    keyExpressions: KeyExpression[];
    letter?: string;
  }

  const drafts: DraftScene[] = [];

  for (let i = 0; i < rawScenes.length; i += 1) {
    const entry = rawScenes[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, error: `第 ${i + 1} 个场景不是有效的 JSON 对象` };
    }
    const obj = entry as Record<string, unknown>;
    const resolved = resolveSceneNo(obj, i + 1);
    if (resolved.fromLetter) usedLegacyLetter = true;

    let sceneNo = resolved.sceneNo;
    while (seenSceneNos.has(sceneNo)) {
      sceneNo += 1;
    }
    seenSceneNos.add(sceneNo);

    let startMs =
      parseTimeValueToMs(obj.startMs, false) ??
      parseTimeValueToMs(obj.startSec, true) ??
      parseTimeValueToMs(obj.start, false);
    let endMs =
      parseTimeValueToMs(obj.endMs, false) ??
      parseTimeValueToMs(obj.endSec, true) ??
      parseTimeValueToMs(obj.end, false);

    // 尝试从 cueStartIndex..cueEndIndex 补全时间
    const rawCueStart =
      typeof obj.cueStartIndex === 'number' && Number.isInteger(obj.cueStartIndex)
        ? obj.cueStartIndex
        : -1;
    const rawCueEnd =
      typeof obj.cueEndIndex === 'number' && Number.isInteger(obj.cueEndIndex)
        ? obj.cueEndIndex
        : -1;

    if (
      normalizedCues.length > 0 &&
      rawCueStart >= 0 &&
      rawCueEnd >= rawCueStart &&
      rawCueEnd < normalizedCues.length
    ) {
      if (startMs === null) startMs = normalizedCues[rawCueStart].startMs;
      if (endMs === null) endMs = normalizedCues[rawCueEnd].endMs;
    }

    if (startMs === null || endMs === null) {
      // 如果仅提供了 durationSec 或 sentences，则顺延默认时间轴
      const durSec =
        typeof obj.durationSec === 'number' && obj.durationSec > 0
          ? obj.durationSec
          : 180;
      const prevEnd = drafts.length > 0 ? drafts[drafts.length - 1].endMs : 0;
      startMs = startMs ?? prevEnd;
      endMs = endMs ?? startMs + Math.round(durSec * 1000);
    }

    if (startMs < 0 || endMs <= startMs) {
      return {
        ok: false,
        error: `场景 ${sceneNo} 的时间码无效（结束时间必须大于开始时间）`,
      };
    }

    // 计算该场景对应的 cues 区间
    let cueStartIndex = 0;
    let cueEndIndex = -1;
    if (normalizedCues.length > 0) {
      if (
        rawCueStart >= 0 &&
        rawCueEnd >= rawCueStart &&
        rawCueEnd < normalizedCues.length
      ) {
        cueStartIndex = rawCueStart;
        cueEndIndex = rawCueEnd;
      } else {
        let first = -1;
        let last = -1;
        for (let c = 0; c < normalizedCues.length; c += 1) {
          const mid = (normalizedCues[c].startMs + normalizedCues[c].endMs) / 2;
          if (mid >= startMs && mid <= endMs) {
            if (first < 0) first = c;
            last = c;
          }
        }
        if (first >= 0) {
          cueStartIndex = first;
          cueEndIndex = last;
        }
      }
    }

    const declaredSentences =
      typeof obj.sentences === 'number' && obj.sentences >= 0
        ? Math.floor(obj.sentences)
        : typeof obj.cueCount === 'number' && obj.cueCount >= 0
          ? Math.floor(obj.cueCount)
          : typeof obj.lines === 'number' && obj.lines >= 0
            ? Math.floor(obj.lines)
            : 0;

    const cueCount =
      cueEndIndex >= cueStartIndex
        ? cueEndIndex - cueStartIndex + 1
        : declaredSentences;

    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : `Scene ${sceneNo} · ${formatMs(startMs)}`;
    const sceneTitleEn =
      typeof obj.titleEn === 'string' && obj.titleEn.trim()
        ? obj.titleEn.trim()
        : `Scene ${sceneNo} (${formatMs(startMs)} - ${formatMs(endMs)})`;
    const summary =
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : cueEndIndex >= cueStartIndex
          ? (
              normalizedCues[cueStartIndex].zh ??
              normalizedCues[cueStartIndex].en
            ).slice(0, 48)
          : `${formatMs(startMs)} – ${formatMs(endMs)}`;

    drafts.push({
      sceneNo,
      title,
      titleEn: sceneTitleEn,
      summary,
      startMs,
      endMs,
      cueStartIndex,
      cueEndIndex,
      cueCount,
      keyExpressions: parseKeyExpressions(obj.keyExpressions),
      letter: typeof obj.letter === 'string' ? obj.letter : undefined,
    });
  }

  drafts.sort((a, b) => a.sceneNo - b.sceneNo);

  const scenes: MovieScene[] = drafts.map((d) => ({
    id: `scene-${String(d.sceneNo).padStart(2, '0')}`,
    index: d.sceneNo,
    title: d.title,
    titleEn: d.titleEn,
    summary: d.summary,
    startMs: d.startMs,
    endMs: d.endMs,
    durationSec: Math.max(1, Math.round((d.endMs - d.startMs) / 1000)),
    cueStartIndex: d.cueStartIndex,
    cueEndIndex: d.cueEndIndex,
    cueCount: d.cueCount,
    keyExpressions: d.keyExpressions,
  }));

  const v2Scenes: MovieSliceSceneV2[] = drafts.map((d) => ({
    scene_no: d.sceneNo,
    id: `scene-${String(d.sceneNo).padStart(2, '0')}`,
    ...(d.letter ? { letter: d.letter } : {}),
    title: d.title,
    titleEn: d.titleEn,
    summary: d.summary,
    startMs: d.startMs,
    endMs: d.endMs,
    durationSec: Math.max(1, Math.round((d.endMs - d.startMs) / 1000)),
    sentences: d.cueCount,
    cueCount: d.cueCount,
    cueStartIndex: d.cueStartIndex,
    cueEndIndex: d.cueEndIndex,
    keyExpressions: d.keyExpressions,
  }));

  const durationMs =
    parseTimeValueToMs(rootObj.durationMs, false) ??
    (scenes.length > 0 ? scenes[scenes.length - 1].endMs : 0);
  const generatedAt =
    typeof rootObj.generatedAt === 'string' && rootObj.generatedAt
      ? rootObj.generatedAt
      : new Date().toISOString();

  const movieData: Movie100LSData = {
    version: 1,
    movieId,
    title: effectiveTitle,
    titleEn,
    durationMs,
    totalCues: normalizedCues.length,
    totalScenes: scenes.length,
    generatedAt,
    aiEnriched,
    scenes,
    cues: normalizedCues,
  };

  const normalizedV2: MovieSlicePackageV2 = {
    schemaVersion: 2,
    movieId,
    title: effectiveTitle,
    titleEn,
    durationMs,
    totalCues: normalizedCues.length,
    totalScenes: scenes.length,
    generatedAt,
    aiEnriched,
    scenes: v2Scenes,
    ...(normalizedCues.length > 0 ? { cues: normalizedCues } : {}),
  };

  return {
    ok: true,
    data: {
      movieData,
      normalizedV2,
      sourceKind: 'json',
      usedLegacyLetter,
    },
  };
}

// ---------- 客户端离线 SRT 双语清洗与场景切分（复刻 server/src/srtParser.ts 核心规则） ----------

const SRT_TIME_RE =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/;

const ASS_OVERLAY_RE =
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

function srtTimeToMs(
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
  if (
    words.length === 1 &&
    words[0].length >= 2 &&
    /[.!?…"”'’]$/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

function splitInlineBilingual(line: string): { en: string; zh: string } | null {
  if (!hasCjk(line) || !hasLatin(line)) return null;

  let lastCjkIdx = -1;
  for (let i = line.length - 1; i >= 0; i -= 1) {
    if (/[\u4e00-\u9fff]/.test(line[i])) {
      lastCjkIdx = i;
      break;
    }
  }
  if (lastCjkIdx !== -1) {
    let splitPos = lastCjkIdx + 1;
    while (
      splitPos < line.length &&
      /[\u3000-\u303f\uff00-\uffef\]）)】》」”’！？。…，、；：]/.test(
        line[splitPos]
      )
    ) {
      splitPos += 1;
    }
    const zhPart = line.slice(0, splitPos).trim();
    const enPart = line.slice(splitPos).trim();
    if (zhPart && enPart && isEnglishUtterance(enPart)) {
      return { en: enPart, zh: zhPart };
    }
  }

  let firstCjkIdx = -1;
  for (let i = 0; i < line.length; i += 1) {
    if (/[\u4e00-\u9fff]/.test(line[i])) {
      firstCjkIdx = i;
      break;
    }
  }
  if (firstCjkIdx > 0) {
    let splitPos = firstCjkIdx;
    while (splitPos > 0 && /[《「“【（\[]/.test(line[splitPos - 1])) {
      splitPos -= 1;
    }
    const enPart = line.slice(0, splitPos).trim();
    const zhPart = line.slice(splitPos).trim();
    if (enPart && zhPart && isEnglishUtterance(enPart)) {
      return { en: enPart, zh: zhPart };
    }
  }

  return null;
}

export interface ParseClientSrtOptions {
  allowChineseOnly?: boolean;
  filterPositionedOverlays?: boolean;
}

/**
 * 客户端离线 SRT 解析器（零原生依赖，严格复刻服务端清洗规则：
 * 去除 BOM、过滤 ASS 特效行与字幕组广告、拆分同行中英、绝不将纯中文注释写入 en、识别 ♪ 歌词）。
 */
export function parseClientSrt(
  content: string,
  options: ParseClientSrtOptions = {}
): SubtitleCue[] {
  const { allowChineseOnly = false, filterPositionedOverlays = true } = options;
  const cleanedContent = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = cleanedContent.split(/\n{2,}/);
  const rawCues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    const timeLineIdx = lines.findIndex((l) => SRT_TIME_RE.test(l));
    if (timeLineIdx < 0) continue;

    const match = SRT_TIME_RE.exec(lines[timeLineIdx]);
    if (!match) continue;

    const startMs = srtTimeToMs(match[1], match[2], match[3], match[4]);
    const endMs = srtTimeToMs(match[5], match[6], match[7], match[8]);
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    const rawTextLines = lines.slice(timeLineIdx + 1);
    const cleanedLines: string[] = [];

    for (const rawLine of rawTextLines) {
      if (filterPositionedOverlays && ASS_OVERLAY_RE.test(rawLine)) {
        continue;
      }
      const withBreaks = rawLine
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/\\[Nn]/g, '\n');
      const stripped = decodeHtmlEntities(
        withBreaks
          .replace(/\{\\[^}]*\}/g, '')
          .replace(/<\/?[a-zA-Z][^>]*>/g, '')
          .replace(/[\u200B\uFEFF]/g, '')
      );
      for (const part of stripped.split('\n')) {
        const trimmed = part.trim();
        if (trimmed) cleanedLines.push(trimmed);
      }
    }

    if (cleanedLines.length === 0) continue;
    if (cleanedLines.some((l) => FANSUB_CREDIT_PATTERNS.some((re) => re.test(l)))) {
      continue;
    }

    const isLyric = cleanedLines.some((l) => l.includes('♪') || l.includes('♫'));
    const noNoteLines = cleanedLines
      .map((l) => l.replace(/[♪♫]+/g, '').trim())
      .filter(Boolean);
    if (noNoteLines.length === 0) continue;

    const enParts: string[] = [];
    const zhParts: string[] = [];

    for (const line of noNoteLines) {
      if (hasCjk(line) && hasLatin(line)) {
        const split = splitInlineBilingual(line);
        if (split) {
          enParts.push(split.en);
          zhParts.push(split.zh);
          continue;
        }
      }
      if (hasCjk(line)) {
        zhParts.push(line);
      } else {
        enParts.push(line);
      }
    }

    const en = enParts.join(' ').trim();
    const zh = zhParts.length > 0 ? zhParts.join(' ').trim() : undefined;

    if (!en) {
      if (allowChineseOnly && zh) {
        rawCues.push({
          id: rawCues.length + 1,
          startMs,
          endMs,
          en: '',
          zh,
          isLyric,
        });
      }
      continue;
    }

    rawCues.push({
      id: rawCues.length + 1,
      startMs,
      endMs,
      en,
      zh,
      isLyric,
    });
  }

  rawCues.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const merged: SubtitleCue[] = [];
  for (const cue of rawCues) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.startMs === cue.startMs &&
      prev.endMs === cue.endMs &&
      prev.isLyric === cue.isLyric
    ) {
      if (prev.en === cue.en) {
        if (!prev.zh && cue.zh) prev.zh = cue.zh;
        continue;
      }
      prev.en = [prev.en, cue.en].filter(Boolean).join(' ').trim();
      if (cue.zh && cue.zh !== prev.zh) {
        prev.zh = [prev.zh, cue.zh].filter(Boolean).join(' ').trim();
      }
      continue;
    }
    merged.push({ ...cue });
  }

  return merged.map((c, idx) => ({ ...c, id: idx + 1 }));
}

export function mergeClientChineseCues(
  enCues: SubtitleCue[],
  zhCues: SubtitleCue[]
): SubtitleCue[] {
  if (zhCues.length === 0) return enCues;
  return enCues.map((enCue) => {
    if (enCue.zh) return enCue;
    const enMid = (enCue.startMs + enCue.endMs) / 2;
    let best: SubtitleCue | null = null;
    let bestDiff = 1500;
    for (const zhCue of zhCues) {
      const zhMid = (zhCue.startMs + zhCue.endMs) / 2;
      const diff = Math.abs(enMid - zhMid);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = zhCue;
      }
    }
    return best?.zh ? { ...enCue, zh: best.zh } : enCue;
  });
}

export interface SplitClientScenesOptions {
  title: string;
  titleEn?: string;
  movieId?: string;
  targetScenes?: number;
}

/**
 * 离线按静音停顿（>8 秒）与目标场数自动切分场景，输出标准 v1 + v2 双结构。
 */
export function splitClientScenes(
  cues: SubtitleCue[],
  options: SplitClientScenesOptions
): ImportParseResult {
  if (cues.length === 0) {
    return {
      ok: false,
      error: '未能解析出任何有效英文/双语 SRT 字幕条目，请检查时间码格式',
    };
  }

  const title = options.title.trim() || '离线切片影片';
  const titleEn = options.titleEn?.trim() || title;
  const movieId = options.movieId?.trim() || slugifyMovieId(title);
  const totalDurationMs = Math.max(
    1,
    cues[cues.length - 1].endMs - cues[0].startMs
  );

  // 短片或小字幕按停顿自然分场，长片按 targetScenes 控制每场合理时长
  const requestedScenes = Math.max(
    1,
    Math.min(200, Math.floor(options.targetScenes ?? 25))
  );
  const idealScenes = Math.max(
    1,
    Math.min(
      cues.length,
      totalDurationMs < 600_000
        ? Math.min(requestedScenes, Math.max(1, Math.ceil(cues.length / 8)))
        : requestedScenes
    )
  );
  const targetSceneDurationMs = Math.max(20_000, totalDurationMs / idealScenes);
  const minSceneDurationMs = Math.max(10_000, targetSceneDurationMs * 0.45);
  const maxSceneDurationMs = Math.max(45_000, targetSceneDurationMs * 1.45);

  const boundaries: { start: number; end: number }[] = [];
  let sceneStartIdx = 0;

  for (let i = 0; i < cues.length - 1; i += 1) {
    const curElapsed = cues[i].endMs - cues[sceneStartIdx].startMs;
    const gapMs = cues[i + 1].startMs - cues[i].endMs;

    const hitSilenceBreak = gapMs >= 8000 && curElapsed >= minSceneDurationMs;
    const hitTargetPause =
      curElapsed >= targetSceneDurationMs && gapMs >= 2500;
    const hitMaxLength = curElapsed >= maxSceneDurationMs;

    if (hitSilenceBreak || hitTargetPause || hitMaxLength) {
      boundaries.push({ start: sceneStartIdx, end: i });
      sceneStartIdx = i + 1;
    }
  }
  boundaries.push({ start: sceneStartIdx, end: cues.length - 1 });

  const scenes: MovieScene[] = boundaries.map((b, idx) => {
    const sceneNo = idx + 1;
    const startMs = cues[b.start].startMs;
    const endMs = cues[b.end].endMs;
    const first = cues[b.start];
    const summaryText = (first.zh ?? first.en).slice(0, 46);
    return {
      id: `scene-${String(sceneNo).padStart(2, '0')}`,
      index: sceneNo,
      title: `Scene ${sceneNo} · ${formatMs(startMs)}`,
      titleEn: `Scene ${sceneNo} (${formatMs(startMs)} - ${formatMs(endMs)})`,
      summary: summaryText.length >= 46 ? `${summaryText}...` : summaryText,
      startMs,
      endMs,
      durationSec: Math.max(1, Math.round((endMs - startMs) / 1000)),
      cueStartIndex: b.start,
      cueEndIndex: b.end,
      cueCount: b.end - b.start + 1,
      keyExpressions: [],
    };
  });

  const v2Scenes: MovieSliceSceneV2[] = scenes.map((s) => ({
    scene_no: s.index,
    id: s.id,
    title: s.title,
    titleEn: s.titleEn,
    summary: s.summary,
    startMs: s.startMs,
    endMs: s.endMs,
    durationSec: s.durationSec,
    sentences: s.cueCount,
    cueCount: s.cueCount,
    cueStartIndex: s.cueStartIndex,
    cueEndIndex: s.cueEndIndex,
    keyExpressions: s.keyExpressions,
  }));

  const generatedAt = new Date().toISOString();
  const durationMs = cues[cues.length - 1].endMs;

  const movieData: Movie100LSData = {
    version: 1,
    movieId,
    title,
    titleEn,
    durationMs,
    totalCues: cues.length,
    totalScenes: scenes.length,
    generatedAt,
    aiEnriched: false,
    scenes,
    cues,
  };

  const normalizedV2: MovieSlicePackageV2 = {
    schemaVersion: 2,
    movieId,
    title,
    titleEn,
    durationMs,
    totalCues: cues.length,
    totalScenes: scenes.length,
    generatedAt,
    aiEnriched: false,
    scenes: v2Scenes,
    cues,
  };

  return {
    ok: true,
    data: {
      movieData,
      normalizedV2,
      sourceKind: 'srt',
      usedLegacyLetter: false,
    },
  };
}

export const SAMPLE_IMPORT_JSON = JSON.stringify(
  {
    schemaVersion: 2,
    title: '爱在黎明破晓前（示例片段）',
    titleEn: 'Before Sunrise (Sample)',
    scenes: [
      {
        letter: 'A',
        title: '列车偶遇',
        start: '00:12',
        end: '00:35',
        sentences: 2,
        keyExpressions: [
          {
            phrase: 'have any idea',
            meaning: '知道 / 猜到（口语常见疑问起手）',
            workplaceExample:
              'Do you have any idea when the staging build finishes? 你知道预发构建大概什么时候完成吗？',
          },
        ],
      },
      {
        scene_no: 2,
        title: '维也纳下车邀请',
        start: '00:40',
        end: '01:02',
        sentences: 2,
      },
    ],
    cues: [
      {
        id: 1,
        startMs: 12000,
        endMs: 17500,
        en: 'Do you have any idea what they were arguing about?',
        zh: '你知道他们刚才在吵什么吗？',
        isLyric: false,
      },
      {
        id: 2,
        startMs: 18500,
        endMs: 24000,
        en: 'Not really, my German is nowhere near that fast.',
        zh: '不太清楚，我的德语远跟不上那么快的语速。',
        isLyric: false,
      },
      {
        id: 3,
        startMs: 40000,
        endMs: 46500,
        en: 'I have an insanely crazy idea, but hear me out.',
        zh: '我有个特别疯狂的主意，你先听我说完。',
        isLyric: false,
      },
      {
        id: 4,
        startMs: 47500,
        endMs: 54000,
        en: 'Get off the train with me in Vienna and walk around till morning.',
        zh: '跟我一起在维也纳下车，四处逛到天亮吧。',
        isLyric: false,
      },
    ],
  },
  null,
  2
);

export const SAMPLE_IMPORT_SRT = `1
00:00:05,000 --> 00:00:09,200
♪ Walking down the quiet morning street ♪
♪ 漫步在宁静的清晨街道 ♪

2
00:00:10,000 --> 00:00:14,500
Hey, did you catch the first train into town?
嗨，你赶上进城的第一班火车了吗？

3
00:00:15,000 --> 00:00:19,800
Barely! I had to run all the way from the coffee stand.
勉强赶上！我一路从咖啡摊狂奔过来的。

4
00:00:32,000 --> 00:00:36,800
Since we have an hour to spare, let us grab breakfast nearby.
既然还有一小时空余，咱们在附近吃顿早饭吧。

5
00:00:37,300 --> 00:00:42,000
Sounds great. I know a tiny bakery just around the corner.
太好了，我知道拐角处有家很棒的小面包店。
`;
