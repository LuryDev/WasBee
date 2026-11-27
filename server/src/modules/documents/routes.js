// Modelos de orçamento/contrato e os documentos gerados para cada projeto (com exportação em PDF).
import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { pool, query, one, tx } from '../../config/db.js';
import { asyncHandler, bad, notFound, validateId, reqText, optText, optId, optOneOf, optBool, reqId } from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { env } from '../../config/env.js';
import { DOC_KIND, DOC_STATUS } from '../../utils/constants.js';
import { VARIABLES, buildContext, renderTemplate } from './render.js';

const router = Router();
router.param('id', validateId);
router.param('projectId', validateId);

const TEMPLATE_SPEC = {
  kind: optOneOf(Object.keys(DOC_KIND), 'Tipo'),
  name: reqText('Nome do modelo'),
  service_id: optId('Serviço'),
  body: reqText('Texto do modelo'),
  active: optBool,
};

// ----- Modelos -----
router.get('/variables', (req, res) => res.json(VARIABLES));

router.get('/templates', asyncHandler(async (req, res) => {
  res.json(await query(
    `SELECT t.*, s.name AS service_name FROM document_templates t LEFT JOIN services s ON s.id = t.service_id
     WHERE ($1 OR t.active) ORDER BY t.kind, t.name`, [req.query.all === '1']));
}));

router.post('/templates', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, TEMPLATE_SPEC, true);
  if (!data.kind) throw bad('Escolha o tipo (orçamento ou contrato)');
  data.active = data.active ?? true;
  data.created_by = req.member.id;
  const row = await tx(async (db) => {
    const r = await insertRow(db, 'document_templates', data);
    await audit(db, req, { action: 'create', entity: 'template', id: r.id, name: r.name });
    return r;
  });
  res.status(201).json(row);
}));

router.put('/templates/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM document_templates WHERE id = $1', [id]);
  if (!before) throw notFound('Modelo');
  const data = parseFields(req.body, TEMPLATE_SPEC);
  for (const k of ['kind', 'active']) if (k in data && data[k] === null) delete data[k];
  const after = await tx(async (db) => {
    const a = await updateRow(db, 'document_templates', id, data);
    await audit(db, req, { action: 'update', entity: 'template', id, name: a.name, before, after: a, fields: Object.keys(data) });
    return a;
  });
  res.json(after);
}));

router.delete('/templates/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const t = await one('SELECT name FROM document_templates WHERE id = $1', [id]);
  if (!t) throw notFound('Modelo');
  await tx(async (db) => {
    await db.query('DELETE FROM document_templates WHERE id = $1', [id]);
    await audit(db, req, { action: 'delete', entity: 'template', id, name: t.name });
  });
  res.status(204).end();
}));

// ----- Documentos de um projeto -----
// Gera a partir de um modelo: o texto preenchido fica salvo (uma "foto" do que foi enviado).
router.post('/project/:projectId', asyncHandler(async (req, res) => {
  const projectId = Number(req.params.projectId);
  const templateId = reqId('Modelo')(req.body.template_id);
  const template = await one('SELECT * FROM document_templates WHERE id = $1', [templateId]);
  if (!template) throw notFound('Modelo');
  const ctx = await buildContext(projectId, req.member);
  if (!ctx) throw notFound('Projeto');
  const doc = await tx(async (db) => {
    const d = await insertRow(db, 'project_documents', {
      project_id: projectId, template_id: templateId, kind: template.kind,
      title: `${DOC_KIND[template.kind]} — ${ctx['project.title']}`,
      content: renderTemplate(template.body, ctx), status: 'draft', created_by: req.member.id,
    });
    await audit(db, req, { action: 'update', entity: 'project', id: projectId, summary: `Gerou o documento "${d.title}"` });
    return d;
  });
  res.status(201).json(doc);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const d = await one('SELECT * FROM project_documents WHERE id = $1', [req.params.id]);
  if (!d) throw notFound('Documento');
  res.json(d);
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM project_documents WHERE id = $1', [id]);
  if (!before) throw notFound('Documento');
  const data = parseFields(req.body, { title: reqText('Título'), content: reqText('Texto'), status: optOneOf(Object.keys(DOC_STATUS), 'Situação') });
  if ('status' in data && data.status === null) delete data.status;
  const after = await tx(async (db) => {
    const a = await updateRow(db, 'project_documents', id, data);
    const summary = data.status && data.status !== before.status
      ? `Marcou o documento "${a.title}" como ${DOC_STATUS[a.status].toLowerCase()}`
      : `Editou o documento "${a.title}"`;
    await audit(db, req, { action: 'update', entity: 'project', id: before.project_id, summary });
    return a;
  });
  res.json(after);
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const d = await one('SELECT * FROM project_documents WHERE id = $1', [req.params.id]);
  if (!d) throw notFound('Documento');
  await tx(async (db) => {
    await db.query('DELETE FROM project_documents WHERE id = $1', [d.id]);
    await audit(db, req, { action: 'update', entity: 'project', id: d.project_id, summary: `Excluiu o documento "${d.title}"` });
  });
  res.status(204).end();
}));

// PDF simples do documento (texto corrido, com o nome da empresa no topo)
router.get('/:id/pdf', asyncHandler(async (req, res) => {
  const d = await one('SELECT * FROM project_documents WHERE id = $1', [req.params.id]);
  if (!d) throw notFound('Documento');
  const pdf = new PDFDocument({ size: 'A4', margin: 56, info: { Title: d.title } });
  const fileName = d.title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}.pdf"`);
  pdf.pipe(res);
  pdf.font('Helvetica-Bold').fontSize(18).fillColor('#1d4ed8').text(env.companyName);
  pdf.moveDown(1.2);
  pdf.font('Helvetica').fontSize(11).fillColor('#0f172a').text(d.content, { align: 'left', lineGap: 3 });
  pdf.end();
}));

export default router;
