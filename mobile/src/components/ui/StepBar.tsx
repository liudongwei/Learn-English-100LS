import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppPressable } from './AppPressable';

export interface StepItem {
  key: string;
  label: string;
}

export interface StepBarProps {
  steps: readonly StepItem[];
  currentIndex: number;
  onSelectStep?: (index: number) => void;
}

export function StepBar({
  steps,
  currentIndex,
  onSelectStep,
}: StepBarProps) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.container, { marginBottom: theme.space[4] }]}
    >
      {steps.map((step, index) => {
        const isDone = index < currentIndex;
        const isActive = index === currentIndex;

        const circleBg = isActive
          ? theme.colors.primary.bg
          : isDone
            ? theme.colors.success.solidBg
            : theme.colors.surface.elevated;

        const labelColor = isActive
          ? theme.colors.text.primary
          : theme.colors.text.secondary;

        return (
          <React.Fragment key={step.key}>
            <AppPressable
              onPress={() => onSelectStep?.(index)}
              disabled={!onSelectStep}
              accessibilityRole="tab"
              accessibilityLabel={`第 ${index + 1} 步：${step.label}`}
              accessibilityState={{ selected: isActive }}
              style={styles.stepBtn}
            >
              <View
                style={[
                  styles.circle,
                  {
                    backgroundColor: circleBg,
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                {isDone ? (
                  <Ionicons
                    name="checkmark"
                    size={15}
                    color={theme.colors.text.onSuccess}
                  />
                ) : (
                  <Text
                    style={{
                      color: isActive
                        ? theme.colors.text.onPrimary
                        : theme.colors.text.secondary,
                      fontSize: theme.font.size.xs,
                      fontWeight: isActive
                        ? theme.font.weight.extrabold
                        : theme.font.weight.bold,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {index + 1}
                  </Text>
                )}
              </View>

              <Text
                style={{
                  color: labelColor,
                  fontSize: theme.font.size.sm,
                  fontWeight: isActive
                    ? theme.font.weight.bold
                    : theme.font.weight.semibold,
                }}
                numberOfLines={1}
              >
                {step.label}
              </Text>
            </AppPressable>

            {index < steps.length - 1 ? (
              <View
                style={[
                  styles.connector,
                  {
                    backgroundColor: isDone
                      ? theme.colors.success.solidBg
                      : theme.colors.border.default,
                  },
                ]}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  circle: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connector: {
    flex: 1,
    maxWidth: 32,
    height: 1.5,
  },
});
