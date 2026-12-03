import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import type { MediaSourceConfig } from '../types/ls100';
import {
  isTranscodingRecommended,
  persistPickedMedia,
  removePersistedMedia,
} from '../storage/mediaAssets';

interface MediaSetupModalProps {
  visible: boolean;
  config: MediaSourceConfig;
  onClose: () => void;
  onSaveConfig: (next: MediaSourceConfig) => void;
  onCalibrateAllScenes: (completedWatches: number) => void;
}

export function MediaSetupModal({
  visible,
  config,
  onClose,
  onSaveConfig,
  onCalibrateAllScenes,
}: MediaSetupModalProps) {
  const [lanVideoUrl, setLanVideoUrl] = useState(config.lanVideoUrl ?? '');
  const [lanAudioUrl, setLanAudioUrl] = useState(config.lanAudioUrl ?? '');
  const [calibrateCount, setCalibrateCount] = useState('5');
  const [busy, setBusy] = useState<'video' | 'audio' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importMedia = async (kind: 'video' | 'audio') => {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      // 必须为 true：iOS 的 picker 原始 uri 指向系统临时 Inbox，随时会失效
      const res = await DocumentPicker.getDocumentAsync({
        type:
          kind === 'video'
            ? ['video/mp4', 'video/quicktime', 'video/x-matroska', 'video/*']
            : ['audio/*', 'audio/mp4', 'audio/mpeg'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;

      const stored = await persistPickedMedia(res.assets[0], kind);
      onSaveConfig({
        ...config,
        ...(kind === 'video'
          ? { videoUri: stored.uri, videoName: stored.name }
          : { audioUri: stored.uri, audioName: stored.name }),
      });
      setNotice(
        `${stored.name} 已保存到 App 文档目录 (${(stored.size / 1024 / 1024).toFixed(1)} MB)。` +
          (kind !== 'video'
            ? ''
            : isTranscodingRecommended(stored.name)
              ? '注意：.MOV / .MKV 等容器在 Android 上常出现「有画面没声音」（音轨多为 AC-3 / DTS，手机无解码器），iOS 更完全不支持 MKV。请用 server/scripts/convert-to-ios-mp4.ps1 转成 H.264 + AAC 的 MP4 后重新导入。'
              : '若画面正常但没有声音，多为音轨编码（AC-3 / E-AC-3 / DTS）不受 Android 支持，请转成 H.264 + AAC 的 MP4。')
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const clearMedia = (kind: 'video' | 'audio') => {
    removePersistedMedia(kind === 'video' ? config.videoUri : config.audioUri);
    onSaveConfig({
      ...config,
      ...(kind === 'video'
        ? { videoUri: undefined, videoName: undefined }
        : { audioUri: undefined, audioName: undefined }),
    });
    setNotice(null);
    setError(null);
  };

  const applyUrls = () => {
    onSaveConfig({
      ...config,
      lanVideoUrl: lanVideoUrl.trim() || undefined,
      lanAudioUrl: lanAudioUrl.trim() || undefined,
    });
    onClose();
  };

  const applyCalibration = () => {
    const parsed = Math.max(0, Math.min(100, Number(calibrateCount) || 0));
    onCalibrateAllScenes(parsed);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>媒资导入与初始遍数校准</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color="#9CA3AF" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.sectionTitle}>1. 手机本地文件（无需联网）</Text>
            <Text style={styles.hint}>
              推荐 H.264 + AAC 的 MP4 / M4A。导入后会复制一份到 App 文档目录，
              避免 iOS 清理临时收件箱后第二个场景无法播放。
            </Text>

            <Pressable
              style={styles.pickBtn}
              disabled={busy !== null}
              onPress={() => importMedia('video')}
            >
              <Ionicons name="film-outline" size={20} color="#F59E0B" />
              <View style={styles.pickTextWrap}>
                <Text style={styles.pickLabel}>选择本地电影视频 (.mp4)</Text>
                <Text style={styles.pickSub} numberOfLines={1}>
                  {config.videoName ?? '未选择（可点此从“文件”导入）'}
                </Text>
              </View>
              {busy === 'video' ? <ActivityIndicator color="#F59E0B" /> : null}
            </Pressable>

            <Pressable
              style={styles.pickBtn}
              disabled={busy !== null}
              onPress={() => importMedia('audio')}
            >
              <Ionicons name="headset-outline" size={20} color="#10B981" />
              <View style={styles.pickTextWrap}>
                <Text style={styles.pickLabel}>选择本地纯音频 (.m4a / .mp3)</Text>
                <Text style={styles.pickSub} numberOfLines={1}>
                  {config.audioName ?? '未选择（用于骑车/通勤后台磨耳朵）'}
                </Text>
              </View>
              {busy === 'audio' ? <ActivityIndicator color="#10B981" /> : null}
            </Pressable>

            <View style={styles.clearRow}>
              <Pressable onPress={() => clearMedia('video')} hitSlop={8}>
                <Text style={styles.clearText}>移除本地视频</Text>
              </Pressable>
              <Pressable onPress={() => clearMedia('audio')} hitSlop={8}>
                <Text style={styles.clearText}>移除本地音频</Text>
              </Pressable>
            </View>

            {error ? <Text style={[styles.feedback, styles.feedbackError]}>{error}</Text> : null}
            {notice ? <Text style={styles.feedback}>{notice}</Text> : null}

            <Text style={[styles.sectionTitle, { marginTop: 18 }]}>
              2. 或使用 Windows 局域网 Fastify 服务直连
            </Text>
            <Text style={styles.hint}>
              不占手机空间：启动 server 后填入你电脑局域网 IP 地址。
            </Text>
            <TextInput
              style={styles.input}
              placeholder="视频流地址: http://192.168.1.x:3001/media/notting-hill.mp4"
              placeholderTextColor="#6B7280"
              value={lanVideoUrl}
              onChangeText={setLanVideoUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              style={styles.input}
              placeholder="音频流地址: http://192.168.1.x:3001/media/notting-hill.m4a"
              placeholderTextColor="#6B7280"
              value={lanAudioUrl}
              onChangeText={setLanAudioUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable style={styles.primaryBtn} onPress={applyUrls}>
              <Text style={styles.primaryBtnText}>保存媒资配置</Text>
            </Pressable>

            <Text style={[styles.sectionTitle, { marginTop: 22 }]}>
              3. 校准已完成遍数（接续你之前的进度）
            </Text>
            <Text style={styles.hint}>
              例如《诺丁山》你已看过 5 遍、准备看第 6 遍，可设为 5。
            </Text>
            <View style={styles.calibrateRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                keyboardType="number-pad"
                value={calibrateCount}
                onChangeText={setCalibrateCount}
              />
              <Pressable style={styles.secondaryBtn} onPress={applyCalibration}>
                <Text style={styles.secondaryBtnText}>全部设为已完成</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#131722',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '86%',
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  title: { color: '#F9FAFB', fontSize: 17, fontWeight: '700' },
  body: { padding: 20 },
  sectionTitle: { color: '#E5E7EB', fontSize: 14, fontWeight: '700', marginBottom: 4 },
  hint: { color: '#9CA3AF', fontSize: 12, marginBottom: 10 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#1B2130',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#2A3244',
  },
  pickTextWrap: { flex: 1 },
  pickLabel: { color: '#F3F4F6', fontSize: 14, fontWeight: '600' },
  pickSub: { color: '#9CA3AF', fontSize: 12, marginTop: 2 },
  clearRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 10,
  },
  clearText: { color: '#9CA3AF', fontSize: 12, textDecorationLine: 'underline' },
  feedback: {
    color: '#6EE7B7',
    fontSize: 12,
    lineHeight: 18,
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  feedbackError: {
    color: '#FCA5A5',
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
  input: {
    backgroundColor: '#0E1118',
    borderColor: '#2D3748',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F9FAFB',
    fontSize: 13,
    marginBottom: 10,
  },
  primaryBtn: {
    backgroundColor: '#F59E0B',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: '#111827', fontWeight: '700', fontSize: 14 },
  calibrateRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  secondaryBtn: {
    backgroundColor: '#10B981',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  secondaryBtnText: { color: '#06281E', fontWeight: '700', fontSize: 13 },
});
