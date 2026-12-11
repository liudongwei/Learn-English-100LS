import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { AppTab } from '../types/ls100';
import { useTheme } from '../theme';
import { AppPressable, type IoniconsName } from './ui';

export interface BottomTabBarProps {
  activeTab: AppTab;
  weakCount: number;
  onSelectTab: (tab: AppTab) => void;
}

interface TabDef {
  key: AppTab;
  label: string;
  icon: IoniconsName;
  activeIcon: IoniconsName;
}

const TABS: TabDef[] = [
  {
    key: 'home',
    label: '首页',
    icon: 'home-outline',
    activeIcon: 'home',
  },
  {
    key: 'library',
    label: '影片库',
    icon: 'film-outline',
    activeIcon: 'film',
  },
  {
    key: 'weak',
    label: '薄弱句',
    icon: 'bookmark-outline',
    activeIcon: 'bookmark',
  },
  {
    key: 'mine',
    label: '我的',
    icon: 'person-outline',
    activeIcon: 'person',
  },
];

export function BottomTabBar({
  activeTab,
  weakCount,
  onSelectTab,
}: BottomTabBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const badgeText = weakCount > 99 ? '99+' : String(weakCount);

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.colors.surface.chrome,
          borderTopColor: theme.colors.border.default,
          paddingBottom: Math.max(theme.space[1], insets.bottom),
        },
      ]}
    >
      {TABS.map((tab) => {
        const selected = activeTab === tab.key;
        const color = selected
          ? theme.colors.primary.bg
          : theme.colors.text.secondary;
        const a11yLabel =
          tab.key === 'weak'
            ? `薄弱句，已收录 ${weakCount} 句`
            : tab.label;

        return (
          <AppPressable
            key={tab.key}
            onPress={() => onSelectTab(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={a11yLabel}
            accessibilityState={{ selected }}
            style={styles.tabBtn}
            pressedStyle={{ backgroundColor: theme.colors.overlay.pressLight }}
          >
            <View
              style={[
                styles.indicator,
                {
                  backgroundColor: selected
                    ? theme.colors.primary.bg
                    : 'transparent',
                  borderRadius: theme.radius.full,
                },
              ]}
            />

            <View style={styles.iconWrap}>
              <Ionicons
                name={selected ? tab.activeIcon : tab.icon}
                size={22}
                color={color}
              />
              {tab.key === 'weak' && weakCount > 0 ? (
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: theme.colors.primary.bg,
                      borderRadius: theme.radius.full,
                    },
                  ]}
                >
                  <Text
                    maxFontSizeMultiplier={1.2}
                    style={{
                      color: theme.colors.text.onPrimary,
                      fontSize: 10,
                      fontWeight: theme.font.weight.extrabold,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {badgeText}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text
              style={{
                color,
                fontSize: theme.font.size.xs,
                fontWeight: selected
                  ? theme.font.weight.bold
                  : theme.font.weight.medium,
                marginTop: 2,
              }}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
  },
  tabBtn: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 2,
    paddingBottom: 4,
  },
  indicator: {
    width: 32,
    height: 2,
    marginBottom: 4,
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -14,
    minWidth: 18,
    height: 16,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
