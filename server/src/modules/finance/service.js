// Regras compartilhadas do financeiro: filtros, consulta e recálculo do pagamento do projeto.
import { pool } from '../../config/db.js';
import { bad } from '../../utils/http.js';

/**
 * Atualiza projects.payment_status (pendente / parcial / pago) somando as ENTRADAS PAGAS do projeto.
 * - Só considera entradas avulsas (mensalidades recorrentes não entram no preço do projeto).
 * - Se o projeto não tem nenhuma entrada registrada, mantém o status que a pessoa escolheu à mão.
 */
export async function recalcProjectPayment(db, projectId) {
  if (!projectId) return;
  await db.query(
    `UPDATE projects p SET payment_status = CASE
        WHEN s.cnt = 0 THEN p.payment_status
        WHEN p.value > 0 AND s.paid >= p.value THEN 'paid'
        WHEN s.paid > 0 THEN 'partial'
        ELSE 'pending' END
     FROM (SELECT COUNT(*) AS cnt,
                  COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0) AS paid
           FROM transactions
           WHERE project_id = $1 AND kind = 'income' AND recurring_charge_id IS NULL) s
     WHERE p.id = $1`,
    [projectId],
  );
}

// Data de referência: quando foi pago; se ainda pendente, o vencimento.
export const REF_DATE = 'COALESCE(t.paid_on, t.due_date)';

export const TX_FROM = `
  FROM transactions t
  LEFT JOIN services s ON s.id = t.service_id
  LEFT JOIN clients c ON c.id = t.client_id
  LEFT JOIN projects p ON p.id = t.project_id`;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v));

// Monta o WHERE a partir dos filtros da tela (período, serviço, cliente, tipo...)
export function buildTxFilter(q = {}) {
  const where = [];
  const params = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (q.from) { if (!isDate(q.from)) throw bad('Data inicial inválida'); add(`${REF_DATE} >= ?::date`, q.from); }
  if (q.to) { if (!isDate(q.to)) throw bad('Data final inválida'); add(`${REF_DATE} <= ?::date`, q.to); }
  if (q.service_id) add('t.service_id = ?', Number(q.service_id));
  if (q.client_id) add('t.client_id = ?', Number(q.client_id));
  if (q.project_id) add('t.project_id = ?', Number(q.project_id));
  if (q.kind) add('t.kind = ?', String(q.kind));
  if (q.status) add('t.status = ?', String(q.status));
  if (q.q) {
    const like = `%${String(q.q).trim().replace(/[\\%_]/g, '\\$&')}%`;
    add('(t.description ILIKE ? OR t.category ILIKE ? OR c.name ILIKE ? OR p.title ILIKE ?)', like);
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function fetchTransactions(q = {}, { limit = 300, offset = 0 } = {}) {
  const { whereSql, params } = buildTxFilter(q);
  const rowsP = pool.query(
    `SELECT t.*, ${REF_DATE} AS ref_date, s.name AS service_name, c.name AS client_name, p.title AS project_title,
            (SELECT COUNT(*) FROM attachments a WHERE a.transaction_id = t.id) AS attachments_count
     ${TX_FROM} ${whereSql}
     ORDER BY ${REF_DATE} DESC, t.id DESC
     LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
    params,
  );
  const sumP = pool.query(
    `SELECT
       COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'income' AND t.status = 'paid'), 0) AS income,
       COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'investment' AND t.status = 'paid'), 0) AS investment,
       COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'expense' AND t.status = 'paid'), 0) AS expense,
       COALESCE(SUM(t.amount) FILTER (WHERE t.kind = 'income' AND t.status = 'pending'), 0) AS receivable,
       COALESCE(SUM(t.amount) FILTER (WHERE t.kind <> 'income' AND t.status = 'pending'), 0) AS payable,
       COUNT(*) AS count
     ${TX_FROM} ${whereSql}`,
    params,
  );
  const [rows, sum] = await Promise.all([rowsP, sumP]);
  const s = sum.rows[0];
  s.balance = Math.round((s.income - s.investment - s.expense) * 100) / 100;
  return { items: rows.rows, summary: s };
}

