import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius, interaction, semanticColors } from '../theme/theme';
import { addMovie, type MovieRecord } from '../storage/movieStore';
import sampleContent from '../data/notting-hill.100ls.json';
import type { Movie100LSData } from '../types/ls100';

/**
 * 导入三步流（PRD §2 L3，需求 11/14；决策 v10：纯本地 AsyncStorage，onboarding 第一路径）。
 * G7 test-id: layout `library--import-flow`；组件层 `import-flow--{step}` + `import-flow--{step}-{part}`。
 */
export function ImportFlow(props: { open: boolean; onClose: () => void; onImported: (m: MovieRecord) => void }) {
  const [step, setStep] = useState(1);
  const [mediaUri, setMediaUri] = useState<string | null>(null);
  const [mediaName, setMediaName] = useState<string | null>(null);
  const [content, setContent] = useState<Movie100LSData | null>(null);
  const [busy, setBusy] = useState(false);

  const pickMedia = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'video/*', copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return;
    setMediaUri(res.assets[0].uri);
    setMediaName(res.assets[0].name);
    setStep(2);
  };

  const pickContent = () => {
    // v2 local import: scene data from bundled content (SRT split pipeline is server-side CLI;
    // local import accepts a full .100ls.json — sample bundled for this build).
    setContent(sampleContent as Movie100LSData);
    setStep(3);
  };

  const confirm = async () => {
    if (!content || !mediaUri) return;
    setBusy(true);
    const record: MovieRecord = {
      movieId: `local-${Date.now()}`,
      title: content.title,
      titleEn: content.titleEn,
      source: 'local',
      importedAt: new Date().toISOString(),
      content,
    };
    await addMovie(record);
    setBusy(false);
    props.onImported(record);
    props.onClose();
  };

  return (
    <Modal visible={props.open} animationType="slide" onRequestClose={props.onClose}>
      <SafeAreaView style={surfaceStyle('overlay')} edges={['bottom']}>
        <View testID="library--import-flow" style={{ padding: space(4) }}>
          <Text style={{ fontSize: textSize('lg') }}>导入影片 · 第 {step} 步 / 共 3 步</Text>

          {step === 1 && (
            <View testID="import-flow--step1" style={cardStyle()}>
              <Text style={{ fontSize: textSize('sm') }}>媒资来源</Text>
              <Text style={{ fontSize: textSize('xs'), marginTop: space(1) }}>
                {mediaName ? `已选择：${mediaName}` : '选择视频文件（本地）'}
              </Text>
              <Pressable
                testID="import-flow--step1-pick"
                style={buttonStyle()}
                onPress={pickMedia}>
                <Text style={{ fontSize: textSize('md') }}>选择文件</Text>
              </Pressable>
            </View>
          )}

          {step === 2 && (
            <View testID="import-flow--step2" style={cardStyle()}>
              <Text style={{ fontSize: textSize('sm') }}>场景数据</Text>
              <Text style={{ fontSize: textSize('xs'), marginTop: space(1) }}>
                {content ? `《${content.title}》${content.totalScenes} 幕 / ${content.totalCues} 条字幕` : '选择内容包（.100ls.json）'}
              </Text>
              <Pressable
                testID="import-flow--step2-pick"
                style={buttonStyle()}
                onPress={pickContent}>
                <Text style={{ fontSize: textSize('md') }}>选择内容包</Text>
              </Pressable>
            </View>
          )}

          {step === 3 && (
            <View testID="import-flow--step3" style={cardStyle()}>
              <Text style={{ fontSize: textSize('sm') }}>预览确认</Text>
              <Text style={{ fontSize: textSize('xs'), marginTop: space(1) }}>
                《{content?.title}》({content?.titleEn}) · {content?.totalScenes} 幕 · {mediaName ?? '未知媒体'}
              </Text>
              <Pressable
                testID="import-flow--step3-confirm"
                style={buttonStyle()}
                onPress={confirm}
                disabled={busy}>
                <Text style={{ fontSize: textSize('md') }}>{busy ? '导入中…' : '确认导入'}</Text>
              </Pressable>
            </View>
          )}

          <Pressable testID="import-flow--cancel" onPress={props.onClose}>
            <Text style={{ color: semanticColors('neutral').fg, marginTop: space(3) }}>取消</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const cardStyle = (): import('react-native').ViewStyle => ({
  marginTop: space(3),
  padding: space(3),
  borderRadius: radius('md'),
  backgroundColor: surfaceStyle('raised').backgroundColor,
});

const buttonStyle = (): import('react-native').ViewStyle => ({
  marginTop: space(3),
  paddingVertical: space(2),
  alignItems: 'center',
  borderRadius: radius('md'),
  backgroundColor: surfaceStyle('raised').backgroundColor,
  opacity: interaction.activeOpacity,
});
