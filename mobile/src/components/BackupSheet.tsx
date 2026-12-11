import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Ionicons } from '@expo/vector-icons';
import type { BackupValidationResult, ProgressBackupV2 } from '../types/ls100';
import { validateProgressBackup } from '../db';
import { useTheme } from '../theme';
import { AppPressable, BottomSheetModal, StatusBanner } from './ui';

export interface BackupSheetProps {
  visible: boolean;
  onClose: () => void;
  onBuildExportJson: () => Promise<ProgressBackupV2>;
  onRestoreBackup: (backup: ProgressBackupV2) => Promise<void>;
  onShowToast: (message: string) => void;
}

type BackupTab = 'export' | 'import';

export function BackupSheet({
  visible,
  onClose,
  onBuildExportJson,
  onRestoreBackup,
  onShowToast,
}: BackupSheetProps) {
  return (
    <BottomSheetModal
      visible={visible}
      title="学习进度备份与恢复"
      subtitle="仅备份影片目录、场景遍数/断点/覆盖率与薄弱句（不含大体积音视频文件）"
      onClose={onClose}
      maxHeightRatio={0.9}
      scrollable
    >
      {visible ? (
        <BackupSheetBody
          onClose={onClose}
          onBuildExportJson={onBuildExportJson}
          onRestoreBackup={onRestoreBackup}
          onShowToast={onShowToast}
        />
      ) : null}
    </BottomSheetModal>
  );
}

type BackupSheetBodyProps = Omit<BackupSheetProps, 'visible'>;

