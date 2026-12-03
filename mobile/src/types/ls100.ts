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
  version: number;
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

export type SubtitleMode = 'none' | 'zh' | 'en' | 'bilingual';

export interface WeakCueRecord {
  cueId: number;
  sceneId: string;
  sceneTitle: string;
  startMs: number;
  en: string;
  zh?: string;
  peekCount: number;
  updatedAt: number;
}

export interface MediaSourceConfig {
  videoUri?: string;
  videoName?: string;
  audioUri?: string;
  audioName?: string;
  lanVideoUrl?: string;
  lanAudioUrl?: string;
  maskEnabled: boolean;
  maskHeight: number;
}
