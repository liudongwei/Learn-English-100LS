import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mergeChineseCues, parseSrt } from '../src/srtParser.js';

describe('srtParser.parseSrt', () => {
  it('handles UTF-8 BOM, CRLF, and blank lines containing spaces or tabs', () => {
    const srt = [
      '\uFEFF1',
      '00:00:01,000 --> 00:00:03,200',
      'Hello there.',
      '你好。',
      '   \t  ',
      '2',
      '00:00:04,500 --> 00:00:06,000',
      'Nice to meet you.',
      '很高兴见到你。',
    ].join('\r\n');

    const cues = parseSrt(srt);
    assert.equal(cues.length, 2);
    assert.deepEqual(cues[0], {
      id: 1,
      startMs: 1000,
      endMs: 3200,
      en: 'Hello there.',
      zh: '你好。',
      isLyric: false,
    });
    assert.deepEqual(cues[1], {
      id: 2,
      startMs: 4500,
      endMs: 6000,
      en: 'Nice to meet you.',
      zh: '很高兴见到你。',
      isLyric: false,
    });
  });

  it('filters ASS positioned/drawing overlays and fansub credits by default', () => {
    const srt = `
1
00:00:01,000 --> 00:00:04,000
{\\pos(35,235)}诺丁山
{\\move(10,10,50,50)}Sign text
{\\p1}m 0 0 l 100 0 100 100

2
00:00:05,000 --> 00:00:08,000
www.yyets.com 仅供交流学习
Original Subs

3
00:00:09,000 --> 00:00:11,000
翻译  张三
Subtitle Credit

4
00:00:12,000 --> 00:00:14,500
{\\an8}Welcome to Notting Hill.
欢迎来到诺丁山。
`;

    const cues = parseSrt(srt);
    assert.equal(cues.length, 1);
    assert.equal(cues[0].en, 'Welcome to Notting Hill.');
    assert.equal(cues[0].zh, '欢迎来到诺丁山。');

    const withOverlays = parseSrt(srt, { filterPositionedOverlays: false });
    assert.ok(withOverlays.some((c) => c.en.includes('Sign text')));
  });

  it('drops pure-Chinese screen annotations by default and preserves them when allowChineseOnly is true', () => {
    const srt = `
1
00:00:01,000 --> 00:00:03,000
诺 丁 山

2
00:00:04,000 --> 00:00:06,000
《芝麻街》中的角色

3
00:00:07,000 --> 00:00:09,000
我喜欢 iPhone 手机

4
00:00:10,000 --> 00:00:12,000
Just a girl standing in front of a boy.
只是一个站在男孩面前的女孩。
`;

    const defaultCues = parseSrt(srt);
    assert.equal(defaultCues.length, 1);
    assert.equal(defaultCues[0].en, 'Just a girl standing in front of a boy.');
    assert.equal(defaultCues[0].zh, '只是一个站在男孩面前的女孩。');
    assert.ok(!/[\u4e00-\u9fff]/.test(defaultCues[0].en));

    const zhOnlyCues = parseSrt(srt, { allowChineseOnly: true });
    assert.equal(zhOnlyCues.length, 4);
    assert.equal(zhOnlyCues[0].en, '');
    assert.equal(zhOnlyCues[0].zh, '诺 丁 山');
    assert.equal(zhOnlyCues[2].en, '');
    assert.equal(zhOnlyCues[2].zh, '我喜欢 iPhone 手机');
  });

  it('splits <br> and ASS \\N line breaks and decodes HTML entities', () => {
    const srt = `
1
00:00:01,000 --> 00:00:04,000
<i>Tom &amp; Jerry</i><br/>汤姆和杰瑞

2
00:00:05,000 --> 00:00:08,000
Don&#39;t say &quot;never&quot;.\\N别说“永不”。
`;

    const cues = parseSrt(srt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].en, 'Tom & Jerry');
    assert.equal(cues[0].zh, '汤姆和杰瑞');
    assert.equal(cues[1].en, 'Don\'t say "never".');
    assert.equal(cues[1].zh, '别说“永不”。');
  });

  it('splits inline concatenated bilingual lines in both ZH->EN and EN->ZH order', () => {
    const srt = `
1
00:01:00,000 --> 00:01:03,000
但我有次遇到了林戈·斯塔尔[披头士乐队]but I once saw Ringo Starr.

2
00:01:04,000 --> 00:01:07,000
Well, this is tart. 这可是酸的
`;

    const cues = parseSrt(srt);
    assert.equal(cues.length, 2);
    assert.equal(cues[0].en, 'but I once saw Ringo Starr.');
    assert.equal(cues[0].zh, '但我有次遇到了林戈·斯塔尔[披头士乐队]');
    assert.equal(cues[1].en, 'Well, this is tart.');
    assert.equal(cues[1].zh, '这可是酸的');
  });

  it('detects lyric marker ♪, strips symbol, and drops invalid timestamps or punctuation noise', () => {
    const srt = `
1
00:00:05,000 --> 00:00:02,000
Reversed timestamp should drop.

2
00:65:00,000 --> 00:65:02,000
Invalid minute should drop.

3
00:00:06,000 --> 00:00:08,000
... --- !

4
00:00:10,000 --> 00:00:14,000
♪ She may be the face I can't forget ♪
♪ 她也许是我无法忘怀的容颜 ♪
`;

    const cues = parseSrt(srt);
    assert.equal(cues.length, 1);
    assert.equal(cues[0].isLyric, true);
    assert.equal(cues[0].en, "She may be the face I can't forget");
    assert.equal(cues[0].zh, '她也许是我无法忘怀的容颜');
    assert.ok(!cues[0].en.includes('♪'));
    assert.ok(!cues[0].zh?.includes('♪'));
  });
});

describe('srtParser.mergeChineseCues', () => {
  it('aggregates multiple overlapping Chinese cues and uses ±500ms nearest fallback', () => {
    const enCues = parseSrt(`
1
00:00:10,000 --> 00:00:15,000
This is a long English sentence.

2
00:00:20,000 --> 00:00:22,000
Slightly shifted line.

3
00:00:30,000 --> 00:00:32,000
Too far away line.
`);

    const zhCues = parseSrt(
      `
1
00:00:10,100 --> 00:00:12,400
这是一个很长的

2
00:00:12,500 --> 00:00:14,900
英文句子。

3
00:00:22,400 --> 00:00:24,000
轻微偏移的台词。

4
00:00:33,000 --> 00:00:35,000
距离超过500毫秒不应匹配。
`,
      { allowChineseOnly: true }
    );

    const merged = mergeChineseCues(enCues, zhCues);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].zh, '这是一个很长的 英文句子。');
    assert.equal(merged[1].zh, '轻微偏移的台词。');
    assert.equal(merged[2].zh, undefined);
  });
});
