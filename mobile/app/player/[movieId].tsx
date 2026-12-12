import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  surfaceStyle,
  textSize,
  space,
  radius,
  stageColor,
  semanticColors,
  interaction,
} from '../../src/theme/theme';
import {
  findActiveCueIndex,
  formatMs,
  getStageDescription,
  isSubtitleModeLocked,
  SUBTITLE_MODE_LABELS,
} from '../../src/utils/ls100Rules';
import { sceneIndexToDisplay } from '../../src/utils/sceneIndex';
import sampleContent from '../../src/data/notting-hill.100ls.json';
import type { Movie100LSData, SubtitleMode } from '../../src/types/ls100';
import { loadProgressStore, saveSceneProgress } from '../../src/storage/progressStoreV2';

/**
 * 播放页重写（PRD §2）：常用层（播放/暂停 + 上下句 + 带句界刻度进度条）
 * + 字幕/循环/语速 chips + 对白按需底部抽屉 + 完成度透明化（85% 阈值）
 * + 视频/音频切换（三不变：currentTime/cueIndex/passNumber 切换后 deep equal，@qa 断言读组件 state）
 * + 上下场景切换。
 * 规格预定义 test-id（component-states v1.3 @ 79ca3c8）：dialog-drawer--* / dialog-row--* /
 * pass-status--* / media-switch--*。布局层 player--*。
 */

const PASS_COVERAGE_GOAL = 0.85; // 需求 8 阈值

