import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  type Insets,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../theme';

export interface AppPressableProps
  extends Omit<PressableProps, 'style' | 'hitSlop'> {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  /**
   * 逻辑禁用但仍允许点击弹出说明（例如 1-3 遍锁定的字幕芯片）。
   * 会呈现禁用透明度并将 accessibilityState.disabled 置为 true，但不吞掉 onPress。
   */
  visualDisabled?: boolean;
  /** 若组件渲染宽高小于 44pt，自动补足对称 hitSlop 至 >= 44x44pt。 */
  enforceMinTouchTarget?: boolean;
  hitSlop?: Insets | number;
}

function normalizeInsets(input?: Insets | number): Required<Insets> {
  if (typeof input === 'number') {
    return { top: input, bottom: input, left: input, right: input };
  }
  return {
    top: input?.top ?? 0,
    bottom: input?.bottom ?? 0,
    left: input?.left ?? 0,
    right: input?.right ?? 0,
  };
}

export function AppPressable({
  style,
  pressedStyle,
  disabled = false,
  visualDisabled = false,
  enforceMinTouchTarget = true,
  hitSlop,
  onLayout,
  accessibilityRole = 'button',
  accessibilityState,
  children,
  ...rest
}: AppPressableProps) {
  const theme = useTheme();
  const minTarget = theme.touchTarget.min;
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null
  );

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      if (enforceMinTouchTarget) {
        const { width, height } = e.nativeEvent.layout;
        setSize((prev) =>
          prev &&
          Math.abs(prev.width - width) < 0.5 &&
          Math.abs(prev.height - height) < 0.5
            ? prev
            : { width, height }
        );
      }
      onLayout?.(e);
    },
    [enforceMinTouchTarget, onLayout]
  );

  const resolvedHitSlop = useMemo<Insets | undefined>(() => {
    const base = normalizeInsets(hitSlop);
    if (!enforceMinTouchTarget) {
      return hitSlop !== undefined ? base : undefined;
    }
    const extraX = size
      ? Math.max(0, Math.ceil((minTarget - size.width) / 2))
      : 4;
    const extraY = size
      ? Math.max(0, Math.ceil((minTarget - size.height) / 2))
      : 4;
    return {
      top: Math.max(base.top, extraY),
      bottom: Math.max(base.bottom, extraY),
      left: Math.max(base.left, extraX),
      right: Math.max(base.right, extraX),
    };
  }, [enforceMinTouchTarget, hitSlop, minTarget, size]);

  const isVisuallyDisabled = Boolean(disabled || visualDisabled);

  return (
    <Pressable
      {...rest}
      disabled={Boolean(disabled)}
      hitSlop={resolvedHitSlop}
      onLayout={handleLayout}
      accessibilityRole={accessibilityRole}
      accessibilityState={{
        ...accessibilityState,
        disabled: isVisuallyDisabled,
      }}
      style={({ pressed }) => [
        style,
        isVisuallyDisabled && { opacity: theme.interaction.disabledOpacity },
        pressed &&
          !disabled &&
          (pressedStyle ?? { opacity: theme.interaction.activeOpacity }),
      ]}
    >
      {children}
    </Pressable>
  );
}
