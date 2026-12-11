import type { KeyExpression, MovieScene, SubtitleCue } from './types.js';

export interface SplitOptions {
  targetScenes?: number;
  minSceneSec?: number;
  maxSceneSec?: number;
}

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Movie title injected into the AI prompt (e.g. "诺丁山"). */
  movieTitle?: string;
  /** Optional English movie title injected into the AI prompt (e.g. "Notting Hill (1999)"). */
  movieTitleEn?: string;
  /** Per-request timeout in milliseconds (default: 45000). */
  timeoutMs?: number;
  /** Maximum retry attempts on transient 429/5xx/network errors (default: 2). */
  maxRetries?: number;
  /** Optional external AbortSignal to cancel in-flight AI requests immediately. */
  signal?: AbortSignal;
  /** Optional progress callback invoked after each AI batch finishes. */
  onBatchProgress?: (completedBatches: number, totalBatches: number) => void;
}

const SENTENCE_END_RE = /[.!?…"”'’)\]。！？]$/;

function formatTimeLabel(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function validatePositiveInt(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new RangeError(`${name} must be a positive integer, received: ${value}`);
  }
  return value;
}

function validatePositiveNumber(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number, received: ${value}`);
  }
  return value;
}

/**
 * Deterministic scene splitter: divides cues into ~25 manageable scenes
 * by scoring silence gaps and avoiding mid-sentence/rapid-dialogue splits.
 */
export function splitIntoScenes(
  cues: SubtitleCue[],
  options: SplitOptions = {}
): MovieScene[] {
  const targetScenes = validatePositiveInt(
    options.targetScenes ?? 25,
    'targetScenes'
  );
  if (options.minSceneSec !== undefined) {
    validatePositiveNumber(options.minSceneSec, 'minSceneSec');
  }
  if (options.maxSceneSec !== undefined) {
    validatePositiveNumber(options.maxSceneSec, 'maxSceneSec');
  }
  if (
    options.minSceneSec !== undefined &&
    options.maxSceneSec !== undefined &&
    options.minSceneSec > options.maxSceneSec
  ) {
    throw new RangeError(
      `minSceneSec (${options.minSceneSec}) cannot exceed maxSceneSec (${options.maxSceneSec})`
    );
  }

  if (cues.length === 0) return [];

  const totalDurationMs = Math.max(
    1,
    cues[cues.length - 1].endMs - cues[0].startMs
  );
  const idealSceneMs = totalDurationMs / targetScenes;
  const minSceneMs =
    (options.minSceneSec ?? Math.max(1, Math.round((idealSceneMs / 1000) * 0.72))) *
    1000;
  const maxSceneMs =
    (options.maxSceneSec ?? Math.max(2, Math.round((idealSceneMs / 1000) * 1.35))) *
    1000;
  const hardMaxSceneMs = Math.max(maxSceneMs + 30_000, maxSceneMs * 1.4);

  const splitIndices: number[] = [0];
  let sceneStartIdx = 0;
  const minRemainingCues = Math.min(12, Math.max(2, Math.floor(cues.length / (targetScenes * 2))));

  for (let i = 1; i < cues.length; i++) {
    const sceneElapsedMs = cues[i - 1].endMs - cues[sceneStartIdx].startMs;
    if (sceneElapsedMs < minSceneMs) continue;

    // Avoid creating tiny trailing fragments at the end of the movie
    const remainingCues = cues.length - i;
    if (remainingCues < minRemainingCues) break;

    const gapMs = Math.max(0, cues[i].startMs - cues[i - 1].endMs);
    const prevEndsSentence = SENTENCE_END_RE.test(cues[i - 1].en.trim());
    const lyricTransition = cues[i].isLyric !== cues[i - 1].isLyric;

    const isStrongGap = gapMs >= 4500 && (prevEndsSentence || lyricTransition);
    const isNearIdealAndClean =
      sceneElapsedMs >= idealSceneMs * 0.85 &&
      gapMs >= 2000 &&
      prevEndsSentence;
    const isOverMax =
      sceneElapsedMs >= maxSceneMs && (gapMs >= 800 || prevEndsSentence);
    const isHardCap = sceneElapsedMs >= hardMaxSceneMs;

    if (isStrongGap || isNearIdealAndClean || isOverMax || isHardCap) {
      // Look ahead within ~25s to pick the strongest natural pause boundary
      let bestIdx = i;
      let bestScore = gapMs + (prevEndsSentence ? 1500 : 0);

      for (let j = i + 1; j < cues.length - Math.min(10, minRemainingCues); j++) {
        if (cues[j].startMs - cues[i].startMs > 25_000) break;
        const g = Math.max(0, cues[j].startMs - cues[j - 1].endMs);
        const ends = SENTENCE_END_RE.test(cues[j - 1].en.trim());
        const score = g + (ends ? 1500 : 0);
        if (
          score > bestScore &&
          cues[j - 1].endMs - cues[sceneStartIdx].startMs <= maxSceneMs + 30_000
        ) {
          bestScore = score;
          bestIdx = j;
        }
      }

      splitIndices.push(bestIdx);
      sceneStartIdx = bestIdx;
      i = bestIdx;
    }
  }

  const scenes: MovieScene[] = [];
  for (let s = 0; s < splitIndices.length; s++) {
    const startIdx = splitIndices[s];
    const endIdx =
      s + 1 < splitIndices.length ? splitIndices[s + 1] - 1 : cues.length - 1;

    const firstCue = cues[startIdx];
    const lastCue = cues[endIdx];
    const firstDialogue =
      cues.slice(startIdx, endIdx + 1).find((c) => !c.isLyric) ?? firstCue;

    const sceneNum = s + 1;
    const preview = (firstDialogue.zh || firstDialogue.en).slice(0, 26);

    scenes.push({
      id: `scene-${String(sceneNum).padStart(2, '0')}`,
      index: sceneNum,
      title: `Scene ${sceneNum} · ${formatTimeLabel(firstCue.startMs)}`,
      titleEn: `Scene ${sceneNum} (${formatTimeLabel(firstCue.startMs)} - ${formatTimeLabel(lastCue.endMs)})`,
      summary: `${preview}...`,
      startMs: firstCue.startMs,
      endMs: lastCue.endMs,
      durationSec: Math.max(
        1,
        Math.round((lastCue.endMs - firstCue.startMs) / 1000)
      ),
      cueStartIndex: startIdx,
      cueEndIndex: endIdx,
      cueCount: endIdx - startIdx + 1,
      keyExpressions: [],
    });
  }

  return scenes;
}

interface AiSceneAnnotation {
  index: number;
  title?: string;
  titleEn?: string;
  summary?: string;
  keyExpressions?: unknown;
}

function buildMoviePromptLabel(config: AiConfig): string {
  const title = config.movieTitle?.trim();
  const titleEn = config.movieTitleEn?.trim();
  if (title && titleEn) return `电影《${title}》（${titleEn}）`;
  if (title) return `电影《${title}》`;
  if (titleEn) return `电影《${titleEn}》`;
  return '该电影';
}

function sanitizeKeyExpressions(raw: unknown): KeyExpression[] {
  if (!Array.isArray(raw)) return [];
  const valid: KeyExpression[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const phrase = typeof record.phrase === 'string' ? record.phrase.trim() : '';
    const meaning = typeof record.meaning === 'string' ? record.meaning.trim() : '';
    const workplaceExample =
      typeof record.workplaceExample === 'string'
        ? record.workplaceExample.trim()
        : '';
    if (phrase && meaning && workplaceExample) {
      valid.push({ phrase, meaning, workplaceExample });
    }
  }
  return valid;
}

function parseAiAnnotations(rawContent: string): AiSceneAnnotation[] {
  const stripped = rawContent
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    // Fallback: extract the outermost JSON array if the model added prose around it
    const start = stripped.indexOf('[');
    const end = stripped.lastIndexOf(']');
    if (start === -1 || end === -1 || end <= start) {
      throw new SyntaxError('AI response did not contain a valid JSON array');
    }
    parsed = JSON.parse(stripped.slice(start, end + 1));
  }

  if (Array.isArray(parsed)) {
    return parsed as AiSceneAnnotation[];
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidate = obj.scenes ?? obj.items ?? obj.data;
    if (Array.isArray(candidate)) {
      return candidate as AiSceneAnnotation[];
    }
  }
  throw new SyntaxError('AI response JSON was not an array of scene annotations');
}

function createAbortError(signal?: AbortSignal): Error {
  const reason = signal?.reason;
  if (reason instanceof Error) {
    reason.name = 'AbortError';
    return reason;
  }
  const err = new Error('Operation was aborted');
  err.name = 'AbortError';
  return err;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchBatchAnnotations(
  endpoint: string,
  prompt: string,
  config: AiConfig
): Promise<AiSceneAnnotation[]> {
  const timeoutMs = config.timeoutMs ?? 45_000;
  const maxRetries = Math.max(0, config.maxRetries ?? 2);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (config.signal?.aborted) {
      throw createAbortError(config.signal);
    }

    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = config.signal
      ? AbortSignal.any([config.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: combinedSignal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.3,
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (!res.ok) {
        const body = (await res.text()).slice(0, 500);
        const retryable = res.status === 429 || res.status >= 500;
        const err = new Error(`AI API request failed (${res.status}): ${body}`);
        if (retryable && attempt < maxRetries) {
          lastError = err;
          await delay(1000 * 2 ** attempt, config.signal);
          continue;
        }
        throw err;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content?.trim() ?? '[]';
      return parseAiAnnotations(rawContent);
    } catch (err) {
      if (config.signal?.aborted) {
        throw createAbortError(config.signal);
      }
      lastError = err;
      if (attempt < maxRetries) {
        await delay(1000 * 2 ** attempt, config.signal);
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('AI API request failed');
}

/**
 * Optionally enriches generated scenes with AI titles, summaries, and workplace-adapted
 * expressions using an OpenAI-compatible Chat Completions endpoint.
 * Falls back deterministically per batch if an LLM call fails or returns malformed output,
 * while propagating external `AbortSignal` cancellations immediately.
 */
export async function enrichScenesWithAi(
  scenes: MovieScene[],
  cues: SubtitleCue[],
  config: AiConfig
): Promise<MovieScene[]> {
  const batchSize = 6;
  const updated = [...scenes];
  const movieLabel = buildMoviePromptLabel(config);
  const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const totalBatches = Math.ceil(scenes.length / batchSize);
  let completedBatches = 0;

  config.onBatchProgress?.(0, totalBatches);

  for (let i = 0; i < scenes.length; i += batchSize) {
    if (config.signal?.aborted) {
      throw createAbortError(config.signal);
    }

    const batch = scenes.slice(i, i + batchSize);
    const payload = batch.map((scene) => {
      const sampleLines = cues
        .slice(scene.cueStartIndex, scene.cueEndIndex + 1)
        .filter((c) => !c.isLyric)
        .slice(0, 45)
        .map((c) => c.en)
        .join(' | ');

      return {
        index: scene.index,
        timeRange: `${formatTimeLabel(scene.startMs)}-${formatTimeLabel(scene.endMs)}`,
        dialogueSnippet: sampleLines.slice(0, 1800),
      };
    });

    const prompt = [
      '你是精通100LS英语学习法与职场英语教练的专家。',
      `请根据以下${movieLabel}各场景对白片段，为每个场景生成学习元数据，严格返回 JSON 数组（不要 markdown 代码块）：`,
      '[{ "index": number, "title": "简短中文场景名(6-10字)", "titleEn": "Short English Title", "summary": "一句中文剧情提示(20字内)", "keyExpressions": [{ "phrase": "台词原汁原味表达", "meaning": "中文含义与连读/语境提示", "workplaceExample": "改写成日常职场沟通例句(英文+中文)" }] }]',
      '每个场景提取 2 个最实用的地道表达。输入场景如下：',
      JSON.stringify(payload),
    ].join('\n');

    try {
      const annotations = await fetchBatchAnnotations(endpoint, prompt, config);
      for (const ann of annotations) {
        if (typeof ann?.index !== 'number') continue;
        const targetIdx = updated.findIndex((s) => s.index === ann.index);
        if (targetIdx !== -1) {
          updated[targetIdx] = {
            ...updated[targetIdx],
            title:
              typeof ann.title === 'string' && ann.title.trim()
                ? ann.title.trim()
                : updated[targetIdx].title,
            titleEn:
              typeof ann.titleEn === 'string' && ann.titleEn.trim()
                ? ann.titleEn.trim()
                : updated[targetIdx].titleEn,
            summary:
              typeof ann.summary === 'string' && ann.summary.trim()
                ? ann.summary.trim()
                : updated[targetIdx].summary,
            keyExpressions: sanitizeKeyExpressions(ann.keyExpressions),
          };
        }
      }
    } catch (err) {
      if (config.signal?.aborted) {
        throw createAbortError(config.signal);
      }
      const range = `${batch[0]?.index ?? i + 1}-${batch[batch.length - 1]?.index ?? i + batch.length}`;
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `[sceneSplitter] AI enrichment failed for scenes ${range}; keeping deterministic metadata. Reason: ${reason}`
      );
    } finally {
      completedBatches++;
      config.onBatchProgress?.(completedBatches, totalBatches);
    }
  }

  return updated;
}
