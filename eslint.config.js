import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', 'node_modules/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['packages/engine/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'Date', 'process'],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Engine must be deterministic: use the seeded RNG.',
        },
        {
          object: 'Date',
          property: 'now',
          message: 'Engine must be deterministic: time comes in on actions.',
        },
      ],
    },
  },
);
