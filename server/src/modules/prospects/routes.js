// Prospecção: empresas contatadas pela WasBee, com status
// "Esperando resposta", "Serviço aceito" ou "Serviço recusado".
// Uma empresa que aceitou pode virar cliente com um clique (POST /:id/cliente).
import { Router } from 'express';
import { query, one, tx } from '../../config/db.js';
import { asyncHandler, notFound, validateId, reqText, optText, optId, optDate, HttpError } from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { like } from '../../utils/format.js';

const router = Router();
router.param('id', validateId);

export const PROSPECT_STATUS = { waiting: 'Esperando resposta', accepted: 'Serviço aceito', declined: 'Serviço recusado' };
const status = (v) => {
  const s = v === undefined || v === null || v === '' ? 'waiting' : String(v);
  if (!PROSPECT_STATUS[s]) throw new HttpError(400, 'Status inválido');
  return s;
};

const SPEC = {
  company: reqText('Empresa'),
  contact_name: optText, phone: optText, email: optText, instagram: optText, channel: optText, notes: optText,
  service_id: optId('Serviço'),
  contacted_by: optId('Quem fez o contato'),
  contacted_on: optDate('Data do contato'),
  status,
};

const SELECT = `
  SELECT p.*, s.name AS service_name, m.name AS contacted_by_name, c.name AS client_name
  FROM prospects p
  LEFT JOIN services s ON s.id = p.service_id
  LEFT JOIN team_members m ON m.id = p.contacted_by
  LEFT JOIN clients c ON c.id = p.client_id`;

router.get('/', asyncHandler(async (req, res) => {
  const q = req.query.q ? like(req.query.q) : null;
  const st = PROSPECT_STATUS[req.query.status] ? req.query.status : null;
  const [rows, counts] = await Promise.all([
    query(
      `${SELECT}
       WHERE ($1::text IS NULL OR p.company ILIKE $1 OR p.contact_name ILIKE $1 OR p.phone ILIKE $1 OR p.email ILIKE $1 OR p.instagram ILIKE $1)
         AND ($2::text IS NULL OR p.status = $2)
       ORDER BY p.contacted_on DESC, p.id DESC`,
      [q, st],
    ),
    query('SELECT status, COUNT(*)::int AS n FROM prospects GROUP BY status'),
  ]);
  res.json({ items: rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  if (!data.contacted_on) delete data.contacted_on;          // usa a data de hoje
  if (!data.contacted_by) data.contacted_by = req.member.id; // quem cadastrou fez o contato
  data.created_by = req.member.id;
  const row = await tx(async (db) => {
    const r = await insertRow(db, 'prospects', data);
    await audit(db, req, { action: 'create', entity: 'prospect', id: r.id, name: r.company });
    return r;
  });
  res.status(201).json(await one(`${SELECT} WHERE p.id = $1`, [row.id]));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM prospects WHERE id = $1', [id]);
  if (!before) throw notFound('Empresa');
  const data = parseFields(req.body, SPEC);
  if ('contacted_on' in data && !data.contacted_on) delete data.contacted_on;
  await tx(async (db) => {
    const a = await updateRow(db, 'prospects', id, data);
    const fields = Object.keys(data);
    const summary = fields.length === 1 && fields[0] === 'status' && before.status !== a.status
      ? `Mudou "${a.company}" para ${PROSPECT_STATUS[a.status]}` : undefined;
    await audit(db, req, { action: 'update', entity: 'prospect', id, name: a.company, before, after: a, fields, summary });
  });
  res.json(await one(`${SELECT} WHERE p.id = $1`, [id]));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const p = await one('SELECT company FROM prospects WHERE id = $1', [id]);
  if (!p) throw notFound('Empresa');
  await tx(async (db) => {
    await db.query('DELETE FROM prospects WHERE id = $1', [id]);
    await audit(db, req, { action: 'delete', entity: 'prospect', id, name: p.company });
  });
  res.status(204).end();
}));

// Serviço aceito → cria o cliente com os dados da prospecção e liga os dois
router.post('/:id/cliente', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const result = await tx(async (db) => {
    const { rows: [p] } = await db.query(
      `SELECT p.*, s.name AS service_name FROM prospects p LEFT JOIN services s ON s.id = p.service_id
       WHERE p.id = $1 FOR UPDATE OF p`, [id]);
    if (!p) throw notFound('Empresa');
    if (p.status !== 'accepted') throw new HttpError(400, 'Só empresas com "Serviço aceito" podem virar cliente');
    if (p.client_id) {
      const { rows: [c] } = await db.query('SELECT * FROM clients WHERE id = $1', [p.client_id]);
      if (c) return { client: c, created: false };
    }
    const notes = [
      p.instagram && `Instagram/site: ${p.instagram}`,
      p.service_name && `Serviço oferecido na prospecção: ${p.service_name}`,
      p.notes,
    ].filter(Boolean).join('\n') || null;
    const client = await insertRow(db, 'clients', {
      name: p.contact_name || p.company,
      company: p.contact_name ? p.company : null,
      email: p.email, phone: p.phone,
      origin: 'Prospecção ativa',
      notes,
      created_by: req.member.id,
    });
    await db.query('UPDATE prospects SET client_id = $1 WHERE id = $2', [client.id, id]);
    await audit(db, req, { action: 'create', entity: 'client', id: client.id, summary: `Adicionou "${p.company}" aos clientes (veio da prospecção)` });
    return { client, created: true };
  });
  res.status(result.created ? 201 : 200).json(result);
}));

export default router;
