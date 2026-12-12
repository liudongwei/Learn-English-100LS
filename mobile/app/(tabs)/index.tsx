import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { surfaceStyle, textSize, space, radius, stageColor } from '../../src/theme/theme';
import { getStageDescription } from '../../src/utils/ls100Rules';
import { Badge } from '../../src/components/Badge';
import type { StageId } from '../../src/theme/theme';

/**
 * 首页五层（PRD v0.3 @ ccb6da8 顺序；G7 三层 test-id）：
 * L1 布局层锚点 home--{block}（存在性/顺序，禁状态后缀）
 * L2 组件状态层 {component}--{state}（嵌屏内，state?: loading|empty|error）
 * L3 错误码层由生成器派生（不手写）
 */
export default function HomeScreen() {
  const stage = getStageDescription(2); // placeholder next-watch until local store lands
  const stageId = stage.stageId as StageId;

  // 场景数字条四态（数据驱动子态轨：current/in-progress/done/upcoming，normal 态下的子态）
  const scenes = [
    { display: 1, state: 'done' as const },
    { display: 2, state: 'done' as const },
    { display: 3, state: 'current' as const },
    { display: 4, state: 'in-progress' as const },
    { display: 5, state: 'upcoming' as const },
  ];

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={['top']}>
      <ScrollView testID="home--root" contentContainerStyle={{ padding: space(4) }}>
        {/* ① 继续学习（布局锚点 home--continue-card，组件层 id 嵌在内） */}
        <View testID="home--continue-card">
          <ContinueCard state="normal" stageBadge={stage.badge} stageRule={stage.rule} stageId={stageId} />
        </View>

        {/* ② 断点行（需求 4：本遍位置 vs 已刷遍数分开展示） */}
        <View testID="home--breakpoint-row" style={{ marginTop: space(3) }}>
          <BreakpointRow sceneDisplay={3} passNumber={2} />
        </View>

        {/* ③ 场景信息行（v0.3：位于数字条上方一行） */}
        <View testID="home--scene-info-row" style={{ marginTop: space(3) }}>
          <Text style={{ fontSize: textSize('sm') }}>
            《诺丁山》· 场景 3–5 进行中 · 已刷 2 遍
          </Text>
        </View>

        {/* ④ 场景数字条四态 */}
        <View testID="home--scene-strip" style={{ marginTop: space(2) }}>
          <SceneStrip scenes={scenes} />
        </View>

        {/* ⑤ 薄弱句入口（角标与底栏同源同格式） */}
        <Pressable
          testID="home--weak-entry"
          style={({ pressed }) => [
            {
              marginTop: space(4),
              padding: space(3),
              borderRadius: radius('md'),
              backgroundColor: surfaceStyle('raised').backgroundColor,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              opacity: pressed ? 0.8 : 1,
            },
          ]}>
          <Text style={{ fontSize: textSize('md') }}>薄弱句</Text>
          <Badge tier="warning" label="7" testID="badge--warning" />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

/** 继续学习卡 — 组件状态层 id: continue-card--{state}（G7 第二层） */
function ContinueCard(props: {
  state: 'loading' | 'empty' | 'normal' | 'error';
  stageBadge: string;
  stageRule: string;
  stageId: StageId;
}) {
  const { state, stageBadge, stageRule, stageId } = props;
  return (
    <View
      testID={state === 'normal' ? 'continue-card--normal' : `continue-card--${state}`}
      style={{
        backgroundColor: surfaceStyle('raised').backgroundColor,
        borderRadius: radius('md'),
        padding: space(4),
      }}>
      {state === 'loading' ? (
        <Text style={{ fontSize: textSize('sm') }}>加载中…</Text>
      ) : state === 'empty' ? (
        /* 决策 v7 禁止项：空态不放占位卡 */
        <Text style={{ fontSize: textSize('sm') }}>还没有影片，去影片库导入一部</Text>
      ) : state === 'error' ? (
        <Text style={{ fontSize: textSize('sm') }}>加载失败，重试</Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: space(3), height: space(3), borderRadius: radius('full'), backgroundColor: stageColor(stageId) }} />
            <Text style={{ color: stageColor(stageId), fontSize: textSize('lg'), marginLeft: space(2) }}>
              继续学习 · {stageBadge}
            </Text>
          </View>
          <Text style={{ marginTop: space(2), fontSize: textSize('sm') }}>{stageRule}</Text>
        </>
      )}
    </View>
  );
}

/** 断点行 — 组件层 id: breakpoint-row--neutral */
function BreakpointRow(props: { sceneDisplay: number; passNumber: number }) {
  return (
    <View testID="breakpoint-row--neutral" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: textSize('sm') }}>本遍位置</Text>
      <Text style={{ fontSize: textSize('sm') }}>场景 {props.sceneDisplay}</Text>
      <Text style={{ fontSize: textSize('sm') }}>已刷遍数</Text>
      <Text style={{ fontSize: textSize('sm') }}>{props.passNumber} 遍</Text>
    </View>
  );
}

/** 场景数字条四态 — 数据驱动子态轨（scene-strip--{current|in-progress|done|upcoming}） */
function SceneStrip(props: { scenes: { display: number; state: 'done' | 'current' | 'in-progress' | 'upcoming' }[] }) {
  const colorFor: Record<string, string> = {
    done: stageColor('internalize'),
    current: stageColor('blind'),
    'in-progress': stageColor('blind'),
    upcoming: stageColor('shadowing'),
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {props.scenes.map((s) => (
        <View
          key={s.display}
          testID={`scene-strip--${s.state}`}
          style={{
            width: space(6),
            height: space(6),
            borderRadius: radius('md'),
            margin: space(1),
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colorFor[s.state],
            opacity: s.state === 'upcoming' ? 0.4 : 1,
          }}>
          <Text style={{ fontSize: textSize('sm') }}>{s.display}</Text>
        </View>
      ))}
    </View>
  );
}
