// Monta a aplicação Express: segurança básica, login e rotas da API.
// Usada de dois jeitos: na Vercel (api/index.js exporta o app como função) e no computador (src/index.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { currentMember, requireAppHeader, requireAuth } from './middleware/guard.js';
import auth from './modules/auth/routes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { pool } from './config/db.js';
import { jobsRouter } from './jobs/index.js';
import { ensureMigrated } from './db/migrate.js';
import { asyncHandler } from './utils/http.js';

import members from './modules/members/routes.js';
import services from './modules/services/routes.js';
import clients from './modules/clients/routes.js';
import prospects from './modules/prospects/routes.js';
import projects from './modules/projects/routes.js';
import finance from './modules/finance/routes.js';
import recurring from './modules/recurring/routes.js';
import chat from './modules/chat/routes.js';
import attachments from './modules/attachments/routes.js';
import documents from './modules/documents/routes.js';
import notifications from './modules/notifications/routes.js';
import auditLog from './modules/audit/routes.js';
import search from './modules/search/routes.js';
import dashboard from './modules/dashboard/routes.js';
import calendar from './modules/calendar/routes.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // atrás do proxy da hospedagem (HTTPS, IP real)
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  // ---------- API ----------
  const api = express.Router();
  api.get('/health', async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  });
  // Atualizações do banco aplicadas sozinhas (uma vez por servidor/função)
  api.use(asyncHandler(async (req, res, next) => { await ensureMigrated(pool); next(); }));
  api.use('/jobs', jobsRouter);   // rotina diária (Cron da Vercel, protegida por CRON_SECRET)
  api.use(currentMember);         // lê o cookie de sessão → req.member
  api.use(requireAppHeader);      // proteção contra CSRF
  api.use('/auth', auth);         // login, logout, trocar senha (públicas ou com checagem própria)
  api.use(requireAuth);           // daqui para baixo, só com login (e respeitando o perfil)

  api.use('/members', members);
  api.use('/services', services);
  api.use('/clients', clients);
  api.use('/prospects', prospects);
  api.use('/projects', projects);
  api.use('/finance', finance);
  api.use('/recurring', recurring);
  api.use('/chat', chat);
  api.use('/attachments', attachments);
  api.use('/documents', documents);
  api.use('/notifications', notifications);
  api.use('/audit', auditLog);
  api.use('/search', search);
  api.use('/dashboard', dashboard);
  api.use('/calendar', calendar);
  api.use((req, res) => res.status(404).json({ error: 'Rota não encontrada' }));

  app.use('/api', api);

  // ---------- Site (React compilado) ----------
  // Na Vercel o site é entregue pela própria Vercel; isto só vale ao rodar com "npm start" no computador.
  const dist = path.resolve(here, '../../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    // Qualquer rota que não seja da API abre o index.html (o React cuida da navegação)
    app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
