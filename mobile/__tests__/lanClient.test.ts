/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LanApiError,
  cancelSliceJob,
  createSliceJob,
  fetchLanMoviePackage,
  getSliceJob,
  mapApiErrorToChinese,
  normalizeLanBaseUrl,
  probeLanServer,
  resolveLanUrl,
} from '../src/utils/lanClient';
import type { FetchLike } from '../src/utils/lanClient';

function mockJsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('lanClient URL normalization & error localization', () => {
  it('normalizes LAN base URLs and resolves relative media/data paths', () => {
    const ok1 = normalizeLanBaseUrl('http://192.168.1.10:3001///');
    if (!ok1.ok) assert.fail(ok1.error);
    assert.equal(ok1.url, 'http://192.168.1.10:3001');

    const ok2 = normalizeLanBaseUrl('  https://lan.local:8443/  ');
    if (!ok2.ok) assert.fail(ok2.error);
    assert.equal(ok2.url, 'https://lan.local:8443');

    assert.equal(normalizeLanBaseUrl('ftp://192.168.1.10:21').ok, false);
    assert.equal(normalizeLanBaseUrl('not-a-url').ok, false);
    assert.equal(normalizeLanBaseUrl('').ok, false);

    assert.equal(
      resolveLanUrl('http://192.168.1.10:3001', '/media/nh.mp4'),
      'http://192.168.1.10:3001/media/nh.mp4'
    );
    assert.equal(
      resolveLanUrl('http://192.168.1.10:3001/', 'media/nh.mp4'),
      'http://192.168.1.10:3001/media/nh.mp4'
    );
    assert.equal(
      resolveLanUrl('http://192.168.1.10:3001', 'https://cdn.example/a.mp4'),
      'https://cdn.example/a.mp4'
    );
    assert.equal(resolveLanUrl('http://192.168.1.10:3001', undefined), undefined);
  });

  it('maps API error codes and HTTP status codes to clear Chinese messages', () => {
    assert.match(mapApiErrorToChinese('PAYLOAD_TOO_LARGE', undefined, 413), /5 MB/);
    assert.match(mapApiErrorToChinese('UNPROCESSABLE_SRT', undefined, 422), /有效.*SRT/);
    assert.match(mapApiErrorToChinese('JOB_CONFLICT', undefined, 409), /结束|取消/);
    assert.match(mapApiErrorToChinese('JOB_NOT_FOUND', undefined, 404), /不存在|过期/);
    assert.match(mapApiErrorToChinese('NETWORK_TIMEOUT'), /超时/);
    assert.match(mapApiErrorToChinese(undefined, undefined, 413), /5 MB/);
    assert.match(mapApiErrorToChinese(undefined, undefined, 422), /SRT/);
    assert.match(mapApiErrorToChinese(undefined, undefined, 409), /409/);
  });
});

