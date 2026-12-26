import { defineConfig } from 'vitest/config';
export default defineConfig({ define: { __DEMO__: 'false' }, test: { include: ['packages/*/test/**/*.test.ts', 'apps/web/test/*.test.ts', 'netlify/tests/*.test.ts'] } });
