// Busca global: procura em projetos, clientes, financeiro, chat, serviços e equipe de uma vez.
import { Router } from 'express';
import { query } from '../../config/db.js';
import { asyncHandler } from '../../utils/http.js';
import { like } from '../../utils/format.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) return res.json({ projects: [], clients: [], transactions: [], messages: [], services: [], members: [] });
  const term = like(q);
  const [projects, clients, transactions, messages, services, members] = await Promise.all([
    query(`SELECT p.id, p.title, p.status, p.deadline, c.name AS client_name FROM projects p
           JOIN clients c ON c.id = p.client_id
           WHERE p.title ILIKE $1 OR c.name ILIKE $1 OR p.notes ILIKE $1 ORDER BY p.id DESC LIMIT 8`, [term]),
    query(`SELECT id, name, company, email, phone FROM clients
           WHERE name ILIKE $1 OR company ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1 OR tax_id ILIKE $1
           ORDER BY name LIMIT 8`, [term]),
    query(`SELECT id, kind, description, amount, status, COALESCE(paid_on, due_date) AS ref_date FROM transactions
           WHERE description ILIKE $1 OR category ILIKE $1 ORDER BY COALESCE(paid_on, due_date) DESC LIMIT 8`, [term]),
    query(`SELECT m.id, m.channel_id, m.body, m.created_at, ch.name AS channel_name, tm.name AS author_name
           FROM chat_messages m JOIN chat_channels ch ON ch.id = m.channel_id JOIN team_members tm ON tm.id = m.author_id
           WHERE m.deleted_at IS NULL AND m.body ILIKE $1 ORDER BY m.id DESC LIMIT 8`, [term]),
    query(`SELECT id, name, slug FROM services WHERE name ILIKE $1 OR description ILIKE $1 ORDER BY position LIMIT 5`, [term]),
    query(`SELECT id, name, job_title FROM team_members WHERE active AND (name ILIKE $1 OR job_title ILIKE $1) LIMIT 5`, [term]),
  ]);
  res.json({ projects, clients, transactions, messages, services, members });
}));

export default router;
