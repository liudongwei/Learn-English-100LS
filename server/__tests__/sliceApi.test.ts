import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import type {
  MovieListResponse,
  SliceJobCreateResponse,
  SliceJobResponse,
} from '../src/types.js';

const SAMPLE_EN_SRT = `1
00:00:01,000 --> 00:00:04,500
Good morning, welcome to the bookshop.

2
00:00:05,000 --> 00:00:09,000
Can I help you find a travel guide?

3
00:00:25,000 --> 00:00:29,500
I am just looking around, thank you.

4
00:00:30,000 --> 00:00:35,000
♪ Soft guitar music playing ♪
`;

const SAMPLE_ZH_SRT = `1
00:00:01,100 --> 00:00:04,400
早上好，欢迎光临书店。

2
00:00:05,050 --> 00:00:09,000
需要我帮您找旅游指南吗？

3
00:00:25,000 --> 00:00:29,500
我就随便看看，谢谢。
`;

async function pollUntilTerminal(
  app: FastifyInstance,
  jobId: string,
  timeoutMs = 3000
): Promise<SliceJobResponse> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await app.inject({ method: 'GET', url: `/api/slice/${jobId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json() as SliceJobResponse;
    if (body.status !== 'slicing') {
      return body;
    }
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`Slice job ${jobId} timed out before reaching terminal state`);
}

describe('GET /api/movies discovery & media priority matching', () => {
  let tmpDir: string;
  let mediaDir: string;
  let dataDir: string;
  let app: FastifyInstance;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls100-movies-api-'));
    mediaDir = path.join(tmpDir, 'media');
    dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    // v1 film with both .mov and .mp4 + both .wav, .mp3, .m4a (should pick .mp4 and .m4a)
    fs.writeFileSync(
      path.join(dataDir, 'alpha-v1.100ls.json'),
      JSON.stringify({
        version: 1,
        movieId: 'alpha-1999',
        title: '阿尔法测试片',
        titleEn: 'Alpha (1999)',
        durationMs: 120000,
        totalCues: 20,
        totalScenes: 2,
        generatedAt: '2026-12-11T00:00:00.000Z',
        aiEnriched: false,
        scenes: [
          {
            id: 'scene-01',
            index: 1,
            title: 'Scene 1',
            titleEn: 'Scene 1',
            summary: 'Intro',
            startMs: 0,
            endMs: 60000,
            durationSec: 60,
            cueStartIndex: 0,
            cueEndIndex: 9,
            cueCount: 10,
            keyExpressions: [],
          },
          {
            id: 'scene-02',
            index: 2,
            title: 'Scene 2',
            titleEn: 'Scene 2',
            summary: 'Outro',
            startMs: 60000,
            endMs: 120000,
            durationSec: 60,
            cueStartIndex: 10,
            cueEndIndex: 19,
            cueCount: 10,
            keyExpressions: [],
          },
        ],
        cues: [],
      })
    );
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.mov'), Buffer.from('mov'));
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.mp4'), Buffer.from('mp4'));
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.wav'), Buffer.from('wav'));
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.mp3'), Buffer.from('mp3'));
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.m4a'), Buffer.from('m4a'));
    fs.writeFileSync(path.join(mediaDir, 'alpha-v1.srt'), 'ignored');

    // v2 film matching by movieId fallback (.mov video + .aac audio, .wav lower priority)
    fs.writeFileSync(
      path.join(dataDir, 'beta-v2.100ls.json'),
      JSON.stringify({
        schemaVersion: 2,
        movieId: 'beta-id',
        title: '贝塔 v2 影片',
        titleEn: 'Beta v2',
        durationMs: 45000,
        totalCues: 5,
        totalScenes: 1,
        generatedAt: '2026-12-11T00:00:00.000Z',
        aiEnriched: true,
        scenes: [
          {
            scene_no: 1,
            title: 'Scene 1',
            startMs: 0,
            endMs: 45000,
            sentences: 5,
          },
        ],
        cues: [],
      })
    );
    fs.writeFileSync(path.join(mediaDir, 'beta-id.mov'), Buffer.from('mov'));
    fs.writeFileSync(path.join(mediaDir, 'beta-id.wav'), Buffer.from('wav'));
    fs.writeFileSync(path.join(mediaDir, 'beta-id.aac'), Buffer.from('aac'));

    // Corrupted JSON should be skipped cleanly
    fs.writeFileSync(path.join(dataDir, 'corrupted.100ls.json'), '{bad json');

    app = await buildServer({ mediaDir, dataDir, logger: false });
  });

  after(async () => {
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('scans v1 & v2 packages, skips corrupted JSON, prioritizes media extensions, and leaks zero host paths', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/movies' });
    assert.equal(res.statusCode, 200);
    assert.ok(!res.body.includes(mediaDir));
    assert.ok(!res.body.includes(dataDir));
    assert.ok(!res.body.includes(tmpDir));

    const body = res.json() as MovieListResponse;
    assert.equal(body.ok, true);
    assert.equal(body.movies.length, 2);

    const alpha = body.movies.find((m) => m.slug === 'alpha-v1');
    assert.ok(alpha);
    assert.equal(alpha.schemaVersion, 1);
    assert.equal(alpha.movieId, 'alpha-1999');
    assert.equal(alpha.totalScenes, 2);
    assert.equal(alpha.totalCues, 20);
    assert.equal(alpha.dataUrl, '/api/movies/alpha-v1');
    assert.equal(alpha.media.videoUrl, '/media/alpha-v1.mp4');
    assert.equal(alpha.media.audioUrl, '/media/alpha-v1.m4a');

    const beta = body.movies.find((m) => m.slug === 'beta-v2');
    assert.ok(beta);
    assert.equal(beta.schemaVersion, 2);
    assert.equal(beta.aiEnriched, true);
    assert.equal(beta.dataUrl, '/api/movies/beta-v2');
    assert.equal(beta.media.videoUrl, '/media/beta-id.mov');
    assert.equal(beta.media.audioUrl, '/media/beta-id.aac');
  });
});

describe('POST/GET/DELETE /api/slice async state machine', () => {
  let tmpDir: string;
  let mediaDir: string;
  let dataDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls100-slice-api-'));
    mediaDir = path.join(tmpDir, 'media');
    dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('completes happy-path 202 -> ready with MovieSlicePackageV2 and zhSrtText bilingual merge, and returns 409 on cancelling terminal job', async () => {
    const app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
      sliceManagerOptions: {
        aiConfigProvider: () => null,
      },
    });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: '书店清晨',
          titleEn: 'Morning at the Bookshop',
          srtText: SAMPLE_EN_SRT,
          zhSrtText: SAMPLE_ZH_SRT,
          targetScenes: 2,
          useAi: false,
        },
      });
      assert.equal(createRes.statusCode, 202);
      const created = createRes.json() as SliceJobCreateResponse;
      assert.equal(created.ok, true);
      assert.equal(created.status, 'slicing');
      assert.ok(created.jobId.length > 0);

      const finalJob = await pollUntilTerminal(app, created.jobId);
      assert.equal(finalJob.status, 'ready');
      assert.equal(finalJob.progress.stage, 'done');
      assert.equal(finalJob.error, null);
      assert.ok(finalJob.result);
      assert.equal(finalJob.result.schemaVersion, 2);
      assert.equal(finalJob.result.title, '书店清晨');
      assert.ok(finalJob.result.scenes.length >= 1);
      assert.equal(finalJob.result.scenes[0].scene_no, 1);
      assert.ok(Array.isArray(finalJob.result.cues));
      assert.equal(finalJob.result.cues.length, 4);
      assert.equal(finalJob.result.cues[0].zh, '早上好，欢迎光临书店。');
      assert.equal(finalJob.result.cues[3].isLyric, true);

      // Cancelling a terminal (ready) job must return 409 JOB_CONFLICT
      const conflictRes = await app.inject({
        method: 'DELETE',
        url: `/api/slice/${created.jobId}`,
      });
      assert.equal(conflictRes.statusCode, 409);
      assert.equal(conflictRes.json().code, 'JOB_CONFLICT');
    } finally {
      await app.close();
    }
  });

  it('enforces 400 INVALID_PAYLOAD, 413 PAYLOAD_TOO_LARGE, 422 UNPROCESSABLE_SRT, and 404 JOB_NOT_FOUND', async () => {
    const app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
      sliceManagerOptions: {
        maxTextBytes: 256,
        aiConfigProvider: () => null,
      },
    });
    try {
      // 400 missing title / srtText
      const badPayload = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: { title: '   ', srtText: '' },
      });
      assert.equal(badPayload.statusCode, 400);
      assert.equal(badPayload.json().code, 'INVALID_PAYLOAD');

      // 413 text exceeds maxTextBytes
      const tooBigText = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: 'Too Big',
          srtText: 'A'.repeat(400),
        },
      });
      assert.equal(tooBigText.statusCode, 413);
      assert.equal(tooBigText.json().code, 'PAYLOAD_TOO_LARGE');

      // 413 Fastify bodyLimit (> 6 MB)
      const hugeBody = await app.inject({
        method: 'POST',
        url: '/api/slice',
        headers: { 'content-type': 'application/json' },
        payload: `{"title":"Huge","srtText":"${'X'.repeat(6 * 1024 * 1024 + 512)}"}`,
      });
      assert.equal(hugeBody.statusCode, 413);
      assert.equal(hugeBody.json().code, 'PAYLOAD_TOO_LARGE');

      // 422 pure-Chinese overlay SRT yields 0 valid English cues
      const pureChineseSrt = `1\n00:00:01,000 --> 00:00:03,000\n屏幕注释：伦敦诺丁山\n`;
      const unprocessable = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: '纯中文注释',
          srtText: pureChineseSrt,
        },
      });
      assert.equal(unprocessable.statusCode, 422);
      assert.equal(unprocessable.json().code, 'UNPROCESSABLE_SRT');

      // 404 unknown jobId
      const missingGet = await app.inject({
        method: 'GET',
        url: '/api/slice/nonexistent-job-id',
      });
      assert.equal(missingGet.statusCode, 404);
      assert.equal(missingGet.json().code, 'JOB_NOT_FOUND');

      const missingDel = await app.inject({
        method: 'DELETE',
        url: '/api/slice/nonexistent-job-id',
      });
      assert.equal(missingDel.statusCode, 404);
      assert.equal(missingDel.json().code, 'JOB_NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('aborts in-flight async work via real AbortSignal on DELETE /api/slice/:jobId', async () => {
    let hookEnteredResolve!: () => void;
    const hookEntered = new Promise<void>((r) => {
      hookEnteredResolve = r;
    });
    let observedAbort = false;

    const app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
      sliceManagerOptions: {
        aiConfigProvider: () => null,
        beforeSplitHook: async (signal: AbortSignal) => {
          hookEnteredResolve();
          await new Promise<void>((resolve, reject) => {
            if (signal.aborted) {
              observedAbort = true;
              reject(new Error('Aborted'));
              return;
            }
            const timer = setTimeout(() => resolve(), 5000);
            signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                observedAbort = true;
                reject(new Error('Aborted by test'));
              },
              { once: true }
            );
          });
        },
      },
    });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: 'Cancelable Job',
          srtText: SAMPLE_EN_SRT,
        },
      });
      assert.equal(createRes.statusCode, 202);
      const { jobId } = createRes.json() as SliceJobCreateResponse;

      await hookEntered;

      const delRes = await app.inject({
        method: 'DELETE',
        url: `/api/slice/${jobId}`,
      });
      assert.equal(delRes.statusCode, 200);
      assert.equal(delRes.json().status, 'cancelled');
      assert.equal(observedAbort, true);

      const pollRes = await app.inject({ method: 'GET', url: `/api/slice/${jobId}` });
      assert.equal(pollRes.statusCode, 200);
      assert.equal((pollRes.json() as SliceJobResponse).status, 'cancelled');

      // Second cancel on already-cancelled job -> 409 JOB_CONFLICT
      const secondDel = await app.inject({
        method: 'DELETE',
        url: `/api/slice/${jobId}`,
      });
      assert.equal(secondDel.statusCode, 409);
      assert.equal(secondDel.json().code, 'JOB_CONFLICT');
    } finally {
      await app.close();
    }
  });

  it('transitions to failed on AI exception without ever leaking API keys, and reports ai: true in /health', async () => {
    const fakeSecretKey = 'sk-super-secret-live-key-987654321';
    const app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
      sliceManagerOptions: {
        aiConfigProvider: () => ({
          apiKey: fakeSecretKey,
          baseUrl: 'https://api.example.invalid/v1',
          model: 'test-model',
        }),
        enrichScenes: async () => {
          throw new Error(`Upstream 401 unauthorized for token ${fakeSecretKey}`);
        },
      },
    });
    try {
      const healthRes = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(healthRes.statusCode, 200);
      assert.equal(healthRes.json().capabilities.ai, true);
      assert.ok(!healthRes.body.includes(fakeSecretKey));

      const createRes = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: 'AI Failure Isolation',
          srtText: SAMPLE_EN_SRT,
          useAi: true,
        },
      });
      assert.equal(createRes.statusCode, 202);
      const { jobId } = createRes.json() as SliceJobCreateResponse;

      const finalJob = await pollUntilTerminal(app, jobId);
      assert.equal(finalJob.status, 'failed');
      assert.ok(finalJob.error);
      assert.equal(finalJob.error.code, 'SLICE_FAILED');
      assert.ok(!JSON.stringify(finalJob).includes(fakeSecretKey));
    } finally {
      await app.close();
    }
  });

  it('expires completed jobs after ttlMs and returns 404 JOB_NOT_FOUND', async () => {
    const app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
      sliceManagerOptions: {
        ttlMs: 40,
        aiConfigProvider: () => null,
      },
    });
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/slice',
        payload: {
          title: 'TTL Expiring Job',
          srtText: SAMPLE_EN_SRT,
        },
      });
      assert.equal(createRes.statusCode, 202);
      const { jobId } = createRes.json() as SliceJobCreateResponse;

      const done = await pollUntilTerminal(app, jobId);
      assert.equal(done.status, 'ready');

      await new Promise((r) => setTimeout(r, 80));

      const expired = await app.inject({ method: 'GET', url: `/api/slice/${jobId}` });
      assert.equal(expired.statusCode, 404);
      assert.equal(expired.json().code, 'JOB_NOT_FOUND');
    } finally {
      await app.close();
    }
  });
});
