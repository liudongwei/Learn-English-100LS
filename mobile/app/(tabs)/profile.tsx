import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius } from '../../src/theme/theme';

/** 我的 scaffold — PRD §2: 统计 + 媒资 / 校准入口（两步）. */
export default function ProfileScreen() {
  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <View testID="profile--root" style={{ padding: space(4) }}>
        <Text style={{ fontSize: textSize('xl') }}>我的</Text>
        <View style={{ marginTop: space(3), padding: space(3), borderRadius: radius('md') }}>
          <Text style={{ fontSize: textSize('sm') }}>统计 + 媒资 / 校准入口（L3 层）</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}
