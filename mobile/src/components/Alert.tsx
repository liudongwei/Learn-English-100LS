import React from 'react';
import { Text, View, type ViewStyle } from 'react-native';
import { semanticColors, space, radius, textSize } from '../theme/theme';
import type { SemanticTier } from '../theme/theme';

export interface AlertProps {
  /** semantic tier drives colors; test-id = alert--{tier}[--code][--field-xxx] */
  tier: SemanticTier;
  message: string;
  /** optional API error code, appended to test-id (decision v1: alert--error--401) */
  code?: string;
  /** optional 422 field name, appended as --field-{field} */
  field?: string;
  testID?: string;
  style?: ViewStyle;
}

/**
 * Semantic alert. Colors come from the semantic tier tokens only — no hardcoded values.
 * test-id format (decision v1): {component}--{semantic}[--code|--field-xxx]
 */
export function Alert(props: AlertProps) {
  const { tier, message, code, field, testID, style } = props;
  const colors = semanticColors(tier);
  const id =
    testID ??
    ['alert', tier, code, field ? `field-${field}` : undefined].filter(Boolean).join('--');

  return (
    <View
      testID={id}
      style={[
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radius('md'),
          paddingHorizontal: space(3),
          paddingVertical: space(2),
        },
        style,
      ]}>
      <Text style={{ color: colors.fg, fontSize: textSize('sm') }}>{message}</Text>
    </View>
  );
}
