// Caixa de notificações de quem está usando o sistema.
import { Router } from 'express';
import { pool, query, one } from '../../config/db.js';
import { asyncHandler, validateId } from '../../utils/http.js';
import { runJobsIfStale } from '../../jobs/index.js';

const router = Router();
router.param('id', validateId);

router.get('/', asyncHandler(async (req, res) => {
  // Sem servidor ligado o tempo todo (Vercel), as verificações também rodam quando alguém abre o sistema.
  await runJobsIfStale();
  if (!req.member) return res.json({ items: [], unread: 0 });
  const [items, count] = await Promise.all([
    query(`SELECT * FROM notifications WHERE recipient_id = $1 ORDER BY created_at DESC, id DESC LIMIT 60`, [req.member.id]),
    one(`SELECT COUNT(*) AS n FROM notifications WHERE recipient_id = $1 AND read_at IS NULL`, [req.member.id]),
  ]);
  res.json({ items, unread: count.n });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  await pool.query('UPDATE notifications SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL', [req.member.id]);
  res.json({ ok: true });
}));

router.post('/:id/read', asyncHandler(async (req, res) => {
  await pool.query('UPDATE notifications SET read_at = now() WHERE id = $1 AND recipient_id = $2', [req.params.id, req.member.id]);
  res.json({ ok: true });
}));

export default router;
