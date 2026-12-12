/**
 * 接口用例可执行版（核心组）——打真实 v2 服务端（@developer-ai @ 8490ae7）
 *
 * 锚点：server/src @ 8490ae7（endpoints.md v2 @ 5cc0982 + errors.yaml @ 55f2f36）
 * 零依赖：spawn tsx 起服务 + node 22 全局 fetch；数据层断言对 v1 fixture（tests/fixtures 基准件）。
 *
 * 运行（仓库 mobile/ 目录编译、根目录执行，同 tests/pure 与 tests/client）：
 *   cd mobile && ./node_modules/.bin/tsc ../tests/api/server-cases.test.ts \
 *     --outDir ../.tests-build --module commonjs --target es2020 --skipLibCheck --ignoreConfig --types node
 *   cd .. && node .tests-build/tests/api/server-cases.test.js
 * （自动起 127.0.0.1:3411 的临时服务，跑完即关；不碰 3001 默认口）
 */
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PORT = 3411;
const BASE = `http://127.0.0.1:${PORT}`;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/;

let passed = 0;
let failed = 0;
let deviations = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string) {
  if (cond) passed += 1;
  else {
    failed += 1;
    failures.push(name + (detail ? ` — ${detail}` : ''));
  }
}
function eq<T>(name: string, actual: T, expected: T) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
}
/** 已知偏差（断言现状 + 挂起待裁定，不计失败） */
function deviation(name: string, cond: boolean, detail?: string) {
  if (cond) deviations += 1;
  else {
    failed += 1;
    failures.push(`DEV ${name} — ${detail ?? ''}`);
  }
}

