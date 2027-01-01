import { createTheme, CSSVariablesResolver, rem } from '@mantine/core';

const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export const theme = createTheme({
  fontFamily: font,
  primaryColor: 'cyan',
  primaryShade: { light: 9, dark: 9 },
  defaultGradient: { from: 'blue', to: 'cyan', deg: 90 },
  defaultRadius: 'md',
  cursorType: 'pointer',
  respectReducedMotion: true,
  colors: {
    dark: [
      '#efefef',
      '#c9cccf',
      '#adb3b8',
      '#8a9095',
      '#3d4144',
      '#33373a',
      '#262626',
      '#1f1f1f',
      '#1a1a1a',
      '#141414',
    ],
  },
  headings: {
    fontFamily: font,
    fontWeight: '720',
    textWrap: 'balance',
    sizes: {
      h1: { fontSize: 'clamp(2.1rem, 6vw, 3.4rem)', lineHeight: '1.12' },
      h2: { fontSize: 'clamp(1.5rem, 3.6vw, 2rem)', lineHeight: '1.12' },
      h3: { fontSize: rem(20), lineHeight: '1.2' },
      h4: { fontSize: rem(18), lineHeight: '1.3' },
    },
  },
  components: {
    Card: { defaultProps: { radius: 14, shadow: 'none' } },
  },
});

/** Mantine takes its colours from public/site/style.css, which already knows light from dark. */
const shared = {
  '--mantine-color-body': 'var(--page)',
  '--mantine-color-text': 'var(--ink)',
  '--mantine-color-dimmed': 'var(--soft)',
  '--mantine-color-anchor': 'var(--accent)',
  '--mantine-color-default': 'var(--surface)',
  '--mantine-color-default-border': 'var(--line)',
  '--mantine-color-error': 'var(--bad)',
  '--mantine-color-cyan-light-color': 'var(--accent)',
};
export const siteColors: CSSVariablesResolver = () => ({
  variables: {},
  light: shared,
  dark: shared,
});
