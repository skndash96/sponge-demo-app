import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { coverage: { include: ['src/**/*.js', 'scripts/migrate.js'], reporter: ['text', 'lcov'], thresholds: { lines: 80 } } } });
