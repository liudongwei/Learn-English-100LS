/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAMPLE_IMPORT_JSON,
  SAMPLE_IMPORT_SRT,
  mergeClientChineseCues,
  parseClientSrt,
  parseImportJsonPackage,
  resolveSceneNo,
  splitClientScenes,
} from '../src/utils/importParsers';

describe('parseImportJsonPackage (AC-11 JSON compatibility)', () => {
  it('parses MovieSlicePackageV2 with legacy letter normalization and mixed time formats', () => {
    const res = parseImportJsonPackage(SAMPLE_IMPORT_JSON);
    if (!res.ok) assert.fail(res.error);

    assert.equal(res.data.sourceKind, 'json');
    assert.equal(res.data.usedLegacyLetter, true);
    assert.equal(res.data.movieData.version, 1);
    assert.equal(res.data.normalizedV2.schemaVersion, 2);
    assert.equal(res.data.movieData.scenes.length, 2);
    assert.equal(res.data.movieData.scenes[0].index, 1);
    assert.equal(res.data.normalizedV2.scenes[0].scene_no, 1);
    assert.equal(res.data.movieData.scenes[1].index, 2);
    assert.equal(res.data.movieData.scenes[0].startMs, 12000);
    assert.equal(res.data.movieData.scenes[0].endMs, 35000);
    assert.equal(res.data.movieData.scenes[0].keyExpressions.length, 1);
    assert.equal(res.data.movieData.cues.length, 4);
  });

  it('parses v1 Movie100LSData and bare scenes array with numeric/letter scene_no & HH:MM:SS/startSec', () => {
    const v1Payload = JSON.stringify({
      version: 1,
      movieId: 'v1-film',
      title: '经典 v1 影片',
      titleEn: 'Classic V1',
      durationMs: 65000,
      totalCues: 2,
      totalScenes: 1,
      generatedAt: '2026-12-11T00:00:00.000Z',
      aiEnriched: false,
      scenes: [
        {
          id: 'scene-01',
          index: 1,
          title: 'Opening',
          titleEn: 'Opening',
          summary: 'First scene',
          startMs: 5000,
          endMs: 65000,
          durationSec: 60,
          cueStartIndex: 0,
          cueEndIndex: 1,
          cueCount: 2,
          keyExpressions: [],
        },
      ],
      cues: [
        { id: 1, startMs: 5000, endMs: 10000, en: 'Hello there.', zh: '你好。', isLyric: false },
        { id: 2, startMs: 12000, endMs: 18000, en: 'General Kenobi.', zh: '肯诺比将军。', isLyric: false },
      ],
    });

    const v1Res = parseImportJsonPackage(v1Payload);
    if (!v1Res.ok) assert.fail(v1Res.error);
    assert.equal(v1Res.data.usedLegacyLetter, false);
    assert.equal(v1Res.data.movieData.movieId, 'v1-film');
    assert.equal(v1Res.data.normalizedV2.scenes[0].scene_no, 1);

    const bareArray = JSON.stringify([
      { letter: 'B', title: 'Scene B', start: '00:01:00', end: '00:01:30', sentences: 3 },
      { letter: '3', title: 'Scene Three', startSec: 100, endSec: 145, sentences: 4 },
    ]);
    const bareRes = parseImportJsonPackage(bareArray, '裸数组导入片');
    if (!bareRes.ok) assert.fail(bareRes.error);
    assert.equal(bareRes.data.usedLegacyLetter, true);
    assert.equal(bareRes.data.movieData.title, '裸数组导入片');
    assert.equal(bareRes.data.movieData.scenes[0].index, 2);
    assert.equal(bareRes.data.movieData.scenes[0].startMs, 60000);
    assert.equal(bareRes.data.movieData.scenes[0].endMs, 90000);
    assert.equal(bareRes.data.movieData.scenes[1].index, 3);
    assert.equal(bareRes.data.movieData.scenes[1].startMs, 100000);
    assert.equal(bareRes.data.movieData.scenes[1].endMs, 145000);

    assert.deepEqual(resolveSceneNo({ letter: 'A' }, 9), { sceneNo: 1, fromLetter: true });
    assert.deepEqual(resolveSceneNo({ letter: 'Z' }, 9), { sceneNo: 26, fromLetter: true });
    assert.deepEqual(resolveSceneNo({ letter: '12' }, 9), { sceneNo: 12, fromLetter: true });
    assert.deepEqual(resolveSceneNo({ id: 'scene-07' }, 9), { sceneNo: 7, fromLetter: false });
  });

  it('rejects empty text, invalid JSON, empty scenes, and inverted timestamps', () => {
    assert.equal(parseImportJsonPackage('   ').ok, false);
    assert.equal(parseImportJsonPackage('{invalid json').ok, false);
    assert.equal(parseImportJsonPackage(JSON.stringify({ scenes: [] })).ok, false);

    const inverted = JSON.stringify({
      title: 'Bad Timing',
      scenes: [{ scene_no: 1, startMs: 30000, endMs: 10000 }],
    });
    const invertedRes = parseImportJsonPackage(inverted);
    assert.equal(invertedRes.ok, false);
  });
});

