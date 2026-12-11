import React, { type ComponentProps } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppPressable } from './AppPressable';

export type StatusBannerTone =
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'neutral';

export type IoniconsName = ComponentProps<typeof Ionicons>['name'];

export interface StatusBannerProps {
  tone: StatusBannerTone;
  icon: IoniconsName;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  dismissible?: boolean;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function StatusBanner({
  tone,
  icon,
  message,
  actionLabel,
  onAction,
  dismissible = false,
  onDismiss,
  style,
}: StatusBannerProps) {
  const theme = useTheme();
  const palette = theme.colors[tone];

  const actionBg =
    tone === 'error'
      ? theme.colors.error.solidBg
      : tone === 'success'
        ? theme.colors.success.solidBg
        : tone === 'info'
          ? theme.colors.info.bg
          : theme.colors.primary.bg;

  const actionFg =
    tone === 'error'
      ? theme.colors.error.solidFg
      : tone === 'success'
        ? theme.colors.success.solidFg
        : tone === 'info'
          ? theme.colors.info.fg
          : theme.colors.primary.fg;

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: palette.softBg,
          borderColor: palette.softBorder,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.space[3],
          paddingVertical: theme.space[2],
          gap: theme.space[2],
        },
        style,
      ]}
    >
      <View style={styles.body}>
        <Ionicons
          name={icon}
          size={18}
          color={palette.fg}
          style={styles.icon}
        />
        <Text
          style={{
            color: palette.fg,
            fontSize: theme.font.size.xs,
            lineHeight: 18,
            flex: 1,
          }}
        >
          {message}
        </Text>
      </View>

      {actionLabel && onAction ? (
        <AppPressable
          onPress={onAction}
          accessibilityLabel={actionLabel}
          style={[
            styles.actionBtn,
            {
              backgroundColor: actionBg,
              borderRadius: theme.radius.sm,
              paddingHorizontal: theme.space[3],
            },
          ]}
        >
          <Text
            style={{
              color: actionFg,
              fontSize: theme.font.size.xs,
              fontWeight: theme.font.weight.bold,
            }}
          >
            {actionLabel}
          </Text>
        </AppPressable>
      ) : null}

      {dismissible && onDismiss ? (
        <AppPressable
          onPress={onDismiss}
          accessibilityLabel="关闭提示"
          style={styles.dismissBtn}
        >
          <Ionicons name="close" size={18} color={palette.fg} />
        </AppPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  body: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  icon: {
    marginTop: 1,
  },
  actionBtn: {
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dismissBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
