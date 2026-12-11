import type { DocumentPickerAsset } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import {
  MEDIA_ROOT_DIR,
  buildRelativeMediaPath,
  extractLegacyRelativeMediaPath,
  getMediaExtension,
  isTranscodingRecommended,
  isValidRelativeMediaPath,
  resolveMediaUriFromDocRoot,
  sanitizeFilmIdForPath,
} from './mediaPathUtils';

export {
  buildRelativeMediaPath,
  extractLegacyRelativeMediaPath,
  getMediaExtension,
  isTranscodingRecommended,
  isValidRelativeMediaPath,
  resolveMediaUriFromDocRoot,
  sanitizeFilmIdForPath,
};

const MEDIA_DIRECTORY = new Directory(Paths.document, MEDIA_ROOT_DIR);

export interface PersistedMedia {
  /** 写入 SQLite 的稳定相对路径（不含容器 UUID） */
  relPath: string;
  /** 运行时拼装的当前容器 file:// URI */
  uri: string;
  name: string;
  size: number;
}

function getFilmMediaDirectory(filmId: string): Directory {
  return new Directory(MEDIA_DIRECTORY, sanitizeFilmIdForPath(filmId));
}

function getDocumentRootUri(): string {
  return Paths.document.uri;
}

/**
 * 动态拼装相对路径为当前容器的完整 file:// URI（不校验磁盘存在性）。
 */
export function resolveRelativeMediaUri(
  relPath?: string | null
): string | undefined {
  return resolveMediaUriFromDocRoot(getDocumentRootUri(), relPath);
}

/**
 * 校验相对路径指向的本地媒资是否存在且非空。
 */
export function isRelativeMediaAvailable(relPath?: string | null): boolean {
  const uri = resolveRelativeMediaUri(relPath);
  if (!uri) return false;
  try {
    const file = new File(uri);
    return file.exists && file.size > 0;
  } catch {
    return false;
  }
}

/**
 * 若相对路径文件存在且非空，返回其当前容器绝对 URI，否则返回 undefined。
 */
