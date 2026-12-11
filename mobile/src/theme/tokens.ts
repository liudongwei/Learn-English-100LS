import type { StageId } from '../types/ls100';

/**
 * 100LS Design Tokens v0.3 — RN 强类型主题事实源
 * 镜像自 design/tokens/100ls-design-tokens.json (v0.3)，已解析全部 {color.primitive.*} 引用
 * 并过滤 _note / _rule / _theme 元信息键。
 */

const PRIMITIVE = {
  white: '#ffffff',
  black: '#000000',
  slate: {
    50: '#f4f6fb',
    300: '#cbd5e1',
    400: '#8b94ad',
    450: '#828ca8',
  },
  navy: {
    950: '#070b16',
    900: '#0b1120',
    850: '#101830',
    800: '#131a2e',
    775: '#19223a',
    750: '#1a2340',
    700: '#232c47',
    600: '#334066',
  },
  blue: {
    400: '#60a5fa',
    500: '#3b82f6',
    600: '#2563eb',
    700: '#1d4ed8',
  },
  emerald: {
    300: '#6ee7b7',
    400: '#34d399',
    500: '#10b981',
    600: '#059669',
    950: '#06231a',
    975: '#0a1f18',
  },
  amber: {
    300: '#fcd34d',
    400: '#fbbf24',
    500: '#f59e0b',
    600: '#d97706',
    950: '#451a03',
    975: '#1a1206',
  },
  red: {
    300: '#fca5a5',
    400: '#f87171',
    500: '#ef4444',
    600: '#dc2626',
    950: '#450a0a',
  },
} as const;

export interface StageSurfaceToken {
  bg: string;
  border: string;
}

export interface ShadowToken {
  elevation: number;
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  shadowOffset: { width: number; height: number };
}

export interface AppTheme {
  mode: 'dark';
  version: '0.3';
  colors: {
    success: {
      fg: string;
      bg: string;
      border: string;
      solidBg: string;
      solidFg: string;
      softBg: string;
      softBorder: string;
    };
    warning: {
      fg: string;
      bg: string;
      border: string;
      softBg: string;
      softBorder: string;
    };
    error: {
      fg: string;
      bg: string;
      border: string;
      solidBg: string;
      solidFg: string;
      softBg: string;
      softBorder: string;
    };
    neutral: {
      fg: string;
      bg: string;
      border: string;
      softBg: string;
      softBorder: string;
    };
    info: {
      fg: string;
      bg: string;
      border: string;
      softBg: string;
      softBorder: string;
    };
    primary: {
      fg: string;
      bg: string;
      border: string;
      softBg: string;
      softBorder: string;
    };
    mastered: {
      fg: string;
      bg: string;
      border: string;
      solidBg: string;
      solidFg: string;
    };
    surface: {
      base: string;
      canvas: string;
      chrome: string;
      sheet: string;
      raised: string;
      overlay: string;
      elevated: string;
      commute: string;
      media: string;
    };
    text: {
      primary: string;
      secondary: string;
      muted: string;
      onPrimary: string;
      onSuccess: string;
      onDanger: string;
      onInfo: string;
      onToast: string;
    };
    border: {
      subtle: string;
      default: string;
      strong: string;
      focus: string;
      onPrimary: string;
    };
    overlay: {
      backdrop: string;
      videoCaption: string;
      trackBg: string;
      tickMark: string;
      pressLight: string;
      pressDark: string;
      toastBg: string;
    };
  };
  stage: Record<StageId, string>;
  stageSurface: Record<StageId, StageSurfaceToken>;
  interaction: {
    hoverOpacity: number;
    activeOpacity: number;
    disabledOpacity: number;
    focusRing: string;
    focusRingWidth: number;
    focusRingOffset: number;
  };
  touchTarget: {
    min: number;
    comfortable: number;
    playButton: number;
  };
  font: {
    family: {
      sans: string;
      mono: string;
    };
    size: {
      xs: number;
      sm: number;
      md: number;
      lg: number;
      xl: number;
      hero: number;
      '2xl': number;
      '3xl': number;
    };
    weight: {
      regular: '400';
      medium: '500';
      semibold: '600';
      bold: '700';
      extrabold: '800';
    };
    lineHeight: {
      tight: number;
      normal: number;
      relaxed: number;
    };
  };
  space: {
    0: number;
    1: number;
    2: number;
    3: number;
    4: number;
    5: number;
    6: number;
    8: number;
    10: number;
    12: number;
    16: number;
  };
  radius: {
    none: number;
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    full: number;
  };
  shadow: {
    sm: ShadowToken;
    md: ShadowToken;
    lg: ShadowToken;
  };
  breakpoint: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
  };
}

