/**
 * 请求层（client.ts）行为回归 — 持久版
 *
 * 背景：@frontend 交付 a6d216a 时跑了 7 场景 node 冒烟"跑完即删"——删除后无人能在
 * 409 重试 / 拦截分流 / 断网 neutral 逻辑变更时抓住回归。本文件把那 7 场景（+ 畸形成功）
 * 落成永久回归，fetch 用 canned Response mock，零新依赖。
 *
 * 基准：mobile/src/api/client.ts + errors.ts @ a_plan a6d216a（断言值全部引用生成产物，不手抄）。
 *
 * ⚠️ S5/S5b 是 `design/component-states.md` §9（0a2487e）的**目标态断言**：
 * 自动恢复成功 = 全程零 alert；重试仍冲突 = surfaced warning 恰好一次。
 * @frontend 的 saveProgress 静默路径改动落地前，这两节**红是预期的**（spec-pending，不算回归），
 * 转绿条件 = @frontend 报 commit 后重跑全绿。
 *
 * 运行（同 tests/pure/，仓库 mobile/ 目录跑 tsc，根目录跑 node）：
 *   cd mobile && ./node_modules/.bin/tsc ../tests/client/api-client.test.ts \
 *     --outDir ../.tests-build --module commonjs --target es2020 --skipLibCheck --ignoreConfig --types node
 *   cd .. && node .tests-build/tests/client/api-client.test.js
 */
import {
  ApiClientError,
  registerApiInterceptors,
  listMovies,
  saveProgress,
  getMediaUrl,
  resolveSemantic,
} from '../../mobile/src/api/client';
import { API_ERROR_SPEC_VERSION, errorTestSuffix } from '../../mobile/src/api/errors';
import type { ProgressWriteBody } from '../../mobile/src/api/types';

let passed = 0;
let failed = 0;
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

interface MockResult {
  status: number;
  body: unknown;
}
/** 排队式 fetch mock：依次返回 canned Response，记录每次请求 URL + method */
const calls: Array<{ url: string; method: string }> = [];
let queue: MockResult[] = [];
function mockFetch(results: MockResult[]) {
  queue = results;
  (globalThis as unknown as { fetch: unknown }).fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET' });
    const next = queue.shift();
    if (!next) throw new Error('fetch mock 队列耗尽（请求次数超出预期）');
    return new Response(JSON.stringify(next.body), { status: next.status });
  };
}
function mockNetworkDown() {
  calls.length = 0;
  (globalThis as unknown as { fetch: unknown }).fetch = async () => {
    throw new TypeError('fetch failed (network down)');
  };
}

