import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const PLATFORM_ACCESS_MESSAGE =
  'Only app/src/platform/tizen-adapter.ts may access the Tizen globals (AGENTS.md).';

export default defineConfig(
  {
    // .claude/ holds other agents' worktrees; evidence/ is raw local data.
    ignores: ['dist/', 'build/', 'coverage/', '.claude/', 'evidence/'],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      // Numbers in template literals are common in diagnostics (e.g. `${width}x${height}`).
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['app/src/**/*.ts'],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    // Enforces the platform boundary: everything else goes through MonitorPlatform.
    files: ['app/src/**/*.ts'],
    ignores: ['app/src/platform/tizen-adapter.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'tizen', message: PLATFORM_ACCESS_MESSAGE },
        { name: 'webapis', message: PLATFORM_ACCESS_MESSAGE },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'window', property: 'tizen', message: PLATFORM_ACCESS_MESSAGE },
        { object: 'window', property: 'webapis', message: PLATFORM_ACCESS_MESSAGE },
        { object: 'globalThis', property: 'tizen', message: PLATFORM_ACCESS_MESSAGE },
        { object: 'globalThis', property: 'webapis', message: PLATFORM_ACCESS_MESSAGE },
        { object: 'self', property: 'tizen', message: PLATFORM_ACCESS_MESSAGE },
        { object: 'self', property: 'webapis', message: PLATFORM_ACCESS_MESSAGE },
      ],
    },
  },
  {
    // Plain JS tooling (this file, scripts/) runs in Node and is not part of a TS project.
    files: ['**/*.{js,mjs,cjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: {
      globals: globals.node,
    },
  },
);