function BackupSheetBody({
  onClose,
  onBuildExportJson,
  onRestoreBackup,
  onShowToast,
}: BackupSheetBodyProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<BackupTab>('export');

  // Export state
  const [exportPayload, setExportPayload] = useState<ProgressBackupV2 | null>(
    null
  );
  const [exportJson, setExportJson] = useState<string>('');
  const [loadingExport, setLoadingExport] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(false);

  // Import state
  const [importText, setImportText] = useState('');
  const [validation, setValidation] = useState<BackupValidationResult | null>(
    null
  );
  const [restoring, setRestoring] = useState(false);
  const [pickingFile, setPickingFile] = useState(false);

  const ensureExportGenerated = async (): Promise<{
    payload: ProgressBackupV2;
    json: string;
  } | null> => {
    if (exportPayload && exportJson) {
      return { payload: exportPayload, json: exportJson };
    }
    setLoadingExport(true);
    setExportError(null);
    try {
      const payload = await onBuildExportJson();
      const json = JSON.stringify(payload, null, 2);
      setExportPayload(payload);
      setExportJson(json);
      return { payload, json };
    } catch (e) {
      setExportError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setLoadingExport(false);
    }
  };

  // 首次展开导出 tab 时触发构建（按钮驱动也支持实时刷新）
  React.useEffect(() => {
    let mounted = true;
    onBuildExportJson()
      .then((payload) => {
        if (!mounted) return;
        setExportPayload(payload);
        setExportJson(JSON.stringify(payload, null, 2));
      })
      .catch((e) => {
        if (!mounted) return;
        setExportError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mounted) setLoadingExport(false);
      });
    return () => {
      mounted = false;
    };
  }, [onBuildExportJson]);

  const sizeKb = useMemo(() => {
    if (!exportJson) return '0.0';
    return (exportJson.length / 1024).toFixed(1);
  }, [exportJson]);

  const previewSnippet = useMemo(() => {
    if (!exportJson) return '';
    if (exportJson.length <= 2000) return exportJson;
    return `${exportJson.slice(0, 2000)}\n...（已省略剩余 ${exportJson.length - 2000} 字符）`;
  }, [exportJson]);

  const handleShareBackup = async () => {
    const built = await ensureExportGenerated();
    if (!built) return;
    if (built.payload.films.length === 0) {
      onShowToast('当前影片库为空，暂无可备份内容');
      return;
    }
    try {
      await Share.share({
        title: '100LS 学习进度备份',
        message: built.json,
      });
    } catch {
      onShowToast('系统分享已取消或暂不可用，可展开下方 JSON 长按复制');
    }
  };

  const handleCopyHelper = () => {
    if (!exportJson) return;
    setPreviewExpanded(true);
    onShowToast('已展开备份 JSON 预览，可长按文本全选复制或点上方分享保存');
  };

  const handlePickJsonFile = async () => {
    setPickingFile(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const file = new File(res.assets[0].uri);
      const text = await file.text();
      setImportText(text);
      setValidation(null);
      onShowToast(`已读取文件：${res.assets[0].name}`);
    } catch (e) {
      setValidation({
        ok: false,
        error: `读取文件失败：${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setPickingFile(false);
    }
  };

  const handleValidate = () => {
    const result = validateProgressBackup(importText);
    setValidation(result);
  };

  const handleConfirmRestore = async () => {
    if (!validation?.ok || !validation.backup) return;
    setRestoring(true);
    try {
      await onRestoreBackup(validation.backup);
      onClose();
    } catch (e) {
      setValidation({
        ok: false,
        error: `恢复失败（已自动回滚，现有数据未受损）：${
          e instanceof Error ? e.message : String(e)
        }`,
      });
    } finally {
      setRestoring(false);
    }
  };

  const hasExportData = Boolean(exportPayload && exportPayload.films.length > 0);

  return (
    <View>
      {/* Top 2-Tab Segmented Switch */}
      <View
        accessibilityRole="tablist"
        style={[
          styles.segmented,
          {
            backgroundColor: theme.colors.surface.raised,
            borderColor: theme.colors.border.default,
            borderRadius: theme.radius.lg,
          },
        ]}
      >
        {(
          [
            { key: 'export', label: '导出备份' },
            { key: 'import', label: '导入恢复' },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <AppPressable
              key={item.key}
              onPress={() => setTab(item.key)}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              style={[
                styles.segBtn,
                {
                  backgroundColor: active
                    ? theme.colors.surface.elevated
                    : 'transparent',
                  borderColor: active
                    ? theme.colors.border.strong
                    : 'transparent',
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text
                style={{
                  color: active
                    ? theme.colors.text.primary
                    : theme.colors.text.secondary,
                  fontSize: theme.font.size.sm,
                  fontWeight: active
                    ? theme.font.weight.bold
                    : theme.font.weight.semibold,
                }}
              >
                {item.label}
              </Text>
            </AppPressable>
          );
        })}
      </View>

      {tab === 'export' ? (
        <View style={{ marginTop: theme.space[4] }}>
          {exportError ? (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={`生成备份失败：${exportError}`}
              style={{ marginBottom: theme.space[3] }}
            />
          ) : null}

          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: theme.colors.surface.raised,
                borderColor: theme.colors.border.default,
                borderRadius: theme.radius.lg,
                padding: 14,
              },
            ]}
          >
            <View style={styles.summaryHeader}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={
                  hasExportData
                    ? theme.colors.success.solidBg
                    : theme.colors.text.secondary
                }
              />
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.bold,
                }}
              >
                当前可备份内容
              </Text>
            </View>

            {loadingExport ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator color={theme.colors.primary.bg} />
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                  }}
                >
                  正在打包学习进度…
                </Text>
              </View>
            ) : (
              <View style={styles.summaryLines}>
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  影片数量：{exportPayload?.films.length ?? 0} 部
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  场景进度与断点：{exportPayload?.sceneProgress.length ?? 0} 条
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  薄弱句本：{exportPayload?.weakSentences.length ?? 0} 条
                </Text>
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  备份体积：约 {sizeKb} KB（JSON v2 标准格式）
                </Text>
              </View>
            )}

            <Text
              style={{
                color: theme.colors.text.muted,
                fontSize: theme.font.size.xs,
                lineHeight: 18,
                marginTop: theme.space[2],
              }}
            >
              {hasExportData
                ? '恢复后，本地大体积 MP4/M4A 需在「媒资与校准」中重新关联。'
                : '当前尚无已载入影片，请先载入影片后再导出备份。'}
            </Text>
          </View>

          {/* Collapsible JSON Preview */}
          {hasExportData ? (
            <View style={{ marginTop: theme.space[3] }}>
              <AppPressable
                onPress={() => setPreviewExpanded((prev) => !prev)}
                accessibilityLabel={
                  previewExpanded ? '收起备份 JSON 预览' : '展开备份 JSON 预览'
                }
                style={styles.previewToggle}
              >
                <Ionicons
                  name="code-slash-outline"
                  size={16}
                  color={theme.colors.text.secondary}
                />
                <Text
                  style={{
                    color: theme.colors.text.secondary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.semibold,
                    flex: 1,
                  }}
                >
                  {previewExpanded ? '收起备份 JSON 预览' : '展开备份 JSON 预览'}
                </Text>
                <Ionicons
                  name={previewExpanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={theme.colors.text.secondary}
                />
              </AppPressable>

              {previewExpanded ? (
                <ScrollView
                  nestedScrollEnabled
                  style={[
                    styles.codeBox,
                    {
                      backgroundColor: theme.colors.surface.canvas,
                      borderColor: theme.colors.border.subtle,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  <Text
                    selectable
                    style={{
                      fontFamily: theme.font.family.mono,
                      fontSize: theme.font.size.xs,
                      color: theme.colors.success.fg,
                      lineHeight: 18,
                    }}
                  >
                    {previewSnippet}
                  </Text>
                </ScrollView>
              ) : null}
            </View>
          ) : null}

          <View style={[styles.exportActions, { marginTop: theme.space[4] }]}>
            <AppPressable
              disabled={!hasExportData || loadingExport}
              onPress={handleShareBackup}
              accessibilityLabel="分享或保存学习进度备份 JSON"
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: theme.colors.primary.bg,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              <Ionicons
                name="share-outline"
                size={18}
                color={theme.colors.text.onPrimary}
              />
              <Text
                style={{
                  color: theme.colors.text.onPrimary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.extrabold,
                }}
              >
                分享 / 保存备份
              </Text>
            </AppPressable>

            <AppPressable
              disabled={!hasExportData || loadingExport}
              onPress={handleCopyHelper}
              accessibilityLabel="展开并复制备份 JSON"
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: theme.colors.surface.elevated,
                  borderColor: theme.colors.border.default,
                  borderRadius: theme.radius.lg,
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.semibold,
                }}
              >
                查看 / 复制备份 JSON
              </Text>
            </AppPressable>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: theme.space[4] }}>
          <View style={styles.importToolbar}>
            <Text
              style={{
                color: theme.colors.text.primary,
                fontSize: theme.font.size.sm,
                fontWeight: theme.font.weight.bold,
                flex: 1,
              }}
            >
              粘贴或选取备份 JSON
            </Text>
            <View style={styles.toolbarBtns}>
              <AppPressable
                disabled={pickingFile || restoring}
                onPress={handlePickJsonFile}
                accessibilityLabel="选择本地 json 备份文件"
                style={[
                  styles.toolbarBtn,
                  {
                    backgroundColor: theme.colors.surface.elevated,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                {pickingFile ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary.bg}
                  />
                ) : (
                  <Ionicons
                    name="document-text-outline"
                    size={16}
                    color={theme.colors.primary.bg}
                  />
                )}
                <Text
                  style={{
                    color: theme.colors.text.primary,
                    fontSize: theme.font.size.xs,
                    fontWeight: theme.font.weight.semibold,
                  }}
                >
                  选 .json 文件
                </Text>
              </AppPressable>

              {importText.length > 0 ? (
                <AppPressable
                  disabled={restoring}
                  onPress={() => {
                    setImportText('');
                    setValidation(null);
                  }}
                  accessibilityLabel="清空粘贴内容"
                  style={styles.clearTextBtn}
                >
                  <Text
                    style={{
                      color: theme.colors.text.secondary,
                      fontSize: theme.font.size.xs,
                    }}
                  >
                    清空
                  </Text>
                </AppPressable>
              ) : null}
            </View>
          </View>

          <TextInput
            multiline
            textAlignVertical="top"
            value={importText}
            onChangeText={(txt) => {
              setImportText(txt);
              setValidation(null);
            }}
            placeholder="将此前导出的 100LS 备份 JSON 粘贴到此处…"
            placeholderTextColor={theme.colors.text.muted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.jsonInput,
              {
                backgroundColor: theme.colors.surface.canvas,
                borderColor:
                  validation && !validation.ok
                    ? theme.colors.error.border
                    : theme.colors.border.default,
                borderRadius: theme.radius.md,
                color: theme.colors.text.primary,
                fontFamily: theme.font.family.mono,
                fontSize: theme.font.size.xs,
              },
            ]}
          />

          {validation && !validation.ok ? (
            <StatusBanner
              tone="error"
              icon="warning-outline"
              message={`校验失败：${validation.error ?? '未知格式错误'}（当前学习数据未被修改）`}
              style={{ marginTop: theme.space[3] }}
            />
          ) : null}

          {!validation?.ok ? (
            <AppPressable
              disabled={importText.trim().length === 0 || restoring}
              onPress={handleValidate}
              accessibilityLabel="校验备份 JSON 内容"
              style={[
                styles.primaryBtn,
                {
                  backgroundColor: theme.colors.primary.bg,
                  borderRadius: theme.radius.lg,
                  marginTop: theme.space[3],
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.onPrimary,
                  fontSize: theme.font.size.sm,
                  fontWeight: theme.font.weight.extrabold,
                }}
              >
                校验备份内容
              </Text>
            </AppPressable>
          ) : validation.summary ? (
            <View
              style={[
                styles.restoreConfirmCard,
                {
                  backgroundColor: theme.colors.warning.softBg,
                  borderColor: theme.colors.warning.softBorder,
                  borderRadius: theme.radius.lg,
                  padding: 14,
                  marginTop: theme.space[3],
                },
              ]}
            >
              <Text
                style={{
                  color: theme.colors.text.primary,
                  fontSize: theme.font.size.xs,
                  fontWeight: theme.font.weight.bold,
                  fontVariant: ['tabular-nums'],
                  lineHeight: 18,
                }}
              >
                校验通过：含 {validation.summary.filmCount} 部影片、
                {validation.summary.progressCount} 条场景进度、
                {validation.summary.weakCount} 条薄弱句（导出于{' '}
                {validation.summary.exportedAt.slice(0, 10)}）。
              </Text>
              <Text
                style={{
                  color: theme.colors.warning.fg,
                  fontSize: theme.font.size.xs,
                  lineHeight: 18,
                  marginTop: 6,
                }}
              >
                确认恢复将覆盖本机当前的全部学习进度与薄弱句，且无法撤销。是否继续？
              </Text>
              <View style={styles.confirmBtnRow}>
                <AppPressable
                  disabled={restoring}
                  onPress={() => setValidation(null)}
                  accessibilityLabel="取消覆盖恢复"
                  style={[
                    styles.confirmBtn,
                    {
                      backgroundColor: theme.colors.surface.raised,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontSize: theme.font.size.xs,
                      fontWeight: theme.font.weight.semibold,
                    }}
                  >
                    取消
                  </Text>
                </AppPressable>

                <AppPressable
                  disabled={restoring}
                  onPress={handleConfirmRestore}
                  accessibilityLabel="确认覆盖恢复全部学习进度"
                  style={[
                    styles.confirmBtn,
                    {
                      backgroundColor: theme.colors.primary.bg,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  {restoring ? (
                    <ActivityIndicator color={theme.colors.text.onPrimary} />
                  ) : (
                    <Text
                      style={{
                        color: theme.colors.text.onPrimary,
                        fontSize: theme.font.size.xs,
                        fontWeight: theme.font.weight.extrabold,
                      }}
                    >
                      确认覆盖恢复
                    </Text>
                  )}
                </AppPressable>
              </View>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  summaryCard: {
    borderWidth: 1,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  summaryLines: {
    marginTop: 8,
    gap: 4,
  },
  previewToggle: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codeBox: {
    maxHeight: 160,
    padding: 12,
    borderWidth: 1,
  },
  exportActions: {
    gap: 10,
  },
  primaryBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  secondaryBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  importToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolbarBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolbarBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  clearTextBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  jsonInput: {
    marginTop: 8,
    minHeight: 150,
    maxHeight: 220,
    padding: 12,
    borderWidth: 1,
  },
  restoreConfirmCard: {
    borderWidth: 1,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 12,
  },
  confirmBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
