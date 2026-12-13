import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
export default tseslint.config(
  { ignores: ['**/dist/**', '**/generated/**', '**/node_modules/**', 'apps/customer-mobile/**', 'apps/admin-flutter/**', 'packages/mahendra_api/**', 'tools/blackbox/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['apps/**/*.{ts,tsx}'], languageOptions: { globals: { ...globals.node, ...globals.browser } }, rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
);
