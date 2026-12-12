// Theme module — the ONLY place components may pull colors/styles from.
// All values come from generated tokens.ts (single source: design/tokens/100ls-design-tokens.json).
// Components must never reference primitive tokens or hex literals directly (ESLint gate enforces this).
import { Platform, type ViewStyle } from 'react-native';
import {
  DEFAULT_THEME,
  resolveColor,
  tokens,
  type StageId,
  type ThemeName,
} from './tokens';

export type SemanticTier = 'success' | 'warning' | 'error' | 'neutral' | 'primary'; // primary = accent/count emphasis (badge--primary per spec v1.5)

export const THEME: ThemeName = DEFAULT_THEME; // decision v4: v2 ships dark by default

/** semantic tier -> fg/bg/border for the active theme. */
export function semanticColors(tier: SemanticTier, theme: ThemeName = THEME) {
  return {
    fg: resolveColor(`semantic.${tier}.fg`, theme),
    bg: resolveColor(`semantic.${tier}.bg`, theme),
    border: resolveColor(`semantic.${tier}.border`, theme),
  };
}

/** 100LS watch-stage color (theme-independent). Throws on unknown stage id — fail loud, not silent. */
export function stageColor(stageId: StageId): string {
  return resolveColor(`stage.${stageId}`);
}

export const stageIds: readonly StageId[] = ['blind', 'zhProof', 'enFocus', 'shadowing', 'internalize'];

export const interaction = {
  hoverOpacity: tokens.interaction.hoverOpacity,
  activeOpacity: tokens.interaction.activeOpacity,
  disabledOpacity: tokens.interaction.disabledOpacity,
  focusRing: tokens.interaction.focusRing,
  focusRingWidth: tokens.interaction.focusRingWidth,
  focusRingOffset: tokens.interaction.focusRingOffset,
} as const;

/** Surface backgrounds (base/raised/overlay) for the active theme. */
export function surfaceStyle(level: 'base' | 'raised' | 'overlay', theme: ThemeName = THEME): ViewStyle {
  return {    backgroundColor: resolveColor(`semantic.surface.${level}`, theme) } as ViewStyle;
}

/** Platform-split shadow from the semantic shadow tiers (iOS shadow*, Android elevation). */
export function shadowStyle(level: 'sm' | 'md' | 'lg'): ViewStyle {
  const s = tokens.shadow[level];
  return Platform.select({
    ios: {
      shadowColor: '#000000',
      shadowOffset: s.shadowOffset,
      shadowOpacity: s.shadowOpacity,
      shadowRadius: s.shadowRadius,
    },
    android: { elevation: s.elevation },
    default: {},
  }) as ViewStyle;
}

export function textSize(name: string | number): number {
  return tokens.font.size[name as keyof typeof tokens.font.size];
}

export function space(name: string | number): number {
  return tokens.space[name as keyof typeof tokens.space];
}

export function radius(name: string | number): number {
  return tokens.radius[name as keyof typeof tokens.radius];
}

/** Brand primary color lookup (semantic.primary.bg) — used by tab bar active tint etc. */
export function primaryColor(theme: ThemeName = THEME): string {
  return resolveColor('semantic.primary.bg', theme);
}

export type { StageId };
