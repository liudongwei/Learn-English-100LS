/**
 * 100LS v2 纯函数行为基准单测（v1 行为快照，零依赖 runner）
 *
 * 验收标准（决策 v9）：ls100Rules 重构完成 = 本文件全绿。
 * 数据源：v1 样本 notting-hill.100ls.json（28 幕 / 1803 cue，tests/fixtures/README.md 钉死）。
 * 覆盖：getStageDescription 5 档边界 / getRecommendedSubtitleMode / isSubtitleModeLocked
 *       / findActiveCueIndex（对 fixture 场景跑）/ formatMs / SUBTITLE_MODE_LABELS / fixture 不变量
 *
 * 运行（mobile/ 目录，需 mobile/node_modules 已安装；在 mobile/ 跑 tsc 让 @types/node 正常解析）：
 *   cd mobile && ./node_modules/.bin/tsc ../tests/pure/ls100Rules.test.ts ../mobile/src/utils/ls100Rules.ts \
 *     --outDir ../.tests-build --module commonjs --target es2020 --skipLibCheck --ignoreConfig --types node
 *   cd .. && node .tests-build/tests/pure/ls100Rules.test.js   （node 在仓库根目录跑，fixture 相对路径生效）
 * （.tests-build/ 是临时产物，进 .gitignore）
 */
import { readFileSync } from 'node:fs';
import type { Movie100LSData } from '../../mobile/src/types/ls100';
import {
  getRecommendedSubtitleMode,
  isSubtitleModeLocked,
  getStageDescription,
  findActiveCueIndex,
  formatMs,
  SUBTITLE_MODE_LABELS,
} from '../../mobile/src/utils/ls100Rules';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail?: string) {
  if (cond) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(name + (detail ? ` — ${detail}` : ''));
  }
}
function eq<T>(name: string, actual: T, expected: T) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
}

// ---- 1. getStageDescription：5 档边界（100LS 遍数规则）----
const stageCases: Array<[number, string]> = [
  [1, 'blind'],
  [2, 'zhProof'],
  [3, 'enFocus'],
  [4, 'shadowing'],
  [20, 'shadowing'],
  [21, 'internalize'],
  [100, 'internalize'],
];
for (const [n, expectedId] of stageCases) {
  eq(`stage(${n})`, getStageDescription(n).stageId, expectedId);
}
// v1 文案快照（badge 措辞变更 = 行为变更，须过评审）
eq('badge(1)', getStageDescription(1).badge, '第1遍 · 盲听摸底');
eq('badge(4)', getStageDescription(4).badge, '第4遍 · 盲听跟读');
eq('badge(21)', getStageDescription(21).badge, '第21遍 · 脱敏内化');

// ---- 2. getRecommendedSubtitleMode：v1 规则（1 盲 / 2 中 / 3 英 / 4+ 盲听跟读）----
eq('mode(1)', getRecommendedSubtitleMode(1), 'none');
eq('mode(2)', getRecommendedSubtitleMode(2), 'zh');
eq('mode(3)', getRecommendedSubtitleMode(3), 'en');
eq('mode(4)', getRecommendedSubtitleMode(4), 'none');
eq('mode(100)', getRecommendedSubtitleMode(100), 'none');

// ---- 3. isSubtitleModeLocked：前 3 遍锁死 ----
check('locked(1)', isSubtitleModeLocked(1) === true);
check('locked(3)', isSubtitleModeLocked(3) === true);
check('locked(4)', isSubtitleModeLocked(4) === false);
check('locked(100)', isSubtitleModeLocked(100) === false);

// ---- 4. fixture：v1 数据不变量（v2 可读可迁移的前提）----
const fixture = JSON.parse(readFileSync('mobile/src/data/notting-hill.100ls.json', 'utf8')) as Movie100LSData;
eq('fixture.scenes', fixture.scenes.length, 28);
eq('fixture.cues', fixture.cues.length, 1803);
eq('fixture.totalScenes', fixture.totalScenes, 28);
eq('fixture.totalCues', fixture.totalCues, 1803);
// 每幕 cueEndIndex 为闭区间上界：cueEndIndex == cueStartIndex + cueCount - 1
let cueIndexInvariant = true;
for (const s of fixture.scenes) {
  if (s.cueEndIndex !== s.cueStartIndex + s.cueCount - 1) cueIndexInvariant = false;
}
check('fixture.cueEndIndex 闭区间', cueIndexInvariant);
// cue 全局时间轴单调不减
let cueMonotonic = true;
for (let i = 1; i < fixture.cues.length; i += 1) {
  if (fixture.cues[i].startMs < fixture.cues[i - 1].startMs) cueMonotonic = false;
}
check('fixture.cues 时间轴单调', cueMonotonic);

// ---- 5. findActiveCueIndex：对 fixture 场景跑边界 + 动态 oracle ----
const s1 = fixture.scenes[0]; // 幕 1：cueStartIndex 0 .. cueEndIndex
const cues = fixture.cues;
eq('findCue(scene1 @ cue0.startMs)', findActiveCueIndex(cues, s1.cueStartIndex, s1.cueEndIndex, cues[s1.cueStartIndex].startMs), s1.cueStartIndex);
eq('findCue(scene1 @ lastCue.endMs)', findActiveCueIndex(cues, s1.cueStartIndex, s1.cueEndIndex, cues[s1.cueEndIndex].endMs), s1.cueEndIndex);
eq('findCue(scene1 早于第一条 cue)', findActiveCueIndex(cues, s1.cueStartIndex, s1.cueEndIndex, cues[s1.cueStartIndex].startMs - 1), -1);
eq('findCue(scene1 晚于最后一条 cue)', findActiveCueIndex(cues, s1.cueStartIndex, s1.cueEndIndex, cues[s1.cueEndIndex].endMs + 1), -1);
// 动态 oracle：幕内任意采样点，函数返回的 cue 必须满足 startMs <= t <= endMs
let oracleOk = true;
for (let probe = 0; probe < 7; probe += 1) {
  const i = s1.cueStartIndex + probe * 9; // 幕内 7 个采样点
  const t = cues[i].startMs + 1;
  const got = findActiveCueIndex(cues, s1.cueStartIndex, s1.cueEndIndex, t);
  if (got === -1 || t < cues[got].startMs || t > cues[got].endMs) oracleOk = false;
}
check('findCue(幕内采样 oracle x7)', oracleOk);

// ---- 6. formatMs：v1 格式化快照 ----
eq('formatMs(0)', formatMs(0), '00:00');
eq('formatMs(61500)', formatMs(61500), '01:01');
eq('formatMs(600000)', formatMs(600000), '10:00');
eq('formatMs(-5)', formatMs(-5), '00:00');

// ---- 7. SUBTITLE_MODE_LABELS：v1 四档措辞快照 ----
eq('modeLabels.keys', Object.keys(SUBTITLE_MODE_LABELS).sort(), ['bilingual', 'en', 'none', 'zh']);
eq('modeLabels.none', SUBTITLE_MODE_LABELS.none, '隐字幕');
eq('modeLabels.zh', SUBTITLE_MODE_LABELS.zh, '仅中文');
eq('modeLabels.en', SUBTITLE_MODE_LABELS.en, '仅英文');
eq('modeLabels.bilingual', SUBTITLE_MODE_LABELS.bilingual, '中英双语');

// ---- 结果 ----
console.log(`ls100Rules 行为基准：${passed} 通过 / ${failed} 失败`);
for (const f of failures) console.log(`  FAIL ${f}`);
if (failed > 0) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
