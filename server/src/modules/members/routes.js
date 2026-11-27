// Cadastro da equipe (nome + cargo). Membros nunca são apagados: ficam inativos.
import { Router } from 'express';
import { pool, query, one } from '../../config/db.js';
import { asyncHandler, notFound, validateId, reqText, optText, optBool } from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { AVATAR_COLORS } from '../../utils/constants.js';

const router = Router();
router.param('id', validateId);

// Nunca devolve password_hash
const COLS = 'id, name, job_title, avatar_color, active, email, access_role';
const SPEC = {
  name: reqText('Nome'),
  job_title: reqText('Cargo'),
  email: optText,
  avatar_color: optText,
  active: optBool,
};

router.get('/', asyncHandler(async (req, res) => {
  const all = req.query.all === '1';
  res.json(await query(`SELECT ${COLS} FROM team_members WHERE ($1 OR active) ORDER BY active DESC, name`, [all]));
}));

router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  data.active = true;
  if (!data.avatar_color) {
    const { n } = await one('SELECT COUNT(*) AS n FROM team_members');
    data.avatar_color = AVATAR_COLORS[n % AVATAR_COLORS.length];
  }
  const row = await insertRow(pool, 'team_members', data);
  await audit(pool, req, { action: 'create', entity: 'member', id: row.id, name: row.name });
  res.status(201).json(await one(`SELECT ${COLS} FROM team_members WHERE id = $1`, [row.id]));
}));

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM team_members WHERE id = $1', [id]);
  if (!before) throw notFound('Membro');
  const data = parseFields(req.body, SPEC);
  if ('active' in data && data.active === null) delete data.active;
  const after = await updateRow(pool, 'team_members', id, data);
  await audit(pool, req, { action: 'update', entity: 'member', id, name: after.name, before, after, fields: Object.keys(data) });
  res.json(await one(`SELECT ${COLS} FROM team_members WHERE id = $1`, [id]));
}));

export default router;
