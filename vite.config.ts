/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const REPO_BASE = '/habit-tracker-for-two/';

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  base:
    process.env.VITE_BASE_PATH ??
    (command === 'serve' ? '/' : REPO_BASE),
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', 'dist', 'e2e'],
  },
}));