export function resolveAvailableMediaUri(
  relPath?: string | null
): string | undefined {
  const uri = resolveRelativeMediaUri(relPath);
  if (!uri) return undefined;
  try {
    const file = new File(uri);
    return file.exists && file.size > 0 ? uri : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 安全删除单个由本应用管理的相对路径媒资文件。
 */
export function removeRelativeMedia(relPath?: string | null): void {
  const uri = resolveRelativeMediaUri(relPath);
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // 清理失败不阻塞主流程
  }
}

/**
 * 删除影片时联动清理 `Documents/media/{filmId}/` 整目录，避免孤儿大文件残留。
 */
export function removeFilmMediaDirectory(filmId: string): void {
  try {
    const dir = getFilmMediaDirectory(filmId);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // 清理失败不阻塞删片事务
  }
}

/**
 * 清空整个 `Documents/media/` 目录（清空影片库时调用）。
 */
export function removeAllPersistedMedia(): void {
  try {
    if (MEDIA_DIRECTORY.exists) {
      MEDIA_DIRECTORY.delete();
    }
  } catch {
    // ignore
  }
}

/**
 * 导入本地音视频至 `Documents/media/{filmId}/{kind}-{ts}.{ext}`，
 * 并在拷贝完成后自动清理 DocumentPicker 产生的 cache 临时副本。
 */
export async function persistPickedMediaForFilm(
  asset: DocumentPickerAsset,
  filmId: string,
  kind: 'video' | 'audio',
  previousRelPath?: string | null
): Promise<PersistedMedia> {
  const name = asset.name || asset.uri.split('/').pop() || kind;
  const relPath = buildRelativeMediaPath(filmId, kind, name);

  if (!MEDIA_DIRECTORY.exists) {
    MEDIA_DIRECTORY.create();
  }
  const filmDir = getFilmMediaDirectory(filmId);
  if (!filmDir.exists) {
    filmDir.create();
  }

  const source = new File(asset.uri);
  if (!source.exists || source.size === 0) {
    throw new Error('刚选择的文件已不可读，请重新从「文件」里选择一次');
  }

  const targetUri = resolveRelativeMediaUri(relPath);
  if (!targetUri) {
    throw new Error('无法生成有效的本地媒资路径');
  }
  const destination = new File(targetUri);

  try {
    if (destination.exists) destination.delete();
    await source.copy(destination);

    if (!destination.exists || destination.size === 0) {
      throw new Error('文件复制失败（0 字节），请检查设备剩余空间后重试');
    }

    // 清理同一影片下该类型的上一版本文件（换新时间戳路径后释放旧文件空间）
    if (previousRelPath && previousRelPath !== relPath) {
      removeRelativeMedia(previousRelPath);
    }

    return {
      relPath,
      uri: destination.uri,
      name,
      size: destination.size,
    };
  } finally {
    // 清理 DocumentPicker (copyToCacheDirectory: true) 留下的临时缓存副本，避免双倍磁盘占用
    try {
      const cacheRoot = decodeURIComponent(Paths.cache.uri).replace(/\/+$/, '');
      const srcDecoded = decodeURIComponent(asset.uri);
      if (srcDecoded.startsWith(`${cacheRoot}/`) && source.exists) {
        source.delete();
      }
    } catch {
      // ignore cache cleanup error
    }
  }
}

/**
 * v1 → v2 迁移专用：将历史绝对路径（可能带旧 iOS 容器 UUID）迁移至
 * `Documents/media/{filmId}/{kind}-{ts}.{ext}` 并返回稳定相对路径。
 */
export async function migrateLegacyMediaFile(
  legacyUri: string | undefined,
  filmId: string,
  kind: 'video' | 'audio'
): Promise<string | undefined> {
  if (!legacyUri) return undefined;

  // 若本身已是合法相对路径且已位于目标影片目录，直接校验返回
  if (isValidRelativeMediaPath(legacyUri)) {
    return isRelativeMediaAvailable(legacyUri) ? legacyUri : undefined;
  }

  const extractedRel = extractLegacyRelativeMediaPath(legacyUri);
  if (!extractedRel) return undefined;

  const currentSourceUri = resolveRelativeMediaUri(extractedRel);
  if (!currentSourceUri) return undefined;

  try {
    const source = new File(currentSourceUri);
    if (!source.exists || source.size === 0) return undefined;

    const safeFilmId = sanitizeFilmIdForPath(filmId);
    // 已在目标影片目录下则直接复用相对路径
    if (extractedRel.startsWith(`${MEDIA_ROOT_DIR}/${safeFilmId}/`)) {
      return extractedRel;
    }

    if (!MEDIA_DIRECTORY.exists) {
      MEDIA_DIRECTORY.create();
    }
    const filmDir = getFilmMediaDirectory(filmId);
    if (!filmDir.exists) {
      filmDir.create();
    }

    const ext = getMediaExtension(extractedRel, kind);
    const nextRelPath = buildRelativeMediaPath(filmId, kind, ext);
    const nextUri = resolveRelativeMediaUri(nextRelPath);
    if (!nextUri) return undefined;

    const dest = new File(nextUri);
    if (dest.exists) dest.delete();
    await source.move(dest);
    return dest.exists && dest.size > 0 ? nextRelPath : undefined;
  } catch {
    return undefined;
  }
}

/** 兼容旧调用方 */
export function isPersistedMediaUri(uri?: string): uri is string {
  if (!uri || !/^file:/i.test(uri)) return false;
  try {
    const root = decodeURIComponent(MEDIA_DIRECTORY.uri).replace(/\/+$/, '');
    return decodeURIComponent(uri).startsWith(`${root}/`);
  } catch {
    return false;
  }
}

export function isLocalMediaAvailable(uri?: string): boolean {
  if (!uri) return false;
  if (isValidRelativeMediaPath(uri)) return isRelativeMediaAvailable(uri);
  if (!/^file:/i.test(uri)) return true;
  if (!isPersistedMediaUri(uri)) return false;
  try {
    const file = new File(uri);
    return file.exists && file.size > 0;
  } catch {
    return false;
  }
}

export function removePersistedMedia(uri?: string): void {
  if (!uri) return;
  if (isValidRelativeMediaPath(uri)) {
    removeRelativeMedia(uri);
    return;
  }
  if (!isPersistedMediaUri(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // ignore
  }
}
