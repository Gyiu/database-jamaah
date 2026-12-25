import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/client/setup.js'],
    include: ['tests/client/**/*.test.{js,jsx}'],
  },
});
