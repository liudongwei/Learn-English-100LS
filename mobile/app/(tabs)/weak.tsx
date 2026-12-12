import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius } from '../../src/theme/theme';

/** 薄弱句 scaffold — PRD §2: 独立整页 + 角标 + 按影片隔离. */
export default function WeakScreen() {
  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <View testID="weak--root" style={{ padding: space(4) }}>
        <Text style={{ fontSize: textSize('xl') }}>薄弱句（按影片隔离）</Text>
        <View style={{ marginTop: space(3), padding: space(3), borderRadius: radius('md') }}>
          <Text style={{ fontSize: textSize('sm') }}>整页列表 scaffold（偷看即记，v1 交互精华保留）</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
