import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths let the build run from any sub-path (e.g. GitHub Pages).
  base: './',
  plugins: [react(), tailwindcss()],
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      include: [
        'src/{domain,storage}/**/*.ts',
        'src/document/{color,lines,paginate,pdf-title}.ts',
        'src/features/workspace/store.ts',
        'src/features/editor/session.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/domain/testing/**'],
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
