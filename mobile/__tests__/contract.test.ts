/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Movie100LSData } from '../src/types/ls100';
import { DARK_THEME } from '../src/theme/tokens';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function getByPath(root: Record<string, unknown>, dottedPath: string): unknown {
  let cursor: unknown = root;
  for (const part of dottedPath.split('.')) {
    if (!cursor || typeof cursor !== 'object' || !(part in cursor)) {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

function resolveTokenRef(
  root: Record<string, unknown>,
  value: string,
  depth = 0
): string {
  assert.ok(depth < 10, `circular token reference detected for ${value}`);
  const match = /^\{([^}]+)\}$/.exec(value);
  if (!match) return value;
  const target = getByPath(root, match[1]);
  assert.notEqual(
    target,
    undefined,
    `broken token reference: ${value} (path "${match[1]}" not found)`
  );
  assert.equal(
    typeof target,
    'string',
    `token reference ${value} resolved to non-string`
  );
  if (typeof target !== 'string') {
    throw new Error(`token reference ${value} resolved to non-string`);
  }
  return resolveTokenRef(root, target, depth + 1);
}

describe('Design Tokens v0.3 contract', () => {
  const tokenPath = path.join(
    REPO_ROOT,
    'design',
    'tokens',
    '100ls-design-tokens.json'
  );
  const rawTokens = JSON.parse(fs.readFileSync(tokenPath, 'utf-8')) as Record<
    string,
    unknown
  >;

  it('is valid v0.3 JSON with zero broken {token} references and RN numeric constraints', () => {
    assert.equal(rawTokens.version, '0.3');

    const refErrors: string[] = [];
    const visit = (node: unknown, currentPath: string) => {
      if (typeof node === 'string') {
        const refMatch = /^\{([^}]+)\}$/.exec(node);
        if (refMatch) {
          const target = getByPath(rawTokens, refMatch[1]);
          if (target === undefined) {
            refErrors.push(`${currentPath} -> ${node}`);
          } else {
            resolveTokenRef(rawTokens, node);
          }
        }
        return;
      }
      if (node && typeof node === 'object' && !Array.isArray(node)) {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (k.startsWith('_') || k === '$schema') continue;
          visit(v, currentPath ? `${currentPath}.${k}` : k);
        }
      }
    };
    visit(rawTokens, '');
    assert.deepEqual(refErrors, [], `broken references found: ${refErrors.join(', ')}`);

    const interaction = rawTokens.interaction as Record<string, unknown>;
    assert.equal(typeof interaction.focusRingWidth, 'number');
    assert.equal(typeof interaction.focusRingOffset, 'number');
    assert.equal(interaction.disabledOpacity, 0.5);

    const touchTarget = rawTokens.touchTarget as Record<string, number>;
    assert.ok(touchTarget.min >= 44);
    assert.equal(DARK_THEME.touchTarget.min, touchTarget.min);
  });

  it('keeps DARK_THEME aligned with design/tokens/100ls-design-tokens.json v0.3', () => {
    const colorRoot = rawTokens.color as Record<string, unknown>;
    const semanticDark = colorRoot.semanticDark as Record<
      string,
      Record<string, string>
    >;
    const stageRoot = rawTokens.stage as Record<string, string>;

    assert.equal(
      DARK_THEME.colors.primary.bg,
      resolveTokenRef(rawTokens, semanticDark.primary.bg)
    );
    assert.equal(
      DARK_THEME.colors.primary.fg,
      resolveTokenRef(rawTokens, semanticDark.primary.fg)
    );
    assert.equal(
      DARK_THEME.colors.info.bg,
      resolveTokenRef(rawTokens, semanticDark.info.bg)
    );
    assert.equal(
      DARK_THEME.colors.error.solidBg,
      resolveTokenRef(rawTokens, semanticDark.error.solidBg)
    );
    assert.equal(
      DARK_THEME.colors.surface.canvas,
      resolveTokenRef(rawTokens, semanticDark.surface.canvas)
    );

    const expectedStages = [
      'blind',
      'zhProof',
      'enFocus',
      'shadowing',
      'internalize',
      'mastered',
    ] as const;
    for (const s of expectedStages) {
      assert.equal(
        DARK_THEME.stage[s],
        resolveTokenRef(rawTokens, stageRoot[s]),
        `stage.${s} drifted from design tokens`
      );
    }
  });
});

