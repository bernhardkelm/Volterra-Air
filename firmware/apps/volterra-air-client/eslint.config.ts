import { globalIgnores } from 'eslint/config';
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import pluginVue from 'eslint-plugin-vue';
import skipFormatting from '@vue/eslint-config-prettier/skip-formatting';

export default defineConfigWithVueTs(
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,tsx,vue}'],
    rules: {
      'prefer-arrow-callback': 'warn',
      '@typescript-eslint/consistent-type-imports': 'warn',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',

      // Prefer const over let when not reassigned
      'prefer-const': 'error',

      // Disallow unused variables (but allow _underscore as intentional unused)
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],

      // Disallow console.log in production (warn in dev)
      'no-console': process.env.NODE_ENV === 'production' ? 'error' : 'warn',

      // Disallow var completely
      'no-var': 'error',

      // Require strict equality
      eqeqeq: ['error', 'always'],
    },
  },

  globalIgnores([
    '**/dist/**',
    '**/dist-ssr/**',
    '**/coverage/**',
    'eslint.config.*',
    'vite.config.*',
  ]),

  pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,
  skipFormatting,
  { rules: { curly: ['error', 'all'] } },

  // Shared type package support
  {
    name: 'app/tsconfig-root',
    files: ['**/*.{ts,mts,tsx,vue}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        // ensure Vue SFCs are parsed correctly
        extraFileExtensions: ['.vue'],
      },
    },
  },
);
