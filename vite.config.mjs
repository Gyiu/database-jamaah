import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(async ({ mode }) => {
  const isDesktopOrLocal = mode === 'desktop' || mode === 'local';
  const plugins = [react(), tailwindcss()];
  if (!isDesktopOrLocal) {
    const { cloudflare } = await import('@cloudflare/vite-plugin');
    plugins.push(cloudflare());
  }

  return {
    plugins,
    environments: isDesktopOrLocal
      ? undefined
      : {
          ssr: {
            build: {
              commonjsOptions: {
                include: [/server[\\/]/, /node_modules/],
              },
            },
          },
        },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:3001',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
