import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import { semanticColors, space, radius, textSize } from '../theme/theme';
import type { SemanticTier } from '../theme/theme';

export interface BadgeProps {
  /** semantic tier drives colors; test-id = badge--{tier} */
  tier: SemanticTier;
  label: string;
  testID?: string;
  style?: ViewStyle;
}

/**
 * Semantic badge/pill. Colors from semantic tier tokens only.
 * test-id format (decision v1): {component}--{semantic}
 */
export function Badge(props: BadgeProps) {
  const { tier, label, testID, style } = props;
  const colors = semanticColors(tier);
  const id = testID ?? `badge--${tier}`;

  return (
    <View
      testID={id}
      style={[
        {
          backgroundColor: colors.bg,
          borderRadius: radius('full'),
          paddingHorizontal: space(2),
          paddingVertical: space(1),
        },
        style,
      ]}>
      <Text style={{ color: colors.fg, fontSize: textSize('xs') }}>{label}</Text>
    </View>
  );
}
