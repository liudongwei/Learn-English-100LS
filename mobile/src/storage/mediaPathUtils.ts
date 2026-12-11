/**
 * 纯 TypeScript 媒体相对路径工具（零原生依赖，可供 Node 22 CI 直接单元测试）。
 *
 * 根治 iOS 7 天 Sideloadly 重签 / App 升级容器 UUID 轮换陷阱：
 * 数据库仅保存形如 `media/{filmId}/video-173...mp4` 的相对路径，
 * 运行时动态拼接当前容器的 `Paths.document.uri`。
 */

export const MEDIA_ROOT_DIR = 'media';

export function sanitizeFilmIdForPath(filmId: string): string {
  const cleaned = filmId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'default-film';
  }
  return cleaned.slice(0, 64);
}

export function getMediaExtension(
  name: string,
  kind: 'video' | 'audio'
): string {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(name);
  if (match) return `.${match[1].toLowerCase()}`;
  return kind === 'video' ? '.mp4' : '.m4a';
}

/**
 * 需要提前转码的容器。
 * - .mov：iPhone 拍摄多为 HEVC / 10-bit HDR，iOS 上偶发解码器不可用。
 * - .mkv：Android Media3 常无 AC-3 / DTS 解码器，iOS AVFoundation 不支持 MKV。
 */
export function isTranscodingRecommended(name?: string): boolean {
  return /\.(mov|mkv|mka|webm|avi|ts|flv|wmv)$/i.test(name ?? '');
}

/**
 * 构建带版本时间戳的相对路径，防止同名覆写导致 expo-video / expo-audio
 * 依赖比较键不变而不重载新文件。
 */
export function buildRelativeMediaPath(
  filmId: string,
  kind: 'video' | 'audio',
  nameOrExt: string,
  timestamp: number = Date.now()
): string {
  const safeFilmId = sanitizeFilmIdForPath(filmId);
  const ext = nameOrExt.startsWith('.')
    ? nameOrExt.toLowerCase()
    : getMediaExtension(nameOrExt, kind);
  const ts = Math.max(0, Math.floor(timestamp));
  return `${MEDIA_ROOT_DIR}/${safeFilmId}/${kind}-${ts}${ext}`;
}

export function isValidRelativeMediaPath(
  relPath?: string | null
): relPath is string {
  if (!relPath || typeof relPath !== 'string') return false;
  if (relPath.startsWith('/') || relPath.includes('\\')) return false;
  if (/^[a-zA-Z]+:/.test(relPath)) return false;
  const parts = relPath.split('/');
  if (parts.length < 2 || parts[0] !== MEDIA_ROOT_DIR) return false;
  return parts.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/**
 * 将当前 App 容器的 document 根 URI 与相对路径拼接为完整 file:// URI。
 * 无论 iOS 容器 UUID 如何轮换，只要 Documents/media/{filmId}/ 文件仍在即可正常解析。
 */
export function resolveMediaUriFromDocRoot(
  documentDirUri: string,
  relPath?: string | null
): string | undefined {
  if (!documentDirUri || !isValidRelativeMediaPath(relPath)) {
    return undefined;
  }
  const normalizedRoot = documentDirUri.replace(/\/+$/, '');
  return `${normalizedRoot}/${relPath}`;
}

/**
 * 从 v1/Phase 1 存量绝对路径中提取 `media/...` 相对路径，用于跨 UUID 无损迁移。
 * 例如：`file:///var/mobile/Containers/Data/Application/<OLD-UUID>/Documents/media/video.mp4`
 * → `media/video.mp4`
 */
export function extractLegacyRelativeMediaPath(
  legacyUri?: string | null
): string | undefined {
  if (!legacyUri || typeof legacyUri !== 'string') return undefined;
  if (isValidRelativeMediaPath(legacyUri)) return legacyUri;
  try {
    const decoded = decodeURIComponent(legacyUri).replace(/\\/g, '/');
    const marker = `/Documents/${MEDIA_ROOT_DIR}/`;
    const idx = decoded.lastIndexOf(marker);
    if (idx < 0) {
      // Android 常见 files/media/ 结构兼容
      const androidMarker = `/files/${MEDIA_ROOT_DIR}/`;
      const androidIdx = decoded.lastIndexOf(androidMarker);
      if (androidIdx < 0) return undefined;
      const tail = decoded.slice(androidIdx + '/files/'.length);
      return isValidRelativeMediaPath(tail) ? tail : undefined;
    }
    const tail = decoded.slice(idx + '/Documents/'.length);
    return isValidRelativeMediaPath(tail) ? tail : undefined;
  } catch {
    return undefined;
  }
}
