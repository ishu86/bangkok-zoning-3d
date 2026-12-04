import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  optimizeDeps: { exclude: ['maplibre-gl'] },
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
});
