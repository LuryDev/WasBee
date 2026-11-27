// Financeiro: entradas, investimentos e despesas. Filtros por período, serviço e cliente + exportação CSV/PDF.
import { Router } from 'express';
import { pool, query, one, tx } from '../../config/db.js';
import {
  asyncHandler, bad, notFound, validateId, reqText, optText, optId, reqMoney, optDate, optOneOf,
} from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { brl, brDate, todayBR } from '../../utils/format.js';
import { PAYMENT_METHOD, TX_KIND, TX_STATUS } from '../../utils/constants.js';
import { env } from '../../config/env.js';
import { parseUploadedFiles, saveFiles, removeStoredFiles } from '../attachments/service.js';
import { fetchTransactions, recalcProjectPayment } from './service.js';
import { streamPdf } from './pdf.js';

const router = Router();
router.param('id', validateId);

const SPEC = {
  kind: optOneOf(Object.keys(TX_KIND), 'Tipo'),
  description: reqText('Descrição'),
  amount: (v) => {
    const n = reqMoney('Valor')(v);
    if (n <= 0) throw bad('O valor precisa ser maior que zero');
    return n;
  },
  category: optText,
  project_id: optId('Projeto'),
  service_id: optId('Serviço'),
  client_id: optId('Cliente'),
  payment_method: optOneOf(Object.keys(PAYMENT_METHOD), 'Forma de pagamento'),
  status: optOneOf(Object.keys(TX_STATUS), 'Situação'),
  due_date: optDate('Vencimento'),
  paid_on: optDate('Data do pagamento'),
};

const label = (t) => `${TX_KIND[t.kind].toLowerCase()} de ${brl(t.amount)} (${t.description})`;

// Se há projeto e a pessoa não escolheu serviço/cliente, herda do projeto
async function inheritFromProject(db, data) {
  if (!data.project_id) return;
  const p = await one('SELECT service_id, client_id FROM projects WHERE id = $1', [data.project_id], db);
  if (!p) throw bad('Projeto não encontrado');
  data.service_id ??= p.service_id;
  data.client_id ??= p.client_id;
}

// ----- Listagem + resumo -----
router.get('/transactions', asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 300, 2000);
  res.json(await fetchTransactions(req.query, { limit, offset: Number(req.query.offset) || 0 }));
}));

// ----- Exportações (mesmos filtros da tela) -----
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get('/transactions/export.csv', asyncHandler(async (req, res) => {
  const { items } = await fetchTransactions(req.query, { limit: 20000 });
  const head = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Serviço', 'Cliente', 'Projeto', 'Forma de pagamento', 'Situação', 'Vencimento', 'Pago em', 'Valor (R$)'];
  const lines = [head.join(';')];
  for (const r of items) {
    lines.push([
      brDate(r.ref_date), TX_KIND[r.kind], r.description, r.category, r.service_name, r.client_name, r.project_title,
      PAYMENT_METHOD[r.payment_method] ?? '', TX_STATUS[r.status], brDate(r.due_date), brDate(r.paid_on),
      r.amount.toFixed(2).replace('.', ','),
    ].map(csvCell).join(';'));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wasbee-financeiro.csv"');
  res.send(`\uFEFF${lines.join('\r\n')}`); // BOM + ";" para o Excel em português abrir certinho
}));

router.get('/transactions/export.pdf', asyncHandler(async (req, res) => {
  const { items, summary } = await fetchTransactions(req.query, { limit: 20000 });
  const filterLines = [];
  const { from, to, service_id: sid, client_id: cid, kind, status } = req.query;
  filterLines.push(from || to ? `Período: ${from ? brDate(from) : 'início'} a ${to ? brDate(to) : 'hoje'}` : 'Período: todo o histórico');
  if (sid) filterLines.push(`Serviço: ${(await one('SELECT name FROM services WHERE id = $1', [Number(sid)]))?.name ?? sid}`);
  if (cid) filterLines.push(`Cliente: ${(await one('SELECT name FROM clients WHERE id = $1', [Number(cid)]))?.name ?? cid}`);
  if (kind) filterLines.push(`Tipo: ${TX_KIND[kind] ?? kind}`);
  if (status) filterLines.push(`Situação: ${TX_STATUS[status] ?? status}`);
  streamPdf(res, { rows: items, summary, filterLines, company: env.companyName });
}));

// ----- CRUD -----
router.post('/transactions', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  if (!data.kind) throw bad('Escolha o tipo (entrada, investimento ou despesa)');
  data.status ??= 'paid';
  if (data.status === 'paid') {
    data.paid_on ??= todayBR();
    data.due_date ??= data.paid_on;
  } else {
    data.paid_on = null;
    data.due_date ??= todayBR();
  }
  data.created_by = req.member.id;
  const row = await tx(async (db) => {
    await inheritFromProject(db, data);
    const r = await insertRow(db, 'transactions', data);
    await recalcProjectPayment(db, r.project_id);
    await audit(db, req, { action: 'create', entity: 'transaction', id: r.id, summary: `Registrou ${label(r)}` });
    return r;
  });
  res.status(201).json(row);
}));

