// Projetos / pedidos: cadastro, kanban, checklist de etapas, anexos, parcelas e histórico.
import { Router } from 'express';
import { pool, query, one, tx, TODAY_SQL } from '../../config/db.js';
import {
  asyncHandler, bad, notFound, validateId, reqText, optText, optId, reqId, optMoney, optDate, optOneOf, optBool, optInt,
} from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { like, todayBR, addMonths, brl } from '../../utils/format.js';
import { PROJECT_STATUS, PAYMENT_METHOD, PAYMENT_STATUS } from '../../utils/constants.js';
import { parseUploadedFiles, saveFiles, removeStoredFiles } from '../attachments/service.js';
import { recalcProjectPayment } from '../finance/service.js';

const router = Router();
router.param('id', validateId);
router.param('itemId', validateId);

const SPEC = {
  title: reqText('Nome do projeto'),
  client_id: reqId('Cliente'),
  service_id: reqId('Serviço'),
  executing_area_id: optId('Área executora'),
  closed_by_id: optId('Quem fechou'),
  status: optOneOf(Object.keys(PROJECT_STATUS), 'Status'),
  start_date: optDate('Início'),
  deadline: optDate('Prazo'),
  value: (v) => {
    const n = optMoney('Valor')(v) ?? 0;
    if (n < 0) throw bad('O valor não pode ser negativo');
    return n;
  },
  payment_method: optOneOf(Object.keys(PAYMENT_METHOD), 'Forma de pagamento'),
  payment_status: optOneOf(Object.keys(PAYMENT_STATUS), 'Status do pagamento'),
  notes: optText,
};

// Consulta base com os nomes já resolvidos (cliente, serviço, área, quem fechou) e indicadores
const SELECT = `
  SELECT p.*,
         c.name AS client_name, c.company AS client_company,
         s.name AS service_name, s.color AS service_color, s.slug AS service_slug,
         a.name AS area_name, a.slug AS area_slug, m.name AS closed_by_name,
         (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id) AS checklist_total,
         (SELECT COUNT(*) FROM project_checklist_items i WHERE i.project_id = p.id AND i.done) AS checklist_done,
         (SELECT COALESCE(SUM(t.amount), 0) FROM transactions t
           WHERE t.project_id = p.id AND t.kind = 'income' AND t.status = 'paid' AND t.recurring_charge_id IS NULL) AS paid_total,
         (p.deadline IS NOT NULL AND p.deadline < ${TODAY_SQL} AND p.status NOT IN ('delivered','paused')) AS overdue
  FROM projects p
  JOIN clients c ON c.id = p.client_id
  JOIN services s ON s.id = p.service_id
  LEFT JOIN services a ON a.id = p.executing_area_id
  LEFT JOIN team_members m ON m.id = p.closed_by_id`;

