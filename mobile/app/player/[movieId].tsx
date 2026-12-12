import React from 'react';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space } from '../../src/theme/theme';

/** 播放页 scaffold — PRD §2: push 全屏，返回恢复原栏目；常用层/chips/对白抽屉/三不变/上下场景（重写自 v1 PlayerScreen）. */
export default function PlayerScreen() {
  return (
    <SafeAreaView style={surfaceStyle('base')} edges={[]}>
      <Text testID="player--root" style={{ padding: space(4), fontSize: textSize('lg') }}>
        播放页 scaffold（全屏 push）——常用层 + chips + 对白抽屉 + 视频/音频切换 + 上下场景
      </Text>
    </SafeAreaView>
  );
}
