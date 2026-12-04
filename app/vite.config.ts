import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/**
 * 校准用参考帧：只在开发服务器（command === 'serve'）里把
 * handoff-assets/reference/ 映射到 /__calibration__/。
 * vite build 不包含这些文件，产品绑定也不允许引用这个路径（design：校准用参考帧）。
 */
function calibrationReferencePlugin(): Plugin {
  const referenceRoot = path.resolve(projectRoot, 'handoff-assets', 'reference');
  return {
    name: 'hearth-calibration-reference',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__calibration__', (req, res) => {
        const rawPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
        const file = path.resolve(referenceRoot, '.' + rawPath);
        const inside = file.startsWith(referenceRoot + path.sep);
        if (!inside || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : 'image/png');
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), calibrationReferencePlugin()],
});
