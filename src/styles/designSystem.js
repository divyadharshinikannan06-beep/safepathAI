/**
 * Centralized SafePath AI Design System Tokens
 *
 * All core palette colors, typography definitions, spacing scales,
 * radii, and motion parameters are defined here as a single source of truth.
 */

export const colors = {
  warmIvory: '#FAF9F6',
  pastelSage: '#DCE9DF',
  softLavender: '#E8E1F4',
  pastelPeach: '#F6DDD2',
  mutedGreen: '#719782',
  darkForest: '#263B35',
  darkForestMuted: '#465E56',
  whiteSurface: '#FFFFFF',
  borderSubtle: '#E3EAE5',
  dangerSoft: '#B4534B',
  emergencyAccent: '#C65D5D',
  emergencyTint: '#FBF0EE',
}

export const typography = {
  fontFamily: {
    sans: "'Manrope', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  scale: {
    caption: '0.75rem', // 12px
    bodySm: '0.875rem', // 14px
    body: '1rem', // 16px
    titleSm: '1.125rem', // 18px
    titleMd: '1.375rem', // 22px
    brand: '1.625rem', // 26px
  },
  weight: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
}

export const spacing = {
  xs: '0.25rem', // 4px
  sm: '0.5rem', // 8px
  md: '1rem', // 16px
  lg: '1.5rem', // 24px
  xl: '2rem', // 32px
  xxl: '3rem', // 48px
}

export const radii = {
  sm: '0.625rem', // 10px
  md: '0.875rem', // 14px
  lg: '1.25rem', // 20px
  pill: '9999px',
}

export const motion = {
  splashDurationMs: 2000,
  entranceDurationMs: 480,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
}

export const designSystem = {
  colors,
  typography,
  spacing,
  radii,
  motion,
}
