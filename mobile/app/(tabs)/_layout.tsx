import React, { useEffect, useState } from 'react';
import Tabs from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { primaryColor, surfaceStyle } from '../../src/theme/theme';
import { loadProgressStore } from '../../src/storage/progressStoreV2';

export default function TabsLayout() {
  // 需求 16：薄弱句 tab 计数角标，与首页入口同一数据源（progressStoreV2 全量薄弱句）。
  // "不显示 0"原则：count = 0 时不渲染角标。
  const [weakCount, setWeakCount] = useState(0);

  useEffect(() => {
    // async gap before setState (set-state-in-effect rule); mount-only init
    // eslint-disable-next-line react-hooks/exhaustive-deps
    void (async () => {
      try {
        const store = await loadProgressStore();
        setWeakCount(Object.values(store.weakCues).length);
      } catch {
        // badge best-effort; tab navigation unaffected
      }
    })();
  }, []);

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['bottom']}>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: primaryColor(),
          tabBarBadgeStyle: { backgroundColor: primaryColor() },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: '首页',
            tabBarIcon: ({ color }) => <Ionicons name="play-circle" size={22} color={(color ?? primaryColor()) as string} />,
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: '影片库',
            tabBarIcon: ({ color }) => <Ionicons name="film" size={22} color={(color ?? primaryColor()) as string} />,
          }}
        />
        <Tabs.Screen
          name="weak"
          options={{
            title: '薄弱句',
            tabBarBadge: weakCount > 0 ? weakCount : undefined,
            tabBarIcon: ({ color }) => <Ionicons name="alert" size={22} color={(color ?? primaryColor()) as string} />,
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: '我的',
            tabBarIcon: ({ color }) => <Ionicons name="person" size={22} color={(color ?? primaryColor()) as string} />,
          }}
        />
      </Tabs>
    </SafeAreaView>
  );
}
