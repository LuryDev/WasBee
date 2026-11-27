// Números do dashboard. Período padrão: últimos 12 meses (do dia 1º de 11 meses atrás até hoje).
import { Router } from 'express';
import { query, one, TODAY_SQL } from '../../config/db.js';
import { asyncHandler, optDate } from '../../utils/http.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const from = optDate('Data inicial')(req.query.from);
  const to = optDate('Data final')(req.query.to);
  const range = await one(`
    SELECT COALESCE($1::date, (date_trunc('month', ${TODAY_SQL}) - INTERVAL '11 months')::date) AS from,
           COALESCE($2::date, ${TODAY_SQL}) AS to`, [from, to]);
  const P = [range.from, range.to];

  const [totals, pending, months, revenue, byService, byStatus, deadlines, latest, counts] = await Promise.all([
    // Entradas, investimentos, despesas e saldo do período (só o que já foi pago)
    one(`SELECT
           COALESCE(SUM(amount) FILTER (WHERE kind = 'income'), 0) AS income,
           COALESCE(SUM(amount) FILTER (WHERE kind = 'investment'), 0) AS investment,
           COALESCE(SUM(amount) FILTER (WHERE kind = 'expense'), 0) AS expense
         FROM transactions WHERE status = 'paid' AND paid_on BETWEEN $1 AND $2`, P),
    // Pendências gerais (independem do período)
    one(`SELECT
           COALESCE(SUM(amount) FILTER (WHERE kind = 'income'), 0) AS receivable,
           COALESCE(SUM(amount) FILTER (WHERE kind = 'income' AND due_date < ${TODAY_SQL}), 0) AS receivable_overdue,
           COALESCE(SUM(amount) FILTER (WHERE kind <> 'income'), 0) AS payable
         FROM transactions WHERE status = 'pending'`),
    // Lista de meses do período (para o gráfico não "pular" meses sem receita)
    query(`SELECT to_char(m, 'YYYY-MM') AS month
           FROM generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), INTERVAL '1 month') m`, P),
    // Receita por serviço e por mês
    query(`SELECT to_char(date_trunc('month', paid_on), 'YYYY-MM') AS month, service_id, SUM(amount) AS total
           FROM transactions WHERE kind = 'income' AND status = 'paid' AND paid_on BETWEEN $1 AND $2
           GROUP BY 1, 2 ORDER BY 1`, P),
    // Receita total por serviço no período
    query(`SELECT t.service_id, s.name, s.color, SUM(t.amount) AS total
           FROM transactions t LEFT JOIN services s ON s.id = t.service_id
           WHERE t.kind = 'income' AND t.status = 'paid' AND t.paid_on BETWEEN $1 AND $2
           GROUP BY 1, 2, 3 ORDER BY total DESC`, P),
    query('SELECT status, COUNT(*) AS count FROM projects GROUP BY status'),
    // Prazos: atrasados + próximos 14 dias
    query(`SELECT p.id, p.title, p.deadline, p.status, p.service_id, c.name AS client_name, s.name AS service_name, s.color AS service_color,
                  (p.deadline - ${TODAY_SQL}) AS days_left
           FROM projects p JOIN clients c ON c.id = p.client_id JOIN services s ON s.id = p.service_id
           WHERE p.status NOT IN ('delivered','paused') AND p.deadline IS NOT NULL
             AND p.deadline <= ${TODAY_SQL} + 14
           ORDER BY p.deadline LIMIT 12`),
    query(`SELECT t.id, t.kind, t.description, t.amount, t.status, t.due_date, t.paid_on,
                  COALESCE(t.paid_on, t.due_date) AS ref_date, s.name AS service_name, c.name AS client_name
           FROM transactions t LEFT JOIN services s ON s.id = t.service_id LEFT JOIN clients c ON c.id = t.client_id
           ORDER BY t.created_at DESC LIMIT 8`),
    one(`SELECT (SELECT COUNT(*) FROM projects WHERE status IN ('approved','in_progress','in_review')) AS active_projects,
                (SELECT COUNT(*) FROM clients) AS clients,
                (SELECT COUNT(*) FROM projects WHERE status = 'quote') AS open_quotes`),
  ]);

  totals.balance = Math.round((totals.income - totals.investment - totals.expense) * 100) / 100;
  res.json({
    range, totals, pending, counts,
    months: months.map((m) => m.month),
    revenue_by_month: revenue,
    revenue_by_service: byService,
    projects_by_status: byStatus,
    deadlines, latest,
  });
}));

export default router;
