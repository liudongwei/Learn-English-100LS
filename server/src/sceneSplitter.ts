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
}

function formatTimeLabel(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Deterministic scene splitter: divides cues into ~25 manageable scenes
 * by scoring silence gaps and avoiding mid-sentence/rapid-dialogue splits.
 */
export function splitIntoScenes(
  cues: SubtitleCue[],
  options: SplitOptions = {}
): MovieScene[] {
  if (cues.length === 0) return [];

  const totalDurationMs = cues[cues.length - 1].endMs - cues[0].startMs;
  const targetScenes = options.targetScenes ?? 25;
  const idealSceneMs = totalDurationMs / targetScenes;
  const minSceneMs = (options.minSceneSec ?? Math.round((idealSceneMs / 1000) * 0.72)) * 1000;
  const maxSceneMs = (options.maxSceneSec ?? Math.round((idealSceneMs / 1000) * 1.35)) * 1000;

  const splitIndices: number[] = [0];
  let sceneStartIdx = 0;

  for (let i = 1; i < cues.length; i++) {
    const sceneElapsedMs = cues[i - 1].endMs - cues[sceneStartIdx].startMs;
    if (sceneElapsedMs < minSceneMs) continue;

    // Look ahead within a window to pick the strongest natural pause boundary
    const remainingCues = cues.length - i;
    if (remainingCues < 12) break;

    const gapMs = cues[i].startMs - cues[i - 1].endMs;
    const prevEndsSentence = /[.!?…"]$/.test(cues[i - 1].en.trim());
    const lyricTransition = cues[i].isLyric !== cues[i - 1].isLyric;

    const isStrongGap = gapMs >= 4500 && (prevEndsSentence || lyricTransition);
    const isNearIdealAndClean =
      sceneElapsedMs >= idealSceneMs * 0.85 &&
      gapMs >= 2000 &&
      prevEndsSentence;
    const isOverMax =
      sceneElapsedMs >= maxSceneMs &&
      (gapMs >= 800 || prevEndsSentence);

    if (isStrongGap || isNearIdealAndClean || isOverMax) {
      // Pick the largest gap in the next ~20s if we just crossed threshold
      let bestIdx = i;
      let bestScore = gapMs + (prevEndsSentence ? 1500 : 0);

      for (let j = i + 1; j < cues.length - 10; j++) {
        if (cues[j].startMs - cues[i].startMs > 25_000) break;
        const g = cues[j].startMs - cues[j - 1].endMs;
        const ends = /[.!?…"]$/.test(cues[j - 1].en.trim());
        const score = g + (ends ? 1500 : 0);
        if (score > bestScore && cues[j - 1].endMs - cues[sceneStartIdx].startMs <= maxSceneMs + 30_000) {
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
      durationSec: Math.round((lastCue.endMs - firstCue.startMs) / 1000),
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
  title: string;
  titleEn: string;
  summary: string;
  keyExpressions: KeyExpression[];
}

/**
 * Optionally enriches generated scenes with AI titles, summaries, and workplace-adapted
 * expressions using an OpenAI-compatible Chat Completions endpoint.
 */
export async function enrichScenesWithAi(
  scenes: MovieScene[],
  cues: SubtitleCue[],
  config: AiConfig
): Promise<MovieScene[]> {
  const batchSize = 6;
  const updated = [...scenes];

  for (let i = 0; i < scenes.length; i += batchSize) {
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
      '请根据以下电影《诺丁山》各场景对白片段，为每个场景生成学习元数据，严格返回 JSON 数组（不要 markdown 代码块）：',
      '[{ "index": number, "title": "简短中文场景名(6-10字)", "titleEn": "Short English Title", "summary": "一句中文剧情提示(20字内)", "keyExpressions": [{ "phrase": "台词原汁原味表达", "meaning": "中文含义与连读/语境提示", "workplaceExample": "改写成日常职场沟通例句(英文+中文)" }] }]',
      '每个场景提取 2 个最实用的地道表达。输入场景如下：',
      JSON.stringify(payload),
    ].join('\n');

    const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
    const res = await fetch(endpoint, {
      method: 'POST',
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
      const body = await res.text();
      throw new Error(`AI API request failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content?.trim() ?? '[]';
    const jsonText = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/, '')
      .trim();

    const annotations = JSON.parse(jsonText) as AiSceneAnnotation[];
    for (const ann of annotations) {
      const targetIdx = updated.findIndex((s) => s.index === ann.index);
      if (targetIdx !== -1) {
        updated[targetIdx] = {
          ...updated[targetIdx],
          title: ann.title || updated[targetIdx].title,
          titleEn: ann.titleEn || updated[targetIdx].titleEn,
          summary: ann.summary || updated[targetIdx].summary,
          keyExpressions: Array.isArray(ann.keyExpressions)
            ? ann.keyExpressions
            : [],
        };
      }
    }
  }

  return updated;
}
