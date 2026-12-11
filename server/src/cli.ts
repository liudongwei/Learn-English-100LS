import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { mergeChineseCues, parseSrt } from './srtParser.js';
import { enrichScenesWithAi, splitIntoScenes } from './sceneSplitter.js';
import type { Movie100LSData } from './types.js';

const SERVER_ROOT = path.resolve(import.meta.dirname, '..');
dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

interface CliArgs {
  help: boolean;
  input?: string;
  zhInput?: string;
  output: string;
  mirrorToMobile: boolean;
  movieId: string;
  title: string;
  titleEn: string;
  targetScenes: number;
  useAi: boolean;
}

const USAGE = `Usage: npm run split -- --input <path-to-srt> [options]

Options:
  --input <path>      Primary English or bilingual SRT file (required unless default exists)
  --zh <path>         Optional separate Chinese SRT file to merge by timestamp
  --output <path>     Output JSON file (default: server/data/<id>.100ls.json)
  --id <slug>         Movie identifier slug (default: derived from input filename)
  --title <text>      Display title (default: movie id)
  --title-en <text>   English display title (default: same as --title)
  --scenes <number>   Target scene count, integer 1-200 (default: 25)
  --ai                Enrich scenes via OpenAI-compatible API (requires OPENAI_API_KEY)
  --mirror            Also write compact JSON to mobile/src/data/<output-basename> (default: off)
  --no-mirror         Explicitly disable mirroring to mobile/src/data/
  -h, --help          Show this help message
`;

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'movie';
}

function readSubtitleFile(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  let text: string;

  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    text = buf.subarray(2).toString('utf16le');
  } else if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // Convert UTF-16 BE to LE
    const swapped = Buffer.alloc(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    text = swapped.toString('utf16le');
  } else {
    text = buf.toString('utf-8');
  }

  if (text.includes('\uFFFD')) {
    console.warn(
      `Warning: "${filePath}" contains replacement characters (U+FFFD). If the file is GBK/GB18030 encoded, convert it to UTF-8 first.`
    );
  }
  return text;
}

function getFlagValue(argv: string[], name: string): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === name) {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error(`Flag "${name}" requires a value.`);
      }
      return next;
    }
    if (arg.startsWith(`${name}=`)) {
      const val = arg.slice(name.length + 1);
      if (!val) {
        throw new Error(`Flag "${name}" requires a non-empty value.`);
      }
      return val;
    }
  }
  return undefined;
}

