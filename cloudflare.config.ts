import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './worker/index.js' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'database-bangsal-timur',
    entrypoint,
    compatibilityDate: '2026-12-25',
    compatibilityFlags: ['nodejs_compat'],
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true, headSamplingRate: 0.05 },
      issues: { enabled: true },
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      DB: bindings.d1({
        id: '510d7e5f-a6d0-4a98-8fcb-d44debde4a43',
        name: 'database-bangsal-timur-db',
      }),
    },
  },
});
