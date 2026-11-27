// Calendário: prazos de projetos, prazos de etapas e vencimentos de pagamentos pendentes.
import { Router } from 'express';
import { query } from '../../config/db.js';
import { asyncHandler, bad, optDate } from '../../utils/http.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const from = optDate('Data inicial')(req.query.from);
  const to = optDate('Data final')(req.query.to);
  if (!from || !to) throw bad('Informe from e to (AAAA-MM-DD)');
  res.json(await query(`
    SELECT 'project' AS type, p.id, p.id AS project_id, p.title AS label, p.deadline AS date,
           p.status, p.service_id, NULL::numeric AS amount, NULL::text AS kind
    FROM projects p
    WHERE p.deadline BETWEEN $1 AND $2
    UNION ALL
    SELECT 'step', i.id, p.id, i.title || ' — ' || p.title, i.due_date,
           CASE WHEN i.done THEN 'done' ELSE 'open' END, p.service_id, NULL, NULL
    FROM project_checklist_items i JOIN projects p ON p.id = i.project_id
    WHERE i.due_date BETWEEN $1 AND $2
    UNION ALL
    SELECT 'payment', t.id, t.project_id, t.description, t.due_date, t.status, t.service_id, t.amount, t.kind
    FROM transactions t
    WHERE t.status = 'pending' AND t.due_date BETWEEN $1 AND $2
    ORDER BY date, type`, [from, to]));
}));

export default router;
