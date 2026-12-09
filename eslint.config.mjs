import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import nodeSecurity from 'eslint-plugin-node-security';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/naming-convention': 'warn',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'curly': 'warn',
      'eqeqeq': 'warn',
      'no-throw-literal': 'warn',
    },
  },
  {
    plugins: { 'node-security': nodeSecurity },
    rules: {
      'node-security/require-stream-error-handler': 'error',
    },
  },
  {
    ignores: [
      'node_modules/**',
      'out/**',
      'crossnote/**',
      // What `pnpm run-in-browser` and `pnpm test:web` download into the
      // repository: VS Code for the Web itself.
      '.vscode-test/**',
      '.vscode-test-web/**',
      '**/*.d.ts',
      'build.js',
      'gulpfile.js',
      'eslint.config.mjs',
      'test/**',
      'media/**',
      'prettier.config.js',
    ],
  },
);
