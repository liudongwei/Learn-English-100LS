import { Platform } from 'react-native';
import { setAudioModeAsync, type AudioMode } from 'expo-audio';

/**
 * iOS 上 expo-audio 的原生 AudioModule 在 App 进入后台时会执行：
 *
 *   OnAppEntersBackground {
 *     if !shouldPlayInBackground { pauseAllPlayers() }
 *   }
 *
 * 也就是说 `shouldPlayInBackground` 没设置成功，锁屏/切后台就会被主动暂停，
 * 表现为「声音直接消失」。这个标志必须在任何播放之前、App 启动最早时机设置，
 * 而且不能把失败静默吞掉。
 *
 * Android 同样需要 `shouldPlayInBackground: true`（expo-audio 的
 * OnActivityEntersBackground 里有一样的 pauseAllPlayers 逻辑），后台播放的
 * 原生能力则由 config plugin 注入的 mediaPlayback 前台服务保证。
 *
 * 两个平台的 interruptionMode 必须分开：
 *  - iOS 用 doNotMix，避免被其他 App 的音频打断（已验证可用）。
 *  - Android 必须用 mixWithOthers。expo-audio 在 Android 上把 doNotMix 映射成
 *    AUDIOFOCUS_GAIN_TRANSIENT，会跟 expo-video 的 ExoPlayer 抢音频焦点；
 *    AudioFocusManager 收到 LOSS_TRANSIENT 会暂停对方，收到
 *    LOSS_TRANSIENT_CAN_DUCK 会 `volume /= 2` 逐次压低音量，反复几次就接近静音。
 *    mixWithOthers 在 Android 上等于「不请求音频焦点」，两个播放器互不干扰。
 */
const IOS_AUDIO_MODE: AudioMode = {
  playsInSilentMode: true,
  shouldPlayInBackground: true,
  interruptionMode: 'doNotMix',
  allowsRecording: false,
  shouldRouteThroughEarpiece: false,
};

const ANDROID_AUDIO_MODE: AudioMode = {
  playsInSilentMode: true,
  shouldPlayInBackground: true,
  interruptionMode: 'mixWithOthers',
  allowsRecording: false,
  shouldRouteThroughEarpiece: false,
};

export const BACKGROUND_AUDIO_MODE: AudioMode =
  Platform.OS === 'android' ? ANDROID_AUDIO_MODE : IOS_AUDIO_MODE;

export async function enableBackgroundAudio(): Promise<void> {
  await setAudioModeAsync(BACKGROUND_AUDIO_MODE);
}

export type BackgroundAudioState = 'pending' | 'ready' | 'error';
