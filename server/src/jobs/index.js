// Rotinas automáticas: gerar mensalidades e criar avisos de prazos/pagamentos.
//
// Na Vercel não existe servidor ligado o tempo todo, então as rotinas rodam:
//  1) uma vez por dia, pelo Cron da Vercel (vercel.json → GET /api/jobs/run);
//  2) quando alguém abre o sistema e a última execução daquela função tiver mais de 30 min.
// No seu computador (npm run dev:server) também rodam a cada hora.
// Rodar várias vezes é seguro: nada é duplicado.
import { Router } from 'express';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { generateRecurring } from '../modules/recurring/service.js';
import { runDeadlineChecks } from '../modules/notifications/service.js';
import { asyncHandler, HttpError } from '../utils/http.js';

let lastRun = 0;
let running = null;

export function runJobs() {
  if (running) return running;
  running = (async () => {
    try {
      const charges = await generateRecurring();
      const notes = await runDeadlineChecks();
      await pool.query('DELETE FROM sessions WHERE expires_at < now()'); // limpa logins vencidos
      if (charges || notes) console.log(`[rotinas] ${charges} mensalidade(s) e ${notes} aviso(s) criados`);
      return { charges, notes };
    } catch (err) {
      console.error('[rotinas] falhou:', err.message);
      return { error: err.message };
    } finally {
      lastRun = Date.now();
      running = null;
    }
  })();
  return running;
}

// Na Vercel é preciso ESPERAR terminar (a função "congela" depois da resposta).
export function runJobsIfStale() {
  if (Date.now() - lastRun > 30 * 60 * 1000) return runJobs();
  return Promise.resolve(null);
}

export function startJobs() {
  runJobs();
  setInterval(runJobs, 60 * 60 * 1000).unref();
}

// Rota chamada pelo Cron da Vercel. Ela manda "Authorization: Bearer <CRON_SECRET>".
export const jobsRouter = Router();
jobsRouter.get('/run', asyncHandler(async (req, res) => {
  const expected = env.cronSecret ? `Bearer ${env.cronSecret}` : null;
  const got = req.get('authorization') || '';
  const ok = expected && got.length === expected.length
    && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  if (!ok) throw new HttpError(401, 'Não autorizado');
  res.json(await runJobs());
}));
