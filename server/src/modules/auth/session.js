// Sessões de login guardadas no banco (funciona na Vercel, onde não há memória entre chamadas).
// O navegador recebe um cookie HttpOnly (o JavaScript da página não consegue ler) com um código aleatório;
// o banco guarda só o hash desse código.
import crypto from 'node:crypto';

export const COOKIE = 'wasbee_session';
const DAYS = 30;
export const SESSION_SECONDS = DAYS * 24 * 60 * 60;

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export function readCookie(req, name) {
  for (const part of String(req.headers?.cookie || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function setSessionCookie(req, res, token, maxAge = SESSION_SECONDS) {
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}
export const clearSessionCookie = (req, res) => setSessionCookie(req, res, '', 0);

export async function createSession(db, req, res, memberId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token_hash, member_id, user_agent, expires_at)
     VALUES ($1, $2, $3, now() + INTERVAL '${DAYS} days')`,
    [hashToken(token), memberId, String(req.get?.('user-agent') ?? '').slice(0, 200)]);
  setSessionCookie(req, res, token);
}