describe('parseClientSrt & splitClientScenes offline SRT pipeline', () => {
  it('cleans BOM, CRLF, ASS {\\pos}, <br>/\\N, fansub credits, inline bilingual split, pure-CJK exclusion, and ♪ lyrics', () => {
    const rawSrt = [
      '\uFEFF1',
      '00:00:01,000 --> 00:00:03,500',
      '{\\pos(192,240)}屏幕注释：伦敦书店',
      '',
      '2',
      '00:00:04,000 --> 00:00:06,500',
      '仅中文屏幕标题',
      '',
      '3',
      '00:00:07,000 --> 00:00:10,000',
      'www.yyets.com 仅供交流学习',
      '',
      '4',
      '00:00:11,000 --> 00:00:15,200',
      '<i>Hello there,</i><br>nice to meet you.\\N你好，很高兴认识你。',
      '',
      '5',
      '00:00:16,000 --> 00:00:20,000',
      'This is Notting Hill.这是诺丁山。',
      '',
      '6',
      '00:00:21,000 --> 00:00:25,000',
      '♪ She may be the face I can not forget ♪',
      '♪ 她也许是我难以忘怀的容颜 ♪',
      '',
      '7',
      '00:00:30,000 --> 00:00:28,000',
      'Inverted timing must be skipped',
    ].join('\r\n');

    const cues = parseClientSrt(rawSrt);
    assert.equal(cues.length, 3);

    // Zero CJK in cue.en across all parsed cues
    const cjkRe = /[\u4e00-\u9fff]/;
    for (const cue of cues) {
      assert.equal(cjkRe.test(cue.en), false, `CJK polluted en: ${cue.en}`);
    }

    assert.equal(cues[0].en, 'Hello there, nice to meet you.');
    assert.equal(cues[0].zh, '你好，很高兴认识你。');
    assert.equal(cues[0].isLyric, false);

    assert.equal(cues[1].en, 'This is Notting Hill.');
    assert.equal(cues[1].zh, '这是诺丁山。');
    assert.equal(cues[1].isLyric, false);

    assert.equal(cues[2].isLyric, true);
    assert.ok(cues[2].en.includes('She may be'));
    assert.ok(cues[2].zh?.includes('难以忘怀'));

    // Secondary Chinese-only SRT merge
    const enOnly = parseClientSrt(
      '1\n00:00:01,000 --> 00:00:04,000\nGood morning.\n'
    );
    const zhOnly = parseClientSrt(
      '1\n00:00:01,200 --> 00:00:04,100\n早上好。\n',
      { allowChineseOnly: true }
    );
    const merged = mergeClientChineseCues(enOnly, zhOnly);
    assert.equal(merged[0].zh, '早上好。');
  });

  it('splits parsed SRT into contiguous scenes with matching v1 and v2 schemas, and rejects empty cues', () => {
    assert.equal(splitClientScenes([], { title: 'Empty' }).ok, false);

    const cues = parseClientSrt(SAMPLE_IMPORT_SRT);
    assert.equal(cues.length, 5);
    assert.equal(cues[0].isLyric, true);
    assert.equal(cues[1].isLyric, false);

    const splitRes = splitClientScenes(cues, {
      title: '清晨车站示例',
      targetScenes: 2,
    });
    if (!splitRes.ok) assert.fail(splitRes.error);

    const { movieData, normalizedV2 } = splitRes.data;
    assert.equal(movieData.version, 1);
    assert.equal(normalizedV2.schemaVersion, 2);
    assert.equal(movieData.totalCues, 5);
    assert.equal(movieData.totalScenes, movieData.scenes.length);
    assert.equal(normalizedV2.scenes.length, movieData.scenes.length);

    let expectedStart = 0;
    for (let i = 0; i < movieData.scenes.length; i += 1) {
      const s = movieData.scenes[i];
      assert.equal(s.index, i + 1);
      assert.equal(normalizedV2.scenes[i].scene_no, i + 1);
      assert.equal(s.cueStartIndex, expectedStart);
      assert.equal(s.cueCount, s.cueEndIndex - s.cueStartIndex + 1);
      expectedStart = s.cueEndIndex + 1;
    }
    assert.equal(expectedStart, movieData.cues.length);
  });
});
