import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import { semanticColors, space, radius, textSize } from '../theme/theme';
import type { SemanticTier } from '../theme/theme';

export interface ToastProps {
  /** semantic tier drives colors; test-id = toast--{tier}[--code] */
  tier: SemanticTier;
  message: string;
  /** optional API error code, appended to test-id (decision v1: toast--error--401) */
  code?: string;
  testID?: string;
  style?: ViewStyle;
}

/**
 * Transient semantic toast. Colors from semantic tier tokens only.
 * test-id format (decision v1): {component}--{semantic}[--code]
 */
export function Toast(props: ToastProps) {
  const { tier, message, code, testID, style } = props;
  const colors = semanticColors(tier);
  const id = testID ?? ['toast', tier, code].filter(Boolean).join('--');

  return (
    <View
      testID={id}
      style={[
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radius('md'),
          paddingHorizontal: space(4),
          paddingVertical: space(3),
        },
        style,
      ]}>
      <Text style={{ color: colors.fg, fontSize: textSize('md') }}>{message}</Text>
    </View>
  );
}
