import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Server } from 'socket.io';
import { RoomManager } from './rooms';

/** Serveur : Socket.IO (parties) + fichiers du jeu (dossier dist/). */
export function startServer(port = Number(process.env.PORT) || 3001, opts: { quiet?: boolean } = {}) {
  const distDir = resolve(process.cwd(), 'dist');
  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  };
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      return res.end(JSON.stringify({ ok: true, rooms: manager.rooms.size }));
    }
    if (!existsSync(distDir)) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Serveur COUP D’POÊLE actif. Lancez « npm run build » pour servir aussi le jeu.');
    }
    let file = normalize(join(distDir, decodeURIComponent(url.pathname)));
    if (!file.startsWith(distDir)) {
      res.writeHead(403);
      return res.end();
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(distDir, 'index.html');
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': file.includes(join('dist', 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(readFileSync(file));
  };
  const http = createServer(handler);
  const io = new Server(http, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 1e5 });
  const manager = new RoomManager(io);
  http.listen(port, () => {
    if (!opts.quiet) console.log(`COUP D’POÊLE – serveur prêt sur http://localhost:${port}`);
  });
  return {
    http, io, manager,
    close: () => new Promise<void>((r) => {
      manager.close();
      io.close();
      http.close(() => r());
    }),
  };
}

if (process.argv[1] && /server[\\/]index\.ts$/.test(process.argv[1])) startServer();
