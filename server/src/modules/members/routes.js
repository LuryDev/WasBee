// Equipe e acessos. Ver a lista: todos. Criar, editar, gerar senha e desativar: só administradores
// (a regra fica em middleware/guard.js → canAccess). Ninguém é apagado: fica inativo para manter o histórico.
import { Router } from 'express';
import { query, one, tx } from '../../config/db.js';
import {
  asyncHandler, bad, notFound, validateId, reqText, optText, optBool, optOneOf,
} from '../../utils/http.js';
import { parseFields, insertRow, updateRow } from '../../utils/crud.js';
import { audit } from '../../utils/audit.js';
import { AVATAR_COLORS } from '../../utils/constants.js';
import {
  hashPassword, tempPassword, uniqueUsername, usernameFromName, USERNAME_PATTERN, validateNewPassword,
} from '../../utils/password.js';
import { PUBLIC_MEMBER } from '../auth/routes.js';

const router = Router();
router.param('id', validateId);

const ROLES = ['admin', 'member', 'viewer'];
const optUsername = (v) => {
  const u = optText(v)?.toLowerCase() ?? null;
  if (u && !USERNAME_PATTERN.test(u)) throw bad('Usuário inválido: use letras minúsculas, números e ponto (ex.: manuela.britto)');
  return u;
};
const SPEC = {
  name: reqText('Nome'),
  job_title: reqText('Cargo'),
  email: (v) => optText(v)?.toLowerCase() ?? null,
  username: optUsername,
  access_role: optOneOf(ROLES, 'Perfil'),
  avatar_color: optText,
  active: optBool,
};

const COLS = `${PUBLIC_MEMBER}, (password_hash IS NOT NULL) AS has_access`;

// Presença da equipe: quem está online e há quanto tempo cada um usou o sistema (leve, chamada a cada minuto)
router.get('/presenca', asyncHandler(async (req, res) => {
  res.json(await query(
    `SELECT id, last_seen_at, (last_seen_at > now() - INTERVAL '2 minutes') AS online,
            EXTRACT(EPOCH FROM now() - last_seen_at)::int AS seen_seconds_ago
     FROM team_members WHERE active ORDER BY last_seen_at DESC NULLS LAST`));
}));

router.get('/', asyncHandler(async (req, res) => {
  const all = req.query.all === '1';
  res.json(await query(`SELECT ${COLS} FROM team_members WHERE ($1 OR active) ORDER BY active DESC, name`, [all]));
}));

// Senha inicial: a que o admin digitou (ex.: a mesma para todos) ou uma gerada automaticamente.
// Em qualquer caso a pessoa cria a própria senha no primeiro acesso.
const initialPassword = (v) => (v === undefined || v === null || String(v).trim() === '' ? tempPassword() : validateNewPassword(v));

// Cria a pessoa já com acesso: usuário + senha inicial (mostrada para o admin repassar)
router.post('/', asyncHandler(async (req, res) => {
  const data = parseFields(req.body, SPEC, true);
  delete data.active;
  data.access_role ??= 'member';
  const temp = initialPassword(req.body?.initial_password);
  const created = await tx(async (db) => {
    data.username = await uniqueUsername(db, data.username ?? usernameFromName(data.name));
    if (!data.avatar_color) {
      const { n } = await one('SELECT COUNT(*) AS n FROM team_members', [], db);
      data.avatar_color = AVATAR_COLORS[n % AVATAR_COLORS.length];
    }
    data.password_hash = await hashPassword(temp);
    data.must_change_password = true;
    const row = await insertRow(db, 'team_members', data);
    await audit(db, req, { action: 'create', entity: 'member', id: row.id, name: row.name });
    return row;
  });
  res.status(201).json({ ...(await one(`SELECT ${COLS} FROM team_members WHERE id = $1`, [created.id])), temp_password: temp });
}));

// Impede que a empresa fique sem nenhum administrador ativo
async function assertAdminRemains(db, id, before, data) {
  const losesAdmin = before.access_role === 'admin' && before.active
    && ((data.access_role && data.access_role !== 'admin') || data.active === false);
  if (!losesAdmin) return;
  const { n } = await one(`SELECT COUNT(*) AS n FROM team_members WHERE active AND access_role = 'admin' AND id <> $1`, [id], db);
  if (n === 0) throw bad('O sistema precisa de pelo menos um administrador ativo');
}

router.put('/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const before = await one('SELECT * FROM team_members WHERE id = $1', [id]);
  if (!before) throw notFound('Membro');
  const data = parseFields(req.body, SPEC);
  for (const k of ['active', 'access_role']) if (k in data && data[k] === null) delete data[k];
  if ('username' in data && !data.username) delete data.username;
  if (id === req.member.id && (data.active === false || (data.access_role && data.access_role !== 'admin'))) {
    throw bad('Você não pode tirar o seu próprio acesso de administrador');
  }
  await tx(async (db) => {
    await assertAdminRemains(db, id, before, data);
    if (data.username) {
      const free = await uniqueUsername(db, data.username, id);
      if (free !== data.username) throw bad(`O usuário "${data.username}" já está em uso`);
    }
    const after = await updateRow(db, 'team_members', id, data);
    // desativado: encerra as sessões abertas na hora
    if (data.active === false) await db.query('DELETE FROM sessions WHERE member_id = $1', [id]);
    await audit(db, req, { action: 'update', entity: 'member', id, name: after.name, before, after, fields: Object.keys(data) });
  });
  res.json(await one(`SELECT ${COLS} FROM team_members WHERE id = $1`, [id]));
}));

// Gera uma nova senha temporária (para quem esqueceu a senha ou ainda não tem acesso)
router.post('/:id/reset-password', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const m = await one('SELECT id, name, username, active FROM team_members WHERE id = $1', [id]);
  if (!m) throw notFound('Membro');
  if (!m.active) throw bad('Reative a pessoa antes de gerar uma senha');
  if (id === req.member.id) throw bad('Para trocar a sua própria senha, use "Trocar senha" no seu menu');
  const temp = initialPassword(req.body?.password);
  const hash = await hashPassword(temp);
  const username = await tx(async (db) => {
    const u = m.username ?? await uniqueUsername(db, usernameFromName(m.name));
    await db.query(
      `UPDATE team_members SET username = $1, password_hash = $2, must_change_password = TRUE,
         failed_logins = 0, locked_until = NULL WHERE id = $3`, [u, hash, id]);
    await db.query('DELETE FROM sessions WHERE member_id = $1', [id]);
    await audit(db, req, { action: 'update', entity: 'member', id, summary: `Gerou uma senha temporária para ${m.name}` });
    return u;
  });
  res.json({ id, name: m.name, username, temp_password: temp });
}));

export default router;
