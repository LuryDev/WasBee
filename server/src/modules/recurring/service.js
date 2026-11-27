// Gera as mensalidades (entradas PENDENTES) de cada cobrança recorrente ativa.
// Regras:
//  * Gera do mês de início até o mês atual, uma por mês, no dia escolhido.
//  * Nunca volta para meses anteriores ao cadastro da cobrança (evita criar dezenas de
//    pendências antigas ao cadastrar um cliente que já pagava há anos).
//  * Só cria meses DEPOIS do último já gerado: se alguém apagar a mensalidade de um mês
//    antigo (ex.: cliente ficou isento), ela não volta.
import { pool, TODAY_SQL } from '../../config/db.js';
import { env } from '../../config/env.js';

export async function generateRecurring(db = pool) {
  const { rows } = await db.query(`
    INSERT INTO transactions
      (kind, description, amount, service_id, client_id, project_id, recurring_charge_id,
       payment_method, status, due_date, created_by)
    SELECT 'income',
           rc.description || ' — ' || to_char(m, 'MM/YYYY'),
           rc.amount,
           COALESCE(rc.service_id, p.service_id),
           rc.client_id, rc.project_id, rc.id, rc.payment_method, 'pending',
           (m + (rc.day_of_month - 1) * INTERVAL '1 day')::date,
           rc.created_by
    FROM recurring_charges rc
    LEFT JOIN projects p ON p.id = rc.project_id
    CROSS JOIN LATERAL generate_series(
      date_trunc('month', GREATEST(rc.start_date, (rc.created_at AT TIME ZONE '${env.timezone}')::date)),
      date_trunc('month', ${TODAY_SQL}),
      INTERVAL '1 month') AS m
    WHERE rc.active
      AND (m + (rc.day_of_month - 1) * INTERVAL '1 day')::date >= rc.start_date
      AND (rc.end_date IS NULL OR (m + (rc.day_of_month - 1) * INTERVAL '1 day')::date <= rc.end_date)
      AND m > COALESCE((SELECT date_trunc('month', MAX(t.due_date)) FROM transactions t
                        WHERE t.recurring_charge_id = rc.id), '-infinity'::timestamp)
    ON CONFLICT (recurring_charge_id, due_date) WHERE recurring_charge_id IS NOT NULL DO NOTHING
    RETURNING id`);
  return rows.length;
}
