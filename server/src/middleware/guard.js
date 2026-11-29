// Autenticação e permissões.
//  * currentMember: lê o cookie de sessão e preenche req.member (ou deixa null).
//  * requireAuth:  bloqueia a API para quem não fez login.
//  * canAccess:    regras por perfil. Hoje:
//      - admin  → tudo, inclusive gerenciar a equipe (criar acessos, gerar senhas, mudar perfis);
//      - member → vê e edita tudo, menos a gestão da equipe;
//      - viewer → só leitura (pode ler o chat e marcar avisos como lidos).
import { one, pool } from '../config/db.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { COOKIE, SESSION_SECONDS, hashToken, readCookie, setSessionCookie } from '../modules/auth/session.js';

export const currentMember = asyncHandler(async (req, res, next) => {
  req.member = null;
  const token = readCookie(req, COOKIE);
  if (token) {
    const row = await one(
      `SELECT s.id AS session_id, s.expires_at, m.id, m.name, m.job_title, m.access_role, m.must_change_password,
              (m.last_seen_at IS NULL OR m.last_seen_at < now() - INTERVAL '1 minute') AS seen_stale
       FROM sessions s JOIN team_members m ON m.id = s.member_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND m.active`, [hashToken(token)]);
    if (row) {
      const { session_id: sessionId, expires_at: expiresAt, seen_stale: seenStale, ...member } = row;
      req.member = member;
      req.sessionId = sessionId;
      // Presença: marca que a pessoa está usando o sistema (no máximo 1 gravação por minuto).
      // Pedidos automáticos de fundo (X-WasBee-Fundo) não contam, para a aba esquecida aberta não parecer "online".
      if (seenStale && req.get?.('X-WasBee-Fundo') !== '1') {
        await pool.query('UPDATE team_members SET last_seen_at = now() WHERE id = $1', [member.id]);
      }
      // Quem usa sempre não precisa logar de novo: renova a sessão quando faltam menos de 15 dias
      if (new Date(expiresAt) - Date.now() < 15 * 24 * 3600 * 1000) {
        await pool.query(`UPDATE sessions SET expires_at = now() + INTERVAL '30 days' WHERE id = $1`, [sessionId]);
        setSessionCookie(req, res, token, SESSION_SECONDS);
      }
    }
  }
  next();
});

// Proteção extra contra sites de fora tentando agir em nome de quem está logado (CSRF):
// toda alteração precisa vir com o cabeçalho X-WasBee, que só o nosso site envia.
export function requireAppHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-WasBee') !== '1') return next(new HttpError(403, 'Requisição bloqueada'));
  next();
}

const WRITE = (method) => !['GET', 'HEAD', 'OPTIONS'].includes(method);

export function canAccess(member, method, path) {
  if (!WRITE(method)) return true;
  if (path.startsWith('/members')) return member.access_role === 'admin';
  if (member.access_role === 'viewer') return /^\/(notifications\/|chat\/channels\/\d+\/read$)/.test(path);
  return true;
}

export function requireAuth(req, res, next) {
  if (!req.member) return next(new HttpError(401, 'Faça login para continuar'));
  // Com senha temporária, só pode trocar a senha (as rotas /auth vêm antes deste filtro)
  if (req.member.must_change_password) return next(new HttpError(403, 'Crie sua senha antes de continuar'));
  if (!canAccess(req.member, req.method, req.path)) return next(new HttpError(403, 'Seu perfil não tem permissão para esta ação'));
  next();
}
