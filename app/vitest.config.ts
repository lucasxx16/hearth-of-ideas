import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
    environment: 'node',
    // 单次执行（npm test = vitest --run），任一断言失败即以非零退出码结束（Requirement 17.6）
    watch: false,
  },
});