// Filtros da lista e do kanban (todos opcionais)
function buildFilter(q) {
  const where = [];
  const params = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (q.q) add('(p.title ILIKE ? OR c.name ILIKE ? OR c.company ILIKE ? OR p.notes ILIKE ?)', like(q.q));
  if (q.status) add('p.status = ANY(?::text[])', String(q.status).split(','));
  if (q.service_id) add('(p.service_id = ? OR p.executing_area_id = ?)', Number(q.service_id));
  if (q.client_id) add('p.client_id = ?', Number(q.client_id));
  if (q.closed_by_id) add('p.closed_by_id = ?', Number(q.closed_by_id));
  if (q.payment_status) add('p.payment_status = ?', String(q.payment_status));
  if (q.deadline_from) add('p.deadline >= ?::date', optDate('Data')(q.deadline_from));
  if (q.deadline_to) add('p.deadline <= ?::date', optDate('Data')(q.deadline_to));
  if (q.overdue === '1') where.push(`p.deadline < ${TODAY_SQL} AND p.status NOT IN ('delivered','paused')`);
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// Efeitos de mudar o status: data de entrega e data de início automáticas
function applyStatusRules(data, before = {}) {
  if (!data.status || data.status === before.status) return;
  if (data.status === 'delivered') data.delivered_on = todayBR();
  else data.delivered_on = null;
  if (data.status === 'in_progress' && !before.start_date && !data.start_date) data.start_date = todayBR();
}

// ---------- Listagem ----------
router.get('/', asyncHandler(async (req, res) => {
  const { whereSql, params } = buildFilter(req.query);
  const order = req.query.sort === 'deadline'
    ? 'p.deadline ASC NULLS LAST, p.id DESC'
    : 'p.created_at DESC';
  res.json(await query(`${SELECT} ${whereSql} ORDER BY ${order} LIMIT 500`, params));
}));

// Kanban: mesmos filtros, ordenado pela posição dentro de cada coluna
router.get('/board', asyncHandler(async (req, res) => {
  const { whereSql, params } = buildFilter(req.query);
  res.json(await query(`${SELECT} ${whereSql} ORDER BY p.board_position, p.id`, params));
}));

// ---------- Checklist (rotas com caminho fixo vêm ANTES de "/:id") ----------
const CHECK_SPEC = { title: reqText('Etapa'), due_date: optDate('Prazo da etapa'), done: optBool };

router.put('/checklist/:itemId', asyncHandler(async (req, res) => {
  const id = Number(req.params.itemId);
  const before = await one(
    `SELECT i.*, p.title AS project_title FROM project_checklist_items i JOIN projects p ON p.id = i.project_id WHERE i.id = $1`, [id]);
  if (!before) throw notFound('Etapa');
  const data = parseFields(req.body, CHECK_SPEC);
  if (data.done === null) delete data.done;
  if ('done' in data && data.done !== before.done) {
    data.done_at = data.done ? new Date() : null;
    data.done_by_id = data.done ? req.member.id : null;
  }
  const after = await tx(async (db) => {
    const a = await updateRow(db, 'project_checklist_items', id, data);
    const summary = 'done' in data && data.done !== before.done
      ? `${data.done ? 'Concluiu' : 'Reabriu'} a etapa "${a.title}" de "${before.project_title}"`
      : `Editou a etapa "${a.title}" de "${before.project_title}"`;
    await audit(db, req, { action: 'update', entity: 'project', id: before.project_id, summary });
    return a;
  });
  res.json(after);
}));

router.delete('/checklist/:itemId', asyncHandler(async (req, res) => {
  const id = Number(req.params.itemId);
  const item = await one('SELECT * FROM project_checklist_items WHERE id = $1', [id]);
  if (!item) throw notFound('Etapa');
  await tx(async (db) => {
    await db.query('DELETE FROM project_checklist_items WHERE id = $1', [id]);
    await audit(db, req, { action: 'update', entity: 'project', id: item.project_id, summary: `Removeu a etapa "${item.title}"` });
  });
  res.status(204).end();
}));

// ---------- Detalhe ----------
router.get('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const project = await one(`${SELECT} WHERE p.id = $1`, [id]);
  if (!project) throw notFound('Projeto');
  const [checklist, attachments, transactions, documents, history, channel, recurring] = await Promise.all([
    query(`SELECT i.*, m.name AS done_by_name FROM project_checklist_items i
           LEFT JOIN team_members m ON m.id = i.done_by_id WHERE i.project_id = $1 ORDER BY i.position, i.id`, [id]),
    query(`SELECT a.id, a.file_name, a.mime_type, a.size_bytes, a.created_at, m.name AS uploaded_by_name
           FROM attachments a LEFT JOIN team_members m ON m.id = a.uploaded_by_id
           WHERE a.project_id = $1 ORDER BY a.id DESC`, [id]),
    query(`SELECT id, kind, description, amount, status, due_date, paid_on, payment_method, recurring_charge_id
           FROM transactions WHERE project_id = $1 ORDER BY due_date, id`, [id]),
    query(`SELECT d.id, d.kind, d.title, d.status, d.created_at, m.name AS created_by_name
           FROM project_documents d LEFT JOIN team_members m ON m.id = d.created_by
           WHERE d.project_id = $1 ORDER BY d.id DESC`, [id]),
    query(`SELECT id, member_name, action, summary, changes, created_at FROM audit_log
           WHERE entity_type = 'project' AND entity_id = $1 ORDER BY id DESC LIMIT 100`, [id]),
    one('SELECT id FROM chat_channels WHERE project_id = $1', [id]),
    query('SELECT id, description, amount, day_of_month, active FROM recurring_charges WHERE project_id = $1 ORDER BY id', [id]),
  ]);
  res.json({ ...project, checklist, attachments, transactions, documents, history, recurring, channel_id: channel?.id ?? null });
}));