async function main() {
  // ---- 起服务端（server/ 目录，node 直跑 tsx cli；Windows .cmd spawn 不可靠）----
  const tsxCli = path.resolve('server', 'node_modules', 'tsx', 'dist', 'cli.mjs'); // 绝对路径：子进程 cwd=server/，相对路径会双重解析
  const server = spawn(process.execPath, [tsxCli, 'src/server.ts'], {
    cwd: 'server',
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'pipe',
  });
  server.on('error', (e: Error) => {
    console.log(`服务端启动失败：${e.message}（tsx 入口 ${tsxCli}）`);
    process.exitCode = 2;
  });
  let up = false;
  for (let i = 0; i < 60; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      const h = await fetch(`${BASE}/health`);
      if (h.ok) { up = true; break; }
    } catch { /* not up yet */ }
  }
  if (!up) {
    console.log('服务端 30s 未就绪，终止');
    spawnSync('taskkill', ['/f', '/pid', String(server.pid)]);
    process.exitCode = 2;
    return;
  }

  const j = async (p: string, init?: RequestInit) => {
    const r = await fetch(BASE + p, init);
    const body = await r.json();
    return { status: r.status, body };
  };

  // ---- E1 GET /movies（列表 + 进度摘要）----
  {
    const { status, body } = await j('/movies');
    eq('E1-1 200 + data array', [status, Array.isArray(body.data)], [200, true]);
    const m = body.data.find((x: { movieId: string }) => x.movieId === 'notting-hill');
    check('E1-1 notting-hill 在列表', !!m);
    if (m) {
      for (const k of ['title', 'titleEn', 'durationMs', 'totalScenes', 'totalCues', 'progressSummary']) {
        check(`E1-1 字段 ${k} 存在`, m[k] !== undefined);
      }
      eq('E1-1 progressSummary 四字段（数字条/角标数据源）',
        ['lastSceneIndex', 'lastPassNumber', 'completedSceneCount', 'weakCueCount'].every((k) => k in m.progressSummary), true);
    }
  }

  // ---- E2 GET /movies/{id}/content（内容包 = v1 数据形态）----
  let content: any;
  {
    const { status, body } = await j('/movies/notting-hill/content');
    eq('E2-1 200', status, 200);
    content = body.data;
    eq('E2-1 totalScenes=28', content?.totalScenes, 28);
    eq('E2-1 totalCues=1803', content?.totalCues, 1803);
    eq('E2-1 scenes/cues 长度', [content?.scenes?.length, content?.cues?.length], [28, 1803]);
    check('E2-1 generatedAt ISO', ISO_RE.test(content?.generatedAt ?? ''));
    // 场景 cue 索引闭区间不变量（E2-3，与 fixture 同型）
    let inv = true;
    for (const s of content?.scenes ?? []) if (s.cueEndIndex !== s.cueStartIndex + s.cueCount - 1) inv = false;
    check('E2-3 cueEndIndex 闭区间不变量(28 幕)', inv);
  }
  {
    const { status, body } = await j('/movies/does-not-exist/content');
    eq('E2-2 404', status, 404);
    eq('E2-2 code=404', body?.code, 404);
  }

  // ---- M2 v1→v2 场景序号基址映射（v1.index − 1 = v2.index，全 28 幕）----
  {
    const v1 = JSON.parse(readFileSync('mobile/src/data/notting-hill.100ls.json', 'utf8'));
    let ok = true;
    for (let i = 0; i < 28; i += 1) {
      if (v1.scenes[i].index !== content.scenes[i].index + 1) ok = false;
    }
    check('M2 v1.index(1基) − 1 == v2.index(0基) ×28幕', ok);
  }

  // ---- E3 进度读写（幂等 + 422 字段级 + 409 乐观并发）----
  {
    const validBody = {
      sceneIndex: 2, passNumber: 6, stageId: 'shadowing', cueIndex: 10, currentTimeMs: 123000, weakCueIds: [1],
    };
    const w1 = await j('/movies/notting-hill/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, version: 0 }) });
    eq('E3-3 POST 合法 200', w1.status, 200);
    check('E3-3 updatedAt ISO', ISO_RE.test(w1.body.data?.updatedAt ?? ''));
    const g = await j('/movies/notting-hill/progress');
    const entry = g.body.data?.scenes?.[0];
    eq('E3-1 GET 回读 == 写入', [entry?.sceneIndex, entry?.passNumber, entry?.stageId, entry?.cueIndex, entry?.currentTimeMs, entry?.weakCueIds],
      [validBody.sceneIndex, validBody.passNumber, validBody.stageId, validBody.cueIndex, validBody.currentTimeMs, validBody.weakCueIds]);
    // E3-9 幂等全量替换：再写 [2]，回读 == [2]
    const w2 = await j('/movies/notting-hill/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, weakCueIds: [2], version: 1 }) });
    eq('E3-9 全量替换 200', w2.status, 200);
    const g2 = await j('/movies/notting-hill/progress');
    eq('E3-9 回读 weakCueIds=[2]', g2.body.data?.scenes?.[0]?.weakCueIds, [2]);
    // E3-8 409：旧版本再写
    const c = await j('/movies/notting-hill/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, version: 0 }) });
    eq('E3-8 409 状态码', c.status, 409);
    eq('E3-8 code=409', c.body?.code, 409);
    // DEV-2：409 的 currentVersion 挂在 fields（非字段级错误数组形态）——envelope 形态偏差，挂起待裁定
    deviation('DEV-2 409 payload 现状：fields={currentVersion}（envelope 偏差挂起）',
      typeof c.body?.fields?.currentVersion === 'number');
    // 409 后拉取-重试成功
    const latest = await j('/movies/notting-hill/progress');
    const v = latest.body.data?.version ?? 0;
    const w3 = await j('/movies/notting-hill/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, version: v }) });
    eq('E3-8 拉取最新后重试 200', w3.status, 200);
  }
  // 422 字段级四码（E3-4..E3-7）
  {
    const post422 = async (mut: (b: any) => void) => {
      const b: any = { sceneIndex: 2, passNumber: 6, stageId: 'shadowing', cueIndex: 10, currentTimeMs: 0, weakCueIds: [] };
      mut(b);
      const r = await j('/movies/notting-hill/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
      return { status: r.status, code: r.body?.code, field: r.body?.fields?.[0]?.field, fcode: r.body?.fields?.[0]?.code };
    };
    const a = await post422((b) => { b.sceneIndex = 28; });
    eq('E3-4 P0101 sceneIndex 越界', [a.status, a.code, a.field, a.fcode], [422, 422, 'sceneIndex', 'P0101']);
    const b = await post422((x) => { x.passNumber = 0; });
    eq('E3-5 P0102 passNumber 越界', [b.status, b.field, b.fcode], [422, 'passNumber', 'P0102']);
    const c = await post422((x) => { x.stageId = 'bogus'; });
    eq('E3-6 P0103 stageId 非法', [c.status, c.field, c.fcode], [422, 'stageId', 'P0103']);
    const d = await post422((x) => { x.weakCueIds = [999999]; });
    eq('E3-7 W0101 weakCueIds 非法', [d.status, d.field, d.fcode], [422, 'weakCueIds', 'W0101']);
    // DEV-1：未知 movieId POST——endpoints.md 写 404，实现 422+M0101（挂起待裁定）
    const e = await j('/movies/unknown-movie/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sceneIndex: 0, passNumber: 1, stageId: 'blind', cueIndex: 0, currentTimeMs: 0, weakCueIds: [] }) });
    deviation('DEV-1 未知 movieId POST 现状：422+M0101（endpoints.md 写 404，挂起待裁定）',
      e.status === 422 && e.body?.fields?.[0]?.code === 'M0101');
  }

  // ---- E4 GET /media/{id}（直链 + 24h 过期 + Range 206）----
  {
    const { status, body } = await j('/media/notting-hill?kind=audio');
    eq('E4-1 200', status, 200);
    check('E4-1 url 直链', typeof body.data?.url === 'string' && body.data.url.startsWith('/media/notting-hill'));
    check('E4-1 expiresAt ISO 且未来', ISO_RE.test(body.data?.expiresAt ?? '') && new Date(body.data.expiresAt).getTime() > Date.now());
    const r = await fetch(`${BASE}${body.data.url}`, { headers: { Range: 'bytes=0-1023' } });
    eq('E4-2 Range 206', r.status, 206);
    check('E4-2 Content-Range 带总长', (r.headers.get('content-range') ?? '').startsWith('bytes 0-1023/'));
    const nf = await j('/media/does-not-exist');
    eq('E4-4 404', nf.status, 404);
    // 503：需删除媒体文件触发，不在此自动跑（保持 media/ 资产不动）——人工/CI 隔离环境补
  }

  // ---- N 负向确认集（决策 v6 正式必测项，F=否 口径）----
  {
    const nf = await j('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    eq('N1 无鉴权端点（/auth/login 404）', nf.status, 404);
    const m = await j('/movies');
    eq('N2 核心端点无鉴权 200（无 401/403 路径）', m.status, 200);
  }

  // ---- 结果 ----
  console.log(`server-cases（@ 8490ae7）：${passed} 通过 / ${failed} 失败 / ${deviations} 项已知偏差挂起`);
  for (const f of failures) console.log(`  FAIL ${f}`);

  // 清理：关服务 + 复位测试写入的运行时进度数据（data/progress 不入库）
  if (process.platform === 'win32') spawnSync('taskkill', ['/f', '/pid', String(server.pid)]);
  else spawnSync('kill', ['-9', String(server.pid)]);
  spawnSync(process.platform === 'win32' ? 'cmd' : 'sh',
    process.platform === 'win32' ? ['/c', 'rmdir /s /q data\\progress 2>nul'] : ['-c', 'rm -rf data/progress'],
    { cwd: 'server' });
  if (failed > 0) process.exitCode = 1;
}

void main();
