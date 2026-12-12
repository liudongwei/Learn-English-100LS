// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const localRules = require('./scripts/eslint-rules/no-hardcoded-color.cjs');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // Hardcoded-color gate (decision v1/v4): component/business files only.
    // src/theme/** is exempt — tokens.ts is generated, theme.ts is the primitive consumer.
    // v1 legacy screens (PlayerScreen/SceneListScreen/WeakCuesModal/MediaSetupModal/MediaEngines)
    // are exempt UNTIL rewritten per the v2 component spec — their hardcoded colors are tracked
    // rewrite debt, not new violations; the gate is fully enforced on every new/rewritten file.
    // v2 route screens (app/) are gated from day one; src/ legacy screens stay exempt until rewritten.
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: [
      'src/theme/**',
      'src/components/PlayerScreen.tsx',
      'src/components/SceneListScreen.tsx',
      'src/components/WeakCuesModal.tsx',
      'src/components/MediaSetupModal.tsx',
      'src/components/MediaEngines.tsx',
    ],
    plugins: { 'local-rules': localRules },
    rules: {
      'local-rules/no-hardcoded-color': 'error',
    },
  },
]);
