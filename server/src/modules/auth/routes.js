// Login, logout, "quem sou eu" e troca da própria senha.
import { Router } from 'express';
import { pool, one, tx } from '../../config/db.js';
import { asyncHandler, bad, HttpError } from '../../utils/http.js';
import { hashPassword, validateNewPassword, verifyPassword } from '../../utils/password.js';
import { audit } from '../../utils/audit.js';
import { COOKIE, clearSessionCookie, createSession, hashToken, readCookie } from './session.js';

const router = Router();

export const PUBLIC_MEMBER = `id, name, job_title, avatar_color, active, email, username, access_role,
  must_change_password, last_login_at`;

const needLogin = (req) => {
  if (!req.member) throw new HttpError(401, 'Faça login para continuar');
};

// A tela de login usa para saber se já existe algum acesso criado
router.get('/status', asyncHandler(async (req, res) => {
  const r = await one('SELECT EXISTS (SELECT 1 FROM team_members WHERE active AND password_hash IS NOT NULL) AS configured');
  res.json({ configured: r.configured });
}));

router.post('/login', asyncHandler(async (req, res) => {
  const login = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!login || !password) throw bad('Informe usuário e senha');

  const m = await one(
    `SELECT id, password_hash, locked_until FROM team_members
     WHERE active AND (lower(username) = $1 OR lower(email) = $1) LIMIT 1`, [login]);

  if (m?.locked_until && new Date(m.locked_until) > new Date()) {
    const min = Math.ceil((new Date(m.locked_until) - new Date()) / 60000);
    throw new HttpError(429, `Muitas tentativas erradas. Tente de novo em ${min} minuto(s).`);
  }
  const ok = await verifyPassword(password, m?.password_hash);
  if (!m || !ok) {
    if (m) {
      // conta o erro; no 5º seguido, bloqueia por 15 minutos
      await pool.query(
        `UPDATE team_members SET
           failed_logins = CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_logins + 1 END,
           locked_until = CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= now() THEN 1 ELSE failed_logins + 1 END) >= 5
                               THEN now() + INTERVAL '15 minutes' ELSE NULL END
         WHERE id = $1`, [m.id]);
    }
    throw new HttpError(401, 'Usuário ou senha incorretos');
  }

  await tx(async (db) => {
    await db.query('UPDATE team_members SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [m.id]);
    await createSession(db, req, res, m.id);
  });
  res.json(await one(`SELECT ${PUBLIC_MEMBER} FROM team_members WHERE id = $1`, [m.id]));
}));

router.post('/logout', asyncHandler(async (req, res) => {
  const token = readCookie(req, COOKIE);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
  clearSessionCookie(req, res);
  res.json({ ok: true });
}));

// Sem login devolve null (e não erro), para a tela de login não encher o console de avisos
router.get('/me', asyncHandler(async (req, res) => {
  if (!req.member) return res.json(null);
  res.json(await one(`SELECT ${PUBLIC_MEMBER} FROM team_members WHERE id = $1`, [req.member.id]));
}));

// Troca a própria senha (também usada no primeiro acesso, com a senha temporária)
router.post('/password', asyncHandler(async (req, res) => {
  needLogin(req);
  const current = String(req.body?.current_password ?? '');
  const next = validateNewPassword(req.body?.new_password);
  if (current === next) throw bad('A nova senha precisa ser diferente da atual');
  const m = await one('SELECT password_hash FROM team_members WHERE id = $1', [req.member.id]);
  if (!(await verifyPassword(current, m.password_hash))) throw bad('A senha atual está incorreta');
  const hash = await hashPassword(next);
  await tx(async (db) => {
    await db.query('UPDATE team_members SET password_hash = $1, must_change_password = FALSE WHERE id = $2', [hash, req.member.id]);
    // encerra as outras sessões (outros navegadores), mantém a atual
    await db.query('DELETE FROM sessions WHERE member_id = $1 AND id <> $2', [req.member.id, req.sessionId ?? 0]);
    await audit(db, req, { action: 'update', entity: 'member', id: req.member.id, summary: 'Trocou a própria senha' });
  });
  res.json(await one(`SELECT ${PUBLIC_MEMBER} FROM team_members WHERE id = $1`, [req.member.id]));
}));

export default router;
