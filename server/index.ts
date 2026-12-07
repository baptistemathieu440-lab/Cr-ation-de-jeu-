import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { Server } from 'socket.io';
import { MISSIONS } from '../src/shared/missions';
import { sanitizeName } from '../src/shared/protocol';
import { Leaderboard } from './leaderboard';
import { RoomManager } from './rooms';

/**
 * Serveur de jeu : Socket.IO (parties multijoueur) + API du classement + fichiers du jeu (dossier dist/).
 * Un seul processus suffit pour héberger tout le jeu.
 */
export function startServer(port = Number(process.env.PORT) || 3001, opts: { dataFile?: string | null; quiet?: boolean } = {}) {
  const distDir = resolve(process.cwd(), 'dist');
  const board = new Leaderboard(opts.dataFile === undefined ? resolve(process.cwd(), 'server/data/leaderboard.json') : opts.dataFile);
  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  };

  const json = (res: ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' });
    res.end(JSON.stringify(body));
  };

  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'OPTIONS') return json(res, 204, {});
    if (url.pathname === '/api/health') return json(res, 200, { ok: true, rooms: manager.rooms.size });
    if (url.pathname === '/api/leaderboard') return json(res, 200, board.all());
    if (url.pathname === '/api/score' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 4000) req.destroy();
      });
      req.on('end', () => {
        try {
          const d = JSON.parse(body);
          const score = Math.round(Number(d.score));
          const stars = Math.round(Number(d.stars));
          if (!MISSIONS.some((m) => m.id === d.missionId) || !(score >= 0 && score <= 20000) || !(stars >= 0 && stars <= 3)) return json(res, 400, { ok: false });
          board.add({ missionId: d.missionId, score, stars, players: [sanitizeName(d.name)], mode: 'solo', date: Date.now() });
          json(res, 200, { ok: true });
        } catch {
          json(res, 400, { ok: false });
        }
      });
      return;
    }
    // fichiers statiques du jeu
    if (!existsSync(distDir)) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Serveur CRISIS COMMAND actif. Lancez « npm run build » pour servir aussi le jeu.');
    }
    let file = normalize(join(distDir, decodeURIComponent(url.pathname)));
    if (!file.startsWith(distDir)) {
      res.writeHead(403);
      return res.end();
    }
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(distDir, 'index.html');
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(readFileSync(file));
  };

  const http = createServer(handler);
  const io = new Server(http, { cors: { origin: '*' }, pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 1e5 });
  const manager = new RoomManager(io, board);
  http.listen(port, () => {
    if (!opts.quiet) console.log(`CRISIS COMMAND – serveur prêt sur http://localhost:${port}`);
  });
  return { http, io, manager, board, close: () => new Promise<void>((r) => { io.close(); http.close(() => r()); }) };
}

// lancement direct (npm start / npm run dev:server)
if (process.argv[1] && /server[\\/]index\.ts$/.test(process.argv[1])) startServer();
