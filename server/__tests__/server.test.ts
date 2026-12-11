import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import {
  buildServer,
  isAllowedCorsOrigin,
  isAllowedMediaPath,
  parsePort,
  resolveSafeDir,
} from '../src/server.js';

describe('server config & CORS helpers', () => {
  it('parsePort falls back on empty/whitespace string and validates range', () => {
    assert.equal(parsePort(''), 3001);
    assert.equal(parsePort('   '), 3001);
    assert.equal(parsePort(undefined), 3001);
    assert.equal(parsePort('8080'), 8080);

    assert.throws(() => parsePort('0'), RangeError);
    assert.throws(() => parsePort('65536'), RangeError);
    assert.throws(() => parsePort('abc'), RangeError);
    assert.throws(() => parsePort('3001.5'), RangeError);
  });

  it('resolveSafeDir falls back cleanly on empty string', () => {
    assert.equal(resolveSafeDir('', 'media'), path.resolve('media'));
    assert.equal(resolveSafeDir('   ', 'media'), path.resolve('media'));
    assert.equal(resolveSafeDir(undefined, 'media'), path.resolve('media'));
  });

  it('isAllowedCorsOrigin allows missing/local/LAN/exp origins and rejects public origins', () => {
    assert.equal(isAllowedCorsOrigin(undefined), true);
    assert.equal(isAllowedCorsOrigin('http://localhost:8081'), true);
    assert.equal(isAllowedCorsOrigin('http://127.0.0.1:3001'), true);
    assert.equal(isAllowedCorsOrigin('http://192.168.1.50:8081'), true);
    assert.equal(isAllowedCorsOrigin('http://10.0.0.12:3000'), true);
    assert.equal(isAllowedCorsOrigin('http://172.16.5.4:8081'), true);
    assert.equal(isAllowedCorsOrigin('http://macbook.local:8081'), true);
    assert.equal(isAllowedCorsOrigin('exp://192.168.1.50:8081'), true);

    assert.equal(isAllowedCorsOrigin('https://evil.example.com'), false);
    assert.equal(isAllowedCorsOrigin('http://172.32.0.1:3000'), false);
    assert.equal(isAllowedCorsOrigin('javascript:alert(1)'), false);

    const extra = new Set(['https://trusted.example.com']);
    assert.equal(isAllowedCorsOrigin('https://trusted.example.com', extra), true);
  });
});