export default function PlayerScreen(props: { movieId: string }) {
  const content = useMemo<Movie100LSData>(() => sampleContent as Movie100LSData, []);
  const sceneIndex = 0; // v2 契约 0 基（当前场景）

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [passNumber, setPassNumber] = useState(1); // 三不变之一；store 接线见下方 mount effect
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>('none');
  const [loop, setLoop] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1); // 0.8 / 1.0 / 1.25
  const [mediaKind, setMediaKind] = useState<'video' | 'audio'>('video');
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeSceneIdx, setActiveSceneIdx] = useState(sceneIndex);
  const [trackWidth, setTrackWidth] = useState(300);

  const scene = content.scenes[activeSceneIdx];
  const cues = content.cues.slice(scene.cueStartIndex, scene.cueEndIndex + 1);
  const stage = getStageDescription(passNumber);
  const locked = isSubtitleModeLocked(passNumber);

  const cueIndex = useMemo(
    () => findActiveCueIndex(cues, 0, cues.length - 1, currentTime),
    [cues, currentTime],
  );

  // Mount: seed passNumber from local store (real data source), keep 三不变 intact.
  useEffect(() => {
    void (async () => {
      try {
        const store = await loadProgressStore();
        const entry = store.progress[props.movieId]?.scenes.find((e) => e.sceneIndex === activeSceneIdx);
        if (entry) setPassNumber(entry.passNumber);
      } catch {
        // store failure must not block playback (local-first: core flow survives)
      }
    })();
  }, [props.movieId, activeSceneIdx]);

  // Save scene progress on scene/pass change (contract: idempotent full-replace).
  // currentTime is NOT a dep: writing AsyncStorage every second would thrash storage;
  // the entry carries the last-saved position, scene change is the persistence boundary.
  useEffect(() => {
    void (async () => {
      try {
        await saveSceneProgress(props.movieId, {
          sceneIndex: activeSceneIdx,
          passNumber,
          stageId: getStageDescription(passNumber).stageId,
          cueIndex,
          currentTimeMs: currentTime,
          weakCueIds: [],
        });
      } catch {
        // best-effort persistence; UI keeps playing
      }
    })();
  }, [props.movieId, activeSceneIdx, passNumber]);

  // Playback clock (scaffold: timer-driven; real engine swap lands with MediaEngines integration).
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setCurrentTime((t0) => {
        const next = t0 + 1000 / (speedIdx === 0 ? 0.8 : speedIdx === 2 ? 1.25 : 1);
        if (next >= scene.endMs) {
          if (loop) return scene.startMs;
          setPlaying(false);
          return scene.endMs;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [playing, scene, loop, speedIdx]);

  // Coverage: cues fully passed within current scene (透明化文案数据源).
  const passedCount = cues.filter((c) => currentTime > c.endMs).length;
  const coverage = cues.length > 0 ? passedCount / cues.length : 0;
  const passStatus: 'neutral' | 'success' | 'error' = coverage >= PASS_COVERAGE_GOAL ? 'success' : 'neutral';
  const remaining = Math.max(0, Math.ceil((1 - coverage) * cues.length));

  const goToPrevCue = () => {
    const idx = Math.max(0, cueIndex - 1);
    setCurrentTime(cues[idx]?.startMs ?? scene.startMs);
  };
  const goToNextCue = () => {
    const idx = Math.min(cues.length - 1, cueIndex + 1);
    setCurrentTime(cues[idx]?.startMs ?? scene.startMs);
  };
  const switchMedia = (kind: 'video' | 'audio') => {
    // 三不变（需求 7）：mediaKind 切换不清 currentTime/cueIndex/passNumber。
    setMediaKind(kind);
    setMediaLoading(true);
    setMediaError(null);
    setTimeout(() => setMediaLoading(false), 300); // scaffold; real fetch via getMediaUrl
  };
  const openDrawer = () => setDrawerOpen(true);

  return (
    <SafeAreaView style={surfaceStyle('base')} edges={[]}>
      <View testID="player--root" style={{ flex: 1 }}>
        {/* 阶段横幅 */}
        <View style={{ padding: space(3), alignItems: 'center' }}>
          <Text style={{ color: stageColor(stage.stageId), fontSize: textSize('lg') }}>
            第 {passNumber} 遍 · 场景 {sceneIndexToDisplay(activeSceneIdx)} · {stage.badge}
          </Text>
        </View>

        {/* 常用层：播放/暂停 + 上下句 */}
        <View style={{ paddingHorizontal: space(4), alignItems: 'center', marginTop: space(4) }}>
          <Pressable
            testID="player--prev-cue"
            onPress={goToPrevCue}
            style={ctrlBtnStyle()}>
            <Text style={{ fontSize: textSize('md') }}>上一句</Text>
          </Pressable>
          <Pressable
            testID="player--play-toggle"
            onPress={() => setPlaying((p) => !p)}
            style={ctrlBtnStyle(true)}>
            <Text style={{ fontSize: textSize('xl') }}>{playing ? '暂停' : '播放'}</Text>
          </Pressable>
          <Pressable
            testID="player--next-cue"
            onPress={goToNextCue}
            style={ctrlBtnStyle()}>
            <Text style={{ fontSize: textSize('md') }}>下一句</Text>
          </Pressable>
        </View>

        {/* 带句界刻度的进度条（点击跳转；刻度 = 每句起点） */}
        <Pressable
          testID="player--progress"
          style={{ height: space(6), flexDirection: 'row', alignItems: 'center', marginTop: space(4) }}
          onPress={(e) => {
            const { locationX } = e.nativeEvent as { locationX: number };
            const ratio = Math.min(1, Math.max(0, locationX / trackWidth));
            setCurrentTime(scene.startMs + ratio * (scene.endMs - scene.startMs));
          }}>
          <View
            style={{ flex: 1, height: space(2), borderRadius: radius('full'), backgroundColor: surfaceStyle('overlay').backgroundColor, position: 'relative' }}
            onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}>
            <View style={{ width: `${Math.min(100, ((currentTime - scene.startMs) / (scene.endMs - scene.startMs)) * 100)}%`, height: '100%', borderRadius: radius('full'), backgroundColor: stageColor(stage.stageId) }} />
            {cues.map((c) => (
              <View
                key={c.id}
                style={{
                  position: 'absolute',
                  left: `${((c.startMs - scene.startMs) / (scene.endMs - scene.startMs)) * 100}%`,
                  width: 2,
                  height: space(3),
                  backgroundColor: surfaceStyle('raised').backgroundColor,
                }}
              />
            ))}
          </View>
        </Pressable>
        <Text style={{ fontSize: textSize('xs'), color: semanticColors('neutral').fg }}>
          {formatMs(currentTime)} / {formatMs(scene.endMs)} · 句界 {cues.length} 段
        </Text>

        {/* chips：字幕 / 循环 / 语速 */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space(4) }}>
          <ChipRow
            label="字幕"
            value={SUBTITLE_MODE_LABELS[subtitleMode]}
            locked={locked}
            testID="player--chip-subtitle"
            onSelect={() => {
              if (!locked) setSubtitleMode((m) => (m === 'none' ? 'zh' : m === 'zh' ? 'en' : 'none'));
            }}
          />
          <ChipRow
            label="循环"
            value={loop ? '开' : '关'}
            testID="player--chip-loop"
            onSelect={() => setLoop((l) => !l)}
          />
          <ChipRow
            label="语速"
            value={['0.8', '1.0', '1.25'][speedIdx]}
            testID="player--chip-speed"
            onSelect={() => setSpeedIdx((i) => (i + 1) % 3)}
          />
        </ScrollView>

        {/* 完成度透明化（需求 8，85% 阈值；规格预定义 pass-status--{neutral|success|error}） */}
        <View style={{ paddingHorizontal: space(4), marginTop: space(3) }}>
          <Text testID={`pass-status--${passStatus}`} style={{ fontSize: textSize('sm') }}>
            {passStatus === 'success'
              ? '本场景已达标 ✓'
              : `还差 ${Math.round((1 - coverage) * 100)}%（约 ${remaining} 句）· 完成 ${Math.round(coverage * 100)}%`}
          </Text>
        </View>

        {/* 视频/音频切换（需求 7，三不变）+ 上下场景 */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: space(4) }}>
          <Pressable
            testID={`media-switch--${mediaKind}`}
            onPress={() => switchMedia(mediaKind === 'video' ? 'audio' : 'video')}
            disabled={mediaLoading}
            style={ctrlBtnStyle()}>
            <Text style={{ fontSize: textSize('sm') }}>
              {mediaLoading ? '切换中…' : mediaKind === 'video' ? '切音频' : '切视频'}
            </Text>
          </Pressable>
          <Pressable
            testID="player--prev-scene"
            onPress={() => setActiveSceneIdx((i) => Math.max(0, i - 1))}
            style={ctrlBtnStyle()}>
            <Text style={{ fontSize: textSize('sm') }}>上一场景</Text>
          </Pressable>
          <Pressable
            testID="player--next-scene"
            onPress={() => setActiveSceneIdx((i) => Math.min(content.scenes.length - 1, i + 1))}
            style={ctrlBtnStyle()}>
            <Text style={{ fontSize: textSize('sm') }}>下一场景</Text>
          </Pressable>
        </View>

        {mediaError && (
          <View testID="media-switch--error" style={{ marginTop: space(3), padding: space(2) }}>
            <Text style={{ color: semanticColors('error').fg, fontSize: textSize('sm') }}>{mediaError}</Text>
          </View>
        )}
      </View>

      {/* 对白按需底部抽屉（需求 13） */}
      <Pressable testID="player--drawer-entry" onPress={openDrawer} style={drawerEntryStyle()}>
        <Text style={{ fontSize: textSize('sm') }}>全部对白（{cues.length} 句）</Text>
      </Pressable>

      <Modal visible={drawerOpen} animationType="slide" transparent onRequestClose={() => setDrawerOpen(false)}>
        <SafeAreaView style={surfaceStyle('overlay')} edges={['bottom']}>
          <View testID="dialog-drawer--neutral" style={{ padding: space(4), maxHeight: '70%' }}>
            <Text style={{ fontSize: textSize('md'), marginBottom: space(2) }}>
              全部对白（{cues.length} 句）· 场景 {sceneIndexToDisplay(activeSceneIdx)}
            </Text>
            <ScrollView>
              {cues.map((c, i) => (
                <Pressable
                  key={c.id}
                  testID={`dialog-row--${i === cueIndex ? 'current' : 'neutral'}`}
                  onPress={() => {
                    setCurrentTime(c.startMs);
                    setDrawerOpen(false);
                  }}
                  style={({ pressed }) => [
                    rowStyle(),
                    {
                      backgroundColor: i === cueIndex ? surfaceStyle('raised').backgroundColor : undefined,
                      opacity: pressed ? interaction.activeOpacity : 1,
                    },
                  ]}>
                  <Text style={{ fontSize: textSize('sm') }}>
                    {c.en}
                    {c.zh ? <Text style={{ color: semanticColors('neutral').fg }}> {c.zh}</Text> : null}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function ChipRow(props: {
  label: string;
  value: string;
  testID: string;
  onSelect: () => void;
  locked?: boolean;
}) {
  return (
    <Pressable
      testID={props.testID}
      onPress={props.locked ? undefined : props.onSelect}
      disabled={props.locked}
      style={({ pressed }) => [
        {
          marginRight: space(2),
          paddingVertical: space(1),
          paddingHorizontal: space(3),
          borderRadius: radius('full'),
          backgroundColor: surfaceStyle('raised').backgroundColor,
          opacity: props.locked ? interaction.disabledOpacity : pressed ? interaction.activeOpacity : 1,
        },
      ]}>
      <Text style={{ fontSize: textSize('xs') }}>
        {props.label}：{props.value}
        {props.locked ? '（前 3 遍锁定）' : ''}
      </Text>
    </Pressable>
  );
}

const ctrlBtnStyle = (primary = false): import('react-native').ViewStyle => ({
  paddingVertical: space(2),
  paddingHorizontal: space(4),
  borderRadius: radius('md'),
  marginHorizontal: space(1),
  backgroundColor: surfaceStyle('raised').backgroundColor,
});

const drawerEntryStyle = (): import('react-native').ViewStyle => ({
  margin: space(3),
  padding: space(3),
  borderRadius: radius('md'),
  backgroundColor: surfaceStyle('raised').backgroundColor,
  alignItems: 'center',
});

const rowStyle = (): import('react-native').ViewStyle => ({
  paddingVertical: space(2),
  borderBottomWidth: 1,
  borderBottomColor: surfaceStyle('overlay').backgroundColor,
});
