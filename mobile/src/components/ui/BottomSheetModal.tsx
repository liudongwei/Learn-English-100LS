import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppPressable } from './AppPressable';

export interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** 占屏幕最大高度比例，例如 DialogueDrawer 0.78 / MediaSetupModal 0.88 */
  maxHeightRatio?: number;
  /** 当子内容内部包含 FlatList 时设为 false，避免嵌套 ScrollView */
  scrollable?: boolean;
  /** 顶部固定副栏（如筛选条） */
  subHeader?: React.ReactNode;
  /** 固定底栏（非 sticky，自动处理底部安全区） */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function BottomSheetModal({
  visible,
  title,
  subtitle,
  onClose,
  maxHeightRatio = 0.86,
  scrollable = true,
  subHeader,
  footer,
  children,
}: BottomSheetModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  const maxSheetHeight = Math.round(windowHeight * maxHeightRatio);
  const isTablet = windowWidth >= theme.breakpoint.md;
  const bottomPad = Math.max(theme.space[4], insets.bottom);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View
          style={[
            styles.backdrop,
            { backgroundColor: theme.colors.overlay.backdrop },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityLabel="关闭弹窗背景遮罩"
            accessibilityRole="button"
          />

          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.surface.sheet,
                borderTopLeftRadius: theme.radius.xl,
                borderTopRightRadius: theme.radius.xl,
                maxHeight: maxSheetHeight,
                height: scrollable ? undefined : maxSheetHeight,
                width: isTablet ? 600 : '100%',
                alignSelf: 'center',
                borderColor: theme.colors.border.subtle,
              },
            ]}
          >
            {/* Header */}
            <View
              style={[
                styles.header,
                {
                  paddingHorizontal: theme.space[5],
                  paddingVertical: theme.space[4],
                  borderBottomColor: theme.colors.border.subtle,
                },
              ]}
            >
              <View style={styles.headerTextWrap}>
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.xl,
                    fontWeight: theme.font.weight.extrabold,
                  }}
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontSize: theme.font.size.sm,
                      marginTop: theme.space[1],
                    }}
                    numberOfLines={2}
                  >
                    {subtitle}
                  </Text>
                ) : null}
              </View>

              <AppPressable
                onPress={onClose}
                accessibilityLabel="关闭弹窗"
                style={[
                  styles.closeBtn,
                  {
                    backgroundColor: theme.colors.surface.raised,
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={theme.colors.text.secondary}
                />
              </AppPressable>
            </View>

            {subHeader ? (
              <View
                style={[
                  styles.subHeader,
                  {
                    paddingHorizontal: theme.space[5],
                    paddingVertical: theme.space[2],
                    borderBottomColor: theme.colors.border.subtle,
                  },
                ]}
              >
                {subHeader}
              </View>
            ) : null}

            {/* Body */}
            {scrollable ? (
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={{
                  paddingHorizontal: theme.space[5],
                  paddingTop: theme.space[4],
                  paddingBottom: footer ? theme.space[4] : bottomPad,
                }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            ) : (
              <View
                style={[
                  styles.flexBody,
                  { paddingBottom: footer ? 0 : bottomPad },
                ]}
              >
                {children}
              </View>
            )}

            {/* Fixed Footer */}
            {footer ? (
              <View
                style={[
                  styles.footer,
                  {
                    backgroundColor: theme.colors.surface.sheet,
                    borderTopColor: theme.colors.border.subtle,
                    paddingHorizontal: theme.space[5],
                    paddingTop: theme.space[3],
                    paddingBottom: bottomPad,
                  },
                ]}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subHeader: {
    borderBottomWidth: 1,
  },
  scrollBody: {
    flexGrow: 0,
  },
  flexBody: {
    flex: 1,
    minHeight: 0,
  },
  footer: {
    borderTopWidth: 1,
  },
});