describe('Fastify server HTTP endpoints & security gates', () => {
  let tmpDir: string;
  let mediaDir: string;
  let dataDir: string;
  let app: FastifyInstance;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls100-server-test-'));
    mediaDir = path.join(tmpDir, 'media');
    dataDir = path.join(tmpDir, 'data');
    fs.mkdirSync(mediaDir, { recursive: true });
    fs.mkdirSync(dataDir, { recursive: true });

    // Create sample media and restricted files
    fs.writeFileSync(path.join(mediaDir, 'sample.mp4'), Buffer.from('0123456789ABCDEF'));
    fs.writeFileSync(path.join(mediaDir, 'secret.srt'), '1\n00:00:01,000 --> 00:00:02,000\nHi\n');
    fs.writeFileSync(path.join(mediaDir, '.env'), 'OPENAI_API_KEY=secret');
    fs.writeFileSync(path.join(tmpDir, 'outside.mp4'), Buffer.from('OUTSIDE'));

    // Create valid and corrupted movie JSON
    fs.writeFileSync(
      path.join(dataDir, 'demo-movie.100ls.json'),
      JSON.stringify({
        version: 1,
        movieId: 'demo-movie',
        title: '测试电影',
        titleEn: 'Demo Movie',
        durationMs: 10000,
        totalCues: 0,
        totalScenes: 0,
        generatedAt: '2026-12-11T00:00:00.000Z',
        aiEnriched: false,
        scenes: [],
        cues: [],
      })
    );
    fs.writeFileSync(path.join(dataDir, 'broken-json.100ls.json'), '{not-valid-json');

    app = await buildServer({
      mediaDir,
      dataDir,
      logger: false,
    });
  });

  after(async () => {
    await app.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('GET /health returns capabilities without leaking mediaDir', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json() as Record<string, unknown>;
    assert.equal(body.ok, true);
    assert.equal(typeof body.version, 'string');
    assert.equal('mediaDir' in body, false);
    assert.ok(!JSON.stringify(body).includes(mediaDir));
    const caps = body.capabilities as Record<string, unknown>;
    assert.equal(caps.mediaStreaming, true);
    assert.equal(caps.rangeRequests, true);
    assert.equal(caps.moviesApi, true);
    assert.equal(caps.asyncSliceApi, true);
    assert.equal(typeof caps.ai, 'boolean');
  });

  it('enforces CORS policy for no-Origin, LAN Origin, and public malicious Origin', async () => {
    const noOrigin = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(noOrigin.statusCode, 200);

    const lanOrigin = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://192.168.1.88:8081' },
    });
    assert.equal(lanOrigin.statusCode, 200);
    assert.equal(
      lanOrigin.headers['access-control-allow-origin'],
      'http://192.168.1.88:8081'
    );

    const evilOrigin = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.attacker.com' },
    });
    assert.equal(evilOrigin.headers['access-control-allow-origin'], undefined);
  });

  it('serves whitelisted /media/*.mp4 with HTTP Range 206 support', async () => {
    const full = await app.inject({ method: 'GET', url: '/media/sample.mp4' });
    assert.equal(full.statusCode, 200);
    assert.equal(full.body, '0123456789ABCDEF');

    const partial = await app.inject({
      method: 'GET',
      url: '/media/sample.mp4',
      headers: { range: 'bytes=0-3' },
    });
    assert.equal(partial.statusCode, 206);
    assert.equal(partial.body, '0123');
    assert.match(String(partial.headers['content-range']), /^bytes 0-3\/16$/);
  });

  it('blocks non-whitelisted extensions, dotfiles, directory listing, and traversal on /media/* with 403 MEDIA_FORBIDDEN', async () => {
    const forbiddenUrls = [
      '/media',
      '/media/',
      '/media/secret.srt',
      '/media/.env',
      '/media/%2e%2e%2foutside.mp4',
      '/media/..%5coutside.mp4',
      '/media/sample.mp4%00.txt',
    ];

    for (const url of forbiddenUrls) {
      const res = await app.inject({ method: 'GET', url });
      assert.equal(res.statusCode, 403, `expected 403 for ${url}, got ${res.statusCode}`);
      const body = res.json() as { ok: boolean; code: string };
      assert.equal(body.ok, false);
      assert.equal(body.code, 'MEDIA_FORBIDDEN', `expected MEDIA_FORBIDDEN for ${url}`);
    }

    // Literal and encoded `..` traversal are rejected directly by isAllowedMediaPath and never served via HTTP
    assert.equal(isAllowedMediaPath('../outside.mp4', mediaDir), false);
    assert.equal(isAllowedMediaPath('%2e%2e/outside.mp4', mediaDir), false);
    assert.equal(isAllowedMediaPath('nested/../../outside.mp4', mediaDir), false);
    for (const traversalUrl of ['/media/../outside.mp4', '/media/%2e%2e/outside.mp4']) {
      const res = await app.inject({ method: 'GET', url: traversalUrl });
      assert.ok(
        res.statusCode === 403 || res.statusCode === 404,
        `expected 403/404 for ${traversalUrl}, got ${res.statusCode}`
      );
      assert.ok(!res.body.includes('OUTSIDE'));
    }

    const missing = await app.inject({ method: 'GET', url: '/media/not-here.mp4' });
    assert.equal(missing.statusCode, 404);
  });

  it('validates /api/movies/:movieId (200 valid, 400 invalid ID, 404 missing, 500 corrupted JSON)', async () => {
    const okRes = await app.inject({ method: 'GET', url: '/api/movies/demo-movie' });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.json().movieId, 'demo-movie');

    for (const badId of ['bad.id', 'bad%20id', 'a'.repeat(65)]) {
      const badRes = await app.inject({
        method: 'GET',
        url: `/api/movies/${badId}`,
      });
      assert.equal(badRes.statusCode, 400, `expected 400 for ${badId}`);
      assert.equal(badRes.json().code, 'INVALID_MOVIE_ID');
    }

    const notFound = await app.inject({
      method: 'GET',
      url: '/api/movies/does-not-exist',
    });
    assert.equal(notFound.statusCode, 404);
    assert.equal(notFound.json().code, 'MOVIE_NOT_FOUND');

    const corrupted = await app.inject({
      method: 'GET',
      url: '/api/movies/broken-json',
    });
    assert.equal(corrupted.statusCode, 500);
    assert.equal(corrupted.json().code, 'DATA_CORRUPTED');
    assert.ok(!corrupted.body.includes(dataDir));
  });
});
