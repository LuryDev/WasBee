// Clientes: contato, origem e histórico de projetos e pagamentos.
import { Router } from 'express';
import { pool, query, one, tx } from '../../config/db.js';
import { asyncHandler, notFound, validateId, reqText, optText } from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { like } from '../../utils/format.js';
import { parseUploadedFiles, saveFiles, removeStoredFiles } from '../attachments/service.js';

const router = Router();
router.param('id', validateId);

const SPEC = {
  name: reqText('Nome'),
  company: optText, email: optText, phone: optText, tax_id: optText, origin: optText, notes: optText,
};

router.get('/', asyncHandler(async (req, res) => {
  const q = req.query.q ? like(req.query.q) : null;
  res.json(await query(
    `SELECT c.*,
       (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) AS projects_count,
       (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.client_id = c.id AND t.kind = 'income' AND t.status = 'paid') AS total_paid,
       (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t WHERE t.client_id = c.id AND t.kind = 'income' AND t.status = 'pending') AS total_pending
     FROM clients c
     WHERE ($1::text IS NULL OR c.name ILIKE $1 OR c.company ILIKE $1 OR c.email ILIKE $1 OR c.phone ILIKE $1)
     ORDER BY c.name`,
    [q],
  ));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const client = await one('SELECT * FROM clients WHERE id = $1', [id]);
  if (!client) throw notFound('Cliente');
  const [projects, transactions, attachments] = await Promise.all([
    query(
      `SELECT p.id, p.title, p.status, p.deadline, p.value, p.payment_status, s.name AS service_name
       FROM projects p JOIN services s ON s.id = p.service_id
       WHERE p.client_id = $1 ORDER BY p.id DESC`, [id]),
    query(
      `SELECT t.id, t.kind, t.description, t.amount, t.status, t.due_date, t.paid_on, p.title AS project_title
       FROM transactions t LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.client_id = $1 ORDER BY COALESCE(t.paid_on, t.due_date) DESC, t.id DESC`, [id]),
    query(
      `SELECT a.id, a.file_name, a.mime_type, a.size_bytes, a.created_at, m.name AS uploaded_by_name
       FROM attachments a LEFT JOIN team_members m ON m.id = a.uploaded_by_id
       WHERE a.client_id = $1 ORDER BY a.id DESC`, [id]),
  ]);
  res.json({ ...client, projects, transactions, attachments });
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  data.created_by = req.member.id;
  const row = await tx(async (db) => {
    const r = await insertRow(db, 'clients', data);
    await audit(db, req, { action: 'create', entity: 'client', id: r.id, name: r.name });
    return r;
  });
  res.status(201).json(row);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM clients WHERE id = $1', [id]);
  if (!before) throw notFound('Cliente');
  const data = parseFields(req.body, SPEC);
  const after = await tx(async (db) => {
    const a = await updateRow(db, 'clients', id, data);
    await audit(db, req, { action: 'update', entity: 'client', id, name: a.name, before, after: a, fields: Object.keys(data) });
    return a;
  });
  res.json(after);
}));

// Só apaga cliente sem projetos (o banco protege com RESTRICT)
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const c = await one('SELECT name FROM clients WHERE id = $1', [id]);
  if (!c) throw notFound('Cliente');
  const files = await query('SELECT storage_key FROM attachments WHERE client_id = $1', [id]);
  await tx(async (db) => {
    await db.query('DELETE FROM clients WHERE id = $1', [id]);
    await audit(db, req, { action: 'delete', entity: 'client', id, name: c.name });
  });
  await removeStoredFiles(files.map((f) => f.storage_key));
  res.status(204).end();
}));

router.post('/:id/attachments', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const c = await one('SELECT name FROM clients WHERE id = $1', [id]);
  if (!c) throw notFound('Cliente');
  const files = parseUploadedFiles(req.body.files);
  const saved = await tx(async (db) => {
    const s = await saveFiles(db, files, req.member.id, { client_id: id });
    await audit(db, req, { action: 'create', entity: 'client', id, summary: `Anexou ${s.length} arquivo(s) ao cliente "${c.name}"` });
    return s;
  });
  res.status(201).json(saved);
}));

export default router;
