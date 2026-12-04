import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx,mjs}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // `motion` se usa como <motion.div>, que esta regla no sabe ver.
      'no-unused-vars': ['error', { varsIgnorePattern: '^(motion$|[A-Z_])' }],
      // Los hooks y contextos viven junto a sus componentes a propósito.
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    files: ['api/**', 'db/**', 'tests/**', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
])