describe('lanClient HTTP flows with injected mock fetchImpl', () => {
  it('probeLanServer reads /health + /api/movies and resolves relative media URLs', async () => {
    const calls: string[] = [];
    const fetchImpl: FetchLike = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/health')) {
        return mockJsonResponse(200, {
          ok: true,
          version: '0.1.0',
          capabilities: {
            mediaStreaming: true,
            rangeRequests: true,
            moviesApi: true,
            asyncSliceApi: true,
            ai: true,
          },
        });
      }
      if (url.endsWith('/api/movies')) {
        return mockJsonResponse(200, {
          ok: true,
          movies: [
            {
              slug: 'notting-hill',
              movieId: 'notting-hill-1999',
              title: '诺丁山',
              titleEn: 'Notting Hill (1999)',
              schemaVersion: 1,
              totalScenes: 29,
              totalCues: 1784,
              durationMs: 7192330,
              aiEnriched: false,
              dataUrl: '/api/movies/notting-hill',
              media: {
                videoUrl: '/media/notting-hill.mp4',
                audioUrl: '/media/notting-hill.m4a',
              },
            },
          ],
        });
      }
      return mockJsonResponse(404, { ok: false, code: 'NOT_FOUND', message: 'not found' });
    };

    const result = await probeLanServer('http://192.168.1.20:3001/', fetchImpl);
    assert.equal(result.baseUrl, 'http://192.168.1.20:3001');
    assert.equal(result.health.capabilities.asyncSliceApi, true);
    assert.equal(result.health.capabilities.ai, true);
    assert.equal(result.movies.length, 1);
    assert.equal(
      result.movies[0].media.videoUrl,
      'http://192.168.1.20:3001/media/notting-hill.mp4'
    );
    assert.equal(
      result.movies[0].media.audioUrl,
      'http://192.168.1.20:3001/media/notting-hill.m4a'
    );
    assert.deepEqual(calls, [
      'http://192.168.1.20:3001/health',
      'http://192.168.1.20:3001/api/movies',
    ]);
  });

  it('fetches movie package and runs create/get/cancel slice job lifecycle', async () => {
    const fetchImpl: FetchLike = async (input, init) => {
      const url = String(input);
      if (url === 'http://192.168.1.20:3001/api/movies/demo' && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse(200, {
          schemaVersion: 2,
          title: 'Demo',
          scenes: [{ scene_no: 1, startMs: 0, endMs: 10000 }],
        });
      }
      if (url === 'http://192.168.1.20:3001/api/slice' && init?.method === 'POST') {
        return mockJsonResponse(202, {
          ok: true,
          jobId: 'job-abc',
          status: 'slicing',
          createdAt: '2026-12-11T00:00:00.000Z',
        });
      }
      if (url === 'http://192.168.1.20:3001/api/slice/job-abc' && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse(200, {
          ok: true,
          jobId: 'job-abc',
          status: 'ready',
          createdAt: '2026-12-11T00:00:00.000Z',
          updatedAt: '2026-12-11T00:00:01.000Z',
          progress: { stage: 'done', completedBatches: 1, totalBatches: 1 },
          result: { schemaVersion: 2, title: 'Demo', scenes: [] },
          error: null,
        });
      }
      if (url === 'http://192.168.1.20:3001/api/slice/job-abc' && init?.method === 'DELETE') {
        return mockJsonResponse(200, {
          ok: true,
          jobId: 'job-abc',
          status: 'cancelled',
        });
      }
      return mockJsonResponse(404, { ok: false, code: 'NOT_FOUND', message: 'Not found' });
    };

    const pkg = (await fetchLanMoviePackage(
      'http://192.168.1.20:3001',
      '/api/movies/demo',
      fetchImpl
    )) as { title: string };
    assert.equal(pkg.title, 'Demo');

    const created = await createSliceJob(
      'http://192.168.1.20:3001',
      { title: 'Demo', srtText: '1\n00:00:01,000 --> 00:00:02,000\nHi\n' },
      fetchImpl
    );
    assert.equal(created.jobId, 'job-abc');
    assert.equal(created.status, 'slicing');

    const polled = await getSliceJob('http://192.168.1.20:3001', 'job-abc', fetchImpl);
    assert.equal(polled.status, 'ready');

    const cancelled = await cancelSliceJob('http://192.168.1.20:3001', 'job-abc', fetchImpl);
    assert.equal(cancelled.status, 'cancelled');
  });

  it('surfaces localized LanApiError on 413/422/409 and network timeout', async () => {
    const errFetch = (status: number, code: string): FetchLike => async () =>
      mockJsonResponse(status, { ok: false, code, message: code, error: code });

    await assert.rejects(
      () =>
        createSliceJob(
          'http://192.168.1.20:3001',
          { title: 'Big', srtText: 'x' },
          errFetch(413, 'PAYLOAD_TOO_LARGE')
        ),
      (err: unknown) =>
        err instanceof LanApiError &&
        err.httpStatus === 413 &&
        err.code === 'PAYLOAD_TOO_LARGE' &&
        err.message.includes('5 MB')
    );

    await assert.rejects(
      () =>
        createSliceJob(
          'http://192.168.1.20:3001',
          { title: 'Bad', srtText: 'x' },
          errFetch(422, 'UNPROCESSABLE_SRT')
        ),
      (err: unknown) =>
        err instanceof LanApiError &&
        err.httpStatus === 422 &&
        err.code === 'UNPROCESSABLE_SRT'
    );

    await assert.rejects(
      () =>
        cancelSliceJob(
          'http://192.168.1.20:3001',
          'done-job',
          errFetch(409, 'JOB_CONFLICT')
        ),
      (err: unknown) =>
        err instanceof LanApiError &&
        err.httpStatus === 409 &&
        err.code === 'JOB_CONFLICT'
    );

    // Timeout via AbortController
    const slowFetch: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });

    await assert.rejects(
      () => probeLanServer('http://192.168.1.20:3001', slowFetch, 25),
      (err: unknown) =>
        err instanceof LanApiError &&
        err.code === 'NETWORK_TIMEOUT' &&
        err.message.includes('超时')
    );
  });
});
