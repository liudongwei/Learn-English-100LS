import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius } from '../../src/theme/theme';

/** 影片库 scaffold — PRD §2: 切换 / 删除 / 导入，来源标注，删除二次确认（文案原文验收点）. */
export default function LibraryScreen() {
  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <View testID="library--root" style={{ padding: space(4) }}>
        <Text style={{ fontSize: textSize('xl') }}>影片库</Text>
        {/* 导入入口（决策 v10：纯本地 AsyncStorage 三步流，L3 层） */}
        <View testID="library--import-entry" style={{ marginTop: space(3), padding: space(3), borderRadius: radius('md') }}>
          <Text>导入影片（媒资来源 → 场景数据 → 预览确认，本地）</Text>
        </View>
        {/* 删除二次确认文案 = 需求 15 原文，验收点，不得改写 */}
        <Text style={{ marginTop: space(3), fontSize: textSize('sm') }}>
          删除会同时删除该影片的进度和薄弱句
        </Text>
      </View>
    </SafeAreaView>
  );
}
