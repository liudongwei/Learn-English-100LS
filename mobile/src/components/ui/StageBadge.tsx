import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StageId } from '../../types/ls100';
import { useTheme } from '../../theme';

export interface StageBadgeProps {
  stageId: StageId;
  label: string;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}

export const StageBadge = React.memo(function StageBadge({
  stageId,
  label,
  size = 'sm',
  style,
}: StageBadgeProps) {
  const theme = useTheme();
  const fg = theme.stage[stageId];
  const surface = theme.stageSurface[stageId];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: surface.bg,
          borderColor: surface.border,
          borderRadius: theme.radius.full,
          paddingVertical: size === 'sm' ? 3 : 4,
          paddingHorizontal: size === 'sm' ? theme.space[2] : 10,
        },
        style,
      ]}
    >
      {stageId === 'mastered' ? (
        <Ionicons name="trophy" size={14} color={fg} />
      ) : null}
      <Text
        style={{
          color: fg,
          fontSize: theme.font.size.xs,
          fontWeight: theme.font.weight.bold,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
});
