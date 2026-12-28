import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'test-results', 'playwright-report']),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/**/*.tsx'],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    // The domain layer stays pure: no UI, no storage, nothing outside itself.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
              message: 'Domain is UI-free.',
            },
            {
              regex: '^(\\.\\./)+(app|document|features|i18n|storage|ui)/',
              message: 'Domain must not depend on outer layers.',
            },
          ],
        },
      ],
    },
  },
  {
    // Client-facing output may only see the ClientQuote projection, never internal costs.
    files: [
      'src/{document,client-html}/**/*.{ts,tsx}',
      'src/features/compare/ComparisonView.tsx',
      'src/features/present/Presentation.tsx',
    ],
    ignores: ['src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex:
                'domain/(quote|pricing|margin|negotiation|library|workspace|backup|migrate|job|payments|reports|actuals|scorecard|hourly-rate|coach|testing/.*)(\\.ts)?$',
              message:
                'Render from ClientQuote (domain/client-quote) so internal costs cannot leak.',
            },
          ],
        },
      ],
    },
  },
]);
