// Histórico de alterações (quem mudou o quê e quando), com filtros.
import { Router } from 'express';
import { query } from '../../config/db.js';
import { asyncHandler } from '../../utils/http.js';
import { like } from '../../utils/format.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (req.query.entity_type) add('entity_type = ?', String(req.query.entity_type));
  if (req.query.entity_id) add('entity_id = ?', Number(req.query.entity_id));
  if (req.query.member_id) add('member_id = ?', Number(req.query.member_id));
  if (req.query.q) add('summary ILIKE ?', like(req.query.q));
  if (req.query.before_id) add('id < ?', Number(req.query.before_id));
  const limit = Math.min(Number(req.query.limit) || 100, 300);
  res.json(await query(
    `SELECT * FROM audit_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${limit}`,
    params));
}));

export default router;
