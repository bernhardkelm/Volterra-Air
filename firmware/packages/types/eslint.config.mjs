import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },

  // JS files (if any)
  {
    files: ['**/*.js', '**/*.mjs', '**/*.cjs'],
    ...js.configs.recommended,
    languageOptions: { sourceType: 'module', globals: globals.node },
    rules: { 'no-console': 'off', 'prefer-arrow-callback': 'warn' },
  },

  // TypeScript files
  ...tseslint.config({
    files: ['**/*.ts', '**/*.tsx'],
    extends: [...tseslint.configs.recommendedTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      globals: globals.node,
    },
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
  }),

  eslintConfigPrettier,
  { rules: { curly: ['error', 'all'] } },
];
