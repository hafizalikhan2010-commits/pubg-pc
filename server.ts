import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GameServer } from './server/gameServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);

  const gameServer = new GameServer(httpServer);
  await gameServer.start();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      game: 'Suncrest Royale',
      playersOnline: gameServer.getPlayerCount(),
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Suncrest Royale] Authoritative server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[Suncrest Royale] Failed to start server:', err);
  process.exit(1);
});
