import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['src/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['@shared-ui/*', '@desktop/*', '@mobile/*', '**/shared-ui/**', '**/platforms/**'],
            message: 'Core layer must stay headless and platform-agnostic.',
          },
        ],
      }],
    },
  },
  {
    files: ['src/shared-ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['@desktop/*', '@mobile/*', '**/platforms/**'],
            message: 'Shared UI primitives cannot import platform code.',
          },
        ],
      }],
    },
  },
  {
    files: ['src/platforms/desktop/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['@mobile/*', '**/platforms/mobile/**'],
            message: 'Desktop platform cannot import Mobile platform.',
          },
        ],
      }],
    },
  },
  {
    files: ['src/platforms/mobile/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['@desktop/*', '**/platforms/desktop/**'],
            message: 'Mobile platform cannot import Desktop platform.',
          },
        ],
      }],
    },
  },
])
