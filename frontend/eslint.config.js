// SPDX-License-Identifier: AGPL-3.0-or-later
import js from '@eslint/js';
import globals from 'globals';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';
import reactRefreshPlugin from 'eslint-plugin-react-refresh';
import jsxA11yPlugin from 'eslint-plugin-jsx-a11y';

export default [
  // Ignore patterns
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.vite/**', 'vitest.config.ts', 'eslint.config.js', 'postcss.config.js', 'vite.config.js'] },

  // Base config for all TS/TSX files
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parser: tsParser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      'react': reactPlugin,
      'react-hooks': reactHooksPlugin,
      'react-refresh': reactRefreshPlugin,
      'jsx-a11y': jsxA11yPlugin,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      // Spread recommended rules
      ...js.configs.recommended.rules,
      ...tsPlugin.configs.recommended.rules,
      ...reactPlugin.configs.recommended.rules,
      ...reactPlugin.configs['jsx-runtime'].rules,
      ...jsxA11yPlugin.configs.recommended.rules,

      // React hooks (v5 exports rules directly)
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',

      // Disable no-undef for TS (TypeScript handles this via type checking)
      'no-undef': 'off',

      // Project rules
      // Q4: PHYSICAL count (comments and blanks included) — what a reader actually scrolls.
      'max-lines': ['error', { max: 300 }],
      'max-lines-per-function': ['warn', { max: 250 }],
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'react/prop-types': 'off',
      'jsx-a11y/label-has-associated-control': 'off',
      'jsx-a11y/click-events-have-key-events': 'off',
      'jsx-a11y/no-static-element-interactions': 'off',
      'jsx-a11y/no-noninteractive-tabindex': 'off',
    },
  },

  // Override: models.ts exempt from max-lines
  {
    files: ['src/types/models.ts'],
    rules: { 'max-lines': 'off' },
  },

  // Override (Q4, documented debt): the two canvas stores are still above 300 physical
  // lines. They belong to the canvas chantier (node identity / layout — a zone with bug
  // history), so their split is deferred rather than rushed. Do not add files here.
  {
    files: ['src/stores/canvasStore.ts', 'src/stores/canvasBuildNodes.ts'],
    rules: { 'max-lines': 'off' },
  },

  // Override: test files exempt from max-lines and no-explicit-any
  {
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
    rules: { 'max-lines': 'off', '@typescript-eslint/no-explicit-any': 'off' },
  },
];