export const DARK_THEME: AppTheme = {
  mode: 'dark',
  version: '0.3',
  colors: {
    success: {
      fg: PRIMITIVE.emerald[300],
      bg: PRIMITIVE.emerald[975],
      border: PRIMITIVE.emerald[500],
      solidBg: PRIMITIVE.emerald[500],
      solidFg: PRIMITIVE.emerald[950],
      softBg: 'rgba(16, 185, 129, 0.14)',
      softBorder: 'rgba(16, 185, 129, 0.40)',
    },
    warning: {
      fg: PRIMITIVE.amber[300],
      bg: PRIMITIVE.amber[950],
      border: PRIMITIVE.amber[500],
      softBg: 'rgba(245, 158, 11, 0.14)',
      softBorder: 'rgba(245, 158, 11, 0.42)',
    },
    error: {
      fg: PRIMITIVE.red[300],
      bg: PRIMITIVE.red[950],
      border: PRIMITIVE.red[500],
      solidBg: PRIMITIVE.red[600],
      solidFg: PRIMITIVE.white,
      softBg: 'rgba(239, 68, 68, 0.14)',
      softBorder: 'rgba(239, 68, 68, 0.42)',
    },
    neutral: {
      fg: PRIMITIVE.slate[400],
      bg: PRIMITIVE.navy[750],
      border: PRIMITIVE.navy[700],
      softBg: PRIMITIVE.navy[750],
      softBorder: PRIMITIVE.navy[700],
    },
    info: {
      fg: PRIMITIVE.white,
      bg: PRIMITIVE.blue[600],
      border: PRIMITIVE.blue[700],
      softBg: 'rgba(37, 99, 235, 0.18)',
      softBorder: 'rgba(96, 165, 250, 0.45)',
    },
    primary: {
      fg: PRIMITIVE.amber[975],
      bg: PRIMITIVE.amber[500],
      border: PRIMITIVE.amber[600],
      softBg: 'rgba(245, 158, 11, 0.16)',
      softBorder: 'rgba(245, 158, 11, 0.45)',
    },
    mastered: {
      fg: PRIMITIVE.amber[300],
      bg: PRIMITIVE.amber[950],
      border: PRIMITIVE.amber[400],
      solidBg: PRIMITIVE.amber[500],
      solidFg: PRIMITIVE.amber[975],
    },
    surface: {
      base: PRIMITIVE.navy[950],
      canvas: PRIMITIVE.navy[950],
      chrome: PRIMITIVE.navy[900],
      sheet: PRIMITIVE.navy[850],
      raised: PRIMITIVE.navy[800],
      overlay: PRIMITIVE.navy[750],
      elevated: PRIMITIVE.navy[750],
      commute: PRIMITIVE.emerald[975],
      media: PRIMITIVE.black,
    },
    text: {
      primary: PRIMITIVE.slate[50],
      secondary: PRIMITIVE.slate[400],
      muted: PRIMITIVE.slate[450],
      onPrimary: PRIMITIVE.amber[975],
      onSuccess: PRIMITIVE.emerald[950],
      onDanger: PRIMITIVE.white,
      onInfo: PRIMITIVE.white,
      onToast: PRIMITIVE.navy[800],
    },
    border: {
      subtle: PRIMITIVE.navy[775],
      default: PRIMITIVE.navy[700],
      strong: PRIMITIVE.navy[600],
      focus: PRIMITIVE.amber[500],
      onPrimary: 'rgba(26, 18, 6, 0.28)',
    },
    overlay: {
      backdrop: 'rgba(0, 0, 0, 0.65)',
      videoCaption: 'rgba(7, 11, 22, 0.84)',
      trackBg: 'rgba(255, 255, 255, 0.12)',
      tickMark: 'rgba(255, 255, 255, 0.28)',
      pressLight: 'rgba(255, 255, 255, 0.08)',
      pressDark: 'rgba(0, 0, 0, 0.16)',
      toastBg: PRIMITIVE.white,
    },
  },
  stage: {
    blind: PRIMITIVE.blue[400],
    zhProof: PRIMITIVE.emerald[400],
    enFocus: PRIMITIVE.amber[400],
    shadowing: PRIMITIVE.amber[500],
    internalize: PRIMITIVE.emerald[500],
    mastered: PRIMITIVE.amber[300],
  },
  stageSurface: {
    blind: {
      bg: 'rgba(96, 165, 250, 0.16)',
      border: 'rgba(96, 165, 250, 0.45)',
    },
    zhProof: {
      bg: 'rgba(52, 211, 153, 0.16)',
      border: 'rgba(52, 211, 153, 0.45)',
    },
    enFocus: {
      bg: 'rgba(251, 191, 36, 0.16)',
      border: 'rgba(251, 191, 36, 0.45)',
    },
    shadowing: {
      bg: 'rgba(245, 158, 11, 0.16)',
      border: 'rgba(245, 158, 11, 0.45)',
    },
    internalize: {
      bg: 'rgba(16, 185, 129, 0.16)',
      border: 'rgba(16, 185, 129, 0.45)',
    },
    mastered: {
      bg: PRIMITIVE.amber[950],
      border: PRIMITIVE.amber[400],
    },
  },
  interaction: {
    hoverOpacity: 0.9,
    activeOpacity: 0.8,
    disabledOpacity: 0.5,
    focusRing: PRIMITIVE.amber[500],
    focusRingWidth: 2,
    focusRingOffset: 2,
  },
  touchTarget: {
    min: 44,
    comfortable: 48,
    playButton: 64,
  },
  font: {
    family: {
      sans: 'System',
      mono: 'Menlo',
    },
    size: {
      xs: 12,
      sm: 14,
      md: 16,
      lg: 18,
      xl: 20,
      hero: 22,
      '2xl': 24,
      '3xl': 30,
    },
    weight: {
      regular: '400',
      medium: '500',
      semibold: '600',
      bold: '700',
      extrabold: '800',
    },
    lineHeight: {
      tight: 1.25,
      normal: 1.5,
      relaxed: 1.75,
    },
  },
  space: {
    0: 0,
    1: 4,
    2: 8,
    3: 12,
    4: 16,
    5: 20,
    6: 24,
    8: 32,
    10: 40,
    12: 48,
    16: 64,
  },
  radius: {
    none: 0,
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    full: 9999,
  },
  shadow: {
    sm: {
      elevation: 2,
      shadowColor: PRIMITIVE.black,
      shadowOpacity: 0.18,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
    },
    md: {
      elevation: 6,
      shadowColor: PRIMITIVE.black,
      shadowOpacity: 0.28,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    lg: {
      elevation: 12,
      shadowColor: PRIMITIVE.black,
      shadowOpacity: 0.42,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 10 },
    },
  },
  breakpoint: {
    sm: 375,
    md: 768,
    lg: 1024,
    xl: 1280,
  },
};