describe('Cross-end Notting Hill lesson JSON contract', () => {
  const mobileJsonPath = path.join(
    REPO_ROOT,
    'mobile',
    'src',
    'data',
    'notting-hill.100ls.json'
  );
  const serverJsonPath = path.join(
    REPO_ROOT,
    'server',
    'data',
    'notting-hill.100ls.json'
  );

  it('mobile and server JSON files are byte-for-byte identical', () => {
    const mobileBuf = fs.readFileSync(mobileJsonPath);
    const serverBuf = fs.readFileSync(serverJsonPath);
    assert.equal(
      mobileBuf.equals(serverBuf),
      true,
      `mobile (${mobileBuf.length}B) and server (${serverBuf.length}B) JSON differ`
    );
  });

  it('has zero CJK pollution in en, zero missing zh, clean tags, and contiguous scene indices', () => {
    const data = JSON.parse(
      fs.readFileSync(mobileJsonPath, 'utf-8')
    ) as Movie100LSData;

    assert.equal(data.version, 1);
    assert.equal(data.totalCues, data.cues.length);
    assert.equal(data.totalScenes, data.scenes.length);
    assert.ok(data.cues.length > 0);
    assert.ok(data.scenes.length > 0);
    assert.equal(data.durationMs, data.cues[data.cues.length - 1].endMs);

    const cjkRe = /[\u4e00-\u9fff]/;
    const rawTagRe = /\{\\|<\/?[a-zA-Z][^>]*>/;
    const fansubRe = /www\.yyets\.com|仅供交流学习|禁止商用盈利/i;

    for (let i = 0; i < data.cues.length; i++) {
      const cue = data.cues[i];
      assert.equal(cue.id, i + 1, `non-sequential cue id at index ${i}`);
      assert.ok(cue.endMs > cue.startMs, `invalid cue timing at id=${cue.id}`);
      if (i > 0) {
        assert.ok(
          cue.startMs >= data.cues[i - 1].startMs,
          `cues not sorted chronologically at id=${cue.id}`
        );
      }
      assert.ok(cue.en.trim().length > 0, `empty en at id=${cue.id}`);
      assert.equal(
        cjkRe.test(cue.en),
        false,
        `CJK pollution detected in en at id=${cue.id}: "${cue.en}"`
      );
      assert.ok(
        typeof cue.zh === 'string' && cue.zh.trim().length > 0,
        `missing zh at id=${cue.id}`
      );
      const zh = cue.zh ?? '';
      assert.equal(
        rawTagRe.test(cue.en) || rawTagRe.test(zh),
        false,
        `unstripped tag at id=${cue.id}`
      );
      assert.equal(
        fansubRe.test(cue.en) || fansubRe.test(zh),
        false,
        `fansub credit leaked at id=${cue.id}`
      );
      if (!cue.isLyric) {
        assert.equal(
          cue.en.includes('♪') || zh.includes('♪'),
          false,
          `unexpected lyric marker in non-lyric cue id=${cue.id}`
        );
      }
    }

    let expectedStartIdx = 0;
    for (let s = 0; s < data.scenes.length; s++) {
      const scene = data.scenes[s];
      assert.equal(scene.index, s + 1);
      assert.equal(scene.cueStartIndex, expectedStartIdx);
      assert.ok(scene.cueEndIndex >= scene.cueStartIndex);
      assert.ok(scene.cueEndIndex < data.cues.length);
      assert.equal(scene.cueCount, scene.cueEndIndex - scene.cueStartIndex + 1);
      assert.equal(scene.startMs, data.cues[scene.cueStartIndex].startMs);
      assert.equal(scene.endMs, data.cues[scene.cueEndIndex].endMs);
      assert.ok(scene.durationSec >= 1);
      expectedStartIdx = scene.cueEndIndex + 1;
    }
    assert.equal(expectedStartIdx, data.cues.length);
  });
});

describe('Cross-end TypeScript interface contract alignment (QA-M02)', () => {
  const mobileTypesPath = path.join(REPO_ROOT, 'mobile', 'src', 'types', 'ls100.ts');
  const serverTypesPath = path.join(REPO_ROOT, 'server', 'src', 'types.ts');

  function extractInterfaceFields(source: string, interfaceName: string): string[] {
    const match = new RegExp(
      `export\\s+interface\\s+${interfaceName}\\s*\\{([\\s\\S]*?)\\n\\}`,
      'm'
    ).exec(source);
    assert.ok(match, `interface ${interfaceName} not found`);
    return match[1]
      .split(/\r?\n/)
      .map((line) => line.replace(/\/\/.*$/, '').replace(/\/\*[\s\S]*?\*\//g, '').trim())
      .filter((line) => line.length > 0 && !line.startsWith('*'));
  }

  function extractTypeAlias(source: string, typeName: string): string {
    const match = new RegExp(
      `export\\s+type\\s+${typeName}\\s*=\\s*([^;]+);`,
      'm'
    ).exec(source);
    assert.ok(match, `type alias ${typeName} not found`);
    return match[1].replace(/\s+/g, ' ').trim();
  }

  it('keeps all Phase 1–3 shared cross-end interfaces & union types identical between server/src/types.ts and mobile/src/types/ls100.ts', () => {
    const mobileSrc = fs.readFileSync(mobileTypesPath, 'utf-8');
    const serverSrc = fs.readFileSync(serverTypesPath, 'utf-8');

    const sharedInterfaces = [
      'SubtitleCue',
      'KeyExpression',
      'MovieScene',
      'Movie100LSData',
      'MovieSliceSceneV2',
      'MovieSlicePackageV2',
      'HealthCapabilities',
      'HealthResponse',
      'MovieMediaLinks',
      'MovieListItem',
      'MovieListResponse',
      'SliceJobProgress',
      'SliceJobRequest',
      'SliceJobError',
      'SliceJobCreateResponse',
      'SliceJobResponse',
      'SliceJobCancelResponse',
      'ApiErrorResponse',
    ];

    for (const iface of sharedInterfaces) {
      const mobileFields = extractInterfaceFields(mobileSrc, iface);
      const serverFields = extractInterfaceFields(serverSrc, iface);
      assert.deepEqual(
        mobileFields,
        serverFields,
        `interface ${iface} drifted between mobile/src/types/ls100.ts and server/src/types.ts`
      );
    }

    const sharedTypes = ['SliceJobStatus', 'SliceJobStage'];
    for (const typeName of sharedTypes) {
      assert.equal(
        extractTypeAlias(mobileSrc, typeName),
        extractTypeAlias(serverSrc, typeName),
        `type ${typeName} drifted between mobile/src/types/ls100.ts and server/src/types.ts`
      );
    }

    // Explicitly verify Movie100LSData.version is strict literal 1 on both ends
    assert.ok(
      extractInterfaceFields(mobileSrc, 'Movie100LSData').includes('version: 1;')
    );
  });
});
