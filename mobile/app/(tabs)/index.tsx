import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { surfaceStyle, textSize, space, radius, stageColor } from '../../src/theme/theme';
import { getStageDescription } from '../../src/utils/ls100Rules';
import type { StageId } from '../../src/theme/theme';

/** 首页 scaffold — PRD §2 L1: 继续学习 → 断点行 → 数字条四态 → 场景信息行 → 薄弱句入口. */
export default function HomeScreen() {
  // Stage demo anchor: derive stage from a placeholder next-watch until progress store lands.
  const stage = getStageDescription(2);

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <View testID="home--root" style={{ padding: space(4) }}>
        {/* 继续学习 */}
        <View
          testID="home--continue-card"
          style={{
            backgroundColor: surfaceStyle('raised').backgroundColor,
            borderRadius: radius('md'),
            padding: space(4),
          }}>
          <Text style={{ color: stageColor(stage.stageId as StageId), fontSize: textSize('lg') }}>
            继续学习 · {stage.badge}
          </Text>
          <Text>{stage.rule}</Text>
        </View>

        {/* 断点行（需求 4：本遍位置 vs 已刷遍数分开展示） */}
        <View testID="home--breakpoint-row" style={{ marginTop: space(3) }}>
          <Text>断点：本遍位置 场景 3 · 已刷遍数 2</Text>
        </View>

        {/* 薄弱句入口 */}
        <View testID="home--weak-entry" style={{ marginTop: space(3), padding: space(3), borderRadius: radius('md') }}>
          <Text>薄弱句入口（角标同源同格式）</Text>
        </View>

        <Text style={{ marginTop: space(4) }} onPress={() => router.push('/player/notting-hill')}>
          （demo）进入播放页
        </Text>
      </View>
    </SafeAreaView>
  );
}
