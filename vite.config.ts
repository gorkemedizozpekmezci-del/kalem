import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Offers the script of the file for clients as text. It is bundled on its own, because the file
 * has to work without a network and cannot load anything.
 */
function clientScript(): Plugin {
  const id = 'virtual:client-script';
  const entry = fileURLToPath(new URL('./src/client-html/script.ts', import.meta.url));
  return {
    name: 'client-script',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    async load(resolved) {
      if (resolved !== `\0${id}`) return;
      const result = await build({
        configFile: false,
        logLevel: 'warn',
        publicDir: false,
        build: {
          write: false,
          // Clients may have older browsers than authors.
          target: 'es2020',
          minify: true,
          lib: { entry, formats: ['iife'], name: 'quote' },
        },
      });
      const chunks = [result]
        .flat()
        .flatMap((built) => ('output' in built ? built.output : []))
        .filter((file) => file.type === 'chunk');
      for (const module of chunks.flatMap((chunk) => chunk.moduleIds)) this.addWatchFile(module);
      return `export default ${JSON.stringify(chunks.map((chunk) => chunk.code).join('\n'))};`;
    },
  };
}

export default defineConfig({
  // Relative asset paths let the build run from any sub-path (e.g. GitHub Pages).
  base: './',
  plugins: [react(), tailwindcss(), clientScript()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries change less often than the app, so browsers can keep them for longer.
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] },
      },
    },
  },
  test: {
    // The random tests take well under a second, but many times that on a busy machine.
    testTimeout: 20_000,
    include: ['src/**/*.test.ts'],
    coverage: {
      include: [
        'src/{domain,storage}/**/*.ts',
        'src/document/{color,lines,paginate,pdf-title,text}.ts',
        'src/client-html/{choice,file,html}.ts',
        'src/features/workspace/store.ts',
        'src/features/editor/session.ts',
        'src/features/follow-up/message.ts',
      ],
      exclude: ['src/**/*.test.ts', 'src/domain/testing/**'],
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
