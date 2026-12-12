import Tabs from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { primaryColor, surfaceStyle } from '../../src/theme/theme';

export default function TabsLayout() {
  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['bottom']}>
      <Tabs screenOptions={{ tabBarActiveTintColor: primaryColor() }}>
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
