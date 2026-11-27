// Cobranças recorrentes (mensalidades de manutenção).
import { Router } from 'express';
import { query, one, tx } from '../../config/db.js';
import {
  asyncHandler, bad, notFound, validateId, reqText, reqId, optId, reqMoney, optDate, optOneOf, optInt, optBool,
} from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { todayBR, brl } from '../../utils/format.js';
import { PAYMENT_METHOD } from '../../utils/constants.js';
import { generateRecurring } from './service.js';

const router = Router();
router.param('id', validateId);

const SPEC = {
  client_id: reqId('Cliente'),
  project_id: optId('Projeto'),
  service_id: optId('Serviço'),
  description: reqText('Descrição'),
  amount: (v) => {
    const n = reqMoney('Valor')(v);
    if (n <= 0) throw bad('O valor precisa ser maior que zero');
    return n;
  },
  payment_method: optOneOf(Object.keys(PAYMENT_METHOD), 'Forma de pagamento'),
  day_of_month: (v) => {
    const n = optInt(1, 28, 'Dia do vencimento')(v);
    if (n === null) throw bad('Dia do vencimento é obrigatório');
    return n;
  },
  start_date: optDate('Início'),
  end_date: optDate('Fim'),
  active: optBool,
};

router.get('/', asyncHandler(async (req, res) => {
  res.json(await query(`
    SELECT rc.*, c.name AS client_name, p.title AS project_title, s.name AS service_name,
      (SELECT MAX(due_date) FROM transactions t WHERE t.recurring_charge_id = rc.id) AS last_generated,
      (SELECT COUNT(*) FROM transactions t WHERE t.recurring_charge_id = rc.id AND t.status = 'pending') AS pending_count
    FROM recurring_charges rc
    JOIN clients c ON c.id = rc.client_id
    LEFT JOIN projects p ON p.id = rc.project_id
    LEFT JOIN services s ON s.id = COALESCE(rc.service_id, p.service_id)
    ORDER BY rc.active DESC, c.name`));
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  data.start_date ??= todayBR();
  data.active = data.active ?? true;
  data.created_by = req.member.id;
  const row = await tx(async (db) => {
    if (data.project_id && !data.service_id) {
      data.service_id = (await one('SELECT service_id FROM projects WHERE id = $1', [data.project_id], db))?.service_id ?? null;
    }
    const r = await insertRow(db, 'recurring_charges', data);
    await audit(db, req, { action: 'create', entity: 'recurring', id: r.id, summary: `Criou a mensalidade "${r.description}" (${brl(r.amount)})` });
    await generateRecurring(db);
    return r;
  });
  res.status(201).json(row);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM recurring_charges WHERE id = $1', [id]);
  if (!before) throw notFound('Mensalidade');
  const data = parseFields(req.body, SPEC);
  if ('active' in data && data.active === null) delete data.active;
  if ('start_date' in data && !data.start_date) delete data.start_date;
  const after = await tx(async (db) => {
    const a = await updateRow(db, 'recurring_charges', id, data);
    await audit(db, req, { action: 'update', entity: 'recurring', id, name: a.description, before, after: a, fields: Object.keys(data) });
    await generateRecurring(db);
    return a;
  });
  res.json(after);
}));

// Excluir a cobrança NÃO apaga as mensalidades já geradas (ficam no financeiro).
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const r = await one('SELECT description FROM recurring_charges WHERE id = $1', [id]);
  if (!r) throw notFound('Mensalidade');
  await tx(async (db) => {
    await db.query('DELETE FROM recurring_charges WHERE id = $1', [id]);
    await audit(db, req, { action: 'delete', entity: 'recurring', id, name: r.description });
  });
  res.status(204).end();
}));

// Gera agora (além da rotina automática)
router.post('/run', asyncHandler(async (req, res) => {
  res.json({ created: await generateRecurring() });
}));

export default router;
