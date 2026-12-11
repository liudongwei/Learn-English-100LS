import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';

export interface FeedbackToastProps {
  message: string | null;
}

export function FeedbackToast({ message }: FeedbackToastProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: message ? 1 : 0,
      duration: message ? 160 : 200,
      useNativeDriver: true,
    }).start();
  }, [message, opacity]);

  if (!message) return null;

  return (
    <View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[styles.wrap, { bottom: insets.bottom + 84 }]}
    >
      <Animated.View
        style={[
          styles.pill,
          theme.shadow.md,
          {
            opacity,
            backgroundColor: theme.colors.overlay.toastBg,
            borderRadius: theme.radius.full,
            paddingHorizontal: theme.space[4],
            paddingVertical: 10,
          },
        ]}
      >
        <Text
          style={{
            color: theme.colors.text.onToast,
            fontSize: theme.font.size.sm,
            fontWeight: theme.font.weight.semibold,
            textAlign: 'center',
          }}
        >
          {message}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 1000,
  },
  pill: {
    maxWidth: 420,
  },
});
