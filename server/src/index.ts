import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { Server } from 'socket.io';
import { MEDIA_DIR, PORT, PUBLIC_DIR } from './config';
import { engine } from './game/engine';
import { rememberHost } from './network';
import { api } from './routes/admin';

async function main() {
  const app = express();
  app.use(rememberHost);
  app.use(express.json());
  app.use('/api', api);
  app.use('/media', express.static(MEDIA_DIR, { maxAge: '1h' }));

  // Application Angular (build de production) + retour sur index.html pour les routes /tele, /admin…
  if (fs.existsSync(PUBLIC_DIR)) {
    app.use(express.static(PUBLIC_DIR));
    app.get(/^\/(?!api|media|socket\.io).*/, (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
  }

  const server = http.createServer(app);
  // Ping rapproché : une déconnexion de téléphone est détectée en ~10 s au lieu de ~45 s.
  const io = new Server(server, { pingInterval: 5000, pingTimeout: 5000 });

  await engine.init(io);
  io.on('connection', (socket) => engine.handleConnection(socket));

  server.listen(PORT, '0.0.0.0', () => console.log(`Quizz de Noël prêt sur http://0.0.0.0:${PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