router.put('/transactions/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM transactions WHERE id = $1', [id]);
  if (!before) throw notFound('Movimentação');
  const data = parseFields(req.body, SPEC);
  for (const k of ['kind', 'status']) if (k in data && data[k] === null) delete data[k];
  if (data.status === 'paid') data.paid_on ??= before.paid_on ?? todayBR();
  if (data.status === 'pending') data.paid_on = null;
  const after = await tx(async (db) => {
    if ('project_id' in data && data.project_id && data.project_id !== before.project_id) await inheritFromProject(db, data);
    const a = await updateRow(db, 'transactions', id, data);
    await recalcProjectPayment(db, before.project_id);
    if (a.project_id !== before.project_id) await recalcProjectPayment(db, a.project_id);
    await audit(db, req, { action: 'update', entity: 'transaction', id, summary: `Editou ${label(a)}`, before, after: a, fields: Object.keys(data) });
    return a;
  });
  res.json(after);
}));

// Atalho: marcar pendente como pago
router.post('/transactions/:id/pay', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM transactions WHERE id = $1', [id]);
  if (!before) throw notFound('Movimentação');
  const paidOn = optDate('Data do pagamento')(req.body?.paid_on) ?? todayBR();
  const method = optOneOf(Object.keys(PAYMENT_METHOD), 'Forma de pagamento')(req.body?.payment_method);
  const after = await tx(async (db) => {
    const { rows } = await db.query(
      `UPDATE transactions SET status = 'paid', paid_on = $2, payment_method = COALESCE($3, payment_method)
       WHERE id = $1 RETURNING *`, [id, paidOn, method]);
    await recalcProjectPayment(db, rows[0].project_id);
    await audit(db, req, { action: 'update', entity: 'transaction', id, summary: `Marcou como pago: ${label(rows[0])}` });
    return rows[0];
  });
  res.json(after);
}));

router.delete('/transactions/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const t = await one('SELECT * FROM transactions WHERE id = $1', [id]);
  if (!t) throw notFound('Movimentação');
  const files = await query('SELECT storage_key FROM attachments WHERE transaction_id = $1', [id]);
  await tx(async (db) => {
    await db.query('DELETE FROM transactions WHERE id = $1', [id]);
    await recalcProjectPayment(db, t.project_id);
    await audit(db, req, { action: 'delete', entity: 'transaction', id, summary: `Excluiu ${label(t)}` });
  });
  await removeStoredFiles(files.map((f) => f.storage_key));
  res.status(204).end();
}));

// Comprovantes
router.get('/transactions/:id/attachments', asyncHandler(async (req, res) => {
  res.json(await query(
    `SELECT id, file_name, mime_type, size_bytes, created_at FROM attachments WHERE transaction_id = $1 ORDER BY id DESC`,
    [req.params.id]));
}));
router.post('/transactions/:id/attachments', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!(await one('SELECT 1 FROM transactions WHERE id = $1', [id]))) throw notFound('Movimentação');
  const files = parseUploadedFiles(req.body.files);
  res.status(201).json(await tx((db) => saveFiles(db, files, req.member.id, { transaction_id: id })));
}));

export default router;
