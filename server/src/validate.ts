import type { Movie100LSData } from './types.js';

/**
 * 422 字段级校验（errors.yaml 冻结码，机械对应）：
 *   M0101 movieId 缺失或不在影片库内
 *   P0101 sceneIndex 越界（v2 契约 0 基：< 0 或 ≥ totalScenes）
 *   P0102 passNumber 越界（< 1 或 > 100）
 *   P0103 stageId 不在 5 档清单
 *   W0101 weakCueIds 含非法 cue id
 */

export const STAGE_IDS = [
  'blind',
  'zhProof',
  'enFocus',
  'shadowing',
  'internalize',
] as const;

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  fields: FieldError[];
}

export function isStageId(v: unknown): v is string {
  return typeof v === 'string' && (STAGE_IDS as readonly string[]).includes(v);
}

/** 进度写入体校验；movieId 存在性由调用方先判（404 vs 422 M0101 分支） */
export function validateProgressBody(
  body: unknown,
  content: Movie100LSData,
): ValidationResult {
  const fields: FieldError[] = [];
  if (typeof body !== 'object' || body === null) {
    return { ok: false, fields: [{ field: 'body', code: 'P0101', message: '请求体必须为对象' }] };
  }
  const b = body as Record<string, unknown>;

  // sceneIndex（0 基，契约 v2）
  const sceneIndex = b.sceneIndex;
  if (
    typeof sceneIndex !== 'number' ||
    !Number.isInteger(sceneIndex) ||
    sceneIndex < 0 ||
    sceneIndex >= content.totalScenes
  ) {
    fields.push({
      field: 'sceneIndex',
      code: 'P0101',
      message: `sceneIndex 越界（0 ≤ index < ${content.totalScenes}）`,
    });
  }

  // passNumber（1–100）
  const passNumber = b.passNumber;
  if (typeof passNumber !== 'number' || passNumber < 1 || passNumber > 100) {
    fields.push({ field: 'passNumber', code: 'P0102', message: 'passNumber 越界（1–100）' });
  }

  // stageId（5 档）
  if (!isStageId(b.stageId)) {
    fields.push({
      field: 'stageId',
      code: 'P0103',
      message: `stageId 非法（合法值：${STAGE_IDS.join('/')}）`,
    });
  }

  // weakCueIds（须映射到内容包 cue 列表）
  const cueIds = new Set(content.cues.map((c) => c.id));
  if (!Array.isArray(b.weakCueIds)) {
    fields.push({ field: 'weakCueIds', code: 'W0101', message: 'weakCueIds 须为数组' });
  } else {
    const bad = b.weakCueIds.filter((id) => typeof id !== 'number' || !cueIds.has(id));
    if (bad.length > 0) {
      fields.push({
        field: 'weakCueIds',
        code: 'W0101',
        message: `weakCueIds 含非法 cue id：${bad.slice(0, 3).join(', ')}`,
      });
    }
  }

  return { ok: fields.length === 0, fields };
}
