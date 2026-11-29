// Login, logout, "quem sou eu" e troca da própria senha.
import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../../config/env.js';
import { AVATAR_COLORS } from '../../utils/constants.js';
import { pool, one, tx } from '../../config/db.js';
import { asyncHandler, bad, HttpError } from '../../utils/http.js';
import {
  hashPassword, uniqueUsername, usernameFromName, USERNAME_PATTERN, validateNewPassword, verifyPassword,
} from '../../utils/password.js';
import { audit } from '../../utils/audit.js';
import { COOKIE, clearSessionCookie, createSession, hashToken, readCookie } from './session.js';

const router = Router();

export const PUBLIC_MEMBER = `id, name, job_title, avatar_color, active, email, username, access_role,
  must_change_password, last_login_at, last_seen_at,
  (last_seen_at > now() - INTERVAL '2 minutes') AS online,
  EXTRACT(EPOCH FROM now() - last_seen_at)::int AS seen_seconds_ago`;

const needLogin = (req) => {
  if (!req.member) throw new HttpError(401, 'Faça login para continuar');
};

// A tela de login usa para saber se já existe algum acesso criado
const hasAdmin = async (db) => (await one(
  `SELECT EXISTS (SELECT 1 FROM team_members WHERE active AND access_role = 'admin' AND password_hash IS NOT NULL) AS ok`, [], db)).ok;

router.get('/status', asyncHandler(async (req, res) => {
  res.json({ configured: await hasAdmin(), setup_code_set: !!env.setupCode });
}));

// Primeiro acesso PELO NAVEGADOR: cria o administrador quando ainda não existe nenhum.
// Protegido por um código (SETUP_CODE, ou CRON_SECRET) que só quem tem acesso à Vercel conhece.
// Depois que existe um administrador, esta rota deixa de funcionar.
router.post('/setup', asyncHandler(async (req, res) => {
  if (!env.setupCode) throw bad('Defina SETUP_CODE (ou CRON_SECRET) nas variáveis da Vercel e publique de novo.');
  const code = String(req.body?.setup_code ?? '');
  const a = crypto.createHash('sha256').update(code).digest();
  const b = crypto.createHash('sha256').update(env.setupCode).digest();
  if (!crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'Código de configuração incorreto');
  const name = String(req.body?.name ?? '').trim();
  const job = String(req.body?.job_title ?? '').trim() || 'Administrador';
  if (!name) throw bad('Informe seu nome');
  const password = validateNewPassword(req.body?.password);
  let username = String(req.body?.username ?? '').trim().toLowerCase();
  if (username && !USERNAME_PATTERN.test(username)) throw bad('Usuário inválido: use letras minúsculas, números e ponto');

  const id = await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(424243)'); // evita dois "primeiros administradores" ao mesmo tempo
    if (await hasAdmin(db)) throw new HttpError(409, 'O sistema já tem um administrador. Faça login.');
    // reaproveita o cadastro com o mesmo nome (ex.: criado antes do login existir)
    const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const existing = (await db.query('SELECT id, name FROM team_members')).rows.find((m) => plain(m.name) === plain(name));
    username = await uniqueUsername(db, username || usernameFromName(name), existing?.id ?? null);
    const hash = await hashPassword(password);
    let memberId;
    if (existing) {
      memberId = existing.id;
      await db.query(
        `UPDATE team_members SET username = $1, password_hash = $2, access_role = 'admin', active = TRUE,
           must_change_password = FALSE, job_title = COALESCE(NULLIF($3, ''), job_title) WHERE id = $4`,
        [username, hash, req.body?.job_title ? job : '', memberId]);
    } else {
      memberId = (await db.query(
        `INSERT INTO team_members (name, job_title, avatar_color, username, password_hash, access_role)
         VALUES ($1, $2, $3, $4, $5, 'admin') RETURNING id`, [name, job, AVATAR_COLORS[0], username, hash])).rows[0].id;
    }
    await db.query('UPDATE team_members SET last_login_at = now(), last_seen_at = now() WHERE id = $1', [memberId]);
    await createSession(db, req, res, memberId);
    return memberId;
  });
  res.status(201).json(await one(`SELECT ${PUBLIC_MEMBER} FROM team_members WHERE id = $1`, [id]));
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
    await db.query('UPDATE team_members SET failed_logins = 0, locked_until = NULL, last_login_at = now(), last_seen_at = now() WHERE id = $1', [m.id]);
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
