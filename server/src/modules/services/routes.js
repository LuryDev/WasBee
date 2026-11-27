// Serviços = áreas da empresa. Cada um tem página própria, responsável e checklist-modelo.
// Criar um serviço novo (Design, Banco de dados...) é só um POST aqui.
import { Router } from 'express';
import { pool, query, one, tx } from '../../config/db.js';
import { asyncHandler, bad, notFound, validateId, reqText, optText, optId, optBool } from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { slugify } from '../../utils/format.js';

const router = Router();
router.param('id', validateId);

const SPEC = {
  name: reqText('Nome do serviço'),
  description: optText,
  owner_id: optId('Responsável'),
  color: optText,
  icon: optText,
  active: optBool,
};

const LIST_SQL = `
  SELECT s.*, m.name AS owner_name,
    (SELECT COUNT(*) FROM projects p WHERE (p.service_id = s.id OR p.executing_area_id = s.id)
        AND p.status IN ('approved','in_progress','in_review')) AS active_projects
  FROM services s LEFT JOIN team_members m ON m.id = s.owner_id`;

router.get('/', asyncHandler(async (req, res) => {
  res.json(await query(`${LIST_SQL} WHERE ($1 OR s.active) ORDER BY s.position, s.name`, [req.query.all === '1']));
}));

// Página do serviço: responsável, projetos, status, prazos e checklist-modelo
router.get('/slug/:slug', asyncHandler(async (req, res) => {
  const service = await one(`${LIST_SQL} WHERE s.slug = $1`, [req.params.slug]);
  if (!service) throw notFound('Serviço');
  const [checklist, projects, channel] = await Promise.all([
    query('SELECT id, title, position FROM service_checklist_templates WHERE service_id = $1 ORDER BY position, id', [service.id]),
    query(
      `SELECT p.id, p.title, p.status, p.deadline, p.value, p.payment_status,
              c.name AS client_name,
              (p.service_id = $1) AS requested_here, (p.executing_area_id = $1) AS executed_here,
              (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id) AS checklist_total,
              (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id AND i.done) AS checklist_done
       FROM projects p JOIN clients c ON c.id = p.client_id
       WHERE p.service_id = $1 OR p.executing_area_id = $1
       ORDER BY (p.status = 'delivered'), p.deadline ASC NULLS LAST, p.id DESC`,
      [service.id],
    ),
    one('SELECT id FROM chat_channels WHERE service_id = $1', [service.id]),
  ]);
  res.json({ ...service, checklist, projects, channel_id: channel?.id ?? null });
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  data.active = true;
  const created = await tx(async (db) => {
    // slug único: "design", "design-2"...
    const base = slugify(data.name);
    let slug = base;
    for (let i = 2; await one('SELECT 1 FROM services WHERE slug = $1', [slug], db); i += 1) slug = `${base}-${i}`;
    data.slug = slug;
    data.position = (await one('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM services', [], db)).p;
    const row = await insertRow(db, 'services', data);
    await db.query(`INSERT INTO chat_channels (name, kind, service_id) VALUES ($1, 'service', $2)`, [row.name, row.id]);
    await audit(db, req, { action: 'create', entity: 'service', id: row.id, name: row.name });
    return row;
  });
  res.status(201).json(await one(`${LIST_SQL} WHERE s.id = $1`, [created.id]));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM services WHERE id = $1', [id]);
  if (!before) throw notFound('Serviço');
  const data = parseFields(req.body, SPEC);
  if ('active' in data && data.active === null) delete data.active;
  await tx(async (db) => {
    const after = await updateRow(db, 'services', id, data);
    if (data.name) await db.query('UPDATE chat_channels SET name = $1 WHERE service_id = $2', [data.name, id]);
    await audit(db, req, { action: 'update', entity: 'service', id, name: after.name, before, after, fields: Object.keys(data) });
  });
  res.json(await one(`${LIST_SQL} WHERE s.id = $1`, [id]));
}));

// Substitui a lista de etapas-modelo (copiadas para cada projeto novo deste serviço)
router.put('/:id/checklist-templates', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const service = await one('SELECT name FROM services WHERE id = $1', [id]);
  if (!service) throw notFound('Serviço');
  const items = Array.isArray(req.body.items) ? req.body.items : null;
  if (!items) throw bad('Envie a lista de etapas em "items"');
  const titles = items.map((i) => String(i.title ?? '').trim()).filter(Boolean);
  await tx(async (db) => {
    await db.query('DELETE FROM service_checklist_templates WHERE service_id = $1', [id]);
    for (const [pos, title] of titles.entries()) {
      await db.query('INSERT INTO service_checklist_templates (service_id, title, position) VALUES ($1, $2, $3)', [id, title, pos + 1]);
    }
    await audit(db, req, { action: 'update', entity: 'service', id, summary: `Atualizou as etapas-modelo do serviço "${service.name}"` });
  });
  res.json(await query('SELECT id, title, position FROM service_checklist_templates WHERE service_id = $1 ORDER BY position', [id]));
}));

export default router;
