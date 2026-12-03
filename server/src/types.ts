export interface SubtitleCue {
  id: number;
  startMs: number;
  endMs: number;
  en: string;
  zh?: string;
  isLyric: boolean;
}

export interface KeyExpression {
  phrase: string;
  meaning: string;
  workplaceExample: string;
}

export interface MovieScene {
  id: string;
  index: number;
  title: string;
  titleEn: string;
  summary: string;
  startMs: number;
  endMs: number;
  durationSec: number;
  cueStartIndex: number;
  cueEndIndex: number;
  cueCount: number;
  keyExpressions: KeyExpression[];
}

export interface Movie100LSData {
  version: 1;
  movieId: string;
  title: string;
  titleEn: string;
  durationMs: number;
  totalCues: number;
  totalScenes: number;
  generatedAt: string;
  aiEnriched: boolean;
  scenes: MovieScene[];
  cues: SubtitleCue[];
}