// ---------- Criar ----------
router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  data.status ??= 'quote';
  data.payment_status ??= 'pending';
  applyStatusRules(data);
  data.created_by = req.member.id;

  const created = await tx(async (db) => {
    data.board_position = (await one(
      'SELECT COALESCE(MAX(board_position), 0) + 1 AS p FROM projects WHERE status = $1', [data.status], db)).p;
    const p = await insertRow(db, 'projects', data);
    // Copia as etapas-modelo do serviço solicitado para o checklist do projeto
    await db.query(
      `INSERT INTO project_checklist_items (project_id, title, position)
       SELECT $1, title, position FROM service_checklist_templates WHERE service_id = $2 ORDER BY position`,
      [p.id, p.service_id]);
    // Canal de chat do projeto
    await db.query(`INSERT INTO chat_channels (name, kind, project_id) VALUES ($1, 'project', $2)`, [p.title, p.id]);
    await audit(db, req, { action: 'create', entity: 'project', id: p.id, name: p.title });
    return p;
  });
  res.status(201).json(await one(`${SELECT} WHERE p.id = $1`, [created.id]));
}));

// ---------- Editar (parcial: pode mandar só os campos que mudaram) ----------
router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM projects WHERE id = $1', [id]);
  if (!before) throw notFound('Projeto');
  const data = parseFields(req.body, SPEC);
  for (const k of ['status', 'payment_status']) if (k in data && data[k] === null) delete data[k];
  applyStatusRules(data, before);
  if (data.status && data.status !== before.status) {
    data.board_position = (await one(
      'SELECT COALESCE(MAX(board_position), 0) + 1 AS p FROM projects WHERE status = $1', [data.status])).p;
  }

  await tx(async (db) => {
    const after = await updateRow(db, 'projects', id, data);
    await recalcProjectPayment(db, id);
    if (data.title && data.title !== before.title) {
      await db.query('UPDATE chat_channels SET name = $1 WHERE project_id = $2', [data.title, id]);
    }
    const fields = Object.keys(data).filter((k) => !['board_position', 'delivered_on'].includes(k));
    const statusChanged = data.status && data.status !== before.status;
    await audit(db, req, {
      action: 'update', entity: 'project', id, name: after.title, before, after, fields,
      summary: statusChanged && fields.length === 1
        ? `Moveu "${after.title}" de ${PROJECT_STATUS[before.status]} para ${PROJECT_STATUS[after.status]}`
        : undefined,
    });
  });
  res.json(await one(`${SELECT} WHERE p.id = $1`, [id]));
}));

// ---------- Mover no kanban ----------
// O front calcula a nova posição (ex.: média entre os cartões vizinhos) e manda { status, board_position }.
router.patch('/:id/move', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM projects WHERE id = $1', [id]);
  if (!before) throw notFound('Projeto');
  const status = optOneOf(Object.keys(PROJECT_STATUS), 'Status')(req.body.status) ?? before.status;
  const position = Number(req.body.board_position);
  if (!Number.isFinite(position)) throw bad('Posição inválida');
  const data = { status, board_position: position };
  applyStatusRules(data, before);
  await tx(async (db) => {
    await updateRow(db, 'projects', id, data);
    if (status !== before.status) {
      await audit(db, req, {
        action: 'update', entity: 'project', id, before, after: { ...before, status }, fields: ['status'],
        summary: `Moveu "${before.title}" de ${PROJECT_STATUS[before.status]} para ${PROJECT_STATUS[status]}`,
      });
    }
  });
  res.json(await one(`${SELECT} WHERE p.id = $1`, [id]));
}));