async function main() {
// ---- 1. 信封解包：200 + {data} → 返回 data（@frontend 冒烟场景 1）----
{
  calls.length = 0;
  mockFetch([{ status: 200, body: { data: [{ movieId: 'notting-hill', title: '诺丁山' }] } }]);
  const list = await listMovies();
  eq('S1 listMovies.data', list as unknown, [{ movieId: 'notting-hill', title: '诺丁山' }]);
  eq('S1 url+sort默认', calls, [{ url: '/movies?sort=updatedAt', method: 'GET' }]);
}

// ---- 2. 401 集中拦截 → onUnauthorized（冒烟场景 2；401/403 属 optional 码，F=否 删除后本节随清单删）----
{
  calls.length = 0;
  let unauth = 0;
  let forbidden = 0;
  let errors: ApiClientError[] = [];
  registerApiInterceptors({
    onUnauthorized: () => { unauth += 1; },
    onForbidden: () => { forbidden += 1; },
    onError: (e) => { errors.push(e); },
  });
  mockFetch([{ status: 401, body: { code: 401, message: '登录态失效' } }]);
  let thrown: unknown;
  try { void (await listMovies()); } catch (e) { thrown = e; }
  eq('S2 401 → onUnauthorized x1', unauth, 1);
  eq('S2 未误触其他 hook', [forbidden, errors.length], [0, 0]);
  check('S2 抛 ApiClientError', thrown instanceof ApiClientError);
  check('S2 semantic=error', (thrown as ApiClientError).semantic === 'error');
}

// ---- 3. 403 集中拦截 → onForbidden（冒烟场景 3）----
{
  let unauth = 0;
  let forbidden = 0;
  registerApiInterceptors({
    onUnauthorized: () => { unauth += 1; },
    onForbidden: () => { forbidden += 1; },
  });
  mockFetch([{ status: 403, body: { code: 403, message: '无该资源权限' } }]);
  try { void (await getMediaUrl('notting-hill')); } catch { /* routed, expected */ }
  eq('S3 403 → onForbidden x1', [unauth, forbidden], [0, 1]);
}

// ---- 4. 422 字段级 → onError + testSuffix 派生（冒烟场景 4）----
{
  let errors: ApiClientError[] = [];
  registerApiInterceptors({ onError: (e) => errors.push(e) });
  mockFetch([{ status: 422, body: { code: 422, message: '字段级校验失败', fields: [{ field: 'sceneIndex', code: 'P0101', message: 'sceneIndex 越界' }] } }]);
  try {
    void (await saveProgress('notting-hill', { sceneIndex: 999, passNumber: 1, stageId: 'blind', cueIndex: 0, currentTimeMs: 0, weakCueIds: [] } satisfies ProgressWriteBody));
  } catch { /* routed, expected */ }
  eq('S4 onError x1 (422)', errors.length, 1);
  eq('S4 testSuffix 派生', errors[0]?.testSuffix, errorTestSuffix(422, 'sceneIndex'));
  check('S4 semantic=error', errors[0]?.semantic === 'error');
  check('S4 fields 透传', errors[0]?.fields?.[0]?.code === 'P0101');
}

// ---- 5. 409 自动恢复成功 = 静默（组件规格 §9：POST 409 → GET → POST 200 全程零 alert）----
{
  calls.length = 0;
  let errors: ApiClientError[] = [];
  registerApiInterceptors({ onError: (e) => errors.push(e) });
  const body: ProgressWriteBody = { sceneIndex: 2, passNumber: 6, stageId: 'shadowing', cueIndex: 10, currentTimeMs: 123000, weakCueIds: [1] };
  mockFetch([
    { status: 409, body: { code: 409, message: '进度写入冲突' } },
    { status: 200, body: { data: { movieId: 'notting-hill', scenes: [] } } },
    { status: 200, body: { data: { updatedAt: '2026-12-05T14:30:00+08:00' } } },
  ]);
  const updatedAt = await saveProgress('notting-hill', body);
  eq('S5 updatedAt 取重试结果', updatedAt, '2026-12-05T14:30:00+08:00');
  eq('S5 调用序列 POST,GET,POST', calls.map((c) => c.method), ['POST', 'GET', 'POST']);
  eq('S5 自动恢复成功 = 全程零 alert（spec §9，待 @frontend 静默改动转绿）', errors.length, 0);
}

// ---- 5b. 409 surfaced 路径：重试后仍冲突 → warning alert 恰好一次（组件规格 §9）----
{
  calls.length = 0;
  let errors: ApiClientError[] = [];
  registerApiInterceptors({ onError: (e) => errors.push(e) });
  const body: ProgressWriteBody = { sceneIndex: 2, passNumber: 6, stageId: 'shadowing', cueIndex: 10, currentTimeMs: 123000, weakCueIds: [1] };
  mockFetch([
    { status: 409, body: { code: 409, message: '进度写入冲突' } },
    { status: 200, body: { data: { movieId: 'notting-hill', scenes: [] } } },
    { status: 409, body: { code: 409, message: '进度写入冲突' } },
  ]);
  let thrown: unknown;
  try { void (await saveProgress('notting-hill', body)); } catch (e) { thrown = e; }
  check('S5b 重试失败抛 ApiClientError(409)', thrown instanceof ApiClientError && (thrown as ApiClientError).code === 409);
  // UI 侧对应渲染：semantic.warning.* 路径（D 换值后与 primary 同色相但路径不同，断言查路径）+ test-id alert--warning--409
  eq('S5b surfaced warning 恰好一次（spec §9，待 @frontend 改动转绿）', [errors.length, errors[0]?.semantic, errors[0]?.testSuffix], [1, resolveSemantic(409, 409), errorTestSuffix(409)]);
}

// ---- 6. 断网 → neutral 档 + 本地优先（冒烟场景 6）----
{
  let errors: ApiClientError[] = [];
  registerApiInterceptors({ onError: (e) => errors.push(e) });
  mockNetworkDown();
  let thrown: unknown;
  try { void (await listMovies()); } catch (e) { thrown = e; }
  check('S6 断网抛 ApiClientError', thrown instanceof ApiClientError);
  eq('S6 code=0 semantic=neutral', [(thrown as ApiClientError).code, (thrown as ApiClientError).semantic], [0, 'neutral']);
  eq('S6 经 onError 路由', errors.length, 1);
}

// ---- 7. 畸形成功响应（缺 data）→ 报错而非静默（冒烟场景 7）----
{
  let errors: ApiClientError[] = [];
  registerApiInterceptors({ onError: (e) => errors.push(e) });
  mockFetch([{ status: 200, body: { meta: {} } }]);
  let thrown: unknown;
  try { void (await listMovies()); } catch (e) { thrown = e; }
  check('S7 缺 data 抛错', thrown instanceof ApiClientError);
  eq('S7 onError x1', errors.length, 1);
}

// ---- 8. G5 版本钉：本回归引用的常量表版本（与 errors.yaml version 对账走基准表 + CI）----
check('G5 API_ERROR_SPEC_VERSION 已烘焙', typeof API_ERROR_SPEC_VERSION === 'number' && API_ERROR_SPEC_VERSION >= 1);

// ---- 结果 ----
console.log(`api-client 行为回归：${passed} 通过 / ${failed} 失败`);
for (const f of failures) console.log(`  FAIL ${f}`);
if (failed > 0) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
}

void main();
