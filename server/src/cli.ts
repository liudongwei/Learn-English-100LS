import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { mergeChineseCues, parseSrt } from './srtParser.js';
import { enrichScenesWithAi, splitIntoScenes } from './sceneSplitter.js';
import type { Movie100LSData } from './types.js';

dotenv.config();

interface CliArgs {
  input: string;
  zhInput?: string;
  output: string;
  mirrorToMobile: boolean;
  movieId: string;
  title: string;
  titleEn: string;
  targetScenes: number;
  useAi: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const getFlag = (name: string): string | undefined => {
    const idx = argv.indexOf(name);
    return idx !== -1 && idx + 1 < argv.length ? argv[idx + 1] : undefined;
  };

  return {
    input:
      getFlag('--input') ??
      'd:\\度盘极空间高速目录\\诺丁山\\Notting.Hill.1999.1080p.BluRay.H264.AAC-RARBG.简体&英文.srt',
    zhInput: getFlag('--zh'),
    output:
      getFlag('--output') ??
      path.resolve(process.cwd(), 'data', 'notting-hill.100ls.json'),
    mirrorToMobile: !argv.includes('--no-mirror'),
    movieId: getFlag('--id') ?? 'notting-hill-1999',
    title: getFlag('--title') ?? '诺丁山',
    titleEn: getFlag('--title-en') ?? 'Notting Hill (1999)',
    targetScenes: Number(getFlag('--scenes') ?? '25'),
    useAi: argv.includes('--ai'),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(args.input)) {
    console.error(`Input SRT not found: ${args.input}`);
    process.exit(1);
  }

  const rawSrt = fs.readFileSync(args.input, 'utf-8');
  let cues = parseSrt(rawSrt);

  if (args.zhInput && fs.existsSync(args.zhInput)) {
    const zhSrt = fs.readFileSync(args.zhInput, 'utf-8');
    cues = mergeChineseCues(cues, parseSrt(zhSrt));
  }

  let scenes = splitIntoScenes(cues, { targetScenes: args.targetScenes });
  let aiEnriched = false;

  if (args.useAi) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.warn('Warning: --ai passed but OPENAI_API_KEY is missing. Skipping AI enrichment.');
    } else {
      console.log(`Enriching ${scenes.length} scenes via AI...`);
      scenes = await enrichScenesWithAi(scenes, cues, {
        apiKey,
        baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
        model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
      });
      aiEnriched = true;
    }
  }

  const durationMs = cues.length > 0 ? cues[cues.length - 1].endMs : 0;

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
    const mobileDataPath = path.resolve(
      process.cwd(),
      '..',
      'mobile',
      'src',
      'data',
      'notting-hill.100ls.json'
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
  console.error(err);
  process.exit(1);
});
