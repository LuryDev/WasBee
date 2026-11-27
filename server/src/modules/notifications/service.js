// Criação de notificações (menções) e verificações automáticas de prazos e pagamentos.
// dedupe_key garante que o mesmo aviso não seja criado duas vezes para a mesma pessoa.
import { pool, TODAY_SQL } from '../../config/db.js';

export async function notify(db, recipientIds, n) {
  for (const rid of [...new Set(recipientIds.filter(Boolean))]) {
    await db.query(
      `INSERT INTO notifications (recipient_id, kind, title, body, entity_type, entity_id, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (recipient_id, dedupe_key) DO NOTHING`,
      [rid, n.kind, n.title, n.body ?? null, n.entity_type ?? null, n.entity_id ?? null, n.dedupe_key ?? null],
    );
  }
}

// Cada "alvo" diz quem avisar: owner_id (responsável do serviço) e closed_by_id (quem fechou).
// Se nenhum dos dois existir, avisa a equipe inteira (membros ativos).
const deliver = (targetsSql) => `
  WITH targets (owner_id, closed_by_id, kind, title, body, entity_type, entity_id, dedupe_key) AS (${targetsSql})
  INSERT INTO notifications (recipient_id, kind, title, body, entity_type, entity_id, dedupe_key)
  SELECT m.id, t.kind, t.title, t.body, t.entity_type, t.entity_id, t.dedupe_key
  FROM targets t
  JOIN team_members m ON m.active AND (
       m.id = t.owner_id OR m.id = t.closed_by_id
    OR (t.owner_id IS NULL AND t.closed_by_id IS NULL))
  ON CONFLICT (recipient_id, dedupe_key) DO NOTHING`;

const DAYS_AHEAD = 3; // avisa com 3 dias de antecedência
// Valores em reais no padrão brasileiro (1.234,56), independente do idioma configurado no banco

const CHECKS = [
  // Prazos de projetos chegando
  `SELECT s.owner_id, p.closed_by_id, 'deadline_soon' AS kind,
          'Prazo chegando: ' || p.title AS title,
          'Entrega prevista para ' || to_char(p.deadline, 'DD/MM/YYYY') AS body,
          'project' AS entity_type, p.id AS entity_id,
          'deadline_soon:project:' || p.id || ':' || p.deadline AS dedupe_key
   FROM projects p JOIN services s ON s.id = COALESCE(p.executing_area_id, p.service_id)
   WHERE p.status NOT IN ('delivered','paused','quote')
     AND p.deadline BETWEEN ${TODAY_SQL} AND ${TODAY_SQL} + ${DAYS_AHEAD}`,
  // Prazos vencidos
  `SELECT s.owner_id, p.closed_by_id, 'deadline_overdue',
          'Prazo vencido: ' || p.title,
          'O prazo era ' || to_char(p.deadline, 'DD/MM/YYYY'),
          'project', p.id,
          'deadline_overdue:project:' || p.id || ':' || p.deadline
   FROM projects p JOIN services s ON s.id = COALESCE(p.executing_area_id, p.service_id)
   WHERE p.status NOT IN ('delivered','paused','quote') AND p.deadline < ${TODAY_SQL}`,
  // Recebimentos chegando
  `SELECT s.owner_id, p.closed_by_id, 'payment_pending',
          'Recebimento próximo: ' || t.description,
          'R$ ' || translate(to_char(t.amount, 'FM999,999,990.00'), ',.', '.,') || ' vence em ' || to_char(t.due_date, 'DD/MM/YYYY'),
          'transaction', t.id,
          'payment_pending:tx:' || t.id || ':' || t.due_date
   FROM transactions t LEFT JOIN services s ON s.id = t.service_id LEFT JOIN projects p ON p.id = t.project_id
   WHERE t.kind = 'income' AND t.status = 'pending'
     AND t.due_date BETWEEN ${TODAY_SQL} AND ${TODAY_SQL} + ${DAYS_AHEAD}`,
  // Recebimentos atrasados
  `SELECT s.owner_id, p.closed_by_id, 'payment_overdue',
          'Pagamento atrasado: ' || t.description,
          'R$ ' || translate(to_char(t.amount, 'FM999,999,990.00'), ',.', '.,') || ' venceu em ' || to_char(t.due_date, 'DD/MM/YYYY'),
          'transaction', t.id,
          'payment_overdue:tx:' || t.id || ':' || t.due_date
   FROM transactions t LEFT JOIN services s ON s.id = t.service_id LEFT JOIN projects p ON p.id = t.project_id
   WHERE t.kind = 'income' AND t.status = 'pending' AND t.due_date < ${TODAY_SQL}`,
  // Contas a pagar (despesas/investimentos pendentes) — avisa a equipe toda
  `SELECT NULL::bigint, NULL::bigint,
          CASE WHEN t.due_date < ${TODAY_SQL} THEN 'payment_overdue' ELSE 'payment_pending' END,
          'Conta a pagar: ' || t.description,
          'R$ ' || translate(to_char(t.amount, 'FM999,999,990.00'), ',.', '.,') || ' — vencimento ' || to_char(t.due_date, 'DD/MM/YYYY'),
          'transaction', t.id,
          'payable:tx:' || t.id || ':' || t.due_date || ':' || (t.due_date < ${TODAY_SQL})
   FROM transactions t
   WHERE t.kind <> 'income' AND t.status = 'pending' AND t.due_date <= ${TODAY_SQL} + ${DAYS_AHEAD}`,
];

export async function runDeadlineChecks(db = pool) {
  let created = 0;
  for (const sql of CHECKS) created += (await db.query(deliver(sql))).rowCount;
  return created;
}