// ---------- Excluir ----------
// O dinheiro já registrado NÃO é apagado: as movimentações só perdem o vínculo com o projeto.
router.delete('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const p = await one('SELECT title FROM projects WHERE id = $1', [id]);
  if (!p) throw notFound('Projeto');
  // arquivos do projeto + arquivos enviados no chat do projeto
  const files = await query(
    `SELECT a.storage_key FROM attachments a
     LEFT JOIN chat_messages m ON m.id = a.message_id
     LEFT JOIN chat_channels ch ON ch.id = m.channel_id
     WHERE a.project_id = $1 OR ch.project_id = $1`, [id]);
  await tx(async (db) => {
    await db.query('DELETE FROM projects WHERE id = $1', [id]);
    await audit(db, req, { action: 'delete', entity: 'project', id, name: p.title });
  });
  await removeStoredFiles(files.map((f) => f.storage_key));
  res.status(204).end();
}));

// ---------- Checklist: adicionar e reordenar ----------
router.post('/:id/checklist', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const p = await one('SELECT title FROM projects WHERE id = $1', [id]);
  if (!p) throw notFound('Projeto');
  const data = parseFields(req.body, CHECK_SPEC, true);
  const item = await tx(async (db) => {
    const pos = (await one('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM project_checklist_items WHERE project_id = $1', [id], db)).p;
    const it = await insertRow(db, 'project_checklist_items', {
      project_id: id, title: data.title, due_date: data.due_date, position: pos,
    });
    await audit(db, req, { action: 'update', entity: 'project', id, summary: `Adicionou a etapa "${it.title}" em "${p.title}"` });
    return it;
  });
  res.status(201).json(item);
}));

router.put('/:id/checklist/order', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
  await tx(async (db) => {
    for (const [i, itemId] of ids.entries()) {
      await db.query('UPDATE project_checklist_items SET position = $1 WHERE id = $2 AND project_id = $3', [i + 1, itemId, id]);
    }
  });
  res.json({ ok: true });
}));

// ---------- Anexos ----------
router.post('/:id/attachments', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const p = await one('SELECT title FROM projects WHERE id = $1', [id]);
  if (!p) throw notFound('Projeto');
  const files = parseUploadedFiles(req.body.files);
  if (!files.length) throw bad('Nenhum arquivo enviado');
  const saved = await tx(async (db) => {
    const s = await saveFiles(db, files, req.member.id, { project_id: id });
    await audit(db, req, {
      action: 'update', entity: 'project', id,
      summary: `Anexou ${s.map((f) => `"${f.file_name}"`).join(', ')} em "${p.title}"`,
    });
    return s;
  });
  res.status(201).json(saved);
}));

// ---------- Parcelas ----------
// Cria N entradas PENDENTES dividindo o valor (centavos que sobram vão para a última parcela).
router.post('/:id/installments', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const p = await one('SELECT * FROM projects WHERE id = $1', [id]);
  if (!p) throw notFound('Projeto');
  const count = optInt(1, 48, 'Número de parcelas')(req.body.count) ?? 1;
  const total = optMoney('Valor total')(req.body.total) ?? p.value;
  if (!(total > 0)) throw bad('Informe o valor total (ou preencha o valor do projeto)');
  const first = optDate('Primeiro vencimento')(req.body.first_due_date) ?? todayBR();
  const method = optOneOf(Object.keys(PAYMENT_METHOD), 'Forma de pagamento')(req.body.payment_method) ?? p.payment_method;

  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const rows = await tx(async (db) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const amount = (i === count - 1 ? cents - base * (count - 1) : base) / 100;
      out.push(await insertRow(db, 'transactions', {
        kind: 'income',
        description: count > 1 ? `Parcela ${i + 1}/${count} — ${p.title}` : p.title,
        amount, project_id: id, service_id: p.service_id, client_id: p.client_id,
        payment_method: method, status: 'pending', due_date: addMonths(first, i), created_by: req.member.id,
      }));
    }
    await recalcProjectPayment(db, id);
    await audit(db, req, { action: 'update', entity: 'project', id, summary: `Gerou ${count} parcela(s) de ${brl(total)} para "${p.title}"` });
    return out;
  });
  res.status(201).json(rows);
}));

export default router;
