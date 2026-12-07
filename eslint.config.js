import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'dist-e2e']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      // Помилки (error) — лише реальні баги: no-undef, дублікати ключів, хуки поза компонентом.
      // Стильові правила й нові правила React Compiler — попередження: їх виправляємо поступово,
      // щоб лінтер можна було тримати "зеленим" у CI.
      'no-unused-vars': 'warn',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'react-refresh/only-export-components': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
    },
  },
  // Cloud Functions і конфіги — Node (CommonJS)
  {
    files: ['functions/**/*.js', 'vite.config.js', 'tests/**/*.{js,mjs,cjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
  // Service worker
  {
    files: ['public/**/*.js'],
    languageOptions: { globals: { ...globals.serviceworker, firebase: 'readonly' } },
  },
])
