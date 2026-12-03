import type { DocumentPickerAsset } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

/**
 * iOS 上 UIDocumentPicker（以及「分享到 Expo Go」）会把文件先放进
 * .../tmp/host.exp.Exponent-Inbox/ 里的临时副本。这个目录会被系统随时清理，
 * 而且 URI 只在本次 picker 会话内可读。一旦 App 重启、切场景重新创建
 * AVPlayerItem，AVURLAsset 就读不到数据，报错：
 *   AVFoundationErrorDomain -11800 / NSOSStatusErrorDomain -17913
 *   AVErrorFailedDependenciesKey = assetProperty_Tracks ...
 *
 * 因此导入时立刻把文件复制进 App 自己的 Documents/media 目录（不会被系统清理），
 * 只把这份稳定副本的 uri 存进 AsyncStorage。
 */
const MEDIA_DIRECTORY = new Directory(Paths.document, 'media');

export interface PersistedMedia {
  uri: string;
  name: string;
  size: number;
}

function getExtension(name: string, kind: 'video' | 'audio'): string {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(name);
  if (match) return `.${match[1].toLowerCase()}`;
  return kind === 'video' ? '.mp4' : '.m4a';
}

/**
 * 需要提前转码的容器。
 * - .mov：iPhone 拍摄多为 HEVC / 10-bit HDR，iOS 上偶发解码器不可用。
 * - .mkv：Android Media3 能读容器，但音轨常是 AC-3 / DTS / TrueHD，
 *   手机没有对应解码器就会「有画面没声音」；iOS 的 AVFoundation 更完全不认 MKV 容器。
 */
export function isTranscodingRecommended(name?: string): boolean {
  return /\.(mov|mkv|mka|webm|avi|ts|flv|wmv)$/i.test(name ?? '');
}

/** 只认我们自己 Documents/media 里的副本；旧版存下来的 Inbox 临时 uri 一律作废。 */
export function isPersistedMediaUri(uri?: string): uri is string {
  if (!uri || !/^file:/i.test(uri)) return false;
  try {
    const root = decodeURIComponent(MEDIA_DIRECTORY.uri).replace(/\/+$/, '');
    return decodeURIComponent(uri).startsWith(`${root}/`);
  } catch {
    return false;
  }
}

/** 启动时校验 AsyncStorage 里的旧 uri 是否还真实存在且非空。 */
export function isLocalMediaAvailable(uri?: string): boolean {
  if (!uri) return false;
  // http/https 等网络流不在此校验范围
  if (!/^file:/i.test(uri)) return true;
  // iOS 的临时收件箱文件即使还在，security scope 也已过期，读出来就是 0 字节/损坏
  if (!isPersistedMediaUri(uri)) return false;
  try {
    const file = new File(uri);
    return file.exists && file.size > 0;
  } catch {
    return false;
  }
}

export function removePersistedMedia(uri?: string): void {
  if (!isPersistedMediaUri(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // 清理失败不影响主流程
  }
}

export async function persistPickedMedia(
  asset: DocumentPickerAsset,
  kind: 'video' | 'audio'
): Promise<PersistedMedia> {
  const name = asset.name || asset.uri.split('/').pop() || kind;
  const extension = getExtension(name, kind);

  if (!MEDIA_DIRECTORY.exists) {
    MEDIA_DIRECTORY.create();
  }

  const source = new File(asset.uri);
  if (!source.exists || source.size === 0) {
    throw new Error('刚选择的文件已不可读，请重新从「文件」里选择一次');
  }

  const destination = new File(MEDIA_DIRECTORY, `${kind}${extension}`);
  if (destination.exists) destination.delete();
  await source.copy(destination);

  if (!destination.exists || destination.size === 0) {
    throw new Error('文件复制失败（0 字节），请重新导入');
  }

  return { uri: destination.uri, name, size: destination.size };
}