function parseArgs(argv: string[]): CliArgs {
  if (argv.includes('--help') || argv.includes('-h')) {
    return {
      help: true,
      output: '',
      mirrorToMobile: false,
      movieId: '',
      title: '',
      titleEn: '',
      targetScenes: 25,
      useAi: false,
    };
  }

  const rawInput = getFlagValue(argv, '--input');
  const resolvedInput = rawInput
    ? path.resolve(process.cwd(), rawInput)
    : undefined;
  const rawZh = getFlagValue(argv, '--zh');
  const resolvedZh = rawZh ? path.resolve(process.cwd(), rawZh) : undefined;

  const derivedSlug = resolvedInput
    ? sanitizeSlug(path.basename(resolvedInput, path.extname(resolvedInput)))
    : 'notting-hill';
  const movieId = getFlagValue(argv, '--id') ?? derivedSlug;

  const rawOutput = getFlagValue(argv, '--output');
  const output = rawOutput
    ? path.resolve(process.cwd(), rawOutput)
    : path.join(SERVER_ROOT, 'data', `${sanitizeSlug(movieId)}.100ls.json`);

  const title = getFlagValue(argv, '--title') ?? movieId;
  const titleEn = getFlagValue(argv, '--title-en') ?? title;

  const rawScenes = getFlagValue(argv, '--scenes');
  const targetScenes = rawScenes !== undefined ? Number(rawScenes) : 25;
  if (!Number.isInteger(targetScenes) || targetScenes < 1 || targetScenes > 200) {
    throw new Error(
      `Invalid --scenes value "${rawScenes}". Expected an integer between 1 and 200.`
    );
  }

  const mirrorToMobile =
    argv.includes('--mirror') && !argv.includes('--no-mirror');

  return {
    help: false,
    input: resolvedInput,
    zhInput: resolvedZh,
    output,
    mirrorToMobile,
    movieId,
    title,
    titleEn,
    targetScenes,
    useAi: argv.includes('--ai'),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(USAGE);
    return;
  }

  const inputPath =
    args.input ??
    path.join(SERVER_ROOT, 'media', 'subtitles', `${sanitizeSlug(args.movieId)}.en.srt`);

  if (!fs.existsSync(inputPath)) {
    console.error(`Input SRT not found: ${inputPath}\n`);
    console.error(USAGE);
    process.exit(1);
  }

  if (args.zhInput && !fs.existsSync(args.zhInput)) {
    console.error(`Chinese SRT specified by --zh not found: ${args.zhInput}`);
    process.exit(1);
  }

  const rawSrt = readSubtitleFile(inputPath);
  let cues = parseSrt(rawSrt);

  if (args.zhInput) {
    const zhSrt = readSubtitleFile(args.zhInput);
    cues = mergeChineseCues(cues, parseSrt(zhSrt, { allowChineseOnly: true }));
  }

  if (cues.length === 0) {
    console.error('No valid English/bilingual cues could be parsed from the input SRT.');
    process.exit(1);
  }

  let scenes = splitIntoScenes(cues, { targetScenes: args.targetScenes });
  let aiEnriched = false;

  if (args.useAi) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      console.warn(
        'Warning: --ai passed but OPENAI_API_KEY is missing. Skipping AI enrichment.'
      );
    } else {
      console.log(`Enriching ${scenes.length} scenes via AI...`);
      const before = scenes;
      scenes = await enrichScenesWithAi(scenes, cues, {
        apiKey,
        baseUrl:
          process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1',
        model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
        movieTitle: args.title,
        movieTitleEn: args.titleEn,
      });
      aiEnriched = scenes.some(
        (scene, idx) =>
          scene.keyExpressions.length > 0 || scene.title !== before[idx]?.title
      );
    }
  }

  const durationMs = cues[cues.length - 1].endMs;

  const result: Movie100LSData = {
    version: 1,
    movieId: args.movieId,
    title: args.title,
    titleEn: args.titleEn,
    durationMs,
    totalCues: cues.length,
    totalScenes: scenes.length,
    generatedAt: new Date().toISOString(),
    aiEnriched,
    scenes,
    cues,
  };

  fs.mkdirSync(path.dirname(args.output), { recursive: true });
  fs.writeFileSync(args.output, JSON.stringify(result, null, 2), 'utf-8');

  if (args.mirrorToMobile) {
    const outputFileName = path.basename(args.output);
    const mobileDataPath = path.resolve(
      SERVER_ROOT,
      '..',
      'mobile',
      'src',
      'data',
      outputFileName
    );
    fs.mkdirSync(path.dirname(mobileDataPath), { recursive: true });
    fs.writeFileSync(mobileDataPath, JSON.stringify(result), 'utf-8');
    console.log(`Mirrored compact data to: ${mobileDataPath}`);
  }

  console.log(
    `Done! Parsed ${cues.length} cues -> ${scenes.length} scenes (duration: ${Math.round(durationMs / 60000)} min).`
  );
  console.log(`Output: ${args.output}`);
  for (const s of scenes.slice(0, 8)) {
    console.log(
      `  [${s.index}] ${s.title} | ${s.durationSec}s | ${s.cueCount} lines | ${s.summary}`
    );
  }
  if (scenes.length > 8) {
    console.log(`  ... and ${scenes.length - 8} more scenes`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
