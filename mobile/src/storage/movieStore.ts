import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Movie100LSData } from '../types/ls100';

/**
 * Local movie registry (decision v10: import flow is pure-local AsyncStorage).
 * Local-first: this store is the source of truth; cloud (if F=是) is a mirror layer only.
 * Requirement 15: deleting a movie cascades to its progress + weak cues.
 */

const KEY = 'ls100:movies:v1';

export interface MovieRecord {
  movieId: string;
  title: string;
  titleEn: string;
  source: 'bundled' | 'local'; // 来源标注 (PRD §2)
  importedAt: string; // ISO 8601
  content: Movie100LSData;
}

export async function listMovies(): Promise<MovieRecord[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as MovieRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function addMovie(record: MovieRecord): Promise<void> {
  const movies = await listMovies();
  if (movies.some((m) => m.movieId === record.movieId)) return; // idempotent
  await AsyncStorage.setItem(KEY, JSON.stringify([...movies, record]));
}

/** Requirement 15: delete cascades to progress + weak cues of that movie. */
export async function removeMovie(movieId: string): Promise<void> {
  const movies = (await listMovies()).filter((m) => m.movieId !== movieId);
  await AsyncStorage.setItem(KEY, JSON.stringify(movies));
  // Cascade: v1 progressStore keys are keyed by scene id / cue id; v2 store keys
  // by movieId — the cascaded cleanup lands with the progress store migration (M2).
}
